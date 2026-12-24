'use strict';
// Patch check: looks in an exe for patch code that will crash or misbehave, whoever wrote the patch
// (this tool, CM0102Patcher, a .patch file, a database's maker). Pure functions on Uint8Array.
//  - hooks: a jump or call in the game's own code that leads into the added part of the exe (or past it)
//    where there is nothing: empty bytes or no part of the exe at all. The game crashes when it gets there.
//    Jumps that the original 3.9.68 code already has there (bytes that only look like a jump) are known
//    (data/hookfalse.json) and do not count while those bytes are unchanged.
//  - patches that do not suit the database (Load All Competitions with a season before 2001; Saturn's own
//    exes have it on and work).
const pt = require('./patcher');
const FALSE = new Map(require('../data/hookfalse.json').map(([o, h]) => [o, h]));

const TEXT_START = 0x1000, TEXT_END = 0x567000, IMAGE = 0x400000, ADDED_VA = 0xde7000;

function sections(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const pe = dv.getUint32(0x3c, true);
  const n = dv.getUint16(pe + 6, true), opt = dv.getUint16(pe + 20, true);
  const out = [];
  for (let i = 0; i < n; i++) {
    const o = pe + 24 + opt + 40 * i;
    out.push({ va: IMAGE + dv.getUint32(o + 12, true), vsize: dv.getUint32(o + 8, true), raw: dv.getUint32(o + 20, true), rsize: dv.getUint32(o + 16, true) });
  }
  return out;
}
function fileOf(secs, v) {
  for (const s of secs) if (v >= s.va && v < s.va + Math.max(s.vsize, s.rsize)) return v - s.va < s.rsize ? s.raw + (v - s.va) : -2; // -2: in memory only (zeros)
  return -1;
}
const hex = (buf, o, n) => Array.from(buf.subarray(o, o + n), x => x.toString(16).padStart(2, '0')).join('');
const i32 = (b, p) => (b[p] | (b[p + 1] << 8) | (b[p + 2] << 16) | (b[p + 3] << 24));

// every jump/call (e8, e9, 0f 8x) in the game's code whose target is in the added part or past it
function hookSites(buf) {
  const out = [];
  const end = Math.min(TEXT_END, buf.length) - 6;
  for (let q = TEXT_START; q < end; q++) {
    let len = 0;
    if (buf[q] === 0xe8 || buf[q] === 0xe9) len = 5;
    else if (buf[q] === 0x0f && buf[q + 1] >= 0x80 && buf[q + 1] <= 0x8f) len = 6;
    else continue;
    const target = (q + IMAGE + len + i32(buf, q + len - 4)) >>> 0;
    if (target < ADDED_VA || target >= 0x1000000) continue;
    out.push({ at: q, len, target });
  }
  return out;
}

function checkHooks(buf) {
  const secs = sections(buf);
  const problems = [];
  for (const h of hookSites(buf)) {
    const known = FALSE.get(h.at);
    if (known && known === hex(buf, h.at, known.length / 2)) continue;
    const f = fileOf(secs, h.target);
    let why = null;
    if (f === -1 || f >= buf.length) why = 'outside the exe';
    else if (f === -2) why = 'empty';
    else if (buf.subarray(f, f + 8).every(x => x === 0)) why = 'empty';
    if (why) problems.push({ level: 'stop', kind: 'hook', at: h.at, target: h.target, why });
  }
  return problems;
}

// ctx: { year, makerCode (exe holds a database maker's code), retro (database is for a season before 2001) }
function checkRules(buf, ctx) {
  const out = [];
  if (pt.externalState(buf, 'loadallcomps') === 'on' && (ctx.retro || (ctx.year && ctx.year < 2001)))
    out.push({ level: 'warn', kind: 'rule', id: 'loadallcomps', label: pt.EXTERNAL.loadallcomps.label,
      why: 'sets up every competition of 2001; a database of a season before 2001 does not have them all (CM 70-71: asia_super_cup..cpp 209)' });
  return out;
}

function checkExe(buf, ctx = {}) {
  return [...checkHooks(buf), ...checkRules(buf, ctx)];
}
// problems in `after` that `before` did not have (what a write would bring)
function newProblems(before, after, ctxBefore, ctxAfter = ctxBefore) {
  const key = (p) => p.kind + ':' + (p.at ?? p.id);
  const had = new Set(checkExe(before, ctxBefore).map(key));
  return checkExe(after, ctxAfter).filter(p => !had.has(key(p)));
}
function describe(p) {
  const h = (n) => '0x' + n.toString(16);
  if (p.kind === 'hook') return 'Code at ' + h(p.at + IMAGE) + ' jumps to ' + h(p.target) + (p.why === 'empty' ? ', where there is nothing (a patch is missing a part)' : ', outside the exe') + ': the game crashes when it gets there.';
  return p.label + ': ' + p.why + '.';
}

module.exports = { checkExe, checkHooks, checkRules, newProblems, describe, hookSites, sections };
