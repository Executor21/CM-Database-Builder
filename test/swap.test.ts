import { test } from "node:test";
import * as assert from "node:assert";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { swapChoices, previewNationSwap, checkSwap, previewLeagueSwap, swapLeagues, NationSwapArgs } from "../src/cm0102-core/db/swap";
import * as api from "../src/core/api";
import { readNames, readPatches } from "../src/core/names";
import * as SWAPDATA from "../src/cm0102-core/db/swapdata.json";
import { edPreflight, installGuard } from "../src/core/preflight";
// @ts-ignore (plain JavaScript module)
import * as dbn from "../src/cm0102-core/exe/core/dbnames";
import * as NAMES from "../src/cm0102-core/exe/data/names.json";

const CLEAN = process.env.CM_CLEAN_DATA, EXE = process.env.CM_ORIGINAL_EXE, skip = { skip: !CLEAN || !EXE };
const N: any = (NAMES as any).default ?? NAMES, SWAP: any = (SWAPDATA as any).default ?? SWAPDATA;
function copy(): string { const d = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cmswap-")), "Data"); fs.mkdirSync(d); for (const f of fs.readdirSync(CLEAN!)) if (/\.(dat|cfg)$/i.test(f)) fs.copyFileSync(path.join(CLEAN!, f), path.join(d, f)); return d; }

const stops = (dir: string) => api.edValidate(dir).filter(c => c.level === "stop" && c.count > 0).map(c => c.id + ":" + c.examples[0]);
/** swaps one after the other as the window does, then makes the exe and lets its names look for their rows; [place or its holder, nation] */
function run(swaps: [string, string][], names?: Record<string, string>) {
  installGuard();
  const dir = copy(), before = edPreflight(dir), pre = [];
  for (const [slot, nation] of swaps) { const a = { slot, nation, names }, p = previewNationSwap(dir, a); api.swapApply(dir, a); assert.deepStrictEqual(checkSwap(dir, p), []); assert.deepStrictEqual(readPatches(dir).map(x => x.id).sort(), p.patches.map(x => x.id).sort()); pre.push(p); }
  api.useNames(dir); assert.deepStrictEqual(stops(dir), []);
  assert.deepStrictEqual(edPreflight(dir).block.filter(x => !before.block.includes(x)), []);
  const made = api.makeExe(dir, "Swap.exe", EXE), b = fs.readFileSync(made.file), orig = fs.readFileSync(EXE!), patches = readPatches(dir);
  for (const x of patches.flatMap(q => q.bytes)) { assert.strictEqual(orig.subarray(x.at, x.at + x.old.length / 2).toString("hex"), x.old, `old bytes at ${x.at}`); assert.strictEqual(b.subarray(x.at, x.at + x.old.length / 2).toString("hex"), x.new); }
  const an = (dbn as any).analyse(b, (dbn as any).readDatabase(dir), [], N);
  assert.strictEqual(an.missing, 0, "every name the exe looks for is in the database");
  for (const x of readNames(dir)) { const i = N.slots.findIndex(([k, l]: [string, string[]]) => k === x.kind && l[0].toLowerCase() === x.from.toLowerCase()); if (i >= 0) assert.strictEqual(an.slots[i].has.toLowerCase(), x.to.toLowerCase()); }
  const out = { pre, patches, names: readNames(dir), nations: swapChoices(dir).nations };
  api.useNames(CLEAN!); fs.rmSync(path.dirname(dir), { recursive: true, force: true });
  return out;
}

test("a nation takes the place of another: Israel in Denmark, Switzerland in Northern Ireland", skip, () => {
  const p = run([["Denmark", "Israel"]]);
  assert.strictEqual(p.patches.length, 1); assert.strictEqual(p.patches[0].bytes.length, 13); assert.strictEqual(p.patches[0].id, "swap-place:Denmark");
  const s = run([["Northern Ireland", "Switzerland"]]), to = (n: string) => s.pre[0].sides[0].competitions.find(c => c.from === n)!.to;
  assert.strictEqual(s.patches[0].bytes.length, 11); assert.strictEqual(to("Northern Irish League Premier Division"), "Swiss National Division A"); assert.strictEqual(to("Northern Irish Cup"), "Swiss Cup");
});
test("every place can be given to another nation and to one of another continent", skip, () => {
  const c = swapChoices(CLEAN!), places = c.nations.filter(x => x.place); assert.strictEqual(places.length, 21);
  for (const s of places) run([[s.nation, s.nation === "Australia" ? "New Zealand" : s.nation === "Belgium" ? "Thailand" : "Austria"]]);
});
test("two nations that play change places by themselves", skip, () => {
  const p = run([["Greece", "Holland"]]); assert.deepStrictEqual(p.pre[0].sides.map(s => `${s.nation}@${s.place}`), ["Holland@Greece", "Greece@Holland"]);
  run([["Croatia", "Finland"]]); run([["Italy", "Germany"]]); run([["Spain", "Portugal"]]); run([["France", "Scotland"]]);
});
test("a nation that gave its place takes another one, and one exe has all of it", skip, () => {
  const p = run([["Holland", "Israel"], ["Denmark", "Holland"], ["Sweden", "Denmark"], ["Greece", "Belgium"], ["Belgium", "Norway"], ["Italy", "Austria"], ["Portugal", "Italy"]]);
  assert.deepStrictEqual(Object.fromEntries(p.nations.filter(x => x.place && x.place !== x.nation).map(x => [x.nation, x.place])), { Israel: "Holland", Holland: "Denmark", Denmark: "Sweden", Norway: "Greece", Greece: "Belgium", Belgium: "Norway", Austria: "Italy", Italy: "Portugal" });
});
test("a nation that comes back to its place finds everything as it was: the original exe is enough", skip, () => {
  for (const n of ["Denmark", "Belgium", "Portugal", "Japan"]) { const p = run([[n, "Israel"], ["Israel", n]]); assert.deepStrictEqual(p.patches, []); assert.deepStrictEqual(p.names, []); }
});
test("Japan and Greece change places: the Asian cups take the winners from the place that Japan has now", skip, () => {
  const p = run([["Greece", "Japan"]]), cups = p.patches.find(x => x.id === "swap-cups:Japan")!; assert.strictEqual(cups.bytes.length, 4); assert.strictEqual(p.patches.length, 4); assert.ok(p.patches.some(x => x.id === "swap-cups:Europe"));
});
test("own names", skip, () => { const p = run([["Denmark", "Israel"]], { "Danish Cup": "State Cup Of Israel" }); assert.ok(p.names.some(r => r.from === "Danish Cup" && r.to === "State Cup Of Israel")); });
test("the lists have only what can be swapped", skip, () => {
  const c = swapChoices(CLEAN!), of = (n: string) => c.nations.find(x => x.nation === n)!;
  assert.deepStrictEqual(c.others.map(x => x.nation), ["Argentina", "Brazil", "England", "Republic of Ireland", "United States", "Wales"]);
  for (const x of c.others) assert.ok(!c.nations.some(y => y.nation === x.nation || y.partners.includes(x.nation)));
  assert.ok(of("Holland").partners.includes("Greece")); assert.ok(!of("Israel").partners.includes("Austria")); assert.ok(of("Israel").partners.includes("Holland")); assert.ok(!of("Israel").partners.includes("Australia"));
  for (const x of c.nations) for (const y of x.partners) assert.ok(of(y).partners.includes(x.nation), `${x.nation} - ${y}`);
  for (const x of c.divisions) assert.ok(c.divisions.some(y => y !== x && y.nation === x.nation));
});
test("a swap that version 2.4 made goes on", skip, () => {
  const t = copy(), nk = (n: string) => { const v = SWAP.nationKeys[n], b = Buffer.alloc(4); b.writeUInt32LE(v, 0); return b.toString("hex"); };
  fs.writeFileSync(path.join(t, "builder_names.json"), JSON.stringify({ renames: [], patches: [{ id: "swap-nation:Denmark>Israel", note: "", bytes: SWAP.slots.Denmark.sites.map((at: number) => ({ at, old: nk("denmark"), new: nk("israel") })) }] }));
  assert.throws(() => previewNationSwap(t, { slot: "Denmark", nation: "Austria" }), /has no league in the game/);
  assert.throws(() => previewNationSwap(t, { slot: "Israel", nation: "Austria" }), /does not have the competition/);   // the file above has no names
});
test("refusals", skip, () => {
  const d = CLEAN!, no = (a: NationSwapArgs, re: RegExp) => assert.throws(() => previewNationSwap(d, a), re);
  no({ slot: "England", nation: "Israel" }, /cannot give its place/); no({ slot: "Australia", nation: "Israel" }, /while Australia has no league/); no({ slot: "Israel", nation: "Denmark" }, /no league in the game/); no({ slot: "Denmark", nation: "England" }, /cannot change places/);
  no({ slot: "Denmark", nation: "Denmark" }, /two different/); no({ slot: "Denmark", nation: "Israel", names: { "Danish Cup": "Swiss Cup" } }, /another nation/);
});
test("two divisions change their clubs", skip, () => {
  const d = copy(), a = "Greek National A Division", b = "Greek National B Division", p = previewLeagueSwap(d, a, b);
  assert.strictEqual(p.toA.length, p.toB.length);
  swapLeagues(d, a, b); const q = previewLeagueSwap(d, a, b);
  assert.deepStrictEqual([...q.toB].sort(), [...p.toA].sort());
  swapLeagues(d, a, b); assert.ok(fs.readFileSync(path.join(d, "club.dat")).equals(fs.readFileSync(path.join(CLEAN!, "club.dat"))));
  assert.throws(() => previewLeagueSwap(d, a, "Danish First Division"), /not of the same nation/);
});
