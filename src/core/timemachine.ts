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
import { addOwnWinners, fixRodos } from "./winners";
import { moveDates } from "../cm0102-core/db/movedates";
import { oldNationChoices } from "../cm0102-core/db/oldnations";
import { filterEuroCfg, euroNations } from "../cm0102-core/db/eurocfg";
import { oldNationsApply } from "./oldnationsapply";
import { progress } from "../cm0102-core/db/progress";
import { sizesApply, dropFreeSizes } from "./sizesapply";
import { dropTaken } from "./compsapply";
import { refitPoints } from "./points";
import { swapApply } from "./swapapply";
import { addClubs } from "./build";
import { cityRow, stadiumRow } from "./build3";
import { setupWrite } from "./build4";
import { fillClubs } from "./people";
import { exeKeySlots } from "./exekeys";
import { setEuroPending, setNamesPending } from "./preflight";
import { readNames, readPatches, writeNames, setExePatch, useNames, RenameEntry, RenameKind, NAMES_FILE } from "./names";
import { cwcApply, CWC_LAST } from "./cwc";
import { CUPNAMES, cupNameOf, cupNamesPatch } from "./cupnames";
import { southamApply, SOUTHAM_LAST } from "./southam";
import { applyRealPlayers, planRealPlayers, LeagueClub, OldDatabase, RealPlan, RealReport } from "./realplayers";
import { planPoolPlayers } from "./poolplayers";
import season1965 from "./seasons/1965.json";
import season1966 from "./seasons/1966.json";
import season1967 from "./seasons/1967.json";
import season1968 from "./seasons/1968.json";
import season1969 from "./seasons/1969.json";
import season1971 from "./seasons/1971.json";
import season1972 from "./seasons/1972.json";
import season1973 from "./seasons/1973.json";
import season1974 from "./seasons/1974.json";
import season1975 from "./seasons/1975.json";
import season1976 from "./seasons/1976.json";
import season1978 from "./seasons/1978.json";
import season1979 from "./seasons/1979.json";
import season1970 from "./seasons/1970.json";
import season1977 from "./seasons/1977.json";
import season1980 from "./seasons/1980.json";
import season1984 from "./seasons/1984.json";
import season1981 from "./seasons/1981.json";
import season1982 from "./seasons/1982.json";
import season1983 from "./seasons/1983.json";
import season1985 from "./seasons/1985.json";
import season1986 from "./seasons/1986.json";
import season1987 from "./seasons/1987.json";
import season1988 from "./seasons/1988.json";
import season1989 from "./seasons/1989.json";
import season1990 from "./seasons/1990.json";
import season1991 from "./seasons/1991.json";
import season1992 from "./seasons/1992.json";
import season1993 from "./seasons/1993.json";
import season1994 from "./seasons/1994.json";
import season1995 from "./seasons/1995.json";
import season1996 from "./seasons/1996.json";
import season1997 from "./seasons/1997.json";
import season1998 from "./seasons/1998.json";
import season1999 from "./seasons/1999.json";
import season2000 from "./seasons/2000.json";
import history90 from "./seasons/history90.json";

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
  /** what is not the real thing in this season, because no table was found */ open?: string[]; /** divisions with sizes that League Sizes does not have, by the name in the original database */ extraSizes?: { division: string; clubs: number; bytes: Bytes[] }[]; sizesNote?: string;
  /** exe changes of the leagues that only this season has: sizes, rounds, points and places */ era?: { note: string; sizes: Record<string, number>; bytes: Bytes[] };
  /** nation -> its clubs, best division first (two groups of one tier take turns) */ deal: Record<string, Ref[][]>;
  names: Record<string, string[]>; /** row, or "+name" of a new club -> its name in the old databases, when neither of the two others is like it */ aka?: Record<string, string>; /** row -> clubs of the pool that hold its people that season (the old database had the club in another row) */ pool?: Record<string, string[]>; /** row -> name in the original database */ was: Record<string, string>;
  /** name, short name, nation, city, stadium, capacity, reputation */ add: (string | number)[][]; /** latitude, longitude, attraction */ cities: Record<string, number[]>;
  /** name in the original database, name, short name, three letters */ comps: string[][]; awards: string[][]; nations: string[][]; euro: Record<string, number[]>; patches: Record<string, Bytes[]>; startYear: Bytes[];
  /** winners up to the start; without them those of history90.json (1965 to 2001), which the seasons from 1989 share, with other names for some competitions */ history?: { comps: (string | number)[][]; awards: (string | number)[][] }; alias?: Record<string, string>; /** points for a win in the qualifiers, when the season says it */ qualifiers?: number;
}
const SEASONS: Record<number, Season> = { 1970: season1970 as unknown as Season, 1977: season1977 as unknown as Season, 1980: season1980 as unknown as Season, 1984: season1984 as unknown as Season };
for (const s of [season1965, season1966, season1967, season1968, season1969, season1971, season1972, season1973, season1974, season1975, season1976, season1978, season1979, season1981, season1982, season1983, season1985, season1986, season1987, season1988, season1989, season1990, season1991, season1992, season1993, season1994, season1995, season1996, season1997, season1998, season1999, season2000]) if (!("gaps" in s) || process.env.CM_UNFINISHED) SEASONS[s.year] = s as unknown as Season; // gaps = a season whose tables are not all there yet

export interface TimeMachineArgs { year: number; /** births, contracts and careers of the people move with the start year (default yes) */ dates?: boolean; /** clubs of the leagues with too few people get new ones (default yes) */ fill?: boolean; /** the European Cup Winners' Cup is played, in seasons up to 1998-99 (default yes) */ cwc?: boolean; /** Supercopa 1988 to 1997, CONMEBOL 1992 to 1999, Mercosur and Merconorte from 1998, in seasons up to 1999-2000 (default yes) */ southam?: boolean; /** old databases of the user: the real players of the season come from them */ players?: OldDatabase[]; /** file of the CM Players And Staff Pool: players and staff of the season come from it, and the old databases are not needed */ pool?: string }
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
/** name in the original database -> names that the club has in this season */
export function namesOfSeason(year: number): Map<string, string[]> { const s = SEASONS[year]; return new Map(s ? Object.entries(s.was).map(([k, n]) => [norm(n), s.names[k] ?? []] as [string, string[]]) : []); }
export function timeMachineChoices(dir: string): TimeMachineChoice[] {
  const db = new Database(dir), done = readPatches(dir).some(p => p.id.startsWith(ID));
  let old: ReturnType<typeof oldNationChoices> | null = null;
  return Object.values(SEASONS).map(s => {
    let why = ""; if (done) why = "The Time Machine has changed this database already. Undo brings it back.";
    else if (db.problems.length) why = "the database is damaged: " + db.problems.join("; ");
    else { try { const { lost } = findClubs(db, s); if (lost.length) why = `${lost.length} clubs of the season are not in this database: ${lost.slice(0, 8).join(", ")}${lost.length > 8 ? "…" : ""}`; } catch (e: any) { why = String(e?.message ?? e); } }
    if (!why) { const l = old ??= oldNationChoices(dir), bad = l.find(o => s.leagues.includes(o.key) && o.state === "no"); if (bad) why = bad.why; }
    return { year: s.year, season: seasonName(s.year), nations: ["England", ...Object.keys(s.deal)], why };
  });
}

/** the plan for the real players: the clubs of the season with their names of that time, and with those of the original database */
function readPlayers(dir: string, s: Season, a: TimeMachineArgs): RealPlan {
  const db = new Database(dir), row = findClubs(db, s).row, added = new Map(s.add.map((x, i) => [String(x[0]), db.nDom + i])), also = new Map(Object.entries(s.names).map(([k, l]) => [row.get(Number(k))!, l]));
  const league = [["England", s.england.clubs] as [string, Ref[][]], ...Object.entries(s.deal)].flatMap(([nation, l]) => l.flat().map((r): LeagueClub => (typeof r === "number" ? { id: row.get(r)!, names: [...(s.aka?.[r] ? [s.aka[r]] : []), ...(s.names[r] ?? []).slice(0, 1), s.was[r]], nation, ...(s.pool?.[r] ? { pool: s.pool[r] } : {}) } : { id: added.get(r.slice(1))!, names: [...(s.aka?.[r] ? [s.aka[r]] : []), r.slice(1)], nation })));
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
  const all = new Set(db.comps.map(norm)), cupName = (n: string): [string, string] | null => { const t = cupNameOf(n, s.year); return t && !all.has(norm(t[0])) ? t : null; };
  if (change("comp", cc, COMP, n => comps.get(norm(n)) ?? cupName(n), 93)) db.extra.set("club_comp.dat", cc);
  const nc = file(dir, "nation_comp.dat"); if (change("comp", nc, COMP, cupName, 93)) db.extra.set("nation_comp.dat", nc);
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

/** Clubs that are gone, last in a final between countries. The game counts the clubs of both finalists by their nation: without one a new game with an Asian cup stops at "comp_stats..cpp 1664" (Al Rasheed, 1989) */
const HOME: Record<string, string> = { "Al Rasheed": "Iraq", Nissan: "Japan", Yangzee: "South Korea", Furukawa: "Japan", Yomiuri: "Japan", "Mount Wellington": "New Zealand", "West Riffa": "Bahrain" };
function wakeHolders(dir: string): string[] {
  const db = new Database(dir), h = file(dir, "club_comp_history.dat"), cc = file(dir, "club_comp.dat"), ROW = 26, COMP = 107, last = new Map<number, number>(), out: string[] = [];
  for (let i = 0; i + ROW <= h.length; i += ROW) { const c = h.readInt32LE(i + 4), p = last.get(c); if (c >= 0 && (c + 1) * COMP <= cc.length && cc.readInt32LE(c * COMP + 93) < 0 && (p === undefined || h.readUInt16LE(p + 8) <= h.readUInt16LE(i + 8))) last.set(c, i); }
  for (const i of last.values()) for (const k of [10, 14]) {
    const w = h.readInt32LE(i + k); if (w < 0 || w >= db.nDom || db.cbuf.readInt32LE(w * CLUB + S.C_NATION) >= 0) continue; const n = db.nationId.get(norm(HOME[db.clubNames[w]] ?? "")); if (n === undefined) continue;
    wakeClub(db, w, n); out.push(`${db.clubNames[w]} (${db.nations[n]})`);
  }
  if (out.length) db.save(); return out;
}
/** The World Club Championship takes two clubs of CONCACAF, both from its last Champions Cup. A cup without a final (Transvaal, 1973) gives one, and a new game can stop at "comp_stats..cpp 1664": the last other club that lost a final stands in it, as adaptApply does */
function secondOfConcacaf(dir: string): string | null {
  const db = new Database(dir), h = file(dir, "club_comp_history.dat"), c = db.comps.findIndex(n => norm(n) === "concacaf champions cup"), l: number[] = []; if (c < 0) return null;
  for (let i = 0; i + 26 <= h.length; i += 26) if (h.readInt32LE(i + 4) === c) l.push(i); l.sort((x, y) => h.readUInt16LE(y + 8) - h.readUInt16LE(x + 8));
  const win = l.length ? h.readInt32LE(l[0] + 10) : -1; if (win < 0 || h.readInt32LE(l[0] + 14) >= 0) return null;
  for (const k of [14, 10]) for (const i of l.slice(1)) {
    const w = h.readInt32LE(i + k); if (w < 0 || w >= db.nDom || w === win || db.cbuf.readInt32LE(w * CLUB + S.C_NATION) < 0) continue;
    h.writeInt32LE(w, l[0] + 14); const p = path.join(dir, "club_comp_history.dat"); try { fs.chmodSync(p, 0o666); } catch { /* the write says it */ } fs.writeFileSync(p, h);
    return `CONCACAF Champions Cup ${h.readUInt16LE(l[0] + 8)}: it had no final and the game needs a second club, so ${db.clubNames[w]} stands there.`;
  }
  return null;
}
/** Played for the first time after the start of 1991. With its row of 1992 the history counts it as known, takes that row out as too late and leaves nobody, and the game stops at "fifa_confed..cpp 881" */
const FIRST = ["Confederations Cup"];
/** The Merconorte Cup invites the holder of the US Open Cup. The winners before 1996 were amateur clubs that the database does not have, and without one the game stops in July at "fix_man..cpp 3272" (a match without a club): the cup keeps the holders of the database, like the other cups without a known winner */
function openCup(dir: string, year: number, was: number[] | null): string | null {
  const db = new Database(dir), h = file(dir, "club_comp_history.dat"), c = db.comps.findIndex(n => norm(n) === "us open cup"); if (c < 0 || !was) return null; let empty = -1;
  for (let i = 0; i + 26 <= h.length; i += 26) { if (h.readInt32LE(i + 4) !== c) continue; if (h.readUInt16LE(i + 8) > 0 && h.readInt32LE(i + 10) >= 0) return null; empty = i; }
  if (empty < 0) return null; h.writeInt16LE(year - 1, empty + 8); h.writeInt32LE(was[0], empty + 10); h.writeInt32LE(was[1], empty + 14);
  const p = path.join(dir, "club_comp_history.dat"); try { fs.chmodSync(p, 0o666); } catch { /* the write says it */ } fs.writeFileSync(p, h); return db.clubNames[was[0]];
}
/** A last season without a winner (France 1993: the title was taken from Marseille and given to nobody) leaves the super cup of the next one without a club, "fra_super..cpp 205". The empty row goes, so the game takes the champion before it; years with a champion after it keep the row */
function dropEmptyLast(dir: string, year: number): void {
  const FILE = "club_comp_history.dat", TID = 19, SIZE = 26, db = new Database(dir), b = fs.readFileSync(path.join(dir, FILE)), rows = Array.from({ length: Math.floor(b.length / SIZE) }, (_, i) => b.subarray(i * SIZE, (i + 1) * SIZE)), last = new Map<number, number>(), won = new Set<number>();
  for (const r of rows) { const c = r.readInt32LE(4), y = r.readUInt16LE(8); if (y > (last.get(c) ?? 0)) last.set(c, y); if (r.readInt32LE(10) >= 0) won.add(c); }
  const keep = rows.filter(r => { const c = r.readInt32LE(4), y = r.readUInt16LE(8); return !(y >= year - 1 && r.readInt32LE(10) < 0 && last.get(c) === y && won.has(c)); }); if (keep.length === rows.length) return;
  keep.forEach((r, i) => r.writeInt32LE(i, 0)); db.extra.set(FILE, Buffer.concat(keep)); if (db.byTid.has(TID)) db.setIndex(TID, keep.length); db.save();
}
/** The Welsh Premier Cup takes the holder of the Welsh Cup and four fixed clubs of the English leagues (Cardiff, Swansea, Wrexham, Merthyr). Before 1996 the holder was mostly one of them: the club comes in twice, and some games stop in the spring at "Cup..cpp 1187". Without a holder the game takes one more club of the Welsh league, so the last row is left empty when its winner is not of a Welsh league */
function welshCup(dir: string): string | null {
  const db = new Database(dir), h = file(dir, "club_comp_history.dat"), c = db.comps.findIndex(n => norm(n) === "welsh cup"); let last = -1; if (c < 0) return null;
  for (let i = 0; i + 26 <= h.length; i += 26) if (h.readInt32LE(i + 4) === c && (last < 0 || h.readUInt16LE(i + 8) >= h.readUInt16LE(last + 8))) last = i;
  const w = last < 0 ? -1 : h.readInt32LE(last + 10); if (w < 0 || w >= db.nDom || /^welsh/i.test(db.comps[u32(db.cbuf, w * CLUB + S.C_DIV)] ?? "")) return null;
  for (const k of [10, 14]) h.writeInt32LE(-1, last + k); const p = path.join(dir, "club_comp_history.dat"); try { fs.chmodSync(p, 0o666); } catch { /* the write says it */ } fs.writeFileSync(p, h); return `Welsh Cup ${h.readUInt16LE(last + 8)}: the winner, ${db.clubNames[w]}, is left out, or the Welsh Premier Cup would have the club twice.`;
}
/** the clubs of its last final in the database, before the history of the season comes in */
function openCupWas(dir: string): number[] | null {
  const db = new Database(dir), h = file(dir, "club_comp_history.dat"), c = db.comps.findIndex(n => norm(n) === "us open cup"); let best = 0, r: number[] | null = null;
  for (let i = 0; i + 26 <= h.length; i += 26) if (h.readInt32LE(i + 4) === c && h.readUInt16LE(i + 8) > best && h.readInt32LE(i + 10) >= 0) { best = h.readUInt16LE(i + 8); r = [h.readInt32LE(i + 10), h.readInt32LE(i + 14)]; }
  return r;
}
/** The two Asian cups take a club each from every one of these nations. While the Soviet Union has all their clubs, a new game stops at "comp_stats..cpp 1664": the three smallest clubs of each stay where they were */
const ASIAN = ["Kazakhstan", "Kyrgyzstan", "Tajikistan", "Turkmenistan", "Uzbekistan"];
function asianHomes(db: Database): Map<string, number[]> {
  const rep = (c: number) => db.cbuf.readInt16LE(c * CLUB + S.C_REP);
  return new Map(ASIAN.map(n => { const id = db.nationId.get(norm(n)); return [n, Array.from({ length: db.nDom }, (_, c) => c).filter(c => id !== undefined && u32(db.cbuf, c * CLUB + S.C_NATION) === id && rep(c) > 0).sort((x, y) => rep(x) - rep(y))]; }));
}
function asianClubs(dir: string, homes: Map<string, number[]>, taken: Set<number>): void {
  if (!homes.size) return; const db = new Database(dir), nat = (c: number) => u32(db.cbuf, c * CLUB + S.C_NATION), count = (n: number, by: number) => { const p = n * NATION + S.N_CLUBS; db.nbuf.writeInt16LE(db.nbuf.readInt16LE(p) + by, p); };
  for (const [n, l] of homes) {
    const id = db.nationId.get(norm(n)); if (id === undefined || l.some(x => nat(x) === id)) continue;
    for (const c of l.filter(x => !taken.has(x)).slice(0, 3)) { count(nat(c), -1); count(id, 1); db.cbuf.writeInt32LE(id, c * CLUB + S.C_NATION); for (const k of [S.C_DIV, S.C_LASTDIV, S.C_RESDIV]) db.cbuf.writeInt32LE(-2, c * CLUB + k); }
  }
  db.dirty.add("club.dat"); db.dirty.add("nation.dat"); db.save();
}
/** England had no clubs in Europe from 1985-86 to 1989-90; the game sends some, so it gets the best of the season before in their order */
const BANNED: Record<number, string[]> = { 1985: ["Everton", "Liverpool", "Tottenham Hotspur", "Manchester United"], 1986: ["Liverpool", "Everton", "West Ham United", "Manchester United"], 1987: ["Everton", "Liverpool", "Tottenham Hotspur", "Arsenal"], 1988: ["Liverpool", "Manchester United", "Nottingham Forest", "Everton"], 1989: ["Arsenal", "Liverpool", "Nottingham Forest", "Norwich City"] };
/** euro.cfg: first the clubs that played in the European cups that season, then the best of the league, then those that were there */
function europe(dir: string, db: Database, s: Season, row: Map<number, number>, cfg: Map<string, string>, out: TimeMachineReport): string | null {
  const p = path.join(dir, "euro.cfg"); if (!fs.existsSync(p)) return null;
  const raw = fs.readFileSync(p, "latin1"), nl = raw.includes("\r\n") ? "\r\n" : "\n", blocks: { head: string; lines: string[] }[] = [];
  for (const l of raw.split(/\r?\n/)) { if (l.startsWith("*")) blocks.push({ head: l.slice(1).trim(), lines: [] }); else if (blocks.length && l.trim()) blocks[blocks.length - 1].lines.push(cfg.get(norm(l)) ?? l.trim()); }
  for (const b of blocks) {
    const e = Object.entries(s.euro).find(([n]) => norm(n) === norm(b.head));
    if (!e) { const l = norm(b.head) === "england" ? (BANNED[s.year] ?? []).filter(n => db.clubNames.some(c => norm(c) === norm(n))) : []; if (l.length) b.lines = [...new Set([...l, ...b.lines])].slice(0, Math.max(b.lines.length, l.length)); continue; } const nat = db.nationId.get(norm(b.head));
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
  // with the small database size a new game drops English clubs of 500 reputation or less, and their division ends short (eng_prm..cpp 84): 1000 is what Adapt gives such clubs
  for (const r of e.clubs.flat()) { const o = at(r) * CLUB + S.C_REP; if (b.readInt16LE(o) <= 500) b.writeInt16LE(1000, o); }
  // a club of a lower division that came down from here in the summer of the database is no club of last season any more: the FA Cup counts them (a club too many = one drawn twice)
  for (let c = 0; c < db.nDom; c++) if (!playing.has(c) && !was.has(c) && div.includes(u32(b, c * CLUB + S.C_LASTDIV))) b.writeInt32LE(u32(b, c * CLUB + S.C_DIV), c * CLUB + S.C_LASTDIV);
  let k = 0; for (const c of was) { const d = down.get(c) ?? lower.slice().sort((x, y) => size(x) - size(y))[0]; put(c, d, d, 21 + (k++ % 20)); }
  e.clubs.forEach((l, t) => { if (size(div[t]) !== l.length) throw new CMError(`${e.divisions[t]} would have ${size(div[t])} clubs instead of ${l.length}`); });
  db.dirty.add("club.dat"); db.save();
}

const EXE_POINTS = "points";
const EXE: [string, string, string[]][] = [["start-year", "The game starts in {year}", []], ["points", "Two points for a win in England, Italy, Greece, West Germany, the Soviet Union and Yugoslavia", ["England", "Italy", "Greece", "Germany", "Russia", "Croatia", EXE_POINTS]],
  ["places", "England without play-offs (3 up and 3 down, 4 from the Fourth Division, nobody leaves the League), Italy with 3 down from Serie A and 4 from Serie B", ["England:places", "Italy:places"]],
  ["world", "{world}{qualifiers}", ["world"]]];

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
  step(1); addOwnWinners(dir);   // winners and top scorers that the original database lacks, while everything still has its original name
  const old = oldNationChoices(dir).filter(o => s.old.includes(o.key) && (o.state === "ready" || o.state === "named"));
  const homes = ![1970, 1977, 1980, 1984].includes(s.year) && s.leagues.includes("soviet") ? asianHomes(new Database(dir)) : new Map<string, number[]>();
  if (old.length) for (const r of oldNationsApply(dir, old.map(o => ({ key: o.key, merge: true, rename: true, league: s.leagues.includes(o.key) }))).reports) { for (const p of r.parts) parts.set(norm(p), r.nation); out.nations.push(...r.renames.filter(x => x.kind === "nation" && norm(x.to) === norm(r.nation)).map(({ from, to }) => ({ from, to }))); if (!out.nations.some(n => n.to === r.nation)) out.nations.push({ from: r.parts.join(", "), to: r.nation }); }
  for (const p of s.places ?? []) if (placeOfNation(dir, p.nation) !== p.slot) { swapApply(dir, { slot: p.slot, nation: p.nation, names: p.names }); useNames(dir); }
  const free = dropFreeSizes(dir); if (free.length) out.notes.push(`${free.join(", ")}: the numbers of clubs of League Sizes were taken back, because the season brings its own.`);
  const sizes = sizeChoices(dir), no = sizes.find(c => s.sizes.includes(c.place) && c.why); if (no) throw new CMError(`${no.place}: ${no.why}`);
  const todo = sizes.filter(c => s.sizes.includes(c.place) && !c.on).map(c => ({ place: c.place, on: true })); if (todo.length) sizesApply(dir, todo);
  if (s.extraSizes?.length) { setExePatch(dir, `${ID}:sizes`, { id: `${ID}:sizes`, note: s.sizesNote!, sizes: Object.fromEntries(s.extraSizes.map(x => [x.division, x.clubs])), bytes: s.extraSizes.flatMap(x => x.bytes) }); useNames(dir); out.exe.push(s.sizesNote!); }
  out.notes.push(...(s.open ?? []));
  if (s.era) { setExePatch(dir, `${ID}:leagues`, { id: `${ID}:leagues`, note: s.era.note, sizes: s.era.sizes, bytes: s.era.bytes }); useNames(dir); out.exe.push(s.era.note); }
  for (const n of Object.keys(s.deal)) if (!placeOfNation(dir, n)) throw new CMError(`${n} has no league in this database`);
  // ---- clubs
  step(2);
  const added = addMissing(dir, s, out), row = findClubs(new Database(dir), s).row, at = (r: Ref): number => { const c = typeof r === "number" ? row.get(r) : added.get(r.slice(1)); if (c === undefined) throw new CMError(`the club ${typeof r === "number" ? s.was[r] ?? r : r.slice(1)} is not in the database`); return c; };
  asianClubs(dir, homes, new Set(Object.values(s.deal).flat(2).map(at)));
  settle(dir, s, at, out); england(dir, s, at);
  for (const [n, tiers] of Object.entries(s.deal)) { if (CHANGE_PLACES.includes(n)) { changePlaces(dir, n, tiers.map(l => l.map(at))); continue; } const l = tiers.flat().map(at), mine = new Set(l); redealLeague(dir, n, [...l, ...orderWith(dir, n, []).filter(c => !mine.has(c))]); }
  // ---- winners up to the start, then the names
  step(3); if (added.has("Rodos")) fixRodos(dir);
  const alias = (r: (string | number)[]) => [s.alias?.[String(r[0])] ?? r[0], ...r.slice(1)], upTo = (last: number, cup: number) => ({ comps: history90.comps.filter(r => Number(r[1]) <= (FIRST.includes(String(r[0])) ? cup : last)).map(alias), awards: history90.awards.filter(r => Number(r[1]) <= last).map(alias) });
  const asData = (rows: { comps: (string | number)[][]; awards: (string | number)[][] }): FileData => ({ comps: rows.comps.map(r => ({ name: String(r[0]), year: Number(r[1]), season: !!r[2], who: [r[3], r[4], r[5]].map(String), points: [0, 0, 0], host: String(r[6] ?? ""), check: 0 })), awards: rows.awards.map(r => ({ name: String(r[0]), year: Number(r[1]), season: false, who: [r[2], r[3], r[4]].map(String), points: [r[5], r[6], r[7]].map(Number), host: "", check: 0 })), marked: false, faults: null, bad: [] });
  // first all winners up to 2001: many years are in both then, so the counting of the years is sure (the FA Trophy has two years in common in 1992, one of them wrong in the game: it came in two years late or not at all). Then up to the start
  const cup = openCupWas(dir), first = s.history ? [] : importHistoryData(dir, asData(upTo(STARTS, STARTS)), { start: STARTS }).plan.woken;
  const plan = importHistoryData(dir, asData(s.history ?? upTo(s.year + 1, s.year)), { start: s.year }).plan; const kept = openCup(dir, s.year, cup); if (kept) out.notes.push(`US Open Cup: its winners before ${s.year} are not in the database, so ${kept} keeps it.`);
  out.woken.push(...wakeHolders(dir)); const second = secondOfConcacaf(dir); if (second) out.notes.push(second);
  dropOpenCup(dir, s.year, a.southam !== false); dropLaterCups(dir, s.year); dropEmptyLast(dir, s.year); const wales = welshCup(dir); if (wales) out.notes.push(wales);
  out.woken.push(...[...first, ...plan.woken].map(w => `${w.club} (${w.nation})`)); if (plan.removed) out.notes.push(`${plan.removed} winners after the start of ${s.year} are taken out of the history, ${plan.added} earlier ones come in.`);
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
  for (const [id, note, parts] of EXE) { const n = id === "points" && s.points ? s.points : id === "places" && s.rules ? s.rules : note.replace("{year}", String(s.year)).replace("{world}", s.world).replace("{qualifiers}", s.qualifiers === 3 ? "" : ", two points in the qualifiers"), bytes = parts.length ? parts.flatMap(p => s.patches[p] ?? []) : s.startYear; if (!bytes.length) continue; setExePatch(dir, `${ID}:${id}`, { id: `${ID}:${id}`, note: n, ...(id === "start-year" ? { year: s.year } : {}), bytes }); out.exe.push(n); }
  for (const n of dropTaken(dir)) out.notes.push(`Taken out of the changes for the exe, because the season has its own rules there: ${n}.`);
  for (const n of refitPoints(dir, true)) out.notes.push(`Taken out of the changes for the exe, because the season has its own rules there: ${n}.`);
  useNames(dir);
  if (a.cwc !== false && s.year <= CWC_LAST) { cwcApply(dir, true); const p = readPatches(dir).find(x => x.id === "cup-winners-cup")!; out.exe.push(p.note); out.notes.unshift(`The European Cup Winners' Cup is played until 1998-99. ${(p.data as any).clubs} clubs that really played in it this season are in it.` + (s.year <= 1996 ? " The Champions Cup has only the champions and the holder until 1996-97." + (s.year >= 1991 ? " It is knockout from start to end; in reality it had groups from 1991-92." : "") : "")); } else setExePatch(dir, "cup-winners-cup", null);
  if (a.southam !== false && s.year <= SOUTHAM_LAST) out.exe.push(...southamApply(dir, true).notes); else setExePatch(dir, "south-american-cups", null);
  const later = cupNamesPatch(dir); setExePatch(dir, CUPNAMES, later); if (later) out.exe.push(later.note);
  // ---- what came out
  step(7);
  const c = new Database(dir), wantNations = ["England", ...Object.keys(s.deal)];
  for (const n of wantNations) { const nat = c.nationId.get(norm(n))!; for (const d of divs.filter(x => c.cbuf && clubsIn(c, x).some(k => u32(c.cbuf, k * CLUB + S.C_NATION) === nat)).sort((x, y) => tierOf(s, at, c, x) - tierOf(s, at, c, y) || x - y)) out.divisions.push({ nation: n, name: c.comps[d], clubs: clubsIn(c, d).map(k => c.clubNames[k]).sort((x, y) => x.localeCompare(y)) }); }
  for (const l of plan.lines) if (l.kind === "club" && l.after) { const i = out.competitions.find(x => norm(x.from) === norm(l.name)); out.holders.push({ name: i?.to ?? l.name, text: l.after }); }
  return { report: out, notes: [`The database starts in ${s.year} now.`, ...out.notes] };
}
/** Norway has reserve sides in the groups of its second division, which belong to no nation, so the league cannot be dealt again. Clubs change places instead: one that was in
 *  the division then takes the place (division, last division, last place) of one that was not, and every division keeps its size. */
const CHANGE_PLACES = ["Norway"];
function changePlaces(dir: string, nation: string, tiers: number[][]): void {
  const db = new Database(dir), nat = db.nationId.get(norm(nation))!, div = (c: number) => u32(db.cbuf, c * CLUB + S.C_DIV), mine = (d: number) => clubsIn(db, d).filter(c => u32(db.cbuf, c * CLUB + S.C_NATION) === nat);
  for (const [i, l] of tiers.entries()) {
    // the division of a tier is the one where most of its clubs are, or were before the tiers above took theirs
    const done = new Set(tiers.slice(0, i).map(t => div(t[0]))), n = new Map<number, number>(); for (const c of l) if (!done.has(div(c))) n.set(div(c), (n.get(div(c)) ?? 0) + 1);
    const d = [...n].sort((a, b) => b[1] - a[1])[0]?.[0], want = new Set(l); if (d === undefined || mine(d).length < l.length) throw new CMError(`${nation}: a division of ${l.length} clubs is not there`);
    const out = mine(d).filter(c => !want.has(c)); for (const c of l) if (div(c) !== d) { const o = out.pop()!, a = db.cbuf.subarray(c * CLUB + S.C_DIV, c * CLUB + S.C_DIV + 9), b = db.cbuf.subarray(o * CLUB + S.C_DIV, o * CLUB + S.C_DIV + 9), x = Buffer.from(a); b.copy(a); x.copy(b); }
  }
  db.dirty.add("club.dat"); db.save();
}
/** Tournaments of nations that were decided after the start in July of the same year. The game plays them itself: with the real winner in the history the year would be there twice. */
const LATER = ["olympic games", "asian cup"];
/** in these years the game plays the Copa America and the Confederations Cup after the start too */
const LATER_AMERICA = ["copa america", "confederations cup"], AMERICA_YEARS = [1997, 1999];
/* the Copa CONMEBOL of the start year is played from August on: its winner is not known yet. The Copa Mercosur and the Copa Merconorte began in 1998: nobody won them before, and the
 *  holders that the database has for the year before the start are not real */
const FROM_1998 = ["south american copa mercosur", "merconorte cup"];
function dropOpenCup(dir: string, year: number, young: boolean): void {
  const FILE = "club_comp_history.dat", TID = 19, SIZE = 26, db = new Database(dir), b = fs.readFileSync(path.join(dir, FILE)), cup = db.comps.findIndex(n => norm(n) === "south american conmebol cup"), late = new Set(young ? FROM_1998.map(k => db.comps.findIndex(n => norm(n) === k)).filter(i => i >= 0) : []), rows = Array.from({ length: Math.floor(b.length / SIZE) }, (_, i) => b.subarray(i * SIZE, (i + 1) * SIZE));
  const keep = rows.filter(r => (cup < 0 || r.readInt32LE(4) !== cup || r.readUInt16LE(8) !== year) && !(late.has(r.readInt32LE(4)) && r.readUInt16LE(8) < 1998)); if (keep.length === rows.length) return;
  db.extra.set(FILE, Buffer.concat(keep)); if (db.byTid.has(TID)) db.setIndex(TID, keep.length); db.save();
}
function dropLaterCups(dir: string, year: number): void {
  const FILE = "nation_comp_history.dat", TID = 20, SIZE = 26, db = new Database(dir), b = fs.readFileSync(path.join(dir, FILE)), rows = Array.from({ length: Math.floor(b.length / SIZE) }, (_, i) => b.subarray(i * SIZE, (i + 1) * SIZE));
  const nc = fs.readFileSync(path.join(dir, "nation_comp.dat")), later = new Set<number>(); for (let o = 0; o + S.COMP_SIZE <= nc.length; o += S.COMP_SIZE) if ([...LATER, ...(AMERICA_YEARS.includes(year) ? LATER_AMERICA : [])].includes(norm(decodeText(nc, o + 4, 51)))) later.add(nc.readInt32LE(o));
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
