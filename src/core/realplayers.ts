// Real players for a season of the Time Machine, read from the old databases that the user has (CM 77-78, CM 84-85 ...). Nothing of them is in the app.
// A database of a later year knows where its people played before (staff_history.dat), so it also gives squads of years that have no database of their own.
// planRealPlayers reads and decides (nothing is written); applyRealPlayers puts the plan into a database that the Time Machine has moved to the season.
import * as fs from "fs";
import * as path from "path";
import { CMError, norm } from "../cm0102-core/db/binary";
import * as S from "../cm0102-core/db/schema";
import { Database } from "../cm0102-core/db/database";
import { decodeText } from "../cm0102-core/db/text";
import { dateGet, dateSet, iso } from "../cm0102-core/db/dates";
import { edDelete, encodeHistory, readHistory, HistRec, HIST_FILE, HIST_SIZE, HIST_TID } from "../cm0102-core/db/editor";
import { progress } from "../cm0102-core/db/progress";
import { editDistance } from "../cm0102-core/db/importer";
import { Maker, caOfReputation } from "./people";

const CLUB = S.CLUB_SIZE, TARGET_YEAR = 2001;
/** nations of the past: a club of the old database may stand under one of today's nations in the other */
export const PAST = new Set(["soviet union", "yugoslavia", "west germany", "east germany", "czechoslovakia"]);

export interface OldDatabase { dir: string; /** the season it starts in */ year: number; /** name of its folder */ name: string; people: number; careers: number; /** "" = it can be read */ why: string }
/** how we know the club: the database of that very season, a line of the career, the same club before and after, or only the squad of an earlier database */
export type Known = "squad" | "career" | "between" | "estimate";
/** what a database of one year knows of somebody: his staff record, the player record and the non-player record (null: he has none), each with its place in a buffer */
export interface YearRecord { year: number; staff: Buffer; so: number; player: Buffer | null; po: number; work: Buffer | null; wo: number; /** six clubs (numbers of the plan) and six people that he likes or dislikes, -1 = none */ prefs?: () => number[] }
/** somebody who comes into the database; club numbers are those of the plan */
export interface Somebody { first: string; second: string; common: string; nation1: string; nation2: string; born: number; /** no database knows his age */ guessed: boolean; /** ISO, when it is not in the records */ dob?: string; records: YearRecord[]; lines: Row[]; /** his career from this season on, when it is known */ later?: Row[]; /** the best ability of his life, as the user wrote it */ ca?: number; /** his potential, the same in every season; -1 and -2 = the game draws it */ pa?: number; /** part of the team for somebody without a player record */ line?: string; /** caps and goals of the whole career */ caps?: number; goals?: number }
/** where the people of a plan come from: old databases or the CM Players And Staff Pool */
export interface People { /** clubs of the original database */ rows: number; person(pid: number): Somebody; /** "name|year of birth" */ key(pid: number): string; /** the same of each person of the original database, "" = no name */ origin: string[]; /** staff comes from here too, so nobody of 2001 keeps his name */ staff: boolean; /** before the first person is asked for */ ready(pids: Set<number>): void; close(): void }
export interface Row { year: number; club: number; loan: boolean; apps: number; goals: number }
export interface Entry { pid: number; club: number; how: Known; /** club_job, 11 = player */ job?: number; /** the club when the first one is not in the database */ other?: number }
export interface RealPlan { year: number; sources: OldDatabase[]; entries: Entry[]; /** clubs that the season adds: their number in this plan */ added: Map<string, number>; read: People; /** people who are active and have no club: they are free */ free?: number[] }

// ---------------------------------------------------------------- finding the old databases
const HAS = ["index.dat", "staff.dat", "club.dat", "staff_history.dat"];
const real = (dir: string, file: string): string | null => { try { return fs.readdirSync(dir).find(f => f.toLowerCase() === file) ?? null; } catch { return null; } };
/** 77-78, 1977-78, 1977/78 in the name of one of its folders; null: no season there */
export function yearOfName(p: string): number | null {
  for (const part of p.split(/[\\/]/).reverse()) for (const m of part.matchAll(/(?<!\d)(19|20)?(\d\d)[-_ ]?(19|20)?(\d\d)(?!\d)/g)) {
    const a = Number(m[2]), b = Number(m[4]); if (b !== (a + 1) % 100) continue; if (a <= 1 && !m[1]) return 2000 + a; const y = (m[1] ? Number(m[1]) * 100 : 1900) + a; if (y > 1900 && y <= TARGET_YEAR) return y;
  }
  return null;
}
/** the last season that the careers know well, plus one */
function yearOfCareers(h: Buffer): number {
  const n = new Map<number, number>(); for (let i = 0; i + HIST_SIZE <= h.length; i += HIST_SIZE) { const y = h.readInt16LE(i + 8); if (y > 1930 && y <= 2030) n.set(y, (n.get(y) ?? 0) + 1); }
  const max = Math.max(0, ...n.values()); let last = 0; for (const [y, k] of n) if (y > last && k >= max * 0.3) last = y; return last ? last + 1 : 0;
}
/** every old database in a folder and the folders below it */
export function findOldDatabases(root: string): OldDatabase[] {
  const out: OldDatabase[] = [], seen = new Set<string>();
  const look = (dir: string, depth: number) => {
    let l: fs.Dirent[]; try { l = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    const files = new Set(l.filter(e => !e.isDirectory()).map(e => e.name.toLowerCase()));
    if (HAS.every(f => files.has(f))) { const o = inspect(dir, root); const key = `${o.year}|${o.people}|${o.careers}`; if (!seen.has(key)) { seen.add(key); out.push(o); } }
    if (depth < 6) for (const e of l) if (e.isDirectory() && !/^(cm0102db_backup|node_modules|\.git|\$RECYCLE\.BIN)$/i.test(e.name)) look(path.join(dir, e.name), depth + 1);
  };
  if (!fs.existsSync(root)) throw new CMError("the folder is not there"); look(root, 0); return out.sort((a, b) => a.year - b.year);
}
function inspect(dir: string, root: string): OldDatabase {
  const rel = path.relative(root, dir), full = path.join(path.basename(root), rel), name = full.split(/[\\/]/).reverse().find(p => yearOfName(p) !== null) ?? (rel || path.basename(root)), o: OldDatabase = { dir, year: 0, name, people: 0, careers: 0, why: "" };
  try {
    const h = fs.readFileSync(path.join(dir, real(dir, HIST_FILE)!)); o.careers = Math.floor(h.length / HIST_SIZE); o.year = yearOfName(full) ?? yearOfCareers(h);
    const db = new Database(dir); o.people = db.nStaff; if (db.problems.length) o.why = "the database is damaged: " + db.problems.join("; "); else if (!o.year) o.why = "its season is not known"; else if (o.year >= TARGET_YEAR) o.why = "it is not older than the original database";
  } catch (e: any) { o.why = String(e?.message ?? e); }
  return o;
}

// ---------------------------------------------------------------- reading
const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/ø/g, "o").replace(/ß/g, "ss").replace(/æ/g, "ae").replace(/đ/g, "d").replace(/[^a-z0-9]+/g, " ").trim();
const DROP = new Set("fc ac as cf sc f c a s afc ao sk fk sv vfl vfb tsv us ss ssc cd ud rc og cp ca sd aj ogc rcd sco hsc 1 the de".split(" "));
const core = (s: string) => { const p = plain(s), t = p.split(" ").filter(w => !DROP.has(w) && !/^\d+$/.test(w)); return t.join(" ") || p; };
export const bornOf = (b: Buffer, o: number): number => { const y = b.readInt16LE(o + S.S_DOB + 2); return y > 1901 ? y : Math.max(0, b.readInt16LE(o + S.S_YOB)); };

/** somebody with a player record in the squad of a club */
function playsIn(db: Database, s: number): boolean { const o = db.so(s), c = db.sbuf.readInt32LE(o + S.S_CLUB), j = db.sbuf.readInt8(o + S.S_JOB_CLUB); return c >= 0 && c < db.nDom && j >= 11 && j <= 15 && db.po(s) >= 0; }
interface Source { year: number; db: Database; hist: Buffer; /** staff id -> person, -1 = not used */ pid: Int32Array; /** club -> club of the plan */ club: Int32Array }
/** all databases together: one number for each person and each club */
class Reader implements People {
  readonly staff = false; private lists: Map<number, Row[]>[] = [];
  readonly sources: Source[] = []; private readonly ids = new Map<string, number>(); readonly names: string[] = []; readonly born: number[] = [];
  /** where each person is: source and staff id, in turns */ readonly at: number[][] = [];
  readonly clubName: string[] = []; readonly clubNation: string[] = []; private readonly exact = new Map<string, Set<number>>(); private readonly rough = new Map<string, Set<number>>();
  /** career line (person, year, games, goals) -> club */ private readonly lines = new Map<number, number>(); readonly rows: number;
  constructor(dir: string, readonly year: number, extra: { name: string; short: string; nation: string }[], also: Map<number, string[]>) {
    const db = new Database(dir); this.rows = db.nDom;
    for (let c = 0; c < db.nDom; c++) this.addClub(this.clubOf(db, c), db.nationName(db.cbuf.readInt32LE(c * CLUB + S.C_NATION)), [db.clubNames[c], db.clubShort[c]]);
    for (const e of extra) this.addClub(e.name, e.nation, [e.name, e.short]);
    for (const [c, l] of also) this.learnName(c, l);
    this.add(db, TARGET_YEAR, Int32Array.from({ length: db.nDom }, (_, i) => i));
  }
  private clubOf(db: Database, c: number) { return db.clubNames[c]; }
  private addClub(name: string, nation: string, names: string[]): number { const i = this.clubName.length; this.clubName.push(name); this.clubNation.push(nation); this.learnName(i, names); return i; }
  private learnName(c: number, names: string[]): void { for (const n of names) if (plain(n)) for (const [m, k] of [[this.exact, plain(n)], [this.rough, core(n)]] as [Map<string, Set<number>>, string][]) { const l = m.get(k); if (l) l.add(c); else m.set(k, new Set([c])); } }
  nameOf(db: Database, s: number): string { const o = db.so(s), c = db.nameText("common", db.sbuf.readInt32LE(o + S.S_COMMON)); return plain(c) || plain(db.nameText("first", db.sbuf.readInt32LE(o + S.S_FIRST)) + " " + db.nameText("second", db.sbuf.readInt32LE(o + S.S_SECOND))); }
  private idOf(name: string, born: number): number { const k = `${name}|${born}`; let i = this.ids.get(k); if (i === undefined) { this.ids.set(k, i = this.names.length); this.names.push(name); this.born.push(born); this.at.push([]); } return i; }
  /** players of the season's own database without a date of birth: they are real, and their age is a guess (18 to 30) */ readonly guessed = new Set<number>();
  private unborn(name: string): number { let h = 7; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0; const i = this.names.length; this.names.push(name); this.born.push(this.year - 18 - (h % 13)); this.at.push([]); this.guessed.add(i); return i; }
  static each(h: Buffer, f: (staff: number, r: Row) => void): void { for (let i = 0; i + HIST_SIZE <= h.length; i += HIST_SIZE) f(h.readInt32LE(i + 4), { year: h.readInt16LE(i + 8), club: h.readInt32LE(i + 10), loan: h[i + 14] !== 0, apps: h[i + 15], goals: h[i + 16] }); }
  /** a line of a career that can be true */
  good(s: Source, staff: number, r: Row): boolean { if (staff < 0 || staff >= s.db.nStaff || r.club < 0 || r.club >= s.db.nDom || r.year <= 1930 || r.year > s.year) return false; const p = s.pid[staff]; return p >= 0 && r.year - this.born[p] >= 14 && r.year - this.born[p] <= 43; }
  /** people of this database that are those of the original one with another year of birth (CM 89-90 has many): not real people of its time */
  private moved(db: Database, names: string[], born: number[]): Set<number> {
    const base = new Map<string, Set<number>>(), t = this.sources[0]; for (let s = 0; s < t.db.nStaff; s++) { const p = t.pid[s]; if (p < 0) continue; const l = base.get(this.names[p]); if (l) l.add(this.born[p]); else base.set(this.names[p], new Set([this.born[p]])); }
    const by = new Map<number, number>(); names.forEach((n, i) => { const l = base.get(n); if (!l || l.has(born[i])) return; for (const b of l) by.set(b - born[i], (by.get(b - born[i]) ?? 0) + 1); });
    const [d, n] = [...by].filter(([k]) => k >= 5).sort((a, b) => b[1] - a[1])[0] ?? [0, 0], out = new Set<number>(); if (n < db.nStaff * 0.1) return out;
    names.forEach((x, i) => { const l = base.get(x); if (l && !l.has(born[i]) && [...l].some(b => Math.abs(b - born[i] - d) <= 2)) out.add(i); }); return out;
  }
  add(db: Database, year: number, club?: Int32Array): { left: number } {
    const f = real(db.dir, HIST_FILE), hist = f ? fs.readFileSync(path.join(db.dir, f)) : Buffer.alloc(0), names = Array.from({ length: db.nStaff }, (_, s) => this.nameOf(db, s)), born = names.map((_, s) => bornOf(db.sbuf, db.so(s)));
    const out = club ? new Set<number>() : this.moved(db, names, born), k = this.sources.length;
    const src: Source = { year, db, hist, pid: Int32Array.from(names, (n, s) => (n && born[s] > 1880 && !out.has(s) ? this.idOf(n, born[s]) : n && born[s] <= 1901 && year === this.year && !club && playsIn(db, s) ? this.unborn(n) : -1)), club: club ?? new Int32Array(db.nDom).fill(-1) };
    this.sources.push(src); src.pid.forEach((p, s) => { if (p >= 0) this.at[p].push(k, s); });
    if (!club) this.match(src);
    Reader.each(hist, (s, r) => { if (r.apps > 0 && this.good(src, s, r)) { const key = this.key(src.pid[s], r.year, r.apps, r.goals); if (!this.lines.has(key)) this.lines.set(key, src.club[r.club]); } });
    return { left: out.size };
  }
  /** which club is which: first by the careers that both databases know (same person, season, games and goals), then by name */
  private match(src: Source): void {
    const votes = new Map<number, Map<number, number>>(), { db } = src;
    Reader.each(src.hist, (s, r) => { if (!r.apps || !this.good(src, s, r)) return; const c = this.lines.get(this.key(src.pid[s], r.year, r.apps, r.goals)); if (c === undefined) return; let v = votes.get(r.club); if (!v) votes.set(r.club, v = new Map()); v.set(c, (v.get(c) ?? 0) + 1); });
    for (let c = 0; c < db.nDom; c++) {
      const nation = db.nationName(db.cbuf.readInt32LE(c * CLUB + S.C_NATION)), names = [db.clubNames[c], db.clubShort[c]]; let to = -1;
      const v = votes.get(c); if (v) { let sum = 0, best = 0, id = -1; for (const [i, n] of v) { sum += n; if (n > best) { best = n; id = i; } } if (best >= 3 && best >= 0.6 * sum) to = id; }
      if (to < 0) for (const l of [this.exact.get(plain(names[0])), this.exact.get(plain(names[1])), this.rough.get(core(names[0])), this.rough.get(core(names[1]))]) {
        if (!l) continue; const a = [...l], same = a.filter(i => norm(this.clubNation[i]) === norm(nation)), fit = same.length ? same : a.filter(i => !this.clubNation[i] || !nation || PAST.has(norm(nation))); const here = fit.length > 1 ? fit.filter(i => i < this.rows) : fit; if (here.length === 1) { to = here[0]; break; }   // several: the one of the original database
      }
      if (to < 0) to = this.addClub(names[0], nation, names); else this.learnName(to, names);
      src.club[c] = to;
    }
  }
  key(p: number): string; key(p: number, y: number, apps: number, goals: number): number;
  key(p: number, y?: number, apps = 0, goals = 0): string | number { return y === undefined ? `${this.names[p]}|${this.born[p]}` : ((p * 256 + apps) * 128 + Math.min(goals, 127)) * 128 + (y - 1900); }
  get origin(): string[] { return Array.from(this.sources[0].pid, p => (p < 0 ? "" : this.key(p))); }
  ready(pids: Set<number>): void { this.lists = this.careers(pids); }
  close(): void { /* everything is in memory */ }
  person(pid: number): Somebody {
    const a = this.at[pid], records: YearRecord[] = [], born = this.born[pid]; for (let i = 0; i < a.length; i += 2) {
      const s = this.sources[a[i]], d = s.db, id = a[i + 1], po = d.po(id), pr = d.prefsOff(id);
      records.push({ year: s.year, staff: d.sbuf, so: d.so(id), player: po < 0 ? null : d.sbuf, po, work: null, wo: -1, prefs: () => Array.from({ length: 12 }, (_, k) => { const v = pr < 0 ? -1 : d.sbuf.readInt32LE(pr + 4 * k); if (v < 0) return -1; if (k < 6) return v < d.nDom ? s.club[v] : -1; return v < d.nStaff ? s.pid[v] : -1; }) });
    }
    const near = records.slice().sort((x, y) => Math.abs(x.year - this.year) - Math.abs(y.year - this.year)), w = near.find(x => x.player) ?? near[0], d = this.sources[a[2 * records.indexOf(w)]].db, b = w.staff, o = w.so, n = (k: S.NameKind, at: number) => d.nameText(k, b.readInt32LE(o + at));
    let lines: Row[] = [], later: Row[] = []; for (const c of this.lists) { const all = c.get(pid) ?? [], l = all.filter(r => r.year < this.year), a = all.filter(r => r.year >= this.year); if (l.length > lines.length) lines = l; if (a.length > later.length) later = a; }   // the database that knows most of his career
    return { first: n("first", S.S_FIRST), second: n("second", S.S_SECOND), common: n("common", S.S_COMMON), nation1: d.nationName(b.readInt32LE(o + S.S_NATION1)), nation2: d.nationName(b.readInt32LE(o + S.S_NATION2)), born, guessed: this.guessed.has(pid), records, lines, later };
  }
  /** the lines of a person's career in one database */
  careers(pids: Set<number>): Map<number, Row[]>[] { return this.sources.map(s => { const m = new Map<number, Row[]>(); Reader.each(s.hist, (p, r) => { if (!this.good(s, p, r)) return; const i = s.pid[p]; if (!pids.has(i)) return; const l = m.get(i), x = { ...r, club: s.club[r.club] }; if (l) l.push(x); else m.set(i, [x]); }); return m; }); }
}

/** a club of the season: its number in the plan, its names (of that time, and in the original database) and its nation */
export interface LeagueClub { id: number; names: string[]; nation: string; /** other clubs of the pool that hold its people that season */ pool?: string[] }
/** The original database can have a club in two rows (a predecessor, a club that was founded again), and the careers may lead to the other one. In the databases
 *  close to the season the club stands under its name of that time: that row is the club of the season. */
function sameClub(R: Reader, league: LeagueClub[]): Map<number, number> {
  const mine = new Set(league.map(l => l.id)), out = new Map<number, number>(), taken = new Set<number>(), key = (nation: string, n: string) => norm(nation) + "|" + n;
  const near = R.sources.filter(s => s.year < TARGET_YEAR && Math.abs(s.year - R.year) <= 10).sort((a, b) => Math.abs(a.year - R.year) - Math.abs(b.year - R.year));
  const like = (a: string, b: string) => { const x = a.split(" "), y = b.split(" "); return x.length === y.length && x.length > 1 && x.every((w, i) => w === y[i] || (Math.min(w.length, y[i].length) >= 6 && editDistance(w, y[i], 2) <= 2)); };
  for (const s of near) {
    const by = [new Map<string, number[]>(), new Map<string, number[]>()], nation = (c: number) => s.db.nationName(s.db.cbuf.readInt32LE(c * CLUB + S.C_NATION)), names = new Map<string, [string, number][]>();
    s.db.clubNames.forEach((n, c) => { [plain(n), core(n)].forEach((x, i) => { const k = key(nation(c), x), l = by[i].get(k); if (l) l.push(c); else by[i].set(k, [c]); }); const k = norm(nation(c)), l = names.get(k); if (l) l.push([core(n), c]); else names.set(k, [[core(n), c]]); });
    for (const l of league) {
      if (taken.has(l.id)) continue; let c: number | undefined;
      for (const f of [(n: string) => by[0].get(key(l.nation, plain(n))), (n: string) => by[1].get(key(l.nation, core(n))), (n: string) => names.get(norm(l.nation))?.filter(x => like(x[0], core(n))).map(x => x[1])]) for (const n of l.names) { const x = c === undefined ? f(n) : undefined; if (x?.length === 1) c = x[0]; }
      if (c === undefined) continue; const to = s.club[c];
      if (to !== l.id && mine.has(to)) { if (l.names.some(n => plain(n) === plain(s.db.clubNames[c!]))) s.club[c] = l.id; else taken.add(l.id); continue; }   // the careers led to another club of the season (VfR and SV Waldhof Mannheim): the exact name decides, in this database
      taken.add(l.id); if (to !== l.id && !out.has(to)) out.set(to, l.id);
    }
  }
  return out;
}

const YOUNGEST = 15, OLDEST_GUESS = 33, NEAR = 4;
/** who played where in the season. `extra`: clubs that the season adds; `also`: further names of clubs that are there (their names of that time). Nothing is written. */
export function planRealPlayers(dir: string, sources: OldDatabase[], year: number, extra: { name: string; short: string; nation: string }[] = [], also: Map<number, string[]> = new Map(), league: LeagueClub[] = []): RealPlan {
  const use = sources.filter(s => !s.why && s.year < TARGET_YEAR); if (!use.length) throw new CMError("no old database was found in this folder");
  const seen = new Set<number>(), one = use.sort((a, b) => b.careers - a.careers).filter(s => !seen.has(s.year) && !!seen.add(s.year));   // two of the same season: the one that knows more
  // from the original database back in time, so that each one finds careers that a later one knows; those with few careers last
  one.sort((a, b) => Number(a.careers < 6000) - Number(b.careers < 6000) || b.year - a.year);
  const R = new Reader(dir, year, extra, also); one.forEach((s, i) => { progress("read", i, one.length, true); R.add(new Database(s.dir), s.year); });
  const twins = sameClub(R, league); for (const s of R.sources) s.club.forEach((c, i) => { const t = twins.get(c); if (t !== undefined) s.club[i] = t; });
  const at = new Map<number, Entry>(), put = (pid: number, club: number, how: Known) => { const age = year - R.born[pid]; if (!at.has(pid) && club >= 0 && age >= YOUNGEST && age <= 43) at.set(pid, { pid, club, how }); };
  const squad = (s: Source, f: (pid: number, club: number, staff: number) => void) => { for (let i = 0; i < s.db.nStaff; i++) if (s.pid[i] >= 0 && playsIn(s.db, i)) f(s.pid[i], s.club[s.db.sbuf.readInt32LE(s.db.so(i) + S.S_CLUB)], i); };
  // ---- the database of the season itself
  for (const s of R.sources) if (s.year === year) squad(s, (p, c) => put(p, c, "squad"));
  // ---- careers: the seasons around this one
  const near = new Map<number, Map<number, Map<number, number>>>(), since = new Set<number>(), base = Math.max(-1, ...R.sources.filter(s => s.year < year && s.year >= year - NEAR).map(s => s.year));
  for (const s of R.sources) Reader.each(s.hist, (staff, r) => {
    if (r.year < (base < 0 ? year - 1 : Math.min(base, year - 1)) || r.year > year + 3 || !R.good(s, staff, r)) return; const p = s.pid[staff]; if (base >= 0 && r.year >= base) since.add(p); if (r.loan || Math.abs(r.year - year) > 1) return;
    let m = near.get(p); if (!m) near.set(p, m = new Map()); let l = m.get(r.year); if (!l) m.set(r.year, l = new Map()); const c = s.club[r.club]; l.set(c, Math.max(l.get(c) ?? 0, r.apps));
  });
  for (const [p, m] of near) {
    const now = m.get(year), was = m.get(year - 1), next = m.get(year + 1);
    if (now) { const l = [...now].sort((a, b) => Number(was?.has(b[0]) ?? false) - Number(was?.has(a[0]) ?? false) || b[1] - a[1] || a[0] - b[0]); put(p, l[0][0], "career"); }   // two clubs in a season: the one he came from
    else if (was && next) { const c = [...was.keys()].find(x => next.has(x)); if (c !== undefined) put(p, c, "between"); }
  }
  // ---- the squads of the last database before: players of whom nothing later is known
  for (const s of R.sources) if (s.year === base) squad(s, (p, c) => { if (!since.has(p) && year - R.born[p] >= 18 && year - R.born[p] <= OLDEST_GUESS) put(p, c, "estimate"); });
  // an estimate who is known in another club with a year of birth close to his is the same man
  const sure = new Map<string, number[]>(); for (const e of at.values()) if (e.how !== "estimate") { const l = sure.get(R.names[e.pid]); if (l) l.push(R.born[e.pid]); else sure.set(R.names[e.pid], [R.born[e.pid]]); }
  for (const e of [...at.values()]) if (e.how === "estimate" && sure.get(R.names[e.pid])?.some(b => Math.abs(b - R.born[e.pid]) <= 4)) at.delete(e.pid);
  // so is somebody without a date of birth who has the name of a man we know
  const known = new Set<string>(); for (const e of at.values()) if (!R.guessed.has(e.pid)) known.add(R.names[e.pid]); for (const e of [...at.values()]) if (R.guessed.has(e.pid) && known.has(R.names[e.pid])) at.delete(e.pid);
  // ---- the same person under two names (his full name, the name he is known by) or two years of birth
  const by = new Map<number, Entry[]>(); for (const e of at.values()) { const l = by.get(e.club); if (l) l.push(e); else by.set(e.club, [e]); }
  const rank: Record<Known, number> = { squad: 0, career: 1, between: 2, estimate: 3 }, entries: Entry[] = [];
  for (const l of by.values()) {
    l.sort((a, b) => rank[a.how] - rank[b.how] || R.at[b.pid].length - R.at[a.pid].length || a.pid - b.pid); const kept: { e: Entry; dob: string; words: Set<string> }[] = [];
    for (const e of l) {
      const [k, s] = R.at[e.pid], d = R.sources[k].db, dob = dateGet(d.sbuf, d.so(s) + S.S_DOB), name = R.names[e.pid], words = new Set(name.split(" ")), full = R.at[e.pid].some((_, i) => i % 2 === 0 && d.nameText("common", d.sbuf.readInt32LE(d.so(s) + S.S_COMMON)) !== "");
      const twin = kept.find(x => (dob && dob === x.dob && (full || [...words].some(w => w.length > 2 && x.words.has(w)))) || (R.names[x.e.pid] === name && Math.abs(R.born[x.e.pid] - R.born[e.pid]) <= 5));
      if (!twin) { kept.push({ e, dob, words }); entries.push(e); }
    }
  }
  return { year, sources: one, entries, added: new Map(extra.map((e, i) => [e.name, R.rows + i])), read: R };
}

// ---------------------------------------------------------------- a player at the age of the season
// from 15 to 40, measured from the same people in databases of two years (1995 to 2026, and 84-85 against 89-90): a player is best at 27 and 28, a goalkeeper from 31 to 33
const AGE = [0.6, 0.65, 0.71, 0.765, 0.81, 0.85, 0.885, 0.915, 0.94, 0.96, 0.975, 0.99, 1, 1, 0.99, 0.975, 0.955, 0.927, 0.893, 0.85, 0.812, 0.776, 0.742, 0.71, 0.68, 0.65];
const AGE_KEEPER = [0.6, 0.65, 0.7, 0.74, 0.765, 0.79, 0.815, 0.84, 0.865, 0.885, 0.91, 0.93, 0.95, 0.97, 0.98, 0.995, 1, 1, 1, 0.99, 0.97, 0.955, 0.935, 0.915, 0.895, 0.875];
/** the part of his best ability that a player has at an age */
export function shape(age: number, keeper: boolean): number { const t = keeper ? AGE_KEEPER : AGE, i = Math.max(0, Math.round(age) - 15); return i < t.length ? t[i] : Math.max(0.6, t[t.length - 1] - 0.02 * (i - t.length + 1)); }
/** A real player whose ability no database knows. His club says how good he is, his age how much of it he has, his caps, games and goals move it a little.
 *  A young man gets the potential of the clubs where he played later: a bigger club later means more potential. `mid`: the middle of what a club of this reputation has */
export function estimateAbility(o: { age: number; line?: string; /** lowest and highest ability at his club */ range: [number, number]; caps: number; /** seasons around this one */ near: { apps: number; goals: number }[]; /** seasons after this one, with the middle of the range of that club */ later: { age: number; mid: number }[] }): { ca: number; pa: number } {
  const [lo, hi] = o.range, mid = (lo + hi) / 2, capped = o.caps ? Math.min(hi - lo, o.caps) / 2 : 0, seen = o.near.filter(r => r.apps > 0); let move = 0;
  if (seen.length) {
    const games = seen.reduce((t, r) => t + r.apps, 0), goals = seen.reduce((t, r) => t + r.goals, 0), each = games / seen.length, rate = goals / games; move += each >= 28 ? 4 : each >= 18 ? 2 : each >= 8 ? 0 : -4;
    if (games >= 10 && o.line !== "gk") move += rate >= 0.5 ? 5 : rate >= 0.3 ? 3 : rate >= 0.15 ? 1 : 0;
  }
  const ca = Math.max(1, Math.min(200, Math.round((mid + capped + move) * Math.min(1, shape(o.age, o.line === "gk"))))); let pa = Math.min(200, ca + 5);
  if (o.age <= 24) {
    const l = o.later.filter(r => r.age > o.age && r.age >= 20).map(r => r.mid).sort((a, b) => b - a).slice(0, 3); if (l.length) { while (l.length < 3) l.push(Math.min(mid, l[l.length - 1])); pa = Math.max(pa, Math.min(200, Math.round((l[0] + l[1] + l[2]) / 3 + capped + Math.max(0, move)))); }
  }
  return { ca, pa };
}
const isKeeper = (b: Buffer, o: number) => b.readInt8(o + 15) >= 15;
const LINES: [string, number, string[]][] = [["gk", 2, ["gk"]], ["d", 7, ["sw", "d", "wb"]], ["m", 7, ["dm", "m", "am"]], ["st", 4, ["st"]]];
const POS = new Map(S.POSITIONS);
/** the part of the team a player record belongs to */
function lineOf(b: Buffer, o: number): string { let best = "m", top = -1; for (const [k, , l] of LINES) for (const p of l) { const v = b.readInt8(o + POS.get(p)!); if (v > top) { top = v; best = k; } } return best; }
/** places of a club record: chairman, board, manager, assistant, coaches, scouts, physios */
const placeOf = (job: number): number => (job === 7 ? 6 : job === 3 || job === 4 ? 2 : job);
const PLACES: { [job: number]: number } = { 1: 1, 2: 3, 5: 1, 6: 1, 8: 5, 9: 7, 10: 3 };
const SQUAD = 20, WITH_YOUTH = 26, MOST = 34;

export interface RealClub { club: string; real: number; estimate: number; madeUp: number; /** its real manager */ manager?: string }
export interface RealReport { players: number; /** real staff, when the plan has it */ staff?: { managers: number; others: number; estimates: number }; /** active players without a club */ free: number; careers: number; estimates: number; clubs: number; removed: number; renamed: number; divisions: { nation: string; name: string; clubs: RealClub[] }[]; sources: { year: number; name: string }[]; leftOut: number; /** players whose date of birth no database knows */ ages: number }
/** `leagues`: divisions of the season (rows of club_comp.dat); `nations`: name in an old database -> nation of the season; `added`: clubs of the season that had no row before */
export interface RealTarget { leagues: Set<number>; nations: Map<string, string>; added: Map<string, number>; seed: number; /** nobody of the database leaves his club, gets another name or another ability */ keepAll?: boolean }

/** Puts the players in: the players of the original database leave the clubs that get real ones, the rest of them get made-up names. Clubs keep their other staff, unless the plan has staff too: then the real ones take the places of the season. */
export function applyRealPlayers(dir: string, plan: RealPlan, t: RealTarget): RealReport {
  const { read: R, year } = plan, db = new Database(dir), own = new Map<number, number>([...plan.added].map(([n, i]) => [i, t.added.get(n) ?? -1])), clubRow = (c: number) => (c < 0 ? -1 : c < R.rows ? c : own.get(c) ?? -1);
  const natId = (name: string): number => { const n = norm(name); return db.nationId.get(norm(t.nations.get(n) ?? name)) ?? -1; }, clubNat = (c: number) => db.cbuf.readInt32LE(c * CLUB + S.C_NATION), rep = (c: number) => db.cbuf.readInt16LE(c * CLUB + S.C_REP);
  const here = (c: number) => { const r = clubRow(c); return r >= 0 && clubNat(r) >= 0 ? r : -1; }, plays = (e: Entry) => (e.job ?? S.JOB_PLAYER) >= S.JOB_PLAYER, wanted = new Map<number, Entry[]>(), work = new Map<number, Entry[]>(); let leftOut = 0; const alone: number[] = [...(plan.free ?? [])];
  for (const e of plan.entries) { let c = here(e.club); if (c < 0 && e.other !== undefined) c = here(e.other); if (c < 0) { if (e.other !== undefined && plays(e)) alone.push(e.pid); else leftOut++; continue; } const to = plays(e) ? wanted : work, l = to.get(c); if (l) l.push(e); else to.set(c, [e]); }
  R.ready(new Set([...plan.entries.map(e => e.pid), ...alone])); const people = new Map<number, Somebody>(), man = (p: number) => { let x = people.get(p); if (!x) people.set(p, x = R.person(p)); return x; };
  // ---- his record: the ability of the nearest databases before and after, at his age of the season
  const info = (p: number) => {
    const x = man(p), l = x.records.slice(), by = (r: YearRecord) => Math.abs(r.year - year), age = year - x.born; l.sort((a, b) => by(a) - by(b)); const pl = l.filter(r => r.player) as (YearRecord & { player: Buffer })[], best0 = x.ca ? Math.max(1, Math.round(x.ca * shape(age, x.line === "gk"))) : 0; if (!pl.length) return { who: l[0] ?? null, pl: null, ca: best0, pa: x.pa || x.ca || 0 };
    const now = (r: typeof pl[0]) => { const b = r.player, g = isKeeper(b, r.po); return Math.max(1, b.readInt16LE(r.po + S.P_CA)) * Math.min(1.8, shape(age, g) / shape(r.year - x.born, g)); };
    const before = pl.find(r => r.year <= year), after = pl.find(r => r.year > year), near = pl[0]; let ca = now(near);
    if (before && after && before.year !== year) { const a = year - before.year, b = after.year - year; ca = (now(before) * b + now(after) * a) / (a + b); }
    ca = Math.round(Math.min(200, Math.max(1, best0 || ca))); const best = Math.round(ca / shape(age, isKeeper(near.player, near.po))); let pa = x.pa || near.player.readInt16LE(near.po + S.P_PA); if (x.pa) { if (pa >= 0) { if (!x.ca) ca = Math.min(ca, pa); pa = Math.max(pa, ca); } } else if (pa >= 0) pa = Math.min(200, Math.max(pa, ca, age < 25 ? best : ca));
    return { who: near as YearRecord, pl: near, ca, pa };
  };
  const called = (p: number) => { const x = man(p); return x.common || `${x.first} ${x.second}`.trim(); };
  type Info = ReturnType<typeof info>;
  // ---- who leaves: the players of the original database in these clubs
  const team = new Map<number, number[]>(); for (let s = 0; s < db.nStaff; s++) { const o = db.so(s), c = db.sbuf.readInt32LE(o + S.S_CLUB); if (c >= 0 && c < db.nDom && db.sbuf.readInt8(o + S.S_JOB_CLUB) === S.JOB_PLAYER && db.po(s) >= 0) { const l = team.get(c); if (l) l.push(s); else team.set(c, [s]); } }
  const any = [...team.values()].map(l => l[0]);
  const gone: number[] = [], stay = new Set<number>(), join: { c: number; e: Entry; i: Info; use: number; job: number }[] = [], counts = new Map<number, RealClub>();
  for (const [c, l] of [...wanted].sort((a, b) => a[0] - b[0])) {
    const sure = l.filter(e => e.how !== "estimate").map(e => ({ e, i: info(e.pid) })).sort((a, b) => b.i.ca - a.i.ca).slice(0, MOST), guess = l.filter(e => e.how === "estimate").map(e => ({ e, i: info(e.pid) })).sort((a, b) => b.i.ca - a.i.ca).slice(0, Math.max(0, 22 - sure.length)), all = [...sure, ...guess];
    const old = (team.get(c) ?? []).slice().sort((a, b) => db.sbuf.readInt16LE(db.po(b) + S.P_CA) - db.sbuf.readInt16LE(db.po(a) + S.P_CA)), have = new Map<string, number>(), free = new Set(old); let n = all.length;
    for (const { e, i } of all) if (i.pl || man(e.pid).line) { const k = i.pl ? lineOf(i.pl.player, i.pl.po) : man(e.pid).line!; have.set(k, (have.get(k) ?? 0) + 1); }
    const keep = (s: number) => { free.delete(s); stay.add(s); n++; const k = lineOf(db.sbuf, db.po(s)); have.set(k, (have.get(k) ?? 0) + 1); };
    // made-up players for the places that nobody real takes, and a few young ones
    if (t.keepAll) for (const s of old) keep(s);
    for (const [k, need] of LINES) for (const s of old) { if ((have.get(k) ?? 0) >= need || (n >= SQUAD && !(k === "gk" && (have.get(k) ?? 0) < 2))) break; if (free.has(s) && lineOf(db.sbuf, db.po(s)) === k) keep(s); }
    for (const s of old) { if (n >= SQUAD) break; if (free.has(s)) keep(s); }
    for (const s of old) { if (n >= WITH_YOUTH) break; if (free.has(s) && year - bornOf(db.sbuf, db.so(s)) <= 19) keep(s); }
    const most = caOfReputation(rep(c))[1]; if (!t.keepAll) for (const s of old) if (stay.has(s)) { const p = db.po(s); if (db.sbuf.readInt16LE(p + S.P_CA) > most) db.sbuf.writeInt16LE(most, p + S.P_CA); if (db.sbuf.readInt16LE(p + S.P_PA) > most + 20) db.sbuf.writeInt16LE(Math.min(200, most + 20), p + S.P_PA); }   // the stars of 2001 are ordinary players here
    const spare = [...free], alike = (p: number, l: number[]) => { const k = man(p).line; return k ? l.find(s => lineOf(db.sbuf, db.po(s)) === k) : undefined; };
    for (const x of all) { let use = -1; if (!x.i.pl) { use = alike(x.e.pid, spare) ?? alike(x.e.pid, old) ?? spare[spare.length - 1] ?? old[0] ?? any[x.e.pid % any.length]; const k = spare.indexOf(use); if (k >= 0) spare.splice(k, 1); } join.push({ c, ...x, use, job: x.e.job ?? S.JOB_PLAYER }); } gone.push(...free);
    counts.set(c, { club: db.clubNames[c], real: sure.length, estimate: guess.length, madeUp: 0 });
  }
  // ---- those who are active and whose club is not there, or has no place for them, are free
  const placed = new Set(join.map(j => j.e.pid)); for (const [, l] of wanted) for (const e of l) if (e.other !== undefined && !placed.has(e.pid)) alone.push(e.pid);
  for (const p of new Set(alone)) if (!placed.has(p)) { const i = info(p); if (i.pl) join.push({ c: -1, e: { pid: p, club: -1, how: "estimate" }, i, use: -1, job: S.JOB_PLAYER }); else leftOut++; }
  // ---- managers, coaches, scouts, physios and the board: each takes the place of one of 2001
  const crew = new Map<number, number[]>(), models = new Map<number, number[]>(), both = new Map<number, number[]>(); if (work.size || R.staff) for (let s = 0; s < db.nStaff; s++) { const o = db.so(s), c = db.sbuf.readInt32LE(o + S.S_CLUB), j = db.sbuf.readInt8(o + S.S_JOB_CLUB); if (c < 0 || c >= db.nDom || j < 1 || j > 15) continue; if (j > 10) { if (j > S.JOB_PLAYER) both.set(c, [...(both.get(c) ?? []), s]); continue; } const l = crew.get(c); if (l) l.push(s); else crew.set(c, [s]); if (db.sbuf.readInt32LE(o + db.L.np_ptr) >= 0) { const m = models.get(j); if (m) m.push(s); else models.set(j, [s]); } }
  const leads = new Map<number, Set<number>>(); for (const j of join) if (j.job > S.JOB_PLAYER) { const l = leads.get(j.c) ?? new Set<number>(); leads.set(j.c, l); if (l.has(j.job)) j.job = S.JOB_PLAYER; else l.add(j.job); }
  const rank: { [k in Known]: number } = { squad: 0, career: 1, between: 2, estimate: 3 }, staffIn = { managers: 0, others: 0, estimates: 0 };
  for (const c of [...new Set([...work.keys(), ...leads.keys()])].sort((a, b) => a - b)) {
    const l = (work.get(c) ?? []).map(e => ({ e, i: info(e.pid) })), free = (crew.get(c) ?? []).slice(), out = (job: number) => { const k = free.findIndex(s => placeOf(db.sbuf.readInt8(db.so(s) + S.S_JOB_CLUB)) === placeOf(job)); if (k >= 0) gone.push(...free.splice(k, 1)); }, lead = leads.get(c) ?? new Set<number>();
    for (const s of both.get(c) ?? []) db.sbuf.writeInt8(S.JOB_PLAYER, db.so(s) + S.S_JOB_CLUB);   // a player of 2001 who was manager too gives that place back
    const taken = { 5: Number(lead.has(12) || lead.has(14)), 6: Number(lead.has(13)), 8: Number(lead.has(15)) } as { [k: number]: number }; for (const k of [5, 6, 8]) if (taken[k]) out(k);
    l.sort((a, b) => rank[a.e.how] - rank[b.e.how] || (b.i.who?.work?.readInt16LE(b.i.who.wo + S.NP_CA) ?? 0) - (a.i.who?.work?.readInt16LE(a.i.who.wo + S.NP_CA) ?? 0) || a.e.pid - b.e.pid);
    for (const x of l) { const job = x.e.job!, place = placeOf(job); if ((taken[place] ?? 0) >= (PLACES[place] ?? 0)) { leftOut++; continue; } taken[place] = (taken[place] ?? 0) + 1; out(job); join.push({ c, ...x, use: -1, job }); if (x.e.how === "estimate") staffIn.estimates++; if (job === 5) { staffIn.managers++; const k = counts.get(c); if (k) k.manager = called(x.e.pid); else counts.set(c, { club: db.clubNames[c], real: 0, estimate: 0, madeUp: 0, manager: called(x.e.pid) }); } else staffIn.others++; }
  }
  for (const j of join) if (j.job === 12 && counts.has(j.c)) { counts.get(j.c)!.manager = called(j.e.pid); staffIn.managers++; }
  // ---- everybody else gets a made-up name: nobody of 2001 plays in this season
  const m = new Maker(db, t.seed, year), leaving = new Set(gone), known = new Set(join.map(j => R.key(j.e.pid))); let renamed = 0;
  const origin = R.origin; const rename = (s: number) => { const o = db.so(s), n = db.sbuf.readInt32LE(o + S.S_NATION1); if (n < 0 || n >= db.nations.length) return; const [a, b] = m.person(n, db.nations[n]); db.sbuf.writeInt32LE(db.getName("first", a, n), o + S.S_FIRST); db.sbuf.writeInt32LE(db.getName("second", b, n), o + S.S_SECOND); db.sbuf.writeInt32LE(-1, o + S.S_COMMON); renamed++; };
  if (!t.keepAll) for (let s = 0; s < db.nStaff; s++) {
    if (leaving.has(s)) continue; const j = db.sbuf.readInt8(db.so(s) + S.S_JOB_CLUB), p = s < origin.length ? origin[s] : "";
    if (R.staff || (db.po(s) >= 0 && (j === S.JOB_PLAYER || db.sbuf.readInt32LE(db.so(s) + S.S_CLUB) < 0))) rename(s); else if (p && known.has(p)) rename(s);   // a manager of 2001 who is a player now
  }
  // ---- the new people
  const first = db.nStaff, sid = new Map(join.map((j, k) => [j.e.pid, first + k])), st: Buffer[] = [], pls: Buffer[] = [], pfs: Buffer[] = [], nps: Buffer[] = [], hist: HistRec[] = readHistory(dir);
  const texts = join.map(j => { const x = man(j.e.pid), n = natId(x.nation1); return { first: x.first, second: x.second, common: x.common, nation: n >= 0 ? n : j.c >= 0 ? clubNat(j.c) : 0 }; });
  db.reserveNames(texts.flatMap(x => (["first", "second", "common"] as const).map(kind => ({ kind, text: x[kind], nation: x.nation }))));
  join.forEach((j, k) => {
    if (k % 1000 === 0) progress("apply", k, join.length); const { who, pl, pa } = j.i, he = man(j.e.pid), works = j.job >= 1 && j.job <= 10, rec = Buffer.alloc(db.L.size), x = texts[k], pid = j.e.pid, id = first + k; let ca = j.i.ca, guess = 0;
    if (who) who.staff.copy(rec, 0, who.so, who.so + S.S_VALUATION + 1); else rec.fill(10, 86, 94); rec.writeInt32LE(id, 0);
    for (const [kind, off] of [["first", S.S_FIRST], ["second", S.S_SECOND], ["common", S.S_COMMON]] as [S.NameKind, number][]) rec.writeInt32LE(x[kind] ? db.getName(kind, x[kind], x.nation) : -1, off);
    if (rec.readInt32LE(S.S_FIRST) < 0) rec.writeInt32LE(db.getName("first", x.common || "?", x.nation), S.S_FIRST); if (rec.readInt32LE(S.S_SECOND) < 0) rec.writeInt32LE(db.getName("second", x.common || x.first || "?", x.nation), S.S_SECOND);
    const n2 = natId(he.nation2); rec.writeInt32LE(x.nation, S.S_NATION1); rec.writeInt32LE(n2 === x.nation ? -1 : n2, S.S_NATION2);
    if (he.dob) { dateSet(rec, S.S_DOB, he.dob); rec.writeInt16LE(he.born, S.S_YOB); } else if (he.guessed) { dateSet(rec, S.S_DOB, iso(he.born, 1 + (pid % 12), 1 + (pid % 28))); rec.writeInt16LE(he.born, S.S_YOB); }
    // caps: a part of those he has later, by the seasons he has played
    const part = (last: number) => Math.max(0, Math.min(1, (year - he.born - 18) / Math.max(1, last - he.born - 18)));
    if (who && who.year > year) for (const f of [S.S_CAPS, S.S_GOALS]) rec[f] = Math.floor(rec[f] * part(who.year));
    if (he.caps && !(who && who.year <= year && rec[S.S_CAPS])) { const f = part(Math.max(he.born + 32, year)); rec[S.S_CAPS] = Math.floor(he.caps * f); rec[S.S_GOALS] = Math.floor((he.goals ?? 0) * f); }
    rec.writeInt32LE(-1, S.S_NATION_CONTRACTED); rec.writeInt8(-1, S.S_JOB_NATION); rec.writeInt32LE(j.c, S.S_CLUB); rec.writeInt8(j.job, S.S_JOB_CLUB);
    // the career: the database that knows most of it
    const line = he.lines.filter(r => r.year < year).sort((a, b) => a.year - b.year);
    for (const r of line) hist.push({ staff: id, year: r.year, club: clubRow(r.club), loan: r.loan, apps: r.apps, goals: r.goals });
    if (j.c >= 0) { let from = year; while (line.some(r => r.year === from - 1 && clubRow(r.club) === j.c && !r.loan)) from--; dateSet(rec, S.S_JOINED, iso(from, 7, 1)); dateSet(rec, S.S_EXPIRY, iso(year + (year - he.born > 31 ? 1 : 2 + (pid % 3)), 6, 30)); } else { rec.fill(0, S.S_JOINED, S.S_EXPIRY + 8); }
    const age = year - he.born;
    // the record of his work; a former player whom no database knows as a coach gets one like those of 2001 with this job, for a club like this
    if (works || j.job > S.JOB_PLAYER) {
      const n = Buffer.alloc(S.NP_SIZE), l = models.get(works ? j.job : j.job === 12 || j.job === 14 ? 5 : j.job === 13 ? 6 : 8) ?? [], w = he.records.filter(r => r.work).sort((a, b) => Math.abs(a.year - year) - Math.abs(b.year - year))[0];
      if (w) w.work!.copy(n, 0, w.wo, w.wo + S.NP_SIZE); else { const s = l[pid % Math.max(1, l.length)]; if (s === undefined) throw new CMError(`no abilities for ${R.key(pid)}`); const q = db.npOff + db.sbuf.readInt32LE(db.so(s) + db.L.np_ptr) * S.NP_SIZE; db.sbuf.copy(n, 0, q, q + S.NP_SIZE); const [lo, hi] = caOfReputation(rep(j.c)); n.writeInt16LE(Math.round((lo + hi) / 2), S.NP_CA); n.writeInt16LE(Math.min(200, hi), S.NP_PA); if (!who) rec.writeInt32LE(db.sbuf.readInt32LE(db.so(s) + S.S_WAGE), S.S_WAGE); }
      n.writeInt32LE(db.nNp + nps.length, 0); rec.writeInt32LE(db.nNp + nps.length, db.L.np_ptr); nps.push(n);
    } else rec.writeInt32LE(-1, db.L.np_ptr);
    // the player record; somebody who is a coach in every database that knows him gets the abilities of a player of his club
    const p = Buffer.alloc(S.PL_SIZE), was = pl ? pl.player.readInt16LE(pl.po + S.P_CA) : 0;
    if (works) { /* he plays no more */ } else if (pl) pl.player.copy(p, 0, pl.po, pl.po + S.PL_SIZE); else if (j.use >= 0) db.sbuf.copy(p, 0, db.po(j.use), db.po(j.use) + S.PL_SIZE); else throw new CMError(`no abilities for ${R.key(pid)}`);
    if (!pl && !works) { if (!ca) {
        const all = [...he.lines, ...(he.later ?? [])].filter(r => !r.loan), midOf = (c: number) => { const r = clubRow(c); if (r < 0) return 0; const [lo, hi] = caOfReputation(rep(r)); return (lo + hi) / 2; };
        const e = estimateAbility({ age, line: he.line, range: caOfReputation(rep(j.c)), caps: he.caps ?? 0, near: all.filter(r => Math.abs(r.year - year) <= 1), later: all.filter(r => r.year > year).map(r => ({ age: r.year - he.born, mid: midOf(r.club) })).filter(r => r.mid > 0) }); ca = e.ca; if (!pa) guess = e.pa;
      } for (const f of [S.S_WAGE, S.S_VALUE]) rec.writeInt32LE(db.sbuf.readInt32LE(db.so(j.use) + f), f); rec[S.S_SQUAD_TYPE] = 1; rec[S.S_CLASS] = 2; }
    p.writeInt32LE(db.nPl + pls.length, 0); p[S.P_SQUADNO] = 0; p.writeInt16LE(ca, S.P_CA); p.writeInt16LE(pl ? pa : guess || Math.max(pa, Math.min(200, ca + 5)), S.P_PA);
    if (pl && !works && was > 0) { const f = Math.min(1.3, ca / was); for (const q of [S.P_HOME, S.P_CUR, S.P_WORLD]) p.writeInt16LE(Math.max(1, Math.min(200, Math.round(p.readInt16LE(q) * f))), q); rec.writeInt32LE(Math.max(0, Math.round(rec.readInt32LE(S.S_VALUE) * f * f)), S.S_VALUE); }
    // people and clubs that he likes, when they are here
    const prefs = who?.prefs?.().map((v, i) => (v < 0 ? -1 : i < 6 ? clubRow(v) : sid.get(v) ?? -1)) ?? Array(12).fill(-1) as number[];
    rec.writeInt32LE(works ? -1 : db.nPl + pls.length, db.L.pl_ptr);
    if (db.L.pf_ptr === null) { prefs.forEach((v, i) => rec.writeInt32LE(v, S.V1_PREF_CLUBS + 4 * i)); rec.writeInt32LE(-1, 149); } else { const f = Buffer.alloc(S.PREF_SIZE); f.writeInt32LE(db.nPf + k, 0); prefs.forEach((v, i) => f.writeInt32LE(v, 4 + 4 * i)); pfs.push(f); rec.writeInt32LE(db.nPf + k, db.L.pf_ptr); }
    st.push(rec); if (!works) pls.push(p); db.bumpNation(x.nation, 1);
  });
  const old = db.sbuf; db.sbuf = Buffer.concat([old.subarray(0, db.npOff), ...st, old.subarray(db.npOff, db.plOff), ...nps, old.subarray(db.plOff, db.pfOff), ...pls, old.subarray(db.pfOff), ...pfs]); db.nStaff += st.length; db.nPl += pls.length; db.nNp += nps.length; db.nPf += pfs.length;
  // a club that gives players away keeps its list closed up; the new ones take the free places
  for (const s of gone) { const o = db.so(s); db.sbuf.writeInt32LE(-1, o + S.S_CLUB); db.sbuf.writeInt8(-1, o + S.S_JOB_CLUB); } db.resetMembers(); const mem = db.members(); for (const c of new Set([...wanted.keys(), ...work.keys()])) db.updateRoster(c, mem.get(c) ?? []);
  const h = encodeHistory(hist); db.extra.set(HIST_FILE, h); db.setIndex(HIST_TID, h.length / HIST_SIZE, 0); db.save();
  if (gone.length) edDelete(dir, gone);
  // ---- what came out
  const c = new Database(dir); if (c.problems.length) throw new CMError("verification failed: " + c.problems.join("; "));
  const mine = new Map<number, number>(); for (let s = 0; s < c.nStaff; s++) { const o = c.so(s), k = c.sbuf.readInt32LE(o + S.S_CLUB); if (k >= 0 && c.po(s) >= 0) mine.set(k, (mine.get(k) ?? 0) + 1); }
  if (c.nStaff !== db.nStaff - gone.length) throw new CMError("verification failed: the number of people is not right");
  const placedPlayers = join.filter(j => j.c >= 0 && j.job >= S.JOB_PLAYER);
  const out: RealReport = { players: placedPlayers.length, careers: placedPlayers.filter(j => j.e.how !== "estimate").length, estimates: placedPlayers.filter(j => j.e.how === "estimate").length, ...(R.staff ? { staff: staffIn } : {}), free: join.filter(j => j.c < 0).length, clubs: counts.size, removed: gone.length, renamed, divisions: [], sources: plan.sources.map(s => ({ year: s.year, name: s.name })).sort((a, b) => a.year - b.year), leftOut, ages: join.filter(j => man(j.e.pid).guessed).length };
  for (const d of t.leagues) { const l: RealClub[] = []; let nat = ""; for (let k = 0; k < c.nDom; k++) if (c.cbuf.readInt32LE(k * CLUB + S.C_DIV) === d) { nat = nat || c.nationName(c.cbuf.readInt32LE(k * CLUB + S.C_NATION)); const x: RealClub = counts.get(k) ?? { club: c.clubNames[k], real: 0, estimate: 0, madeUp: 0 }; l.push({ ...x, madeUp: Math.max(0, (mine.get(k) ?? 0) - x.real - x.estimate) }); } out.divisions.push({ nation: nat, name: c.comps[d], clubs: l.sort((a, b) => a.club.localeCompare(b.club)) }); }
  return out;
}
