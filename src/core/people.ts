// Random players and staff: for one club, or for every club of a division or a nation in one save.
import { CONFIG } from "../cm0102-core/db/config";
import { CMError, norm } from "../cm0102-core/db/binary";
import { Database } from "../cm0102-core/db/database";
import * as S from "../cm0102-core/db/schema";
import { applyPlan, planPeople } from "../cm0102-core/db/importer";
import { iso } from "../cm0102-core/db/dates";
import type { BuildResult } from "./build";

const CLUB = S.CLUB_SIZE;
const healthy = (db: Database) => { if (db.problems.length) throw new CMError("the database has problems: " + db.problems.join("; ")); };
const pick = <T>(a: T[], r: number): T => a[Math.floor(r * a.length) % a.length];
/** a small generator: the same seed gives the same people (without a seed every run is different) */
function rng(seed: number) { let x = seed >>> 0 || 1; const f = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; f(); f(); return f; }
const newSeed = () => Math.floor(Math.random() * 0xfffffff) + 1;

/** every name row of a nation: first and second names of the name tables (a new database has no people, but it keeps the names of every nation) */
export interface Names { first: string[]; second: string[]; from: string }
const MIN_NAMES = 15;
function nameTables(db: Database): (nation: number) => { first: string[]; second: string[] } {
  const by = { first: new Map<number, string[]>(), second: new Map<number, string[]>() };
  for (const k of ["first", "second"] as const) {
    const b = db.names[k], list = db.nameList[k];
    for (let i = 0; i < list.length; i++) {
      const n = b.readInt32LE(i * S.NAME_SIZE + 55), t = list[i]; if (n < 0 || !t || t.length < 2) continue;
      const w = Math.min(20, Math.max(1, b.readInt8(i * S.NAME_SIZE + 59)));   // common names come more often, as in the game
      let l = by[k].get(n); if (!l) by[k].set(n, l = []); for (let j = 0; j < w; j++) l.push(t);
    }
  }
  return nation => ({ first: by.first.get(nation) ?? [], second: by.second.get(nation) ?? [] });
}
/** names for the people of a nation; a nation with too few names of its own takes the names of the nations of its continent */
function namePicker(db: Database): (nation: number) => Names {
  const of = nameTables(db), cache = new Map<number, Names>(), cont = (n: number) => db.nbuf.readInt32LE(n * S.NATION_SIZE + 113);
  const distinct = (a: string[]) => new Set(a).size;
  return nation => {
    let r = cache.get(nation); if (r) return r;
    const own = of(nation);
    if (distinct(own.first) >= MIN_NAMES && distinct(own.second) >= MIN_NAMES) r = { ...own, from: "" };
    else {
      const first = own.first.slice(), second = own.second.slice(), c = cont(nation);
      for (let pass = 0; pass < 2 && (distinct(first) < MIN_NAMES || distinct(second) < MIN_NAMES); pass++)
        for (let n = 0; n < db.nations.length; n++) if (n !== nation && (pass === 1 || (c >= 0 && cont(n) === c))) { const x = of(n); for (const t of x.first) first.push(t); for (const t of x.second) second.push(t); }
      if (!first.length || !second.length) throw new CMError("the name tables of this database are empty: add names first (tabs First Names and Second Names)");
      r = { first, second, from: "the names of its continent" };
    }
    cache.set(nation, r); return r;
  };
}

/** squad order: position and side. The first 11 are a whole team, the first 24 a whole squad. */
const SQUAD_PLAN: [string, string][] = [["gk", ""], ["d", "right"], ["d", "left"], ["d", "centre"], ["d", "centre"], ["m", "right"], ["m", "left"], ["m", "centre"], ["m", "centre"], ["st", "centre"], ["st", "centre"],
  ["gk", ""], ["d", "centre"], ["dm", "centre"], ["am", "centre"], ["st", "centre"], ["d", "right"], ["d", "left"], ["m", "right"], ["m", "left"], ["m", "centre"], ["st", "centre"], ["d", "centre"], ["gk", ""]];
/** a club record has 50 squad places; at most 40 are filled here, so there is room for transfers and youth players */
export const MAX_SQUAD = 40;

export interface GenPlayers {
  club: string; count: number;
  /** nation of the players (default: the club's nation) */
  nation?: string;
  /** take the names from this nation (default: the players' nation) */
  namesFrom?: string;
  minAge?: number; maxAge?: number; minCa?: number; maxCa?: number;
  /** the game's start year (default: the start year of the database): ages and contracts count from 1 July of it */
  year?: number; seed?: number;
}
export interface GenStaff { club: string; manager?: boolean; assistant?: boolean; coaches?: number; physios?: number; scouts?: number; nation?: string; namesFrom?: string; year?: number; seed?: number }
const STAFF_PLACES: [keyof GenStaff, number, number][] = [["manager", 5, 1], ["assistant", 6, 1], ["coaches", 8, 5], ["physios", 10, 3], ["scouts", 9, 7]];

type RowT = Record<string, string>;
const whole = (v: unknown, dflt: number, lo: number, hi: number, what: string): number => {
  if (v === undefined || v === null || v === "") return dflt;
  const n = Number(v); if (!Number.isInteger(n) || n < lo || n > hi) throw new CMError(`${what} must be a whole number ${lo} to ${hi}`); return n;
};
export class Maker {
  readonly names: (nation: number) => Names; readonly r: () => number; private readonly taken = new Set<string>(); readonly mixed = new Set<string>();
  constructor(readonly db: Database, seed: number, readonly year: number) {
    this.names = namePicker(db); this.r = rng(seed);
    for (let s = 0; s < db.nStaff; s++) this.taken.add(this.key(db.nameText("first", db.sbuf.readInt32LE(db.so(s) + S.S_FIRST)), db.nameText("second", db.sbuf.readInt32LE(db.so(s) + S.S_SECOND))));
  }
  private key(a: string, b: string): string { return norm(a + " " + b); }
  /** first and second name that nobody has yet (after 60 tries a name can come twice) */
  person(from: number, natName: string): [string, string] {
    const n = this.names(from); if (n.from) this.mixed.add(natName);
    let a = "", b = "";
    for (let i = 0; i < 60; i++) { a = pick(n.first, this.r()); b = pick(n.second, this.r()); if (a !== b && !this.taken.has(this.key(a, b))) break; }
    this.taken.add(this.key(a, b)); return [a, b];
  }
  /** a date of birth that makes the person `age` on 1 July of the start year */
  dob(age: number): string {
    const m = 1 + Math.floor(this.r() * 12), d = 1 + Math.floor(this.r() * 28);
    return iso(this.year - age - (m >= 7 && !(m === 7 && d === 1) ? 1 : 0), m, d);
  }
}
function clubOf(db: Database, name: string): number {
  if (!String(name ?? "").trim()) throw new CMError("choose the club");
  const i = db.clubNames.findIndex(n => norm(n) === norm(name)); if (i < 0) throw new CMError(`club "${name}" is not in the database`); return i;
}
function nationOf(db: Database, name: string | undefined, dflt: number, what = "nation"): number {
  if (!String(name ?? "").trim()) { if (!(dflt >= 0 && dflt < db.nations.length)) throw new CMError("the club has no nation: give it one first (Clubs tab)"); return dflt; }
  const n = db.nationId.get(norm(name!)); if (n === undefined) throw new CMError(`${what} "${name}" is not in the database`); return n;
}
const squadOf = (db: Database, cid: number) => db.rosterSlots(cid).slice(S.R_SQUAD, S.R_SQUAD + S.SQUAD_SIZE).filter(x => x >= 0).length;

interface PlayerOpts { minAge: number; maxAge: number; minCa: number; maxCa: number }
function playerRows(m: Maker, cid: number, nat: number, from: number, have: number, count: number, o: PlayerOpts): RowT[] {
  const { db, r, year } = m, rows: RowT[] = [], natName = db.nations[nat];
  for (let i = 0; i < count; i++) {
    const [pos, side] = SQUAD_PLAN[(have + i) % SQUAD_PLAN.length];
    const age = o.minAge + Math.floor(r() * (o.maxAge - o.minAge + 1)), ca = o.minCa + Math.floor(r() * (o.maxCa - o.minCa + 1));
    // young players can still grow, old ones cannot
    const pa = Math.min(200, ca + Math.floor(r() * Math.max(3, (28 - age) * 5)));
    const [first, second] = m.person(from, natName);
    const row: RowT = {
      first_name: first, second_name: second, dob: m.dob(age), nation1: natName, nation1_id: String(nat), club: db.clubNames[cid], club_id: String(cid),
      club_job: "11", contract_start: iso(year, 7, 1), contract_end: iso(year + 1 + Math.floor(r() * 4), 6, 30), ca: String(ca), pa: String(pa),
      home_rep: String(Math.min(200, Math.round(ca / 2) + Math.floor(r() * 10))), current_rep: String(Math.round(ca / 2.5)), world_rep: String(Math.round(ca / 4)),
      wage: String(300 + ca * 20 + Math.floor(r() * 300)), value: String(ca * ca * 3 + Math.floor(r() * 20000)),
    };
    for (const [p] of S.POSITIONS) row[p] = "1";
    row[pos] = "20"; if (side) row[side] = "20";
    const base = 6 + Math.round(ca / 14);
    for (const [a] of S.ATTRS) row[a] = String(Math.max(1, Math.min(20, base - 2 + Math.floor(r() * 5))));
    if (pos === "gk") for (const a of ["handling", "reflexes", "oneonones"]) row[a] = String(Math.min(20, base + 2 + Math.floor(r() * 3)));
    rows.push(row);
  }
  return rows;
}
function staffRows(m: Maker, cid: number, nat: number, from: number, want: [number, number][]): RowT[] {
  const { db, r, year } = m, rows: RowT[] = [], natName = db.nations[nat];
  for (const [job, count] of want) for (let i = 0; i < count; i++) {
    const age = 32 + Math.floor(r() * 30), ca = 70 + Math.floor(r() * 80), [first, second] = m.person(from, natName);
    const row: RowT = {
      first_name: first, second_name: second, dob: m.dob(age), nation1: natName, nation1_id: String(nat), club: db.clubNames[cid], club_id: String(cid),
      club_job: String(job), contract_start: iso(year, 7, 1), contract_end: iso(year + 2 + Math.floor(r() * 3), 6, 30),
      ca: String(ca), pa: String(Math.min(200, ca + 10)), home_rep: String(Math.round(ca / 1.5)), current_rep: String(Math.round(ca / 1.7)), world_rep: String(Math.round(ca / 2.5)),
      wage: String(500 + ca * 30), value: "0",
    };
    for (const f of S.NONPLAYER_FIELDS) if (f.lo === 0 && f.hi === 20) row[f.name] = String(8 + Math.floor(r() * 9));
    rows.push(row);
  }
  return rows;
}
/** puts the rows in, saves once and reads the result back */
function write(dir: string, db: Database, players: RowT[], staff: RowT[]): { ids: number[]; backup: string } {
  const ids: number[] = [];
  for (const [kind, rows] of [["players", players], ["nonplayers", staff]] as ["players" | "nonplayers", RowT[]][]) {
    if (!rows.length) continue;
    const plan = planPeople(db, kind, rows, { allowCreate: true, matchByName: false, deriveFromValue: false, autoFix: true, ignoreStaffId: true, skipInvalid: false });
    if (plan.errors.length) throw new CMError(`could not make the ${kind === "players" ? "players" : "staff"}: ` + plan.errors.slice(0, 3).join("; "));
    ids.push(...applyPlan(db, plan)); db.resetMembers();
  }
  const backup = db.save() ?? "";
  const c = new Database(dir);
  if (c.problems.length) throw new CMError("verification failed: " + c.problems.join("; ") + " - restore the backup " + backup);
  return { ids, backup };
}
const mixedNote = (m: Maker): string[] => m.mixed.size ? [`${[...m.mixed].slice(0, 5).join(", ")} ${m.mixed.size > 1 ? "have" : "has"} too few names of ${m.mixed.size > 1 ? "their" : "its"} own: names of the same continent were used too.`] : [];
function ages(g: { minAge?: number; maxAge?: number }): { minAge: number; maxAge: number } {
  const minAge = whole(g.minAge, 17, 14, 50, "the youngest age"), maxAge = whole(g.maxAge, 34, 14, 50, "the oldest age");
  if (minAge > maxAge) throw new CMError("the youngest age is above the oldest age"); return { minAge, maxAge };
}
const yearOf = (v: unknown) => whole(v, CONFIG.startYear, 1890, 2100, "the start year");

export function generatePlayers(dir: string, g: GenPlayers): BuildResult {
  const db = new Database(dir); healthy(db);
  const cid = clubOf(db, g.club), nat = nationOf(db, g.nation, db.cbuf.readInt32LE(cid * CLUB + S.C_NATION)), from = nationOf(db, g.namesFrom, nat);
  const count = whole(g.count, 24, 1, 50, "the number of players"), have = squadOf(db, cid);
  if (have + count > MAX_SQUAD) throw new CMError(`${db.clubNames[cid]} has ${have} players: ${Math.max(0, MAX_SQUAD - have)} more fit (at most ${MAX_SQUAD} in a squad)`);
  const minCa = whole(g.minCa, 60, 1, 200, "the lowest ability"), maxCa = whole(g.maxCa, 130, 1, 200, "the highest ability");
  if (minCa > maxCa) throw new CMError("the lowest ability is above the highest ability");
  const age = ages(g), m = new Maker(db, g.seed ?? newSeed(), yearOf(g.year));
  const { ids, backup } = write(dir, db, playerRows(m, cid, nat, from, have, count, { ...age, minCa, maxCa }), []);
  return { added: ids.length, ids, backup, notes: [`${ids.length} players added to ${db.clubNames[cid]}.`, ...mixedNote(m)] };
}

function staffWanted(db: Database, cid: number, g: Partial<GenStaff>, fill: boolean): [number, number][] {
  const jobs = [...new Map(db.members().get(cid) ?? []).values()], out: [number, number][] = [];
  for (const [key, job, max] of STAFF_PLACES) {
    const v = g[key], ask = typeof v === "boolean" ? (v ? 1 : 0) : whole(v, 0, 0, max, String(key)); if (!ask) continue;
    const used = jobs.filter(j => j === job || (job === 5 && (j === 12 || j === 14)) || (job === 6 && (j === 13 || j === 7)) || (job === 8 && j === 15)).length;
    if (fill) { const n = Math.min(ask, max) - used; if (n > 0) out.push([job, n]); continue; }
    if (used + ask > max) throw new CMError(`${db.clubNames[cid]} has ${used} of ${max} places for ${S.JOB_NAMES[job] ?? "job " + job}: ${Math.max(0, max - used)} more fit`);
    out.push([job, ask]);
  }
  return out;
}
/** Adds non-playing staff to a club: manager, assistant, coaches (max 5), physios (max 3), scouts (max 7) - the places a club record has. */
export function generateStaff(dir: string, g: GenStaff): BuildResult {
  const db = new Database(dir); healthy(db);
  const cid = clubOf(db, g.club), nat = nationOf(db, g.nation, db.cbuf.readInt32LE(cid * CLUB + S.C_NATION)), from = nationOf(db, g.namesFrom, nat);
  const want = staffWanted(db, cid, g, false); if (!want.length) throw new CMError("no staff asked for");
  const m = new Maker(db, g.seed ?? newSeed(), yearOf(g.year)), { ids, backup } = write(dir, db, [], staffRows(m, cid, nat, from, want));
  return { added: ids.length, ids, backup, notes: [`${ids.length} staff added to ${db.clubNames[cid]}.`, ...mixedNote(m)] };
}

export interface GenFill {
  /** a division, or a nation (every club of it that plays in a division; allClubs: also the others) */
  division?: string; nation?: string; allClubs?: boolean; /** several divisions, in one save */ divisions?: string[];
  /** every club gets players until it has this many (0: no players) */
  players?: number;
  /** ability by the club's reputation (default), or the same range for every club */
  byReputation?: boolean; minCa?: number; maxCa?: number;
  minAge?: number; maxAge?: number;
  /** only clubs with fewer than 11 players */ onlyShort?: boolean;
  manager?: boolean; assistant?: boolean; coaches?: number; physios?: number; scouts?: number;
  year?: number; seed?: number;
}
export const FILL_MAX = 20000;
/** ability of a club's players from its reputation (0-10000): 1000 about 40-70, 5000 about 85-125, 9500 about 135-180 */
export function caOfReputation(rep: number): [number, number] {
  const mid = 45 + Math.max(0, Math.min(10000, rep)) / 10000 * 118; return [Math.max(20, Math.round(mid - 18)), Math.min(185, Math.round(mid + 18))];
}
/** Fills the clubs of a division or a nation up to a squad size and up to the wanted staff, in one save. Clubs that have enough people are left alone. */
export function fillClubs(dir: string, g: GenFill): BuildResult & { clubs: number; players: number; staff: number } {
  const db = new Database(dir); healthy(db);
  const many = g.divisions ?? [], div = String(g.division ?? many[0] ?? "").trim(), nt = String(g.nation ?? "").trim();
  if (!div === !nt) throw new CMError("choose a division or a nation (one of the two)");
  let inScope: (c: number) => boolean;
  if (div) { const ids = new Set((many.length ? many : [div]).map(n => { const d = db.comps.findIndex(x => norm(x) === norm(n)); if (d < 0) throw new CMError(`division "${n}" is not in the database`); return d; })); inScope = c => ids.has(db.cbuf.readInt32LE(c * CLUB + S.C_DIV)); }
  else { const n = nationOf(db, nt, -1); inScope = c => db.cbuf.readInt32LE(c * CLUB + S.C_NATION) === n && (!!g.allClubs || db.cbuf.readInt32LE(c * CLUB + S.C_DIV) >= 0); }
  const target = whole(g.players, 24, 0, MAX_SQUAD, "the squad size"), age = ages(g), byRep = g.byReputation !== false;
  const lo = whole(g.minCa, 60, 1, 200, "the lowest ability"), hi = whole(g.maxCa, 130, 1, 200, "the highest ability"); if (lo > hi) throw new CMError("the lowest ability is above the highest ability");
  const m = new Maker(db, g.seed ?? newSeed(), yearOf(g.year)), pl: RowT[] = [], st: RowT[] = [], skipped: string[] = []; let clubs = 0, scope = 0;
  for (let c = 0; c < db.nDom; c++) {
    if (!inScope(c)) continue; scope++;
    const nat = db.cbuf.readInt32LE(c * CLUB + S.C_NATION); if (!(nat >= 0 && nat < db.nations.length)) { skipped.push(db.clubNames[c]); continue; }
    const have = squadOf(db, c), n = target - have; if (g.onlyShort && have >= 11) continue; const want = staffWanted(db, c, g, true); if (n <= 0 && !want.length) continue;
    const [minCa, maxCa] = byRep ? caOfReputation(db.cbuf.readInt16LE(c * CLUB + S.C_REP)) : [lo, hi];
    if (n > 0) pl.push(...playerRows(m, c, nat, nat, have, n, { ...age, minCa, maxCa }));
    if (want.length) st.push(...staffRows(m, c, nat, nat, want));
    clubs++;
    if (pl.length + st.length > FILL_MAX) throw new CMError(`this would add more than ${FILL_MAX} people at once: fill one division at a time`);
  }
  if (!scope) throw new CMError(div ? `no club plays in "${div}": give clubs this Division first (Clubs tab)` : `${nt} has no club${g.allClubs ? "" : " in a division"}`);
  const skipNote = skipped.length ? [`${skipped.length} clubs without a nation were left out (${skipped.slice(0, 4).join(", ")}).`] : [];
  if (!pl.length && !st.length) return { added: 0, ids: [], backup: "", clubs: 0, players: 0, staff: 0, notes: [`Nothing to do: all ${scope} clubs have enough people.`, ...skipNote] };
  const { ids, backup } = write(dir, db, pl, st);
  return { added: ids.length, ids, backup, clubs, players: pl.length, staff: st.length, notes: [`${pl.length} players and ${st.length} staff added to ${clubs} of ${scope} clubs.`, ...skipNote, ...mixedNote(m)] };
}
