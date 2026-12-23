// HL 24: peak-day overload validation report (not part of the pass/fail suite). Usage: node tests/validate_peak.mjs
// Writes logs/validate_peak.txt and data/validation.json. Never changes limit_mw in data files (sensitivity is in-memory only).
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { createEngine } from '../js/engine.js';
const J = p => JSON.parse(readFileSync(new URL('../data/' + p, import.meta.url)));
const DAY = '2025-06-24';
const model = J('grid_model.json'), gens = J('generators.json'), prof = J('day_profiles.json');
const zone = Object.fromEntries(model.buses.map(b => [b.id, b.zone]));
const WEST = new Set(['West']), GTA = new Set(['Toronto']);
const lines = []; const P = s => { lines.push(s); console.log(s); };
const pct = (r, id) => r.loading[id] * 100;

function run(mut) {
  const m = structuredClone(model);
  if (mut && mut.model) mut.model(m); // model-level sensitivity applied once, before the engine reads limits
  const E = createEngine(m, gens, prof);
  const worst = {}; // branch -> max loading % over the day, with hour
  const perHour = [];
  for (let h = 1; h <= 24; h++) {
    E.setDay(DAY, h);
    if (mut && !mut.model) mut(E, m, h);
    const r = E.solve();
    perHour.push({ h, r });
    for (const id of r.overloads) if (!worst[id] || pct(r, id) > worst[id].pct) worst[id] = { pct: pct(r, id), h };
  }
  return { worst, perHour };
}
// (a) West-zone gas reduced 30 %, GTA gas raised by the same MW (in-memory dispatch change)
function shiftWestGas(E) {
  let moved = 0;
  for (const u of E.units) if (u.fuel === 'GAS' && WEST.has(zone[u.bus])) { const v = E.state.mw[u.id] || 0; moved += v * 0.3; E.setUnit(u.id, v * 0.7); }
  const gta = E.units.filter(u => u.fuel === 'GAS' && GTA.has(zone[u.bus]));
  const room = gta.map(u => Math.max(0, E.cap(u) - (E.state.mw[u.id] || 0))), tot = room.reduce((a, b) => a + b, 0);
  gta.forEach((u, i) => { if (tot > 0) E.setUnit(u.id, (E.state.mw[u.id] || 0) + Math.min(room[i], moved * room[i] / tot)); });
}
// (b) branch circuits +1: limit x (c+1)/c, in memory
function addCircuit(id) { return { model: m => { const b = m.branches.find(x => x.id === id); b.limit_mw = b.limit_mw * (b.circuits + 1) / b.circuits; } }; }
function loadingAt(res, id, h) { return pct(res.perHour[h - 1].r, id); }

const base = run(null), a = run(shiftWestGas);
P(`HL 24 peak-day overload validation: ${DAY} (dispatch ${prof.days.find(d => d.id === DAY).dispatch} = ESTIMATE)`);
P('hour  overloaded branches (loading %)            top-3 loadings');
for (const { h, r } of base.perHour) {
  const top = Object.entries(r.loading).sort((x, y) => y[1] - x[1]).slice(0, 3).map(([id, v]) => `${id} ${(v * 100).toFixed(0)}%`).join(', ');
  P(String(h).padStart(4) + '  ' + (r.overloads.map(id => `${id} ${pct(r, id).toFixed(0)}%`).join(', ') || '-').padEnd(44) + ' ' + top);
}
const ids = Object.keys(base.worst).sort((x, y) => base.worst[y].pct - base.worst[x].pct);
const items = [];
P(''); P('Sensitivity at each branch\'s worst hour: (a) West gas -30 % shifted to GTA gas, (b) circuits +1 (limit x (c+1)/c)');
for (const id of ids) {
  const h = base.worst[id].h, b = model.branches.find(x => x.id === id);
  const bres = run(addCircuit(id));
  const bp = base.worst[id].pct, ap = loadingAt(a, id, h), cp = loadingAt(bres, id, h);
  let verdict, note;
  if (id === 'TRA-RIC' && bp > 90) { verdict = 'plausible (sourced constraint)'; note = 'Documented FETT-limiting path (apo_interfaces); Richview-Trafalgar reconductoring planned (p_tra_ric, Q4 2026).'; }
  else if (ap <= 100) { verdict = 'dispatch artefact'; note = 'Clears when West-zone gas is shifted to the GTA: driven by the auto-balance dispatch estimate, not necessarily a real constraint.'; }
  else if (cp <= 100) { verdict = 'limit uncertain'; note = `Only an extra circuit clears it; rating is ESTIMATE (${b.limit_note || 'generic per-circuit rating'}${b.circuits_est ? ', circuit count ESTIMATE' : ''}).`; }
  else { verdict = 'limit uncertain'; note = 'Stays above 100 % under both sensitivities; rating and dispatch are ESTIMATE.'; }
  items.push({ branch: id, verdict, base_pct: Math.round(bp), a_pct: Math.round(ap), b_pct: Math.round(cp), hour: h, note, src: b.src && b.src.length ? b.src : ['osm'], est: true });
}
P(''); P('Conclusions');
P('branch    hour  base %   (a) %   (b) %   verdict');
for (const it of items) P(it.branch.padEnd(9) + String(it.hour).padStart(4) + it.base_pct.toFixed(0).padStart(8) + it.a_pct.toFixed(0).padStart(8) + it.b_pct.toFixed(0).padStart(8) + '   ' + it.verdict);
for (const it of items) P(`  ${it.branch}: ${it.note}`);
mkdirSync(new URL('../logs/', import.meta.url), { recursive: true });
writeFileSync(new URL('../logs/validate_peak.txt', import.meta.url), lines.join('\n') + '\n');
writeFileSync(new URL('../data/validation.json', import.meta.url), JSON.stringify({ generated: new Date().toISOString().slice(0, 10), day: DAY,
  note: 'HL 24 peak-day overload verdicts from tests/validate_peak.mjs. Ratings and peak dispatch are ESTIMATE; no limit_mw was changed.', items }, null, 2) + '\n');
