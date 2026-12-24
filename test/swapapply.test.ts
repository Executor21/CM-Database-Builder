// A swap, a rename after it, the exe with both, Undo and Redo: the way the window does it.
import test from "node:test"; import assert from "node:assert"; import * as fs from "fs"; import * as os from "os"; import * as path from "path";
import * as api from "../src/core/api";
import { readNames, readPatches } from "../src/core/names";
const CLEAN = process.env.CM_CLEAN_DATA, EXE = process.env.CM_ORIGINAL_EXE;
test("a nation swap keeps its names and patch, goes into one exe with other renames, and is undone", { skip: !CLEAN || !EXE }, async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "swapapply-")), dir = path.join(root, "Data"); fs.cpSync(CLEAN!, dir, { recursive: true });
  const club = fs.readFileSync(path.join(dir, "club.dat")), stops = (d: string) => api.edValidate(d).filter(c => c.level === "stop" && c.count > 0).map(c => c.id + ":" + c.examples[0]);
  assert.deepEqual(stops(dir), []);
  const a = { slot: "Denmark", nation: "Israel" }, p = api.previewNationSwap(dir, a);
  await api.logged(dir, "swapApply", "Denmark > Israel", [dir, a], () => api.swapApply(dir, a));
  assert.equal(readPatches(dir).length, 1); assert.ok(readNames(dir).length >= p.renames.filter(r => r.from !== r.to).length);
  api.useNames(dir); assert.deepEqual(stops(dir), []);
  assert.equal(api.swapChoices(dir).nations.find(x => x.nation === "Israel")?.place, "Denmark");
  // a competition of the swap gets another name: the exe looks for the last one
  const top = p.sides[0].divisions[0].name, comp = api.edCompList(dir, "club", top).find((c: any) => c.name === top)!;
  await api.logged(dir, "renameKey", "", [], () => api.renameKey(dir, { kind: "comp", compKind: "club", id: comp.comp_id, from: top, to: "Tasos League" }));
  api.useNames(dir); assert.deepEqual(stops(dir), []);
  const e = api.makeExe(dir, "Swap Test.exe", EXE); assert.ok(e.changed > 0); assert.equal(api.namesStatus(dir).pending, false);
  const made = fs.readFileSync(e.file), orig = fs.readFileSync(EXE!);
  for (const b of readPatches(dir)[0].bytes) { assert.equal(orig.subarray(b.at, b.at + b.old.length / 2).toString("hex"), b.old.toLowerCase()); assert.equal(made.subarray(b.at, b.at + b.new.length / 2).toString("hex"), b.new.toLowerCase()); }
  api.useNames(dir); assert.deepEqual(stops(dir), []);
  api.undo(dir); api.undo(dir); assert.ok(fs.readFileSync(path.join(dir, "club.dat")).equals(club)); assert.equal(readNames(dir).length, 0); assert.equal(readPatches(dir).length, 0);
  api.redo(dir); assert.equal(readPatches(dir).length, 1);
  fs.rmSync(root, { recursive: true, force: true });
});
