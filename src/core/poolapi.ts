// What the window asks from the CM Players And Staff Pool. The first argument of every function is the pool file; it stays open in the worker of the pool until the page is left.
import * as fs from "fs";
import * as path from "path";
import { CMError } from "../cm0102-core/db/binary";
import { progress } from "../cm0102-core/db/progress";
import { readTable } from "../cm0102-core/db/tableio";
import { writeFastXlsx } from "../cm0102-core/db/fastxlsxwrite";
import { JOB_NAMES } from "../cm0102-core/db/schema";
import { Pool, plain, splitClub, SRC, type Fields, type Line, type PersonView, type Query, type Row } from "./pool";

let open: { file: string; pool: Pool; stamp: string } | null = null;
const stampOf = (file: string): string => { try { const s = fs.statSync(file); return s.mtimeMs + "|" + s.size; } catch { throw new CMError(`the pool file is not there: ${file}`); } };
export function poolOf(file: string): Pool { const stamp = stampOf(file); if (open?.file !== file || open.stamp !== stamp) { poolClose(); open = { file, pool: new Pool(file), stamp }; } return open!.pool; }
export function poolClose(): void { open?.pool.close(); open = null; }

export interface PoolInfo { file: string; people: number; clubs: number; lines: number; made: string; sources: { name: string; year: number }[]; changes: number; mineFile: string; undo: string; redo: string; lost: string[] }
/** before: the pool file that was used last. When the new one stands in another folder without changes of the user, his changes come along. */
export function poolOpen(file: string, before = ""): PoolInfo {
  const mine = (f: string) => path.join(path.dirname(f), path.basename(f).replace(/\.cmpool$/i, "") + " - My Changes.json");
  if (before && before !== file && !fs.existsSync(mine(file)) && fs.existsSync(mine(before))) { stampOf(file); fs.copyFileSync(mine(before), mine(file)); }
  return info(poolOf(file));
}
function info(p: Pool): PoolInfo { const h = p.head, m = p.mine; return { file: p.file, people: h.people, clubs: h.clubs, lines: h.lines, made: h.made, sources: h.sources.map(s => ({ name: s[1].replace(/^B /, ""), year: s[2] })), changes: Object.keys(m.e).length, mineFile: p.mineFile, undo: m.undo[m.undo.length - 1]?.what ?? "", redo: m.redo[m.redo.length - 1]?.what ?? "", lost: p.lost }; }
export const poolInfo = (file: string): PoolInfo => info(poolOf(file));
export const poolList = (file: string, q: Query, offset: number, limit: number): { total: number; rows: Row[] } => poolOf(file).list(q, offset, limit);
export const poolWhere = (file: string, q: Query, id: number): number => poolOf(file).where(q, id);
export const poolPerson = (file: string, id: number): PersonView => poolOf(file).person(id);
export const poolSame = (file: string, f: Fields, not: number): { sure: Row[]; maybe: Row[] } => poolOf(file).same(f, not);
export const poolClubs = (file: string, text: string, offset: number, limit: number) => poolOf(file).clubList(text, offset, limit);
export const poolNations = (file: string, text: string) => poolOf(file).nationList(text);
export const poolPairs = (file: string, offset: number, limit: number, text: string) => poolOf(file).pairs(offset, limit, text);
/** a line as the window has it: the club as "Name [Nation]" */
export type LineIn = Omit<Line, "club" | "nation"> & { club: string };
export function poolSave(file: string, id: number | null, f: Partial<Fields>, lines?: LineIn[]): number { return poolOf(file).save(id, f, lines?.map(l => ({ ...l, ...splitClub(l.club) }))); }
export const poolRemove = (file: string, id: number): void => poolOf(file).remove(id);
export const poolJoin = (file: string, keep: number, other: number): number => poolOf(file).join(keep, other);
export const poolSplit = (file: string, id: number): void => poolOf(file).split(id);
export const poolCut = (file: string, id: number, year: number): number => poolOf(file).cut(id, year);
export const poolApart = (file: string, a: number, b: number): void => poolOf(file).apart(a, b);
export const poolUndo = (file: string): string => poolOf(file).undo();
export const poolRedo = (file: string): string => poolOf(file).redo();

// ---------------------------------------------------------------- many people from Excel or CSV
export const POSITIONS = ["", "Goalkeeper", "Defender", "Wing Back", "Defensive Midfielder", "Midfielder", "Attacking Midfielder", "Striker"];
const COLS = ["First Name", "Second Name", "Common Name", "Date Of Birth", "Nation", "Position", "Ability", "Potential", "Caps", "International Goals", "Season", "Club", "Club Nation", "Job", "Loan", "Games", "Goals"];
const JOBS: Record<number, string> = { ...JOB_NAMES, 2: "Director", 3: "Managing Director", 4: "Director Of Football", 7: "Reserve Manager" };
export async function poolTemplate(_file: string, out: string): Promise<void> {
  const row = (...v: (string | number)[]) => Object.fromEntries(COLS.map((c, i) => [c, v[i] ?? ""]));
  await writeFastXlsx(out, [{ name: "People", cols: COLS, widths: COLS.map(c => Math.max(12, c.length + 3)), freezeX: 2, rows: [row("Example", "Player", "", "1961-07-26", "Greece", "Striker", 160, 170, 0, 0, 1984, "Panathinaikos", "Greece", "Player", "", 28, 10), row("Example", "Player", "", "1961-07-26", "", "", "", "", "", "", 1985, "Panathinaikos", "Greece", "Player", "", 27, 8), row("Example", "Coach", "", "1935-01-02", "Greece", "", 120, "", "", "", 1985, "Iraklis", "Greece", "Manager")] },
    { name: "Help", cols: ["Column", "What To Write"], widths: [24, 110], rows: [["First Name, Second Name", "One line for every season of a person. Write his name and date of birth on every line, so that the lines come together."], ["Common Name", "Only when he is known by another name, like Pelé."], ["Date Of Birth", "1961-07-26 or 26/07/1961. Only the year is fine too."], ["Position", POSITIONS.slice(1).join(", ")], ["Ability, Potential", "1 to 200. Empty when you do not know it."], ["Season", "Its first year: 1985 for 1985-86."], ["Club, Club Nation", "The name of the club in the pool. The nation is needed when more than one club has this name."], ["Job", Object.values(JOBS).join(", ")], ["Loan", "yes or empty"]].map(([a, b]) => ({ Column: a, "What To Write": b })) }]);
}
export interface ImportPlan { rows: number; fresh: number; complete: number; lines: number; ask: { key: string; name: string; born: string; has: Row[] }[]; problems: string[]; same: number }
const dateOf = (t: string): { dob: string; yob: number } | null => { t = t.trim(); if (!t) return { dob: "", yob: 0 }; if (/^\d{4}$/.test(t)) return { dob: "", yob: +t }; let m = /^(\d{4})-(\d\d?)-(\d\d?)/.exec(t); if (m) return { dob: `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`, yob: 0 }; m = /^(\d\d?)[./-](\d\d?)[./-](\d{4})$/.exec(t); return m ? { dob: `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`, yob: 0 } : null; };
/** answers: key of a person of the file -> the number of the person in the pool who is he, 0 = somebody else, a new one. Without apply it only tells what would happen. */
export async function poolImport(file: string, from: string, answers: Record<string, number>, apply: boolean): Promise<ImportPlan> {
  const p = poolOf(file), t = await readTable(from), key = (s: string) => plain(s).replace(/ /g, ""), col = new Map(t.cols.map(c => [c === "dob" ? "dateofbirth" : key(c), c])), out: ImportPlan = { rows: t.rows.length, fresh: 0, complete: 0, lines: 0, ask: [], problems: [], same: 0 };
  if (!col.has("secondname") && !col.has("commonname")) throw new CMError("the file has no column Second Name or Common Name: make a ready file with the button and fill it in");
  const get = (r: any, c: string): string => { const k = col.get(key(c)); return k ? String(r[k] ?? "").trim() : ""; }, people = new Map<string, { f: Fields; lines: Line[] }>(), jobs = new Map(Object.entries(JOBS).map(([n, j]) => [key(j), Number(n)]));
  t.rows.forEach((r, i) => {
    const bad = (m: string) => { if (out.problems.length < 500) out.problems.push(`row ${i + 2}: ${m}`); }, n = (c: string, lo: number, hi: number): number | null => { const v = get(r, c); if (!v) return 0; const x = Number(v.replace(",", ".")); if (!Number.isInteger(x) || x < lo || x > hi) { bad(`${c} "${v}" is not right (${lo} to ${hi})`); return null; } return x; };
    const f = { first: get(r, "First Name"), second: get(r, "Second Name"), common: get(r, "Common Name") }; if (!f.first && !f.second && !f.common) { if (COLS.some(c => get(r, c))) bad("the name is missing"); return; }
    const d = dateOf(get(r, "Date Of Birth")); if (!d) return bad(`the date of birth "${get(r, "Date Of Birth")}" is not right`); const ps = get(r, "Position"), pos = ps ? POSITIONS.findIndex(x => x && key(x) === key(ps)) : 0; if (pos < 0) return bad(`the position "${ps}" is not known`);
    const nums = [n("Ability", 0, 200), n("Potential", -2, 200), n("Caps", 0, 255), n("International Goals", 0, 255), n("Games", 0, 255), n("Goals", 0, 255), n("Season", 1900, 2100)]; if (nums.includes(null)) return; const [ca, pa, caps, goals, apps, gls, year] = nums as number[];
    let nation = get(r, "Nation"); if (nation) { const x = p.nationList(nation).rows.find(x => plain(x.value) === plain(nation)); if (!x) return bad(`the nation "${nation}" is not known`); nation = x.value; }
    const club = get(r, "Club"); if (!club !== !year) return bad("season and club go together"); const cl = club ? p.clubByName(club, get(r, "Club Nation")) : []; if (club && !cl.length) return bad(`the club "${club}" is not in the pool`); if (cl.length > 1) return bad(`more than one club is called "${club}" (${cl.map(c => c.nation).join(", ")}): write its nation`);
    const jt = get(r, "Job"), job = jt ? jobs.get(key(jt)) : 11; if (!job) return bad(`the job "${jt}" is not known`);
    const k = plain([f.first, f.second, f.common].join(" ")) + "|" + (d.dob || d.yob || ""); let q = people.get(k); if (!q) people.set(k, q = { f: { ...f, ...d, nation, pos, caps, goals, ca, pa }, lines: [] }); else { const g = q.f as any, v: any = { nation, pos, caps, goals, ca, pa }; for (const z of Object.keys(v)) if (!g[z]) g[z] = v[z]; }
    if (club) q.lines.push({ year, ...cl[0], job, loan: /^(1|y|yes|x|true|ναι)$/i.test(get(r, "Loan")), apps, goals: gls, src: SRC.mine });
  });
  const idx = p.nameIndex(), items: { id: number | null; f: Partial<Fields>; lines?: Line[] }[] = []; let done = 0;
  for (const [k, q] of people) {
    if (++done % 200 === 0) progress("import", done, people.size); const s = p.same(q.f, -1, idx); let id: number | null = s.sure.length === 1 ? s.sure[0].id : null;
    if (id === null && (s.sure.length || s.maybe.length)) { const a = answers[k]; if (a === undefined) { out.ask.push({ key: k, name: q.f.common || (q.f.first + " " + q.f.second).trim(), born: q.f.dob || String(q.f.yob || ""), has: [...s.sure, ...s.maybe].slice(0, 12) }); continue; } id = a || null; }
    try {
      if (id === null) { p.checkOnly(q.f, q.lines); items.push({ id, f: q.f, lines: q.lines }); out.fresh++; out.lines += q.lines.length; continue; }
      const has = p.fields(id), old = p.lines(id), add = q.lines.filter(l => !old.some(o => o.year === l.year && o.job === l.job && plain(o.club) === plain(l.club) && plain(o.nation) === plain(l.nation))), f: any = {};
      for (const z of ["dob", "nation", "common", "pos", "caps", "goals", "ca", "pa"] as const) if (!has[z] && q.f[z]) f[z] = q.f[z]; if (!has.dob && !f.dob && !has.yob && q.f.yob) f.yob = q.f.yob;
      if (!add.length && !Object.keys(f).length) { out.same++; continue; } p.checkOnly({ ...has, ...f }, add); items.push({ id, f, ...(add.length ? { lines: [...old, ...add] } : {}) }); out.complete++; out.lines += add.length;
    } catch (e: any) { out.problems.push(`${q.f.first} ${q.f.second}: ${e.message}`); }
  }
  if (apply && items.length) { const byId = new Map<number, number>(); items.forEach((x, i) => { if (x.id !== null) byId.set(x.id, (byId.get(x.id) ?? 0) + 1); }); if ([...byId.values()].some(n => n > 1)) throw new CMError("two people of the file are the same person of the pool: answer again"); p.many(path.basename(from), items); }
  return out;
}
