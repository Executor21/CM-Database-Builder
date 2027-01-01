// 1.9: own numbers of clubs in League Sizes: write, Undo and Redo, the way to and from the sizes of a season, together with everything else that goes into the exe, and the reading of an exe knows all of it.
import test from "node:test"; import assert from "node:assert"; import * as fs from "fs"; import * as os from "os"; import * as path from "path";
import * as api from "../src/core/api"; import { readPatches } from "../src/core/names"; import { Database } from "../src/cm0102-core/db/database"; import { minClubs } from "../src/cm0102-core/db/rules"; import { freeProblem, freeSizeBytes } from "../src/cm0102-core/db/sizes";
import * as scan from "./scan";
// @ts-ignore
import * as builder from "../src/exe/core/builder";
const CLEAN = process.env.CM_CLEAN_DATA, EXE = process.env.CM_ORIGINAL_EXE, skip = !CLEAN, both = !CLEAN || !EXE;
const copy = () => { const d = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "n19-")), "Data"); fs.cpSync(CLEAN!, d, { recursive: true }); api.useNames(d); return d; };
const clubs = (d: string, division: string) => { const db = new Database(d), i = db.comps.indexOf(division); assert.ok(i >= 0, division); let n = 0; for (let c = 0; c < db.nDom; c++) if (db.cbuf.readInt32LE(c * 581 + 87) === i) n++; return n; };
const stops = (d: string) => api.edValidate(d).filter(c => c.level === "stop" && c.count).map(c => c.id);
const sizes = (d: string, l: api.SizeArgs[]) => { api.useNames(d); return api.logged(d, "sizesApply", "x", [d, l], () => api.sizesApply(d, l)); };
const free = (place: string, sizes: Record<string, number>): api.SizeArgs => ({ place, on: true, sizes }), ids = (d: string) => readPatches(d).map(p => p.id).sort();
const A = "Greek National A Division", B = "Greek National B Division", FIVE = [free("England", { "English Premier Division": 22, "English First Division": 24, "English Second Division": 24, "English Third Division": 22 }), free("Greece", { [A]: 18, [B]: 18 }), free("Spain", { "Spanish First Division": 18 }), free("Portugal", { "Portuguese Premier League": 16, "Portuguese Second League": 20 }), free("Italy", { "Italian Serie A": 16 })];
const look = (b: Uint8Array, only?: ReturnType<typeof readPatches>) => scan.scan(b, new Uint8Array(fs.readFileSync(EXE!)), only) as { unknownBytes: number; explained: { label: string }[] };
const made = (d: string, all = true) => { api.makeExe(d, "Test.exe", EXE!); return look(new Uint8Array(fs.readFileSync(path.join(d, "..", "Test.exe"))), all ? undefined : readPatches(d)); };

test("own numbers: preview, write, checks, Undo, Redo, and the way back", { skip }, async () => {
  const d = copy(), s0 = stops(d), p = api.previewSizes(d, FIVE), r = await sizes(d, FIVE); assert.deepEqual(r.reports, p); assert.deepEqual(stops(d).filter(x => !s0.includes(x)), []);
  assert.deepEqual(ids(d), ["England", "Greece", "Italy", "Portugal", "Spain"].map(x => "free-size:" + x)); assert.equal(minClubs(A), 18); assert.equal(clubs(d, A), 18); assert.equal(clubs(d, "English Third Division"), 22);
  api.undo(d); assert.deepEqual(ids(d), []); assert.equal(minClubs(A), 14); assert.equal(clubs(d, A), 16); api.redo(d); assert.equal(ids(d).length, 5); assert.equal(clubs(d, A), 18);
  await assert.rejects(sizes(d, [free("Greece", { [A]: 24, [B]: 21 })]), /44 clubs together/); assert.equal(clubs(d, A), 18);
  await sizes(d, FIVE.map(a => ({ place: a.place, on: false }))); assert.deepEqual(ids(d), []); assert.equal(clubs(d, A), 16); assert.equal(clubs(d, "Portuguese Second League"), 18); assert.deepEqual(stops(d).filter(x => !s0.includes(x)), []);
});
test("own numbers and the sizes of a season: only one of them stays", { skip }, async () => {
  const d = copy(); await sizes(d, [{ place: "Greece", on: true }]); await sizes(d, [free("Greece", { [A]: 12, [B]: 20 })]); assert.deepEqual(ids(d), ["free-size:Greece"]); assert.equal(minClubs(A), 12);
  const c = api.sizeChoices(d).find(x => x.place === "Greece")!; assert.equal(c.on, false); assert.equal(c.why, ""); assert.deepEqual(c.free!.now, { [A]: 12, [B]: 20 });
  await sizes(d, [{ place: "Greece", on: true }]); assert.deepEqual(ids(d), ["league-size:Greece"]); assert.equal(clubs(d, A), 18); assert.equal(clubs(d, B), 20);
});
test("the numbers go with the league when another nation takes the place", { skip }, async () => {
  const d = copy(), s0 = stops(d); await sizes(d, [free("Greece", { [A]: 12, [B]: 16 })]); const a = { slot: "Greece", nation: "Israel" }; await api.logged(d, "swapApply", "x", [d, a], () => api.swapApply(d, a)); api.useNames(d);
  const c = api.sizeChoices(d).find(x => x.place === "Greece")!; assert.equal(c.nation, "Israel"); assert.deepEqual(c.divisions.map(x => x.clubs), [12, 16]); assert.deepEqual(stops(d).filter(x => !s0.includes(x)), []);
});
test("one exe with own numbers, promotion, cups, points and a start in 1993: Patches knows every byte", { skip: both }, async () => {
  const d = copy(); await sizes(d, FIVE); let s = made(d); assert.equal(s.unknownBytes, 0); assert.deepEqual(s.explained.map(x => x.label).filter(x => /of the user/.test(x)).sort(), ["England 22, 24, 24, 22, 22", "Greece 18, 18", "Italy 16", "Portugal 16, 20", "Spain 18, 22"].map(x => `League sizes of the user: ${x} (CM Database Builder)`));
  api.placesApply(d, ["England", "Greece", "Spain", "Portugal", "Italy"].map(place => ({ place, option: 0 }))); const five = /^(English|Greek|Spanish|Portuguese|Italian) /;
  const cups = api.cupsChoices(d).filter(c => ["England", "Greece", "Spain", "Portugal", "Italy"].includes(c.place) && !c.why); api.cupsApply(d, cups.map(c => ({ key: c.key, state: { money: c.shapes[0].rounds.map(() => [1000, 500] as [number, number]) } })));
  const pts = api.pointsChoices(d).filter(c => five.test(c.division)); assert.ok(pts.length > 9); assert.deepEqual(pts.filter(c => c.why), []); api.pointsApply(d, pts.map(c => ({ key: c.key, win: 2 }))); api.nxStartYear(d, 1993);
  s = made(d); assert.equal(s.unknownBytes, 0); const l = s.explained.map(x => x.label); assert.equal(l.filter(x => /of the user/.test(x)).length, 5); assert.equal(l.filter(x => /^Two points/.test(x)).length, pts.length); assert.equal(l.filter(x => /^Promotion/.test(x)).length, 5); assert.ok(l.includes("Start year 1993"));
});
test("Patches: every number of clubs has its name, half of one has not", { skip: !EXE }, () => {
  const orig = fs.readFileSync(EXE!), put = (b: Buffer, place: string, s: Record<string, number>) => { for (const x of freeSizeBytes(place, s)) b.write(x.new, x.at, "hex"); return b; };
  const l: [string, Record<string, number>][] = []; for (let n = 10; n <= 24; n++) l.push(["Greece", { [A]: n, [B]: Math.min(24, 44 - n) }], ["Portugal", { "Portuguese Premier League": n, "Portuguese Second League": 34 - n }], ["Spain", { "Spanish First Division": n }], ["Italy", { "Italian Serie A": n }]);
  for (let n = 20; n <= 24; n++) l.push(["England", { "English Premier Division": n, "English First Division": 24, "English Second Division": 44 - n, "English Third Division": 24 }]);
  let seen = 0; for (const [place, s] of l) { if (freeProblem(place, s) || !freeSizeBytes(place, s).length) continue; seen++; const r = look(put(Buffer.from(orig), place, s)); assert.equal(r.unknownBytes, 0, `${place} ${Object.values(s)}`); assert.equal(r.explained.length, 1); assert.ok(r.explained[0].label.startsWith(`League sizes of the user: ${place} ${Object.values(s).join(", ")}`), r.explained[0].label); }
  assert.ok(seen > 40); const b = put(Buffer.from(orig), "Greece", { [A]: 20, [B]: 18 }); b[0x1e9b61] = orig[0x1e9b61]; assert.deepEqual(builder.find(b), []);
});
test("the Time Machine takes own numbers back and says so; Patches knows its exe", { skip: both }, async () => {
  const d = copy(); await sizes(d, FIVE); const a = { year: 1984 }; const r = await api.logged(d, "timeMachineApply", "x", [d, a], () => api.timeMachineApply(d, a)); api.useNames(d);
  assert.ok(!ids(d).some(x => x.startsWith("free-size:"))); assert.ok(r.report.notes.some(n => /League Sizes were taken back/.test(n))); assert.match(api.sizeChoices(d).find(c => c.place === "Spain")!.why, /Time Machine/);
  let s = made(d, false); assert.equal(s.unknownBytes, 0); const p = api.pointsChoices(d).filter(c => !c.why && /^(English|Greek|Spanish)/.test(c.division)); api.pointsApply(d, p.map(c => ({ key: c.key, win: (c.win === 3 ? 2 : 3) as 2 | 3 }))); s = made(d, false); assert.equal(s.unknownBytes, 0);
  for (const x of s.explained.map(e => e.label).filter(x => /^Time Machine/.test(x))) assert.match(x, /^Time Machine 1984-85/);
});
