// The ways out of every problem that the check finds, one of them recommended, and the button that does all the recommended ones in one go (one Undo).
// Nothing here is a check of its own except the clubs without players: the problems come from the check before a game is made (draft.ts).
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { CMError } from "../cm0102-core/db/binary";
import { adaptApply } from "../cm0102-core/db/adapt";
import { Database } from "../cm0102-core/db/database";
import { edLoadChecks } from "./loadapi";
import { decodeText, encodeText } from "../cm0102-core/db/text";
import { addYouth, clubsWithRoom, FILL_TO, staffByNation, NO_VIRTUAL_ABOVE } from "../cm0102-core/db/fixers";
import { progress } from "../cm0102-core/db/progress";
import { edValidateFix } from "../cm0102-core/db/validate";
import * as S from "../cm0102-core/db/schema";
import { leagueTable } from "./lists";
import { fillClubs } from "./people";
import { namesStatus, readPatches, useNames } from "./names";
import { SOLVED } from "./game";
import { nxDraftInfo, nxPeopleOfClubs, nxPreflight, type Found } from "./draft";

const CLUB = S.CLUB_SIZE, NATION = S.NATION_SIZE, N_CONT = 113, N_REP = 142;
/** fix: the repair of the check. complete: what CM0102 needs comes from the game's own database. set: the smallest change that ends it. pool, made: people for the clubs. copy: files of the game. leave: nothing. hand: only the user can do it */
export type Way = "fix" | "complete" | "set" | "pool" | "made" | "copy" | "leave" | "hand";
export interface Solution { id: Way; label: string; text: string }
export interface Problem extends Omit<Found, "fix" | "fixText"> { level: "stop" | "warn" | "tip"; options: Solution[]; recommended: Way; /** the page of Edit Database where it is changed by hand */ tab: string }
export interface Solved { problems: Problem[]; /** how many of them the recommended ways end without the user */ auto: number; /** more would have a way out with the folder of the game */ needsGame: boolean }

const COMPLETE = new Set(["game_keys", "nat_teams", "bra_states", "mls_clubs", "japan_cup", "irish_size", "leinster_cup", "zone_nations", "division_size", "hist_key", "nation_no_clubs"]);
const SET: { [id: string]: [string, string] } = {
  nation_rep: ["Change The Number A Little", "A reputation such as 6400 becomes 6420. Nobody sees a difference in the game."],
  fa_cup_conf: ["Move The Weakest Clubs Down", "The clubs of the lowest reputation leave the Conference until it has 22."],
  euro_nations_max: ["Take Out Nations Without Clubs", "European nations without a club lose their continent until 60 are left."],
  senior_short: ["Add Players", "Young players of these nations go to their clubs, until the national team can be filled."],
  nick_long: ["Make The Names Shorter", "The names are cut at the last word that fits."],
};
const TABS: { [id: string]: string } = { nick_long: "staff", duplicates: "staff", senior_short: "staff", nation_rep: "nation", euro_nations_max: "nation", nation_no_clubs: "nation", nat_teams: "nation" };
const LEAVE: { [id: string]: string } = {
  nation_no_clubs: "The game starts. Do not choose these nations when you start a new game.",
  clubs_empty: "The game makes up players for them when a new game starts.",
};
/** a draft can take what it lacks from the database of its game, any other database from the game that the user chose: not when the exe looks for other names or the leagues were changed */
function canComplete(dir: string, game = ""): string { const i = nxDraftInfo(dir), data = i ? path.join(i.game, "Data") : game; if (!i && data && path.resolve(data).toLowerCase() === path.resolve(dir).toLowerCase()) return ""; if (!data || !fs.existsSync(path.join(data, "index.dat")) || namesStatus(dir).renames.length) return ""; return readPatches(dir).some(p => p.id !== "start-year") ? "" : data; }
const filesToCopy = (dir: string, l: string[]): string[] => { const i = nxDraftInfo(dir); return i ? l.filter(f => fs.existsSync(path.join(i.game, "Data", f))) : []; };

/** what a way could not end (clubs that the pool does not know, dates that stay): the same way is not recommended again for that many */
export function nxTried(dir: string): { [id: string]: number } { try { return JSON.parse(fs.readFileSync(path.join(dir, SOLVED), "utf8")); } catch { return {}; } }
function emptyClubs(dir: string): { ids: number[]; text: string[]; divisions: string[]; total: number } {
  const db = new Database(dir), table = leagueTable(dir).filter(r => r.need > 0 && (r.empty || r.short) && !/administrative|university/i.test(r.name)), of = new Map(table.map(r => [r.id, r])), n = new Int32Array(db.nDom), ids: number[] = [];
  for (let s = 0; s < db.nStaff; s++) { const o = db.so(s), c = db.sbuf.readInt32LE(o + S.S_CLUB); if (c >= 0 && c < db.nDom && db.po(s) >= 0 && db.sbuf.readInt8(o + S.S_JOB_CLUB) >= S.JOB_PLAYER) n[c]++; }
  for (let c = 0; c < db.nDom; c++) if (n[c] < 11 && of.has(db.cbuf.readInt32LE(c * CLUB + S.C_DIV))) ids.push(c);
  return { ids, text: table.map(r => `${r.name}: ${r.empty + r.short}`), divisions: table.map(r => r.name), total: table.reduce((t, r) => t + r.empty + r.short, 0) };
}

/** every problem with its ways out */
export function nxProblems(dir: string, a: { pool?: string; game?: string } = {}): Solved {
  const pre = nxPreflight(dir), pre0 = [...pre.errors, ...pre.warnings], tried = nxTried(dir), from = !nxDraftInfo(dir) && pre0.some(c => /_exe$/.test(c.id)) ? "" : canComplete(dir, a.game), problems: Problem[] = [], pool = !!a.pool && fs.existsSync(a.pool);
  for (const [level, l] of [["stop", pre.errors], ["warn", pre.warnings]] as ["stop" | "warn", Found[]][]) for (const c of l) {
    const o: Solution[] = []; let rec: Way = "hand"; const fixText = c.id === "euro" ? "Remove those headers" : c.fixText;
    if (c.fix || c.id === "euro") o.push({ id: "fix", label: "Repair", text: fixText });
    if (SET[c.id]) o.push({ id: "set", label: SET[c.id][0], text: SET[c.id][1] });
    if (from && COMPLETE.has(c.id.replace(/_exe$/, ""))) o.push({ id: "complete", label: "Complete From CM 01/02", text: "What the game needs and this database lacks is added from the database of your game. What is there stays." });
    if (c.id === "nx_files" && filesToCopy(dir, c.examples).length) o.push({ id: "copy", label: "Copy From The Game", text: "The files come from the Data folder of your game." });
    if (o.length) rec = o[0].id;
    if (level === "warn") { o.push({ id: "leave", label: "Leave It", text: LEAVE[c.id] ?? "The game starts with it." }); if (rec === "hand" || c.id === "nation_no_clubs" || (tried[c.id] ?? 0) >= c.count) rec = "leave"; }
    if (!o.some(x => x.id === "fix")) o.push({ id: "hand", label: "Change It Yourself", text: "Edit Database shows the records. The text above says what the game wants." });
    const { fix, fixText: _t, ...rest } = c; problems.push({ ...rest, level, options: o, recommended: rec, tab: TABS[c.id] ?? "clubs" });
  }
  const e = emptyClubs(dir); if (e.ids.length) problems.push({ id: "clubs_empty", level: "tip", title: "Clubs of the leagues without players", info: "These clubs have fewer than 11 players. The game starts with them: it makes up players for the clubs that have none. With the pool they get the real players and staff of the season.", count: e.ids.length, examples: e.text.slice(0, 25), tab: "clubs",
    options: [{ id: "pool", label: "Fill From The Pool", text: "Real players and staff of the season, only for these clubs. Nobody who is in the database moves." }, { id: "made", label: "Make Up Players", text: "Every one of these clubs gets 24 made-up players and staff, by its reputation." }, { id: "leave", label: "Leave It", text: LEAVE.clubs_empty }], recommended: pool && (tried.clubs_empty ?? 0) < e.ids.length ? "pool" : "leave" });
  return { problems, auto: problems.filter(p => p.recommended !== "leave" && p.recommended !== "hand").length, needsGame: !nxDraftInfo(dir) && !a.game && !from && !pre0.some(c => /_exe$/.test(c.id)) && pre.errors.some(c => COMPLETE.has(c.id) && !c.fix) };
}

// ---------------------------------------------------------------- the ways
const stamp = (dir: string): string => { const d = new Date(), z = (n: number) => String(n).padStart(2, "0"), s = `${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}_${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}`, root = path.join(dir, "cm0102db_backup"); let b = path.join(root, s); for (let i = 1; fs.existsSync(b); i++) b = path.join(root, `${s}_${i}`); fs.mkdirSync(b, { recursive: true }); return b; };
/** the files of another folder take the place of those here; what was here goes to a backup first */
function takeFiles(dir: string, from: string, files: string[]): number {
  const l = files.filter(f => { const a = path.join(from, f), b = path.join(dir, f); return fs.statSync(a).isFile() && !(fs.existsSync(b) && fs.readFileSync(a).equals(fs.readFileSync(b))); }); if (!l.length) return 0; const had = l.filter(f => fs.existsSync(path.join(dir, f)));
  if (had.length) { const b = stamp(dir); for (const f of had) fs.copyFileSync(path.join(dir, f), path.join(b, f)); }
  for (const f of l) { const p = path.join(dir, f), t = p + ".tmp"; fs.copyFileSync(path.join(from, f), t); fs.chmodSync(t, 0o666); fs.renameSync(t, p); } return l.length;
}
function complete(dir: string, game?: string): string[] {
  const data = canComplete(dir, game); if (!data) throw new CMError("the database of the game is not there, or the names or leagues of this database were changed"); const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cm-database-builder-"));
  try {
    const r = adaptApply(dir, path.join(tmp, "out"), {}, { gameData: data, full: true, text: true, moveClubs: true, fillLeagues: true }), db = new Database(r.dataDir); if (db.problems.length) throw new CMError("verification failed: " + db.problems.join("; "));
    const n = takeFiles(dir, r.dataDir, fs.readdirSync(r.dataDir).filter(f => /\.dat$|^(euro|player_setup)\.cfg$/i.test(f))); useNames(dir);
    return n ? [`Completed from CM 01/02: ${r.added.comps} competitions, ${r.renamed} names, ${r.fillers} clubs added, ${r.moved} clubs moved.`] : [];
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
function smallChanges(dir: string, ids: string[]): string[] {
  const db = new Database(dir), notes: string[] = [], staff = staffByNation(db); let clubs = 0, nations = 0;
  if (ids.includes("nation_rep")) { let n = 0; for (let i = 0; i < db.nations.length; i++) { const o = i * NATION + N_REP, r = db.nbuf.readInt16LE(o); if (r !== 0 && (r & 0xff) === 0 && staff[i]) { db.nbuf.writeInt16LE(r + (r > 9900 ? -20 : 20), o); n++; } } nations += n; if (n) notes.push(`${n} nations have a reputation that the game can read.`); }
  if (ids.includes("euro_nations_max")) {
    const cb = fs.readFileSync(path.join(dir, "continent.dat")); let eu = -1; for (let i = 0; (i + 1) * 198 <= cb.length; i++) if (decodeText(cb, i * 198 + 4, 51).trim().toLowerCase() === "europe") eu = i;
    const used = new Set<number>(); for (let c = 0; c < db.nDom; c++) if (db.cbuf.readInt32LE(c * CLUB + S.C_DIV) >= 0) used.add(db.cbuf.readInt32LE(c * CLUB + S.C_NATION));
    const l: number[] = []; for (let i = 0; i < db.nations.length; i++) if (eu >= 0 && db.nbuf.readInt32LE(i * NATION + N_CONT) === eu) l.push(i); const out = l.filter(i => !used.has(i)).sort((a, b) => staff[a] - staff[b]).slice(0, Math.max(0, l.length - 60));
    for (const i of out) db.nbuf.writeInt32LE(-1, i * NATION + N_CONT); nations += out.length; if (out.length) notes.push(`${out.length} nations without clubs left Europe: ${out.map(i => db.nations[i]).join(", ")}.`);
  }
  if (ids.includes("fa_cup_conf")) {
    const conf = db.comps.findIndex(n => n.trim().toLowerCase() === "english conference"), l: number[] = [], low = new Map<number, number>(); let eng = -1;
    for (let c = 0; c < db.nDom; c++) if (conf >= 0 && db.cbuf.readInt32LE(c * CLUB + S.C_DIV) === conf) { l.push(c); eng = db.cbuf.readInt32LE(c * CLUB + S.C_NATION); }
    for (let c = 0; c < db.nDom; c++) { const d = db.cbuf.readInt32LE(c * CLUB + S.C_DIV); if (eng >= 0 && d >= 0 && db.cbuf.readInt32LE(c * CLUB + S.C_NATION) === eng && !/premier division$|(first|second|third) division$|conference$/i.test((db.comps[d] ?? "").replace(/^english /i, ""))) low.set(d, (low.get(d) ?? 0) + 1); }
    const to = [...low].sort((a, b) => b[1] - a[1])[0]?.[0] ?? -1, out = l.sort((a, b) => db.cbuf.readInt16LE(a * CLUB + S.C_REP) - db.cbuf.readInt16LE(b * CLUB + S.C_REP)).slice(0, Math.max(0, l.length - 22));
    for (const c of out) db.cbuf.writeInt32LE(to, c * CLUB + S.C_DIV); clubs += out.length; if (out.length) notes.push(`${out.length} clubs left the Conference: ${out.map(c => db.clubNames[c]).join(", ")}.`);
  }
  if (ids.includes("nick_long")) { const b = db.names.common; let n = 0; for (let i = 0; i + S.NAME_SIZE <= b.length; i += S.NAME_SIZE) { const t = decodeText(b, i, 51); if (t.length <= 31) continue; const cut = t.slice(0, 31), at = cut.lastIndexOf(" "); encodeText((t[31] === " " || at < 8 ? cut : cut.slice(0, at)).trim(), 51).copy(b, i); n++; } if (n) { db.dirty.add("common_names.dat"); notes.push(`${n} names are shorter.`); } }
  if (clubs) db.dirty.add("club.dat"); if (nations) db.dirty.add("nation.dat");
  if (ids.includes("senior_short")) {
    const pl = new Int32Array(db.nations.length); for (let s = 0; s < db.nStaff; s++) { const o = db.so(s), n = db.sbuf.readInt32LE(o + S.S_NATION1), j = db.sbuf.readInt8(o + S.S_JOB_CLUB); if (n >= 0 && n < pl.length && db.po(s) >= 0 && j !== 16 && j !== 17) pl[n]++; }
    const specs: { nation: number; club: number; count: number }[] = []; let left = 0; for (let n = 0; n < pl.length; n++) if (staff[n] > NO_VIRTUAL_ABOVE && pl[n] < FILL_TO) { let need = FILL_TO - pl[n]; for (const r of clubsWithRoom(db, n, need)) { const k = Math.min(need, r.room); if (k > 0) { specs.push({ nation: n, club: r.club, count: k }); need -= k; } if (!need) break; } left += need; }
    if (specs.length) { const k = addYouth(db, specs).length; notes.push(`${k} players added for the national teams.`); } if (left) notes.push(`${left} players found no club with room.`);
  }
  if (notes.length) db.save(); return notes;
}
export interface SolveReport { notes: string[]; /** what still stops the game */ left: string[]; warnings: number }
/** does what was chosen for each problem. all: problems that come up after the first round (an added league that needs people) get their recommended way too */
export function nxSolve(dir: string, a: { picks: { [id: string]: Way }; pool?: string; game?: string; all?: boolean }): SolveReport {
  const notes: string[] = [], tried = new Set<string>(); let picks = { ...a.picks }; if (a.all && !Object.keys(picks).length) picks = Object.fromEntries(nxProblems(dir, a).problems.map(p => [p.id, p.recommended]));
  for (let round = 1; round <= 3; round++) {
    const l = Object.entries(picks).filter(([id, w]) => w !== "leave" && w !== "hand" && !tried.has(id + w)), of = (w: Way) => l.filter(x => x[1] === w).map(x => x[0]); if (!l.length) break; for (const [id, w] of l) tried.add(id + w);
    const step = (n: number, t: string) => progress(`${n}/5 ${t}`, 0, 0, true);
    if (of("complete").length) { step(1, "Complete The Database"); notes.push(...complete(dir, a.game)); }
    if (of("copy").length) { const i = nxDraftInfo(dir)!, f = filesToCopy(dir, ["language.ldb", "eng.lng", "events_eng.cfg", "euro.cfg"]).filter(x => !fs.existsSync(path.join(dir, x))); if (takeFiles(dir, path.join(i.game, "Data"), f)) notes.push(`Copied from the game: ${f.join(", ")}.`); }
    if (of("set").length) { step(2, "Small Changes"); notes.push(...smallChanges(dir, of("set"))); }
    if (of("pool").length) { step(3, "People From The Pool"); if (!a.pool) throw new CMError("choose the pool file first"); notes.push(...nxPeopleOfClubs(dir, { pool: a.pool, clubs: emptyClubs(dir).ids }).notes); }
    if (of("made").length) { step(3, "Make Up People"); const e = emptyClubs(dir); if (e.ids.length) notes.push(...fillClubs(dir, { divisions: e.divisions, onlyShort: true, players: 24, manager: true, assistant: true, coaches: 2, physios: 1, scouts: 1 }).notes); }
    const fix = of("fix"); if (fix.length) { step(4, "Repair"); const r = edValidateFix(dir, fix.map(x => (x === "euro" ? "euro_cfg_names" : x))); const t = new Map<string, number>(); for (const [k, n] of Object.entries(r.done)) if (n > 0 && !/_left$|still/.test(k)) { const x = FIXED[k] ?? k.replace(/_/g, " "); t.set(x, (t.get(x) ?? 0) + n); } notes.push(...[...t].map(([x, n]) => `${x}: ${n}`)); }
    if (!a.all) break; step(5, "Check Again"); const p = nxProblems(dir, a).problems.filter(x => x.level !== "tip"); picks = Object.fromEntries(p.map(x => [x.id, tried.has(x.id + x.recommended) ? x.options.find(o => !tried.has(x.id + o.id) && !["leave", "hand"].includes(o.id) && x.level === "stop")?.id ?? "leave" : x.recommended]));
  }
  const p = nxPreflight(dir), rest: { [id: string]: number } = {}; for (const c of p.warnings) if (["fix", "set", "complete"].some(w => tried.has(c.id + w))) rest[c.id] = c.count;
  if (tried.has("clubs_emptypool")) { const e = emptyClubs(dir); rest.clubs_empty = Math.max(e.ids.length, e.total); }
  try { fs.writeFileSync(path.join(dir, SOLVED), JSON.stringify({ ...nxTried(dir), ...rest })); } catch { /* only a memory */ }
  return { notes, left: p.errors.map(c => c.title), warnings: p.warnings.length };
}
const FIXED: { [k: string]: string } = { names_question: "People shown with the name that is known", links: "Links corrected", history: "Career history lines removed", coaches: "People who are coaches now", player_data: "People who got player data", records: "Player or staff data added", squads: "Double places in a squad removed", nations: "Clubs that got a nation", club_nations: "Clubs that got a nation", demoted: "People who are plain players now", released: "People who left their club", birth_dates: "Dates of birth corrected", setup_skipped: "Lines of player_setup.cfg corrected", setup: "Loans removed", recounted: "Club lists and counters recounted", divisions_filled: "Clubs moved into divisions", nations_activated: "Nations that got their continent back", euro_cfg_headers: "Headers of euro.cfg removed", history_rows: "Winners added to the history", english_reputation: "English clubs with a higher reputation", youths_u21: "Young players added for under-21 sides", youths_reserve: "Young players added for reserve sides", texts: "Names repaired", setupTexts: "Names in player_setup.cfg repaired", name_runs: "Name groups put together" };
