// The South American club cups of the time, for games that start up to 1999: the Supercopa from 1988 to 1997 and the Copa CONMEBOL from 1992 to 1999 beside the Copa Libertadores,
// and the Copa Mercosur and the Copa Merconorte only from 1998, their first real year. For a first season with a Copa CONMEBOL the exe also gets the names of the clubs that really
// played, when the database has them (seasons/conmebol.json, from rsssf.org). The code is ours (tools/southam, made into southamdata.json) and goes into the game exe only.
import { CMError, norm } from "../cm0102-core/db/binary";
import { Database } from "../cm0102-core/db/database";
import { CONFIG } from "../cm0102-core/db/config";
import { readPatches, setExePatch, ExePatch } from "./names";
import { namesHere } from "./cwc";
import data from "./southamdata.json";
import real from "./seasons/conmebol.json";

export const SOUTHAM = "south-american-cups", SOUTHAM_LAST = 1999;
const NOTE = "South American cups of the time: Supercopa from 1988 to 1997, Copa CONMEBOL from 1992 to 1999, Copa Mercosur and Copa Merconorte from 1998", KEYS = ["south american super cup", "south american conmebol cup"];
export interface SouthamChoice { on: boolean; year: number; /** real clubs of the Copa CONMEBOL of the first season that this database has */ real: string[]; /** "" = it can be played */ why: string }
const hasAll = (comps: string[]) => { const have = new Set(comps.map(n => norm(CONFIG.originalName("comp", n)))); return KEYS.every(k => have.has(k)); };
export function southamChoice(dir: string): SouthamChoice {
  const now = readPatches(dir), year = now.find(p => p.year)?.year ?? CONFIG.startYear ?? 2001;
  const why = year > SOUTHAM_LAST ? "These cups are for games that start up to 1999: from 2000 on the game has the right ones." : hasAll(new Database(dir).comps) ? "" : "The database does not have the competitions \"South American Super Cup\" and \"South American CONMEBOL Cup\".";
  return { on: now.some(p => p.id === SOUTHAM), year, real: why ? [] : namesHere(dir, year, (real as Record<string, string[]>)[String(year)]), why };
}
export function southamPatch(names: string[], year: number): ExePatch {
  const head = Buffer.alloc(4); head.writeUInt16LE(names.length ? year : 0, 0); head.writeUInt16LE(names.length, 2); const list = Buffer.concat([head, ...names.map(n => Buffer.from(n + "\0", "latin1"))]); if (list.length > data.realRoom) throw new CMError("the names of the clubs do not fit");
  return { id: SOUTHAM, note: NOTE, data: { year, clubs: names.length }, bytes: [...data.bytes.map(({ at, old, new: n }) => ({ at, old, new: n })), { at: data.realAt, old: "00".repeat(list.length), new: list.toString("hex") }] };
}
export function southamApply(dir: string, on: boolean): { notes: string[] } {
  if (!on) { setExePatch(dir, SOUTHAM, null); return { notes: ["The South American cups are those of the game"] }; }
  const c = southamChoice(dir); if (c.why) throw new CMError(c.why);
  setExePatch(dir, SOUTHAM, southamPatch(c.real, c.year)); return { notes: [NOTE] };
}
/** a change of the start year or of the clubs' names after the choice: the exe gets the list of the new year, and the cups of the game when it starts later */
export function refitSoutham(dir: string): void { const now = readPatches(dir).find(p => p.id === SOUTHAM); if (!now) return; const c = southamChoice(dir), p = c.why ? null : southamPatch(c.real, c.year); if (JSON.stringify(p) !== JSON.stringify(now)) setExePatch(dir, SOUTHAM, p); }
