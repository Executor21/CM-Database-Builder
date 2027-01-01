// No empty years in the history of the cups of the time: the code fits the original exe, meets no other change, and goes into the exe with the cups and out with them
import test from "node:test"; import assert from "node:assert/strict"; import * as fs from "fs"; import * as os from "os"; import * as path from "path";
import * as api from "../src/core/api"; import { readPatches, setExePatch } from "../src/core/names"; import { EMPTYROWS } from "../src/core/emptyrows"; import data from "../src/core/emptyrowsdata.json";
// @ts-ignore
import * as patcher from "../src/cm0102-core/exe/core/patcher";
// @ts-ignore
import * as builder from "../src/exe/core/builder";
const CLEAN = process.env.CM_CLEAN_DATA, EXE = process.env.CM_ORIGINAL_EXE, skip = !CLEAN || !EXE;
test("emptyrows: the code belongs to the original exe, and no other change of the Builder uses the same bytes", { skip }, () => {
  const b = Buffer.from((patcher as any).expand(fs.readFileSync(EXE!))), mine = new Set<number>(); for (const p of data.bytes) { assert.equal(b.toString("hex", p.at, p.at + p.old.length / 2), p.old, p.why); for (let i = 0; i < p.old.length / 2; i++) mine.add(p.at + i); }
  const changes = JSON.parse(fs.readFileSync(path.join(__dirname, "../src/exe/data/builder-changes.json"), "utf8")); assert.equal(changes.emptyrows.runs.length, data.bytes.length); delete changes.emptyrows; const bad: string[] = [];
  const walk = (v: any, k: string) => { if (Array.isArray(v) && typeof v[0] === "number" && typeof v[v.length - 1] === "string" && /^([0-9a-f]{2})+$/.test(v[v.length - 1])) { for (let i = 0; i < v[v.length - 1].length / 2; i++) if (mine.has(v[0] + i)) bad.push(`${k} ${v[0] + i}`); } else if (v && typeof v === "object") for (const [x, y] of Object.entries(v)) walk(y, `${k}.${x}`); };
  walk(changes, ""); assert.deepEqual(bad.slice(0, 20), []);
});
test("emptyrows: with the European cups, with the South American ones, without both", { skip }, () => {
  const d = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "emptyrows-")), "Data"); fs.cpSync(CLEAN!, d, { recursive: true }); api.useNames(d); setExePatch(d, "start-year", { id: "start-year", note: "x", year: 1990, bytes: [] });
  const isIn = () => { api.makeExe(d, "Test.exe", EXE!); const b = fs.readFileSync(path.join(d, "..", "Test.exe")), i = data.bytes.every(p => b.toString("hex", p.at, p.at + p.new.length / 2) === p.new); assert.equal(readPatches(d).some(p => p.id === EMPTYROWS), i); assert.equal((builder as any).find(b).some((x: any) => x.label.startsWith("No Empty Years")), i); return i; };
  assert.ok(!isIn()); api.cwcApply(d, true); assert.ok(isIn()); api.cwcApply(d, false); assert.ok(!isIn()); api.southamApply(d, true); assert.ok(isIn()); api.southamApply(d, false); assert.ok(!isIn());
});
test("emptyrows: a draft that was made before, with the cups and without this change, becomes a game", { skip: !process.env.CM_DATA }, () => {
  const t = fs.mkdtempSync(path.join(os.tmpdir(), "emptyrows-")), d = api.nxDraftNew(path.join(t, "Drafts"), { game: path.dirname(process.env.CM_DATA!) }).dir; api.nxSetYear(d, { year: 1990, move: true }); api.southamApply(d, true); setExePatch(d, EMPTYROWS, null);
  const r = api.nxBuild(d, { out: path.join(t, "Game"), exe: "My Game.exe" }), b = fs.readFileSync(path.join(t, "Game", "My Game.exe")); assert.ok(readPatches(r.dir).some(p => p.id === EMPTYROWS)); assert.ok(data.bytes.every(p => b.toString("hex", p.at, p.at + p.new.length / 2) === p.new));
});
