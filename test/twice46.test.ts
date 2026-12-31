// 4.6: a second click while an action still reads the database must not open a second window on top of the first.
import { test } from "node:test";
import assert from "node:assert";
import * as fs from "fs";
import * as vm from "vm";

const line = fs.readFileSync("src/renderer/tools.js", "utf8").split(/\r?\n/).find(l => l.trim().startsWith("const guard = "))!;
const make = (fail: (e: Error) => void) => vm.runInNewContext(`${line}; guard`, { fail }) as (f: (...a: unknown[]) => unknown) => (...a: unknown[]) => Promise<unknown>;

test("4.6: two clicks run an action once, and it runs again when it is over", async () => {
  let runs = 0, open = () => { /* set below */ }; const go = make(e => { throw e; })(async v => { runs++; await new Promise<void>(r => (open = r)); return v; });
  const first = go(1983); assert.equal(await go(1983), false); assert.equal(await go(1984), false); open(); assert.equal(await first, 1983); assert.equal(runs, 1);
  const next = go(1984); open(); assert.equal(await next, 1984); assert.equal(runs, 2);
});

test("4.6: an error is shown and does not lock the action; other actions stay free", async () => {
  const said: string[] = [], guard = make(e => said.push(e.message)), a = guard(async () => { throw new Error("no"); }), b = guard(async () => "b"), c = guard(() => b());
  assert.equal(await a(), false); assert.equal(await a(), false); assert.deepEqual(said, ["no", "no"]); assert.equal(await c(), "b");
});
