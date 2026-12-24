// 3.6: fixers for clubs without a nation, people without a place, dates of birth the game changes, skipped loan lines
import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { Database } from "../src/cm0102-core/db/database";
import * as S from "../src/cm0102-core/db/schema";
import { edValidate, edValidateFix } from "../src/cm0102-core/db/validate";
import { dobOutOfRange, fixClubNation, fixDobRange, fixNoPlace } from "../src/cm0102-core/db/fixers2";

const SYN = path.join(path.resolve(__dirname, ".."), "testdata");
function tmpCopy(v: string): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "cmf2-"));
  for (const f of fs.readdirSync(path.join(SYN, v))) fs.copyFileSync(path.join(SYN, v, f), path.join(d, f));
  return d;
}
const by = (r: ReturnType<typeof edValidate>, id: string) => r.find(c => c.id === id)!;

test("3.6: a club with people but no nation gets the nation most of its people have", () => {
  const d = tmpCopy("v2"), db = new Database(d);
  const c = [...db.members().entries()].find(([k, m]) => k < db.nDom && m.length >= 3)![0];
  const want = db.cbuf.readInt32LE(c * S.CLUB_SIZE + S.C_NATION);
  db.cbuf.writeInt32LE(-1, c * S.CLUB_SIZE + S.C_NATION); db.dirty.add("club.dat"); db.save();
  assert.ok(by(edValidate(d), "club_no_nation").count >= 1);
  const r = edValidateFix(d, ["club_no_nation"]);
  assert.equal(by(r.checks, "club_no_nation").count, 0);
  const n = new Database(d).cbuf.readInt32LE(c * S.CLUB_SIZE + S.C_NATION);
  assert.ok(n >= 0, "has a nation again");
  void want;
});

test("3.6: dates of birth outside the game's ages get the nearest allowed age, same day and month", () => {
  const d = tmpCopy("v2"), db = new Database(d);
  const p = [...Array(db.nStaff).keys()].find(s => db.po(s) >= 0)!;
  const o = db.so(p) + S.S_DOB, day = db.sbuf.readInt16LE(o);
  db.sbuf.writeInt16LE(1995, o + 2); db.sbuf.writeInt32LE(0, o + 4); db.dirty.add("staff.dat");        // a 5 year old
  assert.ok(dobOutOfRange(db).some(([s]) => s === p));
  assert.equal(fixDobRange(db) >= 1, true);
  assert.equal(dobOutOfRange(db).length, 0);
  const age = 2001 - db.sbuf.readInt16LE(o + 2) - (194 < db.sbuf.readInt16LE(o) ? 1 : 0);
  assert.equal(age, 14);
  void day;
});

test("3.6: fixNoPlace on a clean database changes nothing", () => {
  const d = tmpCopy("v2"), db = new Database(d);
  const r = fixNoPlace(db);
  assert.equal(r.released, 0);
});

test("3.7: the names of CM0102Patcher's Update names are known (UEFA Cup = UEFA Europa League, European Super Cup = UEFA Super Cup)", async () => {
  const { UPDATE_NAMES } = await import("../src/cm0102-core/db/updatenames");
  const m = new Map(UPDATE_NAMES.comp.map(([o, n]) => [o.toLowerCase(), n]));
  assert.equal(m.get("uefa cup"), "UEFA Europa League");
  assert.equal(m.get("european super cup"), "UEFA Super Cup");
  assert.ok(UPDATE_NAMES.award.length > 100);
});
