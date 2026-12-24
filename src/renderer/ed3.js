// CM Database Builder 2.0: Delete Item, Advanced Search and Filter, Board editing, the national contract of a person, nation languages,
// the lines of player_setup.cfg as forms, and the load checks in Validate.
(function () {
  "use strict";
  var EDX = window.EDX, H = EDX.h, st = H.st, el = H.el, $ = H.$, call = H.call, msg = H.msg, A = window.__act;
  function tf(label, value, o) { o = o || {}; var f = $("form"); f.appendChild(el("label", "", label)); var i = el("input"); i.value = value == null ? "" : value; if (o.list) i.setAttribute("list", o.list); if (o.ro) i.readOnly = true; f.appendChild(i); return i; }
  function sel(label, value, options) { var f = $("form"); f.appendChild(el("label", "", label)); var s = el("select"); options.forEach(function (o) { var op = el("option", "", o[1]); op.value = o[0]; if (String(o[0]) === String(value)) op.selected = true; s.appendChild(op); }); f.appendChild(s); return s; }
  function button(label, fn) { var f = $("form"); var b = el("button", "act", label); b.onclick = fn; f.appendChild(el("span")); f.appendChild(b); return b; }
  function datalist(id, items) { var d = document.getElementById(id) || el("datalist"); d.id = id; d.textContent = ""; items.forEach(function (x) { var o = el("option"); o.value = x; d.appendChild(o); }); document.body.appendChild(d); }
  function fail(e) { if (e) msg(e.message || String(e), true); }

  // ---------------------------------------------------------------- Delete Item
  var DELKIND = { staff: "staff", clubs: "clubs", stadia: "stadia", cities: "cities" };
  A.deleteItem = function () {
    if (!st.dir) { msg("Open or create a database first.", true); return; }
    var kind = DELKIND[st.tab] || st.tab;
    if (st.sid < 0 || !st.cur) { msg("Pick the item to delete in the list first.", true); return; }
    var name = ($("title").textContent || "") + " " + st.sid;
    var row = document.querySelector("#list div.sel"); if (row) name = row.textContent;
    H.dialog("Delete Item", [], "Delete", function (v, m, back) {
      return call("deleteItem", st.dir, kind, st.sid).then(function (r) { H.show(); return r.notes.join(" ") + " A backup was made (" + r.backup + ")."; });
    }, "Delete \"" + name + "\"?\n\nEvery number after it moves down by one, in every place that uses it. A delete that would leave something pointing at nothing is refused with the reason. A backup is made first.");
  };

  // ---------------------------------------------------------------- Advanced Search and Filter
  function condDialog(title, text) {
    if (!st.dir) { msg("Open or create a database first.", true); return; }
    var kind = st.tab === "clubs" ? "clubs" : st.tab === "staff" ? st.staffKind : null;
    if (!kind) { msg("Advanced search works on the Staff and Clubs tabs.", true); return; }
    call("edColumns", kind).then(function (cols) {
      var ops = ["==", "!=", ">=", "<="], fields = [];
      for (var i = 1; i <= 3; i++) {
        fields.push({ key: "f" + i, label: "Field " + i, type: "select", options: [""].concat(cols) });
        fields.push({ key: "o" + i, label: "Compare " + i, type: "select", options: ops });
        fields.push({ key: "v" + i, label: "Value " + i, value: "" });
      }
      H.dialog(title, fields, "Apply", function (v, m, back) {
        var conds = [];
        for (var k = 1; k <= 3; k++) if (v["f" + k]) { if (v["v" + k] === "") throw new Error("Value " + k + " is empty."); conds.push({ field: v["f" + k], op: v["o" + k] === "==" ? "=" : v["o" + k], value: v["v" + k] }); }
        if (!conds.length) throw new Error("Pick at least one field.");
        st.filter = { conds: conds }; H.show();
        back.remove(); msg("Filter on: " + conds.map(function (c) { return c.field + " " + (c.op === "=" ? "==" : c.op) + " " + c.value; }).join(" and ") + ". Search > Cancel / Reset Filter shows everything again.");
        return false;
      }, text);
    }, fail);
  }
  A.advSearch = function () { condDialog("Advanced Search", "Finds the records where every line is true (up to three lines). The list then holds only the matches, the first one is selected. Numbers are compared as numbers, text without capitals and accents."); };
  A.filter = function () { condDialog("Filter", "Shows only the records where every line is true (up to three lines), until you use Search > Cancel / Reset Filter."); };

  // ---------------------------------------------------------------- Board (Club tab, page 5)
  EDX.clubSub[4] = function (p) {
    var f = $("form"), cid = p.club_id;
    var JOBS = [["1", "Chairman"], ["2", "Director"], ["3", "Managing Director"], ["4", "Director of Football"], ["5", "Manager"], ["6", "Assistant Manager"], ["7", "Reserve Manager"]];
    f.appendChild(el("h3", "", "Board and managers"));
    (p.roster || []).filter(function (g) { return /Chairman|Directors|Manager|Assistant/.test(g.name); }).forEach(function (g) {
      if (!g.people.length) tf(g.name, "(nobody)", { ro: true });
      g.people.forEach(function (x, i) {
        tf(i ? "" : g.name, x.name + " (id " + x.staff_id + ")" + (x.job ? " - " + x.job : ""), { ro: true });
        f.appendChild(el("span")); var b = el("button", "", "Del"); b.onclick = function () { call("edBoardRemove", st.dir, cid, x.staff_id).then(function (r) { msg(r.notes.join(" ")); H.keepShow(); }, fail); }; f.appendChild(b);
      });
    });
    f.appendChild(el("h3", "", "Add"));
    var job = sel("Job", "1", JOBS), who = tf("Person (type a name)", "", { list: "dl-board" });
    who.addEventListener("input", function () { call("edBoardPeople", st.dir, who.value).then(function (r) { datalist("dl-board", r); }, function () {}); });
    button("Add", function () { call("edBoardSet", st.dir, cid, who.value, Number(job.value)).then(function (r) { msg(r.notes.join(" ")); H.keepShow(); }, fail); });
    f.appendChild(el("div", "note", "Only staff (not players) can sit on the board. A job that is taken must be freed first (Del). Add moves the person from his old club."));
  };

  // ---------------------------------------------------------------- Contr: the national team that has the person under contract
  var contrOld = EDX.staffSub[1];
  EDX.staffSub[1] = function (p) {
    contrOld(p);
    var JOBS = [["0", "No job"], ["1", "Chairman"], ["5", "Manager"], ["6", "Assistant Manager"], ["8", "Coach"], ["9", "Scout"], ["10", "Physio"], ["11", "Player"], ["2", "Director"], ["3", "Managing Director"], ["4", "Director of Football"], ["7", "Reserve Manager"]];
    call("edNatContractGet", st.dir, p.staff_id).then(function (r) {
      if (st.cur !== p) return;
      return call("edNatTeamLabels", st.dir).then(function (teams) {
        if (st.cur !== p) return; datalist("dl-natteam2", teams);
        $("form").appendChild(el("h3", "", "National Contract"));
        var team = tf("National team", r.team, { list: "dl-natteam2" }), job = sel("Job at the national team", String(r.job), JOBS);
        button("Save National Contract", function () { call("edNatContractSave", st.dir, p.staff_id, team.value, Number(job.value)).then(function () { msg("Saved."); H.keepShow(); }, fail); });
      });
    }, fail);
  };

  // ---------------------------------------------------------------- Nation: languages (page 2)
  var natOld = EDX.nationSub;
  EDX.nationSub = function (p) {
    natOld(p);
    if (st.sub !== 1) return;
    call("edLangGet", st.dir, p.nation_id).then(function (l) {
      if (st.cur !== p) return;
      $("form").appendChild(el("h3", "", "Languages (the game's language numbers, 0 = none; 8 = English, 24 = Spanish)"));
      var ins = l.map(function (v, i) { return tf("Language " + (i + 1), v); });
      button("Save Languages", function () { call("edLangSave", st.dir, p.nation_id, ins.map(function (i) { return Number(i.value); })).then(function () { msg("Saved."); H.keepShow(); }, fail); });
    }, fail);
  };

  // ---------------------------------------------------------------- Cfg: player_setup.cfg as forms
  var cfgOld = EDX.detail.cfg;
  EDX.detail.cfg = function (p) {
    if (!/^player_setup\.cfg$/i.test(p.file)) return cfgOld(p);
    var f = $("form"); f.className = "form wide";
    call("setupLines", st.dir).then(function (r) {
      if (st.cur !== p) return;
      var lines = r.lines.map(function (l) { return { type: l.type, fields: l.fields.slice() }; });
      var types = Object.keys(r.types), cur = types[0];
      f.textContent = "";
      f.appendChild(el("div", "note", "player_setup.cfg: what is in place when a new game starts - injuries, loans, retirements from the national team, misconduct. Names must match the database exactly (capitals too). A copy of the original is kept the first time."));
      var bar = el("div", "histbtns"), s = el("select"); types.forEach(function (t) { var o = el("option", "", t + " (" + lines.filter(function (l) { return l.type === t; }).length + ")"); o.value = t; s.appendChild(o); }); bar.appendChild(s); f.appendChild(bar);
      var box = el("div"); f.appendChild(box);
      function wid(c) { return /club|loan to|injury|date|from|to\b/i.test(c) ? "165px" : "110px"; }
      function draw() {
        box.textContent = ""; var cols = r.types[cur], shown = lines.filter(function (l) { return l.type === cur; });
        var head = el("div", "histbtns"); cols.forEach(function (c) { var h = el("b", "", c); h.style.minWidth = wid(c); head.appendChild(h); }); box.appendChild(head);
        shown.forEach(function (l) {
          var row = el("div", "histbtns");
          cols.forEach(function (c, i) { var inp = el("input"); inp.value = l.fields[i] || ""; inp.style.width = wid(c); inp.oninput = function () { l.fields[i] = inp.value; }; row.appendChild(inp); });
          var d = el("button", "", "Del"); d.onclick = function () { lines.splice(lines.indexOf(l), 1); draw(); }; row.appendChild(d); box.appendChild(row);
        });
        var add = el("button", "act", "Add Line"); add.onclick = function () { lines.push({ type: cur, fields: cols.map(function () { return ""; }) }); draw(); }; box.appendChild(add);
      }
      s.onchange = function () { cur = s.value; draw(); };
      draw();
      var save = el("button", "act", "Save File"); save.onclick = function () { call("setupWrite", st.dir, lines).then(function (x) { msg("Saved " + x.count + " lines."); }, fail); }; f.appendChild(save);
    }, fail);
  };

  // ---------------------------------------------------------------- Validate: the 16 load checks
  A.check = function () {
    if (!st.dir) { msg("Open or create a database first.", true); return; }
    H.dialog("Validate Database", [], "Run Check", function (v, m) {
      var out = [];
      return call("edValidate", st.dir).then(function (cs) {
        cs.filter(function (c) { return c.count > 0; }).forEach(function (c) { out.push("[" + c.level + "] " + c.title + ": " + c.count); });
        m.textContent = "Load checks…"; return call("edLoadChecks", st.dir);
      }).then(function (r) {
        var bad = r.checks.filter(function (c) { return c.items.length; });
        bad.forEach(function (c) { out.push("[" + c.level + "] " + c.title + ": " + c.items.length + (c.fix ? " (can be fixed: Tools > Fix Load Problems)" : "") + "\n      " + c.items.slice(0, 3).join("\n      ")); });
        r.euro.forEach(function (x) { out.push("[stop] " + x); });
        return out.length ? out.join("\n") : "No problems found. (" + r.checks.length + " load checks and the Data checks ran.)";
      });
    }, "Runs the Data checks and the 16 load checks of the guide 'What CM0102 Checks When It Loads A Database'. Five of them (key cups without a winner, euro.cfg lines, national teams, coach places, nations without clubs) also run before every save: a change that would add such a problem is not saved.");
  };
  A.fixLoad = function () {
    if (!st.dir) { msg("Open or create a database first.", true); return; }
    call("edLoadChecks", st.dir).then(function (r) {
      var fixable = r.checks.filter(function (c) { return c.items.length && c.fix && ["hist_key", "hist_more", "eng_rep", "coach_slots"].indexOf(c.id) >= 0; });
      H.dialog("Fix Load Problems", [], "Fix", function () {
        if (!fixable.length) return "Nothing to fix.";
        return call("edLoadFix", st.dir, fixable.map(function (c) { return c.id; })).then(function (x) { H.show(); return x.done.join("\n") + "\nA backup was made."; });
      }, fixable.length ? "Fixes: " + fixable.map(function (c) { return c.title + " (" + c.items.length + ") - " + c.fix; }).join("; ") : "No load problem can be fixed here.");
    }, fail);
  };
})();
