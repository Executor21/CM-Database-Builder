// Compare / merge of the tables that are not people (3.0.19): clubs, nations, competitions, stadiums, cities, officials, colours.
// Another database (A, usually older or from another author) is compared with the current one (B), row by row. A row is the same
// row when its key is the same (clubs, nations, competitions, colours: the long name; stadiums: name + city; cities: name + nation;
// officials: name + nation + date of birth). For each field of the table the values are shown as text (a link as the NAME of what
// it points to, so two databases with different numbers compare). Merge brings the values of A into B for the rows you choose, in
// one backup. It only changes fields of rows that exist in both; a row that exists only in A is listed but not added (a new club,
// nation or competition needs people, history and counters that only the editor's own screens make).
import * as fs from "fs";
import { CMError, norm } from "./binary";
import { Database, readJournal } from "./database";
import { dateGet } from "./dates";
import { decodeText, encodeText } from "./text";
import * as S from "./schema";
import { progress } from "./progress";
import { divisionProblems } from "./rules";

export type TableName = "clubs" | "nations" | "club_comps" | "nation_comps" | "stadiums" | "cities" | "officials" | "colours";
export const TABLES: TableName[] = ["clubs", "nations", "club_comps", "nation_comps", "stadiums", "cities", "officials", "colours"];

type Kind = "i8" | "u8" | "i16" | "i32" | "dbl" | "txt" | "bool";
type Ref = "nation" | "comp" | "none";
interface Fld { name: string; off: number; kind: Kind; len?: number; ref?: Ref; /** shown value = raw / div (clubs' reputation) */ div?: number }
interface Spec { file: string; size: number; flds: Fld[]; count: (db: Database, b: Buffer) => number; key: (db: Database, b: Buffer, i: number, cities: string[]) => string; label: (db: Database, b: Buffer, i: number) => string }

const T = (b: Buffer, o: number, n: number) => decodeText(b, o, n);
const fld = (name: string, off: number, kind: Kind, len?: number, ref: Ref = "none", div?: number): Fld => ({ name, off, kind, len, ref, div });
const OFFICIAL_ATTRS = ["allowing_flow", "discipline", "important_matches", "pressure", "refereeing", "running_line", "time_keeping"];

const SPECS: Record<TableName, Spec> = {
  clubs: { file: "club.dat", size: S.CLUB_SIZE, count: db => db.nDom, key: (_d, b, i) => norm(T(b, i * S.CLUB_SIZE + S.C_NAME, 51)), label: (_d, b, i) => T(b, i * S.CLUB_SIZE + S.C_NAME, 51),
    flds: [fld("short_name", S.C_SHORT, "txt", 26), fld("nation", S.C_NATION, "i32", 0, "nation"), fld("division", S.C_DIV, "i32", 0, "comp"), fld("last_division", S.C_LASTDIV, "i32", 0, "comp"),
      fld("last_position", S.C_LASTPOS, "i8"), fld("reserve_division", S.C_RESDIV, "i32", 0, "comp"), fld("professional_status", S.C_PROSTATUS, "i8"), fld("cash", S.C_CASH, "i32"),
      fld("attendance", S.C_ATT, "i32"), fld("min_attendance", S.C_MINATT, "i32"), fld("max_attendance", S.C_MAXATT, "i32"), fld("training", S.C_TRAINING, "i8"),
      fld("reputation", S.C_REP, "i16", 0, "none", 500), fld("plc", S.C_PLC, "i8")] },
  nations: { file: "nation.dat", size: S.NATION_SIZE, count: db => db.nations.length, key: (_d, b, i) => norm(T(b, i * S.NATION_SIZE + S.N_NAME, 51)), label: (_d, b, i) => T(b, i * S.NATION_SIZE + S.N_NAME, 51),
    flds: [fld("short_name", 56, "txt", 26), fld("three", 83, "txt", 4), fld("nationality", 87, "txt", 26), fld("sub_region", 117, "i8"), fld("region", 118, "i8"), fld("development", 126, "i8"),
      fld("eu", 127, "i8"), fld("importance", 132, "i8"), fld("standard", 133, "u8"), fld("reputation", 142, "i16"), fld("fifa_points", 168, "dbl"),
      ...[0, 1, 2, 3, 4, 5].map(k => fld(`uefa_${k + 1}`, 224 + 8 * k, "dbl"))] },
  club_comps: comp("club_comp.dat"), nation_comps: comp("nation_comp.dat"),
  stadiums: { file: "stadium.dat", size: 78, count: (_d, b) => b.length / 78, key: (_d, b, i, c) => norm(T(b, i * 78 + 4, 51)) + "|" + norm(c[b.readInt32LE(i * 78 + 56)] ?? ""), label: (_d, b, i) => T(b, i * 78 + 4, 51),
    flds: [fld("capacity", 60, "i32"), fld("seating", 64, "i32"), fld("expansion", 68, "i32"), fld("roof", 76, "bool"), fld("heating", 77, "bool")] },
  cities: { file: "city.dat", size: 56, count: (_d, b) => b.length / 56, key: (d, b, i) => norm(T(b, i * 56 + 4, 26)) + "|" + norm(d.nationName(b.readInt32LE(i * 56 + 31))), label: (_d, b, i) => T(b, i * 56 + 4, 26),
    flds: [fld("latitude", 35, "dbl"), fld("longitude", 43, "dbl"), fld("attraction", 51, "u8"), fld("weather", 52, "i32")] },
  officials: { file: "officials.dat", size: 43, count: (_d, b) => b.length / 43, key: (d, b, i) => norm(offName(d, b, i)) + "|" + norm(d.nationName(b.readInt32LE(i * 43 + 22))) + "|" + dateGet(b, i * 43 + 12), label: (d, b, i) => offName(d, b, i),
    flds: [fld("ca", 30, "i16"), fld("pa", 32, "i16"), fld("reputation", 34, "i16"), ...OFFICIAL_ATTRS.map((n, k) => fld(n, 36 + k, "u8"))] },
  colours: { file: "colour.dat", size: 58, count: (_d, b) => b.length / 58, key: (_d, b, i) => norm(T(b, i * 58 + 4, 51)), label: (_d, b, i) => T(b, i * 58 + 4, 51),
    flds: [fld("r", 55, "u8"), fld("g", 56, "u8"), fld("b", 57, "u8")] },
};
function comp(file: string): Spec {
  return { file, size: S.COMP_SIZE, count: (_d, b) => b.length / S.COMP_SIZE, key: (_d, b, i) => norm(T(b, i * S.COMP_SIZE + 4, 51)), label: (_d, b, i) => T(b, i * S.COMP_SIZE + 4, 51),
    flds: [fld("short_name", 56, "txt", 26), fld("three", 83, "txt", 4), fld("nation", 93, "i32", 0, "nation"), fld("reputation", 105, "i16")] };
}
function offName(db: Database, b: Buffer, i: number): string { return `${db.nameText("first", b.readInt32LE(i * 43 + 4))} ${db.nameText("second", b.readInt32LE(i * 43 + 8))}`.trim(); }

function load(dir: string, file: string): Buffer { const p = dir + "/" + file; return fs.existsSync(p) ? fs.readFileSync(p) : Buffer.alloc(0); }
function cityNames(dir: string): string[] { const c = load(dir, "city.dat"); return Array.from({ length: c.length / 56 }, (_, i) => T(c, i * 56 + 4, 26)); }

/** the value of a field as text (a link as the name it points to) */
function show(db: Database, b: Buffer, o: number, f: Fld): string {
  switch (f.kind) {
    case "txt": return T(b, o + f.off, f.len ?? 26);
    case "bool": return b[o + f.off] ? "1" : "0";
    case "u8": return String(b[o + f.off]);
    case "i8": return String(b.readInt8(o + f.off));
    case "i16": { const v = b.readInt16LE(o + f.off); return String(f.div ? Math.trunc(v / f.div) : v); }
    case "dbl": return String(Math.round(b.readDoubleLE(o + f.off) * 1e6) / 1e6);
    case "i32": { const v = b.readInt32LE(o + f.off); return f.ref === "nation" ? db.nationName(v) : f.ref === "comp" ? db.compName(v) : String(v); }
  }
}

export interface TableDiff { field: string; a: string; b: string }
export interface TableRow { key: string; name: string; status: "CHANGED" | "ONLY IN FIRST" | "ONLY IN CURRENT"; idA: number; idB: number; diffs: TableDiff[] }
export interface TableCompare { table: TableName; same: number; changed: number; onlyA: number; onlyB: number; rows: TableRow[] }

interface Side { db: Database; buf: Buffer; spec: Spec; keys: Map<string, number>; dup: Map<string, number> }
/** club names that stand more than once in one of the two databases: these clubs are paired by name and nation */
function twice(...dirs: string[]): Set<string> { const out = new Set<string>(); for (const d of dirs) { const seen = new Set<string>(); for (const n of new Database(d).clubNames) { const k = norm(n); if (seen.has(k)) out.add(k); seen.add(k); } } return out; }
function side(dir: string, table: TableName, both?: Set<string>): Side {
  const db = new Database(dir), spec = SPECS[table], buf = table === "clubs" ? db.cbuf : table === "nations" ? db.nbuf : load(dir, spec.file), cities = table === "stadiums" ? cityNames(dir) : [];
  const keys = new Map<string, number>(), dup = new Map<string, number>(), n = spec.count(db, buf);
  for (let i = 0; i < n; i++) {
    let k = spec.key(db, buf, i, cities);
    if (both?.has(k)) k += "|" + norm(db.nationName(buf.readInt32LE(i * S.CLUB_SIZE + S.C_NATION)));
    const c = dup.get(k) ?? 0; dup.set(k, c + 1); if (c) k += "#" + c;     // clubs with the same name: the first with the first
    keys.set(k, i);
  }
  return { db, buf, spec, keys, dup };
}

/** compares the table of the other database (A) with the current one (B) */
export function compareTable(dirA: string, dirB: string, table: TableName): TableCompare {
  progress("collect", 0, 0, true);
  const both = table === "clubs" ? twice(dirA, dirB) : undefined, a = side(dirA, table, both), b = side(dirB, table, both), rows: TableRow[] = [];
  let same = 0, changed = 0, onlyA = 0, onlyB = 0;
  for (const [k, ia] of a.keys) {
    const ib = b.keys.get(k);
    if (ib === undefined) { onlyA++; rows.push({ key: k, name: a.spec.label(a.db, a.buf, ia), status: "ONLY IN FIRST", idA: ia, idB: -1, diffs: [] }); continue; }
    const diffs: TableDiff[] = [];
    for (const f of a.spec.flds) {
      const x = show(a.db, a.buf, ia * a.spec.size, f), y = show(b.db, b.buf, ib * b.spec.size, f);
      if (x !== y) diffs.push({ field: f.name, a: x, b: y });
    }
    if (diffs.length) { changed++; rows.push({ key: k, name: b.spec.label(b.db, b.buf, ib), status: "CHANGED", idA: ia, idB: ib, diffs }); } else same++;
  }
  for (const [k, ib] of b.keys) if (!a.keys.has(k)) { onlyB++; rows.push({ key: k, name: b.spec.label(b.db, b.buf, ib), status: "ONLY IN CURRENT", idA: -1, idB: ib, diffs: [] }); }
  return { table, same, changed, onlyA, onlyB, rows };
}

/** writes a field of A into B; returns an error text, or "" */
function put(a: Side, ia: number, b: Side, ib: number, f: Fld): string {
  const oa = ia * a.spec.size, ob = ib * b.spec.size, src = a.buf, dst = b.buf;
  switch (f.kind) {
    case "txt": {
      const t = T(src, oa + f.off, f.len ?? 26);
      let enc: Buffer; try { enc = encodeText(t, f.len ?? 26); } catch (e: any) { return `${f.name}: ${e.message}`; }
      dst.fill(0, ob + f.off, ob + f.off + (f.len ?? 26)); enc.copy(dst, ob + f.off, 0, f.len ?? 26); return "";
    }
    case "bool": dst[ob + f.off] = src[oa + f.off] ? 255 : 0; return "";
    case "u8": dst[ob + f.off] = src[oa + f.off]; return "";
    case "i8": dst.writeInt8(src.readInt8(oa + f.off), ob + f.off); return "";
    case "i16": dst.writeInt16LE(src.readInt16LE(oa + f.off), ob + f.off); return "";
    case "dbl": dst.writeDoubleLE(src.readDoubleLE(oa + f.off), ob + f.off); return "";
    case "i32": {
      const v = src.readInt32LE(oa + f.off);
      if (f.ref === "none") { dst.writeInt32LE(v, ob + f.off); return ""; }
      const name = f.ref === "nation" ? a.db.nationName(v) : a.db.compName(v);
      if (!name) { if (v < 0) { dst.writeInt32LE(v, ob + f.off); return ""; } return `${f.name}: ${v} is not a row of the other database`; }
      const id = f.ref === "nation" ? b.db.nationId.get(norm(name)) : b.db.compId.get(norm(name));
      if (id === undefined) return `${f.name}: "${name}" is not in this database`;
      dst.writeInt32LE(id, ob + f.off); return "";
    }
  }
}

export interface TableMergeResult { updated: number; fields: number; skipped: string[]; backup: string }
/**
 * Brings the values of the other database (A) into the current one (B) for the rows with these keys (see compareTable). A club that
 * changes nation moves the nations' club counters with it; a club that changes division keeps the game's fixed league sizes.
 */
export function mergeTable(dirA: string, dirB: string, table: TableName, keys: string[] | "all-changed", fieldsOnly?: string[]): TableMergeResult {
  { const j = readJournal(dirB); if (j) throw new CMError(`an earlier write to this database was interrupted - restore the backup ${j.backup} first`); }
  const cmp = compareTable(dirA, dirB, table), want = keys === "all-changed" ? null : new Set(keys);
  const a = side(dirA, table), b = side(dirB, table);
  if (b.db.problems.length) throw new CMError("the database is damaged: " + b.db.problems.join("; "));
  const skipped: string[] = []; let updated = 0, fields = 0;
  const stays = table === "clubs" && (!fieldsOnly || fieldsOnly.includes("division")) ? divisionsThatStay(a, b, cmp.rows.filter(r => r.status === "CHANGED" && (!want || want.has(r.key)))) : new Map<number, string>();
  for (const r of cmp.rows) {
    if (r.status !== "CHANGED" || (want && !want.has(r.key))) continue;
    let any = false;
    for (const d of r.diffs) {
      if (fieldsOnly && !fieldsOnly.includes(d.field)) continue;
      const f = a.spec.flds.find(x => x.name === d.field)!;
      if (table === "clubs" && f.name === "nation") {                        // the nations count their clubs
        const o = r.idB * S.CLUB_SIZE, old = b.db.cbuf.readInt32LE(o + S.C_NATION), nid = b.db.nationId.get(norm(d.a));
        if (nid === undefined) { skipped.push(`${r.name}: nation "${d.a}" is not in this database`); continue; }
        b.db.cbuf.writeInt32LE(nid, o + S.C_NATION);
        for (const [n, dl] of [[old, -1], [nid, 1]]) if (n >= 0 && n < b.db.nations.length) { const p = n * S.NATION_SIZE + S.N_CLUBS; b.db.nbuf.writeInt16LE(Math.max(0, b.db.nbuf.readInt16LE(p) + dl), p); }
        b.db.dirty.add("nation.dat"); any = true; fields++; continue;
      }
      if (table === "clubs" && ["division", "last_division", "reserve_division"].includes(f.name)) {
        const v = a.db.compName(a.buf.readInt32LE(r.idA * S.CLUB_SIZE + f.off)), id = v ? b.db.compId.get(norm(v)) : -1;
        if (id === undefined) { skipped.push(`${r.name}: ${f.name} "${v}" is not in this database`); continue; }
        if (f.name === "division") {
          const mv = stays.get(r.idB);
          if (mv) { skipped.push(`${r.name}: ${mv}`); continue; }
        }
      }
      const err = put(a, r.idA, b, r.idB, f);
      if (err) { skipped.push(`${r.name}: ${err}`); continue; }
      any = true; fields++;
    }
    if (any) updated++;
  }
  if (!updated) return { updated: 0, fields: 0, skipped, backup: "" };
  const file = b.spec.file;
  if (table === "clubs") b.db.dirty.add("club.dat"); else if (table === "nations") b.db.dirty.add("nation.dat"); else b.db.extra.set(file, b.buf);
  const backup = b.db.save() ?? "";
  const chk = new Database(dirB);
  if (chk.problems.length) throw new CMError(`verification failed (${chk.problems.join("; ")}) - restore the backup ${backup}!`);
  return { updated, fields, skipped, backup };
}

/** The clubs that cannot change division, and why. All moves are looked at together, so clubs that change places between two divisions can go;
 *  when a division would end up with too few or too many, moves are left out until it fits. */
function divisionsThatStay(a: Side, b: Side, rows: TableRow[]): Map<number, string> {
  const moves = new Map<number, number>(), out = new Map<number, string>();
  for (const r of rows) if (r.diffs.some(d => d.field === "division")) { const v = a.db.compName(a.buf.readInt32LE(r.idA * S.CLUB_SIZE + S.C_DIV)), id = v ? b.db.compId.get(norm(v)) : -1; if (id !== undefined) moves.set(r.idB, id); }
  for (;;) {
    const p = divisionProblems(b.db, moves).find(x => x.clubs.length); if (!p) return out;
    const c = p.clubs[p.clubs.length - 1]; moves.delete(c); out.set(c, p.text);
  }
}
