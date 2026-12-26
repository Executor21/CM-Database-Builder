// League Sizes for the window: the clubs are moved by sizes.ts, and the change of the exe joins the list from which the game exe is made. `logged` keeps both together
// as one change for Undo.
import { writeSizes, SizeArgs, SizeReport } from "../cm0102-core/db/sizes";
import { fitGermanCup } from "./compsapply";
import { setExePatch, useNames, ExePatch } from "./names";
export { sizeChoices, previewSizes } from "../cm0102-core/db/sizes";

export function sizesApply(dir: string, list: SizeArgs[]): { reports: SizeReport[] } {
  const { reports } = writeSizes(dir, list);
  for (const r of reports) setExePatch(dir, r.id, r.on ? (r.patch as ExePatch) : null);
  fitGermanCup(dir); useNames(dir); return { reports };
}
