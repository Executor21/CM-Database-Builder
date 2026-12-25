// Swap League / Nation for the window: the database part is swap.ts; here the new names and the exe patch join the list from which the game exe is made.
import { swapNations, swapChoices, isSwapPatch, previewNationSwap, previewLeagueSwap, swapLeagues, NationSwapArgs, NationSwapResult } from "../cm0102-core/db/swap";
import { norm, CMError } from "../cm0102-core/db/binary";
import { readNames, writeNames, setExePatch, readPatches, RenameEntry, ExePatch } from "./names";
import { exeKeySlots } from "./exekeys";
import { backupList, restoreTo } from "./history";
export { swapChoices, previewNationSwap, previewLeagueSwap, swapLeagues };

/** the original exe already finds this name (a nation that is back in its own place) */
const own = (x: { kind: string; from: string; to: string }): boolean => exeKeySlots().some(s => s.kind === x.kind && s.names.some(n => norm(n) === norm(x.from)) && s.names.some(n => norm(n) === norm(x.to)));

/** One change: the database, the names and the exe patch. When any part fails after the database was written, everything goes back. */
export function swapApply(dir: string, a: NationSwapArgs): { notes: string[]; backup: string } {
  const names = readNames(dir), patches = readPatches(dir), had = new Set(backupList(dir).list.map(b => b.name));
  try {
    const r: NationSwapResult = swapNations(dir, a), key = (x: { kind: string; from: string }) => x.kind + "|" + norm(x.from), mine = new Set(r.renames.map(key));
    writeNames(dir, [...names.filter(x => !mine.has(key(x))), ...(r.renames as RenameEntry[])].filter(x => x.from !== x.to && !own(x)));
    for (const p of patches) if (isSwapPatch(p.id)) setExePatch(dir, p.id, null);
    for (const p of r.patches) setExePatch(dir, p.id, p as ExePatch);
    return { notes: r.notes, backup: r.backup };
  } catch (e: any) {
    const made = backupList(dir).list.find(b => !had.has(b.name)); if (!made) throw e;
    restoreTo(dir, made.name); writeNames(dir, names); for (const p of readPatches(dir)) setExePatch(dir, p.id, null); for (const p of patches) setExePatch(dir, p.id, p);
    throw Object.assign(new CMError(`the swap did not work and the database is as it was: ${e?.message ?? e}`), { restored: true });
  }
}
