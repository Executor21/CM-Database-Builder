// CM Players And Staff Pool: every person of all databases once, with his whole career, in one file next to the program (never inside the exe).
// The file is only read. What the user adds or corrects goes to a small file of his own next to it ("<pool> - My Changes.json"), so a newer pool file keeps his work.
// File: "CMPOOL1\n", length of the header, header (JSON: the sections with name, type, size, place), sections (deflate), records in blocks (read one by one when a person is opened).
import * as fs from "fs";
import * as path from "path";
import * as zlib from "zlib";
import { CMError } from "../cm0102-core/db/binary";
import { jobInSeason, longGap, LONGEST_GAP } from "./poolseason";

export const plain = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/ø/g, "o").replace(/ß/g, "ss").replace(/æ/g, "ae").replace(/đ/g, "d").replace(/ð/g, "d").replace(/þ/g, "th").replace(/ł/g, "l").replace(/œ/g, "oe").replace(/ı/g, "i").replace(/[^a-z0-9]+/g, " ").trim();
type Arr = Uint8Array | Uint16Array | Int16Array | Uint32Array;
interface Head { version: number; made: string; people: number; clubs: number; lines: number; records: number; chunk: number; width: number; sections: [string, string, number, number, number][]; recordsAt: number; recordOffsets: number[]; sources: [number, string, number][] }
/** where a line of a career comes from (they add up) */
export const SRC = { career: 1, squad: 2, wikipedia: 4, wikidata: 8, squads: 16, mine: 32, other: 64 };
export const JOB_PLAYER = 11;
export const playsAs = (job: number): boolean => job >= 11 && job <= 15;
export interface Line { year: number; club: string; nation: string; job: number; loan: boolean; apps: number; goals: number; src: number }
export interface Fields { first: string; second: string; common: string; /** YYYY-MM-DD or "" */ dob: string; /** year of birth when the day is not known, 0 = not known */ yob: number; nation: string; /** 0 = not known, 1 goalkeeper .. 7 striker */ pos: number; caps: number; goals: number; /** 0 = as in the databases */ ca: number; pa: number }
/** one entry of the user's file. n: a person of his own, f: fields he changed, l: the whole career as he left it, d: taken out, j: the person he is joined with, was: who it was (to find him again in a newer pool) */
interface Entry { n?: 1; f?: Partial<Fields>; l?: Line[]; d?: 1; j?: number; was?: [string, string] }
interface Step { what: string; old: Record<string, Entry | 1 | null> }
interface Mine { v: 1; e: Record<string, Entry | 1>; undo: Step[]; redo: Step[] }
export interface Row { id: number; name: string; born: string; nation: string; pos: number; job: number; club: string; ca: number; from: number; to: number; mine: boolean }
export interface Query { text?: string; season?: number; club?: string; nation?: string; role?: "" | "player" | "staff"; pos?: number; mine?: boolean; /** only careers with a time without a club that is too long */ gap?: boolean; sort?: "name" | "ability" }
export interface PoolRecord { year: number; source: number; nation1: string; nation2: string; /** 1 has a player record, 2 has a staff record */ kind: number; staff: Buffer; player: Buffer; nonplayer: Buffer }
export interface PersonView extends Fields { id: number; name: string; mine: boolean; isNew: boolean; joined: { id: number; name: string }[]; lines: Line[]; /** seasons between that no source knows: what the Time Machine takes for them */ guesses: Line[]; /** the longest time without a season as a player, when it is too long for one career */ gap: [number, number]; /** ability in each database that has him */ records: { year: number; source: string; ca: number; pa: number; pos: number; staffCa: number }[] }

const MINE_FIRST = 4294967296, KEEP_STEPS = 100;
const isoOf = (y: number, d: number): string => (d < 0 || !y ? "" : new Date(Date.UTC(y, 0, 1 + d)).toISOString().slice(0, 10));
const goodDate = (s: string): boolean => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s); if (!m) return false; const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])); return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] && +m[1] > 1850; };
const showName = (f: { first: string; second: string; common: string }): string => f.common || (f.first + " " + f.second).trim();

export class Pool {
  readonly head: Head; private readonly fd: number; private readonly base: number; private readonly cache = new Map<string, Arr>();
  private readonly texts: string[]; private keys: string[] | null = null; private order: Uint32Array | null = null; private readonly at = new Map<number, number>();
  mine: Mine = { v: 1, e: {}, undo: [], redo: [] }; readonly mineFile: string;
  /** people of the pool that the user's file changes: they are looked at one by one */ private touched = new Uint8Array(0); /** joined with somebody: who is under whom */ private under = new Map<number, number[]>();
  private last: { key: string; ids: number[] } | null = null; private blocks = new Map<number, Buffer>(); private readonly clubKey = new Map<string, number[]>();
  lost: string[] = [];
  constructor(readonly file: string) {
    this.fd = fs.openSync(file, "r");
    try {
      const h = Buffer.alloc(12); fs.readSync(this.fd, h, 0, 12, 0); if (h.toString("latin1", 0, 8) !== "CMPOOL1\n") throw new CMError("this is not a CM Players And Staff Pool file");
      const n = h.readUInt32LE(8), j = Buffer.alloc(n); fs.readSync(this.fd, j, 0, n, 12); this.head = JSON.parse(j.toString("utf8")); if (this.head.version !== 1) throw new CMError("this pool file is for a newer CM Database Builder"); this.base = 12 + n;
      if (fs.fstatSync(this.fd).size < this.base + this.head.recordsAt + this.head.recordOffsets[this.head.recordOffsets.length - 1]) throw new CMError("the pool file is not whole: copy or download it again");
      const t = this.raw("text"); this.texts = t.toString("utf8").split("\n"); const ids = this.a("p.id"); for (let i = 0; i < ids.length; i++) this.at.set(ids[i], i);
    } catch (e) { fs.closeSync(this.fd); throw e; }
    this.mineFile = path.join(path.dirname(file), path.basename(file).replace(/\.cmpool$/i, "") + " - My Changes.json"); this.takeOld(); this.readMine();
  }
  /** up to 1.9 the pool had the name "Players And Staff Pool": the changes of the user next to it come along by themselves (his old file stays) */
  private takeOld(): void {
    const old = path.join(path.dirname(this.file), "Players And Staff Pool - My Changes.json"); if (!/^CM Players And Staff Pool\.cmpool$/i.test(path.basename(this.file)) || fs.existsSync(this.mineFile) || !fs.existsSync(old)) return;
    try { fs.copyFileSync(old, this.mineFile, fs.constants.COPYFILE_EXCL); } catch (e: any) { throw new CMError(`your changes in "${old}" could not be taken over (${e?.code ?? e?.message}): the folder of the pool must not be read only`); }
  }
  close(): void { try { fs.closeSync(this.fd); } catch { /* closed */ } }
  private raw(name: string): Buffer { const s = this.head.sections.find(x => x[0] === name); if (!s) throw new CMError(`the pool file has no part "${name}"`); const b = Buffer.alloc(s[4]); fs.readSync(this.fd, b, 0, s[4], this.base + s[3]); return zlib.inflateRawSync(b); }
  /** one column of the file, kept in memory from the first time on */
  a(name: string): Arr { let c = this.cache.get(name); if (!c) { const b = this.raw(name), t = this.head.sections.find(x => x[0] === name)![1], ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; c = t === "u1" ? new Uint8Array(ab) : t === "u2" ? new Uint16Array(ab) : t === "i2" ? new Int16Array(ab) : new Uint32Array(ab); this.cache.set(name, c); } return c; }
  private s(column: string, i: number): string { return this.texts[this.a(column)[i]]; }
  private nation(i: number): string { return this.texts[this.a("n.name")[i]] ?? ""; }
  has(name: string): boolean { return this.head.sections.some(s => s[0] === name); }
  /** place of a person's first record in the file */ place(id: number): number { const i = this.at.get(id); return i === undefined ? -1 : this.a("r.start")[i]; }
  /** does the user's file say something about the person with this place in the file? */ changed(i: number): boolean { return this.touched[i] === 1; }
  /** the people that the user added or changed, without those he took out or joined with another */ mineIds(): number[] { return this.find({ mine: true }); }
  /** all names of every club, its own first */ clubTexts(): { names: string[]; nation: string }[] { return Array.from({ length: this.head.clubs }, (_, i) => ({ names: this.clubNames(i), nation: this.s("t.nation", i) })); }
  get size(): number { return this.head.people; }

  // ---------------------------------------------------------------- the user's file
  private readMine(): void {
    if (fs.existsSync(this.mineFile)) {
      let m: Mine; try { m = JSON.parse(fs.readFileSync(this.mineFile, "utf8")); } catch { throw new CMError(`the file with your changes cannot be read: ${this.mineFile}. Move it to another folder to open the pool without it.`); }
      if (m?.v !== 1 || typeof m.e !== "object") throw new CMError(`the file with your changes is for a newer CM Database Builder: ${this.mineFile}`); this.mine = { v: 1, e: m.e, undo: m.undo ?? [], redo: m.redo ?? [] };
    }
    // a newer pool can give somebody another number: he is found again by name and date of birth
    const gone = Object.entries(this.mine.e).filter(([k, e]) => e !== 1 && !e.n && !k.includes("|") && !this.at.has(Number(k))) as [string, Entry][], to = new Map<number, number>();
    if (gone.length) {
      const want = new Map(gone.filter(([, e]) => e.was).map(([k, e]) => [plain(e.was![0]) + "|" + e.was![1], k])), n = this.size;
      for (let i = 0; i < n && want.size; i++) { const f = this.baseFields(i), k = plain(showName(f)) + "|" + (f.dob || f.yob), o = want.get(k); if (o) { to.set(Number(o), this.a("p.id")[i]); want.delete(k); } }
      for (const [k, e] of gone) { const t = to.get(Number(k)); delete this.mine.e[k]; if (t !== undefined) this.mine.e[String(t)] = e; else this.lost.push(e.was ? `${e.was[0]} (${e.was[1]})` : k); }
      for (const e of Object.values(this.mine.e)) if (e !== 1 && e.j !== undefined && to.has(e.j)) e.j = to.get(e.j);
      for (const k of Object.keys(this.mine.e)) if (k.includes("|")) { const p = k.split("|").map(x => to.get(Number(x)) ?? Number(x)), q = p.join("|"); if (q !== k) { delete this.mine.e[k]; this.mine.e[q] = 1; } }
      this.mine.undo = []; this.mine.redo = [];
    }
    this.index();
  }
  private index(): void {
    this.touched = new Uint8Array(this.size); this.under = new Map(); this.last = null;
    for (const [k, e] of Object.entries(this.mine.e)) { if (e === 1) continue; const id = Number(k), i = this.at.get(id); if (i !== undefined) this.touched[i] = 1; if (e.j !== undefined) { const t = this.top(e.j), l = this.under.get(t); if (l) l.push(id); else this.under.set(t, [id]); const q = this.at.get(t); if (q !== undefined) this.touched[q] = 1; } }
  }
  private top(id: number): number { for (let k = 0; k < 50; k++) { const e = this.entry(id); if (!e || e.j === undefined) return id; id = e.j; } return id; }
  private entry(id: number): Entry | undefined { const e = this.mine.e[String(id)]; return e === 1 ? undefined : e; }
  private write(): void { const t = this.mineFile + ".tmp"; fs.writeFileSync(t, JSON.stringify(this.mine)); fs.renameSync(t, this.mineFile); }
  /** changes entries as one step that can be undone; when the file cannot be written nothing changes */
  private change(what: string, to: Record<string, Entry | 1 | null>): void {
    const old: Step["old"] = {}; for (const k of Object.keys(to)) old[k] = this.mine.e[k] ?? null;
    const was = this.mine; this.mine = { v: 1, e: { ...was.e }, undo: [...was.undo, { what, old }].slice(-KEEP_STEPS), redo: [] };
    for (const [k, e] of Object.entries(to)) if (e === null) delete this.mine.e[k]; else this.mine.e[k] = e;
    try { this.write(); } catch (e: any) { this.mine = was; throw new CMError(`your changes cannot be written to ${this.mineFile}: ${e?.message ?? e}`); }
    this.index();
  }
  private step(from: "undo" | "redo", to: "undo" | "redo"): string {
    const was = this.mine, s = was[from][was[from].length - 1]; if (!s) throw new CMError(from === "undo" ? "there is nothing to undo" : "there is nothing to redo");
    const e = { ...was.e }, old: Step["old"] = {}; for (const [k, v] of Object.entries(s.old)) { old[k] = e[k] ?? null; if (v === null) delete e[k]; else e[k] = v; }
    this.mine = { v: 1, e, undo: was.undo, redo: was.redo, [from]: was[from].slice(0, -1), [to]: [...was[to], { what: s.what, old }].slice(-KEEP_STEPS) } as Mine;
    try { this.write(); } catch (x) { this.mine = was; throw x; } this.index(); return s.what;
  }
  undo(): string { return this.step("undo", "redo"); }
  redo(): string { return this.step("redo", "undo"); }

  // ---------------------------------------------------------------- one person
  private baseFields(i: number): Fields { const d = this.a("p.day")[i]; return { first: this.s("p.first", i), second: this.s("p.second", i), common: this.s("p.common", i), dob: isoOf(this.a("p.year")[i], d), yob: d < 0 ? this.a("p.yob")[i] : 0, nation: this.nation(this.a("p.nation")[i]), pos: this.posOf(i), caps: this.a("p.caps")[i], goals: this.a("p.goals")[i], ca: 0, pa: 0 }; }
  private posOf(i: number): number { const s = this.a("r.start"), p = this.a("r.pos"); for (let k = s[i + 1] - 1; k >= s[i]; k--) if (p[k]) return p[k]; return this.a("p.pos")[i]; }
  private bestOf(i: number): number { const s = this.a("r.start"), c = this.a("r.ca"), n = this.a("r.npca"); let b = 0, m = 0; for (let k = s[i]; k < s[i + 1]; k++) { if (c[k] <= 200 && c[k] > b) b = c[k]; if (n[k] <= 200 && n[k] > m) m = n[k]; } return b || m; }
  private baseLines(i: number): Line[] { const s = this.a("c.start"), out: Line[] = []; for (let k = s[i]; k < s[i + 1]; k++) { const c = this.a("c.club")[k], j = this.a("c.job")[k]; out.push({ year: 1900 + this.a("c.year")[k], club: this.s("t.name", c), nation: this.s("t.nation", c), job: j & 127, loan: j > 127, apps: this.a("c.apps")[k], goals: this.a("c.goals")[k], src: this.a("c.src")[k] }); } return out; }
  private exists(id: number): boolean { return this.at.has(id) || !!this.entry(id)?.n; }
  private blank(): Fields { return { first: "", second: "", common: "", dob: "", yob: 0, nation: "", pos: 0, caps: 0, goals: 0, ca: 0, pa: 0 }; }
  fields(id: number): Fields {
    const i = this.at.get(id), e = this.entry(id), f: Fields = { ...(i === undefined ? this.blank() : this.baseFields(i)), ...e?.f };
    // what is empty is taken from the people who were joined with him
    for (const u of this.under.get(id) ?? []) { const g = this.fields(u); if (!f.dob && g.dob) { f.dob = g.dob; f.yob = 0; } else if (!f.dob && !f.yob) f.yob = g.yob; for (const k of ["nation", "common", "pos", "caps", "goals", "ca", "pa"] as const) if (!f[k]) (f as any)[k] = g[k]; }
    return f;
  }
  lines(id: number): Line[] {
    const i = this.at.get(id), own = this.entry(id)?.l ?? (i === undefined ? [] : this.baseLines(i)), u = this.entry(id)?.l ? [] : this.under.get(id) ?? []; if (!u.length) return own;
    const m = new Map<string, Line>(); for (const l of [own, ...u.map(x => this.lines(x))].flat()) { const k = `${l.year}|${l.club}|${l.nation}|${l.job}|${l.loan}`, o = m.get(k); m.set(k, o ? { ...o, apps: Math.max(o.apps, l.apps), goals: Math.max(o.goals, l.goals), src: o.src | l.src } : l); }
    return [...m.values()].sort((a, b) => a.year - b.year);
  }
  /** the numbers of the people whose records are his */
  private parts(id: number): number[] { return [id, ...(this.under.get(id) ?? [])].map(x => this.at.get(x)).filter((x): x is number => x !== undefined); }
  recordsOf(id: number): PoolRecord[] {
    const out: PoolRecord[] = [], s = this.a("r.start"), W = this.head.width, CH = this.head.chunk;
    for (const i of this.parts(id)) for (let k = s[i]; k < s[i + 1]; k++) {
      const c = Math.floor(k / CH); let b = this.blocks.get(c); if (!b) { const o = this.head.recordOffsets, z = Buffer.alloc(o[c + 1] - o[c]); fs.readSync(this.fd, z, 0, z.length, this.base + this.head.recordsAt + o[c]); b = zlib.inflateRawSync(z); if (this.blocks.size > 60) this.blocks.delete(this.blocks.keys().next().value!); this.blocks.set(c, b); }
      const n = b.length / W, r = Buffer.alloc(W); for (let j = 0; j < W; j++) r[j] = b[j * n + (k - c * CH)];
      out.push({ year: 1900 + this.a("r.year")[k], source: this.a("r.src")[k], nation1: this.nation(this.a("r.nat1")[k]), nation2: this.nation(this.a("r.nat2")[k]), kind: this.a("r.kind")[k], staff: r.subarray(0, 21), player: r.subarray(21, 86), nonplayer: r.subarray(86, 150) });
    }
    return out.sort((a, b) => a.year - b.year);
  }
  person(id: number): PersonView {
    id = this.top(id); if (!this.exists(id)) throw new CMError("this person is not in the pool"); const f = this.fields(id), e = this.entry(id), s = this.a("r.start"), rec: PersonView["records"] = [], src = new Map(this.head.sources.map(x => [x[0], x[1].replace(/^B /, "")]));
    const u = (v: number) => (v > 200 ? v - 256 : v); for (const i of this.parts(id)) for (let k = s[i]; k < s[i + 1]; k++) rec.push({ year: 1900 + this.a("r.year")[k], source: src.get(this.a("r.src")[k]) ?? "", ca: this.a("r.ca")[k], pa: u(this.a("r.pa")[k]), pos: this.a("r.pos")[k], staffCa: this.a("r.npca")[k] });
    return { ...f, id, name: showName(f), mine: !!e || this.under.has(id), isNew: !!e?.n, joined: (this.under.get(id) ?? []).map(x => ({ id: x, name: showName(this.fields(x)) })), ...this.guesses(id, f), records: rec.sort((a, b) => a.year - b.year) };
  }

  private guesses(id: number, f: Fields): Pick<PersonView, "lines" | "guesses" | "gap"> {
    const lines = this.lines(id), guesses: Line[] = [], have = new Set(lines.map(l => l.year)), born = f.dob ? +f.dob.slice(0, 4) : f.yob, text = lines.map(l => ({ ...l, club: joinClub(l.club, l.nation) }));
    if (lines.length) for (let y = lines[0].year + 1; y < lines[lines.length - 1].year; y++) { if (have.has(y)) continue; const j = jobInSeason(text, born, y); if (j) guesses.push({ year: y, ...splitClub(j.club), job: j.job, loan: false, apps: 0, goals: 0, src: 0 }); }
    return { lines, guesses, gap: longGap(lines) };
  }

  // ---------------------------------------------------------------- the list
  private norms(): string[] { return this.keys ??= this.texts.map(plain); }
  /** all people in the order of their names */
  private byName(): Uint32Array {
    if (this.order) return this.order; const k = this.norms(), n = this.size, ord = Array.from({ length: k.length }, (_, i) => i).sort((a, b) => (k[a] < k[b] ? -1 : k[a] > k[b] ? 1 : 0)), rank = new Uint32Array(k.length); let r = 0; ord.forEach((t, i) => { if (i && k[t] !== k[ord[i - 1]]) r++; rank[t] = r; });
    const f = this.a("p.first"), s = this.a("p.second"), c = this.a("p.common"), pass = (from: Uint32Array, key: (i: number) => number) => { const cnt = new Uint32Array(r + 2), out = new Uint32Array(n); for (let i = 0; i < n; i++) cnt[key(i) + 1]++; for (let i = 0; i <= r; i++) cnt[i + 1] += cnt[i]; for (let i = 0; i < n; i++) { const p = from[i]; out[cnt[key(p)]++] = p; } return out; };
    return this.order = pass(pass(Uint32Array.from({ length: n }, (_, i) => i), i => (c[i] ? 0 : rank[s[i]])), i => (c[i] ? rank[c[i]] : f[i] ? rank[f[i]] : rank[s[i]]));
  }
  /** the numbers of a club that is written as "Name [Nation]" */
  clubsOf(name: string): Set<number> {
    if (!this.clubKey.size) { const n = this.a("t.name"), m = this.a("t.nation"); for (let i = 0; i < n.length; i++) { const k = plain(this.texts[n[i]]) + "|" + plain(this.texts[m[i]]), l = this.clubKey.get(k); if (l) l.push(i); else this.clubKey.set(k, [i]); } }
    const { club, nation } = splitClub(name); return new Set(this.clubKey.get(plain(club) + "|" + plain(nation)) ?? []);
  }
  private gapOf(i: number): boolean { const s = this.a("c.start"), y = this.a("c.year"), j = this.a("c.job"); let last = 0; for (let k = s[i]; k < s[i + 1]; k++) if (playsAs(j[k] & 127)) { if (last && y[k] - last > LONGEST_GAP) return true; last = y[k]; } return false; }
  private find(q: Query): number[] {
    const key = JSON.stringify(q); if (this.last?.key === key) return this.last.ids; const T = plain(q.text ?? "").split(" ").filter(Boolean), out: number[] = [], nm = this.norms();
    const flags = T.map(w => { const f = new Uint8Array(nm.length); for (let i = 0; i < f.length; i++) if (nm[i].includes(w)) f[i] = 1; return f; }), F = this.a("p.first"), S = this.a("p.second"), C = this.a("p.common"), P = this.a("p.nation"), cs = this.a("c.start"), cy = this.a("c.year"), cc = this.a("c.club"), cj = this.a("c.job");
    const y = q.season ? q.season - 1900 : -1, club = q.club ? this.clubsOf(q.club) : null, nat = q.nation ? plain(q.nation) : "", nats = new Set<number>(); if (nat) this.a("n.name").forEach((t: number, i: number) => { if (plain(this.texts[t]) === nat) nats.add(i); });
    const needLine = y >= 0 || !!club || !!q.role, clubK = q.club ? (({ club: c, nation: n }) => plain(c) + "|" + plain(n))(splitClub(q.club)) : "";
    if (!q.mine) for (const i of this.byName()) {
      if (this.touched[i]) continue; if (nat && !nats.has(P[i])) continue; let ok = true; for (const f of flags) if (!f[F[i]] && !f[S[i]] && !f[C[i]]) { ok = false; break; } if (!ok) continue;
      if (needLine) { ok = false; for (let k = cs[i]; k < cs[i + 1]; k++) if ((y < 0 || cy[k] === y) && (!club || club.has(cc[k])) && (!q.role || playsAs(cj[k] & 127) === (q.role === "player"))) { ok = true; break; } if (!ok) continue; }
      if (q.gap && !this.gapOf(i)) continue; if (q.pos && this.posOf(i) !== q.pos) continue; out.push(this.a("p.id")[i]);
    }
    // the people of the user's file, one by one
    const more: [string, number][] = [], ids = new Set([...Object.keys(this.mine.e).filter(k => !k.includes("|")).map(Number), ...this.under.keys()]);
    for (const id of ids) { const e = this.entry(id); if (e?.d || e?.j !== undefined || !this.exists(id)) continue; const f = this.fields(id), k = plain([f.first, f.second, f.common].join(" ")); if (!T.every(w => k.includes(w)) || (nat && plain(f.nation) !== nat) || (q.pos && f.pos !== q.pos) || (q.gap && !longGap(this.lines(id))[1])) continue; if (needLine && !this.lines(id).some(l => (y < 0 || l.year === q.season) && (!clubK || plain(l.club) + "|" + plain(l.nation) === clubK) && (!q.role || playsAs(l.job) === (q.role === "player")))) continue; more.push([plain(showName(f)), id]); }
    more.sort((a, b) => (a[0] < b[0] ? -1 : 1)); let ids2 = out;
    if (more.length) { const name = (id: number) => { const i = this.at.get(id)!; return C[i] ? nm[C[i]] : (nm[F[i]] + " " + nm[S[i]]).trim(); }; ids2 = out.slice(); if (out.length < 20000 || more.length < 200) for (const [k, id] of more) { let a = 0, b = ids2.length; while (a < b) { const m = (a + b) >> 1, x = ids2[m]; if ((this.at.has(x) && !this.entry(x) ? name(x) : plain(showName(this.fields(x)))) < k) a = m + 1; else b = m; } ids2.splice(a, 0, id); } else ids2 = [...more.map(x => x[1]), ...out]; }
    if (q.sort === "ability") { const v = new Map(ids2.map(id => [id, this.ability(id)])); ids2 = ids2.slice().sort((a, b) => v.get(b)! - v.get(a)!); }
    this.last = { key, ids: ids2 }; return ids2;
  }
  ability(id: number): number { const own = this.entry(id)?.f?.ca; if (own) return own; return Math.max(0, ...this.parts(id).map(i => this.bestOf(i))); }
  private row(id: number, season?: number): Row {
    const f = this.fields(id), l = this.lines(id), now = season ? l.filter(x => x.year === season) : l, one = now[now.length - 1];
    return { id, name: showName(f), born: f.dob || (f.yob ? String(f.yob) : ""), nation: f.nation, pos: f.pos, job: one?.job ?? 0, club: one?.club ?? "", ca: this.ability(id), from: l[0]?.year ?? 0, to: l[l.length - 1]?.year ?? 0, mine: !!this.entry(id) || this.under.has(id) };
  }
  list(q: Query, offset: number, limit: number): { total: number; rows: Row[] } { const l = this.find(q); return { total: l.length, rows: l.slice(offset, offset + limit).map(id => this.row(id, q.season)) }; }
  /** place of a person in the list, -1 when it does not have him */ where(q: Query, id: number): number { return this.find(q).indexOf(id); }

  // ---------------------------------------------------------------- the same person twice
  /** people with this name: the same date of birth (surely he), or another or no date (the user decides) */
  same(f: Fields, not = -1, index?: Map<string, number[]>): { sure: Row[]; maybe: Row[] } {
    const names = new Set([plain(f.first + " " + f.second), plain(f.common)].filter(Boolean)), sure: Row[] = [], maybe: Row[] = [], seen = new Set<number>();
    for (const n of names) for (const id of index ? index.get(n) ?? [] : this.find({ text: n })) { if (id === not || seen.has(id)) continue; seen.add(id); const g = this.fields(id); if (!names.has(plain(g.first + " " + g.second)) && !(g.common && names.has(plain(g.common)))) continue; const r = this.row(id); if (f.dob && g.dob === f.dob) sure.push(r); else if (f.dob && g.dob && Math.abs(+f.dob.slice(0, 4) - +g.dob.slice(0, 4)) > 3) continue; else maybe.push(r); }
    return { sure, maybe };
  }
  /** name -> people, for many questions in a row */
  nameIndex(): Map<string, number[]> {
    const m = new Map<string, number[]>(), put = (k: string, id: number) => { if (!k) return; const l = m.get(k); if (!l) m.set(k, [id]); else if (l[l.length - 1] !== id) l.push(id); }, nm = this.norms(), F = this.a("p.first"), S = this.a("p.second"), C = this.a("p.common"), I = this.a("p.id");
    for (let i = 0; i < this.size; i++) if (!this.touched[i]) { put((nm[F[i]] + " " + nm[S[i]]).trim(), I[i]); put(nm[C[i]], I[i]); }
    for (const id of this.find({ mine: true })) { const f = this.fields(id); put(plain(f.first + " " + f.second), id); put(plain(f.common), id); } return m;
  }
  /** the clubs with this name (any of its names); with a nation only those of it */
  clubByName(name: string, nation: string): { club: string; nation: string }[] {
    if (!this.aliasKey) { this.aliasKey = new Map(); const n = this.a("t.name"); for (let i = 0; i < n.length; i++) for (const x of new Set(this.clubNames(i).map(plain))) { const l = this.aliasKey.get(x); if (l) l.push(i); else this.aliasKey.set(x, [i]); } }
    const k = plain(name), l = this.aliasKey.get(k) ?? [], n = plain(nation), ok = l.filter(i => !n || plain(this.s("t.nation", i)) === n), exact = ok.filter(i => plain(this.s("t.name", i)) === k), base = (exact.length ? exact : ok); return base.map(i => ({ club: this.s("t.name", i), nation: this.s("t.nation", i) }));
  }
  private aliasKey: Map<string, number[]> | null = null;
  /** pairs that may be one person and that nobody has decided yet */
  pairs(offset: number, limit: number, text = ""): { total: number; rows: { a: PersonView; b: PersonView; why: number }[] } {
    const A = this.a("d.a"), B = this.a("d.b"), K = this.a("d.kind"), id = this.a("p.id"), T = plain(text).split(" ").filter(Boolean), nm = this.norms(), l: number[] = [];
    const has = (i: number, w: string) => ["p.first", "p.second", "p.common"].some(c => nm[this.a(c)[i]].includes(w));
    for (let k = 0; k < A.length; k++) { const a = id[A[k]], b = id[B[k]], x = this.entry(a), y = this.entry(b); if (x?.d || y?.d || x?.j !== undefined || y?.j !== undefined || this.mine.e[`${a}|${b}`]) continue; if (T.length && !T.every(w => has(A[k], w))) continue; l.push(k); }
    return { total: l.length, rows: l.slice(offset, offset + limit).map(k => ({ a: this.person(id[A[k]]), b: this.person(id[B[k]]), why: K[k] })) };
  }

  // ---------------------------------------------------------------- changes
  checkOnly(f: Fields, l: Line[]): void { this.check(f, l); }
  private check(f: Fields, l: Line[]): void {
    if (!showName(f)) throw new CMError("write a name"); if (f.dob && !goodDate(f.dob)) throw new CMError(`the date of birth "${f.dob}" is not right: write it as 1980-12-31`);
    if (f.yob && !(f.yob > 1850 && f.yob <= 2030)) throw new CMError(`the year of birth ${f.yob} is not right`);
    for (const [k, top] of [["ca", 200], ["pa", 200], ["caps", 255], ["goals", 255], ["pos", 7]] as const) if (!Number.isInteger(f[k]) || f[k] < (k === "pa" ? -2 : 0) || f[k] > top) throw new CMError(`${{ ca: "ability", pa: "potential", caps: "caps", goals: "goals", pos: "position" }[k]}: a number up to ${top} is needed`);
    if (f.ca && f.pa > 0 && f.pa < f.ca) throw new CMError("the potential cannot be lower than the ability");
    const born = f.dob ? +f.dob.slice(0, 4) : f.yob;
    for (const x of l) {
      if (!Number.isInteger(x.year) || x.year < 1900 || x.year > 2155) throw new CMError(`the season "${x.year}" is not right: write its first year, 1985 for 1985-86`); if (!x.club) throw new CMError(`season ${x.year}: choose a club`);
      if (!(x.job >= 1 && x.job <= 15)) throw new CMError(`season ${x.year}: choose a job`); if (born && (x.year - born < 12 || x.year - born > 95)) throw new CMError(`season ${x.year}: he was ${x.year - born} years old then`);
      for (const v of [x.apps, x.goals]) if (!Number.isInteger(v) || v < 0 || v > 255) throw new CMError(`season ${x.year}: games and goals go from 0 to 255`);
    }
  }
  private static clean(l: Line[]): Line[] { return l.map(x => ({ year: Number(x.year), club: String(x.club).trim(), nation: String(x.nation ?? "").trim(), job: Number(x.job), loan: !!x.loan, apps: Number(x.apps) || 0, goals: Number(x.goals) || 0, src: Number(x.src) || SRC.mine })).sort((a, b) => a.year - b.year); }
  private newId(): number { let k = MINE_FIRST; for (const s of [this.mine.e, ...[...this.mine.undo, ...this.mine.redo].map(x => x.old)]) for (const x of Object.keys(s)) if (!x.includes("|") && Number(x) >= k) k = Number(x) + 1; return k; }
  private entryFor(id: number, f: Partial<Fields>, lines?: Line[]): Entry {
    const e: Entry = { ...this.entry(id) }, all = { ...this.fields(id), ...f }; this.check(all, lines ?? []); const g = { ...e.f, ...f }; if (f.dob) g.yob = 0;
    if (Object.keys(g).length) e.f = g; if (lines) e.l = lines; if (!e.n && !e.was) { const b = this.baseFields(this.at.get(id)!); e.was = [showName(b), b.dob || String(b.yob || "")]; } return e;
  }
  /** id null: a new person. lines: the whole career as it is now */
  save(id: number | null, f: Partial<Fields>, lines?: Line[]): number {
    const l = lines ? Pool.clean(lines) : undefined; if (id !== null) { id = this.top(id); this.change(showName({ ...this.fields(id), ...f }), { [id]: this.entryFor(id, f, l) }); return id; }
    const all = { ...this.blank(), ...f }; this.check(all, l ?? []); const n = this.newId(); this.change(showName(all), { [n]: { n: 1, f: all, l: l ?? [] } }); return n;
  }
  remove(id: number): void { id = this.top(id); const e = this.entry(id); this.change(showName(this.fields(id)), { [id]: { ...this.entryFor(id, {}), ...e, d: 1 } }); }
  /** `other` becomes a part of `keep`: careers and records of both, what `keep` does not know is taken from `other` */
  join(keep: number, other: number): number {
    keep = this.top(keep); other = this.top(other); if (keep === other) throw new CMError("this is the same person already"); const k = this.entry(keep), lines = k?.l ? Pool.clean([...k.l, ...this.lines(other).filter(x => !k.l!.some(y => y.year === x.year && y.club === x.club && y.job === x.job))]) : undefined;
    this.change(showName(this.fields(keep)), { [other]: { ...this.entryFor(other, {}), j: keep }, ...(lines ? { [keep]: { ...k, l: lines } } : {}) }); return keep;
  }
  /** takes a joined person out again */
  split(id: number): void { const e = this.entry(id); if (e?.j === undefined) throw new CMError("he is not joined with anybody"); const { j: _, ...rest } = e; this.change(showName(this.fields(id)), { [id]: rest.f || rest.l || rest.n ? rest : null }); }
  /** two people with one name who are one here: the seasons from `year` on go to a new person */
  cut(id: number, year: number): number {
    id = this.top(id); const l = this.lines(id), a = l.filter(x => x.year < year), b = l.filter(x => x.year >= year); if (!a.length || !b.length) throw new CMError("each of the two needs at least one season"); const f = this.fields(id), n = this.newId();
    this.change(showName(f), { [id]: this.entryFor(id, {}, a), [n]: { n: 1, f: { ...f, dob: "", yob: 0, caps: 0, goals: 0, ca: 0, pa: 0 }, l: b } }); return n;
  }
  apart(a: number, b: number): void { this.change(showName(this.fields(a)), { [`${a}|${b}`]: 1 }); }
  /** many people at once, as one step: `put` gives what changes for each */
  many(what: string, items: { id: number | null; f: Partial<Fields>; lines?: Line[] }[]): number {
    const to: Record<string, Entry> = {}; let n = this.newId(); for (const x of items) { const l = x.lines ? Pool.clean(x.lines) : undefined; if (x.id !== null) to[x.id] = this.entryFor(x.id, x.f, l); else { const all = { ...this.blank(), ...x.f }; this.check(all, l ?? []); to[n++] = { n: 1, f: all, l: l ?? [] }; } }
    this.change(what, to); return items.length;
  }

  // ---------------------------------------------------------------- clubs and nations to choose from
  clubList(text: string, offset: number, limit: number): { total: number; rows: { value: string; label: string; info: string; id: number }[] } {
    const nm = this.norms(), n = this.a("t.name"), sh = this.a("t.short"), na = this.a("t.nation"), as = this.a("t.alias.start"), al = this.a("t.alias"), T = plain(text).split(" ").filter(Boolean), out: [number, string, number][] = [];
    for (let i = 0; i < n.length; i++) { let s = nm[n[i]] + " " + nm[sh[i]]; for (let k = as[i]; k < as[i + 1]; k++) s += " " + nm[al[k]]; if (T.every(w => s.includes(w) || nm[na[i]].startsWith(w))) out.push([nm[n[i]] === T.join(" ") ? 0 : 1, nm[n[i]], i]); }
    out.sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : a[2] - b[2])); return { total: out.length, rows: out.slice(offset, offset + limit).map(([, , i]) => ({ value: joinClub(this.texts[n[i]], this.texts[na[i]]), label: this.texts[n[i]], info: this.texts[na[i]], id: -1 })) };
  }
  nationList(text: string): { total: number; rows: { value: string; label: string; info: string; id: number }[] } { const t = plain(text), l = [...new Set([...this.a("n.name")].map(i => this.texts[i]).filter(x => x && x !== "?" && plain(x).includes(t)))].sort((a, b) => a.localeCompare(b)); return { total: l.length, rows: l.map(x => ({ value: x, label: x, info: "", id: -1 })) }; }
  /** names of a club in all databases */ clubNames(i: number): string[] { const s = this.a("t.alias.start"), l = [this.s("t.name", i), this.s("t.short", i)]; for (let k = s[i]; k < s[i + 1]; k++) l.push(this.s("t.alias", k)); return [...new Set(l.filter(Boolean))]; }
}
/** a club as text: "Name (Nation)" */
export const joinClub = (club: string, nation: string): string => (nation ? `${club} [${nation}]` : club);
export const splitClub = (t: string): { club: string; nation: string } => { const m = /^(.*) \[([^\[\]]+)\]$/.exec(String(t).trim()); return m ? { club: m[1], nation: m[2] } : { club: String(t).trim(), nation: "" }; };
