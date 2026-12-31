'use strict';
// What the tool reads from an exe, and the exe part of one "Apply". Pure functions.
const sy = require('../../cm0102-core/exe/core/startyear');
const pt = require('../../cm0102-core/exe/core/patcher');
const guard = require('../../cm0102-core/exe/core/guard');
const fit = require('./fit');
const check = require('../../cm0102-core/exe/core/check');
const withText = (list) => list.map(p => ({ ...p, text: check.describe(p) }));

// true when changing the start year would write over code the tool does not know
function yearBlocked(buf, year, own) {
  const other = year === 2002 ? 2003 : 2002;
  return guard.foreign(buf, sy.setStartYear(buf, other, { titles: false }).bytes, own).length > 0;
}

function sameBytes(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function describeExe(buf) {
  const base = sy.inspect(buf);
  if (!base.ok) return base;
  const tapani = pt.isTapani(buf);
  const options = {};
  const own = guard.owned(buf);
  for (const o of pt.OPTIONS) {
    const state = pt.optionState(buf, o);
    let locked = !!((tapani && o.tapaniOff) || (o.needOriginal && state === 'other'));
    // a change that would write over code the tool does not know (another patch, a database's maker)
    let foreign = false;
    if (!locked) foreign = guard.foreign(buf, pt.setOption(Uint8Array.from(buf), o, state !== 'on'), own).length > 0;
    // switching it on can still work when its pieces can be fitted around that code
    let fitted = null;
    let shownState = state;
    if (foreign && state !== 'on') {
      const r = fit.fitOption(buf, o);
      if (!r.error) {
        fitted = fit.describeFit(r) || 'fits';
        // already fitted in an earlier run: it is on (only the backup takes it out again)
        if (sameBytes(r.bytes, buf)) { shownState = 'on'; fitted = 'done'; locked = true; }
      }
    }
    if (foreign && !fitted) locked = true;
    options[o.id] = { state: shownState, locked, foreign, fit: fitted };
  }
  const externals = {};
  const externalsBlocked = {};
  for (const id of Object.keys(pt.EXTERNAL)) {
    externals[id] = pt.externalState(buf, id);
    externalsBlocked[id] = externals[id] === 'other' ||
      guard.foreign(buf, pt.setExternal(Uint8Array.from(buf), id, externals[id] !== 'on'), own).length > 0;
    if (externalsBlocked[id] && externals[id] !== 'on') {
      const r = fit.fitExternal(buf, id);
      if (!r.error) { if (sameBytes(r.bytes, buf)) externals[id] = 'on'; else externalsBlocked[id] = false; }
    }
  }
  const res = pt.getResolution(buf);
  const yb = base.year >= sy.MIN_YEAR && base.year <= sy.MAX_YEAR ? yearBlocked(buf, base.year, own) : true;
  // code of a database's maker (or another tool) where the tool's patches go
  const makerCode = yb || Object.values(options).some(o => o.foreign) || Object.values(externalsBlocked).some(Boolean);
  return {
    ...base, nationStep: sy.nationStepCode(buf), tapani, expanded: pt.isExpanded(buf), options, externals, externalsBlocked,
    yearBlocked: yb, makerCode, problems: withText(check.checkExe(buf, { year: base.year, makerCode })),
    speed: pt.getSpeed(buf), currency: pt.getCurrency(buf), currencyPatched: pt.currencyApplied(buf),
    resolution: res, noCd: pt.noCdState(buf),
  };
}

// req: { year, yearMode: 'only' | 'patcher', titles, originalDb, options: {id: bool}, speed, currency,
//        resolution: 'WxH', noCd: bool, externals: {id: bool}, school: '' | 'school19' | 'school21' }
// Only what differs from the exe is written. Each change is first tried on a copy: if it would write
// over bytes that are neither the original 3.9.68 bytes nor the tool's own (code that another patch or
// a database's maker changed), it is left out and named in `skipped`.
// Returns { bytes, done: [text], skipped: [text], problems: [{ level: 'stop' | 'warn', text }] }.
function patchExe(input, req) {
  const before = describeExe(input);
  if (!before.ok) throw new Error('This is not cm0102.exe 3.9.68.');
  let buf = Uint8Array.from(input);
  const done = [], skipped = [];
  const step = (label, fn) => {
    const next = fn(Uint8Array.from(buf)) ;
    if (guard.foreign(buf, next).length) { skipped.push(label); return false; }
    buf = next; done.push(label); return true;
  };
  // a patch fitted around other code (pieces moved, a fix left out): replaces the skipped entry
  const fitStep = (label, fn) => {
    const r = fn();
    if (r.error) return false;
    skipped.splice(skipped.indexOf(label), 1);
    buf = r.bytes; const how = fit.describeFit(r);
    done.push(label + (how ? ' (fitted around other code: ' + how + ')' : ' (fitted around other code)'));
    return true;
  };

  // start year
  if (req.year != null) {
    const wantShift = req.yearMode === 'patcher' && req.year > 2001 && !req.originalDb;
    const yearSame = before.year === req.year && before.dateShift === wantShift && (!wantShift || (before.nationStep === 'tool' || !!req.keepHistory) && !!before.keepHistory === !!req.keepHistory);
    const y = String(req.year), n = String(req.year + 1);
    const titlesSame = !req.titles || (before.titles.short === y.slice(2) + '/' + n.slice(2) && before.titles.long === y + '/' + n.slice(2));
    if (!yearSame || !titlesSame) {
      let removed = false;
      const ok = step('Start year ' + req.year + '/' + String(req.year + 1).slice(2) + (wantShift ? ' with CM0102Patcher\'s date-shift code' + (req.keepHistory ? ' (competition history years kept)' : '') : ''), (b) => {
        const r = sy.setStartYear(b, req.year, { titles: req.titles, dateShift: wantShift, keepHistory: !!req.keepHistory }); removed = r.removedDateShift; return r.bytes;
      });
      if (ok && removed) done.push('CM0102Patcher\'s date-shift code taken out');
    } else {
      // the year was changed by an older CM Start Year (or by another tool): only what is missing is written
      if (!before.longAgoRight) step('Transfer lists of the computer clubs fit the start year', (b) => { sy.writeLongAgo(b, req.year); return b; });
      if (!before.seasonsRight) step(req.year < 1980 ? 'League matches and World Cup qualifiers fit the start year' : 'World Cup qualifiers fit the start year', (b) => { sy.writeSeasons(b, req.year); return b; });
      if (!before.firstWorldCupRight) step('The first World Cup has its 32 real nations', (b) => { sy.writeFirstWorldCup(b, req.year); return b; });
    }
  }

  // on/off options
  for (const o of pt.OPTIONS) {
    if (!req.options || !(o.id in req.options)) continue;
    const want = !!req.options[o.id];
    const st = before.options[o.id];
    if (st.locked) continue;
    if ((st.state === 'on') === want) continue;
    if (!step((want ? 'On: ' : 'Off: ') + o.label, (b) => pt.setOption(b, o, want)) && want) fitStep('On: ' + o.label, () => fit.fitOption(buf, o));
  }

  if (req.speed && req.speed !== before.speed)
    step('Game speed ' + (pt.SPEEDS.find(s => s.value === req.speed) || { label: req.speed }).label, (b) => { pt.setSpeed(b, req.speed); return b; });
  if (req.currency != null && req.currency > 0 && (before.currencyPatched ? req.currency !== before.currency : req.currency !== 1))
    step('Currency inflation x' + req.currency, (b) => { pt.setCurrency(b, req.currency); return b; });
  if (req.resolution) {
    const [w, h] = req.resolution.split('x').map(Number);
    if (w !== before.resolution.width || h !== before.resolution.height)
      step('Screen resolution ' + w + ' x ' + h, (b) => { pt.setResolution(b, w, h); return b; });
  }
  if (req.noCd && !before.noCd.on) { let n = 0; step('No CD needed', (b) => { n = pt.applyNoCd(b); return b; }) && (done[done.length - 1] += ' (' + n + ' checks)'); }

  // third-party patches
  const ext = { ...(req.externals || {}) };
  if (req.school !== undefined) { ext.school19 = req.school === 'school19'; ext.school21 = req.school === 'school21'; }
  // the two School patches use the same bytes: switch one off before the other goes on
  const order = Object.keys(ext).sort((a, b) => (ext[a] ? 1 : 0) - (ext[b] ? 1 : 0));
  for (const id of order) {
    const want = !!ext[id];
    const st = pt.externalState(buf, id);
    if (want && st === 'on') continue;
    if (!want && st !== 'on') continue;
    if (want && st === 'other') { skipped.push('On: ' + pt.EXTERNAL[id].label); continue; }
    if (!step((want ? 'On: ' : 'Off: ') + pt.EXTERNAL[id].label, (b) => pt.setExternal(b, id, want)) && want) fitStep('On: ' + pt.EXTERNAL[id].label, () => fit.fitExternal(buf, id));
  }
  // patch check: what this write would bring that the exe did not have (a jump into nothing, a patch
  // that does not suit the database)
  const problems = withText(check.newProblems(input, buf,
    { year: before.year, makerCode: before.makerCode }, { year: req.year != null ? req.year : before.year, makerCode: before.makerCode }));
  return { bytes: buf, done, skipped, problems };
}

// CM0102Patcher's suggested options for an exe it has never patched.
const SUGGESTED = {
  options: ['colouredattributes', 'disableunprotectedcontracts', 'disablesplashscreen', 'disablecdremove', 'sevensubs', 'regenfixes',
    'idlesensitivity', 'allowclosewindow', 'showstarplayers', 'jobsabroadboost', 'remove3playerlimit', 'portable', 'positionintacticsview'],
  currency: 2.5, speed: 2500,
};

module.exports = { describeExe, patchExe, SUGGESTED };
