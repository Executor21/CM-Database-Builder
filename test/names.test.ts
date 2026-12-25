// cm0102-core 1.7: the names of a nation stay together in the name tables (the game keeps one run of rows per nation, the last one: 0x539750)
import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import * as api from "../src/cm0102-core/db/api";
import { Database } from "../src/cm0102-core/db/database";
import { edValidate, edValidateFix } from "../src/cm0102-core/db/validate";
import * as S from "../src/cm0102-core/db/schema";

const SYN = path.resolve(__dirname, "..", "testdata");
const copy = (v: string) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "cm17-")); for (const f of fs.readdirSync(path.join(SYN, v))) fs.copyFileSync(path.join(SYN, v, f), path.join(d, f)); return d; };
const FILE = S.NAME_FILE;
/** a table where every nation has `per` names in one block, the last block belongs to the last nation; the old rows stay in front without a nation */
function blocks(d: string, per: number, nations: number[]) {
  const db = new Database(d);
  for (const k of ["first", "second", "common"] as const) {
    const old = Buffer.from(db.names[k]); for (let o = 55; o < old.length; o += S.NAME_SIZE) old.writeInt32LE(-1, o);
    const add: Buffer[] = []; let id = old.length / S.NAME_SIZE;
    for (const n of nations) for (let i = 0; i < per; i++) { const r = Buffer.alloc(S.NAME_SIZE); r.write(`N${n}${k}${i}`, 0, "latin1"); r.writeInt32LE(id++, 51); r.writeInt32LE(n, 55); r.writeInt8(5, 59); add.push(r); }
    db.names[k] = Buffer.concat([old, ...add]); db.dirty.add(FILE[k]);
  }
  db.save(false); return new Database(d);
}
/** what the game would use, written apart from the library: [first row, count] of the last run of a nation */
function used(d: string, k: S.NameKind, nation: number): string[] {
  const b = fs.readFileSync(path.join(d, FILE[k])), nn = fs.statSync(path.join(d, "nation.dat")).size / S.NATION_SIZE; let cur = -1, l: string[] = [], r: string[] = [];
  for (let o = 0; o < b.length; o += S.NAME_SIZE) { const n = b.readInt32LE(o + 55); if (n < 0 || n >= nn) continue; if (n !== cur) { l = []; cur = n; if (n === nation) r = l; } l.push(b.toString("latin1", o, b.indexOf(0, o))); }
  return r;
}

for (const v of ["v1", "v2"] as const) test(`1.7: ${v}: a new name leaves the names of the nation together (editor, rename, import)`, async () => {
  const d = copy(v), db = blocks(d, 120, [0, 1, 2]), nat = db.nations;
  const ids = api.edListIds(d, "players", "").slice(0, 2), before = ids.map(s => db.fullName(s));
  const r = await api.edSave(d, { edits: [], creates: [0, 1, 0, 2].map((n, i) => ({ kind: "players" as const, fields: { first_name: "Newfirst" + i, second_name: "Newsecond" + i, common_name: i ? "" : "Newcommon", nation1: nat[n], dob: "1980-01-01", ca: "80", pa: "90", gk: "20" } })) } as any);
  assert.deepEqual(r.errors ?? [], []);
  for (const k of ["first", "second"] as const) for (const n of [0, 1]) assert.equal(used(d, k, n).length, 120, `${k} ${n}`);
  assert.equal(used(d, "second", 2).length, 120);
  const c = new Database(d); for (let i = 0; i < 4; i++) assert.ok([...Array(c.nStaff).keys()].some(s => c.nameText("first", c.sbuf.readInt32LE(c.so(s) + S.S_FIRST)) === "Newfirst" + i));
  assert.deepEqual(ids.map(s => c.fullName(s)), before);
  assert.equal(c.getName("second", "Newsecond1", 1), c.nameIndex("second", "Newsecond1", -1));   // the same name again: the same row
  assert.equal(edValidate(d).find(x => x.id === "name_runs")!.count, 0);
});

test("1.7: a nation without names gets them in one run when many people come at once", () => {
  const d = copy("v2"), db = blocks(d, 120, [0]);
  const want = [...Array(30).keys()].flatMap(i => [3, 4].map(nation => ({ kind: "second" as const, text: `X${nation}_${i}`, nation })));
  db.reserveNames(want); for (const w of want) db.getName(w.kind, w.text, w.nation);
  db.save(false); assert.equal(used(d, "second", 3).length, 30); assert.equal(used(d, "second", 4).length, 30); assert.equal(used(d, "second", 0).length, 120);
  // a bigger batch takes the small run along, a smaller one leaves it
  const e = new Database(d); e.reserveNames([...Array(50).keys()].map(i => ({ kind: "second" as const, text: "Y" + i, nation: 3 }))); e.reserveNames([{ kind: "second", text: "Z", nation: 0 }]); e.save(false);
  assert.equal(used(d, "second", 3).length, 80); assert.equal(used(d, "second", 0).length, 120);
});

test("1.7: Check finds the nations with lost names and the fix brings them back, nobody's name changes", () => {
  const d = copy("v2"), db = blocks(d, 120, [0, 1, 2]), names = [...Array(db.nStaff).keys()].map(s => db.fullName(s));
  const row = (n: number, t: string) => { const r = Buffer.alloc(S.NAME_SIZE); r.write(t, 0, "latin1"); r.writeInt32LE(n, 55); r.writeInt8(1, 59); return r; };
  db.names.second = Buffer.concat([db.names.second, row(0, "Lone"), row(1, "Two"), ...[...Array(20).keys()].flatMap(i => [row(3, "A" + i), row(4, "B" + i)])]); db.dirty.add(FILE.second); db.save(false);
  assert.equal(used(d, "second", 0).length, 1);
  const c = edValidate(d).find(x => x.id === "name_runs")!; assert.equal(c.count, 4); assert.equal(c.level, "warn"); assert.match(c.examples.join("|"), /121 second names, the game uses only 1/);
  const r = edValidateFix(d, ["name_runs"]); assert.equal(r.done.name_runs, 4);
  assert.deepEqual([0, 1, 2, 3, 4].map(n => used(d, "second", n).length), [120, 120, 120, 20, 20]);
  const e = new Database(d); assert.deepEqual([...Array(e.nStaff).keys()].map(s => e.fullName(s)), names);
  assert.equal(edValidateFix(d, ["name_runs"]).done.name_runs, 0);
});

test("1.7: another nation for a name row never splits the names of a nation", () => {
  const d = copy("v2"), db = blocks(d, 10, [0, 1]), n0 = db.names.second.length / S.NAME_SIZE - 20;
  assert.equal(db.setNameNation("second", n0 + 5, 1), -1);        // from the middle of one block to a nation that has its own
  assert.equal(db.setNameNation("second", n0 + 9, 1), 1);         // the last row of a block, next to the other one
  assert.equal(db.setNameNation("second", n0 + 3, 4), -1);        // a nation without names in the middle of a block
  assert.equal(db.nameRuns("second").get(0)!.length, 1); assert.equal(db.nameRuns("second").get(1)!.length, 1);
});
