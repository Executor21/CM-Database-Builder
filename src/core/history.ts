// Undo, Redo and Restore Backup. Every write of the app runs through `logged`: it notes what was done and which backup folders it made, and puts the
// text files that belong to the change (euro.cfg, player_setup.cfg, pundit.cfg, the list of changed names) into the same backup.
// A backup folder holds each changed file as it was BEFORE the change. So the database as it was before change X is, for every file, the copy in the
// oldest backup from X on that has the file; a file that is in none of them has not changed since.
import { gameFolder, type GameFolder } from "./copygame";
import * as fs from "fs";
import * as path from "path";
import { CMError } from "../cm0102-core/db/binary";
import { Database, readJournal, clearJournal } from "../cm0102-core/db/database";
import { listBackups, pruneBackups } from "../cm0102-core/db/tools";
import { edLog, edLogAdd } from "../cm0102-core/db/extras";
import { NAMES_FILE, useNames, namesStatus } from "./names";

/** what each write is called in the list of changes. Every function that writes to a database folder is here: the window stays open while one of them runs. */
export const WRITERS: Record<string, string> = {
  edSave: "Edit Person", edPrefsSave: "Edit Preferences", edNatContractSave: "National Contract", edConvert: "Change Job", bulkDelete: "Delete People", bulkChange: "Change Many People", copyAttributes: "Paste Attributes",
  edClubSave: "Edit Club", edClubExtrasSave: "Edit Club", edClubSetStadium: "Edit Club Stadium", edBoardSet: "Board", edBoardRemove: "Board", edClubSwapDivision: "Swap Division",
  edNationSave: "Edit Nation", edLangSave: "Edit Languages", edCompSave: "Edit Competition", edAwardSave: "Edit Award", edOfficialSave: "Edit Official", edColourSave: "Edit Colour", contSave: "Edit Continent",
  edStadiumSave: "Edit Stadium", edCitySave: "Edit City", edNameSave: "Edit Name", edNameAdd: "Add Name", cfgWrite: "Edit File", setupWrite: "Edit player_setup.cfg",
  addClubs: "Add Club", addNations: "Add Nation", addStadium: "Add Stadium", addCity: "Add City", addCompetition: "Add Competition", deleteItem: "Delete Item",
  generatePlayers: "Generate Players", generateStaff: "Generate Staff", fillClubs: "Fill Clubs", importNewClubs: "Import Clubs", importNewNations: "Import Nations", importPeople: "Import People", importFile: "Import Clubs",
  renameKey: "Rename", edLoadFix: "Fix Load Problems", edValidateFix: "Fix Problems", swapApply: "Swap Nation", swapLeagues: "Swap League", oldNationsApply: "Old Nations", sizesApply: "League Sizes", wakeClubs: "Clubs Without A Nation",
  importHistory: "Import History", moveDates: "Move Dates", timeMachineApply: "Time Machine", placesApply: "Promotion And Relegation", pointsApply: "Points For A Win", cupsApply: "Cups", cwcApply: "Cups", southamApply: "Cups",
  importWorld: "Import From Excel", nxBring: "Import From Excel", nxStartYear: "Start Year", nxSetYear: "Start Year", nxPeopleOfYear: "Real Players", nxSolve: "Fix Problems", edMerge: "Merge People", edMergeMany: "Merge People", edBulk: "Change Many People", edDelete: "Delete People", deleteRows: "Delete People", deletePeople: "Delete People", edHistoryDelete: "Delete History",
  edSetupSave: "Transfers And Loans", edRepairNameIndex: "Repair Names", applyCompare: "Take From Another Database", mergeTable: "Take From Another Database", repairDb: "Repair Database",
};
/** writes that are not changes of the open database (nothing to undo), or that log themselves */
export const OTHER_WRITERS = new Set(["createBlank", "newDatabase", "saveDatabaseAs", "copyGame", "makeExe", "undo", "redo", "restoreTo", "restoreInterrupted", "deleteOldBackups", "exportList", "importTemplate", "nxMakeExe", "nxDraftNew", "nxDraftDelete", "nxBuild", "nxPatchApply", "nxAdoptBackup", "nxDescribeLast", "adaptApply", "pruneBackups"]);

const order = (a: string, b: string) => { const p = (s: string) => { const m = /^(\d+_\d+)(?:_(\d+))?/.exec(s); return m ? [m[1], Number(m[2] ?? 0)] as [string, number] : [s, 0] as [string, number]; }; const [x, i] = p(a), [y, j] = p(b); return x < y ? -1 : x > y ? 1 : i - j; };
const names = (dir: string) => listBackups(dir).map(b => b.name).sort(order);
const TEXTS = ["euro.cfg", "player_setup.cfg", "pundit.cfg", NAMES_FILE];
const stampDir = (dir: string): string => {
  const d = new Date(), z = (n: number) => String(n).padStart(2, "0"), s = `${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}_${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}`;
  let b = path.join(dir, "cm0102db_backup", s); for (let i = 1; fs.existsSync(b); i++) b = path.join(dir, "cm0102db_backup", `${s}_${i}`);
  fs.mkdirSync(b, { recursive: true }); return b;
};

/** runs a write, notes it in the list of changes and completes its backup with the text files it changed */
export async function logged<T>(dir: string, fn: string, label: string, args: unknown[], run: () => T | Promise<T>): Promise<T> {
  const files = [...new Set([...TEXTS, ...(fn === "cfgWrite" ? [String(args[1])] : [])])];
  const read = (f: string) => { try { return fs.readFileSync(path.join(dir, f)); } catch { return null; } };
  const before = new Set(names(dir)), was = new Map(files.map(f => [f, read(f)] as [string, Buffer | null]));
  const finish = () => {
    let made = names(dir).filter(n => !before.has(n));
    const texts = files.filter(f => { const a = was.get(f), b = read(f); return !!b && (!a || !a.equals(b)); });
    if (texts.length) {
      if (!made.length) made = [path.basename(stampDir(dir))];
      for (const f of texts) { const p = path.join(dir, "cm0102db_backup", made[0], f); if (!fs.existsSync(p)) fs.writeFileSync(p, was.get(f) ?? Buffer.from(f === NAMES_FILE ? '{"renames":[]}' : "")); }
    }
    if (made.length) edLogAdd(dir, { action: fn, summary: (WRITERS[fn] ?? fn) + (label ? ": " + label : ""), backups: made });
  };
  /** the check after the write (or the write itself) failed: the files go back to what they were, as if nothing had been done */
  const putBack = () => {
    const j = readJournal(dir), made = names(dir).filter(n => !before.has(n)); if (j && !made.includes(j.backup)) return false;
    let now = ""; if (made.length) now = goBackTo(dir, made[0]);
    for (const f of files) { const a = was.get(f), b = read(f), p = path.join(dir, f); if (a ? !b || !a.equals(b) : !!b) { if (a) fs.writeFileSync(p, a); else fs.unlinkSync(p); } }
    useNames(dir);
    for (const n of [...made, now]) if (n) fs.rmSync(path.join(dir, "cm0102db_backup", n), { recursive: true, force: true });   // they hold the present files and the failed ones
    return made.length > 0;
  };
  const had = !!readJournal(dir);   // an earlier write was interrupted: its backup is for the user to restore
  let r: T;
  try { r = await run(); } catch (e: any) {
    if (had || e?.restored) throw e;
    const why = String(e?.message ?? e).replace(/\s*(?:-|:)?\s*restore the (?:latest )?backup\b.*$/is, "");
    let back = false; try { back = putBack(); } catch (x: any) { try { if (!readJournal(dir)) finish(); } catch { /* the error of the write is the one to show */ } throw new CMError(`${why}\nThe database could not be put back by itself (${x?.message ?? x}): use Edit, Restore Backup.`); }
    throw back ? new CMError(`${why}\nThe database is as it was before this change.`) : e;
  }
  finish(); return r;
}

interface Step { id: string; when: string; summary: string; backups: string[]; /** backup made when it was undone */ undo?: string[] }
/** the changes that can be undone (oldest first) and redone (last undone last) */
function stacks(dir: string): { done: Step[]; undone: Step[] } {
  let done: Step[] = [], undone: Step[] = [];
  for (const e of edLog(dir, 100000).reverse()) {
    const backups: string[] = e.backups?.length ? e.backups : e.backup ? [e.backup] : [];
    if (e.undoes) { const s = done.pop(); if (s && s.id === e.undoes) undone.push({ ...s, undo: backups }); else { done = []; undone = []; } }
    else if (e.redoes) { const s = undone.pop(); if (s && s.id === e.redoes) done.push({ id: s.id, when: s.when, summary: s.summary, backups: s.backups }); else { done = []; undone = []; } }
    else { undone = []; if (e.id && backups.length) done.push({ id: e.id, when: e.when, summary: e.summary, backups }); else done = []; }
  }
  const have = new Set(names(dir)), cut = (l: Step[], of: (s: Step) => string[]) => { let i = l.length; while (i > 0 && of(l[i - 1]).length && of(l[i - 1]).every(b => have.has(b))) i--; return l.slice(i); };
  return { done: cut(done, s => s.backups), undone: cut(undone, s => s.undo ?? []) };
}
export function undoState(dir: string): { undo: string; redo: string; interrupted: { backup: string; started: string } | null } {
  const { done, undone } = stacks(dir), j = readJournal(dir);
  return { undo: done.length ? done[done.length - 1].summary : "", redo: undone.length ? undone[undone.length - 1].summary : "", interrupted: j ? { backup: j.backup, started: j.started } : null };
}

/** puts the database back to how it was just before the backup `name` was made; the files as they are now go to a new backup first */
function goBackTo(dir: string, name: string): string {
  const list = names(dir), from = list.indexOf(name);
  if (from < 0) throw new CMError("this backup is not there any more");
  const src = new Map<string, string>();
  for (const b of list.slice(from)) for (const f of fs.readdirSync(path.join(dir, "cm0102db_backup", b))) {
    const p = path.join(dir, "cm0102db_backup", b, f);
    if (!src.has(f) && !f.endsWith(".before_history") && fs.statSync(p).isFile()) src.set(f, p);
  }
  if (!src.size) throw new CMError("the backup folder is empty");
  const now = stampDir(dir);
  for (const f of src.keys()) if (fs.existsSync(path.join(dir, f))) fs.copyFileSync(path.join(dir, f), path.join(now, f));
  fs.writeFileSync(path.join(dir, "cm0102db_writing.json"), JSON.stringify({ backup: path.basename(now), started: new Date().toISOString(), files: [...src.keys()] }));
  for (const [f, p] of src) {
    const to = path.join(dir, f), tmp = to + ".cm0102db.tmp";
    fs.copyFileSync(p, tmp); try { fs.chmodSync(tmp, 0o666); if (fs.existsSync(to)) fs.chmodSync(to, 0o666); } catch { /* not needed */ }
    for (let i = 0; ; i++) { try { fs.renameSync(tmp, to); break; } catch (e: any) { if (i >= 20) throw new CMError(`${f} cannot be written (${e?.code ?? e?.message}): close every program that uses the Data folder and use Restore Backup again`); const end = Date.now() + 100; while (Date.now() < end) { /* wait for the other program */ } } }
  }
  clearJournal(dir); useNames(dir);
  const db = new Database(dir); if (db.problems.length) throw new CMError(`the database does not load after the restore (${db.problems.join("; ")}): the files as they were are in ${now}`);
  return path.basename(now);
}
const noJournal = (dir: string) => { if (readJournal(dir)) throw new CMError("an earlier write to this database was interrupted: restore its backup first (Edit, Restore Backup)"); };
export function undo(dir: string): { what: string } {
  noJournal(dir); const { done } = stacks(dir), s = done[done.length - 1]; if (!s) throw new CMError("there is no change to undo");
  const b = goBackTo(dir, s.backups.slice().sort(order)[0]);
  edLogAdd(dir, { action: "undo", summary: "Undo: " + s.summary, backups: [b], undoes: s.id }); return { what: s.summary };
}
export function redo(dir: string): { what: string } {
  noJournal(dir); const { undone } = stacks(dir), s = undone[undone.length - 1]; if (!s) throw new CMError("there is no change to redo");
  const b = goBackTo(dir, s.undo![0]);
  edLogAdd(dir, { action: "redo", summary: "Redo: " + s.summary, backups: [b], redoes: s.id } as any); return { what: s.summary };
}
/** the whole database as it was before that backup's change (newer changes go too; Undo brings them back) */
export function restoreTo(dir: string, name: string): { backup: string } {
  noJournal(dir); const b = goBackTo(dir, name);
  edLogAdd(dir, { action: "restore", summary: "Restore Backup: " + name, backups: [b] }); return { backup: b };
}
/** after a crash or a power cut in the middle of a write */
export function restoreInterrupted(dir: string): { backup: string } {
  const j = readJournal(dir); if (!j) throw new CMError("no write was interrupted");
  const b = goBackTo(dir, j.backup); edLogAdd(dir, { action: "restore", summary: "Restore After An Interrupted Write", backups: [b] }); return { backup: b };
}
export function backupList(dir: string): { list: { name: string; when: string; what: string; files: string[]; bytes: number }[]; bytes: number } {
  const by = new Map<string, string>(); for (const e of edLog(dir, 100000)) for (const b of e.backups?.length ? e.backups : [e.backup]) if (b) by.set(b, e.summary);
  const list = listBackups(dir).sort((a, b) => order(b.name, a.name)).map(b => ({ name: b.name, when: b.when, what: by.get(b.name) ?? "", files: b.files, bytes: b.bytes }));
  return { list, bytes: list.reduce((t, b) => t + b.bytes, 0) };
}
export function deleteOldBackups(dir: string, keep: number): { deleted: number; freedBytes: number; kept: number } { noJournal(dir); return pruneBackups(dir, keep); }

/** what the status bar and the Edit menu show */
export function appState(dir: string): { undo: string; redo: string; interrupted: { backup: string; started: string } | null; names: number; pending: boolean; exe: string; game: GameFolder } {
  const n = namesStatus(dir); return { ...undoState(dir), names: n.renames.length + n.patches.length, pending: n.pending, exe: n.exists ? n.exe : "", game: gameFolder(dir) };
}
