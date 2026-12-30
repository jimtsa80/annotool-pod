/* annotool admin panel (talks to anno_server; same login storage as the tool's Server mode) */
(function () {
	"use strict";
	var URL_KEY = "annotool.server.url", TOKEN_KEY = "annotool.server.token", USER_KEY = "annotool.server.user";
	function ls(k, v) { try { if (arguments.length === 1) return localStorage.getItem(k); if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} return null; }
	function base() { return String(ls(URL_KEY) || (/\.github\.io$/.test(location.hostname) ? "https://09u3eun0nejfkv-8000.proxy.runpod.net" : "http://127.0.0.1:8765")).replace(/\/+$/, ""); }
	function $(s) { return document.querySelector(s); }
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function api(method, path, body) {
		var h = { Authorization: "Bearer " + (ls(TOKEN_KEY) || "") }, init = { method: method, headers: h, cache: "no-store" };
		if (body !== undefined) { h["Content-Type"] = "application/json"; init.body = JSON.stringify(body); }
		return fetch(base() + path, init).then(function (r) {
			if (r.status === 401 || r.status === 403) { showLogin(r.status === 403 ? "χρειάζεται λογαριασμός admin" : ""); throw new Error("login"); }
			return r.text().then(function (t) {
				var d; try { d = JSON.parse(t); } catch (e) { d = t; }
				if (!r.ok) throw new Error((d && d.detail) || t);
				return d;
			});
		});
	}
	function fail(e) { if (e && e.message !== "login") alert(e.message || e); }
	function table(el, cols, rows) {
		var html = "<tr>" + cols.map(function (c) { return "<th>" + esc(c[0]) + "</th>"; }).join("") + "</tr>";
		rows.forEach(function (r) { html += "<tr>" + cols.map(function (c) { return "<td>" + (typeof c[1] === "function" ? c[1](r) : esc(r[c[1]])) + "</td>"; }).join("") + "</tr>"; });
		el.innerHTML = html;
	}
	function fmt(t) { return t ? new Date(t).toLocaleString("el-GR") : ""; }
	function fmtBytes(n) {
		n = Number(n) || 0;
		var u = ["B", "KB", "MB", "GB", "TB"], i = 0;
		while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
		return (i === 0 ? String(Math.round(n)) : (n < 10 ? n.toFixed(1) : n.toFixed(0))) + " " + u[i];
	}
	function showLogin(msg) {
		$("#app").hidden = true; $("#loginBox").hidden = false; $("#url").value = base();
		if (msg) $("#who").textContent = msg;
	}
	$("#loginForm").addEventListener("submit", function (e) {
		e.preventDefault();
		ls(URL_KEY, $("#url").value.trim() || null);
		fetch(base() + "/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: $("#user").value.trim(), password: $("#pass").value }) })
			.then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(d.detail || "login"); return d; }); })
			.then(function (d) { ls(TOKEN_KEY, d.token); ls(USER_KEY, JSON.stringify({ username: d.username, role: d.role })); $("#pass").value = ""; start(); })
			.catch(function (e2) { alert(e2.message); });
	});

	var users = [], families = [];
	var usersFilter = { q: "", role: "", status: "" };
	var famFilter = { q: "" };
	var selectedFam = null;
	var memState = null;
	var healthFilter = { q: "", status: "" };
	var actFilter = { q: "" };
	var actData = null;
	var storProjQ = "";
	var auditDailyAll = [];
	var auditDailyQ = "";

	function userMatchesFilter(u, q, role, status) {
		if (role && u.role !== role) return false;
		if (status === "active" && u.disabled) return false;
		if (status === "disabled" && !u.disabled) return false;
		if (!q) return true;
		var hay = (u.username + " " + (u.families || []).join(" ") + " " + (u.role || "")).toLowerCase();
		return hay.indexOf(q) >= 0;
	}
	function renderUsers() {
		var q = usersFilter.q.trim().toLowerCase();
		var list = users.filter(function (u) { return userMatchesFilter(u, q, usersFilter.role, usersFilter.status); });
		var countEl = $("#usersCount");
		if (countEl) countEl.textContent = list.length === users.length
			? (users.length + " χρήστες")
			: (list.length + " από " + users.length + " χρήστες");
		table($("#usersTbl"), [["user", "username"], ["role", "role"], ["families", function (u) { return esc((u.families || []).join(", ")); }],
			["κατάσταση", function (u) { return u.disabled ? '<span class="bad">disabled</span>' : '<span class="ok">ενεργός</span>'; }],
			["τελευταία δραστηριότητα", function (u) { return esc(fmt(u.last_active)); }],
			["", function (u) {
				return '<button data-act="toggle" data-u="' + esc(u.username) + '">' + (u.disabled ? "Ενεργοποίηση" : "Απενεργοποίηση") + '</button> ' +
					'<button data-act="pw" data-u="' + esc(u.username) + '">Νέο password</button> ' +
					'<button data-act="role" data-u="' + esc(u.username) + '">' + (u.role === "admin" ? "Κάνε user" : "Κάνε admin") + '</button>';
			}]], list);
		if (!list.length) $("#usersTbl").innerHTML += '<tr><td colspan="6" class="hint">Κανένας χρήστης δεν ταιριάζει με τα φίλτρα.</td></tr>';
	}
	function loadUsers() {
		return api("GET", "/admin/users").then(function (list) {
			users = list;
			renderUsers();
		});
	}
	function bindFilter(sel, key, state, redraw) {
		var el = $(sel); if (!el) return;
		el.addEventListener("input", function () { state[key] = el.value; redraw(); });
		el.addEventListener("change", function () { state[key] = el.value; redraw(); });
	}
	bindFilter("#usersQ", "q", usersFilter, renderUsers);
	bindFilter("#usersRole", "role", usersFilter, renderUsers);
	bindFilter("#usersStatus", "status", usersFilter, renderUsers);
	$("#usersTbl").addEventListener("click", function (e) {
		var b = e.target.closest("button"); if (!b) return;
		var u = b.getAttribute("data-u"), user = users.filter(function (x) { return x.username === u; })[0];
		if (b.getAttribute("data-act") === "toggle") api("PATCH", "/admin/users/" + encodeURIComponent(u), { disabled: !user.disabled }).then(loadUsers, fail);
		if (b.getAttribute("data-act") === "role") {
			var nr = user.role === "admin" ? "user" : "admin";
			if (!confirm(u + ": " + user.role + " → " + nr + (nr === "user" ? " (θα βλέπει μόνο τα family όπου είναι μέλος)" : " (θα βλέπει όλα τα family)"))) return;
			api("PATCH", "/admin/users/" + encodeURIComponent(u), { role: nr }).then(loadUsers, fail);
		}
		if (b.getAttribute("data-act") === "pw") {
			var p = prompt("Νέο password για " + u + " (≥6 χαρακτήρες)"); if (!p) return;
			api("POST", "/admin/users/" + encodeURIComponent(u) + "/password", { password: p }).then(function () { alert("ok"); }, fail);
		}
	});
	$("#newUser").addEventListener("submit", function (e) {
		e.preventDefault();
		var f = e.target;
		api("POST", "/admin/users", { username: f.username.value.trim(), password: f.password.value, role: f.role.value })
			.then(function () { f.reset(); loadUsers(); }, fail);
	});

	function famMatchesFilter(f, q) {
		if (!q) return true;
		var hay = (f.name + " " + (f.members || []).join(" ")).toLowerCase();
		return hay.indexOf(q) >= 0;
	}
	function famMetaBits(f) {
		var bits = [];
		if (f.map50 != null) bits.push("mAP50 " + Number(f.map50).toFixed(3));
		if (f.cycle != null && f.cycle !== "") bits.push("κύκλος " + f.cycle);
		bits.push("reviewed " + (f.reviewed_frames != null ? f.reviewed_frames : "—"));
		bits.push("κουτιά " + (f.box_frames != null ? f.box_frames : "—"));
		bits.push("απορρίψεις " + (f.rejection_frames != null ? f.rejection_frames : "—"));
		bits.push("αφαιρεμένοι " + ((f.excluded_classes || []).length || 0));
		return bits.join(" · ");
	}
	function syncFamLayoutMode() {
		var layout = $("#famLayout");
		if (layout) layout.classList.toggle("hasDetail", !!selectedFam);
	}
	function renderFamilies() {
		var q = famFilter.q.trim().toLowerCase();
		var list = families.filter(function (f) { return famMatchesFilter(f, q); });
		var countEl = $("#famCount");
		if (countEl) countEl.textContent = list.length === families.length
			? (families.length + " families")
			: (list.length + " από " + families.length + " families");
		syncFamLayoutMode();
		var box = $("#famList");
		if (!box) return;
		if (!list.length) {
			box.innerHTML = '<div class="memEmpty">Κανένα family δεν ταιριάζει.</div>';
			return;
		}
		box.innerHTML = list.map(function (f) {
			var n = (f.members || []).length;
			var membersTitle = (f.members || []).join(", ") || "χωρίς μέλη";
			var on = f.name === selectedFam ? " famSelected" : "";
			return '<article class="famCard' + on + '" role="listitem" data-act="detail" data-f="' + esc(f.name) + '" tabindex="0" title="' + esc(membersTitle) + '">' +
				'<div class="famCardTop">' +
					'<div class="famCardTitle">' +
						'<span class="famCardName">' + esc(f.name) + "</span>" +
						'<span class="countPill" title="' + esc(membersTitle) + '">' + n + " μέλη</span>" +
					"</div>" +
					'<button type="button" class="danger famCardDel" data-act="del" data-f="' + esc(f.name) + '" title="Διαγραφή">Διαγραφή</button>' +
				"</div>" +
				'<div class="famCardMeta">' + esc(famMetaBits(f)) + "</div>" +
			"</article>";
		}).join("");
	}
	function loadFamilies() {
		return api("GET", "/admin/families").then(function (list) {
			families = list;
			renderFamilies();
			if (selectedFam && families.some(function (f) { return f.name === selectedFam; })) {
				if (memState && memState.family === selectedFam) return;
				famDetail(selectedFam);
			} else if (selectedFam) {
				selectedFam = null;
				$("#famDetail").innerHTML = '<div class="emptyState">Επίλεξε family για λεπτομέρειες, μέλη και συνδυασμούς.</div>';
			}
		});
	}
	bindFilter("#famQ", "q", famFilter, renderFamilies);
	$("#newFam").addEventListener("click", function () {
		var name = prompt("Όνομα νέου family");
		if (name == null) return;
		name = name.trim();
		if (!name) return;
		api("POST", "/admin/families", { name: name }).then(function () { loadFamilies(); }, fail);
	});
	function famListClick(e) {
		var del = e.target.closest("[data-act='del']");
		var card = e.target.closest("[data-act='detail']");
		if (del) {
			e.preventDefault();
			e.stopPropagation();
			var dname = del.getAttribute("data-f"); if (!dname) return;
			var typed = prompt("Θα διαγραφεί το family «" + dname + "», το μοντέλο, οι ετικέτες και όλα τα δεδομένα του. Πληκτρολόγησε το όνομα για επιβεβαίωση:");
			if (typed !== dname) return;
			api("DELETE", "/admin/families/" + encodeURIComponent(dname) + "?confirm=" + encodeURIComponent(dname)).then(function () {
				if (selectedFam === dname) {
					selectedFam = null;
					memState = null;
					syncFamLayoutMode();
					$("#famDetail").innerHTML = '<div class="emptyState">Επίλεξε family για λεπτομέρειες, μέλη και συνδυασμούς.</div>';
				}
				loadFamilies();
			}, fail);
			return;
		}
		if (!card) return;
		var name = card.getAttribute("data-f"); if (!name) return;
		famDetail(name);
	}
	(function () {
		var listEl = $("#famList");
		if (listEl) {
			listEl.addEventListener("click", famListClick);
			listEl.addEventListener("keydown", function (e) {
				if (e.key !== "Enter" && e.key !== " ") return;
				var card = e.target.closest("[data-act='detail']");
				if (!card || e.target.closest("[data-act='del']")) return;
				e.preventDefault();
				famDetail(card.getAttribute("data-f"));
			});
		}
	})();

	function memEligibleUsers() {
		return users.filter(function (u) { return u.role !== "admin"; });
	}
	function memSelectedNames() {
		return memState ? Object.keys(memState.sel).filter(function (n) { return memState.sel[n]; }).sort(function (a, b) { return a.localeCompare(b, "el"); }) : [];
	}
	function memRenderChips() {
		var row = $("#memChips"); if (!row || !memState) return;
		var names = memSelectedNames();
		if (!names.length) {
			row.innerHTML = '<span class="hint">Κανένα μέλος ακόμα — πρόσθεσε από τη δεξιά λίστα.</span>';
			return;
		}
		row.innerHTML = names.map(function (n) {
			return '<span class="memChip">' + esc(n) +
				'<button type="button" data-mem-rm="' + esc(n) + '" title="Αφαίρεση">×</button></span>';
		}).join("");
	}
	function memRenderLists() {
		if (!memState) return;
		var qIn = (memState.qIn || "").trim().toLowerCase();
		var qOut = (memState.qOut || "").trim().toLowerCase();
		var eligible = memEligibleUsers();
		var inList = eligible.filter(function (u) {
			return memState.sel[u.username] && (!qIn || u.username.toLowerCase().indexOf(qIn) >= 0);
		});
		var outList = eligible.filter(function (u) {
			if (memState.sel[u.username]) return false;
			if (memState.roleOut && u.role !== memState.roleOut) return false;
			if (memState.statusOut === "active" && u.disabled) return false;
			if (memState.statusOut === "disabled" && !u.disabled) return false;
			if (qOut && u.username.toLowerCase().indexOf(qOut) < 0) return false;
			return true;
		});
		var inEl = $("#memInList"), outEl = $("#memOutList");
		var inCount = $("#memInCount"), outCount = $("#memOutCount");
		if (inCount) inCount.textContent = memSelectedNames().length + " μέλη";
		if (outCount) outCount.textContent = outList.length + " διαθέσιμοι";
		function rowHtml(u, add) {
			return '<div class="memItem" data-u="' + esc(u.username) + '">' +
				'<span class="memName">' + esc(u.username) + '</span>' +
				'<span class="memMeta">' + (u.disabled ? "disabled" : "ενεργός") + "</span>" +
				(add
					? '<button type="button" class="memBtnAdd" data-mem-add="' + esc(u.username) + '">+ Προσθήκη</button>'
					: '<button type="button" class="memBtnRm" data-mem-rm="' + esc(u.username) + '">Αφαίρεση</button>') +
				"</div>";
		}
		if (inEl) {
			inEl.innerHTML = inList.length
				? inList.map(function (u) { return rowHtml(u, false); }).join("")
				: '<div class="memEmpty">' + (memSelectedNames().length ? "Κανένα αποτέλεσμα αναζήτησης." : "Άδειο — πρόσθεσε χρήστες από δεξιά.") + "</div>";
		}
		if (outEl) {
			outEl.innerHTML = outList.length
				? outList.map(function (u) { return rowHtml(u, true); }).join("")
				: '<div class="memEmpty">' + (eligible.length ? "Κανένας διαθέσιμος με αυτά τα φίλτρα." : "Δεν υπάρχουν μη-admin χρήστες.") + "</div>";
		}
		memRenderChips();
		var dirty = $("#memDirty");
		if (dirty) {
			var orig = memState.orig.slice().sort().join("\0");
			var cur = memSelectedNames().join("\0");
			dirty.textContent = orig === cur ? "" : "μη αποθηκευμένες αλλαγές";
			dirty.className = orig === cur ? "hint" : "clsPend";
		}
	}
	function memBind() {
		var box = $("#memPicker"); if (!box || !memState) return;
		var on = function (s, ev, fn) { var el = box.querySelector(s) || $(s); if (el) el.addEventListener(ev, fn); };
		on("#memQIn", "input", function (e) { memState.qIn = e.target.value; memRenderLists(); });
		on("#memQOut", "input", function (e) { memState.qOut = e.target.value; memRenderLists(); });
		on("#memStatusOut", "change", function (e) { memState.statusOut = e.target.value; memRenderLists(); });
		on("#memAddAll", "click", function () {
			var qOut = (memState.qOut || "").trim().toLowerCase();
			memEligibleUsers().forEach(function (u) {
				if (memState.sel[u.username]) return;
				if (memState.statusOut === "active" && u.disabled) return;
				if (memState.statusOut === "disabled" && !u.disabled) return;
				if (qOut && u.username.toLowerCase().indexOf(qOut) < 0) return;
				memState.sel[u.username] = true;
			});
			memRenderLists();
		});
		on("#memClearAll", "click", function () {
			if (!confirm("Να αφαιρεθούν όλα τα μέλη από το draft;")) return;
			memState.sel = {};
			memRenderLists();
		});
		box.onclick = function (e) {
			var add = e.target.closest("[data-mem-add]");
			var rm = e.target.closest("[data-mem-rm]");
			if (add) { memState.sel[add.getAttribute("data-mem-add")] = true; memRenderLists(); }
			if (rm) { delete memState.sel[rm.getAttribute("data-mem-rm")]; memRenderLists(); }
		};
		var chips = $("#memChips");
		if (chips) chips.onclick = function (e) {
			var rm = e.target.closest("[data-mem-rm]");
			if (!rm) return;
			delete memState.sel[rm.getAttribute("data-mem-rm")];
			memRenderLists();
		};
	}

	function famDetail(name) {
		var f = families.filter(function (x) { return x.name === name; })[0]; if (!f) return;
		selectedFam = name;
		renderFamilies();
		var enc = encodeURIComponent(name), box = $("#famDetail");
		var sel = {};
		(f.members || []).forEach(function (m) { sel[m] = true; });
		memState = { family: name, sel: sel, orig: (f.members || []).slice(), qIn: "", qOut: "", statusOut: "" };
		box.innerHTML = '<div class="card"><h3>' + esc(name) + '</h3>' +
			'<h4>Μέλη family</h4>' +
			'<div id="memChips" class="memChipRow"></div>' +
			'<div id="memPicker" class="memPicker">' +
				'<div class="memPane">' +
					'<div class="memPaneHead"><strong>Τρέχοντα μέλη</strong><span id="memInCount" class="countPill"></span></div>' +
					'<div class="memPaneTools"><input type="search" id="memQIn" placeholder="Φίλτρο μελών…" autocomplete="off">' +
					'<button type="button" id="memClearAll">Καθαρισμός</button></div>' +
					'<div id="memInList" class="memList"></div>' +
				'</div>' +
				'<div class="memPane">' +
					'<div class="memPaneHead"><strong>Διαθέσιμοι χρήστες</strong><span id="memOutCount" class="countPill"></span></div>' +
					'<div class="memPaneTools"><input type="search" id="memQOut" placeholder="Αναζήτηση για προσθήκη…" autocomplete="off">' +
					'<select id="memStatusOut"><option value="">Όλοι</option><option value="active">ενεργοί</option><option value="disabled">disabled</option></select>' +
					'<button type="button" id="memAddAll">Προσθήκη ορατών</button></div>' +
					'<div id="memOutList" class="memList"></div>' +
				'</div>' +
			'</div>' +
			'<div class="memActions"><button type="button" id="memSave" class="btnPrimary">Αποθήκευση μελών</button> <span id="memDirty" class="hint"></span></div>' +
			'<p class="hint">Οι admin δεν εμφανίζονται ως μέλη (έχουν πρόσβαση σε όλα τα families). Η αποθήκευση στέλνει την πλήρη λίστα μελών.</p>' +
			'<p><button id="famStatus">Status</button> <button id="famRetrain">Retrain</button> <button id="famStop" class="danger">Διακοπή εκπαίδευσης</button> <span id="famStatusTxt"></span></p>' +
			'<h4>Συνεισφορά ανά χρήστη</h4><div class="tableScroll shortScroll"><table id="contrib"></table></div>' +
			'<h4>Διαφωνίες (ίδιο καρέ, διαφορετική απόφαση)</h4><div class="tableScroll shortScroll"><table id="dis"></table></div>' +
			'<div id="clsBox" class="clsBox"></div></div>';
		memRenderLists();
		memBind();
		$("#memSave").onclick = function () {
			var names = memSelectedNames();
			api("PUT", "/admin/families/" + enc + "/members", { usernames: names }).then(function () {
				memState.orig = names.slice();
				loadFamilies(); loadUsers();
				alert("ok");
			}, fail);
		};
		var curFamState = "";
		function fmtTrainReply(res) {
			if (res === "queued") return "Μπήκε στην ουρά εκπαίδευσης (queued)";
			if (res === "running") return "Τρέχει ήδη — προγραμματίστηκε επανεκπαίδευση μόλις τελειώσει (running)";
			return "retrain: " + res;
		}
		function renderFamStatus(s) {
			curFamState = (s && s.state) || "";
			var busy = curFamState === "training" || curFamState === "preparing" || curFamState === "queued";
			var btn = $("#famRetrain");
			if (btn) {
				btn.textContent = busy ? ("Retrain (" + curFamState + ")") : "Retrain";
				btn.title = busy ? "Τρέχει ήδη ή είναι στην ουρά — πάτα για επανεκπαίδευση μόλις τελειώσει" : "Χειροκίνητη εκκίνηση εκπαίδευσης";
			}
			$("#famStatusTxt").textContent = curFamState + (s.epoch != null ? " epoch " + s.epoch + "/" + s.epochs : "") + " · " + (s.message || "") + " · model v" + s.model_version;
		}
		function refreshFamStatus() {
			return api("GET", "/families/" + enc + "/status").then(renderFamStatus, fail);
		}
		$("#famStatus").onclick = function () { refreshFamStatus(); };
		$("#famRetrain").onclick = function () {
			var busy = curFamState === "training" || curFamState === "preparing" || curFamState === "queued";
			if (busy && !confirm("Το family «" + name + "» είναι ήδη σε κατάσταση «" + curFamState + "». Να προγραμματιστεί επανεκπαίδευση μόλις τελειώσει;")) return;
			var btn = $("#famRetrain");
			btn.disabled = true;
			api("POST", "/families/" + enc + "/train").then(function (r) {
				$("#famStatusTxt").textContent = fmtTrainReply(r && r.result);
				return api("GET", "/families/" + enc + "/status").then(function (s) {
					curFamState = (s && s.state) || "";
					btn.textContent = (curFamState === "training" || curFamState === "preparing" || curFamState === "queued") ? ("Retrain (" + curFamState + ")") : "Retrain";
				}, function () {});
			}, fail).then(function () { btn.disabled = false; });
		};
		$("#famStop").onclick = function () { api("POST", "/families/" + enc + "/stop").then(function (r) { $("#famStatusTxt").textContent = "stop: " + r.result; refreshFamStatus(); }, fail); };
		refreshFamStatus();
		cls = { family: name, rows: [], excluded: [], per: {}, st: null, stErr: "", q: "", filter: "all", sort: "default", pending: {}, sel: {}, loading: false, saving: false, error: "", msg: "", msgBad: false };
		clsLoad(name);
		api("GET", "/admin/families/" + enc + "/contributions").then(function (rows) {
			table($("#contrib"), [["user", "username"], ["αποφάσεις", "decisions"], ["reviews", "reviews"], ["απορρίψεις", "rejections"],
				["καρέ", "frames"], ["ισχύουν", "frames_in_effect"], ["από", function (r) { return esc(fmt(r.first_at)); }], ["έως", function (r) { return esc(fmt(r.last_at)); }],
				["", function (r) { return '<button class="danger" data-rm="' + esc(r.username) + '">Αφαίρεση συνεισφοράς + retrain</button>'; }]], rows);
			$("#contrib").onclick = function (e) {
				var b = e.target.closest("button[data-rm]"); if (!b) return;
				var u = b.getAttribute("data-rm");
				if (!confirm("Να αφαιρεθούν ΟΛΕΣ οι αποφάσεις του " + u + " στο " + name + " και να ξαναγίνει εκπαίδευση από την αρχή;")) return;
				api("POST", "/admin/families/" + enc + "/remove-contributions", { username: u, retrain: true }).then(function (r) { alert("αφαιρέθηκαν " + r.deactivated_decisions + " αποφάσεις"); famDetail(name); }, fail);
			};
		}, fail);
		api("GET", "/admin/families/" + enc + "/disagreements").then(function (rows) {
			table($("#dis"), [["project", "project"], ["καρέ", "rel"], ["ισχύει του", "winner"],
				["αποφάσεις", function (d) { return d.decisions.map(function (x) { return esc(x.username) + ": " + (x.unreviewed ? "αναίρεση" : esc((x.b || []).join(", ") || "κενό") + (x.r && x.r.length ? " · απέρριψε " + esc(x.r.join(", ")) : "")); }).join("<br>"); }]], rows);
		}, fail);
	}

	/* ---- Συνδυασμοί (brand|location): AP50 ανά κλάση + αφαίρεση/επαναφορά ---- */
	var cls = null;
	function clsLabel(n) { var i = String(n).indexOf("|"); return i < 0 ? String(n) : n.slice(0, i) + " | " + n.slice(i + 1); }
	function clsAp(v) { if (v == null || v === "") return null; var x = Number(v); return isFinite(x) ? x : null; }
	function clsApHtml(v) {
		var x = clsAp(v);
		if (x == null) return '<span class="hint">—</span>';
		return '<span class="ap ' + (x < 0.5 ? "ap-low" : x < 0.8 ? "ap-mid" : "ap-high") + '">' + x.toFixed(3) + "</span>";
	}
	function clsTarget(r) { return Object.prototype.hasOwnProperty.call(cls.pending, r.name) ? cls.pending[r.name] : !!r.excluded; }
	function clsPendingNames() { return cls ? Object.keys(cls.pending) : []; }
	function clsLoad(name) {
		var enc = encodeURIComponent(name), mine = cls;
		mine.loading = true; mine.error = ""; clsRender();
		return Promise.all([
			api("GET", "/admin/families/" + enc + "/classes"),
			api("GET", "/families/" + enc + "/status").then(function (s) { return s; }, function (e) { return { _err: e && e.message }; })
		]).then(function (res) {
			if (cls !== mine) return;
			var inv = res[0] || {}, st = res[1] || {};
			mine.rows = (inv.classes || []).map(function (c) { return { name: String(c.name), boxes: Number(c.boxes) || 0, frames: Number(c.frames) || 0, excluded: !!c.excluded }; });
			mine.excluded = (inv.excluded || []).map(String);
			mine.excluded.forEach(function (n) { if (!mine.rows.some(function (r) { return r.name === n; })) mine.rows.push({ name: n, boxes: 0, frames: 0, excluded: true }); });
			mine.per = st.per_class_map50 && typeof st.per_class_map50 === "object" ? st.per_class_map50 : {};
			mine.st = st._err ? null : st;
			mine.stErr = st._err || "";
			mine.loading = false; clsRender();
		}, function (e) {
			if (cls !== mine) return;
			mine.loading = false; mine.error = e && e.message !== "login" ? (e.message || String(e)) : ""; clsRender();
		});
	}
	function clsVisible() {
		var q = cls.q.trim().toLowerCase(), list = cls.rows.filter(function (r) {
			if (q && r.name.toLowerCase().indexOf(q) < 0 && clsLabel(r.name).toLowerCase().indexOf(q) < 0) return false;
			if (cls.filter === "active" && r.excluded) return false;
			if (cls.filter === "excluded" && !r.excluded) return false;
			return true;
		});
		var ap = function (r) { var x = clsAp(cls.per[r.name]); return x == null ? Infinity : x; };
		var byName = function (a, b) { return a.name.localeCompare(b.name); };
		list.sort(function (a, b) {
			if (cls.sort === "apAsc") return (ap(a) - ap(b)) || byName(a, b);
			if (cls.sort === "apDesc") { var x = ap(a), y = ap(b); if (x === Infinity) x = -1; if (y === Infinity) y = -1; return (y - x) || byName(a, b); }
			if (cls.sort === "boxes") return (b.boxes - a.boxes) || byName(a, b);
			if (cls.sort === "name") return byName(a, b);
			return (a.excluded - b.excluded) || byName(a, b);
		});
		return list;
	}
	function clsRender() {
		var box = $("#clsBox"); if (!box || !cls) return;
		var st = cls.st, nEx = cls.rows.filter(function (r) { return r.excluded; }).length;
		var head = '<h4>Συνδυασμοί / Κλάσεις <small class="hint">(' + cls.rows.length + " σύνολο · " + (cls.rows.length - nEx) + " ενεργοί · " + nEx + " αφαιρεμένοι)</small></h4>" +
			'<p class="clsSum">' + (st ? "mAP50 μοντέλου: <b>" + (clsAp(st.last_map50) == null ? "—" : clsAp(st.last_map50).toFixed(3)) + "</b> · κύκλος " + esc(st.cycle) + " · κατάσταση " + esc(st.state) :
				(cls.loading ? "" : '<span class="hint">AP50 μη διαθέσιμο' + (cls.stErr ? " (" + esc(cls.stErr) + ")" : "") + "</span>")) +
			' <button id="clsReload">Ανανέωση</button></p>';
		if (cls.loading && !cls.rows.length) { box.innerHTML = head + '<p class="hint">Φόρτωση…</p>'; clsBind(); return; }
		if (cls.error) { box.innerHTML = head + '<p class="bad">Σφάλμα: ' + esc(cls.error) + "</p>"; clsBind(); return; }
		var tools = '<p class="clsTools"><input id="clsQ" type="search" placeholder="αναζήτηση brand ή location" value="' + esc(cls.q) + '" size="28"> ' +
			'<select id="clsFilter"><option value="all">Όλοι</option><option value="active">Ενεργοί</option><option value="excluded">Αφαιρεμένοι</option></select> ' +
			'<select id="clsSort"><option value="default">Ενεργοί πρώτα, όνομα</option><option value="apAsc">AP50: χαμηλό πρώτα</option><option value="apDesc">AP50: υψηλό πρώτα</option><option value="boxes">Κουτιά: πολλά πρώτα</option><option value="name">Όνομα</option></select> ' +
			'<button id="clsSelEx">Σήμανση επιλεγμένων για αφαίρεση</button> <button id="clsSelRe">Σήμανση επιλεγμένων για επαναφορά</button></p>';
		var vis = clsVisible(), allSel = vis.length > 0 && vis.every(function (r) { return cls.sel[r.name]; });
		var html = '<table id="clsTbl"><tr><th><input type="checkbox" id="clsAll"' + (allSel ? " checked" : "") + ' title="επιλογή όλων των ορατών"></th><th>συνδυασμός (brand | location)</th><th>AP50</th><th>κουτιά</th><th>καρέ</th><th>κατάσταση</th><th></th></tr>';
		vis.forEach(function (r) {
			var t = clsTarget(r), changed = t !== !!r.excluded;
			html += '<tr class="' + (r.excluded ? "clsEx" : "") + (changed ? " clsChg" : "") + '" data-n="' + esc(r.name) + '">' +
				'<td><input type="checkbox" class="clsSel"' + (cls.sel[r.name] ? " checked" : "") + "></td>" +
				"<td>" + esc(clsLabel(r.name)) + "</td>" +
				"<td>" + clsApHtml(cls.per[r.name]) + "</td>" +
				"<td>" + r.boxes + "</td><td>" + r.frames + "</td>" +
				"<td>" + (r.excluded ? '<span class="bad">Αφαιρεμένο</span>' : '<span class="ok">Ενεργό</span>') +
				(changed ? ' <span class="clsPend">→ ' + (t ? "θα αφαιρεθεί" : "θα επανέλθει") + "</span>" : "") + "</td>" +
				'<td><button class="clsTog' + (t ? "" : " danger") + '" data-n="' + esc(r.name) + '">' + (t ? "Επαναφορά" : "Αφαίρεση") + "</button></td></tr>";
		});
		if (!vis.length) html += '<tr><td colspan="7" class="hint">' + (cls.rows.length ? "Κανένας συνδυασμός δεν ταιριάζει." : "Δεν υπάρχουν ακόμα συνδυασμοί σε αυτό το family.") + "</td></tr>";
		html += "</table>";
		html = '<div class="clsWrap">' + html + "</div>";
		var pend = clsPendingNames();
		var toEx = pend.filter(function (n) { return cls.pending[n]; }), toRe = pend.filter(function (n) { return !cls.pending[n]; });
		var bar = '<div id="clsBar" class="clsBar' + (pend.length ? " on" : "") + '">' +
			(pend.length ? "<b>Εκκρεμείς αλλαγές:</b> " + toEx.length + " για αφαίρεση" + (toEx.length ? " (" + esc(toEx.map(clsLabel).join(", ")) + ")" : "") +
				" · " + toRe.length + " για επαναφορά" + (toRe.length ? " (" + esc(toRe.map(clsLabel).join(", ")) + ")" : "")
				: '<span class="hint">Καμία εκκρεμής αλλαγή. Πάτα «Αφαίρεση»/«Επαναφορά» σε γραμμή ή επίλεξε πολλές.</span>') +
			' <button id="clsSaveRt"' + (pend.length && !cls.saving ? "" : " disabled") + ">Αποθήκευση &amp; Retrain</button>" +
			' <button id="clsSave"' + (pend.length && !cls.saving ? "" : " disabled") + ">Αποθήκευση χωρίς retrain</button>" +
			' <button id="clsCancel"' + (pend.length && !cls.saving ? "" : " disabled") + ">Ακύρωση αλλαγών</button>" +
			(cls.saving ? ' <span class="hint">Αποθήκευση…</span>' : "") +
			(cls.msg ? ' <span id="clsMsg" class="' + (cls.msgBad ? "bad" : "ok") + '">' + esc(cls.msg) + "</span>" : "") + "</div>";
		box.innerHTML = head + tools + html + bar +
			'<p class="hint">Η αφαίρεση βγάζει τον συνδυασμό από την εκπαίδευση και τις προβλέψεις· οι αποφάσεις ΔΕΝ σβήνονται και η αλλαγή είναι αναστρέψιμη με «Επαναφορά». Το AP50 αφαιρεμένου συνδυασμού χάνεται μέχρι την επόμενη εκπαίδευση μετά την επαναφορά.</p>';
		$("#clsFilter").value = cls.filter; $("#clsSort").value = cls.sort;
		clsBind();
	}
	function clsSetPending(name, want) {
		var r = cls.rows.filter(function (x) { return x.name === name; })[0]; if (!r) return;
		if (!!r.excluded === want) delete cls.pending[name]; else cls.pending[name] = want;
	}
	function clsBind() {
		var box = $("#clsBox"); if (!box) return;
		var on = function (s, ev, fn) { var el = box.querySelector(s); if (el) el.addEventListener(ev, fn); };
		on("#clsReload", "click", function () { clsLoad(cls.family); });
		on("#clsQ", "input", function (e) { cls.q = e.target.value; var p = e.target.selectionStart; clsRender(); var q = $("#clsQ"); q.focus(); try { q.setSelectionRange(p, p); } catch (x) {} });
		on("#clsFilter", "change", function (e) { cls.filter = e.target.value; clsRender(); });
		on("#clsSort", "change", function (e) { cls.sort = e.target.value; clsRender(); });
		on("#clsAll", "change", function (e) { var on2 = e.target.checked; clsVisible().forEach(function (r) { if (on2) cls.sel[r.name] = true; else delete cls.sel[r.name]; }); clsRender(); });
		Array.prototype.forEach.call(box.querySelectorAll("#clsTbl tr[data-n]"), function (tr) {
			var n = tr.getAttribute("data-n"), cb = tr.querySelector(".clsSel");
			cb.addEventListener("change", function () { if (cb.checked) cls.sel[n] = true; else delete cls.sel[n]; clsRender(); });
		});
		Array.prototype.forEach.call(box.querySelectorAll(".clsTog"), function (b) {
			b.addEventListener("click", function () { var n = b.getAttribute("data-n"), r = cls.rows.filter(function (x) { return x.name === n; })[0]; clsSetPending(n, !clsTarget(r)); cls.msg = ""; clsRender(); });
		});
		var batch = function (want) {
			var names = Object.keys(cls.sel);
			if (!names.length) { alert("Δεν έχεις επιλέξει συνδυασμούς."); return; }
			names.forEach(function (n) { clsSetPending(n, want); });
			cls.sel = {}; cls.msg = ""; clsRender();
		};
		on("#clsSelEx", "click", function () { batch(true); });
		on("#clsSelRe", "click", function () { batch(false); });
		on("#clsCancel", "click", function () { cls.pending = {}; cls.msg = ""; clsRender(); });
		on("#clsSaveRt", "click", function () { clsSave(true); });
		on("#clsSave", "click", function () { clsSave(false); });
	}
	function clsSave(retrain) {
		if (!cls || cls.saving) return;
		var mine = cls, pend = clsPendingNames(); if (!pend.length) return;
		var toEx = pend.filter(function (n) { return mine.pending[n]; }), toRe = pend.filter(function (n) { return !mine.pending[n]; });
		var enc = encodeURIComponent(mine.family);
		// Re-read the CURRENT excluded list right before saving, so exclusions made elsewhere are kept.
		api("GET", "/admin/families/" + enc + "/classes").then(function (inv) {
			var cur = (inv.excluded || []).map(String), full = cur.slice();
			toEx.forEach(function (n) { if (full.indexOf(n) < 0) full.push(n); });
			full = full.filter(function (n) { return toRe.indexOf(n) < 0; });
			var kept = cur.filter(function (n) { return full.indexOf(n) >= 0; });
			var msg = "Family «" + mine.family + "»\n\n" +
				(toEx.length ? "Αφαίρεση (" + toEx.length + "):\n  " + toEx.map(clsLabel).join("\n  ") + "\n\n" : "") +
				(toRe.length ? "Επαναφορά (" + toRe.length + "):\n  " + toRe.map(clsLabel).join("\n  ") + "\n\n" : "") +
				"Θα μείνουν αφαιρεμένοι συνολικά " + full.length + (kept.length ? " (από αυτούς " + kept.length + " ήταν ήδη)" : "") + ".\n" +
				(retrain ? "Θα ξεκινήσει νέα εκπαίδευση (retrain)." : "ΧΩΡΙΣ retrain: η αλλαγή θα ισχύσει στην επόμενη εκπαίδευση.") + "\n\n" +
				"Οι αποφάσεις ΔΕΝ σβήνονται και η αλλαγή είναι αναστρέψιμη. Συνέχεια;";
			if (!confirm(msg)) return null;
			mine.saving = true; clsRender();
			return api("PUT", "/admin/families/" + enc + "/excluded-classes", { classes: full, retrain: !!retrain }).then(function (r) {
				mine.saving = false; mine.pending = {}; mine.sel = {};
				var tr = r && r.training;
				mine.msg = "Αποθηκεύτηκε. Αφαιρεμένοι: " + ((r && r.excluded) || full).length + (retrain ? " · retrain: " + (typeof tr === "string" ? tr : tr ? JSON.stringify(tr) : "ζητήθηκε") : " · χωρίς retrain");
				mine.msgBad = false;
				return clsLoad(mine.family).then(loadFamilies);
			}, function (e) { mine.saving = false; mine.msg = "Σφάλμα αποθήκευσης: " + (e.message || e); mine.msgBad = true; clsRender(); });
		}, function (e) { mine.msg = "Σφάλμα ανάγνωσης τρέχουσας λίστας: " + (e.message || e); mine.msgBad = true; clsRender(); fail(e); });
	}

	function renderActivity() {
		var d = actData || { per_user_day: [], recent: [] };
		var q = actFilter.q.trim().toLowerCase();
		var per = (d.per_user_day || []).filter(function (r) {
			if (!q) return true;
			return (String(r.username || "") + " " + String(r.day || "")).toLowerCase().indexOf(q) >= 0;
		});
		var ev = (d.recent || []).slice(0, 200).filter(function (r) {
			if (!q) return true;
			return (String(r.username || "") + " " + String(r.family || "") + " " + String(r.kind || "") + " " + String(r.detail || "")).toLowerCase().indexOf(q) >= 0;
		});
		var ac = $("#actTblCount"), ec = $("#evTblCount");
		if (ac) ac.textContent = per.length + (q ? " / " + (d.per_user_day || []).length : "");
		if (ec) ec.textContent = ev.length + (q ? " φιλτραρισμένα" : "");
		table($("#actTbl"), [["ημέρα", "day"], ["user", "username"], ["αποφάσεις", "decisions"], ["reviews", "reviews"], ["απορρίψεις", "rejections"]], per);
		table($("#evTbl"), [["πότε", function (r) { return esc(fmt(r.created_at)); }], ["user", "username"], ["family", "family"], ["τι", "kind"], ["λεπτομέρειες", "detail"]], ev);
		if (!per.length) $("#actTbl").innerHTML += '<tr><td colspan="5" class="hint">Καμία εγγραφή.</td></tr>';
		if (!ev.length) $("#evTbl").innerHTML += '<tr><td colspan="5" class="hint">Κανένα γεγονός.</td></tr>';
	}
	function loadActivity() {
		return api("GET", "/admin/activity?days=" + encodeURIComponent($("#actDays").value || 7)).then(function (d) {
			actData = d;
			renderActivity();
		});
	}
	$("#actReload").addEventListener("click", function () { loadActivity().catch(fail); });
	bindFilter("#actQ", "q", actFilter, renderActivity);

	function loadJobs() {
		return Promise.all([api("GET", "/admin/jobs"), api("GET", "/status")]).then(function (r) {
			var j = r[0], st = r[1];
			var html = '<div class="card"><b>Εκπαίδευση τώρα:</b> ' + esc(j.training.join(", ") || "—") + ' · <b>ουρά:</b> ' + esc(j.train_queue.join(", ") || "—") +
				' · <b>προβλέψεις σε αναμονή:</b> ' + j.predict_queue.length + ' · <b>idle:</b> ' + esc(j.idle.idle_seconds) + " s (κλείσιμο μετά από " + esc(j.idle.idle_shutdown_minutes) + "′)</div>";
			st.forEach(function (s) {
				var busy = s.state === "training" || s.state === "preparing" || s.state === "queued";
				html += '<div class="card"><b>' + esc(s.family) + "</b> · " + esc(s.state) + (s.epoch != null ? " epoch " + s.epoch + "/" + s.epochs : "") +
					" · " + esc(s.message || "") + " · mAP50 " + esc(s.last_map50 == null ? "—" : s.last_map50) + " · model v" + esc(s.model_version) +
					(s.next_training && s.next_training.note && s.next_training.note !== s.message ? " · " + esc(s.next_training.note) : "") +
					' <button data-retrain="' + esc(s.family) + '" data-state="' + esc(s.state || "") + '">' + (busy ? "Retrain (" + esc(s.state) + ")" : "Retrain") + "</button>" +
					(s.can_stop ? ' <button class="danger" data-stop="' + esc(s.family) + '">Διακοπή</button>' : "") +
					' <span class="muted" data-retrain-msg="' + esc(s.family) + '"></span></div>';
			});
			$("#jobs").innerHTML = html;
		});
	}
	$("#jobs").addEventListener("click", function (e) {
		var stopBtn = e.target.closest("button[data-stop]");
		if (stopBtn) {
			api("POST", "/families/" + encodeURIComponent(stopBtn.getAttribute("data-stop")) + "/stop").then(loadJobs, fail);
			return;
		}
		var retBtn = e.target.closest("button[data-retrain]");
		if (!retBtn) return;
		var fam = retBtn.getAttribute("data-retrain"), st = retBtn.getAttribute("data-state") || "";
		var busy = st === "training" || st === "preparing" || st === "queued";
		if (busy && !confirm("Το family «" + fam + "» είναι ήδη σε κατάσταση «" + st + "». Να προγραμματιστεί επανεκπαίδευση μόλις τελειώσει;")) return;
		retBtn.disabled = true;
		api("POST", "/families/" + encodeURIComponent(fam) + "/train").then(function (r) {
			var res = r && r.result;
			var msg = res === "queued" ? "Μπήκε στην ουρά (queued)" : (res === "running" ? "Προγραμματίστηκε μετά τον τρέχοντα κύκλο (running)" : String(res || "ok"));
			return loadJobs().then(function () {
				var sp = $("#jobs").querySelector('span[data-retrain-msg="' + fam.replace(/"/g, '\"') + '"]');
				if (sp) sp.textContent = msg;
			});
		}, function (err) { retBtn.disabled = false; fail(err); });
	});

	var storData = null;
	var storSel = {};  // pid -> checked; default unchecked (safer, faster)

	function storScanned() { return !storData || storData.blobs_scanned !== false; }
	function storVisibleRows() {
		return Array.prototype.filter.call($("#storProj").querySelectorAll("tr"), function (tr) {
			return tr.querySelector("input[data-pid]") && !tr.hidden;
		});
	}
	function updateStorSelCount() {
		var boxes = $("#storProj").querySelectorAll("input[data-pid]"), n = 0, frames = 0;
		var byId = {};
		((storData && storData.projects) || []).forEach(function (p) { byId[String(p.id)] = p; });
		Array.prototype.forEach.call(boxes, function (i) {
			if (!i.checked) return;
			n++;
			var p = byId[i.getAttribute("data-pid")];
			if (p) frames += Number(p.reclaimable_count) || 0;
		});
		$("#storSelCount").textContent = "Επιλεγμένα: " + n + " projects (" + frames + " ανακτήσιμα καρέ)";
		var reclaim = ((storData && storData.projects) || []).filter(function (p) { return p.reclaimable_count > 0; }).length;
		$("#storSelReclaim").textContent = "Μόνο με ανακτήσιμα (" + reclaim + ")";
	}
	function selectedProjectIds() {
		var ids = [];
		Array.prototype.forEach.call($("#storProj").querySelectorAll("input[data-pid]"), function (i) {
			if (i.checked) ids.push(Number(i.getAttribute("data-pid")));
		});
		return ids;
	}
	function cleanupBody(dry) {
		var ids = selectedProjectIds();
		return {
			projects: ids.length ? ids : null,
			rejected_weights: $("#storRej").checked,
			training_runs: $("#storRuns").checked,
			orphan_blobs: $("#storOrphan").checked,
			dry_run: !!dry
		};
	}
	function cleanupSummary(r) {
		var runs = r.training_runs_deleted || 0;
		return fmtBytes(r.freed_bytes) + " (" + (r.blobs_deleted || 0) + " εικόνες, " +
			(r.rejected_weights_deleted || 0) + " απορριφθέντα μοντέλα, " +
			runs + " training runs" +
			((r.training_runs_skipped_busy || []).length ? ", " + r.training_runs_skipped_busy.length + " runs σε εκπαίδευση παραλείφθηκαν" : "") + ", " +
			(r.orphans_deleted || 0) + " ορφανά)";
	}
	function renderStorProjects() {
		var d = storData || {}, scanned = storScanned();
		var fam = $("#storFamilyFilter").value;
		var qEl = $("#storProjQ");
		storProjQ = qEl ? qEl.value : storProjQ;
		var q = String(storProjQ || "").trim().toLowerCase();
		var rows = (d.projects || []).slice().sort(function (a, b) {
			return (b.reclaimable_count || 0) - (a.reclaimable_count || 0) || (b.frames || 0) - (a.frames || 0);
		});
		table($("#storProj"), [
			["", function (p) {
				return '<input type="checkbox" data-pid="' + esc(p.id) + '"' + (storSel[String(p.id)] ? " checked" : "") + ">";
			}],
			["family", "family"],
			["project", "name"],
			["καρέ", "frames"],
			["reviewed", "reviewed"],
			["εικόνες", function (p) { return scanned ? esc(fmtBytes(p.blob_bytes)) : "—"; }],
			["ανακτήσιμα", function (p) {
				if (!scanned) return esc(p.reclaimable_count || 0) + " καρέ";
				return esc(fmtBytes(p.reclaimable_bytes)) + (p.reclaimable_count ? " (" + esc(p.reclaimable_count) + ")" : "");
			}]
		], rows);
		var trs = $("#storProj").querySelectorAll("tr");
		rows.forEach(function (p, k) {
			var tr = trs[k + 1];
			if (!tr) return;
			var hideFam = !!fam && p.family !== fam;
			var hideQ = !!q && (String(p.name || "") + " " + String(p.family || "")).toLowerCase().indexOf(q) < 0;
			tr.hidden = hideFam || hideQ;
		});
		updateStorSelCount();
	}
	function quotaSourceLabel(src, known) {
		if (src === "runpod_api") return "πηγή ορίου: RunPod API";
		if (src === "env") return "πηγή ορίου: ρύθμιση VOLUME_GB";
		if (src === "statvfs") return "πηγή ορίου: statvfs (άγνωστο όριο volume)";
		return known ? ("πηγή ορίου: " + (src || "—")) : "άγνωστο όριο volume";
	}
	function fmtScanTime(iso) {
		if (!iso) return "";
		try {
			var dt = new Date(iso);
			if (isNaN(dt.getTime())) return iso;
			return dt.toLocaleTimeString("el-GR", { hour: "2-digit", minute: "2-digit" });
		} catch (e) { return iso; }
	}
	function fmtIdleDate(iso) {
		if (!iso) return "—";
		try {
			var dt = new Date(iso);
			if (isNaN(dt.getTime())) return String(iso).slice(0, 10);
			return dt.toLocaleDateString("el-GR");
		} catch (e) { return String(iso).slice(0, 10); }
	}
	var lastDiskInfo = null;
	// Server versions before 0.7.31 do not return these fields.
	// quota_known may legitimately be false on a new server, so test for presence.
	function hasStorageQuota(d) {
		return !!(d && d.disk && typeof d.disk.quota_known === "boolean");
	}
	function hasStorageSuggestions(d) {
		return !!(hasStorageQuota(d) && d.suggestions && Array.isArray(d.suggestions.projects));
	}
	function updateLowSpaceBanner(d) {
		var banner = $("#lowSpaceBanner");
		if (!banner) return;
		lastDiskInfo = d || null;
		if (!hasStorageQuota(d)) {
			banner.hidden = true;
			banner.className = "lowSpaceBanner";
			return;
		}
		var disk = (d && d.disk) || {};
		var level = (d && d.low_space) || disk.low_space || "ok";
		if (level !== "warn" && level !== "critical") {
			banner.hidden = true;
			banner.className = "lowSpaceBanner";
			return;
		}
		var total = disk.total || 1, used = disk.used || 0;
		var pct = typeof disk.pct === "number" ? disk.pct : Math.min(100, Math.max(0, used / total * 100));
		var freeStr = fmtBytes(disk.free || 0);
		var totalStr = fmtBytes(total);
		var prefix = level === "critical"
			? "Κρίσιμα χαμηλός χώρος στο volume! Απομένουν μόνο "
			: "Χαμηλός χώρος στο volume: απομένουν ";
		$("#lowSpaceText").textContent = prefix + freeStr + " ελεύθερα (" + pct.toFixed(1) + "% σε χρήση από " + totalStr + ").";
		banner.className = "lowSpaceBanner " + level;
		banner.hidden = false;
		var go = $("#lowSpaceGo");
		if (go) go.hidden = (tab === "storage");
	}
	function currentSuggestedProjects() {
		var sug = (storData && storData.suggestions) || {};
		var minDays = parseInt(($("#storIdleDays") && $("#storIdleDays").value) || "30", 10);
		if (isNaN(minDays)) minDays = 30;
		var list = (sug.projects || []).filter(function (p) {
			if (!p || !(p.reclaimable_count > 0)) return false;
			if (minDays <= 0) return true;
			return typeof p.days_idle === "number" && p.days_idle >= minDays;
		});
		list.sort(function (a, b) {
			var da = typeof a.days_idle === "number" ? a.days_idle : -1;
			var db = typeof b.days_idle === "number" ? b.days_idle : -1;
			return (db - da) || ((b.est_reclaimable_bytes || 0) - (a.est_reclaimable_bytes || 0));
		});
		return { minDays: minDays, list: list, sug: sug };
	}
	function renderStorSuggestions() {
		var card = $("#storSuggestCard");
		if (!card) return;
		card.hidden = !hasStorageSuggestions(storData);
		if (card.hidden) return;
		var info = currentSuggestedProjects();
		var list = info.list, minDays = info.minDays, sug = info.sug;
		var totalBytes = list.reduce(function (acc, p) { return acc + (p.est_reclaimable_bytes || 0); }, 0);
		var btn = $("#storSelSuggested");
		if (btn) btn.disabled = list.length === 0;
		var sumEl = $("#storSuggestSummary");
		if (list.length === 0) {
			sumEl.textContent = minDays > 0
				? "Δεν βρέθηκαν projects με αδράνεια > " + minDays + " ημέρες που να έχουν ανακτήσιμες εικόνες."
				: "Δεν βρέθηκαν projects με ανακτήσιμες εικόνες.";
		} else {
			sumEl.innerHTML = "Προτείνονται <b>" + esc(list.length) + "</b> projects" +
				(minDays > 0 ? " (αδράνεια ≥ " + esc(minDays) + " ημέρες)" : "") +
				" · εκτιμώμενος ανακτήσιμος χώρος: <b>~" + esc(fmtBytes(totalBytes)) + "</b>" +
				" (κάντε «Επιλογή προτεινόμενων» και μετά «Προεπισκόπηση καθαρισμού»).";
		}
		table($("#storSuggestTbl"), [
			["project", "name"],
			["family", "family"],
			["αδράνεια", function (p) {
				if (typeof p.days_idle !== "number") return "—";
				return esc(p.days_idle) + " ημ. (" + esc(fmtIdleDate(p.last_activity)) + ")";
			}],
			["καρέ (ελεγμ.)", function (p) { return esc(p.frames || 0) + " (" + esc(p.reviewed || 0) + ")"; }],
			["ανακτήσιμα (εκτ.)", function (p) {
				return "~" + esc(fmtBytes(p.est_reclaimable_bytes || 0)) + " (" + esc(p.reclaimable_count || 0) + " καρέ)";
			}]
		], list);

		var extra = [];
		var idleFams = (sug.idle_families || []).filter(function (f) {
			return typeof f.days_idle === "number" && f.days_idle >= Math.max(minDays, 30);
		});
		if (idleFams.length) {
			extra.push("<b>Ανενεργές families (≥" + esc(Math.max(minDays, 30)) + " ημ.):</b> " +
				idleFams.slice(0, 8).map(function (f) {
					return esc(f.name) + " (" + esc(f.days_idle) + " ημ., ~" + esc(fmtBytes(f.est_reclaimable_bytes || 0)) + ")";
				}).join(", ") + (idleFams.length > 8 ? " …" : ""));
		}
		var sq = sug.safe_quick || {};
		var quickBytes = (sq.rejected_weights_bytes || 0) + (sq.training_runs_bytes || 0);
		if (quickBytes > 0) {
			extra.push("<b>Ασφαλής γρήγορος καθαρισμός:</b> " + esc(fmtBytes(quickBytes)) +
				" (απορριφθέντα μοντέλα: " + esc(fmtBytes(sq.rejected_weights_bytes || 0)) +
				", training runs: " + esc(fmtBytes(sq.training_runs_bytes || 0)) + ").");
		}
		if (sq.prev_weights && sq.prev_weights.length) {
			extra.push("<b>Παλιά prev.pt μοντέλα:</b> " + esc(sq.prev_weights.length) +
				" families (" + esc(fmtBytes(sq.prev_weights_bytes || 0)) + " συνολικά — διατηρούνται ως backup).");
		}
		var famsEl = $("#storIdleFams");
		if (famsEl) {
			if (extra.length) {
				famsEl.innerHTML = extra.join("<br>");
				famsEl.hidden = false;
			} else {
				famsEl.innerHTML = "";
				famsEl.hidden = true;
			}
		}
	}
	function loadStorage() {
		return api("GET", "/admin/storage").then(function (d) {
			storData = d;
			updateLowSpaceBanner(d);
			var disk = d.disk || {}, used = disk.used || 0, total = disk.total || 1;
			var pct;
			if (!hasStorageQuota(d)) {
				pct = Math.min(100, Math.max(0, used / total * 100));
				$("#storDisk").innerHTML = "<p>Χρησιμοποιούνται <b>" + esc(fmtBytes(used)) + "</b> από " +
					esc(fmtBytes(total)) + " · ελεύθερα " + esc(fmtBytes(disk.free)) +
					" (" + esc(pct.toFixed(1)) + "%)</p>" +
					'<div class="bar"><span' + (pct >= 80 ? ' class="warn legacy"' : "") + ' style="width:' + pct.toFixed(1) + '%"></span></div>';
			} else {
			pct = typeof disk.pct === "number" ? Math.min(100, Math.max(0, disk.pct)) : Math.min(100, Math.max(0, used / total * 100));
			var level = d.low_space || disk.low_space || "ok";
			var barCls = level === "critical" ? ' class="critical"' : (level === "warn" || pct >= 80 ? ' class="warn"' : "");
			var metaParts = [quotaSourceLabel(disk.quota_source, disk.quota_known)];
			if (disk.computed_at) metaParts.push("τελευταία μέτρηση: " + fmtScanTime(disk.computed_at));
			else if (disk.scanning) metaParts.push("υπολογισμός χρήσης σε εξέλιξη…");
			$("#storDisk").innerHTML = "<p>Χρησιμοποιούνται <b>" + esc(fmtBytes(used)) + "</b> από " +
				esc(fmtBytes(total)) + " · ελεύθερα <b>" + esc(fmtBytes(disk.free)) + "</b>" +
				" (" + esc(pct.toFixed(1)) + "%)</p>" +
				'<div class="bar"><span' + barCls + ' style="width:' + pct.toFixed(1) + '%"></span></div>' +
				'<p class="storMeta">' + esc(metaParts.join(" · ")) + "</p>";
			}
			var br = d.breakdown || {}, scanned = storScanned(), fast = "— (γρήγορη προβολή)";
			var rows = [
				{ k: "Εικόνες (blobs)", v: br.blobs, fast: !scanned },
				{ k: "Ενεργά μοντέλα (best/prev/seed)", v: br.weights },
				{ k: "Απορριφθέντα μοντέλα", v: br.rejected_weights },
				{ k: "Training runs (work/runs)", v: br.training_runs },
				{ k: "Βάση", v: br.db },
				{ k: "Άλλα (predictions, …)", v: br.other, fastOther: !scanned }
			];
			table($("#storBreak"), [
				["είδος", "k"],
				["αρχεία", function (r) { return esc((r.v && r.v.count) || 0); }],
				["μέγεθος", function (r) { return r.fast ? fast : esc(fmtBytes(r.v && r.v.bytes)); }]
			], rows);
			var sel = $("#storFamilyFilter"), cur = sel.value;
			var fams = [];
			(d.projects || []).forEach(function (p) { if (p.family && fams.indexOf(p.family) < 0) fams.push(p.family); });
			fams.sort(function (a, b) { return a.localeCompare(b, "el"); });
			sel.innerHTML = '<option value="">Όλες οι families</option>' + fams.map(function (f) {
				return '<option value="' + esc(f) + '">' + esc(f) + "</option>";
			}).join("");
			sel.value = fams.indexOf(cur) >= 0 ? cur : "";
			renderStorSuggestions();
			renderStorProjects();
			$("#storMsg").textContent = "";
		});
	}
	function runCleanup(dry, body) {
		body = body || cleanupBody(dry);
		return api("POST", "/admin/storage/cleanup", body).then(function (r) {
			$("#storMsg").textContent = (dry ? "Προεπισκόπηση: θα ελευθερωθούν " : "Καθαρίστηκαν ") + cleanupSummary(r);
			return r;
		});
	}
	$("#storReload").addEventListener("click", function () { loadStorage().catch(fail); });
	$("#storProj").addEventListener("change", function (e) {
		var i = e.target;
		if (!i || !i.getAttribute || !i.getAttribute("data-pid")) return;
		storSel[i.getAttribute("data-pid")] = i.checked;
		updateStorSelCount();
	});
	$("#storFamilyFilter").addEventListener("change", renderStorProjects);
	(function () {
		var el = $("#storProjQ");
		if (el) el.addEventListener("input", function () { storProjQ = el.value; renderStorProjects(); });
	})();
	function storSelectVisible(mode) {
		storVisibleRows().forEach(function (tr) {
			var i = tr.querySelector("input[data-pid]"), pid = i.getAttribute("data-pid");
			var p = ((storData && storData.projects) || []).filter(function (x) { return String(x.id) === pid; })[0];
			var on = mode === "all" ? true : mode === "none" ? false : !!(p && p.reclaimable_count > 0);
			i.checked = on;
			storSel[pid] = on;
		});
		updateStorSelCount();
	}
	$("#storSelAll").addEventListener("click", function () { storSelectVisible("all"); });
	$("#storSelNone").addEventListener("click", function () { storSelectVisible("none"); });
	$("#storSelReclaim").addEventListener("click", function () { storSelectVisible("reclaim"); });
	if ($("#storIdleDays")) $("#storIdleDays").addEventListener("change", renderStorSuggestions);
	if ($("#storSelSuggested")) $("#storSelSuggested").addEventListener("click", function () {
		var info = currentSuggestedProjects();
		if (!info.list.length) return;
		storSel = {};
		info.list.forEach(function (p) { storSel[String(p.id)] = true; });
		if ($("#storFamilyFilter")) $("#storFamilyFilter").value = "";
		if ($("#storProjQ")) { $("#storProjQ").value = ""; storProjQ = ""; }
		renderStorProjects();
		$("#storMsg").textContent = "Επιλέχθηκαν " + info.list.length + " προτεινόμενα projects. Πατήστε «Προεπισκόπηση καθαρισμού» για έλεγχο.";
	});
	$("#storPreview").addEventListener("click", function () { runCleanup(true).catch(fail); });
	$("#storClean").addEventListener("click", function () {
		runCleanup(true).then(function (r) {
			if (!r.freed_bytes) { alert("Δεν υπάρχει τίποτα για καθαρισμό."); return; }
			if (!confirm("Θα ελευθερωθούν " + cleanupSummary(r) + ". Συνέχεια;")) return;
			return runCleanup(false).then(function () { return loadStorage(); });
		}).catch(fail);
	});
	$("#storQuickClean").addEventListener("click", function () {
		var body = { projects: null, rejected_weights: true, training_runs: true, orphan_blobs: false, dry_run: true };
		runCleanup(true, body).then(function (r) {
			if (!r.freed_bytes) { alert("Δεν υπάρχει τίποτα για γρήγορο καθαρισμό."); return; }
			if (!confirm("Γρήγορος καθαρισμός (απορριφθέντα μοντέλα + training runs, χωρίς εικόνες projects). Θα ελευθερωθούν " + cleanupSummary(r) + ". Συνέχεια;")) return;
			body.dry_run = false;
			return runCleanup(false, body).then(function () { return loadStorage(); });
		}).catch(fail);
	});

	/* ---- Υγεία Χρηστών (GET /admin/perf-summary) — μόνο όσο η καρτέλα είναι ανοιχτή ---- */
	var healthTimer = null, healthWanted = false, healthInflight = false;
	function healthStatusLabel(st) {
		if (st === "ok") return "ΟΚ";
		if (st === "warn") return "Προσοχή";
		if (st === "bad") return "Κολλάει";
		if (st === "idle") return "Αδρανής";
		return st || "—";
	}
	function healthBadge(st) {
		var cls = st === "ok" ? "badge-ok" : st === "warn" ? "badge-warn" : st === "bad" ? "badge-bad" : st === "idle" ? "badge-idle" : "badge-warn";
		return '<span class="badge ' + cls + '">' + esc(healthStatusLabel(st)) + "</span>";
	}
	function healthCauseClass(cause) {
		if (cause === "browser" || cause === "network" || cause === "server" || cause === "ok" || cause === "idle") return "cause-" + cause;
		return "cause-ok";
	}
	/* Per-user status (same rules as server 0.7.13 perfstats.classify, used as-is for older servers).
	   A row is judged ONLY by that user's numbers; loop lag is server-wide and shown once in the top bar.
	   user server p95: warn >= 400, bad >= 1000 ms
	   network: warn client p95 >= 700 and (client − server) >= 500; bad client p95 >= 1500 and gap >= 1000 ms
	   browser: longtask >= 250/600 ms or >= 3/10 count, drag >= 80/200 ms, heap >= 700/1200 MB
	   no annotator requests in the window → «Αδρανής» (unless browser problem or badly slow fetches)
	   loop lag p95: warn >= 50, bad >= 150 ms (top bar only) */
	var HEALTH_TIPS = {
		browser: "Κόλλημα στον browser του χρήστη — προτείνετε F5 refresh, κλείσιμο άλλων tabs, ρεύμα (όχι Battery Saver) και Hardware Acceleration.",
		network: "Αργή σύνδεση χρήστη (ο server απαντά γρήγορα) — έλεγχος Wi-Fi/καλωδίου ή VPN.",
		server: "Επιβάρυνση στον server — έλεγχος pod/CPU ή ταυτόχρονων βαριών ενεργειών.",
		ok: "", idle: ""
	};
	var HEALTH_CAUSE_LABELS = { ok: "ΟΚ", browser: "Browser / PC", network: "Δίκτυο", server: "Server", idle: "Αδρανής" };
	function healthNum(v) {
		return v == null || v === "" || !isFinite(Number(v)) ? null : Number(v);
	}
	function healthGap(u) {
		var n = (u && u.network) || {};
		var g = healthNum(n.gap_ms);
		if (g != null) return g;
		var c = healthNum(n.client_fetch_p95_ms);
		if (c == null) return null;
		return Math.max(0, c - (healthNum(n.server_req_p95_ms) || 0));
	}
	function healthLagStatus(s) {
		s = s || {};
		if (s.loop_lag_status === "ok" || s.loop_lag_status === "warn" || s.loop_lag_status === "bad") return s.loop_lag_status;
		var l = healthNum(s.loop_lag_ms_p95) || 0;
		return l >= 150 ? "bad" : l >= 50 ? "warn" : "ok";
	}
	function healthClassify(u) {
		var b = (u && u.browser) || {}, n = (u && u.network) || {};
		var lt = healthNum(b.max_longtask_ms) || 0, ltc = healthNum(b.longtasks_count) || 0, drag = healthNum(b.max_drag_ms) || 0;
		var heap = healthNum(b.heap_mb), fetch = healthNum(n.client_fetch_p95_ms), sreq = healthNum(n.server_req_p95_ms);
		var reqs = healthNum(n.req_count) || 0, gap = healthGap(u);
		var bad = {
			server: sreq != null && sreq >= 1000,
			browser: lt >= 600 || ltc >= 10 || drag >= 200 || (heap != null && heap >= 1200),
			network: fetch != null && fetch >= 1500 && gap >= 1000
		};
		var warn = {
			server: sreq != null && sreq >= 400,
			browser: lt >= 250 || ltc >= 3 || drag >= 80 || (heap != null && heap >= 700),
			network: fetch != null && fetch >= 700 && gap >= 500 && reqs > 0
		};
		var order = ["server", "browser", "network"], i;
		for (i = 0; i < 3; i++) if (bad[order[i]]) return { status: "bad", cause: order[i] };
		for (i = 0; i < 3; i++) if (warn[order[i]]) return { status: "warn", cause: order[i] };
		return reqs > 0 ? { status: "ok", cause: "ok" } : { status: "idle", cause: "idle" };
	}
	function healthUserView(u, s) {
		u = u || {};
		var v;
		if (s && s.status_model === "per-user-v2" && u.status) {
			v = { status: u.status, cause: u.cause || "ok", label: u.cause_label || HEALTH_CAUSE_LABELS[u.cause] || "", tip: u.tip || "" };
		} else {
			/* server < 0.7.13 stamps its own server-wide status on every row: re-derive from this user's numbers */
			v = healthClassify(u);
			v.label = HEALTH_CAUSE_LABELS[v.cause] || "";
			v.tip = HEALTH_TIPS[v.cause] || "";
			var lag = healthNum(s && s.loop_lag_ms_p95) || 0, gap = healthGap(u);
			if (v.cause === "network" && gap != null && lag >= 50)
				v.tip += " Μέρος της διαφοράς client−server (" + Math.round(gap) + " ms) μπορεί να είναι αναμονή στον server (loop lag p95 " + Math.round(lag) + " ms).";
		}
		return v;
	}
	function healthFmtSec(sec) {
		if (sec == null || sec === "" || !isFinite(Number(sec))) return "—";
		sec = Math.max(0, Math.round(Number(sec)));
		if (sec < 60) return sec + "s πριν";
		if (sec < 3600) return Math.round(sec / 60) + "′ πριν";
		return Math.round(sec / 3600) + "h πριν";
	}
	function healthFmtMs(v) {
		if (v == null || v === "" || !isFinite(Number(v))) return "—";
		v = Number(v);
		return (Math.abs(v) >= 100 ? Math.round(v) : Math.round(v * 10) / 10) + " ms";
	}
	function healthFmtNum(v, digits) {
		if (v == null || v === "" || !isFinite(Number(v))) return "—";
		v = Number(v);
		if (digits == null) return String(Math.round(v));
		return (Math.round(v * Math.pow(10, digits)) / Math.pow(10, digits)).toFixed(digits);
	}
	function healthBrowserCell(u) {
		var b = u.browser || {};
		var freezes = (b.longtasks_count != null ? b.longtasks_count : "—") + " / " + healthFmtMs(b.max_longtask_ms);
		var drag = healthFmtMs(b.max_drag_ms);
		var heap = b.heap_mb != null ? healthFmtNum(b.heap_mb, 1) + " MB" : "—";
		var og = (b.objects != null ? b.objects : "—") + " / " + (b.groups != null ? b.groups : "—");
		return '<span class="num">freezes ' + esc(freezes) + "<br>drag " + esc(drag) + "<br>heap " + esc(heap) + "<br>obj/grp " + esc(og) + "</span>";
	}
	function healthSlowestLine(prefix, path, ms, cls) {
		if (path == null || path === "" || ms == null || ms === "" || !isFinite(Number(ms))) return "";
		var full = String(path);
		var msTxt = healthFmtMs(ms);
		return '<span class="' + (cls || "slowest") + '" title="' + esc(full) + '">' +
			'<span class="slowestLabel">' + esc(prefix) + "</span> " +
			'<span class="slowestPath">' + esc(full) + "</span> " +
			'<span class="slowestMs">(' + esc(msTxt) + ")</span></span>";
	}
	function healthNetCell(u) {
		var n = u.network || {};
		var maxLine = healthSlowestLine("max:", u.slowest_path, u.slowest_ms, "slowestUser");
		var gap = healthGap(u);
		return '<span class="num">client p95 ' + esc(healthFmtMs(n.client_fetch_p95_ms)) +
			"<br>server p95 " + esc(healthFmtMs(n.server_req_p95_ms)) +
			(gap != null ? '<br><span class="gap" title="client p95 − server p95: δίκτυο, proxy, κατέβασμα απάντησης και αναμονή στο loop του server">κενό ' + esc(healthFmtMs(gap)) + "</span>" : "") +
			(maxLine ? "<br>" + maxLine : "") +
			"<br>reqs " + esc(n.req_count != null ? n.req_count : "—") + "</span>";
	}
	function renderHealth(d) {
		var srvEl = $("#healthServer"), tbl = $("#healthTbl"), msg = $("#healthMsg");
		if (!d) {
			srvEl.innerHTML = "";
			tbl.innerHTML = "";
			return;
		}
		var s = d.server || {};
		var slowSrv = healthSlowestLine("slowest:", s.slowest_path, s.slowest_ms, "metric slowest");
		var lagSt = healthLagStatus(s);
		srvEl.innerHTML =
			healthBadge(s.status) +
			'<span class="metric">server <b>v' + esc(s.version || "?") + "</b></span>" +
			'<span class="metric lag lag-' + lagSt + '" title="κοινό για όλους τους χρήστες: πόσο αργεί ο server να πιάσει νέο request (ΟΚ &lt; 50 ms, Προσοχή &lt; 150 ms)">loop lag p95 <b>' +
				esc(healthFmtMs(s.loop_lag_ms_p95)) + "</b></span>" +
			'<span class="metric">req p95 <b>' + esc(healthFmtMs(s.req_p95_ms)) + "</b></span>" +
			(slowSrv || "") +
			'<span class="metric">inflight <b>' + esc(s.inflight != null ? s.inflight : "—") + "</b></span>" +
			'<span class="metric">RSS <b>' + esc(s.rss_mb != null ? healthFmtNum(s.rss_mb, 1) + " MB" : "—") + "</b></span>" +
			'<span class="hint">παράθυρο ' + esc(d.window_sec || "?") + "s · " + esc(d.generated_at ? fmt(d.generated_at) : "") + "</span>" +
			'<span class="hint healthLegend">Η κατάσταση κάθε χρήστη βγαίνει μόνο από τα δικά του νούμερα· το loop lag είναι κοινό και φαίνεται μόνο εδώ (μετράει μέσα στο «κενό» client−server).</span>';
		var rank = { bad: 0, warn: 1, ok: 2, idle: 3 };
		var hq = ($("#healthQ") && $("#healthQ").value || healthFilter.q || "").trim().toLowerCase();
		var hs = ($("#healthStatus") && $("#healthStatus").value) || healthFilter.status || "";
		healthFilter.q = hq; healthFilter.status = hs;
		var users = (d.users || []).map(function (u, i) { return { u: u, v: healthUserView(u, s), i: i }; });
		users.sort(function (a, b) {
			var ra = rank[a.v.status] != null ? rank[a.v.status] : 1, rb = rank[b.v.status] != null ? rank[b.v.status] : 1;
			return ra - rb || a.i - b.i;
		});
		users = users.filter(function (x) {
			if (hs && x.v.status !== hs) return false;
			if (hq && String(x.u.user || "").toLowerCase().indexOf(hq) < 0) return false;
			return true;
		});
		users = users.map(function (x) { x.u._view = x.v; return x.u; });
		table(tbl, [
			["Χρήστης", function (u) {
				return "<b>" + esc(u.user || "?") + "</b><br><span class=\"hint\">" + esc(healthFmtSec(u.last_seen_sec)) +
					(u.client_version ? " · client " + esc(u.client_version) : "") + "</span>";
			}],
			["Κατάσταση", function (u) {
				var v = u._view || healthUserView(u, s);
				if (v.status === "idle") return healthBadge("idle");
				return healthBadge(v.status) + ' <span class="cause ' + healthCauseClass(v.cause) + '">' +
					esc(v.label || v.cause || "") + "</span>";
			}],
			["Browser / PC", healthBrowserCell],
			["Δίκτυο vs Server", healthNetCell],
			["Οδηγία", function (u) {
				var v = u._view || healthUserView(u, s);
				var tip = v.tip || "";
				if ((v.status === "ok" || v.status === "idle") && !tip) return '<span class="healthTip empty">—</span>';
				return '<span class="healthTip' + (tip ? "" : " empty") + '">' + esc(tip || "—") + "</span>";
			}]
		], users);
		if (!users.length) {
			var emptyMsg = (d.users || []).length ? "Κανένας χρήστης δεν ταιριάζει με τα φίλτρα." : "Δεν υπάρχουν ενεργοί χρήστες στο παράθυρο.";
			tbl.innerHTML += '<tr><td colspan="5" class="hint">' + emptyMsg + "</td></tr>";
		}
		msg.textContent = "ενημερώθηκε " + new Date().toLocaleTimeString("el-GR");
	}
	function stopHealthTimer() {
		if (healthTimer) { clearInterval(healthTimer); healthTimer = null; }
	}
	function healthAutoEnabled() {
		var cb = $("#healthAuto");
		return !!(cb && cb.checked);
	}
	function syncHealthTimer() {
		stopHealthTimer();
		if (!healthWanted || tab !== "health" || tabHidden() || !healthAutoEnabled()) return;
		healthTimer = setInterval(function () {
			if (!healthWanted || tab !== "health" || tabHidden() || !healthAutoEnabled()) { stopHealthTimer(); return; }
			loadHealth(true).catch(function () {});
		}, 15000);
	}
	function loadHealth(silent) {
		if (healthInflight) return Promise.resolve(null);
		healthInflight = true;
		healthWanted = true;
		var msg = $("#healthMsg");
		if (!silent) msg.textContent = "φόρτωση…";
		var path = "/admin/perf-summary?window_sec=600";
		var h = { Authorization: "Bearer " + (ls(TOKEN_KEY) || "") };
		return fetch(base() + path, { method: "GET", headers: h, cache: "no-store" }).then(function (r) {
			if (r.status === 401 || r.status === 403) {
				showLogin(r.status === 403 ? "χρειάζεται λογαριασμός admin" : "");
				throw new Error("login");
			}
			if (r.status === 404 || r.status === 405 || r.status === 501) {
				$("#healthServer").innerHTML = '<span class="badge badge-warn">μη διαθέσιμο</span>' +
					'<span class="hint">Απαιτείται server <b>0.7.8+</b> με <code>GET /admin/perf-summary</code>.</span>';
				$("#healthTbl").innerHTML = "";
				msg.textContent = "endpoint δεν υπάρχει ακόμα σε αυτόν τον server";
				return null;
			}
			return r.text().then(function (t) {
				var d; try { d = JSON.parse(t); } catch (e) { d = null; }
				if (!r.ok) throw new Error((d && d.detail) || t || ("HTTP " + r.status));
				renderHealth(d);
				return d;
			});
		}).catch(function (e) {
			if (e && e.message === "login") throw e;
			if (!silent) msg.textContent = "σφάλμα: " + (e && e.message ? e.message : e);
			throw e;
		}).finally(function () {
			healthInflight = false;
			syncHealthTimer();
		});
	}
	$("#healthReload").addEventListener("click", function () { loadHealth(false).catch(fail); });
	$("#healthAuto").addEventListener("change", function () { syncHealthTimer(); });
	var lastHealthData = null;
	var _renderHealth = renderHealth;
	renderHealth = function (d) {
		if (d) lastHealthData = d;
		_renderHealth(d);
	};
	(function () {
		var hq = $("#healthQ"), hs = $("#healthStatus");
		function rerender() {
			if (!lastHealthData) return;
			renderHealth(lastHealthData);
		}
		if (hq) hq.addEventListener("input", function () { healthFilter.q = hq.value; rerender(); });
		if (hs) hs.addEventListener("change", function () { healthFilter.status = hs.value; rerender(); });
	})();

	/* ================================================================== Phase 3: Anno CSI & Audit */
	var cropObjectUrls = [];
	function revokeCropUrls() {
		cropObjectUrls.forEach(function (u) { try { URL.revokeObjectURL(u); } catch (e) {} });
		cropObjectUrls = [];
	}

	function openCropModal(imgSrc, meta) {
		var m = $("#cropModal");
		$("#cropModalImg").src = imgSrc || "";
		var lines = [];
		if (meta.username) lines.push("<b>Annotator:</b> " + esc(meta.username));
		if (meta.project) lines.push("<b>Project:</b> " + esc(meta.project) + " · <b>Frame:</b> " + esc(meta.frame || ""));
		if (meta.label) lines.push("<b>Κλάση:</b> " + esc(meta.label) + (meta.origin ? " (" + esc(meta.origin) + ")" : ""));
		if (meta.suggest_class || meta.suggest_conf != null) {
			lines.push("<b>Πρόταση μοντέλου:</b> " + esc(meta.suggest_class || "—") + (meta.suggest_conf != null ? " (conf " + Number(meta.suggest_conf).toFixed(2) + ")" : ""));
		}
		if (meta.reason) lines.push("<b>Λόγος:</b> " + esc(meta.reason));
		$("#cropModalMeta").innerHTML = lines.join("<br>");
		m.hidden = false;
	}
	$("#cropModalClose").addEventListener("click", function () { $("#cropModal").hidden = true; });
	$("#cropModal").addEventListener("click", function (e) { if (e.target === $("#cropModal")) $("#cropModal").hidden = true; });
	document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !$("#cropModal").hidden) $("#cropModal").hidden = true; });

	function loadCropThumbs(container) {
		var imgs = Array.prototype.slice.call(container.querySelectorAll("img[data-crop-url]"));
		if (!imgs.length) return;
		var token = ls(TOKEN_KEY) || "";
		var idx = 0, CONC = 6;
		function worker() {
			if (idx >= imgs.length) return;
			var img = imgs[idx++];
			var url = img.getAttribute("data-crop-url");
			if (!url) { worker(); return; }
			fetch(base() + url, { method: "GET", headers: { Authorization: "Bearer " + token }, cache: "force-cache" })
				.then(function (r) { return r.ok ? r.blob() : null; })
				.then(function (blob) {
					if (!blob || !document.body.contains(img)) return;
					var objUrl = URL.createObjectURL(blob);
					cropObjectUrls.push(objUrl);
					img.src = objUrl;
					img.dataset.loadedSrc = objUrl;
				})
				.catch(function () {})
				.then(worker);
		}
		for (var i = 0; i < Math.min(CONC, imgs.length); i++) worker();
	}

	function renderRecommendations(container, recs, withCrops) {
		container.innerHTML = "";
		if (!recs || !recs.length) {
			container.innerHTML = '<div class="recCard sev-info"><div class="recMsg">Δεν υπάρχουν συστάσεις.</div></div>';
			return;
		}
		var sevLabel = { high: "Υψηλή προσοχή", medium: "Προσοχή", info: "Ενημέρωση" };
		recs.forEach(function (r) {
			var card = document.createElement("div");
			card.className = "recCard sev-" + (r.severity || "info");
			card.innerHTML = '<div class="recHead"><span class="recSev">' + esc(sevLabel[r.severity] || r.severity) + '</span><span>' + esc(r.title || "") + '</span></div>' +
				'<div class="recMsg">' + esc(r.message || "") + '</div>';
			if (withCrops && r.sample_crops && r.sample_crops.length) {
				var strip = document.createElement("div");
				strip.className = "cropStrip";
				r.sample_crops.forEach(function (c) {
					var img = document.createElement("img");
					img.className = "cropThumb";
					img.alt = (c.label || "crop") + " · " + (c.frame || "");
					img.title = (c.reason || "") + " (" + (c.project || "") + " / " + (c.frame || "") + ")";
					img.setAttribute("data-crop-url", c.crop_url || "");
					img.addEventListener("click", function () {
						openCropModal(img.dataset.loadedSrc || img.src, c);
					});
					strip.appendChild(img);
				});
				card.appendChild(strip);
			}
			container.appendChild(card);
		});
		if (withCrops) loadCropThumbs(container);
	}

	function renderCoverageBanner(el, cov, hasSessions) {
		if (!cov || !cov.legacy_pct || cov.legacy_pct <= 0) { el.hidden = true; return; }
		el.hidden = false;
		el.innerHTML = '<b>Σημείωση κάλυψης (προ-0.7.24):</b> Το <b>' + esc(cov.legacy_pct) + '%</b> των αποφάσεων (' +
			esc(cov.legacy_decisions != null ? cov.legacy_decisions : (cov.total_decisions - cov.with_origin)) + '/' + esc(cov.total_decisions) +
			') καταγράφηκε πριν την 0.7.24 (χωρίς <code>origin</code> / <code>frame_open_ts</code>).' +
			(hasSessions ? ' Οι ενεργές ώρες χωρίς session heartbeats εκτιμώνται από τα timestamps.' : ' Τα metrics αποδοχής/ταχύτητας αφορούν μόνο τις νέες αποφάσεις.');
	}

	function ensureFamilyAndUserLists(force) {
		var p1 = (!force && families.length) ? Promise.resolve(families) : api("GET", "/admin/families").then(function (l) { families = l; return l; });
		var p2 = (!force && users.length) ? Promise.resolve(users) : api("GET", "/admin/users").then(function (l) { users = l; return l; });
		return Promise.all([p1, p2]);
	}

	function syncSelectOptions(sel, items, prev, fallback) {
		var want = items.map(function (it) { return String(it.value); });
		var have = [];
		for (var i = 0; i < sel.options.length; i++) have.push(sel.options[i].value);
		var same = want.length === have.length;
		if (same) {
			for (var j = 0; j < want.length; j++) {
				if (want[j] !== have[j]) { same = false; break; }
			}
		}
		if (!same) {
			sel.innerHTML = items.map(function (it) {
				return '<option value="' + esc(it.value) + '">' + esc(it.label) + '</option>';
			}).join("");
		}
		var keep = false;
		for (var k = 0; k < sel.options.length; k++) {
			if (sel.options[k].value === prev) { keep = true; break; }
		}
		sel.value = keep ? prev : fallback;
	}

	function fmtPct(v) { return v == null ? "—" : (Number(v) * 100).toFixed(1) + "%"; }
	function fmtNum1(v) { return v == null ? "—" : Number(v).toFixed(1); }

	function loadCsi(forceRefresh, refreshLists) {
		return ensureFamilyAndUserLists(!!(forceRefresh || refreshLists)).then(function () {
			var famSel = $("#csiFamily");
			var prevFam = famSel.value;
			syncSelectOptions(
				famSel,
				families.map(function (f) { return { value: f.name, label: f.name }; }),
				prevFam,
				families.length ? families[0].name : ""
			);
			var fam = famSel.value;
			if (!fam) {
				$("#csiMsg").textContent = "Δεν υπάρχουν families.";
				return;
			}
			var proj = $("#csiProject").value || "";
			var days = $("#csiDays").value || "30";
			$("#csiMsg").textContent = "φόρτωση…";
			revokeCropUrls();
			var q = "?days=" + encodeURIComponent(days) + (proj ? "&project=" + encodeURIComponent(proj) : "") + (forceRefresh ? "&refresh=1" : "");
			return fetch(base() + "/admin/families/" + encodeURIComponent(fam) + "/csi" + q, {
				method: "GET", headers: { Authorization: "Bearer " + (ls(TOKEN_KEY) || "") }, cache: "no-store"
			}).then(function (r) {
				if (r.status === 401 || r.status === 403) { showLogin(r.status === 403 ? "χρειάζεται λογαριασμός admin" : ""); throw new Error("login"); }
				if (r.status === 404 || r.status === 405 || r.status === 501) {
					$("#csiRecs").innerHTML = '<div class="recCard sev-info"><div class="recMsg">Απαιτείται server <b>0.7.24+</b> με <code>GET /admin/families/{family}/csi</code>.</div></div>';
					$("#csiMsg").textContent = "endpoint μη διαθέσιμο σε αυτόν τον server";
					return null;
				}
				return r.json().then(function (d) { if (!r.ok) throw new Error(d.detail || ("HTTP " + r.status)); return d; });
			}).then(function (d) {
				if (!d) return;
				var pSel = $("#csiProject"), curP = pSel.value;
				pSel.innerHTML = '<option value="">Όλα τα projects</option>' +
					(d.projects || []).map(function (n) { return '<option value="' + esc(n) + '">' + esc(n) + '</option>'; }).join("");
				if (curP && (d.projects || []).indexOf(curP) >= 0) pSel.value = curP;

				renderCoverageBanner($("#csiCoverage"), d.coverage, false);
				renderRecommendations($("#csiRecs"), d.recommendations, true);

				table($("#csiAnnTbl"), [
					["Annotator", "username"], ["Frames", "frames"], ["Boxes", "total_boxes"],
					["Manual", "manual_boxes"], ["Accepted", "accepted_boxes"], ["Edited", "edited_boxes"],
					["Rejected", "rejected_count"],
					["Accept %", function (a) { return esc(fmtPct(a.accept_rate)); }],
					["Edit %", function (a) { return esc(fmtPct(a.edit_rate)); }],
					["Low-conf (<0.50)", function (a) { return esc(fmtPct(a.low_conf_accept_rate)) + (a.low_conf_accepts ? " (" + a.low_conf_accepts + ")" : ""); }],
					["Fast (<1.5s)", function (a) { return esc(fmtPct(a.fast_frame_rate)) + (a.fast_frames ? " (" + a.fast_frames + ")" : ""); }],
					["Size outliers", "box_size_outliers"]
				], d.annotators || []);
				if (!(d.annotators || []).length) $("#csiAnnTbl").innerHTML += '<tr><td colspan="12" class="hint">Δεν υπάρχουν αποφάσεις στο διάστημα.</td></tr>';

				table($("#csiConfTbl"), [
					["Annotator", "username"], ["Πρόταση μοντέλου", "from_class"], ["Τελική κλάση", "to_class"], ["Φορές", "count"]
				], d.confusion_pairs || []);
				if (!(d.confusion_pairs || []).length) $("#csiConfTbl").innerHTML += '<tr><td colspan="4" class="hint">Δεν εντοπίστηκαν συστηματικές αλλαγές κλάσης.</td></tr>';

				table($("#csiSizeTbl"), [
					["Annotator", "username"], ["Κλάση", "class_name"], ["Boxes", "count"],
					["Λόγος εμβαδού vs διάμεσος", function (a) { return esc(a.median_area_ratio + "x (" + a.direction + ")"); }]
				], d.box_size_anomalies || []);
				if (!(d.box_size_anomalies || []).length) $("#csiSizeTbl").innerHTML += '<tr><td colspan="4" class="hint">Δεν εντοπίστηκαν συστηματικές αποκλίσεις μεγέθους.</td></tr>';

				$("#csiMsg").textContent = (d.cached ? "cache · " : "φρέσκο · ") + new Date().toLocaleTimeString("el-GR");
			});
		});
	}

	function quadClass(q) {
		if (q === "Γρήγορος & Ακριβής") return "quad-good";
		if (q === "Αργός & Προσεκτικός") return "quad-careful";
		if (q === "Βιαστικός / Ρίσκο Ποιότητας") return "quad-risk";
		if (q === "Χαμηλός Ρυθμός") return "quad-low";
		return "quad-na";
	}


	// Yesterday in Europe/Athens: from yesterday 00:00 up to, but not including, today 00:00.
	// Timestamps are sent as UTC in the same "+00:00" form the server stores, because the
	// server compares them as strings.
	function athensParts(date) {
		var out = {};
		new Intl.DateTimeFormat("en-CA", {
			timeZone: "Europe/Athens", year: "numeric", month: "2-digit", day: "2-digit",
			hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
		}).formatToParts(date).forEach(function (p) { out[p.type] = p.value; });
		return out;
	}
	function athensOffsetMs(date) {
		var p = athensParts(date);
		var asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
		return asUtc - Math.floor(date.getTime() / 1000) * 1000;
	}
	function athensMidnightUtc(y, m, d) {
		var wall = Date.UTC(y, m - 1, d, 0, 0, 0);
		var guess = wall - athensOffsetMs(new Date(wall));
		guess = wall - athensOffsetMs(new Date(guess));
		return new Date(guess);
	}
	function utcStamp(date) {
		return date.toISOString().replace(/\.\d{3}Z$/, "+00:00");
	}
	function yesterdayAthensBounds(now) {
		var p = athensParts(now || new Date());
		var todayStart = athensMidnightUtc(+p.year, +p.month, +p.day);
		var ymd = new Date(Date.UTC(+p.year, +p.month - 1, +p.day) - 86400000);
		var yStart = athensMidnightUtc(ymd.getUTCFullYear(), ymd.getUTCMonth() + 1, ymd.getUTCDate());
		return {
			since: utcStamp(yStart),
			until: utcStamp(new Date(todayStart.getTime() - 1000))
		};
	}

	function renderAuditDaily() {
		var q = (($("#auditDailyQ") && $("#auditDailyQ").value) || auditDailyQ || "").trim().toLowerCase();
		auditDailyQ = q;
		var rows = (auditDailyAll || []).filter(function (r) {
			if (!q) return true;
			var hay = [r.date, r.username, r.family, r.project].join(" ").toLowerCase();
			return hay.indexOf(q) >= 0;
		});
		var c = $("#auditDailyCount");
		if (c) c.textContent = rows.length === (auditDailyAll || []).length
			? (rows.length + "")
			: (rows.length + " / " + (auditDailyAll || []).length);
		table($("#auditDailyTbl"), [
			["Ημερομηνία", "date"], ["Annotator", "username"], ["Family", "family"], ["Project", "project"],
			["Frames", "frames"], ["Manual", "manual_boxes"], ["Edited", "edited_boxes"],
			["Accepted", "accepted_boxes"], ["Rejected", "rejected_boxes"], ["Παλιά", "unknown_origin_boxes"],
			["Ενεργές ώρες", function (r) { return esc(r.active_hours) + "h"; }], ["Idle", "idle_gaps"],
			["Adj. Manual/h", function (r) { return esc(fmtNum1(r.adj_manual_per_hour)); }],
			["Adj. Total/h", function (r) { return esc(fmtNum1(r.adj_total_per_hour)); }]
		], rows);
		if (!rows.length) $("#auditDailyTbl").innerHTML += '<tr><td colspan="14" class="hint">Δεν υπάρχουν ημερήσιες εγγραφές.</td></tr>';
	}

	function loadAudit(forceRefresh, refreshLists) {
		return ensureFamilyAndUserLists(!!(forceRefresh || refreshLists)).then(function () {
			var famSel = $("#auditFamily"), prevFam = famSel.value || "all";
			syncSelectOptions(
				famSel,
				[{ value: "all", label: "Όλα τα families" }].concat(
					families.map(function (f) { return { value: f.name, label: f.name }; })
				),
				prevFam,
				"all"
			);
			var uSel = $("#auditUser"), prevU = uSel.value || "";
			syncSelectOptions(
				uSel,
				[{ value: "", label: "Όλοι" }].concat(
					users.map(function (u) { return { value: u.username, label: u.username }; })
				),
				prevU,
				""
			);
			var fam = famSel.value || "all";
			var proj = $("#auditProject").value || "";
			var days = $("#auditDays").value || "30";
			var uname = uSel.value || "";
			$("#auditMsg").textContent = "φόρτωση…";
			var q;
			if (days === "yesterday") {
				var yb = yesterdayAthensBounds();
				q = "?days=0&since=" + encodeURIComponent(yb.since) + "&until=" + encodeURIComponent(yb.until) +
					(forceRefresh ? "&refresh=1" : "") +
					(proj ? "&project=" + encodeURIComponent(proj) : "") +
					(uname ? "&username=" + encodeURIComponent(uname) : "");
			} else {
			q = "?days=" + encodeURIComponent(days) +
				(proj ? "&project=" + encodeURIComponent(proj) : "") +
				(uname ? "&username=" + encodeURIComponent(uname) : "") +
				(forceRefresh ? "&refresh=1" : "");
			}
			var path = (fam === "all") ? ("/admin/audit" + q) : ("/admin/families/" + encodeURIComponent(fam) + "/audit" + q);
			return fetch(base() + path, {
				method: "GET", headers: { Authorization: "Bearer " + (ls(TOKEN_KEY) || "") }, cache: "no-store"
			}).then(function (r) {
				if (r.status === 401 || r.status === 403) { showLogin(r.status === 403 ? "χρειάζεται λογαριασμός admin" : ""); throw new Error("login"); }
				if (r.status === 404 || r.status === 405 || r.status === 501) {
					$("#auditRecs").innerHTML = '<div class="recCard sev-info"><div class="recMsg">Απαιτείται server <b>0.7.24+</b> με <code>GET /admin/audit</code>.</div></div>';
					$("#auditMsg").textContent = "endpoint μη διαθέσιμο σε αυτόν τον server";
					return null;
				}
				return r.json().then(function (d) { if (!r.ok) throw new Error(d.detail || ("HTTP " + r.status)); return d; });
			}).then(function (d) {
				if (!d) return;
				var pSel = $("#auditProject"), curP = pSel.value;
				pSel.innerHTML = '<option value="">Όλα τα projects</option>' +
					(d.projects || []).map(function (n) { return '<option value="' + esc(n) + '">' + esc(n) + '</option>'; }).join("");
				if (curP && (d.projects || []).indexOf(curP) >= 0) pSel.value = curP;

				renderCoverageBanner($("#auditCoverage"), d.coverage, true);
				renderRecommendations($("#auditRecs"), d.recommendations, false);

				table($("#auditAnnTbl"), [
					["Annotator", "username"],
					["Ποιότητα × Ταχύτητα", function (a) { return '<span class="quadBadge ' + quadClass(a.quality_speed_quadrant) + '">' + esc(a.quality_speed_quadrant) + '</span>'; }],
					["Frames", "frames"],
					["Manual", "manual_boxes"], ["Edited", "edited_boxes"], ["Accepted", "accepted_boxes"],
					["Rejected", "rejected_boxes"], ["Παλιά (χωρίς origin)", "unknown_origin_boxes"],
					["Ενεργές ώρες", function (a) { return esc(a.active_hours) + 'h <span class="hint">(' + esc(a.hours_source) + ')</span>'; }],
					["Idle gaps", function (a) { return esc(a.idle_gaps_count) + (a.longest_idle_min ? " (max " + esc(a.longest_idle_min) + "′)" : ""); }],
					["Δυσκολία", "difficulty_factor"],
					["Adj. Manual/ώρα", function (a) { return esc(fmtNum1(a.adj_manual_boxes_per_hour)); }],
					["Adj. Total/ώρα", function (a) { return esc(fmtNum1(a.adj_total_boxes_per_hour)); }]
				], d.annotators || []);
				if (!(d.annotators || []).length) $("#auditAnnTbl").innerHTML += '<tr><td colspan="13" class="hint">Δεν υπάρχουν δεδομένα στο διάστημα.</td></tr>';

				auditDailyAll = d.daily || [];
				renderAuditDaily();

				table($("#auditDiffTbl"), [
					["Family", "family"], ["Project", "project"], ["Frames", "frames"],
					["Boxes/frame", "avg_boxes_per_frame"], ["Κλάσεις", "unique_classes"],
					["Μικρά boxes", function (p) { return esc(fmtPct(p.small_box_share)); }],
					["mAP50", "map50"], ["Συντελεστής δυσκολίας", "difficulty_factor"]
				], d.project_difficulty || []);
				if (!(d.project_difficulty || []).length) $("#auditDiffTbl").innerHTML += '<tr><td colspan="8" class="hint">Δεν υπάρχουν projects στο διάστημα.</td></tr>';

				$("#auditMsg").textContent = (d.cached ? "cache · " : "φρέσκο · ") + new Date().toLocaleTimeString("el-GR");
			});
		});
	}

	$("#csiFamily").addEventListener("change", function () { $("#csiProject").value = ""; loadCsi(false).catch(fail); });
	$("#csiProject").addEventListener("change", function () { loadCsi(false).catch(fail); });
	$("#csiDays").addEventListener("change", function () { loadCsi(false).catch(fail); });
	$("#csiReload").addEventListener("click", function () { loadCsi(true).catch(fail); });

	$("#auditFamily").addEventListener("change", function () { $("#auditProject").value = ""; loadAudit(false).catch(fail); });
	$("#auditProject").addEventListener("change", function () { loadAudit(false).catch(fail); });
	$("#auditDays").addEventListener("change", function () { loadAudit(false).catch(fail); });
	$("#auditUser").addEventListener("change", function () { loadAudit(false).catch(fail); });
	$("#auditReload").addEventListener("click", function () { loadAudit(true).catch(fail); });
	(function () {
		var el = $("#auditDailyQ");
		if (el) el.addEventListener("input", function () { auditDailyQ = el.value; renderAuditDaily(); });
	})();

	window.AnnoAdminBridge = {
		base: base,
		token: function () { return ls(TOKEN_KEY) || ""; },
		api: api,
		fail: fail,
		esc: esc
	};
	if (window.AnnoAiBatch && typeof window.AnnoAiBatch.init === "function") {
		window.AnnoAiBatch.init(window.AnnoAdminBridge);
	}

	var loaders = {
		users: loadUsers,
		families: function () { return loadUsers().then(loadFamilies); },
		health: function () { return loadHealth(false); },
		csi: function () { return loadCsi(false, true); },
		audit: function () { return loadAudit(false, true); },
		activity: loadActivity,
		jobs: loadJobs,
		"ai-batch": function () {
			return (window.AnnoAiBatch && window.AnnoAiBatch.onShow)
				? window.AnnoAiBatch.onShow()
				: Promise.resolve();
		},
		storage: loadStorage
	};
	var tab = "users", jobsTimer = null, storagePollTimer = null;
	var storageBackgroundBusy = false;
	function checkLowSpace(refreshStorageTab) {
		// The current production server can take a long time to answer /admin/storage.
		// Use the lightweight health endpoint so background checks do not load older servers.
		if (storageBackgroundBusy) return Promise.resolve();
		storageBackgroundBusy = true;
		return fetch(base() + "/health", { cache: "no-store" }).then(function (r) {
			if (!r.ok) throw new Error("health");
			return r.json();
		}).then(function (h) {
			var v = String((h && h.version) || "").match(/^(\d+)\.(\d+)\.(\d+)/);
			var n = v ? [Number(v[1]), Number(v[2]), Number(v[3])] : [0, 0, 0];
			var supported = n[0] > 0 || n[1] > 7 || (n[1] === 7 && n[2] >= 31);
			if (!supported) {
				updateLowSpaceBanner(null);
				var card = $("#storSuggestCard");
				if (card) card.hidden = true;
				return;
			}
			if (refreshStorageTab && tab === "storage") return loadStorage();
			return api("GET", "/admin/storage").then(function (d) {
				updateLowSpaceBanner(d);
				if (tab !== "storage") {
					var card = $("#storSuggestCard");
					if (card && !hasStorageSuggestions(d)) card.hidden = true;
				}
			});
		}).catch(function () {}).then(function () {
			storageBackgroundBusy = false;
		});
	}
	var IDLE_MS = 10 * 60 * 1000, lastActivity = Date.now(), quietOn = false;
	function tabHidden() { return typeof document.hidden === "boolean" ? document.hidden : document.visibilityState === "hidden"; }
	function quiet() { return tabHidden() || Date.now() - lastActivity >= IDLE_MS; }
	function noteActivity() {
		var was = quietOn || quiet();
		lastActivity = Date.now();
		quietOn = tabHidden();
		if (was && !quietOn && tab === "jobs") loadJobs().catch(function () {});
		if (was && !quietOn && tab === "health") { loadHealth(true).catch(function () {}); syncHealthTimer(); }
	}
	document.addEventListener("visibilitychange", function () {
		if (tabHidden()) {
			quietOn = true;
			stopHealthTimer();
			return;
		}
		lastActivity = Date.now();
		quietOn = false;
		if (tab === "jobs") loadJobs().catch(function () {});
		if (tab === "health") { loadHealth(true).catch(function () {}); syncHealthTimer(); }
	});
	document.addEventListener("pointerdown", noteActivity, true);
	document.addEventListener("keydown", noteActivity, true);
	document.addEventListener("click", noteActivity, true);
	function switchTab(nextTab, onLoaded) {
		var prev = tab;
		tab = nextTab;
		Array.prototype.forEach.call(document.querySelectorAll("nav button"), function (x) {
			x.classList.toggle("on", x.getAttribute("data-tab") === tab);
		});
		Array.prototype.forEach.call(document.querySelectorAll("[data-pane]"), function (p) {
			p.hidden = p.getAttribute("data-pane") !== tab;
		});
		if (lastDiskInfo) updateLowSpaceBanner(lastDiskInfo);
		if (prev === "health" && tab !== "health") {
			healthWanted = false;
			stopHealthTimer();
		}
		if (prev === "csi" && tab !== "csi") revokeCropUrls();
		if (prev === "ai-batch" && tab !== "ai-batch" && window.AnnoAiBatch && window.AnnoAiBatch.onHide) {
			window.AnnoAiBatch.onHide();
		}
		(loaders[tab] || function () { return Promise.resolve(); })().then(function () {
			if (typeof onLoaded === "function") onLoaded();
		}).catch(fail);
		if (tab === "health") syncHealthTimer();
		else stopHealthTimer();
	}
	Array.prototype.forEach.call(document.querySelectorAll("nav button"), function (b) {
		b.addEventListener("click", function () {
			switchTab(b.getAttribute("data-tab"));
		});
	});
	if ($("#lowSpaceGo")) $("#lowSpaceGo").addEventListener("click", function () {
		switchTab("storage", function () {
			var card = $("#storSuggestCard");
			if (card && card.scrollIntoView) card.scrollIntoView({ behavior: "smooth", block: "start" });
		});
	});

	function start() {
		var u = null; try { u = JSON.parse(ls(USER_KEY) || "null"); } catch (e) {}
		if (!ls(TOKEN_KEY)) { showLogin(); return; }
		api("GET", "/auth/me").then(function (me) {
			if (me.role !== "admin") { showLogin("χρειάζεται λογαριασμός admin"); return; }
			$("#who").textContent = me.username + " (admin)";
			$("#srv").textContent = base();
			$("#loginBox").hidden = true; $("#app").hidden = false;
			loaders[tab]().catch(fail);
			if (tab !== "storage") checkLowSpace();
			clearInterval(jobsTimer);
			jobsTimer = setInterval(function () {
				var q = quiet();
				if (q) { quietOn = true; stopHealthTimer(); return; }
				if (tab === "jobs") loadJobs().catch(function () {});
			}, 4000);
			clearInterval(storagePollTimer);
			storagePollTimer = setInterval(function () {
				if (quiet()) return;
				checkLowSpace(true);
			}, 5 * 60 * 1000);
		}, function (e) { if (e.message !== "login") { $("#srv").textContent = "server μη διαθέσιμος: " + base(); showLogin(); } });
	}
	start();
	window.AnnoAdminIdle = {
		ms: IDLE_MS,
		quiet: quiet,
		noteActivity: noteActivity,
		lastActivity: function (t) { if (arguments.length) lastActivity = t; return lastActivity; },
		isOn: function () { return quietOn || quiet(); }
	};
	window.AnnoAdminPerf = {
		statusLabel: healthStatusLabel,
		badge: healthBadge,
		fmtSec: healthFmtSec,
		fmtMs: healthFmtMs,
		fmtNum: healthFmtNum,
		browserCell: healthBrowserCell,
		netCell: healthNetCell,
		slowestLine: healthSlowestLine,
		render: renderHealth,
		causeClass: healthCauseClass,
		classify: healthClassify,
		userView: healthUserView,
		gap: healthGap,
		lagStatus: healthLagStatus
	};
})();
