'use strict';
// Changes to the files of the game's Data folder. Pure functions on Uint8Array / string.
//
// shift*: the "old" method of CM0102Patcher 2.33's year change (YearChanger.UpdateStaff,
//         UpdatePlayerConfig, UpdateHistoryFile): every year from 1901 to 2099 moves by the same number.
// cutHistory: deletes history rows of later years (for a start before 2001), as the cut-off of
//         CM0102Patcher's History Year Shifter does for competition histories, and renumbers the rows.

// the three competition histories (winners of leagues, cups, awards); staff_history is a player's career
const COMP_HISTORY = ['club_comp_history.dat', 'nation_comp_history.dat', 'staff_comp_history.dat'];
const HISTORY = [
  // file, record size, offsets of years, years moved by (increment + extra) in CM0102Patcher
  { file: 'staff_comp_history.dat', size: 0x3a, years: [0x8, 0x30], extra: 0 },
  { file: 'staff_history.dat', size: 0x11, years: [0x8], extra: 0 },
  { file: 'club_comp_history.dat', size: 0x1a, years: [0x8], extra: 0 },
  { file: 'nation_comp_history.dat', size: 0x1a, years: [0x8], extra: 1 },
];

function dv(b) { return new DataView(b.buffer, b.byteOffset, b.byteLength); }

// ---------------------------------------------------------------- index.dat
// 8-byte header, then entries of 67 bytes: name[51], type, count, offset, version (int32).
function readIndex(buf) {
  const v = dv(buf);
  const out = [];
  for (let p = 8; p + 67 <= buf.length; p += 67) {
    let end = p; while (end < p + 51 && buf[end] !== 0) end++;
    const name = String.fromCharCode(...buf.subarray(p, end));
    out.push({ pos: p, name, type: v.getInt32(p + 51, true), count: v.getInt32(p + 55, true), offset: v.getInt32(p + 59, true), version: v.getInt32(p + 63, true) });
  }
  return out;
}
function setIndexCount(buf, name, count) {
  const e = readIndex(buf).find(x => x.name === name);
  if (!e) throw new Error(name + ' is not in index.dat.');
  dv(buf).setInt32(e.pos + 55, count, true);
}
function staffTable(index) {
  const e = index.find(x => x.name === 'staff.dat' && x.type === 6);
  if (!e) throw new Error('index.dat has no staff.dat table.');
  return { offset: e.offset, count: e.count, size: e.version === 1 ? 157 : 110 };
}

// ---------------------------------------------------------------- dates
const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
// A date is day-of-year (int16, 1-based) + year (int16) + leap flag (int32). The day and month stay, the
// year moves (29 February -> 28 February in a year that is not a leap year, as .NET's AddYears).
// asPatcher: CM0102Patcher's FromCMDate only reads days 1 to 31 and makes every later day 1 January 1900,
// so its old method moves every date after 31 January to 1 January. Kept only to test that the rest is
// the same as CM0102Patcher; the tool always keeps the day.
function moveDate(day, year, inc, asPatcher = false) {
  let d;
  const okDay = asPatcher ? (day >= 1 && day < 32) : (day >= 1 && day <= (isLeap(year) ? 366 : 365));
  if (okDay && year > 0 && year < 4000) d = new Date(Date.UTC(year, 0, 1) + (day - 1) * 86400000);
  else if (asPatcher) d = new Date(Date.UTC(1900, 0, 1));
  else return day;                         // not a date: leave the day as it is
  const y = d.getUTCFullYear() + inc, m = d.getUTCMonth();
  let dd = d.getUTCDate();
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  if (dd > last) dd = last;
  return Math.round((Date.UTC(y, m, dd) - Date.UTC(y, 0, 1)) / 86400000) + 1;
}

function changeDate(b, pos, inc, onlyYear, asPatcher) {
  const v = dv(b);
  const year = v.getInt16(pos, true);
  if (!(year > 1900 && year < 2100)) return;
  const ny = year + inc;
  b[pos] = ny & 0xff; b[pos + 1] = (ny >> 8) & 0xff;
  // The data holds day-of-year numbers of a common year with leap flag 0 in every year (Bosman Edition
  // research 2026-10-17-season-date-shifts.md; Gerrard 30.5.1980 is day 149), and the screens pick the month
  // table by the flag. So only the year moves: the day and the flag stay, and the date shows the same.
  // CM0102Patcher recalculates both (asPatcher: kept to test the rest against it).
  if (onlyYear || !asPatcher) return;
  const oldDay = v.getInt16(pos - 2, true);
  // the leap-year flag of the new year, as CM0102Patcher writes it (SI's data has it set in some dates only)
  v.setInt32(pos + 2, isLeap(ny) ? 1 : 0, true);
  v.setInt16(pos - 2, moveDate(oldDay, year, inc, asPatcher), true);
}

// UpdateStaff: date of birth, year of birth, club contract start/end, nation contract start/end.
function shiftStaff(staff, index, inc, asPatcher = false) {
  const t = staffTable(readIndex(index));
  const out = Uint8Array.from(staff);
  for (let i = 0; i < t.count; i++) {
    const p = t.offset + i * t.size;
    changeDate(out, p + 18, inc, false, asPatcher);   // DOB
    changeDate(out, p + 24, inc, true, asPatcher);    // year of birth
    changeDate(out, p + 64, inc, false, asPatcher);   // club contract start
    changeDate(out, p + 72, inc, false, asPatcher);   // club contract end
    changeDate(out, p + 43, inc, false, asPatcher);   // nation contract start
    changeDate(out, p + 51, inc, false, asPatcher);   // nation contract end
  }
  return out;
}

// UpdatePlayerConfig: "FUTURE_TRANSFER" lines (12 parts): part 9 year; "LOAN" lines: parts 9 and 12.
// Lines are split on spaces outside quotes; other lines are kept; a matching line with another number of
// parts is dropped, as in CM0102Patcher. Text is Latin-1 (one byte per char); lines end in CRLF.
function splitLine(line) {
  const parts = []; let s = ''; let q = false;
  for (const c of line) {
    if (c === '"') q = !q;
    if (c === ' ' && !q) { parts.push(s); s = ''; continue; }
    s += c;
  }
  if (s !== '') parts.push(s);
  return parts;
}
function shiftPlayerSetup(bytes, inc) {
  const text = Array.from(bytes, b => String.fromCharCode(b)).join('');
  const lines = text.split(/\r\n|\n|\r/);
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  const out = [];
  const bump = (s) => { const n = parseIntStrict(s); return n === null ? s : String(n + inc); };
  for (const line of lines) {
    const up = line.toUpperCase();
    if (line.length > 17 && up.startsWith('"FUTURE_TRANSFER"')) {
      const p = splitLine(line);
      if (p.length === 12) { p[8] = bump(p[8]); out.push(p.join(' ')); }
    } else if (line.length > 6 && up.startsWith('"LOAN"')) {
      const p = splitLine(line);
      if (p.length === 12) { p[8] = bump(p[8]); p[11] = bump(p[11]); out.push(p.join(' ')); }
    } else out.push(line);
  }
  const s = out.map(l => l + '\r\n').join('');
  return Uint8Array.from(s, c => c.charCodeAt(0) & 0xff);
}
function parseIntStrict(s) {
  const t = s.trim();
  if (!/^[+-]?\d+$/.test(t)) return null;
  const n = Number(t);
  return n >= -2147483648 && n <= 2147483647 ? n : null;
}

// A move of the nation competition history in whole 4-year steps, rounded down (9 -> 8, -11 -> -12):
// every World Cup, Euro, Olympics, Asian Cup and the 2-year cups stay in a year of their cycle, and the
// last edition is not after the start year. CM0102Patcher moves them by inc + 1 (its own date-shift code
// means "inc, made even" but its jump skips nothing); the community's 2021/2022 year patches change that byte.
function nationStep(inc) { return inc - (((inc % 4) + 4) % 4); }

// UpdateHistoryFile without a cut-off: every year from 1901 to 2099 at the offsets moves.
// asPatcher: as CM0102Patcher (nation rows inc + 1); else nation rows by nationStep(inc).
// nationInc: the move of the nation rows when the caller works it out from the start years (so that a move
// and the move back give the same file); else nationStep(inc). History years are real years (the FA Cup
// holds 1872), so the tool moves 1800 to 2199; CM0102Patcher only 1901 to 2099.
function shiftHistory(bytes, spec, inc, asPatcher = false, nationInc = null) {
  if (inc === 0 && nationInc == null) return Uint8Array.from(bytes);
  const nation = spec.file === 'nation_comp_history.dat';
  const by = asPatcher ? inc + spec.extra : nation ? (nationInc != null ? nationInc : nationStep(inc)) : inc;
  const lo = asPatcher ? 1900 : 1799, hi = asPatcher ? 2100 : 2200;
  const out = Uint8Array.from(bytes);
  const v = dv(out);
  for (let i = 0; i < out.length; i += spec.size) {
    for (const yo of spec.years) {
      if (i + yo + 1 >= out.length) continue;
      const y = v.getInt16(i + yo, true);
      if (y > lo && y < hi) v.setInt16(i + yo, y + by, true);
    }
  }
  return out;
}

// officials.dat: rows of 43 bytes, date of birth at +0x0c (year +0x0e). CM0102Patcher leaves the
// referees as they are; the tool moves them with the people so their ages stay those of 2001.
const OFFICIAL_SIZE = 43;
function shiftOfficials(bytes, inc) {
  const out = Uint8Array.from(bytes);
  const v = dv(out);
  for (let p = 0; p + OFFICIAL_SIZE <= out.length; p += OFFICIAL_SIZE) {
    const y = v.getInt16(p + 0x0e, true);
    if (y > 1900 && y < 2100) v.setInt16(p + 0x0e, y + inc, true);
  }
  return out;
}

// Deletes every row whose year (any of the year offsets) is from `fromYear` on, and numbers the rows
// that stay from `firstId` (the id is the first int32 of a row). Returns { bytes, kept, removed }.
function cutHistory(bytes, spec, fromYear, firstId) {
  const n = Math.floor(bytes.length / spec.size);
  const v = dv(bytes);
  const keep = [];
  for (let r = 0; r < n; r++) {
    const p = r * spec.size;
    let late = false;
    for (const yo of spec.years) {
      const y = v.getInt16(p + yo, true);
      if (y > 1900 && y < 2100 && y >= fromYear) late = true;
    }
    if (!late) keep.push(r);
  }
  const out = new Uint8Array(keep.length * spec.size);
  const ov = dv(out);
  keep.forEach((r, i) => {
    out.set(bytes.subarray(r * spec.size, (r + 1) * spec.size), i * spec.size);
    ov.setInt32(i * spec.size, firstId + i, true);
  });
  return { bytes: out, kept: keep.length, removed: n - keep.length };
}

// The latest year in a history file (for the report).
function lastYear(bytes, spec) {
  const v = dv(bytes); let max = 0;
  for (let p = 0; p + spec.size <= bytes.length; p += spec.size)
    for (const yo of spec.years) { const y = v.getInt16(p + yo, true); if (y > 1900 && y < 2100 && y > max) max = y; }
  return max;
}

// ODB check of CM0102Patcher: byte 0x24 of staff.dat is 0xfe in the original database (there its
// date-shift code does not move birth years, so it uses the old method).
function isOriginalDatabase(staff) { return staff.length > 0x24 && staff[0x24] === 0xfe; }

module.exports = {
  HISTORY, COMP_HISTORY, readIndex, setIndexCount, staffTable, moveDate, shiftStaff, shiftPlayerSetup, splitLine,
  shiftHistory, nationStep, shiftOfficials, cutHistory, lastYear, isOriginalDatabase,
};
