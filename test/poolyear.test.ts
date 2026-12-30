import test from "node:test"; import assert from "node:assert"; import * as fs from "fs"; import * as os from "os"; import * as path from "path"; import * as api from "../src/core/api";
const DATA = process.env.CM_DATA!, POOL = process.env.CM_POOL!, tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nxp-")), opt = { skip: !DATA || !POOL };
for (const [year, move] of [[2001, false], [1995, true]] as [number, boolean][]) test("people of the pool in season " + year, opt, async () => {
  const d = api.nxDraftNew(path.join(tmp, String(year)), { game: path.dirname(DATA) }).dir, run = (fn: string, ...a: any[]) => api.logged(d, fn, "", [d, ...a], () => (api as any)[fn](d, ...a)) as any;
  if (move) await run("nxSetYear", { year, move }); const r = await run("nxPeopleOfYear", { pool: POOL }); console.log(year, r.notes, r.report.leftOut, r.report.free);
  const p = api.nxPreflight(d); console.log(p.errors, p.warnings.map((w: any) => w.id + " " + w.count)); assert.equal(p.errors.length, 0);
  const l = api.leagueTable(d).filter((x: any) => x.need > 0 && (x.clubs < x.need || x.short || x.empty)); console.log("leagues short", l.length, JSON.stringify(l.slice(0, 5)));
});
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
