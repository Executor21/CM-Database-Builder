import test from "node:test"; import assert from "node:assert"; import * as fs from "fs"; import * as os from "os"; import * as path from "path";
import * as api from "../src/core/api"; import * as S from "../src/cm0102-core/db/schema"; import { Database } from "../src/cm0102-core/db/database";
// CM_OLD_GAMES: folder with 98-99, 99-00 and 00-01 (the original games), CM_DATA: Data of CM 01/02
const DATA = process.env.CM_DATA!, OLD = process.env.CM_OLD_GAMES!, tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nxo-"));
for (const [folder, year] of [["98-99", 1998], ["99-00", 1999], ["00-01", 2000]] as [string, number][]) test(`${folder}: a whole game of CM 01/02`, { skip: !DATA || !OLD }, async () => {
  const src = path.join(OLD, folder), c = api.nxSourceCheck(src, DATA); assert.equal(c.why, ""); assert.equal(c.year, year);
  const born = (d: string) => { const b = new Database(d); const y = Array.from({ length: b.nStaff }, (_, i) => b.sbuf.readInt16LE(i * b.L.size + S.S_DOB + 2)); return [b.nStaff, y.find(v => v > 1950)!, y.reduce((t, v) => t + v, 0)]; }, dir = api.nxDraftNew(path.join(tmp, folder), { game: path.dirname(DATA), source: src }).dir;
  assert.deepEqual(born(dir), born(c.dir)); assert.equal(api.nxYearInfo(dir).year, year);
  for (const f of ["default_pic.rgn", "arial_14.fnt", "match.mbr", "events_eng.cfg", "language.ldb"]) assert.ok(fs.readFileSync(path.join(dir, f)).equals(fs.readFileSync(path.join(DATA, f))), f);
  const fix = api.nxPreflight(dir).errors.map(e => e.fix); assert.ok(fix.every(Boolean), "an error without a fix"); if (fix.length) await (api as any).edValidateFix(dir, fix); assert.deepEqual(api.nxPreflight(dir).errors.map(e => e.id), []);
  // three years on and back again: the same dates
  api.nxSetYear(dir, { year: 2001, move: true }); assert.equal(born(dir)[1], born(c.dir)[1] + 2001 - year); assert.equal(api.nxYearInfo(dir).year, 2001); api.nxSetYear(dir, { year, move: true }); assert.deepEqual(born(dir), born(c.dir));
  const r = api.nxBuild(dir, { out: path.join(tmp, folder + " game"), exe: "My Game.exe" }); assert.equal(api.nxGameExe(r.dir).year, year); assert.equal(api.namesStatus(r.dir).pending, false);
});
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
