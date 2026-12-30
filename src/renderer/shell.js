// The pages on the left of the window. The editor (app.js) is the page Edit Database.
(function () {
  "use strict";
  const UI = window.UI, APP = window.APP, { T, h, $ } = UI, st = APP.st, cm = window.cm, fail = APP.fail;
  const NX = window.NX = { page: "home", pages: {} };
  NX.theme = () => (document.documentElement.dataset.theme === "dark" ? "dark" : "light"); NX.lang = () => UI.lang;
  /** a draft of Create A Game: it has no game around it until the fourth step makes one */
  NX.isDraft = d => /[\\/]Drafts[\\/]Draft [^\\/]+[\\/]Data$/.test(d ?? "");

  // ---------------------------------------------------------------- the pages
  const ICON = { home: "M4 11l8-7 8 7M6 10v10h12V10M10 20v-6h4v6", make: "M4 20l10-10M14.5 4.5l5 5M12 7l5 5M5 5v3M3.500 6.500h3M19 15v4M17 17h4", db: "M4 5c0-1.700 3.600-3 8-3s8 1.300 8 3-3.600 3-8 3-8-1.300-8-3zM4 5v14c0 1.700 3.600 3 8 3s8-1.300 8-3V5M4 12c0 1.700 3.600 3 8 3s8-1.300 8-3", excel: "M4 4h16v16H4zM4 10h16M4 15h16M10 4v16", time: "M4 12a8 8 0 1 0 2.500-5.800M4 4v4h4M12 8v4l3 2", fix: "M9 12l2 2 4-4M4 4h16v16H4z" };
  const svg = n => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS("http://www.w3.org/2000/svg", "path"); s.setAttribute("viewBox", "0 0 24 24"); p.setAttribute("d", ICON[n]); s.append(p); return s; };
  /** [page, name, what it is for, needs an open database]. A page that cannot do anything now is not in the list */
  const NAV = [["home", "Home", "Everything that you can do, with a search box"], ["make", "Create A Game", "Step by step: year, leagues, players, exe, patches"], null, ["db", "Edit Database", "Every field of every record", true], ["time", "Time Machine", "The whole database goes back to a season of the past, with its leagues, clubs and people", true], ["excel", "Excel", "Import and export players, staff, teams, nations and more", true], ["fix", "Check And Fix", "Every problem with its ways out, one of them recommended", true]];
  function side() {
    const on = NX.page, s = $("side"), dir = st.dir, name = dir.split(/[\\/]/).filter(Boolean);
    s.replaceChildren(h("div", { class: "brand" }, h("img", { src: "icon.png", alt: "" }), h("b", {}, "CM Database Builder", h("span", { text: "Championship Manager 01/02" }))),
      ...NAV.filter((x, i) => x === null || !x[3] || dir).map(x => (x === null ? h("div", { style: "" , class: "cap" }) : h("button", { class: (x[0] === on ? "on" : "") + (x[0] === "make" ? " make" : ""), title: T(x[2]), onclick: () => (x[0] === "make" ? NX.make().catch(fail) : NX.go(x[0])) }, svg(x[0]), T(x[1])))),
      h("div", { class: "dbbox" }, dir ? h("b", { class: "nocap", text: NX.isDraft(dir) ? T("Draft Of A New Game") : name.slice(-2).join(" › "), title: dir }) : T("No database is open."), h("button", { text: T(dir ? "Open Another…" : "Open Database…"), onclick: () => APP.acts.open() })),
      h("div", { class: "looks" }, ...[["en", "English"], ["el", "Ελληνικά"]].map(([l, t]) => h("button", { class: "nocap" + (UI.lang === l ? " on" : ""), text: t, onclick: () => APP.setLang(l).catch(fail) }))),
      h("div", { class: "looks" }, ...[["light", "Light"], ["dark", "Dark"]].map(([v, t]) => h("button", { class: NX.theme() === v ? "on" : "", text: T(t), onclick: () => { APP.setTheme(v); side(); } }))));
  }
  function show() { const p = NX.page; document.body.classList.toggle("atpage", p !== "home" && p !== "db"); $("nxpage").classList.toggle("hide", p === "home" || p === "db"); side(); }
  NX.redraw = side;
  /** opens a page */
  NX.go = async page => {
    if (NX.busy) { APP.msg(T("Work is in progress. Please wait until it ends."), true); return false; }
    try {
      if (page === "home") { await APP.acts.home(); return true; }
      if (page === "db") { if (!st.dir) return APP.acts.open(); APP.home(false); return true; }
      if (page !== "make" && !st.dir) { await APP.acts.open(); if (!st.dir) return false; }
      if ((NX.page === "db" || NX.page === "home") && !(await APP.leave())) return false;
      NX.page = page; show(); NX.pages[page]?.(); return true;
    } catch (e) { fail(e); return false; }
  };
  // the editor's own ways to a page (a menu item, a card of the first page) bring its page to the front
  const home = APP.home; APP.home = on => { const was = NX.page; NX.page = on === false ? "db" : "home"; home(on); if (was !== NX.page) show(); };
  for (const k of ["goTab", "go"]) { const f = APP[k]; APP[k] = (...a) => { if (NX.page !== "db" && NX.page !== "home") { NX.page = "db"; home(false); show(); } return f(...a); }; }
  NX.pages.time = () => { if (!st.dir) return void NX.go("home"); const box = h("div", { class: "nxin" }); $("nxpage").replaceChildren(box); UI.timePage(box).catch(fail); };
  /** the database changed: the page that is open reads it again */
  let sig = ""; NX.changed = () => { const s = JSON.stringify([st.dir, st.state?.undo, st.state?.redo, st.state?.exe, st.state?.pending]); if (s === sig) return; const dir = !sig || JSON.parse(sig)[0] !== st.dir; sig = s; side(); if (!NX.busy && (dir ? NX.pages[NX.page] : /^(make|fix|time)$/.test(NX.page))) NX.pages[NX.page](); };
  UI.progress = p => NX.work?.(p);

  // ---------------------------------------------------------------- language, theme, menu, files dropped on the window
  const setLang = APP.setLang; APP.setLang = async l => { await setLang(l); if (UI.lang === l) { show(); NX.pages[NX.page]?.(); } };
  const EDITOR = /^(tab:.*|find|filter|conditions|resetFilter|newItem|deleteItem|bulk|copyAttr|pasteAttr|export|back|forward|nextTab|prevTab)$/;
  NX.menu = a => {
    if (NX.busy && !a.startsWith("theme:")) return APP.msg(T("Work is in progress. Please wait until it ends."), true);
    if (!UI.dialogOpen()) {
      if (a === "nx:make") return void NX.make().catch(fail);
      if (a.startsWith("nx:")) return void NX.go(a.slice(3));
      if (NX.page !== "home" && NX.page !== "db" && EDITOR.test(a) && st.dir) { NX.page = "db"; home(false); show(); }
    }
    APP.menuItem(a);
  };
  cm.onMenu(a => NX.menu(a));
  cm.onDrop(p => {
    if (UI.dialogOpen() || NX.busy) return;
    if (/\.(xlsx|csv)$/i.test(p) && st.dir) return void NX.go("excel").then(() => NX.excelFile?.(p));
    APP.dropped(p.replace(/[\\/]index\.dat$/i, ""));
  });

  // ---------------------------------------------------------------- work in progress: what is done, how far it is, how long it takes
  const STAGE = { read: "Reading the file", load: "Loading the database", plan: "Checking every row", check: "Checking the database", collect: "Collecting the records", apply: "Making the changes", roster: "Updating the squads", save: "Saving, with a backup first", verify: "Reading back what was written", write: "Writing the file", copy: "Copying the files", import: "Importing" };
  /** A panel that shows a core call at work: the whole of it above, the part that runs now below, and Cancel. stages: the parts to expect. Gives the answer of run() */
  NX.track = async (el, title, stages, run) => {
    const t0 = Date.now(), seen = []; let cur = null, last = Date.now(), p0 = 0, all = 0;
    const clock = h("span"), whole = h("progress", { max: 1000 }), pct = h("span"), pb = h("progress"), what = h("span"), count = h("span"), list = h("ul"), calm = h("div", { class: "calm" });
    const stop = h("button", { text: T("Cancel"), onclick: () => { stop.disabled = true; calm.textContent = T("Stopping…"); asked = true; window.cm.cancel(); } }); let asked = false;
    const box = h("div", { class: "prog", role: "status" }, h("div", { class: "top" }, h("span", { text: T(title) }), clock), whole, h("div", { class: "det" }, h("b", { text: T("Everything") }), pct), pb, h("div", { class: "det" }, what, count), list, h("div", { class: "det" }, calm, stop));
    el.replaceChildren(box); setTimeout(() => box.scrollIntoView({ block: "nearest" }), 60);
    const time = ms => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
    const paint = () => {
      clock.textContent = time(Date.now() - t0); if (!asked) calm.textContent = Date.now() - last > 4000 ? T("The program is working. Please do not close it.") : "";
      if (!cur) { what.textContent = T("Starting…"); pct.textContent = "0%"; whole.value = 0; return; }
      const step = /^(\d+)\/(\d+) (.*)$/.exec(cur.stage), f = cur.total > 0 ? Math.min(1, cur.done / cur.total) : 0; let now, of, i;
      if (step) { i = Number(step[1]) - 1; of = Number(step[2]); now = step[3]; } else { const l = stages ?? []; i = l.indexOf(cur.stage); if (i < 0) i = Math.min(seen.length, Math.max(0, l.length - 1)); of = Math.max(l.length, 1); now = STAGE[cur.stage] ?? cur.stage; }
      if (step || stages) all = Math.max(all, Math.min(.99, (i + f) / of));   // a part without a number says nothing about the whole
      whole.value = Math.round(all * 1000); pct.textContent = Math.floor(all * 100) + "%";
      what.textContent = (step ? T("Step {0} of {1}", i + 1, of) + ": " : "") + T(now) + "…"; stop.disabled = asked || cur.stage === "save";
      if (cur.total > 0) { const left = cur.done > 0 && Date.now() - p0 > 2500 ? (Date.now() - p0) / cur.done * (cur.total - cur.done) : 0, bytes = /cop(y|ies)/i.test(cur.stage) && cur.total > 1e6, n = v => (bytes ? UI.num(Math.round(v / 1e6)) + " MB" : UI.num(v)); pb.max = cur.total; pb.value = cur.done; count.textContent = [cur.total > 1 ? T("{0} of {1}", n(cur.done), n(cur.total)) : "", Math.floor(f * 100) + "%", left > 1500 ? T("about {0} left", time(left)) : ""].filter(Boolean).join("  ·  "); }
      else { pb.removeAttribute("value"); count.textContent = cur.done ? T("{0} rows", UI.num(cur.done)) : ""; }
      if (stages) list.replaceChildren(...stages.map(s => h("li", { class: s === cur.stage ? "now" : seen.includes(s) ? "done" : "" }, (s !== cur.stage && seen.includes(s) ? "✓ " : "") + T(STAGE[s] ?? s))));
    };
    NX.busy = true; NX.work = p => { last = Date.now(); if (!cur || cur.stage !== p.stage) { p0 = Date.now(); if (cur) seen.push(cur.stage); } cur = p; paint(); }; paint(); const beat = setInterval(paint, 500); document.body.classList.add("working");
    try { return await run(); } finally { clearInterval(beat); NX.busy = false; NX.work = null; document.body.classList.remove("working"); el.replaceChildren(); }
  };
  NX.result = (title, good, ...body) => h("div", { class: "result " + (good ? "good" : "bad") }, h("h4", { text: title }), ...body);
  NX.show = show;
})();
