// The numbers (club_id, nation1_id, staff_id ...) in an import file are those of the database it was exported from. In another database the same number is
// another club or another person, so a number is used only when it fits the name beside it. Export writes both, that is how we can tell.
import { CMError, loose, norm } from "./binary";

/** the number and name pairs of one kind (clubs, nations, competitions) in a file */
export class FilePairs {
  private byId = new Map<number, Set<string>>(); private byName = new Map<string, Set<number>>();
  private total = 0; private agree = 0;
  /** rows where the number and the name did not agree: the name / the number was used */
  usedName = 0; usedId = 0;
  constructor(private label: string, rows: Record<string, string>[], cols: string[], private namesOf: (id: number) => string[], private lookup: Map<string, number>) {
    for (const r of rows) for (const c of cols) {
      const t = (r[c + "_id"] ?? "").trim(), n = norm(r[c === "club_row" ? "long_name" : c] ?? ""); if (!/^\d+$/.test(t) || !n) continue;
      const id = parseInt(t, 10), a = this.byId.get(id), b = this.byName.get(n);
      if (a) a.add(n); else this.byId.set(id, new Set([n]));
      if (b) b.add(id); else this.byName.set(n, new Set([id]));
    }
    for (const [id, names] of this.byId) { this.total++; if ([...names].some(n => this.fits(id, n))) this.agree++; }
  }
  private fits(id: number, name: string): boolean { return this.namesOf(id).some(x => x !== "" && (norm(x) === norm(name) || (loose(x) !== "" && loose(x) === loose(name)))); }
  /** a file of another database (enough pairs to say so) */
  get other(): boolean { return this.total >= 20 && this.agree < this.total * 0.98; }
  /** the number to use, or null: go by the name. `current` = the record's present number (an existing person or club) */
  pick(id: number, name: string, current?: number): number | null {
    if (id < 0 || !name.trim() || this.fits(id, name)) return id;
    const n = norm(name), target = this.lookup.get(n);
    // the file has this number with its right name in another row, or this name with its right number: it is a file of this database and the number was changed by hand
    if ([...this.byId.get(id) ?? []].some(x => this.fits(id, x)) || [...this.byName.get(n) ?? []].some(x => this.fits(x, name))) { this.usedId++; return id; }
    if (target === undefined) {   // the name is not here: renamed since the export, or a file of another database
      if (this.total >= 20 && !this.other && this.namesOf(id).some(x => x)) { this.usedId++; return id; }
      this.usedName++; return null;
    }
    if (current === target && !this.other) throw new CMError(`${this.label} is "${name}" but ${this.label}_id ${id} is ${this.namesOf(id)[0] ? `"${this.namesOf(id)[0]}"` : "nobody"} in this database: empty the one that is wrong`);
    this.usedName++; return null;
  }
  notes(what: string): string[] {
    const out: string[] = [];
    if (this.usedName) out.push(`${this.usedName} rows: the ${what} number of the file belongs to another ${what} in this database, so the name was used.`);
    if (this.usedId) out.push(`${this.usedId} rows: the ${what} number and the ${what} name do not agree; the number was used.`);
    return out;
  }
}
