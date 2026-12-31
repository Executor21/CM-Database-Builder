// CM Players And Staff Pool: what a person was in one season, out of the lines of his career. The page of the pool and the Time Machine ask the same question here.
import { playsAs, SRC } from "./pool";

/** a line of a career; club: a number or a text, two lines with the same one are the same club */
export interface SeasonLine<C> { year: number; club: C; job: number; loan: boolean; apps: number; src: number }
/** line = the season itself is known; between = the same club before and after; gap = one club before and another one after, so the club is an estimate; last = only an earlier squad is known */
export type How = "line" | "between" | "gap" | "last";
export interface SeasonJob<C> { club: C; job: number; how: How; /** gap: the club on its other side, for a club that is not there */ other?: C; /** he was in this club the season before too */ stayed: boolean }

/** a gap longer than this is not one career: probably two people with the same name */
export const LONGEST_GAP = 8;
const YOUNGEST = 15, OLDEST = 43, NEAR = 4;
const WITH_PLAYER: Record<number, number> = { 5: 12, 6: 13, 7: 14, 8: 15 };
/** born 0: not known. null: he was in no club that season, or nobody can say it */
export function jobInSeason<C>(all: SeasonLine<C>[], born: number, year: number): SeasonJob<C> | null {
  // old databases give a man who has stopped a line without games for every later year, often at his last club: from the second year on he does not play
  const last = Math.max(0, ...all.filter(l => playsAs(l.job) && (l.apps || l.src & ~SRC.career)).map(l => l.year)), lines = !born ? all : all.filter(l => l.job !== 11 || l.src !== SRC.career || l.apps > 0 || l.year - born < (last ? 31 : 36) || l.year <= last + 1);
  const age = born ? year - born : 0, fits = (job: number) => !born || (playsAs(job) ? age >= YOUNGEST && age <= OLDEST : age >= 20 && age <= 90);
  const own = lines.filter(l => !l.loan), at = (y: number) => own.filter(l => l.year === y), was = new Set(at(year - 1).map(l => l.club)), now = lines.filter(l => l.year === year && fits(l.job)), mine = now.filter(l => l.src & SRC.mine), here = mine.length ? mine : now.filter(l => !l.loan);
  if (here.length) {
    // the squad of a database is that of the first day; then the club he was in before; then the one with the most games
    const best = (l: SeasonLine<C>[]) => l.slice().sort((a, b) => (b.src & SRC.squad) - (a.src & SRC.squad) || Number(was.has(b.club)) - Number(was.has(a.club)) || b.apps - a.apps)[0];
    const play = here.filter(l => playsAs(l.job)), work = here.filter(l => !playsAs(l.job)), p = play.length ? best(play) : null, w = work.length ? best(work) : null, out = (l: SeasonLine<C>, job = l.job): SeasonJob<C> => ({ club: l.club, job, how: "line", stayed: was.has(l.club) });
    if (p && w) { const both = work.find(x => x.club === p.club); if (both) return out(p, p.job === 11 ? WITH_PLAYER[both.job] ?? 11 : p.job); return out(age > 36 ? w : p); } return out((p ?? w)!);
  }
  let a: number | null = null, b: number | null = null; for (const l of own) { if (l.year < year) a = Math.max(a ?? 0, l.year); else if (l.year > year) b = Math.min(b ?? 9999, l.year); }
  if (a !== null && b !== null && b - a <= LONGEST_GAP) {
    const before = at(a), after = at(b); for (const l of before) if (fits(l.job) && after.some(x => x.club === l.club && playsAs(x.job) === playsAs(l.job))) return { club: l.club, job: l.job, how: "between", stayed: true };
    // half of the gap in the club before it, the other half in the one after it
    const x = before.sort((p, q) => q.apps - p.apps)[0], y = after.sort((p, q) => q.apps - p.apps)[0], first = year - a <= b - year; if (playsAs(x.job) && playsAs(y.job) && fits(11)) return { club: first ? x.club : y.club, job: 11, how: "gap", other: first ? y.club : x.club, stayed: first };
    // a player who comes back as a coach has stopped playing, a manager without a club has none
  }
  const loan = now.sort((p, q) => q.apps - p.apps)[0]; if (loan) return { club: loan.club, job: loan.job, how: "line", stayed: false };
  // only an earlier squad is known: he may be there still. A source that tells whole careers would know it
  if (a !== null && b === null && year - a <= NEAR && !lines.some(l => l.src & (SRC.wikipedia | SRC.wikidata))) { const l = at(a).find(x => x.src & SRC.squad); if (l && born && fits(l.job) && (playsAs(l.job) ? age >= 18 && age <= 33 : year - a <= 2 && age <= 65)) return { club: l.club, job: l.job, how: "last", stayed: a === year - 1 }; }
  return null;
}
/** the longest time without a line between two seasons as a player, in years; [0, 0] = none that is too long */
export function longGap(lines: { year: number; job: number }[]): [number, number] { let last = 0, out: [number, number] = [0, 0]; for (const y of [...new Set(lines.filter(l => playsAs(l.job)).map(l => l.year))].sort((a, b) => a - b)) { if (last && y - last > LONGEST_GAP && y - last > out[1] - out[0]) out = [last, y]; last = y; } return out; }
