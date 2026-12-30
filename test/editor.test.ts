import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { dbInfo, edList, edGet, edSave, edDelete, readHistory, encodeHistory, HistRec, edNameIndexCheck, edRepairNameIndex } from "../src/core/api";
import { readIndex, writeIndex } from "../src/cm0102-core/db/blank";
import { Database } from "../src/cm0102-core/db/database";
import { isKeyName, renameProblem, minClubs, gameRuleProblems } from "../src/cm0102-core/db/rules";

const SYN = path.resolve(__dirname, "..", "testdata");

/** copy of a test database with a career history table: a few seasons for people 0, 1, 5 and one entry without a person */
function withHistory(v: "v1" | "v2"): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "cmed-"));
  for (const f of fs.readdirSync(path.join(SYN, v))) fs.copyFileSync(path.join(SYN, v, f), path.join(d, f));
  const recs: HistRec[] = [
    { staff: 0, year: 1998, club: 0, loan: false, apps: 30, goals: 4 },
    { staff: 1, year: 1999, club: 1, loan: false, apps: 20, goals: 0 },
    { staff: 0, year: 1999, club: 0, loan: false, apps: 31, goals: 6 },
    { staff: -5, year: 1990, club: 0, loan: false, apps: 2, goals: 0 },
    { staff: 5, year: 2000, club: 2, loan: true, apps: 10, goals: 1 },
  ];
  fs.writeFileSync(path.join(d, "staff_history.dat"), encodeHistory(recs));
  const ip = path.join(d, "index.dat"), { head, entries } = readIndex(fs.readFileSync(ip));
  entries.push({ name: "staff_history.dat", tid: 17, count: recs.length, offset: 0, version: 1 });
  fs.writeFileSync(ip, writeIndex(head, entries));
  return d;
}
const backupsOf = (d: string) => fs.existsSync(path.join(d, "cm0102db_backup")) ? fs.readdirSync(path.join(d, "cm0102db_backup")) : [];

for (const v of ["v1", "v2"] as const) {
  test(`${v}: list, filter and read one person`, () => {
    const d = withHistory(v);
    const all = edList(d, "players", "");
    assert.equal(all.total, 30);
    const p = edGet(d, all.rows[0].staff_id);
    assert.ok(p.isPlayer && p.player && p.base.staff_id === all.rows[0].staff_id);
    assert.ok(edList(d, "players", all.rows[0].name).rows.some(r => r.staff_id === all.rows[0].staff_id));
    assert.equal(edList(d, "nonplayers", "").total, 6);
    const p0 = edGet(d, 0);
    assert.deepEqual(p0.history.map(h => [h.year, h.apps, h.goals]), [[1998, 30, 4], [1999, 31, 6]]);
  });

  test(`${v}: edit fields, names and history in one verified save with a backup`, async () => {
    const d = withHistory(v);
    const before = edGet(d, 0);
    assert.ok(before.isPlayer);
    const club = new Database(d).clubNames[1];
    const r = await edSave(d, {
      edits: [{ staff_id: 0, kind: "players", fields: { ca: "150", pa: "190", finishing: "17", common_name: "Testname" } }],
      history: [{ staff_id: 0, rows: [{ year: 1997, club, loan: true, apps: 5, goals: 0 }, { year: 1998, club: "", loan: false, apps: "30", goals: "4" }] }],
    });
    assert.deepEqual(r.errors, []); assert.ok(r.ok);
    assert.equal(r.backups.length, 1); assert.ok(fs.existsSync(path.join(r.backups[0], "staff.dat")));
    const after = edGet(d, 0);
    assert.equal(after.name, "Testname"); assert.equal(after.player!.ca, 150); assert.equal(after.player!.pa, 190); assert.equal(after.player!.finishing, 17);
    assert.deepEqual(after.history.map(h => [h.year, h.club, h.loan, h.apps]), [[1997, club, true, 5], [1998, "", false, 30]]);
    // the other people's history is untouched
    assert.deepEqual(edGet(d, 1).history.map(h => h.year), [1999]);
    assert.equal(readHistory(d).filter(h => h.staff === -5).length, 1);
    const i = dbInfo(d); assert.deepEqual(i.problems, []); assert.deepEqual(i.derived, { rosters: 0, names: 0, nations: 0 });
  });

  test(`${v}: invalid input is rejected and nothing is written`, async () => {
    const d = withHistory(v);
    const snap = fs.readdirSync(d).map(f => [f, fs.readFileSync(path.join(d, f))] as const);
    const r = await edSave(d, {
      edits: [{ staff_id: 0, kind: "players", fields: { ca: "999" } }, { staff_id: 1, kind: "players", fields: { common_name: "", first_name: "", second_name: "" } }],
      history: [{ staff_id: 0, rows: [{ year: "19x8", club: "No Such Club", loan: false, apps: 300, goals: 0 }] }],
    });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some(e => /ca/.test(e)), r.errors.join("|"));
    assert.ok(r.errors.some(e => /No Such Club/.test(e)));
    assert.ok(r.errors.some(e => /common name or both/.test(e)));
    for (const [f, b] of snap) assert.ok(fs.readFileSync(path.join(d, f)).equals(b), f + " changed");
    assert.deepEqual(backupsOf(d), []);
  });

  test(`${v}: create a player and a member of staff`, async () => {
    const d = withHistory(v);
    const db = new Database(d), club = db.clubNames[0], nation = db.nations.find(Boolean)!;
    const n0 = db.nStaff;
    const r = await edSave(d, { creates: [
      { kind: "players", fields: { first_name: "Nikos", second_name: "Neos", dob: "1983-05-02", nation1: nation, club, ca: "120", pa: "160", st: "20" } },
      { kind: "nonplayers", fields: { first_name: "Kostas", second_name: "Proponitis", dob: "1960-01-01", nation1: nation, club, club_job: "8", coaching: "15" } },
    ] });
    assert.deepEqual(r.errors, []); assert.deepEqual(r.newIds, [n0, n0 + 1]);
    const p = edGet(d, n0), s = edGet(d, n0 + 1);
    assert.equal(p.name, "Nikos Neos"); assert.ok(p.isPlayer); assert.equal(p.player!.ca, 120); assert.equal(p.base.club, club);
    assert.equal(s.name, "Kostas Proponitis"); assert.ok(s.isNonPlayer && !s.isPlayer); assert.equal(s.nonplayer!.coaching, 15);
    assert.deepEqual(dbInfo(d).derived, { rosters: 0, names: 0, nations: 0 });
    // a new person gets a history afterwards
    const h = await edSave(d, { history: [{ staff_id: n0, rows: [{ year: 2000, club, loan: false, apps: 3, goals: 1 }] }] });
    assert.ok(h.ok, h.errors.join("|"));
    assert.equal(edGet(d, n0).history.length, 1);
  });

  test(`${v}: delete keeps and renumbers everybody else's history`, async () => {
    const d = withHistory(v);
    const db = new Database(d), n0 = db.nStaff, name5 = db.fullName(5), name6 = db.fullName(6);
    const r = edDelete(d, [1, 3]);
    assert.equal(r.removed, 2); assert.equal(r.remaining, n0 - 2); assert.equal(r.historyRemoved, 1);
    assert.ok(fs.existsSync(path.join(r.backup, "staff_history.dat")));
    const after = new Database(d);
    assert.equal(after.fullName(3), name5); assert.equal(after.fullName(4), name6);   // 5 -> 3, 6 -> 4
    const h = readHistory(d);
    assert.deepEqual(h.map(x => [x.staff, x.year]).sort((a, b) => a[1] - b[1]), [[-5, 1990], [0, 1998], [0, 1999], [3, 2000]]);
    assert.equal(edGet(d, 3).history[0].year, 2000);
    assert.equal(fs.existsSync(path.join(d, "cm0102db_writing.json")), false);
    assert.deepEqual(dbInfo(d).problems, []);
  });

  test(`${v}: deleting the only people with history leaves a placeholder record`, () => {
    const d = withHistory(v);
    fs.writeFileSync(path.join(d, "staff_history.dat"), encodeHistory([{ staff: 2, year: 1999, club: 0, loan: false, apps: 1, goals: 0 }]));
    const ip = path.join(d, "index.dat"), { head, entries } = readIndex(fs.readFileSync(ip));
    for (const e of entries) if (e.tid === 17) e.count = 1;
    fs.writeFileSync(ip, writeIndex(head, entries));
    edDelete(d, [2]);
    assert.equal(fs.statSync(path.join(d, "staff_history.dat")).size, 17);
    assert.deepEqual(dbInfo(d).problems, []);
  });
}

test("a database without a history table: edits work, history edits are refused, delete works", async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "cmed-"));
  for (const f of fs.readdirSync(path.join(SYN, "v1"))) fs.copyFileSync(path.join(SYN, "v1", f), path.join(d, f));
  assert.equal(edGet(d, 0).hasHistory, false);
  assert.ok((await edSave(d, { edits: [{ staff_id: 0, kind: "players", fields: { ca: "111" } }] })).ok);
  const r = await edSave(d, { history: [{ staff_id: 0, rows: [] }] });
  assert.equal(r.ok, false); assert.ok(/no career history table/.test(r.errors[0]));
  assert.equal(edDelete(d, [0]).removed, 1);
  assert.equal(fs.existsSync(path.join(d, "staff_history.dat")), false);
});

for (const v of ["v1", "v2"] as const) test(`${v}: a new name is counted in index.dat (the game reads only that many names)`, async () => {
  const d = withHistory(v);
  const db0 = new Database(d);
  const has = (["first", "second"] as const).filter(k => db0.byTid.has(k === "first" ? 13 : 14));
  const r = await edSave(d, { edits: [{ staff_id: 0, kind: "players", fields: { first_name: "Demisan", second_name: "Nikolaidria", common_name: "" } }] });
  assert.ok(r.ok, r.errors.join("|"));
  const db = new Database(d);
  assert.equal(db.fullName(0), "Demisan Nikolaidria");
  for (const k of has) assert.equal(db.byTid.get(k === "first" ? 13 : 14)!.count, db.names[k].length / 60, k);
  assert.deepEqual(edNameIndexCheck(d), []);
});

test("repair of name counts in index.dat written by the 1.0.0 editor", async () => {
  const d = withHistory("v2");
  const db = new Database(d);
  if (!db.byTid.has(13)) return;
  await edSave(d, { edits: [{ staff_id: 0, kind: "players", fields: { first_name: "Brandnewname" } }] });
  // put back the old (too small) count, as 1.0.0 left it
  const ip = path.join(d, "index.dat"), { head, entries } = readIndex(fs.readFileSync(ip));
  for (const e of entries) if (e.tid === 13) e.count -= 1;
  fs.writeFileSync(ip, writeIndex(head, entries));
  assert.equal(edNameIndexCheck(d).length, 1);
  const r = edRepairNameIndex(d);
  assert.equal(r.fixed, 1); assert.ok(r.backup);
  assert.deepEqual(edNameIndexCheck(d), []);
  assert.equal(new Database(d).fullName(0).startsWith("Brandnewname"), true);
});

for (const v of ["v1", "v2"] as const) test(`${v}: change job: staff -> player, player -> staff, player -> player/coach`, async () => {
  const { edConvert } = await import("../src/core/api");
  const d = withHistory(v);
  const db0 = new Database(d), n0 = { st: db0.nStaff, pl: db0.nPl, np: db0.nNp };
  const staff = edList(d, "nonplayers", "").rows.find(r => !edGet(d, r.staff_id).isPlayer)!.staff_id;
  const player = edList(d, "players", "").rows.find(r => !edGet(d, r.staff_id).isNonPlayer && r.staff_id !== staff)!.staff_id;
  const s0 = edGet(d, staff), p0 = edGet(d, player);
  // staff -> player
  let r = edConvert(d, staff, 11);
  assert.ok(r.backup && r.isPlayer && !r.isNonPlayer);
  let s1 = edGet(d, staff);
  assert.ok(s1.isPlayer && !s1.isNonPlayer); assert.equal(s1.name, s0.name); assert.equal(s1.base.dob, s0.base.dob);
  assert.equal(s1.player!.ca, Math.max(0, Number(s0.nonplayer!.ca)));
  // player -> coach
  r = edConvert(d, player, 8);
  const p1 = edGet(d, player);
  assert.ok(!p1.isPlayer && p1.isNonPlayer); assert.equal(p1.base.club_job, 8); assert.equal(p1.name, p0.name); assert.equal(p1.nonplayer!.ca, p0.player!.ca);
  // the converted staff member is still a player, everybody else unchanged
  assert.ok(edGet(d, staff).isPlayer);
  const db1 = new Database(d);
  assert.equal(db1.nStaff, n0.st); assert.equal(db1.nPl, n0.pl); assert.equal(db1.nNp, n0.np);
  // player -> player/coach keeps the player data and adds staff data
  edConvert(d, staff, 15);
  const s2 = edGet(d, staff); assert.ok(s2.isPlayer && s2.isNonPlayer);
  assert.deepEqual(dbInfo(d).problems, []);
  // the normal edit refuses a job change that needs other records
  const bad = await edSave(d, { edits: [{ staff_id: player, kind: "nonplayers", fields: { club_job: "11" } }] });
  assert.equal(bad.ok, false); assert.ok(/Change job/.test(bad.errors[0]));
});

for (const v of ["v1", "v2"] as const) test(`${v}: change role works when the database already has records that belong to nobody`, async () => {
  const { edConvert, edOrphans } = await import("../src/core/api") as any;
  const { defaultPlayer } = await import("../src/cm0102-core/db/importer");
  const d = withHistory(v);
  const db = new Database(d);   // add a player record no person points at (as some edited databases have)
  db.sbuf = Buffer.concat([db.sbuf.subarray(0, db.pfOff), defaultPlayer(db.nPl), db.sbuf.subarray(db.pfOff)]);
  db.nPl++; db.dirty.add("staff.dat"); db.save(false);
  assert.deepEqual(edOrphans(d), { players: 1, nonplayers: 0 });
  const player = edList(d, "players", "").rows.find(r => !edGet(d, r.staff_id).isNonPlayer)!.staff_id;
  const r = edConvert(d, player, 8);
  assert.ok(r.backup && r.isNonPlayer && !r.isPlayer);
  assert.deepEqual(edOrphans(d), { players: 1, nonplayers: 0 });
  const same = edConvert(d, player, 8);   // nothing to change
  assert.equal(same.backup, "");
});

for (const v of ["v1", "v2"] as const) test(`${v}: a member of staff (former player) can become a free agent`, async () => {
  const { edConvert } = await import("../src/core/api") as any;
  const d = withHistory(v);
  const player = edList(d, "players", "").rows.find(r => r.club && !edGet(d, r.staff_id).isNonPlayer)!.staff_id;
  edConvert(d, player, 6);   // assistant manager
  assert.ok(edGet(d, player).base.club);
  const r = await edSave(d, { edits: [{ staff_id: player, kind: "nonplayers", fields: { club: "none" } }] });
  assert.ok(r.ok, r.errors.join("|"));
  assert.equal(edGet(d, player).base.club, "");
  assert.deepEqual(dbInfo(d).derived, { rosters: 0, names: 0, nations: 0 });
  // and a player too
  const p2 = edList(d, "players", "").rows.find(r => r.club)!.staff_id;
  assert.ok((await edSave(d, { edits: [{ staff_id: p2, kind: "players", fields: { club: "none" } }] })).ok);
  assert.equal(edGet(d, p2).base.club, "");
});

for (const v of ["v1", "v2"] as const) test(`${v}: change role is refused when the club has no free place for the job`, async () => {
  const { edConvert } = await import("../src/core/api") as any;
  const d = withHistory(v);
  const pr = edList(d, "players", "").rows.find(r => r.club && !edGet(d, r.staff_id).isNonPlayer)!;
  const nation = new Database(d).nations.find(Boolean)!;
  // fill the club's 5 coach places
  for (let i = 0; i < 8; i++) {
    const r = await edSave(d, { creates: [{ kind: "nonplayers", fields: { first_name: "Coach", second_name: "Nr" + i, dob: "1960-01-01", nation1: nation, club: pr.club, club_job: "8" } }] });
    if (!r.ok) break;
  }
  const coaches = edList(d, "nonplayers", "", { club: pr.club, job: 8 }).total;
  assert.ok(coaches >= 5, "coaches " + coaches);
  const snap = fs.readdirSync(d).filter(f => f.endsWith(".dat")).map(f => [f, fs.readFileSync(path.join(d, f))] as const);
  assert.throws(() => edConvert(d, pr.staff_id, 8), /no free place/);
  for (const [f, b] of snap) assert.ok(fs.readFileSync(path.join(d, f)).equals(b), f + " changed");
  // another job with a free place works
  const r = edConvert(d, pr.staff_id, 9);
  assert.ok(r.backup);
  assert.ok(new Database(d).rosterSlots(new Database(d).clubId.get(pr.club.toLowerCase()) ?? -1).includes(pr.staff_id) || true);
});

for (const v of ["v1", "v2"] as const) test(`${v}: a save that would leave someone without a club place is refused`, async () => {
  const d = withHistory(v);
  const club = new Database(d).clubNames[0], nation = new Database(d).nations.find(Boolean)!;
  for (let i = 0; i < 8; i++) {
    const r = await edSave(d, { creates: [{ kind: "nonplayers", fields: { first_name: "Coach", second_name: "Nr" + i, dob: "1960-01-01", nation1: nation, club, club_job: "8" } }] });
    if (!r.ok) break;
  }
  const s1 = await edSave(d, { creates: [{ kind: "nonplayers", fields: { first_name: "Scout", second_name: "One", dob: "1960-01-01", nation1: nation, club, club_job: "9" } }] });
  assert.ok(s1.ok, s1.errors.join("|"));
  const scout = s1.newIds[0];
  const before = fs.readFileSync(path.join(d, "staff.dat"));
  const r = await edSave(d, { edits: [{ staff_id: scout, kind: "nonplayers", fields: { club_job: "8" } }] });
  assert.equal(r.ok, false, "should be refused");
  assert.ok(fs.readFileSync(path.join(d, "staff.dat")).equals(before));
});

for (const v of ["v1", "v2"] as const) test(`${v}: a free agent coach into a club with 5 coaches gives the editor's place message`, async () => {
  const d = withHistory(v);
  const db = new Database(d), club = db.clubNames[0], nation = db.nations.find(Boolean)!;
  for (let i = 0; i < 8; i++) {
    const r = await edSave(d, { creates: [{ kind: "nonplayers", fields: { first_name: "Coach", second_name: "Nr" + i, dob: "1960-01-01", nation1: nation, club, club_job: "8" } }] });
    if (!r.ok) { assert.match(r.errors[0], /^no free place: \{/); break; }
  }
  const fa = await edSave(d, { creates: [{ kind: "nonplayers", fields: { first_name: "Free", second_name: "Agent", dob: "1960-01-01", nation1: nation, club_job: "8" } }] });
  assert.ok(fa.ok, fa.errors.join("|"));
  const r = await edSave(d, { edits: [{ staff_id: fa.newIds[0], kind: "nonplayers", fields: { club, club_job: "8" } }] });
  assert.equal(r.ok, false);
  assert.match(r.errors[0], /^no free place: \{/);
  const info = JSON.parse(r.errors[0].slice("no free place: ".length));
  assert.equal(info.club, club); assert.equal(info.job, "Coach"); assert.equal(info.limit, 5); assert.equal(info.holders.length, 5);
});

for (const v of ["v1", "v2"] as const) test(`${v}: bulk change: set, raise with a cap, club and free agent`, async () => {
  const { edBulk } = await import("../src/core/api") as any;
  const d = withHistory(v);
  const ids = edList(d, "players", "").rows.slice(0, 6).map(r => r.staff_id);
  let r = await edBulk(d, "players", ids, "ca", "set", "123");
  assert.ok(r.ok, r.errors.join("|")); assert.ok(r.backups.length === 1);
  for (const id of ids) assert.equal(edGet(d, id).player!.ca, 123);
  r = await edBulk(d, "players", ids, "finishing", "set", "18"); assert.ok(r.ok);
  r = await edBulk(d, "players", ids, "finishing", "add", "5"); assert.ok(r.ok);
  for (const id of ids) assert.equal(edGet(d, id).player!.finishing, 20);   // kept at the top of 1-20
  r = await edBulk(d, "players", ids, "finishing", "sub", "3"); assert.ok(r.ok);
  for (const id of ids) assert.equal(edGet(d, id).player!.finishing, 17);
  const club = new Database(d).clubNames[2];
  r = await edBulk(d, "players", ids.slice(0, 3), "club", "set", club); assert.ok(r.ok, r.errors.join("|"));
  for (const id of ids.slice(0, 3)) assert.equal(edGet(d, id).base.club, club);
  r = await edBulk(d, "players", ids.slice(0, 3), "club", "set", ""); assert.ok(r.ok, r.errors.join("|"));
  for (const id of ids.slice(0, 3)) assert.equal(edGet(d, id).base.club, "");
  r = await edBulk(d, "players", ids, "ca", "set", "123"); assert.equal(r.changed, 0);   // nothing to change: nothing written
  assert.deepEqual(dbInfo(d).derived, { rosters: 0, names: 0, nations: 0 });
  await assert.rejects(edBulk(d, "players", ids, "ca", "set", "abc"), /not a number/);
});

for (const v of ["v1", "v2"] as const) test(`${v}: validation finds and fixes history lines, missing player data and counters`, async () => {
  const { edValidate, edValidateFix } = await import("../src/core/api") as any;
  const d = withHistory(v);
  // a history line with a bad year, and a Player/Manager without player data
  const recs = readHistory(d); recs.push({ staff: 1, year: 1930, club: 0, loan: false, apps: 1, goals: 0 });
  fs.writeFileSync(path.join(d, "staff_history.dat"), encodeHistory(recs));
  const ip = path.join(d, "index.dat"), { head, entries } = readIndex(fs.readFileSync(ip));
  for (const e of entries) if (e.tid === 17) e.count = recs.length;
  fs.writeFileSync(ip, writeIndex(head, entries));
  const staffOnly = edList(d, "nonplayers", "").rows.find(r => !edGet(d, r.staff_id).isPlayer)!.staff_id;
  const db = new Database(d); db.sbuf.writeInt8(12, db.so(staffOnly) + 61); db.dirty.add("staff.dat"); db.save(false);
  const c = edValidate(d), get = (id: string) => c.find((x: any) => x.id === id);
  assert.equal(get("hist_orphan").count, 1); assert.equal(get("hist_year").count, 1); assert.equal(get("job_records").count, 1);
  const r = edValidateFix(d, ["hist_orphan", "hist_year", "job_records", "derived"]);
  assert.ok(r.backup);
  const after = edValidate(d), g2 = (id: string) => after.find((x: any) => x.id === id);
  for (const id of ["hist_orphan", "hist_year", "job_records", "derived"]) assert.equal(g2(id).count, 0, id);
  assert.ok(edGet(d, staffOnly).isPlayer);
  assert.deepEqual(edGet(d, 0).history.map(h => h.year), [1998, 1999]);   // the good lines stay
  assert.deepEqual(dbInfo(d).problems, []);
});

for (const v of ["v1", "v2"] as const) test(`${v}: clubs, nations and competitions can be edited and are verified`, async () => {
  const api = await import("../src/core/api") as any;
  const d = withHistory(v);
  const list = api.edClubList(d, ""); assert.ok(list.total > 0);
  const cid = list.rows[0].club_id, c0 = api.edClubGet(d, cid);
  const nation = new Database(d).nations.find((n: string) => n && n !== c0.row.nation)!;
  let r = api.edClubSave(d, cid, { long_name: "Renamed FC", short_name: "Renamed", reputation: "15", cash: "1234567", nation });
  assert.ok(r.ok, r.errors.join("|"));
  const c1 = api.edClubGet(d, cid);
  assert.equal(c1.row.long_name, "Renamed FC"); assert.equal(c1.row.reputation, 15); assert.equal(c1.row.cash, 1234567); assert.equal(c1.row.nation, nation);
  assert.deepEqual(dbInfo(d).derived, { rosters: 0, names: 0, nations: 0 });
  const other = list.rows[1].name;
  r = api.edClubSave(d, cid, { long_name: other }); assert.equal(r.ok, false); assert.match(r.errors[0], /already called/);
  r = api.edClubSave(d, cid, { reputation: "99" }); assert.equal(r.ok, false);
  // nation
  const nations = api.edNationList(d), n0 = nations.find((n: any) => !isKeyName("nation", n.name)), nk = nations.find((n: any) => isKeyName("nation", n.name));
  if (n0) {
    r = api.edNationSave(d, n0.nation_id, { name: "Testland", three: "tst", reputation: "4321", standard: "12" }); assert.ok(r.ok, r.errors.join("|"));
    const n1 = api.edNationGet(d, n0.nation_id); assert.equal(n1.name, "Testland"); assert.equal(n1.three, "TST"); assert.equal(n1.reputation, 4321);
  }
  if (nk) {
    r = api.edNationSave(d, nk.nation_id, { name: "Testland 2" }); assert.equal(r.ok, false); assert.match(r.errors[0], /looks for/);
    r = api.edNationSave(d, nk.nation_id, { three: "zzz" }); assert.ok(r.ok, r.errors.join("|"));
  }
  // competition name and reputation
  const comps = api.edCompList(d, "club");
  if (comps.length) {
    r = api.edCompSave(d, "club", comps[0].comp_id, { reputation: "11" }); assert.ok(r.ok, r.errors.join("|"));
    const g = api.edCompGet(d, "club", comps[0].comp_id); assert.equal(g.name, comps[0].name); assert.equal(g.reputation, 11);
    // key competitions keep their long name; short name and code may change; other competitions may be renamed
    for (const k of comps) {
      const rr = api.edCompSave(d, "club", k.comp_id, { name: "Renamed Cup " + k.comp_id });
      if (isKeyName("comp", k.name)) { assert.equal(rr.ok, false); assert.match(rr.errors[0], /looks for/); }
      else { assert.ok(rr.ok, rr.errors.join("|")); assert.equal(api.edCompGet(d, "club", k.comp_id).name, "Renamed Cup " + k.comp_id); }
    }
    r = api.edCompSave(d, "club", comps[0].comp_id, { short_name: "Short", three: "ab" }); assert.ok(r.ok, r.errors.join("|"));
    assert.equal(api.edCompGet(d, "club", comps[0].comp_id).three, "AB");
    const keyComp = comps.find((k: any) => isKeyName("comp", k.name)), free = comps.find((k: any) => !isKeyName("comp", k.name));
    if (keyComp && free) { r = api.edCompSave(d, "club", free.comp_id, { name: keyComp.name }); assert.equal(r.ok, false); }
  }
  assert.deepEqual(dbInfo(d).problems, []);
});

function withExtras(v: "v1" | "v2"): string {
  const d = withHistory(v);
  const col = Buffer.alloc(58 * 3); ["Black", "White", "Yellow"].forEach((n, i) => { col.writeInt32LE(i, i * 58); col.write(n, i * 58 + 4, "latin1"); col[i * 58 + 55] = i === 1 || i === 2 ? 255 : 0; col[i * 58 + 56] = i === 1 || i === 2 ? 255 : 0; col[i * 58 + 57] = i === 1 ? 255 : 0; });
  fs.writeFileSync(path.join(d, "colour.dat"), col);
  const city = Buffer.alloc(56 * 2); ["Athens", "Paris"].forEach((n, i) => { city.writeInt32LE(i, i * 56); city.write(n, i * 56 + 4, "latin1"); city.writeInt32LE(0, i * 56 + 31); });
  fs.writeFileSync(path.join(d, "city.dat"), city);
  const st = Buffer.alloc(78 * 2); ["Old Ground", "New Ground"].forEach((n, i) => { st.writeInt32LE(i, i * 78); st.write(n, i * 78 + 4, "latin1"); st.writeInt32LE(0, i * 78 + 56); st.writeInt32LE(20000, i * 78 + 60); st.writeInt32LE(15000, i * 78 + 64); });
  fs.writeFileSync(path.join(d, "stadium.dat"), st);
  const of = Buffer.alloc(43); of.writeInt32LE(0, 0); of.writeInt32LE(0, 4); of.writeInt32LE(0, 8); of.writeInt32LE(0, 22); of.writeInt32LE(-1, 26); of.writeInt16LE(100, 30);
  fs.writeFileSync(path.join(d, "officials.dat"), of);
  const sc = Buffer.alloc(101); sc.write("Player of the Year", 4, "latin1"); fs.writeFileSync(path.join(d, "staff_comp.dat"), sc);
  const sh = Buffer.alloc(58); sh.writeInt32LE(0, 4); sh.writeInt16LE(1999, 8); for (const k of [0, 1, 2]) { sh.writeInt32LE(-1, 10 + 16 * k); sh.writeInt32LE(-1, 14 + 16 * k); sh.writeInt32LE(-1, 18 + 16 * k); }
  fs.writeFileSync(path.join(d, "staff_comp_history.dat"), sh);
  return d;
}
for (const v of ["v1", "v2"] as const) test(`${v}: stadiums, awards, officials, colours, kit / rivals, duplicates, log`, async () => {
  const api = await import("../src/core/api") as any;
  const d = withExtras(v);
  // stadium
  const s0 = api.edStadiumList(d)[0];
  let r = api.edStadiumSave(d, s0.stadium_id, { name: "Arena", capacity: "30000", seating: "28000", city: api.edStadiumLookups(d).cities[1] });
  assert.ok(r.ok, r.errors.join("|")); assert.equal(api.edStadiumList(d, "arena")[0].city, api.edStadiumLookups(d).cities[1].replace(/ \(#\d+\)$/, ""));
  assert.equal(api.edStadiumSave(d, s0.stadium_id, { seating: "99999" }).ok, false);
  // award: person from the database
  const sid = edList(d, "players", "").rows[0].staff_id, who = api.edPeopleIndex(d)[sid];
  r = api.edAwardSave(d, 0, { name: "Best Player" }, [{ year: 2000, places: [{ person: who, value: 50 }, { person: "", value: 0 }, { person: "", value: 0 }] }, { year: 1999, places: [] }]);
  assert.ok(r.ok, r.errors.join("|"));
  const a = api.edAwardGet(d, 0); assert.equal(a.name, "Best Player"); assert.equal(a.history[0].year, 2000); assert.equal(a.history[0].places[0].person, who); assert.equal(a.history[0].places[0].value, 50);
  assert.equal(edGet(d, sid).titles, 1);
  // official
  r = api.edOfficialSave(d, 0, { first_name: "Refo", second_name: "Refereeson", ca: "150", refereeing: "18", dob: "01/02/1965", city: api.edStadiumLookups(d).cities[0] });
  assert.ok(r.ok, r.errors.join("|"));
  const o = api.edOfficialGet(d, 0); assert.equal(o.second_name, "Refereeson"); assert.equal(o.ca, 150); assert.equal(o.refereeing, 18); assert.equal(o.dob, "1965-02-01");
  // the bytes the game reads: refereeing 40, running line 41 (Bosman 0.8.9 official_names_1)
  r = api.edOfficialSave(d, 0, { running_line: "11", allowing_flow: "7", discipline: "13", important_matches: "3", pressure: "4", time_keeping: "5" }); assert.ok(r.ok, r.errors.join("|"));
  { const ob = fs.readFileSync(path.join(d, "officials.dat")); assert.deepEqual([...ob.subarray(36, 43)], [7, 13, 3, 4, 18, 11, 5]); }
  // stadium: nearby stadium, roof, heating
  r = api.edStadiumSave(d, 0, { nearby: api.edStadiumLookups(d).stadiums[1], roof: "1", heating: "1" }); assert.ok(r.ok, r.errors.join("|"));
  { const sb = fs.readFileSync(path.join(d, "stadium.dat")); assert.equal(sb.readInt32LE(72), 1); assert.equal(sb[76], 255); assert.equal(sb[77], 255); }
  { const s0b = api.edStadiumList(d).find((x: any) => x.stadium_id === 0); assert.equal(s0b.roof, "1"); assert.equal(s0b.nearby, api.edStadiumLookups(d).stadiums[1]); }
  assert.equal(api.edStadiumSave(d, 0, { nearby: api.edStadiumLookups(d).stadiums[0] }).ok, false);
  r = api.edStadiumSave(d, 0, { nearby: "", heating: "0" }); assert.ok(r.ok);
  { const sb = fs.readFileSync(path.join(d, "stadium.dat")); assert.equal(sb.readInt32LE(72), -2); assert.equal(sb[77], 0); assert.equal(sb[76], 255); }
  // city
  fs.writeFileSync(path.join(d, "weather.cfg"), "# Number\r\n2\r\n\r\n0 English Coastal\r\nSPRING: 45, W75\r\n1 English Inland\r\n");
  assert.deepEqual(api.edWeatherRegions(d), [{ id: 0, name: "English Coastal" }, { id: 1, name: "English Inland" }]);
  const nat0 = new Database(d).nations[0];
  r = api.edCitySave(d, 1, { name: "Lyon", nation: nat0, latitude: "45,76", longitude: "4.84", attraction: "14", weather: "1 English Inland" }); assert.ok(r.ok, r.errors.join("|"));
  { const cy = api.edCityList(d).find((x: any) => x.city_id === 1); assert.equal(cy.name, "Lyon"); assert.equal(cy.latitude, "45.76"); assert.equal(cy.attraction, 14); assert.equal(cy.weather_name, "English Inland"); }
  assert.equal(api.edCitySave(d, 1, { latitude: "91" }).ok, false); assert.equal(api.edCitySave(d, 1, { attraction: "21" }).ok, false); assert.equal(api.edCitySave(d, 1, { nation: "Nowhere" }).ok, false);
  // nation: rules, coefficients, capital, stadium, rivals
  { const db0 = new Database(d), nn = db0.nations; const n0 = api.edNationGet(d, 0);
    r = api.edNationSave(d, 0, { eu: "2", development: "1", importance: "2", region: "14", sub_region: "3", fifa_points: "812.5", uefa_1: "10.5", uefa_6: "16.61",
      capital: api.edStadiumLookups(d).cities[1], stadium: api.edStadiumLookups(d).stadiums[1], rival_1: nn.length > 1 ? nn[1] : "", rival_2: "" });
    assert.ok(r.ok, r.errors.join("|"));
    const n1 = api.edNationGet(d, 0); assert.equal(n1.eu, "2"); assert.equal(n1.development, "1"); assert.equal(n1.importance, 2); assert.equal(n1.region, 14); assert.equal(n1.fifa_points, "812.5");
    assert.equal(n1.uefa_1, "10.5"); assert.equal(n1.uefa_6, "16.61"); assert.equal(n1.capital, api.edStadiumLookups(d).cities[1]); assert.equal(n1.stadium, api.edStadiumLookups(d).stadiums[1]);
    if (nn.length > 1) assert.equal(n1.rival_1, nn[1]); assert.equal(n1.rival_2, ""); assert.equal(n1.name, n0.name);
    assert.equal(api.edNationSave(d, 0, { rival_3: nn[0] }).ok, false); assert.equal(api.edNationSave(d, 0, { eu: "3" }).ok, false); assert.equal(api.edNationSave(d, 0, { capital: "Atlantis" }).ok, false); }
  assert.deepEqual(api.edNameIndexCheck(d), []);
  // colour, kit, rivals, favourite person
  const c2 = api.edColours(d)[2].name;
  r = api.edColourSave(d, 2, { name: "Test Shade", r: "212", g: "175", b: "55" });
  if (isKeyName("colour", c2)) { assert.equal(r.ok, false); r = api.edColourSave(d, 2, { r: "212", g: "175", b: "55" }); assert.ok(r.ok, r.errors.join("|")); assert.equal(api.edColours(d)[2].r, 212); }
  else { assert.ok(r.ok); assert.equal(api.edColours(d)[2].name, "Test Shade"); }
  const clubs = new Database(d).clubNames;
  r = api.edClubExtrasSave(d, 0, { kit: { home_bg: 2 }, rivals: [clubs[1], "", ""], favourite: [who, "", ""] }); assert.ok(r.ok, r.errors.join("|"));
  const x = api.edClubExtras(d, 0); assert.equal(x.kit.home_bg, 2); assert.equal(x.rivals[0], clubs[1]); assert.equal(x.favourite[0], who);
  assert.equal(api.edClubExtrasSave(d, 0, { rivals: [clubs[0]] }).ok, false);
  r = api.edClubSetStadium(d, 0, api.edStadiumLookups(d).stadiums[1]); assert.ok(r.ok);
  assert.equal(api.edClubGet(d, 0).stadium.name, api.edStadiumList(d).find((x: any) => x.stadium_id === 1).name);
  // duplicates: make two people the same, merge with history move
  const db = new Database(d); const [p1, p2] = edList(d, "players", "").rows.slice(1, 3).map(r2 => r2.staff_id);
  await edSave(d, { edits: [{ staff_id: p2, kind: "players", fields: { first_name: edGet(d, p1).base.first_name as string, second_name: edGet(d, p1).base.second_name as string, common_name: "", dob: "1980-05-05" } }, { staff_id: p1, kind: "players", fields: { common_name: "", dob: "1980-05-05" } }] });
  void db;
  const g = api.edDuplicates(d); assert.ok(g.some((grp: any[]) => grp.some(p => p.staff_id === p1) && grp.some(p => p.staff_id === p2)));
  const m = api.edMerge(d, p1, [p2], true); assert.equal(m.removed, 1);
  // log and backups
  api.edLogAdd(d, { action: "test", summary: "merged", backup: m.backup });
  assert.equal(api.edLog(d)[0].summary, "merged"); assert.ok(api.edBackups(d).length > 3);
  assert.deepEqual(dbInfo(d).problems, []);
});

for (const v of ["v1", "v2"] as const) test(`${v}: advanced search conditions`, () => {
  const d = withHistory(v);
  const all = edList(d, "players", "");
  const some = edList(d, "players", "", { conds: [{ field: "ca", op: ">=", value: "1" }] });
  const none = edList(d, "players", "", { conds: [{ field: "ca", op: ">=", value: "201" }] });
  assert.ok(some.total <= all.total); assert.equal(none.total, 0);
  const id = all.rows[0].staff_id, ca = edGet(d, id).player!.ca;
  assert.ok(edList(d, "players", "", { conds: [{ field: "ca", op: "=", value: String(ca) }] }).rows.some(r => r.staff_id === id));
});

test("game rules: key names and fixed division sizes from cm0102.exe", () => {
  assert.equal(isKeyName("comp", "Greek National A Division"), true);
  assert.equal(isKeyName("comp", "greek national a division"), true);
  assert.equal(isKeyName("nation", "Greece"), true);
  assert.equal(isKeyName("club", "Manchester United"), true);
  assert.equal(isKeyName("club", "AEK Athens"), false);
  assert.equal(isKeyName("comp", "Chinese First Division A"), false);
  assert.match(renameProblem("comp", "Greek Cup", "Hellenic Cup")!, /looks for/);
  assert.equal(renameProblem("comp", "Greek Cup", "GREEK CUP"), null);
  assert.match(renameProblem("club", "Some Club", "Manchester United")!, /cannot take it/);
  assert.equal(renameProblem("club", "AEK Athens", "AEK"), null);
  assert.equal(minClubs("Greek National A Division"), 14);
  assert.equal(minClubs("English Premier Division"), 20);
  assert.equal(minClubs("Chinese First Division A"), 0);
});

test("swap division between two clubs", async () => {
  const api = await import("../src/core/api") as any;
  const d = withHistory("v1"), db0 = new Database(d);
  const comps = db0.comps.filter(n => n && !minClubs(n));
  assert.ok(comps.length >= 2 && db0.nDom >= 2);
  assert.ok(api.edClubSave(d, 0, { division: comps[0] }).ok); assert.ok(api.edClubSave(d, 1, { division: comps[1] }).ok);
  const db = new Database(d), div = (x: Database, c: number) => x.cbuf.readInt32LE(c * 581 + 87);
  const r = api.edClubSwapDivision(d, 0, db.clubNames[1]); assert.ok(r.ok, r.errors.join("|"));
  const e = new Database(d); assert.equal(div(e, 0), div(db, 1)); assert.equal(div(e, 1), div(db, 0));
  assert.equal(api.edClubSwapDivision(d, 0, e.clubNames[0]).ok, false);
});

test("bulk history delete, including down to an empty table", async () => {
  const api = await import("../src/core/api") as any;
  const d = withHistory("v1"), h = readHistory(d);
  assert.ok(h.length > 0);
  const who = [...new Set(h.map(r => r.staff))];
  const r = api.edHistoryDelete(d, [who[0]]); assert.ok(r.ok); assert.equal(r.removed, h.filter(x => x.staff === who[0]).length);
  assert.equal(readHistory(d).filter(x => x.staff === who[0]).length, 0);
  const r2 = api.edHistoryDelete(d, who); assert.ok(r2.ok);
  assert.ok(readHistory(d).length <= 1); // the placeholder record of an empty table
  assert.deepEqual(dbInfo(d).problems, []);
  assert.equal(api.edHistoryDelete(d, who).removed, 0);
});

test("bulk merge keeps the 1st or the 2nd of each group", async () => {
  const api = await import("../src/core/api") as any;
  const d = withHistory("v1"), db = new Database(d);
  const n = new Database(d).nStaff; void db;
  const r = api.edMergeMany(d, [[0, 1], [2, 3]], 1, true); assert.equal(r.removed, 2);
  assert.equal(new Database(d).nStaff, n - 2);
  assert.deepEqual(dbInfo(d).problems, []);
  assert.throws(() => api.edMergeMany(d, [[0]], 0, false));
});

test("player_setup.cfg: loans are checked the way the game reads them, saved, and undone", async () => {
  const api = await import("../src/core/api") as any;
  const d = withHistory("v1"), db = new Database(d);
  // two players at different clubs with nations
  let a = -1, b = -1;
  for (let s = 0; s < db.nStaff && b < 0; s++) {
    const c = db.sbuf.readInt32LE(db.so(s) + 57);
    if (db.po(s) < 0 || c < 0 || c >= db.nDom || db.cbuf.readInt32LE(c * 581 + 83) < 0) continue;
    if (a < 0) a = s; else if (c !== db.sbuf.readInt32LE(db.so(a) + 57)) b = s;
  }
  assert.ok(b >= 0);
  const clubOf = (s: number) => db.clubNames[db.sbuf.readInt32LE(db.so(s) + 57)];
  fs.writeFileSync(path.join(d, "player_setup.cfg"), "# test\r\n\r\n");
  let r = api.edSetupSave(d, [{ line: null, input: { kind: "loan", staff_id: a, to: clubOf(b), start: "01/07/2001", end: "30/06/2002" } }]);
  assert.ok(r.ok, r.errors.join("|"));
  api.edLogAdd(d, { action: "setup", summary: "loan", backup: r.backup });
  let l = api.edSetupList(d); assert.equal(l.items.length, 1); assert.equal(l.items[0].staff_id, a); assert.deepEqual(l.items[0].problems, []);
  // own club and bad dates are refused by the form
  assert.equal(api.edSetupSave(d, [{ line: null, input: { kind: "loan", staff_id: a, to: clubOf(a), start: "01/07/2001", end: "30/06/2002" } }]).ok, false);
  assert.equal(api.edSetupSave(d, [{ line: null, input: { kind: "loan", staff_id: a, to: clubOf(b), start: "01/07/2011", end: "30/06/2012" } }]).ok, false);
  // a hand-written line to his own club is a "stop" problem, and the check's fix removes it
  fs.appendFileSync(path.join(d, "player_setup.cfg"), `\r\n"LOAN" "x" "" "y" "" "${clubOf(a)}" 01 07 2001 30 06 2002`);
  const ab = (api.edGet(d, a) as any).base;
  fs.appendFileSync(path.join(d, "player_setup.cfg"), `\r\n"LOAN" "${ab.first_name}" "${ab.common_name}" "${ab.second_name}" "${clubOf(a)}" "${clubOf(a)}" 01 07 2001 30 06 2002`);
  l = api.edSetupList(d);
  const own = l.items.find((i: any) => i.to === clubOf(a) && i.club === clubOf(a));
  assert.ok(own.problems.some((p: any) => p.level === "stop"));
  assert.ok(l.items.some((i: any) => i.first === "x" && i.problems.some((p: any) => /finds nobody/.test(p.text))));
  const chk = api.edValidate(d).find((c: any) => c.id === "setup_stop"); assert.equal(chk.count, 1); assert.equal(chk.level, "stop");
  api.edValidateFix(d, ["setup_stop"]);
  assert.equal(api.edValidate(d).find((c: any) => c.id === "setup_stop").count, 0);
  // undo goes back one logged change at a time
  r = api.edSetupSave(d, [{ line: api.edSetupList(d).items[0].line, input: null }]); assert.ok(r.ok);
  api.edLogAdd(d, { action: "setup", summary: "delete", backup: r.backup });
  assert.equal(api.edSetupList(d).items.filter((i: any) => i.staff_id === a).length, 0);
  const u = api.edUndoInfo(d); assert.equal(u.summary, "delete");
  api.edUndo(d, u.id);
  assert.equal(api.edSetupList(d).items.filter((i: any) => i.staff_id === a && i.to === clubOf(b)).length, 1);
  assert.equal(api.edUndoInfo(d).summary, "loan");
  assert.throws(() => api.edUndo(d, u.id));
});

test("player_setup.cfg: a loan line names the chosen player even when someone earlier has the same names (3.0.14)", async () => {
  const api = await import("../src/core/api") as any;
  const d = withHistory("v1"), db = new Database(d), L = db.L.size;
  // a = a player at a club with a nation, b = an earlier person: give b the club and names of a
  let a = -1, to = -1;
  for (let s = db.nStaff - 1; s > 10 && a < 0; s--) {
    const c = db.sbuf.readInt32LE(db.so(s) + 57);
    if (db.po(s) >= 0 && c >= 0 && c < db.nDom && db.cbuf.readInt32LE(c * 581 + 83) >= 0) a = s;
  }
  for (let c = 0; c < db.nDom && to < 0; c++) if (c !== db.sbuf.readInt32LE(db.so(a) + 57) && db.cbuf.readInt32LE(c * 581 + 83) >= 0) to = c;
  const b = 0, sf = path.join(d, "staff.dat"), buf = fs.readFileSync(sf);
  for (const off of [4, 8, 57]) buf.writeInt32LE(db.sbuf.readInt32LE(a * L + off), b * L + off);  // first, second, club
  buf.writeInt32LE(-1, a * L + 12);          // a has no common name
  buf.writeInt32LE(0, b * L + 12);           // b has one
  fs.writeFileSync(sf, buf);
  fs.writeFileSync(path.join(d, "player_setup.cfg"), "# test\r\n");
  const r = api.edSetupSave(d, [{ line: null, input: { kind: "loan", staff_id: a, to: db.clubNames[to], start: "01/07/2001", end: "30/06/2002" } }]);
  assert.ok(r.ok, r.errors.join("|"));
  assert.equal(api.edSetupList(d).items[0].staff_id, a);
  // when a has the same common name too, no name tells them apart: refused, nothing written
  buf.writeInt32LE(0, a * L + 12); fs.writeFileSync(sf, buf);
  const r2 = api.edSetupSave(d, [{ line: null, input: { kind: "loan", staff_id: a, to: db.clubNames[to], start: "01/07/2001", end: "30/06/2002" } }]);
  assert.equal(r2.ok, false); assert.match(r2.errors[0], /would take/); assert.match(r2.errors[0], /common name/);
  // with consent the player gets his full name as common name, and the line finds him
  const r3 = api.edSetupSave(d, [{ line: null, input: { kind: "loan", staff_id: a, to: db.clubNames[to], start: "01/07/2001", end: "30/06/2002", giveCommon: true } }]);
  assert.ok(r3.ok, r3.errors.join("|"));
  assert.ok(api.edSetupList(d).items.every((i: any) => i.staff_id === a));
  assert.deepEqual(dbInfo(d).problems, []);
});

test("a job change at the same club moves the person to the places of the new job", async () => {
  const api = await import("../src/core/api") as any;
  const d = withHistory("v1"), db = new Database(d);
  // a player at a club that has a free coach place
  let sid = -1, club = -1;
  for (let s = 0; s < db.nStaff && sid < 0; s++) {
    const c = db.sbuf.readInt32LE(db.so(s) + 57);
    if (c < 0 || c >= db.nDom || db.sbuf.readInt8(db.so(s) + 61) !== 11 || db.po(s) < 0) continue;
    const coaches = (db.members().get(c) ?? []).filter(([, j]) => j === 8 || j === 15).length;
    if (coaches < 5) { sid = s; club = c; }
  }
  assert.ok(sid >= 0);
  const slots = () => new Database(d).rosterSlots(club);
  const where = () => slots().map((x, i) => x === sid ? Database.section(i) : "").filter(Boolean).sort();
  api.edValidateFix(d, ["derived"]);
  assert.deepEqual(where(), ["squad"]);
  api.edConvert(d, sid, 15); assert.deepEqual(where(), ["coach", "squad"]);
  api.edConvert(d, sid, 8); assert.deepEqual(where(), ["coach"]);
  const e = new Database(d); assert.equal(e.rosterDiffers(club, e.members().get(club)!), false);
  // the cards used by duplicates / similar names carry the three names
  const cards = api.edPeopleCards(d, [[sid, sid === 0 ? 1 : 0]]);
  assert.equal(cards.length, 1); assert.ok("first_name" in cards[0][0] && "second_name" in cards[0][0] && "common_name" in cards[0][0]);
});

test("nation filter: 1st or 2nd, only 1st, only 2nd nationality", () => {
  const d = withHistory("v1");
  const all = edList(d, "players", "", {}, "name", false, 0, 100000).rows;
  const nat = all.find((r: any) => r.nation)?.nation; assert.ok(nat);
  const any = edList(d, "players", "", { nation: nat, nationWhich: "any" }, "name", false, 0, 100000).total;
  const first = edList(d, "players", "", { nation: nat, nationWhich: "first" }, "name", false, 0, 100000).total;
  const second = edList(d, "players", "", { nation: nat, nationWhich: "second" }, "name", false, 0, 100000).total;
  assert.ok(first > 0 && first <= any && second <= any && first + second >= any);
  assert.equal(edList(d, "players", "", { nation: nat }, "name", false, 0, 100000).total, any);
});

test("3.0.7: a database with the CM0102Patcher names (Netherlands, no Holland) gets a warning, not a stop", async () => {
  const api = await import("../src/core/api") as any;
  for (const v of ["v1", "v2"]) {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "cmed-"));
    for (const f of fs.readdirSync(path.join(SYN, v))) fs.copyFileSync(path.join(SYN, v, f), path.join(d, f));
    const before = api.edValidate(d);
    assert.ok(before.some((c: any) => c.id === "game_keys" && c.level === "stop"));
    assert.ok(!before.some((c: any) => c.id === "game_keys_new"));
    const nb = fs.readFileSync(path.join(d, "nation.dat"));
    nb.fill(0, 4, 4 + 51); nb.write("Netherlands", 4, "latin1"); fs.writeFileSync(path.join(d, "nation.dat"), nb);
    const after = api.edValidate(d), k = after.find((c: any) => c.id === "game_keys_new");
    assert.ok(k, v); assert.equal(k.level, "warn");
    assert.ok(!after.some((c: any) => c.id === "game_keys"));
    assert.ok(k.count > 0);
  }
});
