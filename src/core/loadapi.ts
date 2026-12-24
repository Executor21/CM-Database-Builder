// CM Database Builder 2.0: the 16 load checks (loadchecks.ts, shared with the DB Tool) for the Validate window, and their safe fixes.
import { Database, readJournal } from "../cm0102-core/db/database";
import { CMError } from "../cm0102-core/db/binary";
import { loadChecks, fixHistoryWinners, fixEnglishRep, LoadCheck } from "../cm0102-core/db/loadchecks";
import { preflightIssues } from "./preflight";
import { exeSettings } from "./build2";

export function edLoadChecks(dir: string): { checks: LoadCheck[]; euro: string[] } {
  const db = new Database(dir);
  let own = false, names = "";
  try { const s = exeSettings(dir); own = s.renames.length > 0; names = s.exe; } catch { /* no exe settings */ }
  return { checks: loadChecks(db, dir, { ownExe: own, exeNames: names, renamedKeys: 0 }), euro: preflightIssues(db).euro };
}
/** fixes the problems that can be fixed safely: ids hist_key, hist_more, eng_rep, coach_slots */
export function edLoadFix(dir: string, ids: string[]): { done: string[]; backup: string } {
  const j = readJournal(dir); if (j) throw new CMError(`an earlier write to this database was interrupted - restore the backup ${j.backup} first`);
  const db = new Database(dir); if (db.problems.length) throw new CMError("the database is damaged: " + db.problems.join("; "));
  const done: string[] = [];
  for (const id of ids) {
    if (id === "hist_key" || id === "hist_more") { const r = fixHistoryWinners(db, id); done.push(`${r.added} history rows added (${id})`); }
    else if (id === "eng_rep") done.push(`${fixEnglishRep(db)} English clubs raised to reputation 1000`);
    else if (id === "coach_slots") { const r = db.repairDerived(); done.push(`club lists rebuilt (${r.rosters} changed)`); }
  }
  const backup = db.save() ?? "";
  return { done, backup };
}
