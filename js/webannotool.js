
// ALL Variables		
var 
im, 
imWidth, 
imHeight, 
imName, 
imIndex, 
prev_imName, 
prev_imIndex, 
next_imName, 
next_imIndex, 
brd, 
imList = [],
imAll = {},
imIndices = [],
pendingFolderName = "",
clusterGroups = null,
clusterOrder = [],
clustersOpened = {},
clusterCursor = {},
activeCluster = "",
imLength,
highlighted = [],
prefs = {
	projectName: "",
	AnnotatorName: "",
	prefsFilename: "",
	imgFoldername: "",
	userAdds: {},
	groups: [],
	brands: [],
	tpoints: [],
	conns: {},
	seelater: []
},
presets = {
	'f1':[], 'f2':[], 'f3': [], 'f4': [], 'f5':[], 'f6':[], 'f7':[], 'f8':[], 'f9':[], 'f10':[], 'f11':[], 'f12':[],
	'alt+f1':[], 'alt+f2':[], 'alt+f3': [], 'alt+f4': [], 'alt+f5':[], 'alt+f6':[], 'alt+f7':[], 'alt+f8':[], 'alt+f9':[], 'alt+f10':[], 'alt+f11':[], 'alt+f12':[],
	'1':[], '2':[], '3': [], '4': [], '5':[], '6':[], '7':[], '8':[], '9':[], '0':[],
	'alt+1':[], 'alt+2':[], 'alt+3': [], 'alt+4': [], 'alt+5':[], 'alt+6':[], 'alt+7':[], 'alt+8':[], 'alt+9':[], 'alt+0':[],
	'q':[], 'w':[], 'e':[], 'r':[], 't':[], 'y':[], 'u':[], 'i':[], 'o':[], 'p':[],	
	'alt+q':[], 'alt+w':[], 'alt+e':[], 'alt+r':[], 'alt+t':[], 'alt+y':[], 'alt+u':[], 'alt+i':[], 'alt+o':[], 'alt+p':[],	
	'g':[], 'h':[], 'j':[], 'k':[], 'l':[], 'b':[],	'n':[], 'm':[],	
	'alt+g':[], 'alt+h':[], 'alt+j':[], 'alt+k':[], 'alt+l':[], 'alt+b':[],	'alt+n':[], 'alt+m':[],	
	"end":[]
},
allAnnotations = {
	project: "",
	imageNum: "",
	prefs: {},
	images: {},
	currentImage: "",
	presets: presets
},
/* Per-frame AI review meta from imported JSONs (aiStatus / aiReason).
   Kept in a side map so storeAnnotationImg rebuilds cannot drop it, and
   re-attached onto image entries for export round-trips. */
annoAiByName = {},
ctrlPressed = !1,
autosaveTimer, autosaveInterval = 60000,
imReadFlag = !1,
nullAnnoFlag = 0,
hasNull = 0,
lockedpreset = "",
presetGrab = null,
presetPointer = null,
prevopen = false,
fileInput = document.getElementById("projectFolder"),
newProjButton = document.getElementById("newProjButton"),
workspaceInput = document.getElementById("workspace"),
prefsRefresh = document.getElementById("prefsRefresh"),
prefsInput = document.getElementById("projectPrefs"),
loadAnn = document.getElementById("loadAnn"),
loadPresets = document.getElementById("loadPresets"),
// loadOpts = document.getElementById("loadOpts"),
imgNameInput = document.getElementById("imageName"),
colsFolded = false,
imNaturalW = 0,
imNaturalH = 0,
boxborder = "#4fe2ff",
boxborderwidth = 2,
highlightstrokecolor = "orange",
highlightstrokecolorwidth = 2,
mouseoverfillcolor = "white",
dotstrokecolor = "yellow";

window.onload = function() {
	Mousetrap.pause();
    checkLoadLocalStorage();
    for (var a = document.querySelectorAll('input[type="checkbox"].ios-switch'), b = 0, c; c = a[b++];) {
        var d = document.createElement("div");
        d.className = "switch";
        c.parentNode.insertBefore(d, c.nextSibling)
    }
};

window.onbeforeunload = function () {
    return "Have you downloaded the JSON file containing all the annotations?"
}

function showSpinner() {
    document.getElementById('myModal').style.display = "block";
}

function hideSpinner() {
    document.getElementById('myModal').style.display = "none";
}

//////// Event Listeners
if (workspaceInput) workspaceInput.addEventListener("change", function(a) {
    a = workspaceInput.options[workspaceInput.selectedIndex].text.toLowerCase();
    var b = "";
    "video" == a ? b = "css/video.css" : b = "css/photo.css" ;
    document.getElementById("workspace-css").setAttribute("href", b)
});
function autoAnnoHits(brand, tpoint) {
	if (window.AnnoSuggest && typeof AnnoSuggest.autoHits === "function") {
		var h = AnnoSuggest.autoHits(brand, tpoint);
		if (h >= 1) return h;
	}
	return 1;
}

function escapeClassWarnHtml(text) {
	return String(text || "")
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;");
}

function formatClassChangeLabel(brand, tpoint) {
	var b = String(brand || "").trim();
	var t = String(tpoint || "").trim();
	return b && t ? (b + "|" + t) : (b || t);
}

function shouldWarnClassChange(oldBrand, oldTpoint, newBrand, newTpoint) {
	var ob = String(oldBrand || "").trim();
	var ot = String(oldTpoint || "").trim();
	var nb = String(newBrand || "").trim();
	var nt = String(newTpoint || "").trim();
	if (!ob || !ot) return false;
	if (!nb || !nt) return false;
	return ob !== nb || ot !== nt;
}

function buildClassChangeWarningText(oldBrand, oldTpoint, newBrand, newTpoint) {
	return "Η κλάση αλλάζει από " + formatClassChangeLabel(oldBrand, oldTpoint) + " σε " + formatClassChangeLabel(newBrand, newTpoint);
}

function warnClassChange(oldBrand, oldTpoint, newBrand, newTpoint) {
	if (!shouldWarnClassChange(oldBrand, oldTpoint, newBrand, newTpoint)) return false;
	var text = buildClassChangeWarningText(oldBrand, oldTpoint, newBrand, newTpoint);
	if (typeof Noty !== "undefined") {
		try {
			new Noty({
				type: "warning",
				theme: "mint",
				layout: "topRight",
				queue: "classChange",
				killer: "classChange",
				text: escapeClassWarnHtml(text),
				progressBar: false,
				timeout: 2500,
				closeWith: ["click"]
			}).show();
		} catch (err) {}
	}
	return true;
}

function applySelectedBrandLocation() {
	var a = highlighted;
	var b = resolveBrandConn(), c = resolveTpoint();
	if (b === "" || c === "") {
		new Noty({ type: 'error', theme: 'mint', layout: 'topRight',  text: soleBrandConn() ? 'δεν βρέθηκε location για αυτό το brand' : 'δεν έχεις επιλέξει touchpoint',  timeout: 1000,  closeWith: ['click', 'button'],}).show();
		return false;
	}
	if (!a || a.length === 0) {
		new Noty({ type: 'error', theme: 'mint', layout: 'topRight',  text: 'δεν έχεις επιλέξει τετράγωνο',  timeout: 1000,  closeWith: ['click', 'button'],}).show();
		return false;
	}
	if (a.length > 1) {
		new Noty({ type: 'error', theme: 'mint', layout: 'topRight',  text: 'έχεις επιλέξει περισσότερα από ένα τετράγωνα',  timeout: 1000,  closeWith: ['click', 'button'],}).show();
		return false;
	}
	if (boxIsLocked(a[0])) return false;
	var group = b.split("__")[0], brand = b.split("__")[1], e = 0;
	for (e = 0; e < a.length; e++) {
		var prevBrand = a[e].annotation.brand || "";
		var prevTpoint = a[e].annotation.tpoint || "";
		var wasEmpty = !prevBrand || !prevTpoint;
		var same = prevBrand === brand && prevTpoint === c;
		var keepHits = parseInt(a[e].annotation.hits, 10);
		a[e].annotation.group = group;
		a[e].annotation.brand = brand;
		a[e].annotation.tpoint = c;
		a[e].annotation.hits = 1;
		if (!wasEmpty && !same) clearAiReviewOnEdit(a[e]);
		if (wasEmpty) nullAnnoFlag--;
		else warnClassChange(prevBrand, prevTpoint, brand, c);
		dehighlightAllObj();
	}
	if (typeof brd !== "undefined" && brd) brd.update();
	if (window.AnnoLive && AnnoLive.refresh) AnnoLive.refresh();
	resetAfterHitsApplied();
	return true;
}

document.addEventListener("keydown", function (ev) {
	if (!(ev.key === "Enter" || ev.keyCode === 13)) return;
	var t = ev.target;
	if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
	if (t && t.classList && t.classList.contains("editable")) return;
	if (t && (t.id === "newbrand" || t.id === "newtpoint" || t.id === "annoAsk" || t.id === "locReplaceYes")) return;
	if (document.getElementById("quickPick") && document.getElementById("quickPick").className.indexOf("on") !== -1) return;
	if (document.getElementById("suggestChip") && document.getElementById("suggestChip").className.indexOf("on") !== -1) return;
	if (!highlighted || !highlighted.length) return;
	if (!resolveBrandConn() || !resolveTpoint()) return;
	ev.preventDefault();
	applySelectedBrandLocation();
}, true);
$(function () {
	$("#annoEnter").on("click", function () {
		applySelectedBrandLocation();
		this.blur();
	});
});
	
document.addEventListener("dragstart", function(a) {
    a.preventDefault();
    return !1
});

loadAnn.addEventListener("change", function(a) {
    loadAnnotations();
    loadAnn.blur()
});
loadPresets.addEventListener("change", function(a) {
    loadPresetsFromJson();
    loadPresets.blur()
});	

imgNameInput.addEventListener("change", function(a) {
    if (imgNameInput.value == imName) return a.preventDefault(), !1;
    if ("" != document.getElementById("projectFolder").value) {
        var b = imIndices.indexOf(imgNameInput.value);
        if (-1 == b || imReadFlag) return a.preventDefault(), !1;
        imReadFlag = !0;
        loadImg(b)
    }
    imgNameInput.blur()
});
//////// END Event Listeners

function timestamp() {
	var d = new Date();
	var month = d.getUTCMonth();	//get the month
	var day = d.getDate();		//get the day
	var year = d.getFullYear();		//get the year
	var hours = d.getHours();		//get hours
	var minutes = d.getMinutes();		//get minutes
	var seconds = d.getSeconds();		//get seconds
	year = year.toString().substr(2,2);		//pull the last two digits of the year
	month = month + 1;		//increment month by 1 since it is 0 indexed
	month = month + "";		//converts month to a string
	if (month.length == 1)	{	month = "0" + month;	}		//if month is 1-9 pad right with a 0 for two digits
	day = day + "";		//convert day to string	
	if (day.length == 1)	{	day = "0" + day;	}		//if day is between 1-9 pad right with a 0 for two digits
	hours = hours + "";	//convert hours to string
	if (hours.length == 1)	{	hours = "0" + hours;	}		//if hours is 1-9 pad right with a 0 for two digits
	minutes = minutes + "";	//convert minutes to string
	if (minutes.length == 1)	{	minutes = "0" + minutes;	}		//if minutes is 1-9 pad right with a 0 for two digits
	seconds = seconds + "";	//convert seconds to string
	if (seconds.length == 1)	{	seconds = "0" + seconds;	}		//if seconds is 1-9 pad right with a 0 for two digits
	var mydate = year + month + day;		//return the string "MMddyy"
	//var mytime = hours + minutes + seconds;
	var mytime = hours + minutes;
	
	return mydate + "-" + mytime;
}

function bareImageName(key) {
	key = String(key || "");
	var cut = key.lastIndexOf("/");
	return cut < 0 ? key : key.slice(cut + 1);
}

/* Frame keys on the server are often the bare rel (00141); when a parent
   folder with several clusters is open, imIndices are "cluster/00141".
   These helpers treat those as the same frame, without mixing two clusters. */
function imageStem(name) {
	name = String(name || "").replace(/\\/g, "/");
	var base = name.split("/").pop();
	var dot = base.lastIndexOf(".");
	if (dot > 0) base = base.slice(0, dot);
	return base;
}

function imageDir(name) {
	name = String(name || "").replace(/\\/g, "/");
	var cut = name.lastIndexOf("/");
	return cut < 0 ? "" : name.slice(0, cut);
}

function imageKeysMatch(a, b) {
	if (a == null || b == null || a === "" || b === "") return false;
	a = String(a);
	b = String(b);
	if (a === b) return true;
	if (imageStem(a) !== imageStem(b)) return false;
	var da = imageDir(a), db = imageDir(b);
	return !da || !db || da === db;
}

/* Stem index for frameImageEntry: livehud refresh/collect used to scan every
   images[] key per frame (O(n²) as annotated count grew). Rebuild lazily when
   the map identity, key count, or an explicit invalidate changes. */
var _frameIdx = { images: null, n: -1, byStem: null };
var _frameIdxDirty = true;

function invalidateFrameImageIndex() {
	_frameIdxDirty = true;
}

function frameIndexCount(images) {
	var n = 0, key;
	for (key in images) {
		if (Object.prototype.hasOwnProperty.call(images, key) && images[key]) n++;
	}
	return n;
}

function rebuildFrameImageIndex(images) {
	var byStem = Object.create(null), key, img, label, rec, stem, arr, i;
	function push(stemKey, row) {
		if (!stemKey) return;
		arr = byStem[stemKey];
		if (!arr) {
			byStem[stemKey] = [row];
			return;
		}
		for (i = 0; i < arr.length; i++) if (arr[i].key === row.key) return;
		arr.push(row);
	}
	for (key in images) {
		if (!Object.prototype.hasOwnProperty.call(images, key) || !images[key]) continue;
		img = images[key];
		label = img.imageName || "";
		rec = { key: key, img: img, label: label };
		push(imageStem(key), rec);
		if (label) push(imageStem(label), rec);
	}
	_frameIdx.images = images;
	_frameIdx.n = frameIndexCount(images);
	_frameIdx.byStem = byStem;
	_frameIdxDirty = false;
	return _frameIdx;
}

function ensureFrameImageIndex(images) {
	/* Do not recount keys on every lookup — that reintroduced O(n) per frame
	   and made collect() quadratic again. Mutations call invalidateFrameImageIndex(). */
	if (!_frameIdxDirty && _frameIdx.images === images && _frameIdx.byStem) return _frameIdx;
	return rebuildFrameImageIndex(images);
}

function frameImageEntry(images, name) {
	if (!images || !name) return null;
	if (Object.prototype.hasOwnProperty.call(images, name) && images[name]) return images[name];
	var idx = ensureFrameImageIndex(images);
	var cands = idx.byStem[imageStem(name)];
	if (!cands || !cands.length) return null;
	var hits = [], seen = Object.create(null), i, c;
	for (i = 0; i < cands.length; i++) {
		c = cands[i];
		if (seen[c.key]) continue;
		if (imageKeysMatch(c.key, name) || (c.label && imageKeysMatch(c.label, name))) {
			seen[c.key] = 1;
			hits.push(c.img);
		}
	}
	return hits.length === 1 ? hits[0] : null;
}

function frameHasAnnotations(images, name) {
	var e = frameImageEntry(images, name);
	return !!(e && e.annotations && e.annotations.length);
}

function disposeBoardGroup(group) {
	if (!group || typeof brd === "undefined" || !brd) return;
	try { if (typeof group.ungroup === "function") group.ungroup(); } catch (e) {}
	try {
		if (group.id && brd.groups && Object.prototype.hasOwnProperty.call(brd.groups, group.id)) {
			delete brd.groups[group.id];
		}
	} catch (e2) {}
}

function countGrouped(grouped) {
	var n = 0, name;
	for (name in grouped) if (grouped.hasOwnProperty(name)) n += grouped[name].keys.length;
	return n;
}

function resetClusters() {
	clusterGroups = null;
	clusterOrder = [];
	clustersOpened = {};
	clusterCursor = {};
	activeCluster = "";
}

function hideClusterBar() {
	resetClusters();
	var sel = document.getElementById("clusterPick");
	if (!sel) return;
	sel.className = "";
	sel.innerHTML = "";
}

function clusterHasWork(name) {
	var prefix = name + "/", images = (allAnnotations && allAnnotations.images) || {}, key, i, keys;
	if (typeof clusterGroups !== "undefined" && clusterGroups && clusterGroups[name] && clusterGroups[name].keys) {
		keys = clusterGroups[name].keys;
		for (i = 0; i < keys.length; i++) if (frameHasAnnotations(images, keys[i])) return true;
		return false;
	}
	for (key in images) {
		if (!images.hasOwnProperty(key) || key.indexOf(prefix) !== 0) continue;
		if (images[key] && images[key].annotations && images[key].annotations.length) return true;
	}
	return false;
}

function paintClusterBar() {
	var sel = document.getElementById("clusterPick");
	if (!sel) return;
	sel.innerHTML = "";
	if (!clusterOrder || clusterOrder.length < 2) {
		sel.className = "";
		return;
	}
	sel.className = "on";
	var i, name, opt, n;
	for (i = 0; i < clusterOrder.length; i++) {
		name = clusterOrder[i];
		n = clusterGroups[name] ? clusterGroups[name].keys.length : 0;
		opt = document.createElement("option");
		opt.value = name;
		opt.textContent = (clusterHasWork(name) ? "✓ " : "") + name + "  (" + n + ")";
		sel.appendChild(opt);
	}
	sel.value = activeCluster;
}

function activateCluster(name) {
	if (!clusterGroups || !clusterGroups[name] || name === activeCluster || imReadFlag) return false;
	if (0 < nullAnnoFlag) {
		if (typeof highlightNull === "function") highlightNull();
		new Noty({ type: "error", theme: "mint", layout: "top", text: "NULL : κάποιο τετράγωνο δεν έχει πληροφορία", timeout: 1000, closeWith: ["click", "button"] }).show();
		return false;
	}
	if (activeCluster) clusterCursor[activeCluster] = imIndex;
	storeAnnotationImg();
	if (typeof endPresetGrab === "function") endPresetGrab();
	if (window.AnnoSuggest && AnnoSuggest.clear) AnnoSuggest.clear();
	activeCluster = name;
	clustersOpened[name] = true;
	applyClusterFileName(name);
	resetImageObjectUrls();
	imAll = clusterGroups[name].files;
	imIndices = clusterGroups[name].keys.slice();
	var idx = clusterCursor[name];
	if (!(idx >= 0) || idx >= imIndices.length) idx = 0;
	allAnnotations.imageNum = countGrouped(clusterFileTotals());
	paintClusterBar();
	imIndex = idx > 0 ? idx - 1 : -1;
	imReadFlag = true;
	loadImg(idx);
	return true;
}

function clusterFileTotals() {
	var grouped = {}, i, name;
	if (!clusterGroups) return grouped;
	for (i = 0; i < clusterOrder.length; i++) {
		name = clusterOrder[i];
		grouped[name] = { keys: clusterGroups[name].keys };
	}
	return grouped;
}

function applyClusterFileName(name) {
	if (!name) return;
	if (prefs && prefs.projectRoot === undefined) prefs.projectRoot = prefs.projectName || "";
	prefs.projectName = name;
	allAnnotations.project = name;
	if (window.AnnoSync && AnnoSync.noteProject) AnnoSync.noteProject(name);
	var el = document.getElementById("projectName");
	if (!el) return;
	if (el.tagName === "INPUT") el.value = name;
	else el.textContent = name;
}

function folderSelectionLabel(path) {
	var n = 0, i;
	if (clusterGroups && clusterOrder.length > 1) {
		for (i = 0; i < clusterOrder.length; i++) n += clusterGroups[clusterOrder[i]].keys.length;
	} else n = allAnnotations.imageNum || 0;
	var extra = clusterOrder && clusterOrder.length > 1 ? " · " + clusterOrder.length + " clusters" : "";
	return n ? "[" + n + " files" + extra + "]  " + path : path;
}

document.addEventListener("change", function (e) {
	if (!e.target || e.target.id !== "clusterPick") return;
	if (!activateCluster(e.target.value)) e.target.value = activeCluster;
});

function checkLoadLocalStorage() {
    "undefined" === typeof localStorage && alert("CAUTION: Local storage is not supported by your browser. For this reason autosave will not work. You have to manually save your annotations.");
    try {
        if ("undefined" !== typeof localStorage.allAnnotations && "" !== localStorage.allAnnotations) {
            allAnnotations = JSON.parse(localStorage.allAnnotations);
            prefs = allAnnotations.prefs;
            presets = allAnnotations.presets;
            if (prefs && prefs.projectName) document.getElementById("projectName").innerHTML = prefs.projectName;
            if (prefs && prefs.AnnotatorName) document.getElementById("AnnotatorName").innerHTML = prefs.AnnotatorName;
            if (typeof paintSavedBrands === "function") paintSavedBrands();
            resetGUIAnnoInfo();
            annoAiClear();
            annoAiIngestImages(allAnnotations.images);
            if (typeof syncAiReviewUi === "function") syncAiReviewUi();
        }
    } catch (e) {}
    if (window.AnnoSync && AnnoSync.noteHydrated) AnnoSync.noteHydrated();
}

function annoAiNormalizeStatus(status) {
	status = String(status || "").trim();
	if (status === "auto_ok" || status === "needs_review") return status;
	return "";
}

var ANNO_AI_REVIEW_KNOWN = {
	ok: 1,
	relabel: 1,
	relabel_suggested: 1,
	relabel_invalid: 1,
	delete_suggested: 1,
	uncertain: 1,
	no_verdict: 1,
	not_checked: 1,
	unknown: 1,
	added: 1
};

function annoAiNormalizeReview(review) {
	review = String(review || "").trim();
	if (review === "relabeled") return "relabel";
	if (ANNO_AI_REVIEW_KNOWN[review]) return review;
	return "";
}

function boxNeedsAiAttention(polyOrAnn) {
	var r, ann;
	if (!polyOrAnn) return false;
	ann = polyOrAnn.annotation || polyOrAnn;
	r = annoAiNormalizeReview(ann && ann.aiReview);
	return r === "uncertain" || r === "relabel" || r === "relabel_suggested";
}

function annoAiIsAddedAnn(ann) {
	return annoAiNormalizeReview(ann && ann.aiReview) === "added";
}

function boxIsAiAdded(polyOrAnn) {
	var ann;
	if (!polyOrAnn) return false;
	ann = polyOrAnn.annotation || polyOrAnn;
	return annoAiIsAddedAnn(ann);
}

var AI_REVIEW_STROKE = "#e6a100"; /* uncertain */
var AI_RELABEL_STROKE = "#ff9f43"; /* relabel — distinct from uncertain amber */
var AI_ADDED_STROKE = "#3dcdc1";
var AI_DELETED_STROKE = "#c47a8a"; /* faint ghost for AI-deleted boxes */

function applyAiReviewStyle(poly) {
	var flagged, added, locked, i, stroke, dash, width, review;
	if (!poly || !poly.borders) return;
	review = annoAiNormalizeReview(poly.annotation && poly.annotation.aiReview);
	flagged = boxNeedsAiAttention(poly);
	added = boxIsAiAdded(poly);
	locked = !!(poly.annotation && poly.annotation.locked);
	width = (typeof boxborderwidth !== "undefined") ? boxborderwidth : 2;
	if (added) {
		stroke = AI_ADDED_STROKE;
		dash = 3;
	} else if (review === "relabel" || review === "relabel_suggested") {
		stroke = AI_RELABEL_STROKE;
		dash = 0;
	} else if (flagged) {
		stroke = AI_REVIEW_STROKE;
		dash = 2;
	} else {
		stroke = (typeof boxborder !== "undefined") ? boxborder : "#4fe2ff";
		dash = locked ? 2 : 0;
	}
	for (i = 0; i < poly.borders.length; i++) {
		if (poly.borders[i] && poly.borders[i].setAttribute) {
			poly.borders[i].setAttribute({
				strokeColor: stroke,
				strokeWidth: width,
				dash: dash
			});
		}
	}
}

function clearAiReviewOnEdit(poly) {
	var r;
	if (!poly || !poly.annotation) return;
	r = annoAiNormalizeReview(poly.annotation.aiReview);
	if (!r) return;
	/* Editing accepts the AI proposal (relabel / Gemini-added) as a normal box. */
	if (!(boxNeedsAiAttention(poly) || r === "added")) return;
	delete poly.annotation.aiReview;
	delete poly.annotation.aiOriginalLabel;
	delete poly.annotation.aiSource;
	delete poly.annotation.aiReason;
	if (poly.annotation.confidence === null) delete poly.annotation.confidence;
	applyAiReviewStyle(poly);
}

/* When true, AI Review shows triage-only results: YOLO boxes untouched,
 * readable Greek reasons, no undo chrome. Set from doc.aiPipeline.triageOnly. */
var _annoAiTriageOnly = false;

function annoAiIsTriageOnly() {
	return !!_annoAiTriageOnly;
}

function annoAiSetTriageOnly(on) {
	_annoAiTriageOnly = !!on;
}

function annoAiDetectTriageOnly(doc) {
	if (!doc || typeof doc !== "object") return false;
	if (doc.aiPipeline && doc.aiPipeline.triageOnly) return true;
	if (doc.ai_pipeline && doc.ai_pipeline.triageOnly) return true;
	return false;
}

/**
 * Human-readable Greek hint for triage-only aiReason fragments.
 * e.g. missing: A|B → «Ίσως λείπει: A|B»
 *      delete #1 (A|B) → «Πιθανώς λάθος κουτί: #1 (A|B)»
 *      relabel #2 A|B -> C|D → «Πιθανώς λάθος ετικέτα: #2 A|B → C|D»
 */
function annoAiFormatTriageReasonHint(reason) {
	var parts = annoAiSplitReasons(reason), out = [], i, p, m, kind;
	for (i = 0; i < parts.length; i++) {
		p = parts[i];
		kind = annoAiReasonKind(p);
		if (kind === "missing") {
			m = p.match(/^\s*missing\s*:\s*(.*?)\s*$/i);
			out.push("Ίσως λείπει: " + (m ? m[1] : p.replace(/^\s*missing\s*:\s*/i, "")));
			continue;
		}
		if (kind === "delete") {
			m = p.match(/^\s*delete\s*(.*)$/i);
			out.push("Πιθανώς λάθος κουτί: " + String(m && m[1] != null ? m[1] : p).trim());
			continue;
		}
		if (kind === "relabel" || kind === "relabel_invalid") {
			m = p.match(/^\s*relabel\s*(.*)$/i);
			out.push("Πιθανώς λάθος ετικέτα: " + String(m && m[1] != null ? m[1] : p).replace(/\s*->\s*/g, " → ").trim());
			continue;
		}
		if (kind === "uncertain") {
			out.push("Αβέβαιο: " + p.replace(/^\s*uncertain\b\s*/i, "").trim());
			continue;
		}
		if (kind === "added") {
			m = p.match(/^\s*added\s*(.*)$/i);
			out.push("Πιθανώς λείπει κουτί: " + String(m && m[1] != null ? m[1] : p).trim());
			continue;
		}
		out.push(p);
	}
	return out.join(" · ");
}

function annoAiClear() {
	annoAiByName = {};
	_annoAiTriageOnly = false;
}

function annoAiRemember(name, status, reason) {
	var st = annoAiNormalizeStatus(status), stem;
	if (!name || !st) return;
	annoAiByName[name] = { status: st, reason: reason ? String(reason) : "" };
	stem = (typeof imageStem === "function") ? imageStem(name) : String(name).split("/").pop();
	if (stem && stem !== name && !annoAiByName[stem]) {
		annoAiByName[stem] = { status: st, reason: reason ? String(reason) : "" };
	}
}

function annoAiOf(name) {
	var stem, key, hits, dir;
	if (!name) return null;
	if (annoAiByName[name]) return annoAiByName[name];
	stem = (typeof imageStem === "function") ? imageStem(name) : String(name).split("/").pop();
	if (stem && annoAiByName[stem]) return annoAiByName[stem];
	hits = [];
	for (key in annoAiByName) {
		if (!Object.prototype.hasOwnProperty.call(annoAiByName, key)) continue;
		if ((typeof imageStem === "function" ? imageStem(key) : String(key).split("/").pop()) === stem) {
			hits.push(annoAiByName[key]);
		}
	}
	if (hits.length === 1) return hits[0];
	if (hits.length > 1 && typeof imageDir === "function") {
		dir = imageDir(name);
		for (key in annoAiByName) {
			if (!Object.prototype.hasOwnProperty.call(annoAiByName, key)) continue;
			if (imageDir(key) === dir && imageStem(key) === stem) return annoAiByName[key];
		}
	}
	return null;
}

function annoAiIngestImages(images) {
	var name, img, st, cleaned;
	images = images || {};
	for (name in images) {
		if (!Object.prototype.hasOwnProperty.call(images, name) || !images[name]) continue;
		img = images[name];
		if (img.aiDeleted) {
			cleaned = annoAiCloneDeletedList(img.aiDeleted);
			if (cleaned.length) img.aiDeleted = cleaned;
			else delete img.aiDeleted;
		}
		st = annoAiNormalizeStatus(img.aiStatus);
		if (!st) continue;
		annoAiRemember(name, st, img.aiReason || "");
		if (img.imageName && img.imageName !== name) annoAiRemember(img.imageName, st, img.aiReason || "");
	}
}

function annoAiApplyToEntry(entry, name) {
	var meta;
	if (!entry) return entry;
	meta = annoAiOf(name) || (entry.aiStatus ? { status: annoAiNormalizeStatus(entry.aiStatus), reason: entry.aiReason || "" } : null);
	if (!meta || !meta.status) {
		delete entry.aiStatus;
		delete entry.aiReason;
		return entry;
	}
	entry.aiStatus = meta.status;
	if (meta.reason) entry.aiReason = meta.reason;
	else delete entry.aiReason;
	return entry;
}

function annoAiAttachAll(images) {
	var name;
	images = images || {};
	for (name in images) {
		if (!Object.prototype.hasOwnProperty.call(images, name) || !images[name]) continue;
		annoAiApplyToEntry(images[name], name);
	}
	return images;
}

function annoAiHasAny() {
	var k;
	for (k in annoAiByName) if (Object.prototype.hasOwnProperty.call(annoAiByName, k)) return true;
	return false;
}

function annoAiSplitReasons(reason) {
	var parts = String(reason || "").split(";"), out = [], i, p;
	for (i = 0; i < parts.length; i++) {
		p = String(parts[i] || "").trim();
		if (p) out.push(p);
	}
	return out;
}

/* Classify one aiReason fragment: relabel | relabel_invalid | uncertain | delete | missing | added | no_verdict | not_checked | error | other */
function annoAiReasonKind(part) {
	var p = String(part || "").trim().toLowerCase();
	if (!p) return "";
	if (/^relabel\b/.test(p)) {
		if (/invalid\s+label/.test(p) || /->\s*invalid\b/.test(p)) return "relabel_invalid";
		return "relabel";
	}
	if (/^uncertain\b/.test(p)) return "uncertain";
	if (/^delete\b/.test(p)) return "delete";
	if (/^added\b/.test(p)) return "added";
	if (/^missing\s*:/.test(p)) return "missing";
	if (/no\s*verdict/.test(p)) return "no_verdict";
	if (/not\s+checked/.test(p)) return "not_checked";
	if (/parse\s*error|\berror\b|unknown/.test(p)) return "error";
	return "other";
}

/* Label from a `missing: …` reason fragment. Keeps internal double spaces. */
function annoAiMissingLabel(part) {
	var s = String(part || ""), m;
	m = s.match(/^\s*missing\s*:\s*(.*?)\s*$/i);
	return m ? m[1] : "";
}

/* Longest side in canvas px (startPoint/diagPoint). */
function annoAiBoxSizePx(ann) {
	var w, h;
	if (!ann || !ann.startPoint || !ann.diagPoint) return 0;
	w = Math.abs(Number(ann.diagPoint[0]) - Number(ann.startPoint[0]));
	h = Math.abs(Number(ann.diagPoint[1]) - Number(ann.startPoint[1]));
	if (!(isFinite(w) && isFinite(h))) return 0;
	return Math.max(w, h);
}

function annoAiCloneAnn(ann) {
	var out, k;
	if (!ann || typeof ann !== "object") return null;
	try { return JSON.parse(JSON.stringify(ann)); } catch (e) {}
	out = {};
	for (k in ann) {
		if (!Object.prototype.hasOwnProperty.call(ann, k)) continue;
		if (Array.isArray(ann[k])) out[k] = ann[k].slice();
		else out[k] = ann[k];
	}
	return out;
}

/* Session-only stack for undoing the last bulk Gemini-added removal. */
var _annoAiLastBulkRemoval = null;

function annoAiClearLastBulkRemoval() {
	_annoAiLastBulkRemoval = null;
}

function annoAiHasLastBulkRemoval() {
	return !!(!_annoAiLastBulkRemoval ? 0 : _annoAiLastBulkRemoval.items && _annoAiLastBulkRemoval.items.length);
}

/* Frames the user already accepted (S / Next / Prev). Persisted as aiUserAccepted. */
function annoAiIsFrameAccepted(name) {
	var entry;
	if (!name) return false;
	entry = annoAiFrameEntry(name);
	return !!(entry && entry.aiUserAccepted);
}

function annoAiMarkFrameAccepted(name) {
	var entry;
	if (!name) return;
	entry = annoAiEnsureFrameEntry(name);
	if (!entry) return;
	entry.aiUserAccepted = true;
	allAnnotationsDirty = true;
}

var ANNO_AI_ACTION_REVIEWS = {
	uncertain: 1,
	relabel_suggested: 1,
	relabel_invalid: 1,
	delete_suggested: 1,
	no_verdict: 1,
	not_checked: 1,
	unknown: 1,
	added: 1
};

function annoAiFrameAnnotations(name) {
	var images, entry;
	if (!name) return [];
	images = (typeof allAnnotations !== "undefined" && allAnnotations && allAnnotations.images) ? allAnnotations.images : null;
	if (!images) return [];
	entry = (typeof frameImageEntry === "function") ? frameImageEntry(images, name) : images[name];
	if (!entry && images[name]) entry = images[name];
	return (entry && entry.annotations) ? entry.annotations : [];
}

/* Bucket for an AI-checked frame: "ok" | "needs" | "" (no AI).
   All needs_review frames (relabel-only, mixed, uncertain, delete, missing, …)
   share the single "needs" / Προς έλεγχο category. */
function annoAiBucket(name) {
	var meta;
	meta = annoAiOf(name);
	if (!meta || !meta.status) return "";
	if (meta.status === "auto_ok") return "ok";
	if (meta.status === "needs_review") return "needs";
	return "";
}

function annoAiCounts() {
	var seen = {}, name, meta, stem, bucket, needs = 0, ok = 0, total = 0, i, key, keys;
	keys = (typeof imIndices !== "undefined" && imIndices && imIndices.length) ? imIndices : null;
	function add(nm) {
		meta = annoAiOf(nm);
		if (!meta) return;
		stem = (typeof imageStem === "function") ? imageStem(nm) : String(nm).split("/").pop();
		if (seen[stem]) return;
		seen[stem] = 1;
		total++;
		bucket = annoAiBucket(nm);
		if (bucket === "needs") needs++;
		else if (bucket === "ok") ok++;
	}
	if (keys) {
		for (i = 0; i < keys.length; i++) add(keys[i]);
		return { needs: needs, ok: ok, total: total };
	}
	for (key in annoAiByName) {
		if (!Object.prototype.hasOwnProperty.call(annoAiByName, key)) continue;
		add(key);
	}
	return { needs: needs, ok: ok, total: total };
}

function annoAiAutoOkNames() {
	var out = [], seen = {}, i, name, meta, stem, keys;
	keys = (typeof imIndices !== "undefined" && imIndices && imIndices.length) ? imIndices.slice() : [];
	if (!keys.length) {
		for (name in annoAiByName) if (Object.prototype.hasOwnProperty.call(annoAiByName, name)) keys.push(name);
	}
	for (i = 0; i < keys.length; i++) {
		name = keys[i];
		meta = annoAiOf(name);
		if (!meta || meta.status !== "auto_ok") continue;
		stem = (typeof imageStem === "function") ? imageStem(name) : String(name).split("/").pop();
		if (seen[stem]) continue;
		seen[stem] = 1;
		out.push(name);
	}
	return out;
}

var ANNO_AI_FILTER_ALL = "all";
var ANNO_AI_FILTER_NEEDS = "needs";
var ANNO_AI_FILTER_OK = "ok";
var annoAiFilterMode = ANNO_AI_FILTER_NEEDS;

function annoAiGetFilter() {
	return annoAiFilterMode || ANNO_AI_FILTER_ALL;
}

function annoAiSetFilter(mode) {
	mode = String(mode || "").trim();
	/* Legacy "relabel" filter maps into unified Προς έλεγχο. */
	if (mode === "relabel") mode = ANNO_AI_FILTER_NEEDS;
	if (mode !== ANNO_AI_FILTER_ALL && mode !== ANNO_AI_FILTER_NEEDS &&
		mode !== ANNO_AI_FILTER_OK) {
		mode = ANNO_AI_FILTER_NEEDS;
	}
	annoAiFilterMode = mode;
}

function annoAiFilterEnabled() {
	return !!(annoAiHasAny() && annoAiGetFilter() !== ANNO_AI_FILTER_ALL);
}

function framePassesAiFilter(name) {
	var mode, bucket;
	if (!annoAiHasAny()) return true;
	mode = annoAiGetFilter();
	if (mode === ANNO_AI_FILTER_ALL) return true;
	bucket = annoAiBucket(name);
	if (mode === ANNO_AI_FILTER_NEEDS) return bucket === "needs";
	if (mode === ANNO_AI_FILTER_OK) return bucket === "ok";
	return true;
}

var ANNO_AI_HINT_LS_KEY = "annotool.aiReasonHint";

function annoAiHintVisiblePref() {
	try {
		if (typeof localStorage === "undefined") return true;
		return localStorage.getItem(ANNO_AI_HINT_LS_KEY) !== "0";
	} catch (e) {
		return true;
	}
}

function annoAiSetHintVisiblePref(on) {
	try {
		if (typeof localStorage === "undefined") return;
		localStorage.setItem(ANNO_AI_HINT_LS_KEY, on ? "1" : "0");
	} catch (e) {}
}

function annoAiPanelCollapsedPref() {
	try {
		if (typeof localStorage === "undefined") return false;
		return localStorage.getItem(AI_REVIEW_PANEL_LS_KEY) === "0";
	} catch (e) {
		return false;
	}
}

function annoAiSetPanelCollapsedPref(on) {
	try {
		if (typeof localStorage === "undefined") return;
		localStorage.setItem(AI_REVIEW_PANEL_LS_KEY, on ? "0" : "1");
	} catch (e) {}
}

function annoAiReviewPanelWidth() {
	var panel = document.getElementById("aiReviewPanel");
	if (!panel || panel.hidden) return 0;
	if (panel.classList.contains("collapsed")) return AI_REVIEW_PANEL_COLLAPSED_W;
	return panel.offsetWidth > 0 ? panel.offsetWidth : AI_REVIEW_PANEL_WIDTH;
}

function ensureAiReviewPanelEl() {
	var panel = document.getElementById("aiReviewPanel");
	var col1, body, toggle, head, actions, leftcol, selectCols;
	if (panel) {
		toggle = document.getElementById("aiReviewPanelToggle");
		if (toggle && !toggle._aiBound) {
			toggle.addEventListener("click", function (ev) {
				ev.preventDefault();
				annoAiToggleReviewPanel();
			});
			toggle._aiBound = true;
		}
		return panel;
	}
	col1 = document.getElementById("col1");
	leftcol = document.getElementById("leftcol");
	selectCols = document.getElementById("selectColumns");
	panel = document.createElement("aside");
	panel.id = "aiReviewPanel";
	panel.hidden = true;
	panel.setAttribute("aria-label", "AI Review");
	toggle = document.createElement("button");
	toggle.type = "button";
	toggle.id = "aiReviewPanelToggle";
	toggle.className = "ai-review-panel-toggle";
	toggle.textContent = "AI";
	toggle.title = "Απόκρυψη/εμφάνιση πίνακα AI";
	toggle.setAttribute("aria-expanded", "true");
	body = document.createElement("div");
	body.id = "aiReviewPanelBody";
	body.className = "ai-review-panel-body";
	head = document.createElement("div");
	head.className = "ai-review-panel-head";
	actions = document.createElement("div");
	actions.className = "ai-review-panel-actions";
	body.appendChild(head);
	body.appendChild(actions);
	panel.appendChild(toggle);
	panel.appendChild(body);
	if (col1 && selectCols && selectCols.parentNode === col1) col1.insertBefore(panel, selectCols);
	else if (leftcol && leftcol.parentNode) leftcol.parentNode.insertBefore(panel, leftcol.nextSibling);
	else if (col1) col1.appendChild(panel);
	toggle.addEventListener("click", function (ev) {
		ev.preventDefault();
		annoAiToggleReviewPanel();
		annoAiBlurPanelFocus();
	});
	toggle._aiBound = true;
	return panel;
}

function annoAiRepositionOverlays() {
	if (window.AnnoLive && typeof AnnoLive.placeComboPanel === "function") {
		try { AnnoLive.placeComboPanel(); } catch (e) {}
	}
}

function annoAiToggleReviewPanel() {
	var panel = ensureAiReviewPanelEl();
	var collapsed;
	if (!panel || panel.hidden) return;
	collapsed = !panel.classList.contains("collapsed");
	panel.classList.toggle("collapsed", collapsed);
	annoAiSetPanelCollapsedPref(collapsed);
	syncAiReviewPanelChrome();
	if (typeof refitLoadedBoard === "function") {
		try { refitLoadedBoard(); } catch (e) {}
	}
	annoAiRepositionOverlays();
}

function syncAiReviewPanelChrome() {
	var panel = ensureAiReviewPanelEl();
	var toggle = document.getElementById("aiReviewPanelToggle");
	var has = annoAiHasAny();
	var collapsed;
	if (!panel) return;
	panel.hidden = !has;
	if (!has) {
		panel.classList.remove("collapsed");
		if (toggle) {
			toggle.setAttribute("aria-expanded", "false");
			toggle.innerHTML = 'AI <span class="ai-panel-chevron" aria-hidden="true">▸</span>';
		}
		return;
	}
	collapsed = annoAiPanelCollapsedPref();
	panel.classList.toggle("collapsed", collapsed);
	if (toggle) {
		toggle.setAttribute("aria-expanded", collapsed ? "false" : "true");
		toggle.title = collapsed ? "Εμφάνιση πίνακα AI" : "Απόκρυψη πίνακα AI";
		toggle.innerHTML = collapsed
			? 'AI <span class="ai-panel-chevron" aria-hidden="true">▸</span>'
			: 'AI <span class="ai-panel-chevron" aria-hidden="true">▾</span>';
	}
}

function syncAiReasonBarWidth() {
	/* Reason hint lives in the side panel now — no longer sized to the image. */
}

function ensureAiReasonHintEls() {
	var panel = ensureAiReviewPanelEl();
	var body = document.getElementById("aiReviewPanelBody");
	var bar, hint, toggle, label, text, host;
	host = body || panel;
	bar = document.getElementById("aiReasonBar");
	if (!bar) {
		if (!host) return null;
		bar = document.createElement("div");
		bar.id = "aiReasonBar";
		bar.hidden = true;
		bar.setAttribute("aria-live", "polite");
		host.appendChild(bar);
	} else if (host && bar.parentNode !== host) {
		host.appendChild(bar);
	}
	toggle = document.getElementById("aiReasonHintToggle");
	if (!toggle) {
		toggle = document.createElement("button");
		toggle.type = "button";
		toggle.id = "aiReasonHintToggle";
		toggle.hidden = true;
		toggle.setAttribute("aria-label", "Εμφάνιση/απόκρυψη αιτίας AI");
		bar.insertBefore(toggle, bar.firstChild);
	}
	if (!toggle._aiBound) {
		toggle.addEventListener("click", function (ev) {
			ev.preventDefault();
			ev.stopPropagation();
			annoAiSetHintVisiblePref(!annoAiHintVisiblePref());
			paintFrameAiReasonHint();
		});
		toggle._aiBound = true;
	}
	hint = document.getElementById("aiReasonHint");
	if (!hint) {
		hint = document.createElement("div");
		hint.id = "aiReasonHint";
		hint.hidden = true;
		hint.setAttribute("role", "status");
		label = document.createElement("span");
		label.className = "ai-reason-label";
		label.textContent = "AI:";
		text = document.createElement("span");
		text.className = "ai-reason-text";
		hint.appendChild(label);
		hint.appendChild(text);
		bar.appendChild(hint);
	} else if (hint.parentNode !== bar) {
		bar.appendChild(hint);
	}
	if (toggle.parentNode !== bar) bar.insertBefore(toggle, hint);
	return { bar: bar, hint: hint, toggle: toggle };
}

function paintFrameAiReasonHint() {
	var els = ensureAiReasonHintEls();
	var meta, reason, display, showStrip, prefOn, bar, hint, toggle, textEl, hasAi;
	if (!els) return;
	bar = els.bar;
	hint = els.hint;
	toggle = els.toggle;
	hasAi = annoAiHasAny();
	meta = (typeof imName !== "undefined" && imName) ? annoAiOf(imName) : null;
	reason = (meta && meta.status === "needs_review" && meta.reason) ? String(meta.reason).trim() : "";
	display = reason;
	if (reason && annoAiIsTriageOnly()) {
		display = annoAiFormatTriageReasonHint(reason) || reason;
	}
	prefOn = annoAiHintVisiblePref();
	showStrip = !!(reason && prefOn);
	/* Hint lives in the side panel — hide fully when empty so it never shifts the image. */
	bar.hidden = !(hasAi && reason);
	bar.className = [
		showStrip ? "" : "ai-bar-empty",
		annoAiIsTriageOnly() ? "ai-triage-only" : ""
	].filter(Boolean).join(" ");
	if (reason) {
		toggle.hidden = false;
		toggle.className = prefOn ? "ai-hint-on" : "ai-hint-off";
		toggle.title = prefOn ? "Απόκρυψη αιτίας AI" : "Εμφάνιση αιτίας AI";
		toggle.textContent = prefOn ? "×" : "◉";
		toggle.setAttribute("aria-pressed", prefOn ? "true" : "false");
	} else {
		toggle.hidden = true;
		toggle.className = "";
		toggle.textContent = "";
		toggle.removeAttribute("title");
		toggle.removeAttribute("aria-pressed");
	}
	textEl = hint.querySelector(".ai-reason-text");
	if (showStrip) {
		hint.hidden = false;
		hint.title = reason;
		if (textEl) textEl.textContent = display;
	} else {
		hint.hidden = true;
		hint.removeAttribute("title");
		if (textEl) textEl.textContent = "";
	}
}

function paintFrameAiBadge() {
	var el = document.getElementById("frameAiStatus");
	var head, meta, reason, bucket;
	ensureAiReviewPanelEl();
	head = document.querySelector("#aiReviewPanelBody .ai-review-panel-head");
	if (!el) {
		if (!head) return;
		el = document.createElement("div");
		el.id = "frameAiStatus";
		el.hidden = true;
		head.insertBefore(el, head.firstChild);
	} else if (head && el.parentNode !== head) {
		head.insertBefore(el, head.firstChild);
	}
	meta = (typeof imName !== "undefined" && imName) ? annoAiOf(imName) : null;
	if (!meta || !meta.status) {
		el.hidden = true;
		el.textContent = "";
		el.removeAttribute("title");
		el.className = "";
		paintFrameAiReasonHint();
		return;
	}
	bucket = annoAiBucket(imName);
	el.hidden = false;
	reason = meta.reason || "";
	if (bucket === "ok") {
		el.className = "ai-ok";
		el.textContent = "AI OK";
		el.title = "AI: auto_ok";
		el.removeAttribute("data-reason");
	} else {
		el.className = "ai-review";
		el.textContent = "Έλεγχος";
		el.title = reason || "AI: needs_review";
		if (reason) el.setAttribute("data-reason", reason);
		else el.removeAttribute("data-reason");
	}
	if (typeof syncAiUndoToolbar === "function") syncAiUndoToolbar();
	paintFrameAiReasonHint();
}

function syncAiReviewFilterButtons(counts) {
	var root = document.getElementById("aiReviewFilter");
	var mode = annoAiGetFilter();
	var btns, i, btn, key, label, n;
	if (!root) return;
	btns = root.querySelectorAll(".ai-filter-btn");
	for (i = 0; i < btns.length; i++) {
		btn = btns[i];
		key = btn.getAttribute("data-ai-filter") || "";
		/* Drop legacy Relabel button from older cached markup. */
		if (key === "relabel") {
			if (btn.parentNode) btn.parentNode.removeChild(btn);
			continue;
		}
		btn.classList.toggle("active", key === mode);
		n = "";
		if (counts) {
			if (key === "all") n = String(counts.total);
			else if (key === "needs") n = String(counts.needs);
			else if (key === "ok") n = String(counts.ok);
		}
		if (key === "all") label = "Όλα";
		else if (key === "needs") label = "Προς έλεγχο";
		else if (key === "ok") label = "AI OK";
		else label = key;
		/* Full counts visible (e.g. Όλα 1591) — no parentheses that hide digits. */
		btn.textContent = n ? (label + " " + n) : label;
		btn.title = btn.textContent;
	}
}

function annoAiParseLabel(label) {
	var s = String(label || "").trim(), i;
	i = s.indexOf("|");
	if (i < 0) return { brand: s, tpoint: "" };
	return { brand: s.slice(0, i).trim(), tpoint: s.slice(i + 1).trim() };
}

function annoAiLabelOf(ann) {
	var b, t;
	if (!ann) return "";
	if (ann.label != null && String(ann.label).trim()) return String(ann.label).trim();
	b = String(ann.brand || "").trim();
	t = String(ann.tpoint || "").trim();
	if (b || t) return b + "|" + t;
	return "";
}

function annoAiNormalizeDeleted(item) {
	var out, parsed, x, y, w, h;
	if (!item || typeof item !== "object") return null;
	out = {};
	if (Array.isArray(item.startPoint) && Array.isArray(item.diagPoint) &&
		item.startPoint.length >= 2 && item.diagPoint.length >= 2) {
		out.startPoint = [Number(item.startPoint[0]), Number(item.startPoint[1])];
		out.diagPoint = [Number(item.diagPoint[0]), Number(item.diagPoint[1])];
	} else if (item.x != null && item.y != null && item.width != null && item.height != null) {
		x = Number(item.x);
		y = Number(item.y);
		w = Number(item.width);
		h = Number(item.height);
		if (!(isFinite(x) && isFinite(y) && isFinite(w) && isFinite(h))) return null;
		out.startPoint = [x, y];
		out.diagPoint = [x + w, y + h];
	} else {
		return null;
	}
	if (item.brand != null || item.tpoint != null) {
		out.brand = String(item.brand || "");
		out.tpoint = (typeof tpointText === "function") ? tpointText(item.tpoint || "") : String(item.tpoint || "");
	} else {
		parsed = annoAiParseLabel(item.label || "");
		out.brand = parsed.brand;
		out.tpoint = parsed.tpoint;
	}
	if (item.group) out.group = String(item.group);
	out.hits = (item.hits != null && item.hits !== "") ? item.hits : 1;
	if (typeof item.score === "number") out.score = item.score;
	if (typeof item.suggest_conf === "number") out.suggest_conf = item.suggest_conf;
	if (item.timestamp) out.timestamp = String(item.timestamp);
	out.aiReview = "deleted";
	if (item.aiReason) out.aiReason = String(item.aiReason);
	return out;
}

function annoAiCloneDeletedList(list) {
	var out = [], i, n;
	if (!list || !list.length) return out;
	for (i = 0; i < list.length; i++) {
		n = annoAiNormalizeDeleted(list[i]);
		if (n) out.push(n);
	}
	return out;
}

/* Scale a deleted-box list between frame coordinate spaces (e.g. 1920→board). */
function annoAiScaleDeletedList(list, sx, sy) {
	var out = [], i, n, item;
	sx = Number(sx);
	sy = Number(sy);
	if (!(isFinite(sx) && isFinite(sy)) || (sx === 1 && sy === 1)) {
		return annoAiCloneDeletedList(list);
	}
	if (!list || !list.length) return out;
	for (i = 0; i < list.length; i++) {
		item = list[i];
		n = annoAiNormalizeDeleted(item);
		if (!n) continue;
		n.startPoint = [n.startPoint[0] * sx, n.startPoint[1] * sy];
		n.diagPoint = [n.diagPoint[0] * sx, n.diagPoint[1] * sy];
		out.push(n);
	}
	return out;
}

function annoAiScalePoint(pt, sx, sy) {
	if (!pt || pt.length < 2) return null;
	return [Number(pt[0]) * sx, Number(pt[1]) * sy];
}

/* Convert between stored frame coords and current board (imWidth/imHeight) space.
   toBoard=true → stored→board; false → board→stored. */
function annoAiFrameDimScale(name, toBoard) {
	var entry, sw, sh, bw, bh;
	entry = annoAiFrameEntry(name);
	sw = entry && entry.width > 0 ? Number(entry.width) : 0;
	sh = entry && entry.height > 0 ? Number(entry.height) : 0;
	bw = (typeof imWidth === "number" && imWidth > 0) ? imWidth : 0;
	bh = (typeof imHeight === "number" && imHeight > 0) ? imHeight : 0;
	if (!(sw > 0 && sh > 0 && bw > 0 && bh > 0)) return { sx: 1, sy: 1 };
	if (Math.abs(sw - bw) < 1e-6 && Math.abs(sh - bh) < 1e-6) return { sx: 1, sy: 1 };
	if (toBoard) return { sx: bw / sw, sy: bh / sh };
	return { sx: sw / bw, sy: sh / bh };
}

function annoAiNeedleToStoredSpace(needle, name) {
	var sc, out;
	if (!needle) return needle;
	sc = annoAiFrameDimScale(name, false);
	if (sc.sx === 1 && sc.sy === 1) return needle;
	out = {
		brand: needle.brand,
		tpoint: needle.tpoint,
		aiOriginalLabel: needle.aiOriginalLabel,
		aiReview: needle.aiReview
	};
	if (needle.startPoint) out.startPoint = annoAiScalePoint(needle.startPoint, sc.sx, sc.sy);
	if (needle.diagPoint) out.diagPoint = annoAiScalePoint(needle.diagPoint, sc.sx, sc.sy);
	return out;
}

function annoAiDeletedBoardGeom(item, name) {
	var sc, sp, dp;
	if (!item) return null;
	sc = annoAiFrameDimScale(name, true);
	sp = item.startPoint;
	dp = item.diagPoint;
	if (sc.sx !== 1 || sc.sy !== 1) {
		sp = annoAiScalePoint(sp, sc.sx, sc.sy);
		dp = annoAiScalePoint(dp, sc.sx, sc.sy);
	}
	if (!sp || !dp) return null;
	return { startPoint: sp, diagPoint: dp };
}

/* Prefer the index stamped at load/store when it still points at a matching ann. */
function annoAiResolveStoreIndex(name, ann, kind) {
	var idx, anns, stored;
	if (!ann || typeof ann.aiStoreIndex !== "number") return -1;
	idx = ann.aiStoreIndex;
	anns = annoAiFrameAnnotations(name);
	if (!(idx >= 0) || idx >= anns.length) return -1;
	stored = anns[idx];
	if (!stored) return -1;
	if (kind === "relabel") {
		if (!annoAiIsRelabelAnn(stored)) return -1;
		if (annoAiLabelOf(stored) !== annoAiLabelOf(ann)) return -1;
		if (String(stored.aiOriginalLabel || "").trim() !== String(ann.aiOriginalLabel || "").trim()) return -1;
	} else if (kind === "added") {
		if (!annoAiIsAddedAnn(stored)) return -1;
		if (annoAiLabelOf(stored) !== annoAiLabelOf(ann)) return -1;
	} else {
		return -1;
	}
	return idx;
}

function annoAiFrameEntry(name) {
	var images, entry;
	if (!name) return null;
	images = (typeof allAnnotations !== "undefined" && allAnnotations && allAnnotations.images) ? allAnnotations.images : null;
	if (!images) return null;
	entry = (typeof frameImageEntry === "function") ? frameImageEntry(images, name) : images[name];
	if (!entry && images[name]) entry = images[name];
	return entry || null;
}

function annoAiEnsureFrameEntry(name) {
	var images, entry, meta;
	if (!name || typeof allAnnotations === "undefined" || !allAnnotations) return null;
	if (!allAnnotations.images) allAnnotations.images = {};
	images = allAnnotations.images;
	entry = annoAiFrameEntry(name);
	if (entry) {
		if (!images[name]) images[name] = entry;
		return images[name] || entry;
	}
	entry = {
		imageName: name,
		annotations: []
	};
	if (typeof imWidth === "number" && imWidth > 0) entry.width = imWidth;
	if (typeof imHeight === "number" && imHeight > 0) entry.height = imHeight;
	meta = annoAiOf(name);
	if (meta && meta.status) {
		entry.aiStatus = meta.status;
		if (meta.reason) entry.aiReason = meta.reason;
	}
	images[name] = entry;
	return entry;
}

function annoAiFrameDeleted(name) {
	var entry = annoAiFrameEntry(name);
	if (!entry || !entry.aiDeleted || !entry.aiDeleted.length) return [];
	return entry.aiDeleted;
}

function annoAiSetFrameDeleted(name, list) {
	var entry = annoAiEnsureFrameEntry(name);
	var cleaned = annoAiCloneDeletedList(list);
	if (!entry) return [];
	if (cleaned.length) entry.aiDeleted = cleaned;
	else delete entry.aiDeleted;
	return cleaned;
}

function annoAiIsRelabelAnn(ann) {
	var r = annoAiNormalizeReview(ann && ann.aiReview);
	return !!(r === "relabel" && ann && ann.aiOriginalLabel);
}

function annoAiRelabelPairKey(fromLabel, toLabel) {
	return String(fromLabel || "") + "\0" + String(toLabel || "");
}

function annoAiFrameHasUndoable(name) {
	var anns, i, deleted;
	anns = annoAiFrameAnnotations(name);
	for (i = 0; i < anns.length; i++) {
		if (annoAiIsRelabelAnn(anns[i]) || annoAiIsAddedAnn(anns[i])) return true;
	}
	deleted = annoAiFrameDeleted(name);
	return !!(deleted && deleted.length);
}

function annoAiChangeCount() {
	var seen = {}, name, stem, i, j, anns, deleted, n = 0, keys, key, accepted;
	keys = (typeof imIndices !== "undefined" && imIndices && imIndices.length) ? imIndices : null;
	function add(nm) {
		stem = (typeof imageStem === "function") ? imageStem(nm) : String(nm).split("/").pop();
		if (seen[stem]) return;
		seen[stem] = 1;
		accepted = annoAiIsFrameAccepted(nm);
		anns = annoAiFrameAnnotations(nm);
		for (j = 0; j < anns.length; j++) {
			if (annoAiIsRelabelAnn(anns[j])) n++;
			else if (annoAiIsAddedAnn(anns[j]) && !accepted) n++;
		}
		deleted = annoAiFrameDeleted(nm);
		n += deleted.length;
	}
	if (keys) {
		for (i = 0; i < keys.length; i++) add(keys[i]);
		return n;
	}
	if (typeof allAnnotations !== "undefined" && allAnnotations && allAnnotations.images) {
		for (key in allAnnotations.images) {
			if (!Object.prototype.hasOwnProperty.call(allAnnotations.images, key)) continue;
			add(key);
		}
	}
	return n;
}

function annoAiCollectChanges(opts) {
	var seen = {}, name, stem, i, j, anns, deleted, ann, from, to, key, label, keys, size, accepted;
	var relabelMap = {}, deleteMap = {}, addedMap = {}, relabels = [], deletes = [], addeds = [], total = 0;
	var addedPending = 0, acceptedSkipped = 0, includeAccepted;
	opts = opts || {};
	includeAccepted = !!opts.includeAccepted;
	keys = (typeof imIndices !== "undefined" && imIndices && imIndices.length) ? imIndices.slice() : [];
	if (!keys.length && typeof allAnnotations !== "undefined" && allAnnotations && allAnnotations.images) {
		for (name in allAnnotations.images) {
			if (Object.prototype.hasOwnProperty.call(allAnnotations.images, name)) keys.push(name);
		}
	}
	function addRelabel(nm, fr, t) {
		key = annoAiRelabelPairKey(fr, t);
		if (!relabelMap[key]) relabelMap[key] = { from: fr, to: t, count: 0, frames: {} };
		relabelMap[key].count++;
		relabelMap[key].frames[nm] = 1;
		total++;
	}
	function addDelete(nm, lb) {
		if (!deleteMap[lb]) deleteMap[lb] = { label: lb, count: 0, frames: {} };
		deleteMap[lb].count++;
		deleteMap[lb].frames[nm] = 1;
		total++;
	}
	function pushSample(bucket, nm, box, sz) {
		var samples = bucket.samples, k, best;
		/* Keep up to 12 samples spread by size for lazy thumbnails. */
		samples.push({ name: nm, ann: box, size: sz });
		if (samples.length <= 12) return;
		samples.sort(function (a, b) { return a.size - b.size; });
		best = [];
		for (k = 0; k < 12; k++) {
			best.push(samples[Math.round(k * (samples.length - 1) / 11)]);
		}
		bucket.samples = best;
	}
	function addAdded(nm, lb, box) {
		size = annoAiBoxSizePx(box);
		if (!addedMap[lb]) {
			addedMap[lb] = {
				label: lb, count: 0, frames: {},
				minSize: Infinity, maxSize: 0, samples: []
			};
		}
		addedMap[lb].count++;
		addedMap[lb].frames[nm] = 1;
		if (size > 0) {
			if (size < addedMap[lb].minSize) addedMap[lb].minSize = size;
			if (size > addedMap[lb].maxSize) addedMap[lb].maxSize = size;
		}
		pushSample(addedMap[lb], nm, box, size);
		total++;
		addedPending++;
	}
	for (i = 0; i < keys.length; i++) {
		name = keys[i];
		stem = (typeof imageStem === "function") ? imageStem(name) : String(name).split("/").pop();
		if (seen[stem]) continue;
		seen[stem] = 1;
		accepted = annoAiIsFrameAccepted(name);
		anns = annoAiFrameAnnotations(name);
		for (j = 0; j < anns.length; j++) {
			ann = anns[j];
			if (annoAiIsRelabelAnn(ann)) {
				from = String(ann.aiOriginalLabel || "").trim();
				to = annoAiLabelOf(ann);
				if (!from || !to) continue;
				addRelabel(name, from, to);
			} else if (annoAiIsAddedAnn(ann)) {
				if (accepted && !includeAccepted) {
					acceptedSkipped++;
					continue;
				}
				label = annoAiLabelOf(ann) || "(χωρίς ετικέτα)";
				addAdded(name, label, ann);
			}
		}
		deleted = annoAiFrameDeleted(name);
		for (j = 0; j < deleted.length; j++) {
			label = annoAiLabelOf(deleted[j]) || "(χωρίς ετικέτα)";
			addDelete(name, label);
		}
	}
	for (key in relabelMap) {
		if (!Object.prototype.hasOwnProperty.call(relabelMap, key)) continue;
		relabels.push(relabelMap[key]);
	}
	for (key in deleteMap) {
		if (!Object.prototype.hasOwnProperty.call(deleteMap, key)) continue;
		deletes.push(deleteMap[key]);
	}
	for (key in addedMap) {
		if (!Object.prototype.hasOwnProperty.call(addedMap, key)) continue;
		if (!(addedMap[key].minSize < Infinity)) {
			addedMap[key].minSize = 0;
			addedMap[key].maxSize = 0;
		} else {
			addedMap[key].minSize = Math.round(addedMap[key].minSize);
			addedMap[key].maxSize = Math.round(addedMap[key].maxSize);
		}
		addedMap[key].samples.sort(function (a, b) { return a.size - b.size; });
		addeds.push(addedMap[key]);
	}
	relabels.sort(function (a, b) {
		if (b.count !== a.count) return b.count - a.count;
		return String(a.from).localeCompare(String(b.from));
	});
	deletes.sort(function (a, b) {
		if (b.count !== a.count) return b.count - a.count;
		return String(a.label).localeCompare(String(b.label));
	});
	addeds.sort(function (a, b) {
		if (b.count !== a.count) return b.count - a.count;
		return String(a.label).localeCompare(String(b.label));
	});
	return {
		relabels: relabels,
		deletes: deletes,
		addeds: addeds,
		total: total,
		addedPending: addedPending,
		acceptedSkipped: acceptedSkipped
	};
}

function annoAiUndoOneRelabel(ann) {
	var parsed;
	if (!annoAiIsRelabelAnn(ann)) return false;
	parsed = annoAiParseLabel(ann.aiOriginalLabel);
	if (!parsed.brand && !parsed.tpoint) return false;
	ann.brand = parsed.brand;
	ann.tpoint = parsed.tpoint;
	delete ann.aiOriginalLabel;
	ann.aiReview = "ok";
	return true;
}

function annoAiPointClose(a, b, tol) {
	var i;
	tol = (tol == null) ? 0.75 : tol;
	if (!a || !b || a.length < 2 || b.length < 2) return false;
	for (i = 0; i < 2; i++) {
		if (Math.abs(Number(a[i]) - Number(b[i])) > tol) return false;
	}
	return true;
}

function annoAiSameGeom(a, b) {
	if (!a || !b) return false;
	return annoAiPointClose(a.startPoint, b.startPoint) && annoAiPointClose(a.diagPoint, b.diagPoint);
}

function annoAiGeomCenter(ann) {
	var s, d;
	if (!ann || !ann.startPoint || !ann.diagPoint) return null;
	s = ann.startPoint;
	d = ann.diagPoint;
	return [
		(Number(s[0]) + Number(d[0])) / 2,
		(Number(s[1]) + Number(d[1])) / 2
	];
}

function annoAiClosestIndexByCenter(indices, anns, needle) {
	var i, idx, ann, c, nc, best, bestDist, dist, dx, dy;
	nc = annoAiGeomCenter(needle);
	if (!nc || !indices || !indices.length) return indices && indices.length ? indices[0] : -1;
	best = -1;
	bestDist = Infinity;
	for (i = 0; i < indices.length; i++) {
		idx = indices[i];
		ann = anns[idx];
		c = annoAiGeomCenter(ann);
		if (!c) continue;
		dx = c[0] - nc[0];
		dy = c[1] - nc[1];
		dist = dx * dx + dy * dy;
		if (dist < bestDist) {
			bestDist = dist;
			best = idx;
		}
	}
	return best >= 0 ? best : indices[0];
}

function annoAiFindRelabelIndex(name, needle) {
	var anns, i, ann, from, to, nFrom, nTo, exact, labelOnly;
	if (!needle) return -1;
	anns = annoAiFrameAnnotations(name);
	nFrom = String(needle.aiOriginalLabel || "").trim();
	nTo = annoAiLabelOf(needle);
	exact = [];
	labelOnly = [];
	for (i = 0; i < anns.length; i++) {
		ann = anns[i];
		if (!annoAiIsRelabelAnn(ann)) continue;
		from = String(ann.aiOriginalLabel || "").trim();
		to = annoAiLabelOf(ann);
		if (nFrom && from !== nFrom) continue;
		if (nTo && to !== nTo) continue;
		if (needle.startPoint && needle.diagPoint && ann.startPoint && ann.diagPoint) {
			if (annoAiSameGeom(ann, needle)) exact.push(i);
			else labelOnly.push(i);
		} else {
			labelOnly.push(i);
		}
	}
	/* Prefer exact geometry; never return the first same-label neighbor blindly. */
	if (exact.length === 1) return exact[0];
	if (exact.length > 1) return annoAiClosestIndexByCenter(exact, anns, needle);
	if (labelOnly.length === 1) return labelOnly[0];
	if (labelOnly.length > 1) {
		if (needle.startPoint && needle.diagPoint) {
			return annoAiClosestIndexByCenter(labelOnly, anns, needle);
		}
		/* Ambiguous without geometry — refuse rather than undo the wrong box. */
		return -1;
	}
	return -1;
}

function annoAiFindDeletedIndex(name, needle) {
	var deleted, i, item, exact, labelOnly, nLabel, label;
	if (!needle) return -1;
	deleted = annoAiFrameDeleted(name);
	nLabel = annoAiLabelOf(needle);
	exact = [];
	labelOnly = [];
	for (i = 0; i < deleted.length; i++) {
		item = deleted[i];
		label = annoAiLabelOf(item);
		if (nLabel && label !== nLabel) continue;
		if (needle.startPoint && needle.diagPoint && item.startPoint && item.diagPoint) {
			if (annoAiSameGeom(item, needle)) exact.push(i);
			else labelOnly.push(i);
		} else {
			labelOnly.push(i);
		}
	}
	if (exact.length === 1) return exact[0];
	if (exact.length > 1) return annoAiClosestIndexByCenter(exact, deleted, needle);
	if (labelOnly.length === 1) return labelOnly[0];
	if (labelOnly.length > 1) {
		if (needle.startPoint && needle.diagPoint) {
			return annoAiClosestIndexByCenter(labelOnly, deleted, needle);
		}
		return -1;
	}
	return -1;
}

function annoAiFindAddedIndex(name, needle) {
	var anns, i, ann, exact, labelOnly, nLabel, label;
	if (!needle) return -1;
	anns = annoAiFrameAnnotations(name);
	nLabel = annoAiLabelOf(needle);
	exact = [];
	labelOnly = [];
	for (i = 0; i < anns.length; i++) {
		ann = anns[i];
		if (!annoAiIsAddedAnn(ann)) continue;
		label = annoAiLabelOf(ann);
		if (nLabel && label !== nLabel) continue;
		if (needle.startPoint && needle.diagPoint && ann.startPoint && ann.diagPoint) {
			if (annoAiSameGeom(ann, needle)) exact.push(i);
			else labelOnly.push(i);
		} else {
			labelOnly.push(i);
		}
	}
	if (exact.length === 1) return exact[0];
	if (exact.length > 1) return annoAiClosestIndexByCenter(exact, anns, needle);
	if (labelOnly.length === 1) return labelOnly[0];
	if (labelOnly.length > 1) {
		if (needle.startPoint && needle.diagPoint) {
			return annoAiClosestIndexByCenter(labelOnly, anns, needle);
		}
		return -1;
	}
	return -1;
}

function annoAiUndoOneBoxRelabel(name, index) {
	var entry, ann;
	if (!name) name = (typeof imName !== "undefined") ? imName : "";
	entry = annoAiFrameEntry(name);
	if (!entry || !entry.annotations) return 0;
	index = Number(index);
	if (!(index >= 0) || index >= entry.annotations.length) return 0;
	ann = entry.annotations[index];
	if (!annoAiUndoOneRelabel(ann)) return 0;
	annoAiAfterUndo([name]);
	return 1;
}

function annoAiRemoveOneAdded(name, index) {
	var entry, ann, keep, i, label, removedLabels;
	if (!name) name = (typeof imName !== "undefined") ? imName : "";
	entry = annoAiFrameEntry(name);
	if (!entry || !entry.annotations) return 0;
	index = Number(index);
	if (!(index >= 0) || index >= entry.annotations.length) return 0;
	ann = entry.annotations[index];
	if (!annoAiIsAddedAnn(ann)) return 0;
	label = annoAiLabelOf(ann) || "(χωρίς ετικέτα)";
	removedLabels = {};
	removedLabels[label] = 1;
	keep = [];
	for (i = 0; i < entry.annotations.length; i++) {
		if (i !== index) keep.push(entry.annotations[i]);
	}
	entry.annotations = keep;
	annoAiAfterUndo([name], { removedAddedByFrame: (function () { var o = {}; o[name] = removedLabels; return o; })() });
	return 1;
}

function annoAiUndoBoardAdded(polyOrAnn) {
	var ann, name, idx, geom;
	ann = (polyOrAnn && polyOrAnn.annotation) ? polyOrAnn.annotation : polyOrAnn;
	if (!annoAiIsAddedAnn(ann)) return 0;
	name = (typeof imName !== "undefined") ? imName : "";
	if (!name) return 0;
	idx = annoAiResolveStoreIndex(name, ann, "added");
	if (idx < 0) {
		geom = {
			brand: ann.brand,
			tpoint: ann.tpoint
		};
		if (polyOrAnn && typeof getPolyStartDiag === "function" && polyOrAnn.getParents) {
			try {
				var sd = getPolyStartDiag(polyOrAnn);
				if (sd && sd.start && sd.diag) {
					geom.startPoint = sd.start.slice();
					geom.diagPoint = sd.diag.slice();
				}
			} catch (e) {}
		}
		if (!geom.startPoint && ann.startPoint) geom.startPoint = ann.startPoint;
		if (!geom.diagPoint && ann.diagPoint) geom.diagPoint = ann.diagPoint;
		idx = annoAiFindAddedIndex(name, annoAiNeedleToStoredSpace(geom, name));
	}
	if (idx < 0) return 0;
	return annoAiRemoveOneAdded(name, idx);
}

function annoAiRestoreOneDeleted(name, index) {
	var entry, deleted, item, ann, keep, i;
	if (!name) name = (typeof imName !== "undefined") ? imName : "";
	entry = annoAiEnsureFrameEntry(name);
	if (!entry) return 0;
	deleted = annoAiCloneDeletedList(entry.aiDeleted);
	index = Number(index);
	if (!(index >= 0) || index >= deleted.length) return 0;
	item = deleted[index];
	ann = annoAiDeletedToAnnotation(item);
	if (!ann) return 0;
	if (!entry.annotations) entry.annotations = [];
	entry.annotations.push(ann);
	keep = [];
	for (i = 0; i < deleted.length; i++) {
		if (i !== index) keep.push(deleted[i]);
	}
	if (keep.length) entry.aiDeleted = keep;
	else delete entry.aiDeleted;
	annoAiAfterUndo([name]);
	return 1;
}

function annoAiUndoBoardRelabel(polyOrAnn) {
	var ann, name, idx, geom;
	ann = (polyOrAnn && polyOrAnn.annotation) ? polyOrAnn.annotation : polyOrAnn;
	if (!annoAiIsRelabelAnn(ann)) return 0;
	name = (typeof imName !== "undefined") ? imName : "";
	if (!name) return 0;
	idx = annoAiResolveStoreIndex(name, ann, "relabel");
	if (idx < 0) {
		geom = {
			aiOriginalLabel: ann.aiOriginalLabel,
			brand: ann.brand,
			tpoint: ann.tpoint
		};
		if (polyOrAnn && typeof getPolyStartDiag === "function" && polyOrAnn.getParents) {
			try {
				var sd = getPolyStartDiag(polyOrAnn);
				if (sd && sd.start && sd.diag) {
					geom.startPoint = sd.start.slice();
					geom.diagPoint = sd.diag.slice();
				}
			} catch (e) {}
		}
		if (!geom.startPoint && ann.startPoint) geom.startPoint = ann.startPoint;
		if (!geom.diagPoint && ann.diagPoint) geom.diagPoint = ann.diagPoint;
		idx = annoAiFindRelabelIndex(name, annoAiNeedleToStoredSpace(geom, name));
	}
	if (idx < 0) return 0;
	return annoAiUndoOneBoxRelabel(name, idx);
}

function annoAiDeletedToAnnotation(item) {
	var n = annoAiNormalizeDeleted(item), out;
	if (!n) return null;
	out = {
		startPoint: n.startPoint.slice(),
		diagPoint: n.diagPoint.slice(),
		brand: n.brand || "",
		tpoint: n.tpoint || "",
		hits: n.hits != null ? n.hits : 1,
		aiReview: "ok"
	};
	if (n.group) out.group = n.group;
	if (typeof n.score === "number") out.score = n.score;
	if (typeof n.suggest_conf === "number") out.suggest_conf = n.suggest_conf;
	if (n.timestamp) out.timestamp = n.timestamp;
	return out;
}

function annoAiRebuildFrameMeta(name, opts) {
	var entry, meta, parts, kept, i, kind, anns, deleted, ann, from, to, label, relabelN, deleteN, reason, status, stem;
	var removedAddedLabels, remainingAdded, missLabel, addedN;
	entry = annoAiEnsureFrameEntry(name);
	if (!entry) return null;
	opts = opts || {};
	/* Triage-only: reasons are advisory text over untouched YOLO boxes — never
	   rebuild/drop them or flip needs_review → auto_ok. */
	if (annoAiIsTriageOnly()) {
		meta = annoAiOf(name) || (entry.aiStatus ? { status: annoAiNormalizeStatus(entry.aiStatus), reason: entry.aiReason || "" } : null);
		status = meta && meta.status ? meta.status : (entry.aiStatus || "");
		reason = meta && meta.reason != null ? String(meta.reason) : (entry.aiReason || "");
		if (status) {
			entry.aiStatus = status;
			if (reason) entry.aiReason = reason;
			else delete entry.aiReason;
			annoAiRemember(name, status, reason);
		}
		return { status: status, reason: reason };
	}
	removedAddedLabels = opts.removedAddedLabels || null;
	meta = annoAiOf(name) || (entry.aiStatus ? { status: annoAiNormalizeStatus(entry.aiStatus), reason: entry.aiReason || "" } : null);
	parts = annoAiSplitReasons(meta && meta.reason);
	anns = entry.annotations || [];
	remainingAdded = {};
	for (i = 0; i < anns.length; i++) {
		if (!annoAiIsAddedAnn(anns[i])) continue;
		label = annoAiLabelOf(anns[i]) || "(χωρίς ετικέτα)";
		remainingAdded[label] = 1;
	}
	kept = [];
	for (i = 0; i < parts.length; i++) {
		kind = annoAiReasonKind(parts[i]);
		if (kind === "relabel" || kind === "delete" || kind === "added") continue;
		if (kind === "missing") {
			missLabel = annoAiMissingLabel(parts[i]);
			/* Drop missing: <label> only when that label's added boxes were removed and none remain.
			   Keep missing: reasons that never had a box. */
			if (missLabel && removedAddedLabels && removedAddedLabels[missLabel] && !remainingAdded[missLabel]) {
				continue;
			}
		}
		kept.push(parts[i]);
	}
	deleted = entry.aiDeleted || [];
	relabelN = 0;
	deleteN = 0;
	addedN = 0;
	for (i = 0; i < anns.length; i++) {
		ann = anns[i];
		if (!annoAiIsRelabelAnn(ann)) continue;
		relabelN++;
		from = String(ann.aiOriginalLabel || "").trim();
		to = annoAiLabelOf(ann);
		kept.push("relabel #" + relabelN + " " + from + " -> " + to);
	}
	for (i = 0; i < deleted.length; i++) {
		deleteN++;
		label = annoAiLabelOf(deleted[i]) || "?";
		kept.push("delete #" + deleteN + " (" + label + ")");
	}
	for (i = 0; i < anns.length; i++) {
		ann = anns[i];
		if (!annoAiIsAddedAnn(ann)) continue;
		addedN++;
		label = annoAiLabelOf(ann) || "?";
		kept.push("added #" + addedN + " (" + label + ")" + (ann.aiReason ? (" @ " + ann.aiReason) : ""));
	}
	for (i = 0; i < anns.length; i++) {
		kind = annoAiNormalizeReview(anns[i] && anns[i].aiReview);
		if (!kind || kind === "ok" || kind === "relabel" || kind === "added") continue;
		if (ANNO_AI_ACTION_REVIEWS[kind] || kind === "uncertain") {
			/* keep needs_review even when reason text was empty */
			if (!kept.length) kept.push(kind);
		}
	}
	reason = kept.join("; ");
	if (kept.length) status = "needs_review";
	else if (meta && meta.status) status = "auto_ok";
	else status = "";
	if (status) {
		entry.aiStatus = status;
		if (reason) entry.aiReason = reason;
		else delete entry.aiReason;
		annoAiRemember(name, status, reason);
	} else {
		delete entry.aiStatus;
		delete entry.aiReason;
		if (annoAiByName[name]) delete annoAiByName[name];
		if (typeof imageStem === "function") {
			stem = imageStem(name);
			if (stem && stem !== name && annoAiByName[stem]) delete annoAiByName[stem];
		}
	}
	return { status: status, reason: reason };
}

function annoAiReloadCurrentFrameIf(name) {
	if (typeof imName === "undefined" || !imName || imName !== name) return;
	if (!(typeof brd !== "undefined" && brd && brd.renderer)) return;
	/* Full board clear needs JSXGraph suspendUpdate; harness mocks skip it. */
	if (typeof removeAllObj === "function" && typeof brd.suspendUpdate === "function") {
		removeAllObj();
	}
	if (typeof loadAnnotationImg === "function") loadAnnotationImg();
	if (typeof brd.update === "function") brd.update();
}

function annoAiAfterUndo(names, opts) {
	var i, seen = {}, nm, byFrame;
	allAnnotationsDirty = true;
	if (typeof invalidateFrameImageIndex === "function") invalidateFrameImageIndex();
	names = names || [];
	opts = opts || {};
	byFrame = opts.removedAddedByFrame || null;
	for (i = 0; i < names.length; i++) {
		nm = names[i];
		if (!nm || seen[nm]) continue;
		seen[nm] = 1;
		annoAiRebuildFrameMeta(nm, byFrame && byFrame[nm] ? { removedAddedLabels: byFrame[nm] } : null);
		annoAiReloadCurrentFrameIf(nm);
	}
	syncAiReviewUi();
	if (window.AnnoLive && AnnoLive.refresh) AnnoLive.refresh();
}

function annoAiUndoRelabelsOnFrame(name, fromLabel, toLabel) {
	var entry, anns, i, ann, from, to, n = 0, filter;
	entry = annoAiFrameEntry(name);
	if (!entry || !entry.annotations) return 0;
	anns = entry.annotations;
	filter = (fromLabel != null && toLabel != null);
	for (i = 0; i < anns.length; i++) {
		ann = anns[i];
		if (!annoAiIsRelabelAnn(ann)) continue;
		from = String(ann.aiOriginalLabel || "").trim();
		to = annoAiLabelOf(ann);
		if (filter && (from !== fromLabel || to !== toLabel)) continue;
		if (annoAiUndoOneRelabel(ann)) n++;
	}
	return n;
}

function annoAiRestoreDeletedOnFrame(name, labelFilter) {
	var entry, deleted, keep, i, item, label, restored, ann, n = 0;
	entry = annoAiEnsureFrameEntry(name);
	if (!entry) return 0;
	deleted = annoAiCloneDeletedList(entry.aiDeleted);
	if (!deleted.length) return 0;
	keep = [];
	if (!entry.annotations) entry.annotations = [];
	for (i = 0; i < deleted.length; i++) {
		item = deleted[i];
		label = annoAiLabelOf(item) || "(χωρίς ετικέτα)";
		if (labelFilter != null && label !== labelFilter) {
			keep.push(item);
			continue;
		}
		ann = annoAiDeletedToAnnotation(item);
		if (!ann) {
			keep.push(item);
			continue;
		}
		entry.annotations.push(ann);
		n++;
	}
	if (keep.length) entry.aiDeleted = keep;
	else delete entry.aiDeleted;
	return n;
}

function annoAiLabelAllowed(label, labelFilter, labelAllowList) {
	if (labelAllowList) {
		if (!labelAllowList.length) return false;
		if (labelAllowList.indexOf(label) < 0) return false;
	}
	if (labelFilter != null && labelFilter !== "" && label !== labelFilter) return false;
	return true;
}

function annoAiRemoveAddedOnFrame(name, labelFilter, opts) {
	var entry, anns, keep, i, ann, label, n = 0, size, maxSize, outLabels, outAnns, skipAccepted, labelAllowList;
	entry = annoAiFrameEntry(name);
	if (!entry || !entry.annotations) return 0;
	opts = opts || {};
	maxSize = (opts.maxSize != null && opts.maxSize !== "") ? Number(opts.maxSize) : null;
	if (!(maxSize > 0)) maxSize = null;
	outLabels = opts.outRemovedLabels || null;
	outAnns = opts.outRemovedAnns || null;
	labelAllowList = opts.labelAllowList || null;
	skipAccepted = !!opts.skipAccepted;
	if (skipAccepted && annoAiIsFrameAccepted(name)) return 0;
	anns = entry.annotations;
	keep = [];
	for (i = 0; i < anns.length; i++) {
		ann = anns[i];
		if (!annoAiIsAddedAnn(ann)) {
			keep.push(ann);
			continue;
		}
		label = annoAiLabelOf(ann) || "(χωρίς ετικέτα)";
		if (!annoAiLabelAllowed(label, labelFilter, labelAllowList)) {
			keep.push(ann);
			continue;
		}
		if (maxSize != null) {
			size = annoAiBoxSizePx(ann);
			if (!(size > 0) || size >= maxSize) {
				keep.push(ann);
				continue;
			}
		}
		n++;
		if (outLabels) outLabels[label] = 1;
		if (outAnns) outAnns.push({ name: name, ann: annoAiCloneAnn(ann) });
	}
	if (n) entry.annotations = keep;
	return n;
}

function annoAiUndoFrame(name) {
	var n, cAdd, frameLabels = {}, byFrame;
	if (!name) name = (typeof imName !== "undefined") ? imName : "";
	if (!name) return 0;
	n = annoAiUndoRelabelsOnFrame(name) + annoAiRestoreDeletedOnFrame(name);
	cAdd = annoAiRemoveAddedOnFrame(name, null, { outRemovedLabels: frameLabels });
	n += cAdd;
	if (n) {
		byFrame = {};
		if (cAdd) byFrame[name] = frameLabels;
		annoAiAfterUndo([name], { removedAddedByFrame: byFrame });
	}
	return n;
}

function annoAiUndoAddedLabel(label, opts) {
	var seen = {}, keys, i, name, stem, n = 0, touched = [], c;
	var removedAnns = [], byFrame = {}, frameLabels, maxSize, includeAccepted;
	label = String(label || "").trim();
	if (!label) return 0;
	opts = opts || {};
	includeAccepted = !!opts.includeAccepted;
	maxSize = (opts.maxSize != null && opts.maxSize !== "") ? Number(opts.maxSize) : null;
	if (!(maxSize > 0)) maxSize = null;
	keys = (typeof imIndices !== "undefined" && imIndices && imIndices.length) ? imIndices.slice() : [];
	if (!keys.length && typeof allAnnotations !== "undefined" && allAnnotations && allAnnotations.images) {
		for (name in allAnnotations.images) {
			if (Object.prototype.hasOwnProperty.call(allAnnotations.images, name)) keys.push(name);
		}
	}
	for (i = 0; i < keys.length; i++) {
		name = keys[i];
		stem = (typeof imageStem === "function") ? imageStem(name) : String(name).split("/").pop();
		if (seen[stem]) continue;
		seen[stem] = 1;
		frameLabels = {};
		c = annoAiRemoveAddedOnFrame(name, label, {
			maxSize: maxSize,
			skipAccepted: !includeAccepted,
			outRemovedLabels: frameLabels,
			outRemovedAnns: removedAnns
		});
		if (c) {
			n += c;
			touched.push(name);
			byFrame[name] = frameLabels;
		}
	}
	if (n) {
		_annoAiLastBulkRemoval = {
			items: removedAnns, byFrame: byFrame, kind: "added",
			label: label, maxSize: maxSize, includeAccepted: includeAccepted
		};
		annoAiAfterUndo(touched, { removedAddedByFrame: byFrame });
	}
	return n;
}

/* Count added boxes matching optional label / allow-list + size filter. */
function annoAiCountAddedPending(labelFilter, maxSize, opts) {
	var seen = {}, keys, i, j, name, stem, anns, ann, label, n = 0, size;
	var includeAccepted, labelAllowList;
	opts = opts || {};
	includeAccepted = !!opts.includeAccepted;
	labelAllowList = opts.labelAllowList || null;
	maxSize = (maxSize != null && maxSize !== "") ? Number(maxSize) : null;
	if (!(maxSize > 0)) maxSize = null;
	keys = (typeof imIndices !== "undefined" && imIndices && imIndices.length) ? imIndices.slice() : [];
	if (!keys.length && typeof allAnnotations !== "undefined" && allAnnotations && allAnnotations.images) {
		for (name in allAnnotations.images) {
			if (Object.prototype.hasOwnProperty.call(allAnnotations.images, name)) keys.push(name);
		}
	}
	for (i = 0; i < keys.length; i++) {
		name = keys[i];
		stem = (typeof imageStem === "function") ? imageStem(name) : String(name).split("/").pop();
		if (seen[stem]) continue;
		seen[stem] = 1;
		if (!includeAccepted && annoAiIsFrameAccepted(name)) continue;
		anns = annoAiFrameAnnotations(name);
		for (j = 0; j < anns.length; j++) {
			ann = anns[j];
			if (!annoAiIsAddedAnn(ann)) continue;
			label = annoAiLabelOf(ann) || "(χωρίς ετικέτα)";
			if (!annoAiLabelAllowed(label, labelFilter, labelAllowList)) continue;
			if (maxSize != null) {
				size = annoAiBoxSizePx(ann);
				if (!(size > 0) || size >= maxSize) continue;
			}
			n++;
		}
	}
	return n;
}

function annoAiUndoLastBulkRemoval() {
	var snap, i, item, entry, byFrame, touched = [], seen = {}, nm;
	snap = _annoAiLastBulkRemoval;
	if (!snap || !snap.items || !snap.items.length) return 0;
	for (i = 0; i < snap.items.length; i++) {
		item = snap.items[i];
		if (!item || !item.name || !item.ann) continue;
		entry = annoAiEnsureFrameEntry(item.name);
		if (!entry) continue;
		if (!entry.annotations) entry.annotations = [];
		entry.annotations.push(annoAiCloneAnn(item.ann));
		if (!seen[item.name]) {
			seen[item.name] = 1;
			touched.push(item.name);
		}
	}
	_annoAiLastBulkRemoval = null;
	/* Rebuild without dropping missing: — restoring boxes may re-add them via regenerated added reasons. */
	byFrame = {};
	for (i = 0; i < touched.length; i++) {
		nm = touched[i];
		annoAiRebuildFrameMeta(nm, null);
		annoAiReloadCurrentFrameIf(nm);
	}
	allAnnotationsDirty = true;
	if (typeof invalidateFrameImageIndex === "function") invalidateFrameImageIndex();
	syncAiReviewUi();
	if (window.AnnoLive && AnnoLive.refresh) AnnoLive.refresh();
	return snap.items.length;
}

function annoAiUndoRelabelPair(fromLabel, toLabel) {
	var seen = {}, keys, i, name, stem, n = 0, touched = [], c;
	fromLabel = String(fromLabel || "").trim();
	toLabel = String(toLabel || "").trim();
	if (!fromLabel || !toLabel) return 0;
	keys = (typeof imIndices !== "undefined" && imIndices && imIndices.length) ? imIndices.slice() : [];
	if (!keys.length && typeof allAnnotations !== "undefined" && allAnnotations && allAnnotations.images) {
		for (name in allAnnotations.images) {
			if (Object.prototype.hasOwnProperty.call(allAnnotations.images, name)) keys.push(name);
		}
	}
	for (i = 0; i < keys.length; i++) {
		name = keys[i];
		stem = (typeof imageStem === "function") ? imageStem(name) : String(name).split("/").pop();
		if (seen[stem]) continue;
		seen[stem] = 1;
		c = annoAiUndoRelabelsOnFrame(name, fromLabel, toLabel);
		if (c) {
			n += c;
			touched.push(name);
		}
	}
	if (n) annoAiAfterUndo(touched);
	return n;
}

function annoAiUndoDeletedLabel(label) {
	var seen = {}, keys, i, name, stem, n = 0, touched = [], c;
	label = String(label || "").trim();
	if (!label) return 0;
	keys = (typeof imIndices !== "undefined" && imIndices && imIndices.length) ? imIndices.slice() : [];
	if (!keys.length && typeof allAnnotations !== "undefined" && allAnnotations && allAnnotations.images) {
		for (name in allAnnotations.images) {
			if (Object.prototype.hasOwnProperty.call(allAnnotations.images, name)) keys.push(name);
		}
	}
	for (i = 0; i < keys.length; i++) {
		name = keys[i];
		stem = (typeof imageStem === "function") ? imageStem(name) : String(name).split("/").pop();
		if (seen[stem]) continue;
		seen[stem] = 1;
		c = annoAiRestoreDeletedOnFrame(name, label);
		if (c) {
			n += c;
			touched.push(name);
		}
	}
	if (n) annoAiAfterUndo(touched);
	return n;
}

function annoAiUndoAllChanges(opts) {
	var seen = {}, keys, i, name, stem, n = 0, touched = [], c, cAdd;
	var removedAnns = [], byFrame = {}, frameLabels, maxSize, includeAccepted;
	opts = opts || {};
	includeAccepted = !!opts.includeAccepted;
	maxSize = (opts.maxSize != null && opts.maxSize !== "") ? Number(opts.maxSize) : null;
	if (!(maxSize > 0)) maxSize = null;
	keys = (typeof imIndices !== "undefined" && imIndices && imIndices.length) ? imIndices.slice() : [];
	if (!keys.length && typeof allAnnotations !== "undefined" && allAnnotations && allAnnotations.images) {
		for (name in allAnnotations.images) {
			if (Object.prototype.hasOwnProperty.call(allAnnotations.images, name)) keys.push(name);
		}
	}
	for (i = 0; i < keys.length; i++) {
		name = keys[i];
		stem = (typeof imageStem === "function") ? imageStem(name) : String(name).split("/").pop();
		if (seen[stem]) continue;
		seen[stem] = 1;
		frameLabels = {};
		c = annoAiUndoRelabelsOnFrame(name) + annoAiRestoreDeletedOnFrame(name);
		cAdd = annoAiRemoveAddedOnFrame(name, null, {
			maxSize: maxSize,
			skipAccepted: !includeAccepted,
			outRemovedLabels: frameLabels,
			outRemovedAnns: removedAnns
		});
		c += cAdd;
		if (c) {
			n += c;
			touched.push(name);
			if (cAdd) byFrame[name] = frameLabels;
		}
	}
	if (n) {
		if (removedAnns.length) {
			_annoAiLastBulkRemoval = {
				items: removedAnns, byFrame: byFrame, kind: "all",
				maxSize: maxSize, includeAccepted: includeAccepted
			};
		}
		annoAiAfterUndo(touched, { removedAddedByFrame: byFrame });
	}
	return n;
}

/* Bulk-remove only Gemini-added boxes (optionally size-filtered / label-scoped). */
function annoAiUndoAllAdded(opts) {
	var seen = {}, keys, i, name, stem, n = 0, touched = [], c;
	var removedAnns = [], byFrame = {}, frameLabels, maxSize, includeAccepted, labelAllowList;
	opts = opts || {};
	includeAccepted = !!opts.includeAccepted;
	labelAllowList = opts.labelAllowList || null;
	maxSize = (opts.maxSize != null && opts.maxSize !== "") ? Number(opts.maxSize) : null;
	if (!(maxSize > 0)) maxSize = null;
	keys = (typeof imIndices !== "undefined" && imIndices && imIndices.length) ? imIndices.slice() : [];
	if (!keys.length && typeof allAnnotations !== "undefined" && allAnnotations && allAnnotations.images) {
		for (name in allAnnotations.images) {
			if (Object.prototype.hasOwnProperty.call(allAnnotations.images, name)) keys.push(name);
		}
	}
	for (i = 0; i < keys.length; i++) {
		name = keys[i];
		stem = (typeof imageStem === "function") ? imageStem(name) : String(name).split("/").pop();
		if (seen[stem]) continue;
		seen[stem] = 1;
		frameLabels = {};
		c = annoAiRemoveAddedOnFrame(name, null, {
			maxSize: maxSize,
			skipAccepted: !includeAccepted,
			labelAllowList: labelAllowList,
			outRemovedLabels: frameLabels,
			outRemovedAnns: removedAnns
		});
		if (c) {
			n += c;
			touched.push(name);
			byFrame[name] = frameLabels;
		}
	}
	if (n) {
		_annoAiLastBulkRemoval = {
			items: removedAnns, byFrame: byFrame, kind: "added-all",
			maxSize: maxSize, includeAccepted: includeAccepted,
			labelAllowList: labelAllowList
		};
		annoAiAfterUndo(touched, { removedAddedByFrame: byFrame });
	}
	return n;
}

var _aiUndoModalState = {
	search: "",
	globalMaxSize: "",
	pendingConfirm: null,
	labelMaxSize: {},
	includeAccepted: false
};

function annoAiUndoModalSearchStop(ev) {
	if (!ev) return;
	ev.stopPropagation();
	if (typeof ev.stopImmediatePropagation === "function") ev.stopImmediatePropagation();
}

function annoAiPaintAddedCrop(canvas, sample) {
	var ctx, url, img, ann, x1, y1, x2, y2, bw, bh, pad, sx, sy, sw, sh, scale, dw, dh, ox, oy;
	if (!canvas || !sample || !sample.ann) return;
	ann = sample.ann;
	ctx = canvas.getContext("2d");
	if (!ctx) return;
	canvas.width = 120;
	canvas.height = 90;
	ctx.fillStyle = "#1a242c";
	ctx.fillRect(0, 0, canvas.width, canvas.height);
	ctx.fillStyle = "#6a7d8a";
	ctx.font = "11px sans-serif";
	ctx.fillText("…", 52, 48);
	url = (typeof imageObjectUrl === "function") ? imageObjectUrl(sample.name) : null;
	if (!url && typeof decodedFrameImages !== "undefined" && decodedFrameImages[sample.name]) {
		img = decodedFrameImages[sample.name];
	}
	function draw(image) {
		if (!image || !(image.naturalWidth || image.width)) {
			ctx.fillStyle = "#1a242c";
			ctx.fillRect(0, 0, canvas.width, canvas.height);
			ctx.fillStyle = "#9bb0bd";
			ctx.fillText("—", 54, 48);
			return;
		}
		x1 = Math.min(Number(ann.startPoint[0]), Number(ann.diagPoint[0]));
		y1 = Math.min(Number(ann.startPoint[1]), Number(ann.diagPoint[1]));
		x2 = Math.max(Number(ann.startPoint[0]), Number(ann.diagPoint[0]));
		y2 = Math.max(Number(ann.startPoint[1]), Number(ann.diagPoint[1]));
		bw = Math.max(1, x2 - x1);
		bh = Math.max(1, y2 - y1);
		pad = Math.max(8, Math.round(Math.max(bw, bh) * 0.35));
		sx = Math.max(0, x1 - pad);
		sy = Math.max(0, y1 - pad);
		sw = Math.min((image.naturalWidth || image.width) - sx, bw + pad * 2);
		sh = Math.min((image.naturalHeight || image.height) - sy, bh + pad * 2);
		if (!(sw > 0 && sh > 0)) {
			ctx.fillStyle = "#9bb0bd";
			ctx.fillText("—", 54, 48);
			return;
		}
		scale = Math.min(canvas.width / sw, canvas.height / sh);
		dw = sw * scale;
		dh = sh * scale;
		ox = (canvas.width - dw) / 2;
		oy = (canvas.height - dh) / 2;
		ctx.fillStyle = "#0e151a";
		ctx.fillRect(0, 0, canvas.width, canvas.height);
		try {
			ctx.drawImage(image, sx, sy, sw, sh, ox, oy, dw, dh);
		} catch (e) {
			ctx.fillStyle = "#9bb0bd";
			ctx.fillText("—", 54, 48);
			return;
		}
		ctx.strokeStyle = "#3dcdc1";
		ctx.lineWidth = 2;
		ctx.setLineDash([4, 3]);
		ctx.strokeRect(
			ox + (x1 - sx) * scale,
			oy + (y1 - sy) * scale,
			bw * scale,
			bh * scale
		);
		ctx.setLineDash([]);
	}
	if (img) {
		draw(img);
		return;
	}
	if (!url) {
		ctx.fillStyle = "#9bb0bd";
		ctx.fillText("—", 54, 48);
		return;
	}
	img = new Image();
	img.onload = function () {
		try { if (typeof decodedFrameImages !== "undefined") decodedFrameImages[sample.name] = img; } catch (e) {}
		draw(img);
	};
	img.onerror = function () {
		ctx.fillStyle = "#1a242c";
		ctx.fillRect(0, 0, canvas.width, canvas.height);
		ctx.fillStyle = "#9bb0bd";
		ctx.fillText("—", 54, 48);
	};
	img.src = url;
}

function annoAiSelectSpreadSamples(samples, maxSize, limit) {
	var filtered = [], i, out = [], n;
	limit = limit || 5;
	samples = samples || [];
	for (i = 0; i < samples.length; i++) {
		if (maxSize != null && maxSize !== "" && Number(maxSize) > 0) {
			if (!(samples[i].size > 0) || samples[i].size >= Number(maxSize)) continue;
		}
		filtered.push(samples[i]);
	}
	if (!filtered.length) return out;
	filtered.sort(function (a, b) { return a.size - b.size; });
	n = Math.min(limit, filtered.length);
	if (n === 1) return [filtered[0]];
	for (i = 0; i < n; i++) {
		out.push(filtered[Math.round(i * (filtered.length - 1) / (n - 1))]);
	}
	return out;
}

function ensureAiUndoModalEls() {
	var modal, backdrop, panel, head, title, closeBtn, tools, search, body, foot;
	var undoAllBtn, undoLastBtn, confirmRow, confirmYes, confirmNo, confirmMsg, host;
	modal = document.getElementById("aiUndoModal");
	if (modal) return modal;
	modal = document.createElement("div");
	modal.id = "aiUndoModal";
	modal.hidden = true;
	modal.setAttribute("role", "dialog");
	modal.setAttribute("aria-modal", "true");
	modal.setAttribute("aria-label", "Αναίρεση AI αλλαγών");
	backdrop = document.createElement("div");
	backdrop.className = "ai-undo-backdrop";
	panel = document.createElement("div");
	panel.className = "ai-undo-panel";
	head = document.createElement("div");
	head.className = "ai-undo-head";
	title = document.createElement("div");
	title.className = "ai-undo-title";
	title.textContent = "Αναίρεση AI αλλαγών";
	closeBtn = document.createElement("button");
	closeBtn.type = "button";
	closeBtn.className = "ai-undo-close";
	closeBtn.setAttribute("aria-label", "Κλείσιμο");
	closeBtn.textContent = "×";
	head.appendChild(title);
	head.appendChild(closeBtn);
	tools = document.createElement("div");
	tools.className = "ai-undo-tools";
	search = document.createElement("input");
	search.type = "search";
	search.id = "aiUndoSearch";
	search.className = "ai-undo-search";
	search.placeholder = "Αναζήτηση ετικέτας…";
	search.setAttribute("autocomplete", "off");
	search.setAttribute("spellcheck", "false");
	search.addEventListener("keydown", annoAiUndoModalSearchStop, true);
	search.addEventListener("keyup", annoAiUndoModalSearchStop, true);
	search.addEventListener("keypress", annoAiUndoModalSearchStop, true);
	search.addEventListener("input", function () {
		_aiUndoModalState.search = String(search.value || "");
		annoAiFilterUndoModalRows();
	});
	tools.appendChild(search);
	body = document.createElement("div");
	body.className = "ai-undo-body";
	body.id = "aiUndoModalBody";
	foot = document.createElement("div");
	foot.className = "ai-undo-foot";
	undoLastBtn = document.createElement("button");
	undoLastBtn.type = "button";
	undoLastBtn.id = "aiUndoLastBulkBtn";
	undoLastBtn.className = "ai-undo-last-bulk";
	undoLastBtn.textContent = "Αναίρεση τελευταίας μαζικής αφαίρεσης";
	undoLastBtn.hidden = true;
	undoAllBtn = document.createElement("button");
	undoAllBtn.type = "button";
	undoAllBtn.id = "aiUndoAllBtn";
	undoAllBtn.className = "ai-undo-all";
	undoAllBtn.textContent = "Αναίρεση όλων των AI αλλαγών";
	confirmRow = document.createElement("div");
	confirmRow.id = "aiUndoConfirmRow";
	confirmRow.className = "ai-undo-confirm";
	confirmRow.hidden = true;
	confirmMsg = document.createElement("div");
	confirmMsg.id = "aiUndoConfirmMsg";
	confirmMsg.className = "ai-undo-confirm-msg";
	confirmYes = document.createElement("button");
	confirmYes.type = "button";
	confirmYes.id = "aiUndoConfirmYes";
	confirmYes.className = "ai-undo-confirm-yes";
	confirmYes.textContent = "Ναι, συνέχεια";
	confirmNo = document.createElement("button");
	confirmNo.type = "button";
	confirmNo.id = "aiUndoConfirmNo";
	confirmNo.className = "ai-undo-confirm-no";
	confirmNo.textContent = "Άκυρο";
	confirmRow.appendChild(confirmMsg);
	confirmRow.appendChild(confirmYes);
	confirmRow.appendChild(confirmNo);
	foot.appendChild(undoLastBtn);
	foot.appendChild(undoAllBtn);
	foot.appendChild(confirmRow);
	panel.appendChild(head);
	panel.appendChild(tools);
	panel.appendChild(body);
	panel.appendChild(foot);
	modal.appendChild(backdrop);
	modal.appendChild(panel);
	host = document.body || document.documentElement;
	if (host && host.appendChild) host.appendChild(modal);
	backdrop.addEventListener("click", function () { annoAiCloseUndoModal(); });
	closeBtn.addEventListener("click", function () { annoAiCloseUndoModal(); });
	undoLastBtn.addEventListener("click", function () {
		var n = annoAiUndoLastBulkRemoval();
		annoAiOpenUndoModal();
		if (typeof Noty === "function") {
			new Noty({ type: "success", theme: "mint", layout: "topRight", text: "επαναφέρθηκαν: " + n, timeout: 1800 }).show();
		}
	});
	undoAllBtn.addEventListener("click", function () {
		var includeAccepted = !!_aiUndoModalState.includeAccepted;
		annoAiAskBulkConfirm({
			kind: "all",
			includeAccepted: includeAccepted,
			message: includeAccepted
				? "Αναίρεση όλων των AI αλλαγών (συμπεριλαμβανομένων αποδεκτών καρέ για Gemini added);"
				: "Αναίρεση όλων των AI αλλαγών (relabel / delete / Gemini added, εκτός αποδεκτών καρέ για added);"
		});
	});
	confirmNo.addEventListener("click", function () {
		_aiUndoModalState.pendingConfirm = null;
		confirmRow.hidden = true;
		undoAllBtn.hidden = false;
		annoAiSyncLastBulkBtn();
	});
	confirmYes.addEventListener("click", function () {
		var pend = _aiUndoModalState.pendingConfirm, n = 0, maxSize, includeAccepted;
		_aiUndoModalState.pendingConfirm = null;
		confirmRow.hidden = true;
		if (!pend) return;
		maxSize = pend.maxSize;
		includeAccepted = !!pend.includeAccepted;
		if (pend.kind === "all") n = annoAiUndoAllChanges({ maxSize: maxSize, includeAccepted: includeAccepted });
		else if (pend.kind === "added-all") {
			n = annoAiUndoAllAdded({
				maxSize: maxSize,
				includeAccepted: includeAccepted,
				labelAllowList: pend.labelAllowList || null
			});
		} else if (pend.kind === "added-label") {
			n = annoAiUndoAddedLabel(pend.label, { maxSize: maxSize, includeAccepted: includeAccepted });
		}
		annoAiOpenUndoModal();
		if (typeof Noty === "function") {
			new Noty({ type: "success", theme: "mint", layout: "topRight", text: "αφαιρέθηκαν / αναιρέθηκαν: " + n, timeout: 1800 }).show();
		}
	});
	return modal;
}

function annoAiVisibleAddedLabels() {
	var body = document.getElementById("aiUndoModalBody");
	var blocks, i, label, out = [];
	if (!body) return out;
	blocks = body.querySelectorAll(".ai-undo-added-block");
	for (i = 0; i < blocks.length; i++) {
		if (blocks[i].hidden) continue;
		label = blocks[i].getAttribute("data-ai-search");
		if (label) out.push(label);
	}
	return out;
}

function annoAiAskBulkConfirm(spec) {
	var confirmRow = document.getElementById("aiUndoConfirmRow");
	var undoAllBtn = document.getElementById("aiUndoAllBtn");
	var msg = document.getElementById("aiUndoConfirmMsg");
	var count, opts;
	if (!spec) return;
	_aiUndoModalState.pendingConfirm = spec;
	if (spec.kind === "added-label" || spec.kind === "added-all") {
		opts = { includeAccepted: !!spec.includeAccepted };
		if (spec.kind === "added-all" && spec.labelAllowList) opts.labelAllowList = spec.labelAllowList;
		count = annoAiCountAddedPending(spec.kind === "added-label" ? spec.label : null, spec.maxSize, opts);
		if (msg) {
			msg.textContent = (spec.message || "Επιβεβαίωση αφαίρεσης") +
				" Θα αφαιρεθούν " + count + (count === 1 ? " κουτί." : " κουτιά.");
		}
	} else if (msg) {
		msg.textContent = spec.message || "Επιβεβαίωση;";
	}
	if (confirmRow) confirmRow.hidden = false;
	if (undoAllBtn) undoAllBtn.hidden = true;
}

function annoAiSyncLastBulkBtn() {
	var btn = document.getElementById("aiUndoLastBulkBtn");
	if (!btn) return;
	btn.hidden = !annoAiHasLastBulkRemoval();
}

function annoAiFilterUndoModalRows() {
	var q = String(_aiUndoModalState.search || "").toLowerCase().trim();
	var body = document.getElementById("aiUndoModalBody");
	var rows, i, hay, show, section, any, el;
	if (!body) return;
	rows = body.querySelectorAll(".ai-undo-row, .ai-undo-added-block");
	for (i = 0; i < rows.length; i++) {
		hay = String(rows[i].getAttribute("data-ai-search") || rows[i].textContent || "").toLowerCase();
		show = !q || hay.indexOf(q) >= 0;
		rows[i].hidden = !show;
		rows[i].style.display = show ? "" : "none";
	}
	section = body.querySelectorAll(".ai-undo-section");
	for (i = 0; i < section.length; i++) {
		any = false;
		el = section[i].nextElementSibling;
		while (el && !el.classList.contains("ai-undo-section")) {
			if (!el.hidden && (el.classList.contains("ai-undo-row") || el.classList.contains("ai-undo-added-block") || el.classList.contains("ai-undo-size-global") || el.classList.contains("ai-undo-include-accepted"))) {
				any = true;
				break;
			}
			el = el.nextElementSibling;
		}
		section[i].hidden = !!(q && !any);
	}
	annoAiRefreshGlobalSizeUi();
}

function annoAiRefreshGlobalSizeUi() {
	var globalInput = document.getElementById("aiUndoGlobalMaxSize");
	var globalCount = document.getElementById("aiUndoGlobalSizeCount");
	var globalBtn = document.getElementById("aiUndoGlobalFilterBtn");
	var v, count, opts, q, labels;
	if (!globalInput || !globalCount) return;
	v = globalInput.value;
	_aiUndoModalState.globalMaxSize = v;
	opts = { includeAccepted: !!_aiUndoModalState.includeAccepted };
	q = String(_aiUndoModalState.search || "").trim();
	if (q) {
		labels = annoAiVisibleAddedLabels();
		opts.labelAllowList = labels;
	}
	count = annoAiCountAddedPending(null, v, opts);
	globalCount.textContent = " → " + count + (count === 1 ? " κουτί" : " κουτιά");
	if (globalBtn) {
		globalBtn.disabled = !(v && Number(v) > 0 && count > 0);
	}
}

function annoAiCloseUndoModal() {
	var modal = document.getElementById("aiUndoModal");
	var confirmRow = document.getElementById("aiUndoConfirmRow");
	var undoAllBtn = document.getElementById("aiUndoAllBtn");
	_aiUndoModalState.pendingConfirm = null;
	if (modal) modal.hidden = true;
	if (confirmRow) confirmRow.hidden = true;
	if (undoAllBtn) undoAllBtn.hidden = false;
}

function annoAiRenderUndoModal() {
	var body = document.getElementById("aiUndoModalBody");
	var data, i, row, left, btn, item, frameBtn, searchEl, block, meta, sizeRow, sizeInput, sizeCount, thumbs, thumbBtn;
	var confirmRow = document.getElementById("aiUndoConfirmRow");
	var undoAllBtn = document.getElementById("aiUndoAllBtn");
	var globalSizeWrap, globalInput, globalCount, note, includeWrap, includeCb, includeAccepted;
	if (!body) return;
	if (confirmRow) confirmRow.hidden = true;
	if (undoAllBtn) undoAllBtn.hidden = false;
	_aiUndoModalState.pendingConfirm = null;
	searchEl = document.getElementById("aiUndoSearch");
	if (searchEl && searchEl.value !== _aiUndoModalState.search) searchEl.value = _aiUndoModalState.search;
	includeAccepted = !!_aiUndoModalState.includeAccepted;
	data = annoAiCollectChanges({ includeAccepted: includeAccepted });
	body.innerHTML = "";
	if (typeof imName !== "undefined" && imName && annoAiFrameHasUndoable(imName)) {
		row = document.createElement("div");
		row.className = "ai-undo-row ai-undo-frame-row";
		row.setAttribute("data-ai-search", String(imName));
		left = document.createElement("div");
		left.className = "ai-undo-row-label";
		left.textContent = "Τρέχον καρέ (" + imName + ")";
		frameBtn = document.createElement("button");
		frameBtn.type = "button";
		frameBtn.className = "ai-undo-action";
		frameBtn.textContent = "Αναίρεση αλλαγών frame";
		frameBtn.addEventListener("click", function () {
			var n = annoAiUndoFrame(imName);
			annoAiOpenUndoModal();
			if (typeof Noty === "function") {
				new Noty({ type: "success", theme: "mint", layout: "topRight", text: "αναιρέθηκαν στο καρέ: " + n, timeout: 1600 }).show();
			}
		});
		row.appendChild(left);
		row.appendChild(frameBtn);
		body.appendChild(row);
	}
	if (data.relabels.length) {
		row = document.createElement("div");
		row.className = "ai-undo-section";
		row.textContent = "Relabels";
		body.appendChild(row);
		for (i = 0; i < data.relabels.length; i++) {
			item = data.relabels[i];
			row = document.createElement("div");
			row.className = "ai-undo-row";
			row.setAttribute("data-ai-search", item.from + " " + item.to);
			left = document.createElement("div");
			left.className = "ai-undo-row-label";
			left.textContent = item.from + " → " + item.to + " (" + item.count + (item.count === 1 ? " box" : " boxes") + ")";
			btn = document.createElement("button");
			btn.type = "button";
			btn.className = "ai-undo-action";
			btn.textContent = "Αναίρεση";
			(function (from, to) {
				btn.addEventListener("click", function () {
					var n = annoAiUndoRelabelPair(from, to);
					annoAiOpenUndoModal();
					if (typeof Noty === "function") {
						new Noty({ type: "success", theme: "mint", layout: "topRight", text: "αναιρέθηκαν relabel: " + n, timeout: 1600 }).show();
					}
				});
			})(item.from, item.to);
			row.appendChild(left);
			row.appendChild(btn);
			body.appendChild(row);
		}
	}
	if (data.deletes.length) {
		row = document.createElement("div");
		row.className = "ai-undo-section";
		row.textContent = "Deletes";
		body.appendChild(row);
		for (i = 0; i < data.deletes.length; i++) {
			item = data.deletes[i];
			row = document.createElement("div");
			row.className = "ai-undo-row";
			row.setAttribute("data-ai-search", item.label);
			left = document.createElement("div");
			left.className = "ai-undo-row-label";
			left.textContent = item.label + " (" + item.count + (item.count === 1 ? " box" : " boxes") + ")";
			btn = document.createElement("button");
			btn.type = "button";
			btn.className = "ai-undo-action ai-undo-restore";
			btn.textContent = "Επαναφορά";
			(function (label) {
				btn.addEventListener("click", function () {
					var n = annoAiUndoDeletedLabel(label);
					annoAiOpenUndoModal();
					if (typeof Noty === "function") {
						new Noty({ type: "success", theme: "mint", layout: "topRight", text: "επαναφέρθηκαν: " + n, timeout: 1600 }).show();
					}
				});
			})(item.label);
			row.appendChild(left);
			row.appendChild(btn);
			body.appendChild(row);
		}
	}
	if ((data.addeds && data.addeds.length) || data.acceptedSkipped || includeAccepted) {
		row = document.createElement("div");
		row.className = "ai-undo-section";
		row.textContent = "Gemini added";
		body.appendChild(row);
		includeWrap = document.createElement("label");
		includeWrap.className = "ai-undo-include-accepted";
		includeWrap.setAttribute("data-ai-search", "καρέ ήδη δει αποδεκτά");
		includeCb = document.createElement("input");
		includeCb.type = "checkbox";
		includeCb.id = "aiUndoIncludeAccepted";
		includeCb.checked = includeAccepted;
		includeCb.addEventListener("change", function () {
			_aiUndoModalState.includeAccepted = !!includeCb.checked;
			annoAiRenderUndoModal();
		});
		includeWrap.appendChild(includeCb);
		includeWrap.appendChild(document.createTextNode(" και στα καρέ που έχω ήδη δει"));
		body.appendChild(includeWrap);
		if (!includeAccepted && data.acceptedSkipped) {
			note = document.createElement("div");
			note.className = "ai-undo-note";
			note.textContent = "Παραλείπονται " + data.acceptedSkipped + " κουτιά σε καρέ που ήδη αποδέχτηκες (S / Next).";
			body.appendChild(note);
		} else if (includeAccepted) {
			note = document.createElement("div");
			note.className = "ai-undo-note";
			note.textContent = "Συμπεριλαμβάνονται και τα κουτιά σε καρέ με aiUserAccepted· χειροκίνητα επεξεργασμένα κουτιά μένουν ανέπαφα.";
			body.appendChild(note);
		}
		globalSizeWrap = document.createElement("div");
		globalSizeWrap.className = "ai-undo-size-global";
		globalSizeWrap.setAttribute("data-ai-search", "μικρότερα px όλα");
		globalSizeWrap.innerHTML = '<label class="ai-undo-size-label">μικρότερα από <input type="number" min="1" step="1" class="ai-undo-size-input" id="aiUndoGlobalMaxSize" placeholder="px"> px (όλα τα labels)</label>';
		globalCount = document.createElement("span");
		globalCount.className = "ai-undo-size-count";
		globalCount.id = "aiUndoGlobalSizeCount";
		globalSizeWrap.appendChild(globalCount);
		btn = document.createElement("button");
		btn.type = "button";
		btn.id = "aiUndoGlobalFilterBtn";
		btn.className = "ai-undo-action";
		btn.textContent = "Αφαίρεση όλων (φίλτρο)";
		btn.disabled = true;
		btn.addEventListener("click", function () {
			var v = document.getElementById("aiUndoGlobalMaxSize");
			var maxSize = v && v.value ? Number(v.value) : null;
			var q = String(_aiUndoModalState.search || "").trim();
			var labels = q ? annoAiVisibleAddedLabels() : null;
			var msg;
			if (!(maxSize > 0)) return;
			if (q && (!labels || !labels.length)) return;
			msg = "Αφαίρεση Gemini added μικρότερα από " + maxSize + " px";
			if (q) msg += " στα ορατά labels της αναζήτησης;";
			else msg += " σε όλα τα labels;";
			annoAiAskBulkConfirm({
				kind: "added-all",
				maxSize: maxSize,
				includeAccepted: !!_aiUndoModalState.includeAccepted,
				labelAllowList: labels,
				message: msg
			});
		});
		globalSizeWrap.appendChild(btn);
		body.appendChild(globalSizeWrap);
		globalInput = globalSizeWrap.querySelector("input");
		if (globalInput) {
			globalInput.value = _aiUndoModalState.globalMaxSize || "";
			globalInput.addEventListener("keydown", annoAiUndoModalSearchStop, true);
			globalInput.addEventListener("keyup", annoAiUndoModalSearchStop, true);
			globalInput.addEventListener("input", annoAiRefreshGlobalSizeUi);
			annoAiRefreshGlobalSizeUi();
		}
		for (i = 0; i < data.addeds.length; i++) {
			item = data.addeds[i];
			block = document.createElement("div");
			block.className = "ai-undo-added-block";
			block.setAttribute("data-ai-search", item.label);
			row = document.createElement("div");
			row.className = "ai-undo-row";
			left = document.createElement("div");
			left.className = "ai-undo-row-label";
			meta = "AI + " + item.label + " (" + item.count + (item.count === 1 ? " box" : " boxes") + ")";
			if (item.minSize || item.maxSize) {
				meta += " · μέγεθος " + item.minSize + "–" + item.maxSize + " px";
			}
			left.textContent = meta;
			btn = document.createElement("button");
			btn.type = "button";
			btn.className = "ai-undo-action";
			btn.textContent = "Αφαίρεση";
			(function (label) {
				btn.addEventListener("click", function () {
					var localMax = _aiUndoModalState.labelMaxSize[label];
					var globalMax = _aiUndoModalState.globalMaxSize;
					var maxSize = (localMax != null && localMax !== "") ? localMax : globalMax;
					annoAiAskBulkConfirm({
						kind: "added-label",
						label: label,
						maxSize: maxSize,
						includeAccepted: !!_aiUndoModalState.includeAccepted,
						message: "Αφαίρεση Gemini added για «" + label + "»;"
					});
				});
			})(item.label);
			row.appendChild(left);
			row.appendChild(btn);
			block.appendChild(row);
			sizeRow = document.createElement("div");
			sizeRow.className = "ai-undo-size-row";
			sizeRow.innerHTML = '<label class="ai-undo-size-label">μικρότερα από </label>';
			sizeInput = document.createElement("input");
			sizeInput.type = "number";
			sizeInput.min = "1";
			sizeInput.step = "1";
			sizeInput.className = "ai-undo-size-input";
			sizeInput.placeholder = "px";
			sizeInput.value = _aiUndoModalState.labelMaxSize[item.label] || "";
			sizeCount = document.createElement("span");
			sizeCount.className = "ai-undo-size-count";
			(function (label, input, countEl) {
				function refresh() {
					_aiUndoModalState.labelMaxSize[label] = input.value;
					countEl.textContent = " px → " + annoAiCountAddedPending(
						label,
						input.value || _aiUndoModalState.globalMaxSize,
						{ includeAccepted: !!_aiUndoModalState.includeAccepted }
					) + " κουτιά";
				}
				input.addEventListener("keydown", annoAiUndoModalSearchStop, true);
				input.addEventListener("keyup", annoAiUndoModalSearchStop, true);
				input.addEventListener("input", refresh);
				refresh();
			})(item.label, sizeInput, sizeCount);
			sizeRow.appendChild(sizeInput);
			sizeRow.appendChild(sizeCount);
			block.appendChild(sizeRow);
			thumbs = document.createElement("div");
			thumbs.className = "ai-undo-thumbs";
			thumbs.hidden = true;
			thumbBtn = document.createElement("button");
			thumbBtn.type = "button";
			thumbBtn.className = "ai-undo-thumbs-toggle";
			thumbBtn.textContent = "Δείγματα ▾";
			(function (label, samples, panel, toggle) {
				var loaded = false;
				toggle.addEventListener("click", function () {
					var open = panel.hidden;
					panel.hidden = !open;
					toggle.textContent = open ? "Δείγματα ▴" : "Δείγματα ▾";
					if (!open || loaded) return;
					loaded = true;
					var maxSize = _aiUndoModalState.labelMaxSize[label] || _aiUndoModalState.globalMaxSize;
					var picks = annoAiSelectSpreadSamples(samples, maxSize, 5);
					var k, cell, canvas, cap;
					if (!picks.length) {
						panel.textContent = "Δεν υπάρχουν δείγματα.";
						return;
					}
					for (k = 0; k < picks.length; k++) {
						cell = document.createElement("div");
						cell.className = "ai-undo-thumb";
						canvas = document.createElement("canvas");
						canvas.width = 120;
						canvas.height = 90;
						cap = document.createElement("div");
						cap.className = "ai-undo-thumb-cap";
						cap.textContent = Math.round(picks[k].size) + " px";
						cell.appendChild(canvas);
						cell.appendChild(cap);
						panel.appendChild(cell);
						annoAiPaintAddedCrop(canvas, picks[k]);
					}
				});
			})(item.label, item.samples || [], thumbs, thumbBtn);
			block.appendChild(thumbBtn);
			block.appendChild(thumbs);
			body.appendChild(block);
		}
	}
	if (!data.total && !data.acceptedSkipped) {
		row = document.createElement("div");
		row.className = "ai-undo-empty";
		row.textContent = "Δεν υπάρχουν AI αλλαγές για αναίρεση.";
		body.appendChild(row);
		if (undoAllBtn) undoAllBtn.hidden = true;
	} else if (undoAllBtn) {
		undoAllBtn.hidden = false;
	}
	annoAiSyncLastBulkBtn();
	annoAiFilterUndoModalRows();
}

function annoAiOpenUndoModal() {
	var modal = ensureAiUndoModalEls();
	if (annoAiIsTriageOnly()) {
		annoAiCloseUndoModal();
		syncAiReviewUi();
		return;
	}
	/* Probe with includeAccepted so accepted-only Gemini boxes can still open the modal (checkbox). */
	var data = annoAiCollectChanges({ includeAccepted: true });
	if (!data.total && !annoAiHasLastBulkRemoval()) {
		annoAiCloseUndoModal();
		syncAiReviewUi();
		return;
	}
	annoAiRenderUndoModal();
	modal.hidden = false;
}

function ensureAiFrameBoxListEl() {
	var el = document.getElementById("aiFrameBoxList");
	var host, panel, body;
	panel = ensureAiReviewPanelEl();
	body = document.getElementById("aiReviewPanelBody");
	host = body || panel;
	if (el) {
		if (host && el.parentNode !== host) host.appendChild(el);
		return el;
	}
	el = document.createElement("div");
	el.id = "aiFrameBoxList";
	el.hidden = true;
	el.setAttribute("aria-label", "AI αλλαγές καρέ");
	if (host) host.appendChild(el);
	return el;
}

function ensureAiBoxUndoLayer() {
	var box = document.getElementById("box");
	var layer;
	if (!box) return null;
	layer = document.getElementById("aiBoxUndoLayer");
	if (!layer || layer.parentNode !== box) {
		if (layer && layer.parentNode) layer.parentNode.removeChild(layer);
		layer = document.createElement("div");
		layer.id = "aiBoxUndoLayer";
		box.appendChild(layer);
	}
	ensureAiBoxUndoLayerRepaintHook();
	return layer;
}

function ensureAiBoxUndoLayerRepaintHook() {
	var wrap;
	if (typeof brd === "undefined" || !brd || brd._aiUndoLayerHooked) return;
	brd._aiUndoLayerHooked = true;
	wrap = function (methodName) {
		var orig = brd[methodName];
		if (typeof orig !== "function") return;
		brd[methodName] = function () {
			var r = orig.apply(this, arguments);
			try { paintAiBoxUndoLayer(); } catch (e) {}
			return r;
		};
	};
	/* Keep ↩ badges aligned after zoom / pan (bounding-box / origin changes). */
	wrap("applyZoom");
	wrap("setBoundingBox");
	wrap("moveOrigin");
}

function annoAiUserRectToPixels(startPoint, diagPoint) {
	var x1, y1, x2, y2, c1, c2, sx, sy;
	if (!startPoint || !diagPoint) return null;
	x1 = Number(startPoint[0]);
	y1 = Number(startPoint[1]);
	x2 = Number(diagPoint[0]);
	y2 = Number(diagPoint[1]);
	if (!(isFinite(x1) && isFinite(y1) && isFinite(x2) && isFinite(y2))) return null;
	if (typeof brd !== "undefined" && brd && typeof JXG !== "undefined" && JXG.Coords) {
		try {
			c1 = new JXG.Coords(JXG.COORDS_BY_USER, [x1, y1], brd);
			c2 = new JXG.Coords(JXG.COORDS_BY_USER, [x2, y2], brd);
			return {
				x: Math.min(c1.scrCoords[1], c2.scrCoords[1]),
				y: Math.min(c1.scrCoords[2], c2.scrCoords[2]),
				w: Math.abs(c1.scrCoords[1] - c2.scrCoords[1]),
				h: Math.abs(c1.scrCoords[2] - c2.scrCoords[2])
			};
		} catch (e) {}
	}
	/* Harness / no JSXGraph: board user coords map 1:1 onto the canvas. */
	if (typeof brd !== "undefined" && brd && brd.canvasWidth && brd.canvasHeight &&
		typeof imWidth === "number" && imWidth > 0 && typeof imHeight === "number" && imHeight > 0) {
		sx = brd.canvasWidth / imWidth;
		sy = brd.canvasHeight / imHeight;
		return {
			x: Math.min(x1, x2) * sx,
			y: Math.min(y1, y2) * sy,
			w: Math.abs(x2 - x1) * sx,
			h: Math.abs(y2 - y1) * sy
		};
	}
	return {
		x: Math.min(x1, x2),
		y: Math.min(y1, y2),
		w: Math.abs(x2 - x1),
		h: Math.abs(y2 - y1)
	};
}

function annoAiPolyLiveGeom(poly) {
	var sd, ann;
	if (!poly) return null;
	if (typeof getPolyStartDiag === "function") {
		try {
			sd = getPolyStartDiag(poly);
			if (sd && sd.start && sd.diag) {
				return { startPoint: sd.start.slice(), diagPoint: sd.diag.slice() };
			}
		} catch (e) {}
	}
	ann = poly.annotation;
	if (ann && ann.startPoint && ann.diagPoint) {
		return { startPoint: ann.startPoint.slice(), diagPoint: ann.diagPoint.slice() };
	}
	return null;
}

function annoAiPolyPixelBounds(poly) {
	var parents, i, p, minX, minY, maxX, maxY, n, geom;
	if (!poly) return null;
	minX = Infinity; minY = Infinity; maxX = -Infinity; maxY = -Infinity; n = 0;
	parents = poly.getParents ? poly.getParents() : [];
	if (parents && parents.length && typeof brd !== "undefined" && brd && brd.objects && typeof JXG !== "undefined" && JXG.Coords) {
		for (i = 0; i < parents.length; i++) {
			p = brd.objects[parents[i]];
			if (!p || typeof p.X !== "function") continue;
			try {
				var c = new JXG.Coords(JXG.COORDS_BY_USER, [p.X(), p.Y()], brd);
				var sxC = c.scrCoords[1], syC = c.scrCoords[2];
				if (sxC < minX) minX = sxC;
				if (syC < minY) minY = syC;
				if (sxC > maxX) maxX = sxC;
				if (syC > maxY) maxY = syC;
				n++;
			} catch (e) {}
		}
		if (n >= 2) return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
	}
	geom = annoAiPolyLiveGeom(poly);
	if (geom) return annoAiUserRectToPixels(geom.startPoint, geom.diagPoint);
	return null;
}

var AI_UNDO_BTN_SIZE = 16;
var AI_UNDO_HIT_MIN = 28;
var AI_UNDO_GRACE_MS = 240;
var AI_UNDO_SHORTCUT_LABEL = "Shift+Z";
var AI_REVIEW_PANEL_LS_KEY = "annotool.aiReviewPanel";
var AI_REVIEW_PANEL_WIDTH = 280;
var AI_REVIEW_PANEL_COLLAPSED_W = 28;

var _aiUndoHover = {
	targets: [],
	activeKey: "",
	listKey: "",
	selectedKey: "",
	selectedKind: "",
	selectedNeedle: null,
	selectedFrame: "",
	graceTimer: null,
	btnEl: null,
	ringEl: null,
	selectedRingEl: null,
	bound: false,
	layerW: 0,
	layerH: 0
};
var _aiFrameListSig = "";
var _aiFrameListName = "";

function annoAiBlurPanelFocus() {
	try {
		var ae = document.activeElement;
		if (!ae || ae === document.body) return;
		if (ae.closest && ae.closest("#aiReviewPanel")) ae.blur();
	} catch (e) {}
}

function annoAiNeedlesMatch(a, b) {
	if (!a || !b) return false;
	if (String(a.brand || "") !== String(b.brand || "")) return false;
	if (String(a.tpoint || "") !== String(b.tpoint || "")) return false;
	if (String(a.aiOriginalLabel || "").trim() !== String(b.aiOriginalLabel || "").trim()) return false;
	if (a.startPoint && a.diagPoint && b.startPoint && b.diagPoint) {
		return annoAiSameGeom(a, b);
	}
	/* Without geometry, refuse match when multiple same-label boxes could collide. */
	return false;
}

function annoAiFindTargetByNeedle(kind, needle, opts) {
	var i, t, hits, used;
	opts = opts || {};
	used = opts.usedKeys || null;
	if (!needle) return null;
	for (i = 0; i < _aiUndoHover.targets.length; i++) {
		t = _aiUndoHover.targets[i];
		if (kind && t.kind !== kind) continue;
		if (used && used[t.key]) continue;
		if (annoAiNeedlesMatch(t.needle, needle)) return t;
	}
	/* Soft fallback: unique aiReason within kind — refuse when several share it. */
	if (needle.aiReason) {
		hits = [];
		for (i = 0; i < _aiUndoHover.targets.length; i++) {
			t = _aiUndoHover.targets[i];
			if (kind && t.kind !== kind) continue;
			if (used && used[t.key]) continue;
			if (t.needle && String(t.needle.aiReason || "") === String(needle.aiReason)) hits.push(t);
		}
		if (hits.length === 1) return hits[0];
	}
	return null;
}

function annoAiResolveSelectedTarget() {
	var name = (typeof imName !== "undefined") ? imName : "";
	if (!_aiUndoHover.selectedNeedle || !_aiUndoHover.selectedKind) return null;
	if (_aiUndoHover.selectedFrame && name && _aiUndoHover.selectedFrame !== name) return null;
	return annoAiFindTargetByNeedle(_aiUndoHover.selectedKind, _aiUndoHover.selectedNeedle);
}

function annoAiOnFrameMaybeChanged() {
	var name = (typeof imName !== "undefined") ? String(imName || "") : "";
	if (_aiUndoHover.selectedFrame && name && _aiUndoHover.selectedFrame !== name) {
		annoAiClearUndoSelection();
	}
	if (!_aiUndoHover.selectedFrame && name && (_aiUndoHover.selectedKey || _aiUndoHover.selectedNeedle)) {
		/* Selection without a frame stamp (legacy) — drop on any navigation. */
		if (_aiFrameListName && _aiFrameListName !== name) annoAiClearUndoSelection();
	}
}

function annoAiUndoTargetKey(kind, index) {
	return String(kind || "") + ":" + String(index);
}

function annoAiUndoBtnRectsOverlap(a, b) {
	return !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
}

/* Place ↩ outside the box near a corner; flip when near image edges. */
function annoAiPlaceUndoBtnOutside(b, layerW, layerH, size) {
	var gap, candidates, i, left, top;
	size = size || AI_UNDO_BTN_SIZE;
	gap = 3;
	if (!b) return { left: 2, top: 2 };
	candidates = [
		{ left: b.x, top: b.y - size - gap },
		{ left: b.x + b.w - size, top: b.y - size - gap },
		{ left: b.x, top: b.y + b.h + gap },
		{ left: b.x + b.w - size, top: b.y + b.h + gap },
		{ left: b.x - size - gap, top: b.y },
		{ left: b.x + b.w + gap, top: b.y },
		{ left: b.x - size - gap, top: b.y + b.h - size },
		{ left: b.x + b.w + gap, top: b.y + b.h - size }
	];
	for (i = 0; i < candidates.length; i++) {
		left = candidates[i].left;
		top = candidates[i].top;
		if (left >= 0 && top >= 0 && left + size <= layerW && top + size <= layerH) {
			return { left: Math.round(left), top: Math.round(top) };
		}
	}
	left = Math.max(0, Math.min(layerW - size, Math.round(candidates[0].left)));
	top = Math.max(0, Math.min(layerH - size, Math.round(candidates[0].top)));
	return { left: left, top: top };
}

/* Legacy helper kept for tests: prefer outside-above, then deconflict. */
function annoAiPlaceUndoBtnPos(preferredLeft, preferredTop, layerW, layerH, occupied) {
	var left, top, size, tries, slot, i, hit, boxApprox;
	size = AI_UNDO_BTN_SIZE;
	boxApprox = { x: preferredLeft - 2, y: preferredTop + size, w: 40, h: 30 };
	if (preferredTop < 0) boxApprox.y = 0;
	slot = annoAiPlaceUndoBtnOutside(boxApprox, layerW, layerH, size);
	left = slot.left;
	top = slot.top;
	if (layerW > size) left = Math.max(0, Math.min(layerW - size, left));
	if (layerH > size) top = Math.max(0, Math.min(layerH - size, top));
	for (tries = 0; tries < 16; tries++) {
		slot = { left: left, top: top, right: left + size, bottom: top + size };
		hit = false;
		for (i = 0; i < occupied.length; i++) {
			if (annoAiUndoBtnRectsOverlap(slot, occupied[i])) {
				hit = true;
				break;
			}
		}
		if (!hit) {
			occupied.push(slot);
			return { left: left, top: top };
		}
		left += size + 2;
		if (layerW > size && left > layerW - size) {
			left = 2;
			top += size + 2;
			if (layerH > size && top > layerH - size) top = 2;
		}
	}
	occupied.push({ left: left, top: top, right: left + size, bottom: top + size });
	return { left: left, top: top };
}

function annoAiUndoShortcutHint() {
	return " (" + AI_UNDO_SHORTCUT_LABEL + ")";
}

function annoAiClearUndoHoverTimer() {
	if (_aiUndoHover.graceTimer) {
		clearTimeout(_aiUndoHover.graceTimer);
		_aiUndoHover.graceTimer = null;
	}
}

function annoAiFindUndoTarget(kind, index) {
	var key = annoAiUndoTargetKey(kind, index), i, t;
	for (i = 0; i < _aiUndoHover.targets.length; i++) {
		t = _aiUndoHover.targets[i];
		if (t.key === key) return t;
	}
	return null;
}

function annoAiSyncRowNeedlesFromTargets() {
	var el = document.getElementById("aiFrameBoxList");
	var rows, i, row, kind, index, t, btn, used;
	if (!el || !_aiUndoHover.targets || !_aiUndoHover.targets.length) return;
	used = {};
	rows = el.querySelectorAll(".ai-frame-box-row");
	for (i = 0; i < rows.length; i++) {
		row = rows[i];
		kind = row.getAttribute("data-ai-undo") || row._aiKind || "";
		index = row.getAttribute("data-ai-index");
		t = null;
		if (row._aiNeedle) {
			/* Geom match or unique aiReason only — never steal another row's target
			   when several boxes share label+reason. */
			t = annoAiFindTargetByNeedle(kind, row._aiNeedle, { usedKeys: used });
		} else {
			t = annoAiFindUndoTarget(kind, index);
			if (t && used[t.key]) t = null;
		}
		/* Never map two rows onto one target. */
		if (!t || !t.needle || used[t.key]) continue;
		used[t.key] = 1;
		row._aiKind = t.kind;
		row._aiNeedle = annoAiCloneNeedle(t.needle);
		if (String(t.index) !== String(index)) {
			row.setAttribute("data-ai-index", String(t.index));
			btn = row.querySelector(".ai-box-undo-btn");
			if (btn) btn.setAttribute("data-ai-index", String(t.index));
		}
	}
}

function annoAiSyncListRowHighlight(key) {
	var el = document.getElementById("aiFrameBoxList");
	var rows, i, row, rk, selT, selNeedle, selKind, selected;
	if (!el) return;
	selT = annoAiResolveSelectedTarget();
	selNeedle = selT ? selT.needle : _aiUndoHover.selectedNeedle;
	selKind = selT ? selT.kind : _aiUndoHover.selectedKind;
	rows = el.querySelectorAll(".ai-frame-box-row");
	for (i = 0; i < rows.length; i++) {
		row = rows[i];
		rk = annoAiUndoTargetKey(row.getAttribute("data-ai-undo"), row.getAttribute("data-ai-index"));
		row.classList.toggle("is-hover", !!(key && rk === key));
		selected = !!(selNeedle && row._aiKind === selKind && (
			annoAiNeedlesMatch(row._aiNeedle, selNeedle) ||
			(selT && rk === selT.key) ||
			(_aiUndoHover.selectedKey && rk === _aiUndoHover.selectedKey)
		));
		row.classList.toggle("is-selected", selected);
	}
}

function annoAiClearUndoSelection() {
	_aiUndoHover.selectedKey = "";
	_aiUndoHover.selectedKind = "";
	_aiUndoHover.selectedNeedle = null;
	_aiUndoHover.selectedFrame = "";
	annoAiUpdateSelectedRing();
	annoAiApplySelectionDim();
	annoAiSyncListRowHighlight(_aiUndoHover.activeKey || _aiUndoHover.listKey);
}

function annoAiUpdateSelectedRing() {
	var layer = document.getElementById("aiBoxUndoLayer");
	var ring = _aiUndoHover.selectedRingEl;
	var target = annoAiResolveSelectedTarget();
	if (target) {
		_aiUndoHover.selectedKey = target.key;
		_aiUndoHover.selectedKind = target.kind;
		if (target.needle) _aiUndoHover.selectedNeedle = annoAiCloneNeedle(target.needle);
	}
	if (!layer || !target) {
		annoAiDetachHoverEl(ring);
		_aiUndoHover.selectedRingEl = null;
		return;
	}
	if (!ring || ring.parentNode !== layer) {
		ring = document.createElement("div");
		ring.className = "ai-box-selected-ring";
		ring.setAttribute("aria-hidden", "true");
		layer.appendChild(ring);
		_aiUndoHover.selectedRingEl = ring;
	}
	/* Brief pulse when the ring appears or the selected box changes. */
	if (ring.getAttribute("data-ai-sel-key") !== target.key) {
		ring.setAttribute("data-ai-sel-key", target.key);
		try {
			ring.classList.remove("ai-box-selected-pulse");
			void ring.offsetWidth;
			ring.classList.add("ai-box-selected-pulse");
		} catch (ePulse) {}
	}
	/* Slightly outside the box so it reads as a selection halo, not a stroke. */
	ring.style.left = (Math.round(target.x) - 3) + "px";
	ring.style.top = (Math.round(target.y) - 3) + "px";
	ring.style.width = Math.max(1, Math.round(target.w) + 6) + "px";
	ring.style.height = Math.max(1, Math.round(target.h) + 6) + "px";
}

function annoAiSavePolyDimState(poly) {
	var i, borders, fo, so;
	if (!poly || poly._aiDimSaved) return;
	fo = null;
	try {
		if (poly.visProp && poly.visProp.fillopacity != null) fo = poly.visProp.fillopacity;
		else if (typeof poly.getAttribute === "function") fo = poly.getAttribute("fillOpacity");
	} catch (e) {}
	borders = [];
	if (poly.borders) {
		for (i = 0; i < poly.borders.length; i++) {
			so = null;
			try {
				if (poly.borders[i].visProp && poly.borders[i].visProp.strokeopacity != null) {
					so = poly.borders[i].visProp.strokeopacity;
				} else if (typeof poly.borders[i].getAttribute === "function") {
					so = poly.borders[i].getAttribute("strokeOpacity");
				}
			} catch (e2) {}
			borders.push(so);
		}
	}
	poly._aiDimSaved = { fillOpacity: fo, strokeOpacities: borders };
}

function annoAiRestorePolyDimState(poly) {
	var saved, i, so, fo;
	if (!poly || !poly._aiDimSaved) return;
	saved = poly._aiDimSaved;
	fo = saved.fillOpacity;
	try {
		if (fo == null) poly.setAttribute({ fillOpacity: 1 });
		else poly.setAttribute({ fillOpacity: fo });
	} catch (e) {}
	if (poly.borders && saved.strokeOpacities) {
		for (i = 0; i < poly.borders.length; i++) {
			so = saved.strokeOpacities[i];
			try {
				if (so == null) poly.borders[i].setAttribute({ strokeOpacity: 1 });
				else poly.borders[i].setAttribute({ strokeOpacity: so });
			} catch (e2) {}
		}
	}
	delete poly._aiDimSaved;
}

function annoAiPolyMatchesSelection(poly) {
	var ann, kind, liveNeedle, name;
	if (!_aiUndoHover.selectedNeedle || !_aiUndoHover.selectedKind || !poly || !poly.annotation) return false;
	ann = poly.annotation;
	kind = _aiUndoHover.selectedKind;
	if (kind === "added" && !annoAiIsAddedAnn(ann)) return false;
	if (kind === "relabel" && !annoAiIsRelabelAnn(ann)) return false;
	name = (typeof imName !== "undefined") ? imName : "";
	liveNeedle = {
		brand: ann.brand,
		tpoint: ann.tpoint,
		aiOriginalLabel: ann.aiOriginalLabel,
		aiReview: kind
	};
	if (typeof getPolyStartDiag === "function") {
		try {
			var sd = getPolyStartDiag(poly);
			if (sd && sd.start && sd.diag) {
				liveNeedle.startPoint = sd.start.slice();
				liveNeedle.diagPoint = sd.diag.slice();
			}
		} catch (e) {}
	}
	if (!liveNeedle.startPoint && ann.startPoint) liveNeedle.startPoint = ann.startPoint;
	if (!liveNeedle.diagPoint && ann.diagPoint) liveNeedle.diagPoint = ann.diagPoint;
	return annoAiNeedlesMatch(liveNeedle, _aiUndoHover.selectedNeedle);
}

function annoAiApplySelectionDim() {
	var list, i, poly, ann, sel, matched, changed = false;
	sel = !!(_aiUndoHover.selectedNeedle && _aiUndoHover.selectedKind);
	list = (typeof brd !== "undefined" && brd && brd.objectsList) ? brd.objectsList : [];
	if (!sel) {
		/* Only restore previously dimmed polys — never restyle the whole board. */
		for (i = 0; i < list.length; i++) {
			poly = list[i];
			if (!poly || !poly._aiDimSaved) continue;
			annoAiRestorePolyDimState(poly);
			changed = true;
		}
		if (changed && typeof brd !== "undefined" && brd && typeof brd.update === "function") {
			try { brd.update(); } catch (e0) {}
		}
		return;
	}
	for (i = 0; i < list.length; i++) {
		poly = list[i];
		if (!poly || !poly.annotation) continue;
		if (poly._liveSuggest) continue;
		ann = poly.annotation;
		matched = annoAiPolyMatchesSelection(poly);
		if (matched) {
			if (poly._aiDimSaved) {
				annoAiRestorePolyDimState(poly);
				changed = true;
			}
			continue;
		}
		if (annoAiIsAddedAnn(ann) || annoAiIsRelabelAnn(ann)) {
			annoAiSavePolyDimState(poly);
			try {
				poly.setAttribute({ fillOpacity: 0.04 });
				if (poly.borders) {
					for (var bj = 0; bj < poly.borders.length; bj++) {
						poly.borders[bj].setAttribute({ strokeOpacity: 0.35 });
					}
				}
				changed = true;
			} catch (e4) {}
		}
	}
	if (changed && typeof brd !== "undefined" && brd && typeof brd.update === "function") {
		try { brd.update(); } catch (e5) {}
	}
}

function annoAiEnsureTargetInView(target) {
	var bb, cx, cy, geom, halfW, halfH, xDir, yDir;
	if (!target || typeof brd === "undefined" || !brd || typeof brd.getBoundingBox !== "function") return;
	geom = target.needle;
	if (geom && geom.startPoint && geom.diagPoint) {
		cx = (Number(geom.startPoint[0]) + Number(geom.diagPoint[0])) / 2;
		cy = (Number(geom.startPoint[1]) + Number(geom.diagPoint[1])) / 2;
	} else if (typeof JXG !== "undefined" && JXG.Coords) {
		try {
			var c = new JXG.Coords(JXG.COORDS_BY_SCREEN, [target.x + target.w / 2, target.y + target.h / 2], brd);
			cx = c.usrCoords[1];
			cy = c.usrCoords[2];
		} catch (e) { return; }
	} else return;
	if (!(isFinite(cx) && isFinite(cy))) return;
	bb = brd.getBoundingBox();
	if (!bb || bb.length < 4) return;
	/* Preserve axis orientation from current bbox (board uses [1,1,w,h] → y increases down). */
	if (cx >= Math.min(bb[0], bb[2]) && cx <= Math.max(bb[0], bb[2]) &&
		cy >= Math.min(bb[1], bb[3]) && cy <= Math.max(bb[1], bb[3])) return;
	halfW = Math.abs(bb[2] - bb[0]) / 2;
	halfH = Math.abs(bb[1] - bb[3]) / 2;
	if (!(halfW > 0 && halfH > 0)) return;
	xDir = bb[2] >= bb[0] ? 1 : -1;
	yDir = bb[3] >= bb[1] ? 1 : -1;
	try {
		brd.setBoundingBox([
			cx - halfW * xDir,
			cy - halfH * yDir,
			cx + halfW * xDir,
			cy + halfH * yDir
		], false);
		if (typeof brd.update === "function") brd.update();
	} catch (e2) {}
}

function annoAiSelectUndoTarget(kind, index, opts) {
	var t, key, needle, same;
	opts = opts || {};
	needle = opts.needle || null;
	t = needle ? annoAiFindTargetByNeedle(kind, needle) : null;
	if (!t) t = annoAiFindUndoTarget(kind, index);
	if (!t && needle) t = annoAiMakeUndoTarget(kind, index, needle);
	if (!t) {
		annoAiClearUndoSelection();
		return null;
	}
	if (!t.needle && needle) t.needle = annoAiCloneNeedle(needle);
	key = t.key;
	same = !!(
		_aiUndoHover.selectedNeedle &&
		_aiUndoHover.selectedKind === (t.kind || kind) &&
		annoAiNeedlesMatch(_aiUndoHover.selectedNeedle, t.needle || needle)
	);
	if (same && opts.toggle) {
		annoAiClearUndoSelection();
		annoAiBlurPanelFocus();
		return null;
	}
	_aiUndoHover.selectedKey = key;
	_aiUndoHover.selectedKind = t.kind || kind;
	_aiUndoHover.selectedNeedle = annoAiCloneNeedle(t.needle || needle);
	_aiUndoHover.selectedFrame = (typeof imName !== "undefined") ? String(imName || "") : "";
	_aiUndoHover.listKey = key;
	annoAiSetActiveUndoHover(t, true);
	annoAiUpdateSelectedRing();
	annoAiApplySelectionDim();
	annoAiSyncListRowHighlight(key);
	if (opts.ensureInView !== false) annoAiEnsureTargetInView(t);
	annoAiBlurPanelFocus();
	return t;
}

function annoAiDetachHoverEl(el) {
	if (!el) return;
	try {
		if (el.parentNode && typeof el.parentNode.removeChild === "function") el.parentNode.removeChild(el);
	} catch (e) {}
}

function annoAiUpdateHoverRing(target) {
	var layer = document.getElementById("aiBoxUndoLayer");
	var ring = _aiUndoHover.ringEl;
	if (!layer) {
		_aiUndoHover.ringEl = null;
		return;
	}
	/* Don't draw the hover ring on top of the selected target. */
	if (!target ||
		(_aiUndoHover.selectedKey && target.key === _aiUndoHover.selectedKey) ||
		(_aiUndoHover.selectedNeedle && target.needle &&
			annoAiNeedlesMatch(target.needle, _aiUndoHover.selectedNeedle))) {
		annoAiDetachHoverEl(ring);
		_aiUndoHover.ringEl = null;
		return;
	}
	if (!ring || ring.parentNode !== layer) {
		ring = document.createElement("div");
		ring.className = "ai-box-hover-ring";
		ring.setAttribute("aria-hidden", "true");
		layer.appendChild(ring);
		_aiUndoHover.ringEl = ring;
	}
	ring.style.left = Math.round(target.x) + "px";
	ring.style.top = Math.round(target.y) + "px";
	ring.style.width = Math.max(1, Math.round(target.w)) + "px";
	ring.style.height = Math.max(1, Math.round(target.h)) + "px";
}

function annoAiSnapshotUndoNeedle(kind, index, name) {
	var ann, item, sc, needle;
	index = Number(index);
	if (!(index >= 0) || !name) return null;
	sc = annoAiFrameDimScale(name, true);
	if (kind === "deleted") {
		item = annoAiFrameDeleted(name)[index];
		if (!item) return null;
		needle = {
			brand: item.brand,
			tpoint: item.tpoint
		};
		if (item.startPoint && item.diagPoint) {
			needle.startPoint = annoAiScalePoint(item.startPoint, sc.sx, sc.sy) || item.startPoint.slice();
			needle.diagPoint = annoAiScalePoint(item.diagPoint, sc.sx, sc.sy) || item.diagPoint.slice();
		}
		return needle;
	}
	ann = annoAiFrameAnnotations(name)[index];
	if (!ann) return null;
	needle = {
		brand: ann.brand,
		tpoint: ann.tpoint,
		aiOriginalLabel: ann.aiOriginalLabel,
		aiReview: ann.aiReview
	};
	if (ann.startPoint && ann.diagPoint) {
		needle.startPoint = annoAiScalePoint(ann.startPoint, sc.sx, sc.sy) || ann.startPoint.slice();
		needle.diagPoint = annoAiScalePoint(ann.diagPoint, sc.sx, sc.sy) || ann.diagPoint.slice();
	}
	return needle;
}

function annoAiRunUndoForTarget(target) {
	var n = 0, msg = "δεν αναιρέθηκε", name, needle, idx, storedNeedle;
	if (!target || typeof imName === "undefined" || !imName) return 0;
	name = imName;
	/* Prefer paint-time needle (board space). Fall back to storage[index] only if
	   the target still points at a matching row — indices go stale after store. */
	needle = annoAiCloneNeedle(target.needle);
	if (!needle) needle = annoAiSnapshotUndoNeedle(target.kind, target.index, name);
	if (typeof storeAnnotationImg === "function") {
		try { storeAnnotationImg(); } catch (e) {}
	}
	/* After flush, storage is board-sized; convert needle board→stored if needed. */
	storedNeedle = needle ? annoAiNeedleToStoredSpace(needle, name) : null;
	idx = -1;
	if (storedNeedle) {
		if (target.kind === "relabel") idx = annoAiFindRelabelIndex(name, storedNeedle);
		else if (target.kind === "added") idx = annoAiFindAddedIndex(name, storedNeedle);
		else if (target.kind === "deleted") idx = annoAiFindDeletedIndex(name, storedNeedle);
	}
	if (!(idx >= 0) && needle) {
		/* Same space already (common after prior store): try unscaled needle. */
		if (target.kind === "relabel") idx = annoAiFindRelabelIndex(name, needle);
		else if (target.kind === "added") idx = annoAiFindAddedIndex(name, needle);
		else if (target.kind === "deleted") idx = annoAiFindDeletedIndex(name, needle);
	}
	if (!(idx >= 0)) return 0;
	if (target.kind === "relabel") {
		n = annoAiUndoOneBoxRelabel(name, idx);
		msg = n ? "αναιρέθηκε 1 relabel" : "δεν αναιρέθηκε";
	} else if (target.kind === "added") {
		n = annoAiRemoveOneAdded(name, idx);
		msg = n ? "αφαιρέθηκε 1 Gemini box" : "δεν αφαιρέθηκε";
	} else if (target.kind === "deleted") {
		n = annoAiRestoreOneDeleted(name, idx);
		msg = n ? "επαναφέρθηκε 1 κουτί" : "δεν επαναφέρθηκε";
	}
	if (n) {
		if (_aiUndoHover.selectedKey && _aiUndoHover.selectedKey === target.key) {
			_aiUndoHover.selectedKey = "";
		}
		_aiUndoHover.activeKey = "";
		_aiUndoHover.listKey = "";
	}
	if (typeof Noty === "function") {
		new Noty({
			type: n ? "success" : "warning",
			theme: "mint",
			layout: "topRight",
			text: msg,
			timeout: 1400
		}).show();
	}
	return n;
}

function annoAiMountHoverUndoBtn(target) {
	var layer = document.getElementById("aiBoxUndoLayer");
	var btn = _aiUndoHover.btnEl;
	var pos, cls;
	if (!layer || !target) {
		annoAiDetachHoverEl(btn);
		_aiUndoHover.btnEl = null;
		return;
	}
	pos = annoAiPlaceUndoBtnOutside(target, _aiUndoHover.layerW, _aiUndoHover.layerH, AI_UNDO_BTN_SIZE);
	cls = "ai-box-undo-btn";
	if (target.kind === "added") cls += " ai-box-added-undo";
	if (target.kind === "deleted") cls += " ai-box-restore-btn";
	if (!btn || btn.parentNode !== layer) {
		btn = document.createElement("button");
		btn.type = "button";
		btn.textContent = "↩";
		layer.appendChild(btn);
		_aiUndoHover.btnEl = btn;
		btn.addEventListener("mousedown", function (ev) { ev.stopPropagation(); ev.preventDefault(); });
		btn.addEventListener("mouseenter", function () {
			annoAiClearUndoHoverTimer();
		});
		btn.addEventListener("mouseleave", function () {
			annoAiScheduleClearHoverUndo();
		});
		btn.addEventListener("click", function (ev) {
			ev.stopPropagation();
			ev.preventDefault();
			var t = annoAiFindUndoTarget(btn.getAttribute("data-ai-undo"), btn.getAttribute("data-ai-index"));
			if (t) annoAiRunUndoForTarget(t);
		});
	}
	btn.className = cls;
	btn.setAttribute("data-ai-undo", target.kind);
	btn.setAttribute("data-ai-index", String(target.index));
	btn.title = String(target.title || "") + annoAiUndoShortcutHint();
	btn.setAttribute("aria-label", btn.title);
	btn.style.left = pos.left + "px";
	btn.style.top = pos.top + "px";
}

function annoAiSetActiveUndoHover(target, fromList) {
	var key = target ? target.key : "";
	annoAiClearUndoHoverTimer();
	if (_aiUndoHover.activeKey === key && !fromList) {
		annoAiUpdateHoverRing(target);
		annoAiMountHoverUndoBtn(target);
		annoAiSyncListRowHighlight(key || _aiUndoHover.listKey);
		return;
	}
	_aiUndoHover.activeKey = key;
	if (fromList) _aiUndoHover.listKey = key;
	else if (!key) _aiUndoHover.listKey = "";
	annoAiUpdateHoverRing(target);
	annoAiMountHoverUndoBtn(target);
	annoAiSyncListRowHighlight(key || _aiUndoHover.listKey);
}

function annoAiScheduleClearHoverUndo() {
	annoAiClearUndoHoverTimer();
	_aiUndoHover.graceTimer = setTimeout(function () {
		_aiUndoHover.graceTimer = null;
		if (_aiUndoHover.listKey) {
			annoAiSetActiveUndoHover(annoAiFindUndoTarget(
				_aiUndoHover.listKey.split(":")[0],
				_aiUndoHover.listKey.split(":")[1]
			), true);
			return;
		}
		annoAiSetActiveUndoHover(null, false);
	}, AI_UNDO_GRACE_MS);
}

function annoAiHitTestUndoTargets(px, py) {
	var i, t, best = null, area, bestArea = Infinity, pad, hx, hy, hw, hh;
	for (i = 0; i < _aiUndoHover.targets.length; i++) {
		t = _aiUndoHover.targets[i];
		pad = t.hitPad || 0;
		hx = t.x - pad;
		hy = t.y - pad;
		hw = t.w + pad * 2;
		hh = t.h + pad * 2;
		if (px < hx || py < hy || px > hx + hw || py > hy + hh) continue;
		area = Math.max(1, t.w) * Math.max(1, t.h);
		if (area < bestArea) {
			bestArea = area;
			best = t;
		}
	}
	return best;
}

function annoAiPointerOverUndoBtn(px, py) {
	var btn = _aiUndoHover.btnEl, left, top, size;
	if (!btn || !btn.parentNode) return false;
	left = parseFloat(btn.style.left) || 0;
	top = parseFloat(btn.style.top) || 0;
	size = AI_UNDO_BTN_SIZE + 4;
	return px >= left - 2 && py >= top - 2 && px <= left + size && py <= top + size;
}

function annoAiOnBoxPointerMove(ev) {
	var box = document.getElementById("box");
	var rect, px, py, hit;
	if (!box || !_aiUndoHover.targets.length) return;
	if (ev && ev.target && ev.target.closest && ev.target.closest("#aiFrameBoxList")) return;
	rect = box.getBoundingClientRect();
	px = (ev.clientX || 0) - rect.left;
	py = (ev.clientY || 0) - rect.top;
	if (annoAiPointerOverUndoBtn(px, py)) {
		annoAiClearUndoHoverTimer();
		return;
	}
	hit = annoAiHitTestUndoTargets(px, py);
	if (hit) annoAiSetActiveUndoHover(hit, false);
	else if (_aiUndoHover.activeKey) annoAiScheduleClearHoverUndo();
}

function annoAiOnBoxPointerLeave(ev) {
	var box = document.getElementById("box");
	var related = ev && ev.relatedTarget;
	if (related && box && box.contains(related)) return;
	if (related && related.closest && related.closest(".ai-box-undo-btn")) return;
	annoAiScheduleClearHoverUndo();
}

function ensureAiBoxUndoHoverBinding() {
	var box;
	if (_aiUndoHover.bound) return;
	_aiUndoHover.bound = true;
	box = document.getElementById("box");
	if (box && typeof box.addEventListener === "function") {
		box.addEventListener("mousemove", annoAiOnBoxPointerMove);
		box.addEventListener("mouseleave", annoAiOnBoxPointerLeave);
	} else if (typeof document.addEventListener === "function") {
		document.addEventListener("mousemove", function (ev) {
			var b = document.getElementById("box");
			var r;
			if (!b || typeof b.getBoundingClientRect !== "function") return;
			r = b.getBoundingClientRect();
			if (ev.clientX < r.left || ev.clientY < r.top || ev.clientX > r.right || ev.clientY > r.bottom) {
				if (_aiUndoHover.activeKey && !_aiUndoHover.listKey) annoAiScheduleClearHoverUndo();
				return;
			}
			annoAiOnBoxPointerMove(ev);
		});
	}
}

function annoAiCloneNeedle(needle) {
	var out;
	if (!needle) return null;
	out = {
		brand: needle.brand,
		tpoint: needle.tpoint,
		aiOriginalLabel: needle.aiOriginalLabel,
		aiReview: needle.aiReview,
		aiReason: needle.aiReason
	};
	if (needle.startPoint && needle.startPoint.slice) out.startPoint = needle.startPoint.slice();
	else if (needle.startPoint) out.startPoint = [needle.startPoint[0], needle.startPoint[1]];
	if (needle.diagPoint && needle.diagPoint.slice) out.diagPoint = needle.diagPoint.slice();
	else if (needle.diagPoint) out.diagPoint = [needle.diagPoint[0], needle.diagPoint[1]];
	return out;
}

function annoAiPushUndoTarget(targets, kind, index, bounds, title, needle) {
	var pad, minSide;
	if (!bounds || index < 0) return;
	minSide = Math.min(bounds.w, bounds.h);
	pad = minSide < AI_UNDO_HIT_MIN ? Math.ceil((AI_UNDO_HIT_MIN - minSide) / 2) : 0;
	targets.push({
		key: annoAiUndoTargetKey(kind, index),
		kind: kind,
		index: index,
		x: bounds.x,
		y: bounds.y,
		w: bounds.w,
		h: bounds.h,
		hitPad: pad,
		title: title || "",
		/* Board-space identity captured at paint time — survives store reorder. */
		needle: annoAiCloneNeedle(needle)
	});
}

function paintAiBoxUndoLayer() {
	var layer, list, i, poly, ann, b, name, idx, box, layerW, layerH;
	var usedRelabel, usedAdded, geom, deleted, item, liveNeedle, reason, ghost, title;
	var prevKey, keep, selKeep;
	annoAiOnFrameMaybeChanged();
	name = (typeof imName !== "undefined") ? imName : "";
	layer = document.getElementById("aiBoxUndoLayer");
	prevKey = _aiUndoHover.activeKey || _aiUndoHover.listKey;
	if (!name || !annoAiHasAny() || annoAiIsTriageOnly() || !annoAiFrameHasUndoable(name)) {
		_aiUndoHover.targets = [];
		_aiUndoHover.activeKey = "";
		_aiUndoHover.listKey = "";
		_aiUndoHover.selectedKey = "";
		_aiUndoHover.selectedKind = "";
		_aiUndoHover.selectedNeedle = null;
		_aiUndoHover.selectedFrame = "";
		_aiUndoHover.btnEl = null;
		_aiUndoHover.ringEl = null;
		_aiUndoHover.selectedRingEl = null;
		if (layer) layer.innerHTML = "";
		return;
	}
	layer = ensureAiBoxUndoLayer();
	if (!layer) return;
	ensureAiBoxUndoHoverBinding();
	layer.innerHTML = "";
	_aiUndoHover.btnEl = null;
	_aiUndoHover.ringEl = null;
	_aiUndoHover.selectedRingEl = null;
	box = document.getElementById("box");
	layerW = (box && box.clientWidth) || 0;
	layerH = (box && box.clientHeight) || 0;
	_aiUndoHover.layerW = layerW;
	_aiUndoHover.layerH = layerH;
	usedRelabel = {};
	usedAdded = {};
	_aiUndoHover.targets = [];
	list = (typeof brd !== "undefined" && brd && brd.objectsList) ? brd.objectsList : [];
	for (i = 0; i < list.length; i++) {
		poly = list[i];
		if (!poly) continue;
		if (poly._liveSuggest) continue;
		if (poly.visProp && poly.visProp.visible === false) continue;
		if (typeof poly.getType === "function" && poly.getType() !== "polygon" && poly.elType !== "polygon") continue;
		if (poly.elType && poly.elType !== "polygon" && !(poly.getType && poly.getType() === "polygon")) continue;
		ann = poly.annotation;
		if (!annoAiIsRelabelAnn(ann)) continue;
		geom = annoAiPolyLiveGeom(poly);
		liveNeedle = {
			aiOriginalLabel: ann.aiOriginalLabel,
			brand: ann.brand,
			tpoint: ann.tpoint
		};
		if (geom) {
			liveNeedle.startPoint = geom.startPoint;
			liveNeedle.diagPoint = geom.diagPoint;
		} else if (ann.startPoint && ann.diagPoint) {
			liveNeedle.startPoint = ann.startPoint;
			liveNeedle.diagPoint = ann.diagPoint;
		}
		idx = annoAiResolveStoreIndex(name, ann, "relabel");
		if (idx < 0) idx = annoAiFindRelabelIndex(name, annoAiNeedleToStoredSpace(liveNeedle, name));
		if (idx < 0 || usedRelabel[idx]) continue;
		usedRelabel[idx] = 1;
		b = annoAiPolyPixelBounds(poly);
		if (!b && geom) b = annoAiUserRectToPixels(geom.startPoint, geom.diagPoint);
		if (!b) continue;
		title = "Επαναφορά σε: " + String(ann.aiOriginalLabel || "").trim();
		liveNeedle.aiReview = "relabel";
		if (ann.aiReason) liveNeedle.aiReason = ann.aiReason;
		annoAiPushUndoTarget(_aiUndoHover.targets, "relabel", idx, b, title, liveNeedle);
	}
	for (i = 0; i < list.length; i++) {
		poly = list[i];
		if (!poly) continue;
		if (poly._liveSuggest) continue;
		if (poly.visProp && poly.visProp.visible === false) continue;
		if (typeof poly.getType === "function" && poly.getType() !== "polygon" && poly.elType !== "polygon") continue;
		if (poly.elType && poly.elType !== "polygon" && !(poly.getType && poly.getType() === "polygon")) continue;
		ann = poly.annotation;
		if (!annoAiIsAddedAnn(ann)) continue;
		geom = annoAiPolyLiveGeom(poly);
		liveNeedle = {
			brand: ann.brand,
			tpoint: ann.tpoint,
			aiReview: "added"
		};
		if (ann.aiReason) liveNeedle.aiReason = ann.aiReason;
		if (geom) {
			liveNeedle.startPoint = geom.startPoint;
			liveNeedle.diagPoint = geom.diagPoint;
		} else if (ann.startPoint && ann.diagPoint) {
			liveNeedle.startPoint = ann.startPoint;
			liveNeedle.diagPoint = ann.diagPoint;
		}
		idx = annoAiResolveStoreIndex(name, ann, "added");
		if (idx < 0) idx = annoAiFindAddedIndex(name, annoAiNeedleToStoredSpace(liveNeedle, name));
		if (idx < 0 || usedAdded[idx]) continue;
		usedAdded[idx] = 1;
		b = annoAiPolyPixelBounds(poly);
		if (!b && geom) b = annoAiUserRectToPixels(geom.startPoint, geom.diagPoint);
		if (!b) continue;
		reason = ann.aiReason ? String(ann.aiReason) : "";
		title = reason
			? ("Αφαίρεση Gemini box (" + reason + ")")
			: ("Αφαίρεση Gemini box: " + (annoAiLabelOf(ann) || ""));
		annoAiPushUndoTarget(_aiUndoHover.targets, "added", idx, b, title, liveNeedle);
	}
	/* Deleted ghosts: faint outline only (no pointer capture). Hover shows ↩.
	   Scale stored aiDeleted into current board space before pixel mapping. */
	deleted = annoAiFrameDeleted(name);
	for (i = 0; i < deleted.length; i++) {
		item = deleted[i];
		geom = annoAiDeletedBoardGeom(item, name);
		b = geom ? annoAiUserRectToPixels(geom.startPoint, geom.diagPoint) : null;
		if (!b) continue;
		ghost = document.createElement("div");
		ghost.className = "ai-box-ghost";
		ghost.setAttribute("data-ai-undo", "deleted");
		ghost.setAttribute("data-ai-index", String(i));
		ghost.setAttribute("aria-hidden", "true");
		layer.appendChild(ghost);
		ghost.style.left = Math.round(b.x) + "px";
		ghost.style.top = Math.round(b.y) + "px";
		ghost.style.width = Math.max(1, Math.round(b.w)) + "px";
		ghost.style.height = Math.max(1, Math.round(b.h)) + "px";
		title = "Επαναφορά διαγραμμένου: " + (annoAiLabelOf(item) || "");
		liveNeedle = {
			brand: item.brand,
			tpoint: item.tpoint,
			aiReview: "deleted"
		};
		if (geom) {
			liveNeedle.startPoint = geom.startPoint.slice ? geom.startPoint.slice() : geom.startPoint;
			liveNeedle.diagPoint = geom.diagPoint.slice ? geom.diagPoint.slice() : geom.diagPoint;
		}
		annoAiPushUndoTarget(_aiUndoHover.targets, "deleted", i, b, title, liveNeedle);
	}
	selKeep = annoAiResolveSelectedTarget();
	if (selKeep) {
		_aiUndoHover.selectedKey = selKeep.key;
		_aiUndoHover.selectedKind = selKeep.kind;
		if (selKeep.needle) _aiUndoHover.selectedNeedle = annoAiCloneNeedle(selKeep.needle);
	} else if (_aiUndoHover.selectedNeedle) {
		/* Selected box gone from this frame — drop selection. */
		_aiUndoHover.selectedKey = "";
		_aiUndoHover.selectedKind = "";
		_aiUndoHover.selectedNeedle = null;
		_aiUndoHover.selectedFrame = "";
	}
	keep = prevKey ? annoAiFindUndoTarget(prevKey.split(":")[0], prevKey.split(":")[1]) : null;
	if (!keep && selKeep) keep = selKeep;
	_aiUndoHover.activeKey = "";
	if (keep) annoAiSetActiveUndoHover(keep, !!_aiUndoHover.listKey || !!selKeep);
	else {
		_aiUndoHover.listKey = "";
	}
	/* Keep list-row needles in live board space (refit/autosave can drift stored scales). */
	annoAiSyncRowNeedlesFromTargets();
	annoAiSyncListRowHighlight(_aiUndoHover.activeKey || _aiUndoHover.listKey);
	annoAiUpdateSelectedRing();
	annoAiApplySelectionDim();
}

function annoAiHoverUndoTarget(kind, index, fromList, needle) {
	var t = needle ? annoAiFindTargetByNeedle(kind, needle) : null;
	if (!t) t = annoAiFindUndoTarget(kind, index);
	if (!t) {
		if (fromList) {
			_aiUndoHover.listKey = "";
			annoAiSetActiveUndoHover(null, false);
		}
		return null;
	}
	if (fromList) _aiUndoHover.listKey = t.key;
	annoAiSetActiveUndoHover(t, !!fromList);
	return t;
}

function annoAiUndoHoveredBox() {
	var t = null, key;
	if (annoAiIsTriageOnly()) return 0;
	/* Live hover (image or list) wins; selection is only a fallback. */
	key = _aiUndoHover.activeKey || _aiUndoHover.listKey;
	if (key) t = annoAiFindUndoTarget(key.split(":")[0], key.split(":")[1]);
	if (!t) t = annoAiResolveSelectedTarget();
	if (!t && _aiUndoHover.selectedKey) {
		key = _aiUndoHover.selectedKey;
		t = annoAiFindUndoTarget(key.split(":")[0], key.split(":")[1]);
	}
	if (!t) return 0;
	return annoAiRunUndoForTarget(t);
}

function annoAiBindFrameBoxRowHover(row, kind, index, needle) {
	row._aiKind = kind;
	row._aiNeedle = needle ? annoAiCloneNeedle(needle) : null;
	row.addEventListener("mouseenter", function () {
		var k = row.getAttribute("data-ai-undo") || row._aiKind || kind;
		var idx = row.getAttribute("data-ai-index");
		annoAiHoverUndoTarget(k, idx != null ? idx : index, true, row._aiNeedle);
	});
	row.addEventListener("mouseleave", function () {
		var sel = annoAiResolveSelectedTarget();
		if (sel || _aiUndoHover.selectedNeedle) {
			_aiUndoHover.listKey = (sel && sel.key) || _aiUndoHover.selectedKey || "";
			annoAiSetActiveUndoHover(sel, true);
			return;
		}
		_aiUndoHover.listKey = "";
		annoAiScheduleClearHoverUndo();
	});
	row.addEventListener("click", function (ev) {
		if (ev.target && ev.target.closest && ev.target.closest(".ai-box-undo-btn")) return;
		ev.preventDefault();
		var k = row.getAttribute("data-ai-undo") || row._aiKind || kind;
		var idx = row.getAttribute("data-ai-index");
		annoAiSelectUndoTarget(k, idx != null ? idx : index, {
			ensureInView: true,
			toggle: true,
			needle: row._aiNeedle
		});
	});
}

function annoAiAppendFrameBoxReason(main, reason) {
	var el;
	if (!reason) return;
	el = document.createElement("span");
	el.className = "ai-frame-box-reason";
	el.textContent = reason;
	el.title = reason;
	main.appendChild(el);
}

function annoAiBoardNeedleFromStoredAnn(ann, name, kind) {
	var sc, needle, geom;
	if (!ann) return null;
	sc = annoAiFrameDimScale(name, true);
	needle = {
		brand: ann.brand,
		tpoint: ann.tpoint,
		aiOriginalLabel: ann.aiOriginalLabel,
		aiReview: kind || ann.aiReview,
		aiReason: ann.aiReason
	};
	if (ann.startPoint && ann.diagPoint) {
		needle.startPoint = annoAiScalePoint(ann.startPoint, sc.sx, sc.sy) || ann.startPoint.slice();
		needle.diagPoint = annoAiScalePoint(ann.diagPoint, sc.sx, sc.sy) || ann.diagPoint.slice();
	}
	return needle;
}

function annoAiMakeUndoTarget(kind, index, needle) {
	return {
		key: annoAiUndoTargetKey(kind, index),
		kind: kind,
		index: index,
		needle: annoAiCloneNeedle(needle)
	};
}

function annoAiSigRoundCoord(n) {
	var v = Number(n);
	if (!isFinite(v)) return "0";
	/* Tenths — stable across autosave float noise, still distinguishes boxes. */
	return String(Math.round(v * 10) / 10);
}

function annoAiSigGeom(ann) {
	if (!ann || !ann.startPoint || !ann.diagPoint) return "";
	return [
		annoAiSigRoundCoord(ann.startPoint[0]),
		annoAiSigRoundCoord(ann.startPoint[1]),
		annoAiSigRoundCoord(ann.diagPoint[0]),
		annoAiSigRoundCoord(ann.diagPoint[1])
	].join(",");
}

function annoAiFrameBoxListSignature(name) {
	var anns, deleted, i, ann, item, parts, reason, geom, bw, bh;
	parts = [];
	bw = (typeof imWidth === "number" && imWidth > 0) ? Math.round(imWidth) : 0;
	bh = (typeof imHeight === "number" && imHeight > 0) ? Math.round(imHeight) : 0;
	parts.push("dim|" + bw + "x" + bh);
	anns = annoAiFrameAnnotations(name);
	for (i = 0; i < anns.length; i++) {
		ann = anns[i];
		if (annoAiIsRelabelAnn(ann)) {
			parts.push("r|" + i + "|" + String(ann.aiOriginalLabel || "") + "|" + annoAiLabelOf(ann) + "|" + String(ann.aiReason || "") + "|" + annoAiSigGeom(ann));
		} else if (annoAiIsAddedAnn(ann)) {
			parts.push("a|" + i + "|" + annoAiLabelOf(ann) + "|" + String(ann.aiReason || "") + "|" + annoAiSigGeom(ann));
		}
	}
	deleted = annoAiFrameDeleted(name);
	for (i = 0; i < deleted.length; i++) {
		item = deleted[i];
		reason = item && (item.aiReason || item.reason) ? String(item.aiReason || item.reason) : "";
		geom = annoAiSigGeom(item);
		parts.push("d|" + i + "|" + annoAiLabelOf(item) + "|" + reason + "|" + geom);
	}
	return parts.join("\n");
}

function annoAiRowUndoClick(kind, index, rowNeedle) {
	var t = rowNeedle ? annoAiFindTargetByNeedle(kind, rowNeedle) : null;
	if (!t) t = annoAiFindUndoTarget(kind, index);
	if (!t) t = annoAiMakeUndoTarget(kind, index, rowNeedle);
	if (!t.needle && rowNeedle) t.needle = annoAiCloneNeedle(rowNeedle);
	annoAiBlurPanelFocus();
	return annoAiRunUndoForTarget(t);
}

function paintAiFrameBoxList() {
	var el, name, anns, deleted, i, ann, item, row, main, label, btn, from, to, reason, nRows, needle, geom;
	var sig, scrollTop;
	annoAiOnFrameMaybeChanged();
	el = ensureAiFrameBoxListEl();
	if (!el) return;
	name = (typeof imName !== "undefined") ? imName : "";
	if (!name || !annoAiHasAny() || annoAiIsTriageOnly() || !annoAiFrameHasUndoable(name)) {
		el.innerHTML = "";
		el.hidden = true;
		_aiFrameListSig = "";
		_aiFrameListName = name || "";
		_aiUndoHover.selectedKey = "";
		_aiUndoHover.selectedKind = "";
		_aiUndoHover.selectedNeedle = null;
		_aiUndoHover.selectedFrame = "";
		paintAiBoxUndoLayer();
		return;
	}
	sig = annoAiFrameBoxListSignature(name);
	if (_aiFrameListName === name && _aiFrameListSig === sig && el.childNodes.length) {
		/* Autosave tick with identical list — keep DOM/scroll/hover intact. */
		paintAiBoxUndoLayer();
		if (_aiUndoHover.selectedNeedle || _aiUndoHover.selectedKey) {
			annoAiSyncListRowHighlight(_aiUndoHover.selectedKey);
			annoAiUpdateSelectedRing();
			annoAiApplySelectionDim();
		}
		return;
	}
	scrollTop = el.scrollTop || 0;
	el.innerHTML = "";
	nRows = 0;
	anns = annoAiFrameAnnotations(name);
	for (i = 0; i < anns.length; i++) {
		ann = anns[i];
		if (!annoAiIsRelabelAnn(ann)) continue;
		from = String(ann.aiOriginalLabel || "").trim();
		to = annoAiLabelOf(ann);
		reason = ann.aiReason ? String(ann.aiReason) : "";
		needle = annoAiBoardNeedleFromStoredAnn(ann, name, "relabel");
		row = document.createElement("div");
		row.className = "ai-frame-box-row ai-frame-box-relabel";
		row.setAttribute("data-ai-undo", "relabel");
		row.setAttribute("data-ai-index", String(i));
		main = document.createElement("div");
		main.className = "ai-frame-box-main";
		label = document.createElement("span");
		label.className = "ai-frame-box-label";
		label.textContent = from + " → " + to;
		label.title = "Relabel: " + from + " → " + to;
		main.appendChild(label);
		annoAiAppendFrameBoxReason(main, reason);
		btn = document.createElement("button");
		btn.type = "button";
		btn.className = "ai-box-undo-btn ai-frame-box-undo";
		btn.textContent = "↩";
		btn.title = "Επαναφορά σε: " + from + annoAiUndoShortcutHint();
		btn.setAttribute("aria-label", btn.title);
		btn.setAttribute("data-ai-undo", "relabel");
		btn.setAttribute("data-ai-index", String(i));
		btn.addEventListener("click", function (ev) {
			ev.preventDefault();
			ev.stopPropagation();
			/* Live row from the clicked button — never the shared loop `row` binding. */
			var r = (ev.currentTarget && ev.currentTarget.closest)
				? ev.currentTarget.closest(".ai-frame-box-row")
				: null;
			if (!r) return;
			var k = r.getAttribute("data-ai-undo") || "relabel";
			var idx = Number(r.getAttribute("data-ai-index"));
			annoAiRowUndoClick(k, idx, r._aiNeedle);
		});
		annoAiBindFrameBoxRowHover(row, "relabel", i, needle);
		row.appendChild(main);
		row.appendChild(btn);
		el.appendChild(row);
		nRows++;
	}
	for (i = 0; i < anns.length; i++) {
		ann = anns[i];
		if (!annoAiIsAddedAnn(ann)) continue;
		reason = ann.aiReason ? String(ann.aiReason) : "";
		needle = annoAiBoardNeedleFromStoredAnn(ann, name, "added");
		row = document.createElement("div");
		row.className = "ai-frame-box-row ai-frame-box-added";
		row.setAttribute("data-ai-undo", "added");
		row.setAttribute("data-ai-index", String(i));
		main = document.createElement("div");
		main.className = "ai-frame-box-main";
		label = document.createElement("span");
		label.className = "ai-frame-box-label";
		label.textContent = "AI + " + (annoAiLabelOf(ann) || "(χωρίς ετικέτα)");
		label.title = reason ? ("Gemini added: " + reason) : "Gemini-proposed box";
		main.appendChild(label);
		annoAiAppendFrameBoxReason(main, reason);
		btn = document.createElement("button");
		btn.type = "button";
		btn.className = "ai-box-undo-btn ai-frame-box-undo ai-box-added-undo";
		btn.textContent = "↩";
		btn.title = (reason
			? ("Αφαίρεση Gemini box (" + reason + ")")
			: ("Αφαίρεση Gemini box: " + (annoAiLabelOf(ann) || ""))) + annoAiUndoShortcutHint();
		btn.setAttribute("aria-label", btn.title);
		btn.setAttribute("data-ai-undo", "added");
		btn.setAttribute("data-ai-index", String(i));
		btn.addEventListener("click", function (ev) {
			ev.preventDefault();
			ev.stopPropagation();
			var r = (ev.currentTarget && ev.currentTarget.closest)
				? ev.currentTarget.closest(".ai-frame-box-row")
				: null;
			if (!r) return;
			var k = r.getAttribute("data-ai-undo") || "added";
			var idx = Number(r.getAttribute("data-ai-index"));
			annoAiRowUndoClick(k, idx, r._aiNeedle);
		});
		annoAiBindFrameBoxRowHover(row, "added", i, needle);
		row.appendChild(main);
		row.appendChild(btn);
		el.appendChild(row);
		nRows++;
	}
	deleted = annoAiFrameDeleted(name);
	for (i = 0; i < deleted.length; i++) {
		item = deleted[i];
		reason = item && (item.aiReason || item.reason) ? String(item.aiReason || item.reason) : "";
		geom = annoAiDeletedBoardGeom(item, name);
		needle = {
			brand: item.brand,
			tpoint: item.tpoint,
			aiReview: "deleted"
		};
		if (geom) {
			needle.startPoint = geom.startPoint.slice ? geom.startPoint.slice() : geom.startPoint;
			needle.diagPoint = geom.diagPoint.slice ? geom.diagPoint.slice() : geom.diagPoint;
		}
		row = document.createElement("div");
		row.className = "ai-frame-box-row ai-frame-box-deleted";
		row.setAttribute("data-ai-undo", "deleted");
		row.setAttribute("data-ai-index", String(i));
		main = document.createElement("div");
		main.className = "ai-frame-box-main";
		label = document.createElement("span");
		label.className = "ai-frame-box-label";
		label.textContent = annoAiLabelOf(item) || "(χωρίς ετικέτα)";
		label.title = reason ? ("AI διαγραφή: " + reason) : "AI διαγραφή";
		main.appendChild(label);
		annoAiAppendFrameBoxReason(main, reason);
		btn = document.createElement("button");
		btn.type = "button";
		btn.className = "ai-box-undo-btn ai-frame-box-undo ai-box-restore-btn";
		btn.textContent = "↩";
		btn.title = "Επαναφορά διαγραμμένου: " + (annoAiLabelOf(item) || "") + annoAiUndoShortcutHint();
		btn.setAttribute("aria-label", btn.title);
		btn.setAttribute("data-ai-undo", "deleted");
		btn.setAttribute("data-ai-index", String(i));
		btn.addEventListener("click", function (ev) {
			ev.preventDefault();
			ev.stopPropagation();
			var r = (ev.currentTarget && ev.currentTarget.closest)
				? ev.currentTarget.closest(".ai-frame-box-row")
				: null;
			if (!r) return;
			var k = r.getAttribute("data-ai-undo") || "deleted";
			var idx = Number(r.getAttribute("data-ai-index"));
			annoAiRowUndoClick(k, idx, r._aiNeedle);
		});
		annoAiBindFrameBoxRowHover(row, "deleted", i, needle);
		row.appendChild(main);
		row.appendChild(btn);
		el.appendChild(row);
		nRows++;
	}
	el.hidden = nRows === 0;
	_aiFrameListSig = sig;
	_aiFrameListName = name;
	try { el.scrollTop = scrollTop; } catch (eScroll) {}
	paintAiBoxUndoLayer();
	if (_aiUndoHover.selectedNeedle || _aiUndoHover.selectedKey) {
		annoAiSyncListRowHighlight(_aiUndoHover.selectedKey);
		annoAiUpdateSelectedRing();
		annoAiApplySelectionDim();
	}
}

function syncAiUndoToolbar() {
	var actions = document.querySelector("#aiReviewPanelBody .ai-review-panel-actions");
	var wrap = document.getElementById("aiReviewWrap");
	var head = document.querySelector("#aiReviewPanelBody .ai-review-panel-head");
	var btn = document.getElementById("aiUndoBtn");
	var frameBtn = document.getElementById("aiUndoFrameBtn");
	var markBtn = document.getElementById("aiMarkOkBtn");
	var n, has, frameHas, triage, host;
	has = annoAiHasAny();
	triage = annoAiIsTriageOnly();
	n = triage ? 0 : annoAiChangeCount();
	ensureAiReviewPanelEl();
	host = actions || wrap;
	if (wrap && head && wrap.parentNode !== head) head.appendChild(wrap);
	if (!btn && host && typeof host.appendChild === "function") {
		btn = document.createElement("button");
		btn.type = "button";
		btn.id = "aiUndoBtn";
		btn.className = "ai-undo-btn";
		btn.hidden = true;
		host.appendChild(btn);
	} else if (btn && actions && btn.parentNode !== actions) {
		actions.appendChild(btn);
	}
	if (!frameBtn && host && typeof host.appendChild === "function") {
		frameBtn = document.createElement("button");
		frameBtn.type = "button";
		frameBtn.id = "aiUndoFrameBtn";
		frameBtn.className = "ai-undo-frame-btn";
		frameBtn.hidden = true;
		frameBtn.textContent = "Αναίρεση αλλαγών frame";
		host.appendChild(frameBtn);
	} else if (frameBtn && actions && frameBtn.parentNode !== actions) {
		actions.insertBefore(frameBtn, actions.firstChild);
	}
	if (markBtn && actions && markBtn.parentNode !== actions) actions.appendChild(markBtn);
	if (btn) {
		btn.hidden = triage || !(has && n > 0);
		btn.textContent = "Αναίρεση AI (" + n + ")";
		btn.title = "Αναίρεση relabel / επαναφορά διαγραφών AI";
	}
	frameHas = !!(!triage && has && typeof imName !== "undefined" && imName && annoAiFrameHasUndoable(imName));
	if (frameBtn) {
		frameBtn.hidden = !frameHas;
		frameBtn.title = "Αναίρεση όλων των AI αλλαγών στο τρέχον καρέ";
	}
}

function syncAiReviewUi() {
	var wrap = document.getElementById("aiReviewWrap");
	var btn = document.getElementById("aiMarkOkBtn");
	var counts, has, noTrain, prevPanel, nextPanel;
	has = annoAiHasAny();
	counts = annoAiCounts();
	ensureAiReviewPanelEl();
	prevPanel = annoAiReviewPanelWidth();
	syncAiReviewPanelChrome();
	if (wrap) wrap.hidden = !has;
	if (btn) {
		noTrain = !!(window.AnnoNoTraining && window.AnnoNoTraining());
		btn.hidden = !has;
		btn.disabled = !!noTrain;
		btn.title = noTrain
			? "Δεν διαθέσιμο με «Χωρίς εκπαίδευση»"
			: "Στέλνει όλα τα auto_ok καρέ ως reviewed στον trainer";
	}
	syncAiReviewFilterButtons(counts);
	syncAiUndoToolbar();
	paintFrameAiBadge();
	paintAiFrameBoxList();
	nextPanel = annoAiReviewPanelWidth();
	/* Panel appearance/collapse changes free width — refit so the image stays clear. */
	if (prevPanel !== nextPanel && !window.__aiPanelRefitLock &&
		typeof refitLoadedBoard === "function" && typeof brd !== "undefined" && brd && brd.renderer && !imReadFlag) {
		window.__aiPanelRefitLock = true;
		try { refitLoadedBoard(); } catch (eRefit) {}
		window.__aiPanelRefitLock = false;
	}
	annoAiRepositionOverlays();
}

function jumpToAiFilteredIfNeeded() {
	var idx;
	if (!annoAiFilterEnabled() || !(brd && brd.renderer) || imReadFlag) return;
	if (typeof imName === "undefined" || !imName) return;
	if (framePassesAiFilter(imName)) return;
	idx = firstComboIndex();
	if (idx < 0 || idx === imIndex) return;
	imReadFlag = !0;
	loadImg(idx);
}

function bindAiReviewUi() {
	var root = document.getElementById("aiReviewFilter");
	var btn = document.getElementById("aiMarkOkBtn");
	var undoBtn, frameBtn;
	if (root && !root._aiBound) {
		annoAiSetFilter(ANNO_AI_FILTER_NEEDS);
		root.addEventListener("click", function (ev) {
			var t = ev.target;
			var mode;
			while (t && t !== root && !(t.getAttribute && t.getAttribute("data-ai-filter"))) t = t.parentNode;
			if (!t || t === root) return;
			mode = t.getAttribute("data-ai-filter");
			if (!mode) return;
			ev.preventDefault();
			annoAiSetFilter(mode);
			syncAiReviewUi();
			jumpToAiFilteredIfNeeded();
			annoAiBlurPanelFocus();
		});
		root._aiBound = true;
	}
	if (btn && !btn._aiBound) {
		btn.addEventListener("click", function () {
			var names, n;
			annoAiBlurPanelFocus();
			if (window.AnnoNoTraining && window.AnnoNoTraining()) {
				new Noty({ type: "warning", theme: "mint", layout: "topRight", text: "ενεργό «Χωρίς εκπαίδευση»", timeout: 1600 }).show();
				return;
			}
			names = annoAiAutoOkNames();
			n = names.length;
			if (!n) {
				new Noty({ type: "warning", theme: "mint", layout: "topRight", text: "δεν υπάρχουν auto_ok καρέ", timeout: 1600 }).show();
				return;
			}
			if (window.AnnoSync && AnnoSync.markReviewed) {
				AnnoSync.markReviewed(names);
			} else {
				new Noty({ type: "warning", theme: "mint", layout: "topRight", text: "σύνδεσε Ζωντανά ή Server για sync", timeout: 2000 }).show();
				return;
			}
			new Noty({ type: "success", theme: "mint", layout: "topRight", text: "AI OK → reviewed: " + n, timeout: 2000 }).show();
		});
		btn._aiBound = true;
	}
	syncAiUndoToolbar();
	undoBtn = document.getElementById("aiUndoBtn");
	frameBtn = document.getElementById("aiUndoFrameBtn");
	if (undoBtn && !undoBtn._aiBound) {
		undoBtn.addEventListener("click", function (ev) {
			ev.preventDefault();
			annoAiBlurPanelFocus();
			annoAiOpenUndoModal();
		});
		undoBtn._aiBound = true;
	}
	if (frameBtn && !frameBtn._aiBound) {
		frameBtn.addEventListener("click", function (ev) {
			ev.preventDefault();
			annoAiBlurPanelFocus();
			var n = annoAiUndoFrame(imName);
			if (typeof Noty === "function") {
				new Noty({
					type: n ? "success" : "warning",
					theme: "mint",
					layout: "topRight",
					text: n ? ("αναιρέθηκαν στο καρέ: " + n) : "δεν υπάρχουν AI αλλαγές στο καρέ",
					timeout: 1600
				}).show();
			}
		});
		frameBtn._aiBound = true;
	}
	ensureAiReasonHintEls();
	ensureAiUndoModalEls();
	syncAiReviewUi();
}

window.AnnoAi = {
	clear: annoAiClear,
	ingest: annoAiIngestImages,
	of: annoAiOf,
	hasAny: annoAiHasAny,
	counts: annoAiCounts,
	bucket: annoAiBucket,
	autoOkNames: annoAiAutoOkNames,
	filterEnabled: annoAiFilterEnabled,
	getFilter: annoAiGetFilter,
	setFilter: function (mode) { annoAiSetFilter(mode); syncAiReviewUi(); jumpToAiFilteredIfNeeded(); },
	passes: framePassesAiFilter,
	attach: annoAiAttachAll,
	apply: annoAiApplyToEntry,
	syncUi: syncAiReviewUi,
	paintBadge: paintFrameAiBadge,
	paintHint: paintFrameAiReasonHint,
	hintVisible: annoAiHintVisiblePref,
	setHintVisible: function (on) { annoAiSetHintVisiblePref(!!on); paintFrameAiReasonHint(); },
	isTriageOnly: annoAiIsTriageOnly,
	setTriageOnly: annoAiSetTriageOnly,
	formatTriageReason: annoAiFormatTriageReasonHint,
	normalizeReview: annoAiNormalizeReview,
	needsAttention: boxNeedsAiAttention,
	applyBoxStyle: applyAiReviewStyle,
	jumpIfNeeded: jumpToAiFilteredIfNeeded,
	normalizeDeleted: annoAiNormalizeDeleted,
	frameDeleted: annoAiFrameDeleted,
	setFrameDeleted: annoAiSetFrameDeleted,
	changeCount: annoAiChangeCount,
	collectChanges: annoAiCollectChanges,
	frameHasUndoable: annoAiFrameHasUndoable,
	undoFrame: annoAiUndoFrame,
	undoRelabelPair: annoAiUndoRelabelPair,
	undoDeletedLabel: annoAiUndoDeletedLabel,
	undoAll: annoAiUndoAllChanges,
	undoOneBoxRelabel: annoAiUndoOneBoxRelabel,
	restoreOneDeleted: annoAiRestoreOneDeleted,
	removeOneAdded: annoAiRemoveOneAdded,
	undoBoardRelabel: annoAiUndoBoardRelabel,
	undoBoardAdded: annoAiUndoBoardAdded,
	undoAddedLabel: annoAiUndoAddedLabel,
	undoAllAdded: annoAiUndoAllAdded,
	undoLastBulk: annoAiUndoLastBulkRemoval,
	hasLastBulk: annoAiHasLastBulkRemoval,
	countAddedPending: annoAiCountAddedPending,
	boxSizePx: annoAiBoxSizePx,
	isFrameAccepted: annoAiIsFrameAccepted,
	markFrameAccepted: annoAiMarkFrameAccepted,
	missingLabel: annoAiMissingLabel,
	findRelabelIndex: annoAiFindRelabelIndex,
	findDeletedIndex: annoAiFindDeletedIndex,
	findAddedIndex: annoAiFindAddedIndex,
	isAddedAnn: annoAiIsAddedAnn,
	rebuildMeta: annoAiRebuildFrameMeta,
	paintBoxList: paintAiFrameBoxList,
	paintBoxUndoLayer: paintAiBoxUndoLayer,
	hoverUndoTarget: annoAiHoverUndoTarget,
	undoHoveredBox: annoAiUndoHoveredBox,
	undoTargets: function () { return _aiUndoHover.targets.slice(); },
	selectUndoTarget: annoAiSelectUndoTarget,
	clearUndoSelection: annoAiClearUndoSelection,
	ensureTargetInView: annoAiEnsureTargetInView,
	findTargetByNeedle: annoAiFindTargetByNeedle,
	runUndoForTarget: annoAiRunUndoForTarget,
	panelWidth: annoAiReviewPanelWidth,
	openUndoModal: annoAiOpenUndoModal,
	closeUndoModal: annoAiCloseUndoModal
};
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bindAiReviewUi);
else bindAiReviewUi();

function uniqueArr(list) {
    var result = [];
    $.each(list, function(i, e) {
        if ($.inArray(e, result) == -1) result.push(e);
    });
    return result;
}

function checkConnsChanges(){	//NOT USED
	if ( Object.keys(allAnnotations.images).length>0 ){	//AN YPARXOUN ANNO STI MNHMH
		for ( x in allAnnotations.images ){	// ΓΙΑ ΚΑΘΕ ΕΙΚΟΝΑ ΜΕ ΑΝΝΟ
			var thisannos = allAnnotations.images[x].annotations;
			for ( y in thisannos ) {	// ΓΙΑ ΚΑΘΕ ΑΝΝΟ ΤΗΣ ΕΙΚΟΝΑΣ
				if ( jQuery.inArray( thisannos[y].group, prefs.groups )<0 ){	// ΑΝ ΔΕΝ ΥΠΑΡΧΕΙ ΤΟ ΓΚΡΟΥΠ ΤΟΥ ΑΝΝΟ ΣΤΑ PREFS
					for ( conn in prefs.conns ) {
						if ( prefs.conns[conn].brand == thisannos[y].brand ){ 
							thisannos[y].group = prefs.conns[conn].group ;
						}
					}
				}
				if ( jQuery.inArray( thisannos[y].brand, prefs.brand )<0 ){	// ΑΝ ΔΕΝ ΥΠΑΡΧΕΙ ΤΟ ΓΚΡΟΥΠ ΤΟΥ ΑΝΝΟ ΣΤΑ PREFS
					for ( conn in prefs.conns ) {
						if ( prefs.conns[conn].brand == thisannos[y].brand ){ 
							thisannos[y].group = prefs.conns[conn].group ;
						}
					}
				}
			}
		}
	}
}

function clearProjectPrefsSelection() {
    document.getElementById("projectName").innerHTML = "Load Project";
	document.getElementById("AnnotatorName").innerHTML = "Empty";
    document.getElementById("projectPrefs").value = "";
    document.getElementById("projectPrefsBox").value = "";
	$("#projectPrefsBox").attr('title', "");
    prefs = {
        projectName: "",
		AnnotatorName: "",
        groups: [],
		brands: [],
		tpoints: [],
        prefsFilename: "",
        imgFoldername: "",
		userAdds: {},
		conns: {},
		seelater: []
    };
    resetGUIAnnoInfo();
    $("#brands").html("")
}

function clearProjectFolderSelection() {
    document.getElementById("projectFolder").value = "";
    document.getElementById("projectFolderBox").value = "";
    $("#projectFolderBox").attr( 'title', "");
    if (brd && brd.renderer) try {
        JXG.JSXGraph.freeBoard(brd), document.getElementById("box").setAttribute("style", "width:900px;height:520px;"), resetImageObjectUrls(), imIndices = [], imAll = {}, im = void 0
    } catch (a) {
        console.log("Problem while initializing JSX board. Error: " + a.message)
    }
    $("#imageName").val("");
    hideClusterBar();
}

function disableGroups(){
	b = document.getElementById("brands");
	for(i=0;i<b.length;i++){	//disable brand groups selection
		if (b[i].className == "group" )  {
			b[i].disabled=true;
			$(b[i]).addClass("disabled")
		}
	}	
}

function brandsInit() {
	$("#brands ul li ul li").addClass("brand");
	$('#brands ul').sortable({disabled: true});	// MANDATORY FOR SORTABLE TO WORK : adds class "ui-sortable-handle"
	if (typeof applyBrandOrder === "function") applyBrandOrder();
	$("#brands ul li ul li").on("click", function(){
			if ( !$(this).hasClass('selected') ){
				$("#brands li").removeClass('selected');
				$(this).addClass('selected');
				
				fillTouchpoints( $("#brands li.brand.selected").attr('id') );
				if (typeof applyTpointOrder === "function") applyTpointOrder();
				tpointsInit();
			}
	})
	syncSoleBrand();
}

function tpointText(node) {
    var name = "";
    if (typeof node === "string") name = node;
    else if (node && node.jquery) name = node.first().text();
    else name = $("#tpoints ul li.selected").first().text();
    name = $.trim(name || "");
    var half = name.length / 2;
    if (half && half === Math.floor(half) && name.slice(0, half) === name.slice(half)) {
        var single = name.slice(0, half);
        if (prefs && prefs.tpoints && prefs.tpoints.indexOf(single) !== -1) return single;
    }
    return name;
}

function soleBrandConn() {
    var items = $("#brands ul li ul li.brand");
    if (items.length !== 1) return "";
    return items.first().attr("id") || "";
}

function soleLocationName(conn) {
    if (!conn || !prefs || !prefs.conns || !prefs.conns[conn]) return "";
    var tps = prefs.conns[conn].tpoints;
    if (!tps || tps.length !== 1) return "";
    return $.trim(tps[0] || "");
}

function resolveBrandConn() {
    var b = $("#brands ul li.brand.selected").attr("id");
    if (b) return b;
    return soleBrandConn();
}

function resolveTpoint() {
    var sel = tpointText();
    if (sel) return sel;
    var conn = resolveBrandConn();
    if (!conn) return "";
    var sole = soleLocationName(conn);
    if (sole) return sole;
    if (soleBrandConn()) {
        var picked = $("#tpoints ul li.selected").first();
        if (picked.length) return $.trim(picked.text() || "");
        var first = $("#tpoints ul li").first();
        if (first.length) return $.trim(first.text() || "");
    }
    return "";
}

function syncSoleBrand() {
    var id = soleBrandConn();
    if (!id) return;
    var el = $("#brands ul li ul li.brand").first();
    if (!$("#brands ul li.brand.selected").length) {
        $("#brands li").removeClass("selected");
        el.addClass("selected");
        fillTouchpoints(id);
        if (typeof applyTpointOrder === "function") applyTpointOrder();
        tpointsInit();
    }
}

function resetAfterHitsApplied() {
    $("#brands ul li").removeClass("selected");
    var sole = soleBrandConn();
    if (sole) {
        $("#brands ul li ul li.brand").first().addClass("selected");
        fillTouchpoints(sole);
        if (typeof applyTpointOrder === "function") applyTpointOrder();
        tpointsInit();
    } else {
        $("#tpoints ul").remove();
    }
}

function tpointsInit() {
	$('#tpoints ul').sortable({disabled: true});	// MANDATORY FOR SORTABLE TO WORK : adds class "ui-sortable-handle"
	if ( $("#tpoints ul li").length>0 && $("#tpoints ul li.selected").length==0 ) $("#tpoints ul li:first").addClass('selected')
	$("#tpoints ul li").on("click", function(){
		if ( !$(this).hasClass('selected') ){
			$("#tpoints li").removeClass('selected')
			$(this).addClass('selected')
		}
		if (typeof paintStickyMarks === "function") paintStickyMarks();
	});
	if (typeof paintStickyMarks === "function") paintStickyMarks();
}

function normLocName(name) {
	return $.trim(name || "").toLowerCase().replace(/\s+/g, " ");
}

function stickyStoreKey() {
	var root = "default";
	if (typeof prefs !== "undefined" && prefs) root = prefs.projectRoot || prefs.projectName || "default";
	return "annotool.carry." + root;
}

function stickyOverrides() {
	try {
		var raw = JSON.parse(localStorage.getItem(stickyStoreKey()) || "{}");
		return raw && typeof raw === "object" ? raw : {};
	} catch (e) {
		return {};
	}
}

function stickyDefault(name) {
	var n = normLocName(name), i;
	var keys = ["grass sign", "pitch painting", "perimeter board", "sightscreen", "boundary rope"];
	if (!n) return false;
	for (i = 0; i < keys.length; i++) if (n.indexOf(keys[i]) !== -1) return true;
	return false;
}

function isStickyLocation(name) {
	var n = normLocName(name);
	var over;
	if (!n) return true;
	over = stickyOverrides();
	if (Object.prototype.hasOwnProperty.call(over, n)) return !!over[n];
	return true;
}

function toggleStickyLocation(name) {
	var n = normLocName(name);
	var over, on;
	if (!n) return false;
	over = stickyOverrides();
	on = !isStickyLocation(name);
	over[n] = on;
	try { localStorage.setItem(stickyStoreKey(), JSON.stringify(over)); } catch (e) {}
	return on;
}

function renameStickyLocation(from, to) {
	var a = normLocName(from), b = normLocName(to), over;
	if (!a || !b || a === b) return;
	over = stickyOverrides();
	if (!Object.prototype.hasOwnProperty.call(over, a)) return;
	over[b] = over[a];
	delete over[a];
	try { localStorage.setItem(stickyStoreKey(), JSON.stringify(over)); } catch (e) {}
}

function paintStickyMarks() {
	var btn = document.getElementById("locSticky");
	var selected = $("#tpoints ul li.selected").first().text();
	$("#tpoints li").each(function () {
		$(this).toggleClass("loc-sticky", isStickyLocation($(this).text()));
	});
	if (btn) btn.classList.toggle("on", !!(selected && isStickyLocation(selected)));
}

function imageHasBoxes() {
	var i, poly;
	if (!brd || !brd.objectsList) return false;
	for (i = 0; i < brd.objectsList.length; i++) {
		poly = brd.objectsList[i];
		if (!poly || !poly.getType || poly.getType() !== "polygon" || poly._liveSuggest) continue;
		if (poly.getAttribute && poly.getAttribute("visible") === false) continue;
		return true;
	}
	return false;
}

function remapPastedLinkGroup(map, raw) {
	if (raw === undefined || raw === null) return "";
	var key = String(raw).trim();
	if (!key) return "";
	if (map[key]) return map[key];
	var used = {}, i, o, g;
	if (typeof brd !== "undefined" && brd && brd.objectsList) {
		for (i = 0; i < brd.objectsList.length; i++) {
			o = brd.objectsList[i];
			if (o && o.elType === "polygon" && !o._liveSuggest && o.annotation && o.annotation.linkGroup) {
				used[String(o.annotation.linkGroup)] = true;
			}
		}
	}
	for (g in map) if (map.hasOwnProperty(g)) used[map[g]] = true;
	var n = 1;
	while (used["L" + n]) n++;
	map[key] = "L" + n;
	return map[key];
}

function carryStickyBoxes(fromName) {
	var src, sx, sy, i, ann, x1, y1, x2, y2, poly, n, now;
	if (!fromName || fromName === imName || imageHasBoxes()) return;
	src = allAnnotations.images && allAnnotations.images[fromName];
	if (!src || !src.annotations || !src.annotations.length) return;
	sx = 1;
	sy = 1;
	if (src.width > 0 && src.height > 0 && imWidth > 0 && imHeight > 0) {
		sx = imWidth / src.width;
		sy = imHeight / src.height;
	}
	n = 0;
	now = new Date().toISOString();
	var made = [], linkMap = {};
	brd.suspendUpdate();
	for (i = 0; i < src.annotations.length; i++) {
		ann = src.annotations[i];
		if (!ann || !ann.startPoint || !ann.diagPoint || !isStickyLocation(ann.tpoint)) continue;
		x1 = ann.startPoint[0] * sx;
		y1 = ann.startPoint[1] * sy;
		x2 = ann.diagPoint[0] * sx;
		y2 = ann.diagPoint[1] * sy;
		if (Math.max(x1, x2) < 1 || Math.max(y1, y2) < 1 || Math.min(x1, x2) > imWidth || Math.min(y1, y2) > imHeight) continue;
		poly = createPolygon([x1, y1], [x2, y2]);
		poly.annotation = {
			group: ann.group || "",
			brand: ann.brand || "",
			tpoint: tpointText(ann.tpoint),
			hits: 1,
			timestamp: now,
			origin: "manual"
		};
		if (ann.linkGroup) poly.annotation.linkGroup = remapPastedLinkGroup(linkMap, ann.linkGroup);
		made.push(poly);
		n++;
	}
	brd.unsuspendUpdate();
	if (!n) return;
	beginPresetGrab(made, true);
	if (window.AnnoLive && AnnoLive.refresh) AnnoLive.refresh();
}

function fillTouchpoints(conn) {
    var b = $('#tpoints');
    if ( "" !== conn ) {
        $('#tpoints').html("");
		tpoints = prefs.conns[conn].tpoints;
        if (void 0 === tpoints) return console.log("Could not find brand name of annotation, possibly due to altered prefs file."), !1;
        i = 0;
		$('#tpoints').append('<ul></ul>')
        var seenTp = {};
        for (var c = tpoints.length; i < c; i++) {
            var d = tpoints[i];
            if (!d || seenTp[d]) continue;
            seenTp[d] = true;
			$('#tpoints ul').append(
				$("<li></li>")
				.attr("id",d)
				// .attr("value",a)
				.text(d)
			); 
        }
        1 == $('#tpoints ul li').length && $('#tpoints ul li:first').addClass('selected');
    } else {
		$('#tpoints li').length = 0
	}
	$("#tpoints li").on("click", function(){
		if (typeof paintStickyMarks === "function") paintStickyMarks();
	})
	if (typeof applyTpointOrder === "function") applyTpointOrder();
	if (typeof paintLocSwapMarks === "function") paintLocSwapMarks();
	if (typeof paintStickyMarks === "function") paintStickyMarks();
}



function initJSXBoard() {
    resetClusters();
    if ( 0 === $("#brands ul li").length || "" === prefs.prefsFilename){
		pendingFolderName = "";
		return prefs = {
			projectName: "",
			brands: [],
			seelater: [],
			prefsFilename: "",
			imgFoldername: ""
		};
		alert("You must first load a valid preferences file.");
		clearProjectFolderSelection(), !1;
	}
    if ("" !== document.getElementById("projectFolder").value) {
        if (brd && brd.renderer) try {
            JXG.JSXGraph.freeBoard(brd), 
			document.getElementById("box").setAttribute("style", "width:900px;height:520px;"), 
resetImageObjectUrls(),
imIndices = [],
imAll = {},
clusterGroups = null,
clusterOrder = [],
clustersOpened = {},
clusterCursor = {},
activeCluster = "",
			im = void 0
        } catch (a) {
            console.log("Problem while initializing JSX board. Error: " + a.message)
        }
        imList = document.getElementById("projectFolder").files;
        imAll = {};
        imIndices = [];
        resetClusters();
        var grouped = {}, groupNames = [], file, rel, parts, clusterName, baseName, gi, ki;
        for (var b = 0, c = imList.length; b < c; b++) {
            file = imList[b];
            if (!file.type || !file.type.match("image.*")) continue;
            rel = (file.webkitRelativePath || file.name).replace(/\\/g, "/");
            parts = rel.split("/");
            clusterName = parts.length > 2 ? parts.slice(1, -1).join("/") : "";
            baseName = file.name.split(".")[0];
            if (!grouped[clusterName]) {
                grouped[clusterName] = { files: {}, keys: [] };
                groupNames.push(clusterName);
            }
            if (!grouped[clusterName].files[baseName]) grouped[clusterName].keys.push(baseName);
            grouped[clusterName].files[baseName] = file;
        }
        groupNames.sort(alphanumCase);
        if (groupNames.length > 1) {
            clusterGroups = {};
            clusterOrder = [];
            for (gi = 0; gi < groupNames.length; gi++) {
                var label = groupNames[gi] || "ρίζα";
                var src = grouped[groupNames[gi]];
                var entry = { files: {}, keys: [] };
                src.keys.sort(alphanumCase);
                for (ki = 0; ki < src.keys.length; ki++) {
                    var fullKey = label + "/" + src.keys[ki];
                    entry.files[fullKey] = src.files[src.keys[ki]];
                    entry.keys.push(fullKey);
                }
                clusterGroups[label] = entry;
                clusterOrder.push(label);
            }
            clusterOrder.sort(alphanumCase);
            activeCluster = clusterOrder[0];
            clustersOpened[activeCluster] = true;
            imAll = clusterGroups[activeCluster].files;
            imIndices = clusterGroups[activeCluster].keys.slice();
            paintClusterBar();
        } else if (groupNames.length === 1) {
            var only = grouped[groupNames[0]];
            for (baseName in only.files) {
                if (!only.files.hasOwnProperty(baseName)) continue;
                imAll[baseName] = only.files[baseName];
                imIndices.push(baseName);
            }
            hideClusterBar();
        }
        allAnnotations.imageNum = imList.length ? countGrouped(grouped) : imIndices.length;
        imIndices.sort(alphanumCase);
        var nextProject = (clusterGroups && activeCluster) ? activeCluster : pendingFolderName;
        pendingFolderName = "";
        if (nextProject && window.AnnoSync && AnnoSync.noteProject) AnnoSync.noteProject(nextProject);
        imName = imIndices[0];
        prev_imName = imIndices[0];
        prev_imIndex = imIndex = 0;
        "" !== allAnnotations.currentImage && 
		(
		b = imIndices.indexOf(allAnnotations.currentImage), 
		-1 != b && (
			imName = allAnnotations.currentImage, 
			imIndex = b, 
			prev_imName = allAnnotations.currentImage, 
			prev_imIndex = b
			)
		)
    }
    brd = JXG.JSXGraph.initBoard("box", {
        boundingbox: [0, 0, 99, 99],
        keepaspectratio: !0,
        showCopyright: !1,
        showNavigation: !1,
        zoom: !0,
        pan: !0,
        registerEvents: !0
    });
    brd.highlightInfobox = function(a, b, d) {
        if ("point" == d.getType()){
            for (var c in d.childElements) if ("polygon" == brd.objects[c].getType()) {
				var poly = brd.objects[c], aiMark = "";
				group = poly.annotation.group;
				a = poly.annotation.brand;
				b = poly.annotation.tpoint;
				d = poly.annotation.hits;
				if (boxNeedsAiAttention(poly)) {
					aiMark = ' <span style="color:#a15c12;font-weight:700;">· AI</span>';
				}
				if ("" == a && "" == b) {
					a = "NULL";
					this.infobox.setText('<span style="color:white;font-weight:bold">' + a + "</span>" + aiMark);
					this.infobox.rendNode.style.backgroundColor = "red";
					this.infobox.rendNode.style.padding = "2px";
				} else {
					a = a + " :: " + b;
					this.infobox.setText('<span style="color:black;font-size:14px;">' + a + "</span>" + aiMark);
					this.infobox.rendNode.style.backgroundColor = "#eee";
					this.infobox.rendNode.style.padding = "2px";
				}
				this.infobox.rendNode.style.border = "solid white 1px";
				this.infobox.rendNode.style.borderRadius = "2px";
			}
		}
    };
    if (imReadFlag) return !1;
    imReadFlag = !0;
    loadImg(imIndex);
    brd.on("down", function(a) {
        brd.removeObject(brd.infobox);
        brd.off("up");
        brd.off("move");
        brd.off("over");
        brd.off("update");
        var b = brd.getUsrCoordsOfMouse(a);
        a = brd.getAllUnderMouse(a);
        var d = a[1].elType,
            c, e = null;
        /* Groups are only needed while dragging an existing box. Creating one on
           every down (including empty-canvas draws) left dead entries in brd.groups
           forever — JSXGraph ungroup() does not delete them — so board updates
           slowed across a long session. */
        if ("segment" == d || "polygon" == d) e = brd.create("group", []);
        if ("segment" == d) {
            var v = brd.create("point", b, {
                visible: !1,
                size: 1,
                strokeColor: "#009900",
                fillColor: "#CC0000",
                showinfobox: !1,
                name: "",
                withLabel: !1
            });
            c = a[1].parentPolygon;
            var z = !1,
                p = [];
            if (-1 != highlighted.indexOf(c))
                for (var n = 0, r = highlighted.length; n < r; n++) {
                    var q = highlighted[n],
                        l;
                    if (boxIsLocked(q)) continue;
                    for (l in q.ancestors) q.ancestors.hasOwnProperty(l) && p.push(q.ancestors[l])
                } else
                    for (l in c.ancestors) c.ancestors.hasOwnProperty(l) &&
                        p.push(c.ancestors[l]);
            brd.renderer.highlight(c);
            n = c.ancestors[c.getParents()[0]];
            c.getParents();
            var A = 0;
            brd.on("move", function(a) {
                if (boxIsLocked(c)) return;
                z = !0;
                a = brd.getUsrCoordsOfMouse(a);
                e.addPoints(p);
                e.addPoint(v);
                v.moveTo(a)
            });
			brd.on("up", function(a) {
                brd.off("move");
                brd.suspendUpdate();
                disposeBoardGroup(e);
                brd.removeObject(v);
				
				!z || 8 > A ? (
						!1 == y && !1 == ctrlPressed && dehighlightAllObj(), 
						highlighted.push(brd, c), 
						brd.removeObject(brd.infobox), 
						brd.initInfobox(), 
						brd.updateInfobox(c.ancestors[Object.keys(c.ancestors)[3]]), 
						a = c.ancestors[Object.keys(c.ancestors)[0]],
						a.setAttribute({ size: 8 }),
						noteBoxTap(c)
					) : 
					checkPolyCoords(c) ? removePolygon(c) : ( 
						brd.removeObject(brd.infobox), 
						brd.initInfobox(), 
						brd.updateInfobox( c.ancestors[Object.keys(c.ancestors)[3]] ), 
						a = c.ancestors[Object.keys(c.ancestors)[0]], 
						a.setAttribute({ size: 8 })
					);
                brd.unsuspendUpdate()
            })
        }
        if ("polygon" == d) {
            c = a[1];
            var z = !1,
                v = brd.create("point", b, {
                    visible: !1,
                    size: 1,
                    strokeColor: "yellow",
                    fillColor: "yellow",
                    showinfobox: !1,
                    name: "",
                    withLabel: !1
                }),
                p = [],
                y = !1;
            if (-1 != highlighted.indexOf(c))
                for (y = !0, n = 0, r = highlighted.length; n < r; n++) {
                    q = highlighted[n];
                    if (boxIsLocked(q)) continue;
                    for (l in q.ancestors) q.ancestors.hasOwnProperty(l) && p.push(q.ancestors[l]);
                }
            else
                for (l in c.ancestors) c.ancestors.hasOwnProperty(l) && p.push(c.ancestors[l]);
            brd.renderer.highlight(c);
            n = c.ancestors[c.getParents()[0]];
            c.getParents();
            n.setAttribute({
                size: 2
            });
            A = 0;
            brd.on("move", function(a) {
                if (boxIsLocked(c)) return;
                A++;
                z = !0;
                a = brd.getUsrCoordsOfMouse(a);
                e.addPoints(p);
                e.addPoint(v);
                v.moveTo(a)
            });
            brd.on("up", function(a) {
                brd.off("move");
                brd.suspendUpdate();
                disposeBoardGroup(e);
                brd.removeObject(v);
                !z || 8 > A ? (!1 == y && !1 == ctrlPressed && dehighlightAllObj(),
                    highlighted.push(brd, c), brd.removeObject(brd.infobox), brd.initInfobox(), brd.updateInfobox(c.ancestors[Object.keys(c.ancestors)[3]]), a = c.ancestors[Object.keys(c.ancestors)[0]], a.setAttribute({
                        size: 8
                    }), noteBoxTap(c)) : checkPolyCoords(c) ? removePolygon(c) : (brd.removeObject(brd.infobox), brd.initInfobox(), brd.updateInfobox(c.ancestors[Object.keys(c.ancestors)[3]]), a = c.ancestors[Object.keys(c.ancestors)[0]], a.setAttribute({
                    size: 8
                }));
                brd.unsuspendUpdate()
            })
        }
        if ("point" == d) brd.on("up", function(a) {
            brd.removeObject(brd.infobox);
            brd.initInfobox()
        });
        if (void 0 === d || "image" === d) {
		   // NEW BOX
            var s = brd.create("point", b, {	//top left circle border  
                    size: 2, 
					strokeColor: "green", 
					fillColor: "red",
                    showinfobox: !1,
                    name: "",
                    withLabel: !1
                }),
                w = brd.create("point", b, {	//bottom right circle border
                    size: 2, 
					strokeColor: "green", 
					fillColor: "none",
                    showinfobox: !1,
                    name: "",
                    withLabel: !1
                }),
                u = brd.create("point", [function() {	//bottom left circle border
                    return s.X()
                }, function() {
                    return w.Y()
                }], {
					size: 2, 
					strokeColor: "green", 
					fillColor: "none",
                    showinfobox: !1,
                    name: "",
                    withLabel: !1
                }),
                x = brd.create("point", [function() {	//top right circle border
                    return w.X()
                }, function() {
                    return s.Y()
                }], {
					size: 2, 
					strokeColor: "green", 
					fillColor: "none",
                    showinfobox: !1,
                    name: "",
                    withLabel: !1
                }),
                t = brd.create("polygon", [s, u, w, x], {	//4 square lines
                    name: "",
                    withLabel: !1,
                    hasInnerPoints: !0,
                    fillColor: "none",
                    highlightFillColor: mouseoverfillcolor,
                    borders: {
                        strokeWidth: 2,
                        fillColor: "white",
						strokeColor: boxborder,
                        highlightStrokeColor: highlightstrokecolor				   
                    }
                });
            t.annotation = {
				group: "",
                brand: "",
                tpoint: "",
                hits: 0,
                timestamp: new Date().toISOString(),
                origin: "manual"
            };
			dehighlightAllObj();
			// NEW BOX END
            for (var B in t.borders) t.borders[B].visProp.highlight = !1;
            brd.on("move", function(a) {
                a = brd.getUsrCoordsOfMouse(a);
                w.moveTo(a)
            });
            brd.on("up", function(a) {
                brd.off("move");
                nullAnnoFlag++;
				hasNull=1;				  
                brd.initInfobox();
                if (checkPolyCoords(t)) removePolygon(t);
                else {
                    var b = [s.X(), w.X(), u.X(), x.X()],
                        c = [s.Y(), w.Y(), u.Y(), x.Y()];
                    a = Math.max.apply(Math, b);
                    var b = Math.min.apply(Math, b),
                        d = Math.max.apply(Math, c),
                        c = Math.min.apply(Math, c);
                    brd.suspendUpdate();
                    s.moveTo([b, c]);
                    w.moveTo([a, d]);
                    u.setAttribute({
                        showinfobox: !0
                    });
                    x.setAttribute({
                        showinfobox: !0
                    });
                    highlighted.push(brd, t);
                    t.on("move", function(a) {
                        s.setAttribute({
                            size: 8
                        });
                        brd.renderer.highlight(this);
                        brd.updateInfobox(x)
                    });
                    t.on("out", function(a) {
                        s.setAttribute({
                            size: 2
                        })
                    });
                    s.on("move", function(a) {
                        this.setAttribute({
                            size: 8
                        })
                    });
                    s.on("out", function(a) {
                        this.setAttribute({
                            size: 2
                        })
                    });
                    s.on("down", function(a) {
                        s.on("up", function(a) {
                            removePolygon(t)
                        })
                    });
                    w.on("down", function(a) {
                        w.on("up", function(a) {
                            checkPolyCoords(t) || (brd.removeObject(brd.infobox), brd.initInfobox(), brd.updateInfobox(t.ancestors[Object.keys(t.ancestors)[3]]), s.setAttribute({
                                size: 8
                            }))
                        })
                    });
                    brd.unsuspendUpdate();
                    brd.updateInfobox(x);
                    if (window.AnnoSuggest) AnnoSuggest.offer(t);
                }
            })
        }
    });
    autosaveTimer = setInterval(function() {
        var t0 = performance.now(), wrote = false, raw;
        storeAnnotationImg();
        if (allAnnotationsDirty) {
            try {
                raw = JSON.stringify(allAnnotations);
                localStorage.allAnnotations = raw;
                window._annoBytesApprox = raw.length;
                wrote = true;
            } catch (eSave) {}
            allAnnotationsDirty = false;
        }
        if (window.AnnoSync && AnnoSync.rememberProject) AnnoSync.rememberProject();
        if (window.AnnoSync && AnnoSync.onAutosave) AnnoSync.onAutosave();
        if (window.AnnoPerf && typeof AnnoPerf.mark === "function") {
            AnnoPerf.mark("timer", "autosave", performance.now() - t0, { wrote: wrote });
        }
    }, autosaveInterval)
}

function gotoImg_noanno(e) {
    if ("" != document.getElementById("projectFolder").value) {
        var b = imIndices.indexOf(e);
        // if (-1 == b || imReadFlag) return a.preventDefault(), !1;
        imReadFlag = !0;
        loadImg(b)
    }
}

function documentTop(node) {
    var top = 0;
    while (node && node.offsetParent) {
        top += node.offsetTop || 0;
        node = node.offsetParent;
    }
    return top;
}

function boardLimits() {
    var cols = colsFolded ? 80 : 480;
    var aiPanel = (typeof annoAiReviewPanelWidth === "function") ? annoAiReviewPanelWidth() : 0;
    var box = document.getElementById("box");
    var top = box ? documentTop(box) : 168;
    if (!(top > 0)) top = 168;
    /* Reserve the AI review side panel so the image stays clear of it. */
    var maxWidth = window.innerWidth - cols - aiPanel - 52;
    var maxHeight = window.innerHeight - top - 16;
    var lists = ["brands", "tpoints"];
    var i, extra = 0, listTop;
    for (i = 0; i < lists.length; i++) {
        var list = document.getElementById(lists[i]);
        if (!list) continue;
        listTop = documentTop(list) - top;
        if (listTop > extra) extra = listTop;
    }
    maxHeight -= extra;
    if (maxWidth < 1) maxWidth = 1;
    if (maxHeight < 1) maxHeight = 1;
    return { maxWidth: maxWidth, maxHeight: maxHeight };
}

function refitLoadedBoard() {
    if (!brd || !imNaturalW || imReadFlag || typeof im === "undefined" || !im || !im.url) return;
    try { window.scrollTo(0, 0); } catch (e) {}
    var url = im.url;
    storeAnnotationImg();
    removeAllObj();
    var size = fitBoard(imNaturalW, imNaturalH);
    placeBoardImage(url, size.w, size.h);
    loadAnnotationImg();
    if (window.AnnoLive && AnnoLive.refresh) AnnoLive.refresh();
    if (window.AnnoSync && AnnoSync.resurface) AnnoSync.resurface();
}

function fitBoard(naturalW, naturalH) {
    var limits = boardLimits();
    var maxWidth = limits.maxWidth;
    var maxHeight = limits.maxHeight;
    var w = naturalW, h = naturalH;
    if (!(w > 0) || !(h > 0)) return { w: Math.min(860, maxWidth), h: Math.min(480, maxHeight) };
    var fit = Math.min(maxWidth / w, maxHeight / h);
    w = Math.max(1, Math.round(w * fit));
    h = Math.max(1, Math.round(h * fit));
    return { w: w, h: h };
}

function placeBoardImage(url, w, h) {
    if (typeof im !== "undefined" && im) {
        try { brd.removeObject(im); } catch (err) {}
        im = void 0;
    }
    imWidth = w;
    imHeight = h;
    im = brd.create("image", [url, [1, h], [w, h]], {
        layer: 0,
        highlightFillColor: mouseoverfillcolor,
        hightlighted: "off"
    });
    im.visProp.highlight = !1;
    im.isDraggable = !1;
    document.getElementById("box").setAttribute("style", "width:" + w + "px;height:" + h + "px;");
    syncAiReasonBarWidth();
    brd.resizeContainer(w, h);
    var brands = document.getElementById("brands");
    var points = document.getElementById("tpoints");
    if (brands) brands.style.height = h + "px";
    if (points) points.style.height = h + "px";
    brd.setBoundingBox([1, 1, w, h], !1);
    brd.update();
}

function syncColsFoldClass() {
    var main = document.getElementById("mainPart");
    if (main) main.classList.toggle("cols-folded", colsFolded);
    var btn = document.getElementById("btn_foldcols");
    if (!btn) return;
    btn.classList.toggle("on", colsFolded);
    btn.title = colsFolded ? "δείξε brands και locations" : "κρύψε brands και locations για μεγαλύτερη εικόνα";
    btn.textContent = "Στήλες";
}

function setColsFolded(on) {
    if (imReadFlag) return;
    colsFolded = !!on;
    try { localStorage.setItem("annotool.colsFolded", colsFolded ? "1" : "0"); } catch (e) {}
    syncColsFoldClass();
    refitLoadedBoard();
    if (typeof annoAiRepositionOverlays === "function") annoAiRepositionOverlays();
}


var imageObjectUrls = {};
var decodedFrameImages = {};
var loadImgGen = 0;

function resetImageObjectUrls() {
    var name;
    for (name in imageObjectUrls) {
        if (!imageObjectUrls.hasOwnProperty(name)) continue;
        try { URL.revokeObjectURL(imageObjectUrls[name]); } catch (e) {}
    }
    imageObjectUrls = {};
    decodedFrameImages = {};
}

function imageObjectUrl(name) {
    var file, url;
    if (!name || typeof imAll === "undefined" || !imAll[name]) return null;
    if (imageObjectUrls[name]) return imageObjectUrls[name];
    file = imAll[name];
    if (file && file.url) {
        imageObjectUrls[name] = file.url;
        return file.url;
    }
    try {
        url = URL.createObjectURL(file);
    } catch (e) {
        return null;
    }
    imageObjectUrls[name] = url;
    return url;
}

function prefetchFrameImage(name) {
    var url, img;
    if (!name || decodedFrameImages[name] || typeof imAll === "undefined" || !imAll[name]) return;
    url = imageObjectUrl(name);
    if (!url) return;
    img = new Image();
    img.onload = function () { decodedFrameImages[name] = img; };
    if (typeof img.decode === "function") {
        img.src = url;
        img.decode().then(function () { decodedFrameImages[name] = img; }).catch(function () {});
    } else {
        img.src = url;
    }
}

function prefetchAroundIndex(index) {
    var keep = {}, offsets, i, idx, name, key;
    if (typeof imIndices === "undefined" || !imIndices || !imIndices.length) return;
    offsets = [-1, 0, 1, 2, 3];
    for (i = 0; i < offsets.length; i++) {
        idx = index + offsets[i];
        if (idx < 0 || idx >= imIndices.length) continue;
        name = imIndices[idx];
        if (!name) continue;
        keep[name] = true;
        if (offsets[i] !== 0) prefetchFrameImage(name);
    }
    for (key in imageObjectUrls) {
        if (!imageObjectUrls.hasOwnProperty(key)) continue;
        if (keep[key]) continue;
        try { URL.revokeObjectURL(imageObjectUrls[key]); } catch (e) {}
        delete imageObjectUrls[key];
        delete decodedFrameImages[key];
    }
}

function applyBoardImage(url, img, afterFn) {
    imNaturalW = img.width;
    imNaturalH = img.height;
    var size = fitBoard(img.width, img.height);
    placeBoardImage(url, size.w, size.h);
    if (typeof afterFn === "function") afterFn();
}

function loadImg(a) {
    if (0 < nullAnnoFlag) {
        carryStickyFrom = "";
        highlightNull();
        return new Noty({ 
            type: 'error', 
            theme: 'mint', 
            layout: 'top',  
            text: 'NULL : κάποιο τετράγωνο δεν έχει πληροφορία',  
            timeout: 1000,  
            closeWith: ['click', 'button'],
        }).show(), imReadFlag = !1;
    }

    (a !== imIndex || 2 < brd.objectsList) && prepareChangeImg();
    prev_imIndex = imIndex;
    prev_imName = imIndices[imIndex];
    imName = imIndices[a];
    /* Drop AI selection that belonged to the previous frame before boxes reload. */
    if (typeof annoAiClearUndoSelection === "function") annoAiClearUndoSelection();
    _aiFrameListSig = "";
    _aiFrameListName = "";
    
    imIndex = a;
    
    if (0 != imIndices.length) {
        var url, cached, img, gen;
        try {
            url = imageObjectUrl(imName);
            if (!url) throw new Error("missing image");
            document.getElementById("imageName").value = bareImageName(imName);
            gen = ++loadImgGen;
            var finish = function (readyImg) {
                if (gen !== loadImgGen) return;
                applyBoardImage(url, readyImg, afterChangeImg);
                if (lockedpreset !== "") {
                    if (imIndex < prev_imIndex) {
                        lockedpreset = "";
                        new Noty({
                            type: 'error',
                            theme: 'mint',
                            layout: 'topRight',
                            text: 'lock preset disabled',
                            timeout: 1000,
                            closeWith: ['click', 'button'],
                        }).show();
                    } else {
                        pasteLastPreset(lockedpreset);
                    }
                }
                imReadFlag = !1;
                prefetchAroundIndex(imIndex);
            };
            cached = decodedFrameImages[imName];
            if (cached && cached.complete && cached.naturalWidth) {
                finish(cached);
                return !1;
            }
            img = new Image();
            var settled = false;
            var once = function () {
                if (settled) return;
                settled = true;
                finish(img);
            };
            img.onload = once;
            img.onerror = function () {
                if (gen !== loadImgGen || settled) return;
                settled = true;
                imIndex = prev_imIndex;
                imName = imIndices[imIndex];
                document.getElementById("imageName").value = bareImageName(imName);
                alert("Could not load requested image.");
                carryStickyFrom = "";
                imReadFlag = !1;
            };
            img.src = url;
            if (typeof img.decode === "function") {
                img.decode().then(once).catch(function () {});
            }
            return !1;
        } catch (err) {
            imIndex = prev_imIndex;
            imName = imIndices[imIndex];
            document.getElementById("imageName").value = bareImageName(imName);
            alert("Could not load requested image.");
            carryStickyFrom = "";
            return !0;
        }
    }
}



function snapshotEndPresetFromBoard() {
    // Same membership and order as highlightAllObj() + storeD("end"),
    // without restyling boxes via the overridden highlighted.push().
    var a = brd && brd.objects, b, list = [], seen = {}, i, obj, d, e, x = [];
    if (!a || !allAnnotations || !allAnnotations.presets) return;
    if (typeof highlighted !== "undefined" && highlighted && highlighted.length) {
        for (i = 0; i < highlighted.length; i++) {
            obj = highlighted[i];
            if (!obj || (obj.getType && obj.getType() !== "polygon")) continue;
            list.push(obj);
            if (obj.id != null) seen[obj.id] = true;
        }
    }
    for (b in a) {
        obj = a[b];
        if (!obj || obj.getType() != "polygon") continue;
        if (obj.getAttribute("visible") == false) continue;
        if ((obj.id != null && seen[obj.id]) || list.indexOf(obj) !== -1) continue;
        list.push(obj);
    }
    for (i = 0; i < list.length; i++) {
        e = list[i].annotation;
        if (!e) continue;
        d = getPolyStartDiag(list[i]);
        d.annotation = {};
        d.annotation.group = e.group;
        d.annotation.brand = e.brand;
        d.annotation.tpoint = e.tpoint;
        d.annotation.hits = 1;
        if (e.locked) d.annotation.locked = true;
        if (e.linkGroup) d.annotation.linkGroup = String(e.linkGroup);
        x.push(d);
    }
    allAnnotations.presets["end"] = x;
}

window._annoFrameTiming = window._annoFrameTiming || { open: {}, save: {} };

function prepareChangeImg() {
endPresetGrab();
if (window.AnnoBoxLink && AnnoBoxLink.cancelPick) AnnoBoxLink.cancelPick();
// if ( 2 < brd.objectsList.length ){ checkDoubleByPos() }
if ( 2 < brd.objectsList.length ){ checkDoubleByAnno() }
    brd.off("up");
    brd.off("move");
    brd.off("update");
	/* S / Next / Prev / A: mark the leaving AI frame as user-accepted
	   so bulk Gemini removal will not touch it. Shift+S (×10) skips acceptance. */
	if (window.__aiAcceptLeave && typeof imName === "string" && imName && annoAiHasAny()) {
		annoAiMarkFrameAccepted(imName);
	}
	window.__aiAcceptLeave = false;
	storeAnnotationImg();
	if (typeof imName === "string" && imName) window._annoFrameTiming.save[imName] = new Date().toISOString();
	// storeEXIFdataImg();
	snapshotEndPresetFromBoard();
    removeAllObj()	
}

function afterChangeImg() {
    allAnnotations.currentImage = imName;
	if (typeof imName === "string" && imName) window._annoFrameTiming.open[imName] = new Date().toISOString();
	resetGUIAnnoInfo();
	loadAnnotationImg();
	var fromSticky = carryStickyFrom;
	carryStickyFrom = "";
	if (fromSticky) carryStickyBoxes(fromSticky);
	if (window.AnnoBoxLink && AnnoBoxLink.schedule) AnnoBoxLink.schedule();
	if ( prevopen==true ) {	preview(); }
	paintFrameAiBadge();
	if (typeof paintAiFrameBoxList === "function") paintAiFrameBoxList();
}

function loadAnnFiles() {}

function removeBoxDups(e) {
	 // e format : "01457"
}

function annotationIdentity(ann) {
    var start = ann.startPoint || [], diag = ann.diagPoint || [];
    return [ann.group || "", ann.brand || "", ann.tpoint || "", ann.hits || 0, start.join(","), diag.join(",")].join("|")
}

function annoAiScaleDeletedIntoFrame(dest, incomingDeleted, srcFrame) {
	var dw, dh, sw, sh;
	if (!dest || !incomingDeleted || !incomingDeleted.length) return incomingDeleted || [];
	dw = dest.width > 0 ? Number(dest.width) : 0;
	dh = dest.height > 0 ? Number(dest.height) : 0;
	sw = srcFrame && srcFrame.width > 0 ? Number(srcFrame.width) : 0;
	sh = srcFrame && srcFrame.height > 0 ? Number(srcFrame.height) : 0;
	if (sw > 0 && sh > 0 && dw > 0 && dh > 0 && (Math.abs(sw - dw) > 1e-6 || Math.abs(sh - dh) > 1e-6)) {
		return annoAiScaleDeletedList(incomingDeleted, dw / sw, dh / sh);
	}
	return incomingDeleted;
}

function mergeAnnotationPayload(data) {
    if (!data || !data.images) return;
    annoAiIngestImages(data.images);
    for (var name in data.images) {
        if (!data.images.hasOwnProperty(name)) continue;
        var frame = data.images[name] || {};
        var incoming = frame.annotations || [];
        var st = annoAiNormalizeStatus(frame.aiStatus);
        var incomingDeleted = frame.aiDeleted ? annoAiCloneDeletedList(frame.aiDeleted) : [];
        if (!incoming.length) {
            if (st) annoAiRemember(name, st, frame.aiReason || "");
            if (incomingDeleted.length) {
                if (!allAnnotations.images[name]) {
                    allAnnotations.images[name] = {
                        imageName: name,
                        annotations: [],
                        aiDeleted: incomingDeleted
                    };
                    if (frame.width > 0) allAnnotations.images[name].width = frame.width;
                    if (frame.height > 0) allAnnotations.images[name].height = frame.height;
                } else {
                    allAnnotations.images[name].aiDeleted = annoAiScaleDeletedIntoFrame(
                        allAnnotations.images[name], incomingDeleted, frame
                    );
                }
                if (st) annoAiApplyToEntry(allAnnotations.images[name], name);
            }
            continue;
        }
        if (!allAnnotations.images[name] || !allAnnotations.images[name].annotations) {
            allAnnotations.images[name] = data.images[name];
            if (incomingDeleted.length) allAnnotations.images[name].aiDeleted = incomingDeleted;
            if (st) annoAiApplyToEntry(allAnnotations.images[name], name);
            continue
        }
        var existing = allAnnotations.images[name].annotations, seen = {}, i, id;
        for (i = 0; i < existing.length; i++) seen[annotationIdentity(existing[i])] = 1;
        for (i = 0; i < incoming.length; i++) {
            id = annotationIdentity(incoming[i]);
            if (seen[id]) continue;
            existing.push(incoming[i]);
            seen[id] = 1
        }
        if (incomingDeleted.length) {
            allAnnotations.images[name].aiDeleted = annoAiScaleDeletedIntoFrame(
                allAnnotations.images[name], incomingDeleted, frame
            );
        }
        if (st) {
            allAnnotations.images[name].aiStatus = st;
            if (frame.aiReason) allAnnotations.images[name].aiReason = frame.aiReason;
            annoAiRemember(name, st, frame.aiReason || "");
        }
    }
    if (data.presets && allAnnotations.presets) {
        for (var slot in allAnnotations.presets) {
            if (allAnnotations.presets[slot] && allAnnotations.presets[slot].length) continue;
            if (data.presets[slot] && data.presets[slot].length) allAnnotations.presets[slot] = data.presets[slot]
        }
    }
}

/* Apply an AI-reviewed annotation document (e.g. *_ai.json from Online AI Batch)
 * into the existing AI Review workflow. Does not touch live predictions. */
function AnnoAiApplyReviewDoc(doc, opts) {
	var merge, lastCurrent, idx, triage;
	opts = opts || {};
	if (!doc || typeof doc !== "object") throw new Error("κενό AI review JSON");
	merge = !!opts.merge;
	lastCurrent = doc.currentImage || "";
	triage = annoAiDetectTriageOnly(doc);
	if (!merge) {
		allAnnotations = doc;
		if (!allAnnotations.images) allAnnotations.images = {};
		if (!allAnnotations.presets) allAnnotations.presets = (typeof presets !== "undefined" ? presets : {});
		annoAiClear();
		annoAiSetTriageOnly(triage);
		annoAiIngestImages(allAnnotations.images);
	} else {
		if (triage) annoAiSetTriageOnly(true);
		mergeAnnotationPayload(doc);
	}
	if (prefs && prefs.seelater && prefs.seelater.length > 0) {
		$("#laterdiv").show();
		$("button#laterlist").click();
	}
	if (window.AnnoLive && AnnoLive.clearExposurePlan) AnnoLive.clearExposurePlan();
	if (window.AnnoLive) AnnoLive.refresh();
	if (annoAiHasAny()) annoAiSetFilter(ANNO_AI_FILTER_NEEDS);
	if (opts.silent !== true && typeof Noty === "function") {
		new Noty({ type: "success", theme: "mint", layout: "topRight", text: "φορτώθηκε AI review JSON", timeout: 1600 }).show();
	}
	if (!(brd && brd.renderer)) {
		syncAiReviewUi();
		return true;
	}
	idx = typeof imIndices !== "undefined" ? imIndices.indexOf(lastCurrent) : -1;
	removeAllObj();
	loadAnnotationImg();
	syncAiReviewUi();
	if (idx !== -1 && idx !== imIndex && !imReadFlag) {
		imReadFlag = !0;
		loadImg(idx);
	}
	jumpToAiFilteredIfNeeded();
	return true;
}
window.AnnoAiApplyReviewDoc = AnnoAiApplyReviewDoc;

function loadAnnotations() {
    var input = document.getElementById("loadAnn"),
        files = input.files,
        merge = document.getElementById("mergeAnn").checked,
        pending, parsed, lastCurrent;
    if (!files || !files.length) return !1;
    pending = files.length;
    parsed = new Array(files.length);
    lastCurrent = "";
    function finish() {
        var ok = 0, i, idx;
        for (i = 0; i < parsed.length; i++) if (parsed[i]) ok++;
        if (!ok) {
            input.value = "";
            return
        }
        if (!merge) {
            for (i = 0; i < parsed.length; i++) {
                if (!parsed[i]) continue;
                allAnnotations = parsed[i];
                if (!allAnnotations.images) allAnnotations.images = {};
                if (!allAnnotations.presets) allAnnotations.presets = presets;
                annoAiClear();
                annoAiSetTriageOnly(annoAiDetectTriageOnly(parsed[i]));
                annoAiIngestImages(allAnnotations.images);
                if (parsed[i].currentImage) lastCurrent = parsed[i].currentImage;
                parsed[i] = null;
                break
            }
        }
        for (i = 0; i < parsed.length; i++) {
            if (!parsed[i]) continue;
            if (annoAiDetectTriageOnly(parsed[i])) annoAiSetTriageOnly(true);
            mergeAnnotationPayload(parsed[i]);
            if (parsed[i].currentImage) lastCurrent = parsed[i].currentImage
        }
        if (prefs.seelater && prefs.seelater.length > 0) {
            $("#laterdiv").show();
            $("button#laterlist").click()
        }
        input.value = "";
        if (window.AnnoLive && AnnoLive.clearExposurePlan) AnnoLive.clearExposurePlan();
        if (window.AnnoLive) AnnoLive.refresh();
        if (annoAiHasAny()) annoAiSetFilter(ANNO_AI_FILTER_NEEDS);
        new Noty({ type: "success", theme: "mint", layout: "topRight", text: "μπήκαν " + ok + " json", timeout: 1600 }).show();
        if (!(brd && brd.renderer)) {
            syncAiReviewUi();
            return;
        }
        idx = typeof imIndices !== "undefined" ? imIndices.indexOf(lastCurrent) : -1;
        removeAllObj();
        loadAnnotationImg();
        syncAiReviewUi();
        if (idx !== -1 && idx !== imIndex && !imReadFlag) {
            imReadFlag = !0;
            loadImg(idx)
        }
        jumpToAiFilteredIfNeeded();
    }
    for (var f = 0; f < files.length; f++) {
        (function (file, index) {
            var reader = new FileReader;
            reader.onload = function (ev) {
                try { parsed[index] = JSON.parse(ev.target.result) }
                catch (err) {
                    parsed[index] = null;
                    new Noty({ type: "error", theme: "mint", layout: "top", text: file.name + " δεν είναι έγκυρο json", timeout: 2000, closeWith: ["click", "button"] }).show()
                }
                if (--pending === 0) finish()
            };
            reader.onerror = function () {
                parsed[index] = null;
                if (--pending === 0) finish()
            };
            reader.readAsText(file)
        })(files[f], f)
    }
}

function loadOptions() {	//NOT USED
	var a = document.getElementById("loadOpts").files[0],
	b = new FileReader;
	b.onload = function(a) {
		a = JSON.parse(a.target.result);
		// console.log(a.prefs.groups)
	
		$("#brands").html("<ul></ul>");
		//bazei ta ul li
		for (i in a.prefs.groups) {
			$("#brands ul").append(
				$("<li></li>")
				.attr("id",a.prefs.groups[i])
				.attr("class","group")
				.attr("value",a.prefs.groups[i])
				.html(a.prefs.groups[i])
			);
		}
		$("#brands ul li").append('<ul></ul>');
		for (key in a.prefs.conns) {
			if ( a.prefs.conns.hasOwnProperty(key) ){
				br = a.prefs.conns[key].brand;
				$("#brands ul li").each(function(){
					if( $(this).attr('id')==a.prefs.conns[key].group ){
						$('ul', this).append( $("<li></li>").attr("id",key).attr("value",br).text(br) ); 
					}
				})
			}
		}
		disableGroups();
		resetGUIAnnoInfo();
		allAnnotations.project = prefs.projectName;
		allAnnotations.Annotator = prefs.AnnotatorName; //tassos
		allAnnotations.prefs = prefs;
		brandsInit();
	
		allAnnotations.prefs = a.prefs;
		for (var e in allAnnotations.presets) 0 == allAnnotations.presets[e].length &&	(allAnnotations.presets[e] = a.presets[e])
    };
    b.onloadstart = function(a) {

    };
    b.onloadend = function(a) {
    
    };
    b.onerror = function(a) {
        console.error("Could not load the selected annotations file! Code " + a.target.error.code)
    };
    b.readAsText(a)
}

var allAnnotationsDirty = true;

function storeAnnotationImg() {
    if (void 0 === imName) return !1;
    var t0 = performance.now();
    var prev = allAnnotations.images[imName];
    var prevAi = annoAiOf(imName) || (prev && prev.aiStatus ? { status: annoAiNormalizeStatus(prev.aiStatus), reason: prev.aiReason || "" } : null);
    var prevDeleted = (prev && prev.aiDeleted) ? annoAiCloneDeletedList(prev.aiDeleted) : [];
    var prevW = prev && prev.width > 0 ? Number(prev.width) : 0;
    var prevH = prev && prev.height > 0 ? Number(prev.height) : 0;
    var prevAccepted = !!(prev && prev.aiUserAccepted);
    var a = {};
    a.imageName = imName;
    a.imageIndex = imIndex;
    a.width = imWidth;
    a.height = imHeight;
    a.annotations = [];
	/* Keep aiDeleted in the same coordinate space as width/height whenever the
	   board size changes (fit/refit/autosave), otherwise restores land off-frame. */
	if (prevDeleted.length && prevW > 0 && prevH > 0 && imWidth > 0 && imHeight > 0 &&
		(Math.abs(prevW - imWidth) > 1e-6 || Math.abs(prevH - imHeight) > 1e-6)) {
		prevDeleted = annoAiScaleDeletedList(prevDeleted, imWidth / prevW, imHeight / prevH);
	}
	
	for (var b = 0; b < brd.objectsList.length; b++){
		var obj = brd.objectsList[b];
		if ( obj.getType() == "polygon" && obj.getAttribute("visible") == !0 && !obj._liveSuggest) {
			var d = {};
			d.startPoint = getPolyStartDiag(obj).start;
			d.diagPoint = getPolyStartDiag(obj).diag;
			d.group = obj.annotation.group;
			d.brand = obj.annotation.brand;
			d.tpoint = tpointText(obj.annotation.tpoint);
			d.hits = obj.annotation.hits;
			if (obj.annotation.timestamp) d.timestamp = obj.annotation.timestamp;
			if (obj.annotation.locked) d.locked = true;
			if (obj.annotation.linkGroup) d.linkGroup = String(obj.annotation.linkGroup);
			if (obj._liveFromSuggest || obj.annotation.fromSuggest) d.fromSuggest = true;
			var _orig = obj.annotation.origin || ((obj._liveFromSuggest || obj.annotation.fromSuggest) ? "accepted" : "manual");
			if (_orig === "accepted") {
				var _curCls = String(d.brand || "").trim() + "|" + String(d.tpoint || "").trim();
				if (obj.annotation.suggest_class && _curCls !== obj.annotation.suggest_class) {
					_orig = "edited";
				} else if (obj.annotation.suggest_box && imWidth > 0 && imHeight > 0 && d.startPoint && d.diagPoint) {
					var _sb = obj.annotation.suggest_box;
					var _cx1 = Math.min(d.startPoint[0], d.diagPoint[0]) / imWidth;
					var _cy1 = Math.min(d.startPoint[1], d.diagPoint[1]) / imHeight;
					var _cx2 = Math.max(d.startPoint[0], d.diagPoint[0]) / imWidth;
					var _cy2 = Math.max(d.startPoint[1], d.diagPoint[1]) / imHeight;
					if (Math.abs(_cx1 - _sb[0]) > 0.002 || Math.abs(_cy1 - _sb[1]) > 0.002 ||
						Math.abs(_cx2 - _sb[2]) > 0.002 || Math.abs(_cy2 - _sb[3]) > 0.002) {
						_orig = "edited";
					}
				}
				obj.annotation.origin = _orig;
			}
			d.origin = _orig;
			if (obj.annotation.suggest_class) d.suggest_class = obj.annotation.suggest_class;
			if (typeof obj.annotation.suggest_conf === "number") d.suggest_conf = obj.annotation.suggest_conf;
			if (obj.annotation.suggest_box) d.suggest_box = obj.annotation.suggest_box;
			if (obj.annotation.aiReview) {
				var _ar = annoAiNormalizeReview(obj.annotation.aiReview);
				if (_ar) d.aiReview = _ar;
			}
			if (obj.annotation.aiOriginalLabel) d.aiOriginalLabel = String(obj.annotation.aiOriginalLabel);
			if (obj.annotation.aiSource) d.aiSource = String(obj.annotation.aiSource);
			if (obj.annotation.aiReason) d.aiReason = String(obj.annotation.aiReason);
			if (obj.annotation.confidence === null) d.confidence = null;
			else if (typeof obj.annotation.confidence === "number") d.confidence = obj.annotation.confidence;
			/* Stamp board↔store index so hover undo does not re-match by geometry. */
			obj.annotation.aiStoreIndex = a.annotations.length;
			obj.annotation.startPoint = d.startPoint.slice ? d.startPoint.slice() : d.startPoint;
			obj.annotation.diagPoint = d.diagPoint.slice ? d.diagPoint.slice() : d.diagPoint;
			a.annotations.push(d);
		}
	}
	if (prevAi && prevAi.status) {
		a.aiStatus = prevAi.status;
		if (prevAi.reason) a.aiReason = prevAi.reason;
		annoAiRemember(imName, prevAi.status, prevAi.reason || "");
	}
	if (prevDeleted.length) a.aiDeleted = prevDeleted;
	if (prevAccepted) a.aiUserAccepted = true;
	if( a.annotations.length || prevDeleted.length || (prevAi && prevAi.status) || prevAccepted ){
		allAnnotations.images[imName] = a
		var x = imName;
		if (a.annotations.length && typeof imAll !== "undefined" && imAll[x]) {
			allAnnotations.images[x].exifdata || EXIF.getData(imAll[x], function() {
				allAnnotations.images[x].exifdata = this.exifdata;
			})
		}
	}else{
		delete allAnnotations.images[imName]	//if there was only one box and was deleted
	}
	if (window._annoFrameTiming && typeof imName === "string" && imName) {
		window._annoFrameTiming.save[imName] = new Date().toISOString();
	}
	allAnnotationsDirty = true;
	invalidateFrameImageIndex();
	if (window.AnnoPerf && typeof AnnoPerf.mark === "function") {
		AnnoPerf.mark("timer", "storeAnnotationImg", performance.now() - t0, { boxes: a.annotations.length });
	}
	/* Keep AI list / hover indices in sync when store reorders or drops boxes. */
	if (typeof annoAiHasAny === "function" && annoAiHasAny() && !window.__aiUndoStoreRefreshLock) {
		window.__aiUndoStoreRefreshLock = true;
		try {
			if (typeof paintAiFrameBoxList === "function") paintAiFrameBoxList();
			else if (typeof paintAiBoxUndoLayer === "function") paintAiBoxUndoLayer();
		} catch (eRefresh) {}
		window.__aiUndoStoreRefreshLock = false;
	}
}

function storeEXIFdataImg() {
    // if (void 0 === imName) return !1;
    // var a = imName;
    // allAnnotations.images[a].exifdata || EXIF.getData(imAll[a], function() {
        // allAnnotations.images[a].exifdata = this.exifdata;
        // return imAll[a].exifdata
    // })
}

function loadAnnotationImg() {
    var stored = frameImageEntry(allAnnotations.images, imName);
    if (stored && stored.annotations) {
        var a = stored.annotations;
        var sx = 1, sy = 1;
        if (stored.width > 0 && stored.height > 0 && imWidth > 0 && imHeight > 0) {
            sx = imWidth / stored.width;
            sy = imHeight / stored.height;
        }
        brd.suspendUpdate();
        for (var b = 0, c = a.length; b < c; b++) {
            var poly = createPolygon(
                [a[b].startPoint[0] * sx, a[b].startPoint[1] * sy],
                [a[b].diagPoint[0] * sx, a[b].diagPoint[1] * sy]
            );
            poly.annotation = {
                group: a[b].group,
                brand: a[b].brand,
                tpoint: tpointText(a[b].tpoint),
                hits: a[b].hits,
                timestamp: a[b].timestamp || "",
                locked: !!a[b].locked,
                /* Board-space corners + stable store index for per-box AI undo. */
                startPoint: [a[b].startPoint[0] * sx, a[b].startPoint[1] * sy],
                diagPoint: [a[b].diagPoint[0] * sx, a[b].diagPoint[1] * sy],
                aiStoreIndex: b
            };
            if (a[b].fromSuggest) {
                poly.annotation.fromSuggest = true;
                poly._liveFromSuggest = true;
            }
            if (a[b].origin) poly.annotation.origin = a[b].origin;
            if (a[b].suggest_class) poly.annotation.suggest_class = a[b].suggest_class;
            if (typeof a[b].suggest_conf === "number") poly.annotation.suggest_conf = a[b].suggest_conf;
            if (a[b].suggest_box) poly.annotation.suggest_box = a[b].suggest_box;
            if (a[b].linkGroup) poly.annotation.linkGroup = String(a[b].linkGroup);
            if (a[b].aiReview) {
                var _rev = annoAiNormalizeReview(a[b].aiReview);
                if (_rev) poly.annotation.aiReview = _rev;
            }
            if (a[b].aiOriginalLabel) poly.annotation.aiOriginalLabel = String(a[b].aiOriginalLabel);
            if (a[b].aiSource) poly.annotation.aiSource = String(a[b].aiSource);
            if (a[b].aiReason) poly.annotation.aiReason = String(a[b].aiReason);
            if (a[b].confidence === null) poly.annotation.confidence = null;
            else if (typeof a[b].confidence === "number") poly.annotation.confidence = a[b].confidence;
            if (poly.annotation.locked) applyBoxLock(poly);
            else applyAiReviewStyle(poly);
        }
        brd.unsuspendUpdate()
    }
	/* Rebuild hover targets after boxes exist (syncAiReviewUi may have run while empty). */
	if (typeof paintAiFrameBoxList === "function") {
		try { paintAiFrameBoxList(); } catch (ePaint) {}
	} else if (typeof paintAiBoxUndoLayer === "function") {
		try { paintAiBoxUndoLayer(); } catch (ePaint2) {}
	}
}

function navCombo() {
    if (!(window.AnnoLive && AnnoLive.navCombo)) return null;
    return AnnoLive.navCombo()
}

function imageHasCombo(name, combo) {
    if (!combo) return !0;
    var brand = combo.brand, location = combo.location, i, a;
    if (name === imName && brd && brd.objectsList && !imReadFlag) {
        for (i = 0; i < brd.objectsList.length; i++) {
            a = brd.objectsList[i];
            if (!a || a.elType !== "polygon" || a._liveSuggest || (a.visProp && a.visProp.visible === !1) || !a.annotation) continue;
            if ((a.annotation.brand || "").trim() === brand && (a.annotation.tpoint || "").trim() === location) return !0
        }
        return !1
    }
    var stored = frameImageEntry(allAnnotations.images, name);
    var anns = stored && stored.annotations || [];
    for (i = 0; i < anns.length; i++) {
        if ((anns[i].brand || "").trim() === brand && (anns[i].tpoint || "").trim() === location) return !0
    }
    return !1
}

function activeNavCombos() {
    if (window.AnnoLive && AnnoLive.navCombos) {
        var many = AnnoLive.navCombos();
        if (many && many.length) return many;
    }
    var one = navCombo();
    return one ? [one] : null;
}

function imageHasAnyCombo(name, combos) {
    var i;
    for (i = 0; i < combos.length; i++) if (imageHasCombo(name, combos[i])) return true;
    return false;
}

function framePassesNavFilters(name, combos) {
    if (combos && !imageHasAnyCombo(name, combos)) return false;
    if (!framePassesAiFilter(name)) return false;
    return true;
}

function seekCombo(fromIndex, dir) {
    var combos = activeNavCombos(), step = dir < 0 ? -1 : 1, i, aiOnly;
    aiOnly = annoAiFilterEnabled();
    if (!combos && !aiOnly) {
        i = fromIndex + step;
        return i < 0 || i >= imIndices.length ? -1 : i
    }
    for (i = fromIndex + step; i >= 0 && i < imIndices.length; i += step) {
        if (framePassesNavFilters(imIndices[i], combos)) return i
    }
    return -1
}

function seekComboSteps(fromIndex, dir, count) {
    var i = fromIndex, n, moved = 0;
    while (moved < count) {
        n = seekCombo(i, dir);
        if (n < 0) break;
        i = n;
        moved++
    }
    return moved ? i : -1
}

function firstComboIndex() {
    var combos = activeNavCombos(), i, aiOnly;
    aiOnly = annoAiFilterEnabled();
    if (!combos && !aiOnly) return imIndices.length ? 0 : -1;
    for (i = 0; i < imIndices.length; i++) if (framePassesNavFilters(imIndices[i], combos)) return i;
    return -1
}

function lastComboIndex() {
    var combos = activeNavCombos(), i, aiOnly;
    aiOnly = annoAiFilterEnabled();
    if (!combos && !aiOnly) return imIndices.length - 1;
    for (i = imIndices.length - 1; i >= 0; i--) if (framePassesNavFilters(imIndices[i], combos)) return i;
    return -1
}

function navFilterActive() {
    return !!(activeNavCombos() || annoAiFilterEnabled());
}

function noComboNoty() {
    var chosen = activeNavCombos();
    var text, mode;
    if (annoAiFilterEnabled() && !chosen) {
        mode = annoAiGetFilter();
        if (mode === ANNO_AI_FILTER_OK) text = "δεν υπάρχει άλλη εικόνα AI OK";
        else text = "δεν υπάρχει άλλη εικόνα προς έλεγχο";
    }
    else if (chosen && chosen.length) text = "δεν υπάρχει άλλη εικόνα με αυτούς τους συνδυασμούς";
    else text = "δεν υπάρχει άλλη εικόνα με αυτόν τον συνδυασμό";
    new Noty({
        type: "warning",
        theme: "mint",
        layout: "topRight",
        text: text,
        timeout: 1400
    }).show()
}

function goToFilteredStart() {
    if (!(brd && brd.renderer) || imReadFlag || !imIndices.length) return !1;
    var idx = firstComboIndex();
    if (idx < 0) return noComboNoty(), !1;
    if (idx === imIndex) return !1;
    imReadFlag = !0;
    loadImg(idx)
}

var carryStickyFrom = "";

function carryBoxesOn() {
	var box = document.getElementById("carryBoxes");
	return !!(box && box.checked);
}

function syncCarryToggle() {
	var box = document.getElementById("carryBoxes");
	if (!box) return;
	var stored = null;
	try { stored = localStorage.getItem("annotool.carryOn"); } catch (e) {}
	box.checked = stored !== "0";
	box.addEventListener("change", function () {
		try { localStorage.setItem("annotool.carryOn", box.checked ? "1" : "0"); } catch (e) {}
	});
}

function loadNextImg() {
    if (!(brd && brd.renderer) || imReadFlag) return !1;
    var a = seekCombo(imIndex, 1);
    if (a < 0) return navFilterActive() ? noComboNoty() : !1;
    carryStickyFrom = carryBoxesOn() ? (imName || "") : "";
    window.__aiAcceptLeave = true;
    imReadFlag = !0;
    loadImg(a);
    if (nullAnnoFlag < 0) alert("nullAnnoFlag < 0")
}

function checkDoubleByPos(){
	var a = brd.objects, b, pos=[];
	for ( b in a ){
		if ( a[b].getType()=="polygon" ){
			if ( $.inArray( $('#box_'+a[b].id).position().top+"_"+$('#box_'+a[b].id).position().left, pos ) >-1 ){
				new Noty({ type: 'error', theme: 'mint', layout: 'top',  
					text: 'διπλότυπο στην προηγούμενη εικόνα : '+a[b].annotation.brand+" - "+a[b].annotation.tpoint,  timeout: 3000,  closeWith: ['click', 'button'],}).show();
					break
			}else{
				pos.push( $('#box_'+a[b].id).position().top+"_"+$('#box_'+a[b].id).position().left )
			}
		}
	}
}

function checkDoubleByAnno(){
	var a = brd.objects, b, list = [], i, j, pi, pj, left, right;
	for ( b in a ){
		if ( !a[b] || a[b].getType() != "polygon" || a[b]._liveSuggest || !a[b].annotation ) continue;
		if ( a[b].getAttribute && a[b].getAttribute("visible") == false ) continue;
		list.push(a[b]);
	}
	for ( i = 0; i < list.length; i++ ){
		for ( j = i + 1; j < list.length; j++ ){
			left = list[i].annotation;
			right = list[j].annotation;
			if ( (left.brand || "") + "__" + (left.tpoint || "") !== (right.brand || "") + "__" + (right.tpoint || "") ) continue;
			pi = getPolyStartDiag(list[i]);
			pj = getPolyStartDiag(list[j]);
			if ( Math.abs(pi.start[0] - pj.start[0]) < 2 && Math.abs(pi.start[1] - pj.start[1]) < 2 && Math.abs(pi.diag[0] - pj.diag[0]) < 2 && Math.abs(pi.diag[1] - pj.diag[1]) < 2 ){
				new Noty({ type: 'error', theme: 'mint', layout: 'top',
					text: 'διπλότυπο στην προηγούμενη εικόνα : '+left.brand+" - "+left.tpoint,  timeout: 3000,  closeWith: ['click', 'button'],}).show();
				return;
			}
		}
	}
}

function loadNext10Img() {
    if (!(brd && brd.renderer) || imReadFlag) return !1;
    var a = seekComboSteps(imIndex, 1, 10);
    if (a < 0 || a === imIndex) return !1;
    window.__aiAcceptLeave = false;
    imReadFlag = !0;
    loadImg(a)
}

function loadPrevImg() {
    if (!(brd && brd.renderer) || imReadFlag) return !1;
    var a = seekCombo(imIndex, -1);
    if (a < 0) return navFilterActive() ? noComboNoty() : !1;
    window.__aiAcceptLeave = true;
    imReadFlag = !0;
    loadImg(a)
}

function loadPrev10Img() {
    if (!(brd && brd.renderer) || imReadFlag) return !1;
    var a = seekComboSteps(imIndex, -1, 10);
    if (a < 0 || a === imIndex) return !1;
    window.__aiAcceptLeave = false;
    imReadFlag = !0;
    loadImg(a)
}

function loadFirstImg() {
    if (!(brd && brd.renderer) || imReadFlag || !imIndices.length) return !1;
    var idx = firstComboIndex();
    if (idx < 0) return navFilterActive() ? noComboNoty() : !1;
    if (idx === imIndex) return !1;
    imReadFlag = !0;
    loadImg(idx)
}

function loadLastImg() {
    if (!(brd && brd.renderer) || imReadFlag || !imIndices.length) return !1;
    var last = lastComboIndex();
    if (last < 0) return navFilterActive() ? noComboNoty() : !1;
    if (last === imIndex) return !1;
    imReadFlag = !0;
    loadImg(last)
}

function goNextImg() {
    loadNextImg()
}

function goBackImg() {
    document.getElementById("backButton").blur();
    if (imReadFlag) return !1;
    imReadFlag = !0;
    brd && brd.renderer && loadImg(prev_imIndex)
}

function annoAiCollectRemovedAiInfo(polys) {
	var info = { removedAi: false, removedAddedLabels: {}, removedCount: 0 };
	var i, poly, ann, lab;
	if (!polys) return info;
	for (i = 0; i < polys.length; i++) {
		poly = polys[i];
		if (!poly) continue;
		info.removedCount++;
		ann = poly.annotation;
		if (!ann) continue;
		if (typeof annoAiIsAddedAnn === "function" && annoAiIsAddedAnn(ann)) {
			lab = annoAiLabelOf(ann) || "(χωρίς ετικέτα)";
			info.removedAddedLabels[lab] = 1;
			info.removedAi = true;
		} else if (typeof annoAiIsRelabelAnn === "function" && annoAiIsRelabelAnn(ann)) {
			info.removedAi = true;
		} else if (ann.aiReview && typeof annoAiNormalizeReview === "function") {
			lab = annoAiNormalizeReview(ann.aiReview);
			if (lab && lab !== "ok") info.removedAi = true;
		}
	}
	return info;
}

function annoAiSyncAfterUserDelete(info) {
	var hadAi = typeof annoAiHasAny === "function" && annoAiHasAny() && !annoAiIsTriageOnly();
	if (!hadAi || !info || !info.removedCount) return;
	try { storeAnnotationImg(); } catch (eStore) {}
	/* Only rebuild meta when an AI-flagged box was removed — plain Z / plain box must not flip status. */
	if (info.removedAi && typeof imName === "string" && imName && typeof annoAiRebuildFrameMeta === "function") {
		annoAiRebuildFrameMeta(imName, Object.keys(info.removedAddedLabels || {}).length
			? { removedAddedLabels: info.removedAddedLabels }
			: null);
	}
	if (typeof annoAiClearUndoSelection === "function") annoAiClearUndoSelection();
	_aiFrameListSig = "";
	if (typeof syncAiReviewUi === "function") syncAiReviewUi();
	if (window.AnnoLive && AnnoLive.refresh) AnnoLive.refresh();
}

function removeHighlightedObj() {
    var hadAi = typeof annoAiHasAny === "function" && annoAiHasAny() && !annoAiIsTriageOnly();
    var info = { removedAi: false, removedAddedLabels: {}, removedCount: 0 };
    if (hadAi && !window.__aiSkipDeleteSync) {
        info = annoAiCollectRemovedAiInfo(highlighted);
    }
    brd.suspendUpdate();
    brd.removeObject(brd.infobox);
    brd.initInfobox();
    for (var a = highlighted, b = 0, c = a.length; b < c; b++) {
        if (a[b].ancestors)
            for (var d in a[b].ancestors) brd.removeObject(a[b].ancestors[d]);
        void 0 === a[b].annotation || "" !== a[b].annotation.brand && "" !== a[b].annotation.tpoint || nullAnnoFlag--;
		// if(nullAnnoFlag<0){nullAnnoFlag=0}					  
        brd.removeObject(a[b])
    }
    highlighted.length = 0;
    brd.unsuspendUpdate();
    resetGUIAnnoInfo();
    /* Plain Z (and only user deletes) must keep AI list / reasons / auto_ok consistent.
       removeAllObj also calls this helper — never store/wipe during board reloads. */
    if (hadAi && window.__liveUserDelete && !window.__aiSkipDeleteSync) {
        annoAiSyncAfterUserDelete(info);
    }
}

function removeAllObj() {
    var hadAi = typeof annoAiHasAny === "function" && annoAiHasAny() && !annoAiIsTriageOnly();
    var info = { removedAi: false, removedAddedLabels: {}, removedCount: 0 };
    var list, i, poly;
    /* X removes polys before removeHighlightedObj runs — capture AI flags first. */
    if (hadAi && window.__liveUserDelete) {
        list = [];
        if (typeof brd !== "undefined" && brd && brd.objectsList) {
            for (i = 0; i < brd.objectsList.length; i++) {
                poly = brd.objectsList[i];
                if (!poly || poly._liveSuggest) continue;
                if (typeof poly.getType === "function" && poly.getType() !== "polygon") continue;
                if (poly.getAttribute && poly.getAttribute("visible") === false) continue;
                list.push(poly);
            }
        }
        info = annoAiCollectRemovedAiInfo(list);
    }
    brd.suspendUpdate();
    brd.removeObject(brd.infobox);
    brd.initInfobox();
    var a = brd.objects,
        b;
    for (b in a)
        if (a[b] && "polygon" == a[b].elType && !1 != a[b].getAttribute("visible")) {
            var c = a[b].getParents();
            brd.removeObject(a[b]);
            for (var d in c) brd.removeObject(c[d])
        }
    brd.unsuspendUpdate();
    window.__aiSkipDeleteSync = true;
    try {
        removeHighlightedObj();
    } finally {
        window.__aiSkipDeleteSync = false;
    }
    nullAnnoFlag = 0;
    resetGUIAnnoInfo();
    if (hadAi && window.__liveUserDelete) {
        annoAiSyncAfterUserDelete(info);
    }
}

function removePresetObj(a) {
    allAnnotations.presets[a] = []
}

highlighted.push = function(a, b) {
    switch (b.elType) {
        case "polygon":
            if (-1 == this.indexOf(b)) {
                b.setAttribute({
                    fillColor: "none"
                });
                for (var c = 0, d = b.borders.length; c < d; c++) b.borders[c].setAttribute({
                    strokewidth: highlightstrokecolorwidth,
					strokecolor: highlightstrokecolor
                });
                0 == highlighted.length ? updateGUIAnnoInfo(b) : resetGUIAnnoInfo();
                var _rPush = Array.prototype.push.apply(this, [b]);
                if (window.AnnoBoxLink && AnnoBoxLink.schedule) AnnoBoxLink.schedule();
                return _rPush;
            }
            b.setAttribute({
                fillColor: "none"
            });
            applyAiReviewStyle(b);
            2 == highlighted.length && (c = highlighted.slice(0),  c.splice(this.indexOf(b), 1), updateGUIAnnoInfo(c[0]));
            1 == highlighted.length && resetGUIAnnoInfo();
            var _rSplice = Array.prototype.splice.apply(this, [this.indexOf(b), 1]);
            if (window.AnnoBoxLink && AnnoBoxLink.schedule) AnnoBoxLink.schedule();
            return _rSplice;
    }
};

function updateGUIAnnoInfo(a) {
    var gr = a.annotation.group,
		br = a.annotation.brand,
        tp = a.annotation.tpoint;
    if ("" == br ){ 
		$("#brands ul li").removeClass('selected');
		$("#tpoints ul li").removeClass('selected');
	}else{ 
		$("#brands ul li").removeClass('selected');
		$("#tpoints ul li").removeClass('selected');
		
		if ( prefs.conns.hasOwnProperty( gr+"__"+br ) ) { // GIA TIN PERIPTOSI POU EXEI ALLAKSEI TO ONOMA BRAND-GROUP I EXEI AFAIRETHEI KATI AP TA DUO
			$("#brands ul li[id='"+gr+"__"+br+"']").addClass('selected')
			brandScrollTo();
			fillTouchpoints( gr+"__"+br ); 
			$("#tpoints ul li").filter(function () { return $(this).text() === tp; }).first().addClass("selected")
			tpointsInit();
		}
	}
}

function resetGUIAnnoInfo() {
    $("#brands ul li").removeClass('selected');
    $("#tpoints ul li").removeClass('selected');
	$("#tpoints ul").remove();
}

function highlightAllObj() {
    brd.suspendUpdate();
    var a = brd.objects,
        b;
    for (b in a) a[b] && "polygon" == a[b].getType() && !1 != a[b].getAttribute("visible") && -1 == highlighted.indexOf(a[b]) && highlighted.push(brd, a[b]);
    brd.unsuspendUpdate()
}

function highlightNull() {
    brd.suspendUpdate();
    var a = brd.objects,
        b;
    for (b in a) a[b] && "polygon" == a[b].getType() && ""== a[b].annotation.brand && !1 != a[b].getAttribute("visible") && -1 == highlighted.indexOf(a[b]) && highlighted.push(brd, a[b]);
    brd.unsuspendUpdate()
}

function dehighlightAllObj() {
    brd.suspendUpdate();
    var a = brd.objects,
        b;
    for (b in a) a[b] && "polygon" == a[b].getType() && !1 != a[b].getAttribute("visible") && -1 != highlighted.indexOf(a[b]) && highlighted.push(brd, a[b]);
    brd.unsuspendUpdate()
	$("#brands").scrollTop(0)
}

function removePolygon(a) {
    void 0 === a.annotation || "" !== a.annotation.brand && "" !== a.annotation.tpoint || nullAnnoFlag--;
	// if(nullAnnoFlag<0){nullAnnoFlag=0}						   
    brd.removeObject(brd.infobox);
    brd.initInfobox(); - 1 < highlighted.indexOf(a) && highlighted.push(brd, a);
    for (var b in a.ancestors) brd.removeObject(a.ancestors[b]);
    brd.removeObject(a);
    if (window.AnnoBoxLink && AnnoBoxLink.cleanup) AnnoBoxLink.cleanup();
}

function checkPolyCoords(a) {
    var b = a.ancestors[Object.keys(a.ancestors)[0]].X();
    1 > b ? b = 1 : b > imWidth && (b = imWidth);
    var c = a.ancestors[Object.keys(a.ancestors)[0]].Y();
    1 > c ? c = 1 : c > imHeight && (c = imHeight);
    var d = a.ancestors[Object.keys(a.ancestors)[2]].X();
    1 > d ? d = 1 : d > imWidth && (d = imWidth);
    var e = a.ancestors[Object.keys(a.ancestors)[2]].Y();
    1 > e ? e = 1 : e > imHeight && (e = imHeight);
    brd.suspendUpdate();
    a.ancestors[Object.keys(a.ancestors)[0]].moveTo([b, c]);
    a.ancestors[Object.keys(a.ancestors)[2]].moveTo([d, e]);
    if (10 > a.borders[0].L() ||
        10 > a.borders[1].L()) return brd.unsuspendUpdate(), !0;
    brd.unsuspendUpdate();
    return !1
}

function getPolyStartDiag(a) {
    var b = a.getParents()[0],
        c = brd.objects[b].X(),
        b = brd.objects[b].Y(),
        d = a.getParents()[2];
    a = brd.objects[d].X();
    d = brd.objects[d].Y();
    return {
        start: [c, b],
        diag: [a, d]
    }
}

function createPolygon(a, b) {		// pasted preset
    var c = brd.create("point", a, {
            size: 2,
            strokeColor: dotstrokecolor,
            fillColor: "none",
            showinfobox: !1,
            name: "",
            withLabel: !1
        }),
		d = brd.create("point", b, {
            size: 2,
            strokeColor: dotstrokecolor,
            fillColor: "none",
            showinfobox: !1,
            name: "",
            withLabel: !1
        }),
		e = brd.create("point", [ function(){ 
            return c.X()
        }, function() {
            return d.Y()
        }], {
            size: 2,
            strokeColor: dotstrokecolor,
            fillColor: "#CC0000",
            name: "",
            withLabel: !1
        }),
        g = brd.create("point", [function() {
            return d.X()
        }, function() {
            return c.Y()
        }], {
            size: 2,
            strokeColor: dotstrokecolor,
            fillColor: "#CC0000",
            name: "",
            withLabel: !1
        }),
		f = brd.create("polygon", [c, e, d, g], {
            name: "",
            withLabel: !1,
            hasInnerPoints: !0,
            fillColor: "none",
            highlightFillColor: mouseoverfillcolor,
            borders: {
                strokeWidth: boxborderwidth,
                strokeColor: boxborder,
                highlightStrokeColor: highlightstrokecolor
            }
        });
    f.annotation = {
        group: "",
        brand: "",
        tpoint: "",
        hits: 0
    };
    f.on("move", function(a) {
        c.setAttribute({
            size: 8
        });
        brd.renderer.highlight(this);
        brd.updateInfobox(g)
    });
    f.on("out", function(a) {
        c.setAttribute({
            size: 2
        })
    });
    c.on("move", function(a) {        
		this.setAttribute({
            size: 8
        })
    });
    c.on("out", function(a) {
        this.setAttribute({
            size: 2
        })
    });
    c.on("down", function(a) {
        c.on("up", function(a) {
            removePolygon(f)
        })
    });
    d.on("down", function(a) {
        d.on("up", function(a) {
            checkPolyCoords(f) ? removePolygon(polygon) : (brd.removeObject(brd.infobox), brd.initInfobox(), brd.updateInfobox(f.ancestors[Object.keys(f.ancestors)[3]]), c.setAttribute({
                size: 8
            }))
        })
    });
    for (var h in f.borders) f.borders[h].visProp.highlight = !1;
    return f
}

function clonePolyInvisible(a) {
    var b = getPolyStartDiag(a);
    a = a.annotation;
    b = createPolygon(b.start, b.diag);
    b.setAttribute({
        visible: !1
    });
    for (var c in b.ancestors) b.ancestors.hasOwnProperty(c) && b.ancestors[c].setAttribute({
        visible: !1
    });
    b.annotation = {};
    b.annotation.conn = a.conn;
    b.annotation.brand = a.brand;
    b.annotation.tpoint = a.tpoint;
    b.annotation.hits = a.hits;
    return b
}

function createPreset(x) {
	var a = [];
    for ( b = 0 ; b < highlighted.length; b++) {
		var d = getPolyStartDiag(highlighted[b]),
		e = highlighted[b].annotation;
        d.annotation = {};
		if ( e.brand!=="" && e.tpoint!=="" ) { 
			d.annotation.group = e.group;
			d.annotation.brand = e.brand;
			d.annotation.tpoint = e.tpoint;
			d.annotation.hits = 1;
			a.push(d)
			new Noty({ type: 'success', theme: 'mint', layout: 'bottomRight',  text: 'η μνήμη αποθηκεύτηκε στο <b>: '+x+'</b>',  progressBar: false, timeout: 1000 }).show()
		}
		else{
			new Noty({ type: 'error', theme: 'mint', layout: 'topRight',  text: 'έχεις αποθηκεύσει κενό annotation',  timeout: 3000,  closeWith: ['click', 'button'],}).show();
		}

    }
	return a
}

function storePreset(a) {
	if ( highlighted.length>0 ){
		removePresetObj(a);
		var b = createPreset(a);
		allAnnotations.presets[a] = b
	}
	else {
		new Noty({ type: 'error',  layout: 'topRight',  text: 'κανένα επιλεγμένο τετράγωνο',  timeout: 3000,  closeWith: ['click', 'button'],}).show();
	}
}

var lastBoxTap = { id: "", at: 0 };
function noteBoxTap(poly) {
	if (!poly) return false;
	if (window.AnnoBoxLink && AnnoBoxLink.onBoxClick && AnnoBoxLink.onBoxClick(poly)) return true;
	var id = String(poly.id || "");
	var now = Date.now();
	if (id && id === lastBoxTap.id && now - lastBoxTap.at < 450) {
		lastBoxTap = { id: "", at: 0 };
		if (window.AnnoSuggest && AnnoSuggest.edit) AnnoSuggest.edit(poly);
		return true;
	}
	lastBoxTap = { id: id, at: now };
	return false;
}

function boxIsLocked(poly) {
	return !!(poly && poly.annotation && poly.annotation.locked);
}

function applyBoxLock(poly) {
	var on = boxIsLocked(poly), k, pt;
	if (!poly) return;
	applyAiReviewStyle(poly);
	if (poly.ancestors) {
		for (k in poly.ancestors) {
			pt = poly.ancestors[k];
			if (pt && pt.setAttribute) pt.setAttribute({ fixed: !!on });
		}
	}
}

function toggleBoxLock() {
	var list = highlighted, i, lock = false;
	if (!list || !list.length) return;
	for (i = 0; i < list.length; i++) if (!boxIsLocked(list[i])) lock = true;
	for (i = 0; i < list.length; i++) {
		if (!list[i] || !list[i].annotation) continue;
		list[i].annotation.locked = lock;
		applyBoxLock(list[i]);
	}
	storeAnnotationImg();
}

function storeD(a) {
    removePresetObj(a);
	
	for (var x = [], b = 0, c = highlighted.length; b < c; b++) {
		var d = getPolyStartDiag(highlighted[b]),
		e = highlighted[b].annotation;
        if (!e) continue;
        d.annotation = {};
			d.annotation.group = e.group;
			d.annotation.brand = e.brand;
			d.annotation.tpoint = e.tpoint;
			d.annotation.hits = 1;
			if (e.locked) d.annotation.locked = true;	// R-locked: pasted at the same spot, still locked
			if (e.linkGroup) d.annotation.linkGroup = String(e.linkGroup);
			x.push(d)
    }
	
    allAnnotations.presets[a] = x
}

function pastePreset(a) {
	endPresetGrab();
	dehighlightAllObj();
    a = allAnnotations.presets[a];
    if (!a || !a.length) return;
    brd.suspendUpdate();
    var made = [], linkMap = {};

    for (var b = 0, c = a.length; b < c; b++) {
        var d = a[b].annotation,
        e = createPolygon(a[b].start, a[b].diag);
        e.annotation = {};
        e.annotation.group = d.group;
        e.annotation.brand = d.brand;
        e.annotation.tpoint = tpointText(d.tpoint);
        e.annotation.hits = 1;
        e.annotation.timestamp = new Date().toISOString();
        if (d.linkGroup) e.annotation.linkGroup = remapPastedLinkGroup(linkMap, d.linkGroup);
        if (d.locked) {
            e.annotation.locked = true;
            applyBoxLock(e);
            continue;
        }

		highlighted.push(brd, e);
        made.push(e);
    }
    brd.unsuspendUpdate();
    beginPresetGrab(made);
}

function pasteLastPreset(a) {
	endPresetGrab();
	dehighlightAllObj();
    a = allAnnotations.presets[a];
    if (!a || !a.length) return;
    brd.suspendUpdate();
    var made = [], linkMap = {};

    for (var b = 0, c = a.length; b < c; b++) {
        var d = a[b].annotation,
        e = createPolygon(a[b].start, a[b].diag);
        e.annotation = {};
		e.annotation.group = d.group;
        e.annotation.brand = d.brand;
        e.annotation.tpoint = tpointText(d.tpoint);
        e.annotation.hits = 1;
        e.annotation.timestamp = new Date().toISOString();
        if (d.linkGroup) e.annotation.linkGroup = remapPastedLinkGroup(linkMap, d.linkGroup);
        if (d.locked) {
            e.annotation.locked = true;
            applyBoxLock(e);
            continue;
        }
        made.push(e);
    }
    brd.unsuspendUpdate();
    beginPresetGrab(made);
}

function pointerOverBox(e) {
    var board = document.getElementById("box");
    if (!board || !e) return false;
    var r = board.getBoundingClientRect();
    return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
}

function grabBBox() {
    if (!presetGrab) return null;
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, i, a, b;
    for (i = 0; i < presetGrab.pairs.length; i++) {
        a = presetGrab.pairs[i][0];
        b = presetGrab.pairs[i][1];
        if (!a || !b) continue;
        minX = Math.min(minX, a.X(), b.X());
        maxX = Math.max(maxX, a.X(), b.X());
        minY = Math.min(minY, a.Y(), b.Y());
        maxY = Math.max(maxY, a.Y(), b.Y());
    }
    if (minX === Infinity) return null;
    return { minX: minX, minY: minY, maxX: maxX, maxY: maxY, w: maxX - minX, h: maxY - minY };
}

function shiftPresetGrab(dx, dy) {
    var box = grabBBox();
    if (!box) return;
    if (imWidth > 0 && box.w <= imWidth) {
        if (box.minX + dx < 1) dx = 1 - box.minX;
        if (box.maxX + dx > imWidth) dx = imWidth - box.maxX;
    }
    if (imHeight > 0 && box.h <= imHeight) {
        if (box.minY + dy < 1) dy = 1 - box.minY;
        if (box.maxY + dy > imHeight) dy = imHeight - box.maxY;
    }
    brd.suspendUpdate();
    var i, a, b;
    for (i = 0; i < presetGrab.pairs.length; i++) {
        a = presetGrab.pairs[i][0];
        b = presetGrab.pairs[i][1];
        if (!a || !b) continue;
        a.moveTo([a.X() + dx, a.Y() + dy]);
        b.moveTo([b.X() + dx, b.Y() + dy]);
    }
    brd.unsuspendUpdate();
}

function scalePresetGrab(factor) {
    if (!presetGrab) return;
    var box = grabBBox();
    if (!box || box.w < 1 || box.h < 1) return;
    if (factor < 1 && (box.w * factor < 12 || box.h * factor < 12)) return;
    var cx = (box.minX + box.maxX) / 2, cy = (box.minY + box.maxY) / 2, i, a, b;
    brd.suspendUpdate();
    for (i = 0; i < presetGrab.pairs.length; i++) {
        a = presetGrab.pairs[i][0];
        b = presetGrab.pairs[i][1];
        if (!a || !b) continue;
        a.moveTo([cx + (a.X() - cx) * factor, cy + (a.Y() - cy) * factor]);
        b.moveTo([cx + (b.X() - cx) * factor, cy + (b.Y() - cy) * factor]);
    }
    brd.unsuspendUpdate();
}

function presetCenter() {
    if (!presetGrab) return null;
    var sx = 0, sy = 0, n = 0, i, a, b;
    for (i = 0; i < presetGrab.pairs.length; i++) {
        a = presetGrab.pairs[i][0];
        b = presetGrab.pairs[i][1];
        if (!a || !b || typeof a.X !== "function" || typeof b.X !== "function") continue;
        sx += (a.X() + b.X()) / 2;
        sy += (a.Y() + b.Y()) / 2;
        n++;
    }
    if (!n) return null;
    return [sx / n, sy / n];
}

function snapPresetToCursor() {
    if (!presetGrab || !presetPointer || !pointerOverBox(presetPointer) || !brd) return;
    var usr, center;
    try { usr = brd.getUsrCoordsOfMouse(presetPointer); } catch (err) { return; }
    if (!usr) return;
    center = presetCenter();
    if (!center) return;
    shiftPresetGrab(usr[0] - center[0], usr[1] - center[1]);
}

var presetDragRaf = 0;

function flushPresetDrag() {
    presetDragRaf = 0;
    if (!presetGrab || !brd) return;
    var dx = presetGrab.pendingDx || 0, dy = presetGrab.pendingDy || 0;
    presetGrab.pendingDx = 0;
    presetGrab.pendingDy = 0;
    if (Math.abs(dx) + Math.abs(dy) < 0.01) return;
    var t0 = performance.now();
    shiftPresetGrab(dx, dy);
    if (window.AnnoPerf && typeof AnnoPerf.mark === "function") {
        AnnoPerf.mark("drag", "drag_move", performance.now() - t0, {
            pairs: presetGrab.pairs ? presetGrab.pairs.length : 0
        });
    }
}

function beginPresetGrab(polys, quiet) {
    endPresetGrab();
    if (!polys || !polys.length || !brd) return;
    var pairs = [], i, poly, parents;
    for (i = 0; i < polys.length; i++) {
        poly = polys[i];
        if (!poly || !poly.getParents) continue;
        parents = poly.getParents();
        if (!parents || parents.length < 3 || !brd.objects[parents[0]] || !brd.objects[parents[2]]) continue;
        pairs.push([brd.objects[parents[0]], brd.objects[parents[2]], poly]);
        poly.setAttribute({ fillColor: "rgba(240,180,41,0.28)" });
    }
    if (!pairs.length) return;
    presetGrab = { pairs: pairs, last: null, pendingDx: 0, pendingDy: 0 };
    if (presetPointer && pointerOverBox(presetPointer)) {
        try { presetGrab.last = brd.getUsrCoordsOfMouse(presetPointer); } catch (err) {}
    }
    if (!quiet) snapPresetToCursor();
    var board = document.getElementById("box");
    if (board) board.classList.add("preset-grab");
    if (quiet) return;
    new Noty({
        type: "info",
        theme: "mint",
        layout: "bottomRight",
        text: "Σύρε για τη θέση, ροδέλα για το μέγεθος, κλικ για να μείνει",
        progressBar: false,
        timeout: 1600
    }).show();
}

function endPresetGrab() {
    if (presetDragRaf) {
        try { cancelAnimationFrame(presetDragRaf); } catch (e) {}
        presetDragRaf = 0;
    }
    if (!presetGrab) return;
    if ((presetGrab.pendingDx || 0) || (presetGrab.pendingDy || 0)) flushPresetDrag();
    var i, poly;
    for (i = 0; i < presetGrab.pairs.length; i++) {
        poly = presetGrab.pairs[i][2];
        if (poly && poly.setAttribute) poly.setAttribute({ fillColor: "none" });
    }
    presetGrab = null;
    var board = document.getElementById("box");
    if (board) board.classList.remove("preset-grab");
}

function movePresetGrab(e) {
    if (!presetGrab || !brd) return;
    if (!pointerOverBox(e)) {
        presetGrab.last = null;
        return;
    }
    var usr;
    try { usr = brd.getUsrCoordsOfMouse(e); } catch (err) { return; }
    if (!usr) return;
    if (!presetGrab.last) {
        presetGrab.last = usr;
        return;
    }
    var dx = usr[0] - presetGrab.last[0], dy = usr[1] - presetGrab.last[1];
    presetGrab.last = usr;
    if (Math.abs(dx) + Math.abs(dy) < 0.01) return;
    /* Coalesce raw mousemove storms into one board update per animation frame.
       Without this, every event called unsuspendUpdate() and lag compounded as
       brd.groups / objects grew over a long session. */
    presetGrab.pendingDx = (presetGrab.pendingDx || 0) + dx;
    presetGrab.pendingDy = (presetGrab.pendingDy || 0) + dy;
    if (presetDragRaf) return;
    presetDragRaf = requestAnimationFrame(flushPresetDrag);
}

document.addEventListener("mousemove", function (e) {
    presetPointer = e;
    movePresetGrab(e);
}, true);
// Right-click on the canvas: on a box = copy it (like Ctrl+C), on empty canvas = paste (like Ctrl+V).
var RIGHT_CLICK_SKIP = "#livePredictChips, #livePredictBar";
function boxAtPointer(e) {
    var usr, id, o, sd, x, y, best = null, bestArea = Infinity, area;
    try { usr = brd.getUsrCoordsOfMouse(e); } catch (err) { return null; }
    if (!usr) return null;
    for (id in brd.objects) {
        o = brd.objects[id];
        if (!o || o.elType !== "polygon" || !o.annotation || o.getAttribute("visible") === false) continue;
        try { sd = getPolyStartDiag(o); } catch (err) { continue; }
        x = [Math.min(sd.start[0], sd.diag[0]), Math.max(sd.start[0], sd.diag[0])];
        y = [Math.min(sd.start[1], sd.diag[1]), Math.max(sd.start[1], sd.diag[1])];
        if (usr[0] < x[0] || usr[0] > x[1] || usr[1] < y[0] || usr[1] > y[1]) continue;
        area = (x[1] - x[0]) * (y[1] - y[0]);
        if (area <= bestArea) { best = o; bestArea = area; }
    }
    return best;
}
function mouseCopyPaste(e) {
    var poly, p = allAnnotations.presets && allAnnotations.presets["alt+f12"];
    if (!brd || !brd.renderer) return;
    poly = boxAtPointer(e);
    if (poly) {
        if (poly._liveSuggest) return;
        if (highlighted.indexOf(poly) < 0) {
            dehighlightAllObj();
            highlighted.push(brd, poly);
        }
        storePreset("alt+f12");
    } else if (p && p.length) {
        presetPointer = e;
        pastePreset("alt+f12");
    } else {
        new Noty({ type: "error", theme: "mint", layout: "bottomRight", text: "κανένα αντίγραφο· δεξί κλικ πάνω σε τετράγωνο για αντιγραφή", progressBar: false, timeout: 1500 }).show();
    }
}
function rightClickTarget(e) {
    var board = document.getElementById("box");
    if (e.button !== 2 || !board || !board.contains(e.target)) return false;
    return !(e.target.closest && e.target.closest(RIGHT_CLICK_SKIP));
}
document.addEventListener("pointerdown", function (e) {
    if (rightClickTarget(e)) e.stopPropagation();
}, true);
document.addEventListener("contextmenu", function (e) {
    if (rightClickTarget({ button: 2, target: e.target })) e.preventDefault();
}, true);
document.addEventListener("mousedown", function (e) {
    if (rightClickTarget(e)) {
        var wasGrab = !!presetGrab;
        e.preventDefault();
        e.stopPropagation();
        endPresetGrab();
        if (!wasGrab) mouseCopyPaste(e);
        return;
    }
    if (!presetGrab) return;
    var board = document.getElementById("box");
    var inside = board && (e.target === board || board.contains(e.target));
    endPresetGrab();
    if (inside) {
        e.preventDefault();
        e.stopPropagation();
    }
}, true);
function onPresetWheel(e) {
    if (!presetGrab || !pointerOverBox(e)) return;
    e.preventDefault();
    e.stopPropagation();
    var dy = e.deltaY;
    if (dy === undefined || dy === 0) dy = -(e.wheelDelta || 0) / 3;
    if (!dy) return;
    var factor = Math.exp(-dy / 500);
    if (factor < 0.82) factor = 0.82;
    if (factor > 1.22) factor = 1.22;
    scalePresetGrab(factor);
}
document.addEventListener("wheel", onPresetWheel, { capture: true, passive: false });
document.addEventListener("mousewheel", onPresetWheel, { capture: true, passive: false });

function makePolyVisible(a) {
    var b = {},
        b = "object" === typeof a ? a : brd.objects[a];
    a = b.getParents();
    for (var c = 0, d = a.length - 1; c < d; c++) brd.objects[a[c]].setAttribute({
        visible: !0
    });
    b.setAttribute({
        visible: !0
    })
}

function makePolyInvisible(a) {
    var b = {},
        b = "object" === typeof a ? a : brd.objects[a];
    a = b.getParents();
    for (var c = 0, d = a.length - 1; c < d; c++) brd.objects[a[c]].setAttribute({
        visible: !1
    });
    b.setAttribute({
        visible: !1
    })
}

function checkImagePart(a, b, c, d) {
    return c < a / 4 ? d < b / 2 ? "B" : "E" : c >= a / 4 && c < a / 2 ? d < b / 4 ? "B" : d >= 3 * b / 4 ? "E" : "A" : c >= a / 2 && c < 3 * a / 4 ? d < b / 4 ? "C" : d >= 3 * b / 4 ? "D" : "A" : d < b / 2 ? "C" : "D"
}

function hour24ToSecs(a) {
    var b = "",
        b = "number" == typeof a ? a.toString() : a,
        b = b.replace(/:/g, "");
    a = 0;
    if (4 <= b.length) {
        a = parseInt(b.substr(0, 2), 10);
        var c = parseInt(b.substr(2, 2), 10),
            d = 0;
        6 <= b.length && (d = 6 == b.length ? parseInt(b.substr(4, 2), 10) : 0);
        a = 3600 * a + 60 * c + d
    }
    return a
}

function secsToHour24(a) {
    var b = 0,
        b = "string" == typeof a ? parseInt(a, 10) : a;
    a = Math.floor(b / 3600);
    var c = Math.floor((b - 3600 * a) / 60),
        b = b - 3600 * a - 60 * c;
    10 > a && (a = "0" + a);
    10 > c && (c = "0" + c);
    10 > b && (b = "0" + b);
    return a + ":" + c + ":" + b
}

function isKeyPressed(event) {
    if (event.shiftKey) {
        return 1;
    } else {
        return 0;
    }
}

$('#toptoggle i').click(function(){
	var open = $('#toppanel').is(':visible');
	$('#toppanel').stop(true, true)[open ? 'hide' : 'show']();
	$('#toptoggle i').toggleClass('fa-arrow-circle-o-down fa-arrow-circle-o-up');
	refitLoadedBoard();
})
var switchToInput = function () {
	var thisId = $(this).attr('id')
    var $input = $("<input>", {
        val: $(this).text(),
        type: "text"
    });
    $input.addClass("editable").attr('id', thisId);
    $(this).replaceWith($input);
	$input.on('keyup', function (e) {
		if (e.keyCode == 13) {
			$input.blur()
		}
	});
    $input.on("blur", switchToSpan);
    $input.select();
};
var switchToSpan = function () {
	var thisId = $(this).attr('id')
    var $span = $("<span>", {
        text: $(this).val()
    });
    $span.addClass("editable").attr('id', thisId);
    $(this).replaceWith($span);
    $span.on("click", switchToInput);
	if ( thisId == "projectName" ){ 
		prefs.projectName = $('span#projectName').text()
		allAnnotations.project = prefs.projectName;
		if (window.AnnoSync && AnnoSync.noteProject) AnnoSync.noteProject(prefs.projectName);
	}
	if ( thisId == "AnnotatorName" ){ 
		prefs.AnnotatorName = $('span#AnnotatorName').text()
		allAnnotations.Annotator = prefs.AnnotatorName;
	}
};
$("span.editable").on("click", switchToInput);

syncCarryToggle();
try { colsFolded = localStorage.getItem("annotool.colsFolded") === "1"; } catch (e) {}
syncColsFoldClass();
$("#btn_foldcols").on("click", function () { setColsFolded(!colsFolded); });
var boardFitTimer = 0;
window.addEventListener("resize", function () {
	clearTimeout(boardFitTimer);
	boardFitTimer = setTimeout(refitLoadedBoard, 200);
});



// Multi-select on the canvas: Shift+drag = rubber band, Shift+click = toggle, Delete/Backspace = delete all selected, Esc = clear.
var MS = { sel: [], gesture: null, layer: null, boxes: null, band: null, pill: null, raf: 0, sig: "", ptr: false, swallowClick: false };
var MS_SKIP = RIGHT_CLICK_SKIP + ", #annoMultiSel";
function msBoard() { return document.getElementById("box"); }
function msValid(p) {
    return !!(p && typeof brd !== "undefined" && brd && brd.objects && p.id && brd.objects[p.id] === p && p.getAttribute && p.getAttribute("visible") !== false);
}
function msPrune() {
    var next = [], i;
    for (i = 0; i < MS.sel.length; i++) if (msValid(MS.sel[i])) next.push(MS.sel[i]);
    if (next.length !== MS.sel.length) MS.sel = next;
}
function msScreenRect(p) {
    var sd = getPolyStartDiag(p);
    var c1 = new JXG.Coords(JXG.COORDS_BY_USER, sd.start, brd);
    var c2 = new JXG.Coords(JXG.COORDS_BY_USER, sd.diag, brd);
    var x1 = c1.scrCoords[1], y1 = c1.scrCoords[2], x2 = c2.scrCoords[1], y2 = c2.scrCoords[2];
    return { left: Math.min(x1, x2), top: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) };
}
function msKick() {
    if (!MS.raf) MS.raf = requestAnimationFrame(msTick);
}
function msTick() {
    MS.raf = 0;
    msPaint();
    if (MS.sel.length || MS.gesture) MS.raf = requestAnimationFrame(msTick);
}
function msEnsureLayer(board) {
    if (MS.layer && MS.layer.parentNode === board) return;
    MS.layer = document.createElement("div");
    MS.layer.id = "annoMultiSel";
    MS.boxes = document.createElement("div");
    MS.band = document.createElement("div");
    MS.band.className = "msBand";
    MS.band.style.display = "none";
    MS.pill = document.createElement("div");
    MS.pill.className = "msPill";
    MS.pill.style.display = "none";
    MS.layer.appendChild(MS.boxes);
    MS.layer.appendChild(MS.band);
    MS.layer.appendChild(MS.pill);
    board.appendChild(MS.layer);
    MS.sig = "";
}
function msBandRect() {
    var board = msBoard(), g = MS.gesture, bb, x0, y0, x1, y1;
    if (!board || !g || !g.moved) return null;
    bb = board.getBoundingClientRect();
    x0 = g.x0 - bb.left; y0 = g.y0 - bb.top; x1 = g.x1 - bb.left; y1 = g.y1 - bb.top;
    return { left: Math.min(x0, x1), top: Math.min(y0, y1), width: Math.abs(x1 - x0), height: Math.abs(y1 - y0) };
}
function msPaint() {
    var board = msBoard(), rects = [], i, r, sig, band, html = "";
    msPrune();
    if (!board || (!MS.sel.length && !MS.gesture)) {
        if (MS.layer && MS.layer.parentNode) MS.layer.parentNode.removeChild(MS.layer);
        MS.layer = null;
        MS.sig = "";
        return;
    }
    msEnsureLayer(board);
    for (i = 0; i < MS.sel.length; i++) {
        try { r = msScreenRect(MS.sel[i]); } catch (err) { continue; }
        rects.push(r);
    }
    band = msBandRect();
    sig = rects.map(function (q) { return [q.left, q.top, q.width, q.height].map(Math.round).join(","); }).join(";") + "|" + (band ? [band.left, band.top, band.width, band.height].map(Math.round).join(",") : "") + "|" + MS.sel.length;
    if (sig === MS.sig) return;
    MS.sig = sig;
    for (i = 0; i < rects.length; i++) {
        r = rects[i];
        html += '<div class="msBox" style="left:' + Math.round(r.left) + "px;top:" + Math.round(r.top) + "px;width:" + Math.round(r.width) + "px;height:" + Math.round(r.height) + 'px"></div>';
    }
    MS.boxes.innerHTML = html;
    if (band) {
        MS.band.style.display = "block";
        MS.band.style.left = Math.round(band.left) + "px";
        MS.band.style.top = Math.round(band.top) + "px";
        MS.band.style.width = Math.round(band.width) + "px";
        MS.band.style.height = Math.round(band.height) + "px";
    } else MS.band.style.display = "none";
    if (MS.sel.length) {
        MS.pill.textContent = MS.sel.length + " επιλεγμένα · Del διαγραφή · Esc ακύρωση";
        MS.pill.style.display = "block";
    } else MS.pill.style.display = "none";
}
function msClear() {
    if (!MS.sel.length) return;
    MS.sel = [];
    msKick();
}
function msToggle(p) {
    var at = MS.sel.indexOf(p);
    if (at >= 0) MS.sel.splice(at, 1);
    else MS.sel.push(p);
    MS.sig = "";
    msKick();
}
function msAddInRect(rect) {
    var id, o, r, cx, cy;
    for (id in brd.objects) {
        o = brd.objects[id];
        if (!o || o.elType !== "polygon" || !o.annotation || !msValid(o) || MS.sel.indexOf(o) >= 0) continue;
        try { r = msScreenRect(o); } catch (err) { continue; }
        cx = r.left + r.width / 2;
        cy = r.top + r.height / 2;
        if (cx >= rect.left && cx <= rect.left + rect.width && cy >= rect.top && cy <= rect.top + rect.height) MS.sel.push(o);
    }
    MS.sig = "";
}
function msToast(text) {
    try { new Noty({ type: "success", theme: "mint", layout: "bottomRight", text: text, progressBar: false, timeout: 1500 }).show(); } catch (err) {}
}
function msDeleteSelected() {
    var list = [], locked = 0, i, p, gone = 0, info;
    msPrune();
    for (i = 0; i < MS.sel.length; i++) {
        if (typeof boxIsLocked === "function" && boxIsLocked(MS.sel[i])) locked++;
        else list.push(MS.sel[i]);
    }
    if (!list.length) {
        if (locked) msToast(locked + " κλειδωμένα· δεν διαγράφηκαν");
        return;
    }
    info = (typeof annoAiCollectRemovedAiInfo === "function")
        ? annoAiCollectRemovedAiInfo(list)
        : { removedAi: false, removedAddedLabels: {}, removedCount: list.length };
    window.__liveBatchDelete = true;
    brd.suspendUpdate();
    try {
        for (i = 0; i < list.length; i++) {
            p = list[i];
            if (!msValid(p)) continue;
            removePolygon(p);
            gone++;
        }
    } finally {
        brd.unsuspendUpdate();
        window.__liveBatchDelete = false;
    }
    if (typeof window.__liveBatchFinish === "function") window.__liveBatchFinish();
    MS.sel = locked ? MS.sel.filter(msValid) : [];
    MS.sig = "";
    try { if (typeof resetGUIAnnoInfo === "function") resetGUIAnnoInfo(); } catch (err) {}
    info.removedCount = gone;
    if (typeof annoAiHasAny === "function" && annoAiHasAny() && !annoAiIsTriageOnly()) {
        if (typeof annoAiSyncAfterUserDelete === "function") annoAiSyncAfterUserDelete(info);
        else {
            try { if (typeof storeAnnotationImg === "function") storeAnnotationImg(); } catch (err2) {}
        }
    } else {
        try { if (typeof storeAnnotationImg === "function") storeAnnotationImg(); } catch (err3) {}
    }
    msKick();
    msToast("Διαγράφηκαν " + gone + (locked ? " (" + locked + " κλειδωμένα έμειναν)" : ""));
}
function msEditable(el) {
    var tag = el && el.tagName ? el.tagName.toLowerCase() : "";
    return tag === "input" || tag === "textarea" || tag === "select" || !!(el && el.isContentEditable);
}
function msStartTarget(e) {
    var board = msBoard();
    if (e.button !== 0 || !e.shiftKey || (typeof presetGrab !== "undefined" && presetGrab) || !board || !board.contains(e.target)) return false;
    return !(e.target.closest && e.target.closest(MS_SKIP));
}
function msEndGesture(e, cancel) {
    var g = MS.gesture, rect;
    MS.gesture = null;
    setTimeout(function () { MS.swallowClick = false; }, 0);
    if (!g || cancel) { MS.sig = ""; msKick(); return; }
    if (g.moved) {
        rect = (function () {
            var bb = msBoard().getBoundingClientRect();
            var x0 = g.x0 - bb.left, y0 = g.y0 - bb.top, x1 = g.x1 - bb.left, y1 = g.y1 - bb.top;
            return { left: Math.min(x0, x1), top: Math.min(y0, y1), width: Math.abs(x1 - x0), height: Math.abs(y1 - y0) };
        })();
        msAddInRect(rect);
    } else {
        var hit = boxAtPointer(e);
        if (hit) msToggle(hit);
    }
    MS.sig = "";
    msKick();
}
document.addEventListener("pointerdown", function (e) {
    if (msStartTarget(e)) { MS.ptr = true; e.stopPropagation(); }
}, true);
document.addEventListener("pointerup", function (e) {
    if (MS.ptr) { MS.ptr = false; e.stopPropagation(); }
}, true);
document.addEventListener("mousedown", function (e) {
    var board = msBoard();
    if (msStartTarget(e)) {
        e.preventDefault();
        e.stopPropagation();
        MS.gesture = { x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY, moved: false };
        MS.swallowClick = true;
        msKick();
        return;
    }
    if (e.button === 0 && MS.sel.length && !(typeof presetGrab !== "undefined" && presetGrab) && board && board.contains(e.target) && !(e.target.closest && e.target.closest(MS_SKIP)) && !boxAtPointer(e)) msClear();
}, true);
document.addEventListener("mousemove", function (e) {
    var g = MS.gesture;
    if (!g) return;
    if (!e.buttons) { msEndGesture(e, true); return; }
    g.x1 = e.clientX;
    g.y1 = e.clientY;
    if (!g.moved && Math.abs(g.x1 - g.x0) + Math.abs(g.y1 - g.y0) > 4) g.moved = true;
    e.preventDefault();
    e.stopPropagation();
}, true);
document.addEventListener("mouseup", function (e) {
    if (!MS.gesture) return;
    e.preventDefault();
    e.stopPropagation();
    msEndGesture(e, false);
}, true);
document.addEventListener("click", function (e) {
    if (!MS.swallowClick) return;
    MS.swallowClick = false;
    e.preventDefault();
    e.stopPropagation();
}, true);
document.addEventListener("keydown", function (e) {
    var key = e.key;
    if (e.ctrlKey || e.altKey || e.metaKey || msEditable(e.target)) return;
    if (key === "Escape" || key === "Esc") {
        if (MS.gesture) msEndGesture(e, true);
        msClear();
        /* Also clear AI triage selection when present (after multi-select clear). */
        if (typeof annoAiClearUndoSelection === "function" &&
            (_aiUndoHover.selectedNeedle || _aiUndoHover.selectedKey)) {
            annoAiClearUndoSelection();
        }
        return;
    }
    if ((key === "Delete" || key === "Backspace" || key === "Del") && (MS.sel.length)) {
        msPrune();
        if (!MS.sel.length) return;
        e.preventDefault();
        e.stopPropagation();
        msDeleteSelected();
    }
}, true);
