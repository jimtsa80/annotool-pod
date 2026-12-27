/* annotool admin — AI Batch tab (local runner on the annotator's PC) */
(function () {
	"use strict";

	var RUNNER_URL_KEY = "annotool.aiBatch.runnerUrl";
	var DEFAULT_RUNNER = "http://127.0.0.1:8765";
	var POLL_MS = 1500;
	var LOG_TAIL = 200;

	var bridge = null;
	var pollTimer = null;
	var activeJobId = null;
	var briefPollTimer = null;
	var activeBriefJobId = null;
	var briefFetchGen = 0;
	var bound = false;

	function $(id) { return document.getElementById(id); }
	function esc(s) {
		if (bridge && bridge.esc) return bridge.esc(s);
		return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
			return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
		});
	}
	function ls(k, v) {
		try {
			if (arguments.length === 1) return localStorage.getItem(k);
			if (v == null) localStorage.removeItem(k);
			else localStorage.setItem(k, v);
		} catch (e) {}
		return null;
	}
	function runnerBase() {
		var el = $("aiBatchRunnerUrl");
		var raw = (el && el.value.trim()) || ls(RUNNER_URL_KEY) || DEFAULT_RUNNER;
		return String(raw).replace(/\/+$/, "");
	}
	function persistRunnerUrl() {
		var el = $("aiBatchRunnerUrl");
		if (!el) return;
		var v = el.value.trim() || DEFAULT_RUNNER;
		el.value = v;
		ls(RUNNER_URL_KEY, v);
	}
	function runnerFetch(method, path, body) {
		var init = { method: method, cache: "no-store", headers: {} };
		if (body !== undefined) {
			init.headers["Content-Type"] = "application/json";
			init.body = JSON.stringify(body);
		}
		return fetch(runnerBase() + path, init).then(function (r) {
			return r.text().then(function (t) {
				var d;
				try { d = JSON.parse(t); } catch (e) { d = t; }
				if (!r.ok) {
					var msg = (d && (d.detail || d.error || d.message)) || t || ("HTTP " + r.status);
					throw new Error(typeof msg === "string" ? msg : JSON.stringify(msg));
				}
				return d;
			});
		});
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
		var runBtn = $("aiBatchRun");
		var cancelBtn = $("aiBatchCancel");
		if (runBtn) runBtn.disabled = !!running;
		if (cancelBtn) cancelBtn.disabled = !running;
	}
	function stopPoll() {
		if (pollTimer) {
			clearInterval(pollTimer);
			pollTimer = null;
		}
	}
	function stageLabel(job) {
		if (!job) return "—";
		if (job.stage_label) return String(job.stage_label);
		if (job.stage) return String(job.stage);
		if (job.status === "done") return "Ολοκληρώθηκε";
		if (job.status === "error") return "Σφάλμα";
		if (job.status === "canceled") return "Ακυρώθηκε";
		if (job.status === "queued") return "Σε ουρά…";
		if (job.status === "running") return "Εκτέλεση…";
		return String(job.status || "—");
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
			bar.classList.toggle("isError", !!(job && (job.status === "error" || job.status === "canceled")));
		}

		var logEl = $("aiBatchLog");
		if (logEl) {
			var logs = (job && job.logs) || [];
			if (!Array.isArray(logs)) logs = [];
			var tail = logs.length > LOG_TAIL ? logs.slice(-LOG_TAIL) : logs;
			var text = tail.map(function (line) {
				if (line == null) return "";
				if (typeof line === "string") return line;
				if (line.msg != null) return String(line.msg);
				if (line.text != null) return String(line.text);
				try { return JSON.stringify(line); } catch (e) { return String(line); }
			}).join("\n");
			var atBottom = (logEl.scrollTop + logEl.clientHeight) >= (logEl.scrollHeight - 24);
			logEl.textContent = text || "(χωρίς logs ακόμα)";
			if (atBottom) logEl.scrollTop = logEl.scrollHeight;
		}

		var okEl = $("aiBatchSuccess");
		var errEl = $("aiBatchError");
		if (okEl) okEl.hidden = true;
		if (errEl) errEl.hidden = true;

		if (job && job.status === "done") {
			var outs = (job.outputs) || {};
			var files = outs.json_files || outs.files || [];
			if (!Array.isArray(files)) files = [];
			var summary = outs.summary || {};
			var autoOk = summary.auto_ok != null ? summary.auto_ok : summary.autoOk;
			var needs = summary.needs_review != null ? summary.needs_review : summary.needsReview;
			var bits = ["Ολοκληρώθηκε με επιτυχία."];
			if (autoOk != null || needs != null) {
				bits.push("auto_ok: <b>" + esc(autoOk != null ? autoOk : "—") + "</b> · needs_review: <b>" + esc(needs != null ? needs : "—") + "</b>");
			}
			if (files.length) {
				bits.push("Αρχεία εξόδου:<br>" + files.map(function (p) {
					return "<code>" + esc(p) + "</code>";
				}).join("<br>"));
			}
			if (okEl) {
				okEl.innerHTML = bits.join("<br>");
				okEl.hidden = false;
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
	}
	function isActiveStatus(st) {
		return st === "queued" || st === "running";
	}
	function watchJob(jobId) {
		activeJobId = jobId;
		setBusy(true);
		setFormMsg("Job " + jobId + "…");
		stopPoll();
		function tick() {
			return runnerFetch("GET", "/jobs/" + encodeURIComponent(jobId)).then(function (job) {
				renderProgress(job);
				if (!isActiveStatus(job.status)) {
					stopPoll();
					setBusy(false);
					activeJobId = null;
					setFormMsg(job.status === "done" ? "Ολοκληρώθηκε." : (job.status === "canceled" ? "Ακυρώθηκε." : "Τελείωσε με σφάλμα."), job.status === "error");
					loadRecentJobs().catch(function () {});
				}
			}, function (e) {
				setFormMsg(e.message || String(e), true);
			});
		}
		return tick().then(function () {
			if (activeJobId === jobId) {
				pollTimer = setInterval(function () {
					if (activeJobId !== jobId) { stopPoll(); return; }
					tick();
				}, POLL_MS);
			}
		});
	}
	function checkHealth() {
		persistRunnerUrl();
		setPill("badge-idle", "Local Runner: Έλεγχος…", "");
		return runnerFetch("GET", "/health").then(function (h) {
			var gpu = h && (h.gpu != null ? h.gpu : h.GPU);
			var gpuTxt = gpu != null && gpu !== "" ? String(gpu) : "—";
			var keyHint = (h && h.has_gemini_key === false)
				? "Προσοχή: δεν βρέθηκε Gemini API key στο runner."
				: "";
			setPill("badge-ok", "Local Runner: Συνδεδεμένο (GPU: " + gpuTxt + ")", keyHint);
			loadBriefStatus({ fillEditor: true }).catch(function () {});
			return h;
		}, function () {
			setPill("badge-bad", "Local Runner: Κλειστό — τρέξε start_ai_runner.bat",
				"Δεν απαντάει το " + runnerBase());
			setBriefPill("badge-idle", "Brief: runner κλειστό");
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
	function loadFamilies() {
		var sel = $("aiBatchFamily");
		if (!sel || !bridge || !bridge.api) return Promise.resolve();
		var prev = sel.value;
		sel.disabled = true;
		return bridge.api("GET", "/admin/families").then(function (list) {
			var fams = Array.isArray(list) ? list : (list && list.families) || [];
			if (!fams.length) {
				sel.innerHTML = '<option value="">— κανένα family —</option>';
				return;
			}
			sel.innerHTML = fams.map(function (f) {
				var name = f.name || "";
				return '<option value="' + esc(name) + '">' + esc(familyLabel(f)) + "</option>";
			}).join("");
			if (prev && fams.some(function (f) { return f.name === prev; })) sel.value = prev;
		}, function (e) {
			sel.innerHTML = '<option value="">— σφάλμα φόρτωσης —</option>';
			if (bridge.fail) bridge.fail(e);
		}).then(function () {
			sel.disabled = false;
			return loadBriefStatus({ fillEditor: true });
		});
	}
	function normalizeJobs(payload) {
		if (Array.isArray(payload)) return payload;
		if (payload && Array.isArray(payload.jobs)) return payload.jobs;
		return [];
	}
	function statusClass(st) {
		st = String(st || "").toLowerCase();
		return "jobStatus " + st;
	}
	function loadRecentJobs() {
		var tbl = $("aiBatchJobsTbl");
		if (!tbl) return Promise.resolve();
		return runnerFetch("GET", "/jobs").then(function (payload) {
			var jobs = normalizeJobs(payload).slice().sort(function (a, b) {
				var ta = a.updated_at || a.created_at || a.started_at || "";
				var tb = b.updated_at || b.created_at || b.started_at || "";
				return String(tb).localeCompare(String(ta));
			}).slice(0, 20);
			if (!jobs.length) {
				tbl.innerHTML = '<tr><td class="hint">Καμία εκτέλεση ακόμα.</td></tr>';
				return;
			}
			var html = "<tr><th>Job</th><th>Κατάσταση</th><th>Stage</th><th>%</th><th>Family</th><th></th></tr>";
			jobs.forEach(function (j) {
				var id = j.job_id || j.id || "";
				var st = j.status || "—";
				var pct = j.progress != null ? Math.round(Number(j.progress) || 0) + "%" : "—";
				var fam = j.family || (j.request && j.request.family) || "—";
				html += "<tr>" +
					"<td><code>" + esc(id) + "</code></td>" +
					'<td><span class="' + statusClass(st) + '">' + esc(st) + "</span></td>" +
					"<td>" + esc(stageLabel(j)) + "</td>" +
					"<td>" + esc(pct) + "</td>" +
					"<td>" + esc(fam) + "</td>" +
					'<td><button type="button" data-ai-job="' + esc(id) + '">Παρακολούθηση</button></td>' +
					"</tr>";
			});
			tbl.innerHTML = html;

			var running = jobs.filter(function (j) { return isActiveStatus(j.status); })[0];
			if (running && !activeJobId) {
				var rid = running.job_id || running.id;
				if (rid) watchJob(rid);
			}
		}, function () {
			tbl.innerHTML = '<tr><td class="hint">Αδυναμία φόρτωσης jobs (έλεγξε το Local Runner).</td></tr>';
		});
	}
	function browse(kind, msgEl, opts) {
		opts = opts || {};
		var path = kind === "file" ? "/browse-file" : "/browse-folder";
		var setMsg = msgEl === "brief" ? setBriefMsg : setFormMsg;
		var body = {};
		if (opts.mode) body.mode = opts.mode;
		setMsg("Άνοιγμα διαλόγου…");
		return runnerFetch("POST", path, body).then(function (d) {
			var p = d && d.path;
			if (!p) throw new Error("Δεν επιλέχθηκε διαδρομή");
			setMsg("");
			return p;
		}, function (e) {
			setMsg(e.message || String(e), true);
			throw e;
		});
	}

	/* ---- Auto-Brief ---- */
	function selectedFamily() {
		return ($("aiBatchFamily") && $("aiBatchFamily").value) || "";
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
		var btn = $("aiBriefUpdate");
		if (btn) btn.disabled = !!running;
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
		if (!d) {
			setBriefPill("badge-idle", "Brief: —");
			return;
		}
		var exists = d.exists === true || (d.exists == null && d.content != null && String(d.content).length > 0);
		if (exists) {
			var chars = d.chars != null ? d.chars : (d.content != null ? String(d.content).length : 0);
			setBriefPill("badge-ok", "Brief ενεργό (" + chars + " χαρακτήρες)");
		} else if (d.exists === false) {
			setBriefPill("badge-warn", "Χωρίς brief ακόμα");
		} else {
			setBriefPill("badge-idle", "Brief: —");
		}
		var ed = $("aiBriefEditor");
		if (ed && !opts.skipEditor && opts.fillEditor !== false && d.content != null) {
			ed.value = String(d.content);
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
		var family = selectedFamily();
		if (!family) {
			setBriefPill("badge-idle", "Brief: επίλεξε family");
			if ($("aiBriefEditor") && opts.fillEditor !== false) $("aiBriefEditor").value = "";
			return Promise.resolve(null);
		}
		var gen = ++briefFetchGen;
		setBriefPill("badge-idle", "Brief: φόρτωση…");
		return runnerFetch("GET", "/api/brief?family=" + encodeURIComponent(family)).then(function (d) {
			if (gen !== briefFetchGen) return null;
			applyBriefPayload(d, { fillEditor: opts.fillEditor !== false });
			return d;
		}, function (e) {
			if (gen !== briefFetchGen) return null;
			setBriefPill("badge-bad", "Brief: αδυναμία φόρτωσης");
			if (opts.showErr) setBriefMsg(e.message || String(e), true);
			return null;
		});
	}
	function watchBriefJob(jobId) {
		activeBriefJobId = jobId;
		setBriefBusy(true);
		setBriefMsg("Job " + jobId + "…");
		stopBriefPoll();
		function tick() {
			return runnerFetch("GET", "/api/brief/status/" + encodeURIComponent(jobId)).then(function (st) {
				renderBriefProgress(st);
				if (st.status === "done" || st.status === "error") {
					stopBriefPoll();
					activeBriefJobId = null;
					setBriefBusy(false);
					if (st.status === "done") {
						setBriefMsg("Το brief ενημερώθηκε.", false);
						applyBriefPayload({
							exists: true,
							family: st.family,
							content: st.content,
							chars: st.chars != null ? st.chars : (st.content != null ? String(st.content).length : 0),
							lines: st.lines,
							updated_at: st.updated_at
						}, {
							fillEditor: true,
							summary: st.summary != null ? st.summary : "Το brief ενημερώθηκε."
						});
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
	function startBriefUpdate() {
		persistRunnerUrl();
		var family = selectedFamily();
		var jsonPath = ($("aiBriefJsonPath") && $("aiBriefJsonPath").value.trim()) || "";
		var imagesDir = ($("aiBriefImagesDir") && $("aiBriefImagesDir").value.trim()) || "";
		if (!family) { setBriefMsg("Επίλεξε family.", true); return Promise.resolve(); }
		if (!jsonPath) { setBriefMsg("Δώσε διαδρομή διορθωμένου .json.", true); return Promise.resolve(); }

		var sumEl = $("aiBriefSummary");
		if (sumEl) { sumEl.hidden = true; sumEl.textContent = ""; }
		setBriefBusy(true);
		setBriefMsg("Εκκίνηση ενημέρωσης…");
		return runnerFetch("POST", "/api/brief/update", {
			family: family,
			json_path: jsonPath,
			images_dir: imagesDir || null
		}).then(function (r) {
			var id = r.job_id || r.id;
			if (!id) throw new Error("Ο runner δεν επέστρεψε job_id");
			return watchBriefJob(id);
		}, function (e) {
			activeBriefJobId = null;
			setBriefBusy(false);
			setBriefMsg(e.message || String(e), true);
		});
	}
	function saveBrief() {
		persistRunnerUrl();
		var family = selectedFamily();
		var content = $("aiBriefEditor") ? $("aiBriefEditor").value : "";
		if (!family) { setBriefSaveMsg("Επίλεξε family.", true); return Promise.resolve(); }
		setBriefSaveMsg("Αποθήκευση…");
		return runnerFetch("PUT", "/api/brief", {
			family: family,
			content: content
		}).then(function (d) {
			setBriefSaveMsg("Αποθηκεύτηκε.");
			applyBriefPayload(d && d.exists != null ? d : {
				exists: true,
				chars: content.length,
				content: content
			}, { skipEditor: true });
			setTimeout(function () {
				var el = $("aiBriefSaveMsg");
				if (el && el.textContent === "Αποθηκεύτηκε.") setBriefSaveMsg("");
			}, 2500);
		}, function (e) {
			setBriefSaveMsg(e.message || String(e), true);
		});
	}
	function startJob() {
		persistRunnerUrl();
		var family = ($("aiBatchFamily") && $("aiBatchFamily").value) || "";
		var clusterDir = ($("aiBatchClusterDir") && $("aiBatchClusterDir").value.trim()) || "";
		var outDir = ($("aiBatchOutDir") && $("aiBatchOutDir").value.trim()) || "";
		var brief = ($("aiBatchBrief") && $("aiBatchBrief").value.trim()) || "";
		var preJson = ($("aiBatchPreJson") && $("aiBatchPreJson").value.trim()) || "";
		var model = ($("aiBatchModel") && $("aiBatchModel").value) || "gemini-3-flash-preview";
		var confRaw = $("aiBatchConf") && $("aiBatchConf").value;
		var conf = confRaw === "" || confRaw == null ? 0.25 : Number(confRaw);
		var dryRun = !!($("aiBatchDryRun") && $("aiBatchDryRun").checked);

		if (!family) { setFormMsg("Επίλεξε family.", true); return Promise.resolve(); }
		if (!clusterDir) { setFormMsg("Δώσε φάκελο clusters.", true); return Promise.resolve(); }
		if (!isFinite(conf) || conf < 0 || conf > 1) { setFormMsg("Το confidence πρέπει να είναι 0–1.", true); return Promise.resolve(); }
		if (!bridge) { setFormMsg("Admin bridge μη διαθέσιμο.", true); return Promise.resolve(); }

		var body = {
			cluster_dir: clusterDir,
			out_dir: outDir || null,
			family: family,
			pod_url: bridge.base(),
			pod_token: bridge.token(),
			brief: brief || null,
			model: model,
			conf: conf,
			dry_run: dryRun
		};
		if (preJson) body.pre_json = preJson;

		setBusy(true);
		setFormMsg("Εκκίνηση…");
		$("aiBatchSuccess") && ($("aiBatchSuccess").hidden = true);
		$("aiBatchError") && ($("aiBatchError").hidden = true);
		renderProgress({ status: "queued", progress: 0, stage_label: "Εκκίνηση…", logs: [] });

		return runnerFetch("POST", "/jobs", body).then(function (r) {
			var id = r.job_id || r.id;
			if (!id) throw new Error("Ο runner δεν επέστρεψε job_id");
			return watchJob(id).then(function () { return loadRecentJobs(); });
		}, function (e) {
			setBusy(false);
			setFormMsg(e.message || String(e), true);
		});
	}
	function cancelJob() {
		if (!activeJobId) return Promise.resolve();
		var id = activeJobId;
		setFormMsg("Ακύρωση…");
		return runnerFetch("POST", "/jobs/" + encodeURIComponent(id) + "/cancel", {}).then(function () {
			setFormMsg("Αίτημα ακύρωσης στάλθηκε.");
		}, function (e) {
			setFormMsg(e.message || String(e), true);
		});
	}
	function bind() {
		if (bound) return;
		bound = true;
		var urlEl = $("aiBatchRunnerUrl");
		if (urlEl && !urlEl.value) urlEl.value = ls(RUNNER_URL_KEY) || DEFAULT_RUNNER;

		if ($("aiBatchHealthBtn")) $("aiBatchHealthBtn").addEventListener("click", function () {
			checkHealth().then(function (h) {
				if (h) loadRecentJobs().catch(function () {});
			});
		});
		if (urlEl) {
			urlEl.addEventListener("change", persistRunnerUrl);
			urlEl.addEventListener("blur", persistRunnerUrl);
		}
		if ($("aiBatchFamRefresh")) $("aiBatchFamRefresh").addEventListener("click", function () {
			loadFamilies().catch(function () {});
		});
		if ($("aiBatchBrowseCluster")) $("aiBatchBrowseCluster").addEventListener("click", function () {
			browse("folder").then(function (p) { $("aiBatchClusterDir").value = p; }).catch(function () {});
		});
		if ($("aiBatchBrowseOut")) $("aiBatchBrowseOut").addEventListener("click", function () {
			browse("folder").then(function (p) { $("aiBatchOutDir").value = p; }).catch(function () {});
		});
		if ($("aiBatchBrowseBrief")) $("aiBatchBrowseBrief").addEventListener("click", function () {
			browse("file").then(function (p) { $("aiBatchBrief").value = p; }).catch(function () {});
		});
		if ($("aiBatchBrowsePreJson")) $("aiBatchBrowsePreJson").addEventListener("click", function () {
			browse("file", null, { mode: "json" }).then(function (p) {
				if ($("aiBatchPreJson")) $("aiBatchPreJson").value = p;
			}).catch(function () {});
		});
		if ($("aiBatchClearPreJson")) $("aiBatchClearPreJson").addEventListener("click", function () {
			if ($("aiBatchPreJson")) $("aiBatchPreJson").value = "";
			setFormMsg("");
		});
		if ($("aiBatchRun")) $("aiBatchRun").addEventListener("click", function () { startJob(); });
		if ($("aiBatchCancel")) $("aiBatchCancel").addEventListener("click", function () { cancelJob(); });
		if ($("aiBatchJobsRefresh")) $("aiBatchJobsRefresh").addEventListener("click", function () {
			loadRecentJobs().catch(function () {});
		});
		var famSel = $("aiBatchFamily");
		if (famSel) {
			famSel.addEventListener("change", function () {
				loadBriefStatus({ fillEditor: true }).catch(function () {});
			});
		}
		if ($("aiBriefBrowseJson")) $("aiBriefBrowseJson").addEventListener("click", function () {
			browse("file", "brief").then(function (p) { $("aiBriefJsonPath").value = p; }).catch(function () {});
		});
		if ($("aiBriefBrowseImages")) $("aiBriefBrowseImages").addEventListener("click", function () {
			browse("folder", "brief").then(function (p) { $("aiBriefImagesDir").value = p; }).catch(function () {});
		});
		if ($("aiBriefUpdate")) $("aiBriefUpdate").addEventListener("click", function () { startBriefUpdate(); });
		if ($("aiBriefSave")) $("aiBriefSave").addEventListener("click", function () { saveBrief(); });
		if ($("aiBriefReload")) $("aiBriefReload").addEventListener("click", function () {
			setBriefSaveMsg("");
			loadBriefStatus({ fillEditor: true, showErr: true }).catch(function () {});
		});
		var tbl = $("aiBatchJobsTbl");
		if (tbl) {
			tbl.addEventListener("click", function (e) {
				var b = e.target.closest("[data-ai-job]");
				if (!b) return;
				var id = b.getAttribute("data-ai-job");
				if (id) watchJob(id);
			});
		}
	}
	function onShow() {
		bind();
		persistRunnerUrl();
		return Promise.all([
			checkHealth(),
			loadFamilies(),
			loadRecentJobs()
		]).then(function () {});
	}
	function onHide() {
		/* keep polling a running job so progress continues while browsing other tabs */
	}

	window.AnnoAiBatch = {
		onShow: onShow,
		onHide: onHide,
		init: function (adminBridge) {
			bridge = adminBridge || bridge;
			bind();
		}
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
