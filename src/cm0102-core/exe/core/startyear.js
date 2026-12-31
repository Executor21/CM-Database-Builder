'use strict';
// Start year of Championship Manager 01/02 (cm0102.exe 3.9.68).
//
// The code sites and fixes below are the ones of the "Change Start Year" option of Nick's
// CM0102Patcher (YearChanger.ApplyYearChangeToExe), with credit to Tapani, Saturn, xeno and the
// champman0102.co.uk community who found them. This tool writes ONLY these exe changes: it never
// adds CM0102Patcher's "date calc" hooks that move every date of birth, contract and history year
// while the game loads, and it never changes a file of the Data folder.
//
// Pure functions on a Uint8Array (file offsets). No Node or Electron here.

const PATCHES = require('../data/patches.json');
const ORIGINAL = require('../data/original.json');

const BASE_YEAR = 2001;
const MIN_YEAR = 1950;
const MAX_YEAR = 2100;
const EXE_SIZE = 0x6dc000;
const VERSION_OFFSET = 0x6d4394;      // "3.9.68"
const PRISTINE_SHA256 = '0c78e7da6d0bcb4603fa179449bbe6d1b6b5e1c627a22c445d14d489bd9bff86';

// Sites that hold the start year (u16). The first one is where the current year is read.
const START_YEAR = [0x13386, 0x140e5, 0x224f0, 0x44270, 0x44297, 0x55830, 0x5583d, 0x5f4ee, 0x5f97c, 0x5f981,
  0x16fc63, 0x1aee53, 0x1bab86, 0x1bac32, 0x1bace7, 0x1bb6ab, 0x1bc2c1, 0x1bc420, 0x1bc8b2, 0x1bf0ae, 0x1c070e,
  0x1c3068, 0x1db242, 0x2673c3, 0x267495, 0x267582, 0x26766d, 0x26775a, 0x267829, 0x2678f8, 0x2679c6, 0x267aa1,
  0x267b81, 0x267c6d, 0x267d5a, 0x267e55, 0x267f50, 0x268043, 0x268149, 0x268236, 0x268324, 0x268411, 0x2684ff,
  0x2685ed, 0x2686bc, 0x2687ac, 0x268899, 0x268987, 0x268a77, 0x268b65, 0x268c54, 0x268d40, 0x268e2f, 0x268f1d,
  0x26900b, 0x2690da, 0x3d2410, 0x41b93d, 0x430591, 0x430598, 0x4305dc, 0x430a64, 0x430f8e, 0x430fb4, 0x43129a,
  0x4312b4, 0x431608, 0x431622, 0x4318ad, 0x4318c6, 0x431b54, 0x431b6d, 0x431e66, 0x431e80, 0x4320b3, 0x4320cd,
  0x432324, 0x432577, 0x43290d, 0x433055, 0x43339d, 0x4336eb, 0x433c84, 0x433f8e, 0x434382, 0x43475d, 0x434aad,
  0x434dfd, 0x435297, 0x435c39, 0x435fca, 0x4362ef, 0x43668e, 0x436a55, 0x436d68, 0x4371a5, 0x4371d5, 0x4374e9,
  0x43805d, 0x438357, 0x43869f, 0x456ce0, 0x4fddd2, 0x5041f3, 0x5059b9, 0x5291b4,
  0x1836c6, 0x232e32,   // Ballon d'Or (xeno)
  0x503b76];            // UEFA coefficients
const YEAR_SITES = [
  [-19, [0x12638d, 0x1263ba]],
  [-3, [0x3e6819, 0x461e36]],
  [-2, [0x135d83, 0x135df2]],
  [-1, [0x55fd1, 0xdc02c, 0x12d2e2, 0x2b4ff4, 0x3e68fe, 0x3e691f, 0x45e98f]],
  [1, [0xdc135, 0x19b56c]],   // 0x19b56c: no season ticket money in the first year
  [2, [0x12d321, 0x29e84e]],
  [3, [0xdc113, 0x19ba24]],
  [9, [0x135d89, 0x135df8, 0x3a3d64, 0x3a3fd1, 0x3a4224, 0x3a4844, 0x3a4cb4, 0x3a4f68, 0x3a4fa1]],
];

// "Long ago" in the shopping lists of the computer clubs: a push of 1997 for the date 1 January 1997 that
// marks an empty place. The game keeps a target whose date is not before today, so in a game that starts
// before 1997 the lists are never cleaned: coaches slide into the places of the players and get a player's
// contract offered ("transfer_manager..cpp 10691"). CM0102Patcher does not know it. Before 2001 it moves
// with the start year (1997 is 2001 - 4). A third push, at 0x43afed, runs only for a save of an older
// version of the game; saves of 3.9.68 never reach it, so it stays.
const LONG_AGO = [0x43ce77, 0x439bbc];   // assess_club_squad, constructor of the lists
const LONG_AGO_BACK = 4;

// The first season whose fixtures the game reads (FIXTURE_MANAGER::load_fixtures, 0x5ac3da: cmp [year], 1980).
// It keeps the fixtures of a year in a file and leaves out every year before 1980 without a message: a game
// that starts earlier runs, but no league match is played and the tables stay at zero. The makers of the
// databases 65-66, 70-71 and 77-78 changed this number in their exes.
const FIXTURES_FROM = 0x1ac3e1;
const FIXTURES_FROM_BASE = 1980;
// The first year of the qualifiers for the World Cup (a campaign begins every 4 years: 2000, 2004...): Europe,
// South America, Asia. The game starts none before 2004. CM0102Patcher moves the first two when the start year
// is itself such a year, and all three for the years of QUALIFIERS_PATCHER; the rest is written here.
const QUALIFIERS = [0x5182dc, 0x52036e, 0x511cb8];
const QUALIFIERS_PATCHER = [1989, 1991, 1993, 1994, 1995, 1996, 1997];

// The two texts with the season, kept the same length: window title "01/02" and main menu "2001/02".
const TITLE_SHORT = 0x5cd33d;
const TITLE_LONG = 0x68029d;

function u16(buf, o) { return buf[o] | (buf[o + 1] << 8); }
function hexBytes(h) { const b = new Uint8Array(h.length / 2); for (let i = 0; i < b.length; i++) b[i] = parseInt(h.substr(i * 2, 2), 16); return b; }

// rec (optional Map): every written offset -> the byte written there
function writer(buf, rec) {
  const w = {
    put(o, bytes) { for (let i = 0; i < bytes.length; i++) { buf[o + i] = bytes[i] & 0xff; if (rec) rec.set(o + i, bytes[i] & 0xff); } },
    u8(o, v) { w.put(o, [v]); },
    u16(o, v) { w.put(o, [v, v >> 8]); },
    i32(o, v) { w.put(o, [v, v >> 8, v >> 16, v >> 24]); },
    hex(o, h) { w.put(o, hexBytes(h)); },
    patch(list) { for (const [o, h] of list) w.hex(o, h); },
    text(o, s) { w.put(o, Array.from(s, c => c.charCodeAt(0))); },
  };
  return w;
}

function isV3968(buf) {
  if (!buf || buf.length < VERSION_OFFSET + 6) return false;
  return String.fromCharCode(...buf.subarray(VERSION_OFFSET, VERSION_OFFSET + 6)) === '3.9.68';
}

function currentYear(buf) { return u16(buf, START_YEAR[0]); }

// CM0102Patcher's "new method" hooks: present when the first jump is there.
function hasDateShift(buf) {
  const has = (list) => list.every(([o, h]) => { const b = hexBytes(h); for (let i = 0; i < b.length; i++) if (buf[o + i] !== b[i]) return false; return true; });
  return {
    staff: has(PATCHES.datecalcpatchjumps.slice(0, 1)),
    history: has(PATCHES.comphistory_datecalcpatch.slice(0, 1)),
    any: has(PATCHES.datecalcpatchjumps.slice(0, 1)) || has(PATCHES.comphistory_datecalcpatch.slice(0, 1)),
  };
}

// In CM0102Patcher's history hook (file 0x566f29) the nation rows get "test dx,1; je +0; inc dx": the
// jump skips nothing, so World Cup, Euro and the other nation competitions move by (year - 2001) + 1 and
// leave their cycle (the community's 2021 and 2022 year patches change the byte at 0x566f30 for that).
// The tool writes "and dx,0xfffc" there: nation rows move in whole 4-year steps (the hook runs only for
// years after 2001, so dx is positive). asPatcher keeps CM0102Patcher's bytes.
const NATION_STEP_AT = 0x566f29;
const NATION_STEP_PATCHER = [0x66, 0xf7, 0xc2, 0x01, 0x00, 0x74, 0x00, 0x66, 0x42];
const NATION_STEP_TOOL = [0x66, 0x83, 0xe2, 0xfc, 0x90, 0x90, 0x90, 0x90, 0x90];
// keepHistory: the competition history hook is left out, so club and nation competition histories stay in their real years.
function addDateShift(buf, asPatcher = false, keepHistory = false) {
  const w = writer(buf);
  w.patch(PATCHES.datecalcpatch);
  w.patch(PATCHES.datecalcpatchjumps);
  if (keepHistory) return;
  w.patch(PATCHES.comphistory_datecalcpatch);
  if (!asPatcher && NATION_STEP_PATCHER.every((b, i) => buf[NATION_STEP_AT + i] === b))
    w.put(NATION_STEP_AT, NATION_STEP_TOOL);
}
function nationStepCode(buf) {
  if (NATION_STEP_TOOL.every((b, i) => buf[NATION_STEP_AT + i] === b)) return 'tool';
  if (NATION_STEP_PATCHER.every((b, i) => buf[NATION_STEP_AT + i] === b)) return 'patcher';
  return 'other';
}

// Takes the date-shift hooks out again (CM0102Patcher's own reverse patches).
function removeDateShift(buf) {
  const w = writer(buf);
  w.patch(PATCHES.datecalcpatch__reverse);
  w.patch(PATCHES.datecalcpatchjumps__reverse);
  w.patch(PATCHES.comphistory_datecalcpatch__reverse);
  // the tool's nation-step bytes (zeros in the original exe; CM0102Patcher's reverse skips 2 of them)
  if (nationStepCode(buf) !== 'other' || buf[NATION_STEP_AT + 4] === 0x90) w.put(NATION_STEP_AT, new Array(9).fill(0));
}

const ORIGINAL_BYTES = new Map();
for (const [o, h] of ORIGINAL.ranges) hexBytes(h).forEach((v, i) => ORIGINAL_BYTES.set(o + i, v));

// Undoes the start-year change that the file has now (the year at the first site): every byte that
// a change to that year writes, and that still holds what it wrote, gets the original 3.9.68 byte
// back (data/original.json, from the untouched exe). Bytes that another patch changed since are left
// alone, and so are Tapani's space maker and Euro fix (general fixes that other patches use too).
// The two season texts get their original text back when they hold a season.
function undoYear(buf) {
  const year = currentYear(buf);
  let undone = 0;
  if (year !== BASE_YEAR && year >= MIN_YEAR && year <= MAX_YEAR) {
    const rec = new Map();
    writeYear(Uint8Array.from(buf), year, rec);
    writeOldYears(Uint8Array.from(buf), year, rec);
    for (const [o, v] of rec) {
      if (buf[o] === v && ORIGINAL_BYTES.has(o) && buf[o] !== ORIGINAL_BYTES.get(o)) { buf[o] = ORIGINAL_BYTES.get(o); undone++; }
    }
  }
  const t = titles(buf);
  if (/^\d\d\/\d\d$/.test(t.short) && /^\d{4}\/\d\d$/.test(t.long)) writeTitles(buf, BASE_YEAR);
  return { year, undone };
}

// Port of YearChanger.ApplyYearChangeToExe (CM0102Patcher 2.33) for a year other than 2001.
function writeYear(buf, year, rec) {
  const w = writer(buf, rec);
  for (const o of START_YEAR) w.u16(o, year);
  for (const [d, list] of YEAR_SITES) for (const o of list) w.u16(o, year + d);

  // leap-year cycle
  w.u16(0x18b387, (year + 1) - ((year - 1) % 4));
  // Fixtures view: the first season can be looked at after a date change
  w.u8(0x1aee52, 0xb8);
  // season selection calc (else England 18/09)
  w.u8(0x41e9ca, 0x64);
  // Euro for 2019, 2023...
  if (year % 4 === 3) w.i32(0x1f9c0a, year - 7);
  // World Cup / Oceania fix so 2012 etc. work
  if (year % 4 === 0) {
    w.u16(0x5182dc, year);          // Euro qualifier start
    w.u8(0x518473, 0xeb);
    w.u16(0x52036e, year);          // South America qualifier start
    w.u8(0x5204b8, 0xeb);
  }
  // Yugoslavia is not a Euro host (Poland, as in the Tapani patch)
  w.put(0x1f9dad, [0x30, 0xf4]);

  if (year < 2001) writeBefore2001(buf, w, year);
}

function longAgo(buf) { return LONG_AGO.map(o => u16(buf, o)); }
// true when the lists' "long ago" is what this tool writes for the start year of the file
function longAgoRight(buf) {
  const year = currentYear(buf);
  return year >= BASE_YEAR || longAgo(buf).every(y => y === year - LONG_AGO_BACK);
}
// This tool's own addition to CM0102Patcher's year change, for years before 2001.
function writeLongAgo(buf, year, rec) {
  if (year >= BASE_YEAR) return;
  const w = writer(buf, rec);
  for (const o of LONG_AGO) w.u16(o, year - LONG_AGO_BACK);
}

// [offset, year] of the season numbers that this tool adds to CM0102Patcher's change: fixtures and qualifiers.
function seasonSites(year) {
  const out = [];
  if (year >= BASE_YEAR) return out;
  if (year < FIXTURES_FROM_BASE) out.push([FIXTURES_FROM, year]);
  if (!QUALIFIERS_PATCHER.includes(year)) {
    const first = Math.ceil(year / 4) * 4;
    for (const o of year % 4 === 0 ? QUALIFIERS.slice(2) : QUALIFIERS) out.push([o, first]);
  }
  return out;
}
// true when the season numbers are what this tool writes for the start year of the file
function seasonsRight(buf) { return seasonSites(currentYear(buf)).every(([o, y]) => u16(buf, o) === y); }
function writeSeasons(buf, year, rec) {
  const w = writer(buf, rec);
  for (const [o, y] of seasonSites(year)) w.u16(o, y);
}
// The first World Cup of a game that starts the summer before one (2005, 2009, 2013, 2017, 2021, 2025). The game
// makes the running qualifiers up at once and they do not fill its list: "world_cup..cpp 1438" at the draw (or at
// once, in a game that begins after it), nations that are in it twice, and Afghanistan, Albania... for the rest.
// The 2001 game has the 32 nations of 2002 in its code; here the real 32 of that World Cup take their place, with
// the real holder and host, and the qualifiers begin with the next campaign, as in 2001. [offset, bytes] for each
// year in data/firstworldcup.json. In 2026 there were 48 nations: the 32 of the knockout stage, but Iran and South
// Korea for Cape Verde and Congo DR, because nine African nations do not go into eight groups.
const FIRST_WORLD_CUP = require('../data/firstworldcup.json');
function writeFirstWorldCup(buf, year, rec) { if (FIRST_WORLD_CUP[year]) writer(buf, rec).patch(FIRST_WORLD_CUP[year]); }
function firstWorldCupRight(buf) { return (FIRST_WORLD_CUP[currentYear(buf)] || []).every(([o, h]) => hexBytes(h).every((v, i) => buf[o + i] === v)); }
// Everything that this tool adds to CM0102Patcher's year change.
function writeOldYears(buf, year, rec) { writeLongAgo(buf, year, rec); writeSeasons(buf, year, rec); writeFirstWorldCup(buf, year, rec); }

function writeBefore2001(buf, w, year) {
  // Euro
  for (let i = 1960; i < 2000; i += 4) if (i >= year) { w.u16(0x1f9c0a, i - 4); break; }
  // World Cup
  for (let i = 1930; i < 2000; i += 4) if (i > year) { w.u16(0x1f99a1, i - 5); w.u16(0x1f99bc, i - 4); break; }

  if (year === 1993) write1993(w, year);

  w.put(0x52f2ac, [0x90, 0x90, 0x90, 0x90, 0x90]);   // World Cup 1438 error off
  w.put(0x52e7a1, [0x90, 0x90, 0x90, 0x90, 0x90]);   // World Cup 1110 error off
  w.u16(0x13dae2, year - 2);                         // "Special 3" from the 00/01 code
  w.patch(PATCHES.tapanispacemaker);
  w.patch(PATCHES.tapanieurofix);
  w.put(0x18315b, [0x90, 0x90, 0xeb, 0x18]);         // Euro year jumps
  w.u16(0x13687f, year - 16);                        // birth year of players with no date of birth (1980)

  if (year === 1993 || year === 1994 || year === 1995) {
    w.put(0x1f9cb4, [0xe4, 0xf2]);                   // Portugal -> England
    w.u8(0x18284b, 0x0a); w.u8(0x18284e, 0x00); w.u8(0x182892, 0x00); w.u8(0x182895, 0x0a);
  }
  if ((year >= 1994 && year < 1997) || year === 1991) {
    w.patch(PATCHES.fixworldcuppre2000);
    for (const o of [0x511c4d, 0x511c88, 0x511ca4, 0x511cb8, 0x5182dc, 0x52036e]) w.u16(o, year);
  }
  if (year === 1997 || year === 1989 || year === 1993 || year === 1991) {
    const q = (year === 1991 || year === 1989) ? 1992 : year === 1993 ? 1996 : 2000;
    w.u16(0x511cb8, q);                              // Asia qualifiers
    w.u16(0x52036e, q);                              // South America
    w.u16(0x5182dc, q);                              // Europe
    w.put(0x52dfca, [0xe9, 0x5e, 0x07, 0x00]);       // Africa not inserted early for 2001
    w.put(0x51dbbe, [0xe9, 0x7f, 0x02, 0x00]);       // freeze on 27 Dec 2001
    w.put(0x51f48c, [0xe9, 0x78, 0x01, 0x00]);
    w.put(0x52eb4c, [0xe9, 0x9e, 0x04, 0x00, 0x00, 0x90]);
    w.put(0x52f246, [0x90, 0x90, 0x90, 0x90, 0x90, 0x90]);
  }
}

// The 1993 set of CM0102Patcher (USA 94 World Cup, Euro hosts, leagues that did not exist...).
function write1993(w, year) {
  w.u16(0x1f99a1, 1993); w.u16(0x1f99bc, 1994);
  w.put(0x1f99e9, [0x8b, 0x0d, 0xf8, 0xf4, 0x9c, 0x00]);           // USA hosts (not France)
  w.put(0x52dd67, [0xa1, 0x54, 0xf2, 0x9c, 0x00]);                 // Bolivia in the qualifiers for USA
  w.put(0x1f9a21, [0x8b, 0x15, 0x00, 0xf3, 0x9c, 0x00, 0x89, 0x51, 0x28, 0x8b, 0x06, 0xb9, 0xff, 0xff, 0xff, 0xff, 0x90]);
  w.put(0x1f9a5d, [0x84, 0xf4]);
  w.put(0x1f9a64, [0xc7, 0x40, 0x4e, 0x61, 0x00, 0x00, 0x00]);     // Japan
  w.patch([[0x201a83, '90e84799f3ff80787f0a0f8d7ad8320083c404ff4c2414e982d832009090'], [0x52f308, 'e97727cd']]);
  w.put(0x1f9dd3, [0xa1, 0x44, 0xf2, 0x9c, 0x00, 0x89, 0x82, 0xc0, 0x01, 0x00, 0x00, 0xc7, 0x81, 0xc4, 0x01, 0x00, 0x00, 0x53, 0x00, 0x00, 0x00]);
  w.put(0x1f9d04, [0x44, 0xf2]);
  w.put(0x1f9d0e, [0xc7, 0x82, 0x66, 0x01, 0x00, 0x00, 0x53, 0x00, 0x00, 0x00]);
  w.put(0x1f9d19, [0x44, 0xf2]);
  w.put(0x1f9d23, [0xc7, 0x82, 0x6e, 0x01, 0x00, 0x00, 0x53, 0x00, 0x00, 0x00]);
  w.put(0x1f9d2d, [0xc6, 0x82, 0x72, 0x01, 0x00, 0x00, 0xfd, 0x90]);
  w.put(0x1f9d3c, [0x8a]);
  w.put(0x1f9ce9, [0x44, 0xf2]);                                   // Wales/Scotland
  w.put(0x1f9cf7, [0x38, 0xf3]);
  w.put(0x1f9d37, [0x34, 0xf4]); w.put(0x1f9d4d, [0x34, 0xf4]); w.put(0x1f9d63, [0x34, 0xf4]);   // 2004 Portugal
  w.u8(0x45b843, 0xeb); w.u8(0x45c40e, 0xeb);                      // Wembley
  w.put(0x4cc76a, [0xeb, 0xa4, 0x90, 0x90]);                       // transfer_manager 10691
  w.put(0x2b896e, [0x90, 0x90, 0x90, 0x90, 0x90]);                 // match_eng 612
  w.put(0x2b8ac5, [0x90, 0x90, 0x90, 0x90, 0x90]);                 // match_eng 652
  w.put(0x11a396, [0x90, 0x90, 0x90, 0x90, 0x90]);                 // Cup 1187
  w.put(0x0a25a3, [0x90, 0x90, 0x90, 0x90, 0x90]);                 // comp_stats 1664
  for (const o of [0x1dcf10, 0x1dd7ff, 0x1dd9fe]) w.u16(o, year - 1);  // German regional
  for (const o of [0x3ee026, 0x3eee61, 0x3eef79, 0x3f0413, 0x3f0c00, 0x3f0e95, 0x3f2831, 0x3f297e, 0x3f2a4e,
    0x3f2a8d, 0x3f31d4, 0x3f3f8b, 0x3f4f3f]) w.u16(o, year - 1);    // Scotland
  w.put(0x1ccfb6, [0x90, 0x90, 0x90, 0x90, 0x90]);                 // Eidos splash screen off
  w.u8(0x1ccfd1, 0xeb);
  w.put(0x1ccff9, [0x90, 0x90, 0x90, 0x90, 0x90]);
  // leagues that cannot be played in 1993
  w.patch([[0x202f05, '0f8473ac21'], [0x202f0b, '807d000b74f4807d002a74ee807d002f74e8807d004474e2807d004b74dc807d00aa74d6807d008074d0807d009474ca807d005c74c4807d009a74be807d00c074b8807d00cf74b2e915a8210090'], [0x41d767, 'e99957deff90']]);
  w.patch([[0x202f10, '47'], [0x202f16, '41'], [0x202f1c, '3b'], [0x202f22, '35'], [0x202f28, '2f'], [0x202f2e, '29'], [0x202f34, '23'], [0x202f3a, '1d'], [0x202f40, '17'], [0x202f46, '11'], [0x202f4c, '0b'], [0x202f52, '05'], [0x202f58, 'c6851c010000'], [0x202f5f, 'e91aac210090']]);
  w.patch([[0x202f5f, '833d042dae00107e0ac705042dae001000'], [0x202f71, '00e907ac21'], [0x41d5e3, '10']]);
  w.put(0x26a096, [0xe9, 0x3b, 0xff, 0xff, 0xff, 0x90]);           // Swedish Second Division off
  w.u8(0x431856, 0xeb);                                            // Merconorte Cup off
  writeTitles(null, year, w);                                      // CM0102Patcher writes the season texts for 1993
}

function writeTitles(buf, year, w = writer(buf)) {
  const y = String(year), n = String(year + 1);
  w.text(TITLE_SHORT, y.slice(2) + '/' + n.slice(2) + '\0');
  w.text(TITLE_LONG, y + '/' + n.slice(2) + '\0');
}

function titles(buf) {
  const read = (o, n) => String.fromCharCode(...buf.subarray(o, o + n));
  return { short: read(TITLE_SHORT, 5), long: read(TITLE_LONG, 7) };
}

// Inspect a file.
function inspect(buf) {
  const ok = isV3968(buf);
  if (!ok) return { ok: false };
  const shift = hasDateShift(buf);
  return { ok: true, year: currentYear(buf), dateShift: shift.any, keepHistory: shift.any && !shift.history, longAgoRight: longAgoRight(buf), seasonsRight: seasonsRight(buf), firstWorldCupRight: firstWorldCupRight(buf), titles: titles(buf), size: buf.length };
}

// Change the start year. Returns the new file contents (the input is not changed).
// 2001 gives back the original bytes of every year site.
// dateShift: also add CM0102Patcher's date-shift code (its "new method", for 2002 to 2100): the game then
// moves dates of birth, contracts and histories by (year - 2001) while it loads the database.
function setStartYear(input, year, { titles: doTitles = true, dateShift = false, keepHistory = false } = {}) {
  if (!isV3968(input)) throw new Error('This is not cm0102.exe 3.9.68.');
  if (!Number.isInteger(year) || year < MIN_YEAR || year > MAX_YEAR) throw new Error('The year must be from ' + MIN_YEAR + ' to ' + MAX_YEAR + '.');
  const buf = Uint8Array.from(input);
  const removed = hasDateShift(buf).any;
  if (removed) removeDateShift(buf);
  const undo = undoYear(buf);
  if (year !== BASE_YEAR) { writeYear(buf, year); writeOldYears(buf, year); }
  if (dateShift) {
    if (year < 2001) throw new Error('The date-shift code only works from 2001 on.');
    if (year !== BASE_YEAR) addDateShift(buf, false, keepHistory);
  }
  if (doTitles) writeTitles(buf, year);
  let changed = 0;
  for (let i = 0; i < buf.length; i++) if (buf[i] !== input[i]) changed++;
  return { bytes: buf, fromYear: undo.year, removedDateShift: removed && !(dateShift && year !== BASE_YEAR), changedBytes: changed };
}

module.exports = {
  BASE_YEAR, MIN_YEAR, MAX_YEAR, EXE_SIZE, PRISTINE_SHA256, START_YEAR, YEAR_SITES,
  TITLE_SHORT, TITLE_LONG, isV3968, currentYear, hasDateShift, addDateShift, nationStepCode, removeDateShift, undoYear, writeYear, writeLongAgo, longAgo, longAgoRight, LONG_AGO, seasonSites, seasonsRight, writeSeasons, writeOldYears, FIRST_WORLD_CUP, firstWorldCupRight, writeFirstWorldCup, FIXTURES_FROM, QUALIFIERS, writeTitles, titles,
  inspect, setStartYear, PATCHES, NATION_STEP_AT,
};
