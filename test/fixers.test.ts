// 3.0.19: Fixers (under-21 sides, reserve lists, clubs without a nation, a player twice in a squad), code names, Bosman folder
import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { Database } from "../src/cm0102-core/db/database";
import * as S from "../src/cm0102-core/db/schema";
import { u21Problems, fixU21, reserveShortProblems, fixReserveShort, divNoNationProblems, fixDivNoNation, squadTwice, dedupeSquads, U21_FIRST_YEAR, FILL_TO } from "../src/cm0102-core/db/fixers";
import { edValidate, edValidateFix, bosmanFolder } from "../src/cm0102-core/db/validate";
import { codeNameProblems, renameProblem, isCodeName } from "../src/cm0102-core/db/rules";

const SYN = path.join(path.resolve(__dirname, ".."), "testdata");
function tmpCopy(v: string): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "cmf-"));
  for (const f of fs.readdirSync(path.join(SYN, v))) fs.copyFileSync(path.join(SYN, v, f), path.join(d, f));
  return d;
}
const by = (r: ReturnType<typeof edValidate>, id: string) => r.find(c => c.id === id)!;

test("3.0.19: a player twice in one squad list is found and the second place goes", () => {
  const d = tmpCopy("v2"), db = new Database(d);
  const s = db.rosterSlots(1), first = s[S.R_SQUAD];
  assert.ok(first >= 0);
  s[S.R_SQUAD + 3] = first;                      // the same person in a second place (after 3 others)
  db.writeRoster(1, s); db.save();
  assert.equal(squadTwice(new Database(d)).length, 1);
  assert.equal(by(edValidate(d), "squad_twice").count, 1);
  const r = edValidateFix(d, ["squad_twice"]);
  assert.equal(by(r.checks, "squad_twice").count, 0);
  const sq = new Database(d).rosterSlots(1).slice(S.R_SQUAD, S.R_SQUAD + S.SQUAD_SIZE).filter(x => x >= 0);
  assert.equal(new Set(sq).size, sq.length);
});

test("3.0.19: under-21 sides: a nation with too few players born 1980+ gets youths of its own nation (limit lowered for the small test database)", () => {
  const d = tmpCopy("v2"), db = new Database(d);
  const before = u21Problems(db, 0);
  assert.ok(before.length > 0, "the test nations all lack under-21 players");
  const oldStaff = db.nStaff;
  const r = fixU21(db, 0);
  assert.ok(r.added > 0);
  db.save();
  const db2 = new Database(d);
  assert.equal(u21Problems(db2, 0).length, before.length - r.nations);
  // the new people are players of that nation born 1981-1985, with a club of the nation
  const n = before.find(x => !r.unfixed.includes(x.name))!;
  let k = 0;
  for (let sid = oldStaff; sid < db2.nStaff; sid++) {
    const o = db2.so(sid);
    assert.ok(db2.sbuf.readInt16LE(o + S.S_YOB) >= U21_FIRST_YEAR && db2.sbuf.readInt16LE(o + S.S_YOB) <= 1985);
    assert.equal(db2.sbuf.readInt8(o + S.S_JOB_CLUB), 11);
    if (db2.sbuf.readInt32LE(o + S.S_NATION1) === n.nation) k++;
  }
  assert.ok(k >= FILL_TO - n.u21 || r.unfixed.length > 0);
  assert.deepEqual(db2.problems, []);
  assert.equal(db2.derivedProblems().rosters, 0);
});

test("3.0.19: reserve sides with 1-10 players are filled up to 15", () => {
  const d = tmpCopy("v2"), db = new Database(d);
  const p = reserveShortProblems(db);
  assert.equal(p.length, 6);
  const r = fixReserveShort(db); db.save();
  assert.equal(r.clubs, 6);
  const db2 = new Database(d);
  assert.equal(reserveShortProblems(db2).length, 0);
  for (let c = 0; c < db2.nDom; c++) assert.equal(db2.rosterSlots(c).slice(S.R_SQUAD, S.R_SQUAD + S.SQUAD_SIZE).filter(x => x >= 0).length, FILL_TO);
  assert.equal(db2.derivedProblems().rosters, 0);
});

test("3.0.19: a club in a division with no nation gets the nation of its division", () => {
  const d = tmpCopy("v2"), db = new Database(d);
  assert.equal(divNoNationProblems(db, d).length, 0);
  db.cbuf.writeInt32LE(-1, 2 * S.CLUB_SIZE + S.C_NATION); db.dirty.add("club.dat"); db.save();
  const db2 = new Database(d), p = divNoNationProblems(db2, d);
  assert.equal(p.length, 1);
  const r = fixDivNoNation(db2, d);
  assert.equal(r.fixed + r.left, 1);
});

test("3.0.19: the 17 code names", () => {
  const have = { nation: ["England"], comp: ["Northern Irish Group A", "Turkish Sports Writers' Association Cup"], club: ["Peterhead", "C.P. Mérida B"], award: [], colour: ["Red 4"], continent: [] };
  const p = codeNameProblems(have);
  assert.ok(!p.some(x => /Peterhead|Northern Irish Group A|Red 4|Mérida B|writers/.test(x)));
  assert.ok(p.some(x => /Northern Irish Group B/.test(x)));
  assert.ok(p.some(x => /Elgin City/.test(x)));
  assert.ok(!p.some(x => /Belgian/.test(x)), "no awards at all in the file: nothing to say");
  assert.ok(isCodeName("club", "Godoy Cruz Antonio Tomba"));
  assert.ok(renameProblem("club", "Godoy Cruz Antonio Tomba", "Godoy Cruz FC"));
  assert.equal(renameProblem("club", "Somebody", "Somebody FC"), null);
});

test("3.0.19: a Bosman Edition game folder is recognised by its schema.json", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cmb-")), db = path.join(root, "game", "Seasons", "October 2016");
  fs.mkdirSync(db, { recursive: true });
  assert.equal(bosmanFolder(db), null);
  fs.writeFileSync(path.join(root, "game", "schema.json"), '{"schema_version": 1}');
  assert.equal(bosmanFolder(db), path.join(root, "game"));
});

import { compareTable, mergeTable } from "../src/cm0102-core/db/tablemerge";
test("3.0.19: compare and merge of the tables that are not people", () => {
  const a = tmpCopy("v2"), b = tmpCopy("v2");
  const same = compareTable(a, b, "clubs");
  assert.equal(same.changed, 0); assert.equal(same.onlyA, 0); assert.equal(same.onlyB, 0);
  // change a club's cash, a colour and a stadium in A
  const da = new Database(a);
  da.cbuf.writeInt32LE(777777, 1 * S.CLUB_SIZE + S.C_CASH); da.dirty.add("club.dat");
  const cc = fs.existsSync(path.join(a, "colour.dat")) ? fs.readFileSync(path.join(a, "colour.dat")) : null;
  if (cc && cc.length >= 58) { cc[55] = 201; da.extra.set("colour.dat", cc); }
  da.save();
  const c = compareTable(a, b, "clubs");
  assert.equal(c.changed, 1);
  assert.deepEqual(c.rows[0].diffs.map(d => d.field), ["cash"]);
  const m = mergeTable(a, b, "clubs", "all-changed");
  assert.equal(m.updated, 1);
  assert.equal(new Database(b).cbuf.readInt32LE(1 * S.CLUB_SIZE + S.C_CASH), 777777);
  assert.equal(compareTable(a, b, "clubs").changed, 0);
  if (cc && cc.length >= 58) {
    assert.equal(compareTable(a, b, "colours").changed, 1);
    mergeTable(a, b, "colours", "all-changed");
    assert.equal(compareTable(a, b, "colours").changed, 0);
    assert.equal(fs.readFileSync(path.join(b, "colour.dat"))[55], 201);
  }
  assert.deepEqual(new Database(b).problems, []);
});

test("3.0.20: Check warns when the database folder has no euro.cfg", () => {
  const d = tmpCopy("v1");
  assert.equal(by(edValidate(d, "original"), "euro_cfg").count, 1);
  assert.equal(by(edValidate(d, "original"), "euro_cfg").level, "warn");
  fs.writeFileSync(path.join(d, "euro.cfg"), "x");
  assert.equal(by(edValidate(d, "original"), "euro_cfg").count, 0);
  fs.rmSync(path.join(d, "euro.cfg"));
  assert.equal(by(edValidate(d, "bosman"), "euro_cfg").count, 0);
});
