// 3.2.0: Adapt To CM0102: names the exe looks for, new rows / renames / empty clubs, written to a new folder
import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { adaptPlan, adaptApply, words, similarity } from "../src/cm0102-core/db/adapt";

const SYN = path.join(path.resolve(__dirname, ".."), "testdata");
const OLDG = process.env.CM_OLD_GAMES ?? "", OLD = path.join(OLDG, "00-01", "Data");   // the original games: CM_OLD_GAMES has 98-99, 99-00 and 00-01

test("3.2.0: names that are the same thing under another spelling are alike, others are not", () => {
  const a = (x: string, y: string) => similarity(words(x), words(y));
  assert.equal(a("Turkish Premier Division", "Turkish First Division"), 1);
  assert.ok(a("Brazilian Nat. 1st Division Player of the Year", "Brazilian 1st Division Player of the Year") >= 0.8);
  assert.ok(a("Brazilian Bahia Lower Division", "Brazilian South Lower Division") < 0.7);
});

test("3.2.0: the result never goes into the database folder or into a folder that is not empty", () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "cma-"));
  for (const f of fs.readdirSync(path.join(SYN, "v2"))) fs.copyFileSync(path.join(SYN, "v2", f), path.join(d, f));
  assert.throws(() => adaptApply(d, d, {}), /another folder/);
  const o = fs.mkdtempSync(path.join(os.tmpdir(), "cmo-")); fs.writeFileSync(path.join(o, "x"), "1");
  assert.throws(() => adaptApply(d, o, {}), /not empty/);
});

test("3.2.0: an original CM 00/01 database: every name the exe looks for is there afterwards (clubs need the CM0102 Data folder)", { skip: !fs.existsSync(OLD) }, () => {
  const plan = adaptPlan(OLD);
  assert.equal(plan.missing, 119);
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "cmr-"));
  const choices: Record<string, boolean> = {}; for (const i of plan.items) choices[i.id] = i.on;
  const r = adaptApply(OLD, out, choices, { full: true, text: false });
  assert.equal(r.added.colours, 1);
  assert.ok(r.added.awards >= 40 && r.added.comps >= 30);
  const again = adaptPlan(path.join(out, "Data"));
  assert.equal(again.missing, plan.counts.cannot);   // only the clubs that need the game's Data folder
  assert.equal(fs.readFileSync(path.join(OLD, "club_comp.dat")).length < fs.readFileSync(path.join(out, "Data", "club_comp.dat")).length, true);
  // the original is untouched: planning it again gives the same result
  assert.equal(adaptPlan(OLD).missing, 119);
});

const GAME = process.env.CM_CLEAN_DATA ?? "", OLD99 = path.join(OLDG, "99-00", "Data");
test("3.2.0: CM 99/00: missing nations are added with a senior and an under-21 team, the under-21 ids move up", { skip: !fs.existsSync(OLD99) || !fs.existsSync(GAME) }, () => {
  const plan = adaptPlan(OLD99, GAME);
  assert.equal(plan.counts.cannot, 0);
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "cmn-"));
  const choices: Record<string, boolean> = {}; for (const i of plan.items) choices[i.id] = i.on;
  const r = adaptApply(OLD99, out, choices, { gameData: GAME, full: true, text: false });
  assert.equal(r.nations, 7);
  const n0 = fs.statSync(path.join(OLD99, "nation.dat")).size / 290, n1 = fs.statSync(path.join(out, "Data", "nation.dat")).size / 290;
  assert.equal(n1, n0 + 7);
  const nc = fs.readFileSync(path.join(out, "Data", "nat_club.dat")), nDom = fs.statSync(path.join(out, "Data", "club.dat")).size / 581;
  assert.equal(nc.length / 581, 2 * n1);
  for (let i = 0; i < nc.length / 581; i++) assert.equal(nc.readInt32LE(i * 581), nDom + i);        // ids follow the club ids without gaps
  for (let i = 0; i < nc.length / 581; i++) assert.equal(nc.readInt32LE(i * 581 + 83), i % n1);       // senior and under-21 team of every nation
  assert.equal(adaptPlan(path.join(out, "Data"), GAME).missing, 0);
});

test("3.4.0: leagues of nations the database does not play are switched off in a copy of the exe", { skip: !fs.existsSync(OLD99) || !fs.existsSync(GAME) || !fs.existsSync(GAME + "/../cm0102.exe") }, () => {
  const exe = path.join(GAME, "..", "cm0102.exe"), plan = adaptPlan(OLD99, GAME);
  const off = plan.leagues.filter(l => !l.playable).map(l => l.nation);
  assert.ok(off.includes("Greece") && !off.includes("England"));
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "cme-"));
  const choices: Record<string, boolean> = {}; for (const i of plan.items) choices[i.id] = i.on;
  const r = adaptApply(OLD99, out, choices, { gameData: GAME, text: false, exe, leaguesOff: off });
  const a = fs.readFileSync(exe), b = fs.readFileSync(path.join(out, "cm0102.exe"));
  if (process.env.KEEP_EXE) fs.writeFileSync(process.env.KEEP_EXE, b);
  assert.equal(a.length, b.length);
  // switches (0x74 -> 0xeb), the jump into the cave at file offset 0x41d767 and the cave itself at 0x5660e5 - 0x1000 + 0x1000 = 0x566 0e5 (file offset = va - 0x400000)
  let sw = 0, other = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) { if (a[i] === 0x74 && b[i] === 0xeb) sw++; else if ((i >= 0x41d767 && i < 0x41d76d) || (i >= 0x5660e5 && i < 0x5660e5 + 0x200) || (i >= 0x1f0 && i < 0x200)) other++;  // (the .text virtual size in the section header grows over the cave)
           else assert.fail("unexpected change at " + i.toString(16)); }
  assert.equal(sw, 43);
  assert.ok(other > 20);
  assert.equal(b[0x41d767], 0xe9);
  const rel = b.readInt32LE(0x41d768); assert.equal(0x81d76c + rel, 0x9660e5);
  assert.equal(b[0x41d76c], 0x90); assert.equal(b[0x41d76d], a[0x41d76d]);   // the 6th byte is a nop, the next instruction is untouched
  assert.ok(r.exe && r.exe.off >= 44);
  assert.ok(r.report.some(x => /leagues hidden on the league selection screen/.test(x)));
  // the hidden ids are the ids of the new database itself (Greece is 70 in CM 99/00, 76 in the CM0102 database): a "cmp byte [ebp],id" for each in the cave
  const cave = b.subarray(0x5660e5, 0x5660e5 + 0x200), nb = fs.readFileSync(path.join(out, "Data", "nation.dat")), names = new Map<number, string>(), hidden: string[] = [];
  for (let i = 0; i < nb.length; i += 290) names.set(nb.readInt32LE(i), nb.toString("latin1", i + 4, nb.indexOf(0, i + 4)));
  for (let i = 0; i + 4 < cave.length; i++) if (cave[i] === 0x80 && cave[i + 1] === 0x7d && cave[i + 2] === 0) hidden.push(names.get(cave[i + 3]) ?? "?");
  assert.deepEqual(hidden.sort(), [...off].sort());
});
