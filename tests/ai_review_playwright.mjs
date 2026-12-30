// Headless Playwright check for AI-review UI.
// Run: node tests/ai_review_playwright.mjs
import path from "node:path";
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const harness = path.join(root, "tests/fixtures/ai_review_harness.html");
const artifacts = "/opt/cursor/artifacts";
fs.mkdirSync(artifacts, { recursive: true });

let ok = 0;
function t(name, cond) {
	assert.ok(cond, name);
	ok++;
	console.log("ok  -", name);
}

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
page.on("pageerror", (err) => console.error("pageerror:", err.message));

await page.goto(pathToFileURL(harness).href);
await page.waitForFunction(() => typeof window.annoAiIngestImages === "function");

// Plain JSON: no AI chrome, solid boxes
await page.evaluate(() => window.__harnessLoadPlain());
let st = await page.evaluate(() => window.__harnessState());
t("plain: wrap hidden", st.wrapHidden === true);
t("plain: mark button hidden", st.btnHidden === true);
t("plain: undo button hidden", st.undoBtnHidden === true);
t("plain: frame undo hidden", st.frameBtnHidden === true);
t("plain: badge hidden", st.badgeHidden === true);
t("plain: bar hidden", st.barHidden === true);
t("plain: hint hidden", st.hintHidden === true);
t("plain: toggle hidden", st.toggleHidden === true);
t("plain: solid mock boxes", st.mocks.length === 1 && st.mocks.every((m) => !m.flagged));
t("plain: solid board styles", st.styles.length === 1 && st.styles[0].dash === 0);
await page.screenshot({ path: path.join(artifacts, "ai-review-plain.png") });

// AI JSON: 4-way filter + badge + jump to first needs + hint above canvas + dashed boxes
await page.evaluate(() => window.__harnessLoadAi());
st = await page.evaluate(() => window.__harnessState());
t("ai: wrap visible", st.wrapHidden === false);
t("ai: mark button visible", st.btnHidden === false);
t("ai: undo button visible", st.undoBtnHidden === false && /Αναίρεση AI \(5\)/.test(st.undoBtnText));
t("ai: frame undo visible on needs frame", st.frameBtnHidden === false);
t("ai: default filter needs", st.filterMode === "needs");
t("ai: counts partition 3-way", st.counts && st.counts.ok === 3 && st.counts.needs === 3 && st.counts.total === 6 && st.counts.relabel == null);
t("ai: changeCount relabels+deletes", st.changeCount === 5);
t("ai: three filter buttons only", st.filterBtns.length === 3 && st.filterBtns.every((b) => ["all", "needs", "ok"].includes(b.mode)));
t("ai: no Relabel filter button", !st.filterBtns.some((b) => b.mode === "relabel"));
t("ai: filter buttons show counts", st.filterBtns.some((b) => b.mode === "needs" && /Προς έλεγχο \(3\)/.test(b.text) && b.active));
t("ai: jumped to first needs", st.frame === "00002");
t("ai: badge Έλεγχος", st.badgeText === "Έλεγχος" && st.badgeClass === "ai-review");
t("ai: badge reason tooltip", /Mirra/.test(st.badgeTitle));
t("ai: bar reserved above image", st.barHidden === false);
t("ai: hint strip visible", st.hintHidden === false);
t("ai: hint single-line reason", /Mirra/.test(st.hintText) && st.hintText.indexOf("\n") < 0);
t("ai: hint title full reason", /Mirra/.test(st.hintTitle));
t("ai: hint does not overlap box", st.hintOverlapsBox === false && st.barBottom != null && st.boxTop != null && st.barBottom <= st.boxTop + 1);
t("ai: toggle visible", st.toggleHidden === false && st.toggleText === "×");
t("ai: mixed mock flags", st.mocks.length === 3 && st.mocks.filter((m) => m.flagged).length === 2);
t("ai: dashed uncertain style", st.styles.filter((s) => s.aiReview === "uncertain" && s.dash === 2 && s.strokeColor === "#e6a100").length === 1);
t("ai: solid relabel style", st.styles.filter((s) => s.aiReview === "relabel" && s.dash === 0 && s.strokeColor === "#ff9f43").length === 1);
t("ai: ok box stays solid", st.styles.some((s) => s.aiReview === "ok" && s.dash === 0));
await page.screenshot({ path: path.join(artifacts, "ai-review-needs-review.png") });

// Toggle hides hint, keeps bar reserved and badge
await page.click("#aiReasonHintToggle");
st = await page.evaluate(() => window.__harnessState());
t("ai: toggle hides hint", st.hintHidden === true && st.hintPref === false);
t("ai: toggle still visible when hidden", st.toggleHidden === false && st.toggleText === "◉");
t("ai: bar still reserved after hide", st.barHidden === false);
t("ai: badge still Έλεγχος after hide", st.badgeText === "Έλεγχος");
await page.screenshot({ path: path.join(artifacts, "ai-review-hint-hidden.png") });

// Toggle shows again
await page.click("#aiReasonHintToggle");
st = await page.evaluate(() => window.__harnessState());
t("ai: toggle shows hint again", st.hintHidden === false && st.hintPref === true);

// Next within needs → 00004 (relabel-only now included under Προς έλεγχο)
await page.evaluate(() => window.loadNextImg());
st = await page.evaluate(() => window.__harnessState());
t("ai: next needs -> 00004 relabel", st.frame === "00004");
t("ai: badge Έλεγχος on relabel frame", st.badgeText === "Έλεγχος" && st.badgeClass === "ai-review");
t("ai: solid relabel outline", st.styles.some((s) => s.aiReview === "relabel" && s.dash === 0 && s.strokeColor === "#ff9f43"));
t("ai: hint shows relabel reason", /relabel #1/.test(st.hintText));
await page.screenshot({ path: path.join(artifacts, "ai-review-relabel-under-needs.png") });

await page.evaluate(() => window.loadNextImg());
st = await page.evaluate(() => window.__harnessState());
t("ai: next needs -> 00006", st.frame === "00006");
t("ai: hint updates on nav", /uncertain #1/.test(st.hintText));

// AI OK filter
await page.click('.ai-filter-btn[data-ai-filter="ok"]');
st = await page.evaluate(() => window.__harnessState());
t("ai: ok filter lands on auto_ok", ["00001", "00003", "00005"].includes(st.frame));
t("ai: badge AI OK", st.badgeText === "AI OK" && st.badgeClass === "ai-ok");
t("ai: auto_ok hint text hidden", st.hintHidden === true);
t("ai: auto_ok toggle hidden", st.toggleHidden === true);
t("ai: auto_ok bar still reserved", st.barHidden === false);
t("ai: auto_ok solid boxes", st.mocks.every((m) => !m.flagged) && st.styles.every((s) => s.dash === 0));
await page.screenshot({ path: path.join(artifacts, "ai-review-auto-ok.png") });

// All filter can visit any
await page.click('.ai-filter-btn[data-ai-filter="all"]');
await page.evaluate(() => { window.loadNextImg(); window.loadNextImg(); });
st = await page.evaluate(() => window.__harnessState());
t("ai: all filter can leave auto_ok path", st.filterMode === "all");

// Round-trip aiReview + aiOriginalLabel + aiDeleted through storeAnnotationImg
await page.evaluate(() => window.__harnessLoadAi());
const roundtrip = await page.evaluate(() => window.__harnessRoundtripAiReview());
t("ai: store preserves aiReview", Array.isArray(roundtrip.annotations) && roundtrip.annotations.length === 3);
t("ai: store keeps ok/uncertain/relabel",
	roundtrip.annotations.some((r) => r.aiReview === "ok") &&
	roundtrip.annotations.some((r) => r.aiReview === "uncertain") &&
	roundtrip.annotations.some((r) => r.aiReview === "relabel")
);
t("ai: store keeps aiOriginalLabel", roundtrip.annotations.some((r) => r.aiOriginalLabel === "Reebok|Shirt"));
t("ai: store keeps aiDeleted", Array.isArray(roundtrip.aiDeleted) && roundtrip.aiDeleted.length === 1 && roundtrip.aiDeleted[0].brand === "Hero");

// Bulk mark reviewed
await page.click("#aiMarkOkBtn");
st = await page.evaluate(() => window.__harnessState());
t("ai: bulk reviewed 3 auto_ok", st.reviewed.length === 3);
t("ai: reviewed names are auto_ok", st.reviewed.every((n) => st.autoOk.includes(n) || ["00001", "00003", "00005"].includes(n)));
await page.screenshot({ path: path.join(artifacts, "ai-review-bulk-marked.png") });

// ---- Per-box Undo AI (↩) ----
await page.evaluate(() => window.__harnessLoadAi());
await page.evaluate(() => {
	imName = "00004";
	imIndex = 3;
	loadImg(3);
	syncAiReviewUi();
});
st = await page.evaluate(() => window.__harnessState());
t("per-box: list shows 2 relabels", st.boxListHidden === false && st.boxListRows.filter((r) => r.kind === "relabel").length === 2);
t("per-box: canvas targets cached, no always-on ↩", st.canvasUndoTargets.filter((t) => t.kind === "relabel").length === 2 && st.canvasUndoBtns.length === 0);
t("per-box: relabel tooltip Greek", st.boxListRows.some((r) => r.kind === "relabel" && r.hasUndo));
await page.hover('#aiFrameBoxList .ai-frame-box-row[data-ai-undo="relabel"][data-ai-index="0"]');
st = await page.evaluate(() => window.__harnessState());
t("per-box: list hover highlights row+canvas ↩", st.boxListRows.some((r) => r.kind === "relabel" && r.index === "0" && r.hover) && st.canvasUndoBtns.some((b) => b.kind === "relabel" && b.index === "0"));
await page.click('#aiFrameBoxList .ai-frame-box-row[data-ai-undo="relabel"][data-ai-index="0"] .ai-box-undo-btn');
let snap = await page.evaluate(() => window.__harnessUndoSnapshot());
st = await page.evaluate(() => window.__harnessState());
t("per-box: undid only first relabel", snap.frames["00004"].annotations.some((a) => a.brand === "OldBrand" && a.tpoint === "Y" && a.aiReview === "ok" && !a.aiOriginalLabel));
t("per-box: second relabel intact", snap.frames["00004"].annotations.some((a) => a.brand === "Castore" && a.tpoint === "Sleeve" && a.aiOriginalLabel === "Castore|Arm"));
t("per-box: reason dropped first pair", /Castore\|Arm/.test(snap.frames["00004"].aiReason) && !/OldBrand\|Y/.test(snap.frames["00004"].aiReason));
t("per-box: changeCount after one relabel", snap.changes === 4);
t("per-box: list now one relabel", st.boxListRows.filter((r) => r.kind === "relabel").length === 1);
await page.screenshot({ path: path.join(artifacts, "ai-per-box-relabel-undo.png") });

await page.evaluate(() => {
	allAnnotations.images["00006"].aiDeleted = [
		{ brand: "Other", tpoint: "Board", hits: 1, startPoint: [30, 40], diagPoint: [80, 80], aiReview: "deleted" },
		{ brand: "Hero", tpoint: "Stumps", hits: 1, startPoint: [100, 200], diagPoint: [180, 280], aiReview: "deleted", aiReason: "false positive" }
	];
	allAnnotations.images["00006"].aiReason = "uncertain #1 (X); delete #1 (Other|Board); delete #2 (Hero|Stumps)";
	annoAiRemember("00006", "needs_review", allAnnotations.images["00006"].aiReason);
	imName = "00006";
	imIndex = 5;
	loadImg(5);
	syncAiReviewUi();
});
st = await page.evaluate(() => window.__harnessState());
t("per-box: deleted rows shown", st.boxListRows.filter((r) => r.kind === "deleted").length === 2);
t("per-box: deleted ghosts on canvas", st.deletedGhosts.length === 2);
t("per-box: deleted reason visible in list", st.boxListRows.some((r) => r.kind === "deleted" && /false positive/.test(r.reason)));
t("per-box: deleted row muted/strikethrough class", await page.evaluate(() => {
	const row = document.querySelector('#aiFrameBoxList .ai-frame-box-deleted');
	return !!(row && row.className.indexOf("ai-frame-box-deleted") >= 0);
}));
await page.click('#aiFrameBoxList .ai-frame-box-row[data-ai-undo="deleted"][data-ai-index="0"] .ai-box-undo-btn');
snap = await page.evaluate(() => window.__harnessUndoSnapshot());
st = await page.evaluate(() => window.__harnessState());
t("per-box: restored only Other|Board", snap.frames["00006"].annotations.some((a) => a.brand === "Other" && a.tpoint === "Board" && a.aiReview === "ok"));
t("per-box: Hero still in aiDeleted", snap.frames["00006"].aiDeleted.length === 1 && snap.frames["00006"].aiDeleted[0].brand === "Hero");
t("per-box: canvas shows restored box", st.mocks.length >= 2);
t("per-box: list keeps one deleted row", st.boxListRows.filter((r) => r.kind === "deleted").length === 1);
t("per-box: undo toolbar count updated", !snap.undoBtnHidden && /Αναίρεση AI \(/.test(snap.undoBtnText));
await page.screenshot({ path: path.join(artifacts, "ai-per-box-restore-deleted.png") });

// ---- Undo AI changes (bulk + frame) ----
await page.evaluate(() => window.__harnessLoadAi());
await page.evaluate(() => { imName = "00002"; imIndex = 1; loadImg(1); syncAiReviewUi(); });
snap = await page.evaluate(() => window.__harnessUndoSnapshot());
t("undo: initial changeCount 5", snap.changes === 5);
t("undo: toolbar shows count", !snap.undoBtnHidden && /Αναίρεση AI \(5\)/.test(snap.undoBtnText));
st = await page.evaluate(() => window.__harnessState());
t("undo: frame box list visible on 00002", st.boxListHidden === false && st.boxListRows.some((r) => r.kind === "relabel") && st.boxListRows.some((r) => r.kind === "deleted"));

// 1) Current-frame undo: relabel + restore aiDeleted
const frameN = await page.evaluate(() => annoAiUndoFrame("00002"));
snap = await page.evaluate(() => window.__harnessUndoSnapshot());
st = await page.evaluate(() => window.__harnessState());
t("undo: frame undoes 2 changes", frameN === 2);
t("undo: frame restored Reebok label", snap.frames["00002"].annotations.some((a) => a.brand === "Reebok" && a.tpoint === "Shirt" && a.aiReview === "ok" && !a.aiOriginalLabel));
t("undo: frame restored Hero from aiDeleted", snap.frames["00002"].annotations.some((a) => a.brand === "Hero" && a.tpoint === "Stumps"));
t("undo: frame aiDeleted cleared", snap.frames["00002"].aiDeleted.length === 0);
t("undo: uncertain kept after frame undo", snap.frames["00002"].annotations.some((a) => a.brand === "Nike" && a.aiReview === "uncertain"));
t("undo: filter counts after frame undo", st.counts && st.counts.needs >= 1);
t("undo: changeCount after frame", snap.changes === 3);
await page.screenshot({ path: path.join(artifacts, "ai-undo-frame.png") });

// 2) Bulk undo one Old→New pair, leave other pairs
const pairN = await page.evaluate(() => annoAiUndoRelabelPair("OldBrand|Y", "NewBrand|Y"));
snap = await page.evaluate(() => window.__harnessUndoSnapshot());
t("undo: pair undoes 1", pairN === 1);
t("undo: OldBrand restored", snap.frames["00004"].annotations.some((a) => a.brand === "OldBrand" && a.tpoint === "Y" && a.aiReview === "ok"));
t("undo: Castore pair untouched", snap.frames["00004"].annotations.some((a) => a.brand === "Castore" && a.tpoint === "Sleeve" && a.aiOriginalLabel === "Castore|Arm"));

// 3) Bulk restore one deleted label, leave others
const delN = await page.evaluate(() => annoAiUndoDeletedLabel("Other|Board"));
snap = await page.evaluate(() => window.__harnessUndoSnapshot());
t("undo: deleted label restores 1", delN === 1);
t("undo: Other|Board restored", snap.frames["00006"].annotations.some((a) => a.brand === "Other" && a.tpoint === "Board" && a.aiReview === "ok"));
t("undo: 00006 aiDeleted cleared", snap.frames["00006"].aiDeleted.length === 0);
t("undo: Castore still pending", snap.frames["00004"].annotations.some((a) => a.aiOriginalLabel === "Castore|Arm"));
t("undo: changeCount before all", snap.changes === 1);

// 4) Bulk undo ALL remaining AI changes
await page.click("#aiUndoBtn");
st = await page.evaluate(() => window.__harnessState());
const modalOpen = await page.evaluate(() => {
	const modal = document.getElementById("aiUndoModal");
	return modal && !modal.hidden;
});
t("undo: modal opens", modalOpen === true);
await page.screenshot({ path: path.join(artifacts, "ai-undo-modal.png") });
await page.click("#aiUndoAllBtn");
await page.click("#aiUndoConfirmYes");
snap = await page.evaluate(() => window.__harnessUndoSnapshot());
t("undo: all cleared", snap.changes === 0);
t("undo: Castore restored by undo-all", snap.frames["00004"].annotations.some((a) => a.brand === "Castore" && a.tpoint === "Arm" && a.aiReview === "ok"));
t("undo: toolbar hidden when none left", snap.undoBtnHidden === true);
t("undo: modal closed", snap.modalHidden === true);
await page.screenshot({ path: path.join(artifacts, "ai-undo-all-done.png") });

// ---- Adjacent / overlapping same-label ↩ arrows (regression) ----
await page.evaluate(() => {
	try { localStorage.removeItem("annotool.aiReasonHint"); } catch (e) {}
	imIndices = ["adj01"];
	allAnnotations.images = {
		adj01: {
			imageName: "adj01",
			width: 640,
			height: 360,
			aiStatus: "needs_review",
			aiReason: "relabel #1 Nike|Shirt -> Adidas|Shirt; relabel #2 Nike|Shirt -> Adidas|Shirt; delete #1 (Hero|Board); delete #2 (Hero|Board)",
			annotations: [
				{ brand: "Adidas", tpoint: "Shirt", hits: 1, startPoint: [80, 80], diagPoint: [170, 150], aiReview: "relabel", aiOriginalLabel: "Nike|Shirt" },
				{ brand: "Adidas", tpoint: "Shirt", hits: 1, startPoint: [172, 80], diagPoint: [262, 150], aiReview: "relabel", aiOriginalLabel: "Nike|Shirt" },
				{ brand: "Keep", tpoint: "LED", hits: 1, startPoint: [400, 40], diagPoint: [460, 90], aiReview: "ok" }
			],
			aiDeleted: [
				{ brand: "Hero", tpoint: "Board", hits: 1, startPoint: [80, 220], diagPoint: [150, 280], aiReview: "deleted" },
				{ brand: "Hero", tpoint: "Board", hits: 1, startPoint: [90, 230], diagPoint: [160, 290], aiReview: "deleted" }
			]
		}
	};
	annoAiClear();
	annoAiIngestImages(allAnnotations.images);
	annoAiSetFilter("needs");
	imName = "adj01";
	imIndex = 0;
	syncAiReviewUi();
	loadImg(0);
});
st = await page.evaluate(() => window.__harnessState());
t("adj: canvas has 2 relabel + 2 deleted targets", st.canvasUndoTargets.filter((b) => b.kind === "relabel").length === 2 && st.canvasUndoTargets.filter((b) => b.kind === "deleted").length === 2);
t("adj: no always-on canvas ↩", st.canvasUndoBtns.length === 0);
t("adj: deleted ghosts present", st.deletedGhosts.length === 2);
t("adj: relabel canvas indices distinct", (() => {
	const idxs = st.canvasUndoTargets.filter((b) => b.kind === "relabel").map((b) => b.index).sort();
	return idxs[0] === "0" && idxs[1] === "1";
})());
t("adj: deleted canvas indices distinct", (() => {
	const idxs = st.canvasUndoTargets.filter((b) => b.kind === "deleted").map((b) => b.index).sort();
	return idxs[0] === "0" && idxs[1] === "1";
})());
await page.evaluate(() => window.__harnessHoverAiUndo("relabel", 1));
st = await page.evaluate(() => window.__harnessState());
t("adj: hover shows one ↩ outside box", st.canvasUndoBtns.length === 1 && st.canvasUndoBtns[0].kind === "relabel" && st.canvasUndoBtns[0].index === "1");
await page.screenshot({ path: path.join(artifacts, "ai-adj-undo-arrows.png") });

// Click second relabel ↩ on canvas — only that box must undo
await page.click('#aiBoxUndoLayer .ai-box-undo-btn[data-ai-undo="relabel"][data-ai-index="1"]');
snap = await page.evaluate(() => window.__harnessUndoSnapshot());
st = await page.evaluate(() => window.__harnessState());
t("adj: clicked index-1 undoes only second Nike", snap.frames.adj01.annotations.some((a) => a.brand === "Nike" && a.tpoint === "Shirt" && a.aiReview === "ok" && !a.aiOriginalLabel));
t("adj: first Adidas relabel intact after neighbor click", snap.frames.adj01.annotations.some((a) => a.brand === "Adidas" && a.aiOriginalLabel === "Nike|Shirt"));
t("adj: one canvas relabel target remains", st.canvasUndoTargets.filter((b) => b.kind === "relabel").length === 1);
t("adj: remaining relabel target is index 0", st.canvasUndoTargets.some((b) => b.kind === "relabel" && b.index === "0"));

// Click remaining relabel, then deleted in reverse order
await page.evaluate(() => window.__harnessHoverAiUndo("relabel", 0));
await page.click('#aiBoxUndoLayer .ai-box-undo-btn[data-ai-undo="relabel"][data-ai-index="0"]');
snap = await page.evaluate(() => window.__harnessUndoSnapshot());
t("adj: first relabel undone independently", snap.frames.adj01.annotations.filter((a) => a.brand === "Nike" && a.tpoint === "Shirt" && a.aiReview === "ok").length === 2);
t("adj: no relabel targets left", (await page.evaluate(() => window.__harnessState())).canvasUndoTargets.filter((b) => b.kind === "relabel").length === 0);

await page.evaluate(() => window.__harnessHoverAiUndo("deleted", 1));
await page.click('#aiBoxUndoLayer .ai-box-undo-btn[data-ai-undo="deleted"][data-ai-index="1"]');
snap = await page.evaluate(() => window.__harnessUndoSnapshot());
st = await page.evaluate(() => window.__harnessState());
t("adj: deleted index-1 restored only", snap.frames.adj01.aiDeleted.length === 1 && snap.frames.adj01.annotations.some((a) => a.brand === "Hero" && a.tpoint === "Board"));
t("adj: one deleted target remains", st.canvasUndoTargets.filter((b) => b.kind === "deleted").length === 1);
t("adj: remaining deleted target remapped to 0", st.canvasUndoTargets.some((b) => b.kind === "deleted" && b.index === "0"));

await page.evaluate(() => window.__harnessHoverAiUndo("deleted", 0));
await page.click('#aiBoxUndoLayer .ai-box-undo-btn[data-ai-undo="deleted"][data-ai-index="0"]');
snap = await page.evaluate(() => window.__harnessUndoSnapshot());
st = await page.evaluate(() => window.__harnessState());
t("adj: both deleted restored", snap.frames.adj01.aiDeleted.length === 0 && snap.frames.adj01.annotations.filter((a) => a.brand === "Hero").length === 2);
t("adj: no undo targets left", st.canvasUndoTargets.length === 0);
t("adj: changeCount cleared", snap.changes === 0);
await page.screenshot({ path: path.join(artifacts, "ai-adj-undo-done.png") });

// Overlapping boxes with same relabel — click each in both orders via list + canvas
await page.evaluate(() => {
	allAnnotations.images = {
		ov1: {
			imageName: "ov1",
			width: 640,
			height: 360,
			aiStatus: "needs_review",
			aiReason: "relabel #1 Old|Y -> New|Y; relabel #2 Old|Y -> New|Y",
			annotations: [
				{ brand: "New", tpoint: "Y", hits: 1, startPoint: [100, 100], diagPoint: [200, 180], aiReview: "relabel", aiOriginalLabel: "Old|Y" },
				{ brand: "New", tpoint: "Y", hits: 1, startPoint: [110, 110], diagPoint: [210, 190], aiReview: "relabel", aiOriginalLabel: "Old|Y" }
			]
		}
	};
	annoAiClear();
	annoAiIngestImages(allAnnotations.images);
	imIndices = ["ov1"];
	imName = "ov1";
	imIndex = 0;
	syncAiReviewUi();
	loadImg(0);
});
st = await page.evaluate(() => window.__harnessState());
t("overlap: two distinct canvas targets", st.canvasUndoTargets.filter((b) => b.kind === "relabel").length === 2 &&
	st.canvasUndoTargets[0].index !== st.canvasUndoTargets[1].index);
t("overlap: smallest-area hover picks one", await page.evaluate(() => {
	const t = AnnoAi.undoTargets().find((x) => x.kind === "relabel" && x.index === 1);
	if (!t) return false;
	annoAiHoverUndoTarget("relabel", 1, false);
	const btns = document.querySelectorAll("#aiBoxUndoLayer .ai-box-undo-btn");
	return btns.length === 1 && btns[0].getAttribute("data-ai-index") === "1";
}));
// Undo index 0 first via list, then canvas index 0 (was 1) — neighbor must not vanish early
await page.click('#aiFrameBoxList .ai-frame-box-row[data-ai-undo="relabel"][data-ai-index="0"] .ai-box-undo-btn');
snap = await page.evaluate(() => window.__harnessUndoSnapshot());
st = await page.evaluate(() => window.__harnessState());
t("overlap: undid only first overlapping", snap.frames.ov1.annotations.filter((a) => a.aiOriginalLabel === "Old|Y").length === 1);
t("overlap: one list + one canvas target remain", st.boxListRows.filter((r) => r.kind === "relabel").length === 1 && st.canvasUndoTargets.filter((b) => b.kind === "relabel").length === 1);
await page.evaluate(() => window.__harnessHoverAiUndo("relabel", 0));
await page.click('#aiBoxUndoLayer .ai-box-undo-btn[data-ai-undo="relabel"]');
snap = await page.evaluate(() => window.__harnessUndoSnapshot());
t("overlap: second undone without phantom clear", snap.frames.ov1.annotations.every((a) => a.brand === "Old" && a.aiReview === "ok" && !a.aiOriginalLabel));
t("overlap: changes cleared", snap.changes === 0);
await page.screenshot({ path: path.join(artifacts, "ai-overlap-undo-done.png") });

/* ---- Gemini aiReview:"added" boxes (anno-server 0.7.29) ---- */
await page.evaluate(() => window.__harnessLoadAdded());
st = await page.evaluate(() => window.__harnessState());
t("added: lands on needs_review frame", st.frame === "00001" && st.filterMode === "needs");
t("added: changeCount includes 2 Gemini boxes", st.changeCount === 2);
t("added: mock boxes marked ai-added", st.mocks.filter((m) => m.added).length === 2);
t("added: teal dashed stroke", st.styles.filter((s) => s.aiReview === "added" && s.dash === 3 && s.strokeColor === "#3dcdc1").length === 2);
t("added: no AI+ badges on canvas", st.addedBadges.length === 0);
t("added: list shows aiReason", st.boxListRows.filter((r) => r.kind === "added" && /top-left LED|sideline rope/.test(r.reason)).length === 2);
t("added: list rows + canvas targets for each",
	st.boxListRows.filter((r) => r.kind === "added").length === 2
	&& st.canvasUndoTargets.filter((b) => b.kind === "added").length === 2
	&& st.canvasUndoBtns.length === 0);
t("added: canvas undo indices distinct", (() => {
	const idxs = st.canvasUndoTargets.filter((b) => b.kind === "added").map((b) => b.index);
	return idxs.length === 2 && idxs[0] !== idxs[1];
})());
await page.hover('#aiFrameBoxList .ai-frame-box-row[data-ai-undo="added"][data-ai-index="1"]');
st = await page.evaluate(() => window.__harnessState());
t("added: list↔canvas hover link", st.boxListRows.some((r) => r.kind === "added" && r.index === "1" && r.hover) && st.canvasUndoBtns.some((b) => b.kind === "added"));
await page.screenshot({ path: path.join(artifacts, "ai-added-boxes.png") });

// Per-box ↩ removes ONLY the clicked Gemini-added neighbor
await page.evaluate(() => window.__harnessHoverAiUndo("added", 2));
await page.click('#aiBoxUndoLayer .ai-box-undo-btn[data-ai-undo="added"][data-ai-index="2"]');
snap = await page.evaluate(() => window.__harnessUndoSnapshot());
st = await page.evaluate(() => window.__harnessState());
t("added: removed only Boundary Rope neighbor",
	snap.frames["00001"].annotations.filter((a) => a.aiReview === "added").length === 1
	&& snap.frames["00001"].annotations.some((a) => a.brand === "ANZ" && a.tpoint === "LED Sign" && a.aiReview === "added")
	&& !snap.frames["00001"].annotations.some((a) => a.tpoint === "Boundary Rope"));
t("added: Nike ok box untouched", snap.frames["00001"].annotations.some((a) => a.brand === "Nike" && a.aiReview === "ok"));
t("added: one canvas target remains", st.addedBadges.length === 0 && st.canvasUndoTargets.filter((b) => b.kind === "added").length === 1);
await page.screenshot({ path: path.join(artifacts, "ai-added-one-undone.png") });

// Shift+Z undoes the remaining hovered Gemini-added box
await page.evaluate(() => {
	window.__harnessHoverAiUndo("added", 1);
	if (typeof annoAiUndoHoveredBox === "function") annoAiUndoHoveredBox();
});
snap = await page.evaluate(() => window.__harnessUndoSnapshot());
t("added: Shift+Z undid hovered Gemini box",
	!(snap.frames["00001"].annotations || []).some((a) => a.aiReview === "added")
	&& (snap.frames["00001"].annotations || []).some((a) => a.brand === "Nike"));
// reload added fixtures for acceptance / bulk tests below
await page.evaluate(() => window.__harnessLoadAdded());
st = await page.evaluate(() => window.__harnessState());
t("added: reloaded for accept/bulk path", st.changeCount === 2);
await page.evaluate(() => window.__harnessHoverAiUndo("added", 2));
await page.click('#aiBoxUndoLayer .ai-box-undo-btn[data-ai-undo="added"][data-ai-index="2"]');

// Right Arrow / Next accepts remaining Gemini-added box (leaves it in annotations + marks frame accepted)
await page.evaluate(() => {
	annoAiSetFilter("all");
	syncAiReviewUi();
	if (typeof storeAnnotationImg === "function") storeAnnotationImg();
	window.loadNextImg();
});
let saved = await page.evaluate(() => {
	const frame = allAnnotations.images["00001"];
	return {
		frame: imName,
		accepted: !!(frame && frame.aiUserAccepted),
		added: (frame.annotations || []).filter((a) => a.aiReview === "added").map((a) => ({
			brand: a.brand, tpoint: a.tpoint, aiSource: a.aiSource || null, aiReason: a.aiReason || null,
			confidence: Object.prototype.hasOwnProperty.call(a, "confidence") ? a.confidence : undefined
		}))
	};
});
t("added: next nav left frame", saved.frame === "00002");
t("added: untouched Gemini box accepted/persisted",
	saved.added.length === 1
	&& saved.added[0].brand === "ANZ"
	&& saved.added[0].tpoint === "LED Sign"
	&& saved.added[0].aiSource === "gemini"
	&& saved.added[0].aiReason === "top-left LED"
	&& saved.added[0].confidence === null);
t("added: leaving frame marked aiUserAccepted", saved.accepted === true);

// Bulk Undo AI must NOT remove added boxes on already-accepted frames
await page.evaluate(() => {
	annoAiSetFilter("all");
	imName = "00001";
	imIndex = 0;
	loadImg(0);
	syncAiReviewUi();
});
const beforeBulk = await page.evaluate(() => window.__harnessUndoSnapshot());
t("added: bulk skips accepted-frame added",
	beforeBulk.changes === 0
	&& (!beforeBulk.collected.addeds || beforeBulk.collected.addeds.length === 0)
	&& (beforeBulk.collected.acceptedSkipped || 0) >= 1);
await page.evaluate(() => annoAiUndoAllChanges());
snap = await page.evaluate(() => window.__harnessUndoSnapshot());
t("added: bulk left accepted Gemini box intact",
	(snap.frames["00001"].annotations || []).some((a) => a.aiReview === "added" && a.brand === "ANZ" && a.tpoint === "LED Sign")
	&& (snap.frames["00001"].annotations || []).some((a) => a.brand === "Nike"));

// Reload fresh added fixtures and bulk-remove from a non-accepted frame
await page.evaluate(() => window.__harnessLoadAdded());
await page.evaluate(() => {
	annoAiSetFilter("all");
	syncAiReviewUi();
	annoAiUndoAllChanges();
});
snap = await page.evaluate(() => window.__harnessUndoSnapshot());
t("added: bulk undo removed Gemini additions on fresh load",
	snap.changes === 0
	&& !(snap.frames["00001"].annotations || []).some((a) => a.aiReview === "added")
	&& (snap.frames["00001"].annotations || []).some((a) => a.brand === "Nike"));
await page.screenshot({ path: path.join(artifacts, "ai-added-bulk-undone.png") });

// Modal: search + size filter UI present
await page.evaluate(() => window.__harnessLoadAdded());
await page.evaluate(() => { if (typeof annoAiOpenUndoModal === "function") annoAiOpenUndoModal(); });
const modalUi = await page.evaluate(() => {
	const modal = document.getElementById("aiUndoModal");
	const search = document.getElementById("aiUndoSearch");
	const size = document.getElementById("aiUndoGlobalMaxSize");
	const include = document.getElementById("aiUndoIncludeAccepted");
	const globalBtn = document.getElementById("aiUndoGlobalFilterBtn");
	const removeAllBtn = document.getElementById("aiUndoRemoveAllAddedBtn");
	return {
		open: !!(modal && !modal.hidden),
		hasSearch: !!(search),
		hasSize: !!(size),
		hasInclude: !!(include),
		includeOff: !!(include && !include.checked),
		globalDisabledEmpty: !!(globalBtn && globalBtn.disabled),
		hasRemoveAll: !!(removeAllBtn),
		removeAllLabel: removeAllBtn ? String(removeAllBtn.textContent || "") : "",
		removeAllEnabled: !!(removeAllBtn && !removeAllBtn.disabled),
		hasThumbsToggle: !!document.querySelector(".ai-undo-thumbs-toggle"),
		addedBlocks: document.querySelectorAll(".ai-undo-added-block").length
	};
});
t("added: undo modal has search+size+samples", modalUi.open && modalUi.hasSearch && modalUi.hasSize && modalUi.hasThumbsToggle && modalUi.addedBlocks >= 1);
t("added: undo modal include-accepted checkbox off by default", modalUi.hasInclude && modalUi.includeOff);
t("added: global filter btn disabled when size empty", modalUi.globalDisabledEmpty);
t("added: remove-all AI added button present with count",
	modalUi.hasRemoveAll && modalUi.removeAllEnabled
	&& /Αφαίρεση όλων των AI added \(\d+\)/.test(modalUi.removeAllLabel)
	&& !/ορατά labels/.test(modalUi.removeAllLabel));
await page.screenshot({ path: path.join(artifacts, "ai-undo-modal-added.png") });

// Accept one frame, then toggle includeAccepted and verify counts / bulk / undo
await page.evaluate(() => {
	document.getElementById("aiUndoModal").hidden = true;
	window.__harnessLoadAdded();
	annoAiMarkFrameAccepted("00001");
});
const includeFlow = await page.evaluate(() => {
	const off = annoAiCountAddedPending(null);
	const on = annoAiCountAddedPending(null, null, { includeAccepted: true });
	const before = (allAnnotations.images["00001"].annotations || []).filter((a) => a.aiReview === "added").length;
	const removed = annoAiUndoAddedLabel("ANZ|LED Sign", { includeAccepted: true });
	const mid = (allAnnotations.images["00001"].annotations || []).filter((a) => a.aiReview === "added").length;
	const restored = annoAiUndoLastBulkRemoval();
	const after = (allAnnotations.images["00001"].annotations || []).filter((a) => a.aiReview === "added").length;
	return { off, on, before, removed, mid, restored, after };
});
t("added: includeAccepted count rises for accepted frames",
	includeFlow.off === 0 && includeFlow.on >= 1);
t("added: includeAccepted bulk removes then undo restores",
	includeFlow.before >= 1 && includeFlow.removed === 1
	&& includeFlow.mid === includeFlow.before - 1
	&& includeFlow.restored === 1 && includeFlow.after === includeFlow.before);

// Global filter button: empty/zero disabled; with size + search scopes to visible labels
await page.evaluate(() => {
	window.__harnessLoadAdded();
	if (typeof annoAiOpenUndoModal === "function") annoAiOpenUndoModal();
});
const globalBtnState = await page.evaluate(() => {
	const size = document.getElementById("aiUndoGlobalMaxSize");
	const btn = document.getElementById("aiUndoGlobalFilterBtn");
	const search = document.getElementById("aiUndoSearch");
	const emptyDisabled = !!(btn && btn.disabled);
	size.value = "99999";
	size.dispatchEvent(new Event("input", { bubbles: true }));
	const withSizeEnabled = !!(btn && !btn.disabled);
	const countText = String(document.getElementById("aiUndoGlobalSizeCount").textContent || "");
	search.value = "___no_such_label___";
	search.dispatchEvent(new Event("input", { bubbles: true }));
	const searchZeroDisabled = !!(btn && btn.disabled);
	return { emptyDisabled, withSizeEnabled, countText, searchZeroDisabled };
});
t("added: global filter enables with size and disables on zero/search miss",
	globalBtnState.emptyDisabled && globalBtnState.withSizeEnabled
	&& /κουτ/.test(globalBtnState.countText) && globalBtnState.searchZeroDisabled);

// Remove-all AI added: confirm path, leaves non-added boxes, search scopes label
await page.evaluate(() => {
	window.__harnessLoadAdded();
	if (typeof annoAiOpenUndoModal === "function") annoAiOpenUndoModal();
	const search = document.getElementById("aiUndoSearch");
	if (search) {
		search.value = "";
		search.dispatchEvent(new Event("input", { bubbles: true }));
	}
});
const removeAllFlow = await page.evaluate(() => {
	const btn = document.getElementById("aiUndoRemoveAllAddedBtn");
	const search = document.getElementById("aiUndoSearch");
	const before = (allAnnotations.images["00001"].annotations || []).filter((a) => a.aiReview === "added").length;
	const nikeBefore = (allAnnotations.images["00001"].annotations || []).some((a) => a.brand === "Nike");
	btn.click();
	const confirmVisible = !document.getElementById("aiUndoConfirmRow").hidden;
	const confirmMsg = String(document.getElementById("aiUndoConfirmMsg").textContent || "");
	document.getElementById("aiUndoConfirmYes").click();
	const mid = (allAnnotations.images["00001"].annotations || []).filter((a) => a.aiReview === "added").length;
	const nikeAfter = (allAnnotations.images["00001"].annotations || []).some((a) => a.brand === "Nike");
	const restored = annoAiUndoLastBulkRemoval();
	window.__harnessLoadAdded();
	annoAiOpenUndoModal();
	search.value = "";
	search.dispatchEvent(new Event("input", { bubbles: true }));
	search.value = "LED";
	search.dispatchEvent(new Event("input", { bubbles: true }));
	const scopedBtn = document.getElementById("aiUndoRemoveAllAddedBtn");
	const scopedLabel = scopedBtn ? String(scopedBtn.textContent || "") : "";
	scopedBtn.click();
	document.getElementById("aiUndoConfirmYes").click();
	const afterScoped = (allAnnotations.images["00001"].annotations || []).filter((a) => a.aiReview === "added");
	return {
		before, nikeBefore, confirmVisible, confirmMsg, mid, nikeAfter, restored,
		scopedLabel,
		ledGone: !afterScoped.some((a) => String(a.tpoint || "").indexOf("LED") >= 0),
		ropeKept: afterScoped.some((a) => a.brand === "ANZ" && String(a.tpoint || "").indexOf("Rope") >= 0),
		nikeStill: (allAnnotations.images["00001"].annotations || []).some((a) => a.brand === "Nike")
	};
});
t("added: remove-all confirms then clears all Gemini added",
	removeAllFlow.before >= 1 && removeAllFlow.confirmVisible
	&& /Αφαίρεση όλων των AI added/.test(removeAllFlow.confirmMsg)
	&& removeAllFlow.mid === 0 && removeAllFlow.nikeBefore && removeAllFlow.nikeAfter
	&& removeAllFlow.restored === removeAllFlow.before);
t("added: remove-all with search scopes to visible labels",
	/ορατά labels/.test(removeAllFlow.scopedLabel)
	&& removeAllFlow.ledGone && removeAllFlow.ropeKept && removeAllFlow.nikeStill);
await page.screenshot({ path: path.join(artifacts, "ai-undo-remove-all-added.png") });

await browser.close();
console.log("\n" + ok + " playwright assertions passed");
console.log("artifacts:", artifacts);
