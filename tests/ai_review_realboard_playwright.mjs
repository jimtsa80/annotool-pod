// Real index.html + JSXGraph regression for AI hover undo / side panel / discard paths.
// Run: node tests/ai_review_realboard_playwright.mjs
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
			png.data[i] = r;
			png.data[i + 1] = g;
			png.data[i + 2] = b;
			png.data[i + 3] = 255;
		}
	}
	fs.writeFileSync(filePath, png.encode());
}

const imgDir = path.join(root, "tests/fixtures/realboard");
const imgA = path.join(imgDir, "00001.png");
const imgB = path.join(imgDir, "00002.png");
writeSolidPng(imgA, 1920, 1080, [32, 48, 64]);
writeSolidPng(imgB, 1920, 1080, [48, 64, 80]);

function contentType(p) {
	if (p.endsWith(".html")) return "text/html; charset=utf-8";
	if (p.endsWith(".js")) return "application/javascript; charset=utf-8";
	if (p.endsWith(".css")) return "text/css; charset=utf-8";
	if (p.endsWith(".png")) return "image/png";
	if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
	if (p.endsWith(".svg")) return "image/svg+xml";
	if (p.endsWith(".woff2")) return "font/woff2";
	if (p.endsWith(".woff")) return "font/woff";
	if (p.endsWith(".ttf")) return "font/ttf";
	return "application/octet-stream";
}

const server = http.createServer((req, res) => {
	const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
	const rel = urlPath === "/" ? "/index.html" : urlPath;
	const filePath = path.join(root, rel.replace(/^\//, ""));
	if (!filePath.startsWith(root) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
		res.writeHead(404);
		res.end("not found");
		return;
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
	prefs.prefsFilename = "realboard-test.txt";
	prefs.projectName = "realboard";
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

await page.setInputFiles("#projectFolder", [imgA, imgB]);
await page.waitForFunction(() => typeof brd !== "undefined" && brd && brd.renderer && typeof imName !== "undefined" && imName && imWidth > 0);

const boardSize = await page.evaluate(() => ({ w: imWidth, h: imHeight, name: imName, n: imIndices.length }));
t("realboard: board fitted from 1920 image", boardSize.n === 2 && boardSize.w > 0 && boardSize.w < 1920 && boardSize.h > 0);

const reviewDoc = {
	project: "realboard",
	currentImage: "00001",
	images: {
		"00001": {
			imageName: "00001",
			width: 1920,
			height: 1080,
			aiStatus: "needs_review",
			aiReason: "added #1 (Castore|Socks); added #2 (Castore|Socks); added #3 (Castore|Socks); delete #1 (Hero|Board); relabel #1 Old|Y -> New|Y",
			annotations: [
				{ brand: "Castore", tpoint: "Socks", hits: 1, startPoint: [700, 300], diagPoint: [800, 380], aiReview: "added", aiSource: "gemini", aiReason: "left socks" },
				{ brand: "Castore", tpoint: "Socks", hits: 1, startPoint: [1500, 600], diagPoint: [1600, 680], aiReview: "added", aiSource: "gemini", aiReason: "right socks" },
				{ brand: "Castore", tpoint: "Socks", hits: 1, startPoint: [1100, 200], diagPoint: [1200, 280], aiReview: "added", aiSource: "gemini", aiReason: "mid socks" },
				{ brand: "New", tpoint: "Y", hits: 1, startPoint: [100, 100], diagPoint: [220, 180], aiReview: "relabel", aiOriginalLabel: "Old|Y" },
				{ brand: "Manual", tpoint: "X", hits: 1, startPoint: [50, 500], diagPoint: [120, 560] }
			],
			aiDeleted: [
				{ brand: "Hero", tpoint: "Board", hits: 1, startPoint: [1200, 700], diagPoint: [1300, 800], aiReview: "deleted" }
			]
		},
		"00002": {
			imageName: "00002",
			width: 1920,
			height: 1080,
			aiStatus: "needs_review",
			aiReason: "added #1 (Castore|Socks)",
			annotations: [
				{ brand: "Castore", tpoint: "Socks", hits: 1, startPoint: [400, 400], diagPoint: [520, 500], aiReview: "added", aiSource: "gemini", aiReason: "frame2" }
			]
		}
	}
};

const boxTopBeforeAi = await page.evaluate(() => document.getElementById("box").getBoundingClientRect().top);

await page.evaluate((doc) => {
	AnnoAiApplyReviewDoc(doc, { merge: false, silent: true });
}, reviewDoc);

await page.waitForFunction(() => {
	const targets = (window.AnnoAi && AnnoAi.undoTargets) ? AnnoAi.undoTargets() : [];
	return targets.filter((t) => t.kind === "added").length >= 3;
});

let snap = await page.evaluate(() => {
	const box = document.getElementById("box").getBoundingClientRect();
	const panel = document.getElementById("aiReviewPanel");
	const listInPanel = !!(panel && panel.contains(document.getElementById("aiFrameBoxList")));
	const reasonInPanel = !!(panel && panel.contains(document.getElementById("aiReasonBar")));
	const wrapInPanel = !!(panel && panel.contains(document.getElementById("aiReviewWrap")));
	const badgeInPanel = !!(panel && panel.contains(document.getElementById("frameAiStatus")));
	const markInPanel = !!(panel && panel.contains(document.getElementById("aiMarkOkBtn")));
	const leftcol = document.getElementById("leftcol");
	const aiAboveImage = !!(leftcol && leftcol.querySelector("#aiFrameBoxList, #aiReasonBar, #aiReviewWrap"));
	const targets = AnnoAi.undoTargets();
	const added = targets.filter((t) => t.kind === "added");
	const deleted = targets.filter((t) => t.kind === "deleted");
	const relabel = targets.filter((t) => t.kind === "relabel");
	const rows = Array.from(document.querySelectorAll("#aiFrameBoxList .ai-frame-box-row")).map((r) => ({
		kind: r.getAttribute("data-ai-undo"),
		index: r.getAttribute("data-ai-index"),
		reason: (r.querySelector(".ai-frame-box-reason") || {}).textContent || ""
	}));
	return {
		frame: imName,
		imWidth,
		imHeight,
		boxTop: box.top,
		panelHidden: !panel || panel.hidden,
		listInPanel, reasonInPanel, wrapInPanel, badgeInPanel, markInPanel, aiAboveImage,
		addedCount: added.length,
		addedIdx: added.map((t) => t.index).sort(),
		deletedCount: deleted.length,
		relabelCount: relabel.length,
		deletedOnBoard: deleted.length === 1 && deleted[0].x >= 0 && deleted[0].y >= 0
			&& deleted[0].x + deleted[0].w <= box.width + 2
			&& deleted[0].y + deleted[0].h <= box.height + 2,
		rows,
		needles: added.every((t) => t.needle && t.needle.startPoint && t.needle.diagPoint)
	};
});

t("realboard: first frame after load has targets", snap.frame === "00001" && snap.addedCount === 3 && snap.relabelCount === 1 && snap.deletedCount === 1);
t("realboard: same-label added indices distinct", snap.addedIdx.join(",") === "0,1,2");
t("realboard: deleted ghost on board (scaled)", snap.deletedOnBoard === true);
t("realboard: list rows present for Shift+Z hover", snap.rows.filter((r) => r.kind === "added").length === 3);
t("realboard: undo targets carry needles", snap.needles === true);
t("realboard: AI panel visible with review JSON", snap.panelHidden === false);
t("realboard: AI chrome lives in side panel", snap.listInPanel && snap.reasonInPanel && snap.wrapInPanel && snap.badgeInPanel && snap.markInPanel);
t("realboard: no AI chrome above image in leftcol", snap.aiAboveImage === false);

const boxTopAfterAi = snap.boxTop;
t("realboard: image top stable with AI panel (no list above)", Math.abs(boxTopAfterAi - boxTopBeforeAi) < 8);

await page.screenshot({ path: path.join(artifacts, "ai-realboard-after-load.png") });

/* --- Select a list row: persistent highlight + selected ring --- */
await page.click('#aiFrameBoxList .ai-frame-box-row[data-ai-undo="added"]');
snap = await page.evaluate(() => {
	const row = document.querySelector("#aiFrameBoxList .ai-frame-box-row.is-selected");
	const ring = document.querySelector("#aiBoxUndoLayer .ai-box-selected-ring");
	return {
		selected: !!(row && row.getAttribute("data-ai-undo") === "added"),
		ring: !!(ring && ring.offsetWidth > 0)
	};
});
t("realboard: clicking list row selects and rings box", snap.selected && snap.ring);
await page.screenshot({ path: path.join(artifacts, "ai-realboard-row-selected.png") });

/* Hover first added box with real mouse, then Shift+Z */
const hoverPts = await page.evaluate(() => {
	const box = document.getElementById("box").getBoundingClientRect();
	const targets = AnnoAi.undoTargets();
	const added = targets.filter((t) => t.kind === "added").sort((a, b) => a.index - b.index);
	return added.map((t) => ({
		index: t.index,
		reason: (t.needle && t.needle.aiReason) || "",
		x: box.left + t.x + t.w / 2,
		y: box.top + t.y + t.h / 2
	}));
});
t("realboard: hover points for added boxes", hoverPts.length >= 2);

await page.mouse.move(hoverPts[1].x, hoverPts[1].y);
await page.waitForFunction(() => {
	const key = (window._aiUndoHover && (_aiUndoHover.activeKey || _aiUndoHover.listKey)) || "";
	return key.indexOf("added:") === 0;
});
await page.keyboard.down("Shift");
await page.keyboard.press("KeyZ");
await page.keyboard.up("Shift");

snap = await page.evaluate(() => {
	const anns = (allAnnotations.images["00001"].annotations || []).filter((a) => a.aiReview === "added");
	const targets = AnnoAi.undoTargets().filter((t) => t.kind === "added");
	return { addedLeft: anns.length, targetLeft: targets.length, labels: anns.map((a) => a.aiReason || "") };
});
t("realboard: Shift+Z removed hovered same-label box only", snap.addedLeft === 2 && snap.targetLeft === 2);

/* List-row ↩ button after Z-delete + store (stale-index regression) */
snap = await page.evaluate(() => {
	const polys = [...brd.objectsList].filter((o) => o.getType && o.getType() === "polygon" && o.annotation && o.annotation.aiReview === "added");
	const victim = polys[0];
	const victimReason = victim.annotation.aiReason;
	highlighted.length = 0;
	highlighted.push(brd, victim);
	window.__liveUserDelete = true;
	try { removeHighlightedObj(); } finally { window.__liveUserDelete = false; }
	const before = (allAnnotations.images["00001"].annotations || []).filter((a) => a.aiReview === "added").map((a) => a.aiReason);
	const rows = [...document.querySelectorAll('#aiFrameBoxList .ai-frame-box-row[data-ai-undo="added"]')].map((r) => ({
		index: r.getAttribute("data-ai-index"),
		reason: (r.querySelector(".ai-frame-box-reason") || {}).textContent || ""
	}));
	return { victimReason, before, rows, status: allAnnotations.images["00001"].aiStatus };
});
t("realboard: plain Z drops added from store+list", snap.before.length === 1 && !snap.before.includes(snap.victimReason) && snap.rows.length === 1);
t("realboard: plain Z keeps needs_review while AI remains", snap.status === "needs_review");

/* Click list ↩ for remaining added */
await page.click('#aiFrameBoxList .ai-frame-box-row[data-ai-undo="added"] .ai-box-undo-btn');
snap = await page.evaluate(() => ({
	added: (allAnnotations.images["00001"].annotations || []).filter((a) => a.aiReview === "added").length,
	relabel: (allAnnotations.images["00001"].annotations || []).filter((a) => a.aiReview === "relabel").length,
	boardAdded: [...brd.objectsList].filter((o) => o.annotation && o.annotation.aiReview === "added").length,
	rows: document.querySelectorAll('#aiFrameBoxList .ai-frame-box-row[data-ai-undo="added"]').length
}));
t("realboard: list ↩ removes remaining added from store+board+list", snap.added === 0 && snap.boardAdded === 0 && snap.rows === 0 && snap.relabel === 1);

/* Relabel list ↩ */
await page.click('#aiFrameBoxList .ai-frame-box-row[data-ai-undo="relabel"] .ai-box-undo-btn');
snap = await page.evaluate(() => ({
	relabel: (allAnnotations.images["00001"].annotations || []).filter((a) => a.aiReview === "relabel").length,
	status: allAnnotations.images["00001"].aiStatus,
	deleted: (allAnnotations.images["00001"].aiDeleted || []).length
}));
t("realboard: list ↩ undoes relabel", snap.relabel === 0);

/* Restore deleted via list ↩ */
await page.click('#aiFrameBoxList .ai-frame-box-row[data-ai-undo="deleted"] .ai-box-undo-btn');
snap = await page.evaluate(() => ({
	deleted: (allAnnotations.images["00001"].aiDeleted || []).length,
	hero: (allAnnotations.images["00001"].annotations || []).some((a) => a.brand === "Hero" && a.tpoint === "Board"),
	status: allAnnotations.images["00001"].aiStatus,
	panelRows: document.querySelectorAll("#aiFrameBoxList .ai-frame-box-row").length
}));
t("realboard: list ↩ restores deleted ghost", snap.deleted === 0 && snap.hero === true);
t("realboard: frame auto_ok when no AI reasons left", snap.status === "auto_ok" && snap.panelRows === 0);

/* Reload review doc for remaining path coverage */
await page.evaluate((doc) => {
	AnnoAiApplyReviewDoc(doc, { merge: false, silent: true });
}, reviewDoc);
await page.waitForFunction(() => AnnoAi.undoTargets().filter((t) => t.kind === "added").length >= 3);

/* Stale index: Z-delete one, store, click ↩ with captured stale needle via RunUndoForTarget */
snap = await page.evaluate(() => {
	const targets = AnnoAi.undoTargets().filter((t) => t.kind === "added").sort((a, b) => a.index - b.index);
	const mid = targets[1];
	const keep = targets[2];
	const polys = [...brd.objectsList].filter((o) => o.annotation && o.annotation.aiReview === "added");
	const polyMid = polys.find((p) => p.annotation.aiReason === mid.needle.aiReason);
	highlighted.length = 0;
	highlighted.push(brd, polyMid);
	/* Remove from board only (simulate incomplete path), then store without rebuild via direct store */
	brd.suspendUpdate();
	for (const d in polyMid.ancestors) brd.removeObject(polyMid.ancestors[d]);
	brd.removeObject(polyMid);
	brd.unsuspendUpdate();
	highlighted.length = 0;
	storeAnnotationImg();
	const staleRowNeedle = keep.needle;
	const staleIndex = keep.index; /* may still be valid or stale depending on order */
	const n = AnnoAi.runUndoForTarget({
		kind: "added",
		index: 99, /* deliberately wrong index */
		key: "added:99",
		needle: staleRowNeedle
	});
	const left = (allAnnotations.images["00001"].annotations || []).filter((a) => a.aiReview === "added").map((a) => a.aiReason);
	return { n, left, removed: staleRowNeedle.aiReason, midGone: !left.includes(mid.needle.aiReason) };
});
t("realboard: needle undo works despite wrong/stale index", snap.n === 1 && !snap.left.includes(snap.removed) && snap.midGone);

/* Shift+Z on selected row */
await page.evaluate((doc) => { AnnoAiApplyReviewDoc(doc, { merge: false, silent: true }); }, reviewDoc);
await page.waitForFunction(() => AnnoAi.undoTargets().filter((t) => t.kind === "added").length >= 3);
await page.click('#aiFrameBoxList .ai-frame-box-row[data-ai-undo="added"]');
await page.mouse.move(10, 10); /* leave list/image hover */
await page.keyboard.down("Shift");
await page.keyboard.press("KeyZ");
await page.keyboard.up("Shift");
snap = await page.evaluate(() => ({
	added: (allAnnotations.images["00001"].annotations || []).filter((a) => a.aiReview === "added").length
}));
t("realboard: Shift+Z acts on selected row without hover", snap.added === 2);

/* Image ↩ button path */
const imgUndo = await page.evaluate(() => {
	const box = document.getElementById("box").getBoundingClientRect();
	const t = AnnoAi.undoTargets().find((x) => x.kind === "added");
	return t ? { x: box.left + t.x + t.w / 2, y: box.top + t.y + t.h / 2 } : null;
});
await page.mouse.move(imgUndo.x, imgUndo.y);
await page.waitForFunction(() => document.querySelector("#aiBoxUndoLayer .ai-box-undo-btn"));
await page.click("#aiBoxUndoLayer .ai-box-undo-btn");
snap = await page.evaluate(() => ({
	added: (allAnnotations.images["00001"].annotations || []).filter((a) => a.aiReview === "added").length
}));
t("realboard: on-image ↩ removes hovered added", snap.added === 1);

/* Bulk modal remove remaining added on frame */
await page.evaluate(() => {
	if (typeof annoAiUndoFrame === "function") annoAiUndoFrame(imName);
});
snap = await page.evaluate(() => ({
	added: (allAnnotations.images["00001"].annotations || []).filter((a) => a.aiReview === "added").length,
	relabel: (allAnnotations.images["00001"].annotations || []).filter((a) => a.aiReview === "relabel").length,
	deleted: (allAnnotations.images["00001"].aiDeleted || []).length
}));
t("realboard: frame undo clears added/relabel/deleted", snap.added === 0 && snap.relabel === 0 && snap.deleted === 0);

/* Navigation + zoom on frame 2 (paths that were already fine) */
await page.evaluate((doc) => { AnnoAiApplyReviewDoc(doc, { merge: false, silent: true }); }, reviewDoc);
await page.waitForFunction(() => AnnoAi.undoTargets().some((t) => t.kind === "added"));
const topOnFrame1 = await page.evaluate(() => document.getElementById("box").getBoundingClientRect().top);
await page.evaluate(() => {
	if (typeof loadNextImg === "function") loadNextImg();
	else {
		imReadFlag = true;
		loadImg(1);
	}
});
await page.waitForFunction(() => imName === "00002" && AnnoAi.undoTargets().some((t) => t.kind === "added"));
snap = await page.evaluate(() => ({
	frame: imName,
	added: AnnoAi.undoTargets().filter((t) => t.kind === "added").length,
	boxTop: document.getElementById("box").getBoundingClientRect().top,
	panelHidden: document.getElementById("aiReviewPanel").hidden
}));
t("realboard: after navigation targets rebuilt", snap.frame === "00002" && snap.added === 1);
t("realboard: image top stable across frames with/without many AI rows", Math.abs(snap.boxTop - topOnFrame1) < 8);
t("realboard: panel stays open on next AI frame", snap.panelHidden === false);

await page.evaluate(() => { if (typeof refitLoadedBoard === "function") refitLoadedBoard(); });
await page.waitForFunction(() => AnnoAi.undoTargets().some((t) => t.kind === "added"));
snap = await page.evaluate(() => ({
	added: AnnoAi.undoTargets().filter((t) => t.kind === "added").length,
	imWidth
}));
t("realboard: after refit targets rebuilt", snap.added === 1);

await page.evaluate(() => {
	if (brd && typeof brd.zoomIn === "function") brd.zoomIn();
	else if (brd && typeof brd.applyZoom === "function") brd.applyZoom();
	else if (typeof paintAiBoxUndoLayer === "function") paintAiBoxUndoLayer();
});
snap = await page.evaluate(() => {
	const targets = AnnoAi.undoTargets().filter((t) => t.kind === "added");
	return { n: targets.length, t: targets[0] || null };
});
t("realboard: after zoom still has added target", snap.n === 1 && snap.t && snap.t.w > 0 && snap.t.h > 0);

const zoomPt = await page.evaluate(() => {
	const box = document.getElementById("box").getBoundingClientRect();
	const t = AnnoAi.undoTargets().find((x) => x.kind === "added");
	return { x: box.left + t.x + t.w / 2, y: box.top + t.y + t.h / 2 };
});
await page.mouse.move(zoomPt.x, zoomPt.y);
await page.keyboard.down("Shift");
await page.keyboard.press("KeyZ");
await page.keyboard.up("Shift");
snap = await page.evaluate(() => ({
	added: (allAnnotations.images["00002"].annotations || []).filter((a) => a.aiReview === "added").length,
	status: allAnnotations.images["00002"].aiStatus
}));
t("realboard: Shift+Z works after zoom", snap.added === 0);
t("realboard: last added removal flips frame to auto_ok", snap.status === "auto_ok");

await page.screenshot({ path: path.join(artifacts, "ai-realboard-after-undo.png") });

await browser.close();
server.close();
console.log("\n" + ok + " realboard playwright assertions passed");
console.log("artifacts:", artifacts);
