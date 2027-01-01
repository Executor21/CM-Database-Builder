// South American cups of the time: the code fits the original exe, no other change of the Builder writes there, the choice, the exe, Undo, the start years and the Time Machine
import test from "node:test"; import assert from "node:assert/strict"; import * as fs from "fs"; import * as os from "os"; import * as path from "path";
import * as api from "../src/core/api"; import { readPatches, setExePatch } from "../src/core/names"; import data from "../src/core/southamdata.json"; import cwc from "../src/core/cwcdata.json";
// @ts-ignore
import * as patcher from "../src/cm0102-core/exe/core/patcher";
// @ts-ignore
import * as builder from "../src/exe/core/builder";
const CLEAN = process.env.CM_CLEAN_DATA, EXE = process.env.CM_ORIGINAL_EXE, skip = !CLEAN || !EXE, ID = "south-american-cups";
const copy = () => { const d = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "southam-")), "Data"); fs.cpSync(CLEAN!, d, { recursive: true }); api.useNames(d); return d; };
const start = (d: string, y: number) => setExePatch(d, "start-year", { id: "start-year", note: `The game starts in ${y}`, year: y, bytes: [] });
const made = (d: string) => { api.makeExe(d, "Test.exe", EXE!); return fs.readFileSync(path.join(d, "..", "Test.exe")); };
const isIn = (b: Buffer) => data.bytes.every(p => b.toString("hex", p.at, p.at + p.new.length / 2) === p.new);
const mine = new Set<number>(); for (const p of data.bytes) for (let i = 0; i < p.old.length / 2; i++) { assert.ok(!mine.has(p.at + i)); mine.add(p.at + i); }
test("southam: the code belongs to the original exe", { skip }, () => {
  const b = Buffer.from((patcher as any).expand(fs.readFileSync(EXE!)));
  for (const p of data.bytes) { assert.equal(p.old.length, p.new.length); assert.equal(b.toString("hex", p.at, p.at + p.old.length / 2), p.old, p.why); }
});
test("southam: no other change of the Builder uses the same bytes", () => {
  const changes = JSON.parse(fs.readFileSync(path.join(__dirname, "../src/exe/data/builder-changes.json"), "utf8")); assert.equal(changes.southam.runs.length, data.bytes.length); delete changes.southam; const bad: string[] = [];
  const walk = (v: any, k: string) => { if (Array.isArray(v) && typeof v[0] === "number" && typeof v[v.length - 1] === "string" && /^([0-9a-f]{2})+$/.test(v[v.length - 1])) { for (let i = 0; i < v[v.length - 1].length / 2; i++) if (mine.has(v[0] + i)) { bad.push(`${k} ${v[0].toString(16)}`); break; } } else if (v && typeof v === "object") for (const [a, x] of Object.entries(v)) walk(x, k ? k : a); };
  walk(changes, ""); assert.deepEqual(bad.slice(0, 20), []);
  for (let i = 0; i < cwc.realRoom; i++) assert.ok(!mine.has(cwc.realAt + i)); for (let i = 0; i < data.realRoom; i++) assert.ok(!mine.has(data.realAt + i));
});
test("southam: on, the exe with both kinds of cups, off, Undo, and only in games that start up to 1999", { skip }, async () => {
  const d = copy(); assert.match(api.southamChoice(d).why, /up to 1999/); assert.throws(() => api.southamApply(d, true), /up to 1999/); start(d, 2000); assert.match(api.southamChoice(d).why, /up to 1999/);
  for (const y of [1999, 1988, 1965]) { start(d, y); assert.equal(api.southamChoice(d).why, ""); assert.equal(api.southamChoice(d).real.length, y === 1999 ? 16 : 0); }
  start(d, 1988); await api.logged(d, "southamApply", "x", [], () => api.southamApply(d, true)); await api.logged(d, "cwcApply", "x", [], () => api.cwcApply(d, true)); assert.ok(api.southamChoice(d).on);
  let b = made(d); assert.equal(b.length, 0x8dc000); assert.ok(isIn(b)); for (const p of cwc.bytes) assert.equal(b.toString("hex", p.at, p.at + p.new.length / 2), p.new, p.why);
  const labels = (builder as any).find(b).map((x: any) => x.label); assert.ok(labels.includes("South American Cups Of The Time (CM Database Builder)")); assert.ok(labels.some((x: string) => x.startsWith("European Cups Of The Time")));
  start(d, 2001); b = made(d); assert.ok(!readPatches(d).some(p => p.id === ID)); assert.ok(!isIn(b)); assert.equal(b.toString("hex", data.bytes[0].at, data.bytes[0].at + 4), data.bytes[0].old);
  start(d, 1990); await api.logged(d, "southamApply", "x", [], () => api.southamApply(d, true)); await api.logged(d, "southamApply", "x", [], () => api.southamApply(d, false)); assert.ok(!api.southamChoice(d).on); api.undo(d); assert.ok(api.southamChoice(d).on);
});
for (const y of [1965, 1992, 1999, 2000]) test(`southam: Time Machine ${y}`, { skip }, () => {
  const d = copy(); api.timeMachineApply(d, { year: y, fill: false }); assert.equal(readPatches(d).some(x => x.id === ID), y <= 1999); assert.equal(isIn(made(d)), y <= 1999); if (y !== 1992) return; assert.ok(api.southamChoice(d).real.length >= 14, String(api.southamChoice(d).real));
  const d2 = copy(); api.timeMachineApply(d2, { year: y, fill: false, southam: false }); assert.ok(!api.southamChoice(d2).on);
});
