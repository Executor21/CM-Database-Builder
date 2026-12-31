// 6.1 (2026-12-24): the "load checks" of the guide "What CM0102 Checks When It Loads A Database" (section 12), written once here so that the CM Database
// Tool (Check) and the CM Database Builder (before every save) use the same functions. Everything was read from the Rust port of cm0102.exe (CM0102 Rust 2.0)
// and from the clean CM0102 3.9.68 database; nothing here has been tried in the game by us. Each check works on ANY database (it does not need the clean
// database at run time: the reference lists are in loaddata.ts) and returns a plain list of lines.
//
//   loadChecks(db, dir, ctx)      -> LoadCheck[]   all checks below (a check with no lines is returned too, with items [])
//   LOAD_CHECKS_BEFORE_SAVE       -> the ids the Builder runs before it saves (they stop a new game)
//   fixHistoryWinners(db, dir, id) / fixEnglishRep(db) -> the fixes that are safe (the others are fixed by existing fixes or by Adapt)
//
// Not built (and why): the cup pools (guide #6: needs one table per cup from the Rust code), the host-country table (#13: it only holds nation KEYS,
// which "game_keys" already checks), the AI tournaments before the season (0x5c3319 of CM0102 Rust 2.2: closes when a host finds no opponents; what the
// database says at the start did not predict it in games played for 370 to 500 days, 2026-12-27), squads >= 15 after the virtual top-up (#5: u21_short, reserve_short, club_no_nation, div_no_nation already hold it).
import { CONFIG } from "./config";
import * as fs from "fs";
import * as path from "path";
import { Database } from "./database";
import * as S from "./schema";
import { decodeText } from "./text";
import { REF_HISTORY_COMPS, REF_BRAZIL_STATES, REF_MLS_CLUBS, NON_LEAGUE_CUP, FIFTH_LEVEL } from "./loaddata";
import { filterEuroCfg, euroNations } from "./eurocfg";
import { cityInLeinster, divisionCounts, LEINSTER_CLUBS } from "./rules";
import { staffByNation, FILL_TO, NO_VIRTUAL_ABOVE } from "./fixers";

export type LoadLevel = "stop" | "warn" | "info";
export interface LoadCheck { id: string; title: string; items: string[]; fix: string | null; info: string; level: LoadLevel }
export interface LoadContext {
  /** the database comes with its own (changed) game exe: the checks that depend on the original exe become warnings */
  ownExe?: boolean; exeNames?: string;
  /** number of keys the database renamed that its own exe looks for under the new name */
  renamedKeys?: number;
}
/** the ids that stop a new game and that the Builder runs before every save */
export const LOAD_CHECKS_BEFORE_SAVE = ["hist_key", "euro_cfg_names", "nat_teams", "nation_no_clubs", "coach_slots"];

const low = (s: string) => s.trim().toLowerCase();
const plain = (s: string) => low(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
const txt = (b: Buffer, o: number, n: number) => decodeText(b, o, n).trim();
const NATION = S.NATION_SIZE, CLUB = S.CLUB_SIZE, COMP = S.COMP_SIZE;
const MAXN = 6;

function fileOf(db: Database, name: string): Buffer | null {
  const e = db.extra.get(name); if (e) return e;
  const p = path.join(db.dir, name); return fs.existsSync(p) ? fs.readFileSync(p) : null;
}
function compInfo(db: Database) {
  const cc = fileOf(db, "club_comp.dat") ?? Buffer.alloc(0), n = Math.floor(cc.length / COMP);
  const byName = new Map<string, number>(); const nat: number[] = [], cont: number[] = [];
  for (let i = 0; i < n; i++) { const k = low(CONFIG.originalName("comp", txt(cc, i * COMP + 4, 51))); if (!byName.has(k)) byName.set(k, i); nat.push(cc.readInt32LE(i * COMP + 93)); cont.push(cc.readInt32LE(i * COMP + 89)); }
  return { cc, n, byName, nat, cont, name: (i: number) => txt(cc, i * COMP + 4, 51) };
}
const clubNation = (db: Database, c: number) => db.cbuf.readInt32LE(c * CLUB + S.C_NATION);
const clubRep = (db: Database, c: number) => db.cbuf.readInt16LE(c * CLUB + S.C_REP);
const more = (n: number) => (n > MAXN ? [`… and ${n - MAXN} more`] : []);

// ---- 1. history: the competitions the game asks for a last winner ----------------------------------------------------------------------------------------
/** the competitions whose winner the game needs at the start (world_club_cup..cpp 209, asia_super_cup..cpp 209, uefa_seeding..cpp 861, comp_stats..cpp 1664) */
const HARD_HISTORY = ["European Champions Cup", "Asian Cup Winners' Cup", "Asian Club Championship", "South American Copa Libertadores", "CONCACAF Champions Cup"];
interface HistRow { off: number; comp: number; year: number; winner: number }
function histRows(db: Database): HistRow[] {
  const ch = fileOf(db, "club_comp_history.dat"), out: HistRow[] = [];
  if (ch) for (let i = 0; i + 26 <= ch.length; i += 26) out.push({ off: i, comp: ch.readInt32LE(i + 4), year: ch.readUInt16LE(i + 8), winner: ch.readInt32LE(i + 10) });
  return out;
}
/** the competitions of the database that need a winner and have none: [comp id, name, why] */
function historyMissing(db: Database, names: string[], needWinner: boolean): [number, string, string][] {
  const ci = compInfo(db), rows = histRows(db), last = new Map<number, HistRow>(), any = new Set<number>();
  for (const r of rows) { if (r.comp < 0 || r.comp >= ci.n) continue; any.add(r.comp); const p = last.get(r.comp); if (!p || r.year >= p.year) last.set(r.comp, r); }
  const out: [number, string, string][] = [];
  for (const nm of names) {
    const c = ci.byName.get(low(nm)); if (c === undefined) continue;
    if (!any.has(c)) { out.push([c, ci.name(c), "no history row"]); continue; }
    if (needWinner) {
      const w = last.get(c)!.winner;
      if (w < 0 || w >= db.nDom) out.push([c, ci.name(c), `winner of ${last.get(c)!.year} is no club (${w})`]);
      else if (clubNation(db, w) < 0) out.push([c, ci.name(c), `winner of ${last.get(c)!.year} (${db.clubNames[w]}) is a club without a nation`]);
    }
  }
  return out;
}
export function historyKeyProblems(db: Database): string[] { return historyMissing(db, HARD_HISTORY, true).map(([, n, w]) => `${n}: ${w}`); }
export function historyMoreProblems(db: Database): string[] {
  const hard = new Set(HARD_HISTORY.map(low));
  return historyMissing(db, REF_HISTORY_COMPS.filter(n => !hard.has(low(n))), false).map(([, n]) => n);
}
/** gives every competition that lacks a winner one history row (the same rule as Adapt's HISTORY step: the clubs of highest reputation of its division, nation or continent) */
export function fixHistoryWinners(db: Database, which: "hist_key" | "hist_more", /** year of the new rows (Import History: before the start of the game) */ year?: number): { added: number } {
  const hard = new Set(HARD_HISTORY.map(low));
  const todo = which === "hist_key" ? historyMissing(db, HARD_HISTORY, true) : historyMissing(db, REF_HISTORY_COMPS.filter(n => !hard.has(low(n))), false);
  if (!todo.length) return { added: 0 };
  const ci = compInfo(db), ch = fileOf(db, "club_comp_history.dat"); if (!ch) return { added: 0 };
  const nb = db.nbuf, rows = histRows(db), maxYear = year || rows.reduce((m, r) => (r.year > 1900 && r.year < 2100 ? Math.max(m, r.year) : m), 0) || 2001;
  const byDiv = new Map<number, number[]>(), byNat = new Map<number, number[]>(), byCont = new Map<number, number[]>();
  for (let i = 0; i < db.nDom; i++) {
    const d = db.cbuf.readInt32LE(i * CLUB + S.C_DIV), n = clubNation(db, i);
    if (n < 0 || n * NATION >= nb.length) continue;       // a winner needs a nation (uefa_seeding..cpp 861)
    if (d >= 0) { if (!byDiv.has(d)) byDiv.set(d, []); byDiv.get(d)!.push(i); }
    if (!byNat.has(n)) byNat.set(n, []); byNat.get(n)!.push(i);
    const k = nb.readInt32LE(n * NATION + 113); if (k >= 0) { if (!byCont.has(k)) byCont.set(k, []); byCont.get(k)!.push(i); }
  }
  const top = (l?: number[]) => (l ?? []).slice().sort((a, b) => clubRep(db, b) - clubRep(db, a) || a - b);
  // a competition that has a row with a bad winner: its rows are replaced by one good row of the latest year (the older rows stay)
  const keep = new Set<number>(); const fresh: Buffer[] = [];
  for (const [c] of todo) {
    let pool = top(byDiv.get(c)); const nat = ci.nat[c], cont = ci.cont[c];
    if (NON_LEAGUE_CUP.test(low(db.comps[c]))) { const f = db.comps.findIndex(n => FIFTH_LEVEL.test(low(n))); if (f >= 0) pool = top(byDiv.get(f)); }
    if (pool.length < 3 && nat >= 0) pool = top(byNat.get(nat));
    if (pool.length < 3 && nat < 0 && cont >= 0) pool = top(byCont.get(cont));
    if (!pool.length) continue;
    const t = Buffer.alloc(26); t.writeInt32LE(c, 4); t.writeInt16LE(maxYear, 8);
    t.writeInt32LE(pool[0], 10); t.writeInt32LE(pool[1] ?? -1, 14); t.writeInt32LE(pool[2] ?? -1, 18); t.writeInt32LE(-1, 22);
    fresh.push(t); keep.add(c);
  }
  if (!fresh.length) return { added: 0 };
  // rows of the same competition and year that already exist with a bad winner are dropped, so the new row is the latest one
  const kept: Buffer[] = [];
  for (let i = 0; i + 26 <= ch.length; i += 26) { const r = rows[i / 26]; if (keep.has(r.comp) && r.year >= maxYear) continue; kept.push(ch.subarray(i, i + 26)); }
  const all = [...kept, ...fresh], k = all.length - ch.length / 26;
  const out = Buffer.concat(all.map((b, j) => { const x = Buffer.from(b); x.writeInt32LE(j, 0); return x; }));
  db.extra.set("club_comp_history.dat", out);
  const t = db.tables.find(x => x.name === "club_comp_history.dat"); if (t) db.setIndex(t.tid, all.length);
  const nh = fileOf(db, "nation_comp_history.dat");
  if (nh && k !== 0) { const n2 = Buffer.from(nh); for (let i = 0; i + 26 <= n2.length; i += 26) n2.writeInt32LE(n2.readInt32LE(i) + k, i); db.extra.set("nation_comp_history.dat", n2); }
  return { added: fresh.length };
}

// ---- 2. euro.cfg: club lines the nation does not have ------------------------------------------------------------------------------------------------
export function euroCfgClubProblems(db: Database, cfg: Buffer | null): string[] {
  if (!cfg) return [];
  const nations = euroNations(db.nbuf, db.cbuf, i => db.nations[i] ?? "");
  const byNation = new Map<string, Set<string>>();
  for (let c = 0; c < db.nDom; c++) { const n = clubNation(db, c); if (n < 0 || n >= db.nations.length) continue; const k = low(db.nations[n]); if (!byNation.has(k)) byNation.set(k, new Set()); byNation.get(k)!.add(plain(db.clubNames[c])); byNation.get(k)!.add(plain(db.clubShort[c])); }
  // the clean database itself has lines that differ from the club name in an accent or a word (FC Pribram, Gencler...): a line counts as a club when its letters
  // are inside a club name or the other way round
  const known = (cl: Set<string>, line: string) => { const k = plain(line); if (cl.has(k)) return true; if (k.length < 5) return false; for (const n of cl) if (n.length >= 5 && (n.includes(k) || k.includes(n))) return true; return false; };
  const out: string[] = []; let cur: Set<string> | null = null, head = "";
  for (const raw of cfg.toString("latin1").split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith("*")) { const hit = nations.filter(n => n.name && low(line).includes(n.name)); cur = hit.length === 1 ? byNation.get(hit[0].name) ?? null : null; head = line; continue; }
    if (!cur || !line) continue;
    if (!known(cur, line)) out.push(`${head}: "${line}" is no club of that nation`);
  }
  return out;
}

// ---- 3. national teams: two per nation at the end of the club table -------------------------------------------------------------------------------------
export function nationalTeamProblems(db: Database): string[] {
  const N = db.nations.length, out: string[] = [];
  if (db.nNat !== 2 * N) out.push(`nat_club.dat holds ${db.nNat} national teams, the game wants 2 per nation (${2 * N}: the senior and the under-21 team)`);
  else for (let i = 0; i < db.nNat; i++) if (db.ncbuf.readInt32LE(i * CLUB + S.C_NATION) !== i % N) { if (out.length < MAXN) out.push(`national team ${i} (${txt(db.ncbuf, i * CLUB + S.C_NAME, 51)}) belongs to nation ${db.ncbuf.readInt32LE(i * CLUB + S.C_NATION)}, not ${i % N} (${db.nations[i % N]})`); else if (out.length === MAXN) out.push("…"); }
  return out;
}

// ---- 4. nations with competitions and no clubs ----------------------------------------------------------------------------------------------------
export function nationNoClubsProblems(db: Database): string[] {
  const ci = compInfo(db), have = new Set<number>(), ownComps = new Map<number, string[]>();
  for (let c = 0; c < db.nDom; c++) have.add(clubNation(db, c));
  for (let i = 0; i < ci.n; i++) { const n = ci.nat[i]; if (n < 0 || n >= db.nations.length) continue; if (!ownComps.has(n)) ownComps.set(n, []); ownComps.get(n)!.push(ci.name(i)); }
  const out: string[] = [];
  for (const [n, comps] of ownComps) {
    if (have.has(n) || db.nbuf.readInt32LE(n * NATION + 113) < 0) continue;      // no continent = hidden nation, never played
    out.push(`${db.nations[n]}: ${comps.length} competition${comps.length > 1 ? "s" : ""} (${comps.slice(0, 2).join(", ")}) and no club`);
  }
  return out;
}

// ---- 7. coaches that are not in the coach places of their club -------------------------------------------------------------------------------------------
export function coachSlotProblems(db: Database): string[] {
  const out: string[] = []; let n = 0; const mem = db.members();
  for (let c = 0; c < db.nDom; c++) {
    const m = mem.get(c); if (!m) continue;
    const slots = db.rosterSlots(c), coach = new Set(slots.slice(S.R_COACH, S.R_COACH + 5));
    for (const [sid, job] of m) if ((job === 8 || job === 15) && !coach.has(sid)) { n++; if (out.length < MAXN) out.push(`${db.clubNames[c]}: ${db.fullName(sid) || "staff " + sid} is a ${job === 8 ? "coach" : "player-coach"} but not in the club's 5 coach places`); }
  }
  return out.concat(more(n - out.length));
}

// ---- 8. Brazilian state leagues ----------------------------------------------------------------------------------------------------------------------
export function brazilStateProblems(db: Database): string[] {
  const ci = compInfo(db), bra = db.nations.findIndex(n => low(CONFIG.originalName("nation", n)) === "brazil"); if (bra < 0) return [];
  const cnt = new Map<number, number>();
  for (let c = 0; c < db.nDom; c++) if (clubNation(db, c) === bra) { const r = db.cbuf.readInt32LE(c * CLUB + S.C_RESDIV); if (r >= 0) cnt.set(r, (cnt.get(r) ?? 0) + 1); }
  const out: string[] = [];
  for (const [nm, need] of REF_BRAZIL_STATES) { const c = ci.byName.get(low(nm)); if (c === undefined || ci.nat[c] < 0) continue; const have = cnt.get(c) ?? 0; if (have < need) out.push(`${nm}: ${have} clubs (reserve division), the game fills it with ${need}`); }
  return out;
}

// ---- 9. the twelve MLS clubs ---------------------------------------------------------------------------------------------------------------------------
export function mlsProblems(db: Database): string[] {
  const ci = compInfo(db), m = ci.byName.get("american major league"); if (m === undefined || ci.nat[m] < 0) return [];
  const by = new Map<string, number>(); for (let c = 0; c < db.nDom; c++) { const k = plain(CONFIG.originalName("club", db.clubNames[c])); if (!by.has(k)) by.set(k, c); }
  const out: string[] = [], twelve = new Set<number>();
  for (const nm of REF_MLS_CLUBS) { const c = by.get(plain(nm)); if (c === undefined) { out.push(`"${nm}" is not a club of the database`); continue; } twelve.add(c); if (db.cbuf.readInt32LE(c * CLUB + S.C_DIV) !== m) out.push(`${nm} is not in the American Major League`); }
  let extra = 0; for (let c = 0; c < db.nDom; c++) if (db.cbuf.readInt32LE(c * CLUB + S.C_DIV) === m && !twelve.has(c)) { extra++; if (extra <= 3) out.push(`${db.clubNames[c]} is in the American Major League but is not one of the exe's twelve`); }
  if (extra > 3) out.push(`… and ${extra - 3} more clubs that are not one of the twelve`);
  return out;
}

// ---- 10. Japan: Emperor's Cup ------------------------------------------------------------------------------------------------------------------------
const JAPAN_MIN: [string, number][] = [["Japanese Administrative Division", 47], ["Japanese University League", 2], ["Japanese Football League", 3]];
export function japanCupProblems(db: Database): string[] {
  const ci = compInfo(db), admin = ci.byName.get("japanese administrative division"); if (admin === undefined || ci.nat[admin] < 0) return [];
  const jp = ci.nat[admin], cnt = new Map<number, number>(); let outside = 0;
  const inner = new Set<number>(); for (const nm of ["japanese j-league 1", "japanese j-league 2", ...JAPAN_MIN.map(x => low(x[0]))]) { const c = ci.byName.get(nm); if (c !== undefined) inner.add(c); }
  for (let c = 0; c < db.nDom; c++) if (clubNation(db, c) === jp) { const d = db.cbuf.readInt32LE(c * CLUB + S.C_DIV); cnt.set(d, (cnt.get(d) ?? 0) + 1); if (!inner.has(d)) outside++; }
  const out: string[] = [];
  for (const [nm, need] of JAPAN_MIN) { const c = ci.byName.get(low(nm)); if (c === undefined) { out.push(`${nm} is missing`); continue; } const have = cnt.get(c) ?? 0; if (have < need) out.push(`${nm}: ${have} clubs, the Emperor's Cup needs ${need}`); }
  if (outside < 1) out.push("no Japanese club outside J1, J2, the Football League, the Administrative Division and the University League (the Emperor's Cup needs at least one)");
  return out;
}

// ---- 11. league sizes the code and the clean database disagree on ----------------------------------------------------------------------------------
export function sizeOpenNotes(db: Database): string[] {
  const ci = compInfo(db), cnt = new Map<number, number>(); for (let c = 0; c < db.nDom; c++) { const d = db.cbuf.readInt32LE(c * CLUB + S.C_DIV); if (d >= 0) cnt.set(d, (cnt.get(d) ?? 0) + 1); }
  const out: string[] = [];
  for (const [nm, ref] of [["Spanish Second Division B1", 20], ["Spanish Second Division B2", 20], ["Spanish Second Division B3", 20], ["Spanish Second Division B4", 20], ["Norwegian First Division", 16]] as [string, number][]) {
    const c = ci.byName.get(low(nm)); if (c === undefined) continue; const n = cnt.get(c) ?? 0; if (n && n !== ref) out.push(`${nm}: ${n} clubs (the clean database has ${ref})`);
  }
  return out;
}

// ---- 12. English clubs of 500 reputation or less in the English leagues -------------------------------------------------------------------------------
const ENGLISH_LEAGUES = ["english premier division", "english first division", "english second division", "english third division", "english conference"];
function englishLowRep(db: Database): number[] {
  const ci = compInfo(db), ids = new Set<number>(); for (const n of ENGLISH_LEAGUES) { const c = ci.byName.get(n); if (c !== undefined) ids.add(c); }
  const out: number[] = []; for (let c = 0; c < db.nDom; c++) if (ids.has(db.cbuf.readInt32LE(c * CLUB + S.C_DIV)) && clubRep(db, c) <= 500) out.push(c);
  return out;
}
export function englishRepProblems(db: Database): string[] { const l = englishLowRep(db); return l.slice(0, MAXN).map(c => `${db.clubNames[c]}: reputation ${clubRep(db, c)}`).concat(more(l.length - MAXN)); }
/** raises those clubs to 1000, the reputation that Adapt gives its English fillers */
export function fixEnglishRep(db: Database): number { const l = englishLowRep(db); for (const c of l) db.cbuf.writeInt16LE(1000, c * CLUB + S.C_REP); if (l.length) db.dirty.add("club.dat"); return l.length; }

// ---- 14. neutral referees: a continent with fewer than three nations ----------------------------------------------------------------------------------------
export function neutralRefProblems(db: Database): string[] {
  const per = new Map<number, number>(); for (let i = 0; i < db.nations.length; i++) { const c = db.nbuf.readInt32LE(i * NATION + 113); if (c >= 0) per.set(c, (per.get(c) ?? 0) + 1); }
  const cb = fileOf(db, "continent.dat"), out: string[] = [];
  for (const [c, n] of per) if (n < 3) out.push(`${cb ? txt(cb, c * 198 + 4, 51) : "continent " + c}: only ${n} nation${n > 1 ? "s" : ""}`);
  return out;
}

// ---- 2.9: causes of a crash explained by CM0102 Rust 2.2 (docs/DEFEITOS_DO_ORIGINAL.en.md) ----------------------------------------------------------------------
/** nations with more than 500 people (the game makes up no players for them, 0x90dae0) and fewer than 15 players for the senior side */
export function seniorShortProblems(db: Database): string[] {
  const staff = staffByNation(db), pl = new Int32Array(db.nations.length), out: string[] = [];
  for (let s = 0; s < db.nStaff; s++) {
    const o = db.so(s), n = db.sbuf.readInt32LE(o + S.S_NATION1), job = db.sbuf.readInt8(o + S.S_JOB_CLUB);
    if (n >= 0 && n < pl.length && db.po(s) >= 0 && job !== 16 && job !== 17) pl[n]++;
  }
  for (let n = 0; n < pl.length; n++) if (staff[n] > NO_VIRTUAL_ABOVE && pl[n] < FILL_TO) out.push(`${db.nations[n]}: ${pl[n]} players (${staff[n]} people)`);
  return out;
}
/** places for Conference clubs in the FA Cup's list (0x56fab0) */
const FA_CUP_CONFERENCE = 22;
export function conferenceProblems(db: Database): string[] {
  const c = compInfo(db).byName.get("english conference"), n = c === undefined ? 0 : divisionCounts(db).get(c) ?? 0;
  return n > FA_CUP_CONFERENCE ? [`English Conference: ${n} clubs, the FA Cup has room for ${FA_CUP_CONFERENCE}`] : [];
}
const N_REP = 142;
/** the game looks at the low byte of the reputation only and then prints the number as a text (0x536295) */
export function nationReputationProblems(db: Database): string[] {
  const staff = staffByNation(db), out: string[] = [];
  for (let i = 0; i < db.nations.length; i++) { const r = db.nbuf.readInt16LE(i * NATION + N_REP); if (r !== 0 && (r & 0xff) === 0 && staff[i]) out.push(`${db.nations[i]}: reputation ${r}`); }
  return out;
}
/** the Leinster Senior Cup takes exactly 12 Premier and First Division clubs of Leinster (0x636a80); null: the leagues are not there */
export function leinsterClubs(db: Database): number | null {
  const ci = compInfo(db), prem = ci.byName.get("irish premier division"), first = ci.byName.get("irish first division"), st = fileOf(db, "stadium.dat"), ct = fileOf(db, "city.dat");
  if (prem === undefined || first === undefined || !st || !ct) return null;
  let n = 0, all = 0;
  for (let c = 0; c < db.nDom; c++) {
    const d = db.cbuf.readInt32LE(c * CLUB + S.C_DIV); if (d !== prem && d !== first) continue; all++;
    const sid = db.cbuf.readInt32LE(c * CLUB + 0x69); if (sid < 0 || (sid + 1) * 78 > st.length) continue;
    const city = st.readInt32LE(sid * 78 + 0x38); if (city >= 0 && (city + 1) * 56 <= ct.length && cityInLeinster(txt(ct, city * 56 + 4, 51))) n++;
  }
  return all ? n : null;
}
export function leinsterProblems(db: Database): string[] {
  const n = leinsterClubs(db);
  return n === null || n === LEINSTER_CLUBS ? [] : [`${n} clubs of the Irish Premier and First Division play in Leinster, the Leinster Senior Cup needs exactly ${LEINSTER_CLUBS}`];
}
/** the table of European nations has 60 places (0x903360) */
const EURO_TABLE = 60;
export function europeTooManyProblems(db: Database): string[] {
  const cb = fileOf(db, "continent.dat"); if (!cb) return [];
  let eu = -1; for (let i = 0; (i + 1) * 198 <= cb.length; i++) if (low(CONFIG.originalName("continent", txt(cb, i * 198 + 4, 51))) === "europe") eu = i;
  let n = 0; if (eu >= 0) for (let i = 0; i < db.nations.length; i++) if (db.nbuf.readInt32LE(i * NATION + 113) === eu) n++;
  return n > EURO_TABLE ? [`Europe: ${n} nations, the game has room for ${EURO_TABLE}`] : [];
}
/** "[" and "{" start a grammar mark in the English game (0x66f981) */
export function bracketNameProblems(db: Database): string[] {
  const out: string[] = [], bad = (s: string) => /[[{]/.test(s);
  const look = (what: string, b: Buffer | null, size: number, fields: [number, number][]) => {
    if (b) for (let i = 0; i + size <= b.length; i += size) { const hit = fields.map(([o, l]) => txt(b, i + o, l)).find(bad); if (hit) out.push(`${what}: ${hit}`); }
  };
  look("Club", db.cbuf.subarray(0, db.nDom * CLUB), CLUB, [[S.C_NAME, 51], [S.C_SHORT, 26]]);
  look("Nation", db.nbuf, NATION, [[4, 51], [56, 26]]);
  look("Competition", fileOf(db, "club_comp.dat"), COMP, [[4, 51], [56, 26]]);
  look("Stadium", fileOf(db, "stadium.dat"), 78, [[4, 51]]);
  const names = (what: string, b: Buffer) => look(what, b, S.NAME_SIZE, [[0, 51]]);
  names("First name", db.names.first); names("Second name", db.names.second); names("Common name", db.names.common);
  return out;
}
/** a common name of 32 letters or more damages the memory in "Edit Nickname" (0x889b3c) */
const NICK_MAX = 31;
export function longCommonNameProblems(db: Database): string[] {
  const out: string[] = [], b = db.names.common;
  for (let i = 0; i + S.NAME_SIZE <= b.length; i += S.NAME_SIZE) { const t = txt(b, i, 51); if (t.length > NICK_MAX) out.push(`${t} (${t.length} letters)`); }
  return out;
}
/** people whose first or second name is the text "?" (written by the Time Machine of older versions for a name that nobody knows): the game shows "Davlakos, ?" */
export function questionNames(db: Database): number[] {
  const out: number[] = [], b = db.sbuf, rows = (k: "first" | "second") => new Set(db.nameList[k].flatMap((t, i) => (t === "?" ? [i] : []))), F = rows("first"), G = rows("second");
  if (F.size || G.size) for (let s = 0; s < db.nStaff; s++) { const o = db.so(s); if (F.has(b.readInt32LE(o + S.S_FIRST)) || G.has(b.readInt32LE(o + S.S_SECOND))) out.push(s); }
  return out;
}
/** Writes the names of a person of whom only one name is known the way the databases of SI do ("Carlita": no first name, second name and common name the same).
 * The game shows a common name alone; without one it writes "second, first". The common name gets no nation, so no new player is given it. */
export function writeNames(db: Database, rec: Buffer, at: number, x: { first: string; second: string; common: string }, nation: number): void {
  const real = (t: string) => (t.trim() === "?" ? "" : t), first = real(x.first), second = real(x.second), one = !first || !second, common = real(x.common) || (one ? second || first : "");
  rec.writeInt32LE(first ? db.getName("first", first, nation) : -1, at + S.S_FIRST);
  rec.writeInt32LE(second || common ? db.getName("second", second || common, second ? nation : -1) : -1, at + S.S_SECOND);
  rec.writeInt32LE(common ? db.getName("common", common, real(x.common) ? nation : -1) : -1, at + S.S_COMMON);
}
/** the people of questionNames are shown with the name that is known; the "?" itself is given to no new player */
export function fixQuestionNames(db: Database): number {
  const l = questionNames(db), b = db.sbuf;
  for (const s of l) { const o = db.so(s), t = (k: S.NameKind, at: number) => { const i = b.readInt32LE(o + at); return i < 0 ? "" : db.nameText(k, i); }; writeNames(db, b, o, { first: t("first", S.S_FIRST), second: t("second", S.S_SECOND), common: t("common", S.S_COMMON) }, b.readInt32LE(o + S.S_NATION1)); }
  for (const k of ["first", "second"] as const) for (let i = 0; i < db.nameList[k].length; i++) if (db.nameList[k][i] === "?") db.setNameNation(k, i, -1);
  if (l.length) db.dirty.add("staff.dat");
  return l.length;
}
/** all the load checks of the guide, in the order of the guide's table */
export function loadChecks(db: Database, dir: string, ctx: LoadContext = {}): LoadCheck[] {
  const cfg = fileOf(db, "euro.cfg"), own = !!ctx.ownExe, exe = ctx.exeNames ? ` (${ctx.exeNames})` : "";
  const L = (id: string, title: string, items: string[], fix: string | null, info: string, level: LoadLevel) => ({ id, title, items, fix, info, level });
  const out: LoadCheck[] = [];
  out.push(L("hist_key", "Continental cups the game asks for a last winner that have none", historyKeyProblems(db), "Add a history row with a winner",
    "At the start the game asks the history of some cups for their last winner: the European Champions Cup (world_club_cup..cpp 209, uefa_seeding..cpp 861), the Asian Cup Winners' Cup (asia_super_cup..cpp 209), the Asian Club Championship (comp_stats..cpp 1664 on Japan and Korea), the South American Copa Libertadores and the CONCACAF Champions Cup. With no history row, or a winner that is no club or a club without a nation, the game gets 'no club' and stops with that box. The fix adds one row (the clubs of highest reputation of the cup's division, nation or continent) of the latest year in the history; the real history stays. Read from the Rust port, not tried in the game by us.", own ? "warn" : "stop"));
  out.push(L("hist_more", "Competitions the clean database has a history for and this one has none", historyMoreProblems(db), "Add a history row with a winner",
    "The game also reads the last winner of many other competitions (national cups and leagues, regional cups). The clean CM0102 database has history rows for them and this database has none for these. Most do no harm, but an old database with a changed set of competitions is where the boxes of the list above came from. The fix adds one row each, like the fix above.", "info"));
  out.push(L("euro_cfg_clubs", "euro.cfg lines that are no club of the nation above them", euroCfgClubProblems(db, cfg), null,
    "euro.cfg lists, under each *Nation header, the clubs in the order they enter the European cups. A line under a header that is no club of that nation (a club that was renamed or left the nation) cannot be found by the game. The clean CM0102 database itself has 5 such lines and plays, so this is a hint, not an error. What the game does with such a line is not known (the routine is original exe code that the Rust port has not translated), so this is only information: correct the name in euro.cfg. The headers themselves are checked by 'euro.cfg headers the game cannot find'.", "info"));
  out.push(L("nat_teams", "National teams that are not two per nation at the end of the table", nationalTeamProblems(db), null,
    "The game takes the last 2 x (number of nations) clubs of the club table as the national teams (database_trim_club_table): nat_club.dat must hold the senior team of every nation, then the under-21 team of every nation, in the order of nation.dat. A different count or order makes the game read the wrong team for a nation (silent crash or wrong squads). No automatic fix: Adapt and the Builder keep the order when they add nations.", "stop"));
  out.push(L("nation_no_clubs", "Nations with competitions and no clubs", nationNoClubsProblems(db), null,
    "A nation that has a continent and competitions but no club has an empty league. If you pick that nation in a new game it cannot be played: the new game stops silently (seen on Croatia and Russia in the 1970/71 database). Leave the nation off the list of played nations in the game: Adapt does it in the exe (Big On-Off Switch + hide), or set its continent to none in Nations. The monthly updates of 2020 and later list Yugoslavia like this and are played without picking it, so this is only a warning." + (own ? ` This database comes with its own exe${exe}, which may switch it off already.` : ""), "warn"));
  out.push(L("coach_slots", "Coaches who are not in the 5 coach places of their club", coachSlotProblems(db), "Recount the club lists",
    "Before the game makes up the missing staff it checks that every coach (job coach or player-coach) of a club stands in one of the club's 5 coach places; if not it stops with 'Database.cpp 1583'. This happens when people were moved or their ids changed by another tool. The fix rebuilds the club lists from the people (the same fix as 'Club lists and counters'). A club with more than 5 coaches is listed by 'People with a club job but no place at the club'.", "stop"));
  out.push(L("bra_states", "Brazilian state leagues with fewer clubs than the game fills them with", brazilStateProblems(db), null,
    "The Brazilian state championships are filled from the Brazilian clubs whose reserve division is that state league, and the game wants as many as the clean CM0102 database has (Gaucho 17, Northeast 16, Central 15 ...). Fewer and the new game stops with a box of the bra_* leagues. Adapt keeps the counts when it adapts an old database; by hand, put clubs into the state league as their reserve division." + (own ? ` This database comes with its own exe${exe}, which can have other league sizes, so this is only a warning.` : ""), own ? "warn" : "stop"));
  out.push(L("mls_clubs", "The twelve MLS clubs", mlsProblems(db), null,
    "The exe knows the American Major League only through its twelve clubs, found by name (usa_mls..cpp 1819: a club of the league that is not one of the twelve; usa_mls_all_stars..cpp 476 / 545 need players in them). All twelve must exist, be in the American Major League, and no other club may be. Adapt does this for old databases (it renames and moves clubs); by hand, rename the clubs and move them." + (own ? ` This database comes with its own exe${exe}, which can have another table, so this is only a warning.` : ""), own ? "warn" : "stop"));
  const jp = japanCupProblems(db);
  out.push(L("japan_cup", "Japanese clubs the Emperor's Cup needs", jp, null,
    "The Emperor's Cup is made from 47 clubs of the Administrative Division, 2 of the University League, 3 of the Football League and at least one club outside J1, J2 and those three (jap_emp_cup..cpp 71 / 376). With fewer the new game stops with that box. Adapt adds the empty clubs and renames spare rows for old databases. (Only the 'club outside' line is a warning: the monthly updates since 2022 have no such club and nobody has reported a box from it.)" + (own ? ` This database comes with its own exe${exe}, which can have another cup, so this is only a warning.` : ""), !own && jp.some(i => !i.startsWith("no Japanese club")) ? "stop" : "warn"));
  out.push(L("size_open", "League sizes where the code and the clean database disagree", sizeOpenNotes(db), null,
    "The Spanish Second Division B groups (the Rust code says 22, the clean database has 20) and the Norwegian First Division (the code allows 14 or 16, the clean database has 16) are not settled. Nobody has seen a box from them, so this is only a note: if a new game stops on one of these leagues, set its size to the clean database's.", "info"));
  out.push(L("eng_rep", "English league clubs of 500 reputation or less", englishRepProblems(db), "Raise their reputation to 1000",
    "When a new game is made with the small database size, the game drops English clubs of reputation 500 or less from the table, so a league that needs them (eng_prm..cpp 84, eng_first..cpp 80, eng_second..cpp 81) ends short. The clean database has none in these leagues. The fix gives them reputation 1000 (what Adapt gives its English fillers); that changes how strong the game thinks they are.", "warn"));
  out.push(L("neutral_ref", "Continents with fewer than three nations", neutralRefProblems(db), null,
    "Continental and international matches take a neutral referee from a third nation of the continent, so a continent needs at least three nations. Not seen as a box; the rule comes from the Rust port.", "info"));
  out.push(L("lang_names", "Names that exist only in the database (play the game in English)", ctx.renamedKeys ? [`${ctx.renamedKeys} nations, competitions or awards use the database's own names, which its exe looks for`] : [], null,
    "The game looks up its key nations, competitions and clubs by their English long name; in another game language it compares with the names of that language file (for example eng.lng holds the names of the clean database). A database with its own names, whose exe looks for them, therefore works only when the game language is English; in another language the lookup fails with 'Unable to find the ... index' (index.cpp 5809). Set the game language to English.", "info"));
  out.push(L("date_note", "Date..cpp 114 / 121 (cause not known)", own ? [`This database comes with its own exe${exe}`] : [], null,
    "Date..cpp 114 (day outside 1-31) and 121 (month outside 0-11) come from the dates of the exe's own tables, not from a field of the database. They were seen on the 1970/71 database with a changed exe and with Adapt's 'keep the database's names' mode, and not with the plain Adapt setting. Nobody has found the data that causes them, so there is no check for it, only this note: if you see them, play with the setting that works (Adapt without 'Keep the database's names') and the exe that goes with the database.", "info"));
  const lei = leinsterClubs(db);
  out.push(L("fa_cup_conf", "English Conference with more clubs than the FA Cup takes", conferenceProblems(db), null,
    "The FA Cup keeps the Conference clubs in a list of 22 places and does not count them. With 24 clubs two others are written over: one club is in the cup twice, another is missing, and the cup stops at a round with a cup..cpp box. Move the extra clubs to another English division, so that the Conference has 22." + (own ? ` This database comes with its own exe${exe}, which can have another cup, so this is only a warning.` : ""), own ? "warn" : "stop"));
  out.push(L("leinster_cup", "Irish clubs the Leinster Senior Cup needs", leinsterProblems(db), null,
    "The cup takes the Premier and First Division clubs whose stadium is in Dublin, Bray, Longford, Dundalk, Drogheda, Athlone or Kilkenny, and it has exactly 12 places for them. With more, the game writes past the list and closes with no message when the Republic of Ireland is chosen. With fewer, the last places keep whatever the memory had, and the game may close. Exchange clubs with the Leinster Senior League, or correct the city of a stadium. Adapt To CM0102 does this for old databases." + (own ? ` This database comes with its own exe${exe}, so this is only a warning.` : ""), !own && lei !== null && lei > LEINSTER_CLUBS ? "stop" : "warn"));
  out.push(L("nation_rep", "Nations whose reputation closes the game", nationReputationProblems(db), null,
    "The game reads only the low byte of a nation's reputation to see if it has one. With a multiple of 256, such as 6400 or 7680, that byte is zero, the game wants to write a warning, takes the number for a text and closes with no message. Change the number a little, for example 6500 instead of 6400.", "stop"));
  out.push(L("euro_nations_max", "More European nations than the game has room for", europeTooManyProblems(db), null,
    "The table for the places in the European cups has 60 rows and the game does not count them. With more nations in Europe it writes over other data. Give the extra nations no continent.", own ? "warn" : "stop"));
  out.push(L("senior_short", "Nations whose senior side lacks players", seniorShortProblems(db), null,
    `The game makes up players for a national team that has too few, but not for a nation with more than ${NO_VIRTUAL_ABOVE} people. With fewer than ${FILL_TO} players the match shows "virtual_staff..cpp 195" and is played with whoever is there. Add players of that nation. This check is for the senior side; the under-21 side has its own.`, "warn"));
  out.push(L("nick_long", `Common names of ${NICK_MAX + 1} letters or more`, longCommonNameProblems(db), null,
    "\"Edit Nickname\" in the game copies the common name to a place that is too small for it. It damages the memory beside it and the game can close later. Nothing happens if you do not use Edit Nickname on these people. Make the common name shorter.", "warn"));
  out.push(L("names_question", "People the game shows with a ? in their name", questionNames(db).map(s => db.fullName(s)), "Show only the name that is known",
    "Only one name of these people is known and a ? was written for the other, so the game shows \"Davlakos, ?\". The fix makes the known name their common name, as the original database does for players with one name, and the game shows \"Davlakos\". A game that has already started keeps its names: start a new one.", "warn"));
  out.push(L("name_brackets", "Names with [ or {", bracketNameProblems(db), null,
    "In the English game [ and { start a grammar mark. Inside a name they can put wrong letters on the screen, and may close the game. The clean CM0102 database has some too and is played for years, so this is only a hint: use ( ) instead.", "info"));
  return out;
}
