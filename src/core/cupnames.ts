// The names of the international competitions of each year, for the Time Machine: "Inter-Cities Fairs Cup" before 1971, "European Champions Cup" before 1992... The database gets the
// names of the start year, and the exe a table of the later ones: on 1 July of that year the game itself changes the name. The code is ours (tools/cupnames, made into
// cupnamesdata.json). The first name of a competition is the one in the original database; years from en.wikipedia.org.
import * as fs from "fs"; import * as path from "path";
import { CMError, norm } from "../cm0102-core/db/binary";
import { decodeText } from "../cm0102-core/db/text";
import { Database } from "../cm0102-core/db/database";
import { CONFIG } from "../cm0102-core/db/config";
import { readPatches, setExePatch, ExePatch } from "./names";
import data from "./cupnamesdata.json";

export const CUPNAMES = "competition-names";
type Row = [from: number, name: string, short: string];
/** name in the original database -> its names, each from 1 July of a year */
export const CUP_ERAS: Record<string, Row[]> = {
  "European Champions Cup": [[0, "European Champions Cup", "Champions Cup"], [1992, "UEFA Champions League", "Champions League"]],
  "UEFA Cup": [[0, "Inter-Cities Fairs Cup", "Fairs Cup"], [1971, "UEFA Cup", "UEFA Cup"]],
  "European Cup Winners Cup": [[0, "European Cup Winners Cup", "Cup Winners Cup"], [1994, "UEFA Cup Winners Cup", "Cup Winners Cup"]],
  "European Super Cup": [[0, "European Super Cup", "Super Cup"], [1995, "UEFA Super Cup", "Super Cup"]],
  "Inter-Toto Cup": [[0, "Inter-Toto Cup", "Inter-Toto Cup"], [1995, "UEFA Intertoto Cup", "Intertoto Cup"]],
  "African Champions League": [[0, "African Cup Of Champions Clubs", "African Champions Cup"], [1997, "African Champions League", "African Champions League"]],
  "Asian Club Championship": [[0, "Asian Champion Club Tournament", "Champion Club Tournament"], [1985, "Asian Club Championship", "Club Championship"]],
  "Copa America": [[0, "South American Championship", "S. American Championship"], [1975, "Copa America", "Copa America"]],
  "Confederations Cup": [[0, "King Fahd Cup", "King Fahd Cup"], [1997, "Confederations Cup", "Confederations Cup"]],
};
const last = (rows: Row[], year: number) => rows.filter(r => r[0] <= year).pop()!;
/** a competition's name, short name in a season; null = it is none of these. The present name may be any of its names */
const GROUP = new Map(Object.entries(CUP_ERAS).flatMap(([k, rows]) => [k, ...rows.map(r => r[1])].map(n => [norm(n), rows] as [string, Row[]])));
export function cupNameOf(name: string, year: number): [string, string] | null { const g = GROUP.get(norm(name)); if (!g) return null; const r = last(g, year); return [r[1], r[2]]; }

const nationComps = (dir: string) => { const f = path.join(dir, "nation_comp.dat"), b = fs.existsSync(f) ? fs.readFileSync(f) : Buffer.alloc(0); return Array.from({ length: Math.floor(b.length / 107) }, (_, i) => [decodeText(b, i * 107 + 4, 51), decodeText(b, i * 107 + 56, 26)]); };
export function cupNamesPatch(dir: string): ExePatch | null {
  const year = readPatches(dir).find(p => p.year)?.year ?? CONFIG.startYear ?? 2001, db = new Database(dir), cc = fs.readFileSync(path.join(dir, "club_comp.dat")), out: Buffer[] = [], changes: string[] = [];
  const now = [...db.comps.map((n, i) => [n, decodeText(cc, i * 107 + 56, 26)]), ...nationComps(dir)]; let group = 0;
  for (const rows of Object.values(CUP_ERAS)) {
    const here = now.find(([n]) => rows.some(r => norm(r[1]) === norm(n))); if (!here) continue;      // a name that the user gave stays
    const later = rows.filter(r => r[0] > year && norm(r[1]) !== norm(here[0])); if (!later.length) continue; group++;
    for (const [from, name, short] of [[0, here[0], here[1]] as Row, ...later]) { const b = Buffer.alloc(81); b[0] = group; b.writeUInt16LE(from, 2); b.write(name.slice(0, 50), 4, "latin1"); b.write(short.slice(0, 25), 55, "latin1"); out.push(b); }
    for (const [from, name] of later) changes.push(`${name} from ${from}`);
  }
  if (!group) return null; const list = Buffer.concat(out); if (list.length + 81 > data.namesRoom) throw new CMError("the names of the competitions do not fit");
  return { id: CUPNAMES, note: `Names of the competitions change with the years: ${changes.join(", ")}`, data: { year }, bytes: [...data.bytes.map(({ at, old, new: n }) => ({ at, old, new: n })), { at: data.namesAt, old: "00".repeat(list.length), new: list.toString("hex") }] };
}
/** a change of the start year or of a name after the Time Machine: the exe gets the table that fits */
export function refitCupNames(dir: string): void { const now = readPatches(dir).find(p => p.id === CUPNAMES); if (!now) return; const p = cupNamesPatch(dir); if (JSON.stringify(p) !== JSON.stringify(now)) setExePatch(dir, CUPNAMES, p); }
