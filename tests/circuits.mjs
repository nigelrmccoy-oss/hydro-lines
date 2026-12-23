// HL 26: circuit endpoints + taps checks. Usage: node tests/circuits.mjs
import { readFileSync, existsSync } from 'fs';
import { buildCircuits } from '../js/circuits.js';
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log('ok', m); };
// ~0.001 deg lat = 111 m, 0.001 deg lon = 81 m at 43.4N
const W = (id, ref, pts) => ({ type: 'way', id, tags: { power: 'line', voltage: '115000', ...(ref ? { ref } : {}) }, nodes: pts.map(p => p[0]), geometry: pts.map(p => ({ lon: p[1], lat: p[2] })) });
const SUB = (name, lon, lat) => ({ type: 'node', id: name, lat, lon, tags: { power: 'substation', name } });

// 1. straight line between two stations
{
  const lines = [W(1, 'X1A', [[1, -80.50, 43.40], [2, -80.49, 43.40], [3, -80.48, 43.40]])];
  const c = buildCircuits(lines, [], [], [SUB('Alpha TS', -80.50, 43.40), SUB('Beta TS', -80.48, 43.40)]);
  ok(c.length === 1 && c[0].from.station === 'Alpha' && c[0].to.station === 'Beta' && c[0].taps.length === 0 && !c[0].est, 'straight line: both ends matched, no taps');
}
// 2. T-junction: X2A runs west-east, X3A joins from the south at the middle node
{
  const lines = [W(1, 'X2A', [[1, -80.50, 43.40], [2, -80.49, 43.40], [3, -80.48, 43.40]]), W(2, 'X3A', [[4, -80.49, 43.38], [2, -80.49, 43.40]])];
  const subs = [SUB('Alpha TS', -80.50, 43.40), SUB('Beta TS', -80.48, 43.40), SUB('Gamma TS', -80.49, 43.38)];
  const c = buildCircuits(lines, [], [], subs);
  const a = c.find(x => x.ref === 'X2A');
  ok(a && a.taps.length === 1 && a.taps[0].refs.includes('X3A'), 'T-junction: one tap on X2A listing X3A');
}
// 3. end 400 m from any station -> open end, est
{
  const lines = [W(1, 'X4A', [[1, -80.50, 43.40], [2, -80.48, 43.40]])];
  const c = buildCircuits(lines, [], [], [SUB('Alpha TS', -80.50, 43.40), SUB('Far TS', -80.475, 43.40)]);
  const e = c[0].ends.find(x => x.open);
  ok(e && e.est === true && c[0].est === true, 'end 400 m from a station: open end with est:true');
}
// 4. ref "F11C;F12C" -> two circuits
{
  const lines = [W(1, 'F11C;F12C', [[1, -80.50, 43.40], [2, -80.48, 43.40]])];
  const c = buildCircuits(lines, [], [], [SUB('Alpha TS', -80.50, 43.40), SUB('Beta TS', -80.48, 43.40)]);
  ok(c.length === 2 && c.map(x => x.ref).join(',') === 'F11C,F12C', 'ref F11C;F12C gives two circuits');
}
// real file spot checks
const P = new URL('../data/circuits.json', import.meta.url);
if (!existsSync(P)) fails.push('data/circuits.json missing (run node tools/build_circuits.mjs)');
else {
  const all = JSON.parse(readFileSync(P)).circuits;
  const endsOf = c => (c?.ends || []).map(e => e.station || '');
  const f = all.find(c => c.ref === 'F11C');
  ok(f && endsOf(f).some(s => /Freeport/i.test(s)), 'real: F11C has one end at Freeport');
  for (const r of ['D7F', 'D9F']) {
    const c = all.find(x => x.ref === r);
    ok(c && (endsOf(c).some(s => /Detweiler/i.test(s)) || c.est), 'real: ' + r + ' ends at Detweiler or is est');
  }
  const kw = all.filter(c => c.region === 'KW').length, gta = all.filter(c => c.region === 'GTA').length;
  ok(kw >= 5 && gta >= 30, 'real: KW refs ' + kw + ' >= 5, GTA refs ' + gta + ' >= 30');
}
console.log(fails.length ? 'CIRCUITS FAIL ' + fails.join('; ') : 'CIRCUITS PASS');
process.exit(fails.length ? 1 : 0);
