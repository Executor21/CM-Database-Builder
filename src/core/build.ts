// Builder: adds new clubs and nations to a database (rows at the end of club.dat / nation.dat, national teams in nat_club.dat).
// The row logic is the one "Adapt To CM0102" uses (adapt.ts addNewClubs / new nations), made to work on one folder in place:
// Database.save() writes a backup and a journal, every file is replaced atomically, and the result is re-read and checked.
import * as fs from "fs";
import * as path from "path";
import { CMError, norm } from "../cm0102-core/db/binary";
import { encodeText, decodeText } from "../cm0102-core/db/text";
import { Database } from "../cm0102-core/db/database";
import * as S from "../cm0102-core/db/schema";
import { HIST_FILE, HIST_SIZE } from "../cm0102-core/db/editor";
import { euroNations } from "../cm0102-core/db/eurocfg";
import { renameProblem } from "../cm0102-core/db/rules";
import { setEuroPending } from "./preflight";

const CLUB = S.CLUB_SIZE, NATION = S.NATION_SIZE;
const T_CLUB = 0, T_NATCLUB = 1, T_NATION = 4;
/** the club record's slots for people and other lists that must be empty ("nobody works at the club") */
const CLUB_EMPTY_SLOTS: [number, number][] = [[155, 6], [191, 1], [195, 3], [207, 1], [211, 1], [215, 50], [415, 5], [435, 7], [463, 3], [480, 20]];

export interface NewClub { name: string; short?: string; nation: string; division?: string; reputation?: number; cash?: number; /** row of the file it came from (for messages) */ row?: number }
export interface NewNation { name: string; short?: string; three: string; nationality?: string; like?: string; /** continent of the nation (default: the continent of the nation it is copied from) */ continent?: string; reputation?: number; row?: number }
/** all the mistakes of a list at once (at most 25 lines), so a file is corrected in one go */
function stopOn(errors: string[]): void { if (errors.length) throw new CMError((errors.length > 1 ? `${errors.length} problems, nothing was added:\n` : "") + errors.slice(0, 25).join("\n") + (errors.length > 25 ? `\n… and ${errors.length - 25} more` : "")); }
const C_STADIUM = 105, C_RIVALS = 179;
export interface BuildResult { added: number; ids: number[]; backup: string; notes: string[] }

function healthy(db: Database): void {
  if (db.problems.length) throw new CMError("the database has problems: " + db.problems.join("; "));
}
function put(b: Buffer, o: number, text: string, n: number, what: string): void {
  const v = text.trim();
  if (!v) throw new CMError(`${what} is empty`);
  if (Buffer.byteLength(v, "latin1") > n - 1) throw new CMError(`${what} "${v}" is too long (${n - 1} letters at most)`);
  encodeText(v, n).copy(b, o);
}

/** the national teams follow the clubs in one id range (nDom .. nDom+nNat-1): when clubs are added their ids move up */
function shiftNationalTeamIds(db: Database, from: number, by: number): void {
  // staff whose club is a national team
  for (let sid = 0; sid < db.nStaff; sid++) {
    for (const ptr of [S.S_CLUB, S.S_NATION_CONTRACTED]) {   // a person's club and the national team that has them under contract
      const o = db.so(sid) + ptr, v = db.sbuf.readInt32LE(o);
      if (v >= from) db.sbuf.writeInt32LE(v + by, o);
    }
  }
  // favourite / disliked clubs of people, and rivals of the national teams
  for (let s = 0; s < db.nStaff; s++) { const p = db.prefsOff(s); if (p >= 0) for (let k = 0; k < 6; k++) { const v = db.sbuf.readInt32LE(p + 4 * k); if (v >= from) db.sbuf.writeInt32LE(v + by, p + 4 * k); } }
  for (const b of [db.cbuf, db.ncbuf]) for (let c = 0; c + CLUB <= b.length; c += CLUB) for (let k = 0; k < 3; k++) { const o = c + C_RIVALS + 4 * k, v = b.readInt32LE(o); if (v >= from) b.writeInt32LE(v + by, o); }
  // national competition history: winners / runners-up that are national teams
  const h = path.join(db.dir, "nation_comp_history.dat");
  if (fs.existsSync(h)) {
    const b = Buffer.from(fs.readFileSync(h));
    for (let i = 0; i + 26 <= b.length; i += 26) for (const o of [10, 14, 18, 22]) { const v = b.readInt32LE(i + o); if (v >= from) b.writeInt32LE(v + by, i + o); }
    db.extra.set("nation_comp_history.dat", b);
  }
  // staff career history: a row whose club is a national team
  const sh = path.join(db.dir, HIST_FILE);
  if (fs.existsSync(sh)) {
    const b = Buffer.from(fs.readFileSync(sh));
    for (let i = 0; i + HIST_SIZE <= b.length; i += HIST_SIZE) { const v = b.readInt32LE(i + 10); if (v >= from) b.writeInt32LE(v + by, i + 10); }
    db.extra.set(HIST_FILE, b);
  }
}

function verify(dir: string, expectClubs: number, expectNations: number, expectNat: number): void {
  const c = new Database(dir);
  if (c.problems.length) throw new CMError("verification failed: " + c.problems.join("; "));
  if (c.nDom !== expectClubs || c.nations.length !== expectNations || c.nNat !== expectNat)
    throw new CMError(`verification failed: ${c.nDom} clubs, ${c.nations.length} nations, ${c.nNat} national teams instead of ${expectClubs}, ${expectNations}, ${expectNat}`);
}

/** Adds clubs. A club row is copied from a club of the same nation (or any club) and emptied: no people, no stadium link, no rivals. */
export function addClubs(dir: string, list: NewClub[]): BuildResult {
  const db = new Database(dir); healthy(db);
  if (!list.length) throw new CMError("no club to add");
  const nDom0 = db.nDom, nNat0 = db.nNat, nN = db.nations.length, notes: string[] = [], rows: Buffer[] = [], seen = new Set(db.clubNames.map(norm));
  const divOf = (name: string): number => { const i = db.comps.findIndex(c => norm(c) === norm(name)); if (i < 0) throw new CMError(`competition "${name}" is not in the database`); return i; };
  const errors: string[] = [];
  list.forEach((it, i) => {
    const at = it.row ? `row ${it.row}: ` : list.length > 1 ? `club ${i + 1}: ` : "";
    try {
      if (!String(it.name ?? "").trim()) throw new CMError("the club needs a name");
      const nat = db.nationId.get(norm(it.nation ?? ""));
      if (nat === undefined) throw new CMError(String(it.nation ?? "").trim() ? `nation "${it.nation}" is not in the database` : `"${it.name}" needs a nation`);
      if (seen.has(norm(it.name))) throw new CMError(`a club called "${it.name}" exists already: club names must stay unique`);
      seen.add(norm(it.name));
      if (it.reputation !== undefined && !(Number.isInteger(it.reputation) && it.reputation >= 0 && it.reputation <= 10000)) throw new CMError(`the reputation of "${it.name}" must be a whole number 0 to 20 (or 21 to 10000 on the game's own scale)`);
      if (it.cash !== undefined && !(Number.isInteger(it.cash) && it.cash >= -99999999 && it.cash <= 149999999)) throw new CMError(`the cash of "${it.name}" must be a whole number, at most 149999999`);
      const keyed = renameProblem("club", "", it.name); if (keyed) throw new CMError(keyed);
      // the row is copied from a club of the nation, best one that plays in no division (as Adapt does)
      let tpl = -1, any = -1;
      for (let r = 0; r < nDom0 && tpl < 0; r++) { if (db.cbuf.readInt32LE(r * CLUB + S.C_NATION) !== nat) continue; if (any < 0) any = r; if (db.cbuf.readInt32LE(r * CLUB + S.C_DIV) < 0) tpl = r; }
      if (tpl < 0) tpl = any < 0 ? 0 : any;
      const t = Buffer.from(db.cbuf.subarray(tpl * CLUB, (tpl + 1) * CLUB));
      t.writeInt32LE(nDom0 + rows.length, 0);
      put(t, S.C_NAME, it.name, 51, "the club name"); put(t, S.C_SHORT, it.short?.trim() || it.name.trim().slice(0, 25), 26, "the short name");
      for (const [off, n] of CLUB_EMPTY_SLOTS) for (let k = 0; k < n; k++) t.writeInt32LE(-1, off + 4 * k);
      t.writeInt32LE(-2, C_STADIUM); for (let k = 0; k < 3; k++) t.writeInt32LE(-2, C_RIVALS + 4 * k);   // its own stadium and rivals are chosen later (4,532 clubs of the SI database have no stadium either)
      const div = it.division?.trim() ? divOf(it.division) : -2;
      t.writeInt32LE(div, S.C_DIV); t.writeInt32LE(div, S.C_LASTDIV); t.writeInt32LE(-2, S.C_RESDIV);
      t.writeInt32LE(nat, S.C_NATION);
      if (it.reputation !== undefined) t.writeInt16LE(it.reputation <= 20 ? it.reputation * 500 : it.reputation, S.C_REP)   // 0-20 as the rest of the app shows it;
      if (it.cash !== undefined) t.writeInt32LE(it.cash, S.C_CASH);
      const p = nat * NATION + S.N_CLUBS; db.nbuf.writeUInt16LE(db.nbuf.readUInt16LE(p) + 1, p);
      rows.push(t);
    } catch (e: any) { errors.push(at + e.message); }
  });
  stopOn(errors);
  const c = rows.length;
  // national teams (nat_club.dat) get ids behind the new clubs
  for (let i = 0; i < nNat0; i++) db.ncbuf.writeInt32LE(nDom0 + c + i, i * CLUB);
  shiftNationalTeamIds(db, nDom0, c);
  db.cbuf = Buffer.concat([db.cbuf, ...rows]); db.nDom = nDom0 + c;
  db.setIndex(T_CLUB, db.nDom);
  for (const f of ["club.dat", "nat_club.dat", "nation.dat"]) db.dirty.add(f);
  notes.push(`${c} club${c > 1 ? "s" : ""} added; the ${nNat0} national teams moved up by ${c} ids.`);
  const backup = db.save() ?? "";
  verify(dir, nDom0 + c, nN, nNat0);
  return { added: c, ids: rows.map((_, i) => nDom0 + i), backup, notes };
}

/** Adds nations, each with a senior and an under-21 team in nat_club.dat. The row is copied from `like` (default: a nation of the least reputation). */
export function addNations(dir: string, list: NewNation[]): BuildResult {
  const db = new Database(dir); healthy(db);
  if (!list.length) throw new CMError("no nation to add");
  const N0 = db.nations.length, nDom = db.nDom, nNat0 = db.nNat, notes: string[] = [];
  if (nNat0 !== 2 * N0) throw new CMError("nat_club.dat does not hold two teams per nation: nations cannot be added to this database");
  const nb = db.nbuf, nc = db.ncbuf, rows: Buffer[] = [], seniors: Buffer[] = [], u21s: Buffer[] = [], seen = new Set(db.nations.map(norm));
  const clear = (r: Buffer) => { for (let k = 0; k < 71; k++) r.writeInt32LE(-1, 191 + 4 * k); for (let k = 0; k < 3; k++) { r.writeInt32LE(-1, 155 + 4 * k); r.writeInt32LE(-1, 167 + 4 * k); } };
  const cont = fs.existsSync(path.join(dir, "continent.dat")) ? fs.readFileSync(path.join(dir, "continent.dat")) : Buffer.alloc(0);
  const conts = Array.from({ length: Math.floor(cont.length / 198) }, (_, i) => decodeText(cont, i * 198 + 4, 27));
  const errors: string[] = [], codes = new Set(db.nations.map((_, i) => decodeText(nb, i * NATION + 83, 4).toUpperCase()));
  list.forEach((it, i) => {
    const at = it.row ? `row ${it.row}: ` : list.length > 1 ? `nation ${i + 1}: ` : "";
    try {
      if (!String(it.name ?? "").trim()) throw new CMError("the nation needs a name");
      if (seen.has(norm(it.name))) throw new CMError(`a nation called "${it.name}" exists already`);
      seen.add(norm(it.name));
      const keyed = renameProblem("nation", "", it.name); if (keyed) throw new CMError(keyed);
      const three = String(it.three ?? "").trim().toUpperCase(); if (three.length !== 3) throw new CMError(`"${it.name}" needs a three letter name with exactly three letters`);
      if (codes.has(three)) throw new CMError(`the three letter name ${three} belongs to another nation`);
      codes.add(three);
      let best = it.like?.trim() ? db.nationId.get(norm(it.like)) ?? -1 : -1, ci = -1;
      if (it.like?.trim() && best < 0) throw new CMError(`nation "${it.like}" (the one to copy) is not in the database`);
      if (it.continent?.trim()) { ci = conts.findIndex(c => norm(c) === norm(it.continent!)); if (ci < 0) throw new CMError(`continent "${it.continent}" is not in the database: ${conts.join(", ")}`); }
      if (best < 0 && ci < 0) throw new CMError(`choose the continent of "${it.name}" (or a nation to copy): a nation without a continent never plays`);
      // without a nation to copy: the nation of the continent with the least reputation
      if (best < 0) { let bs = 1e9; for (let n = 0; n < N0; n++) { if (nb.readInt32LE(n * NATION + 113) !== ci) continue; const sc = nb.readInt16LE(n * NATION + 142); if (sc < bs) { bs = sc; best = n; } } }
      if (best < 0) throw new CMError(`${it.continent} has no nation to copy: choose one`);
      const r = Buffer.from(nb.subarray(best * NATION, (best + 1) * NATION));
      if (ci >= 0) r.writeInt32LE(ci, 113);
      else if (!(r.readInt32LE(113) >= 0)) throw new CMError(`"${it.like}" has no continent: choose the continent of "${it.name}"`);
      r.writeInt32LE(N0 + rows.length, 0);
      put(r, 4, it.name, 51, "the nation name"); put(r, 56, it.short?.trim() || it.name.trim().slice(0, 25), 26, "the short name");
      put(r, 83, three, 4, "the three letter name"); put(r, 87, it.nationality?.trim() || it.name.trim().slice(0, 25), 26, "the nationality");
      r.writeUInt16LE(0, 134); r.writeInt32LE(0, 136);
      for (const o of [272, 276, 280]) r.writeInt32LE(-2, o);
      r.writeInt32LE(-2, 122); r.writeInt32LE(-2, 128);   // no capital and no national stadium of the copied nation
      const sN = Buffer.from(nc.subarray(best * CLUB, (best + 1) * CLUB)), uN = Buffer.from(nc.subarray((N0 + best) * CLUB, (N0 + best + 1) * CLUB));
      for (const t of [sN, uN]) { put(t, 4, it.name, 51, "the team name"); put(t, 56, it.short?.trim() || it.name.trim().slice(0, 25), 26, "the team short name"); t.writeInt32LE(N0 + rows.length, 83); clear(t); }
      rows.push(r); seniors.push(sN); u21s.push(uN);
      notes.push(`"${it.name.trim()}" is in ${conts[r.readInt32LE(113)] ?? "?"}, with the settings of ${db.nations[best]}.`);
    } catch (e: any) { errors.push(at + e.message); }
  });
  stopOn(errors);
  const k = rows.length;
  const oldS = nc.subarray(0, N0 * CLUB), oldU = Buffer.from(nc.subarray(N0 * CLUB));
  for (let i = 0; i < N0; i++) oldU.writeInt32LE(nDom + N0 + k + i, i * CLUB);   // the under-21 teams move up by the new senior teams
  seniors.forEach((t, j) => t.writeInt32LE(nDom + N0 + j, 0));
  u21s.forEach((t, j) => t.writeInt32LE(nDom + N0 + k + N0 + j, 0));
  // ids of the old under-21 teams (nDom+N0 ..) move up by k everywhere they are used
  shiftNationalTeamIds(db, nDom + N0, k);
  db.ncbuf = Buffer.concat([oldS, ...seniors, oldU, ...u21s]); db.nNat = db.ncbuf.length / CLUB;
  db.nbuf = Buffer.concat([nb, ...rows]);
  db.nations = db.nations.concat(rows.map(r => decodeText(r, 4, 51)));
  db.setIndex(T_NATION, N0 + k); db.setIndex(T_NATCLUB, db.nNat);
  for (const f of ["nat_club.dat", "nation.dat"]) db.dirty.add(f);
  notes.push(`${k} nation${k > 1 ? "s" : ""} added with a senior and an under-21 team each.`);
  const backup = db.save() ?? "";
  verify(dir, nDom, N0 + k, 2 * (N0 + k));
  return { added: k, ids: rows.map((_, i) => N0 + i), backup, notes };
}

// ---------------------------------------------------------------- new clubs / nations from a table, renaming a nation
import { readTable } from "../cm0102-core/db/tableio";

const plainKey = (k: string) => k.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
const col = (r: Record<string, string>, ...names: string[]): string => { for (const k of Object.keys(r)) if (names.includes(plainKey(k)) && String(r[k] ?? "").trim() !== "") return String(r[k]).trim(); return ""; };
const numOf = (v: string): number | undefined => v === "" ? undefined : Number(v.replace(/\s/g, ""));

/** New clubs from an xlsx/csv: columns name (or long name), short name, nation, division, reputation, cash. Nothing is written when a row is wrong; every wrong row is listed. */
export async function importNewClubs(dir: string, file: string): Promise<BuildResult> {
  const { rows } = await readTable(file);
  if (!rows.length) throw new CMError("there are no data rows in the file");
  if (!rows.some(r => col(r, "name", "longname", "club"))) throw new CMError(`the file has no column "Name" (its columns: ${Object.keys(rows[0]).join(", ")})`);
  return addClubs(dir, rows.map((r, i) => ({ row: i + 2, name: col(r, "name", "longname", "club"), short: col(r, "shortname", "short") || undefined, nation: col(r, "nation"), division: col(r, "division") || undefined, reputation: numOf(col(r, "reputation")), cash: numOf(col(r, "cash")) })));
}
/** New nations from an xlsx/csv: columns name, short name, three letter name, nationality, continent, copy from (a nation whose settings are copied). */
export async function importNewNations(dir: string, file: string): Promise<BuildResult> {
  const { rows } = await readTable(file);
  if (!rows.length) throw new CMError("there are no data rows in the file");
  if (!rows.some(r => col(r, "name", "nation"))) throw new CMError(`the file has no column "Name" (its columns: ${Object.keys(rows[0]).join(", ")})`);
  return addNations(dir, rows.map((r, i) => ({ row: i + 2, name: col(r, "name", "nation"), short: col(r, "shortname", "short") || undefined, three: col(r, "threelettername", "threeletter", "three", "code"), nationality: col(r, "nationality") || undefined, continent: col(r, "continent") || undefined, like: col(r, "copyfrom", "like") || undefined })));
}

/** Writes euro.cfg (latin1). Clears a read-only mark and tries again a few times (another program may hold the file for a moment). With null it only checks that the file can be opened for writing. */
function writeCfg(file: string, text: string | null): void {
  let last: any = null;
  for (let i = 0; i < 5; i++) {
    try {
      try { fs.chmodSync(file, 0o666); } catch { /* not allowed or not needed */ }
      if (text === null) { fs.closeSync(fs.openSync(file, "r+")); return; }
      fs.writeFileSync(file, text, "latin1"); return;
    } catch (e) { last = e; const end = Date.now() + 300; while (Date.now() < end) { /* wait */ } }
  }
  throw new CMError(`euro.cfg cannot be written (${last?.code ?? last?.message}). Close every program that uses the Data folder (the game, Notepad, the Database Tool), take the read-only mark off the file (right-click, Properties) and try again. Nothing was changed.`);
}

/**
 * Renames a nation in the database (its row and its two national teams). The game finds a nation by its English name, so the
 * result needs an exe that looks for the new name: pass the original exe and where to write the changed copy (see exekeys.ts).
 * Without the exe the new name is only safe for nations the exe does not look up (new ones).
 */
export function renameNation(dir: string, from: string, to: string, exe?: { input: string; output: string }): { backup: string; exeChanged: number; notes: string[] } {
  const db = new Database(dir); healthy(db);
  const nid = db.nationId.get(norm(from));
  if (nid === undefined) throw new CMError(`nation "${from}" is not in the database`);
  if (db.nationId.has(norm(to)) && norm(to) !== norm(from)) throw new CMError(`a nation called "${to}" exists already`);
  const notes: string[] = [];
  let exeChanged = 0;
  // euro.cfg lists the clubs of each European nation under a header "*<nation>". The game finds the header's nation by its
  // English name; a header it cannot find makes the game hang while it loads ("Initialising game data"). Checked first,
  // so that nothing is changed when the file cannot be written.
  const cfgPath = path.join(dir, "euro.cfg");
  let cfgNew: string | null = null;
  if (fs.existsSync(cfgPath)) {
    const txt = fs.readFileSync(cfgPath, "latin1");
    // the header of this nation: "*<name>", or a line where this is the only European nation the game finds
    const euro = euroNations(db.nbuf, db.cbuf, i => db.nations[i] ?? ""), me = from.trim().toLowerCase();
    let hit = false;
    const out = txt.split("\n").map(l => {
      if (!l.startsWith("*")) return l;
      const t = l.trim().toLowerCase(), found = euro.filter(n => n.name && t.includes(n.name));
      if (t !== "*" + me && !(found.length === 1 && found[0].name === me)) return l;
      hit = true; return "*" + to.trim() + (l.endsWith("\r") ? "\r" : "");
    }).join("\n");
    if (hit) { cfgNew = out; writeCfg(cfgPath, null); }   // null: only tests that the file can be written
  }
  if (exe) {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { renameExeKeys } = require("./exekeys") as typeof import("./exekeys");
    const r = renameExeKeys(exe.input, exe.output, [{ from, to }]);
    exeChanged = r.changed; notes.push(`exe ${path.basename(exe.output)}: ${r.notes.join("; ")}`);
  }
  put(db.nbuf, nid * NATION + 4, to, 51, "the nation name");
  // the short name (shown in lists) follows when it was the same as the long name
  const shortOf = (b: Buffer, at: number) => decodeText(b, at, 26).trim();
  if (norm(shortOf(db.nbuf, nid * NATION + 56)) === norm(from) && to.trim().length <= 25) put(db.nbuf, nid * NATION + 56, to, 26, "the short nation name");
  db.nations[nid] = to.trim();
  const N = db.nations.length;
  for (const t of [nid, N + nid]) {
    put(db.ncbuf, t * CLUB + S.C_NAME, to, 51, "the team name");
    if (norm(shortOf(db.ncbuf, t * CLUB + S.C_SHORT)) === norm(from) && to.trim().length <= 25) put(db.ncbuf, t * CLUB + S.C_SHORT, to, 26, "the short team name");
  }
  db.dirty.add("nation.dat"); db.dirty.add("nat_club.dat");
  let backup = "";
  setEuroPending(cfgNew);   // the check before the save looks at euro.cfg as it will be: a name that makes the game hang is refused here
  try { backup = db.save() ?? ""; } finally { setEuroPending(null); }
  const c = new Database(dir);
  if (c.problems.length || c.nations[nid] !== to.trim()) throw new CMError("verification failed - restore the backup " + backup);
  notes.push(`nation "${from}" is now "${to}" in the database (nation row and both national teams).`);
  if (cfgNew !== null) {
    writeCfg(cfgPath, cfgNew);
    notes.push(`euro.cfg: the header "*${from}" is now "*${to}".`);
  }
  return { backup, exeChanged, notes };
}
