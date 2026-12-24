// Swap League / Nation for the window: the database part is swap.ts; here the new names and the exe patch join the list from which the game exe is made.
import { swapNations, swapSlots, previewNationSwap, previewLeagueSwap, swapLeagues, NationSwapArgs, NationSwapResult } from "./swap";
import { norm, CMError } from "../cm0102-core/db/binary";
import { readNames, writeNames, setExePatch, readPatches, RenameEntry, ExePatch } from "./names";
import { backupList, restoreTo } from "./history";
export { swapSlots, previewNationSwap, previewLeagueSwap, swapLeagues };

/** One change: the database, the names and the exe patch. When any part fails after the database was written, everything goes back. */
export function swapApply(dir: string, a: NationSwapArgs): { notes: string[]; backup: string } {
  const names = readNames(dir), patches = readPatches(dir), had = new Set(backupList(dir).list.map(b => b.name));
  try {
    const r: NationSwapResult = swapNations(dir, a), key = (x: { kind: string; from: string }) => x.kind + "|" + norm(x.from), mine = new Set(r.renames.map(key));
    writeNames(dir, [...names.filter(x => !mine.has(key(x))), ...(r.renames as RenameEntry[])].filter(x => x.from !== x.to));
    setExePatch(dir, r.exePatch.id, r.exePatch as ExePatch);
    return { notes: r.notes, backup: r.backup };
  } catch (e: any) {
    const made = backupList(dir).list.find(b => !had.has(b.name)); if (!made) throw e;
    restoreTo(dir, made.name); writeNames(dir, names); for (const p of readPatches(dir)) setExePatch(dir, p.id, null); for (const p of patches) setExePatch(dir, p.id, p);
    throw new CMError(`the swap did not work and the database is as it was: ${e?.message ?? e}`);
  }
}
