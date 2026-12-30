/* Online AI Batch panel for the main annotator (pod /ai-batch/*).
 * Visually and structurally separate from the live-predictions («Ζωντανά») workflow.
 */
(function () {
	"use strict";

	var POLL_MS = 2000;
	var client = null;
	var pollTimer = null;
	var panelOpen = false;
	var statusCache = null;
	var lastFrames = [];
	var bound = false;
	var presetsTxtRaw = null;
	var presetsParsed = null;
	var excludedLabels = {};
	var clusterAutoBase = "";
	var clusterManual = false;

	function $(id) { return document.getElementById(id); }
	function esc(s) {
		return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
			return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
		});
	}
	function srv() { return window.AnnoServer || null; }
	function loggedIn() {
		var s = srv();
		if (s && typeof s.loggedIn === "function") return !!s.loggedIn();
		if (s && s.state) {
			var st = s.state();
			return !!(st && st.user);
		}
		try { return !!localStorage.getItem("annotool.server.token"); } catch (e) { return false; }
	}
	function ensureClient() {
		if (client) return client;
		if (!window.AnnoAiBatchApi) throw new Error("AnnoAiBatchApi μη διαθέσιμο");
		client = window.AnnoAiBatchApi.create(
			function () { return srv() && srv().base ? srv().base() : (localStorage.getItem("annotool.server.url") || ""); },
			function () { return srv() && srv().token ? srv().token() : (localStorage.getItem("annotool.server.token") || ""); }
		);
		return client;
	}
	function setMsg(text, isErr) {
		var el = $("onlineAiBatchMsg");
		if (!el) return;
		el.textContent = text || "";
		el.classList.toggle("bad", !!isErr);
		el.classList.toggle("ok", !!text && !isErr);
	}
	function setUploadMsg(text) {
		var el = $("onlineAiBatchUploadMsg");
		if (el) el.textContent = text || "";
	}
	function setPill(cls, text) {
		var pill = $("onlineAiBatchStatusPill");
		if (!pill) return;
		pill.className = "onlineAiBatchPill " + (cls || "badge-idle");
		pill.textContent = text || "—";
	}
	function stageLabel(job) {
		var h, greek, st;
		if (!job) return "—";
		h = helpers();
		st = String(job.status || "").toLowerCase();
		/* Prefer terminal status wording over stage=precheck left on the job. */
		if (st === "precheck_failed") return "Προέλεγχος — σταμάτησε";
		if (h.stageLabelGreek) {
			greek = h.stageLabelGreek(job.stage);
			if (greek) return greek;
		}
		if (String(job.stage || "").toLowerCase() === "precheck") return "Προέλεγχος…";
		if (job.stage) return String(job.stage);
		return String(job.status || "—");
	}
	function isActive(st) {
		st = String(st || "").toLowerCase();
		return st === "uploading" || st === "running" || st === "queued";
	}
	function stopPoll() {
		if (pollTimer) {
			clearInterval(pollTimer);
			pollTimer = null;
		}
	}
	function syncOpenBtn() {
		var btn = $("onlineAiBatchBtn");
		if (!btn) return;
		var on = loggedIn();
		btn.hidden = false;
		btn.disabled = !on;
		btn.title = on
			? "Online AI Batch στο pod (ξεχωριστό από Ζωντανά / live predictions)"
			: "Συνδέσου στον server για Online AI Batch";
		btn.classList.toggle("is-ready", on);
	}
	function fillFamilies() {
		var sel = $("onlineAiBatchFamily");
		if (!sel) return;
		var fams = [];
		var s = srv();
		if (s && typeof s.families === "function") fams = s.families() || [];
		else if (s && s.state) {
			/* fall through */
		}
		try {
			var u = JSON.parse(localStorage.getItem("annotool.server.user") || "null");
			if ((!fams || !fams.length) && u && Array.isArray(u.families)) fams = u.families;
		} catch (e) {}
		var cur = "";
		try { cur = localStorage.getItem("annotool.server.family") || ""; } catch (e2) {}
		var prev = sel.value || cur;
		if (!fams.length && cur) fams = [cur];
		if (!fams.length) {
			sel.innerHTML = '<option value="">— καμία οικογένεια —</option>';
			return;
		}
		sel.innerHTML = fams.map(function (f) {
			return '<option value="' + esc(f) + '">' + esc(f) + "</option>";
		}).join("");
		if (prev && fams.indexOf(prev) >= 0) sel.value = prev;
		refreshRunBriefHint();
	}
	var runBriefFetchGen = 0;
	function selectedOnlineFamily() {
		return ($("onlineAiBatchFamily") && $("onlineAiBatchFamily").value) || "";
	}
	function refreshRunBriefHint() {
		var el = $("onlineAiBatchRunBriefHint");
		var family = selectedOnlineFamily();
		var gen;
		var api;
		if (!el) return Promise.resolve(null);
		el.classList.remove("is-ok", "is-warn");
		if (!family || !loggedIn()) {
			el.textContent = "—";
			return Promise.resolve(null);
		}
		try { api = ensureClient(); } catch (e) {
			el.textContent = "—";
			return Promise.resolve(null);
		}
		gen = ++runBriefFetchGen;
		el.textContent = "Έλεγχος Auto-Brief…";
		return api.brief(family).then(function (d) {
			var hint;
			if (gen !== runBriefFetchGen || selectedOnlineFamily() !== family) return null;
			hint = helpers().formatRunBriefHint ? helpers().formatRunBriefHint(d) : { text: "—", kind: "idle" };
			el.textContent = hint.text;
			if (hint.kind === "ok") el.classList.add("is-ok");
			if (hint.kind === "warn") el.classList.add("is-warn");
			return d;
		}, function () {
			if (gen !== runBriefFetchGen || selectedOnlineFamily() !== family) return null;
			el.textContent = "—";
			return null;
		});
	}
	function helpers() { return window.AnnoAiBatchApi || {}; }
	function readRangeInputs() {
		var fromEl = $("onlineAiBatchFrom");
		var toEl = $("onlineAiBatchTo");
		return {
			fromRaw: fromEl ? fromEl.value : "",
			toRaw: toEl ? toEl.value : ""
		};
	}
	function setDefaultRangeInputs(n) {
		var fromEl = $("onlineAiBatchFrom");
		var toEl = $("onlineAiBatchTo");
		n = Math.max(0, Number(n) || 0);
		if (fromEl) fromEl.value = n ? "1" : "";
		if (toEl) toEl.value = n ? String(n) : "";
	}
	function currentRange() {
		var h = helpers();
		var r = readRangeInputs();
		if (!h.parseFrameRange) {
			return {
				ok: !!lastFrames.length,
				active: false,
				narrowed: false,
				from: 1,
				to: lastFrames.length,
				count: lastFrames.length,
				error: lastFrames.length ? null : "Επίλεξε φάκελο με εικόνες.",
				hint: lastFrames.length ? (lastFrames.length + " καρέ") : ""
			};
		}
		return h.parseFrameRange(r.fromRaw, r.toRaw, lastFrames.length);
	}
	function slicedFrames() {
		var h = helpers();
		var range = currentRange();
		if (!range.ok) return [];
		if (h.sliceFrames) return h.sliceFrames(lastFrames, range.from, range.to);
		return lastFrames.slice(range.from - 1, range.to);
	}
	function syncClusterSuggestion(range) {
		var nameEl = $("onlineAiBatchCluster");
		var h = helpers();
		if (!nameEl || clusterManual || !clusterAutoBase) return;
		if (h.suggestClusterName) {
			nameEl.value = h.suggestClusterName(clusterAutoBase, range);
		} else {
			nameEl.value = clusterAutoBase;
		}
	}
	function updateRangeUi() {
		var h = helpers();
		var range = currentRange();
		var countEl = $("onlineAiBatchFrameCount");
		var warnEl = $("onlineAiBatchRangeWarn");
		var toEl = $("onlineAiBatchTo");
		var runBtn = $("onlineAiBatchRun");
		var N = lastFrames.length;
		var maxErr = null;
		var firstLast = "";
		var sliced;

		if (toEl) {
			toEl.placeholder = N ? String(N) : "τελευταίο";
		}

		if (range.ok && N) {
			sliced = slicedFrames();
			if (sliced.length) {
				firstLast = " · " + (sliced[0].name || "?");
				if (sliced.length > 1) firstLast += " … " + (sliced[sliced.length - 1].name || "?");
			}
			if (statusCache && h.maxFramesError) {
				maxErr = h.maxFramesError(range.count, statusCache.max_frames);
			}
		}

		if (countEl) {
			if (!N) countEl.textContent = "";
			else if (range.ok) countEl.textContent = (range.hint || "") + firstLast;
			else countEl.textContent = formatElFallback(N) + " καρέ";
		}
		if (warnEl) {
			warnEl.textContent = range.error || maxErr || "";
			warnEl.hidden = !(range.error || maxErr);
		}
		if (runBtn) {
			runBtn.disabled = !N || !range.ok || range.count < 1 || !!maxErr;
		}
		syncClusterSuggestion(range);
		return { range: range, maxErr: maxErr, files: range.ok ? slicedFrames() : [] };
	}
	function formatElFallback(n) {
		var h = helpers();
		if (h.formatElCount) return h.formatElCount(n);
		return String(n);
	}
	function onFramesPicked() {
		var input = $("onlineAiBatchFrames");
		var api = ensureClient();
		var files = api.filterImageFiles(input && input.files);
		lastFrames = files;
		setDefaultRangeInputs(files.length);
		clusterManual = false;
		clusterAutoBase = api.folderNameFromFiles(files) || "";
		var nameEl = $("onlineAiBatchCluster");
		if (nameEl) {
			if (clusterAutoBase) nameEl.value = clusterAutoBase;
			else if (!nameEl.value.trim()) nameEl.value = "";
		}
		updateRangeUi();
	}
	function onClusterInput() {
		clusterManual = true;
	}
	function onRangeInput() {
		updateRangeUi();
	}
	function resetRange() {
		setDefaultRangeInputs(lastFrames.length);
		updateRangeUi();
	}
	function readPreJson() {
		var input = $("onlineAiBatchPreJson");
		var f = input && input.files && input.files[0];
		if (!f) return Promise.resolve(null);
		return new Promise(function (resolve, reject) {
			var r = new FileReader();
			r.onload = function () {
				try { resolve(JSON.parse(r.result)); }
				catch (e) { reject(new Error("Το pre_json δεν είναι έγκυρο JSON")); }
			};
			r.onerror = function () { reject(new Error("Αδυναμία ανάγνωσης pre_json")); };
			r.readAsText(f);
		});
	}
	function excludedList() {
		var api = window.AnnoAiBatchApi;
		var keys = Object.keys(excludedLabels);
		return api && api.normalizeExcludedLabels ? api.normalizeExcludedLabels(keys) : keys;
	}
	function setExcluded(token, on) {
		token = String(token || "").trim();
		if (!token) return;
		if (on) excludedLabels[token] = 1;
		else delete excludedLabels[token];
		renderExclusionUi();
	}
	function clearPresetsTxt() {
		presetsTxtRaw = null;
		presetsParsed = null;
		var input = $("onlineAiBatchPresetsTxt");
		if (input) input.value = "";
		renderPresetsUi();
		renderExclusionUi();
	}
	function renderPresetsUi() {
		var badge = $("onlineAiBatchPresetsBadge");
		var clearBtn = $("onlineAiBatchPresetsClear");
		var api = window.AnnoAiBatchApi;
		var summary = presetsParsed && api && api.summarizePresets
			? api.summarizePresets(presetsParsed)
			: "";
		if (badge) {
			badge.textContent = summary || "";
			badge.hidden = !summary;
		}
		if (clearBtn) clearBtn.hidden = !presetsTxtRaw;
	}
	function renderExclusionUi() {
		var listEl = $("onlineAiBatchExclusionsList");
		var tagsEl = $("onlineAiBatchExclusionTags");
		var brands = (presetsParsed && presetsParsed.brands) || [];
		var html = "";
		var selected = excludedList();
		var selectedMap = {};
		var i, j, b, tp, pair, tok;
		selected.forEach(function (s) { selectedMap[s] = 1; });
		if (listEl) {
			if (!brands.length) {
				listEl.innerHTML = '<p class="hint">Φόρτωσε `.txt` για checklist, ή πρόσθεσε χειροκίνητα παρακάτω.</p>';
			} else {
				for (i = 0; i < brands.length; i++) {
					b = brands[i];
					html += '<div class="onlineAiBatchExclBrand">' +
						'<label class="onlineAiBatchCheck"><input type="checkbox" data-excl="' + esc(b.name) + '"' +
						(selectedMap[b.name] ? " checked" : "") + "> <strong>" + esc(b.name) + "</strong> (ολόκληρο)</label>";
					if (b.touchpoints && b.touchpoints.length) {
						html += '<div class="onlineAiBatchExclTps">';
						for (j = 0; j < b.touchpoints.length; j++) {
							tp = b.touchpoints[j];
							pair = b.name + "|" + tp;
							html += '<label class="onlineAiBatchCheck"><input type="checkbox" data-excl="' + esc(pair) + '"' +
								(selectedMap[pair] ? " checked" : "") + "> " + esc(tp) + "</label>";
						}
						html += "</div>";
					}
					html += "</div>";
				}
				listEl.innerHTML = html;
			}
		}
		if (tagsEl) {
			html = "";
			for (i = 0; i < selected.length; i++) {
				tok = selected[i];
				/* skip tokens already represented as checkboxes from .txt */
				html += '<span class="onlineAiBatchExclTag" data-excl-tag="' + esc(tok) + '">' +
					esc(tok) +
					' <button type="button" data-excl-remove="' + esc(tok) + '" aria-label="Αφαίρεση">×</button></span>';
			}
			tagsEl.innerHTML = html;
			tagsEl.hidden = !selected.length;
		}
	}
	function onPresetsTxtPicked() {
		var input = $("onlineAiBatchPresetsTxt");
		var f = input && input.files && input.files[0];
		var api = window.AnnoAiBatchApi;
		if (!f) {
			clearPresetsTxt();
			return;
		}
		var r = new FileReader();
		r.onload = function () {
			presetsTxtRaw = String(r.result || "");
			presetsParsed = api && api.parsePresetsTxt ? api.parsePresetsTxt(presetsTxtRaw) : null;
			renderPresetsUi();
			renderExclusionUi();
		};
		r.onerror = function () {
			setMsg("Αδυναμία ανάγνωσης του `.txt`.", true);
			clearPresetsTxt();
		};
		r.readAsText(f);
	}
	function addManualExclusion() {
		var input = $("onlineAiBatchExclusionManual");
		var raw = input && input.value;
		var tok = String(raw || "").trim();
		if (!tok) return;
		setExcluded(tok, true);
		if (input) input.value = "";
	}
	function applyOptionPrefs() {
		var h = helpers();
		var prefs = h.loadOptionPrefs ? h.loadOptionPrefs() : { triageOnly: false, precheck: false, precheckMinOk: 0.4 };
		var triage = $("onlineAiBatchTriageOnly");
		var pre = $("onlineAiBatchPrecheck");
		var minEl = $("onlineAiBatchPrecheckMinOk");
		if (triage) triage.checked = !!prefs.triageOnly;
		if (pre) pre.checked = !!prefs.precheck;
		if (minEl) minEl.value = String(h.minOkToPercent ? h.minOkToPercent(prefs.precheckMinOk) : 40);
		syncPrecheckThreshEnabled();
	}
	function persistOptionPrefs() {
		var h = helpers();
		if (!h.saveOptionPrefs) return;
		var triage = $("onlineAiBatchTriageOnly");
		var pre = $("onlineAiBatchPrecheck");
		var minEl = $("onlineAiBatchPrecheckMinOk");
		var pct = minEl ? Number(minEl.value) : 40;
		h.saveOptionPrefs({
			triageOnly: !!(triage && triage.checked),
			precheck: !!(pre && pre.checked),
			precheckMinOk: h.percentToMinOk ? h.percentToMinOk(pct) : (pct / 100)
		});
	}
	function syncPrecheckThreshEnabled() {
		var pre = $("onlineAiBatchPrecheck");
		var minEl = $("onlineAiBatchPrecheckMinOk");
		var label = $("onlineAiBatchPrecheckThreshLabel");
		var on = !!(pre && pre.checked);
		if (minEl) minEl.disabled = !on;
		if (label) label.classList.toggle("is-disabled", !on);
	}
	function syncFeatureOptions() {
		var h = helpers();
		var wrap = $("onlineAiBatchOptions");
		var triageWrap = $("onlineAiBatchTriageWrap");
		var preWrap = $("onlineAiBatchPrecheckWrap");
		var hasTriage = h.hasFeature ? h.hasFeature(statusCache, h.FEATURE_TRIAGE_ONLY || "triage_only") : false;
		var hasPre = h.hasFeature ? h.hasFeature(statusCache, h.FEATURE_PRECHECK || "precheck") : false;
		var prefs;
		if (triageWrap) triageWrap.hidden = !hasTriage;
		if (preWrap) preWrap.hidden = !hasPre;
		if (wrap) wrap.hidden = !(hasTriage || hasPre);
		if (hasTriage || hasPre) {
			prefs = h.loadOptionPrefs ? h.loadOptionPrefs() : null;
			if (prefs) {
				var triage = $("onlineAiBatchTriageOnly");
				var pre = $("onlineAiBatchPrecheck");
				var minEl = $("onlineAiBatchPrecheckMinOk");
				if (hasTriage && triage) triage.checked = !!prefs.triageOnly;
				if (hasPre && pre) pre.checked = !!prefs.precheck;
				if (hasPre && minEl && h.minOkToPercent) minEl.value = String(h.minOkToPercent(prefs.precheckMinOk));
			}
		} else {
			var triageOff = $("onlineAiBatchTriageOnly");
			var preOff = $("onlineAiBatchPrecheck");
			if (triageOff) triageOff.checked = false;
			if (preOff) preOff.checked = false;
		}
		syncPrecheckThreshEnabled();
	}
	function readJobOptions() {
		var h = helpers();
		var hasTriage = h.hasFeature ? h.hasFeature(statusCache, h.FEATURE_TRIAGE_ONLY || "triage_only") : false;
		var hasPre = h.hasFeature ? h.hasFeature(statusCache, h.FEATURE_PRECHECK || "precheck") : false;
		var triage = $("onlineAiBatchTriageOnly");
		var pre = $("onlineAiBatchPrecheck");
		var minEl = $("onlineAiBatchPrecheckMinOk");
		var pct = minEl ? Number(minEl.value) : 40;
		var minOk = h.percentToMinOk ? h.percentToMinOk(pct) : clampPct(pct);
		return {
			triage_only: !!(hasTriage && triage && triage.checked),
			precheck: !!(hasPre && pre && pre.checked),
			precheck_min_ok: minOk
		};
	}
	function clampPct(pct) {
		var h = helpers();
		if (h.percentToMinOk) return h.percentToMinOk(pct);
		pct = Number(pct);
		if (!isFinite(pct)) return 0.4;
		if (pct < 1) pct = 1;
		if (pct > 99) pct = 99;
		return pct / 100;
	}
	function precheckCell(job) {
		var h = helpers();
		var est = h.formatPrecheckEstimate ? h.formatPrecheckEstimate(job && job.precheck) : "";
		var st = String(job && job.status || "").toLowerCase();
		var bits = [];
		if (job && job.triage_only) bits.push('<span class="onlineAiBatchFlag">μόνο διαχωρισμός</span>');
		if (est) bits.push('<span class="onlineAiBatchPreEst">' + esc(est) + "</span>");
		if (st === "precheck_failed") {
			bits.push('<div class="onlineAiBatchPreFail">' +
				esc(h.precheckFailedMessage ? h.precheckFailedMessage(job) : "Ο προέλεγχος δείχνει ότι δεν αξίζει να τρέξει πλήρως.") +
				"</div>");
		}
		return bits.length ? bits.join(" ") : "—";
	}
	function checkStatus() {
		var api = ensureClient();
		setPill("badge-idle", "Έλεγχος…");
		return api.status().then(function (st) {
			statusCache = st;
			var maxEl = $("onlineAiBatchMaxHint");
			if (maxEl) {
				maxEl.textContent = st && st.max_files_per_request
					? ("έως " + st.max_files_per_request + " αρχεία / αίτημα")
					: "";
			}
			syncFeatureOptions();
			if (st && st.enabled === false) {
				setPill("badge-bad", "Απενεργοποιημένο");
				setMsg("Το Online AI Batch είναι απενεργοποιημένο στο pod (λείπει GEMINI_API_KEY).", true);
				updateRangeUi();
				return st;
			}
			var bits = ["Ενεργό"];
			if (st && st.model) bits.push(st.model);
			if (st && st.version) bits.push("v" + st.version);
			setPill("badge-ok", bits.join(" · "));
			setMsg("");
			updateRangeUi();
			return st;
		}, function (e) {
			statusCache = null;
			syncFeatureOptions();
			setPill("badge-bad", e.status === 404 ? "Μη διαθέσιμο" : "Σφάλμα");
			setMsg(e.message || String(e), true);
			updateRangeUi();
			return null;
		});
	}
	function renderJobs(jobs) {
		var tbl = $("onlineAiBatchJobsTbl");
		if (!tbl) return;
		jobs = Array.isArray(jobs) ? jobs : [];
		if (!jobs.length) {
			tbl.innerHTML = '<tr><td class="hint">Καμία εργασία ακόμα.</td></tr>';
			return;
		}
		var html = "<tr><th>Job</th><th>Cluster</th><th>Κατάσταση</th><th>Stage</th><th>%</th><th>Brief</th><th>OK / Έλεγχος</th><th>Προέλεγχος</th><th></th></tr>";
		jobs.forEach(function (j) {
			var id = j.job_id || j.id || "";
			var st = j.status || "—";
			var pct = j.progress != null ? Math.round(Number(j.progress) || 0) + "%" : "—";
			var ok = j.auto_ok != null ? j.auto_ok : "—";
			var needs = j.needs_review != null ? j.needs_review : "—";
			var briefHtml = helpers().jobBriefBadgeHtml ? helpers().jobBriefBadgeHtml(j, esc) : "—";
			var actions = [];
			if (isActive(st)) {
				actions.push('<button type="button" data-oai-act="cancel" data-id="' + esc(id) + '">Ακύρωση</button>');
			}
			if (String(st).toLowerCase() === "precheck_failed") {
				actions.push('<button type="button" class="btnPrimary" data-oai-act="continue" data-id="' + esc(id) + '">Συνέχισε ούτως ή άλλως</button>');
				actions.push('<button type="button" class="danger" data-oai-act="cancel" data-id="' + esc(id) + '">Ακύρωση</button>');
			}
			if (st === "done") {
				actions.push('<button type="button" data-oai-act="download" data-id="' + esc(id) + '">Λήψη JSON</button>');
				actions.push('<button type="button" class="btnPrimary" data-oai-act="review" data-id="' + esc(id) + '">Φόρτωση σε AI Review</button>');
			}
			if (st === "done" || st === "error" || st === "canceled") {
				actions.push('<button type="button" class="danger" data-oai-act="delete" data-id="' + esc(id) + '">Διαγραφή</button>');
			}
			html += "<tr>" +
				"<td><code>" + esc(id) + "</code></td>" +
				"<td>" + esc(j.cluster_name || "—") + "</td>" +
				'<td><span class="jobStatus ' + esc(String(st).toLowerCase()) + '">' + esc(st) + "</span></td>" +
				"<td>" + esc(stageLabel(j)) + "</td>" +
				"<td>" + esc(pct) + "</td>" +
				"<td>" + briefHtml + "</td>" +
				"<td>" + esc(ok) + " / " + esc(needs) + "</td>" +
				"<td>" + precheckCell(j) + "</td>" +
				'<td class="onlineAiBatchActs">' + actions.join(" ") + "</td>" +
				"</tr>";
		});
		tbl.innerHTML = html;
	}
	function loadJobs() {
		var api = ensureClient();
		return api.listJobs().then(function (payload) {
			var jobs = (payload && payload.jobs) || (Array.isArray(payload) ? payload : []);
			renderJobs(jobs);
			var anyActive = jobs.some(function (j) { return isActive(j.status); });
			if (panelOpen && anyActive && !pollTimer) startPoll();
			if (!anyActive) stopPoll();
			return jobs;
		}, function (e) {
			var tbl = $("onlineAiBatchJobsTbl");
			if (tbl) tbl.innerHTML = '<tr><td class="hint">' + esc(e.message || String(e)) + "</td></tr>";
			stopPoll();
			return [];
		});
	}
	function startPoll() {
		stopPoll();
		pollTimer = setInterval(function () {
			if (!panelOpen) { stopPoll(); return; }
			loadJobs().catch(function () {});
		}, POLL_MS);
	}
	function startBatch() {
		var api = ensureClient();
		var family = ($("onlineAiBatchFamily") && $("onlineAiBatchFamily").value) || "";
		var cluster = ($("onlineAiBatchCluster") && $("onlineAiBatchCluster").value.trim()) || "";
		var confRaw = $("onlineAiBatchConf") && $("onlineAiBatchConf").value;
		var conf = confRaw === "" || confRaw == null ? 0.25 : Number(confRaw);
		var runBtn = $("onlineAiBatchRun");
		var ui = updateRangeUi();
		var files = ui.files || [];
		if (!family) { setMsg("Επίλεξε οικογένεια.", true); return Promise.resolve(); }
		if (!cluster) { setMsg("Δώσε όνομα cluster.", true); return Promise.resolve(); }
		if (!lastFrames.length) { setMsg("Επίλεξε φάκελο με εικόνες.", true); return Promise.resolve(); }
		if (!ui.range.ok) { setMsg(ui.range.error || "Άκυρο εύρος καρέ.", true); return Promise.resolve(); }
		if (ui.maxErr) { setMsg(ui.maxErr, true); return Promise.resolve(); }
		if (!files.length) { setMsg("Κανένα καρέ στο επιλεγμένο εύρος.", true); return Promise.resolve(); }
		if (!isFinite(conf) || conf < 0 || conf > 1) { setMsg("Το confidence πρέπει να είναι 0–1.", true); return Promise.resolve(); }
		if (statusCache && statusCache.enabled === false) {
			setMsg("Το Online AI Batch είναι απενεργοποιημένο στο pod.", true);
			return Promise.resolve();
		}

		var maxPer = (statusCache && statusCache.max_files_per_request) || window.AnnoAiBatchApi.DEFAULT_MAX_FILES;
		if (runBtn) runBtn.disabled = true;
		setMsg("Δημιουργία εργασίας…");
		setUploadMsg("");

		persistOptionPrefs();
		return readPreJson().then(function (pre) {
			var excl = excludedList();
			var opts = readJobOptions();
			return api.runJobPipeline({
				family: family,
				cluster_name: cluster,
				conf: conf,
				pre_json: pre || undefined,
				presets_txt: presetsTxtRaw || undefined,
				excluded_labels: excl.length ? excl : undefined,
				triage_only: opts.triage_only || undefined,
				precheck: opts.precheck || undefined,
				precheck_min_ok: opts.precheck ? opts.precheck_min_ok : undefined,
				files: files,
				maxPerRequest: maxPer,
				onStage: function (stage) {
					if (stage === "create") setMsg("Δημιουργία εργασίας…");
					else if (stage === "upload") setMsg("Ανέβασμα καρέ…");
					else if (stage === "start") setMsg("Εκκίνηση…");
				},
				onProgress: function (p) {
					setUploadMsg((p.uploaded || 0) + " / " + (p.total || 0) + " καρέ");
				}
			});
		}).then(function () {
			setMsg("Η εργασία ξεκίνησε στο pod.", false);
			setUploadMsg("");
			updateRangeUi();
			return loadJobs();
		}, function (e) {
			updateRangeUi();
			setMsg(e.message || String(e), true);
		});
	}
	function downloadResult(jobId) {
		var api = ensureClient();
		setMsg("Λήψη…");
		return api.getResult(jobId).then(function (res) {
			return res.blob().then(function (blob) {
				var cd = res.headers.get("Content-Disposition") || "";
				var m = /filename="?([^";]+)"?/i.exec(cd);
				var name = (m && m[1]) || (jobId + "_ai.json");
				var url = URL.createObjectURL(blob);
				var a = document.createElement("a");
				a.href = url;
				a.download = name;
				document.body.appendChild(a);
				a.click();
				a.remove();
				setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
				setMsg("Κατέβηκε: " + name, false);
			});
		}, function (e) {
			setMsg(e.message || String(e), true);
		});
	}
	function loadIntoReview(jobId) {
		var api = ensureClient();
		setMsg("Φόρτωση σε AI Review…");
		return api.getResult(jobId).then(function (res) {
			return res.text().then(function (txt) {
				var doc;
				try { doc = JSON.parse(txt); }
				catch (e) { throw new Error("Το αποτέλεσμα δεν είναι έγκυρο JSON"); }
				if (typeof window.AnnoAiApplyReviewDoc === "function") {
					window.AnnoAiApplyReviewDoc(doc, { merge: false });
					setMsg("Φορτώθηκε στο AI Review (φίλτρο «Προς έλεγχο»).", false);
					closePanel();
					return;
				}
				throw new Error("AnnoAiApplyReviewDoc μη διαθέσιμο");
			});
		}, function (e) {
			setMsg(e.message || String(e), true);
		});
	}
	function onJobAction(act, id) {
		var api = ensureClient();
		if (!id) return;
		if (act === "cancel") {
			setMsg("Ακύρωση…");
			return api.cancelJob(id).then(function () {
				setMsg("Αίτημα ακύρωσης στάλθηκε.", false);
				return loadJobs();
			}, function (e) { setMsg(e.message || String(e), true); });
		}
		if (act === "continue") {
			setMsg("Συνέχεια παρά τον προέλεγχο…");
			return api.continueJob(id).then(function () {
				setMsg("Η εργασία συνεχίζει.", false);
				return loadJobs();
			}, function (e) { setMsg(e.message || String(e), true); });
		}
		if (act === "delete") {
			if (!confirm("Διαγραφή εργασίας " + id + ";")) return;
			return api.deleteJob(id).then(function () {
				setMsg("Διαγράφηκε.", false);
				return loadJobs();
			}, function (e) { setMsg(e.message || String(e), true); });
		}
		if (act === "download") return downloadResult(id);
		if (act === "review") return loadIntoReview(id);
	}
	function openPanel() {
		var modal = $("onlineAiBatchModal");
		if (!modal) return;
		if (!loggedIn()) {
			setMsg("Κάνε login στον server πρώτα.", true);
			return;
		}
		panelOpen = true;
		modal.hidden = false;
		document.body.classList.add("online-ai-batch-open");
		fillFamilies();
		setMsg("");
		ensureClient();
		checkStatus().then(function () { return loadJobs(); });
	}
	function closePanel() {
		panelOpen = false;
		stopPoll();
		var modal = $("onlineAiBatchModal");
		if (modal) modal.hidden = true;
		document.body.classList.remove("online-ai-batch-open");
	}
	function bind() {
		if (bound) return;
		bound = true;
		var btn = $("onlineAiBatchBtn");
		if (btn) btn.addEventListener("click", function () { openPanel(); });
		var closeBtn = $("onlineAiBatchClose");
		if (closeBtn) closeBtn.addEventListener("click", closePanel);
		var backdrop = $("onlineAiBatchBackdrop");
		if (backdrop) backdrop.addEventListener("click", closePanel);
		var frames = $("onlineAiBatchFrames");
		if (frames) frames.addEventListener("change", onFramesPicked);
		var fromEl = $("onlineAiBatchFrom");
		var toEl = $("onlineAiBatchTo");
		if (fromEl) {
			fromEl.addEventListener("input", onRangeInput);
			fromEl.addEventListener("change", onRangeInput);
		}
		if (toEl) {
			toEl.addEventListener("input", onRangeInput);
			toEl.addEventListener("change", onRangeInput);
		}
		var rangeClear = $("onlineAiBatchRangeClear");
		if (rangeClear) rangeClear.addEventListener("click", resetRange);
		var clusterEl = $("onlineAiBatchCluster");
		if (clusterEl) {
			clusterEl.addEventListener("input", onClusterInput);
			clusterEl.addEventListener("change", onClusterInput);
		}
		var presets = $("onlineAiBatchPresetsTxt");
		if (presets) presets.addEventListener("change", onPresetsTxtPicked);
		var presetsClear = $("onlineAiBatchPresetsClear");
		if (presetsClear) presetsClear.addEventListener("click", function () { clearPresetsTxt(); });
		var exclAdd = $("onlineAiBatchExclusionAdd");
		if (exclAdd) exclAdd.addEventListener("click", addManualExclusion);
		var exclManual = $("onlineAiBatchExclusionManual");
		if (exclManual) {
			exclManual.addEventListener("keydown", function (e) {
				if (e.key === "Enter") {
					e.preventDefault();
					addManualExclusion();
				}
			});
		}
		var exclList = $("onlineAiBatchExclusionsList");
		if (exclList) {
			exclList.addEventListener("change", function (e) {
				var t = e.target;
				if (!t || !t.getAttribute) return;
				var tok = t.getAttribute("data-excl");
				if (!tok) return;
				setExcluded(tok, !!t.checked);
			});
		}
		var exclTags = $("onlineAiBatchExclusionTags");
		if (exclTags) {
			exclTags.addEventListener("click", function (e) {
				var b = e.target.closest("[data-excl-remove]");
				if (!b) return;
				setExcluded(b.getAttribute("data-excl-remove"), false);
			});
		}
		var famSel = $("onlineAiBatchFamily");
		if (famSel) famSel.addEventListener("change", function () { refreshRunBriefHint(); });
		var run = $("onlineAiBatchRun");
		if (run) run.addEventListener("click", function () { startBatch(); });
		var refresh = $("onlineAiBatchJobsRefresh");
		if (refresh) refresh.addEventListener("click", function () { loadJobs(); });
		var statusBtn = $("onlineAiBatchStatusBtn");
		if (statusBtn) statusBtn.addEventListener("click", function () {
			checkStatus().then(function () { return refreshRunBriefHint(); });
		});
		var triageEl = $("onlineAiBatchTriageOnly");
		if (triageEl) triageEl.addEventListener("change", persistOptionPrefs);
		var preEl = $("onlineAiBatchPrecheck");
		if (preEl) {
			preEl.addEventListener("change", function () {
				syncPrecheckThreshEnabled();
				persistOptionPrefs();
			});
		}
		var minOkEl = $("onlineAiBatchPrecheckMinOk");
		if (minOkEl) {
			minOkEl.addEventListener("change", persistOptionPrefs);
			minOkEl.addEventListener("input", persistOptionPrefs);
		}
		var tbl = $("onlineAiBatchJobsTbl");
		if (tbl) {
			tbl.addEventListener("click", function (e) {
				var b = e.target.closest("[data-oai-act]");
				if (!b) return;
				onJobAction(b.getAttribute("data-oai-act"), b.getAttribute("data-id"));
			});
		}
		applyOptionPrefs();
		syncFeatureOptions();
		renderPresetsUi();
		renderExclusionUi();
		document.addEventListener("keydown", function (e) {
			if (e.key === "Escape" && panelOpen) closePanel();
		});
		/* keep entry button in sync with login state */
		setInterval(syncOpenBtn, 2000);
		syncOpenBtn();
	}

	window.AnnoOnlineAiBatch = {
		open: openPanel,
		close: closePanel,
		_client: function () { return ensureClient(); },
		_setClient: function (c) { client = c; },
		_statusCache: function () { return statusCache; },
		_setStatusCache: function (st) { statusCache = st; },
		_isOpen: function () { return panelOpen; },
		_stopPoll: stopPoll,
		_loadJobs: loadJobs,
		_checkStatus: checkStatus,
		_startBatch: startBatch,
		_renderJobs: renderJobs,
		_syncOpenBtn: syncOpenBtn,
		_lastFrames: function () { return lastFrames.slice(); },
		_slicedFrames: slicedFrames,
		_updateRangeUi: updateRangeUi,
		_currentRange: currentRange
	};

	if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind);
	else bind();
})();
