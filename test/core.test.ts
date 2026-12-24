import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";
import * as S from "../src/cm0102-core/db/schema";
import { norm } from "../src/cm0102-core/db/binary";
import ExcelJS from "exceljs";
import { dbInfo, exportTable, importFile, createBlank, exportAnnotated } from "../src/core/api";
import { Database } from "../src/cm0102-core/db/database";
import { readTable, writeTable, DATE_COLS, dmy } from "../src/cm0102-core/db/tableio";
import { buildRows, columnsFor, staffRow } from "../src/cm0102-core/db/rows";
import { ATTR_NAMES } from "../src/cm0102-core/db/schema";

const ROOT = path.resolve(__dirname, "..");
const SYN = path.join(ROOT, "testdata");
const OPT = { allowCreate: false, matchByName: false, deriveFromValue: false };

function tmpCopy(v: "v1" | "v2"): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "cmt-"));
  for (const f of fs.readdirSync(path.join(SYN, v))) fs.copyFileSync(path.join(SYN, v, f), path.join(d, f));
  return d;
}
function py(...args: string[]) {
  const r = spawnSync("python3", [path.join(ROOT, "tools", "oracle.py"), ...args], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
}
const sameDb = (a: string, b: string) => {
  for (const f of ["staff.dat", "club.dat", "nation.dat", "first_names.dat", "second_names.dat", "common_names.dat", "index.dat"])
    assert.ok(fs.readFileSync(path.join(a, f)).equals(fs.readFileSync(path.join(b, f))), `${f} differs`);
};

for (const v of ["v1", "v2"] as const) {
  test(`${v}: loads and is consistent`, () => {
    const i = dbInfo(path.join(SYN, v));
    assert.equal(i.layout, v); assert.equal(i.staff, 36); assert.equal(i.players, 30); assert.equal(i.nonPlayers, 6);
    assert.deepEqual(i.problems, []); assert.deepEqual(i.derived, { rosters: 0, names: 0, nations: 0 });
  });

  test(`${v}: player/club export equals the Python reference`, async () => {
    const d = tmpCopy(v), out = fs.mkdtempSync(path.join(os.tmpdir(), "cmo-"));
    for (const kind of ["players", "clubs", "nations"] as const) {
      await exportTable(d, kind, path.join(out, kind + ".csv"), ",");
      py("export", d, kind, path.join(out, kind + ".py.csv"));
      const a = await readTable(path.join(out, kind + ".csv")), b = await readTable(path.join(out, kind + ".py.csv"));
      assert.equal(a.rows.length, b.rows.length);
      const common = b.cols.filter(c => a.cols.includes(c));
      assert.ok(common.length >= b.cols.length - 0);
      a.rows.forEach((r, i) => common.forEach(c => assert.equal(r[c], DATE_COLS.has(c) ? dmy(b.rows[i][c]) : b.rows[i][c], `${kind} row ${i} col ${c}`)));
    }
  });

  test(`${v}: export then import without edits changes nothing (csv and xlsx, all tables)`, async () => {
    const d = tmpCopy(v), out = fs.mkdtempSync(path.join(os.tmpdir(), "cmo-"));
    for (const kind of ["players", "nonplayers", "staff", "clubs"] as const)
      for (const ext of ["csv", "xlsx"]) {
        const f = path.join(out, `${kind}.${ext}`);
        await exportTable(d, kind, f, ";");
        const r = await importFile(d, kind, f, OPT, false);
        assert.deepEqual(r.errors, [], `${kind}.${ext}`);
        assert.equal(r.rowsToChange, 0, `${kind}.${ext} should not change anything`);
      }
  });
}

test("edit players via xlsx, club move updates rosters, result is consistent", async () => {
  const d = tmpCopy("v2"), f = path.join(d, "..", `p-${Date.now()}.xlsx`);
  await exportTable(d, "players", f);
  const t = await readTable(f);
  const p = t.rows.find(r => r.club_id !== "-1")!;
  const target = (parseInt(p.club_id) + 1) % 6;
  const rows = t.rows.map(r => ({ ...r }));
  const mine = rows.find(r => r.staff_id === p.staff_id)!;
  mine.club_id = String(target); mine.ca = "199"; mine.dob = "10.02.1980"; mine.wage = "12345";
  await writeTable(f, t.cols, rows as any);
  const prev = await importFile(d, "players", f, OPT, false);
  assert.ok(prev.ok, prev.errors.join("\n"));
  assert.equal(prev.rowsToChange, 1);
  const done = await importFile(d, "players", f, OPT, true);
  assert.ok(done.applied && done.verified, done.errors.join("\n"));
  const db = new Database(d);
  assert.deepEqual(db.derivedProblems(), { rosters: 0, names: 0, nations: 0 });
  assert.ok(db.rosterSlots(target).includes(parseInt(p.staff_id)));
  const bdir = path.join(d, "cm0102db_backup");
  assert.ok(fs.existsSync(bdir));
  const stamps = fs.readdirSync(bdir);
  assert.ok(stamps.length >= 1 && stamps.every(x => /^\d{8}_\d{6}$/.test(x)), stamps.join(","));
  assert.equal(path.basename(path.dirname(done.backup!)), "cm0102db_backup");
});

test("bad rows block everything", async () => {
  const d = tmpCopy("v2"), f = path.join(d, "bad.csv");
  const before = fs.readFileSync(path.join(d, "staff.dat"));
  fs.writeFileSync(f, "staff_id;ca;club\n0;250;Alpha FC\n1;100;Nowhere FC\n2;abc;\n");
  const r = await importFile(d, "players", f, OPT, true);
  assert.equal(r.ok, false); assert.equal(r.applied, false); assert.equal(r.errors.length, 3);
  assert.ok(before.equals(fs.readFileSync(path.join(d, "staff.dat"))));
});

test("create new players: result is byte-identical to the Python reference", async () => {
  // the reference leaves unspecified attributes at 0, the new tool at 10 (like the Transfer Tool), so attributes are given explicitly
  const attrs = ATTR_NAMES, tens = attrs.map(() => "10").join(";");
  const d1 = tmpCopy("v2"), d2 = tmpCopy("v2"), f = path.join(d1, "new.csv");
  const head = "first_name;second_name;common_name;dob;nation1;club;ca;pa;wage;gk;finishing;contract_end;" + attrs.join(";");
  const rowsTxt = [
    `Nikos;Smith;;12.03.1985;Greece;Alpha FC;120;150;5000;1;15;2005-06-30;${tens}`,
    `Karel;Novak;Kiko;1990-05-05;Czech Republic;;90;120;;5;12;;${tens}`,
    `\u013buboš;Dvorak;;1991-01-02;Czech Republic;Beta United;50;80;100;1;9;;${tens}`,
  ];
  fs.writeFileSync(f, [head, ...rowsTxt].join("\n"));
  const r = await importFile(d1, "players", f, { allowCreate: true, matchByName: false, deriveFromValue: false }, true);
  assert.equal(r.ok, false);                                  // the third name has a letter the game cannot display
  assert.ok(r.errors.some(e => /cannot display/.test(e)));
  rowsTxt[2] = rowsTxt[2].replace("\u013buboš", "Lubos");
  fs.writeFileSync(f, [head, ...rowsTxt].join("\n"));
  fs.copyFileSync(f, path.join(d2, "new.csv"));
  const r2 = await importFile(d1, "players", f, { allowCreate: true, matchByName: false, deriveFromValue: false }, true);
  assert.ok(r2.applied, r2.errors.join("\n"));
  assert.deepEqual(r2.newIds, [36, 37, 38]);
  py("import", d2, "players", path.join(d2, "new.csv"));
  sameDb(d1, d2);
});

test("new players get sensible defaults (attributes 10, positions 1, reputation 1)", async () => {
  const d = tmpCopy("v2"), f = path.join(d, "n.csv");
  fs.writeFileSync(f, "first_name;second_name;dob;nation1\nTest;Player;1990-01-01;Greece\n");
  const r = await importFile(d, "players", f, { allowCreate: true, matchByName: false, deriveFromValue: false }, true);
  assert.ok(r.applied, r.errors.join("\n"));
  const row = buildRows(new Database(d), "players").find(x => x.first_name === "Test")!;
  assert.equal(row.tackling, 10); assert.equal(row.gk, 1); assert.equal(row.world_rep, 1); assert.equal(row.wage, 100);
});

test("create new non-players and edit non-player attributes", async () => {
  const d = tmpCopy("v2"), f = path.join(d, "np.csv");
  fs.writeFileSync(f, [
    "first_name;second_name;dob;nation1;club;club_job;ca;pa;coaching;judgement;attacking",
    "Alex;Jones;1960-04-04;England;Gamma City;5;100;120;17;16;15",
    "Mark;Brown;1962-02-02;England;Gamma City;5;100;120;17;16;15",
    "Pavel;Dvorak;1962-02-02;Greece;;;10;10;12;;",
  ].join("\n"));
  const bad = await importFile(d, "nonplayers", f, { allowCreate: true, matchByName: false, deriveFromValue: false }, false);
  assert.equal(bad.ok, false);                                         // two managers for one club cannot both fit
  assert.ok(bad.errors.some(e => /no free place/.test(e)));
  fs.writeFileSync(f, fs.readFileSync(f, "utf8").replace("Mark;Brown;1962-02-02;England;Gamma City;5", "Mark;Brown;1962-02-02;England;Gamma City;8"));
  const ok = await importFile(d, "nonplayers", f, { allowCreate: true, matchByName: false, deriveFromValue: false }, true);
  assert.ok(ok.applied && ok.verified, ok.errors.join("\n"));
  const db = new Database(d);
  assert.equal(db.nNp, 9); assert.equal(db.nStaff, 39);
  assert.deepEqual(db.derivedProblems(), { rosters: 0, names: 0, nations: 0 });
  const rows = buildRows(db, "nonplayers");
  const alex = rows.find(r => r.first_name === "Alex")!;
  assert.equal(alex.coaching, 17); assert.equal(alex.judgement, 16); assert.equal(alex.club_job, 5);
  // change an existing non-player's attribute through the staff_id
  const g = path.join(d, "np2.csv");
  fs.writeFileSync(g, `staff_id;coaching;tactics\n${alex.staff_id};3;4\n`);
  const r3 = await importFile(d, "nonplayers", g, OPT, true);
  assert.ok(r3.applied, r3.errors.join("\n"));
  const alex2 = buildRows(new Database(d), "nonplayers").find(r => r.staff_id === alex.staff_id)!;
  assert.equal(alex2.coaching, 3); assert.equal(alex2.tactics, 4);
});

test("blank database keeps clubs/nations but no people, and can be filled again", async () => {
  const src = tmpCopy("v2"), out = path.join(os.tmpdir(), "cmblank-" + Date.now());
  const res = createBlank(src, out, { eraseStaff: true, eraseHistory: true });
  assert.ok(res.files >= 8);
  const i = dbInfo(out);
  assert.equal(i.staff, 1); assert.equal(i.clubs, 6); assert.equal(i.nations, 5);
  assert.deepEqual(i.derived, { rosters: 0, names: 0, nations: 0 });
  assert.equal(dbInfo(src).staff, 36);                                   // template untouched
  const f = path.join(out, "fill.csv");
  fs.writeFileSync(f, "first_name;second_name;dob;nation1;club;ca\nJohn;Smith;1980-01-01;England;Alpha FC;100\nNikos;Papas;1981-02-02;Greece;;80\n");
  const r = await importFile(out, "players", f, { allowCreate: true, matchByName: false, deriveFromValue: false }, true);
  assert.ok(r.applied && r.verified, r.errors.join("\n"));
  const db = new Database(out);
  assert.equal(db.nStaff, 3); assert.equal(db.nPl, 3);
  assert.deepEqual(db.derivedProblems(), { rosters: 0, names: 0, nations: 0 });
});

test("new players and staff can be created in the original (v1) layout", async () => {
  const d = tmpCopy("v1");
  assert.equal(dbInfo(d).layout, "v1"); assert.equal(dbInfo(d).canCreatePeople, true);
  const before = new Database(d); const n0 = before.nStaff, p0 = before.nPl, np0 = before.nNp;
  const f = path.join(d, "new.csv");
  fs.writeFileSync(f, "first_name;second_name;dob;nation1;club;club_job;ca\nJohn;Newman;1990-03-04;England;Alpha FC;11;120\nNikos;Neos;1991-05-06;Greece;;;90\n");
  const r = await importFile(d, "players", f, { allowCreate: true, matchByName: false, deriveFromValue: false }, true);
  assert.ok(r.applied && r.verified, r.errors.join("\n"));
  const g = path.join(d, "newstaff.csv");
  fs.writeFileSync(g, "first_name;second_name;dob;nation1;club;club_job;coaching;tactics\nAnna;Coach;1975-01-02;England;Alpha FC;8;15;12\n");
  const r2 = await importFile(d, "nonplayers", g, { allowCreate: true, matchByName: false, deriveFromValue: false }, true);
  assert.ok(r2.applied && r2.verified, r2.errors.join("\n"));
  const db = new Database(d);
  assert.equal(db.layout, "v1");
  assert.equal(db.nStaff, n0 + 3); assert.equal(db.nPl, p0 + 2); assert.equal(db.nNp, np0 + 1);
  assert.deepEqual(db.derivedProblems(), before.derivedProblems());
  const rows = buildRows(db, "players").filter(x => x.second_name === "Newman");
  assert.equal(rows.length, 1); assert.equal(rows[0].ca, 120); assert.equal(rows[0].club, "Alpha FC");
  const st = buildRows(db, "nonplayers").find(x => x.second_name === "Coach")!;
  assert.equal(st.coaching, 15); assert.equal(st.tactics, 12);
  // inline preferences / youth pointer of the new records are "none"
  const o = db.so(n0); for (let k = 0; k < 12; k++) assert.equal(db.sbuf.readInt32LE(o + 97 + 4 * k), -1);
  assert.equal(db.sbuf.readInt32LE(o + 149), -1);
});

test("auto-fix repairs incomplete rows of new people and reports what it did", async () => {
  const d = tmpCopy("v2"); const f = path.join(d, "inc.csv");
  fs.writeFileSync(f, "first_name;second_name;dob;year_of_birth;nation1;club;club_job;home_rep;world_rep;squad_number\n" +
    "Ann;Fixer;;1985;;Alpha FC;11;300;300;177\nSolo;;1990-01-01;;England;;;300;5;3\n");
  const opt = { allowCreate: true, matchByName: false, deriveFromValue: false };
  const bad = await importFile(d, "players", f, opt, false);
  assert.equal(bad.ok, false);
  const good = await importFile(d, "players", f, { ...opt, autoFix: true }, true);
  assert.ok(good.applied && good.verified, good.errors.join("\n"));
  assert.ok(good.fixes.some(x => x.what.startsWith("home_rep") && x.count === 2));
  const db = new Database(d);
  const a = buildRows(db, "players").find(x => x.second_name === "Fixer")!;
  assert.equal(a.dob, "1985-01-01"); assert.equal(a.home_rep, 200); assert.equal(a.world_rep, 200); assert.equal(a.squad_number, 0); assert.ok(a.nation1);
  const b = buildRows(db, "players").find(x => x.common_name === "Solo")!;
  assert.equal(b.first_name, ""); assert.equal(b.nation1, "England");
});

test("skipInvalid leaves unfixable rows out and imports the rest", async () => {
  const d = tmpCopy("v1"); const f = path.join(d, "mix.csv");
  fs.writeFileSync(f, "first_name;second_name;dob;nation1\nGood;Guy;1990-01-01;England\nBad;Guy;1990-01-01;Atlantis\n");
  const opt = { allowCreate: true, matchByName: false, deriveFromValue: false, skipInvalid: true };
  const r = await importFile(d, "players", f, opt, true);
  assert.ok(r.applied); assert.equal(r.rowsToCreate, 1); assert.equal(r.rowsSkipped, 1);
});

test("xlsx export is grouped (outline levels) and coloured, and re-imports cleanly", async () => {
  const d = tmpCopy("v2"), f = path.join(d, "g.xlsx");
  await exportTable(d, "players", f);
  const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(f);
  const ws = wb.worksheets[0];
  const hdr = ws.getRow(1); const idx: Record<string, number> = {};
  hdr.eachCell((c, n) => { idx[String(c.value)] = n; });
  const lvl = (n: string) => ws.getColumn(idx[n]).outlineLevel || 0;
  assert.equal(lvl("staff_id"), 0); assert.equal(lvl("adaptability"), 1); assert.equal(lvl("pace"), 1);
  const fill = (n: string) => JSON.stringify((hdr.getCell(idx[n]).fill as any)?.fgColor);
  assert.notEqual(fill("staff_id"), fill("pace"));
  const r = await importFile(d, "players", f, OPT, false);
  assert.equal(r.errors.length, 0, r.errors.join("\n"));
});

test("annotated export marks error and fixed rows", async () => {
  const d = tmpCopy("v2"), f = path.join(d, "inc.csv"), out = path.join(d, "ann.xlsx");
  fs.writeFileSync(f, "first_name;second_name;dob;year_of_birth;nation1;club;club_job;home_rep\nAnn;Fixer;;1985;;Alpha FC;11;0\nBad;Guy;1990-01-01;Atlantis;;;;5\n");
  const opt = { allowCreate: true, matchByName: false, deriveFromValue: false, autoFix: true };
  const res = await exportAnnotated(d, "players", f, opt, out, true);
  assert.ok(res.errors >= 1 && res.fixed >= 1, JSON.stringify(res));
  const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(out);
  const ws = wb.worksheets[0]; const cols: Record<string, number> = {};
  ws.getRow(1).eachCell((c, n) => { cols[String(c.value)] = n; });
  assert.ok(cols._status && cols._problems && cols._row);
  const statuses: string[] = []; const fills: string[] = [];
  ws.eachRow((row, n) => { if (n > 1) { statuses.push(String(row.getCell(cols._status).value)); fills.push(String((row.getCell(1).fill as any)?.fgColor?.argb)); } });
  assert.ok(statuses.some(x => /ERROR/.test(x)) && statuses.some(x => /FIXED/.test(x)), statuses.join(","));
  assert.ok(fills.includes("FFFFD6D6"), fills.join(","));
});

test("excel serial numbers are accepted as dates", async () => {
  const { parseDate } = await import("../src/cm0102-core/db/dates");
  assert.equal(parseDate("28167"), "1977-02-11");
  assert.equal(parseDate("35066"), "1996-01-02");
});

test("unknown staff_id is created as a new person when creation is allowed", async () => {
  const d = tmpCopy("v2"); const f = path.join(d, "u.csv");
  fs.writeFileSync(f, "staff_id;first_name;second_name;dob;nation1;club;club_job\n999999;Zed;Unknown;1990-01-01;England;;\n");
  const noc = await importFile(d, "players", f, { allowCreate: false, matchByName: false, deriveFromValue: false }, false);
  assert.equal(noc.ok, false);
  const r = await importFile(d, "players", f, { allowCreate: true, matchByName: false, deriveFromValue: false }, true);
  assert.ok(r.applied && r.verified, r.errors.join("\n")); assert.equal(r.rowsToCreate, 1);
  assert.ok(buildRows(new Database(d), "players").some(x => x.second_name === "Unknown"));
});

test("ignoreStaffId creates everyone as new even when the id exists", async () => {
  const d = tmpCopy("v2"); const f = path.join(d, "i.csv");
  const before = new Database(d).nStaff;
  fs.writeFileSync(f, "staff_id;first_name;second_name;dob;nation1\n0;Aa;Bb;1990-01-01;England\n1;Cc;Dd;1991-01-01;England\n");
  const r = await importFile(d, "players", f, { allowCreate: true, matchByName: false, deriveFromValue: false, ignoreStaffId: true }, true);
  assert.ok(r.applied, r.errors.join("\n")); assert.equal(r.rowsToCreate, 2);
  assert.equal(new Database(d).nStaff, before + 2);
});

test("club names match regardless of accents / special characters, long or short name", async () => {
  const { norm, loose } = await import("../src/cm0102-core/db/binary");
  assert.equal(norm("Atlético Sport Aviação"), norm("Atletico Sport Aviacao"));
  assert.equal(norm("Montpellier Hérault SC"), norm("montpellier herault sc"));
  assert.equal(loose("RAA La Louvièroise"), loose("RAA La Louvieroise"));
});

test("fuzzy club names: unknown characters and doubled letters, only when unambiguous", async () => {
  const { fuzzyFind } = await import("../src/cm0102-core/db/importer");
  const m = new Map<string, number>([["br¤ndbyernes if", 1], ["rot-weiss oberhausen", 2], ["silkeborg if", 3], ["bor¤ndbyernes x", 4]]);
  assert.equal(fuzzyFind(m, "Brondbyernes IF"), 1);
  assert.equal(fuzzyFind(m, "Rot-Weis Oberhausen"), 2);
  assert.equal(fuzzyFind(m, "Silkeb�rg IF"), 3);
  assert.equal(fuzzyFind(m, "Nothing"), undefined);
});

test("fuzzy names: degraded spellings resolve by a small unique edit distance", async () => {
  const { fuzzyFind } = await import("../src/cm0102-core/db/importer");
  const m = new Map<string, number>([["brondbyernes idraets forening", 1], ["stabaek if", 2], ["stabaek if b", 3], ["surinam", 4], ["ithrottafelag akranes", 5]]);
  assert.equal(fuzzyFind(m, "Brondbyernes Idrats Forening"), 1);
  assert.equal(fuzzyFind(m, "Stabak IF"), 2);
  assert.equal(fuzzyFind(m, "Suriname"), 4);
  assert.equal(fuzzyFind(m, "Iyrottafelag Akranes"), 5);
  assert.equal(fuzzyFind(m, "Completely Different FC"), undefined);
});

test("auto-fix removes characters the game cannot display from names of new people", async () => {
  const d = tmpCopy("v2"); const f = path.join(d, "bad.csv");
  fs.writeFileSync(f, "first_name;second_name;dob;nation1\nLucio;Flav��;1990-01-01;England\nThai\uD83D;Zico中;1990-01-01;England\n");
  const base = { allowCreate: true, matchByName: false, deriveFromValue: false };
  assert.equal((await importFile(d, "players", f, base, false)).ok, false);
  const r = await importFile(d, "players", f, { ...base, autoFix: true }, true);
  assert.ok(r.applied, r.errors.join("\n")); assert.equal(r.rowsToCreate, 2);
});

test("damaged character between letters becomes a space", async () => {
  const d = tmpCopy("v2"); const f = path.join(d, "sp.csv");
  fs.writeFileSync(f, "common_name;dob;nation1\nThai\uFFFDZico;1990-01-01;England\nLucio Flav\uFFFD\uFFFD;1990-01-01;England\n");
  const r = await importFile(d, "players", f, { allowCreate: true, matchByName: false, deriveFromValue: false, autoFix: true }, true);
  assert.ok(r.applied, r.errors.join("\n"));
  const names = buildRows(new Database(d), "players").map(x => x.common_name);
  assert.ok(names.includes("Thai Zico") && names.includes("Lucio Flav"), names.join("|"));
});

test("staff with roles 16/17 and manager + reserve manager at one club import without roster errors", async () => {
  const d = tmpCopy("v2"); const f = path.join(d, "st.csv");
  fs.writeFileSync(f, "first_name;second_name;dob;nation1;club;club_job\nAa;Res;1960-01-01;England;Alpha FC;7\nBb;Man;1960-01-01;England;Alpha FC;5\nCc;Pundit;1960-01-01;England;Alpha FC;17\nDd;Ret;1960-01-01;England;;16\n");
  const r = await importFile(d, "nonplayers", f, { allowCreate: true, matchByName: false, deriveFromValue: false, ignoreStaffId: true }, true);
  assert.ok(r.applied && r.verified, r.errors.join("\n"));
  assert.deepEqual(new Database(d).derivedProblems(), { rosters: 0, names: 0, nations: 0 });
});

test("names of existing people can be changed and the name counters stay consistent", async () => {
  const d = tmpCopy("v2"), f = path.join(d, "rn.csv");
  const db0 = new Database(d);
  const p = buildRows(db0, "players")[0];
  fs.writeFileSync(f, `staff_id;second_name;first_name\n${p.staff_id};Renamedxyz;\n`);
  const r = await importFile(d, "players", f, OPT, true);
  assert.ok(r.applied && r.verified, r.errors.join("\n"));
  const db = new Database(d);
  assert.equal(buildRows(db, "players").find(x => String(x.staff_id) === String(p.staff_id))!.second_name, "Renamedxyz");
  assert.deepEqual(db.derivedProblems(), { rosters: 0, names: 0, nations: 0 });
});

test("index.dat with trailing zero bytes is accepted and kept", async () => {
  const d = tmpCopy("v2"); const ip = path.join(d, "index.dat");
  fs.writeFileSync(ip, Buffer.concat([fs.readFileSync(ip), Buffer.alloc(3)]));
  const db = new Database(d);
  assert.ok(db.nStaff > 0);
  const bad = tmpCopy("v2"); fs.writeFileSync(path.join(bad, "index.dat"), Buffer.concat([fs.readFileSync(path.join(bad, "index.dat")), Buffer.from([1, 2, 3])]));
  assert.throws(() => new Database(bad), /unexpected size/);
});

test("dates are exported as DD/MM/YYYY (csv text, xlsx date cells) and read back", async () => {
  const d = tmpCopy("v2"), out = fs.mkdtempSync(path.join(os.tmpdir(), "cmo-"));
  await exportTable(d, "players", path.join(out, "p.csv"), ";");
  const t = await readTable(path.join(out, "p.csv"));
  const dob = t.rows.map(r => r.dob).find(x => x);
  assert.match(dob!, /^\d{2}\/\d{2}\/\d{4}$/);
  const { parseDate } = await import("../src/cm0102-core/db/dates");
  assert.equal(parseDate("31/12/1999"), "1999-12-31");
  await exportTable(d, "players", path.join(out, "p.xlsx"), ";");
  const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(path.join(out, "p.xlsx"));
  const ws = wb.worksheets[0]; const col = (ws.getRow(1).values as any[]).indexOf("dob");
  assert.equal(ws.getRow(2).getCell(col).numFmt, "dd/mm/yyyy");
});

// ------------------------------------------------------------------ v2.8 features
import { repairDb, listBackups, restoreBackup, lookups, browse, compareDbs, findDbDuplicates, findSimilarPeople, checkIndexes, qualityReport, suggestNames } from "../src/core/api";

test("repairDb fixes damaged nation counters, keeps the name weights and keeps a backup", async () => {
  const d = tmpCopy("v2");
  const db = new Database(d);
  db.names.second.writeInt8(5, 59); db.dirty.add("second_names.dat");
  db.nbuf.writeInt32LE(777, 0 * 290 + S.N_STAFF); db.dirty.add("nation.dat");
  db.save(false);
  assert.equal(new Database(d).derivedProblems().names, 0);
  assert.ok(new Database(d).derivedProblems().nations > 0);
  const r = repairDb(d);
  assert.ok(r.fixed.nations > 0 && r.fixed.names === 0 && r.after.nations === 0 && r.after.rosters === 0, JSON.stringify(r));
  assert.equal(new Database(d).names.second.readInt8(59), 5, "the weight of a name row is the game's, not a use count");
  assert.ok(fs.existsSync(r.backup));
});

test("name weights (+59) stay as they are on rename, and a new name row gets weight 1", async () => {
  const d = tmpCopy("v2"), f = path.join(d, "w.csv");
  const db0 = new Database(d);
  const before = { first: Buffer.from(db0.names.first), second: Buffer.from(db0.names.second), common: Buffer.from(db0.names.common) };
  const p = buildRows(db0, "players")[0];
  fs.writeFileSync(f, `staff_id;second_name\n${p.staff_id};Weightxyz\n`);
  const r = await importFile(d, "players", f, OPT, true);
  assert.ok(r.applied && r.verified, r.errors.join("\n"));
  const db = new Database(d);
  for (const k of ["first", "second", "common"] as const)
    for (let i = 0; i < before[k].length / 60; i++) assert.equal(db.names[k][i * 60 + 59], before[k][i * 60 + 59], `${k} name ${i}`);
  const n = db.names.second.length / 60 - 1;
  assert.equal(db.names.second.toString("latin1", n * 60, n * 60 + 9), "Weightxyz");
  assert.equal(db.names.second[n * 60 + 59], 1);
});

test("a reserve manager (7) holds the assistant place when it is free, as in the SI databases", () => {
  const R = (m: [number, number][]) => Database.buildRoster(m).slots;
  const a = R([[10, 5], [11, 7]]);
  assert.equal(a[S.R_MAN], 10); assert.equal(a[S.R_ASS], 11);
  const b = R([[11, 7], [12, 6]]);
  assert.equal(b[S.R_ASS], 12); assert.ok(!b.includes(11), "with an assistant the reserve manager has no place");
  assert.equal(Database.buildRoster([[11, 7], [12, 6]]).failed.length, 0);
  const c = R([[11, 7]]);
  assert.equal(c[S.R_MAN], -1); assert.equal(c[S.R_ASS], 11);
  assert.ok(Database.sectionsFit(7, new Set(["ass"])) && Database.sectionsFit(7, new Set()) && !Database.sectionsFit(7, new Set(["man"])));
});

test("backups can be listed and restored", async () => {
  const d = tmpCopy("v2"), f = path.join(d, "u.csv");
  fs.writeFileSync(f, "first_name;second_name;dob;nation1\nAa;Backup;01/01/1990;England\n");
  const before = new Database(d).nStaff;
  const r = await importFile(d, "players", f, { allowCreate: true, matchByName: false, deriveFromValue: false }, true);
  assert.ok(r.applied);
  const list = listBackups(d);
  assert.equal(list.length, 1);
  assert.ok(list[0].files.includes("staff.dat"));
  assert.equal(new Database(d).nStaff, before + 1);
  const res = restoreBackup(d, list[0].name);
  assert.ok(res.restored.includes("staff.dat"));
  assert.equal(new Database(d).nStaff, before);
  assert.equal(listBackups(d).length, 2);
  assert.throws(() => restoreBackup(d, "../x"), /invalid/);
});

test("export filter, browse and lookups", async () => {
  const d = tmpCopy("v2"), out = fs.mkdtempSync(path.join(os.tmpdir(), "cmo-"));
  const lk = lookups(d); assert.ok(lk.nations.length > 0 && lk.clubs.length > 0);
  const all = buildRows(new Database(d), "players");
  const nat = String(all[0].nation1);
  const n = await exportTable(d, "players", path.join(out, "f.csv"), ";", { nation: nat });
  assert.equal(n, all.filter(r => r.nation1 === nat).length);
  const b = browse(d, "players", String(all[0].second_name || all[0].common_name), 0, 10);
  assert.ok(b.total >= 1 && b.rows.length >= 1 && b.cols.includes("name"));
  assert.equal(browse(d, "players", "", 0, 5).rows.length, 5);
});

test("compare two databases", async () => {
  const a = tmpCopy("v2"), b = tmpCopy("v2");
  const p = buildRows(new Database(b), "players")[0];
  const f = path.join(b, "c.csv");
  fs.writeFileSync(f, `staff_id;ca\n${p.staff_id};${Number(p.ca) === 77 ? 78 : 77}\n`);
  assert.ok((await importFile(b, "players", f, OPT, true)).applied);
  fs.writeFileSync(f, "first_name;second_name;dob;nation1\nNew;Person;01/01/1990;England\n");
  assert.ok((await importFile(b, "players", f, { allowCreate: true, matchByName: false, deriveFromValue: false }, true)).applied);
  const r = await compareDbs(a, b, "players");
  assert.equal(r.changed, 1); assert.equal(r.added, 1); assert.equal(r.removed, 0);
});

test("duplicate rows in the file: first kept by default, choice via skipRows, both kept on request", async () => {
  const d = tmpCopy("v2"), f = path.join(d, "dup.csv");
  fs.writeFileSync(f, "first_name;second_name;dob;nation1;ca\nAa;Twin;01/01/1990;England;50\nAa;Twin;01/01/1990;England;60\nBb;Single;02/02/1991;England;50\n");
  const base = { allowCreate: true, matchByName: false, deriveFromValue: false };
  const r1 = await importFile(d, "players", f, base, false);
  assert.equal(r1.duplicates.length, 1); assert.equal(r1.rowsToCreate, 2); assert.equal(r1.dupSkipped, 1);
  assert.deepEqual(r1.duplicates[0].rows.map(x => x.kept), [true, false]);
  const r2 = await importFile(d, "players", f, { ...base, skipRows: [2] }, false);       // keep the second one
  assert.deepEqual(r2.duplicates[0].rows.map(x => x.kept), [false, true]); assert.equal(r2.rowsToCreate, 2);
  const r3 = await importFile(d, "players", f, { ...base, skipRows: [] }, false);        // keep both
  assert.equal(r3.rowsToCreate, 3); assert.equal(r3.dupSkipped, 0);
  const ra = await importFile(d, "players", f, { ...base, skipRows: [3] }, true);        // apply, first kept
  assert.equal(ra.applied, true, JSON.stringify(ra.errors));
});

test("same staff_id twice is a duplicate group, not an error", async () => {
  const d = tmpCopy("v2"), f = path.join(d, "dup2.csv");
  const p = buildRows(new Database(d), "players")[0];
  fs.writeFileSync(f, `staff_id;ca\n${p.staff_id};70\n${p.staff_id};71\n`);
  const r = await importFile(d, "players", f, OPT, false);
  assert.equal(r.duplicates.length, 1); assert.equal(r.errors.length, 0);
});

test("duplicates in the database are found", async () => {
  const d = tmpCopy("v2"), f = path.join(d, "twin.csv");
  fs.writeFileSync(f, "first_name;second_name;dob;nation1\nZed;Twinname;01/01/1990;England\nZed;Twinname;01/01/1990;England\n");
  assert.ok((await importFile(d, "players", f, { allowCreate: true, matchByName: false, deriveFromValue: false, skipRows: [] }, true)).applied);
  const r = await findDbDuplicates(d, "players");
  assert.ok(r.groups >= 1 && r.list.some(g => g.people.some(p => p.name.includes("Twinname"))));
});

test("unknown club: suggestions and aliases", async () => {
  const d = tmpCopy("v2"), f = path.join(d, "al.csv");
  const db = new Database(d);
  const real = db.clubNames[0];
  const typo = real.slice(0, -3) + "xyz";
  assert.ok(suggestNames(db, "club", typo).includes(real));
  fs.writeFileSync(f, `first_name;second_name;dob;nation1;club;club_job\nAa;Alias;01/01/1990;England;${typo};11\n`);
  const base = { allowCreate: true, matchByName: false, deriveFromValue: false };
  const r1 = await importFile(d, "players", f, base, false);
  assert.equal(r1.ok, false); assert.equal(r1.unknown.length, 1); assert.ok(r1.unknown[0].suggestions.includes(real));
  const r2 = await importFile(d, "players", f, { ...base, aliases: { [`club|${norm(typo)}`]: real } }, false);
  assert.equal(r2.errors.length, 0, r2.errors.join("\n"));
});

test("a manager arriving where a reserve manager already sits keeps the rosters consistent", async () => {
  const d = tmpCopy("v2"), f = path.join(d, "rm.csv"), g = path.join(d, "rm2.csv");
  const o = { allowCreate: true, matchByName: false, deriveFromValue: false };
  const hdr = "first_name;second_name;dob;nation1;club;club_job;ca;pa";
  fs.writeFileSync(f, [hdr, "Rita;Reserve;1960-04-04;England;Gamma City;7;100;120"].join("\n"));
  const r1 = await importFile(d, "nonplayers", f, o, true); assert.ok(r1.applied, r1.errors.join("\n"));
  fs.writeFileSync(g, [hdr, "Mike;Manager;1961-03-03;England;Gamma City;5;100;120"].join("\n"));
  const r2 = await importFile(d, "nonplayers", g, o, true); assert.ok(r2.applied && r2.verified, r2.errors.join("\n"));
  const db = new Database(d); assert.deepEqual(db.derivedProblems(), { rosters: 0, names: 0, nations: 0 });
});

test("apply right after the preview reuses the checked plan; a changed file or database falls back to a fresh check", async () => {
  const d = tmpCopy("v2"), f = path.join(d, "reuse.csv");
  const o = { allowCreate: true, matchByName: false, deriveFromValue: false };
  const hdr = "first_name;second_name;dob;nation1;club;club_job;ca;pa";
  fs.writeFileSync(f, [hdr, "Nina;Keeper;1960-04-04;England;Gamma City;8;100;120"].join("\n"));
  const p = await importFile(d, "nonplayers", f, o, false); assert.ok(p.ok && p.rowsToCreate === 1);
  const a = await importFile(d, "nonplayers", f, o, true); assert.ok(a.applied && a.verified, a.errors.join("\n"));
  // preview, then the file changes: the apply must use the new content
  fs.writeFileSync(f, [hdr, "Olga;Coach;1961-04-04;England;Gamma City;8;100;120", "Pia;Coach;1962-04-04;England;Gamma City;8;100;120"].join("\n"));
  await importFile(d, "nonplayers", f, o, false);
  fs.writeFileSync(f, [hdr, "Rosa;Coach;1963-04-04;England;Gamma City;8;100;120"].join("\n"));
  const n0 = new Database(d).nStaff;
  const b = await importFile(d, "nonplayers", f, o, true); assert.ok(b.applied, b.errors.join("\n"));
  assert.equal(new Database(d).nStaff, n0 + 1);
});

test("a nonplayer row for a player without staff record attaches a staff record (player-manager)", async () => {
  const d = tmpCopy("v2"), f = path.join(d, "att.csv");
  const db0 = new Database(d);
  let pid = -1; for (let s = 0; s < db0.nStaff; s++) if (db0.po(s) >= 0 && !db0.hasNp(s)) { pid = s; break; }
  assert.ok(pid >= 0, "fixture has a player without staff record");
  const np0 = db0.nNp;
  fs.writeFileSync(f, ["staff_id;coaching;judgement", `${pid};17;15`].join("\n"));
  const p = await importFile(d, "nonplayers", f, { allowCreate: false, matchByName: false, deriveFromValue: false }, false);
  assert.ok(p.ok, p.errors.join("\n"));
  const r = await importFile(d, "nonplayers", f, { allowCreate: false, matchByName: false, deriveFromValue: false }, true);
  assert.ok(r.applied && r.verified, r.errors.join("\n"));
  const db = new Database(d);
  assert.equal(db.nNp, np0 + 1); assert.ok(db.hasNp(pid)); assert.ok(db.po(pid) >= 0);
  assert.deepEqual(db.derivedProblems(), { rosters: 0, names: 0, nations: 0 });
  const row = staffRow(db, pid, "nonplayers");
  assert.equal(Number(row.coaching), 17); assert.equal(Number(row.judgement), 15);
  assert.ok(staffRow(db, pid, "players").ca !== undefined);                  // still a player too
});

test("blank database that keeps the players and removes only staff", () => {
  for (const lay of ["v2", "v1"] as const) {
    const src = tmpCopy(lay), out = path.join(os.tmpdir(), "kp-" + lay + "-" + Date.now());
    const before = new Database(src);
    const players = [...Array(before.nStaff).keys()].filter(s => before.po(s) >= 0).length;
    const r = createBlank(src, out, { eraseStaff: true, keepPlayers: true, eraseHistory: false });
    assert.ok(r.summary.some(x => /kept \d+ players/.test(x)), r.summary.join("; "));
    const db = new Database(out);
    assert.equal(db.nPl, players); assert.equal(db.nStaff, players);
    assert.deepEqual(db.derivedProblems(), { rosters: 0, names: 0, nations: 0 });
    for (let s = 0; s < db.nStaff; s++) assert.ok(db.po(s) >= 0);
    assert.equal(new Database(src).nStaff, before.nStaff);                       // the template is untouched
  }
});

test("compare: selected differences of another database are applied to the current one", async () => {
  const { applyCompare } = await import("../src/core/api");
  const a = tmpCopy("v2"), b = tmpCopy("v2");
  const pa = buildRows(new Database(a), "players")[0];
  const f = path.join(a, "c.csv");
  fs.writeFileSync(f, `staff_id;ca\n${pa.staff_id};${Number(pa.ca) === 77 ? 78 : 77}\n`);
  assert.ok((await importFile(a, "players", f, OPT, true)).applied);                      // A differs from B in one player
  fs.writeFileSync(f, "first_name;second_name;dob;nation1\nExtra;Person;01/01/1990;England\n");
  assert.ok((await importFile(a, "players", f, { allowCreate: true, matchByName: false, deriveFromValue: false }, true)).applied);   // and has one more person
  const cmp = await compareDbs(a, b, "players");
  assert.equal(cmp.changed, 1); assert.equal(cmp.removed, 1);
  const ids = cmp.list.filter(x => x.status !== "ADDED").map(x => x.id);
  const res = await applyCompare(a, b, "players", ids);
  assert.deepEqual(res.errors, []); assert.equal(res.updated, 1); assert.equal(res.created, 1);
  const cmp2 = await compareDbs(a, b, "players");
  assert.equal(cmp2.changed, 0);                                                           // nothing left to differ except the new person's id
  assert.deepEqual(new Database(b).derivedProblems(), { rosters: 0, names: 0, nations: 0 });
});

test("player-manager row with ignoreStaffId matches the existing player by name and attaches/updates instead of duplicating", async () => {
  const d = tmpCopy("v2"), f = path.join(d, "pm.csv");
  const db0 = new Database(d);
  let pid = -1; for (let s = 0; s < db0.nStaff; s++) if (db0.po(s) >= 0 && !db0.hasNp(s)) { pid = s; break; }
  const r0 = buildRows(db0, "players").find(r => Number(r.staff_id) === pid)!;
  const n0 = db0.nStaff;
  fs.writeFileSync(f, ["staff_id;first_name;second_name;dob;nation1;club;club_job;coaching", `999;${r0.first_name};${r0.second_name};${dmy(String(r0.dob))};${r0.nation1};${r0.club};12;19`].join("\n"));
  const o = { allowCreate: true, ignoreStaffId: true, matchByName: false, deriveFromValue: false };
  const p = await importFile(d, "nonplayers", f, o, false);
  assert.equal(p.rowsToCreate, 0, JSON.stringify(p.errors));
  const a = await importFile(d, "nonplayers", f, o, true); assert.ok(a.applied && a.verified, a.errors.join("\n"));
  const db = new Database(d); assert.equal(db.nStaff, n0); assert.ok(db.hasNp(pid));
});

// ---------------------------------------------------------------- 2.12: delete people, write journal, backups, encodings, tolerance
test("deletePeople removes people, renumbers, empties the history and leaves a consistent database (v1 and v2)", async () => {
  const { deletePeople, listBackups } = await import("../src/core/api");
  for (const lay of ["v1", "v2"] as const) {
    const d = tmpCopy(lay), db0 = new Database(d);
    const victims = [3, 7, 11].filter(i => i < db0.nStaff);
    const r = deletePeople(d, victims);
    assert.equal(r.removed, victims.length);
    const db = new Database(d);
    assert.equal(db.nStaff, db0.nStaff - victims.length - (0));
    assert.deepEqual(db.problems, []);
    assert.deepEqual(db.derivedProblems(), { rosters: 0, names: 0, nations: 0 });
    for (let s = 0; s < db.nStaff; s++) assert.equal(db.sbuf.readInt32LE(db.so(s) + S.S_ID), s);        // ids are 0..n-1 again
    assert.ok(fs.existsSync(path.join(r.backup, "staff.dat")));                                          // the old staff.dat is in the backup
    assert.ok(!fs.existsSync(path.join(d, "cm0102db_writing.json")), "journal must be removed after a successful write");
    assert.equal(listBackups(d).length, 1);
    assert.throws(() => deletePeople(d, [99999999]), /does not exist/);
  }
});

test("interrupted write: journal is reported, blocks further writes and disappears after restoring the backup", async () => {
  const { restoreBackup, listBackups } = await import("../src/core/api");
  const { JOURNAL } = await import("../src/cm0102-core/db/database");
  const d = tmpCopy("v2"), f = path.join(d, "x.csv"), orig = fs.readFileSync(path.join(d, "staff.dat"));
  const p0 = buildRows(new Database(d), "players")[0];
  fs.writeFileSync(f, `staff_id;ca\n${p0.staff_id};${Number(p0.ca) === 77 ? 78 : 77}\n`);
  const a = await importFile(d, "players", f, OPT, true); assert.ok(a.applied);
  assert.ok(!fs.existsSync(path.join(d, JOURNAL)));
  assert.equal(dbInfo(d).interrupted, undefined);
  const name = path.basename(a.backup!);
  fs.writeFileSync(path.join(d, JOURNAL), JSON.stringify({ backup: name, started: "2026-01-01T00:00:00Z", files: ["staff.dat"] }));
  assert.equal(dbInfo(d).interrupted?.backup, name);
  fs.writeFileSync(f, `staff_id;ca\n${p0.staff_id};${Number(p0.ca) === 55 ? 56 : 55}\n`);
  await assert.rejects(importFile(d, "players", f, OPT, true), /interrupted/);
  restoreBackup(d, name);
  assert.equal(dbInfo(d).interrupted, undefined);
  assert.ok(fs.readFileSync(path.join(d, "staff.dat")).equals(orig));
  assert.ok(listBackups(d).length >= 2);
});

test("two writes in the same second keep separate backups (the first one is not overwritten)", async () => {
  const { listBackups } = await import("../src/core/api");
  const d = tmpCopy("v2"), f = path.join(d, "x.csv"), orig = fs.readFileSync(path.join(d, "staff.dat"));
  const p0 = buildRows(new Database(d), "players")[0], ca = Number(p0.ca);
  const set = (v: number) => fs.writeFileSync(f, `staff_id;ca\n${p0.staff_id};${v}\n`);
  set(ca === 61 ? 62 : 61); const a = await importFile(d, "players", f, OPT, true);
  set(ca === 63 ? 64 : 63); const b = await importFile(d, "players", f, OPT, true);
  assert.ok(a.applied && b.applied); assert.notEqual(a.backup, b.backup);
  const oldest = listBackups(d).map(x => x).sort((x, y) => x.name.localeCompare(y.name))[0];
  assert.ok(fs.readFileSync(path.join(oldest.path, "staff.dat")).equals(orig), "the oldest backup must hold the original file");
});

test("pruneBackups keeps the newest N backups only", async () => {
  const { listBackups, pruneBackups } = await import("../src/core/api");
  const d = tmpCopy("v2"), f = path.join(d, "x.csv");
  const p0 = buildRows(new Database(d), "players")[0], ca = Number(p0.ca);
  for (let i = 0; i < 4; i++) { fs.writeFileSync(f, `staff_id;ca\n${p0.staff_id};${(ca + 1 + i) % 99 + 1}\n`); assert.ok((await importFile(d, "players", f, OPT, true)).applied); }
  assert.equal(listBackups(d).length, 4);
  const newest = listBackups(d).slice(0, 2).map(x => x.name);
  const r = pruneBackups(d, 2);
  assert.equal(r.deleted, 2); assert.equal(r.kept, 2); assert.ok(r.freedBytes > 0);
  assert.deepEqual(listBackups(d).map(x => x.name), newest);
  assert.equal(pruneBackups(d, 0).kept, 1);                      // never deletes everything
});

test("CSV files that are not UTF-8 (Excel ANSI) are decoded as Windows-1252 / Windows-1253", async () => {
  const tio = await import("../src/cm0102-core/db/tableio");
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "enc-")), f = path.join(d, "a.csv");
  fs.writeFileSync(f, Buffer.from("staff_id;first_name\r\n1;caf\xe9 Mu\xf1oz\r\n", "latin1"));
  let t = await tio.readTable(f); assert.equal(t.rows[0].first_name, "café Muñoz"); assert.equal(tio.lastCsvEncoding, "windows-1252");
  fs.writeFileSync(f, Buffer.concat([Buffer.from("staff_id;first_name\r\n1;", "latin1"), Buffer.from([0xD0, 0xE1, 0xF0, 0xE1, 0xE4, 0xEF, 0xF0, 0xEF, 0xF5, 0xEB, 0xEF, 0xF2]), Buffer.from("\r\n", "latin1")]));
  t = await tio.readTable(f); assert.equal(t.rows[0].first_name, "Παπαδοπουλος"); assert.equal(tio.lastCsvEncoding, "windows-1253");
  fs.writeFileSync(f, "﻿staff_id;first_name\r\n1;Grêmio\r\n", "utf8");
  t = await tio.readTable(f); assert.equal(t.rows[0].first_name, "Grêmio"); assert.equal(tio.lastCsvEncoding, "utf-8");
});

test("whole extra records at the end of a table (index.dat count is smaller than the file) are tolerated", () => {
  const d = tmpCopy("v2");
  const p = path.join(d, "first_names.dat"); fs.appendFileSync(p, Buffer.alloc(60));
  const i = dbInfo(d); assert.deepEqual(i.problems, []);
  const p2 = path.join(d, "club.dat"); fs.appendFileSync(p2, Buffer.alloc(581));
  assert.deepEqual(dbInfo(d).problems, []);
  fs.appendFileSync(p2, Buffer.alloc(100));                                   // a partial record is still damage
  assert.throws(() => dbInfo(d), /damaged/);
});

test("compare: 'all only in the other' applies every such person, and the pairing survives new staff_ids", async () => {
  const { applyCompare } = await import("../src/core/api");
  const a = tmpCopy("v2"), b = tmpCopy("v2"), f = path.join(a, "n.csv");
  const lines = ["first_name;second_name;dob;nation1"]; for (let i = 0; i < 12; i++) lines.push(`Zed${i};Qwerty${i};0${1 + i % 9}/02/19${80 + i};England`);
  fs.writeFileSync(f, lines.join("\n"));
  assert.ok((await importFile(a, "players", f, { allowCreate: true, matchByName: false, deriveFromValue: false }, true)).applied);
  const before = await compareDbs(a, b, "players"); assert.equal(before.removed, 12);
  const res = await applyCompare(a, b, "players", [], true, true, false);
  assert.deepEqual(res.errors, []); assert.equal(res.created, 12);
  const after = await compareDbs(a, b, "players");
  assert.equal(after.removed, 0); assert.equal(after.added, 0);                  // the new people got other staff_ids, but are paired by name / birth / nation
  const again = await applyCompare(a, b, "players", [], true, true, false);      // a second click must not create duplicates
  assert.equal(again.created, 0);
});

test("XLSX templates: basic and full, for players and staff; a filled template imports as new people", async () => {
  const { makeTemplate } = await import("../src/core/api");
  const d = tmpCopy("v2"), out = fs.mkdtempSync(path.join(os.tmpdir(), "tpl-"));
  const nPl0 = new Database(d).nPl, nNp0 = new Database(d).nNp;
  const cols = async (f: string) => { const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(f); return { wb, head: (wb.worksheets[0].getRow(1).values as any[]).slice(1) as string[], sheets: wb.worksheets.map(w => w.name) }; };
  const sizes: Record<string, number> = {};
  for (const [kind, full] of [["players", false], ["players", true], ["nonplayers", false], ["nonplayers", true]] as const) {
    const f = path.join(out, `${kind}_${full}.xlsx`);
    const r = await makeTemplate(f, kind, full, d);
    const t = await cols(f); sizes[`${kind}${full}`] = r.columns;
    assert.equal(t.head.length, r.columns); assert.deepEqual(t.sheets.slice(0, 4), ["Data", "Notes", "Jobs", "Nations"]); assert.ok(t.sheets.includes("Clubs"));
    assert.ok(!t.head.includes("staff_id") && !t.head.includes("club_id"));
    assert.ok(["first_name", "second_name", "dob", "nation1", "club", "ca", "pa", "caps", "goals"].every(c => t.head.includes(c)));
  }
  assert.ok(sizes.playerstrue > sizes.playersfalse && sizes.nonplayerstrue > sizes.nonplayersfalse);
  assert.ok((await cols(path.join(out, "players_true.xlsx"))).head.includes("acceleration"));
  assert.ok((await cols(path.join(out, "nonplayers_true.xlsx"))).head.includes("coaching_gks"));
  // fill one row of each basic template and import it
  const fill = async (f: string, row: Record<string, string | number>) => {
    const t = await cols(f); const ws = t.wb.worksheets[0];
    ws.addRow(t.head.map(c => row[c] ?? null)); await t.wb.xlsx.writeFile(f);
  };
  const fp = path.join(out, "players_false.xlsx"), fs2 = path.join(out, "nonplayers_false.xlsx");
  await fill(fp, { first_name: "Tpl", second_name: "Playerson", dob: "05/03/1998", nation1: "England", ca: 90, pa: 130, home_rep: 50, current_rep: 50, world_rep: 40, d: 18, right: 18, centre: 18 });
  await fill(fs2, { first_name: "Tpl", second_name: "Coachson", dob: "05/03/1970", nation1: "England", club_job: 8, ca: 60, pa: 60, home_rep: 40, current_rep: 40, world_rep: 30, coaching: 15 });
  const o = { allowCreate: true, matchByName: false, deriveFromValue: false, autoFix: true };
  const a = await importFile(d, "players", fp, o, true); assert.ok(a.applied, a.errors.join("; "));
  const b = await importFile(d, "nonplayers", fs2, o, true); assert.ok(b.applied, b.errors.join("; "));
  const db = new Database(d); assert.equal(db.nPl, nPl0 + 1); assert.equal(db.nNp, nNp0 + 1);
  assert.deepEqual(db.derivedProblems(), { rosters: 0, names: 0, nations: 0 });
});

test("update templates have staff_id first and the name columns; a filled one changes only the cells that are filled", async () => {
  const { makeTemplate } = await import("../src/core/api");
  const d = tmpCopy("v2"), out = fs.mkdtempSync(path.join(os.tmpdir(), "tplu-"));
  const rows = buildRows(new Database(d), "players"); const p0 = rows[0], p1 = rows[1];
  for (const [kind, full] of [["players", false], ["players", true], ["nonplayers", false], ["nonplayers", true]] as const) {
    const f = path.join(out, `u_${kind}_${full}.xlsx`); await makeTemplate(f, kind, full, d, "update");
    const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(f);
    const head = (wb.worksheets[0].getRow(1).values as any[]).slice(1) as string[];
    assert.equal(head[0], "staff_id"); assert.ok(head.includes("first_name") && head.includes("second_name") && head.includes("common_name") && !head.includes("club_id"));
    assert.ok(head.includes("ca") && head.includes("pa"));
    const notes = wb.getWorksheet("Notes")!; assert.ok(/empty = no change/i.test(String(notes.getRow(3).getCell(2).value)));
  }
  const f = path.join(out, "u_players_false.xlsx"), wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(f);
  const ws = wb.worksheets[0], head = (ws.getRow(1).values as any[]).slice(1) as string[];
  const fillRow = (id: number, v: Record<string, number>) => ws.addRow(head.map(c => c === "staff_id" ? id : v[c] ?? null));
  const ca0 = Number(p0.ca), wage0 = p0.wage;
  fillRow(Number(p0.staff_id), { ca: ca0 === 77 ? 78 : 77 }); ws.getRow(ws.rowCount).getCell(head.indexOf("first_name") + 1).value = "Renamed"; fillRow(Number(p1.staff_id), { pa: Number(p1.pa) === 66 ? 67 : 66, current_rep: Number(p1.current_rep) === 88 ? 89 : 88 });
  await wb.xlsx.writeFile(f);
  const r = await importFile(d, "players", f, OPT, true); assert.ok(r.applied, r.errors.join("; "));
  const after = buildRows(new Database(d), "players");
  assert.equal(Number(after[0].ca), ca0 === 77 ? 78 : 77); assert.equal(after[0].wage, wage0); assert.equal(after[0].first_name, "Renamed"); assert.equal(after[0].second_name, p0.second_name);          // empty cells changed nothing
  assert.equal(Number(after[1].pa), Number(p1.pa) === 66 ? 67 : 66); assert.equal(after[1].ca, p1.ca);
});

test("similar-name search finds synonyms, 1-letter typos and common names, and keeps exact duplicates for the other tool", async () => {
  const d = tmpCopy("v2"); const f = path.join(d, "sim.csv");
  fs.writeFileSync(f, "first_name;second_name;common_name;dob;nation1;club;club_job;ca\n" +
    "Alexander;Bobrovsky;;1988-03-04;England;;;100\n" +      // same person as the next two
    "Alex;Bobrovski;;1988-09-09;England;;;100\n" +
    "Alexander;Bobrowsky;;1987-01-01;England;;;100\n" +
    "Peter;Zzexact;;1990-01-01;England;;;100\n" +            // exact twin: not for this tool
    "Peter;Zzexact;;1990-01-01;England;;;100\n" +
    "Robert;Farapart;;1970-01-01;England;;;100\n" +          // same name but 20 years apart: not a duplicate
    "Bob;Farapart;;1990-01-01;England;;;100\n" +
    "Marta;Qwerty;;1992-02-02;England;;;100\n" +             // a letter off
    "Marta;Qwertz;;1992-02-03;England;;;100\n");
  const r = await importFile(d, "players", f, { allowCreate: true, matchByName: false, deriveFromValue: false }, true);
  assert.ok(r.applied, r.errors.join("\n"));
  const before = fs.readFileSync(path.join(d, "staff.dat"));
  const res = await findSimilarPeople(d, "players", { yobTolerance: 1, maxDistance: 1 });
  const has = (a: string, b: string) => res.list.some(g => g.people.some(p => p.name.includes(a)) && g.people.some(p => p.name.includes(b)));
  assert.ok(has("Alexander Bobrovsky", "Alex Bobrovski"), "synonym first name + spelling variant");
  assert.ok(has("Alexander Bobrovsky", "Alexander Bobrowsky"));
  assert.ok(has("Marta Qwerty", "Marta Qwertz"), "one letter");
  assert.ok(!res.list.some(g => g.people.some(p => p.name.includes("Zzexact"))), "exact twins belong to the exact search");
  assert.ok(!has("Robert Farapart", "Bob Farapart"), "20 years apart");
  assert.ok(fs.readFileSync(path.join(d, "staff.dat")).equals(before), "the search must not write");
  const out = path.join(d, "sim.xlsx");
  const r2 = await findSimilarPeople(d, "players", { yobTolerance: 1, maxDistance: 1, outFile: out });
  assert.ok(fs.existsSync(out) && r2.groups === res.groups);
});

test("index check is clean on a healthy database and finds a broken pointer / shared record / missing preferences", () => {
  const d = tmpCopy("v2");
  const ok = checkIndexes(d);
  // the synthetic test database does not number its records the way real databases do, so that one check is left out here (real databases are covered by the audit)
  assert.deepEqual(Object.keys(ok.counts).filter(k => !k.startsWith("orphan") && !k.includes("own index")), []);
  const db = new Database(d);
  const L = db.L; let a = -1, c = -1;
  for (let s = 0; s < db.nStaff && c < 0; s++) if (db.po(s) >= 0) { if (a < 0) a = s; else c = s; }
  assert.ok(a >= 0 && c >= 0);
  const f = path.join(d, "staff.dat"), buf = fs.readFileSync(f);
  buf.writeInt32LE(buf.readInt32LE(a * L.size + L.pl_ptr), c * L.size + L.pl_ptr);      // two people, one player record
  buf.writeInt32LE(-1, a * L.size + L.pf_ptr!);                                            // no preferences
  fs.writeFileSync(f, buf);
  const bad = checkIndexes(d);
  assert.equal(bad.counts["two people share one player record"], 1);
  assert.equal(bad.counts["person without preferences"], 1);
});

test("quality report flags missing data, CA above PA, wrong contract order and repeated squad numbers, and does not write", async () => {
  const d = tmpCopy("v2"); const f = path.join(d, "q.csv");
  fs.writeFileSync(f, "first_name;second_name;dob;year_of_birth;nation1;club;club_job;ca;pa;contract_start;contract_end;squad_number\n" +
    "Qa;Fine;1990-01-01;1990;England;Alpha FC;11;100;120;2001-07-01;2004-06-30;31\n" +
    "Qb;Twin;1991-01-01;1991;England;Alpha FC;11;100;120;2001-07-01;2004-06-30;31\n" +
    "Qc;Backwards;1992-01-01;1992;England;Alpha FC;11;150;120;2005-07-01;2004-06-30;32\n");
  const r = await importFile(d, "players", f, { allowCreate: true, matchByName: false, deriveFromValue: false }, true);
  assert.ok(r.applied, r.errors.join("\n"));
  const before = fs.readFileSync(path.join(d, "staff.dat"));
  const q = await qualityReport(d, "players");
  const n = (k: string) => q.issues.find(i => i.key === k)?.count ?? 0;
  assert.ok(n("squad_twice") >= 2, "two players with squad number 31");
  assert.ok(n("ca_above_pa") >= 1);
  assert.ok(n("contract_order") >= 1);
  assert.ok(q.issues.find(i => i.key === "contract_order")!.examples.some(e => e.includes("Backwards")));
  assert.ok(fs.readFileSync(path.join(d, "staff.dat")).equals(before));
  const out = path.join(d, "q.xlsx"); const q2 = await qualityReport(d, "players", out);
  assert.ok(fs.existsSync(out) && q2.flagged === q.flagged);
});

test("3.0.11: a player row with a staff job (Coach) is created with player and staff data", async () => {
  for (const v of ["v1", "v2"] as const) {
    const d = tmpCopy(v), f = path.join(d, "c.csv");
    fs.writeFileSync(f, "first_name;second_name;dob;nation1;club_job\nCoach;Player;1975-01-01;Greece;5\nPlain;Player;1990-01-01;Greece;\n");
    const r = await importFile(d, "players", f, { allowCreate: true, matchByName: false, deriveFromValue: false }, true);
    assert.ok(r.applied, r.errors.join("\n"));
    const db = new Database(d), [a, b] = r.newIds!;
    assert.equal(db.sbuf.readInt8(db.so(a) + S.S_JOB_CLUB), 5); assert.ok(db.po(a) >= 0); assert.ok(db.hasNp(a));
    assert.equal(db.sbuf.readInt8(db.so(b) + S.S_JOB_CLUB), S.JOB_PLAYER); assert.ok(db.po(b) >= 0); assert.ok(!db.hasNp(b));
    assert.deepEqual(db.problems, []);
  }
});

test("text is Windows-1252: every byte reads and writes back to itself (3.0.14)", async () => {
  const { decodeText, encodeText, canEncodeCp } = await import("../src/cm0102-core/db/text");
  for (let b = 1; b < 256; b++) {
    const s = decodeText(Buffer.from([b]), 0, 1);
    assert.equal(s.length, 1);
    assert.equal(encodeText(s, 2)[0], b, `byte ${b}`);
  }
  assert.equal(decodeText(Buffer.from([0x8a, 0x75, 0x70, 0x75, 0x74]), 0, 5), "Šuput");
  assert.equal(decodeText(Buffer.from([0x4f, 0x92, 0x42]), 0, 3), "O’B");
  assert.equal(decodeText(Buffer.from([0x50, 0x61, 0x77, 0x65, 0xb3]), 0, 5), "Pawe³");
  assert.equal(encodeText("Šuput", 6)[0], 0x8a);
  assert.equal(canEncodeCp(0x10c), false);          // Č: the game has no such letter
  assert.throws(() => encodeText("Čech", 10), /cannot display/);
  assert.equal(canEncodeCp(0x8a), false);           // the control character itself is written as Š
});

test("names saved as UTF-8 are found and repaired, also in player_setup.cfg (3.0.14)", async () => {
  const { utf8Repair, edValidate, edValidateFix } = await import("../src/cm0102-core/db/validate");
  assert.equal(utf8Repair(Buffer.from("João", "utf8"))!.toString("latin1"), "João");
  assert.equal(utf8Repair(Buffer.from("João", "latin1")), null);          // already right
  assert.equal(utf8Repair(Buffer.from("Łukasz", "utf8")), null);              // Ł does not exist in the game
  const d = tmpCopy("v2"), f = path.join(d, "first_names.dat"), b = fs.readFileSync(f);
  const name = b.subarray(0, 51).toString("latin1").split("\0")[0];
  b.fill(0, 0, 51); Buffer.from("JoÃ£o", "latin1").copy(b, 0); fs.writeFileSync(f, b);
  fs.writeFileSync(path.join(d, "player_setup.cfg"), '"LOAN" "JoÃ£o" "" "X" "" "Y" 01 07 2001 30 06 2002\r\n', "latin1");
  assert.equal(edValidate(d).find(c => c.id === "utf8_text")!.count, 1);
  const r = edValidateFix(d, ["utf8_text"]);
  assert.equal(r.done.texts, 1); assert.equal(r.done.setupTexts, 1);
  assert.equal(fs.readFileSync(f).subarray(0, 5).toString("latin1"), "João\0".slice(0, 5));
  assert.match(fs.readFileSync(path.join(d, "player_setup.cfg"), "latin1"), /"João"/);
  void name;
});
