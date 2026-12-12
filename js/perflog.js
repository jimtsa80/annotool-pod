/* annotool client timing + slow-event shipper.
 *
 * Full local log (wraps frame turns, detailed fetch kinds, …):
 *   Switch on:   ?perf=1  (remembered in localStorage)  or  localStorage.setItem("annotool.perf","1")
 *   Switch off:  ?perf=0  or  localStorage.removeItem("annotool.perf")
 *   Console:     AnnoPerf.summary() / AnnoPerf.export() / AnnoPerf.download() / AnnoPerf.clear()
 *
 * Always on (lightweight): longtask observer, health snapshots (incl. fetch_p95_ms from a
 * tiny rolling window of server fetch RTTs, excluding /client-perf), and AnnoPerf.mark()/time()
 * for slow work (>200 ms). When server mode has a token, slow events are batched to
 * POST /client-perf (silent 404/network backoff; never blocks the UI).
 *
 * When ?perf=1 is off, tool functions are NOT wrapped — only the light observers,
 * fetch RTT window, and mark()/time() path run.
 */
(function () {
	"use strict";
	var KEY = "annotool.perf", MAX = 5000, SLOW_MS = 200, CLIENT_VERSION = "46";
	var URL_KEY = "annotool.server.url", TOKEN_KEY = "annotool.server.token";
	var USER_KEY = "annotool.server.user", MODE_KEY = "annotool.server.mode";
	var DEFAULT_URL = /\.github\.io$/.test(location.hostname) ? "https://09u3eun0nejfkv-8000.proxy.runpod.net" : "http://127.0.0.1:8765";
	var FETCH_WIN = 48;
	var on = false;
	try {
		var m = /[?&]perf=([^&#]*)/.exec(location.search || "");
		if (m) {
			if (m[1] === "0" || m[1] === "off" || m[1] === "false") localStorage.removeItem(KEY);
			else localStorage.setItem(KEY, "1");
		}
		on = localStorage.getItem(KEY) === "1";
	} catch (e) { on = false; }

	var events = [], t0 = performance.now(), wall0 = Date.now();
	var shipQueue = [], shipTimer = null, shipBackoff = 0, shipDisabled = false, shipInflight = false;
	var MAX_SHIP_BATCH = 40, MAX_SHIP_QUEUE = 120, MAX_SHIP_BYTES = 48 * 1024;
	var fetchMs = [];

	function ls(key) {
		try { return localStorage.getItem(key); } catch (e) { return null; }
	}
	function baseUrl() {
		return String(ls(URL_KEY) || DEFAULT_URL || "").replace(/\/+$/, "");
	}
	function currentUser() {
		try {
			if (window.AnnoServer && typeof AnnoServer.state === "function") {
				var st = AnnoServer.state();
				if (st && st.user) return st.user.username || st.user.name || st.user.id || st.user;
			}
		} catch (e) {}
		try {
			var u = JSON.parse(ls(USER_KEY) || "null");
			if (u) return u.username || u.name || u.id || u;
		} catch (e2) {}
		try {
			if (typeof prefs !== "undefined" && prefs && prefs.AnnotatorName) return prefs.AnnotatorName;
		} catch (e3) {}
		return null;
	}
	function serverReady() {
		if (shipDisabled) return false;
		if (ls(MODE_KEY) !== "server") return false;
		if (!ls(TOKEN_KEY)) return false;
		if (!baseUrl()) return false;
		return true;
	}

	function pct(xs, p) {
		if (!xs.length) return null;
		var s = xs.slice().sort(function (a, b) { return a - b; });
		return Math.round(s[Math.min(s.length - 1, Math.round(p * (s.length - 1)))] * 10) / 10;
	}
	function summaryObj() {
		var by = {}, i;
		for (i = 0; i < events.length; i++) (by[events[i].kind] = by[events[i].kind] || []).push(events[i].ms);
		var out = {};
		Object.keys(by).forEach(function (k) {
			out[k] = { n: by[k].length, p50: pct(by[k], 0.5), p95: pct(by[k], 0.95), max: pct(by[k], 1) };
		});
		return out;
	}

	function toShipEvent(kind, name, durMs, meta) {
		var ev = {
			ts: Date.now(),
			kind: kind,
			name: name || kind,
			dur_ms: Math.round(durMs * 10) / 10
		};
		if (meta) ev.meta = meta;
		return ev;
	}

	function scheduleShip() {
		if (shipTimer || shipInflight || shipDisabled || !shipQueue.length) return;
		var delay = Math.max(4000, shipBackoff || 0);
		shipTimer = setTimeout(flushShip, delay);
	}

	function flushShip() {
		shipTimer = null;
		if (shipDisabled || shipInflight || !shipQueue.length || !serverReady()) return;
		var batch = shipQueue.splice(0, MAX_SHIP_BATCH);
		var payload = {
			user: currentUser(),
			client_version: CLIENT_VERSION,
			events: batch
		};
		var body;
		try { body = JSON.stringify(payload); } catch (e) { return; }
		while (body.length > MAX_SHIP_BYTES && batch.length > 1) {
			shipQueue.unshift(batch.pop());
			payload.events = batch;
			try { body = JSON.stringify(payload); } catch (e2) { break; }
		}
		var url = baseUrl() + "/client-perf";
		var token = ls(TOKEN_KEY) || "";
		var headers = { "Content-Type": "application/json" };
		if (token) headers.Authorization = "Bearer " + token;
		shipInflight = true;
		var p;
		try {
			p = fetch(url, { method: "POST", headers: headers, body: body, cache: "no-store", keepalive: true });
		} catch (e3) {
			shipInflight = false;
			shipBackoff = Math.min(60000, Math.max(5000, (shipBackoff || 2500) * 2));
			shipQueue = batch.concat(shipQueue).slice(0, MAX_SHIP_QUEUE);
			scheduleShip();
			return;
		}
		p.then(function (r) {
			shipInflight = false;
			if (r.status === 404 || r.status === 405 || r.status === 501) {
				shipDisabled = true;
				shipQueue.length = 0;
				return;
			}
			if (!r.ok) {
				shipBackoff = Math.min(60000, Math.max(5000, (shipBackoff || 2500) * 2));
				shipQueue = batch.concat(shipQueue).slice(0, MAX_SHIP_QUEUE);
				scheduleShip();
				return;
			}
			shipBackoff = 0;
			if (shipQueue.length) scheduleShip();
		}, function () {
			shipInflight = false;
			shipBackoff = Math.min(60000, Math.max(5000, (shipBackoff || 2500) * 2));
			shipQueue = batch.concat(shipQueue).slice(0, MAX_SHIP_QUEUE);
			scheduleShip();
		});
	}

	function enqueueShip(ev) {
		if (!serverReady()) return;
		shipQueue.push(ev);
		if (shipQueue.length > MAX_SHIP_QUEUE) shipQueue.splice(0, shipQueue.length - MAX_SHIP_QUEUE);
		scheduleShip();
	}

	function recLocal(kind, ms, extra) {
		if (!on) return;
		if (events.length >= MAX) events.shift();
		var e = { t: Math.round(performance.now() - t0), kind: kind, ms: Math.round(ms * 10) / 10 };
		if (extra) e.x = extra;
		events.push(e);
	}

	function mark(kind, name, durMs, meta) {
		var ms = +durMs || 0;
		var localKind = name && name !== kind ? (kind + ":" + name) : kind;
		if (on) recLocal(localKind, ms, meta || null);
		/* Health samples always ship when connected; other kinds only when slow. */
		if (kind === "health" || ms >= SLOW_MS) enqueueShip(toShipEvent(kind, name || kind, ms, meta || null));
	}

	function time(kind, name, fn, meta) {
		var start = performance.now(), result;
		try {
			result = fn();
		} finally {
			mark(kind, name, performance.now() - start, meta);
		}
		return result;
	}

	function countKeys(obj) {
		var n = 0, k;
		if (!obj) return 0;
		for (k in obj) if (Object.prototype.hasOwnProperty.call(obj, k)) n++;
		return n;
	}

	function approxAnnotationsBytes() {
		try {
			if (typeof window._annoBytesApprox === "number") return window._annoBytesApprox;
		} catch (e) {}
		try {
			var raw = ls("allAnnotations");
			if (raw) return raw.length;
		} catch (e2) {}
		try {
			if (typeof allAnnotations === "undefined" || !allAnnotations || !allAnnotations.images) return null;
			/* Cheap size estimate: avoid a full JSON.stringify on the timer path. */
			var images = allAnnotations.images, key, n = 0, boxes = 0, img;
			for (key in images) {
				if (!Object.prototype.hasOwnProperty.call(images, key) || !images[key]) continue;
				n++;
				img = images[key];
				boxes += (img.annotations && img.annotations.length) || 0;
			}
			return Math.round(n * 96 + boxes * 140);
		} catch (e3) { return null; }
	}

	function noteFetchRtt(ms) {
		if (!(ms >= 0) || !isFinite(ms)) return;
		fetchMs.push(Math.round(ms * 10) / 10);
		if (fetchMs.length > FETCH_WIN) fetchMs.shift();
	}
	function fetchP95Ms() {
		return pct(fetchMs, 0.95);
	}
	function isServerApiUrl(url) {
		if (!url || /\/client-perf\b/.test(url)) return false;
		return /\/(families|auth|health|admin)\b/.test(url);
	}
	function fetchKindOf(method, url) {
		var u = String(url || "").split("?")[0];
		if (/\/status$/.test(u)) return "status_poll";
		if (/\/decisions$/.test(u) && method === "POST") return "decisions_flush";
		if (/\/frames\/check$/.test(u)) return "upload_check";
		if (/\/frames$/.test(u) && method === "POST") return "upload";
		if (/\/predictions$/.test(u)) return "predictions";
		if (/\/predict$/.test(u)) return "predict";
		if (/\/client-perf$/.test(u)) return "client_perf";
		return "other_api";
	}

	function healthSnapshot() {
		var meta = {
			objects: null,
			groups: null,
			annotated: null,
			im_indices: null,
			imIndices: null,
			ann_bytes: null,
			ann_kb: null,
			heap: null,
			heap_bytes: null,
			heap_mb: null,
			fetch_p95_ms: null
		};
		try {
			if (typeof brd !== "undefined" && brd) {
				meta.objects = brd.objectsList ? brd.objectsList.length : null;
				meta.groups = brd.groups ? countKeys(brd.groups) : null;
			}
		} catch (e) {}
		try {
			if (typeof allAnnotations !== "undefined" && allAnnotations && allAnnotations.images) {
				var images = allAnnotations.images, n = 0, key;
				for (key in images) {
					if (!Object.prototype.hasOwnProperty.call(images, key) || !images[key]) continue;
					if (images[key].annotations && images[key].annotations.length) n++;
				}
				meta.annotated = n;
			}
		} catch (e2) {}
		try {
			var nIdx = (typeof imIndices !== "undefined" && imIndices) ? imIndices.length : null;
			meta.im_indices = nIdx;
			meta.imIndices = nIdx;
		} catch (e3) {}
		try {
			if (performance.memory && performance.memory.usedJSHeapSize) {
				meta.heap = performance.memory.usedJSHeapSize;
				meta.heap_bytes = meta.heap;
				meta.heap_mb = Math.round(meta.heap / 1048576 * 10) / 10;
			}
		} catch (e4) {}
		meta.fetch_p95_ms = fetchP95Ms();
		/* Avoid JSON.stringify every minute on the main path when not shipping/logging —
		   only measure size when we will keep the sample. */
		var keep = on || serverReady();
		if (keep) {
			meta.ann_bytes = approxAnnotationsBytes();
			if (meta.ann_bytes != null) meta.ann_kb = Math.round(meta.ann_bytes / 1024);
			mark("health", "session", 0, meta);
		}
		return meta;
	}

	function installFetchProbe() {
		var origFetch = window.fetch;
		if (typeof origFetch !== "function") return;
		window.fetch = function (input, init) {
			var url = typeof input === "string" ? input : (input && input.url) || "";
			if (!isServerApiUrl(url)) return origFetch.apply(this, arguments);
			var method = ((init && init.method) || (input && input.method) || "GET").toUpperCase();
			var t = performance.now(), extra = null;
			if (on) {
				try {
					if (init && typeof init.body === "string" && /\/decisions/.test(url)) {
						var b = JSON.parse(init.body); extra = { items: (b.items || []).length, bytes: init.body.length };
					} else if (init && init.body && typeof FormData !== "undefined" && init.body instanceof FormData) {
						var n = 0, bytes = 0;
						init.body.forEach(function (v) { if (v && v.size !== undefined) { n++; bytes += v.size; } });
						extra = { items: n, bytes: bytes };
					}
				} catch (e) { extra = null; }
			}
			var p = origFetch.apply(this, arguments);
			var kind = on ? fetchKindOf(method, url) : null;
			try {
				p.then(function (r) {
					var ms = performance.now() - t;
					noteFetchRtt(ms);
					if (on) {
						var x = extra || {};
						x.status = r.status;
						recLocal(kind, ms, x);
					}
				}, function () {
					var ms = performance.now() - t;
					noteFetchRtt(ms);
					if (on) {
						var x = extra || {};
						x.status = 0;
						recLocal(kind, ms, x);
					}
				});
			} catch (e2) {}
			return p;
		};
	}

	function installLongTasks() {
		if (typeof PerformanceObserver !== "function") return;
		var obs;
		try {
			obs = new PerformanceObserver(function (list) {
				var entries = list.getEntries(), i, e;
				for (i = 0; i < entries.length; i++) {
					e = entries[i];
					mark("longtask", e.name || "longtask", e.duration, {
						start: Math.round(e.startTime)
					});
				}
			});
			obs.observe({ entryTypes: ["longtask"] });
		} catch (err) {
			try {
				obs = new PerformanceObserver(function (list) {
					var entries = list.getEntries(), i, e;
					for (i = 0; i < entries.length; i++) {
						e = entries[i];
						if (e.duration >= SLOW_MS) mark("longtask", e.name || e.entryType, e.duration, null);
					}
				});
				obs.observe({ type: "longtask", buffered: true });
			} catch (err2) {}
		}
	}

	function installHealth() {
		setInterval(healthSnapshot, 60000);
		setTimeout(healthSnapshot, 8000);
	}

	var api = {
		on: on,
		events: events,
		clientVersion: CLIENT_VERSION,
		mark: mark,
		time: time,
		health: healthSnapshot,
		shipNow: function () { if (shipTimer) { clearTimeout(shipTimer); shipTimer = null; } flushShip(); },
		export: function () {
			return {
				tool: "annotool",
				perf_log_version: 2,
				client_version: CLIENT_VERSION,
				started: new Date(wall0).toISOString(),
				exported: new Date().toISOString(),
				ua: navigator.userAgent,
				page: location.origin + location.pathname,
				summary: summaryObj(),
				events: events.slice(),
				health: healthSnapshot()
			};
		},
		summary: function () {
			var s = summaryObj();
			if (console.table) console.table(s);
			return s;
		},
		download: function () {
			var blob = new Blob([JSON.stringify(api.export(), null, 1)], { type: "application/json" });
			var a = document.createElement("a");
			a.href = URL.createObjectURL(blob);
			a.download = "annotool-perf-" + new Date().toISOString().replace(/[:.]/g, "-") + ".json";
			document.body.appendChild(a); a.click(); document.body.removeChild(a);
			setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
		},
		clear: function () { events.length = 0; fetchMs.length = 0; },
		enable: function () { try { localStorage.setItem(KEY, "1"); } catch (e) {} return "reload the page"; },
		disable: function () { try { localStorage.removeItem(KEY); } catch (e) {} return "reload the page"; },
		_shipQueue: shipQueue,
		_flushShip: flushShip,
		_serverReady: serverReady,
		_fetchMs: fetchMs,
		_noteFetchRtt: noteFetchRtt,
		fetchP95: fetchP95Ms
	};
	window.AnnoPerf = api;
	installFetchProbe();
	installLongTasks();
	installHealth();

	if (!on) return;

	/* ---- full instrumentation only when ?perf=1 (fetch RTT already installed above) ---- */
	function rec(kind, ms, extra) { recLocal(kind, ms, extra); }

	function install() {
		var turnStart = null;
		function wrap(name, fn) {
			var orig = window[name];
			if (typeof orig !== "function") return;
			window[name] = function () { return fn(orig, this, arguments); };
		}
		wrap("loadImg", function (orig, self, args) { turnStart = performance.now(); return orig.apply(self, args); });
		wrap("prepareChangeImg", function (orig, self, args) { var t = performance.now(); try { return orig.apply(self, args); } finally { rec("prepare", performance.now() - t); } });
		wrap("loadAnnotationImg", function (orig, self, args) { var t = performance.now(); try { return orig.apply(self, args); } finally { rec("load_ann", performance.now() - t); } });
		wrap("afterChangeImg", function (orig, self, args) {
			try { return orig.apply(self, args); }
			finally { if (turnStart !== null) { rec("frame_turn", performance.now() - turnStart, { idx: window.imIndex }); turnStart = null; } }
		});
		document.addEventListener("click", function (e) {
			var el = e.target && e.target.closest ? e.target.closest('[data-act="all"]') : null;
			if (!el) return;
			var t = performance.now();
			var boxes = (window.brd && brd.objectsList) ? brd.objectsList.length : null;
			requestAnimationFrame(function () { setTimeout(function () { rec("accept_all", performance.now() - t, { objects_after: boxes === null ? null : (brd.objectsList || []).length }); }, 0); });
		}, true);
	}
	if (document.readyState === "complete") install(); else window.addEventListener("load", install);
})();
