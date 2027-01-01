'use strict';
// src/exe/data/builder-changes.json: the seasons of the Time Machine, the points for a win, the own numbers of clubs and the cups of the time, taken from src/core and
// src/cm0102-core (never typed by hand). older-seasons.json is what CM Database Builder up to 4.4 wrote in another way.
//   node tools/seasons-for-patches.cjs     after a change of src/core/seasons, src/core/pointsdata.json, the cups of the time or freesizes.json of the Core
// The rest of the file comes from build-builder-changes.js of CM Patch Manager.
const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..'), F = path.join(root, 'src/exe/data/builder-changes.json');
const out = JSON.parse(fs.readFileSync(F, 'utf8')), runs = (l) => l.map(b => [b.at, b.old, b.new]), sy = require(path.join(root, 'src/cm0102-core/exe/core/startyear.js')), dir = path.join(root, 'src/core/seasons');
out.seasons = fs.readdirSync(dir).filter(f => /^\d{4}\.json$/.test(f)).sort().map(f => {
  const s = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')), places = Object.keys(s.patches).filter(k => k.endsWith(':places')), points = Object.keys(s.patches).filter(k => !k.includes(':') && k !== 'world');
  const year = Number(f.slice(0, 4)), own = new Map(); { const b = new Uint8Array(0x8dc000); sy.writeYear(b, year, own); sy.writeOldYears(b, year, own); }
  const france = s.startYear.filter(x => x.new.length === 2 && own.get(x.at) !== parseInt(x.new, 16)), extra = (s.extraSizes || []).flatMap(x => x.bytes);
  const leagues = { ...(extra.length && { 'league sizes': runs(extra) }), ...(s.era && { 'leagues of the time': runs(s.era.bytes) }), ...(france.length && { 'French rules of 2001 left out': runs(france) }) };
  return { year, leagues, world: runs(s.patches.world), points: Object.fromEntries(points.map(k => [k, runs(s.patches[k])])), places: Object.fromEntries(places.map(k => [k.slice(0, -7), runs(s.patches[k])])) };
});
const P = JSON.parse(fs.readFileSync(path.join(root, 'src/core/pointsdata.json'), 'utf8')); out.points = Object.values(P).map(l => ({ name: l.comp, at: l.at, code: l.code }));
out.cwc = (c => ({ runs: runs(c.bytes), realAt: c.realAt, realRoom: c.realRoom }))(JSON.parse(fs.readFileSync(path.join(root, 'src/core/cwcdata.json'), 'utf8')));   // the European Cup Winners' Cup, tools/cwc
out.southam = (c => ({ runs: runs(c.bytes), realAt: c.realAt, realRoom: c.realRoom }))(JSON.parse(fs.readFileSync(path.join(root, 'src/core/southamdata.json'), 'utf8')));   // the South American cups, tools/southam
out.cupnames = (c => ({ runs: runs(c.bytes), namesAt: c.namesAt, namesRoom: c.namesRoom }))(JSON.parse(fs.readFileSync(path.join(root, 'src/core/cupnamesdata.json'), 'utf8')));   // the names of the competitions, tools/cupnames
out.emptyrows = { runs: runs(JSON.parse(fs.readFileSync(path.join(root, 'src/core/emptyrowsdata.json'), 'utf8')).bytes) };   // no empty winners, tools/emptyrows
out.older = require('./older-seasons.json'); out.free = require(path.join(root, 'src/cm0102-core/db/freesizes.json'));
fs.writeFileSync(F, JSON.stringify(out)); console.log(out.seasons.length + ' seasons, ' + out.points.length + ' leagues with points');
