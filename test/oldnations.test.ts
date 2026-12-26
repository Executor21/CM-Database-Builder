// 2.9: Old Nations and Clubs Without A Nation as one change of the Builder: preview, write, game exe, Undo, Redo.
import test from "node:test"; import assert from "node:assert"; import * as fs from "fs"; import * as os from "os"; import * as path from "path";
import * as api from "../src/core/api"; import { readNames, readPatches } from "../src/core/names"; import { Database } from "../src/cm0102-core/db/database";
const CLEAN = process.env.CM_CLEAN_DATA, EXE = process.env.CM_ORIGINAL_EXE, skip = !CLEAN;
const copy = () => { const d = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "b29-")), "Data"); fs.cpSync(CLEAN!, d, { recursive: true }); return d; };
const all = (d: string) => new Map(fs.readdirSync(d).filter(f => /\.(dat|cfg)$/i.test(f)).map(f => [f, fs.readFileSync(path.join(d, f)).toString("latin1")]));
const same = (a: Map<string, string>, b: Map<string, string>) => { for (const [f, t] of a) assert.ok(b.get(f) === t, f); };
const run = (d: string, l: any[]) => api.logged(d, "oldNationsApply", "x", [d, l], () => api.oldNationsApply(d, l));

test("six old nations: the preview is what comes, the exe is made, Undo and Redo", { skip }, async () => {
  const d = copy(), was = all(d), stops = () => api.edValidate(d).filter(c => c.level === "stop" && c.count).map(c => c.id), s0 = stops(), l = api.oldNationChoices(d).map(c => ({ key: c.key, merge: true, rename: true, league: true }));
  const p = api.previewOldNations(d, l); same(was, all(d)); assert.equal(readNames(d).length, 0);
  const r = await run(d, l), now = all(d); assert.deepEqual(r.reports, p.reports); assert.deepEqual(stops().filter(x => !s0.includes(x)), []);
  assert.deepEqual(r.reports.map(x => x.place), ["Russia", "Germany", "Finland", "South Korea", "Croatia", ""]);
  const top = r.reports[0].divisions[0]; assert.equal(top.clubs.length, 16); assert.ok(top.clubs.includes("Dinamo Kiev") && top.clubs.includes("Spartak Moscow")); assert.ok(r.reports[4].divisions[0].clubs.includes("Red Star Belgrade"));
  assert.ok(readPatches(d).some(x => x.id === "euro-places")); if (EXE) assert.ok(api.makeExe(d, "Test.exe", EXE).changed > 50);
  api.undo(d); same(was, all(d)); assert.equal(readNames(d).length, 0); assert.equal(readPatches(d).length, 0); assert.equal(api.undoState(d).undo, ""); api.redo(d); same(now, all(d)); assert.ok(readNames(d).length > 50);
});
test("a nation that cannot come puts back those before it", { skip }, async () => {
  const d = copy(), was = all(d); await assert.rejects(run(d, [{ key: "soviet", merge: true, rename: true }, { key: "yugoslavia", merge: false }, { key: "nothing" }]), /unknown old nation/); same(was, all(d)); assert.equal(readNames(d).length, 0); assert.equal(new Database(d).nations.indexOf("Russia") >= 0, true);
});
test("Kastoria gets its nation in one step, the filter of the clubs shows the rest", { skip }, async () => {
  const d = copy(), k = api.clubsWithoutNation(d).find(c => c.name === "Kastoria")!, n = api.listClubs(d, { lost: true }).length, was = all(d); await api.logged(d, "wakeClubs", "x", [], () => api.wakeClubs(d, [{ club: k.id, nation: "Greece" }]));
  assert.equal(api.listClubs(d, { lost: true }).length, n - 1); api.undo(d); same(was, all(d));
});
