'use strict';
// The guard: the tool writes a byte only where the exe still holds the original 3.9.68 byte
// (data/pristine.json) or a byte that one of the tool's own changes put there (an option that is on,
// the start year, the season texts, the date-shift code, currency, resolution, speed, No CD).
// Exes that come with a database (CM 70-71, Saturn...) have much of the game's code rewritten; a patch
// that would write over such code is not applied. Pure functions on Uint8Array.

const sy = require('./startyear');
const pt = require('./patcher');
const PRISTINE = require('../data/pristine.json');

const ORIG = new Map();
for (const [o, h] of PRISTINE.ranges) for (let i = 0; i < h.length / 2; i++) ORIG.set(o + i, parseInt(h.substr(i * 2, 2), 16));
const EXE_SIZE = sy.EXE_SIZE;

// offset -> value of every byte that the tool's changes hold in this exe now
function owned(buf) {
  const own = new Map();
  const add = (o, v) => { if (o < buf.length && buf[o] === v) own.set(o, v); };
  const addList = (list) => { for (const [o, h] of list) pt.hexBytes(h).forEach((v, i) => add(o + i, v)); };
  const keep = (o, n) => { for (let i = 0; i < n; i++) if (o + i < buf.length) own.set(o + i, buf[o + i]); };

  const year = sy.currentYear(buf);
  if (year !== sy.BASE_YEAR && year >= sy.MIN_YEAR && year <= sy.MAX_YEAR) {
    const rec = new Map();
    sy.writeYear(Uint8Array.from(buf), year, rec);
    sy.writeOldYears(Uint8Array.from(buf), year, rec);
    for (const [o, v] of rec) add(o, v);
  }
  const t = sy.titles(buf);
  if (/^\d\d\/\d\d$/.test(t.short)) keep(sy.TITLE_SHORT, 6);
  if (/^\d{4}\/\d\d$/.test(t.long)) keep(sy.TITLE_LONG, 8);
  if (sy.hasDateShift(buf).any) {
    addList(sy.PATCHES.datecalcpatch); addList(sy.PATCHES.datecalcpatchjumps); addList(sy.PATCHES.comphistory_datecalcpatch);
    if (sy.nationStepCode(buf) !== 'other') keep(sy.NATION_STEP_AT, 9);
  }
  let space = false;
  for (const o of pt.OPTIONS) {
    if (pt.optionState(buf, o) !== 'on') continue;
    addList(pt.onList(o));
    for (const k of o.alsoOn || []) addList(pt.P[k]);
    if (o.misc) addList(pt.miscOn(pt.MISC[o.misc]));
    if (o.spacemaker) space = true;
  }
  for (const id of Object.keys(pt.EXTERNAL)) {
    if (pt.externalState(buf, id) !== 'on') continue;
    for (const [o, , nw] of pt.EXTERNAL[id].bytes) add(o, nw);
  }
  if (pt.currencyApplied(buf)) { addList([[0x566a00, 'ff74240468146a96005589e583e4f8e9e28dadffdd05c1969100dc0db89cad00dd1db89cad0083c404c3'], [0x3f7f0, 'e90b72520090']]); keep(pt.CURRENCY_AT, 8); }
  const res = pt.getResolution(buf);
  if ((res.width !== 800 || res.height !== 600) && pt.matches(buf, pt.P.to1280x800)) {
    addList(pt.P.to1280x800); space = true;
    for (const o of pt.RES.sites) keep(o, 1);
  }
  if (space && pt.matches(buf, pt.P.tapanispacemaker)) addList(pt.P.tapanispacemaker);
  keep(0x5472cd, 5);   // game speed (a plain number)
  for (const o of pt.findAll(buf, pt.NOCD_DONE)) { keep(o, 2); keep(o + 19, 3); }
  if (pt.isExpanded(buf)) addList(pt.P.addextraspaceheader);
  return own;
}

// Addresses in the added part (".nick") that code in the exe uses as a place for numbers: an empty
// (zero) byte there may be a variable of another patch. Found as the address part of instructions
// with a fixed address (mov eax,[a] / mov [a],eax / push a / mov r,a / op [a]); those inside the
// tool's own bytes do not count.
const NICK_VA = 0xde7000, NICK_END = 0x8dc000;
const PRE = new Set([0xa0, 0xa1, 0xa2, 0xa3, 0x68, 0xb8, 0xb9, 0xba, 0xbb, 0xbc, 0xbd, 0xbe, 0xbf, 0x05, 0x0d, 0x15, 0x1d, 0x25, 0x2d, 0x35, 0x3d]);
const refCache = new WeakMap();
function nickRefs(buf, own) {
  if (refCache.has(buf)) return refCache.get(buf);
  const out = [];
  const end = Math.min(buf.length, NICK_END) - 4;
  for (let i = 1; i < end; i++) {
    if (buf[i + 3] !== 0x00 || buf[i + 2] < 0xde || buf[i + 2] > 0xfe) continue;
    if (!PRE.has(buf[i - 1])) continue;
    const v = (buf[i] | (buf[i + 1] << 8) | (buf[i + 2] << 16)) >>> 0;
    if (v < NICK_VA || v >= NICK_VA + 0x200000) continue;
    if (own && own.has(i)) continue;
    out.push(v);
  }
  out.sort((a, b) => a - b);
  refCache.set(buf, out);
  return out;
}
const near = (refs, a, z) => { let lo = 0, hi = refs.length; while (lo < hi) { const m = (lo + hi) >> 1; if (refs[m] < a) lo = m + 1; else hi = m; } return lo < refs.length && refs[lo] < z; };

// Offsets where `next` differs from `prev` although `prev` holds neither the original byte nor one of
// the tool's own. Bytes past the end of `prev` (the exe grows when it is expanded) are new.
function foreign(prev, next, own = owned(prev)) {
  const bad = [];
  const n = Math.min(prev.length, next.length);
  for (let o = 0; o < n; o++) {
    if (next[o] === prev[o]) continue;
    const p = prev[o];
    if (o >= EXE_SIZE) {
      if (p !== 0) { if (own.get(o) !== p) bad.push(o); continue; }
      const v = o - EXE_SIZE + NICK_VA;
      if (near(nickRefs(prev, own), v - 0x100, v + 0x100)) bad.push(o);
      continue;
    }
    if (ORIG.get(o) === p) continue;
    if (own.get(o) === p) continue;
    bad.push(o);
  }
  return bad;
}

module.exports = { owned, foreign, ORIG, EXE_SIZE, nickRefs };
