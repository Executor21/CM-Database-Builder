// Swap League / Nation: a nation takes the place of another one that the game can play, or two divisions of a nation change their clubs.
//
// How it works (one database write, no exe is written here):
//  - the clubs of the new nation are dealt into divisions of exactly the sizes that the league code of the old one needs;
//  - the competitions and awards the league code looks for by name get rows of the new nation (its own row where there is one, a new row otherwise):
//    they come back as `renames` (from = the name the original exe looks for, to = the name in the database);
//  - the league code asks "is this club of nation X?" at a few fixed places: they come back as `exePatch` (file offsets, old and new bytes).
//    Only the places of the league itself, its awards, its discipline and transfer rules and the list of playable nations change. National teams,
//    qualifiers, foreigners, new players and money stay with the real nation.
//
// Credits: the idea of changing only these places is Saturn's (champman0102 forum, "Offsets" topic; his 11 places for Northern Ireland are the same as ours),
// hodgy and Alan_v2 ("Other League Patches" topic: Northern Ireland to Switzerland / Austria and Poland to Czech Republic use the same places),
// Footballer's offset lists, John Locke's JL Collection and Flex 2 (idea of the nation and competition swappers, no code used), Lucas Pacheco and
// contributors' CM0102 Rust (MIT) and maxevans60's function map (CC BY 4.0) for what the league code reads.
import * as fs from "fs";
import * as path from "path";
import { CMError, norm } from "../cm0102-core/db/binary";
import { Database, readJournal } from "../cm0102-core/db/database";
import { decodeText, encodeText } from "../cm0102-core/db/text";
import * as S from "../cm0102-core/db/schema";
import { HIST_FILE, HIST_SIZE } from "../cm0102-core/db/editor";
import * as DATA from "./swapdata.json";

// ---------------------------------------------------------------- types
export interface SwapRename { kind: "comp" | "award"; from: string; to: string }
export interface SwapPatch { id: string; note: string; bytes: { at: number; old: string; new: string }[] }
export interface NationSwapArgs {
  /** the playable nation that gives its place (name in the database) */ slot: string;
  /** the nation that takes it (name in the database) */ nation: string;
  /** both nations are playable and change places */ twoWay?: boolean;
  /** other names for the competitions and awards: name the original exe looks for -> name in the database */ names?: Record<string, string>;
}
export interface SwapCompetition { from: string; to: string; isNew: boolean }
export interface SwapSide {
  slot: string; nation: string; competitions: SwapCompetition[]; awards: SwapCompetition[];
  /** the divisions with the clubs they get, best first */ divisions: { name: string; clubs: string[] }[];
  /** clubs that are made because the nation has too few */ newClubs: string[];
  /** clubs of the nation left without a division */ without: number;
}
export interface NationSwapPreview { sides: SwapSide[]; renames: SwapRename[]; exePatch: SwapPatch; warnings: string[] }
export interface NationSwapResult { notes: string[]; backup: string; renames: SwapRename[]; exePatch: SwapPatch }
export interface LeagueSwapPreview { a: string; b: string; toB: string[]; toA: string[]; warnings: string[] }

interface Slot {
  adj: string[]; sites: number[]; /** name, other spellings, has history */ comps: [string, string[], number][]; awards: string[];
  /** division, reserve division, clubs, tier */ shape: [string, string | null, number, number][]; lower: string; lowerMin: number; lowerMax: number;
}
const RAW: any = (DATA as any).default ?? DATA;
const SLOTS: Record<string, Slot> = RAW.slots, NATION_KEYS: Record<string, number> = RAW.nationKeys;

const UNCHECKED = "its lower divisions and cups have rules of their own that are not checked well enough to be sure";
/** playable nations whose league code needs things that another nation cannot have */
const NOT_SAFE: Record<string, string> = {
  Argentina: "its relegation counts the points of three seasons of its own clubs",
  Brazil: "its state leagues need clubs of 13 Brazilian regions",
  England: "its cups and the FA Trophy choose their clubs with rules made for English clubs",
  France: UNCHECKED,
  Germany: UNCHECKED,
  "Republic of Ireland": "its Leinster Senior Cup needs an exact number of clubs from fixed cities",
  Italy: UNCHECKED,
  Japan: UNCHECKED,
  Portugal: UNCHECKED,
  Scotland: UNCHECKED,
  Spain: UNCHECKED,
  "United States": "the clubs of its league are fixed by name in the exe",
  Wales: "its Premier Cup always takes Cardiff, Swansea, Wrexham and Merthyr",
};

// ---------------------------------------------------------------- small helpers
const CLUB = S.CLUB_SIZE, NATION = S.NATION_SIZE, CO = 107, SC = 101, CH = 26, CITY = 56;
const T_CLUB = 0, T_STAFFCOMP = 11, T_CLUBCOMP = 12, NONE = -2, SHARED_LOWER = "A Lower Division";
/** places of the club record for people and other lists, empty in a new club (same as build.ts) */
const CLUB_EMPTY: [number, number][] = [[155, 6], [191, 1], [195, 3], [207, 1], [211, 1], [215, 50], [415, 5], [435, 7], [463, 3], [480, 20]];
const low = (s: string) => String(s ?? "").trim().toLowerCase();
const hex4 = (v: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(v, 0); return b.toString("hex"); };
const has2 = (s: string) => s.includes("2");
/** reserve sides ("Ajax B", "Club II", "Club 2", "Club Reserves", "Club U21") */
const isReserveSide = (s: string) => /(\s(b|ii|iii|2|3|c)|reserves?|\su-?\d\d|amateure?)$/i.test(s.trim());
const readFile = (dir: string, f: string): Buffer => { const p = path.join(dir, f); if (!fs.existsSync(p)) throw new CMError(`${f} is not in the database folder`); return Buffer.from(fs.readFileSync(p)); };

/** names already changed by the Builder (Data/builder_names.json): the exe's own name <-> the name in the database */
interface LogView { current(kind: string, original: string): string; original(kind: string, name: string): string; swaps: { id: string; a: string; b: string }[] }
function readLog(dir: string): LogView {
  let raw = ""; let j: any = {};
  try { raw = fs.readFileSync(path.join(dir, "builder_names.json"), "utf8"); j = JSON.parse(raw); } catch { /* no name was changed yet */ }
  const ren: { kind: string; from: string; to: string }[] = Array.isArray(j.renames) ? j.renames : [];
  const swaps = [...new Set([...raw.matchAll(/swap-nation:([^">]+)>([^">]+)/g)].map(m => m[0]))].map(id => { const [a, b] = id.slice(12).split(">"); return { id, a, b }; });
  return {
    current: (k, o) => ren.find(r => r.kind === k && low(r.from) === low(o))?.to ?? o,
    original: (k, n) => ren.find(r => r.kind === k && low(r.to) === low(n))?.from ?? n,
    swaps,
  };
}

/** the files of a swap, read once; nothing is written before Database.save() */
class Work {
  db: Database; cc: Buffer; nc: Buffer; sc: Buffer; ch: Buffer; city: Buffer; log: LogView;
  newComps: Buffer[] = []; newAwards: Buffer[] = []; newClubs: Buffer[] = []; newHistory: Buffer[] = [];
  compNames = new Set<string>(); awardNames = new Set<string>(); clubNames = new Set<string>();
  warnings: string[] = [];
  constructor(readonly dir: string) {
    const j = readJournal(dir); if (j) throw new CMError(`an earlier write to this database was interrupted - restore the backup ${j.backup} first`);
    this.db = new Database(dir);
    if (this.db.problems.length) throw new CMError("the database is damaged: " + this.db.problems.join("; "));
    this.cc = readFile(dir, "club_comp.dat"); this.nc = readFile(dir, "nation_comp.dat"); this.sc = readFile(dir, "staff_comp.dat");
    this.ch = readFile(dir, "club_comp_history.dat"); this.city = readFile(dir, "city.dat"); this.log = readLog(dir);
    for (const b of [this.cc, this.nc]) for (let o = 0; o + CO <= b.length; o += CO) this.compNames.add(norm(decodeText(b, o + 4, 51)));
    for (let o = 0; o + SC <= this.sc.length; o += SC) this.awardNames.add(norm(decodeText(this.sc, o + 4, 51)));
    for (let i = 0; i < this.db.nDom; i++) { this.clubNames.add(norm(this.db.clubNames[i])); this.clubNames.add(norm(this.db.clubShort[i])); }
  }
  get nComp() { return this.cc.length / CO; }
  comp(id: number): Buffer { return id < this.nComp ? this.cc.subarray(id * CO, id * CO + CO) : this.newComps[id - this.nComp]; }
  compName(id: number): string { return decodeText(this.comp(id), 4, 51); }
  findComp(names: string[]): number {
    for (const n of names) for (let i = 0; i < this.nComp; i++) if (norm(this.compName(i)) === norm(n)) return i;
    return -1;
  }
  findAward(name: string): number { for (let i = 0; i * SC < this.sc.length; i++) if (norm(decodeText(this.sc, i * SC + 4, 51)) === norm(name)) return i; return -1; }
  clubsOf(nation: number): number[] { const r: number[] = []; for (let i = 0; i < this.db.nDom; i++) if (this.c32(i, S.C_NATION) === nation) r.push(i); return r; }
  c32(club: number, o: number): number { return this.db.cbuf.readInt32LE(club * CLUB + o); }
  rep(club: number): number { return this.db.cbuf.readInt16LE(club * CLUB + S.C_REP); }
  nationId(name: string): number { const n = this.db.nationId.get(norm(name)); if (n === undefined) throw new CMError(`nation "${name}" is not in the database`); return n; }
  n32(nation: number, o: number): number { return this.db.nbuf.readInt32LE(nation * NATION + o); }
}

// ---------------------------------------------------------------- what can be swapped
/** the nations the game can play: those whose place can be given to another nation, and why the others cannot */
export function swapSlots(dir: string): { nation: string; ok: boolean; why: string; clubs: number }[] {
  const log = readLog(dir), used = new Set(log.swaps.flatMap(s => [low(s.a), low(s.b)])), out: { nation: string; ok: boolean; why: string; clubs: number }[] = [];
  for (const [k, s] of Object.entries(SLOTS)) {
    const u = used.has(low(k));
    out.push({ nation: log.current("nation", k), ok: !u, why: u ? "it is part of a swap already: undo that one first" : "", clubs: s.shape.reduce((t, x) => t + x[2], 0) + s.lowerMin });
  }
  for (const [k, why] of Object.entries(NOT_SAFE)) out.push({ nation: log.current("nation", k), ok: false, why, clubs: 0 });
  return out.sort((a, b) => a.nation.localeCompare(b.nation));
}

interface Side { slotKey: string; slot: Slot; oldNation: number; newNation: number; newKey: string; twoWay: boolean }

function resolve(w: Work, a: NationSwapArgs): Side[] {
  const { log } = w, slotNat = w.nationId(a.slot), nat = w.nationId(a.nation);
  const keyOf = (name: string) => log.original("nation", name);
  const find = (name: string) => Object.keys(SLOTS).find(k => low(k) === low(keyOf(name)));
  const unsafe = (name: string) => Object.keys(NOT_SAFE).find(k => low(k) === low(keyOf(name)));
  const slotKey = find(a.slot), slotName = w.db.nations[slotNat], name = w.db.nations[nat];
  if (slotNat === nat) throw new CMError("choose two different nations");
  if (!slotKey) { const u = unsafe(a.slot); throw new CMError(u ? `${slotName} cannot give its place: ${NOT_SAFE[u]}` : `${slotName} has no league in the game, so it has no place to give`); }
  const natKey = NATION_KEYS[low(keyOf(a.nation))];
  if (natKey === undefined) throw new CMError(`the exe does not know the nation "${name}". Rename a nation of the game that you do not need to "${name}" instead, and swap that one`);
  const k0 = w.n32(slotNat, 113), k1 = w.n32(nat, 113);
  if (k0 !== k1 || k0 < 0) throw new CMError(`${name} and ${slotName} are not on the same continent: the European or Asian cups would get clubs they cannot take`);
  for (const s of log.swaps) for (const n of [keyOf(a.slot), keyOf(a.nation)]) if (low(s.a) === low(n) || low(s.b) === low(n)) throw new CMError(`${n} is part of the swap ${s.a} / ${s.b} already: undo that one first`);
  const other = find(a.nation), u = unsafe(a.nation);
  const newKey = Object.keys(NATION_KEYS).find(k => k === low(keyOf(a.nation)))!;
  const sides: Side[] = [{ slotKey, slot: SLOTS[slotKey], oldNation: slotNat, newNation: nat, newKey, twoWay: !!a.twoWay }];
  if (a.twoWay) {
    if (!other) throw new CMError(u ? `${name} cannot change places: ${NOT_SAFE[u]}` : `${name} has no league in the game: use a one way swap`);
    sides.push({ slotKey: other, slot: SLOTS[other], oldNation: nat, newNation: slotNat, newKey: low(slotKey), twoWay: true });
  } else if (other || u) throw new CMError(`${name} has its own league in the game already: ${other ? "use a two way swap" : "it does not need the place of another nation"}`);
  return sides;
}

// ---------------------------------------------------------------- competitions and awards
function fit(name: string, n: number): string {
  let t = name;
  for (const [a, b] of [["Division", "Div."], ["Player of the Year", "Player of Year"], ["Manager of the", "Manager of"], ["Goalscorer", "Scorer"], ["League", "Lge"]] as [string, string][]) if (t.length > n - 1) t = t.replace(a, b);
  return t.slice(0, n - 1).trim();
}
const adjective = (w: Work, nation: number) => decodeText(w.db.nbuf, nation * NATION + 87, 26).trim() || w.db.nations[nation];
/** names of regions of the old nation in the names of its groups */
const REGIONS: [string, string][] = [["Second Division South Gotaland", "Second Division Group 1"], ["Second Division North", "Second Division Group 2"], ["Second Division East Svealand", "Second Division Group 3"], ["Second Division East Gotaland", "Second Division Group 4"],
  ["Second Division West Svealand", "Second Division Group 5"], ["Second Division West Gotaland", "Second Division Group 6"], ["Second Division - Central", "Second Division Group 1"], ["Second Division - East", "Second Division Group 2"], ["Second Division - South", "Second Division Group 3"],
  ["Second Division - Ural", "Second Division Group 4"], ["Second Division - Volga", "Second Division Group 5"], ["Second Division - West", "Second Division Group 6"]];
function translate(name: string, from: string[], to: string): string {
  if (/^(Swedish|Russian) /.test(name)) for (const [a, b] of REGIONS) if (name.includes(a)) { name = name.replace(a, b); break; }
  for (const f of from) if (name.includes(f)) return name.replace(f, to);
  return `${to} ${name}`;
}
/** the competitions a nation has: its main divisions (best first), lower division and cup */
function ownCompetitions(w: Work, nation: number): { leagues: number[]; lower: number; cup: number } {
  const mine: number[] = []; for (let i = 0; i < w.nComp; i++) if (w.comp(i).readInt32LE(93) === nation) mine.push(i);
  const clubs = new Map<number, number[]>(); for (const c of w.clubsOf(nation)) { const d = w.c32(c, S.C_DIV); if (!clubs.has(d)) clubs.set(d, []); clubs.get(d)!.push(w.rep(c)); }
  const isCup = (n: string) => /\b(cup|shield|trophy|supercup|super|play-?offs?|qualif\w*|copa|coupe|pokal|taça)\b/i.test(n), isLower = (n: string) => /\blower\b/i.test(n);
  const avg = (c: number) => { const l = clubs.get(c) ?? []; return l.length ? l.reduce((a, b) => a + b, 0) / l.length : -1; };
  const leagues = mine.filter(i => !isCup(w.compName(i)) && !isLower(w.compName(i)) && (clubs.get(i)?.length ?? 0) >= 6).sort((a, b) => avg(b) - avg(a));
  return { leagues, lower: mine.find(i => isLower(w.compName(i))) ?? -1, cup: mine.find(i => /\bcup\b/i.test(w.compName(i)) && !/super|league|charity/i.test(w.compName(i))) ?? -1 };
}

/** gives every competition the league code looks for a row of the new nation; returns original exe name -> row id */
function planComps(w: Work, s: Side, names: Record<string, string>, out: SwapCompetition[], ren: SwapRename[]): Map<string, number> {
  const map = new Map<string, number>(), taken = new Set<number>(), own = ownCompetitions(w, s.newNation), adj = adjective(w, s.newNation), auto = new Map<string, number>();
  const tiers = new Map<number, string[]>(); for (const [d, , , t] of s.slot.shape) { if (!tiers.has(t)) tiers.set(t, []); if (!tiers.get(t)!.includes(d)) tiers.get(t)!.push(d); }
  // the nation's own first (second, ...) division takes the place of the first (second, ...) division, as long as both are one division
  for (let t = 0; t < own.leagues.length && tiers.get(t)?.length === 1; t++) auto.set(tiers.get(t)![0], own.leagues[t]);
  if (own.lower >= 0 && s.slot.lower !== SHARED_LOWER) auto.set(s.slot.lower, own.lower);
  const cup = s.slot.comps.map(c => c[0]).filter(n => /\bcup\b/i.test(n) && !/super|league|gold|charity/i.test(n))[0];
  if (own.cup >= 0 && cup) auto.set(cup, own.cup);
  const src: [string, number, string | undefined][] = [];
  for (const [n, alt] of s.slot.comps) {
    const row = w.findComp([w.log.current("comp", n), n, ...alt]);
    if (row < 0 || w.comp(row).readInt32LE(93) !== s.oldNation) throw new CMError(`the database does not have the competition "${n}" of ${w.db.nations[s.oldNation]}: make the database fit the game first (Adapt To CM0102 in CM Database Tool)`);
    src.push([n, row, Object.entries(names).find(([k]) => low(k) === low(n))?.[1]?.trim()]);
  }
  // names chosen by the person first, then the nation's own competitions, then new ones
  const use = (n: string, id: number, isNew: boolean) => { map.set(n, id); taken.add(id); out.push({ from: n, to: w.compName(id), isNew }); ren.push({ kind: "comp", from: n, to: w.compName(id) }); };
  for (const [n, , wish] of src) if (wish) {
    const id = w.findComp([wish]);
    if (id < 0) continue;
    if (w.comp(id).readInt32LE(93) !== s.newNation) throw new CMError(`"${wish}" is a competition of another nation: choose another name for "${n}"`);
    if (taken.has(id)) throw new CMError(`"${wish}" is chosen for two competitions`);
    use(n, id, false);
  }
  for (const [n, row, wish] of src) {
    if (map.has(n)) continue;
    if (!wish) {
      const same = w.findComp([translate(n, s.slot.adj, adj)]), id = auto.has(n) && !taken.has(auto.get(n)!) ? auto.get(n)! : same;
      const kept = [...auto.entries()].some(([k, v]) => v === id && k !== n && !map.has(k));   // this row waits for another competition
      if (id >= 0 && !taken.has(id) && !kept && w.comp(id).readInt32LE(93) === s.newNation) { use(n, id, false); continue; }
    }
    let to = wish || translate(n.replace(/Kvalifikationsr\S+/, "Qualifying Division"), s.slot.adj, adj);
    if (wish && wish.length > 50) throw new CMError(`"${wish}" is longer than 50 letters`);
    if (/[^\x20-\x7e\u00a0-\u00ff]/.test(to)) throw new CMError(`"${to}": only letters of the Western alphabet fit (the exe's text is 8-bit)`);
    to = fit(to, 51);
    if (w.compNames.has(norm(to))) { if (wish) throw new CMError(`a competition called "${to}" exists already`); to = fit(`${to} (${w.db.nations[s.newNation]})`, 51); if (w.compNames.has(norm(to))) throw new CMError(`give another name for "${n}": "${to}" exists already`); }
    w.compNames.add(norm(to));
    const r = Buffer.from(w.comp(row)), id = w.nComp + w.newComps.length, short = decodeText(r, 56, 26);
    r.writeInt32LE(id, 0); encodeText(to, 51).copy(r, 4);
    let sh = short; for (const f of [...s.slot.adj, w.db.nations[s.oldNation]]) sh = sh.replace(f, adj); encodeText(fit(sh.replace(/Kvalifikationsr\S+|Kval\S*/, "Qualifying Div."), 26), 26).copy(r, 56);
    r.writeInt32LE(s.newNation, 93); r.writeInt32LE(w.n32(s.newNation, 113), 89);
    w.newComps.push(r); use(n, id, true);
  }
  // a row the game did not play has reputation 0: it gets the one of the competition whose place it takes
  for (const [n, row] of src) { const t = w.comp(map.get(n)!); if (t.readInt16LE(105) <= 0) t.writeInt16LE(w.comp(row).readInt16LE(105), 105); }
  out.sort((a, b) => src.findIndex(x => x[0] === a.from) - src.findIndex(x => x[0] === b.from));
  return map;
}

function planAwards(w: Work, s: Side, names: Record<string, string>, out: SwapCompetition[], ren: SwapRename[]): void {
  const adj = adjective(w, s.newNation), taken = new Set<string>();
  for (const n of s.slot.awards) {
    const row = w.findAward(w.log.current("award", n));
    if (row < 0) throw new CMError(`the database does not have the award "${n}": make the database fit the game first (Adapt To CM0102 in CM Database Tool)`);
    const wish = Object.entries(names).find(([k]) => low(k) === low(n))?.[1]?.trim();
    if (wish && wish.length > 50) throw new CMError(`"${wish}" is longer than 50 letters`);
    let to = wish || fit(translate(n.replace(/Kvalifikationsr\S+/, "Qualifying Division"), s.slot.adj, adj), 51);
    if (/[^\x20-\x7e\u00a0-\u00ff]/.test(to)) throw new CMError(`"${to}": only letters of the Western alphabet fit (the exe's text is 8-bit)`);
    const same = w.findAward(to);
    if (same >= 0 && w.sc.readInt32LE(same * SC + 87) === s.newNation && !taken.has(norm(to))) to = decodeText(w.sc, same * SC + 4, 51);
    else {
      if (w.awardNames.has(norm(to))) throw new CMError(`give another name for the award "${n}": "${to}" exists already`);
      const r = Buffer.from(w.sc.subarray(row * SC, row * SC + SC));
      r.writeInt32LE(w.sc.length / SC + w.newAwards.length, 0); encodeText(to, 51).copy(r, 4);
      let sh = decodeText(r, 56, 26); for (const f of [...s.slot.adj, w.db.nations[s.oldNation]]) sh = sh.replace(f, adj); encodeText(fit(sh, 26), 26).copy(r, 56);
      r.writeInt32LE(w.n32(s.newNation, 113), 83); r.writeInt32LE(s.newNation, 87); w.newAwards.push(r);
    }
    taken.add(norm(to)); w.awardNames.add(norm(to));
    out.push({ from: n, to, isNew: same < 0 }); ren.push({ kind: "award", from: n, to });
  }
}

// ---------------------------------------------------------------- clubs
/** names for new clubs: the biggest cities of the nation without a club of that name first */
function* clubNameSource(w: Work, nation: number): Generator<string> {
  const cities: string[] = [];
  for (let o = 0; o + CITY <= w.city.length; o += CITY) if (w.city.readInt32LE(o + 31) === nation) { const t = decodeText(w.city, o + 4, 26).trim(); if (t && t.length <= 18 && !has2(t)) cities.push(t); }
  if (!cities.length) cities.push(w.db.nations[nation].slice(0, 14));
  for (const f of ["", " FC", " Town", " City", " United", " Athletic", " Sports", " Rovers", " Wanderers", " North", " South", " East", " West", " Stars", " Union"]) for (const c of cities) if ((c + f).length <= 25) yield c + f;
  for (let i = 3; ; i++) if (!has2(String(i))) for (const c of cities) yield `${c} ${i}`;
}

interface Placed { club: number; div: number; res: number }

function planClubs(w: Work, s: Side, map: Map<string, number>, side: SwapSide): void {
  const { db } = w, own = ownCompetitions(w, s.newNation), slot = s.slot;
  // best clubs first: by their division now, then by reputation; reserve sides last
  const level = (c: number) => { const d = w.c32(c, S.C_DIV), i = own.leagues.indexOf(d); return i >= 0 ? i : own.leagues.length; };
  const clubs = w.clubsOf(s.newNation).sort((a, b) => Number(isReserveSide(db.clubNames[a])) - Number(isReserveSide(db.clubNames[b])) || level(a) - level(b) || w.rep(b) - w.rep(a) || a - b);
  const old = clubs.map(c => w.rep(c)), names = clubNameSource(w, s.newNation), tpl = clubs.length ? clubs[clubs.length - 1] : w.clubsOf(s.oldNation).sort((a, b) => w.rep(a) - w.rep(b))[0];
  const worst = Math.max(1, Math.min(...old.filter(r => r > 0), 1000));
  const make = (): number => {
    let n = ""; for (;;) { n = names.next().value as string; if (!w.clubNames.has(norm(n))) break; } w.clubNames.add(norm(n));
    const t = Buffer.from(db.cbuf.subarray(tpl * CLUB, tpl * CLUB + CLUB)), id = db.nDom + w.newClubs.length;
    t.writeInt32LE(id, 0); encodeText(n, 51).copy(t, S.C_NAME); encodeText(n, 26).copy(t, S.C_SHORT);
    for (const [o, k] of CLUB_EMPTY) for (let i = 0; i < k; i++) t.writeInt32LE(-1, o + 4 * i);
    t.writeInt32LE(s.newNation, S.C_NATION); t.writeInt16LE(worst, S.C_REP);
    w.newClubs.push(t); side.newClubs.push(n); return id;
  };
  let at = 0; const next = () => at < clubs.length ? clubs[at++] : make();
  const comp = (n: string): number => map.get(n) ?? w.findComp([w.log.current("comp", n), n]);
  // tier by tier, one club to each group in turn (the best clubs of a tier are spread over its groups)
  const placed: Placed[] = [], tiers = [...new Set(slot.shape.map(x => x[3]))].sort((a, b) => a - b);
  for (const t of tiers) {
    const groups = slot.shape.filter(x => x[3] === t).map(([d, r, n]) => ({ div: comp(d), res: r ? comp(r) : NONE, left: n }));
    const lost = slot.shape.find(([d, r]) => comp(d) < 0 || (r && comp(r) < 0));
    if (lost) throw new CMError(`the database does not have the competition "${comp(lost[0]) < 0 ? lost[0] : lost[1]}": make the database fit the game first (Adapt To CM0102 in CM Database Tool)`);
    while (groups.some(g => g.left > 0)) for (const g of groups) if (g.left > 0) { g.left--; placed.push({ club: next(), div: g.div, res: g.res < 0 ? NONE : g.res }); }
  }
  const lower = slot.lower === SHARED_LOWER ? comp(SHARED_LOWER) : map.get(slot.lower)!;
  if (lower < 0 && slot.lowerMin > 0) throw new CMError(`the database does not have the competition "${SHARED_LOWER}"`);
  const rest = lower < 0 ? 0 : Math.max(slot.lowerMin, Math.min(slot.lowerMax, clubs.length - at));
  for (let i = 0; i < rest; i++) placed.push({ club: next(), div: lower, res: NONE });
  side.without = clubs.length - at;
  // write: division, last division (the cups read it) and last position 1, 2, 3 ... in it
  const pos = new Map<number, number>(), nameOf = (c: number) => c < db.nDom ? db.clubNames[c] : decodeText(w.newClubs[c - db.nDom], S.C_NAME, 51);
  const set = (c: number, div: number, res: number, p: number) => {
    const b = c < db.nDom ? db.cbuf : w.newClubs[c - db.nDom], o = c < db.nDom ? c * CLUB : 0;
    b.writeInt32LE(div, o + S.C_DIV); b.writeInt32LE(div, o + S.C_LASTDIV); b.writeInt32LE(res, o + S.C_RESDIV); b.writeInt8(Math.min(p, 127), o + S.C_LASTPOS);
  };
  const lists = new Map<number, string[]>();
  for (const p of placed) { const n = (pos.get(p.div) ?? 0) + 1; pos.set(p.div, n); set(p.club, p.div, p.res, n); if (!lists.has(p.div)) lists.set(p.div, []); lists.get(p.div)!.push(nameOf(p.club)); }
  for (; at < clubs.length; at++) set(clubs[at], NONE, NONE, 0);
  side.divisions = [...lists].map(([d, clubs]) => ({ name: w.compName(d), clubs }));
  const nc = s.newNation * NATION + S.N_CLUBS; db.nbuf.writeUInt16LE(db.nbuf.readUInt16LE(nc) + side.newClubs.length, nc);
  // a competition the league code reads the last winner of needs one
  const best = placed.map(p => p.club), seen = new Set<number>(); let year = 0;
  for (let o = 0; o + CH <= w.ch.length; o += CH) { if (w.ch.readInt32LE(o + 10) >= 0) seen.add(w.ch.readInt32LE(o + 4)); year = Math.max(year, w.ch.readUInt16LE(o + 8)); }
  for (const [n, , hist] of slot.comps) {
    const id = map.get(n)!; if (!hist || (id < w.nComp && seen.has(id))) continue;   // (the ids of new rows belong to national competitions until the write)
    let y = 0; const src = w.findComp([w.log.current("comp", n), n]);
    for (let o = 0; o + CH <= w.ch.length; o += CH) if (w.ch.readInt32LE(o + 4) === src) y = Math.max(y, w.ch.readUInt16LE(o + 8));
    const inDiv = placed.filter(p => p.div === id).map(p => p.club), l = inDiv.length > 1 ? inDiv : best;
    const r = Buffer.alloc(CH, 0); r.writeInt32LE(w.ch.length / CH + w.newHistory.length, 0); r.writeInt32LE(id, 4); r.writeUInt16LE(y || year, 8);
    r.writeInt32LE(l[0], 10); r.writeInt32LE(l[1], 14); r.writeInt32LE(l[2] ?? NONE, 18); r.writeInt32LE(NONE, 22);
    w.newHistory.push(r);
  }
}

// ---------------------------------------------------------------- the plan and the write
function plan(dir: string, a: NationSwapArgs): { w: Work; p: NationSwapPreview } {
  const w = new Work(dir), sides = resolve(w, a), names = a.names ?? {}, p: NationSwapPreview = { sides: [], renames: [], exePatch: { id: "", note: "", bytes: [] }, warnings: w.warnings };
  const known = new Set(sides.flatMap(s => [...s.slot.comps.map(c => low(c[0])), ...s.slot.awards.map(low)]));
  for (const k of Object.keys(names)) if (!known.has(low(k))) throw new CMError(`"${k}" is not a competition or award of this swap`);
  // the clubs of both sides are chosen from the database as it is now, so all competitions are planned first
  const maps: Map<string, number>[] = [];
  for (const s of sides) {
    const side: SwapSide = { slot: w.db.nations[s.oldNation], nation: w.db.nations[s.newNation], competitions: [], awards: [], divisions: [], newClubs: [], without: 0 };
    p.sides.push(side); maps.push(planComps(w, s, names, side.competitions, p.renames)); planAwards(w, s, names, side.awards, p.renames);
  }
  sides.forEach((s, i) => planClubs(w, s, maps[i], p.sides[i]));
  for (const s of sides) {
    const from = NATION_KEYS[low(s.slotKey)], to = NATION_KEYS[s.newKey];
    for (const at of s.slot.sites) p.exePatch.bytes.push({ at, old: hex4(from), new: hex4(to) });
  }
  p.exePatch.bytes.sort((x, y) => x.at - y.at);
  const orig = (n: number) => w.log.original("nation", w.db.nations[n]), s0 = sides[0];
  p.exePatch.id = `swap-nation:${orig(s0.oldNation)}>${orig(s0.newNation)}`;
  p.exePatch.note = a.twoWay ? `${p.sides[0].slot} and ${p.sides[0].nation} change places: each one plays in the league system of the other` : `${p.sides[0].nation} plays in the place of ${p.sides[0].slot} (its league, cups, awards, discipline and transfer rules)`;
  for (const x of p.sides) {
    if (x.newClubs.length) w.warnings.push(`${x.nation} has too few clubs: ${x.newClubs.length} new clubs are made. They have no players of their own, so the game makes them up.`);
    if (x.without) w.warnings.push(`${x.without} club${x.without > 1 ? "s" : ""} of ${x.nation} stay without a division.`);
    w.warnings.push(`${x.nation} plays with the calendar, the number of clubs and the rules of ${x.slot}.`);
  }
  if (!a.twoWay) w.warnings.push(`${p.sides[0].slot} is no longer playable. Its clubs, players and national team stay in the game.`);
  if (sides.some(s => s.slotKey === "Northern Ireland")) w.warnings.push("The groups of the first phase keep the names Northern Irish Group A to D.");
  return { w, p };
}

/** what a nation swap would change (nothing is written) */
export function previewNationSwap(dir: string, a: NationSwapArgs): NationSwapPreview { return plan(dir, a).p; }

/** moves ids that follow new rows: every value from `from` on goes up by `by` */
function shiftIn(b: Buffer, size: number, offs: number[], from: number, by: number): boolean {
  let any = false;
  for (let i = 0; i + size <= b.length; i += size) for (const o of offs) { const v = b.readInt32LE(i + o); if (v >= from) { b.writeInt32LE(v + by, i + o); any = true; } }
  return any;
}

/** a nation takes the place of another (or both change places) in the database; the caller keeps `renames` and `exePatch` for the exe */
export function swapNations(dir: string, a: NationSwapArgs): NationSwapResult {
  const { w, p } = plan(dir, a), { db } = w, nDom0 = db.nDom, M0 = w.nComp, kC = w.newComps.length, kT = w.newClubs.length, NC = w.nc.length / CO;
  const nch = readFile(dir, "nation_comp_history.dat");
  if (kC && db.index.readInt32LE(0) > 0) throw new CMError("index.dat has reserve national competitions (header field above 0): this database cannot get new competitions");
  if (kC) {
    // competitions of national teams follow those of clubs in one id range
    const isNat = (v: number) => v >= M0 && v < M0 + NC, up = (b: Buffer, size: number, offs: number[]) => { for (let i = 0; i + size <= b.length; i += size) for (const o of offs) { const v = b.readInt32LE(i + o); if (isNat(v)) b.writeInt32LE(v + kC, i + o); } };
    up(w.nc, CO, [0]); up(w.ch, CH, [4]); up(nch, CH, [4]); up(db.ncbuf, CLUB, [S.C_DIV, S.C_LASTDIV, S.C_RESDIV]);
    db.extra.set("nation_comp.dat", w.nc); db.setIndex(T_CLUBCOMP, M0 + kC);
  }
  if (kT) {
    // national teams follow the clubs in one id range
    for (let i = 0; i < db.nNat; i++) db.ncbuf.writeInt32LE(nDom0 + kT + i, i * CLUB);
    shiftIn(db.sbuf.subarray(0, db.nStaff * db.L.size), db.L.size, [S.S_CLUB, S.S_NATION_CONTRACTED], nDom0, kT);
    shiftIn(nch, CH, [10, 14, 18, 22], nDom0, kT);
    if (fs.existsSync(path.join(dir, HIST_FILE))) { const h = readFile(dir, HIST_FILE); if (shiftIn(h, HIST_SIZE, [10], nDom0, kT)) db.extra.set(HIST_FILE, h); }
    // rows after the last counted club (a few databases have some) are not clubs: the new clubs take their place
    db.cbuf = Buffer.concat([db.cbuf.subarray(0, nDom0 * CLUB), ...w.newClubs]); db.nDom = nDom0 + kT; db.setIndex(T_CLUB, db.nDom);
  }
  db.extra.set("club_comp.dat", Buffer.concat([w.cc, ...w.newComps])); db.extra.set("nation_comp_history.dat", nch);
  if (w.newAwards.length) { db.extra.set("staff_comp.dat", Buffer.concat([w.sc, ...w.newAwards])); db.setIndex(T_STAFFCOMP, w.sc.length / SC + w.newAwards.length); }
  db.extra.set("club_comp_history.dat", Buffer.concat([w.ch, ...w.newHistory]));
  if (w.newHistory.length) { const t = db.tables.find(x => x.name === "club_comp_history.dat"); if (!t) throw new CMError("index.dat has no club_comp_history.dat"); db.setIndex(t.tid, w.ch.length / CH + w.newHistory.length); }
  for (const f of ["club.dat", "nat_club.dat", "nation.dat"]) db.dirty.add(f);
  const backup = db.save() ?? "", bad = checkSwap(dir, p);
  if (bad.length) throw new CMError(`verification failed (${bad[0]}) - restore the backup ${backup}!`);
  const notes = p.sides.map(s => `${s.nation} plays in the place of ${s.slot}: ${s.competitions.length} competitions (${s.competitions.filter(c => c.isNew).length} new), ${s.awards.length} awards, ${s.divisions.reduce((t, d) => t + d.clubs.length, 0)} clubs.`);
  return { notes: [...notes, ...p.warnings], backup, renames: p.renames, exePatch: p.exePatch };
}

/** reads the database again and looks for everything the league code needs; returns what is wrong */
export function checkSwap(dir: string, p: NationSwapPreview): string[] {
  const out: string[] = [], w = new Work(dir), { db } = w;
  const count = (div: number, res: number) => { let n = 0; for (let i = 0; i < db.nDom; i++) if (w.c32(i, S.C_DIV) === div && (res < 0 || w.c32(i, S.C_RESDIV) === res)) n++; return n; };
  for (const s of p.sides) {
    const slot = SLOTS[Object.keys(SLOTS).find(k => low(k) === low(w.log.original("nation", s.slot)))!], to = (n: string) => p.renames.find(r => r.kind === "comp" && r.from === n && s.competitions.some(c => c.from === n))?.to, nat = w.nationId(s.nation);
    const rows = new Map<string, number>();
    for (const [n] of slot.comps) { const id = w.findComp([to(n) ?? "?"]); if (id < 0 || w.comp(id).readInt32LE(93) !== nat) out.push(`"${to(n)}" is not a competition of ${s.nation}`); if ([...rows.values()].includes(id)) out.push(`"${to(n)}" is used twice`); rows.set(n, id); }
    for (const x of s.awards) if (w.findAward(x.to) < 0) out.push(`the award "${x.to}" is missing`);
    for (const [d, r, n] of slot.shape) { const id = rows.get(d)!, res = r ? rows.get(r) ?? w.findComp([w.log.current("comp", r), r]) : -1, c = count(id, res); if (c !== n) out.push(`${w.compName(id)} has ${c} clubs instead of ${n}`); }
    const lo = slot.lower === SHARED_LOWER ? w.findComp([w.log.current("comp", SHARED_LOWER), SHARED_LOWER]) : rows.get(slot.lower)!;
    const nl = w.clubsOf(nat).filter(c => w.c32(c, S.C_DIV) === lo).length; if (nl < slot.lowerMin) out.push(`the lower division of ${s.nation} has ${nl} clubs instead of ${slot.lowerMin} or more`);
    const hist = new Set<number>(); for (let o = 0; o + CH <= w.ch.length; o += CH) if (w.ch.readInt32LE(o + 10) >= 0) hist.add(w.ch.readInt32LE(o + 4));
    for (const [n, , h] of slot.comps) if (h && !hist.has(rows.get(n)!)) out.push(`${w.compName(rows.get(n)!)} has no last winner`);
  }
  for (let i = 0; i < w.nc.length / CO; i++) if (w.nc.readInt32LE(i * CO) !== w.nComp + i) { out.push("the competitions of national teams have wrong ids"); break; }
  for (let i = 0; i < db.nNat; i++) if (db.ncbuf.readInt32LE(i * CLUB) !== db.nDom + i) { out.push("the national teams have wrong ids"); break; }
  return out;
}

// ---------------------------------------------------------------- two divisions of one nation
function leaguePlan(dir: string, a: string, b: string): { w: Work; p: LeagueSwapPreview; moves: [number, number][] } {
  const w = new Work(dir), A = w.findComp([a]), B = w.findComp([b]);
  if (A < 0 || B < 0) throw new CMError(`"${A < 0 ? a : b}" is not a club competition of the database`);
  if (A === B) throw new CMError("choose two different divisions");
  const nat = w.comp(A).readInt32LE(93), nb = w.comp(B).readInt32LE(93), name = w.db.nationName(nat);
  if (nat < 0 || nat !== nb) throw new CMError("these divisions are not of the same nation. To put the league of one nation in the place of another use Swap Nation: the league code also needs the cups, the awards and the exe to change");
  if (["brazil", "united states", "republic of ireland"].includes(low(w.log.original("nation", name)))) throw new CMError(`the clubs of ${name} cannot change divisions this way: ${NOT_SAFE[Object.keys(NOT_SAFE).find(k => low(k) === low(w.log.original("nation", name)))!]}`);
  const warnings: string[] = [];
  const list = (d: number) => {
    const l: number[] = []; let skipped = 0;
    for (let i = 0; i < w.db.nDom; i++) if (w.c32(i, S.C_DIV) === d) { if (isReserveSide(w.db.clubNames[i]) || w.c32(i, S.C_NATION) !== nat) skipped++; else l.push(i); }
    if (skipped) warnings.push(`${skipped} club${skipped > 1 ? "s" : ""} of ${w.compName(d)} stay (reserve sides and clubs of other nations cannot move).`);
    return l.sort((x, y) => w.rep(y) - w.rep(x) || x - y);
  };
  const la = list(A), lb = list(B), k = Math.min(la.length, lb.length);
  if (!k) throw new CMError(`"${w.compName(la.length ? B : A)}" has no clubs that can move`);
  if (la.length !== lb.length) warnings.push(`The divisions keep their sizes, so ${k} clubs change places and the ${Math.max(la.length, lb.length) - k} weakest of the bigger one stay.`);
  const ma = la.slice(0, k), mb = lb.slice(0, k);
  return { w, p: { a: w.compName(A), b: w.compName(B), toB: ma.map(c => w.db.clubNames[c]), toA: mb.map(c => w.db.clubNames[c]), warnings }, moves: ma.map((c, i) => [c, mb[i]]) };
}
/** which clubs would change places between two divisions of a nation */
export function previewLeagueSwap(dir: string, a: string, b: string): LeagueSwapPreview { return leaguePlan(dir, a, b).p; }
/** the clubs of two divisions of a nation change places; the divisions keep their sizes, so the exe does not change */
export function swapLeagues(dir: string, a: string, b: string): { notes: string[]; backup: string } {
  const { w, p, moves } = leaguePlan(dir, a, b), c = w.db.cbuf;
  // each pair changes its place completely: division, last division, last position and group
  for (const [x, y] of moves) { const ox = x * CLUB + S.C_DIV, oy = y * CLUB + S.C_DIV, n = S.C_RESDIV + 4 - S.C_DIV, t = Buffer.from(c.subarray(ox, ox + n)); c.copy(c, ox, oy, oy + n); t.copy(c, oy); }
  w.db.dirty.add("club.dat");
  const backup = w.db.save() ?? "";
  return { notes: [`${moves.length} clubs of ${p.a} and ${p.b} changed places.`, ...p.warnings], backup };
}
