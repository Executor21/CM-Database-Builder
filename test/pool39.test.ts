// 3.9: CM Players And Staff Pool. A small pool file made here, so the tests need no download. CM_POOL = the real pool file, for the season test.
import test from "node:test"; import assert from "node:assert"; import * as fs from "fs"; import * as os from "os"; import * as path from "path"; import * as zlib from "zlib";
import * as api from "../src/core/api"; import { Pool, SRC } from "../src/core/pool"; import { jobInSeason, longGap } from "../src/core/poolseason"; import { lifePotential } from "../src/core/poolplayers"; import { Database } from "../src/cm0102-core/db/database";
import * as S from "../src/cm0102-core/db/schema";
const CLEAN = process.env.CM_CLEAN_DATA, POOL = process.env.CM_POOL;

interface P { first: string; second: string; born?: [number, number]; nation: number; lines: [number, number, number][] }
/** writes a pool with these people (lines: season, club, job) and no records */
function makePool(people: P[], clubs: [string, string][], doubles: [number, number, number][] = []): string {
  const texts = [""], tx = (s: string) => { let i = texts.indexOf(s); if (i < 0) { i = texts.length; texts.push(s); } return i; }, u4 = (l: number[]) => Buffer.from(Uint32Array.from(l).buffer), u2 = (l: number[]) => Buffer.from(Uint16Array.from(l).buffer), i2 = (l: number[]) => Buffer.from(Int16Array.from(l).buffer), u1 = (l: number[]) => Buffer.from(l), zero = people.map(() => 0), lines = people.flatMap(p => p.lines), start = [0]; for (const p of people) start.push(start[start.length - 1] + p.lines.length);
  const s: [string, string, Buffer][] = [["p.first", "u4", u4(people.map(p => tx(p.first)))], ["p.second", "u4", u4(people.map(p => tx(p.second)))], ["p.common", "u4", u4(zero)], ["p.year", "u2", u2(people.map(p => p.born?.[0] ?? 0))], ["p.day", "i2", i2(people.map(p => p.born?.[1] ?? -1))], ["p.yob", "u2", u2(zero)], ["p.nation", "u2", u2(people.map(p => p.nation))], ["p.pos", "u1", u1(zero)], ["p.caps", "u1", u1(zero)], ["p.goals", "u1", u1(zero)], ["p.id", "u4", u4(people.map((_, i) => 100 + i))],
    ["c.start", "u4", u4(start)], ["c.year", "u1", u1(lines.map(l => l[0] - 1900))], ["c.club", "u4", u4(lines.map(l => l[1]))], ["c.job", "u1", u1(lines.map(l => l[2]))], ["c.src", "u1", u1(lines.map(() => SRC.career))], ["c.apps", "u1", u1(lines.map(() => 10))], ["c.goals", "u1", u1(lines.map(() => 1))],
    ["r.start", "u4", u4([0, ...zero])], ...["r.year", "r.src", "r.kind", "r.ca", "r.pa", "r.npca", "r.pos"].map(n => [n, "u1", u1([])] as [string, string, Buffer]), ["r.nat1", "u2", u2([])], ["r.nat2", "u2", u2([])],
    ["t.name", "u4", u4(clubs.map(c => tx(c[0])))], ["t.short", "u4", u4(clubs.map(c => tx(c[0])))], ["t.nation", "u4", u4(clubs.map(c => tx(c[1])))], ["t.base", "u1", u1(clubs.map(() => 1))], ["t.row", "u4", u4(clubs.map(() => 0))], ["t.alias.start", "u4", u4([0, ...clubs.map(() => 0)])], ["t.alias", "u4", u4([])],
    ["n.name", "u4", u4(["", "England", "Italy"].map(tx))], ["d.a", "u4", u4(doubles.map(d => d[0]))], ["d.b", "u4", u4(doubles.map(d => d[1]))], ["d.kind", "u1", u1(doubles.map(d => d[2]))]];
  s.push(["text", "u1", Buffer.from(texts.join("\n"))]); let off = 0; const size: Record<string, number> = { u1: 1, u2: 2, i2: 2, u4: 4 }, blobs = s.map(x => zlib.deflateRawSync(x[2])), sections = s.map((x, i) => { const r = [x[0], x[1], x[2].length / size[x[1]], off, blobs[i].length]; off += blobs[i].length; return r; });
  const head = Buffer.from(JSON.stringify({ version: 1, made: "2026-12-26", people: people.length, clubs: clubs.length, lines: lines.length, records: 0, chunk: 2048, width: 150, sections, recordsAt: off, recordOffsets: [0], sources: [] })), n = Buffer.alloc(4); n.writeUInt32LE(head.length);
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "b39-")), "Small.cmpool"); fs.writeFileSync(f, Buffer.concat([Buffer.from("CMPOOL1\n"), n, head, ...blobs])); return f;
}
const CLUBS: [string, string][] = [["Leeds United", "England"], ["Milan", "Italy"], ["Juventus", "Italy"]];
const PEOPLE: P[] = [{ first: "John", second: "Test", born: [1950, 40], nation: 1, lines: [[1970, 0, 11], [1971, 0, 11], [1985, 0, 5]] }, { first: "Paolo", second: "Prova", born: [1958, 9], nation: 2, lines: [[1980, 1, 11], [1985, 2, 11]] }, { first: "John", second: "Test", nation: 1, lines: [[1972, 1, 11]] }];
const small = () => makePool(PEOPLE, CLUBS, [[0, 2, 1]]);

test("the job of a season: own line, the same club around it, a gap, player then manager", () => {
  const l = (year: number, club: string, job = 11) => ({ year, club, job, loan: false, apps: 5, src: 1 });
  const gap = [l(1980, "Milan"), l(1985, "Juventus")], at = (y: number) => jobInSeason(gap, 1958, y);
  assert.equal(at(1980)!.how, "line"); assert.deepEqual([1981, 1982, 1983, 1984].map(y => [at(y)!.club, at(y)!.how]), [["Milan", "gap"], ["Milan", "gap"], ["Juventus", "gap"], ["Juventus", "gap"]]); assert.equal(at(1979), null);
  assert.equal(jobInSeason([l(1980, "Milan"), l(1983, "Milan")], 1958, 1981)!.how, "between"); assert.equal(jobInSeason([l(1960, "Milan"), l(1985, "Juventus")], 1940, 1970), null);
  const both = [l(1970, "Leeds"), l(1985, "Leeds", 5)]; assert.equal(jobInSeason(both, 1950, 1970)!.job, 11); assert.equal(jobInSeason(both, 1950, 1985)!.job, 5); assert.equal(jobInSeason([l(1986, "Leeds"), l(1986, "Leeds", 5)], 1950, 1986)!.job, 12);
  const old = [{ ...l(1982, "Bayern"), apps: 20 }, { ...l(1983, "Bayern"), apps: 0 }, { ...l(1985, "Bayern"), apps: 0 }]; assert.equal(jobInSeason(old, 1951, 1985), null); assert.equal(jobInSeason(old, 1951, 1983)!.club, "Bayern"); assert.equal(jobInSeason(old, 1965, 1985)!.club, "Bayern");
  assert.deepEqual(longGap([l(1970, "A"), l(1990, "B")]), [1970, 1990]); assert.deepEqual(longGap(gap), [0, 0]);
});
test("one potential for the whole life, never below the best ability", () => {
  const r = (year: number, ca: number, pa: number) => { const player = Buffer.alloc(S.PL_SIZE); player.writeInt16LE(ca, S.P_CA); player.writeInt16LE(pa, S.P_PA); return { year, player, po: 0 } as any; };
  assert.ok(lifePotential([r(1984, 150, 160), r(1990, 170, 165)], 1960) >= 170);
});
test("a pool: list, person, estimates, what is not a pool", () => {
  const f = small(), i = api.poolOpen(f); assert.equal(i.people, 3); assert.equal(api.poolList(f, { text: "test" }, 0, 10).total, 2); assert.equal(api.poolList(f, { season: 1985, role: "staff" }, 0, 10).rows[0].name, "John Test");
  assert.deepEqual(api.poolPerson(f, 101).guesses.map(l => [l.year, l.club]), [[1981, "Milan"], [1982, "Milan"], [1983, "Juventus"], [1984, "Juventus"]]); assert.equal(api.poolPairs(f, 0, 10, "").total, 1); api.poolClose();
  const bad = f + ".txt"; fs.writeFileSync(bad, "something else entirely"); assert.throws(() => new Pool(bad), /not a CM Players And Staff Pool/); fs.writeFileSync(bad, fs.readFileSync(f).subarray(0, 900)); assert.throws(() => new Pool(bad));
});
test("changes: add, correct, undo, redo; they stay in their own file and find the people in a newer pool", () => {
  const f = small(), was = fs.readFileSync(f); api.poolOpen(f); const id = api.poolSave(f, null, { first: "New", second: "Man", dob: "1960-05-06", nation: "Italy", pos: 7, ca: 120, pa: 140 }, [{ year: 1984, club: "Milan [Italy]", job: 11, loan: false, apps: 0, goals: 0, src: SRC.mine }]);
  api.poolSave(f, 101, { dob: "1957-01-02" }); assert.equal(api.poolPerson(f, 101).dob, "1957-01-02"); api.poolUndo(f); assert.equal(api.poolPerson(f, 101).dob, "1958-01-10"); api.poolRedo(f); assert.equal(api.poolList(f, { mine: true }, 0, 10).total, 2);
  assert.throws(() => api.poolSave(f, null, { first: "", second: "" }), /write a name/); assert.throws(() => api.poolSave(f, id, { ca: 150, pa: 120 }), /lower/); assert.ok(fs.readFileSync(f).equals(was), "the pool file itself never changes");
  // a newer pool in another folder, one person more
  api.poolClose(); const g = makePool([{ first: "Another", second: "One", nation: 1, lines: [] }, ...PEOPLE], CLUBS), j = api.poolOpen(g, f); assert.equal(j.changes, 2); assert.equal(api.poolList(g, { text: "new man" }, 0, 10).total, 1); api.poolClose();
});
test("the same person: sure with the date, maybe without it; join, separate, two people out of one", () => {
  const f = small(); api.poolOpen(f); const q = (dob: string) => ({ first: "John", second: "Test", common: "", dob, yob: 0, nation: "England", pos: 0, caps: 0, goals: 0, ca: 0, pa: 0 });
  assert.deepEqual(api.poolSame(f, q("1950-02-10"), -1).sure.map(r => r.id), [100]); assert.equal(api.poolSame(f, q(""), -1).sure.length, 0); assert.equal(api.poolSame(f, q(""), -1).maybe.length, 2);
  api.poolJoin(f, 100, 102); assert.deepEqual(api.poolPerson(f, 100).lines.map(l => l.year).sort(), [1970, 1971, 1972, 1985]); assert.equal(api.poolList(f, { text: "test" }, 0, 10).total, 1); api.poolSplit(f, 102); assert.equal(api.poolList(f, { text: "test" }, 0, 10).total, 2);
  const two = api.poolCut(f, 100, 1985); assert.deepEqual(api.poolPerson(f, two).lines.map(l => l.year), [1985]); assert.deepEqual(api.poolPerson(f, 100).lines.map(l => l.year).sort(), [1970, 1971]); api.poolUndo(f); assert.equal(api.poolPerson(f, 100).lines.length, 3); api.poolClose();
});
test("many people from a file: new, completed, asked, mistakes", async () => {
  const f = small(), csv = path.join(path.dirname(f), "in.csv"); api.poolOpen(f);
  fs.writeFileSync(csv, "First Name,Second Name,Date Of Birth,Nation,Season,Club,Job\nPaolo,Prova,1958-01-10,Italy,1986,Juventus,Player\nFresh,Face,1961-01-01,England,1980,Leeds United,Player\nJohn,Test,,England,1973,Milan,Player\nWrong,Club,1960-01-01,England,1980,Nowhere Town,Player\n");
  const p = await api.poolImport(f, csv, {}, false); assert.equal(p.fresh, 1); assert.equal(p.complete, 1); assert.equal(p.ask.length, 1); assert.equal(p.problems.length, 1); assert.equal(api.poolInfo(f).changes, 0);
  await api.poolImport(f, csv, { [p.ask[0].key]: 102 }, true); assert.equal(api.poolPerson(f, 101).lines.length, 3); assert.equal(api.poolPerson(f, 102).lines.length, 2); assert.equal((await api.poolImport(f, csv, { [p.ask[0].key]: 102 }, false)).same >= 2, true); api.poolUndo(f); assert.equal(api.poolInfo(f).changes, 0); api.poolClose();
});
test("1984 with the pool: players, managers and staff of the season", { skip: !CLEAN || !POOL }, () => {
  const d = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "b39-")), "Data"); fs.cpSync(CLEAN!, d, { recursive: true }); api.useNames(d); const faults = new Map(api.edValidate(d).filter(c => c.count).map(c => [c.id, c])), { report: r } = api.timeMachineApply(d, { year: 1984, pool: POOL! }) as any, real = r.real!;
  for (const n of ["England", "Italy", "West Germany", "Spain", "Scotland"]) for (const x of real.divisions.filter((x: any) => x.nation === n).slice(0, 1)) for (const c of x.clubs) assert.ok(c.real + c.estimate >= 11, `${n} ${c.club} ${c.real}`);
  const eng = real.divisions.find((x: any) => x.nation === "England")!; assert.match(eng.clubs.find((c: any) => c.club === "Everton").manager, /Kendall/); const db = new Database(d), p = db.derivedProblems(); assert.equal(p.rosters, 0); assert.equal(p.nations, 0);
  for (const c of api.edValidate(d).filter(c => c.count && c.level === "stop")) assert.ok(faults.get(c.id)?.level === "stop", `${c.id} ${c.count}`);
});
