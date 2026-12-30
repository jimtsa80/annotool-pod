// End-to-end audit of AI review flow on real index.html + JSXGraph.
// Run: node tests/ai_review_audit_playwright.mjs
import path from "node:path";
import fs from "node:fs";
import http from "node:http";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { PNG } from "./_png_stub.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const artifacts = "/opt/cursor/artifacts";
fs.mkdirSync(artifacts, { recursive: true });
fs.mkdirSync(path.join(root, "tests/fixtures/realboard"), { recursive: true });

let ok = 0;
function t(name, cond) {
	assert.ok(cond, name);
	ok++;
	console.log("ok  -", name);
}

function writeSolidPng(filePath, w, h, rgb) {
	const png = new PNG(w, h);
	const [r, g, b] = rgb;
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			const i = (y * w + x) * 4;
			png.data[i] = r; png.data[i + 1] = g; png.data[i + 2] = b; png.data[i + 3] = 255;
		}
	}
	fs.writeFileSync(filePath, png.encode());
}

const imgDir = path.join(root, "tests/fixtures/realboard");
const imgA = path.join(imgDir, "00001.png");
const imgB = path.join(imgDir, "00002.png");
const imgC = path.join(imgDir, "00003.png");
writeSolidPng(imgA, 1920, 1080, [32, 48, 64]);
writeSolidPng(imgB, 1920, 1080, [48, 64, 80]);
writeSolidPng(imgC, 1920, 1080, [40, 56, 72]);

function contentType(p) {
	if (p.endsWith(".html")) return "text/html; charset=utf-8";
	if (p.endsWith(".js")) return "application/javascript; charset=utf-8";
	if (p.endsWith(".css")) return "text/css; charset=utf-8";
	if (p.endsWith(".png")) return "image/png";
	return "application/octet-stream";
}

const server = http.createServer((req, res) => {
	const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
	const rel = urlPath === "/" ? "/index.html" : urlPath;
	const filePath = path.join(root, rel.replace(/^\//, ""));
	if (!filePath.startsWith(root) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
		res.writeHead(404); res.end("not found"); return;
	}
	res.writeHead(200, { "Content-Type": contentType(filePath) });
	fs.createReadStream(filePath).pipe(res);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;
const base = `http://127.0.0.1:${port}`;

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
page.on("pageerror", (err) => console.error("pageerror:", err.message));
page.on("dialog", async (d) => { try { await d.dismiss(); } catch (e) {} });

await page.goto(`${base}/index.html`, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => typeof window.AnnoAiApplyReviewDoc === "function" && typeof JXG !== "undefined");

await page.evaluate(() => {
	try { localStorage.clear(); } catch (e) {}
	window.onbeforeunload = null;
	if (typeof Mousetrap !== "undefined" && Mousetrap.unpause) Mousetrap.unpause();
	prefs.prefsFilename = "audit-test.txt";
	prefs.projectName = "audit";
	prefs.AnnotatorName = "test";
	const brands = document.getElementById("brands");
	brands.innerHTML = "";
	const ul = document.createElement("ul");
	const group = document.createElement("li");
	group.id = "TestGroup";
	group.className = "group";
	group.innerHTML = "<h4>TestGroup</h4><ul></ul>";
	const brand = document.createElement("li");
	brand.id = "Castore";
	brand.setAttribute("value", "Castore");
	brand.textContent = "Castore";
	group.querySelector("ul").appendChild(brand);
	ul.appendChild(group);
	brands.appendChild(ul);
	const folder = document.getElementById("projectFolder");
	folder.removeAttribute("webkitdirectory");
	folder.removeAttribute("directory");
});

await page.setInputFiles("#projectFolder", [imgA, imgB, imgC]);
await page.waitForFunction(() => typeof brd !== "undefined" && brd && brd.renderer && imName && imWidth > 0);

/* Build ~1500-frame AI dataset with realistic reason formats + a heavy frame. */
const auditDoc = await page.evaluate(() => {
	const images = {};
	const N = 1500;
	for (let i = 1; i <= N; i++) {
		const name = String(i).padStart(5, "0");
		if (i === 1) {
			const anns = [];
			for (let k = 0; k < 8; k++) {
				anns.push({
					brand: "Castore", tpoint: "Socks", hits: 1,
					startPoint: [100 + k * 80, 100 + (k % 4) * 90],
					diagPoint: [160 + k * 80, 160 + (k % 4) * 90],
					aiReview: "added", aiSource: "gemini", aiReason: "same-label #" + (k + 1)
				});
			}
			anns.push({
				brand: "New", tpoint: "Y", hits: 1,
				startPoint: [900, 100], diagPoint: [1000, 180],
				aiReview: "relabel", aiOriginalLabel: "Old|Y",
				aiReason: "relabel #1 Old|Y -> New|Y"
			});
			anns.push({
				brand: "Flag", tpoint: "A", hits: 1,
				startPoint: [50, 800], diagPoint: [120, 880],
				aiReview: "uncertain", aiReason: "uncertain #2 (Flag|A)"
			});
			anns.push({ brand: "Manual", tpoint: "X", hits: 1, startPoint: [40, 40], diagPoint: [90, 90] });
			images[name] = {
				imageName: name, width: 1920, height: 1080,
				aiStatus: "needs_review",
				aiReason: "missing: Hero|Board; uncertain #2 (Flag|A); relabel #1 Old|Y -> New|Y; added #1 (Castore|Socks); not checked by Gemini",
				annotations: anns,
				aiDeleted: [
					{ brand: "Hero", tpoint: "Board", hits: 1, startPoint: [1400, 700], diagPoint: [1500, 800], aiReview: "deleted", aiReason: "delete #1 (Hero|Board)" }
				]
			};
		} else if (i === 2) {
			images[name] = {
				imageName: name, width: 1920, height: 1080,
				aiStatus: "needs_review",
				aiReason: "added #1 (Castore|Socks)",
				annotations: [
					{ brand: "Castore", tpoint: "Socks", hits: 1, startPoint: [400, 400], diagPoint: [520, 500], aiReview: "added", aiSource: "gemini", aiReason: "frame2" }
				]
			};
		} else if (i === 3) {
			images[name] = {
				imageName: name, width: 1920, height: 1080,
				aiStatus: "auto_ok",
				aiReason: "",
				annotations: [
					{ brand: "Castore", tpoint: "Socks", hits: 1, startPoint: [200, 200], diagPoint: [300, 280] }
				]
			};
		} else if (i % 3 === 0) {
			images[name] = {
				imageName: name, width: 1920, height: 1080,
				aiStatus: "auto_ok",
				annotations: [{ brand: "Castore", tpoint: "Socks", hits: 1, startPoint: [10, 10], diagPoint: [40, 40] }]
			};
		} else {
			images[name] = {
				imageName: name, width: 1920, height: 1080,
				aiStatus: "needs_review",
				aiReason: i % 5 === 0 ? "not checked by Gemini" : ("missing: L" + i),
				annotations: [{ brand: "Castore", tpoint: "Socks", hits: 1, startPoint: [10, 10], diagPoint: [40, 40] }]
			};
		}
	}
	/* Map first three to loaded board image names. */
	images["00001"] = images["00001"];
	images["00002"] = images["00002"];
	images["00003"] = images["00003"];
	return { project: "audit", currentImage: "00001", images };
});

const t0 = Date.now();
await page.evaluate((doc) => {
	AnnoAiApplyReviewDoc(doc, { merge: false, silent: true });
}, auditDoc);
const ingestMs = Date.now() - t0;
t("audit: ingest ~1500 frames is usable", ingestMs < 15000);

await page.waitForFunction(() => AnnoAi.undoTargets().filter((x) => x.kind === "added").length >= 8);

/* Counts follow imIndices (loaded project). Expand indices to exercise ~1500-frame filter UI. */
let snap = await page.evaluate(() => {
	window.__auditOldIndices = imIndices.slice();
	const big = [];
	for (let i = 1; i <= 1500; i++) big.push(String(i).padStart(5, "0"));
	imIndices = big;
	syncAiReviewUi();
	const c = AnnoAi.counts();
	const texts = [...document.querySelectorAll("#aiReviewFilter .ai-filter-btn")].map((b) => b.textContent.trim());
	const reason = (document.querySelector("#aiReasonHint .ai-reason-text") || {}).textContent || "";
	const badge = (document.getElementById("frameAiStatus") || {}).textContent || "";
	const rows = document.querySelectorAll("#aiFrameBoxList .ai-frame-box-row").length;
	/* Restore real board indices for subsequent board tests. */
	imIndices = window.__auditOldIndices;
	invalidateFrameImageIndex && invalidateFrameImageIndex();
	syncAiReviewUi();
	return { c, texts, reason, badge, rows, triage: AnnoAi.isTriageOnly() };
});
t("audit: counts cover ~1500 frames", snap.c.total >= 1500 && snap.c.needs > 400 && snap.c.ok > 400);
t("audit: filter labels show full 4-digit counts",
	snap.texts.some((x) => /Όλα\s+\d{4}/.test(x)) &&
	snap.texts.some((x) => /Προς έλεγχο\s+\d{3,}/.test(x)) &&
	snap.texts.every((x) => !/\(\d+\)/.test(x)));
t("audit: heavy frame list has many change rows", snap.rows >= 10);
t("audit: reason bar shows server-style fragments",
	/missing|uncertain|relabel|not checked|λείπει|Gemini/i.test(snap.reason + snap.badge));
t("audit: not triage-only for normal review doc", snap.triage === false);

await page.screenshot({ path: path.join(artifacts, "ai-audit-heavy-frame.png") });

/* Removal path matrix on frame 1 — each path removes exactly one intended box. */
async function addedReasons() {
	return page.evaluate(() =>
		(allAnnotations.images["00001"].annotations || [])
			.filter((a) => a.aiReview === "added")
			.map((a) => a.aiReason)
			.sort()
	);
}

let before = await addedReasons();
t("audit: start with 8 same-label added", before.length === 8);

/* Row ↩ */
await page.click('#aiFrameBoxList .ai-frame-box-row[data-ai-undo="added"] .ai-box-undo-btn');
let after = await addedReasons();
t("audit: row ↩ removes exactly one added", after.length === before.length - 1);
before = after;

/* On-image ↩ */
const hover = await page.evaluate(() => {
	const box = document.getElementById("box").getBoundingClientRect();
	const t = AnnoAi.undoTargets().find((x) => x.kind === "added");
	return { x: box.left + t.x + t.w / 2, y: box.top + t.y + t.h / 2, reason: t.needle.aiReason };
});
await page.mouse.move(hover.x, hover.y);
await page.waitForFunction(() => document.querySelector("#aiBoxUndoLayer .ai-box-undo-btn"));
await page.click("#aiBoxUndoLayer .ai-box-undo-btn");
after = await addedReasons();
t("audit: on-image ↩ removes hovered added only", after.length === before.length - 1 && !after.includes(hover.reason));
before = after;

/* Shift+Z hovered */
const hover2 = await page.evaluate(() => {
	const box = document.getElementById("box").getBoundingClientRect();
	const t = AnnoAi.undoTargets().filter((x) => x.kind === "added")[0];
	return { x: box.left + t.x + t.w / 2, y: box.top + t.y + t.h / 2, reason: t.needle.aiReason };
});
await page.mouse.move(hover2.x, hover2.y);
await page.waitForFunction(() => (_aiUndoHover.activeKey || "").indexOf("added:") === 0);
await page.keyboard.down("Shift");
await page.keyboard.press("KeyZ");
await page.keyboard.up("Shift");
after = await addedReasons();
t("audit: Shift+Z hovered removes one", after.length === before.length - 1 && !after.includes(hover2.reason));
before = after;

/* Select + Shift+Z */
await page.click('#aiFrameBoxList .ai-frame-box-row[data-ai-undo="added"]');
await page.mouse.move(5, 5);
await page.keyboard.down("Shift");
await page.keyboard.press("KeyZ");
await page.keyboard.up("Shift");
after = await addedReasons();
t("audit: Shift+Z selected removes one", after.length === before.length - 1);
before = after;

/* Z on highlighted AI box */
snap = await page.evaluate(() => {
	const poly = [...brd.objectsList].find((o) => o.annotation && o.annotation.aiReview === "added");
	const reason = poly.annotation.aiReason;
	highlighted.length = 0;
	highlighted.push(brd, poly);
	window.__liveUserDelete = true;
	try { removeHighlightedObj(); } finally { window.__liveUserDelete = false; }
	const left = (allAnnotations.images["00001"].annotations || []).filter((a) => a.aiReview === "added").map((a) => a.aiReason);
	return { reason, left, status: allAnnotations.images["00001"].aiStatus };
});
t("audit: Z removes highlighted AI box and keeps needs_review", snap.left.length === before.length - 1 && !snap.left.includes(snap.reason) && snap.status === "needs_review");
before = snap.left;

/* multi-select Delete */
snap = await page.evaluate(() => {
	const poly = [...brd.objectsList].find((o) => o.annotation && o.annotation.aiReview === "added");
	const reason = poly.annotation.aiReason;
	MS.sel = [poly];
	msDeleteSelected();
	const left = (allAnnotations.images["00001"].annotations || []).filter((a) => a.aiReview === "added").map((a) => a.aiReason);
	return { reason, left, status: allAnnotations.images["00001"].aiStatus };
});
t("audit: msDeleteSelected syncs AI meta", snap.left.length === before.length - 1 && snap.status === "needs_review");
before = snap.left;

/* Frame undo clears undoable AI changes; advisory reasons (missing/uncertain/not checked) may remain. */
await page.evaluate(() => annoAiUndoFrame(imName));
snap = await page.evaluate(() => ({
	added: (allAnnotations.images["00001"].annotations || []).filter((a) => a.aiReview === "added").length,
	relabel: (allAnnotations.images["00001"].annotations || []).filter((a) => a.aiReview === "relabel").length,
	deleted: (allAnnotations.images["00001"].aiDeleted || []).length,
	uncertain: (allAnnotations.images["00001"].annotations || []).filter((a) => a.aiReview === "uncertain").length,
	status: allAnnotations.images["00001"].aiStatus,
	reason: String(allAnnotations.images["00001"].aiReason || "")
}));
t("audit: frame undo clears added/relabel/deleted", snap.added === 0 && snap.relabel === 0 && snap.deleted === 0);
t("audit: frame undo keeps advisory needs_review when uncertain/missing remain",
	snap.uncertain >= 1 && snap.status === "needs_review" && /missing|uncertain|not checked/i.test(snap.reason));

/* Pure Gemini-added frame → removing last added flips to auto_ok under Προς έλεγχο */
await page.evaluate((doc) => AnnoAiApplyReviewDoc(doc, { merge: false, silent: true }), auditDoc);
await page.waitForFunction(() => imName === "00002" || true);
await page.evaluate(() => { imReadFlag = true; loadImg(1); });
await page.waitForFunction(() => imName === "00002" && AnnoAi.undoTargets().some((x) => x.kind === "added"));
await page.click('.ai-filter-btn[data-ai-filter="needs"]');
snap = await page.evaluate(() => {
	AnnoAi.setFilter("needs");
	const beforeName = imName;
	annoAiUndoFrame(imName);
	if (typeof jumpToAiFilteredIfNeeded === "function") jumpToAiFilteredIfNeeded();
	else if (typeof AnnoAi.jumpIfNeeded === "function") AnnoAi.jumpIfNeeded();
	return {
		beforeName,
		afterName: imName,
		status: allAnnotations.images["00002"].aiStatus,
		filter: AnnoAi.getFilter(),
		passes: AnnoAi.passes(imName)
	};
});
t("audit: last Gemini-added removal → AI OK", snap.status === "auto_ok");
t("audit: under Προς έλεγχο, auto_ok frame is left for a needs frame",
	snap.filter === "needs" && snap.passes === true && snap.afterName !== "00002");

/* Next-frame accept path (S / __aiAcceptLeave) after panel blur */
await page.evaluate((doc) => AnnoAiApplyReviewDoc(doc, { merge: false, silent: true }), auditDoc);
await page.waitForFunction(() => imName === "00001" || true);
await page.evaluate(() => { if (imName !== "00001") { imReadFlag = true; loadImg(0); } });
await page.waitForFunction(() => imName === "00001");
await page.click('.ai-filter-btn[data-ai-filter="all"]');
snap = await page.evaluate(() => {
	const focused = !!(document.activeElement && document.activeElement.closest && document.activeElement.closest("#aiReviewPanel"));
	window.__aiAcceptLeave = false;
	loadNextImg();
	return { focused, acceptFlagWasSet: true, name: imName };
});
await page.waitForFunction(() => imName === "00002");
t("audit: next-image after filter click works (accept-leave path)", !snap.focused);

/* Bulk undo modal options exist */
snap = await page.evaluate(() => {
	annoAiOpenUndoModal();
	const modal = document.getElementById("aiUndoModal");
	const opts = modal ? [...modal.querySelectorAll("button, [data-ai-undo-action]")].map((b) => b.textContent.trim()).filter(Boolean) : [];
	annoAiCloseUndoModal();
	return { openable: !!modal, opts };
});
t("audit: bulk undo modal opens with options", snap.openable && snap.opts.length >= 1);

/* Layout at multiple viewports with cols folded/unfolded */
for (const vp of [
	{ w: 1366, h: 768, name: "1366x768" },
	{ w: 1536, h: 864, name: "1536x864" },
	{ w: 1920, h: 1080, name: "1920x1080" }
]) {
	await page.setViewportSize({ width: vp.w, height: vp.h });
	snap = await page.evaluate((folded) => {
		const main = document.getElementById("mainPart");
		main.classList.toggle("cols-folded", folded);
		if (typeof refitLoadedBoard === "function") refitLoadedBoard();
		const box = document.getElementById("box").getBoundingClientRect();
		const panel = document.getElementById("aiReviewPanel").getBoundingClientRect();
		const brands = document.getElementById("brands");
		const brandsR = brands ? brands.getBoundingClientRect() : null;
		const overlapPanel = !(panel.right <= box.left + 1 || panel.left >= box.right - 1 ||
			panel.bottom <= box.top + 1 || panel.top >= box.bottom - 1);
		return {
			boxTop: box.top,
			boxW: box.width,
			panelW: panel.width,
			overlapPanel: overlapPanel && panel.width > 40,
			brandsVisible: brandsR ? brandsR.width > 0 : true
		};
	}, false);
	t(`audit: layout ${vp.name} unfolded — panel not overlapping image`, !snap.overlapPanel && snap.boxW > 200);
	snap = await page.evaluate(() => {
		const main = document.getElementById("mainPart");
		main.classList.add("cols-folded");
		const top1 = document.getElementById("box").getBoundingClientRect().top;
		return { top1 };
	});
	const topFolded = snap.top1;
	await page.evaluate(() => {
		document.getElementById("mainPart").classList.remove("cols-folded");
	});
	const topUnfolded = await page.evaluate(() => document.getElementById("box").getBoundingClientRect().top);
	t(`audit: layout ${vp.name} image top stable fold/unfold`, Math.abs(topFolded - topUnfolded) < 12);
	await page.screenshot({ path: path.join(artifacts, `ai-audit-layout-${vp.name}.png`) });
}

await page.setViewportSize({ width: 1920, height: 1080 });
await page.evaluate(() => document.getElementById("mainPart").classList.remove("cols-folded"));

/* Nav + autosave perf smoke on large dataset */
snap = await page.evaluate(() => {
	const tNav0 = performance.now();
	imReadFlag = true; loadImg(1);
	const tNav1 = performance.now();
	imReadFlag = true; loadImg(0);
	const tNav2 = performance.now();
	const tStore0 = performance.now();
	storeAnnotationImg();
	const tStore1 = performance.now();
	return {
		nav1: tNav1 - tNav0,
		nav2: tNav2 - tNav1,
		store: tStore1 - tStore0,
		counts: AnnoAi.counts()
	};
});
t("audit: navigation stays responsive with large AI map", snap.nav1 < 5000 && snap.nav2 < 5000);
t("audit: autosave stays responsive", snap.store < 3000);

/* Triage-only must not show undo chrome / must keep reasons */
const triageDoc = {
	project: "audit",
	currentImage: "00001",
	aiPipeline: { triageOnly: true },
	images: {
		"00001": {
			imageName: "00001", width: 1920, height: 1080,
			aiStatus: "needs_review",
			aiReason: "missing: Hero|Board; uncertain #1 (Castore|Socks)",
			annotations: [
				{ brand: "Castore", tpoint: "Socks", hits: 1, startPoint: [100, 100], diagPoint: [200, 180] }
			]
		}
	}
};
await page.evaluate((doc) => AnnoAiApplyReviewDoc(doc, { merge: false, silent: true }), triageDoc);
snap = await page.evaluate(() => ({
	triage: AnnoAi.isTriageOnly(),
	targets: AnnoAi.undoTargets().length,
	rows: document.querySelectorAll("#aiFrameBoxList .ai-frame-box-row").length,
	panelHidden: document.getElementById("aiReviewPanel").hidden,
	hint: ((document.querySelector("#aiReasonHint .ai-reason-text") || {}).textContent || "")
}));
t("audit: triage-only hides undo targets/list", snap.triage && snap.targets === 0 && snap.rows === 0);
t("audit: triage-only keeps panel + reason chrome", snap.panelHidden === false && /λείπει|λάθος|missing|uncertain/i.test(snap.hint));

/* Plain project without AI JSON — panel hidden, no crash */
await page.evaluate(() => {
	annoAiClear();
	allAnnotations = { images: {}, presets: {} };
	syncAiReviewUi();
});
snap = await page.evaluate(() => ({
	has: AnnoAi.hasAny(),
	panelHidden: document.getElementById("aiReviewPanel").hidden,
	polys: [...brd.objectsList].filter((o) => o.getType && o.getType() === "polygon").length
}));
t("audit: plain/no-AI project hides panel", snap.has === false && snap.panelHidden === true);

await page.screenshot({ path: path.join(artifacts, "ai-audit-plain-project.png") });

await browser.close();
server.close();
console.log("\n" + ok + " audit playwright assertions passed");
console.log("artifacts:", artifacts);
