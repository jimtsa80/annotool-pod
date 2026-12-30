/* Shared pod /ai-batch/* client (anno-server >= 0.7.26).
 * Used by the annotator Online AI Batch panel and the Admin AI Batch tab.
 * Supports anno-server >= 0.7.29 presets_txt + excluded_labels on job create.
 * Supports anno-server >= 0.7.33 triage_only + precheck (feature-gated via status.features).
 */
(function (global) {
	"use strict";

	var DEFAULT_MAX_FILES = 200;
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
		FEATURE_TRIAGE_ONLY: FEATURE_TRIAGE_ONLY,
		FEATURE_PRECHECK: FEATURE_PRECHECK,
		DEFAULT_PRECHECK_MIN_OK: DEFAULT_PRECHECK_MIN_OK,
		DEFAULT_MAX_FILES: DEFAULT_MAX_FILES,
		IMAGE_RE: IMAGE_RE
	};
})(typeof window !== "undefined" ? window : globalThis);
