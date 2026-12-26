// 3.3: new clubs, nations and competitions, and the swap of two nations: every link of the database shows the same record before and after.
// CM_CLEAN_DATA = the Data folder of 3.9.68, CM_MORE_DATA = more Data folders (separated by ";"). Links that only a database of another year has (rivals of national teams) need one of those.
import { test } from "node:test"; import assert from "node:assert/strict"; import * as fs from "fs"; import * as os from "os"; import * as path from "path";
import { addClubs, addNations } from "../src/core/build";
import { addCompetition } from "../src/core/build3";
import { Database } from "../src/cm0102-core/db/database";
import * as S from "../src/cm0102-core/db/schema";
import { NP_PLACES, PREFS_PLACES, staffPlaces, TABLES, type Place, type Target } from "../src/cm0102-core/db/links";
const all = [process.env.CM_CLEAN_DATA, ...(process.env.CM_MORE_DATA ?? "").split(";")].filter((x): x is string => !!x && fs.existsSync(path.join(x, "club.dat")));
const copy = (from: string) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "cm33-")); for (const f of fs.readdirSync(from)) if (/\.(dat|cfg)$/i.test(f)) fs.writeFileSync(path.join(d, f), fs.readFileSync(path.join(from, f))); return d; };
/** every link to `t`, one list for each place, the first `rows` rows of its table */
function links(d: string, t: Target, rows: Record<string, number>): Map<string, number[]> {
  const db = new Database(d), m = new Map<string, number[]>();
  const scan = (key: string, b: Buffer, places: Place[], size: number, start: number, n: number) => { for (const p of places) if (p.target === t) m.set(`${key} +${p.at} ${p.label}`, Array.from({ length: n }, (_, k) => b.readInt32LE(start + k * size + p.at))); };
  for (const x of TABLES) { const f = path.join(d, x.file); if (fs.existsSync(f)) { const b = fs.readFileSync(f); scan(x.file, b, x.places, x.size, 0, rows[x.file] ?? Math.floor(b.length / x.size)); } }
  scan("staff.dat", db.sbuf, staffPlaces(db.layout), db.L.size, 0, db.nStaff); scan("non_player", db.sbuf, NP_PLACES, S.NP_SIZE, db.npOff, db.nNp); if (db.layout === "v2") scan("prefs", db.sbuf, PREFS_PLACES, S.PREF_SIZE, db.pfOff, db.nPf);
  return m;
}
const TARGETS: Target[] = ["stadium", "city", "club", "nation", "comp", "award", "staff", "first_name", "second_name", "common_name"];
function same(from: string, d: string, target: Target, next: (v: number) => number, rows: Record<string, number>, skip: RegExp = /^$/): number {
  let moved = 0; for (const t of TARGETS) { const a = links(from, t, rows), b = links(d, t, rows); for (const [p, v] of a) if (!skip.test(p)) assert.deepEqual(b.get(p), t !== target ? v : v.map(x => { const y = next(x); if (y !== x) moved++; return y; }), p); } return moved;
}
for (const from of all) {
  const name = path.basename(from), a = new Database(from), n = a.nDom, N = a.nations.length, club = { "club.dat": n };
  test(`3.3: ${name}: three new clubs`, t => {
    const d = copy(from), nation = a.nations[a.nations.findIndex(x => x.trim() === "England")]; const r = addClubs(d, ["Testham One", "Testham Two", "Testham Three"].map(x => ({ name: x, nation })));
    const b = new Database(d); assert.deepEqual(r.ids.map(i => b.clubNames[i]), ["Testham One", "Testham Two", "Testham Three"]); assert.equal(b.cbuf.length, (n + 3) * 581); for (const i of r.ids) assert.equal(b.cbuf.readInt32LE(i * 581), i);
    const k = same(from, d, "club", v => v >= n ? v + 3 : v, club); t.diagnostic(`${k} links of national teams moved`); assert.ok(k > 100); fs.rmSync(d, { recursive: true, force: true });
  });
  test(`3.3: ${name}: a new nation`, t => {
    if (a.nNat !== 2 * N) { t.skip("not two teams for each nation"); return; }
    // a rival, a person and a career that point to under-21 teams (few databases have such links of their own)
    const own = copy(from), put = (f: string, o: number, v: number) => { const p = path.join(own, f), b = fs.readFileSync(p); b.writeInt32LE(v, o); fs.writeFileSync(p, b); }; put("nat_club.dat", (N + 3) * 581 + 179, n + N + 5); put("nat_club.dat", 581 + 183, n + N + 1); put("staff.dat", a.so(7) + S.S_NATION_CONTRACTED, n + N + 9); put("staff_history.dat", 10 * 17 + 10, n + N + 2);
    const d = copy(own); addNations(d, [{ name: "Testland", three: "TQX", like: a.nations.find(x => x.trim() === "Malta") }]); const b = new Database(d), top = n + N;
    const k = same(own, d, "club", v => v >= top ? v + 1 : v, { "nat_club.dat": N, "nation.dat": N }); assert.ok(k >= 3);
    // the under-21 teams behind the new senior team, with their rivals
    for (let i = 0; i < N; i++) { const x = (N + i) * 581, y = (N + 1 + i) * 581; assert.equal(b.ncbuf.readInt32LE(y), top + 1 + i); for (const o of [179, 183, 187]) { const v = fs.readFileSync(path.join(own, "nat_club.dat")).readInt32LE(x + o); assert.equal(b.ncbuf.readInt32LE(y + o), v >= top ? v + 1 : v); } }
    fs.rmSync(own, { recursive: true, force: true }); fs.rmSync(d, { recursive: true, force: true });
  });
  test(`3.3: ${name}: a new competition`, () => {
    const d = copy(from), M = a.comps.length, like = a.comps.find(x => /English/.test(x)) ?? a.comps[0]; addCompetition(d, { name: "Testham League", like, nation: a.nations.find(x => x.trim() === "England") } as any); const NC = fs.statSync(path.join(from, "nation_comp.dat")).size / 107;
    assert.ok(same(from, d, "comp", v => v >= M && v < M + NC ? v + 1 : v, { "club_comp.dat": M }) > 0); fs.rmSync(d, { recursive: true, force: true });
  });
}
