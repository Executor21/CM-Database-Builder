'use strict';
// "Database names": the names cm0102.exe 3.9.68 looks up in the database at every load (set_key_ids
// 0x601a40: nations, competitions, awards, clubs, colours, continents). When a database has no row with
// one of them, the game shows "index.cpp 5809" ("Unable to find the ... index") and stops. Databases made
// for another era rename those rows (USSR, West Germany, English First Division...), and their makers ship
// an exe with the names changed to match. This part finds the missing names, suggests the row of the
// database that takes each one's place, and writes the chosen names into the exe.
//
// Where the new names go: the texts of the error box (1,234 texts, 33 KB in .data, only used as the
// "%s" of that box) are given one short text, and their area holds the new names. The game's own
// name texts stay as they were; only the 4-byte addresses that point at them change. Nothing is
// added to the exe, so CM0102Patcher and the other patches work on it as before.

const N_DEFAULT = () => require('../data/names.json');
const pt = require('./patcher');
const guard = require('./guard');

// room that stays empty above the new texts (CM Database Builder sets 0x4000: code that reads a fixed length from a name must not run off the end of the section)
let ROOM_ABOVE = 0;
const setRoomAbove = n => { ROOM_ABOVE = n; };

const TABLES = ['colour', 'nation', 'comp', 'continent', 'award', 'club'];
// table ids of index.dat: club 0/1, colour 2, continent 3, nation 4, staff comps (awards) 11, club comps 12/16
const TABLE_IDS = { club: [0, 1], colour: [2], continent: [3], nation: [4], award: [11], comp: [12, 16] };
const ROW_SIZE = { club: 581, colour: 58, continent: 198, nation: 290, award: 101, comp: 107 };
const LABEL = { club: 'club', comp: 'competition', nation: 'nation', award: 'award', colour: 'colour', continent: 'continent' };

const SIGNATURE = 'CM Start Year names 1';
const BOX_TEXT = 'database name';       // what the error box now says in place of the old text
const ERROR_FUNCTION = 0x60d780;          // shows "Unable to find the %s index" (index.cpp 5809)

// ---------------------------------------------------------------- exe helpers
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
function putU32(b, o, v) { b[o] = v & 255; b[o + 1] = (v >>> 8) & 255; b[o + 2] = (v >>> 16) & 255; b[o + 3] = (v >>> 24) & 255; }

function pe(b) {
  if (b.length < 0x400 || b[0] !== 0x4d || b[1] !== 0x5a) return null;
  const p = u32(b, 0x3c);
  if (p + 0x100 > b.length || u32(b, p) !== 0x4550) return null;
  const count = b[p + 6] | (b[p + 7] << 8), optSize = b[p + 20] | (b[p + 21] << 8);
  const base = u32(b, p + 24 + 28);
  const secs = [];
  for (let i = 0; i < count; i++) {
    const t = p + 24 + optSize + i * 40;
    secs.push({ vsize: u32(b, t + 8), va: u32(b, t + 12), rawSize: u32(b, t + 16), raw: u32(b, t + 20) });
  }
  return { base, secs };
}
function vaToOffset(b, va, info) {
  const x = info || pe(b);
  if (!x) return -1;
  for (const s of x.secs) { const r = va - x.base - s.va; if (r >= 0 && r < s.rawSize) return s.raw + r; }
  return -1;
}
function offsetToVa(b, off, info) {
  const x = info || pe(b);
  if (!x) return -1;
  for (const s of x.secs) { const r = off - s.raw; if (r >= 0 && r < s.rawSize) return x.base + s.va + r; }
  return -1;
}
// a name text at a file offset (Windows-1252 shown as latin1 code points), or null
function textAt(b, off) {
  if (off < 0) return null;
  let e = off;
  while (e < b.length && e - off < 120 && b[e] !== 0) e++;
  if (e - off < 1 || e - off >= 120 || e >= b.length) return null;
  let s = '';
  for (let i = off; i < e; i++) { if (b[i] < 0x20 || b[i] === 0x7f) return null; s += String.fromCharCode(b[i]); }
  return s;
}
const bytesOf = (s) => Uint8Array.from(s, c => c.charCodeAt(0) & 255);

// PUSH imm32 directly before CALL 0x60d780: the text the error box names
function findLabelSites(b) {
  const x = pe(b); const out = [];
  if (!x) return out;
  const text = x.secs[0];
  const end = Math.min(b.length - 5, text.raw + text.rawSize);
  for (let i = text.raw + 5; i < end; i++) {
    if (b[i] !== 0xe8 || b[i - 5] !== 0x68) continue;
    const va = x.base + text.va + (i - text.raw);
    const rel = u32(b, i + 1) | 0;
    if (((va + 5 + rel) >>> 0) === ERROR_FUNCTION) out.push(i - 4);
  }
  return out;
}

// ---------------------------------------------------------------- names compared as the game does
// (the game compares ignoring the case of A to Z)
const fold = (s) => s.replace(/[A-Z]/g, c => c.toLowerCase());
const ACC = { 'à': 'a', 'á': 'a', 'â': 'a', 'ã': 'a', 'ä': 'a', 'å': 'a', 'æ': 'ae', 'ç': 'c', 'è': 'e', 'é': 'e', 'ê': 'e', 'ë': 'e', 'ì': 'i', 'í': 'i', 'î': 'i', 'ï': 'i', 'ð': 'd', 'ñ': 'n', 'ò': 'o', 'ó': 'o', 'ô': 'o', 'õ': 'o', 'ö': 'o', 'ø': 'o', 'ù': 'u', 'ú': 'u', 'û': 'u', 'ü': 'u', 'ý': 'y', 'ÿ': 'y', 'ß': 'ss', 'š': 's', 'ž': 'z', 'œ': 'oe' };
// the same name written another way: case, accents, spaces, dots and dashes do not count
function plain(s) {
  return s.toLowerCase().replace(/[\u00c0-\u017f]/g, c => ACC[c] || c).replace(/[^a-z0-9]+/g, ' ').trim();
}
const CLUB_WORDS = new Set(['fc', 'cf', 'cd', 'sd', 'ud', 'club', 'de', 'del', 'la', 'el', 'c', 'f', 'd', 's', 'a', 'u', 'r', 'sc', 'ac', 'as', 'afc', 'cfc', 'sv', 'vfb', 'vfl', 'tsv', 'bsg', 'ii', 'b', 'the', 'and', 'clube', 'futebol', 'football', 'calcio', 'real', 'sad', 'cp', 'sk', 'fk', 'if', 'bk', 'ik']);
function clubPlain(s) { return plain(s).split(' ').filter(w => w && !CLUB_WORDS.has(w)).join(' '); }

// likeness of two texts, 0 to 1 (Dice on letter pairs)
function likeness(a, b) {
  if (a === b) return a ? 1 : 0;
  if (a.length < 2 || b.length < 2) return 0;
  const m = new Map();
  for (let i = 0; i < a.length - 1; i++) { const k = a.substr(i, 2); m.set(k, (m.get(k) || 0) + 1); }
  let hit = 0;
  for (let i = 0; i < b.length - 1; i++) { const k = b.substr(i, 2); const n = m.get(k); if (n) { hit++; m.set(k, n - 1); } }
  return (2 * hit) / (a.length + b.length - 2);
}

// ---------------------------------------------------------------- database
const decode = (b, o, n) => { let s = ''; for (let i = o; i < o + n && b[i]; i++) s += String.fromCharCode(b[i]); return s; };
// file(name) -> bytes or null (name as in index.dat, any case)
function readDatabaseWith(file) {
  const index = file('index.dat');
  if (!index) throw new Error('The Data folder has no index.dat.');
  const entries = [];
  for (let k = 0; k < 22 && 8 + (k + 1) * 67 <= index.length; k++) {
    const at = 8 + k * 67;
    entries.push({ file: decode(index, at, 51), id: u32(index, at + 51) | 0, count: u32(index, at + 55) | 0, offset: u32(index, at + 59) | 0 });
  }
  const db = {};
  const cache = new Map();
  for (const t of TABLES) {
    const rows = [];
    for (const id of TABLE_IDS[t]) for (const e of entries.filter(x => x.id === id && x.count > 0)) {
      if (!cache.has(e.file.toLowerCase())) cache.set(e.file.toLowerCase(), file(e.file));
      const b = cache.get(e.file.toLowerCase());
      if (!b) continue;
      const n = ROW_SIZE[t];
      for (let r = 0; r < e.count; r++) {
        const p = e.offset + r * n;
        if (p + n > b.length) break;
        rows.push({ id: u32(b, p) | 0, name: decode(b, p + 4, 51), nation: t === 'club' ? u32(b, p + 83) | 0 : -1 });
      }
    }
    db[t] = { rows };
  }
  const nations = new Map(db.nation.rows.map(r => [r.id, r.name]));
  db.nationName = (id) => nations.get(id) || '';
  return db;
}
function readDatabase(dir) {
  const fs = require('fs'), path = require('path');
  const list = fs.readdirSync(dir);
  return readDatabaseWith((name) => {
    const hit = list.find(f => f.toLowerCase() === name.toLowerCase());
    return hit ? new Uint8Array(fs.readFileSync(path.join(dir, hit))) : null;
  });
}

// ---------------------------------------------------------------- the exe's names
// Our area: the texts of the error box. Free parts = the area less the texts that something else points at.
function areaParts(N) {
  const parts = [];
  let at = N.labels.start;
  for (const [o, n] of N.labels.protect) {
    if (o > at) parts.push([at, o]);
    at = Math.max(at, o + n);
  }
  if (at < N.labels.end) parts.push([at, N.labels.end]);
  return parts.map(([a, e]) => [(a + 3) & ~3, e]).filter(([a, e]) => e - a >= 8);
}
function hasOurArea(b, N) { return hasOldArea(b, N) || !!nickBlock(b); }
function hasOldArea(b, N) {
  N = N || N_DEFAULT();
  const [a] = areaParts(N)[0];
  return a + SIGNATURE.length < b.length && textAt(b, a) === SIGNATURE;
}
function inOldArea(b, va, N, x) {
  const o = vaToOffset(b, va, x);
  return o >= N.labels.start && o < N.labels.end;
}

// 1.7.0 on: the new names go in the added part of the exe (".nick", file 0x6dc000 = memory 0xde7000),
// in one block that starts with SIGNATURE2; only the places of the names that change point there.
const SIGNATURE2 = 'CM Start Year names 2';
const NICK_FILE = 0x6dc000, NICK_VA = 0xde7000, NICK_END = 0x8dc000;
function nickBlock(b) {
  const sig = bytesOf(SIGNATURE2);
  const end = Math.min(b.length, NICK_END) - sig.length - 1;
  outer: for (let o = NICK_FILE; o < end; o++) {
    if (b[o] !== sig[0]) continue;
    for (let i = 1; i < sig.length; i++) if (b[o + i] !== sig[i]) continue outer;
    if (b[o + sig.length] !== 0 || (o > NICK_FILE && b[o - 1] !== 0)) continue;
    let e = o + sig.length + 1;
    while (e < Math.min(b.length, NICK_END) && !(b[e] === 0 && b[e - 1] === 0)) e++;
    return [o, e];
  }
  return null;
}
const areaCache = new WeakMap();
function inArea(b, va, N, x) {
  if (!areaCache.has(b)) areaCache.set(b, { old: hasOldArea(b, N), blk: nickBlock(b) });
  const c = areaCache.get(b);
  if (c.old && inOldArea(b, va, N, x)) return true;
  const o = va - NICK_VA + NICK_FILE;
  return !!c.blk && o >= c.blk[0] && o < c.blk[1];
}

// For each slot: the names the exe looks for now, and whether its places can be changed.
function exeNames(b, N) {
  N = N || N_DEFAULT();
  const x = pe(b);
  const ours = hasOurArea(b, N);
  let all = 0, good = 0;
  const slots = N.slots.map(([table, names], i) => {
    const now = new Set(); let writable = 0, other = 0, changed = false, moved = 0, count = 0;
    for (const n of names) for (const [site, origVa] of N.sites[n] || []) {
      all++;
      if (site + 4 > b.length) { other++; continue; }
      const cur = u32(b, site);
      const mine = ours && inArea(b, cur, N, x);
      if (cur === origVa || mine) writable++; else other++;
      count++;
      const t = textAt(b, vaToOffset(b, cur, x));
      // code moved by another patch: the place no longer holds a name pointer
      if (t === null) { if (cur !== origVa && !mine) moved++; continue; }
      good++;
      now.add(t);
      if (t !== n) changed = true;
    }
    return { i, table, original: names, now: [...now], writable: writable > 0, changed, unknown: count > 0 && moved === count };
  });
  return { slots, readable: all > 0 && good * 2 >= all, ours };
}

// ---------------------------------------------------------------- matching rows of two name lists
// Each original row -> the row of the other database in its place: rows with the same name that is
// unique in both are fixed points (kept in order); between them, rows pair up in order when both
// sides have as many, else by likeness.
function align(a, b, like) {
  const fa = a.map(fold), fb = b.map(fold);
  const map = new Map();
  const solve = (i0, i1, j0, j1, depth) => {
    if (i0 >= i1 || j0 >= j1) return;
    const ca = new Map(), cb = new Map();
    for (let i = i0; i < i1; i++) ca.set(fa[i], (ca.get(fa[i]) || 0) + 1);
    for (let j = j0; j < j1; j++) cb.set(fb[j], (cb.get(fb[j]) || 0) + 1);
    const posB = new Map();
    for (let j = j0; j < j1; j++) if (cb.get(fb[j]) === 1) posB.set(fb[j], j);
    const pairs = [];
    for (let i = i0; i < i1; i++) if (ca.get(fa[i]) === 1 && posB.has(fa[i])) pairs.push([i, posB.get(fa[i])]);
    // longest run of pairs in order on both sides
    const keep = lis(pairs);
    if (!keep.length || depth > 6) {
      if (i1 - i0 === j1 - j0) for (let k = 0; k < i1 - i0; k++) map.set(i0 + k, [j0 + k, fa[i0 + k] === fb[j0 + k] ? 'same' : 'place']);
      else if ((i1 - i0) * (j1 - j0) <= 400000) {
        for (let i = i0; i < i1; i++) {
          let best = -1, score = 0;
          for (let j = j0; j < j1; j++) { const s = like(a[i], b[j]); if (s > score) { score = s; best = j; } }
          if (best >= 0 && score >= 0.5) map.set(i, [best, 'near']);
        }
      }
      return;
    }
    let pi = i0, pj = j0;
    for (const [i, j] of keep) { solve(pi, i, pj, j, depth + 1); map.set(i, [j, 'same']); pi = i + 1; pj = j + 1; }
    solve(pi, i1, pj, j1, depth + 1);
  };
  solve(0, a.length, 0, b.length, 0);
  return map;
}
function lis(pairs) {
  const tails = [], prev = new Array(pairs.length).fill(-1), idx = [];
  pairs.forEach(([, j], k) => {
    let lo = 0, hi = tails.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (tails[m] < j) lo = m + 1; else hi = m; }
    tails[lo] = j; idx[lo] = k; prev[k] = lo > 0 ? idx[lo - 1] : -1;
  });
  const out = [];
  for (let k = tails.length ? idx[tails.length - 1] : -1; k >= 0; k = prev[k]) out.push(pairs[k]);
  return out.reverse();
}

// ---------------------------------------------------------------- what is missing, and suggestions
// refs: other exes of the same database (its maker's exe): [{ name, bytes }]
// Returns { slots: [...], missing, total, readable, ours }. Each missing slot has `options`: up to 6
// suggestions [{ name, how, score }] best first, and `pick`: the one chosen (each row of the database
// is given to one slot only; the game sets one name per row).
const HOW = { ref: 'the database\'s own exe', same: 'same name, written another way', place: 'row in the same place', near: 'similar row', similar: 'similar name', guess: 'unused row (check it)' };
function analyse(b, db, refs, N) {
  N = N || N_DEFAULT();
  refs = refs || [];
  const ex = exeNames(b, N);
  const refNames = refs.map(r => ({ name: r.name, slots: exeNames(r.bytes, N) })).filter(r => r.slots.readable);
  const byTable = {};
  for (const t of TABLES) {
    const rows = db[t].rows.filter(r => r.name);
    const folded = new Map();
    for (const r of rows) if (!folded.has(fold(r.name))) folded.set(fold(r.name), r.name);
    byTable[t] = { rows, folded, plain: new Map(rows.map(r => [plain(r.name), r.name])), taken: new Set() };
    // a row with the name of a key the load does not check is taken by that key
    for (const n of (N.code && N.code[t]) || []) byTable[t].taken.add(fold(n));
  }
  const first = new Map();    // a key that the game checks twice has two slots with the same names
  const slots = ex.slots.map(s => {
    const T = byTable[s.table];
    const key = s.table + '\u0001' + s.original.join('\u0001');
    if (first.has(key)) s.dup = first.get(key); else first.set(key, s.i);
    const has = s.now.map(n => T.folded.get(fold(n))).find(Boolean) || null;
    if (has) T.taken.add(fold(has));
    return { ...s, label: LABEL[s.table], has, ok: !!has || s.unknown };
  });
  // the original database's rows matched with this one's, per table
  const aligned = {};
  for (const t of TABLES) {
    if (t === 'club') continue;
    const si = N.si[t];
    aligned[t] = { map: align(si, byTable[t].rows.map(r => r.name), (p, q) => likeness(plain(p), plain(q))), si };
  }
  const clubsByNation = new Map();
  for (const r of byTable.club.rows) {
    const k = fold(db.nationName(r.nation));
    if (!clubsByNation.has(k)) clubsByNation.set(k, []);
    clubsByNation.get(k).push(r.name);
  }
  // nation names of the original -> this database (USSR for Russia, ...)
  const nationNow = new Map();
  {
    const al = aligned.nation;
    for (const [i, [j]] of al.map) nationNow.set(fold(al.si[i]), fold(byTable.nation.rows[j].name));
  }
  const siClub = new Map(N.si.club.map(([n, nat]) => [fold(n), nat]));

  for (const s of slots) {
    if (s.ok || s.dup != null) continue;
    const T = byTable[s.table];
    const opts = [];
    const add = (name, how, score) => { if (name && !opts.some(o => fold(o.name) === fold(name))) opts.push({ name, how, score }); };
    for (const r of refNames) for (const n of r.slots.slots[s.i].now) { const hit = T.folded.get(fold(n)); if (hit) add(hit, 'ref', 1); }
    for (const n of [...s.original, ...s.now]) { const hit = T.plain.get(plain(n)); if (hit) add(hit, 'same', 0.97); }
    if (s.table === 'club') {
      for (const n of s.original) {
        const nat = siClub.get(fold(n));
        const natNow = nat != null ? (nationNow.get(fold(nat)) || fold(nat)) : null;
        const pool = natNow != null ? clubsByNation.get(natNow) || [] : [];
        const p = clubPlain(n);
        const scored = pool.map(c => [c, Math.max(likeness(p, clubPlain(c)), likeness(plain(n), plain(c)))]).sort((x, y) => y[1] - x[1]);
        for (const [c, sc] of scored.slice(0, 4)) if (sc >= 0.45) add(c, sc >= 0.75 ? 'similar' : 'near', 0.5 + sc * 0.45);
      }
    } else {
      const al = aligned[s.table];
      for (const n of s.original) {
        al.si.forEach((siName, i) => {
          if (fold(siName) !== fold(n) || !al.map.has(i)) return;
          const [j, kind] = al.map.get(i);
          const name = T.rows[j].name;
          const sc = likeness(plain(n), plain(name));
          add(name, kind === 'near' ? 'near' : 'place', kind === 'near' ? 0.55 + sc * 0.35 : 0.7 + sc * 0.25);
        });
      }
    }
    // similar names anywhere in the table
    const p = plain(s.original[0]);
    const scored = T.rows.map(r => [r.name, likeness(p, plain(r.name))]).sort((x, y) => y[1] - x[1]);
    for (const [c, sc] of scored.slice(0, 3)) if (sc >= 0.6) add(c, 'similar', 0.4 + sc * 0.45);
    opts.sort((x, y) => y.score - x.score);
    s.options = opts.slice(0, 6);
  }
  // give each row to one slot: best scores first
  const want = [];
  for (const s of slots) if (!s.ok && s.dup == null) s.options.forEach((o, k) => want.push([o.score - k * 0.001, s, o]));
  want.sort((x, y) => y[0] - x[0]);
  for (const [, s, o] of want) {
    if (s.pick) continue;
    const T = byTable[s.table];
    if (T.taken.has(fold(o.name))) continue;
    T.taken.add(fold(o.name)); s.pick = o;
  }
  // still none: the most alike row that no slot has
  for (const s of slots) {
    if (s.ok || s.pick || s.dup != null) continue;
    const T = byTable[s.table];
    const p = plain(s.original[0]);
    let best = null, score = -1;
    for (const r of T.rows) { if (T.taken.has(fold(r.name))) continue; const sc = likeness(p, plain(r.name)); if (sc > score) { score = sc; best = r.name; } }
    if (best) { T.taken.add(fold(best)); s.pick = { name: best, how: 'guess', score: 0 }; s.options.push(s.pick); }
  }
  for (const s of slots) if (s.dup != null && !s.ok) { s.pick = slots[s.dup].pick; s.options = slots[s.dup].options; }
  const missing = slots.filter(s => !s.ok && s.dup == null);
  // tables with fewer rows than the exe has names for: some names can get no row at all
  const short = {};
  for (const t of TABLES) {
    const need = slots.filter(s => s.table === t && s.dup == null).length + ((N.code && N.code[t]) || []).filter(n => byTable[t].folded.has(fold(n))).length;
    const have = byTable[t].folded.size;
    if (missing.some(s => s.table === t && !s.pick)) short[t] = { rows: have, need };
  }
  return {
    slots, total: slots.length, missing: missing.length, readable: ex.readable, ours: ex.ours,
    notWritable: missing.filter(s => !s.writable).length, unknown: slots.filter(s => s.unknown && s.dup == null).length, refs: refNames.map(r => r.name), short,
    rows: Object.fromEntries(TABLES.map(t => [t, byTable[t].rows.map(r => r.name)])),
    // rows the found names and the unchecked keys already take (folded)
    used: Object.fromEntries(TABLES.map(t => [t, [...new Set([...slots.filter(x => x.has && x.table === t).map(x => fold(x.has)), ...((N.code && N.code[t]) || []).map(fold)])]])),
  };
}

// ---------------------------------------------------------------- writing
// Is the error-box text area as the original has it (or as this tool left it)?
function areaState(b, N) {
  return hasOurArea(b, N) ? 'ours' : 'original';
}

// names: { slotIndex: new name } (a name equal to the slot's original name puts the original back).
// Returns { bytes, done: n } with a new Uint8Array; throws if the exe cannot take them.
function writeNames(input, names, N) {
  N = N || N_DEFAULT();
  let b = Uint8Array.from(input);
  if (b.length < NICK_END || !pt.isExpanded(b)) b = pt.expand(b);
  const x = pe(b);
  const old = hasOldArea(b, N), blk = nickBlock(b);
  const mineVa = (va) => (old && inOldArea(b, va, N, x)) || (blk && va - NICK_VA + NICK_FILE >= blk[0] && va - NICK_VA + NICK_FILE < blk[1]);
  // every place -> the text it should point at (null = the original address)
  const want = new Map();
  // a second spelling that is the first name of another slot belongs to that slot ("Belgian Third Division A" is also what the exe
  // tries when "Belgian Third Division" is not there): a new name for the one must not change the name of the other
  const owner = new Map();
  N.slots.forEach(([kind, list], i) => { if (!owner.has(kind + '|' + list[0])) owner.set(kind + '|' + list[0], i); });
  N.slots.forEach(([kind, list], i) => {
    for (const n of list) for (const [site, origVa] of (n !== list[0] && owner.has(kind + '|' + n) && owner.get(kind + '|' + n) !== i ? [] : N.sites[n] || [])) {
      if (site + 4 > b.length) continue;
      const cur = u32(b, site);
      const mine = mineVa(cur);
      if (cur !== origVa && !mine) continue;               // another patch moved this place: leave it
      if (Object.prototype.hasOwnProperty.call(names, i)) {
        const v = names[i];
        want.set(site, v == null || list.some(o => o === v) ? null : v);
      } else if (mine && !want.has(site)) want.set(site, textAt(b, vaToOffset(b, cur, x)));
      else if (!want.has(site)) want.set(site, null);
    }
  });
  // CM Start Year 1.4-1.6 kept the names in the texts of the "index.cpp" error box: those go back
  if (old) {
    for (const [o, v] of guard.ORIG) if ((o >= N.labels.start && o < N.labels.end)) b[o] = v;
    for (const s of N.labels.sites) for (let i = 0; i < 4; i++) b[s + i] = guard.ORIG.get(s + i);
  }
  const blkRange = blk ? [blk[0] - NICK_FILE + NICK_VA, blk[1] - NICK_FILE + NICK_VA] : null;
  if (blk) b.fill(0, blk[0], blk[1]);
  // the new block: an empty place above every place that other code keeps numbers in
  const texts = [...new Set([...want.values()].filter(v => v != null))];
  const vaOf = new Map();
  let used = 0;
  if (texts.length) {
    const size = [SIGNATURE2, ...texts].reduce((t, s) => t + bytesOf(s).length + 1, 0) + 1;
    const refs = guard.nickRefs(b).filter(v => !blkRange || v < blkRange[0] || v >= blkRange[1]);
    const floor = refs.length ? refs[refs.length - 1] - NICK_VA + NICK_FILE + 0x400 : NICK_FILE;
    let at = -1, run = 0;
    for (let o = NICK_END - 1 - ROOM_ABOVE; o >= Math.max(floor, NICK_FILE); o--) {
      if (b[o] === 0) { run++; if (run >= size + 32) { at = o + 16; break; } } else run = 0;
    }
    if (at < 0) throw new Error('There is not enough empty room in the exe for the new names.');
    let p = at;
    for (const s of [SIGNATURE2, ...texts]) {
      const bytes = bytesOf(s);
      b.set(bytes, p); b[p + bytes.length] = 0;
      vaOf.set(s, p - NICK_FILE + NICK_VA);
      p += bytes.length + 1;
    }
    used = p - at;
  }
  let done = 0;
  const siteOrig = new Map();
  for (const list of Object.values(N.sites)) for (const [s0, v0] of list) siteOrig.set(s0, v0);
  for (const [site, v] of want) {
    const origVa = siteOrig.get(site);
    const nv = v == null ? origVa : vaOf.get(v);
    if (u32(b, site) !== nv) { putU32(b, site, nv); done++; }
  }
  return { bytes: b, places: done, used };
}

module.exports = {
  setRoomAbove,
  TABLES, LABEL, HOW, SIGNATURE, pe, vaToOffset, offsetToVa, textAt, findLabelSites, fold, plain, likeness, align,
  readDatabase, readDatabaseWith, exeNames, analyse, areaState, writeNames, hasOurArea, nickBlock, SIGNATURE2,
};
