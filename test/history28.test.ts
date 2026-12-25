// 2.8: the database goes back by itself when the check after a write fails; Import History and Move Dates with Undo and Redo.
import test from "node:test"; import assert from "node:assert"; import * as fs from "fs"; import * as os from "os"; import * as path from "path";
import * as api from "../src/core/api";
import { Database } from "../src/cm0102-core/db/database";
const CLEAN = process.env.CM_CLEAN_DATA, XLSX = process.env.CM_HISTORY_XLSX, SYN = path.resolve(__dirname, "..", "testdata", "v1");
const copy = (from: string) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "b28-")); fs.cpSync(from, d, { recursive: true }); return d; };
const all = (d: string) => new Map(fs.readdirSync(d).filter(f => fs.statSync(path.join(d, f)).isFile()).map(f => [f, fs.readFileSync(path.join(d, f)).toString("latin1")]));
const backups = (d: string) => { const p = path.join(d, "cm0102db_backup"); return fs.existsSync(p) ? fs.readdirSync(p).filter(f => fs.statSync(path.join(p, f)).isDirectory()).length : 0; };
const births = (d: string, years: number) => api.moveDates(d, { years, what: ["births"], scope: "all" });

test("a write whose check fails is put back, with its text files and without a trace in Undo", async () => {
  const d = copy(SYN); await api.logged(d, "moveDates", "first", [], () => births(d, 1)); const was = all(d), n = backups(d), undo = api.undoState(d).undo;
  await assert.rejects(api.logged(d, "moveDates", "second", [], () => { births(d, 2); births(d, 3); fs.writeFileSync(path.join(d, "euro.cfg"), "broken"); throw new Error("verification failed (staff.dat) - restore the backup x!"); }), /^\w*:? ?verification failed \(staff\.dat\)\nThe database is as it was before this change\.$/);
  assert.deepEqual(all(d), was); assert.equal(backups(d), n); assert.equal(api.undoState(d).undo, undo); assert.equal(api.undoState(d).interrupted, null);
  api.undo(d); api.redo(d); assert.deepEqual(new Database(d).problems, []);
});
test("a write that stops before it writes keeps its own message", async () => {
  const d = copy(SYN), was = all(d); await assert.rejects(api.logged(d, "moveDates", "", [], () => births(d, 0)), (e: any) => /whole number/.test(e.message) && !/as it was/.test(e.message)); assert.deepEqual(all(d), was);
});
test("the list for Move Dates has the club competitions, the national ones and the awards; the empty file for Import History can be read", async () => {
  const d = copy(CLEAN || SYN), r = api.pickList(d, "history", ""); assert.ok(r.total > 0); if (CLEAN) for (const [n, k] of [["Greek Cup", "Club"], ["World Cup", "National"], ["European Footballer of the Year", "Award"]]) assert.ok(api.pickList(d, "history", n).rows.some(x => x.info.startsWith(k)), n);
  const f = path.join(d, "History.xlsx"); await api.importTemplate(d, "history", f); if (CLEAN) assert.equal((await api.previewHistory(d, f)).lines.length, 0);
});
test("the whole history file goes in, Undo and Redo", { skip: !CLEAN || !XLSX }, async () => {
  const d = copy(CLEAN!), was = all(d); await api.logged(d, "importHistory", "x", [], () => api.importHistory(d, XLSX!, { start: 1980, correct: true })); const now = all(d);
  assert.deepEqual(api.edValidate(d).filter(c => c.level === "stop" && c.count).map(c => c.id), []);
  const top = new Database(d), b = fs.readFileSync(path.join(d, "club_comp_history.dat")), last = (n: string) => { let y = 0, w = ""; for (let o = 0; o < b.length; o += 26) if (top.comps[b.readInt32LE(o + 4)] === n && b.readUInt16LE(o + 8) > y) { y = b.readUInt16LE(o + 8); w = top.clubNames[b.readInt32LE(o + 10)]; } return `${y} ${w}`; };
  assert.equal(last("Greek National A Division"), "1979 Olympiakos Piraeus"); assert.equal(last("Greek Cup"), "1979 Kastoria"); assert.equal(last("English Premier Division"), "1980 Liverpool"); assert.equal(last("English FA Cup"), "1980 West Ham United");
  api.undo(d); for (const [f, t] of was) assert.ok(all(d).get(f) === t, f); api.redo(d); for (const [f, t] of now) if (/\.dat$/.test(f)) assert.ok(all(d).get(f) === t, f);
});
