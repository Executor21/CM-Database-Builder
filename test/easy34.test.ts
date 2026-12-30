// 3.4: Copy The Game, what the first page knows about the folder, and a Greek text for everything that the guide says.
import { test } from "node:test"; import assert from "node:assert/strict"; import * as fs from "fs"; import * as os from "os"; import * as path from "path"; import * as vm from "vm";
import { copyGame, gameFolder } from "../src/core/copygame";
import { EXE_FILE } from "../src/core/names";
function game(data = "Data"): string {
  const g = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cm34-")), "Game"), d = path.join(g, data);
  fs.mkdirSync(path.join(d, "cm0102db_backup", "1"), { recursive: true }); fs.mkdirSync(path.join(g, "Pictures", "Empty"), { recursive: true });
  fs.writeFileSync(path.join(g, "cm0102.exe"), Buffer.alloc(6e6, 7)); fs.writeFileSync(path.join(g, "game.cfg"), "C:\\old"); fs.writeFileSync(path.join(g, "one.sav"), "s");
  fs.writeFileSync(path.join(d, "club.dat"), "clubs"); fs.chmodSync(path.join(d, "club.dat"), 0o444); fs.writeFileSync(path.join(d, "cm0102db_backup", "1", "club.dat"), "old");
  fs.writeFileSync(path.join(d, EXE_FILE), JSON.stringify({ exe: "My Game.exe", base: path.join(g, "cm0102.exe"), made: null })); return d;
}
test("3.4: Copy The Game copies the game without saved games, backups and game.cfg", () => {
  const d = game(), out = path.join(path.dirname(path.dirname(d)), "Copy"), r = copyGame(d, out);
  assert.equal(r.dir, path.join(out, "Data")); assert.equal(r.files, 3); assert.equal(r.saves, 1);
  assert.deepEqual(fs.readdirSync(out).sort(), ["Data", "Pictures", "cm0102.exe"]); assert.ok(fs.existsSync(path.join(out, "Pictures", "Empty")));
  assert.deepEqual(fs.readdirSync(r.dir).sort(), [EXE_FILE, "club.dat"].sort()); assert.ok(fs.statSync(path.join(r.dir, "club.dat")).mode & 0o200, "a read-only file can be written in the copy");
  assert.equal(JSON.parse(fs.readFileSync(path.join(r.dir, EXE_FILE), "utf8")).base, path.join(out, "cm0102.exe"));
  assert.ok(fs.existsSync(path.join(path.dirname(d), "one.sav")), "the first game keeps everything");
  assert.throws(() => copyGame(d, out), /not empty/); assert.equal(fs.readdirSync(out).length, 3);
  assert.throws(() => copyGame(d, path.join(path.dirname(d), "In")), /inside the game folder/);
});
test("3.4: the kinds of folders", () => {
  assert.equal(gameFolder(game()), "ready"); assert.equal(gameFolder(game("Data 1980")), "name");
  const none = game(); fs.rmSync(path.join(path.dirname(none), "cm0102.exe")); assert.equal(gameFolder(none), "none"); assert.throws(() => copyGame(none, path.join(os.tmpdir(), "cm34-none")), /not inside a game folder/);
  const b = game(); fs.writeFileSync(path.join(path.dirname(b), "schema.json"), "{}"); assert.equal(gameFolder(b), "bosman");
});
test("3.4: every text of the guide is Greek too", () => {
  const w: any = { UI: { T: (s: string) => s, h: () => ({}), $: () => null }, APP: { st: {}, acts: {}, store: {}, norm: (s: string) => s } }, box = vm.createContext({ window: w, document: { addEventListener() { /* no window here */ } } });
  for (const f of ["lang_el.js", "lang_new_el.js", "guide.js"]) vm.runInContext(fs.readFileSync("src/renderer/" + f, "utf8"), box);
  assert.equal(w.UI.guideTexts().filter((t: string) => !(t in w.LANG_EL)).join(" | "), ""); assert.ok(w.UI.guideTexts().length > 100);
});
