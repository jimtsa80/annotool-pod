// Headless Playwright check: AI Batch optional pre_json in POST /jobs.
// Run: node tests/admin_ai_pre_json_playwright.mjs
import path from "node:path";
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const harness = path.join(root, "tests/fixtures/admin_ai_pre_json_harness.html");
const artifacts = "/opt/cursor/artifacts";
fs.mkdirSync(artifacts, { recursive: true });

let ok = 0;
function t(name, cond) {
	assert.ok(cond, name);
	ok++;
	console.log("ok  -", name);
}

const PRE_JSON_PATH = "C:\\data\\auto_annotate_ready.json";
const CLUSTER_DIR = "C:\\data\\clusters\\match1";
const jobBodies = [];
const browseBodies = [];
let jobSeq = 0;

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
		return json({
			ok: true,
			family: url.searchParams.get("family") || "",
			exists: false,
			content: "",
			chars: 0,
			lines: 0
		});
	}
	if (method === "POST" && p === "/browse-file") {
		const body = req.postDataJSON() || {};
		browseBodies.push(body);
		if (body.mode === "json") {
			return json({ path: PRE_JSON_PATH });
		}
		return json({ path: "C:\\data\\brief.txt" });
	}
	if (method === "POST" && p === "/browse-folder") {
		return json({ path: CLUSTER_DIR });
	}
	if (method === "POST" && p === "/jobs") {
		const body = req.postDataJSON();
		jobBodies.push(body);
		jobSeq += 1;
		return json({ ok: true, job_id: "job-" + jobSeq });
	}
	if (method === "GET" && p.startsWith("/jobs/")) {
		const id = p.split("/").pop();
		return json({
			ok: true,
			job_id: id,
			status: "done",
			progress: 100,
			stage_label: "Ολοκληρώθηκε",
			logs: ["done"],
			outputs: { summary: { auto_ok: 1, needs_review: 0 }, json_files: [] }
		});
	}

	return json({ ok: false, error: "unmocked " + method + " " + p }, 404);
});

function waitForJobPost() {
	return page.waitForRequest((r) => {
		try {
			const u = new URL(r.url());
			return r.method() === "POST" && u.pathname === "/jobs";
		} catch (e) {
			return false;
		}
	});
}

await page.goto(pathToFileURL(harness).href);
await page.waitForFunction(() => window.__harnessReady && window.__harnessReady());
await page.evaluate(() => window.AnnoAiBatch.onShow());

await page.waitForFunction(() => {
	const pill = document.getElementById("aiBatchHealthPill");
	return pill && /Συνδεδεμένο/.test(pill.textContent || "");
});

t("pre_json field present", await page.locator("#aiBatchPreJson").count() === 1);
t("browse + clear buttons present",
	await page.locator("#aiBatchBrowsePreJson").count() === 1
	&& await page.locator("#aiBatchClearPreJson").count() === 1);

const labelText = await page.locator("label.aiBatchField", { has: page.locator("#aiBatchPreJson") }).innerText();
t("Greek label for pre_json", /Έτοιμο \.json \(χωρίς YOLO — προαιρετικό\)/.test(labelText));

await page.fill("#aiBatchClusterDir", CLUSTER_DIR);

// Browse with mode:json fills the field
await page.click("#aiBatchBrowsePreJson");
await page.waitForFunction((expected) => {
	const el = document.getElementById("aiBatchPreJson");
	return el && el.value === expected;
}, PRE_JSON_PATH);
t("browse-file called with mode json", browseBodies.length === 1 && browseBodies[0].mode === "json");
t("pre_json input filled from browse", (await page.inputValue("#aiBatchPreJson")) === PRE_JSON_PATH);

await page.screenshot({ path: path.join(artifacts, "admin-ai-batch-pre-json-filled.png") });

// Submit with pre_json → included in POST /jobs
await Promise.all([
	waitForJobPost(),
	page.click("#aiBatchRun")
]);
await page.waitForFunction(() => {
	const msg = document.getElementById("aiBatchFormMsg");
	return msg && /Ολοκληρώθηκε/.test(msg.textContent || "");
});
t("POST /jobs received once with pre_json", jobBodies.length === 1);
t("pre_json value in job body", jobBodies[0].pre_json === PRE_JSON_PATH);
t("existing fields still present",
	jobBodies[0].cluster_dir === CLUSTER_DIR
	&& jobBodies[0].family === "RLWC"
	&& jobBodies[0].pod_url === "http://pod.test"
	&& jobBodies[0].pod_token === "tok"
	&& jobBodies[0].model === "gemini-3-flash-preview"
	&& jobBodies[0].conf === 0.25
	&& jobBodies[0].dry_run === false);

// Clear via × then submit again → pre_json omitted
await page.click("#aiBatchClearPreJson");
t("clear button empties pre_json", (await page.inputValue("#aiBatchPreJson")) === "");

await Promise.all([
	waitForJobPost(),
	page.click("#aiBatchRun")
]);
await page.waitForFunction(() => {
	const msg = document.getElementById("aiBatchFormMsg");
	return msg && /Ολοκληρώθηκε/.test(msg.textContent || "");
});
t("POST /jobs called twice", jobBodies.length === 2);
const blankBody = jobBodies[1];
t("blank pre_json omitted from job body", !Object.prototype.hasOwnProperty.call(blankBody, "pre_json"));
t("blank run keeps cluster_dir/family",
	blankBody.cluster_dir === CLUSTER_DIR && blankBody.family === "RLWC");

await page.screenshot({ path: path.join(artifacts, "admin-ai-batch-pre-json-form.png"), fullPage: true });

await browser.close();
console.log("\n" + ok + " assertions passed");
