// What ties the database, the game exe, the start year and the patches together.
// The Database Builder part makes the exe from the original one each time, so patches and options that were put in the exe before would be lost: nxMakeExe
// keeps the exe as it was made beside the database and carries every later change of the user over to the new one.
import * as fs from "fs";
import * as path from "path";
import * as zlib from "zlib";
import { createHash } from "crypto";
import { CMError } from "../cm0102-core/db/binary";
import { edLog, edLogAdd } from "../cm0102-core/db/extras";
import { gameExesNear, ORIGINAL_EXE_SHA256 } from "../cm0102-core/db/gameexe";
import { progress } from "../cm0102-core/db/progress";
import { makeExe } from "./build2";
import { gameFolder } from "./copygame";
import { namesStatus, readExeInfo, readPatches, setExePatch, type ExePatch } from "./names";

// the JavaScript of the exe tools stays as it is, beside this file in the program and in src while testing
const need = (rel: string): any => { for (const up of [["..", ""], ["..", "src"], ["", "src"]]) { const f = path.join(__dirname, ...up, rel); if (fs.existsSync(f + ".js")) return require(f); } throw new Error("part of the program is missing: " + rel); };
const sy = () => need("cm0102-core/exe/core/startyear"), plan = () => need("exe/core/plan"), cat = () => need("exe/core/catalog"), journal = () => need("exe/core/journal"), check = () => need("cm0102-core/exe/core/check");
/** a patch is in the exe. Make Executable Portable writes the size of a section, which a patch that makes the exe bigger writes again: it is in all the same */
const isOn = (C: any, b: Uint8Array, p: any): boolean => { const s = C.stateOf(b, p); return s.state === "on" || (p.id === "cp:portable" && s.nw / s.total > 0.99); };
const u8 = (b: Buffer) => new Uint8Array(b.buffer, b.byteOffset, b.length);
const isOriginal = (b: Buffer) => createHash("sha256").update(b).digest("hex") === ORIGINAL_EXE_SHA256;
/** what Create A Game knows of its draft, in Data */
export const DRAFT = "cm0102db_draft.json";
export const SOLVED = "cm0102db_solved.json";
/** the start year of an exe, 0: not an exe of version 3.9.68 */
export function exeYearOf(file: string): number { try { if (fs.statSync(file).size > 3.2e7) return 0; const b = u8(fs.readFileSync(file)); return sy().isV3968(b) ? sy().currentYear(b) : 0; } catch { return 0; } }
/** the season that the dates of this database belonged to before this program moved them: 2001, or that of the older game it came from */
export function baseYear(dir: string): number { const d = readPatches(dir).find(p => p.id === "start-year")?.data as any; if (d?.base) return Number(d.base); try { return Number(JSON.parse(fs.readFileSync(path.join(dir, DRAFT), "utf8")).base) || sy().BASE_YEAR; } catch { return sy().BASE_YEAR; } }
const MADE = "cm0102db_exe_made.gz";   // in Data: the last exe as it was made, before patches

/** the exe that the game of this database starts with: the one made for it, else the cm0102.exe of its game folder */
export function nxGameExe(dir: string): { file: string; made: boolean; original: boolean; year: number } {
  const s = namesStatus(dir), game = path.dirname(path.resolve(dir));
  const f = s.exists ? s.exeFile : ["cm0102.exe", "CM0102.EXE"].map(n => path.join(game, n)).find(x => fs.existsSync(x)) ?? "";
  if (!f) return { file: "", made: false, original: false, year: 0 };
  const b = fs.readFileSync(f); let year = 0; try { year = sy().isV3968(u8(b)) ? sy().currentYear(u8(b)) : 0; } catch { /* not an exe that we know */ }
  return { file: f, made: s.exists, original: isOriginal(b), year };
}
/** another start year in the exe of a game (Start Year, CM0102Patcher), or null. loadsDates: the dates of Data are still those of 2001, because this exe moves them while the game loads */
export function nxExeYear(dir: string): { year: number; loadsDates: boolean } | null {
  const e = nxGameExe(dir); if (!e.year || e.year === sy().BASE_YEAR) return null; const x = plan().describeExe(u8(fs.readFileSync(e.file))); return x.ok ? { year: e.year, loadsDates: !!x.dateShift } : null;
}
/** the original cm0102.exe of a game folder: also as a backup that a tool made of it */
export function findOriginal(dir: string): string {
  const near = gameExesNear(path.resolve(dir)).find(e => e.original); if (near) return near.file;
  const game = path.dirname(path.resolve(dir));
  for (const n of fs.readdirSync(game)) if (/\.(bak|old|orig)$/i.test(n)) { const f = path.join(game, n); try { if (fs.statSync(f).size < 3.2e7 && isOriginal(fs.readFileSync(f))) return f; } catch { /* the next one */ } }
  return "";
}

type Run = { at: number; old: Uint8Array; nw: Uint8Array };
function runs(a: Uint8Array, b: Uint8Array): Run[] { return journal().diffEdits(a, b).map((e: any) => ({ at: e.o, old: e.before, nw: e.after })); }
/** changes that somebody made in `mine` after it was `made`, put into `next`. Null: another change is in one of the same places */
function carryBytes(made: Uint8Array, mine: Uint8Array, next: Uint8Array): Uint8Array | null {
  const out = new Uint8Array(Math.max(next.length, mine.length)); out.set(next);
  for (const r of runs(made, mine)) for (let i = 0; i < r.nw.length; i++) { const o = r.at + i, v = o < next.length ? next[o] : 0; if (v !== r.old[i] && v !== r.nw[i]) return null; out[o] = r.nw[i]; }
  return out;
}
/** the same by meaning: every known patch and option that is in `mine` and not in `next` */
function carryKnown(made: Uint8Array, mine: Uint8Array, next: Uint8Array, keepYear: boolean): { buf: Uint8Array; lost: string[] } {
  const C = cat(), P = plan(), lost: string[] = []; let buf = next;
  const a = P.describeExe(made), m = P.describeExe(mine);
  if (a.ok && m.ok) {
    const on = (d: any, k: string) => Object.fromEntries(Object.entries(d[k]).map(([id, v]: any) => [id, (v.state ?? v) === "on"])), options = on(m, "options"), externals = on(m, "externals");
    for (const [id, v] of Object.entries(on(a, "options"))) if (options[id] === v) delete options[id];
    for (const [id, v] of Object.entries(on(a, "externals"))) if (externals[id] === v) delete externals[id];
    const r = P.patchExe(buf, { year: keepYear || m.year === a.year ? null : m.year, yearMode: "only", titles: true, options, externals, speed: m.speed !== a.speed ? m.speed : null, currency: m.currencyPatched && m.currency !== a.currency ? m.currency : null, resolution: m.resolution.width !== a.resolution.width ? `${m.resolution.width}x${m.resolution.height}` : "", noCd: m.noCd.on && !a.noCd.on });
    buf = r.bytes; lost.push(...r.skipped);
  }
  const want = C.CATALOG.filter((p: any) => isOn(C, mine, p) && !isOn(C, made, p)).map((p: any) => p.id as string), left = new Set(want);
  for (let go = true; go && left.size; ) { go = false; for (const id of [...left]) { if (isOn(C, buf, C.byId.get(id))) { left.delete(id); continue; } if (C.relations.needs(id).some((q: string) => left.has(q))) continue; const r = C.planApply(buf, [id]); if (r.ok) { buf = r.buf; go = true; left.delete(id); } } }
  return { buf, lost: [...lost, ...[...left].map(id => C.byId.get(id).name)] };
}
const readMade = (dir: string): Uint8Array | null => { try { return u8(zlib.gunzipSync(fs.readFileSync(path.join(dir, MADE)))); } catch { return null; } };

/** Make Game Exe, and the patches, start year and options of the earlier exe go into the new one */
/** fresh: a new game, nothing is carried over */
export function nxMakeExe(dir: string, name?: string, base?: string, fresh = false): { file: string; changed: number; notes: string[]; carried: string[]; lost: string[] } {
  const s = namesStatus(dir), info = readExeInfo(dir), game = path.dirname(path.resolve(dir)); let from = base?.trim() ?? "";
  if (!from && !(info.base && fs.existsSync(info.base) && isOriginal(fs.readFileSync(info.base)))) from = findOriginal(dir);
  // what the user changed: in the exe that was made before, or (the first time) in the cm0102.exe of the folder
  let mine: Uint8Array | null = null, was: Uint8Array | null = null;
  const step = (t: string, d = 0) => { if (!fresh) progress(t, d, d, true); }; step("1/3 Read The Exe");
  if (fresh) { /* nothing */ } else if (s.exists) { mine = u8(fs.readFileSync(s.exeFile)); was = readMade(dir); }
  else { const f = path.join(game, "cm0102.exe"); if (fs.existsSync(f)) { const b = fs.readFileSync(f); if (!isOriginal(b)) { const o = from || findOriginal(dir); if (o) { mine = u8(b); was = u8(fs.readFileSync(o)); } } } }
  step("2/3 Make The New Exe");
  const r = makeExe(dir, name, from || undefined), next = u8(fs.readFileSync(r.file)), carried: string[] = [], lost: string[] = [];
  fs.writeFileSync(path.join(dir, MADE), zlib.gzipSync(next, { level: 6 }));
  step("3/3 Put Your Patches Back");
  if (mine && was && Buffer.compare(mine, was) !== 0) {
    if (!sy().isV3968(mine)) lost.push("every change of the earlier exe: it is not version 3.9.68");
    else {
      const C = cat(), year = readPatches(dir).some(p => p.year), ids = (b: Uint8Array) => C.CATALOG.filter((p: any) => isOn(C, b, p)).map((p: any) => p.id as string), had = new Set(ids(was));
      let buf = carryBytes(was, mine, next); const ctx = (b: Uint8Array) => ({ year: sy().currentYear(b) });
      if (buf && check().newProblems(next, buf, ctx(next), ctx(buf)).some((p: any) => p.level === "stop")) buf = null;
      if (!buf) { const k = carryKnown(was, mine, next, year); buf = k.buf; lost.push(...k.lost); }
      if (buf) {
        const got = new Set(ids(buf)); for (const id of ids(mine)) if (!had.has(id) && got.has(id)) carried.push(C.byId.get(id).name);
        if (Buffer.compare(buf, next) !== 0) { if (s.exists) fs.writeFileSync(r.file + ".before-last-make.bak", mine); const tmp = r.file + ".tmp"; fs.writeFileSync(tmp, buf); fs.renameSync(tmp, r.file); }
      }
    }
  } else if (mine && !was) lost.push("changes of the earlier exe: it was made by another program");
  // the history and the backup of the patches belong to the exe before this one
  const J = journal(); for (const f of [J.backupPath(r.file), J.journalPath(r.file), r.file + ".before-start-year.bak"]) if (fs.existsSync(f)) fs.rmSync(f, { force: true });
  step("3/3 Put Your Patches Back", 1);
  return { ...r, carried, lost };
}

/** For 1993 CM0102Patcher's set hides eleven nations on the screen of the leagues (Greece, Turkey, Finland and others, which CM 93/94 did not play): the first place jumps to
 *  its list, the second one is the number of lines that fit without a scroll bar. In a database of CM0102, or one that was made fit for it, they have their leagues, as in every other year, so the original bytes stay */
const HIDES_1993: [number, number][] = [[0x41d767, 6], [0x41d5e3, 1]];
/** the start year as a change that waits for Make Game Exe, like the leagues and the names. 2001: as in the original game */
export function nxStartYear(dir: string, year: number): { year: number } {
  const S = sy(); if (!Number.isInteger(year) || year < S.MIN_YEAR || year > S.MAX_YEAR) throw new CMError(`choose a year from ${S.MIN_YEAR} to ${S.MAX_YEAR}`);
  const other = readPatches(dir).find(p => p.year && p.id !== "start-year"); if (other) throw new CMError("the Time Machine has set the start year of this database already");
  if (year === S.BASE_YEAR) { setExePatch(dir, "start-year", null); return { year }; }
  const from = findOriginal(dir) || readExeInfo(dir).base; if (!from || !fs.existsSync(from)) throw new CMError("the original cm0102.exe was not found next to the Data folder");
  const a = fs.readFileSync(from); if (!isOriginal(a)) throw new CMError("the original cm0102.exe was not found next to the Data folder");
  const b = S.setStartYear(u8(a), year, { titles: true }).bytes; for (const [at, n] of HIDES_1993) b.set(a.subarray(at, at + n), at); const hex = (x: Uint8Array) => Buffer.from(x).toString("hex");
  const p: ExePatch = { id: "start-year", year, note: `Start year ${year}/${String((year + 1) % 100).padStart(2, "0")}`, bytes: runs(u8(a), b).map(r => ({ at: r.at, old: hex(r.old), new: hex(r.nw) })) };
  setExePatch(dir, "start-year", p); return { year };
}
export interface Season { /** the season of the people, when it is another one than that of their dates (a community update); 0: their dates are the real ones, or nothing can be said */ real: number; /** how many people say so */ people: number; /** how many years its dates go in that season, when it is not the whole way from 2001 */ dates?: number; /** the dates of birth are the real ones of 2001, but it is not the original database: an update whose season is written nowhere */ unknown: boolean }
/** An update of the community (Nick, Tapani, Saturn) has dates that were moved back to 2001. Its people tell which season it is of, see exe/core/realyear.js */
export function nxSeasonOf(dir: string, moved = 0): Season {
  const R = need("exe/core/realyear"), x = R.birthShift(dir) as { by: number | null; people: number; original: boolean }, own = moved ? 0 : R.knownSeason(dir) as number, real = own || (x.by === null ? 0 : R.BASE + x.by + moved), later = real > R.BASE && real <= sy().MAX_YEAR;
  return { real: later ? real : 0, people: x.people, ...(own ? { dates: x.by ?? 0 } : {}), unknown: !later && x.by === 0 && !moved && !x.original };
}
/** what is known about the year: who set it, and what can be chosen */
export function nxYearInfo(dir: string): { year: number; by: "" | "user" | "timeMachine"; min: number; max: number; base: number } {
  const p = readPatches(dir).find(x => x.year), S = sy(); return { year: p?.year ?? S.BASE_YEAR, by: !p ? "" : p.id === "start-year" ? "user" : "timeMachine", min: S.MIN_YEAR, max: S.MAX_YEAR, base: baseYear(dir) };
}

/** Start Year changed files of Data with a backup of its own: the backup goes to the others, so that Undo knows of it */
export function nxAdoptBackup(dir: string, folder: string, summary: string): { backup: string } {
  const files = fs.readdirSync(folder).filter(f => fs.statSync(path.join(folder, f)).isFile()); if (!files.length) return { backup: "" };
  const d = new Date(), z = (n: number) => String(n).padStart(2, "0"), root = path.join(dir, "cm0102db_backup"), s = `${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}_${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}`;
  let name = s; for (let i = 1; fs.existsSync(path.join(root, name)); i++) name = `${s}_${i}`;
  fs.mkdirSync(path.join(root, name), { recursive: true }); for (const f of files) fs.copyFileSync(path.join(folder, f), path.join(root, name, f));
  edLogAdd(dir, { action: "startYear", summary: "Start Year" + (summary ? ": " + summary : ""), backups: [name] }); return { backup: name };
}
/** the pages of Database Tool describe their change after it was written: the text goes to the line that is there already */
export function nxDescribeLast(dir: string, e: { action: string; summary: string; backups?: string[]; backup?: string }): void {
  const base = (l?: string[]) => (l ?? []).filter(Boolean).map(b => path.basename(b)), mine = base(e.backups ?? [e.backup ?? ""]), last = edLog(dir, 1)[0];
  if (!last || last.undoes || !base(last.backups).some(b => mine.includes(b))) { edLogAdd(dir, e); return; }
  const f = path.join(dir, "cm0102db_backup", "editor_log.jsonl"), lines = fs.readFileSync(f, "utf8").split("\n"); let i = lines.length - 1; while (i >= 0 && !lines[i].trim()) i--;
  const j = JSON.parse(lines[i]); lines[i] = JSON.stringify({ ...j, action: e.action, summary: e.summary }); fs.writeFileSync(f + ".tmp", lines.join("\n")); fs.renameSync(f + ".tmp", f);
}

// ---------------------------------------------------------------- patches
export interface NxPatch { id: string; name: string; desc: string; group: string; source: string; on: boolean; suggested: boolean; needs: string[]; clash: string[]; note: string }
const setOf = (id: string) => plan().SUGGESTED.options.includes(id.replace(/^cp:/, "")) && id.startsWith("cp:");
/** the patches that the exe has or can take. One that cannot go in (other code is in its place, it clashes with one that is in) is not in the list; `hidden` says how many there are */
export function nxPatchList(dir: string): { exe: string; list: NxPatch[]; hidden: number } {
  const g = nxGameExe(dir); if (!g.file) throw new CMError("there is no game exe next to this database"); const C = cat(), buf = u8(fs.readFileSync(g.file)); if (!sy().isV3968(buf)) throw new CMError("the exe of this game is not version 3.9.68");
  const list: NxPatch[] = []; let hidden = 0, i = 0;
  for (const p of C.CATALOG) {
    progress("check", ++i, C.CATALOG.length); const on = isOn(C, buf, p), all: string[] = [];
    const add = (id: string) => { for (const q of C.relations.needs(id)) if (!all.includes(q) && !isOn(C, buf, C.byId.get(q))) { all.push(q); add(q); } }; add(p.id);
    if (!on && !C.planApply(buf, [...all.reverse(), p.id]).ok) { hidden++; continue; }
    list.push({ id: p.id, name: p.name, desc: p.desc ?? "", group: p.group ?? p.source ?? "", source: p.source ?? "", on, suggested: setOf(p.id), needs: all, clash: C.relations.clash(p.id), note: p.note ?? "" });
  }
  return { exe: g.file, list, hidden };
}
/** puts patches in the exe, with the ones that they need. One line in its history: one Undo takes them all out */
export function nxPatchApply(dir: string, ids: string[], label = ""): { exe: string; put: string[]; left: string[] } {
  const g = nxGameExe(dir); if (!g.file) throw new CMError("there is no game exe next to this database"); const C = cat(), first = u8(fs.readFileSync(g.file)); if (!sy().isV3968(first)) throw new CMError("the exe of this game is not version 3.9.68");
  let buf = first; const put: string[] = [], left: string[] = [], done = new Set<string>(); let i = 0;
  const go = (id: string): boolean => {
    if (done.has(id)) return isOn(C, buf, C.byId.get(id)); done.add(id); const p = C.byId.get(id); if (!p) return false; if (isOn(C, buf, p)) return true;
    for (const q of C.relations.needs(id)) if (!go(q)) { left.push(p.name); return false; }
    const r = C.planApply(buf, [id]); if (!r.ok) { left.push(`${p.name}: ${r.errors[0]}`); return false; } buf = r.buf; put.push(id); return true;
  };
  // those that make the exe bigger come last: they change its header, where Make Executable Portable looks for the original bytes
  for (const id of [...ids].sort((a, b) => Number(!!C.byId.get(a)?.needsExpanded) - Number(!!C.byId.get(b)?.needsExpanded))) { progress("apply", i++, ids.length); go(id); }
  if (put.length) try { journal().commit(g.file, first, buf, label || put.map(id => C.byId.get(id).name).join(", "), put); } catch (e: any) { throw new CMError(`${path.basename(g.file)} cannot be written (${e?.code ?? e?.message}): close the game if it is running and try again`); }
  progress("apply", ids.length, ids.length, true);
  return { exe: g.file, put: put.map(id => C.byId.get(id).name), left };
}
/** what the first page and the steps show */
export function nxState(dir: string): { exe: string; made: boolean; year: number; folder: string } { const g = nxGameExe(dir); return { exe: g.file, made: g.made, year: g.year, folder: gameFolder(dir) }; }

// ---------------------------------------------------------------- Excel
import { dataFolder, dbInfo, exportTable } from "../cm0102-core/db/api";
import { HISTORY_COLS, HistoryKind, HistoryMode, exportHistory, importHistoryRows } from "../cm0102-core/db/historyio";
import { OldImportOptions, importOldClubs, importOldPeople } from "../cm0102-core/db/oldimport";
import { writeTable } from "../cm0102-core/db/tableio";
import { exportWorld } from "../cm0102-core/db/worldio";
/** Export of one kind of records. The file is written beside its real name first, so a cancelled export leaves an older file as it was. */
export async function nxExport(dir: string, kind: string, file: string, o: { nation?: string; club?: string; delimiter?: ";" | ","; /** only the names of the columns: a file to fill in */ empty?: boolean; /** staff: also those who play too */ all?: boolean } = {}): Promise<{ file: string; rows: number }> {
  dir = dataFolder(dir); const ext = path.extname(file).toLowerCase() === ".csv" ? ".csv" : ".xlsx", to = file.toLowerCase().endsWith(ext) ? file : file + ext, part = to.slice(0, -ext.length) + ".part" + ext; let rows = 0;
  fs.mkdirSync(path.dirname(to), { recursive: true });
  try {
    if (kind === "players" || kind === "nonplayers" || kind === "staff" || kind === "clubs") rows = await exportTable(dir, kind, part, o.delimiter ?? ";", { nation: o.nation || undefined, club: o.club || undefined, pureStaff: kind === "nonplayers" && !o.all });
    else if (o.empty && kind in HISTORY_COLS) await writeTable(part, HISTORY_COLS[kind as HistoryKind], [], o.delimiter ?? ";", kind);
    else if (/_history$/.test(kind)) rows = await exportHistory(dir, kind as HistoryKind, part, o.delimiter ?? ";", { nation: o.nation || undefined, club: o.club || undefined });
    else { const r: any = await exportWorld(dir, kind as any, part, { nation: o.nation || undefined, delimiter: o.delimiter } as any); rows = typeof r === "number" ? r : r.rows; }
    for (let i = 0; ; i++) { try { fs.renameSync(part, to); break; } catch (e: any) { if (i >= 5) throw new CMError(`${path.basename(to)} cannot be written (${e?.code ?? e?.message}): close it in Excel and try again`); const end = Date.now() + 150; while (Date.now() < end) { /* once more */ } } }
    return { file: to, rows };
  } finally { fs.rmSync(part, { force: true }); fs.rmSync(part + ".tmp", { force: true }); }
}

/** Another game or database that is only read: what is in it, and how many years its contracts are behind the open database */
export function nxOldGame(dir: string, folder: string): { dir: string; game: string; people: number; players: number; clubs: number; years: number } {
  const from = dataFolder(folder); if (path.resolve(from) === path.resolve(dir)) throw new CMError("this is the database that is open: choose another one");
  const i = dbInfo(from); if (i.problems.length) throw new CMError("the database is damaged: " + i.problems.join("; "));
  const own = ({ "CM3 98/99": 1998, "CM 99/00": 1999, "CM 00/01": 2000, "CM 01/02": 2001 } as Record<string, number>)[i.game ?? ""] ?? 2001, y = nxYearInfo(dir), x = y.by ? null : nxExeYear(dir), now = x && !x.loadsDates ? x.year : y.year;
  return { dir: from, game: i.game ?? "", people: i.staff, players: i.players, clubs: i.clubs, years: now - own };
}
/** Files that are not of this database: people and clubs of an older game, and histories. The answer looks like that of the other imports */
export async function nxBring(dir: string, kind: string, file: string, o: Partial<OldImportOptions> & { history?: HistoryMode }, apply: boolean): Promise<any> {
  if (kind === "players" || kind === "nonplayers") return importOldPeople(dir, kind, file, { mode: o.mode ?? "missing", contractYears: o.contractYears, aliases: o.aliases, addSimilar: o.addSimilar }, apply);
  if (kind === "clubs") return importOldClubs(dir, file, apply);
  const r = await importHistoryRows(dir, file, { mode: o.history ?? "add" }, apply); if (r.kind !== kind) throw new CMError("this file holds another kind of history");
  return { ...r, rowsToCreate: r.added, rowsToChange: r.changed + r.removed, creates: [], changes: r.lines.map(l => ({ row: "", title: l.title, fields: [{ name: "", old: l.old, new: l.new }] })), notes: [...r.notes, ...(r.removed ? [`${r.removed} rows go.`] : []), ...r.skipped.slice(0, 50)] };
}
