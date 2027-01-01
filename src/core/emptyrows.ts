// A cup that waits for its first year has no clubs, and the game wrote that year into its history with nobody as the winner. The exe with the cups of the time (cwc.ts, southam.ts)
// gets this small change too: such a row is not written, and those of a game that was saved before go out. The code is ours (tools/emptyrows, made into emptyrowsdata.json).
import { readPatches, setExePatch, ExePatch } from "./names";
import { CWC } from "./cwc";
import { SOUTHAM } from "./southam";
import data from "./emptyrowsdata.json";

export const EMPTYROWS = "no-empty-winners";
const PATCH: ExePatch = { id: EMPTYROWS, note: "No empty years in the history of the cups of the time", bytes: data.bytes.map(({ at, old, new: n }) => ({ at, old, new: n })) };
/** called before every new exe: the change goes with the cups of the time and leaves with them */
export function refitEmptyRows(dir: string): void {
  const l = readPatches(dir), now = l.find(p => p.id === EMPTYROWS), want = l.some(p => p.id === CWC || p.id === SOUTHAM) ? PATCH : null;
  if (JSON.stringify(now ?? null) !== JSON.stringify(want)) setExePatch(dir, EMPTYROWS, want);
}
