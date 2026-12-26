// 3.2: Promotion And Relegation, and Cups as changes of the Builder: only the game exe changes, with Undo, League Sizes, Swap and the Time Machine.
import test from "node:test"; import assert from "node:assert"; import * as fs from "fs"; import * as os from "os"; import * as path from "path";
import * as api from "../src/core/api"; import { readPatches } from "../src/core/names";
const CLEAN = process.env.CM_CLEAN_DATA, EXE = process.env.CM_ORIGINAL_EXE, skip = !CLEAN;
const copy = () => { const d = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "b32-")), "Data"); fs.cpSync(CLEAN!, d, { recursive: true }); api.useNames(d); return d; };
const all = (d: string) => new Map(fs.readdirSync(d).filter(f => /\.(dat|cfg)$/i.test(f)).map(f => [f, fs.readFileSync(path.join(d, f)).toString("latin1")])), same = (a: Map<string, string>, b: Map<string, string>) => { for (const [f, t] of a) assert.ok(b.get(f) === t, f); };
const run = (d: string, name: string, l: unknown) => { api.useNames(d); return api.logged(d, name, "x", [d, l], () => (api as any)[name](d, l)); };
const ids = (d: string) => readPatches(d).map(p => p.id).sort(), places = (d: string, l: [string, number][]) => run(d, "placesApply", l.map(([place, option]) => ({ place, option }))), cups = (d: string, l: [string, any][]) => run(d, "cupsApply", l.map(([key, state]) => ({ key, state })));
const exe = (d: string) => { api.makeExe(d, "Test.exe", EXE!); const b = fs.readFileSync(path.join(d, "..", "Test.exe")); for (const p of readPatches(d)) for (const x of p.bytes) assert.equal(b.subarray(x.at, x.at + x.new.length / 2).toString("hex"), x.new, p.id); };

test("no database file changes, the window shows what was chosen, Undo and Redo", { skip }, async () => {
  const d = copy(), was = all(d); await places(d, [["England", 0], ["Spain", 0]]); same(was, all(d)); assert.deepEqual(ids(d), ["places:England", "places:Spain"]); assert.equal(api.promotionChoices(d).find(c => c.place === "England")!.on, 0);
  const state = { off: true }; await cups(d, [["EngCharity", state], ["EngFaCup", { seeded: false }]]); assert.deepEqual(api.cupsChoices(d).find(c => c.key === "EngCharity")!.state, state); assert.equal(api.cupsChoices(d).filter(c => c.changed).length, 2); same(was, all(d));
  await places(d, [["England", 1], ["Spain", -1]]); assert.ok(!ids(d).includes("places:Spain")); assert.equal(api.promotionChoices(d).find(c => c.place === "England")!.on, 1); if (EXE) exe(d);
  api.undo(d); assert.ok(ids(d).includes("places:Spain")); api.undo(d); assert.deepEqual(ids(d), ["places:England", "places:Spain"]); api.undo(d); assert.deepEqual(ids(d), []); api.redo(d); assert.deepEqual(ids(d), ["places:England", "places:Spain"]);
  await assert.rejects(places(d, [["Wales", 0]]), /cannot change/); await assert.rejects(cups(d, [["EngFaCup", { off: true }]]), /cannot be taken out/); assert.deepEqual(ids(d), ["places:England", "places:Spain"]);
});
test("everything at once with League Sizes, and the German Cup follows its divisions", { skip }, async () => {
  const d = copy(), sizes = api.sizeChoices(d).map(c => ({ place: c.place, on: true })), low = () => readPatches(d).find(p => p.id === "cup-filling:Germany")?.note ?? "";
  await cups(d, [["GerCup", { shape: 1 }]]); assert.match(low(), /: 92 /); await run(d, "sizesApply", sizes); assert.match(low(), /: 90 /); await cups(d, [["GerCup", {}]]); assert.match(low(), /: 26 /);
  await places(d, api.promotionChoices(d).map(c => [c.place, 0])); await cups(d, api.cupsChoices(d).map(c => [c.key, c.canStop ? { off: true } : { money: c.shapes[0].rounds.map(() => [5, 1]) }])); if (EXE) exe(d);
  await run(d, "sizesApply", sizes.map(s => ({ ...s, on: false }))); assert.equal(low(), "");
});
test("a nation that was swapped in plays with the rules of its place", { skip }, async () => {
  const d = copy(); await run(d, "swapApply", { slot: "Greece", nation: "Hungary" }); api.useNames(d);
  const c = api.promotionChoices(d).find(x => x.place === "Greece")!, k = api.cupsChoices(d).find(x => x.key === "GreCup")!; assert.equal(c.why, ""); assert.equal(k.why, ""); assert.equal(c.nation, "Hungary"); assert.equal(k.nation, "Hungary");
  await places(d, [["Greece", 0]]); await cups(d, [["GreCup", { seeded: true }]]); if (EXE) exe(d);
});
test("after the Time Machine: its rules for England and Italy show, and one of them can change alone", { skip }, async () => {
  const d = copy(); await run(d, "timeMachineApply", { year: 1980, fill: false }); const on = (p: string) => api.promotionChoices(d).find(c => c.place === p)!.on; assert.equal(on("England"), 1); assert.equal(on("Italy"), 0);
  await places(d, [["England", -1]]); assert.equal(on("England"), -1); assert.equal(on("Italy"), 0); assert.ok(!ids(d).includes("time-machine:places")); await cups(d, [["ItaCup", { seeded: false }], ["GreSuper", { off: true }]]); if (EXE) exe(d);
});
