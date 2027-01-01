// The pages of the official Editor after Staff, Clubs and Nation (continents, names, cfg files, weather), and the renaming of the names
// that cm0102.exe looks up (the new exe is made from the original one when the user asks for it).
import * as fs from "fs";
import * as path from "path";
import { createHash } from "crypto";
import { CMError, norm } from "../cm0102-core/db/binary";
import { Database, readJournal } from "../cm0102-core/db/database";
import { decodeText, encodeText } from "../cm0102-core/db/text";
import * as S from "../cm0102-core/db/schema";
import { withKeyRename, renameProblem, isKeyName } from "../cm0102-core/db/rules";
import { KEY_SLOTS } from "../cm0102-core/db/gamekeys";
import { KEY_SITES } from "../cm0102-core/db/keysites";
import { RenameEntry, RenameKind, ExePatch, NAMES_FILE, EXE_FILE, readNames, writeNames, readPatches, readExeInfo, writeExeInfo, signature, useNames, namesStatus } from "./names";
// @ts-ignore (plain JavaScript module)
import * as patcher from "../cm0102-core/exe/core/patcher";
import { refitCwc } from "./cwc";
import { refitSoutham } from "./southam";
import { refitCupNames } from "./cupnames";
import { refitEmptyRows } from "./emptyrows";
import { exeKeySlots, renameExeKeys } from "./exekeys";
import { ORIGINAL_EXE_SHA256, gameExesNear, exeKeyNames } from "../cm0102-core/db/gameexe";
import { renameNation } from "./build";
import { edClubSave, edCompSave } from "../cm0102-core/db/world";
import { edAwardSave, edColourSave } from "../cm0102-core/db/extras";
import { filterEuroCfg, euroNations } from "../cm0102-core/db/eurocfg";

const low = (s: string) => String(s ?? "").trim().toLowerCase();
const noJournal = (dir: string) => { const j = readJournal(dir); if (j) throw new CMError(`an earlier write to this database was interrupted - restore the backup ${j.backup} first`); };
const healthy = (db: Database) => { if (db.problems.length) throw new CMError("the database is damaged: " + db.problems.join("; ")); };
const readOpt = (dir: string, f: string) => { const p = path.join(dir, f); return fs.existsSync(p) ? fs.readFileSync(p) : null; };
function putText(b: Buffer, o: number, n: number, v: string, what: string) { const t = String(v ?? "").trim(); if (t.length > n - 1) throw new CMError(`${what} is longer than ${n - 1} letters`); encodeText(t, n).copy(b, o); }

// ---------------------------------------------------------------- renames of the names the exe looks up (names.ts keeps the list)
/** the new exe: its name, where it is made, the names changed so far, the original exe it comes from and whether it has to be made (again) */
export function exeSettings(dir: string): { exe: string; folder: string; renames: RenameEntry[]; patches: { id: string; note: string }[]; base: string; pending: boolean; exists: boolean } {
  const s = namesStatus(dir);
  return { exe: s.exe, folder: path.dirname(path.resolve(dir)), renames: s.renames, patches: s.patches.map(p => ({ id: p.id, note: p.note })), base: findBase(dir, readExeInfo(dir)) ?? "", pending: s.pending, exists: s.exists };
}
function cleanExeName(n: string): string {
  let t = String(n ?? "").trim();
  if (!t) throw new CMError("give the new exe a name");
  if (/[\\/:*?"<>|]/.test(t)) throw new CMError("the exe name cannot have \\ / : * ? \" < > |");
  if (!/\.exe$/i.test(t)) t += ".exe";
  if (/^(cm0102|cm0102_gdi)\.exe$/i.test(t)) throw new CMError("choose another name: cm0102.exe is the original exe and stays as it is");
  return t;
}
function sha(file: string): string { return createHash("sha256").update(fs.readFileSync(file)).digest("hex"); }
function checkBase(file: string): void {
  if (!fs.existsSync(file)) throw new CMError(`${file} is not there`);
  if (sha(file) !== ORIGINAL_EXE_SHA256) throw new CMError("that is not the original cm0102.exe 3.9.68 of the game (use the exe the game was installed with, before any patch)");
}
function findBase(dir: string, l: { base: string; exe: string }): string | null {
  if (l.base && fs.existsSync(l.base)) return l.base;
  const o = gameExesNear(dir).find(e => e.original && !/^cm0102_gdi/i.test(path.basename(e.file)) && path.basename(e.file).toLowerCase() !== l.exe.toLowerCase());
  return o ? o.file : null;
}
const slotIndex = (kind: string, name: string): number => (KEY_SLOTS as [string, string[]][]).findIndex(([k, ns]) => k === kind && ns.some(n => low(n) === low(name)));
const exeSlot = (kind: string, name: string): boolean => exeKeySlots().some(x => x.kind === kind && x.names.some(n => low(n) === low(name)));

const ADDED = 0x6dc000;
/** the changes that are not names: every one must find the original bytes, or no exe is made */
function applyPatches(file: string, patches: ExePatch[], notes: string[]): void {
  if (!patches.length) return;
  let b: Buffer = fs.readFileSync(file); const done = new Map<number, number>();   // two changes may need the same byte (Italian Cup: League Sizes and Promotion And Relegation), when both give it the same value
  if (patches.some(p => p.bytes.some(x => x.at >= ADDED)) && !(patcher as any).isExpanded(b)) b = Buffer.from((patcher as any).expand(b));   // new code needs the added part of the exe
  for (const p of patches) {
    for (const x of p.bytes) {
      const was = Buffer.from(x.old, "hex"), now = Buffer.from(x.new, "hex");
      if (was.length !== now.length || !was.length || x.at < 0 || x.at + was.length > b.length || was.some((v, i) => (done.has(x.at + i) ? done.get(x.at + i) !== now[i] : b[x.at + i] !== v))) throw new CMError(`${p.note}: the exe does not hold the expected bytes at 0x${x.at.toString(16)}, no exe was made`);
      now.copy(b, x.at); now.forEach((v, i) => done.set(x.at + i, v));
    }
    notes.push(p.note);
  }
  fs.writeFileSync(file, b);
}

/** the changes of the exe that follow the start year, the names or each other. Create A Game calls it before it copies the draft */
export function refitExe(dir: string): void { refitCwc(dir); refitSoutham(dir); refitCupNames(dir); refitEmptyRows(dir); }
/** Makes the new exe from the original one with every name changed so far. It is written beside the target first, read back (each changed place looks
 *  for the new name, every other place for its old one) and only then takes the place of an earlier one. */
export function makeExe(dir: string, name?: string, base?: string): { file: string; changed: number; notes: string[] } {
  refitExe(dir); const info = readExeInfo(dir), renames = readNames(dir), patches = readPatches(dir);
  const exe = cleanExeName(name || info.exe);
  const from = base?.trim() || findBase(dir, { base: info.base, exe });
  if (!from) throw new CMError("choose the original cm0102.exe of the game: it was not found next to the Data folder");
  checkBase(from);
  const out = path.join(path.dirname(path.resolve(dir)), exe), tmp = out + ".tmp";
  if (path.resolve(out).toLowerCase() === path.resolve(from).toLowerCase()) throw new CMError("choose another name for the new exe");
  if (fs.existsSync(out) && exe.toLowerCase() !== info.exe.toLowerCase()) throw new CMError(`${exe} is there already and was not made for this database: choose another name`);
  let changed = 0, notes: string[] = [];
  try {
    if (!renames.length) { fs.copyFileSync(from, tmp); fs.chmodSync(tmp, 0o666); if (!patches.length) notes = ["No name is changed: the new exe is a copy of the original."]; else applyPatches(tmp, patches, notes); }
    else {
      const r = renameExeKeys(from, tmp, renames.map(x => ({ kind: x.kind, from: x.from, to: x.to }))); changed = r.changed; notes = r.notes;
      applyPatches(tmp, patches, notes);
      const keys = (f: string) => exeKeyNames({ file: f, original: false, bytes: fs.readFileSync(f) }, KEY_SLOTS as [string, string[]][], KEY_SITES);
      const a = keys(from), b = keys(tmp);
      if (!a || !b) throw new CMError("the new exe could not be read back");
      const want = new Map(renames.map(x => [slotIndex(x.kind, x.from), low(x.to)] as [number, string]));
      // a second spelling that is the first name of another slot is changed with that other slot ("Belgian Third Division A" is also a spelling of "Belgian Third Division")
      const slots = KEY_SLOTS as [string, string[]][], first = new Map(slots.map(([k, ns], i) => [k + "|" + ns[0], i] as [string, number]).reverse());
      const now = (i: number, n: string) => { const own = (x: string) => first.get(slots[i][0] + "|" + x), j = own(n) ?? own(slots[i][1][0])!, to = want.get(j); return to === undefined || slots[j][1].some(x => low(x) === to) ? low(n) : to; };
      const wrong = a.findIndex((x, i) => { const ok = new Set(slots[i][1].filter(n => x.includes(low(n))).map(n => now(i, n))); return ok.size !== b[i].length || b[i].some(n => !ok.has(n)); });
      if (wrong >= 0) throw new CMError(`the new exe was not kept: it does not look for the right name at "${(KEY_SLOTS as [string, string[]][])[wrong][1][0]}"`);
    }
    try { if (fs.existsSync(out)) fs.chmodSync(out, 0o666); fs.renameSync(tmp, out); }
    catch (e: any) { throw new CMError(`${exe} cannot be written (${e?.code ?? e?.message}): close the game if it is running and try again`); }
  } finally { try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch { /* stays */ } }
  writeExeInfo(dir, { exe, base: from, made: signature(renames, patches) });
  return { file: out, changed, notes };
}

const inQuotes = (s: string) => new RegExp('"' + s.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + '"', "g");
/** a club's name also stands in euro.cfg (a line of its own) and, in quotes, in player_setup.cfg and pundit.cfg */
function clubNameInCfg(dir: string, from: string, to: string): string[] {
  const notes: string[] = [];
  const change = (f: string, re: RegExp, by: string) => {
    const p = path.join(dir, f); if (!fs.existsSync(p)) return;
    const txt = fs.readFileSync(p, "latin1"), hits = txt.match(re)?.length ?? 0; if (!hits) return;
    try { fs.chmodSync(p, 0o666); } catch { /* ok */ }
    fs.writeFileSync(p, txt.replace(re, () => by), "latin1");
    notes.push(`${f}: "${from}" is now "${to}" in ${hits} place${hits > 1 ? "s" : ""}.`);
  };
  change("euro.cfg", new RegExp("^" + from.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[ \\t]*(?=\\r?$)", "gmi"), to.trim());
  for (const f of ["player_setup.cfg", "pundit.cfg"]) change(f, inQuotes(from), '"' + to.trim() + '"');
  return notes;
}

export interface RenameArgs { kind: RenameKind; /** club / nation / competition / award / colour / continent row */ id: number; compKind?: "club" | "nation"; from: string; to: string }
/** The new name goes into the database at once. When the exe looks the old name up, the new one is written down for the new exe, which is made once at the
 *  end (makeExe); `pending` says that it is waiting. */
export function renameKey(dir: string, a: RenameArgs): { notes: string[]; pending: boolean } {
  noJournal(dir);
  const to = String(a.to ?? "").trim(), from = String(a.from ?? "").trim();
  if (!to) throw new CMError("the new name is empty");
  if (to === from) return { notes: [], pending: namesStatus(dir).pending };
  if (/[^\x20-\x7e\u00a0-\u00ff]/.test(to)) throw new CMError(`"${to}": only letters of the Western alphabet fit (the game's text is 8-bit)`);
  const old = readNames(dir), entry = old.find(r => r.kind === a.kind && low(r.to) === low(from)), orig = entry ? entry.from : from;
  const inExe = exeSlot(a.kind, orig);
  if (!inExe && isKeyName(a.kind, orig)) throw new CMError(`"${orig}" is a name the game looks for, but it cannot be changed in the exe: it stays as it is`);
  // the names as they will be; a name that is back at the original needs no change in the exe
  let next = old.filter(r => r !== entry);
  if (inExe && low(to) !== low(orig)) next = [...next, { kind: a.kind, from: orig, to }];
  const notes: string[] = [];
  const fail = (r: { ok: boolean; errors: string[] }) => { if (!r.ok) throw new CMError(r.errors.join(" ")); };
  const had = fs.existsSync(path.join(dir, NAMES_FILE)), changed = signature(next) !== signature(old);
  // the list first: a stop between the two leaves a name too many in the list, never a renamed record that nobody knows about
  if (changed) { if (!fs.existsSync(path.join(dir, EXE_FILE))) { const i = readExeInfo(dir); if (i.exe) writeExeInfo(dir, i); } writeNames(dir, [...old.filter(r => r !== entry || low(r.to) !== low(to)), ...next.filter(r => !old.includes(r))]); }
  useNames(dir, inExe ? [{ kind: a.kind, from: orig, to: from }, { kind: a.kind, from: orig, to }] : []);
  try {
    withKeyRename(orig, () => {
      switch (a.kind) {
        case "nation": notes.push(...renameNation(dir, from, to).notes); break;
        case "club": fail(edClubSave(dir, a.id, { long_name: to })); notes.push(...clubNameInCfg(dir, from, to)); break;
        case "comp": fail(edCompSave(dir, a.compKind ?? "club", a.id, { name: to })); break;
        case "award": fail(edAwardSave(dir, a.id, { name: to })); break;
        case "colour": fail(edColourSave(dir, a.id, { name: to })); break;
        case "continent": fail(contSave(dir, a.id, { name: to })); break;
      }
    });
    if (changed) writeNames(dir, next);
  } catch (e) {
    if (changed) { if (had) writeNames(dir, old); else try { fs.unlinkSync(path.join(dir, NAMES_FILE)); } catch { /* not there */ } }
    throw e;
  } finally { useNames(dir); }
  return { notes, pending: namesStatus(dir).pending };
}

// ---------------------------------------------------------------- continents (continent.dat, 198 bytes)
// name 4 (27), code 31 (4), nationality 35 (26), federation 61 (102), federation code 163 (27); the rest are numbers
const CONT = 198, CT_FIELDS: [string, number, number][] = [["name", 4, 27], ["code", 31, 4], ["nationality", 35, 26], ["federation", 61, 102], ["federation_code", 163, 27]];
export function edContList(dir: string) {
  const b = readOpt(dir, "continent.dat") ?? Buffer.alloc(0), out: { cont_id: number; name: string }[] = [];
  for (let i = 0; i < b.length / CONT; i++) out.push({ cont_id: i, name: decodeText(b, i * CONT + 4, 27) });
  return out;
}
export function edContGet(dir: string, id: number) {
  const b = readOpt(dir, "continent.dat"); if (!b || !(id >= 0 && id < b.length / CONT)) throw new CMError(`continent ${id} does not exist`);
  const r: any = { cont_id: id }; for (const [k, o, n] of CT_FIELDS) r[k] = decodeText(b, id * CONT + o, n);
  const nb = readOpt(dir, "nation.dat") ?? Buffer.alloc(0), nat: string[] = [];
  for (let i = 0; i < nb.length / S.NATION_SIZE; i++) if (nb.readInt32LE(i * S.NATION_SIZE + 113) === id) nat.push(decodeText(nb, i * S.NATION_SIZE + 4, 51));
  r.nations = nat.sort((x, y) => x.localeCompare(y)); return r;
}
export function contSave(dir: string, id: number, f: Record<string, string>) {
  noJournal(dir); const db = new Database(dir); healthy(db);
  const file = path.join(dir, "continent.dat"), b = fs.readFileSync(file);
  if (!(id >= 0 && id < b.length / CONT)) throw new CMError(`continent ${id} does not exist`);
  const errors: string[] = [];
  for (const [k, o, n] of CT_FIELDS) if (k in f) {
    try {
      if (k === "name") { if (!f.name.trim()) throw new CMError("the continent needs a name"); const old = decodeText(b, id * CONT + 4, 27); if (low(old) !== low(f.name)) { const p = renameProblem("continent", old, f.name); if (p) throw new CMError(p); } }
      putText(b, id * CONT + o, n, f[k], k.replace("_", " "));
    } catch (e: any) { errors.push(e.message); }
  }
  if (errors.length) return { ok: false, errors, backup: "" };
  db.extra.set("continent.dat", b);
  const backup = db.save() ?? "";
  if (!fs.readFileSync(file).equals(b)) throw new CMError(`verification failed - restore the backup ${backup}!`);
  return { ok: true, errors: [], backup };
}

// ---------------------------------------------------------------- the name tables (first, second and common names)
// record 60: text 4.. (51), own row number 51, nation 55, weight 59 (the game draws names by this weight)
const KINDS_NAME: S.NameKind[] = ["first", "second", "common"];
function nameKind(k: string): S.NameKind { if (!KINDS_NAME.includes(k as S.NameKind)) throw new CMError("unknown name table " + k); return k as S.NameKind; }
/** [row, text] sorted by text */
function sortedNames(db: Database, kind: S.NameKind): [number, string][] {
  const l = db.nameList[kind], out: [number, string][] = [];
  for (let i = 0; i < l.length; i++) if (l[i] !== "") out.push([i, l[i]]);
  return out.sort((a, b) => a[1].localeCompare(b[1]) || a[0] - b[0]);
}
export function edNameList(dir: string, kind: string, query: string, offset = 0, limit = 300) {
  const db = new Database(dir), k = nameKind(kind), q = norm(query || "").trim();
  let all = sortedNames(db, k); if (q) all = all.filter(r => norm(r[1]).includes(q));
  return { total: all.length, rows: all.slice(offset, offset + limit).map(r => ({ id: r[0], name: r[1] })) };
}
export function edNameGet(dir: string, kind: string, id: number) {
  const db = new Database(dir), k = nameKind(kind), b = db.names[k];
  if (!(id >= 0 && id < b.length / S.NAME_SIZE)) throw new CMError(`name ${id} does not exist`);
  const o = id * S.NAME_SIZE, nid = b.readInt32LE(o + 55);
  return { name_id: id, kind: k, text: decodeText(b, o, 51), nation: db.nationName(nid), weight: b[o + 59] };
}
export function edNameSave(dir: string, kind: string, id: number, f: Record<string, string>) {
  noJournal(dir); const db = new Database(dir); healthy(db);
  const k = nameKind(kind), b = db.names[k];
  if (!(id >= 0 && id < b.length / S.NAME_SIZE)) throw new CMError(`name ${id} does not exist`);
  const o = id * S.NAME_SIZE, errors: string[] = [];
  let nation = b.readInt32LE(o + 55), text = decodeText(b, o, 51);
  if ("nation" in f) { const t = String(f.nation ?? "").trim(); if (!t) nation = -1; else { const n = db.nationId.get(norm(t)); if (n === undefined) errors.push(`nation "${t}" is not in the database`); else nation = n; } }
  if ("text" in f) { const t = String(f.text ?? "").trim(); if (!t) errors.push("the name is empty"); else if (t.length > 50) errors.push("the name is longer than 50 letters"); else text = t; }
  if (!errors.length) {
    const list = db.nameList[k];
    for (let i = 0; i < list.length; i++) if (i !== id && low(list[i]) === low(text) && b.readInt32LE(i * S.NAME_SIZE + 55) === nation) { errors.push(`"${text}" is already in the table for this nation (row ${i})`); break; }
  }
  let w = b[o + 59];
  if ("weight" in f) { const n = Number(f.weight); if (!Number.isInteger(n) || n < 0 || n > 127) errors.push("weight must be a whole number 0-127"); else w = n; }
  if (errors.length) return { ok: false, errors, backup: "" };
  encodeText(text, 51).copy(b, o); b[o + 59] = w;
  const got = "nation" in f ? db.setNameNation(k, id, nation) : nation;
  db.dirty.add(S.NAME_FILE[k]);
  const backup = db.save() ?? "";
  const c = new Database(dir);
  if (c.problems.length || c.nameList[k][id] !== text) throw new CMError(`verification failed - restore the backup ${backup}!`);
  return { ok: true, errors: [], backup, notes: got === nation ? [] : [NO_NATION] };
}
/** why a name row stays without a nation: the game keeps one group of rows per nation, the last one (Database.setNameNation) */
const NO_NATION = "The name has no nation: the game keeps only names that stand together, and one alone would take the place of all the names of the nation.";
export function edNameAdd(dir: string, kind: string, text: string, nation: string, weight: number) {
  noJournal(dir); const db = new Database(dir); healthy(db);
  const k = nameKind(kind), t = String(text ?? "").trim();
  if (!t) throw new CMError("the name is empty"); if (t.length > 50) throw new CMError("the name is longer than 50 letters");
  let nid = -1; if (String(nation ?? "").trim()) { const n = db.nationId.get(norm(nation)); if (n === undefined) throw new CMError(`nation "${nation}" is not in the database`); nid = n; }
  if (!Number.isInteger(weight) || weight < 0 || weight > 127) throw new CMError("weight must be a whole number 0-127");
  const before = db.names[k].length / S.NAME_SIZE, id = db.getName(k, t, nid);
  if (id < before) throw new CMError(`"${t}" is in the table already (row ${id})`);
  db.names[k][id * S.NAME_SIZE + 59] = weight;
  const backup = db.save() ?? "";
  if (new Database(dir).nameList[k][id] !== t) throw new CMError(`verification failed - restore the backup ${backup}!`);
  return { ok: true, id, backup, notes: nid >= 0 && db.names[k].readInt32LE(id * S.NAME_SIZE + 55) !== nid ? [NO_NATION] : [] };
}

// ---------------------------------------------------------------- cfg files and the weather file
export function cfgFiles(dir: string): string[] { try { return fs.readdirSync(dir).filter(f => /\.cfg$/i.test(f)).sort((a, b) => a.localeCompare(b)); } catch { return []; } }
function cfgPath(dir: string, f: string): string { if (!/^[\w. -]+\.cfg$/i.test(f)) throw new CMError("that is not a cfg file"); const p = path.join(dir, f); if (!fs.existsSync(p)) throw new CMError(`${f} is not in the database folder`); return p; }
export function cfgRead(dir: string, f: string): string { return fs.readFileSync(cfgPath(dir, f), "latin1"); }
function euroProblems(dir: string, text: string): string[] {
  const db = new Database(dir), nat = euroNations(db.nbuf, db.cbuf, i => db.nations[i]);
  return filterEuroCfg(text, nat).dropped.map(d => d.header);
}
/** writes a cfg file (latin1); the old file goes to the backups (history.ts). A new euro.cfg header that the game cannot find stops the write: the game would hang at its start. */
export function cfgWrite(dir: string, f: string, text: string): { ok: boolean; errors: string[] } {
  noJournal(dir);
  const p = cfgPath(dir, f);
  if (/[^\x00-\xff]/.test(text)) return { ok: false, errors: ["the text has letters that the game's 8-bit text cannot hold"] };
  if (/^euro\.cfg$/i.test(f)) {
    const was = new Set(euroProblems(dir, fs.readFileSync(p, "latin1"))), bad = euroProblems(dir, text).filter(h => !was.has(h));
    if (bad.length) return { ok: false, errors: [`The game finds each "*" line of euro.cfg by the English name of a European nation of this database that has clubs, and hangs at its start when it cannot: ${bad.join(", ")}. Nothing was saved.`] };
  }
  try { fs.chmodSync(p, 0o666); } catch { /* ok */ }
  fs.writeFileSync(p, text, "latin1");
  if (fs.readFileSync(p, "latin1") !== text) throw new CMError("verification failed: the file on disk differs");
  return { ok: true, errors: [] };
}

// ---------------------------------------------------------------- stadiums and team names for the pickers
export function edStadiumGet(dir: string, id: number) {
  const db = new Database(dir), st = readOpt(dir, "stadium.dat"), ci = readOpt(dir, "city.dat") ?? Buffer.alloc(0), SZ = 78, CI = 56;
  if (!st || !(id >= 0 && id < st.length / SZ)) throw new CMError(`stadium ${id} does not exist`);
  const cityLabel = (i: number) => { if (!(i >= 0 && i < ci.length / CI)) return ""; const nat = db.nationName(ci.readInt32LE(i * CI + 31)); return `${decodeText(ci, i * CI + 4, 26)}${nat ? ", " + nat : ""} (#${i})`; };
  const o = id * SZ, nb = st.readInt32LE(o + 72), users: string[] = [];
  for (let c = 0; c < db.nDom; c++) if (db.cbuf.readInt32LE(c * S.CLUB_SIZE + 105) === id) users.push(db.clubNames[c]);
  const nearby = nb >= 0 && nb < st.length / SZ ? `${decodeText(st, nb * SZ + 4, 51)} — ${cityLabel(st.readInt32LE(nb * SZ + 56)).replace(/ \(#\d+\)$/, "")} (#${nb})` : "";
  return { stadium_id: id, name: decodeText(st, o + 4, 51), city: cityLabel(st.readInt32LE(o + 56)), capacity: st.readInt32LE(o + 60), seating: st.readInt32LE(o + 64), expansion: st.readInt32LE(o + 68),
    nearby, roof: st[o + 76] ? "1" : "0", heating: st[o + 77] ? "1" : "0", clubs: users.join(", ") };
}
export function edTeamNames(dir: string, kind: "club" | "nation"): string[] {
  const db = new Database(dir), out: string[] = [];
  if (kind === "club") for (let i = 0; i < db.nDom; i++) out.push(db.clubNames[i]); else for (let i = 0; i < db.nNat; i++) out.push(db.clubName(db.nDom + i));
  return [...new Set(out.filter(Boolean))].sort((a, b) => a.localeCompare(b));
}
