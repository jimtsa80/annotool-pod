/* Shared pod /ai-batch/* client (anno-server >= 0.7.26).
 * Used by the annotator Online AI Batch panel and the Admin AI Batch tab.
 * Supports anno-server >= 0.7.29 presets_txt + excluded_labels on job create.
 */
(function (global) {
	"use strict";

	var DEFAULT_MAX_FILES = 200;
	var IMAGE_RE = /\.(jpe?g|png|webp|bmp|gif)$/i;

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
				return out;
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
				/* opts: { family, cluster_name, conf?, pre_json?, presets_txt?, excluded_labels?, files, maxPerRequest?, onProgress?, onStage? } */
				var self = this;
				var body = {
					family: opts.family,
					cluster_name: opts.cluster_name,
					conf: opts.conf != null ? opts.conf : 0.25
				};
				var excluded;
				if (opts.pre_json != null) body.pre_json = opts.pre_json;
				if (opts.presets_txt != null && String(opts.presets_txt).length) {
					body.presets_txt = String(opts.presets_txt);
				}
				excluded = normalizeExcludedLabels(opts.excluded_labels);
				if (excluded.length) body.excluded_labels = excluded;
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
		DEFAULT_MAX_FILES: DEFAULT_MAX_FILES,
		IMAGE_RE: IMAGE_RE
	};
})(typeof window !== "undefined" ? window : globalThis);
