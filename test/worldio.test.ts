// Excel / CSV of referees, cities, stadiums, competitions and nations, on the original database (CM_DATA, or it is skipped).
import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "fs"; import * as os from "os"; import * as path from "path";
import { exportWorld, importWorld, WORLD_KINDS, WorldKind } from "../src/cm0102-core/db/worldio";
import { readTable, writeTable } from "../src/cm0102-core/db/tableio";
import { Database } from "../src/cm0102-core/db/database";
import { edOfficialGet, edCityList, edStadiumList } from "../src/cm0102-core/db/extras";
import { edNationGet, edCompGet } from "../src/cm0102-core/db/world";
const DATA = process.env.CM_DATA ?? "", skip = !DATA || !fs.existsSync(path.join(DATA, "index.dat"));
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "world-"));
const copy = () => { const d = tmp(); for (const f of fs.readdirSync(DATA)) if (/\.(dat|cfg)$/i.test(f)) fs.copyFileSync(path.join(DATA, f), path.join(d, f)); return d; };
const bytes = (d: string) => fs.readdirSync(d).filter(f => /\.dat$/i.test(f)).sort().map(f => fs.readFileSync(path.join(d, f)).toString("base64")).join();

test("every kind goes out and comes back without a change (xlsx and csv)", { skip }, async () => {
  const d = copy(), was = bytes(d);
  for (const k of WORLD_KINDS) for (const ext of ["xlsx", "csv"]) {
    const f = path.join(tmp(), k + "." + ext), r = await exportWorld(d, k, f); assert.ok(r.rows > 0, k);
    const i = await importWorld(d, k, f, { add: true }, true);
    assert.deepEqual([i.errors.slice(0, 5), i.rowsToChange, i.rowsToCreate, i.rowsRead, i.ignoredColumns], [[], 0, 0, r.rows, []], k + ext + JSON.stringify(i.changes.slice(0, 2)));
  }
  assert.equal(bytes(d), was);
});
const edit = async (d: string, k: WorldKind, fn: (rows: any[], cols: string[]) => any[] | void, ext = "xlsx") => { const f = path.join(tmp(), "a." + ext), g = path.join(tmp(), "b." + ext); await exportWorld(d, k, f); const t = await readTable(f); const rows = t.rows.map(r => ({ ...r })), out = fn(rows, t.cols) ?? rows; await writeTable(g, t.cols, out as any); return g; };
test("changes and new records of referees", { skip }, async () => {
  const d = copy(), n = fs.readFileSync(path.join(d, "officials.dat")).length / 43;
  const g = await edit(d, "referees", r => { Object.assign(r[3], { ca: "150", pa: "160", important_matches: "17", pressure: "3", time_keeping: "20", dob: "05/07/1960", city: "Athens, Greece" }); r.push({ official_id: "", first_name: "Nikos", second_name: "Testidis", nation: "Greece", dob: "01/02/1965", ca: "140" }); });
  const p = await importWorld(d, "referees", g, { add: true }, false); assert.deepEqual([p.errors, p.rowsToChange, p.rowsToCreate, p.applied], [[], 1, 1, false]);
  const a = await importWorld(d, "referees", g, { add: true }, true); assert.ok(a.applied && a.backup);
  const x = edOfficialGet(d, 3); assert.deepEqual([x.ca, x.pa, x.important_matches, x.pressure, x.time_keeping, x.dob], [150, 160, 17, 3, 20, "1960-07-05"]); assert.match(x.city, /^Athens, Greece/);
  const y = edOfficialGet(d, n); assert.deepEqual([y.first_name, y.second_name, y.nation, y.ca, y.pa, y.refereeing], ["Nikos", "Testidis", "Greece", 140, 140, 10]);
  const db = new Database(d); assert.deepEqual(db.problems, []); assert.equal(db.tables.find(t => t.name === "officials.dat")!.count, n + 1);
  const l = await importWorld(d, "referees", g, { add: true }, false); assert.deepEqual([l.rowsToChange, l.rowsToCreate], [0, 0]);   // the same file again changes nothing
});
test("cities and stadiums: changes, new ones, wrong rows", { skip }, async () => {
  const d = copy(); let g = await edit(d, "cities", r => { r[0].attraction = "3"; r.push({ name: "Newville", nation: "Greece", latitude: "38.5", longitude: "23" }); });
  let a = await importWorld(d, "cities", g, { add: true }, true); assert.deepEqual([a.errors, a.rowsToChange, a.rowsToCreate], [[], 1, 1]); assert.equal(edCityList(d).filter(c => c.name === "Newville")[0].nation, "Greece");
  g = await edit(d, "stadiums", r => { r[5].capacity = "90000"; r[5].roof = "yes"; r.push({ name: "New Park", city: "Newville, Greece", capacity: "12000" }); }, "csv");
  a = await importWorld(d, "stadiums", g, { add: true }, true); assert.deepEqual([a.errors, a.rowsToChange, a.rowsToCreate], [[], 1, 1]); const s = edStadiumList(d).find(x => x.name === "New Park")!; assert.deepEqual([s.city, s.capacity, s.seating], ["Newville, Greece", 12000, 12000]);
  const was = bytes(d); g = await edit(d, "stadiums", r => { r[1].seating = "999999"; r[2].city = "Nowhere"; r[3].roof = "maybe"; r[4].capacity = "10"; r[4].seating = "20"; });
  a = await importWorld(d, "stadiums", g, {}, true); assert.equal(a.errors.length, 4); assert.equal(a.applied, false); assert.equal(bytes(d), was);
});
test("nations and competitions: fields, names the exe looks for", { skip }, async () => {
  const d = copy(); let g = await edit(d, "nations", r => { const x = r.find(q => q.name === "Greece"); Object.assign(x, { reputation: "7777", uefa_1: "12.5", rival_1: "Turkey", rival_2: "-", language_1: "9" }); });
  let a = await importWorld(d, "nations", g, {}, true); assert.deepEqual([a.errors, a.rowsToChange], [[], 1]); const id = a.changes[0].id, n = edNationGet(d, id); assert.deepEqual([n.reputation, n.uefa_1, n.rival_1, n.rival_2], [7777, "12.5", "Turkey", ""]);
  g = await edit(d, "nations", r => { r.find(q => q.name === "Greece").name = "Hellas"; }); a = await importWorld(d, "nations", g, {}, true); assert.equal(a.applied, false); assert.equal(a.errors.length, 1);
  g = await edit(d, "club_competitions", r => { r[0].reputation = "15"; r[0].short_name = "New Cup"; }); a = await importWorld(d, "club_competitions", g, {}, true); assert.deepEqual([a.errors, a.rowsToChange, a.fieldsToChange], [[], 1, 2]); assert.equal(edCompGet(d, "club", 0).reputation, 15);
});
test("a file of another database is read by names; unknown records are left out or added", { skip }, async () => {
  const d = copy(); const g = await edit(d, "referees", r => { const l = r.slice(100, 400); l.forEach((x, i) => { x.official_id = String(i); x.ca = String(Math.min(200, Number(x.ca) + 1)); if (Number(x.pa) < Number(x.ca)) x.pa = x.ca; }); l.push({ official_id: "300", first_name: "Zz", second_name: "Unknownx", nation: "Greece" }); return l; });
  const a = await importWorld(d, "referees", g, { add: false }, false); assert.deepEqual(a.errors.slice(0, 3), []); assert.ok(a.rowsToChange >= 295, String(a.rowsToChange)); assert.match(a.notes.join(), /another database/); assert.match(a.notes.join(), /left out/); assert.ok(a.changes.every(c => c.id >= 100 && c.id < 400));
});
