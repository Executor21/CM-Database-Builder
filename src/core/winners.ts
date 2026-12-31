// Winners, runners-up and top scorers up to 2001 that the original database does not have. They come with the app (winners2001.json; RSSSF and Wikipedia).
import { importHistoryData, previewHistory as previewFile, importHistory as importFile, planHistoryData, type FileData, type HistoryArgs, type HistoryPlan } from "../cm0102-core/db/historyimport";
import { norm } from "../cm0102-core/db/binary";
import DATA from "./winners2001.json";

/** stands for the file name when the winners of the app are meant */
export const OWN = "*winners2001";
const rows = (l: (string | number)[][]) => l.map(r => ({ name: String(r[0]), year: Number(r[1]), season: false, who: [r[2], r[3], r[4]].map(String), points: [0, 0, 0], host: "", check: 1 }));
/** marked and with a list of faults: with `correct` only the certain errors of the original database are put right: Rhode Island Stingrays in the place of Rodos, when the database has the club Rodos */
export const ownWinners = (): FileData => ({ comps: rows(DATA.comps), awards: rows(DATA.awards), marked: true, faults: new Set(DATA.faults.map(f => { const i = f.lastIndexOf("|"); return norm(f.slice(0, i)) + f.slice(i); })), bad: [] });
/** the same two rows alone, for a season that brings the club Rodos */
export const fixRodos = (dir: string): void => { const o = ownWinners(); importHistoryData(dir, { ...o, comps: o.comps.filter(r => o.faults!.has(norm(r.name) + "|" + r.year)), awards: [] }, { correct: true, awards: false, told }); };
const told = DATA.told as Record<string, number>;
export const addOwnWinners = (dir: string, a: HistoryArgs = {}) => importHistoryData(dir, ownWinners(), { correct: true, ...a, told });
export async function previewHistory(dir: string, file: string, a: HistoryArgs = {}): Promise<HistoryPlan> { return file === OWN ? planHistoryData(dir, ownWinners(), { ...a, told }) : previewFile(dir, file, a); }
export async function importHistory(dir: string, file: string, a: HistoryArgs = {}): Promise<{ notes: string[]; backup: string; plan: HistoryPlan }> { return file === OWN ? addOwnWinners(dir, a) : importFile(dir, file, a); }
