
// Delivery export merges same brand+tpoint on a frame into one annotation.
// Geometry is the highest-confidence instance (earliest box when confidence
// is missing or tied), matching predict_to_json.dedupe_brand_tpoint.
// hits is the sum of the instances' hits, so hits=1 boxes become a count
// and a single legacy box keeps the hits it already stored.
// The live file and localStorage stay per-instance; only the download is merged.
function mergeOnExportEnabled() {
    var box = document.getElementById("mergeOnExport");
    if (box) return !!box.checked;
    try { return localStorage.getItem("annotool.mergeOnExport") !== "0"; }
    catch (err) { return true; }
}

function annotationConfidence(ann) {
    if (!ann) return null;
    var c = ann.confidence;
    if ((c === undefined || c === null || c === "") && ann.conf != null) c = ann.conf;
    if (typeof c === "string") c = parseFloat(c);
    if (typeof c === "number" && isFinite(c)) return c;
    return null;
}

function instanceHits(ann) {
    var h = parseInt(ann && ann.hits, 10);
    return h >= 1 ? h : 1;
}

function deliveryAnnotation(ann, hits) {
    var out = {
        startPoint: ann.startPoint,
        diagPoint: ann.diagPoint,
        group: ann.group,
        brand: ann.brand,
        tpoint: ann.tpoint,
        hits: hits
    };
    if (ann.timestamp) out.timestamp = ann.timestamp;
    return out;
}

function mergeFrameAnnotations(list) {
    var order = [], groups = {}, i, ann, key, items, best, bestC, c, hits, j, out = [];
    list = list || [];
    for (i = 0; i < list.length; i++) {
        ann = list[i];
        if (!ann) continue;
        key = String(ann.brand) + "\0" + String(ann.tpoint);
        if (!groups[key]) {
            groups[key] = [];
            order.push(key);
        }
        groups[key].push(ann);
    }
    for (i = 0; i < order.length; i++) {
        items = groups[order[i]];
        best = items[0];
        bestC = annotationConfidence(best);
        for (j = 1; j < items.length; j++) {
            c = annotationConfidence(items[j]);
            if (c == null) continue;
            if (bestC == null || c > bestC) {
                best = items[j];
                bestC = c;
            }
        }
        hits = 0;
        var seenLinks = {};
        for (j = 0; j < items.length; j++) {
            var lg = items[j].linkGroup;
            if (lg !== undefined && lg !== null && String(lg).trim() !== "") {
                var lk = String(lg).trim();
                if (!seenLinks[lk]) {
                    seenLinks[lk] = true;
                    hits += 1;
                }
            } else {
                hits += instanceHits(items[j]);
            }
        }
        out.push(deliveryAnnotation(best, hits));
    }
    return out;
}

function stripLiveMeta(doc) {
    if (!doc) return doc;
    delete doc.syncedAt;
    delete doc.reviewed;
    delete doc.rejected;
    delete doc.modelFamily;
    delete doc.modelChoice;
    delete doc.currentImageIndex;
    return doc;
}

function imagesForOpenFolder(images) {
    var out = {}, i, name, entry;
    images = images || {};
    if (typeof imIndices === "undefined" || !imIndices || !imIndices.length) return {};
    for (i = 0; i < imIndices.length; i++) {
        name = imIndices[i];
        if (!name) continue;
        entry = (typeof frameImageEntry === "function") ? frameImageEntry(images, name) : images[name];
        if (entry) out[name] = entry;
    }
    return out;
}

function imagesForDelivery(images) {
    var out = {}, name, copy, k;
    images = images || {};
    if (!mergeOnExportEnabled()) return images;
    for (name in images) {
        if (!images.hasOwnProperty(name)) continue;
        if (!images[name]) { out[name] = images[name]; continue; }
        copy = {};
        for (k in images[name]) if (images[name].hasOwnProperty(k)) copy[k] = images[name][k];
        copy.annotations = mergeFrameAnnotations(images[name].annotations || []);
        out[name] = copy;
    }
    return out;
}

function stripLockFlags(images) {
    var name, list, i;
    if (!images) return images;
    for (name in images) {
        if (!images.hasOwnProperty(name) || !images[name] || !images[name].annotations) continue;
        list = images[name].annotations;
        for (i = 0; i < list.length; i++) if (list[i]) {
            delete list[i].locked;
            delete list[i].linkGroup;
            delete list[i].fromSuggest;
            delete list[i].origin;
            delete list[i].suggest_class;
            delete list[i].suggest_conf;
            delete list[i].suggest_box;
        }
    }
    return images;
}

function deliveryPayload() {
    var payload = JSON.parse(JSON.stringify(allAnnotations));
    stripLiveMeta(payload);
    payload.images = imagesForOpenFolder(payload.images);
    if (mergeOnExportEnabled()) payload.images = imagesForDelivery(payload.images);
    stripLockFlags(payload.images);
    if (typeof annoAiAttachAll === "function") annoAiAttachAll(payload.images);
    return payload;
}

function withDeliveryImages(fn) {
    var saved = allAnnotations.images;
    var images = imagesForOpenFolder(saved);
    if (mergeOnExportEnabled()) images = imagesForDelivery(images);
    allAnnotations.images = images;
    try { return fn(); }
    finally { allAnnotations.images = saved; }
}

function downloadAnnotations() {
    if (0 < nullAnnoFlag){ 
		return new Noty({ type: 'error', theme: 'mint', layout: 'topRight',  text: 'έχεις NULL',  timeout: 1000,  closeWith: ['click', 'button'],}).show();
		imReadFlag = !1;
	}
	if( ""==$("#AnnotatorName").html() ){alert("please enter annotator name !");return!1};	
    $("#downloadAnn").blur();
    // if ("" == $("#projectFolder").val()) return !1;
    storeAnnotationImg();
	
	allAnnotations.prefs = prefs
    if (clusterGroups && clusterOrder.length > 1) {
        downloadOpenedClusters(true);
        return;
    }

    var raw = JSON.stringify(allAnnotations);
    localStorage.allAnnotations = raw;
    var delivered = JSON.stringify(deliveryPayload());
    saveAs(new Blob([delivered], {
        type: "application/json"
    }), allAnnotations.project.replace(/ /g,'_').replace(/---|--/g,'-') + "-" + allAnnotations.Annotator + "-" + timestamp() + ".json");
}

function imagesForCluster(name, fromImages) {
    var prefix = name + "/", images = fromImages || (allAnnotations.images || {}), out = {}, key, copy, bare, allowed = null, i, entry, names;
    if (typeof clusterGroups !== "undefined" && clusterGroups && clusterGroups[name] && clusterGroups[name].keys) {
        names = clusterGroups[name].keys;
        for (i = 0; i < names.length; i++) {
            entry = (typeof frameImageEntry === "function") ? frameImageEntry(images, names[i]) : images[names[i]];
            if (!entry || !entry.annotations || !entry.annotations.length) continue;
            bare = (typeof imageStem === "function") ? imageStem(names[i]) : String(names[i]).split("/").pop();
            if (out[bare]) continue;
            copy = JSON.parse(JSON.stringify(entry));
            copy.imageName = bare;
            out[bare] = copy;
        }
        return out;
    }
    for (key in images) {
        if (!images.hasOwnProperty(key) || key.indexOf(prefix) !== 0) continue;
        if (!images[key] || !images[key].annotations || !images[key].annotations.length) continue;
        bare = key.slice(prefix.length);
        copy = JSON.parse(JSON.stringify(images[key]));
        copy.imageName = bare;
        out[bare] = copy;
    }
    return out;
}

function clustersToExport() {
    var names = [], i, imgs;
    for (i = 0; i < clusterOrder.length; i++) {
        if (!clustersOpened[clusterOrder[i]]) continue;
        imgs = imagesForCluster(clusterOrder[i]);
        if (Object.keys(imgs).length) names.push(clusterOrder[i]);
    }
    return names;
}

function exportBase(cluster, stamp) {
    var proj = String(cluster || allAnnotations.project || "project").replace(/[\\/:*?"<>|]/g, "_").replace(/ /g, "_").replace(/---|--/g, "-");
    var who = String(allAnnotations.Annotator || "annotator");
    return proj + "-" + who + "-" + stamp;
}

function saveClusterJson(name, stamp, images) {
    var payload = JSON.parse(JSON.stringify(allAnnotations));
    stripLiveMeta(payload);
    payload.project = name;
    payload.images = images || imagesForCluster(name);
    if (mergeOnExportEnabled()) payload.images = imagesForDelivery(payload.images);
    stripLockFlags(payload.images);
    if (typeof annoAiAttachAll === "function") annoAiAttachAll(payload.images);
    payload.prefs = JSON.parse(JSON.stringify(prefs));
    payload.prefs.projectName = name;
    saveAs(new Blob([JSON.stringify(payload)], { type: "application/json" }), exportBase(name, stamp) + ".json");
}

function saveClusterCsv(name, stamp, images) {
    var saved = allAnnotations.images;
    images = images || imagesForCluster(name);
    if (mergeOnExportEnabled()) images = imagesForDelivery(images);
    allAnnotations.images = images;
    var output;
    try { output = videoCsvOutput(); }
    finally { allAnnotations.images = saved; }
    saveAs(new Blob([output], { type: "text/csv" }), exportBase(name, stamp) + "-Video.csv");
}

function downloadOpenedClusters(withJson) {
    storeAnnotationImg();
    var name = activeCluster;
    if (!name) return;
    clustersOpened[name] = true;
    applyClusterFileName(name);
    if (!Object.keys(imagesForCluster(name)).length) {
        new Noty({ type: "warning", theme: "mint", layout: "topRight", text: "αυτός ο φάκελος δεν έχει annotation", timeout: 1600 }).show();
        return;
    }
    var stamp = timestamp();
    if (withJson) saveClusterJson(name, stamp);
    saveClusterCsv(name, stamp);
}

function annotationStoreKey(name) {
    return "annotool.annotations:" + name;
}

function readStoredAnnotations(name) {
    var raw, snap;
    if (!name) return null;
    try {
        raw = localStorage.getItem(annotationStoreKey(name));
        if (!raw) return null;
        snap = JSON.parse(raw);
    } catch (e) { return null; }
    return (snap && typeof snap === "object") ? snap : null;
}

function rememberCurrentAnnotations() {
    var name = (typeof activeCluster !== "undefined" && activeCluster) || (allAnnotations && allAnnotations.project) || "";
    if (!name || typeof allAnnotations === "undefined" || !allAnnotations) return;
    try {
        localStorage.setItem(annotationStoreKey(name), JSON.stringify({
            images: allAnnotations.images || {},
            currentImage: allAnnotations.currentImage || "",
            imageNum: allAnnotations.imageNum || 0,
            presets: allAnnotations.presets || null
        }));
    } catch (e) {}
}

function hasFolderPrefixes(images) {
    var key;
    images = images || {};
    for (key in images) {
        if (Object.prototype.hasOwnProperty.call(images, key) && String(key).indexOf("/") !== -1) return true;
    }
    return false;
}

function boxedImages(images) {
    var out = {}, key, copy, bare;
    images = images || {};
    for (key in images) {
        if (!Object.prototype.hasOwnProperty.call(images, key) || !images[key] || !images[key].annotations || !images[key].annotations.length) continue;
        bare = String(images[key].imageName || key).split("/").pop();
        copy = JSON.parse(JSON.stringify(images[key]));
        copy.imageName = bare;
        out[bare] = copy;
    }
    return out;
}

function imagesOfCluster(name) {
    var currentName = (typeof activeCluster !== "undefined" && activeCluster) || (allAnnotations && allAnnotations.project) || "";
    var live = (allAnnotations && allAnnotations.images) || {};
    var out, snap;
    if (name && name === currentName) {
        out = imagesForCluster(name, live);
        if (Object.keys(out).length) return out;
        if (!hasFolderPrefixes(live)) return boxedImages(live);
    }
    snap = readStoredAnnotations(name);
    if (snap && snap.images) {
        out = imagesForCluster(name, snap.images);
        if (Object.keys(out).length) return out;
        if (!hasFolderPrefixes(snap.images)) return boxedImages(snap.images);
    }
    if (name !== currentName) {
        out = imagesForCluster(name, live);
        if (Object.keys(out).length) return out;
    }
    return {};
}

function workedClusterNames() {
    var names = [], i, name, images;
    if (typeof clusterOrder !== "undefined" && clusterOrder && clusterOrder.length) {
        for (i = 0; i < clusterOrder.length; i++) {
            name = clusterOrder[i];
            if (Object.keys(imagesOfCluster(name)).length) names.push(name);
        }
        return names;
    }
    name = (allAnnotations && allAnnotations.project) || "";
    images = imagesOfCluster(name);
    if (!Object.keys(images).length && allAnnotations && allAnnotations.images) images = boxedImages(allAnnotations.images);
    return Object.keys(images).length ? [name || "project"] : [];
}

function downloadWorkedClusters() {
    if (0 < nullAnnoFlag) {
        return new Noty({ type: "error", theme: "mint", layout: "topRight", text: "έχεις NULL", timeout: 1000, closeWith: ["click", "button"] }).show();
    }
    if ("" == $("#AnnotatorName").html()) { alert("please enter annotator name !"); return !1; }
    var btn = document.getElementById("exportWorkedBtn");
    if (btn) btn.blur();
    if (typeof storeAnnotationImg === "function") storeAnnotationImg();
    rememberCurrentAnnotations();
    var names = workedClusterNames();
    if (!names.length) {
        new Noty({ type: "warning", theme: "mint", layout: "topRight", text: "δεν υπάρχουν φάκελοι με annotation", timeout: 1600 }).show();
        return;
    }
    var stamp = timestamp();
    var i = 0;
    function next() {
        var name, images;
        if (i >= names.length) {
            new Noty({ type: "success", theme: "mint", layout: "topRight", text: "κατέβηκαν " + names.length + " φάκελοι (json + video.csv)", timeout: 2000 }).show();
            return;
        }
        name = names[i++];
        images = imagesOfCluster(name);
        saveClusterJson(name, stamp, images);
        saveClusterCsv(name, stamp, images);
        setTimeout(next, 400);
    }
    next();
}


function commonExportData(){
	var projArr=allAnnotations.project.split("_"),
	projStart = projArr[projArr.length-1] || "0000",	//an den to brei bazei 0000
	c = isNaN(hour24ToSecs(projStart))?0:hour24ToSecs(projStart),
	annoimgs = Object.keys(allAnnotations.images);
	annoimgs.sort(alphanumCase);

	var annorows=[], prev_annoimgObj= {};
	for (img in allAnnotations.images) {
		var 
		eachdata = allAnnotations.images[img],//px: {imageName: "00012", imageIndex: 11, width: 730, height: 410.625, annotations: Array(1), …}
		X = eachdata.width,
		Y = eachdata.height,
		imgarea = X*Y,
		imgannos = eachdata.annotations,
		n = 1<imgannos.length?0:1, //solus
		offset = parseInt(img) || eachdata.imageIndex,
		timeformat = secsToHour24(c + offset),
		imgannosObj = {};

		for (x=0; x<imgannos.length; x++) {//gia kathe anno tis eikonas
			// if( offset == parseInt(imIndices[imIndices.length-1]) )break;  //tassos : an einai to teleutaio frame
			var gr = imgannos[x].group,
			br = imgannos[x].brand,	//px: {startPoint: (see below), diagPoint: (see below), group: "CONCACAF", brand: "Allstate", tpoint: "LED Sign - Solo Sprint", …}
			tp = imgannos[x].tpoint,
			hts = imgannos[x].hits,
			start = imgannos[x].startPoint, //eg: [29.959722222222226, 34.94097222222223]	( topleft corner position )
			end = imgannos[x].diagPoint,	//eg: [41.94305555555551, 275.5225694444447] 	( bottomright corner position )
			loc = checkImagePart(X, Y, start[0] + Math.round((end[0]-start[0]) / 2 ), start[1] + Math.round((end[1]-start[1])/2)),
			boxW = Math.abs(end[0]-start[0]),	//box width
			boxH = Math.abs(end[1]-start[1]),	//box height
			sizeperc = Math.round(boxW*boxH / imgarea*1E5) / 1E3;
			// annorows[offset+"::"+br+"::"+tp+"::"+loc] = {		//AN XREIASTOUME KAI LOCATION DIAXORISMO
			annorows[offset+"::"+gr+"::"+br+"::"+tp] = {
				group : gr,
				brand : br,
				tpoint : tp,
				time : timeformat,
				duration : 1,
				solus : n,
				location: loc,
				size : sizeperc,
				hits : hts,
				avgHits : hts/1,
				frameNum : img,
				annoTimeOffset : offset
			}
		}
	}
	return annorows;
}

function generateVideoCSV(){
	if( ""==$("#AnnotatorName").html() ){alert("please enter annotator name !");return!1};
	var a=[];
	$("#generateVideoCSV").blur();
	if(""==$("#projectFolder").val())return!1;
	storeAnnotationImg();
    if (clusterGroups && clusterOrder.length > 1) {
        downloadOpenedClusters(false);
        return;
    }
	var output = withDeliveryImages(videoCsvOutput);
	window.URL = window.webkitURL || window.URL;
	saveAs(new Blob([output], {type: 'text/csv'}), allAnnotations.project.replace(/ /g,'_').replace(/---|--/g,'-') + "-" + allAnnotations.Annotator + "-" + timestamp() + "-Video.csv");
}

function videoCsvOutput() {
	var output="Brand\tLocation\tTime the brand is at screen\tDuration\tScreen Location\tScreen Size %\tTotal Hits\tAverage Hits\tSequence Frame Number\n";
	
	var annorows = commonExportData();
	
	annokeys=Object.keys(annorows);	
	annokeys.sort(alphanumCase);
	var prev="", current="";
	for ( var i=0; i<annokeys.length; i++ ) {
		if ( prev.length>0 ) {	//AN DEN EINAI TO PROTO
			current = annokeys[i]; 		// px: "34::Group:Allstate::Bib"
			if ( parseInt( current.split("::")[0] ) == parseInt( prev.split("::")[0] )+1 ) {	// AN EINAI SUNEXOMENO OFFSET AP TO PROIGOUMENO
				for ( j=0; j<annokeys.length-i; j++ ){	// GIA OLA TA EPOMENA
					if ( annokeys[i+j].split("::")[0] > annokeys[i].split("::")[0] ) {	//AN TO EPOMENO EXEI ALLO OFFSET TOTE BREAK
						break;
					}
						//AN TO PROIGOUMENO EXEI IDIO GROUP,BRAND,TPOINT
					if ( annorows.hasOwnProperty( prev.split("::")[0] +"::"+ annokeys[i+j].split("::")[1] +"::"+ annokeys[i+j].split("::")[2] +"::"+ annokeys[i+j].split("::")[3] ) ){
						// console.log(annokeys[i+j])
						prev = prev.split("::")[0] +"::"+ annokeys[i+j].split("::")[1] +"::"+ annokeys[i+j].split("::")[2] +"::"+ annokeys[i+j].split("::")[3]
						current = annokeys[i+j].split("::")[0] +"::"+ annokeys[i+j].split("::")[1] +"::"+ annokeys[i+j].split("::")[2] +"::"+ annokeys[i+j].split("::")[3]
						
						annorows[ current ].frameNum = annorows[ prev ].frameNum;
						annorows[ current ].time = annorows[ prev ].time;
						annorows[ current ].hits += annorows[ prev ].hits;
						annorows[ current ].duration += annorows[ prev ].duration;
						var avgVal = annorows[ current ].hits/annorows[ current ].duration;
						if ( Math.round(avgVal) !== avgVal ) {
							annorows[ current ].avgHits = (annorows[ current ].hits/annorows[ current ].duration).toFixed(3);
						}
						annorows[ current ].location = annorows[ prev ].location;
						annorows[ current ].solus = annorows[ prev ].solus;
						delete annorows[ prev ];
					}
				}
			}
		}
		prev = annokeys[i];
	}
	var finalrows = annorows;
	var finalkeys = Object.keys(finalrows);
	finalkeys.sort(alphanumCase);
	
	
	for( d=0; d<finalkeys.length; d++ ){	// Brand, Touchpoint, Frame, Time, Duration, Total Hits, Avg Hits, Location, Size
		output += finalrows [ finalkeys[d] ].brand + "\t" 
			+finalrows [ finalkeys[d] ].tpoint + "\t"
			+finalrows[ finalkeys[d] ].time + "\t"
			+finalrows[ finalkeys[d] ].duration + "\t"
			+finalrows[ finalkeys[d] ].location + "\t"
			+finalrows[ finalkeys[d] ].size.toFixed(3) + "\t"
			+finalrows[ finalkeys[d] ].hits + "\t"
			+finalrows[ finalkeys[d] ].avgHits + "\t"
			+(parseInt(finalrows[ finalkeys[d] ].frameNum)||finalrows[ finalkeys[d] ].frameNum) + "\n";
	}
	return output;
}

function generatePhotoCSV() {
	if(""==$("#AnnotatorName").html()){alert("please enter annotator name !");return!1};
    function a(d) {
        document.getElementById('modal-body').innerHTML = "<h3>" + d + " ||| " + (imIndices.length - 1) + "</h3>";
        // console.log(d + " ||| " + (imIndices.length - 1));
        var e = imIndices[d];
        if (allAnnotations.images.hasOwnProperty(e) && 0 < allAnnotations.images[e].annotations.length) {
            var g = function() {
                    if (k.DocumentName && k.ImageUniqueID)
                        for (var a = k.DocumentName, b = k.ImageUniqueID.split(","), d = 0, g = h.length; d < g; d++)
                            for (var n = h[d].brand, r = h[d].tpoint, q = h[d].hits, l = h[d].startPoint, A = h[d].diagPoint, y = Math.abs(A[0] - l[0]), l = Math.abs(A[1] - l[1]), y = Math.round(y * l / f * 1E5) / 1E3, n = {
                                    image: e,
                                    url: a,
                                    brand: n,
                                    tpoint: r,
                                    hits: q,
                                    percent: y
                                }, r = 0, q = b.length; r <
                                q; r++) c[b[r]] || (c[b[r]] = []), c[b[r]].push(n)
                },
                f = allAnnotations.images[e].width * allAnnotations.images[e].height,
                h = mergeOnExportEnabled() ? mergeFrameAnnotations(allAnnotations.images[e].annotations) : allAnnotations.images[e].annotations,
                k = {};
            allAnnotations.images[e].exifdata ? (k = allAnnotations.images[e].exifdata, g(), d < imIndices.length - 1 ? a(d + 1) : b()) : EXIF.getData(imAll[e], function() {
                k = allAnnotations.images[e].exifdata = this.exifdata;
                g();
                try {
                    d < imIndices.length - 1 ? a(d + 1) : b()
                } catch(e) {
                    console.log("Error", e);
                    //b();
                }
            })
        } else {
            //try {
                if (d < imIndices.length - 1) {
                    setTimeout(function() { a(d + 1); }, 1);
                    //console.log(d+1);
                    //a(d + 1);
                } else { 
                    b();
                }
            //} catch(e) {
                //console.log("Error", e);
                //b();
            //}
        }
    }

    function b() {
        var a = "ArtID\tPhotoID\tPhotoURL\tSponsor\tTouchpoint\tPercentage\tOther\n",
            b;
        for (b in c)
            for (var g = c[b], f = 0, h = g.length; f < h; f++) var k = g[f],
                a = a + (b + "\t" + k.image + "\t" + k.url + "\t" + k.brand + "\t" + k.tpoint + "\t" + k.percent + "\t" + k.hits + "\n");
		
		window.URL = window.webkitURL || window.URL;
		var contentType = 'text/csv';
		var csvFile = new Blob([a], {type: contentType});
		saveAs( csvFile, allAnnotations.project.replace(/ /g,'_').replace(/---|--/g,'-') + "-" + allAnnotations.Annotator + "-" + timestamp() + "-WebPhotos.csv" ); //v24.8
		hideSpinner()
    }
    $("#generatePhotoCSV").blur();
    if ("" == $("#projectFolder").val()) return !1;
	showSpinner();
    storeAnnotationImg();
    var c = {};
    a(0)
}

function generateNewsCSV() { //old news format
	if(""==$("#AnnotatorName").html()){alert("please enter annotator name !");return!1};
    var a = [];
    $("#generateNewsCSV").blur();
    if ("" == $("#projectFolder").val()) return !1;
    storeAnnotationImg();
    var savedNewsImages = allAnnotations.images;
    allAnnotations.images = imagesForOpenFolder(savedNewsImages);
    if (mergeOnExportEnabled()) allAnnotations.images = imagesForDelivery(allAnnotations.images);
    try {
    var b = "video";
        d = allAnnotations.project.split("_"),
        c = d[d.length - 1] || "0000",
        f = isNaN(hour24ToSecs(c)) ? 0 : hour24ToSecs(c),
        c = "Brand\tLocation\tTime the brand is at screen\tDuration\tSolus\tScreen Location\tScreen Size %\tTotal Hits\tAverage Hits\tSequence Frame Number\n";
    "news" == b && (c = "Brand\tLocation\tChannel\tDate\tDuration\tSolus\tScreen Location\tScreen Size %\tTotal Hits\tAverage Hits\tSequence Frame Number\n");
    var e = {},

        g = Object.keys(allAnnotations.images),
        l = g.length;
    g.sort(alphanumCase);
    for (var m = 0; m < l; m++) {
        var B = g[m],
            r = allAnnotations.images[B],
            x = "",
            q = "",
            p = "";
        if ("news" == b)
            for (var d = B.split("_"), h = 0, s = d.length - 1; h <= s; h++)
                if (isNaN(parseInt(d[h]))) x = d[h];
                else if (5 < d[h].length) {
            var q = "dd",
                n = "mm",
                t = "yy";
            6 <= d[h].length && (q = d[h].substr(0, 2), n = d[h].substr(2, 2), 12 < parseInt(d[h].substr(2,
                2)) && (q = d[h].substr(2, 2), n = d[h].substr(0, 2)), t = 8 == d[h].length ? d[h].substr(4, 4) : d[h].substr(4, 2));
            q = q + "/" + n + "/" + t
        } else p = d[h];
        for (var d = r.width, s = r.height, n = d * s, t = r.annotations, y = 1 < t.length ? 0 : 1, r = parseInt(B) || r.imageIndex, v = secsToHour24((f + r) % 43200), u = {}, h = 0, C = t.length; h < C; h++) {
            var z = t[h].brand,
                w = t[h].tpoint,
                D = t[h].hits,
                A = t[h].startPoint,
                E = t[h].diagPoint,
                G = checkImagePart(d, s, A[0] + Math.round((E[0] - A[0]) / 2), A[1] + Math.round((E[1] - A[1]) / 2)),
                F = Math.abs(E[0] - A[0]),
                A = Math.abs(E[1] - A[1]),
                F = Math.round(F * A /
                    n * 1E5) / 1E3;
            u[z + "::" + w] = {
                brand: z,
                tpoint: w,
                time: v,
                duration: 1,
                solus: y,
                location: G,
                size: F,
                hits: D,
                avgHits: D / 1,
                frameNum: B,
                annoTimeOffset: r,
                channel: x,
                date: q,
                newsId: p
            }
        }
        for (var k in e) !u.hasOwnProperty(k) || 1 < Math.abs(r - e[k].annoTimeOffset) || q !== e[k].date || x !== e[k].channel ? (a[e[k].time + "::" + e[k].brand + "::" + e[k].tpoint] = e[k], delete e[k]) : (e[k].annoTimeOffset = r, e[k].duration += 1, e[k].hits += u[k].hits, e[k].avgHits = Math.round(e[k].hits / e[k].duration * 10) / 10, delete u[k]);
        for (k in u) e[k] = u[k]
    }
    if (0 !== Object.keys(e).length)
        for (k in e) a[e[k].time +
            "::" + e[k].brand + "::" + e[k].tpoint] = e[k], delete e[k];
    k = Object.keys(a);
    f = k.length;
    k.sort(alphanumCase);
    for (m = 0; m < f; m++) e = k[m], c = "news" == b ? c + (a[e].brand + "\t" + a[e].tpoint + "\t" + a[e].channel + "\t" + a[e].date + "\t" + a[e].duration + "\t" + a[e].solus + "\t" + a[e].location + "\t" + a[e].size + "\t" + a[e].hits + "\t" + a[e].avgHits + "\t" + a[e].newsId + "\n") : c + (a[e].brand + "\t" 
	+ a[e].tpoint + "\t" 
	+ a[e].time + "\t" 
	+ a[e].duration + "\t" + 
	//a[e].solus + "\t" 
	+ a[e].location + "\t" 
	+ a[e].size + "\t" 
	+ a[e].hits + "\t" 
	+ a[e].avgHits + "\t" + (parseInt(a[e].frameNum) ||
        a[e].frameNum) + "\n");
	
	window.URL = window.webkitURL || window.URL;
	var contentType = 'text/csv';
	var csvFile = new Blob([c], {type: contentType});
	saveAs(csvFile, allAnnotations.project.replace(/ /g,'_').replace(/---|--/g,'-') + "-" + allAnnotations.Annotator + "-" + timestamp() + "-News.csv"); //v24.8
    } finally { allAnnotations.images = savedNewsImages; }
}

function generateNewsCSV_3(){ //from video.csv
	if(""==$("#AnnotatorName").html()){alert("please enter annotator name !");return!1};
	var a=[];$("#generateNewsCSV").blur();
	if(""==$("#projectFolder").val())return!1;
	storeAnnotationImg();
	var savedNews3 = allAnnotations.images;
	allAnnotations.images = imagesForOpenFolder(savedNews3);
	if (mergeOnExportEnabled()) allAnnotations.images = imagesForDelivery(allAnnotations.images);
	try {
	var hm=allAnnotations.project.split("_"),
	hm=hm[hm.length-1]||"0000", // gives 4 last digits OR 0000 if hm is false
	c=isNaN(hour24ToSecs(hm))?0:hour24ToSecs(hm), //gives hm time to seconds OR 0 if no time available
	
	b="Brand\tLocation\tFileName\tDuration\tSolus\tScreen Location\tScreen Size %\tTotal Hits\tAverage Hits\tSequence Frame Number\n",
	d={},
	e=Object.keys(allAnnotations.images),
	g=e.length;
	e.sort(alphanumCase);

	for(var f=0;f<g;f++){
		for(var h=e[f], //gives filename
			k=allAnnotations.images[h],
			C=k.width,
			v=k.height,
			z=C*v,
			p=k.annotations,
			n=1<p.length?0:1, //defines 0 or 1 for solus
			k=parseInt(h)||k.imageIndex, //filename to integer
			r=secsToHour24(c+k),
			q={},
			l=0,
			A=p.length;
			l<A;
			l++
			)
		{
			var y=p[l].brand,
			s=p[l].tpoint,
			w=p[l].hits,
			u=p[l].startPoint,
			x=p[l].diagPoint,
			t=checkImagePart(C,v,u[0]+Math.round((x[0]-u[0])/2),
			
			u[1]+Math.round((x[1]-u[1])/2)),
			B=Math.abs(x[0]-u[0]),
			u=Math.abs(x[1]-u[1]),
			B=Math.round(B*u/z*1E5)/1E3;q[y+"::"+s]={brand:y,tpoint:s,time:r,duration:1,solus:n,location:t,size:B,hits:w,avgHits:w/1,frameNum:h,annoTimeOffset:k}
		}
	for(var m in d)!q.hasOwnProperty(m)||1<Math.abs(k-d[m].annoTimeOffset)?(a[d[m].time+"::"+d[m].brand+"::"+d[m].tpoint]=d[m],delete d[m]):(d[m].annoTimeOffset=k,d[m].duration+=1,d[m].hits+=q[m].hits,d[m].avgHits=Math.round(d[m].hits/d[m].duration*10)/10,delete q[m]);
	for(m in q)d[m]=q[m]}m=Object.keys(a);
	c=m.length;m.sort(alphanumCase);
	for(f=0;f<c;f++)d=m[f],b+=a[d].brand+"\t"+a[d].tpoint+"\t"
	+a[d].frameNum.split('_')[0]+"_"+a[d].frameNum.split('_')[1]+"_"+a[d].frameNum.split('_')[2]+"\t"
	+a[d].duration+"\t"
	//+a[d].solus+"\t"+
	a[d].location+"\t"
	+a[d].size.toFixed(3)+"\t"+a[d].hits+"\t"+a[d].avgHits+"\t"+
	(parseInt(a[d].frameNum.split('_').pop().toString())||a[d].frameNum.split('_').pop().toString())+"\n";
	
	window.URL = window.webkitURL || window.URL;
	var contentType = 'text/csv';
	var csvFile = new Blob([b], {type: contentType});
	saveAs(csvFile, allAnnotations.project.replace(/ /g,'_').replace(/---|--/g,'-') + "-" + allAnnotations.Annotator + "-" + timestamp() + "-News.csv"); //v24.8
	} finally { allAnnotations.images = savedNews3; }
}

function videoALL(){ //unused
	downloadAnnotations();
	generateVideoCSV();
}

(function () {
	var box = document.getElementById("mergeOnExport");
	if (!box) return;
	var stored = null;
	try { stored = localStorage.getItem("annotool.mergeOnExport"); } catch (e) {}
	if (stored === "0") box.checked = false;
	box.addEventListener("change", function () {
		try { localStorage.setItem("annotool.mergeOnExport", box.checked ? "1" : "0"); } catch (e) {}
	});
})();