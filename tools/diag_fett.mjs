// FETT diagnostic: prints FETT total, member flows and Toronto-zone bus loads per day/hour. Usage: node tools/diag_fett.mjs [--hyp]
// --hyp also tests in-memory hypotheses (a) move MILTON+TRAFALGAR load weights, (b) add MIL-TRA/BUR-TRA to FETT, (c) both. No files are modified.
import { readFileSync } from 'fs';
import { createEngine } from '../js/engine.js';

const J = p => JSON.parse(readFileSync(new URL('../data/' + p, import.meta.url)));
const gens = J('generators.json'), profiles = J('day_profiles.json');
const HOURS = [4, 12, 18, 19];
const LOAD_BUSES = ['MILTON', 'TRAFALGAR', 'CLAIREVILLE', 'RICHVIEW', 'CHERRYWOOD'];
const fmt = v => Math.round(v).toString().padStart(6);

function report(model, label) {
  const E = createEngine(model, gens, profiles);
  const fett = model.interfaces.find(i => i.id === 'FETT');
  const idx = Object.fromEntries(model.buses.map((b, i) => [b.id, i]));
  if (label) console.log('## ' + label);
  for (const d of profiles.days) {
    for (const h of HOURS) {
      E.setDay(d.id, h);
      const r = E.solve(), L = E.loads();
      const total = fett.branches.reduce((s, [id, sg]) => s + sg * (r.flows[id] || 0), 0);
      const members = fett.branches.map(([id, sg]) => id + (sg < 0 ? '(-)' : '') + ' ' + fmt(r.flows[id] || 0)).join(' | ');
      const loads = LOAD_BUSES.map(b => b + ' ' + fmt(L[idx[b]])).join(' | ');
      console.log(d.id + ' h' + h + ' FETT ' + fmt(total) + ' MW (ttc ' + fett.ttc_mw + ') :: ' + members + ' :: load ' + loads);
    }
  }
}

const base = J('grid_model.json');
report(base, null);

if (process.argv.includes('--hyp')) {
  const wa = m => {
    const w = m.load_weights.Toronto, moved = (w.MILTON || 0) + (w.TRAFALGAR || 0), cr = w.CLAIREVILLE + w.RICHVIEW;
    w.CLAIREVILLE += moved * w.CLAIREVILLE / cr; w.RICHVIEW += moved * w.RICHVIEW / cr; w.MILTON = 0; w.TRAFALGAR = 0;
    return m;
  };
  const wb = m => { m.interfaces.find(i => i.id === 'FETT').branches.push(['MIL-TRA', 1], ['BUR-TRA', 1]); return m; };
  console.log('');
  report(wa(structuredClone(base)), 'hypothesis (a): MILTON+TRAFALGAR Toronto weights moved to CLAIREVILLE/RICHVIEW');
  report(wb(structuredClone(base)), 'hypothesis (b): MIL-TRA and BUR-TRA added to FETT membership');
  report(wb(wa(structuredClone(base))), 'hypothesis (c): both');
}
