'use strict';
// The options of CM0102Patcher 2.33 (Nick's CM0102Patcher, with credit there to Tapani, Saturn, xeno,
// JohnLocke, MadScientist and the champman0102.co.uk community) for cm0102.exe 3.9.68, and the
// third-party .patch files that this tool offers. Pure functions on a Uint8Array (file offsets).
//
// Unlike CM0102Patcher, an option is only written when it is changed: an option that is left as the
// exe has it is never touched (CM0102Patcher writes the reverse patch of every option that is off).

const P = require('../data/patches.json');
const RES = require('../data/resolution.json');
const EXTERNAL = require('../data/external.json');

const EXPANDED_SIZE = 0x8dc000;

function hexBytes(h) { const b = new Uint8Array(h.length / 2); for (let i = 0; i < b.length; i++) b[i] = parseInt(h.substr(i * 2, 2), 16); return b; }

function matches(buf, list) {
  for (const [o, h] of list) {
    const b = hexBytes(h);
    if (o + b.length > buf.length) return false;
    for (let i = 0; i < b.length; i++) if (buf[o + i] !== b[i]) return false;
  }
  return true;
}
function write(buf, list) {
  for (const [o, h] of list) {
    const b = hexBytes(h);
    if (o + b.length > buf.length) throw new Error('The exe is too short for a patch at 0x' + o.toString(16) + '.');
    buf.set(b, o);
  }
}

// CM0102Patcher's ExpandExe: one more section (".nick", 2 MB, file 0x6dc000 = memory 0xde7000).
function isExpanded(buf) { return buf.length >= EXPANDED_SIZE && matches(buf, P.addextraspaceheader); }
function expand(buf) {
  let out = buf;
  if (buf.length < EXPANDED_SIZE) { out = new Uint8Array(EXPANDED_SIZE); out.set(buf); }
  write(out, P.addextraspaceheader);
  return out;
}

// ---------------------------------------------------------------- Tapani / Saturn exe
function findAll(buf, pattern, zeroIsWildCard = true) {
  // CM0102Patcher's NoCDPatch.FindPattern, as it is (no back-tracking after a partial match).
  const hits = [];
  let match = 0;
  for (let i = 0; i < buf.length; i++) {
    if (zeroIsWildCard && pattern[match] === 0) { match++; continue; }
    if (buf[i] === pattern[match]) {
      match++;
      if (match === pattern.length) { hits.push(i - pattern.length + 1); match = 0; }
    } else match = 0;
  }
  return hits;
}
const ascii = (s) => Array.from(s, c => c.charCodeAt(0));
function isTapani(buf) {
  return ['Tapani v', 'TapaniPatch', 'Tapani 2'].some(s => findAll(buf, ascii(s)).length > 0);
}

// ---------------------------------------------------------------- on/off options
// patches: what "on" writes; reverse: what "off" writes. spacemaker: "on" also writes Tapani's space
// maker. expand: "on" needs the expanded exe. tapaniOff: CM0102Patcher greys it out on a Tapani exe.
// needOriginal: CM0102Patcher only lets you change it when the exe has the patch or the original code.
const OPTIONS = [
  { id: 'colouredattributes', label: 'Enable coloured attributes', patches: ['colouredattributes'] },
  { id: 'idlesensitivity', label: 'Enable idle sensitivity', patches: ['idlesensitivity', 'idlesensitivitytransferscreen', 'idlesensitivitytransferstatusscreen', 'idlesensitivitydisciplinescreen'], tapaniOff: true },
  { id: 'disablesplashscreen', label: 'Disable splash screen', patches: ['disablesplashscreen'], tapaniOff: true },
  { id: 'sevensubs', label: 'Enable 7 substitutes', patches: ['sevensubs'], tapaniOff: true, needOriginal: true },
  { id: 'showstarplayers', label: 'Show star players', patches: ['showstarplayers'], tapaniOff: true },
  { id: 'jobsabroadboost', label: 'Obtain jobs abroad easier', patches: ['jobsabroadboost'], tapaniOff: true },
  { id: 'forceloadallplayers', label: 'Force load all players', patches: ['forceloadallplayers'] },
  { id: 'manageanyteam', label: 'Manage any team', patches: ['manageanyteam'], tapaniOff: true },
  { id: 'portable', label: 'Make executable portable', patches: ['changeregistrylocation', 'memorycheckfix', 'removemutexcheck'], misc: 'makeexerequireadmin' },
  { id: 'showhiddenattributes', label: 'Show hidden attributes', patches: ['addadditionalcolumns'], expand: true, alsoOn: ['addadditionalcolumns_italy'] },
  { id: 'bugfixes', label: 'Apply known bug fixes', patches: ['bugfixes'], expand: true, spacemaker: true },
  { id: 'disableunprotectedcontracts', label: 'Disable unprotected contracts', patches: ['disableunprotectedcontracts'] },
  { id: 'disablecdremove', label: 'Disable CD removal message', patches: ['disablecdremove'] },
  { id: 'positionintacticsview', label: 'Position in tactics condition view', patches: ['positionintacticsview'], tapaniOff: true },
  { id: 'allowclosewindow', label: 'Allow closing game window', patches: ['allowclosewindow'], tapaniOff: true, needOriginal: true },
  { id: 'regenfixes', label: 'Regen fixes', patches: ['regenfixes'], tapaniOff: true },
  { id: 'remove3playerlimit', label: 'Remove UK 3 foreign player limit', patches: ['remove3playerlimit'], tapaniOff: true },
  { id: 'hideprivatebids', label: 'Hide non-public bids', patches: ['hideprivatebids'] },
  { id: 'tapaninewregencode', label: 'Add Tapani\'s regen code', patches: ['tapaninewregencode'], spacemaker: true, tapaniOff: true, needOriginal: true },
  { id: 'makeyourpotential200', label: 'Enable your potential to grow', patches: ['makeyourpotential200'], spacemaker: true, tapaniOff: true },
];
const MISC = { makeexerequireadmin: require('../data/misc-makeexerequireadmin.json') };   // [offset, old, new]

const onList = (opt) => opt.patches.flatMap(k => P[k]);
const offList = (opt) => opt.patches.flatMap(k => P[k + '__reverse']);
const miscOn = (m) => m.map(([o, , n]) => [o, n.toString(16).padStart(2, '0')]);
const miscOff = (m) => m.map(([o, old]) => [o, old.toString(16).padStart(2, '0')]);

function optionState(buf, opt) {
  // (as CM0102Patcher, "portable" is found by its three hex patches; its .patch file also writes the
  // size of the resource section, which the expanded exe's header changes again)
  const on = matches(buf, onList(opt)) || (opt.alsoOn || []).some(k => matches(buf, P[k]));
  // what is there inside the original 3.9.68 exe (an expanded part has no original)
  const offInside = offList(opt).filter(([o, h]) => o + h.length / 2 <= 0x6dc000);
  const off = matches(buf, offInside);
  return on ? 'on' : off ? 'off' : 'other';
}

function setOption(buf, opt, on) {
  if (on) {
    // CM0102Patcher always expands the exe first; some patches write into the added section
    const past = onList(opt).some(([o, h]) => o + h.length / 2 > 0x6dc000);
    if ((opt.expand || past) && !isExpanded(buf)) buf = expand(buf);
    if (opt.spacemaker) write(buf, P.tapanispacemaker);
    write(buf, onList(opt));
    if (opt.misc) write(buf, miscOn(MISC[opt.misc]));
  } else {
    write(buf, offList(opt).filter(([o, h]) => o + h.length / 2 <= buf.length));
    if (opt.misc) write(buf, miscOff(MISC[opt.misc]));
  }
  return buf;
}

// ---------------------------------------------------------------- game speed, currency
const SPEEDS = [
  { label: 'x0.5', value: 20000 }, { label: 'default', value: 10000 }, { label: 'x2', value: 5000 },
  { label: 'x4', value: 2500 }, { label: 'x8', value: 1250 }, { label: 'x20', value: 500 },
  { label: 'x200', value: 50 }, { label: 'Max', value: 1 },
];
function getSpeed(buf) { return buf[0x5472ce] | (buf[0x5472cf] << 8); }
function setSpeed(buf, speed) {
  buf[0x5472cd] = 0x68;   // a DWORD push (Tapani sometimes changes this)
  new DataView(buf.buffer, buf.byteOffset).setInt32(0x5472ce, speed, true);
}

const CURRENCY_AT = 0x5196c1;
function getCurrency(buf) {
  if (buf[CURRENCY_AT] === 0x90) return 1.0;
  return new DataView(buf.buffer, buf.byteOffset).getFloat64(CURRENCY_AT, true);
}
function currencyApplied(buf) { return matches(buf, [[0x3f7f0, 'e90b72520090']]); }
function setCurrency(buf, multiplier) {
  new DataView(buf.buffer, buf.byteOffset).setFloat64(CURRENCY_AT, multiplier, true);
  write(buf, [[0x566a00, 'ff74240468146a96005589e583e4f8e9e28dadffdd05c1969100dc0db89cad00dd1db89cad0083c404c3'], [0x3f7f0, 'e90b72520090']]);
}

// ---------------------------------------------------------------- screen resolution
const RESOLUTIONS = [[720, 480], [800, 600], [1024, 576], [1024, 600], [1024, 768], [1280, 720], [1280, 800], [1280, 960], [1280, 1024], [1366, 768], [1400, 900], [1680, 1050], [1920, 1080]];
function getResolution(buf) {
  return { width: buf[0x1d79f3] | (buf[0x1d79f4] << 8), height: buf[0x384d] | (buf[0x384e] << 8) };
}
// Same bytes as CM0102Patcher (to1280x800 + Tapani's space maker + ResolutionChanger.SetResolution,
// data/resolution.json). 800 x 600 gives the original bytes back (CM0102Patcher writes the reverse of
// to1280x800 only).
function setResolution(buf, width, height) {
  const key = width + 'x' + height;
  if (width === 800 && height === 600) {
    write(buf, P.to1280x800__reverse);
    RES.sites.forEach((o, i) => { buf[o] = RES.original[i]; });
    return;
  }
  const vals = RES.sizes[key];
  if (!vals) throw new Error('Unknown resolution ' + key + '.');
  write(buf, P.to1280x800);
  write(buf, P.tapanispacemaker);
  RES.sites.forEach((o, i) => { buf[o] = vals[i]; });
}

// ---------------------------------------------------------------- No CD
const NOCD_PATTERN = [0x75, 0x00, 0x6a, 0x65, 0x6a, 0x78, 0x6a, 0x65, 0x6a, 0x2e, 0x6a, 0x00, 0x6a, 0x30];
const NOCD_DONE = [0x90, 0x90, 0x6a, 0x65, 0x6a, 0x78, 0x6a, 0x65, 0x6a, 0x2e, 0x6a, 0x00, 0x6a, 0x30];
function noCdState(buf) {
  const todo = findAll(buf, NOCD_PATTERN).length;
  const done = findAll(buf, NOCD_DONE).length;
  return { todo, done, on: todo === 0 && done > 10 };
}
// NoCDPatch.PatchEXEFile for cm0102.exe: every match gets 90 90, and 00 6a 2a 19 bytes on.
function applyNoCd(buf) {
  const hits = findAll(buf, NOCD_PATTERN);
  for (const o of hits) { buf[o] = 0x90; buf[o + 1] = 0x90; buf[o + 19] = 0x00; buf[o + 20] = 0x6a; buf[o + 21] = 0x2a; }
  return hits.length;
}

// ---------------------------------------------------------------- third-party .patch files
// External patches: [offset, old, new] lists (data/external.json, from the .patch files Tasos gave).
// the two School patches write the same bytes (only the age differs): one on means the other is off
const SIBLING = { school19: 'school21', school21: 'school19' };
function externalState(buf, id) {
  if (SIBLING[id] && rawExternalState(buf, SIBLING[id]) === 'on') return 'off';
  return rawExternalState(buf, id);
}
function rawExternalState(buf, id) {
  const ext = EXTERNAL[id];
  let on = 0, off = 0, other = 0;
  for (const [o, old, nw] of ext.bytes) {
    const v = o < buf.length ? buf[o] : (ext.expand ? 0 : -1);
    if (v === nw && v !== old) on++; else if (v === old) off++; else other++;
  }
  // bytes where old == new count as both
  const total = ext.bytes.length;
  return on === ext.bytes.filter(([, a, b]) => a !== b).length && other === 0 ? 'on' : off === total ? 'off' : 'other';
}
function setExternal(buf, id, on) {
  const ext = EXTERNAL[id];
  if (on && ext.expand && !isExpanded(buf)) buf = expand(buf);
  for (const [o, old, nw] of ext.bytes) if (o < buf.length) buf[o] = on ? nw : old;
  return buf;
}

module.exports = {
  P, EXPANDED_SIZE, hexBytes, matches, write, isExpanded, expand, findAll, isTapani,
  OPTIONS, optionState, setOption, SPEEDS, getSpeed, setSpeed, getCurrency, currencyApplied, setCurrency,
  RESOLUTIONS, getResolution, setResolution, noCdState, applyNoCd, EXTERNAL, externalState, setExternal, NOCD_PATTERN, NOCD_DONE, RES, CURRENCY_AT, onList, MISC, miscOn,
};
