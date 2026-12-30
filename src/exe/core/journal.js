'use strict';
// What the tool did to an exe: a backup of the exe as it was before the first change, and a journal next
// to it (every change with the bytes before and after) so the last change can be undone.
const fs = require('fs'), path = require('path');
const BACKUP = '.before-patch-manager.bak';
const JOURNAL = '.patch-manager.json';
const hex = (a) => Buffer.from(a).toString('hex');
const unhex = (h) => Uint8Array.from(Buffer.from(h, 'hex'));

const backupPath = (exe) => exe + BACKUP;
const journalPath = (exe) => exe + JOURNAL;
function read(exe) { try { return JSON.parse(fs.readFileSync(journalPath(exe), 'utf8')); } catch (e) { return { entries: [] }; } }
function write(exe, j) { fs.writeFileSync(journalPath(exe), JSON.stringify(j)); }

// changes between two exes: runs of changed bytes [{o, before, after}] (past the end of a: before = 0)
function diffEdits(a, b) {
  const out = [];
  const n = Math.max(a.length, b.length);
  let cur = null;
  for (let i = 0; i < n; i++) {
    const x = i < a.length ? a[i] : 0, y = i < b.length ? b[i] : 0;
    if (x !== y) {
      if (cur && cur.o + cur.after.length === i) { cur.before.push(x); cur.after.push(y); } else { cur = { o: i, before: [x], after: [y] }; out.push(cur); }
    }
  }
  return out.map(e => ({ o: e.o, before: Uint8Array.from(e.before), after: Uint8Array.from(e.after) }));
}

// writes `next` over the exe file (atomic), keeps the backup and the journal. label: text for the history.
function commit(exe, prev, next, label, ids) {
  if (!fs.existsSync(backupPath(exe))) fs.copyFileSync(exe, backupPath(exe));
  const tmp = exe + '.pm-tmp';
  fs.writeFileSync(tmp, next);
  fs.renameSync(tmp, exe);
  const j = read(exe);
  j.entries.push({ time: new Date().toISOString(), label, ids, oldLength: prev.length, newLength: next.length,
    edits: diffEdits(prev, next).map(e => [e.o, hex(e.before), hex(e.after)]) });
  write(exe, j);
}
function history(exe) {
  return read(exe).entries.map((e, i) => ({ index: i, time: e.time, label: e.label, ids: e.ids, bytes: e.edits.reduce((s, [, , a]) => s + a.length / 2, 0), grown: e.newLength > e.oldLength }));
}
// undo the last change when the exe still holds exactly what that change wrote
function undoLast(exe, buf) {
  const j = read(exe);
  const e = j.entries[j.entries.length - 1];
  if (!e) return { error: 'There is nothing to undo.' };
  if (buf.length !== e.newLength) return { error: 'The exe has a different size than after that change (' + buf.length + ' bytes, not ' + e.newLength + '): something else changed it. Use "Restore the backup" if you want the exe from before the first change.' };
  const out = Uint8Array.from(buf);
  for (const [o, b, a] of e.edits) {
    const after = unhex(a);
    for (let i = 0; i < after.length; i++) if (out[o + i] !== after[i]) return { error: 'Byte 0x' + (o + i).toString(16) + ' is not what that change wrote: the exe was changed after it. Nothing was undone.' };
  }
  for (const [o, b] of e.edits) out.set(unhex(b), o);
  const res = out.length > e.oldLength && out.subarray(e.oldLength).every(v => v === 0) ? out.subarray(0, e.oldLength) : out;
  return { next: Uint8Array.from(res), entry: e, journal: j };
}
function dropLast(exe, j) { j.entries.pop(); write(exe, j); }
module.exports = { commit, history, undoLast, dropLast, backupPath, journalPath, diffEdits, read };
