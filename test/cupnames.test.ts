// Names of the international competitions by year: the code fits the original exe and meets no other change, the names of the start year in the database, the table of the later ones in the exe
import test from "node:test"; import assert from "node:assert/strict"; import * as fs from "fs"; import * as os from "os"; import * as path from "path";
import * as api from "../src/core/api"; import { readPatches, readNames } from "../src/core/names"; import { Database } from "../src/cm0102-core/db/database"; import { CUP_ERAS, cupNameOf, CUPNAMES } from "../src/core/cupnames";
import data from "../src/core/cupnamesdata.json"; import cwc from "../src/core/cwcdata.json"; import sam from "../src/core/southamdata.json";
// @ts-ignore
import * as patcher from "../src/cm0102-core/exe/core/patcher";
// @ts-ignore
import * as builder from "../src/exe/core/builder";
const CLEAN = process.env.CM_CLEAN_DATA, EXE = process.env.CM_ORIGINAL_EXE, skip = !CLEAN || !EXE;
const copy = () => { const d = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cupnames-")), "Data"); fs.cpSync(CLEAN!, d, { recursive: true }); api.useNames(d); return d; };
const nat = (d: string) => { const b = fs.readFileSync(path.join(d, "nation_comp.dat")); return Array.from({ length: b.length / 107 }, (_, i) => b.toString("latin1", i * 107 + 4, i * 107 + 55).split("\0")[0]); };
test("cupnames: names fit their fields and are found from every name", () => {
  for (const [k, rows] of Object.entries(CUP_ERAS)) { assert.equal(rows[0][0], 0); for (const r of rows) { assert.ok(r[1].length <= 50 && r[2].length <= 25, r[1]); for (const n of [k, ...rows.map(x => x[1])]) assert.deepEqual(cupNameOf(n, r[0]), [r[1], r[2]]); } }
  assert.equal(cupNameOf("English FA Cup", 1980), null); assert.equal(cupNameOf("European Champions Cup", 1991)![0], "European Champions Cup"); assert.equal(cupNameOf("UEFA Cup", 1970)![0], "Inter-Cities Fairs Cup");
});
test("cupnames: the code belongs to the original exe, and no other change of the Builder uses the same bytes", { skip }, () => {
  const b = Buffer.from((patcher as any).expand(fs.readFileSync(EXE!))), mine = new Set<number>();
  for (const p of data.bytes) { assert.equal(b.toString("hex", p.at, p.at + p.old.length / 2), p.old, p.why); for (let i = 0; i < p.old.length / 2; i++) mine.add(p.at + i); } for (let i = 0; i < data.namesRoom; i++) { assert.ok(!mine.has(data.namesAt + i)); mine.add(data.namesAt + i); }
  const changes = JSON.parse(fs.readFileSync(path.join(__dirname, "../src/exe/data/builder-changes.json"), "utf8")); assert.equal(changes.cupnames.runs.length, data.bytes.length); delete changes.cupnames; const bad: string[] = [];
  const walk = (v: any, k: string) => { if (Array.isArray(v) && typeof v[0] === "number" && typeof v[v.length - 1] === "string" && /^([0-9a-f]{2})+$/.test(v[v.length - 1])) { for (let i = 0; i < v[v.length - 1].length / 2; i++) if (mine.has(v[0] + i)) bad.push(`${k} ${v[0] + i}`); } else if (v && typeof v === "object") for (const [x, y] of Object.entries(v)) walk(y, `${k}.${x}`); };
  walk(changes, ""); assert.deepEqual(bad.slice(0, 20), []); for (const o of [cwc, sam]) for (let i = 0; i < o.realRoom; i++) assert.ok(!mine.has(o.realAt + i));
});
const WANT: Record<number, [string[], string[], number]> = {
  1965: [["European Champions Cup", "Inter-Cities Fairs Cup", "Inter-Toto Cup", "Asian Champion Club Tournament"], ["South American Championship", "King Fahd Cup"], 9],
  1970: [["Inter-Cities Fairs Cup"], ["South American Championship"], 9],
  1987: [["European Champions Cup", "UEFA Cup", "Asian Club Championship", "African Cup Of Champions Clubs", "European Super Cup"], ["Copa America", "King Fahd Cup"], 6],
  1992: [["UEFA Champions League", "European Cup Winners Cup"], ["Copa America"], 5],
  1998: [["UEFA Champions League", "UEFA Cup Winners Cup", "UEFA Super Cup", "UEFA Intertoto Cup", "African Champions League"], ["Copa America", "Confederations Cup"], 0],
};
for (const [y, [club, nation, later]] of Object.entries(WANT)) test(`cupnames: Time Machine ${y}`, { skip }, () => {
  const d = copy(); api.timeMachineApply(d, { year: Number(y), fill: false }); const comps = new Database(d).comps, n = nat(d); for (const c of club) assert.ok(comps.includes(c), c); for (const c of nation) assert.ok(n.includes(c), c);
  const p = readPatches(d).find(x => x.id === CUPNAMES); assert.equal(!!p, later > 0); api.makeExe(d, "Test.exe", EXE!); const b = fs.readFileSync(path.join(d, "..", "Test.exe")); const labels = (builder as any).find(b).map((x: any) => x.label); assert.equal(labels.includes("Names Of The Competitions By Year (CM Database Builder)"), later > 0);
  for (const c of club) if (!["African Cup Of Champions Clubs", "UEFA Champions League", "European Champions Cup", "UEFA Cup", "European Super Cup", "European Cup Winners Cup", "Asian Club Championship", "African Champions League", "Inter-Toto Cup"].includes(c)) assert.ok(readNames(d).some(r => r.to === c), c);
  if (later) { const groups = new Set<number>(); for (let o = data.namesAt; b[o]; o += 81) groups.add(b[o]); assert.equal(groups.size, later); }
});
