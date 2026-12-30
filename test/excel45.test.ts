// 4.5: More Options of the page Excel has every kind of the first page: the export with both separators, the files to fill in, and that what comes back changes only what was changed
import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import * as api from "../src/core/api";
import { readPatches } from "../src/core/names";
import { readTable } from "../src/cm0102-core/db/tableio";

const CLEAN = process.env.CM_CLEAN_DATA ?? "", skip = !CLEAN, KINDS = ["nations", "club_competitions", "nation_competitions", "referees", "cities", "stadiums", "comp_history", "award_history"];
const copy = () => { const d = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "x13-")), "Data"); fs.cpSync(CLEAN, d, { recursive: true }); return d; };

test("4.5: every kind goes out with a comma too, and as a file with only its columns", { skip }, async () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "x13o-"));
  for (const k of KINDS) {
    const f = path.join(out, k + ".csv"), e = path.join(out, k + " empty.xlsx"), r = await (api as any).nxExport(CLEAN, k, f, { delimiter: "," }); assert.ok(r.rows > 0, k);
    const t = await readTable(f); assert.equal(t.rows.length, r.rows, k); assert.ok(t.cols.length > 3, k);
    if (/_history$/.test(k)) await (api as any).nxExport(CLEAN, k, e, { empty: true }); else await (api as any).exportWorld(CLEAN, k, e, { ids: [] });
    const m = await readTable(e); assert.equal(m.rows.length, 0, k); assert.deepEqual(m.cols, t.cols, k);
  }
  fs.rmSync(out, { recursive: true, force: true });
});
test("4.5: a changed cell of an export is the only thing that changes", { skip }, async () => {
  const d = copy(), f = path.join(d, "..", "stadiums.csv"); await (api as any).nxExport(d, "stadiums", f, { delimiter: "," });
  const l = fs.readFileSync(f, "utf8").split(/\r?\n/), c = l[0].replace(/^\uFEFF/, "").split(",").indexOf("capacity"), row = l.findIndex((x, i) => i > 0 && !x.includes('"')), v = l[row].split(","); v[c] = "12345"; l[row] = v.join(","); fs.writeFileSync(f, l.join("\r\n"));
  const r = await (api as any).importWorld(d, "stadiums", f, {}, true); assert.equal(r.rowsToChange, 1); assert.equal(r.fieldsToChange <= 2, true); assert.deepEqual(r.errors, []);
  fs.rmSync(path.dirname(d), { recursive: true, force: true });
});
test("4.5: all people, and staff who play too, go out from More Options", { skip }, async () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "x45-")), x = (k: string, o: any) => (api as any).nxExport(CLEAN, k, path.join(out, k + (o.all ? " all" : "") + ".csv"), { delimiter: ",", ...o });
  const all = await x("staff", {}), pure = await x("nonplayers", {}), both = await x("nonplayers", { all: true }), i = api.dbInfo(CLEAN); assert.equal(all.rows, i.staff); assert.ok(both.rows >= pure.rows && pure.rows > 0); assert.equal(both.rows, i.nonPlayers);
  const r = await (api as any).importFile(CLEAN, "staff", all.file, { allowCreate: false, matchByName: false, deriveFromValue: false }, false); assert.deepEqual(r.errors, []); assert.equal(r.rowsToChange, 0); fs.rmSync(out, { recursive: true, force: true });
});
// the exe tools know the bytes of the seasons and of the points, so a patch does not write over them
test("4.5: every change of a season and of the points for a win has its name", { skip: skip || !process.env.CM_ORIGINAL_EXE }, () => {
  const B = require(path.resolve("src/exe/core/builder.js")), exe = fs.readFileSync(process.env.CM_ORIGINAL_EXE!), Y = require(path.resolve("src/cm0102-core/exe/core/startyear.js"));
  const d = copy(); api.useNames(d); const l = api.pointsChoices(d); api.pointsApply(d, l.map(c => ({ key: c.key, win: 2 as const }))); const b = Buffer.from(exe), at: number[] = [];
  for (const p of readPatches(d)) for (const x of p.bytes) for (let i = 0; i < x.new.length / 2; i++) { const v = parseInt(x.new.slice(2 * i, 2 * i + 2), 16); if (b[x.at + i] !== v) { b[x.at + i] = v; at.push(x.at + i); } }
  const own = B.owners(new Uint8Array(b)); assert.ok(at.length > 60); assert.deepEqual(at.filter(o => !own.has(o)), []); assert.deepEqual(B.DATA.seasons.map((s: any) => s.year), [1970, 1977, ...Array.from({ length: 21 }, (_, i) => 1980 + i)]);
  assert.ok(Y.currentYear(new Uint8Array(b)) === 2001); fs.rmSync(path.dirname(d), { recursive: true, force: true });
});
