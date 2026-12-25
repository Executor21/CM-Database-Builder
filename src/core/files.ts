// New database from a template database, and the ready Excel files for import.
import * as fs from "fs";
import * as path from "path";
import { CMError } from "../cm0102-core/db/binary";
import { Database } from "../cm0102-core/db/database";
import { createBlank } from "../cm0102-core/db/blank";
import * as S from "../cm0102-core/db/schema";
import { makeTemplate } from "../cm0102-core/db/tools";
import { writeTable } from "../cm0102-core/db/tableio";
import { decodeText } from "../cm0102-core/db/text";
import { minClubs, divisionCounts } from "../cm0102-core/db/rules";
import { setupWrite } from "./build4";
import { readExeInfo } from "./names";

/** a database with the clubs, nations and competitions of another one and no people */
export function newDatabase(src: string, out: string): { summary: string[] } {
  const r = createBlank(src, out, { eraseStaff: true, eraseHistory: true } as any), summary = r.summary.slice();
  // injuries, loans and retirements belong to people who are not there any more
  if (fs.existsSync(path.join(out, "player_setup.cfg"))) { try { fs.chmodSync(path.join(out, "player_setup.cfg"), 0o666); } catch { /* ok */ } setupWrite(out, []); summary.push("player_setup.cfg emptied (injuries, loans and retirements of the old people)"); }
  const x = readExeInfo(src).exe, a = path.join(path.dirname(path.resolve(src)), x), b = path.join(path.dirname(path.resolve(out)), x);
  if (x && fs.existsSync(a) && !fs.existsSync(b)) { fs.copyFileSync(a, b); summary.push(`${x} copied: the names it looks for are changed in the template`); }
  return { summary };
}

export type TemplateKind = "clubs" | "nations" | "players" | "nonplayers" | "history";
/** an xlsx to fill in: the Data sheet has the right columns, the other sheets explain them and list the names that the database knows */
export async function importTemplate(dir: string, kind: TemplateKind, file: string): Promise<{ file: string }> {
  if (!/\.xlsx$/i.test(file)) file += ".xlsx";
  if (kind === "players" || kind === "nonplayers") { await makeTemplate(file, kind, false, dir); return { file }; }
  const db = new Database(dir), sort = (l: string[]) => l.filter(Boolean).sort((a, b) => a.localeCompare(b)), counts = divisionCounts(db);
  const cb = fs.existsSync(path.join(dir, "continent.dat")) ? fs.readFileSync(path.join(dir, "continent.dat")) : Buffer.alloc(0);
  const note = (column: string, meaning: string, allowed: string) => ({ column, meaning, allowed });
  const how = note("HOW TO USE", "Fill in the Data sheet, one per row, and keep the first row. Then: Tools > Import From Excel / CSV. If a row is wrong nothing is added and every wrong row is listed.", "");
  const nations = { name: "Nations", cols: ["name"], rows: sort(db.nations.slice()).map(name => ({ name })) };
  if (kind === "clubs") {
    await writeTable(file, ["Name", "Short Name", "Nation", "Division", "Reputation", "Cash"], [], ";", "Data", { sheets: [
      { name: "Notes", cols: ["column", "meaning", "allowed"], rows: [how, note("Name", "Long name of the club, needed. No other club can have it", "up to 50 letters"), note("Short Name", "Empty: the start of the long name", "up to 25 letters"), note("Nation", "Needed, exactly as in the Nations sheet", "a nation"), note("Division", "Exactly as in the Divisions sheet. Empty: no league", "a division"), note("Reputation", "Empty: as a small club of the nation", "0 - 20"), note("Cash", "In pounds", "whole number")] },
      nations, { name: "Divisions", cols: ["name", "clubs now", "clubs needed"], rows: db.comps.map((name, i) => ({ name, "clubs now": counts.get(i) ?? 0, "clubs needed": minClubs(name) || "" })).filter(r => r.name && (r["clubs now"] || r["clubs needed"])).sort((a, b) => a.name.localeCompare(b.name)) }] });
  } else if (kind === "nations") {
    await writeTable(file, ["Name", "Short Name", "Three Letter Name", "Nationality", "Continent", "Copy From"], [], ";", "Data", { sheets: [
      { name: "Notes", cols: ["column", "meaning", "allowed"], rows: [how, note("Name", "Needed. No other nation can have it", "up to 50 letters"), note("Short Name", "Empty: the start of the name", "up to 25 letters"), note("Three Letter Name", "Needed, not used by another nation", "3 letters"), note("Nationality", "What its people are called. Empty: the name", "up to 25 letters"), note("Continent", "Needed when Copy From is empty", "a continent"), note("Copy From", "A nation whose settings (region, standard, coefficients) are copied. Empty: the smallest nation of the continent", "a nation")] },
      { name: "Continents", cols: ["name"], rows: Array.from({ length: Math.floor(cb.length / 198) }, (_, i) => ({ name: decodeText(cb, i * 198 + 4, 27) })) }, nations] });
  } else if (kind === "history") {
    const names = (f: string, z: number) => { const p = path.join(dir, f), b = fs.existsSync(p) ? fs.readFileSync(p) : Buffer.alloc(0); return sort(Array.from({ length: Math.floor(b.length / z) }, (_, i) => decodeText(b, i * z + 4, 51))).map(name => ({ name })); };
    const lead = { ...how, meaning: "Fill in the Data sheet with competitions and the Awards sheet with awards, one season per row, and keep the first row. Then: Tools > Import History." };
    await writeTable(file, ["Competition", "Year", "1st", "2nd", "3rd"], [], ";", "Data", { sheets: [
      { name: "Awards", cols: ["Award", "Year", "1st", "2nd", "3rd"], rows: [] },
      { name: "Notes", cols: ["column", "meaning", "allowed"], rows: [lead, note("Competition, Award", "Needed, exactly as in the sheets with the names", "a name"), note("Year", "Needed: the year in which the season ends. When the database counts the years of a competition in another way, the import finds it and follows", "1850 - 2100"), note("1st", "Needed: the winner", "a club, a nation or a person"), note("2nd, 3rd", "May stay empty", "a club, a nation or a person"), note("People", "Those who are not in the database go in as names only", "")] },
      { name: "Competition Names", cols: ["name"], rows: [...names("club_comp.dat", S.COMP_SIZE), ...names("nation_comp.dat", S.COMP_SIZE)] }, { name: "Award Names", cols: ["name"], rows: names("staff_comp.dat", 101) }, nations, { name: "Clubs", cols: ["name"], rows: sort(db.clubNames.slice(0, db.nDom)).map(name => ({ name })) }] });
  } else throw new CMError("unknown template");
  return { file };
}
