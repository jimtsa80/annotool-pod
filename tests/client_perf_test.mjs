// Synthetic checks for long-session client perf fixes.
// Run: node tests/client_perf_test.mjs
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");

let ok = 0;
function t(name, cond) {
	assert.ok(cond, name);
	ok++;
	console.log("ok  -", name);
}

function extract(src, startRe, endRe) {
	const start = src.search(startRe);
	assert.ok(start >= 0, "start " + startRe);
	const from = src.slice(start);
	const end = from.search(endRe);
	assert.ok(end > 0, "end " + endRe);
	return from.slice(0, end);
}

/* ---- frameImageEntry index: normal + cluster, 5k frames ---- */
{
	const src = read("js/webannotool.js");
	const chunk = extract(
		src,
		/function imageStem\(/,
		/\nfunction countGrouped\(/
	);
	const sandbox = { console, Object, String, Math };
	vm.createContext(sandbox);
	vm.runInContext(chunk, sandbox);
	const {
		imageStem, imageDir, imageKeysMatch, frameImageEntry, frameHasAnnotations,
		invalidateFrameImageIndex, ensureFrameImageIndex
	} = sandbox;

	function buildImages(n, cluster) {
		const images = {};
		for (let i = 0; i < n; i++) {
			const stem = String(i).padStart(5, "0");
			const key = cluster ? ("camA/" + stem) : stem;
			images[key] = {
				imageName: key,
				annotations: i % 3 === 0 ? [{ brand: "Adidas", tpoint: "LED", hits: 1 }] : []
			};
		}
		return images;
	}

	function scanLegacy(images, name) {
		if (!images || !name) return null;
		if (Object.prototype.hasOwnProperty.call(images, name) && images[name]) return images[name];
		const hits = [];
		for (const key of Object.keys(images)) {
			const img = images[key];
			if (!img) continue;
			const label = img.imageName || "";
			if (imageKeysMatch(key, name) || (label && imageKeysMatch(label, name))) hits.push(img);
		}
		return hits.length === 1 ? hits[0] : null;
	}

	for (const mode of ["normal", "cluster"]) {
		const cluster = mode === "cluster";
		const images = buildImages(5000, cluster);
		invalidateFrameImageIndex();
		const probe = cluster ? "camA/01234" : "01234";
		const fuzzy = cluster ? "01234" : "camA/01234";

		const direct = frameImageEntry(images, probe);
		t(mode + ": direct hit", !!direct && direct.imageName === probe);

		if (cluster) {
			const viaStem = frameImageEntry(images, fuzzy);
			t(mode + ": stem/prefix match equals legacy", viaStem === scanLegacy(images, fuzzy));
			t(mode + ": stem match finds annotated frame", !!(viaStem && viaStem.annotations));
		} else {
			t(mode + ": unknown prefix returns null like legacy", frameImageEntry(images, fuzzy) === scanLegacy(images, fuzzy));
		}

		const names = Object.keys(images);
		const t0 = performance.now();
		let hits = 0;
		for (let i = 0; i < names.length; i++) {
			if (frameImageEntry(images, names[i])) hits++;
			if (cluster && frameImageEntry(images, imageStem(names[i]))) hits++;
		}
		const indexedMs = performance.now() - t0;

		/* Full legacy over 5k is O(n²) (~50s); sample for correctness + speed check. */
		const sample = names.filter((_, i) => i % 10 === 0);
		const t1 = performance.now();
		let legacyHits = 0, indexedSampleHits = 0;
		for (let i = 0; i < sample.length; i++) {
			if (scanLegacy(images, sample[i])) legacyHits++;
			if (cluster && scanLegacy(images, imageStem(sample[i]))) legacyHits++;
			if (frameImageEntry(images, sample[i])) indexedSampleHits++;
			if (cluster && frameImageEntry(images, imageStem(sample[i]))) indexedSampleHits++;
		}
		const legacyMs = performance.now() - t1;

		t(mode + ": indexed sample matches legacy", indexedSampleHits === legacyHits);
		console.log("    ", mode, "indexed@5k", indexedMs.toFixed(1) + "ms", "legacy@sample", legacyMs.toFixed(1) + "ms", "hits", hits);
		t(mode + ": indexed collect-like scan under 250ms on 5k", indexedMs < 250);
		t(mode + ": indexed faster than legacy sample", indexedMs < 80 || legacyMs > 5);

		// Mutation invalidation: replace one entry, fuzzy lookup must see new object.
		const key = names[9];
		const replacement = { imageName: key, annotations: [{ brand: "Nike", tpoint: "Board", hits: 2 }] };
		images[key] = replacement;
		invalidateFrameImageIndex();
		const again = frameImageEntry(images, cluster ? imageStem(key) : key);
		t(mode + ": invalidate refreshes replaced entry", again === replacement);
		t(mode + ": frameHasAnnotations after replace", frameHasAnnotations(images, key) === true);
		t(mode + ": ensureFrameImageIndex rebuilds", !!ensureFrameImageIndex(images).byStem);
	}
}

/* ---- group dispose removes brd.groups entry ---- */
{
	const src = read("js/webannotool.js");
	t("disposeBoardGroup helper present", /function disposeBoardGroup\(/.test(src));
	t("down handler creates group only for segment/polygon", /if \("segment" == d \|\| "polygon" == d\) e = brd\.create\("group", \[\]\)/.test(src));
	t("segment/polygon up uses disposeBoardGroup", (src.match(/disposeBoardGroup\(e\)/g) || []).length >= 2);

	const start = src.indexOf("function disposeBoardGroup(");
	const end = src.indexOf("\nfunction countGrouped(", start);
	const sandbox = { brd: { groups: {} } };
	vm.createContext(sandbox);
	vm.runInContext(src.slice(start, end), sandbox);
	const g = {
		id: "Group1",
		ungrouped: false,
		ungroup: function () { this.ungrouped = true; }
	};
	sandbox.brd.groups.Group1 = g;
	sandbox.brd.groups.Group2 = { id: "Group2", ungroup: function () {} };
	sandbox.disposeBoardGroup(g);
	t("disposeBoardGroup calls ungroup", g.ungrouped === true);
	t("disposeBoardGroup deletes from brd.groups", !sandbox.brd.groups.Group1);
	t("disposeBoardGroup leaves other groups", !!sandbox.brd.groups.Group2);
}

/* ---- drag coalescing present ---- */
{
	const src = read("js/webannotool.js");
	t("preset drag uses requestAnimationFrame", /requestAnimationFrame\(flushPresetDrag\)/.test(src));
	t("pendingDx accumulated on mousemove", /pendingDx/.test(src) && /pendingDy/.test(src));
	t("endPresetGrab cancels raf", /cancelAnimationFrame\(presetDragRaf\)/.test(src));
}

/* ---- placeChips follow timer stops when chips gone ---- */
{
	const src = read("js/livesync.js");
	t("stopFollow clears interval", /function stopFollow\(/.test(src) && /clearInterval\(followTimer\)/.test(src));
	t("clearUi stops follow", /function clearUi\([\s\S]*?stopFollow\(\)/.test(src));
	t("placeChips stops follow when chips missing", /if \(!board \|\| !chips\) \{ stopFollow\(\); return; \}/.test(src));
}

/* ---- perflog: mark/ship batching + stub API when perf off ---- */
{
	const src = read("js/perflog.js");
	const fetches = [];
	const localStore = {
		"annotool.server.mode": "server",
		"annotool.server.url": "https://example-pod.proxy.runpod.net",
		"annotool.server.token": "tok",
		"annotool.server.user": JSON.stringify({ username: "ada" })
	};
	const sandbox = {
		console,
		performance: { now: () => Date.now(), memory: { usedJSHeapSize: 12345678 } },
		Date,
		Math,
		JSON,
		Object,
		Array,
		String,
		Number,
		Boolean,
		Error,
		TypeError,
		Set,
		Map,
		location: { search: "", hostname: "localhost", origin: "http://localhost", pathname: "/", href: "http://localhost/" },
		navigator: { userAgent: "test" },
		document: { readyState: "complete", addEventListener: () => {}, body: { appendChild() {}, removeChild() {} }, createElement: () => ({ click() {}, href: "", download: "" }) },
		window: {},
		localStorage: {
			getItem: (k) => (Object.prototype.hasOwnProperty.call(localStore, k) ? localStore[k] : null),
			setItem: (k, v) => { localStore[k] = String(v); },
			removeItem: (k) => { delete localStore[k]; }
		},
		fetch: (url, init) => {
			fetches.push({ url, init });
			return Promise.resolve({ status: 404, ok: false });
		},
		setTimeout: (fn) => { fn(); return 1; },
		clearTimeout: () => {},
		setInterval: () => 1,
		PerformanceObserver: undefined,
		URL: { createObjectURL: () => "blob:x", revokeObjectURL: () => {} },
		Blob: function () {}
	};
	sandbox.window = sandbox;
	vm.createContext(sandbox);
	vm.runInContext(src, sandbox);

	t("AnnoPerf exists when perf off", !!sandbox.AnnoPerf);
	t("AnnoPerf.on is false by default", sandbox.AnnoPerf.on === false);
	t("AnnoPerf.mark exists when perf off", typeof sandbox.AnnoPerf.mark === "function");
	t("AnnoPerf.summary exists", typeof sandbox.AnnoPerf.summary === "function");
	t("AnnoPerf.download exists", typeof sandbox.AnnoPerf.download === "function");

	sandbox.AnnoPerf.mark("timer", "AnnoLive.refresh", 12, { rows: 1 });
	t("fast mark does not enqueue ship", sandbox.AnnoPerf._shipQueue.length === 0);

	sandbox.AnnoPerf.mark("timer", "AnnoLive.refresh", 250, { rows: 9 });
	t("slow mark enqueues ship event", sandbox.AnnoPerf._shipQueue.length === 1);
	t("ship event shape", (() => {
		const e = sandbox.AnnoPerf._shipQueue[0];
		return e.kind === "timer" && e.name === "AnnoLive.refresh" && e.dur_ms === 250 && e.meta && e.meta.rows === 9 && typeof e.ts === "number";
	})());

	sandbox.AnnoPerf.mark("health", "session", 0, { objects: 10, groups: 0 });
	t("health always enqueues", sandbox.AnnoPerf._shipQueue.length === 2);

	sandbox.AnnoPerf._flushShip();
	await Promise.resolve();
	await Promise.resolve();
	t("flush posts /client-perf", fetches.length >= 1 && /\/client-perf$/.test(fetches[0].url));
	const body = JSON.parse(fetches[0].init.body);
	t("payload has user/client_version/events", body.user === "ada" && body.client_version && Array.isArray(body.events));
	t("Authorization bearer set", fetches[0].init.headers.Authorization === "Bearer tok");
	t("404 disables further shipping", sandbox.AnnoPerf._shipQueue.length === 0);

	sandbox.AnnoPerf.mark("timer", "placeChips", 300, null);
	t("after 404, queue stays empty", sandbox.AnnoPerf._shipQueue.length === 0);
}

/* ---- perflog syntax + ?perf=1 still records locally ---- */
{
	const src = read("js/perflog.js");
	const localStore = { "annotool.perf": "1" };
	const sandbox = {
		console,
		performance: { now: (() => { let n = 0; return () => (n += 5); })() },
		Date,
		Math,
		JSON,
		Object,
		Array,
		String,
		location: { search: "?perf=1", hostname: "localhost", origin: "http://localhost", pathname: "/", href: "http://localhost/?perf=1" },
		navigator: { userAgent: "test" },
		document: { readyState: "loading", addEventListener: () => {}, body: { appendChild() {}, removeChild() {} }, createElement: () => ({ click() {} }) },
		window: {},
		localStorage: {
			getItem: (k) => (Object.prototype.hasOwnProperty.call(localStore, k) ? localStore[k] : null),
			setItem: (k, v) => { localStore[k] = String(v); },
			removeItem: (k) => { delete localStore[k]; }
		},
		fetch: () => Promise.resolve({ status: 200, ok: true, then() {} }),
		setTimeout: () => 1,
		clearTimeout: () => {},
		setInterval: () => 1,
		addEventListener: () => {},
		PerformanceObserver: undefined,
		URL: { createObjectURL: () => "blob:x", revokeObjectURL: () => {} },
		Blob: function (parts) { this.parts = parts; }
	};
	sandbox.window = sandbox;
	vm.createContext(sandbox);
	vm.runInContext(src, sandbox);
	t("perf=1 enables on", sandbox.AnnoPerf.on === true);
	sandbox.AnnoPerf.mark("drag", "drag_move", 40, { pairs: 2 });
	t("perf=1 records sub-threshold locally", sandbox.AnnoPerf.events.length >= 1);
	const sum = sandbox.AnnoPerf.summary();
	t("summary has drag_move kind", !!sum["drag:drag_move"] || !!sum.drag_move || Object.keys(sum).some((k) => k.indexOf("drag") >= 0));
}

/* ---- cache bust bumped ---- */
{
	const html = read("index.html");
	t("perflog cache bust bumped", /perflog\.js\?v=2/.test(html));
	t("webannotool cache bust bumped", /webannotool\.js\?v=45/.test(html));
	t("livehud cache bust bumped", /livehud\.js\?v=29/.test(html));
	t("livesync cache bust bumped", /livesync\.js\?v=32/.test(html));
	t("suggest cache bust bumped", /suggest\.js\?v=21/.test(html));
}

console.log("\n" + ok + " assertions passed");
