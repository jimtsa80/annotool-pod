/* annotool admin — Online AI Batch + pod-stored Auto-Brief (/ai-batch/*) */
(function () {
	"use strict";

	var POLL_MS = 1500;
	var bridge = null;
	var api = null;
	var pollTimer = null;
	var briefPollTimer = null;
	var activeJobId = null;
	var activeBriefJobId = null;
	var activeBriefJobFamily = null;
	var briefFetchGen = 0;
	var runBriefFetchGen = 0;
	var statusCache = null;
	var lastFrames = [];
	var jobsCache = [];
	var briefsIndex = {};
	var familiesCache = [];
	var bound = false;
	var panelVisible = false;
	var presetsTxtRaw = null;
	var presetsParsed = null;
	var excludedLabels = {};
	var clusterAutoBase = "";
	var clusterManual = false;
	var jobBusy = false;
	var briefLoadedFamily = null;
	var briefBaseline = "";
	var briefContentReady = false;
	var LS_RUN_PANEL = "annotool.admin.aiBatch.runPanelOpen";
	var LS_BRIEF_PANEL = "annotool.admin.aiBatch.briefPanelOpen";

	function $(id) { return document.getElementById(id); }
	function esc(s) {
		if (bridge && bridge.esc) return bridge.esc(s);
		return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
			return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
		});
	}
	function ensureApi() {
		if (api) return api;
		if (!window.AnnoAiBatchApi) throw new Error("AnnoAiBatchApi μη διαθέσιμο");
		api = window.AnnoAiBatchApi.create(
			function () { return bridge && bridge.base ? bridge.base() : ""; },
			function () { return bridge && bridge.token ? bridge.token() : ""; }
		);
		return api;
	}
	function setFormMsg(text, isErr) {
		var el = $("aiBatchFormMsg");
		if (!el) return;
		el.textContent = text || "";
		el.classList.toggle("bad", !!isErr);
		el.classList.toggle("ok", !!text && !isErr);
	}
	function setPill(cls, text, hint) {
		var pill = $("aiBatchHealthPill");
		var hintEl = $("aiBatchHealthHint");
		if (pill) {
			pill.className = "aiBatchPill " + cls;
			pill.textContent = text;
		}
		if (hintEl) hintEl.textContent = hint || "";
	}
	function setBusy(running) {
		jobBusy = !!running;
		var cancelBtn = $("aiBatchCancel");
		if (cancelBtn) cancelBtn.disabled = !jobBusy && !activeJobId;
		updateRangeUi();
	}
	function helpers() { return window.AnnoAiBatchApi || {}; }
	function readRangeInputs() {
		var fromEl = $("aiBatchFrom");
		var toEl = $("aiBatchTo");
		return {
			fromRaw: fromEl ? fromEl.value : "",
			toRaw: toEl ? toEl.value : ""
		};
	}
	function setDefaultRangeInputs(n) {
		var fromEl = $("aiBatchFrom");
		var toEl = $("aiBatchTo");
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
		var nameEl = $("aiBatchClusterName");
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
		var countEl = $("aiBatchFrameCount");
		var warnEl = $("aiBatchRangeWarn");
		var toEl = $("aiBatchTo");
		var runBtn = $("aiBatchRun");
		var N = lastFrames.length;
		var maxErr = null;
		var firstLast = "";
		var sliced;

		if (toEl) toEl.placeholder = N ? String(N) : "τελευταίο";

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
			else countEl.textContent = (h.formatElCount ? h.formatElCount(N) : String(N)) + " καρέ";
		}
		if (warnEl) {
			warnEl.textContent = range.error || maxErr || "";
			warnEl.hidden = !(range.error || maxErr);
		}
		if (runBtn) {
			runBtn.disabled = jobBusy || !N || !range.ok || range.count < 1 || !!maxErr;
		}
		syncClusterSuggestion(range);
		return { range: range, maxErr: maxErr, files: range.ok ? slicedFrames() : [] };
	}
	function stopPoll() {
		if (pollTimer) {
			clearInterval(pollTimer);
			pollTimer = null;
		}
	}
	function stageLabel(job) {
		var h, greek;
		if (!job) return "—";
		h = helpers();
		if (job.status === "precheck_failed") return "Προέλεγχος — σταμάτησε";
		if (h.stageLabelGreek) {
			greek = h.stageLabelGreek(job.stage);
			if (greek) return greek;
		}
		if (String(job.stage || "").toLowerCase() === "precheck") return "Προέλεγχος…";
		if (job.stage) return String(job.stage);
		if (job.status === "done") return "Ολοκληρώθηκε";
		if (job.status === "error") return "Σφάλμα";
		if (job.status === "canceled") return "Ακυρώθηκε";
		if (job.status === "uploading") return "Ανέβασμα…";
		if (job.status === "running") return "Εκτέλεση…";
		return String(job.status || "—");
	}
	function isActiveStatus(st) {
		st = String(st || "").toLowerCase();
		return st === "uploading" || st === "running" || st === "queued";
	}
	function helpers() { return window.AnnoAiBatchApi || {}; }
	function applyOptionPrefs() {
		var h = helpers();
		var prefs = h.loadOptionPrefs ? h.loadOptionPrefs() : { triageOnly: false, precheck: false, precheckMinOk: 0.4 };
		var triage = $("aiBatchTriageOnly");
		var pre = $("aiBatchPrecheck");
		var minEl = $("aiBatchPrecheckMinOk");
		if (triage) triage.checked = !!prefs.triageOnly;
		if (pre) pre.checked = !!prefs.precheck;
		if (minEl) minEl.value = String(h.minOkToPercent ? h.minOkToPercent(prefs.precheckMinOk) : 40);
		syncPrecheckThreshEnabled();
	}
	function persistOptionPrefs() {
		var h = helpers();
		if (!h.saveOptionPrefs) return;
		var triage = $("aiBatchTriageOnly");
		var pre = $("aiBatchPrecheck");
		var minEl = $("aiBatchPrecheckMinOk");
		var pct = minEl ? Number(minEl.value) : 40;
		h.saveOptionPrefs({
			triageOnly: !!(triage && triage.checked),
			precheck: !!(pre && pre.checked),
			precheckMinOk: h.percentToMinOk ? h.percentToMinOk(pct) : (pct / 100)
		});
	}
	function syncPrecheckThreshEnabled() {
		var pre = $("aiBatchPrecheck");
		var minEl = $("aiBatchPrecheckMinOk");
		var label = $("aiBatchPrecheckThreshLabel");
		var on = !!(pre && pre.checked);
		if (minEl) minEl.disabled = !on;
		if (label) label.classList.toggle("is-disabled", !on);
	}
	function syncFeatureOptions() {
		var h = helpers();
		var wrap = $("aiBatchOptions");
		var triageWrap = $("aiBatchTriageWrap");
		var preWrap = $("aiBatchPrecheckWrap");
		var hasTriage = h.hasFeature ? h.hasFeature(statusCache, h.FEATURE_TRIAGE_ONLY || "triage_only") : false;
		var hasPre = h.hasFeature ? h.hasFeature(statusCache, h.FEATURE_PRECHECK || "precheck") : false;
		var prefs;
		if (triageWrap) triageWrap.hidden = !hasTriage;
		if (preWrap) preWrap.hidden = !hasPre;
		if (wrap) wrap.hidden = !(hasTriage || hasPre);
		if (hasTriage || hasPre) {
			prefs = h.loadOptionPrefs ? h.loadOptionPrefs() : null;
			if (prefs) {
				var triage = $("aiBatchTriageOnly");
				var pre = $("aiBatchPrecheck");
				var minEl = $("aiBatchPrecheckMinOk");
				if (hasTriage && triage) triage.checked = !!prefs.triageOnly;
				if (hasPre && pre) pre.checked = !!prefs.precheck;
				if (hasPre && minEl && h.minOkToPercent) minEl.value = String(h.minOkToPercent(prefs.precheckMinOk));
			}
		} else {
			var triageOff = $("aiBatchTriageOnly");
			var preOff = $("aiBatchPrecheck");
			if (triageOff) triageOff.checked = false;
			if (preOff) preOff.checked = false;
		}
		syncPrecheckThreshEnabled();
	}
	function readJobOptions() {
		var h = helpers();
		var hasTriage = h.hasFeature ? h.hasFeature(statusCache, h.FEATURE_TRIAGE_ONLY || "triage_only") : false;
		var hasPre = h.hasFeature ? h.hasFeature(statusCache, h.FEATURE_PRECHECK || "precheck") : false;
		var triage = $("aiBatchTriageOnly");
		var pre = $("aiBatchPrecheck");
		var minEl = $("aiBatchPrecheckMinOk");
		var pct = minEl ? Number(minEl.value) : 40;
		var minOk = h.percentToMinOk ? h.percentToMinOk(pct) : (function () {
			pct = Number(pct);
			if (!isFinite(pct)) return 0.4;
			if (pct < 1) pct = 1;
			if (pct > 99) pct = 99;
			return pct / 100;
		})();
		return {
			triage_only: !!(hasTriage && triage && triage.checked),
			precheck: !!(hasPre && pre && pre.checked),
			precheck_min_ok: minOk
		};
	}
	function precheckCell(job) {
		var h = helpers();
		var est = h.formatPrecheckEstimate ? h.formatPrecheckEstimate(job && job.precheck) : "";
		var st = String(job && job.status || "").toLowerCase();
		var bits = [];
		if (job && job.triage_only) bits.push('<span class="aiBatchFlag">μόνο διαχωρισμός</span>');
		if (est) bits.push('<span class="aiBatchPreEst">' + esc(est) + "</span>");
		if (st === "precheck_failed") {
			bits.push('<div class="aiBatchPreFail">' +
				esc(h.precheckFailedMessage ? h.precheckFailedMessage(job) : "Ο προέλεγχος δείχνει ότι δεν αξίζει να τρέξει πλήρως.") +
				"</div>");
		}
		return bits.length ? bits.join(" ") : "—";
	}
	function renderProgress(job) {
		var pct = Math.max(0, Math.min(100, Number(job && job.progress) || 0));
		if (job && job.status === "done") pct = 100;
		var stageEl = $("aiBatchStage");
		var pctEl = $("aiBatchPct");
		var fill = $("aiBatchBarFill");
		var bar = fill && fill.parentElement;
		if (stageEl) stageEl.textContent = stageLabel(job);
		if (pctEl) pctEl.textContent = Math.round(pct) + "%";
		if (fill) fill.style.width = pct + "%";
		if (bar) {
			bar.classList.toggle("isDone", !!(job && job.status === "done"));
			bar.classList.toggle("isError", !!(job && (job.status === "error" || job.status === "canceled" || job.status === "precheck_failed")));
		}

		var okEl = $("aiBatchSuccess");
		var errEl = $("aiBatchError");
		if (okEl) okEl.hidden = true;
		if (errEl) errEl.hidden = true;

		if (job && job.status === "done") {
			var autoOk = job.auto_ok;
			var needs = job.needs_review;
			var summary = job.summary || {};
			if (autoOk == null && summary.auto_ok != null) autoOk = summary.auto_ok;
			if (needs == null && summary.needs_review != null) needs = summary.needs_review;
			var bits = ["Ολοκληρώθηκε με επιτυχία."];
			if (autoOk != null || needs != null) {
				bits.push("auto_ok: <b>" + esc(autoOk != null ? autoOk : "—") + "</b> · needs_review: <b>" + esc(needs != null ? needs : "—") + "</b>");
			}
			if (okEl) {
				okEl.innerHTML = bits.join("<br>");
				okEl.hidden = false;
			}
		}
		if (job && job.status === "precheck_failed") {
			var h = helpers();
			if (errEl) {
				errEl.textContent = h.precheckFailedMessage
					? h.precheckFailedMessage(job)
					: "Ο προέλεγχος δείχνει ότι δεν αξίζει να τρέξει πλήρως.";
				errEl.hidden = false;
			}
		}
		if (job && (job.status === "error" || job.status === "canceled")) {
			if (errEl) {
				errEl.textContent = job.status === "canceled"
					? "Η εκτέλεση ακυρώθηκε."
					: ("Σφάλμα: " + (job.error || "άγνωστο"));
				errEl.hidden = false;
			}
		}

		var uploadEl = $("aiBatchUploadMsg");
		if (uploadEl && job && job.status === "uploading") {
			uploadEl.textContent = (job.uploaded_frames || 0) + " / " + (job.frames_total || "?") + " καρέ";
		}
		renderProgressBrief(job);
	}
	function renderProgressBrief(job) {
		var el = $("aiBatchProgressBrief");
		var badge;
		if (!el) return;
		if (!job) {
			el.textContent = "Brief: —";
			el.removeAttribute("title");
			return;
		}
		badge = window.AnnoAiBatchApi && window.AnnoAiBatchApi.formatJobBriefBadge
			? window.AnnoAiBatchApi.formatJobBriefBadge(job)
			: { text: "—", title: "", kind: "unknown" };
		if (badge.kind === "applied") {
			el.textContent = "Brief: εφαρμόστηκε (" + badge.chars + " χαρακτήρες)";
		} else if (badge.kind === "none") {
			el.textContent = "Brief: χωρίς Auto-Brief";
		} else {
			el.textContent = "Brief: —";
		}
		if (badge.title) el.title = badge.title;
		else el.removeAttribute("title");
	}
	function watchJob(jobId) {
		activeJobId = jobId;
		setBusy(true);
		setFormMsg("Job " + jobId + "…");
		stopPoll();
		function tick() {
			return ensureApi().getJob(jobId).then(function (payload) {
				var job = payload && payload.ok != null ? payload : payload;
				if (payload && payload.job) job = payload.job;
				/* flatten: some servers nest under ok wrapper with fields on root */
				renderProgress(job);
				if (!isActiveStatus(job.status)) {
					stopPoll();
					setBusy(false);
					activeJobId = null;
					if (job.status === "done") setFormMsg("Ολοκληρώθηκε.");
					else if (job.status === "canceled") setFormMsg("Ακυρώθηκε.");
					else if (job.status === "precheck_failed") setFormMsg(helpers().precheckFailedMessage ? helpers().precheckFailedMessage(job) : "Προέλεγχος: δεν αξίζει να συνεχίσει.", true);
					else setFormMsg("Τελείωσε με σφάλμα.", true);
					loadRecentJobs().catch(function () {});
					refreshBriefJobOptions().catch(function () {});
				}
			}, function (e) {
				setFormMsg(e.message || String(e), true);
			});
		}
		return tick().then(function () {
			if (activeJobId === jobId && panelVisible) {
				pollTimer = setInterval(function () {
					if (activeJobId !== jobId || !panelVisible) { stopPoll(); return; }
					tick();
				}, POLL_MS);
			}
		});
	}
	function checkHealth() {
		setPill("badge-idle", "Online AI Batch: Έλεγχος…", "");
		return ensureApi().status().then(function (h) {
			statusCache = h;
			syncFeatureOptions();
			if (h && h.enabled === false) {
				setPill("badge-bad", "Online AI Batch: Απενεργοποιημένο",
					"Λείπει GEMINI_API_KEY στο pod.");
				setBriefPill("badge-bad", "Brief: AI Batch off");
				updateRangeUi();
				return h;
			}
			var bits = ["Online AI Batch: Ενεργό"];
			if (h && h.model) bits.push(h.model);
			if (h && h.version) bits.push("v" + h.version);
			setPill("badge-ok", bits.join(" · "),
				h && h.max_files_per_request ? ("max " + h.max_files_per_request + " αρχεία / αίτημα") : "");
			updateRangeUi();
			loadBriefStatus({ fillEditor: true }).catch(function () {});
			return h;
		}, function (e) {
			statusCache = null;
			syncFeatureOptions();
			setPill("badge-bad", e.status === 404 ? "Online AI Batch: Μη διαθέσιμο" : "Online AI Batch: Σφάλμα",
				e.message || String(e));
			setBriefPill("badge-bad", "Brief: μη διαθέσιμο");
			updateRangeUi();
			return null;
		});
	}
	function familyLabel(f) {
		var bits = [f.name || f.id || "?"];
		var ver = f.model_version != null ? f.model_version
			: (f.weights_version != null ? f.weights_version
				: (f.version != null ? f.version : null));
		if (ver != null && ver !== "") bits.push("v" + ver);
		if (f.map50 != null && f.map50 !== "") {
			var m = Number(f.map50);
			bits.push("mAP50 " + (isFinite(m) ? m.toFixed(3) : f.map50));
		} else if (f.last_map50 != null && f.last_map50 !== "") {
			var m2 = Number(f.last_map50);
			bits.push("mAP50 " + (isFinite(m2) ? m2.toFixed(3) : f.last_map50));
		}
		return bits.join(" · ");
	}
	function fillFamilySelect(sel, fams, opts) {
		opts = opts || {};
		var prev = sel.value;
		var emptyLabel = opts.emptyLabel || "";
		var html = emptyLabel ? '<option value="">' + esc(emptyLabel) + "</option>" : "";
		if (!fams.length && !emptyLabel) {
			sel.innerHTML = '<option value="">— κανένα family —</option>';
			return;
		}
		html += fams.map(function (f) {
			var name = f.name || "";
			var label = familyLabel(f);
			if (opts.markBriefs && briefsIndex[name]
				&& (briefsIndex[name].exists === true
					|| (briefsIndex[name].exists == null && Number(briefsIndex[name].chars) > 0))) {
				label += " · brief";
			}
			return '<option value="' + esc(name) + '">' + esc(label) + "</option>";
		}).join("");
		sel.innerHTML = html;
		if (prev && fams.some(function (f) { return f.name === prev; })) sel.value = prev;
		else if (emptyLabel) sel.value = "";
	}
	function refreshBriefsIndex() {
		return ensureApi().briefs().then(function (payload) {
			var h = window.AnnoAiBatchApi;
			briefsIndex = h && h.normalizeBriefsIndex ? h.normalizeBriefsIndex(payload) : {};
			return briefsIndex;
		}, function () {
			briefsIndex = {};
			return briefsIndex;
		});
	}
	function loadFamilies() {
		var sel = $("aiBatchFamily");
		var briefSel = $("aiBriefFamily");
		if ((!sel && !briefSel) || !bridge || !bridge.api) return Promise.resolve();
		if (sel) sel.disabled = true;
		if (briefSel) briefSel.disabled = true;
		return bridge.api("GET", "/admin/families").then(function (list) {
			var fams = Array.isArray(list) ? list : (list && list.families) || [];
			familiesCache = fams;
			return refreshBriefsIndex().then(function () {
				if (sel) fillFamilySelect(sel, fams, {});
				if (briefSel) {
					fillFamilySelect(briefSel, fams, {
						emptyLabel: "— επίλεξε family —",
						markBriefs: true
					});
				}
				return fams;
			});
		}, function (e) {
			if (sel) sel.innerHTML = '<option value="">— σφάλμα φόρτωσης —</option>';
			if (briefSel) briefSel.innerHTML = '<option value="">— σφάλμα φόρτωσης —</option>';
			if (bridge.fail) bridge.fail(e);
		}).then(function () {
			if (sel) sel.disabled = false;
			if (briefSel) briefSel.disabled = false;
			syncBriefActionButtons();
			return Promise.all([
				refreshRunBriefHint(),
				loadBriefStatus({ fillEditor: true })
			]);
		});
	}
	function refreshBriefFamilyMarks() {
		var briefSel = $("aiBriefFamily");
		var prev = selectedBriefFamily();
		if (!briefSel || !familiesCache.length) return;
		fillFamilySelect(briefSel, familiesCache, {
			emptyLabel: "— επίλεξε family —",
			markBriefs: true
		});
		if (prev) briefSel.value = prev;
	}
	function statusClass(st) {
		st = String(st || "").toLowerCase();
		return "jobStatus " + st;
	}
	function loadRecentJobs() {
		var tbl = $("aiBatchJobsTbl");
		if (!tbl) return Promise.resolve();
		return ensureApi().listJobs().then(function (payload) {
			var jobs = ((payload && payload.jobs) || (Array.isArray(payload) ? payload : [])).slice();
			jobsCache = jobs;
			jobs.sort(function (a, b) {
				var ta = a.updated_at || a.created_at || "";
				var tb = b.updated_at || b.created_at || "";
				return String(tb).localeCompare(String(ta));
			});
			if (!jobs.length) {
				tbl.innerHTML = '<tr><td class="hint">Καμία εκτέλεση ακόμα.</td></tr>';
				return jobs;
			}
			var html = "<tr><th>Job</th><th>Ιδιοκτήτης</th><th>Κατάσταση</th><th>Stage</th><th>%</th><th>Family</th><th>Brief</th><th>OK / Έλεγχος</th><th>Προέλεγχος</th><th></th></tr>";
			jobs.slice(0, 40).forEach(function (j) {
				var id = j.job_id || j.id || "";
				var st = j.status || "—";
				var pct = j.progress != null ? Math.round(Number(j.progress) || 0) + "%" : "—";
				var fam = j.family || "—";
				var ok = j.auto_ok != null ? j.auto_ok : "—";
				var needs = j.needs_review != null ? j.needs_review : "—";
				var briefHtml = (window.AnnoAiBatchApi && window.AnnoAiBatchApi.jobBriefBadgeHtml)
					? window.AnnoAiBatchApi.jobBriefBadgeHtml(j, esc)
					: "—";
				var acts = [];
				acts.push('<button type="button" data-ai-job="' + esc(id) + '">Παρακολούθηση</button>');
				if (isActiveStatus(st)) {
					acts.push('<button type="button" data-ai-act="cancel" data-ai-job-id="' + esc(id) + '">Ακύρωση</button>');
				}
				if (String(st).toLowerCase() === "precheck_failed") {
					acts.push('<button type="button" class="btnPrimary" data-ai-act="continue" data-ai-job-id="' + esc(id) + '">Συνέχισε ούτως ή άλλως</button>');
					acts.push('<button type="button" class="danger" data-ai-act="cancel" data-ai-job-id="' + esc(id) + '">Ακύρωση</button>');
				}
				if (st === "done") {
					acts.push('<button type="button" data-ai-act="download" data-ai-job-id="' + esc(id) + '">Λήψη</button>');
				}
				if (st === "done" || st === "error" || st === "canceled") {
					acts.push('<button type="button" class="danger" data-ai-act="delete" data-ai-job-id="' + esc(id) + '">Διαγραφή</button>');
				}
				html += "<tr>" +
					"<td><code>" + esc(id) + "</code></td>" +
					"<td>" + esc(j.owner || "—") + "</td>" +
					'<td><span class="' + statusClass(st) + '">' + esc(st) + "</span></td>" +
					"<td>" + esc(stageLabel(j)) + "</td>" +
					"<td>" + esc(pct) + "</td>" +
					"<td>" + esc(fam) + "</td>" +
					"<td>" + briefHtml + "</td>" +
					"<td>" + esc(ok) + " / " + esc(needs) + "</td>" +
					"<td>" + precheckCell(j) + "</td>" +
					'<td class="aiBatchJobActs">' + acts.join(" ") + "</td>" +
					"</tr>";
			});
			tbl.innerHTML = html;

			var running = jobs.filter(function (j) { return isActiveStatus(j.status); })[0];
			if (running && !activeJobId && panelVisible) {
				var rid = running.job_id || running.id;
				if (rid) watchJob(rid);
			} else if (!jobs.some(function (j) { return isActiveStatus(j.status); })) {
				stopPoll();
			} else if (panelVisible && !pollTimer && !activeJobId) {
				/* keep table fresh while jobs run */
				pollTimer = setInterval(function () {
					if (!panelVisible) { stopPoll(); return; }
					loadRecentJobs().catch(function () {});
				}, POLL_MS);
			}
			return jobs;
		}, function (e) {
			tbl.innerHTML = '<tr><td class="hint">' + esc(e.message || "Αδυναμία φόρτωσης jobs") + "</td></tr>";
			return [];
		});
	}
	function onFramesPicked() {
		var apiClient = ensureApi();
		var input = $("aiBatchFrames");
		var files = apiClient.filterImageFiles(input && input.files);
		lastFrames = files;
		setDefaultRangeInputs(files.length);
		clusterManual = false;
		clusterAutoBase = apiClient.folderNameFromFiles(files) || "";
		var nameEl = $("aiBatchClusterName");
		if (nameEl) {
			if (clusterAutoBase) nameEl.value = clusterAutoBase;
			else if (!nameEl.value.trim()) nameEl.value = "";
		}
		updateRangeUi();
	}
	function onClusterInput() { clusterManual = true; }
	function onRangeInput() { updateRangeUi(); }
	function resetRange() {
		setDefaultRangeInputs(lastFrames.length);
		updateRangeUi();
	}
	function readPreJson() {
		var input = $("aiBatchPreJson");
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
		var apiObj = window.AnnoAiBatchApi;
		var keys = Object.keys(excludedLabels);
		return apiObj && apiObj.normalizeExcludedLabels ? apiObj.normalizeExcludedLabels(keys) : keys;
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
		var input = $("aiBatchPresetsTxt");
		if (input) input.value = "";
		renderPresetsUi();
		renderExclusionUi();
	}
	function renderPresetsUi() {
		var badge = $("aiBatchPresetsBadge");
		var clearBtn = $("aiBatchPresetsClear");
		var apiObj = window.AnnoAiBatchApi;
		var summary = presetsParsed && apiObj && apiObj.summarizePresets
			? apiObj.summarizePresets(presetsParsed)
			: "";
		if (badge) {
			badge.textContent = summary || "";
			badge.hidden = !summary;
		}
		if (clearBtn) clearBtn.hidden = !presetsTxtRaw;
	}
	function renderExclusionUi() {
		var listEl = $("aiBatchExclusionsList");
		var tagsEl = $("aiBatchExclusionTags");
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
					html += '<div class="aiBatchExclBrand">' +
						'<label class="aiBatchCheck"><input type="checkbox" data-excl="' + esc(b.name) + '"' +
						(selectedMap[b.name] ? " checked" : "") + "> <strong>" + esc(b.name) + "</strong> (ολόκληρο)</label>";
					if (b.touchpoints && b.touchpoints.length) {
						html += '<div class="aiBatchExclTps">';
						for (j = 0; j < b.touchpoints.length; j++) {
							tp = b.touchpoints[j];
							pair = b.name + "|" + tp;
							html += '<label class="aiBatchCheck"><input type="checkbox" data-excl="' + esc(pair) + '"' +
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
				html += '<span class="aiBatchExclTag" data-excl-tag="' + esc(tok) + '">' +
					esc(tok) +
					' <button type="button" data-excl-remove="' + esc(tok) + '" aria-label="Αφαίρεση">×</button></span>';
			}
			tagsEl.innerHTML = html;
			tagsEl.hidden = !selected.length;
		}
	}
	function onPresetsTxtPicked() {
		var input = $("aiBatchPresetsTxt");
		var f = input && input.files && input.files[0];
		var apiObj = window.AnnoAiBatchApi;
		if (!f) {
			clearPresetsTxt();
			return;
		}
		var r = new FileReader();
		r.onload = function () {
			presetsTxtRaw = String(r.result || "");
			presetsParsed = apiObj && apiObj.parsePresetsTxt ? apiObj.parsePresetsTxt(presetsTxtRaw) : null;
			renderPresetsUi();
			renderExclusionUi();
		};
		r.onerror = function () {
			setFormMsg("Αδυναμία ανάγνωσης του `.txt`.", true);
			clearPresetsTxt();
		};
		r.readAsText(f);
	}
	function addManualExclusion() {
		var input = $("aiBatchExclusionManual");
		var raw = input && input.value;
		var tok = String(raw || "").trim();
		if (!tok) return;
		setExcluded(tok, true);
		if (input) input.value = "";
	}
	function startJob() {
		var family = ($("aiBatchFamily") && $("aiBatchFamily").value) || "";
		var cluster = ($("aiBatchClusterName") && $("aiBatchClusterName").value.trim()) || "";
		var confRaw = $("aiBatchConf") && $("aiBatchConf").value;
		var conf = confRaw === "" || confRaw == null ? 0.25 : Number(confRaw);
		var ui = updateRangeUi();
		var files = ui.files || [];
		if (!family) { setFormMsg("Επίλεξε family.", true); return Promise.resolve(); }
		if (!cluster) { setFormMsg("Δώσε όνομα cluster.", true); return Promise.resolve(); }
		if (!lastFrames.length) { setFormMsg("Επίλεξε φάκελο με εικόνες.", true); return Promise.resolve(); }
		if (!ui.range.ok) { setFormMsg(ui.range.error || "Άκυρο εύρος καρέ.", true); return Promise.resolve(); }
		if (ui.maxErr) { setFormMsg(ui.maxErr, true); return Promise.resolve(); }
		if (!files.length) { setFormMsg("Κανένα καρέ στο επιλεγμένο εύρος.", true); return Promise.resolve(); }
		if (!isFinite(conf) || conf < 0 || conf > 1) { setFormMsg("Το confidence πρέπει να είναι 0–1.", true); return Promise.resolve(); }
		if (statusCache && statusCache.enabled === false) {
			setFormMsg("Το Online AI Batch είναι απενεργοποιημένο στο pod.", true);
			return Promise.resolve();
		}

		var maxPer = (statusCache && statusCache.max_files_per_request) || window.AnnoAiBatchApi.DEFAULT_MAX_FILES;
		setBusy(true);
		setFormMsg("Εκκίνηση…");
		$("aiBatchSuccess") && ($("aiBatchSuccess").hidden = true);
		$("aiBatchError") && ($("aiBatchError").hidden = true);
		renderProgress({ status: "uploading", progress: 0, stage: "uploading" });

		persistOptionPrefs();
		return readPreJson().then(function (pre) {
			var excl = excludedList();
			var opts = readJobOptions();
			return ensureApi().runJobPipeline({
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
					if (stage === "create") setFormMsg("Δημιουργία εργασίας…");
					else if (stage === "upload") setFormMsg("Ανέβασμα καρέ…");
					else if (stage === "start") setFormMsg("Εκκίνηση στο pod…");
				},
				onProgress: function (p) {
					var el = $("aiBatchUploadMsg");
					if (el) el.textContent = (p.uploaded || 0) + " / " + (p.total || 0) + " καρέ";
					renderProgress({
						status: "uploading",
						stage: "uploading",
						progress: p.total ? Math.round(100 * (p.uploaded || 0) / p.total) : 0,
						uploaded_frames: p.uploaded,
						frames_total: p.total
					});
				}
			});
		}).then(function (created) {
			var id = created.job_id || created.id;
			var el = $("aiBatchUploadMsg");
			if (el) el.textContent = "";
			return watchJob(id).then(function () { return loadRecentJobs(); });
		}, function (e) {
			setBusy(false);
			setFormMsg(e.message || String(e), true);
		});
	}
	function cancelJob(id) {
		id = id || activeJobId;
		if (!id) return Promise.resolve();
		setFormMsg("Ακύρωση…");
		return ensureApi().cancelJob(id).then(function () {
			setFormMsg("Αίτημα ακύρωσης στάλθηκε.");
			return loadRecentJobs();
		}, function (e) {
			setFormMsg(e.message || String(e), true);
		});
	}
	function continueJob(id) {
		if (!id) return Promise.resolve();
		setFormMsg("Συνέχεια παρά τον προέλεγχο…");
		return ensureApi().continueJob(id).then(function () {
			setFormMsg("Η εργασία συνεχίζει.");
			return watchJob(id).then(function () { return loadRecentJobs(); });
		}, function (e) {
			setFormMsg(e.message || String(e), true);
		});
	}
	function downloadJob(id) {
		setFormMsg("Λήψη…");
		return ensureApi().getResult(id).then(function (res) {
			return res.blob().then(function (blob) {
				var cd = res.headers.get("Content-Disposition") || "";
				var m = /filename="?([^";]+)"?/i.exec(cd);
				var name = (m && m[1]) || (id + "_ai.json");
				var url = URL.createObjectURL(blob);
				var a = document.createElement("a");
				a.href = url;
				a.download = name;
				document.body.appendChild(a);
				a.click();
				a.remove();
				setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
				setFormMsg("Κατέβηκε: " + name, false);
			});
		}, function (e) {
			setFormMsg(e.message || String(e), true);
		});
	}
	function deleteJob(id) {
		if (!id) return Promise.resolve();
		if (!confirm("Διαγραφή εργασίας " + id + ";")) return Promise.resolve();
		return ensureApi().deleteJob(id).then(function () {
			setFormMsg("Διαγράφηκε.", false);
			if (activeJobId === id) {
				activeJobId = null;
				setBusy(false);
				stopPoll();
			}
			return loadRecentJobs();
		}, function (e) {
			setFormMsg(e.message || String(e), true);
		});
	}

	/* ---- Auto-Brief (pod-stored) ---- */
	function selectedBriefFamily() {
		return ($("aiBriefFamily") && $("aiBriefFamily").value) || "";
	}
	function selectedRunFamily() {
		return ($("aiBatchFamily") && $("aiBatchFamily").value) || "";
	}
	function editorValue() {
		return $("aiBriefEditor") ? $("aiBriefEditor").value : "";
	}
	function briefIsDirty() {
		return !!briefContentReady && briefLoadedFamily != null && editorValue() !== briefBaseline;
	}
	function clearBriefEditorState() {
		briefLoadedFamily = null;
		briefBaseline = "";
		briefContentReady = false;
		if ($("aiBriefEditor")) $("aiBriefEditor").value = "";
	}
	function markBriefLoaded(family, content) {
		briefLoadedFamily = family || null;
		briefBaseline = content != null ? String(content) : "";
		briefContentReady = !!family;
		if ($("aiBriefEditor") && content != null) $("aiBriefEditor").value = String(content);
		syncBriefActionButtons();
	}
	function syncBriefActionButtons() {
		var family = selectedBriefFamily();
		var updating = !!activeBriefJobId;
		var canEdit = !!family && briefContentReady && briefLoadedFamily === family && !updating;
		if ($("aiBriefUpdate")) $("aiBriefUpdate").disabled = !family || updating;
		if ($("aiBriefSave")) $("aiBriefSave").disabled = !canEdit;
		if ($("aiBriefReload")) $("aiBriefReload").disabled = !family || updating;
	}
	function setBriefMsg(text, isErr) {
		var el = $("aiBriefMsg");
		if (!el) return;
		el.textContent = text || "";
		el.classList.toggle("bad", !!isErr);
		el.classList.toggle("ok", !!text && !isErr);
	}
	function setBriefSaveMsg(text, isErr) {
		var el = $("aiBriefSaveMsg");
		if (!el) return;
		el.textContent = text || "";
		el.classList.toggle("bad", !!isErr);
		el.classList.toggle("ok", !!text && !isErr);
	}
	function setBriefPill(cls, text) {
		var pill = $("aiBriefStatusPill");
		if (!pill) return;
		pill.className = "aiBatchPill " + cls;
		pill.textContent = text;
	}
	function stopBriefPoll() {
		if (briefPollTimer) {
			clearInterval(briefPollTimer);
			briefPollTimer = null;
		}
	}
	function setBriefBusy(running) {
		if (running) {
			if ($("aiBriefUpdate")) $("aiBriefUpdate").disabled = true;
			if ($("aiBriefSave")) $("aiBriefSave").disabled = true;
			if ($("aiBriefReload")) $("aiBriefReload").disabled = true;
		} else {
			syncBriefActionButtons();
		}
	}
	function renderBriefProgress(st) {
		var pct = Math.max(0, Math.min(100, Number(st && st.progress) || 0));
		if (st && st.status === "done") pct = 100;
		var stageEl = $("aiBriefStage");
		var pctEl = $("aiBriefPct");
		var fill = $("aiBriefBarFill");
		var bar = fill && fill.parentElement;
		var wrap = $("aiBriefProgressWrap");
		if (wrap) wrap.hidden = false;
		var stageTxt = "—";
		if (st) {
			if (st.stage) stageTxt = String(st.stage);
			else if (st.status === "done") stageTxt = "Ολοκληρώθηκε";
			else if (st.status === "error") stageTxt = "Σφάλμα";
			else if (st.status === "running") stageTxt = "Ενημέρωση…";
			else stageTxt = String(st.status || "—");
		}
		if (stageEl) stageEl.textContent = stageTxt;
		if (pctEl) pctEl.textContent = Math.round(pct) + "%";
		if (fill) fill.style.width = pct + "%";
		if (bar) {
			bar.classList.toggle("isDone", !!(st && st.status === "done"));
			bar.classList.toggle("isError", !!(st && st.status === "error"));
		}
	}
	function formatSummary(s) {
		if (s == null) return "";
		if (typeof s === "string") return s;
		if (s.text != null) return String(s.text);
		if (s.message != null) return String(s.message);
		try { return JSON.stringify(s); } catch (e) { return String(s); }
	}
	function applyBriefPayload(d, opts) {
		opts = opts || {};
		var family = opts.family || (d && d.family) || selectedBriefFamily();
		if (!d) {
			setBriefPill("badge-idle", "Brief: —");
			return;
		}
		var exists = d.exists === true || (d.exists == null && d.content != null && String(d.content).length > 0);
		if (exists) {
			var chars = d.chars != null ? d.chars : (d.content != null ? String(d.content).length : 0);
			var lines = d.lines != null ? (" · " + d.lines + " γραμμές") : "";
			var updated = d.updated_at ? (" · " + String(d.updated_at).replace("T", " ").replace(/Z$/, "")) : "";
			setBriefPill("badge-ok", "Brief ενεργό (" + chars + " χαρακτήρες" + lines + updated + ")");
		} else if (d.exists === false) {
			setBriefPill("badge-warn", "Χωρίς brief ακόμα");
		} else {
			setBriefPill("badge-idle", "Brief: —");
		}
		if (!opts.skipEditor && opts.fillEditor !== false) {
			markBriefLoaded(family, d.content != null ? String(d.content) : "");
		} else if (opts.skipEditor && family) {
			briefLoadedFamily = family;
			briefBaseline = editorValue();
			briefContentReady = true;
			syncBriefActionButtons();
		}
		if (opts.summary != null) {
			var sumEl = $("aiBriefSummary");
			if (sumEl) {
				sumEl.textContent = formatSummary(opts.summary);
				sumEl.hidden = !sumEl.textContent;
			}
		}
	}
	function loadBriefStatus(opts) {
		opts = opts || {};
		var family = selectedBriefFamily();
		if (!family) {
			setBriefPill("badge-idle", "Brief: επίλεξε family");
			clearBriefEditorState();
			syncBriefActionButtons();
			return Promise.resolve(null);
		}
		var gen = ++briefFetchGen;
		briefContentReady = false;
		syncBriefActionButtons();
		setBriefPill("badge-idle", "Brief: φόρτωση…");
		if (opts.fillEditor !== false && $("aiBriefEditor")) $("aiBriefEditor").value = "";
		return ensureApi().brief(family).then(function (d) {
			if (gen !== briefFetchGen || selectedBriefFamily() !== family) return null;
			applyBriefPayload(d, { fillEditor: opts.fillEditor !== false, family: family });
			return d;
		}, function (e) {
			if (gen !== briefFetchGen || selectedBriefFamily() !== family) return null;
			setBriefPill("badge-bad", "Brief: αδυναμία φόρτωσης");
			clearBriefEditorState();
			syncBriefActionButtons();
			if (opts.showErr) setBriefMsg(e.message || String(e), true);
			return null;
		});
	}
	function refreshRunBriefHint() {
		var el = $("aiBatchRunBriefHint");
		var family = selectedRunFamily();
		var gen;
		if (!el) return Promise.resolve(null);
		el.classList.remove("is-ok", "is-warn");
		if (!family) {
			el.textContent = "—";
			return Promise.resolve(null);
		}
		gen = ++runBriefFetchGen;
		el.textContent = "Έλεγχος Auto-Brief…";
		return ensureApi().brief(family).then(function (d) {
			var hint;
			if (gen !== runBriefFetchGen || selectedRunFamily() !== family) return null;
			hint = window.AnnoAiBatchApi && window.AnnoAiBatchApi.formatRunBriefHint
				? window.AnnoAiBatchApi.formatRunBriefHint(d)
				: { text: "—", kind: "idle" };
			el.textContent = hint.text;
			if (hint.kind === "ok") el.classList.add("is-ok");
			if (hint.kind === "warn") el.classList.add("is-warn");
			return d;
		}, function () {
			if (gen !== runBriefFetchGen || selectedRunFamily() !== family) return null;
			el.textContent = "—";
			return null;
		});
	}
	function confirmDiscardBriefEdits() {
		if (!briefIsDirty()) return true;
		return window.confirm("Υπάρχουν μη αποθηκευμένες αλλαγές στο brief. Να απορριφθούν;");
	}
	function onBriefFamilyChange() {
		if (!confirmDiscardBriefEdits()) {
			if ($("aiBriefFamily") && briefLoadedFamily) $("aiBriefFamily").value = briefLoadedFamily;
			return;
		}
		setBriefSaveMsg("");
		setBriefMsg("");
		clearBriefEditorState();
		refreshBriefJobOptions();
		loadBriefStatus({ fillEditor: true }).catch(function () {});
	}
	function refreshBriefJobOptions() {
		var sel = $("aiBriefJobId");
		if (!sel) return Promise.resolve();
		var family = selectedBriefFamily();
		var prev = sel.value;
		var jobs = (jobsCache || []).filter(function (j) {
			return (!family || j.family === family) && (j.status === "done");
		});
		sel.innerHTML = '<option value="">— χωρίς job_id —</option>' + jobs.map(function (j) {
			var id = j.job_id || j.id;
			var label = id + (j.cluster_name ? (" · " + j.cluster_name) : "");
			return '<option value="' + esc(id) + '">' + esc(label) + "</option>";
		}).join("");
		if (prev) sel.value = prev;
		return Promise.resolve();
	}
	function watchBriefJob(jobId, family) {
		activeBriefJobId = jobId;
		activeBriefJobFamily = family || selectedBriefFamily();
		setBriefBusy(true);
		setBriefMsg("Job " + jobId + "…");
		stopBriefPoll();
		function tick() {
			return ensureApi().briefStatus(jobId).then(function (st) {
				var stFamily = st.family || activeBriefJobFamily;
				renderBriefProgress(st);
				if (st.status === "done" || st.status === "error") {
					stopBriefPoll();
					activeBriefJobId = null;
					activeBriefJobFamily = null;
					setBriefBusy(false);
					if (st.status === "done") {
						setBriefMsg("Το brief ενημερώθηκε.", false);
						/* Never fill editor for a different family than currently selected. */
						if (stFamily && selectedBriefFamily() === stFamily) {
							applyBriefPayload({
								exists: true,
								family: stFamily,
								content: st.content,
								chars: st.chars != null ? st.chars : (st.content != null ? String(st.content).length : 0),
								lines: st.lines,
								updated_at: st.updated_at
							}, {
								fillEditor: true,
								family: stFamily,
								summary: st.summary != null ? st.summary : "Το brief ενημερώθηκε."
							});
						} else {
							setBriefPill("badge-ok", "Brief ενημερώθηκε για " + (stFamily || "family"));
						}
						refreshBriefsIndex().then(function () {
							refreshBriefFamilyMarks();
							if (stFamily && selectedRunFamily() === stFamily) refreshRunBriefHint();
						}).catch(function () {});
					} else {
						setBriefMsg(st.error || "Σφάλμα ενημέρωσης brief.", true);
						var errEl = $("aiBriefSummary");
						if (errEl) {
							errEl.hidden = true;
							errEl.textContent = "";
						}
					}
				}
			}, function (e) {
				setBriefMsg(e.message || String(e), true);
			});
		}
		renderBriefProgress({ status: "running", progress: 0, stage: "Εκκίνηση…" });
		return tick().then(function () {
			if (activeBriefJobId === jobId) {
				briefPollTimer = setInterval(function () {
					if (activeBriefJobId !== jobId) { stopBriefPoll(); return; }
					tick();
				}, POLL_MS);
			}
		});
	}
	function readFileAsText(file) {
		return new Promise(function (resolve, reject) {
			var r = new FileReader();
			r.onload = function () { resolve(String(r.result || "")); };
			r.onerror = function () { reject(r.error || new Error("Αδυναμία ανάγνωσης αρχείου")); };
			r.readAsText(file);
		});
	}
	function setBriefFramesHint(text, isSample) {
		var el = $("aiBriefFramesHint");
		if (!el) return;
		el.textContent = text || "";
		el.classList.toggle("is-sample", !!isSample && !!text);
	}
	function refreshBriefFramesHint() {
		var jsonInput = $("aiBriefJsonFile");
		var framesInput = $("aiBriefFrames");
		var jsonFile = jsonInput && jsonInput.files && jsonInput.files[0];
		var frameFiles = framesInput && framesInput.files ? Array.prototype.slice.call(framesInput.files) : [];
		var api = ensureApi();
		var images = api.filterImageFiles ? api.filterImageFiles(frameFiles) : frameFiles.filter(function (f) {
			return api.isImageFile(f);
		});
		if (!images.length) {
			setBriefFramesHint("");
			return Promise.resolve(null);
		}
		function apply(sample) {
			if (!sample) {
				setBriefFramesHint("");
				return null;
			}
			setBriefFramesHint(sample.note || "", !!sample.truncated);
			return sample;
		}
		if (!window.AnnoAiBatchApi || !window.AnnoAiBatchApi.selectBriefSampleFrames) {
			setBriefFramesHint("");
			return Promise.resolve(null);
		}
		if (!jsonFile) {
			return Promise.resolve(apply(window.AnnoAiBatchApi.selectBriefSampleFrames(images, null)));
		}
		return readFileAsText(jsonFile).then(function (txt) {
			return apply(window.AnnoAiBatchApi.selectBriefSampleFrames(images, txt));
		}, function () {
			return apply(window.AnnoAiBatchApi.selectBriefSampleFrames(images, null));
		});
	}
	function startBriefUpdate() {
		var family = selectedBriefFamily();
		var jsonInput = $("aiBriefJsonFile");
		var framesInput = $("aiBriefFrames");
		var jobSel = $("aiBriefJobId");
		var jsonFile = jsonInput && jsonInput.files && jsonInput.files[0];
		var frameFiles = framesInput && framesInput.files ? Array.prototype.slice.call(framesInput.files) : [];
		if (!family) { setBriefMsg("Επίλεξε family.", true); return Promise.resolve(); }
		if (!jsonFile) { setBriefMsg("Δώσε διορθωμένο .json.", true); return Promise.resolve(); }

		var sumEl = $("aiBriefSummary");
		if (sumEl) { sumEl.hidden = true; sumEl.textContent = ""; }
		setBriefBusy(true);
		setBriefMsg("Εκκίνηση ενημέρωσης…");

		return readFileAsText(jsonFile).then(function (jsonText) {
			var api = ensureApi();
			var images = api.filterImageFiles ? api.filterImageFiles(frameFiles) : frameFiles.filter(function (f) {
				return api.isImageFile(f);
			});
			var sample = window.AnnoAiBatchApi.selectBriefSampleFrames
				? window.AnnoAiBatchApi.selectBriefSampleFrames(images, jsonText)
				: { files: images, note: "", truncated: false };
			var picked = sample.files || [];
			var fd = new FormData();
			var i;
			setBriefFramesHint(sample.note || "", !!sample.truncated);
			fd.append("family", family);
			fd.append("json_file", jsonFile, jsonFile.name || "corrected.json");
			if (jobSel && jobSel.value) fd.append("job_id", jobSel.value);
			for (i = 0; i < picked.length; i++) {
				fd.append("frames", picked[i], picked[i].name);
			}
			if (sample.truncated) {
				setBriefMsg(sample.note + "…", false);
			}
			return api.updateBrief(fd).then(function (r) {
				var id = r.job_id || r.id;
				if (!id) throw new Error("Το pod δεν επέστρεψε job_id");
				return watchBriefJob(id, family);
			});
		}).then(null, function (e) {
			activeBriefJobId = null;
			activeBriefJobFamily = null;
			setBriefBusy(false);
			setBriefMsg(e.message || String(e), true);
		});
	}
	function saveBrief() {
		var family = selectedBriefFamily();
		var content = editorValue();
		if (!family) { setBriefSaveMsg("Επίλεξε family.", true); return Promise.resolve(); }
		if (!briefContentReady || briefLoadedFamily !== family) {
			setBriefSaveMsg("Περίμενε να φορτωθεί το brief του family.", true);
			return Promise.resolve();
		}
		setBriefSaveMsg("Αποθήκευση…");
		return ensureApi().putBrief(family, content).then(function (d) {
			if (selectedBriefFamily() !== family) return;
			setBriefSaveMsg("Αποθηκεύτηκε.");
			briefBaseline = content;
			briefLoadedFamily = family;
			briefContentReady = true;
			applyBriefPayload(d && d.exists != null ? Object.assign({}, d, { family: family }) : {
				exists: true,
				family: family,
				chars: content.length,
				content: content,
				lines: String(content).split(/\n/).length,
				updated_at: d && d.updated_at
			}, { skipEditor: true, family: family });
			if (selectedRunFamily() === family) refreshRunBriefHint();
			refreshBriefsIndex().then(function () { refreshBriefFamilyMarks(); }).catch(function () {});
			setTimeout(function () {
				var el = $("aiBriefSaveMsg");
				if (el && el.textContent === "Αποθηκεύτηκε.") setBriefSaveMsg("");
			}, 2500);
		}, function (e) {
			setBriefSaveMsg(e.message || String(e), true);
		});
	}
	function readLsBool(key, fallback) {
		try {
			var v = localStorage.getItem(key);
			if (v == null) return fallback;
			return v === "1" || v === "true";
		} catch (e) { return fallback; }
	}
	function writeLsBool(key, val) {
		try { localStorage.setItem(key, val ? "1" : "0"); } catch (e) {}
	}
	function setPanelCollapsed(panel, collapsed) {
		var key = panel && panel.getAttribute("data-collapse-key");
		var toggle = panel && panel.querySelector(".aiPanelCollapseToggle");
		var body = panel && panel.querySelector(".aiPanelCollapseBody");
		if (!panel || !toggle || !body) return;
		panel.classList.toggle("is-collapsed", !!collapsed);
		body.hidden = !!collapsed;
		toggle.setAttribute("aria-expanded", collapsed ? "false" : "true");
		if (key === "run") writeLsBool(LS_RUN_PANEL, !collapsed);
		if (key === "brief") writeLsBool(LS_BRIEF_PANEL, !collapsed);
	}
	function initCollapsiblePanels() {
		var runOpen = readLsBool(LS_RUN_PANEL, true);
		var briefOpen = readLsBool(LS_BRIEF_PANEL, false);
		var runPanel = $("aiBatchRunPanel");
		var briefPanel = $("aiBriefPanel");
		if (runPanel) setPanelCollapsed(runPanel, !runOpen);
		if (briefPanel) setPanelCollapsed(briefPanel, !briefOpen);
		[runPanel, briefPanel].forEach(function (panel) {
			if (!panel) return;
			var toggle = panel.querySelector(".aiPanelCollapseToggle");
			if (!toggle || toggle.getAttribute("data-bound") === "1") return;
			toggle.setAttribute("data-bound", "1");
			toggle.addEventListener("click", function () {
				setPanelCollapsed(panel, !panel.classList.contains("is-collapsed") ? true : false);
			});
		});
	}
	function bind() {
		if (bound) return;
		bound = true;
		initCollapsiblePanels();

		if ($("aiBatchHealthBtn")) $("aiBatchHealthBtn").addEventListener("click", function () {
			checkHealth().then(function (h) {
				if (h) loadRecentJobs().catch(function () {});
			});
		});
		if ($("aiBatchFamRefresh")) $("aiBatchFamRefresh").addEventListener("click", function () {
			loadFamilies().catch(function () {});
		});
		if ($("aiBatchFrames")) $("aiBatchFrames").addEventListener("change", onFramesPicked);
		if ($("aiBatchFrom")) {
			$("aiBatchFrom").addEventListener("input", onRangeInput);
			$("aiBatchFrom").addEventListener("change", onRangeInput);
		}
		if ($("aiBatchTo")) {
			$("aiBatchTo").addEventListener("input", onRangeInput);
			$("aiBatchTo").addEventListener("change", onRangeInput);
		}
		if ($("aiBatchRangeClear")) $("aiBatchRangeClear").addEventListener("click", resetRange);
		if ($("aiBatchClusterName")) {
			$("aiBatchClusterName").addEventListener("input", onClusterInput);
			$("aiBatchClusterName").addEventListener("change", onClusterInput);
		}
		if ($("aiBatchPresetsTxt")) $("aiBatchPresetsTxt").addEventListener("change", onPresetsTxtPicked);
		if ($("aiBatchPresetsClear")) $("aiBatchPresetsClear").addEventListener("click", function () { clearPresetsTxt(); });
		if ($("aiBatchExclusionAdd")) $("aiBatchExclusionAdd").addEventListener("click", addManualExclusion);
		if ($("aiBatchExclusionManual")) {
			$("aiBatchExclusionManual").addEventListener("keydown", function (e) {
				if (e.key === "Enter") {
					e.preventDefault();
					addManualExclusion();
				}
			});
		}
		if ($("aiBatchExclusionsList")) {
			$("aiBatchExclusionsList").addEventListener("change", function (e) {
				var t = e.target;
				if (!t || !t.getAttribute) return;
				var tok = t.getAttribute("data-excl");
				if (!tok) return;
				setExcluded(tok, !!t.checked);
			});
		}
		if ($("aiBatchExclusionTags")) {
			$("aiBatchExclusionTags").addEventListener("click", function (e) {
				var b = e.target.closest("[data-excl-remove]");
				if (!b) return;
				setExcluded(b.getAttribute("data-excl-remove"), false);
			});
		}
		if ($("aiBatchRun")) $("aiBatchRun").addEventListener("click", function () { startJob(); });
		if ($("aiBatchCancel")) $("aiBatchCancel").addEventListener("click", function () { cancelJob(); });
		if ($("aiBatchJobsRefresh")) $("aiBatchJobsRefresh").addEventListener("click", function () {
			loadRecentJobs().then(function () { return refreshBriefJobOptions(); }).catch(function () {});
		});
		if ($("aiBatchTriageOnly")) $("aiBatchTriageOnly").addEventListener("change", persistOptionPrefs);
		if ($("aiBatchPrecheck")) {
			$("aiBatchPrecheck").addEventListener("change", function () {
				syncPrecheckThreshEnabled();
				persistOptionPrefs();
			});
		}
		if ($("aiBatchPrecheckMinOk")) {
			$("aiBatchPrecheckMinOk").addEventListener("change", persistOptionPrefs);
			$("aiBatchPrecheckMinOk").addEventListener("input", persistOptionPrefs);
		}
		var famSel = $("aiBatchFamily");
		if (famSel) {
			famSel.addEventListener("change", function () {
				refreshRunBriefHint().catch(function () {});
			});
		}
		var briefFamSel = $("aiBriefFamily");
		if (briefFamSel) {
			briefFamSel.addEventListener("change", function () { onBriefFamilyChange(); });
		}
		applyOptionPrefs();
		syncFeatureOptions();
		renderPresetsUi();
		renderExclusionUi();
		syncBriefActionButtons();
		if ($("aiBriefUpdate")) $("aiBriefUpdate").addEventListener("click", function () { startBriefUpdate(); });
		if ($("aiBriefSave")) $("aiBriefSave").addEventListener("click", function () { saveBrief(); });
		if ($("aiBriefReload")) $("aiBriefReload").addEventListener("click", function () {
			if (!confirmDiscardBriefEdits()) return;
			setBriefSaveMsg("");
			loadBriefStatus({ fillEditor: true, showErr: true }).catch(function () {});
		});
		if ($("aiBriefFrames")) $("aiBriefFrames").addEventListener("change", function () {
			refreshBriefFramesHint().catch(function () {});
		});
		if ($("aiBriefJsonFile")) $("aiBriefJsonFile").addEventListener("change", function () {
			refreshBriefFramesHint().catch(function () {});
		});
		var tbl = $("aiBatchJobsTbl");
		if (tbl) {
			tbl.addEventListener("click", function (e) {
				var actBtn = e.target.closest("[data-ai-act]");
				if (actBtn) {
					var act = actBtn.getAttribute("data-ai-act");
					var jid = actBtn.getAttribute("data-ai-job-id");
					if (act === "cancel") cancelJob(jid);
					else if (act === "continue") continueJob(jid);
					else if (act === "download") downloadJob(jid);
					else if (act === "delete") deleteJob(jid);
					return;
				}
				var b = e.target.closest("[data-ai-job]");
				if (!b || b.getAttribute("data-ai-act")) return;
				var id = b.getAttribute("data-ai-job");
				if (id) watchJob(id);
			});
		}
	}
	function onShow() {
		panelVisible = true;
		bind();
		try { ensureApi(); } catch (e) { setFormMsg(e.message || String(e), true); }
		return Promise.all([
			checkHealth(),
			loadFamilies(),
			loadRecentJobs().then(function () { return refreshBriefJobOptions(); })
		]).then(function () {});
	}
	function onHide() {
		panelVisible = false;
		stopPoll();
		/* brief poll continues if an update is mid-flight */
	}

	window.AnnoAiBatch = {
		onShow: onShow,
		onHide: onHide,
		init: function (adminBridge) {
			bridge = adminBridge || bridge;
			api = null;
			bind();
		},
		_api: function () { return ensureApi(); },
		_setApi: function (a) { api = a; },
		_jobsCache: function () { return jobsCache; },
		_setStatusCache: function (st) { statusCache = st; },
		_lastFrames: function () { return lastFrames.slice(); },
		_slicedFrames: slicedFrames,
		_updateRangeUi: updateRangeUi,
		_currentRange: currentRange,
		_startJob: startJob
	};

	function tryInit() {
		if (window.AnnoAdminBridge) {
			bridge = window.AnnoAdminBridge;
			bind();
		}
	}
	if (document.readyState === "loading") {
		document.addEventListener("DOMContentLoaded", tryInit);
	} else {
		tryInit();
	}
})();
