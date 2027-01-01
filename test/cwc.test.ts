// European Cup Winners' Cup: the code fits the original exe, no other change of the Builder writes there, the choice, the exe, Undo, the start years and the clubs of the first season
import test from "node:test"; import assert from "node:assert/strict"; import * as fs from "fs"; import * as os from "os"; import * as path from "path";
import * as api from "../src/core/api"; import { readPatches, setExePatch } from "../src/core/names"; import data from "../src/core/cwcdata.json"; import real from "../src/core/seasons/cwc.json";
// @ts-ignore
import * as patcher from "../src/cm0102-core/exe/core/patcher";
const CLEAN = process.env.CM_CLEAN_DATA, EXE = process.env.CM_ORIGINAL_EXE, skip = !CLEAN || !EXE, REAL = real as Record<string, string[]>;
const copy = () => { const d = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cwc-")), "Data"); fs.cpSync(CLEAN!, d, { recursive: true }); api.useNames(d); return d; };
const start = (d: string, y: number) => setExePatch(d, "start-year", { id: "start-year", note: `The game starts in ${y}`, year: y, bytes: [] });
const names = (b: Buffer) => { const n = b.readUInt16LE(data.realAt + 2), out: string[] = []; let o = data.realAt + 6; for (let i = 0; i < n; i++) { const e = b.indexOf(0, o); out.push(b.toString("latin1", o, e)); o = e + 1; } return out; };
test("cwc: every season 1965-66 to 1998-99 has its clubs, none twice", () => { for (let y = 1965; y <= 1998; y++) { const l = REAL[y]; assert.ok(l?.length >= 25, String(y)); assert.equal(new Set(l).size, l.length, String(y)); } assert.equal(REAL[1999], undefined); });
test("cwc: the code belongs to the original exe and its places do not overlap", { skip }, () => {
  const b = Buffer.from((patcher as any).expand(fs.readFileSync(EXE!))), s = new Set<number>();
  for (const p of data.bytes) { assert.equal(p.old.length, p.new.length); assert.equal(b.toString("hex", p.at, p.at + p.old.length / 2), p.old, p.why); for (let i = 0; i < p.old.length / 2; i++) { assert.ok(!s.has(p.at + i)); s.add(p.at + i); } }
  assert.ok(b.subarray(data.realAt, data.realAt + data.realRoom).every(x => x === 0)); for (let i = 0; i < data.realRoom; i++) assert.ok(!s.has(data.realAt + i));
});
test("cwc: no other change of the Builder uses the same bytes", { skip }, () => {
  const mine = new Set<number>(); for (const p of data.bytes) for (let i = 0; i < p.old.length / 2; i++) mine.add(p.at + i); for (let i = 0; i < data.realRoom; i++) mine.add(data.realAt + i);
  const changes = JSON.parse(fs.readFileSync(path.join(__dirname, "../src/exe/data/builder-changes.json"), "utf8")); delete changes.cwc; const bad: string[] = [];
  const walk = (v: any, k: string) => { if (Array.isArray(v) && v.length === 2 && typeof v[0] === "number" && typeof v[1] === "string" && /^([0-9a-f]{2})+$/.test(v[1])) { for (let i = 0; i < v[1].length / 2; i++) if (mine.has(v[0] + i)) { bad.push(`${k} ${v[0].toString(16)}`); break; } } else if (v && typeof v === "object") { if (typeof v.at === "number" && typeof v.new === "string") { for (let i = 0; i < v.new.length / 2; i++) if (mine.has(v.at + i)) { bad.push(`${k} ${v.at.toString(16)}`); break; } } for (const x in v) walk(v[x], k + "/" + x); } };
  walk(changes, ""); assert.deepEqual(bad.slice(0, 20), []);
});
test("cwc: on, the exe, off, Undo, and only in games that start up to 1998", { skip }, async () => {
  const d = copy(); assert.match(api.cwcChoice(d).why, /1998-99/); assert.throws(() => api.cwcApply(d, true), /1998-99/);
  for (const y of [1998, 1988, 1965]) { start(d, y); const c = api.cwcChoice(d); assert.equal(c.why, ""); assert.equal(c.year, y); assert.ok(c.real.length >= 15, `${y}: ${c.real.length}`); }
  start(d, 1988); await api.logged(d, "cwcApply", "x", [], () => api.cwcApply(d, true)); assert.ok(api.cwcChoice(d).on);
  api.makeExe(d, "Test.exe", EXE!); let b = fs.readFileSync(path.join(d, "..", "Test.exe")); assert.equal(b.length, 0x8dc000); for (const p of data.bytes) assert.equal(b.toString("hex", p.at, p.at + p.new.length / 2), p.new, p.why);
  assert.equal(b.readUInt16LE(data.realAt), 1988); assert.equal(b.readUInt16LE(data.realAt + 4), 1); assert.deepEqual(names(b), api.cwcChoice(d).real);
  start(d, 1996); api.makeExe(d, "Test.exe", EXE!); b = fs.readFileSync(path.join(d, "..", "Test.exe")); assert.equal(b.readUInt16LE(data.realAt), 1996); assert.deepEqual(names(b), api.cwcChoice(d).real);   // the list follows the start year
  start(d, 2001); api.makeExe(d, "Test.exe", EXE!); b = fs.readFileSync(path.join(d, "..", "Test.exe")); assert.ok(!readPatches(d).some(p => p.id === "cup-winners-cup")); assert.equal(b.toString("hex", data.bytes[0].at, data.bytes[0].at + data.bytes[0].old.length / 2), data.bytes[0].old);
  start(d, 1988); await api.logged(d, "cwcApply", "x", [], () => api.cwcApply(d, true)); await api.logged(d, "cwcApply", "x", [], () => api.cwcApply(d, false)); assert.ok(!api.cwcChoice(d).on); api.undo(d); assert.ok(api.cwcChoice(d).on);
});
for (const y of [1965, 1988, 1998, 1999]) test(`cwc: Time Machine ${y}`, { skip }, () => {
  const d = copy(); api.timeMachineApply(d, { year: y, fill: false }); const p = readPatches(d).find(x => x.id === "cup-winners-cup"); if (y > 1998) { assert.equal(p, undefined); return; }
  const c = api.cwcChoice(d); assert.ok(c.on); assert.equal(c.real.length, (p!.data as any).clubs); assert.ok(c.real.length >= REAL[y].length - 5, `${c.real.length} of ${REAL[y].length}`);
  api.makeExe(d, "Test.exe", EXE!); assert.deepEqual(names(fs.readFileSync(path.join(d, "..", "Test.exe"))), c.real); if (y !== 1988) return;
  const d2 = copy(); api.timeMachineApply(d2, { year: y, fill: false, cwc: false }); assert.ok(!api.cwcChoice(d2).on);
});
