// Promotion And Relegation, and Cups, for the window: the rules are in the game exe only (core db/comps.ts), so a change here writes no database file, only the list from which the
// game exe is made. `logged` keeps that list for Undo.
import { placeChoices, placeOn, placePatch, placePatchId, cupChoices, cupPatch, cupPatchId, cupStates, germanCupFilling, isCupPatch, PlaceChoice, CupChoice, CupState, CompPatch } from "../cm0102-core/db/comps";
import { sizedPlaces } from "../cm0102-core/db/sizes";
import { CMError } from "../cm0102-core/db/binary";
import { readPatches, setExePatch, ExePatch } from "./names";

/** England and Italy of the Time Machine come in one change */
const MACHINE = "time-machine:places", OF_MACHINE = ["England", "Italy"], FILLING = "cup-filling:Germany";
const sized = (dir: string) => sizedPlaces(readPatches(dir).map(p => p.id));

export function promotionChoices(dir: string): PlaceChoice[] { return placeChoices(dir, readPatches(dir) as CompPatch[]); }
export function cupsChoices(dir: string): CupChoice[] { return cupChoices(dir, readPatches(dir) as CompPatch[], sized(dir)); }

export interface PlaceArgs { place: string; /** number of the option, -1 = the rules of the game */ option: number }
export function placesApply(dir: string, list: PlaceArgs[]): { notes: string[] } {
  if (!list.length) throw new CMError("choose at least one nation");
  const all = placeChoices(dir, readPatches(dir) as CompPatch[]), of = (p: string) => { const c = all.find(x => x.place === p); if (!c) throw new CMError(`promotion and relegation of "${p}" cannot change`); if (c.why) throw new CMError(`${c.nation}: ${c.why}`); return c; }, notes: string[] = [];
  // the Time Machine's change is taken apart, so that one nation can change and the other keeps what it has
  if (list.some(a => OF_MACHINE.includes(a.place)) && readPatches(dir).some(p => p.id === MACHINE)) {
    const now = OF_MACHINE.map(p => [p, placeOn(p, readPatches(dir) as CompPatch[])] as [string, number]); setExePatch(dir, MACHINE, null);
    for (const [p, o] of now) setExePatch(dir, placePatchId(p), placePatch(p, o, of(p).nation) as ExePatch | null);
  }
  for (const a of list) { const c = of(a.place), p = placePatch(a.place, a.option, c.nation); setExePatch(dir, placePatchId(a.place), p as ExePatch | null); notes.push(p ? p.note : `${c.nation}: as in the game`); }
  return { notes };
}

export interface CupArgs { key: string; /** {} = the cup of the game */ state: CupState }
export function cupsApply(dir: string, list: CupArgs[]): { notes: string[] } {
  if (!list.length) throw new CMError("choose at least one cup");
  const all = cupsChoices(dir), notes: string[] = [];
  for (const a of list) {
    const c = all.find(x => x.key === a.key); if (!c) throw new CMError(`the cup "${a.key}" cannot change`); if (c.why) throw new CMError(`${c.name}: ${c.why}`);
    const s = a.state.off ? undefined : c.shapes[a.state.shape ?? 0]; if (s?.why) throw new CMError(s.why);
    const p = cupPatch(a.key, a.state, c.name); setExePatch(dir, cupPatchId(a.key), p as ExePatch | null); notes.push(p ? p.note : `${c.name}: as in the game`);
  }
  fitGermanCup(dir); return { notes };
}
/** after a change of the league sizes or of the cups: how many clubs of the lower divisions the German Cup takes */
export function fitGermanCup(dir: string): void {
  const patches = readPatches(dir), states = cupStates(patches as CompPatch[]), g = states.get("GerCup");
  const c = g?.shape ? cupChoices(dir, patches as CompPatch[], sized(dir)).find(x => x.key === "GerCup") : undefined, why = c?.shapes[g!.shape!].why; if (why) throw new CMError(why);
  setExePatch(dir, FILLING, germanCupFilling(states, sized(dir)) as ExePatch | null);
}
export { isCupPatch };
