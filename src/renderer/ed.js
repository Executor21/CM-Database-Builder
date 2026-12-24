(function () {
  "use strict";
  var TABS = [
    ["staff", "Staff"], ["clubs", "Clubs"], ["nation", "Nation"], null,
    ["stadia", "Stadia"], ["cities", "Cities"], ["cont", "Cont"], null,
    ["stcmp", "StCmp"], ["clcmp", "ClCmp"], ["intcmp", "IntCmp"], null,
    ["refs", "Refs"], ["colour", "Colour"], null, ["first", "1st"], ["second", "2nd"], ["cmn", "Cmn"], null,
    ["cfg", "Cfg"], ["weath", "Weath"]
  ];
  var SUBS = { staff: ["1. Pers", "2. Contr", "3. Traits", "4. Prefs", "5. Coach", "6. Types", "7. Pos", "8. Player", "9. Hist"], clubs: ["1. Details", "2. Stadium", "3. Prefs", "4. Colours", "5. Board", "6. Staff", "7. Squad"], nation: ["1. Details", "2. Stats", "3. Coefficients", "4. Preferences"] };
  var EDX = window.EDX = { kinds: {}, detail: {}, subs: {}, clubSub: {}, staffSub: {}, h: null };
  var st = { base: 0, dir: "", tab: "staff", sub: 0, rows: [], total: 0, sid: -1, cur: null, query: "", staffKind: "players", loading: false };
  var $ = function (id) { return document.getElementById(id); };
  var el = function (t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  function call(fn) { return window.cm.call.apply(null, [fn].concat([].slice.call(arguments, 1))).then(function (r) { if (!r.ok) throw new Error(r.error); return r.result; }); }
  function bar() {
    var b = $("bar"); b.textContent = ""; var g = el("div", "grp");
    TABS.forEach(function (t) {
      if (!t) { b.appendChild(g); g = el("div", "grp"); return; }
      var x = el("button", t[0] === st.tab ? "on" : "", t[1]); x.onclick = function () { st.tab = t[0]; st.sub = 0; st.query = ""; $("q").value = ""; bar(); show(); }; g.appendChild(x);
    });
    b.appendChild(g);
  }
  function status() { $("status").textContent = st.dir ? (st.sid >= 0 ? "1" : "0") + " of " + st.total + " selected | Editing: " + st.dir : "No database open"; }
  function field(label, value, ro, key) { var f = $("form"); f.appendChild(el("label", "", label)); var i = el("input"); i.value = value == null ? "" : value; if (ro) i.readOnly = true; if (key) i.setAttribute("data-key", key); f.appendChild(i); return i; }
  function collect() { var o = {}; [].forEach.call(document.querySelectorAll("#form input[data-key]"), function (i) { o[i.getAttribute("data-key")] = i.value; }); return o; }
  function msg(t, bad) { var m = $("msg"); m.textContent = t; m.className = "msg" + (bad ? " bad" : ""); }
  function saveBtn(label, fn) { var f = $("form"); var b = el("button", "act", label); b.onclick = fn; f.appendChild(el("span")); f.appendChild(b); }
  function detail() {
    var s = $("subs"); s.textContent = ""; var f = $("form"); f.textContent = ""; f.className = "form";
    var subs = SUBS[st.tab] || EDX.subs[st.tab] || [];
    subs.forEach(function (n, i) { var x = el("button", i === st.sub ? "on" : "", n); x.onclick = function () { st.sub = i; detail(); }; s.appendChild(x); });
    if (!st.cur) return;
    var p = st.cur, b = p.base || {}, r = p.row || {};
    if (EDX.detail[st.tab]) { EDX.detail[st.tab](p); return; }
    if (st.tab === "staff" && EDX.staffSub[st.sub]) { EDX.staffSub[st.sub](p); }
    else if (st.tab === "staff" && st.sub === 0) {
      f.appendChild(el("h3", "", "Personal"));
      field("First name", b.first_name); field("Second name", b.second_name); field("Common name", b.common_name);
      field("Date of birth", b.dob); field("Classification", p.isPlayer && p.isNonPlayer ? "Player / Non-player" : p.isPlayer ? "Player" : "Non-player", true);
      f.appendChild(el("h3", "", "Nationality")); field("Nation", b.nation1); field("Second nation", b.nation2);
    } else if (st.tab === "clubs" && st.sub === 0) {
      f.appendChild(el("h3", "", "Club")); field("Long name", r.long_name, 0, "long_name"); field("Short name", r.short_name, 0, "short_name"); field("Nation", r.nation, 0, "nation");
      field("Division", r.division, 0, "division"); field("Last division", r.last_division, 0, "last_division"); field("Last position", r.last_position, 0, "last_position"); field("Reserve division", r.reserve_division, 0, "reserve_division"); field("Cash (£ - max 149.9M)", r.cash, 0, "cash"); field("Professional status (0-3)", r.professional_status, 0, "professional_status"); field("Training (0-20)", r.training, 0, "training"); field("Reputation", r.reputation, 0, "reputation"); field("Public Limited Company (PLC) (-1 yes, 0 no)", r.plc, 0, "plc");
      saveBtn("Save Club", function () { var o = collect(), nm = o.long_name; delete o.long_name; ["nation", "division", "last_division", "reserve_division"].forEach(function (k) { if (String(o[k]).trim() === "" && String(r[k] || "") === "") delete o[k]; }); if (o.short_name === String(r.short_name) && String(r.short_name) === String(r.long_name) && nm.trim().length <= 25) o.short_name = nm.trim(); withRename({ kind: "club", id: st.sid }, r.long_name, nm).then(function () { return call("edClubSave", st.dir, st.sid, o); }).then(function (r) { if (r.ok) { msg("Saved."); keepShow(); } else msg(r.errors.join(" "), true); }, function (e) { if (e) msg(e.message, true); }); });
    } else if (st.tab === "clubs" && EDX.clubSub[st.sub]) {
      EDX.clubSub[st.sub](p);
    } else if (st.tab === "clubs" && (st.sub === 5 || st.sub === 6)) {
      (p.roster || []).filter(function (g) { return st.sub === 6 ? g.name === "Squad" : g.name !== "Squad" && !/Chairman|Directors/.test(g.name); }).forEach(function (g) { f.appendChild(el("h3", "", g.name + " (" + g.people.length + "/" + g.limit + ")")); g.people.forEach(function (x) { field(x.job || "", x.name, true); }); });
      f.appendChild(el("div", "note", "People are placed by their club and job: change them on the Contr page of the Staff tab. The club's slots are filled from that."));
    } else if (st.tab === "nation" && st.sub > 0 && EDX.nationSub) { EDX.nationSub(p);
    } else if (st.tab === "nation") {
      f.appendChild(el("h3", "", "Nation")); field("Name", p.name, 0, "name"); field("Short name", p.short_name, 0, "short_name"); field("Three letter name", p.three, 0, "three"); field("Nationality", p.nationality, 0, "nationality"); var ci = field("Continent", p.continent, 0, "continent"); if (p.continents && p.continents.length) { var dl = document.getElementById("dl-cont") || el("datalist"); dl.id = "dl-cont"; dl.textContent = ""; p.continents.forEach(function (c) { var o = el("option"); o.value = c; dl.appendChild(o); }); document.body.appendChild(dl); ci.setAttribute("list", "dl-cont"); } field("Federation", p.federation, true);
      field("Reputation", p.reputation, 0, "reputation"); field("Clubs", p.clubs, true); field("Staff", p.staff, true); field("Region (0-14)", p.region, 0, "region"); field("Actual region (0-24)", p.sub_region, 0, "sub_region"); field("Capital city (name or #id)", p.capital, 0, "capital"); field("National stadium", p.stadium, 0, "stadium");
      saveBtn("Save Nation", function () { var o = collect(), nm = o.name; delete o.name; if (o.short_name === String(p.short_name) && String(p.short_name) === String(p.name) && nm.trim().length <= 25) o.short_name = nm.trim(); withRename({ kind: "nation", id: st.sid }, p.name, nm).then(function () { return call("edNationSave", st.dir, st.sid, o); }).then(function (r) { if (r.ok) { msg("Saved."); keepShow(); } else msg(r.errors.join(" "), true); }, function (e) { if (e) msg(e.message, true); }); });
    } else { f.appendChild(el("h3", "", "This page is not built yet")); }
  }
  var PAGE = 300;
  var KINDS = {
    staff: { title: "Staff", paged: true, find: function (p) { return call("edFindPrefix", st.dir, "staff", st.staffKind, p); }, load: function (off, q, n) { return call("edList", st.dir, st.staffKind, q, st.filter || {}, "name", false, off, n || PAGE).then(function (r) { return { total: r.total, rows: r.rows.map(function (x) { return { id: x.staff_id, name: x.name }; }) }; }); }, get: function (id) { return call("edGet", st.dir, id); } },
    clubs: { title: "Club", paged: true, find: function (p) { return call("edFindPrefix", st.dir, "clubs", "", p); }, load: function (off, q, n) { return call("edClubList", st.dir, q, st.filter || {}, "name", false, off, n || PAGE).then(function (r) { return { total: r.total, rows: r.rows.map(function (x) { return { id: x.club_id, name: x.name }; }) }; }); }, get: function (id) { return call("edClubGet", st.dir, id); } },
    nation: { title: "Nation", paged: false, load: function (off, q) { return call("edNationList", st.dir, q).then(function (r) { return { total: r.length, rows: r.map(function (x) { return { id: x.nation_id, name: x.name }; }) }; }); }, get: function (id) { return call("edNationGet", st.dir, id); } }
  };
  function newForm() {
    var kk = kindOf(st.tab);
    if (kk && kk.add) { var f0 = $("form"); $("subs").textContent = ""; f0.textContent = ""; st.cur = null; $("title").textContent = "New " + (kk.addLabel || kk.title); kk.add(); return; }
    var f = $("form"), s = $("subs"); s.textContent = ""; f.textContent = ""; st.cur = null; $("title").textContent = "New " + (st.tab === "clubs" ? "Club" : "Nation");
    if (st.tab === "clubs") {
      f.appendChild(el("h3", "", "New club")); field("Long name", "", 0, "name"); field("Short name", "", 0, "short"); field("Nation", "", 0, "nation"); field("Division", "", 0, "division"); field("Reputation", "", 0, "reputation"); field("Cash", "", 0, "cash");
      saveBtn("Add Club", function () { var o = collect(); var c = { name: o.name, short: o.short, nation: o.nation, division: o.division || undefined }; if (o.reputation) c.reputation = +o.reputation; if (o.cash) c.cash = +o.cash;
        call("addClubs", st.dir, [c]).then(function (r) { msg(r.notes.join(" ")); show(); }, function (e) { msg(e.message, true); }); });
    } else {
      f.appendChild(el("h3", "", "New nation")); field("Name", "", 0, "name"); field("Short name", "", 0, "short"); field("Three letter name", "", 0, "three"); field("Nationality", "", 0, "nationality"); field("Copy settings from", "", 0, "like");
      saveBtn("Add Nation", function () { var o = collect(); call("addNations", st.dir, [{ name: o.name, short: o.short, three: o.three, nationality: o.nationality, like: o.like || undefined }]).then(function (r) { msg(r.notes.join(" ")); show(); }, function (e) { msg(e.message, true); }); });
    }
  }
  function kindOf(tab) { return KINDS[tab] || EDX.kinds[tab] || null; }
  function cap() { $("listcap").textContent = st.total > st.rows.length ? (st.base + 1) + "-" + (st.base + st.rows.length) + " of " + st.total + " records" : st.total + " records"; }
  function rowEl(r) {
    var d = el("div", r.id === st.sid ? "sel" : "", r.name); d.setAttribute("data-id", r.id);
    d.onclick = function () { pick(r.id); }; return d;
  }
  function list() {
    var l = $("list"); l.textContent = "";
    var kk = kindOf(st.tab);
    if (st.dir && (st.tab === "clubs" || st.tab === "nation" || (kk && kk.add))) { var nb = el("div", "newbtn", "+ New " + (kk && kk.addLabel ? kk.addLabel : st.tab === "clubs" ? "Club" : "Nation") + "…"); nb.onclick = newForm; l.appendChild(nb); }
    st.rows.forEach(function (r) { l.appendChild(rowEl(r)); });
    cap();
    $("q").classList.toggle("hide", !(st.dir && kk && !kk.noSearch));
    $("kindsel").classList.toggle("hide", !(st.tab === "staff" && st.dir));
  }
  function loadMore() {
    var k = kindOf(st.tab); if (!k || !k.paged || st.loading || st.base + st.rows.length >= st.total) return;
    st.loading = true; var tab = st.tab, q = st.query, gen = st.gen;
    k.load(st.base + st.rows.length, q).then(function (r) {
      st.loading = false; if (tab !== st.tab || q !== st.query || gen !== st.gen) return;
      var l = $("list"); r.rows.forEach(function (x) { st.rows.push(x); l.appendChild(rowEl(x)); });
      cap();
    }, function (e) { st.loading = false; msg(e.message, true); });
  }
  // rows above the first loaded one (after a jump into the middle of a long list)
  function loadPrev(done) {
    var k = kindOf(st.tab); if (!k || !k.paged || st.loading || st.base <= 0) { if (done) done(); return; }
    st.loading = true; var tab = st.tab, q = st.query, gen = st.gen, nb = Math.max(0, st.base - PAGE), n = st.base - nb;
    k.load(nb, q, n).then(function (r) {
      st.loading = false; if (tab !== st.tab || q !== st.query || gen !== st.gen) return;
      var l = $("list"), h0 = l.scrollHeight, first = l.querySelector("[data-id]");
      r.rows.slice(0, n).forEach(function (x) { l.insertBefore(rowEl(x), first); });
      st.rows = r.rows.slice(0, n).concat(st.rows); st.base = nb; l.scrollTop += l.scrollHeight - h0; cap(); if (done) done();
    }, function (e) { st.loading = false; msg(e.message, true); });
  }
  function scrollToSel() { var d = $("list").querySelector("div.sel"); if (d && d.scrollIntoView) d.scrollIntoView({ block: "nearest" }); }
  function pick(id) {
    var k = kindOf(st.tab); if (!k) return;
    st.sid = id; status();
    [].forEach.call($("list").children, function (d) { d.className = d.getAttribute("data-id") === String(id) ? "sel" : (d.className === "newbtn" ? "newbtn" : ""); });
    scrollToSel();
    var tab = st.tab;
    k.get(id).then(function (p) { if (tab !== st.tab || id !== st.sid) return; st.cur = p; $("title").textContent = k.title; detail(); }, function (e) { $("title").textContent = String(e.message || e); });
  }
  function show(keepId, hint) {
    var k = kindOf(st.tab);
    $("title").textContent = TABS.filter(Boolean).filter(function (t) { return t[0] === st.tab; })[0][1];
    st.sid = -1; st.cur = null; st.rows = []; st.total = 0; st.loading = false; st.base = 0; st.gen = (st.gen || 0) + 1;
    if (!k || !st.dir) { list(); detail(); if (!k) $("form").appendChild(el("h3", "", "This page is not built yet")); status(); return; }
    var tab = st.tab, gen = st.gen;
    k.load(0, st.query).then(function (r) { if (tab !== st.tab || gen !== st.gen) return; st.rows = r.rows; st.total = r.total; list(); detail(); status(); var byName = hint ? r.rows.filter(function (x) { return x.name === hint; })[0] : null; var want = keepId !== undefined && keepId !== -1 && r.rows.some(function (x) { return x.id === keepId; }) ? keepId : byName ? byName.id : (r.rows.length ? r.rows[0].id : -1); if (want >= 0) pick(want); if (hint && !byName && keepId !== undefined && !r.rows.some(function (x) { return x.id === keepId; }) && k.paged && k.find) jump(hint); }, function (e) { msg(e.message, true); });
  }
  // reloads the list after a save and stays on the same record
  function keepShow() { var id = st.sid, i = document.querySelector("#form input[data-key=long_name], #form input[data-key=name], #form input[data-key=text]"); show(id, i ? i.value : ""); }
  $("list").addEventListener("scroll", function () {
    var l = $("list"); if (l.scrollTop + l.clientHeight > l.scrollHeight - 300) loadMore();
    if (l.scrollTop < 40 && st.base > 0) loadPrev();
  });
  var qTimer = null;
  $("q").addEventListener("input", function () { clearTimeout(qTimer); qTimer = setTimeout(function () { st.query = $("q").value; show(); }, 350); });
  $("kindsel").addEventListener("change", function () { st.staffKind = $("kindsel").value; show(); });

  // ------------------------------------------------------------ type-ahead: letters typed with the list in front jump to the first name that starts with them
  var ta = { text: "", timer: null };
  function jump(text) {
    var k = kindOf(st.tab); if (!k || !st.dir) return;
    var low = text.toLowerCase();
    function inLoaded() { return st.rows.filter(function (r) { return String(r.name).toLowerCase().indexOf(low) === 0; })[0]; }
    var hit = inLoaded();
    if (hit) { pick(hit.id); return; }
    if (!k.paged || !k.find) { msg("No name starts with \"" + text + "\".", true); return; }
    k.find(text).then(function (idx) {
      if (idx < 0) { msg("No name starts with \"" + text + "\".", true); return; }
      var base = Math.max(0, idx - 5); st.gen++; st.loading = true;
      k.load(base, st.query, PAGE).then(function (r) {
        st.loading = false; st.rows = r.rows.slice(0, PAGE); st.base = base; st.total = r.total; list();
        var h = inLoaded(); if (h) pick(h.id);
      });
    }, function (e) { msg(e.message, true); });
  }
  document.addEventListener("keydown", function (e) {
    var t = e.target, tag = t && t.tagName; if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.ctrlKey || e.altKey || e.metaKey) return;
    if (document.querySelector(".back")) return;
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && st.rows.length) {
      var i = -1; st.rows.forEach(function (r, n) { if (r.id === st.sid) i = n; });
      var n2 = Math.max(0, Math.min(st.rows.length - 1, i + (e.key === "ArrowDown" ? 1 : -1))); if (n2 !== i) pick(st.rows[n2].id); e.preventDefault(); return;
    }
    if (e.key.length !== 1 || e.key === " " && !ta.text) return;
    ta.text += e.key; clearTimeout(ta.timer); ta.timer = setTimeout(function () { ta.text = ""; }, 1200);
    jump(ta.text); e.preventDefault();
  });

  // ------------------------------------------------------------ dialogs (menu actions)
  function dialog(title, fields, okLabel, run, text, onClose) {
    var back = el("div", "back"), box = el("div", "dlg"); back.appendChild(box);
    box.appendChild(el("div", "dlgtitle", title)); if (text) box.appendChild(el("div", "dlgtext", text));
    var g = el("div", "dlgform"), inputs = {};
    fields.forEach(function (f) {
      g.appendChild(el("label", "", f.label));
      var i;
      if (f.type === "select") { i = el("select"); f.options.forEach(function (o) { var op = el("option", "", o); op.value = o; i.appendChild(op); }); }
      else if (f.type === "path") {
        var w = el("div", "pathrow"); i = el("input"); i.value = f.value || "";
        var b = el("button", "", "…"); b.onclick = function () { (f.kind === "folder" ? window.cm.pickFolder(f.label, i.value || undefined) : window.cm.pickOpen(f.label, f.filters || [{ name: "All files", extensions: ["*"] }])).then(function (v) { if (v) i.value = v; }); };
        w.appendChild(i); w.appendChild(b); g.appendChild(w); inputs[f.key] = i; return;
      } else { i = el("input"); i.value = f.value == null ? "" : f.value; }
      g.appendChild(i); inputs[f.key] = i;
    });
    box.appendChild(g);
    var m = el("div", "dlgmsg"); box.appendChild(m);
    var row = el("div", "dlgbtns"), ok = el("button", "act", okLabel), cancel = el("button", "", "Close");
    cancel.onclick = function () { back.remove(); if (onClose) onClose(); };
    ok.onclick = function () {
      var v = {}; Object.keys(inputs).forEach(function (k) { v[k] = inputs[k].value; });
      ok.disabled = true; m.className = "dlgmsg"; m.textContent = "Working…";
      Promise.resolve().then(function () { return run(v, m, back); }).then(function (r) { if (r !== false) { m.textContent = r || "Done."; } ok.disabled = false; }, function (e) { m.className = "dlgmsg bad"; m.textContent = String(e.message || e); ok.disabled = false; });
    };
    row.appendChild(ok); row.appendChild(cancel); box.appendChild(row);
    document.body.appendChild(back);
  }
  // ---- renames: the database changes at once; when cm0102.exe looks the old name up, a new exe is made (named once)
  function askExe() {
    return new Promise(function (res, rej) {
      dialog("Name Of The New Exe", [{ key: "exe", label: "File name (for example My Game.exe)", value: "" }], "OK", function (v, m, back) {
        return call("setExeName", st.dir, v.exe).then(function () { back.remove(); res(); return false; });
      }, "The game looks up the name that you change, so a new game exe is made from the original cm0102.exe with the new names and put next to the Data folder. It is made again after every rename. The original cm0102.exe is never changed.", function () { rej(null); });
    });
  }
  function askBase() {
    return new Promise(function (res, rej) {
      dialog("Original cm0102.exe", [{ key: "base", label: "Original cm0102.exe of the game (3.9.68, before any patch)", type: "path", kind: "file", filters: [{ name: "Game exe", extensions: ["exe"] }] }], "OK", function (v, m, back) {
        if (!v.base) throw new Error("Choose the exe.");
        return call("exeSettings", st.dir).then(function (s0) { return call("setExeName", st.dir, s0.exe, v.base); }).then(function () { back.remove(); res(); return false; });
      }, "The new exe is made from the original exe of the game; it was not found next to the Data folder.", function () { rej(null); });
    });
  }
  function renameFlow(spec, from, to) {
    return call("renameKey", st.dir, { kind: spec.kind, id: spec.id, compKind: spec.compKind, from: from, to: to }).then(function (r) { if (r.notes && r.notes.length) msg(r.notes.join(" ")); return r; }, function (e) {
      var m = String(e && e.message || e);
      if (/NEEDEXE:/.test(m)) return askExe().then(function () { return renameFlow(spec, from, to); });
      if (/NEEDBASE:/.test(m)) return askBase().then(function () { return renameFlow(spec, from, to); });
      throw e;
    });
  }
  function withRename(spec, oldName, newName) {
    newName = String(newName == null ? "" : newName).trim();
    if (!newName || newName === String(oldName == null ? "" : oldName).trim()) return Promise.resolve();
    return renameFlow(spec, String(oldName).trim(), newName);
  }
  function needDb() { if (!st.dir) { msg("Open or create a database first.", true); return false; } return true; }
  function reopen(dir) { st.dir = dir; st.sid = -1; show(); }
  var XF = [{ name: "Excel / CSV", extensions: ["xlsx", "csv", "txt"] }];
  var ACTIONS = {
    find: function () { $("q").focus(); $("q").select(); },
    findAgain: function () { var q = $("q").value; if (!q) return ACTIONS.find(); var i = -1; st.rows.forEach(function (r, n) { if (r.id === st.sid) i = n; }); var low = q.toLowerCase(), j; for (j = i + 1; j < st.rows.length; j++) if (String(st.rows[j].name).toLowerCase().indexOf(low) >= 0) break; if (j < st.rows.length) pick(st.rows[j].id); else msg("No more matches in the list."); },
    resort: function () { if (st.dir) show(st.sid); },
    resetFilter: function () { $("q").value = ""; st.query = ""; st.filter = null; if (st.dir) show(st.sid); },
    newItem: function () { var k = kindOf(st.tab); if (st.tab === "clubs") ACTIONS.addClub(); else if (st.tab === "nation") ACTIONS.addNation(); else if (k && k.add) { st.sid = -1; st.cur = null; $("form").textContent = ""; $("form").className = "form"; k.add(); } else msg("New items cannot be added on this tab.", true); },
    nextEdit: function () { var t = TABS.filter(Boolean), i = 0; t.forEach(function (x, n) { if (x[0] === st.tab) i = n; }); ACTIONS.goTab(t[(i + 1) % t.length][0]); },
    prevEdit: function () { var t = TABS.filter(Boolean), i = 0; t.forEach(function (x, n) { if (x[0] === st.tab) i = n; }); ACTIONS.goTab(t[(i + t.length - 1) % t.length][0]); },
    goTab: function (id) { st.tab = id; st.sub = 0; st.query = ""; st.filter = null; $("q").value = ""; bar(); show(); },
    open: function () { window.cm.pickFolder("Open a database (Data folder)").then(function (d) { if (d) reopen(d); }); },
    reload: function () { if (st.dir) show(); },
    openFolder: function () { if (st.dir) window.cm.open(st.dir); },
    new: function () {
      dialog("New Database", [
        { key: "tpl", label: "Template (Data folder with the clubs, nations and competitions to start from)", type: "path", kind: "folder" },
        { key: "out", label: "New database folder (must be empty)", type: "path", kind: "folder" }
      ], "Create", function (v) {
        if (!v.tpl || !v.out) throw new Error("Choose both folders.");
        return call("createBlank", v.tpl, v.out, { eraseStaff: true, eraseHistory: true }).then(function (r) { reopen(v.out); return "Created. " + (r.summary || []).join(" "); });
      }, "The new database has no people (one placeholder person stays: the game's tools need it). Add nations, clubs, players and staff afterwards.");
    },
    addClub: function () { if (needDb()) { st.tab = "clubs"; bar(); show(); setTimeout(newForm, 600); } },
    addNation: function () { if (needDb()) { st.tab = "nation"; bar(); show(); setTimeout(newForm, 600); } },
    genPlayers: function () {
      if (!needDb()) return;
      dialog("Generate Players", [
        { key: "club", label: "Club" }, { key: "count", label: "How many", value: "24" }, { key: "namesFrom", label: "Names from nation (empty = the club's nation)" },
        { key: "minAge", label: "Youngest age", value: "17" }, { key: "maxAge", label: "Oldest age", value: "34" },
        { key: "minCa", label: "Lowest ability (CA)", value: "60" }, { key: "maxCa", label: "Highest ability (CA)", value: "130" }
      ], "Generate", function (v) {
        return call("generatePlayers", st.dir, { club: v.club, count: +v.count, namesFrom: v.namesFrom || undefined, minAge: +v.minAge, maxAge: +v.maxAge, minCa: +v.minCa, maxCa: +v.maxCa }).then(function (r) { return r.notes.join(" ") + " A backup was made."; });
      }, "Makes a balanced squad (goalkeepers, defenders, midfielders, strikers) with random names, ages and abilities. At most 40 players per club.");
    },
    genStaff: function () {
      if (!needDb()) return;
      dialog("Generate Staff", [
        { key: "club", label: "Club" }, { key: "namesFrom", label: "Names from nation (empty = the club's nation)" },
        { key: "manager", label: "Manager (1 or 0)", value: "1" }, { key: "assistant", label: "Assistant manager (1 or 0)", value: "1" },
        { key: "coaches", label: "Coaches (max 5)", value: "3" }, { key: "physios", label: "Physios (max 3)", value: "2" }, { key: "scouts", label: "Scouts (max 7)", value: "2" }
      ], "Generate", function (v) {
        return call("generateStaff", st.dir, { club: v.club, namesFrom: v.namesFrom || undefined, manager: v.manager === "1", assistant: v.assistant === "1", coaches: +v.coaches, physios: +v.physios, scouts: +v.scouts }).then(function (r) { return r.notes.join(" ") + " A backup was made."; });
      });
    },
    import: function () {
      if (!needDb()) return;
      function lines(r) { return (r.errors || []).slice(0, 12).map(function (e) { return "  " + e; }).join("\n") + ((r.errors || []).length > 12 ? "\n  … and " + (r.errors.length - 12) + " more problems" : ""); }
      dialog("Import From Excel / CSV", [
        { key: "file", label: "File", type: "path", kind: "file", filters: XF },
        { key: "kind", label: "What is in the file", type: "select", options: ["New clubs", "New nations", "Players: merge (update people that are there, add the new ones)", "Players: add all as new people", "Players: only change existing people (by staff_id)", "Staff: merge (update people that are there, add the new ones)", "Staff: add all as new people", "Staff: only change existing people (by staff_id)"] }
      ], "Import", function (v, m) {
        if (!v.file) throw new Error("Choose a file.");
        if (v.kind === "New clubs") return call("importNewClubs", st.dir, v.file).then(function (r) { show(); return r.notes.join(" "); });
        if (v.kind === "New nations") return call("importNewNations", st.dir, v.file).then(function (r) { show(); return r.notes.join(" "); });
        var kind = v.kind.indexOf("Players") === 0 ? "players" : "nonplayers", mode = v.kind.indexOf("merge") > 0 ? "merge" : v.kind.indexOf("add all") > 0 ? "new" : "update";
        m.textContent = "Reading and checking the file… (a big file takes a minute)";
        return call("importPeople", st.dir, kind, v.file, mode, false).then(function (r) {
          if (!r.ok) { m.className = "dlgmsg bad"; return "Nothing was imported: " + (r.errors || []).length + " problems in the file.\nRows read: " + r.rowsRead + ".\n" + lines(r) + (mode === "new" ? "\nThe squads are full because these people are in the database already: use \"merge\"." : ""); }
          if (!r.rowsToCreate && !r.rowsToChange) return "Nothing to do: the file matches the database (" + r.rowsRead + " rows read).\n" + (r.notes || []).join("\n");
          m.textContent = (r.notes || []).join("\n") + "\nImporting " + (r.rowsToCreate + r.rowsToChange) + " rows… (a big file takes several minutes)";
          return call("importPeople", st.dir, kind, v.file, mode, true).then(function (a) {
            if (!a.ok) { m.className = "dlgmsg bad"; return "Nothing was imported:\n" + lines(a); }
            show();
            return "Imported. Rows read: " + a.rowsRead + ". New people: " + a.rowsToCreate + ", changed: " + a.rowsToChange + ". " + (a.dupSkipped ? a.dupSkipped + " duplicate rows in the file were left out. " : "") + (a.fixes && a.fixes.length ? "Values outside the game's range were set to the nearest allowed one (" + a.fixes.reduce(function (t, x) { return t + x.count; }, 0) + "). " : "") + (a.backup ? "A backup was made.\n" : "") + (a.notes || []).join("\n");
          });
        });
      }, "Columns: clubs: name, short name, nation, division, reputation, cash. Nations: name, short name, three letter name, nationality, copy from. People: the columns of a DB Tool export. \"Merge\" finds people already in the database by name and birth date (the staff_id is trusted only when it is the same person) and adds only the rest; \"add all as new\" is for a database without these people; clubs and nations named in the file must exist in the database.");
    },
    saveAs: function () {
      if (!needDb()) return;
      dialog("Save Database As", [{ key: "out", label: "Folder to save the database in (new or empty)", type: "path", kind: "folder" }], "Save", function (v) {
        if (!v.out) throw new Error("Choose a folder.");
        return call("saveDatabaseAs", st.dir, v.out).then(function (r) { reopen(v.out); return "Saved " + r.files + " files to " + v.out + " and opened that folder. " + r.notes.join(" "); });
      }, "Copies the whole database (every file of the Data folder) to the folder you choose and goes on editing there. The old folder stays as it is. Every change is saved at once; this makes a copy of the database in another place.");
    },
    renameNation: function () {
      if (!needDb()) return;
      dialog("Rename Nation", [{ key: "from", label: "Nation now called" }, { key: "to", label: "New name" }], "Rename", function (v) {
        if (!v.from || !v.to) throw new Error("Fill in both names.");
        return renameFlow({ kind: "nation", id: -1 }, v.from.trim(), v.to.trim()).then(function (r) { show(); return "Done. " + (r.notes || []).join(" "); });
      }, "Changes the nation, its two national teams and euro.cfg. The game looks up the nation by its name, so a new exe with the new name is made from the original cm0102.exe (you name it once).");
    },
    newExe: function () {
      if (!needDb()) return;
      call("exeSettings", st.dir).then(function (s0) {
        var list = s0.renames.length ? s0.renames.map(function (x) { return x.kind + ": " + x.from + " -> " + x.to; }).join("\n") : "No name has been changed yet.";
        dialog("New Game Exe", [
          { key: "exe", label: "Name of the new exe", value: s0.exe },
          { key: "base", label: "Original cm0102.exe (empty = found next to the Data folder)", type: "path", kind: "file", filters: [{ name: "Game exe", extensions: ["exe"] }], value: s0.base }
        ], "Make Exe", function (v) {
          return call("setExeName", st.dir, v.exe, v.base || undefined).then(function () { return call("makeExe", st.dir); }).then(function (r) { return "Made " + r.file + "\n" + r.notes.join("\n"); });
        }, "Makes the exe from the original cm0102.exe with every name changed so far, next to the Data folder.\n\n" + list);
      }, function (e) { msg(e.message, true); });
    },
    check: function () {
      if (!needDb()) return;
      dialog("Check Database", [], "Run Check", function (v, m) {
        return call("edValidate", st.dir).then(function (cs) {
          var bad = cs.filter(function (c) { return c.count > 0; });
          return bad.length ? bad.map(function (c) { return "[" + c.level + "] " + c.title + ": " + c.count; }).join("\n") : "No problems found.";
        });
      }, "Checks names the game looks up, league sizes, nations per continent, squads, ages and places per club.");
    },
    about: function () { dialog("About CM Database Builder", [], "OK", function () { return false; }, "Builds Championship Manager 01/02 databases: nations, clubs, players, staff, stadiums, competitions and more. Names that the game looks up can be renamed, with a new exe made from the original one. © 2026 Executor21. Open source."); }
  };
  EDX.h = { st: st, el: el, $: $, call: call, msg: msg, field: field, collect: collect, saveBtn: saveBtn, show: show, keepShow: keepShow, withRename: withRename, dialog: dialog, pick: pick, PAGE: PAGE, status: status, detail: detail, newForm: newForm };
  window.EDX_ready && window.EDX_ready();
  window.__act = ACTIONS;
  window.cm.onMenu(function (a) { if (a.indexOf("tab:") === 0) ACTIONS.goTab(a.slice(4)); else if (ACTIONS[a]) ACTIONS[a](); });
  window.cm.initialDir().then(function (d) { console.log("dir", d); if (d) { st.dir = d; show(); } }).catch(function (e) { console.log("ERR", e.message); });
  bar(); detail(); status();
})();
