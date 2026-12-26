// The lists of the window: people with every filter, sorted, a page at a time. The index of the people is kept while the files do not change,
// so a search or a filter over 140,000 people answers at once.
import { CONFIG } from "../cm0102-core/db/config";
import * as fs from "fs";
import * as path from "path";
import { norm, CMError } from "../cm0102-core/db/binary";
import { Database } from "../cm0102-core/db/database";
import { dateGet } from "../cm0102-core/db/dates";
import { staffRow, clubRow, buildRows, Row } from "../cm0102-core/db/rows";
import { ALL_JOBS, EdCond } from "../cm0102-core/db/editor";
import { writeTable } from "../cm0102-core/db/tableio";
import { cityNames, stadiumLabels } from "../cm0102-core/db/extras";
import { decodeText } from "../cm0102-core/db/text";
import * as S from "../cm0102-core/db/schema";

const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });
export interface StaffFilter {
  kind: "players" | "nonplayers"; text?: string; nation?: string; club?: string; division?: string; position?: string; side?: string; job?: string;
  minAge?: string; maxAge?: string; minCa?: string; maxCa?: string; minPa?: string; maxPa?: string; endYear?: string; noClub?: boolean; conds?: EdCond[];
}
interface Person { id: number; name: string; key: string; nat: number; nat2: number; club: number; job: number; age: number; pos: number; sides: number; ca: number; pa: number; end: number }
interface Index { stamp: string; db: Database; players: Person[]; nonplayers: Person[]; div: Int32Array }
const FILES = ["staff.dat", "club.dat", "nat_club.dat", "nation.dat", "first_names.dat", "second_names.dat", "common_names.dat", "index.dat", "club_comp.dat"];
let cache: { dir: string; index: Index } | null = null;
const LANES = ["gk", "sw", "d", "dm", "wb", "m", "am", "st"], SIDES = ["right", "left", "centre"];
const offOf = (n: string) => S.POSITIONS.find(p => p[0] === n)![1];
const LANE_OFF = LANES.map(offOf), SIDE_OFF = SIDES.map(offOf);
const CA = S.PLAYER_FIELDS.find(f => f.name === "ca")!.off, PA = S.PLAYER_FIELDS.find(f => f.name === "pa")!.off;

function indexOf(dir: string): Index {
  const stamp = FILES.map(f => { try { const s = fs.statSync(path.join(dir, f)); return s.mtimeMs + ":" + s.size; } catch { return "-"; } }).join("|");
  if (cache && cache.dir === dir && cache.index.stamp === stamp) return cache.index;
  const db = new Database(dir), b = db.sbuf, players: Person[] = [], nonplayers: Person[] = [];
  for (let id = 0; id < db.nStaff; id++) {
    const o = db.so(id), po = db.po(id), np = db.hasNp(id) ? db.nOff(id) : -1; if (po < 0 && np < 0) continue;
    const name = db.fullName(id), dob = dateGet(b, o + S.S_DOB), end = dateGet(b, o + S.S_EXPIRY), yob = b.readInt16LE(o + S.S_YOB);
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob);
    const age = m ? CONFIG.startYear - +m[1] - (+m[2] > 7 || (+m[2] === 7 && +m[3] > 1) ? 1 : 0) : yob > 1800 ? CONFIG.startYear - yob : -1;
    const p: Person = { id, name, key: norm(name), nat: b.readInt32LE(o + S.S_NATION1), nat2: b.readInt32LE(o + S.S_NATION2), club: b.readInt32LE(o + S.S_CLUB), job: b.readInt8(o + S.S_JOB_CLUB), age, pos: 0, sides: 0, ca: 0, pa: 0, end: /^\d{4}/.test(end) ? +end.slice(0, 4) : 0 };
    if (po >= 0) {
      const x = { ...p, ca: b.readInt16LE(po + CA), pa: b.readInt16LE(po + PA) };
      LANE_OFF.forEach((q, i) => { if (b[po + q] >= 15) x.pos |= 1 << i; }); SIDE_OFF.forEach((q, i) => { if (b[po + q] >= 15) x.sides |= 1 << i; });
      players.push(x);
    }
    if (np >= 0) nonplayers.push({ ...p, ca: b.readInt16LE(np + S.NONPLAYER_FIELDS[0].off), pa: b.readInt16LE(np + S.NONPLAYER_FIELDS[1].off) });
  }
  // sort keys once: comparing plain strings is many times faster than a collator on every pair
  const byName = (l: Person[]) => { const k = new Map<Person, string>(); for (const p of l) k.set(p, p.key); l.sort((a, c) => { const x = k.get(a)!, y = k.get(c)!; return x < y ? -1 : x > y ? 1 : a.id - c.id; }); };
  byName(players); byName(nonplayers);
  const div = new Int32Array(db.nDom); for (let c = 0; c < db.nDom; c++) div[c] = db.cbuf.readInt32LE(c * S.CLUB_SIZE + S.C_DIV);
  const index = { stamp, db, players, nonplayers, div }; cache = { dir, index }; return index;
}
function posText(p: Person): string {
  const l = LANES.filter((_, i) => p.pos & (1 << i)).map(x => x.toUpperCase()), gk = l[0] === "GK" ? l.shift() : "", s = (p.sides & 1 ? "R" : "") + (p.sides & 2 ? "L" : "") + (p.sides & 4 ? "C" : "");
  return [gk, l.length ? l.join("/") + (s && l.join() !== "SW" ? " " + s : "") : ""].filter(Boolean).join(", ");
}
const numOr = (v: string | undefined, what: string): number | undefined => { const t = String(v ?? "").trim(); if (!t) return undefined; const n = Number(t); if (!Number.isFinite(n)) throw new CMError(`${what}: "${t}" is not a number`); return n; };
const condOk = (r: Row, c: EdCond): boolean => {
  const v = r[c.field]; if (v === undefined) return false;
  const n = Number(v), w = Number(c.value), numeric = typeof v === "number" || (String(v).trim() !== "" && Number.isFinite(n));
  if (numeric && c.value.trim() !== "" && Number.isFinite(w)) return c.op === ">=" ? n >= w : c.op === "<=" ? n <= w : c.op === "=" ? n === w : n !== w;
  const a = norm(String(v)), b = norm(c.value); return c.op === "=" ? a === b : c.op === "!=" ? a !== b : c.op === ">=" ? a >= b : a <= b;
};

function match(ix: Index, f: StaffFilter): Person[] {
  const { db } = ix, q = norm(f.text ?? "").trim(), qid = /^#?\d+$/.test(q) ? Number(q.replace("#", "")) : -1;
  const need = (m: number | undefined, what: string, v?: string) => { if (v?.trim() && (m === undefined || m < 0)) throw new CMError(`${what} "${v}" is not in the database`); return v?.trim() ? m! : -1; };
  const nat = need(f.nation?.trim() ? db.nationId.get(norm(f.nation)) : -1, "nation", f.nation), div = need(f.division?.trim() ? db.comps.findIndex(c => norm(c) === norm(f.division!)) : -1, "division", f.division);
  const club = need(f.club?.trim() ? db.clubId.get(norm(f.club)) ?? -1 : -1, "club", f.club), job = f.job?.trim() ? Number(f.job) : null;
  const lane = f.position?.trim() ? LANES.indexOf(f.position.toLowerCase()) : -1, side = f.side?.trim() ? SIDES.indexOf(f.side.toLowerCase()) : -1;
  const a0 = numOr(f.minAge, "age"), a1 = numOr(f.maxAge, "age"), c0 = numOr(f.minCa, "CA"), c1 = numOr(f.maxCa, "CA"), p0 = numOr(f.minPa, "PA"), p1 = numOr(f.maxPa, "PA"), ey = numOr(f.endYear, "contract year");
  return (f.kind === "players" ? ix.players : ix.nonplayers).filter(p => {
    if (q && p.id !== qid && !p.key.includes(q)) return false;
    if (nat >= 0 && p.nat !== nat && p.nat2 !== nat) return false;
    if (f.noClub ? p.club >= 0 : club >= 0 && p.club !== club) return false;
    if (div >= 0 && !(p.club >= 0 && p.club < ix.div.length && ix.div[p.club] === div)) return false;
    if (job !== null && p.job !== job) return false;
    if (lane >= 0 && !(p.pos & (1 << lane))) return false; if (side >= 0 && !(p.sides & (1 << side))) return false;
    if (a0 !== undefined && p.age < a0) return false; if (a1 !== undefined && (p.age < 0 || p.age > a1)) return false;
    if (c0 !== undefined && p.ca < c0) return false; if (c1 !== undefined && p.ca > c1) return false;
    if (p0 !== undefined && p.pa < p0) return false; if (p1 !== undefined && p.pa > p1) return false;
    if (ey !== undefined && p.end !== ey) return false;
    if (f.conds?.length) { const r = staffRow(db, p.id, f.kind); if (!f.conds.every(c => condOk(r, c))) return false; }
    return true;
  });
}
export interface StaffLine { id: number; name: string; club: string; nation: string; info: string; age: number; pos: string; job: string; ca: number; pa: number }
const line = (db: Database, p: Person, kind: string): StaffLine => {
  const pos = kind === "players" ? posText(p) : "", job = ALL_JOBS[p.job] ?? "";
  return { id: p.id, name: p.name, club: db.clubName(p.club), nation: db.nationName(p.nat), age: p.age, pos, job, ca: p.ca, pa: p.pa, info: [kind === "players" ? pos : job, db.clubName(p.club) || "No club"].filter(Boolean).join(" · ") };
};
const SORTS: Record<string, (p: Person, db: Database) => string | number> = { ca: p => p.ca, pa: p => p.pa, age: p => p.age, club: (p, db) => norm(db.clubName(p.club)) };
/** One page of the filtered people. `at`: a person's id, or the first letters of a name: the page is then the one that holds that person and `index` is
 *  the place in the whole list (-1: not in it, the first page comes). */
export function staffPage(dir: string, f: StaffFilter, offset: number, limit: number, sort = "name", desc = false, at?: number | string): { total: number; offset: number; index: number; rows: StaffLine[] } {
  const ix = indexOf(dir); let l = match(ix, f), index = -1;
  if (SORTS[sort]) { const k = new Map(l.map(p => [p, SORTS[sort](p, ix.db)] as [Person, string | number])); l = l.slice().sort((a, b) => { const x = k.get(a)!, y = k.get(b)!; return (x < y ? -1 : x > y ? 1 : 0) * (desc ? -1 : 1); }); }
  else if (desc) l = l.slice().reverse();
  if (typeof at === "number") index = l.findIndex(p => p.id === at); else if (at) { const q = norm(at); index = l.findIndex(p => p.key.startsWith(q)); }
  if (index >= 0) offset = Math.max(0, index - 8);
  return { total: l.length, offset, index, rows: l.slice(offset, offset + limit).map(p => line(ix.db, p, f.kind)) };
}
export function staffIds(dir: string, f: StaffFilter): number[] { return match(indexOf(dir), f).map(p => p.id); }

// ---------------------------------------------------------------- the squad of a club as a table
export function clubPeople(dir: string, club: number): (StaffLine & { kind: "players" | "nonplayers"; end: number; squad: number | "" })[] {
  const ix = indexOf(dir), { db } = ix, seen = new Set<number>(), num = S.PLAYER_FIELDS.find(f => f.name === "squad_number");
  const out: any[] = [];
  for (const kind of ["players", "nonplayers"] as const) for (const p of ix[kind]) if (p.club === club && !seen.has(p.id)) { seen.add(p.id); out.push({ ...line(db, p, kind), kind, end: p.end, squad: kind === "players" && num ? db.sbuf[db.po(p.id) + num.off] : "" }); }
  return out;
}

// ---------------------------------------------------------------- every division: how many clubs it has and needs, and which are empty
import { minClubs, divisionCounts } from "../cm0102-core/db/rules";
export interface LeagueLine { id: number; name: string; nation: string; clubs: number; need: number; empty: number; short: number; players: number; noManager: number; problem: string }
export function leagueTable(dir: string): LeagueLine[] {
  const ix = indexOf(dir), { db } = ix, counts = divisionCounts(db), pl = new Int32Array(db.nDom), man = new Uint8Array(db.nDom);
  for (const p of ix.players) if (p.club >= 0 && p.club < db.nDom) pl[p.club]++;
  for (const p of ix.nonplayers) if (p.club >= 0 && p.club < db.nDom && [5, 12].includes(p.job)) man[p.club] = 1;
  const comp = fs.readFileSync(path.join(dir, "club_comp.dat")), out: LeagueLine[] = [];
  db.comps.forEach((name, id) => {
    const need = minClubs(name), clubs = counts.get(id) ?? 0; if (!name || (!clubs && !need)) return;
    const r: LeagueLine = { id, name, nation: db.nationName(comp.readInt32LE(id * S.COMP_SIZE + 93)), clubs, need, empty: 0, short: 0, players: 0, noManager: 0, problem: "" };
    for (let c = 0; c < db.nDom; c++) if (ix.div[c] === id) { r.players += pl[c]; if (!pl[c]) r.empty++; else if (pl[c] < 11) r.short++; if (!man[c]) r.noManager++; }
    if (clubs < need) r.problem = `${need - clubs} clubs missing`; out.push(r);
  });
  return out.sort((a, b) => collator.compare(a.nation, b.nation) || a.id - b.id);
}

// ---------------------------------------------------------------- the list in a file: the same columns that Import reads
export async function exportList(dir: string, kind: "players" | "nonplayers" | "clubs" | "nations" | "competitions", ids: number[], file: string): Promise<{ rows: number }> {
  if (!/\.(xlsx|csv)$/i.test(file)) throw new CMError("the file must end with .xlsx or .csv");
  const db = new Database(dir); let rows: Row[], cols: string[];
  if (kind === "players" || kind === "nonplayers") { cols = kind === "players" ? S.PLAYER_COLS : S.NONPLAYER_COLS; rows = ids.map(i => staffRow(db, i, kind)); }
  else if (kind === "clubs") { cols = S.CLUB_COLS; rows = ids.map(i => clubRow(db, i)); }
  else { const want = new Set(ids), key = kind === "nations" ? "nation_id" : "comp_id"; cols = [key, "name"]; rows = buildRows(db, kind).filter(r => want.has(Number(r[key]))); }
  await writeTable(file, cols, rows); return { rows: rows.length };
}
export function listClubs(dir: string, f: { text?: string; nation?: string; division?: string; empty?: boolean; lost?: boolean; conds?: EdCond[] }): { id: number; name: string; info: string }[] {
  const ix = indexOf(dir), { db } = ix, q = norm(f.text ?? "").trim(), qid = /^#?\d+$/.test(q) ? Number(q.replace("#", "")) : -1;
  const nat = f.nation?.trim() ? db.nationId.get(norm(f.nation)) : -1, div = f.division?.trim() ? db.comps.findIndex(c => norm(c) === norm(f.division!)) : -2;
  if (nat === undefined) throw new CMError(`nation "${f.nation}" is not in the database`); if (div === -1) throw new CMError(`division "${f.division}" is not in the database`);
  const busy = new Set<number>(); if (f.empty) for (const p of ix.players) busy.add(p.club);
  const out: { id: number; name: string; info: string; key: string }[] = [];
  for (let c = 0; c < db.nDom; c++) {
    const n = db.cbuf.readInt32LE(c * S.CLUB_SIZE + S.C_NATION), key = norm(db.clubNames[c]);
    if (q && c !== qid && !key.includes(q) && !norm(db.clubShort[c]).includes(q)) continue;
    if (f.lost && n >= 0 && n < db.nations.length) continue; if (nat >= 0 && n !== nat) continue; if (div >= 0 && ix.div[c] !== div) continue; if (f.empty && busy.has(c)) continue;
    if (f.conds?.length) { const r = clubRow(db, c); if (!f.conds.every(x => condOk(r, x))) continue; }
    out.push({ id: c, name: db.clubNames[c], key, info: [db.nationName(n), db.compName(ix.div[c])].filter(Boolean).join(" · ") });
  }
  return out.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : a.id - b.id)).map(({ id, name, info }) => ({ id, name, info }));
}

// ---------------------------------------------------------------- what the fields with a search box offer
export type PickKind = "person" | "staffperson" | "club" | "nation" | "comp" | "stadium" | "city" | "natteam" | "continent" | "history";
export interface Pick { /** what the saving functions expect */ value: string; label: string; info: string; id: number }
type PickRow = Pick & { key: string; get: () => string };
let lastPick: { ix: Index; kind: PickKind; text: string; all: PickRow[] } | null = null;
/** The entries that match the typed text: those that start with it first, `limit` of them from `offset` on. The list of the last question stays in
 *  memory, so the pages that follow while somebody scrolls through 140,000 people come at once; the first page is always read again. */
export function pickList(dir: string, kind: PickKind, text: string, limit = 60, offset = 0): { total: number; rows: Pick[] } {
  const ix = indexOf(dir), kept = offset > 0 && lastPick && lastPick.ix === ix && lastPick.kind === kind && lastPick.text === text ? lastPick.all : null;
  const all = kept ?? pickAll(dir, ix, kind, text); lastPick = { ix, kind, text, all };
  return { total: all.length, rows: all.slice(offset, offset + limit).map(r => ({ id: r.id, label: r.label, value: r.value, info: r.get() })) };
}
function pickAll(dir: string, ix: Index, kind: PickKind, text: string): PickRow[] {
  const { db } = ix, q = norm(text ?? "").trim(), qid = /^#?\d+$/.test(q) ? Number(q.replace("#", "")) : -1, all: PickRow[] = [];
  const add = (id: number, label: string, info: () => string, value: string) => { const key = norm(label); if (label && (!q || id === qid || key.includes(q))) all.push({ id, label, info: "", value, key, get: info }); };
  if (kind === "person" || kind === "staffperson") {
    const seen = new Set<number>();
    for (const [k, l] of [["players", ix.players], ["nonplayers", ix.nonplayers]] as const) for (const p of l) {
      if (kind === "staffperson" && (k === "players" || db.po(p.id) >= 0)) continue; if (seen.has(p.id) || (q && p.id !== qid && !p.key.includes(q))) continue; seen.add(p.id);
      all.push({ id: p.id, label: p.name, key: p.key, value: `${p.name} (id ${p.id})`, info: "", get: () => [line(db, p, k).info, p.age > 0 ? "age " + p.age : ""].filter(Boolean).join(" · ") });
    }
  } else if (kind === "club") for (let c = 0; c < db.nDom; c++) add(c, db.clubNames[c], () => [db.nationName(db.cbuf.readInt32LE(c * S.CLUB_SIZE + S.C_NATION)), db.compName(ix.div[c])].filter(Boolean).join(" · "), db.clubNames[c]);
  else if (kind === "natteam") for (let c = 0; c < db.nNat; c++) { const u = c >= db.nNat / 2; add(db.nDom + c, db.clubName(db.nDom + c), () => (u ? "Under 21" : "Senior"), `${db.clubName(db.nDom + c)} ${u ? "(under 21)" : "(senior)"} (#${db.nDom + c})`); }
  else if (kind === "nation") db.nations.forEach((n, i) => add(i, n, () => "", n));
  else if (kind === "comp") { const b = fs.readFileSync(path.join(dir, "club_comp.dat")), n = divisionCounts(db); db.comps.forEach((c, i) => add(i, c, () => [db.nationName(b.readInt32LE(i * S.COMP_SIZE + 93)), n.get(i) ? n.get(i) + " clubs" : ""].filter(Boolean).join(" · "), c)); }
  else if (kind === "history") for (const [f, z, nat, what] of [["club_comp.dat", S.COMP_SIZE, 93, "Club Competition"], ["nation_comp.dat", S.COMP_SIZE, 93, "National Competition"], ["staff_comp.dat", 101, 87, "Award"]] as const) {   // everything that has a list of winners
    const p = path.join(dir, f); if (!fs.existsSync(p)) continue; const b = fs.readFileSync(p); for (let i = 0; (i + 1) * z <= b.length; i++) { const n = decodeText(b, i * z + 4, 51); add(i, n, () => [what, db.nationName(b.readInt32LE(i * z + nat))].filter(Boolean).join(" · "), n); }
  }
  else if (kind === "city") cityNames(dir, db).forEach((c, i) => { const k = c.lastIndexOf(", "); add(i, k > 0 ? c.slice(0, k) : c, () => (k > 0 ? c.slice(k + 2) : ""), `${c} (#${i})`); });
  else if (kind === "stadium") stadiumLabels(dir, db).forEach((s, i) => { const t = s.replace(/ \(#\d+\)$/, ""), k = t.indexOf(" — "); add(i, k > 0 ? t.slice(0, k) : t, () => (k > 0 ? t.slice(k + 3) : ""), s); });
  else if (kind === "continent") { const b = fs.readFileSync(path.join(dir, "continent.dat")); for (let i = 0; i < Math.floor(b.length / 198); i++) add(i, decodeText(b, i * 198 + 4, 27), () => "", decodeText(b, i * 198 + 4, 27)); }
  const start = (p: { key: string }) => (q && p.key.startsWith(q) ? 0 : 1);
  return all.sort((a, b) => start(a) - start(b) || (a.key < b.key ? -1 : a.key > b.key ? 1 : a.id - b.id));
}
/** "Name (id 123)" for each number; a number that is nobody of this database stays as "(id 123)" */
export function personNames(dir: string, ids: number[]): string[] { const { db } = indexOf(dir); return ids.map(i => (i < 0 ? "" : i < db.nStaff ? `${db.fullName(i)} (id ${i})` : `(id ${i})`)); }
