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

const CLUB = S.CLUB_SIZE, NATION = S.NATION_SIZE;
const T_CLUB = 0, T_NATCLUB = 1, T_NATION = 4;
/** the club record's slots for people and other lists that must be empty ("nobody works at the club") */
const CLUB_EMPTY_SLOTS: [number, number][] = [[155, 6], [191, 1], [195, 3], [207, 1], [211, 1], [215, 50], [415, 5], [435, 7], [463, 3], [480, 20]];

export interface NewClub { name: string; short?: string; nation: string; division?: string; reputation?: number; cash?: number }
export interface NewNation { name: string; short?: string; three: string; nationality?: string; like?: string; reputation?: number }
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
  const nb = db.nbuf;
  // staff whose club is a national team
  for (let sid = 0; sid < db.nStaff; sid++) {
    for (const ptr of [S.S_CLUB, S.S_NATION_CONTRACTED]) {   // a person's club and the national team that has them under contract
      const o = db.so(sid) + ptr, v = db.sbuf.readInt32LE(o);
      if (v >= from) db.sbuf.writeInt32LE(v + by, o);
    }
  }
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
  void nb;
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
  for (const it of list) {
    const nat = db.nationId.get(norm(it.nation));
    if (nat === undefined) throw new CMError(`nation "${it.nation}" is not in the database`);
    if (seen.has(norm(it.name))) throw new CMError(`a club called "${it.name}" exists already: club names must stay unique`);
    seen.add(norm(it.name));
    let tpl = -1;
    for (let r = 0; r < nDom0 && tpl < 0; r++) if (db.cbuf.readInt32LE(r * CLUB + S.C_NATION) === nat) tpl = r;
    if (tpl < 0) tpl = 0;
    const t = Buffer.from(db.cbuf.subarray(tpl * CLUB, (tpl + 1) * CLUB));
    t.writeInt32LE(nDom0 + rows.length, 0);
    put(t, S.C_NAME, it.name, 51, "the club name"); put(t, S.C_SHORT, it.short?.trim() || it.name.slice(0, 25), 26, "the short name");
    for (const [off, n] of CLUB_EMPTY_SLOTS) for (let k = 0; k < n; k++) t.writeInt32LE(-1, off + 4 * k);
    const div = it.division ? divOf(it.division) : -2;
    t.writeInt32LE(div, S.C_DIV); t.writeInt32LE(div, S.C_LASTDIV); t.writeInt32LE(-2, S.C_RESDIV);
    t.writeInt32LE(nat, S.C_NATION);
    if (it.reputation !== undefined) t.writeInt16LE(it.reputation, S.C_REP);
    if (it.cash !== undefined) t.writeInt32LE(it.cash, S.C_CASH);
    const p = nat * NATION + S.N_CLUBS; db.nbuf.writeUInt16LE(db.nbuf.readUInt16LE(p) + 1, p);
    rows.push(t);
  }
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
  for (const it of list) {
    if (seen.has(norm(it.name))) throw new CMError(`a nation called "${it.name}" exists already`);
    seen.add(norm(it.name));
    let best = it.like ? db.nationId.get(norm(it.like)) ?? -1 : -1;
    if (it.like && best < 0) throw new CMError(`nation "${it.like}" (the one to copy) is not in the database`);
    if (best < 0) { let bs = 1e9; for (let n = 0; n < N0; n++) { const sc = nb.readInt16LE(n * NATION + 142); if (sc < bs) { bs = sc; best = n; } } }
    const r = Buffer.from(nb.subarray(best * NATION, (best + 1) * NATION));
    r.writeInt32LE(N0 + rows.length, 0);
    put(r, 4, it.name, 51, "the nation name"); put(r, 56, it.short?.trim() || it.name.slice(0, 25), 26, "the short name");
    put(r, 83, it.three, 4, "the three letter name"); put(r, 87, it.nationality?.trim() || it.name, 26, "the nationality");
    r.writeUInt16LE(0, 134); r.writeInt32LE(0, 136);
    for (const o of [272, 276, 280]) r.writeInt32LE(-2, o);
    const sN = Buffer.from(nc.subarray(best * CLUB, (best + 1) * CLUB)), uN = Buffer.from(nc.subarray((N0 + best) * CLUB, (N0 + best + 1) * CLUB));
    for (const t of [sN, uN]) { put(t, 4, it.name, 51, "the team name"); put(t, 56, it.short?.trim() || it.name.slice(0, 25), 26, "the team short name"); t.writeInt32LE(N0 + rows.length, 83); clear(t); }
    rows.push(r); seniors.push(sN); u21s.push(uN);
  }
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

// ---------------------------------------------------------------- people: random generation and typed-in rows
import { applyPlan, planPeople } from "../cm0102-core/db/importer";
import { iso } from "../cm0102-core/db/dates";

const pick = <T>(a: T[], r: number): T => a[Math.floor(r * a.length) % a.length];
/** a small deterministic generator: the same seed gives the same people */
function rng(seed: number) { let x = seed >>> 0 || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; }
const FALL = { first: ["Alex", "Daniel", "Marco", "Luis", "Jan", "Karim", "Ivan", "Paul", "Tomas", "Nikos", "Omar", "Peter"], second: ["Silva", "Novak", "Costa", "Ali", "Petrov", "Jones", "Diallo", "Santos", "Kovacs", "Moreau", "Larsen", "Rossi"] };

/** first and second names that the people of a nation already use */
function namesOfNation(db: Database, nation: number): { first: string[]; second: string[] } {
  const f = new Set<number>(), s = new Set<number>();
  for (let sid = 0; sid < db.nStaff && f.size < 400; sid++) {
    const o = db.so(sid);
    if (db.sbuf.readInt32LE(o + S.S_NATION1) !== nation) continue;
    const a = db.sbuf.readInt32LE(o + S.S_FIRST), b = db.sbuf.readInt32LE(o + S.S_SECOND);
    if (a >= 0 && b >= 0) { f.add(a); s.add(b); }
  }
  return { first: [...f].map(i => db.nameText("first", i)).filter(Boolean), second: [...s].map(i => db.nameText("second", i)).filter(Boolean) };
}

export interface GenPlayers {
  club: string; count: number;
  /** nation of the players (default: the club's nation) */
  nation?: string;
  /** take first / second names from the people of this nation (default: the players' nation; a nation without people gets generic names) */
  namesFrom?: string;
  minAge?: number; maxAge?: number; minCa?: number; maxCa?: number;
  /** the game's start year (default 2001): ages and contracts count from 1 July of it */
  year?: number; seed?: number;
}
const SQUAD_PLAN = ["gk", "d", "d", "d", "d", "dm", "m", "m", "m", "am", "st", "st", "d", "m", "gk", "st", "d", "m", "d", "m", "gk", "st", "dm", "am"];
/** squads hold at most 50 people but the game works best with at most 40 in a list (see CM Limits): refuse more */
export const MAX_SQUAD = 40;

export function generatePlayers(dir: string, g: GenPlayers): BuildResult {
  const db = new Database(dir); healthy(db);
  const cid = db.clubNames.findIndex(n => norm(n) === norm(g.club));
  if (cid < 0) throw new CMError(`club "${g.club}" is not in the database`);
  const clubNation = db.cbuf.readInt32LE(cid * CLUB + S.C_NATION);
  const natName = g.nation ?? db.nations[clubNation];
  const nat = db.nationId.get(norm(natName ?? ""));
  if (nat === undefined) throw new CMError(`nation "${natName}" is not in the database`);
  const have = db.rosterSlots(cid).slice(S.R_SQUAD, S.R_SQUAD + S.SQUAD_SIZE).filter(x => x >= 0).length;
  if (!(g.count >= 1)) throw new CMError("the number of players must be 1 or more");
  if (have + g.count > MAX_SQUAD) throw new CMError(`${g.club} has ${have} players: ${MAX_SQUAD - have} more fit (at most ${MAX_SQUAD} in a squad list)`);
  const from = g.namesFrom ? db.nationId.get(norm(g.namesFrom)) : nat;
  if (from === undefined) throw new CMError(`nation "${g.namesFrom}" (names) is not in the database`);
  const nm = namesOfNation(db, from), year = g.year ?? 2001, r = rng((g.seed ?? 1) * 7919 + cid * 31 + have);
  const minAge = g.minAge ?? 17, maxAge = g.maxAge ?? 34, minCa = g.minCa ?? 60, maxCa = g.maxCa ?? 130;
  if (minAge < 14 || maxAge > 50 || minAge > maxAge) throw new CMError("ages must be between 14 and 50 (the game gives other ages a new random birth date)");
  const rows: Record<string, string>[] = [];
  for (let i = 0; i < g.count; i++) {
    const pos = SQUAD_PLAN[(have + i) % SQUAD_PLAN.length];
    const age = minAge + Math.floor(r() * (maxAge - minAge + 1)), by = year - age;
    const ca = minCa + Math.floor(r() * (maxCa - minCa + 1)), pa = Math.min(200, ca + Math.floor(r() * 40));
    const row: Record<string, string> = {
      first_name: pick(nm.first.length ? nm.first : FALL.first, r()), second_name: pick(nm.second.length ? nm.second : FALL.second, r()),
      dob: iso(by, 1 + Math.floor(r() * 12), 1 + Math.floor(r() * 28)), nation1: db.nations[nat], nation1_id: String(nat), club: db.clubNames[cid], club_id: String(cid),
      club_job: "11", contract_start: iso(year, 7, 1), contract_end: iso(year + 1 + Math.floor(r() * 4), 6, 30), ca: String(ca), pa: String(pa),
      home_rep: String(Math.round(ca / 2) + Math.floor(r() * 10)), current_rep: String(Math.round(ca / 2.5)), world_rep: String(Math.round(ca / 4)),
      wage: String(300 + ca * 20 + Math.floor(r() * 300)), value: String(ca * ca * 3 + Math.floor(r() * 20000)),
    };
    for (const [p] of S.POSITIONS) row[p] = "1";
    row[pos] = "20"; if (pos === "d" || pos === "m" || pos === "st") row.centre = "20";
    const base = 6 + Math.round(ca / 14);
    for (const [a] of S.ATTRS) row[a] = String(Math.max(1, Math.min(20, base - 2 + Math.floor(r() * 5))));
    if (pos === "gk") for (const a of ["handling", "reflexes", "oneonones"]) row[a] = String(Math.min(20, base + 2 + Math.floor(r() * 3)));
    rows.push(row);
  }
  const plan = planPeople(db, "players", rows, { allowCreate: true, matchByName: false, deriveFromValue: false, autoFix: true, ignoreStaffId: true, skipInvalid: false });
  if (plan.errors.length) throw new CMError("could not make the players: " + plan.errors.slice(0, 3).join("; "));
  const ids = applyPlan(db, plan);
  const backup = db.save() ?? "";
  const c = new Database(dir);
  if (c.problems.length) throw new CMError("verification failed: " + c.problems.join("; ") + " - restore the backup " + backup);
  return { added: ids.length, ids, backup, notes: [`${ids.length} players added to ${g.club}.`] };
}

export interface GenStaff { club: string; manager?: boolean; assistant?: boolean; coaches?: number; physios?: number; scouts?: number; nation?: string; namesFrom?: string; year?: number; seed?: number }
const STAFF_PLACES: [keyof GenStaff, number, number, number][] = [["manager", 5, 1, 1], ["assistant", 6, 1, 1], ["coaches", 8, 5, 5], ["physios", 10, 3, 3], ["scouts", 9, 7, 7]];

/** Adds non-playing staff to a club: manager, assistant, coaches (max 5), physios (max 3), scouts (max 7) - the places a club record has. */
export function generateStaff(dir: string, g: GenStaff): BuildResult {
  const db = new Database(dir); healthy(db);
  const cid = db.clubNames.findIndex(n => norm(n) === norm(g.club));
  if (cid < 0) throw new CMError(`club "${g.club}" is not in the database`);
  const natName = g.nation ?? db.nations[db.cbuf.readInt32LE(cid * CLUB + S.C_NATION)];
  const nat = db.nationId.get(norm(natName ?? ""));
  if (nat === undefined) throw new CMError(`nation "${natName}" is not in the database`);
  const from = g.namesFrom ? db.nationId.get(norm(g.namesFrom)) : nat;
  if (from === undefined) throw new CMError(`nation "${g.namesFrom}" (names) is not in the database`);
  const nm = namesOfNation(db, from), year = g.year ?? 2001, r = rng((g.seed ?? 1) * 104729 + cid * 17);
  const slots = db.rosterSlots(cid), mem = new Map(db.members().get(cid) ?? []);
  const rows: Record<string, string>[] = [];
  for (const [key, job, max] of STAFF_PLACES) {
    const want = key === "manager" || key === "assistant" ? (g[key] ? 1 : 0) : Number(g[key] ?? 0);
    if (!want) continue;
    const used = [...mem.values()].filter(j => j === job).length;
    if (used + want > max) throw new CMError(`${g.club} has ${used} of ${max} places for ${S.JOB_NAMES[job] ?? "job " + job}: ${max - used} more fit`);
    for (let i = 0; i < want; i++) {
      const age = 32 + Math.floor(r() * 30), ca = 70 + Math.floor(r() * 80);
      const row: Record<string, string> = {
        first_name: pick(nm.first.length ? nm.first : FALL.first, r()), second_name: pick(nm.second.length ? nm.second : FALL.second, r()),
        dob: iso(year - age, 1 + Math.floor(r() * 12), 1 + Math.floor(r() * 28)), nation1: db.nations[nat], nation1_id: String(nat), club: db.clubNames[cid], club_id: String(cid),
        club_job: String(job), contract_start: iso(year, 7, 1), contract_end: iso(year + 2 + Math.floor(r() * 3), 6, 30),
        ca: String(ca), pa: String(Math.min(200, ca + 10)), home_rep: String(Math.round(ca / 1.5)), current_rep: String(Math.round(ca / 1.7)), world_rep: String(Math.round(ca / 2.5)),
        wage: String(500 + ca * 30), value: "0",
      };
      for (const f of S.NONPLAYER_FIELDS) if (f.lo === 0 && f.hi === 20) row[f.name] = String(8 + Math.floor(r() * 9));
      rows.push(row);
    }
  }
  void slots;
  if (!rows.length) throw new CMError("no staff asked for");
  const plan = planPeople(db, "nonplayers", rows, { allowCreate: true, matchByName: false, deriveFromValue: false, autoFix: true, ignoreStaffId: true, skipInvalid: false });
  if (plan.errors.length) throw new CMError("could not make the staff: " + plan.errors.slice(0, 3).join("; "));
  const ids = applyPlan(db, plan);
  const backup = db.save() ?? "";
  const c = new Database(dir);
  if (c.problems.length) throw new CMError("verification failed: " + c.problems.join("; ") + " - restore the backup " + backup);
  return { added: ids.length, ids, backup, notes: [`${ids.length} staff added to ${g.club}.`] };
}

// ---------------------------------------------------------------- new clubs / nations from a table, renaming a nation
import { readTable } from "../cm0102-core/db/tableio";

const col = (r: Record<string, string>, ...names: string[]): string => { for (const n of names) { const k = Object.keys(r).find(x => x.trim().toLowerCase().replace(/[ _]/g, "") === n); if (k && (r[k] ?? "").trim() !== "") return r[k].trim(); } return ""; };

/** New clubs from an xlsx/csv: columns name (or long name), short name, nation, division, reputation, cash. Nothing is written when a row is wrong. */
export async function importNewClubs(dir: string, file: string): Promise<BuildResult> {
  const { rows } = await readTable(file);
  const list: NewClub[] = rows.map((r, i) => {
    const name = col(r, "name", "longname", "club"), nation = col(r, "nation");
    if (!name || !nation) throw new CMError(`row ${i + 2}: a club needs a name and a nation`);
    const rep = col(r, "reputation"), cash = col(r, "cash");
    return { name, short: col(r, "shortname", "short") || undefined, nation, division: col(r, "division") || undefined, reputation: rep ? Number(rep) : undefined, cash: cash ? Number(cash) : undefined };
  });
  return addClubs(dir, list);
}
/** New nations from an xlsx/csv: columns name, short name, three letter name, nationality, copy from (a nation whose settings are copied). */
export async function importNewNations(dir: string, file: string): Promise<BuildResult> {
  const { rows } = await readTable(file);
  const list: NewNation[] = rows.map((r, i) => {
    const name = col(r, "name", "nation"), three = col(r, "threeletter", "threeletternane", "threeletternamer", "three", "code", "threeletter name");
    if (!name || !three) throw new CMError(`row ${i + 2}: a nation needs a name and a three letter name`);
    return { name, short: col(r, "shortname", "short") || undefined, three, nationality: col(r, "nationality") || undefined, like: col(r, "copyfrom", "like") || undefined };
  });
  return addNations(dir, list);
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
    const re = new RegExp("^\\*" + from.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?=\\r?$)", "m");
    if (re.test(txt)) {
      cfgNew = txt.replace(re, "*" + to.trim());
      writeCfg(cfgPath, null);   // only tests that the file can be written
    }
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
  const backup = db.save() ?? "";
  const c = new Database(dir);
  if (c.problems.length || c.nations[nid] !== to.trim()) throw new CMError("verification failed - restore the backup " + backup);
  notes.push(`nation "${from}" is now "${to}" in the database (nation row and both national teams).`);
  if (cfgNew !== null) {
    try { fs.copyFileSync(cfgPath, cfgPath + ".before-rename.bak"); } catch { /* the copy is only a convenience */ }
    writeCfg(cfgPath, cfgNew);
    notes.push(`euro.cfg: the header "*${from}" is now "*${to}" (a copy of the old file: euro.cfg.before-rename.bak).`);
  }
  return { backup, exeChanged, notes };
}
