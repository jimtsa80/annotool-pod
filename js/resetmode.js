/* annotool-pod: "Hard reset" (two-step confirmation) + "Χωρίς εκπαίδευση" mode.
 * No-training flag: localStorage "annotool.noTraining" = "1". livesync.js / serversync.js / suggest.js
 * read it through window.AnnoNoTraining(). Loaded after livesync.js.
 *
 * Hard reset, local mode: clears this project's work from the browser and renames annotool_live.json to .bak.
 * Hard reset, server mode: clears only this browser's copy. The unsent decision queue is sent first; if it cannot
 * be sent (offline, logged out) the reset is cancelled and nothing is deleted. Server data (this user's and everybody
 * else's) and the local live folder are never touched, so this user's decisions come back from the server on reload.
 */
(function () {
	"use strict";
	var NO_TRAIN_KEY = "annotool.noTraining";
	var LIVE_FILE = "annotool_live.json";

	function noTraining() {
		try { return localStorage.getItem(NO_TRAIN_KEY) === "1"; } catch (e) { return false; }
	}
	if (!window.AnnoNoTraining) window.AnnoNoTraining = noTraining;

	function note(text, type) {
		if (window.Noty) new Noty({ type: type || "info", theme: "mint", layout: "topRight", text: text, timeout: 4000 }).show();
	}

	/* ------------------------------------------------------------ project names */
	function currentNames() {
		var out = [], seen = {};
		function add(n) {
			if (n != null && typeof n !== "string") return;
			n = String(n == null ? "" : n).replace(/^\s+|\s+$/g, "");
			if (!n || n === "_" || seen[n]) return;
			seen[n] = true;
			out.push(n);
		}
		if (typeof activeCluster !== "undefined") add(activeCluster);
		if (typeof clusterOrder !== "undefined" && clusterOrder && clusterOrder.length) {
			for (var i = 0; i < clusterOrder.length; i++) add(clusterOrder[i]);
		}
		if (typeof prefs !== "undefined" && prefs) {
			add(prefs.projectRoot);
			add(prefs.projectName);
			// the prefs file's //Filename becomes the project name before a folder is picked; livesync archives under it
			if (prefs.prefsFilename) add(String(prefs.prefsFilename).replace(/\.txt$/i, ""));
		}
		try {
			var cached = JSON.parse(localStorage.getItem("annotool.prefsTxt") || "null");
			var m = cached && typeof cached.text === "string" && cached.text.match(/\/\/Filename:([^\r\n]*)/);
			if (m) add(m[1]);
		} catch (e) {}
		if (typeof allAnnotations !== "undefined" && allAnnotations) add(allAnnotations.project);
		return out;
	}

	function displayName() {
		var el = document.getElementById("projectName");
		var t = el ? String(el.value != null && el.tagName === "INPUT" ? el.value : el.textContent || "").replace(/^\s+|\s+$/g, "") : "";
		if (t) return t;
		var names = currentNames();
		return names.length ? names[0] : "";
	}

	/* ------------------------------------------------------------ storage cleanup */
	var PER_PROJECT_PREFIXES = ["annotool.annotations:", "annotool.reviewed:", "annotool.rejected:", "annotool.model:", "annotool.carry."];
	var COMBO_STORES = ["annotool.comboTargets", "annotool.comboLocks", "annotool.comboView"];

	function suffixMatches(suffix, names) {
		for (var i = 0; i < names.length; i++) {
			if (suffix === names[i] || suffix.indexOf(names[i] + "/") === 0) return true;
		}
		return false;
	}

	function clearProjectStorage(names) {
		var removed = [], i, key, p;
		// the legacy autosave (read back by checkLoadLocalStorage) holds the current work
		try { localStorage.allAnnotations = ""; removed.push("allAnnotations"); } catch (e) {}
		var keys = [];
		try { for (i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i)); } catch (e2) {}
		for (i = 0; i < keys.length; i++) {
			key = keys[i];
			if (!key) continue;
			for (p = 0; p < PER_PROJECT_PREFIXES.length; p++) {
				if (key.indexOf(PER_PROJECT_PREFIXES[p]) !== 0) continue;
				if (suffixMatches(key.slice(PER_PROJECT_PREFIXES[p].length), names)) {
					try { localStorage.removeItem(key); removed.push(key); } catch (e3) {}
				}
				break;
			}
		}
		for (i = 0; i < COMBO_STORES.length; i++) {
			try {
				var all = JSON.parse(localStorage.getItem(COMBO_STORES[i]) || "null");
				if (!all || typeof all !== "object") continue;
				var changed = false;
				for (var n = 0; n < names.length; n++) {
					if (Object.prototype.hasOwnProperty.call(all, names[n])) { delete all[names[n]]; changed = true; }
				}
				if (changed) { localStorage.setItem(COMBO_STORES[i], JSON.stringify(all)); removed.push(COMBO_STORES[i] + "[" + names.join(",") + "]"); }
			} catch (e4) {}
		}
		try {
			for (i = sessionStorage.length - 1; i >= 0; i--) {
				key = sessionStorage.key(i);
				if (key && key.indexOf("annotool.bareNotice:") === 0 && suffixMatches(key.slice(20), names)) sessionStorage.removeItem(key);
			}
		} catch (e5) {}
		return removed;
	}

	function clearMemory() {
		try { if (typeof autosaveTimer !== "undefined" && autosaveTimer) clearInterval(autosaveTimer); } catch (e) {}
		try {
			if (typeof allAnnotations !== "undefined" && allAnnotations) {
				allAnnotations.images = {};
				allAnnotations.currentImage = "";
			}
		} catch (e2) {}
	}

	/* ------------------------------------------------------------ live file backup (copy + delete, no rename in FS Access) */
	function stamp() {
		var d = new Date();
		function p(n) { return (n < 10 ? "0" : "") + n; }
		return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + "_" + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
	}

	function backupLiveFile() {
		if (!window.AnnoSync || !AnnoSync.folderHandle) return Promise.resolve({ state: "nofolder" });
		return Promise.resolve(AnnoSync.folderHandle()).then(function (info) {
			var dir = info && info.handle;
			if (!dir) return { state: "nofolder" };
			if (dir.name === "server" || typeof dir.removeEntry !== "function") return { state: "server" };
			if (info.permission !== "granted") return { state: "nopermission", folder: dir.name };
			return dir.getFileHandle(LIVE_FILE).then(function (fh) {
				return fh.getFile();
			}).then(function (file) {
				return file.text();
			}).then(function (text) {
				var bak = "annotool_live.bak_" + stamp() + ".json";
				return dir.getFileHandle(bak, { create: true }).then(function (bf) {
					return bf.createWritable().then(function (w) {
						return w.write(text).then(function () { return w.close(); });
					});
				}).then(function () {
					return dir.getFileHandle(bak).then(function (bf) { return bf.getFile(); });
				}).then(function (copy) {
					if (copy.size !== new Blob([text]).size) throw new Error("το αντίγραφο δεν γράφτηκε σωστά");
					return dir.removeEntry(LIVE_FILE);
				}).then(function () {
					return { state: "renamed", backup: bak, folder: dir.name };
				});
			}, function (err) {
				if (err && err.name === "NotFoundError") return { state: "nolive", folder: dir.name };
				throw err;
			});
		}).catch(function (err) {
			return { state: "error", message: (err && err.message) || String(err) };
		});
	}

	/* ------------------------------------------------------------ hard reset */
	function serverMode() { return !!(window.AnnoServerMode && window.AnnoServerMode()); }
	function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
	function unsentCount() {
		try { return window.AnnoServer && AnnoServer.state ? (AnnoServer.state().queue || 0) : 0; } catch (e) { return 0; }
	}
	/* send what the browser still holds for the server; resolves with how many queued operations are still unsent */
	function drainServerQueue() {
		var sync = window.AnnoSync || {};
		var t0 = Date.now();
		function loop() {
			if (unsentCount() === 0) return 0;
			if (Date.now() - t0 > 10000) return unsentCount();
			try { if (window.AnnoServer && AnnoServer.flushNow) AnnoServer.flushNow(); } catch (e) {}
			return sleep(300).then(loop);
		}
		return Promise.resolve(sync.flush ? sync.flush() : null).catch(function () {})
			.then(function () { return sleep(1800); }) /* serversync turns the live write into queue entries after ~1.5 s */
			.then(loop);
	}

	function askConfirmation() {
		var name = displayName();
		var server = serverMode();
		var msg = "HARD RESET\n\nΘα σβηστεί η δουλειά (κουτιά, ελεγμένα, απορριφθέντα) " +
			(name ? "του project «" + name + "»" : "του τρέχοντος project") +
			" από τον browser.\n" +
			(server
				? "SERVER MODE: τα δεδομένα στον server (δικά σου και των άλλων) ΔΕΝ πειράζονται. Ό,τι δεν έχει σταλεί ακόμα στέλνεται πρώτα· αν δεν μπορεί να σταλεί, το reset ακυρώνεται. Οι αποφάσεις σου ξαναφορτώνονται από τον server όταν ανοίξεις ξανά το project.\n"
				: "Το annotool_live.json του φακέλου Ζωντανά θα μετονομαστεί σε annotool_live.bak_<ώρα>.json.\n") +
			"Τα μοντέλα (models) και οι ρυθμίσεις (θέμα, prefs κ.λπ.) δεν πειράζονται.\n\nΣυνέχεια;";
		if (!window.confirm(msg)) return false;
		var typed = window.prompt("Για επιβεβαίωση γράψε RESET" + (name ? " ή το όνομα του project (" + name + ")" : "") + ":");
		if (typed == null) return false;
		typed = String(typed).replace(/^\s+|\s+$/g, "");
		if (typed.toUpperCase() === "RESET") return true;
		if (name && typed === name) return true;
		note("Hard reset: ακυρώθηκε (δεν γράφτηκε RESET)", "warning");
		return false;
	}

	var resetting = false;
	function hardReset() {
		if (resetting) return;
		if (!askConfirmation()) return;
		resetting = true;
		var server = serverMode();
		if (!server) return doReset(false);
		note("Hard reset: στέλνω πρώτα ό,τι δεν έχει σταλεί στον server…", "info");
		drainServerQueue().then(function (left) {
			if (left > 0) {
				resetting = false;
				note("Hard reset ακυρώθηκε: " + left + " αλλαγές δεν έχουν σταλεί ακόμα στον server (εκτός σύνδεσης ή χωρίς login). Δεν σβήστηκε τίποτα. Δοκίμασε ξανά όταν συνδεθεί ο server.", "error");
				return;
			}
			doReset(true);
		});
	}

	function doReset(server) {
		var names = currentNames();
		var sync = window.AnnoSync || {};
		if (server) window.AnnoResetting = true; /* serversync.js: do not relink the server folder until the reload */
		if (sync.disconnect) { try { sync.disconnect(); } catch (e) {} }
		if (sync.noteCleared) { try { sync.noteCleared(); } catch (e2) {} }
		/* server mode: never touch a local live folder or its annotool_live.json */
		(server ? Promise.resolve({ state: "server" }) : backupLiveFile()).then(function (live) {
			clearMemory();
			var removed = clearProjectStorage(names);
			var forget = !server && sync.forgetFolder ? Promise.resolve(sync.forgetFolder()) : Promise.resolve();
			return forget.catch(function () {}).then(function () {
				var text = "Hard reset: σβήστηκαν " + removed.length + " αποθηκευμένα στοιχεία.";
				if (live.state === "renamed") text += " Το annotool_live.json έγινε " + live.backup + ".";
				else if (live.state === "nolive") text += " Δεν υπήρχε annotool_live.json στον φάκελο.";
				else if (live.state === "nopermission") text += " Ο φάκελος Ζωντανά δεν είχε άδεια, το annotool_live.json έμεινε όπως ήταν.";
				else if (live.state === "server") text += " Σε Server mode τα δεδομένα του server δεν πειράχτηκαν.";
				else if (live.state === "error") text += " Το annotool_live.json δεν μετονομάστηκε: " + live.message;
				note(text, live.state === "error" ? "warning" : "success");
				try { sessionStorage.setItem("annotool.hardResetDone", text); } catch (e3) {}
				window.onbeforeunload = null;
				setTimeout(function () { location.reload(); }, 900);
			});
		});
	}

	/* ------------------------------------------------------------ no-training toggle */
	/* Work done with the toggle on lives only in memory (the live link is off). So it is not lost when the toggle goes
	   off, it is merged into the per-project store of the server project that was open when the toggle went on; after
	   the reload the normal server-mode reconcile then sends it. Frames done with the toggle on win over older copies. */
	var NT_PROJECT_KEY = "annotool.noTraining.project";
	function serverProjectNow() {
		try { return window.AnnoServer && AnnoServer.state ? (AnnoServer.state().project || "") : ""; } catch (e) { return ""; }
	}
	function keepWorkForServer() {
		var name = "";
		try { name = localStorage.getItem(NT_PROJECT_KEY) || ""; } catch (e) {}
		if (!name || typeof allAnnotations === "undefined" || !allAnnotations || !allAnnotations.images) return;
		try { if (typeof storeAnnotationImg === "function") storeAnnotationImg(); } catch (e2) {}
		try {
			var key = "annotool.annotations:" + name;
			var snap = JSON.parse(localStorage.getItem(key) || "null") || { images: {}, currentImage: "", imageNum: 0, presets: null };
			snap.images = snap.images || {};
			var imgs = allAnnotations.images, k;
			for (k in imgs) {
				if (!Object.prototype.hasOwnProperty.call(imgs, k)) continue;
				if (imgs[k] && imgs[k].annotations && imgs[k].annotations.length) snap.images[k] = imgs[k];
			}
			localStorage.setItem(key, JSON.stringify(snap));
			localStorage.removeItem(NT_PROJECT_KEY);
		} catch (e3) {}
	}

	function setNoTraining(on) {
		var wasOn = noTraining();
		try {
			if (on) {
				var sp = serverMode() ? serverProjectNow() : "";
				if (sp) localStorage.setItem(NT_PROJECT_KEY, sp);
				localStorage.setItem(NO_TRAIN_KEY, "1");
			} else {
				if (wasOn) keepWorkForServer();
				localStorage.removeItem(NO_TRAIN_KEY);
			}
		} catch (e) {}
		window.onbeforeunload = null;
		var go = function () { location.reload(); };
		/* in server mode send what is pending first (same as the Local/Server switch) */
		var f = null;
		try { if (serverMode() && window.AnnoSync && AnnoSync.flush) f = AnnoSync.flush(); } catch (e2) {}
		Promise.resolve(f).then(go, go);
	}

	function paintNoTraining() {
		var on = noTraining();
		var box = document.getElementById("noTrainBox");
		var label = document.getElementById("noTrainToggle");
		if (box) box.checked = on;
		if (label) label.classList.toggle("on", on);
		document.body.classList.toggle("anno-no-training", on);
		if (typeof syncAiReviewUi === "function") syncAiReviewUi();
	}

	function bind() {
		var reset = document.getElementById("hardResetBtn");
		if (reset && !reset._resetBound) {
			reset._resetBound = true;
			reset.addEventListener("click", function () { this.blur(); hardReset(); });
		}
		var box = document.getElementById("noTrainBox");
		if (box && !box._resetBound) {
			box._resetBound = true;
			box.addEventListener("change", function () { setNoTraining(this.checked); });
		}
		paintNoTraining();
		try {
			var done = sessionStorage.getItem("annotool.hardResetDone");
			if (done) { sessionStorage.removeItem("annotool.hardResetDone"); setTimeout(function () { note(done, "success"); }, 800); }
		} catch (e) {}
	}

	window.AnnoReset = { hardReset: hardReset, noTraining: noTraining, currentNames: currentNames };

	if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind);
	else bind();
})();
