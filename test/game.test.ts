import test from "node:test"; import assert from "node:assert"; import * as fs from "fs"; import * as os from "os"; import * as path from "path";
import * as api from "../src/core/api"; import { useNames } from "../src/core/names";
const DATA = process.env.CM_DATA!, opt = { skip: !DATA }, tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nxt-"));
const W = (dir: string, fn: string, ...a: any[]) => api.logged(dir, fn, "", [dir, ...a], () => (api as any)[fn](dir, ...a)) as any;
let draft = "", out = path.join(tmp, "New Game");
test("draft from a game folder; the game is not touched", opt, () => { const g = path.dirname(DATA), before = fs.readdirSync(DATA).length; assert.equal(api.nxGameCheck(g).why, ""); assert.match(api.nxGameCheck(tmp).why, /no Data folder/); draft = api.nxDraftNew(path.join(tmp, "Drafts"), { game: g }).dir; assert.equal(fs.readdirSync(DATA).length, before); assert.equal(api.nxDrafts(path.join(tmp, "Drafts")).length, 1); });
test("start year with the dates, undo", opt, async () => { const born = () => JSON.stringify(api.edGet(draft, 100)).match(/\d{4}-\d\d-\d\d/)![0]; const a = born(); await W(draft, "nxSetYear", { year: 1995, move: true }); assert.equal(Number(String(a).slice(0, 4)) - 6, Number(String(born()).slice(0, 4))); assert.equal(api.nxYearInfo(draft).year, 1995); await W(draft, "nxSetYear", { year: 1998, move: true }); assert.equal(Number(String(a).slice(0, 4)) - 3, Number(String(born()).slice(0, 4))); api.undo(draft); api.undo(draft); assert.equal(born(), a); assert.equal(api.nxYearInfo(draft).year, 2001); await W(draft, "nxSetYear", { year: 1998, move: true }); });
test("dry run leaves nothing, build gives a game", opt, () => { const n = fs.readdirSync(os.tmpdir()).filter(f => /^(cm-database-builder|nx-|cm0102)/i.test(f)).length, d = api.nxBuild(draft, { out: "", exe: "My Game.exe", dry: true }); assert.ok(d.dry && d.people > 1000); assert.equal(fs.readdirSync(os.tmpdir()).filter(f => /^(cm-database-builder|nx-|cm0102)/i.test(f)).length, n); const r = api.nxBuild(draft, { out, exe: "My Game.exe" }); assert.ok(fs.existsSync(path.join(out, "My Game.exe")) && !fs.existsSync(out + ".new-part")); assert.equal(api.nxGameExe(r.dir).year, 1998); assert.equal(api.namesStatus(r.dir).pending, false); assert.throws(() => api.nxBuild(draft, { out, exe: "x.exe" }), /not empty/); console.log(r.changes, r.files); });
test("patches go in and stay when the exe is made again", opt, async () => {
  const dir = path.join(out, "Data"), l = api.nxPatchList(dir), s = l.list.filter(p => p.suggested).map(p => p.id); assert.ok(s.length > 8, String(s.length)); const r = api.nxPatchApply(dir, s); assert.deepEqual(r.left, []); console.log(l.list.length, l.hidden, r.put.length);
  await W(dir, "renameKey", "nation", "Cyprus", "Kypros").catch(async () => { await W(dir, "nxSetYear", { year: 1999, move: true }); }); useNames(dir);
  const m = api.nxMakeExe(dir); assert.deepEqual(m.lost, []); assert.ok(m.carried.length >= r.put.length, m.carried.join()); const on = new Set(api.nxPatchList(dir).list.filter(p => p.on).map(p => p.id)); for (const id of s) assert.ok(on.has(id), id); assert.equal(api.namesStatus(dir).pending, false);
});
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test("a draft of a game whose exe has another start year begins in that year", opt, () => {
  for (const [year, shift] of [[1997, false], [2010, true]] as [number, boolean][]) {
    const g = path.join(tmp, "y" + year), S = require(path.resolve("src/cm0102-core/exe/core/startyear")); fs.mkdirSync(g); fs.cpSync(DATA, path.join(g, "Data"), { recursive: true });
    const o = fs.readFileSync(path.join(path.dirname(DATA), "cm0102.exe")); fs.writeFileSync(path.join(g, "cm0102.exe.bak"), o); fs.writeFileSync(path.join(g, "cm0102.exe"), S.setStartYear(new Uint8Array(o), year, { titles: true, dateShift: shift }).bytes);
    const d = api.nxDraftNew(path.join(tmp, "dy" + year), { game: g }).dir; assert.equal(api.nxYearInfo(d).year, year);
    const same = fs.readFileSync(path.join(d, "staff.dat")).equals(fs.readFileSync(path.join(DATA, "staff.dat"))); assert.equal(same, !shift);
  }
});
