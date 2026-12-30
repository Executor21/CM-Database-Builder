// The ways out of every problem (nxProblems, nxSolve): a damaged draft becomes a game again in one go, and one Undo takes it back.
import test from "node:test"; import assert from "node:assert"; import * as fs from "fs"; import * as os from "os"; import * as path from "path"; import * as api from "../src/core/api";
import { Database } from "../src/cm0102-core/db/database"; import * as S from "../src/cm0102-core/db/schema";
const DATA = process.env.CM_DATA!, POOL = process.env.CM_POOL ?? "", OLD = process.env.CM_OLD_GAMES ?? "", tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nxs-"));
const run = (d: string, fn: string, ...a: any[]) => api.logged(d, fn, "", [d, ...a], () => (api as any)[fn](d, ...a)) as any;
const picksOf = (l: any[]) => Object.fromEntries(l.map(p => [p.id, p.recommended])), all = (d: string) => Object.fromEntries(fs.readdirSync(d).filter(f => /\.(dat|cfg)$/i.test(f)).map(f => [f, fs.readFileSync(path.join(d, f)).toString("latin1")]));
test("a damaged draft is repaired in one go", { skip: !DATA }, async () => {
  const d = api.nxDraftNew(path.join(tmp, "a"), { game: path.dirname(DATA) }).dir, db = new Database(d), C = S.CLUB_SIZE, div = (n: string) => db.comps.findIndex(x => x === n), of = (n: string) => db.clubNames.map((_, c) => c).filter(c => c < db.nDom && db.cbuf.readInt32LE(c * C + S.C_DIV) === div(n));
  assert.equal(api.nxPreflight(d).errors.length, 0);
  for (const c of of("Greek National A Division").slice(0, 2)) db.cbuf.writeInt32LE(-1, c * C + S.C_DIV);                       // a short league
  for (const c of of("Irish Premier Division").slice(0, 3)) db.cbuf.writeInt32LE(div("Irish First Division"), c * C + S.C_DIV);  // two leagues that the game cannot build
  { const r = db.nations.indexOf("Spain"); db.nbuf.writeInt16LE(6400, r * S.NATION_SIZE + 142); }
  { const low = db.clubNames.map((_, c) => c).filter(c => c < db.nDom && db.nationName(db.cbuf.readInt32LE(c * C + S.C_NATION)) === "England" && /southern|northern/i.test(db.comps[db.cbuf.readInt32LE(c * C + S.C_DIV)] ?? "")).slice(0, 2); for (const c of low) db.cbuf.writeInt32LE(div("English Conference"), c * C + S.C_DIV); }
  { const c = of("American Major League")[0]; Buffer.from("Somebody Else\0", "latin1").copy(db.cbuf, c * C + 4); }
  db.dirty.add("club.dat"); db.dirty.add("nation.dat"); const g = Database.guard; Database.guard = undefined as any; db.save(); Database.guard = g;
  const p = api.nxProblems(d), stop = p.problems.filter(x => x.level === "stop"); console.log(p.problems.map(x => `${x.level} ${x.id} ${x.count} ${x.options.map(o => (o.id === x.recommended ? "*" : "") + o.id)}`)); assert.ok(stop.length >= 3); for (const x of p.problems) assert.ok(x.options.some(o => o.id === x.recommended), x.id);
  const was = all(d), r = await run(d, "nxSolve", { picks: picksOf(p.problems), all: true }); console.log(r); assert.deepEqual(r.left, []);
  await api.undo(d); assert.deepEqual(Object.entries(all(d)).filter(([f, b]) => was[f] !== b).map(x => x[0]), []);
});
test("the pool fills only the clubs without players", { skip: !DATA || !POOL || !OLD }, async () => {
  const d = api.nxDraftNew(path.join(tmp, "b"), { game: path.dirname(DATA), source: path.join(OLD, "98-99") }).dir, before = new Database(d), people = (db: Database) => Array.from({ length: db.nStaff }, (_, s) => `${db.fullName(s)}|${db.clubName(db.sbuf.readInt32LE(db.so(s) + S.S_CLUB))}`), was = people(before);
  const p = api.nxProblems(d, { pool: POOL }), e = p.problems.find(x => x.id === "clubs_empty")!; console.log(e.count, e.examples.slice(0, 40)); assert.equal(e.recommended, "pool");
  const r = await run(d, "nxSolve", { picks: { clubs_empty: "pool" }, pool: POOL }); assert.equal(api.nxProblems(d, { pool: POOL }).problems.find(x => x.id === "clubs_empty")?.recommended ?? "leave", "leave"); console.log(r, api.nxProblems(d).problems.map(x => `${x.level} ${x.id} ${x.count}`)); const now = new Set(people(new Database(d))); assert.equal(was.filter(x => !now.has(x)).length, 0); assert.deepEqual(r.left, p.problems.filter(x => x.level === "stop").map(x => x.title));
});
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
