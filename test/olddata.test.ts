import test from "node:test"; import assert from "node:assert"; import * as fs from "fs"; import * as os from "os"; import * as path from "path"; import * as api from "../src/core/api";
const DATA = process.env.CM_DATA!, OLD = process.env.CM_OLD_GAMES!, tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nxo-")), opt = { skip: !DATA || !OLD };
for (const g of ["98-99", "99-00", "00-01"]) test("the players and staff of " + g + " go to Excel and into a draft", opt, async () => {
  const w = path.join(tmp, g); fs.mkdirSync(w); const d = api.nxDraftNew(w, { game: path.dirname(DATA) }).dir, o = api.nxOldGame(d, path.join(OLD, g)); console.log(g, o); assert.ok(o.people > 1000);
  for (const k of ["players", "nonplayers"]) {
    const f = path.join(w, k + ".xlsx"), e = await api.nxExport(o.dir, k, f, {}), a = [d, k, f, { mode: "missing", contractYears: o.years }] as const;
    const plan = await api.nxBring(...a, false); assert.ok(plan.ok, plan.errors[0]); const r = await api.logged(d, "nxBring", g, [...a, true], () => api.nxBring(...a, true)); console.log(g, k, e.rows, r.notes);
    const again = await api.nxBring(...a, false); assert.equal(again.rowsToCreate, 0);
  }
  const p = api.nxPreflight(d); assert.equal(p.errors.length, 0, p.errors[0]?.title); await api.undo(d); await api.undo(d); assert.equal(api.dbInfo(d).staff, api.dbInfo(DATA).staff);
});
test("histories go to Excel and come back", opt, async () => {
  const d = api.nxDraftNew(path.join(tmp, "h"), { game: path.dirname(DATA) }).dir;
  for (const k of ["comp_history", "award_history", "career_history"]) { const f = path.join(tmp, k + ".xlsx"), e = await api.nxExport(d, k, f, {}), r = await api.nxBring(d, k, f, {}, false); console.log(k, e.rows, r.rowsRead); assert.ok(r.ok); assert.equal(r.rowsToChange + r.rowsToCreate, 0); }
});
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
test("the Time Machine in a draft, and a game out of it", { skip: !DATA }, async () => {
  const d = api.nxDraftNew(path.join(tmp, "tm"), { game: path.dirname(DATA) }).dir, c = api.timeMachineChoices(d).find((x: any) => !x.why && /1977/.test(x.season))!; assert.ok(c);
  await api.logged(d, "timeMachineApply", "", [d], () => api.timeMachineApply(d, { year: c.year })); const y = api.nxYearInfo(d); assert.equal(y.by, "timeMachine"); assert.equal(y.year, 1977);
  assert.deepEqual(api.nxPreflight(d).errors.map(e => e.title), []); const r = api.nxBuild(d, { out: path.join(tmp, "Game 1977"), exe: "My Game.exe" }); assert.equal(api.nxGameExe(r.dir).year, 1977);
  const ids = api.nxPatchList(r.dir); assert.ok(ids);
});
