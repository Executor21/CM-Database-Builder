'use strict';
// Fitting a patch around code that another patch or the maker of a database put in an exe.
//  - A piece of the patch in the added 2 MB part (".nick") whose place is taken is moved to an empty
//    place there: its relative jumps and calls are corrected, and so are the jumps of the patch's other
//    pieces that lead into it (data/patchrel.json lists where the jumps are).
//  - In "Apply known bug fixes" (a set of separate fixes) a fix whose place in the game's code is taken
//    is left out, with the pieces that jump into it.
// Anything else that does not fit: the patch is not written. The result always passes the guard.
const pt = require('../../cm0102-core/exe/core/patcher');
const guard = require('../../cm0102-core/exe/core/guard');
const REL = require('../data/patchrel.json');

const NICK_FILE = 0x6dc000, NICK_VA = 0xde7000, NICK_END = 0x8dc000;
const BUNDLES = new Set(['bugfixes']);          // sets of separate fixes: one can be left out
const va = (o) => (o >= NICK_FILE ? o - NICK_FILE + NICK_VA : o + 0x400000);
const hexb = (h) => Array.from(pt.hexBytes(h));
const i32 = (a, p) => (a[p] | (a[p + 1] << 8) | (a[p + 2] << 16) | (a[p + 3] << 24));
const put32 = (a, p, v) => { a[p] = v & 255; a[p + 1] = (v >> 8) & 255; a[p + 2] = (v >> 16) & 255; a[p + 3] = (v >>> 24) & 255; };

// pieces of an option or extra patch: [{ key, i, o, bytes }]
function piecesOfOption(opt) {
  const out = [];
  for (const key of opt.patches) pt.P[key].forEach(([o, h], i) => out.push({ key, i, o, bytes: hexb(h) }));
  return out;
}
function piecesOfExternal(id) {
  return REL._runs[id].map(([o, h], i) => ({ key: 'ext:' + id, i, o, bytes: hexb(h) }));
}
const relOf = (p) => (REL[p.key] || []).find(x => x.i === p.i);

// does the piece fit where it is? (every byte it changes holds the original, the tool's own or, in the
// added part, nothing)
function fits(buf, own, p) {
  for (let j = 0; j < p.bytes.length; j++) {
    const o = p.o + j;
    if (o >= buf.length) continue;
    const cur = buf[o];
    if (cur === p.bytes[j]) continue;
    if (o >= guard.EXE_SIZE ? cur === 0 : guard.ORIG.get(o) === cur) continue;
    if (own.get(o) === cur) continue;
    return false;
  }
  return true;
}

// targets of the 5-byte jumps and calls (and 0f 8x jumps) in a piece: [{ at (index of rel32), size, target }]
function jumpsIn(p) {
  const out = [];
  const b = p.bytes;
  for (let q = 0; q < b.length; q++) {
    if ((b[q] === 0xe8 || b[q] === 0xe9) && q + 5 <= b.length) out.push({ at: q + 1, target: va(p.o) + q + 5 + i32(b, q + 1) });
    if (b[q] === 0x0f && b[q + 1] >= 0x80 && b[q + 1] <= 0x8f && q + 6 <= b.length) out.push({ at: q + 2, target: va(p.o) + q + 6 + i32(b, q + 2) });
  }
  return out;
}

// an empty place in the added part for n bytes, away from every piece and from code that is there
function freePlace(buf, n, taken, own) {
  const need = n + 32;
  // above every place that other code keeps numbers in
  const refs = guard.nickRefs(buf, own);
  const floor = refs.length ? refs[refs.length - 1] - NICK_VA + NICK_FILE + 0x400 : NICK_FILE;
  let run = 0;
  for (let o = Math.min(buf.length, NICK_END) - 1; o >= floor; o--) {
    if (buf[o] === 0 && !taken.some(([a, z]) => o >= a && o < z)) { run++; if (run >= need) return o + 16; }
    else run = 0;
  }
  return -1;
}

// Returns { bytes, moved, left } or { error }.
function fitPieces(input, pieces, { bundle = false, extra = [] } = {}) {
  let buf = input;
  if (pieces.some(p => p.o + p.bytes.length > buf.length)) { buf = pt.expand(Uint8Array.from(buf)); }
  else buf = Uint8Array.from(buf);
  const own = guard.owned(input);
  let keep = pieces.map(p => ({ ...p, bytes: p.bytes.slice() }));
  const moved = [], left = [];

  // pieces in the added part that do not fit: moved
  const taken = keep.map(p => [p.o - 16, p.o + p.bytes.length + 16]);
  for (const p of keep) {
    if (p.o < NICK_FILE || fits(buf, own, p)) continue;
    const r = relOf(p);
    if (!r || !r.whole) return { error: 'a piece of it cannot be moved' };
    const oldVa = va(p.o), len = p.bytes.length;
    const inside = (t) => t >= oldVa && t < oldVa + len;
    // the piece as it reads at another place (its jumps out corrected)
    const movedTo = (at) => {
      const b = p.bytes.slice(), delta = at - p.o;
      for (const pos of r.rel) {
        if (pos < 0) { const q = -pos; const t = oldVa + q + 1 + ((b[q] << 24) >> 24); if (!inside(t)) return null; continue; }
        const t = oldVa + pos + 4 + i32(b, pos);
        if (!inside(t)) put32(b, pos, i32(b, pos) - delta);
      }
      return b;
    };
    // moved there in an earlier run? (a piece that jumps into it already leads to a copy of it)
    let at = -1;
    for (const q of keep) {
      if (q === p || at >= 0) continue;
      for (const j of jumpsIn(q)) {
        if (!inside(j.target) || q.o + j.at + 4 > buf.length) continue;
        const now = va(q.o) + j.at + 4 + i32(buf, q.o + j.at);
        const cand = now - (j.target - oldVa) - NICK_VA + NICK_FILE;
        const b = cand >= NICK_FILE && cand + len <= buf.length ? movedTo(cand) : null;
        if (b && b.every((x, k) => buf[cand + k] === x)) { at = cand; break; }
      }
    }
    if (at < 0) at = freePlace(input.length >= NICK_END ? input : buf, len, taken, own);
    if (at < 0) return { error: 'no empty place for it' };
    const nb = movedTo(at);
    if (!nb) return { error: 'a piece of it cannot be moved' };
    const delta = at - p.o;
    p.bytes = nb;
    // the other pieces' jumps into it
    for (const q of keep) {
      if (q === p) continue;
      for (const j of jumpsIn(q)) if (inside(j.target)) put32(q.bytes, j.at, i32(q.bytes, j.at) + delta);
      // an address of it written as a number: cannot be followed
      for (let k = 0; k + 4 <= q.bytes.length; k++) if (inside(i32(q.bytes, k) >>> 0) && !jumpsIn(q).some(j => j.at === k)) return { error: 'a piece of it cannot be moved' };
    }
    moved.push({ from: p.o, to: at, size: len });
    p.o = at;
    taken.push([at - 16, at + len + 16]);
  }


  // pieces in the game's code that do not fit: left out (only in a set of separate fixes)
  const bad = keep.filter(p => p.o < NICK_FILE && !fits(buf, own, p));
  if (bad.length) {
    if (!bundle) return { error: 'the game code it changes was changed by other code' };
    const out = new Set(bad);
    for (let more = true; more;) {
      more = false;
      for (const p of keep) {
        if (out.has(p)) continue;
        if (jumpsIn(p).some(j => [...out].some(d => j.target >= va(d.o) && j.target < va(d.o) + d.bytes.length))) { out.add(p); more = true; }
      }
    }
    keep = keep.filter(p => !out.has(p));
    left.push(...bad);
    if (!keep.some(p => p.o < NICK_FILE)) return { error: 'every fix of it meets other code' };
  }

  for (const p of keep) buf.set(p.bytes, p.o);
  for (const list of extra) pt.write(buf, list);
  if (guard.foreign(input, buf, own).length) return { error: 'it still meets other code' };
  return { bytes: buf, moved, left };
}

function fitOption(buf, opt) {
  const extra = [];
  if (opt.spacemaker) extra.push(pt.P.tapanispacemaker);
  if (opt.misc) extra.push(pt.miscOn(pt.MISC[opt.misc]));
  return fitPieces(buf, piecesOfOption(opt), { bundle: opt.patches.every(k => BUNDLES.has(k)), extra });
}
function fitExternal(buf, id) {
  return fitPieces(buf, piecesOfExternal(id), { bundle: false });
}
function describeFit(r) {
  const t = [];
  if (r.moved.length) t.push(r.moved.length + ' piece' + (r.moved.length > 1 ? 's' : '') + ' moved to an empty place');
  if (r.left.length) t.push(r.left.length + ' fix' + (r.left.length > 1 ? 'es' : '') + ' left out (other code there)');
  return t.join(', ');
}

module.exports = { fitOption, fitExternal, fitPieces, describeFit, piecesOfOption };
