// The window: tabs, the list on the left, the open record on the right, saving and going from one record to another.
(function () {
  "use strict";
  const UI = window.UI, { T, h, $, call, callAs, num, say } = UI;
  const APP = window.APP = { kinds: {}, acts: {} };
  const TABS = [["staff", "Staff"], ["clubs", "Clubs"], ["nation", "Nations"], null, ["stadia", "Stadiums"], ["cities", "Cities"], null, ["clcmp", "Club Competitions"], ["intcmp", "International Competitions"], ["stcmp", "Awards"], null];
  /** the tabs that few changes need: one button opens them as a list, with what each one is for */
  const MORE = [["refs", "Referees", "Names, ability and cities of the referees"], ["colour", "Colours", "The colours of kits"], ["cont", "Continents", "Names and federations"], ["first", "First Names", "Names for the players that the game makes"], ["second", "Second Names", "Names for the players that the game makes"], ["cmn", "Common Names", "The names that are shown instead of the full ones"], ["weath", "Weather", "The climate of each region"], ["cfg", "Config", "Text files: European cups, injuries, loans, commentary"]];
  APP.tabs = [...TABS.filter(Boolean), ...MORE].map(t => t[0]); APP.more = MORE;
  const st = APP.st = { dir: "", tab: "staff", staffKind: "players", filters: {}, total: 0, rows: [], id: null, index: -1, rec: null, forms: {}, sub: {}, sel: new Set(), anchor: -1, gen: 0, open: {}, copied: null, state: null };
  UI.dir = () => st.dir;
  const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { localStorage.setItem(k, JSON.stringify(v)); } };
  APP.store = store;
  const norm = APP.norm = s => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const kind = () => APP.kinds[st.tab], filter = () => (st.filters[st.tab] ??= {});
  APP.kind = kind; APP.filter = filter;
  APP.staffFilter = () => ({ ...filter(), kind: st.staffKind });

  // ---------------------------------------------------------------- messages
  let msgTimer = null;
  APP.msg = (t, bad) => { const m = $("msg"); m.textContent = t ?? ""; m.title = t ?? ""; m.className = bad ? "bad" : ""; clearTimeout(msgTimer); if (!bad && t) msgTimer = setTimeout(() => { m.textContent = ""; }, 12000); };
  const fail = APP.fail = e => { if (e) APP.msg(say(e.message ?? e), true); };
  APP.needDb = () => { if (!st.dir) APP.msg(T("Open or create a database first."), true); return !!st.dir; };

  // ---------------------------------------------------------------- tabs
  let menu = null; const closeMenu = () => { menu?.remove(); menu = null; };
  document.addEventListener("mousedown", e => { if (menu && !menu.contains(e.target) && !e.target.closest?.("#more")) closeMenu(); }); document.addEventListener("keydown", e => { if (e.key === "Escape") closeMenu(); });
  function moreTabs(e) {
    if (menu) return closeMenu(); const r = e.currentTarget.getBoundingClientRect(); menu = h("div", { class: "moremenu", role: "menu" }, ...MORE.map(([id, l, what]) => h("button", { role: "menuitem", class: id === st.tab && !st.home ? "on" : "", onclick: () => { closeMenu(); APP.goTab(id).catch(fail); } }, h("b", { text: T(l) }), h("span", { class: "nocap", text: T(what) }))));
    document.body.append(menu); menu.style.top = r.bottom + 4 + "px"; menu.style.left = Math.max(6, Math.min(r.left, innerWidth - menu.offsetWidth - 8)) + "px"; menu.querySelector("button").focus();
  }
  const bar = APP.bar = () => {
    const b = $("bar"), far = MORE.find(t => t[0] === st.tab); closeMenu(); b.textContent = ""; let g = h("div", { class: "grp" }, ); b.append(g); if (!st.dir) return; g = h("div", { class: "grp" });
    for (const t of TABS) { if (!t) { b.append(g); g = h("div", { class: "grp" }); continue; } g.append(h("button", { class: t[0] === st.tab && !st.home ? "on" : "", role: "tab", text: T(t[1]), onclick: () => APP.goTab(t[0]).catch(fail) })); }
    g.append(h("button", { id: "more", class: far && !st.home ? "on" : "", text: (far && !st.home ? T(far[1]) : T("More")) + " ▾", onclick: moreTabs })); b.append(g);
  };
  APP.goTab = async (id, noAsk) => { if (st.home) APP.home(false); APP.guide = undefined; if (id === st.tab && st.id !== null) { APP.tips(); return true; } if (!noAsk && !(await APP.leave())) return false; if (id !== st.tab) remember(); st.tab = id; st.sel.clear(); bar(); head(); APP.tips(); await load(); return true; };

  // ---------------------------------------------------------------- the list
  const twoLines = () => st.dir && (kind().two ?? false), rowH = () => (twoLines() ? 38 : 26), PAGE = 200;
  let pages = new Map();
  /** loads the list; at: the id to stay on (the first letters of a name work too) */
  async function load(at) {
    const gen = ++st.gen, k = kind(); pages = new Map(); st.rows = []; UI.closePop();
    if (!st.dir) { st.total = 0; clear(); draw(); return; }
    const want = at ?? st.open[st.tab];
    try {
      if (k.page) {
        const r = await k.page(0, PAGE, want ?? undefined); if (gen !== st.gen) return;
        st.total = r.total; st.rows = new Array(r.total); keep(r); st.index = r.index;
      } else { const l = await k.list(filter()); if (gen !== st.gen) return; st.rows = l; st.total = l.length; st.index = want === undefined ? -1 : l.findIndex(x => x.id === want); }
    } catch (e) { if (gen !== st.gen) return; st.total = 0; st.rows = []; clear(); draw(); fail(e); return; }
    $("listspace").style.height = st.total * rowH() + "px";
    if (st.index < 0 && st.total) { st.index = 0; if (k.page && !st.rows[0]) { const r = await k.page(0, PAGE); if (gen !== st.gen) return; keep(r); } }
    if (!st.total) { st.id = null; st.rec = null; clear(); draw(); return; }
    st.anchor = st.index; center(); draw(); await open(st.rows[st.index].id);
  }
  APP.reload = load; APP.draw = draw;
  function keep(r) { r.rows.forEach((x, i) => { st.rows[r.offset + i] = x; }); }
  function center() { const l = $("list"), y = st.index * rowH(); if (y < l.scrollTop || y > l.scrollTop + l.clientHeight - rowH()) l.scrollTop = Math.max(0, y - l.clientHeight / 2); }
  function draw() {
    const l = $("list"), sp = $("listspace"), H = rowH(), k = kind(); sp.replaceChildren();
    if (!st.total) sp.append(h("div", { class: "empty", text: !st.dir ? "" : k.none ? T(k.none) : T("Nothing matches.") }));
    const a = Math.max(0, Math.floor(l.scrollTop / H) - 4), b = Math.min(st.total, Math.ceil((l.scrollTop + l.clientHeight) / H) + 4);
    for (let i = a; i < b; i++) {
      const r = st.rows[i]; if (!r) { fetchPage(i); continue; }
      const d = h("div", { class: "row" + (H === 26 ? " one" : "") + (st.sel.has(r.id) ? " sel" : "") + (r.id === st.id ? " cur" : ""), title: r.name + (r.info ? "\n" + r.info : "") }, typeof r.id === "number" && h("em", { text: r.id, title: T("Id {0}", r.id) }), h("b", { text: r.name || T("(No Name)") }), H !== 26 && h("i", { text: infoText(r.info) }));
      d.style.top = i * H + "px"; d.onclick = e => click(i, e); sp.append(d);
    }
    foot();
  }
  const infoText = t => (UI.lang === "el" ? String(t ?? "").replace("No club", T("No Club")).replace(/^[A-Z][\w/ ]+(?= · )/, m => window.LANG_EL[m] ?? m) : t);
  function fetchPage(i) {
    const p = Math.floor(i / PAGE); if (pages.has(p) || !kind().page) return; const gen = st.gen; pages.set(p, true);
    kind().page(p * PAGE, PAGE).then(r => { if (gen === st.gen) { keep(r); draw(); } }, fail);
  }
  let drawTimer = 0; $("list").addEventListener("scroll", () => { cancelAnimationFrame(drawTimer); drawTimer = requestAnimationFrame(draw); });
  addEventListener("resize", draw);
  async function rowAt(i) { if (!st.rows[i]) { const gen = st.gen, o = Math.floor(i / PAGE) * PAGE, r = await kind().page(o, PAGE); if (gen !== st.gen) return null; keep(r); } return st.rows[i]; }
  async function click(i, e) {
    $("list").focus({ preventScroll: true }); const r = st.rows[i]; if (!r) return;
    if (kind().multi && (e.ctrlKey || e.shiftKey)) {
      if (e.shiftKey) { const [a, b] = [Math.min(st.anchor < 0 ? i : st.anchor, i), Math.max(st.anchor, i)]; if (!e.ctrlKey) st.sel.clear(); for (let k = a; k <= b; k += 1) { const x = await rowAt(k); if (x) st.sel.add(x.id); } }
      else { if (!st.sel.size && st.id !== null) st.sel.add(st.id); st.sel.has(r.id) ? st.sel.delete(r.id) : st.sel.add(r.id); st.anchor = i; }
      draw(); return;
    }
    if (r.id === st.id) { if (st.sel.size) { st.sel.clear(); draw(); } return; }
    if (!(await APP.leave())) return; const at = st.rows.indexOf(r); remember(); st.sel.clear(); st.index = at < 0 ? i : at; st.anchor = st.index; await open(r.id);
  }
  APP.move = async (d, extend) => {
    if (!st.total) return; const i = Math.max(0, Math.min(st.total - 1, st.index + d)); if (i === st.index) return;
    const r = await rowAt(i); if (!r) return;
    if (extend && kind().multi) { if (!st.sel.size) st.anchor = st.index; st.index = i; st.sel.clear(); for (let k = Math.min(st.anchor, i); k <= Math.max(st.anchor, i); k++) { const x = await rowAt(k); if (x) st.sel.add(x.id); } center(); draw(); return; }
    if (!(await APP.leave())) return; st.sel.clear(); st.index = i; st.anchor = i; center(); await open(r.id);
  };
  APP.selectAll = async () => { if (!kind().multi || !st.total) return; st.sel = new Set(await call("staffIds", st.dir, APP.staffFilter())); draw(); };
  /** the people that an action is about: the selected ones, or the open one */
  APP.chosen = () => (st.sel.size ? [...st.sel] : st.id !== null ? [st.id] : []);
  APP.allIds = async () => (kind().page ? call("staffIds", st.dir, APP.staffFilter()) : st.rows.map(r => r.id));
  function foot() {
    const f = $("listfoot"), k = kind(); f.replaceChildren(); $("listcap").textContent = !st.dir ? "" : T("{0} Records", num(st.total));
    if (!st.dir) return;
    if (st.sel.size) f.append(h("span", { text: T("{0} Selected", num(st.sel.size)) }), h("button", { text: T("Edit…"), title: T("Change Many People At Once"), onclick: () => APP.acts.bulk() }), h("button", { text: T("Delete…"), onclick: () => APP.acts.deleteItem() }), h("button", { text: T("Export…"), onclick: () => APP.acts.export() }), h("button", { text: "✕", title: T("Clear The Selection"), onclick: () => { st.sel.clear(); draw(); } }));
    else { if (k.add) f.append(h("button", { text: "+ " + T(k.addLabel), onclick: () => APP.acts.newItem() })); if (k.del) f.append(h("button", { text: T("Delete…"), disabled: st.id === null, onclick: () => APP.acts.deleteItem() })); if (k.multi && st.total) f.append(h("button", { text: T("Select All"), title: "Ctrl+A", onclick: () => APP.selectAll().catch(fail) })); }
  }

  // ---------------------------------------------------------------- search box and filters above the list
  const filterOn = f => Object.entries(f).some(([k, v]) => k !== "text" && (Array.isArray(v) ? v.length : v));
  let qTimer = null;
  async function refilter() { if (!(await APP.leave())) { head(); return; } st.sel.clear(); $("clearfilter").classList.toggle("hide", !(filterOn(filter()) || filter().text)); $("filterbtn").classList.toggle("on", filterOn(filter())); $("list").scrollTop = 0; await load(st.id ?? undefined); }
  APP.refilter = refilter;
  $("q").addEventListener("input", () => { clearTimeout(qTimer); qTimer = setTimeout(() => { filter().text = $("q").value; refilter().catch(fail); }, 220); });
  $("q").addEventListener("keydown", e => { if (e.key === "ArrowDown") { $("list").focus(); e.preventDefault(); } });
  APP.clearFilter = () => { st.filters[st.tab] = {}; head(); return refilter(); };
  $("clearfilter").onclick = () => APP.clearFilter().catch(fail);
  $("filterbtn").onclick = () => { store.set("filterOpen", $("filters").classList.contains("hide")); head(); };
  function head() {
    const k = kind(), f = filter(), ks = $("kindsel"); $("listpane").classList.toggle("hide", !st.dir);
    ks.classList.toggle("hide", st.tab !== "staff"); ks.replaceChildren(h("option", { value: "players", text: T("Players") }), h("option", { value: "nonplayers", text: T("Staff (Managers, Coaches, Scouts, Physios)") })); ks.value = st.staffKind;
    const q = $("q"); q.placeholder = T("Search By Name Or Id"); if (q.value !== (f.text ?? "")) q.value = f.text ?? "";
    const show = !!k.filters && store.get("filterOpen", false), box = $("filters"); box.classList.toggle("hide", !show);
    $("filterbtn").classList.toggle("hide", !k.filters); $("filterbtn").textContent = T("Filter"); $("filterbtn").classList.toggle("on", filterOn(f));
    $("clearfilter").textContent = T("Clear Filter"); $("clearfilter").classList.toggle("hide", !(filterOn(f) || f.text)); box.replaceChildren(); if (!show) return;
    const change = (key, v) => { if ((f[key] ?? "") === v) return; f[key] = v; refilter().catch(fail); };
    for (const x of k.filters()) {
      if (x.type === "pick") { const p = UI.pick(x.kind, f[x.key] ?? "", { placeholder: T("Any") }); p.input.addEventListener("change", () => change(x.key, p.input.dataset.value)); box.append(h("label", { text: T(x.label) }), p); }
      else if (x.type === "select") { const s = h("select", { onchange: () => change(x.key, s.value) }, h("option", { value: "", text: T("Any") }), ...x.options.map(([v, l]) => h("option", { value: v, text: T(l) }))); s.value = f[x.key] ?? ""; box.append(h("label", { text: T(x.label) }), s); }
      else if (x.type === "range") { const mk = key => { let t; return h("input", { value: f[key] ?? "", placeholder: T(key.startsWith("min") ? "From" : "To"), oninput: e => { clearTimeout(t); t = setTimeout(() => change(key, e.target.value.trim()), 350); } }); }; box.append(h("label", { text: T(x.label) }), h("div", { class: "range" }, mk("min" + x.key), mk("max" + x.key))); }
      else if (x.type === "check") box.append(h("label", { class: "wide" }, h("input", { type: "checkbox", checked: !!f[x.key], onchange: e => change(x.key, e.target.checked) }), T(x.label)));
      else { let t; box.append(h("label", { text: T(x.label) }), h("input", { value: f[x.key] ?? "", oninput: e => { clearTimeout(t); t = setTimeout(() => change(x.key, e.target.value.trim()), 350); } })); }
    }
    if (k.conditions) box.append(h("div", { class: "wide" }, h("button", { text: f.conds?.length ? T("Conditions: {0}", f.conds.length) : T("More Conditions…"), onclick: () => APP.acts.conditions() })));
  }
  APP.head = head;
  $("kindsel").addEventListener("change", async e => { const v = e.target.value; if (!(await APP.leave())) { e.target.value = st.staffKind; return; } st.staffKind = v; st.sel.clear(); st.open.staff = undefined; if (filter().position || filter().side) { filter().position = filter().side = ""; } head(); load().catch(fail); });

  // ---------------------------------------------------------------- the open record
  function clear() { st.rec = null; st.forms = {}; $("title").textContent = st.dir ? T(kind().title) : "CM Database Builder"; $("subtitle").textContent = ""; $("subs").replaceChildren(); $("headbtns").replaceChildren(); $("form").replaceChildren(); $("savebar").classList.add("hide"); APP.tips(); nav(); }
  APP.clear = clear;
  async function open(id) {
    st.id = id; st.open[st.tab] = id; draw(); const tab = st.tab, gen = st.gen;
    try { const r = await kind().get(id); if (tab !== st.tab || id !== st.id || gen !== st.gen) return; st.rec = r; st.forms = {}; page(); }
    catch (e) { if (id === st.id) { clear(); fail(e); } }
  }
  APP.refresh = () => load(st.id);
  function page() {
    const k = kind(), r = st.rec, pg = k.pages(r), i = Math.min(st.sub[st.tab] ?? 0, pg.length - 1); $("title").textContent = k.nameOf(r) || T("(No Name)"); $("title").title = $("title").textContent;
    $("subtitle").textContent = [T(k.title), k.infoOf?.(r)].filter(Boolean).join(" · ");
    $("subs").replaceChildren(...(pg.length > 1 ? pg.map((p, n) => h("button", { class: n === i ? "on" : "", role: "tab", text: T(p.label), onclick: () => { st.sub[st.tab] = n; page(); } })) : []));
    $("headbtns").replaceChildren(...(k.buttons?.(r) ?? []));
    st.shown = st.forms[i] ?? null; if (!st.forms[i]) { const f = st.forms[i] = new Form(pg[i]); st.shown = f; Promise.resolve(pg[i].draw(r, f)).catch(e => { if (e.message !== "gone") fail(e); }); }
    $("form").replaceChildren(...st.forms[i].cards); $("form").scrollTop = 0; dirty(); nav();
  }
  APP.page = page;
  /** one page of a record: rounded cards with aligned fields. Every field knows if it was changed. */
  class Form {
    constructor(pg) { this.pg = pg; this.cards = []; this.fields = []; this.rec = st.rec; }
    /** after waiting for data: false when another record is open by now */
    alive() { if (this.rec !== st.rec) throw new Error("gone"); }
    card(title, o = {}) {
      const body = h("div", { class: "fields" + (o.nums ? " nums" : "") }), c = h("section", { class: "card" + (o.wide ? " wide" : "") }, title && h("h3", {}, T(title), o.small && h("small", { text: o.small })), body);
      this.cards.push(c); if (st.shown === this) $("form").append(c);
      const F = this, put = (label, el, note) => { const q = UI.help(label), l = h("label", { title: q ? "" : note ?? (o.nums ? T(label) : "") }, h("span", { text: T(label) }), q); if (o.nums) body.append(h("div", { class: "num" }, l, el)); else body.append(l, el); return el; };
      const reg = (key, input, o2 = {}) => { const f = { key, input, orig: UI.valueOf(input), get: () => UI.valueOf(input), what: o2.what }; F.fields.push(f); const on = () => { input.classList.toggle("changed", f.get() !== f.orig); if (o2.lo !== undefined) { const v = input.value.trim(), n = Number(v); input.classList.toggle("bad", v === "" || !Number.isInteger(n) || n < o2.lo || n > o2.hi); } o2.on?.(f.get()); dirty(); }; input.addEventListener("input", on); input.addEventListener("change", on); f.on = on; return input; };
      return { el: c, body,
        text: (key, label, value, x = {}) => put(label, reg(key, h("input", { value: value ?? "", placeholder: x.placeholder ?? "", maxLength: x.max ?? 200 }), x), x.note),
        num: (key, label, value, lo, hi) => put(label, reg(key, h("input", { value: value ?? "", title: lo + " – " + num(hi) }), { lo, hi }), `${T(label)}: ${lo} – ${num(hi)}`),
        pick: (key, label, kd, value, x = {}) => { const p = UI.pick(kd, value ?? "", { go: x.go === false ? null : APP.goer(kd) }); reg(key, p.input); return put(label, p, x.note); },
        select: (key, label, value, options, x = {}) => { const s = h("select", {}, ...options.map(([v, l]) => h("option", { value: v, text: x.raw ? l : T(l) }))); if (!options.some(([v]) => String(v) === String(value))) s.append(h("option", { value: value ?? "", text: String(value ?? "") })); s.value = String(value ?? ""); return put(label, reg(key, s, x), x.note); },
        check: (key, label, on, x = {}) => put(label, reg(key, h("input", { type: "checkbox", checked: !!on }), x), x.note),
        info: (label, value, go) => { const i = h("input", { value: value ?? "", readOnly: true, tabIndex: -1 }); return put(label, go ? h("div", { class: "pick" }, i, h("button", { text: "→", title: T("Open"), onclick: go })) : i); },
        note: t => c.append(h("p", { class: "note", text: T(t) })), add: (...e) => { c.append(...e.filter(Boolean)); }, buttons: (...b) => c.append(h("div", { class: "btns" }, ...b)) };
    }
    /** something that is not one input: get() gives its value, compared as text */
    custom(key, get) { const orig = JSON.stringify(get()); const f = { key, get, orig, custom: true }; this.fields.push(f); return () => dirty(); }
    changes() { const o = {}; for (const f of this.fields) { const v = f.get(); if (f.custom ? JSON.stringify(v) !== f.orig : v !== f.orig) o[f.key] = v; } return o; }
    all() { return Object.fromEntries(this.fields.map(f => [f.key, f.get()])); }
  }
  const changedForms = () => Object.values(st.forms).filter(f => Object.keys(f.changes()).length);
  APP.isDirty = () => !!st.rec && changedForms().length > 0;
  let failed = "";
  function dirty() { const n = changedForms().reduce((t, f) => t + Object.keys(f.changes()).length, 0); $("savebar").classList.toggle("hide", !n); if (!n) failed = ""; $("saveinfo").className = failed ? "bad" : ""; $("saveinfo").textContent = failed || (n === 1 ? T("1 change is not saved yet.") : T("{0} changes are not saved yet.", n)); $("save").textContent = T("Save"); $("save").title = "Ctrl+S"; $("revert").textContent = T("Revert"); }
  APP.dirty = dirty;
  $("revert").onclick = () => { failed = ""; st.forms = {}; page(); };
  let saving = false;
  /** saves what was changed on every page of the record. Gives false when something is wrong. */
  APP.save = async () => {
    if (saving) return false; document.activeElement?.blur?.(); if (!APP.isDirty()) return true;
    if (document.querySelector("#form input.bad")) { failed = T("The numbers in red are outside their range."); dirty(); return false; }
    saving = true; $("save").disabled = true; const id = st.id, rec = st.rec, tab = st.tab;
    try {
      const forms = changedForms(), ch = {}, all = {}; for (const f of forms) Object.assign(ch, f.changes()); for (const f of Object.values(st.forms)) Object.assign(all, f.all());
      const r = await kind().save(rec, ch, all); if (r && r.ok === false) throw new Error(r.errors.join("\n"));
      failed = ""; st.forms = {}; APP.msg([T("Saved."), ...(r?.notes ?? []).map(say)].join(" ")); await APP.state(); if (tab === st.tab) await load(id); return true;
    } catch (e) { failed = say(e.message); dirty(); APP.state(); return false; } finally { saving = false; $("save").disabled = false; }
  };
  $("save").onclick = () => APP.save();
  /** before going away from a record: true when it is all right to go */
  let asking = null;
  APP.leave = () => asking ??= (async () => {
    if (!APP.isDirty()) return true;
    const a = await UI.ask("Unsaved Changes", T("\"{0}\" has changes that are not saved.", $("title").textContent), ["Save", "Do Not Save", "Cancel"]);
    if (a === 0) return APP.save(); if (a === 1) { st.forms = {}; failed = ""; $("savebar").classList.add("hide"); page(); return true; } return false;
  })().finally(() => { asking = null; });
  APP.callSave = (fn, ...args) => callAs($("title").textContent, fn, st.dir, ...args);
  /** a write from a button or a window: runs it, shows its notes, reloads */
  APP.write = async (label, fn, ...args) => { const r = await callAs(label, fn, st.dir, ...args); if (r && r.ok === false) throw new Error(r.errors.join("\n")); await APP.state(); return r; };

  // ---------------------------------------------------------------- going to another record, back and forward
  const past = [], next = [];
  const here = () => ({ tab: st.tab, id: st.id, sub: st.sub[st.tab] ?? 0 });
  function remember() { if (st.id === null || !st.dir) return; const a = here(), l = past[past.length - 1]; if (!l || l.tab !== a.tab || l.id !== a.id) past.push(a); if (past.length > 100) past.shift(); next.length = 0; }
  function nav() { $("back").disabled = !past.length; $("fwd").disabled = !next.length; $("back").title = T("Back") + " (Alt+Left)"; $("fwd").title = T("Forward") + " (Alt+Right)"; }
  APP.forget = () => { past.length = 0; next.length = 0; };
  APP.go = async (tab, id, sub, quiet) => {
    if (!(await APP.leave())) return false; if (st.home) APP.home(false); if (!quiet) remember(); st.sel.clear(); if (tab !== st.tab) APP.guide = undefined;
    if (tab === "staff") { const p = await call("edGet", st.dir, id); if (!(st.staffKind === "players" ? p.isPlayer : p.isNonPlayer)) st.staffKind = p.isPlayer ? "players" : "nonplayers"; }
    st.tab = tab; if (sub !== undefined) st.sub[tab] = sub; bar(); head(); APP.tips(); await load(id);
    if (st.id !== id) { st.filters[tab] = {}; head(); await load(id); } $("list").focus({ preventScroll: true }); return st.id === id;
  };
  const step = (from, to) => async () => { const x = from[from.length - 1]; if (!x || !(await APP.leave())) return; from.pop(); if (st.id !== null) to.push(here()); await APP.go(x.tab, x.id, x.sub, true).catch(fail); nav(); };
  APP.back = step(past, next); APP.forward = step(next, past); $("back").onclick = APP.back; $("fwd").onclick = APP.forward;
  const GO = { person: "staff", staffperson: "staff", club: "clubs", nation: "nation", comp: "clcmp", stadium: "stadia", city: "cities", continent: "cont" };
  /** opens the record that a picked value names */
  APP.goer = kd => (GO[kd] ? async value => { try { let id = UI.idIn(value); if (id < 0) { const r = await call("pickList", st.dir, kd, value, 400); id = r.rows.find(x => x.value === value)?.id ?? -1; } if (id < 0) throw new Error(T("\"{0}\" is not in the database.", value)); await APP.go(GO[kd], id); } catch (e) { fail(e); } } : null);

  // ---------------------------------------------------------------- the open database
  APP.state = async () => {
    const recent = store.get("recent", []); let s = null; if (st.dir) try { s = await call("appState", st.dir); } catch { /* shown by the list */ }
    st.state = s; window.cm.menuState({ lang: UI.lang, recent, undo: s?.undo ?? "", redo: s?.redo ?? "", tips: store.get("tips", true), theme: document.documentElement.dataset.theme }); APP.homeState(); window.NX?.changed(); $("where").textContent = st.dir; $("where").title = st.dir;
    const b = $("exebtn"); b.classList.toggle("hide", !s?.pending); if (s?.pending) b.textContent = !s.names ? T("The Game Exe Is Out Of Date…") : s.names === 1 ? T("1 Change Waits For The Game Exe…") : T("{0} Changes Wait For The Game Exe…", s.names); b.title = T("Press it when all your changes are ready."); return s;
  };
  $("exebtn").onclick = () => APP.acts.newExe();
  APP.openDb = async dir => {
    if (!(await APP.leave())) return false; if (st.dir && st.dir !== dir && !(await APP.acts.exeReminder())) return false;
    $("msg").className = "busy"; $("msg").textContent = T("Opening the database…"); 
    try { await call("staffPage", dir, { kind: "players" }, 0, 1); }
    catch (e) { const s = await call("appState", dir).catch(() => null); if (!s?.interrupted) { APP.msg(T("This folder cannot be opened as a database: {0}", say(e.message)), true); store.set("recent", store.get("recent", []).filter(x => x !== dir)); APP.state(); return false; } }
    Object.assign(st, { dir, id: null, rec: null, forms: {}, filters: {}, open: {} }); st.sel.clear(); APP.forget(); if (!window.NX.isDraft(dir)) store.set("recent", [dir, ...store.get("recent", []).filter(x => x !== dir)].slice(0, 8)); document.title = dir + " - CM Database Builder"; APP.msg("");
    APP.conts = (await call("edContList", dir).catch(() => [])).map(c => [String(c.cont_id), c.name]); const s = await APP.state(); APP.guide = undefined; if (window.NX.page !== "make") APP.home(store.get("homeFirst", true)); head(); if (s?.interrupted) await APP.acts.interrupted(s.interrupted); await load(); return true;
  };
  /** no database is open any more (a draft that was deleted) */
  APP.closeDb = () => { Object.assign(st, { dir: "", id: null, rec: null, forms: {}, filters: {}, open: {}, rows: [], total: 0, state: null }); st.sel.clear(); APP.forget(); document.title = "CM Database Builder"; clear(); draw(); void APP.state(); };
  /** the theme changes in place: a form with unsaved changes stays as it is */
  APP.setTheme = t => { document.documentElement.dataset.theme = t; localStorage.setItem("theme", t); window.cm.setTheme(t); };
  APP.setLang = async l => { if (!(await APP.leave())) return; UI.lang = l; localStorage.setItem("lang", l); document.documentElement.lang = l; bar(); head(); APP.tips(); await APP.state(); if (st.rec) { st.forms = {}; page(); draw(); } else { clear(); draw(); } };
  APP.start = async () => { document.documentElement.lang = UI.lang; APP.home(); head(); clear(); await APP.state(); const d = await window.cm.initialDir(); if (d) await APP.openDb(d); };

  // ---------------------------------------------------------------- keys
  let typed = "", typedTimer = null;
  document.addEventListener("keydown", async e => {
    if (UI.dialogOpen()) return; const t = e.target, text = /INPUT|TEXTAREA|SELECT/.test(t.tagName), ctrl = e.ctrlKey && !e.altKey, key = e.key.toLowerCase();
    if (text && !t.readOnly) return;
    if (APP.poolOpen()) { if (ctrl && (key === "z" || key === "y")) { e.preventDefault(); APP.poolKeys(key === "y" || e.shiftKey ? "redo" : "undo"); } return; }
    if (ctrl && key === "z") { e.preventDefault(); return e.shiftKey ? APP.acts.redo() : APP.acts.undo(); } if (ctrl && key === "y") { e.preventDefault(); return APP.acts.redo(); }
    if (text || e.altKey || e.metaKey || !st.dir || st.home) return;
    if (ctrl && key === "a") { e.preventDefault(); return APP.selectAll().catch(fail); } if (ctrl) return;
    if (e.key === "Delete") { e.preventDefault(); return APP.acts.deleteItem(); } if (e.key === "Escape" && st.sel.size) { st.sel.clear(); return draw(); }
    const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 15, PageUp: -15, Home: -1e9, End: 1e9 }[e.key];
    if (step && t.tagName !== "BUTTON") { e.preventDefault(); return APP.move(step, e.shiftKey).catch(fail); }
    if (e.key.length !== 1 || (e.key === " " && !typed) || (t.tagName === "BUTTON" && e.key === " ")) return;
    e.preventDefault(); typed += e.key; clearTimeout(typedTimer); typedTimer = setTimeout(async () => { const q = typed; typed = ""; await jump(q).catch(fail); }, 450);
  });
  /** letters typed on the list: the first name that starts with them */
  async function jump(q) {
    let i; if (kind().page) i = (await kind().page(0, 1, q)).index; else { const n = norm(q); i = st.rows.findIndex(r => norm(r.name).startsWith(n)); }
    if (i < 0) return APP.msg(T("No name starts with \"{0}\".", q), true); const r = await rowAt(i); if (!r || !(await APP.leave())) return; remember(); st.sel.clear(); st.index = i; st.anchor = i; center(); await open(r.id);
  }
})();
