/* Shared pod /ai-batch/* client (anno-server >= 0.7.26).
 * Used by the annotator Online AI Batch panel and the Admin AI Batch tab.
 * Supports anno-server >= 0.7.29 presets_txt + excluded_labels on job create.
 * Supports anno-server >= 0.7.33 triage_only + precheck (feature-gated via status.features).
 */
(function (global) {
	"use strict";

	var DEFAULT_MAX_FILES = 200;
	var BRIEF_SAMPLE_MAX = 200;
	var BRIEF_SAMPLE_PER_LABEL = 5;
	var IMAGE_RE = /\.(jpe?g|png|webp|bmp|gif)$/i;
	var RANGE_SUFFIX_RE = /_\d+-\d+$/;
	var FEATURE_TRIAGE_ONLY = "triage_only";
	var FEATURE_PRECHECK = "precheck";
	var LS_TRIAGE_ONLY = "annotool.aiBatch.triageOnly";
	var LS_PRECHECK = "annotool.aiBatch.precheck";
	var LS_PRECHECK_MIN_OK = "annotool.aiBatch.precheckMinOk";
	var DEFAULT_PRECHECK_MIN_OK = 0.4;

	/**
	 * Case-insensitive natural (alphanum) compare — same algorithm as
	 * js/libs/alphanum.min.js `alphanumCase`, which webannotool uses for
	 * imIndices / project folder frame order (#1, #2, … #10, #100).
	 */
	function alphanumCaseCompare(a, b) {
		function chunks(s) {
			var out = [], i = 0, k = -1, inNum = 0, ch, code, isNum;
			s = String(s == null ? "" : s).toLowerCase();
			while ((code = (ch = s.charAt(i++)).charCodeAt(0))) {
				isNum = code === 46 || (code >= 48 && code <= 57) ? 1 : 0;
				if (isNum !== inNum) {
					out[++k] = "";
					inNum = isNum;
				}
				out[k] += ch;
			}
			return out;
		}
		var aa = chunks(a), bb = chunks(b), x, na, nb;
		for (x = 0; aa[x] && bb[x]; x++) {
			if (aa[x] !== bb[x]) {
				na = Number(aa[x]);
				nb = Number(bb[x]);
				if (na == aa[x] && nb == bb[x]) return na - nb;
				return aa[x] > bb[x] ? 1 : -1;
			}
		}
		return aa.length - bb.length;
	}

	function fileSortKey(f) {
		if (!f) return "";
		var rel = f.webkitRelativePath || f.relativePath || "";
		if (rel) {
			var parts = String(rel).replace(/\\/g, "/").split("/");
			return parts[parts.length - 1] || f.name || "";
		}
		return f.name || "";
	}

	function sortImageFiles(files) {
		var list = Array.prototype.slice.call(files || []);
		list.sort(function (a, b) {
			return alphanumCaseCompare(fileSortKey(a), fileSortKey(b));
		});
		return list;
	}

	function parseOptionalInt(raw) {
		if (raw == null) return null;
		var s = String(raw).trim();
		if (!s) return null;
		if (!/^\d+$/.test(s)) return NaN;
		return parseInt(s, 10);
	}

	function formatElCount(n) {
		n = Number(n) || 0;
		try { return n.toLocaleString("el-GR"); } catch (e) { return String(n); }
	}

	/**
	 * Parse 1-based inclusive frame range against a sorted list of length N.
	 * Empty from → 1, empty to → N. Returns:
	 *   { ok, active, narrowed, from, to, count, error, hint }
	 * `narrowed` is true only when the effective range is a proper subset of 1..N
	 * (used for live count wording + cluster `_from-to` suffix).
	 */
	function parseFrameRange(fromRaw, toRaw, total) {
		var N = Math.max(0, Number(total) || 0);
		var fromVal = parseOptionalInt(fromRaw);
		var toVal = parseOptionalInt(toRaw);
		var active = fromVal != null || toVal != null;
		var from = 1;
		var to = N;
		var err = null;

		if (N < 1) {
			return {
				ok: false,
				active: !!active,
				narrowed: false,
				from: 0,
				to: 0,
				count: 0,
				error: "Επίλεξε φάκελο με εικόνες.",
				hint: ""
			};
		}
		if (fromVal != null && (!isFinite(fromVal) || fromVal !== Math.floor(fromVal))) {
			err = "Το «Από καρέ» πρέπει να είναι ακέραιος ≥ 1.";
		} else if (toVal != null && (!isFinite(toVal) || toVal !== Math.floor(toVal))) {
			err = "Το «Έως καρέ» πρέπει να είναι ακέραιος ≥ 1.";
		} else {
			if (fromVal != null) from = fromVal;
			if (toVal != null) to = toVal;
			if (fromVal != null && from < 1) err = "Το «Από καρέ» πρέπει να είναι ≥ 1.";
			else if (toVal != null && to < 1) err = "Το «Έως καρέ» πρέπει να είναι ≥ 1.";
			else if (from > N) err = "Το «Από καρέ» (" + from + ") υπερβαίνει τα " + formatElCount(N) + " καρέ.";
			else if (to > N) err = "Το «Έως καρέ» (" + to + ") υπερβαίνει τα " + formatElCount(N) + " καρέ.";
			else if (from > to) err = "Άκυρο εύρος: Από (" + from + ") > Έως (" + to + ").";
		}

		if (err) {
			return {
				ok: false,
				active: true,
				narrowed: false,
				from: from,
				to: to,
				count: 0,
				error: err,
				hint: ""
			};
		}

		var count = to - from + 1;
		var narrowed = from > 1 || to < N;
		var hint;
		if (!narrowed) {
			hint = formatElCount(N) + " καρέ";
		} else {
			hint = formatElCount(count) + " από " + formatElCount(N) + " καρέ (" + from + "–" + to + ")";
		}
		return {
			ok: true,
			active: !!active,
			narrowed: !!narrowed,
			from: from,
			to: to,
			count: count,
			error: null,
			hint: hint
		};
	}

	/** 1-based inclusive slice of an already-sorted files array. */
	function sliceFrames(files, from1, to1) {
		var list = Array.prototype.slice.call(files || []);
		var N = list.length;
		var from = Math.max(1, Number(from1) || 1);
		var to = Math.min(N, Number(to1) || N);
		if (from > to || N < 1) return [];
		return list.slice(from - 1, to);
	}

	function rangeClusterSuffix(from1, to1) {
		return "_" + Number(from1) + "-" + Number(to1);
	}

	/** Strip a trailing _from-to suffix previously auto-appended. */
	function stripRangeClusterSuffix(name) {
		return String(name == null ? "" : name).replace(RANGE_SUFFIX_RE, "");
	}

	function suggestClusterName(baseName, range) {
		var base = String(baseName || "").trim();
		if (!base) return "";
		/* Only append _from-to when the user narrowed away from full 1..N. */
		if (range && range.ok && range.narrowed) {
			return base + rangeClusterSuffix(range.from, range.to);
		}
		return base;
	}

	/**
	 * Check sliced count against pod max_frames (if present).
	 * Returns Greek error or null when ok.
	 */
	function maxFramesError(count, maxFrames) {
		var max = Number(maxFrames);
		if (!isFinite(max) || max <= 0) return null;
		count = Number(count) || 0;
		if (count > max) {
			return "Το επιλεγμένο εύρος έχει " + formatElCount(count) +
				" καρέ, αλλά το όριο του pod είναι " + formatElCount(max) + " (max_frames).";
		}
		return null;
	}

	/**
	 * Parse Annotool project taxonomy .txt:
	 *   -- comment lines ignored
	 *   #Brand section headers
	 *   one touchpoint per line underneath
	 * Returns { brands: [{name, touchpoints: string[]}], brandCount, labelCount, pairs: string[] }
	 * where pairs are "Brand|Touchpoint".
	 */
	function parsePresetsTxt(text) {
		var brands = [];
		var pairs = [];
		var cur = null;
		var lines = String(text == null ? "" : text).split(/\r?\n/);
		var i, line, name, tp;
		for (i = 0; i < lines.length; i++) {
			line = String(lines[i] || "").trim();
			if (!line) continue;
			if (line.indexOf("--") === 0) continue;
			if (line.charAt(0) === "#") {
				name = line.slice(1).trim();
				if (!name) continue;
				cur = { name: name, touchpoints: [] };
				brands.push(cur);
				continue;
			}
			if (!cur) continue;
			tp = line;
			cur.touchpoints.push(tp);
			pairs.push(cur.name + "|" + tp);
		}
		return {
			brands: brands,
			brandCount: brands.length,
			labelCount: pairs.length,
			pairs: pairs
		};
	}

	function summarizePresets(parsed) {
		if (!parsed) return "";
		var b = Number(parsed.brandCount) || 0;
		var n = Number(parsed.labelCount) || 0;
		return b + " brands · " + n + " labels";
	}

	/** Normalize exclusion tokens: trim, drop empties, de-dupe. */
	function normalizeExcludedLabels(list) {
		var out = [], seen = {}, i, s;
		if (!list || !list.length) return out;
		for (i = 0; i < list.length; i++) {
			s = String(list[i] == null ? "" : list[i]).trim();
			if (!s || seen[s]) continue;
			seen[s] = 1;
			out.push(s);
		}
		return out;
	}

	function statusFeatures(status) {
		var feats = status && status.features;
		if (!Array.isArray(feats)) return [];
		return feats.map(function (f) { return String(f || "").trim(); }).filter(Boolean);
	}

	function hasFeature(status, name) {
		var want = String(name || "").trim();
		var feats, i;
		if (!want) return false;
		feats = statusFeatures(status);
		for (i = 0; i < feats.length; i++) {
			if (feats[i] === want) return true;
		}
		return false;
	}

	/** Inclusive float clamp to [0, 1] (general). */
	function clamp01(n, fallback) {
		n = Number(n);
		if (!isFinite(n)) return fallback;
		if (n < 0) return 0;
		if (n > 1) return 1;
		return n;
	}

	/**
	 * Server requires 0 < precheck_min_ok < 1 (422 for 0 or 1).
	 * Clamp to [0.01, 0.99] corresponding to UI 1–99%.
	 */
	function clampPrecheckMinOk(n, fallback) {
		n = Number(n);
		if (!isFinite(n)) return fallback != null ? clampPrecheckMinOk(fallback, DEFAULT_PRECHECK_MIN_OK) : DEFAULT_PRECHECK_MIN_OK;
		if (n <= 0) return 0.01;
		if (n >= 1) return 0.99;
		return n;
	}

	function clampPrecheckPercent(pct, fallback) {
		pct = Number(pct);
		if (!isFinite(pct)) pct = Number(fallback);
		if (!isFinite(pct)) pct = Math.round(DEFAULT_PRECHECK_MIN_OK * 100);
		if (pct < 1) return 1;
		if (pct > 99) return 99;
		return Math.round(pct);
	}

	function readLsBool(key, fallback) {
		try {
			var raw = localStorage.getItem(key);
			if (raw == null) return !!fallback;
			return raw === "1" || raw === "true";
		} catch (e) {
			return !!fallback;
		}
	}

	function writeLsBool(key, on) {
		try { localStorage.setItem(key, on ? "1" : "0"); } catch (e) {}
	}

	function readLsPrecheckMinOk(key, fallback) {
		try {
			var raw = localStorage.getItem(key);
			if (raw == null || raw === "") return clampPrecheckMinOk(fallback, DEFAULT_PRECHECK_MIN_OK);
			return clampPrecheckMinOk(raw, DEFAULT_PRECHECK_MIN_OK);
		} catch (e) {
			return clampPrecheckMinOk(fallback, DEFAULT_PRECHECK_MIN_OK);
		}
	}

	function writeLsPrecheckMinOk(key, value) {
		try { localStorage.setItem(key, String(clampPrecheckMinOk(value, DEFAULT_PRECHECK_MIN_OK))); } catch (e) {}
	}

	function loadOptionPrefs() {
		return {
			triageOnly: readLsBool(LS_TRIAGE_ONLY, false),
			precheck: readLsBool(LS_PRECHECK, false),
			precheckMinOk: readLsPrecheckMinOk(LS_PRECHECK_MIN_OK, DEFAULT_PRECHECK_MIN_OK)
		};
	}

	function saveOptionPrefs(prefs) {
		prefs = prefs || {};
		if (prefs.triageOnly != null) writeLsBool(LS_TRIAGE_ONLY, !!prefs.triageOnly);
		if (prefs.precheck != null) writeLsBool(LS_PRECHECK, !!prefs.precheck);
		if (prefs.precheckMinOk != null) writeLsPrecheckMinOk(LS_PRECHECK_MIN_OK, prefs.precheckMinOk);
	}

	/** Percent input (1–99) ↔ float (0.01–0.99) for precheck_min_ok. */
	function percentToMinOk(pct) {
		return clampPrecheckPercent(pct, 40) / 100;
	}

	function minOkToPercent(minOk) {
		return clampPrecheckPercent(clampPrecheckMinOk(minOk, DEFAULT_PRECHECK_MIN_OK) * 100, 40);
	}

	function finiteOrNull(v) {
		if (v == null || v === "") return null;
		var n = Number(v);
		return isFinite(n) ? n : null;
	}

	/**
	 * Compact Greek summary of a job.precheck object, e.g. «AI OK ~22% σε 93 καρέ».
	 * Returns "" until the sample is scored (rate null) or nothing has been sampled.
	 * Do not use Number(null) — that is 0 and would show «AI OK ~0%».
	 */
	function formatPrecheckEstimate(precheck) {
		var pc = precheck;
		var rate, pct, sampled;
		if (!pc || typeof pc !== "object") return "";
		/* rate / ci_low / ci_high / decision are null until the sample is scored.
		   Number(null) === 0 would wrongly show «AI OK ~0%». */
		rate = finiteOrNull(pc.rate);
		sampled = finiteOrNull(pc.sampled);
		if (rate == null) return "";
		if (sampled == null || sampled <= 0) return "";
		pct = Math.round(rate * 100);
		return "AI OK ~" + pct + "% σε " + formatElCount(sampled) + " καρέ";
	}

	function stageLabelGreek(stageOrStatus) {
		var s = String(stageOrStatus || "").toLowerCase();
		if (s === "precheck") return "Προέλεγχος…";
		if (s === "precheck_failed") return "Προέλεγχος — σταμάτησε";
		return "";
	}

	function precheckFailedMessage(job) {
		var est = formatPrecheckEstimate(job && job.precheck);
		var base = "Ο προέλεγχος δείχνει ότι δεν αξίζει να τρέξει πλήρως.";
		if (est) return base + " " + est + ".";
		return base;
	}

	/**
	 * Normalize GET /ai-batch/briefs into { [family]: meta }.
	 * Accepts { briefs: [...] }, { briefs: { Fam: meta } }, bare array, or family-keyed object.
	 */
	function normalizeBriefsIndex(payload) {
		var map = {};
		var list = [];
		var k, v;
		if (!payload) return map;
		if (Array.isArray(payload)) {
			list = payload;
		} else if (Array.isArray(payload.briefs)) {
			list = payload.briefs;
		} else if (payload.briefs && typeof payload.briefs === "object") {
			for (k in payload.briefs) {
				if (!Object.prototype.hasOwnProperty.call(payload.briefs, k)) continue;
				v = payload.briefs[k];
				if (v && typeof v === "object") list.push(Object.assign({ family: v.family || k }, v));
				else list.push({ family: k, exists: !!v });
			}
		} else if (typeof payload === "object") {
			for (k in payload) {
				if (!Object.prototype.hasOwnProperty.call(payload, k) || k === "ok") continue;
				v = payload[k];
				if (v && typeof v === "object" && (v.family || v.exists != null || v.chars != null || v.lines != null || v.content != null)) {
					list.push(Object.assign({ family: v.family || k }, v));
				}
			}
		}
		list.forEach(function (b) {
			var fam = b && (b.family || b.name);
			if (!fam) return;
			map[String(fam)] = b;
		});
		return map;
	}

	/** Run-form hint from GET /ai-batch/brief for a family. */
	function formatRunBriefHint(briefPayload) {
		var exists, lines, n;
		if (!briefPayload) return { text: "—", kind: "idle" };
		exists = briefPayload.exists === true
			|| (briefPayload.exists == null && briefPayload.content != null && String(briefPayload.content).length > 0);
		if (exists) {
			lines = briefPayload.lines;
			if (lines == null && briefPayload.content != null) {
				lines = String(briefPayload.content).split(/\n/).length;
			}
			n = lines != null ? Number(lines) : NaN;
			if (isFinite(n)) {
				return { text: "Θα εφαρμοστεί Auto-Brief (" + n + " γραμμές)", kind: "ok" };
			}
			return { text: "Θα εφαρμοστεί Auto-Brief", kind: "ok" };
		}
		if (briefPayload.exists === false) {
			return { text: "Χωρίς Auto-Brief", kind: "warn" };
		}
		return { text: "—", kind: "idle" };
	}

	/**
	 * Compact job brief badge from job.brief_chars.
	 * Server sets brief_chars=0 at creation and fills it when preparation starts.
	 * Real pod values: queued jobs are status=running + stage=queued; canceled/error
	 * jobs use status (and usually stage) canceled/error. When brief_chars is 0/missing:
	 * show «—» for stage queued/uploading (any status) and for any canceled/error job;
	 * show «Χωρίς brief» only once past the queue (running), precheck_failed, or done.
	 * Do not use aiPipeline.brief (always null).
	 */
	function formatJobBriefBadge(job) {
		var chars = finiteOrNull(job && job.brief_chars);
		var st = String(job && job.status || "").toLowerCase();
		var stage = String(job && job.stage || "").toLowerCase();
		var unknown;
		if (chars != null && chars > 0) {
			return {
				kind: "applied",
				text: "Brief",
				title: Math.round(chars) + " χαρακτήρες",
				chars: Math.round(chars)
			};
		}
		unknown = stage === "queued" || stage === "uploading"
			|| st === "canceled" || st === "error"
			|| st === "uploading" || st === "queued" || st === "";
		if (unknown) {
			return { kind: "unknown", text: "—", title: "", chars: 0 };
		}
		/* running (past queue), precheck_failed, done — brief known empty */
		return { kind: "none", text: "Χωρίς brief", title: "", chars: 0 };
	}

	function jobBriefBadgeHtml(job, escFn) {
		var b = formatJobBriefBadge(job);
		var esc = typeof escFn === "function" ? escFn : function (s) {
			return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
				return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
			});
		};
		var title = b.title ? ' title="' + esc(b.title) + '"' : "";
		return '<span class="aiBatchBriefBadge aiBatchBriefBadge-' + esc(b.kind) + '"' + title + ">" + esc(b.text) + "</span>";
	}

	function fileStem(name) {
		var base = String(name || "").replace(/^.*[\\/]/, "");
		var i = base.lastIndexOf(".");
		if (i <= 0) return base;
		return base.slice(0, i);
	}

	function annHasBox(ann) {
		if (!ann || typeof ann !== "object") return false;
		if (Array.isArray(ann.startPoint) && Array.isArray(ann.diagPoint)
			&& ann.startPoint.length >= 2 && ann.diagPoint.length >= 2) {
			return true;
		}
		return ann.x != null && ann.y != null && ann.width != null && ann.height != null;
	}

	function annLabelKey(ann) {
		var b, t, label;
		if (!ann || typeof ann !== "object") return "";
		if (ann.label != null && String(ann.label).trim()) {
			label = String(ann.label).trim();
			if (label.indexOf("|") >= 0) return label;
			return label;
		}
		b = String(ann.brand || "").trim();
		t = String(ann.tpoint || "").trim();
		if (b || t) return b + "|" + t;
		return "";
	}

	function annIsCorrection(ann) {
		var r;
		if (!ann || typeof ann !== "object") return false;
		r = String(ann.aiReview || "").trim().toLowerCase();
		if (r && r !== "ok") return true;
		if (String(ann.aiOriginalLabel || "").trim()) return true;
		return false;
	}

	function parseAnnotoolImages(jsonDocOrText) {
		var doc = jsonDocOrText;
		if (doc == null) return null;
		if (typeof doc === "string") {
			try { doc = JSON.parse(doc); } catch (e) { return null; }
		}
		if (!doc || typeof doc !== "object") return null;
		if (doc.images && typeof doc.images === "object") return doc.images;
		return null;
	}

	/** Evenly spaced unique picks from a list (preserves relative order). */
	function evenSpreadPick(items, count) {
		var list = Array.prototype.slice.call(items || []);
		var n = list.length;
		var k = Math.min(Math.max(0, Number(count) || 0), n);
		var out = [];
		var used = {};
		var i, idx, j;
		if (k <= 0) return out;
		if (k >= n) return list;
		for (i = 0; i < k; i++) {
			idx = k === 1 ? 0 : Math.round(i * (n - 1) / (k - 1));
			j = idx;
			while (used[j] && j < n - 1) j++;
			if (used[j]) {
				j = idx;
				while (used[j] && j > 0) j--;
			}
			if (used[j]) continue;
			used[j] = true;
			out.push(list[j]);
		}
		return out;
	}

	function formatBriefSampleNote(selected, total, truncated) {
		if (!(total > 0)) return "";
		if (truncated) {
			return "Θα σταλούν " + formatElCount(selected) + " από " + formatElCount(total)
				+ " καρέ (αυτόματη επιλογή)";
		}
		return "Θα σταλούν " + formatElCount(selected) + " καρέ";
	}

	/**
	 * Pick at most `max` frames for Auto-Brief update uploads (server limit 200).
	 * Prefer frames that cover Brand|Touchpoint labels in the corrected JSON,
	 * prioritizing correction markers, rarer labels, then even-spread fill.
	 *
	 * @returns {{ files, total, selected, truncated, mode, note, usable }}
	 */
	function selectBriefSampleFrames(files, jsonDocOrText, opts) {
		opts = opts || {};
		var max = opts.max != null ? Number(opts.max) : BRIEF_SAMPLE_MAX;
		var perLabel = opts.perLabel != null ? Number(opts.perLabel) : BRIEF_SAMPLE_PER_LABEL;
		var allFiles, total, imagesMap, stemToFile, usable, selected, selectedSet;
		var labelMap, labels, i, j, img, stem, file, anns, deleted;
		var entry, label, meta, candidates, pick, need, room, fill, note, mode;
		var hasCorr, frameHasCorr, already;

		if (!isFinite(max) || max < 1) max = BRIEF_SAMPLE_MAX;
		if (!isFinite(perLabel) || perLabel < 1) perLabel = BRIEF_SAMPLE_PER_LABEL;

		allFiles = sortImageFiles(Array.prototype.filter.call(files || [], function (f) {
			return f && IMAGE_RE.test(f.name || fileSortKey(f) || "");
		}));
		total = allFiles.length;
		if (total <= max) {
			note = formatBriefSampleNote(total, total, false);
			return {
				files: allFiles,
				total: total,
				selected: total,
				truncated: false,
				mode: "all",
				usable: total,
				note: note
			};
		}

		imagesMap = parseAnnotoolImages(jsonDocOrText);
		if (!imagesMap) {
			selected = evenSpreadPick(allFiles, max);
			note = formatBriefSampleNote(selected.length, total, true);
			return {
				files: selected,
				total: total,
				selected: selected.length,
				truncated: true,
				mode: "fallback",
				usable: 0,
				note: note
			};
		}

		stemToFile = {};
		for (i = 0; i < allFiles.length; i++) {
			stem = fileStem(fileSortKey(allFiles[i]) || allFiles[i].name);
			if (stem && !stemToFile[stem]) stemToFile[stem] = allFiles[i];
		}

		usable = [];
		labelMap = {};
		Object.keys(imagesMap).forEach(function (rawKey) {
			img = imagesMap[rawKey];
			if (!img || typeof img !== "object") return;
			stem = fileStem(img.imageName || rawKey);
			file = stemToFile[stem];
			if (!file) return;
			anns = Array.isArray(img.annotations) ? img.annotations : [];
			deleted = Array.isArray(img.aiDeleted) ? img.aiDeleted : [];
			entry = {
				file: file,
				stem: stem,
				labels: [],
				corrLabels: {},
				hasCorrection: false,
				hasBox: false
			};
			for (j = 0; j < anns.length; j++) {
				if (!annHasBox(anns[j])) continue;
				entry.hasBox = true;
				label = annLabelKey(anns[j]);
				if (!label) continue;
				if (entry.labels.indexOf(label) < 0) entry.labels.push(label);
				if (annIsCorrection(anns[j])) {
					entry.hasCorrection = true;
					entry.corrLabels[label] = true;
				}
			}
			for (j = 0; j < deleted.length; j++) {
				if (!annHasBox(deleted[j])) continue;
				entry.hasBox = true;
				entry.hasCorrection = true;
				label = annLabelKey(deleted[j]);
				if (!label) continue;
				if (entry.labels.indexOf(label) < 0) entry.labels.push(label);
				entry.corrLabels[label] = true;
			}
			if (!entry.hasBox || !entry.labels.length) return;
			usable.push(entry);
			for (j = 0; j < entry.labels.length; j++) {
				label = entry.labels[j];
				meta = labelMap[label];
				if (!meta) {
					meta = labelMap[label] = { label: label, frames: [], correction: false };
				}
				meta.frames.push(entry);
				if (entry.corrLabels[label]) meta.correction = true;
			}
		});

		if (!usable.length) {
			selected = evenSpreadPick(allFiles, max);
			note = formatBriefSampleNote(selected.length, total, true);
			return {
				files: selected,
				total: total,
				selected: selected.length,
				truncated: true,
				mode: "fallback",
				usable: 0,
				note: note
			};
		}

		if (usable.length <= max) {
			selected = usable.map(function (u) { return u.file; });
			/* Keep folder order */
			selectedSet = {};
			for (i = 0; i < selected.length; i++) selectedSet[fileStem(fileSortKey(selected[i]) || selected[i].name)] = true;
			selected = allFiles.filter(function (f) {
				return selectedSet[fileStem(fileSortKey(f) || f.name)];
			});
			note = formatBriefSampleNote(selected.length, total, selected.length < total);
			return {
				files: selected,
				total: total,
				selected: selected.length,
				truncated: selected.length < total,
				mode: "usable_all",
				usable: usable.length,
				note: note
			};
		}

		/* Greedy cover: correction labels first, rarer first; aim ~perLabel frames each. */
		labels = Object.keys(labelMap).map(function (k) { return labelMap[k]; });
		labels.sort(function (a, b) {
			if (!!a.correction !== !!b.correction) return a.correction ? -1 : 1;
			if (a.frames.length !== b.frames.length) return a.frames.length - b.frames.length;
			return String(a.label).localeCompare(String(b.label));
		});

		selected = [];
		selectedSet = {};
		function tryAdd(frameEntry) {
			var id;
			if (!frameEntry || selected.length >= max) return false;
			id = frameEntry.stem;
			if (selectedSet[id]) return false;
			selectedSet[id] = true;
			selected.push(frameEntry.file);
			return true;
		}

		/* Pass 1: at least one frame per label (prefer correction frames). */
		for (i = 0; i < labels.length && selected.length < max; i++) {
			meta = labels[i];
			candidates = meta.frames.slice();
			candidates.sort(function (a, b) {
				hasCorr = !!a.corrLabels[meta.label];
				frameHasCorr = !!b.corrLabels[meta.label];
				if (hasCorr !== frameHasCorr) return hasCorr ? -1 : 1;
				return 0;
			});
			for (j = 0; j < candidates.length; j++) {
				if (tryAdd(candidates[j])) break;
			}
		}

		/* Pass 2: grow toward perLabel, rarer/correction labels first. */
		for (i = 0; i < labels.length && selected.length < max; i++) {
			meta = labels[i];
			need = Math.min(perLabel, meta.frames.length);
			already = 0;
			for (j = 0; j < meta.frames.length; j++) {
				if (selectedSet[meta.frames[j].stem]) already++;
			}
			room = need - already;
			if (room <= 0) continue;
			candidates = meta.frames.filter(function (fr) { return !selectedSet[fr.stem]; });
			candidates.sort(function (a, b) {
				hasCorr = !!a.corrLabels[meta.label];
				frameHasCorr = !!b.corrLabels[meta.label];
				if (hasCorr !== frameHasCorr) return hasCorr ? -1 : 1;
				return 0;
			});
			pick = evenSpreadPick(candidates, room);
			for (j = 0; j < pick.length && selected.length < max; j++) tryAdd(pick[j]);
		}

		/* Pass 3: fill remainder evenly across the whole folder. */
		if (selected.length < max) {
			fill = allFiles.filter(function (f) {
				return !selectedSet[fileStem(fileSortKey(f) || f.name)];
			});
			pick = evenSpreadPick(fill, max - selected.length);
			for (i = 0; i < pick.length; i++) {
				stem = fileStem(fileSortKey(pick[i]) || pick[i].name);
				if (selectedSet[stem]) continue;
				selectedSet[stem] = true;
				selected.push(pick[i]);
			}
		}

		/* Stable folder order for upload. */
		selected = allFiles.filter(function (f) {
			return selectedSet[fileStem(fileSortKey(f) || f.name)];
		});
		mode = "sampled";
		note = formatBriefSampleNote(selected.length, total, true);
		return {
			files: selected,
			total: total,
			selected: selected.length,
			truncated: true,
			mode: mode,
			usable: usable.length,
			note: note
		};
	}

	function greekUnavailable(err) {
		var st = err && err.status;
		if (st === 404) {
			return "Το Online AI Batch δεν είναι διαθέσιμο σε αυτό το pod (χρειάζεται anno-server ≥ 0.7.26).";
		}
		if (st === 503) {
			return "Το Online AI Batch είναι απενεργοποιημένο στο pod (λείπει GEMINI_API_KEY).";
		}
		return (err && err.message) || "Άγνωστο σφάλμα AI Batch";
	}

	function detailMessage(txt, status) {
		var msg = txt;
		try {
			var j = JSON.parse(txt);
			if (j && j.detail != null) msg = typeof j.detail === "string" ? j.detail : JSON.stringify(j.detail);
			else if (j && (j.error || j.message)) msg = j.error || j.message;
		} catch (e) {}
		var err = new Error(typeof msg === "string" ? msg : JSON.stringify(msg));
		err.status = status;
		err.greek = greekUnavailable(err);
		if (status === 404 || status === 503) err.message = err.greek;
		return err;
	}

	function createClient(getBase, getToken) {
		function base() {
			return String(typeof getBase === "function" ? getBase() : getBase || "").replace(/\/+$/, "");
		}
		function token() {
			return String(typeof getToken === "function" ? getToken() : getToken || "");
		}
		function request(method, path, body, opts) {
			opts = opts || {};
			var headers = {};
			var tok = token();
			if (tok && !opts.noAuth) headers.Authorization = "Bearer " + tok;
			var init = { method: method, headers: headers, cache: "no-store" };
			if (body instanceof FormData) {
				init.body = body;
			} else if (body !== undefined) {
				headers["Content-Type"] = "application/json";
				init.body = JSON.stringify(body);
			}
			return fetch(base() + path, init).then(function (res) {
				if (opts.raw) {
					if (!res.ok) {
						return res.text().then(function (txt) { throw detailMessage(txt, res.status); });
					}
					return res;
				}
				return res.text().then(function (txt) {
					var data;
					try { data = txt ? JSON.parse(txt) : {}; } catch (e) { data = txt; }
					if (!res.ok) {
						var err = detailMessage(typeof data === "string" ? data : JSON.stringify(data), res.status);
						if (data && typeof data === "object" && data.detail) {
							/* already set */
						}
						throw err;
					}
					return data;
				});
			});
		}

		return {
			greekUnavailable: greekUnavailable,
			status: function () { return request("GET", "/ai-batch/status"); },
			briefs: function () { return request("GET", "/ai-batch/briefs"); },
			brief: function (family) {
				return request("GET", "/ai-batch/brief?family=" + encodeURIComponent(family || ""));
			},
			putBrief: function (family, content) {
				return request("PUT", "/ai-batch/brief", { family: family, content: content });
			},
			updateBrief: function (payload) {
				/* payload: FormData or plain object */
				return request("POST", "/ai-batch/brief/update", payload);
			},
			briefStatus: function (jobId) {
				return request("GET", "/ai-batch/brief/status/" + encodeURIComponent(jobId));
			},
			createJob: function (body) {
				return request("POST", "/ai-batch/jobs", body);
			},
			uploadFrames: function (jobId, files) {
				var fd = new FormData();
				var list = Array.isArray(files) ? files : [files];
				list.forEach(function (f) {
					if (f) fd.append("files", f, f.name || "frame.jpg");
				});
				return request("POST", "/ai-batch/jobs/" + encodeURIComponent(jobId) + "/frames", fd);
			},
			startJob: function (jobId) {
				return request("POST", "/ai-batch/jobs/" + encodeURIComponent(jobId) + "/start");
			},
			listJobs: function () { return request("GET", "/ai-batch/jobs"); },
			getJob: function (jobId) {
				return request("GET", "/ai-batch/jobs/" + encodeURIComponent(jobId));
			},
			getResult: function (jobId) {
				return request("GET", "/ai-batch/jobs/" + encodeURIComponent(jobId) + "/result", undefined, { raw: true });
			},
			cancelJob: function (jobId) {
				return request("POST", "/ai-batch/jobs/" + encodeURIComponent(jobId) + "/cancel");
			},
			continueJob: function (jobId) {
				return request("POST", "/ai-batch/jobs/" + encodeURIComponent(jobId) + "/continue");
			},
			deleteJob: function (jobId) {
				return request("DELETE", "/ai-batch/jobs/" + encodeURIComponent(jobId));
			},
			isImageFile: function (f) {
				if (!f) return false;
				if (f.type && /^image\//i.test(f.type)) return true;
				return IMAGE_RE.test(f.name || "");
			},
			filterImageFiles: function (fileList) {
				var out = [], i, f;
				var arr = fileList && fileList.length != null ? fileList : [];
				for (i = 0; i < arr.length; i++) {
					f = arr[i];
					if (this.isImageFile(f)) out.push(f);
				}
				return sortImageFiles(out);
			},
			folderNameFromFiles: function (files) {
				var f = files && files[0];
				var rel = (f && (f.webkitRelativePath || f.relativePath)) || "";
				if (rel) {
					var parts = String(rel).replace(/\\/g, "/").split("/");
					if (parts.length > 1) return parts[0];
				}
				return "";
			},
			sortImageFiles: sortImageFiles,
			parseFrameRange: parseFrameRange,
			sliceFrames: sliceFrames,
			suggestClusterName: suggestClusterName,
			maxFramesError: maxFramesError,
			formatElCount: formatElCount,
			alphanumCaseCompare: alphanumCaseCompare,
			fileSortKey: fileSortKey,
			chunkedUpload: function (jobId, files, opts) {
				opts = opts || {};
				var self = this;
				var max = Math.max(1, Number(opts.maxPerRequest) || DEFAULT_MAX_FILES);
				var list = Array.prototype.slice.call(files || []);
				var total = list.length;
				var uploaded = 0;
				var i = 0;
				function next() {
					if (i >= list.length) {
						return Promise.resolve({ total: total, uploaded: uploaded });
					}
					var chunk = list.slice(i, i + max);
					i += chunk.length;
					if (opts.onProgress) {
						try { opts.onProgress({ uploaded: uploaded, total: total, batch: chunk.length }); } catch (e) {}
					}
					return self.uploadFrames(jobId, chunk).then(function (r) {
						uploaded = (r && r.total_uploaded != null) ? Number(r.total_uploaded) : (uploaded + chunk.length);
						if (opts.onProgress) {
							try { opts.onProgress({ uploaded: uploaded, total: total, batch: chunk.length, response: r }); } catch (e2) {}
						}
						return next();
					});
				}
				return next();
			},
			runJobPipeline: function (opts) {
				/* opts: { family, cluster_name, conf?, pre_json?, presets_txt?, excluded_labels?,
				 *         triage_only?, precheck?, precheck_min_ok?,
				 *         files, maxPerRequest?, onProgress?, onStage? } */
				var self = this;
				var body = {
					family: opts.family,
					cluster_name: opts.cluster_name,
					conf: opts.conf != null ? opts.conf : 0.25
				};
				var excluded;
				var minOk;
				if (opts.pre_json != null) body.pre_json = opts.pre_json;
				if (opts.presets_txt != null && String(opts.presets_txt).length) {
					body.presets_txt = String(opts.presets_txt);
				}
				excluded = normalizeExcludedLabels(opts.excluded_labels);
				if (excluded.length) body.excluded_labels = excluded;
				if (opts.triage_only) body.triage_only = true;
				if (opts.precheck) {
					body.precheck = true;
					minOk = clampPrecheckMinOk(
						opts.precheck_min_ok != null ? opts.precheck_min_ok : DEFAULT_PRECHECK_MIN_OK,
						DEFAULT_PRECHECK_MIN_OK
					);
					body.precheck_min_ok = minOk;
				}
				if (opts.onStage) opts.onStage("create");
				return self.createJob(body).then(function (created) {
					var jobId = created.job_id || created.id;
					if (!jobId) throw new Error("Το pod δεν επέστρεψε job_id");
					if (opts.onStage) opts.onStage("upload", created);
					return self.chunkedUpload(jobId, opts.files || [], {
						maxPerRequest: opts.maxPerRequest,
						onProgress: opts.onProgress
					}).then(function () {
						if (opts.onStage) opts.onStage("start", created);
						return self.startJob(jobId).then(function (started) {
							return Object.assign({}, created, started, { job_id: jobId });
						});
					});
				});
			}
		};
	}

	global.AnnoAiBatchApi = {
		create: createClient,
		greekUnavailable: greekUnavailable,
		parsePresetsTxt: parsePresetsTxt,
		summarizePresets: summarizePresets,
		normalizeExcludedLabels: normalizeExcludedLabels,
		alphanumCaseCompare: alphanumCaseCompare,
		fileSortKey: fileSortKey,
		sortImageFiles: sortImageFiles,
		parseFrameRange: parseFrameRange,
		sliceFrames: sliceFrames,
		rangeClusterSuffix: rangeClusterSuffix,
		stripRangeClusterSuffix: stripRangeClusterSuffix,
		suggestClusterName: suggestClusterName,
		maxFramesError: maxFramesError,
		formatElCount: formatElCount,
		statusFeatures: statusFeatures,
		hasFeature: hasFeature,
		loadOptionPrefs: loadOptionPrefs,
		saveOptionPrefs: saveOptionPrefs,
		percentToMinOk: percentToMinOk,
		minOkToPercent: minOkToPercent,
		clampPrecheckMinOk: clampPrecheckMinOk,
		clampPrecheckPercent: clampPrecheckPercent,
		formatPrecheckEstimate: formatPrecheckEstimate,
		precheckFailedMessage: precheckFailedMessage,
		stageLabelGreek: stageLabelGreek,
		normalizeBriefsIndex: normalizeBriefsIndex,
		formatRunBriefHint: formatRunBriefHint,
		formatJobBriefBadge: formatJobBriefBadge,
		jobBriefBadgeHtml: jobBriefBadgeHtml,
		fileStem: fileStem,
		evenSpreadPick: evenSpreadPick,
		formatBriefSampleNote: formatBriefSampleNote,
		selectBriefSampleFrames: selectBriefSampleFrames,
		FEATURE_TRIAGE_ONLY: FEATURE_TRIAGE_ONLY,
		FEATURE_PRECHECK: FEATURE_PRECHECK,
		DEFAULT_PRECHECK_MIN_OK: DEFAULT_PRECHECK_MIN_OK,
		DEFAULT_MAX_FILES: DEFAULT_MAX_FILES,
		BRIEF_SAMPLE_MAX: BRIEF_SAMPLE_MAX,
		BRIEF_SAMPLE_PER_LABEL: BRIEF_SAMPLE_PER_LABEL,
		IMAGE_RE: IMAGE_RE
	};
})(typeof window !== "undefined" ? window : globalThis);
