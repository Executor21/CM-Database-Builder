// The European Cup Winners' Cup for games that start before the summer of 1999: a third cup of Europe beside the Champions Cup and the UEFA Cup, up to the season 1998-99.
// Games that start up to 1996-97 also get those two as they were: champions and the holder in the Champions Cup, the clubs behind them in the UEFA Cup, all of it knockout.
// The code is ours (tools/cwc, made into cwcdata.json) and goes into the game exe only; no database file changes. For the first season the exe also gets the names of the clubs
// that really played, when the database has them (seasons/cwc.json, collected by Tasos from rsssf.org and Wikipedia).
import { CMError, norm } from "../cm0102-core/db/binary";
import { Database } from "../cm0102-core/db/database";
import * as S from "../cm0102-core/db/schema";
import { CONFIG } from "../cm0102-core/db/config";
import { readPatches, setExePatch, ExePatch } from "./names";
import { namesOfSeason } from "./timemachine";
import data from "./cwcdata.json";
import real from "./seasons/cwc.json";

export const CWC = "cup-winners-cup", CWC_LAST = 1998, CWC_FIRST = 1960, OLD_LAST = 1996;
const NOTE = "European Cup Winners' Cup, played until 1998-99", NOTE_OLD = NOTE + ", and the Champions Cup and UEFA Cup of the time", KEY = "european cup winners cup";
export interface CwcChoice { on: boolean; year: number; /** real clubs of the first season that this database has */ real: string[]; /** "" = it can be played */ why: string }

/** the clubs of the first season under the names of this database; "a|b" = the club, or the one that took its place */
export const realEntrants = (dir: string, year: number) => namesHere(dir, year, (real as Record<string, string[]>)[String(year)]);
export function namesHere(dir: string, year: number, list?: string[]): string[] {
  if (!list) return [];
  const db = new Database(dir), live = new Map<string, string>(), twice = new Set<string>(), old = namesOfSeason(year), out: string[] = [];
  for (let c = 0; c < db.nDom; c++) if (db.cbuf.readInt32LE(c * S.CLUB_SIZE + S.C_NATION) >= 0) { const k = norm(db.clubNames[c]); if (live.has(k)) twice.add(k); else live.set(k, db.clubNames[c]); }
  for (const x of list) for (const a of x.split("|")) {
    const n = a.replace(/^\+/, ""), k = [n, ...(old.get(norm(n)) ?? [])].map(norm).find(v => live.has(v) && !twice.has(v)), name = k && live.get(k)!;
    if (name) { if (!out.includes(name)) out.push(name); break; }
  }
  return out;
}
const startYear = (dir: string) => readPatches(dir).find(p => p.year)?.year ?? CONFIG.startYear ?? 2001;
export function cwcChoice(dir: string): CwcChoice {
  const year = startYear(dir), on = readPatches(dir).some(p => p.id === CWC), db = new Database(dir);
  const why = year > CWC_LAST || year < CWC_FIRST ? "The Cup Winners' Cup was played from 1960-61 to 1998-99, and this game starts in another season." : db.comps.some(n => norm(CONFIG.originalName("comp", n)) === KEY) ? "" : "The database does not have the competition \"European Cup Winners Cup\".";
  return { on, year, real: why ? [] : realEntrants(dir, year), why };
}
export function cwcPatch(names: string[], year: number): ExePatch {
  const parts = names.map(n => Buffer.from(n + "\0", "latin1")), head = Buffer.alloc(6), old = year <= OLD_LAST; head.writeUInt16LE(year, 0); head.writeUInt16LE(names.length, 2); head.writeUInt16LE(old ? 1 : 0, 4);
  const list = Buffer.concat([head, ...parts]); if (list.length > data.realRoom) throw new CMError("the names of the clubs do not fit");
  return { id: CWC, note: old ? NOTE_OLD : NOTE, data: { year, clubs: names.length }, bytes: [...data.bytes.map(({ at, old, new: n }) => ({ at, old, new: n })), { at: data.realAt, old: "00".repeat(list.length), new: list.toString("hex") }] };
}
export function cwcApply(dir: string, on: boolean): { notes: string[] } {
  if (!on) { setExePatch(dir, CWC, null); return { notes: ["The European cups are those of the game"] }; }
  const c = cwcChoice(dir); if (c.why) throw new CMError(c.why);
  const p = cwcPatch(c.real, c.year); setExePatch(dir, CWC, p); return { notes: [p.note] };
}
/** a change of the start year or of the clubs' names after the choice: the exe gets the list of the new year and names, and no cup when the game starts later */
export function refitCwc(dir: string): void { const now = readPatches(dir).find(p => p.id === CWC); if (!now) return; const c = cwcChoice(dir), p = c.why ? null : cwcPatch(c.real, c.year); if (JSON.stringify(p) !== JSON.stringify(now)) setExePatch(dir, CWC, p); }
