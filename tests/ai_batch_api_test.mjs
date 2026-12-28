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

console.log("\n" + ok + " assertions passed");
