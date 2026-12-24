import { test } from "node:test";
import * as assert from "node:assert";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { swapSlots, previewNationSwap, swapNations, previewLeagueSwap, swapLeagues, NationSwapArgs } from "../src/core/swap";
import { renameExeKeys } from "../src/core/exekeys";
import { edPreflight, installGuard } from "../src/core/preflight";
// @ts-ignore (plain JavaScript module)
import * as dbn from "../src/cm0102-core/exe/core/dbnames";
import * as NAMES from "../src/cm0102-core/exe/data/names.json";

const CLEAN = process.env.CM_CLEAN_DATA, EXE = process.env.CM_ORIGINAL_EXE, skip = { skip: !CLEAN || !EXE };
const N: any = (NAMES as any).default ?? NAMES;
function copy(): string { const d = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cmswap-")), "Data"); fs.mkdirSync(d); for (const f of fs.readdirSync(CLEAN!)) if (/\.(dat|cfg)$/i.test(f)) fs.copyFileSync(path.join(CLEAN!, f), path.join(d, f)); return d; }

/** swaps, makes the exe as the Builder does (names, then bytes checked against the original) and lets the exe's names look for their rows */
function run(a: NationSwapArgs) {
  installGuard();
  const dir = copy(), before = edPreflight(dir), pre = previewNationSwap(dir, a), r = swapNations(dir, a);
  assert.deepStrictEqual(r.renames, pre.renames); assert.deepStrictEqual(r.exePatch, pre.exePatch);
  const out = path.join(path.dirname(dir), "swap.exe"), orig = fs.readFileSync(EXE!);
  renameExeKeys(EXE!, out, r.renames.map(x => ({ from: x.from, to: x.to })));
  const b = fs.readFileSync(out);
  for (const x of r.exePatch.bytes) { assert.strictEqual(orig.subarray(x.at, x.at + 4).toString("hex"), x.old, `old bytes at ${x.at}`); assert.strictEqual(b.subarray(x.at, x.at + 4).toString("hex"), x.old); Buffer.from(x.new, "hex").copy(b, x.at); }
  const an = (dbn as any).analyse(b, (dbn as any).readDatabase(dir), [], N);
  assert.strictEqual(an.missing, 0, "every name the exe looks for is in the database");
  // every renamed key finds the row it was meant to find
  for (const x of r.renames) { const i = N.slots.findIndex(([k, l]: [string, string[]]) => k === x.kind && l[0].toLowerCase() === x.from.toLowerCase()); if (i >= 0) assert.strictEqual(an.slots[i].has.toLowerCase(), x.to.toLowerCase()); }
  const after = edPreflight(dir);
  assert.deepStrictEqual(after.block.filter(x => !before.block.includes(x)), []);
  fs.rmSync(path.dirname(dir), { recursive: true, force: true });
  return pre;
}

test("a nation takes the place of another: Israel in Denmark, Switzerland in Northern Ireland", skip, () => {
  const p = run({ slot: "Denmark", nation: "Israel" });
  assert.strictEqual(p.exePatch.bytes.length, 13); assert.strictEqual(p.exePatch.id, "swap-nation:Denmark>Israel");
  const s = run({ slot: "Northern Ireland", nation: "Switzerland" });
  assert.strictEqual(s.exePatch.bytes.length, 11);
  assert.strictEqual(s.sides[0].competitions.find(c => c.from === "Northern Irish League Premier Division")!.to, "Swiss National Division A");
  assert.strictEqual(s.sides[0].competitions.find(c => c.from === "Northern Irish Cup")!.to, "Swiss Cup");
});
test("every place can be given to a nation of its continent", skip, () => {
  for (const s of swapSlots(CLEAN!).filter(x => x.ok)) run({ slot: s.nation, nation: s.nation === "South Korea" ? "China PR" : s.nation === "Australia" ? "New Zealand" : s.nation === "Belgium" ? "Czech Republic" : "Austria" });
});
test("two playable nations change places", skip, () => { run({ slot: "Greece", nation: "Belgium", twoWay: true }); run({ slot: "Denmark", nation: "Sweden", twoWay: true }); run({ slot: "Croatia", nation: "Finland", twoWay: true }); });
test("own names", skip, () => { const p = run({ slot: "Denmark", nation: "Israel", names: { "Danish Cup": "State Cup Of Israel" } }); assert.ok(p.renames.some(r => r.from === "Danish Cup" && r.to === "State Cup Of Israel")); });
test("refusals", skip, () => {
  const d = CLEAN!, no = (a: NationSwapArgs, re: RegExp) => assert.throws(() => previewNationSwap(d, a), re);
  no({ slot: "England", nation: "Israel" }, /cannot give its place/); no({ slot: "Denmark", nation: "China PR" }, /same continent/); no({ slot: "Denmark", nation: "Greece" }, /two way swap/);
  no({ slot: "Denmark", nation: "Israel", twoWay: true }, /one way swap/); no({ slot: "Israel", nation: "Denmark" }, /no league in the game/); no({ slot: "Denmark", nation: "England", twoWay: true }, /cannot change places/);
  no({ slot: "Denmark", nation: "Israel", names: { "Danish Cup": "Swiss Cup" } }, /another nation/);
  const t = copy(); fs.writeFileSync(path.join(t, "builder_names.json"), JSON.stringify({ patches: [{ id: "swap-nation:Denmark>Israel" }] }));
  assert.throws(() => previewNationSwap(t, { slot: "Denmark", nation: "Austria" }), /undo that one first/); assert.throws(() => previewNationSwap(t, { slot: "Greece", nation: "Israel" }), /undo that one first/);
  assert.strictEqual(swapSlots(t).find(s => s.nation === "Denmark")!.ok, false);
});
test("two divisions change their clubs", skip, () => {
  const d = copy(), a = "Greek National A Division", b = "Greek National B Division", p = previewLeagueSwap(d, a, b);
  assert.strictEqual(p.toA.length, p.toB.length);
  swapLeagues(d, a, b); const q = previewLeagueSwap(d, a, b);
  assert.deepStrictEqual([...q.toB].sort(), [...p.toA].sort());
  swapLeagues(d, a, b); assert.ok(fs.readFileSync(path.join(d, "club.dat")).equals(fs.readFileSync(path.join(CLEAN!, "club.dat"))));
  assert.throws(() => previewLeagueSwap(d, a, "Danish First Division"), /not of the same nation/);
});
