// 4.4: Check And Fix for any open database (not only a draft of Create A Game), and the texts of the new pages.
import test from "node:test"; import assert from "node:assert"; import * as fs from "fs"; import * as os from "os"; import * as path from "path"; import * as vm from "vm"; import * as api from "../src/core/api";
const DATA = process.env.CM_DATA ?? "", tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fx-"));
const all = (d: string) => Object.fromEntries(fs.readdirSync(d).filter(f => /\.(dat|cfg)$/i.test(f)).map(f => [f, fs.readFileSync(path.join(d, f)).toString("latin1")]));
test("an open database is completed from the game that was chosen, in one step of Undo", { skip: !DATA }, async () => {
  const d = path.join(tmp, "Data"); fs.mkdirSync(d); for (const f of fs.readdirSync(DATA)) if (/\.(dat|cfg)$/i.test(f)) fs.copyFileSync(path.join(DATA, f), path.join(d, f));
  const c = path.join(d, "club_comp.dat"), b = fs.readFileSync(c), i = b.indexOf("Brazilian National First Division"); assert.ok(i > 0); b.write("Zz", i, "latin1"); fs.writeFileSync(c, b); const was = all(d);
  const no = api.nxProblems(d); assert.equal(no.needsGame, true); assert.equal(no.problems.find(p => p.id === "game_keys")!.recommended, "hand");
  assert.ok(!api.nxProblems(d, { game: d }).problems.some(p => p.options.some(o => o.id === "complete")), "the database does not complete itself");
  const p = api.nxProblems(d, { game: DATA }); assert.equal(p.needsGame, false); assert.equal(p.problems.find(x => x.id === "game_keys")!.recommended, "complete");
  const picks = Object.fromEntries(p.problems.map(x => [x.id, x.recommended])); const r = await api.logged(d, "nxSolve", "", [d], () => api.nxSolve(d, { picks, game: DATA, all: true })); assert.deepEqual(r.left, []);
  await api.undo(d); const now = all(d); for (const f of Object.keys(was)) assert.ok(now[f] === was[f], f);
});
test("every way out and every text of the page has its Greek", () => {
  const box: any = { window: {} }; vm.createContext(box); for (const f of ["lang_el.js", "lang_new_el.js"]) vm.runInContext(fs.readFileSync("src/renderer/" + f, "utf8"), box); const el = box.window.LANG_EL;
  const page = fs.readFileSync("src/renderer/fix.js", "utf8"), core = fs.readFileSync("src/core/solve.ts", "utf8");
  for (const m of [...page.matchAll(/\bT\("((?:[^"\\]|\\.)*)"/g), ...page.matchAll(/\bbtn\("([^"]+)"/g), ...core.matchAll(/label: "([^"]+)"/g)]) assert.ok(el[m[1]], m[1]);
});
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
