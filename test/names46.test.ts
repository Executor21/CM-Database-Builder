// 4.6: people with one name. The game shows "second, first" without a common name, so a missing first name must never be written as "?".
import test from "node:test"; import assert from "node:assert"; import * as fs from "fs"; import * as os from "os"; import * as path from "path";
import * as api from "../src/core/api"; import { Database } from "../src/cm0102-core/db/database"; import * as S from "../src/cm0102-core/db/schema"; import { questionNames, writeNames } from "../src/cm0102-core/db/loadchecks";
const CLEAN = process.env.CM_CLEAN_DATA, POOL = process.env.CM_POOL, skip = !CLEAN, tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nm18-"));
const copy = (n: string) => { const d = path.join(tmp, n, "Data"); fs.cpSync(CLEAN!, d, { recursive: true }); api.useNames(d); return d; };
const names = (db: Database, s: number) => (["first", "second", "common"] as const).map((k, i) => { const v = db.sbuf.readInt32LE(db.so(s) + [S.S_FIRST, S.S_SECOND, S.S_COMMON][i]); return v < 0 ? "" : db.nameText(k, v); });
test("a ? in place of a name is found and repaired, the rest stays", { skip }, () => {
  const d = copy("fix"); let db = new Database(d); const o = db.so(500), before = names(db, 501), greek = db.nations.indexOf("Greece"); assert.equal(questionNames(db).length, 0);
  db.sbuf.writeInt32LE(db.getName("first", "?", greek), o + S.S_FIRST); db.sbuf.writeInt32LE(db.getName("second", "Davlakos", greek), o + S.S_SECOND); db.sbuf.writeInt32LE(-1, o + S.S_COMMON); db.dirty.add("staff.dat"); db.save();
  assert.equal(api.edValidate(d).find(c => c.id === "names_question")!.count, 1);
  const r = api.edValidateFix(d, ["names_question"]); assert.equal(r.done.names_question, 1); assert.equal(r.checks.find(c => c.id === "names_question")!.count, 0);
  db = new Database(d); assert.deepEqual(names(db, 500), ["", "Davlakos", "Davlakos"]); assert.equal(db.fullName(500), "Davlakos"); assert.deepEqual(names(db, 501), before);
  const i = db.nameList.first.indexOf("?"); assert.equal(db.names.first.readInt32LE(i * S.NAME_SIZE + 55), -1, "no new player is called ?");
});
test("every way to lack a name", { skip }, () => {
  const db = new Database(copy("ways")), g = db.nations.indexOf("Greece"), of = (first: string, second: string, common: string) => { writeNames(db, db.sbuf, db.so(500), { first, second, common }, g); return names(db, 500); };
  assert.deepEqual(of("", "Davlakos", ""), ["", "Davlakos", "Davlakos"]); assert.deepEqual(of("Mimis", "Domazos", ""), ["Mimis", "Domazos", ""]); assert.deepEqual(of("", "", "Pelé"), ["", "Pelé", "Pelé"]);
  assert.deepEqual(of("Zico", "", ""), ["", "Zico", "Zico"].map((x, i) => (i ? x : "Zico"))); assert.deepEqual(of("?", "Davlakos", "Taki"), ["", "Davlakos", "Taki"]);
});
test("Time Machine 1972-73: nobody of the pool has a ?", { skip: skip || !POOL }, () => {
  const d = copy("1972"); api.timeMachineApply(d, { year: 1972, pool: POOL! } as any); const db = new Database(d); assert.equal(questionNames(db).length, 0);
  assert.ok(Array.from({ length: db.nStaff }, (_, s) => db.fullName(s)).includes("Davlakos"));
});
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
