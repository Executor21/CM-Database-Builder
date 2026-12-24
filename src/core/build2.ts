// CM Database Builder 1.6: the pages of the official Editor that were missing (continents, names, cfg files, weather),
// renaming of the names that cm0102.exe looks up (with a new exe made from the original), and the type-ahead search of the lists.
import * as fs from "fs";
import * as path from "path";
import { createHash } from "crypto";
import { CMError, norm } from "../cm0102-core/db/binary";
import { Database, readJournal } from "../cm0102-core/db/database";
import { decodeText, encodeText } from "../cm0102-core/db/text";
import * as S from "../cm0102-core/db/schema";
import { withKeyRename, renameProblem, isKeyName, KeyKind } from "../cm0102-core/db/rules";
import { exeKeySlots, renameExeKeys } from "./exekeys";
import { ORIGINAL_EXE_SHA256, gameExesNear } from "../cm0102-core/db/gameexe";
import { renameNation } from "./build";
import { edClubSave, edCompSave } from "../cm0102-core/db/world";
import { edAwardSave, edColourSave } from "../cm0102-core/db/extras";
import { filterEuroCfg, euroNations } from "../cm0102-core/db/eurocfg";

const low = (s: string) => String(s ?? "").trim().toLowerCase();
const noJournal = (dir: string) => { const j = readJournal(dir); if (j) throw new CMError(`an earlier write to this database was interrupted - restore the backup ${j.backup} first`); };
const healthy = (db: Database) => { if (db.problems.length) throw new CMError("the database is damaged: " + db.problems.join("; ")); };
const readOpt = (dir: string, f: string) => { const p = path.join(dir, f); return fs.existsSync(p) ? fs.readFileSync(p) : null; };
function putText(b: Buffer, o: number, n: number, v: string, what: string) { const t = String(v ?? "").trim(); if (t.length > n - 1) throw new CMError(`${what} is longer than ${n - 1} letters`); encodeText(t, n).copy(b, o); }

// ---------------------------------------------------------------- renames of the names the exe looks up
export type RenameKind = KeyKind;
export interface RenameEntry { kind: RenameKind; from: string; to: string }
export interface NamesLog { exe?: string; base?: string; renames: RenameEntry[] }
const LOGFILE = "builder_names.json";
function readLog(dir: string): NamesLog {
  try { const j = JSON.parse(fs.readFileSync(path.join(dir, LOGFILE), "utf8")); return { exe: j.exe, base: j.base, renames: Array.isArray(j.renames) ? j.renames : [] }; } catch { return { renames: [] }; }
}
function writeLog(dir: string, l: NamesLog): void { fs.writeFileSync(path.join(dir, LOGFILE), JSON.stringify(l, null, 1), "utf8"); }

/** the name of the new exe, where it is made and the names changed so far */
export function exeSettings(dir: string): { exe: string; folder: string; renames: RenameEntry[]; base: string } {
  const l = readLog(dir);
  let base = ""; try { base = findBase(dir, l) ?? ""; } catch { /* none */ }
  return { exe: l.exe ?? "", folder: path.dirname(dir), renames: l.renames, base };
}
function cleanExeName(n: string): string {
  let t = String(n ?? "").trim();
  if (!t) throw new CMError("give the new exe a name");
  if (/[\\/:*?"<>|]/.test(t)) throw new CMError("the exe name cannot have \\ / : * ? \" < > |");
  if (!/\.exe$/i.test(t)) t += ".exe";
  if (/^(cm0102|cm0102_gdi)\.exe$/i.test(t)) throw new CMError("choose another name: cm0102.exe is the original exe and stays as it is");
  return t;
}
/** sets the name of the new exe (and, once, the original exe it is made from) */
export function setExeName(dir: string, name: string, base?: string): { exe: string } {
  const l = readLog(dir); l.exe = cleanExeName(name);
  if (base) { checkBase(base); l.base = base; }
  writeLog(dir, l); return { exe: l.exe };
}
function sha(file: string): string { return createHash("sha256").update(fs.readFileSync(file)).digest("hex"); }
function checkBase(file: string): void {
  if (!fs.existsSync(file)) throw new CMError(`${file} is not there`);
  if (sha(file) !== ORIGINAL_EXE_SHA256) throw new CMError("that is not the original cm0102.exe 3.9.68 of the game (use the exe the game was installed with, before any patch)");
}
function findBase(dir: string, l: NamesLog): string | null {
  if (l.base && fs.existsSync(l.base)) return l.base;
  const o = gameExesNear(dir).find(e => e.original && !/^cm0102_gdi/i.test(path.basename(e.file)) && path.basename(e.file).toLowerCase() !== (l.exe ?? "").toLowerCase());
  return o ? o.file : null;
}
const slotOf = (kind: string, name: string): string[] | null => { const s = exeKeySlots().find(x => x.kind === kind && x.names.some(n => low(n) === low(name))); return s ? s.names : null; };

/** makes the new exe from the original one with every name changed so far */
export function makeExe(dir: string): { file: string; changed: number; notes: string[] } {
  const l = readLog(dir);
  if (!l.exe) throw new CMError("NEEDEXE: give the new exe a name first");
  const base = findBase(dir, l);
  if (!base) throw new CMError("NEEDBASE: choose the original cm0102.exe of the game");
  checkBase(base);
  const out = path.join(path.dirname(dir), l.exe);
  if (path.resolve(out).toLowerCase() === path.resolve(base).toLowerCase()) throw new CMError("choose another name for the new exe");
  if (!l.renames.length) { fs.copyFileSync(base, out); return { file: out, changed: 0, notes: ["No name was changed: the new exe is a copy of the original."] }; }
  const r = renameExeKeys(base, out, l.renames.map(x => ({ from: x.from, to: x.to })));
  return { file: out, changed: r.changed, notes: r.notes };
}

function euroLineRename(dir: string, from: string, to: string): string | null {
  const p = path.join(dir, "euro.cfg"); if (!fs.existsSync(p)) return null;
  const txt = fs.readFileSync(p, "latin1"), re = new RegExp("^" + from.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[ \\t]*(?=\\r?$)", "gmi");
  if (!re.test(txt)) return null;
  try { fs.chmodSync(p, 0o666); } catch { /* ok */ }
  fs.copyFileSync(p, p + ".before-rename.bak");
  fs.writeFileSync(p, txt.replace(re, to.trim()), "latin1");
  return `euro.cfg: the line "${from}" is now "${to}".`;
}

export interface RenameArgs { kind: RenameKind; /** club / nation / competition / award / colour / continent row */ id: number; compKind?: "club" | "nation"; from: string; to: string }
/** The new name goes into the database; when the exe looks the old name up, it is changed too (a new exe is made). Throws "NEEDEXE:" / "NEEDBASE:" before anything is changed. */
export function renameKey(dir: string, a: RenameArgs): { exe: string | null; notes: string[] } {
  noJournal(dir);
  const to = String(a.to ?? "").trim(), from = String(a.from ?? "").trim();
  if (!to) throw new CMError("the new name is empty");
  if (low(to) === low(from) && to === from) return { exe: null, notes: [] };
  const l = readLog(dir);
  const entry = l.renames.find(r => r.kind === a.kind && low(r.to) === low(from));
  const orig = entry ? entry.from : from;
  const needsExe = slotOf(a.kind, orig) !== null;
  if (!needsExe && isKeyName(a.kind, orig)) throw new CMError(`"${orig}" is a name the game looks for, but this exe tool cannot change it: it stays as it is`);
  if (needsExe) {
    if (!l.exe) throw new CMError("NEEDEXE: give the new exe a name first");
    const base = findBase(dir, l); if (!base) throw new CMError("NEEDBASE: choose the original cm0102.exe of the game");
    checkBase(base);
    // the exe must be able to take the new name (8-bit text) before the database changes
    if (/[^\x20-\x7e\u00a0-\u00ff]/.test(to)) throw new CMError(`"${to}": only letters of the Western alphabet fit (the exe's text is 8-bit)`);
  }
  const notes: string[] = [];
  const fail = (r: { ok: boolean; errors: string[] }) => { if (!r.ok) throw new CMError(r.errors.join(" ")); };
  withKeyRename(orig, () => {
    switch (a.kind) {
      case "nation": { const r = renameNation(dir, from, to); notes.push(...r.notes); break; }
      case "club": fail(edClubSave(dir, a.id, { long_name: to })); { const n = euroLineRename(dir, from, to); if (n) notes.push(n); } break;
      case "comp": fail(edCompSave(dir, a.compKind ?? "club", a.id, { name: to })); break;
      case "award": fail(edAwardSave(dir, a.id, { name: to })); break;
      case "colour": fail(edColourSave(dir, a.id, { name: to })); break;
      case "continent": fail(contSave(dir, a.id, { name: to })); break;
    }
  });
  if (needsExe) {
    if (entry) { if (low(to) === low(entry.from)) l.renames = l.renames.filter(r => r !== entry); else entry.to = to; }
    else l.renames.push({ kind: a.kind, from: orig, to });
    writeLog(dir, l);
    const m = makeExe(dir); notes.push(`${path.basename(m.file)} was made (${l.renames.length} name${l.renames.length === 1 ? "" : "s"} changed in it).`);
    return { exe: m.file, notes };
  }
  return { exe: null, notes };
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
  encodeText(text, 51).copy(b, o); b.writeInt32LE(nation, o + 55); b[o + 59] = w;
  db.dirty.add(S.NAME_FILE[k]);
  const backup = db.save() ?? "";
  const c = new Database(dir);
  if (c.problems.length || c.nameList[k][id] !== text) throw new CMError(`verification failed - restore the backup ${backup}!`);
  return { ok: true, errors: [], backup };
}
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
  return { ok: true, id, backup };
}

// ---------------------------------------------------------------- cfg files and the weather file
export function cfgFiles(dir: string): string[] { try { return fs.readdirSync(dir).filter(f => /\.cfg$/i.test(f)).sort((a, b) => a.localeCompare(b)); } catch { return []; } }
function cfgPath(dir: string, f: string): string { if (!/^[\w. -]+\.cfg$/i.test(f)) throw new CMError("that is not a cfg file"); const p = path.join(dir, f); if (!fs.existsSync(p)) throw new CMError(`${f} is not in the database folder`); return p; }
export function cfgRead(dir: string, f: string): string { return fs.readFileSync(cfgPath(dir, f), "latin1"); }
function euroProblems(dir: string, text: string): string[] {
  const db = new Database(dir), nat = euroNations(db.nbuf, db.cbuf, i => db.nations[i]);
  return filterEuroCfg(text, nat).dropped.map(d => d.header);
}
/** writes a cfg file (latin1); a copy of the old file is kept the first time (<name>.before-edit.bak). A new euro.cfg header that the game cannot find stops the write: the game would hang at its start. */
export function cfgWrite(dir: string, f: string, text: string): { ok: boolean; errors: string[] } {
  noJournal(dir);
  const p = cfgPath(dir, f);
  if (/[^\x00-\xff]/.test(text)) return { ok: false, errors: ["the text has letters that the game's 8-bit text cannot hold"] };
  if (/^euro\.cfg$/i.test(f)) {
    const was = new Set(euroProblems(dir, fs.readFileSync(p, "latin1"))), bad = euroProblems(dir, text).filter(h => !was.has(h));
    if (bad.length) return { ok: false, errors: [`The game finds each "*" line of euro.cfg by the English name of a European nation of this database that has clubs, and hangs at its start when it cannot: ${bad.join(", ")}. Nothing was saved.`] };
  }
  try { fs.chmodSync(p, 0o666); } catch { /* ok */ }
  const bak = p + ".before-edit.bak"; if (!fs.existsSync(bak)) fs.copyFileSync(p, bak);
  fs.writeFileSync(p, text, "latin1");
  if (fs.readFileSync(p, "latin1") !== text) throw new CMError("verification failed: the file on disk differs");
  return { ok: true, errors: [] };
}

// ---------------------------------------------------------------- type-ahead: where in the sorted list a name that starts with the typed letters is
export function edFindPrefix(dir: string, tab: string, kind: string, prefix: string): number {
  const db = new Database(dir), p = norm(prefix || "").trim(); if (!p) return -1;
  let names: [number, string][] = [];
  if (tab === "staff") {
    for (let sid = 0; sid < db.nStaff; sid++) { if (kind === "players" ? db.po(sid) < 0 : !db.hasNp(sid)) continue; names.push([sid, db.fullName(sid)]); }
    names.sort((a, b) => a[1].localeCompare(b[1]) || a[0] - b[0]);
  } else if (tab === "clubs") {
    for (let c = 0; c < db.nDom; c++) names.push([c, db.clubNames[c]]);
    names.sort((a, b) => a[1].localeCompare(b[1]) || a[0] - b[0]);
  } else if (tab === "first" || tab === "second" || tab === "cmn") names = sortedNames(db, nameKind(tab === "cmn" ? "common" : tab));
  else throw new CMError("no type-ahead for " + tab);
  const i = names.findIndex(r => norm(r[1]).startsWith(p));
  return i;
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
