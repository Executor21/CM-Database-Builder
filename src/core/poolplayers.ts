// The people of a season for the Time Machine, out of the CM Players And Staff Pool: players and staff, each in the job he had then (jobInSeason says which).
// The pool is only read. Its clubs are the ones of the original database (the pool knows their rows); clubs that the season adds are found by their names.
import { norm } from "../cm0102-core/db/binary";
import * as S from "../cm0102-core/db/schema";
import { Database } from "../cm0102-core/db/database";
import { progress } from "../cm0102-core/db/progress";
import { Pool, plain, playsAs, SRC } from "./pool";
import { jobInSeason, type SeasonJob, type SeasonLine } from "./poolseason";
import original90 from "./seasons/original90.json";
import { bornOf, LeagueClub, PAST, type Entry, type Known, type People, type RealPlan, type Row, type Somebody, type YearRecord } from "./realplayers";

const POS_LINE = ["", "gk", "d", "d", "m", "m", "m", "st"], HOW: { [k in SeasonJob<number>["how"]]: Known } = { line: "career", between: "between", gap: "estimate", last: "estimate" };
const nameOf = (f: { first: string; second: string; common: string }) => plain(f.common) || plain(f.first + " " + f.second);

/** 1998, 1999 and 2000 have two databases, the original one of CM3 and the later one with patches: where they put a person in two clubs, the original decides.
 *  season -> number of the person in the pool -> [name, year of birth, club], made by "original.py" (Game Test Harness, Time Machine Years) */
const ORIGINAL: { [year: string]: { [id: string]: (string | number)[] } } = original90, FIRST = / Original$/;
/** the lines of a person without the other clubs of that season, when the original database says which one it was */
const byOriginal = <C>(l: SeasonLine<C>[], year: number, name: string | undefined, nameOfClub: (l: SeasonLine<C>) => string) => { if (!name || !l.some(x => x.year === year && nameOfClub(x) === name)) return l; return l.filter(x => x.year !== year || nameOfClub(x) === name); };

/** One potential for a person in every season: that of the database nearest to his best years, never below the best ability that any database gives him.
 *  A drawn one (-1, -2) stays only for a young man whom no later database knows. 0 = nobody knows it */
export function lifePotential(records: YearRecord[], born: number, best = 0): number {
  let top = best, near: { d: number; pa: number } | null = null, oldest = 0; for (const r of records) {
    if (!r.player) continue; const ca = r.player.readInt16LE(r.po + S.P_CA), pa = r.player.readInt16LE(r.po + S.P_PA), age = r.year - born, d = age < 25 ? 25 - age : Math.max(0, age - 30); if (ca > 0 && ca <= 200) top = Math.max(top, ca); oldest = Math.max(oldest, age); if (pa <= 200 && (!near || d < near.d || (d === near.d && pa > near.pa))) near = { d, pa };
  }
  if (!near) return best ? Math.min(200, best) : 0; if (near.pa > 0) return Math.max(near.pa, top); return oldest < 22 ? near.pa : top;
}
/** the people of a pool as the Time Machine asks for them; pid = number of the person in the pool */
class PoolPeople implements People {
  readonly staff = true; private readonly records = new Map<number, YearRecord[]>(); private readonly nations = new Map<number, [string, string]>();
  constructor(readonly pool: Pool, readonly rows: number, readonly origin: string[], private readonly year: number, private readonly club: Int32Array) {}
  ready(pids: Set<number>): void {
    const first = new Set(this.pool.head.sources.filter(s => FIRST.test(s[1])).map(s => s[0]));
    // in the order of the file, so each block of records is unpacked once
    const l = [...pids].sort((a, b) => this.pool.place(a) - this.pool.place(b)); l.forEach((id, i) => {
      if (i % 5000 === 0) progress("read", i, l.length, true); const near = this.pool.recordsOf(id).sort((a, b) => a.year - b.year || Number(first.has(b.source)) - Number(first.has(a.source)));
      this.records.set(id, near.map(r => {
        const staff = Buffer.alloc(S.S_VALUATION + 1), k = r.staff; k.copy(staff, S.S_CAPS, 0, 2); k.copy(staff, 86, 2, 10); k.copy(staff, S.S_WAGE, 10, 18); k.copy(staff, S.S_SQUAD_TYPE, 18, 21);
        const p = r.kind & 1 ? Buffer.concat([Buffer.alloc(5), r.player], S.PL_SIZE) : null, n = r.kind & 2 ? Buffer.concat([Buffer.alloc(4), r.nonplayer], S.NP_SIZE) : null; return { year: r.year, staff, so: 0, player: p, po: p ? 0 : -1, work: n, wo: n ? 0 : -1 };
      })); const r = near.slice().sort((a, b) => Math.abs(a.year - this.year) - Math.abs(b.year - this.year))[0]; this.nations.set(id, [r?.nation1 ?? "", r?.nation2 ?? ""]);
    });
  }
  static born(p: Pool, id: number, year: number): { born: number; guessed: boolean } { const f = p.fields(id), y = f.dob ? +f.dob.slice(0, 4) : f.yob; if (y) return { born: y, guessed: false }; const l = p.lines(id)[0]; return { born: l && playsAs(l.job) && l.year < year ? Math.max(year - 34, l.year - 19) : year - (l && !playsAs(l.job) ? 45 : 18 + (id % 13)), guessed: true }; }
  key(id: number): string { return `${nameOf(this.pool.fields(id))}|${PoolPeople.born(this.pool, id, this.year).born}`; }
  person(id: number): Somebody {
    const f = this.pool.fields(id), { born, guessed } = PoolPeople.born(this.pool, id, this.year), [n1, n2] = this.nations.get(id) ?? ["", ""], lines: Row[] = [], later: Row[] = [];
    for (const l of this.pool.lines(id)) if (playsAs(l.job)) for (const c of this.pool.clubsOf(l.nation ? `${l.club} [${l.nation}]` : l.club)) { if (this.club[c] >= 0) (l.year < this.year ? lines : later).push({ year: l.year, club: this.club[c], loan: l.loan, apps: l.apps, goals: l.goals }); break; }
    return { first: f.first, second: f.second, common: f.common, nation1: f.nation || n1, nation2: n2 === f.nation ? n1 : n2, born, guessed, dob: f.dob || undefined, records: this.records.get(id) ?? [], lines, later, ca: f.ca || undefined, pa: f.pa || lifePotential(this.records.get(id) ?? [], born, f.ca) || undefined, line: POS_LINE[f.pos] || undefined, caps: f.caps || undefined, goals: f.goals || undefined };
  }
  close(): void { this.pool.close(); }
}

/** the people that the pool has for a season; the same arguments as planRealPlayers. Nothing is written. */
export function planPoolPlayers(dir: string, file: string, year: number, extra: { name: string; short: string; nation: string }[] = [], also: Map<number, string[]> = new Map(), league: LeagueClub[] = []): RealPlan {
  const pool = new Pool(file); try { return plan(pool, new Database(dir), file, year, extra, also, league); } catch (e) { pool.close(); throw e; }
}
function plan(P: Pool, db: Database, file: string, year: number, extra: { name: string; short: string; nation: string }[], also: Map<number, string[]>, league: LeagueClub[]): RealPlan {
  const club = clubs(P, db, year, extra, also, league), origin = Array.from({ length: db.nStaff }, (_, s) => { const o = db.so(s), n = (k: S.NameKind, at: number) => db.nameText(k, db.sbuf.readInt32LE(o + at)), name = nameOf({ first: n("first", S.S_FIRST), second: n("second", S.S_SECOND), common: n("common", S.S_COMMON) }); return name ? `${name}|${bornOf(db.sbuf, o)}` : ""; });
  const at: Entry[] = [], add = (id: number, j: SeasonJob<number> | null) => { if (!j) return; const e: Entry = { pid: id, club: j.club, how: HOW[j.how], job: j.job }; if (j.how === "gap") e.other = j.other; at.push(e); };
  // ---- everybody: first a look at the years only, most people have nothing near the season
  const cs = P.a("c.start"), cy = P.a("c.year"), cc = P.a("c.club"), cj = P.a("c.job"), ca = P.a("c.apps"), cr = P.a("c.src"), ids = P.a("p.id"), texts = P.clubTexts(), says = ORIGINAL[year] ?? {}, yob = P.a("p.yob"), dob = P.a("p.year"), y0 = year - 1900;
  for (let i = 0; i < P.size; i++) {
    if (i % 100000 === 0) progress("read", i, P.size, true); if (P.changed(i)) continue; const a = cs[i], b = cs[i + 1]; if (a === b || cy[a] > y0 || cy[b - 1] < y0 - 4) continue;
    const said = says[ids[i]]; let l: SeasonLine<number>[] = []; for (let k = a; k < b; k++) l.push({ year: 1900 + cy[k], club: said ? cc[k] : club.of(cc[k]), job: cj[k] & 127, loan: cj[k] > 127, apps: ca[k], src: cr[k] });
    if (said) l = byOriginal(l, year, String(said[2]), x => texts[x.club].names[0]).map(x => ({ ...x, club: club.of(x.club) })); add(ids[i], jobInSeason(l, dob[i] || yob[i], year));
  }
  for (const id of P.mineIds()) { const f = P.fields(id), l = P.lines(id).map(x => ({ ...x, club: club.named(x.club, x.nation) })); add(id, jobInSeason(l, f.dob ? +f.dob.slice(0, 4) : f.yob, year)); }
  // ---- one man who is there twice: an estimate or a man without a date of birth whose name is known elsewhere; two of a name and an age in one club
  const who = new Map<number, { name: string; full: string; born: number; dob: string }>(); for (const e of at) { const f = P.fields(e.pid); who.set(e.pid, { name: nameOf(f), full: plain(f.first + " " + f.second), born: f.dob ? +f.dob.slice(0, 4) : f.yob, dob: f.dob }); }
  const sure = new Map<string, number[]>(); for (const e of at) if (e.how !== "estimate") { const w = who.get(e.pid)!; if (w.born) for (const n of new Set([w.name, w.full])) { const l = sure.get(n); if (l) l.push(w.born); else sure.set(n, [w.born]); } }
  const rank: { [k in Known]: number } = { squad: 0, career: 1, between: 2, estimate: 3 }, one = at.filter(e => { const w = who.get(e.pid)!, l = sure.get(w.name) ?? sure.get(w.full); return !l || (e.how === "estimate" ? !(w.born ? l.some(b => Math.abs(b - w.born) <= 4) : true) : !!w.born); });
  const by = new Map<number, Entry[]>(); for (const e of one) { const l = by.get(e.club); if (l) l.push(e); else by.set(e.club, [e]); }
  const entries: Entry[] = []; for (const [c, l] of by) {
    if (c < 0) { entries.push(...l); continue; } l.sort((a, b) => rank[a.how] - rank[b.how] || P.ability(b.pid) - P.ability(a.pid) || a.pid - b.pid); const kept: Entry[] = [];
    for (const e of l) { const w = who.get(e.pid)!; if (kept.some(k => { const x = who.get(k.pid)!; return (x.name === w.name || x.full === w.full) ? Math.abs(x.born - w.born) <= 5 || !x.born || !w.born : !!w.dob && x.dob === w.dob && x.full.split(" ").some(t => t.length > 2 && w.full.split(" ").includes(t)); })) continue; kept.push(e); }
    entries.push(...kept);
  }
  return { year, sources: [{ dir: file, year, name: "CM Players And Staff Pool", people: P.size, careers: P.head.lines, why: "" }], entries, added: new Map(extra.map((e, i) => [e.name, db.nDom + i])), read: new PoolPeople(P, db.nDom, origin, year, club.to) };
}

/** which club of the pool is which of the database (or of those that the season adds): a number of the plan, or -2 and lower for a club that is not there */
function clubs(P: Pool, db: Database, year: number, extra: { name: string; short: string; nation: string }[], also: Map<number, string[]>, league: LeagueClub[]): { to: Int32Array; of(c: number): number; named(club: string, nation: string): number } {
  const names = P.clubTexts(), to = new Int32Array(names.length).fill(-1), row = P.has("t.row") ? P.a("t.row") : null, nation = (c: number) => db.nationName(db.cbuf.readInt32LE(c * S.CLUB_SIZE + S.C_NATION));
  const key = (n: string, x: string) => plain(n) + "|" + norm(x), rows = new Map<string, number>(); for (let c = db.nDom - 1; c >= 0; c--) rows.set(key(db.clubNames[c], nation(c)), c); extra.forEach((e, i) => rows.set(key(e.name, e.nation), db.nDom + i));
  const used = new Set<number>(), set = (c: number, r: number) => { to[c] = r; used.add(r); };
  names.forEach((n, c) => { const r = row?.[c] ? row[c] - 1 : -1; if (r >= 0 && r < db.nDom && plain(db.clubNames[r]) === plain(n.names[0])) set(c, r); }); names.forEach((n, c) => { const r = to[c] < 0 ? rows.get(key(n.names[0], n.nation)) : undefined; if (r !== undefined && !used.has(r)) set(c, r); });
  // ---- the clubs of the season: under their name of that time, or in the row of a predecessor. The people decide when the names give more than one
  const people = new Int32Array(names.length), y = year - 1900, cy = P.a("c.year"), cc = P.a("c.club"); for (let k = 0; k < cy.length; k++) if (cy[k] >= y - 1 && cy[k] <= y + 1) people[cc[k]]++;
  const by = new Map<string, number[]>(); names.forEach((n, c) => { for (const x of new Set(n.names.map(plain))) { const l = by.get(x); if (l) l.push(c); else by.set(x, [c]); } });
  const mine = new Set(league.map(l => l.id)), size = new Map<number, number>(); to.forEach((r, c) => { if (r >= 0) size.set(r, (size.get(r) ?? 0) + people[c]); });
  const more: LeagueClub[] = [...league, ...extra.map((e, i) => ({ id: db.nDom + i, names: [e.name, e.short], nation: e.nation })), ...[...also].map(([id, l]) => ({ id, names: l, nation: nation(id) }))];
  for (const l of league) for (const n of l.pool ?? []) for (const c of by.get(plain(n)) ?? []) if (names[c].names[0] === n) { to[c] = l.id; size.set(l.id, (size.get(l.id) ?? 0) + people[c]); }
  for (const l of more) {
    if ((size.get(l.id) ?? 0) >= 30) continue; const past = PAST.has(norm(l.nation)), all = [...new Set(l.names.flatMap(n => by.get(plain(n)) ?? []))].filter(c => !(to[c] >= 0 && (mine.has(to[c]) || to[c] === l.id)) && people[c] > (size.get(l.id) ?? 0)), here = all.filter(c => norm(names[c].nation) === norm(l.nation)), open = all.filter(c => !names[c].nation), /* the pool does not know the nation of some clubs that are gone: one of that name is enough */ fit = here.length ? here : open.length === 1 ? open : past ? all : [];
    if (!fit.length || (past && !here.length && fit.length > 1)) continue; const c = fit.sort((a, b) => people[b] - people[a])[0]; to[c] = l.id; size.set(l.id, (size.get(l.id) ?? 0) + people[c]);
  }
  const of = (c: number) => (to[c] >= 0 ? to[c] : -2 - c); return { to, of, named: (n, x) => { for (const c of P.clubsOf(x ? `${n} [${x}]` : n)) return of(c); return rows.get(key(n, x)) ?? -1; } };
}
