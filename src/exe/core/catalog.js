'use strict';
// The patch catalog (data/catalog.json): state of each patch in an exe, what it needs, what it clashes
// with, and the plans to put one in or take it out. Pure functions on Uint8Array; nothing is written here.
// An edit is [file offset, old bytes (the original 3.9.68 bytes), new bytes, old bytes listed in the .patch
// file when those are not the original ones]. Bytes past the end of the original exe are 0.
const CATALOG = require('../data/catalog.json');
const pt = require('../../cm0102-core/exe/core/patcher');
const check = require('../../cm0102-core/exe/core/check');
const exe = require('./exe');
const sy = require('../../cm0102-core/exe/core/startyear');
const builder = require('./builder');

// the same context CM Start Year gives the patch check (the check code is in cm0102-core)
const ctxOf = (b) => ({ year: sy.currentYear(b) });
// problems that the plan brings: 'stop' ones are errors, the others are warnings
function checkPlan(before, after, errors, warnings) {
  for (const b of check.newProblems(before, after, ctxOf(before), ctxOf(after))) (b.level === 'stop' ? errors : warnings).push(check.describe(b));
}

const byId = new Map(CATALOG.map(p => [p.id, p]));
const prep = (p) => { p.runs = p.edits.map(([o, a, b, c]) => ({ o, old: H(a), nw: H(b), fo: c ? H(c) : null })); return p; };
const H = (h) => pt.hexBytes(h);
// expand the hex strings once
for (const p of CATALOG) prep(p);
// a patch that the user added (.patch file); replaces an entry with the same id
function addEntry(e) {
  prep(e);
  const i = CATALOG.findIndex(p => p.id === e.id);
  if (i >= 0) CATALOG.splice(i, 1);
  CATALOG.push(e); byId.set(e.id, e);
  rel = buildRelations();
}
function removeEntry(id) { const i = CATALOG.findIndex(p => p.id === id); if (i >= 0) { CATALOG.splice(i, 1); byId.delete(id); rel = buildRelations(); } }

function cur(buf, o) { return o < buf.length ? buf[o] : 0; }
// does the patch change this byte (against the original, or against what its file says is there)
const changes = (r, i) => r.old[i] !== r.nw[i] || (r.fo !== null && r.fo[i] !== r.nw[i]);

// ---------------------------------------------------------------- state of one patch
// counts over the bytes the patch changes (old != new):
//  on: all new | off: all original | partial: some new, rest original | other: some byte is none of both
// the bytes that patches built on p write over p's own (Assistant Pick over Space to Continue)
const builtOn = new WeakMap();
function builtOnMap(p) {
  let m = builtOn.get(p);
  if (!m || m.rel !== rel) {
    m = { rel, map: new Map() };
    for (const id of rel.neededBy(p.id)) for (const r of byId.get(id).runs) for (let i = 0; i < r.nw.length; i++) {
      const k = r.o + i;
      if (!m.map.has(k)) m.map.set(k, new Set());
      m.map.get(k).add(r.nw[i]);
    }
    builtOn.set(p, m);
  }
  return m.map;
}
function count(buf, p) {
  let total = 0, nw = 0, old = 0, fileOld = 0, other = 0, past = 0;
  const over = builtOnMap(p);
  let depOn = null;
  const dependentOn = () => (depOn === null ? (depOn = rel.neededBy(p.id).some(id => stateOf(buf, byId.get(id)).state === 'on')) : depOn);
  for (const r of p.runs) for (let i = 0; i < r.nw.length; i++) {
    if (r.old[i] === r.nw[i]) continue;
    total++;
    const o = r.o + i, v = cur(buf, o);
    if (o >= buf.length) past++;
    if (v === r.nw[i]) nw++;
    else if (over.has(o) && over.get(o).has(v) && (v !== r.old[i] || dependentOn())) nw++;   // written over by a patch built on this one
    else if (v === r.old[i]) old++;
    else if (r.fo && v === r.fo[i]) fileOld++;
    else other++;
  }
  return { total, nw, old, fileOld, other, past };
}
function stateOf(buf, p) {
  const c = count(buf, p);
  let state;
  if (c.total === 0) state = 'off';
  else if (c.nw === c.total) state = 'on';
  else if (c.nw === 0 && c.other === 0 && c.fileOld === 0) state = 'off';
  else if (c.nw === 0 && c.other === 0) state = 'off-assumed';   // only the bytes another patch would put there
  else if (c.nw > 0 && c.other === 0) state = 'partial';
  else if (c.nw * 20 >= c.total) state = 'partial-other';   // fewer: the same bytes by chance, other code is there
  else state = 'changed';   // bytes that are neither the original nor the patch: other code is there
  return { ...c, state };
}

// ---------------------------------------------------------------- relations between patches (static)
function buildRelations() {
  const owner = new Map();   // offset -> [{id, nw, old, fo}]
  for (const p of CATALOG) for (const r of p.runs) for (let i = 0; i < r.nw.length; i++) {
    if (!changes(r, i)) continue;
    const k = r.o + i;
    if (!owner.has(k)) owner.set(k, []);
    owner.get(k).push({ id: p.id, nw: r.nw[i], old: r.old[i], fo: r.fo ? r.fo[i] : null });
  }
  const needs = new Map(), clash = new Map(), share = new Map();
  const put = (m, a, b) => { if (!m.has(a)) m.set(a, new Set()); m.get(a).add(b); };
  for (const list of owner.values()) {
    for (const a of list) for (const b of list) {
      if (a.id === b.id) continue;
      if (a.fo !== null && a.fo !== a.old && a.fo === b.nw) put(needs, a.id, b.id);          // a was made for an exe that has b
      else if (a.nw !== b.nw) put(clash, a.id, b.id);                                         // two different new bytes for one place
      else put(share, a.id, b.id);                                                            // the same new byte
    }
  }
  for (const p of CATALOG) for (const q of p.requires || []) put(needs, p.id, q);
  // a patch that is built on another one (needs it) does not clash with it, in either direction
  for (const [a, set] of needs) for (const b of set) {
    if (clash.has(a)) clash.get(a).delete(b);
    if (clash.has(b)) clash.get(b).delete(a);
  }
  const arr = (m, id) => [...(m.get(id) || [])];
  return { needs: (id) => arr(needs, id), clash: (id) => arr(clash, id), share: (id) => arr(share, id),
    neededBy: (id) => CATALOG.filter(p => needs.has(p.id) && needs.get(p.id).has(id)).map(p => p.id) };
}
let rel = buildRelations();
const relations = { needs: (id) => rel.needs(id), clash: (id) => rel.clash(id), share: (id) => rel.share(id), neededBy: (id) => rel.neededBy(id) };


function stateAll(buf) {
  const out = {};
  for (const p of CATALOG) out[p.id] = stateOf(buf, p);
  return out;
}

// ---------------------------------------------------------------- plans
const hx = (n) => '0x' + n.toString(16);
const byteHex = (v) => v.toString(16).padStart(2, '0');
function expandedNeeded(buf, p) { return p.runs.some(r => r.o + r.nw.length > buf.length); }

// ids: the patches to put in, in order (the caller adds the ones that are needed). Returns
// { ok, errors:[text], warnings:[text], edits:[{o,before,after}], buf (the new exe), expand }
// CM Database Builder and CM Database Tool wrote at a place of this patch: changing it would break the game that goes with
// that database. Returns the name of their change, or ''.
function ownedBy(owner, p, writes) {
  for (const r of p.runs) for (let i = 0; i < r.nw.length; i++) if (changes(r, i) && owner.has(r.o + i) && writes(r, i)) return owner.get(r.o + i);
  return '';
}
function planApply(buf, ids, ctx = {}) {
  const errors = [], warnings = [], edits = [];
  let work = Uint8Array.from(buf);
  let expand = false;
  const done = new Set(), owner = builder.owners(buf);
  for (const id of ids) {
    const p = byId.get(id);
    if (!p) { errors.push('Unknown patch ' + id); continue; }
    const st = stateOf(work, p);
    if (st.state === 'on') { warnings.push(p.name + ' is already in the exe.'); done.add(id); continue; }
    const mine = ownedBy(owner, p, (r, i) => cur(work, r.o + i) !== r.nw[i]);
    if (mine) { errors.push(p.name + ' is not written: a change of this database is there. ' + mine + '. Change it in the tool that made it.'); continue; }
    if (st.state === 'changed' || st.state === 'partial-other') {
      const bad = [];
      for (const r of p.runs) for (let i = 0; i < r.nw.length && bad.length < 4; i++) {
        if (!changes(r, i)) continue;
        const v = cur(work, r.o + i);
        if (v !== r.old[i] && v !== r.nw[i] && !(r.fo && v === r.fo[i])) bad.push(hx(r.o + i) + ' holds ' + byteHex(v) + ', the patch expects ' + byteHex(r.old[i]));
      }
      errors.push(p.name + ' is not written: other code is where it writes (' + bad.join('; ') + '). The old bytes do not match.');
      continue;
    }
    for (const q of relations.needs(id)) {
      if (done.has(q) || ids.includes(q)) continue;
      const qp = byId.get(q);
      if (stateOf(work, qp).state !== 'on') errors.push(p.name + ' needs ' + qp.name + ', which is not in the exe.');
    }
    for (const q of relations.clash(id)) {
      const qp = byId.get(q);
      if (qp && ['on', 'partial'].includes(stateOf(work, qp).state)) errors.push(p.name + ' and ' + qp.name + ' write different bytes in the same place; take one of them out first.');
    }
    if (p.runs.some(r => r.o + r.nw.length > work.length)) {
      if (!pt.isExpanded(work) && work.length < exe.EXPANDED_SIZE) { work = pt.expand(work); expand = true; }
      else if (work.length < exe.EXPANDED_SIZE) { const w2 = new Uint8Array(exe.EXPANDED_SIZE); w2.set(work); work = w2; expand = true; }
    }
    if (p.runs.some(r => r.o + r.nw.length > work.length)) { errors.push(p.name + ' writes past the end of the exe.'); continue; }
    if (p.note) warnings.push(p.name + ': ' + p.note);
    // what the patch assumed about other patches (old bytes of its file)
    if (st.state !== 'off-assumed' && p.runs.some(r => r.fo && r.fo.some((v, i) => v !== r.old[i] && r.old[i] !== r.nw[i]) && relations.needs(id).length))
      warnings.push(p.name + ' was made for an exe that already has ' + relations.needs(id).map(q => byId.get(q).name).join(', ') + ': a part of it works only with that.');
    for (const r of p.runs) {
      const before = Uint8Array.from(work.subarray(r.o, r.o + r.nw.length));
      work.set(r.nw, r.o);
      if (before.some((v, i) => v !== r.nw[i])) edits.push({ o: r.o, before, after: Uint8Array.from(r.nw) });
    }
    done.add(id);
  }
  if (!errors.length) checkPlan(buf, work, errors, warnings);
  return { ok: errors.length === 0, errors, warnings, edits, buf: work, expand };
}

function planRemove(buf, ids) {
  const errors = [], warnings = [], edits = [];
  const work = Uint8Array.from(buf);
  const removing = new Set(ids), owner = builder.owners(buf);
  for (const id of ids) {
    const p = byId.get(id);
    const st = stateOf(work, p);
    if (st.state === 'off' || st.state === 'off-assumed') { warnings.push(p.name + ' is not in the exe.'); continue; }
    const mine = ownedBy(owner, p, (r, i) => cur(work, r.o + i) === r.nw[i]);
    if (mine) { errors.push(p.name + ' is not taken out: a change of this database is there. ' + mine + '. Change it in the tool that made it.'); continue; }
    for (const q of relations.neededBy(id)) {
      const qp = byId.get(q);
      if (!removing.has(q) && stateOf(work, qp).state === 'on') errors.push(qp.name + ' needs ' + p.name + '; take ' + qp.name + ' out first.');
    }
    // bytes that another patch that stays also writes with the same value are left
    const keep = new Set();
    for (const q of relations.share(id)) {
      const qp = byId.get(q);
      if (removing.has(q) || stateOf(work, qp).state !== 'on') continue;
      // a patch that is only a part of this one (Tapani's space maker inside the World Cup fix) goes with
      // it, unless another patch that stays is built on it
      const part = qp.runs.every(r => r.nw.every((v, i) => r.old[i] === v || p.runs.some(x => r.o + i >= x.o && r.o + i < x.o + x.nw.length && x.nw[r.o + i - x.o] === v)));
      const wanted = relations.neededBy(q).some(x => !removing.has(x) && stateOf(work, byId.get(x)).state === 'on');
      if (part && !wanted) continue;
      for (const r of qp.runs) for (let i = 0; i < r.nw.length; i++) keep.add(r.o + i);
    }
    let left = 0;
    for (const r of p.runs) for (let i = 0; i < r.nw.length; i++) {
      if (!changes(r, i)) continue;
      const o = r.o + i, v = cur(work, o);
      // a patch built on another one: what the other puts there stays when this one goes
      const back = r.fo && r.fo[i] !== r.old[i] && relations.needs(id).some(q => !removing.has(q) && stateOf(work, byId.get(q)).state === 'on') ? r.fo[i] : r.old[i];
      if (v === back) continue;
      if (v !== r.nw[i]) { errors.push(p.name + ' is not taken out: ' + hx(o) + ' holds ' + byteHex(v) + ', not the patch byte ' + byteHex(r.nw[i]) + ' (changed after the patch).'); i = r.nw.length; break; }
      if (keep.has(o)) { left++; continue; }
      if (o >= work.length) continue;
      edits.push({ o, before: Uint8Array.of(v), after: Uint8Array.of(back) });
      work[o] = back;
    }
    if (left) warnings.push(left + ' bytes of ' + p.name + ' stay: another patch in the exe writes the same bytes.');
  }
  const merged = mergeEdits(edits);
  if (!errors.length) checkPlan(buf, work, errors, warnings);
  return { ok: errors.length === 0, errors, warnings, edits: merged, buf: work };
}
function mergeEdits(list) {
  list.sort((a, b) => a.o - b.o);
  const out = [];
  for (const e of list) {
    const l = out[out.length - 1];
    if (l && l.o + l.after.length === e.o) { l.before = Uint8Array.from([...l.before, ...e.before]); l.after = Uint8Array.from([...l.after, ...e.after]); }
    else out.push({ o: e.o, before: e.before, after: e.after });
  }
  return out;
}

module.exports = { CATALOG, byId, relations, addEntry, removeEntry, stateOf, stateAll, planApply, planRemove, mergeEdits, expandedNeeded };
