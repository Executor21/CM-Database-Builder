// 4.6: the winners that come with the app, abilities of players whom no database knows, the season of two Bosman databases, the new name of the pool
import test from "node:test"; import assert from "node:assert"; import * as fs from "fs"; import * as os from "os"; import * as path from "path";
import * as api from "../src/core/api";
import { Database } from "../src/cm0102-core/db/database";
import { OWN } from "../src/core/winners";
import { estimateAbility } from "../src/core/realplayers";
const CLEAN = process.env.CM_CLEAN_DATA, BOSMAN = process.env.CM_BOSMAN;
const copy = (from: string) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "b46-")); for (const f of fs.readdirSync(from)) if (/\.(dat|cfg)$/i.test(f)) fs.copyFileSync(path.join(from, f), path.join(d, f)); return d; };

test("the winners of the app go into the original database; no last holder changes and nothing is added twice", { skip: !CLEAN }, async () => {
  const d = copy(CLEAN!), rows = () => { const db = new Database(d), b = fs.readFileSync(path.join(d, "club_comp_history.dat")), m = new Map<string, [number, string, string][]>(); for (let o = 0; o + 26 <= b.length; o += 26) { const n = db.compName(b.readInt32LE(o + 4)), l = m.get(n) ?? []; m.set(n, l); l.push([b.readUInt16LE(o + 8), db.clubName(b.readInt32LE(o + 10)), db.clubName(b.readInt32LE(o + 14))]); } for (const l of m.values()) l.sort((x, y) => x[0] - y[0]); return m; };
  const was = rows(), plan = await api.previewHistory(d, OWN, { correct: true }); assert.ok(plan.added >= 400, String(plan.added)); assert.equal(plan.removed, 0); assert.equal(plan.corrected, 0); assert.deepEqual(plan.missing, []); assert.deepEqual(plan.skipped, []); assert.deepEqual(plan.lines.filter(l => l.changed && l.kind !== "award" && l.before).map(l => l.name), []);
  await api.importHistory(d, OWN, { correct: true }); const now = rows(); assert.deepEqual(new Database(d).problems, []);
  for (const [n, l] of was) assert.deepEqual(now.get(n)!.slice(-1), l.slice(-1), n);
  assert.deepEqual(now.get("Hong Kong Junior Challenge Shield")!.filter(r => r[0] === 1999).map(r => r[1]), ["Kitchee Sports Club"]); assert.ok(now.get("Hong Kong Junior Challenge Shield")!.length > 50);
  const again = await api.previewHistory(d, OWN, { correct: true }); assert.equal(again.added + again.corrected, 0, JSON.stringify(again.lines.slice(0, 5)));
  assert.deepEqual(api.edValidate(d).filter(c => c.level === "stop" && c.count).map(c => c.id), []); fs.rmSync(d, { recursive: true });
});
test("the ability of a player whom no database knows: club, age, games and goals, and for a young man his later clubs", () => {
  const range: [number, number] = [82, 118], e = (x: object) => estimateAbility({ age: 27, range, caps: 0, near: [], later: [], ...x });
  assert.deepEqual(e({}), { ca: 100, pa: 105 }); assert.ok(e({ near: [{ apps: 34, goals: 20 }] }).ca > 105); assert.ok(e({ near: [{ apps: 3, goals: 0 }] }).ca < 100); assert.equal(e({ near: [{ apps: 0, goals: 0 }] }).ca, 100);
  const big = [21, 22, 23, 24].map(age => ({ age, mid: 150 })), small = big.map(x => ({ ...x, mid: 70 })); assert.ok(e({ age: 18, later: big }).pa >= 150); assert.ok(e({ age: 18, later: small }).pa < 100); assert.ok(e({ age: 18, later: big }).ca === e({ age: 18, later: small }).ca); assert.equal(e({ age: 30, later: big }).pa, e({ age: 30 }).pa);
  assert.ok(e({ age: 19, later: [{ age: 26, mid: 150 }] }).pa < 125);   // one season is not a career
  assert.ok(e({ line: "gk", near: [{ apps: 30, goals: 30 }] }).ca <= 104);
});
test("the Bosman databases of Summer 2002 and September 2005 have their own season", { skip: !BOSMAN }, () => {
  for (const [n, real, dates] of [["Summer 2002", 2002, 0], ["September 2005", 2005, 3], ["Summer 2004", 2004, undefined]] as [string, number, number | undefined][]) { const s = api.nxSeasonOf(path.join(BOSMAN!, n)); assert.equal(s.real, real, n); assert.equal(s.dates, dates, n); }
});
test("a start in 2002 with the database of Summer 2002: the dates stay, and they go one year for a start in 2003", { skip: !BOSMAN || !CLEAN }, () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "b46d-")), { dir } = api.nxDraftNew(root, { game: path.dirname(CLEAN!), source: path.join(BOSMAN!, "Summer 2002") }); assert.equal(api.nxSeason(dir).real, 2002);
  const born = () => { const db = new Database(dir); let t = 0, n = 0; for (let s = 0; s < db.nStaff; s++) { const y = db.sbuf.readInt16LE(db.so(s) + 18); if (y > 1901) { t += y; n++; } } return Math.round(t / n * 10) / 10; }, was = born();
  api.nxSetYear(dir, { year: 2002, move: true }); assert.equal(born(), was); assert.equal(api.nxYearInfo(dir).year, 2002); api.nxSetYear(dir, { year: 2003, move: true }); assert.ok(Math.abs(born() - was - 1) < 0.11); api.nxSetYear(dir, { year: 2001, move: true }); assert.equal(born(), was); fs.rmSync(root, { recursive: true });
});
test("the changes of the user go from the old name of the pool to the new one", { skip: !process.env.CM_POOL }, () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "b46p-")), f = path.join(d, "CM Players And Staff Pool.cmpool"), old = path.join(d, "Players And Staff Pool - My Changes.json"); fs.symlinkSync(process.env.CM_POOL!, f);
  const p = api.poolOf(f), id = 1; api.poolClose(); fs.writeFileSync(old, JSON.stringify({ v: 1, e: { "n|1": { n: 1, f: { first: "Test", second: "Person", common: "", nation: "Greece", nation2: "", dob: "1960-01-01", yob: 0, pos: 0, ca: 0, pa: 0, caps: 0, goals: 0 } } }, undo: [], redo: [] }));
  void p; void id; assert.equal(api.poolOpen(f).changes, 1); api.poolClose(); assert.ok(fs.existsSync(old)); assert.ok(fs.existsSync(path.join(d, "CM Players And Staff Pool - My Changes.json"))); fs.rmSync(d, { recursive: true });
});
