(function () {
	var SEP = "\u0001";
	var TARGETS_KEY = "annotool.comboTargets";
	var EXPOSURE_KEY = "annotool.exposureDoc";
	var EXPOSURE_BOUND_KEY = "annotool.exposureBound";
	var LOCK_KEY = "annotool.comboLocks";
	var VIEW_KEY = "annotool.comboView";
	var METRIC_KEY = "annotool.comboMetric";
	var OPEN_KEY = "annotool.comboPanelOpen";
	var POS_KEY = "annotool.comboPanelPos";
	var SORT_KEY = "annotool.comboSort";
	var TRAIN_LOCK_KEY = "annotool.comboTrainLocks";
	var RETRAIN_KEY = "annotool.retrainRequest";

	var metric = "boxes";
	var query = "";
	var captionsOn = false;
	var capRaf = 0;
	var capNodes = {};
	var rowEls = {};
	var viewEls = {};
	var viewQuery = "";
	var viewOpen = false;
	var watchedKey = "";
	var manualWatch = false;
	var drag = null;
	var exposure = null;
	var exposureSig = "";
	var exposureRates = {};
	var sortBySize = false;
	var pendingExposureClear = "";
	var openSetCache = { list: null, set: null };
	var remainState = { list: null, sig: null, storedBare: 0 };

	function fmt(n) {
		n = n || 0;
		try { return n.toLocaleString("el-GR"); }
		catch (e) { return String(n); }
	}

	function searchFold(value) {
		return String(value || "").toLowerCase().replace(/[^a-z0-9\u0370-\u03ff]+/g, "");
	}

	function comboSearchMatches(brand, location, rawQuery) {
		var q = (rawQuery || "").trim();
		if (!q) return true;
		var blob = (brand || "") + " " + (location || "");
		if (blob.toLowerCase().indexOf(q.toLowerCase()) !== -1) return true;
		var needle = searchFold(q);
		if (!needle) return true;
		return searchFold(blob).indexOf(needle) !== -1;
	}

	function projectKey() {
		var name = "";
		if (typeof prefs !== "undefined" && prefs && prefs.projectRoot) name = prefs.projectRoot;
		else if (typeof prefs !== "undefined" && prefs && prefs.projectName) name = prefs.projectName;
		else if (typeof allAnnotations !== "undefined" && allAnnotations && allAnnotations.project) name = allAnnotations.project;
		return name || "_";
	}

	function loadJson(key) {
		try { return JSON.parse(localStorage.getItem(key) || "{}") || {}; }
		catch (e) { return {}; }
	}

	var targetsMem = {};

	function copyMap(obj) {
		var out = {}, k;
		if (!obj || typeof obj !== "object") return out;
		for (k in obj) if (Object.prototype.hasOwnProperty.call(obj, k)) out[k] = obj[k];
		return out;
	}

	function targetsForProject() {
		var pk = projectKey();
		if (!Object.prototype.hasOwnProperty.call(targetsMem, pk)) {
			var all = loadJson(TARGETS_KEY);
			targetsMem[pk] = copyMap(all[pk]);
		}
		return targetsMem[pk];
	}

	function replaceTargets(map) {
		var pk = projectKey();
		targetsMem[pk] = copyMap(map);
		var all = loadJson(TARGETS_KEY);
		all[pk] = targetsMem[pk];
		try { localStorage.setItem(TARGETS_KEY, JSON.stringify(all)); }
		catch (e) {}
	}

	function normName(value) {
		return String(value || "").toLowerCase().replace(/\.zip$/i, "").replace(/[^a-z0-9]+/g, "");
	}

	function exposureNames() {
		var names = [];
		if (typeof activeCluster !== "undefined" && activeCluster) names.push(activeCluster);
		if (typeof prefs !== "undefined" && prefs) {
			if (prefs.projectName) names.push(prefs.projectName);
			if (prefs.projectRoot) names.push(prefs.projectRoot);
		}
		if (typeof allAnnotations !== "undefined" && allAnnotations && allAnnotations.project) names.push(allAnnotations.project);
		return names;
	}

	function matchExposure(doc) {
		var files = (doc && doc.files) || [];
		var names = exposureNames();
		var best = null, bestScore = 0, tied = false;
		var i, j, k, file, keys, name, score;
		for (i = 0; i < files.length; i++) {
			file = files[i];
			keys = [normName(file.file), normName(file.sheet)];
			score = 0;
			for (j = 0; j < names.length; j++) {
				name = normName(names[j]);
				if (name.length < 12) continue;
				for (k = 0; k < keys.length; k++) {
					if (!keys[k]) continue;
					if (keys[k].indexOf(name) !== -1 || name.indexOf(keys[k]) !== -1) {
						score = Math.max(score, Math.min(name.length, keys[k].length));
					}
				}
			}
			if (score > bestScore) { best = file; bestScore = score; tied = false; }
			else if (score && score === bestScore) tied = true;
		}
		if (best && !tied && bestScore >= 12) {
			return {
				id: normName(best.file) || normName(best.sheet),
				label: String(best.file || best.sheet || "").replace(/\.zip$/i, ""),
				combos: best.combos || []
			};
		}
		var summary = doc && doc.summary;
		return { id: "summary", label: "όλα τα αρχεία μαζί", combos: (summary && summary.combos) || [] };
	}

	function useHitsMetric() {
		return;	// hits are no longer shown in the UI
		if (metric === "hits") return;
		metric = "hits";
		try { localStorage.setItem(METRIC_KEY, "hits"); } catch (e) {}
		var buttons = document.querySelectorAll("#comboMetric button");
		for (var i = 0; i < buttons.length; i++) {
			buttons[i].classList.toggle("on", buttons[i].getAttribute("data-metric") === "hits");
		}
	}

	function relatedProjectKeys() {
		var keys = [], seen = {}, add = function (k) {
			if (k && k !== "_" && !seen[k]) { seen[k] = true; keys.push(k); }
		};
		if (typeof prefs !== "undefined" && prefs) {
			add(prefs.projectRoot);
			add(prefs.projectName);
			if (prefs.prefsFilename) add(String(prefs.prefsFilename).replace(/\.txt$/i, ""));
		}
		if (typeof allAnnotations !== "undefined" && allAnnotations) add(allAnnotations.project);
		add(projectKey());
		return keys;
	}

	function clearTargetsForKnownKeys() {
		var all = loadJson(TARGETS_KEY);
		var keys = relatedProjectKeys();
		var i;
		for (i = 0; i < keys.length; i++) {
			delete all[keys[i]];
			delete targetsMem[keys[i]];
		}
		try { localStorage.setItem(TARGETS_KEY, JSON.stringify(all)); }
		catch (e) {}
	}

	function clearExposurePlan() {
		exposure = null;
		exposureSig = "";
		exposureRates = {};
		pendingExposureClear = "";
		try {
			localStorage.removeItem(EXPOSURE_KEY);
			localStorage.removeItem(EXPOSURE_BOUND_KEY);
		} catch (e) {}
		clearTargetsForKnownKeys();
		paintExposureHint(null);
	}

	function flushPendingExposureClear() {
		if (!pendingExposureClear || projectKey() === "_") return;
		clearTargetsForKnownKeys();
		exposureRates = {};
		exposureSig = "";
		pendingExposureClear = "";
		paintExposureHint(null);
	}

	function paintExposureHint(match) {
		var el = document.getElementById("comboTargetHint");
		if (!el) return;
		if (!match || !match.combos || !match.combos.length) {
			el.style.display = "none";
			el.textContent = "";
			return;
		}
		el.style.display = "";
		el.textContent = match.label + " · ρυθμός ανά ώρα, για να μοιράζονται στο αρχείο και όχι στο τέλος";
	}

	function hourlyRate(brand, location, combo) {
		if (combo && combo.secondsPerHour) return Number(combo.secondsPerHour) || 0;
		var files = (exposure && exposure.files) || [];
		var i, j, list, other;
		for (i = 0; i < files.length; i++) {
			list = files[i].combos || [];
			for (j = 0; j < list.length; j++) {
				other = list[j];
				if (other.brand === brand && other.location === location && other.secondsPerHour) return Number(other.secondsPerHour) || 0;
			}
		}
		return 0;
	}

	function applyExposureMatch() {
		if (!exposure || projectKey() === "_") return;
		var match = matchExposure(exposure);
		paintExposureHint(match);
		var sig = projectKey() + "\n" + match.id;
		if (sig === exposureSig) return;
		exposureSig = sig;
		var map = {}, rates = {}, i, combo, n, key, rate;
		for (i = 0; i < match.combos.length; i++) {
			combo = match.combos[i];
			n = Math.round(Number(combo.expectedSeconds) || 0);
			if (!n || !combo.brand || !combo.location) continue;
			key = comboKey(combo.brand, combo.location);
			map[key] = n;
			rate = hourlyRate(combo.brand, combo.location, combo);
			if (rate) rates[key] = rate;
		}
		exposureRates = rates;
		replaceTargets(map);
		try { localStorage.setItem(EXPOSURE_BOUND_KEY, projectKey()); } catch (e) {}
		useHitsMetric();
	}

	function rememberExposure(doc) {
		exposure = doc;
		exposureSig = "";
		applyExposureMatch();
		refresh();
	}

	function setTarget(key, value) {
		var pk = projectKey();
		var cur = targetsForProject();
		if (value === "" || value === null || isNaN(value)) delete cur[key];
		else cur[key] = value;
		targetsMem[pk] = cur;
		var all = loadJson(TARGETS_KEY);
		all[pk] = cur;
		try { localStorage.setItem(TARGETS_KEY, JSON.stringify(all)); }
		catch (e) {}
	}

	var locksMem = {};

	function locksForProject() {
		var pk = projectKey();
		if (!Object.prototype.hasOwnProperty.call(locksMem, pk)) {
			var stored = loadJson(LOCK_KEY)[pk];
			locksMem[pk] = Array.isArray(stored) ? stored.slice() : [];
		}
		return locksMem[pk].slice();
	}

	function setLocks(list) {
		var pk = projectKey();
		var clean = Array.isArray(list) ? list.slice() : [];
		locksMem[pk] = clean;
		var all = loadJson(LOCK_KEY);
		if (!clean.length) delete all[pk];
		else all[pk] = clean;
		try { localStorage.setItem(LOCK_KEY, JSON.stringify(all)); }
		catch (e) {}
	}

	function toggleLock(key) {
		var list = locksForProject();
		var at = list.indexOf(key);
		if (at >= 0) list.splice(at, 1);
		else list.push(key);
		setLocks(list);
	}

	// Training lock (padlock). A locked combo stays out of the training; its boxes are
	// never touched (still on the board, in the exports and in the project). Default is
	// unlocked: a project with no entry trains everything. null = never set in this browser.
	var trainLockMemory = {};

	// Training padlock is available in Local and Server mode; hidden only with "Χωρίς εκπαίδευση".
	function isLocalMode() {
		return !(window.AnnoNoTraining && window.AnnoNoTraining());
	}

	function trainLocksForProject() {
		var pk = projectKey();
		if (!Object.prototype.hasOwnProperty.call(trainLockMemory, pk)) {
			var stored = loadJson(TRAIN_LOCK_KEY)[pk];
			trainLockMemory[pk] = Array.isArray(stored) ? stored.slice() : null;
		}
		return (trainLockMemory[pk] || []).slice();
	}

	function hasTrainLockEntry() {
		trainLocksForProject();
		return trainLockMemory[projectKey()] !== null;
	}

	function notifyTrainLocks() {
		if (window.AnnoSync) {
			try { if (AnnoSync.noteChange) AnnoSync.noteChange(); } catch (e) {}
		}
		// Server mode: serversync.js sends the list to the server (per-user padlock, server 0.7.15+)
		if (window.AnnoServerTrainLocks && AnnoServerTrainLocks.changed) {
			try { AnnoServerTrainLocks.changed(trainExcluded()); } catch (e2) {}
		}
	}

	function sameClasses(a, b) {
		var x = (a || []).map(classOfKey).sort(), y = (b || []).map(classOfKey).sort();
		return x.join("\n") === y.join("\n");
	}

	// list from the server (/state or GET excluded-classes): brand|location names -> this project's locks
	function applyServerTrainExcluded(list) {
		if (!Array.isArray(list) || !isLocalMode()) return false;
		var keys = [], i, key;
		for (i = 0; i < list.length; i++) {
			key = keyOfClass(list[i]);
			if (key && keys.indexOf(key) === -1) keys.push(key);
		}
		if (hasTrainLockEntry() && sameClasses(keys, trainLocksForProject())) return false;
		setTrainLocks(keys, true);
		refresh();
		return true;
	}

	function setTrainLocks(list, quiet) {
		var pk = projectKey();
		trainLockMemory[pk] = (list || []).slice();
		try {
			var all = loadJson(TRAIN_LOCK_KEY);
			all[pk] = trainLockMemory[pk].slice();
			localStorage.setItem(TRAIN_LOCK_KEY, JSON.stringify(all));
		}
		catch (e) {}
		if (!quiet) notifyTrainLocks();
	}

	function classOfKey(key) {
		var parts = String(key).split(SEP);
		return (parts[0] || "").trim() + "|" + parts.slice(1).join(SEP).trim();
	}

	function keyOfClass(name) {
		var text = String(name || ""), at = text.indexOf("|");
		if (at < 0) return "";
		return comboKey(text.slice(0, at).trim(), text.slice(at + 1).trim());
	}

	function trainExcluded() {
		if (!isLocalMode()) return [];
		return trainLocksForProject().map(classOfKey);
	}

	function toggleTrainLock(key) {
		var list = trainLocksForProject();
		var at = list.indexOf(key);
		if (at >= 0) list.splice(at, 1);
		else list.push(key);
		setTrainLocks(list);
	}

	function setTrainLocked(name, on) {
		var key = keyOfClass(name);
		if (!key) return false;
		var list = trainLocksForProject();
		var at = list.indexOf(key);
		if (on && at < 0) list.push(key);
		else if (!on && at >= 0) list.splice(at, 1);
		else return false;
		setTrainLocks(list);
		refresh();
		return true;
	}

	function requestRetrain() {
		var all = loadJson(RETRAIN_KEY);
		all[projectKey()] = String(Date.now()) + "-" + Math.random().toString(36).slice(2, 8);
		try { localStorage.setItem(RETRAIN_KEY, JSON.stringify(all)); }
		catch (e) {}
		notifyTrainLocks();
		return all[projectKey()];
	}

	function retrainRequestForProject() {
		var value = loadJson(RETRAIN_KEY)[projectKey()];
		return value ? String(value) : "";
	}

	// a fresh browser picks the locks up from annotool_live.json, but never overrides its own choice
	function adoptTrainExcluded(list, nonce) {
		if (!Array.isArray(list) || hasTrainLockEntry()) return;
		var keys = [], i, key;
		for (i = 0; i < list.length; i++) {
			key = keyOfClass(list[i]);
			if (key && keys.indexOf(key) === -1) keys.push(key);
		}
		setTrainLocks(keys, true);
		if (nonce && !retrainRequestForProject()) {
			var all = loadJson(RETRAIN_KEY);
			all[projectKey()] = String(nonce);
			try { localStorage.setItem(RETRAIN_KEY, JSON.stringify(all)); }
			catch (e) {}
		}
	}

	function trainLockSvg(on) {
		return '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
			'<rect x="5" y="11" width="14" height="10" rx="2"></rect>' +
			(on ? '<path d="M8 11V7a4 4 0 0 1 8 0v4"></path>' : '<path d="M8 11V7a4 4 0 0 1 7.6-1.8"></path>') +
			'</svg>';
	}

	function viewCombos() {
		var list = viewsForProject();
		var out = [], i, parts;
		for (i = 0; i < list.length; i++) {
			parts = list[i].split(SEP);
			out.push({ brand: (parts[0] || "").trim(), location: parts.slice(1).join(SEP).trim() });
		}
		return out;
	}

	var viewsMem = {};

	function viewsForProject() {
		var pk = projectKey();
		if (!Object.prototype.hasOwnProperty.call(viewsMem, pk)) {
			var stored = loadJson(VIEW_KEY)[pk];
			viewsMem[pk] = Array.isArray(stored) ? stored.slice() : [];
		}
		return viewsMem[pk].slice();
	}

	function setViews(list) {
		var pk = projectKey();
		var clean = Array.isArray(list) ? list.slice() : [];
		viewsMem[pk] = clean;
		var all = loadJson(VIEW_KEY);
		if (!clean.length) delete all[pk];
		else all[pk] = clean;
		try { localStorage.setItem(VIEW_KEY, JSON.stringify(all)); }
		catch (e) {}
	}

	function lockedCombos() {
		var list = locksForProject();
		var out = [], i, parts;
		for (i = 0; i < list.length; i++) {
			parts = list[i].split(SEP);
			out.push({ brand: (parts[0] || "").trim(), location: parts.slice(1).join(SEP).trim() });
		}
		return out;
	}

	function comboKey(brand, location) {
		return (brand || "") + SEP + (location || "");
	}

	function useLiveBoard() {
		return typeof brd !== "undefined" && brd && brd.objectsList &&
			typeof imName !== "undefined" && imName && !imReadFlag;
	}

	function addCount(map, brand, location, hits, onThisFrame) {
		brand = (brand || "").trim();
		location = (location || "").trim();
		if (!brand || !location) return;
		var key = comboKey(brand, location);
		if (!map[key]) map[key] = { key: key, brand: brand, location: location, boxes: 0, hits: 0, here: 0 };
		map[key].boxes += 1;
		map[key].hits += parseInt(hits, 10) || 0;
		if (onThisFrame) map[key].here += 1;
	}

	function eachBoardPolygon(fn) {
		if (!brd || !brd.objectsList) return;
		var list = brd.objectsList;
		for (var i = 0; i < list.length; i++) {
			var o = list[i];
			if (!o || o.elType !== "polygon" || o._liveSuggest) continue;
			if (o.visProp && o.visProp.visible === false) continue;
			fn(o);
		}
	}

	function openNameSet() {
		var list, set, k;
		list = (typeof imIndices !== "undefined" && imIndices && imIndices.length) ? imIndices : null;
		if (list && openSetCache.list === list && openSetCache.set) return openSetCache.set;
		set = {};
		if (list) {
			for (k = 0; k < list.length; k++) if (list[k]) set[list[k]] = 1;
		}
		openSetCache.list = list;
		openSetCache.set = list ? set : null;
		return openSetCache.set;
	}

	function boxedSignature(images) {
		var n = 0, name;
		for (name in images) {
			if (!images.hasOwnProperty(name)) continue;
			if (images[name] && images[name].annotations && images[name].annotations.length) n++;
		}
		return n;
	}

	function collect() {
		var map = {};
		var live = useLiveBoard();
		var images = (typeof allAnnotations !== "undefined" && allAnnotations && allAnnotations.images) || {};
		// Only frames of the folder that is open now; stale keys (other folders,
		// an earlier parent-folder session) must not show up in the counts.
		var openSet = null;
		if (typeof imIndices !== "undefined" && imIndices && imIndices.length) {
			openSet = openNameSet();
		} else if (!live) {
			images = {};
		}
		if (openSet && typeof imIndices !== "undefined" && imIndices && imIndices.length && typeof frameImageEntry === "function") {
			var seen = typeof Set !== "undefined" ? new Set() : null, seenArr = seen ? null : [], i, name, entry, anns, ai, si, already;
			for (i = 0; i < imIndices.length; i++) {
				name = imIndices[i];
				if (!name) continue;
				if (live && name === imName) continue;
				entry = frameImageEntry(images, name);
				if (!entry) continue;
				if (seen) {
					if (seen.has(entry)) continue;
					seen.add(entry);
				} else {
					already = false;
					for (si = 0; si < seenArr.length; si++) if (seenArr[si] === entry) { already = true; break; }
					if (already) continue;
					seenArr.push(entry);
				}
				anns = entry.annotations || [];
				for (ai = 0; ai < anns.length; ai++) {
					addCount(map, anns[ai].brand, anns[ai].tpoint, anns[ai].hits, false);
				}
			}
		} else {
		for (var name in images) {
			if (!images.hasOwnProperty(name)) continue;
			if (openSet && !openSet[name]) continue;
			if (live && name === imName) continue;
			var anns = images[name].annotations || [];
			for (var i = 0; i < anns.length; i++) {
				addCount(map, anns[i].brand, anns[i].tpoint, anns[i].hits, false);
			}
		}
		}
		if (live) {
			eachBoardPolygon(function (o) {
				var a = o.annotation || {};
				addCount(map, a.brand, a.tpoint, a.hits, true);
			});
		}
		return map;
	}

	function listSelection() {
		var id = $("#brands ul li.brand.selected").attr("id") || "";
		var parts = id.split("__");
		var brand = parts.length > 1 ? parts.slice(1).join("__") : "";
		var location = ($("#tpoints ul li.selected").text() || "").trim();
		if (!brand || !location) return null;
		return { brand: brand, location: location };
	}

	function boxSelection() {
		if (typeof highlighted === "undefined" || !highlighted || highlighted.length !== 1) return null;
		var a = highlighted[0] && highlighted[0].annotation;
		if (!a || !(a.brand || "").trim() || !(a.tpoint || "").trim()) return null;
		return { brand: a.brand.trim(), location: a.tpoint.trim() };
	}

	function activeCombo() {
		return boxSelection() || listSelection();
	}

	function fileProgress() {
		if (typeof imIndices === "undefined" || !imIndices || !imIndices.length) return 0;
		var index = (typeof imIndex === "number" && imIndex >= 0) ? imIndex + 1 : 0;
		if (!index) return 0;
		return Math.max(0, Math.min(1, index / imIndices.length));
	}

	function paceDue(target) {
		var progress = fileProgress();
		if (!target || progress < 0.08) return 0;
		return Math.round(target * progress);
	}

	function decorate(row, targets) {
		var value = metric === "hits" ? row.hits : row.boxes;
		var target = parseInt(targets[row.key], 10);
		if (!target) target = 0;
		var state = "";
		var pct = 0;
		var hint = "";
		if (target) {
			pct = Math.max(0, Math.min(100, Math.round(value / target * 100)));
			var diff = target - value;
			if (diff > 0) { state = value >= target * 0.85 ? "near" : "ok"; hint = "λείπουν " + fmt(diff); }
			else if (diff < 0) { state = "over"; hint = "πάνω " + fmt(-diff); }
			else { state = "near"; hint = "ακριβώς στον στόχο"; }
			var due = paceDue(target);
			if (due > 0) {
				var pace = "ως εδώ ~" + fmt(due);
				if (due >= 8 && value < due * 0.75) pace = "πίσω, " + pace;
				hint = hint ? (hint + " · " + pace) : pace;
			}
		}
		row.value = value;
		row.target = target;
		row.rate = exposureRates[row.key] || 0;
		row.state = state;
		row.pct = pct;
		row.hint = hint;
		row.other = metric === "hits" ? (fmt(row.boxes) + " τετράγωνα") : "";
		return row;
	}

	function sortedRows(map) {
		var targets = targetsForProject();
		var k, parts;
		for (k in targets) {
			if (!targets.hasOwnProperty(k) || map[k]) continue;
			parts = k.split(SEP);
			map[k] = { key: k, brand: parts[0] || "", location: parts.slice(1).join(SEP), boxes: 0, hits: 0, here: 0 };
		}
		var rows = [];
		for (var k in map) if (map.hasOwnProperty(k)) rows.push(decorate(map[k], targets));
		var locked = locksForProject();
		rows.sort(function (a, b) {
			var aHeld = locked.indexOf(a.key) !== -1;
			var bHeld = locked.indexOf(b.key) !== -1;
			if (aHeld !== bHeld) return aHeld ? -1 : 1;
			if (sortBySize && b.target !== a.target) return b.target - a.target;
			if ((a.here > 0) !== (b.here > 0)) return a.here > 0 ? -1 : 1;
			if (b.value !== a.value) return b.value - a.value;
			return (a.brand + a.location).localeCompare(b.brand + b.location);
		});
		return rows;
	}

	function buildRow(row) {
		var el = document.createElement("div");
		el.className = "combo-row";
		el._comboKey = row.key;
		el.innerHTML =
			'<div class="combo-bar"></div>' +
			'<div class="combo-main"><input class="combo-sel" type="checkbox" title="διάλεξε"><span class="combo-name"></span><span class="combo-num"></span>' +
			'<button type="button" class="combo-trainlock" aria-pressed="false"></button><button type="button" class="combo-ren" title="μετονομασία">\u270E</button><button type="button" class="combo-del" title="σβήσιμο αυτού του συνδυασμού">\u2715</button></div>' +
			'<div class="combo-meta"><span class="combo-here"></span><span class="combo-rate"></span><span class="combo-sub"></span>' +
			'<label class="combo-pin-label" title="μένει πάνω στη λίστα των συνδυασμών"><input class="combo-pin" type="checkbox"> κράτα</label>' +
			'<label class="combo-target-label">στόχος <input class="combo-target" type="number" min="0" step="1"></label></div>';
		return el;
	}

	function updateRow(el, row) {
		el.querySelector(".combo-name").textContent = row.brand + " | " + row.location;
		el.querySelector(".combo-num").textContent = row.target ? (fmt(row.value) + " / " + fmt(row.target)) : fmt(row.value);
		var sub = row.hint ? (row.other ? row.hint + " · " + row.other : row.hint) : row.other;
		el.querySelector(".combo-sub").textContent = sub;
		var rateEl = el.querySelector(".combo-rate");
		if (rateEl) {
			rateEl.textContent = row.rate ? ("ρυθμός " + fmt(Math.round(row.rate)) + "/ώρα") : "";
			rateEl.style.display = row.rate ? "" : "none";
		}
		var here = el.querySelector(".combo-here");
		if (row.here) {
			here.style.display = "";
			here.textContent = row.here > 1 ? ("εδώ " + row.here) : "εδώ";
		} else {
			here.style.display = "none";
		}
		var input = el.querySelector(".combo-target");
		if (document.activeElement !== input) input.value = row.target ? String(row.target) : "";
		el.querySelector(".combo-bar").style.width = (row.target ? row.pct : 0) + "%";
		el.classList.toggle("is-over", row.state === "over");
		el.classList.toggle("is-near", row.state === "near");
		el.classList.toggle("is-ok", row.state === "ok");
		el.classList.toggle("is-here", row.here > 0);
		el.classList.toggle("is-sel", !!selected[row.key]);
		el.classList.toggle("is-watched", row.key === watchedKey);
		var locked = locksForProject();
		var held = locked.indexOf(row.key) !== -1;
		el.classList.toggle("is-locked", held);
		var pin = el.querySelector(".combo-pin");
		if (pin && document.activeElement !== pin) pin.checked = held;
		var tl = el.querySelector(".combo-trainlock");
		if (tl) {
			var local = isLocalMode();
			var tHeld = local && trainLocksForProject().indexOf(row.key) !== -1;
			var tMark = local ? (tHeld ? "1" : "0") : "-";
			el.classList.toggle("is-trainlocked", tHeld);
			if (tl.getAttribute("data-state") !== tMark) {
				tl.setAttribute("data-state", tMark);
				tl.style.display = local ? "" : "none";
				tl.innerHTML = trainLockSvg(tHeld);
				tl.setAttribute("aria-pressed", tHeld ? "true" : "false");
				tl.title = tHeld
					? "κλειδωμένος: δεν μπαίνει στο training (τα κουτιά μένουν) · πάτα για ξεκλείδωμα"
					: "μπαίνει στο training · πάτα για λουκέτο (εκτός training, τα κουτιά μένουν)";
				tl.setAttribute("aria-label", tl.title);
			}
		}
		var q = query.trim();
		var matchesQuery = comboSearchMatches(row.brand, row.location, q);
		el.style.display = (held || matchesQuery) ? "" : "none";
	}

	function paintList(rows) {
		var list = document.getElementById("comboList");
		var empty = document.getElementById("comboEmpty");
		var seen = {};
		var visible = 0;
		var freeze = document.activeElement && document.activeElement.classList && document.activeElement.classList.contains("combo-target") && list.contains(document.activeElement);
		for (var i = 0; i < rows.length; i++) {
			var row = rows[i];
			seen[row.key] = true;
			var el = rowEls[row.key];
			if (!el) {
				el = buildRow(row);
				rowEls[row.key] = el;
				list.appendChild(el);
			}
			updateRow(el, row);
			if (el.style.display !== "none") visible += 1;
		}
		for (var key in rowEls) {
			if (!rowEls.hasOwnProperty(key) || seen[key]) continue;
			if (document.activeElement && rowEls[key].contains(document.activeElement)) continue;
			if (rowEls[key].parentNode) rowEls[key].parentNode.removeChild(rowEls[key]);
			delete rowEls[key];
		}
		if (!freeze) {
			for (var j = 0; j < rows.length; j++) {
				var node = rowEls[rows[j].key];
				if (node && list.children[j] !== node) list.insertBefore(node, list.children[j] || null);
			}
		}
		var count = document.getElementById("comboPanelCount");
		if (count) {
			var lockedCount = locksForProject().length;
			count.textContent = lockedCount ? (lockedCount + " κρατημένα") : (rows.length ? (rows.length + "") : "");
		}
		var trainHint = document.getElementById("comboTrainHint");
		if (trainHint) {
			var tLocal = isLocalMode(), tCount = trainLocksForProject().length;
			trainHint.style.display = tLocal ? "block" : "none";
			trainHint.textContent = "Λουκέτο: ο κλειδωμένος συνδυασμός δεν μπαίνει στο training. Τα κουτιά του μένουν και βγαίνουν κανονικά στο export." +
				(tCount ? (" Κλειδωμένοι: " + tCount + ".") : "");
		}
		var clearBtn = document.getElementById("comboLockClear");
		if (clearBtn) clearBtn.classList.toggle("on", locksForProject().length > 0);
		if (empty) {
			empty.style.display = visible ? "none" : "block";
			empty.textContent = rows.length ? "Κανένα αποτέλεσμα." : "Ακόμα δεν υπάρχει κανένας συνδυασμός.";
		}
	}

	function viewLabel(rows) {
		var views = viewsForProject();
		if (!views.length) return "όλες οι εικόνες";
		var names = [];
		for (var i = 0; i < rows.length; i++) {
			if (views.indexOf(rows[i].key) !== -1) names.push(rows[i].brand + " | " + rows[i].location);
		}
		if (!names.length) return views.length + " συνδυασμοί";
		if (names.length === 1) return names[0];
		return names.length + ": " + names.join(" · ");
	}

	function paintView(rows) {
		var btn = document.getElementById("comboViewBtn");
		var menu = document.getElementById("comboViewMenu");
		var list = document.getElementById("comboViewList");
		if (btn) {
			btn.textContent = viewLabel(rows);
			btn.classList.toggle("on", viewsForProject().length > 0);
		}
		if (menu) menu.classList.toggle("open", viewOpen);
		if (!list) return;
		var views = viewsForProject();
		var q = viewQuery.trim();
		var ordered = rows.slice().sort(function (a, b) {
			var aHeld = views.indexOf(a.key) !== -1;
			var bHeld = views.indexOf(b.key) !== -1;
			if (aHeld !== bHeld) return aHeld ? -1 : 1;
			return (a.brand + a.location).localeCompare(b.brand + b.location);
		});
		var seen = {};
		var freeze = document.activeElement && list.contains(document.activeElement);
		for (var i = 0; i < ordered.length; i++) {
			var row = ordered[i];
			seen[row.key] = true;
			var el = viewEls[row.key];
			if (!el) {
				el = document.createElement("label");
				el.className = "combo-view-row";
				el._comboKey = row.key;
				el.innerHTML = '<input type="checkbox" class="combo-view-pin"><span class="combo-view-name"></span>';
				viewEls[row.key] = el;
				list.appendChild(el);
			}
			el.querySelector(".combo-view-name").textContent = row.brand + " | " + row.location;
			var pin = el.querySelector(".combo-view-pin");
			var held = views.indexOf(row.key) !== -1;
			if (pin && document.activeElement !== pin) pin.checked = held;
			el.classList.toggle("is-on", held);
			el.style.display = (held || comboSearchMatches(row.brand, row.location, q)) ? "" : "none";
		}
		for (var key in viewEls) {
			if (!viewEls.hasOwnProperty(key) || seen[key]) continue;
			if (viewEls[key].parentNode) viewEls[key].parentNode.removeChild(viewEls[key]);
			delete viewEls[key];
		}
		if (!freeze) {
			for (var j = 0; j < ordered.length; j++) {
				var node = viewEls[ordered[j].key];
				if (node && list.children[j] !== node) list.insertBefore(node, list.children[j] || null);
			}
		}
	}

	function followView() {
		var combos = viewCombos();
		if (!combos.length) return;
		if (typeof imName !== "undefined" && typeof imageHasAnyCombo === "function" && imageHasAnyCombo(imName, combos)) return;
		if (typeof goToFilteredStart === "function") goToFilteredStart();
	}

	function paintGlance(map, rows) {
		var glance = document.getElementById("comboGlance");
		var numEl = document.getElementById("comboGlanceNum");
		var hintEl = document.getElementById("comboGlanceHint");
		var bar = document.getElementById("comboGlanceBar");
		if (!glance || !numEl) return;

		paintView(rows);
		var row = watchedKey && map[watchedKey] ? decorate(map[watchedKey], targetsForProject()) : null;
		if (!row && watchedKey) {
			var parts = watchedKey.split(SEP);
			row = decorate({
				key: watchedKey, brand: parts[0] || "", location: parts.slice(1).join(SEP),
				boxes: 0, hits: 0, here: 0
			}, targetsForProject());
		}

		glance.classList.remove("is-near", "is-over", "is-ok");
		var lockedCount = locksForProject().length;
		if (!row) {
			var boxes = 0, hits = 0;
			for (var i = 0; i < rows.length; i++) { boxes += rows[i].boxes; hits += rows[i].hits; }
			numEl.textContent = rows.length ? fmt(metric === "hits" ? hits : boxes) : "";
			hintEl.textContent = rows.length
				? ((lockedCount ? ("κρατημένα " + lockedCount + " · ") : "") + (metric === "hits" ? (fmt(boxes) + " τετράγωνα") : ""))
				: (lockedCount ? ("κρατημένα " + lockedCount) : "");
			bar.className = "";
			return;
		}

		if (row.state) glance.classList.add("is-" + row.state);
		numEl.textContent = row.target ? (fmt(row.value) + " / " + fmt(row.target)) : fmt(row.value);
		var unit = metric === "hits" ? "hits" : "τετράγωνα";
		var hereBit = row.here ? (" · εδώ " + row.here) : "";
		hintEl.textContent = (lockedCount ? ("κρατημένα " + lockedCount + " · ") : "") + (row.hint ? row.hint + " · " : "") + unit + (row.other ? " · " + row.other : "") + hereBit;
		if (row.target) {
			bar.className = "on";
			bar.querySelector("i").style.width = row.pct + "%";
		} else {
			bar.className = "";
		}
	}

	function currentFrameAnnotated() {
		var found = false;
		eachBoardPolygon(function (o) {
			var a = o.annotation || {};
			if ((a.brand || "").trim() && (a.tpoint || "").trim()) found = true;
		});
		return found;
	}

	function paintRemaining() {
		var el = document.getElementById("howmanyleft");
		if (!el) return;
		if (typeof imIndices === "undefined" || !imIndices || !imIndices.length) {
			el.textContent = "";
			el.title = "";
			return;
		}
		var total = imIndices.length;
		var index = (typeof imIndex === "number" && imIndex >= 0) ? imIndex : 0;
		var ahead = Math.max(0, total - index);
		var images = (typeof allAnnotations !== "undefined" && allAnnotations && allAnnotations.images) || {};
		var live = useLiveBoard();
		var liveDone = live && currentFrameAnnotated();
		var sig = boxedSignature(images);
		var storedBare, i, name, stored, bare;
		if (remainState.list !== imIndices || remainState.sig !== sig) {
			storedBare = 0;
			for (i = 0; i < total; i++) {
				name = imIndices[i];
				if (typeof frameHasAnnotations === "function") {
					if (!frameHasAnnotations(images, name)) storedBare++;
				} else if (!(images[name] && images[name].annotations && images[name].annotations.length)) storedBare++;
			}
			remainState.list = imIndices;
			remainState.sig = sig;
			remainState.storedBare = storedBare;
		} else {
			storedBare = remainState.storedBare;
		}
		bare = storedBare;
		if (live && typeof imName !== "undefined" && imName) {
			stored = (typeof frameHasAnnotations === "function") ? frameHasAnnotations(images, imName) : (images[imName] && images[imName].annotations && images[imName].annotations.length);
			if (stored && !liveDone) bare++;
			if (!stored && liveDone) bare--;
		}
		if (bare < 0) bare = 0;
		var text = "απομένουν " + fmt(ahead) + " · χωρίς annotation " + fmt(bare);
		var tip = "Από αυτή την εικόνα ως το τέλος: " + ahead + ". Εικόνες χωρίς κουτί: " + bare + " από " + total + ".";
		if (el.textContent !== text) el.textContent = text;
		if (el.title !== tip) el.title = tip;
	}

	function refresh() {
		if (typeof document !== "undefined" && document.hidden) return;
		var t0 = performance.now();
		flushPendingExposureClear();
		applyExposureMatch();
		if (!manualWatch) {
			var follow = listSelection() || boxSelection();
			if (follow) watchedKey = comboKey(follow.brand, follow.location);
		}
		var map = collect();
		var rows = sortedRows(map);
		paintList(rows);
		paintEdit();
		paintGlance(map, rows);
		paintRemaining();
		paintLockFocus();
		if (window.AnnoPerf && typeof AnnoPerf.mark === "function") {
			AnnoPerf.mark("timer", "AnnoLive.refresh", performance.now() - t0, {
				rows: rows.length,
				frames: (typeof imIndices !== "undefined" && imIndices) ? imIndices.length : 0
			});
		}
	}

	function paintLockFocus() {
		if (typeof brd === "undefined" || !brd) return;
		var views = viewsForProject();
		var on = views.length > 0;
		eachBoardPolygon(function (o) {
			var a = o.annotation || {};
			var key = comboKey((a.brand || "").trim(), (a.tpoint || "").trim());
			var fade = on && views.indexOf(key) === -1;
			var op = fade ? "0.14" : "";
			if (o.rendNode) o.rendNode.style.opacity = op;
			if (o.borders) {
				for (var b in o.borders) {
					if (o.borders[b] && o.borders[b].rendNode) o.borders[b].rendNode.style.opacity = op;
				}
			}
		});
	}

	function setMetric(next) {
		metric = "boxes";
		try { localStorage.setItem(METRIC_KEY, metric); } catch (e) {}
		var buttons = document.querySelectorAll("#comboMetric button");
		for (var i = 0; i < buttons.length; i++) {
			buttons[i].classList.toggle("on", buttons[i].getAttribute("data-metric") === metric);
		}
		refresh();
	}

	function placePanel() {
		var panel = document.getElementById("comboPanel");
		var saved, maxLeft, maxTop, ai, aiRect, gap, panelW, left;
		if (!panel) return;
		saved = loadJson(POS_KEY);
		/* Never overwrite a user-dragged position. */
		if (saved && typeof saved.left === "number" && typeof saved.top === "number") {
			maxLeft = Math.max(8, window.innerWidth - 80);
			maxTop = Math.max(8, window.innerHeight - 80);
			panel.style.left = Math.max(8, Math.min(saved.left, maxLeft)) + "px";
			panel.style.top = Math.max(8, Math.min(saved.top, maxTop)) + "px";
			panel.style.right = "auto";
			return;
		}
		panel.style.top = "132px";
		ai = document.getElementById("aiReviewPanel");
		/* When AI review chrome is visible and no saved pos, sit just left of it
		   so the default-open combo panel does not cover the AI panel (esp. cols-folded). */
		if (ai && !ai.hidden && ai.getBoundingClientRect) {
			aiRect = ai.getBoundingClientRect();
			if (aiRect.width > 0 && aiRect.left > 40) {
				gap = 12;
				panelW = panel.offsetWidth || 400;
				left = Math.round(aiRect.left - gap - panelW);
				if (left < 8) left = 8;
				panel.style.left = left + "px";
				panel.style.right = "auto";
				return;
			}
		}
		panel.style.right = "12px";
		panel.style.left = "auto";
	}

	function setPanel(open) {
		var panel = document.getElementById("comboPanel");
		if (!panel) return;
		if (open) placePanel();
		panel.classList.toggle("open", !!open);
		panel.setAttribute("aria-hidden", open ? "false" : "true");
		var btn = document.getElementById("btn_combos");
		if (btn) btn.classList.toggle("on", !!open);
		try { localStorage.setItem(OPEN_KEY, open ? "1" : "0"); } catch (e) {}
		if (open) refresh();
	}

	function togglePanel() {
		var panel = document.getElementById("comboPanel");
		setPanel(!(panel && panel.classList.contains("open")));
	}

	function screenPoint(x, y) {
		try {
			var c = new JXG.Coords(JXG.COORDS_BY_USER, [x, y], brd);
			return { x: c.scrCoords[1], y: c.scrCoords[2] };
		} catch (e) {
			return null;
		}
	}

	function topLeft(poly) {
		var parents = poly.getParents ? poly.getParents() : [];
		var minX = Infinity, minY = Infinity;
		for (var i = 0; i < parents.length; i++) {
			var p = brd.objects[parents[i]];
			if (!p || typeof p.X !== "function") continue;
			var s = screenPoint(p.X(), p.Y());
			if (!s) continue;
			if (s.x < minX) minX = s.x;
			if (s.y < minY) minY = s.y;
		}
		if (minX === Infinity) return null;
		return { x: minX, y: minY };
	}

	function polyBounds(poly) {
		var parents = poly.getParents ? poly.getParents() : [];
		var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, n = 0;
		for (var i = 0; i < parents.length; i++) {
			var p = brd.objects[parents[i]];
			if (!p || typeof p.X !== "function") continue;
			var s = screenPoint(p.X(), p.Y());
			if (!s) continue;
			if (s.x < minX) minX = s.x;
			if (s.y < minY) minY = s.y;
			if (s.x > maxX) maxX = s.x;
			if (s.y > maxY) maxY = s.y;
			n++;
		}
		if (n < 2) return null;
		return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
	}

	function selectedReadyPoly() {
		if (typeof highlighted === "undefined" || !highlighted || highlighted.length !== 1) return null;
		var poly = highlighted[0];
		if (!poly || !poly.annotation) return null;
		if (poly.visProp && poly.visProp.visible === false) return null;
		if (!(poly.annotation.brand || "").trim()) return null;
		return poly;
	}

	function paintHitsPad() {
		var el = document.getElementById("hitsPad");
		if (el) el.classList.remove("on");
	}
	/* ---- Detached-box linking (JSON delivery hits=1 only; boxes stay separate for training) ---- */
	var BoxLink = (function () {
		var LINK_SVG_ICON = '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="M6.5 9.5l3-3M5.8 7.2L4.2 8.8a2.5 2.5 0 0 0 3.5 3.5l1.6-1.6M10.2 8.8l1.6-1.6a2.5 2.5 0 0 0-3.5-3.5L6.7 5.3"/></svg>';
		var pickSource = null;
		var rafId = 0;

		function normClass(ann) {
			if (!ann) return "";
			var b = trimText(ann.brand), t = trimText(ann.tpoint);
			return (b && t) ? (b + "\0" + t) : "";
		}
		function boardPolys() {
			var out = [];
			eachBoardPolygon(function (o) {
				if (o && o.annotation) out.push(o);
			});
			return out;
		}
		function sameClassPeers(poly) {
			var k = normClass(poly && poly.annotation), out = [];
			if (!k) return out;
			var all = boardPolys(), i;
			for (i = 0; i < all.length; i++) {
				if (all[i] === poly) continue;
				if (normClass(all[i].annotation) === k) out.push(all[i]);
			}
			return out;
		}
		function nextGroupId() {
			var used = {}, all = boardPolys(), i, g, n = 1;
			for (i = 0; i < all.length; i++) {
				g = all[i].annotation && all[i].annotation.linkGroup;
				if (g) used[String(g)] = true;
			}
			while (used["L" + n]) n++;
			return "L" + n;
		}
		function sanitizeLinks() {
			var all = boardPolys(), groups = {}, i, o, g, k, key, changed = false;
			for (i = 0; i < all.length; i++) {
				o = all[i];
				g = o.annotation && o.annotation.linkGroup ? String(o.annotation.linkGroup).trim() : "";
				if (!g) continue;
				k = normClass(o.annotation);
				if (!k) { delete o.annotation.linkGroup; changed = true; continue; }
				key = k + "\0" + g;
				if (!groups[key]) groups[key] = [];
				groups[key].push(o);
			}
			for (key in groups) {
				if (!groups.hasOwnProperty(key)) continue;
				if (groups[key].length < 2) {
					delete groups[key][0].annotation.linkGroup;
					changed = true;
				}
			}
			if (pickSource && all.indexOf(pickSource) < 0) pickSource = null;
			return changed;
		}
		function linkPair(a, b) {
			if (!a || !b || a === b || !a.annotation || !b.annotation) return false;
			var ka = normClass(a.annotation), kb = normClass(b.annotation);
			if (!ka || ka !== kb) return false;
			var ga = a.annotation.linkGroup ? String(a.annotation.linkGroup).trim() : "";
			var gb = b.annotation.linkGroup ? String(b.annotation.linkGroup).trim() : "";
			var target = ga || gb || nextGroupId();
			if (ga && gb && ga !== gb) {
				var all = boardPolys(), i;
				for (i = 0; i < all.length; i++) {
					if (all[i].annotation && String(all[i].annotation.linkGroup || "").trim() === gb && normClass(all[i].annotation) === ka) {
						all[i].annotation.linkGroup = target;
					}
				}
			}
			a.annotation.linkGroup = target;
			b.annotation.linkGroup = target;
			pickSource = null;
			if (typeof storeAnnotationImg === "function") storeAnnotationImg();
			schedule();
			return true;
		}
		function unlinkBox(poly) {
			if (!poly || !poly.annotation || !poly.annotation.linkGroup) return false;
			delete poly.annotation.linkGroup;
			sanitizeLinks();
			pickSource = null;
			if (typeof storeAnnotationImg === "function") storeAnnotationImg();
			schedule();
			return true;
		}
		function cancelPick() {
			if (!pickSource) return;
			pickSource = null;
			schedule();
		}
		function onBoxClick(poly) {
			if (!pickSource || !poly) return false;
			if (poly === pickSource) { cancelPick(); return true; }
			if (normClass(poly.annotation) && normClass(poly.annotation) === normClass(pickSource.annotation)) {
				linkPair(pickSource, poly);
				return true;
			}
			cancelPick();
			return false;
		}
		function onLinkBtnClick(poly) {
			if (!poly || !poly.annotation) return;
			if (pickSource === poly) { cancelPick(); return; }
			if (poly.annotation.linkGroup) { unlinkBox(poly); return; }
			var peers = sameClassPeers(poly);
			if (peers.length === 1) {
				linkPair(poly, peers[0]);
			} else if (peers.length > 1) {
				pickSource = poly;
				schedule();
			}
		}
		function ensureLayer() {
			var box = document.getElementById("box");
			if (!box) return null;
			var layer = document.getElementById("annoLinkLayer");
			if (!layer || layer.parentNode !== box) {
				if (layer && layer.parentNode) layer.parentNode.removeChild(layer);
				layer = document.createElement("div");
				layer.id = "annoLinkLayer";
				box.appendChild(layer);
			}
			return layer;
		}
		function paint() {
			rafId = 0;
			var box = document.getElementById("box");
			if (!box || typeof brd === "undefined" || !brd || !brd.objectsList) return;
			if (sanitizeLinks() && typeof storeAnnotationImg === "function") storeAnnotationImg();
			var all = boardPolys();
			var sel = selectedReadyPoly();
			if (pickSource && sel !== pickSource && all.indexOf(pickSource) < 0) pickSource = null;
			var hasAnyLinks = false, i;
			for (i = 0; i < all.length; i++) if (all[i].annotation && all[i].annotation.linkGroup) { hasAnyLinks = true; break; }
			var selPeers = sel ? sameClassPeers(sel) : [];
			var showSelBtn = !!(sel && (sel.annotation.linkGroup || selPeers.length >= 1));
			var layer = document.getElementById("annoLinkLayer");
			if (!hasAnyLinks && !showSelBtn && !pickSource) {
				if (layer) layer.innerHTML = "";
				return;
			}
			layer = ensureLayer();
			if (!layer) return;
			layer.innerHTML = "";

			var layerW = box.clientWidth || 0;
			var layerH = box.clientHeight || 0;
			function clampX(x, w) {
				var maxX = layerW > w + 2 ? layerW - w - 2 : 99999;
				return Math.max(2, Math.min(maxX, Math.round(x)));
			}
			function outsideTop(b, h) {
				var above = Math.round(b.y - h - 2);
				if (above >= 2) return above;
				var below = Math.round(b.y + b.h + 2);
				if (!layerH || below + h <= layerH - 2) return below;
				return Math.max(2, above);
			}
			function edgeSegment(b1, b2) {
				var cx1 = b1.x + b1.w / 2, cy1 = b1.y + b1.h / 2;
				var cx2 = b2.x + b2.w / 2, cy2 = b2.y + b2.h / 2;
				var dx = cx2 - cx1, dy = cy2 - cy1;
				if (!dx && !dy) return null;
				var hw1 = Math.max(b1.w / 2, 1), hh1 = Math.max(b1.h / 2, 1);
				var hw2 = Math.max(b2.w / 2, 1), hh2 = Math.max(b2.h / 2, 1);
				var t1 = 1 / Math.max(Math.abs(dx) / hw1, Math.abs(dy) / hh1);
				var t2 = 1 / Math.max(Math.abs(dx) / hw2, Math.abs(dy) / hh2);
				if (t1 + t2 >= 1) return null;
				return {
					x1: Math.round(cx1 + dx * t1),
					y1: Math.round(cy1 + dy * t1),
					x2: Math.round(cx2 - dx * t2),
					y2: Math.round(cy2 - dy * t2)
				};
			}

			// 1. Subtle dashed SVG connector lines between outer edges of boxes in the same linkGroup
			if (hasAnyLinks) {
				var byGroup = {}, g, k, key, list, j, b1, b2, seg;
				for (i = 0; i < all.length; i++) {
					g = all[i].annotation && all[i].annotation.linkGroup;
					if (!g) continue;
					k = normClass(all[i].annotation);
					key = k + "\0" + g;
					if (!byGroup[key]) byGroup[key] = [];
					byGroup[key].push(all[i]);
				}
				var svgNS = "http://www.w3.org/2000/svg";
				var svg = document.createElementNS(svgNS, "svg");
				svg.setAttribute("id", "annoLinkSvg");
				for (key in byGroup) {
					if (!byGroup.hasOwnProperty(key)) continue;
					list = byGroup[key];
					if (list.length < 2) continue;
					for (j = 0; j < list.length - 1; j++) {
						b1 = polyBounds(list[j]);
						b2 = polyBounds(list[j + 1]);
						if (!b1 || !b2) continue;
						seg = edgeSegment(b1, b2);
						if (!seg) continue;
						var line = document.createElementNS(svgNS, "line");
						line.setAttribute("x1", String(seg.x1));
						line.setAttribute("y1", String(seg.y1));
						line.setAttribute("x2", String(seg.x2));
						line.setAttribute("y2", String(seg.y2));
						line.setAttribute("class", "anno-link-line");
						svg.appendChild(line);
					}
				}
				layer.appendChild(svg);

				// 2. Small passive link badge outside above linked boxes (except selected box which has the interactive button)
				for (i = 0; i < all.length; i++) {
					if (!all[i].annotation || !all[i].annotation.linkGroup) continue;
					if (showSelBtn && all[i] === sel) continue;
					var pb = polyBounds(all[i]);
					if (!pb) continue;
					var badge = document.createElement("span");
					badge.className = "anno-link-badge";
					badge.innerHTML = LINK_SVG_ICON;
					badge.style.left = clampX(pb.x + pb.w - 17, 17) + "px";
					badge.style.top = outsideTop(pb, 17) + "px";
					layer.appendChild(badge);
				}
			}

			// 3. Clickable link/unlink button outside above the selected box
			if (showSelBtn) {
				var sb = polyBounds(sel);
				if (sb) {
					var isLinked = !!(sel.annotation && sel.annotation.linkGroup);
					var isPicking = (pickSource === sel);
					var btn = document.createElement("button");
					btn.type = "button";
					btn.id = "annoLinkBtn";
					btn.className = "anno-link-btn" + (isLinked ? " is-linked" : "") + (isPicking ? " is-picking" : "");
					btn.innerHTML = LINK_SVG_ICON;
					btn.title = isPicking
						? "Κλικ στο άλλο κομμάτι (Esc ακύρωση)"
						: isLinked
							? "Συνδεδεμένο (hits=1 στο JSON) — κλικ για αποσύνδεση"
							: (selPeers.length === 1
								? "Σύνδεση με το άλλο κομμάτι (hits=1 στο JSON)"
								: "Σύνδεση με άλλο κομμάτι (κλικ και μετά διάλεξε το κομμάτι)");
					btn.style.left = clampX(sb.x + sb.w - 21, 21) + "px";
					btn.style.top = outsideTop(sb, 21) + "px";
					btn.addEventListener("mousedown", function (e) { e.stopPropagation(); e.preventDefault(); });
					btn.addEventListener("click", function (e) {
						e.stopPropagation();
						e.preventDefault();
						onLinkBtnClick(sel);
					});
					layer.appendChild(btn);
				}
			}

			// 4. Multi-candidate pick targets: clickable pills outside above each same-class peer
			if (pickSource) {
				var cands = sameClassPeers(pickSource);
				for (i = 0; i < cands.length; i++) {
					(function (cand) {
						var cb = polyBounds(cand);
						if (!cb) return;
						var pill = document.createElement("button");
						pill.type = "button";
						pill.className = "anno-link-target";
						pill.textContent = "Σύνδεση";
						pill.title = "Κλικ για σύνδεση με το επιλεγμένο κομμάτι";
						pill.style.left = clampX(cb.x + cb.w / 2 - 28, 56) + "px";
						pill.style.top = outsideTop(cb, 22) + "px";
						pill.addEventListener("mousedown", function (e) { e.stopPropagation(); e.preventDefault(); });
						pill.addEventListener("click", function (e) {
							e.stopPropagation();
							e.preventDefault();
							linkPair(pickSource, cand);
						});
						layer.appendChild(pill);
					})(cands[i]);
				}
			}
		}
		function schedule() {
			if (rafId) return;
			rafId = requestAnimationFrame(paint);
		}
		function cleanup() {
			if (sanitizeLinks() && typeof storeAnnotationImg === "function") storeAnnotationImg();
			schedule();
		}
		if (typeof document !== "undefined") {
			document.addEventListener("keydown", function (e) {
				if (e && (e.key === "Escape" || e.keyCode === 27) && pickSource) cancelPick();
			});
		}
		return {
			schedule: schedule,
			paint: paint,
			cleanup: cleanup,
			cancelPick: cancelPick,
			onBoxClick: onBoxClick,
			linkPair: linkPair,
			unlinkBox: unlinkBox,
			sameClassPeers: sameClassPeers,
			sanitizeLinks: sanitizeLinks
		};
	})();
	window.AnnoBoxLink = BoxLink;


	function captionText(ann) {
		var brand = (ann.brand || "").trim();
		var location = (ann.tpoint || "").trim();
		var hits = parseInt(ann.hits, 10) || 0;
		if (!brand && !location) return { text: "NULL", empty: true };
		return { text: (brand || "—") + "|" + (location || "—"), empty: false };
	}

	function ensureCaptionLayer() {
		var box = document.getElementById("box");
		if (!box) return null;
		var layer = document.getElementById("annoCaptions");
		if (!layer || layer.parentNode !== box) {
			if (layer && layer.parentNode) layer.parentNode.removeChild(layer);
			layer = document.createElement("div");
			layer.id = "annoCaptions";
			box.appendChild(layer);
			capNodes = {};
		}
		return layer;
	}

	function tickCaptions() {
		capRaf = 0;
		if (!captionsOn) return;
		var layer = ensureCaptionLayer();
		if (layer && brd && brd.objectsList) {
			var seen = {};
			eachBoardPolygon(function (o) {
				if (!o.annotation) return;
				var id = o.id;
				seen[id] = true;
				var pos = topLeft(o);
				var cap = captionText(o.annotation);
				var node = capNodes[id];
				if (!node) {
					node = document.createElement("div");
					node.className = "anno-cap";
					layer.appendChild(node);
					capNodes[id] = node;
				}
				if (node.textContent !== cap.text) node.textContent = cap.text;
				node.classList.toggle("is-null", cap.empty);
				if (pos) {
					node.style.left = Math.max(0, Math.round(pos.x) + 3) + "px";
					node.style.top = Math.max(0, Math.round(pos.y) + 3) + "px";
				}
			});
			for (var id in capNodes) {
				if (!capNodes.hasOwnProperty(id) || seen[id]) continue;
				if (capNodes[id].parentNode) capNodes[id].parentNode.removeChild(capNodes[id]);
				delete capNodes[id];
			}
		}
		capRaf = requestAnimationFrame(tickCaptions);
	}

	function setCaptions(on) {
		captionsOn = !!on;
		var btn = document.getElementById("btn_captions");
		if (btn) btn.classList.toggle("on", captionsOn);
		if (!captionsOn) {
			if (capRaf) cancelAnimationFrame(capRaf);
			capRaf = 0;
			var layer = document.getElementById("annoCaptions");
			if (layer && layer.parentNode) layer.parentNode.removeChild(layer);
			capNodes = {};
			return;
		}
		if (!capRaf) capRaf = requestAnimationFrame(tickCaptions);
	}

	function toggleCaptions() {
		setCaptions(!captionsOn);
	}

	/* ---- choose / delete / rename combinations (select mode, per-row ✎ and ✕) ---- */
	var editMode = false;
	var selected = {};
	var lastSelKey = "";
	var ask = null;
	var undoInfo = null;
	var askBusy = false;

	function cloneJson(v) { return JSON.parse(JSON.stringify(v)); }
	function trimText(v) { return String(v == null ? "" : v).replace(/^\s+|\s+$/g, ""); }
	function keyOfAnn(a) { return comboKey(trimText(a && a.brand), trimText(a && a.tpoint)); }
	function splitKey(k) { var p = String(k).split(SEP); return { brand: p[0] || "", location: p.slice(1).join(SEP) }; }
	function keyLabel(k) { var c = splitKey(k); return c.brand + " | " + c.location; }
	function toSet(keys) { var s = {}, i; for (i = 0; i < keys.length; i++) s[keys[i]] = true; return s; }
	function isLockedAnn(a) { return !!(a && a.locked); }

	function editFrameNames(live) {
		var images = (typeof allAnnotations !== "undefined" && allAnnotations && allAnnotations.images) || {};
		var openSet = null, out = [], name;
		if (typeof imIndices !== "undefined" && imIndices && imIndices.length) openSet = openNameSet();
		else if (!live) return out;
		// Same frames the pod's counts use: server keys may be the bare rel while imIndices are "cluster/rel".
		if (openSet && typeof frameImageEntry === "function") {
			var seen = typeof Set !== "undefined" ? new Set() : null, seenArr = seen ? null : [], i, entry, key, already, liveEntry = null;
			if (live && typeof imName !== "undefined" && imName) liveEntry = frameImageEntry(images, imName);
			for (i = 0; i < imIndices.length; i++) {
				name = imIndices[i];
				if (!name) continue;
				if (live && name === imName) continue;
				entry = frameImageEntry(images, name);
				if (!entry) continue;
				if (liveEntry && entry === liveEntry) continue;
				if (seen) {
					if (seen.has(entry)) continue;
					seen.add(entry);
				} else {
					already = false;
					for (var si = 0; si < seenArr.length; si++) if (seenArr[si] === entry) { already = true; break; }
					if (already) continue;
					seenArr.push(entry);
				}
				if (Object.prototype.hasOwnProperty.call(images, name) && images[name] === entry) { out.push(name); continue; }
				for (key in images) if (Object.prototype.hasOwnProperty.call(images, key) && images[key] === entry) { out.push(key); break; }
			}
			return out;
		}
		for (name in images) {
			if (!Object.prototype.hasOwnProperty.call(images, name) || !images[name]) continue;
			if (openSet && !openSet[name]) continue;
			if (live && name === imName) continue;
			out.push(name);
		}
		return out;
	}

	// Which boxes a set of combos covers: the same frames the counts in the list come from.
	function planCombos(set) {
		var live = useLiveBoard();
		var images = allAnnotations.images || {};
		var p = { live: live, stored: [], board: [], boxes: 0, locked: 0, frames: 0, perKey: {} };
		function bump(k, locked) {
			var e = p.perKey[k] || (p.perKey[k] = { boxes: 0, locked: 0 });
			if (locked) { e.locked++; p.locked++; } else { e.boxes++; p.boxes++; }
		}
		editFrameNames(live).forEach(function (name) {
			var anns = images[name].annotations || [], hit = 0, i, k;
			for (i = 0; i < anns.length; i++) {
				if (!anns[i]) continue;
				k = keyOfAnn(anns[i]);
				if (!set[k]) continue;
				if (isLockedAnn(anns[i])) bump(k, true);
				else { bump(k, false); hit++; }
			}
			if (hit) { p.stored.push(name); p.frames++; }
		});
		if (live) {
			var hereHit = false;
			eachBoardPolygon(function (o) {
				var a = o.annotation || {};
				if (!trimText(a.brand) || !trimText(a.tpoint)) return;
				var k = keyOfAnn(a);
				if (!set[k]) return;
				if (isLockedAnn(a)) bump(k, true);
				else { bump(k, false); p.board.push(o); hereHit = true; }
			});
			if (hereHit) p.frames++;
		}
		return p;
	}

	function storesSnapshot() {
		return { targets: cloneJson(targetsForProject()), locks: locksForProject().slice(), views: viewsForProject(), trainLocks: hasTrainLockEntry() ? trainLocksForProject() : null };
	}

	function storesRestore(s) {
		replaceTargets(s.targets);
		setLocks(s.locks);
		setViews(s.views);
		if (s.trainLocks) setTrainLocks(s.trainLocks);
	}

	function storeHasKey(set) {
		var t = targetsForProject(), l = locksForProject(), v = viewsForProject(), tl = trainLocksForProject(), k;
		for (k in set) {
			if (!set.hasOwnProperty(k)) continue;
			if (t[k] != null || l.indexOf(k) !== -1 || v.indexOf(k) !== -1 || tl.indexOf(k) !== -1) return true;
		}
		return false;
	}

	function persistEdit(live) {
		// same chain a manual change takes: board -> allAnnotations -> localStorage -> live/server sync
		if (live && typeof storeAnnotationImg === "function") {
			try { storeAnnotationImg(); } catch (e) {}
		}
		try {
			if (typeof prefs !== "undefined" && prefs) allAnnotations.prefs = prefs;
			localStorage.allAnnotations = JSON.stringify(allAnnotations);
		} catch (e2) {}
		if (window.AnnoSync) {
			try { if (AnnoSync.rememberProject) AnnoSync.rememberProject(); } catch (e3) {}
			try { if (AnnoSync.noteChange) AnnoSync.noteChange(); } catch (e4) {}
		}
		openSetCache = { list: null, set: null };
		remainState = { list: null, sig: null, storedBare: 0 };
		refresh();
	}

	function snapshotFrames(p, undo) {
		var images = allAnnotations.images || {};
		p.stored.forEach(function (name) { undo.frames[name] = cloneJson(images[name]); });
		if (p.board.length && typeof imName !== "undefined" && imName) {
			undo.boardFrame = imName;
			var bkey = imName;
			if (!(images[bkey]) && typeof frameImageEntry === "function") {
				var bent = frameImageEntry(images, imName), bk;
				if (bent) for (bk in images) if (Object.prototype.hasOwnProperty.call(images, bk) && images[bk] === bent) { bkey = bk; break; }
			}
			undo.boardKey = bkey;
			undo.frames[bkey] = images[bkey] ? cloneJson(images[bkey]) : null;
		}
	}

	function newUndo(kind, label) {
		return {
			kind: kind, label: label, project: projectKey(), at: (typeof imName !== "undefined" ? imName : ""),
			frames: {}, boardFrame: "", boardBoxes: [], boardChanged: [], boardKey: "", stores: storesSnapshot()
		};
	}

	function dropFromStores(keys) {
		var t = cloneJson(targetsForProject()), l = locksForProject().slice(), v = viewsForProject(), tl = trainLocksForProject(), i, at;
		for (i = 0; i < keys.length; i++) {
			delete t[keys[i]];
			at = l.indexOf(keys[i]); if (at >= 0) l.splice(at, 1);
			at = v.indexOf(keys[i]); if (at >= 0) v.splice(at, 1);
			at = tl.indexOf(keys[i]); if (at >= 0) tl.splice(at, 1);
		}
		replaceTargets(t);
		setLocks(l);
		setViews(v);
		if (hasTrainLockEntry()) setTrainLocks(tl);
	}

	function deleteCombos(keys) {
		var set = toSet(keys), live = useLiveBoard(), p, undo, images, gone = 0;
		if (live && typeof storeAnnotationImg === "function") { try { storeAnnotationImg(); } catch (e) {} }
		p = planCombos(set);
		if (!p.boxes && !storeHasKey(set)) return { boxes: 0, frames: 0, locked: p.locked };
		undo = newUndo("delete", keys.length === 1 ? keyLabel(keys[0]) : (keys.length + " συνδυασμοί"));
		snapshotFrames(p, undo);
		images = allAnnotations.images;
		p.stored.forEach(function (name) {
			var e = images[name], kept = (e.annotations || []).filter(function (a) { return !(a && set[keyOfAnn(a)] && !isLockedAnn(a)); });
			if (kept.length) e.annotations = kept;
			else delete images[name];
		});
		if (p.board.length) {
			p.board.forEach(function (o) {
				var sd = null, a = o.annotation || {};
				try { sd = getPolyStartDiag(o); } catch (e) { sd = null; }
				if (sd) undo.boardBoxes.push({ start: sd.start.slice(), diag: sd.diag.slice(), ann: cloneJson({ group: a.group, brand: a.brand, tpoint: a.tpoint, hits: a.hits, timestamp: a.timestamp || "", fromSuggest: !!(a.fromSuggest || o._liveFromSuggest), origin: a.origin, suggest_class: a.suggest_class, suggest_conf: a.suggest_conf, suggest_box: a.suggest_box, linkGroup: a.linkGroup || "" }) });
			});
			window.__liveBatchDelete = true;
			brd.suspendUpdate();
			try {
				p.board.forEach(function (o) {
					if (brd.objectsList.indexOf(o) < 0) return;
					removePolygon(o);
					gone++;
				});
			} finally {
				brd.unsuspendUpdate();
				window.__liveBatchDelete = false;
			}
			if (typeof window.__liveBatchFinish === "function") window.__liveBatchFinish();
			try { if (typeof resetGUIAnnoInfo === "function") resetGUIAnnoInfo(); } catch (e5) {}
		}
		var fullyGone = keys.filter(function (k) { return !(p.perKey[k] && p.perKey[k].locked); });
		dropFromStores(fullyGone);
		persistEdit(live);
		keys.forEach(function (k) { delete selected[k]; });
		undoInfo = undo;
		return { boxes: p.boxes, frames: p.frames, locked: p.locked };
	}

	function brandChoices() {
		var out = [], seen = {}, c, conns = (typeof prefs !== "undefined" && prefs && prefs.conns) || {};
		for (c in conns) {
			if (!conns.hasOwnProperty(c) || !conns[c] || !conns[c].brand || seen[conns[c].brand]) continue;
			seen[conns[c].brand] = 1;
			out.push(conns[c].brand);
		}
		return out;
	}

	function connsOfBrand(brand) {
		var out = [], c, conns = (typeof prefs !== "undefined" && prefs && prefs.conns) || {};
		for (c in conns) if (conns.hasOwnProperty(c) && conns[c] && conns[c].brand === brand) out.push(conns[c]);
		return out;
	}

	function pickGroup(brand, preferred) {
		var list = connsOfBrand(brand), i;
		for (i = 0; i < list.length; i++) if (list[i].group === preferred) return list[i].group;
		return list.length ? list[0].group : preferred;
	}

	function locationsOfBrand(brand) {
		var out = [], seen = {}, list = connsOfBrand(brand), i, j, t;
		for (i = 0; i < list.length; i++) {
			for (j = 0; j < (list[i].tpoints || []).length; j++) {
				t = trimText(list[i].tpoints[j]);
				if (t && !seen[t]) { seen[t] = 1; out.push(t); }
			}
		}
		return out;
	}

	function ensureLocation(group, brand, loc) {
		if (typeof prefs === "undefined" || !prefs || !prefs.conns) return;
		var id = group + "__" + brand, conn = prefs.conns[id], i, key;
		if (!conn) return;
		if (!conn.tpoints) conn.tpoints = [];
		for (i = 0; i < conn.tpoints.length; i++) if (trimText(conn.tpoints[i]) === loc) return;
		conn.tpoints.push(loc);
		if (!prefs.tpoints) prefs.tpoints = [];
		if (prefs.tpoints.indexOf(loc) === -1) prefs.tpoints.push(loc);
		if (!prefs.userAdds) prefs.userAdds = {};
		key = id;
		if (!prefs.userAdds[key]) prefs.userAdds[key] = { group: conn.group, brand: conn.brand, tpoints: [] };
		if (!prefs.userAdds[key].tpoints) prefs.userAdds[key].tpoints = [];
		prefs.userAdds[key].tpoints.push(loc);
	}

	function refreshSideLists() {
		try {
			var id = $("#brands ul li.selected").first().attr("id");
			if (!id || typeof fillTouchpoints !== "function") return;
			var sel = $.trim($("#tpoints ul li.selected").first().text());
			fillTouchpoints(id);
			if (typeof tpointsInit === "function") tpointsInit();
			if (sel) $("#tpoints ul li").filter(function () { return $.trim($(this).text()) === sel; }).first().addClass("selected");
			if (typeof paintStickyMarks === "function") paintStickyMarks();
		} catch (e) {}
	}

	function newKeyFor(key, brandIn, locIn) {
		var c = splitKey(key);
		return comboKey(brandIn || c.brand, locIn || c.location);
	}

	function checkRename(keys, brandIn, locIn) {
		if (!brandIn && !locIn) return "γράψε νέο brand ή νέο location";
		if (brandIn && !connsOfBrand(brandIn).length) return "το brand «" + brandIn + "» δεν υπάρχει στη λίστα";
		var changes = keys.filter(function (k) { return newKeyFor(k, brandIn, locIn) !== k; });
		if (!changes.length) return "δεν αλλάζει τίποτα";
		return "";
	}

	function renameCombos(keys, brandIn, locIn) {
		var set = toSet(keys), live = useLiveBoard(), p, undo, images, moved = 0;
		if (live && typeof storeAnnotationImg === "function") { try { storeAnnotationImg(); } catch (e) {} }
		p = planCombos(set);
		if (!p.boxes) return { boxes: 0, frames: 0, locked: p.locked };
		undo = newUndo("rename", "");
		snapshotFrames(p, undo);
		images = allAnnotations.images;
		function apply(a) {
			var group = brandIn ? pickGroup(brandIn, a.group) : a.group;
			var brand = brandIn || trimText(a.brand);
			var loc = locIn || trimText(a.tpoint);
			ensureLocation(group, brand, loc);
			a.group = group; a.brand = brand; a.tpoint = loc;
		}
		p.stored.forEach(function (name) {
			var anns = images[name].annotations || [], i;
			for (i = 0; i < anns.length; i++) {
				if (!anns[i] || !set[keyOfAnn(anns[i])] || isLockedAnn(anns[i])) continue;
				if (newKeyFor(keyOfAnn(anns[i]), brandIn, locIn) === keyOfAnn(anns[i])) continue;
				apply(anns[i]); moved++;
			}
		});
		p.board.forEach(function (o) {
			var a = o.annotation, k = keyOfAnn(a);
			if (newKeyFor(k, brandIn, locIn) === k) return;
			undo.boardChanged.push({ poly: o, group: a.group, brand: a.brand, tpoint: a.tpoint });
			apply(a); moved++;
		});
		if (p.board.length && typeof brd !== "undefined" && brd && brd.update) brd.update();
		// targets / pins / views follow the new name when nothing locked stays behind under the old one
		var t = cloneJson(targetsForProject()), l = locksForProject().slice(), v = viewsForProject(), tl = trainLocksForProject();
		keys.forEach(function (k) {
			var nk = newKeyFor(k, brandIn, locIn), at, at2;
			if (nk === k || (p.perKey[k] && p.perKey[k].locked)) return;
			if (t[k] != null) { if (t[nk] == null) t[nk] = t[k]; delete t[k]; }
			at = l.indexOf(k);
			if (at >= 0) { if (l.indexOf(nk) === -1) l[at] = nk; else l.splice(at, 1); }
			at2 = v.indexOf(k);
			if (at2 >= 0) { if (v.indexOf(nk) === -1) v[at2] = nk; else v.splice(at2, 1); }
			var at3 = tl.indexOf(k);
			if (at3 >= 0) { if (tl.indexOf(nk) === -1) tl[at3] = nk; else tl.splice(at3, 1); }
		});
		replaceTargets(t); setLocks(l); setViews(v);
		if (hasTrainLockEntry()) setTrainLocks(tl);
		refreshSideLists();
		persistEdit(live);
		selected = {};
		undoInfo = undo;
		undo.label = keys.length === 1 ? (keyLabel(keys[0]) + " → " + keyLabel(newKeyFor(keys[0], brandIn, locIn))) : (keys.length + " συνδυασμοί μετονομάστηκαν");
		return { boxes: moved, frames: p.frames, locked: p.locked };
	}

	function undoEdit() {
		var u = undoInfo, live, boardLive, name, images, i, b, poly;
		if (!u) return;
		undoInfo = null;
		if (u.project !== projectKey() || (typeof imName !== "undefined" && imName !== u.at)) { paintAsk(); return; }
		live = useLiveBoard();
		boardLive = live && u.boardFrame && imName === u.boardFrame;
		images = allAnnotations.images;
		for (name in u.frames) {
			if (!u.frames.hasOwnProperty(name)) continue;
			if (boardLive && name === (u.boardKey || u.boardFrame)) continue;
			if (u.frames[name]) images[name] = cloneJson(u.frames[name]);
			else delete images[name];
		}
		if (boardLive) {
			if (u.kind === "delete") {
				brd.suspendUpdate();
				for (i = 0; i < u.boardBoxes.length; i++) {
					b = u.boardBoxes[i];
					poly = createPolygon(b.start.slice(), b.diag.slice());
					poly.annotation = { group: b.ann.group, brand: b.ann.brand, tpoint: typeof tpointText === "function" ? tpointText(b.ann.tpoint) : b.ann.tpoint, hits: b.ann.hits, timestamp: b.ann.timestamp || "", locked: false };
					if (b.ann.fromSuggest) { poly.annotation.fromSuggest = true; poly._liveFromSuggest = true; }
					if (b.ann.origin) poly.annotation.origin = b.ann.origin;
					if (b.ann.suggest_class) poly.annotation.suggest_class = b.ann.suggest_class;
					if (typeof b.ann.suggest_conf === "number") poly.annotation.suggest_conf = b.ann.suggest_conf;
					if (b.ann.suggest_box) poly.annotation.suggest_box = b.ann.suggest_box;
					if (b.ann.linkGroup) poly.annotation.linkGroup = String(b.ann.linkGroup);
				}
				brd.unsuspendUpdate();
			} else {
				for (i = 0; i < u.boardChanged.length; i++) {
					b = u.boardChanged[i];
					if (brd.objectsList.indexOf(b.poly) < 0 || !b.poly.annotation) continue;
					b.poly.annotation.group = b.group; b.poly.annotation.brand = b.brand; b.poly.annotation.tpoint = b.tpoint;
				}
				if (brd.update) brd.update();
			}
		}
		storesRestore(u.stores);
		persistEdit(live);
		BoxLink.cleanup();
		noticeText = "Η αλλαγή αναιρέθηκε.";
		paintAsk();
	}

	/* ---- the small confirm / rename / result area under the search box ---- */
	var noticeText = "";

	function askEl() { return document.getElementById("comboEditAsk"); }

	function mk(tag, cls, text) {
		var el = document.createElement(tag);
		if (cls) el.className = cls;
		if (text != null) el.textContent = text;
		return el;
	}

	function plural(n, one, many) { return n + " " + (n === 1 ? one : many); }

	function describePlan(keys) {
		var p = planCombos(toSet(keys));
		return { p: p, text: plural(p.boxes, "τετράγωνο", "τετράγωνα") + " σε " + plural(p.frames, "εικόνα", "εικόνες") + (p.locked ? (", " + p.locked + " κλειδωμένα μένουν") : "") };
	}

	function openAsk(kind, keys) {
		if (!keys.length) return;
		noticeText = "";
		ask = { kind: kind, keys: keys.slice() };
		paintAsk(true);
	}

	function closeAsk() {
		ask = null;
		noticeText = "";
		paintAsk();
	}

	function paintAsk(focus) {
		var box = askEl();
		if (!box) return;
		while (box.firstChild) box.removeChild(box.firstChild);
		box.className = "";
		if (ask) {
			var d = describePlan(ask.keys);
			var names = ask.keys.length === 1 ? ("«" + keyLabel(ask.keys[0]) + "»") : (ask.keys.length + " συνδυασμούς");
			box.className = "on " + ask.kind;
			if (ask.kind === "delete") {
				box.appendChild(mk("div", "ce-text", "Να σβηστούν " + names + ": " + d.text + (d.p.boxes ? "." : " (μόνο ο στόχος/το τικ).")));
				var yes = mk("button", "ce-yes", "Σβήσιμο");
				yes.type = "button"; yes.setAttribute("data-act", "do-delete");
				var no = mk("button", "ce-no", "Άκυρο");
				no.type = "button"; no.setAttribute("data-act", "cancel");
				var row = mk("div", "ce-row"); row.appendChild(yes); row.appendChild(no);
				box.appendChild(row);
			} else {
				box.appendChild(mk("div", "ce-text", "Μετονομασία " + names + " (" + d.text + "). Άφησε κενό ό,τι δεν αλλάζει."));
				var single = ask.keys.length === 1 ? splitKey(ask.keys[0]) : null;
				var bi = mk("input", "ce-brand"); bi.type = "text"; bi.setAttribute("list", "comboBrandList"); bi.placeholder = single ? "brand" : "brand (όπως είναι)"; bi.autocomplete = "off";
				var li = mk("input", "ce-loc"); li.type = "text"; li.setAttribute("list", "comboLocList"); li.placeholder = single ? "location" : "location (όπως είναι)"; li.autocomplete = "off";
				if (single) { bi.value = single.brand; li.value = single.location; }
				var bl = mk("datalist"); bl.id = "comboBrandList";
				brandChoices().forEach(function (b) { var o = mk("option"); o.value = b; bl.appendChild(o); });
				var ll = mk("datalist"); ll.id = "comboLocList";
				var fillLocs = function () {
					while (ll.firstChild) ll.removeChild(ll.firstChild);
					var br = $.trim(bi.value);
					var brands = br ? [br] : ask.keys.map(function (k) { return splitKey(k).brand; });
					var seen = {};
					brands.forEach(function (b) { locationsOfBrand(b).forEach(function (t) { if (seen[t]) return; seen[t] = 1; var o = mk("option"); o.value = t; ll.appendChild(o); }); });
				};
				fillLocs();
				bi.addEventListener("input", fillLocs);
				bi.addEventListener("change", fillLocs);
				var ok = mk("button", "ce-yes", "Μετονομασία");
				ok.type = "button"; ok.setAttribute("data-act", "do-rename");
				var cancel = mk("button", "ce-no", "Άκυρο");
				cancel.type = "button"; cancel.setAttribute("data-act", "cancel");
				var err = mk("div", "ce-err");
				var r1 = mk("div", "ce-row");
				r1.appendChild(bi); r1.appendChild(li);
				var r2 = mk("div", "ce-row"); r2.appendChild(ok); r2.appendChild(cancel);
				box.appendChild(r1); box.appendChild(err); box.appendChild(r2); box.appendChild(bl); box.appendChild(ll);
				var onKey = function (e) {
					e.stopPropagation();
					if (e.key === "Enter") { e.preventDefault(); ok.click(); }
					else if (e.key === "Escape") { e.preventDefault(); closeAsk(); }
				};
				bi.addEventListener("keydown", onKey);
				li.addEventListener("keydown", onKey);
				if (focus) setTimeout(function () { try { (single ? li : bi).focus(); (single ? li : bi).select(); } catch (e) {} }, 0);
			}
		} else if (noticeText || undoInfo) {
			box.className = "on notice";
			box.appendChild(mk("div", "ce-text", noticeText));
			if (undoInfo) {
				var un = mk("button", "ce-yes", "Αναίρεση");
				un.type = "button"; un.setAttribute("data-act", "undo");
				box.appendChild(un);
			}
			var x = mk("button", "ce-no", "×");
			x.type = "button"; x.setAttribute("data-act", "dismiss"); x.title = "κλείσιμο";
			box.appendChild(x);
		}
	}

	function doDeleteAsk() {
		if (!ask || ask.kind !== "delete" || askBusy) return;
		askBusy = true;
		var keys = ask.keys, res;
		try { res = deleteCombos(keys); } finally { askBusy = false; }
		ask = null;
		noticeText = res.boxes ? ("Σβήστηκαν " + plural(res.boxes, "τετράγωνο", "τετράγωνα") + " από " + plural(res.frames, "εικόνα", "εικόνες") + (res.locked ? (" · " + res.locked + " κλειδωμένα έμειναν") : "") + ".") : (res.locked ? (res.locked + " κλειδωμένα έμειναν· δεν σβήστηκε τίποτα.") : "Δεν υπήρχε κάτι να σβηστεί.");
		paintAsk();
	}

	function doRenameAsk() {
		if (!ask || ask.kind !== "rename" || askBusy) return;
		var box = askEl(), brandIn = $.trim(box.querySelector(".ce-brand").value), locIn = $.trim(box.querySelector(".ce-loc").value);
		var single = ask.keys.length === 1 ? splitKey(ask.keys[0]) : null;
		if (single) { if (brandIn === single.brand) brandIn = ""; if (locIn === single.location) locIn = ""; }
		var problem = checkRename(ask.keys, brandIn, locIn);
		if (problem) { box.querySelector(".ce-err").textContent = problem; return; }
		askBusy = true;
		var keys = ask.keys, res;
		try { res = renameCombos(keys, brandIn, locIn); } finally { askBusy = false; }
		ask = null;
		noticeText = res.boxes ? ("Μετονομάστηκαν " + plural(res.boxes, "τετράγωνο", "τετράγωνα") + " σε " + plural(res.frames, "εικόνα", "εικόνες") + (res.locked ? (" · " + res.locked + " κλειδωμένα έμειναν") : "") + ".") : (res.locked ? (res.locked + " κλειδωμένα έμειναν· δεν άλλαξε τίποτα.") : "Δεν υπήρχε κάτι να αλλάξει.");
		paintAsk();
	}

	function visibleKeys() {
		var list = document.getElementById("comboList"), out = [], i, el;
		if (!list) return out;
		for (i = 0; i < list.children.length; i++) {
			el = list.children[i];
			if (el._comboKey && el.style.display !== "none") out.push(el._comboKey);
		}
		return out;
	}

	function selectedKeys() {
		var vis = visibleKeys(), out = [], i;
		for (i = 0; i < vis.length; i++) if (selected[vis[i]]) out.push(vis[i]);
		return out;
	}

	function setEditMode(on) {
		editMode = !!on;
		if (!editMode) selected = {};
		lastSelKey = "";
		paintEdit();
	}

	function pickRow(key, on, range) {
		var vis = visibleKeys(), a, b, i;
		if (range && lastSelKey && lastSelKey !== key) {
			a = vis.indexOf(lastSelKey); b = vis.indexOf(key);
			if (a >= 0 && b >= 0) {
				for (i = Math.min(a, b); i <= Math.max(a, b); i++) selected[vis[i]] = true;
				lastSelKey = key;
				paintEdit();
				return;
			}
		}
		if (on) selected[key] = true; else delete selected[key];
		lastSelKey = key;
		paintEdit();
	}

	function paintEdit() {
		var panel = document.getElementById("comboPanel");
		if (!panel) return;
		var k, keys;
		panel.classList.toggle("is-edit", editMode);
		var btn = document.getElementById("comboEditBtn");
		if (btn) btn.classList.toggle("on", editMode);
		for (k in selected) if (selected.hasOwnProperty(k) && !rowEls[k]) delete selected[k];
		for (k in rowEls) if (rowEls.hasOwnProperty(k)) {
			rowEls[k].classList.toggle("is-sel", !!selected[k]);
			var cb = rowEls[k].querySelector(".combo-sel");
			if (cb) cb.checked = !!selected[k];
		}
		if (undoInfo && (undoInfo.project !== projectKey() || (typeof imName !== "undefined" && imName !== undoInfo.at))) {
			undoInfo = null;
			if (!ask) { noticeText = ""; paintAsk(); }
		}
		if (!editMode) return;
		keys = selectedKeys();
		var vis = visibleKeys();
		var cnt = document.getElementById("comboSelCount");
		if (cnt) cnt.textContent = keys.length ? (keys.length + " επιλεγμένα") : "διάλεξε συνδυασμούς";
		var all = document.getElementById("comboSelAll");
		if (all) { all.checked = vis.length > 0 && keys.length === vis.length; all.indeterminate = keys.length > 0 && keys.length < vis.length; }
		var del = document.getElementById("comboBulkDel"), ren = document.getElementById("comboBulkRen");
		if (del) del.disabled = !keys.length;
		if (ren) ren.disabled = !keys.length;
	}

	function bindEdit() {
		$("#comboEditBtn").on("click", function () { setEditMode(!editMode); this.blur(); });
		$("#comboSelAll").on("change", function () {
			var vis = visibleKeys(), i;
			if (this.checked) for (i = 0; i < vis.length; i++) selected[vis[i]] = true;
			else for (i = 0; i < vis.length; i++) delete selected[vis[i]];
			paintEdit();
		});
		$("#comboBulkDel").on("click", function () { openAsk("delete", selectedKeys()); this.blur(); });
		$("#comboBulkRen").on("click", function () { openAsk("rename", selectedKeys()); this.blur(); });
		$("#comboList").on("click", ".combo-sel", function (e) {
			e.stopPropagation();
			var row = $(this).closest(".combo-row")[0];
			if (row && row._comboKey) pickRow(row._comboKey, this.checked, e.shiftKey);
		});
		$("#comboList").on("click", ".combo-del", function (e) {
			e.stopPropagation();
			var row = $(this).closest(".combo-row")[0];
			if (row && row._comboKey) openAsk("delete", [row._comboKey]);
			this.blur();
		});
		$("#comboList").on("click", ".combo-ren", function (e) {
			e.stopPropagation();
			var row = $(this).closest(".combo-row")[0];
			if (row && row._comboKey) openAsk("rename", [row._comboKey]);
			this.blur();
		});
		$("#comboEditAsk").on("click", "button", function (e) {
			e.stopPropagation();
			var act = this.getAttribute("data-act");
			if (act === "do-delete") doDeleteAsk();
			else if (act === "do-rename") doRenameAsk();
			else if (act === "cancel" || act === "dismiss") closeAsk();
			else if (act === "undo") undoEdit();
			this.blur();
		});
	}

	function bind() {
		$("#comboGlanceOpen, #btn_combos").on("click", function () {
			togglePanel();
			this.blur();
		});
		$("#comboPanelClose").on("click", function () {
			setPanel(false);
		});
		$("#btn_captions").on("click", function () {
			toggleCaptions();
			this.blur();
		});
		$("#comboMetric").on("click", "button", function () {
			setMetric(this.getAttribute("data-metric"));
		});
		$("#comboTargetBtn").on("click", function () {
			var input = document.getElementById("comboTargetFile");
			if (input) input.click();
		});
		$("#comboSortSize").on("click", function () {
			sortBySize = !sortBySize;
			this.classList.toggle("on", sortBySize);
			try { localStorage.setItem(SORT_KEY, sortBySize ? "size" : ""); } catch (e) {}
			refresh();
		});
		$("#comboTargetFile").on("change", function () {
			var file = this.files && this.files[0];
			this.value = "";
			if (!file) return;
			var reader = new FileReader();
			reader.onload = function () {
				var doc;
				try { doc = JSON.parse(reader.result); }
				catch (err) {
					new Noty({ type: "error", theme: "mint", layout: "topRight", text: "το αρχείο δεν είναι json", timeout: 1600 }).show();
					return;
				}
				if (!doc || !doc.files || !doc.summary) {
					new Noty({ type: "error", theme: "mint", layout: "topRight", text: "αυτό το json δεν έχει στόχους", timeout: 1600 }).show();
					return;
				}
				rememberExposure(doc);
			};
			reader.readAsText(file);
		});
		$("#comboSearch").on("input", function () {
			query = this.value || "";
			refresh();
		});
		$("#comboViewBtn").on("click", function (e) {
			e.stopPropagation();
			viewOpen = !viewOpen;
			var menu = document.getElementById("comboViewMenu");
			if (menu) menu.classList.toggle("open", viewOpen);
			if (viewOpen) {
				var input = document.getElementById("comboViewSearch");
				if (input) window.setTimeout(function () { input.focus(); }, 0);
			}
		});
		$("#comboViewSearch").on("input", function () {
			viewQuery = this.value || "";
			refresh();
		});
		$("#comboViewSearch").on("click", function (e) { e.stopPropagation(); });
		$("#comboViewAll").on("click", function (e) {
			e.stopPropagation();
			setViews([]);
			refresh();
		});
		$("#comboViewList").on("change", ".combo-view-pin", function (e) {
			e.stopPropagation();
			var row = $(this).closest(".combo-view-row")[0];
			if (!row || !row._comboKey) return;
			var list = viewsForProject();
			var at = list.indexOf(row._comboKey);
			if (this.checked && at < 0) list.push(row._comboKey);
			if (!this.checked && at >= 0) list.splice(at, 1);
			setViews(list);
			refresh();
			followView();
		});
		$(document).on("click", function (e) {
			if (!$(e.target).closest("#comboView").length) {
				viewOpen = false;
				var menu = document.getElementById("comboViewMenu");
				if (menu) menu.classList.remove("open");
			}
		});
		$("#comboViewMenu").on("mousewheel DOMMouseScroll wheel", function (e) {
			e.stopPropagation();
		});
		$("#comboList").on("click", ".combo-row", function (e) {
			if ($(e.target).closest("input, label, button").length) return;
			if ((e.ctrlKey || e.metaKey || e.shiftKey) && this._comboKey) {
				if (!editMode) setEditMode(true);
				pickRow(this._comboKey, !selected[this._comboKey], e.shiftKey);
				return;
			}
			manualWatch = true;
			watchedKey = this._comboKey || "";
			refresh();
		});
		$("#comboList").on("click", ".combo-trainlock", function (e) {
			e.stopPropagation();
			var row = $(this).closest(".combo-row")[0];
			if (row && row._comboKey && isLocalMode()) {
				toggleTrainLock(row._comboKey);
				refresh();
			}
			this.blur();
		});
		$("#comboList").on("change", ".combo-pin", function (e) {
			e.stopPropagation();
			var row = $(this).closest(".combo-row")[0];
			if (!row || !row._comboKey) return;
			var list = locksForProject();
			var at = list.indexOf(row._comboKey);
			if (this.checked && at < 0) list.push(row._comboKey);
			if (!this.checked && at >= 0) list.splice(at, 1);
			setLocks(list);
			refresh();
		});
		$("#comboLockClear").on("click", function () {
			setLocks([]);
			refresh();
			this.blur();
		});
		$("#comboList").on("input", ".combo-target", function () {
			var row = $(this).closest(".combo-row")[0];
			if (!row || !row._comboKey) return;
			var raw = $.trim(this.value);
			setTarget(row._comboKey, raw === "" ? "" : (parseInt(raw, 10) || 0));
		});
		$("#comboList").on("change", ".combo-target", function () {
			var row = $(this).closest(".combo-row")[0];
			if (!row || !row._comboKey) return;
			var raw = $.trim(this.value);
			setTarget(row._comboKey, raw === "" ? "" : (parseInt(raw, 10) || 0));
			refresh();
		});
		$("#comboList").on("keydown", ".combo-target", function (e) {
			if (e.key === "Enter" || e.keyCode === 13) {
				e.preventDefault();
				this.blur();
			}
		});
		$("#comboPanel").on("mousewheel DOMMouseScroll wheel", function (e) {
			e.stopPropagation();
		});
		$("#comboPanelHead").on("mousedown", function (e) {
			if ($(e.target).closest("button, input").length) return;
			var panel = document.getElementById("comboPanel");
			var rect = panel.getBoundingClientRect();
			drag = { dx: e.clientX - rect.left, dy: e.clientY - rect.top };
			e.preventDefault();
		});
		$(document).on("mousemove", function (e) {
			if (!drag) return;
			var panel = document.getElementById("comboPanel");
			var left = Math.max(8, e.clientX - drag.dx);
			var top = Math.max(8, e.clientY - drag.dy);
			panel.style.left = left + "px";
			panel.style.top = top + "px";
			panel.style.right = "auto";
		});
		$(document).on("mouseup", function () {
			if (!drag) return;
			drag = null;
			var panel = document.getElementById("comboPanel");
			var rect = panel.getBoundingClientRect();
			try {
				localStorage.setItem(POS_KEY, JSON.stringify({ left: rect.left, top: rect.top }));
			} catch (e) {}
		});
		if (window.Mousetrap) {
			Mousetrap.bind(";", function (e) {
				if (e.preventDefault) e.preventDefault();
				toggleCaptions();
			});
		}
		if (typeof storeAnnotationImg === "function" && !storeAnnotationImg._liveWrapped) {
			var orig = storeAnnotationImg;
			window.storeAnnotationImg = function () {
				var result = orig.apply(this, arguments);
				refresh();
				return result;
			};
			window.storeAnnotationImg._liveWrapped = true;
		}
	}

	function init() {
		var savedMetric = "";
		try { savedMetric = localStorage.getItem(METRIC_KEY) || ""; } catch (e) {}
		metric = "boxes";	// hits are no longer shown in the UI
		try { sortBySize = localStorage.getItem(SORT_KEY) === "size"; } catch (e) {}
		var sortBtn = document.getElementById("comboSortSize");
		if (sortBtn) sortBtn.classList.toggle("on", sortBySize);
		var buttons = document.querySelectorAll("#comboMetric button");
		for (var i = 0; i < buttons.length; i++) {
			buttons[i].classList.toggle("on", buttons[i].getAttribute("data-metric") === metric);
		}
		bind();
		bindEdit();
		try {
			if (localStorage.getItem(EXPOSURE_BOUND_KEY)) pendingExposureClear = "1";
			localStorage.removeItem(EXPOSURE_KEY);
			localStorage.removeItem(EXPOSURE_BOUND_KEY);
		} catch (e3) {}
		var open = false;
		try {
			var flag = localStorage.getItem(OPEN_KEY);
			if (flag === "1") open = true;
			else if (flag === "0") open = false;
			else open = window.innerWidth >= 1600;
		} catch (e2) {
			open = window.innerWidth >= 1600;
		}
		setPanel(open);
		refresh();
		setInterval(function () { refresh(); BoxLink.schedule(); }, 400);
		paintHitsPad();
		window.addEventListener("resize", function () {
			var panel = document.getElementById("comboPanel");
			if (panel && panel.classList.contains("open")) placePanel();
		});
	}

	window.AnnoLive = {
		refresh: refresh,
		isLocalMode: isLocalMode,
		trainExcluded: trainExcluded,
		setTrainLocked: setTrainLocked,
		requestRetrain: requestRetrain,
		retrainRequest: retrainRequestForProject,
		adoptTrainExcluded: adoptTrainExcluded,
		applyServerTrainExcluded: applyServerTrainExcluded,
		hasTrainLockEntry: hasTrainLockEntry,
		clearExposurePlan: clearExposurePlan,
		openPanel: function () { setPanel(true); },
		placeComboPanel: placePanel,
		setCaptions: setCaptions,
		toggleCaptions: toggleCaptions,
		navCombo: function () { return null; },
		navCombos: function () {
			var list = viewCombos();
			return list.length ? list : null;
		}
	};

	if (document.getElementById("comboPanel")) init();
	else $(init);
})();
