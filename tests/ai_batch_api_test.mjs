// Unit tests for Online AI Batch API client + HTML wiring.
// Run: node tests/ai_batch_api_test.mjs
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { existsSync } from "node:fs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let ok = 0;
function t(name, cond) {
	assert.ok(cond, name);
	ok++;
	console.log("ok  -", name);
}

function loadJsdom() {
	const roots = [
		new URL("./package.json", import.meta.url),
		new URL("../package.json", import.meta.url),
	];
	for (const u of roots) {
		if (!existsSync(fileURLToPath(u))) continue;
		try { return createRequire(u)("jsdom"); } catch (_) {}
	}
	throw new Error("jsdom not found");
}
const { JSDOM } = loadJsdom();

const apiSrc = fs.readFileSync(path.join(root, "js/ai-batch-api.js"), "utf8");
const indexHtml = fs.readFileSync(path.join(root, "index.html"), "utf8");
const adminHtml = fs.readFileSync(path.join(root, "admin.html"), "utf8");
const adminJs = fs.readFileSync(path.join(root, "js/admin-ai-batch.js"), "utf8");
const batchJs = fs.readFileSync(path.join(root, "js/ai-batch.js"), "utf8");
const webJs = fs.readFileSync(path.join(root, "js/webannotool.js"), "utf8");
const serverJs = fs.readFileSync(path.join(root, "js/serversync.js"), "utf8");

t("index has Online AI Batch entry distinct from liveSync",
	/id="onlineAiBatchBtn"/.test(indexHtml) && /id="liveSync"/.test(indexHtml)
	&& /<strong>Δεν<\/strong> είναι η λειτουργία/.test(indexHtml)
	&& /live predictions/.test(indexHtml));
t("index loads ai-batch-api + ai-batch with cache busters",
	/ai-batch-api\.js\?v=\d+/.test(indexHtml) && /ai-batch\.js\?v=\d+/.test(indexHtml)
	&& /ai-batch\.css\?v=\d+/.test(indexHtml));
const batchCss = fs.readFileSync(path.join(root, "css/ai-batch.css"), "utf8");
const adminCss = fs.readFileSync(path.join(root, "css/admin.css"), "utf8");
t("annotator jobs <code> overrides Bootstrap light background",
	/#onlineAiBatchJobsTbl code/.test(batchCss)
	&& /background(?:-color)?:\s*#0f171d/.test(batchCss)
	&& /color:\s*#e8eef2/.test(batchCss)
	&& !/background(?:-color)?:\s*#f9f2f4/.test(batchCss));
t("admin jobs <code> uses dark surface + light text",
	/#aiBatchJobsTbl code/.test(adminCss)
	&& /background:\s*#0f171d/.test(adminCss)
	&& /#aiBatchJobsTbl code[\s\S]{0,220}color:\s*#e8eef2/.test(adminCss));
t("admin migrated off local runner URL",
	!/aiBatchRunnerUrl/.test(adminHtml) && !/127\.0\.0\.1:8765/.test(adminHtml)
	&& !/Local Runner/.test(adminHtml));
t("admin uses pod file inputs + /ai-batch scripts",
	/id="aiBatchFrames"/.test(adminHtml) && /id="aiBriefJsonFile"/.test(adminHtml)
	&& /ai-batch-api\.js\?v=\d+/.test(adminHtml) && /admin-ai-batch\.js\?v=\d+/.test(adminHtml));
t("admin JS uses AnnoAiBatchApi not local runner",
	/AnnoAiBatchApi/.test(adminJs) && !/runnerBase|DEFAULT_RUNNER|8765/.test(adminJs)
	&& !/\/browse-file|\/browse-folder|json_path/.test(adminJs));
t("admin brief update uses multipart json_file",
	/json_file/.test(adminJs) && /brief\/update|updateBrief/.test(adminJs));
t("index has optional presets_txt + exclusions UI",
	/id="onlineAiBatchPresetsTxt"/.test(indexHtml)
	&& /id="onlineAiBatchExclusions"/.test(indexHtml)
	&& /id="onlineAiBatchExclusionManual"/.test(indexHtml));
t("admin has optional presets_txt + exclusions UI",
	/id="aiBatchPresetsTxt"/.test(adminHtml)
	&& /id="aiBatchExclusions"/.test(adminHtml)
	&& /id="aiBatchExclusionManual"/.test(adminHtml));
t("batch JS wires presets_txt + excluded_labels",
	/presets_txt/.test(batchJs) && /excluded_labels/.test(batchJs)
	&& /presets_txt/.test(adminJs) && /excluded_labels/.test(adminJs));
t("webannotool exposes AnnoAiApplyReviewDoc", /AnnoAiApplyReviewDoc/.test(webJs));
t("serversync exposes base/token/families/loggedIn",
	/base:\s*baseUrl/.test(serverJs) && /loggedIn:/.test(serverJs) && /families:/.test(serverJs));
t("main batch polling stops on close",
	/stopPoll/.test(batchJs) && /panelOpen = false/.test(batchJs));
t("live predictions wording kept in index",
	/annotool_predictions\.json/.test(indexHtml) && /Ζωντανά/.test(indexHtml));

const calls = [];
const dom = new JSDOM("<!doctype html><body></body>", { url: "https://jimtsa80.github.io/annotool-pod/", runScripts: "outside-only" });
const w = dom.window;
const R = Response;
w.fetch = async (url, init = {}) => {
	const u = new URL(url);
	const method = init.method || "GET";
	calls.push({ method, path: u.pathname, body: init.body, headers: init.headers || {} });
	if (u.pathname === "/ai-batch/status") {
		return new R(JSON.stringify({ ok: true, enabled: true, max_files_per_request: 2 }), {
			status: 200, headers: { "content-type": "application/json" }
		});
	}
	if (u.pathname === "/ai-batch/jobs" && method === "POST") {
		return new R(JSON.stringify({ ok: true, job_id: "j1", status: "uploading" }), {
			status: 200, headers: { "content-type": "application/json" }
		});
	}
	if (/\/frames$/.test(u.pathname) && method === "POST") {
		return new R(JSON.stringify({ ok: true, job_id: "j1", batch_count: 2, total_uploaded: calls.filter((c) => /frames$/.test(c.path)).length * 2 }), {
			status: 200, headers: { "content-type": "application/json" }
		});
	}
	if (/\/start$/.test(u.pathname)) {
		return new R(JSON.stringify({ ok: true, job_id: "j1", status: "running" }), {
			status: 200, headers: { "content-type": "application/json" }
		});
	}
	return new R(JSON.stringify({ detail: "no" }), { status: 404, headers: { "content-type": "application/json" } });
};
w.eval(apiSrc);
const api = w.AnnoAiBatchApi.create(() => "http://pod.test", () => "tok");

const SAMPLE_TXT = `-- Comment\n#ANZ\nLED Sign\nBoundary Rope\n#Nike\nShirt\nVisor\n`;
const parsedTxt = w.AnnoAiBatchApi.parsePresetsTxt(SAMPLE_TXT);
t("parsePresetsTxt counts brands+labels",
	parsedTxt.brandCount === 2 && parsedTxt.labelCount === 4
	&& parsedTxt.pairs.includes("ANZ|LED Sign") && parsedTxt.pairs.includes("Nike|Visor"));
t("parsePresetsTxt ignores comments",
	!parsedTxt.brands.some((b) => /Comment/i.test(b.name)));
t("summarizePresets badge text",
	w.AnnoAiBatchApi.summarizePresets(parsedTxt) === "2 brands · 4 labels");
t("normalizeExcludedLabels trims+dedupes",
	JSON.stringify(w.AnnoAiBatchApi.normalizeExcludedLabels([" ANZ ", "ANZ", "Nike|Shirt", ""])) ===
	JSON.stringify(["ANZ", "Nike|Shirt"]));

const st = await api.status();
t("status fetch ok", st.enabled === true && st.max_files_per_request === 2);
t("Authorization bearer set", calls[0].headers.Authorization === "Bearer tok");

const files = [
	{ name: "a.jpg", type: "image/jpeg" },
	{ name: "b.png", type: "image/png" },
	{ name: "c.webp", type: "image/webp" },
	{ name: "notes.txt", type: "text/plain" }
];
t("filterImageFiles drops non-images", api.filterImageFiles(files).length === 3);
t("folderNameFromFiles uses webkitRelativePath",
	api.folderNameFromFiles([{ name: "x.jpg", webkitRelativePath: "clusterA/x.jpg" }]) === "clusterA");

const unsorted = [
	{ name: "frame_10.jpg", type: "image/jpeg" },
	{ name: "frame_2.jpg", type: "image/jpeg" },
	{ name: "frame_1.jpg", type: "image/jpeg" },
	{ name: "readme.txt", type: "text/plain" }
];
const sortedImgs = api.filterImageFiles(unsorted);
t("filterImageFiles sorts natural like alphanumCase",
	sortedImgs.map((f) => f.name).join(",") === "frame_1.jpg,frame_2.jpg,frame_10.jpg");
t("alphanumCaseCompare matches annotator order",
	w.AnnoAiBatchApi.alphanumCaseCompare("img_2.jpg", "img_10.jpg") < 0
	&& w.AnnoAiBatchApi.alphanumCaseCompare("IMG_10.jpg", "img_2.jpg") > 0);

const allRange = w.AnnoAiBatchApi.parseFrameRange("", "", 1500);
t("parseFrameRange empty = all frames",
	allRange.ok && !allRange.active && !allRange.narrowed
	&& allRange.from === 1 && allRange.to === 1500 && allRange.count === 1500
	&& /1\.500 καρέ|1500 καρέ/.test(allRange.hint));
const fullDefaults = w.AnnoAiBatchApi.parseFrameRange("1", "1500", 1500);
t("parseFrameRange 1..N is not narrowed",
	fullDefaults.ok && fullDefaults.active && !fullDefaults.narrowed
	&& fullDefaults.count === 1500
	&& /1\.500 καρέ|1500 καρέ/.test(fullDefaults.hint)
	&& !/\(1–1500\)/.test(fullDefaults.hint));
const fromOnly = w.AnnoAiBatchApi.parseFrameRange("101", "", 1500);
t("parseFrameRange from-only = from..N",
	fromOnly.ok && fromOnly.active && fromOnly.narrowed
	&& fromOnly.from === 101 && fromOnly.to === 1500 && fromOnly.count === 1400);
const toOnly = w.AnnoAiBatchApi.parseFrameRange("", "200", 1500);
t("parseFrameRange to-only = 1..to",
	toOnly.ok && toOnly.active && toOnly.narrowed
	&& toOnly.from === 1 && toOnly.to === 200 && toOnly.count === 200);
const both = w.AnnoAiBatchApi.parseFrameRange("101", "300", 1500);
t("parseFrameRange both inclusive",
	both.ok && both.narrowed && both.from === 101 && both.to === 300 && both.count === 200
	&& /200 από 1\.500 καρέ \(101–300\)|200 από 1500 καρέ \(101–300\)/.test(both.hint));
t("parseFrameRange rejects from>to",
	!w.AnnoAiBatchApi.parseFrameRange("300", "101", 1500).ok);
t("parseFrameRange rejects to>N",
	!w.AnnoAiBatchApi.parseFrameRange("1", "1501", 1500).ok
	&& /υπερβαίνει/.test(w.AnnoAiBatchApi.parseFrameRange("1", "1501", 1500).error || ""));
t("parseFrameRange rejects from>N",
	!w.AnnoAiBatchApi.parseFrameRange("1501", "", 1500).ok);
t("parseFrameRange rejects from<1",
	!w.AnnoAiBatchApi.parseFrameRange("0", "10", 1500).ok);

const sliced = w.AnnoAiBatchApi.sliceFrames(sortedImgs, 2, 3);
t("sliceFrames 1-based inclusive",
	sliced.length === 2 && sliced[0].name === "frame_2.jpg" && sliced[1].name === "frame_10.jpg");
t("maxFramesError flags over-limit sliced count",
	!!w.AnnoAiBatchApi.maxFramesError(500, 400)
	&& !w.AnnoAiBatchApi.maxFramesError(500, 1000)
	&& !w.AnnoAiBatchApi.maxFramesError(500, null));
t("suggestClusterName appends suffix only when narrowed",
	w.AnnoAiBatchApi.suggestClusterName("matchA", both) === "matchA_101-300"
	&& w.AnnoAiBatchApi.suggestClusterName("matchA", allRange) === "matchA"
	&& w.AnnoAiBatchApi.suggestClusterName("matchA", fullDefaults) === "matchA");
t("stripRangeClusterSuffix restores base",
	w.AnnoAiBatchApi.stripRangeClusterSuffix("matchA_101-300") === "matchA");

t("index has Από/Έως καρέ range inputs",
	/id="onlineAiBatchFrom"/.test(indexHtml) && /id="onlineAiBatchTo"/.test(indexHtml)
	&& /Από καρέ/.test(indexHtml) && /Έως καρέ/.test(indexHtml));
t("admin has Από/Έως καρέ range inputs",
	/id="aiBatchFrom"/.test(adminHtml) && /id="aiBatchTo"/.test(adminHtml)
	&& /Από καρέ/.test(adminHtml) && /Έως καρέ/.test(adminHtml));
t("batch JS uses sliced frames for upload",
	/sliceFrames|slicedFrames/.test(batchJs) && /sliceFrames|slicedFrames/.test(adminJs)
	&& /maxFramesError|max_frames/.test(batchJs) && /maxFramesError|max_frames/.test(adminJs));

const blobFiles = [
	new w.File([new Uint8Array([1, 2, 3])], "a.jpg", { type: "image/jpeg" }),
	new w.File([new Uint8Array([1, 2, 3])], "b.png", { type: "image/png" }),
	new w.File([new Uint8Array([1, 2, 3])], "c.webp", { type: "image/webp" })
];
const progress = [];
const pipeline = await api.runJobPipeline({
	family: "RLWC",
	cluster_name: "clusterA",
	conf: 0.3,
	files: blobFiles,
	maxPerRequest: 2,
	onProgress: (p) => progress.push(p)
});
t("pipeline create+chunk+start", pipeline.job_id === "j1" && pipeline.status === "running");
t("chunked uploads respect max 2", calls.filter((c) => /\/frames$/.test(c.path)).length === 2);
t("progress callbacks fired", progress.length >= 2);
const defaultCreate = calls.find((c) => c.method === "POST" && c.path === "/ai-batch/jobs");
const defaultBody = JSON.parse(defaultCreate.body);
t("default create omits presets_txt + excluded_labels",
	defaultBody.presets_txt == null && defaultBody.excluded_labels == null);

calls.length = 0;
const pipeline2 = await api.runJobPipeline({
	family: "RLWC",
	cluster_name: "clusterB",
	conf: 0.25,
	presets_txt: SAMPLE_TXT,
	excluded_labels: ["ANZ", "Nike|Shirt", ""],
	files: blobFiles.slice(0, 1),
	maxPerRequest: 2
});
t("pipeline with taxonomy ok", pipeline2.job_id === "j1");
const taxCreate = calls.find((c) => c.method === "POST" && c.path === "/ai-batch/jobs");
const taxBody = JSON.parse(taxCreate.body);
t("create includes presets_txt raw text",
	taxBody.presets_txt === SAMPLE_TXT && /#ANZ/.test(taxBody.presets_txt));
t("create includes normalized excluded_labels",
	Array.isArray(taxBody.excluded_labels)
	&& taxBody.excluded_labels.length === 2
	&& taxBody.excluded_labels[0] === "ANZ"
	&& taxBody.excluded_labels[1] === "Nike|Shirt");

try {
	await api.request?.();
} catch (_) {}
// direct 404 path via status override
const api404 = w.AnnoAiBatchApi.create(() => "http://pod.test", () => "tok");
w.fetch = async () => new R(JSON.stringify({ detail: "Not Found" }), {
	status: 404, headers: { "content-type": "application/json" }
});
let err404 = null;
try { await api404.status(); } catch (e) { err404 = e; }
t("404 greek message", err404 && /0\.7\.26/.test(err404.message) && err404.status === 404);

w.fetch = async () => new R(JSON.stringify({ detail: "no key" }), {
	status: 503, headers: { "content-type": "application/json" }
});
let err503 = null;
try { await api404.status(); } catch (e) { err503 = e; }
t("503 greek message", err503 && /GEMINI_API_KEY/.test(err503.message) && err503.status === 503);

t("hasFeature reads status.features",
	w.AnnoAiBatchApi.hasFeature({ features: ["triage_only", "precheck"] }, "triage_only")
	&& w.AnnoAiBatchApi.hasFeature({ features: ["triage_only", "precheck"] }, "precheck")
	&& !w.AnnoAiBatchApi.hasFeature({ features: ["triage_only"] }, "precheck")
	&& !w.AnnoAiBatchApi.hasFeature({}, "triage_only")
	&& !w.AnnoAiBatchApi.hasFeature(null, "triage_only"));
t("formatPrecheckEstimate greek summary",
	w.AnnoAiBatchApi.formatPrecheckEstimate({ rate: 0.215, sampled: 93 }) === "AI OK ~22% σε 93 καρέ"
	&& w.AnnoAiBatchApi.formatPrecheckEstimate(null) === ""
	&& /δεν αξίζει/.test(w.AnnoAiBatchApi.precheckFailedMessage({
		precheck: { rate: 0.22, sampled: 93 }
	})));
t("formatPrecheckEstimate skips null rate (not ~0%)",
	w.AnnoAiBatchApi.formatPrecheckEstimate({
		enabled: true, min_ok: 0.4, sampled: 12, auto_ok: null,
		rate: null, ci_low: null, ci_high: null, decision: null
	}) === ""
	&& w.AnnoAiBatchApi.formatPrecheckEstimate({ rate: null, sampled: 0 }) === ""
	&& w.AnnoAiBatchApi.formatPrecheckEstimate({ rate: 0, sampled: 10 }) === "AI OK ~0% σε 10 καρέ"
	&& w.AnnoAiBatchApi.formatPrecheckEstimate({ rate: 0.5, sampled: null }) === ""
	&& w.AnnoAiBatchApi.formatPrecheckEstimate({ rate: 0.5, sampled: 0 }) === "");
t("percentToMinOk / minOkToPercent clamp to 1–99%",
	w.AnnoAiBatchApi.percentToMinOk(40) === 0.4
	&& w.AnnoAiBatchApi.minOkToPercent(0.35) === 35
	&& w.AnnoAiBatchApi.percentToMinOk(150) === 0.99
	&& w.AnnoAiBatchApi.percentToMinOk(100) === 0.99
	&& w.AnnoAiBatchApi.percentToMinOk(0) === 0.01
	&& w.AnnoAiBatchApi.percentToMinOk(-5) === 0.01
	&& w.AnnoAiBatchApi.minOkToPercent(0) === 1
	&& w.AnnoAiBatchApi.minOkToPercent(1) === 99
	&& w.AnnoAiBatchApi.clampPrecheckMinOk(0) === 0.01
	&& w.AnnoAiBatchApi.clampPrecheckMinOk(1) === 0.99);
t("stageLabelGreek for precheck",
	w.AnnoAiBatchApi.stageLabelGreek("precheck") === "Προέλεγχος…"
	&& w.AnnoAiBatchApi.stageLabelGreek("precheck_failed") === "Προέλεγχος — σταμάτησε"
	&& w.AnnoAiBatchApi.stageLabelGreek("running") === "");

w.fetch = async (url, init = {}) => {
	const u = new URL(url);
	const method = init.method || "GET";
	calls.push({ method, path: u.pathname, body: init.body, headers: init.headers || {} });
	if (u.pathname === "/ai-batch/jobs" && method === "POST") {
		return new R(JSON.stringify({ ok: true, job_id: "j2", status: "uploading" }), {
			status: 200, headers: { "content-type": "application/json" }
		});
	}
	if (/\/frames$/.test(u.pathname) && method === "POST") {
		return new R(JSON.stringify({ ok: true, job_id: "j2", batch_count: 1, total_uploaded: 1 }), {
			status: 200, headers: { "content-type": "application/json" }
		});
	}
	if (/\/start$/.test(u.pathname)) {
		return new R(JSON.stringify({ ok: true, job_id: "j2", status: "running" }), {
			status: 200, headers: { "content-type": "application/json" }
		});
	}
	if (/\/continue$/.test(u.pathname) && method === "POST") {
		return new R(JSON.stringify({ ok: true, job_id: "j2", status: "running" }), {
			status: 200, headers: { "content-type": "application/json" }
		});
	}
	return new R(JSON.stringify({ detail: "no" }), { status: 404, headers: { "content-type": "application/json" } });
};
calls.length = 0;
const apiFeat = w.AnnoAiBatchApi.create(() => "http://pod.test", () => "tok");
const featPipe = await apiFeat.runJobPipeline({
	family: "RLWC",
	cluster_name: "feat",
	triage_only: true,
	precheck: true,
	precheck_min_ok: 0.35,
	files: [new w.File([new Uint8Array([1])], "a.jpg", { type: "image/jpeg" })],
	maxPerRequest: 10
});
t("pipeline with triage+precheck ok", featPipe.job_id === "j2");
const featBody = JSON.parse(calls.find((c) => c.method === "POST" && c.path === "/ai-batch/jobs").body);
t("create body includes triage_only + precheck fields",
	featBody.triage_only === true
	&& featBody.precheck === true
	&& featBody.precheck_min_ok === 0.35);

calls.length = 0;
await apiFeat.runJobPipeline({
	family: "RLWC",
	cluster_name: "edge",
	precheck: true,
	precheck_min_ok: 0,
	files: [new w.File([new Uint8Array([1])], "a.jpg", { type: "image/jpeg" })],
	maxPerRequest: 10
});
const edge0 = JSON.parse(calls.find((c) => c.method === "POST" && c.path === "/ai-batch/jobs").body);
t("create clamps precheck_min_ok 0 → 0.01", edge0.precheck_min_ok === 0.01);
calls.length = 0;
await apiFeat.runJobPipeline({
	family: "RLWC",
	cluster_name: "edge1",
	precheck: true,
	precheck_min_ok: 1,
	files: [new w.File([new Uint8Array([1])], "a.jpg", { type: "image/jpeg" })],
	maxPerRequest: 10
});
const edge1 = JSON.parse(calls.find((c) => c.method === "POST" && c.path === "/ai-batch/jobs").body);
t("create clamps precheck_min_ok 1 → 0.99", edge1.precheck_min_ok === 0.99);
const cont = await apiFeat.continueJob("j2");
t("continueJob posts /continue",
	cont.job_id === "j2"
	&& calls.some((c) => c.method === "POST" && /\/continue$/.test(c.path)));

t("index has triage/precheck form controls",
	/id="onlineAiBatchTriageOnly"/.test(indexHtml)
	&& /Μόνο διαχωρισμός AI OK/.test(indexHtml)
	&& /id="onlineAiBatchPrecheck"/.test(indexHtml)
	&& /Προέλεγχος με δείγμα/.test(indexHtml)
	&& /id="onlineAiBatchPrecheckMinOk"/.test(indexHtml));
t("admin has triage/precheck form controls",
	/id="aiBatchTriageOnly"/.test(adminHtml)
	&& /id="aiBatchPrecheck"/.test(adminHtml)
	&& /id="aiBatchPrecheckMinOk"/.test(adminHtml));
t("batch JS wires continue + feature gates",
	/continueJob|data-oai-act="continue"|precheck_failed/.test(batchJs)
	&& /continueJob|data-ai-act="continue"|precheck_failed/.test(adminJs)
	&& /hasFeature|FEATURE_TRIAGE_ONLY|FEATURE_PRECHECK/.test(batchJs)
	&& /hasFeature|FEATURE_TRIAGE_ONLY|FEATURE_PRECHECK/.test(adminJs));
t("ai-batch assets cache bust v9",
	/ai-batch-api\.js\?v=9/.test(indexHtml)
	&& /ai-batch\.js\?v=7/.test(indexHtml)
	&& /admin-ai-batch\.js\?v=10/.test(adminHtml)
	&& /admin\.css\?v=21/.test(adminHtml)
	&& /ai-batch\.css\?v=7/.test(indexHtml));
t("threshold inputs are 1–99",
	/id="onlineAiBatchPrecheckMinOk"[^>]*min="1"[^>]*max="99"/.test(indexHtml)
	&& /id="aiBatchPrecheckMinOk"[^>]*min="1"[^>]*max="99"/.test(adminHtml));
t("admin has independent brief family + collapse markup",
	/id="aiBriefFamily"/.test(adminHtml)
	&& /id="aiBatchRunPanel"/.test(adminHtml)
	&& /id="aiBriefPanel"/.test(adminHtml)
	&& /id="aiBatchRunBriefHint"/.test(adminHtml)
	&& /id="aiBatchProgressBrief"/.test(adminHtml));
t("formatRunBriefHint applied/missing",
	w.AnnoAiBatchApi.formatRunBriefHint({ exists: true, lines: 3 }).text.indexOf("Θα εφαρμοστεί Auto-Brief (3 γραμμές)") === 0
	&& w.AnnoAiBatchApi.formatRunBriefHint({ exists: false }).text === "Χωρίς Auto-Brief");
t("formatJobBriefBadge uses brief_chars not pipeline",
	w.AnnoAiBatchApi.formatJobBriefBadge({ status: "done", brief_chars: 120 }).kind === "applied"
	&& w.AnnoAiBatchApi.formatJobBriefBadge({ status: "running", stage: "queued", brief_chars: 0 }).kind === "unknown"
	&& w.AnnoAiBatchApi.formatJobBriefBadge({ status: "running", stage: "uploading", brief_chars: 0 }).kind === "unknown"
	&& w.AnnoAiBatchApi.formatJobBriefBadge({ status: "uploading", stage: "uploading", brief_chars: 0 }).kind === "unknown"
	&& w.AnnoAiBatchApi.formatJobBriefBadge({ status: "canceled", stage: "canceled", brief_chars: 0 }).kind === "unknown"
	&& w.AnnoAiBatchApi.formatJobBriefBadge({ status: "error", stage: "error", brief_chars: 0 }).kind === "unknown"
	&& w.AnnoAiBatchApi.formatJobBriefBadge({ status: "canceled", stage: "gemini", brief_chars: 0 }).kind === "unknown"
	&& w.AnnoAiBatchApi.formatJobBriefBadge({ status: "done", brief_chars: 0 }).kind === "none"
	&& w.AnnoAiBatchApi.formatJobBriefBadge({ status: "running", stage: "gemini", brief_chars: 0 }).kind === "none"
	&& w.AnnoAiBatchApi.formatJobBriefBadge({ status: "precheck_failed", stage: "precheck", brief_chars: 0 }).kind === "none");
t("normalizeBriefsIndex maps list",
	!!w.AnnoAiBatchApi.normalizeBriefsIndex({ briefs: [{ family: "RLWC", exists: true }] }).RLWC);

function fakeFiles(n, prefix) {
	prefix = prefix || "frame_";
	const out = [];
	for (let i = 1; i <= n; i++) {
		const num = String(i).padStart(4, "0");
		out.push({ name: prefix + num + ".jpg" });
	}
	return out;
}
function boxAnn(brand, tpoint, corr) {
	const a = {
		brand,
		tpoint,
		startPoint: [0, 0],
		diagPoint: [10, 10]
	};
	if (corr === "relabel") {
		a.aiReview = "relabel";
		a.aiOriginalLabel = brand + "|Other";
	} else if (corr === "added") {
		a.aiReview = "added";
	} else if (corr === "ok") {
		a.aiReview = "ok";
	}
	return a;
}

{
	const files = fakeFiles(50);
	const all = w.AnnoAiBatchApi.selectBriefSampleFrames(files, null, { max: 200 });
	t("brief sample: <=max sends all", all.mode === "all" && all.selected === 50 && !all.truncated);
}

{
	const files = fakeFiles(500);
	const fb = w.AnnoAiBatchApi.selectBriefSampleFrames(files, "{not-json", { max: 200 });
	t("brief sample: bad JSON falls back to even spread",
		fb.mode === "fallback" && fb.selected === 200 && fb.truncated
		&& /αυτόματη επιλογή/.test(fb.note)
		&& fb.files[0].name === "frame_0001.jpg"
		&& fb.files[fb.files.length - 1].name === "frame_0500.jpg");
}

{
	const files = fakeFiles(250);
	const images = {};
	for (let i = 1; i <= 10; i++) {
		const stem = "frame_" + String(i).padStart(4, "0");
		images[stem] = {
			imageName: stem + ".jpg",
			annotations: [boxAnn("BrandA", "LED", i === 1 ? "relabel" : "ok")]
		};
	}
	const sample = w.AnnoAiBatchApi.selectBriefSampleFrames(files, { images }, { max: 200 });
	t("brief sample: usable<=max sends all matched",
		sample.mode === "usable_all" && sample.selected === 10 && sample.usable === 10
		&& sample.truncated && /10 από 250/.test(sample.note));
}

{
	const files = fakeFiles(400);
	const images = {};
	/* Common label on many frames */
	for (let i = 1; i <= 300; i++) {
		const stem = "frame_" + String(i).padStart(4, "0");
		images[stem] = {
			imageName: stem + ".jpg",
			annotations: [boxAnn("Common", "Board", "ok")]
		};
	}
	/* Rare corrected label on a few frames */
	for (let i of [10, 20, 30, 40, 50, 60]) {
		const stem = "frame_" + String(i).padStart(4, "0");
		images[stem].annotations.push(boxAnn("Rare", "Corner", "relabel"));
	}
	/* Deleted-only frame */
	images["frame_0070"] = {
		imageName: "frame_0070.jpg",
		annotations: [],
		aiDeleted: [boxAnn("Gone", "Sign")]
	};
	const sample = w.AnnoAiBatchApi.selectBriefSampleFrames(files, { images }, { max: 200, perLabel: 5 });
	const names = new Set(sample.files.map((f) => f.name));
	t("brief sample: caps at 200 with greek note",
		sample.selected === 200 && sample.truncated && sample.mode === "sampled"
		&& sample.note === "Θα σταλούν 200 από 400 καρέ (αυτόματη επιλογή)");
	t("brief sample: includes rare correction frames",
		names.has("frame_0010.jpg") && names.has("frame_0020.jpg") && names.has("frame_0070.jpg"));
	t("brief sample: fill may include non-JSON folder frames",
		sample.files.length === 200);
}

{
	const files = fakeFiles(250);
	const images = {};
	/* No matching stems with boxes */
	images["other_001"] = {
		imageName: "other_001.jpg",
		annotations: [boxAnn("X", "Y", "ok")]
	};
	const sample = w.AnnoAiBatchApi.selectBriefSampleFrames(files, { images }, { max: 200 });
	t("brief sample: no stem match → fallback",
		sample.mode === "fallback" && sample.selected === 200 && sample.usable === 0);
}

{
	const files = fakeFiles(10);
	const images = {
		frame_0003: {
			imageName: "frame_0003.png",
			annotations: [{ brand: "A", tpoint: "B" }] /* no box */
		}
	};
	const sample = w.AnnoAiBatchApi.selectBriefSampleFrames(files, { images }, { max: 5 });
	t("brief sample: no-box annotations skipped → fallback when none usable",
		sample.mode === "fallback" && sample.selected === 5);
}

t("evenSpreadPick unique count",
	w.AnnoAiBatchApi.evenSpreadPick([1, 2, 3, 4, 5, 6, 7, 8], 4).length === 4);
t("fileStem strips extension",
	w.AnnoAiBatchApi.fileStem("path/to/frame_01.JPG") === "frame_01");
t("admin brief frames hint markup",
	/id="aiBriefFramesHint"/.test(adminHtml));
t("admin startBriefUpdate uses selectBriefSampleFrames",
	/selectBriefSampleFrames/.test(adminJs));

console.log("\n" + ok + " assertions passed");
