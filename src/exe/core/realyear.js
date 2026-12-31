'use strict';
// Which season is a community update of (Nick, Tapani, Saturn)? Their people have dates that were moved back to 2001, so that everybody has his real age in a game that
// starts in 2001. Whoever is in the original database of CM 01/02 too shows by how many years: same name, same day and month, another year. In an update there are
// thousands of them and nearly all say the same number, so nothing is guessed from the name of a folder.
// births2001.bin.gz (tools/births2001.mjs): for each person of the original database whose name is there once, a number made from the name, the day and the year of birth.
// No names are in it.
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const ds = require('./datashift');

/** Two databases of the Bosman Edition whose dates do not say their season: Summer 2002 has the dates of 2001 as they were, September 2005 is one year behind.
 *  They are known by the number of their people and the sizes of the two tables of names. */
const KNOWN = [{ people: 168886, first: 2656860, second: 6263700, year: 2002 }, { people: 172302, first: 2779620, second: 6538020, year: 2005 }];
/** the season of such a database, 0: it is none of them */
function knownSeason(dir) {
  try {
    const size = n => { const f = fs.readdirSync(dir).find(x => x.toLowerCase() === n); return f ? fs.statSync(path.join(dir, f)).size : 0; }, a = size('first_names.dat'), b = size('second_names.dat'), l = KNOWN.filter(k => k.first === a && k.second === b);
    if (!l.length) return 0; const n = ds.staffTable(ds.readIndex(file(dir, 'index.dat'))).count; return (l.find(k => k.people === n) || { year: 0 }).year;
  } catch (e) { return 0; }
}
const BASE = 2001, NAME = 60, ENOUGH = 1000, CLEAR = 3, FAR = 60;
const file = (dir, name) => { const f = fs.readdirSync(dir).find(x => x.toLowerCase() === name); return f ? fs.readFileSync(path.join(dir, f)) : null; };

/** a number for each name of a name table (FNV-1a of the letters, small a-z), 0 = empty */
function hashes(b, e) {
  const out = new Uint32Array(e.count);
  for (let i = 0; i < e.count; i++) { let h = 0x811c9dc5, n = 0; for (let p = e.offset + i * NAME; n < 51 && b[p]; p++, n++) { let c = b[p]; if (c >= 65 && c <= 90) c += 32; h = Math.imul(h ^ c, 0x01000193) >>> 0; } out[i] = n ? h || 1 : 0; }
  return out;
}
/** everybody with a full name that is there once and a date of birth: key -> [day of the year, year] */
function births(dir) {
  const ix = file(dir, 'index.dat'), staff = file(dir, 'staff.dat'), first = file(dir, 'first_names.dat'), second = file(dir, 'second_names.dat'); if (!ix || !staff || !first || !second) return null;
  const l = ds.readIndex(ix), t = ds.staffTable(l), F = hashes(first, l.find(e => e.name === 'first_names.dat')), S = hashes(second, l.find(e => e.name === 'second_names.dat')), m = new Map();
  for (let i = 0; i < t.count; i++) {
    const o = t.offset + i * t.size; if (o + t.size > staff.length) break; const a = staff.readInt32LE(o + 4), b = staff.readInt32LE(o + 8), day = staff.readInt16LE(o + 16), y = staff.readInt16LE(o + 18);
    if (a < 0 || b < 0 || a >= F.length || b >= S.length || !F[a] || !S[b] || y <= 1900 || y > 2200) continue; const k = (Math.imul(F[a], 31) ^ S[b]) >>> 0; m.set(k, m.has(k) ? null : [day, y]);
  }
  return { count: t.count, people: m };
}
let REF = null;
function reference() {
  if (REF) return REF; const b = zlib.gunzipSync(fs.readFileSync(path.join(__dirname, '..', 'data', 'births2001.bin.gz'))), people = new Map();
  for (let o = 4; o + 8 <= b.length; o += 8) people.set(b.readUInt32LE(o), [b.readUInt16LE(o + 4), b.readUInt16LE(o + 6)]); return (REF = { count: b.readUInt32LE(0), people });
}
/** by: how many years the dates of birth stand before the real ones (17 in Saturn v7), null: it cannot be said. people: how many people say so, other: how many say the next number.
 *  original: as many people as the original database */
function birthShift(dir) {
  const none = { by: null, people: 0, other: 0, original: false }; let d; try { d = births(dir); } catch (e) { return none; } if (!d) return none; const ref = reference(), n = new Map();
  for (const [k, v] of d.people) { if (!v) continue; const r = ref.people.get(k); if (!r || Math.abs(r[0] - v[0]) > 1) continue; const by = r[1] - v[1]; if (Math.abs(by) <= FAR) n.set(by, (n.get(by) || 0) + 1); }
  const l = [...n].sort((x, y) => y[1] - x[1]), [by, people] = l[0] || [null, 0], other = l[1] ? l[1][1] : 0;
  return { by: people >= ENOUGH && people >= CLEAR * other ? by : null, people, other, original: d.count === ref.count };
}
module.exports = { BASE, births, birthShift, knownSeason };
