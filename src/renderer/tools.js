// What the menus do: databases, many people at once, import and export, the game exe, the checks.
(function () {
  "use strict";
  const UI = window.UI, APP = window.APP, { T, h, $, call, callAs, num, say, dialog, ask } = UI, st = APP.st, A = APP.acts, store = APP.store, { msg, fail, needDb } = APP;
  const XF = [{ name: "Excel / CSV", extensions: ["xlsx", "csv", "txt"] }], EXE = [{ name: "Game Exe", extensions: ["exe"] }], notes = l => (l ?? []).map(say).join("\n");
  const int = (v, lo, hi, what) => { const n = Number(v); if (String(v).trim() === "" || !Number.isInteger(n) || n < lo || n > hi) throw new Error(T("{0}: write a whole number from {1} to {2}.", T(what), lo, hi)); return n; };
  /** before a window that writes: unsaved changes are saved or dropped first */
  const ready = async () => needDb() && (await APP.leave());
  /** runs an action and shows its error. While it still reads the database, a second click on the same button does nothing: two clicks opened two windows on top of each other */
  const guard = fn => { let on = false; return async (...a) => { if (on) return false; on = true; try { return await fn(...a); } catch (e) { fail(e); return false; } finally { on = false; } }; };
  const act = (o, need = true) => { for (const [k, f] of Object.entries(o)) A[k] = guard(async (...a) => (need && !(await ready()) ? false : f(...a))); };

  // ---------------------------------------------------------------- databases
  act({
    open: async () => { const d = await window.cm.pickFolder(T("Open A Database (Data Folder)"), st.dir || undefined); if (d) await APP.openDb(d); },
    new: async () => {
      if (!(await APP.leave())) return;
      dialog({ title: "New Database", text: T("A database without people, made from one that you have. That one does not change."), more: T("Its nations, clubs and competitions stay, its people and career histories do not (one person stays: the game cannot read a database without people).\nAfterwards give clubs people with Tools > Fill Clubs With People."), ok: "Create",
        fields: [{ key: "src", label: "Start From (Data Folder)", type: "path", folder: true, value: st.dir }, { key: "out", label: "New Folder (Empty)", type: "path", folder: true }],
        run: async v => { if (!v.src || !v.out) throw new Error(T("Choose both folders.")); await callAs("", "newDatabase", v.src, v.out); await APP.openDb(v.out); return T("The new database is ready and open. Next: give clubs people with Tools > Fill Clubs With People."); } });
    },
  }, false);
  act({
    saveAs: () => dialog({ title: "Save Database As", text: T("Copies the whole database to another folder and goes on there. The folder that is open now stays as it is."), ok: "Save", fields: [{ key: "out", label: "New Folder (Empty)", type: "path", folder: true }], run: async v => { if (!v.out) throw new Error(T("Choose a folder.")); const r = await callAs("", "saveDatabaseAs", st.dir, v.out); await APP.openDb(v.out); return [T("{0} files were copied.", r.files), notes(r.notes)].filter(Boolean).join("\n"); } }),
    reload: () => APP.reload(st.id), openFolder: () => window.cm.open(st.dir),
    undo: async () => { if (!st.state?.undo) return msg(T("There is nothing to undo."), true); const r = await callAs("", "undo", st.dir); await after(); msg(T("Undone: {0}", what(r.what))); if (/^Start Year/.test(r.what) && !window.NX.isDraft(st.dir) && (await call("nxState", st.dir)).year !== (await call("nxYearInfo", st.dir)).year) void ask("Start Year", T("The dates of the database are back, but the game exe still has the other year. Make the game exe again, or restore its backup with CM Start Year."), ["Close"]); },
    redo: async () => { if (!st.state?.redo) return msg(T("There is nothing to redo."), true); const r = await callAs("", "redo", st.dir); await after(); msg(T("Done again: {0}", what(r.what))); },
    restore: () => restore(),
  });
  A.save = () => APP.save();
  act({
    copyGame: () => {
      const s = st.state ?? {}; if (s.game !== "ready") return dialog({ title: "Copy The Game", text: T(s.game === "bosman" ? "CM 01/02 Bosman Edition has more folders than the game itself: copy its whole folder with Windows, and open the Data folder of the copy here." : "This database is not inside a game folder. Open the Data folder of an installed game first.") });
      dialog({ title: "Copy The Game", text: T("Copies the whole game to a new folder and opens the database of the copy. Your game stays as it is, and you change and play the copy."), more: T("Saved games are not copied: they belong to the database and the exe they were made with.\nThe file game.cfg is not copied either, because it holds the folder of the first game. The copy makes its own at its first start.\nChoose a folder outside Program Files, for example on the Desktop: Windows does not let programs write there."), ok: "Copy", fields: [{ key: "out", label: "New Folder (Empty)", type: "path", folder: true }],
        run: async v => { if (!v.out) throw new Error(T("Choose a folder.")); const r = await callAs("", "copyGame", st.dir, v.out); await APP.openDb(r.dir); return [T("The copy is ready and open ({0} files). What you change from now on is only in the copy.", num(r.files)), r.saves ? T("{0} saved games stayed in the first folder.", num(r.saves)) : ""].filter(Boolean).join("\n"); } });
    },
    /** what comes after the exe: how the changed database is played */
    play: () => {
      const s = st.state ?? {}, exe = s.exe || "cm0102.exe"; if (s.pending) return A.newExe();
      const li = [s.game === "name" ? T("Give the database folder the name Data: the game reads only that one.") : "", T("Close the game if it is open."), T("Open the game folder and start {0}.", exe) + (s.exe ? " " + T("Not cm0102.exe: that one does not know your changes.") : ""), T("Choose a new game. A saved game keeps the database it was made with, so your changes do not show in it."), T("Another start year or patches: use CM Start Year and CM Patch Manager on this exe.")].filter(Boolean);
      dialog({ title: "How To Play", flow: s.exe ? [lastFlow, lastFlow === "look" ? 3 : 2] : null, body: h("ol", { class: "todo" }, ...li.map(t => h("li", { text: t }))), buttons: [{ label: "Show Game Folder", run: async () => { await window.cm.show(st.dir.replace(/[\\/][^\\/]+[\\/]?$/, (st.dir.includes("\\") ? "\\" : "/") + exe)); } }] });
    },
    addNew: () => {
      let d; const pick = (tab, kd) => { d.close(); setTimeout(async () => { if (kd) st.staffKind = kd; if (await APP.goTab(tab)) A.newItem(); }); };
      d = dialog({ title: "Add Something New", close: "Cancel", body: h("div", { class: "tasks" }, ...[["Player", "With a club, a position and an ability.", "staff", "players"], ["Manager, Coach, Scout Or Physio", "With a club and a job.", "staff", "nonplayers"], ["Club", "It has no people at first: fill it afterwards.", "clubs"], ["Nation", "It has no clubs at first: add them afterwards.", "nation"], ["Stadium", "For a club that you have, or a new one.", "stadia"], ["City", "For stadiums and clubs.", "cities"]].map(([n, l, tab, kd]) => h("button", { class: "task", onclick: () => pick(tab, kd) }, h("b", { text: T(n) }), h("span", { class: "nocap", text: T(l) })))) });
    },
  });
  /** the text of a change ("Edit Club: Arsenal") in the chosen language */
  const what = APP.what = t => { const m = /^([^:]+)(: .*)?$/s.exec(String(t ?? "")); return m ? T(m[1]) + (m[2] ?? "") : t; };
  async function after() { await APP.state(); APP.head(); await APP.reload(st.id); }
  async function restore() {
    const size = b => (b > 1e9 ? (b / 1e9).toFixed(1) + " GB" : Math.max(1, Math.round(b / 1e6)) + " MB"), r = await call("backupList", st.dir);
    if (!r.list.length) return dialog({ title: "Restore Backup", text: T("There is no backup yet. One is made before every change.") });
    let pick = null; const rows = new Set(), when = w => String(w).replace("T", " ").slice(0, 19);
    const table = UI.table([{ label: "Before This Change", get: x => what(x.what) || T("(Another Tool)") }, { label: "Date", get: x => when(x.when) }, { label: "Size", get: x => size(x.bytes), right: true }], r.list, { click: x => { pick = x; [...table.querySelectorAll("tbody tr")].forEach(tr => tr.classList.remove("sel")); const i = [...table.querySelectorAll("tbody tr")].findIndex(tr => tr.children[1].textContent === when(x.when) && tr.children[0].textContent === (what(x.what) || T("(Another Tool)"))); table.querySelectorAll("tbody tr")[i]?.classList.add("sel"); d.say(T("Chosen: before \"{0}\", {1}", what(x.what), when(x.when))); } }); void rows;
    const d = dialog({ title: "Restore Backup", big: true, text: T("Puts the whole database back as it was before the change that you choose. All later changes go too. A backup of the present state is made first, so Undo brings them back."), body: table, ok: "Restore", danger: true,
      run: async () => { if (!pick) throw new Error(T("Choose a backup from the list.")); await callAs("", "restoreTo", st.dir, pick.name); await after(); msg(T("The backup was restored.")); return true; },
      buttons: [{ label: T("Delete Old Backups… ({0})", size(r.bytes)), run: async () => { if ((await ask("Delete Old Backups", T("Keeps the newest 10 backups and deletes the others. Changes older than those cannot be undone any more."), ["Delete", "Cancel"], 0)) !== 0) return; const x = await callAs("", "deleteOldBackups", st.dir, 10); await APP.state(); return T("{0} backups were deleted ({1}). Open this window again to see the list.", x.deleted, size(x.freedBytes)); } }] });
  }
  A.interrupted = async i => { const a = await ask("The Last Change Did Not Finish", T("The program stopped while it was writing to this database ({0}). Restore the state before that change: until then nothing can be saved.", String(i.started).replace("T", " ").slice(0, 19)), ["Restore", "Later"]); if (a === 0) { await callAs("", "restoreInterrupted", st.dir); await APP.state(); msg(T("The backup was restored.")); } };
  /** names that wait for the exe, before the database is left. True: go on */
  A.exeReminder = async () => {
    if (!st.dir || window.NX.isDraft(st.dir)) return true; const s = await APP.state(); if (!s?.pending) return true;
    const a = await ask("The Game Exe Is Not Up To Date", T("Your changes need a new game exe. Until it is made, the game does not start with this database or plays without them."), ["Make Game Exe…", "Later", "Cancel"]);
    if (a === 0) { A.newExe(); return false; } return a === 1;
  };
  window.cm.onClosing(async writing => {
    if (writing) { window.cm.closeAnswer(false); return msg(T("A change is being written. The window can close when it is done."), true); }
    try { if (!(await APP.poolLeave()) || !(await APP.leave()) || !(await A.exeReminder())) return window.cm.closeAnswer(false); window.cm.closeAnswer(true); } catch { window.cm.closeAnswer(true); }
  });

  // ---------------------------------------------------------------- finding
  A.find = () => { $("q").focus(); $("q").select(); }; A.back = APP.back; A.forward = APP.forward;
  A.filter = () => { if (!needDb() || !APP.kind().filters) return; store.set("filterOpen", $("filters").classList.contains("hide")); APP.head(); }; A.resetFilter = guard(async () => needDb() && APP.clearFilter());
  A.conditions = guard(async () => {
    if (!needDb()) return; if (!APP.kind().conditions) return msg(T("Conditions work on the Staff and Clubs tabs."), true);
    const cols = (await call("edColumns", st.tab === "clubs" ? "clubs" : st.staffKind)).filter(c => !/_id$|club_job$/.test(c) || c === "staff_id"), have = APP.filter().conds ?? [], box = h("div", { class: "dlgform cond" }), lines = [];
    const add = c => { const f = h("select", {}, h("option", { value: "", text: T("(Field)") }), ...cols.map(x => h("option", { value: x, text: T(APP.fieldName(x)) }))), o = h("select", {}, ...[["=", "Is"], ["!=", "Is Not"], [">=", "At Least"], ["<=", "At Most"]].map(([v, l]) => h("option", { value: v, text: T(l) }))), v = h("input", { value: c?.value ?? "" }); f.value = c?.field ?? ""; o.value = c?.op ?? "="; lines.push([f, o, v]); box.append(f, h("div", { class: "two" }, o, v)); };
    have.forEach(add); while (lines.length < Math.max(3, have.length + 1)) add();
    dialog({ title: "More Conditions", text: T("The list shows the records for which every line is true."), body: h("div", {}, box, h("div", { class: "btns" }, h("button", { text: "+ " + T("New Line"), onclick: () => add() }))), ok: "Show",
      run: async () => { const conds = lines.filter(l => l[0].value).map(([f, o, v]) => ({ field: f.value, op: o.value, value: v.value.trim() })); APP.filter().conds = conds; APP.head(); await APP.refilter(); return true; } });
  });

  // ---------------------------------------------------------------- people: delete, change many, copy attributes, new
  A.deletePeople = guard(async ids => {
    if (!ids.length || !(await ready())) return; let who = T("{0} people", num(ids.length)); if (ids.length === 1) who = (await call("personNames", st.dir, ids))[0].replace(/ \(id \d+\)$/, "");
    if ((await ask(ids.length === 1 ? "Delete Person" : "Delete Many People", T("Delete {0}? Their contracts, career history and places in clubs and awards go too. Undo brings them back.", who), [ids.length === 1 ? "Delete" : T("Delete {0} People", num(ids.length)), "Cancel"], 0)) !== 0) return;
    msg(T("Working…")); const r = await APP.write(who, "bulkDelete", ids); st.sel.clear(); if (st.tab === "staff") { const i = st.index; await APP.reload(-1); if (st.total && i > 0) await APP.move(Math.min(i, st.total - 1) - st.index); } else await APP.refresh(); APP.forget(); msg(r.notes.map(say).join(" "));
  });
  A.deleteItem = guard(async () => {
    if (!needDb()) return; if (st.tab === "staff") return A.deletePeople(APP.chosen()); if (st.id === null || !(await APP.leave())) return;
    if (!APP.kind().del) return dialog({ title: "Delete", text: T("The game finds {0} records by their number or name, so they cannot be deleted. Rename the record instead.", T(APP.kind().title)) });
    const name = APP.kind().nameOf(st.rec); if ((await ask("Delete", T("Delete \"{0}\"? If something still uses it, it is not deleted and you see what. Undo brings it back.", name), ["Delete", "Cancel"], 0)) !== 0) return;
    const i = st.index, r = await APP.write(name, "deleteItem", st.tab, st.id); APP.forget(); await APP.reload(-1); if (i > 0) await APP.move(Math.min(i, st.total - 1) - st.index); msg(r.notes.map(say).join(" "));
  });
  const FIELDS = kd => [["club", "Club"], ["nation1", "Nation"], ["contract_end", "Contract Ends"], ["age", "Age"], ["ca", "Current Ability"], ["pa", "Potential Ability"], ["value", "Value (£)"], ["wage", "Wage A Year (£)"], ["home_rep"], ["current_rep"], ["world_rep"], ["caps", "International Caps"], ...["adaptability", "ambition", "determination", "loyalty", "pressure", "professionalism", "sportsmanship", "temperament"].map(x => [x]), ...(kd === "players" ? META.player : META.nonplayer).filter(x => !/^(ca|pa|squad_number|formation_preferred|pref_.*|.*_rep)$/.test(x)).map(x => [x])];
  let META = null;
  A.bulk = guard(async (ids, kd) => {
    if (!(await ready())) return; if (!ids && st.tab !== "staff") return msg(T("Select people on the Staff tab first."), true);
    ids ??= APP.chosen(); kd ??= st.staffKind; if (!ids.length) return msg(T("Select people on the Staff tab first."), true);
    if (!META) { const l = await call("edLookups", st.dir); META = { player: l.meta.player.map(x => x.name), nonplayer: l.meta.nonplayer.map(x => x.name) }; }
    const box = h("div", { class: "bulk" }), lines = [], list = FIELDS(kd);
    const add = () => {
      const f = h("select", {}, h("option", { value: "", text: T("(Field)") }), ...list.map(([v, l]) => h("option", { value: v, text: T(l ?? APP.fieldName(v)) }))), m = h("select", {}), slot = h("div"), line = { f, m, v: null };
      const draw = () => { const t = /^(club|nation1)$/.test(f.value), txt = t || f.value === "contract_end"; m.replaceChildren(...(txt ? [["set", "Becomes"]] : [["set", "Becomes"], ["add", "Raise By"], ["sub", "Lower By"], ["pct", "Change By %"]]).map(([v, l]) => h("option", { value: v, text: T(l) }))); const el = t ? UI.pick(f.value === "club" ? "club" : "nation", "") : h("input", { placeholder: f.value === "contract_end" ? "2004-06-30" : "" }); line.v = t ? el.input : el; slot.replaceChildren(el); };
      f.onchange = draw; draw(); lines.push(line); box.append(f, m, slot);
    };
    add(); add(); add();
    dialog({ title: "Change Many People", big: false, text: T("{0} people are selected. Numbers stay inside the range of the game.", num(ids.length)), body: h("div", {}, box, h("div", { class: "btns" }, h("button", { text: "+ " + T("New Line"), onclick: add }))), ok: "Change",
      run: async () => { const ch = lines.filter(l => l.f.value).map(l => ({ field: l.f.value, mode: l.m.value, value: UI.valueOf(l.v) })); if (!ch.length) throw new Error(T("Choose what to change.")); const r = await APP.write(T("{0} people", num(ids.length)), "bulkChange", kd, ids, ch), sel = new Set(st.sel); await APP.refresh(); st.sel = sel; msg(r.notes.map(say).join(" ")); return true; } });
  });
  A.copyAttr = guard(async () => { if (!needDb() || st.tab !== "staff" || !st.rec) return msg(T("Open a person on the Staff tab first."), true); st.copied = { id: st.rec.staff_id, name: st.rec.name, kind: st.staffKind, dir: st.dir }; msg(T("The attributes of {0} are copied. Select other people and use Paste Attributes.", st.rec.name)); });
  A.pasteAttr = guard(async () => {
    if (!(await ready())) return; if (st.tab !== "staff" || !st.rec) return msg(T("Open a person on the Staff tab first."), true); const c = st.copied; if (!c || c.dir !== st.dir) return msg(T("Copy the attributes of a person first."), true); if (c.kind !== st.staffKind) return msg(T("Attributes go from player to player or from staff to staff."), true);
    const ids = APP.chosen().filter(i => i !== c.id); if (!ids.length) return msg(T("Select somebody else."), true);
    dialog({ title: "Paste Attributes", text: ids.length === 1 ? T("From {0} to {1}.", c.name, st.rec.staff_id === ids[0] ? st.rec.name : T("{0} people", 1)) : T("From {0} to {1}.", c.name, T("{0} people", num(ids.length))), ok: "Paste", fields: [{ key: "attributes", label: "Attributes", type: "check", value: true }, { key: "ability", label: "Ability And Reputation", type: "check", value: true }, ...(c.kind === "players" ? [{ key: "positions", label: "Positions And Sides", type: "check", value: true }] : []), { key: "traits", label: "Personality", type: "check", value: false }],
      run: async v => { const g = Object.keys(v).filter(k => v[k] === "1"); if (!g.length) throw new Error(T("Choose what to change.")); const r = await APP.write(c.name, "copyAttributes", c.kind, c.id, ids, g); if (!r.ok) throw new Error(r.errors.join("\n")); await APP.refresh(); msg(r.notes.map(say).join(" ")); return true; } });
  });
  A.newPerson = guard(async (club, kd) => {
    if (!(await ready())) return; kd ??= st.staffKind; const pl = kd === "players";
    dialog({ title: pl ? "New Player" : "New Person", text: T("The rest is filled in on the pages of the person."), ok: "Add", fields: [{ key: "first_name", label: "First Name" }, { key: "second_name", label: "Second Name" }, { key: "common_name", label: "Common Name" }, { key: "dob", label: "Date Of Birth", placeholder: "1980-12-31" }, { key: "nation1", label: "Nation", type: "pick", kind: "nation" }, { key: "club", label: "Club", type: "pick", kind: "club", value: club ?? "" },
      ...(pl ? [{ key: "position", label: "Position", type: "select", options: APP.POS.map(([a, b]) => [a, T(b)]) }] : [{ key: "club_job", label: "Job", type: "select", value: "8", options: APP.JOBS.filter(j => +j[0] > 0 && +j[0] < 11).map(([a, b]) => [a, T(b)]) }]), { key: "ca", label: "Current Ability", value: "80" }, { key: "pa", label: "Potential Ability", value: "100" }],
      run: async v => { if (!v.nation1) throw new Error(T("Choose a nation.")); int(v.ca, 1, 200, "Current Ability"); const f = Object.fromEntries(Object.entries(v).filter(([k, x]) => k !== "position" && String(x).trim())); if (pl) { f.club_job = "11"; f[v.position] = "20"; if (v.position !== "gk") f.centre = "20"; } const r = await APP.write([v.first_name, v.second_name].filter(Boolean).join(" ") || v.common_name, "edSave", { creates: [{ kind: kd, fields: f }] }); setTimeout(() => APP.go("staff", r.newIds[0], 0).catch(fail), 50); msg(T("Added.")); return true; } });
  });

  // ---------------------------------------------------------------- new records
  const added = (id, r) => { setTimeout(() => APP.go(st.tab, id, 0).catch(fail), 50); msg([T("Added."), ...(r.notes ?? []).map(say)].join(" ")); return true; };
  A.newItem = guard(async () => {
    if (!(await ready())) return; const k = APP.kind(); if (!k.add) return msg(T("The game knows these records by number: new ones cannot be added on this tab."), true); if (st.tab === "staff") return A.newPerson();
    const t = k.addLabel.replace("…", ""), name = { key: "name", label: "Name" }, short = { key: "short", label: "Short Name" }, three = { key: "three", label: "Three Letter Name" }, nation = { key: "nation", label: "Nation", type: "pick", kind: "nation", value: APP.filter().nation ?? "" };
    const D = {
      clubs: { fields: [name, short, nation, { key: "division", label: "Division", type: "pick", kind: "comp", value: APP.filter().division ?? "" }, { key: "reputation", label: "Reputation (0-20)", value: "4" }, { key: "cash", label: "Cash (£)", value: "500000" }], run: v => APP.write(v.name, "addClubs", [{ name: v.name, short: v.short || undefined, nation: v.nation, division: v.division || undefined, reputation: int(v.reputation, 0, 20, "Reputation"), cash: int(v.cash, -2e9, 2e9, "Cash (£)") }]) },
      nation: { fields: [name, short, three, { key: "nationality", label: "Nationality" }, { key: "continent", label: "Continent", type: "pick", kind: "continent" }, { key: "like", label: "Copy Settings From", type: "pick", kind: "nation", placeholder: T("(A Small Nation Of The Continent)") }], run: v => APP.write(v.name, "addNations", [{ name: v.name, short: v.short || undefined, three: v.three, nationality: v.nationality || undefined, continent: v.continent || undefined, like: v.like || undefined }]) },
      stadia: { fields: [name, { key: "city", label: "City", type: "pick", kind: "city" }, { key: "capacity", label: "Capacity", value: "10000" }, { key: "seating", label: "Seats", value: "10000" }, { key: "expansion", label: "Can Grow To", value: "0" }], run: v => APP.write(v.name, "addStadium", { ...v, roof: "0", heating: "0" }) },
      clcmp: { text: T("The game plays only the leagues and cups that it knows. A new competition is a place for clubs and history; to play in a league of your own, rename one that the game plays."), fields: [name, short, three, nation, { key: "like", label: "Copy Settings From", type: "pick", kind: "comp" }], run: v => APP.write(v.name, "addCompetition", v) },
    }[st.tab] ?? (k.nameTable ? { fields: [name, { ...nation, label: "Nation" }, { key: "weight", label: "Weight (0-127)", value: "1" }], run: v => APP.write(v.name, "edNameAdd", k.nameTable, v.name, v.nation, int(v.weight, 0, 127, "Weight (0-127)")) } : null);
    if (st.tab === "cities") { const w = await APP.weather(); return dialog({ title: t, ok: "Add", fields: [{ ...name }, nation, { key: "latitude", label: "Latitude", value: "0" }, { key: "longitude", label: "Longitude", value: "0" }, { key: "attraction", label: "Attraction (0-20)", value: "10" }, { key: "weather", label: "Weather Region", type: "select", options: w }], run: async v => { const r = await APP.write(v.name, "addCity", v); return added(r.id, r); } }); }
    dialog({ title: t, text: D.text, ok: "Add", fields: D.fields, run: async v => { if (!v.name.trim()) throw new Error(T("The name cannot be empty.")); const r = await D.run(v); return added(r.id ?? r.ids[0], r); } });
  });
  A.swapDivision = guard(async p => { if (!(await ready())) return; dialog({ title: "Swap Division", text: T("{0} and the club that you choose change places. Now: {1}.", p.row.long_name, p.row.division || T("(None)")), ok: "Swap", fields: [{ key: "club", label: "Other Club", type: "pick", kind: "club" }], run: async v => { if (!v.club) throw new Error(T("Choose a club.")); await APP.write(p.row.long_name + " ↔ " + v.club, "edClubSwapDivision", p.club_id, v.club); await APP.refresh(); msg(T("Saved.")); return true; } }); });
  A.board = guard(async p => { if (!(await ready())) return; dialog({ title: "Add To The Board", text: T("The person leaves the club they are at. A job that is taken must be freed first."), ok: "Add", fields: [{ key: "who", label: "Person", type: "pick", kind: "staffperson" }, { key: "job", label: "Job", type: "select", options: APP.JOBS.slice(1, 8).map(([a, b]) => [a, T(b)]) }], run: async v => { if (!v.who) throw new Error(T("Choose a person.")); const r = await APP.write(p.row.long_name, "edBoardSet", p.club_id, v.who, Number(v.job)); await APP.refresh(); msg(r.notes.map(say).join(" ")); return true; } }); });
  A.renameNation = guard(async () => { if (!(await ready())) return; dialog({ title: "Rename Nation", text: T("Changes the nation, its national teams and euro.cfg. All names are kept, and the game exe is made once at the end (Tools > Make Game Exe)."), ok: "Rename", fields: [{ key: "from", label: "Nation", type: "pick", kind: "nation", value: st.tab === "nation" && st.rec ? st.rec.name : "" }, { key: "to", label: "New Name" }], run: async v => { if (!v.from || !v.to.trim()) throw new Error(T("Fill in both names.")); const r = await APP.write(v.from + " → " + v.to.trim(), "renameKey", { kind: "nation", id: -1, from: v.from, to: v.to.trim() }); await APP.refresh(); return [T("Renamed."), notes(r.notes)].filter(Boolean).join("\n"); } }); });

  // ---------------------------------------------------------------- filling clubs
  const ages = [{ key: "age", label: "Age", type: "range", value: ["17", "34"] }], staffF = [{ key: "manager", label: "Manager", type: "check", value: true }, { key: "assistant", label: "Assistant Manager", type: "check", value: true }, { key: "coaches", label: "Coaches (0-5)", value: "3" }, { key: "physios", label: "Physios (0-3)", value: "2" }, { key: "scouts", label: "Scouts (0-7)", value: "2" }];
  const staffV = v => ({ manager: v.manager === "1", assistant: v.assistant === "1", coaches: int(v.coaches, 0, 5, "Coaches (0-5)"), physios: int(v.physios, 0, 3, "Physios (0-3)"), scouts: int(v.scouts, 0, 7, "Scouts (0-7)") }), ageV = v => ({ minAge: int(v.ageFrom, 14, 50, "Age"), maxAge: int(v.ageTo, 14, 50, "Age") });
  A.fill = guard(async (o = {}) => {
    if (!(await ready())) return; const f = st.tab === "clubs" ? APP.filter() : {}, div = o.division ?? (o.nation ? "" : f.division ?? ""), nat = o.nation ?? (div ? "" : f.nation ?? "");
    dialog({ title: "Fill Clubs With People", text: T("Every club gets players and staff until it has the numbers below. Clubs that have enough stay as they are. Names come from the club's nation."), ok: "Fill", fields: [{ key: "scope", label: "Which Clubs", type: "select", value: nat ? "nation" : "division", options: [["division", T("Of A Division")], ["nation", T("Of A Nation")]] }, { key: "division", label: "Division", type: "pick", kind: "comp", value: div, show: v => v.scope === "division" }, { key: "nation", label: "Nation", type: "pick", kind: "nation", value: nat, show: v => v.scope === "nation" }, { key: "allClubs", label: "Also Clubs Without A Division", type: "check", show: v => v.scope === "nation" },
      { key: "players", label: "Players In Each Club (0-40)", value: "24" }, { key: "how", label: "Ability", type: "select", options: [["rep", T("By The Club's Reputation")], ["range", T("The Same For Every Club")]] }, { key: "ca", label: "Ability From - To", type: "range", value: ["60", "130"], show: v => v.how === "range" }, ...ages, ...staffF],
      run: async v => { const place = v.scope === "nation" ? v.nation : v.division; if (!place) throw new Error(T(v.scope === "nation" ? "Choose a nation." : "Choose a division.")); const r = await APP.write(place, "fillClubs", { [v.scope]: place, allClubs: v.allClubs === "1", players: int(v.players, 0, 40, "Players In Each Club (0-40)"), byReputation: v.how === "rep", minCa: int(v.caFrom, 1, 200, "Ability"), maxCa: int(v.caTo, 1, 200, "Ability"), ...ageV(v), ...staffV(v) }); await APP.refresh(); o.done?.(); return notes(r.notes); } });
  });
  const clubNow = c => (typeof c === "string" ? c : st.tab === "clubs" && st.rec ? st.rec.row.long_name : st.tab === "staff" && st.rec ? st.rec.base.club : "");
  A.genPlayers = guard(async c => { if (!(await ready())) return; dialog({ title: "Generate Players", text: T("A balanced squad: goalkeepers, defenders, midfielders and strikers. A club can have up to 40 players this way."), ok: "Generate", fields: [{ key: "club", label: "Club", type: "pick", kind: "club", value: clubNow(c) }, { key: "count", label: "How Many", value: "24" }, { key: "nation", label: "Their Nation", type: "pick", kind: "nation", placeholder: T("(The Club's Nation)") }, { key: "namesFrom", label: "Names From", type: "pick", kind: "nation", placeholder: T("(Their Nation)") }, ...ages, { key: "ca", label: "Ability From - To", type: "range", value: ["60", "130"] }],
    run: async v => { if (!v.club) throw new Error(T("Choose a club.")); const r = await APP.write(v.club, "generatePlayers", { club: v.club, count: int(v.count, 1, 40, "How Many"), nation: v.nation || undefined, namesFrom: v.namesFrom || undefined, ...ageV(v), minCa: int(v.caFrom, 1, 200, "Ability"), maxCa: int(v.caTo, 1, 200, "Ability") }); await APP.refresh(); return notes(r.notes); } }); });
  A.genStaff = guard(async c => { if (!(await ready())) return; dialog({ title: "Generate Staff", ok: "Generate", fields: [{ key: "club", label: "Club", type: "pick", kind: "club", value: clubNow(c) }, { key: "namesFrom", label: "Names From", type: "pick", kind: "nation", placeholder: T("(The Club's Nation)") }, ...staffF], run: async v => { if (!v.club) throw new Error(T("Choose a club.")); const r = await APP.write(v.club, "generateStaff", { club: v.club, namesFrom: v.namesFrom || undefined, ...staffV(v) }); await APP.refresh(); return notes(r.notes); } }); });
  A.leagues = guard(async () => {
    if (!(await ready())) return; const all = await call("leagueTable", st.dir), box = h("div"), only = h("input", { type: "checkbox" }), q = h("input", { placeholder: T("Search By Name Or Nation") }); let d;
    const draw = () => { const n = APP.norm(q.value), l = all.filter(r => (!n || APP.norm(r.name + " " + r.nation).includes(n)) && (!only.checked || r.clubs < r.need || r.empty || r.short)); box.replaceChildren(UI.table([{ label: "Division", get: r => r.name }, { label: "Nation", get: r => r.nation }, { label: "Clubs", get: r => r.clubs, right: true, bad: r => r.clubs < r.need }, { label: "Needs", get: r => r.need || "", right: true }, { label: "Players", get: r => r.players, right: true }, { label: "Clubs Without Players", get: r => r.empty || "", right: true, bad: r => r.empty > 0 }, { label: "Clubs With 1-10 Players", get: r => r.short || "", right: true, bad: r => r.short > 0 }, { label: "Without Manager", get: r => r.noManager || "", right: true }], l, { click: r => { d.close(); st.filters.clubs = { division: r.name }; st.open.clubs = undefined; if (st.home) APP.home(false); st.tab === "clubs" ? (APP.head(), APP.reload().catch(fail)) : APP.goTab("clubs"); }, marks }), h("p", { class: "note", text: T("{0} Divisions", l.length) })); };
    const marks = new Set(); only.onchange = draw; q.oninput = draw; draw();
    d = dialog({ title: "Leagues", big: true, text: T("Click a division to see its clubs. Tick one to fill its clubs with people."), body: h("div", {}, h("div", { class: "leaguebar" }, q, h("label", {}, only, T("Only Those That Need Something"))), box), buttons: [{ label: "Fill Clubs With People…", run: async () => { const r = [...marks]; if (r.length !== 1) throw new Error(T("Tick one division.")); setTimeout(() => { d.close(); A.fill({ division: r[0].name }); }, 0); } }] });
  });

  // ---------------------------------------------------------------- import, export
  const OTHER_DB = / \(turn on "Match by name.*$/;   // a hint about buttons of the page Adapt
  const KINDS = [["people", "Players And Staff (Two Files)"], ["players", "Players"], ["nonplayers", "Staff"], ["staff", "All People (Basic Data, Change)"], ["newclubs", "New Clubs"], ["clubs", "Clubs That Are There (Change)"], ["oldclubs", "Clubs Of Another Game: Money, Crowds, Reputation"], ["newnations", "New Nations"], ["nations", "Nations That Are There (Change)"], ["club_competitions", "Club Competitions"], ["nation_competitions", "International Competitions"], ["referees", "Referees"], ["cities", "Cities"], ["stadiums", "Stadiums"], ["comp_history", "Winners Of Competitions"], ["award_history", "Winners Of Awards"], ["career_history", "Careers Of People"]];
  const RECORDS = new Set(["nations", "club_competitions", "nation_competitions", "referees", "cities", "stadiums"]), isHist = k => /_history$/.test(k), canAdd = k => /^(referees|cities|stadiums)$/.test(k);
  const isP = v => /^(people|players|nonplayers)$/.test(v.kind), isOther = v => isP(v) && /^old-/.test(v.mode);
  /** kind, files: what is chosen on the page Excel */
  A.import = guard(async (file, kind, files) => {
    if (!(await ready())) return; const have = k => files?.[k] ?? "";
    const errors = r => (r.errors ?? []).map(e => say(e.replace(OTHER_DB, ""))).join("\n");
    // what the core says about numbers of another database; how many rows are new, change or are in the database already stands above it
    const fileNotes = r => (r.notes ?? []).filter(n => !/^Only the first /.test(n)).map(n => n.replace(/^Merge: .*? are new and are added\.\s*/, "")).filter(Boolean).map(say);
    /** the call that checks one file, and with true at the end writes it */
    const job = (k, f, v) => (isP({ kind: k }) ? (isOther(v) ? ["nxBring", k, f, { mode: v.mode.slice(4), contractYears: int(v.years, -40, 40, "Years To Add To Contracts") }] : ["importPeople", k, f, v.mode])
      : RECORDS.has(k) ? ["importWorld", k, f, { add: canAdd(k) && v.add === "1" }] : isHist(k) ? ["nxBring", k, f, { history: v.history || "add" }] : k === "oldclubs" ? ["nxBring", "clubs", f, {}]
      : k === "staff" ? ["importFile", "staff", f, { allowCreate: false, matchByName: false, deriveFromValue: false }] : ["importFile", "clubs", f, { allowCreate: false, matchByName: true, deriveFromValue: false }]);
    dialog({ title: "Import From Excel / CSV", big: true, text: T("No file yet? Make Import File gives you one with the right columns and an explanation of each. Fill it in and come back here."), more: T("The first row has the names of the columns. An empty cell leaves the old value.\nThe whole file is checked first. With one wrong row nothing is written, and all wrong rows are listed."), ok: "Check And Import",
      fields: [{ key: "kind", label: "What Is In The File", type: "select", options: KINDS.map(([a, b]) => [a, T(b)]), value: kind ?? (st.tab === "clubs" ? "newclubs" : st.tab === "nation" ? "newnations" : st.staffKind) },
        { key: "file", label: "File", type: "path", filters: XF, value: (typeof file === "string" ? file : "") || have(kind === "people" ? "players" : /clubs$/.test(kind ?? "") ? "clubs" : kind === "newnations" ? "nations" : kind) }, { key: "staffFile", label: "File With Staff", type: "path", filters: XF, value: have("nonplayers"), show: v => v.kind === "people" },
        { key: "mode", label: "People Who Are There Already", type: "select", show: isP, options: [["merge", T("Change Them, Add The Rest")], ["update", T("Change Them Only (By staff_id)")], ["new", T("Add All As New People")], ["old-missing", T("Another Game: Add Who Is Missing")], ["old-merge", T("Another Game: Add And Update")]] }, { key: "years", label: "Years To Add To Contracts", value: "0", show: isOther },
        { key: "add", label: "Records Of The File", type: "select", show: v => canAdd(v.kind), options: [["", T("Change Those That Are There")], ["1", T("Change Them, Add The Rest")]] }, { key: "history", label: "Rows Of The File", type: "select", show: v => isHist(v.kind), options: [["add", T("Add And Change, Nothing Goes")], ["replace", T("Replace The Whole History Of Those In The File")]] }],
      onchange: (v, i) => { i.file.parentElement.previousSibling.textContent = T(v.kind === "people" ? "File With Players" : "File"); },
      buttons: [{ label: "Make Import File…", run: async v => { const k = v.kind; if (k === "staff" || k === "oldclubs") throw new Error(T("This kind takes a file that was exported with the same columns: use Export first.")); return A.template(k === "people" ? "players" : k === "nations" ? "records" : k === "newnations" ? "nations" : /clubs$/.test(k) ? "clubs" : k); } }],
      run: async v => {
        const l = (v.kind === "people" ? [["players", v.file], ["nonplayers", v.staffFile]] : [[v.kind, v.file]]).filter(x => x[1]); if (!l.length) throw new Error(T("Choose a file.")); const base = f => f.split(/[\\/]/).pop();
        if (/^new/.test(v.kind)) { const r = await APP.write(base(v.file), v.kind === "newclubs" ? "importNewClubs" : "importNewNations", v.file); await APP.refresh(); return notes(r.notes); }
        const todo = [], text = [];
        for (const [k, f] of l) {
          const args = job(k, f, v), r = await callAs(base(f), args[0], st.dir, args[1], args[2], args[3], false), head = l.length > 1 ? base(f) + ": " : "";
          if (!r.ok) throw new Error(head + T("Nothing was imported. Problems: {0}", num(r.errors.length)) + (v.mode === "update" && isP(v) && r.errors.some(e => OTHER_DB.test(e)) ? "\n" + T("The file comes from another database, where these staff_ids belong to other people. Choose \"Change Them, Add The Rest\", which looks at the name and the date of birth.") : "") + "\n" + errors(r) + (v.mode === "new" && isP(v) ? "\n" + T("If these people are in the database already, choose \"Change Them, Add The Rest\".") : ""));
          if (!r.rowsToCreate && !r.rowsToChange) { text.push(head + T("Nothing to do: the file matches the database ({0} rows).", num(r.rowsRead))); continue; }
          todo.push([f, args]); text.push(head + T("{0} rows were read: {1} are new and {2} change.", num(r.rowsRead), num(r.rowsToCreate), num(r.rowsToChange)), ...[r.dupSkipped ? T("{0} duplicate rows are left out.", num(r.dupSkipped)) : "", r.ignoredColumns?.length ? T("Columns that are not used: {0}", r.ignoredColumns.join(", ")) : "", ...fileNotes(r)].filter(Boolean));
        }
        const all = text.join("\n"); if (!todo.length) return all;
        if ((await ask("Import", all, ["Import", "Cancel"])) !== 0) return T("Nothing was imported.");
        for (const [f, args] of todo) { const a = await APP.write(base(f), ...args, true); if (!a.ok) throw new Error(errors(a)); } await APP.refresh(); return T("Imported.") + "\n" + all;
      } });
  });
  /** every kind of the page Excel, with every setting: the separator of a CSV file, staff who play too, the basic data of all people */
  const OUT = [["people", "Players And Staff"], ["players", "Players"], ["nonplayers", "Staff"], ["staff", "All People (Basic Data)"], ["clubs", "Teams"], ...KINDS.filter(([k]) => RECORDS.has(k) || isHist(k)).map(([k, n]) => [k, k === "nations" ? "Nations" : n])], byNation = v => !/^(nations|nation_competitions|comp_history|award_history)$/.test(v.kind), byClub = v => isP(v) || v.kind === "staff" || v.kind === "career_history";
  A.exportMore = guard(async (o = {}) => {
    if (!(await ready())) return;
    dialog({ title: "Export With More Options", big: true, ok: "Export…", text: T("Choose what goes to the file. Leave the nation and the club empty to take everything."),
      fields: [{ key: "kind", label: "What To Export", type: "select", options: OUT.map(([a, b]) => [a, T(b)]), value: o.kind ?? "people" }, { key: "nation", label: "Nation", type: "pick", kind: "nation", value: o.nation ?? "", placeholder: T("All Nations"), show: byNation }, { key: "club", label: "Club", type: "pick", kind: "club", value: o.club ?? "", placeholder: T("All Clubs"), show: byClub },
        { key: "format", label: "Kind Of File", type: "select", options: [["xlsx", "Excel (.xlsx)"], ["csv;", T("CSV With ; Between The Columns")], ["csv,", T("CSV With , Between The Columns")]], value: o.format === "csv" ? "csv;" : "xlsx" }, { key: "all", label: "Staff Who Are Players Too", type: "check", show: v => v.kind === "people" || v.kind === "nonplayers" }],
      run: async v => {
        const ext = v.format.slice(0, 4).replace(/[;,]/, ""), name = OUT.find(x => x[0] === v.kind)[1].replace(/ \(.*$/, ""), f = await window.cm.pickSave(T("Export To Excel"), name + "." + ext, [{ name: ext === "csv" ? "CSV" : "Excel", extensions: [ext] }]); if (!f) return; const done = [];
        for (const [k, n] of v.kind === "people" ? [["players", "Players"], ["nonplayers", "Staff"]] : [[v.kind, ""]]) { const r = await callAs("", "nxExport", st.dir, k, n ? f.replace(/\.(xlsx|csv)$/i, "") + " - " + n + "." + ext : f, { nation: byNation(v) ? UI.plain(v.nation) : "", club: byClub(v) ? UI.plain(v.club) : "", delimiter: v.format.endsWith(",") ? "," : ";", all: v.all === "1" }); done.push(r); }
        window.cm.show(done[0].file); return done.map(r => T("{0} rows were saved in {1}", num(r.rows), r.file)).join("\n");
      } });
  });
  A.template = guard(async kind => { if (!needDb()) return; const names = { players: "Players", nonplayers: "Staff", clubs: "New Clubs", nations: "New Nations", history: "Competition And Award History", records: "Nations", club_competitions: "Club Competitions", nation_competitions: "International Competitions", referees: "Referees", cities: "Cities", stadiums: "Stadiums", comp_history: "Winners Of Competitions", award_history: "Winners Of Awards", career_history: "Careers Of People" }, rec = kind === "records" ? "nations" : kind; if (typeof kind !== "string") return dialog({ title: "Make Import File", text: T("An Excel file with the right columns, an explanation of each one and the lists of names that the database knows."), ok: "Save…", fields: [{ key: "kind", label: "For", type: "select", options: Object.entries(names).map(([a, b]) => [a, T(b)]) }], run: v => A.template(v.kind) }); const f = await window.cm.pickSave(T("Make Import File"), names[kind] + ".xlsx", [{ name: "Excel", extensions: ["xlsx"] }]); if (!f) return; const r = isHist(kind) ? await callAs("", "nxExport", st.dir, kind, f, { empty: true }) : kind === "records" || (RECORDS.has(rec) && kind !== "nations") ? await callAs("", "exportWorld", st.dir, rec, f, { ids: [] }) : await callAs("", "importTemplate", st.dir, kind, f, UI.lang); window.cm.show(r.file); return T("Saved: {0}", r.file); });
  A.export = guard(async () => {
    if (!needDb()) return; const k = { staff: st.staffKind, clubs: "clubs", nation: "nations", clcmp: "competitions" }[st.tab]; if (!k) return msg(T("Staff, clubs, nations and club competitions can be exported."), true); const sel = st.sel.size;
    const f = await window.cm.pickSave(T("Export List"), T(APP.kind().title) + " List.xlsx", [{ name: "Excel", extensions: ["xlsx"] }, { name: "CSV", extensions: ["csv"] }]); if (!f) return; msg(T("Working…")); const r = await callAs("", "exportList", st.dir, k, sel ? [...st.sel] : await APP.allIds(), f); msg(T("{0} rows were saved in {1}", num(r.rows), f)); window.cm.show(f);
  });
  APP.dropped = (p => { if (UI.dialogOpen()) return; if (/\.(xlsx|csv)$/i.test(p)) { if (needDb()) A.import(p); } else APP.openDb(p).catch(fail); });

  // ---------------------------------------------------------------- Swap League / Nation
  A.swap = guard(async () => {
    if (!(await ready())) return; const c = await call("swapChoices", st.dir), by = new Map(c.nations.map(x => [x.nation, x])), div = new Map(c.divisions.map(x => [x.name, x]));
    const nation = v => v.what === "nation", league = v => v.what === "league", cur = st.tab === "nation" && by.has(st.rec?.name) ? st.rec.name : "", note = h("p", { class: "note" }); let now = {};
    const find = (l, q) => { const k = q.trim().toLowerCase(), rows = l.filter(x => x.label.toLowerCase().includes(k)); return { rows, total: rows.length }; };
    const plays = x => (!x.place ? T("Has No League Now") : x.place === x.nation ? T("Plays In Its Own League") : T("Plays In The Place Of {0}", x.place));
    const nations = l => l.map(x => ({ value: x.nation, label: x.nation, info: `${plays(x)} · ${T("{0} clubs", num(x.clubs))}`, id: -1 })), divisions = l => l.map(x => ({ value: x.name, label: x.name, info: `${x.nation} · ${T("{0} clubs", num(x.clubs))}`, id: -1 }));
    // the second list has only what really goes with the first choice
    const partners = () => (by.has(now.n1) ? by.get(now.n1).partners.map(n => by.get(n)) : c.nations), others = () => (div.has(now.a) ? c.divisions.filter(x => x.name !== now.a && x.nation === div.get(now.a).nation) : c.divisions);
    const explain = v => {
      const a = by.get(v.n1), b = by.get(v.n2);
      if (league(v)) return v.a && v.b ? T("The clubs of the two divisions change places. The divisions keep their sizes.") : "";
      if (!a || !b) return ""; if (a.place && b.place) return T("{0} and {1} both play afterwards, each one in the league system that the other has now.", a.nation, b.nation);
      const [from, to] = a.place ? [a, b] : [b, a]; return T("{0} gets the league system that {1} has now. {1} has no league after that, until you give it the place of another nation with a new swap.", to.nation, from.nation);
    };
    dialog({ title: "Swap League Or Nation", ok: "Show What Changes…", flow: ["look", 0], text: T("Choose two nations and they change places in the leagues of the game. Next you see what changes."), more: T("The lists have only what can really be swapped. Why Not The Others explains the rest.\nTwo divisions of one nation can change their clubs too. That needs no new exe."),
      fields: [{ key: "what", label: "What To Swap", type: "select", options: [["nation", T("Nations")], ["league", T("Two Divisions Of A Nation")]] },
        { key: "n1", label: "Nation", type: "pick", kind: q => find(nations(c.nations), q), value: cur, show: nation }, { key: "n2", label: "Changes Place With", type: "pick", kind: q => find(nations(partners()), q), show: nation },
        { key: "a", label: "Division", type: "pick", kind: q => find(divisions(c.divisions), q), show: league }, { key: "b", label: "Changes Clubs With", type: "pick", kind: q => find(divisions(others()), q), show: league }],
      onchange: (v, inputs) => {
        now = v; const clear = k => { inputs[k].dataset.value = v[k] = ""; inputs[k].value = inputs[k].title = ""; };
        if (v.n1 && v.n2 && !by.get(v.n1).partners.includes(v.n2)) clear("n2"); if (v.a && v.b && (v.a === v.b || div.get(v.a).nation !== div.get(v.b).nation)) clear("b");
        note.textContent = explain(v);
      }, body: note,
      buttons: [{ label: "Why Not The Others?", run: async () => { setTimeout(() => dialog({ title: "Nations That Keep Their Place", text: T("The game has rules for these leagues that another nation cannot meet."), body: UI.table([{ label: "Nation", get: r => r.nation }, { label: "Why", get: r => say(r.why) }], c.others), big: true })); } }],
      run: async v => {
        if (league(v)) { if (!v.a || !v.b) throw new Error(T("Choose two divisions.")); const p = await call("previewLeagueSwap", st.dir, v.a, v.b); setTimeout(() => swapLeague(p)); return true; }
        if (!v.n1 || !v.n2) throw new Error(T("Choose two nations.")); const [slot, to] = by.get(v.n1).place ? [v.n1, v.n2] : [v.n2, v.n1], a = { slot, nation: to }, p = await call("previewNationSwap", st.dir, a); setTimeout(() => swapNation(a, p)); return true;
      } });
  });
  const clubList = (name, clubs) => h("div", { class: "card" }, h("h3", { class: "nocap", text: `${name} (${clubs.length})` }), h("p", { class: "note", text: clubs.join(", ") }));
  const warnText = l => (l.length ? h("div", { class: "swapwarn" }, ...l.map(w => h("p", { text: say(w) }))) : null);
  function swapLeague(p) {
    dialog({ title: "Swap League", big: true, text: T("These clubs change places. The game exe stays the same."), body: h("div", { class: "swapbox" }, warnText(p.warnings), h("div", { class: "swapcols" }, clubList(T("To {0}", p.b), p.toB), clubList(T("To {0}", p.a), p.toA))), ok: "Swap",
      run: async () => { const r = await APP.write(`${p.a} ↔ ${p.b}`, "swapLeagues", p.a, p.b); await APP.refresh(); msg(r.notes.map(say).join(" ")); return true; } });
  }
  function swapNation(a, p) {
    const names = [], rows = l => l.map(c => { const i = h("input", { value: c.to, maxLength: 50, disabled: !c.isNew, title: c.isNew ? "" : T("It is in the database already") }); names.push([c, i]); return [h("label", { class: "nocap", text: c.from }), i]; });
    const side = s => h("div", { class: "swapside" }, h("h2", { text: T("{0} Plays In The Place Of {1}", s.nation, s.slot) + (s.place !== s.slot && s.place !== s.nation ? ` (${T("League System Of {0}", s.place)})` : "") }),
      h("div", { class: "card" }, h("h3", { text: T("Competitions And Their New Names") }), h("div", { class: "swapnames" }, ...rows(s.competitions)), h("details", {}, h("summary", { text: T("Awards ({0})", s.awards.length) }), h("div", { class: "swapnames" }, ...rows(s.awards)))),
      h("div", { class: "swapcols" }, ...s.divisions.map(d => clubList(d.name, d.clubs))), s.newClubs.length ? clubList(T("New Clubs That Are Made"), s.newClubs) : null);
    dialog({ title: "Swap Nation", big: true, flow: ["look", 1], text: T("This is what changes. Nothing is written until you press the blue button, and Undo brings it back."), body: h("div", { class: "swapbox" }, warnText(p.warnings), ...p.sides.map(side)), ok: "Swap",
      run: async () => {
        const own = Object.fromEntries(names.filter(([c, i]) => c.isNew && i.value.trim() !== c.to).map(([c, i]) => { if (!i.value.trim()) throw new Error(T("The name cannot be empty.")); return [c.from, i.value.trim()]; }));
        const r = await APP.write(p.sides.length > 1 ? `${a.slot} ↔ ${a.nation}` : `${a.slot} → ${a.nation}`, "swapApply", { ...a, names: own }); APP.forget(); await APP.refresh(); msg(T("The swap is done."));
        exeNext("The Swap Is Done", r.notes.map(say).join("\n") + (p.sides.some(x => x.newClubs.length) ? "\n\n" + T("To give the new clubs players and staff of their own: Tools > Fill Clubs With People.") : "")); return true;
      } });
  }

  // ---------------------------------------------------------------- Old Nations, Clubs Without A Nation
  A.oldNations = guard(async () => {
    if (!(await ready())) return; const l = can(await call("oldNationChoices", st.dir)), ticks = [], people = n => T("{0} people", num(n)), clubs = n => T("{0} clubs", num(n));
    const line = c => {
      const can = c.state === "ready" || c.state === "named", on = h("input", { type: "checkbox", disabled: !can }), box = (text, checked, info) => { const i = h("input", { type: "checkbox", checked, disabled: true }); return [i, h("label", { class: "nocap", title: info ?? "" }, i, h("span", {}, text, info && h("small", { text: info })))]; };
      const has = c.key === "east" ? T("Made from {0} German clubs of its cities. Their German players and staff become East Germans.", num(c.clubs)) : c.key === "yugoslavia" ? T("It is in the database already ({0} clubs). The nations that left it can come back.", num(c.clubs)) : c.state === "named" ? T("It has its name already. The nations that belonged to it can still come.") : T("{0} gets the old name. The titles of its national team go to the right one of the two by year.", c.today);
      const [merge, mergeRow] = box(c.parts.length === 1 ? T("With The Clubs And People Of {0}", c.parts[0].name) : T("With The Clubs And People Of {0} Nations", c.parts.length), c.key === "yugoslavia" || c.state === "named", c.parts.map(p => `${p.name} (${clubs(p.clubs)}, ${people(p.people)})`).join(", ")), [names, namesRow] = box(T("Old Names For {0} Competitions And Awards", c.names.length), true), [league, leagueRow] = box(T("With A League: It Takes The Place Of {0}", c.place), false, T("{0} has no league in the game after that.", c.place));
      const must = c.parts.some(p => p.name === c.place), subs = [c.parts.length && [merge, mergeRow], c.names.length && [names, namesRow], c.place && !must && [league, leagueRow]].filter(Boolean), only = c.state === "named" || c.key === "yugoslavia";
      const sync = () => subs.forEach(([i]) => { i.disabled = !on.checked || (i === merge && only); }); on.onchange = () => { sync(); d.say(""); };
      ticks.push({ c, on, args: () => ({ key: c.key, merge: merge.checked && c.parts.length > 0, rename: names.checked, league: must || league.checked }) });
      return h("div", { class: "oldnation" + (can ? "" : " off") }, h("label", { class: "nocap oldhead" }, on, h("b", { text: c.name }), c.today ? h("em", { text: T("Now: {0}", c.today) }) : null), h("p", { class: "note", text: can ? has : say(c.why) }), subs.length ? h("div", { class: "oldsubs" }, ...subs.map(s => s[1])) : null, must && can ? h("p", { class: "note", text: T("It plays in the league that {0} has now.", c.place) }) : null);
    };
    const d = dialog({ title: "Old Nations", big: true, ok: "Show What Changes…", flow: ["look", 0], text: T("Tick the nations that should be back as they were. Next you see what changes."), body: h("div", { class: "oldnations" }, ...l.map(line)),
      run: async () => { const list = ticks.filter(t => t.on.checked).map(t => t.args()); if (!list.length) throw new Error(T("Tick at least one nation.")); const p = await call("previewOldNations", st.dir, list); setTimeout(() => oldPlan(list, p.reports)); return true; } });
  });
  function oldPlan(list, reports) {
    const names = new Map();
    const side = (r, k) => {
      const own = r.renames.filter(x => x.kind !== "nation"), inputs = own.map(x => { const i = h("input", { value: x.to, maxLength: 50 }); names.set(i, [k, x]); return [h("label", { class: "nocap", text: x.from }), i]; }).flat();
      const facts = [r.parts.length ? T("Come to it: {0}", r.parts.join(", ")) : "", r.clubs ? T("{0} clubs, {1} people and {2} cities change nation.", num(r.clubs), num(r.people), num(r.cities)) : "", r.titles ? T("{0} places in the history of the national teams belong to it.", num(r.titles)) : "", r.place ? T("League System Of {0}", r.place) : T("Without A League")].filter(Boolean);
      return h("div", { class: "swapside" }, h("h2", { text: r.nation }), h("div", { class: "card" }, ...facts.map(f => h("p", { class: "note", text: f })), own.length ? h("details", { open: list.length === 1 }, h("summary", { text: T("Competitions And Awards With New Names ({0})", own.length) }), h("div", { class: "swapnames" }, ...inputs)) : null, r.joined.length ? h("details", {}, h("summary", { text: T("Clubs That Come To It ({0})", num(r.joined.length)) }), h("p", { class: "note", text: r.joined.join(", ") })) : null),
        warnText(r.notes), r.divisions.length ? h("div", { class: "swapcols" }, ...r.divisions.map(d => clubList(d.name, d.clubs))) : null);
    };
    dialog({ title: "Old Nations", big: true, ok: "Make The Change", flow: ["look", 1], text: T("This is what changes. Nothing is written until you press the blue button, and Undo brings it back."), body: h("div", { class: "swapbox" }, ...reports.map(side)),
      run: async () => {
        const args = list.map(a => ({ ...a, names: {} })); for (const [i, [k, x]] of names) { const v = i.value.trim(); if (!v) throw new Error(T("The name cannot be empty.")); if (v !== x.to) args[k].names[x.from] = v; }
        await APP.write(reports.map(r => r.nation).join(", "), "oldNationsApply", args); APP.forget(); await APP.refresh(); msg(T("The old nations are in the database."));
        exeNext("The Old Nations Are Ready", T("In the database: {0}.", reports.map(r => r.nation).join(", "))); return true;
      } });
  }
  /** what cannot be done is not shown; when nothing is left, the first reason tells why */
  function can(l) { const ok = l.filter(c => !c.why); if (l.length && !ok.length) throw new Error(say(l[0].why)); return ok; }
  // ---------------------------------------------------------------- League Sizes
  // three ways for a nation: the numbers of the game, those of a season, own numbers. Own numbers can never be impossible: when one changes, the divisions below it (then those above) follow
  const seasonName = y => `${y}-${String((y + 1) % 100).padStart(2, "0")}`, SEASONS = Array.from({ length: 36 }, (_, i) => 1965 + i);
  const LONG_AGO = { Croatia: "Yugoslavia", Russia: "Soviet Union" };   // whose league the numbers were up to 1991-92
  A.leagueSizes = guard(async () => {
    if (!(await ready())) return; const l = can(await call("sizeChoices", st.dir)).sort((a, b) => Number(!a.free) - Number(!b.free)), ticks = [], setters = [];   // first those that take own numbers
    const line = c => {
      const f = c.free, old = c.season ? parseInt(c.season, 10) : 0;   // the season whose numbers came first (1980-81, Germany 1981-82) keeps its own change of the exe
      const seasons = f?.seasons?.length ? f.seasons.map(x => ({ ...x, sizes: x.year === old && !x.sizes ? [] : x.sizes })) : old ? SEASONS.map(year => ({ year, sizes: year === old ? [] : null, why: "no numbers for this season here" })) : [];
      const clubs = (x, y) => { const s = seasons.find(q => q.year === y), k = f?.seasonDivisions.findIndex(d => d.name === x.name) ?? -1; if (y === old && x.size !== null) return x.size; return s?.sizes && k >= 0 && s.sizes[k] ? s.sizes[k] : x.game; };
      const was = c.on ? "season" : f?.now ? (f.season ? "season" : "own") : "game", wasYear = c.on ? old : f?.season || 0, mine = f ? f.divisions.map(x => f.now?.[x.key] ?? x.game) : [], body = h("tbody"), rule = h("p", { class: "note" }); let note = "";
      const open = seasons.filter(x => x.sizes), year = h("select", { "aria-label": `${c.nation}: ${T("Season")}` }, ...open.map(x => h("option", { value: String(x.year), text: seasonName(x.year) }))); year.value = String(wasYear || (open.some(x => x.year === 1980) ? 1980 : open[0]?.year ?? ""));
      const sel = h("select", { "aria-label": c.nation }, h("option", { value: "game", text: T("As In The Game") }), open.length ? h("option", { value: "season", text: T("A Season") }) : null, f ? h("option", { value: "own", text: T("My Own Numbers") }) : null); sel.value = was;
      const fit = k => {   // the other divisions make room, the lowest first
        const all = f.exactly || f.atMost, on = f.divisions.map((d, i) => (d.counts ? i : -1)).filter(i => i >= 0), sum = () => on.reduce((a, i) => a + mine[i], 0); if (!on.includes(k)) return;
        const move = over => { for (const i of [...on].reverse()) if (i !== k && over) { const d = f.divisions[i], n = Math.max(d.min, Math.min(d.max, mine[i] - over)); over -= mine[i] - n; mine[i] = n; } };
        if (f.exactly || (all && sum() > all)) move(sum() - all); else if (f.atLeast && sum() < f.atLeast) move(sum() - f.atLeast);
      };
      const draw = () => {
        const how = sel.value, y = Number(year.value), rows = c.divisions.filter(x => x.size !== null || f?.divisions.some(d => d.name === x.name) || f?.seasonDivisions.some(d => d.name === x.name)); year.hidden = how !== "season";
        const times = [];
        body.replaceChildren(...rows.map(x => {
          const k = f ? f.divisions.findIndex(d => d.name === x.name) : -1, n = how === "season" ? clubs(x, y) : how === "own" && k >= 0 ? mine[k] : x.game; let cell = h("td", { text: num(n) });
          if (how === "own" && k >= 0) { const d = f.divisions[k], pick = h("select", { "aria-label": x.name }, ...Array.from({ length: d.max - d.min + 1 }, (_, i) => h("option", { value: String(d.min + i), text: num(d.min + i) }))); pick.value = String(n); pick.dataset.k = k; pick.onchange = () => { mine[k] = Number(pick.value); fit(k); d0().say(""); draw(); body.querySelector(`select[data-k="${k}"]`)?.focus(); }; cell = h("td", {}, pick); }
          if (how !== "game" && n !== x.game && k >= 0 && Object.keys(f.divisions[k].meets).length) times.push(T("{0}: the clubs meet {1} times.", x.name, num(f.divisions[k].meets[n] ?? 2)));
          return h("tr", { class: n === x.game ? "" : "changed" }, h("td", { text: x.name }), h("td", { text: num(x.game) }), cell);
        }));
        const sum = f ? f.divisions.reduce((a, d, i) => a + (d.counts ? mine[i] : 0), 0) : 0, room = [];
        if (how === "own") { if (f.exactly) room.push(T("The cups need {0} clubs in these divisions together, so another division follows when you change one.", num(f.exactly))); else { if (f.atMost) room.push(T("The cup has room for {0} clubs of these divisions together. Now: {1}.", num(f.atMost), num(sum))); if (f.atLeast) room.push(T("The cup needs {0} clubs of these divisions together or more. Now: {1}.", num(f.atLeast), num(sum))); } }
        if (how === "season" && LONG_AGO[c.place] && y < 1992) room.push(T("The numbers of the league of {0}.", T(LONG_AGO[c.place])));
        rule.textContent = [note, ...room, ...times].filter(Boolean).join(" "); rule.hidden = !rule.textContent;
      };
      sel.onchange = year.onchange = () => { note = ""; d0().say(""); draw(); }; draw();
      setters.push(y => {   // for all nations at once: 0 = as in the game
        const s = seasons.find(x => x.year === y); note = ""; if (!y) sel.value = "game"; else if (s?.sizes) { sel.value = "season"; year.value = String(y); } else { sel.value = "game"; note = T("{0}: {1}. The numbers of the game stay.", seasonName(y), T(s?.why || "no numbers for this season here")); } draw(); return !!s?.sizes;
      });
      ticks.push(() => {   // what this nation should get, null = nothing is different
        let how = sel.value; const y = Number(year.value), s = seasons.find(x => x.year === y);
        if (how === "own" && f.divisions.every((d, i) => mine[i] === d.game)) how = "game";
        if (how === "season" && y !== old && f.seasonDivisions.every((d, i) => s.sizes[i] === (c.divisions.find(x => x.name === d.name)?.game ?? s.sizes[i]))) how = "game";
        if (how === "own") return was === "own" && f.divisions.every((d, i) => mine[i] === f.now[d.key]) ? null : { place: c.place, on: true, sizes: Object.fromEntries(f.divisions.map((d, i) => [d.key, mine[i]])) };
        if (how === "season" && y !== old) return was === "season" && y === wasYear ? null : { place: c.place, on: true, season: y, sizes: Object.fromEntries(f.seasonDivisions.map((d, i) => [d.key, s.sizes[i]])) };
        return how === was && (how === "game" || y === wasYear) ? null : { place: c.place, on: how === "season" };
      });
      return h("div", { class: "oldnation" }, h("div", { class: "oldhead" }, h("b", { text: c.nation }), sel, year), h("table", { class: "sizes" }, h("thead", {}, h("tr", {}, ...["Division", "Game", "Your Choice"].map(t => h("th", { text: T(t) })))), body), rule);
    };
    const d0 = () => d, cards = l.map(line);
    const every = h("select", { id: "sizes-all", "aria-label": T("All Nations") }, h("option", { value: "", text: T("Choose…") }), h("option", { value: "0", text: T("As In The Game") }), ...SEASONS.map(y => h("option", { value: String(y), text: T("Season {0}", seasonName(y)) })));
    every.onchange = () => { if (!every.value) return; const y = Number(every.value), n = setters.map(f => f(y)).filter(Boolean).length; d.say(y ? T("{0}: {1} nations have the numbers of the season. Each of the others says why not.", seasonName(y), num(n)) : ""); };
    const d = dialog({ title: "League Sizes", big: true, ok: "Show What Changes…", flow: ["look", 0], text: T("Choose for each nation: the numbers of clubs of the game, those of a season, or your own. Next you see which clubs move."), more: T("A season has the real numbers of clubs of that season, 1965-66 to 2000-01, where the game can play them.\nThe best clubs go up and the weakest go down, no more than needed.\nWith an odd number one club rests in every round.\nStart a new game with the new exe: a saved game keeps its old leagues."), body: h("div", {}, h("div", { class: "oldnation" }, h("div", { class: "oldhead" }, h("b", { text: T("All Nations") }), every)), h("div", { class: "oldnations" }, ...cards)),
      run: async () => { const list = ticks.map(t => t()).filter(Boolean); if (!list.length) throw new Error(T("Nothing is different: choose other numbers for a nation first.")); const p = await call("previewSizes", st.dir, list); setTimeout(() => sizePlan(list, p)); return true; } });
  });
  function sizePlan(list, reports) {
    const side = r => {
      const pairs = new Map(); for (const m of r.moves) { const k = `${m.from} → ${m.to}`; if (!pairs.has(k)) pairs.set(k, []); pairs.get(k).push(m.club); }
      return h("div", { class: "swapside" }, h("h2", { text: r.nation }), h("p", { class: "note", text: r.divisions.filter(x => x.before !== x.after).map(x => `${x.name}: ${num(x.before)} → ${num(x.after)}`).join(", ") || T("The divisions have these numbers of clubs already. Only the game exe changes.") }),
        pairs.size ? h("div", { class: "swapcols" }, ...[...pairs].map(([k, clubs]) => clubList(k, clubs))) : null);
    };
    dialog({ title: "League Sizes", big: true, ok: "Make The Change", flow: ["look", 1], text: T("This is what changes. Nothing is written until you press the blue button, and Undo brings it back."), body: h("div", { class: "swapbox" }, ...reports.map(side)),
      run: async () => {
        const done = await APP.write(reports.map(r => r.nation).join(", "), "sizesApply", list); APP.forget(); await APP.refresh(); msg(T("The leagues have their new sizes."));
        exeNext("The Leagues Are Ready", T("Changed: {0}.", reports.map(r => r.nation).join(", ")) + (done?.dropped?.length ? "\n\n" + T("These cups go back to those of the game, because the new numbers write the same code: {0}", done.dropped.join(", ")) : "")); return true;
      } });
  }
  // ---------------------------------------------------------------- Promotion And Relegation, Cups
  /** after a change that needs a new exe: what was done and what is next */
  let lastFlow = "direct";
  const exeNext = (title, text, flow = "look") => setTimeout(async () => { if (window.NX.draft) { msg(title); window.NX.pages.make?.(); return; } lastFlow = flow; if ((await ask(title, text + "\n\n" + T("More changes to make? Make them first: one exe at the end has them all. The yellow button at the bottom reminds you."), ["Make Game Exe…", "More Changes First"], -1, [flow, flow === "look" ? 2 : 1])) === 0) A.newExe(); });
  const short = l => l.slice(0, 6).join(", ") + (l.length > 6 ? "…" : "");
  A.promotion = guard(async () => {
    if (!(await ready())) return; const l = can(await call("promotionChoices", st.dir)), picks = [];
    const cell = (v, was) => h("td", { class: v === was ? "" : "changed", text: v ? num(v) : "-" });
    const line = c => {
      const sel = h("select", { disabled: !!c.why }, h("option", { value: "-1", text: T("As In The Game") }), ...c.options.map((o, i) => h("option", { value: String(i), text: T(o.name) }))), body = h("tbody"), extra = h("p", { class: "note" }); sel.value = String(c.on); picks.push({ c, sel });
      const draw = () => { const p = c.options[Number(sel.value)]?.places ?? c.game; body.replaceChildren(...c.divisions.map((d, i) => h("tr", {}, h("td", { text: d }), ...p[i].map((v, k) => (i || k ? cell(v, c.game[i][k]) : cell(0, 0)))))); /* in the first division "up" is a play-off for the title */ const come = c.place === "Croatia" ? p[1][0] + p[2][0] : p[1][0] + (p[1][1] ? 1 : 0); extra.textContent = come < p[0][3] ? T("The other clubs that go up come from a play-off, which stays as it is.") : ""; };
      sel.onchange = () => { d.say(""); draw(); }; draw();
      return h("div", { class: "oldnation" + (c.why ? " off" : "") }, h("div", { class: "oldhead" }, h("b", { text: c.nation }), sel), c.why ? h("p", { class: "note", text: say(c.why) }) : null,
        h("table", { class: "sizes places" }, h("thead", {}, h("tr", {}, ...["Division", "Go Up", "Play-Off Up", "Play-Off Down", "Go Down"].map(t => h("th", { text: T(t) })))), body), extra);
    };
    const cards = l.map(line);
    const d = dialog({ title: "Promotion And Relegation", big: true, ok: "Make The Change", flow: ["direct", 0], text: T("Choose other rules in the list of a nation. The table shows how many clubs go up and down, with the changed numbers in bold."), more: T("You choose among rules that were played for several seasons without a fault, because in the game these numbers depend on each other.\nOnly the game exe changes, and Undo brings it back."), body: h("div", { class: "oldnations" }, ...cards),
      run: async () => {
        const todo = picks.filter(p => !p.c.why && Number(p.sel.value) !== p.c.on); if (!todo.length) throw new Error(T("Nothing is different: choose other rules for a nation first.")); const names = short(todo.map(p => p.c.nation));
        await APP.write(names, "placesApply", todo.map(p => ({ place: p.c.place, option: Number(p.sel.value) }))); await APP.refresh(); msg(T("The rules are ready for the game exe.")); exeNext("Promotion And Relegation Are Ready", T("Changed: {0}.", names), "direct"); return true;
      } });
  });
  /** two or three points for a win, for each league of this database */
  A.points = guard(async () => {
    if (!(await ready())) return; const l = can(await call("pointsChoices", st.dir)), picks = [], groups = new Map(); for (const c of l) { const n = T(c.nation); if (!groups.has(n)) groups.set(n, []); groups.get(n).push(c); }
    const line = c => {
      const sel = h("select", { disabled: !!c.why }, c.win ? null : h("option", { value: "0", text: "-" }), ...[3, 2].map(v => h("option", { value: String(v), text: T(v === 3 ? "Three Points" : "Two Points") }))); sel.value = String(c.win); picks.push({ c, sel });
      sel.onchange = () => { d.say(""); sel.closest("tr").classList.toggle("changed", Number(sel.value) !== c.win); };
      return h("tr", {}, h("td", { text: c.division }), h("td", {}, sel), h("td", { class: "note", text: c.why ? say(c.why) : "" }));
    };
    const all = v => () => { for (const p of picks) if (!p.c.why && p.sel.value !== v) { p.sel.value = v; p.sel.onchange(); } };
    const body = h("div", {}, h("div", { class: "btns", style: "margin-bottom:10px" }, h("button", { text: T("All With Two"), onclick: all("2") }), h("button", { text: T("All With Three"), onclick: all("3") })),
      h("div", { class: "oldnations" }, ...[...groups].sort((a, b) => a[0].localeCompare(b[0])).map(([n, x]) => h("div", { class: "oldnation" }, h("div", { class: "oldhead" }, h("b", { text: n })), h("table", { class: "sizes points" }, h("tbody", {}, ...x.map(line)))))));
    const d = dialog({ title: "Points For A Win", big: true, ok: "Make The Change", flow: ["direct", 0], text: T("Choose for each league if a win gives two points, as in older times, or three."), more: T("A draw gives one point in both ways.\nThe Time Machine sets the points of its season by itself. Here you can change them.\nOnly the game exe changes, and Undo brings it back."), body,
      run: async () => {
        const todo = picks.filter(p => !p.c.why && Number(p.sel.value) && Number(p.sel.value) !== p.c.win); if (!todo.length) throw new Error(T("Nothing is different: choose other points for a league first.")); const names = short(todo.map(p => p.c.division));
        await APP.write(names, "pointsApply", todo.map(p => ({ key: p.c.key, win: Number(p.sel.value) }))); await APP.refresh(); msg(T("The points are ready for the game exe.")); exeNext("Points For A Win Are Ready", T("Changed: {0}.", names), "direct"); return true;
      } });
  });
  const FORMATS = { single: "One Game, Extra Time And Penalties", penalties: "One Game, Penalties At Once", replay: "One Game And A Replay", replays: "Replays Until There Is A Winner", legs: "Two Games", legsPlain: "Two Games, No Away Goals Rule" }, LAST = { "-1": "Quarter-Final", "-2": "Semi-Final", "-3": "Final", "-4": "The Only Game" };
  A.cups = guard(async () => {
    if (!(await ready())) return; const europe = await call("cwcChoice", st.dir), cwc = europe.why ? null : h("input", { type: "checkbox", checked: europe.on }), south = await call("southamChoice", st.dir), sam = south.why ? null : h("input", { type: "checkbox", checked: south.on }), l = can(await call("cupsChoices", st.dir)), edits = new Map(), state = c => edits.get(c.key) ?? c.state, box = h("div", { class: "cupbox" }), foot = h("p", { class: "note" });
    const same = c => JSON.stringify(state(c)) === JSON.stringify(c.state), touched = c => Object.keys(state(c)).length > 0, nations = [...new Set(l.map(c => c.nation))].sort((a, b) => T(a).localeCompare(T(b)));
    const nation = h("select", {}, ...nations.map(n => h("option", { value: n, text: n }))), cup = h("select"), cupOf = () => l.find(c => c.key === cup.value);
    /** keeps what differs from the game, in one order, so that two states can be compared */
    const put = (c, part) => {
      const s = { ...state(c), ...part }, o = {}, shape = c.shapes[s.shape ?? 0]; if (s.off) o.off = true;
      else { if (s.shape) o.shape = s.shape; if (s.formats?.some(f => f !== "game")) o.formats = s.formats; if (s.money) o.money = s.money; if (s.seeded !== undefined) o.seeded = s.seeded; if (s.lowerHome !== undefined) o.lowerHome = s.lowerHome; if (o.formats && o.formats.length !== shape.rounds.length) delete o.formats; if (o.money && o.money.length !== shape.rounds.length) delete o.money; }
      edits.set(c.key, o); d.say(""); count();
    };
    const count = () => { const t = l.filter(c => !same(c)); foot.textContent = t.length ? T("Changed now: {0}", t.map(c => c.name).join(", ")) : T("No cup is changed yet."); for (const o of cup.options) { const c = l.find(x => x.key === o.value); o.textContent = c.name + (touched(c) ? " *" : ""); } };
    const list = () => { cup.replaceChildren(...l.filter(c => c.nation === nation.value).map(c => h("option", { value: c.key }))); count(); draw(); };
    const three = (c, key, yes, no) => { const s = h("select", {}, h("option", { value: "", text: T("As In The Game") }), h("option", { value: "1", text: T(yes) }), h("option", { value: "0", text: T(no) })), v = state(c)[key]; s.value = v === undefined ? "" : v ? "1" : "0"; s.onchange = () => put(c, { [key]: s.value === "" ? undefined : s.value === "1" }); return s; };
    const draw = () => {
      const c = cupOf(), s = state(c), shape = c.shapes[s.shape ?? 0], rows = [], field = (label, el) => rows.push(h("label", { text: T(label) }), el), tick = (on, text, change) => { const i = h("input", { type: "checkbox", checked: on }); i.onchange = () => change(i.checked); return h("label", { class: "nocap oldhead" }, i, T(text)); };
      if (c.why) return box.replaceChildren(h("p", { class: "note", text: say(c.why) }));
      if (c.canStop) field("The Cup", tick(!!s.off, "It Is Not Played", v => { put(c, { off: v }); draw(); }));
      if (s.off) return box.replaceChildren(h("div", { class: "dlgform" }, ...rows));
      if (c.shapes.length > 1) { const q = h("select", {}, ...c.shapes.map((x, i) => (x.why ? null : h("option", { value: String(i), text: i ? T(x.name) : T("As In The Game") }))).filter(Boolean)); q.value = String(s.shape ?? 0); q.onchange = () => { put(c, { shape: Number(q.value) || undefined, formats: undefined, money: undefined }); draw(); }; field("Clubs", q); }
      if (c.canSeed) { field("Draw", three(c, "seeded", "Strong Clubs Apart", "Open Draw")); field("Who Plays At Home", three(c, "lowerHome", "The Club Of The Lower Division", "By The Draw")); }
      field("Prize Money", tick(!!s.money, "My Own Sums, In Pounds", v => { put(c, { money: v ? shape.rounds.map(r => r.money.slice()) : undefined }); draw(); }));
      const head = ["Round", "Clubs", "How It Is Played", "Winner", "Loser"], fs = shape.rounds.map((_, i) => s.formats?.[i] ?? "game");
      const cash = (i, k) => {
        const v = (s.money ?? shape.rounds.map(r => r.money))[i][k]; if (!s.money) return h("td", { text: (shape.shares && v ? "≈ " : "") + num(v) }); const e = h("input", { value: String(v), class: "cash", spellcheck: false });
        e.onchange = () => { const n = Number(e.value.replace(/[.,\s£]/g, "")); if (!Number.isInteger(n) || n < 0 || n > 20e6) { e.value = String(state(c).money[i][k]); return d.say(T("{0}: write a whole number from {1} to {2}.", T("Prize Money"), num(0), num(20e6)), true); } const m = state(c).money.map(x => x.slice()); m[i][k] = n; e.value = String(n); put(c, { money: m }); }; return h("td", {}, e);
      };
      const how = (r, i) => { const q = h("select", {}, ...r.formats.map(f => h("option", { value: f, text: f === "game" ? T("As In The Game ({0})", T(FORMATS[r.game])) : T(FORMATS[f]) }))); q.value = fs[i]; q.onchange = () => { const now = shape.rounds.map((_, j) => state(c).formats?.[j] ?? "game"); now[i] = q.value; put(c, { formats: now }); }; return q; };
      box.replaceChildren(h("div", { class: "dlgform" }, ...rows), h("table", { class: "cups" }, h("thead", {}, h("tr", {}, ...head.map(t => h("th", { text: T(t) })))), h("tbody", {}, ...shape.rounds.map((r, i) => h("tr", {}, h("td", { text: LAST[r.round] ? T(LAST[r.round]) : T("Round {0}", r.round) }), h("td", { text: num(r.clubs) }), h("td", {}, how(r, i)), cash(i, 0), cash(i, 1))))),
        c.groups ? h("p", { class: "note", text: T("This cup has groups too. They stay as they are; these are its other rounds.") }) : c.key === "EngAutoCup" ? h("p", { class: "note", text: T("This cup is played in two halves, north and south, each with these rounds. The final between the two winners stays as it is.") }) : "", h("div", {}, h("button", { text: T("Everything As In The Game"), onclick: () => { edits.set(c.key, {}); d.say(""); count(); draw(); } })));
    };
    nation.onchange = list; cup.onchange = draw;
    const d = dialog({ title: "Cups", big: true, ok: "Make The Change", flow: ["direct", 0], text: T("Choose a nation and a cup, and change its rounds or its prize money. You can change many cups before you press Make The Change."), more: T("A round shows only what fits in its dates, and every choice here was played in the game.\nThe other cups of Europe cannot change.\nOnly the game exe changes, and Undo brings it back."), body: h("div", { class: "swapbox" }, cwc ? h("div", { class: "card" }, h("label", { class: "nocap oldhead" }, cwc, h("b", { text: T("European Cups Of The Time") })), h("p", { class: "note", text: T("The Cup Winners' Cup is played until 1998-99, and its first season has the clubs that really played. In games that start up to 1996-97 the Champions Cup has only the champions and the holder, and the UEFA Cup the clubs behind them. All rounds are knockout.") })) : "", sam ? h("div", { class: "card" }, h("label", { class: "nocap oldhead" }, sam, h("b", { text: T("South American Cups Of The Time") })), h("p", { class: "note", text: T("The Supercopa is played from 1988 to 1997 between all the clubs that have won the Copa Libertadores. The Copa CONMEBOL is played from 1992 to 1999 between 16 clubs that finished behind those of the Copa Libertadores, and its first season has the clubs that really played. The Copa Mercosur and the Copa Merconorte begin in 1998, not before. These cups are played when a league of their continent is chosen in the game.") })) : "", h("div", { class: "oldbar" }, h("span", { text: T("Nation") }), nation, h("span", { text: T("Cup") }), cup), box, foot),
      run: async () => {
        const todo = l.filter(c => !same(c)), other = cwc && cwc.checked !== europe.on, american = sam && sam.checked !== south.on; if (!todo.length && !other && !american) throw new Error(T("Nothing is different: change something in a cup first.")); const names = short([...(other ? [T("European Cups Of The Time")] : []), ...(american ? [T("South American Cups Of The Time")] : []), ...todo.map(c => c.name)]);
        if (other) await APP.write(T("European Cups Of The Time"), "cwcApply", cwc.checked); if (american) await APP.write(T("South American Cups Of The Time"), "southamApply", sam.checked); if (todo.length) await APP.write(short(todo.map(c => c.name)), "cupsApply", todo.map(c => ({ key: c.key, state: state(c) }))); await APP.refresh(); msg(T("The cups are ready for the game exe.")); exeNext("The Cups Are Ready", T("Changed: {0}.", names), "direct"); return true;
      } }); if (nations.includes("England")) nation.value = "England"; list();
  });
  // ---------------------------------------------------------------- Time Machine
  /** the start year that belongs to a season: it goes in with it */
  const startLine = year => h("p", { class: "startyear" }, h("b", { text: T("Start Year: {0}", year) }), h("span", { class: "tag ok", text: T("Recommended") }), h("span", { class: "note", text: T("It is set together with the season, also in the new exe.") }));
  /** the seasons as small buttons, one row for each decade, and below them only the season that is chosen. value() = its choice, null when none can be done */
  UI.seasonPicker = function (list, first, note) {
    let now = list.find(c => !c.why && c.year === first) ?? list.find(c => !c.why) ?? null; const about = h("div", { class: "seasonabout", "aria-live": "polite" }), marks = [], decades = new Map();
    for (const c of list) { const d = Math.floor(c.year / 10) * 10; if (!decades.has(d)) decades.set(d, []); decades.get(d).push(c); }
    const show = () => { for (const m of marks) { const on = m.c === now; m.b.classList.toggle("on", on); m.b.setAttribute("aria-pressed", on); }
      const c = now ?? list[0]; about.replaceChildren(...(c ? [h("b", { text: T("Season {0}", c.season) }), h("p", { class: "note", text: c.why ? say(c.why) : T("With all their clubs of that season: {0}", c.nations.map(T).join(", ")) }),
        ...(c.why ? [] : [startLine(c.year)]), ...(!c.why && note ? [note(c)] : [])] : [])); };
    const button = c => { const b = h("button", { type: "button", class: "season", text: c.season, disabled: !!c.why, title: c.why ? say(c.why) : "", onclick: () => { now = c; show(); } }); marks.push({ c, b }); return b; };
    const el = h("div", {}, h("div", { class: "seasons" }, ...[...decades].flatMap(([d, l]) => [h("span", { class: "decade", text: T("{0}s", d) }), h("div", { class: "seasonrow" }, ...l.map(button))])), about); show(); return { el, value: () => now };
  };
  /** what to choose for the Time Machine: the season and the source of its people. args() = the choice, for the page and for the window */
  async function timeForm(year) {
    const l = can(await call("timeMachineChoices", st.dir)), pick = UI.seasonPicker(l, typeof year === "number" ? year : store.get("timeSeason", 0));
    const fill = h("input", { type: "checkbox", checked: true }), cwc = h("input", { type: "checkbox", checked: true }), sam = h("input", { type: "checkbox", checked: true });
    // where the real players come from: the pool, the old databases that the user has, or nowhere. The choice of the last time stays
    let found = [], from = "none"; const KEY = "oldDatabases", FROM = [["pool", "CM Players And Staff Pool", "Players, managers and staff of the season go to their clubs. This is the easiest: it needs one file."], ["old", "Old Databases", "Such as CM 77-78 or CM 84-85, if you have them unzipped in a folder. Players only."], ["none", "Without Real Players", "The players stay those of 2001, with their dates moved back to the season."]];
    const info = { pool: h("p", { class: "note nocap" }), old: h("p", { class: "note nocap" }) }, listed = h("details", { style: "display: none" }), marks = {};
    const mark = v => { from = v; marks[v].checked = true; }, poolFile = () => store.get("poolFile", ""), showPool = () => { info.pool.textContent = poolFile() ? T("File: {0}", poolFile()) : T("No pool file is chosen yet."); };
    const show = root => {
      const good = found.filter(d => !d.why); listed.style.display = found.length ? "" : "none"; listed.replaceChildren(h("summary", { text: T("Old Databases") + ` (${num(good.length)})` }), h("p", { class: "note", style: "white-space: pre-line", text: found.map(d => `${d.name}: ${d.why ? say(d.why) : T("season {0}, {1} people, {2} lines of careers", d.year + "-" + String((d.year + 1) % 100).padStart(2, "0"), num(d.people), num(d.careers))}`).join("\n") }));
      info.old.textContent = !root ? T("No folder is chosen yet.") : good.length ? T("{0} old databases found in {1}.", num(good.length), root) : T("No old database was found in {0}.", root);
    };
    const look = async root => { const l = await call("findOldDatabases", root); found = l; localStorage.setItem(KEY, root); show(root); };
    const choose = { pool: h("button", { text: T("Choose Pool File…"), onclick: guard(async () => { const f = await window.cm.pickOpen(T("Pool File"), [{ name: "CM Players And Staff Pool", extensions: ["cmpool"] }]); if (f) { await UI.call("poolInfo", f); if (!APP.poolOpen()) await UI.call("poolClose"); store.set("poolFile", f); showPool(); mark("pool"); } }) }), old: h("button", { text: T("Choose Folder…"), onclick: guard(async () => { const d = await window.cm.pickFolder(T("Folder With The Old Databases"), localStorage.getItem(KEY) || undefined); if (d) { await look(d); mark("old"); } }) }) };
    const sources = FROM.map(([v, name, line]) => h("div", { class: "source" }, h("label", { class: "nocap oldhead" }, marks[v] = h("input", { type: "radio", name: "people", onchange: () => { from = v; store.set("timePeople", v); } }), h("b", { text: T(name) }), choose[v]), h("p", { class: "note", text: T(line) }), info[v], v === "old" ? listed : null));
    showPool(); show(""); if (localStorage.getItem(KEY)) try { await look(localStorage.getItem(KEY)); } catch { found = []; show(""); }   // the folder of the last time may be gone
    const last = store.get("timePeople", ""); mark(last && (last !== "pool" || poolFile()) ? last : poolFile() ? "pool" : found.length ? "old" : "none");
    const el = h("div", {}, pick.el, h("label", { class: "nocap oldhead", style: "margin-top: 14px" }, fill, T("Fill Clubs That Have Too Few People")), h("p", { class: "note", text: T("Clubs with fewer than 18 players get new ones with made-up names.") }),
        h("label", { class: "nocap oldhead", style: "margin-top: 14px" }, cwc, T("European Cups Of The Time")), h("p", { class: "note", text: T("The Cup Winners' Cup is played until 1998-99, and its first season has the clubs that really played. In games that start up to 1996-97 the Champions Cup has only the champions and the holder, and the UEFA Cup the clubs behind them. All rounds are knockout.") }),
        h("label", { class: "nocap oldhead", style: "margin-top: 14px" }, sam, T("South American Cups Of The Time")), h("p", { class: "note", text: T("The Supercopa is played from 1988 to 1997 between all the clubs that have won the Copa Libertadores. The Copa CONMEBOL is played from 1992 to 1999 between 16 clubs that finished behind those of the Copa Libertadores, and its first season has the clubs that really played. The Copa Mercosur and the Copa Merconorte begin in 1998, not before. These cups are played when a league of their continent is chosen in the game.") }),
        h("div", { class: "card", style: "margin-top: 14px" }, h("h3", { text: T("Real Players") }), ...sources));
    const args = () => { const t = pick.value(); if (!t) throw new Error(T("This database cannot go to an earlier season.")); store.set("timeSeason", t.year); const good = found.filter(d => !d.why); if (from === "pool" && !poolFile()) throw new Error(T("Choose the pool file first, or another source of players.")); if (from === "old" && !good.length) throw new Error(T("Choose the folder with the old databases first, or another source of players."));
        const a = { year: t.year, fill: fill.checked, cwc: cwc.checked, southam: sam.checked, ...(from === "pool" ? { pool: poolFile() } : from === "old" ? { players: good } : {}) }; return a; };
    return { el, args, can: !!pick.value() };
  }
  const TIME = "Takes the whole database back to an earlier season. Use it on the original database, before other changes. Next you see what changes (one or two minutes).", TIME_MORE = "It brings the nations of that time, the clubs with their old names in their divisions, the names of the leagues and awards, the winners up to then and the clubs of the European cups. The competitions between countries have the names of the time, such as Inter-Cities Fairs Cup and Champions Cup, and get their later names while you play.\nUndo brings everything back in one step.";
  A.timeMachine = guard(async year => {
    if (typeof year !== "number" && window.NX) return window.NX.go("time");   // the menu and the first page open the page; the guide has its season already
    if (!(await ready())) return; const f = await timeForm(year);
    dialog({ title: "Time Machine", big: true, ok: "Show What Changes…", flow: ["look", 0], text: T(TIME), more: T(TIME_MORE), body: f.el, run: async () => { const a = f.args(), p = await call("previewTimeMachine", st.dir, a); setTimeout(() => timePlan(a, p)); return true; } });
  });
  /** the page on the left */
  let timeNo = 0;
  UI.timePage = async box => {
    const no = ++timeNo, dir = st.dir; box.replaceChildren(h("h2", { text: T("Time Machine") }), h("p", { class: "note", text: T(TIME) }), h("p", { class: "note", text: T("Looking at the database…") }));
    const f = await timeForm(); if (no !== timeNo || dir !== st.dir) return;
    const prog = h("div"), go = h("button", { class: "primary", text: T("Show What Changes…"), disabled: !f.can, onclick: guard(async () => { const a = f.args(); go.disabled = true; try { const p = await window.NX.track(prog, T("Time Machine"), null, () => call("previewTimeMachine", dir, a)); timePlan(a, p); } catch (e) { if (!e.cancelled) throw e; } finally { go.disabled = false; } }) });
    box.replaceChildren(h("h2", { text: T("Time Machine") }), h("p", { class: "note", text: T(TIME) }), f.el, h("p", { class: "note", style: "white-space: pre-line", text: T(TIME_MORE) }), h("div", { class: "btns" }, go), prog);
  };
  function timePlan(a, p) {
    const pairs = (title, l) => (l.length ? h("details", {}, h("summary", { text: `${T(title)} (${num(l.length)})` }), h("div", { class: "swapnames" }, ...l.flatMap(x => [h("span", { text: x.from || "-" }), h("span", { text: x.to })]))) : null);
    const lines = (title, l) => (l.length ? h("details", {}, h("summary", { text: `${T(title)} (${num(l.length)})` }), h("p", { class: "note", text: l.join("\n"), style: "white-space: pre-line" })) : null);
    const nations = [...new Set(p.divisions.map(d => d.nation))];
    dialog({ title: "Time Machine", big: true, ok: "Make The Change", flow: ["look", 1], text: T("This is what changes. Nothing is written until you press the blue button, and Undo brings it back."),
      body: h("div", { class: "swapbox" }, h("div", { class: "card" }, h("h3", { text: T("Season {0}", p.season) }), startLine(a.year), ...p.notes.map(n => h("p", { class: "note", text: say(n) })),
        pairs("Nations With Another Name", p.nations), pairs("Clubs With Another Name", p.clubs), pairs("Competitions With Another Name", p.competitions), lines("New Clubs", p.added), lines("Old Clubs That Play Again", p.woken),
        lines("Last Winners", p.holders.map(x => `${x.name}: ${x.text}`)), lines("Clubs In Europe", p.europe.map(x => `${x.nation}: ${x.clubs.join(", ")}`)), lines("Changes Of The Game Exe", p.exe.map(say))),
        p.real ? h("div", { class: "card" }, h("h3", { text: T("Real Players") }), h("p", { class: "note", text: T("From: {0}. The squads are the work of the people who made these databases.", p.real.sources.map(x => T(x.name)).join(", ")) }),
          ...p.real.divisions.map(d => h("details", {}, h("summary", { text: `${T(d.nation)}, ${d.name}: ` + T("{0} of {1} clubs with 11 real players or more", num(d.clubs.filter(c => c.real + c.estimate >= 11).length), num(d.clubs.length)) }),
            UI.table([{ label: "Club", get: c => c.club }, ...(p.real.staff ? [{ label: "Manager", get: c => c.manager ?? T("Made Up") }] : []), { label: "Known", get: c => c.real, right: true }, { label: "Estimate", get: c => c.estimate, right: true }, { label: "Made Up", get: c => c.madeUp, right: true }], d.clubs, {})))) : null,
        ...nations.map(n => h("div", { class: "swapside" }, h("h2", { text: T(n) }), h("div", { class: "swapcols" }, ...p.divisions.filter(d => d.nation === n).map(d => clubList(d.name, d.clubs)))))),
      run: async () => {
        await APP.write(p.season, "timeMachineApply", a); APP.forget(); await APP.refresh(); msg(T("The database is in season {0}.", p.season));
        exeNext("The Time Machine Is Ready", T("The database is in season {0}.", p.season) + " " + T("The new exe starts in {0}, so nothing else is needed.", a.year)); return true;
      } });
  }
  A.oldClubs = guard(async () => {
    if (!(await ready())) return; const all = await call("clubsWithoutNation", st.dir); if (!all.length) return dialog({ title: "Clubs Without A Nation", text: T("Every club of this database has a nation.") });
    const WHY = { titles: "Its Titles", stadium: "Its Stadium", people: "Its Players", "": "" }, marks = new Set(), chosen = new Map(), box = h("div", { class: "oldclubs" }), q = h("input", { placeholder: T("Search…"), spellcheck: false }), kind = h("select", {}, ...[["titles", T("With Titles")], ["known", T("With A Suggested Nation")], ["all", T("All")]].map(([v, t]) => h("option", { value: v, text: t }))), nation = UI.pick("nation", "", { placeholder: T("The Suggested One") }), foot = h("p", { class: "note" });
    const plain = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(), key = new Map(all.map(c => [c, plain(c.name + " " + c.nation)])), of = c => chosen.get(c) ?? c.nation, count = () => { foot.textContent = T("{0} of {1} clubs ticked", num(marks.size), num(all.length)); };
    const draw = () => { const t = plain(q.value.trim()), rows = all.filter(c => (t ? key.get(c).includes(t) : kind.value === "all" || (kind.value === "titles" ? c.titles > 0 : !!c.nation))); box.replaceChildren(UI.table([{ label: "Club", get: c => c.name }, { label: "Nation", get: c => of(c) || "-" }, { label: "What Says So", get: c => (chosen.has(c) ? T("You") : T(WHY[c.why])) }, { label: "Titles", get: c => c.titles || "", right: true }, { label: "Last", get: c => c.last }, { label: "Similar Club", get: c => c.like }], rows, { marks, onmark: count })); count(); };
    let timer = null; q.oninput = () => { clearTimeout(timer); timer = setTimeout(draw, 150); }; kind.onchange = draw;
    const d = dialog({ title: "Clubs Without A Nation", big: true, ok: "Give Them Their Nation", text: T("Tick old clubs and give them a nation: they play again. The nation that the database suggests is there already."), more: T("The database keeps these clubs only for its lists of winners and careers. With a nation they play in friendly matches, in the transfer market and, as holders of a title, in the cups.\nThey get no division, because most leagues need a fixed number of clubs."),
      body: h("div", { class: "swapbox" }, h("div", { class: "oldbar" }, q, kind, h("span", { text: T("Nation For The Ticked Clubs") }), nation, h("button", { text: T("Set"), onclick: () => { const v = nation.input.dataset.value; if (!marks.size) return d.say(T("Tick at least one club."), true); marks.forEach(c => (v ? chosen.set(c, v) : chosen.delete(c))); d.say(""); draw(); } })), box, foot),
      run: async () => {
        if (!marks.size) throw new Error(T("Tick at least one club.")); const none = [...marks].filter(c => !of(c)); if (none.length) throw new Error(T("Choose a nation for: {0}", none.slice(0, 8).map(c => c.name).join(", ") + (none.length > 8 ? "…" : "")));
        const list = [...marks].map(c => ({ club: c.id, nation: of(c) })), r = await APP.write(marks.size === 1 ? [...marks][0].name : T("{0} clubs", marks.size), "wakeClubs", list); await APP.refresh(); msg(r.notes.map(say).join(" ") + " " + T("To give the new clubs players and staff of their own: Tools > Fill Clubs With People.")); return true;
      } }); draw(); q.focus();
  });

  // ---------------------------------------------------------------- Import History, Move Dates
  const more = (title, l) => (l.length ? h("details", {}, h("summary", { text: `${T(title)} (${num(l.length)})` }), h("p", { class: "note", text: l.join(", ") })) : null);
  A.importHistory = guard(async () => {
    if (!(await ready())) return; const box = h("p", { class: "note" }), last = store.get("historyFile");
    dialog({ title: "Import History", ok: "Show What Changes…", text: T("Winners, second and third places and awards of past seasons. CM Database Builder has hundreds that the original database lacks, up to 2001. Or take them from an Excel or CSV file: Make Import File gives you an empty one. Next you see what changes."), more: T("Places that are empty are filled in and seasons that are missing are added.\nClubs are found by name. People who are not in the database go in as names only."),
      fields: [{ key: "from", label: "Take Them From", type: "select", options: [["own", T("CM Database Builder (Up To 2001)")], ["file", T("A File")]], value: last ? "file" : "own" }, { key: "file", label: "File", type: "path", filters: XF, value: last || "", show: v => v.from === "file" }, { key: "what", label: "What To Import", type: "select", options: [["all", T("Competitions And Awards")], ["comps", T("Competitions Only")], ["awards", T("Awards Only")]] },
        { key: "start", label: "The Game Starts In (Year)", placeholder: T("Empty: The Last Holders Stay") }, { key: "correct", label: "Correct Wrong Winners Too", type: "check", value: true }, { key: "checked", label: "Only Rows Marked As Checked", type: "check" }],
      onchange: v => { box.textContent = v.start.trim() ? T("Everything after the last season before the start goes, so the winners of that season are the holders of the Super Cups. Give the same year in CM Start Year, and there keep the years of the competition history.") : T("The newest winner of every competition stays as it is, because the Super Cups and the European cups take their clubs from it. Later years of the file are left out."); }, body: box,
      buttons: [{ label: "Make Import File…", run: async () => A.template("history") }],
      run: async v => {
        const own = v.from !== "file"; if (own) v.file = "*winners2001"; else { if (!v.file) throw new Error(T("Choose a file.")); store.set("historyFile", v.file); } const a = { correct: v.correct === "1", onlyChecked: v.checked === "1", competitions: v.what !== "awards", awards: v.what !== "comps" }; if (v.start.trim()) a.start = int(v.start, 1900, 2100, "The Game Starts In (Year)");
        const p = await call("previewHistory", st.dir, v.file, a); if (!p.lines.length) return T("Nothing to do: the database has all of them."); setTimeout(() => historyPlan(v.file, a, p)); return true;
      } });
  });
  function historyPlan(file, a, p) {
    const holders = p.holders.map(x => T("{0}: {1} ({2}) is not in the database. Last holder: {3}", x.competition, x.wanted, x.year, x.instead || "-")), n = k => r => r[k] || "";
    dialog({ title: "Import History", big: true, ok: "Import", text: [T("Seasons added: {0} · Filled in: {1} · Corrected: {2} · Removed: {3}", num(p.added), num(p.filled), num(p.corrected), num(p.removed)), p.people + p.linked ? T("People in awards: {0} are in the database, {1} go in as names.", num(p.linked), num(p.people)) : ""].filter(Boolean).join("\n"),
      body: h("div", { class: "swapbox" }, warnText([...p.notes, ...holders]),
        UI.table([{ label: "Competition Or Award", get: r => r.name }, { label: "Added", get: n("added"), right: true }, { label: "Filled In", get: n("filled"), right: true }, { label: "Corrected", get: n("corrected"), right: true }, { label: "Removed", get: n("removed"), right: true }, { label: "How A Season Is Stored", get: r => r.stored }, { label: "Last Holder Now", get: r => r.before }, { label: "Last Holder After", get: r => (r.changed ? r.after : T("The Same")) }], p.lines),
        more("Clubs And Teams That Are Not In The Database: Their Seasons Are Left Out", p.missing.map(x => `${x.name} (${x.competition}, ${x.rows})`)), more("Competitions That Do Not Match The File: Nothing Is Taken", p.skipped), more("Names In The File That The Database Does Not Have", p.unknown)),
      run: async () => { const r = await APP.write(file === "*winners2001" ? T("CM Database Builder (Up To 2001)") : file.split(/[\\/]/).pop(), "importHistory", file, a); await APP.refresh(); msg(r.notes.map(say)[0]); return true; } });
  }
  const DATES = [["clubcomps", "Club Competitions"], ["nationcomps", "National Competitions"], ["awards", "Awards"], ["births", "Dates Of Birth"], ["contracts", "Contracts"], ["careers", "Career Histories"]], isComp = k => /^(clubcomps|nationcomps|awards)$/.test(k);
  A.moveDates = guard(async () => {
    if (!(await ready())) return; const club = st.tab === "clubs" && st.rec ? APP.kind().nameOf(st.rec) : "", nation = st.tab === "nation" && st.rec ? APP.kind().nameOf(st.rec) : "", scope = club ? "club" : nation ? "nation" : "all";
    const shown = (k, s) => (s === "all" || s === "nation" ? true : s === "club" ? !isComp(k) : false);
    dialog({ title: "Move Dates", ok: "Show What Changes…", text: T("Moves many dates forward or back by whole years. The day and the month stay the same. Next you see what changes."),
      fields: [{ key: "scope", label: "Whose Dates", type: "select", value: scope, options: [["all", T("The Whole Database")], ["nation", T("One Nation")], ["club", T("The People Of One Club")], ["one", T("One Competition Or Award")]] },
        { key: "nation", label: "Nation", type: "pick", kind: "nation", value: nation, show: v => v.scope === "nation" }, { key: "club", label: "Club", type: "pick", kind: "club", value: club, show: v => v.scope === "club" }, { key: "one", label: "Competition Or Award", type: "pick", kind: "history", show: v => v.scope === "one" },
        ...DATES.map(([k, l]) => ({ key: k, label: l, type: "check", show: v => shown(k, v.scope) })), { key: "years", label: "Years (For Example -21 Or 3)" }],
      run: async v => {
        const s = v.scope, a = { years: int(v.years.replace(/^\+/, "").replace("−", "-"), -150, 150, "Years"), scope: s, what: s === "one" ? DATES.filter(x => isComp(x[0])).map(x => x[0]) : DATES.filter(([k]) => shown(k, s) && v[k] === "1").map(x => x[0]), name: s === "all" ? "" : v[s] };
        const p = await call("previewMoveDates", st.dir, a); setTimeout(() => datesPlan(a, p)); return true;
      } });
  });
  function datesPlan(a, p) {
    const by = (a.years > 0 ? "+" : "") + a.years, who = a.name || T("The Whole Database");
    dialog({ title: "Move Dates", big: true, ok: "Move", text: T("{0}: {1} years", who, by), body: h("div", { class: "swapbox" }, warnText(p.warnings),
      UI.table([{ label: "What", get: r => T(DATES.find(x => x[0] === r.what)[1]) }, { label: "Records", get: r => r.count, right: true }, { label: "Years Now", get: r => r.before }, { label: "Years After", get: r => r.after }, { label: "For Example", get: r => r.examples.slice(0, 3).map(x => `${x.name}: ${x.before} → ${x.after}`).join(", ") }], p.parts.filter(x => x.count))),
      run: async () => { const r = await APP.write(`${who} ${by}`, "moveDates", a); await APP.refresh(); msg(r.notes.map(say).join(" ")); return true; } });
  }

  // ---------------------------------------------------------------- the game exe
  A.newExe = guard(async () => {
    if (window.NX.isDraft(st.dir)) { Object.assign(window.NX.wiz, { step: 3, start: false }); return void window.NX.go("make"); }
    if (!(await ready())) return; const s = await call("exeSettings", st.dir), KN = { nation: "Nation", club: "Club", comp: "Competition", award: "Award", colour: "Colour", continent: "Continent" };
    const list = [...s.renames.map(r => ({ a: T(KN[r.kind] ?? r.kind), b: r.from, c: r.to })), ...s.patches.map(p => ({ a: T(p.id === "start-year" ? "Start Year" : /^swap/.test(p.id) ? "Swap" : /^(league|free)-size/.test(p.id) ? "League Sizes" : /^places:/.test(p.id) ? "Promotion And Relegation" : /^cup(-filling)?:/.test(p.id) ? "Cups" : /^time-machine/.test(p.id) ? "Time Machine" : /^(south-american-cups|no-empty-winners)$/.test(p.id) ? "Cups" : p.id === "competition-names" ? "Competition" : "European Cups"), b: say(p.note), c: "" }))];
    dialog({ title: "Make Game Exe", big: list.length > 0, flow: list.length ? [lastFlow, lastFlow === "look" ? 2 : 1] : null, text: T(list.length ? "Press Make Exe. The new exe has all the changes of the list below, and you start the game with it. The original cm0102.exe does not change." : "You do not need it now: this database plays with the original cm0102.exe."), more: list.length ? T("The game looks for nations, clubs and competitions by name, and the rules of its leagues are in the exe. That is why such changes need a new one.\nThe new exe goes next to the Data folder. Make it again after more changes.") : "",
      body: list.length ? UI.table([{ label: "What", get: r => r.a }, { label: "Original Name", get: r => r.b }, { label: "New Name", get: r => r.c }], list) : null, fields: [{ key: "exe", label: "Name Of The New Exe", value: s.exe || "My Game.exe" }, { key: "base", label: "Original cm0102.exe (3.9.68)", type: "path", filters: EXE, value: s.base }], ok: "Make Exe",
      run: async v => { const r = await callAs("", "nxMakeExe", st.dir, v.exe, v.base || undefined); await APP.state(); if (st.state && !st.state.pending) setTimeout(() => A.play(), 60); return [T("Ready: {0}", r.file), r.carried.length ? T("Your patches are in the new exe too: {0}.", r.carried.join(", ")) : "", r.lost.length ? T("These could not go into the new exe: {0}. CM Patch Manager can put them in.", r.lost.join(", ")) : "", notes(r.notes.filter(n => !/^\w+ ".*" (?:→|->) ".*"/.test(n)))].filter(Boolean).join("\n"); } });
  });

  // ---------------------------------------------------------------- checks
  A.check = () => window.NX.go("fix");

  // ---------------------------------------------------------------- help
  A.keys = () => { const L = [["F1", "What Do You Want To Do?"], ["Ctrl+S", "Save Changes"], ["Ctrl+F", "Search"], ["Ctrl+L", "Filter"], ["Ctrl+Q", "Clear Filter"], ["↑ ↓", "Next And Previous Record"], ["A - Z", "Go To The Names That Start With These Letters"], ["Ctrl+Click, Shift+Click", "Select Many People"], ["Ctrl+A", "Select Everybody In The List"], ["Ctrl+M", "Change Many People"], ["Delete", "Delete"], ["Ctrl+Z, Ctrl+Y", "Undo, Redo"], ["Alt+←, Alt+→", "Back, Forward"], ["Ctrl+Shift+N", "New Record"], ["Ctrl+Shift+C, Ctrl+Shift+V", "Copy And Paste Attributes"], ["Ctrl+I, Ctrl+E", "Import, Export"], ["F6, F7, F9", "Leagues, Validate Database, Make Game Exe"]]; dialog({ title: "Keyboard Shortcuts", body: h("div", { class: "keys" }, ...L.flatMap(([k, t]) => [h("span", {}, ...k.split(", ").flatMap((x, i) => [i ? " " : "", h("kbd", { text: x })])), h("span", { text: T(t) })])) }); };
  A.about = async () => { const url = "https://github.com/Executor21/CM-Database-Builder"; dialog({ title: "About CM Database Builder", body: h("div", { class: "about" }, h("img", { src: "icon.png", alt: "" }), h("div", {}, h("p", {}, h("b", { text: "CM Database Builder " + String(await window.cm.version()).split(".").slice(0, 2).join(".") })), h("p", { text: T("Builds databases for Championship Manager 01/02: nations, clubs, players, staff, stadiums and competitions, with names of your own and one game exe that knows them.") }), h("p", { text: T("This program is open source:") + " " }, h("button", { class: "link", text: url, onclick: () => window.cm.url(url) })), h("p", { text: T("Parts of CM 01-02 Bosman Edition (maxevans60): PolyForm Noncommercial, not for sale.") }),
    h("p", { class: "note", text: T("Swap Nation stands on the research of Saturn, hodgy, Alan_v2 and Footballer (champman0102 forum), CM0102 Rust by Lucas Pacheco and the function map by maxevans60. Promotion, relegation and cups stand on that map and on CM 01/02 Bosman Edition by maxevans60. The ideas of a nation and league swapper come from Flex 2 and the JL Collection by John Locke.") }), h("p", { class: "note", text: T("The patches come from CM0102Patcher by Nick, with work by Tapani, Saturn, xeno, John Locke and MadScientist, and from agevak, melanzalko and others of the champman0102.co.uk community.") }), h("p", { text: "© 2026 Executor21" }))) }); };

  const turn = n => { const i = APP.tabs.indexOf(st.tab); APP.goTab(APP.tabs[(i + n + APP.tabs.length) % APP.tabs.length]).catch(fail); };
  A.nextTab = () => turn(1); A.prevTab = () => turn(-1);
  /** the page of the pool is open: true = it did the menu item itself. The other items leave the page first; the help and the views work above it */
  function poolMenu(a) {
    if (/^(undo|redo|save|find|newItem)$/.test(a)) { APP.poolKeys(a); return true; } if (/^(about|keys|pool)$/.test(a)) return a === "pool"; if (a.startsWith("lang:")) { APP.poolLang(a.slice(5)).catch(fail); return true; }
    APP.poolClose().then(ok => { if (ok) menuItem(a); }, fail); return true;
  }
  const menuItem = a => { if (a.startsWith("theme:")) return APP.setTheme(a.slice(6)); if (UI.dialogOpen()) return; if (APP.poolOpen() && poolMenu(a)) return; const i = a.indexOf(":"), k = i > 0 ? a.slice(0, i) : a, v = a.slice(i + 1); if (st.home && st.dir && /^(find|filter|conditions|resetFilter|newItem|deleteItem|bulk|copyAttr|pasteAttr|export)$/.test(a)) { APP.home(false); if (/^(deleteItem|bulk|copyAttr|pasteAttr)$/.test(a)) return msg(T("Choose a record of the list first."), true); } if (k === "tab") needDb() && APP.goTab(v).catch(fail); else if (k === "lang") APP.setLang(v).catch(fail); else if (k === "recent") APP.openDb(v).catch(fail); else A[a]?.(); };
  APP.menuItem = menuItem;
})();
