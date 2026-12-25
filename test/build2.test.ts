import { test } from "node:test";
import * as assert from "node:assert";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { Database } from "../src/cm0102-core/db/database";
import { renameKey, makeExe, exeSettings, edContList, edContGet, edNameList, edNameGet, edNameSave, edNameAdd, cfgRead, cfgWrite } from "../src/core/build2";
import { useNames, namesStatus, setExePatch } from "../src/core/names";
import { edValidate } from "../src/cm0102-core/db/validate";
import { edCompGet } from "../src/cm0102-core/db/world";
import { gameExesNear, exeKeyNames } from "../src/cm0102-core/db/gameexe";
import { KEY_SITES } from "../src/cm0102-core/db/keysites";
import { KEY_SLOTS } from "../src/cm0102-core/db/gamekeys";
import { edCompList } from "../src/cm0102-core/db/world";
import { edAwardList, edColours } from "../src/cm0102-core/db/extras";

const CLEAN = process.env.CM_CLEAN_DATA, EXE = process.env.CM_ORIGINAL_EXE;
function game(): { dir: string; root: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cmb2-")), dir = path.join(root, "Data"); fs.mkdirSync(dir);
  for (const f of fs.readdirSync(CLEAN!)) if (fs.statSync(path.join(CLEAN!, f)).isFile()) fs.copyFileSync(path.join(CLEAN!, f), path.join(dir, f));
  fs.copyFileSync(EXE!, path.join(root, "cm0102.exe")); return { dir, root };
}
const namesOf = (file: string) => { const e = gameExesNear(path.dirname(file)).find(x => x.file === file)!; return exeKeyNames(e, KEY_SLOTS as [string, string[]][], KEY_SITES)!; };
const slotIdx = (kind: string, name: string) => (KEY_SLOTS as [string, string[]][]).findIndex(([k, n]) => k === kind && n.some(x => x.toLowerCase() === name.toLowerCase()));

test("renames are collected and one exe is made at the end", { skip: !CLEAN || !EXE }, () => {
  const { dir, root } = game(), exe = path.join(root, "My Game.exe"), stops = () => edValidate(dir).filter(c => c.level === "stop" && c.count > 0).map(c => c.id + ":" + c.count).join();
  const clean = stops(), db = new Database(dir), fin = db.nationId.get("finland")!, club = db.clubNames.indexOf("Arsenal");
  assert.strictEqual(namesStatus(dir).pending, false);
  const r1 = renameKey(dir, { kind: "nation", id: fin, from: "Finland", to: "Testland" });
  assert.ok(r1.pending); assert.ok(!fs.existsSync(exe));
  renameKey(dir, { kind: "club", id: club, from: "Arsenal", to: "Gunners FC" });
  const pl = edCompList(dir, "club", "").find(c => c.name === "English Premier Division")!, need = edCompGet(dir, "club", pl.comp_id).need;
  renameKey(dir, { kind: "comp", compKind: "club", id: pl.comp_id, from: pl.name, to: "Renamed League" });
  useNames(dir); assert.strictEqual(edCompGet(dir, "club", pl.comp_id).need, need); assert.ok(need > 0);
  const aw = edAwardList(dir).find(a => slotIdx("award", a.name) >= 0)!; renameKey(dir, { kind: "award", id: aw.award_id, from: aw.name, to: "Renamed Award" });
  const col = edColours(dir).find(c => slotIdx("colour", c.name) >= 0)!; renameKey(dir, { kind: "colour", id: col.colour_id, from: col.name, to: "Renamed Colour" });
  const ct = edContList(dir)[1]; renameKey(dir, { kind: "continent", id: ct.cont_id, from: ct.name, to: "Renamed Continent" });
  assert.strictEqual(stops(), clean, "the checks know the records by their original names");
  assert.throws(() => makeExe(dir), /name/); assert.throws(() => makeExe(dir, "cm0102.exe"), /another name/);
  const m = makeExe(dir, "My Game"); assert.strictEqual(m.file, exe); assert.strictEqual(namesStatus(dir).pending, false);
  const n = namesOf(exe);
  for (const [k, a, b] of [["nation", "Finland", "testland"], ["club", "Arsenal", "gunners fc"], ["comp", pl.name, "renamed league"], ["award", aw.name, "renamed award"], ["colour", col.name, "renamed colour"], ["continent", ct.name, "renamed continent"]]) assert.deepStrictEqual(n[slotIdx(k, a)], [b]);
  assert.strictEqual(stops(), clean);
  const d2 = new Database(dir); assert.deepStrictEqual(d2.problems, []); assert.strictEqual(d2.nations[fin], "Testland"); assert.strictEqual(d2.clubNames[club], "Gunners FC");
  assert.ok(/^\*Testland\r?$/m.test(cfgRead(dir, "euro.cfg")) && !/^\*Finland\r?$/m.test(cfgRead(dir, "euro.cfg")));
  assert.ok(!/"Arsenal"/.test(cfgRead(dir, "player_setup.cfg")));
  // back to the first name: the exe is out of date until it is made again
  renameKey(dir, { kind: "nation", id: fin, from: "Testland", to: "Otherland" }); renameKey(dir, { kind: "nation", id: fin, from: "Otherland", to: "Finland" });
  assert.strictEqual(namesStatus(dir).renames.filter(x => x.kind === "nation").length, 0); assert.ok(namesStatus(dir).pending);
  makeExe(dir); assert.deepStrictEqual(namesOf(exe)[slotIdx("nation", "Finland")], ["finland"]);
  // a name that holds another nation's name would hang the game at euro.cfg: refused, nothing is left behind
  const before = JSON.stringify(namesStatus(dir).renames);
  assert.throws(() => renameKey(dir, { kind: "nation", id: 0, from: "Scotland", to: "North England" }), /euro\.cfg/);
  assert.strictEqual(JSON.stringify(namesStatus(dir).renames), before);
  // other changes of the exe (swaps): checked against the original bytes
  const b = fs.readFileSync(EXE!), at = 0x1000, old = b.subarray(at, at + 2).toString("hex");
  setExePatch(dir, "t", { id: "t", note: "test", bytes: [{ at, old, new: "9090" }] }); assert.ok(namesStatus(dir).pending); makeExe(dir); assert.strictEqual(fs.readFileSync(exe).subarray(at, at + 2).toString("hex"), "9090"); assert.ok(!namesStatus(dir).pending);
  setExePatch(dir, "t", { id: "t", note: "test", bytes: [{ at, old: "0102030405", new: "9090909090" }] }); assert.throws(() => makeExe(dir), /expected bytes/); assert.strictEqual(fs.readFileSync(exe).subarray(at, at + 2).toString("hex"), "9090");
});

test("continents, names, cfg, type-ahead", { skip: !CLEAN }, () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "cmb2-")); for (const f of fs.readdirSync(CLEAN!)) if (fs.statSync(path.join(CLEAN!, f)).isFile()) fs.copyFileSync(path.join(CLEAN!, f), path.join(d, f));
  const cl = edContList(d); assert.strictEqual(cl.length, 6); assert.strictEqual(cl[0].name, "Africa");
  assert.strictEqual(edContGet(d, 0).code, "AFR"); assert.strictEqual(edContGet(d, 0).nationality, "African"); assert.strictEqual(edContGet(d, 0).federation, "Confederation of African Football"); assert.strictEqual(edContGet(d, 0).federation_code, "CAF");
  const nl = edNameList(d, "first", "", 0, 5); assert.ok(nl.total > 1000 && nl.rows.length === 5);
  const g = edNameGet(d, "first", nl.rows[2].id); assert.strictEqual(g.text, nl.rows[2].name);
  const s = edNameSave(d, "first", nl.rows[2].id, { text: "Zzzname", weight: "7" }); assert.ok(s.ok);
  assert.strictEqual(edNameGet(d, "first", nl.rows[2].id).text, "Zzzname"); assert.strictEqual(edNameGet(d, "first", nl.rows[2].id).weight, 7);
  const a = edNameAdd(d, "common", "Qwertyx", "Finland", 3); assert.strictEqual(edNameGet(d, "common", a.id).nation, ""); assert.strictEqual(a.notes.length, 1);   // Finland has its names elsewhere: the row gets no nation
  assert.deepStrictEqual(new Database(d).problems, []);
  const t = cfgRead(d, "euro.cfg"); assert.ok(cfgWrite(d, "euro.cfg", t).ok);
  assert.ok(!cfgWrite(d, "euro.cfg", t + "\n*Nowhere\nSome Club\n").ok);
  assert.ok(cfgWrite(d, "weather.cfg", cfgRead(d, "weather.cfg")).ok);
});

import { addStadium, addCity, addCompetition, edClubStadium } from "../src/core/build3";
import { edStadiumLookups } from "../src/cm0102-core/db/extras";
test("new stadium, city and competition", { skip: !CLEAN }, () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "cmb3-")); for (const f of fs.readdirSync(CLEAN!)) if (fs.statSync(path.join(CLEAN!, f)).isFile()) fs.copyFileSync(path.join(CLEAN!, f), path.join(d, f));
  const before = new Database(d), n0 = before.nations.length;
  const c = addCity(d, { name: "Testville", nation: "Finland", latitude: "60.1", longitude: "24.9", attraction: "12", weather: "-2" });
  const lk = edStadiumLookups(d); assert.ok(lk.cities[c.id].startsWith("Testville, Finland"));
  const s = addStadium(d, { name: "Test Arena", city: lk.cities[c.id], capacity: "20000", seating: "15000" });
  assert.ok(edStadiumLookups(d).stadiums[s.id].startsWith("Test Arena"));
  assert.throws(() => addStadium(d, { name: "X", city: "Nowhere" }), /pick the city/);
  const club = before.clubNames.indexOf("Arsenal");
  const nccB = edCompList(d, "nation", "").length, ccB = edCompList(d, "club", "").length;
  const r = addCompetition(d, { name: "Test Cup", short: "Test Cup", three: "TCP", nation: "Finland" });
  const a = new Database(d); assert.deepStrictEqual(a.problems, []);
  assert.strictEqual(a.comps[r.id], "Test Cup"); assert.strictEqual(edCompList(d, "club", "").length, ccB + 1); assert.strictEqual(edCompList(d, "nation", "").length, nccB);
  assert.strictEqual(a.nations.length, n0);
  // national teams' division ids moved with the nation competitions
  const hb = fs.readFileSync(path.join(CLEAN!, "nation_comp_history.dat")), ha = fs.readFileSync(path.join(d, "nation_comp_history.dat")); let moved = 0;
  for (let i = 0; i + 26 <= hb.length; i += 26) { const x = hb.readInt32LE(i + 4), y = ha.readInt32LE(i + 4); if (x >= ccB && x < ccB + nccB) { assert.strictEqual(y, x + 1); moved++; } }
  assert.ok(moved > 0);
  const ncf = fs.readFileSync(path.join(d, "nation_comp.dat")); assert.strictEqual(ncf.readInt32LE(0), ccB + 1);
  assert.throws(() => addCompetition(d, { name: "Test Cup" }), /exists already/);
  assert.strictEqual(edClubStadium(d, club).id >= -1, true);
});

import { createBlank } from "../src/core/api";
test("new database from a database with wrong nation counters", { skip: !CLEAN }, () => {
  const src = fs.mkdtempSync(path.join(os.tmpdir(), "cmb4-")); for (const f of fs.readdirSync(CLEAN!)) if (fs.statSync(path.join(CLEAN!, f)).isFile()) fs.copyFileSync(path.join(CLEAN!, f), path.join(src, f));
  const nb = fs.readFileSync(path.join(src, "nation.dat")); nb.writeInt16LE(nb.readInt16LE(5 * 290 + 134) + 3, 5 * 290 + 134); fs.writeFileSync(path.join(src, "nation.dat"), nb);
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cmb4o-")), "new");
  const r = createBlank(src, out, { eraseStaff: true, eraseHistory: true } as any);
  assert.ok(r.summary.some((x: string) => /recomputed the counters of 1 nations/.test(x)));
  assert.deepStrictEqual(new Database(out).derivedProblems(), { rosters: 0, names: 0, nations: 0 });
});

import { saveDatabaseAs, edPrefsGet } from "../src/core/build3";
test("save database as, preferences", { skip: !CLEAN }, () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cmb5-")), d = path.join(root, "Data"); fs.mkdirSync(d);
  for (const f of fs.readdirSync(CLEAN!)) if (fs.statSync(path.join(CLEAN!, f)).isFile()) fs.copyFileSync(path.join(CLEAN!, f), path.join(d, f));
  const out = path.join(root, "copy", "Data"); const r = saveDatabaseAs(d, out);
  assert.ok(r.files > 20); assert.deepStrictEqual(new Database(out).problems, []);
  assert.throws(() => saveDatabaseAs(d, out), /not empty/);
  assert.strictEqual(typeof edPrefsGet(d, 5).has, "boolean");
});
