(function () {
	"use strict";
	var GROUPS = [
		{
			title: "Πλοήγηση & Frames",
			items: [
				[["A", "S"], "Προηγούμενο / επόμενο frame"],
				[["Shift", "D"], "Απόρριψη προτάσεων (ως negatives) + επόμενο frame"],
				[["←", "→"], "Γρήγορη μετακίνηση ανά frame"]
			]
		},
		{
			title: "Κουτιά & Προβλέψεις",
			items: [
				[["Διπλό κλικ", "σε πρόβλεψη"], "Αποδοχή & επιλογή κουτιού για γρήγορη αλλαγή location/brand"],
				[["R"], "Κλείδωμα κουτιού (αντιγράφεται στην ίδια θέση με D)"],
				[["Z"], "Διαγραφή επιλεγμένου κουτιού"],
				[["Del"], "Διαγραφή επιλεγμένων (multi-select)"],
				[["Ctrl", "C / V"], "Αντιγραφή / επικόλληση κουτιού (ή δεξί κλικ στο canvas)"],
				[["Ctrl", "Z"], "Αναίρεση τελευταίας ενέργειας"],
				[["🔗"], "Κουμπί πάνω από το κουτί: σύνδεση 2 κομματιών (hits=1 στο JSON)"]
			]
		},
		{
			title: "Προβολή & Βοήθεια",
			items: [
				[[";"], "Εμφάνιση / απόκρυψη λεζαντών brand | location"],
				[["⋮⋮ Προβλ."], "Σύρσιμο για μετακίνηση μπάρας (διπλό κλικ επαναφορά)"],
				[["?"], "Άνοιγμα / κλείσιμο αυτού του παραθύρου (Esc κλείσιμο)"]
			]
		}
	];

	var AI_BATCH_SECTION_HTML =
		'<div class="annoScGroup annoScAiBatch" id="annoScAiBatch">' +
			'<h4>AI Batch — έλεγχος καρέ</h4>' +
			'<p class="annoScLead">Όταν το JSON έχει AI review (<code>aiStatus</code>), ανοίγει σταθερός πίνακας AI δεξιά της εικόνας (φίλτρα, αιτία, αναίρεση, λίστα αλλαγών). Η εικόνα δεν μετατοπίζεται. Τα χρώματα των περιγραμμάτων δείχνουν τον τύπο αλλαγής:</p>' +
			'<ul class="annoScSwatches" aria-label="Χρώματα περιγραμμάτων AI">' +
				'<li><span class="annoScSwatch annoScSwatch-added" aria-hidden="true"></span><span><strong>Διακεκομμένο τιρκουάζ</strong> — κουτί που πρόσθεσε το Gemini (<code>added</code>)</span></li>' +
				'<li><span class="annoScSwatch annoScSwatch-relabel" aria-hidden="true"></span><span><strong>Πορτοκαλί (συνεχές)</strong> — relabel (αλλαγή brand/location από το AI)</span></li>' +
				'<li><span class="annoScSwatch annoScSwatch-deleted" aria-hidden="true"></span><span><strong>Απαλό ροζ «φάντασμα»</strong> — κουτί που διέγραψε το AI· δεν πιάνει το ποντίκι και δεν εμποδίζει σχεδίαση/επιλογή</span></li>' +
				'<li><span class="annoScSwatch annoScSwatch-uncertain" aria-hidden="true"></span><span><strong>Διακεκομμένο κεχριμπαρί</strong> — αβέβαιο κουτί (<code>uncertain</code>)</span></li>' +
			'</ul>' +
			'<p class="annoScNote">Το κανονικό κείμενο ετικέτας (brand | location) παραμένει ορατό· δεν υπάρχει πλέον σήμα <code>AI +</code> πάνω στην εικόνα.</p>' +
			'<h5 class="annoScSub">Κουμπί ↩ πάνω στην εικόνα</h5>' +
			'<p class="annoScNote">Εμφανίζεται <em>μόνο</em> όταν το ποντίκι είναι πάνω στο σχετικό κουτί (ή στη γραμμή της λίστας). Τοποθετείται <strong>έξω</strong> από το κουτί, δίπλα σε γωνία (γυρνάει πλευρά κοντά στα άκρα της εικόνας).</p>' +
			'<ul class="annoScBullets">' +
				'<li><strong>Relabel:</strong> επαναφέρει το προηγούμενο brand|location</li>' +
				'<li><strong>Gemini added:</strong> αφαιρεί μόνο αυτό το προτεινόμενο κουτί</li>' +
				'<li><strong>Deleted (φάντασμα):</strong> επαναφέρει το διαγραμμένο κουτί</li>' +
			'</ul>' +
			'<div class="annoScRow"><span>Αναίρεση AI αλλαγής του hovered κουτιού (όχι το απλό Z)</span><span class="annoScKeys"><kbd>Shift</kbd> <kbd>Z</kbd></span></div>' +
			'<div class="annoScRow"><span>Διαγραφή επιλεγμένου κουτιού (όπως πριν)</span><span class="annoScKeys"><kbd>Z</kbd></span></div>' +
			'<h5 class="annoScSub">Πίνακας AI (δεξιά) &amp; αποδοχή</h5>' +
			'<ul class="annoScBullets">' +
				'<li>Όλα τα AI controls (φίλτρα Όλα / Προς έλεγχο / AI OK, badge, αιτία, Αναίρεση, λίστα) μένουν στον δεξιό πίνακα· πάνω στην εικόνα μένουν μόνο περίγραμμα / hover / ↩</li>' +
				'<li>Κλικ σε γραμμή επιλέγει το κουτί (ισχυρό περίγραμμα)· παραμένει επιλεγμένο μέχρι άλλη γραμμή ή καθαρισμό· hover κάνει preview</li>' +
				'<li>Αν το επιλεγμένο κουτί είναι εκτός zoom, το view μετακινείται ώστε να φαίνεται</li>' +
				'<li><kbd>Shift</kbd>+<kbd>Z</kbd> δρα στο hovered ή στο επιλεγμένο · η απλή <kbd>Z</kbd> διαγραφή συγχρονίζει λίστα / <code>auto_ok</code></li>' +
				'<li>Η αιτία Gemini (<code>aiReason</code>) εμφανίζεται στη λίστα κάτω από την ετικέτα</li>' +
				'<li><kbd>→</kbd> / Next δέχεται τις τρέχουσες AI προτάσεις του καρέ· το καρέ σημειώνεται ως αποδεκτό</li>' +
				'<li><strong>Αναίρεση αλλαγών frame</strong> — όλες οι AI αλλαγές του ανοιχτού καρέ</li>' +
				'<li><strong>Αναίρεση AI (N)</strong> — bulk: ζεύγη relabel, διαγραφές, Gemini added, ή όλα μαζί</li>' +
				'<li>Το κουμπί AI στον πίνακα τον μαζεύει/ανοίγει χωρίς να καλύπτει brands / locations</li>' +
			'</ul>' +
			'<h5 class="annoScSub">Μόνο διαχωρισμός AI OK &amp; προέλεγχος</h5>' +
			'<ul class="annoScBullets">' +
				'<li>Στο Online AI Batch (anno-server ≥ 0.7.33): checkbox «Μόνο διαχωρισμός AI OK» — το Gemini χωρίζει καρέ σε AI OK / προς έλεγχο χωρίς να αγγίζει τα κουτιά YOLO</li>' +
				'<li>Checkbox «Προέλεγχος με δείγμα» + όριο % (προεπιλογή 40): τρέχει αυτόματο δείγμα· αν το AI OK είναι χαμηλό, η εργασία μένει σε <code>precheck_failed</code> με «Συνέχισε ούτως ή άλλως» / Ακύρωση</li>' +
				'<li>Οι επιλογές θυμούνται στο <code>localStorage</code>· σε παλιότερα pods τα νέα checkbox κρύβονται</li>' +
				'<li>Σε triage-only αποτέλεσμα: παραμένουν τα φίλτρα Όλα / Προς έλεγχο / AI OK, εμφανίζεται ελληνική αιτία («Ίσως λείπει…», «Πιθανώς λάθος κουτί…», «Πιθανώς λάθος ετικέτα…») και <em>δεν</em> εμφανίζονται κουμπιά αναίρεσης</li>' +
			'</ul>' +
			'<h5 class="annoScSub">Μαζική αφαίρεση Gemini added</h5>' +
			'<ul class="annoScBullets">' +
				'<li>Μετράει / αφαιρεί μόνο καρέ που <em>δεν</em> έχεις ακόμη αποδεχτεί με → / Next</li>' +
				'<li>Checkbox «και στα καρέ που έχω ήδη δει» (off by default): όταν είναι on, μετρήσεις / φίλτρα μεγέθους / δείγματα / μαζική αφαίρεση περιλαμβάνουν και καρέ με <code>aiUserAccepted</code></li>' +
				'<li>Χειροκίνητα επεξεργασμένα κουτιά (που έχασαν το <code>aiReview: added</code>) μένουν ανέπαφα</li>' +
				'<li>Ανά label: εύρος μεγέθους (μεγαλύτερη πλευρά σε px) και φίλτρο «μικρότερα από … px» με ζωντανό πλήθος</li>' +
				'<li>«Αφαίρεση όλων (φίλτρο)» απενεργοποιείται αν το πεδίο μεγέθους είναι κενό ή το πλήθος είναι 0· με ενεργή αναζήτηση εφαρμόζεται μόνο στα ορατά labels</li>' +
				'<li>Δείγματα: λίγα crops με περίγραμμα, φορτώνονται όταν ανοίξεις τη λίστα</li>' +
				'<li>Αναζήτηση στην κορυφή φιλτράρει όλες τις ενότητες· δεν ενεργοποιεί συντομεύσεις annotator</li>' +
				'<li>Επιβεβαίωση πριν από μαζική αφαίρεση· «Αναίρεση τελευταίας μαζικής αφαίρεσης» επαναφέρει και τα κουτιά από αποδεκτά καρέ όσο μένει ανοιχτή η συνεδρία</li>' +
				'<li>Όταν αφαιρούνται τα added ενός label, φεύγει και το σχετικό <code>missing: label</code>· καθαρά καρέ γίνονται <code>auto_ok</code></li>' +
			'</ul>' +
		'</div>';

	function buildModal() {
		if (document.getElementById("annoShortcutsOverlay")) return;
		var ov = document.createElement("div");
		ov.id = "annoShortcutsOverlay";
		var html = '<div id="annoShortcutsCard" role="dialog" aria-label="Συντομεύσεις">' +
			'<header><h3>Συντομεύσεις & Οδηγίες Annotool</h3><button id="annoShortcutsClose" type="button" title="Κλείσιμο (Esc)">✕</button></header>';
		GROUPS.forEach(function (g) {
			html += '<div class="annoScGroup"><h4>' + g.title + '</h4>';
			g.items.forEach(function (it) {
				var ks = it[0].map(function (k) { return '<kbd>' + k + '</kbd>'; }).join(" ");
				html += '<div class="annoScRow"><span>' + it[1] + '</span><span class="annoScKeys">' + ks + '</span></div>';
			});
			html += '</div>';
		});
		html += AI_BATCH_SECTION_HTML;
		html += '</div>';
		ov.innerHTML = html;
		ov.addEventListener("click", function (e) { if (e.target === ov) toggle(false); });
		document.body.appendChild(ov);
		var closeBtn = document.getElementById("annoShortcutsClose");
		if (closeBtn) closeBtn.addEventListener("click", function () { toggle(false); });
	}

	function toggle(force) {
		buildModal();
		var ov = document.getElementById("annoShortcutsOverlay");
		if (!ov) return;
		var open = typeof force === "boolean" ? force : !ov.classList.contains("is-open");
		ov.classList.toggle("is-open", open);
	}

	function mountButton() {
		var old = document.getElementById("btn_shortcuts");
		if (old && old.parentNode) old.parentNode.removeChild(old);
		var host = document.getElementById("title") || document.getElementById("imagestools");
		if (!host) return;
		var wrap = document.createElement("span");
		wrap.id = "annoHelpWrap";
		var b = document.createElement("button");
		b.id = "btn_shortcuts";
		b.type = "button";
		b.textContent = "?";
		b.setAttribute("aria-label", "Συντομεύσεις και οδηγίες");
		var tip = document.createElement("span");
		tip.id = "annoHelpHoverTip";
		tip.textContent = "Συντομεύσεις & οδηγίες (κλικ ή πάτα ?)";
		b.addEventListener("click", function () { toggle(); b.blur(); });
		wrap.appendChild(b);
		wrap.appendChild(tip);
		host.appendChild(wrap);
	}

	/* Instant full-name hover tooltip for Brands & Locations lists */
	function mountListHoverTip() {
		if (document.getElementById("annoNameHoverTip")) return;
		var tip = document.createElement("div");
		tip.id = "annoNameHoverTip";
		document.body.appendChild(tip);
		var activeEl = null;

		function hide() {
			activeEl = null;
			tip.classList.remove("is-on");
		}
		function pickItem(target) {
			if (!target || !target.closest) return null;
			var container = target.closest("#brands, #tpoints");
			if (!container) return null;
			var item = target.closest("li, option, .brand, .tpoint, label, span, div");
			if (!item || item === container) return null;
			if (item.children && item.children.length > 2) return null;
			return item;
		}
		function showFor(el) {
			var txt = (el.textContent || "").replace(/\s+/g, " ").trim();
			if (!txt || txt.length < 4) { hide(); return; }
			var clipped = (el.scrollWidth > el.clientWidth + 1);
			if (!clipped && el.parentElement && el.parentElement.scrollWidth > el.parentElement.clientWidth + 1) clipped = true;
			if (!clipped && txt.length < 14) { hide(); return; }
			activeEl = el;
			tip.textContent = txt;
			tip.classList.add("is-on");
			var r = el.getBoundingClientRect();
			var tw = tip.offsetWidth || 180;
			var th = tip.offsetHeight || 28;
			var left = Math.max(8, Math.min(window.innerWidth - tw - 8, r.left - tw - 10));
			if (left < 8 || r.left < tw + 18) left = Math.max(8, Math.min(window.innerWidth - tw - 8, r.left));
			var top = Math.max(8, Math.min(window.innerHeight - th - 8, r.top - 2));
			tip.style.left = Math.round(left) + "px";
			tip.style.top = Math.round(top) + "px";
		}

		document.addEventListener("mouseover", function (e) {
			var el = pickItem(e.target);
			if (!el) { if (activeEl) hide(); return; }
			if (el !== activeEl) showFor(el);
		}, true);
		document.addEventListener("scroll", hide, true);
		document.addEventListener("mousedown", hide, true);
	}

	document.addEventListener("keydown", function (e) {
		var tag = (e.target && e.target.tagName || "").toLowerCase();
		if (tag === "input" || tag === "textarea" || tag === "select" || (e.target && e.target.isContentEditable)) return;
		if (e.key === "?" && !e.ctrlKey && !e.metaKey && !e.altKey) {
			e.preventDefault();
			toggle();
		} else if (e.key === "Escape") {
			var ov = document.getElementById("annoShortcutsOverlay");
			if (ov && ov.classList.contains("is-open")) { e.preventDefault(); toggle(false); }
		}
	});

	function init() {
		mountButton();
		mountListHoverTip();
	}
	if (document.readyState === "loading") {
		document.addEventListener("DOMContentLoaded", init);
	} else {
		init();
	}
})();
