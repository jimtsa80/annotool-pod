/* annotool client timing log. OFF by default. Nothing is posted anywhere; data stays in this tab.
 *
 * Switch on:   open the tool with  ?perf=1   (remembered in localStorage)   or   localStorage.setItem("annotool.perf","1")
 * Switch off:  ?perf=0   or   localStorage.removeItem("annotool.perf")
 * Console:     AnnoPerf.summary()   table of p50/p95/max per kind
 *              AnnoPerf.export()    the full JSON object      AnnoPerf.download()  saves annotool-perf-<time>.json
 *              AnnoPerf.clear()
 * When off, this file only defines a stub AnnoPerf: no function of the tool is wrapped, fetch is untouched.
 * When on it wraps loadImg/prepareChangeImg/afterChangeImg/loadAnnotationImg and window.fetch (pass-through) and
 * listens (capture) for the "Όλες" button. Kinds:
 *   frame_turn    loadImg(a) -> end of afterChangeImg (includes image decode wait)
 *   prepare       prepareChangeImg (store + highlight of the frame we leave)
 *   load_ann      loadAnnotationImg (draw the new frame's boxes)
 *   accept_all    click on "Όλες" -> next paint
 *   status_poll   GET .../status          decisions_flush  POST .../decisions (extra.items = batch size)
 *   upload        POST .../frames (extra.items = files, bytes)   upload_check  POST .../frames/check
 *   predictions / predict / other_api
 */
(function () {
	"use strict";
	var KEY = "annotool.perf", MAX = 5000;
	var on = false;
	try {
		var m = /[?&]perf=([^&#]*)/.exec(location.search || "");
		if (m) {
			if (m[1] === "0" || m[1] === "off" || m[1] === "false") localStorage.removeItem(KEY);
			else localStorage.setItem(KEY, "1");
		}
		on = localStorage.getItem(KEY) === "1";
	} catch (e) { on = false; }

	var stub = { on: false, enable: function () { try { localStorage.setItem(KEY, "1"); } catch (e) {} return "reload the page"; }, disable: function () { try { localStorage.removeItem(KEY); } catch (e) {} return "reload the page"; } };
	if (!on) { window.AnnoPerf = stub; return; }

	var events = [], t0 = performance.now(), wall0 = Date.now();
	function rec(kind, ms, extra) {
		if (events.length >= MAX) events.shift();
		var e = { t: Math.round(performance.now() - t0), kind: kind, ms: Math.round(ms * 10) / 10 };
		if (extra) e.x = extra;
		events.push(e);
	}
	function pct(xs, p) { if (!xs.length) return null; var s = xs.slice().sort(function (a, b) { return a - b; }); return Math.round(s[Math.min(s.length - 1, Math.round(p * (s.length - 1)))] * 10) / 10; }
	function summaryObj() {
		var by = {}, i;
		for (i = 0; i < events.length; i++) (by[events[i].kind] = by[events[i].kind] || []).push(events[i].ms);
		var out = {};
		Object.keys(by).forEach(function (k) { out[k] = { n: by[k].length, p50: pct(by[k], 0.5), p95: pct(by[k], 0.95), max: pct(by[k], 1) }; });
		return out;
	}
	var api = {
		on: true,
		events: events,
		export: function () {
			return { tool: "annotool", perf_log_version: 1, started: new Date(wall0).toISOString(), exported: new Date().toISOString(),
				ua: navigator.userAgent, page: location.origin + location.pathname, summary: summaryObj(), events: events.slice() };
		},
		summary: function () { var s = summaryObj(); if (console.table) console.table(s); return s; },
		download: function () {
			var blob = new Blob([JSON.stringify(api.export(), null, 1)], { type: "application/json" });
			var a = document.createElement("a");
			a.href = URL.createObjectURL(blob);
			a.download = "annotool-perf-" + new Date().toISOString().replace(/[:.]/g, "-") + ".json";
			document.body.appendChild(a); a.click(); document.body.removeChild(a);
			setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
		},
		clear: function () { events.length = 0; },
		disable: function () { try { localStorage.removeItem(KEY); } catch (e) {} return "reload the page"; }
	};
	window.AnnoPerf = api;

	/* ---- fetch (pass-through; the caller gets the original promise) ---- */
	function kindOf(method, url) {
		var u = url.split("?")[0];
		if (/\/status$/.test(u)) return "status_poll";
		if (/\/decisions$/.test(u) && method === "POST") return "decisions_flush";
		if (/\/frames\/check$/.test(u)) return "upload_check";
		if (/\/frames$/.test(u) && method === "POST") return "upload";
		if (/\/predictions$/.test(u)) return "predictions";
		if (/\/predict$/.test(u)) return "predict";
		return "other_api";
	}
	var origFetch = window.fetch;
	if (typeof origFetch === "function") {
		window.fetch = function (input, init) {
			var url = typeof input === "string" ? input : (input && input.url) || "";
			if (!/\/(families|auth|health)\b/.test(url)) return origFetch.apply(this, arguments);
			var method = ((init && init.method) || (input && input.method) || "GET").toUpperCase();
			var t = performance.now(), extra = null;
			try {
				if (init && typeof init.body === "string" && /\/decisions/.test(url)) {
					var b = JSON.parse(init.body); extra = { items: (b.items || []).length, bytes: init.body.length };
				} else if (init && init.body && typeof FormData !== "undefined" && init.body instanceof FormData) {
					var n = 0, bytes = 0;
					init.body.forEach(function (v) { if (v && v.size !== undefined) { n++; bytes += v.size; } });
					extra = { items: n, bytes: bytes };
				}
			} catch (e) { extra = null; }
			var p = origFetch.apply(this, arguments);
			var kind = kindOf(method, url);
			try {
				p.then(function (r) { var x = extra || {}; x.status = r.status; rec(kind, performance.now() - t, x); },
					function () { var x = extra || {}; x.status = 0; rec(kind, performance.now() - t, x); });
			} catch (e) {}
			return p;
		};
	}

	/* ---- tool functions (installed after all scripts ran) ---- */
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
