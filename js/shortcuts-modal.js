(function () {
	"use strict";
	var GROUPS = [
		{
			title: "Πλοήγηση & Frames",
			items: [
				[["A", "D"], "Προηγούμενο / επόμενο frame"],
				[["Shift", "D"], "Απόρριψη προτάσεων (ως negatives) + επόμενο frame"],
				[["←", "→"], "Γρήγορη μετακίνηση ανά frame"]
			]
		},
		{
			title: "Κουτιά & Προβλέψεις",
			items: [
				[["Διπλό κλικ", "σε πρόβλεψη"], "Αποδοχή & επιλογή κουτιού για γρήγορη αλλαγή location/brand"],
				[["R"], "Κλείδωμα κουτιού (αντιγράφεται στην ίδια θέση με D)"],
				[["Del"], "Διαγραφή επιλεγμένου κουτιού"],
				[["Ctrl", "C / V"], "Αντιγραφή / επικόλληση κουτιού (ή δεξί κλικ στο canvas)"],
				[["Ctrl", "Z"], "Αναίρεση τελευταίας ενέργειας"],
				[["Shift", "Z"], "Αναίρεση AI αλλαγής του hovered κουτιού (relabel / Gemini+ / διαγραφή)"],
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
