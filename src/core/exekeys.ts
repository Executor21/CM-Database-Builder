// Renaming the names the exe looks up (the "keys"): CM Start Year's "Database names" code (MIT, Executor21) is used as it is.
// The exe finds a nation, competition, club... by its English name at every load, so a database that calls Finland "Testland"
// needs an exe that looks for "Testland": the 4-byte addresses that point at the name change, nothing is added to the exe.
import * as fs from "fs";
import { CMError } from "../cm0102-core/db/binary";
// @ts-ignore (plain JavaScript module)
import * as dbn from "../cm0102-core/exe/core/dbnames";
// @ts-ignore
import * as NAMES from "../cm0102-core/exe/data/names.json";

dbn.setRoomAbove(0x4000);   // 16 KB of room above the new names (Builder rule)
const N: any = (NAMES as any).default ?? NAMES;
const low = (s: string) => s.trim().toLowerCase();

export interface ExeRename { from: string; to: string; /** nation, club, comp... (one name can be two things) */ kind?: string }
export interface ExeKeysResult { file: string; changed: number; notes: string[] }

/** the names that the original exe looks up (slot = one thing the exe looks for, with its spellings) */
export function exeKeySlots(): { kind: string; names: string[] }[] { return (N.slots as [string, string[]][]).map(([kind, names]) => ({ kind, names })); }

/** Writes a copy of the exe that looks for `to` where it looked for `from`. The exe must be the original 3.9.68 (or one made by this code). */
export function renameExeKeys(exeIn: string, exeOut: string, renames: ExeRename[]): ExeKeysResult {
  if (!fs.existsSync(exeIn)) throw new CMError(`${exeIn} is not there`);
  const slots = N.slots as [string, string[]][], names: Record<number, string> = {}, notes: string[] = [];
  for (const r of renames) {
    const i = slots.findIndex(([k, list]) => (!r.kind || k === r.kind) && list.some(n => low(n) === low(r.from)));
    if (i < 0) throw new CMError(`the exe does not look for "${r.from}"`);
    if (!r.to.trim()) throw new CMError("the new name is empty");
    if (/[^\x20-\x7e\u00a0-\u00ff]/.test(r.to)) throw new CMError(`"${r.to}": only letters of the Western alphabet fit (the exe's text is 8-bit)`);
    names[i] = r.to.trim(); notes.push(`${slots[i][0]} "${slots[i][1][0]}" -> "${r.to.trim()}"`);
  }
  const res = (dbn as any).writeNames(fs.readFileSync(exeIn), names, N);
  fs.writeFileSync(exeOut, Buffer.from(res.bytes));
  return { file: exeOut, changed: res.places, notes };
}
