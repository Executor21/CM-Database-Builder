// Many people at once: delete, change, paste attributes. Every write goes through the checked saving of the core (backup, verification).
import { CONFIG } from "../cm0102-core/db/config";
import * as fs from "fs";
import * as path from "path";
import { CMError, norm } from "../cm0102-core/db/binary";
import { Database } from "../cm0102-core/db/database";
import { edDelete, edSave, EdKind, EdSaveResult } from "../cm0102-core/db/editor";
import { staffRow } from "../cm0102-core/db/rows";
import * as S from "../cm0102-core/db/schema";
import { setupLines, setupWrite } from "./build4";

/** Deletes people: their career lines, their titles and their lines in player_setup.cfg go too; the others get new numbers everywhere. */
export function bulkDelete(dir: string, ids: number[]): { removed: number; remaining: number; notes: string[]; backup: string } {
  const list = [...new Set(ids)]; if (!list.length) throw new CMError("nobody is selected");
  const db = new Database(dir);
  if (list.length >= db.nStaff) throw new CMError("one person has to stay: the game cannot read a database without people");
  const nm = (d: Database, i: number) => { const o = d.so(i), b = d.sbuf; return [["first", S.S_FIRST], ["common", S.S_COMMON], ["second", S.S_SECOND]].map(([k, off]) => norm(d.nameText(k as S.NameKind, b.readInt32LE(o + (off as number))))).join("|"); };
  const gone = new Set(list.map(i => nm(db, i))), one = list.length === 1 ? db.fullName(list[0]) : "";
  const r = edDelete(dir, list), notes = [one ? `${one} was deleted.` : `${r.removed} people were deleted, ${r.remaining} are left.`];
  if (r.titlesCleared) notes.push(`${r.titlesCleared} places in the award history are empty now.`);
  if (fs.existsSync(path.join(dir, "player_setup.cfg"))) {
    const s = setupLines(dir).lines, key = (l: { fields: string[] }) => l.fields.slice(0, 3).map(norm).join("|"), hit = s.filter(l => gone.has(key(l)));
    if (hit.length) {
      const c = new Database(dir), still = new Set<string>(); for (let i = 0; i < c.nStaff; i++) { const k = nm(c, i); if (gone.has(k)) still.add(k); }
      const keep = s.filter(l => !gone.has(key(l)) || still.has(key(l)));
      if (keep.length < s.length) { setupWrite(dir, keep); notes.push(`${s.length - keep.length} of their lines were taken out of player_setup.cfg.`); }
    }
  }
  return { removed: r.removed, remaining: r.remaining, notes, backup: r.backup };
}

export interface BulkChange { field: string; mode: "set" | "add" | "sub" | "pct"; value: string }
const TEXT = ["club", "nation1", "nation2", "contract_start", "contract_end"];
/** Sets, raises or lowers fields of many people. "age" moves the date of birth by whole years. A number that would leave its range stops at its edge. */
export async function bulkChange(dir: string, kind: EdKind, ids: number[], changes: BulkChange[]): Promise<EdSaveResult & { changed: number; notes: string[] }> {
  if (!ids.length) throw new CMError("nobody is selected"); if (!changes.length) throw new CMError("choose what to change");
  const all = [...(kind === "players" ? S.PLAYER_FIELDS : S.NONPLAYER_FIELDS), ...S.STAFF_FIELDS];
  for (const c of changes) {
    const isNum = c.field === "age" || all.some(f => f.name === c.field);
    if (!isNum && !TEXT.includes(c.field)) throw new CMError(`${c.field} cannot be changed for many people at once`);
    if (!isNum && c.mode !== "set") throw new CMError("only numbers can be raised or lowered");
    if (isNum && (String(c.value).trim() === "" || !Number.isFinite(Number(c.value)))) throw new CMError(`"${c.value}" is not a number`);
    if (c.field === "age" && !Number.isInteger(Number(c.value))) throw new CMError("the age must be a whole number");
  }
  const db = new Database(dir), edits: { staff_id: number; kind: EdKind; fields: Record<string, string> }[] = []; let paUp = 0;
  for (const sid of new Set(ids)) {
    const row = staffRow(db, sid, kind), fields: Record<string, string> = {};
    for (const c of changes) {
      if (c.field === "age") {
        const m = /^(\d{4})(-\d{2}-\d{2})$/.exec(String(row.dob)); if (!m) continue;
        const after = m[2] > "-07-01" ? 1 : 0, age = CONFIG.startYear - +m[1] - after, n = Number(c.value);
        const next = Math.max(14, Math.min(80, c.mode === "add" ? age + n : c.mode === "sub" ? age - n : c.mode === "pct" ? Math.round(age * (1 + n / 100)) : n)); if (next === age) continue;
        const y = CONFIG.startYear - next - after; fields.dob = `${y}${m[2] === "-02-29" ? "-02-28" : m[2]}`; fields.year_of_birth = String(y); continue;
      }
      const f = all.find(x => x.name === c.field);
      if (!f) { const v = c.value.trim() || "none"; if (norm(String(row[c.field] ?? "")) !== norm(c.value.trim())) fields[c.field] = v; continue; }
      const cur = Number(row[c.field] ?? 0), n = Number(c.value);
      if (c.mode !== "set" && cur < 0) continue;   // PA -1 and -2 are random potentials, not numbers to add to
      const next = Math.max(c.mode === "set" ? f.lo : Math.max(0, f.lo), Math.min(f.hi, Math.round(c.mode === "add" ? cur + n : c.mode === "sub" ? cur - n : c.mode === "pct" ? cur * (1 + n / 100) : n)));
      if (next !== cur) fields[c.field] = String(next);
    }
    const ca = Number(fields.ca ?? row.ca), pa = Number(fields.pa ?? row.pa);
    if ((fields.ca !== undefined || fields.pa !== undefined) && pa >= 0 && ca > pa) { fields.pa = String(ca); paUp++; }
    if (Object.keys(fields).length) edits.push({ staff_id: sid, kind, fields });
  }
  if (!edits.length) return { ok: true, errors: [], saved: [], newIds: [], backups: [], changed: 0, notes: ["Nothing to change: everybody has these values already."] };
  const r = await edSave(dir, { edits });
  return { ...r, changed: r.ok ? edits.length : 0, notes: r.ok ? [`${edits.length} people were changed.`, ...(paUp ? [`The potential of ${paUp} of them was raised to their ability.`] : [])] : [] };
}

const isIn = (l: [string, number][]) => (n: string) => l.some(x => x[0] === n);
const GROUPS: Record<string, (n: string) => boolean> = {
  ability: n => ["ca", "pa", "home_rep", "current_rep", "world_rep"].includes(n), attributes: isIn(S.ATTRS), positions: isIn(S.POSITIONS),
  traits: n => ["adaptability", "ambition", "determination", "loyalty", "pressure", "professionalism", "sportsmanship", "temperament"].includes(n),
};
/** gives other people the attributes of one person (players to players, staff to staff) */
export async function copyAttributes(dir: string, kind: EdKind, from: number, to: number[], groups: string[]): Promise<EdSaveResult & { notes: string[] }> {
  const ids = [...new Set(to)].filter(i => i !== from); if (!ids.length) throw new CMError("choose somebody else to paste to"); if (!groups.length) throw new CMError("choose what to paste");
  const db = new Database(dir), src = staffRow(db, from, kind), fields: Record<string, string> = {};
  const staffOnly = new Set(["squad_number", "formation_preferred"]);
  for (const f of [...(kind === "players" ? S.PLAYER_FIELDS : S.NONPLAYER_FIELDS), ...S.STAFF_FIELDS]) {
    if (staffOnly.has(f.name) || f.name.startsWith("pref_")) continue;
    const g = kind === "nonplayers" && groups.includes("attributes") && S.NONPLAYER_FIELDS.includes(f) && f.lo === 0 && f.hi === 20;
    if (g || groups.some(x => GROUPS[x]?.(f.name))) fields[f.name] = String(src[f.name]);
  }
  for (const i of ids) if (kind === "players" ? db.po(i) < 0 : !db.hasNp(i)) throw new CMError(`${db.fullName(i)} is not ${kind === "players" ? "a player" : "staff"}`);
  const r = await edSave(dir, { edits: ids.map(i => ({ staff_id: i, kind, fields })) });
  return { ...r, notes: r.ok ? [`${ids.length === 1 ? db.fullName(ids[0]) : ids.length + " people"} got the attributes of ${db.fullName(from)}.`] : [] };
}
