// Create A Game, step by step. The steps work on a draft: a copy of the database in the settings folder of the program. The game of the user is only read.
// At the end the new game is built in a folder with another name and takes its real name when it is complete and was read back, so there is never half a game.
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { CMError } from "../cm0102-core/db/binary";
import { adaptApply, adaptPlan } from "../cm0102-core/db/adapt";
import { dbInfo } from "../cm0102-core/db/api";
import { Database, readJournal } from "../cm0102-core/db/database";
import { edLog } from "../cm0102-core/db/extras";
import { moveDates, previewMoveDates, type MoveWhat } from "../cm0102-core/db/movedates";
import { progress } from "../cm0102-core/db/progress";
import { edValidate } from "../cm0102-core/db/validate";
import * as S from "../cm0102-core/db/schema";
import { EXE_FILE, NAMES_FILE, namesStatus, readPatches, setExePatch, useNames, writeExeInfo, readExeInfo } from "./names";
import { edLoadChecks } from "./loadapi";
import { addYouth } from "../cm0102-core/db/fixers";
import { REF_MLS_CLUBS } from "../cm0102-core/db/loaddata";
import { euroNations, filterEuroCfg } from "../cm0102-core/db/eurocfg";
import { decodeText } from "../cm0102-core/db/text";
import { oldNationChoices, type OldNationArgs } from "../cm0102-core/db/oldnations";
import { oldNationsApply } from "./oldnationsapply";
import { refitExe } from "./build2";
import { baseYear, DRAFT, SOLVED, exeYearOf, findOriginal, nxExeYear, nxMakeExe, nxSeasonOf, nxStartYear, type Season } from "./game";
import { planPoolPlayers } from "./poolplayers";
import { applyRealPlayers, planRealPlayers, type OldDatabase, type RealReport } from "./realplayers";

const BASE_YEAR = 2001, YEARLY: MoveWhat[] = ["births", "contracts", "careers", "clubcomps", "awards"];
/** World Cups and European Championships are every four years: their winners move by whole cycles, and never into the years after the start */
const cycles = (years: number): number => Math.floor(years / 4) * 4 || 0;
/** not a part of a database: backups, notes about an exe that is not there, saved games */
const NOT_DATA = /^(cm0102db_backup|cm start year backup|cm0102db_writing\.json|cm start year\.json|cm0102db_exe_made\.gz)$/i;
export interface DraftInfo { game: string; source: string; made: string; notes: string[]; /** the season that the dates of the database belong to, when that is not 2001/02 */ base?: number; season?: Season; /** the user wants to start in 2001 all the same */ stay?: boolean }
export function nxDraftInfo(dir: string): DraftInfo | null { try { return JSON.parse(fs.readFileSync(path.join(dir, DRAFT), "utf8")); } catch { return null; } }

function filesOf(root: string, skip: (rel: string) => boolean): { rel: string; size: number }[] {
  const l: { rel: string; size: number }[] = []; const walk = (rel: string) => { for (const e of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) { const r = path.join(rel, e.name); if (skip(r)) continue; if (e.isDirectory()) walk(r); else if (e.isFile()) l.push({ rel: r, size: fs.statSync(path.join(root, r)).size }); } };
  walk(""); return l;
}
function copyFiles(from: string, to: string, l: { rel: string; size: number }[], stage: string, done = 0, total = l.reduce((t, x) => t + x.size, 0)): number {
  for (const x of l) { const p = path.join(to, x.rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.copyFileSync(path.join(from, x.rel), p); fs.chmodSync(p, 0o666); if (fs.statSync(p).size !== x.size) throw new CMError(`${x.rel} was not copied whole`); done += x.size; progress(stage, done, total); }
  return done;
}

/** what can be used as the game (the folder that holds cm0102.exe and Data, or its Data), and what is missing */
export function nxGameCheck(folder: string): { data: string; exe: string; why: string; people: number } {
  const f = path.resolve(folder), isData = fs.existsSync(path.join(f, "index.dat")), data = isData ? f : path.join(f, "Data"), no = (why: string) => ({ data: "", exe: "", why, people: 0 });
  if (!fs.existsSync(path.join(data, "index.dat"))) return no("this folder is not a game of Championship Manager 01/02: it has no Data folder with a database");
  const exe = findOriginal(data); if (!exe) return no("the original cm0102.exe (version 3.9.68) is not in this folder: a new game exe can only be made from that one");
  const j = readJournal(data); if (j) return no(`an earlier write to this database was interrupted - restore the backup ${j.backup} first`);
  try { const db = new Database(data); if (db.problems.length) return no("the database of this folder does not load: " + db.problems.join("; ")); return { data, exe, why: "", people: db.nStaff }; } catch (e: any) { return no("the database of this folder does not load: " + (e?.message ?? e)); }
}
const OLD_GAMES: Record<string, number> = { "CM3 98/99": 1998, "CM 99/00": 1999, "CM 00/01": 2000 };
/** the season that a database of before 2001 begins in: its dates are those of that year already. By the game around it, by its own exe, else by the last year that has the winners of a whole season. 2001: no older season */
export function nxSourceYear(dir: string): number {
  const own = OLD_GAMES[dbInfo(dir).game ?? ""]; if (own) return own;
  const top = path.dirname(path.resolve(dir)), fits = (y: number) => y >= 1950 && y < BASE_YEAR;
  for (const f of fs.readdirSync(top).filter(n => /\.exe$/i.test(n))) { const y = exeYearOf(path.join(top, f)); if (fits(y)) return y; }
  const p = path.join(dir, "club_comp_history.dat"); if (!fs.existsSync(p)) return BASE_YEAR;
  const b = fs.readFileSync(p), n = new Map<number, number>(); for (let i = 0; i + 26 <= b.length; i += 26) { const y = b.readInt16LE(i + 8); n.set(y, (n.get(y) ?? 0) + 1); }
  const last = [...n.keys()].sort((x, y) => y - x).find(y => n.get(y)! >= 20 && n.get(y)! >= (n.get(y - 1) ?? 0) / 2) ?? BASE_YEAR;
  // an update for 2001 can have few winners of 2001 (October 2023, April 2024): people who played in the season 2000/01 say that it starts after it
  if (last === BASE_YEAR - 1) { const f = path.join(dir, "staff_history.dat"), h = fs.existsSync(f) ? fs.readFileSync(f) : Buffer.alloc(0); let played = 0; for (let i = 0; i + 17 <= h.length; i += 17) if (h.readInt16LE(i + 8) === last) played++; if (played > 5000) return BASE_YEAR; }
  return fits(last) ? last : BASE_YEAR;
}
/** The Saturn patches: their exe moves the dates while the game loads, so the people have the dates of 2001 but the winners the real years. The new exe does not move anything: how many years the winners have to go */
export function nxWinnersBy(dir: string): number {
  const p = path.join(dir, "club_comp_history.dat"), top = path.dirname(path.resolve(dir)); if (!fs.existsSync(p) || path.basename(path.resolve(dir)).toLowerCase() !== "data") return 0;
  const b = fs.readFileSync(p); let late = 0; for (let i = 0; i + 26 <= b.length; i += 26) { const y = b.readInt16LE(i + 8); if (y > BASE_YEAR + 1 && y < 2200) late++; } if (late < 100) return 0;
  for (const f of fs.readdirSync(top).filter(n => /\.exe$/i.test(n))) { const y = exeYearOf(path.join(top, f)); if (y > BASE_YEAR) return BASE_YEAR - y; } return 0;
}
/** is this a database that has to be made fit for CM0102 first? */
export function nxSourceCheck(source: string, gameData: string): { dir: string; why: string; missing: number; retro: boolean; report: string[]; year: number; season?: Season } {
  const f = path.resolve(source), dir = fs.existsSync(path.join(f, "index.dat")) ? f : path.join(f, "Data"), no = (why: string) => ({ dir: "", why, missing: 0, retro: false, report: [], year: BASE_YEAR });
  if (!fs.existsSync(path.join(dir, "index.dat"))) return no("this folder has no database: it needs the file index.dat");
  try { const p = adaptPlan(dir, gameData), year = nxSourceYear(dir); return p.blockers.length ? no(p.blockers.join("; ")) : { dir, why: "", missing: p.missing, retro: p.retro, report: p.unresolved.slice(0, 20), year, ...(year === BASE_YEAR ? { season: nxSeasonOf(dir) } : {}) }; } catch (e: any) { return no(String(e?.message ?? e)); }
}

/** CM 65-66 to 84-85: West Germany and the Soviet Union play in the leagues of Germany and Russia (Adapt did that) and have their own names again, which the new
 *  exe looks for. Yugoslavia plays in the league of Croatia, that has only empty clubs then: chosen for a new game it stops (cro_a1..cpp 87) */
function oldNationsOf(dir: string, source: string): string[] {
  const out: string[] = [], db = new Database(dir), clubs = (n: string) => { const i = db.nations.findIndex(x => x === n); let k = 0; for (let c = 0; c < db.nDom; c++) { const o = c * S.CLUB_SIZE; if (db.cbuf.readInt32LE(o + S.C_NATION) !== i) continue; let p = 0; for (let j = 0; j < 50; j++) if (db.cbuf.readInt32LE(o + 215 + 4 * j) >= 0) p++; if (p >= 11) k++; } return k; };
  const list = oldNationChoices(dir).filter(c => c.state === "ready" && (c.key === "west" || c.key === "soviet")).map(c => ({ key: c.key, rename: true } as OldNationArgs));
  if (clubs("Yugoslavia") >= 10 && clubs("Croatia") < 10) {
    // the league place of Croatia: its competitions belong to Yugoslavia or Romania in these databases, and the change of places starts from the nation of CM0102
    const f = path.join(dir, "club_comp.dat"), b = fs.readFileSync(f), cro = db.nations.indexOf("Croatia"); for (let o = 0; o + S.COMP_SIZE <= b.length; o += S.COMP_SIZE) if (/^Croatian /.test(decodeText(b, o + 4, 51))) b.writeInt32LE(cro, o + 93); fs.writeFileSync(f, b);
    list.push({ key: "yugoslavia", rename: true, league: true });
  }
  for (const a of list) oldNationsApply(dir, [a]);
  const names = list.map(a => ({ west: "West Germany (in the leagues of Germany)", soviet: "Soviet Union (in the leagues of Russia)", yugoslavia: "Yugoslavia (in the league of Croatia)" })[a.key]); if (names.length) out.push("OLD NATIONS that play with their own names, which the new game exe looks for: " + names.join(", "));
  // "*East Germany" could not stay in euro.cfg as long as there was a nation "Germany"
  const cfg = path.join(dir, "euro.cfg"), own = path.join(source, "euro.cfg"); if (list.length && fs.existsSync(cfg) && fs.existsSync(own)) {
    const now = new Database(dir), raw = fs.readFileSync(cfg, "latin1"), heads = new Set(raw.split(/\r?\n/).filter(l => l.startsWith("*")).map(l => l.trim().toLowerCase())), t = filterEuroCfg(fs.readFileSync(own, "latin1"), euroNations(now.nbuf, now.cbuf, i => now.nations[i])).text, add: string[] = []; let on = false;
    for (const l of t.split(/\r?\n/)) { if (l.startsWith("*")) on = !heads.has(l.trim().toLowerCase()); if (on) add.push(l); } if (add.length) fs.writeFileSync(cfg, raw.replace(/\s*$/, "\r\n\r\n") + add.join("\r\n").replace(/\s*$/, "\r\n"), "latin1");
  }
  return out;
}

/** CM 65-66, 70-71 and 94-95: there was no such league, so its twelve clubs have nobody, and a new game with the United States stops: the All-Stars want 30 players of them
 *  (usa_mls_all_stars..cpp 476). Then clubs with fewer than eleven get made-up ones. Two clubs
 *  without players among full ones (October 2004) do no harm */
function mlsPlayers(dir: string): string[] {
  const db = new Database(dir), us = db.nations.indexOf("United States"), mls = db.comps.indexOf("American Major League"), names = new Set(REF_MLS_CLUBS.map(n => n.toLowerCase())), specs: { nation: number; club: number; count: number }[] = []; let all = 0; if (us < 0) return [];
  for (let c = 0; c < db.nDom; c++) if (names.has(db.clubNames[c].trim().toLowerCase()) || (mls >= 0 && db.cbuf.readInt32LE(c * S.CLUB_SIZE + S.C_DIV) === mls)) { let n = 0; for (let j = 0; j < 50; j++) if (db.cbuf.readInt32LE(c * S.CLUB_SIZE + 215 + 4 * j) >= 0) n++; all += n; if (n < 11) specs.push({ nation: us, club: c, count: 18 - n }); }
  if (!specs.length || all >= 120) return []; const k = addYouth(db, specs, 7).length; db.save(false); return [`AMERICAN MAJOR LEAGUE: ${k} made-up players for ${specs.length} clubs that had no team, because the game needs them for the All-Stars`];
}

/** a new draft. source: another database than that of the game; it is made fit for CM0102 on the way */
export function nxDraftNew(root: string, a: { game: string; source?: string }): { dir: string; notes: string[] } {
  const g = nxGameCheck(a.game); if (g.why) throw new CMError(g.why);
  const d = new Date(), z = (n: number) => String(n).padStart(2, "0"), name = `Draft ${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}-${z(d.getMinutes())}-${z(d.getSeconds())}`, top = path.join(root, name), data = path.join(top, "Data"), notes: string[] = [];
  const other = a.source && path.resolve(a.source).toLowerCase() !== g.data.toLowerCase(), n = other ? 3 : 2;
  let base = BASE_YEAR, retro = false, from = "";
  try {
    // the names and exe changes that wait in the game's own database come along; an exe that was made for it stays there
    copyFiles(g.data, data, filesOf(g.data, r => NOT_DATA.test(path.basename(r)) || (other ? r === NAMES_FILE : false) || r === EXE_FILE || r === DRAFT || r === SOLVED), `1/${n} Copy The Database`);
    fs.copyFileSync(g.exe, path.join(top, "cm0102.exe")); fs.chmodSync(path.join(top, "cm0102.exe"), 0o666);
    if (other) {
      progress(`2/${n} Adapt The Database To CM0102`, 0, 0, true); const s = nxSourceCheck(a.source!, g.data); if (s.why) throw new CMError(s.why);
      const tmp = path.join(top, "adapt"), r = adaptApply(s.dir, tmp, {}, { gameData: g.data, playOld: true, full: true, text: true, moveClubs: true, fillLeagues: !s.retro && s.year < BASE_YEAR, startYear: s.year < BASE_YEAR ? s.year : undefined, winnersBy: nxWinnersBy(s.dir) }); base = s.year; retro = s.retro; from = s.dir;
      // CM 98/99, 99/00 and 00/01 have fonts, pictures and match files of their own game: only their database comes along
      const old = !!OLD_GAMES[dbInfo(s.dir).game ?? ""];
      for (const f of fs.readdirSync(r.dataDir)) { if (old && !/\.dat$|^(euro|player_setup)\.cfg$/i.test(f)) continue; const p = path.join(r.dataDir, f); if (fs.statSync(p).isFile()) { fs.copyFileSync(p, path.join(data, f)); fs.chmodSync(path.join(data, f), 0o666); } }
      fs.rmSync(tmp, { recursive: true, force: true }); notes.push(...r.report);
    }
    progress(`${n}/${n} Read The Draft`, 0, 0, true); const db = new Database(data); if (db.problems.length) throw new CMError("the draft does not load: " + db.problems.join("; "));
    writeExeInfo(data, { exe: "", base: path.join(top, "cm0102.exe"), made: null });
    fs.writeFileSync(path.join(data, DRAFT), JSON.stringify({ game: path.dirname(g.data), source: other ? path.resolve(a.source!) : "", made: d.toISOString(), notes, ...(base !== BASE_YEAR ? { base } : {}), ...(other && base === BASE_YEAR ? { season: nxSeasonOf(from) } : {}) } as DraftInfo, null, 1));
    if (base !== BASE_YEAR) nxSetYear(data, { year: base, move: true });   // the dates of an older season stay, the exe gets its year
    if (retro) notes.push(...oldNationsOf(data, from));
    if (other) notes.push(...mlsPlayers(data));
    // the exe of the game has another start year already: the draft starts from that year, and its dates agree with it
    const y = other ? null : nxExeYear(g.data); if (y && !readPatches(data).some(p => p.year)) { if (y.loadsDates) nxSetYear(data, { year: y.year, move: true }); else nxStartYear(data, y.year); } return { dir: data, notes };
  } catch (e) { fs.rmSync(top, { recursive: true, force: true }); throw e; }
}
/** the drafts that are there, the newest first */
export function nxDrafts(root: string): { dir: string; made: string; game: string; last: string }[] {
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root).map(n => path.join(root, n, "Data")).filter(d => fs.existsSync(path.join(d, "index.dat"))).map(d => ({ d, i: nxDraftInfo(d) })).filter(x => x.i).map(({ d, i }) => ({ dir: d, made: i!.made, game: i!.game, last: edLog(d, 1)[0]?.summary ?? "" })).sort((a, b) => (a.made < b.made ? 1 : -1));
}
/** only a folder that is a draft, inside the folder of the drafts */
export function nxDraftDelete(root: string, dir: string): void {
  const top = path.dirname(path.resolve(dir)); if (path.dirname(top).toLowerCase() !== path.resolve(root).toLowerCase() || !nxDraftInfo(dir)) throw new CMError("this is not a draft"); fs.rmSync(top, { recursive: true, force: true });
}

/** the season of the people in this draft. It is looked up once and written down: real players from the pool would change the answer */
export function nxSeason(dir: string): Season & { stay: boolean } {
  const i = nxDraftInfo(dir), none = { real: 0, people: 0, unknown: false, stay: false } as Season & { stay: boolean }; if (!i || baseYear(dir) !== BASE_YEAR || readPatches(dir).some(p => /^time-machine/.test(p.id))) return none;
  if (!i.season) { i.season = nxSeasonOf(dir, moved(dir)); fs.writeFileSync(path.join(dir, DRAFT), JSON.stringify(i, null, 1)); } return { ...i.season, stay: !!i.stay };
}
/** the user keeps 2001 (or takes that back): then no step recommends the other year */
export function nxSeasonStay(dir: string, stay: boolean): void { const i = nxDraftInfo(dir); if (!i) throw new CMError("this is not a draft"); i.stay = stay; fs.writeFileSync(path.join(dir, DRAFT), JSON.stringify(i, null, 1)); }

/** World Cups that were played: they show by how many years the winners of the national teams stand before their real years, which are not always those of the people */
const WORLD_CUPS: { [year: number]: string } = { 1970: "Brazil", 1974: "Germany", 1978: "Argentina", 1982: "Italy", 1986: "Argentina", 1990: "Germany", 1994: "Brazil", 1998: "France", 2002: "Brazil", 2006: "Italy", 2010: "Spain", 2014: "Germany", 2018: "France", 2022: "Argentina" };
/** the years from the winners in the database to the real ones, null: they do not fit. near: about how many it must be */
export function worldCupShift(dir: string, near: number): number | null {
  const db = new Database(dir), read = (f: string) => { const p = path.join(dir, f); return fs.existsSync(p) ? fs.readFileSync(p) : Buffer.alloc(0); }, t = read("nation_comp.dat"), h = read("nation_comp_history.dat"); let cup = -1; for (let i = 0; (i + 1) * S.COMP_SIZE <= t.length; i++) if (/^(FIFA )?World Cup$/i.test(decodeText(t, i * S.COMP_SIZE + 4, 51).trim())) cup = db.comps.length + i;
  const rows: [number, string][] = []; for (let o = 0; o + 26 <= h.length; o += 26) if (cup >= 0 && h.readInt32LE(o + 4) === cup) rows.push([h.readInt16LE(o + 8), db.clubName(h.readInt32LE(o + 10)).replace(/^(East|West) /, "")]);
  const last = rows.sort((a, b) => b[0] - a[0]).slice(0, 4); if (last.length < 3) return null;
  for (const d of [0, 1, -1, 2, -2, 3, -3]) if (last.every(([y, n]) => WORLD_CUPS[y + near + d] === n)) return near + d; return null;
}

const moved = (dir: string): number => Number((readPatches(dir).find(p => p.id === "start-year")?.data as any)?.moved ?? 0);
/** how many years the dates go for a start in this year. The dates of two databases are not the whole way behind their season */
const yearsFor = (s: Season, base: number, year: number): number => year - base - (s.real && s.dates !== undefined ? s.real - base - s.dates : 0);
/** the start year, and (move) all dates of the database with it, so that everybody is as old as he was */
export function nxSetYear(dir: string, a: { year: number; move: boolean }): { year: number; notes: string[] } {
  const base = baseYear(dir), was = moved(dir), sea = a.move && a.year !== base ? nxSeason(dir) : null, to = sea ? yearsFor(sea, base, a.year) : 0, notes: string[] = [], home = !!sea && sea.real === a.year, hadCups = cupsMoved(dir) ?? cycles(was); nxStartYear(dir, a.year);
  // the winners of the national teams go by whole cycles of four years; in the season that the database is of they go to their real years
  const left = home ? worldCupShift(dir, to - hadCups) : null, cups = left === null ? cycles(to) : hadCups + left;
  if (to !== was) { progress("apply", 0, 0, true); const real = home ? realContracts(dir, a.year, was) : null, r = moveDates(dir, { years: to - was, what: YEARLY, scope: "all" } as any); notes.push(...r.notes); if (real) notes.push(...real()); }
  if (cups !== hadCups) moveDates(dir, { years: cups - hadCups, what: ["nationcomps"], scope: "all" } as any);
  // a database of another season keeps the line for 2001 too: it remembers how far the dates went
  const p = readPatches(dir).find(x => x.id === "start-year") ?? (base !== BASE_YEAR ? { id: "start-year", year: a.year, note: `Start year ${a.year}/${String((a.year + 1) % 100).padStart(2, "0")}`, bytes: [] } : null); if (p) setExePatch(dir, "start-year", { ...p, data: { moved: to, ...(cups !== cycles(to) ? { cups } : {}), ...(base !== BASE_YEAR ? { base } : {}) } }); useNames(dir); return { year: a.year, notes };
}
/** how far the winners of the national teams went, when that is not a number of whole cycles */
const cupsMoved = (dir: string): number | undefined => (readPatches(dir).find(p => p.id === "start-year")?.data as any)?.cups;
/** Some contracts of an update have their real years already (Saturn v8: until 2019 to 2023, in a database of 2001). They stay when the other dates go to the real season; the game takes no contract that ends later than nine years after its start */
function realContracts(dir: string, year: number, was: number): (() => string[]) | null {
  const db = new Database(dir), late = BASE_YEAR + was + 10, keep: [number, number, number][] = [], E = S.S_EXPIRY + 2, J = S.S_JOINED + 2;
  for (let s = 0; s < db.nStaff; s++) { const o = s * db.L.size, y = db.sbuf.readInt16LE(o + E), j = db.sbuf.readInt16LE(o + J); if (y > late && y >= year && y <= year + 12) keep.push([s, Math.min(y, year + 9), j > BASE_YEAR + was + 1 && j <= y ? j : 0]); }
  return keep.length ? () => { const now = new Database(dir); for (const [s, y, j] of keep) { const o = s * now.L.size; now.sbuf.writeInt16LE(y, o + E); if (j) now.sbuf.writeInt16LE(j, o + J); } now.dirty.add("staff.dat"); now.save(); return [`${keep.length} contracts had their real years already and stay.`]; } : null;
}
export function nxYearPreview(dir: string, a: { year: number; move: boolean }): string[] { const base = baseYear(dir), to = a.move && a.year !== base ? yearsFor(nxSeason(dir), base, a.year) : 0, by = to - moved(dir); return by ? previewMoveDates(dir, { years: by, what: YEARLY, scope: "all" } as any).warnings : []; }

/** Real players and staff of the season that this database starts in, from the pool or from old databases of the user (Time Machine does it by itself for its seasons) */
export function nxPeopleOfYear(dir: string, a: { pool?: string; players?: OldDatabase[]; /** only for these clubs: everybody who is in the database stays where he is */ clubs?: number[] }): { report: RealReport; notes: string[] } {
  const patches = readPatches(dir), year = patches.find(p => p.year)?.year ?? BASE_YEAR; if (patches.some(p => /^time-machine/.test(p.id))) throw new CMError("the Time Machine has put the people of the season in the clubs already");
  // the people of the original database are known by name and year of birth: with moved dates that is looked up in a copy with the dates of before
  const by = moved(dir); let look = dir, tmp = "";
  try {
    if (by) { tmp = look = fs.mkdtempSync(path.join(os.tmpdir(), "cm-database-builder-")); for (const f of fs.readdirSync(dir)) if (/\.(dat|cfg)$/i.test(f) || f === NAMES_FILE) fs.copyFileSync(path.join(dir, f), path.join(tmp, f)); moveDates(tmp, { years: -by, what: ["births", "contracts", "careers"], scope: "all" }); }
    const only = a.clubs ? new Set(a.clubs) : null, plan = a.pool ? planPoolPlayers(look, a.pool, year) : planRealPlayers(look, a.players ?? [], year);
    try {
      if (only) {
        // the staff of a club comes only when the club has none; somebody whom the database has already does not come again
        const db = new Database(dir), has = new Set<number>(), known = new Set<string>(), name = (k: string) => k.split("|")[0], born = (k: string) => Number(k.split("|")[1]) || 0; for (const k of plan.read.origin) if (k) for (const d of [-1, 0, 1]) known.add(`${name(k)}|${born(k) + d}`);
        for (let s = 0; s < db.nStaff; s++) { const o = db.so(s), j = db.sbuf.readInt8(o + S.S_JOB_CLUB); if (j >= 1 && j <= 10) has.add(db.sbuf.readInt32LE(o + S.S_CLUB)); }
        plan.free = []; const l = plan.entries.map(e => (only.has(e.club) ? e : e.other !== undefined && only.has(e.other) ? { ...e, club: e.other } : null)).filter((e): e is NonNullable<typeof e> => !!e && ((e.job ?? 11) >= 11 || !has.has(e.club))); plan.read.ready(new Set(l.map(e => e.pid)));
        plan.entries = l.filter(e => { const k = plan.read.key(e.pid); return born(k) > 0 && !known.has(k); }).map(e => ({ ...e, other: undefined }));
        const none = { players: 0, free: 0, careers: 0, estimates: 0, clubs: 0, removed: 0, renamed: 0, divisions: [], sources: [], leftOut: 0, ages: 0 } as RealReport; if (!plan.entries.length) return { report: none, notes: ["The pool has nobody for these clubs in this season."] };
      }
      if (!plan.entries.length) throw new CMError(`nobody in this source is known for the season ${year}`);
      const db = new Database(dir), leagues = new Set<number>(); for (let c = 0; c < db.nDom; c++) { const v = db.cbuf.readInt32LE(c * S.CLUB_SIZE + S.C_DIV); if (v >= 0) leagues.add(v); }
      const r = applyRealPlayers(dir, plan, { leagues, nations: new Map(), added: new Map(), seed: year, keepAll: !!only }); return { report: r, notes: [`${r.players} real players are in ${r.clubs} clubs.`, ...(r.staff ? [`${r.staff.managers} real managers and ${r.staff.others} other real staff have the jobs of that season.`] : []), ...(r.free ? [`${r.free} real players are free: they were active, but no source knows their club or it is not in the database.`] : [])] };
    } finally { plan.read.close(); }
  } finally { if (tmp) fs.rmSync(tmp, { recursive: true, force: true }); useNames(dir); }
}

/** the same for some clubs only, see solve.ts */
export const nxPeopleOfClubs = (dir: string, a: { pool: string; clubs: number[] }): { report: RealReport; notes: string[] } => nxPeopleOfYear(dir, a);

export interface Found { id: string; title: string; info: string; count: number; examples: string[]; fix: string; /** what the repair does */ fixText: string }
export interface Preflight { errors: Found[]; warnings: Found[] }
/** the check before a game is made: errors stop it, warnings are shown */
export function nxPreflight(dir: string): Preflight {
  useNames(dir); progress("check", 0, 0, true); const l = edValidate(dir).filter(c => c.count > 0), euro = edLoadChecks(dir).euro, out: Preflight = { errors: [], warnings: [] };
  if (euro.length) out.errors.push({ id: "euro", title: "euro.cfg", info: "", count: euro.length, examples: euro.slice(0, 25), fix: "", fixText: "" });
  for (const c of l) { const f = { id: c.id, title: c.title, info: c.info, count: c.count, examples: c.examples.slice(0, 25), fix: c.fix ? c.id : "", fixText: c.fix ?? "" }; if (c.level === "stop") out.errors.push(f); else if (c.level === "warn") out.warnings.push(f); }
  const has = new Set(fs.readdirSync(dir).map(f => f.toLowerCase())), lost = ["language.ldb", "eng.lng", "events_eng.cfg", "euro.cfg"].filter(f => !has.has(f));
  if (lost.length) out.warnings.unshift({ id: "nx_files", title: "Files Of The Game That Are Not In Data", info: "Without language.ldb the game stops with \"Langlib..cpp 479\". Copy these files from the Data folder of a complete game.", count: lost.length, examples: lost, fix: "", fixText: "" });
  return out;
}

export interface BuildReport { dir: string; folder: string; exe: string; files: number; bytes: number; people: number; players: number; clubs: number; nations: number; changes: string[]; carried: string[]; lost: string[]; warnings: number; dry: boolean }
/** the new game. dry: everything is done in the temporary folder and thrown away again; only the report stays */
export function nxBuild(dir: string, a: { out: string; exe: string; dry?: boolean }): BuildReport {
  const info = nxDraftInfo(dir); if (!info) throw new CMError("this is not a draft: open it on the page Create A Game"); const j = readJournal(dir); if (j) throw new CMError(`an earlier write to this database was interrupted - restore the backup ${j.backup} first`);
  const game = info.game, out = path.resolve(a.out || "."), low = (s: string) => s.toLowerCase(), n = 5;
  if (!a.dry) {
    if (!a.out) throw new CMError("choose the folder for the new game");
    if (low(out) === low(game) || low(out).startsWith(low(game) + path.sep)) throw new CMError("the new folder cannot be inside the game folder");
    if (fs.existsSync(out) && fs.readdirSync(out).length) throw new CMError(`${out} is not empty: choose a new or empty folder`);
    if (!fs.existsSync(path.join(game, "Data"))) throw new CMError(`the game folder is not there any more: ${game}`);
  }
  refitExe(dir); progress(`1/${n} Check The Database`, 0, 0, true); const pre = nxPreflight(dir); if (pre.errors.length) throw new CMError(`the database has ${pre.errors.length} problems that stop the game: fix them first`);
  const stage = a.dry ? fs.mkdtempSync(path.join(os.tmpdir(), "cm-database-builder-dry-")) : out + ".new-part", data = path.join(stage, "Data");
  if (!a.dry && fs.existsSync(stage)) { if (!fs.existsSync(path.join(stage, ".unfinished"))) throw new CMError(`${stage} is there already: delete it or choose another folder`); fs.rmSync(stage, { recursive: true, force: true }); }   // left by a build that was cut off
  try {
    fs.mkdirSync(stage, { recursive: true }); fs.writeFileSync(path.join(stage, ".unfinished"), "");
    // ---- the files of the game without its database, then the draft
    const inData = (r: string) => /^data([\\/]|$)/i.test(r), mine = filesOf(dir, r => NOT_DATA.test(path.basename(r)) || r === EXE_FILE || r === DRAFT || r === SOLVED), rest = a.dry ? [] : filesOf(game, r => inData(r) || /^game\.cfg$/i.test(r) || /\.(sav|tmp)$/i.test(r) || /\.(bak)$|\.patch-manager\.json$/i.test(r)), total = [...mine, ...rest].reduce((t, x) => t + x.size, 0), stepName = `2/${n} Copy The Game`;
    copyFiles(dir, data, mine, stepName, copyFiles(game, stage, rest, stepName, 0, total), total);
    fs.copyFileSync(path.join(path.dirname(dir), "cm0102.exe"), path.join(stage, "cm0102.exe"));
    // ---- the exe
    progress(`3/${n} Make The Game Exe`, 0, 0, true); writeExeInfo(data, { exe: "", base: path.join(stage, "cm0102.exe"), made: null }); useNames(data); const e = nxMakeExe(data, a.exe, path.join(stage, "cm0102.exe"), true), exe = path.basename(e.file);
    // ---- read back
    progress(`4/${n} Read Everything Back`, 0, 0, true); const db = new Database(data); if (db.problems.length) throw new CMError("the new database does not load: " + db.problems.join("; ")); if (namesStatus(data).pending) throw new CMError("the new exe does not hold every change");
    for (const x of mine) if (!fs.readFileSync(path.join(dir, x.rel)).equals(fs.readFileSync(path.join(data, x.rel)))) throw new CMError(`${x.rel} is not the same in the new game`);
    const names = edLog(dir, 100000).reverse(), undone = new Set<string>(); const changes: string[] = []; for (const l of names) { if (l.undoes) undone.add(l.undoes); else if ((l as any).redoes) undone.delete((l as any).redoes); } for (const l of names) if (l.id && !undone.has(l.id) && !l.undoes && !(l as any).redoes) changes.push(l.summary);
    const r: BuildReport = { dir: path.join(out, "Data"), folder: out, exe, files: mine.length + rest.length + 1, bytes: total, people: db.nStaff, players: db.nPl, clubs: db.nDom, nations: db.nations.length, changes, carried: e.carried, lost: e.lost, warnings: pre.warnings.length, dry: !!a.dry };
    progress(`5/${n} Finish`, 0, 0, true);
    if (a.dry) return r;
    writeExeInfo(data, { ...readExeInfo(data), base: path.join(out, "cm0102.exe") }); fs.rmSync(path.join(stage, ".unfinished"), { force: true });
    fs.writeFileSync(path.join(stage, "CM Database Builder Report.txt"), ["CM Database Builder", new Date().toString(), "", `Made from: ${game}`, info.source ? `Database: ${info.source}` : "", `Start the game with: ${exe}`, `People: ${r.people}, clubs: ${r.clubs}, nations: ${r.nations}`, "", "Changes:", ...(changes.length ? changes.map(c => "- " + c) : ["- none"])].filter((x, i, l) => x || l[i - 1]).join("\r\n") + "\r\n", "utf8");
    if (fs.existsSync(out)) fs.rmdirSync(out);
    for (let i = 0; ; i++) { try { fs.renameSync(stage, out); break; } catch (x: any) { if (i >= 25) throw new CMError(`the new folder could not get its name (${x?.code ?? x?.message}): close every program that looks into it and try again`); const end = Date.now() + 200; while (Date.now() < end) { /* another program (a virus scanner) looks at the new files */ } } }
    return r;
  } finally { if (fs.existsSync(stage)) fs.rmSync(stage, { recursive: true, force: true }); useNames(dir); }
}
