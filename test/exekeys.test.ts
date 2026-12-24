import { test } from "node:test";
import * as assert from "node:assert";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { renameExeKeys } from "../src/core/exekeys";
import { gameExesNear, exeKeyNames } from "../src/cm0102-core/db/gameexe";
import { KEY_SITES } from "../src/cm0102-core/db/keysites";
import { KEY_SLOTS } from "../src/cm0102-core/db/gamekeys";

const EXE = process.env.CM_ORIGINAL_EXE;
test("rename Finland in the exe", { skip: !EXE }, () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "cmx-")), out = path.join(d, "cm0102.exe");
  const r = renameExeKeys(EXE!, out, [{ from: "Finland", to: "Testland" }]);
  assert.ok(r.changed > 0);
  const e = gameExesNear(d).find(x => x.file === out || x.file.endsWith("cm0102.exe"));
  assert.ok(e);
  const per = exeKeyNames(e!, KEY_SLOTS as [string, string[]][], KEY_SITES);
  assert.ok(per);
  const i = (KEY_SLOTS as [string, string[]][]).findIndex(([, n]) => n.includes("Finland"));
  assert.deepStrictEqual(per![i], ["testland"]);
});
