// Time Machine: the world of an earlier season in one change. What belongs to a season is data (seasons/<year>.json); this file only puts the parts of the app in order:
// old nations, league sizes, the clubs of the season in their divisions, winners up to the start, the names of that time, the European cups, the dates of the people,
// and the changes of the game exe (start year, points for a win, promotion, World Cup hosts). `logged` keeps everything together as one change for Undo.
// The rows of the clubs are those of the original database; a database with other rows is read by name.
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { CMError, norm } from "../cm0102-core/db/binary";
import * as S from "../cm0102-core/db/schema";
import { Database, readJournal } from "../cm0102-core/db/database";
import { decodeText, encodeText } from "../cm0102-core/db/text";
import { wakeClub } from "../cm0102-core/db/oldclubs";
import { orderWith, redealLeague, placeOfNation } from "../cm0102-core/db/swap";
import { sizeChoices } from "../cm0102-core/db/sizes";
import { importHistoryData, FileData } from "../cm0102-core/db/historyimport";
import { moveDates } from "../cm0102-core/db/movedates";
import { oldNationChoices } from "../cm0102-core/db/oldnations";
import { filterEuroCfg, euroNations } from "../cm0102-core/db/eurocfg";
import { oldNationsApply } from "./oldnationsapply";
import { progress } from "../cm0102-core/db/progress";
import { sizesApply } from "./sizesapply";
import { dropTaken } from "./compsapply";
import { swapApply } from "./swapapply";
import { addClubs } from "./build";
import { cityRow, stadiumRow } from "./build3";
import { setupWrite } from "./build4";
import { fillClubs } from "./people";
import { exeKeySlots } from "./exekeys";
import { setEuroPending, setNamesPending } from "./preflight";
import { readNames, readPatches, writeNames, setExePatch, useNames, RenameEntry, RenameKind, NAMES_FILE } from "./names";
import { applyRealPlayers, planRealPlayers, LeagueClub, OldDatabase, RealPlan, RealReport } from "./realplayers";
import { planPoolPlayers } from "./poolplayers";
import season1970 from "./seasons/1970.json";
import season1977 from "./seasons/1977.json";
import season1980 from "./seasons/1980.json";
import season1984 from "./seasons/1984.json";

const CLUB = S.CLUB_SIZE, NATION = S.NATION_SIZE, COMP = 107, SC = 101, STADIUM = 78, CITY = 56, C_STADIUM = 105, ID = "time-machine";
const N_SHORT = 56, N_THREE = 83, N_NATIONALITY = 87;
interface Bytes { at: number; old: string; new: string }
/** a club: its row in the original database, or "+name" for one that the season adds */
type Ref = number | string;
interface Season {
  year: number; /** old nations (keys of oldnations.ts), and those that get a league */ old: string[]; leagues: string[]; /** places of League Sizes */ sizes: string[];
  /** leagues of the time that take the place of another nation's league: whose place, and the names of its competitions there (name in the original game -> name) */ places?: { nation: string; slot: string; names: Record<string, string> }[];
  england: { divisions: string[]; clubs: number[][]; /** row -> tier and place of the season before */ last: Record<string, number[]>; /** where the clubs go that leave */ down: Record<string, number[]> };
  /** hosts of the World Cups and European Championships after the start, for the list of changes */ world: string; /** leagues with two points for a win, when they are not those of 1977 and 1980 */ points?: string; /** places up and down in England, West Germany and Italy, when they are not those of the other seasons */ rules?: string;
  /** divisions with sizes that League Sizes does not have, by the name in the original database */ extraSizes?: { division: string; clubs: number; bytes: Bytes[] }[]; sizesNote?: string;
  /** exe changes of the leagues that only this season has: sizes, rounds, points and places */ era?: { note: string; sizes: Record<string, number>; bytes: Bytes[] };
  /** nation -> its clubs, best division first (two groups of one tier take turns) */ deal: Record<string, Ref[][]>;
  names: Record<string, string[]>; /** row, or "+name" of a new club -> its name in the old databases, when neither of the two others is like it */ aka?: Record<string, string>; /** row -> name in the original database */ was: Record<string, string>;
  /** name, short name, nation, city, stadium, capacity, reputation */ add: (string | number)[][]; /** latitude, longitude, attraction */ cities: Record<string, number[]>;
  /** name in the original database, name, short name, three letters */ comps: string[][]; awards: string[][]; nations: string[][]; euro: Record<string, number[]>; patches: Record<string, Bytes[]>; startYear: Bytes[];
  history: { comps: (string | number)[][]; awards: (string | number)[][] };
}
const SEASONS: Record<number, Season> = { 1970: season1970 as unknown as Season, 1977: season1977 as unknown as Season, 1980: season1980 as unknown as Season, 1984: season1984 as unknown as Season };

export interface TimeMachineArgs { year: number; /** births, contracts and careers of the people move with the start year (default yes) */ dates?: boolean; /** clubs of the leagues with too few people get new ones (default yes) */ fill?: boolean; /** old databases of the user: the real players of the season come from them */ players?: OldDatabase[]; /** file of the Players And Staff Pool: players and staff of the season come from it, and the old databases are not needed */ pool?: string }
export interface TimeMachineChoice { year: number; season: string; nations: string[]; /** "" = it can be done */ why: string }
export interface TimeMachineReport {
  year: number; season: string; divisions: { nation: string; name: string; clubs: string[] }[]; nations: { from: string; to: string }[]; clubs: { from: string; to: string }[]; added: string[]; woken: string[];
  competitions: { from: string; to: string }[]; holders: { name: string; text: string }[]; europe: { nation: string; clubs: string[] }[]; exe: string[]; notes: string[]; /** what the old databases gave */ real?: RealReport;
}
const seasonName = (y: number) => `${y}-${String((y + 1) % 100).padStart(2, "0")}`, STARTS = 2001;
const u32 = (b: Buffer, o: number) => b.readInt32LE(o), text = (b: Buffer, o: number, n: number, t: string) => { if (t.length > n - 1) throw new CMError(`"${t}" is longer than ${n - 1} letters`); encodeText(t, n).copy(b, o); };
const file = (dir: string, f: string): Buffer => { const p = path.join(dir, f); if (!fs.existsSync(p)) throw new CMError(`${f} is not in the database folder`); return Buffer.from(fs.readFileSync(p)); };
const words = (s: string) => norm(s).split(/[^a-z0-9à-ÿ]+/).filter(w => w.length >= 4);

/** the rows of the season's clubs in this database: the same row with the same name, else a club of that name, else the same row when a word of the name is there */
function findClubs(db: Database, s: Season): { row: Map<number, number>; lost: string[] } {
  const row = new Map<number, number>(), lost: string[] = [], byName = new Map<string, number[]>();
  db.clubNames.forEach((n, i) => { const k = norm(n), l = byName.get(k); if (l) l.push(i); else byName.set(k, [i]); });
  const alive = (c: number) => u32(db.cbuf, c * CLUB + S.C_NATION) >= 0;
  for (const [key, was] of Object.entries(s.was)) {
    const i = Number(key), l = (byName.get(norm(was)) ?? []).slice().sort((a, b) => Number(alive(b)) - Number(alive(a)));
    if (i < db.nDom && norm(db.clubNames[i]) === norm(was)) row.set(i, i);
    else if (l.length) row.set(i, l[0]);
    else if (i < db.nDom && words(was).some(w => words(db.clubNames[i]).includes(w))) row.set(i, i);
    else lost.push(was);
  }
  if (new Set(row.values()).size !== row.size) throw new CMError("two clubs of the season are the same club in this database");
  return { row, lost };
}
export function timeMachineChoices(dir: string): TimeMachineChoice[] {
  const db = new Database(dir), done = readPatches(dir).some(p => p.id.startsWith(ID));
  return Object.values(SEASONS).map(s => {
    let why = ""; if (done) why = "The Time Machine has changed this database already. Undo brings it back.";
    else if (db.problems.length) why = "the database is damaged: " + db.problems.join("; ");
    else { try { const { lost } = findClubs(db, s); if (lost.length) why = `${lost.length} clubs of the season are not in this database: ${lost.slice(0, 8).join(", ")}${lost.length > 8 ? "…" : ""}`; } catch (e: any) { why = String(e?.message ?? e); } }
    if (!why) { const l = oldNationChoices(dir), bad = l.find(o => s.leagues.includes(o.key) && o.state === "no"); if (bad) why = bad.why; }
    return { year: s.year, season: seasonName(s.year), nations: ["England", ...Object.keys(s.deal)], why };
  });
}

/** the plan for the real players: the clubs of the season with their names of that time, and with those of the original database */
function readPlayers(dir: string, s: Season, a: TimeMachineArgs): RealPlan {
  const db = new Database(dir), row = findClubs(db, s).row, added = new Map(s.add.map((x, i) => [String(x[0]), db.nDom + i])), also = new Map(Object.entries(s.names).map(([k, l]) => [row.get(Number(k))!, l]));
  const league = [["England", s.england.clubs] as [string, Ref[][]], ...Object.entries(s.deal)].flatMap(([nation, l]) => l.flat().map((r): LeagueClub => (typeof r === "number" ? { id: row.get(r)!, names: [...(s.aka?.[r] ? [s.aka[r]] : []), ...(s.names[r] ?? []).slice(0, 1), s.was[r]], nation } : { id: added.get(r.slice(1))!, names: [...(s.aka?.[r] ? [s.aka[r]] : []), r.slice(1)], nation })));
  const extra = s.add.map(x => ({ name: String(x[0]), short: String(x[1]), nation: String(x[2]) }));
  return a.pool ? planPoolPlayers(dir, a.pool, s.year, extra, also, league) : planRealPlayers(dir, a.players!, s.year, extra, also, league);
}

/** gives records their new names, all at once (two of them can change names with each other), with the names that the exe looks for */
function rename(dir: string, s: Season, row: Map<number, number>, out: TimeMachineReport): void {
  const db = new Database(dir), cc = file(dir, "club_comp.dat"), sc = file(dir, "staff_comp.dat"), old = readNames(dir), list: RenameEntry[] = [], N = db.nations.length;
  // ---- clubs; an old row without a nation that has the name already takes the present one
  const id = new Map<string, number>(); db.clubNames.forEach((n, i) => { const k = norm(n); if (!id.has(k)) id.set(k, i); }); const cfg = new Map<string, string>();
  for (const [key, [name, short]] of Object.entries(s.names)) {
    const c = row.get(Number(key))!, was = db.clubNames[c], wasShort = db.clubShort[c], other = id.get(norm(name)); if (was === name) { text(db.cbuf, c * CLUB + S.C_SHORT, 26, short); continue; }
    if (other !== undefined && other !== c) { if (u32(db.cbuf, other * CLUB + S.C_NATION) >= 0) { out.notes.push(`${was} keeps its name: the database has another club called ${name}.`); continue; } text(db.cbuf, other * CLUB + S.C_NAME, 51, was); text(db.cbuf, other * CLUB + S.C_SHORT, 26, wasShort); db.clubNames[other] = was; id.set(norm(was), other); }
    text(db.cbuf, c * CLUB + S.C_NAME, 51, name); text(db.cbuf, c * CLUB + S.C_SHORT, 26, short); db.clubNames[c] = name; id.set(norm(name), c); cfg.set(norm(was), name); list.push({ kind: "club", from: was, to: name }); out.clubs.push({ from: was, to: name });
  }
  db.dirty.add("club.dat");
  // ---- competitions and awards
  const change = (kind: RenameKind, b: Buffer, z: number, f: (name: string, nation: string) => [string, string?, string?] | null, at: number) => {
    const rows = Array.from({ length: Math.floor(b.length / z) }, (_, i) => decodeText(b, i * z + 4, 51)), todo: [number, string, string?, string?][] = [];
    rows.forEach((n, i) => { const t = f(n, db.nationName(u32(b, i * z + at))); if (t && t[0] !== n) todo.push([i, ...t] as [number, string, string?, string?]); });
    const mine = new Set(todo.map(t => t[0])), taken = new Set(rows.filter((_, i) => !mine.has(i)).map(norm));
    for (const [i, to, short, three] of todo) { if (taken.has(norm(to))) throw new CMError(`"${to}" is in the database already`); taken.add(norm(to)); text(b, i * z + 4, 51, to); if (short) text(b, i * z + 56, 26, short); if (three) text(b, i * z + 83, 4, three); list.push({ kind, from: rows[i], to }); if (kind === "comp") out.competitions.push({ from: rows[i], to }); }
    return todo.length > 0;
  };
  const comps = new Map(s.comps.map(([a, ...b]) => [norm(a), b as [string, string, string?]])), awards = s.awards.map(([n, a, b]) => [n, new RegExp(a), b] as [string, RegExp, string]);
  if (change("comp", cc, COMP, n => comps.get(norm(n)) ?? null, 93)) db.extra.set("club_comp.dat", cc);
  if (change("award", sc, SC, (n, nat) => { const r = awards.find(x => x[0] === nat && x[1].test(n)); return r ? [n.replace(r[1], r[2])] : null; }, 87)) db.extra.set("staff_comp.dat", sc);
  // ---- nations and their two national teams
  for (const [from, to, short, three, people] of s.nations) {
    const n = db.nationId.get(norm(from)); if (n === undefined) continue; const twin = db.nationId.get(norm(to)); if (twin !== undefined) { out.notes.push(`${from} keeps its name: ${to} is in the database already.`); continue; }
    text(db.nbuf, n * NATION + 4, 51, to); text(db.nbuf, n * NATION + N_SHORT, 26, short); text(db.nbuf, n * NATION + N_THREE, 4, three); text(db.nbuf, n * NATION + N_NATIONALITY, 26, people); db.nations[n] = to;
    for (const k of [n, N + n]) if (k < db.nNat) { text(db.ncbuf, k * CLUB + S.C_NAME, 51, to); text(db.ncbuf, k * CLUB + S.C_SHORT, 26, short); }
    db.dirty.add("nation.dat"); db.dirty.add("nat_club.dat"); list.push({ kind: "nation", from, to }); out.nations.push({ from, to });
  }
  // ---- the list for the exe, and the text files
  const slots = exeKeySlots(), finds = (kind: string, name: string) => slots.some(x => x.kind === kind && x.names.some(n => norm(n) === norm(name))), done = new Set<RenameEntry>(), add: RenameEntry[] = [];
  for (const r of list) { const e = old.find(x => x.kind === r.kind && norm(x.to) === norm(r.from)), orig = e?.from ?? r.from; if (e) done.add(e); if (finds(r.kind, orig) && norm(orig) !== norm(r.to)) add.push({ kind: r.kind, from: orig, to: r.to }); }
  const euro = europe(dir, db, s, row, cfg, out);
  writeNames(dir, [...old.filter(x => !done.has(x)), ...add]); setNamesPending(old); setEuroPending(euro); useNames(dir);
  try { db.save(); } finally { setNamesPending(null); setEuroPending(null); }
  if (euro !== null) writeText(dir, "euro.cfg", euro);
  const pundit = path.join(dir, "pundit.cfg"); if (fs.existsSync(pundit)) { const t = fs.readFileSync(pundit, "latin1"), n = t.replace(/"([^"\r\n]*)"/g, (all, x) => (cfg.has(norm(x)) ? `"${cfg.get(norm(x))}"` : all)); if (n !== t) writeText(dir, "pundit.cfg", n); }
}
const writeText = (dir: string, f: string, t: string) => { const p = path.join(dir, f); try { fs.chmodSync(p, 0o666); } catch { /* the write says it */ } fs.writeFileSync(p, t, "latin1"); };

/** euro.cfg: first the clubs that played in the European cups that season, then the best of the league, then those that were there */
function europe(dir: string, db: Database, s: Season, row: Map<number, number>, cfg: Map<string, string>, out: TimeMachineReport): string | null {
  const p = path.join(dir, "euro.cfg"); if (!fs.existsSync(p)) return null;
  const raw = fs.readFileSync(p, "latin1"), nl = raw.includes("\r\n") ? "\r\n" : "\n", blocks: { head: string; lines: string[] }[] = [];
  for (const l of raw.split(/\r?\n/)) { if (l.startsWith("*")) blocks.push({ head: l.slice(1).trim(), lines: [] }); else if (blocks.length && l.trim()) blocks[blocks.length - 1].lines.push(cfg.get(norm(l)) ?? l.trim()); }
  for (const b of blocks) {
    const e = Object.entries(s.euro).find(([n]) => norm(n) === norm(b.head)); if (!e) continue; const nat = db.nationId.get(norm(b.head));
    const ok = (c: number | undefined): c is number => c !== undefined && u32(db.cbuf, c * CLUB + S.C_NATION) === nat && db.cbuf.readInt16LE(c * CLUB + S.C_REP) > 0;
    const top = norm(b.head) === "england" ? s.england.clubs[0] : s.deal[e[0]]?.[0] ?? [], first = e[1].map(c => row.get(c)).filter(ok), next = top.map(c => (typeof c === "number" ? row.get(c) : undefined)).filter(ok);
    const all = [...new Set([...[...first, ...next].map(c => db.clubNames[c]), ...b.lines])]; b.lines = all.slice(0, Math.max(b.lines.length, first.length, 8)); out.europe.push({ nation: b.head, clubs: first.map(c => db.clubNames[c]) });
  }
  const t = filterEuroCfg(blocks.map(b => ["*" + b.head, ...b.lines, ""].join(nl)).join(nl), euroNations(db.nbuf, db.cbuf, i => db.nations[i])); for (const d of t.dropped) out.notes.push(`euro.cfg: ${d.header.slice(1)} is left out (${d.why}).`);
  return t.text;
}

/** the clubs that the season has and the database has not, with a stadium */
function addMissing(dir: string, s: Season, out: TimeMachineReport): Map<string, number> {
  const ids = new Map<string, number>(), db = new Database(dir), have = new Map(db.clubNames.map((n, i) => [norm(n), i] as [string, number])), todo = s.add.filter(a => { const c = have.get(norm(String(a[0]))); if (c !== undefined) ids.set(String(a[0]), c); return c === undefined; }); if (!todo.length) return ids;
  const r = addClubs(dir, todo.map(a => ({ name: String(a[0]), short: String(a[1]), nation: String(a[2]), reputation: Number(a[6]) }))); todo.forEach((a, i) => ids.set(String(a[0]), r.ids[i])); out.added.push(...todo.map(a => `${a[0]} (${a[2]})`));
  const d = new Database(dir); let cities = file(dir, "city.dat"), stadia = file(dir, "stadium.dat"); const nC = cities.length, nS = stadia.length;
  for (const a of todo) {
    const nat = d.nationId.get(norm(String(a[2])))!, name = String(a[3]), stadium = String(a[4]); let city = -1, st = -1;
    for (let i = 0; (i + 1) * CITY <= cities.length && city < 0; i++) if (norm(decodeText(cities, i * CITY + 4, 26)) === norm(name) && u32(cities, i * CITY + 31) === nat) city = i;
    if (city < 0) { const g = s.cities[name]; if (!g) throw new CMError(`the city ${name} is not in the database`); city = cities.length / CITY; cities = Buffer.concat([cities, cityRow(city, name, nat, g[0], g[1], g[2], -2)]); }
    for (let i = 0; (i + 1) * STADIUM <= stadia.length && st < 0; i++) if (u32(stadia, i * STADIUM + 56) === city && norm(decodeText(stadia, i * STADIUM + 4, 51)) === norm(stadium)) st = i;
    if (st < 0) { st = stadia.length / STADIUM; stadia = Buffer.concat([stadia, stadiumRow(st, stadium, city, Number(a[5]), Math.round(Number(a[5]) / 3), 0, false, false)]); }
    d.cbuf.writeInt32LE(st, ids.get(String(a[0]))! * CLUB + C_STADIUM);
  }
  if (cities.length !== nC) { d.extra.set("city.dat", cities); d.setIndex(21, cities.length / CITY); } if (stadia.length !== nS) { d.extra.set("stadium.dat", stadia); d.setIndex(5, stadia.length / STADIUM); }
  d.dirty.add("club.dat"); d.save(); return ids;
}

/** the clubs of the season get the nation of their league, and a name that is known enough for their division */
function settle(dir: string, s: Season, at: (r: Ref) => number, out: TimeMachineReport): void {
  const db = new Database(dir), b = db.cbuf, nat = (c: number) => u32(b, c * CLUB + S.C_NATION), count = (n: number, by: number) => { const p = n * NATION + S.N_CLUBS; db.nbuf.writeInt16LE(db.nbuf.readInt16LE(p) + by, p); };
  for (const [nation, tiers] of [["England", s.england.clubs] as [string, Ref[][]], ...Object.entries(s.deal)]) {
    const n = db.nationId.get(norm(nation))!;
    for (const tier of tiers) {
      const l = tier.map(at), rep = (c: number) => b.readInt16LE(c * CLUB + S.C_REP);
      for (const c of l) {
        const o = c * CLUB, from = nat(c); if (from === n) continue;
        if (from < 0) { wakeClub(db, c, n); out.woken.push(`${db.clubNames[c]} (${nation})`); continue; }
        // a club of the league of its own country (Bangor City in Wales): the best club there without a division takes its place
        const d = u32(b, o + S.C_DIV); count(from, -1); count(n, 1); b.writeInt32LE(n, o + S.C_NATION);
        if (d >= 0) { let best = -1; for (let k = 0; k < db.nDom; k++) if (nat(k) === from && u32(b, k * CLUB + S.C_DIV) !== d && !/ (B|II|Reserves)$/.test(db.clubNames[k]) && (best < 0 || rep(k) > rep(best))) best = k; if (best >= 0) { b.writeInt32LE(d, best * CLUB + S.C_DIV); b.writeInt32LE(d, best * CLUB + S.C_LASTDIV); } }
        for (const k of [S.C_DIV, S.C_LASTDIV, S.C_RESDIV]) b.writeInt32LE(-2, o + k); out.notes.push(`${db.clubNames[c]} plays in the league of ${nation}.`);
      }
      const low = l.map(rep).sort((x, y) => x - y)[Math.floor(l.length / 5)]; for (const c of l) if (rep(c) < low) b.writeInt16LE(low, c * CLUB + S.C_REP);
    }
  }
  db.dirty.add("club.dat"); db.dirty.add("nation.dat"); db.save();
}

/** England: its divisions are fixed in the exe, so the clubs go straight to them, with the division and the place of the season before */
function england(dir: string, s: Season, at: (r: Ref) => number): void {
  const db = new Database(dir), b = db.cbuf, e = s.england, id = (n: string) => { const i = db.comps.findIndex(c => norm(c) === norm(n)); if (i < 0) throw new CMError(`competition "${n}" is not in the database`); return i; };
  const div = e.divisions.map(id), lower = Object.keys(e.down).map(id), was = new Set<number>(), playing = new Set(e.clubs.flat().map(at)), down = new Map(Object.values(e.down).flatMap((l, i) => l.map(c => [at(c), lower[i]] as [number, number])));
  const put = (c: number, d: number, last: number, pos: number) => { b.writeInt32LE(d, c * CLUB + S.C_DIV); b.writeInt32LE(last, c * CLUB + S.C_LASTDIV); b.writeInt8(pos, c * CLUB + S.C_LASTPOS); };
  for (let c = 0; c < db.nDom; c++) if (div.includes(u32(b, c * CLUB + S.C_DIV)) && !playing.has(c)) was.add(c);
  const size = (d: number) => { let k = 0; for (let c = 0; c < db.nDom; c++) if (u32(b, c * CLUB + S.C_DIV) === d) k++; return k; };
  e.clubs.forEach((l, t) => l.forEach(r => { const [x, pos] = e.last[String(r)]; put(at(r), div[t], div[x], pos); }));
  // a club of a lower division that came down from here in the summer of the database is no club of last season any more: the FA Cup counts them (a club too many = one drawn twice)
  for (let c = 0; c < db.nDom; c++) if (!playing.has(c) && !was.has(c) && div.includes(u32(b, c * CLUB + S.C_LASTDIV))) b.writeInt32LE(u32(b, c * CLUB + S.C_DIV), c * CLUB + S.C_LASTDIV);
  let k = 0; for (const c of was) { const d = down.get(c) ?? lower.slice().sort((x, y) => size(x) - size(y))[0]; put(c, d, d, 21 + (k++ % 20)); }
  e.clubs.forEach((l, t) => { if (size(div[t]) !== l.length) throw new CMError(`${e.divisions[t]} would have ${size(div[t])} clubs instead of ${l.length}`); });
  db.dirty.add("club.dat"); db.save();
}

const EXE: [string, string, string[]][] = [["start-year", "The game starts in {year}", []], ["points", "Two points for a win in England, Italy, Greece, West Germany, the Soviet Union and Yugoslavia", ["England", "Italy", "Greece", "Germany", "Russia", "Croatia"]],
  ["places", "England without play-offs (3 up and 3 down, 4 from the Fourth Division, nobody leaves the League), Italy with 3 down from Serie A and 4 from Serie B", ["England:places", "Italy:places"]],
  ["world", "{world}, two points in the qualifiers", ["world"]]];

/** what the Time Machine is doing, for the window: a new line for every part, so that everybody sees that it goes on */
const STEPS = ["Reading the real players", "Nations and league sizes", "Clubs and divisions", "Winners and names", "Birth dates and contracts", "Real players go to their clubs", "New players for clubs with too few", "Checking what came out"];
const step = (i: number) => progress(`${i + 1}/${STEPS.length} ${STEPS[i]}`, 0, 0, true);

/** Makes the database one of an earlier season. When any part fails, `logged` puts everything back. */
export function timeMachineApply(dir: string, a: TimeMachineArgs): { report: TimeMachineReport; notes: string[] } { let people: RealPlan["read"] | null = null; try { return go(dir, a, p => { people = p; }); } finally { (people as RealPlan["read"] | null)?.close(); } }
function go(dir: string, a: TimeMachineArgs, opened: (p: RealPlan["read"]) => void): { report: TimeMachineReport; notes: string[] } {
  const j = readJournal(dir); if (j) throw new CMError(`an earlier write to this database was interrupted - restore the backup ${j.backup} first`);
  const s = SEASONS[a.year]; if (!s) throw new CMError(`the Time Machine has no season that starts in ${a.year}`); const why = timeMachineChoices(dir).find(c => c.year === a.year)!.why; if (why) throw new CMError(why);
  const out: TimeMachineReport = { year: s.year, season: seasonName(s.year), divisions: [], nations: [], clubs: [], added: [], woken: [], competitions: [], holders: [], europe: [], exe: [], notes: [] };
  if (a.pool || a.players?.length) step(0);
  // ---- who played where: read while the clubs still have the names and the people of the original database
  const real = a.pool || a.players?.length ? readPlayers(dir, s, a) : null, parts = new Map<string, string>(); if (real) opened(real.read);
  // ---- nations and league sizes
  step(1);
  const old = oldNationChoices(dir).filter(o => s.old.includes(o.key) && (o.state === "ready" || o.state === "named"));
  if (old.length) for (const r of oldNationsApply(dir, old.map(o => ({ key: o.key, merge: true, rename: true, league: s.leagues.includes(o.key) }))).reports) { for (const p of r.parts) parts.set(norm(p), r.nation); out.nations.push(...r.renames.filter(x => x.kind === "nation" && norm(x.to) === norm(r.nation)).map(({ from, to }) => ({ from, to }))); if (!out.nations.some(n => n.to === r.nation)) out.nations.push({ from: r.parts.join(", "), to: r.nation }); }
  for (const p of s.places ?? []) if (placeOfNation(dir, p.nation) !== p.slot) { swapApply(dir, { slot: p.slot, nation: p.nation, names: p.names }); useNames(dir); }
  const sizes = sizeChoices(dir), no = sizes.find(c => s.sizes.includes(c.place) && c.why); if (no) throw new CMError(`${no.place}: ${no.why}`);
  const todo = sizes.filter(c => s.sizes.includes(c.place) && !c.on).map(c => ({ place: c.place, on: true })); if (todo.length) sizesApply(dir, todo);
  if (s.extraSizes?.length) { setExePatch(dir, `${ID}:sizes`, { id: `${ID}:sizes`, note: s.sizesNote!, sizes: Object.fromEntries(s.extraSizes.map(x => [x.division, x.clubs])), bytes: s.extraSizes.flatMap(x => x.bytes) }); useNames(dir); out.exe.push(s.sizesNote!); }
  if (s.era) { setExePatch(dir, `${ID}:leagues`, { id: `${ID}:leagues`, note: s.era.note, sizes: s.era.sizes, bytes: s.era.bytes }); useNames(dir); out.exe.push(s.era.note); }
  for (const n of Object.keys(s.deal)) if (!placeOfNation(dir, n)) throw new CMError(`${n} has no league in this database`);
  // ---- clubs
  step(2);
  const added = addMissing(dir, s, out), row = findClubs(new Database(dir), s).row, at = (r: Ref): number => { const c = typeof r === "number" ? row.get(r) : added.get(r.slice(1)); if (c === undefined) throw new CMError(`the club ${typeof r === "number" ? s.was[r] ?? r : r.slice(1)} is not in the database`); return c; };
  settle(dir, s, at, out); england(dir, s, at);
  for (const [n, tiers] of Object.entries(s.deal)) { const l = tiers.flat().map(at), mine = new Set(l); redealLeague(dir, n, [...l, ...orderWith(dir, n, []).filter(c => !mine.has(c))]); }
  // ---- winners up to the start, then the names
  step(3);
  const rows = s.history, comps = rows.comps.map(r => ({ name: String(r[0]), year: Number(r[1]), season: !!r[2], who: [r[3], r[4], r[5]].map(String), points: [0, 0, 0], host: String(r[6] ?? ""), check: 0 })), prizes = rows.awards.map(r => ({ name: String(r[0]), year: Number(r[1]), season: false, who: [r[2], r[3], r[4]].map(String), points: [r[5], r[6], r[7]].map(Number), host: "", check: 0 }));
  const data: FileData = { comps, awards: prizes, marked: false, faults: null, bad: [] }, plan = importHistoryData(dir, data, { start: s.year }).plan;
  dropLaterCups(dir, s.year);
  out.woken.push(...plan.woken.map(w => `${w.club} (${w.nation})`)); if (plan.removed) out.notes.push(`${plan.removed} winners after the start of ${s.year} are taken out of the history, ${plan.added} earlier ones come in.`);
  rename(dir, s, row, out);
  // ---- people
  step(4);
  const by = s.year - STARTS; if (a.dates !== false || real) { moveDates(dir, { years: by, what: ["births", "contracts", "careers"], scope: "all" }); out.notes.push(`Everybody was born ${-by} years earlier, and contracts and careers moved with them.`); }
  if (fs.existsSync(path.join(dir, "player_setup.cfg"))) { setupWrite(dir, []); out.notes.push(`player_setup.cfg is empty now: its injuries, loans and transfers belong to ${STARTS}.`); }
  const db = new Database(dir), divs = [...new Set([...s.england.clubs, ...Object.values(s.deal)].flat(2).map(at).map(c => u32(db.cbuf, c * CLUB + S.C_DIV)))].filter(d => d >= 0 && sizeOf(db, d) <= 24);
  if (real) {
    step(5); for (const [from, to] of s.nations) parts.set(norm(from), to);
    const r = out.real = applyRealPlayers(dir, real, { leagues: new Set(divs), nations: parts, added, seed: s.year });
    out.notes.push(`${r.players} real players are in ${r.clubs} clubs: ${r.careers} by ${a.pool ? "their careers in the pool" : "the squads and careers of the old databases"}${r.estimates ? (a.pool ? `, ${r.estimates} by an estimate, because no source knows this season of them` : `, ${r.estimates} because they were there in the last database before ${s.year} and nothing later is known (an estimate)`) : ""}. The players of ${STARTS} are gone from these clubs, and the other players have made-up names.`); if (r.ages) out.notes.push(`${r.ages} of the real players have no date of birth in the old databases: their age is a guess.`);
    if (r.staff) out.notes.push(`${r.staff.managers} real managers and ${r.staff.others} other real staff have the jobs of that season. All other staff has made-up names.`); if (r.free) out.notes.push(`${r.free} real players are free: they were active, but no source knows their club or it is not in the database.`);
  }
  if (a.fill !== false) { step(6); const r = fillClubs(dir, { divisions: divs.map(d => db.comps[d]), players: 18, manager: true, coaches: 1, physios: 1, year: a.dates === false ? STARTS : s.year }); if (r.added) out.notes.push(`${r.players} players and ${r.staff} staff with made-up names fill the clubs of these leagues that had too few people.`); }
  // ---- the exe
  for (const [id, note, parts] of EXE) { const n = id === "points" && s.points ? s.points : id === "places" && s.rules ? s.rules : note.replace("{year}", String(s.year)).replace("{world}", s.world); setExePatch(dir, `${ID}:${id}`, { id: `${ID}:${id}`, note: n, ...(id === "start-year" ? { year: s.year } : {}), bytes: parts.length ? parts.flatMap(p => s.patches[p] ?? []) : s.startYear }); out.exe.push(n); }
  for (const n of dropTaken(dir)) out.notes.push(`Taken out of the changes for the exe, because the season has its own rules there: ${n}.`);
  useNames(dir);
  // ---- what came out
  step(7);
  const c = new Database(dir), wantNations = ["England", ...Object.keys(s.deal)];
  for (const n of wantNations) { const nat = c.nationId.get(norm(n))!; for (const d of divs.filter(x => c.cbuf && clubsIn(c, x).some(k => u32(c.cbuf, k * CLUB + S.C_NATION) === nat)).sort((x, y) => tierOf(s, at, c, x) - tierOf(s, at, c, y) || x - y)) out.divisions.push({ nation: n, name: c.comps[d], clubs: clubsIn(c, d).map(k => c.clubNames[k]).sort((x, y) => x.localeCompare(y)) }); }
  for (const l of plan.lines) if (l.kind === "club" && l.after) { const i = out.competitions.find(x => norm(x.from) === norm(l.name)); out.holders.push({ name: i?.to ?? l.name, text: l.after }); }
  return { report: out, notes: [`The database starts in ${s.year} now.`, ...out.notes] };
}
/** Tournaments of nations that were decided after the start in July of the same year. The game plays them itself: with the real winner in the history the year would be there twice. */
const LATER = ["olympic games", "asian cup"];
function dropLaterCups(dir: string, year: number): void {
  const FILE = "nation_comp_history.dat", TID = 20, SIZE = 26, db = new Database(dir), b = fs.readFileSync(path.join(dir, FILE)), rows = Array.from({ length: Math.floor(b.length / SIZE) }, (_, i) => b.subarray(i * SIZE, (i + 1) * SIZE));
  const nc = fs.readFileSync(path.join(dir, "nation_comp.dat")), later = new Set<number>(); for (let o = 0; o + S.COMP_SIZE <= nc.length; o += S.COMP_SIZE) if (LATER.includes(norm(decodeText(nc, o + 4, 51)))) later.add(nc.readInt32LE(o));
  const keep = rows.filter(r => r.readUInt16LE(8) !== year || !later.has(r.readInt32LE(4))); if (keep.length === rows.length) return;
  db.extra.set(FILE, Buffer.concat(keep)); if (db.byTid.has(TID)) db.setIndex(TID, keep.length); db.save();
}
const clubsIn = (db: Database, d: number) => { const l: number[] = []; for (let c = 0; c < db.nDom; c++) if (u32(db.cbuf, c * CLUB + S.C_DIV) === d) l.push(c); return l; };
const sizeOf = (db: Database, d: number) => clubsIn(db, d).length;
const tierOf = (s: Season, at: (r: Ref) => number, db: Database, d: number) => { for (const tiers of [s.england.clubs as Ref[][], ...Object.values(s.deal)]) { const i = tiers.findIndex(t => t.some(r => u32(db.cbuf, at(r) * CLUB + S.C_DIV) === d)); if (i >= 0) return i; } return 9; };

/** what would change: the same work on a copy in the temporary folder, so what is shown is what comes */
export function previewTimeMachine(dir: string, a: TimeMachineArgs): TimeMachineReport {
  const j = readJournal(dir); if (j) throw new CMError(`an earlier write to this database was interrupted - restore the backup ${j.backup} first`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cm-time-machine-"));
  try { for (const f of fs.readdirSync(dir)) if (/\.(dat|cfg)$/i.test(f) || f === NAMES_FILE) { const p = path.join(dir, f); if (fs.statSync(p).isFile()) { fs.copyFileSync(p, path.join(tmp, f)); fs.chmodSync(path.join(tmp, f), 0o666); } } useNames(tmp); return timeMachineApply(tmp, a).report; }
  finally { useNames(dir); fs.rmSync(tmp, { recursive: true, force: true }); }
}
