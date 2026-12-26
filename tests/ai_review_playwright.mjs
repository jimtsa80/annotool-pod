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
t("ai: counts partition", st.counts && st.counts.ok === 3 && st.counts.needs === 2 && st.counts.relabel === 1 && st.counts.total === 6);
t("ai: changeCount relabels+deletes", st.changeCount === 5);
t("ai: filter buttons show counts", st.filterBtns.some((b) => b.mode === "needs" && /Προς έλεγχο \(2\)/.test(b.text) && b.active));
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
t("ai: dashed uncertain+relabel styles", st.styles.filter((s) => s.dash === 2 && s.strokeColor === "#e6a100").length === 2);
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

// Next within needs → 00006 (skips relabel-only 00004 and auto_ok)
await page.evaluate(() => window.loadNextImg());
st = await page.evaluate(() => window.__harnessState());
t("ai: next needs -> 00006", st.frame === "00006");
t("ai: hint updates on nav", /uncertain #1/.test(st.hintText));

// Relabel filter via segmented control click
await page.click('.ai-filter-btn[data-ai-filter="relabel"]');
st = await page.evaluate(() => window.__harnessState());
t("ai: relabel filter lands on 00004", st.frame === "00004");
t("ai: badge Relabel", st.badgeText === "Relabel" && st.badgeClass === "ai-relabel");
t("ai: dashed relabel outline", st.styles.some((s) => s.aiReview === "relabel" && s.dash === 2 && s.strokeColor === "#e6a100"));
t("ai: hint shows relabel reason", /relabel #1/.test(st.hintText));
await page.screenshot({ path: path.join(artifacts, "ai-review-relabel.png") });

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

// ---- Undo AI changes ----
await page.evaluate(() => window.__harnessLoadAi());
await page.evaluate(() => { imName = "00002"; imIndex = 1; loadImg(1); syncAiReviewUi(); });
let snap = await page.evaluate(() => window.__harnessUndoSnapshot());
t("undo: initial changeCount 5", snap.changes === 5);
t("undo: toolbar shows count", !snap.undoBtnHidden && /Αναίρεση AI \(5\)/.test(snap.undoBtnText));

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

await browser.close();
console.log("\n" + ok + " playwright assertions passed");
console.log("artifacts:", artifacts);
