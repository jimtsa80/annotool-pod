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
t("ai review filter in index.html", /id="aiReviewFilter"/.test(html) && /Προς έλεγχο/.test(html) && /data-ai-filter="needs"/.test(html) && /data-ai-filter="ok"/.test(html));
t("ai review filter has no Relabel button", !/data-ai-filter="relabel"/.test(html));
t("Online AI Batch entry is separate from liveSync", /id="onlineAiBatchBtn"/.test(html) && /id="liveSync"/.test(html));
t("AnnoAiApplyReviewDoc helper present", /function AnnoAiApplyReviewDoc|window\.AnnoAiApplyReviewDoc/.test(src));
t("ai review panel hosts chrome beside box", /id="aiReviewPanel"/.test(html) && /id="aiReviewPanelBody"/.test(html) && /id="aiReasonBar"/.test(html) && /id="aiFrameBoxList"/.test(html) && /id="box"/.test(html));
t("ai chrome not above box in leftcol", !/<div id="leftcol"[\s\S]*id="aiReasonBar"[\s\S]*id="box"/.test(html.replace(/\s+/g, " ")));
t("ai mark-ok button in index.html", /id="aiMarkOkBtn"/.test(html) && /Όλα AI OK → reviewed/.test(html));
t("ai undo buttons in index.html", /id="aiUndoBtn"/.test(html) && /Αναίρεση AI/.test(html) && /id="aiUndoFrameBtn"/.test(html) && /Αναίρεση αλλαγών frame/.test(html));
t("webannotool cache bust v68", /webannotool\.js\?v=68/.test(html));
t("livesync cache bust v40", /livesync\.js\?v=40/.test(html));
t("exports cache bust v15", /exports\.js\?v=15/.test(html));
t("modern.css cache bust v62", /modern\.css\?v=62/.test(html));
t("livehud.css cache bust v26", /livehud\.css\?v=26/.test(html));
t("keyboard cache bust v16", /keyboard\.js\?v=16/.test(html));
t("shortcuts-modal cache bust v10", /shortcuts-modal\.js\?v=10/.test(html));
t("livehud.js cache bust v37", /livehud\.js\?v=37/.test(html));
t("AI Batch help section in shortcuts modal", /annoScAiBatch/.test(read("js/shortcuts-modal.js")) && /annoScSwatch-added/.test(read("css/modern.css")) && /Shift.*Z/.test(read("js/shortcuts-modal.js")) && /Αναίρεση αλλαγών frame/.test(read("js/shortcuts-modal.js")) && /μικρότερα από/.test(read("js/shortcuts-modal.js")) && /και στα καρέ που έχω ήδη δει/.test(read("js/shortcuts-modal.js")) && /Μόνο διαχωρισμός AI OK/.test(read("js/shortcuts-modal.js")) && /Προέλεγχος με δείγμα/.test(read("js/shortcuts-modal.js")) && /Ίσως λείπει/.test(read("js/shortcuts-modal.js")) && /πίνακας AI δεξιά/.test(read("js/shortcuts-modal.js")));
t("ai-batch assets cache bust", /ai-batch-api\.js\?v=9/.test(html) && /ai-batch\.js\?v=7/.test(html) && /ai-batch\.css\?v=7/.test(html));
t("triage-only helpers present", /annoAiIsTriageOnly/.test(src) && /annoAiFormatTriageReasonHint/.test(src) && /aiPipeline\.triageOnly/.test(src));
t("Gemini added styles present", /AI_ADDED_STROKE/.test(src) && /AI_RELABEL_STROKE/.test(src) && /AI_DELETED_STROKE/.test(src) && /aiReview:\s*"added"|added:\s*1/.test(src));
t("AI+ badge removed from overlay CSS", !/\.ai-box-added-badge/.test(css) && /\.ai-box-ghost/.test(css) && /\.ai-box-hover-ring/.test(css) && /\.ai-box-selected-ring/.test(css));
t("ai review panel styles", /#aiReviewPanel/.test(css) && /\.ai-review-panel-body/.test(css) && /\.ai-frame-box-row\.is-selected/.test(css));
t("undo uses paint-time needle", /needle:\s*annoAiCloneNeedle/.test(src) && /function annoAiBoardNeedleFromStoredAnn/.test(src) && /__aiUndoStoreRefreshLock/.test(src));
t("plain Z rebuilds AI meta", /removedAddedLabels/.test(src) && /function removeHighlightedObj\(/.test(src) && /annoAiRebuildFrameMeta\(imName/.test(src));
t("added undo helpers present", /function annoAiRemoveOneAdded\(/.test(src) && /function annoAiFindAddedIndex\(/.test(src) && /function annoAiRemoveAddedOnFrame\(/.test(src));
t("bulk added size/accept helpers present", /function annoAiBoxSizePx\(/.test(src) && /function annoAiIsFrameAccepted\(/.test(src) && /function annoAiCountAddedPending\(/.test(src) && /function annoAiUndoLastBulkRemoval\(/.test(src));
t("includeAccepted helpers present", /includeAccepted/.test(src) && /aiUndoIncludeAccepted/.test(src) && /aiUndoGlobalFilterBtn/.test(src) && /annoAiVisibleAddedLabels/.test(src));
t("missing label helper present", /function annoAiMissingLabel\(/.test(src) && /removedAddedLabels/.test(src));
t("undo modal search/size/thumbs styles", /\.ai-undo-search/.test(css) && /\.ai-undo-size-input/.test(css) && /\.ai-undo-thumbs/.test(css) && /\.ai-undo-last-bulk/.test(css) && /\.ai-undo-include-accepted/.test(css));
t("aiUserAccepted marker persisted", /aiUserAccepted/.test(src) && /__aiAcceptLeave/.test(src));
t("hover undo helpers present", /function annoAiHoverUndoTarget\(/.test(src) && /function annoAiUndoHoveredBox\(/.test(src) && /function annoAiPlaceUndoBtnOutside\(/.test(src));
t("ai frame box list in index.html", /id="aiFrameBoxList"/.test(html));
t("frameAiStatus styles", /#frameAiStatus/.test(css) && /\.ai-ok/.test(css) && /\.ai-review/.test(css) && !/\.ai-relabel/.test(css));
t("aiReasonHint styles in panel", /#aiReasonBar/.test(css) && /#aiReasonHint/.test(css) && /#aiReasonHintToggle/.test(css));
t("hint text can wrap in panel", /#aiReasonHint[\s\S]*white-space:\s*normal/.test(css));
t("hint bar is not absolute overlay", !/#aiReasonHint\s*\{[^}]*position:\s*absolute/.test(css));
t("frameAiStatus not absolute on image", !/#frameAiStatus\s*\{[^}]*position:\s*absolute/.test(css));
t("filter segment styles", /\.ai-filter-seg/.test(css) && /\.ai-filter-btn/.test(css));
t("undo modal styles", /#aiUndoModal/.test(css) && /\.ai-undo-panel/.test(css) && /\.ai-undo-btn/.test(css));
t("per-box undo styles", /#aiFrameBoxList/.test(css) && /\.ai-box-undo-btn/.test(css) && /\.ai-frame-box-deleted/.test(css) && /#aiBoxUndoLayer/.test(css) && /\.ai-frame-box-reason/.test(css));
t("Shift+Z shortcut bound", /shift\+z/.test(read("js/keyboard.js")) && /Shift.*Z/.test(read("js/shortcuts-modal.js")));

/* ---- livesync / exports wiring ---- */
t("livesync blocks predictions on AI frames", /frameHasAiStatus\(imName\)/.test(livesync));
t("livesync exposes markReviewed", /markReviewed:\s*markReviewedMany/.test(livesync));
t("exports attach ai fields on delivery", /annoAiAttachAll\(payload\.images\)/.test(exportsSrc));
t("storeAnnotationImg preserves aiStatus", /prevAi/.test(src) && /a\.aiStatus = prevAi\.status/.test(src));
t("storeAnnotationImg preserves aiReview", /d\.aiReview\s*=\s*_ar/.test(src) && /annoAiNormalizeReview/.test(src));
t("storeAnnotationImg preserves aiOriginalLabel", /d\.aiOriginalLabel\s*=/.test(src));
t("storeAnnotationImg preserves aiDeleted", /prevDeleted/.test(src) && /a\.aiDeleted = prevDeleted/.test(src));
t("storeAnnotationImg scales aiDeleted on resize", /annoAiScaleDeletedList\(prevDeleted/.test(src));
t("loadAnnotationImg restores aiReview", /poly\.annotation\.aiReview\s*=\s*_rev/.test(src) && /applyAiReviewStyle\(poly\)/.test(src));
t("loadAnnotationImg restores aiOriginalLabel", /poly\.annotation\.aiOriginalLabel\s*=/.test(src));
t("loadAnnotationImg stamps aiStoreIndex", /aiStoreIndex:\s*b/.test(src));
t("loadAnnotationImg rebuilds undo UI after boxes", /paintAiFrameBoxList\(\)/.test(src) && /function loadAnnotationImg\(/.test(src));
t("mergeAnnotationPayload ingests ai", /annoAiIngestImages\(data\.images\)/.test(src));
t("mergeAnnotationPayload keeps aiDeleted", /incomingDeleted/.test(src) && /aiDeleted/.test(src) && /annoAiScaleDeletedIntoFrame|aiDeleted = incomingDeleted/.test(src));
t("seekCombo respects AI filter", /framePassesNavFilters/.test(src) && /annoAiFilterEnabled/.test(src));
t("hint localStorage key", /annotool\.aiReasonHint/.test(src));
t("dashed AI stroke constant", /AI_REVIEW_STROKE\s*=\s*"#e6a100"/.test(src));
t("relabel stroke distinct", /AI_RELABEL_STROKE\s*=\s*"#ff9f43"/.test(src));
t("bucket helper present", /function annoAiBucket\(/.test(src));
t("undo helpers present", /function annoAiUndoFrame\(/.test(src) && /function annoAiUndoRelabelPair\(/.test(src) && /function annoAiUndoDeletedLabel\(/.test(src) && /function annoAiUndoAllChanges\(/.test(src));
t("per-box undo helpers present", /function annoAiUndoOneBoxRelabel\(/.test(src) && /function annoAiRestoreOneDeleted\(/.test(src) && /function paintAiFrameBoxList\(/.test(src));
t("per-box undo geometry helpers present", /function annoAiFindDeletedIndex\(/.test(src) && /function annoAiPlaceUndoBtnPos\(/.test(src) && /function annoAiPolyLiveGeom\(/.test(src) && /function annoAiPlaceUndoBtnOutside\(/.test(src));
t("coord scale helpers present", /function annoAiScaleDeletedList\(/.test(src) && /function annoAiFrameDimScale\(/.test(src) && /function annoAiNeedleToStoredSpace\(/.test(src) && /function annoAiResolveStoreIndex\(/.test(src));
t("canvas undo layer caches hover targets", /annoAiPushUndoTarget\(/.test(src) && /usedRelabel/.test(src) && /_aiUndoHover\.targets/.test(src));
t("loadAnnotationImg keeps startPoint for undo match", /startPoint:\s*\[a\[b\]\.startPoint\[0\]\s*\*\s*sx/.test(src));
t("pan/zoom repaint hooks moveOrigin", /wrap\("moveOrigin"\)/.test(src));

/* ---- AnnoAi helpers via vm ---- */
{
	const stemChunk = extract(src, /function imageStem\(/, /\nfunction countGrouped\(/);
	const aiChunk = extract(src, /function annoAiNormalizeStatus\(/, /\nfunction uniqueArr\(/);
	const aiFns = aiChunk.replace(/\nwindow\.AnnoAi = \{[\s\S]*$/, "\n");

	const ls = Object.create(null);
	const documentStub = {
		getElementById(id) {
			if (id === "aiReviewWrap") return this._wrap;
			if (id === "aiReviewFilter") return this._filter;
			if (id === "aiMarkOkBtn") return this._btn;
			if (id === "frameAiStatus") return this._badge;
			if (id === "aiReasonHint") return this._hint;
			if (id === "aiReasonHintToggle") return this._toggle;
			if (id === "aiReasonBar") return this._bar;
			if (id === "aiFrameBoxList") return this._boxList;
			if (id === "aiBoxUndoLayer") return this._undoLayer;
			if (id === "box") return this._boxEl;
			if (id === "leftcol") return this._leftcol;
			if (id === "aiReviewPanel") return this._panel;
			if (id === "aiReviewPanelBody") return this._panelBody;
			if (id === "aiReviewPanelToggle") return this._panelToggle;
			if (id === "col1") return this._col1;
			return null;
		},
		querySelector(sel) {
			if (sel === "#aiReviewPanelBody .ai-review-panel-head") return this._panelHead;
			if (sel === "#aiReviewPanelBody .ai-review-panel-actions") return this._panelActions;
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
				innerHTML: "",
				children: [],
				style: {},
				parentNode: null,
				setAttribute(k, v) { this["data-" + k] = v; this._attrs = this._attrs || {}; this._attrs[k] = v; },
				removeAttribute() {},
				getAttribute(k) { return (this._attrs && this._attrs[k]) || ""; },
				addEventListener() {},
				appendChild(child) {
					this.children.push(child);
					child.parentNode = this;
					if (child && child.id === "aiFrameBoxList") documentStub._boxList = child;
					if (child && child.id === "aiBoxUndoLayer") documentStub._undoLayer = child;
					return child;
				},
				removeChild(child) {
					const i = this.children.indexOf(child);
					if (i >= 0) this.children.splice(i, 1);
					if (child) child.parentNode = null;
					return child;
				},
				contains() { return false; },
				insertBefore(child, ref) {
					const i = this.children.indexOf(ref);
					if (i >= 0) this.children.splice(i, 0, child);
					else this.children.push(child);
					child.parentNode = this;
					if (child && child.id === "aiFrameBoxList") documentStub._boxList = child;
					if (child && child.id === "aiBoxUndoLayer") documentStub._undoLayer = child;
					return child;
				},
				querySelector(sel) {
					if (sel === ".ai-reason-text") return this.children.find((c) => c.className === "ai-reason-text") || null;
					if (sel === ".ai-filter-btn") return null;
					return null;
				},
				querySelectorAll(sel) {
					if (sel === ".ai-filter-btn") return this._btns || [];
					return [];
				},
				classList: {
					_owner: null,
					toggle(name, on) {
						const el = this._owner;
						const parts = String(el.className || "").split(/\s+/).filter(Boolean);
						const has = parts.indexOf(name) >= 0;
						if (on && !has) parts.push(name);
						if (!on && has) parts.splice(parts.indexOf(name), 1);
						el.className = parts.join(" ");
					}
				}
			};
			el.classList._owner = el;
			return el;
		},
		_boxList: null,
		_undoLayer: null,
		_wrap: { hidden: true },
		_filter: null,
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
		_bar: null,
		_boxEl: {
			style: { width: "640px" },
			offsetWidth: 640,
			clientWidth: 640,
			clientHeight: 360,
			parentNode: null,
			addEventListener() {},
			contains() { return false; },
			appendChild(child) {
				if (child && child.id === "frameAiStatus") documentStub._badge = child;
				if (child && child.id === "aiBoxUndoLayer") documentStub._undoLayer = child;
				return child;
			}
		},
		_leftcol: {
			children: [],
			appendChild(child) {
				this.children.push(child);
				child.parentNode = this;
				if (child && child.id === "aiFrameBoxList") documentStub._boxList = child;
				return child;
			},
			insertBefore(child, ref) {
				const i = this.children.indexOf(ref);
				if (i >= 0) this.children.splice(i, 0, child);
				else this.children.push(child);
				child.parentNode = this;
				if (child && child.id === "aiFrameBoxList") documentStub._boxList = child;
				return child;
			}
		},
		readyState: "complete",
		addEventListener() {}
	};
	documentStub._boxEl.parentNode = documentStub._leftcol;
	documentStub._col1 = documentStub.createElement("div");
	documentStub._col1.id = "col1";
	documentStub._panel = documentStub.createElement("aside");
	documentStub._panel.id = "aiReviewPanel";
	documentStub._panel.hidden = true;
	documentStub._panel.classList = {
		_owner: documentStub._panel,
		contains(name) { return String(documentStub._panel.className || "").split(/\s+/).indexOf(name) >= 0; },
		toggle(name, on) {
			const parts = String(documentStub._panel.className || "").split(/\s+/).filter(Boolean);
			const has = parts.indexOf(name) >= 0;
			if (on && !has) parts.push(name);
			if (!on && has) parts.splice(parts.indexOf(name), 1);
			documentStub._panel.className = parts.join(" ");
		},
		add(name) { this.toggle(name, true); },
		remove(name) { this.toggle(name, false); }
	};
	documentStub._panelBody = documentStub.createElement("div");
	documentStub._panelBody.id = "aiReviewPanelBody";
	documentStub._panelBody.className = "ai-review-panel-body";
	documentStub._panelHead = documentStub.createElement("div");
	documentStub._panelHead.className = "ai-review-panel-head";
	documentStub._panelActions = documentStub.createElement("div");
	documentStub._panelActions.className = "ai-review-panel-actions";
	documentStub._panelToggle = documentStub.createElement("button");
	documentStub._panelToggle.id = "aiReviewPanelToggle";
	documentStub._panelToggle._aiBound = true;
	documentStub._panel.appendChild(documentStub._panelToggle);
	documentStub._panel.appendChild(documentStub._panelBody);
	documentStub._panelBody.appendChild(documentStub._panelHead);
	documentStub._panelBody.appendChild(documentStub._panelActions);
	documentStub._bar = documentStub.createElement("div");
	documentStub._bar.id = "aiReasonBar";
	documentStub._bar.hidden = true;
	documentStub._toggle = documentStub.createElement("button");
	documentStub._toggle.id = "aiReasonHintToggle";
	documentStub._toggle.hidden = true;
	documentStub._toggle._aiBound = false;
	documentStub._hint = documentStub.createElement("div");
	documentStub._hint.id = "aiReasonHint";
	documentStub._hint.hidden = true;
	documentStub._hint.appendChild(Object.assign(documentStub.createElement("span"), { className: "ai-reason-label", textContent: "AI:" }));
	documentStub._hint.appendChild(Object.assign(documentStub.createElement("span"), { className: "ai-reason-text", textContent: "" }));
	documentStub._bar.appendChild(documentStub._toggle);
	documentStub._bar.appendChild(documentStub._hint);
	documentStub._panelBody.appendChild(documentStub._bar);
	documentStub._panelHead.appendChild(documentStub._badge);
	documentStub._filter = documentStub.createElement("span");
	documentStub._filter.id = "aiReviewFilter";
	documentStub._filter._btns = ["all", "needs", "ok"].map((mode) => {
		const b = documentStub.createElement("button");
		b.getAttribute = (k) => (k === "data-ai-filter" ? mode : "");
		b.setAttribute("data-ai-filter", mode);
		b.classList = {
			_owner: b,
			toggle(name, on) {
				const parts = String(b.className || "").split(/\s+/).filter(Boolean);
				const has = parts.indexOf(name) >= 0;
				if (on && !has) parts.push(name);
				if (!on && has) parts.splice(parts.indexOf(name), 1);
				b.className = parts.join(" ");
			}
		};
		return b;
	});
	documentStub._filter.querySelectorAll = (sel) => (sel === ".ai-filter-btn" ? documentStub._filter._btns : []);

	const sandbox = {
		console,
		Object,
		String,
		Number,
		Math,
		Array,
		JSON,
		isFinite,
		Infinity,
		document: documentStub,
		localStorage: {
			getItem(k) { return Object.prototype.hasOwnProperty.call(ls, k) ? ls[k] : null; },
			setItem(k, v) { ls[k] = String(v); },
			removeItem(k) { delete ls[k]; }
		},
		window: { AnnoNoTraining: () => false },
		brd: null,
		imIndices: ["00001", "00002", "00003", "00004", "00005", "00006"],
		imName: "00001",
		imIndex: 0,
		imReadFlag: false,
		allAnnotations: { images: {} },
		allAnnotationsDirty: false,
		Noty: function () { return { show() {} }; },
		performance: { now: () => 0 }
	};
	sandbox.window.document = documentStub;
	sandbox.window.localStorage = sandbox.localStorage;
	vm.createContext(sandbox);
	vm.runInContext(stemChunk + "\n" + aiFns, sandbox);

	const {
		annoAiClear, annoAiIngestImages, annoAiOf, annoAiHasAny, annoAiCounts, annoAiBucket,
		annoAiAutoOkNames, annoAiFilterEnabled, framePassesAiFilter, annoAiAttachAll,
		annoAiApplyToEntry, annoAiNormalizeStatus, annoAiNormalizeReview, boxNeedsAiAttention,
		applyAiReviewStyle, clearAiReviewOnEdit, paintFrameAiBadge, paintFrameAiReasonHint,
		annoAiHintVisiblePref, annoAiSetHintVisiblePref, annoAiGetFilter, annoAiSetFilter,
		annoAiNormalizeDeleted, annoAiChangeCount, annoAiCollectChanges, annoAiFrameHasUndoable,
		annoAiUndoFrame, annoAiUndoRelabelPair, annoAiUndoDeletedLabel, annoAiUndoAllChanges,
		annoAiUndoOneBoxRelabel, annoAiRestoreOneDeleted, annoAiFindRelabelIndex, annoAiFindDeletedIndex,
		annoAiFindAddedIndex, annoAiRemoveOneAdded, annoAiRemoveAddedOnFrame, annoAiIsAddedAnn,
		annoAiUndoAddedLabel, annoAiBoxSizePx, annoAiIsFrameAccepted, annoAiMarkFrameAccepted,
		annoAiCountAddedPending, annoAiUndoLastBulkRemoval, annoAiHasLastBulkRemoval,
		annoAiMissingLabel, annoAiRebuildFrameMeta, annoAiReasonKind, annoAiUndoAllAdded,
		annoAiRemember,
		paintAiFrameBoxList, paintAiBoxUndoLayer, annoAiPlaceUndoBtnPos, annoAiPlaceUndoBtnOutside,
		annoAiPolyLiveGeom, annoAiHoverUndoTarget, annoAiUndoHoveredBox, annoAiFrameDeleted, imageStem,
		annoAiScaleDeletedList, annoAiFrameDimScale, annoAiNeedleToStoredSpace, annoAiResolveStoreIndex,
		annoAiDeletedBoardGeom
	} = sandbox;
	const aiUndoHover = sandbox._aiUndoHover;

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
			annotations: [{ brand: "Nike", tpoint: "LED", hits: 1, startPoint: [0, 0], diagPoint: [10, 10], aiReview: "ok" }]
		},
		"00002": {
			imageName: "00002",
			aiStatus: "needs_review",
			aiReason: "missing: Mirra Andreeva  - Nike|Visor; uncertain #2 (Nike)",
			annotations: [
				{ brand: "Adidas", tpoint: "Board", hits: 1, startPoint: [0, 0], diagPoint: [10, 10], aiReview: "ok" },
				{ brand: "Nike", tpoint: "Visor", hits: 1, startPoint: [0, 0], diagPoint: [10, 10], aiReview: "uncertain" },
				{ brand: "Puma", tpoint: "Shirt", hits: 1, startPoint: [0, 0], diagPoint: [10, 10], aiReview: "relabel", aiOriginalLabel: "Reebok|Shirt" }
			]
		},
		"00003": {
			imageName: "00003",
			aiStatus: "auto_ok",
			annotations: []
		},
		"00004": {
			imageName: "00004",
			aiStatus: "needs_review",
			aiReason: "relabel #1 OldBrand -> NewBrand",
			annotations: [{ brand: "NewBrand", tpoint: "Shirt", hits: 1, startPoint: [0, 0], diagPoint: [10, 10], aiReview: "relabel", aiOriginalLabel: "OldBrand|Shirt" }]
		},
		"00005": {
			imageName: "00005",
			annotations: [{ brand: "X", tpoint: "Y", hits: 1, startPoint: [0, 0], diagPoint: [10, 10] }]
		},
		"00006": {
			imageName: "00006",
			aiStatus: "needs_review",
			aiReason: "uncertain #1 (X)",
			annotations: [{ brand: "X", tpoint: "Y", hits: 1, startPoint: [0, 0], diagPoint: [10, 10], aiReview: "uncertain" }]
		}
	};
	sandbox.allAnnotations.images = mixed;
	annoAiIngestImages(mixed);
	t("mixed JSON detected", annoAiHasAny());
	t("normalize rejects junk", annoAiNormalizeStatus("maybe") === "" && annoAiNormalizeStatus("auto_ok") === "auto_ok");
	t("of auto_ok", annoAiOf("00001").status === "auto_ok");
	t("of needs_review + reason", annoAiOf("00002").status === "needs_review" && /Mirra/.test(annoAiOf("00002").reason));
	t("of empty auto_ok kept", annoAiOf("00003").status === "auto_ok");
	t("of plain frame null", annoAiOf("00005") == null);

	t("bucket auto_ok", annoAiBucket("00001") === "ok");
	t("bucket mixed needs (relabel+missing)", annoAiBucket("00002") === "needs");
	t("bucket pure relabel is needs", annoAiBucket("00004") === "needs");
	t("bucket pure uncertain", annoAiBucket("00006") === "needs");
	t("bucket plain empty", annoAiBucket("00005") === "");

	const counts = annoAiCounts();
	t("counts partition 3-way", counts.ok === 2 && counts.needs === 3 && counts.total === 5 && counts.relabel == null);
	t("counts mutually exclusive", counts.ok + counts.needs === counts.total);

	annoAiSetFilter("needs");
	t("filter needs enabled", annoAiFilterEnabled() && annoAiGetFilter() === "needs");
	t("filter needs skips auto_ok", framePassesAiFilter("00001") === false);
	t("filter needs keeps mixed", framePassesAiFilter("00002") === true);
	t("filter needs keeps relabel-only", framePassesAiFilter("00004") === true);
	t("filter needs keeps uncertain", framePassesAiFilter("00006") === true);
	t("filter needs skips plain", framePassesAiFilter("00005") === false);

	annoAiSetFilter("relabel");
	t("legacy relabel filter maps to needs", annoAiGetFilter() === "needs");
	t("legacy relabel keeps pure relabel under needs", framePassesAiFilter("00004") === true);
	t("legacy relabel keeps mixed under needs", framePassesAiFilter("00002") === true);
	t("legacy relabel skips ok", framePassesAiFilter("00001") === false);

	annoAiSetFilter("ok");
	t("filter ok keeps auto_ok", framePassesAiFilter("00001") === true && framePassesAiFilter("00003") === true);
	t("filter ok skips needs", framePassesAiFilter("00002") === false);

	annoAiSetFilter("all");
	t("filter all visits everything", !annoAiFilterEnabled() && framePassesAiFilter("00001") === true && framePassesAiFilter("00005") === true);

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

	t("normalizeReview maps relabeled→relabel", annoAiNormalizeReview("relabeled") === "relabel");
	t("normalizeReview accepts relabel/uncertain", annoAiNormalizeReview("relabel") === "relabel" && annoAiNormalizeReview("uncertain") === "uncertain");
	t("normalizeReview accepts extended", annoAiNormalizeReview("relabel_suggested") === "relabel_suggested" && annoAiNormalizeReview("relabel_invalid") === "relabel_invalid");
	t("normalizeReview accepts added", annoAiNormalizeReview("added") === "added");
	t("normalizeReview rejects junk", annoAiNormalizeReview("maybe") === "" && annoAiNormalizeReview("OK") === "");
	t("needsAttention uncertain/relabel", boxNeedsAiAttention({ aiReview: "uncertain" }) && boxNeedsAiAttention({ annotation: { aiReview: "relabel" } }));
	t("needsAttention relabeled alias", boxNeedsAiAttention({ aiReview: "relabeled" }));
	t("needsAttention relabel_suggested", boxNeedsAiAttention({ aiReview: "relabel_suggested" }));
	t("needsAttention skips ok", !boxNeedsAiAttention({ aiReview: "ok" }) && !boxNeedsAiAttention({ aiReview: "not_checked" }));
	t("needsAttention skips added (distinct style)", !boxNeedsAiAttention({ aiReview: "added" }) && annoAiIsAddedAnn({ aiReview: "added" }));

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
	const relabelBox = mockPoly("relabel");
	applyAiReviewStyle(relabelBox);
	t("solid orange on relabel", relabelBox.borders[0].attrs.dash === 0 && relabelBox.borders[0].attrs.strokeColor === "#ff9f43");
	const okBox = mockPoly("ok");
	applyAiReviewStyle(okBox);
	t("solid default on ok", okBox.borders[0].attrs.dash === 0 && okBox.borders[0].attrs.strokeColor === "#4fe2ff");
	const lockedOk = mockPoly("ok", true);
	applyAiReviewStyle(lockedOk);
	t("locked ok keeps dash without amber", lockedOk.borders[0].attrs.dash === 2 && lockedOk.borders[0].attrs.strokeColor === "#4fe2ff");
	const addedBox = mockPoly("added");
	applyAiReviewStyle(addedBox);
	t("teal dashed on Gemini added", addedBox.borders[0].attrs.dash === 3 && addedBox.borders[0].attrs.strokeColor === "#3dcdc1");
	clearAiReviewOnEdit(flagged);
	t("clearAiReviewOnEdit drops flag", !flagged.annotation.aiReview && flagged.borders[0].attrs.dash === 0);
	clearAiReviewOnEdit(addedBox);
	t("clearAiReviewOnEdit accepts added as normal", !addedBox.annotation.aiReview && addedBox.borders[0].attrs.dash === 0);

	sandbox.imName = "00002";
	annoAiSetFilter("needs");
	paintFrameAiBadge();
	t("hint strip shown on needs_review", documentStub._hint && documentStub._hint.hidden === false);
	t("hint bar shown when reason", documentStub._bar && documentStub._bar.hidden === false);
	t("hint toggle shown", documentStub._toggle && documentStub._toggle.hidden === false);
	const hintText = documentStub._hint && documentStub._hint.querySelector(".ai-reason-text");
	t("hint text has reason", hintText && /Mirra/.test(hintText.textContent));
	t("hint pref default on", annoAiHintVisiblePref() === true);
	t("badge Έλεγχος on mixed", documentStub._badge.textContent === "Έλεγχος" && documentStub._badge.className === "ai-review");
	annoAiSetHintVisiblePref(false);
	paintFrameAiReasonHint();
	t("hint hide persisted", annoAiHintVisiblePref() === false && documentStub._hint.hidden === true);
	t("hint toggle remains for re-show", documentStub._toggle.hidden === false);
	t("bar stays when reason but hint hidden", documentStub._bar.hidden === false);
	annoAiSetHintVisiblePref(true);
	paintFrameAiReasonHint();
	t("hint show again", documentStub._hint.hidden === false);

	sandbox.imName = "00004";
	paintFrameAiBadge();
	t("badge Έλεγχος on pure relabel", documentStub._badge.textContent === "Έλεγχος" && documentStub._badge.className === "ai-review");

	sandbox.imName = "00001";
	paintFrameAiBadge();
	t("auto_ok hides hint text", documentStub._hint.hidden === true && documentStub._toggle.hidden === true);
	t("auto_ok hides reason bar in panel", documentStub._bar.hidden === true);
	t("badge AI OK", documentStub._badge.textContent === "AI OK");

	sandbox.imName = "00005";
	paintFrameAiBadge();
	t("plain frame hides badge", documentStub._badge.hidden === true);

	/* ---- Per-box undo: one of two relabels, one of two deletes ---- */
	const perBox = {
		"pb1": {
			imageName: "pb1",
			aiStatus: "needs_review",
			aiReason: "relabel #1 OldA|Y -> NewA|Y; relabel #2 Castore|Arm -> Castore|Sleeve",
			annotations: [
				{ brand: "NewA", tpoint: "Y", hits: 1, startPoint: [0, 0], diagPoint: [10, 10], aiReview: "relabel", aiOriginalLabel: "OldA|Y" },
				{ brand: "Castore", tpoint: "Sleeve", hits: 1, startPoint: [12, 12], diagPoint: [22, 22], aiReview: "relabel", aiOriginalLabel: "Castore|Arm" }
			]
		},
		"pb2": {
			imageName: "pb2",
			aiStatus: "needs_review",
			aiReason: "delete #1 (Hero|Stumps); delete #2 (Other|Board)",
			annotations: [
				{ brand: "Safe", tpoint: "LED", hits: 1, startPoint: [1, 1], diagPoint: [5, 5], aiReview: "ok" }
			],
			aiDeleted: [
				{ brand: "Hero", tpoint: "Stumps", hits: 1, startPoint: [40, 40], diagPoint: [80, 80], aiReview: "deleted", aiReason: "false positive" },
				{ brand: "Other", tpoint: "Board", hits: 1, startPoint: [50, 50], diagPoint: [70, 70], aiReview: "deleted" }
			]
		}
	};
	sandbox.imIndices = ["pb1", "pb2"];
	sandbox.allAnnotations.images = perBox;
	annoAiClear();
	annoAiIngestImages(perBox);
	sandbox.imName = "pb1";
	t("per-box find first relabel index", annoAiFindRelabelIndex("pb1", perBox.pb1.annotations[0]) === 0);
	t("per-box changeCount before", annoAiChangeCount() === 4);
	const nOneRelabel = annoAiUndoOneBoxRelabel("pb1", 0);
	t("per-box undoes only one relabel", nOneRelabel === 1);
	t("per-box restored OldA only", perBox.pb1.annotations[0].brand === "OldA" && perBox.pb1.annotations[0].tpoint === "Y" && perBox.pb1.annotations[0].aiReview === "ok" && !perBox.pb1.annotations[0].aiOriginalLabel);
	t("per-box keeps second relabel", perBox.pb1.annotations[1].brand === "Castore" && perBox.pb1.annotations[1].tpoint === "Sleeve" && perBox.pb1.annotations[1].aiOriginalLabel === "Castore|Arm");
	t("per-box rebuilds reason without first relabel", /Castore\|Arm/.test(annoAiOf("pb1").reason) && !/OldA\|Y/.test(annoAiOf("pb1").reason));
	t("per-box still needs_review after one undo", annoAiOf("pb1").status === "needs_review");
	t("per-box changeCount after one relabel undo", annoAiChangeCount() === 3);
	sandbox.imName = "pb2";
	const nOneDel = annoAiRestoreOneDeleted("pb2", 0);
	t("per-box restores only one deleted", nOneDel === 1);
	t("per-box Hero restored", perBox.pb2.annotations.some((a) => a.brand === "Hero" && a.tpoint === "Stumps" && a.aiReview === "ok"));
	t("per-box Other still deleted", (perBox.pb2.aiDeleted || []).length === 1 && perBox.pb2.aiDeleted[0].brand === "Other" && perBox.pb2.aiDeleted[0].tpoint === "Board");
	t("per-box reason keeps remaining delete", /Other\|Board/.test(annoAiOf("pb2").reason) && !/Hero\|Stumps/.test(annoAiOf("pb2").reason));
	t("per-box changeCount after one restore", annoAiChangeCount() === 2);

	/* ---- Same-label / adjacent / overlapping undo identity ---- */
	const twin = {
		"tw1": {
			imageName: "tw1",
			aiStatus: "needs_review",
			aiReason: "relabel #1 Nike|Shirt -> Adidas|Shirt; relabel #2 Nike|Shirt -> Adidas|Shirt",
			annotations: [
				{ brand: "Adidas", tpoint: "Shirt", hits: 1, startPoint: [100, 100], diagPoint: [180, 160], aiReview: "relabel", aiOriginalLabel: "Nike|Shirt" },
				{ brand: "Adidas", tpoint: "Shirt", hits: 1, startPoint: [190, 100], diagPoint: [270, 160], aiReview: "relabel", aiOriginalLabel: "Nike|Shirt" },
				{ brand: "Keep", tpoint: "LED", hits: 1, startPoint: [10, 10], diagPoint: [40, 40], aiReview: "ok" }
			],
			aiDeleted: [
				{ brand: "Hero", tpoint: "Stumps", hits: 1, startPoint: [300, 200], diagPoint: [360, 260], aiReview: "deleted" },
				{ brand: "Hero", tpoint: "Stumps", hits: 1, startPoint: [370, 200], diagPoint: [430, 260], aiReview: "deleted" }
			]
		}
	};
	sandbox.imIndices = ["tw1"];
	sandbox.allAnnotations.images = twin;
	annoAiClear();
	annoAiIngestImages(twin);
	sandbox.imName = "tw1";
	t("twin find second same-label by geom", annoAiFindRelabelIndex("tw1", twin.tw1.annotations[1]) === 1);
	t("twin find first same-label by geom", annoAiFindRelabelIndex("tw1", twin.tw1.annotations[0]) === 0);
	t("twin ambiguous without geom refuses", annoAiFindRelabelIndex("tw1", {
		aiOriginalLabel: "Nike|Shirt", brand: "Adidas", tpoint: "Shirt"
	}) === -1);
	t("twin closest when slightly moved", annoAiFindRelabelIndex("tw1", {
		aiOriginalLabel: "Nike|Shirt", brand: "Adidas", tpoint: "Shirt",
		startPoint: [192, 101], diagPoint: [271, 161]
	}) === 1);
	t("twin deleted find by geom", annoAiFindDeletedIndex("tw1", twin.tw1.aiDeleted[1]) === 1);
	t("twin deleted first by geom", annoAiFindDeletedIndex("tw1", twin.tw1.aiDeleted[0]) === 0);
	const nTwinSecond = annoAiUndoOneBoxRelabel("tw1", 1);
	t("twin undoes only second relabel", nTwinSecond === 1);
	t("twin first same-label intact", twin.tw1.annotations[0].brand === "Adidas" && twin.tw1.annotations[0].aiOriginalLabel === "Nike|Shirt");
	t("twin second restored to Nike", twin.tw1.annotations[1].brand === "Nike" && twin.tw1.annotations[1].aiReview === "ok" && !twin.tw1.annotations[1].aiOriginalLabel);
	const nTwinDel = annoAiRestoreOneDeleted("tw1", 1);
	t("twin restores only second deleted", nTwinDel === 1);
	t("twin first deleted intact", (twin.tw1.aiDeleted || []).length === 1 && twin.tw1.aiDeleted[0].startPoint[0] === 300);
	t("twin second deleted restored", twin.tw1.annotations.some((a) => a.brand === "Hero" && a.startPoint && a.startPoint[0] === 370));

	const placed = [];
	const p1 = annoAiPlaceUndoBtnPos(80, 80, 640, 360, placed);
	const p2 = annoAiPlaceUndoBtnPos(80, 80, 640, 360, placed);
	t("badge place first returns coords", typeof p1.left === "number" && typeof p1.top === "number");
	t("badge place second deconflicts", !(p2.left === p1.left && p2.top === p1.top));
	t("badge place no overlap", Math.abs(p2.left - p1.left) >= 16 || Math.abs(p2.top - p1.top) >= 16);

	/* Canvas layer: adjacent same-label + deleted get distinct indices / non-overlapping badges */
	const adj = {
		"adj1": {
			imageName: "adj1",
			width: 640,
			height: 360,
			aiStatus: "needs_review",
			aiReason: "relabel #1 A|X -> B|X; relabel #2 A|X -> B|X; delete #1 (C|Y); delete #2 (C|Y)",
			annotations: [
				{ brand: "B", tpoint: "X", hits: 1, startPoint: [80, 80], diagPoint: [160, 140], aiReview: "relabel", aiOriginalLabel: "A|X" },
				{ brand: "B", tpoint: "X", hits: 1, startPoint: [162, 80], diagPoint: [242, 140], aiReview: "relabel", aiOriginalLabel: "A|X" }
			],
			aiDeleted: [
				{ brand: "C", tpoint: "Y", hits: 1, startPoint: [80, 200], diagPoint: [140, 250], aiReview: "deleted" },
				{ brand: "C", tpoint: "Y", hits: 1, startPoint: [80, 200], diagPoint: [140, 250], aiReview: "deleted" }
			]
		}
	};
	sandbox.imIndices = ["adj1"];
	sandbox.allAnnotations.images = adj;
	annoAiClear();
	annoAiIngestImages(adj);
	sandbox.imName = "adj1";
	sandbox.imWidth = 640;
	sandbox.imHeight = 360;
	documentStub._undoLayer = null;
	function mockPolyForUndo(ann, start, diag) {
		const id = "p" + Math.random().toString(36).slice(2, 8);
		const p0 = { id: id + "a", X: () => start[0], Y: () => start[1] };
		const p2 = { id: id + "c", X: () => diag[0], Y: () => diag[1] };
		sandbox.brd.objects[p0.id] = p0;
		sandbox.brd.objects[p2.id] = p2;
		return {
			id,
			annotation: Object.assign({}, ann, { startPoint: start.slice(), diagPoint: diag.slice() }),
			borders: [mockBorder(), mockBorder(), mockBorder(), mockBorder()],
			getType: () => "polygon",
			getParents: () => [p0.id, "b", p2.id, "d"],
			_liveSuggest: false
		};
	}
	sandbox.brd = { objects: {}, objectsList: [], renderer: true };
	sandbox.getPolyStartDiag = function (poly) {
		const parents = poly.getParents();
		const a = sandbox.brd.objects[parents[0]];
		const c = sandbox.brd.objects[parents[2]];
		return { start: [a.X(), a.Y()], diag: [c.X(), c.Y()] };
	};
	sandbox.brd.objectsList = [
		mockPolyForUndo(adj.adj1.annotations[0], adj.adj1.annotations[0].startPoint, adj.adj1.annotations[0].diagPoint),
		mockPolyForUndo(adj.adj1.annotations[1], adj.adj1.annotations[1].startPoint, adj.adj1.annotations[1].diagPoint)
	];
	/* Make layer track children when innerHTML cleared / buttons appended */
	const realCreate = documentStub.createElement.bind(documentStub);
	documentStub.createElement = function (tag) {
		const el = realCreate(tag);
		Object.defineProperty(el, "innerHTML", {
			configurable: true,
			get() { return this._innerHTML || ""; },
			set(v) {
				this._innerHTML = String(v);
				if (v === "") this.children = [];
			}
		});
		const origAppend = el.appendChild.bind(el);
		el.appendChild = function (child) {
			origAppend(child);
			if (this.id === "aiBoxUndoLayer") documentStub._undoLayer = this;
			return child;
		};
		return el;
	};
	paintAiBoxUndoLayer();
	const layerKids = (documentStub._undoLayer && documentStub._undoLayer.children) || [];
	const ghosts = layerKids.filter((b) => String(b.className || "").indexOf("ai-box-ghost") >= 0);
	t("canvas layer paints deleted ghosts only (no always-on ↩)", ghosts.length === 2 && !layerKids.some((b) => String(b.className || "").indexOf("ai-box-undo-btn") >= 0));
	t("canvas layer caches 2 relabel + 2 deleted targets", aiUndoHover.targets.length === 4);
	t("canvas layer relabel indices distinct", aiUndoHover.targets.filter((t) => t.kind === "relabel").map((t) => t.index).sort().join(",") === "0,1");
	t("canvas layer deleted indices distinct", aiUndoHover.targets.filter((t) => t.kind === "deleted").map((t) => t.index).sort().join(",") === "0,1");
	const outside = annoAiPlaceUndoBtnOutside({ x: 10, y: 10, w: 40, h: 30 }, 640, 360, 16);
	t("undo button placed outside box", outside.top < 10 || outside.top >= 40);
	annoAiHoverUndoTarget("relabel", 0, false);
	const hoverBtn = (documentStub._undoLayer && documentStub._undoLayer.children || []).find((b) => String(b.className || "").indexOf("ai-box-undo-btn") >= 0);
	t("hover shows one canvas ↩", !!hoverBtn && hoverBtn.getAttribute("data-ai-undo") === "relabel" && /Shift\+Z/.test(hoverBtn.title));

	/* ---- Coord-space mismatch: stored 1920×1080, board ~868×496, same-label added ---- */
	const sxBoard = 868 / 1920, syBoard = 496 / 1080;
	const mismatch = {
		"mm1": {
			imageName: "mm1",
			width: 1920,
			height: 1080,
			aiStatus: "needs_review",
			aiReason: "added #1 (Castore|Socks); added #2 (Castore|Socks); delete #1 (Hero|Board)",
			annotations: [
				{ brand: "Castore", tpoint: "Socks", hits: 1, startPoint: [700, 300], diagPoint: [800, 380], aiReview: "added", aiSource: "gemini" },
				{ brand: "Castore", tpoint: "Socks", hits: 1, startPoint: [1500, 600], diagPoint: [1600, 680], aiReview: "added", aiSource: "gemini" }
			],
			aiDeleted: [
				{ brand: "Hero", tpoint: "Board", hits: 1, startPoint: [1200, 700], diagPoint: [1300, 800], aiReview: "deleted" }
			]
		}
	};
	sandbox.imIndices = ["mm1"];
	sandbox.allAnnotations.images = mismatch;
	annoAiClear();
	annoAiIngestImages(mismatch);
	sandbox.imName = "mm1";
	sandbox.imWidth = 868;
	sandbox.imHeight = 496;
	t("scale helpers board→stored", (() => {
		const sc = annoAiFrameDimScale("mm1", false);
		return Math.abs(sc.sx - 1920 / 868) < 1e-6 && Math.abs(sc.sy - 1080 / 496) < 1e-6;
	})());
	t("scale helpers stored→board", (() => {
		const sc = annoAiFrameDimScale("mm1", true);
		return Math.abs(sc.sx - sxBoard) < 1e-6 && Math.abs(sc.sy - syBoard) < 1e-6;
	})());
	t("scale deleted list into board space", (() => {
		const scaled = annoAiScaleDeletedList(mismatch.mm1.aiDeleted, sxBoard, syBoard);
		return scaled.length === 1
			&& Math.abs(scaled[0].startPoint[0] - 1200 * sxBoard) < 1e-6
			&& Math.abs(scaled[0].diagPoint[1] - 800 * syBoard) < 1e-6;
	})());
	t("needle to stored space converts board coords", (() => {
		const boardNeedle = {
			brand: "Castore", tpoint: "Socks",
			startPoint: [700 * sxBoard, 300 * syBoard],
			diagPoint: [800 * sxBoard, 380 * syBoard]
		};
		const stored = annoAiNeedleToStoredSpace(boardNeedle, "mm1");
		return Math.abs(stored.startPoint[0] - 700) < 0.75 && Math.abs(stored.diagPoint[0] - 800) < 0.75;
	})());
	sandbox.brd = { objects: {}, objectsList: [], renderer: true };
	sandbox.getPolyStartDiag = function (poly) {
		const parents = poly.getParents();
		const a = sandbox.brd.objects[parents[0]];
		const c = sandbox.brd.objects[parents[2]];
		return { start: [a.X(), a.Y()], diag: [c.X(), c.Y()] };
	};
	const boardAnns = mismatch.mm1.annotations.map((a, i) => ({
		...a,
		startPoint: [a.startPoint[0] * sxBoard, a.startPoint[1] * syBoard],
		diagPoint: [a.diagPoint[0] * sxBoard, a.diagPoint[1] * syBoard],
		aiStoreIndex: i
	}));
	sandbox.brd.objectsList = boardAnns.map((a) => mockPolyForUndo(a, a.startPoint, a.diagPoint));
	documentStub._undoLayer = null;
	paintAiBoxUndoLayer();
	t("mismatch: two same-label added targets (not collapsed)", aiUndoHover.targets.filter((t) => t.kind === "added").map((t) => t.index).sort().join(",") === "0,1");
	t("mismatch: deleted ghost present and on-board", (() => {
		const del = aiUndoHover.targets.filter((t) => t.kind === "deleted");
		if (del.length !== 1) return false;
		return del[0].x >= 0 && del[0].y >= 0 && del[0].x + del[0].w <= 900 && del[0].y + del[0].h <= 700;
	})());
	t("resolveStoreIndex prefers stamped index", annoAiResolveStoreIndex("mm1", boardAnns[1], "added") === 1);
	t("deleted board geom scales", (() => {
		const g = annoAiDeletedBoardGeom(mismatch.mm1.aiDeleted[0], "mm1");
		return g && Math.abs(g.startPoint[0] - 1200 * sxBoard) < 1e-6;
	})());

	/* ---- Undo AI: relabels + aiDeleted ---- */
	const undoData = {
		"u01": {
			imageName: "u01",
			aiStatus: "needs_review",
			aiReason: "relabel #1 OldA|Y -> NewA|Y; delete #1 (Hero|Stumps)",
			annotations: [
				{ brand: "NewA", tpoint: "Y", hits: 1, startPoint: [0, 0], diagPoint: [10, 10], aiReview: "relabel", aiOriginalLabel: "OldA|Y" },
				{ brand: "Keep", tpoint: "Z", hits: 1, startPoint: [20, 20], diagPoint: [30, 30], aiReview: "ok" }
			],
			aiDeleted: [
				{ brand: "Hero", tpoint: "Stumps", hits: 1, startPoint: [40, 40], diagPoint: [80, 80], aiReview: "deleted" }
			]
		},
		"u02": {
			imageName: "u02",
			aiStatus: "needs_review",
			aiReason: "relabel #1 OldA|Y -> NewA|Y; relabel #2 Castore|Arm -> Castore|Sleeve",
			annotations: [
				{ brand: "NewA", tpoint: "Y", hits: 1, startPoint: [0, 0], diagPoint: [10, 10], aiReview: "relabel", aiOriginalLabel: "OldA|Y" },
				{ brand: "Castore", tpoint: "Sleeve", hits: 1, startPoint: [12, 12], diagPoint: [22, 22], aiReview: "relabel", aiOriginalLabel: "Castore|Arm" }
			]
		},
		"u03": {
			imageName: "u03",
			aiStatus: "needs_review",
			aiReason: "delete #1 (Hero|Stumps); delete #2 (Other|Board)",
			annotations: [
				{ brand: "Safe", tpoint: "LED", hits: 1, startPoint: [1, 1], diagPoint: [5, 5], aiReview: "ok" }
			],
			aiDeleted: [
				{ x: 10, y: 10, width: 20, height: 15, label: "Hero|Stumps", aiReview: "deleted" },
				{ brand: "Other", tpoint: "Board", hits: 1, startPoint: [50, 50], diagPoint: [70, 70], aiReview: "deleted" }
			]
		},
		"u04": {
			imageName: "u04",
			aiStatus: "auto_ok",
			annotations: [{ brand: "Ok", tpoint: "X", hits: 1, startPoint: [0, 0], diagPoint: [2, 2], aiReview: "ok" }]
		}
	};
	sandbox.imIndices = ["u01", "u02", "u03", "u04"];
	sandbox.allAnnotations.images = undoData;
	annoAiClear();
	annoAiIngestImages(undoData);
	t("aiDeleted normalized from xywh", (() => {
		const d = annoAiFrameDeleted("u03");
		return d.length === 2 && Array.isArray(d[0].startPoint) && d[0].brand === "Hero" && d[0].tpoint === "Stumps";
	})());
	t("changeCount counts relabels+deletes", annoAiChangeCount() === 6);
	t("frameHasUndoable on u01", annoAiFrameHasUndoable("u01") === true);
	t("frameHasUndoable false on auto_ok", annoAiFrameHasUndoable("u04") === false);
	const collected = annoAiCollectChanges();
	t("collect relabel pairs", collected.relabels.length === 2 && collected.relabels.some((r) => r.from === "OldA|Y" && r.to === "NewA|Y" && r.count === 2));
	t("collect delete labels", collected.deletes.some((d) => d.label === "Hero|Stumps" && d.count === 2) && collected.deletes.some((d) => d.label === "Other|Board" && d.count === 1));

	sandbox.imName = "u01";
	const nFrame = annoAiUndoFrame("u01");
	t("frame undo restores relabel+delete", nFrame === 2);
	t("frame undo restored brand", undoData.u01.annotations.some((a) => a.brand === "OldA" && a.tpoint === "Y" && a.aiReview === "ok" && !a.aiOriginalLabel));
	t("frame undo cleared aiDeleted", !undoData.u01.aiDeleted || undoData.u01.aiDeleted.length === 0);
	t("frame undo rebuilt auto_ok", annoAiOf("u01").status === "auto_ok");
	t("frame undo updated counts", annoAiChangeCount() === 4);

	const nPair = annoAiUndoRelabelPair("OldA|Y", "NewA|Y");
	t("bulk undo one relabel pair", nPair === 1);
	t("other relabel pair untouched", undoData.u02.annotations.some((a) => a.brand === "Castore" && a.tpoint === "Sleeve" && a.aiOriginalLabel === "Castore|Arm"));
	t("pair undo restored OldA on u02", undoData.u02.annotations.some((a) => a.brand === "OldA" && a.tpoint === "Y" && a.aiReview === "ok"));

	const nDel = annoAiUndoDeletedLabel("Hero|Stumps");
	t("bulk restore one deleted label", nDel === 1);
	t("other deleted label untouched", (undoData.u03.aiDeleted || []).some((d) => d.brand === "Other" && d.tpoint === "Board"));
	t("Hero restored into annotations", undoData.u03.annotations.some((a) => a.brand === "Hero" && a.tpoint === "Stumps" && a.aiReview === "ok"));

	const beforeAll = annoAiChangeCount();
	t("remaining changes before undo-all", beforeAll === 2);
	const nAll = annoAiUndoAllChanges();
	t("bulk undo all remaining", nAll === 2 && annoAiChangeCount() === 0);
	t("castore restored after undo-all", undoData.u02.annotations.some((a) => a.brand === "Castore" && a.tpoint === "Arm" && a.aiReview === "ok"));
	t("other board restored after undo-all", undoData.u03.annotations.some((a) => a.brand === "Other" && a.tpoint === "Board"));
	t("no aiDeleted left", !undoData.u03.aiDeleted || undoData.u03.aiDeleted.length === 0);

	/* import/export attach keeps aiDeleted on payload images */
	const exportRound = {
		"e1": {
			imageName: "e1",
			aiStatus: "needs_review",
			aiReason: "delete #1 (A|B)",
			annotations: [{ brand: "X", tpoint: "Y", hits: 1, startPoint: [0, 0], diagPoint: [1, 1], aiReview: "ok" }],
			aiDeleted: [{ brand: "A", tpoint: "B", hits: 1, startPoint: [2, 2], diagPoint: [4, 4], aiReview: "deleted" }]
		}
	};
	annoAiClear();
	sandbox.allAnnotations.images = exportRound;
	sandbox.imIndices = ["e1"];
	annoAiIngestImages(exportRound);
	annoAiAttachAll(exportRound);
	t("export attach keeps aiDeleted", Array.isArray(exportRound.e1.aiDeleted) && exportRound.e1.aiDeleted.length === 1 && exportRound.e1.aiStatus === "needs_review");
	const xy = annoAiNormalizeDeleted({ x: 5, y: 6, width: 7, height: 8, label: "Brand|Loc" });
	t("normalizeDeleted xywh", xy && xy.startPoint[0] === 5 && xy.diagPoint[0] === 12 && xy.brand === "Brand" && xy.tpoint === "Loc");

	/* ---- Gemini added undo ---- */
	const addedDoc = {
		"ad1": {
			imageName: "ad1",
			aiStatus: "needs_review",
			aiReason: "added",
			annotations: [
				{ brand: "Nike", tpoint: "Shirt", hits: 1, startPoint: [0, 0], diagPoint: [10, 10], aiReview: "ok" },
				{ brand: "ANZ", tpoint: "LED", hits: 1, startPoint: [20, 20], diagPoint: [40, 40], aiReview: "added", aiSource: "gemini", aiReason: "where-a", confidence: null },
				{ brand: "ANZ", tpoint: "Rope", hits: 1, startPoint: [50, 50], diagPoint: [70, 70], aiReview: "added", aiSource: "gemini", aiReason: "where-b", confidence: null }
			]
		}
	};
	sandbox.imIndices = ["ad1"];
	sandbox.allAnnotations.images = addedDoc;
	annoAiClear();
	annoAiIngestImages(addedDoc);
	t("added: changeCount=2", annoAiChangeCount() === 2);
	t("added: collectChanges has addeds", annoAiCollectChanges().addeds.length === 2 && annoAiCollectChanges().total === 2);
	t("added: size longest side", annoAiBoxSizePx(addedDoc.ad1.annotations[1]) === 20);
	t("added: collect min/max size", (() => {
		const c = annoAiCollectChanges();
		const led = c.addeds.find((a) => a.label === "ANZ|LED");
		return led && led.minSize === 20 && led.maxSize === 20 && led.samples.length >= 1;
	})());
	const addedIdx = annoAiFindAddedIndex("ad1", { brand: "ANZ", tpoint: "Rope", startPoint: [50, 50], diagPoint: [70, 70] });
	t("added: find by geometry", addedIdx === 2);
	t("added: remove only clicked", annoAiRemoveOneAdded("ad1", addedIdx) === 1
		&& sandbox.allAnnotations.images.ad1.annotations.filter((a) => a.aiReview === "added").length === 1
		&& sandbox.allAnnotations.images.ad1.annotations.some((a) => a.tpoint === "LED"));
	t("added: bulk remove remaining", annoAiUndoAllChanges() >= 1
		&& !sandbox.allAnnotations.images.ad1.annotations.some((a) => a.aiReview === "added")
		&& sandbox.allAnnotations.images.ad1.annotations.some((a) => a.brand === "Nike"));
	t("added: session bulk undo available", annoAiHasLastBulkRemoval() === true);
	t("added: undo last bulk restores", annoAiUndoLastBulkRemoval() >= 1
		&& sandbox.allAnnotations.images.ad1.annotations.some((a) => a.aiReview === "added" && a.tpoint === "LED"));

	/* ---- missing: cleanup after removing added boxes ---- */
	const missLabel = "Mirra Andreeva  - Nike|Visor";
	t("missingLabel keeps double spaces", annoAiMissingLabel("missing: Mirra Andreeva  - Nike|Visor") === missLabel);
	t("reasonKind added", annoAiReasonKind("added #1 (X|Y)") === "added");
	const missDoc = {
		"m1": {
			imageName: "m1",
			aiStatus: "needs_review",
			aiReason: "missing: Mirra Andreeva  - Nike|Visor; missing: Castore|Socks; missing: Bank of Ireland|Player Shirt - Front",
			annotations: [
				{
					brand: "Mirra Andreeva  - Nike", tpoint: "Visor", hits: 1,
					startPoint: [10, 10], diagPoint: [30, 40],
					aiReview: "added", aiSource: "gemini", aiReason: "visor", confidence: null
				},
				{
					brand: "Castore", tpoint: "Socks", hits: 1,
					startPoint: [100, 100], diagPoint: [180, 150],
					aiReview: "added", aiSource: "gemini", aiReason: "socks", confidence: null
				}
			]
		}
	};
	sandbox.imIndices = ["m1"];
	sandbox.allAnnotations.images = missDoc;
	annoAiClear();
	annoAiIngestImages(missDoc);
	t("missing: count pending=2", annoAiCountAddedPending(null) === 2);
	t("missing: size filter count", annoAiCountAddedPending(null, 50) === 1); /* Visor longest=30 */
	t("missing: bulk remove Castore only", annoAiUndoAddedLabel("Castore|Socks") === 1);
	t("missing: Castore reason dropped, Visor+Bank kept", (() => {
		const r = String(missDoc.m1.aiReason || "");
		return !/missing:\s*Castore\|Socks/.test(r)
			&& /missing:\s*Mirra Andreeva {2}- Nike\|Visor/.test(r)
			&& /missing:\s*Bank of Ireland\|Player Shirt - Front/.test(r)
			&& missDoc.m1.aiStatus === "needs_review";
	})());
	t("missing: remove remaining Visor keeps orphan Bank missing", (() => {
		annoAiUndoAddedLabel("Mirra Andreeva  - Nike|Visor");
		const r = String(missDoc.m1.aiReason || "");
		return missDoc.m1.aiStatus === "needs_review"
			&& /missing:\s*Bank of Ireland\|Player Shirt - Front/.test(r)
			&& !/missing:\s*Mirra/.test(r)
			&& !/missing:\s*Castore/.test(r)
			&& !missDoc.m1.annotations.some((a) => a.aiReview === "added");
	})());
	/* Rebuild without claiming Bank was removed — orphan missing stays. */
	annoAiRebuildFrameMeta("m1", { removedAddedLabels: { "Castore|Socks": 1 } });
	t("missing: orphan never-had-box still kept", /missing:\s*Bank of Ireland\|Player Shirt - Front/.test(String(missDoc.m1.aiReason || "")));
	/* Clear all reasons → auto_ok */
	missDoc.m1.aiReason = "";
	annoAiRemember("m1", "needs_review", "");
	annoAiRebuildFrameMeta("m1");
	t("missing: empty reasons → auto_ok", missDoc.m1.aiStatus === "auto_ok");

	/* ---- accepted frames skipped by bulk ---- */
	const accDoc = {
		"a1": {
			imageName: "a1",
			aiStatus: "needs_review",
			aiReason: "added",
			annotations: [
				{ brand: "ANZ", tpoint: "LED", hits: 1, startPoint: [0, 0], diagPoint: [40, 40], aiReview: "added", aiSource: "gemini", confidence: null }
			]
		},
		"a2": {
			imageName: "a2",
			aiStatus: "needs_review",
			aiReason: "added",
			aiUserAccepted: true,
			annotations: [
				{ brand: "ANZ", tpoint: "LED", hits: 1, startPoint: [0, 0], diagPoint: [40, 40], aiReview: "added", aiSource: "gemini", confidence: null }
			]
		}
	};
	sandbox.imIndices = ["a1", "a2"];
	sandbox.allAnnotations.images = accDoc;
	annoAiClear();
	annoAiIngestImages(accDoc);
	t("accepted: marker detected", annoAiIsFrameAccepted("a2") === true && annoAiIsFrameAccepted("a1") === false);
	t("accepted: collect skips accepted frame", annoAiCollectChanges().addedPending === 1 && annoAiCollectChanges().acceptedSkipped === 1);
	t("accepted: changeCount skips accepted", annoAiChangeCount() === 1);
	t("accepted: bulk remove leaves accepted", annoAiUndoAddedLabel("ANZ|LED") === 1
		&& !accDoc.a1.annotations.some((a) => a.aiReview === "added")
		&& accDoc.a2.annotations.some((a) => a.aiReview === "added"));
	t("accepted: markFrameAccepted works", (() => {
		annoAiMarkFrameAccepted("a1");
		return annoAiIsFrameAccepted("a1") === true && accDoc.a1.aiUserAccepted === true;
	})());

	/* ---- includeAccepted: also touch aiUserAccepted frames ---- */
	const incDoc = {
		"b1": {
			imageName: "b1",
			aiStatus: "needs_review",
			aiReason: "added",
			annotations: [
				{ brand: "Alpha", tpoint: "A", hits: 1, startPoint: [0, 0], diagPoint: [20, 20], aiReview: "added", aiSource: "gemini", confidence: null },
				{ brand: "Beta", tpoint: "B", hits: 1, startPoint: [0, 0], diagPoint: [80, 80], aiReview: "added", aiSource: "gemini", confidence: null }
			]
		},
		"b2": {
			imageName: "b2",
			aiStatus: "needs_review",
			aiReason: "added",
			aiUserAccepted: true,
			annotations: [
				{ brand: "Alpha", tpoint: "A", hits: 1, startPoint: [0, 0], diagPoint: [18, 18], aiReview: "added", aiSource: "gemini", confidence: null },
				{ brand: "Beta", tpoint: "B", hits: 1, startPoint: [0, 0], diagPoint: [90, 90], aiReview: "added", aiSource: "gemini", confidence: null },
				/* manually edited: no aiReview → must stay */
				{ brand: "Gamma", tpoint: "G", hits: 1, startPoint: [5, 5], diagPoint: [25, 25] }
			]
		}
	};
	sandbox.imIndices = ["b1", "b2"];
	sandbox.allAnnotations.images = incDoc;
	annoAiClear();
	annoAiIngestImages(incDoc);
	t("includeAccepted: default count skips accepted", annoAiCountAddedPending(null) === 2);
	t("includeAccepted: count with flag includes accepted", annoAiCountAddedPending(null, null, { includeAccepted: true }) === 4);
	t("includeAccepted: size filter with flag", annoAiCountAddedPending(null, 50, { includeAccepted: true }) === 2); /* Alpha boxes only */
	t("includeAccepted: collect with flag", (() => {
		const c = annoAiCollectChanges({ includeAccepted: true });
		return c.addedPending === 4 && c.acceptedSkipped === 0 && c.addeds.length === 2;
	})());
	t("includeAccepted: labelAllowList scopes count", annoAiCountAddedPending(null, null, {
		includeAccepted: true, labelAllowList: ["Alpha|A"]
	}) === 2);
	t("includeAccepted: bulk label removes accepted too", (() => {
		const n = annoAiUndoAddedLabel("Alpha|A", { includeAccepted: true });
		return n === 2
			&& !incDoc.b1.annotations.some((a) => a.brand === "Alpha" && a.aiReview === "added")
			&& !incDoc.b2.annotations.some((a) => a.brand === "Alpha" && a.aiReview === "added")
			&& incDoc.b2.annotations.some((a) => a.brand === "Gamma" && !a.aiReview);
	})());
	t("includeAccepted: undo last bulk restores accepted too", (() => {
		const n = annoAiUndoLastBulkRemoval();
		return n === 2
			&& incDoc.b1.annotations.some((a) => a.brand === "Alpha" && a.aiReview === "added")
			&& incDoc.b2.annotations.some((a) => a.brand === "Alpha" && a.aiReview === "added")
			&& incDoc.b2.annotations.some((a) => a.brand === "Gamma");
	})());
	t("includeAccepted: all-added with allowList + size", (() => {
		const n = annoAiUndoAllAdded({
			includeAccepted: true,
			maxSize: 50,
			labelAllowList: ["Alpha|A"]
		});
		return n === 2
			&& !incDoc.b1.annotations.some((a) => a.brand === "Alpha" && a.aiReview === "added")
			&& !incDoc.b2.annotations.some((a) => a.brand === "Alpha" && a.aiReview === "added")
			&& incDoc.b1.annotations.some((a) => a.brand === "Beta" && a.aiReview === "added")
			&& incDoc.b2.annotations.some((a) => a.brand === "Beta" && a.aiReview === "added")
			&& incDoc.b2.annotations.some((a) => a.brand === "Gamma");
	})());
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

	const sandbox = {
		console, Object, String, Math, Array,
		document: { getElementById: () => null },
		window: {},
		imIndices: ["00001", "00002", "00003", "00004", "00005", "00006"],
		allAnnotations: { images: {} },
		brd: { renderer: true },
		Noty: function () { return { show() {} }; }
	};
	vm.createContext(sandbox);
	vm.runInContext(
		stemChunk + "\n" + aiFns + "\n" +
		`function activeNavCombos(){return null;}
		 function imageHasAnyCombo(){return true;}
		 function imageHasCombo(){return true;}
		 function navCombo(){return null;}
		 function activeNavCombosMany(){return null;}
		` + navChunk,
		sandbox
	);

	sandbox.allAnnotations.images = {
		"00001": { aiStatus: "auto_ok", annotations: [{ aiReview: "ok" }] },
		"00002": { aiStatus: "needs_review", aiReason: "missing: X", annotations: [{ aiReview: "ok" }] },
		"00003": { aiStatus: "auto_ok", annotations: [] },
		"00004": { aiStatus: "needs_review", aiReason: "relabel #1 A -> B", annotations: [{ aiReview: "relabel" }] },
		"00005": { aiStatus: "auto_ok", annotations: [] },
		"00006": { aiStatus: "needs_review", aiReason: "uncertain #1 (Y)", annotations: [{ aiReview: "uncertain" }] }
	};
	sandbox.annoAiClear();
	sandbox.annoAiIngestImages(sandbox.allAnnotations.images);

	sandbox.annoAiSetFilter("needs");
	t("first needs is 00002", sandbox.firstComboIndex() === 1);
	t("last needs is 00006", sandbox.lastComboIndex() === 5);
	t("seek next needs 0 -> 1", sandbox.seekCombo(0, 1) === 1);
	t("seek next needs includes relabel 1 -> 3", sandbox.seekCombo(1, 1) === 3);
	t("seek next needs after relabel 3 -> 5", sandbox.seekCombo(3, 1) === 5);

	sandbox.annoAiSetFilter("relabel");
	t("legacy relabel seek maps to needs first", sandbox.firstComboIndex() === 1);
	t("legacy relabel seek visits pure relabel", sandbox.seekCombo(1, 1) === 3);

	sandbox.annoAiSetFilter("ok");
	t("first ok is 00001", sandbox.firstComboIndex() === 0);
	t("seek next ok 0 -> 2", sandbox.seekCombo(0, 1) === 2);

	sandbox.annoAiSetFilter("all");
	t("filter all first is 0", sandbox.firstComboIndex() === 0);
	t("filter all seek next from 0 -> 1", sandbox.seekCombo(0, 1) === 1);
}

/* ---- triage-only review: Greek reasons, no undo, preserve status ---- */
{
	const stemChunk = extract(src, /function imageStem\(/, /\nfunction countGrouped\(/);
	const aiChunk = extract(src, /function annoAiNormalizeStatus\(/, /\nfunction uniqueArr\(/);
	const aiFns = aiChunk.replace(/\nwindow\.AnnoAi = \{[\s\S]*$/, "\n");
	const sandbox = {
		console, Object, String, Math, Array, JSON,
		document: { getElementById: () => null },
		window: {},
		imIndices: ["t1", "t2"],
		allAnnotations: { images: {} },
		brd: null,
		Noty: function () { return { show() {} }; }
	};
	vm.createContext(sandbox);
	vm.runInContext(stemChunk + "\n" + aiFns, sandbox);

	const reason = "missing: Castore|Socks; delete #1 (A|B); relabel #2 A|B -> C|D";
	const greek = sandbox.annoAiFormatTriageReasonHint(reason);
	t("triage reason: missing Greek", /Ίσως λείπει:\s*Castore\|Socks/.test(greek));
	t("triage reason: delete Greek", /Πιθανώς λάθος κουτί:\s*#1 \(A\|B\)/.test(greek));
	t("triage reason: relabel Greek", /Πιθανώς λάθος ετικέτα:\s*#2 A\|B → C\|D/.test(greek));
	t("triage detect from aiPipeline",
		sandbox.annoAiDetectTriageOnly({ aiPipeline: { triageOnly: true } }) === true
		&& sandbox.annoAiDetectTriageOnly({ images: {} }) === false);

	sandbox.allAnnotations.images = {
		"t1": {
			imageName: "t1",
			aiStatus: "needs_review",
			aiReason: reason,
			annotations: [
				{ brand: "Yolo", tpoint: "Box", hits: 1, startPoint: [0, 0], diagPoint: [10, 10], aiReview: "ok" }
			]
		},
		"t2": {
			imageName: "t2",
			aiStatus: "auto_ok",
			annotations: [
				{ brand: "Yolo", tpoint: "Ok", hits: 1, startPoint: [0, 0], diagPoint: [8, 8], aiReview: "ok" }
			]
		}
	};
	sandbox.annoAiClear();
	sandbox.annoAiSetTriageOnly(true);
	sandbox.annoAiIngestImages(sandbox.allAnnotations.images);
	t("triage mode on", sandbox.annoAiIsTriageOnly() === true);
	t("triage keeps Όλα/Προς έλεγχο/AI OK filters",
		sandbox.annoAiCounts().needs === 1 && sandbox.annoAiCounts().ok === 1);
	t("triage YOLO-only frames have no undoable boxes",
		!sandbox.annoAiFrameHasUndoable("t1") && sandbox.annoAiChangeCount() === 0);
	const before = String(sandbox.allAnnotations.images.t1.aiReason || "");
	sandbox.annoAiRebuildFrameMeta("t1");
	t("triage rebuild preserves reason (no auto_ok flip)",
		sandbox.allAnnotations.images.t1.aiStatus === "needs_review"
		&& sandbox.allAnnotations.images.t1.aiReason === before
		&& sandbox.annoAiOf("t1").status === "needs_review"
		&& sandbox.annoAiOf("t1").reason === before);

	/* Without triage flag, advisory delete/relabel text alone would flip to auto_ok
	   when there are no matching annotation changes — that must stay for normal mode. */
	sandbox.annoAiClear();
	t("clear resets triage flag", sandbox.annoAiIsTriageOnly() === false);
	sandbox.allAnnotations.images = {
		"n1": {
			imageName: "n1",
			aiStatus: "needs_review",
			aiReason: "missing: Alpha|A; delete #1 (Gone|X); relabel #1 Old|Loc -> Keep|Loc",
			annotations: [
				{ brand: "Keep", tpoint: "Loc", hits: 1, startPoint: [1, 1], diagPoint: [5, 5], aiReview: "relabel", aiOriginalLabel: "Old|Loc" }
			]
		}
	};
	sandbox.imIndices = ["n1"];
	sandbox.annoAiIngestImages(sandbox.allAnnotations.images);
	t("normal still has undoable change",
		sandbox.annoAiChangeCount() >= 1 && sandbox.annoAiFrameHasUndoable("n1"));
	t("AnnoAiApplyReviewDoc sets triageOnly from pipeline",
		/annoAiDetectTriageOnly|aiPipeline\.triageOnly/.test(src)
		&& /annoAiSetTriageOnly\(triage\)/.test(src));
}

console.log("\n" + ok + " assertions passed");
