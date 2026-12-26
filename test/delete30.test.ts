// Delete City, Stadium, Club and Person: every link of the database shows the same row before and after. player_setup.cfg: what did not change stays byte for byte.
// CM_CLEAN_DATA = the Data folder of 3.9.68, CM_MORE_DATA = more Data folders (separated by ";")
import { test } from "node:test"; import assert from "node:assert/strict"; import * as fs from "fs"; import * as os from "os"; import * as path from "path";
import { deleteItem, setupLines, setupWrite } from "../src/core/build4";
import { bulkDelete } from "../src/core/bulk";
import { Database } from "../src/cm0102-core/db/database";
import { LINKS } from "../src/cm0102-core/db/links";
import * as S from "../src/cm0102-core/db/schema";
const CLEAN = process.env.CM_CLEAN_DATA, all = [CLEAN, ...(process.env.CM_MORE_DATA ?? "").split(";")].filter((x): x is string => !!x && fs.existsSync(path.join(x, "club.dat")));
const copy = (from: string) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "cmdel-")); fs.cpSync(from, d, { recursive: true }); for (const f of fs.readdirSync(d)) fs.chmodSync(path.join(d, f), 0o666); return d; };
const drop = (d: string) => { fs.rmSync(d, { recursive: true, force: true }); for (const f of fs.readdirSync(path.dirname(d))) if (f.startsWith(path.basename(d))) fs.rmSync(path.join(path.dirname(d), f), { recursive: true, force: true }); };
const read = (d: string, f: string) => { const p = path.join(d, f); return fs.existsSync(p) ? fs.readFileSync(p) : Buffer.alloc(0); };
const count = { stadium: (d: string) => read(d, "stadium.dat").length / 78, city: (d: string) => read(d, "city.dat").length / 56, club: (d: string) => (read(d, "club.dat").length + read(d, "nat_club.dat").length) / 581 };
type Kind = "stadium" | "city" | "club";
/** every link to `t`, one list for each place, a row of its own table left out */
function links(d: string, t: Kind, without: Partial<Record<string, number>> = {}): Map<string, number[]> {
  const m = new Map<string, number[]>();
  for (const p of LINKS[t]) { const b = read(d, p.file); for (const o of p.at) { const v: number[] = []; for (let i = 0; (i + 1) * p.size <= b.length; i++) if (without[p.file] !== i) v.push(b.readInt32LE(i * p.size + o)); m.set(`${p.file} +${o}`, v); } }
  if (t === "club") { const db = new Database(d), a: number[] = [], n: number[] = [], f: number[] = []; for (let s = 0; s < db.nStaff; s++) { a.push(db.sbuf.readInt32LE(db.so(s) + S.S_CLUB)); n.push(db.sbuf.readInt32LE(db.so(s) + S.S_NATION_CONTRACTED)); const q = db.prefsOff(s); if (q >= 0) for (let k = 0; k < 6; k++) f.push(db.sbuf.readInt32LE(q + 4 * k)); } m.set("staff.dat club", a); m.set("staff.dat nation contract", n); m.set("staff.dat favourite clubs", f); }
  return m;
}
const FILE = { stadium: "stadium.dat", city: "city.dat", club: "club.dat" }, KIND = { stadium: "stadia", city: "cities", club: "clubs" };
for (const from of all) for (const t of ["city", "stadium", "club"] as const) test(`${path.basename(path.dirname(from))}/${path.basename(from)}: delete a ${t}: all links follow`, () => {
  const d = copy(from), n = count[t](d), before = links(d, t);
  // a row early in the table that nothing asks us to keep, so that as many links as possible move; for a city and a stadium one that a place without a refusal uses, if there is one
  const hard = t === "stadium" ? ["club.dat +105", "nat_club.dat +105", "nation.dat +128"] : t === "city" ? ["nation.dat +122", "stadium.dat +56"] : ["club_comp_history.dat +10", "staff.dat club"];
  const used = new Set(hard.flatMap(k => before.get(k) ?? [])), soft = new Set(t === "stadium" ? before.get("club.dat +110") : t === "city" ? before.get("officials.dat +26") : []);
  const free = Array.from({ length: Math.min(n, 9000) }, (_, i) => i).filter(i => !used.has(i)), order = [...free.filter(i => soft.has(i)).slice(0, 1), ...free];
  let id = -1; for (const i of order.slice(0, 60)) { try { deleteItem(d, KIND[t], i); id = i; break; } catch (e: any) { if (!/looks up by name|euro\.cfg|is used by|is the stadium of/.test(e.message)) throw e; } }
  assert.ok(id >= 0, "nothing to delete"); assert.equal(count[t](d), n - 1);
  const want = links(from, t, { [FILE[t]]: id }), now = links(d, t), none = t === "club" ? -1 : -2;
  let moved = 0; for (const [k, v] of want) assert.deepEqual(now.get(k), v.map(x => { if (x === id) return none; if (x > id && x < n) { moved++; return x - 1; } return x; }), k);
  assert.ok(moved > 500, `${moved} links moved`); assert.deepEqual(new Database(d).problems, []); drop(d);
});
test("player_setup.cfg of every database: writing the same lines changes nothing", { skip: !all.length }, () => {
  for (const from of all) { const f = path.join(from, "player_setup.cfg"); if (!fs.existsSync(f)) continue; const d = copy(from), t = fs.readFileSync(f); setupWrite(d, setupLines(d).lines.map(l => ({ type: l.type, fields: l.fields }))); assert.ok(t.equals(fs.readFileSync(path.join(d, "player_setup.cfg"))), from); drop(d); }
});
test("player_setup.cfg: unchanged lines, comments and unknown types stay as they are", { skip: !CLEAN }, () => {
  const d = copy(CLEAN!), f = path.join(d, "player_setup.cfg"), text = fs.readFileSync(f, "latin1") + '\r\n"PRESET_TACTICS" "Arsenal" "4-4-2" 7\r\n"INJURY" "A" "" "Test" "Arsenal" "HIP_INJURY" 30\r\n'; fs.writeFileSync(f, text, "latin1");
  const get = () => setupLines(d).lines.map(l => ({ type: l.type, fields: l.fields })), now = () => fs.readFileSync(f, "latin1");
  setupWrite(d, get()); assert.equal(now(), text);
  setupWrite(d, get().map(l => l.type === "INJURY" ? { ...l, fields: l.fields.slice(0, 5) } : l)); assert.equal(now(), text);   // the form shows five fields
  const a = get(), i = a.findIndex(l => l.fields[2] === "Test"); a[i] = { type: "INJURY", fields: ["A", "", "Test", "Chelsea", "HIP_INJURY"] }; setupWrite(d, a);
  assert.equal(now(), text.replace('"Test" "Arsenal"', '"Test" "Chelsea"'));
  setupWrite(d, get().filter(l => l.fields[2] !== "Test")); assert.equal(now(), text.replace(/"INJURY" "A" "" "Test".*\r?\n/, ""));
  setupWrite(d, [...get(), { type: "INT_RETIREMENT", fields: ["New", "", "One", "Arsenal"] }]); assert.match(now(), /"INT_RETIREMENT" "New" "" "One" "Arsenal"/); assert.equal(get().length, setupLines(CLEAN!).lines.length + 2);
  assert.throws(() => setupWrite(d, [...get(), { type: "DRUGS", fields: ["x"] }]), /unknown line type/);
  // a deleted person takes only their own line
  const t0 = now(), db = new Database(d), who = setupLines(d).lines.find(l => l.type === "INJURY")!, ids = Array.from({ length: db.nStaff }, (_, s) => s).filter(s => db.fullName(s).includes(who.fields[2]) && db.fullName(s).startsWith(who.fields[0]));
  bulkDelete(d, ids); const t1 = now(); assert.ok(!t1.includes(who.raw)); assert.equal(t1.split("\n").length, t0.split("\n").filter(l => !(l.includes(`"${who.fields[0]}" "${who.fields[1]}" "${who.fields[2]}"`))).length);
  setupWrite(d, []); assert.equal(setupLines(d).lines.length, 0); assert.match(now(), /^# KEV ADDED/m); drop(d);
});
