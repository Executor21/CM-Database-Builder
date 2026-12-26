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
const PAST = new Set(["soviet union", "yugoslavia", "west germany", "east germany", "czechoslovakia"]);

export interface OldDatabase { dir: string; /** the season it starts in */ year: number; /** name of its folder */ name: string; people: number; careers: number; /** "" = it can be read */ why: string }
/** how we know the club: the database of that very season, a line of the career, the same club before and after, or only the squad of an earlier database */
export type Known = "squad" | "career" | "between" | "estimate";
interface Row { year: number; club: number; loan: boolean; apps: number; goals: number }
interface Entry { pid: number; club: number; how: Known }
export interface RealPlan { year: number; sources: OldDatabase[]; entries: Entry[]; /** clubs that the season adds: their number in this plan */ added: Map<string, number>; read: Reader }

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
const bornOf = (b: Buffer, o: number): number => { const y = b.readInt16LE(o + S.S_DOB + 2); return y > 1901 ? y : Math.max(0, b.readInt16LE(o + S.S_YOB)); };

/** somebody with a player record in the squad of a club */
function playsIn(db: Database, s: number): boolean { const o = db.so(s), c = db.sbuf.readInt32LE(o + S.S_CLUB), j = db.sbuf.readInt8(o + S.S_JOB_CLUB); return c >= 0 && c < db.nDom && j >= 11 && j <= 15 && db.po(s) >= 0; }
interface Source { year: number; db: Database; hist: Buffer; /** staff id -> person, -1 = not used */ pid: Int32Array; /** club -> club of the plan */ club: Int32Array }
/** all databases together: one number for each person and each club */
class Reader {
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
  private person(name: string, born: number): number { const k = `${name}|${born}`; let i = this.ids.get(k); if (i === undefined) { this.ids.set(k, i = this.names.length); this.names.push(name); this.born.push(born); this.at.push([]); } return i; }
  /** players of the season's own database without a date of birth: they are real, and their age is a guess (18 to 30) */ readonly guessed = new Set<number>();
  private unborn(name: string): number { let h = 7; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0; const i = this.names.length; this.names.push(name); this.born.push(this.year - 18 - (h % 13)); this.at.push([]); this.guessed.add(i); return i; }
  private key(p: number, y: number, apps: number, goals: number): number { return ((p * 256 + apps) * 128 + Math.min(goals, 127)) * 128 + (y - 1900); }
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
    const src: Source = { year, db, hist, pid: Int32Array.from(names, (n, s) => (n && born[s] > 1880 && !out.has(s) ? this.person(n, born[s]) : n && born[s] <= 1901 && year === this.year && !club && playsIn(db, s) ? this.unborn(n) : -1)), club: club ?? new Int32Array(db.nDom).fill(-1) };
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
  /** the lines of a person's career in one database */
  careers(pids: Set<number>): Map<number, Row[]>[] { return this.sources.map(s => { const m = new Map<number, Row[]>(); Reader.each(s.hist, (p, r) => { if (!this.good(s, p, r)) return; const i = s.pid[p]; if (!pids.has(i)) return; const l = m.get(i), x = { ...r, club: s.club[r.club] }; if (l) l.push(x); else m.set(i, [x]); }); return m; }); }
}

/** a club of the season: its number in the plan, its names (of that time, and in the original database) and its nation */
export interface LeagueClub { id: number; names: string[]; nation: string }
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
const GROW = [0.55, 0.62, 0.7, 0.77, 0.83, 0.88, 0.92, 0.95, 0.975];   // from 16 to 24; 25 to 30 is the best time
/** the part of his best ability that a player has at an age */
export function shape(age: number, keeper: boolean): number { if (age < 25) return GROW[Math.max(0, age - 16)]; const over = age - (keeper ? 34 : 30); return over <= 0 ? 1 : Math.max(0.6, 1 - 0.03 * over - 0.003 * over * over); }
const isKeeper = (b: Buffer, o: number) => b.readInt8(o + 15) >= 15;
const LINES: [string, number, string[]][] = [["gk", 2, ["gk"]], ["d", 7, ["sw", "d", "wb"]], ["m", 7, ["dm", "m", "am"]], ["st", 4, ["st"]]];
const POS = new Map(S.POSITIONS);
/** the part of the team a player record belongs to */
function lineOf(b: Buffer, o: number): string { let best = "m", top = -1; for (const [k, , l] of LINES) for (const p of l) { const v = b.readInt8(o + POS.get(p)!); if (v > top) { top = v; best = k; } } return best; }
const SQUAD = 20, WITH_YOUTH = 26, MOST = 34;

export interface RealClub { club: string; real: number; estimate: number; madeUp: number }
export interface RealReport { players: number; careers: number; estimates: number; clubs: number; removed: number; renamed: number; divisions: { nation: string; name: string; clubs: RealClub[] }[]; sources: { year: number; name: string }[]; leftOut: number; /** players whose date of birth no database knows */ ages: number }
/** `leagues`: divisions of the season (rows of club_comp.dat); `nations`: name in an old database -> nation of the season; `added`: clubs of the season that had no row before */
export interface RealTarget { leagues: Set<number>; nations: Map<string, string>; added: Map<string, number>; seed: number }

/** Puts the players in: the players of the original database leave the clubs that get real ones, the rest of them get made-up names. Clubs keep their other staff. */
export function applyRealPlayers(dir: string, plan: RealPlan, t: RealTarget): RealReport {
  const { read: R, year } = plan, db = new Database(dir), own = new Map<number, number>([...plan.added].map(([n, i]) => [i, t.added.get(n) ?? -1])), clubRow = (c: number) => (c < 0 ? -1 : c < R.rows ? c : own.get(c) ?? -1);
  const natId = (name: string): number => { const n = norm(name); return db.nationId.get(norm(t.nations.get(n) ?? name)) ?? -1; }, clubNat = (c: number) => db.cbuf.readInt32LE(c * CLUB + S.C_NATION), rep = (c: number) => db.cbuf.readInt16LE(c * CLUB + S.C_REP);
  const wanted = new Map<number, Entry[]>(); let leftOut = 0; for (const e of plan.entries) { const c = clubRow(e.club); if (c < 0 || clubNat(c) < 0) { leftOut++; continue; } const l = wanted.get(c); if (l) l.push(e); else wanted.set(c, [e]); }
  const careers = R.careers(new Set(plan.entries.map(e => e.pid)));
  // ---- his record: the ability of the nearest databases before and after, at his age of the season
  const info = (p: number) => {
    const a = R.at[p], l: { s: Source; staff: number; off: number }[] = []; for (let i = 0; i < a.length; i += 2) { const s = R.sources[a[i]]; l.push({ s, staff: a[i + 1], off: s.db.po(a[i + 1]) }); }
    const by = (x: { s: Source }) => Math.abs(x.s.year - year); l.sort((x, y) => by(x) - by(y)); const pl = l.filter(x => x.off >= 0), age = year - R.born[p]; if (!pl.length) return { who: l[0], pl: null, ca: 0, pa: 0 };
    const now = (x: typeof pl[0]) => { const b = x.s.db.sbuf, g = isKeeper(b, x.off); return Math.max(1, b.readInt16LE(x.off + S.P_CA)) * Math.min(1.8, shape(age, g) / shape(x.s.year - R.born[p], g)); };
    const before = pl.find(x => x.s.year <= year), after = pl.find(x => x.s.year > year), near = pl[0]; let ca = now(near);
    if (before && after && before.s.year !== year) { const x = year - before.s.year, y = after.s.year - year; ca = (now(before) * y + now(after) * x) / (x + y); }
    ca = Math.round(Math.min(200, Math.max(1, ca))); const best = Math.round(ca / shape(age, isKeeper(near.s.db.sbuf, near.off))); let pa = near.s.db.sbuf.readInt16LE(near.off + S.P_PA); if (pa >= 0) pa = Math.min(200, Math.max(pa, ca, age < 25 ? best : ca));
    return { who: near, pl: near, ca, pa };
  };
  type Info = ReturnType<typeof info>;
  // ---- who leaves: the players of the original database in these clubs
  const team = new Map<number, number[]>(); for (let s = 0; s < db.nStaff; s++) { const o = db.so(s), c = db.sbuf.readInt32LE(o + S.S_CLUB); if (c >= 0 && c < db.nDom && db.sbuf.readInt8(o + S.S_JOB_CLUB) === S.JOB_PLAYER && db.po(s) >= 0) { const l = team.get(c); if (l) l.push(s); else team.set(c, [s]); } }
  const any = [...team.values()].map(l => l[0]);
  const gone: number[] = [], stay = new Set<number>(), join: { c: number; e: Entry; i: Info; use: number }[] = [], counts = new Map<number, RealClub>();
  for (const [c, l] of [...wanted].sort((a, b) => a[0] - b[0])) {
    const sure = l.filter(e => e.how !== "estimate").map(e => ({ e, i: info(e.pid) })).sort((a, b) => b.i.ca - a.i.ca).slice(0, MOST), guess = l.filter(e => e.how === "estimate").map(e => ({ e, i: info(e.pid) })).sort((a, b) => b.i.ca - a.i.ca).slice(0, Math.max(0, 22 - sure.length)), all = [...sure, ...guess];
    const old = (team.get(c) ?? []).slice().sort((a, b) => db.sbuf.readInt16LE(db.po(b) + S.P_CA) - db.sbuf.readInt16LE(db.po(a) + S.P_CA)), have = new Map<string, number>(), free = new Set(old); let n = all.length;
    for (const { i } of all) if (i.pl) { const k = lineOf(i.pl.s.db.sbuf, i.pl.off); have.set(k, (have.get(k) ?? 0) + 1); }
    const keep = (s: number) => { free.delete(s); stay.add(s); n++; const k = lineOf(db.sbuf, db.po(s)); have.set(k, (have.get(k) ?? 0) + 1); };
    // made-up players for the places that nobody real takes, and a few young ones
    for (const [k, need] of LINES) for (const s of old) { if ((have.get(k) ?? 0) >= need || (n >= SQUAD && !(k === "gk" && (have.get(k) ?? 0) < 2))) break; if (free.has(s) && lineOf(db.sbuf, db.po(s)) === k) keep(s); }
    for (const s of old) { if (n >= SQUAD) break; if (free.has(s)) keep(s); }
    for (const s of old) { if (n >= WITH_YOUTH) break; if (free.has(s) && year - bornOf(db.sbuf, db.so(s)) <= 19) keep(s); }
    const most = caOfReputation(rep(c))[1]; for (const s of old) if (stay.has(s)) { const p = db.po(s); if (db.sbuf.readInt16LE(p + S.P_CA) > most) db.sbuf.writeInt16LE(most, p + S.P_CA); if (db.sbuf.readInt16LE(p + S.P_PA) > most + 20) db.sbuf.writeInt16LE(Math.min(200, most + 20), p + S.P_PA); }   // the stars of 2001 are ordinary players here
    const spare = [...free]; for (const x of all) join.push({ c, ...x, use: x.i.pl ? -1 : spare.pop() ?? old[0] ?? any[x.e.pid % any.length] }); gone.push(...free);
    counts.set(c, { club: db.clubNames[c], real: sure.length, estimate: guess.length, madeUp: 0 });
  }
  // ---- everybody else gets a made-up name: nobody of 2001 plays in this season
  const m = new Maker(db, t.seed, year), leaving = new Set(gone), known = new Set(join.map(j => `${R.names[j.e.pid]}|${R.born[j.e.pid]}`)); let renamed = 0;
  const origin = R.sources[0]; const rename = (s: number) => { const o = db.so(s), n = db.sbuf.readInt32LE(o + S.S_NATION1); if (n < 0 || n >= db.nations.length) return; const [a, b] = m.person(n, db.nations[n]); db.sbuf.writeInt32LE(db.getName("first", a, n), o + S.S_FIRST); db.sbuf.writeInt32LE(db.getName("second", b, n), o + S.S_SECOND); db.sbuf.writeInt32LE(-1, o + S.S_COMMON); renamed++; };
  for (let s = 0; s < db.nStaff; s++) {
    if (leaving.has(s)) continue; const j = db.sbuf.readInt8(db.so(s) + S.S_JOB_CLUB), p = s < origin.pid.length ? origin.pid[s] : -1;
    if (db.po(s) >= 0 && (j === S.JOB_PLAYER || db.sbuf.readInt32LE(db.so(s) + S.S_CLUB) < 0)) rename(s); else if (p >= 0 && known.has(`${R.names[p]}|${R.born[p]}`)) rename(s);   // a manager of 2001 who is a player now
  }
  // ---- the new people
  const first = db.nStaff, sid = new Map(join.map((j, k) => [j.e.pid, first + k])), st: Buffer[] = [], pls: Buffer[] = [], pfs: Buffer[] = [], hist: HistRec[] = readHistory(dir);
  const texts = join.map(j => { const d = j.i.who.s.db, o = d.so(j.i.who.staff), b = d.sbuf, n = natId(d.nationName(b.readInt32LE(o + S.S_NATION1))); return { first: d.nameText("first", b.readInt32LE(o + S.S_FIRST)), second: d.nameText("second", b.readInt32LE(o + S.S_SECOND)), common: d.nameText("common", b.readInt32LE(o + S.S_COMMON)), nation: n >= 0 ? n : clubNat(j.c) }; });
  db.reserveNames(texts.flatMap(x => (["first", "second", "common"] as const).map(kind => ({ kind, text: x[kind], nation: x.nation }))));
  join.forEach((j, k) => {
    if (k % 1000 === 0) progress("apply", k, join.length); const { who, pl, pa } = j.i, d = who.s.db, o = d.so(who.staff), rec = Buffer.alloc(db.L.size), x = texts[k], pid = j.e.pid, id = first + k; let ca = j.i.ca;
    d.sbuf.copy(rec, 0, o, o + S.S_VALUATION + 1); rec.writeInt32LE(id, 0);
    for (const [kind, off] of [["first", S.S_FIRST], ["second", S.S_SECOND], ["common", S.S_COMMON]] as [S.NameKind, number][]) rec.writeInt32LE(x[kind] ? db.getName(kind, x[kind], x.nation) : -1, off);
    if (rec.readInt32LE(S.S_FIRST) < 0) rec.writeInt32LE(db.getName("first", x.common || "?", x.nation), S.S_FIRST); if (rec.readInt32LE(S.S_SECOND) < 0) rec.writeInt32LE(db.getName("second", x.common || x.first || "?", x.nation), S.S_SECOND);
    const n2 = natId(d.nationName(d.sbuf.readInt32LE(o + S.S_NATION2))); rec.writeInt32LE(x.nation, S.S_NATION1); rec.writeInt32LE(n2 === x.nation ? -1 : n2, S.S_NATION2);
    if (R.guessed.has(pid)) { dateSet(rec, S.S_DOB, iso(R.born[pid], 1 + (pid % 12), 1 + (pid % 28))); rec.writeInt16LE(R.born[pid], S.S_YOB); }
    // caps: a part of those he has later, by the seasons he has played
    if (who.s.year > year) { const part = Math.max(0, Math.min(1, (year - R.born[pid] - 18) / Math.max(1, who.s.year - R.born[pid] - 18))); for (const f of [S.S_CAPS, S.S_GOALS]) rec[f] = Math.floor(rec[f] * part); }
    rec.writeInt32LE(-1, S.S_NATION_CONTRACTED); rec.writeInt8(-1, S.S_JOB_NATION); rec.writeInt32LE(j.c, S.S_CLUB); rec.writeInt8(S.JOB_PLAYER, S.S_JOB_CLUB);
    // the career: the database that knows most of it
    let line: Row[] = []; for (const c of careers) { const l = (c.get(pid) ?? []).filter(r => r.year < year); if (l.length > line.length) line = l; } line.sort((a, b) => a.year - b.year);
    for (const r of line) hist.push({ staff: id, year: r.year, club: clubRow(r.club), loan: r.loan, apps: r.apps, goals: r.goals });
    let from = year; while (line.some(r => r.year === from - 1 && clubRow(r.club) === j.c && !r.loan)) from--; dateSet(rec, S.S_JOINED, iso(from, 7, 1)); const age = year - R.born[pid]; dateSet(rec, S.S_EXPIRY, iso(year + (age > 31 ? 1 : 2 + (pid % 3)), 6, 30));
    // the player record; somebody who is a coach in every database that knows him gets the abilities of a player of his club
    const p = Buffer.alloc(S.PL_SIZE), was = pl ? pl.s.db.sbuf.readInt16LE(pl.off + S.P_CA) : 0;
    if (pl) pl.s.db.sbuf.copy(p, 0, pl.off, pl.off + S.PL_SIZE); else if (j.use >= 0) db.sbuf.copy(p, 0, db.po(j.use), db.po(j.use) + S.PL_SIZE); else throw new CMError(`no abilities for ${R.names[pid]}`);
    if (!pl) { const [lo, hi] = caOfReputation(rep(j.c)); ca = Math.max(1, Math.round((lo + hi) / 2 * Math.min(1, shape(age, false)))); for (const f of [S.S_WAGE, S.S_VALUE]) rec.writeInt32LE(db.sbuf.readInt32LE(db.so(j.use) + f), f); rec[S.S_SQUAD_TYPE] = 1; rec[S.S_CLASS] = 2; }
    p.writeInt32LE(db.nPl + k, 0); p[S.P_SQUADNO] = 0; p.writeInt16LE(ca, S.P_CA); p.writeInt16LE(pl ? pa : Math.min(200, ca + 5), S.P_PA);
    if (pl && was > 0) { const f = Math.min(1.3, ca / was); for (const q of [S.P_HOME, S.P_CUR, S.P_WORLD]) p.writeInt16LE(Math.max(1, Math.min(200, Math.round(p.readInt16LE(q) * f))), q); rec.writeInt32LE(Math.max(0, Math.round(rec.readInt32LE(S.S_VALUE) * f * f)), S.S_VALUE); }
    // people and clubs that he likes, when they are here
    const pr = who.s.db.prefsOff(who.staff), prefs = Array.from({ length: 12 }, (_, i) => { const v = pr < 0 ? -1 : d.sbuf.readInt32LE(pr + 4 * i); if (v < 0) return -1; if (i < 6) return v < d.nDom ? clubRow(who.s.club[v]) : -1; return v < d.nStaff ? sid.get(who.s.pid[v]) ?? -1 : -1; });
    rec.writeInt32LE(db.nPl + k, db.L.pl_ptr); rec.writeInt32LE(-1, db.L.np_ptr);
    if (db.L.pf_ptr === null) { prefs.forEach((v, i) => rec.writeInt32LE(v, S.V1_PREF_CLUBS + 4 * i)); rec.writeInt32LE(-1, 149); } else { const f = Buffer.alloc(S.PREF_SIZE); f.writeInt32LE(db.nPf + k, 0); prefs.forEach((v, i) => f.writeInt32LE(v, 4 + 4 * i)); pfs.push(f); rec.writeInt32LE(db.nPf + k, db.L.pf_ptr); }
    st.push(rec); pls.push(p); db.bumpNation(x.nation, 1);
  });
  const old = db.sbuf; db.sbuf = Buffer.concat([old.subarray(0, db.npOff), ...st, old.subarray(db.npOff, db.pfOff), ...pls, old.subarray(db.pfOff), ...pfs]); db.nStaff += st.length; db.nPl += pls.length; db.nPf += pfs.length;
  // a club that gives players away keeps its list closed up; the new ones take the free places
  for (const s of gone) { const o = db.so(s); db.sbuf.writeInt32LE(-1, o + S.S_CLUB); db.sbuf.writeInt8(-1, o + S.S_JOB_CLUB); } db.resetMembers(); const mem = db.members(); for (const c of wanted.keys()) db.updateRoster(c, mem.get(c) ?? []);
  const h = encodeHistory(hist); db.extra.set(HIST_FILE, h); db.setIndex(HIST_TID, h.length / HIST_SIZE, 0); db.save();
  if (gone.length) edDelete(dir, gone);
  // ---- what came out
  const c = new Database(dir); if (c.problems.length) throw new CMError("verification failed: " + c.problems.join("; "));
  const mine = new Map<number, number>(); for (let s = 0; s < c.nStaff; s++) { const o = c.so(s), k = c.sbuf.readInt32LE(o + S.S_CLUB); if (k >= 0 && c.po(s) >= 0) mine.set(k, (mine.get(k) ?? 0) + 1); }
  if (c.nStaff !== db.nStaff - gone.length) throw new CMError("verification failed: the number of people is not right");
  const out: RealReport = { players: join.length, careers: join.filter(j => j.e.how !== "estimate").length, estimates: join.filter(j => j.e.how === "estimate").length, clubs: counts.size, removed: gone.length, renamed, divisions: [], sources: plan.sources.map(s => ({ year: s.year, name: s.name })).sort((a, b) => a.year - b.year), leftOut, ages: join.filter(j => R.guessed.has(j.e.pid)).length };
  for (const d of t.leagues) { const l: RealClub[] = []; let nat = ""; for (let k = 0; k < c.nDom; k++) if (c.cbuf.readInt32LE(k * CLUB + S.C_DIV) === d) { nat = nat || c.nationName(c.cbuf.readInt32LE(k * CLUB + S.C_NATION)); const x = counts.get(k) ?? { club: c.clubNames[k], real: 0, estimate: 0, madeUp: 0 }; l.push({ ...x, madeUp: Math.max(0, (mine.get(k) ?? 0) - x.real - x.estimate) }); } out.divisions.push({ nation: nat, name: c.comps[d], clubs: l.sort((a, b) => a.club.localeCompare(b.club)) }); }
  return out;
}
