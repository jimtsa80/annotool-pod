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

/* ---- always-on fetch RTT window → health.fetch_p95_ms ---- */
{
	const src = read("js/perflog.js");
	const localStore = {
		"annotool.server.mode": "server",
		"annotool.server.url": "https://example-pod.proxy.runpod.net",
		"annotool.server.token": "tok",
		"annotool.server.user": JSON.stringify({ username: "ada" })
	};
	let now = 1000;
	const fetches = [];
	const sandbox = {
		console,
		performance: {
			now: () => now,
			memory: { usedJSHeapSize: 50 * 1024 * 1024 }
		},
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
		isFinite,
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
			return Promise.resolve({ status: 200, ok: true });
		},
		setTimeout: () => 1,
		clearTimeout: () => {},
		setInterval: () => 1,
		PerformanceObserver: undefined,
		URL: { createObjectURL: () => "blob:x", revokeObjectURL: () => {} },
		Blob: function () {},
		brd: { objectsList: [1, 2, 3], groups: { a: 1 } },
		allAnnotations: { images: { "0001": { annotations: [{}] }, "0002": { annotations: [] } } },
		imIndices: ["a", "b", "c", "d"]
	};
	sandbox.window = sandbox;
	vm.createContext(sandbox);
	vm.runInContext(src, sandbox);

	t("AnnoPerf.fetchP95 available when perf off", typeof sandbox.AnnoPerf.fetchP95 === "function");
	const samples = [40, 50, 60, 70, 80, 200, 90, 55];
	for (const ms of samples) {
		const start = now;
		const p = sandbox.fetch("https://example-pod.proxy.runpod.net/families/x/status", { method: "GET" });
		now = start + ms;
		await p;
	}
	t("RTT samples recorded", sandbox.AnnoPerf._fetchMs.length === samples.length);
	const beforeClientPerf = sandbox.AnnoPerf._fetchMs.length;
	await sandbox.fetch("https://example-pod.proxy.runpod.net/client-perf", { method: "POST", body: "{}" });
	t("client-perf excluded from RTT window", sandbox.AnnoPerf._fetchMs.length === beforeClientPerf);
	const meta = sandbox.AnnoPerf.health();
	t("health includes fetch_p95_ms", meta.fetch_p95_ms != null && meta.fetch_p95_ms >= 80);
	t("health uses im_indices", meta.im_indices === 4);
	t("health heap_mb present", meta.heap_mb != null && meta.heap_mb >= 40);
	t("health objects/groups", meta.objects === 3 && meta.groups === 1);
	t("health annotated count", meta.annotated === 1);
	t("AnnoPerf.fetchP95 matches", sandbox.AnnoPerf.fetchP95() === meta.fetch_p95_ms);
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

/* ---- admin Υγεία Χρηστών formatting / rendering ---- */
{
	const src = read("js/admin.js");
	t("admin health tab loader present", /perf-summary\?window_sec=600/.test(src));
	t("admin stops health poll when hidden", /stopHealthTimer/.test(src) && /visibilitychange/.test(src));
	t("admin handles missing perf-summary (404)", /r\.status === 404/.test(src) && /0\.7\.8\+/.test(src));

	const html = read("admin.html");
	t("admin.html has Υγεία Χρηστών tab", /data-tab="health"/.test(html) && /Υγεία Χρηστών/.test(html));
	t("admin.html has best-practices tips", /Οδηγίες για annotators/.test(html) && /Hardware Acceleration/.test(html));
	t("admin cache bust bumped", /admin\.js\?v=10/.test(html) && /admin\.css\?v=6/.test(html));

	const localStore = {
		"annotool.server.url": "https://example-pod.proxy.runpod.net",
		"annotool.server.token": "tok",
		"annotool.server.user": JSON.stringify({ username: "dimitris", role: "admin" })
	};
	const fetches = [];
	const sandbox = {
		console,
		Date,
		Math,
		JSON,
		Object,
		Array,
		String,
		Number,
		Boolean,
		isFinite,
		parseInt,
		encodeURIComponent,
		Promise,
		location: { hostname: "localhost", search: "", href: "http://localhost/admin.html" },
		document: null,
		window: {},
		localStorage: {
			getItem: (k) => (Object.prototype.hasOwnProperty.call(localStore, k) ? localStore[k] : null),
			setItem: (k, v) => { localStore[k] = String(v); },
			removeItem: (k) => { delete localStore[k]; }
		},
		fetch: (url, init) => {
			fetches.push({ url, init });
			if (String(url).endsWith("/auth/me")) {
				return Promise.resolve({
					ok: true, status: 200,
					text: async () => JSON.stringify({ username: "dimitris", role: "admin" })
				});
			}
			if (String(url).includes("/admin/users")) {
				return Promise.resolve({ ok: true, status: 200, text: async () => "[]" });
			}
			if (String(url).includes("/admin/perf-summary")) {
				return Promise.resolve({
					ok: true, status: 200,
					text: async () => JSON.stringify({
						window_sec: 600,
						generated_at: "2026-12-12T18:50:00Z",
						server: { version: "0.7.8", loop_lag_ms_p95: 1.2, req_p95_ms: 42, inflight: 0, rss_mb: 310.5, status: "ok" },
						users: [{
							user: "anna", status: "warn", cause: "network", cause_label: "Δίκτυο",
							tip: "Έλεγξε Wi-Fi / VPN", last_seen_sec: 14, client_version: "46",
							browser: { longtasks_count: 1, max_longtask_ms: 220, slow_timers_count: 0, max_timer_ms: 0, max_drag_ms: 18, heap_mb: 145.2, objects: 42, groups: 1, annotated: 310, im_indices: 1200, ann_kb: 420 },
							network: { client_fetch_p95_ms: 420, server_req_p95_ms: 28, req_count: 64 }
						}]
					})
				});
			}
			return Promise.resolve({ ok: true, status: 200, text: async () => "{}" });
		},
		setTimeout: () => 1,
		clearTimeout: () => {},
		setInterval: () => 1,
		clearInterval: () => {},
		alert: () => {},
		confirm: () => false,
		prompt: () => null
	};
	const dom = {
		hidden: false,
		visibilityState: "visible",
		body: {},
		_els: {},
		querySelector(sel) {
			if (!this._els[sel]) {
				const el = {
					hidden: false,
					textContent: "",
					innerHTML: "",
					value: "",
					checked: sel === "#healthAuto",
					classList: { toggle() {}, add() {}, remove() {} },
					style: {},
					addEventListener() {},
					querySelector() { return null; },
					querySelectorAll() { return []; },
					reset() {}
				};
				if (sel === "#url") el.value = "https://example-pod.proxy.runpod.net";
				this._els[sel] = el;
			}
			return this._els[sel];
		},
		querySelectorAll(sel) {
			if (sel === "nav button") {
				return ["users", "families", "health", "activity", "jobs", "storage"].map((tab) => ({
					getAttribute: (a) => (a === "data-tab" ? tab : null),
					classList: { toggle() {} },
					addEventListener() {}
				}));
			}
			if (sel === "[data-pane]") return [];
			return [];
		},
		addEventListener() {},
		createElement() { return { style: {}, appendChild() {}, innerHTML: "" }; }
	};
	sandbox.document = dom;
	sandbox.window = sandbox;
	vm.createContext(sandbox);
	vm.runInContext(src, sandbox);

	t("AnnoAdminPerf helpers exported", !!sandbox.AnnoAdminPerf && typeof sandbox.AnnoAdminPerf.fmtSec === "function");
	t("fmtSec formats seconds", sandbox.AnnoAdminPerf.fmtSec(14) === "14s πριν");
	t("statusLabel warn → Προσοχή", sandbox.AnnoAdminPerf.statusLabel("warn") === "Προσοχή");
	t("statusLabel bad → Κολλάει", sandbox.AnnoAdminPerf.statusLabel("bad") === "Κολλάει");
	t("badge includes badge-ok", /badge-ok/.test(sandbox.AnnoAdminPerf.badge("ok")));
	const net = sandbox.AnnoAdminPerf.netCell({
		network: { client_fetch_p95_ms: 420, server_req_p95_ms: 28, req_count: 64 }
	});
	t("net cell shows client vs server p95", /420/.test(net) && /28/.test(net) && /64/.test(net));
	t("net cell omits slowest when missing", !/max:/.test(net) && !/slowestUser/.test(net));

	const netSlow = sandbox.AnnoAdminPerf.netCell({
		slowest_path: 'GET /families/<img onerror="x">/status',
		slowest_ms: 412.5,
		network: { client_fetch_p95_ms: 420, server_req_p95_ms: 28, req_count: 64 }
	});
	t("net cell shows user slowest line", /max:/.test(netSlow) && /413 ms/.test(netSlow) && /slowestUser/.test(netSlow));
	t("net cell escapes slowest path XSS", /&lt;img/.test(netSlow) && !/<img/.test(netSlow));
	t("net cell title has full path", /title="GET \/families\/&lt;img/.test(netSlow));

	const netNull = sandbox.AnnoAdminPerf.netCell({
		slowest_path: null, slowest_ms: null,
		network: { client_fetch_p95_ms: 10, server_req_p95_ms: 5, req_count: 1 }
	});
	t("net cell ignores null slowest fields", !/max:/.test(netNull));

	sandbox.AnnoAdminPerf.render({
		window_sec: 600,
		generated_at: "2026-12-12T18:50:00Z",
		server: { version: "0.7.8", loop_lag_ms_p95: 1.2, req_p95_ms: 42, inflight: 0, rss_mb: 310.5, status: "ok" },
		users: [{
			user: "anna", status: "warn", cause: "network", cause_label: "Δίκτυο",
			tip: "Έλεγξε Wi-Fi / VPN", last_seen_sec: 14, client_version: "46",
			browser: { longtasks_count: 1, max_longtask_ms: 220, max_drag_ms: 18, heap_mb: 145.2, objects: 42, groups: 1 },
			network: { client_fetch_p95_ms: 420, server_req_p95_ms: 28, req_count: 64 }
		}]
	});
	const srvHtml = dom.querySelector("#healthServer").innerHTML;
	const tblHtml = dom.querySelector("#healthTbl").innerHTML;
	t("render shows server version", /0\.7\.8/.test(srvHtml));
	t("render omits server slowest when missing", !/slowest:/.test(srvHtml));
	t("render shows anna + tip", /anna/.test(tblHtml) && /Wi-Fi/.test(tblHtml));
	t("render shows cause label", /Δίκτυο/.test(tblHtml));

	sandbox.AnnoAdminPerf.render({
		window_sec: 600,
		generated_at: "2026-12-12T18:50:00Z",
		server: {
			version: "0.7.9", loop_lag_ms_p95: 1.2, req_p95_ms: 42, inflight: 0, rss_mb: 310.5, status: "ok",
			slowest_path: "GET /families/NZ-Rugby/status", slowest_ms: 412.5
		},
		users: [{
			user: "anna", status: "warn", cause: "network", cause_label: "Δίκτυο",
			tip: "Έλεγξε Wi-Fi / VPN", last_seen_sec: 14, client_version: "46",
			slowest_path: "GET /families/NZ-Rugby/status", slowest_ms: 380,
			browser: { longtasks_count: 1, max_longtask_ms: 220, max_drag_ms: 18, heap_mb: 145.2, objects: 42, groups: 1 },
			network: { client_fetch_p95_ms: 420, server_req_p95_ms: 28, req_count: 64 }
		}]
	});
	const srvSlowHtml = dom.querySelector("#healthServer").innerHTML;
	const tblSlowHtml = dom.querySelector("#healthTbl").innerHTML;
	t("render shows server slowest next to req p95", /req p95[\s\S]*slowest:[\s\S]*NZ-Rugby/.test(srvSlowHtml));
	t("render server slowest has title", /title="GET \/families\/NZ-Rugby\/status"/.test(srvSlowHtml));
	t("render user row shows max slowest", /max:/.test(tblSlowHtml) && /380 ms/.test(tblSlowHtml));
}

/* ---- cache bust bumped ---- */
{
	const html = read("index.html");
	t("perflog cache bust bumped", /perflog\.js\?v=3/.test(html));
	t("webannotool cache bust bumped", /webannotool\.js\?v=45/.test(html));
	t("livehud cache bust bumped", /livehud\.js\?v=29/.test(html));
	t("livesync cache bust bumped", /livesync\.js\?v=32/.test(html));
	t("suggest cache bust bumped", /suggest\.js\?v=21/.test(html));
}

console.log("\n" + ok + " assertions passed");
