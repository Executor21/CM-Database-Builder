// 3.1: Time Machine as one change of the Builder: preview, write, game exe, checks with the start year, Undo, Redo.
import test from "node:test"; import assert from "node:assert"; import * as fs from "fs"; import * as os from "os"; import * as path from "path";
import * as api from "../src/core/api"; import { readPatches, readNames } from "../src/core/names"; import { Database } from "../src/cm0102-core/db/database"; import { CONFIG } from "../src/cm0102-core/db/config";
import { placeOfNation } from "../src/cm0102-core/db/swap"; import * as S1970 from "../src/core/seasons/1970.json"; import * as S1977 from "../src/core/seasons/1977.json"; import * as S1980 from "../src/core/seasons/1980.json"; import * as S1984 from "../src/core/seasons/1984.json";
const CLEAN = process.env.CM_CLEAN_DATA, EXE = process.env.CM_ORIGINAL_EXE, skip = !CLEAN, SEASONS: Record<number, any> = { 1970: (S1970 as any).default ?? S1970, 1977: (S1977 as any).default ?? S1977, 1980: (S1980 as any).default ?? S1980, 1984: (S1984 as any).default ?? S1984 };
// the leagues of the time that every season has; Hungary had 16 clubs in 1984-85
const LEAGUES = (hungary: number) => ({ Czechoslovakia: [16, 16], "East Germany": [14, 16, 16], Hungary: [hungary, 20], Spain: [18, 20], France: [20, 20], Holland: [18, 18], Belgium: [18, 18], Portugal: [16, 18], Scotland: [10, 14, 14, 10] });
const WANT: Record<number, { sizes: Record<string, number[]>; clubs: string[]; hist: number }> = {
  1970: { sizes: { England: [22, 22, 24, 24, 20], Greece: [18, 20], Italy: [16, 20, 18, 18], "West Germany": [18, 18, 18, 18], "Soviet Union": [18, 22], Yugoslavia: [18, 18, 18], Czechoslovakia: [16, 16], "East Germany": [14, 16, 16], Hungary: [16, 18], Spain: [16, 20], France: [20, 20], Holland: [18, 16], Belgium: [16, 16], Portugal: [14, 18], Scotland: [18, 20, 16, 10] }, clubs: ["EPA Larnaca", "Bournemouth & Boscombe Athletic", "Karpaty Lvov", "Ferranti Thistle"], hist: 1972 },
  1977: { sizes: { England: [22, 22, 24, 24, 20], Greece: [18, 20], Italy: [16, 20], "West Germany": [18, 18, 18, 18], "Soviet Union": [16, 20], Yugoslavia: [18, 18, 18], ...LEAGUES(18) }, clubs: ["Nottingham Forest", "Wimbledon", "Lanerossi Vicenza"], hist: 1979 },
  1980: { sizes: { England: [22, 22, 24, 24, 20], Greece: [18, 20], Italy: [16, 20], "West Germany": [18, 18, 18, 18], "Soviet Union": [18, 24], Yugoslavia: [18, 16, 16], ...LEAGUES(18) }, clubs: ["Ipswich Town", "Kastoria"], hist: 1982 },
  1984: { sizes: { England: [22, 22, 24, 24, 22], Greece: [16, 20], Italy: [16, 20, 18, 18], "West Germany": [18, 20, 18, 18], "Soviet Union": [18, 22], Yugoslavia: [18, 18, 18], ...LEAGUES(16) }, clubs: ["Chester City", "Oxford United", "Rodos", "Hellas Verona"], hist: 1986 } };
const copy = () => { const d = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "b31-")), "Data"); fs.cpSync(CLEAN!, d, { recursive: true }); api.useNames(d); return d; };
const all = (d: string) => new Map(fs.readdirSync(d).filter(f => /\.(dat|cfg)$/i.test(f)).map(f => [f, fs.readFileSync(path.join(d, f)).toString("latin1")]));
const same = (a: Map<string, string>, b: Map<string, string>) => { for (const [f, t] of a) assert.ok(b.get(f) === t, f); };
const go = (d: string, a: { year: number; fill?: boolean }) => { api.useNames(d); return api.logged(d, "timeMachineApply", "1980-81", [d, a], () => api.timeMachineApply(d, a)); };
const found = (d: string) => new Map(api.edValidate(d).filter(c => c.count).map(c => [c.id, c]));

for (const Y of [1970, 1977, 1980, 1984]) { const SEASON = SEASONS[Y];
test(`${Y}: the data of the season fit together`, () => {
  const fits = (b: any) => { assert.equal(b.old.length, b.new.length); assert.match(b.new, /^([0-9a-f]{2})+$/); assert.ok(b.at > 0 && b.at < 0x700000); };
  Object.values(SEASON.patches).flat().forEach(fits); SEASON.startYear.forEach(fits); SEASON.era.bytes.forEach(fits);
  // two changes never write the same byte
  const at = [...Object.values(SEASON.patches).flat(), ...SEASON.startYear, ...SEASON.era.bytes, ...(SEASON.extraSizes ?? []).flatMap((x: any) => x.bytes)].map((b: any) => [b.at, b.at + b.old.length / 2]).sort((a, b) => a[0] - b[0]); at.forEach((x, i) => assert.ok(!i || at[i - 1][1] <= x[0], x[0].toString(16)));
  const refs = [...SEASON.england.clubs.flat(), ...(Object.values(SEASON.deal) as any[]).flat(2)]; assert.equal(new Set(refs).size, refs.length);
  for (const r of refs) if (typeof r === "number") assert.ok(SEASON.was[r], String(r)); else assert.ok(SEASON.add.some((a: any) => "+" + a[0] === r), r);
  assert.deepEqual(SEASON.england.clubs.map((l: any[]) => l.length), WANT[Y].sizes.England);
  for (const r of SEASON.england.clubs.flat()) assert.equal(SEASON.england.last[r]?.length, 2, String(r));
  for (const l of [...SEASON.history.comps, ...SEASON.history.awards]) assert.ok(l[1] < WANT[Y].hist && l[1] > 1900);
});
test(`${Y}: the preview is what comes, no new problem, the exe has the bytes, Undo and Redo`, { skip }, async () => {
  const d = copy(), was = all(d), c0 = found(d), p = api.previewTimeMachine(d, { year: Y, fill: false }); same(was, all(d)); assert.equal(CONFIG.startYear, 2001);
  const { report: r } = await go(d, { year: Y, fill: false }), now = all(d); assert.deepEqual(r, p); assert.equal(CONFIG.startYear, Y);
  const size = (n: string) => r.divisions.filter(x => x.nation === n).map(x => x.clubs.length);
  for (const [n, l] of Object.entries(WANT[Y].sizes)) assert.deepEqual(size(n), l, n);
  for (const n of WANT[Y].clubs) assert.ok(r.divisions.some(x => x.clubs.includes(n)), n);
  for (const [n, slot] of [["Czechoslovakia", "Northern Ireland"], ["East Germany", "Denmark"], ["Hungary", "Turkey"], ["Greece", "Greece"]]) assert.equal(placeOfNation(d, n), slot, n);
  // the checks count from the season: nothing that the clean database has not, but cups between continents that began later have no winner yet (the game does not ask for one)
  const c1 = found(d); for (const [id, c] of c1) { if (id === "hist_more") { assert.ok(c.count <= 7); continue; } assert.ok(c0.has(id), id); if (id === "dob_range" || id === "hist_year") assert.ok(c.count <= c0.get(id)!.count, id); if (c.level === "stop") assert.ok(c0.get(id)!.level === "stop", id); }
  // the tournaments that the game plays itself in the first months are not in the history already
  const rowsOfCup = (dir: string, cup: string) => { const nc = fs.readFileSync(path.join(dir, "nation_comp.dat")), nh = fs.readFileSync(path.join(dir, "nation_comp_history.dat")), l: number[] = []; let id = -1; for (let o = 0; o + 107 <= nc.length; o += 107) if (nc.toString("latin1", o + 4, o + 54).split("\0")[0] === cup) id = nc.readInt32LE(o); for (let i = 0; i + 26 <= nh.length; i += 26) if (nh.readInt32LE(i + 4) === id) l.push(nh.readUInt16LE(i + 8)); return l; };
  for (const cup of ["Asian Cup", "Olympic Games"]) { assert.ok(rowsOfCup(d, cup).length > 3, cup); assert.ok(rowsOfCup(d, cup).every(y => y < Y), cup); if (Y > 1977) assert.ok(rowsOfCup(CLEAN!, cup).includes(Y), cup); }
  // no club of the League counts as one of a lower division last season, and the other way round (the FA Cup counts them)
  const db = new Database(d), eng = SEASON.england.divisions.map((n: string) => db.comps.indexOf(r.competitions.find(x => x.from === n)?.to ?? n)); assert.ok(eng.every((x: number) => x >= 0));
  for (let c = 0; c < db.nDom; c++) assert.equal(eng.includes(db.cbuf.readInt32LE(c * 581 + 87)), eng.includes(db.cbuf.readInt32LE(c * 581 + 91)), db.clubNames[c]);
  await assert.rejects(go(d, { year: Y }), /already/); same(now, all(d)); assert.match(api.timeMachineChoices(d).find(c => c.year === Y)!.why, /already/);
  if (EXE) { api.makeExe(d, "Test.exe", EXE); const b = fs.readFileSync(path.join(d, "..", "Test.exe")); for (const y of readPatches(d).filter(x => x.id.startsWith("time-machine")).flatMap(x => x.bytes)) assert.equal(b.subarray(y.at, y.at + y.new.length / 2).toString("hex"), y.new); assert.ok(!api.namesStatus(d).pending); }
  api.undo(d); same(was, all(d)); assert.equal(readPatches(d).length, 0); assert.equal(readNames(d).length, 0); assert.equal(CONFIG.startYear, 2001);
  api.redo(d); same(now, all(d)); assert.equal(CONFIG.startYear, Y);
});
}
for (const Y of [1970, 1977, 1980, 1984]) test(`${Y} with new people for clubs that have too few`, { skip }, async () => {
  const d = copy(), { report: r } = await go(d, { year: Y }), db = new Database(d); assert.match(r.notes[r.notes.length - 1], /made-up names/);
  const divs = new Set(r.divisions.map(x => db.comps.indexOf(x.name))), rows = new Set(db.clubNames.map((_, c) => c).filter(c => c < db.nDom && divs.has(db.cbuf.readInt32LE(c * 581 + 87)))), n = new Map<number, number>();
  for (let s = 0; s < db.nStaff; s++) { const o = db.so(s), c = db.sbuf.readInt32LE(o + 57); if (rows.has(c) && db.po(s) >= 0) n.set(c, (n.get(c) ?? 0) + 1); }
  for (const c of rows) assert.ok((n.get(c) ?? 0) >= 18, `${db.clubNames[c]} ${n.get(c)}`);
});
test("1977: League Sizes knows the sizes of the season, and promotion and cups change on top of it", { skip }, async () => {
  const d = copy(); await go(d, { year: 1977, fill: false }); api.useNames(d);
  const s = api.sizeChoices(d); for (const n of ["Soviet Union", "Yugoslavia"]) assert.match(s.find(x => x.nation === n)!.why, /Time Machine/, n);
  assert.ok(api.promotionChoices(d).filter(c => ["England", "Italy", "Greece"].includes(c.place)).every(c => !c.why));
  await api.logged(d, "placesApply", "x", [], () => api.placesApply(d, [{ place: "England", option: -1 }])); await api.logged(d, "cupsApply", "x", [], () => api.cupsApply(d, [{ key: "ItaCup", state: { seeded: false } }]));
  if (EXE) { api.makeExe(d, "Test.exe", EXE); assert.ok(!api.namesStatus(d).pending); }
});
