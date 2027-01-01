// Promotion And Relegation, and Cups, for the window: the rules are in the game exe only (core db/comps.ts), so a change here writes no database file, only the list from which the
// game exe is made. `logged` keeps that list for Undo.
import { placeChoices, placeOn, placePatch, placePatchId, cupChoices, cupPatch, cupPatchId, cupStates, germanCupFilling, isCupPatch, isPlacePatch, PlaceChoice, CupChoice, CupState, CompPatch, CompBytes } from "../cm0102-core/db/comps";
import { sizesNow, isFreeSizePatch } from "../cm0102-core/db/sizes";
import { CMError } from "../cm0102-core/db/binary";
import { readPatches, setExePatch, ExePatch } from "./names";
import { refitPoints } from "./points";

/** England and Italy of the Time Machine come in one change */
const MACHINE = "time-machine:places", OF_MACHINE = ["England", "Italy"], FILLING = "cup-filling:Germany";
/** how many clubs every division with other league sizes has */
const sized = (dir: string) => sizesNow(readPatches(dir));

// The Time Machine also writes sizes and rounds of the season into leagues and cups. Make Game Exe stops when two changes want other values in the same byte, so what it wrote stays.
const bytesOf = (l: CompBytes[]) => l.flatMap(b => [...Buffer.from(b.new, "hex")].map((v, i) => [b.at + i, v] as [number, number]));
/** the bytes that the Time Machine holds; its rules of England and Italy do not count for those two, because placesApply takes them apart */
const heldBy = (patches: ExePatch[], place?: string) => new Map(patches.filter(p => p.id.startsWith("time-machine:") && !(p.id === MACHINE && place && OF_MACHINE.includes(place))).flatMap(p => bytesOf(p.bytes ?? [])));
const clash = (held: Map<number, number>, l: CompBytes[]) => held.size > 0 && bytesOf(l).some(([at, v]) => held.has(at) && held.get(at) !== v);
const TAKEN = "The Time Machine gave it the rules of the season.", TAKEN_BY_SIZES = "Its rounds follow the numbers of clubs of League Sizes.";
/** the bytes that own numbers of clubs hold: the Scottish League Cup, whose first round grows with the leagues */
const heldBySizes = (patches: ExePatch[]) => new Map(patches.filter(p => isFreeSizePatch(p.id)).flatMap(p => bytesOf(p.bytes ?? [])));

export function promotionChoices(dir: string): PlaceChoice[] {
  const patches = readPatches(dir);
  return placeChoices(dir, patches as CompPatch[]).map(c => (!c.why && c.options.some((_, i) => clash(heldBy(patches, c.place), placePatch(c.place, i)!.bytes)) ? { ...c, why: TAKEN } : c));
}
export function cupsChoices(dir: string): CupChoice[] {
  const patches = readPatches(dir), held = heldBy(patches), bySizes = heldBySizes(patches);
  // fixed prize money writes the whole function of the cup, as every other change of its rounds does
  const all = (c: CupChoice): CompBytes[] => [...(c.canStop ? cupPatch(c.key, { off: true })!.bytes : []), ...c.shapes.flatMap((s, i) => cupPatch(c.key, { shape: i, money: s.rounds.map(() => [0, 0] as [number, number]) })!.bytes)];
  return cupChoices(dir, patches as CompPatch[], sized(dir)).map(c => (c.why ? c : clash(held, all(c)) ? { ...c, why: TAKEN } : clash(bySizes, all(c)) ? { ...c, why: TAKEN_BY_SIZES } : c));
}
/** After the Time Machine: rules and cups that were chosen before it and want other values in its bytes go out of the list. Gives what each of them was. */
export function dropTaken(dir: string): string[] {
  const patches = readPatches(dir), held = heldBy(patches), out = patches.filter(p => (isPlacePatch(p.id) || isCupPatch(p.id)) && clash(held, p.bytes as CompBytes[]));
  for (const p of out) setExePatch(dir, p.id, null); return out.map(p => p.note);
}

/** after League Sizes: cups that were chosen before and want other values in the bytes of the new numbers go out of the list */
export function dropBySizes(dir: string): string[] { const patches = readPatches(dir), held = heldBySizes(patches), out = patches.filter(p => isCupPatch(p.id) && clash(held, p.bytes as CompBytes[])); for (const p of out) setExePatch(dir, p.id, null); return out.map(p => p.note); }

export interface PlaceArgs { place: string; /** number of the option, -1 = the rules of the game */ option: number }
export function placesApply(dir: string, list: PlaceArgs[]): { notes: string[] } {
  if (!list.length) throw new CMError("choose at least one nation");
  const all = promotionChoices(dir), of = (p: string) => { const c = all.find(x => x.place === p); if (!c) throw new CMError(`promotion and relegation of "${p}" cannot change`); if (c.why) throw new CMError(`${c.nation}: ${c.why}`); return c; }, notes: string[] = [];
  // the Time Machine's change is taken apart, so that one nation can change and the other keeps what it has
  if (list.some(a => OF_MACHINE.includes(a.place)) && readPatches(dir).some(p => p.id === MACHINE)) {
    const now = OF_MACHINE.map(p => [p, placeOn(p, readPatches(dir) as CompPatch[])] as [string, number]); setExePatch(dir, MACHINE, null);
    for (const [p, o] of now) setExePatch(dir, placePatchId(p), placePatch(p, o, of(p).nation) as ExePatch | null);
  }
  for (const a of list) { const c = of(a.place), p = placePatch(a.place, a.option, c.nation); setExePatch(dir, placePatchId(a.place), p as ExePatch | null); notes.push(p ? p.note : `${c.nation}: as in the game`); }
  notes.push(...refitPoints(dir).map(n => `Taken out: ${n}`)); return { notes };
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
