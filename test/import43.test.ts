// 4.3: import of a file that comes from another database. CM_CLEAN_DATA = the Data folder of 3.9.68,
// CM_IMPORT_FROM = Data folder of another year (September 2012), CM_IMPORT_TO = a third one (October 2026; default: the clean one).
import { test } from "node:test"; import assert from "node:assert/strict"; import fs from "fs"; import os from "os"; import path from "path";
import * as api from "../src/core/api"; import { Database } from "../src/cm0102-core/db/database"; import { norm } from "../src/cm0102-core/db/binary"; import * as S from "../src/cm0102-core/db/schema";
const FROM = process.env.CM_IMPORT_FROM, TO = process.env.CM_IMPORT_TO ?? process.env.CM_CLEAN_DATA, skip = !FROM || !TO;
const copy = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "b43-")); for (const f of fs.readdirSync(TO!)) if (/\.(dat|cfg)$/i.test(f)) fs.writeFileSync(path.join(d, f), fs.readFileSync(path.join(TO!, f))); return d; };
const clubOf = (db: Database, s: number) => db.clubName(db.sbuf.readInt32LE(db.so(s) + S.S_CLUB));
/** some people of one nation, as the Builder exports them, without those whose club is not in the other database */
async function file(kind: "players" | "nonplayers", root: string): Promise<{ f: string; rows: Record<string, string>[] }> {
  const to = new Database(TO!), all = path.join(root, kind + "-all.csv"), f = path.join(root, kind + ".csv");
  await api.exportList(FROM!, kind, api.staffIds(FROM!, { kind, nation: "Greece" }), all);
  const text = fs.readFileSync(all, "utf8").replace(/^\ufeff/, "").split(/\r?\n/).filter(Boolean), sep = text[0].includes(";") ? ";" : ",", head = text[0].split(sep), at = (n: string) => head.indexOf(n);
  const good = text.slice(1).filter(l => !l.includes('"')).filter(l => { const c = l.split(sep)[at("club")]; return c && to.clubsNamed(c).length === 1; }).slice(0, 150);
  assert.ok(good.length >= 30, `${kind}: ${good.length} rows`); fs.writeFileSync(f, [text[0], ...good].join("\n"));
  return { f, rows: good.map(l => Object.fromEntries(l.split(sep).map((v, i) => [head[i], v]))) };
}
for (const kind of ["players", "nonplayers"] as const) test(`4.3: ${kind} of another database come into their own clubs`, { skip }, async () => {
  const d = copy(), given = await file(kind, d), { f } = given, before = new Database(d), n0 = before.nStaff;
  let rows = given.rows; assert.ok(rows.some(r => norm(before.clubName(Number(r.club_id))) !== norm(r.club)), "the numbers of the file are those of other clubs here");
  let look = await api.importPeople(d, kind, f, "merge", false);
  if (!look.ok) {   // staff whose place is taken here are refused, that is right: leave these clubs and rows out
    assert.ok(look.errors.every(e => /no free place|cannot have job 11/.test(e)), look.errors[0]); const lines = fs.readFileSync(f, "utf8").split("\n"), full = new Set(look.errors.map(e => /^club "(.*?)" \(id/.exec(e)?.[1]).filter(Boolean).map(x => norm(x!))), bad = new Set(look.errors.map(e => Number(/^row (\d+)/.exec(e)?.[1]) - 2));
    const stay = rows.map((r, i) => !bad.has(i) && !full.has(norm(before.clubName(before.clubsNamed(r.club)[0])))); rows = rows.filter((_, i) => stay[i]); assert.ok(rows.length >= 10, `${rows.length} rows left`); fs.writeFileSync(f, [lines[0], ...lines.slice(1).filter((_, i) => stay[i])].join("\n"));
    look = await api.importPeople(d, kind, f, "merge", false);
  }
  assert.ok(look.ok, look.errors.slice(0, 5).join("\n")); assert.ok(look.notes.some(n => /club number of the file belongs/.test(n)));
  const r = await api.importPeople(d, kind, f, "merge", true); assert.ok(r.applied); const db = new Database(d); assert.deepEqual(db.problems, []); assert.equal(db.nStaff, n0 + r.rowsToCreate);
  const people = new Map<string, Set<string>>(); for (let s = 0; s < db.nStaff; s++) { const k = norm(db.fullName(s)); if (!people.has(k)) people.set(k, new Set()); people.get(k)!.add(norm(clubOf(db, s))); }
  const wrong = rows.filter(x => ![x.common_name, `${x.first_name} ${x.second_name}`].some(n => people.get(norm(n))?.has(norm(db.clubName(db.clubsNamed(x.club)[0])))));
  assert.deepEqual(wrong.map(x => `${x.first_name} ${x.second_name}: ${x.club}`), []);
  // nobody else was touched
  const mine = new Set(rows.flatMap(x => [norm(x.common_name), norm(`${x.first_name} ${x.second_name}`)])); let moved = 0; for (let s = 0; s < n0; s++) if (clubOf(before, s) !== clubOf(db, s) && !mine.has(norm(before.fullName(s)))) moved++; assert.equal(moved, 0);
  fs.rmSync(d, { recursive: true });
});
test("4.3: Change Them Only refuses the staff_ids of another database", { skip }, async () => {
  const d = copy(), { f } = await file("players", d), r = await api.importPeople(d, "players", f, "update", false);
  assert.equal(r.ok, false); assert.ok(r.errors.some(e => /comes from another database \(turn on "Match by name/.test(e)), r.errors[0]); fs.rmSync(d, { recursive: true });
});
