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

// Plain JSON: no AI chrome
await page.evaluate(() => window.__harnessLoadPlain());
let st = await page.evaluate(() => window.__harnessState());
t("plain: wrap hidden", st.wrapHidden === true);
t("plain: mark button hidden", st.btnHidden === true);
t("plain: badge hidden", st.badgeHidden === true);
await page.screenshot({ path: path.join(artifacts, "ai-review-plain.png") });

// AI JSON: filter + badge + jump to first needs_review
await page.evaluate(() => window.__harnessLoadAi());
st = await page.evaluate(() => window.__harnessState());
t("ai: wrap visible", st.wrapHidden === false);
t("ai: mark button visible", st.btnHidden === false);
t("ai: label has counter", /Μόνο προς έλεγχο \(2\/5\)/.test(st.label));
t("ai: jumped to first needs_review", st.frame === "00002");
t("ai: badge Έλεγχος", st.badgeText === "Έλεγχος" && st.badgeClass === "ai-review");
t("ai: badge reason tooltip", /Mirra/.test(st.badgeTitle));
await page.screenshot({ path: path.join(artifacts, "ai-review-needs-review.png") });

// Next skips auto_ok → 00004
await page.click("#nextButton");
st = await page.evaluate(() => window.__harnessState());
t("ai: next skips to 00004", st.frame === "00004");

// Uncheck filter → can visit auto_ok
await page.click("#aiReviewOnly");
await page.click("#prevButton");
st = await page.evaluate(() => window.__harnessState());
t("ai: filter off can land on auto_ok", st.frame === "00003");
t("ai: badge AI OK", st.badgeText === "AI OK" && st.badgeClass === "ai-ok");
await page.screenshot({ path: path.join(artifacts, "ai-review-auto-ok.png") });

// Bulk mark reviewed
await page.click("#aiMarkOkBtn");
st = await page.evaluate(() => window.__harnessState());
t("ai: bulk reviewed 3 auto_ok", st.reviewed.length === 3);
t("ai: reviewed names are auto_ok", st.reviewed.every((n) => st.autoOk.includes(n) || ["00001", "00003", "00005"].includes(n)));
await page.screenshot({ path: path.join(artifacts, "ai-review-bulk-marked.png") });

await browser.close();
console.log("\n" + ok + " playwright assertions passed");
console.log("artifacts:", artifacts);
