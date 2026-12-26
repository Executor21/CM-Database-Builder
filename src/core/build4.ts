// CM Database Builder 2.0: Delete Item (club, stadium, city, person) and the small forms of the Editor that were missing (board, nation languages,
// nation contract of a person, player_setup.cfg lines).
// A row of a table cannot just be cut out: every id after it moves down by one, so every place that holds such an id is moved with it. Where an id is
// used somewhere that would be left pointing to nothing, the delete is REFUSED with the reason, and the user changes that first.
import * as fs from "fs";
import * as path from "path";
import { CMError, norm } from "../cm0102-core/db/binary";
import { Database, readJournal } from "../cm0102-core/db/database";
import { decodeText } from "../cm0102-core/db/text";
import { LINKS, moveLinks, type LinkTarget } from "../cm0102-core/db/links";
import { KEY_SLOTS } from "../cm0102-core/db/gamekeys";
import * as S from "../cm0102-core/db/schema";
import { CONFIG } from "../cm0102-core/db/config";

const ST = 78, CI = 56, CO = 107, T_CLUB = 0, T_STADIUM = 5, T_CITY = 21;
const noJournal = (dir: string) => { const j = readJournal(dir); if (j) throw new CMError(`an earlier write to this database was interrupted - restore the backup ${j.backup} first`); };
const healthy = (db: Database) => { if (db.problems.length) throw new CMError("the database is damaged: " + db.problems.join("; ")); };
const readOpt = (dir: string, f: string): Buffer | null => { const p = path.join(dir, f); return fs.existsSync(p) ? Buffer.from(fs.readFileSync(p)) : null; };
const list = (a: string[], n = 4) => a.slice(0, n).join(", ") + (a.length > n ? ` and ${a.length - n} more` : "");

/** the links to a stadium, city or club in all files but staff.dat get their new numbers */
function follow(db: Database, dir: string, target: LinkTarget, move: (id: number) => number): void {
  const own: Record<string, Buffer> = { "club.dat": db.cbuf, "nat_club.dat": db.ncbuf, "nation.dat": db.nbuf };
  for (const p of LINKS[target]) {
    const b = own[p.file] ?? db.extra.get(p.file) ?? readOpt(dir, p.file);
    if (!b) continue;
    moveLinks(b, p, move);
    if (own[p.file]) db.dirty.add(p.file); else db.extra.set(p.file, b);
  }
}
const usedAt = (b: Buffer | null, size: number, at: number, id: number) => { let n = 0; for (let i = 0; b && i + size <= b.length; i += size) if (b.readInt32LE(i + at) === id) n++; return n; };

export type DeleteKind = "clubs" | "stadia" | "cities";
export interface DeleteResult { notes: string[]; backup: string }

/** Kinds that cannot be deleted, with the reason shown to the user */
export const NO_DELETE: Record<string, string> = {
  nation: "A nation cannot be deleted: its number is used by every club, person, city and competition of the database, and the game looks it up by name when it starts. Rename it, or switch it off by taking its continent away.",
  clcmp: "A competition cannot be deleted: its number is used by the clubs' divisions, the history and the game's own rules, and the game looks key competitions up by name. Take the clubs out of it (Division on the Clubs tab) instead.",
  stcmp: "A staff competition cannot be deleted: the game looks them up by name when it starts.",
  intcmp: "A national competition cannot be deleted: the game's own rules use it.",
  cont: "A continent cannot be deleted: the game looks all six up by name when it starts.",
  colour: "A colour cannot be deleted: the game looks its colours up by name when it starts.",
  refs: "An official cannot be deleted here: use the Staff tab for people.",
  first: "Names cannot be deleted: the people point to them by number. Change the name instead.", second: "Names cannot be deleted: the people point to them by number. Change the name instead.", cmn: "Names cannot be deleted: the people point to them by number. Change the name instead.",
};

/** a stadium: refused while a club or nation uses it; the stadiums after it move down by one */
function deleteStadium(dir: string, id: number): DeleteResult {
  const db = new Database(dir); healthy(db);
  const st = readOpt(dir, "stadium.dat"); if (!st) throw new CMError("stadium.dat is not in the database folder");
  const n = st.length / ST;
  if (!(id >= 0 && id < n)) throw new CMError(`stadium ${id} does not exist`);
  const name = decodeText(st, id * ST + 4, 51), users: string[] = [];
  for (let c = 0; c < db.nDom; c++) if (db.cbuf.readInt32LE(c * S.CLUB_SIZE + 105) === id) users.push(db.clubNames[c]);
  for (let c = 0; c < db.nNat; c++) if (db.ncbuf.readInt32LE(c * S.CLUB_SIZE + 105) === id) users.push(db.clubName(db.nDom + c));
  for (let i = 0; i < db.nations.length; i++) if (db.nbuf.readInt32LE(i * S.NATION_SIZE + 128) === id) users.push(`${db.nations[i]} (national stadium)`);
  if (users.length) throw new CMError(`"${name}" is the stadium of ${users.length} club${users.length > 1 ? "s" : ""} / nation${users.length > 1 ? "s" : ""}: ${list(users)}. Give them another stadium first (Clubs tab, Stadium).`);
  const second = usedAt(db.cbuf, S.CLUB_SIZE, 110, id) + usedAt(db.ncbuf, S.CLUB_SIZE, 110, id);   // a second stadium becomes "none" (-2), like the "nearby stadium" link
  const out = Buffer.alloc(st.length - ST);
  for (let i = 0, k = 0; i < n; i++) if (i !== id) { st.copy(out, k * ST, i * ST, (i + 1) * ST); out.writeInt32LE(k, k * ST); k++; }
  db.extra.set("stadium.dat", out); db.setIndex(T_STADIUM, n - 1);
  follow(db, dir, "stadium", v => v === id ? -2 : v > id && v < n ? v - 1 : v);
  const backup = db.save() ?? "";
  const c = new Database(dir), s2 = readOpt(dir, "stadium.dat")!;
  if (c.problems.length || s2.length !== out.length) throw new CMError(`verification failed - restore the backup ${backup}!`);
  return { notes: [`Stadium "${name}" deleted. The ${n - 1 - id} stadiums after it moved down by one number.`, ...(second ? [`It was the second stadium of ${second} club${second > 1 ? "s" : ""}: they have no second stadium now.`] : [])], backup };
}

/** a city: refused while a stadium or a nation (capital) uses it; the cities after it move down by one */
function deleteCity(dir: string, id: number): DeleteResult {
  const db = new Database(dir); healthy(db);
  const ci = readOpt(dir, "city.dat"), st = readOpt(dir, "stadium.dat") ?? Buffer.alloc(0); if (!ci) throw new CMError("city.dat is not in the database folder");
  const n = ci.length / CI;
  if (!(id >= 0 && id < n)) throw new CMError(`city ${id} does not exist`);
  const name = decodeText(ci, id * CI + 4, 26), users: string[] = [];
  for (let i = 0; i < st.length / ST; i++) if (st.readInt32LE(i * ST + 56) === id) users.push(decodeText(st, i * ST + 4, 51));
  for (let i = 0; i < db.nations.length; i++) if (db.nbuf.readInt32LE(i * S.NATION_SIZE + 122) === id) users.push(`${db.nations[i]} (capital)`);
  if (users.length) throw new CMError(`"${name}" is used by ${users.length} stadium${users.length > 1 ? "s" : ""} / nation${users.length > 1 ? "s" : ""}: ${list(users)}. Move them to another city first.`);
  const refs = usedAt(readOpt(dir, "officials.dat"), 43, 26, id);
  const out = Buffer.alloc(ci.length - CI);
  for (let i = 0, k = 0; i < n; i++) { if (i === id) continue; const r = Buffer.from(ci.subarray(i * CI, (i + 1) * CI)); r.writeInt32LE(k, 0); r.copy(out, k * CI); k++; }
  db.extra.set("city.dat", out); db.setIndex(T_CITY, n - 1);
  follow(db, dir, "city", v => v === id ? -2 : v > id && v < n ? v - 1 : v);
  const backup = db.save() ?? "";
  const c = new Database(dir);
  if (c.problems.length || readOpt(dir, "city.dat")!.length !== out.length) throw new CMError(`verification failed - restore the backup ${backup}!`);
  return { notes: [`City "${name}" deleted. The ${n - 1 - id} cities after it moved down by one number.`, ...(refs ? [`${refs} referee${refs > 1 ? "s have" : " has"} no city now.`] : [])], backup };
}

/**
 * A club (not a national team). Refused when
 *  - the game looks the club up by name (one of its 308 key clubs),
 *  - people work for it (move or delete them first),
 *  - it is a recorded winner of a competition (the history must keep its winners),
 *  - it is the last club of a European nation that has a "*" line in euro.cfg (the game would hang).
 * The ids of all clubs after it, and of the national teams, move down by one in every place that holds a club id.
 */
function deleteClub(dir: string, id: number): DeleteResult {
  const db = new Database(dir); healthy(db);
  if (!(id >= 0 && id < db.nDom)) throw new CMError(`club ${id} does not exist (national teams cannot be deleted)`);
  const name = db.clubNames[id], nat = db.cbuf.readInt32LE(id * S.CLUB_SIZE + S.C_NATION);
  if (KEY_SLOTS.some(([k, ns]) => k === "club" && ns.some(x => norm(x) === norm(CONFIG.originalName("club", name))))) throw new CMError(`"${name}" is a club that the game looks up by name when it starts (Unable to find the club index): it cannot be deleted. Rename it or move its people instead.`);
  let staff = 0; const who: string[] = [];
  for (let s = 0; s < db.nStaff; s++) if (db.sbuf.readInt32LE(db.so(s) + S.S_CLUB) === id) { staff++; if (who.length < 3) who.push(db.fullName(s)); }
  if (staff) throw new CMError(`${staff} people work for "${name}" (${list(who, 3)}…). Delete them on the Staff tab or give them another club first.`);
  const hist = readOpt(dir, "club_comp_history.dat");
  if (hist) for (let i = 0; i + 26 <= hist.length; i += 26) if (hist.readInt32LE(i + 10) === id) throw new CMError(`"${name}" is a winner in the competition history (${decodeText(readOpt(dir, "club_comp.dat")!, hist.readInt32LE(i + 4) * CO + 4, 51)}, ${hist.readInt16LE(i + 8)}): the history needs its winners. Change that history line first (ClCmp tab, History).`);
  let cnt = 0; for (let c = 0; c < db.nDom; c++) if (db.cbuf.readInt32LE(c * S.CLUB_SIZE + S.C_NATION) === nat) cnt++;
  const eu = path.join(dir, "euro.cfg"), euText = fs.existsSync(eu) ? fs.readFileSync(eu, "latin1") : "";
  if (cnt === 1 && nat >= 0 && euText.split(/\r?\n/).some(l => l.startsWith("*") && l.toLowerCase().includes(db.nations[nat].toLowerCase()))) throw new CMError(`"${name}" is the last club of ${db.nations[nat]}, which has a "*" line in euro.cfg: the game hangs at its start when a listed nation has no club. Keep one club, or remove the nation's lines from euro.cfg first (Config tab).`);
  const top = db.nDom + db.nNat, m = (v: number) => v === id ? -1 : v > id && v < top ? v - 1 : v;
  // every place with a club id
  for (let s = 0; s < db.nStaff; s++) for (const p of [S.S_CLUB, S.S_NATION_CONTRACTED]) { const o = db.so(s) + p; db.sbuf.writeInt32LE(m(db.sbuf.readInt32LE(o)), o); }
  for (let s = 0; s < db.nStaff; s++) { const p = db.prefsOff(s); if (p >= 0) for (let k = 0; k < 6; k++) db.sbuf.writeInt32LE(m(db.sbuf.readInt32LE(p + 4 * k)), p + 4 * k); }
  db.dirty.add("staff.dat");
  const rows: Buffer[] = [];
  for (let c = 0; c < db.nDom; c++) {
    if (c === id) continue;
    const r = Buffer.from(db.cbuf.subarray(c * S.CLUB_SIZE, (c + 1) * S.CLUB_SIZE));
    r.writeInt32LE(rows.length, 0);
    rows.push(r);
  }
  for (let c = 0; c < db.nNat; c++) db.ncbuf.writeInt32LE(db.nDom - 1 + c, c * S.CLUB_SIZE);
  db.cbuf = Buffer.concat(rows); db.nDom -= 1;
  if (nat >= 0) { const p = nat * S.NATION_SIZE + S.N_CLUBS; db.nbuf.writeUInt16LE(Math.max(0, db.nbuf.readUInt16LE(p) - 1), p); }
  for (const f of ["club.dat", "nat_club.dat", "nation.dat"]) db.dirty.add(f);
  db.setIndex(T_CLUB, db.nDom);
  follow(db, dir, "club", m);   // rivals, winners, seconds, thirds and hosts of the histories, careers
  const backup = db.save() ?? "";
  const notes = [`Club "${name}" deleted. The clubs after it and the ${db.nNat} national teams moved down by one number.`];
  // the name stays in euro.cfg only if it was listed
  if (euText) {
    const lines = euText.split(/\r?\n/), keep = lines.filter(l => l.trim() !== name);
    if (keep.length !== lines.length) { const nl = euText.includes("\r\n") ? "\r\n" : "\n"; fs.writeFileSync(eu, keep.join(nl), "latin1"); notes.push("Its line was taken out of euro.cfg."); }
  }
  const c = new Database(dir);
  if (c.problems.length || c.nDom !== db.nDom || c.nNat !== db.nNat) throw new CMError(`verification failed - restore the backup ${backup}!`);
  return { notes, backup };
}

export function deleteItem(dir: string, kind: string, id: number): DeleteResult {
  noJournal(dir);
  if (NO_DELETE[kind]) throw new CMError(NO_DELETE[kind]);
  if (!Number.isInteger(id) || id < 0) throw new CMError("nothing selected");
  switch (kind) {
    case "clubs": return deleteClub(dir, id);
    case "stadia": return deleteStadium(dir, id);
    case "cities": return deleteCity(dir, id);
    default: throw new CMError("this kind of item cannot be deleted");
  }
}

// ---------------------------------------------------------------- columns for the Advanced Search / Filter windows
export function edColumns(kind: "players" | "nonplayers" | "clubs"): string[] {
  if (kind === "clubs") return ["club_id", ...S.CLUB_COLS.filter(c => c !== "club_id")];
  return kind === "players" ? S.PLAYER_COLS : S.NONPLAYER_COLS;
}

// ---------------------------------------------------------------- nation contract of a person (the national team that has them: Contr page)
const natTeamLabel = (db: Database, i: number) => `${db.clubName(db.nDom + i)} ${i < db.nNat / 2 ? "(senior)" : "(under 21)"} (#${db.nDom + i})`;
export function edNatTeamLabels(dir: string): string[] { const db = new Database(dir); return Array.from({ length: db.nNat }, (_, i) => natTeamLabel(db, i)); }
export function edNatContractGet(dir: string, sid: number): { team: string; job: number; teams: string[] } {
  const db = new Database(dir), o = db.so(sid), t = db.sbuf.readInt32LE(o + S.S_NATION_CONTRACTED), i = t - db.nDom;
  return { team: i >= 0 && i < db.nNat ? natTeamLabel(db, i) : "", job: db.sbuf.readInt8(o + S.S_JOB_NATION), teams: [] };
}
export function edNatContractSave(dir: string, sid: number, team: string, job: number): { backup: string } {
  noJournal(dir); const db = new Database(dir); healthy(db); const o = db.so(sid);
  let t = -1; const tt = String(team ?? "").trim();
  if (tt) { const m = /\(#(\d+)\)\s*$/.exec(tt); if (!m) throw new CMError("pick the national team from the list (Name (senior) (#id))"); t = Number(m[1]); if (!(t >= db.nDom && t < db.nDom + db.nNat)) throw new CMError("that is not a national team"); }
  if (!Number.isInteger(job) || job < -1 || job > 17) throw new CMError("the job must be a number from 0 to 17");
  const had = db.sbuf.readInt32LE(o + S.S_NATION_CONTRACTED);
  db.sbuf.writeInt32LE(t, o + S.S_NATION_CONTRACTED); db.sbuf.writeInt8(t < 0 ? 0 : job, o + S.S_JOB_NATION);
  db.dirty.add("staff.dat"); db.resetMembers();
  for (const c of new Set([had, t])) if (c >= 0) { const { slots, failed } = Database.buildRoster(db.members().get(c) ?? []); if (c === t && failed.includes(sid)) throw new CMError("the national team has no free place for this job (its list of coaches, scouts, physios... is full)"); db.writeRoster(c, slots); }
  const backup = db.save() ?? "";
  return { backup };
}

// ---------------------------------------------------------------- board of a club: chairman (1), directors (2, 3, 4), manager (5), assistant (6), reserve manager (7)
export function edBoardSet(dir: string, cid: number, person: string, job: number): { notes: string[]; backup: string } {
  noJournal(dir); const db = new Database(dir); healthy(db);
  if (!(cid >= 0 && cid < db.nDom)) throw new CMError("pick a club");
  if (![1, 2, 3, 4, 5, 6, 7].includes(job)) throw new CMError("the board jobs are 1 chairman, 2-4 directors, 5 manager, 6 assistant, 7 reserve manager");
  const t = String(person ?? "").trim(), m = /\(id (\d+)\)\s*$/.exec(t) ?? /^(\d+)$/.exec(t);
  if (!m) throw new CMError(`pick the person as "Name (id 123)" or type the staff id`);
  const sid = Number(m[1]); if (sid >= db.nStaff) throw new CMError(`person ${sid} does not exist`);
  if (db.po(sid) >= 0) throw new CMError(`${db.fullName(sid)} is a player: only staff can sit on the board (change the job on the Staff tab)`);
  if (!db.hasNp(sid)) throw new CMError(`${db.fullName(sid)} has no staff record`);
  const o = db.so(sid), prev = db.sbuf.readInt32LE(o + S.S_CLUB);
  db.sbuf.writeInt32LE(cid, o + S.S_CLUB); db.sbuf.writeInt8(job, o + S.S_JOB_CLUB); db.dirty.add("staff.dat"); db.resetMembers();
  const { slots, failed } = Database.buildRoster(db.members().get(cid) ?? []);
  if (failed.includes(sid)) throw new CMError(`the club has no free place for ${S.JOB_NAMES[job] ?? "that job"}: take the person who has it out first (Remove)`);
  db.writeRoster(cid, slots);
  if (prev >= 0 && prev !== cid && prev < db.nDom + db.nNat) db.writeRoster(prev, Database.buildRoster(db.members().get(prev) ?? []).slots);
  const backup = db.save() ?? "";
  return { notes: [`${db.fullName(sid)} is now ${S.JOB_NAMES[job] ?? "job " + job} of ${db.clubNames[cid]}.`], backup };
}
export function edBoardRemove(dir: string, cid: number, sid: number): { notes: string[]; backup: string } {
  noJournal(dir); const db = new Database(dir); healthy(db); const o = db.so(sid);
  if (db.sbuf.readInt32LE(o + S.S_CLUB) !== cid) throw new CMError("this person does not work for that club");
  db.sbuf.writeInt32LE(-1, o + S.S_CLUB); db.dirty.add("staff.dat"); db.resetMembers();
  db.writeRoster(cid, Database.buildRoster(db.members().get(cid) ?? []).slots);
  const backup = db.save() ?? "";
  return { notes: [`${db.fullName(sid)} left ${db.clubNames[cid]}.`], backup };
}
/** every staff member who is not a player and not at a club, for the board's person picker */
export function edBoardPeople(dir: string, query: string): string[] {
  const db = new Database(dir), q = norm(query || ""), out: string[] = [];
  for (let s = 0; s < db.nStaff && out.length < 60; s++) { if (db.po(s) >= 0 || !db.hasNp(s)) continue; const n = db.fullName(s); if (!q || norm(n).includes(q)) out.push(`${n} (id ${s})`); }
  return out;
}

// ---------------------------------------------------------------- languages of a nation (nation.dat +119, +120, +121: language numbers of the game, 8 = English, 24 = Spanish; -1/0 none)
export function edLangGet(dir: string, nid: number): number[] { const db = new Database(dir); if (!(nid >= 0 && nid < db.nations.length)) throw new CMError("pick a nation"); return [0, 1, 2].map(k => db.nbuf.readInt8(nid * S.NATION_SIZE + 119 + k)); }
export function edLangSave(dir: string, nid: number, langs: number[]): { backup: string } {
  noJournal(dir); const db = new Database(dir); healthy(db);
  if (!(nid >= 0 && nid < db.nations.length)) throw new CMError("pick a nation");
  langs.forEach((v, k) => { if (!Number.isInteger(v) || v < 0 || v > 127) throw new CMError(`language ${k + 1} must be a whole number 0-127 (the game uses 0-64)`); db.nbuf.writeInt8(v, nid * S.NATION_SIZE + 119 + k); });
  db.dirty.add("nation.dat"); return { backup: db.save() ?? "" };
}

// ---------------------------------------------------------------- player_setup.cfg: injuries, loans, retirements, misconduct as lines of fields
export interface SetupFormLine { type: string; fields: string[]; raw: string }
const SETUP = "player_setup.cfg";
export function setupLines(dir: string): { lines: SetupFormLine[]; types: Record<string, string[]> } {
  const p = path.join(dir, SETUP), types: Record<string, string[]> = {
    INJURY: ["First name", "Common name", "Second name", "Club", "Injury"], LOAN: ["First name", "Common name", "Second name", "Club", "Loan to", "From (dd mm yyyy)", "To (dd mm yyyy)"],
    INT_RETIREMENT: ["First name", "Common name", "Second name", "Club"], MISCONDUCT: ["First name", "Common name", "Second name", "Club", "Date (dd mm yyyy)"],
    FUTURE_TRANSFER: ["First name", "Common name", "Second name", "Club", "To club", "Date (dd mm yyyy)", "Fee", "Wage", "Contract years"],
  };
  if (!fs.existsSync(p)) return { lines: [], types };
  const out: SetupFormLine[] = [];
  for (const raw of fs.readFileSync(p, "latin1").split(/\r?\n/)) {
    if (!raw.startsWith('"')) continue;
    const q = [...raw.matchAll(/"([^"]*)"/g)], type = q[0]?.[1] ?? "";
    const tail = raw.slice((q[q.length - 1].index ?? 0) + q[q.length - 1][0].length).replace(/"/g, "").trim();
    const fields = q.slice(1).map(x => x[1]); if (tail) fields.push(tail);
    out.push({ type, fields, raw });
  }
  return { lines: out, types };
}
/**
 * Makes `lines` the data lines of player_setup.cfg. A line that did not change stays exactly as it is in the file, in its place, whatever its type;
 * comments and empty lines stay too. A changed line takes the place of the old one and keeps what the form does not show (the number at the end of some injuries).
 * A new line goes after the last one of its type.
 */
export function setupWrite(dir: string, lines: { type: string; fields: string[] }[]): { ok: boolean; count: number } {
  noJournal(dir); const p = path.join(dir, SETUP);
  if (!fs.existsSync(p)) throw new CMError("player_setup.cfg is not in the database folder");
  const text = fs.readFileSync(p, "latin1"), nl = text.includes("\r\n") ? "\r\n" : "\n", src = text.split(/\r?\n/), { lines: old, types } = setupLines(dir);
  const shown = (l: { type: string; fields: string[] }) => { const n = types[l.type]?.length ?? l.fields.length; return Array.from({ length: n }, (_, i) => String(l.fields[i] ?? "").trim()); };
  const key = (l: { type: string; fields: string[] }) => [l.type, ...shown(l)].join("\0"), left = new Map<string, number>();
  for (const l of lines) left.set(key(l), (left.get(key(l)) ?? 0) + 1);
  const out: (string | null)[] = [...src], gone: { at: number; line: SetupFormLine }[] = []; let at = -1;
  for (const l of old) { at = src.findIndex((x, i) => i > at && x.startsWith('"')); const n = left.get(key(l)) ?? 0; if (n) left.set(key(l), n - 1); else { gone.push({ at, line: l }); out[at] = null; } }
  const end = at, after = new Map<number, string[]>();
  const quoted = new Set(["First name", "Common name", "Second name", "Club", "Injury", "Loan to", "To club"]);
  for (const l of lines) {
    const n = left.get(key(l)) ?? 0; if (!n) continue; left.set(key(l), n - 1);
    const cols = types[l.type]; if (!cols) throw new CMError(`unknown line type ${l.type}`);
    const now = shown(l); if (/[^\x00-\xff"]|"/.test(now.join(""))) throw new CMError("quotes and letters outside the game's 8-bit text cannot be used");
    // the old line that this one was: the same person, or no more than two fields are other
    const was = gone.findIndex(g => g.line.type === l.type && (() => { const w = shown(g.line), other = w.filter((x, i) => x !== now[i]).length; return other <= 2 || w.slice(0, 3).every((x, i) => x === now[i]); })());
    const extra = was >= 0 ? gone[was].line.fields.slice(cols.length) : [];
    const made = [`"${l.type}"`, ...cols.map((c, i) => quoted.has(c) ? `"${now[i]}"` : now[i]), ...extra].join(" ").trimEnd();
    if (was >= 0) { out[gone[was].at] = made; gone.splice(was, 1); continue; }
    let last = -1; src.forEach((x, i) => { if (x.startsWith(`"${l.type}"`)) last = i; }); if (last < 0) last = end >= 0 ? end : src.length - 1;
    after.set(last, [...(after.get(last) ?? []), made]);
  }
  fs.writeFileSync(p, out.flatMap((x, i) => [...(x === null ? [] : [x]), ...(after.get(i) ?? [])]).join(nl), "latin1");
  return { ok: true, count: lines.length };
}
