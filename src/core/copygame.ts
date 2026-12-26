// Copy The Game: the whole game folder (the one that holds Data) to a new folder, so that the game itself stays as it is.
import * as fs from "fs";
import * as path from "path";
import { CMError } from "../cm0102-core/db/binary";
import { readJournal } from "../cm0102-core/db/database";
import { gameExesNear } from "../cm0102-core/db/gameexe";
import { progress } from "../cm0102-core/db/progress";
import { EXE_FILE, readExeInfo, writeExeInfo } from "./names";

export type GameFolder = "ready" | "bosman" | "name" | "none";
/** what stands around the database: ready = a game folder with its exe, bosman = the game of the Bosman Edition, name = the exe is there but the folder is not called Data, none = only a database */
export function gameFolder(dir: string): GameFolder {
  const d = path.resolve(dir), game = path.dirname(d);
  if (fs.existsSync(path.join(path.dirname(game), "CM 01-02 Bosman Edition.exe")) || fs.existsSync(path.join(game, "schema.json"))) return "bosman";
  const exes = gameExesNear(d).some(e => path.dirname(path.resolve(e.file)).toLowerCase() === game.toLowerCase());
  return !exes ? "none" : path.basename(d).toLowerCase() === "data" ? "ready" : "name";
}

/** game.cfg holds the folder of the installation, saved games belong to the exe they were made with, backups belong to the first database */
const leftOut = (rel: string) => /^game\.cfg$/i.test(rel) || /\.(sav|tmp)$/i.test(rel) || /(^|[\\/])cm0102db_backup$/i.test(rel);

export function copyGame(dir: string, out: string): { dir: string; files: number; saves: number } {
  const j = readJournal(dir); if (j) throw new CMError(`an earlier write to this database was interrupted - restore the backup ${j.backup} first`);
  const d = path.resolve(dir), game = path.dirname(d), to = path.resolve(out), low = (s: string) => s.toLowerCase();
  if (gameFolder(d) !== "ready") throw new CMError("this database is not inside a game folder: open the Data folder of an installed game");
  if (low(to) === low(game) || low(to).startsWith(low(game) + path.sep)) throw new CMError("the new folder cannot be inside the game folder");
  if (fs.existsSync(to) && fs.readdirSync(to).length) throw new CMError(`${to} is not empty: choose a new or empty folder`);
  const list: { rel: string; size: number }[] = [], folders: string[] = []; let saves = 0;
  const walk = (rel: string) => {
    for (const e of fs.readdirSync(path.join(game, rel), { withFileTypes: true })) {
      const r = path.join(rel, e.name);
      if (leftOut(r)) { if (/\.sav$/i.test(r)) saves++; continue; }
      if (e.isDirectory()) { folders.push(r); walk(r); } else if (e.isFile()) list.push({ rel: r, size: fs.statSync(path.join(game, r)).size });
    }
  };
  walk("");
  const total = list.reduce((t, x) => t + x.size, 0), existed = fs.existsSync(to); let done = 0;
  try {
    fs.mkdirSync(to, { recursive: true });
    for (const f of folders) fs.mkdirSync(path.join(to, f), { recursive: true });
    for (const x of list) {
      const p = path.join(to, x.rel); fs.copyFileSync(path.join(game, x.rel), p); fs.chmodSync(p, 0o666);   // files that came from a CD are read-only
      if (fs.statSync(p).size !== x.size) throw new CMError(`${x.rel} was not copied whole`);
      done += x.size; progress("copy", done, total);
    }
    const data = path.join(to, path.basename(d));
    // the copy makes its exe from the original exe inside the copy
    if (fs.existsSync(path.join(data, EXE_FILE))) { const i = readExeInfo(data), r = i.base ? path.relative(game, i.base) : ""; if (r && !r.startsWith("..") && !path.isAbsolute(r)) writeExeInfo(data, { ...i, base: path.join(to, r) }); }
    return { dir: data, files: list.length, saves };
  } catch (e) {
    // the folder was new or empty: only what this copy made is in it
    for (const n of fs.existsSync(to) ? fs.readdirSync(to) : []) fs.rmSync(path.join(to, n), { recursive: true, force: true });
    if (!existed) fs.rmSync(to, { recursive: true, force: true });
    throw e;
  }
}
