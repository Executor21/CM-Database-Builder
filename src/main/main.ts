import { app, BrowserWindow, dialog, ipcMain, shell, Menu, nativeImage } from "electron";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import { Worker } from "worker_threads";

let win: BrowserWindow | null = null;
let closeAnyway = false;

// ---------------------------------------------------------------- in-app message box
// The question is shown by the page in the app's own style (the renderer's "ask" box); the answer is the index of the
// pressed button, cancelId on Escape. Used instead of dialog.showMessageBox, as in CM Start Year 1.2.2.
interface AskOpts { type: "question" | "warning" | "info"; buttons: string[]; defaultId: number; cancelId: number; message: string; detail: string }
let askSeq = 0;
function askUi(o: AskOpts): Promise<number> {
  if (!win || win.isDestroyed()) return Promise.resolve(o.cancelId);
  const id = ++askSeq;
  return new Promise(resolve => {
    ipcMain.once("ask:answer:" + id, (_e, r) => resolve(Number.isInteger(r) && r >= 0 && r < o.buttons.length ? r : o.cancelId));
    win!.webContents.send("ask", { id, ...o });
    win!.focus();
  });
}

// ---------------------------------------------------------------- menu bar
// Built here, in the language and theme the page reports (menu:state); every item sends an action to the page.
let menuLang: "el" | "en" = "en", menuTheme: "dark" | "light" = "dark";
const send = (action: string) => { if (win && !win.isDestroyed()) win.webContents.send("menu", action); };
function buildMenu(): void {
  const it = (label: string, action: string, accelerator?: string): Electron.MenuItemConstructorOptions => ({ label, accelerator, click: () => send(action) });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: "&File", submenu: [
      it("&New Database…", "new", "CmdOrCtrl+N"), it("&Open Database…", "open", "CmdOrCtrl+O"), it("&Save Database As…", "saveAs", "CmdOrCtrl+S"), it("&Reload", "reload", "F5"),
      { type: "separator" }, it("Show Database &Folder", "openFolder"), { type: "separator" },
      { label: "E&xit", click: () => { if (win && !win.isDestroyed()) win.close(); } },
    ] },
    { label: "&Edit", submenu: [it("&New Item…", "newItem", "CmdOrCtrl+Shift+N"), { type: "separator" }, it("&Add Club…", "addClub"), it("Add &Nation…", "addNation"), { type: "separator" }, it("&Rename Nation…", "renameNation"), { type: "separator" }, it("&Delete Item…", "deleteItem", "CmdOrCtrl+Delete")] },
    { label: "&Search", submenu: [it("&Find…", "find", "CmdOrCtrl+F"), it("Find &Again", "findAgain", "F3"), it("&Advanced Search…", "advSearch", "CmdOrCtrl+Shift+F"), it("Fi&lter…", "filter", "CmdOrCtrl+L"), { type: "separator" }, it("Re-&sort List", "resort", "CmdOrCtrl+R"), it("Cancel / Reset &Filter", "resetFilter", "CmdOrCtrl+Q")] },
    { label: "&Tools", submenu: [
      it("Generate &Players…", "genPlayers"), it("Generate &Staff…", "genStaff"), { type: "separator" },
      it("&Import From Excel / CSV…", "import"), { type: "separator" }, it("&New Game Exe…", "newExe"), it("&Validate Database…", "check"), it("Fix &Load Problems…", "fixLoad"),
    ] },
    { label: "&View", submenu: [it("&Next Edit", "nextEdit", "Ctrl+Alt+Tab"), it("&Previous Edit", "prevEdit", "Shift+Ctrl+Alt+Tab"), { type: "separator" }, it("1. Staff", "tab:staff", "Ctrl+Alt+1"), it("2. Clubs", "tab:clubs", "Ctrl+Alt+2"), it("3. Nations", "tab:nation", "Ctrl+Alt+3"), { type: "separator" }, it("4. Stadiums", "tab:stadia", "Ctrl+Alt+4"), it("5. Cities", "tab:cities", "Ctrl+Alt+5"), it("6. Continents", "tab:cont", "Ctrl+Alt+6"), { type: "separator" }, it("7. Staff Competitions", "tab:stcmp", "Ctrl+Alt+7"), it("8. Club Competitions", "tab:clcmp", "Ctrl+Alt+8"), it("9. International Competitions", "tab:intcmp", "Ctrl+Alt+9"), { type: "separator" }, it("0. Officials", "tab:refs", "Ctrl+Alt+0"), it("A. Colours", "tab:colour", "Ctrl+Alt+A"), { type: "separator" }, it("B. First Names", "tab:first", "Ctrl+Alt+B"), it("C. Second Names", "tab:second", "Ctrl+Alt+C"), it("D. Common Names", "tab:cmn", "Ctrl+Alt+D"), { type: "separator" }, it("E. Staff Configurations", "tab:cfg", "Ctrl+Alt+E"), it("F. Weather Configurations", "tab:weath", "Ctrl+Alt+F"), { type: "separator" }, { role: "zoomIn", label: "Zoom &In" }, { role: "zoomOut", label: "Zoom &Out" }, { role: "resetZoom", label: "&Actual Size" }] },
    { label: "&Help", submenu: [it("&About CM Database Builder", "about")] },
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

function createWindow(): void {
  win = new BrowserWindow({
    width: 1240, height: 820, minWidth: 980, minHeight: 640, backgroundColor: "#0f1626", title: "CM Database Builder",
    icon: nativeImage.createFromPath(path.join(__dirname, "..", "renderer", "icon.png")),
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  // closing while files are written, or with unsaved edits: asked with the app's own box (askUi), not a Windows box
  win.on("close", e => {
    if (writing > 0 && !closeAnyway && win) {
      e.preventDefault();
      void askUi({ type: "warning", buttons: ["Περίμενε να τελειώσει / Wait", "Κλείσιμο παρ' όλα / Close anyway"], defaultId: 0, cancelId: 0,
        message: "Τώρα γράφονται αρχεία στη βάση. / Files are being written to the database.",
        detail: "Αν κλείσεις τώρα, η βάση μπορεί να μείνει ημιτελής. Στο επόμενο άνοιγμα θα προταθεί επαναφορά από το αντίγραφο ασφαλείας.\nIf you close now the database may be left half-written; the next start will offer to restore the backup.",
      }).then(r => { if (r === 1 && win && !win.isDestroyed()) { closeAnyway = true; win.close(); } });
    }
  });
  // unsaved edits: the page blocks unloading; ask here, and close for good only on "Close without saving"
  win.webContents.on("will-prevent-unload", () => {
    void askUi({ type: "question", buttons: ["Μείνε / Stay", "Κλείσιμο χωρίς αποθήκευση / Close without saving"], defaultId: 0, cancelId: 0,
      message: "Υπάρχουν αλλαγές που δεν σώθηκαν. / There are unsaved changes.", detail: "" })
      .then(r => { if (r === 1 && win && !win.isDestroyed()) win.destroy(); else closeAnyway = false; });
  });
  buildMenu();
  win.loadFile(path.join(__dirname, "..", "renderer", "ed.html"));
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
function ask(w: Worker, first: { fn: string; args: unknown[] } | null): Promise<any> {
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
    if (first) w.postMessage(first);
  });
}
const sigOf = (args: unknown[]) => JSON.stringify(args.slice(0, 4));

// calls that write to a database: closing the window meanwhile could leave a half-written database
const WRITERS = new Set(["deleteItem", "edBoardSet", "edBoardRemove", "edNatContractSave", "edLangSave", "setupWrite", "edLoadFix", "adaptApply", "edStadiumSave", "edAwardSave", "edOfficialSave", "edColourSave", "edClubExtrasSave", "edClubSetStadium", "edMerge", "edMergeMany", "edSetupSave", "edUndo", "edHistoryDelete", "edLogAdd", "edSave", "edDelete", "edBulk", "edClubSave", "edClubSwapDivision", "edNationSave", "edCompSave", "edValidateFix", "edRepairNameIndex", "edConvert", "applyCompare", "mergeTable", "deletePeople", "repairDb", "restoreBackup", "createBlank", "pruneBackups"]);
let writing = 0;
async function runCore(fn: string, args: unknown[]): Promise<unknown> {
  const isWrite = WRITERS.has(fn) || (fn === "importFile" && args[4] === true);
  if (isWrite) writing++;
  const t0 = Date.now();
  log(`${fn} start${typeof args[0] === "string" ? " " + args[0] : ""}`);
  try {
    const r: any = await runCore0(fn, args);
    log(`${fn} ${r && r.ok === false ? "error: " + r.error : "done"} in ${Date.now() - t0} ms`);
    return r;
  } finally { if (isWrite) writing--; }
}
async function runCore0(fn: string, args: unknown[]): Promise<unknown> {
  // Apply right after an import preview with identical arguments: ask the worker that still holds the checked plan
  if (fn === "importFile" && args[4] === true && kept && kept.sig === sigOf(args)) {
    const k = kept; clearTimeout(k.timer); kept = null;
    const r = await ask(k.w, { fn, args });
    void k.w.terminate();
    return r;
  }
  dropKept();
  const keep = fn === "importFile" && args[4] === false;
  log(""); // makes sure logPath is set
  const w = new Worker(path.join(__dirname, "worker.js"), { workerData: { fn, args, keep, logPath }, resourceLimits: { maxOldGenerationSizeMb: 6144 } });
  const r = await ask(w, null);
  if (keep && r && r.ok && r.result && r.result.ok && (r.result.rowsToChange || r.result.rowsToCreate)) {
    kept = { w, sig: sigOf(args), timer: setTimeout(dropKept, 10 * 60 * 1000) };   // free the memory after 10 idle minutes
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
  ipcMain.handle("core:call", (_e, fn: string, args: unknown[]) => runCore(fn, args));
  ipcMain.handle("shell:show", (_e, p: string) => { shell.showItemInFolder(p); });
  // opens a folder; falls back to the nearest existing parent (Windows cannot open paths ending with a dot or a space)
  ipcMain.handle("shell:url", async (_e, u: string) => { if (/^https:\/\/github\.com\/Executor21\//.test(String(u))) await shell.openExternal(String(u)); });
  ipcMain.handle("shell:open", async (_e, p: string) => {
    let q = path.normalize(String(p)).replace(/[. ]+$/, "");
    while (q && !fs.existsSync(q) && path.dirname(q) !== q) q = path.dirname(q);
    return q ? await shell.openPath(q) : "not found";
  });
  ipcMain.handle("app:version", () => app.getVersion().replace(/\.0$/, ""));
  ipcMain.on("menu:state", (_e, st: { lang?: string; theme?: string }) => {
    const l = st?.lang === "el" ? "el" : "en", t = st?.theme === "light" ? "light" : "dark";
    if (l !== menuLang || t !== menuTheme) { menuLang = l; menuTheme = t; buildMenu(); }
  });
  createWindow();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on("window-all-closed", () => { dropKept(); app.quit(); });
