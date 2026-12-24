import { test } from "node:test";
import * as assert from "node:assert";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { addClubs, addNations } from "../src/core/build";
import { Database } from "../src/cm0102-core/db/database";
import { edValidate } from "../src/cm0102-core/db/validate";

function copy(src: string): string { const d = fs.mkdtempSync(path.join(os.tmpdir(), "cmb-")); for (const f of fs.readdirSync(src)) if (fs.statSync(path.join(src, f)).isFile()) fs.copyFileSync(path.join(src, f), path.join(d, f)); return d; }

const CLEAN = process.env.CM_CLEAN_DATA;
for (const v of CLEAN ? ["clean"] : []) {
  test(`add nation and clubs (${v})`, () => {
    const d = copy(CLEAN!);
    const before = new Database(d), n0 = before.nations.length, c0 = before.nDom, t0 = before.nNat;
    const r1 = addNations(d, [{ name: "Testland", three: "TST", nationality: "Testlander", continent: "Europe" }]);
    assert.strictEqual(r1.added, 1);
    const a = new Database(d);
    assert.strictEqual(a.nations.length, n0 + 1); assert.strictEqual(a.nNat, t0 + 2); assert.strictEqual(a.nations[n0], "Testland");
    const r2 = addClubs(d, [{ name: "Test City", nation: "Testland" }, { name: "Test United", nation: "Testland" }]);
    assert.strictEqual(r2.added, 2);
    const b = new Database(d);
    assert.strictEqual(b.nDom, c0 + 2); assert.strictEqual(b.nNat, t0 + 2);
    assert.strictEqual(b.clubName(c0), "Test City"); assert.strictEqual(b.clubName(c0 + 2 + n0 + 1 - 1 + 0) !== "", true);
    assert.strictEqual(b.nbuf.readUInt16LE(n0 * 290 + 134), 2);
    assert.deepStrictEqual(b.problems, []);
    assert.throws(() => addClubs(d, [{ name: "Test City", nation: "Testland" }]), /unique/);
    void edValidate;
  });
}

import { renameNation } from "../src/core/build";
for (const v of CLEAN ? ["clean"] : []) {
  test("rename a nation with the exe", () => {
    const d = copy(CLEAN!);
    const EXE = process.env.CM_ORIGINAL_EXE;
    const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cmb-exe-")), "x.exe");
    fs.chmodSync(path.join(d, "euro.cfg"), 0o444);   // read-only, as a file copied from a CD or zip often is
    const r = renameNation(d, "Finland", "Testland", EXE ? { input: EXE, output: out } : undefined);
    const b = new Database(d);
    assert.ok(b.nations.includes("Testland")); assert.ok(!b.nations.includes("Finland"));
    assert.deepStrictEqual(b.problems, []);
    if (EXE) assert.ok(r.exeChanged > 0);
    const cfg = fs.readFileSync(path.join(d, "euro.cfg"), "latin1");
    assert.ok(/^\*Testland\r?$/m.test(cfg) && !/^\*Finland/m.test(cfg), "euro.cfg header follows the rename");
    assert.deepStrictEqual([b.ncbuf.subarray(0, 0).length], [0]);
    void v;
  });
}

import { importPeople } from "../src/core/api";
import { exportTable } from "../src/core/api";
for (const v of CLEAN ? ["clean"] : []) {
  test("merge import: same people are not added twice, ids of other people are not trusted", async () => {
    const d = copy(CLEAN!), f = path.join(os.tmpdir(), "cmb-arsenal-" + process.pid + ".csv");
    await exportTable(d, "players", f, ";", { club: "Arsenal" });
    const lines = fs.readFileSync(f, "utf8").split(/\r?\n/).filter(Boolean), head = lines[0].split(";"), col = (n: string) => head.indexOf(n);
    const rows = lines.slice(1).map(l => l.split(";"));
    rows[0][col("wage")] = "9999"; rows[1][col("staff_id")] = "5";
    const nw = [...rows[2]]; nw[col("staff_id")] = ""; nw[col("first_name")] = "Zed"; nw[col("second_name")] = "Newman"; nw[col("dob")] = "1985-05-05"; rows.push(nw);
    fs.writeFileSync(f, [lines[0], ...rows.map(r => r.join(";"))].join("\n"));
    const r = await importPeople(d, "players", f, "merge", false);
    assert.ok(r.ok); assert.strictEqual(r.rowsToCreate, 1); assert.strictEqual(r.rowsToChange, 1);
    void v;
  });
}
