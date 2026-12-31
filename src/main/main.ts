import { app, BrowserWindow, dialog, ipcMain, shell, Menu, nativeImage } from "electron";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import { Worker } from "worker_threads";
import { WRITERS, OTHER_WRITERS } from "../core/history";

let win: BrowserWindow | null = null;
let closeAnyway = false;

// ---------------------------------------------------------------- menu bar
// Built here, in the language that the page reports (menu:state); every item sends an action to the page.
interface MenuState { lang: "el" | "en"; recent: string[]; undo: string; redo: string; tips: boolean; theme: "light" | "dark" }
let menuState: MenuState = { lang: "en", recent: [], undo: "", redo: "", tips: true, theme: "light" };
const send = (action: string) => { if (win && !win.isDestroyed()) win.webContents.send("menu", action); };
const EL: Record<string, string> = {
  "&File": "&Αρχείο", "&New Database…": "&Νέα Βάση…", "&Open Database…": "Ά&νοιγμα Βάσης…", "Open &Recent": "&Πρόσφατες Βάσεις", "No Recent Databases": "Καμία Πρόσφατη Βάση", "&Save Changes": "Απο&θήκευση Αλλαγών", "Save Database &As…": "Αποθήκευση Βάσης &Ως…", "&Reload": "&Ξαναφόρτωμα", "Show Database &Folder": "Άνοιγμα &Φακέλου Βάσης", "E&xit": "Έ&ξοδος", "&Home": "Αρ&χική Σελίδα", "&Copy The Game…": "Αντιγραφή &Του Παιχνιδιού…", "&Game World": "&Κόσμος Του Παιχνιδιού", "&What Do You Want To Do?": "&Τι Θέλεις Να Κάνεις;", "Show &Tips": "Εμφάνιση &Οδηγιών",
  "&Edit": "&Επεξεργασία", "&Undo": "&Αναίρεση", "R&edo": "&Επανάληψη", "Restore &Backup…": "Επαναφορά Α&ντιγράφου…", "&New Item…": "&Νέα Εγγραφή…", "&Delete Item…": "&Διαγραφή…", "Change &Many People…": "Αλλαγή &Πολλών Ατόμων…", "&Copy Attributes": "Αντιγραφή &Χαρακτηριστικών", "&Paste Attributes…": "Επι&κόλληση Χαρακτηριστικών…", "&Rename Nation…": "Μετονομασία &Χώρας…",
  "&Search": "Α&ναζήτηση", "&Find": "&Εύρεση", "Fi&lter": "&Φίλτρα", "&More Conditions…": "Περισσότερες &Συνθήκες…", "&Clear Filter": "&Καθαρισμός Φίλτρων", "&Back": "&Πίσω", "F&orward": "&Μπροστά",
  "&Tools": "Ε&ργαλεία", "&Leagues…": "&Λίγκες…", "&Swap League Or Nation…": "Αντα&λλαγή Λίγκας Ή Χώρας…", "&Time Machine…": "&Μηχανή Του Χρόνου…", "CM &Players And Staff Pool…": "&Παίκτες Και Προσωπικό Όλων Των Εποχών…", "League Si&zes…": "&Μεγέθη Πρωταθλημάτων…", "P&romotion And Relegation…": "Άνοδος &Και Υποβιβασμός…", "C&ups…": "Κύπελ&λα…", "Points For A &Win…": "&Βαθμοί Για Τη Νίκη…", "&Old Nations…": "Παλιές &Χώρες…", "&Clubs Without A Nation…": "&Ομάδες Χωρίς Χώρα…", "Import &History…": "Εισαγωγή &Ιστορικού…", "Move &Dates…": "&Μετακίνηση Ημερομηνιών…", "&Fill Clubs With People…": "&Γέμισμα Ομάδων Με Άτομα…", "Generate &Players…": "Δημιουργία &Παικτών…", "Generate &Staff…": "Δημιουργία Π&ροσωπικού…", "&Import From Excel / CSV…": "&Εισαγωγή Από Excel / CSV…", "&Make Import File…": "Έτοιμο Αρχείο Για Εισα&γωγή…", "E&xport List…": "Ε&ξαγωγή Λίστας…", "Make &Game Exe…": "Δημιουργία E&xe Παιχνιδιού…", "&Validate Database…": "Έλε&γχος Βάσης…",
  "&View": "&Προβολή", "&Next Tab": "&Επόμενη Καρτέλα", "&Previous Tab": "&Προηγούμενη Καρτέλα", "Zoom &In": "&Μεγέθυνση", "Zoom &Out": "&Σμίκρυνση", "&Actual Size": "&Κανονικό Μέγεθος", "&Light Theme": "Ανοι&χτό Θέμα", "&Dark Theme": "Σκού&ρο Θέμα", "&Language": "&Γλώσσα",
  "&Help": "&Βοήθεια", "&Keyboard Shortcuts": "&Συντομεύσεις Πληκτρολογίου", "&About CM Database Builder": "&Σχετικά Με Το CM Database Builder",
  "Create A &Game…": "Δημιουργία &Παιχνιδιού…", "E&xcel Import And Export": "E&xcel: Εισαγωγή Και Εξαγωγή", "&Import With More Options…": "&Εισαγωγή Με Περισσότερες Επιλογές…", "Exp&ort This List…": "Εξαγωγή Αυτής Της &Λίστας…", "Check A&nd Fix": "Έλεγχος Και &Διόρθωση",
  "Staff": "Άτομα", "Clubs": "Ομάδες", "Nations": "Χώρες", "Stadiums": "Γήπεδα", "Cities": "Πόλεις", "Continents": "Ήπειροι", "Staff Competitions": "Βραβεία", "Club Competitions": "Διοργανώσεις Ομάδων", "International Competitions": "Διεθνείς Διοργανώσεις", "Referees": "Διαιτητές", "Colours": "Χρώματα", "First Names": "Μικρά Ονόματα", "Second Names": "Επώνυμα", "Common Names": "Γνωστά Ονόματα", "Configuration Files": "Αρχεία Ρυθμίσεων", "Weather": "Καιρός",
};
function buildMenu(): void {
  const L = (s: string) => (menuState.lang === "el" ? EL[s] ?? s : s), sep: Electron.MenuItemConstructorOptions = { type: "separator" };
  const it = (label: string, action: string, accelerator?: string, o: Electron.MenuItemConstructorOptions = {}): Electron.MenuItemConstructorOptions => ({ label: L(label), accelerator, click: () => send(action), ...o });
  const own = { registerAccelerator: false };   // these keys also have a meaning inside a text box: the page decides
  const tabs: [string, string, string][] = [["Staff", "staff", "1"], ["Clubs", "clubs", "2"], ["Nations", "nation", "3"], ["Stadiums", "stadia", "4"], ["Cities", "cities", "5"], ["Continents", "cont", "6"], ["Staff Competitions", "stcmp", "7"], ["Club Competitions", "clcmp", "8"], ["International Competitions", "intcmp", "9"], ["Referees", "refs", "0"], ["Colours", "colour", "A"], ["First Names", "first", "B"], ["Second Names", "second", "C"], ["Common Names", "cmn", "D"], ["Configuration Files", "cfg", "E"], ["Weather", "weath", "F"]];
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: L("&File"), submenu: [
      it("&Home", "home", "F1"), it("Create A &Game…", "nx:make", "CmdOrCtrl+G"), sep, it("&New Database…", "new", "CmdOrCtrl+N"), it("&Open Database…", "open", "CmdOrCtrl+O"),
      { label: L("Open &Recent"), submenu: menuState.recent.length ? menuState.recent.map(r => ({ label: r.replace(/&/g, "&&"), click: () => send("recent:" + r) })) : [{ label: L("No Recent Databases"), enabled: false }] },
      sep, it("&Save Changes", "save", "CmdOrCtrl+S"), it("Save Database &As…", "saveAs", "CmdOrCtrl+Shift+S"), it("&Copy The Game…", "copyGame"), sep, it("&Reload", "reload", "F5"), it("Show Database &Folder", "openFolder"), sep,
      { label: L("E&xit"), click: () => { if (win && !win.isDestroyed()) win.close(); } } ] },
    { label: L("&Edit"), submenu: [
      { ...it("&Undo", "undo", "CmdOrCtrl+Z", own), label: L("&Undo") + (menuState.undo ? ": " + menuState.undo.replace(/&/g, "&&").slice(0, 60) : ""), enabled: !!menuState.undo }, { ...it("R&edo", "redo", "CmdOrCtrl+Y", own), label: L("R&edo") + (menuState.redo ? ": " + menuState.redo.replace(/&/g, "&&").slice(0, 60) : ""), enabled: !!menuState.redo }, it("Restore &Backup…", "restore"), sep,
      it("&New Item…", "newItem", "CmdOrCtrl+Shift+N"), it("&Delete Item…", "deleteItem", "Delete", own), sep, it("Change &Many People…", "bulk", "CmdOrCtrl+M"), it("&Copy Attributes", "copyAttr", "CmdOrCtrl+Shift+C"), it("&Paste Attributes…", "pasteAttr", "CmdOrCtrl+Shift+V"), sep, it("&Rename Nation…", "renameNation") ] },
    { label: L("&Search"), submenu: [it("&Find", "find", "CmdOrCtrl+F"), it("Fi&lter", "filter", "CmdOrCtrl+L"), it("&More Conditions…", "conditions", "CmdOrCtrl+Shift+F"), it("&Clear Filter", "resetFilter", "CmdOrCtrl+Q"), sep, it("&Back", "back", "Alt+Left"), it("F&orward", "forward", "Alt+Right")] },
    { label: L("&Tools"), submenu: [it("&Leagues…", "leagues", "F6"), sep, it("&Fill Clubs With People…", "fill"), it("Generate &Players…", "genPlayers"), it("Generate &Staff…", "genStaff"), sep, it("E&xcel Import And Export", "nx:excel", "CmdOrCtrl+E"), it("&Import With More Options…", "import", "CmdOrCtrl+I"), it("Import &History…", "importHistory"), it("&Make Import File…", "template"), it("Exp&ort This List…", "export"), sep, it("Check A&nd Fix", "nx:fix", "F7"), it("Make &Game Exe…", "newExe", "F9")] },
    { label: L("&Game World"), submenu: [it("&Swap League Or Nation…", "swap"), it("League Si&zes…", "leagueSizes"), it("P&romotion And Relegation…", "promotion"), it("Points For A &Win…", "points"), it("C&ups…", "cups"), sep, it("&Time Machine…", "timeMachine"), it("CM &Players And Staff Pool…", "pool"), it("&Old Nations…", "oldNations"), it("&Clubs Without A Nation…", "oldClubs"), it("Move &Dates…", "moveDates")] },
    { label: L("&View"), submenu: [it("&Next Tab", "nextTab", "Ctrl+Tab"), it("&Previous Tab", "prevTab", "Ctrl+Shift+Tab"), sep, ...tabs.map(([l, id, k]) => it(l, "tab:" + id, "Ctrl+Alt+" + k)), sep, { role: "zoomIn", label: L("Zoom &In") }, { role: "zoomOut", label: L("Zoom &Out") }, { role: "resetZoom", label: L("&Actual Size") }, sep,
      { label: L("&Light Theme"), type: "radio", checked: menuState.theme === "light", click: () => send("theme:light") }, { label: L("&Dark Theme"), type: "radio", checked: menuState.theme === "dark", click: () => send("theme:dark") }, sep,
      { label: L("&Language"), submenu: [{ label: "English", type: "radio", checked: menuState.lang === "en", click: () => send("lang:en") }, { label: "Ελληνικά", type: "radio", checked: menuState.lang === "el", click: () => send("lang:el") }] }] },
    { label: L("&Help"), submenu: [it("&What Do You Want To Do?", "home"), { label: L("Show &Tips"), type: "checkbox", checked: menuState.tips, click: () => send("tips") }, sep, it("&Keyboard Shortcuts", "keys"), it("&About CM Database Builder", "about")] },
  ]));
}

// Settings (language, theme, options) and the log file live in %APPDATA%\CM Database Builder (Roaming), also for the
// portable exe (electron-builder sets PORTABLE_EXECUTABLE_DIR to its folder). The first time, the settings of an
// earlier version are copied over: from "CM Database Builder Data" next to the portable exe (3.0.6 to 3.0.12) or from
// %APPDATA%\cm-database-tool (3.0.5 and before). The old folders are left as they are.
const PORTABLE_DIR = process.env.PORTABLE_EXECUTABLE_DIR;
{
  const data = path.join(app.getPath("appData"), "CM Database Builder");
  try {
    if (!fs.existsSync(path.join(data, "Local Storage"))) {
      const olds = [PORTABLE_DIR ? path.join(PORTABLE_DIR, "CM Database Builder Data") : "", path.join(app.getPath("appData"), "cm-database-builder")].filter(Boolean);
      for (const old of olds) {
        const ls = path.join(old, "Local Storage");
        if (!fs.existsSync(ls)) continue;
        fs.mkdirSync(data, { recursive: true });
        try { fs.cpSync(ls, path.join(data, "Local Storage"), { recursive: true }); } catch { /* ignore */ }
        for (const f of ["CM Database Builder.log", "CM Database Builder.log.old"]) try { if (fs.existsSync(path.join(old, f))) fs.copyFileSync(path.join(old, f), path.join(data, f)); } catch { /* ignore */ }
        break;
      }
    }
    app.setPath("userData", data);
  } catch { /* keep Electron's default */ }
}

// The page keeps the theme (localStorage); this file only tells the next start which colour the empty window has.
const BACK = { light: "#f3f5f8", dark: "#121826" };
const themeFile = () => path.join(app.getPath("userData"), "theme.txt");
const themeOf = (t: unknown) => (t === "dark" ? "dark" as const : "light" as const);
function readTheme(): "light" | "dark" { try { return themeOf(fs.readFileSync(themeFile(), "utf8").trim()); } catch { return "light"; } }

function createWindow(): void {
  menuState.theme = readTheme();
  win = new BrowserWindow({
    width: 1280, height: 840, minWidth: 1000, minHeight: 640, backgroundColor: BACK[menuState.theme], title: "CM Database Builder",
    icon: nativeImage.createFromPath(path.join(__dirname, "..", "renderer", "icon.png")),
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  // the page answers a close (unsaved changes, names that wait for the exe, a write that still runs) in the app's own style; when it does not
  // answer at all, a second try closes the window
  let asked = 0;
  win.on("close", e => {
    if (closeAnyway || !win || win.webContents.isCrashed()) return;
    if (asked && Date.now() - asked > 5000 && !writing) return;
    e.preventDefault(); if (!asked) asked = Date.now();
    win.webContents.send("closing", writing > 0);
  });
  ipcMain.removeAllListeners("close:answer");
  ipcMain.on("close:answer", (_e, yes: boolean) => { asked = 0; if (yes && win && !win.isDestroyed()) { closeAnyway = true; win.close(); } });
  buildMenu();
  void win.loadFile(path.join(__dirname, "..", "renderer", "index.html"));
  win.webContents.on("will-navigate", e => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  if (process.env.CMB_SHOT) win.webContents.on("console-message", (_e, _l, m) => { console.log("PAGE:", m); const k = /^SHOT:(\S+)/.exec(String(m)); if (k) void win!.webContents.capturePage().then(i => fs.writeFileSync(process.env.CMB_SHOT!.replace(/\.png$/, "") + "." + k[1] + ".png", i.toPNG())); });
  if (process.env.CMB_SHOT) win.webContents.on("did-finish-load", () => setTimeout(async () => { if (process.env.CMB_JS) { await win!.webContents.executeJavaScript(fs.readFileSync(process.env.CMB_JS, "utf8")); await new Promise(r => setTimeout(r, 6000)); } fs.writeFileSync(process.env.CMB_SHOT!, (await win!.webContents.capturePage()).toPNG()); app.exit(0); }, 5000));
  if (process.env.CM_DEVTOOLS) win.webContents.openDevTools({ mode: "detach" });
}

// Log file: every call to the core with its time, the progress and the trace lines of writes. Kept in the
// settings folder ("CM Database Builder Data" next to the portable exe), at most ~2 MB (then the older half is .old).
let logPath = "";
function log(line: string): void {
  try {
    if (!logPath) logPath = path.join(app.getPath("userData"), "CM Database Builder.log");
    if (!line) return;
    const d = new Date(), z = (n: number, w = 2) => String(n).padStart(w, "0");
    fs.appendFileSync(logPath, `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())}.${z(d.getMilliseconds(), 3)} ${line}\r\n`);
    if (fs.statSync(logPath).size > 2 * 1024 * 1024) fs.renameSync(logPath, logPath + ".old");
  } catch { /* no log then */ }
}

let kept: { w: Worker; sig: string; timer: NodeJS.Timeout } | null = null;
function dropKept(): void { if (kept) { clearTimeout(kept.timer); void kept.w.terminate(); kept = null; } }

/** one request to a worker: resolves with its answer, forwards progress to the window */
function ask(w: Worker, first: { fn: string; args: unknown[]; label: string }): Promise<any> {
  return new Promise(resolve => {
    let done = false, lastMsg = Date.now();
    const t0 = Date.now();
    // every 15 s while the worker runs: proves in the log that the window's process is alive
    const beat = setInterval(() => log(`  still running after ${Math.round((Date.now() - t0) / 1000)} s, last message from the worker ${Math.round((Date.now() - lastMsg) / 1000)} s ago`), 15000);
    const finish = (m: any) => { if (done) return; done = true; clearInterval(beat); w.off("message", onMsg); w.off("error", onErr); w.off("exit", onExit); resolve(m); };
    const onMsg = (m: any) => {
      lastMsg = Date.now();
      if (m && m.trace) { log("  " + m.trace); return; }
      if (m && m.progress) { log(`  progress ${m.progress.stage} ${m.progress.done}/${m.progress.total}`); win?.webContents.send("core:progress", m.progress); return; }
      finish(m);
    };
    const onErr = (e: any) => { log("  worker error: " + String(e?.stack ?? e?.message ?? e)); finish({ ok: false, error: String(e?.message ?? e), kind: "Error" }); };
    const onExit = (code: number) => { log(`  worker stopped (code ${code})`); finish({ ok: false, error: `internal worker stopped (code ${code})`, kind: "Error" }); };
    w.on("message", onMsg); w.on("error", onErr); w.on("exit", onExit);
    w.postMessage(first);
  });
}
const sigOf = (args: unknown[]) => JSON.stringify(args.slice(0, 4));

// calls that write: while one runs the window does not close
const isWriter = (fn: string, args: unknown[]) => (fn in WRITERS && !(/^(import(File|People|World)|nxBring)$/.test(fn) && args[4] !== true)) || OTHER_WRITERS.has(fn);
// calls that take long or need a lot of memory get a worker of their own, as every write does; the rest share one that stays, with the lists in its memory
const OWN_WORKER = new Set(["importFile", "nxBring", "nxOldGame", "importPeople", "importWorld", "nxExport", "exportTable", "exportWorld", "nxPreflight", "nxSourceCheck", "nxGameCheck", "nxYearPreview", "nxPatchList", "adaptPlan", "compareDbs", "findSimilarPeople", "qualityReport", "exportAnnotated", "edValidate", "edLoadChecks", "previewHistory", "previewOldNations", "previewTimeMachine"]);
let writing = 0, reader: Worker | null = null, readerQueue: Promise<unknown> = Promise.resolve();
/** 1: the user pressed Cancel. Only the work that was started with a panel of its own can be stopped */
const stopFlag = new SharedArrayBuffer(4), stopView = new Int32Array(stopFlag);
const newWorker = (keep: boolean) => new Worker(path.join(__dirname, "worker.js"), { workerData: { keep, logPath, stop: stopFlag }, resourceLimits: { maxOldGenerationSizeMb: 6144 } });
// the CM Players And Staff Pool has a worker of its own: it is started when the page of the pool opens and ended with it, so the pool takes no memory at other times
let poolWorker: Worker | null = null, poolQueue: Promise<unknown> = Promise.resolve();
const POOL_WRITES = new Set(["poolSave", "poolRemove", "poolJoin", "poolSplit", "poolCut", "poolApart", "poolUndo", "poolRedo", "poolImport"]);
function runPool(fn: string, args: unknown[]): Promise<unknown> {
  const next = poolQueue.then(async () => {
    if (fn === "poolClose") { const w = poolWorker; poolWorker = null; if (w) await w.terminate(); return { ok: true, result: null }; }
    if (!poolWorker) { const w = newWorker(true); poolWorker = w; w.on("exit", () => { if (poolWorker === w) poolWorker = null; }); }
    const write = POOL_WRITES.has(fn); if (write) writing++; const t0 = Date.now(); try { const r: any = await ask(poolWorker, { fn, args, label: "" }); if (write || r?.ok === false) log(`${fn} ${r?.ok === false ? "error: " + r.error : "done"} in ${Date.now() - t0} ms`); return r; } finally { if (write) writing--; }
  });
  poolQueue = next.catch(() => undefined); return next;
}
async function runCore(fn: string, args: unknown[], label: string): Promise<unknown> {
  if (/^pool/.test(fn)) { log(""); return runPool(fn, args); }
  const isWrite = isWriter(fn, args);
  if (isWrite) writing++;
  log(""); // makes sure logPath is set
  const t0 = Date.now(); if (isWrite || OWN_WORKER.has(fn)) log(`${fn} start${typeof args[0] === "string" ? " " + args[0] : ""}`);
  try {
    const r: any = isWrite || OWN_WORKER.has(fn) ? await runOwn(fn, args, label) : await runReader(fn, args);
    if (isWrite || OWN_WORKER.has(fn) || r?.ok === false) log(`${fn} ${r && r.ok === false ? "error: " + r.error : "done"} in ${Date.now() - t0} ms`);
    return r;
  } finally { if (isWrite) writing--; Atomics.store(stopView, 0, 0); }
}
/** the reading calls, one after the other in the worker that stays */
function runReader(fn: string, args: unknown[]): Promise<unknown> {
  const next = readerQueue.then(async () => {
    if (!reader) { const w = newWorker(true); reader = w; w.on("exit", () => { if (reader === w) reader = null; }); }
    return ask(reader, { fn, args, label: "" });
  });
  readerQueue = next.catch(() => undefined); return next;
}
async function runOwn(fn: string, args: unknown[], label: string): Promise<unknown> {
  // Import right after its check with the same choices: ask the worker that still holds the checked plan
  const isImport = fn === "importFile" || fn === "importPeople" || fn === "importWorld" || fn === "nxBring";
  if (isImport && args[4] === true && kept && kept.sig === fn + sigOf(args)) {
    const k = kept; clearTimeout(k.timer); kept = null;
    const r = await ask(k.w, { fn, args, label });
    void k.w.terminate();
    return r;
  }
  dropKept(); Atomics.store(stopView, 0, 0);
  const keep = isImport && args[4] === false, w = newWorker(keep), r = await ask(w, { fn, args, label });
  if (keep && r && r.ok && r.result && r.result.ok && (r.result.rowsToChange || r.result.rowsToCreate)) {
    kept = { w, sig: fn + sigOf(args), timer: setTimeout(dropKept, 10 * 60 * 1000) };   // free the memory after 10 idle minutes
    w.on("exit", () => { if (kept && kept.w === w) { clearTimeout(kept.timer); kept = null; } });
  } else void w.terminate();
  return r;
}

/** after a native dialog Windows sometimes leaves the page's text boxes unable to take focus; give the focus back */
function refocus(): void { if (win && !win.isDestroyed()) { win.blur(); win.focus(); win.webContents.focus(); } }
app.whenReady().then(() => {
  log(`CM Database Builder ${app.getVersion()} started${PORTABLE_DIR ? " (portable, " + PORTABLE_DIR + ")" : ""}, Windows ${process.getSystemVersion ? process.getSystemVersion() : ""}, ${Math.round(os.totalmem() / 1048576)} MB RAM`);
  ipcMain.handle("dialog:folder", async (_e, title: string, defaultPath?: string) => {
    const r = await dialog.showOpenDialog(win!, { title, defaultPath, properties: ["openDirectory", "createDirectory"] });
    refocus();
    return r.canceled ? null : r.filePaths[0];
  });
  ipcMain.handle("dialog:open", async (_e, title: string, filters) => {
    const r = await dialog.showOpenDialog(win!, { title, filters, properties: ["openFile"] });
    refocus();
    return r.canceled ? null : r.filePaths[0];
  });
  ipcMain.handle("dialog:save", async (_e, title: string, defaultPath: string, filters) => {
    const r = await dialog.showSaveDialog(win!, { title, defaultPath, filters });
    refocus();
    return r.canceled ? null : r.filePath;
  });
  ipcMain.handle("app:initialDir", () => process.env.CMB_DIR || "");
  ipcMain.handle("core:call", (_e, fn: string, args: unknown[], label?: string) => runCore(fn, args, label ?? ""));
  ipcMain.handle("shell:show", (_e, p: string) => { shell.showItemInFolder(p); });
  // opens a folder; falls back to the nearest existing parent (Windows cannot open paths ending with a dot or a space)
  ipcMain.handle("shell:url", async (_e, u: string) => { if (/^https:\/\/github\.com\/Executor21\//.test(String(u))) await shell.openExternal(String(u)); });
  ipcMain.handle("shell:open", async (_e, p: string) => {
    let q = path.normalize(String(p)).replace(/[. ]+$/, "");
    while (q && !fs.existsSync(q) && path.dirname(q) !== q) q = path.dirname(q);
    return q ? await shell.openPath(q) : "not found";
  });
  ipcMain.handle("app:version", () => app.getVersion().replace(/\.0$/, ""));
  ipcMain.on("theme", (_e, t: unknown) => {
    menuState.theme = themeOf(t); buildMenu(); win?.setBackgroundColor(BACK[menuState.theme]);
    try { fs.writeFileSync(themeFile(), menuState.theme); } catch { /* only the colour of the empty window */ }
  });
  ipcMain.on("menu:state", (_e, st: Partial<MenuState>) => {
    menuState = { lang: st?.lang === "el" ? "el" : "en", recent: (st?.recent ?? []).map(String).slice(0, 8), undo: String(st?.undo ?? ""), redo: String(st?.redo ?? ""), tips: st?.tips !== false, theme: themeOf(st?.theme) }; buildMenu();
  });
  ipcMain.handle("core:cancel", () => { log("cancel asked"); Atomics.store(stopView, 0, 1); });
  ipcMain.handle("app:drafts", () => path.join(app.getPath("userData"), "Drafts"));
  createWindow();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on("window-all-closed", () => { dropKept(); app.quit(); });
