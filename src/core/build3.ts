// CM Database Builder 1.7: new stadiums, cities and club competitions (rows added at the end of the table, the ids that follow are moved).
import * as fs from "fs";
import * as path from "path";
import { CMError, norm } from "../cm0102-core/db/binary";
import { Database, readJournal } from "../cm0102-core/db/database";
import { decodeText, encodeText } from "../cm0102-core/db/text";
import * as S from "../cm0102-core/db/schema";
import { readExeInfo } from "./names";

const noJournal = (dir: string) => { const j = readJournal(dir); if (j) throw new CMError(`an earlier write to this database was interrupted - restore the backup ${j.backup} first`); };
const healthy = (db: Database) => { if (db.problems.length) throw new CMError("the database is damaged: " + db.problems.join("; ")); };
const readOpt = (dir: string, f: string) => { const p = path.join(dir, f); return fs.existsSync(p) ? fs.readFileSync(p) : null; };
const ST = 78, CI = 56, CO = 107, T_STADIUM = 5, T_CITY = 21, T_CLUBCOMP = 12;
function text(v: unknown, n: number, what: string, need = true): string { const t = String(v ?? "").trim(); if (!t && need) throw new CMError(`${what} is needed`); if (t.length > n - 1) throw new CMError(`${what} is longer than ${n - 1} letters`); return t; }
function num(v: unknown, what: string, lo: number, hi: number, dflt?: number): number { const s = String(v ?? "").trim().replace(",", "."); if (s === "" && dflt !== undefined) return dflt; const n = Number(s); if (s === "" || !Number.isFinite(n) || n < lo || n > hi) throw new CMError(`${what} must be a number ${lo} to ${hi}`); return n; }
const hashId = (v: string, what: string, max: number) => { const m = /\(#(\d+)\)\s*$/.exec(String(v ?? "").trim()); if (!m || Number(m[1]) >= max) throw new CMError(`pick the ${what} from the list`); return Number(m[1]); };

/** the row of a stadium (stadium.dat) and of a city (city.dat) */
export function stadiumRow(id: number, name: string, city: number, capacity: number, seating: number, expansion: number, roof: boolean, heating: boolean): Buffer {
  const r = Buffer.alloc(ST); r.writeInt32LE(id, 0); encodeText(name, 51).copy(r, 4); r.writeInt32LE(city, 56); r.writeInt32LE(capacity, 60); r.writeInt32LE(seating, 64); r.writeInt32LE(expansion, 68); r.writeInt32LE(-2, 72);
  r[76] = roof ? 255 : 0; r[77] = heating ? 255 : 0; return r;
}
export function cityRow(id: number, name: string, nation: number, latitude: number, longitude: number, attraction: number, weather: number): Buffer {
  const r = Buffer.alloc(CI); r.writeInt32LE(id, 0); encodeText(name, 26).copy(r, 4); r[30] = 0xff; r.writeInt32LE(nation, 31); r.writeDoubleLE(latitude, 35); r.writeDoubleLE(longitude, 43); r[51] = attraction; r.writeInt32LE(weather, 52); return r;
}

/** a new stadium at the end of stadium.dat. fields: name, city ("Name, Nation (#id)" from the list), capacity, seating, expansion, roof, heating */
export function addStadium(dir: string, f: Record<string, string>): { id: number; backup: string } {
  noJournal(dir); const db = new Database(dir); healthy(db);
  const st = readOpt(dir, "stadium.dat"), ci = readOpt(dir, "city.dat");
  if (!st || !ci) throw new CMError("stadium.dat or city.dat is not in the database folder");
  const name = text(f.name, 51, "the name"), city = hashId(f.city, "city", ci.length / CI);
  const cap = num(f.capacity, "capacity", 0, 500000, 10000), seat = num(f.seating, "seating", 0, 500000, cap), exp = num(f.expansion, "expansion", 0, 500000, 0);
  if (seat > cap) throw new CMError("seating cannot be more than the capacity");
  const id = st.length / ST, r = stadiumRow(id, name, city, cap, seat, exp, f.roof === "1", f.heating === "1");
  const all = Buffer.concat([st, r]); db.extra.set("stadium.dat", all); db.setIndex(T_STADIUM, id + 1);
  const backup = db.save() ?? "";
  if (readOpt(dir, "stadium.dat")!.length !== all.length || new Database(dir).problems.length) throw new CMError(`verification failed - restore the backup ${backup}!`);
  return { id, backup };
}

/** a new city at the end of city.dat. fields: name, nation, latitude, longitude, attraction, weather (region number, -2 none) */
export function addCity(dir: string, f: Record<string, string>): { id: number; backup: string } {
  noJournal(dir); const db = new Database(dir); healthy(db);
  const ci = readOpt(dir, "city.dat"); if (!ci) throw new CMError("city.dat is not in the database folder");
  const name = text(f.name, 26, "the name"), nat = db.nationId.get(norm(String(f.nation ?? "")));
  if (nat === undefined) throw new CMError(`nation "${f.nation}" is not in the database`);
  const lat = num(f.latitude, "latitude", -90, 90), lon = num(f.longitude, "longitude", -180, 180), att = num(f.attraction, "attraction", 0, 20, 10);
  const w = /^\s*(-?\d+)/.exec(String(f.weather ?? "-2")); if (!w) throw new CMError("pick the weather region from the list");
  const id = ci.length / CI, r = cityRow(id, name, nat, lat, lon, att, Number(w[1]));
  const all = Buffer.concat([ci, r]); db.extra.set("city.dat", all); db.setIndex(T_CITY, id + 1);
  const backup = db.save() ?? "";
  if (readOpt(dir, "city.dat")!.length !== all.length || new Database(dir).problems.length) throw new CMError(`verification failed - restore the backup ${backup}!`);
  return { id, backup };
}

/**
 * A new club competition (a copy of another one: its settings come from `like`, or from a competition of the nation). club_comp.dat and nation_comp.dat
 * are one id space (club competitions first), so the ids of the national competitions move up by one everywhere they are used.
 * fields: name, short, three, nation (empty = none), like (name of a competition to copy)
 */
export function addCompetition(dir: string, f: Record<string, string>): { id: number; notes: string[]; backup: string } {
  noJournal(dir); const db = new Database(dir); healthy(db);
  if (db.index.readInt32LE(0) > 0) throw new CMError("index.dat has reserve national competitions (header field above 0): this database cannot get new competitions");
  const cc = readOpt(dir, "club_comp.dat"), nc = readOpt(dir, "nation_comp.dat");
  if (!cc || !nc) throw new CMError("club_comp.dat or nation_comp.dat is not in the database folder");
  const M0 = cc.length / CO, NC = nc.length / CO;
  const name = text(f.name, 51, "the name"), short = text(f.short || name.slice(0, 25), 26, "the short name"), three = text(f.three || name.replace(/[^A-Za-z]/g, "").slice(0, 3), 4, "the three-letter name").toUpperCase();
  for (const b of [cc, nc]) for (let i = 0; i < b.length / CO; i++) if (norm(decodeText(b, i * CO + 4, 51)) === norm(name)) throw new CMError(`a competition called "${name}" exists already`);
  let nat = -1; if (String(f.nation ?? "").trim()) { const n = db.nationId.get(norm(f.nation)); if (n === undefined) throw new CMError(`nation "${f.nation}" is not in the database`); nat = n; }
  let base = -1;
  if (String(f.like ?? "").trim()) { for (let i = 0; i < M0; i++) if (norm(decodeText(cc, i * CO + 4, 51)) === norm(f.like)) base = i; if (base < 0) throw new CMError(`the competition to copy, "${f.like}", is not a club competition of the database`); }
  if (base < 0) for (let i = 0; i < M0; i++) if (nat >= 0 && cc.readInt32LE(i * CO + 93) === nat && /\bcup\b/i.test(decodeText(cc, i * CO + 4, 51))) { base = i; break; }
  if (base < 0) for (let i = 0; i < M0; i++) if (cc.readInt32LE(i * CO + 93) === nat) { base = i; break; }
  if (base < 0) base = 0;
  const row = Buffer.from(cc.subarray(base * CO, (base + 1) * CO));
  row.writeInt32LE(M0, 0); encodeText(name, 51).copy(row, 4); encodeText(short, 26).copy(row, 56); encodeText(three, 4).copy(row, 83);
  row.writeInt32LE(nat, 93); if (nat >= 0) row.writeInt32LE(db.nbuf.readInt32LE(nat * S.NATION_SIZE + 113), 89);
  const sh = (v: number) => v >= M0 && v < M0 + NC ? v + 1 : v;
  const ncNew = Buffer.from(nc); for (let i = 0; i < NC; i++) ncNew.writeInt32LE(sh(ncNew.readInt32LE(i * CO)), i * CO);
  for (const b of [db.cbuf, db.ncbuf]) for (let i = 0; i + S.CLUB_SIZE <= b.length; i += S.CLUB_SIZE) for (const o of [S.C_DIV, S.C_LASTDIV, S.C_RESDIV]) b.writeInt32LE(sh(b.readInt32LE(i + o)), i + o);
  db.dirty.add("club.dat"); db.dirty.add("nat_club.dat");
  for (const hf of ["club_comp_history.dat", "nation_comp_history.dat"]) { const h = readOpt(dir, hf); if (!h) continue; const x = Buffer.from(h); for (let i = 0; i + 26 <= x.length; i += 26) x.writeInt32LE(sh(x.readInt32LE(i + 4)), i + 4); db.extra.set(hf, x); }
  db.extra.set("club_comp.dat", Buffer.concat([cc, row])); db.extra.set("nation_comp.dat", ncNew); db.setIndex(T_CLUBCOMP, M0 + 1);
  const backup = db.save() ?? "";
  const c = new Database(dir);
  if (c.problems.length || c.comps[M0] !== name) throw new CMError(`verification failed - restore the backup ${backup}!`);
  return { id: M0, notes: [`Competition "${name}" added (like "${decodeText(cc, base * CO + 4, 51)}"). The ${NC} competitions of national teams moved up by one id.`, "A new competition has no clubs and no history: give it clubs through their Division (Clubs tab), and add its rules in the game only through a league the game already has."], backup };
}

/** stadium of a club as "Name — City (#id)" for the picker, or "" */
export function edClubStadium(dir: string, cid: number): { label: string; id: number } {
  const db = new Database(dir); if (!(cid >= 0 && cid < db.nDom)) throw new CMError(`club_id ${cid} does not exist`);
  const id = db.cbuf.readInt32LE(cid * S.CLUB_SIZE + 105), st = readOpt(dir, "stadium.dat") ?? Buffer.alloc(0);
  if (!(id >= 0 && id < st.length / ST)) return { label: "", id: -1 };
  const ci = readOpt(dir, "city.dat") ?? Buffer.alloc(0), c = st.readInt32LE(id * ST + 56);
  let city = "?"; if (c >= 0 && c < ci.length / CI) { const nat = db.nationName(ci.readInt32LE(c * CI + 31)); city = `${decodeText(ci, c * CI + 4, 26)}${nat ? ", " + nat : ""}`; }
  return { label: `${decodeText(st, id * ST + 4, 51)} — ${city} (#${id})`, id };
}

// ---------------------------------------------------------------- Staff preferences (favourite / disliked clubs and people)
const personLabel = (db: Database, s: number) => s >= 0 && s < db.nStaff ? `${db.fullName(s)} (id ${s})` : "";
export function edPrefsGet(dir: string, sid: number) {
  const db = new Database(dir), o = db.prefsOff(sid);
  if (o < 0) return { has: false, clubs: [] as string[], staff: [] as string[] };
  const b = db.sbuf;
  return { has: true, clubs: [0, 1, 2, 3, 4, 5].map(i => db.clubName(b.readInt32LE(o + 4 * i))), staff: [0, 1, 2, 3, 4, 5].map(i => personLabel(db, b.readInt32LE(o + 24 + 4 * i))) };
}
export function edPrefsSave(dir: string, sid: number, f: { clubs: string[]; staff: string[] }) {
  noJournal(dir); const db = new Database(dir); healthy(db);
  const o = db.prefsOff(sid); if (o < 0) throw new CMError("this person has no preferences record");
  const ids: number[] = [], sids: number[] = [];
  for (const t of f.clubs.slice(0, 6)) { const v = String(t ?? "").trim(); if (!v) { ids.push(-1); continue; } const id = db.clubId.get(norm(v)); if (id === undefined) throw new CMError(`club "${v}" is not in the database`); ids.push(id); }
  for (const t of f.staff.slice(0, 6)) {
    const v = String(t ?? "").trim(); if (!v) { sids.push(-1); continue; }
    const m = /\(id (\d+)\)\s*$/.exec(v) ?? /^(\d+)$/.exec(v); if (!m) throw new CMError(`pick the person "${v}" as Name (id 123) or the id number`);
    if (Number(m[1]) >= db.nStaff) throw new CMError(`person ${m[1]} does not exist`); sids.push(Number(m[1]));
  }
  ids.forEach((v, i) => db.sbuf.writeInt32LE(v, o + 4 * i)); sids.forEach((v, i) => db.sbuf.writeInt32LE(v, o + 24 + 4 * i));
  db.dirty.add("staff.dat");
  const backup = db.save() ?? "";
  const c = new Database(dir), o2 = c.prefsOff(sid);
  if (c.problems.length || c.sbuf.readInt32LE(o2) !== ids[0]) throw new CMError(`verification failed - restore the backup ${backup}!`);
  return { ok: true, errors: [] as string[], backup };
}

// ---------------------------------------------------------------- Save Database As
/** copies the database folder to an empty folder (every file; the new exe made by the renames goes next to the new Data folder) */
export function saveDatabaseAs(dir: string, out: string): { files: number; notes: string[] } {
  noJournal(dir);
  const a = path.resolve(dir), b = path.resolve(out);
  if (a.toLowerCase() === b.toLowerCase()) throw new CMError("choose another folder");
  if (b.toLowerCase().startsWith(a.toLowerCase() + path.sep)) throw new CMError("the new folder cannot be inside the database folder");
  fs.mkdirSync(b, { recursive: true });
  if (fs.readdirSync(b).length) throw new CMError(`${b} is not empty: choose a new or empty folder`);
  let n = 0; const notes: string[] = [];
  for (const f of fs.readdirSync(a)) { const s = path.join(a, f); if (fs.statSync(s).isFile()) { fs.copyFileSync(s, path.join(b, f)); n++; } }
  const l = readExeInfo(a);
  if (l.exe) {
    const x = path.join(path.dirname(a), l.exe), y = path.join(path.dirname(b), l.exe);
    if (fs.existsSync(x) && !fs.existsSync(y)) { fs.copyFileSync(x, y); notes.push(`The new exe ${l.exe} was copied next to the new Data folder.`); }
  }
  return { files: n, notes };
}
