(function () {
	var LIVE_FILE = "annotool_live.json";
	var PRED_FILE = "annotool_predictions.json";
	var STATUS_FILE = "live_trainer_status.json";
	var DB_NAME = "annotool-livesync";
	var DB_STORE = "kv";
	var DEBOUNCE_MS = 400;
	var POLL_MS = 2000;

	var dirHandle = null;
	var savedHandle = null;
	var connected = false;
	var dbp = null;
	var timer = null;
	var pollTimer = null;
	var followTimer = null;
	var chain = Promise.resolve();
	var pollChain = Promise.resolve();
	var flushing = false;
	var lastBody = "";
	var predictions = null;
	var predText = "";
	var lastSrvPredKey = null;
	var predWarned = "";
	var statusText = null;
	var fileStats = {};
	var trainerDoc = null;
	var trainerBad = false;
	var prepareShown = false;
	var prepareLatched = false;
	var readyToastAt = 0;
	var dismiss = false;
	var shown = [];
	var hotId = "";
	var hotTimer = null;
	var reviewed = [];
	var rejected = {};
	var reviewedSaveTimer = null;
	var openSetCache = { list: null, set: null, stems: null, n: 0, predSig: null, hasPred: false };
	var storageReady = false;
	var userCleared = false;
	var navReviews = 0;
	var allowEmptyWrite = false;
	var liveReviewedAdopted = false;
	var hydratedImages = null;
	var hydratedProject = "";
	var drawnFor = "";
	var boardDirty = false;
	var bareNoticeProject = "";
	var bareNoticeNames = [];
	var modelChoice = "continue";
	var modelStored = false;
	var modelUiSig = "";
	var shownError = null;
	var dismissedError = null;
	var mapDrag = null;
	var mapSig = "";
	var MAP_OPEN_KEY = "annotool.mapPanelOpen";
	var MAP_POS_KEY = "annotool.mapPanelPos";
	var reviewedProject = null;
	var reviewedLoaded = false;
	var skipLeave = false;
	var clearingPredictions = false;

	function supported() {
		return !!(window.showDirectoryPicker && window.indexedDB);
	}

	function currentProject() {
		if (reviewedLoaded && reviewedProject) return reviewedProject;
		if (typeof allAnnotations !== "undefined" && allAnnotations && allAnnotations.project) return allAnnotations.project;
		if (typeof prefs !== "undefined" && prefs && prefs.projectName) return prefs.projectName;
		return "";
	}

	function reviewKey() {
		return "annotool.reviewed:" + (reviewedProject || "_");
	}

	function writeReviewedNow() {
		reviewedSaveTimer = null;
		try { localStorage.setItem(reviewKey(), JSON.stringify(reviewed)); } catch (e) {}
	}

	function saveReviewed() {
		if (reviewedSaveTimer) {
			clearTimeout(reviewedSaveTimer);
			reviewedSaveTimer = null;
		}
		writeReviewedNow();
	}

	function scheduleSaveReviewed() {
		if (reviewedSaveTimer) clearTimeout(reviewedSaveTimer);
		reviewedSaveTimer = setTimeout(writeReviewedNow, 400);
	}

	function rejectKey() {
		return "annotool.rejected:" + (reviewedProject || "_");
	}

	function saveRejected() {
		try { localStorage.setItem(rejectKey(), JSON.stringify(rejected)); } catch (e) {}
	}

	function loadRejected() {
		rejected = {};
		try {
			var raw = localStorage.getItem(rejectKey());
			var obj = raw ? JSON.parse(raw) : {};
			if (obj && typeof obj === "object" && Object.prototype.toString.call(obj) !== "[object Array]") rejected = obj;
		} catch (e) {}
	}

	function sameRejection(a, b) {
		return a && b && a.brand === b.brand && a.tpoint === b.tpoint && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
	}

	function rejectClass(brand, tpoint) {
		brand = String(brand == null ? "" : brand);
		tpoint = String(tpoint == null ? "" : tpoint);
		if (typeof tpointText === "function") tpoint = tpointText(tpoint);
		return { brand: brand, tpoint: tpoint };
	}

	function sameRejectClass(a, b) {
		var ca, cb;
		if (!a || !b) return false;
		ca = rejectClass(a.brand, a.tpoint);
		cb = rejectClass(b.brand, b.tpoint);
		return ca.brand === cb.brand && ca.tpoint === cb.tpoint;
	}

	function boxIou(a, b) {
		var ax, ay, aw, ah, bx, by, bw, bh, ax2, ay2, bx2, by2, ix1, iy1, ix2, iy2, iw, ih, inter, uni;
		if (!a || !b) return 0;
		ax = asNumber(a.x); ay = asNumber(a.y); aw = asNumber(a.width); ah = asNumber(a.height);
		bx = asNumber(b.x); by = asNumber(b.y); bw = asNumber(b.width); bh = asNumber(b.height);
		if (ax == null || ay == null || aw == null || ah == null || bx == null || by == null || bw == null || bh == null) return 0;
		if (aw <= 0 || ah <= 0 || bw <= 0 || bh <= 0) return 0;
		ax2 = ax + aw; ay2 = ay + ah; bx2 = bx + bw; by2 = by + bh;
		ix1 = Math.max(ax, bx); iy1 = Math.max(ay, by);
		ix2 = Math.min(ax2, bx2); iy2 = Math.min(ay2, by2);
		iw = ix2 - ix1; ih = iy2 - iy1;
		if (iw <= 0 || ih <= 0) return 0;
		inter = iw * ih;
		uni = aw * ah + bw * bh - inter;
		return uni > 0 ? inter / uni : 0;
	}

	function overlapsRejected(entry, list) {
		var i, have;
		if (!entry || !list || !list.length) return false;
		for (i = 0; i < list.length; i++) {
			have = list[i];
			if (!have) continue;
			if (sameRejection(have, entry)) return true;
			if (sameRejectClass(have, entry) && boxIou(have, entry) > 0.5) return true;
		}
		return false;
	}

	function rejectedFrameKeys(name) {
		var keys = [], key, stem, bare, dir, keyDir;
		if (!name || !rejected) return keys;
		name = String(name);
		if (rejected[name]) keys.push(name);
		bare = (typeof bareImageName === "function") ? bareImageName(name) : name;
		if (bare && bare !== name && rejected[bare] && keys.indexOf(bare) === -1) keys.push(bare);
		stem = stemOf(name);
		dir = dirPrefix(name);
		for (key in rejected) {
			if (!Object.prototype.hasOwnProperty.call(rejected, key) || !rejected[key]) continue;
			if (keys.indexOf(key) !== -1) continue;
			keyDir = dirPrefix(key);
			if (stem && stemOf(key) === stem && (dir === keyDir || !dir || !keyDir)) keys.push(key);
			else if (bare && typeof bareImageName === "function" && bareImageName(key) === bare) keys.push(key);
		}
		return keys;
	}

	function rejectedForFrame(name) {
		var keys = rejectedFrameKeys(name), out = [], i, list, j;
		for (i = 0; i < keys.length; i++) {
			list = rejected[keys[i]];
			if (!list || !list.length) continue;
			for (j = 0; j < list.length; j++) if (list[j]) out.push(list[j]);
		}
		return out;
	}

	function annRejectBox(ann, frameW, frameH) {
		var sx = 1, sy = 1, x1, y1, x2, y2, cls;
		if (!(ann && ann.startPoint && ann.diagPoint && ann.startPoint.length > 1 && ann.diagPoint.length > 1)) return null;
		if (frameW > 0 && frameH > 0 && typeof imWidth !== "undefined" && imWidth > 0 && typeof imHeight !== "undefined" && imHeight > 0) {
			sx = imWidth / frameW;
			sy = imHeight / frameH;
		}
		x1 = ann.startPoint[0] * sx;
		y1 = ann.startPoint[1] * sy;
		x2 = ann.diagPoint[0] * sx;
		y2 = ann.diagPoint[1] * sy;
		cls = rejectClass(ann.brand, ann.tpoint);
		return {
			brand: cls.brand,
			tpoint: cls.tpoint,
			x: Math.min(x1, x2),
			y: Math.min(y1, y2),
			width: Math.abs(x2 - x1),
			height: Math.abs(y2 - y1)
		};
	}

	function predictionRejected(name, ann, frameW, frameH) {
		var box = annRejectBox(ann, frameW, frameH);
		if (!box) return false;
		return overlapsRejected(box, rejectedForFrame(name));
	}

	function annConfidence(ann) {
		var c = (typeof annotationConfidence === "function") ? annotationConfidence(ann) : null;
		return typeof c === "number" && isFinite(c) ? c : null;
	}

	function pickNonOverlapping(list, frameW, frameH, frameName) {
		var items = [], kept = [], i, j, ann, box, conf, drop, out = [];
		list = list || [];
		for (i = 0; i < list.length; i++) {
			ann = list[i];
			if (!ann) continue;
			if (frameName && predictionRejected(frameName, ann, frameW, frameH)) continue;
			box = annRejectBox(ann, frameW, frameH);
			if (!box) continue;
			conf = annConfidence(ann);
			items.push({ ann: ann, box: box, conf: conf, idx: i });
		}
		items.sort(function (a, b) {
			if (a.conf == null && b.conf == null) return a.idx - b.idx;
			if (a.conf == null) return 1;
			if (b.conf == null) return -1;
			if (a.conf !== b.conf) return b.conf - a.conf;
			return a.idx - b.idx;
		});
		for (i = 0; i < items.length; i++) {
			drop = false;
			for (j = 0; j < kept.length; j++) {
				if (boxIou(items[i].box, kept[j].box) > 0) { drop = true; break; }
			}
			if (!drop) kept.push(items[i]);
		}
		kept.sort(function (a, b) { return a.idx - b.idx; });
		for (i = 0; i < kept.length; i++) out.push(kept[i].ann);
		return out;
	}

	function mergeRejected(doc) {
		var name, list, i, entry, have, changed = false;
		if (!doc || !doc.rejected || typeof doc.rejected !== "object") return;
		for (name in doc.rejected) {
			if (!Object.prototype.hasOwnProperty.call(doc.rejected, name)) continue;
			list = doc.rejected[name];
			if (!list || !list.length) continue;
			if (!rejected[name]) rejected[name] = [];
			have = rejected[name];
			for (i = 0; i < list.length; i++) {
				entry = list[i];
				if (!entry) continue;
				if (overlapsRejected(entry, have)) continue;
				have.push(entry);
				changed = true;
			}
		}
		if (changed) saveRejected();
	}

	function frameTotal() {
		var n = 0, key;
		if (typeof imIndices !== "undefined" && imIndices && imIndices.length) return imIndices.length;
		if (typeof imAll !== "undefined" && imAll) {
			for (key in imAll) if (Object.prototype.hasOwnProperty.call(imAll, key) && key) n++;
		}
		return n;
	}

	function annotationCount(images) {
		var n = 0, key;
		if (!images || typeof images !== "object") return 0;
		for (key in images) {
			if (!Object.prototype.hasOwnProperty.call(images, key) || !images[key]) continue;
			if (images[key].annotations && images[key].annotations.length) n++;
		}
		return n;
	}

	function reviewedNames(list) {
		var out = [], i, name;
		if (!list || !list.length) return out;
		for (i = 0; i < list.length; i++) {
			name = list[i];
			if (typeof name === "string" && name && out.indexOf(name) === -1) out.push(name);
		}
		return out;
	}

	function readStoredReviewed() {
		try {
			var raw = localStorage.getItem(reviewKey());
			var arr = raw ? JSON.parse(raw) : [];
			if (Object.prototype.toString.call(arr) !== "[object Array]") return [];
			return reviewedNames(arr);
		} catch (e) { return []; }
	}

	function unionReviewed(a, b) {
		return reviewedNames((a || []).concat(b || []));
	}

	function withoutBoxes(list) {
		var images, out = [], i, name, entry;
		images = (typeof allAnnotations !== "undefined" && allAnnotations && allAnnotations.images) || {};
		list = list || [];
		for (i = 0; i < list.length; i++) {
			name = list[i];
			entry = images[name];
			if (!entry || !entry.annotations || !entry.annotations.length) out.push(name);
		}
		return out;
	}

	function bareNoticeKey() {
		return "annotool.bareNotice:" + (currentProject() || "_");
	}

	function clearWarnedBare() {
		var images, drop = {}, kept = [], i, name, entry, has;
		for (i = 0; i < bareNoticeNames.length; i++) drop[bareNoticeNames[i]] = 1;
		images = (typeof allAnnotations !== "undefined" && allAnnotations && allAnnotations.images) || {};
		for (i = 0; i < reviewed.length; i++) {
			name = reviewed[i];
			entry = images[name];
			has = entry && entry.annotations && entry.annotations.length;
			if (drop[name] && !has) continue;
			kept.push(name);
		}
		reviewed = kept;
		bareNoticeNames = [];
		saveReviewed();
		flush(true);
	}

	function warnBareReviewed(names) {
		var project, n, nty;
		project = currentProject();
		names = names || [];
		if (!project || names.length < 15 || bareNoticeProject === project) return;
		try { if (sessionStorage.getItem(bareNoticeKey()) === "1") { bareNoticeProject = project; return; } } catch (e) {}
		bareNoticeProject = project;
		bareNoticeNames = names.slice();
		try { sessionStorage.setItem(bareNoticeKey(), "1"); } catch (e2) {}
		if (!window.Noty) return;
		n = names.length;
		nty = new Noty({
			type: "warning",
			theme: "mint",
			layout: "topRight",
			timeout: false,
			closeWith: ["click", "button"],
			text: "Βρέθηκαν " + n + " ελεγμένα frames χωρίς κουτιά · θα μετρηθούν ως negatives",
			buttons: [
				Noty.button("Καθάρισέ τα", "liveBareClear", function () {
					clearWarnedBare();
					nty.close();
				}, { id: "clearBareReviewed" })
			]
		});
		nty.show();
	}

	function loadReviewedList() {
		reviewed = readStoredReviewed();
	}

	function projectFamily() {
		var groups = null, i, g;
		if (typeof prefs !== "undefined" && prefs && prefs.groups && prefs.groups.length) groups = prefs.groups;
		else if (typeof allAnnotations !== "undefined" && allAnnotations && allAnnotations.prefs && allAnnotations.prefs.groups) groups = allAnnotations.prefs.groups;
		if (groups) {
			for (i = 0; i < groups.length; i++) {
				g = groups[i];
				if (g && String(g).replace(/^\s+|\s+$/g, "")) return String(g).replace(/^\s+|\s+$/g, "");
			}
		}
		return currentProject() || "";
	}

	function modelKey() {
		return "annotool.model:" + (reviewedProject || "_");
	}

	function resolvedChoice() {
		var fam;
		if (modelChoice.indexOf("from:") === 0) {
			fam = modelChoice.slice(5).replace(/^\s+|\s+$/g, "");
			return fam ? "from:" + fam : "continue";
		}
		return modelChoice === "new" ? "new" : "continue";
	}

	function resolvedFamily() {
		var fam;
		if (modelChoice.indexOf("from:") === 0) {
			fam = modelChoice.slice(5).replace(/^\s+|\s+$/g, "");
			if (fam) return fam;
		}
		return projectFamily();
	}

	function applyChoice(choice) {
		choice = String(choice || "");
		if (choice === "new" || choice === "continue" || choice.indexOf("from:") === 0) modelChoice = choice;
		else modelChoice = "continue";
	}

	function saveModel() {
		try {
			localStorage.setItem(modelKey(), JSON.stringify({ modelChoice: resolvedChoice(), modelFamily: resolvedFamily() }));
			modelStored = true;
		} catch (e) {}
	}

	function loadModel() {
		modelChoice = "continue";
		modelStored = false;
		modelUiSig = "";
		try {
			var raw = localStorage.getItem(modelKey());
			if (!raw) return;
			var obj = JSON.parse(raw);
			modelStored = true;
			if (obj && typeof obj.modelChoice === "string") applyChoice(obj.modelChoice);
		} catch (e) {}
	}

	function absorbModel(doc) {
		if (!doc || modelStored || typeof doc.modelChoice !== "string" || !doc.modelChoice) return;
		applyChoice(doc.modelChoice);
		saveModel();
	}

	function ensureReviewed() {
		var project = currentProject();
		var keep;
		if (reviewedLoaded && project === reviewedProject) return;
		if (reviewedLoaded) { saveReviewed(); saveRejected(); saveModel(); }
		keep = liveReviewedAdopted;
		reviewedProject = project;
		reviewedLoaded = true;
		if (!keep) {
			liveReviewedAdopted = false;
			reviewed = [];
		}
		loadRejected();
		loadModel();
	}

	function annotationKey(name) {
		return "annotool.annotations:" + name;
	}

	function snapshotAnnotations() {
		return {
			images: (allAnnotations && allAnnotations.images) || {},
			currentImage: (allAnnotations && allAnnotations.currentImage) || "",
			imageNum: (allAnnotations && allAnnotations.imageNum) || 0,
			presets: (allAnnotations && allAnnotations.presets) || null
		};
	}

	function writeAnnotationProject(name, snap) {
		if (!name) return;
		try { localStorage.setItem(annotationKey(name), JSON.stringify(snap)); } catch (e) {}
	}

	function readAnnotationProject(name) {
		var raw, snap;
		if (!name) return null;
		try {
			raw = localStorage.getItem(annotationKey(name));
			if (!raw) return null;
			snap = JSON.parse(raw);
		} catch (e) { return null; }
		if (!snap || typeof snap !== "object") return null;
		return snap;
	}

	function blankPresets(src) {
		var out = {}, k;
		src = src || {};
		for (k in src) if (Object.prototype.hasOwnProperty.call(src, k)) out[k] = [];
		return out;
	}

	function seedPrefixedProjects(images) {
		var groups = {}, key, cut, prefix;
		images = images || {};
		for (key in images) {
			if (!Object.prototype.hasOwnProperty.call(images, key)) continue;
			cut = key.lastIndexOf("/");
			if (cut <= 0) continue;
			prefix = key.slice(0, cut);
			if (!groups[prefix]) groups[prefix] = {};
			groups[prefix][key] = images[key];
		}
		for (prefix in groups) {
			if (!Object.prototype.hasOwnProperty.call(groups, prefix)) continue;
			if (readAnnotationProject(prefix)) continue;
			writeAnnotationProject(prefix, { images: groups[prefix], currentImage: "", imageNum: 0, presets: null });
		}
	}

	function archiveProject(name) {
		if (!name || typeof allAnnotations === "undefined" || !allAnnotations) return;
		if (typeof storeAnnotationImg === "function") {
			try { storeAnnotationImg(); } catch (e) {}
		}
		var snap = snapshotAnnotations();
		writeAnnotationProject(name, snap);
		seedPrefixedProjects(snap.images);
	}

	function adoptProject(name) {
		var snap;
		if (typeof allAnnotations === "undefined" || !allAnnotations) return;
		snap = readAnnotationProject(name);
		if (!snap) {
			allAnnotations.images = {};
			allAnnotations.currentImage = "";
			allAnnotations.presets = blankPresets(allAnnotations.presets);
			if (typeof presets !== "undefined") presets = allAnnotations.presets;
			if (typeof invalidateFrameImageIndex === "function") invalidateFrameImageIndex();
			if (typeof allAnnotationsDirty !== "undefined") allAnnotationsDirty = true;
			if (typeof syncAiReviewUi === "function") syncAiReviewUi();
			return;
		}
		allAnnotations.images = snap.images || {};
		allAnnotations.currentImage = snap.currentImage || "";
		if (snap.imageNum) allAnnotations.imageNum = snap.imageNum;
		if (snap.presets) {
			allAnnotations.presets = snap.presets;
			if (typeof presets !== "undefined") presets = snap.presets;
		}
		if (typeof invalidateFrameImageIndex === "function") invalidateFrameImageIndex();
		if (typeof allAnnotationsDirty !== "undefined") allAnnotationsDirty = true;
		if (typeof annoAiIngestImages === "function") annoAiIngestImages(allAnnotations.images);
		if (typeof syncAiReviewUi === "function") syncAiReviewUi();
	}

	function rememberProject() {
		var name = currentProject();
		if (!name || typeof allAnnotations === "undefined" || !allAnnotations) return;
		writeAnnotationProject(name, snapshotAnnotations());
	}

	function noteProject(name) {
		var previous = "";
		name = String(name || "").replace(/^\s+|\s+$/g, "");
		if (!name) return;
		if (typeof allAnnotations !== "undefined" && allAnnotations && allAnnotations.project) previous = String(allAnnotations.project).replace(/^\s+|\s+$/g, "");
		if (!previous && reviewedLoaded && reviewedProject) previous = reviewedProject;
		if (previous && previous !== name) {
			archiveProject(previous);
			adoptProject(name);
		}
		if (typeof allAnnotations !== "undefined" && allAnnotations) allAnnotations.project = name;
		if (typeof prefs !== "undefined" && prefs) prefs.projectName = name;
		if (previous && previous !== name) {
			try { localStorage.allAnnotations = JSON.stringify(allAnnotations); } catch (e) {}
		}
		var changed = !reviewedLoaded || reviewedProject !== name;
		if (!changed) {
			if (connected) flush(true);
			return;
		}
		if (reviewedLoaded) { saveReviewed(); saveRejected(); saveModel(); }
		reviewedProject = name;
		reviewedLoaded = true;
		liveReviewedAdopted = false;
		reviewed = [];
		navReviews = 0;
		allowEmptyWrite = false;
		boardDirty = false;
		loadRejected();
		loadModel();
		skipLeave = true;
		window.__liveLeaving = "";
		clearShownPredictions();
		prepareShown = false;
		prepareLatched = false;
		readyToastAt = 0;
		hideWait();
		paintFramePredict();
		paintTrainer();
		if (predictionsApply()) showForCurrent();
		if (connected) return pullLiveState().then(function () { return flush(true); });
	}

	function addReviewed(name) {
		if (!name) return;
		ensureReviewed();
		if (reviewed.indexOf(name) === -1) reviewed.push(name);
		navReviews++;
		scheduleSaveReviewed();
	}

	function markReviewedMany(names) {
		var i, name, added = 0, cur;
		ensureReviewed();
		names = names || [];
		cur = (typeof imName !== "undefined" && imName) ? imName : "";
		for (i = 0; i < names.length; i++) {
			name = names[i];
			if (!name) continue;
			if (cur && (name === cur || ((typeof imageStem === "function") && imageStem(name) === imageStem(cur)))) continue;
			if (reviewed.indexOf(name) === -1) {
				reviewed.push(name);
				added++;
			}
		}
		if (added) {
			navReviews += added;
			scheduleSaveReviewed();
			return flush(true).then(function (ok) { return { added: added, ok: ok !== false }; });
		}
		return Promise.resolve({ added: 0, ok: true });
	}

	function removeReviewed(name) {
		if (!name) return;
		ensureReviewed();
		var i = reviewed.indexOf(name);
		if (i === -1) return;
		reviewed.splice(i, 1);
		scheduleSaveReviewed();
	}

	function note(text) {
		if (window.Noty) new Noty({ type: "warning", theme: "mint", layout: "topRight", text: text, timeout: 1800 }).show();
	}

	function toast(text) {
		if (window.Noty) new Noty({ type: "success", theme: "mint", layout: "topRight", text: text, timeout: 2200 }).show();
	}

	function pick(obj, names) {
		var i, v;
		if (!obj) return null;
		for (i = 0; i < names.length; i++) {
			v = obj[names[i]];
			if (v !== undefined && v !== null && v !== "") return v;
		}
		return null;
	}

	function asNumber(v) {
		if (typeof v === "number" && isFinite(v)) return v;
		if (typeof v === "string" && v.trim() !== "" && isFinite(Number(v))) return Number(v);
		return null;
	}

	function asCount(v) {
		if (typeof v === "number" && isFinite(v)) return v;
		if (typeof v === "string" && v.trim() !== "" && isFinite(Number(v))) return Number(v);
		if (Object.prototype.toString.call(v) === "[object Array]") return v.length;
		if (v && typeof v === "object") return Object.keys(v).length;
		return null;
	}

	function normState(v) {
		var s = String(v == null ? "" : v).trim().toLowerCase();
		if (s === "training_family") return "training_family";
		if (s === "searching") return "searching";
		if (s === "waiting_gpu" || s === "waiting-gpu") return "waiting_gpu";
		if (s === "training" || s === "train") return "training";
		if (s === "predicting" || s === "predict" || s === "inference") return "predicting";
		if (s === "idle" || s === "ready" || s === "waiting" || s === "done" || s === "") return "idle";
		if (s === "error" || s === "failed") return "error";
		return s;
	}

	function shortTime(v) {
		if (v == null || v === "") return "";
		var d, n = asNumber(v);
		if (typeof v === "number" || (typeof v === "string" && n != null && String(v).trim() === String(n))) {
			d = new Date(n < 1e12 ? n * 1000 : n);
		} else d = new Date(v);
		if (isNaN(d.getTime())) return String(v).replace("T", " ").slice(0, 16);
		var hh = d.getHours(), mm = d.getMinutes();
		return (hh < 10 ? "0" : "") + hh + ":" + (mm < 10 ? "0" : "") + mm;
	}

	function formatMap(v) {
		var n = asNumber(v);
		if (n == null) return "";
		return "mAP " + n.toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
	}

	function predictionFrameCount(doc) {
		var n = doc ? asCount(pick(doc, ["predicted_frames", "predictedFrames", "frame_count", "frameCount", "n_frames", "frames"])) : null;
		if (n == null && doc && typeof doc.predictions === "number") n = doc.predictions;
		if (n == null && predictionsApply() && predictions.images) n = predictionKeysInFolder().length;
		return n;
	}

	function numericStem(value) {
		var s = stemOf(value);
		if (!/^\d+$/.test(s)) return null;
		return { n: parseInt(s, 10), raw: s };
	}

	function padFrame(n, width) {
		var s = String(n);
		while (s.length < width) s = "0" + s;
		return s;
	}

	function rangeText(from, to) {
		from = String(from);
		to = String(to);
		if (from === to) return "Προβλέψεις: frames " + from;
		return "Προβλέψεις: frames " + from + "–" + to;
	}

	function predictionCoverage() {
		var fromField = trainerDoc ? pick(trainerDoc, ["predicted_from", "predictedFrom"]) : null;
		var toField = trainerDoc ? pick(trainerDoc, ["predicted_to", "predictedTo"]) : null;
		var images, key, img, label, stem, num, width, min, max, names, i;
		if (fromField != null && toField != null) {
			return { from: String(fromField), to: String(toField), text: rangeText(fromField, toField), end: numericStem(toField) };
		}
		if (!predictionsApply() || !predictions.images) return null;
		images = predictions.images;
		width = 0;
		min = null;
		max = null;
		names = [];
		for (key in images) {
			if (!Object.prototype.hasOwnProperty.call(images, key) || !images[key]) continue;
			if (!keyInOpenFolder(key)) continue;
			img = images[key];
			label = img.imageName || key;
			stem = stemOf(label);
			names.push(stem);
			num = numericStem(stem);
			if (!num) continue;
			if (num.raw.length > width) width = num.raw.length;
			if (!min || num.n < min.n) min = num;
			if (!max || num.n > max.n) max = num;
		}
		if (min && max) {
			return {
				from: padFrame(min.n, width),
				to: padFrame(max.n, width),
				text: rangeText(padFrame(min.n, width), padFrame(max.n, width)),
				end: max
			};
		}
		if (!names.length) return null;
		names.sort();
		return { from: names[0], to: names[names.length - 1], text: rangeText(names[0], names[names.length - 1]), end: null };
	}

	function trainerPhrase(doc) {
		var state = normState(pick(doc, ["state", "status"]));
		var raw = pick(doc, ["state", "status"]);
		var cycle = pick(doc, ["cycle", "cycle_index", "cycleIndex"]);
		var count = predictionFrameCount(doc);
		if (state === "training_family") return "Ενιαίο μοντέλο…";
		if (state === "searching") return "Ψάχνω τον φάκελο…";
		if (state === "waiting_gpu") return "Αναμονή για κάρτα…";
		if (state === "training") return "Εκπαίδευση…" + (cycle != null ? " κύκλος " + cycle : "");
		if (state === "predicting") return "Προβλέψεις…";
		if (state === "error") return "σφάλμα";
		if (state === "idle" && count != null) return "Προβλέψεις έτοιμες: " + count + " frames";
		if (cycle != null && state === "idle") return "κύκλος " + cycle;
		if (raw != null && state !== "idle") return String(raw);
		return doc ? "αναμονή" : "";
	}

	function trainerProgress(doc) {
		var since = asNumber(pick(doc, ["reviewed_since_last_cycle", "reviewedSinceLastCycle", "reviewed_since", "reviewedSince", "since_last_cycle", "new_reviewed"]));
		var reviewed = asNumber(pick(doc, ["reviewed", "reviewed_count", "reviewedCount", "n_reviewed"]));
		var atLast = asNumber(pick(doc, ["reviewed_at_last_cycle", "reviewedAtLastCycle", "last_cycle_reviewed"]));
		var threshold = asNumber(pick(doc, ["threshold", "cycle_threshold", "cycleThreshold", "review_threshold", "next_threshold", "reviews_per_cycle"]));
		if (since == null && reviewed != null && atLast != null) since = Math.max(0, reviewed - atLast);
		if (since == null || threshold == null) return "";
		return since + "/" + threshold;
	}

	function statusForOpen(doc) {
		var tagged, open;
		if (!doc) return false;
		if (!Object.prototype.hasOwnProperty.call(doc, "project")) return true;
		if (doc.project == null) return true;
		tagged = String(doc.project).replace(/^\s+|\s+$/g, "");
		if (!tagged) return true;
		open = String(currentProject() || "");
		if (!open) return true;
		return tagged === open;
	}

	function namedProjectMatch(doc) {
		var tagged, open;
		if (!doc || doc.project == null) return false;
		tagged = String(doc.project).replace(/^\s+|\s+$/g, "");
		open = String(currentProject() || "");
		return !!(tagged && open && tagged === open);
	}

	function predictionsPresent() {
		return !!(predictionsApply() && predictions.images && Object.keys(predictions.images).length);
	}

	function hasPrepareKeys(doc) {
		if (!doc) return false;
		if (Object.prototype.hasOwnProperty.call(doc, "ready_for_user") || Object.prototype.hasOwnProperty.call(doc, "readyForUser")) return true;
		return pick(doc, ["predict_total", "predictTotal"]) != null;
	}

	function readyFlag(doc) {
		var ready = null;
		if (!doc) return false;
		if (Object.prototype.hasOwnProperty.call(doc, "ready_for_user")) ready = doc.ready_for_user;
		else if (Object.prototype.hasOwnProperty.call(doc, "readyForUser")) ready = doc.readyForUser;
		return ready === true || ready === 1 || ready === "true" || ready === "1";
	}

	function isReady(doc) {
		var state;
		if (!doc || !statusForOpen(doc)) return false;
		if (readyFlag(doc)) return true;
		state = normState(pick(doc, ["state", "status"]));
		return (state === "idle" || state === "training") && predictionsPresent();
	}

	function foreignProject(doc) {
		var tagged, open;
		if (!doc || !Object.prototype.hasOwnProperty.call(doc, "project") || doc.project == null) return false;
		tagged = String(doc.project).replace(/^\s+|\s+$/g, "");
		open = String(currentProject() || "");
		return !!(tagged && open && tagged !== open);
	}

	function trainerBusy(doc) {
		return normState(pick(doc, ["state", "status"])) !== "idle";
	}

	function shouldShowWait(doc) {
		var state;
		if (!connected || !doc || prepareLatched) return false;
		if (foreignProject(doc)) return trainerBusy(doc);
		if (!statusForOpen(doc) || isReady(doc)) return false;
		state = normState(pick(doc, ["state", "status"]));
		if (state === "training_family" || state === "waiting_gpu" || state === "searching") return true;
		if (state !== "predicting") return false;
		if (!hasPrepareKeys(doc) && predictionsPresent()) return false;
		return true;
	}

	function epochNumbers(doc) {
		return {
			cur: asNumber(pick(doc, ["epoch", "current_epoch", "epoch_index", "epochIndex"])),
			total: asNumber(pick(doc, ["epochs", "epoch_total", "epochTotal", "num_epochs", "max_epochs", "n_epochs"]))
		};
	}

	function epochSuffix(doc) {
		var n = epochNumbers(doc);
		if (n.cur == null || n.total == null) return "";
		return " (epoch " + n.cur + "/" + n.total + ")";
	}

	function epochPct(doc) {
		var n = epochNumbers(doc);
		if (n.cur != null && n.total != null && n.total > 0) return Math.max(0, Math.min(100, (n.cur / n.total) * 100));
		return -1;
	}

	function statusUpdatedMs(doc) {
		var v = pick(doc, ["updated_at", "updatedAt"]);
		var n, d;
		if (v == null || v === "") return null;
		n = asNumber(v);
		if (typeof v === "number" || (typeof v === "string" && n != null && String(v).trim() === String(n))) {
			d = new Date(n < 1e12 ? n * 1000 : n);
		} else d = new Date(v);
		if (isNaN(d.getTime())) return null;
		return d.getTime();
	}

	function statusIsStale(doc) {
		var ms = statusUpdatedMs(doc);
		return ms != null && (Date.now() - ms) > 120000;
	}

	function shortProject(name) {
		var cut, cluster;
		name = String(name == null ? "" : name).replace(/\\/g, "/").replace(/^\s+|\s+$/g, "");
		cut = name.lastIndexOf("/");
		if (cut !== -1) name = name.slice(cut + 1);
		cluster = name.match(/^([^_]+_).+(-cluster_\d+)$/);
		if (cluster && name.length > 28) return cluster[1] + "…" + cluster[2];
		if (name.length <= 42) return name;
		return name.slice(0, 16) + "…" + name.slice(-14);
	}

	function waitHost() {
		return document.getElementById("box") || document.body;
	}

	function ensureWait() {
		var el = document.getElementById("liveWait");
		var host = waitHost();
		if (!el) {
			el = document.createElement("div");
			el.id = "liveWait";
			el.hidden = true;
			el.innerHTML = '<div class="liveWaitCard"><div class="liveWaitText"></div><div class="liveWaitTrack" hidden><i></i></div></div>';
			el.addEventListener("mousedown", stop);
			el.addEventListener("pointerdown", stop);
			el.addEventListener("click", stop);
		}
		if (el.parentNode !== host) host.appendChild(el);
		return el;
	}

	function hideWait() {
		var el = document.getElementById("liveWait");
		if (el) el.hidden = true;
	}

	function renderWait(doc) {
		var el = ensureWait();
		var state = normState(pick(doc, ["state", "status"]));
		var text = "Περίμενε";
		var track = el.querySelector(".liveWaitTrack");
		var fill = track.querySelector("i");
		var done, total, pct = null;
		if (state === "searching") {
			text = "Ψάχνω τον φάκελο των frames…";
			pct = -1;
		} else if (foreignProject(doc)) {
			if (statusIsStale(doc)) text = "Ο trainer δεν απαντά";
			else {
				text = "Περίμενε… τελειώνω την εκπαίδευση από τον προηγούμενο φάκελο (" + shortProject(doc.project) + "), μετά θα τρέξει πρόβλεψη εδώ";
				pct = epochPct(doc);
			}
		} else if (state === "training_family") {
			text = "Περίμενε · εκπαιδεύεται το ενιαίο μοντέλο" + epochSuffix(doc);
			pct = epochPct(doc);
		} else if (state === "waiting_gpu") text = "Περίμενε · αναμονή για κάρτα γραφικών";
		else {
			done = asNumber(pick(doc, ["predicted_frames", "predictedFrames"]));
			total = asNumber(pick(doc, ["predict_total", "predictTotal"]));
			text = "Περίμενε · βγαίνουν προβλέψεις";
			if (done != null && total != null) {
				text += " (" + done + "/" + total + ")";
				if (total > 0) pct = Math.max(0, Math.min(100, (done / total) * 100));
			}
		}
		el.querySelector(".liveWaitText").textContent = text;
		track.classList.toggle("is-busy", pct != null && pct < 0);
		if (pct == null) track.hidden = true;
		else {
			track.hidden = false;
			fill.style.width = pct < 0 ? "" : (pct + "%");
		}
		el.hidden = false;
	}

	function forceReloadPredictions() {
		predText = "";
		return pollPredictions({ quiet: true });
	}

	function paintPrepare() {
		var doc = trainerDoc && !trainerBad ? trainerDoc : null;
		if (!connected) {
			hideWait();
			return;
		}
		if (shouldShowWait(doc)) {
			prepareShown = true;
			renderWait(doc);
			return;
		}
		hideWait();
		if (prepareShown && doc && isReady(doc)) {
			prepareShown = false;
			prepareLatched = true;
			readyToastAt = Date.now();
			toast("Έτοιμο · ξεκίνα");
			forceReloadPredictions();
			return;
		}
		if (doc && isReady(doc) && (namedProjectMatch(doc) || !Object.prototype.hasOwnProperty.call(doc, "project"))) prepareLatched = true;
	}

	function rawTrainerError(doc) {
		var err = pick(doc, ["last_error", "lastError", "error"]);
		if (err == null) return "";
		if (typeof err === "object") err = err.message || err.msg || "";
		err = String(err).replace(/^\s+|\s+$/g, "");
		if (!err || err === "null" || err === "none" || err === "None") return "";
		return err;
	}

	function greekTrainerError(raw) {
		var s = String(raw || "").toLowerCase();
		if (/cuda/.test(s) && /out of memory|out of mem|outofmemory|\boom\b/.test(s)) {
			return "Η κάρτα γραφικών γέμισε μνήμη – ο trainer θα ξαναδοκιμάσει αυτόματα";
		}
		if (s.indexOf("none of the reviewed names matched a jpg") !== -1 || s.indexOf("frames folder not found") !== -1 || (s.indexOf("folder not found") !== -1 && /frame|image|jpg/.test(s))) {
			return "Ο trainer δεν βρίσκει τις εικόνες του φακέλου";
		}
		return "Πρόβλημα στον trainer – δείτε το παράθυρο του trainer";
	}

	function statusMoment(doc) {
		return {
			cycle: asNumber(pick(doc, ["cycle", "cycle_index", "cycleIndex"])),
			state: normState(pick(doc, ["state", "status"])),
			updated: pick(doc, ["updated_at", "updatedAt", "timestamp", "time", "last_update", "finished_at"])
		};
	}

	function momentNewer(a, b) {
		if (a == null || b == null || a === "" || b === "") return false;
		var da = Date.parse(a), db = Date.parse(b);
		if (!isNaN(da) && !isNaN(db)) return da > db;
		return String(a) > String(b);
	}

	function errorIsStale(doc, raw) {
		var now, errCycle;
		if (!shownError || shownError.text !== raw) return false;
		now = statusMoment(doc);
		if (now.state === "error") return false;
		errCycle = asNumber(pick(doc, ["last_error_cycle", "error_cycle", "lastErrorCycle"]));
		if (errCycle != null && now.cycle != null && now.cycle > errCycle) return true;
		if (now.cycle != null && shownError.cycle != null && now.cycle > shownError.cycle) return true;
		if ((now.state === "idle" || now.state === "predicting") && shownError.state && shownError.state !== now.state && momentNewer(now.updated, shownError.updated)) return true;
		return false;
	}

	function trainerErrorView(doc) {
		var raw = rawTrainerError(doc);
		var now, still;
		if (!raw) {
			shownError = null;
			dismissedError = null;
			return { text: "", title: "" };
		}
		now = statusMoment(doc);
		still = dismissedError && dismissedError.text === raw && now.state !== "error" && now.cycle != null && dismissedError.cycle != null && now.cycle <= dismissedError.cycle;
		if (still) return { text: "", title: "" };
		if (dismissedError && dismissedError.text !== raw) dismissedError = null;
		if (!shownError || shownError.text !== raw) {
			shownError = { text: raw, cycle: now.cycle, state: now.state, updated: now.updated };
			return { text: greekTrainerError(raw), title: raw };
		}
		if (errorIsStale(doc, raw)) {
			dismissedError = { text: raw, cycle: now.cycle != null ? now.cycle : shownError.cycle };
			shownError = null;
			return { text: "", title: "" };
		}
		return { text: greekTrainerError(raw), title: raw };
	}

	function paintError(text, title) {
		var el = document.getElementById("liveTrainerErr");
		if (!el) return;
		el.textContent = text || "";
		el.hidden = !text;
		el.title = title || "";
	}

	function setText(id, text) {
		var el = document.getElementById(id);
		if (!el) return;
		var t = text || "";
		el.textContent = t;
		el.title = t;
		el.hidden = !t;
	}

	function hideCoverage() {
		var el = document.getElementById("liveTrainer");
		var badge = document.getElementById("framePredict");
		if (el) el.hidden = true;
		if (badge) badge.hidden = true;
	}

	function frameBadge() {
		var el = document.getElementById("framePredict");
		if (el) return el;
		var box = document.getElementById("box");
		if (!box) return null;
		el = document.createElement("div");
		el.id = "framePredict";
		el.hidden = true;
		box.appendChild(el);
		return el;
	}

	function paintFramePredict() {
		var badge = frameBadge();
		var name, hit, cover, cur, endN;
		if (!badge) return;
		if (!connected || !predictionsApply()) {
			badge.hidden = true;
			badge.textContent = "";
			return;
		}
		name = (typeof imName !== "undefined" && imName) ? imName : "";
		if (!name) {
			badge.hidden = true;
			return;
		}
		hit = !!findFrame(predictions, name);
		badge.hidden = false;
		badge.className = "";
		if (hit) {
			badge.className = "has";
			badge.textContent = "πρόβλεψη";
			return;
		}
		cover = predictionCoverage();
		cur = numericStem(name);
		endN = cover && cover.end ? cover.end.n : null;
		if (cur && endN != null && cur.n > endN) {
			badge.className = "ahead";
			badge.textContent = "μπροστά από το μοντέλο";
			return;
		}
		badge.className = "miss";
		badge.textContent = "χωρίς πρόβλεψη";
	}

	function formatMapScore(v) {
		var n = asNumber(v);
		if (n == null) return "—";
		return n.toFixed(3);
	}

	function normClass(name) {
		return String(name || "").replace(/\s*\|\s*/g, "|").replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "").toLowerCase();
	}

	function prettyClass(name) {
		var parts = String(name || "").split("|");
		var i;
		if (parts.length < 2) return String(name || "").replace(/^\s+|\s+$/g, "");
		for (i = 0; i < parts.length; i++) parts[i] = parts[i].replace(/^\s+|\s+$/g, "");
		return parts[0] + " | " + parts.slice(1).join("|");
	}

	function scoreBand(score) {
		if (score == null) return "none";
		if (score >= 0.98) return "good";
		if (score >= 0.8) return "mid";
		return "bad";
	}

	function projectClasses() {
		var out = [], seen = {}, images, name, anns, i, a, list;
		function add(brand, location) {
			var key;
			brand = String(brand || "").replace(/^\s+|\s+$/g, "");
			location = String(location || "").replace(/^\s+|\s+$/g, "");
			if (!brand || !location) return;
			key = normClass(brand + "|" + location);
			if (seen[key]) return;
			seen[key] = true;
			out.push({ label: brand + " | " + location, key: key, raw: brand + "|" + location });
		}
		images = (typeof allAnnotations !== "undefined" && allAnnotations && allAnnotations.images) || {};
		for (name in images) {
			if (!Object.prototype.hasOwnProperty.call(images, name)) continue;
			anns = images[name].annotations || [];
			for (i = 0; i < anns.length; i++) add(anns[i].brand, anns[i].tpoint);
		}
		try {
			if (typeof brd !== "undefined" && brd && brd.objectsList) {
				list = brd.objectsList;
				for (i = 0; i < list.length; i++) {
					a = list[i] && list[i].annotation;
					if (!a || list[i]._liveSuggest) continue;
					add(a.brand, a.tpoint);
				}
			}
		} catch (e) {}
		return out;
	}

	function mapRowsBase(doc) {
		var scores = classMapRows(doc);
		var byName = {}, i, row, known, key, hit, rows = [];
		for (i = 0; i < scores.length; i++) byName[normClass(scores[i].name)] = scores[i];
		known = projectClasses();
		for (i = 0; i < known.length; i++) {
			hit = byName[known[i].key];
			rows.push({
				label: known[i].label,
				cls: known[i].raw,
				score: hit ? hit.score : null,
				instances: hit ? hit.instances : null,
				frames: hit ? hit.frames : null
			});
			byName[known[i].key] = null;
		}
		for (i = 0; i < scores.length; i++) {
			key = normClass(scores[i].name);
			if (!key || byName[key] === null) continue;
			if (!byName[key]) continue;
			rows.push({
				label: prettyClass(scores[i].name),
				cls: String(scores[i].name),
				score: scores[i].score,
				instances: scores[i].instances,
				frames: scores[i].frames
			});
			byName[key] = null;
		}
		rows.sort(function (a, b) {
			if ((a.score == null) !== (b.score == null)) return a.score == null ? 1 : -1;
			if (a.score != null && b.score != null && a.score !== b.score) return b.score - a.score;
			return a.label.localeCompare(b.label);
		});
		return rows;
	}

	function mapLocalMode() {
		return !!(window.AnnoLive && AnnoLive.isLocalMode && AnnoLive.isLocalMode());
	}

	// rows + the training padlock state; locked combos with no box left still get their row so they can be unlocked
	function mapRows(doc) {
		var rows = mapRowsBase(doc);
		var locked = (window.AnnoLive && AnnoLive.trainExcluded) ? AnnoLive.trainExcluded() : [];
		var set = {}, seen = {}, i;
		for (i = 0; i < locked.length; i++) set[normClass(locked[i])] = locked[i];
		for (i = 0; i < rows.length; i++) {
			rows[i].excluded = !!(rows[i].cls && set[normClass(rows[i].cls)]);
			if (rows[i].cls) seen[normClass(rows[i].cls)] = true;
		}
		for (i = 0; i < locked.length; i++) {
			if (seen[normClass(locked[i])]) continue;
			rows.push({ label: prettyClass(locked[i]), cls: locked[i], score: null, instances: null, frames: null, excluded: true });
		}
		return rows;
	}

	function countLabel(row) {
		var bits = [];
		if (row.excluded) return "εκτός training";
		if (row.instances != null) bits.push(row.instances + " δείγματα");
		if (row.frames != null) bits.push(row.frames + " καρέ");
		return bits.join(" · ");
	}

	function mapWhen(doc) {
		var cycle, when, bits;
		if (!doc) return "";
		cycle = asNumber(pick(doc, ["cycle", "cycle_index", "cycleIndex"]));
		when = shortTime(pick(doc, ["updated_at", "updatedAt", "timestamp", "time", "last_update", "finished_at"]));
		bits = [];
		if (cycle != null) bits.push("κύκλο " + cycle);
		if (when) bits.push(when);
		return bits.length ? ("τιμές από " + bits.join(", ")) : "";
	}

	function paintMapPanel(doc) {
		var list = document.getElementById("mapList");
		var empty = document.getElementById("mapEmpty");
		var whenEl = document.getElementById("mapPanelWhen");
		var countEl = document.getElementById("mapPanelCount");
		var rows, when, sig, i, row, el, name, score, meta, local, btn;
		if (!list) return;
		rows = mapRows(doc);
		when = mapWhen(doc);
		local = mapLocalMode();
		sig = (connected ? "1" : "0") + (local ? "L" : "S") + "\n" + when + "\n" + rows.map(function (r) {
			return r.label + "\t" + r.score + "\t" + r.instances + "\t" + r.frames + "\t" + (r.excluded ? "x" : "");
		}).join("\n");
		if (sig === mapSig && list.childNodes.length === rows.length) return;
		mapSig = sig;
		list.innerHTML = "";
		for (i = 0; i < rows.length; i++) {
			row = rows[i];
			el = document.createElement("div");
			el.className = "map-row is-" + (row.excluded ? "excluded" : scoreBand(row.score));
			name = document.createElement("span");
			name.className = "map-name";
			name.textContent = row.label;
			score = document.createElement("span");
			score.className = "map-score";
			score.textContent = formatMapScore(row.score);
			meta = document.createElement("span");
			meta.className = "map-meta";
			meta.textContent = countLabel(row);
			el.appendChild(name);
			el.appendChild(score);
			el.appendChild(meta);
			if (local && row.cls) {
				// Local only: drop (or bring back) a combo from the training. Boxes are never deleted.
				btn = document.createElement("button");
				btn.type = "button";
				btn.setAttribute("data-cls", row.cls);
				btn.className = row.excluded ? "map-restore" : "map-drop";
				btn.textContent = row.excluded ? "επαναφορά" : "πέτα";
				btn.title = row.excluded
					? "ξανά στο training (ξεκλείδωμα)"
					: "βγάλε αυτόν τον συνδυασμό από το training (τα κουτιά δεν σβήνονται)";
				el.appendChild(btn);
			}
			list.appendChild(el);
		}
		if (countEl) countEl.textContent = rows.length ? String(rows.length) : "";
		if (whenEl) whenEl.textContent = when;
		if (empty) {
			empty.style.display = rows.length ? "none" : "block";
			empty.textContent = connected ? "Ο trainer δεν έχει στείλει ακόμα mAP50." : "Σύνδεσε τον φάκελο με το Ζωντανά για να έρθουν οι τιμές.";
		}
	}

	function mapRepaint() {
		mapSig = "";
		paintMapPanel(trainerDoc && !trainerBad ? trainerDoc : null);
	}

	function closeDropAsk() {
		var ask = document.getElementById("mapDropAsk");
		if (!ask) return;
		ask.innerHTML = "";
		ask.classList.remove("open");
		ask.removeAttribute("data-cls");
	}

	function dropAskNotice(text) {
		var ask = document.getElementById("mapDropAsk");
		if (!ask) return;
		ask.innerHTML = "";
		ask.classList.add("open");
		var msg = document.createElement("div");
		msg.className = "map-ask-msg is-done";
		msg.textContent = text;
		ask.appendChild(msg);
		setTimeout(function () {
			if (ask.firstChild === msg) closeDropAsk();
		}, 6000);
	}

	function openDropAsk(cls) {
		var ask = document.getElementById("mapDropAsk");
		var msg, label, check, yes, no, row;
		if (!ask || !mapLocalMode()) return;
		ask.innerHTML = "";
		ask.classList.add("open");
		ask.setAttribute("data-cls", cls);
		msg = document.createElement("div");
		msg.className = "map-ask-msg";
		msg.textContent = "Να βγει ο συνδυασμός «" + prettyClass(cls) + "» από το training; Τα κουτιά ΔΕΝ σβήνονται: μένουν στο project και στο export. Κλειδώνεται με λουκέτο στους Συνδυασμούς και ξεκλειδώνεται όποτε θες.";
		label = document.createElement("label");
		label.className = "map-ask-retrain";
		check = document.createElement("input");
		check.type = "checkbox";
		check.id = "mapDropRetrain";
		check.checked = true;
		label.appendChild(check);
		label.appendChild(document.createTextNode(" ξανά εκπαίδευση τώρα (αλλιώς μπαίνει στον επόμενο κύκλο)"));
		row = document.createElement("div");
		row.className = "map-ask-btns";
		yes = document.createElement("button");
		yes.type = "button";
		yes.id = "mapDropYes";
		yes.textContent = "Πέτα από το training";
		no = document.createElement("button");
		no.type = "button";
		no.id = "mapDropNo";
		no.textContent = "Άκυρο";
		row.appendChild(yes);
		row.appendChild(no);
		ask.appendChild(msg);
		ask.appendChild(label);
		ask.appendChild(row);
	}

	function onMapDropClick(e) {
		var t = e.target, cls, retrain, ask, btn;
		if (!t || !t.closest) return;
		if (t.closest("#mapDropNo")) { closeDropAsk(); return; }
		if (t.closest("#mapDropYes")) {
			ask = document.getElementById("mapDropAsk");
			cls = ask && ask.getAttribute("data-cls");
			if (!cls || !mapLocalMode() || !window.AnnoLive) { closeDropAsk(); return; }
			retrain = !!(document.getElementById("mapDropRetrain") || {}).checked;
			AnnoLive.setTrainLocked(cls, true);
			if (retrain && AnnoLive.requestRetrain) AnnoLive.requestRetrain();
			dropAskNotice("«" + prettyClass(cls) + "» βγήκε από το training. Τα κουτιά έμειναν. " + (retrain ? "Ο trainer ξαναπερνάει τώρα." : "Μπαίνει στον επόμενο κύκλο."));
			mapRepaint();
			return;
		}
		btn = t.closest(".map-drop");
		if (btn) { openDropAsk(btn.getAttribute("data-cls")); return; }
		btn = t.closest(".map-restore");
		if (btn && mapLocalMode() && window.AnnoLive) {
			cls = btn.getAttribute("data-cls");
			AnnoLive.setTrainLocked(cls, false);
			dropAskNotice("«" + prettyClass(cls) + "» ξανά στο training από τον επόμενο κύκλο.");
			mapRepaint();
		}
	}

	function placeMapPanel() {
		var panel = document.getElementById("mapPanel");
		var saved = null, maxLeft, maxTop;
		if (!panel) return;
		try { saved = JSON.parse(localStorage.getItem(MAP_POS_KEY) || "null"); } catch (e) {}
		if (saved && typeof saved.left === "number" && typeof saved.top === "number") {
			maxLeft = Math.max(8, window.innerWidth - 80);
			maxTop = Math.max(8, window.innerHeight - 80);
			panel.style.left = Math.max(8, Math.min(saved.left, maxLeft)) + "px";
			panel.style.top = Math.max(8, Math.min(saved.top, maxTop)) + "px";
			panel.style.right = "auto";
			return;
		}
		panel.style.top = "132px";
		panel.style.left = "12px";
		panel.style.right = "auto";
	}

	function setMapPanel(open) {
		var panel = document.getElementById("mapPanel");
		var btn = document.getElementById("mapGlanceOpen");
		if (!panel) return;
		if (open) placeMapPanel();
		panel.classList.toggle("open", !!open);
		panel.setAttribute("aria-hidden", open ? "false" : "true");
		if (btn) btn.classList.toggle("on", !!open);
		try { localStorage.setItem(MAP_OPEN_KEY, open ? "1" : "0"); } catch (e) {}
		if (open) {
			mapSig = "";
			paintMapPanel(trainerDoc && !trainerBad ? trainerDoc : null);
		}
	}

	function toggleMapPanel() {
		var panel = document.getElementById("mapPanel");
		setMapPanel(!(panel && panel.classList.contains("open")));
	}

	function initMapPanel() {
		var open = false, flag, panel, head;
		try {
			flag = localStorage.getItem(MAP_OPEN_KEY);
			if (flag === "1") open = true;
			else if (flag === "0") open = false;
			else open = window.innerWidth >= 1600;
		} catch (e) {
			open = window.innerWidth >= 1600;
		}
		setMapPanel(open);
		panel = document.getElementById("mapPanel");
		head = document.getElementById("mapPanelHead");
		if (panel) {
			panel.addEventListener("wheel", function (e) { e.stopPropagation(); }, { passive: true });
			panel.addEventListener("click", onMapDropClick);
		}
		if (head) {
			head.addEventListener("mousedown", function (e) {
				var rect;
				if (e.target && e.target.closest && e.target.closest("button, input")) return;
				rect = panel.getBoundingClientRect();
				mapDrag = { dx: e.clientX - rect.left, dy: e.clientY - rect.top };
				e.preventDefault();
			});
		}
		document.addEventListener("mousemove", function (e) {
			var left, top;
			if (!mapDrag || !panel) return;
			left = Math.max(8, e.clientX - mapDrag.dx);
			top = Math.max(8, e.clientY - mapDrag.dy);
			panel.style.left = left + "px";
			panel.style.top = top + "px";
			panel.style.right = "auto";
		});
		document.addEventListener("mouseup", function () {
			var rect;
			if (!mapDrag || !panel) return;
			mapDrag = null;
			rect = panel.getBoundingClientRect();
			try { localStorage.setItem(MAP_POS_KEY, JSON.stringify({ left: rect.left, top: rect.top })); } catch (e) {}
		});
		setInterval(function () {
			if (panel && panel.classList.contains("open")) paintMapPanel(trainerDoc && !trainerBad ? trainerDoc : null);
		}, 1000);
	}

	function familiesOf(doc) {
		var raw = doc ? pick(doc, ["families", "model_families", "modelFamilies"]) : null;
		var out = [], i, item, name, seen = {};
		if (typeof raw === "string") raw = raw.split(",");
		if (!raw || Object.prototype.toString.call(raw) !== "[object Array]") return out;
		for (i = 0; i < raw.length; i++) {
			item = raw[i];
			if (item && typeof item === "object") name = pick(item, ["family", "name", "model_family", "modelFamily"]);
			else name = item;
			name = String(name == null ? "" : name).replace(/^\s+|\s+$/g, "");
			if (!name || seen[name]) continue;
			seen[name] = true;
			out.push(name);
		}
		return out;
	}

	function classDetail(item) {
		if (item == null || typeof item !== "object") return { score: asNumber(item), instances: null, frames: null };
		return {
			score: asNumber(pick(item, ["map50", "map_50", "mAP50", "score", "ap"])),
			instances: asNumber(pick(item, ["instances", "instance_count", "n_instances", "count", "boxes", "n"])),
			frames: asNumber(pick(item, ["frames", "n_frames", "frame_count", "images", "n_images"]))
		};
	}

	function classMapRows(doc) {
		var raw = doc ? pick(doc, ["per_class_map50", "perClassMap50", "per_class_map", "class_map50"]) : null;
		var rows = [], i, item, name, detail;
		if (!raw) return rows;
		if (Object.prototype.toString.call(raw) === "[object Array]") {
			for (i = 0; i < raw.length; i++) {
				item = raw[i];
				if (item == null) continue;
				if (typeof item !== "object") { rows.push({ name: String(item), score: null, instances: null, frames: null }); continue; }
				name = pick(item, ["class", "name", "label", "cls"]);
				detail = classDetail(item);
				if (name != null) rows.push({ name: String(name), score: detail.score, instances: detail.instances, frames: detail.frames });
			}
		} else if (typeof raw === "object") {
			for (name in raw) {
				if (!Object.prototype.hasOwnProperty.call(raw, name)) continue;
				detail = classDetail(raw[name]);
				rows.push({ name: name, score: detail.score, instances: detail.instances, frames: detail.frames });
			}
		}
		fillParallelCounts(doc, rows);
		return rows;
	}

	function lookupCount(table, name) {
		var want, k, n;
		if (!table || typeof table !== "object") return null;
		if (table[name] != null && typeof table[name] !== "object") {
			n = asNumber(table[name]);
			if (n != null) return n;
		}
		want = normClass(name);
		for (k in table) {
			if (!Object.prototype.hasOwnProperty.call(table, k) || normClass(k) !== want) continue;
			n = asNumber(table[k]);
			if (n == null && table[k] && typeof table[k] === "object") n = asNumber(pick(table[k], ["instances", "count", "n", "frames", "n_frames"]));
			return n;
		}
		return null;
	}

	function fillParallelCounts(doc, rows) {
		var inst = doc ? pick(doc, ["per_class_instances", "perClassInstances", "class_instances"]) : null;
		var frames = doc ? pick(doc, ["per_class_frames", "perClassFrames", "class_frames"]) : null;
		var i, n;
		if (Object.prototype.toString.call(inst) !== "[object Object]") inst = null;
		if (Object.prototype.toString.call(frames) !== "[object Object]") frames = null;
		if (!inst && !frames) return;
		for (i = 0; i < rows.length; i++) {
			if (rows[i].instances == null && inst && typeof inst === "object") {
				n = lookupCount(inst, rows[i].name);
				if (n != null) rows[i].instances = n;
			}
			if (rows[i].frames == null && frames && typeof frames === "object") {
				n = lookupCount(frames, rows[i].name);
				if (n != null) rows[i].frames = n;
			}
		}
	}

	function modelLine(doc) {
		var family, mode;
		if (!doc) return "";
		family = pick(doc, ["model_family", "modelFamily", "family"]);
		mode = pick(doc, ["model_mode", "modelMode", "mode"]);
		if (family == null && mode == null) return "";
		if (family != null && mode != null && String(mode) !== "") return "Μοντέλο: " + family + " (" + mode + ")";
		if (family != null) return "Μοντέλο: " + family;
		return "Μοντέλο: (" + mode + ")";
	}

	function addOpt(sel, value, label) {
		var opt = document.createElement("option");
		opt.value = value;
		opt.textContent = label;
		sel.appendChild(opt);
	}

	function paintModelChoice(doc) {
		var sel = document.getElementById("liveModelChoice");
		var text = document.getElementById("liveModelFromText");
		var fams, choice, fromName, useList, sig, want, i, busy;
		if (!sel) return;
		fams = (doc && !trainerBad) ? familiesOf(doc) : [];
		choice = modelChoice;
		fromName = choice.indexOf("from:") === 0 ? choice.slice(5).replace(/^\s+|\s+$/g, "") : "";
		useList = fams.length > 0;
		sig = (useList ? fams.join("\n") : "text");
		busy = document.activeElement === sel || document.activeElement === text;
		if (sig !== modelUiSig && !busy) {
			modelUiSig = sig;
			sel.innerHTML = "";
			addOpt(sel, "continue", "συνέχεια");
			addOpt(sel, "new", "νέο μοντέλο");
			if (useList) {
				for (i = 0; i < fams.length; i++) addOpt(sel, "from:" + fams[i], "συνέχεια από " + fams[i]);
				if (fromName && fams.indexOf(fromName) === -1) addOpt(sel, "from:" + fromName, "συνέχεια από " + fromName);
			} else addOpt(sel, "from", "συνέχεια από…");
		}
		want = useList ? (fromName ? "from:" + fromName : (choice === "new" ? "new" : "continue")) : (choice.indexOf("from:") === 0 ? "from" : (choice === "new" ? "new" : "continue"));
		if (!busy && sel.value !== want) sel.value = want;
		if (text) {
			text.hidden = useList || sel.value !== "from";
			if (!text.hidden && document.activeElement !== text && text.value !== fromName) text.value = fromName;
		}
	}

	function onModelInput() {
		var sel = document.getElementById("liveModelChoice");
		var text = document.getElementById("liveModelFromText");
		var v = sel ? sel.value : "continue";
		var name = text ? String(text.value || "").replace(/^\s+|\s+$/g, "") : "";
		if (v === "from") modelChoice = name ? "from:" + name : "from:";
		else if (v.indexOf("from:") === 0) modelChoice = v;
		else if (v === "new") modelChoice = "new";
		else modelChoice = "continue";
		saveModel();
		if (text) text.hidden = v !== "from";
		if (connected && !flushing) scheduleChange();
	}

	function paintTrainer() {
		var root = document.getElementById("liveTrainer");
		var phrase, cover, prog, map, when, err, model, reviewedCount, classCount, bits, any, doc;
		if (!root) return;
		if (!connected) {
			root.hidden = true;
			paintMapPanel(null);
			hideWait();
			return;
		}
		doc = trainerDoc && !trainerBad ? trainerDoc : null;
		phrase = doc ? trainerPhrase(doc) : "";
		cover = predictionCoverage();
		prog = doc ? trainerProgress(doc) : "";
		map = doc ? formatMap(pick(doc, ["last_map50", "lastMap50", "map50", "mAP50", "map_50"])) : "";
		when = doc ? shortTime(pick(doc, ["updated_at", "updatedAt", "timestamp", "time", "last_update", "finished_at"])) : "";
		err = trainerBad ? { text: "μη έγκυρη κατάσταση", title: "" } : (trainerDoc ? trainerErrorView(trainerDoc) : { text: "", title: "" });
		model = modelLine(doc);
		setText("liveTrainerMain", phrase);
		setText("liveTrainerRange", cover ? cover.text : "");
		setText("liveTrainerProg", prog);
		setText("liveTrainerMap", map);
		setText("liveTrainerTime", when);
		setText("liveTrainerModel", model);
		paintError(err.text, err.title);
		paintModelChoice(doc);
		paintMapPanel(doc);
		paintPrepare();
		any = phrase || (cover && cover.text) || prog || map || when || err.text || model || connected;
		root.hidden = !any;
		bits = [];
		if (doc) {
			reviewedCount = pick(doc, ["reviewed", "reviewed_count", "reviewedCount"]);
			classCount = asCount(pick(doc, ["classes", "class_count", "classCount", "n_classes"]));
			if (reviewedCount != null) bits.push("reviewed " + reviewedCount);
			if (classCount != null) bits.push(classCount + " κλάσεις");
			if (err.text) bits.push(err.text);
		}
		root.title = bits.join(" · ");
	}

	function paint() {
		var root = document.getElementById("liveSync");
		var btn = document.getElementById("liveSyncBtn");
		var state = document.getElementById("liveSyncState");
		if (!connected) hideCoverage();
		if (!root || !btn || !state) return;
		if (noTraining()) {
			root.className = "off notraining";
			btn.disabled = true;
			btn.textContent = "Ζωντανά";
			btn.title = "απενεργοποιημένο: λειτουργία «Χωρίς εκπαίδευση»";
			state.textContent = "χωρίς εκπαίδευση";
			return;
		}
		btn.disabled = false;
		if (!supported()) {
			root.className = "unsupported";
			btn.style.display = "none";
			var dot = document.getElementById("liveSyncDot");
			if (dot) dot.style.display = "none";
			state.textContent = "Ζωντανά: χρειάζεται Chrome ή Edge";
			return;
		}
		btn.style.display = "";
		var dotOn = document.getElementById("liveSyncDot");
		if (dotOn) dotOn.style.display = "";
		if (connected) {
			root.className = "on";
			btn.textContent = "Διακοπή";
			state.textContent = "συνδεδεμένο · " + ((dirHandle && dirHandle.name) || "φάκελος");
			return;
		}
		root.className = "off";
		btn.textContent = savedHandle ? "Σύνδεση" : "Ζωντανά";
		state.textContent = "εκτός";
	}

	function idb() {
		if (dbp) return dbp;
		dbp = new Promise(function (resolve, reject) {
			var req = indexedDB.open(DB_NAME, 1);
			req.onupgradeneeded = function () {
				if (!req.result.objectStoreNames.contains(DB_STORE)) req.result.createObjectStore(DB_STORE);
			};
			req.onsuccess = function () { resolve(req.result); };
			req.onerror = function () { reject(req.error); };
		});
		return dbp;
	}

	function idbGet(key) {
		return idb().then(function (db) {
			return new Promise(function (resolve, reject) {
				var tx = db.transaction(DB_STORE, "readonly");
				var req = tx.objectStore(DB_STORE).get(key);
				req.onsuccess = function () { resolve(req.result); };
				req.onerror = function () { reject(req.error); };
			});
		});
	}

	function idbSet(key, value) {
		return idb().then(function (db) {
			return new Promise(function (resolve, reject) {
				var tx = db.transaction(DB_STORE, "readwrite");
				tx.objectStore(DB_STORE).put(value, key);
				tx.oncomplete = function () { resolve(); };
				tx.onerror = function () { reject(tx.error); };
			});
		});
	}

	function permission(handle, request) {
		var opts = { mode: "readwrite" };
		if (!handle || typeof handle.queryPermission !== "function") {
			return Promise.resolve(request ? "granted" : "prompt");
		}
		return Promise.resolve(handle.queryPermission(opts)).then(function (state) {
			if (state === "granted" || !request) return state;
			if (typeof handle.requestPermission !== "function") return state;
			return handle.requestPermission(opts);
		});
	}

	function pickDirectory() {
		return window.showDirectoryPicker({ mode: "readwrite", id: "annotool-livesync" }).catch(function (err) {
			if (err && err.name === "AbortError") throw err;
			return window.showDirectoryPicker({ mode: "readwrite" });
		});
	}

	function readText(file) {
		if (file && typeof file.text === "function") return Promise.resolve(file.text());
		return new Promise(function (resolve, reject) {
			var reader = new FileReader();
			reader.onload = function () { resolve(String(reader.result || "")); };
			reader.onerror = function () { reject(reader.error); };
			reader.readAsText(file);
		});
	}

	function writeAtomic(dir, name, text) {
		return dir.getFileHandle(name, { create: true }).then(function (file) {
			return file.createWritable().then(function (stream) {
				return stream.write(text).then(function () {
					return stream.close();
				}).catch(function (err) {
					var abort = stream.abort ? stream.abort() : Promise.resolve();
					return Promise.resolve(abort).then(function () { throw err; }, function () { throw err; });
				});
			}).then(function () {
				return file.getFile().then(function (written) {
					rememberFile(name, written, text);
				}, function () { delete fileStats[name]; });
			});
		});
	}

	function liveReplacer(key, value) {
		// Same omissions as stripLockFlags(), without cloning or mutating live objects.
		if (key === "locked" || key === "fromSuggest") return undefined;
		return value;
	}

	function stripSyncedAtField(text) {
		return String(text || "").replace(/,"syncedAt":"[^"]*"/, "").replace(/"syncedAt":"[^"]*",/, "");
	}

	function prepareLivePayload() {
		var name, saved, keepSaved, payload, src, k, project, prefsCopy, pk;
		ensureReviewed();
		name = (typeof imName !== "undefined" && imName) ? imName : "";
		saved = name && allAnnotations && allAnnotations.images && allAnnotations.images[name];
		keepSaved = saved && saved.annotations && saved.annotations.length && !boardDirty;
		if (!keepSaved) {
			flushing = true;
			try { if (typeof storeAnnotationImg === "function") storeAnnotationImg(); }
			catch (e) {}
			flushing = false;
		}
		payload = {};
		src = allAnnotations || {};
		for (k in src) if (Object.prototype.hasOwnProperty.call(src, k)) payload[k] = src[k];
		project = currentProject();
		if (project) {
			payload.project = project;
			if (payload.prefs) {
				prefsCopy = {};
				for (pk in payload.prefs) if (Object.prototype.hasOwnProperty.call(payload.prefs, pk)) prefsCopy[pk] = payload.prefs[pk];
				prefsCopy.projectName = project;
				payload.prefs = prefsCopy;
			}
		}
		if (typeof imName !== "undefined" && imName) payload.currentImage = imName;
		payload.currentImageIndex = (typeof imIndex === "number") ? imIndex : null;
		payload.reviewed = reviewed.slice();
		payload.rejected = JSON.parse(JSON.stringify(rejected || {}));
		payload.modelFamily = resolvedFamily();
		payload.modelChoice = resolvedChoice();
		if (window.AnnoLive && AnnoLive.trainExcluded) {
			// combos with the training padlock: the trainer leaves them out, the boxes stay in this file
			payload.excludedClasses = AnnoLive.trainExcluded();
			payload.retrainRequest = AnnoLive.retrainRequest ? AnnoLive.retrainRequest() : "";
		}
		return payload;
	}

	function buildLiveText() {
		var payload = prepareLivePayload();
		payload.syncedAt = new Date().toISOString();
		return JSON.stringify(payload, liveReplacer);
	}

	function bodyOf(text) {
		try {
			var obj = JSON.parse(text);
			delete obj.syncedAt;
			return JSON.stringify(obj);
		} catch (e) { return text; }
	}

	function onWriteError(err) {
		var name = err && err.name;
		if (name === "NotAllowedError" || name === "SecurityError") {
			connected = false;
			stopPoll();
			paint();
			note("η άδεια του φακέλου έληξε — πάτα Σύνδεση");
		}
	}

	function restoreMemoryImages(images) {
		if (typeof allAnnotations === "undefined" || !allAnnotations || !images) return;
		try { allAnnotations.images = JSON.parse(JSON.stringify(images)); } catch (e) {}
		if (typeof invalidateFrameImageIndex === "function") invalidateFrameImageIndex();
		if (typeof allAnnotationsDirty !== "undefined") allAnnotationsDirty = true;
		if (typeof annoAiIngestImages === "function") annoAiIngestImages(allAnnotations.images);
		if (typeof syncAiReviewUi === "function") syncAiReviewUi();
	}

	function adoptLiveDoc(doc) {
		var project, fromFile, fromBrowser, addedBare;
		if (!doc) return;
		project = currentProject();
		if (!project) return;
		if (doc.project && String(doc.project) !== String(project)) return;
		if (!reviewedProject) reviewedProject = project;
		fromFile = [];
		fromBrowser = [];
		if (!navReviews) {
			fromFile = reviewedNames(doc.reviewed);
			fromBrowser = readStoredReviewed();
			reviewed = unionReviewed(fromBrowser, fromFile);
			saveReviewed();
		}
		if (!userCleared && !allowEmptyWrite && typeof allAnnotations !== "undefined" && allAnnotations && annotationCount(allAnnotations.images) === 0 && annotationCount(doc.images) > 0) {
			restoreMemoryImages(doc.images);
		}
		if (!navReviews) {
			addedBare = withoutBoxes(fromBrowser.filter(function (name) { return fromFile.indexOf(name) === -1; }));
			warnBareReviewed(addedBare);
		}
		mergeRejected(doc);
		absorbModel(doc);
		if (window.AnnoLive && AnnoLive.adoptTrainExcluded) {
			try { AnnoLive.adoptTrainExcluded(doc.excludedClasses, doc.retrainRequest); } catch (eLock) {}
		}
		liveReviewedAdopted = true;
	}

	function pullLiveState() {
		if (!dirHandle) {
			if (!liveReviewedAdopted && !navReviews) loadReviewedList();
			liveReviewedAdopted = true;
			return Promise.resolve();
		}
		return readNamed(LIVE_FILE).then(function (text) {
			var doc = null;
			try { doc = JSON.parse(text); } catch (e) { doc = null; }
			if (doc) adoptLiveDoc(doc);
			if (!liveReviewedAdopted && !navReviews) loadReviewedList();
			liveReviewedAdopted = true;
		}).catch(function () {
			if (!navReviews) loadReviewedList();
			liveReviewedAdopted = true;
		});
	}

	function applyLiveGuards(next, prev) {
		var nextN, prevN, snapN, same;
		if (!next) return;
		if (userCleared || allowEmptyWrite) {
			userCleared = false;
			allowEmptyWrite = false;
			return;
		}
		nextN = annotationCount(next.images);
		prevN = prev ? annotationCount(prev.images) : 0;
		snapN = annotationCount(hydratedImages);
		same = !prev || !prev.project || !next.project || String(prev.project) === String(next.project);
		if (nextN === 0 && same && prevN > 0) {
			next.images = prev.images;
			restoreMemoryImages(prev.images);
		} else if (nextN === 0 && snapN > 0 && (!hydratedProject || !next.project || String(hydratedProject) === String(next.project))) {
			try { next.images = JSON.parse(JSON.stringify(hydratedImages)); } catch (e) { next.images = hydratedImages; }
			restoreMemoryImages(hydratedImages);
		}
	}

	function protectLive(text) {
		var next;
		try { next = JSON.parse(text); }
		catch (e) { return Promise.resolve(text); }
		if (!dirHandle) {
			applyLiveGuards(next, null);
			return Promise.resolve(JSON.stringify(next));
		}
		return readNamed(LIVE_FILE).then(function (prevText) {
			var prev = null;
			try { prev = JSON.parse(prevText); } catch (e2) { prev = null; }
			applyLiveGuards(next, prev);
			return JSON.stringify(next);
		}, function () {
			applyLiveGuards(next, null);
			return JSON.stringify(next);
		});
	}

	function writesAllowed() {
		return storageReady && frameTotal() > 0;
	}

	function flush(force) {
		if (!connected || !dirHandle || !writesAllowed()) return Promise.resolve();
		clearTimeout(timer);
		var run = function () {
			if (!connected || !dirHandle || !writesAllowed()) return;
			var prepare = liveReviewedAdopted ? Promise.resolve() : pullLiveState();
			return prepare.then(function () {
				var payload, nextN, flags, safe, body;
				try { payload = prepareLivePayload(); }
				catch (e) { return; }
				nextN = annotationCount(payload.images);
				flags = userCleared || allowEmptyWrite;
				if (flags) {
					userCleared = false;
					allowEmptyWrite = false;
				}
				function writeFrom(obj) {
					obj.syncedAt = new Date().toISOString();
					safe = JSON.stringify(obj, liveReplacer);
					body = stripSyncedAtField(safe);
					if (!force && body === lastBody) return;
					return writeAtomic(dirHandle, LIVE_FILE, safe).then(function () { lastBody = body; });
				}
				// Only re-read/parse the previous full file when the new payload is empty
				// (the wipe-protection path). Otherwise one stringify is enough.
				if (!flags && nextN === 0) {
					try { safe = JSON.stringify(payload, liveReplacer); }
					catch (e2) { return; }
					return protectLive(safe).then(function (out) {
						body = bodyOf(out);
						if (!force && body === lastBody) return;
						return writeAtomic(dirHandle, LIVE_FILE, out).then(function () { lastBody = body; });
					});
				}
				return writeFrom(payload);
			});
		};
		chain = chain.then(run, run).catch(onWriteError);
		return chain;
	}

	function scheduleChange() {
		if (!connected || flushing) return;
		clearTimeout(timer);
		timer = setTimeout(function () {
			var go = function () { flush(false); };
			if (typeof requestIdleCallback === "function") requestIdleCallback(go, { timeout: 200 });
			else go();
		}, DEBOUNCE_MS);
	}

	function absorbFileReviewed() {
		if (!dirHandle) return Promise.resolve();
		return dirHandle.getFileHandle(LIVE_FILE).then(function (file) {
			return file.getFile();
		}).then(function (file) {
			return readText(file);
		}).then(function (text) {
			var doc = JSON.parse(text);
			if (!doc) return;
			adoptLiveDoc(doc);
		}).catch(function () {});
	}

	function noTraining() {
		return !!(window.AnnoNoTraining && window.AnnoNoTraining());
	}

	function connectHandle(handle) {
		if (!handle || noTraining()) return Promise.resolve();
		dirHandle = handle;
		savedHandle = handle;
		connected = true;
		idbSet("dir", handle).catch(function () {});
		paint();
		startPoll();
		return absorbFileReviewed().then(function () {
			if (writesAllowed()) return flush(true);
		});
	}

	function disconnect() {
		connected = false;
		clearTimeout(timer);
		stopPoll();
		statusText = null;
		trainerDoc = null;
		trainerBad = false;
		prepareShown = false;
		prepareLatched = false;
		readyToastAt = 0;
		hideWait();
		paint();
	}

	function connectSavedOrPick() {
		if (savedHandle) {
			return permission(savedHandle, true).then(function (state) {
				if (state === "granted") return connectHandle(savedHandle);
				return pickDirectory().then(connectHandle);
			});
		}
		return pickDirectory().then(connectHandle);
	}

	function ignoreAbort(err) {
		if (err && err.name === "AbortError") return;
		note("ο φάκελος δεν συνδέθηκε");
	}

	function stemOf(name) {
		name = String(name || "").replace(/\\/g, "/");
		var base = name.split("/").pop();
		var dot = base.lastIndexOf(".");
		if (dot > 0) base = base.slice(0, dot);
		return base;
	}

	function dirPrefix(name) {
		name = String(name || "").replace(/\\/g, "/");
		var cut = name.lastIndexOf("/");
		return cut < 0 ? "" : name.slice(0, cut);
	}

	function openImageSet() {
		var set = {}, i, key, n = 0, list, stems = {}, stem, src;
		list = (typeof imIndices !== "undefined" && imIndices && imIndices.length) ? imIndices : null;
		src = list || ((typeof imAll !== "undefined" && imAll) ? imAll : null);
		if (src && openSetCache.list === src && openSetCache.set) return openSetCache.set;
		if (list) {
			for (i = 0; i < list.length; i++) if (list[i]) {
				key = String(list[i]);
				set[key] = true;
				n++;
				stem = stemOf(key);
				if (!stems[stem]) stems[stem] = [];
				stems[stem].push(key);
			}
		} else if (typeof imAll !== "undefined" && imAll) {
			for (key in imAll) if (Object.prototype.hasOwnProperty.call(imAll, key) && key) {
				key = String(key);
				set[key] = true;
				n++;
				stem = stemOf(key);
				if (!stems[stem]) stems[stem] = [];
				stems[stem].push(key);
			}
		}
		openSetCache.list = src;
		openSetCache.set = n ? set : null;
		openSetCache.stems = stems;
		openSetCache.n = n;
		openSetCache.predSig = null;
		return n ? set : null;
	}

	function keyInOpenFolder(key) {
		var set = openImageSet(), ps, pd, i, loaded, ld, idx;
		if (!set) return true;
		if (key == null || key === "") return false;
		key = String(key);
		if (set[key]) return true;
		ps = stemOf(key);
		pd = dirPrefix(key);
		idx = openSetCache.stems && openSetCache.stems[ps];
		if (!idx) return false;
		for (i = 0; i < idx.length; i++) {
			loaded = idx[i];
			ld = dirPrefix(loaded);
			if (pd === ld || !pd) return true;
		}
		return false;
	}

	function hasPredictionsInFolder() {
		var images, key;
		if (!predictions || !predictions.images) return false;
		openImageSet();
		if (openSetCache.predSig === predictions) return openSetCache.hasPred;
		images = predictions.images;
		for (key in images) {
			if (!Object.prototype.hasOwnProperty.call(images, key) || !images[key]) continue;
			if (keyInOpenFolder(key)) {
				openSetCache.predSig = predictions;
				openSetCache.hasPred = true;
				return true;
			}
		}
		openSetCache.predSig = predictions;
		openSetCache.hasPred = false;
		return false;
	}

	function predictionKeysInFolder() {
		var images, key, out = [];
		if (!predictions || !predictions.images) return out;
		images = predictions.images;
		for (key in images) {
			if (!Object.prototype.hasOwnProperty.call(images, key) || !images[key]) continue;
			if (keyInOpenFolder(key)) out.push(key);
		}
		return out;
	}

	function findFrame(doc, name) {
		if (!doc || !doc.images || !name) return null;
		var images = doc.images, hit, bare, stem, prefix, i, key, img, label, loose = null;
		function usable(entry, keyName) {
			return !!(entry && entry.annotations && entry.annotations.length && keyInOpenFolder(keyName));
		}
		if (usable(images[name], name)) return images[name];
		bare = (typeof bareImageName === "function") ? bareImageName(name) : name;
		if (bare !== name && usable(images[bare], bare)) return images[bare];
		stem = stemOf(name);
		if (stem !== name && usable(images[stem], stem)) return images[stem];
		prefix = dirPrefix(name);
		if (prefix && usable(images[prefix + "/" + stem], prefix + "/" + stem)) return images[prefix + "/" + stem];
		for (key in images) {
			if (!Object.prototype.hasOwnProperty.call(images, key) || !images[key]) continue;
			img = images[key];
			label = img.imageName || key;
			if (stemOf(label) !== stem && stemOf(key) !== stem) continue;
			if (!keyInOpenFolder(key)) continue;
			if (label === name || key === name) return img;
			if (!loose) loose = img;
		}
		return loose;
	}

	function hasUserAnnotations() {
		var stored, i, obj;
		if (typeof imName === "undefined" || !imName) return false;
		stored = allAnnotations && allAnnotations.images && ((typeof frameImageEntry === "function") ? frameImageEntry(allAnnotations.images, imName) : allAnnotations.images[imName]);
		if (stored && stored.annotations && stored.annotations.length) return true;
		if (typeof brd === "undefined" || !brd || !brd.objectsList) return false;
		for (i = 0; i < brd.objectsList.length; i++) {
			obj = brd.objectsList[i];
			if (!obj || !obj.getType || obj.getType() !== "polygon" || obj._liveSuggest) continue;
			if (obj.getAttribute && obj.getAttribute("visible") === false) continue;
			return true;
		}
		return false;
	}

	function restyleSuggest(poly) {
		var i;
		try {
			poly.setAttribute({ fillColor: "#f0b429", fillOpacity: 0.18 });
			for (i = 0; poly.borders && i < poly.borders.length; i++) {
				poly.borders[i].setAttribute({ strokeColor: "#e6a100", strokeWidth: 2, dash: 2 });
			}
		} catch (e) {}
	}

	function restyleNormal(poly) {
		var i, color = (typeof boxborder !== "undefined") ? boxborder : "#4fe2ff";
		var width = (typeof boxborderwidth !== "undefined") ? boxborderwidth : 2;
		try {
			poly.setAttribute({ fillColor: "none", fillOpacity: 0 });
			for (i = 0; poly.borders && i < poly.borders.length; i++) {
				poly.borders[i].setAttribute({ strokeColor: color, strokeWidth: width, dash: 0 });
			}
		} catch (e) {}
	}

	function placeBox(ann, frameW, frameH) {
		var sx = 1, sy = 1, poly;
		if (!(ann && ann.startPoint && ann.diagPoint && ann.startPoint.length > 1 && ann.diagPoint.length > 1)) return null;
		if (frameW > 0 && frameH > 0 && typeof imWidth !== "undefined" && imWidth > 0 && imHeight > 0) {
			sx = imWidth / frameW;
			sy = imHeight / frameH;
		}
		try {
			poly = createPolygon(
				[ann.startPoint[0] * sx, ann.startPoint[1] * sy],
				[ann.diagPoint[0] * sx, ann.diagPoint[1] * sy]
			);
		} catch (e) { return null; }
		poly.annotation = {
			group: ann.group || "",
			brand: ann.brand || "",
			tpoint: (typeof tpointText === "function") ? tpointText(ann.tpoint || "") : (ann.tpoint || ""),
			hits: 1
		};
		poly._liveSuggest = true;
		poly._liveConf = (typeof annotationConfidence === "function") ? annotationConfidence(ann) : null;
		restyleSuggest(poly);
		return poly;
	}

	function predictionsApply() {
		if (!predictions || typeof predictions !== "object") return false;
		var tagged = predictions.project;
		if (tagged != null && String(tagged) !== "") {
			var project = currentProject();
			if (project && String(tagged) !== String(project)) return false;
		}
		if (openImageSet() && !hasPredictionsInFolder()) return false;
		return true;
	}

	function clearShownPredictions() {
		var copy = shown.slice(), i;
		clearingPredictions = true;
		shown = [];
		dismiss = false;
		clearUi();
		for (i = 0; i < copy.length; i++) {
			if (copy[i] && typeof removePolygon === "function") removePolygon(copy[i]);
		}
		clearingPredictions = false;
		dismiss = false;
	}

	function frameHasAiStatus(name) {
		var meta, stored;
		if (!name) return false;
		if (typeof annoAiOf === "function") {
			meta = annoAiOf(name);
			if (meta && meta.status) return true;
		}
		stored = (typeof allAnnotations !== "undefined" && allAnnotations && allAnnotations.images)
			? ((typeof frameImageEntry === "function") ? frameImageEntry(allAnnotations.images, name) : allAnnotations.images[name])
			: null;
		return !!(stored && stored.aiStatus);
	}

	function showForCurrent() {
		var frame, list, i, poly, n;
		if (!connected || dismiss || !predictionsApply()) return;
		if (typeof imName === "undefined" || !imName) return;
		if (typeof brd === "undefined" || !brd || typeof createPolygon !== "function") return;
		if (frameHasAiStatus(imName)) return;
		if (hasUserAnnotations()) return;
		if (shown.length) return;
		ensureReviewed();
		frame = findFrame(predictions, imName);
		if (!frame || !frame.annotations || !frame.annotations.length) return;
		list = pickNonOverlapping(frame.annotations, frame.width, frame.height, imName);
		n = list.length > 80 ? 80 : list.length;
		for (i = 0; i < n; i++) {
			poly = placeBox(list[i], frame.width, frame.height);
			if (!poly) continue;
			poly._liveFrame = imName;
			shown.push(poly);
		}
		if (!shown.length) return;
		renderUi();
		startFollow();
	}

	function stop(e) {
		e.stopPropagation();
		if (e.preventDefault) e.preventDefault();
	}

	function stopFollow() {
		if (followTimer) {
			clearInterval(followTimer);
			followTimer = null;
		}
	}

	function clearUi() {
		stopFollow();
		var bar = document.getElementById("livePredictBar");
		var chips = document.getElementById("livePredictChips");
		if (bar && bar.parentNode) bar.parentNode.removeChild(bar);
		if (chips && chips.parentNode) chips.parentNode.removeChild(chips);
	}

	function confPct(poly) {
		if (!poly || typeof poly._liveConf !== "number" || !isFinite(poly._liveConf)) return "";
		var pct = poly._liveConf <= 1 ? Math.round(poly._liveConf * 100) : Math.round(poly._liveConf);
		return pct + "%";
	}

	var batchTouched = false;

	function confClass(poly) {
		var pct;
		if (!poly || typeof poly._liveConf !== "number" || !isFinite(poly._liveConf)) return "";
		pct = poly._liveConf <= 1 ? Math.round(poly._liveConf * 100) : Math.round(poly._liveConf);
		if (pct < 50) return "conf-low";
		if (pct < 80) return "conf-mid";
		return "conf-high";
	}


	function chipText(poly) {
		var ann = poly.annotation || {};
		var text = (ann.brand || "—") + " · " + (ann.tpoint || "—");
		if (typeof poly._liveConf === "number") {
			var pct = poly._liveConf <= 1 ? Math.round(poly._liveConf * 100) : Math.round(poly._liveConf);
			text += " · " + pct + "%";
		}
		return text;
	}

	function chipShort(poly) {
		var ann = poly.annotation || {};
		var brand = ann.brand || "—";
		var pct = confPct(poly);
		return pct ? (brand + " " + pct) : brand;
	}

	function hitRects(a, b, pad) {
		if (!a || !b) return false;
		pad = pad || 0;
		return !(a.left + a.width + pad <= b.left || b.left + b.width + pad <= a.left || a.top + a.height + pad <= b.top || b.top + b.height + pad <= a.top);
	}

	function clampRect(r, view, margin) {
		var left = r.left, top = r.top;
		if (left + r.width > view.right - margin) left = view.right - margin - r.width;
		if (left < view.left + margin) left = view.left + margin;
		if (top + r.height > view.bottom - margin) top = view.bottom - margin - r.height;
		if (top < view.top + margin) top = view.top + margin;
		return { left: left, top: top, width: r.width, height: r.height };
	}

	function barRect() {
		var bar = document.getElementById("livePredictBar");
		if (!bar) return null;
		return { left: bar.offsetLeft, top: bar.offsetTop, width: bar.offsetWidth, height: bar.offsetHeight };
	}

	function blockedBy(r, obstacles, bar, pad) {
		var i;
		if (bar && hitRects(r, bar, pad)) return true;
		for (i = 0; i < obstacles.length; i++) if (hitRects(r, obstacles[i], pad)) return true;
		return false;
	}

	function findSlot(cw, ch, prefer, view, obstacles, bar, margin, pad) {
		var cands = [], i, r, rows, cols, y, x, dy, dx, seen, key;
		function add(left, top) {
			r = clampRect({ left: left, top: top, width: cw, height: ch }, view, margin);
			cands.push(r);
		}
		if (prefer) {
			add(prefer.left, prefer.top);
			add(prefer.left, prefer.top - ch - 6);
			add(prefer.left, prefer.top + (prefer.height || 0) + 6);
			add(prefer.left + (prefer.width || 0) - cw, prefer.top - ch - 6);
			add(prefer.left + (prefer.width || 0) - cw, prefer.top + (prefer.height || 0) + 6);
			add(prefer.left + ((prefer.width || 0) - cw) / 2, prefer.top - ch - 6);
			add(prefer.left + ((prefer.width || 0) - cw) / 2, prefer.top + (prefer.height || 0) + 6);
			add(prefer.left + (prefer.width || 0) + 6, prefer.top);
			add(prefer.left - cw - 6, prefer.top);
			add(prefer.left, prefer.top - 2 * (ch + 6));
			add(prefer.left, prefer.top + (prefer.height || 0) + 6 + ch + 6);
			add(prefer.left + (prefer.width || 0) + 6, prefer.top - ch - 6);
			add(prefer.left - cw - 6, prefer.top - ch - 6);
			add(prefer.left + (prefer.width || 0) + 6, prefer.top + (prefer.height || 0) + 6);
			add(prefer.left - cw - 6, prefer.top + (prefer.height || 0) + 6);
			if (bar) {
				add(bar.left + bar.width + 8, bar.top);
				add(bar.left, bar.top + bar.height + 6);
				add(view.left + margin, bar.top + bar.height + 6);
			}
		}
		rows = [];
		cols = [];
		for (y = view.top + margin; y + ch <= view.bottom - margin + 0.5; y += Math.max(4, Math.floor(ch / 2))) rows.push(y);
		for (x = view.left + margin; x + cw <= view.right - margin + 0.5; x += 8) cols.push(x);
		if (prefer) {
			dy = prefer.top;
			dx = prefer.left;
			rows.sort(function (a, b) { return Math.abs(a - dy) - Math.abs(b - dy); });
			cols.sort(function (a, b) { return Math.abs(a - dx) - Math.abs(b - dx); });
		}
		for (i = 0; i < rows.length; i++) {
			for (x = 0; x < cols.length; x++) add(cols[x], rows[i]);
		}
		seen = {};
		for (i = 0; i < cands.length; i++) {
			r = cands[i];
			if (r.width > view.right - view.left - 2 * margin + 0.5) continue;
			if (r.left < view.left + margin - 0.5 || r.top < view.top + margin - 0.5) continue;
			if (r.left + r.width > view.right - margin + 0.5) continue;
			if (r.top + r.height > view.bottom - margin + 0.5) continue;
			key = Math.round(r.left) + "," + Math.round(r.top);
			if (seen[key]) continue;
			seen[key] = true;
			if (!blockedBy(r, obstacles, bar, pad)) return r;
		}
		return null;
	}

	function boardRect(node, board) {
		var el, left, top, w, h, root;
		if (!node || !board) return null;
		w = node.offsetWidth || 0;
		h = node.offsetHeight || 0;
		left = node.offsetLeft || 0;
		top = node.offsetTop || 0;
		el = node.offsetParent;
		root = board;
		while (el && el !== root && el !== document.body) {
			left += el.offsetLeft || 0;
			top += el.offsetTop || 0;
			if (el.scrollTop) top -= el.scrollTop;
			if (el.scrollLeft) left -= el.scrollLeft;
			el = el.offsetParent;
		}
		return { left: left, top: top, width: w, height: h };
	}

	function rectRight(r) {
		if (!r) return 0;
		if (typeof r.right === "number") return r.right;
		return r.left + (r.width || 0);
	}

	function rectBottom(r) {
		if (!r) return 0;
		if (typeof r.bottom === "number") return r.bottom;
		return r.top + (r.height || 0);
	}

	function intersectRects(a, b) {
		var L, T, R, B;
		if (!a || !b) return null;
		L = Math.max(a.left, b.left);
		T = Math.max(a.top, b.top);
		R = Math.min(rectRight(a), rectRight(b));
		B = Math.min(rectBottom(a), rectBottom(b));
		if (R <= L || B <= T) return null;
		return { left: L, top: T, width: R - L, height: B - T };
	}

	function overflowDockRect(view, bar, margin, dockW, side) {
		var top = view.top + margin, left, height;
		if (side === "left") {
			left = view.left + margin;
			if (bar && top < bar.top + bar.height + 6) top = bar.top + bar.height + 6;
		} else {
			left = view.right - margin - dockW;
		}
		height = view.bottom - margin - top;
		if (height < 48) {
			top = view.top + margin;
			height = view.bottom - margin - top;
		}
		return { left: left, top: top, width: dockW, height: Math.max(0, height) };
	}

	function evictCount(slots, box, pad) {
		var n = 0, i;
		for (i = 0; i < slots.length; i++) if (hitRects(slots[i], box, pad)) n++;
		return n;
	}

	function renderUi() {
		var board = document.getElementById("box");
		var bar, label, hint, chips, i, chip, text, yes, no, num, svg, tip, hilite, badge, cls;
		if (!board) return;
		hotId = "";
		if (hotTimer) { clearTimeout(hotTimer); hotTimer = null; }
		clearUi();
		bar = document.createElement("div");
		bar.id = "livePredictBar";
		bar.title = "Σύρε για μετακίνηση (διπλό κλικ για επαναφορά)";
		var grip = document.createElement("span");
		grip.className = "liveBarGrip";
		grip.textContent = "⋮⋮";
		bar.appendChild(grip);
		label = document.createElement("span");
		label.textContent = "Προβλ. " + shown.length;
		bar.appendChild(label);
		bar.appendChild(actionButton("Όλες", "all"));
		bar.appendChild(actionButton("Καμία", "none"));
		if (lowShown().length) bar.appendChild(actionButton("Κόκκινα " + lowShown().length, "low"));
		bar.addEventListener("mousedown", stop);
		bar.addEventListener("pointerdown", function (e) {
			stop(e);
			if (e.target && e.target.closest && e.target.closest("button")) return;
			var sx = e.clientX, sy = e.clientY;
			var sl = bar.offsetLeft, st = bar.offsetTop;
			bar.classList.add("is-dragging");
			function onMove(ev) {
				var bw = board.clientWidth || 0, bh = board.clientHeight || 0;
				var nl = Math.max(4, Math.min(Math.max(4, bw - bar.offsetWidth - 4), sl + (ev.clientX - sx)));
				var nt = Math.max(4, Math.min(Math.max(4, bh - bar.offsetHeight - 4), st + (ev.clientY - sy)));
				bar.style.left = Math.round(nl) + "px";
				bar.style.top = Math.round(nt) + "px";
			}
			function onUp() {
				bar.classList.remove("is-dragging");
				window.removeEventListener("pointermove", onMove);
				window.removeEventListener("pointerup", onUp);
				try { localStorage.setItem("annotool.predictBarPos", JSON.stringify({ left: bar.offsetLeft, top: bar.offsetTop })); } catch (err) {}
			}
			window.addEventListener("pointermove", onMove);
			window.addEventListener("pointerup", onUp);
		});
		bar.addEventListener("dblclick", function (e) {
			if (e.target && e.target.closest && e.target.closest("button")) return;
			bar.style.left = "8px";
			bar.style.top = "8px";
			try { localStorage.removeItem("annotool.predictBarPos"); } catch (err) {}
		});
		bar.addEventListener("click", onBarClick);
		board.appendChild(bar);
		try {
			var savedPos = JSON.parse(localStorage.getItem("annotool.predictBarPos") || "null");
			if (savedPos && typeof savedPos.left === "number" && typeof savedPos.top === "number") {
				var bw0 = board.clientWidth || 0, bh0 = board.clientHeight || 0;
				bar.style.left = Math.max(4, Math.min(Math.max(4, bw0 - bar.offsetWidth - 4), Math.round(savedPos.left))) + "px";
				bar.style.top = Math.max(4, Math.min(Math.max(4, bh0 - bar.offsetHeight - 4), Math.round(savedPos.top))) + "px";
			}
		} catch (errPos) {}
		chips = document.createElement("div");
		chips.id = "livePredictChips";
		svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
		svg.setAttribute("class", "liveLeaders");
		svg.setAttribute("aria-hidden", "true");
		chips.appendChild(svg);
		hilite = document.createElement("div");
		hilite.className = "liveBoxHilite";
		chips.appendChild(hilite);
		for (i = 0; i < shown.length; i++) {
			badge = document.createElement("div");
			badge.className = "liveBoxBadge";
			badge.setAttribute("data-for", shown[i].id);
			badge.textContent = String(i + 1);
			cls = confClass(shown[i]);
			if (cls) badge.className += " " + cls;
			chips.appendChild(badge);
			chip = document.createElement("div");
			chip.className = "liveChip";
			if (cls) chip.className += " " + cls;
			chip.setAttribute("data-id", shown[i].id);
			chip.setAttribute("tabindex", "0");
			num = document.createElement("span");
			num.className = "liveChipNum";
			num.textContent = String(i + 1);
			text = document.createElement("span");
			text.className = "liveChipText";
			text.textContent = chipShort(shown[i]);
			yes = actionButton("✓", "yes");
			yes.className = "liveChipMini";
			yes.setAttribute("title", "Ναι");
			yes.setAttribute("aria-label", "Ναι");
			no = actionButton("✗", "no");
			no.className = "liveChipMini";
			no.setAttribute("title", "Όχι");
			no.setAttribute("aria-label", "Όχι");
			text.title = "Διπλό κλικ για επιλογή & γρήγορη αλλαγή location/brand";
			chip.appendChild(num);
			chip.appendChild(text);
			chip.appendChild(yes);
			chip.appendChild(no);
			chip.addEventListener("mousedown", stop);
			chip.addEventListener("pointerdown", stop);
			chip.addEventListener("click", onChipAction);
			chip.addEventListener("mouseenter", onChipEnter);
			chip.addEventListener("mouseleave", onChipLeave);
			chip.addEventListener("focusin", onChipEnter);
			chip.addEventListener("focusout", onChipLeave);
			chips.appendChild(chip);
		}
		tip = document.createElement("div");
		tip.id = "liveChipTip";
		tip.innerHTML = '<span class="liveChipTipText"></span>';
		tip.appendChild(actionButton("Ναι", "yes"));
		tip.appendChild(actionButton("Όχι", "no"));
		tip.addEventListener("mousedown", stop);
		tip.addEventListener("pointerdown", stop);
		tip.addEventListener("click", onChipAction);
		tip.addEventListener("mouseenter", onChipEnter);
		tip.addEventListener("mouseleave", onChipLeave);
		chips.appendChild(tip);
		(function () {
			var dock = document.createElement("div");
			var park = document.createElement("div");
			var list = document.createElement("div");
			dock.id = "liveChipOverflow";
			park.className = "liveChipTipPark";
			park.setAttribute("aria-hidden", "true");
			list.className = "liveChipOverflowList";
			dock.appendChild(park);
			dock.appendChild(list);
			dock.addEventListener("mousedown", stop);
			dock.addEventListener("pointerdown", stop);
			dock.addEventListener("wheel", function (e) { e.stopPropagation(); }, true);
			chips.appendChild(dock);
		}());
		chips.addEventListener("dblclick", function (e) {
			if (e.target && e.target.closest && e.target.closest("button")) return;
			var el = e.target && e.target.closest ? e.target.closest(".liveChip, #liveChipTip") : null;
			if (!el) return;
			var pid = el.getAttribute("data-id") || (el.id === "liveChipTip" ? hotId : "");
			var poly = polyById(pid);
			if (!poly) return;
			stop(e);
			acceptPoly(poly);
			try {
				if (typeof dehighlightAllObj === "function") dehighlightAllObj();
				if (typeof highlighted !== "undefined" && highlighted && highlighted.push && typeof brd !== "undefined") {
					highlighted.push(brd, poly);
				}
			} catch (errSel) {}
			var col3 = document.getElementById("col3");
			if (col3) {
				col3.classList.remove("anno-tpoint-pulse");
				void col3.offsetWidth;
				col3.classList.add("anno-tpoint-pulse");
				setTimeout(function () { col3.classList.remove("anno-tpoint-pulse"); }, 1100);
			}
		});
		board.appendChild(chips);
		placeChips();
	}

	function actionButton(label, act) {
		var btn = document.createElement("button");
		btn.type = "button";
		btn.setAttribute("data-act", act);
		btn.textContent = label;
		return btn;
	}

	function polyById(id) {
		var i;
		for (i = 0; i < shown.length; i++) if (shown[i] && shown[i].id === id) return shown[i];
		return null;
	}

	function dropShown(poly) {
		var next = [], i;
		for (i = 0; i < shown.length; i++) if (shown[i] !== poly) next.push(shown[i]);
		shown = next;
	}

	function acceptPoly(poly, opts) {
		opts = opts || {};
		if (!poly || !poly._liveSuggest) return;
		poly._liveSuggest = false;
		poly._liveFromSuggest = true;
		restyleNormal(poly);
		if (!poly.annotation) poly.annotation = { group: "", brand: "", tpoint: "", hits: 1 };
		poly.annotation.fromSuggest = true;
		poly.annotation.origin = "accepted";
		poly.annotation.suggest_class = String(poly.annotation.brand || "").trim() + "|" + String(poly.annotation.tpoint || "").trim();
		if (typeof poly._liveConf === "number" && isFinite(poly._liveConf)) {
			poly.annotation.suggest_conf = Math.round(poly._liveConf * 1000) / 1000;
		}
		try {
			var _sd = (typeof getPolyStartDiag === "function") ? getPolyStartDiag(poly) : null;
			var _w = (typeof imWidth === "number" && imWidth > 0) ? imWidth : 0;
			var _h = (typeof imHeight === "number" && imHeight > 0) ? imHeight : 0;
			if (_sd && _sd.start && _sd.diag && _w > 0 && _h > 0) {
				var _x1 = Math.min(_sd.start[0], _sd.diag[0]) / _w;
				var _y1 = Math.min(_sd.start[1], _sd.diag[1]) / _h;
				var _x2 = Math.max(_sd.start[0], _sd.diag[0]) / _w;
				var _y2 = Math.max(_sd.start[1], _sd.diag[1]) / _h;
				poly.annotation.suggest_box = [
					Math.round(_x1 * 10000) / 10000,
					Math.round(_y1 * 10000) / 10000,
					Math.round(_x2 * 10000) / 10000,
					Math.round(_y2 * 10000) / 10000
				];
			}
		} catch (e) {}
		if (!poly.annotation.timestamp) poly.annotation.timestamp = new Date().toISOString();
		if ((!poly.annotation.brand || !poly.annotation.tpoint) && typeof nullAnnoFlag !== "undefined") nullAnnoFlag++;
		if (opts.defer) return;
		dropShown(poly);
		try { storeAnnotationImg(); } catch (e) {}
		if (!shown.length) clearUi();
		else renderUi();
	}

	function recordRejection(poly) {
		var ann, sd, x1, y1, x2, y2, name, entry, cls, have;
		if (!poly) return;
		ensureReviewed();
		ann = poly.annotation || {};
		try { sd = (typeof getPolyStartDiag === "function") ? getPolyStartDiag(poly) : null; }
		catch (e) { sd = null; }
		if (!sd || !sd.start || !sd.diag) return;
		x1 = sd.start[0];
		y1 = sd.start[1];
		x2 = sd.diag[0];
		y2 = sd.diag[1];
		name = (typeof imName !== "undefined" && imName) ? imName : "";
		if (!name || !keyInOpenFolder(name)) return;
		if (poly._liveFrame && !keyInOpenFolder(poly._liveFrame)) return;
		cls = rejectClass(ann.brand, ann.tpoint);
		entry = {
			brand: cls.brand,
			tpoint: cls.tpoint,
			x: Math.min(x1, x2),
			y: Math.min(y1, y2),
			width: Math.abs(x2 - x1),
			height: Math.abs(y2 - y1),
			confidence: (typeof poly._liveConf === "number") ? poly._liveConf : null
		};
		if (!rejected[name]) rejected[name] = [];
		have = rejected[name];
		if (overlapsRejected(entry, have) || overlapsRejected(entry, rejectedForFrame(name))) return;
		have.push(entry);
		saveRejected();
		if (connected && !flushing) scheduleChange();
	}

	function rejectPoly(poly) {
		if (!poly) return;
		dropShown(poly);
		if (typeof removePolygon === "function") removePolygon(poly);
		if (!shown.length) {
			dismiss = true;
			clearUi();
		} else renderUi();
	}

	function acceptAll() {
		var copy = shown.slice(), i;
		if (!copy.length) return;
		if (typeof brd !== "undefined" && brd && brd.suspendUpdate) brd.suspendUpdate();
		for (i = 0; i < copy.length; i++) acceptPoly(copy[i], { defer: true });
		if (typeof brd !== "undefined" && brd && brd.unsuspendUpdate) brd.unsuspendUpdate();
		shown = [];
		clearUi();
		try { if (typeof storeAnnotationImg === "function") storeAnnotationImg(); } catch (e) {}
	}

	function rejectAll() {
		var copy = shown.slice(), i;
		dismiss = true;
		shown = [];
		clearUi();
		for (i = 0; i < copy.length; i++) {
			if (typeof removePolygon === "function") removePolygon(copy[i]);
		}
	}

	// Shift+D: reject every pending suggestion on this frame (each one is recorded
	// as a negative via the removePolygon hook), keep manual/accepted boxes, then go next.
	function rejectAndNext() {
		var list = [], i, obj;
		try {
			rejectAll();
			if (typeof brd !== "undefined" && brd && brd.objectsList) {
				for (i = 0; i < brd.objectsList.length; i++) {
					obj = brd.objectsList[i];
					if (obj && obj._liveSuggest) list.push(obj);
				}
			}
			for (i = 0; i < list.length; i++) if (typeof removePolygon === "function") removePolygon(list[i]);
			try { if (typeof storeAnnotationImg === "function") storeAnnotationImg(); } catch (e) {}
		} finally {
			if (typeof loadNextImg === "function") loadNextImg();
		}
	}

	function lowShown() {
		var out = [], i;
		for (i = 0; i < shown.length; i++) if (confClass(shown[i]) === "conf-low") out.push(shown[i]);
		return out;
	}

	function batchFinish() {
		if (!batchTouched) return;
		batchTouched = false;
		if (!shown.length) { dismiss = true; clearUi(); }
		else renderUi();
	}

	function rejectLow() {
		var low = lowShown(), i;
		if (!low.length || typeof removePolygon !== "function") return;
		batchTouched = false;
		window.__liveBatchDelete = true;
		if (typeof brd !== "undefined" && brd && brd.suspendUpdate) brd.suspendUpdate();
		try {
			for (i = 0; i < low.length; i++) removePolygon(low[i]);
		} finally {
			if (typeof brd !== "undefined" && brd && brd.unsuspendUpdate) brd.unsuspendUpdate();
			window.__liveBatchDelete = false;
		}
		batchFinish();
	}

	function onBarClick(e) {
		var act = e.target && e.target.getAttribute && e.target.getAttribute("data-act");
		if (act === "all") acceptAll();
		else if (act === "none") rejectAll();
		else if (act === "low") rejectLow();
	}

	function eventHostId(e) {
		var host = e && e.currentTarget;
		return host && host.getAttribute ? (host.getAttribute("data-id") || "") : "";
	}

	function onChipAction(e) {
		var act = e.target && e.target.getAttribute && e.target.getAttribute("data-act");
		var poly = polyById(eventHostId(e));
		if (!act || !poly) return;
		if (act === "yes") acceptPoly(poly);
		else if (act === "no") rejectPoly(poly);
	}

	function onChipEnter(e) {
		var id = eventHostId(e);
		if (!id) return;
		if (hotTimer) { clearTimeout(hotTimer); hotTimer = null; }
		hotId = id;
		paintHot();
	}

	function onChipLeave(e) {
		var id = eventHostId(e);
		if (hotTimer) clearTimeout(hotTimer);
		hotTimer = setTimeout(function () {
			hotTimer = null;
			if (hotId === id) {
				hotId = "";
				paintHot();
			}
		}, 140);
	}

	function activeHotId() {
		var i;
		if (hotId && polyById(hotId)) return hotId;
		if (typeof highlighted !== "undefined" && highlighted && highlighted.length) {
			for (i = 0; i < shown.length; i++) {
				if (shown[i] && highlighted.indexOf(shown[i]) >= 0) return shown[i].id;
			}
		}
		return "";
	}

	function boxScreen(poly) {
		var sd, c1, c2, x1, y1, x2, y2;
		if (typeof JXG === "undefined" || typeof getPolyStartDiag !== "function") return null;
		sd = getPolyStartDiag(poly);
		c1 = new JXG.Coords(JXG.COORDS_BY_USER, sd.start, brd);
		c2 = new JXG.Coords(JXG.COORDS_BY_USER, sd.diag, brd);
		x1 = c1.scrCoords[1];
		y1 = c1.scrCoords[2];
		x2 = c2.scrCoords[1];
		y2 = c2.scrCoords[2];
		return { left: Math.min(x1, x2), top: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) };
	}

	function visibleBoard(board) {
		var r = board.getBoundingClientRect();
		var left = Math.max(r.left, 0);
		var top = Math.max(r.top, 0);
		var right = Math.min(r.right, window.innerWidth || r.right);
		var bottom = Math.min(r.bottom, window.innerHeight || r.bottom);
		if (right < left) right = left;
		if (bottom < top) bottom = top;
		return { left: left - r.left, top: top - r.top, right: right - r.left, bottom: bottom - r.top };
	}

	function chipNodeList(chips) {
		var nodes = [], i, list;
		if (!chips) return nodes;
		list = chips.querySelectorAll(".liveChip");
		for (i = 0; i < list.length; i++) nodes.push(list[i]);
		return nodes;
	}

	function sortPlaceOrder(items, view) {
		items.sort(function (a, b) {
			var ea = Math.min(a.rect.left - view.left, view.right - (a.rect.left + a.rect.width));
			var eb = Math.min(b.rect.left - view.left, view.right - (b.rect.left + b.rect.width));
			if (ea !== eb) return ea - eb;
			return a.rect.left - b.rect.left;
		});
		return items;
	}

	function drawLeaders(svg, lines, view) {
		var ns = "http://www.w3.org/2000/svg", i, g, a, b, line, board, w, h;
		while (svg.firstChild) svg.removeChild(svg.firstChild);
		board = document.getElementById("box");
		w = (board && board.clientWidth) || view.right || 1;
		h = (board && board.clientHeight) || view.bottom || 1;
		svg.setAttribute("viewBox", "0 0 " + w + " " + h);
		svg.setAttribute("width", "100%");
		svg.setAttribute("height", "100%");
		svg.setAttribute("preserveAspectRatio", "none");
		for (i = 0; i < lines.length; i++) {
			g = document.createElementNS(ns, "g");
			a = document.createElementNS(ns, "line");
			b = document.createElementNS(ns, "line");
			line = lines[i];
			a.setAttribute("x1", line.x1); a.setAttribute("y1", line.y1);
			a.setAttribute("x2", line.x2); a.setAttribute("y2", line.y2);
			a.setAttribute("class", "liveLeaderShadow");
			b.setAttribute("x1", line.x1); b.setAttribute("y1", line.y1);
			b.setAttribute("x2", line.x2); b.setAttribute("y2", line.y2);
			b.setAttribute("class", line.hot ? "liveLeaderHot" : "liveLeader");
			g.appendChild(a);
			g.appendChild(b);
			svg.appendChild(g);
		}
	}

	function leaderEnds(chip, box) {
		var cx, cy, px, py, bx, by;
		if (hitRects(chip, box, -2)) return null;
		cx = chip.left + chip.width / 2;
		cy = chip.top + chip.height / 2;
		bx = Math.min(Math.max(cx, box.left), box.left + box.width);
		by = Math.min(Math.max(cy, box.top), box.top + box.height);
		px = cx;
		py = cy;
		if (box.left + box.width < chip.left) px = chip.left;
		else if (box.left > chip.left + chip.width) px = chip.left + chip.width;
		else px = Math.min(Math.max(bx, chip.left + 4), chip.left + chip.width - 4);
		if (box.top + box.height < chip.top) py = chip.top;
		else if (box.top > chip.top + chip.height) py = chip.top + chip.height;
		else py = Math.min(Math.max(by, chip.top + 4), chip.top + chip.height - 4);
		return { x1: px, y1: py, x2: bx, y2: by };
	}

	function paintHot() {
		var board = document.getElementById("box");
		var chips = document.getElementById("livePredictChips");
		var tip, hilite, nodes, i, id, node, poly, rect, text, slot, view, bar, obstacles, r, pad, dock, list, park, lr, pr, wrapW, cls;
		if (!board || !chips) return;
		id = activeHotId();
		nodes = chipNodeList(chips);
		tip = document.getElementById("liveChipTip");
		hilite = chips.querySelector(".liveBoxHilite");
		for (i = 0; i < nodes.length; i++) {
			node = nodes[i];
			if (node.getAttribute("data-id") === id) node.classList.add("is-hot");
			else node.classList.remove("is-hot");
		}
		if (!id || !tip) {
			if (tip) {
				tip.classList.remove("on", "conf-low", "conf-mid", "conf-high");
				tip.removeAttribute("data-id");
			}
			if (hilite) hilite.classList.remove("on");
			return;
		}
		poly = polyById(id);
		rect = poly ? boxScreen(poly) : null;
		if (hilite) {
			if (rect) {
				hilite.style.left = Math.round(rect.left) + "px";
				hilite.style.top = Math.round(rect.top) + "px";
				hilite.style.width = Math.round(rect.width) + "px";
				hilite.style.height = Math.round(rect.height) + "px";
				hilite.classList.add("on");
			} else hilite.classList.remove("on");
		}
		tip.setAttribute("data-id", id);
		text = tip.querySelector(".liveChipTipText");
		if (text) text.textContent = chipText(poly);
		tip.classList.remove("conf-low", "conf-mid", "conf-high");
		cls = confClass(poly);
		if (cls) tip.classList.add(cls);
		tip.classList.add("on");
		tip.style.visibility = "hidden";
		tip.style.left = "-4000px";
		tip.style.top = "0px";
		tip.style.maxHeight = "";
		view = visibleBoard(board);
		bar = barRect();
		node = null;
		for (i = 0; i < nodes.length; i++) if (nodes[i].getAttribute("data-id") === id) node = nodes[i];
		r = node ? (intersectRects(boardRect(node, board), view) || boardRect(node, board)) : { left: 8, top: 8, width: 0, height: 0 };
		obstacles = visibleChipRects(board, chips, view);
		dock = document.getElementById("liveChipOverflow");
		list = dock ? dock.querySelector(".liveChipOverflowList") : null;
		park = dock ? dock.querySelector(".liveChipTipPark") : null;
		if (list && dock.classList.contains("on")) {
			lr = boardRect(list, board);
			if (lr) obstacles.push(lr);
		}
		tip.classList.remove("in-park");
		tip.style.width = "";
		function tipFits(slot, pad) {
			return !!(slot && !blockedBy(slot, obstacles, bar, pad));
		}
		slot = findSlot(tip.offsetWidth || 220, tip.offsetHeight || 24, r, view, obstacles, bar, 4, 3);
		if (!tipFits(slot, 3)) slot = null;
		if (!slot && tip.offsetWidth > 180) {
			wrapW = Math.max(160, Math.min(tip.offsetWidth, Math.floor((view.right - view.left) * 0.4)));
			tip.classList.add("in-park");
			tip.style.width = wrapW + "px";
			slot = findSlot(tip.offsetWidth || wrapW, tip.offsetHeight || 24, r, view, obstacles, bar, 4, 3);
			if (!tipFits(slot, 3)) {
				tip.classList.remove("in-park");
				tip.style.width = "";
				tip.style.maxHeight = "";
				slot = null;
			}
		}
		if (!slot && park && dock && dock.classList.contains("on")) {
			pr = boardRect(park, board);
			if (pr && pr.width >= 8 && pr.height >= 8) {
				tip.classList.add("in-park");
				tip.style.width = Math.round(pr.width) + "px";
				tip.style.maxHeight = Math.round(pr.height) + "px";
				slot = { left: pr.left, top: pr.top, width: pr.width, height: Math.min(tip.offsetHeight || pr.height, pr.height) };
			}
		}
		if (!slot && bar) {
			slot = findSlot(tip.offsetWidth || 220, tip.offsetHeight || 24, { left: bar.left + bar.width + 8, top: bar.top, width: 1, height: bar.height }, view, obstacles, bar, 4, 3);
			if (!tipFits(slot, 3)) slot = null;
		}
		if (slot) {
			tip.style.left = Math.round(slot.left) + "px";
			tip.style.top = Math.round(slot.top) + "px";
		} else {
			tip.classList.remove("on");
			tip.classList.remove("in-park");
			tip.style.width = "";
			tip.style.maxHeight = "";
		}
		tip.style.visibility = "visible";
	}

	function visibleChipRects(board, chips, view) {
		var nodes = chipNodeList(chips), dock = document.getElementById("liveChipOverflow"), out = [], i, node, clip, r, list;
		for (i = 0; i < nodes.length; i++) {
			node = nodes[i];
			clip = view;
			if (dock && dock.contains(node) && dock.classList.contains("on")) {
				list = dock.querySelector(".liveChipOverflowList");
				clip = intersectRects(boardRect(list || dock, board), view) || view;
			}
			r = intersectRects(boardRect(node, board), clip || view);
			if (r && r.width >= 1 && r.height >= 1) out.push(r);
		}
		return out;
	}

	function showTestPredictions(list, frameW, frameH) {
		var i, poly, item;
		clearShownPredictions();
		dismiss = false;
		list = list || [];
		for (i = 0; i < list.length; i++) {
			item = list[i];
			poly = placeBox(item, frameW || item.frameW || 0, frameH || item.frameH || 0);
			if (!poly) continue;
			poly._liveFrame = (typeof imName !== "undefined") ? imName : "";
			shown.push(poly);
		}
		if (shown.length) {
			renderUi();
			startFollow();
		}
	}

	function placeChips() {
		var board = document.getElementById("box");
		var chips = document.getElementById("livePredictChips");
		var nodes, items, i, poly, rect, node, text, view, bar, margin, pad, placed, slot, svg, lines, ends, badge, id, hot;
		var dock, list, park, savedScroll, result, dockW, rightBox, leftBox, side, dockBox, overflow, obs, vr, tip;
		var t0 = performance.now();
		if (!board || !chips) { stopFollow(); return; }
		if (typeof document !== "undefined" && document.hidden) return;
		view = visibleBoard(board);
		margin = 4;
		pad = 3;
		bar = barRect();
		dock = document.getElementById("liveChipOverflow");
		list = dock ? dock.querySelector(".liveChipOverflowList") : null;
		park = dock ? dock.querySelector(".liveChipTipPark") : null;
		savedScroll = list ? list.scrollTop : 0;
		if (list) {
			nodes = chipNodeList(chips);
			for (i = 0; i < nodes.length; i++) {
				if (!dock.contains(nodes[i])) continue;
				nodes[i].classList.remove("is-overflow");
				nodes[i].style.width = "";
				chips.insertBefore(nodes[i], dock);
			}
		}
		if (dock) dock.classList.remove("on");
		tip = document.getElementById("liveChipTip");
		if (tip) {
			tip.classList.remove("in-park");
			tip.style.width = "";
			tip.style.maxHeight = "";
		}
		nodes = chipNodeList(chips);
		items = [];
		for (i = 0; i < nodes.length; i++) {
			node = nodes[i];
			poly = polyById(node.getAttribute("data-id"));
			if (!poly) continue;
			text = node.querySelector(".liveChipText");
			if (text) text.textContent = chipShort(poly);
			rect = boxScreen(poly);
			if (!rect) continue;
			items.push({
				node: node,
				poly: poly,
				rect: rect,
				cw: node.offsetWidth || 120,
				ch: node.offsetHeight || 22
			});
		}
		sortPlaceOrder(items, view);
		function tryPlace(extra) {
			var placed = [], overflow = [], i, slot, obs;
			for (i = 0; i < items.length; i++) {
				obs = placed.concat(extra || []);
				slot = findSlot(items[i].cw, items[i].ch, items[i].rect, view, obs, bar, margin, pad);
				if (slot) {
					items[i].slot = slot;
					items[i].overflow = false;
					placed.push(slot);
				} else {
					items[i].slot = null;
					items[i].overflow = true;
					overflow.push(items[i]);
				}
			}
			return { placed: placed, overflow: overflow };
		}
		result = tryPlace([]);
		if (result.overflow.length && dock && list) {
			dockW = 132;
			for (i = 0; i < result.overflow.length; i++) {
				if (result.overflow[i].cw + 8 > dockW) dockW = result.overflow[i].cw + 8;
			}
			dockW = Math.min(Math.max(dockW, 132), Math.max(132, Math.floor((view.right - view.left) * 0.34)));
			rightBox = overflowDockRect(view, bar, margin, dockW, "right");
			leftBox = overflowDockRect(view, bar, margin, dockW, "left");
			side = evictCount(result.placed, rightBox, pad) <= evictCount(result.placed, leftBox, pad) ? "right" : "left";
			dockBox = side === "right" ? rightBox : leftBox;
			result = tryPlace([dockBox]);
			overflow = result.overflow;
			overflow.sort(function (a, b) {
				var na = parseInt((a.node.querySelector(".liveChipNum") || {}).textContent, 10) || 0;
				var nb = parseInt((b.node.querySelector(".liveChipNum") || {}).textContent, 10) || 0;
				return na - nb;
			});
			dock.classList.add("on");
			dock.setAttribute("data-side", side);
			dock.style.left = Math.round(dockBox.left) + "px";
			dock.style.top = Math.round(dockBox.top) + "px";
			dock.style.width = Math.round(dockBox.width) + "px";
			dock.style.height = Math.round(dockBox.height) + "px";
			for (i = 0; i < overflow.length; i++) {
				overflow[i].node.classList.add("is-overflow");
				overflow[i].node.style.left = "";
				overflow[i].node.style.top = "";
				list.appendChild(overflow[i].node);
			}
			list.scrollTop = savedScroll;
		}
		for (i = 0; i < items.length; i++) {
			if (items[i].overflow) continue;
			items[i].node.classList.remove("is-overflow");
			items[i].node.style.left = Math.round(items[i].slot.left) + "px";
			items[i].node.style.top = Math.round(items[i].slot.top) + "px";
		}
		hot = activeHotId();
		lines = [];
		for (i = 0; i < items.length; i++) {
			if (items[i].overflow) {
				vr = intersectRects(boardRect(items[i].node, board), dock ? boardRect(dock, board) : view);
				if (!vr || vr.height < 6) {
					if (!dock) continue;
					vr = boardRect(dock, board);
					if (boardRect(items[i].node, board).top < vr.top) vr = { left: vr.left, top: vr.top, width: vr.width, height: 1 };
					else vr = { left: vr.left, top: vr.top + vr.height - 1, width: vr.width, height: 1 };
				}
				items[i].slot = vr;
			}
			ends = items[i].slot ? leaderEnds(items[i].slot, items[i].rect) : null;
			if (ends) {
				ends.hot = items[i].poly.id === hot;
				lines.push(ends);
			}
		}
		svg = chips.querySelector("svg.liveLeaders");
		if (svg) drawLeaders(svg, lines, view);
		for (i = 0; i < chips.children.length; i++) {
			badge = chips.children[i];
			if (!badge.classList || !badge.classList.contains("liveBoxBadge")) continue;
			id = badge.getAttribute("data-for");
			poly = polyById(id);
			rect = poly ? boxScreen(poly) : null;
			if (!rect) continue;
			badge.style.left = Math.round(rect.left) + "px";
			badge.style.top = Math.round(rect.top) + "px";
		}
		paintHot();
		if (window.AnnoPerf && typeof AnnoPerf.mark === "function") {
			AnnoPerf.mark("timer", "placeChips", performance.now() - t0, { chips: items.length });
		}
	}

	function startFollow() {
		if (followTimer) return;
		followTimer = setInterval(placeChips, 200);
	}

	function alive(poly) {
		return !!(poly && brd && brd.objects && brd.objects[poly.id]);
	}

	function onAccessError(err) {
		if (err && (err.name === "NotAllowedError" || err.name === "SecurityError")) {
			connected = false;
			stopPoll();
			paint();
		}
	}

	// "json όλων": asks the trainer for one export per cluster folder of this match
	// (built from the family index; the open folder from the live file), then downloads them.
	var EXPORT_REQUEST_FILE = "annotool_export_request.json";
	var EXPORT_RESPONSE_FILE = "annotool_export_response.json";
	var exportBusy = false;

	function exportSubdir(path) {
		var parts = String(path || "").split("/").filter(function (p) { return p; });
		var dir = Promise.resolve(dirHandle);
		parts.forEach(function (part) {
			dir = dir.then(function (d) { return d.getDirectoryHandle(part); });
		});
		return dir;
	}

	function downloadExportFiles(resp) {
		var files = [];
		(resp.files || []).forEach(function (f) {
			if (f && f.file) files.push({ file: f.file, type: "application/json" });
			if (f && f.csv) files.push({ file: f.csv, type: "text/csv" });
		});
		return exportSubdir(resp.folder).then(function (dir) {
			var chainDl = Promise.resolve(), n = 0;
			files.forEach(function (row) {
				chainDl = chainDl.then(function () {
					return dir.getFileHandle(row.file).then(function (h) { return h.getFile(); }).then(readText).then(function (text) {
						saveAs(new Blob([text], { type: row.type }), row.file);
						n++;
						return new Promise(function (r) { setTimeout(r, 400); });
					});
				});
			});
			return chainDl.then(function () { return n; });
		});
	}

	function exportAllFolders() {
		if (exportBusy) { note("η εξαγωγή όλων τρέχει ήδη"); return Promise.resolve(); }
		if (!connected || !dirHandle) { note("σύνδεσε πρώτα το «Ζωντανά» (φάκελος live_sync)"); return Promise.resolve(); }
		var id = String(Date.now()), started = Date.now(), LIMIT_MS = 10 * 60 * 1000;
		var request = { id: id, project: currentProject(), family: resolvedFamily(), requestedAt: new Date().toISOString() };
		exportBusy = true;
		toast("ζητήθηκε εξαγωγή όλων των φακέλων· περιμένω τον trainer…");
		function done() { exportBusy = false; }
		function wait() {
			return new Promise(function (r) { setTimeout(r, 2000); }).then(function () {
				return readNamed(EXPORT_RESPONSE_FILE).then(function (text) {
					var resp = null;
					try { resp = JSON.parse(text); } catch (e) { resp = null; }
					return resp;
				}, function () { return null; });
			}).then(function (resp) {
				if (resp && String(resp.id) === id) return resp;
				if (Date.now() - started > LIMIT_MS) throw new Error("ο trainer δεν απάντησε (μάλλον εκπαιδεύει ή είναι κλειστός ή χρειάζεται restart)");
				return wait();
			});
		}
		return Promise.resolve(flush(true)).then(function () {
			return writeAtomic(dirHandle, EXPORT_REQUEST_FILE, JSON.stringify(request));
		}).then(wait).then(function (resp) {
			if (resp.state !== "done") throw new Error(resp.message || "αποτυχία εξαγωγής");
			return downloadExportFiles(resp).then(function (n) {
				var skipped = (resp.files || []).filter(function (f) { return f && !f.file; }).length;
				toast("κατέβηκαν " + n + " αρχεία (json + csv)" + (skipped ? " (" + skipped + " φάκελοι χωρίς κουτιά)" : "") + " · αντίγραφο στο live_sync/" + resp.folder);
			});
		}).then(done, function (err) {
			done();
			if (window.Noty) new Noty({ type: "error", theme: "mint", layout: "topRight", text: "εξαγωγή όλων: " + ((err && err.message) || err), timeout: 6000, closeWith: ["click", "button"] }).show();
		});
	}

	function rememberFile(name, file, text) {
		fileStats[name] = { mtime: file.lastModified, size: file.size, text: text };
		return text;
	}

	function readNamed(name, opts) {
		var force = !!(opts && opts.force);
		return dirHandle.getFileHandle(name).then(function (handle) {
			return handle.getFile();
		}).then(function (file) {
			var prev = fileStats[name];
			if (!force && prev && prev.mtime === file.lastModified && prev.size === file.size) {
				return prev.text;
			}
			return readText(file).then(function (text) {
				return rememberFile(name, file, text);
			});
		});
	}

	function pollPredictions(opts) {
		var quiet = !!(opts && opts.quiet);
		return readNamed(PRED_FILE).then(function (text) {
			var cover;
			if (!connected) return;
			if (text === predText) {
				paintFramePredict();
				paintPrepare();
				return;
			}
			predText = text;
			try { predictions = JSON.parse(text); }
			catch (e) {
				predictions = null;
				if (predWarned !== text) {
					predWarned = text;
					note("το αρχείο προβλέψεων δεν είναι έγκυρο json");
				}
				paintFramePredict();
				paintTrainer();
				return;
			}
			predWarned = "";
			if (quiet && !hasUserAnnotations()) clearShownPredictions();
			if (!predictionsApply()) {
				clearShownPredictions();
				paintFramePredict();
				paintTrainer();
				return;
			}
			if (!shown.length) dismiss = false;
			showForCurrent();
			paintFramePredict();
			paintTrainer();
			if (window.AnnoServerMode && AnnoServerMode()) {
				var srvKey = String(predictions.project || "") + "|" + String(predictions.modelVersion || predictions.weightsVersion || "");
				var srvSame = (srvKey === lastSrvPredKey);
				lastSrvPredKey = srvKey;
				if (srvSame) return;
			}
			if (quiet || prepareShown || (readyToastAt && Date.now() - readyToastAt < 4000)) return;
			cover = predictionCoverage();
			toast(cover ? "νέες προβλέψεις: frames " + cover.from + (cover.from === cover.to ? "" : "–" + cover.to) : "νέες προβλέψεις");
		}).catch(function (err) {
			if (err && (err.name === "NotFoundError" || err.name === "TypeError")) {
				if (predText) {
					predText = "";
					predictions = null;
					paintFramePredict();
					paintTrainer();
				}
				return;
			}
			onAccessError(err);
		});
	}

	function pollStatus() {
		return readNamed(STATUS_FILE).then(function (text) {
			if (!connected) return;
			if (text === statusText) return;
			statusText = text;
			if (!String(text || "").trim()) {
				trainerDoc = null;
				trainerBad = false;
				paintTrainer();
				return;
			}
			try {
				trainerDoc = JSON.parse(text);
				trainerBad = !trainerDoc || typeof trainerDoc !== "object";
				if (trainerBad) trainerDoc = null;
			} catch (e) {
				trainerDoc = null;
				trainerBad = true;
			}
			paintTrainer();
			paintFramePredict();
			if (window.AnnoTrainUi && AnnoTrainUi.onLocalStatus) { try { AnnoTrainUi.onLocalStatus(trainerDoc); } catch (e) {} }
		}).catch(function (err) {
			if (err && (err.name === "NotFoundError" || err.name === "TypeError")) {
				if (statusText !== null || trainerDoc || trainerBad) {
					statusText = null;
					trainerDoc = null;
					trainerBad = false;
					paintTrainer();
				}
				return;
			}
			onAccessError(err);
		});
	}

	function poll() {
		if (!connected || !dirHandle) return Promise.resolve();
		var run = function () {
			if (!connected || !dirHandle) return;
			return Promise.all([pollPredictions(), pollStatus()]);
		};
		pollChain = pollChain.then(run, run);
		return pollChain;
	}

	function startPoll() {
		stopPoll();
		poll();
		pollTimer = setInterval(poll, POLL_MS);
	}

	function stopPoll() {
		if (pollTimer) clearInterval(pollTimer);
		pollTimer = null;
	}

	function autoAcceptOn() {
		var box = document.getElementById("autoAccept");
		if (box) return !!box.checked;
		try { return localStorage.getItem("annotool.autoAccept") !== "0"; }
		catch (e) { return true; }
	}

	function bindAutoAccept() {
		var box = document.getElementById("autoAccept");
		if (!box || box._syncBound) return;
		var stored = null;
		try { stored = localStorage.getItem("annotool.autoAccept"); } catch (e) {}
		if (stored === "0") box.checked = false;
		box.addEventListener("change", function () {
			try { localStorage.setItem("annotool.autoAccept", box.checked ? "1" : "0"); } catch (e) {}
		});
		box._syncBound = true;
	}

	function hookNamed(name, flag) {
		var fn = window[name];
		if (typeof fn !== "function" || fn._syncNav) return;
		window[name] = function () {
			if (imReadFlag) return fn.apply(this, arguments);
			window[flag] = true;
			var result = fn.apply(this, arguments);
			if (!imReadFlag) window[flag] = false;
			return result;
		};
		window[name]._syncNav = true;
	}

	function arrived(left) {
		ensureReviewed();
		if (skipLeave || window.__liveSkipLeave) {
			skipLeave = false;
			window.__liveSkipLeave = false;
			left = "";
			dismiss = false;
			shown = [];
			clearUi();
		}
		window.__liveReviewLeave = false;
		if (left && left !== imName) {
			addReviewed(left);
			dismiss = false;
			shown = [];
			clearUi();
		}
		if (typeof imName !== "undefined" && imName) removeReviewed(imName);
		paintFramePredict();
		showForCurrent();
		paintFramePredict();
		scheduleChange();
	}

	function hookPair(prepName, afterName) {
		var prep = window[prepName];
		var after = window[afterName];
		if (typeof prep === "function" && !prep._syncLeave) {
			window[prepName] = function () {
				var review = prepName === "prepareChangeImg" && window.__liveReviewLeave && !window.__liveSkipLeave && !skipLeave;
				window.__liveLeaving = (typeof imName !== "undefined") ? imName : "";
				window.__liveReviewLeave = false;
				if (review && autoAcceptOn()) acceptAll();
				return prep.apply(this, arguments);
			};
			window[prepName]._syncLeave = true;
		}
		if (typeof after === "function" && !after._syncArrive) {
			window[afterName] = function () {
				var left = window.__liveLeaving || "";
				window.__liveLeaving = "";
				var result = after.apply(this, arguments);
				drawnFor = (typeof imName !== "undefined" && imName) ? imName : "";
				boardDirty = false;
				arrived(left);
				return result;
			};
			window[afterName]._syncArrive = true;
		}
	}

	function hookStore() {
		if (typeof storeAnnotationImg !== "function" || storeAnnotationImg._syncWrapped) return;
		var orig = storeAnnotationImg;
		window.storeAnnotationImg = function () {
			if (!flushing) boardDirty = true;
			var result = orig.apply(this, arguments);
			if (boardDirty && drawnFor && typeof imName !== "undefined" && drawnFor === imName && annotationCount(allAnnotations && allAnnotations.images) === 0) allowEmptyWrite = true;
			if (!flushing) scheduleChange();
			return result;
		};
		window.storeAnnotationImg._syncWrapped = true;
	}

	function isLiveSuggestSource(poly) {
		return !!(poly && (poly._liveSuggest || poly._liveFromSuggest || (poly.annotation && poly.annotation.fromSuggest)));
	}

	function hookRemove() {
		if (typeof removePolygon !== "function" || removePolygon._syncWrapped) return;
		var orig = removePolygon;
		window.removePolygon = function (poly) {
			var was = poly && poly._liveSuggest;
			var fromAccepted = isLiveSuggestSource(poly);
			if (fromAccepted && !clearingPredictions) recordRejection(poly);
			if (!was && !clearingPredictions) boardDirty = true;
			if (was) dropShown(poly);
			var result = orig.apply(this, arguments);
			if (was && !clearingPredictions) {
				if (window.__liveBatchDelete) batchTouched = true;
				else if (!shown.length) { dismiss = true; clearUi(); }
				else renderUi();
			}
			return result;
		};
		window.removePolygon._syncWrapped = true;
		window.__liveBatchFinish = batchFinish;
	}

	function hookRemoveAll() {
		if (typeof removeAllObj !== "function" || removeAllObj._syncWrapped) return;
		var orig = removeAllObj;
		window.removeAllObj = function () {
			var copy = shown.slice(), i, had = copy.length > 0, list, obj;
			// removeAllObj also runs on every image change / refit / import. Only the
			// explicit "x" key (window.__liveUserDelete) counts as rejecting boxes.
			if (window.__liveUserDelete) {
				for (i = 0; i < copy.length; i++) recordRejection(copy[i]);
				if (typeof brd !== "undefined" && brd && brd.objectsList) {
					list = brd.objectsList.slice ? brd.objectsList.slice() : [];
					if (!list.length) for (i = 0; i < brd.objectsList.length; i++) list.push(brd.objectsList[i]);
					for (i = 0; i < list.length; i++) {
						obj = list[i];
						if (!isLiveSuggestSource(obj) || obj._liveSuggest) continue;
						if (obj.getAttribute && obj.getAttribute("visible") === false) continue;
						recordRejection(obj);
					}
				}
			}
			shown = [];
			var result = orig.apply(this, arguments);
			if (had) {
				clearUi();
				dismiss = true;
			}
			return result;
		};
		window.removeAllObj._syncWrapped = true;
	}

	function hookRemoveHighlighted() {
		if (typeof removeHighlightedObj !== "function" || removeHighlightedObj._syncWrapped) return;
		var orig = removeHighlightedObj;
		window.removeHighlightedObj = function () {
			// removeAllObj and image changes call this too; only the explicit "z"/"x"
			// keys (window.__liveUserDelete) turn a deleted suggestion box into a rejection.
			var user = !!window.__liveUserDelete, list, i, poly, hadShown = false, result;
			if (user && !clearingPredictions && typeof highlighted !== "undefined" && highlighted && highlighted.length) {
				list = highlighted.slice();
				for (i = 0; i < list.length; i++) {
					poly = list[i];
					if (!poly || !poly.annotation || !isLiveSuggestSource(poly)) continue;
					recordRejection(poly);
					if (poly._liveSuggest) { dropShown(poly); hadShown = true; }
				}
			}
			result = orig.apply(this, arguments);
			if (user && !clearingPredictions) {
				boardDirty = true;
				if (hadShown) {
					if (!shown.length) { dismiss = true; clearUi(); }
					else renderUi();
				}
			}
			return result;
		};
		window.removeHighlightedObj._syncWrapped = true;
	}

	function resurface() {
		dismiss = false;
		shown = [];
		clearUi();
		showForCurrent();
		paintFramePredict();
	}

	function editableTarget(el) {
		if (!el) return false;
		var tag = (el.tagName || "").toLowerCase();
		if (tag === "input" || tag === "textarea" || tag === "select") return true;
		if (el.isContentEditable) return true;
		return false;
	}

	function bindUi() {
		var btn = document.getElementById("liveSyncBtn");
		var hits = document.getElementById("hits");
		if (btn) {
			btn.addEventListener("click", function () {
				if (!supported() || noTraining()) return;
				if (connected) { disconnect(); return; }
				connectSavedOrPick().catch(ignoreAbort);
			});
			btn.addEventListener("contextmenu", function (e) {
				if (!supported() || noTraining()) return;
				e.preventDefault();
				if (connected) disconnect();
				savedHandle = null;
				pickDirectory().then(connectHandle).catch(ignoreAbort);
			});
		}
		document.addEventListener("pointerup", function (e) {
			if (!connected || editableTarget(e.target)) return;
			if (e.target && e.target.closest && e.target.closest("#liveSync")) return;
			scheduleChange();
		}, true);
		document.addEventListener("keyup", function (e) {
			if (!connected || editableTarget(e.target)) return;
			scheduleChange();
		}, true);
		if (hits) hits.addEventListener("change", scheduleChange);
		var mapBtn = document.getElementById("mapGlanceOpen");
		var mapClose = document.getElementById("mapPanelClose");
		if (mapBtn && !mapBtn._syncBound) {
			mapBtn._syncBound = true;
			mapBtn.addEventListener("click", function () {
				toggleMapPanel();
				this.blur();
			});
		}
		if (mapClose && !mapClose._syncBound) {
			mapClose._syncBound = true;
			mapClose.addEventListener("click", function () { setMapPanel(false); });
		}
		var modelSel = document.getElementById("liveModelChoice");
		var modelText = document.getElementById("liveModelFromText");
		if (modelSel && !modelSel._syncBound) {
			modelSel.addEventListener("change", onModelInput);
			modelSel._syncBound = true;
		}
		if (modelText && !modelText._syncBound) {
			modelText.addEventListener("input", onModelInput);
			modelText._syncBound = true;
		}
	}

	function restoreHandle() {
		idbGet("dir").then(function (handle) {
			if (!handle) { paint(); return; }
			savedHandle = handle;
			return permission(handle, false).then(function (state) {
				paint();
				if (state === "granted") return connectHandle(handle);
			});
		}).catch(function () { paint(); });
	}

	function boot() {
		if (typeof checkLoadLocalStorage === "function") {
			try { checkLoadLocalStorage(); } catch (e) {}
		}
		paint();
		bindAutoAccept();
		hookNamed("loadNextImg", "__liveReviewLeave");
		hookNamed("loadPrevImg", "__liveReviewLeave");
		hookNamed("loadNext10Img", "__liveSkipLeave");
		hookPair("prepareChangeImg", "afterChangeImg");
		hookPair("filter_prepareChangeImg", "filter_afterChangeImg");
		hookStore();
		hookRemove();
		hookRemoveAll();
		hookRemoveHighlighted();
		bindUi();
		initMapPanel();
		if (!supported()) return;
		// server mode (serversync.js) links its own virtual folder; do not reopen the local live_sync folder
		// no-training mode: never reopen the live folder automatically
		if (noTraining()) { paint(); return; }
		if (window.AnnoServerMode && window.AnnoServerMode()) { paint(); return; }
		restoreHandle();
	}

	// for resetmode.js (hard reset): the live folder handle, without asking for permission
	function folderHandle() {
		var h = dirHandle || savedHandle;
		var known = h ? Promise.resolve(h) : idbGet("dir").catch(function () { return null; });
		return known.then(function (handle) {
			if (!handle) return { handle: null, permission: "none" };
			return permission(handle, false).then(function (state) {
				return { handle: handle, permission: state };
			}, function () { return { handle: handle, permission: "unknown" }; });
		});
	}

	// for resetmode.js (hard reset): forget the remembered folder so the next load does not auto-connect
	function forgetFolder() {
		disconnect();
		savedHandle = null;
		dirHandle = null;
		predictions = null;
		predText = "";
		clearShownPredictions();
		paint();
		return idb().then(function (db) {
			return new Promise(function (resolve) {
				var tx = db.transaction(DB_STORE, "readwrite");
				tx.objectStore("kv").delete("dir");
				tx.oncomplete = function () { resolve(true); };
				tx.onerror = function () { resolve(false); };
			});
		}).catch(function () { return false; });
	}

	window.AnnoSync = {
		rejectAndNext: rejectAndNext,
		exportAll: exportAllFolders,
		connectHandle: connectHandle,
		disconnect: disconnect,
		flush: function () { return flush(true); },
		markReviewed: markReviewedMany,
		noteHydrated: function () {
			storageReady = true;
			hydratedProject = currentProject();
			hydratedImages = null;
			if (typeof allAnnotations !== "undefined" && allAnnotations && allAnnotations.images) {
				try { hydratedImages = JSON.parse(JSON.stringify(allAnnotations.images)); } catch (e) { hydratedImages = null; }
			}
			if (typeof annoAiIngestImages === "function" && allAnnotations && allAnnotations.images) {
				annoAiIngestImages(allAnnotations.images);
				if (typeof syncAiReviewUi === "function") syncAiReviewUi();
			}
		},
		noteCleared: function () {
			userCleared = true;
			allowEmptyWrite = true;
			hydratedImages = null;
			hydratedProject = "";
			navReviews = 0;
			reviewed = [];
			if (reviewedLoaded) saveReviewed();
			liveReviewedAdopted = true;
			if (typeof annoAiClear === "function") annoAiClear();
			if (typeof syncAiReviewUi === "function") syncAiReviewUi();
		},
		onAutosave: function () { rememberProject(); return flush(true); },
		rememberProject: rememberProject,
		noteChange: scheduleChange,
		pollNow: poll,
		noteProject: noteProject,
		folderHandle: folderHandle,
		forgetFolder: forgetFolder,
		resurface: resurface,
		status: function () {
			ensureReviewed();
			return {
				connected: connected,
				folder: (dirHandle && dirHandle.name) || "",
				reviewed: reviewed.slice()
			};
		}
	};

	if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
	else boot();
})();
