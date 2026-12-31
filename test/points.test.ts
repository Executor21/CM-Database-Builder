// Points for a win: every league with two and three points, on the original game, on the seasons of the Time Machine and together with sizes and promotion
import test from "node:test"; import assert from "node:assert/strict"; import * as fs from "fs"; import * as os from "os"; import * as path from "path";
import * as api from "../src/core/api"; import { readPatches, setExePatch } from "../src/core/names"; import { placePatch, placeOn } from "../src/cm0102-core/db/comps"; import comps from "../src/cm0102-core/db/compsdata.json"; import data from "../src/core/pointsdata.json";
const CLEAN = process.env.CM_CLEAN_DATA, EXE = process.env.CM_ORIGINAL_EXE, skip = !CLEAN, D = data as any;
const copy = () => { const d = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "b31-")), "Data"); fs.cpSync(CLEAN!, d, { recursive: true }); api.useNames(d); return d; };
const small = () => { const d = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "b31-")), "Data"); fs.mkdirSync(d); return d; };
const exeOf = (d: string) => { const b = Buffer.from(fs.readFileSync(EXE!)); for (const p of readPatches(d)) for (const x of p.bytes) { assert.equal(b.toString("hex", x.at, x.at + x.old.length / 2), x.old, `${p.id} ${x.at.toString(16)}`); Buffer.from(x.new, "hex").copy(b, x.at); } return b; };
const once = (d: string) => { const s = new Set<number>(); for (const p of readPatches(d)) for (const x of p.bytes) for (let i = 0; i < x.new.length / 2; i++) { assert.ok(!s.has(x.at + i), p.id); s.add(x.at + i); } };
/** the exe has one of the forms of the league with these points */
const has = (b: Buffer, key: string, win: number) => D[key].code.some((c: string[]) => { const x = c[win === 3 ? 0 : 1]; return b.toString("hex", D[key].at, D[key].at + x.length / 2) === x; });
test("points: the data belong to the original exe, and the two forms are never the same", { skip: skip || !EXE }, () => { const b = fs.readFileSync(EXE!); assert.ok(Object.keys(D).length >= 69); for (const k of Object.keys(D)) { assert.ok(has(b, k, 3), k); for (const [x, y] of D[k].code) { assert.equal(x.length, y.length); assert.notEqual(x, y); } } });
test("points: every league gets two points and three again, Undo, Make Game Exe", { skip: skip || !EXE }, async () => {
  const d = copy(), l = api.pointsChoices(d); assert.equal(l.length, Object.keys(D).length); assert.ok(l.every(c => !c.why && c.win === 3)); assert.ok(l.some(c => c.nation === "Greece" && c.division === "Greek National A Division"));
  await api.logged(d, "pointsApply", "x", [], () => api.pointsApply(d, l.map(c => ({ key: c.key, win: 2 as const })))); assert.ok(api.pointsChoices(d).every(c => c.win === 2)); once(d); const b = exeOf(d); for (const k of Object.keys(D)) assert.ok(has(b, k, 2), k);
  api.makeExe(d, "Test.exe", EXE!); assert.ok(!api.namesStatus(d).pending); const e = fs.readFileSync(path.join(d, "..", "Test.exe")); for (const k of Object.keys(D)) assert.ok(has(e, k, 2), k);
  await api.logged(d, "pointsApply", "x", [], () => api.pointsApply(d, l.map(c => ({ key: c.key, win: 3 as const })))); assert.equal(readPatches(d).filter(p => p.id.startsWith("points:")).length, 0); assert.ok(exeOf(d).equals(fs.readFileSync(EXE!)));
  api.undo(d); assert.ok(api.pointsChoices(d).every(c => c.win === 2)); assert.throws(() => api.pointsApply(d, [{ key: "nothing", win: 2 }]), /cannot change/);
});
test("points: with every rule of Promotion And Relegation, before and after it", { skip: skip || !EXE }, () => {
  const d = copy();
  for (const [place, p] of Object.entries((comps as any).places) as [string, any][]) p.options.forEach((_: any, o: number) => { const keys = Object.keys(D).filter(k => D[k].slot === place);
    for (const first of [true, false]) { for (const x of readPatches(d)) setExePatch(d, x.id, null); const pts = () => api.pointsApply(d, keys.map(k => ({ key: k, win: 2 as const })));
      if (first) { pts(); api.placesApply(d, [{ place, option: o }]); } else { api.placesApply(d, [{ place, option: o }]); pts(); }
      const now = new Map(api.pointsChoices(d).map(c => [c.key, c])); for (const k of keys) assert.equal(now.get(k)!.win, 2, `${place} ${o} ${k} ${first}`); assert.equal(placeOn(place, readPatches(d) as any), o, `${place} ${o} ${first}`); once(d); const b = exeOf(d); for (const k of keys) assert.ok(has(b, k, 2), k); assert.ok(placePatch(place, o)); } });
});
for (const y of [1965, 1966, 1967, 1968, 1969, 1970, 1971, 1972, 1973, 1974, 1975, 1976, 1977, 1978, 1979, 1980, 1981, 1982, 1983, 1984, 1985, 1986, 1987, 1988, 1989, 1990, 1991, 1992, 1993, 1994, 1995, 1996, 1997, 1998, 1999, 2000]) test(`points: every league of ${y} can change both ways`, { skip: skip || !EXE }, () => {
  const s = JSON.parse(fs.readFileSync(path.join(__dirname, `../src/core/seasons/${y}.json`), "utf8")), d = copy(); let n = 0; const put = (id: string, bytes: any[]) => bytes.length && setExePatch(d, `time-machine:${id}`, { id: `time-machine:${id}`, note: "x", bytes });
  put("leagues", s.era?.bytes ?? []); put("sizes", (s.extraSizes ?? []).flatMap((x: any) => x.bytes)); put("points", Object.values(s.patches).flat() as any[]); put("start-year", s.startYear);
  const l = api.pointsChoices(d), ok = l.filter(c => !c.why); for (const c of l) if (c.why) { assert.equal(c.key, "DenSecond", c.key); assert.ok(y < 1980, String(y)); }
  if (y <= 1993) assert.equal(l.find(c => c.key === "ItaSerA")!.win, 2); assert.equal(l.find(c => c.key === "EngPrm")!.win, y >= 1981 ? 3 : 2);
  for (const win of [3, 2] as const) { api.pointsApply(d, ok.map(c => ({ key: c.key, win }))); assert.ok(api.pointsChoices(d).filter(c => !c.why).every(c => c.win === win)); once(d); const b = exeOf(d); for (const c of ok) { assert.ok(has(b, c.key, win), c.key); n++; } } assert.equal(n, ok.length * 2);

});
