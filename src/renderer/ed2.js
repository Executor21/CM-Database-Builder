// The pages of the official Editor after Staff, Clubs and Nation: Stadia, Cities, Cont, StCmp, ClCmp, IntCmp, Refs, Colour, 1st, 2nd, Cmn, Cfg, Weath.
(function () {
  "use strict";
  var EDX = window.EDX, H = EDX.h, st = H.st, el = H.el, $ = H.$, call = H.call, msg = H.msg, withRename = H.withRename;
  var cache = { dir: "" };
  function lk() { if (cache.dir !== st.dir) { [].forEach.call(document.querySelectorAll("datalist"), function (d) { d.remove(); }); cache = { dir: st.dir }; } return cache; }
  function once(key, fn) { var c = lk(); if (!c[key]) c[key] = fn(); return c[key]; }
  function datalist(id, items) { var d = el("datalist"); d.id = id; items.forEach(function (x) { var o = el("option"); o.value = x; d.appendChild(o); }); document.body.appendChild(d); }
  // lists for the pickers: built once for each database
  function ensure(id) {
    var c = lk(), key = id === "dl-stad" ? "dl-city" : id;
    return once("dl:" + key, function () {
      if (id === "dl-nation") return call("edNationList", st.dir, "").then(function (r) { datalist(id, r.map(function (x) { return x.name; })); });
      if (id === "dl-city" || id === "dl-stad") return once("lookups", function () { return call("edStadiumLookups", st.dir); }).then(function (r) { datalist("dl-city", r.cities); datalist("dl-stad", r.stadiums); });
      if (id === "dl-clubteam") return call("edTeamNames", st.dir, "club").then(function (r) { datalist(id, r); });
      if (id === "dl-natteam") return call("edTeamNames", st.dir, "nation").then(function (r) { datalist(id, r); });
      return Promise.resolve();
    }).then(function () { return c; });
  }
  function ensureAll(ids) { return Promise.all(ids.map(ensure)); }

  // ---- form pieces (the page's own form grid)
  function row(label, input) { var f = $("form"); f.appendChild(el("label", "", label)); f.appendChild(input); return input; }
  function tf(label, value, key, o) { o = o || {}; var i = el("input"); i.value = value == null ? "" : value; if (key) i.setAttribute("data-key", key); if (o.ro) i.readOnly = true; if (o.list) i.setAttribute("list", o.list); return row(label, i); }
  function sf(label, value, key, options) {
    var s = el("select"); s.setAttribute("data-key", key); var has = false;
    options.forEach(function (o) { var op = el("option", "", o[1]); op.value = o[0]; if (String(o[0]) === String(value)) { op.selected = true; has = true; } s.appendChild(op); });
    if (!has && value !== "" && value != null) { var x = el("option", "", String(value)); x.value = value; x.selected = true; s.appendChild(x); }
    return row(label, s);
  }
  function collect() { var o = {}; [].forEach.call(document.querySelectorAll("#form [data-key]"), function (i) { o[i.getAttribute("data-key")] = i.value; }); return o; }
  function finish(p) { return p.then(function (r) { if (r && r.ok === false) msg(r.errors.join(" "), true); else { msg("Saved."); H.keepShow(); } }, function (e) { if (e) msg(e.message || String(e), true); }); }
  var YN = [["0", "No"], ["1", "Yes"]];
  function sub(n) { return st.sub === n; }

  // ---- a table of lines (history): inputs in a grid, add / remove / save
  function grid(cols, widths, rows, lists, saveLabel, onSave) {
    var f = $("form"); f.className = "form wide";
    var g = el("div", "hist"); g.style.gridTemplateColumns = widths.join(" ");
    cols.forEach(function (c) { g.appendChild(el("div", "hh", c)); });
    var lines = [];
    function add(vals) {
      var ins = cols.map(function (c, i) { var x = el("input"); x.value = vals && vals[i] != null ? vals[i] : ""; if (lists && lists[i]) x.setAttribute("list", lists[i]); g.appendChild(x); return x; });
      lines.push(ins);
    }
    rows.forEach(add);
    f.appendChild(g);
    var b = el("div", "histbtns");
    var a = el("button", "", "Add Line"); a.onclick = function () { add(null); }; b.appendChild(a);
    var r = el("button", "", "Remove Last Line"); r.onclick = function () { var l = lines.pop(); if (l) l.forEach(function (x) { x.remove(); }); }; b.appendChild(r);
    var s = el("button", "act", saveLabel); s.onclick = function () { onSave(lines.map(function (l) { return l.map(function (x) { return x.value; }); }).filter(function (l) { return l.some(function (v) { return String(v).trim() !== ""; }); })); }; b.appendChild(s);
    f.appendChild(b);
  }

  // ======================================================================== Stadia
  EDX.kinds.stadia = {
    title: "Stadium", paged: false,
    load: function (off, q) { return call("edStadiumList", st.dir, q || "").then(function (r) { return { total: r.length, rows: r.map(function (x) { return { id: x.stadium_id, name: x.name }; }) }; }); },
    get: function (id) { return call("edStadiumGet", st.dir, id); }
  };
  EDX.detail.stadia = function (p) {
    ensureAll(["dl-city", "dl-stad"]).then(function () {
      if (st.cur !== p) return;
      $("form").appendChild(el("h3", "", "Stadium"));
      tf("Name", p.name, "name"); tf("City", p.city, "city", { list: "dl-city" }); tf("Capacity", p.capacity, "capacity"); tf("Seating", p.seating, "seating"); tf("Expansion", p.expansion, "expansion");
      tf("Nearby stadium", p.nearby, "nearby", { list: "dl-stad" }); sf("Roof", p.roof, "roof", YN); sf("Under-soil heating", p.heating, "heating", YN); tf("Used by", p.clubs, null, { ro: true });
      H.saveBtn("Save Stadium", function () { finish(call("edStadiumSave", st.dir, p.stadium_id, collect())); });
    });
  };

  // ======================================================================== Cities
  EDX.kinds.cities = {
    title: "City", paged: false,
    load: function (off, q) {
      return call("edCityList", st.dir).then(function (r) {
        var m = {}; r.forEach(function (x) { m[x.city_id] = x; }); lk().cities = m;
        var t = String(q || "").trim().toLowerCase(), rows = r.map(function (x) { return { id: x.city_id, name: x.name + (x.nation ? ", " + x.nation : "") }; });
        if (t) rows = rows.filter(function (x) { return x.name.toLowerCase().indexOf(t) >= 0; });
        return { total: rows.length, rows: rows };
      });
    },
    get: function (id) { return Promise.resolve(lk().cities ? lk().cities[id] : null).then(function (c) { if (!c) throw new Error("city not found"); return c; }); }
  };
  EDX.detail.cities = function (p) {
    Promise.all([ensure("dl-nation"), once("weather", function () { return call("edWeatherRegions", st.dir); })]).then(function (a) {
      if (st.cur !== p) return;
      var wr = a[1].map(function (w) { return [String(w.id), w.id + " " + w.name]; }); wr.unshift(["-2", "-2 No weather"]);
      $("form").appendChild(el("h3", "", "City"));
      tf("Name", p.name, "name"); tf("Nation", p.nation, "nation", { list: "dl-nation" }); tf("Latitude", p.latitude, "latitude"); tf("Longitude", p.longitude, "longitude");
      tf("Attraction (0-20)", p.attraction, "attraction"); sf("Weather region", p.weather, "weather", wr); tf("Stadiums here", p.stadiums, null, { ro: true });
      H.saveBtn("Save City", function () { finish(call("edCitySave", st.dir, p.city_id, collect())); });
    });
  };

  // ======================================================================== Cont
  EDX.kinds.cont = {
    title: "Continent", paged: false, noSearch: true,
    load: function () { return call("edContList", st.dir).then(function (r) { return { total: r.length, rows: r.map(function (x) { return { id: x.cont_id, name: x.name }; }) }; }); },
    get: function (id) { return call("edContGet", st.dir, id); }
  };
  EDX.detail.cont = function (p) {
    $("form").appendChild(el("h3", "", "Continent"));
    tf("Name", p.name, "name"); tf("Code", p.code, "code"); tf("Nationality", p.nationality, "nationality"); tf("Federation", p.federation, "federation"); tf("Federation code", p.federation_code, "federation_code");
    H.saveBtn("Save Continent", function () { var o = collect(), nm = o.name; delete o.name; finish(withRename({ kind: "continent", id: p.cont_id }, p.name, nm).then(function () { return call("contSave", st.dir, p.cont_id, o); })); });
  };

  // ======================================================================== StCmp (award history)
  EDX.subs.stcmp = ["1. Details", "2. History"];
  EDX.kinds.stcmp = {
    title: "Staff Competition", paged: false,
    load: function (off, q) { return call("edAwardList", st.dir).then(function (r) { var t = String(q || "").trim().toLowerCase(); var rows = r.map(function (x) { return { id: x.award_id, name: x.name }; }); if (t) rows = rows.filter(function (x) { return x.name.toLowerCase().indexOf(t) >= 0; }); return { total: rows.length, rows: rows }; }); },
    get: function (id) { return call("edAwardGet", st.dir, id); }
  };
  EDX.detail.stcmp = function (p) {
    if (sub(0)) {
      $("form").appendChild(el("h3", "", "Details")); tf("Name", p.name, "name"); tf("Years in history", p.history.length, null, { ro: true });
      H.saveBtn("Save Award", function () { var nm = collect().name; finish(withRename({ kind: "award", id: p.award_id }, p.name, nm)); });
    } else {
      $("form").appendChild(el("div", "note", "Type a person as Name (id 123) or only the id number; a name that is not in the database stays as it is. Value = votes, goals, points."));
      var rows = p.history.map(function (h) { var a = [String(h.year)]; h.places.forEach(function (pl) { a.push(pl.person, pl.value); }); return a; });
      grid(["Year", "First", "Value", "Second", "Value", "Third", "Value"], ["60px", "1fr", "60px", "1fr", "60px", "1fr", "60px"], rows, null, "Save History", function (lines) {
        var hist = lines.map(function (l) { return { year: l[0], places: [{ person: l[1], value: l[2] || 0 }, { person: l[3], value: l[4] || 0 }, { person: l[5], value: l[6] || 0 }] }; });
        finish(call("edAwardSave", st.dir, p.award_id, {}, hist));
      });
    }
  };

  // ======================================================================== ClCmp / IntCmp
  function compKind(tab, ck, title) {
    EDX.subs[tab] = ["1. Details", "2. History"];
    EDX.kinds[tab] = {
      title: title, paged: false,
      load: function (off, q) { return call("edCompList", st.dir, ck, q || "").then(function (r) { return { total: r.length, rows: r.map(function (x) { return { id: x.comp_id, name: x.name }; }) }; }); },
      get: function (id) { return call("edCompGet", st.dir, ck, id); }
    };
    EDX.detail[tab] = function (p) {
      if (sub(0)) {
        $("form").appendChild(el("h3", "", "Details"));
        tf("Name", p.name, "name"); tf("Short name", p.short_name, "short_name"); tf("Three letter name", p.three, "three"); tf("Nation", p.nation, null, { ro: true }); tf("Reputation (0-20)", p.reputation, "reputation");
        H.saveBtn("Save Competition", function () { var o = collect(), nm = o.name; delete o.name; finish(withRename({ kind: "comp", compKind: ck, id: p.comp_id }, p.name, nm).then(function () { return call("edCompSave", st.dir, ck, p.comp_id, o); })); });
      } else {
        var list = ck === "club" ? "dl-clubteam" : "dl-natteam";
        ensure(list).then(function () {
          if (st.cur !== p) return;
          var rows = p.history.map(function (h) { return [String(h.year), h.winner, h.runner_up, h.third]; });
          grid(["Year", "Winner", "Runner-up", "Third"], ["60px", "1fr", "1fr", "1fr"], rows, [null, list, list, list], "Save History", function (lines) {
            var hist = lines.map(function (l) { return { year: l[0], winner: l[1], runner_up: l[2], third: l[3] }; });
            finish(call("edCompSave", st.dir, ck, p.comp_id, {}, hist));
          });
        });
      }
    };
  }
  compKind("clcmp", "club", "Club Competition");
  compKind("intcmp", "nation", "International Competition");

  // ======================================================================== Refs
  EDX.subs.refs = ["1. Details", "2. Attributes"];
  var OFA = [["allowing_flow", "Allowing flow"], ["discipline", "Discipline"], ["important_matches", "Important matches"], ["pressure", "Pressure"], ["refereeing", "Refereeing"], ["running_line", "Running the line"], ["time_keeping", "Time keeping"]];
  EDX.kinds.refs = {
    title: "Referee", paged: false,
    load: function (off, q) { return call("edOfficialList", st.dir, q || "").then(function (r) { return { total: r.length, rows: r.map(function (x) { return { id: x.official_id, name: x.name }; }) }; }); },
    get: function (id) { return call("edOfficialGet", st.dir, id); }
  };
  EDX.detail.refs = function (p) {
    ensureAll(["dl-nation", "dl-city"]).then(function () {
      if (st.cur !== p) return;
      if (sub(0)) {
        $("form").appendChild(el("h3", "", "Referee"));
        tf("First name", p.first_name, "first_name"); tf("Second name", p.second_name, "second_name"); tf("Date of birth", p.dob, "dob"); tf("Nation", p.nation, "nation", { list: "dl-nation" }); tf("City", p.city, "city", { list: "dl-city" });
        tf("Current ability", p.ca, "ca"); tf("Potential ability", p.pa, "pa"); tf("Reputation", p.reputation, "reputation");
        H.saveBtn("Save Referee", function () { finish(call("edOfficialSave", st.dir, p.official_id, collect())); });
      } else {
        $("form").appendChild(el("h3", "", "Attributes (0-20)"));
        OFA.forEach(function (a) { tf(a[1], p[a[0]], a[0]); });
        H.saveBtn("Save Referee", function () { finish(call("edOfficialSave", st.dir, p.official_id, collect())); });
      }
    });
  };

  // ======================================================================== Colour
  EDX.kinds.colour = {
    title: "Colour", paged: false, noSearch: true,
    load: function () { return call("edColours", st.dir).then(function (r) { var m = {}; r.forEach(function (x) { m[x.colour_id] = x; }); lk().colours = m; return { total: r.length, rows: r.map(function (x) { return { id: x.colour_id, name: x.name }; }) }; }); },
    get: function (id) { return Promise.resolve(lk().colours ? lk().colours[id] : null).then(function (c) { if (!c) throw new Error("colour not found"); return c; }); }
  };
  EDX.detail.colour = function (p) {
    $("form").appendChild(el("h3", "", "Colour"));
    tf("Name", p.name, "name"); tf("Red (0-255)", p.r, "r"); tf("Green (0-255)", p.g, "g"); tf("Blue (0-255)", p.b, "b");
    var sw = el("span", "sw"); sw.style.background = "rgb(" + p.r + "," + p.g + "," + p.b + ")"; row("Sample", sw);
    H.saveBtn("Save Colour", function () { var o = collect(), nm = o.name; delete o.name; finish(withRename({ kind: "colour", id: p.colour_id }, p.name, nm).then(function () { return call("edColourSave", st.dir, p.colour_id, o); })); });
  };

  // ======================================================================== 1st, 2nd, Cmn (name tables)
  function nameKind(tab, kind, title) {
    EDX.kinds[tab] = {
      title: title, paged: true, add: function () { nameAddForm(tab, kind, title); }, addLabel: "Name",
      find: function (p) { return call("edFindPrefix", st.dir, tab, "", p); },
      load: function (off, q, n) { return call("edNameList", st.dir, kind, q || "", off, n || H.PAGE); },
      get: function (id) { return call("edNameGet", st.dir, kind, id); }
    };
    EDX.detail[tab] = function (p) {
      ensure("dl-nation").then(function () {
        if (st.cur !== p) return;
        $("form").appendChild(el("h3", "", title));
        tf("Name", p.text, "text"); tf("Nation", p.nation, "nation", { list: "dl-nation" }); tf("Weight (0-127)", p.weight, "weight");
        $("form").appendChild(el("div", "note", "The game picks names by weight: a higher weight is drawn more often. A change shows in every person who has the name."));
        H.saveBtn("Save Name", function () { finish(call("edNameSave", st.dir, kind, p.name_id, collect())); });
      });
    };
  }
  function nameAddForm(tab, kind, title) {
    ensure("dl-nation").then(function () {
      $("form").appendChild(el("h3", "", "New " + title)); tf("Name", "", "text"); tf("Nation (empty = any)", "", "nation", { list: "dl-nation" }); tf("Weight (0-127)", "1", "weight");
      H.saveBtn("Add Name", function () { var o = collect(); call("edNameAdd", st.dir, kind, o.text, o.nation, Number(o.weight)).then(function (r) { msg("Added."); H.show(r.id); }, function (e) { msg(e.message, true); }); });
    });
  }
  nameKind("first", "first", "First Name"); nameKind("second", "second", "Second Name"); nameKind("cmn", "common", "Common Name");

  // ======================================================================== Cfg (every .cfg file of the database folder)
  EDX.kinds.cfg = {
    title: "Config File", paged: false, noSearch: true,
    load: function () { return call("cfgFiles", st.dir).then(function (r) { return { total: r.length, rows: r.map(function (x) { return { id: x, name: x }; }) }; }); },
    get: function (id) { return call("cfgRead", st.dir, id).then(function (t) { return { file: id, text: t }; }); }
  };
  EDX.detail.cfg = function (p) {
    var f = $("form"); f.className = "form wide";
    var warn = /^euro\.cfg$/i.test(p.file) ? "Every * line is a European nation (its English name) and must be followed by its clubs. A wrong line makes the game hang at its start; it is checked when you save." : /^events_/i.test(p.file) ? "Texts of the match commentary: a wrong line can stop a match." : "";
    f.appendChild(el("div", "note", p.file + (warn ? " - " + warn : " - the game reads this file when it starts a new game. A copy of the original is kept the first time (" + p.file + ".before-edit.bak).")));
    var ta = el("textarea"); ta.value = p.text; ta.spellcheck = false; f.appendChild(ta);
    var b = el("button", "act", "Save File"); b.onclick = function () { finish(call("cfgWrite", st.dir, p.file, ta.value)); }; f.appendChild(b);
  };

  // ======================================================================== Weath (weather.cfg: one block for each region)
  function weatherRegions(text) {
    var lines = text.split(/\r?\n/), out = [];
    for (var i = 0; i < lines.length; i++) {
      var m = /^\s*(\d+)\s+([^:#]+?)\s*$/.exec(lines[i]);
      if (!m || i + 1 >= lines.length || !/^\s*[A-Z]+\s*:/.test(lines[i + 1])) continue;
      var e = i + 1; while (e < lines.length && lines[e].trim() !== "" && !/^\s*#/.test(lines[e])) e++;
      out.push({ n: Number(m[1]), name: m[2], from: i, to: e });
    }
    return { lines: lines, regions: out, crlf: /\r\n/.test(text) };
  }
  EDX.kinds.weath = {
    title: "Weather Region", paged: false, noSearch: true,
    load: function () { return call("cfgRead", st.dir, "weather.cfg").then(function (t) { var w = weatherRegions(t); return { total: w.regions.length, rows: w.regions.map(function (r) { return { id: r.n, name: r.n + " " + r.name }; }) }; }, function () { return { total: 0, rows: [] }; }); },
    get: function (id) { return call("cfgRead", st.dir, "weather.cfg").then(function (t) { var w = weatherRegions(t), r = w.regions.filter(function (x) { return x.n === id; })[0]; if (!r) throw new Error("region not found"); return { n: id, text: w.lines.slice(r.from, r.to).join("\n") }; }); }
  };
  EDX.detail.weath = function (p) {
    var f = $("form"); f.className = "form wide";
    f.appendChild(el("div", "note", "Region " + p.n + ": the first line is the number and the name, then one line for each season: the day it starts, then the chances (wind, rain, warmth). Cities use the region by its number."));
    var ta = el("textarea"); ta.value = p.text; ta.spellcheck = false; f.appendChild(ta);
    var b = el("button", "act", "Save Region"); b.onclick = function () {
      finish(call("cfgRead", st.dir, "weather.cfg").then(function (t) {
        var w = weatherRegions(t), r = w.regions.filter(function (x) { return x.n === p.n; })[0]; if (!r) throw new Error("region not found");
        var nl = ta.value.replace(/\r/g, "").replace(/\s+$/, "").split("\n"), h = /^\s*(\d+)\s+/.exec(nl[0]);
        if (!h || Number(h[1]) !== p.n) throw new Error("the first line must start with the region number " + p.n);
        if (nl.length !== r.to - r.from) throw new Error("the region needs " + (r.to - r.from) + " lines (the name and one for each season)");
        var all = w.lines.slice(0, r.from).concat(nl, w.lines.slice(r.to));
        return call("cfgWrite", st.dir, "weather.cfg", all.join(w.crlf ? "\r\n" : "\n"));
      }));
    };
    f.appendChild(b);
  };

  // ======================================================================== new stadiums, cities and competitions (the "+ New" line of the list)
  function refreshLists() { ["dl-city", "dl-stad"].forEach(function (id) { var d = document.getElementById(id); if (d) d.remove(); }); var c = lk(); delete c.lookups; delete c["dl:dl-city"]; }
  function addBtn(label, fn) { H.saveBtn(label, fn); }
  EDX.kinds.stadia.add = function () {
    ensureAll(["dl-city"]).then(function () {
      $("form").appendChild(el("h3", "", "New stadium"));
      tf("Name", "", "name"); tf("City (pick from the list)", "", "city", { list: "dl-city" }); tf("Capacity", "10000", "capacity"); tf("Seating", "10000", "seating"); tf("Expansion", "0", "expansion"); sf("Roof", "0", "roof", YN); sf("Under-soil heating", "0", "heating", YN);
      addBtn("Add Stadium", function () { call("addStadium", st.dir, collect()).then(function (r) { refreshLists(); msg("Stadium added."); H.show(r.id); }, function (e) { msg(e.message, true); }); });
    });
  };
  EDX.kinds.stadia.addLabel = "Stadium";
  EDX.kinds.cities.add = function () {
    Promise.all([ensure("dl-nation"), once("weather", function () { return call("edWeatherRegions", st.dir); })]).then(function (a) {
      var wr = a[1].map(function (w) { return [String(w.id), w.id + " " + w.name]; }); wr.unshift(["-2", "-2 No weather"]);
      $("form").appendChild(el("h3", "", "New city"));
      tf("Name", "", "name"); tf("Nation", "", "nation", { list: "dl-nation" }); tf("Latitude", "", "latitude"); tf("Longitude", "", "longitude"); tf("Attraction (0-20)", "10", "attraction"); sf("Weather region", "-2", "weather", wr);
      addBtn("Add City", function () { call("addCity", st.dir, collect()).then(function (r) { refreshLists(); msg("City added."); H.show(r.id); }, function (e) { msg(e.message, true); }); });
    });
  };
  EDX.kinds.cities.addLabel = "City";
  EDX.kinds.clcmp.add = function () {
    ensure("dl-nation").then(function () {
      $("form").appendChild(el("h3", "", "New club competition"));
      tf("Name", "", "name"); tf("Short name", "", "short"); tf("Three letter name", "", "three"); tf("Nation (empty = none)", "", "nation", { list: "dl-nation" }); tf("Copy settings from (a competition)", "", "like");
      $("form").appendChild(el("div", "note", "The new competition has no clubs: give it clubs with their Division on the Clubs tab. The game plays only the league types it already knows."));
      addBtn("Add Competition", function () { call("addCompetition", st.dir, collect()).then(function (r) { msg(r.notes[0]); H.show(r.id); }, function (e) { msg(e.message, true); }); });
    });
  };
  EDX.kinds.clcmp.addLabel = "Competition";

  // ======================================================================== club pages: Stadium, Prefs, Colours, Board
  var KITS = [["home_fg", "Home text"], ["home_bg", "Home shirt"], ["home_trim", "Home trim"], ["away_fg", "Away text"], ["away_bg", "Away shirt"], ["away_trim", "Away trim"]];
  function clubId(p) { return p.club_id; }
  EDX.clubSub[1] = function (p) {
    ensure("dl-stad").then(function () { return call("edClubStadium", st.dir, clubId(p)); }).then(function (c) {
      if (st.cur !== p) return;
      var sd = p.stadium || {};
      $("form").appendChild(el("h3", "", "Stadium")); tf("Stadium (pick from the list)", c.label, "stadium", { list: "dl-stad" }); tf("Capacity", sd.capacity, null, { ro: true }); tf("Seating", sd.seating, null, { ro: true });
      $("form").appendChild(el("div", "note", "Change the stadium itself (name, city, capacity) on the Stadia tab; a new one is added there too."));
      var r = p.row || {};
      tf("Attendance", r.attendance, "attendance"); tf("Minimum attendance", r.min_attendance, "min_attendance"); tf("Maximum attendance", r.max_attendance, "max_attendance");
      H.saveBtn("Save Stadium", function () { var o = collect(); finish(call("edClubSetStadium", st.dir, clubId(p), o.stadium).then(function () { return call("edClubSave", st.dir, clubId(p), { attendance: o.attendance, min_attendance: o.min_attendance, max_attendance: o.max_attendance }); })); });
    });
  };
  EDX.clubSub[2] = function (p) {
    Promise.all([ensure("dl-clubteam"), call("edClubExtras", st.dir, clubId(p))]).then(function (a) {
      if (st.cur !== p) return; var x = a[1];
      $("form").appendChild(el("h3", "", "Favourite staff (Name (id 123) or the id number)")); [0, 1, 2].forEach(function (i) { tf("Favourite " + (i + 1), x.favourite[i], "fav" + i); });
      $("form").appendChild(el("h3", "", "Disliked staff")); [0, 1, 2].forEach(function (i) { tf("Disliked " + (i + 1), x.disliked[i], "dis" + i); });
      $("form").appendChild(el("h3", "", "Rival clubs")); [0, 1, 2].forEach(function (i) { tf("Rival " + (i + 1), x.rivals[i], "riv" + i, { list: "dl-clubteam" }); });
      H.saveBtn("Save Prefs", function () { var o = collect(); finish(call("edClubExtrasSave", st.dir, clubId(p), { favourite: [o.fav0, o.fav1, o.fav2], disliked: [o.dis0, o.dis1, o.dis2], rivals: [o.riv0, o.riv1, o.riv2] })); });
    });
  };
  EDX.clubSub[3] = function (p) {
    call("edClubExtras", st.dir, clubId(p)).then(function (x) {
      if (st.cur !== p) return;
      var opts = [["-2", "None"]].concat(x.colours.map(function (c) { return [String(c.colour_id), c.name]; }));
      $("form").appendChild(el("h3", "", "Kit colours"));
      KITS.forEach(function (k) {
        var s = sf(k[1], String(x.kit[k[0]]), k[0], opts), sw = el("span", "sw");
        function paint() { var c = x.colours.filter(function (q) { return String(q.colour_id) === s.value; })[0]; sw.style.background = c ? "rgb(" + c.r + "," + c.g + "," + c.b + ")" : "#fff"; }
        s.onchange = paint; paint(); $("form").appendChild(el("span")); $("form").appendChild(sw);
      });
      H.saveBtn("Save Colours", function () { var o = collect(), kit = {}; KITS.forEach(function (k) { kit[k[0]] = Number(o[k[0]]); }); finish(call("edClubExtrasSave", st.dir, clubId(p), { kit: kit })); });
    });
  };
  EDX.clubSub[4] = function (p) {
    $("form").appendChild(el("h3", "", "Board and managers"));
    (p.roster || []).filter(function (g) { return /Chairman|Directors|Manager|Assistant/.test(g.name); }).forEach(function (g) {
      if (!g.people.length) tf(g.name, "(nobody)", null, { ro: true });
      g.people.forEach(function (x, i) { tf(i ? "" : g.name, x.name + " (id " + x.staff_id + ")", null, { ro: true }); });
    });
    $("form").appendChild(el("div", "note", "A person takes a place on the board through the Contr page of the Staff tab (club and job)."));
  };

  // ======================================================================== Staff pages: Pers, Contr, Traits, Prefs, Pos, Player, Hist
  var TRAITS = ["adaptability", "ambition", "determination", "loyalty", "pressure", "professionalism", "sportsmanship", "temperament"];
  var POSKEYS = [["gk", "Goalkeeper"], ["sw", "Sweeper"], ["d", "Defender"], ["dm", "Defensive midfielder"], ["m", "Midfielder"], ["am", "Attacking midfielder"], ["st", "Striker"], ["wb", "Wing back"], ["right", "Right side"], ["left", "Left side"], ["centre", "Centre"], ["fr", "Free role"]];
  var POSSET = {}; POSKEYS.forEach(function (k) { POSSET[k[0]] = 1; });
  function title(n) { return n.replace(/_/g, " ").replace(/^./, function (c) { return c.toUpperCase(); }); }
  function pKind(p) { return p.isPlayer ? "players" : "nonplayers"; }
  function pSave(p, fields, kind) { return call("edSave", st.dir, { edits: [{ staff_id: p.staff_id, kind: kind || pKind(p), fields: fields }] }); }
  EDX.subs.staff = ["1. Pers", "2. Contr", "3. Traits", "4. Prefs", "5. Coach", "6. Types", "7. Pos", "8. Player", "9. Hist"];
  var ABIL = [["ca", "Current ability"], ["pa", "Potential ability"], ["home_rep", "Home reputation"], ["current_rep", "Current reputation"], ["world_rep", "World reputation"]];
  var ABIL_SET = {}; ABIL.forEach(function (k) { ABIL_SET[k[0]] = 1; });
  // Handyman / +1 / -1 under a page of attributes: +1 and -1 change every attribute shown (kept inside 0-20); Handyman puts every attribute at the average of the page
  function stepButtons(pick) {
    var f = $("form"), b = el("div", "histbtns");
    function inputs() { return [].filter.call(document.querySelectorAll("#form [data-key]"), function (i) { return pick(i.getAttribute("data-key")); }); }
    function put(i, v) { i.value = String(Math.max(0, Math.min(20, v))); }
    [["Handyman", function () { var a = inputs(), t = 0; a.forEach(function (i) { t += Number(i.value) || 0; }); var avg = a.length ? Math.round(t / a.length) : 0; a.forEach(function (i) { put(i, avg); }); }],
     ["+1", function () { inputs().forEach(function (i) { put(i, (Number(i.value) || 0) + 1); }); }],
     ["-1", function () { inputs().forEach(function (i) { put(i, (Number(i.value) || 0) - 1); }); }]].forEach(function (x) { var k = el("button", "", x[0]); k.onclick = x[1]; b.appendChild(k); });
    f.appendChild(el("span")); f.appendChild(b);
  }
  var COACH_SKIP = { formation_preferred: 1 };
  EDX.staffSub[4] = function (p) {
    if (!p.isNonPlayer) { $("form").appendChild(el("div", "note", "Coaching abilities are for staff (managers, coaches, scouts, physios). This person has no non-player record.")); return; }
    var f = $("form"), np = p.nonplayer;
    f.appendChild(el("h3", "", "Non-playing ability"));
    ABIL.forEach(function (k) { tf(k[1], np[k[0]], k[0]); });
    f.appendChild(el("h3", "", "Non-playing attributes (0-20)"));
    p.meta.nonplayer.filter(function (m) { return !ABIL_SET[m.name] && !/^pref_/.test(m.name) && !COACH_SKIP[m.name]; }).forEach(function (m) { tf(title(m.name.replace(/_np$/, "")) + " (" + m.lo + "-" + m.hi + ")", np[m.name], m.name); });
    stepButtons(function (k) { return ABIL_SET[k] ? null : k; });
    H.saveBtn("Save Coach", function () { finish(pSave(p, collect(), "nonplayers")); });
  };
  EDX.staffSub[5] = function (p) {
    if (!p.isNonPlayer) { $("form").appendChild(el("div", "note", "Types are for staff. This person has no non-player record.")); return; }
    var np = p.nonplayer;
    $("form").appendChild(el("h3", "", "Preferred formation (number, -1 none)")); tf("Preferred formation", np.formation_preferred, "formation_preferred");
    $("form").appendChild(el("h3", "", "Preferred player models (a person's id, -1 none)"));
    [["pref_gk", "Goalkeeper"], ["pref_sw", "Sweeper"], ["pref_d", "Defender"], ["pref_wb", "Wing back"], ["pref_dm", "Def Midfielder"], ["pref_m", "Midfielder"], ["pref_am", "Att Midfielder"], ["pref_st", "Attacker"]].forEach(function (k) { tf(k[1], np[k[0]], k[0]); });
    H.saveBtn("Save Types", function () { finish(pSave(p, collect(), "nonplayers")); });
  };

  EDX.staffSub[0] = function (p) {
    ensure("dl-nation").then(function () {
      if (st.cur !== p) return; var b = p.base;
      $("form").appendChild(el("h3", "", "Personal"));
      tf("First name", b.first_name, "first_name"); tf("Second name", b.second_name, "second_name"); tf("Common name", b.common_name, "common_name"); tf("Date of birth (yyyy-mm-dd)", b.dob, "dob"); tf("Year of birth", b.year_of_birth, "year_of_birth");
      tf("Classification", p.isPlayer && p.isNonPlayer ? "Player / Non-player" : p.isPlayer ? "Player" : "Non-player", null, { ro: true });
      $("form").appendChild(el("h3", "", "Nationality")); tf("Nation", b.nation1, "nation1", { list: "dl-nation" }); tf("Second nation", b.nation2, "nation2", { list: "dl-nation" });
      H.saveBtn("Save Person", function () { finish(pSave(p, collect())); });
    });
  };
  EDX.staffSub[1] = function (p) {
    ensure("dl-clubteam").then(function () {
      if (st.cur !== p) return; var b = p.base, jobs = Object.keys(p.meta.jobs).map(function (k) { return [k, p.meta.jobs[k]]; });
      $("form").appendChild(el("h3", "", "Contract"));
      tf("Club", b.club, "club", { list: "dl-clubteam" }); sf("Job", String(b.club_job), "club_job", jobs); tf("Joined", b.contract_start, "contract_start"); tf("Contract ends", b.contract_end, "contract_end");
      tf("Wage (a year)", b.wage, "wage"); tf("Value", b.value, "value");
      $("form").appendChild(el("h3", "", "International")); tf("Caps", b.caps, "caps"); tf("International goals", b.goals, "goals");
      H.saveBtn("Save Contract", function () { finish(pSave(p, collect())); });
    });
  };
  EDX.staffSub[2] = function (p) {
    $("form").appendChild(el("h3", "", "Personality (0-20)"));
    TRAITS.forEach(function (k) { tf(title(k), p.base[k], k); });
    H.saveBtn("Save Traits", function () { finish(pSave(p, collect())); });
  };
  EDX.staffSub[3] = function (p) {
    Promise.all([ensure("dl-clubteam"), call("edPrefsGet", st.dir, p.staff_id)]).then(function (a) {
      if (st.cur !== p) return; var x = a[1];
      if (!x.has) { $("form").appendChild(el("div", "note", "This person has no preferences record.")); return; }
      $("form").appendChild(el("h3", "", "Favourite clubs")); [0, 1, 2].forEach(function (i) { tf("Club " + (i + 1), x.clubs[i], "c" + i, { list: "dl-clubteam" }); });
      $("form").appendChild(el("h3", "", "Disliked clubs")); [3, 4, 5].forEach(function (i) { tf("Club " + (i - 2), x.clubs[i], "c" + i, { list: "dl-clubteam" }); });
      $("form").appendChild(el("h3", "", "Favourite people (Name (id 123) or the id number)")); [0, 1, 2].forEach(function (i) { tf("Person " + (i + 1), x.staff[i], "s" + i); });
      $("form").appendChild(el("h3", "", "Disliked people")); [3, 4, 5].forEach(function (i) { tf("Person " + (i - 2), x.staff[i], "s" + i); });
      H.saveBtn("Save Preferences", function () { var o = collect(); finish(call("edPrefsSave", st.dir, p.staff_id, { clubs: [o.c0, o.c1, o.c2, o.c3, o.c4, o.c5], staff: [o.s0, o.s1, o.s2, o.s3, o.s4, o.s5] })); });
    });
  };
  EDX.staffSub[6] = function (p) {
    if (!p.isPlayer) { $("form").appendChild(el("div", "note", "Positions are for players. This person is not a player.")); return; }
    $("form").appendChild(el("h3", "", "Playing ability"));
    ABIL.forEach(function (k) { tf(k[1], p.player[k[0]], k[0]); });
    $("form").appendChild(el("h3", "", "Positions (0-20; 15 or more = plays there) and sides"));
    POSKEYS.forEach(function (k) { tf(k[1], p.player[k[0]], k[0]); });
    tf("Squad number (0-99)", p.player.squad_number, "squad_number");
    stepButtons(function (k) { return POSSET[k] || ABIL_SET[k] || k === "squad_number" ? null : k; }, true);
    H.saveBtn("Save Positions", function () { finish(pSave(p, collect(), "players")); });
  };
  EDX.staffSub[7] = function (p) {
    var f = $("form"), any = false;
    function section(rec, meta, kind, label) {
      f.appendChild(el("h3", "", label)); any = true;
      meta.filter(function (m) { return !POSSET[m.name] && !(kind === "players" && (ABIL_SET[m.name] || m.name === "squad_number")); }).forEach(function (m) { tf(title(m.name) + " (" + m.lo + "-" + m.hi + ")", rec[m.name], kind + ":" + m.name); });
    }
    if (p.isPlayer) section(p.player, p.meta.player, "players", "Player");
    if (p.isNonPlayer) section(p.nonplayer, p.meta.nonplayer, "nonplayers", "Non-player");
    if (!any) { f.appendChild(el("div", "note", "This person has neither a player nor a non-player record.")); return; }
    stepButtons(function (k) { return /^players:/.test(k) ? k : null; });
    H.saveBtn("Save", function () {
      var o = collect(), pl = {}, np = {}; Object.keys(o).forEach(function (k) { var i = k.indexOf(":"); (k.slice(0, i) === "players" ? pl : np)[k.slice(i + 1)] = o[k]; });
      var edits = []; if (p.isPlayer) edits.push({ staff_id: p.staff_id, kind: "players", fields: pl }); if (p.isNonPlayer) edits.push({ staff_id: p.staff_id, kind: "nonplayers", fields: np });
      finish(call("edSave", st.dir, { edits: edits }));
    });
  };
  EDX.staffSub[8] = function (p) {
    if (!p.hasHistory) { $("form").appendChild(el("div", "note", "This database has no career history table.")); return; }
    ensure("dl-clubteam").then(function () {
      if (st.cur !== p) return;
      $("form").appendChild(el("div", "note", "Loan: 1 = yes, 0 = no."));
      var rows = p.history.map(function (h) { return [String(h.year), h.club, h.loan ? "1" : "0", String(h.apps), String(h.goals)]; });
      grid(["Year", "Club", "Loan", "Apps", "Goals"], ["70px", "1fr", "50px", "60px", "60px"], rows, [null, "dl-clubteam", null, null, null], "Save History", function (lines) {
        var hist = lines.map(function (l) { return { year: l[0], club: l[1], loan: l[2] === "1", apps: l[3], goals: l[4] }; });
        finish(call("edSave", st.dir, { history: [{ staff_id: p.staff_id, rows: hist }] }));
      });
    });
  };


  // ======================================================================== Nation: Stats, Coefficients, Preferences
  EDX.nationSub = function (p) {
    var f = $("form");
    function save(o) { var x = {}; Object.keys(o).forEach(function (k) { x[k] = collect()[k]; }); finish(call("edNationSave", st.dir, p.nation_id, x)); }
    if (st.sub === 1) {
      f.appendChild(el("h3", "", "Stats"));
      tf("Number of clubs", p.clubs, null, { ro: true }); tf("Number of staff", p.staff, null, { ro: true });
      tf("Group membership (0-2)", p.eu, "eu"); tf("Game importance (0-4)", p.importance, "importance"); tf("State of development (0-3)", p.development, "development"); tf("League standard (0-20)", p.standard, "standard"); tf("Reputation", p.reputation, "reputation");
      H.saveBtn("Save Stats", function () { save({ eu: 1, importance: 1, development: 1, standard: 1, reputation: 1 }); });
    } else if (st.sub === 2) {
      f.appendChild(el("h3", "", "FIFA")); tf("FIFA points", p.fifa_points, "fifa_points");
      f.appendChild(el("h3", "", "UEFA coefficients (6 seasons)")); for (var k = 1; k <= 6; k++) tf("Coefficient " + k, p["uefa_" + k], "uefa_" + k);
      H.saveBtn("Save Coefficients", function () { var o = { fifa_points: 1 }; for (var i = 1; i <= 6; i++) o["uefa_" + i] = 1; save(o); });
    } else {
      ensure("dl-nation").then(function () {
        if (st.cur !== p) return;
        f.appendChild(el("h3", "", "Rival nations")); [1, 2, 3].forEach(function (i) { tf(i + (i === 1 ? "st" : i === 2 ? "nd" : "rd"), p["rival_" + i], "rival_" + i, { list: "dl-nation" }); });
        H.saveBtn("Save Preferences", function () { save({ rival_1: 1, rival_2: 1, rival_3: 1 }); });
      });
    }
  };

  // ======================================================================== continents: nations; club competitions: clubs (have / need)
  EDX.subs.cont = ["1. Details", "2. Nations"];
  var contDetail = EDX.detail.cont;
  EDX.detail.cont = function (p) {
    if (sub(1)) { $("form").appendChild(el("h3", "", p.nations.length + " nations in " + p.name + (p.federation ? " (" + p.federation + ")" : ""))); p.nations.forEach(function (n, i) { tf(i + 1, n, null, { ro: true }); }); return; }
    contDetail(p);
  };
  var clDetail = EDX.detail.clcmp;
  EDX.subs.clcmp = ["1. Details", "2. History", "3. Clubs"];
  EDX.detail.clcmp = function (p) {
    if (!sub(2)) return clDetail(p);
    var f = $("form");
    var ok = !p.need || p.have >= p.need;
    f.appendChild(el("h3", "", "Clubs: " + p.have + " in this competition" + (p.need ? ", the game needs at least " + p.need : ", no fixed number needed") + (p.need ? (ok ? " (enough)" : " (" + (p.need - p.have) + " more needed)") : "")));
    if (p.reserve) f.appendChild(el("div", "note", p.reserve + " clubs use it as their reserve division."));
    if (p.have > p.teams.length) f.appendChild(el("div", "note", "The first " + p.teams.length + " are shown."));
    p.teams.forEach(function (n, i) { tf(i + 1, n, null, { ro: true }); });
    if (!p.teams.length) f.appendChild(el("div", "note", "No club has this division. Give clubs this Division on the Clubs tab."));
  };
})();
