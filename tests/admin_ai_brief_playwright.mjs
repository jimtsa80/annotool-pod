// Headless Playwright check for Admin Online Auto-Brief (pod /ai-batch/*).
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
		content: RLWC_CONTENT,
		chars: RLWC_CONTENT.length,
		lines: 2,
		updated_at: "2026-12-26T10:00:00Z"
	},
	SerieA: {
		ok: true,
		family: "SerieA",
		exists: false,
		content: "",
		chars: 0,
		lines: 0,
		updated_at: null
	}
};

const putCalls = [];
const updateCalls = [];
const createBodies = [];
const frameUploads = [];
const startCalls = [];
let briefJobPolls = 0;
const BRIEF_JOB = "brief-job-1";
const UPDATED_CONTENT = "Updated SerieA brief from corrected JSON.\nWatch corner boards.";
const tinyPng = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
	"base64"
);

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
page.on("pageerror", (err) => console.error("pageerror:", err.message));

await page.route("**/pod.test/**", async (route) => {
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

	const auth = req.headers()["authorization"] || "";
	if (!auth.includes("Bearer tok") && p.startsWith("/ai-batch")) {
		return json({ detail: "unauthorized" }, 401);
	}

	if (method === "GET" && p === "/ai-batch/status") {
		return json({ ok: true, enabled: true, model: "gemini-mock", version: "0.7.26", max_files_per_request: 200, max_frames: 5000 });
	}
	if (method === "GET" && p === "/ai-batch/jobs") {
		return json({
			ok: true,
			jobs: [
				{
					job_id: "admin-job-1",
					owner: "anna",
					family: "RLWC",
					cluster_name: "c1",
					status: "done",
					stage: "done",
					progress: 100,
					auto_ok: 5,
					needs_review: 2,
					brief_chars: RLWC_CONTENT.length,
					updated_at: "2026-12-26T14:00:00Z"
				},
				{
					job_id: "admin-job-2",
					owner: "bob",
					family: "SerieA",
					cluster_name: "c2",
					status: "running",
					stage: "gemini",
					progress: 55,
					auto_ok: 0,
					needs_review: 0,
					brief_chars: 0,
					updated_at: "2026-12-26T15:00:00Z"
				},
				{
					job_id: "admin-job-up",
					owner: "cara",
					family: "RLWC",
					cluster_name: "c3",
					status: "running",
					stage: "uploading",
					progress: 10,
					brief_chars: 0,
					updated_at: "2026-12-26T15:30:00Z"
				},
				{
					job_id: "admin-job-q",
					owner: "dan",
					family: "RLWC",
					cluster_name: "c4",
					status: "running",
					stage: "queued",
					progress: 0,
					brief_chars: 0,
					updated_at: "2026-12-26T15:40:00Z"
				},
				{
					job_id: "admin-job-x",
					owner: "eve",
					family: "SerieA",
					cluster_name: "c5",
					status: "canceled",
					stage: "canceled",
					progress: 20,
					brief_chars: 0,
					updated_at: "2026-12-26T15:50:00Z"
				}
			]
		});
	}
	if (method === "GET" && p === "/ai-batch/briefs") {
		return json({
			ok: true,
			briefs: Object.keys(briefs).map((family) => ({
				family,
				exists: !!briefs[family].exists,
				chars: briefs[family].chars || 0,
				lines: briefs[family].lines || 0,
				updated_at: briefs[family].updated_at || null
			}))
		});
	}
	if (method === "GET" && p === "/ai-batch/brief") {
		const family = url.searchParams.get("family") || "";
		const d = briefs[family] || {
			ok: true,
			family,
			exists: false,
			content: "",
			chars: 0,
			lines: 0,
			updated_at: null
		};
		return json(d);
	}
	if (method === "POST" && p === "/ai-batch/brief/update") {
		const ct = req.headers()["content-type"] || "";
		if (ct.includes("multipart/form-data")) {
			updateCalls.push({ multipart: true, hasPostData: !!req.postDataBuffer() });
		} else {
			updateCalls.push(req.postDataJSON());
		}
		return json({ ok: true, job_id: BRIEF_JOB, status: "running" });
	}
	if (method === "GET" && p.startsWith("/ai-batch/brief/status/")) {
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
	if (method === "PUT" && p === "/ai-batch/brief") {
		const body = req.postDataJSON();
		putCalls.push(body);
		const family = body.family;
		const content = body.content || "";
		briefs[family] = {
			ok: true,
			family,
			exists: true,
			content,
			chars: content.length,
			lines: String(content).split(/\n/).length,
			updated_at: "2026-12-26T13:00:00Z"
		};
		return json(briefs[family]);
	}
	if (method === "POST" && p === "/ai-batch/jobs") {
		const body = req.postDataJSON();
		createBodies.push(body);
		return json({
			ok: true,
			job_id: "range-job-1",
			family: body.family,
			cluster_name: body.cluster_name,
			status: "uploading",
			progress: 0,
			stage: "uploading"
		});
	}
	if (method === "POST" && /\/ai-batch\/jobs\/[^/]+\/frames$/.test(p)) {
		const id = p.split("/")[3];
		frameUploads.push({ id, bytes: (req.postDataBuffer() || Buffer.alloc(0)).length });
		return json({ ok: true, job_id: id, batch_count: 1, total_uploaded: frameUploads.length });
	}
	if (method === "POST" && /\/ai-batch\/jobs\/[^/]+\/start$/.test(p)) {
		const id = p.split("/")[3];
		startCalls.push(id);
		return json({ ok: true, job_id: id, status: "running", progress: 10, stage: "yolo" });
	}
	if (method === "GET" && /^\/ai-batch\/jobs\/[^/]+$/.test(p)) {
		const id = p.split("/")[3];
		return json({
			ok: true,
			job_id: id,
			status: "done",
			stage: "done",
			progress: 100,
			auto_ok: 1,
			needs_review: 0
		});
	}

	return json({ ok: false, detail: "unmocked " + method + " " + p }, 404);
});

await page.goto(pathToFileURL(harness).href);
await page.waitForFunction(() => window.__harnessReady && window.__harnessReady());
await page.evaluate(() => {
	try {
		localStorage.removeItem("annotool.admin.aiBatch.runPanelOpen");
		localStorage.removeItem("annotool.admin.aiBatch.briefPanelOpen");
	} catch (_) {}
});
await page.evaluate(() => window.AnnoAiBatch.onShow());

await page.waitForFunction(() => {
	const health = document.getElementById("aiBatchHealthPill");
	const hint = document.getElementById("aiBatchRunBriefHint");
	return health && /Ενεργό/.test(health.textContent || "")
		&& hint && /Θα εφαρμοστεί Auto-Brief/.test(hint.textContent || "");
});
t("health pill online", /Online AI Batch: Ενεργό/.test(await page.locator("#aiBatchHealthPill").textContent()));
t("run form brief hint for RLWC", /Θα εφαρμοστεί Auto-Brief \(2 γραμμές\)/.test(
	await page.locator("#aiBatchRunBriefHint").textContent()
));
t("no local runner URL field", (await page.locator("#aiBatchRunnerUrl").count()) === 0);

/* Collapsible panels: defaults */
t("run panel open by default",
	(await page.locator("#aiBatchRunPanelBody").isVisible())
	&& (await page.locator("#aiBatchRunPanelToggle").getAttribute("aria-expanded")) === "true");
t("brief panel collapsed by default",
	!(await page.locator("#aiBriefPanelBody").isVisible())
	&& (await page.locator("#aiBriefPanelToggle").getAttribute("aria-expanded")) === "false");
t("brief status pill visible while collapsed", await page.locator("#aiBriefStatusPill").isVisible());

await page.click("#aiBriefPanelToggle");
await page.waitForFunction(() => {
	const body = document.getElementById("aiBriefPanelBody");
	const toggle = document.getElementById("aiBriefPanelToggle");
	return body && !body.hidden && toggle && toggle.getAttribute("aria-expanded") === "true";
});
t("brief panel expands on header click", await page.locator("#aiBriefPanelBody").isVisible());
t("brief update disabled until family chosen", await page.locator("#aiBriefUpdate").isDisabled());
t("brief save disabled until family chosen", await page.locator("#aiBriefSave").isDisabled());

const sampleNote = await page.evaluate(() => {
	const files = [];
	for (let i = 1; i <= 250; i++) files.push({ name: "f" + String(i).padStart(4, "0") + ".jpg" });
	const s = window.AnnoAiBatchApi.selectBriefSampleFrames(files, null);
	return s && s.note;
});
t("brief sample helper greek note for >200 frames",
	/Θα σταλούν 200 από 250 καρέ \(αυτόματη επιλογή\)/.test(sampleNote || ""));

await page.selectOption("#aiBriefFamily", "RLWC");
await page.waitForFunction(() => {
	const pill = document.getElementById("aiBriefStatusPill");
	const ed = document.getElementById("aiBriefEditor");
	const save = document.getElementById("aiBriefSave");
	return pill && /Brief ενεργό/.test(pill.textContent || "")
		&& ed && /Prefer LED boards/.test(ed.value || "")
		&& save && !save.disabled;
});
let pill = await page.locator("#aiBriefStatusPill").textContent();
t("status pill: RLWC exists", new RegExp("Brief ενεργό \\(" + RLWC_CONTENT.length + " χαρακτήρες").test(pill));
let editor = await page.locator("#aiBriefEditor").inputValue();
t("editor filled with RLWC content", /Prefer LED boards/.test(editor));
await page.screenshot({ path: path.join(artifacts, "admin-auto-brief-rlwc.png") });

/* Dirty confirm when switching brief family */
page.once("dialog", async (d) => { await d.dismiss(); });
await page.fill("#aiBriefEditor", "dirty draft that must not discard");
await page.selectOption("#aiBriefFamily", "SerieA");
await page.waitForTimeout(100);
t("dirty switch canceled keeps family", (await page.locator("#aiBriefFamily").inputValue()) === "RLWC");
t("dirty switch canceled keeps editor",
	(await page.locator("#aiBriefEditor").inputValue()) === "dirty draft that must not discard");

page.once("dialog", async (d) => { await d.accept(); });
await page.selectOption("#aiBriefFamily", "SerieA");
await page.waitForFunction(() => {
	const pill = document.getElementById("aiBriefStatusPill");
	const ed = document.getElementById("aiBriefEditor");
	return pill && /Χωρίς brief ακόμα/.test(pill.textContent || "")
		&& ed && ed.value === "";
});
pill = await page.locator("#aiBriefStatusPill").textContent();
t("status pill: SerieA missing", /Χωρίς brief ακόμα/.test(pill));
editor = await page.locator("#aiBriefEditor").inputValue();
t("editor cleared for missing brief", editor === "");

/* Run family independent of brief family */
await page.selectOption("#aiBatchFamily", "SerieA");
await page.waitForFunction(() => {
	const hint = document.getElementById("aiBatchRunBriefHint");
	return hint && /Χωρίς Auto-Brief/.test(hint.textContent || "");
});
t("run brief hint follows #aiBatchFamily only",
	/Χωρίς Auto-Brief/.test(await page.locator("#aiBatchRunBriefHint").textContent()));
t("brief family unchanged by run family",
	(await page.locator("#aiBriefFamily").inputValue()) === "SerieA");

await page.setInputFiles("#aiBriefJsonFile", {
	name: "seriea_corrected.json",
	mimeType: "application/json",
	buffer: Buffer.from(JSON.stringify({ images: {} }), "utf8")
});
await page.click("#aiBriefUpdate");
await page.waitForFunction(() => {
	const pill = document.getElementById("aiBriefStatusPill");
	const ed = document.getElementById("aiBriefEditor");
	const sum = document.getElementById("aiBriefSummary");
	return pill && /Brief ενεργό/.test(pill.textContent || "")
		&& ed && /Updated SerieA brief/.test(ed.value || "")
		&& sum && !sum.hidden && /Ενημερώθηκε από 12 frames/.test(sum.textContent || "");
});
t("update posted multipart", updateCalls.length === 1 && updateCalls[0].multipart === true);
t("brief status polled at least twice", briefJobPolls >= 2);
pill = await page.locator("#aiBriefStatusPill").textContent();
t("pill after update shows char count", /Brief ενεργό \(\d+ χαρακτήρες/.test(pill));
editor = await page.locator("#aiBriefEditor").inputValue();
t("editor shows updated content", editor === UPDATED_CONTENT);
const stage = await page.locator("#aiBriefStage").textContent();
t("progress stage done", /Ολοκληρώθηκε/.test(stage || ""));
const pct = await page.locator("#aiBriefPct").textContent();
t("progress 100%", pct === "100%");
await page.waitForFunction(() => {
	const hint = document.getElementById("aiBatchRunBriefHint");
	return hint && /Θα εφαρμοστεί Auto-Brief/.test(hint.textContent || "");
});
t("run brief hint refreshes after SerieA update",
	/Θα εφαρμοστεί Auto-Brief/.test(await page.locator("#aiBatchRunBriefHint").textContent()));
await page.screenshot({ path: path.join(artifacts, "admin-auto-brief-updated.png") });

const manual = "Manual edit for SerieA brief.\nKeep stadium LEDs.";
await page.fill("#aiBriefEditor", manual);
await page.click("#aiBriefSave");
await page.waitForFunction((len) => {
	const msg = document.getElementById("aiBriefSaveMsg");
	const pill = document.getElementById("aiBriefStatusPill");
	return msg && /Αποθηκεύτηκε/.test(msg.textContent || "")
		&& pill && new RegExp("Brief ενεργό \\(" + len + " χαρακτήρες").test(pill.textContent || "");
}, manual.length);
t("PUT /ai-batch/brief called once", putCalls.length === 1
	&& putCalls[0].family === "SerieA"
	&& putCalls[0].content === manual);
await page.screenshot({ path: path.join(artifacts, "admin-auto-brief-saved.png") });

const jobsTxt = await page.locator("#aiBatchJobsTbl").textContent();
t("admin jobs table lists all users", /admin-job-1/.test(jobsTxt) && /anna/.test(jobsTxt) && /bob/.test(jobsTxt));
t("admin jobs show auto_ok / needs_review", /5 \/ 2/.test(jobsTxt));
t("admin jobs brief column applied", /Brief/.test(jobsTxt) && /Χωρίς brief/.test(jobsTxt));
t("admin uploading/queued/canceled brief shows em dash",
	await page.evaluate(() => {
		const rows = [...document.querySelectorAll("#aiBatchJobsTbl tr")];
		const check = (id) => {
			const row = rows.find((r) => (r.textContent || "").includes(id));
			const badge = row && row.querySelector(".aiBatchBriefBadge");
			return !!(badge && badge.textContent === "—" && badge.classList.contains("aiBatchBriefBadge-unknown"));
		};
		return check("admin-job-up") && check("admin-job-q") && check("admin-job-x");
	}));
t("admin running-past-queue job shows χωρίς brief",
	await page.evaluate(() => {
		const rows = [...document.querySelectorAll("#aiBatchJobsTbl tr")];
		const row = rows.find((r) => /admin-job-2/.test(r.textContent || ""));
		const badge = row && row.querySelector(".aiBatchBriefBadge-none");
		return !!(badge && badge.textContent === "Χωρίς brief");
	}));
t("admin done job brief applied badge",
	await page.evaluate(() => {
		const rows = [...document.querySelectorAll("#aiBatchJobsTbl tr")];
		const done = rows.find((r) => /admin-job-1/.test(r.textContent || ""));
		const badge = done && done.querySelector(".aiBatchBriefBadge-applied");
		return !!(badge && badge.textContent === "Brief" && /χαρακτήρες/.test(badge.title || ""));
	}));
t("admin jobs have download + cancel actions",
	(await page.locator('[data-ai-act="download"][data-ai-job-id="admin-job-1"]').count()) === 1
	&& (await page.locator('[data-ai-act="cancel"][data-ai-job-id="admin-job-2"]').count()) === 1);

/* Collapse remembers state and keeps form values */
await page.fill("#aiBatchClusterName", "keep-me");
await page.click("#aiBatchRunPanelToggle");
await page.waitForFunction(() => document.getElementById("aiBatchRunPanelBody")?.hidden === true);
t("run panel collapses", !(await page.locator("#aiBatchRunPanelBody").isVisible()));
await page.click("#aiBatchRunPanelToggle");
await page.waitForFunction(() => document.getElementById("aiBatchRunPanelBody")?.hidden === false);
t("collapsed panel keeps form values",
	(await page.locator("#aiBatchClusterName").inputValue()) === "keep-me");
t("collapse state stored in localStorage",
	await page.evaluate(() => localStorage.getItem("annotool.admin.aiBatch.briefPanelOpen") === "1"));
const adminJobCodeContrast = await page.evaluate(() => {
	const el = document.querySelector("#aiBatchJobsTbl code");
	if (!el) return null;
	const cs = getComputedStyle(el);
	const parseRgb = (s) => {
		const m = String(s).match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
		return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
	};
	const lin = (c) => {
		const x = c / 255;
		return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
	};
	const lum = (rgb) => 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
	const fg = parseRgb(cs.color);
	const bg = parseRgb(cs.backgroundColor);
	if (!fg || !bg) return { color: cs.color, backgroundColor: cs.backgroundColor, ratio: 0 };
	const L1 = lum(fg);
	const L2 = lum(bg);
	const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
	return {
		color: cs.color,
		backgroundColor: cs.backgroundColor,
		ratio,
		bgIsLight: L2 > 0.6
	};
});
t("admin job id <code> exists", !!adminJobCodeContrast);
t("admin job id badge uses dark surface",
	adminJobCodeContrast && adminJobCodeContrast.bgIsLight === false);
t("admin job id badge contrast readable (>= 7:1)",
	adminJobCodeContrast && adminJobCodeContrast.ratio >= 7);
await page.screenshot({ path: path.join(artifacts, "admin-online-ai-batch-jobs.png") });

// Admin frame range filter (Από / Έως καρέ)
await page.evaluate(() => {
	const api = window.AnnoAiBatch._api();
	const orig = api.runJobPipeline.bind(api);
	window.__adminUploadedFrameNames = null;
	api.runJobPipeline = function (opts) {
		window.__adminUploadedFrameNames = (opts.files || []).map((f) => f.name);
		return orig(opts);
	};
});
const adminRangeFiles = [];
for (let i = 1; i <= 10; i++) {
	adminRangeFiles.push({
		name: "admin_" + i + ".jpg",
		mimeType: "image/jpeg",
		buffer: tinyPng
	});
}
await page.setInputFiles("#aiBatchFrames", adminRangeFiles);
await page.waitForFunction(() => {
	const n = (window.AnnoAiBatch._lastFrames() || []).length;
	const from = document.getElementById("aiBatchFrom")?.value;
	const to = document.getElementById("aiBatchTo")?.value;
	return n === 10 && from === "1" && to === "10";
});
t("admin range: defaults Από=1 Έως=N",
	(await page.locator("#aiBatchFrom").inputValue()) === "1"
	&& (await page.locator("#aiBatchTo").inputValue()) === "10");
t("admin range: full default not narrowed",
	!(await page.evaluate(() => window.AnnoAiBatch._currentRange().narrowed)));
await page.fill("#aiBatchFrom", "4");
await page.fill("#aiBatchTo", "6");
await page.waitForFunction(() => {
	const count = document.getElementById("aiBatchFrameCount")?.textContent || "";
	return /3 από 10 καρέ \(4–6\)/.test(count);
});
t("admin range: live count", /3 από 10 καρέ \(4–6\)/.test(
	await page.locator("#aiBatchFrameCount").textContent()
));
t("admin range: sliced names",
	JSON.stringify(await page.evaluate(() => window.AnnoAiBatch._slicedFrames().map((f) => f.name))) ===
	JSON.stringify(["admin_4.jpg", "admin_5.jpg", "admin_6.jpg"]));

await page.fill("#aiBatchFrom", "8");
await page.fill("#aiBatchTo", "3");
await page.waitForFunction(() => {
	const warn = document.getElementById("aiBatchRangeWarn");
	return warn && !warn.hidden && /Άκυρο εύρος/.test(warn.textContent || "");
});
t("admin range: invalid from>to disables run",
	await page.locator("#aiBatchRun").isDisabled()
	&& /Άκυρο εύρος/.test(await page.locator("#aiBatchRangeWarn").textContent()));

await page.fill("#aiBatchFrom", "4");
await page.fill("#aiBatchTo", "6");
await page.evaluate(() => {
	window.AnnoAiBatch._setStatusCache({
		enabled: true,
		model: "gemini-mock",
		version: "0.7.26",
		max_files_per_request: 200,
		max_frames: 2
	});
	window.AnnoAiBatch._updateRangeUi();
});
await page.waitForFunction(() => {
	const warn = document.getElementById("aiBatchRangeWarn");
	return warn && !warn.hidden && /max_frames/.test(warn.textContent || "");
});
t("admin range: max_frames on sliced count",
	/max_frames/.test(await page.locator("#aiBatchRangeWarn").textContent())
	&& (await page.locator("#aiBatchRun").isDisabled()));

await page.fill("#aiBatchClusterName", "admin_slice");
await page.selectOption("#aiBatchFamily", "RLWC");
const adminUploaded = await page.evaluate(async () => {
	window.AnnoAiBatch._setStatusCache({
		enabled: true,
		model: "gemini-mock",
		version: "0.7.26",
		max_files_per_request: 200,
		max_frames: 5000
	});
	window.AnnoAiBatch._updateRangeUi();
	const api = window.AnnoAiBatch._api();
	const orig = api.runJobPipeline.bind(api);
	let names = null;
	api.runJobPipeline = function (opts) {
		names = (opts.files || []).map((f) => f.name);
		return orig(opts);
	};
	await window.AnnoAiBatch._startJob();
	return names;
});
t("admin range: only sliced frames uploaded",
	JSON.stringify(adminUploaded) ===
	JSON.stringify(["admin_4.jpg", "admin_5.jpg", "admin_6.jpg"]));
await page.screenshot({ path: path.join(artifacts, "admin-ai-batch-frame-range.png") });

await browser.close();
console.log("\n" + ok + " assertions passed");
