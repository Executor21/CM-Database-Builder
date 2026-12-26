// What each tab lists, shows and saves.
(function () {
  "use strict";
  const UI = window.UI, APP = window.APP, { T, h, call, num, plain, idIn } = UI, K = APP.kinds, st = APP.st, norm = APP.norm;
  const JOBS = [["0", "No Job"], ["1", "Chairman"], ["2", "Director"], ["3", "Managing Director"], ["4", "Director Of Football"], ["5", "Manager"], ["6", "Assistant Manager"], ["7", "Reserve Manager"], ["8", "Coach"], ["9", "Scout"], ["10", "Physio"], ["11", "Player"], ["12", "Player/Manager"], ["13", "Player/Assistant Manager"], ["14", "Player/Reserve Manager"], ["15", "Player/Coach"], ["17", "Journalist / Media"]];
  const POS = [["gk", "Goalkeeper"], ["sw", "Sweeper"], ["d", "Defender"], ["dm", "Defensive Midfielder"], ["wb", "Wing Back"], ["m", "Midfielder"], ["am", "Attacking Midfielder"], ["st", "Striker"]], SIDES = [["right", "Right Side"], ["left", "Left Side"], ["centre", "Centre"]];
  const YN = [["0", "No"], ["1", "Yes"]]; const isP = j => j >= 11 && j <= 15, isNp = j => (j >= 1 && j <= 10) || (j >= 12 && j <= 17);
  Object.assign(APP, { JOBS, POS, SIDES });
  const NAMES = { ca: "Current Ability", pa: "Potential Ability", home_rep: "Home Reputation", current_rep: "Current Reputation", world_rep: "World Reputation", freekicks: "Free Kicks", importantmatches: "Important Matches", injuryproneness: "Injury Proneness", leftfoot: "Left Foot", rightfoot: "Right Foot", longshots: "Long Shots", naturalfitness: "Natural Fitness", oneonones: "One On Ones", throwins: "Throw Ins", workrate: "Work Rate",
    coaching_gks: "Coaching Goalkeepers", coaching_technique: "Coaching Technique", free_roles: "Free Roles", judging_potential: "Judging Potential", man_handling: "Man Handling", marking_np: "Marking", squad_number: "Squad Number", fr: "Free Role", year_of_birth: "Year Of Birth", club_job: "Job", nation1: "Nation", nation2: "Second Nation", contract_start: "Joined", contract_end: "Contract Ends", goals: "International Goals", formation_preferred: "Preferred Formation" };
  for (const [k, l] of [...POS, ...SIDES]) NAMES[k] = l;
  APP.fieldName = n => NAMES[n] ?? n.replace(/_/g, " ").replace(/\b[a-z]/g, c => c.toUpperCase());
  const label = APP.fieldName;
  const byText = (rows, f) => { const q = norm(f.text); return q ? rows.filter(r => norm(r.name).includes(q) || String(r.id) === q.replace("#", "")) : rows; };
  const ofNation = (rows, f) => (f.nation ? rows.filter(r => r.nation === f.nation) : rows);
  const NATION = () => [{ key: "nation", type: "pick", kind: "nation", label: "Nation" }];
  const openBtn = (p, id) => APP.go("staff", id).catch(APP.fail);
  /** a name changed: the record is renamed everywhere (cfg files too) and the exe gets the name when it is made */
  const rename = async (o, from, ch, key, shortKey, all) => {
    if (!(key in ch)) return []; const to = String(ch[key]).trim(); delete ch[key]; if (!to) throw new Error(T("The name cannot be empty."));
    if (shortKey && !(shortKey in ch) && String(all[shortKey] ?? "") === from && to.length <= 25) ch[shortKey] = to;
    const r = await APP.write(from + " → " + to, "renameKey", { ...o, from, to }); return r.pending ? [...r.notes, T("The game exe is made at the end, once for all names (Tools > Make Game Exe).")] : r.notes;
  };
  const rest = o => Object.keys(o).length > 0;

  // ================================================================ people
  const ABIL = ["ca", "pa", "home_rep", "current_rep", "world_rep"], TRAITS = ["adaptability", "ambition", "determination", "loyalty", "pressure", "professionalism", "sportsmanship", "temperament"], POSSET = new Set([...POS, ...SIDES].map(x => x[0]).concat("fr"));
  /** +1, -1 and Average for the 0-20 numbers of a card */
  function steps(card) {
    const ins = () => [...card.body.querySelectorAll("input")], put = (i, v) => { i.value = String(Math.max(0, Math.min(20, v))); i.dispatchEvent(new Event("input")); };
    card.buttons(h("button", { text: "+1", title: T("One More To Every Number"), onclick: () => ins().forEach(i => put(i, (Number(i.value) || 0) + 1)) }), h("button", { text: "−1", title: T("One Less From Every Number"), onclick: () => ins().forEach(i => put(i, (Number(i.value) || 0) - 1)) }),
      h("button", { text: T("All Average"), title: T("Every Number Becomes The Average"), onclick: () => { const a = ins(), m = Math.round(a.reduce((t, i) => t + (Number(i.value) || 0), 0) / a.length); a.forEach(i => put(i, m)); } }));
  }
  const attrs = (F, title, list, rec, meta, pre, o = {}) => { const c = F.card(title, { nums: true, wide: o.wide }); for (const n of list) { const m = meta.find(x => x.name === n); if (m) c.num(pre + n, label(n), rec[n], m.lo, m.hi); } if (o.steps) steps(c); return c; };
  K.staff = {
    title: "Person", two: true, multi: true, add: true, addLabel: "New Person…", conditions: true, del: false,
    page: (off, n, at) => call("staffPage", st.dir, APP.staffFilter(), off, n, "name", false, at),
    get: id => call("edGet", st.dir, id), nameOf: p => p.name,
    infoOf: p => [T((JOBS.find(j => j[0] === String(p.base.club_job)) ?? ["", ""])[1]), p.base.club || T("No Club"), p.base.nation1, T("Id {0}", p.staff_id)].filter(Boolean).join(" · "),
    buttons: p => [p.base.club && h("button", { text: T("Open Club"), onclick: () => APP.goer("club")(p.base.club) }), h("button", { text: T("Copy Attributes"), title: "Ctrl+Shift+C", onclick: () => APP.acts.copyAttr() }), st.copied && st.copied.id !== p.staff_id && h("button", { text: T("Paste Attributes…"), title: "Ctrl+Shift+V", onclick: () => APP.acts.pasteAttr() }), h("button", { text: T("Delete…"), onclick: () => APP.acts.deleteItem() })].filter(Boolean),
    filters: () => [{ key: "nation", type: "pick", kind: "nation", label: "Nation" }, { key: "club", type: "pick", kind: "club", label: "Club" }, { key: "division", type: "pick", kind: "comp", label: "Division" },
      ...(st.staffKind === "players" ? [{ key: "position", type: "select", label: "Position", options: POS }, { key: "side", type: "select", label: "Side", options: SIDES }] : [{ key: "job", type: "select", label: "Job", options: JOBS }]),
      { key: "Age", type: "range", label: "Age" }, { key: "Ca", type: "range", label: "Ability" }, { key: "Pa", type: "range", label: "Potential" }, { key: "endYear", label: "Contract Year" }, { key: "noClub", type: "check", label: "Only People Without A Club" }],
    pages: p => {
      const b = p.base, base = p.isPlayer ? p.player : p.nonplayer ?? b, meta = [...(p.meta.staff ?? []), ...p.meta.player];
      return [
        { label: "Person", draw(_, F) {
          const c = F.card("Name"); c.text("first_name", "First Name", b.first_name, { max: 50 }); c.text("second_name", "Second Name", b.second_name, { max: 50 }); c.text("common_name", "Common Name", b.common_name, { max: 50, note: "The name the game shows, when there is one" });
          const d = F.card("Birth And Nation"); d.text("dob", "Date Of Birth", b.dob, { placeholder: "1980-12-31" }); d.num("year_of_birth", "Year Of Birth", b.year_of_birth, 0, 2010); d.pick("nation1", "Nation", "nation", b.nation1); d.pick("nation2", "Second Nation", "nation", b.nation2);
          d.num("caps", "International Caps", b.caps, 0, 255); d.num("goals", "International Goals", b.goals, 0, 255);
          const k = F.card("Contract"); k.pick("club", "Club", "club", b.club); k.select("club_job", "Job", b.club_job, JOBS); k.text("contract_start", "Joined", b.contract_start, { placeholder: "2000-07-01" }); k.text("contract_end", "Contract Ends", b.contract_end, { placeholder: "2004-06-30" }); k.num("wage", "Wage A Year (£)", b.wage, 0, 2000000000); k.num("value", "Value (£)", b.value, 0, 2000000000);
          if (p.isPlayer) k.num("squad_number", "Squad Number", p.player.squad_number, 0, 99);
          attrs(F, "Personality (0-20)", TRAITS, b, TRAITS.map(name => ({ name, lo: 0, hi: 20 })), "", { steps: true });
        } },
        ...(p.isPlayer ? [{ label: "Ability And Positions", draw(_, F) {
          const a = attrs(F, "Ability", ABIL, p.player, p.meta.player, "players:"); a.note("Potential −1 and −2 mean a random potential, which the game picks when a new game starts. −2 gives a higher one than −1.");
          const c = attrs(F, "Positions And Sides (0-20)", [...POSSET], p.player, p.meta.player, "players:"); c.note("With 15 or more he plays there.");
        } }, { label: "Attributes", draw(_, F) { attrs(F, "Attributes (0-20)", p.meta.player.map(m => m.name).filter(n => !POSSET.has(n) && !ABIL.includes(n) && n !== "squad_number"), p.player, p.meta.player, "players:", { wide: true, steps: true }); } }] : []),
        ...(p.isNonPlayer ? [{ label: "Coaching", async draw(_, F) {
          const np = p.nonplayer; attrs(F, "Ability As Staff", ABIL, np, p.meta.nonplayer, "nonplayers:"); const f = F.card("Tactics"); f.num("nonplayers:formation_preferred", "Preferred Formation", np.formation_preferred, -1, 127); f.note("The number of the formation in the game, −1 for none.");
          attrs(F, "Attributes As Staff (0-20)", p.meta.nonplayer.map(m => m.name).filter(n => !ABIL.includes(n) && !/^pref_|^formation/.test(n)), np, p.meta.nonplayer, "nonplayers:", { wide: true, steps: true });
          const keys = ["pref_gk", "pref_sw", "pref_d", "pref_wb", "pref_dm", "pref_m", "pref_am", "pref_st"], who = await call("personNames", st.dir, keys.map(k => Number(np[k]))); F.alive();
          const m = F.card("Player He Likes In Each Position"); keys.forEach((k, i) => m.pick("model:" + k, label(k.slice(5)), "person", who[i]));
        } }] : []),
        { label: "Preferences", async draw(_, F) {
          const [x, nc] = await Promise.all([call("edPrefsGet", st.dir, p.staff_id), call("edNatContractGet", st.dir, p.staff_id)]); F.alive();
          const n = F.card("Contract With A National Team"); n.pick("nat:team", "National Team", "natteam", nc.team); n.select("nat:job", "Job", nc.job, JOBS.slice(0, 12));
          if (!x.has) return n.note("This person has no preferences record.");
          for (const [t, kd, from, k] of [["Favourite Clubs", "club", 0, "clubs"], ["Disliked Clubs", "club", 3, "clubs"], ["Favourite People", "person", 0, "staff"], ["Disliked People", "person", 3, "staff"]]) { const c = F.card(t); for (let i = 0; i < 3; i++) c.pick(`prefs:${k}:${from + i}`, kd === "club" ? T("Club {0}", i + 1) : T("Person {0}", i + 1), kd, x[k][from + i]); }
        } },
        ...(p.hasHistory ? [{ label: "History", draw(_, F) { const c = F.card("Career", { wide: true }); APP.grid(F, c, "history", [{ key: "year", label: "Year", w: 70 }, { key: "club", label: "Club", kind: "club" }, { key: "loan", label: "Loan", check: true }, { key: "apps", label: "Games", w: 70 }, { key: "goals", label: "Goals", w: 70 }], p.history, () => ({ year: 2001, club: "", loan: false, apps: 0, goals: 0 })); } }] : []),
      ];
    },
    save: async (p, ch, all) => {
      const id = p.staff_id, main = {}, pl = {}, np = {}, prefs = {}, nat = {}; let hist = null;
      for (const [k, v] of Object.entries(ch)) { const [a, b, c] = k.split(":"); if (a === "players") pl[b] = v; else if (a === "nonplayers") np[b] = v; else if (a === "model") np[b] = v ? String(idIn(v)) : "-1"; else if (a === "prefs") prefs[b + c] = v; else if (a === "nat") nat[b] = v; else if (k === "history") hist = v; else if (k === "squad_number") pl[k] = v; else main[k] = ["club", "nation2", "contract_start", "contract_end", "dob"].includes(k) && !String(v).trim() ? "none" : v; }
      if ("nation1" in main && !main.nation1) throw new Error(T("The nation cannot be empty."));
      let isPl = p.isPlayer, isN = p.isNonPlayer; const job = Number(main.club_job ?? p.base.club_job);
      if ("club_job" in main && job && (isP(job) !== isPl || isNp(job) !== isN)) {
        const lost = isPl && !isP(job) ? "The player attributes of this person will be deleted: the new job is not a player's job." : isN && !isNp(job) ? "The staff attributes of this person will be deleted: the new job is only a player's job." : "";
        if (lost && (await UI.ask("Change Job", T(lost), ["Change Job", "Cancel"], 0)) !== 0) throw new Error(T("Nothing was saved."));
        const r = await APP.callSave("edConvert", id, job); isPl = r.isPlayer; isN = r.isNonPlayer; delete main.club_job; if (!(st.staffKind === "players" ? isPl : isN)) { st.staffKind = isPl ? "players" : "nonplayers"; st.filters.staff = {}; APP.head(); }
      }
      const edits = [], one = isPl ? "players" : "nonplayers"; if (isPl && rest(pl)) edits.push({ staff_id: id, kind: "players", fields: pl }); if (isN && rest(np)) edits.push({ staff_id: id, kind: "nonplayers", fields: np });
      if (rest(main)) { const e = edits.find(x => x.kind === one); if (e) Object.assign(e.fields, main); else edits.push({ staff_id: id, kind: one, fields: main }); }
      if (edits.length || hist) { const r = await APP.callSave("edSave", { edits, ...(hist ? { history: [{ staff_id: id, rows: hist }] } : {}) }); if (!r.ok) return r; }
      if (rest(prefs)) await APP.callSave("edPrefsSave", id, { clubs: [0, 1, 2, 3, 4, 5].map(i => all["prefs:clubs:" + i]), staff: [0, 1, 2, 3, 4, 5].map(i => all["prefs:staff:" + i]) });
      if (rest(nat)) await APP.callSave("edNatContractSave", id, all["nat:team"], Number(all["nat:job"]));
    },
  };
  /** a table of lines that can be added and removed (career, winners) */
  APP.grid = (F, card, key, cols, rows, fresh) => {
    const body = h("tbody"), lines = [], read = l => Object.fromEntries(cols.map(c => [c.key, c.check ? l[c.key].checked : UI.valueOf(l[c.key])])); let touch = () => {};
    const add = (r, front) => {
      const l = {}, tr = h("tr", {}, ...cols.map(c => { let el; if (c.kind) { el = UI.pick(c.kind, r[c.key] ?? ""); l[c.key] = el.input; } else { el = l[c.key] = c.check ? h("input", { type: "checkbox", checked: !!r[c.key] }) : h("input", { value: r[c.key] ?? "" }); if (c.w) el.style.width = c.w + "px"; } l[c.key].addEventListener("change", () => touch()); l[c.key].addEventListener("input", () => touch()); return h("td", {}, el); }), h("td", {}, h("button", { text: "✕", title: T("Remove This Line"), onclick: () => { lines.splice(lines.indexOf(l), 1); tr.remove(); touch(); } })));
      if (front) { lines.unshift(l); body.prepend(tr); l[cols[0].key].focus(); } else { lines.push(l); body.append(tr); }
    };
    rows.forEach(r => add(r)); touch = F.custom(key, () => lines.map(read));
    card.add(h("div", { class: "tablebox" }, h("table", { class: "hist" }, h("thead", {}, h("tr", {}, ...cols.map(c => h("th", { text: T(c.label) })), h("th"))), body))); card.buttons(h("button", { text: "+ " + T("New Line"), onclick: () => { add(fresh(), true); touch(); } }));
  };

  // ================================================================ clubs
  const KIT = [["home_bg", "Home Shirt"], ["home_fg", "Home Text"], ["home_trim", "Home Trim"], ["away_bg", "Away Shirt"], ["away_fg", "Away Text"], ["away_trim", "Away Trim"]];
  function people(F, card, list, club, title) {
    const marks = new Set(), kinds = title === "squad"; const cols = [{ label: "Name", get: r => r.name }, { label: "Id", get: r => r.id, right: true }, kinds ? { label: "Position", get: r => r.pos } : { label: "Job", get: r => T((JOBS.find(j => norm(j[1]) === norm(r.job)) ?? ["", r.job])[1]) }, { label: "Age", get: r => (r.age > 0 ? r.age : ""), right: true }, { label: "CA", get: r => r.ca, right: true }, { label: "PA", get: r => r.pa, right: true }, { label: "Contract Ends", get: r => r.end || "", right: true }, ...(kinds ? [{ label: "No.", get: r => r.squad || "", right: true }] : [])];
    const ids = () => [...marks].map(r => r.id), kd = kinds ? "players" : "nonplayers", b1 = h("button", { text: T("Edit Selected…"), disabled: true, onclick: () => APP.acts.bulk(ids(), kd) }), b2 = h("button", { text: T("Delete Selected…"), disabled: true, onclick: () => APP.acts.deletePeople(ids()) });
    card.add(UI.table(cols, list, { marks, click: r => openBtn(null, r.id), onmark: () => { b1.disabled = b2.disabled = !marks.size; } }));
    card.buttons(b1, b2, h("button", { text: kinds ? T("New Player…") : T("New Person…"), onclick: () => APP.acts.newPerson(club, kd) }), h("button", { text: kinds ? T("Generate Players…") : T("Generate Staff…"), onclick: () => (kinds ? APP.acts.genPlayers : APP.acts.genStaff)(club) }));
  }
  const squadOf = p => (p.peopleP ??= call("clubPeople", st.dir, p.club_id));
  K.clubs = {
    title: "Club", two: true, add: true, addLabel: "New Club…", del: true, conditions: true, none: "Nothing matches.",
    list: f => call("listClubs", st.dir, f), get: id => call("edClubGet", st.dir, id), nameOf: p => p.row.long_name, infoOf: p => [p.row.nation, p.row.division, T("Id {0}", p.club_id)].filter(Boolean).join(" · "),
    filters: () => [{ key: "nation", type: "pick", kind: "nation", label: "Nation" }, { key: "division", type: "pick", kind: "comp", label: "Division" }, { key: "empty", type: "check", label: "Only Clubs Without Players" }, { key: "lost", type: "check", label: "Only Clubs Without A Nation" }],
    pages: p => [
      { label: "Details", draw(_, F) {
        const r = p.row, c = F.card("Club"); c.text("long_name", "Name", r.long_name, { max: 50 }); c.text("short_name", "Short Name", r.short_name, { max: 25 }); c.pick("nation", "Nation", "nation", r.nation); c.num("reputation", "Reputation (0-20)", r.reputation, 0, 20);
        const d = F.card("League"); d.pick("division", "Division", "comp", r.division); d.pick("last_division", "Last Division", "comp", r.last_division); d.num("last_position", "Last Position", r.last_position, 0, 127); d.pick("reserve_division", "Reserve Division", "comp", r.reserve_division);
        d.buttons(h("button", { text: T("Swap Division With Another Club…"), onclick: () => APP.acts.swapDivision(p) })); d.note("A league that needs a fixed number of clubs does not let one leave: swap the club with another one.");
        const m = F.card("Money And Status"); m.num("cash", "Cash (£)", r.cash, -2000000000, 2000000000); m.select("professional_status", "Status", r.professional_status, [["0", "None"], ["1", "Professional"], ["2", "Semi-Professional"], ["3", "Amateur"]]); m.select("plc", "Public Limited Company", r.plc, [["-1", "Yes"], ["0", "No"]]); m.num("training", "Training Facilities (0-20)", r.training, 0, 20);
      } },
      { label: "Stadium", async draw(_, F) {
        const x = await call("edClubStadium", st.dir, p.club_id), s = p.stadium ?? {}, r = p.row; F.alive();
        const c = F.card("Stadium"); c.pick("stadium", "Stadium", "stadium", x.label); c.info("Capacity", s.capacity === undefined ? "" : num(s.capacity)); c.info("Seats", s.seating === undefined ? "" : num(s.seating)); c.note("The arrow opens the stadium, to change its own name, city and capacity.");
        const a = F.card("Attendance"); a.num("attendance", "Average", r.attendance, 0, 200000); a.num("min_attendance", "Lowest", r.min_attendance, 0, 200000); a.num("max_attendance", "Highest", r.max_attendance, 0, 200000);
      } },
      { label: "Preferences", async draw(_, F) {
        const x = await call("edClubExtras", st.dir, p.club_id); F.alive();
        for (const [t, k, kd] of [["Favourite Staff", "favourite", "person"], ["Disliked Staff", "disliked", "person"], ["Rival Clubs", "rivals", "club"]]) { const c = F.card(t); for (let i = 0; i < 3; i++) c.pick(`x:${k}:${i}`, kd === "club" ? T("Club {0}", i + 1) : T("Person {0}", i + 1), kd, x[k][i]); }
      } },
      { label: "Colours", async draw(_, F) {
        const x = await call("edClubExtras", st.dir, p.club_id); F.alive(); const opts = [["-2", T("None")], ...x.colours.map(c => [String(c.colour_id), c.name])];
        for (const [t, l] of [["Home Kit", KIT.slice(0, 3)], ["Away Kit", KIT.slice(3)]]) { const c = F.card(t); for (const [k, lb] of l) { const sw = h("span", { class: "sw" }), paint = v => { const q = x.colours.find(q => String(q.colour_id) === v); sw.style.background = q ? `rgb(${q.r},${q.g},${q.b})` : "transparent"; }, s = c.select("kit:" + k, lb, x.kit[k], opts, { raw: true, on: paint }); const w = h("div", { class: "pick" }); s.replaceWith(w); w.append(s, sw); paint(s.value); } }
      } },
      { label: "Squad", async draw(_, F) { const l = (await squadOf(p)).filter(r => r.kind === "players"); F.alive(); people(F, F.card(T("Squad"), { wide: true, small: T("{0} Players", l.length) }), l, p.row.long_name, "squad"); } },
      { label: "Staff And Board", async draw(_, F) {
        const l = (await squadOf(p)).filter(r => r.kind === "nonplayers"); F.alive(); people(F, F.card("Staff", { wide: true, small: T("{0} People", l.length) }), l, p.row.long_name, "staff");
        const c = F.card("Board And Managers", { wide: true }), who = (p.roster ?? []).filter(g => /Chairman|Directors|Manager|Assistant/.test(g.name)).flatMap(g => g.people);
        c.add(h("div", { class: "tablebox" }, h("table", {}, h("tbody", {}, ...who.map(x => h("tr", {}, h("td", { text: T((JOBS.find(j => norm(j[1]) === norm(x.job)) ?? ["", x.job])[1]) }), h("td", {}, h("button", { class: "link", text: x.name, onclick: () => openBtn(null, x.staff_id) })), h("td", { class: "r" }, h("button", { text: T("Remove"), onclick: async () => { try { if (!(await APP.leave())) return; const r = await APP.write(x.name, "edBoardRemove", p.club_id, x.staff_id); await APP.refresh(); APP.msg(r.notes.map(UI.say).join(" ")); } catch (e) { APP.fail(e); } } }))))))));
        c.buttons(h("button", { text: T("Add To The Board…"), onclick: () => APP.acts.board(p) }));
      } },
    ],
    save: async (p, ch, all) => {
      const id = p.club_id, notes = await rename({ kind: "club", id }, p.row.long_name, ch, "long_name", "short_name", all), row = {}, x = {}, kit = {}; let stad;
      for (const [k, v] of Object.entries(ch)) { const [a, b] = k.split(":"); if (a === "x") x[b] = [0, 1, 2].map(i => all[`x:${b}:${i}`]); else if (a === "kit") kit[b] = Number(v); else if (k === "stadium") stad = v; else row[k] = /division/.test(k) && !v ? "none" : v; }
      if (stad !== undefined) await APP.callSave("edClubSetStadium", id, stad); if (rest(kit)) x.kit = kit; if (rest(x)) { const r = await APP.callSave("edClubExtrasSave", id, x); if (!r.ok) return r; }
      if (rest(row)) { const r = await APP.callSave("edClubSave", id, row); if (!r.ok) return r; } return { ok: true, notes };
    },
  };

  // ================================================================ nations
  K.nation = {
    title: "Nation", two: true, add: true, addLabel: "New Nation…",
    list: async f => { const l = await call("edNationList", st.dir, ""); return byText(l.map(x => ({ id: x.nation_id, name: x.name, continent: x.continent, info: [x.three, T("{0} Clubs", num(x.clubs)), T("{0} People", num(x.staff))].join(" · ") })), f).filter(x => !f.continent || String(x.continent) === f.continent); },
    get: id => call("edNationGet", st.dir, id), nameOf: p => p.name, infoOf: p => [p.continent, T("Id {0}", p.nation_id)].filter(Boolean).join(" · "),
    filters: () => [{ key: "continent", type: "select", label: "Continent", options: (APP.conts ?? []) }],
    pages: p => [
      { label: "Details", draw(_, F) {
        const c = F.card("Nation"); c.text("name", "Name", p.name, { max: 50 }); c.text("short_name", "Short Name", p.short_name, { max: 25 }); c.text("three", "Three Letter Name", p.three, { max: 3 }); c.text("nationality", "Nationality", p.nationality, { max: 25 }); c.pick("continent", "Continent", "continent", p.continent); c.info("Federation", p.federation);
        const d = F.card("Level"); d.num("reputation", "Reputation", p.reputation, 0, 10000); d.num("standard", "League Standard (0-20)", p.standard, 0, 20); d.num("importance", "Game Importance (0-4)", p.importance, 0, 4); d.num("development", "State Of Development (0-3)", p.development, 0, 3); d.num("eu", "Group Membership (0-2)", p.eu, 0, 2);
        const e = F.card("Place"); e.num("region", "Region (0-14)", p.region, 0, 14); e.num("sub_region", "Actual Region (0-24)", p.sub_region, 0, 24); e.pick("capital", "Capital City", "city", p.capital); e.pick("stadium", "National Stadium", "stadium", p.stadium);
        const s = F.card("In The Database"); s.info("Clubs", num(p.clubs), () => { st.filters.clubs = { nation: p.name }; st.open.clubs = undefined; APP.goTab("clubs"); }); s.info("People", num(p.staff), () => { st.filters.staff = { nation: p.name }; st.open.staff = undefined; APP.goTab("staff"); });
        s.buttons(h("button", { text: T("Fill Its Clubs With People…"), onclick: () => APP.acts.fill({ nation: p.name }) }));
      } },
      { label: "Rivals And Languages", async draw(_, F) { const l = await call("edLangGet", st.dir, p.nation_id); F.alive(); const c = F.card("Rival Nations"); for (let i = 1; i < 4; i++) c.pick("rival_" + i, T("Nation {0}", i), "nation", p["rival_" + i]); const g = F.card("Languages"); l.forEach((v, i) => g.num("lang:" + i, T("Language {0}", i + 1), v, 0, 127)); g.note("The game's language numbers: 0 = none, 8 = English, 24 = Spanish."); } },
      { label: "Coefficients", draw(_, F) { F.card("FIFA").text("fifa_points", "Points", p.fifa_points); const u = F.card("UEFA (6 Seasons)"); for (let i = 1; i < 7; i++) u.text("uefa_" + i, T("Season {0}", i), p["uefa_" + i]); } },
    ],
    save: async (p, ch, all) => {
      const notes = await rename({ kind: "nation", id: p.nation_id }, p.name, ch, "name", "short_name", all), lang = Object.keys(ch).some(k => k.startsWith("lang:")); for (const k of Object.keys(ch)) if (k.startsWith("lang:")) delete ch[k];
      if (lang) await APP.callSave("edLangSave", p.nation_id, [0, 1, 2].map(i => Number(all["lang:" + i]))); if (rest(ch)) { const r = await APP.callSave("edNationSave", p.nation_id, ch); if (!r.ok) return r; } return { ok: true, notes };
    },
  };

  // ================================================================ stadiums, cities, continents
  K.stadia = {
    title: "Stadium", two: true, add: true, addLabel: "New Stadium…", del: true, list: async f => ofNation((await call("edStadiumList", st.dir, f.text ?? "")).map(x => ({ id: x.stadium_id, name: x.name, nation: x.city.split(", ").pop(), info: [x.city, num(x.capacity)].filter(Boolean).join(" · ") })), f), filters: NATION,
    get: id => call("edStadiumGet", st.dir, id), nameOf: p => p.name, infoOf: p => [plain(p.city), T("Id {0}", p.stadium_id)].filter(Boolean).join(" · "),
    pages: p => [{ label: "Details", draw(_, F) {
      const c = F.card("Stadium"); c.text("name", "Name", p.name, { max: 50 }); c.pick("city", "City", "city", p.city); c.pick("nearby", "Nearby Stadium", "stadium", p.nearby); c.info("Used By", p.clubs);
      const d = F.card("Ground"); d.num("capacity", "Capacity", p.capacity, 0, 200000); d.num("seating", "Seats", p.seating, 0, 200000); d.num("expansion", "Can Grow To", p.expansion, 0, 200000); d.select("roof", "Roof", p.roof, YN); d.select("heating", "Under-Soil Heating", p.heating, YN);
    } }], save: (p, ch) => APP.callSave("edStadiumSave", p.stadium_id, ch),
  };
  let cities = [];
  const weather = async () => [["-2", T("None")], ...(await call("edWeatherRegions", st.dir)).map(w => [String(w.id), w.id + " " + w.name])];
  APP.weather = weather;
  K.cities = {
    title: "City", two: true, add: true, addLabel: "New City…", del: true, filters: NATION, list: async f => { cities = await call("edCityList", st.dir); return ofNation(byText(cities.map(x => ({ id: x.city_id, name: x.name, nation: x.nation, info: [x.nation, x.stadiums ? T(x.stadiums === 1 ? "1 Stadium" : "{0} Stadiums", x.stadiums) : ""].filter(Boolean).join(" · ") })), f), f); },
    get: async id => { const c = cities.find(x => x.city_id === id); if (!c) throw new Error("the city is not in the database"); return c; }, nameOf: p => p.name, infoOf: p => [p.nation, T("Id {0}", p.city_id)].filter(Boolean).join(" · "),
    pages: p => [{ label: "Details", async draw(_, F) { const w = await weather(); F.alive(); const c = F.card("City"); c.text("name", "Name", p.name, { max: 25 }); c.pick("nation", "Nation", "nation", p.nation); c.num("attraction", "Attraction (0-20)", p.attraction, 0, 20); c.info("Stadiums", num(p.stadiums)); const d = F.card("Place And Weather"); d.text("latitude", "Latitude", p.latitude); d.text("longitude", "Longitude", p.longitude); d.select("weather", "Weather Region", p.weather, w, { raw: true }); } }],
    save: (p, ch) => APP.callSave("edCitySave", p.city_id, ch),
  };
  K.cont = {
    title: "Continent", list: async f => byText((await call("edContList", st.dir)).map(x => ({ id: x.cont_id, name: x.name })), f), get: id => call("edContGet", st.dir, id), nameOf: p => p.name, infoOf: p => T("Id {0}", p.cont_id),
    pages: p => [{ label: "Details", draw(_, F) { const c = F.card("Continent"); c.text("name", "Name", p.name, { max: 25 }); c.text("code", "Code", p.code, { max: 3 }); c.text("nationality", "Nationality", p.nationality, { max: 25 }); const d = F.card("Federation"); d.text("federation", "Name", p.federation, { max: 100 }); d.text("federation_code", "Code", p.federation_code, { max: 25 }); } },
      { label: "Nations", draw(_, F) { F.card(T("{0} Nations", p.nations.length), { wide: true }).add(UI.table([{ label: "Name", get: r => r }], p.nations, { click: r => APP.goer("nation")(r) })); } }],
    save: async (p, ch, all) => { const notes = await rename({ kind: "continent", id: p.cont_id }, p.name, ch, "name", null, all); if (rest(ch)) { const r = await APP.callSave("contSave", p.cont_id, ch); if (r.ok === false) return r; } return { ok: true, notes }; },
  };

  // ================================================================ competitions and awards
  const places = h2 => Object.fromEntries([["year", h2.year], ...h2.places.flatMap((x, i) => [["p" + i, x.person], ["v" + i, x.value]])]);
  K.stcmp = {
    title: "Award", list: async f => byText((await call("edAwardList", st.dir)).map(x => ({ id: x.award_id, name: x.name })), f), get: id => call("edAwardGet", st.dir, id), nameOf: p => p.name, infoOf: p => T("Id {0}", p.award_id),
    pages: p => [{ label: "Details", draw(_, F) { const c = F.card("Award"); c.text("name", "Name", p.name, { max: 50 }); c.info("Years In The History", p.history.length); } },
      { label: "History", draw(_, F) { const c = F.card("Winners", { wide: true }); c.add(h("p", { class: "note", text: T("Value: votes, goals or points. A name from the past that is not in the database stays as it is.") }));
        APP.grid(F, c, "history", [{ key: "year", label: "Year", w: 64 }, ...["First", "Second", "Third"].flatMap((l, i) => [{ key: "p" + i, label: l, kind: "person" }, { key: "v" + i, label: "Value", w: 58 }])], p.history.map(places), () => ({ year: 2001, v0: 0, v1: 0, v2: 0 })); } }],
    save: async (p, ch, all) => { const notes = await rename({ kind: "award", id: p.award_id }, p.name, ch, "name", null, all); if (ch.history) { const r = await APP.callSave("edAwardSave", p.award_id, {}, ch.history.map(l => ({ year: l.year, places: [0, 1, 2].map(i => ({ person: l["p" + i], value: l["v" + i] || 0 })) }))); if (r.ok === false) return r; } return { ok: true, notes }; },
  };
  const comp = (ck, title, add) => ({
    title, two: true, add, addLabel: "New Competition…", filters: NATION, list: async f => ofNation((await call("edCompList", st.dir, ck, f.text ?? "")).map(x => ({ id: x.comp_id, name: x.name, nation: x.nation, info: [x.nation, x.three].filter(Boolean).join(" · ") })), f),
    get: id => call("edCompGet", st.dir, ck, id), nameOf: p => p.name, infoOf: p => [p.nation, T("Id {0}", p.comp_id)].filter(Boolean).join(" · "),
    pages: p => [{ label: "Details", draw(_, F) { const c = F.card("Competition"); c.text("name", "Name", p.name, { max: 50 }); c.text("short_name", "Short Name", p.short_name, { max: 25 }); c.text("three", "Three Letter Name", p.three, { max: 3 }); c.info("Nation", p.nation, p.nation ? () => APP.goer("nation")(p.nation) : null); c.num("reputation", "Reputation (0-20)", p.reputation, 0, 20); } },
      ...(ck === "club" ? [{ label: "Clubs", draw(_, F) {
        const c = F.card(T("{0} Clubs", p.have), { wide: true, small: p.need ? (p.have >= p.need ? T("The game needs {0}: enough", p.need) : T("The game needs {0}: {1} more", p.need, p.need - p.have)) : "" }); if (p.teams.length) c.add(UI.table([{ label: "Name", get: r => r }], p.teams, { click: r => APP.goer("club")(r) })); else c.note("No club plays here. Give clubs this Division on the Clubs tab.");
        if (p.reserve) c.note(T("{0} clubs use it as their reserve division.", p.reserve)); if (p.have) c.buttons(h("button", { text: T("Show On The Clubs Tab"), onclick: () => { st.filters.clubs = { division: p.name }; st.open.clubs = undefined; APP.goTab("clubs"); } }), h("button", { text: T("Fill Its Clubs With People…"), onclick: () => APP.acts.fill({ division: p.name }) }));
      } }] : []),
      { label: "History", draw(_, F) { const c = F.card("Winners", { wide: true }), kd = ck === "club" ? "club" : "nation"; APP.grid(F, c, "history", [{ key: "year", label: "Year", w: 64 }, { key: "winner", label: "Winner", kind: kd }, { key: "runner_up", label: "Runner-Up", kind: kd }, { key: "third", label: "Third", kind: kd }], p.history, () => ({ year: 2001 })); } }],
    save: async (p, ch, all) => { const notes = await rename({ kind: "comp", compKind: ck, id: p.comp_id }, p.name, ch, "name", "short_name", all), hist = ch.history; delete ch.history; if (rest(ch) || hist) { const r = await APP.callSave("edCompSave", ck, p.comp_id, ch, hist); if (r.ok === false) return r; } return { ok: true, notes }; },
  });
  K.clcmp = comp("club", "Club Competition", true); K.intcmp = comp("nation", "International Competition", false);

  // ================================================================ referees, colours, names
  K.refs = {
    title: "Referee", two: true, filters: NATION, list: async f => ofNation((await call("edOfficialList", st.dir, f.text ?? "")).map(x => ({ id: x.official_id, name: x.name, nation: x.nation, info: x.nation })), f), get: id => call("edOfficialGet", st.dir, id), nameOf: p => (p.first_name + " " + p.second_name).trim(), infoOf: p => [p.nation, T("Id {0}", p.official_id)].filter(Boolean).join(" · "),
    pages: p => [{ label: "Details", draw(_, F) {
      const c = F.card("Referee"); c.text("first_name", "First Name", p.first_name); c.text("second_name", "Second Name", p.second_name); c.text("dob", "Date Of Birth", p.dob, { placeholder: "1960-12-31" }); c.pick("nation", "Nation", "nation", p.nation); c.pick("city", "City", "city", p.city);
      const a = F.card("Ability"); a.num("ca", "Current Ability", p.ca, 0, 200); a.num("pa", "Potential Ability", p.pa, 0, 200); a.num("reputation", "Reputation", p.reputation, 0, 200);
      const s = F.card("Attributes (0-20)", { nums: true }); for (const [k, l] of [["allowing_flow", "Allowing Flow"], ["discipline", "Discipline"], ["important_matches", "Important Matches"], ["pressure", "Pressure"], ["refereeing", "Refereeing"], ["running_line", "Running The Line"], ["time_keeping", "Time Keeping"]]) s.num(k, l, p[k], 0, 20); steps(s);
    } }], save: (p, ch) => APP.callSave("edOfficialSave", p.official_id, ch),
  };
  let colours = [];
  K.colour = {
    title: "Colour", list: async f => { colours = await call("edColours", st.dir); return byText(colours.map(x => ({ id: x.colour_id, name: x.name })), f); }, get: async id => colours.find(x => x.colour_id === id), nameOf: p => p.name, infoOf: p => T("Id {0}", p.colour_id),
    pages: p => [{ label: "Details", draw(_, F) { const c = F.card("Colour"), sw = h("span", { class: "sw" }), ins = [], paint = () => { sw.style.background = `rgb(${ins.map(i => Number(i.value) || 0).join(",")})`; }; c.text("name", "Name", p.name, { max: 50 }); for (const [k, l] of [["r", "Red (0-255)"], ["g", "Green (0-255)"], ["b", "Blue (0-255)"]]) { const i = c.num(k, l, p[k], 0, 255); i.addEventListener("input", paint); ins.push(i); } c.body.append(h("label", { text: T("Looks Like") }), sw); paint(); } }],
    save: async (p, ch, all) => { const notes = await rename({ kind: "colour", id: p.colour_id }, p.name, ch, "name", null, all); if (rest(ch)) { const r = await APP.callSave("edColourSave", p.colour_id, ch); if (r.ok === false) return r; } return { ok: true, notes }; },
  };
  const nameKind = (kd, title) => ({ title, add: true, addLabel: "New Name…", list: async f => (await call("edNameList", st.dir, kd, f.text ?? "", 0, 1e9)).rows, get: id => call("edNameGet", st.dir, kd, id), nameOf: p => p.text, infoOf: p => T("Id {0}", p.name_id), nameTable: kd,
    pages: p => [{ label: "Details", draw(_, F) { const c = F.card("Name"); c.text("text", "Name", p.text, { max: 50 }); c.pick("nation", "Nation", "nation", p.nation); c.num("weight", "Weight (0-127)", p.weight, 0, 127); c.note("The game gives names with a higher weight more often. A change shows on every person who has this name."); } }], save: (p, ch) => APP.callSave("edNameSave", kd, p.name_id, ch) });
  K.first = nameKind("first", "First Name"); K.second = nameKind("second", "Second Name"); K.cmn = nameKind("common", "Common Name");

  // ================================================================ configuration files
  const area = (F, title, text, key, note) => { const c = F.card(title, { wide: true }); if (note) c.add(h("p", { class: "note", text: T(note) })); const t = h("textarea", { value: text, spellcheck: false }); t.addEventListener("input", F.custom(key, () => t.value)); c.add(t); };
  K.cfg = {
    title: "Configuration File", list: async f => byText((await call("cfgFiles", st.dir)).map(x => ({ id: x, name: x })), f), nameOf: p => p.file, get: async id => ({ file: id, text: (await call("cfgRead", st.dir, id)).replace(/\r\n/g, "\n"), crlf: /\r\n/.test(await call("cfgRead", st.dir, id)), setup: /^player_setup\.cfg$/i.test(id) ? await call("setupLines", st.dir) : null }),
    pages: p => (p.setup ? Object.entries(p.setup.types).map(([type, cols]) => ({ label: { INJURY: "Injuries", LOAN: "Loans", INT_RETIREMENT: "International Retirements", MISCONDUCT: "Misconduct", FUTURE_TRANSFER: "Future Transfers" }[type] ?? type, draw(_, F) {
      const c = F.card("What Is In Place When A New Game Starts", { wide: true }), rows = p.setup.lines.filter(l => l.type === type); c.add(h("p", { class: "note", text: T("Names must be written as in the database. Clubs are chosen from the list.") }));
      APP.grid(F, c, "setup:" + type, cols.map((x, i) => ({ key: "f" + i, label: x, kind: /club|loan to/i.test(x) ? "club" : undefined })), rows.map(l => Object.fromEntries(cols.map((_, i) => ["f" + i, l.fields[i] ?? ""]))), () => ({}));
    } })) : [{ label: "Text", draw(_, F) { area(F, p.file, p.text, "text", /^euro\.cfg$/i.test(p.file) ? "Every * line is a European nation with its English name, followed by its clubs. A wrong line makes the game hang at its start, so it is checked when you save." : /^events_/i.test(p.file) ? "The texts of the match commentary. A wrong line can stop a match." : "The game reads this file when a new game starts."); } }]),
    save: async (p, ch, all) => {
      if (!p.setup) return APP.callSave("cfgWrite", p.file, p.crlf ? ch.text.replace(/\n/g, "\r\n") : ch.text);
      const lines = Object.entries(p.setup.types).flatMap(([type, cols]) => (("setup:" + type) in all ? all["setup:" + type].map(l => ({ type, fields: cols.map((_, i) => l["f" + i] ?? "") })).filter(l => l.fields.some(x => String(x).trim())) : p.setup.lines.filter(l => l.type === type).map(l => ({ type, fields: l.fields })))).concat(p.setup.lines.filter(l => !p.setup.types[l.type]).map(l => ({ type: l.type, fields: l.fields })));
      return APP.callSave("setupWrite", lines);
    },
  };
  function regions(text) {
    const lines = text.split(/\r?\n/), out = [];
    lines.forEach((l, i) => { const m = /^\s*(\d+)\s+([^:#]+?)\s*$/.exec(l); if (!m || !/^\s*[A-Z]+\s*:/.test(lines[i + 1] ?? "")) return; let e = i + 1; while (e < lines.length && lines[e].trim() && !/^\s*#/.test(lines[e])) e++; out.push({ n: Number(m[1]), name: m[2], from: i, to: e }); });
    return { lines, out, nl: /\r\n/.test(text) ? "\r\n" : "\n" };
  }
  const weatherText = () => call("cfgRead", st.dir, "weather.cfg");
  K.weath = {
    title: "Weather Region", infoOf: p => T("Id {0}", p.n), none: "This database has no weather.cfg.", list: async f => { if (!(await call("cfgFiles", st.dir)).some(x => /^weather\.cfg$/i.test(x))) return []; return byText(regions(await weatherText()).out.map(r => ({ id: r.n, name: r.name })), f); }, nameOf: p => p.name,
    get: async id => { const w = regions(await weatherText()), r = w.out.find(x => x.n === id); return { n: id, name: r.name, text: w.lines.slice(r.from, r.to).join("\n") }; },
    pages: p => [{ label: "Text", draw(_, F) { area(F, "Region", p.text, "text", "The first line is the number and the name. Then one line for each season: the day it starts and the chances for wind, rain and warmth."); } }],
    save: async (p, ch) => { const w = regions(await weatherText()), r = w.out.find(x => x.n === p.n), l = ch.text.replace(/\s+$/, "").split("\n"); if (Number(/^\s*(\d+)\s+/.exec(l[0])?.[1] ?? -1) !== p.n) throw new Error(T("The first line must start with the number {0}.", p.n)); if (l.length !== r.to - r.from) throw new Error(T("The region needs {0} lines.", r.to - r.from)); return APP.callSave("cfgWrite", "weather.cfg", [...w.lines.slice(0, r.from), ...l, ...w.lines.slice(r.to)].join(w.nl)); },
  };
})();
