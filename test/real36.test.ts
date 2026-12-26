// 3.6: real players of the Time Machine out of old databases. CM_OLD_DATABASES = a folder with some of them unzipped (CM 77-78, CM 84-85 ...).
import test from "node:test"; import assert from "node:assert"; import * as fs from "fs"; import * as os from "os"; import * as path from "path";
import * as api from "../src/core/api"; import { shape, yearOfName } from "../src/core/realplayers"; import { Database } from "../src/cm0102-core/db/database"; import { readHistory } from "../src/cm0102-core/db/editor";
const CLEAN = process.env.CM_CLEAN_DATA, OLD = process.env.CM_OLD_DATABASES, skip = !CLEAN || !OLD;

test("the season of a database from the name of its folder", () => {
  for (const [n, y] of [["CM 77-78 v15", 1977], ["CM 89-90 v07-2024", 1989], ["C:\\Games\\CM 98-99 (26-11-26)\\Data", 1998], ["CM 99-00", 1999], ["CM 00-01", 2000], ["Season 1984/85", null], ["1984-85", 1984], ["1999-2000", 1999], ["CM 91-92 (16-11-25)/Data", 1991], ["My Game", null], ["cm0102", 2001], ["Patch 3.9.68", null]] as [string, number | null][]) assert.equal(yearOfName(n), y, n);
});
test("the ability of an age", () => {
  assert.equal(shape(27, false), 1); assert.ok(shape(18, false) < shape(21, false)); assert.ok(shape(36, false) < shape(33, false)); assert.ok(shape(34, true) > shape(34, false)); assert.ok(shape(60, false) >= 0.6);
});
test("an empty folder has no old database, a missing one is said", () => {
  assert.deepEqual(api.findOldDatabases(fs.mkdtempSync(path.join(os.tmpdir(), "b36-"))), []); assert.throws(() => api.findOldDatabases("/nowhere/at/all"), /not there/);
});
test("1980 with real players: squads, careers, no new fault, Undo", { skip }, async () => {
  const d = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "b36-")), "Data"); fs.cpSync(CLEAN!, d, { recursive: true }); api.useNames(d);
  const files = () => new Map(fs.readdirSync(d).filter(f => /\.(dat|cfg)$/i.test(f)).map(f => [f, fs.readFileSync(path.join(d, f)).toString("latin1")])), was = files(), faults = new Map(api.edValidate(d).filter(c => c.count).map(c => [c.id, c]));
  const old = api.findOldDatabases(OLD!), a = { year: 1980, players: old }; assert.ok(old.some(o => o.year === 1977) && old.some(o => o.year === 1984)); const { report: r } = await api.logged(d, "timeMachineApply", "1980-81", [d, a], () => api.timeMachineApply(d, a));
  const db = new Database(d), real = r.real!, eng = real.divisions.find(x => x.nation === "England")!; assert.equal(eng.clubs.length, 22); assert.ok(eng.clubs.every(c => c.real >= 11), "England's first division has its players");
  const team = (n: string) => { const c = db.clubNames.indexOf(n), l: string[] = []; for (let s = 0; s < db.nStaff; s++) if (db.sbuf.readInt32LE(db.so(s) + 57) === c && db.po(s) >= 0) l.push(db.fullName(s)); return l; };
  const liv = team("Liverpool"); for (const n of ["Kenny Dalglish", "Ray Clemence", "Graeme Souness"]) assert.equal(liv.filter(x => x === n).length, 1, n); assert.ok(!liv.includes("Michael Owen")); assert.ok(team("Juventus").includes("Dino Zoff"));
  // the lists of the clubs, the careers and the links are whole
  const p = db.derivedProblems(); assert.equal(p.rosters, 0); assert.equal(p.nations, 0); for (const h of readHistory(d)) assert.ok(h.staff < db.nStaff && h.club < db.nDom + db.nNat);
  const zoff = Array.from({ length: db.nStaff }, (_, s) => s).find(s => db.fullName(s) === "Dino Zoff")!, line = readHistory(d).filter(h => h.staff === zoff); assert.ok(line.length > 10 && line.every(h => h.year < 1980));
  for (const c of api.edValidate(d).filter(c => c.count && c.level === "stop")) assert.ok(faults.get(c.id)?.level === "stop", `${c.id} ${c.count}`);
  api.undo(d); const now = files(); for (const [f, t] of was) assert.ok(now.get(f) === t, f);
});
test("1977 with real players: the squads of the database of the season, players without a date of birth", { skip }, async () => {
  const d = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "b37-")), "Data"); fs.cpSync(CLEAN!, d, { recursive: true }); api.useNames(d);
  const faults = new Map(api.edValidate(d).filter(c => c.count).map(c => [c.id, c])), { report: r } = await api.timeMachineApply(d, { year: 1977, players: api.findOldDatabases(OLD!) }) as any, real = r.real!, full = (n: string) => real.divisions.filter((x: any) => x.nation === n)[0].clubs.filter((c: any) => c.real >= 11).length;
  assert.equal(full("England"), 22); assert.equal(full("Italy"), 16); assert.equal(full("West Germany"), 18); assert.equal(full("Soviet Union"), 16); assert.ok(full("Greece") >= 15); assert.ok(full("Yugoslavia") >= 16);
  assert.ok(real.ages > 1000); assert.ok(r.notes.some((x: string) => /no date of birth/.test(x)));
  const db = new Database(d), team = (n: string) => { const c = db.clubNames.indexOf(n), l: string[] = []; for (let s = 0; s < db.nStaff; s++) if (db.sbuf.readInt32LE(db.so(s) + 57) === c && db.po(s) >= 0) l.push(db.fullName(s)); return l; };
  for (const [c, n] of [["Liverpool", "Kenny Dalglish"], ["Nottingham Forest", "John Robertson"], ["Juventus", "Dino Zoff"]]) assert.equal(team(c).filter(x => x === n).length, 1, `${c} ${n}`);
  assert.ok(!team("Liverpool").includes("Michael Owen")); const p = db.derivedProblems(); assert.equal(p.rosters, 0); assert.equal(p.nations, 0);
  for (const c of api.edValidate(d).filter(c => c.count && c.level === "stop")) assert.ok(faults.get(c.id)?.level === "stop", `${c.id} ${c.count}`);
});
test("1984 with real players: the squads of the database of the season", { skip }, async () => {
  const d = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "b38-")), "Data"); fs.cpSync(CLEAN!, d, { recursive: true }); api.useNames(d);
  const faults = new Map(api.edValidate(d).filter(c => c.count).map(c => [c.id, c])), { report: r } = await api.timeMachineApply(d, { year: 1984, players: api.findOldDatabases(OLD!) }) as any, real = r.real!;
  const full = (n: string) => real.divisions.filter((x: any) => x.nation === n).map((x: any) => x.clubs.filter((c: any) => c.real >= 11).length);
  assert.deepEqual(full("England"), [22, 22, 24, 24, 22]); assert.deepEqual(full("Italy"), [16, 20, 18, 18]); assert.deepEqual(full("West Germany").slice(0, 2), [18, 20]); assert.deepEqual(full("Soviet Union"), [18, 22]); assert.equal(full("Greece")[0], 16); assert.ok(full("Yugoslavia")[0] >= 17);
  const db = new Database(d), team = (n: string) => { const c = db.clubNames.indexOf(n), l: string[] = []; assert.ok(c >= 0, n); for (let s = 0; s < db.nStaff; s++) if (db.sbuf.readInt32LE(db.so(s) + 57) === c && db.po(s) >= 0) l.push(db.fullName(s)); return l; };
  for (const [c, n] of [["Liverpool", "Kenny Dalglish"], ["Everton", "Neville Southall"], ["Juventus", "Michel Platini"], ["Olympiakos Piraeus", "Nikos Anastopoulos"]]) assert.equal(team(c).filter(x => x === n).length, 1, `${c} ${n}`);
  assert.ok(!team("Liverpool").includes("Michael Owen")); const p = db.derivedProblems(); assert.equal(p.rosters, 0); assert.equal(p.nations, 0);
  for (const c of api.edValidate(d).filter(c => c.count && c.level === "stop")) assert.ok(faults.get(c.id)?.level === "stop", `${c.id} ${c.count}`);
});
