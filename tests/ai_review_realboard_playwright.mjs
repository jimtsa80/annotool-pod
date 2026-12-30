// Real index.html + JSXGraph regression for AI hover undo / aiDeleted scaling.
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
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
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
			aiReason: "added #1 (Castore|Socks); added #2 (Castore|Socks); delete #1 (Hero|Board); relabel #1 Old|Y -> New|Y",
			annotations: [
				{ brand: "Castore", tpoint: "Socks", hits: 1, startPoint: [700, 300], diagPoint: [800, 380], aiReview: "added", aiSource: "gemini", aiReason: "left socks" },
				{ brand: "Castore", tpoint: "Socks", hits: 1, startPoint: [1500, 600], diagPoint: [1600, 680], aiReview: "added", aiSource: "gemini", aiReason: "right socks" },
				{ brand: "New", tpoint: "Y", hits: 1, startPoint: [100, 100], diagPoint: [220, 180], aiReview: "relabel", aiOriginalLabel: "Old|Y" }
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

await page.evaluate((doc) => {
	AnnoAiApplyReviewDoc(doc, { merge: false, silent: true });
}, reviewDoc);

await page.waitForFunction(() => {
	const targets = (window.AnnoAi && AnnoAi.undoTargets) ? AnnoAi.undoTargets() : [];
	return targets.filter((t) => t.kind === "added").length >= 2;
});

let snap = await page.evaluate(() => {
	const box = document.getElementById("box").getBoundingClientRect();
	const targets = AnnoAi.undoTargets();
	const added = targets.filter((t) => t.kind === "added");
	const deleted = targets.filter((t) => t.kind === "deleted");
	const relabel = targets.filter((t) => t.kind === "relabel");
	const rows = Array.from(document.querySelectorAll("#aiFrameBoxList .ai-frame-box-row")).map((r) => ({
		kind: r.getAttribute("data-ai-undo"),
		index: r.getAttribute("data-ai-index")
	}));
	return {
		frame: imName,
		imWidth,
		imHeight,
		addedCount: added.length,
		addedIdx: added.map((t) => t.index).sort(),
		deletedCount: deleted.length,
		relabelCount: relabel.length,
		deletedOnBoard: deleted.length === 1 && deleted[0].x >= 0 && deleted[0].y >= 0
			&& deleted[0].x + deleted[0].w <= box.width + 2
			&& deleted[0].y + deleted[0].h <= box.height + 2,
		rows,
		storeW: allAnnotations.images["00001"].width,
		deletedStored: (allAnnotations.images["00001"].aiDeleted || [])[0]
	};
});

t("realboard: first frame after load has targets", snap.frame === "00001" && snap.addedCount === 2 && snap.relabelCount === 1 && snap.deletedCount === 1);
t("realboard: same-label added indices distinct", snap.addedIdx.join(",") === "0,1");
t("realboard: deleted ghost on board (scaled)", snap.deletedOnBoard === true);
t("realboard: list rows present for Shift+Z hover", snap.rows.filter((r) => r.kind === "added").length === 2);

await page.screenshot({ path: path.join(artifacts, "ai-realboard-after-load.png") });

/* Hover first added box with real mouse, then Shift+Z */
const hoverPts = await page.evaluate(() => {
	const box = document.getElementById("box").getBoundingClientRect();
	const targets = AnnoAi.undoTargets();
	const added = targets.filter((t) => t.kind === "added").sort((a, b) => a.index - b.index);
	return added.map((t) => ({
		index: t.index,
		x: box.left + t.x + t.w / 2,
		y: box.top + t.y + t.h / 2
	}));
});
t("realboard: hover points for both added boxes", hoverPts.length === 2);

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
t("realboard: Shift+Z removed hovered same-label box only", snap.addedLeft === 1 && snap.targetLeft === 1);

/* List-row hover + Shift+Z for remaining added */
await page.hover('#aiFrameBoxList .ai-frame-box-row[data-ai-undo="added"]');
await page.keyboard.down("Shift");
await page.keyboard.press("KeyZ");
await page.keyboard.up("Shift");
snap = await page.evaluate(() => ({
	added: (allAnnotations.images["00001"].annotations || []).filter((a) => a.aiReview === "added").length,
	relabel: (allAnnotations.images["00001"].annotations || []).filter((a) => a.aiReview === "relabel").length
}));
t("realboard: list hover Shift+Z clears remaining added, keeps relabel", snap.added === 0 && snap.relabel === 1);

/* storeAnnotationImg must scale aiDeleted into board space */
snap = await page.evaluate(() => {
	const before = JSON.parse(JSON.stringify((allAnnotations.images["00001"].aiDeleted || [])[0]));
	const prevW = allAnnotations.images["00001"].width;
	const prevH = allAnnotations.images["00001"].height;
	storeAnnotationImg();
	const after = (allAnnotations.images["00001"].aiDeleted || [])[0];
	const frame = allAnnotations.images["00001"];
	const restored = annoAiRestoreOneDeleted("00001", 0);
	const restoredAnn = (frame.annotations || []).find((a) => a.brand === "Hero" && a.tpoint === "Board");
	return {
		prevW, prevH,
		imWidth, imHeight,
		before,
		after,
		frameW: frame.width,
		restored,
		restoredStart: restoredAnn && restoredAnn.startPoint,
		scaledOk: after
			&& Math.abs(after.startPoint[0] - before.startPoint[0] * (imWidth / prevW)) < 1.5
			&& Math.abs(after.startPoint[1] - before.startPoint[1] * (imHeight / prevH)) < 1.5,
		restoreInFrame: restoredAnn
			&& restoredAnn.startPoint[0] < imWidth
			&& restoredAnn.diagPoint[0] < imWidth + 1
	};
});
t("realboard: store scales aiDeleted with width/height", snap.scaledOk === true && snap.frameW === snap.imWidth);
t("realboard: restore after store lands in board space", snap.restored === 1 && snap.restoreInFrame === true);

/* Navigation rebuilds targets on next frame */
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
	added: AnnoAi.undoTargets().filter((t) => t.kind === "added").length
}));
t("realboard: after navigation targets rebuilt", snap.frame === "00002" && snap.added === 1);

/* Refit rebuilds targets */
await page.evaluate(() => { if (typeof refitLoadedBoard === "function") refitLoadedBoard(); });
await page.waitForFunction(() => AnnoAi.undoTargets().some((t) => t.kind === "added"));
snap = await page.evaluate(() => ({
	added: AnnoAi.undoTargets().filter((t) => t.kind === "added").length,
	imWidth
}));
t("realboard: after refit targets rebuilt", snap.added === 1);

/* Zoom: applyZoom / setBoundingBox should keep a hit-testable target */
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
	added: (allAnnotations.images["00002"].annotations || []).filter((a) => a.aiReview === "added").length
}));
t("realboard: Shift+Z works after zoom", snap.added === 0);

await page.screenshot({ path: path.join(artifacts, "ai-realboard-after-undo.png") });

await browser.close();
server.close();
console.log("\n" + ok + " realboard playwright assertions passed");
console.log("artifacts:", artifacts);
