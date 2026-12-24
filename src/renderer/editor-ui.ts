// CM Database Tool 3 UI (plain TypeScript, no framework). Every visible text is T("greek", "english").
interface CM {
  pickFolder(title: string, def?: string): Promise<string | null>;
  pickOpen(title: string, filters: { name: string; extensions: string[] }[]): Promise<string | null>;
  pickSave(title: string, def: string, filters: { name: string; extensions: string[] }[]): Promise<string | null>;
  show(p: string): Promise<void>;
  onDrop(fn: (p: string) => void): void;
  call(fn: string, ...args: unknown[]): Promise<{ ok: boolean; result?: any; error?: string }>;
  open(p: string): Promise<string>;
  onProgress(fn: (p: { stage: string; done: number; total: number }) => void): void;
  version(): Promise<string>;
  menuState(st: { lang: string; theme: string }): void;
  onMenu(fn: (action: string) => void): void;
  onAsk(fn: (q: { id: number; type: string; buttons: string[]; defaultId: number; cancelId: number; message: string; detail: string }) => void): void;
  answer(id: number, r: number): void;
}
declare const cm: CM;
import { KEY_NAMES } from "../cm0102-core/db/gamekeys";
// names the game looks up at every start (cm0102.exe set_key_ids): these must keep their long name
const KEY_SET: Record<string, Set<string>> = Object.fromEntries(Object.entries(KEY_NAMES).map(([k, v]) => [k, new Set(v.map(x => x.toLowerCase()))]));
const isKey = (kind: string, name: string) => !!KEY_SET[kind]?.has(String(name ?? "").trim().toLowerCase());
function lockName(w: HTMLElement, kind: string, name: string): HTMLElement {
  if (!isKey(kind, name)) return w;
  const i = w.querySelector("input") as HTMLInputElement | null; if (i) i.disabled = true;
  w.classList.add("locked");
  const lab = w.querySelector("span"); if (lab) lab.textContent += " 🔒";
  w.title = T("Το παιχνίδι ψάχνει αυτό το όνομα σε κάθε εκκίνηση· αν αλλάξει, σταματά με σφάλμα «Unable to find the ... index». Γι' αυτό είναι κλειδωμένο.",
    "The game looks for this name at every start; if it changes, the game stops with \"Unable to find the ... index\". So it is locked.");
  return w;
}
const KEY_NOTE = () => h("div", { class: "small" }, T("🔒 Κλειδωμένο όνομα: το παιχνίδι το ψάχνει με αυτό το όνομα σε κάθε εκκίνηση. Το σύντομο όνομα και ο κωδικός αλλάζουν κανονικά.", "🔒 Locked name: the game looks it up by this name at every start. The short name and the code can be changed."));

// two clubs exchange divisions: the way to promote / relegate when the leagues take a fixed number of clubs
function swapRow(c: any): HTMLElement {
  let other = "";
  const go = async () => {
    if (!other.trim()) return;
    if (!(await ask(T(`Ο ${c.row.long_name} και ο ${other} θα αλλάξουν κατηγορία μεταξύ τους. Συνέχεια;`, `${c.row.long_name} and ${other} will exchange divisions. Go on?`)))) return;
    try {
      const r = await core("edClubSwapDivision", T("Αποθήκευση και επαλήθευση…", "Saving and verifying…"), state.dir, c.club_id, other);
      if (!r.ok) { clubState.errors = r.errors; render(); return; }
      logged("club", `${r.a.club} → ${r.a.division}, ${r.b.club} → ${r.b.division} (swap)`, r.backup);
      toast(T("Έγινε η ανταλλαγή. Αντίγραφο: ", "Swapped. Backup: ") + r.backup);
      await openClub(c.club_id); clubSearch(true);
    } catch (e: any) { clubState.errors = [e.message]; render(); }
  };
  return h("div", { class: "row swap" }, h("span", { class: "small" }, T("⇄ Ανταλλαγή κατηγορίας με:", "⇄ Swap division with:")),
    combo("", state.lookups!.clubs, T("σύλλογος άλλης κατηγορίας", "a club of another division"), v => { other = v; }, "grow", true),
    h("button", { class: "btn small", onclick: go }, T("Ανταλλαγή", "Swap")),
    h("span", { class: "small", title: T("Πολλές λίγκες παίρνουν σταθερό αριθμό ομάδων (π.χ. Premier 20). Αν μια ομάδα φύγει μόνη της, η λίγκα μένει με λιγότερες και το νέο παιχνίδι σταματά με σφάλμα. Η ανταλλαγή κρατά τους αριθμούς ίδιους.", "Many leagues take a fixed number of clubs (e.g. Premier 20). If one club leaves on its own the league is short and a new game stops with an error. A swap keeps the numbers.") }, "ⓘ"));
}


type Attrs = Record<string, any>;
function h(tag: string, attrs: Attrs = {}, ...kids: (Node | string | null | undefined | false)[]): HTMLElement {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") e.className = v; else if (k === "style") e.style.cssText = v; else if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else if (k === "checked" || k === "disabled" || k === "value") (e as any)[k] = v; else e.setAttribute(k, String(v));
  }
  for (const kid of kids) if (kid !== null && kid !== undefined && kid !== false) e.append(kid as any);
  return e;
}
const $ = (id: string) => document.getElementById(id)!;

// ---------------------------------------------------------------- language / theme
type Lang = "el" | "en";
let lang: Lang = (localStorage.getItem("cm.lang") as Lang) || "en";
const T = (el: string, en: string) => (lang === "el" ? el : en);
const num = (n: number) => n.toLocaleString(lang === "el" ? "el" : "en");
function setLang(l: Lang) { lang = l; localStorage.setItem("cm.lang", l); document.documentElement.lang = l; render(); syncMenu(); }
function syncMenu() { try { cm.menuState({ lang, theme }); } catch { /* older preload */ } }
let theme: "dark" | "light" = localStorage.getItem("cm.theme") === "light" ? "light" : "dark";
function applyTheme() { document.documentElement.dataset.theme = theme; }
function setTheme(t: "dark" | "light") { theme = t; localStorage.setItem("cm.theme", t); applyTheme(); render(); syncMenu(); }
applyTheme();
let appVersion = "";

const ICON: Record<string, string> = {
  export: '<path d="M12 3v12"/><path d="M7 8l5-5 5 5"/><path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
  import: '<path d="M12 15V3"/><path d="M7 10l5 5 5-5"/><path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
  blank: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M12 12v6M9 15h6"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  tools: '<path d="M14.7 6.3a4 4 0 0 0-5 5L3 18l3 3 6.7-6.7a4 4 0 0 0 5-5l-2.5 2.5-2.2-.5-.5-2.2z"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7"/><circle cx="12" cy="17" r=".6"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  compare: '<path d="M6 3v18M18 3v18"/><path d="M6 8h12M6 16h12"/>',
  template: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 10h16M10 10v10"/>',
  club: '<path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/>',
  swap: '<path d="M4 8h13l-3-3M20 16H7l3 3"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18"/>',
  check: '<path d="M9 12l2 2 4-4"/><rect x="4" y="4" width="16" height="16" rx="3"/>',
  more: '<path d="M3 20h18M5 20V10l7-5 7 5v10M9 20v-5h6v5"/>',
  backup: '<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/><path d="M12 7v5l3 2"/>',
  db: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>',
  player: '<circle cx="12" cy="7" r="4"/><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1"/>',
  staff: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20v-.5A5.5 5.5 0 0 1 8 14h2a5.5 5.5 0 0 1 5.5 5.5v.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a5 5 0 0 1 4 5v1"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><circle cx="12" cy="7.5" r=".6"/>',
};
const icon = (n: string) => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.innerHTML = ICON[n]; return s as unknown as HTMLElement; };

// ---------------------------------------------------------------- busy overlay, toast, calls
const STAGES: Record<string, [string, string]> = {
  apply: ["Εφαρμογή αλλαγών", "Applying changes"], save: ["Αποθήκευση αρχείων βάσης", "Saving database files"],
  verify: ["Επαλήθευση από το δίσκο", "Verifying from disk"], load: ["Φόρτωση βάσης", "Loading the database"], check: ["Έλεγχος βάσης", "Checking the database"],
  collect: ["Προετοιμασία δεδομένων", "Preparing data"], read: ["Ανάγνωση αρχείου", "Reading the file"], plan: ["Έλεγχος γραμμών", "Checking rows"],
  write: ["Εγγραφή αρχείου", "Writing the file"], roster: ["Ενημέρωση ρόστερ συλλόγων", "Updating club rosters"],
};
function busy(on: boolean, text = T("Επεξεργασία…", "Working…")) { $("busy").classList.toggle("hidden", !on); $("busyText").textContent = text; $("barWrap").classList.add("hidden"); $("busyDetail").textContent = ""; }
function onProgress(p: { stage: string; done: number; total: number }) {
  const s = STAGES[p.stage]; const label = s ? T(s[0], s[1]) : p.stage;
  $("barWrap").classList.remove("hidden");
  const fill = $("barFill");
  if (p.total > 0) { const pct = Math.round((p.done / p.total) * 100); fill.classList.remove("indet"); fill.style.width = pct + "%"; $("busyDetail").textContent = `${label}: ${pct}%`; }
  else { fill.classList.add("indet"); fill.style.width = "40%"; $("busyDetail").textContent = label + "…"; }
}
let toastTimer: any;
function toast(msg: string, action?: { label: string; fn: () => void }) {
  const t = $("toast"); t.textContent = msg + " ";
  if (action) t.append(h("a", { href: "#", onclick: (e: Event) => { e.preventDefault(); action.fn(); } }, action.label));
  t.classList.remove("hidden"); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add("hidden"), 9000);
}
async function core(fn: string, text: string | null, ...args: unknown[]): Promise<any> {
  if (text !== null) busy(true, text);
  try { const r = await cm.call(fn, ...args); if (!r.ok) throw new Error(r.error); return r.result; }
  finally { if (text !== null) busy(false); }
}
function copyText(text: string) {
  const done = () => toast(T("Αντιγράφηκε στο πρόχειρο.", "Copied to the clipboard."));
  const fallback = () => { const ta = document.createElement("textarea"); ta.value = text; document.body.append(ta); ta.select(); try { document.execCommand("copy"); done(); } catch { /* ignore */ } ta.remove(); };
  try { navigator.clipboard.writeText(text).then(done, fallback); } catch { fallback(); }
}
const reportHead = () => `CM Database Tool ${appVersion}` + (state.info ? ` | ${state.info.layout === "v2" ? "V2" : "V1"} | ${state.dir}` : "");
const copyBtn = (get: () => string) => h("button", { class: "btn small", onclick: () => copyText(reportHead() + "\n" + get()) }, T("Αντιγραφή σφάλματος", "Copy error"));
const errBox = (m: string) => h("div", { class: "msg bad" }, "⚠ " + m, " ", copyBtn(() => m));
function dirOf(p: string) { const i = Math.max(p.lastIndexOf("\\"), p.lastIndexOf("/")); return i > 0 ? p.slice(0, i) : ""; }
function inLastDir(name: string) { if (!state.lastDir) return name; return state.lastDir + (state.lastDir.includes("\\") ? "\\" : "/") + name; }
function needDb(m: HTMLElement): boolean {
  if (state.info) return true;
  m.append(h("div", { class: "msg warn" }, T("Διάλεξε πρώτα βάση δεδομένων από την καρτέλα «Βάση δεδομένων».", "First choose a database in the “Database” tab.")), h("button", { class: "btn primary", onclick: () => go("db") }, T("Μετάβαση", "Go")));
  return false;
}

/** text box with its own scrollable suggestion list */
function combo(value: string, items: string[], placeholder: string, onSet: (v: string) => void, cls = "", clearable = false): HTMLElement {
  const input = h("input", { type: "text", value, placeholder, autocomplete: "off", class: "combo-in " + cls }) as HTMLInputElement;
  const menu = h("div", { class: "combo-menu", hidden: "" }) as HTMLElement;
  let act = -1, shown: string[] = [];
  const close = () => { menu.hidden = true; act = -1; };
  const pick = (v: string) => { input.value = v; onSet(v); close(); };
  const paint = () => {
    const q = input.value.trim().toLowerCase();
    const starts = items.filter(x => x.toLowerCase().startsWith(q)), inside = q ? items.filter(x => !x.toLowerCase().startsWith(q) && x.toLowerCase().includes(q)) : [];
    shown = [...starts, ...inside].slice(0, 300);
    menu.replaceChildren(...(shown.length ? shown.map((x, i) => { const d = h("div", { class: "combo-item" + (i === act ? " act" : "") }, x); d.addEventListener("mousedown", ev => { ev.preventDefault(); pick(x); }); return d; })
      : [h("div", { class: "combo-none" }, T("Δεν βρέθηκε κάτι", "Nothing found"))]));
    menu.hidden = false;
    const r = input.getBoundingClientRect(), below = window.innerHeight - r.bottom - 12, above = r.top - 12, up = below < 220 && above > below;
    menu.classList.toggle("up", up); menu.style.maxHeight = Math.max(120, Math.min(280, up ? above : below)) + "px";
    const a = menu.querySelector(".act") as HTMLElement | null; if (a) a.scrollIntoView({ block: "nearest" });
  };
  input.addEventListener("input", () => { act = -1; onSet(input.value); paint(); });
  input.addEventListener("focus", paint);
  input.addEventListener("blur", close);
  input.addEventListener("keydown", (ev: KeyboardEvent) => {
    if (ev.key === "ArrowDown") { ev.preventDefault(); act = Math.min(shown.length - 1, act + 1); paint(); }
    else if (ev.key === "ArrowUp") { ev.preventDefault(); act = Math.max(0, act - 1); paint(); }
    else if (ev.key === "Enter" && act >= 0 && shown[act]) { ev.preventDefault(); pick(shown[act]); }
    else if (ev.key === "Escape") close();
  });
  const x = clearable ? h("button", { class: "clearx", title: T("Καθαρισμός", "Clear"), "aria-label": T("Καθαρισμός", "Clear"), onmousedown: (ev: Event) => { ev.preventDefault(); input.value = ""; onSet(""); close(); } }, "✕") : null;
  return h("div", { class: "combo" + (clearable ? " has-x" : "") }, input, menu, x);
}
/** in-page yes/no box; the native confirm() leaves inputs dead on Windows until the window is minimised and restored */
function ask(msg: string, yes = T("Ναι", "Yes"), no = T("Όχι", "No")): Promise<boolean> {
  return new Promise(res => {
    const done = (v: boolean) => { box.remove(); res(v); };
    const box = h("div", { class: "askwrap" }, h("div", { class: "askbox card" }, h("div", { class: "askmsg" }, msg),
      h("div", { class: "row" }, h("span", { class: "grow" }), no ? h("button", { class: "btn", onclick: () => done(false) }, no) : "", h("button", { class: "btn primary", id: "askyes", onclick: () => done(true) }, yes))));
    box.addEventListener("keydown", (e: KeyboardEvent) => { if (e.key === "Escape") done(false); });
    document.body.append(box);
    (document.getElementById("askyes") as HTMLElement).focus();
  });
}
/** in-page box with any buttons (the main process asks through it instead of a Windows message box); resolves with the button index */
function askChoice(msg: string, detail: string, buttons: string[], defaultId = 0, cancelId = 0, kind = "question"): Promise<number> {
  return new Promise(res => {
    document.querySelector(".askwrap.main-ask")?.remove();
    const done = (v: number) => { box.remove(); res(v); };
    const btns = buttons.map((b, i) => h("button", { class: "btn" + (i === defaultId ? " primary" : "") + (kind === "warning" && i !== defaultId ? " danger" : ""), onclick: () => done(i) }, b));
    const box = h("div", { class: "askwrap main-ask" }, h("div", { class: "askbox card" },
      h("div", { class: "row" }, h("span", { class: "askicon " + kind }, kind === "warning" ? "!" : "?"), h("div", { class: "askmsg grow" }, msg)),
      detail ? h("div", { class: "askdetail small" }, detail) : "",
      h("div", { class: "row" }, h("span", { class: "grow" }), ...btns)));
    box.addEventListener("keydown", (e: KeyboardEvent) => { if (e.key === "Escape") done(cancelId); });
    document.body.append(box);
    (btns[defaultId] as HTMLElement | undefined)?.focus();
  });
}
function twoStep(label: string, sure: string, fn: () => void, cls = "btn danger"): HTMLElement {
  const b = h("button", { class: cls }, label);
  let armed = false;
  b.addEventListener("click", () => { if (!armed) { armed = true; b.textContent = sure; setTimeout(() => { armed = false; b.textContent = label; }, 5000); } else fn(); });
  return b;
}

const TOOLS_STATE = { repair: null as any, backups: null as any, restore: null as any, dupKind: "players", dup: null as any, cmpDir: "", cmpKind: "players", cmp: null as any, cmpSel: {} as Record<string, boolean>, cmpFilter: "", cmpShown: 200, cmpRes: null as any, keepRes: false, tplRes: null as any, keepN: 5, pruneRes: null as any, cmpFix: true, cmpAllNew: false, cmpAllChanged: false, cmpStatus: "", dupDel: {} as Record<number, boolean>, delRes: null as any, simKind: "players", simTol: 1, simDist: 1, simNation: true, simSyn: "", sim: null as any, simDel: {} as Record<number, boolean>, simRes: null as any, idx: null as any, qKind: "players", q: null as any };
// ---------------------------------------------------------------- state
type Kind = "players" | "nonplayers";
interface HistLine { year: string; club: string; loan: boolean; apps: string; goals: string; warnings?: string[] }
interface Draft { kind: Kind; fields: Record<string, string> }
const state = {
  tab: "db" as "db" | "players" | "nonplayers" | "clubs" | "world" | "more" | "loans" | "export" | "import" | "templates" | "check" | "dups" | "compare" | "backups" | "blank" | "adapt" | "help" | "about",
  dir: "",   // no database until one is chosen (the last folder is only where the folder dialog starts)
  info: null as any,
  lookups: null as null | { nations: string[]; clubs: string[]; jobs: Record<number, string>; meta: { player: any[]; nonplayer: any[]; staff: any[] } },
  list: {
    players: { q: "", f: {} as any, sort: "name", desc: false, offset: 0, res: null as any, sel: new Set<number>() },
    nonplayers: { q: "", f: {} as any, sort: "name", desc: false, offset: 0, res: null as any, sel: new Set<number>() },
  },
  cur: null as any,                  // the person open in the editor panel (edGet result) or null
  creating: null as Kind | null,     // a new person is being filled in
  ptab: "main",
  pending: new Map<number, Draft>(), // unsaved field changes per staff id
  histEdit: new Map<number, HistLine[]>(), // unsaved career histories per staff id
  newDraft: {} as Record<string, string>,
  errors: [] as string[],
  nameIdx: [] as { kind: string; index: number; file: number; used?: number }[],
  orphans: { players: 0, nonplayers: 0 },
  // export / import / blank / tools (from CM Database Tool 2.x)
  exportKind: "players", exportFmt: "xlsx",
  importKind: "players", importFile: "", onlyProblems: true, mode: "", advOpen: false,
  opt: { allowCreate: false, matchByName: false, deriveFromValue: false, autoFix: true, skipInvalid: false, ignoreStaffId: false, fallbackNation: "", defaultDob: "" } as any,
  report: null as any, previewKey: "", annotated: null as any,
  skipRows: null as number[] | null, aliases: {} as Record<string, string>, dupTicks: {} as Record<number, boolean>,
  exportNation: "", exportClub: "", pureStaff: false, lastDir: "",
  tools: TOOLS_STATE,
  adapt: { src: "", game: localStorage.getItem("cm.adaptGame") || "", out: "", plan: null as any, off: {} as Record<string, boolean>, full: false, text: true, move: true, exe: localStorage.getItem("cm.adaptExe") || "", hide: true, lgOff: {} as Record<string, boolean>, glOff: {} as Record<string, boolean>, res: null as any, err: "", shown: 150 },
  blank: { src: "", dst: "", eraseStaff: true, keepPlayers: false, eraseHistory: false, result: null as any },
};
const SETTINGS_KEYS = ["exportKind", "exportFmt", "importKind", "mode", "onlyProblems", "lastDir", "opt"] as const;
function saveSettings() { try { const o: any = {}; for (const k of SETTINGS_KEYS) o[k] = (state as any)[k]; localStorage.setItem("cm.settings", JSON.stringify(o)); } catch { /* ignore */ } }
try { const sv = JSON.parse(localStorage.getItem("cm.settings") || "{}"); for (const k of SETTINGS_KEYS) if (k in sv) (state as any)[k] = k === "opt" ? { ...(state as any).opt, ...sv[k] } : sv[k]; } catch { /* ignore */ }
const PAGE = 200;
const dirtyCount = () => [...state.pending.values()].reduce((a, d) => a + Object.keys(d.fields).length, 0) + state.histEdit.size;
window.addEventListener("beforeunload", e => { if (dirtyCount() > 0) { e.preventDefault(); e.returnValue = ""; } });

// ---------------------------------------------------------------- field labels
const L: Record<string, [string, string]> = {
  first_name: ["Όνομα", "First name"], second_name: ["Επώνυμο", "Second name"], common_name: ["Κοινό όνομα", "Common name"],
  dob: ["Ημ. γέννησης", "Date of birth"], nation1: ["Εθνικότητα", "Nationality"], nation2: ["2η εθνικότητα", "2nd nationality"],
  club: ["Σύλλογος", "Club"], club_job: ["Θέση στον σύλλογο", "Job at club"], contract_start: ["Ένταξη στον σύλλογο", "Joined club"], contract_end: ["Λήξη συμβολαίου", "Contract ends"],
  value: ["Αξία (£)", "Value (£)"], wage: ["Μισθός (£/εβδ.)", "Wage (£/week)"], caps: ["Συμμετοχές εθνικής", "Int. caps"], goals: ["Γκολ εθνικής", "Int. goals"],
  ca: ["Τρέχουσα ικανότητα (CA)", "Current ability (CA)"], pa: ["Δυνατότητα (PA)", "Potential ability (PA)"], home_rep: ["Φήμη στη χώρα", "Home reputation"],
  current_rep: ["Τρέχουσα φήμη", "Current reputation"], world_rep: ["Παγκόσμια φήμη", "World reputation"], squad_number: ["Νούμερο φανέλας", "Squad number"],
};
const NICE: Record<string, string> = { importantmatches: "Important matches", injuryproneness: "Injury proneness", naturalfitness: "Natural fitness", leftfoot: "Left foot", rightfoot: "Right foot",
  longshots: "Long shots", oneonones: "One on ones", freekicks: "Free kicks", offtheball: "Off the ball", throwins: "Throw ins", workrate: "Work rate", teamwork: "Teamwork",
  judgingplayer: "Judging players", judgingpotential: "Judging potential", tacticalknowledge: "Tactical knowledge", manhandling: "Man handling", goalkeepers: "Goalkeepers" };
const label = (k: string) => NICE[k] ? NICE[k] : (L[k] ? T(L[k][0], L[k][1]) : k.replace(/_/g, " ").replace(/^./, c => c.toUpperCase()));
const BASE_FIELDS = ["first_name", "second_name", "common_name", "dob", "nation1", "nation2", "club", "club_job", "contract_start", "contract_end", "value", "wage", "caps", "goals"];
const POS_FIELDS = ["gk", "sw", "d", "dm", "wb", "m", "am", "st", "right", "left", "centre", "fr"];
const POS_LABEL: Record<string, string> = { gk: "GK", sw: "SW", d: "D", dm: "DM", wb: "WB", m: "M", am: "AM", st: "ST", right: T("Δεξιά", "Right"), left: T("Αριστερά", "Left"), centre: T("Κέντρο", "Centre"), fr: T("Ελεύθερος ρόλος", "Free role") };
const dmy = (v: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v); return m ? `${m[3]}/${m[2]}/${m[1]}` : v; };
const DATE_FIELDS = new Set(["dob", "contract_start", "contract_end"]);

// ---------------------------------------------------------------- navigation
type NavItem = [typeof state.tab, string, string];
const NAV = (): [string, NavItem[]][] => [
  ["", [["db", T("Βάση δεδομένων", "Database"), "db"]]],
  [T("Επεξεργασία", "Edit"), [["players", T("Παίκτες", "Players"), "player"], ["nonplayers", T("Staff", "Staff"), "staff"], ["clubs", T("Σύλλογοι", "Clubs"), "club"],
    ["world", T("Έθνη & Διοργανώσεις", "Nations & Competitions"), "globe"], ["more", T("Γήπεδα, βραβεία, διαιτητές", "Stadiums, Awards, Officials"), "more"], ["loans", T("Δανεισμοί & μεταγραφές", "Loans & Transfers"), "swap"]]],
  ["Excel", [["export", T("Εξαγωγή", "Export"), "export"], ["import", T("Εισαγωγή", "Import"), "import"], ["templates", T("Πρότυπα XLSX", "XLSX Templates"), "template"]]],
  [T("Συντήρηση", "Maintenance"), [["check", T("Έλεγχος βάσης", "Check Database"), "check"], ["dups", T("Διπλά & παρόμοια", "Duplicates & Similar"), "copy"], ["compare", T("Σύγκριση βάσεων", "Compare Databases"), "compare"],
    ["backups", T("Αντίγραφα & ιστορικό", "Backups & Log"), "backup"], ["blank", T("Κενή βάση", "Blank Database"), "blank"], ["adapt", T("Προσαρμογή στο CM0102", "Adapt To CM0102"), "compare"]]],
  ["", [["help", T("Οδηγίες", "Guide"), "help"], ["about", T("Σχετικά", "About"), "info"]]],
];
function go(tab: typeof state.tab) {
  if (tab === state.tab) return;
  state.tab = tab; state.cur = null; state.ptab = "main"; state.creating = null; state.errors = [];
  render();
  if ((tab === "players" || tab === "nonplayers") && state.info && !state.list[tab].res) search(tab, 0);
  if (tab === "clubs" && state.info && (!clubState.res || clubState.ver !== dataVer)) void refreshClubScreen();
  if (tab === "world" && state.info) worldLoad();
  if (tab === "more" && state.info) moreLoad();
  if (tab === "backups" && state.info) backupsLoad();
  if (tab === "loans" && state.info) loansLoad();
  if (tab === "dups" && state.info && !dupSrc.groups && dupState.sub === "exact") loadDups();
}
function renderNav() {
  const nav = $("nav"); nav.replaceChildren();
  for (const [group, items] of NAV()) {
    nav.append(group ? h("div", { class: "navgroup" }, group) : h("div", { class: "navgap" }));
    for (const [id, lab, ic] of items) nav.append(h("button", { class: state.tab === id ? "active" : "", onclick: () => go(id) }, icon(ic), lab));
  }
  nav.append(h("div", { class: "langs" }, h("span", {}, T("Θέμα", "Theme")),
    h("button", { class: "lg" + (theme === "dark" ? " on" : ""), onclick: () => setTheme("dark") }, T("Σκούρο", "Dark")), h("button", { class: "lg" + (theme === "light" ? " on" : ""), onclick: () => setTheme("light") }, T("Ανοιχτό", "Light"))),
  h("div", { class: "langs" }, h("span", {}, T("Γλώσσα", "Language")),
    h("button", { class: "lg" + (lang === "el" ? " on" : ""), onclick: () => setLang("el") }, "Ελληνικά"), h("button", { class: "lg" + (lang === "en" ? " on" : ""), onclick: () => setLang("en") }, "English")));
  if (state.info && undoInfo) nav.append(h("button", { class: "undo-btn", title: T(`Αναίρεση: ${undoInfo.summary}`, `Undo: ${undoInfo.summary}`), onclick: doUndo }, icon("undo"), T("Αναίρεση τελευταίας αλλαγής", "Undo last change")));
  const f = $("sideDb"); f.replaceChildren();
  if (state.info) f.append(h("b", {}, state.dir), `${num(state.info.players)} ${T("παίκτες", "players")} · ${num(state.info.nonPlayers)} staff`);
  else f.append(T("Δεν έχει επιλεγεί βάση", "No database selected"));
}
function render() {
  saveSettings(); renderNav();
  const m = $("main"); m.replaceChildren();
  ({ db: viewDb, players: viewPeople, nonplayers: viewPeople, clubs: viewClubs, world: viewWorld, more: viewMore, loans: viewLoans, export: viewExport, import: viewImport, templates: viewTemplates, check: viewCheck, dups: viewDupsScreen, compare: viewCompare, blank: viewBlank, adapt: viewAdapt, help: viewHelp, backups: viewBackups, about: viewAbout } as Record<string, (m: HTMLElement) => void>)[state.tab](m);
  refreshSaveBar();
}

function resetAfterPeopleChange() { peopleIdx = null; for (const k of ["players", "nonplayers"] as Kind[]) { state.list[k].res = null; state.list[k].sel.clear(); } state.cur = null; dupState.groups = null; dupSrc.groups = null; }
// ---------------------------------------------------------------- undo
let undoInfo: { id: string; when: string; action: string; summary: string } | null = null;
async function refreshUndo() { try { undoInfo = state.dir ? await core("edUndoInfo", null, state.dir) : null; } catch { undoInfo = null; } renderNav(); }
async function doUndo() {
  if (!undoInfo) return;
  if (dirtyCount() && !(await ask(T("Υπάρχουν αλλαγές που δεν σώθηκαν· θα χαθούν. Συνέχεια;", "There are unsaved changes; they will be lost. Go on?")))) return;
  const when = new Date(undoInfo.when).toLocaleString(lang === "el" ? "el-GR" : "en-GB");
  if (!(await ask(T(`Αναίρεση της αλλαγής της ${when}:\n${undoInfo.summary.slice(0, 400)}\n\nΤα αρχεία γυρίζουν όπως ήταν πριν από αυτή. Η τωρινή κατάσταση κρατιέται σε αντίγραφο.`,
    `Undo the change of ${when}:\n${undoInfo.summary.slice(0, 400)}\n\nThe files go back to how they were before it. The current state is kept in a backup.`), T("Αναίρεση", "Undo"), T("Άκυρο", "Cancel")))) return;
  try {
    const r = await core("edUndo", T("Αναίρεση…", "Undoing…"), state.dir, undoInfo.id); dataVer++;
    toast(T(`Αναιρέθηκε: ${r.undone.summary.slice(0, 120)}`, `Undone: ${r.undone.summary.slice(0, 120)}`));
    const keepTab = state.tab; await openDb(state.dir); state.tab = keepTab; clubState.res = null; loansState.data = null;
    await refreshUndo(); go("db"); if (keepTab !== "db") go(keepTab);
  } catch (e: any) { toast(e.message); await refreshUndo(); }
}

// ---------------------------------------------------------------- loans and future transfers (player_setup.cfg)
const loansState = { data: null as any, onlyBad: false, onlyStop: false, sel: new Set<number>(), edit: null as any, errors: [] as string[], now: null as any };
async function loansLoad() { try { loansState.data = await core("edSetupList", T("Ανάγνωση player_setup.cfg…", "Reading player_setup.cfg…"), state.dir); } catch (e: any) { toast(e.message); } render(); }
const idOf = (label: string) => { const m = /\(id (\d+)\)\s*$/.exec(label); return m ? Number(m[1]) : NaN; };
function viewLoans(m: HTMLElement) {
  m.append(h("div", { class: "row ed-head" }, h("h1", { class: "grow" }, T("Δανεισμοί & μεταγραφές", "Loans & transfers"))));
  if (!state.info) { m.append(h("div", { class: "msg warn" }, T("Διάλεξε πρώτα βάση δεδομένων.", "Choose a database first."))); return; }
  m.append(h("p", { class: "sub" }, T("Οι δανεισμοί και οι μελλοντικές μεταγραφές βρίσκονται στο player_setup.cfg του φακέλου Data και εφαρμόζονται όταν ξεκινάς νέο παιχνίδι. Ο έλεγχος κάθε γραμμής κάνει ό,τι κάνει το παιχνίδι: ποιον θα βρει, αν θα την αγνοήσει, αν θα σταματήσει.",
    "Loans and future transfers live in player_setup.cfg of the Data folder and are applied when you start a new game. Each line is checked the way the game reads it: whom it finds, whether it skips it, whether it stops.")));
  m.append(transferNowCard());
  const d = loansState.data;
  if (!d) { m.append(h("div", { class: "small" }, T("Φόρτωση…", "Loading…"))); return; }
  if (!d.exists) m.append(h("div", { class: "msg warn" }, T("Δεν υπάρχει player_setup.cfg σε αυτόν τον φάκελο· θα δημιουργηθεί με την πρώτη γραμμή.", "There is no player_setup.cfg in this folder; it is created with the first line.")));
  const items: any[] = d.items, sel = loansState.sel;
  const bad = items.filter(i => i.problems.length), stops = items.filter(i => i.problems.some((p: any) => p.level === "stop"));
  const shown = loansState.onlyStop ? stops : loansState.onlyBad ? bad : items;
  m.append(h("div", { class: "row" },
    h("button", { class: "btn primary", onclick: () => { loansState.edit = { line: null, kind: "loan", person: "", to: "", start: "01/07/2001", end: "30/06/2002" }; loansState.errors = []; render(); } }, T("+ Δανεισμός", "+ Loan")),
    h("button", { class: "btn", onclick: () => { loansState.edit = { line: null, kind: "future", person: "", to: "", start: "01/01/2002", fee: "-1", wages: "-1", years: "3" }; loansState.errors = []; render(); } }, T("+ Μελλοντική μεταγραφή", "+ Future transfer")),
    h("span", { class: "grow" }),
    h("label", { class: "small" }, h("input", { type: "checkbox", checked: loansState.onlyBad, onchange: (e: any) => { loansState.onlyBad = e.target.checked; render(); } }), T(` μόνο με πρόβλημα (${bad.length})`, ` only with a problem (${bad.length})`)),
    h("label", { class: "small" }, h("input", { type: "checkbox", checked: loansState.onlyStop, onchange: (e: any) => { loansState.onlyStop = e.target.checked; render(); } }), T(` μόνο όσες σταματούν το παιχνίδι (${stops.length})`, ` only those that stop the game (${stops.length})`)),
    h("span", { class: "small" }, Object.entries(d.others).map(([k, v]) => `${k} ${v}`).join(" · "))));
  if (stops.length) m.append(h("div", { class: "msg bad" }, T(`⛔ ${stops.length} γραμμές σταματούν το παιχνίδι. Διόρθωσέ τες ή σβήσ' τες.`, `⛔ ${stops.length} lines stop the game. Fix or delete them.`)));
  if (loansState.edit) m.append(setupForm());
  m.append(h("div", { class: "selbar" }, h("span", { class: "small" }, T("Επιλογή:", "Select:")),
    h("button", { class: "btn small", onclick: () => { shown.forEach(i => sel.add(i.line)); render(); } }, T("όλες", "all")),
    h("button", { class: "btn small", onclick: () => { sel.clear(); stops.forEach(i => sel.add(i.line)); render(); } }, T("όσες σταματούν το παιχνίδι", "those that stop the game")),
    sel.size ? h("button", { class: "btn small", onclick: () => { sel.clear(); render(); } }, T("καμία", "none")) : "",
    h("span", { class: "sep" }),
    sel.size ? twoStep(T(`Διαγραφή ${sel.size}`, `Delete ${sel.size}`), T("Σίγουρα; Πάτα ξανά", "Sure? Click again"), () => saveSetup([...sel].map(line => ({ line, input: null })), `Deleted ${sel.size} lines of player_setup.cfg`), "btn small danger") : h("span", { class: "small" }, T(`${items.length} γραμμές`, `${items.length} lines`))));
  const row = (it: any) => {
    const lv = it.problems.some((p: any) => p.level === "stop") ? "stop" : it.problems.length ? "warn" : "ok";
    return h("tr", { class: sel.has(it.line) ? "hsel" : "" },
      h("td", { class: "c" }, h("input", { type: "checkbox", checked: sel.has(it.line), onchange: (e: any) => { e.target.checked ? sel.add(it.line) : sel.delete(it.line); render(); } })),
      h("td", {}, it.kind === "loan" ? T("Δανεισμός", "Loan") : T("Μεταγραφή", "Transfer")),
      h("td", {}, h("b", {}, [it.common, `${it.first} ${it.last}`.trim()].filter(Boolean).join(" / ")), it.staff_id !== null ? h("div", { class: "small" }, `→ ${it.person} (id ${it.staff_id})`) : ""),
      h("td", {}, it.club || h("span", { class: "small" }, T("(κανένας)", "(none)"))), h("td", {}, it.to),
      h("td", { class: "small" }, it.kind === "loan" ? `${it.start} – ${it.end}` : `${it.start} · ${it.fee === "-1" ? T("τίμημα: παιχνίδι", "fee: game") : "£" + num(Number(it.fee))} · ${it.years} ${T("χρ.", "yrs")}`),
      h("td", {}, lv === "ok" ? h("span", { class: "chip ok" }, "✔") : h("div", {}, ...it.problems.map((p: any) => h("div", { class: "small " + (p.level === "stop" ? "bad-t" : "warn-t") }, (p.level === "stop" ? "⛔ " : "⚠ ") + p.text)))),
      h("td", {}, h("button", { class: "btn small", title: T("Αλλαγή", "Edit"), onclick: () => {
        loansState.edit = { line: it.line, kind: it.kind, person: it.staff_id !== null ? `${it.person} (id ${it.staff_id})` : "", to: it.to, start: it.start, end: it.end, fee: it.fee, wages: it.wages, years: it.years };
        loansState.errors = []; render(); window.scrollTo(0, 0);
      } }, "✎")));
  };
  m.append(h("div", { class: "card" }, h("div", { class: "tbl" }, h("table", { class: "loans" },
    h("thead", {}, h("tr", {}, ...["", T("Τύπος", "Type"), T("Παίκτης", "Player"), T("Από", "From"), T("Προς", "To"), T("Ημερομηνίες", "Dates"), T("Κατάσταση", "Status"), ""].map(x => h("th", {}, x)))),
    h("tbody", {}, ...shown.map(row))))));
}
function setupForm(): HTMLElement {
  const e = loansState.edit, loan = e.kind === "loan";
  const fld = (k: string, l: string, ph = "") => h("label", { class: "fld" }, h("span", {}, l), h("input", { type: "text", value: e[k] ?? "", placeholder: ph, oninput: (ev: any) => { e[k] = ev.target.value; } }));
  const personBox = h("div", {});
  people().then(list => { personBox.replaceChildren(combo(e.person, list, T("όνομα παίκτη…", "player name…"), v => { e.person = v; }, "", true)); });
  const save = (giveCommon = false) => {
    const staff_id = idOf(e.person);
    if (!Number.isInteger(staff_id)) { loansState.errors = [T("Διάλεξε παίκτη από τη λίστα.", "Choose a player from the list.")]; render(); return; }
    const input: any = { kind: e.kind, staff_id, to: e.to, start: e.start, giveCommon };
    if (loan) input.end = e.end; else Object.assign(input, { fee: e.fee, wages: e.wages, years: e.years });
    saveSetup([{ line: e.line, input }], `${e.line === null ? "Added" : "Changed"} ${loan ? "loan" : "future transfer"}: ${e.person} → ${e.to}`);
  };
  return h("div", { class: "card" },
    h("div", { class: "ed-name" }, e.line === null ? (loan ? T("Νέος δανεισμός", "New loan") : T("Νέα μελλοντική μεταγραφή", "New future transfer")) : T(`Αλλαγή γραμμής ${e.line + 1}`, `Edit line ${e.line + 1}`)),
    loansState.errors.length ? h("div", { class: "msg bad" }, ...loansState.errors.map(x => h("div", {}, x)),
      loansState.errors.some(x => /give him his full name as common name/.test(x))
        ? h("div", { class: "row" }, h("span", { class: "small grow" }, T("Ο παίκτης παίρνει ως Common name το πλήρες όνομά του: στο παιχνίδι φαίνεται ακριβώς ίδιος, και η γραμμή βρίσκει μόνο αυτόν.", "The player gets his full name as Common name: the game shows him exactly as before, and the line finds only him.")),
            h("button", { class: "btn primary", onclick: () => save(true) }, T("Δώσ' του κοινό όνομα και αποθήκευσε", "Give him a common name and save")))
        : "") : "",
    h("div", { class: "fgrid" },
      h("label", { class: "fld" }, h("span", {}, T("Παίκτης", "Player")), personBox),
      h("label", { class: "fld" }, h("span", {}, loan ? T("Δανεισμός στον", "Loaned to") : T("Νέος σύλλογος", "New club")), combo(e.to, state.lookups!.clubs, T("σύλλογος…", "club…"), v => { e.to = v; }, "", true)),
      fld("start", loan ? T("Από (ΗΗ/ΜΜ/ΕΕΕΕ)", "From (DD/MM/YYYY)") : T("Ημερομηνία μεταγραφής", "Transfer date"), "DD/MM/YYYY"),
      ...(loan ? [fld("end", T("Έως (ΗΗ/ΜΜ/ΕΕΕΕ)", "Until (DD/MM/YYYY)"), "DD/MM/YYYY")]
        : [fld("fee", T("Τίμημα £ (-1 = το αποφασίζει το παιχνίδι)", "Fee £ (-1 = the game decides)")), fld("wages", T("Μισθός £/εβδ. (-1 = παιχνίδι)", "Wages £/week (-1 = game)")), fld("years", T("Χρόνια συμβολαίου (1–10)", "Contract years (1–10)"))])),
    h("div", { class: "small" }, loan
      ? T("Το παιχνίδι υπογράφει τον δανεισμό μόνο αν η ημερομηνία έναρξης του νέου παιχνιδιού (14/07/2001) είναι μέσα στο διάστημα. Χρονιές 1980–2010. Ο σημερινός σύλλογος του παίκτη γράφεται αυτόματα, για να βρει το παιχνίδι τον σωστό.",
        "The game signs the loan only if the start day of a new game (14/07/2001) is inside the period. Years 1980–2010. The player's current club is written automatically so the game finds the right person.")
      : T("Η μεταγραφή γίνεται μέσα στο παιχνίδι την ημερομηνία που βάζεις (μετά τις 14/07/2001, έως το 2010).", "The transfer happens in the game on the date you give (after 14/07/2001, up to 2010).")),
    h("div", { class: "row" }, h("span", { class: "grow" }), h("button", { class: "btn", onclick: () => { loansState.edit = null; render(); } }, T("Άκυρο", "Cancel")), h("button", { class: "btn primary", onclick: () => save() }, T("Αποθήκευση", "Save"))));
}
async function saveSetup(changes: any[], summary: string) {
  try {
    const r = await core("edSetupSave", T("Αποθήκευση player_setup.cfg…", "Saving player_setup.cfg…"), state.dir, changes);
    if (!r.ok) { loansState.errors = r.errors; render(); return; }
    logged("setup", summary, r.backup);
    toast(T("Αποθηκεύτηκε. Αντίγραφο: ", "Saved. Backup: ") + r.backup);
    loansState.edit = null; loansState.errors = []; loansState.sel.clear();
    await loansLoad();
  } catch (e: any) { loansState.errors = [e.message]; render(); }
}
/** a transfer that happens now, in the database: new club and contract, with the club's place check */
function transferNowCard(): HTMLElement {
  const t = loansState.now ?? (loansState.now = { person: "", club: "", end: "30/06/2004", open: false });
  if (!t.open) return h("div", { class: "row" }, h("button", { class: "btn small", onclick: () => { t.open = true; render(); } }, T("⇄ Μεταγραφή τώρα (στη βάση)…", "⇄ Transfer now (in the database)…")));
  const personBox = h("div", {});
  people().then(list => { personBox.replaceChildren(combo(t.person, list, T("όνομα…", "name…"), v => { t.person = v; }, "", true)); });
  const go2 = async () => {
    const sid = idOf(t.person);
    if (!Number.isInteger(sid)) { toast(T("Διάλεξε άτομο από τη λίστα.", "Choose a person from the list.")); return; }
    try {
      const p = await core("edGet", null, state.dir, sid);
      const kind = p.isPlayer ? "players" : "nonplayers";
      const fields: Record<string, string> = { club: t.club.trim() || "none", contract_start: "01/07/2001" };
      if (t.club.trim()) fields.contract_end = t.end;
      const r = await core("edSave", T("Μεταγραφή και επαλήθευση…", "Transferring and verifying…"), state.dir, { edits: [{ staff_id: sid, kind, fields }], history: [] });
      if (!r.ok) { const place = r.errors.find((x: string) => /no free place: \{/.test(x)); if (place) placeError(place); else toast(r.errors.join(" · ")); return; }
      logged("transfer", `${p.name}: ${p.base.club || "free"} → ${t.club || "free agent"}${t.club ? `, contract until ${t.end}` : ""}`, r.backups);
      toast(T(`Έγινε: ${p.name} → ${t.club || "ελεύθερος"}`, `Done: ${p.name} → ${t.club || "free agent"}`));
      t.person = ""; state.info = await core("dbInfo", null, state.dir); for (const k of ["players", "nonplayers"] as Kind[]) state.list[k].res = null; clubState.res = null;
      await loansLoad();
    } catch (e: any) { placeError(e.message) ?? toast(e.message); }
  };
  return h("div", { class: "card" }, h("div", { class: "ed-name" }, T("⇄ Μεταγραφή τώρα", "⇄ Transfer now")),
    h("div", { class: "fgrid" }, h("label", { class: "fld" }, h("span", {}, T("Άτομο", "Person")), personBox),
      h("label", { class: "fld" }, h("span", {}, T("Νέος σύλλογος (άδειο = ελεύθερος)", "New club (empty = free agent)")), combo(t.club, state.lookups!.clubs, T("σύλλογος…", "club…"), v => { t.club = v; }, "", true)),
      h("label", { class: "fld" }, h("span", {}, T("Λήξη συμβολαίου", "Contract until")), h("input", { type: "text", value: t.end, placeholder: "DD/MM/YYYY", oninput: (e: any) => { t.end = e.target.value; } }))),
    h("div", { class: "small" }, T("Αλλάζει τον σύλλογο στη βάση από την αρχή του παιχνιδιού, με τον έλεγχο ελεύθερων θέσεων. Η δουλειά του ατόμου μένει ίδια.", "Changes the club in the database from the start of the game, with the free-place check. The person's job stays the same.")),
    h("div", { class: "row" }, h("span", { class: "grow" }), h("button", { class: "btn", onclick: () => { t.open = false; render(); } }, T("Κλείσιμο", "Close")), h("button", { class: "btn primary", onclick: go2 }, T("Μεταγραφή", "Transfer"))));
}

// ---------------------------------------------------------------- database tab
async function openDb(dir: string) {
  if (dirtyCount() && !(await ask(T("Υπάρχουν αλλαγές που δεν σώθηκαν. Να χαθούν;", "There are unsaved changes. Discard them?")))) return;
  try {
    const info = await core("dbInfo", T("Έλεγχος βάσης…", "Checking the database…"), dir);
    state.dir = dir; state.info = info; localStorage.setItem("cm.dir", dir); state.report = null; state.annotated = null; if (!state.blank.src) state.blank.src = dir;
    state.lookups = await core("edLookups", null, dir);
    state.nameIdx = await core("edNameIndexCheck", null, dir);
    state.orphans = await core("edOrphans", null, dir);
    undoInfo = await core("edUndoInfo", null, dir).catch(() => null);
    resetEdits(); for (const k of ["players", "nonplayers"] as Kind[]) { state.list[k].res = null; state.list[k].sel.clear(); }
  } catch (e: any) { state.info = null; toast(T("Η βάση δεν φορτώθηκε: ", "The database could not be loaded: ") + e.message); }
  render();
}
function resetEdits() { state.pending.clear(); state.histEdit.clear(); state.cur = null; state.creating = null; state.errors = []; state.newDraft = {}; }
function stat(n: number | string, l: string, cls = "") { return h("div", { class: "stat " + cls }, h("div", { class: "n" }, typeof n === "number" ? num(n) : n), h("div", { class: "l" }, l)); }
function viewDb(m: HTMLElement) {
  m.append(h("h1", {}, T("Βάση δεδομένων", "Database")), h("p", { class: "sub" }, T("Διάλεξε τον φάκελο Data του παιχνιδιού (αυτόν με το index.dat). Τίποτα δεν γράφεται μέχρι να πατήσεις «Αποθήκευση»· πριν από κάθε αποθήκευση κρατιέται αντίγραφο ασφαλείας στον φάκελο cm0102db_backup.", "Choose the game's Data folder (the one with index.dat). Nothing is written until you press “Save”; before every save a backup is kept in the cm0102db_backup folder.")));
  m.append(h("div", { class: "card" }, h("div", { class: "row" },
    h("div", { class: "path" + (state.dir ? "" : " empty") }, state.dir || T("Κανένας φάκελος", "No folder")),
    h("button", { class: "btn primary", onclick: () => pickDb() }, T("Επιλογή φακέλου…", "Choose folder…")),
    state.dir && h("button", { class: "btn", onclick: () => openDb(state.dir) }, T("Επαναφόρτωση", "Reload")))));
  const i = state.info;
  if (!i) return;
  m.append(h("div", { class: "card" }, h("h3", {}, T("Περιεχόμενο", "Contents")), h("div", { class: "grid stats" },
    stat(i.players, T("Παίκτες", "Players")), stat(i.nonPlayers, T("Staff (μη παίκτες)", "Staff (non-players)")), stat(i.clubs, T("Σύλλογοι", "Clubs")), stat(i.nations, T("Έθνη", "Nations")), stat(i.layout === "v2" ? "V2" : "V1", T("Μορφή", "Format")))));
  if (state.nameIdx.length) m.append(h("div", { class: "msg warn" },
    T(`⚠ Υπάρχουν ονόματα που το παιχνίδι δεν βλέπει (το index.dat μετράει λιγότερα από όσα έχουν τα αρχεία ονομάτων) και τα χρησιμοποιούν ${state.nameIdx.reduce((n, x) => n + (x.used ?? 0), 0)} άτομα. Αυτά δεν εμφανίζονται σωστά στο παιχνίδι. `,
      `⚠ Some names are not seen by the game (index.dat counts fewer than the name files hold) and ${state.nameIdx.reduce((n, x) => n + (x.used ?? 0), 0)} people use them. They do not show up right in the game. `),
    h("button", { class: "btn small primary", onclick: async () => {
      try { const r = await core("edRepairNameIndex", T("Διόρθωση…", "Repairing…"), state.dir); toast(T("Διορθώθηκε. Αντίγραφο: ", "Repaired. Backup: ") + r.backup); state.nameIdx = await core("edNameIndexCheck", null, state.dir); render(); }
      catch (e: any) { toast(e.message); } } }, T("Διόρθωση τώρα", "Repair now"))));
  // player / staff records that belong to nobody: harmless, in nearly every community database (9-18 records); shown only under Check database
  if (i.interrupted) m.append(h("div", { class: "msg bad" }, T(`⚠ Μια προηγούμενη εγγραφή διακόπηκε. Επανέφερε το αντίγραφο ${i.interrupted.backup} από το «Αντίγραφα & ιστορικό» πριν κάνεις αλλαγές.`, `⚠ An earlier write was interrupted. Restore the backup ${i.interrupted.backup} in “Backups & log” before editing.`)));
  else if (i.problems.length) m.append(h("div", { class: "msg bad" }, T("Προβλήματα στα αρχεία:", "Problems in the files:"), h("ul", { class: "errs" }, ...i.problems.map((p: string) => h("li", {}, p)))));
  else m.append(h("div", { class: "msg ok" }, T("✔ Η βάση φορτώθηκε. Πήγαινε στους «Παίκτες» ή στο «Staff».", "✔ The database is loaded. Go to “Players” or “Staff”.")),
    h("div", { class: "row" }, h("button", { class: "btn primary", onclick: () => go("players") }, T("Παίκτες", "Players")), h("button", { class: "btn", onclick: () => go("nonplayers") }, "Staff")));
  if (!i.problems.length && !i.interrupted) m.append(h("div", { class: "card" }, h("div", { class: "row" },
    h("div", { class: "grow" }, h("b", {}, T("🎮 Έτοιμη για παιχνίδι;", "🎮 Ready to play?")),
      h("div", { class: "small" }, T("Τρέχει όλους τους ελέγχους και λέει αν κάτι θα σταματήσει το παιχνίδι (ονόματα που ψάχνει, κατηγορίες, θέσεις συλλόγων, δανεισμοί του player_setup.cfg…).", "Runs every check and tells you if anything will stop the game (names it looks for, divisions, club places, loans of player_setup.cfg…)."))),
    h("button", { class: "btn primary", onclick: readyCheck }, T("Έλεγχος πριν το παιχνίδι", "Check before playing")))));
}

// ---------------------------------------------------------------- list
function filterArgs(kind: Kind): any {
  const f: any = {};
  for (const [k, v] of Object.entries(state.list[kind].f)) if (k !== "conds" && v !== "" && v !== undefined && v !== null) f[k] = ["minAge", "maxAge", "minCa", "minPa", "job"].includes(k) ? Number(v) : v;
  const conds = (state.list[kind].f.conds ?? []).filter((c: any) => String(c.value).trim() !== "");
  if (conds.length) f.conds = conds;
  return f;
}
/** one "field op value" line of the advanced search */
function condRow(kind: Kind, c: any, i: number): HTMLElement {
  const m = state.lookups!.meta, L = state.list[kind];
  const names = kind === "players" ? ["ca", "pa", "home_rep", "current_rep", "world_rep", ...POS_FIELDS, ...playerAttrNames(m.player)] : ["ca", "pa", "home_rep", "current_rep", "world_rep", ...staffAttrNames(m.nonplayer)];
  const all = [...names, ...hiddenNames(m.staff), "value", "wage", "caps", "goals"];
  return h("div", { class: "row condrow" }, h("span", { class: "small" }, T("και", "and")),
    h("select", { onchange: (e: any) => { c.field = e.target.value; liveSearch(kind, 0); } }, ...all.map(k => h("option", { value: k, selected: c.field === k ? "" : undefined }, POS_LABEL[k] ?? label(k)))),
    h("select", { onchange: (e: any) => { c.op = e.target.value; liveSearch(kind, 0); } }, ...[">=", "<=", "=", "!="].map(o => h("option", { value: o, selected: c.op === o ? "" : undefined }, o === ">=" ? "≥" : o === "<=" ? "≤" : o === "!=" ? "≠" : "="))),
    h("input", { type: "number", class: "num", value: c.value, oninput: (e: any) => { c.value = e.target.value; liveSearch(kind, 500); } }),
    h("button", { class: "btn small", title: T("Αφαίρεση", "Remove"), onclick: () => { L.f.conds.splice(i, 1); render(); liveSearch(kind, 0); } }, "✕"));
}
let lastClick: { kind: Kind; idx: number } | null = null;
async function selectAllResults(kind: Kind) {
  const L = state.list[kind];
  try { const ids: number[] = await core("edListIds", T("Επιλογή όλων…", "Selecting all…"), state.dir, kind, L.q, filterArgs(kind)); for (const id of ids) L.sel.add(id); }
  catch (e: any) { toast(e.message); }
  render();
}
let searchSeq = 0, searchTimer: any = null;
/** searches as you type: waits a moment after the last key, shows only the newest result and redraws only the list */
function liveSearch(kind: Kind, delay = 300) {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => search(kind, 0, true), delay);
}
async function search(kind: Kind, offset: number, quiet = false) {
  const L = state.list[kind]; L.offset = offset;
  const f = filterArgs(kind), seq = ++searchSeq;
  const ind = document.getElementById("searching"); if (ind) ind.hidden = false;
  let res: any;
  try { res = await core("edList", quiet ? null : T("Αναζήτηση…", "Searching…"), state.dir, kind, L.q, f, L.sort, L.desc, offset, PAGE); }
  catch (e: any) { res = { error: e.message }; }
  if (seq !== searchSeq) return;   // an older search finishing late
  L.res = res;
  if (quiet) refreshList(kind); else render();
}
function refreshList(kind: Kind) {
  const old = document.getElementById("listpane");
  if (old && state.tab === kind) old.replaceWith(listPane(kind)); else render();
}
function viewPeople(m: HTMLElement) {
  const kind = state.tab as Kind, L = state.list[kind], pl = kind === "players";
  m.append(h("div", { class: "row ed-head" },
    h("h1", { class: "grow" }, pl ? T("Παίκτες", "Players") : T("Staff", "Staff")),
    saveBar()));
  if (!state.info) { m.append(h("div", { class: "msg warn" }, T("Διάλεξε πρώτα βάση δεδομένων.", "Choose a database first.")), h("button", { class: "btn primary", onclick: () => go("db") }, T("Μετάβαση", "Go there"))); return; }
  // filters
  const lk = state.lookups!;
  const setF = (k: string, list: string[]) => (v: string) => { L.f[k] = v; if (v === "" || list.includes(v)) liveSearch(kind, 0); };
  const numIn = (k: string, ph: string) => h("input", { type: "number", class: "num", placeholder: ph, value: L.f[k] ?? "", oninput: (e: any) => { L.f[k] = e.target.value; liveSearch(kind, 500); } });
  m.append(h("div", { class: "card ed-filters" },
    h("div", { class: "row" },
      h("div", { class: "combo has-x grow" },
        h("input", { type: "text", id: "q", value: L.q, placeholder: T("Όνομα, σύλλογος, έθνος ή staff_id… (ψάχνει όσο γράφεις)", "Name, club, nation or staff_id… (searches as you type)"), oninput: (e: any) => { L.q = e.target.value; liveSearch(kind); }, onkeydown: (e: any) => { if (e.key === "Enter") { clearTimeout(searchTimer); search(kind, 0, true); } } }),
        h("button", { class: "clearx", title: T("Καθαρισμός", "Clear"), onclick: () => { L.q = ""; ($("q") as HTMLInputElement).value = ""; search(kind, 0, true); } }, "✕")),
      h("button", { class: "btn", onclick: () => startCreate(kind) }, pl ? T("+ Νέος παίκτης", "+ New player") : T("+ Νέο staff", "+ New staff"))),
    h("div", { class: "row ed-frow" },
      combo(L.f.nation ?? "", lk.nations, T("Έθνος", "Nation"), setF("nation", lk.nations), "f-combo", true),
      h("select", { title: T("Ποια εθνικότητα κοιτάζει το φίλτρο έθνους", "Which nationality the nation filter looks at"), onchange: (e: any) => { L.f.nationWhich = e.target.value; if (L.f.nation) liveSearch(kind, 0); } },
        ...[["any", T("1η ή 2η εθνικότητα", "1st or 2nd nationality")], ["first", T("μόνο 1η εθνικότητα", "1st nationality only")], ["second", T("μόνο 2η εθνικότητα", "2nd nationality only")]].map(([v, l]) => h("option", { value: v, selected: (L.f.nationWhich ?? "any") === v ? "" : undefined }, l))),
      combo(L.f.club ?? "", lk.clubs, T("Σύλλογος", "Club"), setF("club", lk.clubs), "f-combo", true),
      pl ? h("select", { onchange: (e: any) => { L.f.position = e.target.value; liveSearch(kind, 0); } }, h("option", { value: "" }, T("Θέση: όλες", "Position: any")), ...["GK", "SW", "D", "DM", "WB", "M", "AM", "ST"].map(p => h("option", { value: p, selected: L.f.position === p ? "" : undefined }, p)))
        : h("select", { onchange: (e: any) => { L.f.job = e.target.value; liveSearch(kind, 0); } }, h("option", { value: "" }, T("Θέση εργασίας: όλες", "Job: any")), ...Object.entries(lk.jobs).filter(([j]) => !["11"].includes(j)).map(([j, n]) => h("option", { value: j, selected: String(L.f.job) === j ? "" : undefined }, n))),
      h("span", { class: "small" }, T("Ηλικία", "Age")), numIn("minAge", T("από", "from")), numIn("maxAge", T("έως", "to")),
      numIn("minCa", "CA ≥"), numIn("minPa", "PA ≥"),
      h("button", { class: "btn small", onclick: () => { (L.f.conds ??= []).push({ field: pl ? "finishing" : "coaching", op: ">=", value: "" }); render(); } }, T("+ Συνθήκη", "+ Condition")),
      h("button", { class: "btn small", onclick: () => { L.f = {}; L.q = ""; render(); search(kind, 0, true); } }, T("Καθαρισμός όλων", "Clear all"))),
    ...(L.f.conds ?? []).map((c: any, i: number) => condRow(kind, c, i))));
  const wrap = h("div", { class: "ed-split" });
  m.append(wrap);
  wrap.append(listPane(kind), h("div", { class: "ed-panel card", id: "panel" }, panelContent()));
}
function listPane(kind: Kind): HTMLElement {
  const L = state.list[kind], r = L.res, pane = h("div", { class: "ed-list card", id: "listpane" });
  if (!r) { pane.append(h("div", { class: "small" }, T("Φόρτωση…", "Loading…"))); return pane; }
  if (r.error) { pane.append(h("div", { class: "msg bad" }, r.error)); return pane; }
  const pl = kind === "players";
  const cols: [string, string][] = pl
    ? [["name", T("Όνομα", "Name")], ["club", T("Σύλλογος", "Club")], ["nation", T("Έθνος", "Nation")], ["position", T("Θέση", "Pos")], ["age", T("Ηλικία", "Age")], ["ca", "CA"], ["pa", "PA"], ["value", T("Αξία", "Value")]]
    : [["name", T("Όνομα", "Name")], ["club", T("Σύλλογος", "Club")], ["job", T("Θέση", "Job")], ["nation", T("Έθνος", "Nation")], ["age", T("Ηλικία", "Age")], ["ca", "CA"]];
  const sortBy = (k: string) => { if (k === "position" || k === "job") return; if (L.sort === k) L.desc = !L.desc; else { L.sort = k; L.desc = ["ca", "pa", "value"].includes(k); } search(kind, 0); };
  const pageIds: number[] = r.rows.map((x: any) => x.staff_id);
  const allOnPage = pageIds.length > 0 && pageIds.every(id => L.sel.has(id));
  const headCk = h("input", { type: "checkbox", title: T("Όλοι σε αυτή τη σελίδα", "Everyone on this page"), checked: allOnPage,
    onclick: () => { for (const id of pageIds) allOnPage ? L.sel.delete(id) : L.sel.add(id); render(); } });
  const head = h("tr", {}, h("th", { class: "ck" }, headCk), ...cols.map(([k, l]) => h("th", { class: k === "position" || k === "job" ? "" : "sortable", onclick: () => sortBy(k) }, l + (L.sort === k ? (L.desc ? " ▾" : " ▴") : ""))));
  const body = h("tbody", {});
  for (const row of r.rows) {
    const sel = state.cur && state.cur.staff_id === row.staff_id;
    const idx = body.children.length;
    const ck = h("input", { type: "checkbox", checked: L.sel.has(row.staff_id), onclick: (e: MouseEvent) => {
      e.stopPropagation();
      const on = (e.target as HTMLInputElement).checked;
      if (e.shiftKey && lastClick && lastClick.kind === kind) {   // shift+click: the whole range from the last box clicked
        const [a, b] = [Math.min(lastClick.idx, idx), Math.max(lastClick.idx, idx)];
        for (let i = a; i <= b; i++) on ? L.sel.add(pageIds[i]) : L.sel.delete(pageIds[i]);
        lastClick = { kind, idx }; render(); return;
      }
      on ? L.sel.add(row.staff_id) : L.sel.delete(row.staff_id);
      lastClick = { kind, idx }; renderDelBar(kind);
    } });
    const tr = h("tr", { class: "click" + (sel ? " hl" : "") + (state.pending.has(row.staff_id) || state.histEdit.has(row.staff_id) ? " dirty" : ""), onclick: () => openPerson(row.staff_id) },
      h("td", { class: "ck" }, ck), ...cols.map(([k]) => h("td", { class: ["ca", "pa", "value", "age"].includes(k) ? "r" : "" }, k === "value" ? (row.value ? "£" + num(row.value) : "") : String(row[k] ?? ""))));
    body.append(tr);
  }
  pane.append(
    h("div", { class: "row" }, h("b", {}, T(`${num(r.total)} αποτελέσματα`, `${num(r.total)} results`)), h("span", { class: "small", id: "searching", hidden: "" }, T("αναζήτηση…", "searching…")), h("span", { class: "grow" }),
      h("button", { class: "btn small", disabled: L.offset <= 0, onclick: () => search(kind, Math.max(0, L.offset - PAGE)) }, "◀"),
      h("span", { class: "small" }, `${num(Math.min(r.total, L.offset + 1))}–${num(Math.min(r.total, L.offset + r.rows.length))}`),
      h("button", { class: "btn small", disabled: L.offset + PAGE >= r.total, onclick: () => search(kind, L.offset + PAGE) }, "▶")),
    h("div", { id: "delbar", class: "selbar" }),
    h("div", { class: "tbl ed-tbl" }, h("table", {}, h("thead", {}, head), body)));
  setTimeout(() => renderDelBar(kind));
  return pane;
}
function renderDelBar(kind: Kind) {
  const bar = document.getElementById("delbar"); if (!bar) return;
  const L = state.list[kind], sel = L.sel, total = L.res?.total ?? 0;
  bar.replaceChildren();
  bar.append(h("span", { class: "small" }, T("Επιλογή:", "Select:")),
    h("button", { class: "btn small", title: T("Shift+κλικ σε κουτάκι επιλέγει όλο το διάστημα", "Shift+click on a box selects the whole range"), onclick: () => { for (const x of L.res.rows) sel.add(x.staff_id); render(); } }, T("σελίδα", "page")),
    h("button", { class: "btn small", onclick: () => selectAllResults(kind) }, T(`όλα τα αποτελέσματα (${num(total)})`, `all results (${num(total)})`)),
    sel.size ? h("button", { class: "btn small", onclick: () => { sel.clear(); render(); } }, T("καμία", "none")) : "",
    h("span", { class: "sep" }));
  if (!sel.size) { bar.append(h("span", { class: "small" }, T("Shift+κλικ = διάστημα", "Shift+click = range"))); return; }
  const blocked = dirtyCount() > 0;
  bar.append(h("b", { class: "selcount" }, T(`${num(sel.size)} επιλεγμένοι`, `${num(sel.size)} selected`)),
    blocked ? "" : h("button", { class: "btn small primary", onclick: () => bulkDialog(kind) }, T("Μαζική αλλαγή", "Bulk change")),
    blocked ? "" : h("button", { class: "btn small", onclick: () => historyDeleteDialog(kind) }, T("Σβήσε ιστορικό", "Delete history")),
    blocked ? h("span", { class: "small" }, T("αποθήκευσε πρώτα τις αλλαγές", "save your changes first"))
      : twoStep(T(`Διαγραφή ${num(sel.size)}`, `Delete ${num(sel.size)}`), T("Σίγουρα; Πάτα ξανά", "Sure? Click again"), () => doDelete(kind), "btn small danger"));
  (bar.lastChild as HTMLElement).title = T("Όσοι έρχονται μετά παίρνουν νέο staff_id. Το ιστορικό των υπολοίπων κρατιέται· σβήνει μόνο των διαγραμμένων. Κρατιέται αντίγραφο ασφαλείας.", "Everybody after them gets a new staff_id. Everybody else's history is kept; only the deleted people's goes. A backup is kept.");
}
/** change one field for everybody selected */
function bulkDialog(kind: Kind) {
  const sel = state.list[kind].sel, m = state.lookups!.meta, pl = kind === "players";
  const opt = (k: string, l?: string) => h("option", { value: k }, l ?? (POS_LABEL[k] ?? label(k)));
  const group = (l: string, ks: string[]) => { const g = h("optgroup", { label: l }); for (const k of ks) g.append(opt(k)); return g; };
  const TEXT = ["club", "nation1", "nation2", "contract_start", "contract_end"];
  const fieldSel = h("select", {},
    group(T("Βασικά", "Basics"), ["club", "nation1", "nation2", "contract_start", "contract_end", "value", "wage", "caps", "goals"]),
    group(T("Ικανότητα και φήμη", "Ability and reputation"), ["ca", "pa", "home_rep", "current_rep", "world_rep"]),
    ...(pl ? [group(T("Θέσεις", "Positions"), POS_FIELDS), group(T("Χαρακτηριστικά", "Attributes"), playerAttrNames(m.player))]
      : [group(T("Χαρακτηριστικά staff", "Staff attributes"), staffAttrNames(m.nonplayer))]),
    group(T("Κρυφά", "Hidden"), hiddenNames(m.staff))) as HTMLSelectElement;
  const modeSel = h("select", {}, h("option", { value: "set" }, T("Βάλε την τιμή", "Set to")), h("option", { value: "add" }, T("Πρόσθεσε", "Add")), h("option", { value: "sub" }, T("Αφαίρεσε", "Subtract"))) as HTMLSelectElement;
  let value = "";
  const valBox = h("div", { class: "grow" });
  const hint = h("div", { class: "small" });
  const paintValue = () => {
    const k = fieldSel.value, text = TEXT.includes(k);
    modeSel.disabled = text; if (text) modeSel.value = "set";
    value = "";
    const meta = [...m.player, ...m.nonplayer, ...m.staff].find((x: any) => x.name === k);
    valBox.replaceChildren(k === "club" ? combo("", state.lookups!.clubs, T("(άδειο = ελεύθεροι)", "(empty = free agents)"), v => { value = v; }, "", true)
      : k === "nation1" || k === "nation2" ? combo("", state.lookups!.nations, k === "nation2" ? T("(άδειο = καμία)", "(empty = none)") : "", v => { value = v; }, "", true)
      : h("input", { type: text ? "text" : "number", placeholder: text ? T("ΗΗ/ΜΜ/ΕΕΕΕ", "DD/MM/YYYY") : meta ? `${meta.lo}–${meta.hi}` : "", oninput: (e: any) => { value = e.target.value; }, style: "width:100%" }));
    hint.textContent = text ? "" : T("Οι τιμές μένουν μέσα στα όρια του πεδίου (π.χ. 1–20).", "Values stay inside the field's range (e.g. 1–20).");
  };
  fieldSel.addEventListener("change", paintValue);
  const close = () => box.remove();
  const box = h("div", { class: "askwrap" }, h("div", { class: "askbox card" },
    h("div", { class: "ed-name" }, T(`Μαζική αλλαγή σε ${num(sel.size)} ${pl ? "παίκτες" : "staff"}`, `Bulk change for ${num(sel.size)} ${pl ? "players" : "staff"}`)),
    h("div", { class: "fgrid bulkgrid" }, h("label", { class: "fld" }, h("span", {}, T("Πεδίο", "Field")), fieldSel), h("label", { class: "fld" }, h("span", {}, T("Τι να γίνει", "What")), modeSel)),
    h("label", { class: "fld" }, h("span", {}, T("Τιμή", "Value")), valBox), hint,
    h("div", { class: "small", style: "margin:8px 0" }, T("Ισχύουν όλοι οι έλεγχοι (π.χ. ελεύθερες θέσεις συλλόγου) και κρατιέται αντίγραφο ασφαλείας.", "All checks apply (e.g. free club places) and a backup is kept.")),
    h("div", { class: "row" }, h("span", { class: "grow" }), h("button", { class: "btn", onclick: close }, T("Άκυρο", "Cancel")),
      h("button", { class: "btn primary", onclick: async () => {
        const k = fieldSel.value;
        if (!TEXT.includes(k) && value.trim() === "") { toast(T("Γράψε μια τιμή.", "Enter a value.")); return; }
        close();
        try {
          const r = await core("edBulk", T(`Αλλαγή σε ${num(sel.size)}…`, `Changing ${num(sel.size)}…`), state.dir, kind, [...sel], k, modeSel.value, value);
          if (!r.ok) {
            const place = r.errors.find((e: string) => /no free place: \{/.test(e));
            if (place) placeError(place); else { state.errors = r.errors; toast(T("Δεν αποθηκεύτηκε τίποτα — δες τα σφάλματα.", "Nothing was saved — see the errors.")); }
            render(); return;
          }
          if (r.changed) logged("bulk", `Bulk change: ${k} ${modeSel.value} ${value} for ${r.changed} ${kind}`, r.backups);
          toast(r.changed ? T(`Άλλαξε σε ${num(r.changed)}. Αντίγραφο: ${r.backups.join(", ")}`, `Changed for ${num(r.changed)}. Backup: ${r.backups.join(", ")}`) : T("Δεν χρειάστηκε καμία αλλαγή.", "Nothing needed to change."));
          state.info = await core("dbInfo", null, state.dir);
          if (state.cur) state.cur = await core("edGet", null, state.dir, state.cur.staff_id);
          await search(kind, state.list[kind].offset);
        } catch (e: any) { placeError(e.message) ?? toast(e.message); }
      } }, T("Εφαρμογή", "Apply")))));
  document.body.append(box);
  paintValue();
}
/** removes the career history of everybody selected (all lines, or only those with an invalid year) */
function historyDeleteDialog(kind: Kind) {
  const sel = state.list[kind].sel;
  let onlyBad = false;
  const close = () => box.remove();
  const box = h("div", { class: "askwrap" }, h("div", { class: "askbox card" },
    h("div", { class: "ed-name" }, T(`Διαγραφή ιστορικού καριέρας για ${num(sel.size)} άτομα`, `Delete the career history of ${num(sel.size)} people`)),
    h("label", { class: "small" }, h("input", { type: "radio", name: "hd", checked: true, onchange: () => { onlyBad = false; } }), T(" όλες τις γραμμές τους", " all their lines")), h("br", {}),
    h("label", { class: "small" }, h("input", { type: "radio", name: "hd", onchange: () => { onlyBad = true; } }), T(" μόνο γραμμές με χρονιά πριν το 1950 ή από το 2002", " only lines with a year before 1950 or from 2002")),
    h("div", { class: "small", style: "margin:8px 0" }, T("Τα άτομα μένουν· σβήνουν μόνο γραμμές ιστορικού. Κρατιέται αντίγραφο ασφαλείας.", "The people stay; only history lines go. A backup is kept.")),
    h("div", { class: "row" }, h("span", { class: "grow" }), h("button", { class: "btn", onclick: close }, T("Άκυρο", "Cancel")),
      h("button", { class: "btn danger", onclick: async () => {
        close();
        try {
          const r = await core("edHistoryDelete", T("Διαγραφή ιστορικού…", "Deleting history…"), state.dir, [...sel], onlyBad);
          if (r.removed) logged("history", `Deleted ${r.removed} career history lines of ${sel.size} ${kind}${onlyBad ? " (invalid years only)" : ""}`, r.backup);
          toast(r.removed ? T(`Σβήστηκαν ${num(r.removed)} γραμμές ιστορικού. Αντίγραφο: ${r.backup}`, `${num(r.removed)} history lines deleted. Backup: ${r.backup}`) : T("Δεν υπήρχε τίποτα να σβηστεί.", "There was nothing to delete."));
          for (const id of sel) state.histEdit.delete(id);
          if (state.cur) state.cur = await core("edGet", null, state.dir, state.cur.staff_id);
          render();
        } catch (e: any) { toast(e.message); }
      } }, T("Διαγραφή", "Delete")))));
  document.body.append(box);
}
async function doDelete(kind: Kind) {
  const sel = state.list[kind].sel;
  try {
    const r = await core("edDelete", T("Διαγραφή και επαλήθευση…", "Deleting and verifying…"), state.dir, [...sel]);
    logged("delete", `Deleted ${r.removed} people (staff_id ${[...sel].slice(0, 20).join(", ")}${sel.size > 20 ? "…" : ""})`, r.backup);
    toast(T(`Διαγράφηκαν ${r.removed}. Αφαιρέθηκαν ${r.historyRemoved} γραμμές ιστορικού. Αντίγραφο: ${r.backup}`, `${r.removed} deleted, ${r.historyRemoved} history lines removed. Backup: ${r.backup}`));
    sel.clear(); state.cur = null;
    state.info = await core("dbInfo", null, state.dir);
    for (const k of ["players", "nonplayers"] as Kind[]) state.list[k].res = null;
    await search(kind, state.list[kind].offset);
  } catch (e: any) { toast(e.message); render(); }
}

// ---------------------------------------------------------------- one person
const nameCache = new Map<number, string>();
let dataVer = 0;   // goes up after every write: screens that keep data re-read it when they are shown again
function logged(action: string, summary: string, backup?: string | string[]) {
  peopleIdx = null; dataVer++; if (state.tab === "clubs") void refreshClubScreen();
  const list = (Array.isArray(backup) ? backup : [backup]).filter(Boolean) as string[];
  if (list.length) core("edLogAdd", null, state.dir, { action, summary, backup: list[0], backups: list }).then(() => refreshUndo()).catch(() => {});
}
async function openPerson(sid: number) {
  profSel.delete("p" + sid);
  try { state.cur = await core("edGet", null, state.dir, sid); nameCache.set(sid, state.cur.name); state.creating = null; state.errors = []; }
  catch (e: any) { toast(e.message); return; }
  render();
}
let cloneOf = "";
function startCreate(kind: Kind, seed: Record<string, string> = {}, from = "") {
  if (dirtyCount()) { toast(T("Αποθήκευσε ή ακύρωσε πρώτα τις αλλαγές.", "Save or discard your changes first.")); return; }
  state.cur = null; state.creating = kind; state.errors = []; state.ptab = "main"; cloneOf = from;
  const m = state.lookups!.meta, d: Record<string, string> = { ca: "100", pa: "120" };
  if (kind === "players") { for (const k of playerAttrNames(m.player)) d[k] = "10"; for (const k of POS_FIELDS) d[k] = "1"; }
  else { d.club_job = "8"; for (const k of staffAttrNames(m.nonplayer)) d[k] = "10"; }
  for (const k of hiddenNames(m.staff)) d[k] = "10";
  state.newDraft = { ...d, ...seed };
  profSel.delete("new");
  render();
}
function kindOf(p: any): Kind { return state.tab === "nonplayers" && p.isNonPlayer ? "nonplayers" : p.isPlayer ? "players" : "nonplayers"; }

function curValue(p: any, k: string): string {
  const kind = kindOf(p), row = kind === "players" ? p.player : p.nonplayer;
  const v = (row && k in row ? row[k] : p.base[k]) ?? "";
  return DATE_FIELDS.has(k) ? dmy(String(v)) : String(v);
}
function setField(sid: number, kind: Kind, k: string, v: string, orig: string, el?: HTMLElement) {
  let d = state.pending.get(sid);
  if (v === orig) { if (d) { delete d.fields[k]; if (!Object.keys(d.fields).length) state.pending.delete(sid); } }
  else { if (!d) { d = { kind, fields: {} }; state.pending.set(sid, d); } d.fields[k] = v; }
  el?.classList.toggle("changed", v !== orig);
  refreshSaveBar();
}

/** where the fields of the panel read and write: an existing person (unsaved changes) or the new-person form */
interface Ctx { key: string; get(k: string): string; set(k: string, v: string): void; changed(k: string): boolean; isPlayer: boolean; isStaff: boolean; jobs(): [string, string][]; }
function personCtx(p: any): Ctx {
  const kind = kindOf(p), sid = p.staff_id;
  const d = () => state.pending.get(sid)?.fields ?? {};
  return {
    key: "p" + sid,
    get: k => (k in d() ? d()[k] : curValue(p, k)), changed: k => k in d(), isPlayer: p.isPlayer, isStaff: p.isNonPlayer,
    set: (k, v) => setField(sid, kind, k, v, curValue(p, k)),
    jobs: () => { const cur = curValue(p, "club_job"); const ok = Object.entries(state.lookups!.jobs).filter(([j]) => sameRecords(p, Number(j)) || j === cur); if (!ok.some(([j]) => j === cur)) ok.unshift([cur, jobName(Number(cur))]); return ok; },
  };
}
function draftCtx(kind: Kind): Ctx {
  const d = state.newDraft, pl = kind === "players";
  return { key: "new", get: k => d[k] ?? "", set: (k, v) => { d[k] = v; }, changed: () => false, isPlayer: pl, isStaff: !pl || ["12", "13", "14", "15"].includes(d.club_job ?? ""),
    jobs: () => Object.entries(state.lookups!.jobs).filter(([j]) => pl ? ["11", "12", "13", "14", "15"].includes(j) : !["11", "12", "13", "14", "15"].includes(j)) };
}
function field(ctx: Ctx, k: string, lo?: number, hi?: number, req = false): HTMLElement {
  const cur = ctx.get(k);
  const wrap = h("label", { class: "fld" + (ctx.changed(k) ? " changed" : "") }, h("span", { title: label(k) }, (POS_LABEL[k] ?? label(k)) + (req ? " *" : "") + (lo !== undefined && hi !== 20 ? ` (${lo}–${hi})` : "")));
  const on = (v: string) => { ctx.set(k, v); wrap.classList.toggle("changed", ctx.changed(k)); };
  let input: HTMLElement;
  if (k === "nation1" || k === "nation2") input = combo(cur, state.lookups!.nations, "", on, "", k === "nation2");
  else if (k === "club") input = combo(cur, state.lookups!.clubs, T("(ελεύθερος)", "(free agent)"), on, "", true);
  else if (k === "club_job") {
    const ok = ctx.jobs(), sel = cur || ok[0]?.[0] || "";
    if (!cur && sel) ctx.set(k, sel);
    input = h("select", { onchange: (e: any) => on(e.target.value), title: T("Για αλλαγή παίκτη ↔ staff χρησιμοποίησε «Αλλαγή ρόλου».", "To turn a player into staff or back, use “Change role”.") },
      ...ok.map(([j, n]) => h("option", { value: j, selected: sel === j ? "" : undefined }, n)));
  }
  else input = h("input", { type: lo !== undefined ? "number" : "text", value: cur, min: lo, max: hi, oninput: (e: any) => on(e.target.value) });
  wrap.append(input);
  if (k === "dob") dobWarn(input, wrap, () => [ctx.isPlayer, ctx.isStaff]);
  return wrap;
}
/** Min / 10 / Max buttons for a group of 1-20 values */
function bulkBar(ctx: Ctx, names: string[]): HTMLElement {
  const all = (v: number) => { for (const k of names) ctx.set(k, String(v)); render(); };
  return h("div", { class: "bulk" }, h("span", { class: "small" }, T("Όλα:", "All:")),
    h("button", { class: "btn small", onclick: () => all(1) }, "Min (1)"), h("button", { class: "btn small", onclick: () => all(10) }, "10"), h("button", { class: "btn small", onclick: () => all(20) }, "Max (20)"));
}
const LANES = ["gk", "sw", "d", "dm", "wb", "m", "am", "st"], SIDES = ["right", "left", "centre"];
const PROFILES: [string, string, string][] = [["GK", "gk", ""], ["SW", "sw", "centre"], ["DL", "d", "left"], ["DC", "d", "centre"], ["DR", "d", "right"], ["WBL", "wb", "left"], ["WBR", "wb", "right"],
  ["DML", "dm", "left"], ["DMC", "dm", "centre"], ["DMR", "dm", "right"], ["ML", "m", "left"], ["MC", "m", "centre"], ["MR", "m", "right"],
  ["AML", "am", "left"], ["AMC", "am", "centre"], ["AMR", "am", "right"], ["ST", "st", "centre"]];
/** chosen position profiles per person ("p<staff_id>" or "new"); kept while the person is open */
const profSel = new Map<string, Set<string>>();
/** position profiles: click to choose / un-choose; the chosen ones get 20 in their position and side, everything else 1.
 *  The game combines every chosen position with every chosen side, so e.g. DC + AML also makes him DL and AMC:
 *  those are shown dimmed ("also"). */
function profileBar(ctx: Ctx): HTMLElement {
  const v = (k: string) => Number(ctx.get(k) || 0);
  const isOn = ([, lane, side]: [string, string, string]) => v(lane) >= 15 && (!side || v(side) >= 15);
  if (!profSel.has(ctx.key)) profSel.set(ctx.key, new Set(PROFILES.filter(isOn).map(x => x[0])));
  const sel = profSel.get(ctx.key)!;
  const toggle = (name: string) => {
    sel.has(name) ? sel.delete(name) : sel.add(name);
    const picked = PROFILES.filter(x => sel.has(x[0]));
    const lanes = new Set(picked.map(x => x[1])), sides = new Set(picked.map(x => x[2]).filter(Boolean));
    for (const l of LANES) ctx.set(l, lanes.has(l) ? "20" : "1");
    for (const sd of SIDES) ctx.set(sd, sides.has(sd) ? "20" : "1");
    render();
  };
  return h("div", {},
    h("div", { class: "profiles" }, ...PROFILES.map(x => {
      const chosen = sel.has(x[0]), also = !chosen && isOn(x);
      return h("button", { class: "pchip" + (chosen ? " on" : also ? " also" : ""), title: also ? T("Βγαίνει από τον συνδυασμό των θέσεων που διάλεξες", "Comes from combining the positions you chose") : "", onclick: () => toggle(x[0]) }, x[0]);
    }), h("button", { class: "btn small", onclick: () => { sel.clear(); for (const k of [...LANES, ...SIDES]) ctx.set(k, "1"); render(); } }, T("Καμία", "None"))),
    h("div", { class: "small" }, T("Κλικ για επιλογή / ξε-επιλογή. Αχνές: θέσεις που βγαίνουν μόνες τους από τον συνδυασμό (το παιχνίδι συνδυάζει κάθε θέση με κάθε πλευρά).", "Click to choose / un-choose. Dimmed: positions that follow from the combination (the game pairs every position with every side).")));
}
function playerAttrNames(meta: any[]): string[] { return meta.filter((x: any) => !["ca", "pa", "home_rep", "current_rep", "world_rep", "squad_number", ...POS_FIELDS].includes(x.name)).map((x: any) => x.name); }
function staffAttrNames(meta: any[]): string[] { return meta.filter((x: any) => x.hi === 20 && x.name !== "home_rep").map((x: any) => x.name); }
const hiddenNames = (meta: any[]): string[] => meta.filter((x: any) => x.hi === 20).map((x: any) => x.name);
function abilitiesSection(ctx: Ctx, kind: Kind, isNew = false): HTMLElement[] {
  const m = state.lookups!.meta;
  const mt = (list: any[], k: string) => list.find((x: any) => x.name === k);
  const nf = (list: any[], k: string) => { const x = mt(list, k); return field(ctx, k, x?.lo, x?.hi); };
  if (kind === "players") {
    const attrs = playerAttrNames(m.player);
    return [h("div", { class: "fgrid" }, ...(isNew ? ["ca", "pa"] : ["ca", "pa", "home_rep", "current_rep", "world_rep", "squad_number"]).map(k => nf(m.player, k))),
      h("h4", {}, T("Θέσεις", "Positions")), profileBar(ctx),
      h("div", { class: "fgrid small-f" }, ...POS_FIELDS.map(k => nf(m.player, k))),
      h("div", { class: "row h4row" }, h("h4", {}, T("Χαρακτηριστικά (1–20)", "Attributes (1–20)")), bulkBar(ctx, attrs)),
      h("div", { class: "fgrid small-f" }, ...attrs.map(k => nf(m.player, k)))];
  }
  const attrs = staffAttrNames(m.nonplayer);
  return [h("div", { class: "fgrid" }, ...(isNew ? ["ca", "pa"] : ["ca", "pa", "home_rep", "current_rep", "world_rep"]).map(k => nf(m.nonplayer, k))),
    h("div", { class: "row h4row" }, h("h4", {}, T("Χαρακτηριστικά staff (1–20)", "Staff attributes (1–20)")), bulkBar(ctx, attrs)),
    h("div", { class: "fgrid small-f" }, ...attrs.map(k => nf(m.nonplayer, k)))];
}
function hiddenSection(ctx: Ctx): HTMLElement[] {
  const m = state.lookups!.meta.staff, names = hiddenNames(m);
  return [h("div", { class: "row h4row" }, h("p", { class: "small grow" }, T("Κρυφά χαρακτηριστικά (1–20), κοινά για παίκτες και staff.", "Hidden attributes (1–20), shared by players and staff.")), bulkBar(ctx, names)),
    h("div", { class: "fgrid small-f" }, ...names.map(k => { const x = m.find((y: any) => y.name === k); return field(ctx, k, x.lo, x.hi); }))];
}
/** a new person with the same abilities as p: positions, attributes, hidden attributes, CA and PA (name, age, nation, club, contract, history are yours to fill in) */
function cloneFrom(p: any) {
  const kind = kindOf(p), seed: Record<string, string> = {};
  const m = state.lookups!.meta;
  const src = kind === "players" ? p.player : p.nonplayer;
  const names = kind === "players" ? ["ca", "pa", ...POS_FIELDS, ...playerAttrNames(m.player)] : ["ca", "pa", ...staffAttrNames(m.nonplayer)];
  for (const k of names) if (src && k in src) seed[k] = String(src[k]);
  for (const k of hiddenNames(m.staff)) if (k in p.base) seed[k] = String(p.base[k]);
  startCreate(kind, seed, p.name);
}
/** dates of birth the game keeps (tested in the game); outside them it makes up its own */
const DOB_RANGE = { player: ["1950-01-02", "1987-01-01"], staff: ["1925-01-02", "1972-01-01"] } as const;
function isoDate(v: string): string {
  const t = v.trim(); let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(t);
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : "";
}
const outside = (v: string, who: "player" | "staff") => { const d = isoDate(v), [a, b] = DOB_RANGE[who]; return !!d && (d < a || d > b); };
const OLD_MSG = (who: "player" | "staff") => who === "player"
  ? T("⚠ Το παιχνίδι κρατάει την ημερομηνία γέννησης παίκτη μόνο από 02/01/1950 έως 01/01/1987· αλλιώς βάζει δική του.", "⚠ The game keeps a player's date of birth only from 02/01/1950 to 01/01/1987; otherwise it makes up its own.")
  : T("⚠ Το παιχνίδι κρατάει την ημερομηνία γέννησης staff μόνο από 02/01/1925 έως 01/01/1972· αλλιώς βάζει δική του.", "⚠ The game keeps a staff member's date of birth only from 02/01/1925 to 01/01/1972; otherwise it makes up its own.");
/** the warning for each kind of record the person has (a player/coach has both) */
function dobProblems(v: string, isPlayer: boolean, isStaff: boolean): string[] {
  return [...(isPlayer && outside(v, "player") ? [OLD_MSG("player")] : []), ...(isStaff && outside(v, "staff") ? [OLD_MSG("staff")] : [])];
}
function dobWarn(input: HTMLElement, wrap: HTMLElement, who: () => [boolean, boolean]) {
  const note = h("div", { class: "dobwarn" });
  const upd = () => { const v = (wrap.querySelector("input") as HTMLInputElement)?.value ?? ""; const w = dobProblems(v, ...who()); note.textContent = w.join(" "); note.hidden = !w.length; };
  input.addEventListener("input", upd); wrap.append(note); upd();
}
const needsPl = (j: number) => j >= 11 && j <= 15;
const needsNp = (j: number) => j !== 11 && j !== -1;
/** the job keeps the person's records as they are (no player <-> staff change) */
function sameRecords(p: any, j: number): boolean { return needsPl(j) === p.isPlayer && needsNp(j) === p.isNonPlayer; }
function jobName(j: number): string { return state.lookups?.jobs[j] ?? (j < 0 ? "—" : T(`Θέση ${j}`, `Job ${j}`)); }
/** "no free place" from the core, shown as a question box that names who holds the places */
function placeError(msg: string): true | undefined {
  const m = /no free place: (\{.*\})/.exec(msg); if (!m) return undefined;
  const i = JSON.parse(m[1]);
  ask(T(`Η ${i.club} δεν έχει ελεύθερη θέση για ${i.job}: το παιχνίδι επιτρέπει ${i.limit} και είναι πιασμένες από:\n\n• ${i.holders.join("\n• ")}\n\nΔεν άλλαξε τίποτα. Κάνε πρώτα κάποιον από αυτούς ελεύθερο ή άλλαξε του θέση, ή διάλεξε άλλη θέση εργασίας.`,
    `${i.club} has no free place for ${i.job}: the game allows ${i.limit} and they are taken by:\n\n• ${i.holders.join("\n• ")}\n\nNothing was changed. First make one of them a free agent or give them another job, or choose another job.`), "OK", "");
  return true;
}
function roleBox(p: any): HTMLElement {
  const job = Number(p.base.club_job);
  let pick = job;
  const sel = h("select", { onchange: (e: any) => { pick = Number(e.target.value); } }, ...Object.entries(state.lookups!.jobs).map(([j, n]) => h("option", { value: j, selected: Number(j) === job ? "" : undefined }, n)));
  const what = (j: number) => needsPl(j) && needsNp(j) ? T("παίκτης και staff", "player and staff") : needsPl(j) ? T("παίκτης", "player") : "staff";
  const box = h("div", { class: "rolebox" },
    h("span", { class: "small" }, T("Ρόλος:", "Role:")), h("b", {}, jobName(job)), sel,
    twoStep(T("Αλλαγή ρόλου", "Change role"), T("Σίγουρα; Πάτα ξανά", "Sure? Click again"), async () => {
      if (dirtyCount()) { toast(T("Αποθήκευσε ή ακύρωσε πρώτα τις άλλες αλλαγές.", "Save or discard the other changes first.")); return; }
      const dw = dobProblems(String(p.base.dob), needsPl(pick), needsNp(pick));
      if (dw.length && !(await ask(dw.join("\n") + "\n\n" + T(`${p.name}: ${dmy(String(p.base.dob))}. Να αλλάξει ρόλος παρ' όλα αυτά;`, `${p.name}: ${dmy(String(p.base.dob))}. Change the role anyway?`)))) return;
      try {
        const r = await core("edConvert", T("Αλλαγή ρόλου και επαλήθευση…", "Changing role and verifying…"), state.dir, p.staff_id, pick);
        if (r.backup) logged("role", `${r.name}: role ${jobName(job)} → ${jobName(pick)}`, r.backup);
        toast(r.backup ? T(`${r.name}: τώρα ${what(pick)}. Αντίγραφο: ${r.backup}`, `${r.name}: now ${what(pick)}. Backup: ${r.backup}`) : T("Δεν χρειάστηκε καμία αλλαγή.", "Nothing needed to change."));
        state.info = await core("dbInfo", null, state.dir);
        await openPerson(p.staff_id);
        for (const k of ["players", "nonplayers"] as Kind[]) state.list[k].res = null;
        const k = state.tab as Kind; if (k === "players" || k === "nonplayers") await search(k, state.list[k].offset);
      } catch (e: any) { placeError(e.message) ?? toast(e.message); }
    }, "btn small"));
  box.title = T("Ο παίκτης χρειάζεται στοιχεία παίκτη, το staff στοιχεία staff (Player/Coach κλπ. και τα δύο). Η αλλαγή ρόλου προσθέτει όσα λείπουν και αφαιρεί όσα δεν χρειάζονται· CA, PA και φήμες μεταφέρονται, τα υπόλοιπα χαρακτηριστικά ξεκινούν από 10.",
    "A player needs player data, staff need staff data (Player/Coach etc. both). Changing the role adds what is missing and removes what is not needed; CA, PA and reputations are carried over, other attributes start at 10.");
  const out = h("div", {}, box);
  if (needsPl(job) && !p.isPlayer) out.append(h("div", { class: "msg warn" }, T("⚠ Έχει ρόλο παίκτη αλλά όχι στοιχεία παίκτη. Το παιχνίδι τότε φτιάχνει μόνο του δικά του (π.χ. τυχαία ημερομηνία γέννησης). Πάτα «Αλλαγή ρόλου» με «Player» για να πάρει κανονικά στοιχεία παίκτη.",
    "⚠ Has a player role but no player data. The game then makes up its own (e.g. a random date of birth). Press “Change role” with “Player” to give them real player data.")));
  return out;
}
function panelContent(): HTMLElement {
  if (state.creating) return createForm(state.creating);
  const p = state.cur;
  if (!p) return h("div", { class: "small ed-empty" }, T("Διάλεξε κάποιον από τη λίστα για να δεις και να αλλάξεις τα στοιχεία του.", "Pick someone from the list to see and change their details."));
  const kind = kindOf(p), sid = p.staff_id;
  const tabs: [string, string][] = [["main", T("Στοιχεία", "Details")], ["abil", T("Ικανότητες", "Abilities")], ["hidden", T("Κρυφά", "Hidden")], ["hist", T("Ιστορικό", "History") + (state.histEdit.has(sid) ? " •" : "")]];
  const box = h("div", {});
  box.append(h("div", { class: "row" }, h("div", { class: "grow" }, h("div", { class: "ed-name" }, p.name), h("div", { class: "small" }, `staff_id ${sid} · ${p.base.club_job_name || T("χωρίς σύλλογο", "no club")}${p.isPlayer && p.isNonPlayer ? " · " + T("παίκτης και staff", "player and staff") : ""}`)),
    state.pending.has(sid) || state.histEdit.has(sid) ? h("button", { class: "btn small", onclick: () => { state.pending.delete(sid); state.histEdit.delete(sid); profSel.delete("p" + sid); render(); } }, T("Ακύρωση αλλαγών του", "Discard their changes")) : "",
    h("button", { class: "btn small", title: T("Νέο άτομο με τις ίδιες θέσεις, χαρακτηριστικά, κρυφά, CA και PA. Όνομα, ηλικία, έθνος, σύλλογο, συμβόλαιο και ιστορικό τα βάζεις εσύ.", "A new person with the same positions, attributes, hidden attributes, CA and PA. You fill in name, age, nation, club, contract and history."), onclick: () => cloneFrom(p) }, T("⧉ Νέος με ίδια χαρακτηριστικά", "⧉ New with same abilities"))),
    roleBox(p),
    h("div", { class: "ed-tabs" }, ...tabs.map(([id, l]) => h("button", { class: state.ptab === id ? "on" : "", onclick: () => { state.ptab = id; render(); } }, l))));
  const ctx = personCtx(p), m = state.lookups!.meta;
  const nf = (list: any[], k: string) => { const x = list.find((y: any) => y.name === k); return field(ctx, k, x?.lo, x?.hi); };
  if (state.ptab === "main") box.append(h("div", { class: "fgrid" }, ...BASE_FIELDS.map(k => ["value", "wage", "caps", "goals"].includes(k) ? nf(m.staff, k) : field(ctx, k))),
    h("div", { class: "small" }, T("Ημερομηνίες ως ΗΗ/ΜΜ/ΕΕΕΕ. Ο σύλλογος και η εθνικότητα διαλέγονται από τη λίστα.", "Dates as DD/MM/YYYY. Club and nationality are picked from the list.")));
  else if (state.ptab === "abil") box.append(...abilitiesSection(ctx, kind));
  else if (state.ptab === "hidden") box.append(...hiddenSection(ctx));
  else box.append(historyEditor(p));
  if (state.errors.length) box.append(h("div", { class: "msg bad" }, h("ul", { class: "errs" }, ...state.errors.map(e => h("li", {}, e))), h("button", { class: "btn small", onclick: () => copyText(state.errors.join("\n")) }, T("Αντιγραφή", "Copy"))));
  return box;
}

function historyEditor(p: any): HTMLElement {
  const sid = p.staff_id;
  if (!p.hasHistory) return h("div", { class: "msg warn" }, T("Αυτή η βάση δεν έχει πίνακα ιστορικού (staff_history.dat).", "This database has no history table (staff_history.dat)."));
  const lines: HistLine[] = state.histEdit.get(sid) ?? p.history.map((x: any) => ({ year: String(x.year), club: x.club, loan: x.loan, apps: String(x.apps), goals: String(x.goals), warnings: x.warnings }));
  const touch = () => { if (!state.histEdit.has(sid)) state.histEdit.set(sid, lines); refreshSaveBar(); };
  const body = h("tbody", {});
  const hs = histSel.sid === sid ? histSel : (histSel = { sid, set: new Set<number>(), last: -1 });
  const pick = (i: number, on: boolean, shift: boolean) => {
    if (shift && hs.last >= 0) { for (let k = Math.min(hs.last, i); k <= Math.max(hs.last, i); k++) on ? hs.set.add(k) : hs.set.delete(k); }
    else on ? hs.set.add(i) : hs.set.delete(i);
    hs.last = i; render();
  };
  lines.forEach((ln, i) => {
    body.append(h("tr", { class: hs.set.has(i) ? "hsel" : "" },
      h("td", { class: "c" }, h("input", { type: "checkbox", checked: hs.set.has(i), title: T("Shift+κλικ = διάστημα", "Shift+click = range"), onclick: (e: any) => pick(i, e.target.checked, e.shiftKey) })),
      h("td", {}, h("input", { type: "number", class: "num", value: ln.year, oninput: (e: any) => { ln.year = e.target.value; touch(); } })),
      h("td", {}, combo(ln.club, state.lookups!.clubs, T("(κανένας)", "(none)"), v => { ln.club = v; touch(); }, "h-combo")),
      h("td", { class: "c" }, h("input", { type: "checkbox", checked: ln.loan, onchange: (e: any) => { ln.loan = e.target.checked; touch(); } })),
      h("td", {}, h("input", { type: "number", class: "num", value: ln.apps, min: 0, max: 255, oninput: (e: any) => { ln.apps = e.target.value; touch(); } })),
      h("td", {}, h("input", { type: "number", class: "num", value: ln.goals, min: 0, max: 255, oninput: (e: any) => { ln.goals = e.target.value; touch(); } })),
      h("td", {}, ...(ln.warnings ?? []).map(w => h("span", { class: "chip warn", title: histWarn(w) }, "⚠ " + histWarnShort(w)))),
      h("td", {}, h("button", { class: "btn small", title: T("Αφαίρεση γραμμής", "Remove line"), onclick: () => { lines.splice(i, 1); hs.set.clear(); hs.last = -1; touch(); render(); } }, "✕"))));
  });
  const last = lines[lines.length - 1];
  return h("div", {},
    histSelBar(lines, hs, touch),
    h("div", { class: "tbl" }, h("table", { class: "hist" }, h("thead", {}, h("tr", {}, h("th", { class: "c" }, h("input", { type: "checkbox", checked: lines.length > 0 && hs.set.size === lines.length, title: T("Όλες", "All"),
      onclick: (e: any) => { hs.set.clear(); if (e.target.checked) lines.forEach((_, i) => hs.set.add(i)); hs.last = -1; render(); } })), ...[T("Χρονιά", "Year"), T("Σύλλογος", "Club"), T("Δανεικός", "Loan"), T("Συμμ.", "Apps"), T("Γκολ", "Goals"), "", ""].map(x => h("th", {}, x)))), body)),
    h("div", { class: "row" },
      h("button", { class: "btn", onclick: () => { lines.push({ year: last ? String(Number(last.year) + 1) : "2000", club: last?.club ?? p.base.club ?? "", loan: false, apps: "0", goals: "0" }); touch(); render(); } }, T("+ Προσθήκη σεζόν", "+ Add season")),
      h("span", { class: "small" }, T("Η χρονιά είναι η σεζόν που ξεκινά (π.χ. 2000 = 2000/01). Ο επίσημος editor θεωρεί λάθος χρονιές πριν το 1950 ή από το 2002 και μετά.", "The year is the season that starts (e.g. 2000 = 2000/01). The official editor treats years before 1950 or from 2002 on as invalid."))),
    p.titles ? h("div", { class: "small" }, T(`Τίτλοι/βραβεία σε ιστορικό: ${p.titles} (μόνο ανάγνωση σε αυτή την έκδοση).`, `Awards in the award history: ${p.titles} (read-only in this version).`)) : "");
}

let histSel: { sid: number; set: Set<number>; last: number } = { sid: -1, set: new Set(), last: -1 };
function histSelBar(lines: HistLine[], hs: { set: Set<number>; last: number }, touch: () => void): HTMLElement {
  const bad = (ln: HistLine) => (ln.warnings ?? []).length > 0 || Number(ln.year) < 1950 || Number(ln.year) >= 2002;
  return h("div", { class: "selbar" }, h("span", { class: "small" }, T("Επιλογή:", "Select:")),
    h("button", { class: "btn small", onclick: () => { lines.forEach((_, i) => hs.set.add(i)); render(); } }, T("όλες", "all")),
    h("button", { class: "btn small", title: T("Γραμμές με ⚠ (χρονιά πριν το 1950 ή από το 2002, χωρίς σύλλογο, διπλή χρονιά)", "Lines with ⚠ (year before 1950 or from 2002, no club, same year twice)"), onclick: () => { hs.set.clear(); lines.forEach((ln, i) => { if (bad(ln)) hs.set.add(i); }); render(); } }, T("με ⚠", "with ⚠")),
    hs.set.size ? h("button", { class: "btn small", onclick: () => { hs.set.clear(); render(); } }, T("καμία", "none")) : "",
    h("span", { class: "sep" }),
    hs.set.size ? h("button", { class: "btn small danger", onclick: () => {
      const keep = lines.filter((_, i) => !hs.set.has(i)); lines.splice(0, lines.length, ...keep);
      hs.set.clear(); hs.last = -1; touch(); render();
    } }, T(`Διαγραφή ${hs.set.size} γραμμών`, `Delete ${hs.set.size} lines`)) : h("span", { class: "small" }, T("Shift+κλικ = διάστημα · γράφεται με «Αποθήκευση»", "Shift+click = range · written with “Save”")));
}
function histWarn(w: string): string {
  if (w.startsWith("year before")) return T("Χρονιά πριν το 1950: ο επίσημος editor τη σβήνει στον έλεγχο.", "Year before 1950: the official editor removes it when validating.");
  if (w.startsWith("year 2002")) return T("Χρονιά 2002 ή μετά: το παιχνίδι ξεκινά το 2001, ο επίσημος editor τη σβήνει.", "Year 2002 or later: the game starts in 2001; the official editor removes it.");
  if (w === "no club") return T("Χωρίς σύλλογο", "No club");
  if (w.startsWith("unknown club")) return T("Ο σύλλογος δεν υπάρχει στη βάση", "The club is not in the database");
  if (w.startsWith("more than one")) return T("Δύο σύλλογοι την ίδια χρονιά χωρίς δανεισμό", "Two clubs in the same year without a loan");
  return w;
}
function histWarnShort(w: string): string {
  if (w.startsWith("year")) return T("χρονιά", "year");
  if (w === "no club" || w.startsWith("unknown club")) return T("σύλλογος", "club");
  if (w.startsWith("more than one")) return T("διπλή χρονιά", "same year");
  return "!";
}
function createForm(kind: Kind): HTMLElement {
  const pl = kind === "players", ctx = draftCtx(kind), m = state.lookups!.meta;
  const tabs: [string, string][] = [["main", T("Στοιχεία", "Details")], ["abil", T("Ικανότητες", "Abilities")], ["hidden", T("Κρυφά", "Hidden")]];
  const nf = (list: any[], k: string, req = false) => { const x = list.find((y: any) => y.name === k); return field(ctx, k, x?.lo, x?.hi, req); };
  const body = state.ptab === "abil" ? abilitiesSection(ctx, kind, true) : state.ptab === "hidden" ? hiddenSection(ctx)
    : [h("div", { class: "fgrid" }, field(ctx, "first_name", undefined, undefined, true), field(ctx, "second_name", undefined, undefined, true), field(ctx, "common_name"), field(ctx, "dob", undefined, undefined, true),
        field(ctx, "nation1", undefined, undefined, true), field(ctx, "nation2"), field(ctx, "club"), field(ctx, "club_job"), field(ctx, "contract_start"), field(ctx, "contract_end"), nf(m.staff, "value"), nf(m.staff, "wage"))];
  return h("div", {},
    h("div", { class: "ed-name" }, pl ? T("Νέος παίκτης", "New player") : T("Νέο μέλος staff", "New member of staff")),
    h("p", { class: "small" }, cloneOf ? T(`Ίδιες ικανότητες με: ${cloneOf}. Βάλε όνομα, ημερομηνία γέννησης, έθνος και ό,τι άλλο θέλεις. Ιστορικό προσθέτεις αφού αποθηκευτεί.`, `Same abilities as ${cloneOf}. Fill in name, date of birth, nation and anything else. Add the history after it is saved.`)
      : T("Χρειάζεται όνομα και επώνυμο (ή κοινό όνομα), ημερομηνία γέννησης και εθνικότητα. Τα χαρακτηριστικά ξεκινούν από 10. Ιστορικό προσθέτεις αφού αποθηκευτεί.", "First and second name (or a common name), date of birth and nationality are needed. Attributes start at 10. Add the history after it is saved.")),
    h("div", { class: "ed-tabs" }, ...tabs.map(([id, l]) => h("button", { class: state.ptab === id ? "on" : "", onclick: () => { state.ptab = id; render(); } }, l))),
    ...body,
    state.errors.length ? h("div", { class: "msg bad" }, h("ul", { class: "errs" }, ...state.errors.map(e => h("li", {}, e)))) : "",
    h("div", { class: "row" }, h("button", { class: "btn primary", onclick: () => doCreate(kind) }, T("Δημιουργία και αποθήκευση", "Create and save")), h("button", { class: "btn", onclick: () => { state.creating = null; state.errors = []; render(); } }, T("Ακύρωση", "Cancel"))));
}
async function doCreate(kind: Kind) {
  if (dirtyCount()) { toast(T("Αποθήκευσε ή ακύρωσε πρώτα τις άλλες αλλαγές.", "Save or discard the other changes first.")); return; }
  const fields: Record<string, string> = {};
  for (const [k, v] of Object.entries(state.newDraft)) if (String(v).trim() !== "") fields[k] = String(v).trim();
  if (kind === "players" && !fields.club_job) fields.club_job = "11";
  try {
    const r = await core("edSave", T("Δημιουργία και επαλήθευση…", "Creating and verifying…"), state.dir, { creates: [{ kind, fields }] });
    if (!r.ok) {
      const place = r.errors.find((e: string) => /no free place: \{/.test(e));
      if (place) placeError(place);
      state.errors = r.errors.filter((e: string) => e !== place); render(); return;
    }
    logged("create", `New ${kind === "players" ? "player" : "staff"}: ${fields.common_name || `${fields.first_name ?? ""} ${fields.second_name ?? ""}`.trim()} (staff_id ${r.newIds[0]})`, r.backups);
    toast(T("Δημιουργήθηκε. Αντίγραφο ασφαλείας: ", "Created. Backup: ") + (r.backups[0] ?? ""));
    state.creating = null; state.newDraft = {};
    state.info = await core("dbInfo", null, state.dir);
    await openPerson(r.newIds[0]);
    await search(kind, state.list[kind].offset);
  } catch (e: any) { if (!placeError(e.message)) { state.errors = [e.message]; render(); } }
}

// ---------------------------------------------------------------- saving
function saveBar(): HTMLElement { return h("div", { id: "savebar", class: "row" }); }
function refreshSaveBar() {
  const bar = document.getElementById("savebar"); if (!bar) return;
  const n = dirtyCount(); bar.replaceChildren();
  if (!n) { bar.append(h("span", { class: "small" }, T("Καμία αλλαγή", "No changes"))); return; }
  bar.append(h("span", { class: "chip warn" }, T(`${n} αλλαγές δεν έχουν σωθεί`, `${n} unsaved change(s)`)),
    h("button", { class: "btn", onclick: async () => { if (await ask(T("Να χαθούν όλες οι αλλαγές που δεν σώθηκαν;", "Discard all unsaved changes?"))) { state.pending.clear(); state.histEdit.clear(); state.errors = []; profSel.clear(); render(); } } }, T("Ακύρωση όλων", "Discard all")),
    h("button", { class: "btn primary", onclick: doSave }, T("Αποθήκευση", "Save")));
}
async function doSave() {
  const NONE_IF_EMPTY = new Set(["club", "nation2"]);   // the import reads an empty cell as "no change"; "none" clears it
  const edits = [...state.pending.entries()].map(([staff_id, d]) => ({ staff_id, kind: d.kind,
    fields: Object.fromEntries(Object.entries(d.fields).map(([k, v]) => [k, NONE_IF_EMPTY.has(k) && String(v).trim() === "" ? "none" : v])) }));
  const history = [...state.histEdit.entries()].map(([staff_id, rows]) => ({ staff_id, rows: rows.map(r => ({ year: r.year, club: r.club, loan: r.loan, apps: r.apps, goals: r.goals })) }));
  try {
    const r = await core("edSave", T("Αποθήκευση και επαλήθευση…", "Saving and verifying…"), state.dir, { edits, history });
    if (!r.ok) {
      const place = r.errors.find((e: string) => /no free place: \{/.test(e));
      if (place) { placeError(place); state.errors = r.errors.filter((e: string) => e !== place); render(); return; }
      state.errors = r.errors; toast(T("Δεν αποθηκεύτηκε τίποτα — δες τα σφάλματα.", "Nothing was saved — see the errors.")); render(); return;
    }
    logged("edit", [...edits.map(e => `${nameCache.get(e.staff_id) ?? "staff " + e.staff_id}: ${Object.entries(e.fields).map(([k, v]) => `${k}=${v}`).join(", ")}`), ...history.map(h => `${nameCache.get(h.staff_id) ?? "staff " + h.staff_id}: career history (${h.rows.length} lines)`)].join(" | ").slice(0, 2000), r.backups);
    toast(T("Αποθηκεύτηκε και επαληθεύτηκε. Αντίγραφο ασφαλείας: ", "Saved and verified. Backup: ") + r.backups.join(", "));
    state.pending.clear(); state.histEdit.clear(); state.errors = [];
    if (state.cur) state.cur = await core("edGet", null, state.dir, state.cur.staff_id);
    const kind = state.tab as Kind;
    if (kind === "players" || kind === "nonplayers") await search(kind, state.list[kind].offset); else render();
  } catch (e: any) { if (!placeError(e.message)) { state.errors = [e.message]; render(); } }
}

// ---------------------------------------------------------------- about
function viewAbout(m: HTMLElement) {
  if (!appVersion) cm.version().then(v => { appVersion = v; if (state.tab === "about") render(); }).catch(() => {});
  m.append(h("h1", {}, T("Σχετικά", "About")), h("div", { class: "card about" },
    h("div", { class: "row aboutrow" }, h("img", { class: "aboutlogo", src: "icon.png", alt: "" }),
      h("div", {}, h("div", { class: "abouttitle" }, "CM Database Tool"), h("div", { class: "d" }, T("Έκδοση ", "Version ") + (appVersion || "4.2")))),
    h("p", {}, T("Εργαλείο για τη βάση δεδομένων του Championship Manager 01/02: επεξεργασία, δημιουργία και διαγραφή παικτών, staff, συλλόγων, εθνών, διοργανώσεων, γηπέδων, βραβείων και δανεισμών· εξαγωγή και εισαγωγή σε Excel/CSV· έλεγχος, σύγκριση και επιδιόρθωση της βάσης. Πριν από κάθε εγγραφή κρατιέται αντίγραφο ασφαλείας και μετά γίνεται επαλήθευση από το δίσκο· κάθε αλλαγή αναιρείται.",
      "A tool for the Championship Manager 01/02 database: edit, create and delete players, staff, clubs, nations, competitions, stadiums, awards and loans; export to and import from Excel/CSV; check, compare and repair the database. A backup is kept before every write and the result is verified from disk afterwards; every change can be undone.")),
    h("p", { class: "d" }, T("Το Championship Manager 01/02 ανήκει στους δικαιούχους του. Χρήση με δική σου ευθύνη· κράτα αντίγραφο της βάσης.", "Championship Manager 01/02 is the property of its respective owners. Use at your own risk; keep a copy of your database.")),
    h("p", {}, T("Ελεύθερο λογισμικό ανοιχτού κώδικα (άδεια MIT): ο καθένας μπορεί να πάρει τον κώδικα. ", "Free and open source software (MIT license): everyone can take the code. "),
      h("a", { href: "#", class: "link", onclick: (ev: Event) => { ev.preventDefault(); void cm.url("https://github.com/Executor21/CM-Database-Tool"); } }, "github.com/Executor21/CM-Database-Tool")),
    h("p", { class: "d" }, "© 2026 Executor21")));
}

async function pickDb() { const d = await cm.pickFolder(T("Φάκελος Data", "Data folder"), state.dir || localStorage.getItem("cm.dir") || undefined); if (d) await openDb(d); }
function onMenu(a: string) {
  if (document.querySelector(".askwrap")) return;   // a question is open: menu waits for its answer
  if (a.startsWith("tab:")) { go(a.slice(4) as typeof state.tab); return; }
  if (a.startsWith("theme:")) { setTheme(a.slice(6) === "light" ? "light" : "dark"); return; }
  if (a.startsWith("lang:")) { setLang(a.slice(5) === "en" ? "en" : "el"); return; }
  if (a === "open") { void pickDb(); return; }
  if (a === "reload") { if (state.dir) void openDb(state.dir); else void pickDb(); return; }
  if (a === "openFolder") { if (state.dir) void cm.open(state.dir); else toast(T("Διάλεξε πρώτα βάση δεδομένων.", "Choose a database first.")); return; }
  if (a === "save") { if (dirtyCount()) void doSave(); else toast(T("Καμία αλλαγή για αποθήκευση.", "No changes to save.")); return; }
  if (a === "undo") { if (state.info && undoInfo) void doUndo(); else toast(T("Δεν υπάρχει αλλαγή για αναίρεση.", "There is no change to undo.")); return; }
}

(async function init() {
  cm.onProgress(onProgress);
  cm.onMenu(onMenu);
  cm.onAsk(async q => cm.answer(q.id, await askChoice(q.message, q.detail, q.buttons, q.defaultId, q.cancelId, q.type)));
  syncMenu();
  cm.onDrop(p => { if (/\.(xlsx|csv)$/i.test(p)) { setImportFile(p); go("import"); render(); } else toast(T("Σύρε αρχείο .xlsx ή .csv.", "Drop an .xlsx or .csv file.")); });
  cm.version().then(v => { appVersion = v; }).catch(() => {});
  document.documentElement.lang = lang;
  render();
})();



// ================================================================ clubs
const clubState = { ver: -1, q: "", f: {} as { nation?: string; division?: string }, sort: "name", desc: false, offset: 0, res: null as any, cur: null as any, draft: {} as Record<string, string>, ctab: "main", divisions: [] as string[], errors: [] as string[] };
let clubTimer: any = null, clubSeq = 0;
async function clubSearch(quiet = false) {
  const seq = ++clubSeq;
  if (!clubState.divisions.length) clubState.divisions = (await core("edClubLookups", null, state.dir)).divisions;
  let res: any;
  try { res = await core("edClubList", quiet ? null : T("Αναζήτηση…", "Searching…"), state.dir, clubState.q, clubState.f, clubState.sort, clubState.desc, clubState.offset, PAGE); }
  catch (e: any) { res = { error: e.message }; }
  if (seq !== clubSeq) return;
  clubState.res = res;
  const old = document.getElementById("clublist");
  if (quiet && old && state.tab === "clubs") old.replaceWith(clubListPane()); else render();
}
const clubLive = (ms = 300) => { clearTimeout(clubTimer); clubTimer = setTimeout(() => { clubState.offset = 0; clubSearch(true); }, ms); };
async function openClub(cid: number) {
  try { clubState.cur = await core("edClubGet", null, state.dir, cid); clubState.draft = {}; clubState.errors = []; clubState.ver = dataVer; } catch (e: any) { toast(e.message); return; }
  render();
}
/** re-reads the club list and the open club (their people, places and counts) after a change made anywhere */
async function refreshClubScreen() {
  const ver = dataVer;
  try {
    if (clubState.cur && !Object.keys(clubState.draft).length) clubState.cur = await core("edClubGet", null, state.dir, clubState.cur.club_id);
    clubState.ver = ver;
    await clubSearch(true);
  } catch { /* the club may be gone after an undo: keep the list */ }
  if (state.tab === "clubs") render();
}
function viewClubs(m: HTMLElement) {
  m.append(h("div", { class: "row ed-head" }, h("h1", { class: "grow" }, T("Σύλλογοι", "Clubs"))));
  if (!state.info) { m.append(h("div", { class: "msg warn" }, T("Διάλεξε πρώτα βάση δεδομένων.", "Choose a database first."))); return; }
  const lk = state.lookups!;
  m.append(h("div", { class: "card ed-filters" }, h("div", { class: "row" },
    h("div", { class: "combo has-x grow" }, h("input", { type: "text", id: "cq", value: clubState.q, placeholder: T("Όνομα συλλόγου, έθνος ή club_id… (ψάχνει όσο γράφεις)", "Club name, nation or club_id… (searches as you type)"), oninput: (e: any) => { clubState.q = e.target.value; clubLive(); } }),
      h("button", { class: "clearx", onclick: () => { clubState.q = ""; ($("cq") as HTMLInputElement).value = ""; clubLive(0); } }, "✕")),
    combo(clubState.f.nation ?? "", lk.nations, T("Έθνος", "Nation"), v => { clubState.f.nation = v; if (!v || lk.nations.includes(v)) clubLive(0); }, "f-combo", true),
    combo(clubState.f.division ?? "", clubState.divisions, T("Κατηγορία", "Division"), v => { clubState.f.division = v; if (!v || clubState.divisions.includes(v)) clubLive(0); }, "f-combo", true))));
  m.append(h("div", { class: "ed-split" }, clubListPane(), h("div", { class: "ed-panel card" }, clubPanel())));
}
function clubListPane(): HTMLElement {
  const r = clubState.res, pane = h("div", { class: "ed-list card", id: "clublist" });
  if (!r) { pane.append(h("div", { class: "small" }, T("Φόρτωση…", "Loading…"))); return pane; }
  if (r.error) { pane.append(h("div", { class: "msg bad" }, r.error)); return pane; }
  const cols: [string, string][] = [["name", T("Όνομα", "Name")], ["nation", T("Έθνος", "Nation")], ["division", T("Κατηγορία", "Division")], ["reputation", T("Φήμη", "Rep.")], ["players", T("Παίκτες", "Players")], ["cash", T("Χρήματα", "Cash")]];
  const sortBy = (k: string) => { if (clubState.sort === k) clubState.desc = !clubState.desc; else { clubState.sort = k; clubState.desc = ["reputation", "players", "cash"].includes(k); } clubState.offset = 0; clubSearch(); };
  const body = h("tbody", {});
  for (const c of r.rows) body.append(h("tr", { class: "click" + (clubState.cur?.club_id === c.club_id ? " hl" : ""), onclick: () => openClub(c.club_id) },
    ...cols.map(([k]) => h("td", { class: ["reputation", "players", "cash"].includes(k) ? "r" : "" }, k === "cash" ? "£" + num(c.cash) : String(c[k] ?? "")))));
  pane.append(h("div", { class: "row" }, h("b", {}, T(`${num(r.total)} σύλλογοι`, `${num(r.total)} clubs`)), h("span", { class: "grow" }),
      h("button", { class: "btn small", disabled: clubState.offset <= 0, onclick: () => { clubState.offset = Math.max(0, clubState.offset - PAGE); clubSearch(); } }, "◀"),
      h("span", { class: "small" }, `${num(Math.min(r.total, clubState.offset + 1))}–${num(Math.min(r.total, clubState.offset + r.rows.length))}`),
      h("button", { class: "btn small", disabled: clubState.offset + PAGE >= r.total, onclick: () => { clubState.offset += PAGE; clubSearch(); } }, "▶")),
    h("div", { class: "tbl ed-tbl" }, h("table", {}, h("thead", {}, h("tr", {}, ...cols.map(([k, l]) => h("th", { class: "sortable", onclick: () => sortBy(k) }, l + (clubState.sort === k ? (clubState.desc ? " ▾" : " ▴") : ""))))), body)));
  return pane;
}
const CL: Record<string, [string, string]> = { long_name: ["Όνομα", "Name"], short_name: ["Σύντομο όνομα", "Short name"], nation: ["Έθνος", "Nation"], division: ["Κατηγορία", "Division"], last_division: ["Προηγ. κατηγορία", "Last division"],
  reserve_division: ["Κατηγορία ρεζέρβας", "Reserve division"], reputation: ["Φήμη (0–20)", "Reputation (0–20)"], cash: ["Χρήματα (£)", "Cash (£)"], attendance: ["Μέση προσέλευση", "Attendance"], min_attendance: ["Ελάχ. προσέλευση", "Min. attendance"],
  max_attendance: ["Μέγ. προσέλευση", "Max. attendance"], training: ["Προπονητικές εγκαταστάσεις (0–20)", "Training facilities (0–20)"], professional_status: ["Καθεστώς (0–3)", "Status (0–3)"], last_position: ["Περσινή θέση", "Last position"], plc: ["PLC (-1/0)", "PLC (-1/0)"] };
function clubPanel(): HTMLElement {
  const c = clubState.cur;
  if (!c) return h("div", { class: "small ed-empty" }, T("Διάλεξε σύλλογο από τη λίστα.", "Pick a club from the list."));
  const d = clubState.draft, box = h("div", {});
  const val = (k: string) => (k in d ? d[k] : String(c.row[k] ?? ""));
  const fld = (k: string, list?: string[]) => {
    const wrap = h("label", { class: "fld" + (k in d ? " changed" : "") }, h("span", {}, CL[k] ? T(CL[k][0], CL[k][1]) : k));
    const on = (v: string) => { if (v === String(c.row[k] ?? "")) delete d[k]; else d[k] = v; wrap.classList.toggle("changed", k in d); paintSave(); };
    wrap.append(list ? combo(val(k), list, "", on, "", k === "reserve_division" || k === "last_division") : h("input", { type: ["long_name", "short_name"].includes(k) ? "text" : "number", value: val(k), oninput: (e: any) => on(e.target.value) }));
    return wrap;
  };
  const saveBtn = h("button", { class: "btn primary" }, T("Αποθήκευση", "Save"));
  const paintSave = () => { (saveBtn as HTMLButtonElement).disabled = !Object.keys(d).length; };
  saveBtn.addEventListener("click", async () => {
    const fields = { ...d };
    for (const k of ["division", "last_division", "reserve_division"]) if (k in fields && fields[k].trim() === "") fields[k + "_id"] = "-1", delete fields[k];
    try {
      const r = await core("edClubSave", T("Αποθήκευση και επαλήθευση…", "Saving and verifying…"), state.dir, c.club_id, fields);
      if (!r.ok) { clubState.errors = r.errors; render(); return; }
      logged("club", `${c.row.long_name}: ${Object.entries(fields).map(([k, v]) => `${k}=${v}`).join(", ")}`, r.backup);
      toast(T("Αποθηκεύτηκε. Αντίγραφο: ", "Saved. Backup: ") + r.backup);
      state.lookups = await core("edLookups", null, state.dir);
      await openClub(c.club_id); clubSearch(true);
    } catch (e: any) { clubState.errors = [e.message]; render(); }
  });
  paintSave();
  const tabs: [string, string][] = [["main", T("Στοιχεία", "Details")], ["roster", T("Ρόστερ", "People")], ["kit", T("Χρώματα, γήπεδο, σχέσεις", "Kit, stadium, relations")], ["titles", T("Τίτλοι", "Titles") + ` (${c.titles.length})`]];
  box.append(h("div", { class: "row" }, h("div", { class: "grow" }, h("div", { class: "ed-name" }, c.row.long_name), h("div", { class: "small" }, `club_id ${c.club_id} · ${c.row.nation} · ${c.row.division || "—"}`)), saveBtn),
    h("div", { class: "ed-tabs" }, ...tabs.map(([id, l]) => h("button", { class: clubState.ctab === id ? "on" : "", onclick: () => { clubState.ctab = id; render(); } }, l))));
  if (clubState.ctab === "main") {
    box.append(h("div", { class: "fgrid" }, lockName(fld("long_name"), "club", c.row.long_name), fld("short_name"), fld("nation", state.lookups!.nations), fld("division", clubState.divisions), fld("last_division", clubState.divisions), fld("reserve_division", clubState.divisions),
      ...["reputation", "cash", "training", "professional_status", "last_position", "attendance", "min_attendance", "max_attendance", "plc"].map(k => fld(k))),
      c.row.division ? swapRow(c) : "",
      h("div", { class: "small" }, (c.stadium ? T(`Γήπεδο: ${c.stadium.name} (${num(c.stadium.capacity)} θέσεις)`, `Stadium: ${c.stadium.name} (${num(c.stadium.capacity)} capacity)`) : "") + (c.rivals.length ? " · " + T("Αντίπαλοι: ", "Rivals: ") + c.rivals.join(", ") : "")));
  } else if (clubState.ctab === "kit") {
    box.append(clubKitPanel(c));
  } else if (clubState.ctab === "roster") {
    if (c.failed.length) box.append(h("div", { class: "msg bad" }, T("⚠ Χωρίς θέση (το παιχνίδι μπορεί να σταματήσει με σφάλμα): ", "⚠ Without a place (the game can stop with an error): ") + c.failed.map((x: any) => `${x.name} (${x.job})`).join(", ")));
    for (const g of c.roster) box.append(h("div", { class: "rgroup" }, h("div", { class: "rhead" }, `${g.name} `, h("span", { class: "small" }, `${g.people.length}/${g.limit}`)),
      h("div", { class: "rpeople" }, ...(g.people.length ? g.people.map((x: any) => h("button", { class: "pchip", title: x.job, onclick: async () => { const k: Kind = x.player ? "players" : "nonplayers"; state.tab = k; state.ptab = "main"; state.creating = null; if (!state.list[k].res) await search(k, 0); await openPerson(x.staff_id); } }, x.name)) : [h("span", { class: "small" }, "—")]))));
    box.append(h("div", { class: "small" }, T("Κλικ σε όνομα για να ανοίξει το άτομο.", "Click a name to open the person.")));
  } else {
    box.append(c.titles.length ? h("div", { class: "tbl" }, h("table", {}, h("thead", {}, h("tr", {}, h("th", {}, T("Χρονιά", "Year")), h("th", {}, T("Διοργάνωση", "Competition")), h("th", {}, T("Θέση", "Place")))),
      h("tbody", {}, ...c.titles.map((t: any) => h("tr", {}, h("td", {}, String(t.year)), h("td", {}, t.competition), h("td", {}, t.place === 1 ? "🏆 1" : String(t.place)))))))
      : h("div", { class: "small" }, T("Κανένας τίτλος στο ιστορικό.", "No titles in the history.")),
      h("div", { class: "small" }, T("Οι τίτλοι αλλάζουν από «Έθνη & Διοργανώσεις» → διοργάνωση → Ιστορικό.", "Titles are changed in “Nations & Competitions” → competition → History.")));
  }
  if (clubState.errors.length) box.append(h("div", { class: "msg bad" }, h("ul", { class: "errs" }, ...clubState.errors.map(e => h("li", {}, e)))));
  return box;
}

// ================================================================ nations & competitions
const worldState = { sub: "nations" as "nations" | "club" | "nation", q: "", nations: [] as any[], comps: { club: [] as any[], nation: [] as any[] }, cur: null as any, draft: {} as Record<string, string>, hist: null as any[] | null, teams: [] as string[], errors: [] as string[] };
async function worldLoad() {
  try {
    worldState.nations = await core("edNationList", null, state.dir, "");
    worldState.comps.club = await core("edCompList", null, state.dir, "club", "");
    worldState.comps.nation = await core("edCompList", null, state.dir, "nation", "");
    if (!worldState.teams.length) worldState.teams = await core("edNationalTeams", null, state.dir);
  } catch (e: any) { toast(e.message); }
  render();
}
async function openWorld(id: number) {
  try {
    worldState.cur = worldState.sub === "nations" ? await core("edNationGet", null, state.dir, id) : await core("edCompGet", null, state.dir, worldState.sub, id);
    if (worldState.sub === "nations") await stadiumLookups();
    worldState.draft = {}; worldState.hist = null; worldState.errors = [];
  } catch (e: any) { toast(e.message); return; }
  render();
}
function viewWorld(m: HTMLElement) {
  m.append(h("div", { class: "row ed-head" }, h("h1", { class: "grow" }, T("Έθνη & Διοργανώσεις", "Nations & Competitions"))));
  if (!state.info) { m.append(h("div", { class: "msg warn" }, T("Διάλεξε πρώτα βάση δεδομένων.", "Choose a database first."))); return; }
  const subs: [typeof worldState.sub, string][] = [["nations", T("Έθνη", "Nations")], ["club", T("Διοργανώσεις συλλόγων", "Club competitions")], ["nation", T("Διοργανώσεις εθνικών", "International competitions")]];
  m.append(h("div", { class: "ed-tabs" }, ...subs.map(([id, l]) => h("button", { class: worldState.sub === id ? "on" : "", onclick: () => { worldState.sub = id; worldState.cur = null; worldState.q = ""; render(); } }, l))));
  const q = norm2(worldState.q);
  const list = worldState.sub === "nations" ? worldState.nations : worldState.comps[worldState.sub];
  const rows = list.filter((x: any) => !q || norm2(x.name).includes(q) || norm2(x.nation ?? "").includes(q) || norm2(x.three ?? "").includes(q));
  const cols: [string, string][] = worldState.sub === "nations" ? [["name", T("Έθνος", "Nation")], ["three", "3"], ["reputation", T("Φήμη", "Rep.")], ["standard", T("Επίπεδο πρωταθλήματος", "League std.")], ["clubs", T("Σύλλογοι", "Clubs")], ["staff", T("Άτομα", "People")]]
    : [["name", T("Διοργάνωση", "Competition")], ["nation", T("Έθνος", "Nation")], ["reputation", T("Φήμη", "Rep.")], ["history", T("Ιστορικό", "History")]];
  const idKey = worldState.sub === "nations" ? "nation_id" : "comp_id";
  const body = h("tbody", {});
  for (const x of rows.slice(0, 600)) body.append(h("tr", { class: "click" + (worldState.cur && worldState.cur[idKey] === x[idKey] ? " hl" : ""), onclick: () => openWorld(x[idKey]) }, ...cols.map(([k]) => h("td", {}, String(x[k] ?? "")))));
  const left = h("div", { class: "ed-list card" },
    h("div", { class: "combo has-x" }, h("input", { type: "text", id: "wq", value: worldState.q, placeholder: T("Αναζήτηση…", "Search…"), oninput: (e: any) => { worldState.q = e.target.value; clearTimeout(clubTimer); clubTimer = setTimeout(() => { render(); const i = $("wq") as HTMLInputElement; i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); } }),
      h("button", { class: "clearx", onclick: () => { worldState.q = ""; render(); } }, "✕")),
    h("div", { class: "small" }, T(`${rows.length} αποτελέσματα`, `${rows.length} results`)),
    h("div", { class: "tbl ed-tbl" }, h("table", {}, h("thead", {}, h("tr", {}, ...cols.map(([, l]) => h("th", {}, l)))), body)));
  m.append(h("div", { class: "ed-split" }, left, h("div", { class: "ed-panel card" }, worldPanel())));
}
const norm2 = (s: string) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
function worldPanel(): HTMLElement {
  const c = worldState.cur;
  if (!c) return h("div", { class: "small ed-empty" }, T("Διάλεξε από τη λίστα.", "Pick one from the list."));
  const isNation = worldState.sub === "nations", d = worldState.draft, box = h("div", {});
  const LBL: Record<string, [string, string]> = { name: ["Όνομα", "Name"], short_name: ["Σύντομο όνομα", "Short name"], three: ["Συντομογραφία (3)", "Short code (3)"], nationality: ["Εθνικότητα (επίθετο)", "Nationality"],
    reputation: isNation ? ["Φήμη (0–10000)", "Reputation (0–10000)"] : ["Φήμη (0–20)", "Reputation (0–20)"], standard: ["Επίπεδο πρωταθλήματος (0–20)", "League standard (0–20)"],
    capital: ["Πρωτεύουσα", "Capital"], stadium: ["Εθνικό γήπεδο", "National stadium"], development: ["Επίπεδο ανάπτυξης", "State of development"], eu: ["Μέλος ΕΕ / ΕΟΧ", "EU / EEA member"],
    importance: ["Σημασία στο παιχνίδι (1–4)", "Game importance (1–4)"], region: ["Περιοχή (0–14)", "Region (0–14)"], sub_region: ["Υποπεριοχή (0–24)", "Sub-region (0–24)"], fifa_points: ["Βαθμοί FIFA", "FIFA ranking points"],
    rival_1: ["Αντίπαλος 1", "Rival 1"], rival_2: ["Αντίπαλος 2", "Rival 2"], rival_3: ["Αντίπαλος 3", "Rival 3"],
    ...Object.fromEntries([1, 2, 3, 4, 5, 6].map(k => [`uefa_${k}`, [k === 6 ? "Τελευταία" : `${k}`, k === 6 ? "Last" : `${k}`] as [string, string]])) };
  const fld = (k: string, num = false) => {
    const wrap = h("label", { class: "fld" + (k in d ? " changed" : "") }, h("span", {}, T(LBL[k][0], LBL[k][1])));
    wrap.append(h("input", { type: num ? "number" : "text", value: k in d ? d[k] : String(c[k] ?? ""), oninput: (e: any) => { if (e.target.value === String(c[k] ?? "")) delete d[k]; else d[k] = e.target.value; wrap.classList.toggle("changed", k in d); } }));
    return wrap;
  };
  const set = (k: string, v: string, wrap: HTMLElement) => { if (v === String(c[k] ?? "")) delete d[k]; else d[k] = v; wrap.classList.toggle("changed", k in d); };
  const cmb = (k: string, list: string[]) => { const wrap = h("label", { class: "fld" + (k in d ? " changed" : "") }, h("span", {}, T(LBL[k][0], LBL[k][1]))); wrap.append(combo(k in d ? d[k] : String(c[k] ?? ""), list, "", v => set(k, v, wrap), "", true)); return wrap; };
  const sel = (k: string, opts: [string, string][]) => {
    const wrap = h("label", { class: "fld" + (k in d ? " changed" : "") }, h("span", {}, T(LBL[k][0], LBL[k][1]))), cur = k in d ? d[k] : String(c[k] ?? "");
    wrap.append(h("select", { onchange: (e: any) => set(k, e.target.value, wrap) }, ...opts.map(([v, l]) => h("option", { value: v, selected: v === cur }, l))));
    return wrap;
  };
  const save = async () => {
    try {
      const hist = worldState.hist ? worldState.hist.map(x => ({ year: x.year, winner: x.winner, runner_up: x.runner_up, third: x.third })) : undefined;
      const r = isNation ? await core("edNationSave", T("Αποθήκευση…", "Saving…"), state.dir, c.nation_id, d) : await core("edCompSave", T("Αποθήκευση…", "Saving…"), state.dir, worldState.sub, c.comp_id, d, hist);
      if (!r.ok) { worldState.errors = r.errors; render(); return; }
      logged(isNation ? "nation" : "competition", `${c.name}: ${[...Object.entries(d).map(([k, v]) => `${k}=${v}`), ...(hist ? [`history (${hist.length} years)`] : [])].join(", ")}`, r.backup);
      toast(T("Αποθηκεύτηκε. Αντίγραφο: ", "Saved. Backup: ") + r.backup);
      state.lookups = await core("edLookups", null, state.dir); clubState.divisions = [];
      const id = isNation ? c.nation_id : c.comp_id; await worldLoad(); await openWorld(id);
    } catch (e: any) { worldState.errors = [e.message]; render(); }
  };
  box.append(h("div", { class: "row" }, h("div", { class: "grow" }, h("div", { class: "ed-name" }, c.name), h("div", { class: "small" }, isNation ? `nation_id ${c.nation_id} · ${num(c.clubs)} ${T("σύλλογοι", "clubs")} · ${num(c.staff)} ${T("άτομα", "people")}` : `${c.nation || T("διεθνής", "international")}`)),
    h("button", { class: "btn primary", onclick: () => save() }, T("Αποθήκευση", "Save"))));
  const keyKind = isNation ? "nation" : "comp";
  box.append(h("div", { class: "fgrid" }, ...(isNation ? [lockName(fld("name"), keyKind, c.name), fld("short_name"), fld("three"), fld("nationality"), fld("reputation", true), fld("standard", true)] : [lockName(fld("name"), keyKind, c.name), fld("short_name"), fld("three"), fld("reputation", true)])),
    isKey(keyKind, c.name) ? KEY_NOTE() : "");
  if (isNation) {
    const nations = state.lookups!.nations.filter(n => n !== c.name);
    box.append(h("h4", {}, T("Κανόνες και αξίες", "Rules and values")),
      h("div", { class: "fgrid" },
        sel("eu", [["2", T("Ναι (ΕΕ / ΕΟΧ)", "Yes (EU / EEA)")], ["1", T("Όχι", "No")], ["0", T("Δεν έχει οριστεί", "Not set")]]),
        sel("development", [["1", T("Ανεπτυγμένη", "Developed")], ["2", T("Αναπτυσσόμενη", "Developing")], ["3", T("Φτωχή", "Poor")], ["0", T("Δεν έχει οριστεί", "Not set")]]),
        sel("importance", [["1", T("1 (κορυφαία)", "1 (top)")], ["2", "2"], ["3", "3"], ["4", T("4 (μικρή)", "4 (minor)")], ["0", T("Δεν έχει οριστεί", "Not set")]]),
        fld("region", true), fld("sub_region", true), fld("fifa_points")),
      h("div", { class: "small" }, T("ΕΕ / ΕΟΧ: οι παίκτες της μετράνε ως κοινοτικοί (κανόνες ξένων, άδειες εργασίας· η Ελβετία μετράει πάντα ως ΕΕ). Ανάπτυξη και επίπεδο πρωταθλήματος αλλάζουν αξίες παικτών και μισθούς. Σημασία: περιοδείες πηγαίνουν μόνο σε έθνη με 1 ή 2. Περιοχή 14 = UK & Ireland (άδειες εργασίας). Οι βαθμοί FIFA είναι της αρχής του παιχνιδιού.",
        "EU / EEA: its players count as EU nationals (non-EU rules, work permits; Switzerland always counts as EU). Development and league standard change player values and wages. Importance: tours only go to nations with 1 or 2. Region 14 = UK & Ireland (work permits). FIFA points are those at the start of the game.")),
      h("h4", {}, T("Συντελεστές UEFA (παλαιότερη πρώτα· η κατάταξη μετράει τις 5 πρώτες)", "UEFA coefficients (oldest first; the ranking counts the first 5)")),
      h("div", { class: "fgrid uefa-grid" }, ...[1, 2, 3, 4, 5, 6].map(k => fld(`uefa_${k}`))),
      h("h4", {}, T("Πρωτεύουσα, γήπεδο, αντίπαλοι", "Capital, stadium, rivals")),
      h("div", { class: "fgrid" }, cmb("capital", stadiumLk?.cities ?? []), cmb("stadium", stadiumLk?.stadiums ?? []), cmb("rival_1", nations), cmb("rival_2", nations), cmb("rival_3", nations)));
  }
  if (!isNation) {
    const teams = worldState.sub === "club" ? state.lookups!.clubs : worldState.teams;
    const lines = worldState.hist ?? (c.history as any[]).map((x: any) => ({ ...x }));
    const touch = () => { worldState.hist = lines; };
    const body = h("tbody", {});
    lines.forEach((ln: any, i: number) => body.append(h("tr", {},
      h("td", {}, h("input", { type: "number", class: "num", value: String(ln.year), oninput: (e: any) => { ln.year = e.target.value; touch(); } })),
      ...["winner", "runner_up", "third"].map(k => h("td", {}, combo(ln[k] ?? "", teams, "", v => { ln[k] = v; touch(); }, "h-combo", true))),
      h("td", {}, h("button", { class: "btn small", onclick: () => { lines.splice(i, 1); touch(); render(); } }, "✕")))));
    box.append(h("h4", {}, T("Ιστορικό (νικητές)", "History (winners)") + (worldState.hist ? " •" : "")),
      h("div", { class: "tbl" }, h("table", { class: "hist chist" }, h("thead", {}, h("tr", {}, ...[T("Χρονιά", "Year"), T("Νικητής", "Winner"), T("2ος", "Runner-up"), T("3ος", "Third"), ""].map(x => h("th", {}, x)))), body)),
      h("div", { class: "row" }, h("button", { class: "btn", onclick: () => { lines.unshift({ year: String((Number(lines[0]?.year) || 2000) + 1), winner: "", runner_up: "", third: "" }); touch(); render(); } }, T("+ Προσθήκη χρονιάς", "+ Add year")),
        h("span", { class: "small" }, T("Οι αλλαγές γράφονται με το «Αποθήκευση».", "Changes are written with “Save”."))));
  }
  if (worldState.errors.length) box.append(h("div", { class: "msg bad" }, h("ul", { class: "errs" }, ...worldState.errors.map(e => h("li", {}, e)))));
  return box;
}

// ================================================================ check database
const checkState = { res: null as any[] | null, pick: new Set<string>(), running: false, target: "auto" as "auto" | "original" | "bosman" };
const CHECK_T: Record<string, [string, string]> = {
  hist_orphan: ["Γραμμές ιστορικού καριέρας χωρίς άτομο", "Career history lines that belong to nobody"],
  hist_year: ["Ιστορικό με χρονιά πριν το 1950 ή από το 2002", "Career history with a year before 1950 or from 2002"],
  hist_noclub: ["Ιστορικό χωρίς σύλλογο", "Career history without a club"],
  job_records: ["Άτομα που η θέση τους θέλει στοιχεία που δεν έχουν", "People whose job needs data they do not have"],
  dob_range: ["Ημερομηνίες γέννησης που θα αλλάξει το παιχνίδι", "Dates of birth the game will change"],
  duplicates: ["Πιθανά διπλά (ίδιο όνομα και ημερομηνία)", "Possible duplicates (same name and date)"],
  no_place: ["Άτομα χωρίς θέση στον σύλλογό τους", "People without a place at their club"],
  game_keys: ["Ονόματα που ψάχνει το παιχνίδι και δεν βρίσκει", "Names the game looks for but cannot find"],
  game_keys_new: ["Ονόματα του αρχικού cm0102.exe που αυτή η βάση άλλαξε", "Names of the original cm0102.exe that this database renamed"],
  game_keys_exe: ["Ονόματα του αρχικού cm0102.exe που δεν ψάχνει το exe αυτής της βάσης", "Names of the original cm0102.exe that this database's own exe does not look for"],
  no_place_nat: ["Εθνικές ομάδες με περισσότερο staff απ' όσες θέσεις", "National teams with more staff than places"],
  squad_twice: ["Παίκτες δύο φορές στο ρόστερ του ίδιου συλλόγου", "Players twice in one club's squad"],
  u21_short: ["Έθνη με U21 χωρίς αρκετούς παίκτες (γεννημένοι 1980+)", "Nations whose under-21 side lacks players (born 1980+)"],
  reserve_short: ["Σύλλογοι με ομάδα εφέδρων και λιγότερους από 11 παίκτες", "Clubs with a reserve side and fewer than 11 players"],
  div_no_nation: ["Σύλλογοι σε κατηγορία χωρίς έθνος", "Clubs in a division that have no nation"],
  game_code_names: ["Ονόματα που ψάχνει ο κώδικας του παιχνιδιού (χωρίς μήνυμα στην εκκίνηση)", "Names the game's code looks for (no box at the start)"],
  club_no_nation: ["Άτομα σε συλλόγους χωρίς έθνος", "People at clubs without a nation"],
  club_same_name: ["Σύλλογοι με το ίδιο όνομα", "Clubs with the same name"],
  setup_stop: ["Δανεισμοί που σταματούν το παιχνίδι", "Loans that stop the game"],
  setup_warn: ["Δανεισμοί / μεταγραφές που το παιχνίδι αγνοεί ή δίνει σε άλλον", "Loans / transfers the game skips or gives to someone else"],
  division_size: ["Κατηγορίες με λιγότερες ομάδες απ' όσες θέλει το παιχνίδι", "Divisions with fewer clubs than the game needs"],
  division_size_exe: ["Κατηγορίες με λιγότερες ομάδες απ' όσες θέλει το αρχικό exe", "Divisions with fewer clubs than the original exe needs"],
  zone_nations: ["Ήπειροι με λιγότερα έθνη απ' όσα θέλουν τα προκριματικά", "Continents with fewer nations than the qualifiers need"],
  zone_nations_exe: ["Ήπειροι με λιγότερα έθνη απ' όσα θέλει το αρχικό exe", "Continents with fewer nations than the original exe needs"],
  irish_size: ["Ιρλανδικές λίγκες με μέγεθος που το παιχνίδι δεν φτιάχνει", "Irish leagues with a size the game cannot build"],
  name_index: ["Ονόματα που δεν διαβάζει το παιχνίδι", "Names the game does not read"],
  derived: ["Λίστες συλλόγων και μετρητές που δεν ταιριάζουν", "Club lists and counters that do not match"],
  orphans: ["Στοιχεία παίκτη / staff χωρίς άτομο", "Player / staff data that belongs to nobody"],
};
const INFO_T: Record<string, string> = {
  hist_orphan: "Γραμμές που το άτομό τους δεν υπάρχει. Το παιχνίδι δεν τις δείχνει ποτέ.",
  hist_year: "Ο επίσημος editor τις αφαιρεί στον έλεγχο.",
  hist_noclub: "Σεζόν χωρίς σύλλογο, ή με σύλλογο που δεν υπάρχει στη βάση.",
  job_records: "Π.χ. Player χωρίς στοιχεία παίκτη: τότε το παιχνίδι φτιάχνει δικά του (τυχαία ημερομηνία γέννησης, χαρακτηριστικά). Η διόρθωση προσθέτει τα στοιχεία (χαρακτηριστικά από 10).",
  dob_range: "Το παιχνίδι κρατάει ημερομηνίες παικτών μόνο 02/01/1950–01/01/1987 και staff 02/01/1925–01/01/1972. Άλλαξέ τες στον editor αν σε ενδιαφέρουν.",
  duplicates: "Δες τους και σβήσε τον επιπλέον αν είναι το ίδιο άτομο.",
  no_place_nat: "Υπάρχει και στη βάση της SI και το παιχνίδι παίζει κανονικά· οι επιπλέον απλώς δεν χρησιμοποιούνται από την εθνική.",
  u21_short: "Η U21 ενός έθνους παίρνει παίκτες του έθνους που γεννήθηκαν το 1980 ή αργότερα (21 χρόνια πριν το 2001). Το παιχνίδι φτιάχνει εικονικούς παίκτες όταν λείπουν, εκτός από έθνος με πάνω από 500 άτομα (0x90dd5d): τότε η ομάδα μένει λίγη και ένας αγώνας με λιγότερους από 11 σταματά με «virtual_staff..cpp 195», «match_eng..cpp 612» ή «652». Η βάση της SI έχει μερικά τέτοια έθνη· με αλλαγμένο έτος εκκίνησης χωρίς μετακίνηση ημερομηνιών, όλα τα μεγάλα. Η διόρθωση προσθέτει νεαρούς παίκτες (γεννημένοι 1981-1985, ικανότητα 40-60) σε συλλόγους του έθνους, μέχρι 15, με ονόματα του έθνους· είναι φτιαγμένοι από το πρόγραμμα, έλεγξέ τους στους Παίκτες.",
  reserve_short: "Ένας αγώνας εφέδρων θέλει 11 παίκτες, με το πολύ 3 πάνω από 21 (σφάλματα F009, F010 του Bosman Edition: «match_eng..cpp 612 / 652»). Το παιχνίδι συμπληρώνει τις ομάδες του υπολογιστή με εικονικούς παίκτες, άρα μετράει κυρίως για τον σύλλογο που διαχειρίζεσαι και για παιχνίδια Bosman πολλών σεζόν. Σύλλογοι με άδεια λίστα δεν εμφανίζονται (το παιχνίδι φτιάχνει όλους τους παίκτες τους). Η διόρθωση προσθέτει νεαρούς παίκτες του έθνους του συλλόγου μέχρι 15.",
  div_no_nation: "Το παιχνίδι βγάζει όλους από σύλλογο χωρίς έθνος στη φόρτωση και δεν μπορεί να τον συμπληρώσει με εικονικούς παίκτες (0x90db33), άρα ένας αγώνας του μπορεί να σταματήσει με «virtual_staff..cpp 195» (σφάλματα F084, F085 του Bosman Edition). Η διόρθωση δίνει στον σύλλογο το έθνος της κατηγορίας του.",
  game_code_names: "17 εγγραφές που ο κώδικας του παιχνιδιού βρίσκει με το πλήρες όνομά τους (Godoy Cruz, Elgin City, Peterhead, C.P. Mérida, οι τέσσερις Northern Irish Group, το κύπελλο δημοσιογράφων της Τουρκίας, δύο βραβεία Βελγίου, πέντε χρώματα). Το παιχνίδι ξεκινά χωρίς αυτές και δεν δείχνει μήνυμα, αλλά ο κώδικας που τις χρησιμοποιεί μπορεί να αποτύχει· το Bosman Edition δεν αφήνει διαγραφή ή μετονομασία τους. Πολλές βάσεις κοινότητας λείπουν μερικές.",
  squad_twice: "Ένας παίκτης σε δύο θέσεις του ρόστερ του ίδιου συλλόγου σταματά το παιχνίδι όταν ο σύλλογος διαλέγει ενδεκάδα (match_man.cpp 1225). Το «Ξαναμέτρημα» βάζει τον καθένα σε μία θέση.",
  club_no_nation: "Το παιχνίδι βγάζει από τον σύλλογο όποιον είναι σε σύλλογο χωρίς έθνος, όταν φορτώνει τη βάση· ξεκινούν το παιχνίδι χωρίς σύλλογο. Δώσε έθνος στον σύλλογο ή μετακίνησέ τους.",
  club_same_name: "Το παιχνίδι βρίσκει συλλόγους με το όνομα (player_setup.cfg και οι δικοί του βασικοί σύλλογοι) και παίρνει τον πρώτο. Υπάρχουν ήδη κάποιοι στη βάση της SI.",
  setup_stop: "Γραμμές LOAN του player_setup.cfg που το παιχνίδι υπογράφει στην αρχή νέου παιχνιδιού: δανεισμός στον δικό του σύλλογο (μπαίνει δύο φορές στο ρόστερ: match_man.cpp 1225 όταν ο σύλλογος βγάζει ενδεκάδα), σε σύλλογο χωρίς έθνος, ή δανεισμός κάποιου που δεν είναι παίκτης (μένει με συμβόλαιο χωρίς σύλλογο: Database.cpp 17353 αργότερα). Τα βρήκε το CM 01/02 Bosman Edition (σφάλματα F117, F118), που από την 0.8.x προσπερνά μόνο του τέτοιες γραμμές· το αρχικό cm0102.exe και τα patched δεν το κάνουν. Γραμμές που το παιχνίδι προσπερνά έτσι κι αλλιώς είναι μόνο προειδοποιήσεις.",
  setup_warn: "Διόρθωσέ τες στο «Δανεισμοί & μεταγραφές».",
  game_keys: "Σε κάθε εκκίνηση το παιχνίδι ψάχνει ορισμένα έθνη, διοργανώσεις, συλλόγους, βραβεία και χρώματα με το πλήρες όνομά τους. Αν κάποιο λείπει, σταματά με «Unable to find the ... index». Δώσε στην εγγραφή πίσω το παλιό της όνομα (δες το ιστορικό αλλαγών ή ένα αντίγραφο).",
  game_keys_exe: "Η βάση έρχεται με δικό της exe (στον φάκελό της ή στον από πάνω). Αυτό το exe δεν έχει πια αυτά τα ονόματα, άρα δεν τα ψάχνει και η βάση δεν τα χρειάζεται. Θα έλειπαν μόνο με το αρχικό cm0102.exe 3.9.68 ή με το Bosman Edition.",
  division_size_exe: "Το αρχικό cm0102.exe θέλει σταθερό αριθμό ομάδων σε κάποιες λίγκες. Η βάση έρχεται με δικό της exe, που μπορεί να έχει άλλα μεγέθη, γι' αυτό είναι μόνο προειδοποίηση. Αν το νέο παιχνίδι σταματήσει με σφάλμα, βάλε ομάδες στην κατηγορία.",
  game_keys_new: "Η βάση έχει τα νέα ονόματα του CM0102Patcher («Update names»), π.χ. Netherlands αντί για Holland. Παίξ' την με cm0102.exe περασμένο από το CM0102Patcher με «Update names»: αυτό ψάχνει τα νέα ονόματα, οπότε εδώ δεν υπάρχει πρόβλημα. Το αρχικό cm0102.exe 3.9.68 και το Bosman Edition ψάχνουν τα παλιά και βγάζουν «Unable to find the ... index» για το καθένα.",
  zone_nations: "Τα προκριματικά του Παγκοσμίου και του Ευρωπαϊκού μαζεύουν τα έθνη μιας ηπείρου και σταματούν με μήνυμα λάθους αν είναι λίγα (Αφρική 50, Ασία 44, Ωκεανία 10 χωρίς New Caledonia και Papua New Guinea, Ευρώπη 51· Β. και Κ. Αμερική 25 Καραϊβικής + 10 άλλα): wc_african_cup..cpp 85 κ.ά. Οι παλιές βάσεις κρατούν κάποια έθνη ως άδειες γραμμές χωρίς ήπειρο. Η διόρθωση δίνει σε όσα ξέρει η καθαρή βάση CM0102 την ήπειρό τους και τα πεδία που πάνε μαζί. Διαβάστηκε από τον κώδικα του Rust port, δεν δοκιμάστηκε στο παιχνίδι.",
  zone_nations_exe: "Όπως «Ήπειροι με λιγότερα έθνη»: η βάση έρχεται με δικό της exe που μπορεί να μετράει αλλιώς, οπότε είναι μόνο προειδοποίηση.",
  irish_size: "Η Irish Premier Division φτιάχνεται μόνο με 10 ή 12 ομάδες και η Irish First Division μόνο με 9 έως 12 (ire_prm, ire_first στο Rust port). Μετακίνησε ομάδες ανάμεσα στις κατηγορίες. Διαβάστηκε από τον κώδικα, δεν δοκιμάστηκε στο παιχνίδι.",
  division_size: "Κάποιες λίγκες είναι φτιαγμένες για σταθερό αριθμό ομάδων (Premier 20, Ελλάδα Α' 14…). Με λιγότερες, το νέο παιχνίδι σταματά με σφάλμα. Βάλε ομάδες στην κατηγορία (π.χ. με «Ανταλλαγή κατηγορίας»).",
  no_place: "Οι θέσεις του συλλόγου για αυτή τη δουλειά είναι γεμάτες (5 coaches, 7 scouts, 3 physios, 1 manager...). Το παιχνίδι μπορεί να σταματήσει με σφάλμα. Ελευθέρωσε θέση ή άλλαξε τη δουλειά / τον σύλλογο.",
  name_index: "Παίκτες με αυτά τα ονόματα δεν εμφανίζονται στο παιχνίδι.",
  derived: "Οι λίστες των συλλόγων (ποιος έχει ποια θέση), πόσοι χρησιμοποιούν κάθε όνομα, και σύλλογοι / άτομα ανά έθνος, ξαναμετρημένα από τα άτομα. Η βάση της SI έχει ήδη μερικά από αυτά.",
  orphans: "Μάλλον απομεινάρια άλλου εργαλείου. Ο editor τα αφήνει όπως είναι.",
};
const FIX_T: Record<string, [string, string]> = { division_size: ["Μετακίνηση ελεύθερων ομάδων του ίδιου έθνους", "Move in free clubs of the same nation"], division_size_exe: ["Μετακίνηση ελεύθερων ομάδων του ίδιου έθνους", "Move in free clubs of the same nation"], zone_nations: ["Ήπειρος πίσω στα έθνη χωρίς ήπειρο", "Give the nations without a continent their continent back"], zone_nations_exe: ["Ήπειρος πίσω στα έθνη χωρίς ήπειρο", "Give the nations without a continent their continent back"], squad_twice: ["Μία θέση για τον καθένα", "Keep one place each"], u21_short: ["Προσθήκη νεαρών παικτών", "Add young players"], reserve_short: ["Συμπλήρωση μέχρι 15", "Fill up to 15"], div_no_nation: ["Έθνος της κατηγορίας τους", "Give them the nation of their division"], setup_stop: ["Αφαίρεση των γραμμών", "Remove those lines"], hist_orphan: ["Αφαίρεση", "Remove"], hist_year: ["Αφαίρεση", "Remove"], hist_noclub: ["Αφαίρεση", "Remove"], job_records: ["Προσθήκη των στοιχείων που λείπουν", "Add the missing data"], name_index: ["Διόρθωση μετρήματος", "Correct the counts"], derived: ["Νέο μέτρημα", "Recount"] };
const LEVEL_T: Record<string, [string, string]> = { stop: ["⛔ σταματά το παιχνίδι", "⛔ stops the game"], warn: ["⚠ προσοχή", "⚠ attention"], info: ["ℹ τακτοποίηση", "ℹ tidy-up"] };
/** the verdict: can a new game start with this database? */
function readyBanner(res: any[]): HTMLElement {
  const stop = res.filter(c => c.level === "stop" && c.count), warn = res.filter(c => c.level === "warn" && c.count);
  const nm = (c: any) => CHECK_T[c.id] ? T(CHECK_T[c.id][0], CHECK_T[c.id][1]) : c.title;
  if (stop.length) return h("div", { class: "msg bad ready" }, h("b", {}, T(`⛔ Η βάση δεν είναι έτοιμη: ${stop.reduce((n, c) => n + c.count, 0)} προβλήματα μπορούν να σταματήσουν το παιχνίδι.`, `⛔ Not ready: ${stop.reduce((n, c) => n + c.count, 0)} problems can stop the game.`)),
    h("div", { class: "small" }, stop.map(c => `${nm(c)} (${num(c.count)})`).join(" · ")));
  return h("div", { class: "msg ok ready" }, h("b", {}, T("✅ Έτοιμη για νέο παιχνίδι: δεν βρέθηκε τίποτα από όσα ξέρουμε ότι σταματούν το παιχνίδι.", "✅ Ready for a new game: nothing we know of that stops the game was found.")),
    warn.length ? h("div", { class: "small" }, T("Αξίζει μια ματιά: ", "Worth a look: ") + warn.map(c => `${nm(c)} (${num(c.count)})`).join(" · ")) : "");
}
/** the Database screen's button: check and show the verdict */
async function readyCheck() { dupState.tab = "check"; go("check"); await runCheck(); }
async function runCheck() {
  checkState.running = true; render();
  try { checkState.res = await core("edValidate", T("Έλεγχος βάσης…", "Checking the database…"), state.dir, checkState.target); } catch (e: any) { toast(e.message); }
  checkState.running = false; checkState.pick = new Set(); render();
}
const dupState = { tab: "check", sub: "exact", groups: null as any[][] | null, move: true, sel: new Set<number>(), last: -1 };
// a list of groups of people shown side by side, where one is kept and the others are deleted (exact duplicates and similar names)
interface DupSrc { groups: any[][] | null; sel: Set<number>; last: number; reasons?: string[]; reload: () => Promise<void> }
const dupSrc: DupSrc = { groups: null, sel: new Set(), last: -1, reload: () => loadDups() };
const simSrc: DupSrc = { groups: null, sel: new Set(), last: -1, reasons: [], reload: async () => { await simSearch(); } };
async function loadDups() { dupSrc.sel.clear(); dupSrc.last = -1; try { dupSrc.groups = await core("edDuplicates", T("Αναζήτηση διπλών…", "Looking for duplicates…"), state.dir); } catch (e: any) { toast(e.message); } dupState.groups = dupSrc.groups; render(); }
async function simSearch(out?: string) {
  const t = state.tools;
  try {
    t.sim = await core("findSimilarPeople", T("Αναζήτηση παρόμοιων ονομάτων…", "Searching similar names…"), state.dir, t.simKind, { yobTolerance: t.simTol, maxDistance: t.simDist, sameNation: t.simNation, synonymsFile: t.simSyn || undefined, outFile: out });
    const list = (t.sim.list ?? []).slice(0, 500);
    simSrc.groups = await core("edPeopleCards", T("Ανάγνωση στοιχείων…", "Reading the details…"), state.dir, list.map((g: any) => g.people.map((p: any) => p.id)));
    simSrc.reasons = list.filter((g: any) => new Set(g.people.map((p: any) => p.id)).size > 1).map((g: any) => g.reason);
  } catch (e: any) { t.sim = { error: e.message }; simSrc.groups = null; }
  simSrc.sel.clear(); simSrc.last = -1; render();
}
function viewDups(m: HTMLElement) {
  if (!dupSrc.groups) { m.append(h("button", { class: "btn primary", onclick: loadDups }, T("Εύρεση διπλών", "Find duplicates"))); return; }
  m.append(h("div", { class: "row" }, h("span", { class: "small grow" }, T(`${dupSrc.groups.length} ομάδες με ίδιο όνομα και ημερομηνία γέννησης. Πάτα «Κράτα αυτόν» στο σωστό· οι υπόλοιποι της ομάδας διαγράφονται.`, `${dupSrc.groups.length} groups with the same name and date of birth. Press “Keep this one” on the right one; the others of the group are deleted.`)),
    moveHistBox(), h("button", { class: "btn small", onclick: loadDups }, T("Ανανέωση", "Refresh"))));
  viewDupGroups(m, dupSrc);
}
const moveHistBox = () => h("label", { class: "small" }, h("input", { type: "checkbox", checked: dupState.move, onchange: (e: any) => { dupState.move = e.target.checked; } }), T(" μετέφερε το ιστορικό καριέρας τους σε αυτόν που μένει", " move their career history to the one who stays"));
async function afterMerge(src: DupSrc) {
  state.info = await core("dbInfo", null, state.dir); resetAfterPeopleChange();
  // staff_ids after the deleted ones moved: every list of groups is stale
  dupSrc.groups = null; dupState.groups = null;
  if (src === simSrc) await simSearch(); else { simSrc.groups = null; await loadDups(); }
}
function viewDupGroups(m: HTMLElement, src: DupSrc) {
  const G = src.groups!;
  m.append(dupBulkBar(src));
  const F: [string, string][] = [["staff_id", "staff_id"], ["first_name", T("Όνομα", "First name")], ["second_name", T("Επώνυμο", "Second name")], ["common_name", "Common name"], ["dob", T("Γέννηση", "Born")],
    ["nation", T("Έθνος", "Nation")], ["club", T("Σύλλογος", "Club")], ["job", T("Θέση", "Job")], ["ca", "CA"], ["pa", "PA"], ["value", T("Αξία", "Value")], ["contract_end", T("Συμβόλαιο", "Contract")], ["history", T("Ιστορικό", "History")]];
  G.slice(0, 200).forEach((g, gi) => {
    const most = Math.max(2, g.length);
    const box = h("input", { type: "checkbox", checked: src.sel.has(gi), title: T("Shift+κλικ = διάστημα", "Shift+click = range"), onclick: (e: any) => {
      const on = e.target.checked;
      if (e.shiftKey && src.last >= 0) { const [a, b] = [Math.min(src.last, gi), Math.max(src.last, gi)]; for (let i = a; i <= b; i++) on ? src.sel.add(i) : src.sel.delete(i); }
      else on ? src.sel.add(gi) : src.sel.delete(gi);
      src.last = gi; render();
    } });
    const keepBtn = (p: any) => h("button", { class: "btn small primary", onclick: async () => {
      const others = g.filter((x: any) => x.staff_id !== p.staff_id).map((x: any) => x.staff_id);
      if (!(await ask(T(`Να μείνει ο ${p.name} (staff_id ${p.staff_id}) και να διαγραφούν οι ${others.join(", ")};${dupState.move ? " Το ιστορικό τους μεταφέρεται σε αυτόν." : ""}`, `Keep ${p.name} (staff_id ${p.staff_id}) and delete ${others.join(", ")}?${dupState.move ? " Their history is moved to the one kept." : ""}`)))) return;
      try {
        const r = await core("edMerge", T("Συγχώνευση και επαλήθευση…", "Merging and verifying…"), state.dir, p.staff_id, others, dupState.move);
        logged("merge", `${p.name}: kept staff_id ${p.staff_id}, deleted ${others.join(", ")}, moved ${r.moved} history lines`, r.backup);
        toast(T(`Έγινε. Μεταφέρθηκαν ${r.moved} γραμμές ιστορικού. Αντίγραφο: ${r.backup}`, `Done. ${r.moved} history lines moved. Backup: ${r.backup}`));
        await afterMerge(src);
      } catch (e: any) { toast(e.message); }
    } }, T("Κράτα αυτόν", "Keep this one"));
    const cols = h("colgroup", {}, h("col", { class: "dlab" }), ...Array.from({ length: most }, () => h("col", {})));
    if (most > 4) cols.dataset.wide = String(150 + most * 200);
    const t = h("table", { class: "duptable" }, cols,
      h("thead", {}, h("tr", {}, h("th", {}), ...Array.from({ length: most }, (_, i) => h("th", {}, g[i] ? keepBtn(g[i]) : "")))),
      h("tbody", {}, ...F.map(([k, l]) => { const vals = g.map((p: any) => String(p[k] ?? "")); const differ = new Set(vals).size > 1;
        return h("tr", { class: differ ? "differ" : "" }, h("td", { class: "small" }, l), ...Array.from({ length: most }, (_, i) => { const v = vals[i];
          return h("td", { title: v ?? "" }, v === undefined ? "" : k === "value" && v ? "£" + num(Number(v)) : (k === "contract_end" || k === "dob") ? dmy(v) : v); })); })));
    m.append(h("div", { class: "card" + (src.sel.has(gi) ? " dupon" : "") },
      h("label", { class: "dupsel duphead" }, box, h("b", {}, `${g[0].name}`), g[0].dob ? h("span", { class: "small" }, ` · ${dmy(String(g[0].dob))}`) : "", g.length > 2 ? h("span", { class: "small" }, T(` · ${g.length} άτομα`, ` · ${g.length} people`)) : "", src.reasons?.[gi] ? h("span", { class: "chip" }, src.reasons[gi]) : ""),
      h("div", { class: "tbl" }, t)));
    if (cols.dataset.wide) t.style.minWidth = cols.dataset.wide + "px";   // many people: scroll sideways instead of squeezing
  });
  if (G.length > 200) m.append(h("div", { class: "small" }, T(`Φαίνονται οι πρώτες 200 από ${num(G.length)} ομάδες· το «όλες» επιλέγει και τις υπόλοιπες.`, `The first 200 of ${num(G.length)} groups are shown; “all” selects the rest too.`)));
}
function dupBulkBar(src: DupSrc): HTMLElement {
  const G = src.groups!, sel = src.sel;
  const run = async (which: number) => {
    const groups = [...sel].sort((a, b) => a - b).map(i => G[i]).filter(Boolean);
    const ok = groups.filter(g => g.length > which);
    const del = ok.reduce((n, g) => n + g.length - 1, 0);
    if (!ok.length) { toast(T("Καμία επιλεγμένη ομάδα δεν έχει τόσα άτομα.", "No selected group has that many people.")); return; }
    if (!(await ask(T(`Σε ${num(ok.length)} ομάδες θα μείνει ο ${which ? "2ος" : "1ος"} (κατά staff_id, όπως οι στήλες) και θα διαγραφούν ${num(del)} άτομα.${dupState.move ? " Το ιστορικό τους μεταφέρεται σε αυτόν που μένει." : ""} Συνέχεια;`,
      `In ${num(ok.length)} groups the ${which ? "2nd" : "1st"} (by staff_id, as the columns show) stays and ${num(del)} people are deleted.${dupState.move ? " Their history moves to the one kept." : ""} Go on?`)))) return;
    try {
      const r = await core("edMergeMany", T("Συγχώνευση και επαλήθευση…", "Merging and verifying…"), state.dir, ok.map(g => g.map((p: any) => p.staff_id)), which, dupState.move);
      logged("merge", `Bulk merge${src === simSrc ? " (similar names)" : ""}: kept the ${which ? "2nd" : "1st"} in ${r.groups} groups, deleted ${r.removed}, moved ${r.moved} history lines`, r.backup);
      toast(T(`Έγινε: διαγράφηκαν ${num(r.removed)}, μεταφέρθηκαν ${num(r.moved)} γραμμές ιστορικού. Αντίγραφο: ${r.backup}`, `Done: ${num(r.removed)} deleted, ${num(r.moved)} history lines moved. Backup: ${r.backup}`));
      await afterMerge(src);
    } catch (e: any) { toast(e.message); }
  };
  return h("div", { class: "selbar dupbar" }, h("span", { class: "small" }, T("Επιλογή:", "Select:")),
    h("button", { class: "btn small", onclick: () => { G.forEach((_, i) => sel.add(i)); render(); } }, T(`όλες (${num(G.length)})`, `all (${num(G.length)})`)),
    sel.size ? h("button", { class: "btn small", onclick: () => { sel.clear(); render(); } }, T("καμία", "none")) : "",
    h("span", { class: "sep" }),
    sel.size ? h("b", { class: "selcount" }, T(`${num(sel.size)} ομάδες`, `${num(sel.size)} groups`)) : h("span", { class: "small" }, T("Shift+κλικ = διάστημα", "Shift+click = range")),
    sel.size ? h("button", { class: "btn small primary", onclick: () => run(0) }, T("Κράτα τον 1ο", "Keep the 1st")) : "",
    sel.size ? h("button", { class: "btn small primary", onclick: () => run(1) }, T("Κράτα τον 2ο", "Keep the 2nd")) : "");
}
function viewCheck(m: HTMLElement) {
  m.append(h("div", { class: "row ed-head" }, h("h1", { class: "grow" }, T("Έλεγχος βάσης", "Check database")),
    state.info && dupState.tab === "check" ? h("label", { class: "small", title: T("Για ποιο παιχνίδι είναι η βάση. «Αυτόματα»: Bosman Edition αν ο φάκελος βρίσκεται μέσα σε φάκελο παιχνιδιού Bosman.", "Which game the database is for. “Automatic”: Bosman Edition when the folder is inside a Bosman Edition game folder.") },
      T("Παιχνίδι ", "Game "), h("select", { onchange: (e: any) => { checkState.target = e.target.value; if (checkState.res) runCheck(); } },
        ...([["auto", T("Αυτόματα", "Automatic")], ["original", "Original / patched"], ["bosman", "Bosman Edition"]] as [string, string][]).map(([v, l]) => h("option", { value: v, selected: checkState.target === v ? "" : undefined }, l)))) : "",
    state.info && dupState.tab === "check" ? h("button", { class: "btn primary", onclick: runCheck }, checkState.res ? T("Νέος έλεγχος", "Check again") : T("Έλεγχος", "Check")) : ""));
  if (!state.info) { m.append(h("div", { class: "msg warn" }, T("Διάλεξε πρώτα βάση δεδομένων.", "Choose a database first."))); return; }
  m.append(h("div", { class: "ed-tabs" }, ...[["check", T("Έλεγχος και διορθώσεις", "Check and fixes")], ["index", T("Ευρετήρια", "Indexes")], ["quality", T("Αναφορά ποιότητας", "Quality report")], ["repair", T("Επιδιόρθωση", "Repair")]].map(([id, l]) => h("button", { class: dupState.tab === id ? "on" : "", onclick: () => { dupState.tab = id; render(); } }, l))));
  if (dupState.tab !== "check") { toolSections(m, [dupState.tab]); return; }
  m.append(h("p", { class: "sub" }, T("Ομάδες προβλημάτων με παραδείγματα· διαλέγεις τι θα διορθωθεί. Οι διορθώσεις γράφονται μαζί, με ένα αντίγραφο ασφαλείας.", "Problems in groups with examples; you choose what gets fixed. Fixes are written together, with one backup.")));
  const res = checkState.res;
  if (!res) return;
  m.append(readyBanner(res));
  const RANK: Record<string, number> = { stop: 0, warn: 1, info: 2 };
  const sorted = [...res].sort((a: any, b: any) => (a.count ? 0 : 1) - (b.count ? 0 : 1) || RANK[a.level] - RANK[b.level]);
  for (const c of sorted) {
    const bosmanLoans = c.id === "setup_stop" && c.level === "info";
    const t = bosmanLoans ? T("Δανεισμοί που σταματούν το αρχικό παιχνίδι (το Bosman Edition τους προσπερνά)", "Loans that stop the original game (Bosman Edition skips them)") : CHECK_T[c.id] ? T(CHECK_T[c.id][0], CHECK_T[c.id][1]) : c.title, ok = c.count === 0;
    const ex = c.examples.filter(Boolean);
    m.append(h("div", { class: "card checkcard" + (ok ? " ok" : " lvlcard-" + c.level) },
      h("div", { class: "row" },
        c.fix && !ok ? h("input", { type: "checkbox", checked: checkState.pick.has(c.id), onchange: (e: any) => { e.target.checked ? checkState.pick.add(c.id) : checkState.pick.delete(c.id); render(); } }) : h("span", { class: "chk" }, ok ? "✔" : "ℹ"),
        h("b", { class: "grow" }, t), ok ? "" : h("span", { class: "chip lvl-" + c.level }, LEVEL_T[c.level] ? T(LEVEL_T[c.level][0], LEVEL_T[c.level][1]) : c.level),
        h("span", { class: "chip " + (ok ? "ok" : c.fix ? "warn" : "") }, ok ? T("εντάξει", "fine") : num(c.count)),
        c.fix && !ok ? h("span", { class: "small" }, "→ " + (FIX_T[c.id] ? T(FIX_T[c.id][0], FIX_T[c.id][1]) : c.fix)) : ""),
      h("div", { class: "small" }, (bosmanLoans && lang === "el" ? "Η βάση βρίσκεται σε φάκελο CM 01/02 Bosman Edition, που προσπερνά μόνο του αυτές τις γραμμές, άρα εδώ είναι πληροφορία. Το αρχικό cm0102.exe και οι patched εκδόσεις του θα σταματούσαν. " : "") + (lang === "el" && INFO_T[c.id] ? INFO_T[c.id] : c.info)),
      ex.length ? h("details", {}, h("summary", { class: "small" }, T(`Παραδείγματα (${ex.length}${c.count > ex.length ? " από " + num(c.count) : ""})`, `Examples (${ex.length}${c.count > ex.length ? " of " + num(c.count) : ""})`)), h("ul", { class: "errs" }, ...ex.map((x: string) => h("li", {}, x)))) : ""));
  }
  if (checkState.pick.size) m.append(h("div", { class: "row" }, h("span", { class: "grow" }),
    h("button", { class: "btn primary", onclick: async () => {
      if (!(await ask(T(`Να γίνουν ${checkState.pick.size} διορθώσεις; Κρατιέται αντίγραφο ασφαλείας.`, `Apply ${checkState.pick.size} fixes? A backup is kept.`)))) return;
      try {
        const r = await core("edValidateFix", T("Διόρθωση και νέος έλεγχος…", "Fixing and checking again…"), state.dir, [...checkState.pick], checkState.target);
        checkState.res = r.checks; checkState.pick = new Set();
        logged("check", `Check database fixes: ${Object.entries(r.done).map(([k, v]) => `${k} ${v}`).join(", ")}`, r.backup);
        toast(T("Έγινε. Αντίγραφο: ", "Done. Backup: ") + r.backup);
        state.info = await core("dbInfo", null, state.dir);
        for (const k of ["players", "nonplayers"] as Kind[]) state.list[k].res = null;
        render();
      } catch (e: any) { toast(e.message); }
    } }, T(`Εφαρμογή ${checkState.pick.size} διορθώσεων`, `Apply ${checkState.pick.size} fixes`))));
}

// ================================================================ shared pickers
let peopleIdx: string[] | null = null;
async function people(): Promise<string[]> { if (!peopleIdx) peopleIdx = (await core("edPeopleIndex", T("Φόρτωση ονομάτων…", "Loading names…"), state.dir) as string[]).filter(Boolean); return peopleIdx; }
let stadiumLk: { stadiums: string[]; cities: string[] } | null = null;
async function stadiumLookups() { if (!stadiumLk) stadiumLk = await core("edStadiumLookups", null, state.dir); return stadiumLk!; }
const rgb = (c: any) => c ? `rgb(${c.r},${c.g},${c.b})` : "transparent";
/** list box for a colour with a swatch */
function colourSelect(colours: any[], cur: number, on: (v: number) => void): HTMLElement {
  const sw = h("span", { class: "swatch", style: `background:${rgb(colours[cur])}` });
  const sel = h("select", { onchange: (e: any) => { const v = Number(e.target.value); sw.style.background = rgb(colours[v]); on(v); } },
    ...(cur < 0 ? [h("option", { value: String(cur), selected: "" }, "—")] : []), ...colours.map((c: any) => h("option", { value: String(c.colour_id), selected: c.colour_id === cur ? "" : undefined }, c.name)));
  return h("span", { class: "colsel" }, sw, sel);
}

// ================================================================ club: kit, stadium, favourite / disliked people, rivals
const kitState = { cid: -1, data: null as any, draft: {} as any, stadium: "" };
function clubKitPanel(c: any): HTMLElement {
  const box = h("div", {});
  if (kitState.cid !== c.club_id || !kitState.data) {
    kitState.cid = c.club_id; kitState.data = null; kitState.draft = {}; kitState.stadium = "";
    Promise.all([core("edClubExtras", null, state.dir, c.club_id), people(), stadiumLookups()]).then(([d]) => { kitState.data = d; render(); }).catch(e => toast(e.message));
    box.append(h("div", { class: "small" }, T("Φόρτωση…", "Loading…"))); return box;
  }
  const d = kitState.data, dr = kitState.draft;
  const KL: Record<string, [string, string]> = { home_fg: ["Εντός: γράμματα", "Home: text"], home_bg: ["Εντός: φανέλα", "Home: shirt"], home_trim: ["Εντός: ρέλι", "Home: trim"], away_fg: ["Εκτός: γράμματα", "Away: text"], away_bg: ["Εκτός: φανέλα", "Away: shirt"], away_trim: ["Εκτός: ρέλι", "Away: trim"] };
  const kitCur = (k: string) => (dr.kit && k in dr.kit ? dr.kit[k] : d.kit[k]);
  const shirt = (side: string) => h("div", { class: "kitprev", style: `background:${rgb(d.colours[kitCur(side + "_bg")])};color:${rgb(d.colours[kitCur(side + "_fg")])};border-color:${rgb(d.colours[kitCur(side + "_trim")])}` }, side === "home" ? T("Εντός", "Home") : T("Εκτός", "Away"));
  const prevBox = h("div", { class: "row" }, shirt("home"), shirt("away"));
  box.append(h("h4", {}, T("Χρώματα φανέλας", "Kit colours")), prevBox,
    h("div", { class: "fgrid" }, ...Object.keys(KL).map(k => h("label", { class: "fld" }, h("span", {}, T(KL[k][0], KL[k][1])),
      colourSelect(d.colours, kitCur(k), v => { (dr.kit ??= {})[k] = v; prevBox.replaceChildren(shirt("home"), shirt("away")); })))));
  const list = (key: "favourite" | "disliked" | "rivals", items: string[], ph: string) => h("div", { class: "fgrid" }, ...[0, 1, 2].map(i => {
    const cur = dr[key]?.[i] ?? d[key][i] ?? "";
    return h("label", { class: "fld" }, h("span", {}, `${i + 1}`), combo(cur, items, ph, v => { (dr[key] ??= [...d[key]])[i] = v; }, "", true));
  }));
  box.append(h("h4", {}, T("Γήπεδο", "Stadium")), h("div", { class: "row" }, h("div", { class: "grow" }, combo(kitState.stadium || (c.stadium ? stadiumLk!.stadiums.find(x => x.startsWith(c.stadium.name + " — ")) ?? "" : ""), stadiumLk!.stadiums, T("Γήπεδο", "Stadium"), v => { kitState.stadium = v; })),
      h("span", { class: "small" }, T("Το γήπεδο αλλάζει με το «Αποθήκευση» αυτής της καρτέλας.", "The stadium changes with this tab's “Save”."))),
    h("h4", {}, T("Αγαπημένα πρόσωπα του συλλόγου", "Favourite people of the club")), list("favourite", peopleIdx!, T("άτομο", "person")),
    h("h4", {}, T("Αντιπαθή πρόσωπα", "Disliked people")), list("disliked", peopleIdx!, T("άτομο", "person")),
    h("h4", {}, T("Αντίπαλοι", "Rivals")), list("rivals", state.lookups!.clubs, T("σύλλογος", "club")),
    h("div", { class: "row" }, h("span", { class: "grow" }), h("button", { class: "btn primary", onclick: async () => {
      try {
        let backup = "";
        if (Object.keys(dr).length) {
          const r = await core("edClubExtrasSave", T("Αποθήκευση…", "Saving…"), state.dir, c.club_id, dr);
          if (!r.ok) { clubState.errors = r.errors; render(); return; }
          backup = r.backup;
        }
        const cur = c.stadium ? stadiumLk!.stadiums.find(x => x.startsWith(c.stadium.name + " — ")) : "";
        if (kitState.stadium && kitState.stadium !== cur) { const r = await core("edClubSetStadium", T("Αποθήκευση…", "Saving…"), state.dir, c.club_id, kitState.stadium); backup = r.backup; }
        if (backup) { logged("club", `${c.row.long_name}: kit / stadium / relations`, backup); toast(T("Αποθηκεύτηκε. Αντίγραφο: ", "Saved. Backup: ") + backup); }
        else toast(T("Καμία αλλαγή.", "No changes."));
        kitState.data = null; await openClub(c.club_id);
      } catch (e: any) { clubState.errors = [e.message]; render(); }
    } }, T("Αποθήκευση", "Save"))));
  return box;
}

// ================================================================ stadiums, awards, officials, colours
const moreState = { sub: "stadiums" as "stadiums" | "cities" | "awards" | "officials" | "colours", weather: [] as { id: number; name: string }[], q: "", list: [] as any[], cur: null as any, draft: {} as Record<string, string>, hist: null as any[] | null, errors: [] as string[] };
async function moreLoad() {
  const fn = { stadiums: "edStadiumList", cities: "edCityList", awards: "edAwardList", officials: "edOfficialList", colours: "edColours" }[moreState.sub];
  try { moreState.list = await core(fn, null, state.dir, ...(moreState.sub === "colours" || moreState.sub === "awards" || moreState.sub === "cities" ? [] : [""])); } catch (e: any) { toast(e.message); }
  if (moreState.sub === "stadiums") await stadiumLookups();
  if (moreState.sub === "cities") try { moreState.weather = await core("edWeatherRegions", null, state.dir); } catch { moreState.weather = []; }
  if (moreState.sub === "awards") await people();
  render();
}
async function openMore(id: number) {
  moreState.draft = {}; moreState.hist = null; moreState.errors = [];
  try {
    if (moreState.sub === "stadiums") moreState.cur = moreState.list.find(x => x.stadium_id === id);
    else if (moreState.sub === "cities") moreState.cur = moreState.list.find(x => x.city_id === id);
    else if (moreState.sub === "colours") moreState.cur = moreState.list.find(x => x.colour_id === id);
    else if (moreState.sub === "awards") moreState.cur = await core("edAwardGet", null, state.dir, id);
    else { moreState.cur = await core("edOfficialGet", null, state.dir, id); await stadiumLookups(); }
  } catch (e: any) { toast(e.message); }
  render();
}
function viewMore(m: HTMLElement) {
  m.append(h("div", { class: "row ed-head" }, h("h1", { class: "grow" }, T("Γήπεδα, πόλεις, βραβεία, διαιτητές, χρώματα", "Stadiums, cities, awards, officials, colours"))));
  if (!state.info) { m.append(h("div", { class: "msg warn" }, T("Διάλεξε πρώτα βάση δεδομένων.", "Choose a database first."))); return; }
  const subs: [typeof moreState.sub, string][] = [["stadiums", T("Γήπεδα", "Stadiums")], ["cities", T("Πόλεις", "Cities")], ["awards", T("Βραβεία", "Awards")], ["officials", T("Διαιτητές", "Officials")], ["colours", T("Χρώματα", "Colours")]];
  m.append(h("div", { class: "ed-tabs" }, ...subs.map(([id, l]) => h("button", { class: moreState.sub === id ? "on" : "", onclick: () => { moreState.sub = id; moreState.cur = null; moreState.q = ""; moreState.list = []; render(); moreLoad(); } }, l))));
  const q = norm2(moreState.q), sub = moreState.sub;
  const idKey = { stadiums: "stadium_id", cities: "city_id", awards: "award_id", officials: "official_id", colours: "colour_id" }[sub];
  const cols: [string, string][] = sub === "stadiums" ? [["name", T("Γήπεδο", "Stadium")], ["city", T("Πόλη", "City")], ["capacity", T("Χωρητικότητα", "Capacity")], ["clubs", T("Σύλλογοι", "Clubs")]]
    : sub === "cities" ? [["name", T("Πόλη", "City")], ["nation", T("Έθνος", "Nation")], ["attraction", T("Ελκυστικότητα", "Attraction")], ["weather_name", T("Καιρός", "Weather")]]
    : sub === "awards" ? [["name", T("Βραβείο", "Award")], ["history", T("Χρονιές", "Years")]]
    : sub === "officials" ? [["name", T("Διαιτητής", "Official")], ["nation", T("Έθνος", "Nation")], ["ca", "CA"], ["reputation", T("Φήμη", "Rep.")]]
    : [["name", T("Χρώμα", "Colour")], ["rgb", "RGB"]];
  const rows = moreState.list.filter((x: any) => !q || norm2(x.name).includes(q) || norm2(x.city ?? "").includes(q) || norm2(x.nation ?? "").includes(q) || (x.clubs ?? []).some((c: string) => norm2(c).includes(q)));
  const body = h("tbody", {});
  for (const x of rows.slice(0, 800)) body.append(h("tr", { class: "click" + (moreState.cur && moreState.cur[idKey] === x[idKey] ? " hl" : ""), onclick: () => openMore(x[idKey]) },
    ...cols.map(([k]) => h("td", {}, k === "rgb" ? h("span", { class: "row" }, h("span", { class: "swatch", style: `background:${rgb(x)}` }), `${x.r}, ${x.g}, ${x.b}`) : k === "clubs" ? (x.clubs ?? []).join(", ") : k === "capacity" ? num(x[k]) : String(x[k] ?? "")))));
  const left = h("div", { class: "ed-list card" },
    h("div", { class: "combo has-x" }, h("input", { type: "text", id: "mq", value: moreState.q, placeholder: T("Αναζήτηση…", "Search…"), oninput: (e: any) => { moreState.q = e.target.value; clearTimeout(clubTimer); clubTimer = setTimeout(() => { render(); const i = $("mq") as HTMLInputElement; i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); } }),
      h("button", { class: "clearx", onclick: () => { moreState.q = ""; render(); } }, "✕")),
    h("div", { class: "small" }, moreState.list.length ? T(`${num(rows.length)} αποτελέσματα`, `${num(rows.length)} results`) : T("Φόρτωση…", "Loading…")),
    h("div", { class: "tbl ed-tbl" }, h("table", {}, h("thead", {}, h("tr", {}, ...cols.map(([, l]) => h("th", {}, l)))), body)));
  m.append(h("div", { class: "ed-split" }, left, h("div", { class: "ed-panel card" }, morePanel())));
}
function morePanel(): HTMLElement {
  const c = moreState.cur, sub = moreState.sub, d = moreState.draft, box = h("div", {});
  if (!c) return h("div", { class: "small ed-empty" }, T("Διάλεξε από τη λίστα.", "Pick one from the list."));
  const LB: Record<string, [string, string]> = { name: ["Όνομα", "Name"], city: ["Πόλη", "City"], capacity: ["Χωρητικότητα", "Capacity"], seating: ["Καθίσματα", "Seating"], expansion: ["Δυνατότητα επέκτασης", "Expansion"],
    first_name: ["Όνομα", "First name"], second_name: ["Επώνυμο", "Second name"], dob: ["Ημ. γέννησης", "Date of birth"], nation: ["Έθνος", "Nation"], ca: ["Τρέχουσα ικανότητα (CA)", "Current ability (CA)"], pa: ["Δυνατότητα (PA)", "Potential ability (PA)"], reputation: ["Φήμη", "Reputation"],
    allowing_flow: ["Allowing flow", "Allowing flow"], discipline: ["Discipline (Harshness)", "Discipline (Harshness)"], running_line: ["Running line", "Running line"], refereeing: ["Refereeing", "Refereeing"],
    important_matches: ["Important matches", "Important matches"], pressure: ["Pressure", "Pressure"], time_keeping: ["Time keeping", "Time keeping"],
    nearby: ["Κοντινό γήπεδο", "Nearby stadium"], roof: ["Συρόμενη οροφή", "Retractable roof"], heating: ["Θέρμανση αγωνιστικού χώρου", "Under-soil heating"],
    latitude: ["Γεωγρ. πλάτος (°)", "Latitude (°)"], longitude: ["Γεωγρ. μήκος (°)", "Longitude (°)"], attraction: ["Ελκυστικότητα (0–20)", "Attraction (0–20)"], weather: ["Περιοχή καιρού", "Weather region"],
    r: ["Κόκκινο (0–255)", "Red (0–255)"], g: ["Πράσινο (0–255)", "Green (0–255)"], b: ["Μπλε (0–255)", "Blue (0–255)"] };
  const fld = (k: string, type = "text", list?: string[], cls = "") => {
    const orig = String(c[k] ?? ""), wrap = h("label", { class: "fld " + cls + (k in d ? " changed" : "") }, h("span", {}, T(LB[k][0], LB[k][1])));
    const on = (v: string) => { if (v === orig) delete d[k]; else d[k] = v; wrap.classList.toggle("changed", k in d); };
    wrap.append(list ? combo(k in d ? d[k] : orig, list, "", on, "", k === "city" || k === "nearby") : h("input", { type, value: k in d ? d[k] : k === "dob" ? dmy(orig) : orig, oninput: (e: any) => on(e.target.value) }));
    return wrap;
  };
  const chk = (k: string) => {
    const orig = String(c[k] ?? "0"), wrap = h("label", { class: "fld chk" + (k in d ? " changed" : "") });
    wrap.append(h("input", { type: "checkbox", checked: (k in d ? d[k] : orig) === "1", onchange: (e: any) => { const v = e.target.checked ? "1" : "0"; if (v === orig) delete d[k]; else d[k] = v; wrap.classList.toggle("changed", k in d); } }), h("span", {}, T(LB[k][0], LB[k][1])));
    return wrap;
  };
  const save = async () => {
    try {
      const id = c[{ stadiums: "stadium_id", cities: "city_id", awards: "award_id", officials: "official_id", colours: "colour_id" }[sub]];
      const fn = { stadiums: "edStadiumSave", cities: "edCitySave", awards: "edAwardSave", officials: "edOfficialSave", colours: "edColourSave" }[sub];
      const args: any[] = [state.dir, id, d]; if (sub === "awards") args.push(moreState.hist ?? undefined);
      const r = await core(fn, T("Αποθήκευση και επαλήθευση…", "Saving and verifying…"), ...args);
      if (!r.ok) { moreState.errors = r.errors; render(); return; }
      logged(sub, `${c.name ?? `${c.first_name} ${c.second_name}`}: ${[...Object.entries(d).map(([k, v]) => `${k}=${v}`), ...(moreState.hist ? [`history (${moreState.hist.length} years)`] : [])].join(", ")}`, r.backup);
      toast(T("Αποθηκεύτηκε. Αντίγραφο: ", "Saved. Backup: ") + r.backup);
      if (sub === "stadiums" || sub === "cities") stadiumLk = null;
      await moreLoad(); await openMore(id);
    } catch (e: any) { moreState.errors = [e.message]; render(); }
  };
  const title = c.name ?? `${c.first_name} ${c.second_name}`;
  box.append(h("div", { class: "row" }, h("div", { class: "ed-name grow" }, title), h("button", { class: "btn primary", onclick: () => save() }, T("Αποθήκευση", "Save"))));
  if (sub === "stadiums") box.append(h("div", { class: "fgrid" }, fld("name"), fld("city", "text", stadiumLk?.cities ?? []), fld("capacity", "number"), fld("seating", "number"), fld("expansion", "number"),
      fld("nearby", "text", (stadiumLk?.stadiums ?? []).filter(x => !x.endsWith(`(#${c.stadium_id})`)))),
    h("div", { class: "row" }, chk("roof"), chk("heating")),
    h("div", { class: "small" }, T("Κοντινό γήπεδο: δύο σύλλογοι που τα γήπεδά τους δείχνουν το ένα το άλλο δεν παίζουν εντός έδρας την ίδια μέρα (π.χ. Villa Park ↔ St Andrews). Οροφή και θέρμανση φαίνονται στο Finances & Info του συλλόγου.",
      "Nearby stadium: two clubs whose stadiums point at each other do not play at home on the same day (e.g. Villa Park ↔ St Andrews). Roof and heating show on the club's Finances & Info screen.")),
    h("div", { class: "small" }, (c.clubs.length ? T("Γήπεδο των: ", "Home of: ") + c.clubs.join(", ") + ". " : "") + T("Το γήπεδο ενός συλλόγου αλλάζει στο «Σύλλογοι» → «Χρώματα, γήπεδο, σχέσεις».", "A club's stadium is changed in “Clubs” → “Kit, stadium, relations”.")));
  else if (sub === "cities") {
    const wl = moreState.weather.map(w => `${w.id} ${w.name}`), cur = String(c.weather);
    if (!moreState.weather.some(w => String(w.id) === cur)) wl.unshift(cur === "-2" ? T("-2 (κανένας)", "-2 (none)") : cur);
    const wv = "weather" in d ? d.weather : wl.find(x => x.split(" ")[0] === cur) ?? cur;
    const wwrap = h("label", { class: "fld" + ("weather" in d ? " changed" : "") }, h("span", {}, T(LB.weather[0], LB.weather[1])));
    wwrap.append(h("select", { onchange: (e: any) => { const v = e.target.value; if (v.split(" ")[0] === cur) delete d.weather; else d.weather = v; wwrap.classList.toggle("changed", "weather" in d); } }, ...wl.map(x => h("option", { value: x, selected: x === wv }, x))));
    box.append(h("div", { class: "fgrid" }, fld("name"), fld("nation", "text", state.lookups!.nations), fld("latitude"), fld("longitude"), fld("attraction", "number"), wwrap),
      h("div", { class: "small" }, T(`Γήπεδα σε αυτή την πόλη: ${c.stadiums}. Οι συντεταγμένες μετράνε για τις αποστάσεις (π.χ. ταξίδια). Η ελκυστικότητα δείχνει πόσο θέλει το προσωπικό να δουλέψει εκεί. Η περιοχή καιρού είναι γραμμή του Data/weather.cfg.`,
        `Stadiums in this city: ${c.stadiums}. The coordinates count for distances (e.g. travel). Attraction is how much staff want a job there. The weather region is a row of Data/weather.cfg.`)));
  } else if (sub === "colours") box.append(h("div", { class: "row" }, h("span", { class: "swatch big", style: `background:${rgb({ r: d.r ?? c.r, g: d.g ?? c.g, b: d.b ?? c.b })}` })), h("div", { class: "fgrid" }, lockName(fld("name"), "colour", c.name), fld("r", "number"), fld("g", "number"), fld("b", "number")),
    h("div", { class: "small" }, T("Η αλλαγή ενός χρώματος αλλάζει τις φανέλες όλων των συλλόγων που το χρησιμοποιούν.", "Changing a colour changes the kits of every club that uses it.")));
  else if (sub === "officials") {
    const city = c.city;
    box.append(h("div", { class: "fgrid" }, fld("first_name"), fld("second_name"), fld("dob"), fld("nation", "text", state.lookups!.nations), fld("city", "text", stadiumLk?.cities ?? []), fld("ca", "number"), fld("pa", "number"), fld("reputation", "number")),
      h("h4", {}, T("Χαρακτηριστικά (0–20)", "Attributes (0–20)")), h("div", { class: "fgrid small-f" }, ...["allowing_flow", "discipline", "important_matches", "pressure", "refereeing", "running_line", "time_keeping"].map(k => fld(k, "number"))),
      h("div", { class: "small" }, T("Από τον κώδικα του παιχνιδιού: Allowing flow = πόσο συχνά αφήνει το παιχνίδι να συνεχίσει μετά από τάκλιν. Discipline = αυστηρότητα στις κάρτες (Harshness στο Official Stats: Harsh από 19, Strict από 13, Fair από 6). Refereeing = πόσο σπάνια χάνει φάουλ. Running line = πόσο σπάνια χάνει οφσάιντ. Τα bytes 38, 39 και 42 έχουν κι αυτά τιμές 0–20, αλλά δεν ξέρουμε τι κάνουν.",
        "From the game's code: Allowing flow = how often play goes on after a tackle. Discipline = how harsh the cards are (Harshness on Official Stats: Harsh from 19, Strict from 13, Fair from 6). Refereeing = how rarely he misses a foul. Running line = how rarely he misses an offside. Bytes 38, 39 and 42 hold 0–20 values too, but what they do is not known.")));
    void city;
  } else {
    // awards: name and the winners per year
    box.append(h("div", { class: "fgrid" }, lockName(fld("name"), "award", c.name)), isKey("award", c.name) ? KEY_NOTE() : "");
    const lines = moreState.hist ?? c.history.map((x: any) => ({ year: x.year, places: x.places.map((p: any) => ({ person: p.person, value: p.value })) }));
    const touch = () => { moreState.hist = lines; };
    const body = h("tbody", {});
    lines.forEach((ln: any, i: number) => body.append(h("tr", {},
      h("td", {}, h("input", { type: "number", class: "num", value: String(ln.year), oninput: (e: any) => { ln.year = e.target.value; touch(); } })),
      ...[0, 1, 2].map(k => h("td", {}, h("div", { class: "awcell" }, combo(ln.places[k]?.person ?? "", peopleIdx ?? [], "", v => { (ln.places[k] ??= { person: "", value: 0 }).person = v; touch(); }, "h-combo", true),
        h("input", { type: "number", class: "num", title: T("Ψήφοι / γκολ / βαθμοί", "Votes / goals / points"), value: String(ln.places[k]?.value ?? 0), oninput: (e: any) => { (ln.places[k] ??= { person: "", value: 0 }).value = e.target.value; touch(); } })))),
      h("td", {}, h("button", { class: "btn small", onclick: () => { lines.splice(i, 1); touch(); render(); } }, "✕")))));
    box.append(h("h4", {}, T("Νικητές ανά χρονιά (άτομο και ψήφοι / γκολ)", "Winners per year (person and votes / goals)") + (moreState.hist ? " •" : "")),
      h("div", { class: "tbl" }, h("table", { class: "hist chist awtable" }, h("thead", {}, h("tr", {}, ...[T("Χρονιά", "Year"), "1ος", "2ος", "3ος", ""].map(x => h("th", {}, x)))), body)),
      h("div", { class: "row" }, h("button", { class: "btn", onclick: () => { lines.unshift({ year: String((Number(lines[0]?.year) || 2000) + 1), places: [{ person: "", value: 0 }, { person: "", value: 0 }, { person: "", value: 0 }] }); touch(); render(); } }, T("+ Προσθήκη χρονιάς", "+ Add year")),
        h("span", { class: "small" }, T("Διάλεξε το άτομο από τη λίστα (γράψε μέρος του ονόματος). Οι τίτλοι φαίνονται και στο άτομο.", "Pick the person from the list (type part of the name). The titles also show on the person."))));
  }
  if (moreState.errors.length) box.append(h("div", { class: "msg bad" }, h("ul", { class: "errs" }, ...moreState.errors.map(e => h("li", {}, e)))));
  return box;
}

// ================================================================ backups and change log
const bkState = { list: [] as any[], log: [] as any[], tab: "backups" };
async function backupsLoad() {
  try { bkState.list = await core("edBackups", null, state.dir); bkState.log = await core("edLog", null, state.dir, 500); } catch (e: any) { toast(e.message); }
  render();
}
function viewBackups(m: HTMLElement) {
  m.append(h("div", { class: "row ed-head" }, h("h1", { class: "grow" }, T("Αντίγραφα ασφαλείας & ιστορικό αλλαγών", "Backups & change log")), h("button", { class: "btn", onclick: backupsLoad }, T("Ανανέωση", "Refresh"))));
  if (!state.info) { m.append(h("div", { class: "msg warn" }, T("Διάλεξε πρώτα βάση δεδομένων.", "Choose a database first."))); return; }
  m.append(h("div", { class: "ed-tabs" }, ...[["backups", T("Αντίγραφα ασφαλείας", "Backups")], ["log", T("Ιστορικό αλλαγών", "Change log")]].map(([id, l]) => h("button", { class: bkState.tab === id ? "on" : "", onclick: () => { bkState.tab = id; render(); } }, l))));
  if (bkState.tab === "log") {
    if (!bkState.log.length) { m.append(h("div", { class: "small" }, T("Καμία καταγεγραμμένη αλλαγή ακόμα (καταγράφονται από την έκδοση 1.4.0).", "No changes logged yet (logged from version 1.4.0 on)."))); return; }
    m.append(h("div", { class: "card" }, h("div", { class: "tbl", style: "max-height:calc(100vh - 220px)" }, h("table", {}, h("thead", {}, h("tr", {}, h("th", {}, T("Πότε", "When")), h("th", {}, T("Τι", "What")), h("th", {}, T("Αντίγραφο", "Backup")))),
      h("tbody", {}, ...bkState.log.map((e: any) => h("tr", {}, h("td", { style: "white-space:nowrap" }, new Date(e.when).toLocaleString(lang === "el" ? "el" : "en")), h("td", {}, e.summary), h("td", { class: "small" }, e.backup))))))));
    return;
  }
  m.append(h("p", { class: "sub" }, T("Πριν από κάθε αποθήκευση κρατιέται αντίγραφο των αρχείων που αλλάζουν. Η επαναφορά βάζει πίσω αυτά τα αρχεία (και κρατάει πρώτα αντίγραφο των τωρινών, ώστε να μπορείς να την αναιρέσεις).", "Before every save a copy of the files that change is kept. Restoring puts those files back (and first keeps a copy of the current ones, so you can undo it).")));
  if (!bkState.list.length) { m.append(h("div", { class: "small" }, T("Κανένα αντίγραφο.", "No backups."))); return; }
  if (bkState.list.length > 1) m.append(pruneCard());
  const mb = (n: number) => (n / 1048576).toFixed(1) + " MB";
  const restore = async (b: any) => {
    if (!(await ask(T(`Επαναφορά του αντιγράφου ${b.when}; Τα αρχεία ${b.files.join(", ")} θα γυρίσουν όπως ήταν πριν από εκείνη την αλλαγή. Οι μεταγενέστερες αλλαγές σε αυτά τα αρχεία χάνονται (κρατιέται αντίγραφο των τωρινών).`, `Restore the backup of ${b.when}? The files ${b.files.join(", ")} go back to how they were before that change. Later changes to these files are lost (a copy of the current ones is kept).`)))) return;
    try {
      const r = await core("restoreBackup", T("Επαναφορά…", "Restoring…"), state.dir, b.name);
      logged("restore", `Restored backup ${b.name} (${r.restored.join(", ")})`, r.backup);
      toast(T("Έγινε επαναφορά. Αντίγραφο των προηγούμενων: ", "Restored. Copy of the previous files: ") + r.backup);
      resetEdits(); peopleIdx = null; stadiumLk = null; await openDb(state.dir); state.tab = "backups"; await backupsLoad();
    } catch (e: any) { toast(e.message); }
  };
  const rowOf = (b: any) => h("tr", {}, h("td", { style: "white-space:nowrap" }, b.when), h("td", {}, b.what.length ? b.what.join(" | ") : h("span", { class: "small" }, "—")),
    h("td", { class: "small" }, b.files.join(", ")), h("td", { class: "small" }, mb(b.bytes)), h("td", {}, h("button", { class: "btn small", onclick: () => restore(b) }, T("Επαναφορά", "Restore"))));
  const head = h("tr", {}, ...[T("Πότε", "When"), T("Τι άλλαξε μετά", "What changed then"), T("Αρχεία", "Files"), T("Μέγεθος", "Size"), ""].map(x => h("th", {}, x)));
  m.append(h("div", { class: "card" }, h("div", { class: "tbl", style: "max-height:calc(100vh - 260px)" }, h("table", {}, h("thead", {}, head), h("tbody", {}, ...bkState.list.map(rowOf))))));
}


// ---------------------------------------------------------------- screens made of the CM Database Tool 2.x sections
function viewDupsScreen(m: HTMLElement) {
  m.append(h("h1", {}, T("Διπλά & παρόμοια", "Duplicates & similar")));
  if (!needDb(m)) return;
  m.append(h("div", { class: "ed-tabs" }, ...[["exact", T("Ίδιο όνομα και γέννηση", "Same name and birth")], ["similar", T("Παρόμοια ονόματα", "Similar names")]].map(([id, l]) => h("button", { class: dupState.sub === id ? "on" : "", onclick: () => { dupState.sub = id; render(); if (id === "exact" && !dupSrc.groups) loadDups(); } }, l))));
  if (dupState.sub === "similar") toolSections(m, ["similar"]); else viewDups(m);
}
function viewCompare(m: HTMLElement) {
  m.append(h("h1", {}, T("Σύγκριση βάσεων", "Compare databases")));
  if (!needDb(m)) return;
  toolSections(m, ["compare"]);
}
function viewTemplates(m: HTMLElement) {
  m.append(h("h1", {}, T("Πρότυπα XLSX", "XLSX templates")));
  if (!needDb(m)) return;
  toolSections(m, ["templates"]);
}
/** keep only the newest backups (from CM Database Tool 2.x) */
function pruneCard(): HTMLElement {
  const t = state.tools, list = bkState.list;
  const total = list.reduce((a: number, b: any) => a + b.bytes, 0) / 1048576;
  return h("div", { class: "card" }, h("div", { class: "row wrap" },
    h("span", { class: "small" }, T(`${list.length} αντίγραφα, ${total.toFixed(0)} MB. Κράτα μόνο τα τελευταία`, `${list.length} backups, ${total.toFixed(0)} MB. Keep only the newest`)),
    h("input", { type: "number", min: "1", max: "999", value: String(t.keepN), class: "num", onchange: (e: any) => { t.keepN = Math.max(1, Number(e.target.value) || 1); } }),
    twoStep(T("Διαγραφή παλαιότερων", "Delete older ones"), T("Σίγουρα; Πάτα ξανά", "Sure? Click again"), async () => {
      try { const r = await core("pruneBackups", T("Καθαρισμός…", "Cleaning up…"), state.dir, t.keepN); toast(T(`Διαγράφηκαν ${r.deleted} αντίγραφα (${(r.freedBytes / 1048576).toFixed(0)} MB).`, `${r.deleted} backups deleted (${(r.freedBytes / 1048576).toFixed(0)} MB).`)); await refreshUndo(); }
      catch (e: any) { toast(e.message); }
      await backupsLoad();
    }, "btn small danger")),
    h("div", { class: "small" }, T("Η «Αναίρεση τελευταίας αλλαγής» χρειάζεται το αντίγραφο της αλλαγής· όσες αλλαγές χάσουν το αντίγραφό τους δεν αναιρούνται πια.", "“Undo last change” needs the change's backup; changes whose backup is deleted can no longer be undone.")));
}

// ================================================================ screens that came from CM Database Tool 2.x
// ---------------------------------------------------------------- export tab
const EXPORT_KINDS = (): [string, string, string][] => [
  ["players", T("Παίκτες", "Players"), T("Όλα τα χαρακτηριστικά, θέσεις, φήμες, συμβόλαιο, αξία, μισθός.", "All attributes, positions, reputations, contract, value, wage.")],
  ["nonplayers", T("Staff (μη παίκτες)", "Staff (non-players)"), T("Προπονητές, manager, πρόεδροι, σκάουτ, φυσιοθεραπευτές με τα χαρακτηριστικά τους.", "Coaches, managers, chairmen, scouts, physios with their ratings.")],
  ["staff", T("Όλο το staff (βασικά στοιχεία)", "All people (basic data)"), T("Όλα τα άτομα, παίκτες και μη, μόνο με τα κοινά στοιχεία.", "Every person, players and non-players, with the common data only.")],
  ["clubs", T("Σύλλογοι", "Clubs"), T("Φήμη, ταμείο, κατηγορίες, προπόνηση, προσέλευση.", "Reputation, cash, divisions, training, attendance.")],
  ["nations", T("Έθνη", "Nations"), T("Λίστα εθνών με ID (για αναφορά).", "List of nations with their IDs (for reference).")],
  ["competitions", T("Διοργανώσεις", "Competitions"), T("Λίστα διοργανώσεων με ID (για αναφορά).", "List of competitions with their IDs (for reference).")],
];
const FMTS = (): [string, string][] => [["xlsx", T("Excel (.xlsx) — ομαδοποιημένες, χρωματιστές στήλες", "Excel (.xlsx) — grouped, coloured columns")], ["csv;", T("CSV με ελληνικό διαχωριστικό ;", "CSV with ; separator")], ["csv,", T("CSV με κόμμα ,", "CSV with comma ,")]];
function tiles(items: [string, string, string][], cur: string, set: (v: string) => void): HTMLElement {
  return h("div", { class: "grid tiles" }, ...items.map(([id, t, d]) => h("div", { class: "tile" + (cur === id ? " sel" : ""), onclick: () => set(id) }, h("div", { class: "t" }, t), h("div", { class: "d" }, d))));
}
function viewExport(m: HTMLElement) {
  m.append(h("h1", {}, T("Εξαγωγή", "Export")), h("p", { class: "sub" }, T("Βγάζει έναν πίνακα της βάσης σε αρχείο που ανοίγει στο Excel. Μην αλλάζεις τη στήλη staff_id / club_id και τα ονόματα των στηλών, γιατί με αυτά γίνεται η αντιστοίχιση στην εισαγωγή.", "Writes a table of the database to a file that opens in Excel. Do not change the staff_id / club_id columns or the column names: the import uses them to match rows.")));
  if (!needDb(m)) return;
  m.append(h("div", { class: "card" }, h("h3", {}, T("Τι θέλεις να εξαγάγεις", "What to export")), tiles(EXPORT_KINDS(), state.exportKind, v => { state.exportKind = v; render(); })));
  m.append(h("div", { class: "card" }, h("h3", {}, T("Μορφή αρχείου", "File format")), h("div", { class: "grid tiles" }, ...FMTS().map(([id, t]) => h("div", { class: "tile" + (state.exportFmt === id ? " sel" : ""), onclick: () => { state.exportFmt = id; render(); } }, h("div", { class: "t" }, t)))),
    state.exportFmt === "xlsx" && h("p", { class: "d" }, T("Στο Excel οι στήλες είναι χωρισμένες σε ομάδες με διαφορετικό χρώμα κεφαλίδας (στοιχεία, έθνος, σύλλογος/συμβόλαιο, ικανότητα/φήμη, κρυφά χαρακτηριστικά, θέσεις, τεχνικά, ψυχικά, σωματικά, τερματοφύλακα). Με τα κουμπιά [−] / [+] πάνω από τις στήλες κλείνεις ή ανοίγεις κάθε ομάδα. Η πρώτη γραμμή και η στήλη staff_id μένουν σταθερές όταν κυλάς.", "In Excel the columns are split into groups with different header colours (identity, nationality, club/contract, ability/reputation, hidden attributes, positions, technical, mental, physical, goalkeeping). Use the [−] / [+] buttons above the columns to collapse or expand each group. The first row and the staff_id column stay in place while you scroll."))));
  if (["players", "nonplayers", "staff", "clubs"].includes(state.exportKind)) {
    ensureLookups();
    const lk = state.lookups;
    m.append(h("div", { class: "card" }, h("h3", {}, T("Φίλτρο (προαιρετικό)", "Filter (optional)")),
      h("p", { class: "d" }, T("Άφησέ τα κενά για να εξαχθούν όλα. Γράψε για να φιλτράρεται η λίστα και διάλεξε ακριβές όνομα (βελάκια + Enter ή κλικ).", "Leave them empty to export everything. Type to narrow the list and pick an exact name (arrows + Enter, or click).")),
      h("div", { class: "row wrap" },
        h("label", { class: "d" }, T("Έθνος: ", "Nation: "), combo(state.exportNation, lk ? lk.nations : [], T("π.χ. Greece", "e.g. Greece"), v => { state.exportNation = v; })),
        state.exportKind !== "clubs" && h("label", { class: "d" }, T("Σύλλογος: ", "Club: "), combo(state.exportClub, lk ? lk.clubs : [], T("π.χ. Panathinaikos", "e.g. Panathinaikos"), v => { state.exportClub = v; })),
        h("button", { class: "btn small", onclick: () => { state.exportNation = ""; state.exportClub = ""; render(); } }, T("Καθαρισμός", "Clear"))),
      state.exportKind === "nonplayers" && h("label", { class: "opt" }, h("input", { type: "checkbox", checked: state.pureStaff, onchange: (e: any) => { state.pureStaff = e.target.checked; } }),
        h("div", {}, T("Μόνο καθαρό staff (χωρίς player-managers / άτομα που είναι και παίκτες, job 12–15)", "Pure staff only (leave out player-managers / people who are also players, jobs 12–15)"), h("div", { class: "d" }, T("Ιδανικό όταν η βάση προορισμού έχει ήδη τους παίκτες.", "Ideal when the target database already contains the players.")))),
      ));
  }
  m.append(h("button", { class: "btn primary", onclick: async () => {
    const ext = state.exportFmt === "xlsx" ? "xlsx" : "csv";
    const f = await cm.pickSave(T("Αποθήκευση εξαγωγής", "Save export"), inLastDir(`${state.exportKind}.${ext}`), [{ name: ext.toUpperCase(), extensions: [ext] }]);
    if (!f) return;
    state.lastDir = dirOf(f);
    const filter = { nation: state.exportKind !== "nations" ? state.exportNation.trim() : "", club: state.exportKind !== "clubs" ? state.exportClub.trim() : "", pureStaff: state.pureStaff };
    try {
      const n = await core("exportTable", T("Εξαγωγή δεδομένων…", "Exporting data…"), state.dir, state.exportKind, f, state.exportFmt === "csv," ? "," : ";", filter);
      toast(T(`Εξήχθησαν ${num(n)} γραμμές.`, `${num(n)} rows exported.`), { label: T("Εμφάνιση αρχείου", "Show file"), fn: () => cm.show(f) });
    } catch (e: any) { toast(T("Σφάλμα: ", "Error: ") + e.message); }
  } }, T("Εξαγωγή…", "Export…")));
}

async function ensureLookups() {
  if (state.lookups || !state.dir) return;
  state.lookups = { nations: [], clubs: [] } as any;
  try { const r = await cm.call("lookups", state.dir); if (r.ok) { state.lookups = r.result; if (state.tab === "export") render(); } } catch { /* ignore */ }
}

// ---------------------------------------------------------------- import tab
const IMPORT_KINDS = (): [string, string, string][] => [
  ["players", T("Παίκτες", "Players"), T("Αλλαγές σε υπάρχοντες παίκτες και δημιουργία νέων.", "Edit existing players and create new ones.")],
  ["nonplayers", T("Staff (μη παίκτες)", "Staff (non-players)"), T("Αλλαγές και δημιουργία προπονητών, manager, προέδρων κ.λπ.", "Edit and create coaches, managers, chairmen, etc.")],
  ["staff", T("Όλο το staff (βασικά)", "All people (basic)"), T("Μόνο κοινά στοιχεία για όλα τα άτομα, χωρίς δημιουργία.", "Common data of every person only, no creation.")],
  ["clubs", T("Σύλλογοι", "Clubs"), T("Αλλαγές σε υπάρχοντες συλλόγους.", "Edit existing clubs.")],
];
function folderBtn(path: string) { return h("button", { class: "btn small", onclick: async () => { const err = await cm.open(path); if (err) toast(T("Δεν άνοιξε ο φάκελος: ", "Could not open the folder: ") + err); } }, T("Άνοιγμα φακέλου", "Open folder")); }
function renderReport(r: any): HTMLElement {
  const box = h("div", {});
  box.append(h("div", { class: "grid stats" }, stat(r.rowsRead, T("γραμμές στο αρχείο", "rows in the file")), stat(r.rowsToChange, T("γραμμές με αλλαγές", "rows with changes")), stat(r.rowsToCreate, T("νέα άτομα", "new people")), stat(r.fieldsToChange, T("πεδία προς αλλαγή", "fields to change")), stat(r.errors.length, T("λάθη", "errors"), r.errors.length ? "bad" : "ok")));
  if (r.ignoredColumns?.length) box.append(h("div", { class: "msg warn" }, T("Οι παρακάτω στήλες δεν αναγνωρίστηκαν και αγνοήθηκαν: ", "These columns were not recognised and were ignored: ") + r.ignoredColumns.join(", ")));
  for (const n of r.notes) box.append(h("div", { class: "msg warn" }, n));
  if (r.fixes && r.fixes.length) box.append(h("div", { class: "msg ok" }, T("Αυτόματες διορθώσεις (πόσες γραμμές/τιμές):", "Automatic repairs (rows/values):"), h("ul", { class: "errs" }, ...r.fixes.map((f: any) => h("li", {}, `${f.what}: ${num(f.count)}`)))));
  if (r.dupSkipped) box.append(h("div", { class: "msg ok" }, T(`Αφέθηκαν έξω ${num(r.dupSkipped)} διπλές γραμμές (δες «Διπλές εγγραφές» πιο πάνω).`, `${num(r.dupSkipped)} duplicate rows were left out (see “Duplicate rows” above).`)));
  if (r.rowsSkipped) box.append(h("div", { class: "msg warn" }, T(`Παραλείφθηκαν ${num(r.rowsSkipped)} γραμμές που δεν διορθώνονται (δεν θα εισαχθούν):`, `${num(r.rowsSkipped)} rows that cannot be repaired were left out (they will not be imported):`), h("ul", { class: "errs" }, ...r.skipped.slice(0, 100).map((e: string) => h("li", {}, e)))));
  if (r.errors.length) box.append(h("div", { class: "msg bad" }, T("Δεν θα γραφτεί ΤΙΠΟΤΑ μέχρι να διορθωθούν τα λάθη (είτε αποθηκεύεται όλο είτε τίποτα):", "NOTHING will be written until the errors are fixed (everything or nothing is saved):"), " ", copyBtn(() => r.errors.slice(0, 200).join("\n")), errorGroups(r.errors)));
  if (r.applied) box.append(h("div", { class: "msg ok" }, T("✔ Οι αλλαγές γράφτηκαν. ", "✔ The changes were written. ") + (r.verified || ""),
    r.backup ? h("div", { class: "small" }, T("Αντίγραφο ασφαλείας των αρχικών αρχείων: ", "Backup of the original files: ") + r.backup, " ", folderBtn(r.backup)) : "",
    r.backup && r.applied ? undoBtn(r.backup) : "",
    r.newIds?.length ? h("div", { class: "small" }, `${T("Νέα staff_id", "New staff_id")}: ${r.newIds.slice(0, 20).join(", ")}${r.newIds.length > 20 ? " …" : ""}`) : ""));
  if (r.creates.length) box.append(h("h3", { class: "small" }, T("Νέα άτομα", "New people")), h("div", { class: "tbl" }, h("table", {}, h("thead", {}, h("tr", {}, ...[T("Γραμμή", "Row"), T("Όνομα", "Name"), T("Έθνος", "Nation"), T("Σύλλογος", "Club"), T("Ρόλος", "Role")].map(x => h("th", {}, x)))),
    h("tbody", {}, ...r.creates.map((c: any) => h("tr", {}, h("td", {}, String(c.row)), h("td", {}, c.title), h("td", {}, c.nation), h("td", {}, c.club), h("td", {}, c.job)))))));
  if (r.changes.length) box.append(h("h3", { class: "small" }, T("Αλλαγές", "Changes")), h("div", { class: "tbl" }, h("table", {}, h("thead", {}, h("tr", {}, ...[T("Γραμμή", "Row"), "ID", T("Όνομα", "Name"), T("Πεδία", "Fields")].map(x => h("th", {}, x)))),
    h("tbody", {}, ...r.changes.map((c: any) => h("tr", {}, h("td", {}, String(c.row)), h("td", {}, String(c.id)), h("td", {}, c.title),
      h("td", {}, ...c.fields.map((f: any) => h("span", { class: "fchip" }, f.name + ": ", h("span", { class: "old" }, String(f.old)), h("span", { class: "arrow" }, "→"), h("span", { class: "new" }, String(f.new)))))))))));
  return box;
}
function viewImport(m: HTMLElement) {
  m.append(h("h1", {}, T("Εισαγωγή", "Import")), h("p", { class: "sub" }, T("Διάβασε ένα αρχείο Excel ή CSV. Πρώτα γίνεται προεπισκόπηση χωρίς εγγραφή. Αν έστω μία γραμμή έχει λάθος, δεν γράφεται τίποτα. Πριν από κάθε εγγραφή παίρνεται αντίγραφο ασφαλείας και μετά η βάση ξαναδιαβάζεται για επαλήθευση.", "Read an Excel or CSV file. A preview is shown first and nothing is written. If even one row has an error, nothing is written. A backup is taken before every write and the database is re-read afterwards to verify it.")));
  if (!needDb(m)) return;
  const k = state.importKind, canCreate = (k === "players" || k === "nonplayers") && state.info.canCreatePeople;
  const reset = () => { state.report = null; state.annotated = null; state.skipRows = null; state.aliases = {}; state.dupTicks = {}; };
  m.append(h("div", { class: "card" }, h("h3", {}, T("Τι περιέχει το αρχείο", "What the file contains")), tiles(IMPORT_KINDS(), k, v => { state.importKind = v; reset(); render(); })));
  m.append(h("div", { class: "card" }, h("h3", {}, T("Αρχείο", "File")), h("div", { class: "row" },
    h("div", { class: "path" + (state.importFile ? "" : " empty") }, state.importFile || T("Δεν έχει επιλεγεί αρχείο", "No file selected")),
    h("div", { class: "d" }, T("ή σύρε το αρχείο πάνω στο παράθυρο", "or drag the file onto the window")),
    h("button", { class: "btn", onclick: async () => { const f = await cm.pickOpen(T("Αρχείο εισαγωγής", "Import file"), [{ name: "Excel / CSV", extensions: ["xlsx", "csv"] }]); if (f) { setImportFile(f); } } }, T("Επιλογή αρχείου…", "Choose file…")))));
  // ---- simple "what should happen" choice instead of a pile of checkboxes
  const peopleKind = k === "players" || k === "nonplayers";
  if (peopleKind && !state.mode) state.mode = state.info.players + state.info.nonPlayers <= 5 ? "add" : "update";
  const mode: string = canCreate ? state.mode : "update";
  const modes: [string, string, string][] = [
    ["add", T("Προσθήκη νέων", "Add as new"), T("Όλες οι γραμμές του αρχείου γίνονται ΝΕΑ άτομα με νέα ID. Το staff_id του αρχείου αγνοείται. Ιδανικό για κενή βάση.", "Every row of the file becomes a NEW person with a new ID. The staff_id of the file is ignored. Ideal for a blank database.")],
    ["update", T("Ενημέρωση υπαρχόντων", "Update existing"), T("Οι γραμμές αλλάζουν τα άτομα με το ίδιο staff_id. Δεν δημιουργείται κανείς νέος.", "Rows change the people with the same staff_id. Nobody new is created.")],
    ["both", T("Ενημέρωση + προσθήκη", "Update + add"), T("Αν το staff_id υπάρχει στη βάση, ενημερώνεται. Αν λείπει ή δεν υπάρχει, δημιουργείται νέο άτομο.", "If the staff_id exists in the database the person is updated. If it is missing or unknown, a new person is created.")],
  ];
  const modeCard = peopleKind
    ? h("div", { class: "card" }, h("h3", {}, T("Τι να γίνει με τις γραμμές", "What should happen to the rows")),
        canCreate ? tiles(modes, mode, v => { state.mode = v; reset(); render(); }) : h("div", { class: "msg warn" }, T("Η δημιουργία νέων ατόμων δεν είναι διαθέσιμη σε αυτή τη βάση· οι γραμμές θα ενημερώσουν υπάρχοντα άτομα.", "Creating new people is not available in this database; rows will update existing people.")),
        canCreate && state.info.players + state.info.nonPlayers <= 5 && mode === "add" && h("p", { class: "d" }, T("Η βάση είναι σχεδόν κενή, γι' αυτό προτείνεται η «Προσθήκη νέων».", "The database is almost empty, so “Add as new” is suggested.")))
    : h("div", { class: "card" }, h("h3", {}, T("Τι θα γίνει", "What will happen")), h("p", { class: "d" }, k === "clubs" ? T("Οι γραμμές ενημερώνουν υπάρχοντες συλλόγους (με club_id ή όνομα).", "Rows update existing clubs (by club_id or name).") : T("Οι γραμμές ενημερώνουν τα κοινά στοιχεία υπαρχόντων ατόμων (με staff_id). Δεν δημιουργούνται νέα άτομα.", "Rows update the common data of existing people (by staff_id). Nobody new is created.")));
  m.append(modeCard);
  const sw = (key: string, title: string, desc: string, enabled = true) =>
    h("label", { class: "opt" + (enabled ? "" : " dis") }, h("input", { type: "checkbox", checked: enabled && state.opt[key], disabled: !enabled, onchange: (e: any) => { state.opt[key] = e.target.checked; reset(); render(); } }), h("div", {}, h("div", {}, title), h("div", { class: "d" }, desc)));
  const creating = canCreate && mode !== "update";
  const adv = h("details", { class: "card adv", open: state.advOpen ? "" : undefined, ontoggle: (e: any) => { state.advOpen = e.target.open; } }, h("summary", {}, T("Σύνθετες επιλογές", "Advanced options")), h("div", { class: "opts" },
    creating && sw("autoFix", T("Αυτόματη διόρθωση ελλιπών στοιχείων (προτείνεται)", "Repair missing data automatically (recommended)"), T("Συμπληρώνει ό,τι λείπει στα νέα άτομα (έθνος, ημερομηνία γέννησης, όνομα), φέρνει τιμές εκτός ορίων στα όρια και αφαιρεί χαρακτήρες που το παιχνίδι δεν δείχνει. Όλα καταγράφονται στο αποτέλεσμα.", "Fills in what is missing for new people (nation, date of birth, name), brings out-of-range values into range and removes characters the game cannot display. Everything is listed in the result.")),
    creating && state.opt.autoFix && h("div", { class: "row", style: "gap:12px;flex-wrap:wrap" },
      h("label", { class: "d" }, T("Έθνος όταν δεν υπάρχει ούτε σύλλογος: ", "Nation when there is no club either: "), h("input", { type: "text", value: state.opt.fallbackNation, placeholder: "England", oninput: (e: any) => { state.opt.fallbackNation = e.target.value; reset(); } })),
      h("label", { class: "d" }, T("Ημερομηνία γέννησης όταν λείπει εντελώς: ", "Date of birth when it is completely missing: "), h("input", { type: "text", value: state.opt.defaultDob, placeholder: "01/01/1980", oninput: (e: any) => { state.opt.defaultDob = e.target.value; reset(); } }))),
    peopleKind && mode !== "add" && sw("matchByName", T("Αντιστοίχιση με όνομα + ημερομηνία γέννησης", "Match by name + date of birth"), T("Για αρχεία χωρίς στήλη staff_id (π.χ. από το TransferTool).", "For files without a staff_id column (e.g. from TransferTool).")),
    k === "players" && sw("deriveFromValue", T("Υπολογισμός φήμης και μισθού από την αξία", "Derive reputation and wage from the value"), T("Αν δοθεί value αλλά όχι world_rep / wage, συμπληρώνονται αυτόματα.", "If a value is given but no world_rep / wage, they are filled in automatically.")),
    k !== "clubs" && sw("skipInvalid", T("Παράλειψη γραμμών με λάθη", "Skip rows with errors"), T("Οι γραμμές που έχουν λάθος αφήνονται έξω και αναφέρονται, αντί να μπλοκάρουν όλη την εισαγωγή.", "Rows that have an error are left out and listed, instead of blocking the whole import."))));
  m.append(adv);
  const curKey = () => JSON.stringify([state.dir, k, state.importFile, state.opt, mode, state.skipRows, state.aliases]);
  const effOpt = () => ({ ...state.opt, skipRows: state.skipRows ?? undefined, aliases: state.aliases, allowCreate: canCreate && mode !== "update", ignoreStaffId: canCreate && mode === "add", matchByName: peopleKind && mode !== "add" && state.opt.matchByName, autoFix: canCreate && mode !== "update" && state.opt.autoFix, deriveFromValue: k === "players" && state.opt.deriveFromValue });
  const run = async (apply: boolean) => {
    if (!state.importFile) { toast(T("Διάλεξε πρώτα αρχείο.", "Choose a file first.")); return; }
    try {
      const r = await core("importFile", apply ? T("Εγγραφή και επαλήθευση…", "Writing and verifying…") : T("Έλεγχος αρχείου…", "Checking the file…"), state.dir, k, state.importFile, effOpt(), apply);
      state.report = r; state.previewKey = curKey(); state.annotated = null; if (!state.skipRows) state.dupTicks = {};
      if (apply && r.applied) { await refreshInfoQuiet(); resetAfterPeopleChange(); state.lookups = await core("edLookups", null, state.dir); clubState.res = null; logged("import", `Import ${k}: ${state.importFile.split(/[\\/]/).pop()} (${r.rowsToChange ?? ""} rows)`, r.backup); }
    } catch (e: any) { state.report = { fatal: e.message }; }
    render();
  };
  const annotate = async () => {
    const base = state.importFile.replace(/\.[^.\\/]+$/, "").split(/[\\/]/).pop();
    const f = await cm.pickSave(T("Αποθήκευση αρχείου με σημειωμένα προβλήματα", "Save the file with the problems marked"), `${base}_problems.xlsx`, [{ name: "XLSX", extensions: ["xlsx"] }]);
    if (!f) return;
    try {
      state.annotated = await core("exportAnnotated", T("Δημιουργία αρχείου με σημειωμένα προβλήματα…", "Creating the file with problems marked…"), state.dir, k, state.importFile, effOpt(), f, state.onlyProblems);
      state.annotated.file = f;
    } catch (e: any) { state.annotated = { error: e.message }; }
    render();
  };
  const r = state.report, fresh = r && !r.fatal && state.previewKey === curKey();
  m.append(h("div", { class: "row" }, h("button", { class: "btn primary", onclick: () => run(false) }, T("Προεπισκόπηση (δεν γράφει)", "Preview (writes nothing)")),
    h("button", { class: "btn danger", disabled: !(fresh && r.ok && !r.applied && (r.rowsToChange || r.rowsToCreate)), onclick: () => run(true) }, T("Εφαρμογή αλλαγών", "Apply changes"))));
  if (r && !r.fatal && (r.errors.length || r.rowsSkipped || (r.fixes && r.fixes.length))) {
    m.append(h("div", { class: "card" }, h("h3", {}, T("Αρχείο με σημειωμένα προβλήματα (XLSX)", "File with the problems marked (XLSX)")),
      h("p", { class: "d" }, T("Δημιουργεί αντίγραφο του αρχείου σου όπου οι γραμμές με πρόβλημα είναι χρωματισμένες: κόκκινο = λάθος (τα κελιά που φταίνε πιο έντονα), πορτοκαλί = παραλείφθηκε, κίτρινο = διορθώθηκε αυτόματα. Οι στήλες _row, _status και _problems εξηγούν τι να αλλάξεις· τις διορθώνεις και ξανακάνεις εισαγωγή.", "Creates a copy of your file in which the rows with problems are coloured: red = error (the guilty cells in a stronger red), orange = left out, yellow = repaired automatically. The _row, _status and _problems columns say what to change; fix them and import again.")),
      h("label", { class: "opt" }, h("input", { type: "checkbox", checked: state.onlyProblems, onchange: (e: any) => { state.onlyProblems = e.target.checked; } }), h("div", {}, h("div", {}, T("Μόνο οι γραμμές με πρόβλημα", "Only the rows with problems")), h("div", { class: "d" }, T("Αλλιώς γράφονται και οι σωστές γραμμές (πολύ μεγαλύτερο αρχείο).", "Otherwise the correct rows are written too (a much bigger file).")))),
      h("div", { class: "row" }, h("button", { class: "btn", onclick: annotate }, T("Δημιουργία αρχείου XLSX…", "Create XLSX file…")),
        state.annotated && !state.annotated.error && h("button", { class: "btn", onclick: () => cm.show(state.annotated.file) }, T("Εμφάνιση αρχείου", "Show file"))),
      state.annotated && (state.annotated.error ? errBox(state.annotated.error) : h("div", { class: "msg ok" }, T(`✔ Γράφτηκαν ${num(state.annotated.rows)} γραμμές: ${num(state.annotated.errors)} με λάθος, ${num(state.annotated.skipped)} παραλείφθηκαν, ${num(state.annotated.fixed)} διορθώθηκαν.`, `✔ ${num(state.annotated.rows)} rows written: ${num(state.annotated.errors)} with errors, ${num(state.annotated.skipped)} left out, ${num(state.annotated.fixed)} repaired.`)))));
  }
  const rerun = () => { state.report = state.report; run(false); };
  if (r && !r.fatal && r.duplicates && r.duplicates.length) m.append(dupCard(r, rerun));
  if (r && !r.fatal && r.unknown && r.unknown.length) m.append(unknownCard(r, rerun));
  if (r) { const out = h("div", {}); out.append(r.fatal ? errBox(r.fatal) : renderReport(r)); m.append(h("div", { class: "card" }, h("h3", {}, T("Αποτέλεσμα", "Result")), out)); }
}
async function refreshInfoQuiet() { try { state.info = (await cm.call("dbInfo", state.dir)).result; } catch { /* ignore */ } }

// ---------------------------------------------------------------- blank database tab
function viewBlank(m: HTMLElement) {
  const b = state.blank;
  m.append(h("h1", {}, T("Κενή βάση", "Blank database")), h("p", { class: "sub" }, T("Δημιουργεί έναν νέο φάκελο βάσης από ένα πρότυπο: κρατά συλλόγους, έθνη, διοργανώσεις και πίνακες ονομάτων, αλλά αφαιρεί όλους τους παίκτες και το staff. Μετά μπορείς να τη γεμίσεις από Excel/CSV με την καρτέλα «Εισαγωγή» (με «Δημιουργία νέων ατόμων»). Το πρότυπο δεν αλλάζει.", "Creates a new database folder from a template: it keeps clubs, nations, competitions and name tables but removes all players and staff. Afterwards you can fill it from Excel/CSV in the “Import” tab (with “Create new people”). The template is not changed.")));
  const pick = (label: string, val: string, set: (v: string) => void, title: string) => h("div", { class: "card" }, h("h3", {}, label), h("div", { class: "row" },
    h("div", { class: "path" + (val ? "" : " empty") }, val || T("Δεν έχει επιλεγεί φάκελος", "No folder selected")),
    h("button", { class: "btn", onclick: async () => { const d = await cm.pickFolder(title, val || undefined); if (d) { set(d); render(); } } }, T("Επιλογή φακέλου…", "Choose folder…"))));
  m.append(pick(T("Πρότυπο (υπάρχουσα βάση, π.χ. Data Update 2021, μορφή V2)", "Template (an existing database, e.g. Data Update 2021, V2 format)"), b.src, v => b.src = v, T("Φάκελος προτύπου", "Template folder")), pick(T("Νέος (άδειος) φάκελος προορισμού", "New (empty) destination folder"), b.dst, v => b.dst = v, T("Φάκελος προορισμού", "Destination folder")));
  const cb = (key: "eraseStaff" | "eraseHistory", t: string, d: string) => h("label", { class: "opt" }, h("input", { type: "checkbox", checked: b[key], onchange: (e: any) => { b[key] = e.target.checked; } }), h("div", {}, h("div", {}, t), h("div", { class: "d" }, d)));
  m.append(h("div", { class: "card" }, h("h3", {}, T("Τι αφαιρείται", "What is removed")), h("div", { class: "opts" },
    cb("eraseStaff", T("Όλοι οι παίκτες και το staff", "All players and staff"), T("Καθαρίζονται και τα ρόστερ των συλλόγων, οι μετρητές ονομάτων και εθνών, και τα ιστορικά καριέρας των ατόμων (είναι απαραίτητο, αφού τα άτομα φεύγουν). Μένει ένα «placeholder» πρόσωπο, γιατί ο Editor κρασάρει με πίνακες χωρίς εγγραφές.", "Club rosters, name and nation counters and the people's career history are cleared as well (this is required because the people are removed). One placeholder person is kept, because the Editor crashes on tables with no records.")),
    b.eraseStaff && h("label", { class: "opt" }, h("input", { type: "checkbox", checked: b.keepPlayers, onchange: (e: any) => { b.keepPlayers = e.target.checked; render(); } }),
      h("div", {}, h("div", {}, T("Κράτα τους παίκτες (αφαίρεσε μόνο το staff)", "Keep the players (remove only the staff)")), h("div", { class: "d" }, T("Οι παίκτες μένουν, μαζί με τα στοιχεία προπονητή όσων είναι και player-manager. Οι αριθμοί (staff_id) των ατόμων αλλάζουν. Το ιστορικό καριέρας καθαρίζεται.", "Players stay, together with the staff data of those who are also player-managers. The staff_id numbers change. Career history is cleared.")))),
    cb("eraseHistory", T("Ιστορικά διοργανώσεων (σύλλογοι / έθνη)", "Competition history (clubs / nations)"), T("Αδειάζει το ιστορικό νικητών των διοργανώσεων. Προαιρετικό· από προεπιλογή ΔΕΝ διαγράφεται.", "Empties the winners history of the competitions. Optional; it is NOT deleted by default.")))));
  m.append(h("button", { class: "btn primary", onclick: async () => {
    if (!b.src || !b.dst) { toast(T("Διάλεξε πρότυπο και φάκελο προορισμού.", "Choose a template and a destination folder.")); return; }
    try { b.result = await core("createBlank", T("Δημιουργία κενής βάσης…", "Creating the blank database…"), b.src, b.dst, { eraseStaff: b.eraseStaff, keepPlayers: b.eraseStaff && b.keepPlayers, eraseHistory: b.eraseHistory }); } catch (e: any) { b.result = { error: e.message }; }
    render();
  } }, T("Δημιουργία κενής βάσης", "Create blank database")));
  if (b.result) m.append(h("div", { class: "card" }, b.result.error ? errBox(b.result.error) : h("div", {}, h("div", { class: "msg ok" }, T("✔ Η κενή βάση δημιουργήθηκε στο ", "✔ The blank database was created in ") + b.dst, h("ul", {}, ...b.result.summary.map((s: string) => h("li", {}, s)))),
    h("div", { class: "row" }, h("button", { class: "btn", onclick: () => openDb(b.dst) }, T("Άνοιγμα αυτής της βάσης", "Open this database")), h("button", { class: "btn", onclick: () => cm.open(b.dst) }, T("Εμφάνιση φακέλου", "Show folder"))))));
}

// ---------------------------------------------------------------- adapt an older database (CM 98/99, 99/00, 00/01 ...) to the CM0102 exe
function viewAdapt(m: HTMLElement) {
  const a = state.adapt;
  m.append(h("h1", {}, T("Προσαρμογή στο CM0102", "Adapt to CM0102")),
    h("p", { class: "sub" }, T("Ο exe του CM0102 ψάχνει μια λίστα ονομάτων (διοργανώσεις, βραβεία, χρώματα, σύλλογοι). Μια βάση από άλλο παιχνίδι (π.χ. CM 00/01) δεν τα έχει όλα και το παιχνίδι σταματά με σφάλμα. Εδώ βρίσκονται τα ονόματα που λείπουν και φτιάχνονται έτοιμα αρχεία για αντικατάσταση στον φάκελο Data: η βάση σου δεν αλλάζει ποτέ.",
      "The CM0102 exe looks for a list of names (competitions, awards, colours, clubs). A database from another game (e.g. CM 00/01) does not have them all, and the game stops with an error. This finds the missing names and makes ready files to put in the Data folder. Your database is never changed.")));
  if (!a.src && state.dir) a.src = state.dir;
  const pathRow = (val: string, empty: string) => h("div", { class: "path" + (val ? "" : " empty") }, val || empty);
  m.append(h("div", { class: "card" }, h("h3", {}, T("1. Η βάση που θα προσαρμοστεί (φάκελος Data)", "1. The Database To Adapt (Data Folder)")),
    h("p", { class: "d" }, T("Δεν χρειάζεται να είναι ανοιχτή στο πρόγραμμα: αρκεί ο φάκελος (δουλεύει και με βάσεις που το πρόγραμμα δεν μπορεί να ανοίξει, π.χ. το αρχικό CM 98/99).", "It does not have to be open in the program: the folder is enough (it also works with databases the program cannot open, e.g. the original CM 98/99).")),
    h("div", { class: "row wrap" }, pathRow(a.src, T("Δεν έχει επιλεγεί φάκελος", "No folder selected")),
      h("button", { class: "btn", onclick: async () => { const f = await cm.pickFolder(T("Φάκελος Data της βάσης", "Data folder of the database"), a.src || undefined); if (f) { a.src = f; a.plan = null; a.res = null; render(); } } }, T("Επιλογή φακέλου…", "Choose Folder…")))));
  m.append(h("div", { class: "card" }, h("h3", {}, T("2. Φάκελος Data του CM0102 (προαιρετικό)", "2. The Data Folder Of CM0102 (Optional)")),
    h("p", { class: "d" }, T("Από εκεί αντιγράφονται τα αρχεία κειμένου που χρειάζεται ο exe (events_*.cfg, *.lng, language.ldb, pundit.cfg, savechip.rgn) και διαβάζονται τα έθνη των συλλόγων. Τα δικά της βάσης (euro.cfg, player_setup.cfg, weather.cfg) μένουν.", "The text files the exe needs (events_*.cfg, *.lng, language.ldb, pundit.cfg, savechip.rgn) are copied from there, and the nations of the clubs are read from it. The database's own files (euro.cfg, player_setup.cfg, weather.cfg) stay.")),
    h("div", { class: "row wrap" }, pathRow(a.game, T("Δεν έχει επιλεγεί φάκελος", "No folder selected")),
      h("button", { class: "btn", onclick: async () => { const f = await cm.pickFolder(T("Φάκελος Data του CM0102", "Data folder of CM0102"), a.game || undefined); if (f) { a.game = f; localStorage.setItem("cm.adaptGame", f); a.plan = null; a.res = null; render(); } } }, T("Επιλογή φακέλου…", "Choose Folder…")),
      a.game && h("button", { class: "btn", onclick: () => { a.game = ""; localStorage.removeItem("cm.adaptGame"); a.plan = null; render(); } }, T("Καθαρισμός", "Clear"))),
    h("div", { class: "row" }, h("button", { class: "btn primary", disabled: !a.src, onclick: async () => {
      a.err = ""; a.res = null; a.off = {}; a.shown = 150;
      try { a.plan = await core("adaptPlan", T("Ανάλυση ονομάτων…", "Analysing the names…"), a.src, a.game || undefined); } catch (e: any) { a.plan = null; a.err = e.message; }
      render();
    } }, T("Ανάλυση", "Analyse")))));
  if (a.err) m.append(errBox(a.err));
  const p = a.plan;
  if (!p) return;
  const on = (it: any) => a.off[it.id] === undefined ? it.on : a.off[it.id];
  m.append(h("div", { class: "card" }, h("h3", {}, T("Τι βρέθηκε", "What Was Found")),
    h("div", { class: "grid stats" }, stat(p.keys, T("ονόματα που ψάχνει ο exe", "names the exe looks for")), stat(p.missing, T("λείπουν", "missing"), p.missing ? "warn" : "ok"),
      stat(p.counts.add, T("νέες άδειες εγγραφές", "new empty rows")), stat(p.counts.rename, T("μετονομασίες ίδιων πραγμάτων", "renames of the same thing")),
      stat(p.counts.filler, T("σύλλογοι (άδειοι)", "clubs (empty ones)")), stat(p.counts.cannot, T("δεν γίνονται εδώ", "cannot be done here"), p.counts.cannot ? "warn" : "")),
    p.blockers.length > 0 && h("div", { class: "msg bad" }, "⚠ " + p.blockers.join("; ")),
    p.missing === 0 && h("div", { class: "msg ok" }, T("✔ Δεν λείπει κανένα όνομα: η βάση ταιριάζει ήδη με τον exe. Μπορεί να χρειάζονται μόνο τα αρχεία κειμένου.", "✔ No name is missing: the database already fits the exe. Maybe only the text files are needed.")),
    p.missing > 150 && h("div", { class: "msg warn" }, T("Πολλά ονόματα λείπουν: πιθανόν η βάση φτιάχτηκε για δικό της exe (π.χ. Saturn, ρετρό βάσεις). Η προσαρμογή τη φέρνει στα ονόματα του απλού CM0102, όχι στον δικό της exe.", "Many names are missing: the database was probably made for an exe of its own (e.g. Saturn, retro databases). This brings it to the names of the plain CM0102, not to its own exe.")),
    p.unresolved.length > 0 && h("div", { class: "msg warn" }, T("Δεν γίνονται εδώ (μένουν στο «Fix names» του CM Start Year, που αλλάζει τον exe): ", "Not possible here (left to CM Start Year's \"Fix names\", which changes the exe): "), p.unresolved.slice(0, 12).join(", ") + (p.unresolved.length > 12 ? ` … +${p.unresolved.length - 12}` : "")),
    p.items.length > 0 && h("div", { class: "tablewrap" }, h("table", { class: "grid" }, h("thead", {}, h("tr", {}, ...[T("Τι", "Kind"), T("Όνομα που ψάχνει ο exe", "Name The Exe Looks For"), T("Ενέργεια", "Action"), T("Λεπτομέρειες", "Details"), T("Ναι", "Do")].map(x => h("th", {}, x)))),
      h("tbody", {}, ...p.items.slice(0, a.shown).map((it: any) => h("tr", {},
        h("td", {}, it.kind), h("td", {}, it.name),
        h("td", {}, it.action === "add" && it.kind === "nation" ? T("νέο έθνος + 2 εθνικές", "new nation + 2 teams") : it.action === "add" && it.kind === "club" ? T("νέος άδειος σύλλογος", "new empty club") : it.action === "add" ? T("νέα άδεια εγγραφή", "new empty row") : it.action === "rename" ? T("μετονομασία «", "rename \"") + (it.target?.name ?? "") + (lang === "el" ? "»" : "\"") : it.action === "filler" ? T("άδειος σύλλογος «", "empty club \"") + (it.target?.name ?? "") + (lang === "el" ? "»" : "\"") : T("δεν γίνεται", "cannot")),
        h("td", { class: "d" }, it.reason),
        h("td", {}, (it.action === "rename" || it.action === "filler" || (it.action === "add" && (it.kind === "nation" || it.kind === "club"))) ? h("input", { type: "checkbox", checked: on(it), onchange: (e: any) => { a.off[it.id] = e.target.checked; } }) : ""))))),
      p.items.length > a.shown && h("div", { class: "row" }, h("button", { class: "btn", onclick: () => { a.shown += 300; render(); } }, T(`Εμφάνιση περισσότερων (${p.items.length - a.shown})`, `Show More (${p.items.length - a.shown})`)))),
    h("p", { class: "d" }, T("Μια μετονομασία που κλείνεις γίνεται νέα άδεια εγγραφή (σύλλογοι: μένει όπως είναι). Μετονομάζονται μόνο εγγραφές της ίδιας χώρας με τις ίδιες λέξεις· οι σύλλογοι παίρνουν μόνο άδειες θέσεις χωρίς παίκτες.", "A rename that you turn off becomes a new empty row (clubs: left as they are). Only rows of the same nation with the same words are renamed; clubs only take empty places that have no players."))));
  if (p.text.length) m.append(h("div", { class: "card" }, h("h3", {}, T("Αρχεία κειμένου του παιχνιδιού", "Text Files Of The Game")),
    h("p", { class: "d" }, T(`Από τον φάκελο του CM0102: ${p.text.filter((x: any) => x.status === "copy").length} αντικαθίστανται (άλλο μέγεθος), ${p.text.filter((x: any) => x.status === "new").length} λείπουν από τη βάση, ${p.text.filter((x: any) => x.status === "same").length} είναι ήδη ίδια.`,
      `From the CM0102 folder: ${p.text.filter((x: any) => x.status === "copy").length} differ and are replaced, ${p.text.filter((x: any) => x.status === "new").length} are missing in the database, ${p.text.filter((x: any) => x.status === "same").length} are already the same.`)),
    h("label", { class: "opt" }, h("input", { type: "checkbox", checked: a.text, onchange: (e: any) => { a.text = e.target.checked; } }), h("div", {}, T("Αντίγραψε τα αρχεία κειμένου (μεγάλο αρχείο: language.ldb περίπου 200 MB)", "Copy The Text Files (Big: language.ldb Is About 200 MB)")))));
  const lg = (p.leagues ?? []) as { nation: string; clubs: number; playable: boolean; switches: number }[];
  const gl = (p.globals ?? []) as { label: string; name: string }[];
  const glOn = (g: { label: string }) => a.glOff[g.label] === undefined ? true : a.glOff[g.label];
  const lgOn = (l: { nation: string; playable: boolean }) => a.lgOff[l.nation] === undefined ? !l.playable : a.lgOff[l.nation];
  if (lg.length) m.append(h("div", { class: "card" }, h("h3", {}, T("3. Πρωταθλήματα που παίζονται (προαιρετικό: αλλάζει τον exe)", "3. Playable Leagues (Optional: Changes The Exe)")),
    h("p", { class: "d" }, T("Κάθε παιχνίδι είχε άλλα πρωταθλήματα που παίζονταν (π.χ. το CM 98/99 και 99/00 δεν παίζουν Ελλάδα, Φινλανδία, Πολωνία, Κροατία, Ρωσία, Τουρκία, Ουαλία, Ιρλανδία). Ο exe του CM0102 θέλει σύλλογους σε όλα τα πρωταθλήματα και σταματά με σφάλματα (π.χ. gre_second..cpp 80). Εδώ βγαίνει ένα αντίγραφο του exe με αυτά τα πρωταθλήματα κλειστά (διακόπτες του «Big On-Off Switch» του John Locke). Το αρχικό δεν αλλάζει.", "Each game had other leagues that were played (e.g. CM 98/99 and 99/00 do not play Greece, Finland, Poland, Croatia, Russia, Turkey, Wales, Ireland). The CM0102 exe wants clubs in all leagues and stops with errors (e.g. gre_second..cpp 80). This makes a copy of the exe with those leagues switched off (switches of John Locke's \"Big On-Off Switch\"). The original is not changed.")),
    h("div", { class: "row wrap" }, pathRow(a.exe, T("Δεν έχει επιλεγεί exe (cm0102.exe 3.9.68)", "No exe selected (cm0102.exe 3.9.68)")),
      h("button", { class: "btn", onclick: async () => { const f = await cm.pickOpen(T("Το cm0102.exe", "The cm0102.exe"), [{ name: "EXE", extensions: ["exe"] }]); if (f) { a.exe = f; localStorage.setItem("cm.adaptExe", f); render(); } } }, T("Επιλογή exe…", "Choose Exe…")),
      a.exe && h("button", { class: "btn", onclick: () => { a.exe = ""; localStorage.removeItem("cm.adaptExe"); render(); } }, T("Καθαρισμός", "Clear"))),
    a.exe && h("div", { class: "tablewrap" }, h("table", { class: "grid" }, h("thead", {}, h("tr", {}, ...[T("Χώρα", "Nation"), T("Σύλλογοι σε πρωταθλήματα της χώρας", "Clubs In Leagues Of The Nation"), T("Διακόπτες", "Switches"), T("Κλείσε", "Switch Off")].map(x => h("th", {}, x)))),
      h("tbody", {}, ...lg.map(l => h("tr", {}, h("td", {}, l.nation), h("td", {}, String(l.clubs)), h("td", {}, String(l.switches)),
        h("td", {}, h("input", { type: "checkbox", checked: lgOn(l), onchange: (e: any) => { a.lgOff[l.nation] = e.target.checked; } }))))))),
    a.exe && gl.length > 0 && h("div", { class: "tablewrap" }, h("table", { class: "grid" }, h("thead", {}, h("tr", {}, ...[T("Διοργάνωση χωρίς χώρα που λείπει από τη βάση", "Competition Without A Nation That The Database Lacks"), T("Κλείσε", "Switch Off")].map(x => h("th", {}, x)))),
      h("tbody", {}, ...gl.map(g => h("tr", {}, h("td", {}, g.name + " (" + g.label + ")"), h("td", {}, h("input", { type: "checkbox", checked: glOn(g), onchange: (e: any) => { a.glOff[g.label] = e.target.checked; } }))))))),
    a.exe && h("label", { class: "opt" }, h("input", { type: "checkbox", checked: a.hide, onchange: (e: any) => { a.hide = e.target.checked; } }), h("div", {}, T("Κρύψε τα κλειστά πρωταθλήματα και από την οθόνη επιλογής πρωταθλημάτων (νέο παιχνίδι)", "Also Hide The Switched-Off Leagues On The League Selection Screen (New Game)"))),
    a.exe && h("p", { class: "d" }, T("Προεπιλογή: κλειστά όσα δεν έχουν σχεδόν καθόλου συλλόγους στη βάση.", "Default: switched off when the database has hardly any clubs there."))));
  m.append(h("div", { class: "card" }, h("h3", {}, T("4. Δημιουργία αρχείων", "4. Make The Files")),
    h("div", { class: "opts" },
      h("label", { class: "opt" }, h("input", { type: "radio", name: "adfull", checked: !a.full, onchange: () => { a.full = false; } }), h("div", {}, T("Μόνο τα αρχεία που αλλάζουν (για επικόλληση πάνω στον φάκελο Data, «αντικατάσταση»)", "Only The Files That Change (To Paste Over The Data Folder, \"Replace\")"))),
      h("label", { class: "opt" }, h("input", { type: "radio", name: "adfull", checked: a.full, onchange: () => { a.full = true; } }), h("div", {}, T("Ολόκληρος ο φάκελος Data (πλήρες αντίγραφο με τις αλλαγές)", "The Whole Data Folder (A Full Copy With The Changes)")))),
    h("label", { class: "opt" }, h("input", { type: "checkbox", checked: a.move, onchange: (e: any) => { a.move = e.target.checked; } }), h("div", {}, h("div", {}, T("Βάλε τους συλλόγους των κοινών πρωταθλημάτων (π.χ. «A Premier Division» χωρίς χώρα) στα νέα πρωταθλήματα της χώρας τους", "Move The Clubs Of Shared Leagues (E.G. \"A Premier Division\" With No Nation) Into The New Leagues Of Their Nation")), h("div", { class: "d" }, T("Στο CM 98/99 και 99/00 η Ελλάδα, η Φινλανδία, η Πολωνία, η Κροατία, η Ρωσία, η Τουρκία, η Ουαλία κ.ά. παίζουν σε κοινά πρωταθλήματα. Χωρίς αυτό, τα νέα πρωταθλήματα θα έμεναν άδεια.", "In CM 98/99 and 99/00 Greece, Finland, Poland, Croatia, Russia, Turkey, Wales and others play in shared leagues. Without this the new leagues would stay empty.")))),
    h("div", { class: "row wrap" }, pathRow(a.out, T("Δεν έχει επιλεγεί φάκελος αποτελέσματος (νέος, άδειος)", "No result folder selected (new, empty)")),
      h("button", { class: "btn", onclick: async () => { const f = await cm.pickFolder(T("Νέος άδειος φάκελος για το αποτέλεσμα", "New empty folder for the result"), a.out || undefined); if (f) { a.out = f; render(); } } }, T("Επιλογή φακέλου…", "Choose Folder…"))),
    h("div", { class: "row" }, h("button", { class: "btn primary", disabled: !a.out || p.blockers.length > 0, onclick: async () => {
      a.err = ""; a.res = null;
      const choices: Record<string, boolean> = {}; for (const it of p.items) choices[it.id] = on(it);
      try { a.res = await core("adaptApply", T("Δημιουργία αρχείων… (τα μεγάλα αρχεία θέλουν λίγο)", "Making the files… (the big files take a moment)"), a.src, a.out, choices, { gameData: a.game || undefined, full: a.full, text: a.text && p.text.length > 0, moveClubs: a.move, exe: a.exe || undefined, hideLeagues: a.hide, leaguesOff: a.exe ? lg.filter(lgOn).map(l => l.nation) : undefined, compsOff: a.exe ? gl.filter(glOn).map(g => g.label) : undefined }); } catch (e: any) { a.err = e.message; }
      render();
    } }, T("Δημιουργία αρχείων", "Make The Files")))));
  const r = a.res;
  if (r) m.append(h("div", { class: "card" }, h("div", { class: "msg ok" }, T(`✔ Έτοιμα ${r.written.length} αρχεία στο ${r.outDir}: ${r.added.comps} νέες διοργανώσεις, ${r.added.awards} βραβεία, ${r.added.colours} χρώματα, ${r.renamed} μετονομασίες, ${r.fillers} σύλλογοι, ${r.moved} σύλλογοι μετακινήθηκαν σε νέα πρωταθλήματα, ${r.nations} έθνη, ${r.activated || 0} έθνη ενεργοποιήθηκαν (πήραν ήπειρο), ${r.clubs} νέοι σύλλογοι.` + (r.exe ? ` Exe: ${r.exe.off} διοργανώσεις κλειστές${r.exe.note ? " (" + r.exe.note + ")" : ""}.` : ""), `✔ ${r.written.length} files ready in ${r.outDir}: ${r.added.comps} new competitions, ${r.added.awards} awards, ${r.added.colours} colours, ${r.renamed} renames, ${r.fillers} clubs, ${r.moved} clubs moved into new leagues, ${r.nations} nations, ${r.activated || 0} nations switched on (given a continent), ${r.clubs} new clubs.` + (r.exe ? ` Exe: ${r.exe.off} competitions switched off${r.exe.note ? " (" + r.exe.note + ")" : ""}.` : ""))),
    h("p", { class: "d" }, T("Τα αρχεία της βάσης είναι στον φάκελο «Data» μέσα στον φάκελο αποτελέσματος και το νέο exe δίπλα στο Data. Αντίγραψέ τα στο παιχνίδι ή χρησιμοποίησε τον φάκελο Data ως βάση. Η αναφορά είναι στο «adapt report.txt».", "The database files are in a \"Data\" folder inside the result folder and the new exe sits beside Data. Copy them into the game or use the Data folder as the database. The report is in \"adapt report.txt\".")),
    h("div", { class: "row wrap" }, h("button", { class: "btn", onclick: () => cm.open(r.outDir) }, T("Εμφάνιση φακέλου", "Show The Folder")), h("button", { class: "btn", onclick: () => openDb(r.outDir) }, T("Άνοιγμα ως βάση", "Open As Database"))),
    h("pre", { class: "log" }, r.report.slice(0, 400).join("\n") + (r.report.length > 400 ? `\n… +${r.report.length - 400}` : ""))));
}

// ---------------------------------------------------------------- guide tab
const JOBS: [number, string, string, string, string][] = [
  [1, "Chairman", "Πρόεδρος", "1 θέση ανά σύλλογο", "1 place per club"],
  [2, "Managing Director", "Διευθύνων σύμβουλος", "3 θέσεις διευθυντών (2, 3, 4 μαζί)", "3 director places shared by 2, 3 and 4"],
  [3, "General Manager", "Γενικός διευθυντής", "ίδιες 3 θέσεις διευθυντών", "same 3 director places"],
  [4, "Director of Football", "Αθλητικός διευθυντής", "ίδιες 3 θέσεις διευθυντών", "same 3 director places"],
  [5, "Manager", "Προπονητής (manager) της ομάδας", "1 θέση manager", "1 manager place"],
  [6, "Assistant Manager", "Βοηθός προπονητή", "1 θέση βοηθού", "1 assistant place"],
  [7, "Reserve Team Manager", "Προπονητής ομάδας αποθεμάτων", "χρησιμοποιεί τη θέση του manager", "uses the manager place"],
  [8, "Coach", "Προπονητής (coach)", "5 θέσεις coach", "5 coach places"],
  [9, "Scout", "Σκάουτ", "7 θέσεις", "7 places"],
  [10, "Physio", "Φυσιοθεραπευτής", "3 θέσεις", "3 places"],
  [11, "Player", "Παίκτης", "μέχρι 50 στην αποστολή", "up to 50 in the squad"],
  [12, "Player/Manager", "Παίκτης που είναι και manager της ομάδας", "θέση manager + θέση στην αποστολή", "manager place + a squad place"],
  [13, "Player/Assistant Manager", "Παίκτης που είναι και βοηθός προπονητή", "θέση βοηθού + θέση στην αποστολή", "assistant place + a squad place"],
  [14, "Player/Reserve Team Manager", "Παίκτης που προπονεί και την ομάδα αποθεμάτων", "θέση manager + θέση στην αποστολή", "manager place + a squad place"],
  [15, "Player/Coach", "Παίκτης που είναι και coach", "θέση coach + θέση στην αποστολή", "coach place + a squad place"],
];
function viewHelp(m: HTMLElement) {
  const sec = (title: string, ...kids: (HTMLElement | string)[]) => h("div", { class: "card help" }, h("h3", {}, title), ...kids);
  const ul = (...items: (HTMLElement | string)[]) => h("ul", {}, ...items.map(i => h("li", {}, i)));
  const ol = (...items: (HTMLElement | string)[]) => h("ol", {}, ...items.map(i => h("li", {}, i)));
  const c = (s: string) => h("code", {}, s);
  m.append(h("h1", {}, T("Οδηγίες", "Guide")),
    sec(T("Το μενού", "The menu"),
      ul(T("Επεξεργασία: παίκτες, staff, σύλλογοι, έθνη, διοργανώσεις, γήπεδα, πόλεις, βραβεία, διαιτητές και δανεισμοί αλλάζουν κατευθείαν μέσα στο πρόγραμμα. Κάθε αποθήκευση ελέγχεται, κρατά αντίγραφο και επαληθεύεται.", "Edit: players, staff, clubs, nations, competitions, stadiums, cities, awards, officials and loans are changed right in the program. Every save is checked, backed up and verified."),
        T("Excel: εξαγωγή, εισαγωγή και πρότυπα για μαζικές αλλαγές σε Excel/CSV.", "Excel: export, import and templates for bulk changes in Excel/CSV."),
        T("Συντήρηση: «Έλεγχος βάσης» (και «Έλεγχος πριν το παιχνίδι» στη «Βάση δεδομένων»), διπλά και παρόμοια άτομα, σύγκριση με άλλη βάση, αντίγραφα και ιστορικό αλλαγών, κενή βάση.", "Maintenance: “Check database” (and “Check before playing” on the “Database” screen), duplicate and similar people, comparison with another database, backups and change log, blank database."),
        T("«Αναίρεση τελευταίας αλλαγής» (στο πλάι): γυρίζει πίσω την τελευταία αλλαγή, όποια οθόνη κι αν την έκανε (και εισαγωγές από Excel). Πατώντας ξανά πας ένα-ένα βήμα πίσω.", "“Undo last change” (at the side): takes back the last change, whichever screen made it (Excel imports too). Press again to go back one step at a time."))),
    sec(T("Γρήγορη εκκίνηση", "Quick start"),
      ol(T("Στη «Βάση δεδομένων» διάλεξε τον φάκελο Data (αυτόν με το index.dat). Δούλευε πάντα σε ΑΝΤΙΓΡΑΦΟ και δοκίμασε το αποτέλεσμα στο παιχνίδι.", "In “Database” choose the Data folder (the one with index.dat). Always work on a COPY and test the result in the game."),
        T("Στην «Εξαγωγή» βγάλε τον πίνακα που θέλεις σε Excel ή CSV και άλλαξε τιμές. Κενό κελί = καμία αλλαγή, οπότε μπορείς να κρατήσεις μόνο τις στήλες που αλλάζεις μαζί με το staff_id (ή club_id).", "In “Export” write the table you want to Excel or CSV and change values. An empty cell = no change, so you may keep only the columns you change together with staff_id (or club_id)."),
        T("Στην «Εισαγωγή» διάλεξε τι εισάγεις και το αρχείο, κάνε «Προεπισκόπηση» και, αν όλα είναι σωστά, «Εφαρμογή αλλαγών».", "In “Import” choose what you import and the file, press “Preview” and, if everything is right, “Apply changes”."),
        T("Δοκίμασε τη βάση στον Editor ή στο παιχνίδι. Αν κάτι πάει στραβά, επαναφέρεις τα αρχεία από το αντίγραφο ασφαλείας.", "Test the database in the Editor or the game. If something goes wrong, restore the files from the backup."))),
    sec(T("Εργαλεία και λειτουργίες", "Tools and features"),
      ul(T("Διπλές εγγραφές στο αρχείο εισαγωγής: μετά την προεπισκόπηση εμφανίζονται ομάδες γραμμών που μοιάζουν με το ίδιο άτομο. Κρατιέται η πρώτη, αλλά μπορείς να τσεκάρεις όποιες θέλεις (και όλες) και να πατήσεις «Εφαρμογή επιλογών».", "Duplicate rows in the import file: after the preview, groups of rows that look like the same person are shown. The first is kept, but you can tick any rows you like (all of them too) and press “Apply choices”."),
        T("Παρόμοια ονόματα (Διπλά & παρόμοια → Παρόμοια ονόματα): ξεχωριστή αναζήτηση για πιθανούς διπλούς που ΔΕΝ είναι ίδιοι. Βρίσκει συνώνυμα μικρά ονόματα (Alex/Alexander), ίδιο common name και ονόματα με 1-2 γράμματα διαφορά, αρκεί να έχουν κοντινό έτος γέννησης (ρυθμίζεται) ή ίδιο σύλλογο. Μπορείς να δώσεις δικό σου αρχείο συνωνύμων. Πολλά αποτελέσματα θα είναι διαφορετικά άτομα, γι' αυτό η διαγραφή είναι πάντα δική σου επιλογή.", "Similar names (Duplicates & similar → Similar names): a separate search for possible duplicates that are NOT identical. It finds synonym first names (Alex/Alexander), the same common name and names that differ by 1-2 letters, as long as the year of birth is close (adjustable) or the club is the same. You can supply your own synonyms file. Many results will be different people, so deleting is always your own choice."),
        T("Διπλά άτομα (Διπλά & παρόμοια → Ίδιο όνομα και γέννηση): σε κάθε ομάδα διαλέγεις ποιος μένει, ή μαζικά «Κράτα τον 1ο/2ο»· το ιστορικό καριέρας των υπολοίπων μπορεί να μεταφερθεί σε αυτόν. Μετά τη διαγραφή αλλάζουν τα staff_id όσων έρχονται μετά· υπάρχει αντίγραφο ασφαλείας και αναίρεση.", "Duplicate people (Duplicates & similar → Same name and birth): pick who stays in each group, or in bulk “Keep the 1st/2nd”; the others' career history can move to the one kept. After deleting, the staff_ids of the people after them change; a backup is made and the change can be undone."),
        T("Επιδιόρθωση: ξαναϋπολογίζει ρόστερ και μετρητές με αντίγραφο ασφαλείας. Αντίγραφα: λίστα και επαναφορά με ένα κλικ (πρώτα κρατιέται η τωρινή κατάσταση).", "Repair: recomputes rosters and counters with a backup. Backups: list and one-click restore (the current state is kept first)."),
        T("Σύγκριση: ταιριάζει τα ίδια άτομα ακόμα κι αν άλλαξε το staff_id (όνομα + γέννηση + έθνος, μετά όνομα), έχει φίλτρο κατηγορίας και κουμπιά «όλοι» που περνούν ολόκληρη την κατηγορία. Η «Αυτόματη διόρθωση» παραλείπει άκυρες τιμές και δεν αλλάζει σύλλογο/ρόλο όπου δεν υπάρχει θέση.", "Compare: pairs the same people even when the staff_id differs (name + birth + nation, then name), has a category filter and “all” buttons that apply the whole category. “Auto-fix” skips invalid values and leaves club/job unchanged where there is no free place."),
        T("Ασφάλεια εγγραφής: αν κλείσεις το πρόγραμμα την ώρα που γράφει, ρωτά πρώτα. Αν μια εγγραφή διακοπεί (π.χ. διακοπή ρεύματος), στο επόμενο άνοιγμα εμφανίζεται προειδοποίηση με κουμπί επαναφοράς του αντιγράφου. Στο «Αντίγραφα & ιστορικό» υπάρχει και καθαρισμός παλιών αντιγράφων (κρατάς τα τελευταία N).", "Write safety: closing the program while it writes asks first. If a write is interrupted (e.g. power cut), the next start shows a warning with a button that restores the backup. “Backups & log” also has a clean-up of old backups (keep the newest N)."),
        T("CSV από το Excel: αν το αρχείο δεν είναι UTF-8 διαβάζεται ως Windows-1253/1252 με σχετική σημείωση· προτίμησε «CSV UTF-8» ή XLSX για να μη χαθούν τονούμενα γράμματα.", "CSV from Excel: if the file is not UTF-8 it is read as Windows-1253/1252 with a note; prefer “CSV UTF-8” or XLSX so accented letters are not lost."),
        T("Εξαγωγή με φίλτρο έθνους/συλλόγου. Σύρε αρχείο .xlsx/.csv στο παράθυρο για εισαγωγή. Οι ρυθμίσεις θυμούνται.", "Export with a nation/club filter. Drag an .xlsx/.csv file onto the window to import. Your settings are remembered."),
        T("Player-managers (job 12–15) που υπάρχουν μόνο ως παίκτες παίρνουν εγγραφή staff όταν τα εισάγεις από αρχείο staff. Στην Κενή βάση: «Κράτα τους παίκτες». Στη Σύγκριση βάσεων τσεκάρεις ποιες διαφορές θα περάσουν στην τρέχουσα βάση. Τα σφάλματα «no free place» έχουν πλέον πρόταση λύσης.", "Player-managers (job 12–15) that exist only as players get a staff record when you import them from a staff file. Blank database: “Keep the players”. In Compare databases you tick which differences move into the current database. “No free place” errors now come with a suggested fix."),
        T("Μετά από κάθε εισαγωγή υπάρχει «↶ Αναίρεση αυτής της εισαγωγής» (επαναφορά από το αντίγραφο ασφαλείας). Θέμα Σκούρο/Ανοιχτό κάτω αριστερά.", "After every import there is “↶ Undo this import” (restores from the backup). Dark/Light theme is at the bottom left."),
        T("Σύγκριση δύο βάσεων και επεξεργασία κάθε ατόμου, συλλόγου και έθνους μέσα στο πρόγραμμα.", "Compare two databases, and edit every person, club and nation inside the program."),
        T("Στα σφάλματα εισαγωγής, τα ίδια λάθη ομαδοποιούνται (με φίλτρο). Για άγνωστους συλλόγους/έθνη προτείνονται τα πιο κοντινά ονόματα της βάσης με ένα κλικ.", "Import errors are grouped (with a filter). For unknown clubs/nations the closest names in the database are offered with one click."))),
    sec(T("Οι καρτέλες", "The tabs"),
      ul(T("Βάση δεδομένων: φορτώνει τον φάκελο και δείχνει πόσα άτομα, σύλλογοι κ.λπ. έχει, και αν υπάρχουν προβλήματα. Τα πορτοκαλί μηνύματα για ρόστερ/μετρητές είναι ασυνέπειες που υπήρχαν ήδη στη βάση· το πρόγραμμα δεν τις επιδεινώνει.", "Database: loads the folder and shows how many people, clubs, etc. it has and whether there are problems. Orange messages about rosters/counters are inconsistencies that were already in the database; the program does not make them worse."),
        T("Εξαγωγή: παίκτες, staff, σύλλογοι, έθνη, διοργανώσεις σε XLSX ή CSV.", "Export: players, staff, clubs, nations, competitions as XLSX or CSV."),
        T("Εισαγωγή: αλλάζει υπάρχοντα άτομα/συλλόγους ή δημιουργεί νέα άτομα από XLSX ή CSV.", "Import: edits existing people/clubs or creates new people from XLSX or CSV."),
        T("Κενή βάση: φτιάχνει νέο φάκελο βάσης χωρίς παίκτες και staff, ή κρατώντας μόνο τους παίκτες (αφαιρεί μόνο το staff).", "Blank database: creates a new database folder without players and staff, or keeping the players (removing only the staff)."),
        T("Παίκτες / Staff: ψάχνουν όσο γράφεις, με όνομα, σύλλογο, έθνος ή staff_id, και με προχωρημένα φίλτρα (CA, PA, χαρακτηριστικά…).", "Players / Staff: they search as you type, by name, club, nation or staff_id, with advanced filters (CA, PA, attributes…)."),
        T("Συντήρηση: «Έλεγχος βάσης» (έλεγχος και διορθώσεις, ευρετήρια, αναφορά ποιότητας, επιδιόρθωση), «Διπλά & παρόμοια», «Σύγκριση βάσεων», «Αντίγραφα & ιστορικό» (επαναφορά, καθαρισμός, ιστορικό αλλαγών), «Κενή βάση». Τα πρότυπα XLSX είναι στην ομάδα Excel.", "Maintenance: “Check database” (check and fixes, indexes, quality report, repair), “Duplicates & similar”, “Compare databases”, “Backups & log” (restore, clean-up, change log), “Blank database”. The XLSX templates are in the Excel group."),
        T("Θέμα (σκούρο/ανοιχτό) και γλώσσα (Ελληνικά/English) αλλάζουν από την αριστερή στήλη· οι επιλογές σου θυμούνται. Μπορείς να σύρεις αρχεία ή φακέλους πάνω στο παράθυρο.", "Theme (dark/light) and language (Greek/English) are changed in the left column; your choices are remembered. You can drag files or folders onto the window."),
        T("Οδηγίες και Σχετικά: αυτή η σελίδα και πληροφορίες για την έκδοση και τις ευχαριστίες.", "Guide and About: this page and information about the version and credits."))),
    sec(T("Έλεγχοι της βάσης (Εργαλεία 6 και 7)", "Database checks (Tools 6 and 7)"),
      ul(T("Έλεγχος ευρετηρίων: βλέπει αν κάθε άτομο δείχνει στη σωστή εγγραφή παίκτη, staff και προτιμήσεων, και αν δύο άτομα μοιράζονται την ίδια εγγραφή. Μόνο διαβάζει. Οι «ορφανές» εγγραφές (που δεν ανήκουν σε κανέναν) είναι φυσιολογικές σε πολλές κοινοτικές βάσεις και ακίνδυνες. Οτιδήποτε άλλο σημαίνει σπασμένη βάση: δούλεψε σε αντίγραφο και μην εισάγεις πάνω της.", "Index check: tests whether every person points to the right player, staff and preferences record, and whether two people share one record. Read only. “Orphan” records (that belong to nobody) are normal in many community databases and harmless. Anything else means a damaged database: work on a copy and do not import into it."),
        T("Αναφορά ποιότητας: ψάχνει ύποπτα δεδομένα (χωρίς έθνος ή γέννηση, year_of_birth που δεν ταιριάζει, CA πάνω από PA, μηδενικές φήμες, συμβόλαιο που λήγει πριν αρχίσει, διπλός αριθμός φανέλας, κενά μέσα στα ονόματα). Μόνο διαβάζει. Είναι ενδείξεις και όχι πάντα λάθη: οι παλιές βάσεις έχουν πολλά πεδία άδεια. Το αρχείο XLSX έχει κάθε άτομο και τον λόγο.", "Quality report: looks for suspicious data (no nation or birth date, a year_of_birth that does not match, CA above PA, zero reputations, a contract that ends before it starts, a repeated squad number, stray spaces in names). Read only. These are hints, not always errors: old databases leave many fields empty. The XLSX file lists every person and the reason."),
        T("Αντιγραφή σφάλματος: δίπλα σε κάθε μήνυμα σφάλματος υπάρχει κουμπί που αντιγράφει το κείμενο (με την έκδοση και τη μορφή V1/V2) για να το στείλεις.", "Copy error: next to every error message there is a button that copies the text (with the version and the V1/V2 format) so you can send it on.")),
      ),
    sec(T("Μορφές βάσης: V1 και V2", "Database formats: V1 and V2"),
      ul(T("V1: η αρχική μορφή αρχείων του Championship Manager 01/02 (staff.dat με εγγραφές 157 byte).", "V1: the original Championship Manager 01/02 file format (staff.dat with 157-byte records)."),
        T("V2: η μορφή των Data Updates 2016 και μετά, όπως η Data Update 2021 ή η April 2024 (staff.dat με εγγραφές 110 byte και πίνακα προτιμήσεων).", "V2: the format of the 2016 and later Data Updates, such as Data Update 2021 or April 2024 (staff.dat with 110-byte records and a preferences table)."),
        T("Η μορφή της ανοιγμένης βάσης φαίνεται στην καρτέλα «Βάση δεδομένων». Και οι δύο μορφές διαβάζονται, γράφονται και δέχονται νέα άτομα.", "The format of the opened database is shown on the Database tab. Both formats can be read, written and receive new people."))),
    sec(T("Εξαγωγή σε XLSX: ομάδες στηλών", "XLSX export: column groups"),
      T("Οι στήλες είναι χωρισμένες σε ομάδες με δικό τους χρώμα κεφαλίδας: στοιχεία ατόμου, έθνος, σύλλογος/συμβόλαιο, ικανότητα/φήμη, κρυφά χαρακτηριστικά, θέσεις, τερματοφύλακας, τεχνικά, ψυχικά, σωματικά (και για staff: χαρακτηριστικά staff και προτιμώμενο μοντέλο). Στο Excel, πάνω από τα γράμματα των στηλών, υπάρχουν κουμπιά [−] / [+] για να κλείνεις ή να ανοίγεις κάθε ομάδα. Το κλείσιμο ομάδας δεν επηρεάζει την εισαγωγή.", "The columns are split into groups, each with its own header colour: identity, nationality, club/contract, ability/reputation, hidden attributes, positions, goalkeeping, technical, mental, physical (and for staff: staff ratings and preferred model). In Excel, above the column letters, there are [−] / [+] buttons to collapse or expand each group. Collapsing a group does not affect the import.")),
    sec(T("Εισαγωγή: βήμα προς βήμα", "Import: step by step"),
      ol(T("Διάλεξε τι εισάγεις (Παίκτες, Staff, Όλο το staff ή Σύλλογοι).", "Choose what you import (Players, Staff, All people or Clubs)."),
        T("Διάλεξε το αρχείο .xlsx ή .csv. Η πρώτη γραμμή πρέπει να έχει τα ονόματα των στηλών (όπως στην εξαγωγή). Στήλες που δεν αναγνωρίζονται αγνοούνται και αναφέρονται.", "Choose the .xlsx or .csv file. The first row must contain the column names (as in the export). Unknown columns are ignored and reported."),
        T("Διάλεξε τι θα γίνει με τις γραμμές: «Προσθήκη νέων» (όλες γίνονται νέα άτομα, τα staff_id αγνοούνται, ιδανικό για κενή βάση), «Ενημέρωση υπαρχόντων» (αλλάζει άτομα με το ίδιο staff_id) ή «Ενημέρωση + προσθήκη» (ό,τι δεν υπάρχει στη βάση δημιουργείται νέο). Στις «Σύνθετες επιλογές» υπάρχουν η αυτόματη διόρθωση και η παράλειψη γραμμών με λάθη.", "Choose what happens to the rows: “Add as new” (every row becomes a new person, staff_ids are ignored, ideal for a blank database), “Update existing” (changes people with the same staff_id) or “Update + add” (anything not in the database is created as new). “Advanced options” holds the automatic repair and the skipping of rows with errors."),
        T("Πάτα «Προεπισκόπηση». Δεν γράφεται τίποτα. Βλέπεις πόσες γραμμές αλλάζουν, ποια νέα άτομα θα δημιουργηθούν, ποιες διορθώσεις έγιναν και τα λάθη.", "Press “Preview”. Nothing is written. You see how many rows change, which new people will be created, which repairs were made and the errors."),
        T("Αν υπάρχουν λάθη, πάτα «Δημιουργία αρχείου XLSX…» στο πλαίσιο «Αρχείο με σημειωμένα προβλήματα». Θα πάρεις αντίγραφο με χρωματισμένες γραμμές και στήλη _problems που λέει τι φταίει. Διόρθωσε και ξαναεισήγαγε.", "If there are errors, press “Create XLSX file…” in the “File with the problems marked” box. You get a copy with coloured rows and a _problems column that says what is wrong. Fix it and import again."),
        T("Όταν η προεπισκόπηση δεν έχει λάθη, πάτα «Εφαρμογή αλλαγών». Φαίνεται μπάρα προόδου. Γίνεται αντίγραφο ασφαλείας, εγγραφή και επαλήθευση από το δίσκο.", "When the preview has no errors, press “Apply changes”. A progress bar is shown. A backup is made, then the files are written and verified from disk."))),
    sec(T("Στήλες και επιτρεπτές τιμές", "Columns and allowed values"),
      ul(T("staff_id: το αναγνωριστικό του ατόμου. Κενό = νέο άτομο (αν επιτρέπεται η δημιουργία).", "staff_id: the person's identifier. Empty = new person (if creation is allowed)."),
        h("span", {}, c("club"), " / ", c("club_id"), T(": αν υπάρχει το ID, υπερισχύει· αλλιώς γράφεις το όνομα του συλλόγου. Ίδιο για nation1, nation2, division.", ": if the ID is present it wins; otherwise write the club name. Same for nation1, nation2, division.")),
        T("Ημερομηνίες (dob, contract_start, contract_end): ΗΗ/ΜΜ/ΕΕΕΕ (π.χ. 31/12/1999). Δεκτά και ΗΗ.ΜΜ.ΕΕΕΕ, ΕΕΕΕ-ΜΜ-ΗΗ ή κανονικό κελί ημερομηνίας του Excel.", "Dates (dob, contract_start, contract_end): DD/MM/YYYY (e.g. 31/12/1999). DD.MM.YYYY, YYYY-MM-DD or a normal Excel date cell are accepted too."),
        T("Χαρακτηριστικά παικτών και θέσεις: 0–20. Κρυφά χαρακτηριστικά (adaptability, ambition...): 0–20.", "Player attributes and positions: 0–20. Hidden attributes (adaptability, ambition...): 0–20."),
        T("ca (τρέχουσα ικανότητα): 0–200. pa (δυναμικό): -2 έως 200 (οι αρνητικές τιμές είναι ειδικοί κωδικοί του παιχνιδιού· άφησέ τες όπως εξάγονται).", "ca (current ability): 0–200. pa (potential): -2 to 200 (negative values are special codes of the game; leave them as exported)."),
        T("home_rep, current_rep, world_rep: 1–200. squad_number: 0–50 (0 = χωρίς αριθμό).", "home_rep, current_rep, world_rep: 1–200. squad_number: 0–50 (0 = no number)."),
        T("value και wage: ακέραιοι ≥ 0.", "value and wage: whole numbers ≥ 0."))),
    sec(T("Οι θέσεις εργασίας (club_job) 1–15", "Jobs (club_job) 1–15"),
      T("Η στήλη club_job λέει τι δουλειά κάνει το άτομο στον σύλλογο. Κάθε σύλλογος έχει περιορισμένες θέσεις· αν μια αλλαγή δεν χωράει, η εισαγωγή απορρίπτεται με σαφές μήνυμα. Οι θέσεις 12–15 είναι παίκτες με δεύτερο ρόλο: μετράνε και στην αποστολή (μέχρι 50) και στη θέση του ρόλου τους.", "The club_job column says what job the person has at the club. Each club has a limited number of places; if a change does not fit, the import is rejected with a clear message. Jobs 12–15 are players with a second role: they count both in the squad (up to 50) and in the place of their role."),
      h("div", { class: "tbl" }, h("table", {}, h("thead", {}, h("tr", {}, ...["club_job", T("Ρόλος (αγγλικά)", "Role"), T("Τι είναι", "What it is"), T("Χωρητικότητα ανά σύλλογο", "Capacity per club")].map(x => h("th", {}, x)))),
        h("tbody", {}, ...JOBS.map(([id, en, el, capEl, capEn]) => h("tr", { class: id >= 12 ? "hl" : "" }, h("td", {}, String(id)), h("td", {}, en), h("td", {}, T(el, en)), h("td", {}, T(capEl, capEn))))))),
      h("p", { class: "d" }, T("Υπάρχουν και οι ρόλοι 16 (Retired Player, αποσυρμένος παίκτης) και 17 (Media Pundit, σχολιαστής στα ΜΜΕ). Δεν πιάνουν θέση στον σύλλογο και επιτρέπονται στην εισαγωγή staff. Για παίκτη χωρίς σύλλογο άφησε κενό το club (club_id -1): ο ρόλος δεν χρειάζεται.", "The game also has roles 16 (Retired Player) and 17 (Media Pundit). They take no place in the club and are allowed when importing staff. For a player without a club leave club empty (club_id -1): no role is needed."))),
    sec(T("Νέα άτομα", "New people"),
      ul(T("Αφήνεις κενό το staff_id. Χρειάζονται: όνομα (first_name + second_name ή common_name), ημερομηνία γέννησης και nation1. Για άτομο σε σύλλογο χρειάζεται και club_job (παίκτης: 11–15).", "Leave staff_id empty. Required: a name (first_name + second_name, or common_name), date of birth and nation1. For a person at a club club_job is also required (player: 11–15)."),
        T("Ό,τι δεν δώσεις παίρνει προεπιλογή: χαρακτηριστικά 10, θέσεις 1 (οι 8 πρώτες), μισθός 100, φήμες 1, κρυφά χαρακτηριστικά 10.", "Anything you do not give gets a default: attributes 10, positions 1 (the first 8), wage 100, reputations 1, hidden attributes 10."),
        T("Τα ονόματα πρέπει να χωράνε στη γραμματοσειρά του παιχνιδιού: λατινικά, τονούμενα και τσεχικά/πολωνικά γράμματα, όχι ελληνικά. Μέχρι 50 χαρακτήρες.", "Names must fit the game's font: Latin, accented and Czech/Polish letters, not Greek. Up to 50 characters."),
        T("Η δημιουργία δουλεύει και σε βάσεις V1 και σε βάσεις V2.", "Creation works in both V1 and V2 databases."),
        T("Για να περάσεις μια ολόκληρη εξαγωγή σε κενή βάση: σβήσε τη στήλη staff_id (ή άφησέ τη κενή) και κάνε εισαγωγή με «Δημιουργία νέων ατόμων».", "To move a whole export into a blank database: clear the staff_id column (or leave it empty) and import with “Create new people”."))),
    sec(T("Πρότυπα XLSX (Εργαλεία → 5)", "XLSX templates (Tools → 5)"),
      ul(T("Κάθε πρότυπο είναι άδειο αρχείο Excel με τις σωστές στήλες, φύλλο «Notes» (τι σημαίνει κάθε στήλη και ποιες τιμές δέχεται), φύλλο «Jobs» και, αν έχεις επιλέξει βάση, φύλλα «Nations» και «Clubs» με τα ονόματα που αναγνωρίζει η βάση σου. Αντίγραψε από εκεί τα ονόματα ακριβώς όπως είναι.", "Every template is an empty Excel file with the right columns, a “Notes” sheet (what each column means and which values it accepts), a “Jobs” sheet and, if a database is selected, “Nations” and “Clubs” sheets with the names your database recognises. Copy the names from there exactly as they are."),
        T("Βασικό = ταυτότητα, εθνικότητες, σύλλογος/ρόλος/συμβόλαιο, μισθός/αξία, διεθνείς εμφανίσεις και γκολ (Int. Caps/Goals), CA/PA, φήμες, θέσεις και πλευρές (για staff: τα βασικά χαρακτηριστικά staff). Πλήρες = όλες οι στήλες, με όλα τα χαρακτηριστικά.", "Basic = identity, nationalities, club/job/contract, wage/value, international caps and goals (Int. Caps/Goals), CA/PA, reputations, positions and sides (for staff: the main staff attributes). Full = all columns with every attribute."),
        T("Νέα άτομα: χωρίς staff_id. Στην Εισαγωγή διάλεξε το αρχείο και τσέκαρε «Δημιουργία νέων ατόμων»· προτείνεται και η αυτόματη διόρθωση.", "New people: no staff_id. In Import choose the file and tick “Create new people”; the automatic repair is recommended too."),
        T("Διόρθωση υπαρχόντων: η πρώτη στήλη είναι το staff_id. Συμπλήρωσε μόνο όσες στήλες αλλάζουν και άφησε τα άλλα κενά (κενό = καμία αλλαγή). Αλλάζουν και τα ονόματα (first_name, second_name, common_name· λατινικά γράμματα)· αν αφήσεις κενό όνομα, μένει το τωρινό. Τα staff_id τα βρίσκεις στις λίστες Παίκτες/Staff ή από μια εξαγωγή.", "Correct existing people: the first column is staff_id. Fill only the columns that change and leave the others empty (empty = no change). Names can be changed too (first_name, second_name, common_name; Latin letters); an empty name cell keeps the current name. You find the staff_ids in the Players/Staff lists or in an export."),
        T("Μπορείς να σβήσεις στήλες που δεν χρειάζεσαι, αλλά όχι να τις μετονομάσεις. Ημερομηνίες γράφονται ΗΗ/ΜΜ/ΕΕΕΕ.", "You may delete columns you do not need but not rename them. Dates are written DD/MM/YYYY."))),
    sec(T("Αυτόματη διόρθωση", "Automatic repair"),
      ul(T("Έθνος που λείπει: παίρνεται από τον σύλλογο· αν δεν υπάρχει σύλλογος, από το «Έθνος όταν δεν υπάρχει ούτε σύλλογος» που ορίζεις.", "Missing nation: taken from the club; if there is no club, from the “Nation when there is no club either” field you set."),
        T("Ημερομηνία γέννησης που λείπει: από το year_of_birth (1η Ιανουαρίου)· αλλιώς η ημερομηνία που ορίζεις (προεπιλογή 01/01/1980).", "Missing date of birth: from year_of_birth (1 January); otherwise the date you set (default 01/01/1980)."),
        T("Μόνο επώνυμο (ή μόνο όνομα): γίνεται common_name.", "Only a surname (or only a first name): it becomes common_name."),
        T("Τιμές εκτός ορίων μπαίνουν στο κοντινότερο όριο (π.χ. φήμη 0 → 1). Ο αριθμός φανέλας εκτός ορίων γίνεται 0.", "Out-of-range values are moved to the nearest limit (e.g. reputation 0 → 1). A squad number out of range becomes 0."),
        T("Δεν διορθώνονται τα λάθη σε υπάρχοντα άτομα ούτε οι ονομασίες συλλόγων/εθνών που δεν υπάρχουν στη βάση.", "Errors in existing people and club/nation names that do not exist in the database are not repaired."))),
    sec(T("Κενή βάση", "Blank database"),
      ul(T("Επιλέγεις πρότυπο (π.χ. Data Update 2021) και νέο, άδειο φάκελο. Το πρότυπο δεν αλλάζει.", "You choose a template (e.g. Data Update 2021) and a new, empty folder. The template is not changed."),
        T("Μένει ένα «placeholder» πρόσωπο και μία εγγραφή σε κάθε πίνακα ιστορικού και officials. Χωρίς αυτά ο Editor κρασάρει («Access violation»).", "One placeholder person and one record in each history table and in officials are kept. Without them the Editor crashes (“Access violation”)."),
        T("Η νέα βάση γράφεται στη μορφή V2.", "The new database is written in the V2 format."),
        T("Η διαγραφή ιστορικών διοργανώσεων είναι προαιρετική και από προεπιλογή απενεργοποιημένη.", "Deleting competition history is optional and off by default."))),
    sec(T("Αντίγραφα ασφαλείας", "Backups"),
      ul(T("Πριν από κάθε εγγραφή, τα αρχεία που θα αλλάξουν αντιγράφονται στον υποφάκελο cm0102db_backup μέσα στον φάκελο της βάσης, σε φάκελο με την ώρα (π.χ. 20261211_110542).", "Before every write the files that will change are copied to the cm0102db_backup sub-folder inside the database folder, into a folder named with the time (e.g. 20261211_110542)."),
        T("Για να επαναφέρεις: «Αναίρεση τελευταίας αλλαγής» στο πλάι, ή «Αντίγραφα & ιστορικό» → «Επαναφορά» (πρώτα κρατιέται η τωρινή κατάσταση). Χειροκίνητα: αντίγραψε τα αρχεία πίσω με το πρόγραμμα κλειστό.", "To restore: “Undo last change” at the side, or “Backups & log” → “Restore” (the current state is kept first). By hand: copy the files back with the program closed."),
        T("Τα αντίγραφα μεγαλώνουν με κάθε εγγραφή (το staff.dat είναι δεκάδες MB). Στο «Αντίγραφα & ιστορικό» υπάρχει «Διαγραφή παλαιότερων» που κρατά τα τελευταία N (όσες αλλαγές χάσουν το αντίγραφό τους δεν αναιρούνται πια).", "Backups grow with every write (staff.dat is tens of MB). “Backups & log” has “Delete older ones”, which keeps the newest N (changes whose backup is deleted can no longer be undone)."),
        T("Αν μια εγγραφή διακοπεί (κλείσιμο, διακοπή ρεύματος) εμφανίζεται κόκκινη προειδοποίηση στη «Βάση δεδομένων» με κουμπί επαναφοράς. Μέχρι τότε νέες εγγραφές μπλοκάρονται.", "If a write is interrupted (closing, power cut) a red warning appears in “Database” with a restore button. New writes are blocked until then."))),
    sec(T("Προβλήματα και λύσεις", "Troubleshooting"),
      ul(T("«Out of memory» ή πολύ αργό XLSX σε μεγάλα αρχεία: χρησιμοποίησε CSV, είναι πολύ πιο γρήγορο. Για 140.000 παίκτες το XLSX θέλει ~30 δευτερόλεπτα στην εξαγωγή και ~20 στην ανάγνωση.", "Out of memory or a slow XLSX on big files: use CSV, it is much faster. For 140,000 players XLSX takes ~30 s to export and ~20 s to read."),
        T("Ο Editor κρασάρει στη βάση: δες ότι δεν υπάρχουν άδειοι πίνακες (χρησιμοποίησε την καρτέλα «Κενή βάση») και ότι δοκίμασες σε αντίγραφο.", "The Editor crashes on the database: make sure there are no empty tables (use the “Blank database” tab) and that you tested a copy."),
        T("Δεν δημιουργούνται νέοι σύλλογοι. Άτομα διαγράφονται από τις λίστες Παίκτες/Staff ή από το «Διπλά & παρόμοια» (αλλάζουν τα staff_id όσων έρχονται μετά).", "New clubs are not created. People are deleted from the Players/Staff lists or in “Duplicates & similar” (the staff_ids of the people after them change)."),
        T("«no free place» σε σύλλογο: η θέση (π.χ. manager, βοηθός, 5 προπονητές) είναι ήδη πιασμένη ή η λίστα του συλλόγου είναι γεμάτη. Το μήνυμα λέει ποιος την κρατά και τι να κάνεις (άλλος ρόλος, ή αφαίρεση της γραμμής).", "“no free place” at a club: the place (e.g. manager, assistant, 5 coaches) is already taken or the club's list is full. The message says who holds it and what to do (another job, or leave the row out)."),
        T("«EPERM / rename» στα Windows: κλείσε τον Editor και το παιχνίδι, έλεγξε ότι τα αρχεία δεν είναι μόνο για ανάγνωση και ότι ο φάκελος (π.χ. Desktop) δεν προστατεύεται από «Controlled folder access» του Defender.", "“EPERM / rename” on Windows: close the Editor and the game, check the files are not read-only and the folder (e.g. Desktop) is not protected by Defender's “Controlled folder access”."),
        T("CSV από το Excel με περίεργα γράμματα: αποθήκευσε ως «CSV UTF-8» ή χρησιμοποίησε XLSX. Τα ελληνικά γράμματα δεν χωράνε στη βάση του παιχνιδιού.", "CSV from Excel with odd letters: save as “CSV UTF-8” or use XLSX. Greek letters do not fit in the game's database."),
        T("Τα Windows (SmartScreen) ή το antivirus προειδοποιούν για το exe: το πρόγραμμα δεν είναι ψηφιακά υπογεγραμμένο. Αν το κατέβασες από την επίσημη ανάρτηση, επέλεξε «Περισσότερες πληροφορίες → Εκτέλεση ούτως ή άλλως».", "Windows (SmartScreen) or antivirus warns about the exe: the program is not digitally signed. If you downloaded it from the official post, choose “More info → Run anyway”."))));
}

// ---------------------------------------------------------------- import helpers: file, duplicates, unknown names, grouped errors
function resetImport() { dupShown = 100; dupQuery = ""; state.report = null; state.annotated = null; state.skipRows = null; state.aliases = {}; state.dupTicks = {}; }
function setImportFile(f: string) { state.importFile = f; resetImport(); state.lastDir = dirOf(f) || state.lastDir; state.tab = "import"; render(); }

let dupShown = 100, dupQuery = "";
let undoMsg: any = null;
/** puts the files back that this write replaced (after a confirmation click) */
function undoBtn(_backup: string): HTMLElement {
  return h("div", { class: "row wrap" }, h("button", { class: "btn small", onclick: () => doUndo() }, T("↶ Αναίρεση αυτής της εισαγωγής", "↶ Undo this import")),
    h("span", { class: "small" }, T("(ή από το «Αναίρεση τελευταίας αλλαγής» στο πλάι)", "(or with “Undo last change” at the side)")));
}
function dupCard(r: any, rerun: () => void): HTMLElement {
  const all: any[] = r.duplicates;
  const q = dupQuery.trim().toLowerCase();
  const groups: any[] = q ? all.filter(g => g.rows.some((x: any) => x.summary.toLowerCase().includes(q) || String(x.row) === q)) : all;
  const kept = (row: any) => state.dupTicks[row.row] ?? row.kept;
  const applyTicks = () => { state.skipRows = all.flatMap(g => g.rows.filter((x: any) => !kept(x)).map((x: any) => x.row)); rerun(); };
  const shown = groups.slice(0, dupShown);
  return h("div", { class: "card" }, h("h3", {}, T(`Διπλές εγγραφές στο αρχείο (${num(groups.length)} ομάδες)`, `Duplicate rows in the file (${num(groups.length)} groups)`)),
    h("p", { class: "d" }, T("Οι γραμμές κάθε ομάδας φαίνονται να είναι το ίδιο άτομο (ίδιο staff_id ή ίδιο όνομα + ημερομηνία γέννησης + έθνος). Από προεπιλογή κρατιέται η πρώτη. Διάλεξε ποιες γραμμές θα κρατήσεις (μπορείς και όλες) και πάτα «Εφαρμογή επιλογών».", "The rows of each group look like the same person (same staff_id, or same name + date of birth + nation). By default the first one is kept. Choose which rows to keep (you can keep all of them) and press “Apply choices”.")),
    h("div", { class: "row wrap" },
      h("button", { class: "btn small", onclick: () => { for (const g of all) g.rows.forEach((x: any, i: number) => { state.dupTicks[x.row] = i === 0; }); render(); } }, T("Μόνο η πρώτη παντού", "Only the first everywhere")),
      h("button", { class: "btn small", onclick: () => { for (const g of all) for (const x of g.rows) state.dupTicks[x.row] = true; render(); } }, T("Κράτα όλες (και τις δύο)", "Keep all (both)")),
      h("button", { class: "btn primary small", onclick: applyTicks }, T("Εφαρμογή επιλογών", "Apply choices"))),
    h("input", { type: "text", class: "efilter", value: dupQuery, placeholder: T("Αναζήτηση ονόματος ή αριθμού γραμμής…", "Search name or row number…"), onchange: (e: any) => { dupQuery = e.target.value; dupShown = 100; render(); } }),
    h("div", { class: "dups" }, ...shown.map(g => h("div", { class: "dupgroup" }, h("div", { class: "d" }, (g.reason === "same staff_id" ? T("Ίδιο staff_id", "Same staff_id") : T("Ίδιο όνομα, ημερομηνία γέννησης, έθνος", "Same name, date of birth, nation"))),
      ...g.rows.map((x: any) => h("label", { class: "opt" }, h("input", { type: "checkbox", checked: kept(x), onchange: (e: any) => { state.dupTicks[x.row] = e.target.checked; } }), h("div", {}, `${T("γραμμή", "row")} ${x.row}: ${x.summary}`)))))),
    groups.length > shown.length ? h("div", { class: "row wrap" }, h("span", { class: "d" }, T(`Εμφανίζονται ${num(shown.length)} από ${num(groups.length)} ομάδες.`, `Showing ${num(shown.length)} of ${num(groups.length)} groups.`)),
      h("button", { class: "btn small", onclick: () => { dupShown += 200; render(); } }, T("Εμφάνιση 200 ακόμα", "Show 200 more")),
      h("button", { class: "btn small", onclick: () => { dupShown = groups.length; render(); } }, T("Εμφάνιση όλων", "Show all"))) : "");
}

function unknownCard(r: any, rerun: () => void): HTMLElement {
  const list: any[] = r.unknown;
  const chosen = Object.keys(state.aliases).length;
  const chip = (u: any, target: string, label: string) => h("button", { class: "btn small chip" + (state.aliases[u.key] === target ? " on" : ""), onclick: () => { if (state.aliases[u.key] === target) delete state.aliases[u.key]; else state.aliases[u.key] = target; render(); } }, label);
  return h("div", { class: "card" }, h("h3", {}, T(`Ονόματα που δεν βρέθηκαν στη βάση (${num(list.length)})`, `Names not found in the database (${num(list.length)})`)),
    h("p", { class: "d" }, T("Για κάθε όνομα διάλεξε με ένα κλικ το σωστό από τις προτάσεις (οι πιο κοντινές ονομασίες της βάσης) και πάτα «Νέα προεπισκόπηση». Η επιλογή ισχύει για όλες τις γραμμές με αυτό το όνομα.", "For each name pick the right one from the suggestions (the closest names in the database) with one click, then press “Preview again”. The choice applies to every row with that name.")),
    h("div", { class: "tbl" }, h("table", {}, h("thead", {}, h("tr", {}, ...[T("Τύπος", "Type"), T("Όνομα στο αρχείο", "Name in the file"), T("Γραμμές", "Rows"), T("Πρόταση", "Suggestion")].map(x => h("th", {}, x)))),
      h("tbody", {}, ...list.map(u => h("tr", {}, h("td", {}, u.label === "club" ? T("Σύλλογος", "Club") : T("Έθνος", "Nation")), h("td", {}, u.value), h("td", {}, `${num(u.count)} (${u.rows.join(", ")}${u.count > u.rows.length ? "…" : ""})`),
        h("td", {}, ...(u.suggestions.length ? u.suggestions.map((sg: string) => chip(u, sg, sg)) : [h("span", { class: "d" }, T("καμία πρόταση", "no suggestion"))]), u.label === "club" ? chip(u, "-", T("Χωρίς σύλλογο", "No club")) : "")))))),
    h("div", { class: "row" }, h("button", { class: "btn primary small", disabled: !chosen, onclick: rerun }, T(`Νέα προεπισκόπηση (${chosen} επιλογές)`, `Preview again (${chosen} choices)`))));
}

function errorGroups(errors: string[]): HTMLElement {
  const groups = new Map<string, string[]>(), general: string[] = [];
  for (const e of errors) {
    const m = /^row (\d+): (.*)$/.exec(e);
    if (!m) { general.push(e); continue; }
    const key = m[2].replace(/"[^"]*"/g, '"…"').replace(/-?\d+/g, "#");
    const a = groups.get(key); if (a) a.push(`${T("γραμμή", "row")} ${m[1]}: ${m[2]}`); else groups.set(key, [`${T("γραμμή", "row")} ${m[1]}: ${m[2]}`]);
  }
  const sorted = [...groups.entries()].sort((a, b) => b[1].length - a[1].length);
  const box = h("div", { class: "errgroups" });
  const body = h("div", {});
  const draw = (q: string) => {
    body.replaceChildren();
    const f = q.trim().toLowerCase();
    for (const [key, items] of sorted) {
      const its = f ? items.filter(x => x.toLowerCase().includes(f)) : items;
      if (!its.length) continue;
      body.append(h("details", { class: "eg", open: sorted.length <= 3 || f ? "" : undefined }, h("summary", {}, `${key}  ×${num(its.length)}`), h("ul", { class: "errs" }, ...its.slice(0, 200).map(x => h("li", {}, x)), its.length > 200 ? h("li", {}, `… +${its.length - 200}`) : "")));
    }
    for (const g of general) if (!f || g.toLowerCase().includes(f)) body.append(h("div", { class: "d" }, g));
  };
  box.append(h("input", { type: "text", class: "efilter", placeholder: T("Φίλτρο σφαλμάτων…", "Filter errors…"), oninput: (e: any) => draw(e.target.value) }), body);
  draw("");
  return box;
}

// ---------------------------------------------------------------- search tab
async function loadBackups() {
  try { const r = await cm.call("listBackups", state.dir); state.tools.backups = r.ok ? r.result : []; } catch { state.tools.backups = []; }
  render();
}
function toolSections(m: HTMLElement, only: string[]) {
  if (!needDb(m)) return;
  const t = state.tools, i = state.info, d = i.derived;
  if (only.includes("repair")) {
  // 1. repair
  const bad = d.rosters + d.names + d.nations;
  m.append(h("div", { class: "card" }, h("h3", {}, T("Επιδιόρθωση ασυνεπειών", "Repair inconsistencies")),
    h("p", { class: "d" }, T("Ξαναυπολογίζει από τα άτομα τα ρόστερ των συλλόγων και τους μετρητές ονομάτων και εθνών. Παίρνεται πρώτα αντίγραφο ασφαλείας και μετά η βάση ξαναδιαβάζεται για έλεγχο.", "Recomputes the club rosters and the name and nation counters from the people. A backup is taken first and the database is re-read afterwards to check it.")),
    bad ? h("div", { class: "msg warn" }, T(`Τώρα: ρόστερ ${num(d.rosters)}, μετρητές ονομάτων ${num(d.names)}, μετρητές εθνών ${num(d.nations)}.`, `Now: rosters ${num(d.rosters)}, name counters ${num(d.names)}, nation counters ${num(d.nations)}.`)) : h("div", { class: "msg ok" }, T("✔ Δεν υπάρχουν ασυνέπειες.", "✔ No inconsistencies.")),
    h("div", { class: "row" }, h("button", { class: "btn primary", disabled: !bad, onclick: async () => {
      try { t.repair = await core("repairDb", T("Επιδιόρθωση…", "Repairing…"), state.dir); logged("repair", "Repair: rosters and counters recounted", t.repair?.backup); await refreshInfoQuiet(); } catch (e: any) { t.repair = { error: e.message }; }
      render();
    } }, T("Επιδιόρθωση τώρα", "Repair now"))),
    t.repair && (t.repair.error ? errBox(t.repair.error) : h("div", { class: "msg ok" }, T(`✔ Διορθώθηκαν: ρόστερ ${num(t.repair.fixed.rosters)}, μετρητές ονομάτων ${num(t.repair.fixed.names)}, μετρητές εθνών ${num(t.repair.fixed.nations)}. Απομένουν: ${num(t.repair.after.rosters + t.repair.after.names + t.repair.after.nations)}.`, `✔ Fixed: rosters ${num(t.repair.fixed.rosters)}, name counters ${num(t.repair.fixed.names)}, nation counters ${num(t.repair.fixed.nations)}. Remaining: ${num(t.repair.after.rosters + t.repair.after.names + t.repair.after.nations)}.`), t.repair.backup ? h("div", { class: "small" }, T("Αντίγραφο ασφαλείας: ", "Backup: ") + t.repair.backup, " ", folderBtn(t.repair.backup)) : ""))));
  }
  if (only.includes("backups")) {
  // 2. backups
  if (t.backups === null) loadBackups();
  m.append(h("div", { class: "card" }, h("h3", {}, T("Αντίγραφα ασφαλείας", "Backups")),
    h("p", { class: "d" }, T("Τα αντίγραφα που έχει κάνει το πρόγραμμα πριν από κάθε εγγραφή. Η επαναφορά βάζει τα αρχεία πίσω και πρώτα κρατά αντίγραφο της τωρινής κατάστασης.", "The copies the program made before every write. Restoring puts the files back and first keeps a copy of the current state.")),
    t.backups === null ? h("p", { class: "d" }, "…") : !t.backups.length ? h("p", { class: "d" }, T("Δεν υπάρχουν αντίγραφα ακόμα.", "There are no backups yet.")) :
    h("div", { class: "tbl" }, h("table", {}, h("thead", {}, h("tr", {}, ...[T("Ημερομηνία", "Date"), T("Αρχεία", "Files"), "MB", ""].map(x => h("th", {}, x)))),
      h("tbody", {}, ...t.backups.map((b: any) => h("tr", {}, h("td", {}, b.when), h("td", {}, b.files.join(", ")), h("td", {}, (b.bytes / 1048576).toFixed(1)),
        h("td", {}, folderBtn(b.path), " ", twoStep(T("Επαναφορά", "Restore"), T("Σίγουρα;", "Sure?"), async () => {
          try { t.restore = await core("restoreBackup", T("Επαναφορά…", "Restoring…"), state.dir, b.name); await refreshInfoQuiet(); t.repair = null; } catch (e: any) { t.restore = { error: e.message }; }
          t.backups = null; render();
        }))))))),
    t.backups && t.backups.length > 1 ? h("div", { class: "row wrap" },
      h("span", { class: "d" }, T(`Σύνολο: ${(t.backups.reduce((a: number, b: any) => a + b.bytes, 0) / 1048576).toFixed(0)} MB. Κράτα μόνο τα τελευταία`, `Total: ${(t.backups.reduce((a: number, b: any) => a + b.bytes, 0) / 1048576).toFixed(0)} MB. Keep only the newest`)),
      h("input", { type: "number", min: "1", max: "999", value: String(t.keepN), class: "num", onchange: (e: any) => { t.keepN = Math.max(1, Number(e.target.value) || 1); } }),
      twoStep(T("Διαγραφή παλαιότερων αντιγράφων", "Delete older backups"), T("Σίγουρα; Πάτα ξανά", "Sure? Click again"), async () => {
        try { t.pruneRes = await core("pruneBackups", T("Καθαρισμός…", "Cleaning up…"), state.dir, t.keepN); } catch (e: any) { t.pruneRes = { error: e.message }; }
        t.backups = null; render();
      })) : "",
    t.pruneRes && (t.pruneRes.error ? errBox(t.pruneRes.error) : h("div", { class: "msg ok" }, T(`✔ Διαγράφηκαν ${t.pruneRes.deleted} αντίγραφα (${(t.pruneRes.freedBytes / 1048576).toFixed(0)} MB). Έμειναν ${t.pruneRes.kept}.`, `✔ ${t.pruneRes.deleted} backups deleted (${(t.pruneRes.freedBytes / 1048576).toFixed(0)} MB freed). ${t.pruneRes.kept} kept.`))),
    t.restore && (t.restore.error ? errBox(t.restore.error) : h("div", { class: "msg ok" }, T(`✔ Επαναφέρθηκαν ${t.restore.restored.length} αρχεία. Η προηγούμενη κατάσταση κρατήθηκε στο `, `✔ ${t.restore.restored.length} files restored. The previous state was kept in `) + t.restore.backup))));
  }
  if (only.includes("dupdb")) {
  // 3. duplicates in the database
  const dupRun = async (out?: string) => {
    try { t.dup = await core("findDbDuplicates", T("Έλεγχος διπλών…", "Checking for duplicates…"), state.dir, t.dupKind, out); } catch (e: any) { t.dup = { error: e.message }; }
    render();
  };
  const nDel = t.dup && t.dup.list ? t.dup.list.reduce((a: number, g: any) => a + g.people.filter((p: any) => t.dupDel[p.id]).length, 0) : 0;
  const delApply = async () => {
    const ids = Object.keys(t.dupDel).filter(k => t.dupDel[Number(k)]).map(Number);
    try { t.delRes = await core("deletePeople", T("Διαγραφή ατόμων…", "Deleting people…"), state.dir, ids); t.dupDel = {}; await refreshInfoQuiet(); await dupRun(); return; } catch (e: any) { t.delRes = { error: e.message }; }
    render();
  };
  m.append(h("div", { class: "card" }, h("h3", {}, T("Διπλές εγγραφές στη βάση", "Duplicate records in the database")),
    h("p", { class: "d" }, T("Βρίσκει άτομα με ίδιο όνομα, ημερομηνία γέννησης και έθνος. Μπορείς να τσεκάρεις όποιον θέλεις να διαγραφεί (σε κάθε ομάδα πρέπει να μείνει τουλάχιστον ένας). ΠΡΟΣΟΧΗ: μετά τη διαγραφή τα staff_id των υπόλοιπων αλλάζουν και το ιστορικό καριέρας (staff_history) αδειάζει. Παίρνεται πρώτα αντίγραφο ασφαλείας.", "Finds people with the same name, date of birth and nation. Tick the ones to delete (at least one must stay in every group). NOTE: after deleting, the staff_id of everybody else changes and the career history (staff_history) is emptied. A backup is taken first.")),
    h("div", { class: "row wrap" },
      h("select", { onchange: (e: any) => { t.dupKind = e.target.value; } }, ...[["players", T("Παίκτες", "Players")], ["nonplayers", "Staff"], ["staff", T("Όλα τα άτομα", "Everyone")]].map(([v, l]) => h("option", { value: v, selected: t.dupKind === v ? "" : undefined }, l))),
      h("button", { class: "btn primary", onclick: () => dupRun() }, T("Έλεγχος", "Check")),
      t.dup && !t.dup.error && t.dup.groups > 0 && h("button", { class: "btn", onclick: async () => { const f = await cm.pickSave(T("Λίστα διπλών", "List of duplicates"), inLastDir("duplicates.xlsx"), [{ name: "XLSX", extensions: ["xlsx"] }]); if (f) { state.lastDir = dirOf(f); await dupRun(f); toast(T("Η λίστα αποθηκεύτηκε.", "The list was saved."), { label: T("Εμφάνιση αρχείου", "Show file"), fn: () => cm.show(f) }); } } }, T("Εξαγωγή σε XLSX…", "Export to XLSX…"))),
    t.dup && (t.dup.error ? errBox(t.dup.error) : h("div", {}, h("div", { class: "msg " + (t.dup.groups ? "warn" : "ok") }, t.dup.groups ? T(`Βρέθηκαν ${num(t.dup.groups)} ομάδες (${num(t.dup.people)} άτομα).`, `${num(t.dup.groups)} groups found (${num(t.dup.people)} people).`) + (t.dup.list.length > 500 ? T(" Εμφανίζονται οι 500 πρώτες ομάδες.", " The first 500 groups are shown.") : "") : T("✔ Δεν βρέθηκαν διπλές εγγραφές.", "✔ No duplicates found.")),
      t.delRes && (t.delRes.error ? errBox(t.delRes.error) : h("div", { class: "msg ok" }, T(`✔ Διαγράφηκαν ${num(t.delRes.removed)} άτομα. Αντίγραφο ασφαλείας: ${t.delRes.backup}`, `✔ ${num(t.delRes.removed)} people deleted. Backup: ${t.delRes.backup}`), undoBtn(t.delRes.backup))),
      t.dup.groups ? h("div", { class: "row wrap" },
        h("button", { class: "btn small", onclick: () => { for (const g of t.dup.list) g.people.forEach((p: any, i: number) => { t.dupDel[p.id] = i > 0; }); render(); } }, T("Επέλεξε για διαγραφή όλους εκτός από τον πρώτο κάθε ομάδας", "Select all but the first of every group")),
        h("button", { class: "btn small", onclick: () => { t.dupDel = {}; render(); } }, T("Καθαρισμός", "Clear")),
        twoStep(T(`Διαγραφή ${num(nDel)} επιλεγμένων`, `Delete ${num(nDel)} selected`), T("Σίγουρα; Πάτα ξανά", "Sure? Click again"), () => { if (nDel) void delApply(); })) : "",
      t.dup.groups ? h("div", { class: "tbl" }, h("table", {}, h("thead", {}, h("tr", {}, ...["", "#", "staff_id", T("Όνομα", "Name"), T("Γέννηση", "Born"), T("Έθνος", "Nation"), T("Σύλλογος", "Club"), T("Ρόλος", "Role"), "CA"].map(x => h("th", {}, x)))),
        h("tbody", {}, ...t.dup.list.slice(0, 500).flatMap((g: any, gi: number) => g.people.map((p: any) => h("tr", {}, h("td", {}, h("input", { type: "checkbox", checked: !!t.dupDel[p.id], onchange: (e: any) => { const on = e.target.checked; if (on && g.people.filter((q: any) => t.dupDel[q.id] && q.id !== p.id).length >= g.people.length - 1) { e.target.checked = false; return; } t.dupDel[p.id] = on; render(); } })), h("td", {}, String(gi + 1)), h("td", {}, String(p.id)), h("td", {}, p.name), h("td", {}, dmyUi(p.dob)), h("td", {}, p.nation), h("td", {}, p.club), h("td", {}, p.job), h("td", {}, String(p.ca)))))))) : ""))));
  }
  if (only.includes("similar")) {
  // 3b. similar names
  const simRun = (out?: string) => simSearch(out);
  m.append(h("div", { class: "card" }, h("h3", {}, T("Πιθανοί διπλοί με παρόμοια ονόματα", "Possible duplicates with similar names")),
    h("p", { class: "d" }, T("Ξεχωριστή αναζήτηση από το «Ίδιο όνομα και γέννηση». Βρίσκει άτομα που μοιάζουν, όχι μόνο ίδια: συνώνυμα μικρά ονόματα (Alex/Alexander, Bob/Robert), ίδιο common name, και ονόματα που διαφέρουν κατά 1-2 γράμματα (Bobrovski/Bobrovsky). Χρειάζεται έτος γέννησης κοντά (ή ίδιος σύλλογος). Είναι ΜΟΝΟ πιθανοί διπλοί, πολλοί θα είναι διαφορετικά άτομα· κοίτα προσεκτικά πριν σβήσεις. Δεν αλλάζει τίποτα μέχρι να πατήσεις διαγραφή.", "A separate search from “Same name and birth”. It finds people who look alike, not only identical: synonym first names (Alex/Alexander, Bob/Robert), the same common name, and names that differ by 1-2 letters (Bobrovski/Bobrovsky). It needs a year of birth that is close (or the same club). These are only POSSIBLE duplicates, many will be different people, so look carefully before deleting. Nothing changes until you press delete.")),
    h("div", { class: "row wrap" },
      h("select", { onchange: (e: any) => { t.simKind = e.target.value; } }, ...[["players", T("Παίκτες", "Players")], ["nonplayers", "Staff"], ["staff", T("Όλα τα άτομα", "Everyone")]].map(([v, l]) => h("option", { value: v, selected: t.simKind === v ? "" : undefined }, l))),
      h("span", { class: "d" }, T("Ανοχή έτους γέννησης ±", "Year of birth tolerance ±")),
      h("input", { type: "number", min: "0", max: "10", value: String(t.simTol), class: "num", onchange: (e: any) => { t.simTol = Math.max(0, Math.min(10, Number(e.target.value) || 0)); } }),
      h("span", { class: "d" }, T("Διαφορά γραμμάτων έως", "Letters different up to")),
      h("select", { onchange: (e: any) => { t.simDist = Number(e.target.value); } }, ...[[1, "1"], [2, "2"]].map(([v, l]) => h("option", { value: String(v), selected: t.simDist === v ? "" : undefined }, String(l)))),
      h("label", { class: "chk" }, h("input", { type: "checkbox", checked: t.simNation, onchange: (e: any) => { t.simNation = e.target.checked; } }), T("ίδιο έθνος", "same nation"))),
    h("div", { class: "row wrap" }, h("div", { class: "path" + (t.simSyn ? "" : " empty") }, t.simSyn || T("Προαιρετικό αρχείο συνωνύμων (txt): μία γραμμή = ονόματα που ταυτίζονται, χωρισμένα με κόμμα", "Optional synonyms file (txt): one line = names that mean the same, separated by commas")),
      h("button", { class: "btn", onclick: async () => { const f = await cm.pickOpen(T("Αρχείο συνωνύμων", "Synonyms file"), [{ name: "Text", extensions: ["txt"] }]); if (f) { t.simSyn = f; render(); } } }, T("Επιλογή…", "Choose…")),
      t.simSyn && h("button", { class: "btn small", onclick: () => { t.simSyn = ""; render(); } }, T("Αφαίρεση", "Remove"))),
    h("div", { class: "row wrap" },
      h("button", { class: "btn primary", onclick: () => { t.simDel = {}; t.simRes = null; void simRun(); } }, T("Αναζήτηση", "Search")),
      t.sim && !t.sim.error && t.sim.groups > 0 && h("button", { class: "btn", onclick: async () => { const f = await cm.pickSave(T("Λίστα παρόμοιων", "List of similar names"), inLastDir("similar_names.xlsx"), [{ name: "XLSX", extensions: ["xlsx"] }]); if (f) { state.lastDir = dirOf(f); await simRun(f); toast(T("Η λίστα αποθηκεύτηκε.", "The list was saved.")); } } }, T("Αποθήκευση λίστας (XLSX)", "Save list (XLSX)"))),
    t.sim && (t.sim.error ? errBox(t.sim.error) : h("div", { class: "row wrap" }, h("div", { class: "msg grow " + (t.sim.groups ? "warn" : "ok") }, t.sim.groups ? T(`Βρέθηκαν ${num(t.sim.groups)} ομάδες (${num(t.sim.people)} άτομα).`, `${num(t.sim.groups)} groups found (${num(t.sim.people)} people).`) + (t.sim.list.length > 500 ? T(" Εμφανίζονται οι πρώτες 500· η λίστα XLSX τις έχει όλες.", " The first 500 are shown; the XLSX list has all of them.") : "") : T("✔ Δεν βρέθηκαν παρόμοια ονόματα.", "✔ No similar names found.")),
      t.sim.groups ? moveHistBox() : ""))));
  if (t.sim && !t.sim.error && simSrc.groups?.length) viewDupGroups(m, simSrc);
  }
  if (only.includes("compare")) {
  // 4. compare
  const cmpRun = async (out?: string) => {
    if (!out && !t.keepRes) { t.cmpAllNew = false; t.cmpAllChanged = false; t.cmpSel = {}; t.cmpRes = null; t.cmpShown = 200; } t.keepRes = false;
    try { t.cmp = await core("compareDbs", T("Σύγκριση…", "Comparing…"), t.cmpDir, state.dir, t.cmpKind, out); } catch (e: any) { t.cmp = { error: e.message }; }
    render();
  };
  m.append(h("div", { class: "card" }, h("h3", {}, T("Σύγκριση δύο βάσεων", "Compare two databases")),
    h("p", { class: "d" }, T("Συγκρίνει μια άλλη (παλιότερη) βάση με την τρέχουσα, με βάση το staff_id: νέα άτομα, άτομα που λείπουν και αλλαγές στα στοιχεία τους.", "Compares another (older) database with the current one by staff_id: new people, people that are missing and changes in their data.")),
    h("div", { class: "row wrap" }, h("div", { class: "path" + (t.cmpDir ? "" : " empty") }, t.cmpDir || T("Δεν έχει επιλεγεί παλιότερη βάση", "No older database selected")),
      h("button", { class: "btn", onclick: async () => { const f = await cm.pickFolder(T("Φάκελος της παλιότερης βάσης", "Folder of the older database"), t.cmpDir || undefined); if (f) { t.cmpDir = f; t.cmp = null; render(); } } }, T("Επιλογή φακέλου…", "Choose folder…"))),
    h("div", { class: "row wrap" },
      h("select", { onchange: (e: any) => { t.cmpKind = e.target.value; } }, ...[["players", T("Παίκτες", "Players")], ["nonplayers", "Staff"]].map(([v, l]) => h("option", { value: v, selected: t.cmpKind === v ? "" : undefined }, l))),
      h("button", { class: "btn primary", disabled: !t.cmpDir, onclick: () => cmpRun() }, T("Σύγκριση", "Compare")),
      t.cmp && !t.cmp.error && h("button", { class: "btn", onclick: async () => { const f = await cm.pickSave(T("Αποθήκευση σύγκρισης", "Save comparison"), inLastDir("comparison.xlsx"), [{ name: "XLSX", extensions: ["xlsx"] }]); if (f) { state.lastDir = dirOf(f); await cmpRun(f); toast(T("Η σύγκριση αποθηκεύτηκε.", "The comparison was saved."), { label: T("Εμφάνιση αρχείου", "Show file"), fn: () => cm.show(f) }); } } }, T("Εξαγωγή σε XLSX…", "Export to XLSX…"))),
    t.cmp && (t.cmp.error ? errBox(t.cmp.error) : h("div", {}, h("div", { class: "grid stats" }, stat(t.cmp.added, T("νέα", "new")), stat(t.cmp.removed, T("μόνο στην παλιά", "only in older")), stat(t.cmp.changed, T("με αλλαγές", "changed")), stat(t.cmp.same, T("ίδια", "identical"))),
      cmpTable(t, cmpRun)))));
  m.append(tableCompareCard(t));
  }
  if (only.includes("templates")) {
  // 5. import templates
  const mk = (kind: string, full: boolean, label: string, mode: string) => h("button", { class: "btn", onclick: async () => {
    const f = await cm.pickSave(T("Αποθήκευση προτύπου", "Save template"), inLastDir(`template_${mode}_${kind === "players" ? "players" : "staff"}_${full ? "full" : "basic"}.xlsx`), [{ name: "XLSX", extensions: ["xlsx"] }]);
    if (!f) return;
    try { const r = await core("makeTemplate", T("Δημιουργία προτύπου…", "Creating the template…"), f, kind, full, state.dir || undefined, mode); t.tplRes = { ok: true, file: f, columns: r.columns }; } catch (e: any) { t.tplRes = { error: e.message }; }
    render();
  } }, label);
  const four = (mode: string) => h("div", { class: "row wrap" },
    mk("players", false, T("Παίκτες — βασικό", "Players — basic"), mode), mk("players", true, T("Παίκτες — πλήρες", "Players — full"), mode),
    mk("nonplayers", false, T("Staff — βασικό", "Staff — basic"), mode), mk("nonplayers", true, T("Staff — πλήρες", "Staff — full"), mode));
  m.append(h("div", { class: "card" }, h("h3", {}, T("Πρότυπα XLSX για εισαγωγή", "XLSX templates for import")),
    h("p", { class: "d" }, T("Φτιάχνει ένα άδειο αρχείο Excel με τις σωστές στήλες. Περιλαμβάνει φύλλο «Notes» με οδηγίες και επιτρεπτές τιμές, φύλλο «Jobs» και, αν έχεις επιλέξει βάση, φύλλα «Nations» και «Clubs» με τα ονόματα της βάσης σου. Το αρχείο δεν ανοίγει μόνο του.", "Creates an empty Excel file with the right columns. It has a “Notes” sheet with instructions and allowed values, a “Jobs” sheet and, if a database is selected, “Nations” and “Clubs” sheets with the names of your database. The file does not open by itself.")),
    h("h4", {}, T("Νέα άτομα (χωρίς staff_id)", "New people (no staff_id)")),
    h("p", { class: "d" }, T("Εισαγωγή → επιλογή αρχείου → «Δημιουργία νέων ατόμων».", "Import → choose the file → “Create new people”.")), four("new"),
    h("h4", {}, T("Διόρθωση υπαρχόντων (με staff_id)", "Correct existing people (with staff_id)")),
    h("p", { class: "d" }, T("Βάζεις το staff_id και μόνο τις στήλες που αλλάζουν· κενό κελί = καμία αλλαγή. Τα staff_id τα βρίσκεις από την Εξαγωγή ή τις λίστες Παίκτες/Staff.", "Enter the staff_id and only the columns you change; an empty cell = no change. You find the staff_ids with Export or in the Players/Staff lists.")), four("update"),
    t.tplRes && (t.tplRes.error ? errBox(t.tplRes.error) : h("div", { class: "msg ok" }, T(`✔ Δημιουργήθηκε (${t.tplRes.columns} στήλες): ${t.tplRes.file} `, `✔ Created (${t.tplRes.columns} columns): ${t.tplRes.file} `), h("button", { class: "btn small", onclick: () => cm.show(t.tplRes.file) }, T("Εμφάνιση αρχείου", "Show file"))))));
  }
  if (only.includes("index")) {
  // 6. index check
  const idxLabel: Record<string, [string, string]> = {
    "staff id differs from its position": ["Το staff_id δεν ταιριάζει με τη θέση της εγγραφής", "Staff id differs from its position"],
    "person without preferences": ["Άτομο χωρίς εγγραφή προτιμήσεων (V2)", "Person without a preferences record (V2)"],
    "orphan player records": ["Ορφανές εγγραφές παίκτη (δεν ανήκουν σε κανέναν)", "Orphan player records (belong to nobody)"],
    "orphan non-player records": ["Ορφανές εγγραφές staff (δεν ανήκουν σε κανέναν)", "Orphan non-player records (belong to nobody)"],
  };
  const lbl = (k: string) => { const l = idxLabel[k]; if (l) return T(l[0], l[1]); const m2 = /^(invalid|two people share one) (player|non-player|preferences)/.exec(k); if (m2) return k.startsWith("invalid") ? T(`Άκυρος δείκτης προς εγγραφή (${m2[2]})`, `Invalid pointer to a record (${m2[2]})`) : T(`Δύο άτομα μοιράζονται την ίδια εγγραφή (${m2[2]})`, `Two people share one record (${m2[2]})`); return k.includes("own index") ? T("Η εγγραφή έχει λάθος δικό της αριθμό: " + k.split(" ")[0], "The record has a wrong own number: " + k.split(" ")[0]) : k; };
  const idxRun = async () => { try { t.idx = await core("checkIndexes", T("Έλεγχος ευρετηρίων…", "Checking the indexes…"), state.dir); } catch (e: any) { t.idx = { error: e.message }; } render(); };
  m.append(h("div", { class: "card" }, h("h3", {}, T("Έλεγχος ευρετηρίων", "Index check")),
    h("p", { class: "d" }, T("Ελέγχει ότι κάθε άτομο δείχνει στη σωστή εγγραφή παίκτη, staff και προτιμήσεων, και ότι δύο άτομα δεν μοιράζονται την ίδια. Μόνο διαβάζει, δεν αλλάζει τίποτα. Οι ορφανές εγγραφές είναι άχρηστες αλλά ακίνδυνες (φεύγουν όταν διαγράφεις διπλούς). Άλλα λάθη εδώ σημαίνουν σπασμένη βάση: κράτα αντίγραφο και μην εισάγεις πάνω της.", "Checks that every person points to the right player, staff and preferences record, and that no two people share one. Read only, nothing is changed. Orphan records are useless but harmless (they disappear when you delete duplicates). Any other finding here means a damaged database: keep a copy and do not import into it.")),
    h("div", { class: "row wrap" }, h("button", { class: "btn primary", onclick: () => void idxRun() }, T("Έλεγχος", "Check"))),
    t.idx && (t.idx.error ? errBox(t.idx.error) : (() => { const keys = Object.keys(t.idx.counts); const serious = keys.filter(k => !k.startsWith("orphan"));
      return h("div", {}, h("div", { class: "msg " + (serious.length ? "bad" : "ok") }, serious.length ? T("⚠ Βρέθηκαν προβλήματα στα ευρετήρια.", "⚠ Problems found in the indexes.") : T(`✔ Τα ευρετήρια είναι σωστά (${num(t.idx.people)} άτομα, ${num(t.idx.players)} παίκτες, ${num(t.idx.nonplayers)} staff).`, `✔ The indexes are fine (${num(t.idx.people)} people, ${num(t.idx.players)} players, ${num(t.idx.nonplayers)} staff).`)),
        keys.length ? h("ul", { class: "errs" }, ...keys.map(k => h("li", {}, `${lbl(k)}: ${num(t.idx.counts[k])}` + (k.startsWith("orphan") ? "" : " — " + t.idx.examples[k].join("; "))))) : "",
        serious.length ? copyBtn(() => keys.map(k => `${k}: ${t.idx.counts[k]} (${t.idx.examples[k].join("; ")})`).join("\n")) : ""); })())));
  }
  if (only.includes("quality")) {
  // 7. quality report
  const QL: Record<string, [string, string]> = {
    no_name: ["Χωρίς κανένα όνομα", "No name at all"], stray_spaces: ["Κενά στην αρχή/τέλος ή διπλά κενά στο όνομα", "Stray spaces in a name"], no_nation: ["Χωρίς έθνος", "No nation"],
    no_dob: ["Χωρίς ημερομηνία γέννησης", "No date of birth"], yob_mismatch: ["Το year_of_birth δεν ταιριάζει με την ημερομηνία γέννησης", "year_of_birth differs from the date of birth"],
    contract_order: ["Το συμβόλαιο λήγει πριν αρχίσει", "Contract ends before it starts"], no_contract_end: ["Παίκτης σε σύλλογο χωρίς λήξη συμβολαίου", "Player at a club without a contract end"],
    ca_above_pa: ["CA μεγαλύτερο από PA", "CA above PA"], no_reputation: ["Μηδενικές φήμες (και οι τρεις)", "All three reputations are zero"], no_position: ["Καμία θέση με τιμή 10 ή πάνω", "No position rated 10 or more"],
    squad_over_50: ["Αριθμός φανέλας πάνω από 50", "Squad number above 50"], squad_twice: ["Ίδιος αριθμός φανέλας δύο φορές στον ίδιο σύλλογο", "The same squad number twice at a club"],
  };
  const qRun = async (out?: string) => { try { t.q = await core("qualityReport", T("Έλεγχος ποιότητας…", "Checking quality…"), state.dir, t.qKind, out); } catch (e: any) { t.q = { error: e.message }; } render(); };
  m.append(h("div", { class: "card" }, h("h3", {}, T("Αναφορά ποιότητας της βάσης", "Database quality report")),
    h("p", { class: "d" }, T("Ψάχνει ύποπτα δεδομένα: χωρίς έθνος ή γέννηση, CA πάνω από PA, μηδενικές φήμες, συμβόλαια ανάποδα, διπλούς αριθμούς φανέλας κ.λπ. Μόνο διαβάζει. Δεν είναι όλα λάθη (π.χ. στις παλιές βάσεις πολλά πεδία είναι άδεια), είναι ενδείξεις να κοιτάξεις. Το αρχείο XLSX έχει κάθε άτομο που βρέθηκε και τον λόγο.", "Looks for suspicious data: no nation or birth date, CA above PA, zero reputations, contracts the wrong way round, repeated squad numbers and so on. Read only. Not everything is an error (old databases leave many fields empty), these are hints to look at. The XLSX file lists every person found and the reason.")),
    h("div", { class: "row wrap" },
      h("select", { onchange: (e: any) => { t.qKind = e.target.value; } }, ...[["players", T("Παίκτες", "Players")], ["nonplayers", "Staff"]].map(([v, l]) => h("option", { value: v, selected: t.qKind === v ? "" : undefined }, l))),
      h("button", { class: "btn primary", onclick: () => void qRun() }, T("Έλεγχος", "Check")),
      t.q && !t.q.error && t.q.issues.length > 0 && h("button", { class: "btn", onclick: async () => { const f = await cm.pickSave(T("Αναφορά ποιότητας", "Quality report"), inLastDir("quality_report.xlsx"), [{ name: "XLSX", extensions: ["xlsx"] }]); if (f) { state.lastDir = dirOf(f); await qRun(f); toast(T("Η αναφορά αποθηκεύτηκε.", "The report was saved.")); } } }, T("Αποθήκευση αναφοράς (XLSX)", "Save report (XLSX)"))),
    t.q && (t.q.error ? errBox(t.q.error) : h("div", {}, h("div", { class: "msg " + (t.q.issues.length ? "warn" : "ok") }, t.q.issues.length ? T(`Ελέγχθηκαν ${num(t.q.people)} άτομα· ${num(t.q.flagged)} έχουν κάποια ένδειξη.`, `${num(t.q.people)} people checked; ${num(t.q.flagged)} have at least one finding.`) : T(`✔ Δεν βρέθηκε τίποτα ύποπτο σε ${num(t.q.people)} άτομα.`, `✔ Nothing suspicious in ${num(t.q.people)} people.`)),
      t.q.issues.length ? h("div", { class: "tbl" }, h("table", {}, h("thead", {}, h("tr", {}, ...[T("Ένδειξη", "Finding"), T("Πλήθος", "Count"), T("Παραδείγματα (staff_id όνομα)", "Examples (staff_id name)")].map(x => h("th", {}, x)))),
        h("tbody", {}, ...t.q.issues.map((q: any) => h("tr", {}, h("td", {}, T(...(QL[q.key] ?? [q.key, q.key]) as [string, string])), h("td", {}, num(q.count)), h("td", {}, q.examples.join(" · "))))))) : ""))));

  }
}
/** compare / merge of the tables that are not people: clubs, nations, competitions, stadiums, cities, officials, colours */
const TBL_NAMES: [string, string, string][] = [["clubs", "Σύλλογοι", "Clubs"], ["nations", "Έθνη", "Nations"], ["club_comps", "Διοργανώσεις συλλόγων", "Club competitions"], ["nation_comps", "Διοργανώσεις εθνικών", "National competitions"],
  ["stadiums", "Γήπεδα", "Stadiums"], ["cities", "Πόλεις", "Cities"], ["officials", "Διαιτητές", "Officials"], ["colours", "Χρώματα", "Colours"]];
function tableCompareCard(t: any): HTMLElement {
  t.tblName ??= "clubs"; t.tblSel ??= new Set<string>(); t.tblShown ??= 200; t.tblFilter ??= ""; t.tblStatus ??= "CHANGED";
  const run = async () => {
    t.tblSel = new Set<string>(); t.tblShown = 200; t.tblMsg = null;
    try { t.tbl = await core("compareTable", T("Σύγκριση πίνακα…", "Comparing the table…"), t.cmpDir, state.dir, t.tblName); } catch (e: any) { t.tbl = { error: e.message }; }
    render();
  };
  const merge = async (keys: string[] | "all-changed") => {
    try {
      const r = await core("mergeTable", T("Εφαρμογή στην τρέχουσα βάση…", "Applying to the current database…"), t.cmpDir, state.dir, t.tblName, keys);
      t.tblMsg = { ok: true, ...r };
      logged("compare", `Table merge (${t.tblName}): ${r.updated} rows, ${r.fields} values`, r.backup); refreshUndo();
      if (r.updated) { state.info = await core("dbInfo", null, state.dir); resetAfterPeopleChange(); }
      t.tbl = await core("compareTable", null, t.cmpDir, state.dir, t.tblName); t.tblSel = new Set<string>();
    } catch (e: any) { t.tblMsg = { error: e.message }; }
    render();
  };
  const tb = t.tbl;
  const rows: any[] = tb && !tb.error ? tb.rows : [], q = String(t.tblFilter).trim().toLowerCase();
  const list = rows.filter(r => (!t.tblStatus || r.status === t.tblStatus) && (!q || r.name.toLowerCase().includes(q) || r.diffs.some((d: any) => d.field.includes(q) || d.a.toLowerCase().includes(q))));
  const shown = list.slice(0, t.tblShown), nSel = [...t.tblSel].filter((k: string) => rows.some(r => r.key === k && r.status === "CHANGED")).length;
  const st = (x: string) => x === "CHANGED" ? T("Αλλαγμένο", "Changed") : x === "ONLY IN FIRST" ? T("Μόνο στην άλλη βάση", "Only in the other database") : T("Μόνο στην τρέχουσα", "Only in the current one");
  return h("div", { class: "card" }, h("h3", {}, T("Σύγκριση και συγχώνευση πινάκων", "Compare and merge tables")),
    h("p", { class: "d" }, T("Συγκρίνει τους πίνακες που δεν είναι άτομα (σύλλογοι, έθνη, διοργανώσεις, γήπεδα, πόλεις, διαιτητές, χρώματα) της βάσης που διάλεξες παραπάνω με την τρέχουσα, ανά γραμμή (με το όνομα). Κάθε σύνδεση φαίνεται με το όνομα αυτού που δείχνει. Η συγχώνευση περνά τις τιμές της άλλης βάσης στις γραμμές που υπάρχουν και στις δύο, με ένα αντίγραφο ασφαλείας· γραμμές που υπάρχουν μόνο στην άλλη βάση δεν προστίθενται (ένας νέος σύλλογος ή έθνος θέλει άτομα και ιστορικό από τις δικές του οθόνες). Σύλλογος που θα έβγαζε κατηγορία κάτω από τον σταθερό αριθμό ομάδων του παιχνιδιού δεν αλλάζει κατηγορία και αναφέρεται.",
      "Compares the tables that are not people (clubs, nations, competitions, stadiums, cities, officials, colours) of the database chosen above with the current one, row by row (by name). A link shows the name of what it points to. Merge brings the values of the other database into the rows that exist in both, with one backup; rows that exist only in the other database are not added (a new club or nation needs people and history that the editor's own screens make). A club that would take a division below the game's fixed club count keeps its division and is listed.")),
    h("div", { class: "row wrap" },
      h("select", { onchange: (e: any) => { t.tblName = e.target.value; t.tbl = null; render(); } }, ...TBL_NAMES.map(([v, el, en]) => h("option", { value: v, selected: t.tblName === v ? "" : undefined }, T(el, en)))),
      h("button", { class: "btn primary", disabled: !t.cmpDir, onclick: () => void run() }, T("Σύγκριση πίνακα", "Compare the table"))),
    t.tblMsg && (t.tblMsg.error ? errBox(t.tblMsg.error) : h("div", { class: "msg ok" }, T(`✔ Ενημερώθηκαν ${t.tblMsg.updated} γραμμές (${t.tblMsg.fields} τιμές). Αντίγραφο: ${t.tblMsg.backup}`, `✔ ${t.tblMsg.updated} rows updated (${t.tblMsg.fields} values). Backup: ${t.tblMsg.backup}`),
      ...(t.tblMsg.skipped?.length ? [h("details", {}, h("summary", { class: "small" }, T(`Δεν άλλαξαν (${t.tblMsg.skipped.length})`, `Left as they were (${t.tblMsg.skipped.length})`)), h("ul", { class: "errs" }, ...t.tblMsg.skipped.slice(0, 100).map((x: string) => h("li", {}, x))))] : []))),
    tb && (tb.error ? errBox(tb.error) : h("div", {},
      h("div", { class: "grid stats" }, stat(tb.changed, T("με αλλαγές", "changed")), stat(tb.onlyA, T("μόνο στην άλλη", "only in the other")), stat(tb.onlyB, T("μόνο στην τρέχουσα", "only in the current")), stat(tb.same, T("ίδια", "identical"))),
      h("div", { class: "row wrap" },
        h("select", { onchange: (e: any) => { t.tblStatus = e.target.value; t.tblShown = 200; render(); } }, ...[["CHANGED", st("CHANGED")], ["ONLY IN FIRST", st("ONLY IN FIRST")], ["ONLY IN CURRENT", st("ONLY IN CURRENT")], ["", T("Όλα", "All")]].map(([v, l]) => h("option", { value: v, selected: t.tblStatus === v ? "" : undefined }, l))),
        h("input", { type: "text", class: "grow", value: t.tblFilter, placeholder: T("Φίλτρο ονόματος ή τιμής…", "Filter by name or value…"), onchange: (e: any) => { t.tblFilter = e.target.value; t.tblShown = 200; render(); } }),
        h("button", { class: "btn small", onclick: () => { for (const r of rows) if (r.status === "CHANGED") t.tblSel.add(r.key); render(); } }, T(`Επιλογή όλων των αλλαγμένων (${tb.changed})`, `Tick all changed (${tb.changed})`)),
        h("button", { class: "btn small", onclick: () => { t.tblSel = new Set(); render(); } }, T("Καθαρισμός", "Clear")),
        twoStep(T(`Εφαρμογή ${nSel} επιλεγμένων`, `Apply ${nSel} ticked`), T("Σίγουρα; Πάτα ξανά", "Sure? Click again"), () => { if (nSel) void merge([...t.tblSel]); }),
        twoStep(T(`Εφαρμογή όλων των αλλαγμένων (${tb.changed})`, `Apply all changed (${tb.changed})`), T("Σίγουρα; Πάτα ξανά", "Sure? Click again"), () => { if (tb.changed) void merge("all-changed"); })),
      shown.length ? h("div", { class: "tbl" }, h("table", {}, h("thead", {}, h("tr", {}, ...["", T("Όνομα", "Name"), T("Κατάσταση", "Status"), T("Τιμές: άλλη βάση | τρέχουσα", "Values: other | current")].map(x => h("th", {}, x)))),
        h("tbody", {}, ...shown.map((r: any) => h("tr", {}, h("td", {}, r.status === "CHANGED" ? h("input", { type: "checkbox", checked: t.tblSel.has(r.key), onchange: (e: any) => { e.target.checked ? t.tblSel.add(r.key) : t.tblSel.delete(r.key); render(); } }) : ""),
          h("td", {}, r.name), h("td", {}, st(r.status)), h("td", {}, r.diffs.map((d: any) => `${d.field}: ${d.a} | ${d.b}`).join("; ")))))))
        : h("div", { class: "d" }, T("Καμία γραμμή.", "No rows.")),
      list.length > shown.length ? h("div", { class: "row wrap" }, h("span", { class: "d" }, `${num(shown.length)} / ${num(list.length)}`), h("button", { class: "btn small", onclick: () => { t.tblShown += 300; render(); } }, T("Εμφάνιση περισσότερων", "Show more"))) : "")));
}
/** list of differences with check boxes: the ticked ones can be brought from the other database into the current one */
function cmpTable(t: any, rerun: (out?: string) => Promise<void>): HTMLElement {
  const all: any[] = t.cmp.list, usable = (x: any) => x.status === "CHANGED" || x.status === "ONLY IN FIRST";
  const q = t.cmpFilter.trim().toLowerCase();
  const byStatus = t.cmpStatus ? all.filter(x => x.status === t.cmpStatus) : all;
  const list = q ? byStatus.filter(x => x.name.toLowerCase().includes(q) || String(x.id) === q || x.summary.toLowerCase().includes(q)) : byStatus;
  const shown = list.slice(0, t.cmpShown), nSel0 = all.filter(x => t.cmpSel[x.id] && usable(x)).length;
  const nNewListed = all.filter(x => x.status === "ONLY IN FIRST").length, nChgListed = all.filter(x => x.status === "CHANGED").length;
  const nSel = nSel0 + (t.cmpAllNew ? Math.max(0, t.cmp.removed - all.filter(x => x.status === "ONLY IN FIRST" && t.cmpSel[x.id]).length) : 0) + (t.cmpAllChanged ? Math.max(0, t.cmp.changed - all.filter(x => x.status === "CHANGED" && t.cmpSel[x.id]).length) : 0);
  const pick = (f: (x: any) => boolean, on: boolean) => { for (const x of all) if (usable(x) && f(x)) t.cmpSel[x.id] = on; render(); };
  const stName = (st: string) => st === "CHANGED" ? T("Αλλαγμένος", "Changed") : st === "ONLY IN FIRST" ? T("Μόνο στην άλλη βάση", "Only in the other database") : T("Μόνο στην τρέχουσα", "Only in the current one");
  const doApply = async () => {
    const ids = all.filter(x => t.cmpSel[x.id] && usable(x)).map(x => x.id);
    try { t.cmpRes = await core("applyCompare", T("Εφαρμογή επιλεγμένων αλλαγών…", "Applying the selected changes…"), t.cmpDir, state.dir, t.cmpKind, ids, t.cmpFix, t.cmpAllNew, t.cmpAllChanged); if (t.cmpRes && !t.cmpRes.errors?.length) { resetAfterPeopleChange(); refreshUndo(); } if (t.cmpRes && !t.cmpRes.errors?.length) logged("compare", `Brought ${t.cmpRes.updated} changed and ${t.cmpRes.created} new ${t.cmpKind} from ${t.cmpDir}`, t.cmpRes.backup); await refreshInfoQuiet(); if (!t.cmpRes.errors.length) { t.cmpSel = {}; t.cmpAllNew = false; t.cmpAllChanged = false; t.keepRes = true; await rerun(); return; } } catch (e: any) { t.cmpRes = { errors: [e.message], updated: 0, created: 0 }; }
    render();
  };
  return h("div", {},
    h("p", { class: "d" }, T("Τσέκαρε ποιες διαφορές θέλεις να περάσουν από την άλλη βάση στην τρέχουσα: οι «Αλλαγμένοι» παίρνουν τις τιμές της άλλης βάσης, οι «Μόνο στην άλλη βάση» προστίθενται ως νέα άτομα. Πριν από την εγγραφή γίνονται όλοι οι έλεγχοι και κρατιέται αντίγραφο ασφαλείας.", "Tick the differences that should move from the other database into the current one: “Changed” people get the other database's values, “Only in the other database” people are added as new people. All checks run and a backup is taken before anything is written.")),
    h("label", { class: "chk" }, h("input", { type: "checkbox", checked: t.cmpFix, onchange: (e: any) => { t.cmpFix = e.target.checked; } }), " " + T("Αυτόματη διόρθωση: παράλειψη άκυρων τιμών και γραμμών, και όχι αλλαγή συλλόγου/ρόλου όπου δεν υπάρχει θέση", "Auto-fix: skip invalid values and rows, and leave club/job unchanged where there is no free place")),
    h("div", { class: "row wrap" },
      h("button", { class: "btn small", onclick: () => { t.cmpAllChanged = true; pick(x => x.status === "CHANGED", true); } }, T(`Όλοι οι αλλαγμένοι (${num(t.cmp.changed)})`, `All changed (${num(t.cmp.changed)})`)),
      h("button", { class: "btn small", onclick: () => { t.cmpAllNew = true; pick(x => x.status === "ONLY IN FIRST", true); } }, T(`Όλοι οι «μόνο στην άλλη» (${num(t.cmp.removed)})`, `All “only in the other” (${num(t.cmp.removed)})`)),
      h("button", { class: "btn small", onclick: () => { t.cmpAllNew = false; t.cmpAllChanged = false; pick(() => true, false); } }, T("Καθαρισμός επιλογής", "Clear selection")),
      h("select", { onchange: (e: any) => { t.cmpStatus = e.target.value; t.cmpShown = 200; render(); } }, ...[["", T("Όλες οι διαφορές", "All differences")], ["ONLY IN FIRST", T("Μόνο στην άλλη βάση", "Only in the other database")], ["ADDED", T("Μόνο στην τρέχουσα", "Only in the current one")], ["CHANGED", T("Αλλαγές σε υπάρχοντες", "Changes to existing people")]].map(([v, l]) => h("option", { value: v, selected: t.cmpStatus === v ? "" : undefined }, l))),
      h("input", { type: "text", class: "grow", value: t.cmpFilter, placeholder: T("Φίλτρο ονόματος, αριθμού ή τιμής…", "Filter by name, number or value…"), onchange: (e: any) => { t.cmpFilter = e.target.value; t.cmpShown = 200; render(); } }),
      twoStep(T(`Εφαρμογή ${nSel} επιλεγμένων στην τρέχουσα βάση`, `Apply ${nSel} selected to the current database`), T("Σίγουρα; Πάτα ξανά", "Sure? Click again"), () => { if (nSel) void doApply(); })),
    t.cmpRes && (t.cmpRes.errors.length ? h("div", { class: "msg bad" }, T("ΤΙΠΟΤΑ δεν γράφτηκε:", "NOTHING was written:"), " ", copyBtn(() => t.cmpRes.errors.slice(0, 200).join("\n")), h("ul", { class: "errs" }, ...t.cmpRes.errors.slice(0, 30).map((e: string) => h("li", {}, e)))) :
      h("div", { class: "msg ok" }, T(`✔ Ενημερώθηκαν ${t.cmpRes.updated}, προστέθηκαν ${t.cmpRes.created}. Αντίγραφο ασφαλείας: ${t.cmpRes.backup}`, `✔ ${t.cmpRes.updated} updated, ${t.cmpRes.created} added. Backup: ${t.cmpRes.backup}`), ...((t.cmpRes.skipped || []).length ? [h("div", {}, T(`Παραλείφθηκαν ${t.cmpRes.skipped.length} (λάθος τιμές / πλήρη ρόστερ):`, `${t.cmpRes.skipped.length} skipped (invalid values / full rosters):`)), h("ul", { class: "errs" }, ...t.cmpRes.skipped.slice(0, 30).map((e: string) => h("li", {}, e)))] : []))),
    shown.length ? h("div", { class: "tbl" }, h("table", {}, h("thead", {}, h("tr", {}, ...["", "staff_id", T("Όνομα", "Name"), T("Κατάσταση", "Status"), T("Αλλαγές", "Details")].map(x => h("th", {}, x)))),
      h("tbody", {}, ...shown.map((x: any) => h("tr", {}, h("td", {}, usable(x) ? h("input", { type: "checkbox", checked: !!t.cmpSel[x.id], onchange: (e: any) => { t.cmpSel[x.id] = e.target.checked; render(); } }) : ""), h("td", {}, String(x.id)), h("td", {}, x.name), h("td", {}, stName(x.status)), h("td", {}, x.summary)))))) : "",
    list.length > shown.length ? h("div", { class: "row wrap" }, h("span", { class: "d" }, `${num(shown.length)} / ${num(list.length)}`), h("button", { class: "btn small", onclick: () => { t.cmpShown += 300; render(); } }, T("Εμφάνιση περισσότερων", "Show more"))) : "");
}
function dmyUi(v: string): string { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v); return m ? `${m[3]}/${m[2]}/${m[1]}` : v; }

