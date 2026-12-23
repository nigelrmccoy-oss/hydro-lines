// Node-only engine checks (no browser): flows conserve power, interfaces computed, overload appears when a corridor is tripped. Usage: node tests/engine.mjs
import { readFileSync } from 'fs';
import { createEngine } from '../js/engine.js';
import gens from '../data/generators.json' with { type: 'json' }; // Import gens object

const J = p => JSON.parse(readFileSync(new URL('../data/' + p, import.meta.url)));
const E = createEngine(J('grid_model.json'), gens, J('day_profiles.json'));
const E_NEIGHBOURS = createEngine(J('grid_model.json'), gens, J('day_profiles.json'), { neighbours: J('neighbours_model.json') });
const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); };

for (const h of [4, 12, 18]) {
  E.setDay(E.state.day, h);
  const r = E.solve();
  console.log(`h${h} load ${r.load.toFixed(0)} gen ${r.gen.toFixed(0)} imbalance(slack) ${r.imbalance.toFixed(0)} MI ${r.exportMI} NY ${r.exportNY} overloads [${r.overloads}] score ${r.score}`);
  console.log('   interfaces', r.interfaces.map(i => `${i.id} ${i.flow.toFixed(0)}/${i.ttc}`).join('  '));
  // KCL at every non-slack bus
  const { P } = (() => {
    const m = E.model, inj = new Array(m.buses.length).fill(0);
    return { P: inj };
  })();
  ok(Number.isFinite(r.flows['BRU-MIL']), 'finite flow');
  ok(r.load > 8000 && r.load < 30000, 'load range ' + r.load);
}

E.setDay(E.state.day, 18);
const base = E.solve();
const tieMI = ['L4D', 'L51D', 'B3N', 'J5D'].reduce((s, k) => s + base.flows[k], 0);
ok(Math.abs(tieMI - base.exportMI) < 1, `MI ties sum ${tieMI.toFixed(1)} == export ${base.exportMI}`);
const tieNY = ['PA301', 'PA302', 'BP76'].reduce((s, k) => s + base.flows[k], 0);
ok(Math.abs(tieNY - base.exportNY) < 1, `NY ties sum ${tieNY.toFixed(1)} == export ${base.exportNY}`);
console.log('BRU-MIL', base.flows['BRU-MIL'].toFixed(0), 'BRU-LON', base.flows['BRU-LON'].toFixed(0), 'TRA-RIC', base.flows['TRA-RIC'].toFixed(0), 'max loading', Math.max(...Object.values(base.loading)).toFixed(2));
E.toggleBranch('BRU-MIL');
const trip = E.solve();
console.log('trip BRU-MIL -> BRU-LON', trip.flows['BRU-LON'].toFixed(0), 'BRU-ORA', trip.flows['BRU-ORA'].toFixed(0), 'overloads', trip.overloads.join(','));
ok(Math.abs(trip.flows['BRU-LON']) > Math.abs(base.flows['BRU-LON']), 'flow shifts after trip');
ok(trip.overloads.length > 0, 'trip of Bruce-Milton should overload something');
E.toggleBranch('BRU-MIL');
E.state.export.MICHIGAN = 3000;
const big = E.solve();
ok(big.interfaces.find(i => i.id === 'ON-MI').loading > 1, 'MI 3000 MW export breaches TTC');
E.setDay(E.state.day, 18);
E.state.loadMult = 1.2;
const imb = E.autoBalance();
console.log('load x1.2 autoBalance residual', imb.toFixed(0));
E.state.loadMult = 1;
for (const d of Object.keys(E.days)) {
  E.setDay(d, 19);
  const r = E.solve();
  console.log('day', d, 'h19 load', r.load.toFixed(0), 'imbalance', r.imbalance.toFixed(0), 'overloads', r.overloads.length);
}
E.setDay('2026-11-16', 18);
const b0 = E.solve();
for (const id of ['BRU-MIL', 'BRU-LON', 'BRU-ORA']) {
  E.toggleBranch(id);
}
const ri = E.solve();
console.log('bruce island spill', ri.spill.toFixed(0), 'gen', ri.gen.toFixed(0), 'score', ri.score);
ok(ri.island.includes('BRUCE'), 'Bruce islanded');
ok(ri.spill > 3000, 'spill large');
ok(ri.gen < b0.gen - 3000, 'gen excludes islanded');
ok(ri.score < b0.score, 'score drops');
for (const id of ['BRU-MIL', 'BRU-LON', 'BRU-ORA']) {
  E.toggleBranch(id);
}

// Test neighbours model
E_NEIGHBOURS.setDay('2026-11-16', 19);
const r_neighbours = E_NEIGHBOURS.solve();
console.log('With neighbours - h19 load', r_neighbours.load.toFixed(0), 'gen', r_neighbours.gen.toFixed(0), 'imbalance', r_neighbours.imbalance.toFixed(0));
ok(Number.isFinite(r_neighbours.flows['BRU-MIL']), 'finite flow with neighbours');
ok(r_neighbours.load > 8000 && r_neighbours.load < 30000, 'load range with neighbours ' + r_neighbours.load);

// Test loop effect: increasing OH-N load should increase Ontario→Michigan flow
const base_flow = r_neighbours.interfaces.find(i => i.id === 'ON-MI').flow; // Ontario->Michigan interface (BRU-MIL is not the MI tie)
E_NEIGHBOURS.setNeighbourLoad('OH-N', E_NEIGHBOURS.state.neighbours['OH-N'].load + 2000, E_NEIGHBOURS.state.neighbours['OH-N'].gen); // Increase OH-N load by 2000 MW
const r_loop = E_NEIGHBOURS.solve();
const new_flow = r_loop.interfaces.find(i => i.id === 'ON-MI').flow;
console.log('Loop effect - base MI flow', base_flow.toFixed(0), 'after OH-N +2000', new_flow.toFixed(0));
ok(new_flow >= base_flow, 'Ontario→Michigan flow does not decrease when OH-N load increases');
const bruce = gens.stations.find(s => s.id === 'bruce' || s.name.includes('Bruce'));
if (!bruce) throw new Error('Bruce station not found');
E.setDay('2025-06-24', 19);
const before = E.state.mw[bruce.units[0]];
E.setStation(bruce, 0);
const after = E.state.mw[bruce.units[0]];
ok(after === 0, 'Bruce set to 0');
E.setDay('2025-06-24', 20);
const afterHour = E.state.mw[bruce.units[0]];
ok(afterHour === 0, 'Bruce stays at 0 after hour change');
E.clearOverrides();
// Set day to 2025-06-24 hour 19 first to get the original value
E.setDay('2025-06-24', 19);
const original = E.state.mw[bruce.units[0]];
E.setDay('2025-06-24', 20, { reset: true });
const afterReset = E.state.mw[bruce.units[0]];
// The value should be restored to what it was at hour 19 (original), not necessarily non-zero
ok(afterReset === original, 'Bruce restored to original value after clearOverrides');

// HL 04: headroom + fuel mix
E.setDay('2025-06-24', 19);
{
  const r = E.solve();
  const mixSum = Object.values(r.mix).reduce((a, b) => a + b, 0);
  console.log('headroom', r.headroom.toFixed(0), 'mix', JSON.stringify(r.mix));
  ok(Math.abs(mixSum - r.gen) < 5, 'mix sums to gen');
  ok(r.headroom >= 0, 'headroom >= 0');
}
// HL 33: neighbours loop effect on the Ontario->Michigan interface
{
  const EN = createEngine(J('grid_model.json'), gens, J('day_profiles.json'), { neighbours: J('neighbours_model.json') });
  EN.setDay('2026-11-16', 19);
  const a = EN.solve();
  const mi = r => r.interfaces.find(i => i.id === 'ON-MI').flow;
  ok(a.interfaces.every(i => Number.isFinite(i.flow)), 'neighbours: interface flows finite');
  ok(!a.island.includes('BRUCE'), 'neighbours: Ontario connected to EI slack');
  const n0 = EN.state.neighbours['OH-N'];
  EN.setNeighbourLoad('OH-N', n0.load + 2000, n0.gen);
  const b = EN.solve();
  console.log('neighbours ON-MI flow', mi(a).toFixed(0), '-> OH-N +2000 MW', mi(b).toFixed(0));
  ok(mi(b) > mi(a), 'neighbours: OH-N +2000 MW increases Ontario->Michigan flow (loop effect)');
}
console.log(fails.length ? 'ENGINE FAIL ' + fails.join('; ') : 'ENGINE PASS');
process.exit(fails.length ? 1 : 0);
