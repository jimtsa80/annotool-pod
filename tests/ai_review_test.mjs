// AI-reviewed JSON helpers + navigation filter.
// Run: node tests/ai_review_test.mjs
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");

let ok = 0;
function t(name, cond) {
	assert.ok(cond, name);
	ok++;
	console.log("ok  -", name);
}

function extract(src, startRe, endRe) {
	const start = src.search(startRe);
	assert.ok(start >= 0, "start " + startRe);
	const from = src.slice(start);
	const end = from.search(endRe);
	assert.ok(end > 0, "end " + endRe);
	return from.slice(0, end);
}

const src = read("js/webannotool.js");
const html = read("index.html");
const livesync = read("js/livesync.js");
const exportsSrc = read("js/exports.js");
const css = read("css/modern.css");

/* ---- UI markup & cache bust ---- */
t("ai review checkbox in index.html", /id="aiReviewOnly"/.test(html) && /Μόνο προς έλεγχο/.test(html));
t("ai mark-ok button in index.html", /id="aiMarkOkBtn"/.test(html) && /Όλα AI OK → reviewed/.test(html));
t("webannotool cache bust v51", /webannotool\.js\?v=51/.test(html));
t("livesync cache bust v40", /livesync\.js\?v=40/.test(html));
t("exports cache bust v15", /exports\.js\?v=15/.test(html));
t("modern.css cache bust v46", /modern\.css\?v=46/.test(html));
t("frameAiStatus styles", /#frameAiStatus/.test(css) && /\.ai-ok/.test(css) && /\.ai-review/.test(css));
t("aiReasonHint styles", /#aiReasonHint/.test(css) && /#aiReasonHintToggle/.test(css) && /text-overflow:\s*ellipsis/.test(css));
t("hint strip is single-line", /#aiReasonHint[\s\S]*white-space:\s*nowrap/.test(css));

/* ---- livesync / exports wiring ---- */
t("livesync blocks predictions on AI frames", /frameHasAiStatus\(imName\)/.test(livesync));
t("livesync exposes markReviewed", /markReviewed:\s*markReviewedMany/.test(livesync));
t("exports attach ai fields on delivery", /annoAiAttachAll\(payload\.images\)/.test(exportsSrc));
t("storeAnnotationImg preserves aiStatus", /prevAi/.test(src) && /a\.aiStatus = prevAi\.status/.test(src));
t("storeAnnotationImg preserves aiReview", /d\.aiReview\s*=\s*_ar/.test(src) && /annoAiNormalizeReview/.test(src));
t("loadAnnotationImg restores aiReview", /poly\.annotation\.aiReview\s*=\s*_rev/.test(src) && /applyAiReviewStyle\(poly\)/.test(src));
t("mergeAnnotationPayload ingests ai", /annoAiIngestImages\(data\.images\)/.test(src));
t("seekCombo respects AI filter", /framePassesNavFilters/.test(src) && /annoAiFilterEnabled/.test(src));
t("hint localStorage key", /annotool\.aiReasonHint/.test(src));
t("dashed AI stroke constant", /AI_REVIEW_STROKE\s*=\s*"#e6a100"/.test(src));

/* ---- AnnoAi helpers via vm ---- */
{
	const stemChunk = extract(src, /function imageStem\(/, /\nfunction countGrouped\(/);
	const aiChunk = extract(src, /function annoAiNormalizeStatus\(/, /\nfunction uniqueArr\(/);
	// Trim window.AnnoAi assignment / DOM bind from the end of the ai chunk
	const aiFns = aiChunk.replace(/\nwindow\.AnnoAi = \{[\s\S]*$/, "\n");

	const ls = Object.create(null);
	const documentStub = {
		getElementById(id) {
			if (id === "aiReviewOnly") return this._box;
			if (id === "aiReviewWrap") return this._wrap;
			if (id === "aiReviewOnlyLabel") return this._label;
			if (id === "aiMarkOkBtn") return this._btn;
			if (id === "frameAiStatus") return this._badge;
			if (id === "aiReasonHint") return this._hint;
			if (id === "aiReasonHintToggle") return this._toggle;
			if (id === "box") return this._boxEl;
			return null;
		},
		createElement(tag) {
			const el = {
				tagName: String(tag).toUpperCase(),
				id: "",
				className: "",
				hidden: false,
				textContent: "",
				title: "",
				children: [],
				style: {},
				setAttribute(k, v) { this["data-" + k] = v; },
				removeAttribute() {},
				getAttribute() { return ""; },
				addEventListener() {},
				appendChild(child) { this.children.push(child); return child; },
				querySelector(sel) {
					if (sel === ".ai-reason-text") return this.children.find((c) => c.className === "ai-reason-text") || null;
					return null;
				}
			};
			return el;
		},
		_box: { checked: true, addEventListener() {}, _aiBound: true },
		_wrap: { hidden: true },
		_label: { textContent: "" },
		_btn: { hidden: true, disabled: false, title: "", addEventListener() {}, _aiBound: true },
		_badge: {
			hidden: true,
			textContent: "",
			className: "",
			title: "",
			removeAttribute() {},
			setAttribute() {}
		},
		_hint: null,
		_toggle: null,
		_boxEl: {
			appendChild(child) {
				if (child && child.id === "aiReasonHint") documentStub._hint = child;
				if (child && child.id === "aiReasonHintToggle") documentStub._toggle = child;
				if (child && child.id === "frameAiStatus") documentStub._badge = child;
				return child;
			}
		},
		readyState: "complete",
		addEventListener() {}
	};

	const sandbox = {
		console,
		Object,
		String,
		Math,
		document: documentStub,
		localStorage: {
			getItem(k) { return Object.prototype.hasOwnProperty.call(ls, k) ? ls[k] : null; },
			setItem(k, v) { ls[k] = String(v); },
			removeItem(k) { delete ls[k]; }
		},
		window: { AnnoNoTraining: () => false },
		brd: null,
		imIndices: ["00001", "00002", "00003", "00004", "00005"],
		imName: "00001",
		imIndex: 0,
		imReadFlag: false,
		Noty: function () { return { show() {} }; },
		performance: { now: () => 0 }
	};
	sandbox.window.document = documentStub;
	sandbox.window.localStorage = sandbox.localStorage;
	vm.createContext(sandbox);
	vm.runInContext(stemChunk + "\n" + aiFns, sandbox);

	const {
		annoAiClear, annoAiIngestImages, annoAiOf, annoAiHasAny, annoAiCounts,
		annoAiAutoOkNames, annoAiFilterEnabled, framePassesAiFilter, annoAiAttachAll,
		annoAiApplyToEntry, annoAiNormalizeStatus, annoAiNormalizeReview, boxNeedsAiAttention,
		applyAiReviewStyle, clearAiReviewOnEdit, paintFrameAiBadge, paintFrameAiReasonHint,
		annoAiHintVisiblePref, annoAiSetHintVisiblePref, imageStem
	} = sandbox;

	t("imageStem helper present", imageStem("cam/00012") === "00012");

	annoAiClear();
	t("clear leaves empty", !annoAiHasAny());

	const plain = {
		"00001": { imageName: "00001", annotations: [{ brand: "Nike", tpoint: "LED", hits: 1, startPoint: [0, 0], diagPoint: [1, 1] }] }
	};
	annoAiIngestImages(plain);
	t("plain JSON has no AI meta", !annoAiHasAny());

	const mixed = {
		"00001": {
			imageName: "00001",
			aiStatus: "auto_ok",
			annotations: [{ brand: "Nike", tpoint: "LED", hits: 1, startPoint: [0, 0], diagPoint: [10, 10] }]
		},
		"00002": {
			imageName: "00002",
			aiStatus: "needs_review",
			aiReason: "missing: Mirra Andreeva  - Nike|Visor",
			annotations: [{ brand: "Adidas", tpoint: "Board", hits: 1, startPoint: [0, 0], diagPoint: [10, 10] }]
		},
		"00003": {
			imageName: "00003",
			aiStatus: "auto_ok",
			annotations: []
		},
		"00004": {
			imageName: "00004",
			aiStatus: "needs_review",
			aiReason: "relabel #2",
			annotations: [{ brand: "Puma", tpoint: "Shirt", hits: 1, startPoint: [0, 0], diagPoint: [10, 10] }]
		},
		"00005": {
			imageName: "00005",
			annotations: [{ brand: "X", tpoint: "Y", hits: 1, startPoint: [0, 0], diagPoint: [10, 10] }]
		}
	};
	annoAiIngestImages(mixed);
	t("mixed JSON detected", annoAiHasAny());
	t("normalize rejects junk", annoAiNormalizeStatus("maybe") === "" && annoAiNormalizeStatus("auto_ok") === "auto_ok");
	t("of auto_ok", annoAiOf("00001").status === "auto_ok");
	t("of needs_review + reason", annoAiOf("00002").status === "needs_review" && /Mirra/.test(annoAiOf("00002").reason));
	t("of empty auto_ok kept", annoAiOf("00003").status === "auto_ok");
	t("of plain frame null", annoAiOf("00005") == null);

	const counts = annoAiCounts();
	t("counts needs/total", counts.needs === 2 && counts.total === 4);

	documentStub._box.checked = true;
	t("filter enabled when checked", annoAiFilterEnabled());
	t("filter skips auto_ok", framePassesAiFilter("00001") === false);
	t("filter keeps needs_review", framePassesAiFilter("00002") === true);
	t("filter keeps plain (no ai) as skip when filter on", framePassesAiFilter("00005") === false);

	documentStub._box.checked = false;
	t("filter off visits all", !annoAiFilterEnabled() && framePassesAiFilter("00001") === true);

	const autos = annoAiAutoOkNames();
	t("autoOk names", autos.length === 2 && autos.indexOf("00001") >= 0 && autos.indexOf("00003") >= 0);

	const entry = { imageName: "00002", annotations: [] };
	annoAiApplyToEntry(entry, "00002");
	t("apply writes aiStatus/aiReason", entry.aiStatus === "needs_review" && /Mirra/.test(entry.aiReason));

	const exported = {
		"00001": { imageName: "00001", annotations: [{ brand: "Nike", tpoint: "LED", hits: 1 }] },
		"00002": { imageName: "00002", annotations: [{ brand: "Adidas", tpoint: "Board", hits: 1 }] }
	};
	annoAiAttachAll(exported);
	t("attach on export auto_ok", exported["00001"].aiStatus === "auto_ok");
	t("attach on export needs_review", exported["00002"].aiStatus === "needs_review");

	t("normalizeReview accepts known", annoAiNormalizeReview("uncertain") === "uncertain" && annoAiNormalizeReview("relabeled") === "relabeled");
	t("normalizeReview rejects junk", annoAiNormalizeReview("maybe") === "" && annoAiNormalizeReview("OK") === "");
	t("needsAttention uncertain/relabeled", boxNeedsAiAttention({ aiReview: "uncertain" }) && boxNeedsAiAttention({ annotation: { aiReview: "relabeled" } }));
	t("needsAttention skips ok", !boxNeedsAiAttention({ aiReview: "ok" }) && !boxNeedsAiAttention({ aiReview: "not_checked" }));

	function mockBorder() {
		return { attrs: {}, setAttribute(a) { Object.assign(this.attrs, a); } };
	}
	function mockPoly(review, locked) {
		return {
			annotation: { aiReview: review, locked: !!locked },
			borders: [mockBorder(), mockBorder(), mockBorder(), mockBorder()]
		};
	}
	const flagged = mockPoly("uncertain");
	applyAiReviewStyle(flagged);
	t("dashed amber on uncertain", flagged.borders[0].attrs.dash === 2 && flagged.borders[0].attrs.strokeColor === "#e6a100");
	const okBox = mockPoly("ok");
	applyAiReviewStyle(okBox);
	t("solid default on ok", okBox.borders[0].attrs.dash === 0 && okBox.borders[0].attrs.strokeColor === "#4fe2ff");
	const lockedOk = mockPoly("ok", true);
	applyAiReviewStyle(lockedOk);
	t("locked ok keeps dash without amber", lockedOk.borders[0].attrs.dash === 2 && lockedOk.borders[0].attrs.strokeColor === "#4fe2ff");
	clearAiReviewOnEdit(flagged);
	t("clearAiReviewOnEdit drops flag", !flagged.annotation.aiReview && flagged.borders[0].attrs.dash === 0);

	sandbox.imName = "00002";
	paintFrameAiBadge();
	t("hint strip shown on needs_review", documentStub._hint && documentStub._hint.hidden === false);
	t("hint toggle shown", documentStub._toggle && documentStub._toggle.hidden === false);
	const hintText = documentStub._hint && documentStub._hint.querySelector(".ai-reason-text");
	t("hint text has reason", hintText && /Mirra/.test(hintText.textContent));
	t("hint pref default on", annoAiHintVisiblePref() === true);
	annoAiSetHintVisiblePref(false);
	paintFrameAiReasonHint();
	t("hint hide persisted", annoAiHintVisiblePref() === false && documentStub._hint.hidden === true);
	t("hint toggle remains for re-show", documentStub._toggle.hidden === false);
	annoAiSetHintVisiblePref(true);
	paintFrameAiReasonHint();
	t("hint show again", documentStub._hint.hidden === false);

	sandbox.imName = "00001";
	paintFrameAiBadge();
	t("auto_ok hides hint", documentStub._hint.hidden === true && documentStub._toggle.hidden === true);

	sandbox.imName = "00005";
	paintFrameAiBadge();
	t("plain frame hides hint", documentStub._hint.hidden === true && documentStub._toggle.hidden === true);
}

/* ---- navigation seek with AI filter (seekCombo / first / last) ---- */
{
	const stemChunk = extract(src, /function imageStem\(/, /\nfunction countGrouped\(/);
	const aiChunk = extract(src, /function annoAiNormalizeStatus\(/, /\nfunction uniqueArr\(/);
	const aiFns = aiChunk.replace(/\nwindow\.AnnoAi = \{[\s\S]*$/, "\n");
	const navChunk = extract(
		src,
		/function navCombo\(/,
		/\nvar carryStickyFrom/
	);

	const box = { checked: true };
	const sandbox = {
		console, Object, String, Math, Array,
		document: { getElementById: (id) => (id === "aiReviewOnly" ? box : null) },
		window: {},
		imIndices: ["00001", "00002", "00003", "00004", "00005"],
		allAnnotations: { images: {} },
		brd: { renderer: true },
		Noty: function () { return { show() {} }; }
	};
	vm.createContext(sandbox);
	vm.runInContext(
		stemChunk + "\n" + aiFns + "\n" +
		// stubs for combo filter pieces used by seekCombo
		`function activeNavCombos(){return null;}
		 function imageHasAnyCombo(){return true;}
		 function imageHasCombo(){return true;}
		 function navCombo(){return null;}
		 function activeNavCombosMany(){return null;}
		` + navChunk,
		sandbox
	);

	sandbox.annoAiClear();
	sandbox.annoAiIngestImages({
		"00001": { aiStatus: "auto_ok", annotations: [{}] },
		"00002": { aiStatus: "needs_review", annotations: [{}] },
		"00003": { aiStatus: "auto_ok", annotations: [{}] },
		"00004": { aiStatus: "needs_review", annotations: [{}] },
		"00005": { aiStatus: "auto_ok", annotations: [{}] }
	});
	box.checked = true;
	t("first needs_review is 00002", sandbox.firstComboIndex() === 1);
	t("last needs_review is 00004", sandbox.lastComboIndex() === 3);
	t("seek next from 0 -> 1", sandbox.seekCombo(0, 1) === 1);
	t("seek next from 1 -> 3", sandbox.seekCombo(1, 1) === 3);
	t("seek next from 3 -> -1", sandbox.seekCombo(3, 1) === -1);
	t("seek prev from 3 -> 1", sandbox.seekCombo(3, -1) === 1);

	box.checked = false;
	t("filter off first is 0", sandbox.firstComboIndex() === 0);
	t("filter off seek next from 0 -> 1", sandbox.seekCombo(0, 1) === 1);
}

console.log("\n" + ok + " assertions passed");
