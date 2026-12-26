// Headless Playwright check for Admin Auto-Brief UI (mocked local runner).
// Run: node tests/admin_ai_brief_playwright.mjs
import path from "node:path";
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const harness = path.join(root, "tests/fixtures/admin_ai_brief_harness.html");
const artifacts = "/opt/cursor/artifacts";
fs.mkdirSync(artifacts, { recursive: true });

let ok = 0;
function t(name, cond) {
	assert.ok(cond, name);
	ok++;
	console.log("ok  -", name);
}

const RLWC_CONTENT = "RLWC brief line 1\nPrefer LED boards.";
const briefs = {
	RLWC: {
		ok: true,
		family: "RLWC",
		exists: true,
		path: "briefs/RLWC.txt",
		content: RLWC_CONTENT,
		chars: RLWC_CONTENT.length,
		lines: 2,
		updated_at: "2026-12-26T10:00:00Z"
	},
	SerieA: {
		ok: true,
		family: "SerieA",
		exists: false,
		path: "briefs/SerieA.txt",
		content: "",
		chars: 0,
		lines: 0,
		updated_at: null
	}
};

const putCalls = [];
const updateCalls = [];
let briefJobPolls = 0;
const BRIEF_JOB = "brief-job-1";
const UPDATED_CONTENT = "Updated SerieA brief from corrected JSON.\nWatch corner boards.";

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
page.on("pageerror", (err) => console.error("pageerror:", err.message));

await page.route("**/127.0.0.1:8765/**", async (route) => {
	const req = route.request();
	const url = new URL(req.url());
	const method = req.method();
	const p = url.pathname;

	const json = (body, status = 200) =>
		route.fulfill({
			status,
			contentType: "application/json",
			body: JSON.stringify(body)
		});

	if (method === "GET" && p === "/health") {
		return json({ ok: true, gpu: "mock-GPU", has_gemini_key: true });
	}
	if (method === "GET" && p === "/jobs") {
		return json({ jobs: [] });
	}
	if (method === "GET" && p === "/api/brief") {
		const family = url.searchParams.get("family") || "";
		const d = briefs[family] || {
			ok: true,
			family,
			exists: false,
			path: "briefs/" + family + ".txt",
			content: "",
			chars: 0,
			lines: 0,
			updated_at: null
		};
		return json(d);
	}
	if (method === "POST" && p === "/api/brief/update") {
		const body = req.postDataJSON();
		updateCalls.push(body);
		return json({ ok: true, job_id: BRIEF_JOB });
	}
	if (method === "GET" && p.startsWith("/api/brief/status/")) {
		briefJobPolls++;
		const jobId = p.split("/").pop();
		if (briefJobPolls === 1) {
			return json({
				ok: true,
				job_id: jobId,
				status: "running",
				stage: "Ανάλυση JSON…",
				progress: 35,
				family: "SerieA"
			});
		}
		const content = UPDATED_CONTENT;
		briefs.SerieA = {
			ok: true,
			family: "SerieA",
			exists: true,
			path: "briefs/SerieA.txt",
			content,
			chars: content.length,
			lines: 2,
			updated_at: "2026-12-26T12:00:00Z"
		};
		return json({
			ok: true,
			job_id: jobId,
			status: "done",
			stage: "Ολοκληρώθηκε",
			progress: 100,
			family: "SerieA",
			content,
			chars: content.length,
			lines: 2,
			updated_at: "2026-12-26T12:00:00Z",
			summary: "Ενημερώθηκε από 12 frames · 4 brands."
		});
	}
	if (method === "PUT" && p === "/api/brief") {
		const body = req.postDataJSON();
		putCalls.push(body);
		const family = body.family;
		const content = body.content || "";
		briefs[family] = {
			ok: true,
			family,
			exists: true,
			path: "briefs/" + family + ".txt",
			content,
			chars: content.length,
			lines: String(content).split(/\n/).length,
			updated_at: "2026-12-26T13:00:00Z"
		};
		return json(briefs[family]);
	}
	if (method === "POST" && (p === "/browse-file" || p === "/browse-folder")) {
		return json({ path: p === "/browse-file" ? "C:\\data\\corrected.json" : "C:\\data\\images" });
	}

	return json({ ok: false, error: "unmocked " + method + " " + p }, 404);
});

await page.goto(pathToFileURL(harness).href);
await page.waitForFunction(() => window.__harnessReady && window.__harnessReady());
await page.evaluate(() => window.AnnoAiBatch.onShow());

// Wait for initial brief status for RLWC
await page.waitForFunction(() => {
	const pill = document.getElementById("aiBriefStatusPill");
	return pill && /Brief ενεργό/.test(pill.textContent || "");
});
let pill = await page.locator("#aiBriefStatusPill").textContent();
t("status pill: RLWC exists", new RegExp("Brief ενεργό \\(" + RLWC_CONTENT.length + " χαρακτήρες\\)").test(pill));
let editor = await page.locator("#aiBriefEditor").inputValue();
t("editor filled with RLWC content", /Prefer LED boards/.test(editor));
await page.screenshot({ path: path.join(artifacts, "admin-auto-brief-rlwc.png") });

// Family change → SerieA has no brief
await page.selectOption("#aiBatchFamily", "SerieA");
await page.waitForFunction(() => {
	const pill = document.getElementById("aiBriefStatusPill");
	return pill && /Χωρίς brief ακόμα/.test(pill.textContent || "");
});
pill = await page.locator("#aiBriefStatusPill").textContent();
t("status pill: SerieA missing", /Χωρίς brief ακόμα/.test(pill));
editor = await page.locator("#aiBriefEditor").inputValue();
t("editor cleared for missing brief", editor === "");

// Ενημέρωση Brief → update + poll + content
await page.fill("#aiBriefJsonPath", "C:\\data\\seriea_corrected.json");
await page.click("#aiBriefUpdate");
await page.waitForFunction(() => {
	const pill = document.getElementById("aiBriefStatusPill");
	const ed = document.getElementById("aiBriefEditor");
	const sum = document.getElementById("aiBriefSummary");
	return pill && /Brief ενεργό/.test(pill.textContent || "")
		&& ed && /Updated SerieA brief/.test(ed.value || "")
		&& sum && !sum.hidden && /Ενημερώθηκε από 12 frames/.test(sum.textContent || "");
});
t("update posted family+json_path", updateCalls.length === 1
	&& updateCalls[0].family === "SerieA"
	&& updateCalls[0].json_path === "C:\\data\\seriea_corrected.json");
t("brief status polled at least twice", briefJobPolls >= 2);
pill = await page.locator("#aiBriefStatusPill").textContent();
t("pill after update shows char count", /Brief ενεργό \(\d+ χαρακτήρες\)/.test(pill));
editor = await page.locator("#aiBriefEditor").inputValue();
t("editor shows updated content", editor === UPDATED_CONTENT);
const stage = await page.locator("#aiBriefStage").textContent();
t("progress stage done", /Ολοκληρώθηκε/.test(stage || ""));
const pct = await page.locator("#aiBriefPct").textContent();
t("progress 100%", pct === "100%");
await page.screenshot({ path: path.join(artifacts, "admin-auto-brief-updated.png") });

// Manual edit + Αποθήκευση Brief → PUT
const manual = "Manual edit for SerieA brief.\nKeep stadium LEDs.";
await page.fill("#aiBriefEditor", manual);
await page.click("#aiBriefSave");
await page.waitForFunction((len) => {
	const msg = document.getElementById("aiBriefSaveMsg");
	const pill = document.getElementById("aiBriefStatusPill");
	return msg && /Αποθηκεύτηκε/.test(msg.textContent || "")
		&& pill && new RegExp("Brief ενεργό \\(" + len + " χαρακτήρες\\)").test(pill.textContent || "");
}, manual.length);
t("PUT /api/brief called once", putCalls.length === 1
	&& putCalls[0].family === "SerieA"
	&& putCalls[0].content === manual);
await page.screenshot({ path: path.join(artifacts, "admin-auto-brief-saved.png") });

await browser.close();
console.log("\n" + ok + " assertions passed");
