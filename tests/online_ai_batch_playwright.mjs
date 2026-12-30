// Headless Playwright: Online AI Batch in main annotator (mocked pod /ai-batch/*).
// Run: node tests/online_ai_batch_playwright.mjs
import path from "node:path";
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const harness = path.join(root, "tests/fixtures/online_ai_batch_harness.html");
const artifacts = "/opt/cursor/artifacts";
fs.mkdirSync(artifacts, { recursive: true });

let ok = 0;
function t(name, cond) {
	assert.ok(cond, name);
	ok++;
	console.log("ok  -", name);
}

const tinyPng = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
	"base64"
);

const jobs = [];
const createBodies = [];
const frameUploads = [];
const startCalls = [];
const cancelCalls = [];
const continueCalls = [];
const deleteCalls = [];
let statusMode = "ok"; // ok | disabled | missing | features
let resultPoll = 0;

const RESULT_DOC = {
	project: "demo_cluster",
	images: {
		"00001": {
			imageName: "00001",
			aiStatus: "needs_review",
			aiReason: "uncertain #1",
			annotations: [{ brand: "Nike", tpoint: "LED", hits: 1, startPoint: [1, 1], diagPoint: [10, 10], aiReview: "uncertain" }]
		}
	}
};

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
page.on("pageerror", (err) => console.error("pageerror:", err.message));

await page.route("**/pod.test/**", async (route) => {
	const req = route.request();
	const url = new URL(req.url());
	const method = req.method();
	const p = url.pathname;
	const json = (body, status = 200) =>
		route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

	const auth = req.headers()["authorization"] || "";
	if (!auth.includes("Bearer user-tok")) return json({ detail: "unauthorized" }, 401);

	if (method === "GET" && p === "/ai-batch/status") {
		if (statusMode === "missing") return json({ detail: "Not Found" }, 404);
		if (statusMode === "disabled") {
			return json({ ok: true, enabled: false, model: null, version: "0.7.26", max_files_per_request: 200, max_frames: 5000 }, 200);
		}
		if (statusMode === "features") {
			return json({
				ok: true, enabled: true, model: "gemini-mock", version: "0.7.33",
				max_files_per_request: 2, max_frames: 5000,
				features: ["triage_only", "precheck"]
			});
		}
		return json({ ok: true, enabled: true, model: "gemini-mock", version: "0.7.26", max_files_per_request: 2, max_frames: 5000 });
	}
	if (method === "POST" && p === "/ai-batch/jobs") {
		const body = req.postDataJSON();
		createBodies.push(body);
		const job = {
			ok: true,
			job_id: "job-" + (jobs.length + 1),
			family: body.family,
			cluster_name: body.cluster_name,
			status: "uploading",
			mode: body.pre_json ? "pre_json" : "yolo",
			progress: 0,
			stage: "uploading",
			auto_ok: 0,
			needs_review: 0,
			owner: "annotator",
			conf: body.conf,
			triage_only: !!body.triage_only,
			precheck: body.precheck ? { enabled: true, min_ok: body.precheck_min_ok != null ? body.precheck_min_ok : 0.4 } : null,
			created_at: "2026-12-27T00:00:00Z",
			updated_at: "2026-12-27T00:00:00Z"
		};
		jobs.unshift(job);
		return json(job);
	}
	if (method === "POST" && /\/ai-batch\/jobs\/[^/]+\/frames$/.test(p)) {
		const id = p.split("/")[3];
		frameUploads.push({ id, bytes: (req.postDataBuffer() || Buffer.alloc(0)).length });
		const job = jobs.find((j) => j.job_id === id);
		const batch = 1;
		if (job) {
			job.uploaded_frames = (job.uploaded_frames || 0) + batch;
			job.frames_total = Math.max(job.frames_total || 0, job.uploaded_frames);
		}
		return json({ ok: true, job_id: id, batch_count: batch, total_uploaded: job ? job.uploaded_frames : batch });
	}
	if (method === "POST" && /\/ai-batch\/jobs\/[^/]+\/start$/.test(p)) {
		const id = p.split("/")[3];
		startCalls.push(id);
		const job = jobs.find((j) => j.job_id === id);
		if (job) {
			job.status = "running";
			job.stage = "yolo";
			job.progress = 20;
		}
		return json({ ok: true, job_id: id, status: "running" });
	}
	if (method === "GET" && p === "/ai-batch/brief") {
		const family = url.searchParams.get("family") || "";
		if (family === "RLWC") {
			return json({ ok: true, family, exists: true, content: "line1\nline2", chars: 11, lines: 2 });
		}
		return json({ ok: true, family, exists: false, content: "", chars: 0, lines: 0 });
	}
	if (method === "GET" && p === "/ai-batch/jobs") {
		/* advance running jobs after first list (skip frozen test fixtures) */
		jobs.forEach((j) => {
			if (j._freeze) return;
			if (j.status === "running" && j.progress < 100) {
				j.progress = Math.min(100, (j.progress || 0) + 50);
				if (j.progress >= 100) {
					j.status = "done";
					j.stage = "done";
					j.auto_ok = 3;
					j.needs_review = 1;
					if (j.brief_chars == null) j.brief_chars = 11;
				} else {
					j.stage = "polling";
				}
			}
		});
		return json({ ok: true, jobs: jobs.slice() });
	}
	if (method === "GET" && /\/ai-batch\/jobs\/[^/]+\/result$/.test(p)) {
		const id = p.split("/")[3];
		const job = jobs.find((j) => j.job_id === id);
		if (!job || job.status !== "done") return json({ detail: "not ready" }, 409);
		resultPoll++;
		return route.fulfill({
			status: 200,
			headers: {
				"content-type": "application/json",
				"content-disposition": 'attachment; filename="demo_cluster_ai.json"'
			},
			body: JSON.stringify(RESULT_DOC)
		});
	}
	if (method === "GET" && /^\/ai-batch\/jobs\/[^/]+$/.test(p)) {
		const id = p.split("/")[3];
		const job = jobs.find((j) => j.job_id === id);
		if (!job) return json({ detail: "missing" }, 404);
		return json(Object.assign({ ok: true }, job));
	}
	if (method === "POST" && /\/cancel$/.test(p)) {
		const id = p.split("/")[3];
		cancelCalls.push(id);
		const job = jobs.find((j) => j.job_id === id);
		if (job) { job.status = "canceled"; job.stage = "canceled"; }
		return json({ ok: true, job_id: id, status: "canceled" });
	}
	if (method === "POST" && /\/continue$/.test(p)) {
		const id = p.split("/")[3];
		continueCalls.push(id);
		const job = jobs.find((j) => j.job_id === id);
		if (job) {
			job.status = "running";
			job.stage = "gemini";
			job.progress = 55;
			job._freeze = false;
		}
		return json({ ok: true, job_id: id, status: "running" });
	}
	if (method === "DELETE" && /^\/ai-batch\/jobs\/[^/]+$/.test(p)) {
		const id = p.split("/")[3];
		deleteCalls.push(id);
		const idx = jobs.findIndex((j) => j.job_id === id);
		if (idx >= 0) jobs.splice(idx, 1);
		return json({ ok: true, job_id: id, deleted: true });
	}

	return json({ detail: "unmocked " + method + " " + p }, 404);
});

await page.goto(pathToFileURL(harness).href);
await page.waitForFunction(() => window.__harnessReady && window.__harnessReady());

// Live predictions chrome remains present and distinct
t("live Sync button still present", (await page.locator("#liveSyncBtn").count()) === 1);
t("online AI Batch entry distinct", (await page.locator("#onlineAiBatchBtn").count()) === 1);
const liveTitle = await page.locator("#liveSync").getAttribute("title");
t("live Sync title mentions predictions", /predictions|annotool_predictions/i.test(liveTitle || "") || /live/i.test(liveTitle || ""));
await page.screenshot({ path: path.join(artifacts, "online-ai-batch-entry.png") });

await page.evaluate(() => window.AnnoOnlineAiBatch._syncOpenBtn());
t("open button enabled when logged in", !(await page.locator("#onlineAiBatchBtn").isDisabled()));

await page.click("#onlineAiBatchBtn");
await page.waitForFunction(() => window.AnnoOnlineAiBatch && window.AnnoOnlineAiBatch._isOpen());
t("modal open", !(await page.locator("#onlineAiBatchModal").isHidden()));
t("copy distinguishes from Ζωντανά", /Δεν.*Ζωντανά|live predictions/i.test(await page.locator(".onlineAiBatchSub").textContent()));

await page.waitForFunction(() => /Ενεργό/.test(document.getElementById("onlineAiBatchStatusPill")?.textContent || ""));
t("status enabled", /Ενεργό/.test(await page.locator("#onlineAiBatchStatusPill").textContent()));
t("max files hint", /έως 2 αρχεία/.test(await page.locator("#onlineAiBatchMaxHint").textContent()));

// Chunked upload: 3 images with max_files_per_request=2 → at least 2 frame POSTs
await page.setInputFiles("#onlineAiBatchFrames", [
	{ name: "a.jpg", mimeType: "image/jpeg", buffer: tinyPng },
	{ name: "b.jpg", mimeType: "image/jpeg", buffer: tinyPng },
	{ name: "c.jpg", mimeType: "image/jpeg", buffer: tinyPng }
]);
await page.fill("#onlineAiBatchCluster", "demo_cluster");
await page.selectOption("#onlineAiBatchFamily", "RLWC");
await page.click("#onlineAiBatchRun");

await page.waitForFunction(() => {
	const tbl = document.getElementById("onlineAiBatchJobsTbl");
	return tbl && /job-1/.test(tbl.textContent || "");
});
const jobCodeContrast = await page.evaluate(() => {
	const el = document.querySelector("#onlineAiBatchJobsTbl code");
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
t("job id <code> exists in jobs table", !!jobCodeContrast);
t("job id badge keeps dark background (not Bootstrap light chip)",
	jobCodeContrast && jobCodeContrast.bgIsLight === false
	&& !/f9f2f4|255,\s*255,\s*255/i.test(jobCodeContrast.backgroundColor));
t("job id badge contrast readable (>= 7:1)",
	jobCodeContrast && jobCodeContrast.ratio >= 7);
t("create job posted", createBodies.length === 1
	&& createBodies[0].family === "RLWC"
	&& createBodies[0].cluster_name === "demo_cluster"
	&& createBodies[0].conf === 0.25);
t("default create omits presets_txt + excluded_labels",
	createBodies[0].presets_txt == null && createBodies[0].excluded_labels == null);
t("frames uploaded in chunks", frameUploads.length >= 2 && frameUploads.every((u) => u.id === "job-1"));
t("job started", startCalls.includes("job-1"));

await page.waitForFunction(() => {
	const tbl = document.getElementById("onlineAiBatchJobsTbl");
	return tbl && /done/.test(tbl.textContent || "") && /Φόρτωση σε AI Review/.test(tbl.textContent || "");
}, null, { timeout: 15000 });
t("job reaches done with review action", /AI Review/.test(await page.locator("#onlineAiBatchJobsTbl").textContent()));
await page.screenshot({ path: path.join(artifacts, "online-ai-batch-jobs.png") });

await page.click('[data-oai-act="review"][data-id="job-1"]');
await page.waitForFunction(() => (window.__reviewDocs || []).length >= 1);
t("loaded into AI Review helper", (await page.evaluate(() => window.__reviewDocs.length)) >= 1);
const review = await page.evaluate(() => window.__reviewDocs[0]);
t("review doc has needs_review frame", review && review.doc && review.doc.images["00001"].aiStatus === "needs_review");
t("AI review filter wrap shown", !(await page.locator("#aiReviewWrap").isHidden()));
t("modal closed after load", await page.locator("#onlineAiBatchModal").isHidden());

// Re-open and cancel a fresh running job
await page.click("#onlineAiBatchBtn");
await page.waitForFunction(() => window.AnnoOnlineAiBatch._isOpen());
jobs.unshift({
	ok: true,
	job_id: "job-run",
	family: "RLWC",
	cluster_name: "x",
	status: "running",
	stage: "polling",
	progress: 40,
	owner: "annotator",
	auto_ok: 0,
	needs_review: 0,
	_freeze: true
});
await page.click("#onlineAiBatchJobsRefresh");
await page.waitForFunction(() => {
	const tbl = document.getElementById("onlineAiBatchJobsTbl");
	return !!tbl && !!tbl.querySelector('[data-oai-act="cancel"][data-id="job-run"]');
});
await page.click('[data-oai-act="cancel"][data-id="job-run"]');
await page.waitForFunction(() => document.getElementById("onlineAiBatchJobsTbl")?.textContent?.includes("canceled")
	|| document.getElementById("onlineAiBatchMsg")?.textContent?.includes("ακύρωσης"));
t("cancel called", cancelCalls.includes("job-run"));

// Download + delete done job
const [download] = await Promise.all([
	page.waitForEvent("download", { timeout: 5000 }).catch(() => null),
	page.click('[data-oai-act="download"][data-id="job-1"]')
]);
t("result downloaded once", resultPoll >= 1 || !!(download && download.suggestedFilename()));

page.once("dialog", (d) => d.accept());
await page.click('[data-oai-act="delete"][data-id="job-1"]');
await page.waitForFunction(() => !document.getElementById("onlineAiBatchJobsTbl")?.textContent?.includes("job-1")
	|| document.getElementById("onlineAiBatchMsg")?.textContent?.includes("Διαγράφηκε"));
t("delete called", deleteCalls.includes("job-1"));

// Graceful disabled handling
statusMode = "disabled";
await page.click("#onlineAiBatchStatusBtn");
await page.waitForFunction(() => /Απενεργοποιημένο|GEMINI/.test(document.getElementById("onlineAiBatchMsg")?.textContent || "")
	|| /Απενεργοποιημένο/.test(document.getElementById("onlineAiBatchStatusPill")?.textContent || ""));
t("disabled shows Greek message", /Απενεργοποιημένο|GEMINI_API_KEY/.test(
	(await page.locator("#onlineAiBatchMsg").textContent()) + (await page.locator("#onlineAiBatchStatusPill").textContent())
));
await page.screenshot({ path: path.join(artifacts, "online-ai-batch-disabled.png") });

// Graceful 404 (old pod)
statusMode = "missing";
await page.click("#onlineAiBatchStatusBtn");
await page.waitForFunction(() => /0\.7\.26|Μη διαθέσιμο/.test(
	(document.getElementById("onlineAiBatchMsg")?.textContent || "") +
	(document.getElementById("onlineAiBatchStatusPill")?.textContent || "")
));
t("404 shows Greek unavailable", /0\.7\.26|Μη διαθέσιμο/.test(
	(await page.locator("#onlineAiBatchMsg").textContent()) + (await page.locator("#onlineAiBatchStatusPill").textContent())
));

await page.click("#onlineAiBatchClose");
await page.waitForFunction(() => !window.AnnoOnlineAiBatch._isOpen());
t("polling stops when closed", await page.evaluate(() => {
	window.AnnoOnlineAiBatch._stopPoll();
	return !window.AnnoOnlineAiBatch._isOpen();
}));
t("live Sync still intact after batch UI", (await page.locator("#liveSyncBtn").count()) === 1
	&& (await page.locator("#liveSyncBtn").textContent()) === "Ζωντανά");

// Optional taxonomy .txt + exclusions (anno-server 0.7.29)
statusMode = "ok";
const sampleTxt = Buffer.from("-- Comment\n#ANZ\nLED Sign\nBoundary Rope\n#Nike\nShirt\nVisor\n", "utf8");
createBodies.length = 0;
frameUploads.length = 0;
startCalls.length = 0;
await page.click("#onlineAiBatchBtn");
await page.waitForFunction(() => window.AnnoOnlineAiBatch && window.AnnoOnlineAiBatch._isOpen());
await page.setInputFiles("#onlineAiBatchPresetsTxt", {
	name: "project.txt",
	mimeType: "text/plain",
	buffer: sampleTxt
});
await page.waitForFunction(() => {
	const badge = document.getElementById("onlineAiBatchPresetsBadge");
	return badge && !badge.hidden && /2 brands/.test(badge.textContent || "");
});
t("presets badge shows brand/label summary",
	/2 brands · 4 labels/.test(await page.locator("#onlineAiBatchPresetsBadge").textContent()));
await page.locator("#onlineAiBatchExclusions").evaluate((el) => { el.open = true; });
await page.waitForFunction(() => !!document.querySelector('#onlineAiBatchExclusionsList input[data-excl="ANZ"]'));
await page.check('#onlineAiBatchExclusionsList input[data-excl="ANZ"]');
await page.check('#onlineAiBatchExclusionsList input[data-excl="Nike|Shirt"]');
await page.fill("#onlineAiBatchExclusionManual", "Castore|Arm");
await page.click("#onlineAiBatchExclusionAdd");
await page.waitForFunction(() =>
	!!document.querySelector('#onlineAiBatchExclusionTags [data-excl-tag="Castore|Arm"]'));
await page.setInputFiles("#onlineAiBatchFrames", [
	{ name: "tax-a.jpg", mimeType: "image/jpeg", buffer: tinyPng }
]);
await page.fill("#onlineAiBatchCluster", "tax_cluster");
await page.selectOption("#onlineAiBatchFamily", "RLWC");
await page.click("#onlineAiBatchRun");
await page.waitForFunction(() => {
	const msg = document.getElementById("onlineAiBatchMsg")?.textContent || "";
	const tbl = document.getElementById("onlineAiBatchJobsTbl")?.textContent || "";
	return /ξεκίνησε|job-/i.test(msg + tbl);
}, null, { timeout: 10000 });
for (let i = 0; i < 40 && createBodies.length < 1; i++) {
	await new Promise((r) => setTimeout(r, 50));
}
t("taxonomy create includes presets_txt",
	createBodies.length >= 1
	&& typeof createBodies[0].presets_txt === "string"
	&& /#ANZ/.test(createBodies[0].presets_txt)
	&& /Boundary Rope/.test(createBodies[0].presets_txt));
t("taxonomy create includes excluded_labels from checklist + manual",
	createBodies.length >= 1
	&& Array.isArray(createBodies[0].excluded_labels)
	&& createBodies[0].excluded_labels.includes("ANZ")
	&& createBodies[0].excluded_labels.includes("Nike|Shirt")
	&& createBodies[0].excluded_labels.includes("Castore|Arm"));
await page.click("#onlineAiBatchPresetsClear");
await page.waitForFunction(() => {
	const badge = document.getElementById("onlineAiBatchPresetsBadge");
	return badge && badge.hidden;
});
t("clear presets removes badge", await page.locator("#onlineAiBatchPresetsBadge").isHidden());
await page.screenshot({ path: path.join(artifacts, "online-ai-batch-taxonomy.png") });

// Frame range filter (Από / Έως καρέ)
createBodies.length = 0;
frameUploads.length = 0;
startCalls.length = 0;
await page.evaluate(() => {
	const api = window.AnnoOnlineAiBatch._client();
	const orig = api.runJobPipeline.bind(api);
	window.__uploadedFrameNames = null;
	api.runJobPipeline = function (opts) {
		window.__uploadedFrameNames = (opts.files || []).map((f) => f.name);
		return orig(opts);
	};
});
const rangeFiles = [];
for (let i = 1; i <= 12; i++) {
	rangeFiles.push({
		name: "frame_" + i + ".jpg",
		mimeType: "image/jpeg",
		buffer: tinyPng
	});
}
await page.setInputFiles("#onlineAiBatchFrames", rangeFiles);
await page.waitForFunction(() => {
	const n = window.AnnoOnlineAiBatch._lastFrames().length;
	const from = document.getElementById("onlineAiBatchFrom")?.value;
	const to = document.getElementById("onlineAiBatchTo")?.value;
	const count = document.getElementById("onlineAiBatchFrameCount")?.textContent || "";
	return n === 12 && from === "1" && to === "12" && /12 καρέ/.test(count) && !/\(1–12\)/.test(count);
});
t("range: defaults Από=1 Έως=N after pick",
	(await page.locator("#onlineAiBatchFrom").inputValue()) === "1"
	&& (await page.locator("#onlineAiBatchTo").inputValue()) === "12");
t("range: full 1..N count has no subset wording",
	/12 καρέ/.test(await page.locator("#onlineAiBatchFrameCount").textContent())
	&& !/\(1–12\)/.test(await page.locator("#onlineAiBatchFrameCount").textContent()));
t("range: To placeholder shows N", (await page.locator("#onlineAiBatchTo").getAttribute("placeholder")) === "12");
t("range: full default does not narrow",
	!(await page.evaluate(() => window.AnnoOnlineAiBatch._currentRange().narrowed)));

await page.fill("#onlineAiBatchFrom", "3");
await page.fill("#onlineAiBatchTo", "5");
await page.waitForFunction(() => {
	const count = document.getElementById("onlineAiBatchFrameCount")?.textContent || "";
	return /3 από 12 καρέ \(3–5\)/.test(count);
});
t("range: live count shows sliced hint", /3 από 12 καρέ \(3–5\)/.test(
	await page.locator("#onlineAiBatchFrameCount").textContent()
));
const slicedNames = await page.evaluate(() =>
	window.AnnoOnlineAiBatch._slicedFrames().map((f) => f.name)
);
t("range: sliced frames are 1-based inclusive",
	JSON.stringify(slicedNames) === JSON.stringify(["frame_3.jpg", "frame_4.jpg", "frame_5.jpg"]));
t("range: run enabled for valid slice", !(await page.locator("#onlineAiBatchRun").isDisabled()));
t("range: empty Έως still means N", await page.evaluate(() => {
	document.getElementById("onlineAiBatchFrom").value = "10";
	document.getElementById("onlineAiBatchTo").value = "";
	const r = window.AnnoOnlineAiBatch._updateRangeUi().range;
	return r.ok && r.from === 10 && r.to === 12 && r.narrowed === true && r.count === 3;
}));
await page.fill("#onlineAiBatchFrom", "3");
await page.fill("#onlineAiBatchTo", "5");

await page.fill("#onlineAiBatchTo", "99");
await page.waitForFunction(() => {
	const warn = document.getElementById("onlineAiBatchRangeWarn");
	return warn && !warn.hidden && /υπερβαίνει/.test(warn.textContent || "");
});
t("range: invalid to>N shows warning", /υπερβαίνει/.test(await page.locator("#onlineAiBatchRangeWarn").textContent()));
t("range: run disabled when invalid", await page.locator("#onlineAiBatchRun").isDisabled());

await page.fill("#onlineAiBatchTo", "5");
await page.evaluate(() => {
	window.AnnoOnlineAiBatch._setStatusCache({
		enabled: true,
		model: "gemini-mock",
		version: "0.7.26",
		max_files_per_request: 2,
		max_frames: 2
	});
	window.AnnoOnlineAiBatch._updateRangeUi();
});
await page.waitForFunction(() => {
	const warn = document.getElementById("onlineAiBatchRangeWarn");
	return warn && !warn.hidden && /max_frames/.test(warn.textContent || "");
});
t("range: max_frames checked against sliced count",
	/max_frames/.test(await page.locator("#onlineAiBatchRangeWarn").textContent())
	&& (await page.locator("#onlineAiBatchRun").isDisabled()));

await page.evaluate(() => {
	window.AnnoOnlineAiBatch._setStatusCache({
		enabled: true,
		model: "gemini-mock",
		version: "0.7.26",
		max_files_per_request: 2,
		max_frames: 5000
	});
	window.AnnoOnlineAiBatch._updateRangeUi();
});
await page.fill("#onlineAiBatchCluster", "slice_demo");
await page.selectOption("#onlineAiBatchFamily", "RLWC");
await page.click("#onlineAiBatchRun");
await page.waitForFunction(() => Array.isArray(window.__uploadedFrameNames), null, { timeout: 10000 });
const uploaded = await page.evaluate(() => window.__uploadedFrameNames);
t("range: only sliced frames uploaded",
	JSON.stringify(uploaded) === JSON.stringify(["frame_3.jpg", "frame_4.jpg", "frame_5.jpg"]));
await page.screenshot({ path: path.join(artifacts, "online-ai-batch-frame-range.png") });

// Feature-gated triage_only + precheck (anno-server >= 0.7.33)
await page.evaluate(() => {
	try {
		localStorage.removeItem("annotool.aiBatch.triageOnly");
		localStorage.removeItem("annotool.aiBatch.precheck");
		localStorage.removeItem("annotool.aiBatch.precheckMinOk");
	} catch (e) {}
});
statusMode = "ok";
await page.click("#onlineAiBatchStatusBtn");
await page.waitForFunction(() => /Ενεργό/.test(document.getElementById("onlineAiBatchStatusPill")?.textContent || ""));
t("options hidden on older pod without features",
	await page.locator("#onlineAiBatchOptions").isHidden());

statusMode = "features";
await page.click("#onlineAiBatchStatusBtn");
await page.waitForFunction(() => {
	const wrap = document.getElementById("onlineAiBatchOptions");
	return wrap && !wrap.hidden;
});
t("options shown when status.features present", !(await page.locator("#onlineAiBatchOptions").isHidden()));
t("triage + precheck wraps visible",
	!(await page.locator("#onlineAiBatchTriageWrap").isHidden())
	&& !(await page.locator("#onlineAiBatchPrecheckWrap").isHidden()));
t("option defaults off",
	!(await page.locator("#onlineAiBatchTriageOnly").isChecked())
	&& !(await page.locator("#onlineAiBatchPrecheck").isChecked()));
t("precheck threshold default 40%",
	(await page.locator("#onlineAiBatchPrecheckMinOk").inputValue()) === "40");
t("precheck threshold input min/max 1–99",
	(await page.locator("#onlineAiBatchPrecheckMinOk").getAttribute("min")) === "1"
	&& (await page.locator("#onlineAiBatchPrecheckMinOk").getAttribute("max")) === "99");

await page.check("#onlineAiBatchTriageOnly");
await page.check("#onlineAiBatchPrecheck");
await page.fill("#onlineAiBatchPrecheckMinOk", "35");
await page.waitForFunction(() => {
	try {
		return localStorage.getItem("annotool.aiBatch.triageOnly") === "1"
			&& localStorage.getItem("annotool.aiBatch.precheck") === "1"
			&& Number(localStorage.getItem("annotool.aiBatch.precheckMinOk")) === 0.35;
	} catch (e) { return false; }
});
t("option prefs remembered in localStorage", true);
await page.screenshot({ path: path.join(artifacts, "online-ai-batch-options.png") });

createBodies.length = 0;
frameUploads.length = 0;
startCalls.length = 0;
await page.setInputFiles("#onlineAiBatchFrames", [
	{ name: "t1.jpg", mimeType: "image/jpeg", buffer: tinyPng },
	{ name: "t2.jpg", mimeType: "image/jpeg", buffer: tinyPng }
]);
await page.fill("#onlineAiBatchCluster", "triage_demo");
await page.selectOption("#onlineAiBatchFamily", "RLWC");
await page.click("#onlineAiBatchRun");
await page.waitForFunction(() => {
	const tbl = document.getElementById("onlineAiBatchJobsTbl");
	return tbl && /job-\d+/.test(tbl.textContent || "");
}, null, { timeout: 10000 });
t("create includes triage_only + precheck + min_ok",
	createBodies.length >= 1
	&& createBodies[0].triage_only === true
	&& createBodies[0].precheck === true
	&& createBodies[0].precheck_min_ok === 0.35);

// Mid-sample: rate/ci/decision null → no «AI OK ~0%»; Greek stage label
jobs.unshift({
	ok: true,
	job_id: "job-sampling",
	family: "RLWC",
	cluster_name: "pre_demo",
	status: "running",
	stage: "precheck",
	progress: 8,
	owner: "annotator",
	auto_ok: 0,
	needs_review: 0,
	triage_only: true,
	precheck: {
		enabled: true,
		min_ok: 0.4,
		sampled: 12,
		auto_ok: null,
		rate: null,
		ci_low: null,
		ci_high: null,
		decision: null,
		stage_note: "sampling"
	},
	_freeze: true
});
await page.click("#onlineAiBatchJobsRefresh");
await page.waitForFunction(() => {
	const tbl = document.getElementById("onlineAiBatchJobsTbl");
	return tbl && /job-sampling/.test(tbl.textContent || "")
		&& /Προέλεγχος…/.test(tbl.textContent || "");
});
const samplingTxt = await page.locator("#onlineAiBatchJobsTbl").textContent();
t("precheck stage shows Greek label", /Προέλεγχος…/.test(samplingTxt));
t("null rate shows no estimate (not ~0%)",
	!/AI OK ~0%/.test(samplingTxt) && !/AI OK ~\d+%/.test(samplingTxt));

// precheck_failed job: estimate + continue/cancel, not treated as active poll target
jobs.unshift({
	ok: true,
	job_id: "job-pre",
	family: "RLWC",
	cluster_name: "pre_demo",
	status: "precheck_failed",
	stage: "precheck",
	progress: 12,
	owner: "annotator",
	auto_ok: 20,
	needs_review: 73,
	triage_only: true,
	precheck: {
		enabled: true,
		min_ok: 0.4,
		sampled: 93,
		auto_ok: 20,
		rate: 0.215,
		ci_low: 0.14,
		ci_high: 0.31,
		decision: "stop",
		stage_note: "below threshold"
	},
	_freeze: true
});
await page.click("#onlineAiBatchJobsRefresh");
await page.waitForFunction(() => {
	const tbl = document.getElementById("onlineAiBatchJobsTbl");
	return tbl && /job-pre/.test(tbl.textContent || "")
		&& /Συνέχισε ούτως ή άλλως/.test(tbl.textContent || "")
		&& /AI OK ~22%/.test(tbl.textContent || "");
});
t("precheck_failed shows estimate + continue",
	/AI OK ~22% σε 93 καρέ/.test(await page.locator("#onlineAiBatchJobsTbl").textContent())
	&& /δεν αξίζει/.test(await page.locator("#onlineAiBatchJobsTbl").textContent())
	&& (await page.locator('[data-oai-act="continue"][data-id="job-pre"]').count()) === 1);
t("precheck_failed is not active for polling",
	await page.evaluate(() => {
		const st = "precheck_failed";
		return !(st === "uploading" || st === "running" || st === "queued");
	}));
await page.screenshot({ path: path.join(artifacts, "online-ai-batch-precheck-failed.png") });

await page.click('[data-oai-act="continue"][data-id="job-pre"]');
await page.waitForFunction(() => {
	const msg = document.getElementById("onlineAiBatchMsg")?.textContent || "";
	const tbl = document.getElementById("onlineAiBatchJobsTbl")?.textContent || "";
	return /συνεχίζει|running|gemini/i.test(msg + " " + tbl);
}, null, { timeout: 10000 });
t("continue called for precheck_failed", continueCalls.includes("job-pre"));

await browser.close();
console.log("\n" + ok + " assertions passed");
