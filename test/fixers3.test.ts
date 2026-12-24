// 4.1: limits from the Rust port: zones, Irish sizes, filling short divisions. Needs the clean CM0102 Data folder (skipped without it).
import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { Database } from "../src/cm0102-core/db/database";
import * as S from "../src/cm0102-core/db/schema";
import { zoneProblems, fixZones, irishProblems, fixShortDivisions } from "../src/cm0102-core/db/fixers3";
import { edValidate } from "../src/cm0102-core/db/validate";

const CLEAN = process.env.CM_CLEAN_DATA || "";
const have = !!CLEAN && fs.existsSync(path.join(CLEAN, "index.dat"));
function copy(): string { const d = fs.mkdtempSync(path.join(os.tmpdir(), "cmf3-")); for (const f of fs.readdirSync(CLEAN)) { const s = path.join(CLEAN, f); if (fs.statSync(s).isFile() && /\.(dat|cfg)$/.test(f)) fs.copyFileSync(s, path.join(d, f)); } return d; }

test("4.1: the clean database has no zone or Irish problem", { skip: !have }, () => {
  const d = copy(), db = new Database(d);
  assert.deepEqual(zoneProblems(db, d), []);
  assert.deepEqual(irishProblems(db), []);
  assert.equal(edValidate(d, "original").find(c => c.id === "zone_nations")?.count ?? 0, 0);
});
test("4.1: a nation that lost its continent is found and given back", { skip: !have }, () => {
  const d = copy(), db = new Database(d);
  const nb = db.nbuf; let hit = 0;
  for (let i = 0, k = 0; i + S.NATION_SIZE <= nb.length && k < 4; i += S.NATION_SIZE) {
    const nm = db.nations[i / S.NATION_SIZE]; if (nb.readInt32LE(i + 113) !== 0 || !nm) continue;   // Africa is index 0
    nb.writeInt32LE(-1, i + 113); k++; hit++;
  }
  db.dirty.add("nation.dat");
  assert.ok(hit >= 4);
  assert.equal(zoneProblems(db, d).length, 1, "52 - 4 = 48 nations, Africa needs 50");
  assert.equal(fixZones(db, d).activated, 4);
  assert.deepEqual(zoneProblems(db, d), []);
});
test("4.1: a division with a free club of its nation is filled", { skip: !have }, () => {
  const d = copy(), db = new Database(d);
  const cb = db.cbuf, id = db.comps.indexOf("Belgian First Division");
  let moved = -1;
  for (let c = 0; c < db.nDom; c++) if (cb.readInt32LE(c * S.CLUB_SIZE + S.C_DIV) === id) { cb.writeInt32LE(-1, c * S.CLUB_SIZE + S.C_DIV); moved = c; break; }
  assert.ok(moved >= 0);
  const r = fixShortDivisions(db, d);
  assert.ok(r.filled + r.left >= 1);
});
test("4.1: fixZones changes nothing when no zone is short", { skip: !have }, () => {
  const d = copy(), db = new Database(d);
  assert.equal(fixZones(db, d).activated, 0);
});
