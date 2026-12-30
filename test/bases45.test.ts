// 4.5: databases of patches and of older seasons. CM_DATA: Data of CM 01-02 with cm0102.exe beside it. CM_OLD_DATABASES: the folder "Databases/Old Patches" of Databases.7z, the others lie beside it
import test from "node:test"; import assert from "node:assert/strict"; import * as fs from "fs"; import * as os from "os"; import * as path from "path";
import { nxSourceYear, nxWinnersBy } from "../src/core/draft"; import * as api from "../src/core/api"; import { Database } from "../src/cm0102-core/db/database"; import { readNames, readPatches } from "../src/core/names"; import { placeOfNation } from "../src/cm0102-core/db/swap";
const DATA = process.env.CM_DATA ?? "", DB = process.env.CM_OLD_DATABASES ? path.dirname(process.env.CM_OLD_DATABASES) : "", tmp = fs.mkdtempSync(path.join(os.tmpdir(), "b45-"));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const rows = (size: number, l: [number, number][]) => { const b = Buffer.alloc(size * l.reduce((n, [, c]) => n + c, 0)); let i = 0; for (const [y, c] of l) for (let k = 0; k < c; k++) b.writeInt16LE(y, size * i++ + 8); return b; };
const make = (n: string, winners: [number, number][], careers: [number, number][]) => { const d = path.join(tmp, n, "Data"); fs.cpSync("testdata/v2", d, { recursive: true }); fs.writeFileSync(path.join(d, "club_comp_history.dat"), rows(26, winners)); fs.writeFileSync(path.join(d, "staff_history.dat"), rows(17, careers)); return d; };
test("the start year of an update with few winners of 2001 comes from the careers", () => {
  assert.equal(nxSourceYear(make("update", [[1999, 200], [2000, 180], [2001, 12]], [[2000, 6000]])), 2001);
  assert.equal(nxSourceYear(make("cm0001", [[1999, 200], [2000, 180]], [[1999, 6000], [2000, 40]])), 2000);
});
test("winners move only when an exe of a later year lies beside the database", { skip: !DATA }, () => {
  const d = make("later", [[2001, 200], [2016, 150]], []); assert.equal(nxWinnersBy(d), 0);
  const S = require(path.resolve("src/cm0102-core/exe/core/startyear")), o = fs.readFileSync(path.join(path.dirname(DATA), "cm0102.exe")), top = path.dirname(d);
  const r = S.setStartYear(new Uint8Array(o), 2016, {}); fs.writeFileSync(path.join(top, "cm0102.exe"), r.bytes); assert.equal(nxWinnersBy(d), -15);
  assert.equal(nxWinnersBy(make("fine", [[2000, 200], [2001, 150]], [])), 0);
});
// a database as a whole goes through all the steps to a new game
for (const [name, dir, year] of [["CM 77-78", "Old Patches/CM 77-78", 1977], ["Saturn v1", "Saturn 2016-2020/Saturn Patch (v1) with patched April 2016 database", 2001], ["October 2023", "Nick's 2020-2026/October 2023 Data Update", 2001]] as [string, string, number][])
  test(name + ": from the database to a new game with the Recommended ways out", { skip: !DATA || !DB }, () => {
    const d = api.nxDraftNew(path.join(tmp, "d" + name), { game: path.dirname(DATA), source: path.join(DB, dir) }).dir; assert.equal(api.nxYearInfo(d).year, year);
    (api as any).nxSolve(d, { picks: {}, all: true }); const left = api.nxPreflight(d); assert.equal(left.errors.length, 0, JSON.stringify(left.errors));
  });

test("CM 77-78: West Germany, the Soviet Union and Yugoslavia have leagues, their names wait for the exe, and the French League Cup has its clubs", { skip: !DATA || !DB }, () => {
  const d = path.join(tmp, "dCM 77-78", fs.readdirSync(path.join(tmp, "dCM 77-78"))[0], "Data"), db = new Database(d), low = (x: string) => x.toLowerCase();
  const clubs = (nation: string, div: RegExp) => { const n = db.nations.findIndex(x => low(x) === low(nation)); let k = 0; for (let c = 0; c < db.nDom; c++) if (db.cbuf.readInt32LE(c * 581 + 83) === n && div.test(db.comps[db.cbuf.readInt32LE(c * 581 + 87)] ?? "")) k++; return k; };
  assert.equal(clubs("West Germany", /^German Bundesliga$/), 18); assert.equal(clubs("Soviet Union", /^Soviet Top League$/), 16); assert.ok(clubs("Yugoslavia", /First Division|First League|A1/) >= 10);
  const names = readNames(d).filter(n => n.kind === "nation").map(n => n.from + ">" + n.to); for (const n of ["Germany>West Germany", "Russia>Soviet Union"]) assert.ok(names.includes(n), n + " in " + names.join());
  assert.equal(placeOfNation(d, "Yugoslavia"), "Croatia");
  const euro = fs.readFileSync(path.join(d, "euro.cfg"), "latin1"); for (const n of ["West Germany", "Soviet Union", "East Germany", "Yugoslavia"]) assert.match(euro, new RegExp(`^\\*${n}`, "m"));
  const nat = db.comps.findIndex(x => /^French National$/i.test(x)), cfa = db.comps.findIndex(x => /^French CFA$/i.test(x)); let up = 0; for (let c = 0; c < db.nDom; c++) if (db.cbuf.readInt32LE(c * 581 + 87) === nat && db.cbuf.readInt32LE(c * 581 + 91) === cfa) up++; assert.ok(up >= 2);
});
test("1993: no nation is hidden on the screen of the leagues, neither by the start year nor by the season of the Time Machine", { skip: !DATA }, () => {
  const d = api.nxDraftNew(path.join(tmp, "hide"), { game: path.dirname(DATA) }).dir; api.nxStartYear(d, 1993); const at = readPatches(d).find(p => p.id === "start-year")!.bytes.map(b => b.at);
  const season = JSON.parse(fs.readFileSync("src/core/seasons/1993.json", "utf8")).startYear.map((b: any) => b.at); for (const l of [at, season]) { assert.ok(l.length > 100); assert.ok(!l.includes(0x41d767) && !l.includes(0x41d5e3)); }
});
for (const [n, y] of [["CM 65-66", 1965], ["CM 94-95", 1994]] as [string, number][]) test(n + ": the clubs of the American league have players on the disk", { skip: !DATA || !DB }, () => {
  const r = api.nxDraftNew(path.join(tmp, "m" + n), { game: path.dirname(DATA), source: path.join(DB, "Old Patches", n) }), db = new Database(r.dir), m = db.comps.indexOf("American Major League"); assert.ok(r.notes.some(x => /^AMERICAN MAJOR LEAGUE: \d+ made-up players/.test(x)));
  let k = 0; for (let c = 0; c < db.nDom; c++) if (db.cbuf.readInt32LE(c * 581 + 87) === m) { k++; const l = db.members().get(c) ?? []; assert.ok(l.length >= 11, db.clubNames[c]); assert.ok(db.rosterSlots(c).slice(0, 50).filter(x => x >= 0).length >= 11, db.clubNames[c]); }
  assert.equal(k, 12); assert.equal(api.nxYearInfo(r.dir).year, y);
});
test("Saturn v7: the Confederations Cup of the new game is one of national teams", { skip: !DATA || !DB }, () => {
  const top = path.join(DB, "Saturn 2016-2020"), v7 = fs.readdirSync(top).find(n => /v7/.test(n))!, d = api.nxDraftNew(path.join(tmp, "s7"), { game: path.dirname(DATA), source: path.join(top, v7) }).dir;
  const names = (f: string, size: number) => { const b = fs.readFileSync(path.join(d, f)), l: string[] = []; for (let i = 0; i + size <= b.length; i += size) l.push(b.toString("latin1", i + 4, b.indexOf(0, i + 4))); return l; };
  assert.ok(names("nation_comp.dat", 107).includes("Confederations Cup")); assert.ok(!names("club_comp.dat", 107).includes("Confederations Cup"));
  (api as any).nxSolve(d, { picks: {}, all: true }); assert.equal(api.nxPreflight(d).errors.length, 0);
});
