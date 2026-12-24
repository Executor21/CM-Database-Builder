// 3.0.18: databases of all kinds (a preferences table of another size, databases that come with their own exe)
import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { Database } from "../src/cm0102-core/db/database";
import { checkIndexes } from "../src/cm0102-core/db/tools";
import { exeKeyNames, gameExesNear } from "../src/cm0102-core/db/gameexe";
import { KEY_SLOTS } from "../src/cm0102-core/db/gamekeys";
import { KEY_SITES } from "../src/cm0102-core/db/keysites";

const SYN = path.join(path.resolve(__dirname, ".."), "testdata");
function tmpCopy(v: string): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "cmc-"));
  for (const f of fs.readdirSync(path.join(SYN, v))) fs.copyFileSync(path.join(SYN, v, f), path.join(d, f));
  return d;
}

test("a v2 database whose preferences table has more rows than staff opens (CM 70-71 v3: 10653 for 10555)", () => {
  const d = tmpCopy("v2"), ip = path.join(d, "index.dat"), sp = path.join(d, "staff.dat");
  const idx = fs.readFileSync(ip);
  let at = -1;
  for (let o = 8; o + 67 <= idx.length; o += 67) if (idx.readInt32LE(o + 51) === 22) at = o;
  assert.ok(at > 0, "test data has a preferences table");
  const n = idx.readInt32LE(at + 55), extra = Buffer.alloc(2 * 52);
  extra.writeInt32LE(n, 0); extra.writeInt32LE(n + 1, 52);
  fs.writeFileSync(sp, Buffer.concat([fs.readFileSync(sp), extra]));
  idx.writeInt32LE(n + 2, at + 55); fs.writeFileSync(ip, idx);
  const db = new Database(d);
  assert.deepEqual(db.problems, []);
  assert.equal(db.nPf, n + 2);
  assert.equal(checkIndexes(d).prefs, n + 2);
});

/** a small PE file whose section maps file offset = address - 0x400000, as long as the highest site */
function fakeExe(point: (name: string) => string | null): Buffer {
  const sites = Object.values(KEY_SITES).flat(), size = Math.max(...sites) + 4096 + 200000;
  const b = Buffer.alloc(size);
  b.writeUInt16LE(0x5a4d, 0); b.writeUInt32LE(0x80, 0x3c); b.writeUInt32LE(0x4550, 0x80);
  b.writeUInt16LE(1, 0x86); b.writeUInt16LE(224, 0x94); b.writeUInt32LE(0x400000, 0x80 + 24 + 28);
  const s = 0x80 + 24 + 224; b.writeUInt32LE(size, s + 8); b.writeUInt32LE(0, s + 12); b.writeUInt32LE(size, s + 16); b.writeUInt32LE(0, s + 20);
  let text = size - 199000;
  const junk = text - 16; b[junk] = 1;                       // a control byte: not a text
  for (const [name, list] of Object.entries(KEY_SITES)) {
    const t = point(name);
    let addr = 0x400000 + junk;
    if (t !== null) { b.write(t, text, "latin1"); addr = 0x400000 + text; text += t.length + 1; }
    for (const site of list) b.writeUInt32LE(addr, site);
  }
  return b;
}

test("the names a changed exe looks for are read at the places of the original exe", () => {
  const exe = fakeExe(n => n === "Black" ? "Noir" : n === "White" ? null : n);
  const got = exeKeyNames({ file: "cm77.exe", original: false, bytes: exe }, KEY_SLOTS as [string, string[]][], KEY_SITES)!;
  assert.ok(got);
  const at = (name: string) => KEY_SLOTS.findIndex(k => k[1].includes(name));
  assert.deepEqual(got[at("Black")], ["noir"]);
  assert.deepEqual(got[at("White")], []);
  assert.deepEqual(got[at("Grey 1")], ["grey 1"]);
  // an exe that is no build of cm0102.exe (most places point at no text) says nothing
  assert.equal(exeKeyNames({ file: "other.exe", original: false, bytes: fakeExe(() => null) }, KEY_SLOTS as [string, string[]][], KEY_SITES), null);
});

test("game exes are found in the database folder and the folder above it, tools are not", () => {
  const top = fs.mkdtempSync(path.join(os.tmpdir(), "cme-")), data = path.join(top, "Data");
  fs.mkdirSync(data);
  const big = Buffer.alloc(6e6);
  fs.writeFileSync(path.join(top, "cm77.exe"), big);
  fs.writeFileSync(path.join(top, "CM0102Patcher.exe"), big);
  fs.writeFileSync(path.join(data, "small.exe"), Buffer.alloc(1000));
  assert.deepEqual(gameExesNear(data).map(e => path.basename(e.file)), ["cm77.exe"]);
});
