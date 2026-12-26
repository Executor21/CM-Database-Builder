// CM Database Builder 2.0: checks that run before every write. The five that the guide "What CM0102 Checks When It Loads A Database" (section 12) lists as
// the most important and the easiest: key competitions without a winner (1), euro.cfg headers (2), the national teams (3), nations that have competitions
// but no clubs (4) and coaches without one of the club's five coach places (7).
// A write is refused when it would make one of 1, 2, 3 or 7 WORSE than the files on disk are now (a database that is already broken can still be repaired
// step by step). 4 is only a warning because a new competition needs its clubs afterwards.
import * as fs from "fs";
import * as path from "path";
import { CMError } from "../cm0102-core/db/binary";
import { Database } from "../cm0102-core/db/database";
import { decodeText } from "../cm0102-core/db/text";
import { euroNations, filterEuroCfg } from "../cm0102-core/db/eurocfg";
import * as S from "../cm0102-core/db/schema";
import { RenameEntry, useNames, useNameList } from "./names";
import { historyKeyProblems, nationalTeamProblems, nationNoClubsProblems, coachSlotProblems } from "../cm0102-core/db/loadchecks";

const NATION = S.NATION_SIZE;

export interface Issues { block: string[]; warn: string[]; /** euro.cfg lines the game cannot find */ euro: string[] }
const readOpt = (dir: string, f: string): Buffer | null => { const p = path.join(dir, f); return fs.existsSync(p) ? fs.readFileSync(p) : null; };

let namesPending: RenameEntry[] | null = null;
/** the names of the files that are on the disk now, when a write gives several records new names at once: the state before is judged with them */
export function setNamesPending(old: RenameEntry[] | null): void { namesPending = old; }
let euroPending: string | null = null;
/** the euro.cfg text that is written right after this save (a nation gets a new name) */
export function setEuroPending(text: string | null): void { euroPending = text; }

export function preflightIssues(db: Database): Issues {
  const block: string[] = [], warn: string[] = [], euro: string[] = [];
  const nN = Math.floor(db.nbuf.length / NATION), nameOf = (i: number) => decodeText(db.nbuf, i * NATION + S.N_NAME, 51);
  // 1. key competitions need a winner in the history (shared with the DB Tool: loadchecks.ts)
  for (const x of historyKeyProblems(db)) block.push(`${x} (the game stops at its start: world_club_cup 209 / uefa_seeding 861 / comp_stats 1664)`);
  // 2. euro.cfg: every "*" header needs exactly one European nation with clubs
  const ep = path.join(db.dir, "euro.cfg");
  if (fs.existsSync(ep)) {
    const r = filterEuroCfg(euroPending ?? fs.readFileSync(ep, "latin1"), euroNations(db.nbuf, db.cbuf, nameOf));
    for (const d of r.dropped) euro.push(`euro.cfg line ${d.header}: ${d.why}. The game hangs at its start (no message) when a "*" line finds no European nation with clubs.`);
  }
  // 3. national teams
  for (const x of nationalTeamProblems(db)) block.push(x);
  // 4. nations with competitions and no clubs (warning)
  for (const x of nationNoClubsProblems(db)) warn.push(x);
  // 7. a coach needs one of the five coach places of his club
  for (const x of coachSlotProblems(db)) block.push(x);
  return { block, warn, euro };
}

/** what stops a save when it is new: 1, 3 and 7, and the euro.cfg lines (2) */
const problemsOf = (db: Database) => { const r = preflightIssues(db); return new Set([...r.block, ...r.euro]); };
const baseline = new Map<string, { key: string; block: Set<string> }>();
const keyOf = (dir: string) => ["club.dat", "nat_club.dat", "nation.dat", "staff.dat", "euro.cfg", "club_comp.dat", "club_comp_history.dat"].map(f => { try { const s = fs.statSync(path.join(dir, f)); return s.mtimeMs + ":" + s.size; } catch { return "-"; } }).join("|");

/** the checks run before every write: a change that adds a problem of kind 1, 2, 3 or 7 is refused */
export function installGuard(): void {
  Database.guard = (db: Database) => {
    if (process.env.CMB_NO_GUARD) return;
    const dir = path.resolve(db.dir), k = keyOf(dir);
    let base = baseline.get(dir);
    if (!base || base.key !== k) {
      let b = new Set<string>();
      try { const keep = euroPending; euroPending = null; if (namesPending) useNameList(namesPending); try { b = problemsOf(new Database(dir)); } finally { euroPending = keep; if (namesPending) useNames(dir); } } catch { /* the folder cannot be read: nothing to compare with */ }
      base = { key: k, block: b }; baseline.set(dir, base);
    }
    const now = [...problemsOf(db)], fresh = now.filter(x => !base!.block.has(x));
    if (fresh.length) throw new CMError("Nothing was saved: this change would make the game stop at its start.\n" + fresh.slice(0, 4).join("\n"));
  };
  Database.after = (db: Database) => { try { const dir = path.resolve(db.dir); baseline.set(dir, { key: keyOf(dir), block: problemsOf(db) }); } catch { /* ignore */ } };
}

/** every problem of kinds 1-4 and 7 of the files on disk (for the Validate window) */
export function edPreflight(dir: string): Issues { return preflightIssues(new Database(dir)); }
