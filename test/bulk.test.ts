import { test } from "node:test";
import * as assert from "node:assert";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { Database } from "../src/cm0102-core/db/database";
import * as api from "../src/core/api";

const CLEAN = process.env.CM_CLEAN_DATA;
const all = (n: string) => { const d = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cmbk-" + n)), "Data"); fs.mkdirSync(d); for (const f of fs.readdirSync(CLEAN!)) if (/\.(dat|cfg)$/i.test(f)) fs.copyFileSync(path.join(CLEAN!, f), path.join(d, f)); return d; };
const FILES = ["staff.dat", "club.dat", "nat_club.dat", "nation.dat", "staff_history.dat", "euro.cfg", "player_setup.cfg", "index.dat"];
const shot = (d: string) => FILES.map(f => fs.readFileSync(path.join(d, f)));
const same = (a: Buffer[], d: string) => shot(d).forEach((b, i) => assert.ok(b.equals(a[i]), FILES[i] + " is as it was"));
const sum = (d: string) => api.edValidate(d).map(c => c.id + ":" + c.count).join();

test("lists: search, filter, jump, pickers, leagues", { skip: !CLEAN }, () => {
  const d = CLEAN!, all = api.staffPage(d, { kind: "players" }, 0, 5); assert.ok(all.total > 100000 && all.rows.length === 5);
  const old = api.edList(d, "players", "", { club: "Arsenal", minAge: 20, maxAge: 25 }), f = { kind: "players" as const, club: "Arsenal", minAge: "20", maxAge: "25" };
  assert.deepStrictEqual(api.staffIds(d, f).sort((a, b) => a - b), old.rows.map(r => r.staff_id).sort((a, b) => a - b));
  assert.strictEqual(api.staffPage(d, { kind: "players", nation: "Greece", position: "gk", division: "Greek National A Division" }, 0, 5).total > 5, true);
  const j = api.staffPage(d, { kind: "players", nation: "Greece" }, 0, 20, "name", false, "nik"); assert.ok(j.index > 0 && j.rows.some(r => /^Nik/i.test(r.name)));
  const id = j.rows[5].id, k = api.staffPage(d, { kind: "players" }, 0, 20, "name", false, id); assert.ok(k.rows.some(r => r.id === id));
  assert.strictEqual(api.staffPage(d, { kind: "players", minPa: "-2", maxPa: "-1" }, 0, 3).rows.every(r => r.pa === -1 || r.pa === -2), true);
  assert.throws(() => api.staffPage(d, { kind: "players", nation: "Nowhere" }, 0, 5), /not in the database/);
  const p = api.pickList(d, "person", "henry"); assert.ok(/ \(id \d+\)$/.test(p.rows[0].value) && p.rows[0].info);
  assert.strictEqual(api.pickList(d, "club", "arsenal").rows[0].value, "Arsenal"); for (const x of ["nation", "comp", "stadium", "city", "natteam", "continent", "staffperson"] as const) assert.ok(api.pickList(d, x, "a").rows.length, x);
  // scrolling: the pages of a list put together are the whole list, each entry once
  for (const [kind, text] of [["nation", ""], ["club", ""], ["person", "son"]] as const) {
    const all = api.pickList(d, kind, text, 1e9), got: string[] = []; assert.strictEqual(all.rows.length, all.total);
    for (let o = 0; o < all.total; o += 200) got.push(...api.pickList(d, kind, text, 200, o).rows.map(r => r.value)); assert.deepStrictEqual(got, all.rows.map(r => r.value)); assert.strictEqual(new Set(all.rows.map(r => r.id)).size, all.total);
  }
  const t = api.leagueTable(d), e = t.find(x => x.name === "English Premier Division")!; assert.strictEqual(e.clubs, 20); assert.strictEqual(e.need, 20); assert.strictEqual(e.empty, 0);
  assert.ok(api.listClubs(d, { division: "English Premier Division" }).length === 20); assert.ok(api.clubPeople(d, new Database(d).clubNames.indexOf("Arsenal")).length > 20);
});

test("delete and change many people, paste attributes, undo and redo", { skip: !CLEAN }, async () => {
  const d = all("a"), s0 = shot(d), v0 = sum(d), db = new Database(d), n0 = db.nStaff;
  const ids = api.staffIds(d, { kind: "players", club: "Arsenal" });
  // someone who stays and likes (or dislikes) a person behind the deleted ones keeps the same person
  const likes = () => { const c = new Database(d), out: string[] = []; for (let s = 0; s < c.nStaff; s += 1) { const o = c.prefsOff(s); if (o < 0) continue; for (let k = 0; k < 6; k++) { const v = c.sbuf.readInt32LE(o + 24 + 4 * k); if (v >= 0) out.push(c.fullName(s) + ">" + c.fullName(v)); } } return out; };
  const l0 = likes(), gone = new Set(ids.map(i => db.fullName(i)));
  const r = await api.logged(d, "bulkDelete", ids.length + " people", [d, ids], () => api.bulkDelete(d, ids));
  assert.strictEqual(r.removed, ids.length); const a = new Database(d); assert.strictEqual(a.nStaff, n0 - ids.length); assert.deepStrictEqual(a.problems, []);
  assert.deepStrictEqual(new Set(likes()), new Set(l0.filter(x => !x.split(">").some(y => gone.has(y))).concat(likes().filter(x => x.split(">").some(y => gone.has(y))))));
  assert.ok(likes().length > l0.length * 0.98);
  const s1 = shot(d); assert.match(api.undoState(d).undo, /Delete People/);
  const pl = api.staffIds(d, { kind: "players", club: "Leeds United" });
  const c = await api.logged(d, "bulkChange", "Leeds", [], () => api.bulkChange(d, "players", pl, [{ field: "ca", mode: "add", value: "5" }, { field: "age", mode: "sub", value: "1" }, { field: "wage", mode: "pct", value: "10" }]));
  assert.ok(c.ok, c.errors.join()); assert.ok(c.changed > 20);
  const x = new Database(d), g = api.edGet(d, pl[0]).player!, w = (() => { const t = path.join(d, "cm0102db_backup", path.basename(c.backups[0]), "staff.dat"); return fs.readFileSync(t); })(); void w; assert.deepStrictEqual(x.problems, []); assert.ok(Number(g.ca) <= Number(g.pa) || Number(g.pa) < 0);
  const q = await api.logged(d, "copyAttributes", "", [], () => api.copyAttributes(d, "players", pl[0], [pl[1], pl[2]], ["attributes", "positions"])); assert.ok(q.ok, q.errors.join());
  assert.strictEqual(api.edGet(d, pl[1]).player!.passing, api.edGet(d, pl[0]).player!.passing);
  const s3 = shot(d);
  api.undo(d); api.undo(d); same(s1, d); api.undo(d); same(s0, d); assert.strictEqual(api.undoState(d).undo, ""); assert.strictEqual(sum(d), v0);
  api.redo(d); same(s1, d); api.redo(d); api.redo(d); same(s3, d); assert.strictEqual(api.undoState(d).redo, "");
  const first = api.backupList(d).list.slice(-1)[0].name; api.restoreTo(d, first); same(s0, d); api.undo(d); same(s3, d);
  // an interrupted write
  fs.writeFileSync(path.join(d, "cm0102db_writing.json"), JSON.stringify({ backup: api.backupList(d).list[0].name, started: "", files: [] })); assert.ok(api.undoState(d).interrupted); assert.throws(() => api.undo(d), /interrupted/);
  api.restoreInterrupted(d); assert.strictEqual(api.undoState(d).interrupted, null);
  assert.ok(api.deleteOldBackups(d, 2).kept === 2);
});

test("undo of a rename brings euro.cfg and the list of names back", { skip: !CLEAN }, async () => {
  const d = all("b"), s0 = shot(d), fin = new Database(d).nationId.get("finland")!;
  await api.logged(d, "renameKey", "Finland to Testland", [], () => api.renameKey(d, { kind: "nation", id: fin, from: "Finland", to: "Testland" }));
  assert.strictEqual(api.namesStatus(d).renames.length, 1); const s1 = shot(d);
  api.undo(d); same(s0, d); assert.strictEqual(api.namesStatus(d).renames.length, 0); assert.strictEqual(api.namesStatus(d).pending, false);
  api.redo(d); same(s1, d); assert.strictEqual(api.namesStatus(d).renames.length, 1);
});

test("fill a division of a new database, templates, export", { skip: !CLEAN }, async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cmbk-c")), d = path.join(root, "New"); api.newDatabase(CLEAN!, d);
  assert.strictEqual(api.setupLines(d).lines.length, 0);
  const base = new Map(api.edValidate(d).map(c => [c.id, c.count] as [string, number]));
  const r = api.fillClubs(d, { division: "Greek National A Division", players: 24, manager: true, assistant: true, coaches: 3, physios: 1, scouts: 2 });
  assert.ok(r.clubs >= 14); assert.strictEqual(r.players, r.clubs * 24); assert.strictEqual(r.staff, r.clubs * 8);
  const db = new Database(d); assert.deepStrictEqual(db.problems, []); const nm = new Set<string>(); for (let s = 1; s < db.nStaff; s++) nm.add(db.fullName(s)); assert.ok(nm.size > (db.nStaff - 1) * 0.97, "hardly any name comes twice");
  assert.strictEqual(api.fillClubs(d, { division: "Greek National A Division", players: 24, manager: true, assistant: true, coaches: 3, physios: 1, scouts: 2 }).added, 0);
  for (const c of api.edValidate(d)) if (c.level === "stop") assert.ok(c.count <= (base.get(c.id) ?? 0), c.id);
  assert.throws(() => api.generatePlayers(d, { club: "Panathinaikos", count: NaN as any }), /whole number/); assert.throws(() => api.generatePlayers(d, { club: "Panathinaikos", count: 5, minCa: 90, maxCa: 50 }), /above/);
  for (const k of ["clubs", "nations", "players", "nonplayers"] as const) { const t = await api.importTemplate(d, k, path.join(root, k + ".xlsx")); assert.ok(fs.statSync(t.file).size > 1000); }
  const f = path.join(root, "c.csv"); fs.writeFileSync(f, "Name;Short Name;Nation;Division;Reputation;Cash\nAlpha;;Greece;Greek National A Division;10;1000\nBeta;;Nowhere;;;\n;;Greece;;;\n");
  await assert.rejects(() => api.importNewClubs(d, f), (e: any) => /row 3: nation "Nowhere"/.test(e.message) && /row 4/.test(e.message));
  fs.writeFileSync(f, "Name;Nation;Division;Reputation\nAlpha;Greece;Greek National A Division;10\n"); const cl = await api.importNewClubs(d, f); assert.strictEqual(api.edClubGet(d, cl.ids[0]).row.reputation, 10);
  const n = path.join(root, "n.csv"); fs.writeFileSync(n, "Name;Three Letter Name;Continent\nTestland;TST;Europe\n"); await api.importNewNations(d, n); assert.strictEqual(api.edNationGet(d, new Database(d).nationId.get("testland")!).continent, "Europe");
  const ids = api.staffIds(d, { kind: "players", club: "Panathinaikos" }), out = path.join(root, "p.xlsx"); assert.strictEqual((await api.exportList(d, "players", ids, out)).rows, 24);
  const im = await api.importPeople(d, "players", out, "update", false); assert.ok(im.ok, im.errors?.join()); assert.strictEqual(im.rowsToChange, 0);
});
