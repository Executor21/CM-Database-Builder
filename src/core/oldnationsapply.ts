// Old Nations for the window: each old nation is a few writes (oldnations.ts for the rows, clubs and people, swap.ts for its league), and the names that the
// exe looks for join the list from which the game exe is made. `logged` keeps all of it together as one change for Undo.
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { CMError, norm } from "../cm0102-core/db/binary";
import { writeOldNation, takeCompetitions, OldNationArgs, OldNationRename } from "../cm0102-core/db/oldnations";
import { placeOfNation, orderWith, redealLeague, previewNationSwap } from "../cm0102-core/db/swap";
import { placeFor } from "../cm0102-core/db/places";
import { Database, readJournal } from "../cm0102-core/db/database";
import { euroPlacesPatch, EURO_PLACES } from "../cm0102-core/db/europlaces";
import { readNames, writeNames, setExePatch, useNames, RenameEntry, NAMES_FILE } from "./names";
import { exeKeySlots } from "./exekeys";
import { setEuroPending, setNamesPending } from "./preflight";
import { swapApply } from "./swapapply";
export { oldNationChoices } from "../cm0102-core/db/oldnations";

export interface OldNationReport {
  nation: string; renames: OldNationRename[]; clubs: number; people: number; cities: number; titles: number; parts: string[]; /** whose league it plays in, "" = none */ place: string;
  divisions: { name: string; clubs: string[] }[]; /** clubs that came from the nations of today */ joined: string[]; notes: string[];
}
const exeFinds = (kind: string, name: string) => exeKeySlots().some(s => s.kind === kind && s.names.some(n => norm(n) === norm(name)));
/** the list of names for the exe after these renames, all of them at once: Russia and Soviet Union change places */
function nextNames(old: RenameEntry[], renames: OldNationRename[]): RenameEntry[] {
  const done = new Set<RenameEntry>(), add: RenameEntry[] = [];
  for (const r of renames) { const e = old.find(x => x.kind === r.kind && norm(x.to) === norm(r.from)), orig = e?.from ?? r.from; if (e) done.add(e); if (exeFinds(r.kind, orig) && norm(orig) !== norm(r.to)) add.push({ kind: r.kind, from: orig, to: r.to }); }
  return [...old.filter(x => !done.has(x)), ...add];
}

function one(dir: string, a: OldNationArgs): OldNationReport {
  const before = readNames(dir), cfg = path.join(dir, "euro.cfg"); let euro: string | null = null;
  let r; try {
    r = writeOldNation(dir, a, (renames, text) => {
      euro = text; const next = nextNames(before, renames);
      if (text !== null) { fs.accessSync(cfg, fs.constants.R_OK); try { fs.chmodSync(cfg, 0o666); } catch { /* the write says it */ } }
      if (renames.length) { writeNames(dir, next); setNamesPending(before); useNames(dir); }
      setEuroPending(text);
    });
  } finally { setEuroPending(null); setNamesPending(null); }
  if (euro !== null) fs.writeFileSync(cfg, euro, "latin1");
  const db = new Database(dir), out: OldNationReport = { nation: r.nation, renames: r.renames, clubs: r.clubs, people: r.people, cities: r.cities, titles: r.titles, parts: r.parts, place: "", divisions: [], joined: r.joined.map(c => db.clubNames[c]), notes: r.notes };
  // ---- the league: the clubs that came are dealt in, or it takes the place of another nation
  let place = placeOfNation(dir, r.nation); const p = placeFor(r.nation);
  if (r.source && placeOfNation(dir, r.source)) { redealLeague(dir, r.source, orderWith(dir, r.source, [])); out.notes.push(`${r.source} plays without these clubs: its divisions are filled from its other clubs.`); }
  if (place) { if (r.left.length) throw new CMError(`${r.left[0]} has a league of its own in this database: give its place to another nation first (Swap League Or Nation)`); if (r.joined.length) out.divisions = redealLeague(dir, r.nation, orderWith(dir, r.nation, r.joined)).divisions; }
  else {
    const slot = r.left[0] ?? (a.league && p ? p.slot : ""); if (r.left.length > 1) throw new CMError(`${r.left.join(" and ")} have leagues of their own in this database: give the place of one of them to another nation first (Swap League Or Nation)`);
    if (slot) {
      const base = p && norm(placeOfNation(dir, slot)) === norm(p.slot) ? p.names : undefined, from = placeOfNation(dir, slot);
      const order = orderWith(dir, r.nation, r.joined), args = { slot, nation: r.nation, names: base, order }; let s, shown; try { shown = previewNationSwap(dir, args).sides[0]; s = swapApply(dir, args); } catch (e: any) { throw new CMError(String(e?.message ?? e)); /* not only the swap goes back */ } useNames(dir);
      place = from; out.divisions = shown.divisions; out.notes.push(...s.notes.slice(1).filter(n => !/ is no longer playable/.test(n)));
      if (!r.parts.includes(slot)) out.notes.push(`${slot} has no league after that. Its clubs, players and national team stay in the game.`);
    }
    if (r.left.length) takeCompetitions(dir, r.nation, r.left);
  }
  out.place = place; if (!place) out.notes.push(`${r.nation} has no league in the game: its clubs play in the European cups and friendly matches, and its national team plays as always.`);
  return out;
}

/** The old nations that are asked for, one after the other. When any part fails, `logged` puts everything back. */
export function oldNationsApply(dir: string, list: OldNationArgs[]): { reports: OldNationReport[]; notes: string[] } {
  if (!list.length) throw new CMError("choose at least one nation"); const reports = list.map(a => one(dir, a));
  // fewer nations of Europe with clubs: the exe has to give the others more places in the European cups
  if (reports.some(r => r.clubs)) { const e = euroPlacesPatch(new Database(dir)); if (e.short) throw new CMError("too few nations of Europe would have clubs: the European cups could not be filled and the game would stop at its start"); setExePatch(dir, EURO_PLACES, e.patch); if (e.patch) reports[reports.length - 1].notes.push(`${e.patch.note}. The new game exe has it.`); }
  return { reports, notes: reports.map(r => `${r.nation}: ${r.clubs} clubs and ${r.people} people came to it, ${r.renames.filter(x => x.kind !== "nation").length} competitions and awards have new names.`) };
}
/** what would change: the same work on a copy in the temporary folder, so what is shown is what comes */
export function previewOldNations(dir: string, list: OldNationArgs[]): { reports: OldNationReport[] } {
  const j = readJournal(dir); if (j) throw new CMError(`an earlier write to this database was interrupted - restore the backup ${j.backup} first`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cm-old-nations-"));
  try { for (const f of fs.readdirSync(dir)) if (/\.(dat|cfg)$/i.test(f) || f === NAMES_FILE) { const p = path.join(dir, f); if (fs.statSync(p).isFile()) { fs.copyFileSync(p, path.join(tmp, f)); fs.chmodSync(path.join(tmp, f), 0o666); } } useNames(tmp); return { reports: oldNationsApply(tmp, list).reports }; }
  finally { useNames(dir); fs.rmSync(tmp, { recursive: true, force: true }); }
}
