'use strict';
// src/exe/data/builder-changes.json: the seasons of the Time Machine and the points for a win, taken from src/core (never typed by hand).
//   node tools/seasons-for-patches.cjs     after a change of src/core/seasons or src/core/pointsdata.json
// The rest of the file comes from build-builder-changes.js of CM Patch Manager.
const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..'), F = path.join(root, 'src/exe/data/builder-changes.json');
const out = JSON.parse(fs.readFileSync(F, 'utf8')), runs = (l) => l.map(b => [b.at, b.old, b.new]), sy = require(path.join(root, 'src/cm0102-core/exe/core/startyear.js')), dir = path.join(root, 'src/core/seasons');
out.seasons = fs.readdirSync(dir).filter(f => /^\d{4}\.json$/.test(f)).sort().map(f => {
  const s = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')), places = Object.keys(s.patches).filter(k => k.endsWith(':places')), points = Object.keys(s.patches).filter(k => !k.includes(':') && k !== 'world');
  const year = Number(f.slice(0, 4)), own = new Map(); sy.writeYear(new Uint8Array(0x8dc000), year, own);
  const france = s.startYear.filter(x => x.new.length === 2 && own.has(x.at) && own.get(x.at) !== parseInt(x.new, 16)), extra = (s.extraSizes || []).flatMap(x => x.bytes);
  const leagues = { ...(extra.length && { 'league sizes': runs(extra) }), ...(s.era && { 'leagues of the time': runs(s.era.bytes) }), ...(france.length && { 'French rules of 2001 left out': runs(france) }) };
  return { year, leagues, world: runs(s.patches.world), points: Object.fromEntries(points.map(k => [k, runs(s.patches[k])])), places: Object.fromEntries(places.map(k => [k.slice(0, -7), runs(s.patches[k])])) };
});
const P = JSON.parse(fs.readFileSync(path.join(root, 'src/core/pointsdata.json'), 'utf8')); out.points = Object.values(P).map(l => ({ name: l.comp, at: l.at, code: l.code }));
fs.writeFileSync(F, JSON.stringify(out)); console.log(out.seasons.length + ' seasons, ' + out.points.length + ' leagues with points');
