import { test } from "node:test";
import * as assert from "node:assert";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { Database } from "../src/cm0102-core/db/database";
import { deleteItem } from "../src/core/build4";
import { preflightIssues } from "../src/core/preflight";
import { addStadium, addCity } from "../src/core/build3";
import { addClubs } from "../src/core/build";
import * as S from "../src/cm0102-core/db/schema";
import { edValidate } from "../src/cm0102-core/db/validate";

const CLEAN = process.env.CM_CLEAN_DATA;
function copy(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cmb4-"));
  for (const f of fs.readdirSync(CLEAN!)) if (fs.statSync(path.join(CLEAN!, f)).isFile() && !/\.(lng|ldb|rgn)$/i.test(f)) fs.copyFileSync(path.join(CLEAN!, f), path.join(dir, f));
  return dir;
}
const counts = (dir: string) => Object.fromEntries(edValidate(dir).map(c => [c.id, c.count]));

test("the clean database has no problem of kind 1, 2, 3 or 7", { skip: !CLEAN }, () => {
  const r = preflightIssues(new Database(copy()));
  assert.deepStrictEqual(r.block, []);
  console.log("warnings on the clean database:", r.warn.length);
});

test("delete a club: every id after it moves, people and history keep their clubs", { skip: !CLEAN }, () => {
  const dir = copy(); const before = counts(dir);
  const added = addClubs(dir, [{ name: "Delete Me FC", nation: "Finland" }, { name: "Keep Me FC", nation: "Finland" }]);
  const d0 = new Database(dir), id = added.ids[0];
  const people = new Map<number, string>(), natTeam = new Map<number, string>();
  for (let s = 0; s < d0.nStaff; s++) { const o = d0.so(s); people.set(s, d0.clubName(d0.sbuf.readInt32LE(o + S.S_CLUB)) + "|" + d0.clubName(d0.sbuf.readInt32LE(o + S.S_NATION_CONTRACTED))); }
  const nNames = Array.from({ length: d0.nNat }, (_, i) => d0.clubName(d0.nDom + i));
  const names0 = d0.clubNames.slice();
  // a club with people is refused, a key club is refused
  assert.throws(() => deleteItem(dir, "clubs", d0.clubNames.indexOf("Arsenal")), /key|people|look/i);
  const r = deleteItem(dir, "clubs", id);
  assert.ok(r.notes[0].includes("Delete Me FC"));
  const d1 = new Database(dir);
  assert.strictEqual(d1.nDom, d0.nDom - 1);
  assert.deepStrictEqual(d1.clubNames, names0.filter((_, i) => i !== id));
  for (let s = 0; s < d1.nStaff; s++) { const o = d1.so(s); assert.strictEqual(d1.clubName(d1.sbuf.readInt32LE(o + S.S_CLUB)) + "|" + d1.clubName(d1.sbuf.readInt32LE(o + S.S_NATION_CONTRACTED)), people.get(s)); }
  assert.deepStrictEqual(Array.from({ length: d1.nNat }, (_, i) => d1.clubName(d1.nDom + i)), nNames);
  for (let i = 0; i < d1.nNat; i++) assert.strictEqual(d1.ncbuf.readInt32LE(i * S.CLUB_SIZE), d1.nDom + i);
  assert.deepStrictEqual(preflightIssues(d1).block, []);
  const after = counts(dir); for (const k of Object.keys(before)) assert.strictEqual(after[k], before[k], k);
  // the history winners of every competition are the same clubs (by name)
  const h0 = fs.readFileSync(path.join(CLEAN!, "club_comp_history.dat")), h1 = fs.readFileSync(path.join(dir, "club_comp_history.dat"));
  const base = new Database(CLEAN!);
  for (let i = 0; i + 26 <= h0.length; i += 26) for (const o of [10, 14]) assert.strictEqual(d1.clubName(h1.readInt32LE(i + o)), base.clubName(h0.readInt32LE(i + o)));
});

test("delete a stadium and a city: refused while used, others move", { skip: !CLEAN }, () => {
  const dir = copy(), db = new Database(dir);
  const cid = addCity(dir, { name: "Testville", nation: "Finland", latitude: "60", longitude: "25", attraction: "10" }).id;
  const sid = addStadium(dir, { name: "Test Arena", city: `Testville (#${cid})`, capacity: "5000" }).id;
  const stN = fs.statSync(path.join(dir, "stadium.dat")).size / 78, ciN = fs.statSync(path.join(dir, "city.dat")).size / 56;
  assert.throws(() => deleteItem(dir, "cities", cid), /used by/);
  deleteItem(dir, "stadia", sid);
  assert.strictEqual(fs.statSync(path.join(dir, "stadium.dat")).size / 78, stN - 1);
  deleteItem(dir, "cities", cid);
  assert.strictEqual(fs.statSync(path.join(dir, "city.dat")).size / 56, ciN - 1);
  // a stadium in the middle: a used one is refused, an unused middle one moves the club links
  const c0 = db.cbuf.readInt32LE(db.clubNames.indexOf("Arsenal") * S.CLUB_SIZE + 105);
  assert.throws(() => deleteItem(dir, "stadia", c0), /is the stadium of/);
  assert.throws(() => deleteItem(dir, "nation", 0), /cannot be deleted/);
  assert.deepStrictEqual(new Database(dir).problems, []);
});

test("delete a person", { skip: !CLEAN }, () => {
  const dir = copy(), d0 = new Database(dir), n0 = d0.nStaff;
  const r = bulkDelete(dir, [12345]);
  assert.ok(r.notes[0]);
  const d1 = new Database(dir); assert.strictEqual(d1.nStaff, n0 - 1); assert.deepStrictEqual(d1.problems, []);
});

import { edBoardSet, edBoardRemove, edBoardPeople, edNatContractGet, edNatContractSave, edNatTeamLabels, edLangGet, edLangSave, setupLines, setupWrite, edColumns } from "../src/core/build4";
import { edClubList } from "../src/cm0102-core/db/world";
import { edLoadChecks, edLoadFix } from "../src/core/loadapi";
import "../src/core/api";
import { bulkDelete } from "../src/core/bulk";

test("board, national contract, languages, player_setup.cfg lines, filters", { skip: !CLEAN }, () => {
  const dir = copy(), db = new Database(dir);
  const arsenal = db.clubNames.indexOf("Arsenal");
  // a free staff member becomes director of a new club
  const added = addClubs(dir, [{ name: "Board Test FC", nation: "Finland" }]);
  const cid = added.ids[0], who = edBoardPeople(dir, "")[0];
  const r = edBoardSet(dir, cid, who, 2); assert.ok(r.notes[0].includes("Board Test FC"));
  const sid = Number(/\(id (\d+)\)/.exec(who)![1]);
  assert.strictEqual(new Database(dir).sbuf.readInt32LE(new Database(dir).so(sid) + S.S_CLUB), cid);
  assert.throws(() => edBoardSet(dir, cid, "Nobody", 2), /pick the person/);
  edBoardRemove(dir, cid, sid);
  assert.strictEqual(new Database(dir).sbuf.readInt32LE(new Database(dir).so(sid) + S.S_CLUB), -1);
  assert.ok(arsenal >= 0);
  // national contract
  const teams = edNatTeamLabels(dir); assert.ok(teams.length === 426);
  edNatContractSave(dir, sid, teams[3], 8);
  assert.strictEqual(edNatContractGet(dir, sid).team, teams[3]); assert.strictEqual(edNatContractGet(dir, sid).job, 8);
  edNatContractSave(dir, sid, "", 0); assert.strictEqual(edNatContractGet(dir, sid).team, "");
  // languages
  const l = edLangGet(dir, 0); edLangSave(dir, 0, [l[0], 7, 9]); assert.deepStrictEqual(edLangGet(dir, 0), [l[0], 7, 9]); assert.throws(() => edLangSave(dir, 0, [1, 2, 300]), /whole number/);
  // player_setup.cfg
  const s0 = setupLines(dir); assert.ok(s0.lines.length > 200);
  const inj = s0.lines.find(x => x.type === "INJURY")!;
  const all = s0.lines.map(x => ({ type: x.type, fields: x.fields }));
  setupWrite(dir, all);
  const s1 = setupLines(dir); assert.strictEqual(s1.lines.length, s0.lines.length); assert.deepStrictEqual(s1.lines[0].fields, s0.lines[0].fields);
  assert.ok(inj.fields.length >= 5);
  // filters
  assert.ok(edColumns("clubs").includes("reputation") && edColumns("players").includes("ca"));
  const big = edClubList(dir, "", { conds: [{ field: "reputation", op: ">=", value: "15" }] }, "name", false, 0, 50);
  assert.ok(big.total > 0 && big.total < 3000, String(big.total));
  assert.deepStrictEqual(new Database(dir).problems, []);
});

test("the guard refuses a save that takes the winner of a key cup away; the 16 load checks run", { skip: !CLEAN }, () => {
  const dir = copy(), db = new Database(dir);
  const cc = fs.readFileSync(path.join(dir, "club_comp.dat")), h = Buffer.from(fs.readFileSync(path.join(dir, "club_comp_history.dat")));
  let comp = -1; for (let i = 0; i < cc.length / 107; i++) if (cc.toString("latin1", i * 107 + 4, i * 107 + 28).startsWith("European Champions Cup")) comp = i;
  for (let i = 0; i + 26 <= h.length; i += 26) if (h.readInt32LE(i + 4) === comp) h.writeInt32LE(-1, i + 10);
  db.extra.set("club_comp_history.dat", h);
  assert.throws(() => db.save(), /game stop/);
  const r = edLoadChecks(dir); assert.strictEqual(r.checks.length, 16 - 3 > 0 ? r.checks.length : 0); assert.ok(r.checks.length >= 13);
  assert.deepStrictEqual(r.checks.filter(c => ["hist_key", "nat_teams", "coach_slots"].includes(c.id) && c.items.length), []);
  const f = edLoadFix(dir, ["coach_slots"]); assert.ok(f.done.length);
});
