'use strict';
// The changes that CM Database Builder (Make Game Exe) and CM Database Tool (Adapt To CM0102) write into the exe,
// apart from the names (known.js): league sizes, promotion and relegation, cups, the Time Machine, places in the
// European cups, nation swaps, competitions that are switched off or hidden. Read only: they belong to a database, so this tool names them and never writes them.
// A change is named only when ALL its bytes are there; half of one stays an unknown change.
const D = require('../data/builder-changes.json');
const { currentYear } = require('../../cm0102-core/exe/core/startyear');

const u32 = (b, o) => (o + 4 <= b.length ? (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0 : -1);
const le = (v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
const bytes = (h) => Uint8Array.from(Buffer.from(h, 'hex'));
const has = (buf, runs) => runs.length > 0 && runs.every(([o, b]) => at(buf, o, b));
const at = (buf, o, list) => o >= 0 && o + list.length <= buf.length && list.every((v, i) => buf[o + i] === v);

const toRuns = (l) => l.map(([o, , nw]) => [o, [...bytes(nw)]]);
const SIZES = Object.entries(D.sizes).map(([place, s]) => ({ place, season: s.season, runs: toRuns(s.runs) }));
// Own numbers of clubs and those of a season (League Sizes): the shared library reads them out of the exe and knows every byte that belongs to them.
const { freeSizesIn } = require('../../cm0102-core/db/sizes');
// Changes that can share bytes with another change of the Builder (a longer instruction that both rewrite): only the
// bytes that differ from the original count, and only they get the name.
const changedOnly = (l) => l.flatMap(([o, old, nw]) => { const a = bytes(old), b = bytes(nw); return [...b].map((v, i) => [o + i, [v], a[i]]).filter(x => x[1][0] !== x[2]).map(x => [x[0], x[1]]); });
const PROMOTION = Object.entries(D.promotion).map(([place, l]) => ({ place, options: l.map(o => ({ runs: changedOnly(o.runs), whole: toRuns(o.runs) })).sort((a, b) => b.runs.length - a.runs.length) }));
const FILLING = D.filling.map(changedOnly);
// D.older: the same season as an older Builder wrote it, for what is left
// (what: the league changes that it wrote otherwise; not: places of the newer way that it does not have; runs: its own)
const OLDER = D.older.map(o => { if (!o.what) return o; const l = new Map(D.seasons.find(s => s.year === o.year).leagues[o.what].map(x => [x[0], x])); for (const x of o.not) l.delete(x); for (const x of o.runs) l.set(x[0], x); return { year: o.year, leagues: { [o.what]: [...l.values()].sort((a, b) => a[0] - b[0]) }, world: [], places: {}, points: {} }; });
const SEASONS = [...D.seasons, ...OLDER].map(s => ({ year: s.year, leagues: Object.entries(s.leagues).map(([k, l]) => [k, changedOnly(l)]), world: changedOnly(s.world), places: Object.entries(s.places).map(([k, l]) => [k, changedOnly(l)]), points: Object.entries(s.points).map(([k, l]) => [k, changedOnly(l)]) }));
// points for a win of a league: its code in every form that the tools give it, each with three and with two points. The bytes that make the difference get the name
const differ = (a, b) => [...a.keys()].filter(k => a[k] !== b[k]);
const POINTS = (D.points || []).map(l => ({ name: l.name, at: l.at, game: bytes(l.code[0][0]), gameDiff: differ(bytes(l.code[0][0]), bytes(l.code[0][1])), forms: l.code.flatMap(([three, two], i) => { const a = bytes(three), b = bytes(two), diff = differ(a, b); return [{ win: 2, code: b, diff }, ...(i ? [{ win: 3, code: a, diff }] : [])]; }) }));
const CUPS = D.cups.map(c => ({ name: c.name, shapes: c.shapes.map(s => ({ ...s, code: bytes(s.code), extra: toRuns(s.extra) })) }));

// A cup (db/comps.ts): its code is fixed, the rows of its table hold what the user chose. Every value must be one that the
// Builder can write, so a cup that something else changed stays an unknown change. Returns what was chosen, or null.
const ROW = 49, DRAW = 4, FIRST = 6, DECIDER = 8, SECOND = 10, VENUE = 12, REPLAYS = 25, LEGS = 26, DAYS = 27, WIN = 32, LOSE = 36, SEEDED = 0x400, KEEP = 0x700;
const FREE = new Set([DRAW, FIRST, FIRST + 1, DECIDER, DECIDER + 1, SECOND, SECOND + 1, REPLAYS, LEGS, DAYS, ...[0, 1, 2, 3].flatMap(i => [VENUE + i, WIN + i, LOSE + i])]);
const u16 = (b, o) => b[o] | (b[o + 1] << 8), i32 = (b, o) => u32(b, o) | 0;
function cupChoice(buf, s) {
  if (s.at + s.code.length > buf.length) return null;
  const now = buf.subarray(s.at, s.at + s.code.length), end = s.table + s.rounds * ROW;
  for (let i = 0; i < now.length; i++) if (now[i] !== s.code[i] && !(i >= s.table && i < end && FREE.has((i - s.table) % ROW))) return null;
  if (!s.extra.every(([o, b]) => at(buf, o, b))) return null;
  let rounds = false, money = 0, draw = false;
  for (let r = s.table; r < end; r += ROW) {
    const was = (f) => f(s.code, r), is = (f) => f(now, r), same = (f) => was(f) === is(f);
    if ((now[r + DRAW] ^ s.code[r + DRAW]) & ~1) return null;
    if ((u16(now, r + FIRST) ^ u16(s.code, r + FIRST)) & KEEP & ~SEEDED) return null;
    if (now[r + DRAW] !== s.code[r + DRAW] || (u16(now, r + FIRST) ^ u16(s.code, r + FIRST)) & SEEDED) draw = true;
    const venue = (b, o) => u32(b, o + VENUE), format = (b, o) => [u16(b, o + FIRST) & ~KEEP, u16(b, o + DECIDER), u16(b, o + SECOND), b[o + LEGS], b[o + REPLAYS]].join(), days = now[r + DAYS];
    if (!same(format) || !same((b, o) => b[o + DAYS]) || !same(venue)) {
      const f = is(format), known = f === '3,0,0,1,0' || f === '1,0,0,1,0' ? days === 0 : f === '0,3,0,1,1' || f === '0,3,0,2,0' || f === '0,7,0,2,0' ? days > 0 && days <= 14 : false;
      if (!known || (now[r + LEGS] === 2 ? is(venue) !== 0 : !same(venue))) return null;
      rounds = true;
    }
    const pay = [WIN, LOSE].map(f => i32(now, r + f));
    if (!same((b, o) => i32(b, o + WIN)) || !same((b, o) => i32(b, o + LOSE))) { if (pay.some(v => v < 0 || v > 20e6)) return null; money++; }
  }
  return [rounds && 'rounds', money && 'prize money', draw && 'draw'].filter(Boolean);
}
const CWC = D.cwc ? toRuns(D.cwc.runs) : [];
const SOUTHAM = D.southam ? toRuns(D.southam.runs) : [];
const CUPNAMES = D.cupnames ? toRuns(D.cupnames.runs) : [];
const EMPTYROWS = D.emptyrows ? toRuns(D.emptyrows.runs) : [];
const NATION = new Map();   // value in the exe -> name
for (const [n, v] of Object.entries(D.nations)) if (!NATION.has(v)) NATION.set(v, n.replace(/(^|[\s&-])([a-z])/g, (_m, a, b) => a + b.toUpperCase()));

// Numbers of the European cup places (db/europlaces.ts): the sets of values that are written together, 7 places
const EURO_AT = [0x5043ed, 0x50440f, 0x503d48, 0x504755, 0x503da1, 0x5045f1, 0x503dac];
const EURO_SETS = [];
for (const [two, groups] of [[15, 9], [31, 12]]) for (const [mid, rest] of [[3, 2], [3, 3], [5, 4], [5, 5]]) EURO_SETS.push([groups, two, two, mid, mid, rest, rest]);
// a nation without a national cup gets its UEFA Cup places from the league (db/swap.ts)
const NO_CUP = [0x504819, [0xe9, 0x0a, 0x03, 0x00, 0x00]];

// "Hide leagues that are switched off" (db/adapt.ts): a jump in the list of the start screen and its code at the end of .text
const HIDE_SITE = 0x41d767, HIDE_CAVE = 0x5660e5, HIDE_BACK = 0x41d76d, HIDE_SKIP = 0x41db7e;
function hideCode(ids) {
  const c = [], rel = (to) => c.push(...le(to - (HIDE_CAVE + c.length + 4)));
  const hide = 6 + 10 * ids.length + 5;
  c.push(0x0f, 0x84); rel(HIDE_SKIP);
  for (const id of ids) { c.push(0x80, 0x7d, 0x00, id, 0x0f, 0x84); rel(HIDE_CAVE + hide); }
  c.push(0xe9); rel(HIDE_BACK);
  c.push(0xc6, 0x85, 0x1c, 0x01, 0x00, 0x00, 0x00, 0x83, 0x3d, 0x04, 0x2d, 0xae, 0x00, 0x10, 0x7e, 0x0a, 0xc7, 0x05, 0x04, 0x2d, 0xae, 0x00, 0x10, 0x00, 0x00, 0x00, 0xe9); rel(HIDE_SKIP);
  return c;
}
function hidden(buf) {
  if (!at(buf, HIDE_SITE, [0xe9, ...le(HIDE_CAVE - HIDE_SITE - 5), 0x90])) return null;
  const ids = [];
  for (let o = HIDE_CAVE + 6; at(buf, o, [0x80, 0x7d, 0x00]) && ids.length < 256; o += 10) ids.push(buf[o + 3]);
  const code = hideCode(ids);
  return ids.length && at(buf, HIDE_CAVE, code) ? { ids, code } : null;
}

// [{ label, runs: [[offset, bytes]], whole }]: every change of the two tools that this exe holds. runs: the bytes that get
// the name; whole: the whole instructions that were written, when that is more
function find(buf) {
  const out = [];
  for (const s of SIZES) if (s.runs.every(([o, b]) => at(buf, o, b))) out.push({ label: 'League sizes of ' + s.season + ': ' + s.place + ' (CM Database Builder)', runs: s.runs });
  for (const p of PROMOTION) { const o = p.options.find(x => has(buf, x.runs)); if (o) out.push({ label: 'Promotion and relegation: ' + p.place + ' (CM Database Builder)', runs: o.runs, whole: o.whole }); }
  for (const c of CUPS) {
    let what = null; const i = c.shapes.findIndex(s => (what = cupChoice(buf, s))); if (i < 0) continue;
    const s = c.shapes[i]; if (i) what.unshift('number of clubs');
    out.push({ label: 'Cup: ' + c.name + (what.length ? ', ' + what.join(', ') : '') + ' (CM Database Builder)', runs: [[s.at, [...buf.subarray(s.at, s.at + s.code.length)]], ...s.extra] });
  }
  const fill = FILLING.find(l => has(buf, l));
  if (fill) out.push({ label: 'Cup: German Cup, clubs of the lower divisions (CM Database Builder)', runs: fill });
  // the seasons share many changes (two points for a win): the season of the exe's start year gives them its name, another season only what is left
  const year = currentYear(buf), named = new Set();
  const add = (label, runs, by) => { if (!has(buf, runs) || runs.every(([o]) => named.has(o))) return; for (const [o] of runs) named.add(o); out.push({ label: label + (by || ' (CM Database Builder)'), runs }); };
  // the user can change the points of a league after the season: where the code of a league is whole in one of its forms, the bytes of
  // its points do not have to be those of the season. They get the name of the league, the rest that of the season
  const now = POINTS.map(l => ({ ...l, form: l.forms.find(x => at(buf, l.at, x.code)) })), free = new Set(now.flatMap(l => (l.form ? l.form.diff : at(buf, l.at, l.game) ? l.gameDiff : []).map(k => l.at + k)));
  const own = (label, runs) => add(label, has(buf, runs) ? runs : runs.filter(([o]) => !free.has(o)));
  const season = (s, add) => {
    const name = 'Time Machine ' + s.year + '-' + String(s.year + 1).slice(2) + ': ';
    for (const [k, l] of s.leagues) add(name + k, l);
    for (const [k, l] of s.places) if (!out.some(x => x.label.startsWith('Promotion and relegation: ' + k))) add(name + 'promotion and relegation, ' + k, l);
    for (const [k, l] of s.points) add(name + 'two points for a win' + (k === 'points' ? '' : ', ' + k), l);
    add(name + 'World Cups and European Championships', s.world);
  };
  for (const s of SEASONS) if (s.year === year) season(s, own);
  for (const f of freeSizesIn(buf, o => free.has(o))) add('League sizes of the user: ' + f.place + ' ' + Object.values(f.sizes).join(', '), f.bytes.flatMap(b => [...bytes(b.new)].map((v, k) => [b.at + k, [v]])).filter(([o, v]) => !free.has(o) || buf[o] === v[0]), ' (CM Database Builder)');
  for (const l of now) {
    const f = l.form; if (!f) continue;
    add((f.win === 2 ? 'Two' : 'Three') + ' points for a win: ' + l.name, f.diff.map(k => [l.at + k, [f.code[k]]]), ' (CM Database Builder)');
  }
  for (const s of SEASONS) if (s.year !== year) season(s, add);
  const euro = EURO_AT.map(o => buf[o]), set = EURO_SETS.findIndex(x => x.every((v, i) => v === euro[i]));
  if (set > 0) out.push({ label: 'Places in the European cups (CM Database Builder)', runs: EURO_AT.map((o, i) => [o, [euro[i]]]) });

  // who plays in which place
  const holder = new Map();
  for (const [place, p] of Object.entries(D.places)) {
    const v = u32(buf, p.sites[0]), own = D.nations[place.toLowerCase()];
    if (!NATION.has(v) || !p.sites.every(o => u32(buf, o) === v)) continue;
    holder.set(v, place);
    if (v !== own) out.push({ label: 'Nation swap: ' + NATION.get(v) + ' in the place of ' + place + ' (CM Database Builder or Database Tool)', runs: p.sites.map(o => [o, le(v)]) });
  }
  for (const [nation, c] of Object.entries(D.continental)) {
    const place = holder.get(D.nations[nation.toLowerCase()]);
    if (!place || place === nation) continue;
    const runs = [...c.top.map(o => [o, le(D.places[place].top)]), ...c.cup.map(o => [o, le(D.places[place].cup)])];
    if (runs.every(([o, b]) => at(buf, o, b))) out.push({ label: 'Nation swap: continental cups of ' + nation + ' (CM Database Builder or Database Tool)', runs });
  }
  if (at(buf, ...NO_CUP)) out.push({ label: 'Nation swap: UEFA Cup places of a nation without a cup (CM Database Builder or Database Tool)', runs: [NO_CUP] });

  // the European Cup Winners' Cup: its code, and the list of the clubs of the first season
  if (D.cwc && CWC.every(([o, b]) => at(buf, o, b))) out.push({ label: 'European Cups Of The Time, With The Cup Winners\' Cup (CM Database Builder)', runs: [...CWC, [D.cwc.realAt, [...buf.subarray(D.cwc.realAt, D.cwc.realAt + D.cwc.realRoom)]]] });
  // the South American cups of the time: the Supercopa, the Copa CONMEBOL, Mercosur and Merconorte from 1998
  if (SOUTHAM.length && SOUTHAM.every(([o, b]) => at(buf, o, b))) out.push({ label: 'South American Cups Of The Time (CM Database Builder)', runs: [...SOUTHAM, [D.southam.realAt, [...buf.subarray(D.southam.realAt, D.southam.realAt + D.southam.realRoom)]]] });
  // the names of the competitions that change with the years
  if (CUPNAMES.length && CUPNAMES.every(([o, b]) => at(buf, o, b))) out.push({ label: 'Names Of The Competitions By Year (CM Database Builder)', runs: [...CUPNAMES, [D.cupnames.namesAt, [...buf.subarray(D.cupnames.namesAt, D.cupnames.namesAt + D.cupnames.namesRoom)]]] });
  if (EMPTYROWS.length && EMPTYROWS.every(([o, b]) => at(buf, o, b))) out.push({ label: 'No Empty Years In The History Of These Cups (CM Database Builder)', runs: EMPTYROWS });
  const off = D.switches.filter(o => buf[o] === 0xeb);
  if (off.length) out.push({ label: 'Competitions switched off (CM Database Builder or Database Tool)', runs: off.map(o => [o, [0xeb]]) });
  const h = hidden(buf);
  if (h) {
    const pe = u32(buf, 0x3c), sec = pe + 24 + (buf[pe + 20] | (buf[pe + 21] << 8)), rawSize = u32(buf, sec + 16);
    const runs = [[HIDE_SITE, [...buf.subarray(HIDE_SITE, HIDE_SITE + 6)]], [HIDE_CAVE, h.code]];
    if (u32(buf, sec + 8) === rawSize) runs.push([sec + 8, le(rawSize)]);   // the section is mapped to its end
    out.push({ label: 'Leagues hidden on the start screen (CM Database Tool)', runs });
  }
  return out;
}
// which change of the two tools owns a byte (offset -> label): a patch must not write there
function owners(buf) {
  const m = new Map();
  for (const c of find(buf)) for (const [o, b] of c.whole || c.runs) for (let i = 0; i < b.length; i++) if (!m.has(o + i)) m.set(o + i, c.label);
  return m;
}
module.exports = { OLDER, find, owners, DATA: D };
