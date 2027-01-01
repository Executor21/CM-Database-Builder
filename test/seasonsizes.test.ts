// 2.0: the numbers of clubs of any season for all nations at once, own numbers in 12 more nations, together with everything else that goes into the exe; the reading of an exe knows all of it.
import test from "node:test"; import assert from "node:assert"; import * as fs from "fs"; import * as os from "os"; import * as path from "path";
import * as api from "../src/core/api"; import { readPatches, setExePatch } from "../src/core/names"; import { Database } from "../src/cm0102-core/db/database"; import { seasonSizes, freeProblem, freeSizeBytes } from "../src/cm0102-core/db/sizes";
import * as scan from "./scan";
const CLEAN = process.env.CM_CLEAN_DATA, EXE = process.env.CM_ORIGINAL_EXE, skip = !CLEAN, both = !CLEAN || !EXE;
const copy = () => { const d = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "n20-")), "Data"); fs.cpSync(CLEAN!, d, { recursive: true }); api.useNames(d); return d; }, gone = (d: string) => fs.rmSync(path.dirname(d), { recursive: true, force: true });
const clubs = (d: string, division: string) => { const db = new Database(d), i = db.comps.indexOf(division); assert.ok(i >= 0, division); let n = 0; for (let c = 0; c < db.nDom; c++) if (db.cbuf.readInt32LE(c * 581 + 87) === i) n++; return n; };
const stops = (d: string) => api.edValidate(d).filter(c => c.level === "stop" && c.count).map(c => c.id);
const sizes = (d: string, l: api.SizeArgs[]) => { api.useNames(d); return api.logged(d, "sizesApply", "x", [d, l], () => api.sizesApply(d, l)); };
const look = (b: Uint8Array) => scan.scan(b, new Uint8Array(fs.readFileSync(EXE!))) as { unknownBytes: number; explained: { label: string }[] };
const made = (d: string) => { api.makeExe(d, "Test.exe", EXE!); return look(new Uint8Array(fs.readFileSync(path.join(d, "..", "Test.exe")))); };
const ALL = ["England", "Greece", "Spain", "Portugal", "Italy", "Germany", "Croatia", "Russia", "France", "Holland", "Belgium", "Scotland", "Sweden", "Denmark", "Turkey"];
const season = (y: number): api.SizeArgs[] => ALL.filter(p => seasonSizes(p, y)).map(place => ({ place, on: true, season: y, sizes: seasonSizes(place, y)! }));

for (const y of [1975, 1987, 1991]) test(`the sizes of ${y} in every nation: checks, exe, points, Undo`, { skip: both }, async () => {
  const d = copy(); try {
    const s0 = stops(d); await sizes(d, season(y)); assert.deepEqual(stops(d).filter(x => !s0.includes(x)), []); const w = readPatches(d).filter(p => p.id.startsWith("free-size:")); assert.ok(w.length > 8); assert.ok(w.every(p => (p as any).season === y));
    for (const p of w) for (const [k, n] of Object.entries(p.sizes!)) assert.equal(clubs(d, k), n, k); assert.equal(api.sizeChoices(d).find(c => c.place === "Spain")!.free!.season, y);
    let s = made(d); assert.equal(s.unknownBytes, 0); assert.equal(s.explained.filter(x => /of the user/.test(x.label)).length, w.length);
    const pts = api.pointsChoices(d); assert.deepEqual(pts.filter(c => c.why).map(c => c.division + c.why), []); api.pointsApply(d, pts.map(c => ({ key: c.key, win: 2 }))); s = made(d); assert.equal(s.unknownBytes, 0); assert.equal(s.explained.filter(x => /^Two points/.test(x.label)).length, pts.length);
    api.undo(d); assert.equal(readPatches(d).filter(p => p.id.startsWith("free-size:")).length, 0); assert.equal(clubs(d, "Italian Serie A"), 18);
  } finally { gone(d); }
});
test("points chosen first follow own numbers with other meetings of the clubs", { skip: both }, async () => {
  const d = copy(); try {
    const keys = ["ScoFirst", "ScoSecond", "ScoThird", "NirPrm", "NirFirst", "DenPrm", "JapJ2", "CroA1"]; api.pointsApply(d, keys.map(key => ({ key, win: 2 })));
    await sizes(d, [{ place: "Scotland", on: true, sizes: { "Scottish First Division": 14, "Scottish Second Division": 12, "Scottish Third Division": 12 } }, { place: "Northern Ireland", on: true, sizes: { "Northern Irish League Premier Division": 14, "Northern Irish League First Division": 12 } }, { place: "Denmark", on: true, sizes: { "Danish Premier Division": 16 } }, { place: "Japan", on: true, sizes: { "Japanese J-League 2": 18 } }, { place: "Croatia", on: true, sizes: { "Croatian First Division": 16 } }]);
    const now = api.pointsChoices(d); for (const k of keys) { const c = now.find(x => x.key === k)!; assert.equal(c.why, "", k); assert.equal(c.win, 2, k); } assert.equal(made(d).unknownBytes, 0);
  } finally { gone(d); }
});
test("the Scottish League Cup belongs to own numbers of Scotland, and one chosen before goes back", { skip: both }, async () => {
  const d = copy(); try {
    const c = api.cupsChoices(d).find(x => x.key === "ScoLgeCup")!; assert.equal(c.why, ""); api.cupsApply(d, [{ key: c.key, state: { money: c.shapes[0].rounds.map(() => [1000, 500] as [number, number]) } }]);
    const r: any = await sizes(d, [{ place: "Scotland", on: true, sizes: { "Scottish First Division": 12 } }]); assert.equal(r.dropped.length, 1); assert.match(api.cupsChoices(d).find(x => x.key === "ScoLgeCup")!.why, /League Sizes/); assert.equal(made(d).unknownBytes, 0);
    await sizes(d, [{ place: "Scotland", on: false }]); assert.equal(api.cupsChoices(d).find(x => x.key === "ScoLgeCup")!.why, "");
  } finally { gone(d); }
});
test("Patches: every number of clubs of the new nations has its name", { skip: !EXE }, () => {
  const orig = fs.readFileSync(EXE!), one = (place: string, s: Record<string, number>) => { if (freeProblem(place, s)) return 0; const l = freeSizeBytes(place, s); if (!l.length) return 0; const b = Buffer.from(orig); for (const x of l) b.write(x.new, x.at, "hex"); const r = look(b); assert.equal(r.unknownBytes, 0, `${place} ${Object.values(s)}`); assert.equal(r.explained.length, 1); assert.match(r.explained[0].label, new RegExp(`user: ${place} ${Object.values(s).join(", ")}`)); return 1; };
  let n = 0; for (const p of ALL) for (let y = 1965; y <= 2000; y += 5) { const s = seasonSizes(p, y); if (s) n += one(p, s); }
  for (let a = 8; a <= 24; a += 3) { n += one("Northern Ireland", { "Northern Irish League Premier Division": a, "Northern Irish League First Division": 16 }); n += one("Japan", { "Japanese J-League 2": a }); n += one("France", { "French First Division": a, "French Second Division": 18 }); n += one("Belgium", { "Belgian First Division": 18, "Belgian Second Division": a }); }
  assert.ok(n > 50, String(n));
});
