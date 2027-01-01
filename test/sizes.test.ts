// 3.0: League Sizes as one change of the Builder: preview, write, game exe, Undo, Redo, together with Old Nations.
import test from "node:test"; import assert from "node:assert"; import * as fs from "fs"; import * as os from "os"; import * as path from "path";
import * as api from "../src/core/api"; import { readPatches } from "../src/core/names"; import { Database } from "../src/cm0102-core/db/database"; import { minClubs } from "../src/cm0102-core/db/rules";
import * as DATA from "../src/cm0102-core/db/sizesdata.json";
const CLEAN = process.env.CM_CLEAN_DATA, EXE = process.env.CM_ORIGINAL_EXE, skip = !CLEAN, PLACES: Record<string, any> = (DATA as any).default ?? DATA;
const copy = () => { const d = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "b30-")), "Data"); fs.cpSync(CLEAN!, d, { recursive: true }); api.useNames(d); return d; };
const all = (d: string) => new Map(fs.readdirSync(d).filter(f => /\.(dat|cfg)$/i.test(f)).map(f => [f, fs.readFileSync(path.join(d, f)).toString("latin1")]));
const same = (a: Map<string, string>, b: Map<string, string>) => { for (const [f, t] of a) assert.ok(b.get(f) === t, f); };
const clubs = (d: string, division: string) => { const db = new Database(d), i = db.comps.indexOf(division); assert.ok(i >= 0, division); let n = 0; for (let c = 0; c < db.nDom; c++) if (db.cbuf.readInt32LE(c * 581 + 87) === i) n++; return n; };
const sizes = (d: string, places: string[], on = true) => { api.useNames(d); const l = places.map(place => ({ place, on })); return api.logged(d, "sizesApply", "x", [d, l], () => api.sizesApply(d, l)); };
const nations = (d: string, keys: string[]) => { api.useNames(d); const l = keys.map(key => ({ key, merge: true, rename: true, league: true })); return api.logged(d, "oldNationsApply", "x", [d, l], () => api.oldNationsApply(d, l)); };
const stops = (d: string) => api.edValidate(d).filter(c => c.level === "stop" && c.count).map(c => c.id);
const EVERY = Object.keys(PLACES);

test("every place: the preview is what comes, no new problem, the exe has the bytes, Undo and Redo", { skip }, async () => {
  const d = copy(), was = all(d), s0 = stops(d), p = api.previewSizes(d, EVERY.map(place => ({ place, on: true }))); same(was, all(d));
  const r = await sizes(d, EVERY), now = all(d); assert.deepEqual(r.reports, p); assert.deepEqual(stops(d).filter(x => !s0.includes(x)), []); assert.equal(minClubs("Greek National B Division"), 20);
  assert.ok(api.sizeChoices(d).every(c => c.on === !!c.season && !c.why)); await assert.rejects(sizes(d, ["Italy"]), /already/); same(now, all(d));
  if (EXE) { assert.ok(api.namesStatus(d).pending); api.makeExe(d, "Test.exe", EXE); const b = fs.readFileSync(path.join(d, "..", "Test.exe")); for (const x of EVERY) for (const y of PLACES[x].bytes) assert.equal(b.subarray(y.at, y.at + y.new.length / 2).toString("hex"), y.new); assert.ok(!api.namesStatus(d).pending); }
  api.undo(d); same(was, all(d)); assert.equal(readPatches(d).length, 0); assert.equal(minClubs("Greek National B Division"), 14); api.redo(d); same(now, all(d)); assert.equal(readPatches(d).filter(p => p.id.startsWith("league-size:")).length, EVERY.length);
  await sizes(d, EVERY, false); assert.equal(readPatches(d).length, 0); assert.equal(clubs(d, "English Premier Division"), 20); assert.equal(clubs(d, "Italian Serie A"), 18); assert.deepEqual(stops(d).filter(x => !s0.includes(x)), []);
});
test("Soviet Union and Yugoslavia, before and after the sizes", { skip }, async () => {
  const a = copy(), b = copy(), s0 = stops(a); await nations(a, ["soviet", "yugoslavia"]); await sizes(a, ["Russia", "Croatia"]); await sizes(b, ["Russia", "Croatia"]); await nations(b, ["soviet", "yugoslavia"]);
  for (const d of [a, b]) {
    api.useNames(d); const l = api.sizeChoices(d), ru = l.find(c => c.place === "Russia")!, cr = l.find(c => c.place === "Croatia")!; assert.equal(ru.nation, "Soviet Union"); assert.equal(cr.nation, "Yugoslavia"); assert.ok(ru.on && cr.on);
    assert.deepEqual(ru.divisions.slice(0, 2).map(x => x.clubs), [18, 24]); assert.equal(cr.divisions[0].clubs, 18); assert.deepEqual(stops(d).filter(x => !s0.includes(x)), []);
    if (EXE) assert.ok(api.makeExe(d, "Test.exe", EXE).changed > 20);
  }
});
