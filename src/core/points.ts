// Points for a win, two or three, for every league of the game. The rule is in the game exe only (set_up_rules of each league), so a change writes no database file, only the list from which
// the game exe is made. pointsdata.json holds the code up to that rule in every form that the game, the Time Machine, League Sizes and Promotion And Relegation give it, with three and with two points
// (made and checked by genpoints.py of the Game Test Harness). A league whose code has none of these forms cannot change and says so.
import * as fs from "fs";
import * as path from "path";
import { CONFIG } from "../cm0102-core/db/config";
import { CMError, norm } from "../cm0102-core/db/binary";
import { Database } from "../cm0102-core/db/database";
import { decodeText } from "../cm0102-core/db/text";
import { readPatches, setExePatch, ExePatch } from "./names";
import data from "./pointsdata.json";

interface League { /** the nation whose place it is in the original game */ slot: string; /** its competition there */ comp: string; /** place in the file */ at: number; /** the code with three and with two points; the first pair is that of the original exe */ code: string[][] }
const D = data as Record<string, League>, ID = "points:", COMP = 107, NATION_AT = 93;
export const isPointsPatch = (id: string) => id.startsWith(ID);
export type Win = 2 | 3;
export interface PointsChoice { key: string; nation: string; division: string; /** points for a win now, 0 = not known */ win: Win | 0; /** "" = it can change */ why: string }
export interface PointsArgs { key: string; win: Win }

const hex = (s: string) => Buffer.from(s, "hex"), spread = (l: ExePatch[]) => new Map(l.flatMap(p => p.bytes.flatMap(b => [...hex(b.new)].map((v, i) => [b.at + i, v] as [number, number]))));
/** which form the code of a league has with these changes, and how many points it gives */
function formOf(l: League, have: Map<number, number>): { form: Buffer[]; win: Win } | null {
  const game = hex(l.code[0][0]);
  for (const c of l.code) { const form = c.map(hex); for (const [i, win] of [[0, 3], [1, 2]] as [number, Win][]) {
    // a form can be longer than that of the game: the bytes after the game's own form are known only when a change wrote them
    if (form[i].every((v, k) => (have.get(l.at + k) ?? game[k] ?? form[0][k]) === v)) return { form, win };
  } }
  return null;
}
class Comps {
  private rows = new Map<string, number>(); private cc: Buffer; private db: Database;
  constructor(dir: string) { this.db = new Database(dir); this.cc = fs.readFileSync(path.join(dir, "club_comp.dat")); for (let i = 0; (i + 1) * COMP <= this.cc.length; i++) { const n = norm(CONFIG.originalName("comp", decodeText(this.cc, i * COMP + 4, 51))); if (!this.rows.has(n)) this.rows.set(n, i); } }
  has(n: string) { return this.rows.has(norm(n)); }
  name(n: string) { const i = this.rows.get(norm(n)); return i === undefined ? n : decodeText(this.cc, i * COMP + 4, 51); }
  nation(n: string, or: string) { const i = this.rows.get(norm(n)), x = i === undefined ? -1 : this.cc.readInt32LE(i * COMP + NATION_AT); return x >= 0 && x < this.db.nations.length ? this.db.nationName(x) : or; }
}
export function pointsChoices(dir: string): PointsChoice[] {
  const have = spread(readPatches(dir)), w = new Comps(dir);
  return Object.entries(D).map(([key, l]) => {
    const f = formOf(l, have), why = !w.has(l.comp) ? `the database does not have the competition "${l.comp}"` : f ? "" : "Another change gave this league other code, so its points cannot change.";
    return { key, nation: w.nation(l.comp, l.slot), division: w.name(l.comp), win: f?.win ?? 0, why };
  });
}
/** Writes the points of one league over the changes that wait. Bytes that another change (a season) already writes change inside it, because no byte may come from two of them. */
function setPoints(dir: string, key: string, win: Win, name: string): boolean {
  const l = D[key]; setExePatch(dir, ID + key, null); const patches = readPatches(dir), f = formOf(l, spread(patches)); if (!f) return false; if (f.win === win) return true;
  const to = f.form[win === 3 ? 0 : 1], from = f.form[win === 3 ? 1 : 0], game = hex(l.code[0][0]), own: ExePatch["bytes"] = [], changed = new Set<ExePatch>();
  for (let k = 0; k < to.length; k++) {
    if (to[k] === from[k]) continue; const at = l.at + k, p = patches.find(x => x.bytes.some(b => b.at <= at && at < b.at + b.new.length / 2));
    if (p) { const b = p.bytes.find(x => x.at <= at && at < x.at + x.new.length / 2)!, n = hex(b.new); n[at - b.at] = to[k]; b.new = n.toString("hex"); changed.add(p); continue; }
    const last = own[own.length - 1], old = Buffer.from([game[k] ?? from[k]]).toString("hex"), neu = Buffer.from([to[k]]).toString("hex");
    if (last && last.at + last.new.length / 2 === at) { last.old += old; last.new += neu; } else own.push({ at, old, new: neu });
  }
  for (const p of changed) setExePatch(dir, p.id, p); if (own.length) setExePatch(dir, ID + key, { id: ID + key, note: `${name}: ${win} points for a win`, bytes: own, data: { win } }); return true;
}
export function pointsApply(dir: string, list: PointsArgs[]): { notes: string[] } {
  if (!list.length) throw new CMError("choose at least one league"); const all = new Map(pointsChoices(dir).map(c => [c.key, c])), notes: string[] = [];
  for (const a of list) { const c = all.get(a.key); if (!c || (a.win !== 2 && a.win !== 3)) throw new CMError(`the points of "${a.key}" cannot change`); if (c.why) throw new CMError(`${c.division}: ${c.why}`); }
  for (const a of list) { const c = all.get(a.key)!; if (!setPoints(dir, a.key, a.win, c.division)) throw new CMError(`${c.division}: its points cannot change`); notes.push(`${c.division}: ${a.win} points for a win`); }
  return { notes };
}
/** After another change of the leagues (sizes, promotion): the chosen points are written again over the new code. After the Time Machine a league that the season gave points of its own keeps those. Gives the leagues that lost their choice. */
export function refitPoints(dir: string, season = false): string[] {
  const lost: string[] = [], rest = spread(readPatches(dir).filter(x => !isPointsPatch(x.id)));
  for (const p of readPatches(dir).filter(x => isPointsPatch(x.id))) { const win = (p.data as any)?.win as Win, key = p.id.slice(ID.length); if (!D[key] || (season && formOf(D[key], rest)?.win !== 3) || !setPoints(dir, key, win, p.note.replace(/: \d points.*/, ""))) { setExePatch(dir, p.id, null); lost.push(p.note); } }
  return lost;
}
