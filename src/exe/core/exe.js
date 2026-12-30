'use strict';
// PE helpers for cm0102.exe: sections, address <-> file offset, texts.
const IMAGE = 0x400000;
const ORIGINAL_SHA256 = '0c78e7da6d0bcb4603fa179449bbe6d1b6b5e1c627a22c445d14d489bd9bff86';
const ORIGINAL_SIZE = 0x6dc000, EXPANDED_SIZE = 0x8dc000;

function sections(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (buf.length < 0x200 || dv.getUint16(0, true) !== 0x5a4d) return [];
  const pe = dv.getUint32(0x3c, true);
  if (pe + 24 > buf.length || dv.getUint32(pe, true) !== 0x4550) return [];
  const n = dv.getUint16(pe + 6, true), opt = dv.getUint16(pe + 20, true);
  const out = [];
  for (let i = 0; i < n; i++) {
    const o = pe + 24 + opt + 40 * i;
    if (o + 40 > buf.length) break;
    let name = '';
    for (let k = 0; k < 8 && buf[o + k]; k++) name += String.fromCharCode(buf[o + k]);
    out.push({ name, va: IMAGE + dv.getUint32(o + 12, true), vsize: dv.getUint32(o + 8, true), raw: dv.getUint32(o + 20, true), rsize: dv.getUint32(o + 16, true) });
  }
  return out;
}
function fileOfVa(secs, v) {
  for (const s of secs) if (v >= s.va && v < s.va + Math.max(s.vsize, s.rsize)) return v - s.va < s.rsize ? s.raw + (v - s.va) : -2;
  return -1;
}
function vaOfFile(secs, f) {
  for (const s of secs) if (f >= s.raw && f < s.raw + s.rsize) return s.va + (f - s.raw);
  return null;
}
function sectionOfFile(secs, f) {
  if (f < 0x400) return { name: 'header' };
  for (const s of secs) if (f >= s.raw && f < s.raw + s.rsize) return s;
  return null;
}
// a text (letters, digits, punctuation) that starts at file offset f, or null
function textAt(buf, f, max = 80) {
  if (f < 0 || f >= buf.length) return null;
  let s = '';
  for (let i = f; i < buf.length && s.length < max; i++) {
    const c = buf[i];
    if (c === 0) break;
    if (c < 0x20 || c > 0x7e) return s.length >= 3 ? s : null;
    s += String.fromCharCode(c);
  }
  return s.length >= 3 ? s : null;
}
const hex = (n) => '0x' + (n >>> 0).toString(16);
module.exports = { IMAGE, ORIGINAL_SHA256, ORIGINAL_SIZE, EXPANDED_SIZE, sections, fileOfVa, vaOfFile, sectionOfFile, textAt, hex };
