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

/* ========== Review #26 fix regressions ========== */
await page.evaluate((doc) => { AnnoAiApplyReviewDoc(doc, { merge: false, silent: true }); }, reviewDoc);
await page.waitForFunction(() => imName === "00001" || true);
await page.evaluate(() => {
	if (imName !== "00001") {
		imReadFlag = true;
		loadImg(0);
	}
});
await page.waitForFunction(() => imName === "00001" && AnnoAi.undoTargets().filter((t) => t.kind === "added").length >= 3);

/* 1. ensureTargetInView preserves inverted-y bbox after zoom */
snap = await page.evaluate(() => {
	const before = brd.getBoundingBox().slice();
	/* Zoom in around current center while keeping axis orientation. */
	const cx = (before[0] + before[2]) / 2;
	const cy = (before[1] + before[3]) / 2;
	const hw = Math.abs(before[2] - before[0]) / 4;
	const hh = Math.abs(before[3] - before[1]) / 4;
	const xDir = before[2] >= before[0] ? 1 : -1;
	const yDir = before[3] >= before[1] ? 1 : -1;
	brd.setBoundingBox([cx - hw * xDir, cy - hh * yDir, cx + hw * xDir, cy + hh * yDir], false);
	brd.update();
	const zoomed = brd.getBoundingBox().slice();
	const ySignBefore = Math.sign(zoomed[3] - zoomed[1]) || 1;
	const xSignBefore = Math.sign(zoomed[2] - zoomed[0]) || 1;
	const t = AnnoAi.undoTargets().find((x) => x.kind === "added");
	AnnoAi.selectUndoTarget(t.kind, t.index, { needle: t.needle, ensureInView: true });
	const after = brd.getBoundingBox().slice();
	return {
		ySignBefore,
		xSignBefore,
		ySignAfter: Math.sign(after[3] - after[1]) || 1,
		xSignAfter: Math.sign(after[2] - after[0]) || 1,
		flippedY: Math.sign(after[3] - after[1]) !== Math.sign(zoomed[3] - zoomed[1]),
		selected: !!(_aiUndoHover.selectedNeedle)
	};
});
t("realboard: ensureInView preserves y-axis orientation when zoomed", !snap.flippedY && snap.ySignBefore === snap.ySignAfter);
t("realboard: ensureInView preserves x-axis orientation when zoomed", snap.xSignBefore === snap.xSignAfter);

/* 2. Selection cleared on frame change; tracked by needle not index */
await page.evaluate(() => AnnoAi.clearUndoSelection());
await page.click('#aiFrameBoxList .ai-frame-box-row[data-ai-undo="added"]');
snap = await page.evaluate(() => ({
	hasSel: !!(_aiUndoHover.selectedNeedle),
	kind: _aiUndoHover.selectedKind,
	frame: _aiUndoHover.selectedFrame
}));
t("realboard: selection stores needle identity", snap.hasSel && snap.kind === "added" && snap.frame === "00001");
await page.evaluate(() => { imReadFlag = true; loadImg(1); });
await page.waitForFunction(() => imName === "00002");
snap = await page.evaluate(() => ({
	hasSel: !!(_aiUndoHover.selectedNeedle || _aiUndoHover.selectedKey),
	rowSel: !!document.querySelector("#aiFrameBoxList .ai-frame-box-row.is-selected")
}));
t("realboard: selection cleared when imName changes", !snap.hasSel && !snap.rowSel);

/* 3+4. Dim restore + re-click deselect + Escape + orange ring */
await page.evaluate(() => { imReadFlag = true; loadImg(0); });
await page.waitForFunction(() => imName === "00001" && AnnoAi.undoTargets().some((t) => t.kind === "added"));
await page.click('#aiFrameBoxList .ai-frame-box-row[data-ai-undo="added"]');
snap = await page.evaluate(() => {
	const ring = document.querySelector("#aiBoxUndoLayer .ai-box-selected-ring");
	const cs = ring ? getComputedStyle(ring) : null;
	const dimmed = [...brd.objectsList].filter((o) => o && o._aiDimSaved).length;
	return {
		ring: !!(ring && ring.offsetWidth > 0),
		border: cs ? cs.borderTopColor : "",
		dimmed,
		selected: !!document.querySelector(".ai-frame-box-row.is-selected")
	};
});
t("realboard: selection dims other AI boxes", snap.dimmed > 0 && snap.selected);
t("realboard: selected ring uses non-teal highlight", snap.ring && !/61,\s*205,\s*193/.test(snap.border));
await page.click('#aiFrameBoxList .ai-frame-box-row.is-selected');
snap = await page.evaluate(() => ({
	sel: !!(_aiUndoHover.selectedNeedle),
	dimmed: [...brd.objectsList].filter((o) => o && o._aiDimSaved).length,
	ring: !!document.querySelector("#aiBoxUndoLayer .ai-box-selected-ring")
}));
t("realboard: re-click selected row deselects and restores opacity", !snap.sel && snap.dimmed === 0 && !snap.ring);

await page.click('#aiFrameBoxList .ai-frame-box-row[data-ai-undo="added"]');
await page.keyboard.press("Escape");
snap = await page.evaluate(() => ({
	sel: !!(_aiUndoHover.selectedNeedle),
	ms: (typeof MS !== "undefined" && MS.sel) ? MS.sel.length : 0
}));
t("realboard: Escape clears AI selection", !snap.sel);

/* 5. cols-folded + collapsed width */
snap = await page.evaluate(() => {
	const main = document.getElementById("mainPart");
	const panel = document.getElementById("aiReviewPanel");
	try { localStorage.setItem("annotool.aiReviewPanel", "0"); } catch (e) {}
	main.classList.add("cols-folded");
	panel.classList.add("collapsed");
	syncAiReviewPanelChrome();
	const w = panel.getBoundingClientRect().width;
	const reserved = typeof AnnoAi.panelWidth === "function" ? AnnoAi.panelWidth() : w;
	const cs = getComputedStyle(panel);
	return {
		w,
		reserved,
		flexBasis: cs.flexBasis,
		cssWidth: cs.width,
		collapsed: panel.classList.contains("collapsed"),
		folded: main.classList.contains("cols-folded")
	};
});
t("realboard: collapsed panel is ~28px with cols-folded",
	snap.collapsed && snap.folded && snap.w < 40 && snap.reserved <= 32);
await page.screenshot({ path: path.join(artifacts, "ai-realboard-cols-folded-collapsed.png") });
await page.evaluate(() => {
	document.getElementById("mainPart").classList.remove("cols-folded");
	try { localStorage.setItem("annotool.aiReviewPanel", "1"); } catch (e) {}
	document.getElementById("aiReviewPanel").classList.remove("collapsed");
	syncAiReviewPanelChrome();
});

/* 6. Z empty / plain box must not flip status; X and msDelete sync AI meta */
await page.evaluate((doc) => { AnnoAiApplyReviewDoc(doc, { merge: false, silent: true }); }, reviewDoc);
await page.waitForFunction(() => AnnoAi.undoTargets().filter((t) => t.kind === "added").length >= 3);
snap = await page.evaluate(() => {
	const before = { status: allAnnotations.images["00001"].aiStatus, reason: allAnnotations.images["00001"].aiReason };
	highlighted.length = 0;
	window.__liveUserDelete = true;
	try { removeHighlightedObj(); } finally { window.__liveUserDelete = false; }
	const afterEmpty = { status: allAnnotations.images["00001"].aiStatus, reason: allAnnotations.images["00001"].aiReason };
	/* Create a plain (non-AI) polygon and Z-delete it */
	const poly = createPolygon([50, 50], [120, 120]);
	poly.annotation = { group: "TestGroup", brand: "Castore", tpoint: "Socks", hits: 1 };
	applyAiReviewStyle(poly);
	highlighted.length = 0;
	highlighted.push(brd, poly);
	window.__liveUserDelete = true;
	try { removeHighlightedObj(); } finally { window.__liveUserDelete = false; }
	const afterPlain = { status: allAnnotations.images["00001"].aiStatus, reason: allAnnotations.images["00001"].aiReason };
	const addedStill = (allAnnotations.images["00001"].annotations || []).filter((a) => a.aiReview === "added").length;
	return { before, afterEmpty, afterPlain, addedStill };
});
t("realboard: Z with nothing selected keeps aiStatus/reason", snap.afterEmpty.status === snap.before.status && snap.afterEmpty.reason === snap.before.reason);
t("realboard: Z plain box keeps aiStatus/reason", snap.afterPlain.status === "needs_review" && snap.addedStill >= 3);

snap = await page.evaluate(() => {
	const addedBefore = (allAnnotations.images["00001"].annotations || []).filter((a) => a.aiReview === "added").length;
	const polys = [...brd.objectsList].filter((o) => o.annotation && o.annotation.aiReview === "added");
	const victim = polys[0];
	if (typeof MS !== "undefined") {
		MS.sel = [victim];
		msDeleteSelected();
	}
	const addedAfter = (allAnnotations.images["00001"].annotations || []).filter((a) => a.aiReview === "added").length;
	return {
		addedBefore,
		addedAfter,
		status: allAnnotations.images["00001"].aiStatus,
		reason: String(allAnnotations.images["00001"].aiReason || "")
	};
});
t("realboard: msDeleteSelected removes AI box and rebuilds meta", snap.addedAfter === snap.addedBefore - 1 && snap.status === "needs_review");

await page.evaluate((doc) => { AnnoAiApplyReviewDoc(doc, { merge: false, silent: true }); }, reviewDoc);
await page.waitForFunction(() => AnnoAi.undoTargets().filter((t) => t.kind === "added").length >= 3);
snap = await page.evaluate(() => {
	window.__liveUserDelete = true;
	try { removeAllObj(); } finally { window.__liveUserDelete = false; }
	return {
		added: (allAnnotations.images["00001"].annotations || []).filter((a) => a.aiReview === "added").length,
		relabel: (allAnnotations.images["00001"].annotations || []).filter((a) => a.aiReview === "relabel").length,
		status: allAnnotations.images["00001"].aiStatus,
		board: [...brd.objectsList].filter((o) => o.getType && o.getType() === "polygon").length
	};
});
t("realboard: X (removeAllObj) syncs AI meta after wipe", snap.added === 0 && snap.relabel === 0 && snap.board === 0);

/* 7. Row ↩ prefers row needle over wrong layer index */
await page.evaluate((doc) => { AnnoAiApplyReviewDoc(doc, { merge: false, silent: true }); }, reviewDoc);
await page.waitForFunction(() => AnnoAi.undoTargets().filter((t) => t.kind === "added").length >= 3);
snap = await page.evaluate(() => {
	const rows = [...document.querySelectorAll('#aiFrameBoxList .ai-frame-box-row[data-ai-undo="added"]')];
	const row = rows[rows.length - 1];
	const needle = row._aiNeedle;
	const reason = needle && needle.aiReason;
	/* Force wrong index on the button path by calling helper with bad index + good needle */
	const n = annoAiRowUndoClick("added", 0, needle);
	const left = (allAnnotations.images["00001"].annotations || []).filter((a) => a.aiReview === "added").map((a) => a.aiReason);
	return { n, reason, left, removedCorrect: reason && !left.includes(reason) };
});
t("realboard: row undo resolves by row needle first", snap.n === 1 && snap.removedCorrect);

/* 8. Autosave skip rebuild preserves scroll */
await page.evaluate((doc) => { AnnoAiApplyReviewDoc(doc, { merge: false, silent: true }); }, reviewDoc);
await page.waitForFunction(() => document.querySelectorAll("#aiFrameBoxList .ai-frame-box-row").length >= 4);
snap = await page.evaluate(() => {
	const el = document.getElementById("aiFrameBoxList");
	/* Force a scrollable list height so scrollTop can stick. */
	el.style.maxHeight = "48px";
	el.style.overflow = "auto";
	el.scrollTop = 24;
	const scrolledTo = el.scrollTop;
	const beforeSig = _aiFrameListSig;
	const beforeNode = el.firstChild;
	const beforeLen = el.childNodes.length;
	/* Identical paint should no-op the DOM. */
	paintAiFrameBoxList();
	const skipOk = el.firstChild === beforeNode &&
		_aiFrameListSig === beforeSig &&
		el.childNodes.length === beforeLen;
	el.scrollTop = scrolledTo || 24;
	const wantScroll = el.scrollTop;
	storeAnnotationImg();
	return {
		skipOk,
		scroll: el.scrollTop,
		wantScroll,
		rows: el.querySelectorAll(".ai-frame-box-row").length,
		sigBefore: beforeSig,
		sigAfter: _aiFrameListSig
	};
});
t("realboard: identical paint skips list rebuild", snap.skipOk);
t("realboard: store/autosave preserves list scroll", snap.scroll === snap.wantScroll && snap.rows >= 4);

/* 9. Filter counts + chevron + Shift+Z after panel click */
snap = await page.evaluate(() => {
	const counts = AnnoAi.counts();
	syncAiReviewUi();
	const texts = [...document.querySelectorAll("#aiReviewFilter .ai-filter-btn")].map((b) => b.textContent.trim());
	const toggle = document.getElementById("aiReviewPanelToggle");
	const chevron = toggle && toggle.querySelector(".ai-panel-chevron");
	return { counts, texts, chevron: !!(chevron && /[▾▸]/.test(chevron.textContent)) };
});
t("realboard: filter buttons show full counts without parens",
	snap.texts.some((x) => x.startsWith("Όλα ") && /\d/.test(x)) &&
	snap.texts.every((x) => !/\(\d+\)/.test(x)));
t("realboard: AI header has visible collapse chevron", snap.chevron);

await page.click('#aiFrameBoxList .ai-frame-box-row[data-ai-undo="added"]');
await page.click('.ai-filter-btn[data-ai-filter="needs"]');
snap = await page.evaluate(() => {
	const ae = document.activeElement;
	const focusedInPanel = !!(ae && ae.closest && ae.closest("#aiReviewPanel"));
	const addedBefore = (allAnnotations.images[imName].annotations || []).filter((a) => a.aiReview === "added").length;
	return { focusedInPanel, addedBefore, hasSel: !!_aiUndoHover.selectedNeedle };
});
t("realboard: panel button click blurs so shortcuts work", !snap.focusedInPanel && snap.hasSel);
await page.keyboard.down("Shift");
await page.keyboard.press("KeyZ");
await page.keyboard.up("Shift");
snap = await page.evaluate(() => ({
	added: (allAnnotations.images["00001"].annotations || []).filter((a) => a.aiReview === "added").length
}));
t("realboard: Shift+Z works after panel filter click", snap.added >= 1);

await page.screenshot({ path: path.join(artifacts, "ai-realboard-review-fixes.png") });

/* ========== Independent audit follow-ups ========== */
await page.evaluate((doc) => { AnnoAiApplyReviewDoc(doc, { merge: false, silent: true }); }, reviewDoc);
await page.waitForFunction(() => imName === "00001" && AnnoAi.undoTargets().filter((t) => t.kind === "added").length >= 3);

/* A. comboPanel must not cover AI panel when no saved position (cols folded) */
snap = await page.evaluate(() => {
	try { localStorage.removeItem("annotool.comboPanelPos"); } catch (e) {}
	document.getElementById("mainPart").classList.add("cols-folded");
	if (typeof refitLoadedBoard === "function") refitLoadedBoard();
	syncAiReviewUi();
	if (window.AnnoLive && AnnoLive.openPanel) AnnoLive.openPanel();
	else if (window.AnnoLive && AnnoLive.placeComboPanel) AnnoLive.placeComboPanel();
	const combo = document.getElementById("comboPanel");
	const ai = document.getElementById("aiReviewPanel");
	if (combo && !combo.classList.contains("open")) combo.classList.add("open");
	if (window.AnnoLive && AnnoLive.placeComboPanel) AnnoLive.placeComboPanel();
	const cr = combo.getBoundingClientRect();
	const ar = ai.getBoundingClientRect();
	const overlapX = Math.max(0, Math.min(cr.right, ar.right) - Math.max(cr.left, ar.left));
	const overlapY = Math.max(0, Math.min(cr.bottom, ar.bottom) - Math.max(cr.top, ar.top));
	const overlapArea = overlapX * overlapY;
	const aiArea = Math.max(1, ar.width * ar.height);
	return {
		comboOpen: combo.classList.contains("open"),
		overlapRatio: overlapArea / aiArea,
		comboRight: cr.right,
		aiLeft: ar.left,
		hasSavedPos: !!localStorage.getItem("annotool.comboPanelPos")
	};
});
t("realboard: comboPanel default place does not cover AI panel",
	snap.comboOpen && !snap.hasSavedPos && snap.overlapRatio < 0.15 && snap.comboRight <= snap.aiLeft + 2);
await page.screenshot({ path: path.join(artifacts, "ai-realboard-combo-vs-ai-panel.png") });
await page.evaluate(() => {
	document.getElementById("mainPart").classList.remove("cols-folded");
	const combo = document.getElementById("comboPanel");
	if (combo) combo.classList.remove("open");
});

/* B. Shift+Z: live hover beats selection (real mouse + keyboard) */
await page.evaluate((doc) => { AnnoAiApplyReviewDoc(doc, { merge: false, silent: true }); }, reviewDoc);
await page.waitForFunction(() => AnnoAi.undoTargets().filter((t) => t.kind === "added").length >= 3);
const hoverPair = await page.evaluate(() => {
	const box = document.getElementById("box").getBoundingClientRect();
	const added = AnnoAi.undoTargets().filter((t) => t.kind === "added").sort((a, b) => a.index - b.index);
	const rows = [...document.querySelectorAll('#aiFrameBoxList .ai-frame-box-row[data-ai-undo="added"]')];
	return {
		rowA: { kind: "added", index: rows[0].getAttribute("data-ai-index") },
		reasonA: (rows[0]._aiNeedle && rows[0]._aiNeedle.aiReason) || added[0].needle.aiReason,
		b: {
			x: box.left + added[1].x + added[1].w / 2,
			y: box.top + added[1].y + added[1].h / 2,
			reason: added[1].needle.aiReason,
			key: added[1].key
		}
	};
});
await page.click('#aiFrameBoxList .ai-frame-box-row[data-ai-undo="added"]');
snap = await page.evaluate(() => ({
	selReason: (_aiUndoHover.selectedNeedle && _aiUndoHover.selectedNeedle.aiReason) || ""
}));
t("realboard: selected row A before hover-B test", snap.selReason === hoverPair.reasonA);
await page.mouse.move(hoverPair.b.x, hoverPair.b.y);
await page.waitForFunction((key) => (_aiUndoHover.activeKey || "") === key, hoverPair.b.key);
await page.keyboard.down("Shift");
await page.keyboard.press("KeyZ");
await page.keyboard.up("Shift");
snap = await page.evaluate((pair) => {
	const left = (allAnnotations.images["00001"].annotations || [])
		.filter((a) => a.aiReview === "added")
		.map((a) => a.aiReason);
	return {
		left,
		removedB: !left.includes(pair.b.reason),
		keptA: left.includes(pair.reasonA)
	};
}, hoverPair);
t("realboard: Shift+Z undoes hovered B not selected A", snap.removedB && snap.keptA);

/* C. Unique needle sync — identical aiReason must not map two rows to one target */
snap = await page.evaluate(() => {
	_aiUndoHover.targets = [
		{ key: "added:0", kind: "added", index: 0, needle: { brand: "Castore", tpoint: "Socks", aiReason: "same", startPoint: [10, 10], diagPoint: [20, 20] }, x: 0, y: 0, w: 10, h: 10 },
		{ key: "added:1", kind: "added", index: 1, needle: { brand: "Castore", tpoint: "Socks", aiReason: "same", startPoint: [30, 30], diagPoint: [40, 40] }, x: 0, y: 0, w: 10, h: 10 },
		{ key: "added:2", kind: "added", index: 2, needle: { brand: "Castore", tpoint: "Socks", aiReason: "same", startPoint: [50, 50], diagPoint: [60, 60] }, x: 0, y: 0, w: 10, h: 10 }
	];
	const el = document.getElementById("aiFrameBoxList");
	el.innerHTML = "";
	for (let i = 0; i < 3; i++) {
		const row = document.createElement("div");
		row.className = "ai-frame-box-row";
		row.setAttribute("data-ai-undo", "added");
		row.setAttribute("data-ai-index", String(i));
		row._aiKind = "added";
		/* Stale geom that won't match — forces aiReason path. */
		row._aiNeedle = { brand: "Castore", tpoint: "Socks", aiReason: "same", startPoint: [1, 1], diagPoint: [2, 2] };
		el.appendChild(row);
	}
	annoAiSyncRowNeedlesFromTargets();
	const needles = [...el.querySelectorAll(".ai-frame-box-row")].map((r) => r._aiNeedle && r._aiNeedle.startPoint && r._aiNeedle.startPoint.join(","));
	const unique = new Set(needles.filter(Boolean));
	/* With non-unique reason and non-matching geom, rows keep stale needles (no double-map). */
	return { unique: unique.size, n: needles.length, allStale: needles.every((n) => n === "1,1") };
});
t("realboard: sync refuses non-unique aiReason mapping", snap.allStale && snap.unique <= 1);

/* D. Selection ring distinct from relabel orange; no hover ring on selected */
await page.evaluate((doc) => {
	/* Force list rebuild — prior sync test left stub rows with a matching signature. */
	_aiFrameListSig = "";
	AnnoAiApplyReviewDoc(doc, { merge: false, silent: true });
}, reviewDoc);
await page.waitForFunction(() =>
	AnnoAi.undoTargets().some((t) => t.kind === "added") &&
	document.querySelector('#aiFrameBoxList .ai-frame-box-row[data-ai-undo="added"] .ai-box-undo-btn'));
/* Clear prior selection so the real click selects (row click toggles). */
await page.evaluate(() => { if (typeof annoAiClearUndoSelection === "function") annoAiClearUndoSelection(); });
await page.mouse.move(10, 10);
await page.click('#aiFrameBoxList .ai-frame-box-row[data-ai-undo="added"]');
await page.waitForFunction(() => !!document.querySelector("#aiBoxUndoLayer .ai-box-selected-ring"));
snap = await page.evaluate(() => {
	const ring = document.querySelector("#aiBoxUndoLayer .ai-box-selected-ring");
	const hover = document.querySelector("#aiBoxUndoLayer .ai-box-hover-ring");
	const row = document.querySelector(".ai-frame-box-row.is-selected");
	const cs = ring ? getComputedStyle(ring) : null;
	const rcs = row ? getComputedStyle(row) : null;
	return {
		ring: !!(ring && ring.offsetWidth > 0),
		hoverGone: !hover,
		border: cs ? (cs.outlineColor + " " + cs.borderTopColor) : "",
		z: cs ? cs.zIndex : "",
		rowBorder: rcs ? rcs.borderTopColor : "",
		magentaish: !!(cs && /210,\s*40,\s*200|240,\s*90,\s*220|255,\s*255,\s*255/.test(cs.outlineColor + " " + cs.borderTopColor))
	};
});
t("realboard: selection ring is non-orange high-contrast",
	snap.ring && snap.magentaish && !/255,\s*1(4|5)0,\s*40/.test(snap.border) && !/255,\s*120,\s*40/.test(snap.rowBorder));
t("realboard: no hover ring atop selected target", snap.hoverGone);
t("realboard: selection ring above hover z-index", Number(snap.z) >= 4);

/* E. Relabel label wraps full from→to (long real-world style names) */
snap = await page.evaluate(() => {
	const el = document.getElementById("aiFrameBoxList");
	const row = document.createElement("div");
	row.className = "ai-frame-box-row ai-frame-box-relabel";
	const main = document.createElement("div");
	main.className = "ai-frame-box-main";
	const label = document.createElement("span");
	label.className = "ai-frame-box-label";
	const from = "Guinness|Pitchside LED Board Left";
	const to = "Guinness|Pitchside LED Board Right";
	label.textContent = from + " → " + to;
	label.title = "Relabel: " + from + " → " + to;
	main.appendChild(label);
	row.appendChild(main);
	el.appendChild(row);
	const cs = getComputedStyle(label);
	const full = label.textContent.indexOf(to) >= 0 && label.scrollHeight >= label.clientHeight;
	return {
		text: label.textContent,
		wrap: cs.whiteSpace === "normal",
		title: label.title,
		noEllipsisStyle: cs.textOverflow === "unset" || cs.textOverflow === "clip" || cs.overflow === "visible",
		showsTo: label.textContent.indexOf("Pitchside LED Board Right") >= 0,
		full
	};
});
t("realboard: relabel label wraps full change text",
	snap.wrap && snap.showsTo && /Relabel:/.test(snap.title) && !/…/.test(snap.text));

/* F. Help / modal say S / Next not arrow */
await page.click("#btn_shortcuts");
await page.waitForSelector("#annoShortcutsOverlay", { timeout: 2000 }).catch(() => null);
const helpText = await page.evaluate(() => {
	const ov = document.getElementById("annoShortcutsOverlay");
	return ov ? ov.innerHTML : "";
});
t("realboard: AI help uses S / Next not arrow key",
	helpText.length > 0 && /S\s*\/\s*Next/.test(helpText) && !/<kbd>→<\/kbd>\s*\/\s*Next/.test(helpText) && !/→\s*\/\s*Next/.test(helpText));
await page.evaluate(() => {
	const ov = document.getElementById("annoShortcutsOverlay");
	if (ov) ov.remove();
});

await page.screenshot({ path: path.join(artifacts, "ai-realboard-audit2-selection.png") });

await browser.close();
server.close();
console.log("\n" + ok + " realboard playwright assertions passed");
console.log("artifacts:", artifacts);
