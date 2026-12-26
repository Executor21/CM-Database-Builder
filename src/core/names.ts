// The names that cm0102.exe looks up and the user changed. The database changes at once; the exe is made ONCE, when the user asks for it.
// builder_names.json: every changed name with the name the original exe looks for. Undo and Restore Backup bring it back with the database.
// builder_exe.json:   the exe that was made last (its name, the original it came from, the names in it). It describes a file outside the
//                     database, so Undo leaves it alone: the exe is then out of date and the app says so.
import * as fs from "fs";
import * as path from "path";
import { CONFIG } from "../cm0102-core/db/config";
import { changedSizes, sizedPlaces } from "../cm0102-core/db/sizes";
import { norm } from "../cm0102-core/db/binary";
import { KeyKind } from "../cm0102-core/db/rules";

export type RenameKind = KeyKind;
export interface RenameEntry { kind: RenameKind; from: string; to: string }
export interface ExeInfo { exe: string; base: string; /** signature of the names inside the exe, null: no exe was made */ made: string | null }
export const NAMES_FILE = "builder_names.json", EXE_FILE = "builder_exe.json";
const low = (s: string) => String(s ?? "").trim().toLowerCase();
const read = (f: string): any => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return {}; } };

export function readNames(dir: string): RenameEntry[] { const j = read(path.join(dir, NAMES_FILE)); return Array.isArray(j.renames) ? j.renames.filter((r: any) => r && r.kind && r.from && r.to) : []; }
/** a change of the exe's code or data that is not a name (Swap League / Nation): the bytes of the original exe at `at` and the new ones, as hex */
export interface ExePatch { /** who asked for it, e.g. "swap:Greece:England" */ id: string; note: string; /** the start year that it gives the game */ year?: number; /** what the user chose, for the window (Promotion And Relegation, Cups) */ data?: unknown; /** divisions (the name the original exe looks for) that this change gives another number of clubs */ sizes?: Record<string, number>; bytes: { at: number; old: string; new: string }[] }
export function readPatches(dir: string): ExePatch[] { const j = read(path.join(dir, NAMES_FILE)); return Array.isArray(j.patches) ? j.patches.filter((p: any) => p && p.id && Array.isArray(p.bytes)) : []; }
function writeFile(dir: string, renames: RenameEntry[], patches: ExePatch[]): void {
  const f = path.join(dir, NAMES_FILE), tmp = f + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(patches.length ? { renames, patches } : { renames }, null, 1), "utf8"); fs.renameSync(tmp, f);
}
export function writeNames(dir: string, renames: RenameEntry[]): void { writeFile(dir, renames, readPatches(dir)); }
/** adds (or replaces, by id) a change of the exe that waits for the next Make Game Exe; null takes it out */
export function setExePatch(dir: string, id: string, patch: ExePatch | null): void { const l = readPatches(dir).filter(p => p.id !== id); writeFile(dir, readNames(dir), patch ? [...l, patch] : l); }
/** everything the exe has to hold, as one text: names and other changes */
export const signature = (renames: RenameEntry[], patches: ExePatch[] = []): string => {
  const n = JSON.stringify(renames.map(r => [r.kind, low(r.from), r.to.trim()]).sort((a, b) => (a.join() < b.join() ? -1 : 1)));
  return patches.length ? n + JSON.stringify(patches.map(p => [p.id, p.bytes]).sort((a, b) => (String(a[0]) < String(b[0]) ? -1 : 1))) : n;
};
export function readExeInfo(dir: string): ExeInfo {
  const p = path.join(dir, EXE_FILE);
  if (fs.existsSync(p)) { const j = read(p); return { exe: j.exe ?? "", base: j.base ?? "", made: typeof j.made === "string" ? j.made : null }; }
  // version 2.3 and before: exe and original were in builder_names.json, and the exe was made at every rename
  const j = read(path.join(dir, NAMES_FILE));
  return { exe: j.exe ?? "", base: j.base ?? "", made: j.exe ? signature(readNames(dir)) : null };
}
export function writeExeInfo(dir: string, i: ExeInfo): void { fs.writeFileSync(path.join(dir, EXE_FILE), JSON.stringify(i, null, 1), "utf8"); }

/** From now on the checks know the renamed records by the name the original exe looks for (league sizes, key names, code names), and the sizes that League Sizes changed. */
export function useNames(dir: string, extra: RenameEntry[] = []): void {
  const waiting = readPatches(dir); CONFIG.startYear = waiting.find(p => p.year)?.year ?? 2001; useNameList([...readNames(dir), ...extra]);
  const m = changedSizes(sizedPlaces(waiting.map(p => p.id))); for (const p of waiting) for (const [d, n] of Object.entries(p.sizes ?? {})) m.set(norm(d), n);
  CONFIG.divisionClubs = m.size ? (name, normal) => m.get(norm(name)) ?? normal : (_n, normal) => normal;
}
export function useNameList(list: RenameEntry[]): void {
  const m = new Map<string, string>(), gone = new Set<string>();
  for (const r of list) { m.set(r.kind + ":" + low(r.to), r.from); gone.add(r.kind + ":" + low(r.from)); }
  // a record that still has a name the exe looks for no more (Belgian Third Division A, after Belgium gave its place) is an ordinary record: no rule of the exe holds for it
  CONFIG.originalName = m.size ? (kind, name) => { const k = kind + ":" + low(name); return m.get(k) ?? (gone.has(k) ? `${name} (not used by the game)` : name); } : (_k, name) => name;
}

/** what is waiting: names in the database that the exe does not have yet */
export function namesStatus(dir: string): { renames: RenameEntry[]; patches: ExePatch[]; exe: string; exeFile: string; exists: boolean; pending: boolean } {
  const renames = readNames(dir), patches = readPatches(dir), i = readExeInfo(dir), exeFile = i.exe ? path.join(path.dirname(path.resolve(dir)), i.exe) : "", exists = !!exeFile && fs.existsSync(exeFile);
  const pending = renames.length || patches.length ? !exists || i.made !== signature(renames, patches) : exists && i.made !== null && i.made !== signature([]);
  return { renames, patches, exe: i.exe, exeFile, exists, pending };
}
