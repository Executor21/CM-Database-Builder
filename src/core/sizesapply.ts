// League Sizes for the window: the clubs are moved by sizes.ts, and the change of the exe joins the list from which the game exe is made. `logged` keeps both together
// as one change for Undo.
import { refitPoints } from "./points";
import { writeSizes, sizeChoices as choices, previewSizes as preview, isFreeSizePatch, SizeArgs, SizeChoice, SizeReport } from "../cm0102-core/db/sizes";
import { fitGermanCup, dropBySizes } from "./compsapply";
import { CMError, norm } from "../cm0102-core/db/binary";
import { CONFIG } from "../cm0102-core/db/config";
import { readPatches, setExePatch, useNames, ExePatch } from "./names";

/** the nations of League Sizes; one whose divisions have the sizes of a season (Time Machine) cannot change any more, because both changes write the same places of the exe */
export function sizeChoices(dir: string): SizeChoice[] {
  const taken = new Set(readPatches(dir).filter(p => !isFreeSizePatch(p.id)).flatMap(p => Object.keys(p.sizes ?? {})).map(norm));
  return choices(dir).map(c => (!c.why && c.divisions.some(d => taken.has(norm(CONFIG.originalName("comp", d.name)))) ? { ...c, why: "The Time Machine gave its divisions the sizes of the season." } : c));
}
function check(dir: string, list: SizeArgs[]): void { const all = sizeChoices(dir); for (const a of list) { const c = all.find(x => x.place === a.place); if (c?.why) throw new CMError(`${c.nation}: ${c.why}`); } }
export function previewSizes(dir: string, list: SizeArgs[]): SizeReport[] { check(dir, list); return preview(dir, list); }

/** own numbers of clubs go back to those of the game (before the Time Machine, which brings the sizes of its season); the nations */
export function dropFreeSizes(dir: string): string[] { const l = choices(dir).filter(c => c.free?.now); if (l.length) sizesApply(dir, l.map(c => ({ place: c.place, on: false }))); return l.map(c => c.nation); }

export function sizesApply(dir: string, list: SizeArgs[]): { reports: SizeReport[]; dropped: string[] } {
  check(dir, list); const { reports } = writeSizes(dir, list);
  for (const r of reports) { setExePatch(dir, r.drop, null); setExePatch(dir, r.id, r.on ? (r.patch as ExePatch) : null); }   // the sizes of a season and own numbers write the same places: only one of them stays
  const dropped = dropBySizes(dir); fitGermanCup(dir); refitPoints(dir); useNames(dir); return { reports, dropped };
}
