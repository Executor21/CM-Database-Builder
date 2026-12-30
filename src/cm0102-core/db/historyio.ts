// Export And Import Histories (3.1): the rows of the history tables as they are, one row of the file for each row of the table.
//   comp_history    club_comp_history.dat + nation_comp_history.dat   who won each competition
//   award_history   staff_comp_history.dat                            who won each award
//   career_history  staff_history.dat                                 seasons, clubs, matches and goals of each person
// Import History (historyimport.ts) is something else: it takes a list of real winners by name and works out how the database counts its years.
// Here the years are those of the database, the numbers beside the names are checked (fileids.ts), and a file that was not changed writes nothing.
import * as fs from "fs";
import * as path from "path";
import { CMError, norm, loose } from "./binary";
import { Database, readJournal } from "./database";
import { decodeText } from "./text";
import { dateGet, parseDate } from "./dates";
import { Delimiter, dmy, readTable, writeTable } from "./tableio";
import { FilePairs } from "./fileids";
import { fit } from "./historyimport";
import { historyKeyProblems } from "./loadchecks";
import { InRow, personIndex } from "./importer";
import { progress } from "./progress";
import type { Row } from "./rows";
import * as S from "./schema";

export type HistoryKind = "comp_history" | "award_history" | "career_history";
/** add: seasons that are not there are added, those that are there are changed, an empty cell keeps what is there, nothing goes. replace: every competition, award or person of the file has afterwards exactly the rows of the file */
export type HistoryMode = "add" | "replace";
export interface HistoryIoOptions { mode?: HistoryMode; /** leave rows with a problem out instead of refusing the file */ skipProblems?: boolean }
export interface HistoryIoReport {
  ok: boolean; applied: boolean; kind: HistoryKind; rowsRead: number; added: number; changed: number; removed: number; /** competitions, awards or people */ groups: number;
  errors: string[]; errorCount: number; skipped: string[]; skippedCount: number; notes: string[]; lines: { title: string; old: string; new: string }[]; backup: string;
}
const CH = 26, SH = 58, SC = 101, HH = 17, SHOWN = 300;
const COMP_PLACES = [["winner", 10], ["runner-up", 14], ["third", 18], ["host", 22]] as const, AWARD_PLACES = [["first", 10], ["second", 26], ["third", 42]] as const;
export const HISTORY_COLS: Record<HistoryKind, string[]> = {
  comp_history: ["type", "comp_id", "competition", "year", ...COMP_PLACES.flatMap(([n]) => [n, n + "_id"])],
  award_history: ["award_id", "award", "year", ...AWARD_PLACES.flatMap(([n]) => [n, n + "_staff_id", n + "_value"])],
  career_history: ["staff_id", "name", "dob", "year", "club", "club_id", "loan", "apps", "goals"],
};
const read = (dir: string, f: string) => { const p = path.join(dir, f); return fs.existsSync(p) ? fs.readFileSync(p) : Buffer.alloc(0); };
const cut = (b: Buffer, z: number) => Array.from({ length: Math.floor(b.length / z) }, (_, i) => b.subarray(i * z, i * z + z));

/** names and numbers as both directions need them */
class Names {
  clubComps: string[]; natComps: string[]; awards: string[]; private people = new Map<number, string>(); private cc: Buffer;
  constructor(public db: Database) {
    this.cc = read(db.dir, "club_comp.dat"); const nc = read(db.dir, "nation_comp.dat");
    this.clubComps = cut(this.cc, S.COMP_SIZE).map(r => decodeText(r, 4, 51)); this.natComps = cut(nc, S.COMP_SIZE).map(r => decodeText(r, 4, 51));
    this.awards = cut(read(db.dir, "staff_comp.dat"), SC).map(r => decodeText(r, 4, 51));
  }
  comp(id: number): string { return id < this.clubComps.length ? this.clubComps[id] ?? "" : this.natComps[id - this.clubComps.length] ?? ""; }
  compNation(id: number): number { return id >= 0 && id < this.clubComps.length ? this.cc.readInt32LE(id * S.COMP_SIZE + 93) : -1; }
  person(s: number): string { let n = this.people.get(s); if (n === undefined) this.people.set(s, (n = s >= 0 && s < this.db.nStaff ? this.db.fullName(s) : "")); return n; }
  /** first and second name of a person, also when a common name is shown */
  both(s: number): string { const o = this.db.so(s), b = this.db.sbuf; return `${this.db.nameText("first", b.readInt32LE(o + S.S_FIRST))} ${this.db.nameText("second", b.readInt32LE(o + S.S_SECOND))}`.trim(); }
  winner(r: Buffer, p: number): string { const s = r.readInt32LE(p + 8); return this.person(s) || [this.db.nameText("first", r.readInt32LE(p)), this.db.nameText("second", r.readInt32LE(p + 4))].filter(x => x && x !== "?").join(" "); }
  club(id: number): string { return this.db.clubName(id); }
}
function toRow(n: Names, kind: HistoryKind, r: Buffer, nation: boolean): Row {
  const g = r.readInt32LE(4), y = r.readInt16LE(8);
  if (kind === "comp_history") { const o: Row = { type: nation ? "nation" : "club", comp_id: g, competition: n.comp(g), year: y }; for (const [c, p] of COMP_PLACES) { const id = c === "host" && !nation ? -1 : r.readInt32LE(p); o[c] = n.club(id); o[c + "_id"] = id < 0 ? "" : id; } return o; }   // only national competitions have a host: club rows hold 0 or -1 there
  if (kind === "award_history") { const o: Row = { award_id: g, award: n.awards[g] ?? "", year: y }; for (const [c, p] of AWARD_PLACES) { const s = r.readInt32LE(p + 8); o[c] = n.winner(r, p); o[c + "_staff_id"] = s < 0 ? "" : s; o[c + "_value"] = r.readInt32LE(p + 12); } return o; }
  const c = r.readInt32LE(10); return { staff_id: g, name: n.person(g), dob: g >= 0 && g < n.db.nStaff ? dateGet(n.db.sbuf, n.db.so(g) + S.S_DOB) : "", year: y, club: n.club(c), club_id: c < 0 ? "" : c, loan: r[14] ? 1 : 0, apps: r[15], goals: r[16] };
}
/** the tables of a kind, in the order of the files */
const tablesOf = (kind: HistoryKind): { file: string; tid: number; size: number; nation: boolean }[] => kind === "comp_history"
  ? [{ file: "club_comp_history.dat", tid: 19, size: CH, nation: false }, { file: "nation_comp_history.dat", tid: 20, size: CH, nation: true }]
  : kind === "award_history" ? [{ file: "staff_comp_history.dat", tid: 18, size: SH, nation: false }] : [{ file: "staff_history.dat", tid: 17, size: HH, nation: false }];

export async function exportHistory(dir: string, kind: HistoryKind, file: string, delimiter: Delimiter = ";", filter: { nation?: string; club?: string } = {}): Promise<number> {
  if (!(kind in HISTORY_COLS)) throw new CMError(`unknown history ${kind}`);
  const db = new Database(dir), n = new Names(db), rows: Row[] = [], nat = norm(filter.nation ?? ""), club = norm(filter.club ?? "");
  progress("collect", 0, 0, true);
  for (const t of tablesOf(kind)) {
    // each competition, award or person in one piece; inside it the order of the table, so that a file that comes back unchanged changes nothing
    const all = cut(read(dir, t.file), t.size).map((r, i) => ({ g: r.readInt32LE(4), i, r })).sort((a, b) => a.g - b.g || a.i - b.i);
    // rows of a competition, award or person that is not in the database (the original has 2,214 of SI's own) say nothing: they stay out, and an import never touches them
    const known = (g: number) => (kind === "career_history" ? g >= 0 && g < db.nStaff : kind === "award_history" ? g >= 0 && g < n.awards.length : t.nation ? g >= n.clubComps.length && g < n.clubComps.length + n.natComps.length : g >= 0 && g < n.clubComps.length);
    let last = NaN, wanted = true;
    for (const { g, r } of all) {
      if (!known(g)) continue;
      if (g !== last && kind === "career_history" && (nat || club)) { last = g; const ok = g >= 0 && g < db.nStaff, o = ok ? db.so(g) : 0; wanted = ok && (!nat || norm(db.nationName(db.sbuf.readInt32LE(o + S.S_NATION1))) === nat) && (!club || norm(db.clubName(db.sbuf.readInt32LE(o + S.S_CLUB))) === club); }
      if (wanted) rows.push(toRow(n, kind, r, t.nation));
    }
  }
  if (!rows.length) throw new CMError("there is no history to export");
  await writeTable(file, HISTORY_COLS[kind], rows, delimiter, kind, { onProgress: (d, tt) => progress("write", d, tt) });
  progress("write", rows.length, rows.length, true);
  return rows.length;
}

/** what a file holds: rows of this module, a list of winners for Import History, or neither */
export async function historyFileKind(file: string): Promise<HistoryKind | "winners"> {
  const { cols } = await readTable(file), has = (...c: string[]) => c.every(x => cols.includes(x));
  return kindOf(has) ?? "winners";
}
function kindOf(has: (...c: string[]) => boolean): HistoryKind | null { return has("comp_id", "year", "winner") ? "comp_history" : has("award_id", "year", "first") ? "award_history" : has("year", "club", "apps", "goals") && (has("staff_id") || has("name")) ? "career_history" : null; }

class Bad extends Error {}
const whole = (v: string | undefined, what: string, lo: number, hi: number, empty?: number): number => { const t = (v ?? "").trim(); if (t === "" && empty !== undefined) return empty; const x = Number(t); if (t === "" || !Number.isInteger(x) || x < lo || x > hi) throw new Bad(`${what} must be a whole number ${lo}-${hi} (is "${t}")`); return x; };

export async function importHistoryRows(dir: string, file: string, opt: HistoryIoOptions, apply: boolean): Promise<HistoryIoReport> {
  { const j = readJournal(dir); if (j) throw new CMError(`an earlier write to this database was interrupted - restore the backup ${j.backup} first`); }
  progress("read", 0, 0, true);
  const { cols, rows } = await readTable(file, k => progress("read", k, 0)), kind = kindOf((...c) => c.every(x => cols.includes(x)));
  if (!kind) throw new CMError("the file has no history: export one first, its columns must keep their names");
  if (!rows.length) throw new CMError("there are no data rows in the file");
  const db = new Database(dir); if (db.problems.length) throw new CMError("the database is damaged: " + db.problems.join("; "));
  const n = new Names(db), mode: HistoryMode = opt.mode ?? "add", rep: HistoryIoReport = { ok: false, applied: false, kind, rowsRead: rows.length, added: 0, changed: 0, removed: 0, groups: 0, errors: [], errorCount: 0, skipped: [], skippedCount: 0, notes: [], lines: [], backup: "" };
  const tables = tablesOf(kind).map(t => { const old = cut(read(dir, t.file), t.size), groups = new Map<number, number[]>(); old.forEach((r, i) => { const g = r.readInt32LE(4), l = groups.get(g); if (l) l.push(i); else groups.set(g, [i]); }); return { ...t, old, groups, now: new Map<number, Buffer[]>() }; });
  if (tables.every(t => !db.byTid.has(t.tid))) throw new CMError("this database has no such history table");

  // ---- numbers and names
  const clubNames = (id: number) => (id >= 0 && id < db.nDom ? [db.clubNames[id], db.clubShort[id]] : [db.clubName(id)]);
  const lookup = new Map(db.clubId); for (let i = 0; i < db.nNat; i++) { const k = norm(db.clubName(db.nDom + i)); if (k && !lookup.has(k)) lookup.set(k, db.nDom + i); }
  const clubs = new FilePairs("club", rows, kind === "comp_history" ? COMP_PLACES.map(([c]) => c) : ["club"], clubNames, lookup), half = Math.floor(db.nNat / 2);
  /** the club or national team of a cell. `side`: where national teams are looked for */
  const clubOf = (r: InRow, c: string, side: { teams: boolean; under: boolean; nation: number }): number => {
    const name = (r[c] ?? "").trim(), id = whole(r[c + "_id"], c + "_id", -1, 2 ** 31 - 1, -1); if (!name && id < 0) return -1;
    if (id >= 0) { let pick: number | null; try { pick = clubs.pick(id, name); } catch (e: any) { throw new Bad(e.message); } if (pick !== null) { if (!db.clubName(pick)) throw new Bad(`${c}_id ${pick} is not in the database`); if (!side.teams === pick >= db.nDom && kind === "comp_history" && c !== "host") throw new Bad(`${c}: "${db.clubName(pick)}" is ${side.teams ? "a club, a national team belongs here" : "a national team, a club belongs here"}`); return pick; } }
    if (side.teams) { const from = side.under ? half : 0; for (let i = from; i < (side.under ? db.nNat : half); i++) if (norm(db.clubName(db.nDom + i)) === norm(name)) return db.nDom + i; throw new Bad(`${c}: the national team "${name}" is not in the database`); }
    let l = db.clubsNamed(name); if (!l.length) throw new Bad(`${c}: the club "${name}" is not in the database`);
    if (l.length > 1 && side.nation >= 0) { const h = l.filter(x => db.cbuf.readInt32LE(x * S.CLUB_SIZE + S.C_NATION) === side.nation); if (h.length) l = h; }
    if (l.length > 1) throw new Bad(`${c}: ${l.length} clubs are called "${name}", fill in ${c}_id (${l.slice(0, 5).join(", ")})`);
    return l[0];
  };
  const idByName = (list: string[], id: number, name: string, what: string): number => {
    if (id >= 0 && (id < list.length ? !name.trim() || norm(list[id]) === norm(name) : false)) return id;
    if (!name.trim()) throw new Bad(`${what} ${id < 0 ? "is missing" : id + " is not in the database"}`);
    const l = list.flatMap((x, i) => (norm(x) === norm(name) ? [i] : [])); if (l.length !== 1) throw new Bad(l.length ? `${l.length} rows are called "${name}": ${what} must be the right number` : `"${name}" is not in the database`); return l[0];
  };
  const typeNames = { club: n.clubComps, nation: n.natComps };
  let index: Map<string, number[]> | null = null, moved = 0;
  /** the person of a career row: the number when its name fits, else name and date of birth */
  const staffOf = (r: InRow): number => {
    const id = whole(r.staff_id, "staff_id", -1, 2 ** 31 - 1, -1), name = (r.name ?? "").trim(); let dob = ""; try { if ((r.dob ?? "").trim()) dob = parseDate(r.dob); } catch { throw new Bad(`the date of birth "${r.dob}" cannot be read`); }
    const fits = (s: number) => norm(n.person(s)) === norm(name) || loose(n.both(s)) === loose(name);
    if (id >= 0 && id < db.nStaff && (!name || (fits(id) && (!dob || dob === dateGet(db.sbuf, db.so(id) + S.S_DOB))))) return id;
    if (!name) throw new Bad(id < 0 ? "staff_id and name are empty" : `staff_id ${id} is not in the database`);
    index ??= personIndex(db, "staff"); const l = dob ? index.get(`${norm(name)}|${dob}`) ?? [] : [];
    if (l.length === 1) { moved++; return l[0]; }
    throw new Bad(l.length ? `${l.length} people are called "${name}" with this date of birth, fill in staff_id (${l.slice(0, 5).join(", ")})` : `"${name}"${dob ? " " + dmy(dob) : ""} is not in the database${id >= 0 && id < db.nStaff ? ` (staff_id ${id} is ${n.person(id)})` : ""}`);
  };
  // people of awards: only a few names are looked for, so the list is made once
  let byName: Map<string, number[]> | null = null, linked = 0, asNames = 0; const nameRow = { first: new Map<string, number>(), second: new Map<string, number>() };
  const findPeople = (nm: string): number[] => { if (!byName) { byName = new Map(); for (let s = 0; s < db.nStaff; s++) for (const k of new Set([loose(n.person(s)), loose(n.both(s))])) { if (!k) continue; const l = byName.get(k); if (l) l.push(s); else byName.set(k, [s]); } } return byName.get(loose(nm)) ?? []; };
  const nameId = (k: "first" | "second", t: string): number => { let i = nameRow[k].get(t); if (i === undefined) nameRow[k].set(t, (i = db.getName(k, t, -1))); return i; };
  const putPerson = (b: Buffer, p: number, name: string, id: number, year: number): void => {
    b.writeInt32LE(-1, p); b.writeInt32LE(-1, p + 4); b.writeInt32LE(-1, p + 8); if (!name && id < 0) return;
    const fits = (s: number) => !name || norm(n.person(s)) === norm(name) || loose(n.both(s)) === loose(name);
    let s = id >= 0 && id < db.nStaff && fits(id) ? id : -1;
    if (s < 0 && !name) throw new Bad(`staff_id ${id} is not in the database`);
    if (s < 0 && /\s/.test(name)) { const l = findPeople(name).filter(i => { const o = db.so(i), y = db.sbuf.readInt16LE(o + S.S_DOB + 2) || db.sbuf.readInt16LE(o + S.S_YOB); return y > 1800 && year - y >= 15 && year - y <= 75; }); if (l.length === 1) s = l[0]; }
    if (s >= 0) { const o = db.so(s); let f = db.sbuf.readInt32LE(o + S.S_FIRST), g = db.sbuf.readInt32LE(o + S.S_SECOND); if (f < 0 && g < 0) g = nameId("second", fit(n.person(s))); b.writeInt32LE(f, p); b.writeInt32LE(g, p + 4); b.writeInt32LE(s, p + 8); linked++; return; }
    const nm = fit(name); if (!nm) throw new Bad(`the name "${name}" has no letters that the game knows`);
    const i = nm.indexOf(" "); b.writeInt32LE(nameId("first", i < 0 ? nm : nm.slice(0, i)), p); if (i > 0) b.writeInt32LE(nameId("second", nm.slice(i + 1)), p + 4); asNames++;
  };

  // ---- the rows of the file, by competition, award or person
  interface Want { row: number; r: InRow; year: number; club?: number; loan?: number }
  const wants = tables.map(() => new Map<number, Want[]>()), broken = tables.map(() => new Set<number>()), all: string[] = [];
  const fail = (row: number, msg: string, t?: number, g?: number) => { all.push(`row ${row}: ${msg}`); if (t !== undefined && g !== undefined) broken[t].add(g); };
  const under = new Map<number, boolean>();
  const sideOf = (t: number, g: number) => { const teams = tables[t].nation; let u = under.get(g); if (teams && u === undefined) { const won = (tables[t].groups.get(g) ?? []).map(i => tables[t].old[i].readInt32LE(10)).filter(w => w >= db.nDom); under.set(g, (u = won.length ? won.filter(w => w >= db.nDom + half).length * 2 > won.length : /under|u-?2[13]/i.test(n.comp(g)))); } return { teams, under: !!u, nation: kind === "comp_history" ? n.compNation(g) : -1 }; };
  rows.forEach((r, i) => {
    if (i % 5000 === 0) progress("check", i, rows.length);
    const row = i + 2; let t = 0, g = -1;
    try {
      if (kind === "career_history") g = staffOf(r);
      else if (kind === "award_history") g = idByName(n.awards, whole(r.award_id, "award_id", -1, 1e6, -1), r.award ?? "", "award_id");
      else {
        const id = whole(r.comp_id, "comp_id", -1, 1e6, -1), base = n.clubComps.length; t = (r.type ?? "").trim() ? (/^nation/i.test(r.type) ? 1 : 0) : id >= base ? 1 : 0;
        g = t ? base + idByName(typeNames.nation, id < 0 ? -1 : id - base, r.competition ?? "", "comp_id") : idByName(typeNames.club, id, r.competition ?? "", "comp_id");
      }
      const w: Want = { row, r, year: whole(r.year, "year", 0, 2200) };
      if (kind === "career_history") {
        w.loan = whole(r.loan, "loan", 0, 1, 0);
        // a club number past the tables stands in some databases: the same number in the same season stays as it is
        const raw = whole(r.club_id, "club_id", -1, 2 ** 31 - 1, -1), keeps = !(r.club ?? "").trim() && raw >= 0 && (tables[0].groups.get(g) ?? []).some(k => tables[0].old[k].readInt32LE(10) === raw);
        w.club = keeps ? raw : clubOf(r, "club", { teams: false, under: false, nation: -1 });
      }
      const l = wants[t].get(g); if (l) l.push(w); else wants[t].set(g, [w]);
    } catch (e: any) { if (!(e instanceof Bad)) throw e; fail(row, e.message, g >= 0 ? t : undefined, g >= 0 ? g : undefined); }
  });

  // ---- the new rows of each group
  // add: an empty cell keeps what is there (votes of 0 too: CM 98/99 has none for many awards), and so does a part of the name that is there ("Weah", "Marco": CM 98/99 has many awards so)
  const empty = (r: InRow, c: string, id: string) => !(r[c] ?? "").trim() && !(r[c + id] ?? "").trim();
  const partOf = (now: string, name: string, id: string) => { const s = /^\d+$/.test(id) ? Number(id) : -1, w = now.split(/\s+/); if (s >= 0 && s < db.nStaff && loose(n.person(s)) === loose(name)) return false; return w.length > 1 && !/\s/.test(name.trim()) && [w[0], w[w.length - 1]].some(x => loose(x) === loose(name)); };
  const say = (t: number, b: Buffer): string => { const o = toRow(n, kind, b, tables[t].nation); return kind === "comp_history" ? `${o.year}: ${o.winner || "-"} / ${o["runner-up"] || "-"} / ${o.third || "-"}${o.host ? ` (${o.host})` : ""}` : kind === "award_history" ? `${o.year}: ${AWARD_PLACES.map(([c]) => `${o[c] || "-"}${o[c + "_value"] ? ` ${o[c + "_value"]}` : ""}`).join(" / ")}` : `${o.year}: ${o.club || "-"}${o.loan ? " (loan)" : ""} ${o.apps}/${o.goals}`; };
  const title = (g: number) => (kind === "comp_history" ? n.comp(g) : kind === "award_history" ? n.awards[g] : `${n.person(g)} #${g}`);
  let done = 0; const total = wants.reduce((a, m) => a + m.size, 0);
  tables.forEach((t, ti) => { for (const [g, list] of wants[ti]) {
    if (done++ % 2000 === 0) progress("check", done, total);
    if (mode === "replace" && broken[ti].has(g)) continue;   // one of its rows cannot be read: what the database has stays whole
    const old = (t.groups.get(g) ?? []).map(i => t.old[i]), used = new Set<number>(), pairs = new Map<number, Buffer>(), order: Buffer[] = [], side = sideOf(ti, g);
    const same = (w: Want, b: Buffer) => b.readInt16LE(8) === w.year && (kind !== "career_history" || (Math.max(-1, b.readInt32LE(10)) === w.club && (b[14] ? 1 : 0) === w.loan));
    for (const w of list) {
      const at = old.findIndex((b, i) => !used.has(i) && same(w, b)), was = at >= 0 ? old[at] : null, b = was ? Buffer.from(was) : Buffer.alloc(t.size);
      try {
        if (!was) { b.writeInt32LE(g, 4); b.writeInt16LE(w.year, 8); }
        if (kind === "career_history") {
          if (!was) { b.writeInt32LE(w.club!, 10); b[14] = w.loan ? 255 : 0; } b[15] = whole(w.r.apps, "apps", 0, 255, mode === "add" ? b[15] : 0); b[16] = whole(w.r.goals, "goals", 0, 255, mode === "add" ? b[16] : 0);
        } else if (kind === "comp_history") {
          const before = was ? toRow(n, kind, was, t.nation) : null;
          for (const [c, p] of COMP_PLACES) { if (c === "host" && !t.nation) { if (!was) b.writeInt32LE(-1, p); continue; } if (was && mode === "add" && empty(w.r, c, "_id")) continue; if (!cols.includes(c) && !cols.includes(c + "_id")) { if (!was) b.writeInt32LE(-1, p); continue; } if (before && String(before[c]) === (w.r[c] ?? "") && String(before[c + "_id"]) === (w.r[c + "_id"] ?? "")) continue; b.writeInt32LE(clubOf(w.r, c, c === "host" ? { teams: true, under: false, nation: -1 } : side), p); }
          if (!was && b.readInt32LE(10) < 0) throw new Bad("the winner is missing");
        } else {
          const before = was ? toRow(n, kind, was, false) : null;
          for (const [c, p] of AWARD_PLACES) {
            if ((cols.includes(c + "_value") && !(was && mode === "add" && /^0?$/.test((w.r[c + "_value"] ?? "").trim()))) || !was) b.writeInt32LE(whole(w.r[c + "_value"], c + "_value", -(2 ** 31), 2 ** 31 - 1, 0), p + 12);
            if (!cols.includes(c)) { if (!was) for (const q of [0, 4, 8]) b.writeInt32LE(-1, p + q); continue; }
            if (was && mode === "add" && (empty(w.r, c, "_staff_id") || partOf(String(before![c]), w.r[c] ?? "", w.r[c + "_staff_id"] ?? ""))) continue;
            const sid = cols.includes(c + "_staff_id") ? w.r[c + "_staff_id"] ?? "" : before ? String(before[c + "_staff_id"]) : "";
            if (before && String(before[c]) === (w.r[c] ?? "") && String(before[c + "_staff_id"]) === sid) continue;
            putPerson(b, p, (w.r[c] ?? "").trim(), whole(sid, c + "_staff_id", -1, 2 ** 31 - 1, -1), w.year);
          }
          if (!was && !(w.r.first ?? "").trim() && !(w.r.first_staff_id ?? "").trim()) throw new Bad("the winner is missing");
        }
      } catch (e: any) { if (!(e instanceof Bad)) throw e; fail(w.row, e.message, ti, g); continue; }
      if (at >= 0) { used.add(at); pairs.set(at, b); } order.push(b);
    }
    if (mode === "replace" && broken[ti].has(g)) continue;
    let now = mode === "replace" ? order : [...old.map((b, i) => pairs.get(i) ?? b), ...order.filter(b => ![...pairs.values()].includes(b))];
    const up = (l: Buffer[]) => l.every((b, i) => !i || l[i - 1].readInt16LE(8) <= b.readInt16LE(8)); if (up(old)) now = now.map((b, i) => ({ b, i })).sort((x, y) => x.b.readInt16LE(8) - y.b.readInt16LE(8) || x.i - y.i).map(x => x.b);
    if (now.length === old.length && now.every((b, i) => b.equals(old[i]))) continue;
    t.now.set(g, now); rep.groups++;
    const fresh = order.length - pairs.size, gone = mode === "replace" ? old.length - pairs.size : 0; rep.added += fresh; rep.removed += gone;
    const line = (o: string, w: string) => { if (rep.lines.length < SHOWN) rep.lines.push({ title: title(g), old: o, new: w }); };
    for (const [i, b] of pairs) if (!b.equals(old[i])) { rep.changed++; line(say(ti, old[i]), say(ti, b)); }
    const kept = new Set(pairs.values()); for (const b of order) if (!kept.has(b)) line("", say(ti, b)); if (gone) old.forEach((b, i) => { if (!pairs.has(i)) line(say(ti, b), ""); });
  } });
  if (opt.skipProblems) { rep.skipped = all.slice(0, SHOWN); rep.skippedCount = all.length; } else { rep.errors = all.slice(0, SHOWN); rep.errorCount = all.length; }
  if (opt.skipProblems && mode === "replace") { const k = broken.reduce((a, s) => a + s.size, 0); if (k) rep.notes.push(`${k} competitions, awards or people have a row with a problem: their history stays as it was.`); }
  rep.notes.push(...clubs.notes("club")); if (moved) rep.notes.push(`${moved} rows: the staff_id belongs to somebody else in this database, so the person was found by name and date of birth.`);
  if (linked || asNames) rep.notes.push(`People in awards: ${linked} are in the database, ${asNames} go in as names only.`);

  // ---- the new tables
  const before = kind === "comp_history" ? new Set(historyKeyProblems(db)) : new Set<string>(), out = new Map<number, Buffer>(); let from = 0;
  if (tables.some(t => t.now.size)) for (const t of tables) {
    const at = new Map<number, number>(), list: Buffer[] = [];
    for (const b of t.old) { const g = b.readInt32LE(4), l = t.now.get(g); if (!l) { list.push(b); continue; } const k = at.get(g) ?? 0; at.set(g, k + 1); if (k < l.length) list.push(l[k]); }
    for (const [g, l] of t.now) list.push(...l.slice(at.get(g) ?? 0));
    const b = Buffer.concat(list); for (let i = 0; i < list.length; i++) b.writeInt32LE(from + i, i * t.size); if (t.size === CH) from += list.length;   // the national history carries on after the club history
    if (!list.length) continue; out.set(t.tid, b); db.extra.set(t.file, b); if (db.byTid.has(t.tid)) db.setIndex(t.tid, list.length);
  }
  // the game takes the last holders into its cups
  if (kind === "comp_history") {
    for (const p of historyKeyProblems(db)) if (!before.has(p)) { rep.errors.push(`the game asks for a last winner: ${p}`); rep.errorCount++; }
    for (const [g, now] of tables[0].now) {
      const last = (l: Buffer[]) => l.reduce<Buffer | null>((m, b) => (!m || b.readInt16LE(8) >= m.readInt16LE(8) ? b : m), null), a = last((tables[0].groups.get(g) ?? []).map(i => tables[0].old[i])), b = last(now); if (!b || a?.equals(b)) continue;
      for (const p of [10, 14]) { const c = b.readInt32LE(p); if (c >= 0 && c < db.nDom && (!a || a.readInt32LE(p) !== c) && db.cbuf.readInt32LE(c * S.CLUB_SIZE + S.C_NATION) < 0) { rep.errors.push(`${n.comp(g)} ${b.readInt16LE(8)}: ${db.clubName(c)} has no nation. The game takes the last holders into its cups and stops with such a club. Give the club a nation first.`); rep.errorCount++; } }
    }
  }
  rep.ok = !rep.errorCount;
  if (!apply || !rep.ok || !out.size) return rep;
  const names = { first: db.names.first.length, second: db.names.second.length };
  rep.backup = db.save() ?? ""; rep.applied = true;
  const c = new Database(dir), bad = `restore the backup ${rep.backup}!`; if (c.problems.length) throw new CMError(`verification failed (${c.problems.join("; ")}) - ${bad}`);
  for (const t of tables) { const b = out.get(t.tid); if (b && (!read(dir, t.file).equals(b) || (c.byTid.has(t.tid) && c.byTid.get(t.tid)!.count !== b.length / t.size))) throw new CMError(`verification failed for ${t.file} - ${bad}`); }
  if (c.names.first.length !== names.first || c.names.second.length !== names.second) throw new CMError(`verification failed for the names - ${bad}`);
  return rep;
}
