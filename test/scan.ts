// For the tests: which change of a new exe has a name. The bytes of a start year are those that Start Year writes; all others must be named by src/exe/core/builder.js.
// @ts-ignore (plain JavaScript module)
import * as builder from "../src/exe/core/builder";
// @ts-ignore (plain JavaScript module)
import * as sy from "../src/cm0102-core/exe/core/startyear";
/** only: look at these places, for an exe with other changes too (the names of the Time Machine) */
export function scan(b: Uint8Array, orig: Uint8Array, only?: { bytes: { at: number; new: string }[] }[]): { unknownBytes: number; explained: { label: string }[] } {
  const own = new Set<number>(), labels: string[] = [], year = (sy as any).currentYear(b) as number;
  const of = new Map<number, string>();   // as in CM Patch Manager: a byte has one name
  for (const x of (builder as any).find(b)) for (const [o, v] of x.runs) v.forEach((_w: number, i: number) => { own.add(o + i); if (!of.has(o + i) && (b[o + i] ?? 0) !== (orig[o + i] ?? 0)) of.set(o + i, x.label); });
  labels.push(...new Set(of.values()));
  if (year !== 2001) { const t = Uint8Array.from(orig), m = new Map<number, number>(); (sy as any).writeYear(t, year, m); (sy as any).writeOldYears(t, year, m); for (const [o, v] of m) if (b[o] === v) own.add(o); for (const o of [0x5cd33d, 0x5cd33e, 0x5cd340, 0x5cd341, 0x68029d, 0x68029e, 0x68029f, 0x6802a0, 0x6802a2, 0x6802a3]) own.add(o); /* the season in the title and on the first screen */ labels.push("Start year " + year); }
  const at = only && new Set(only.flatMap(p => p.bytes.flatMap(x => Array.from({ length: x.new.length / 2 }, (_, i) => x.at + i))));
  let unknownBytes = 0; for (let i = 0; i < Math.max(b.length, orig.length); i++) if ((b[i] ?? 0) !== (orig[i] ?? 0) && !own.has(i) && (!at || at.has(i))) unknownBytes++;
  return { unknownBytes, explained: labels.map(label => ({ label })) };
}
