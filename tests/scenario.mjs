// HL 35/37: scenario engine checks (no browser). Usage: node tests/scenario.mjs
import { readFileSync } from 'fs';
import { createEngine } from '../js/engine.js';
import { createScenario, parseT } from '../js/scenario.js';
const J = p => JSON.parse(readFileSync(new URL('../data/' + p, import.meta.url)));
const model = J('grid_model.json'), gens = J('generators.json'), prof = J('day_profiles.json'), nbr = J('neighbours_model.json');
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log('ok', m); };
function mk(day, hour) { const E = createEngine(model, gens, prof, { neighbours: nbr }); E.setDay(day, hour); return E; }

// blackout2003, no player action
const b = J('scenarios/blackout2003.json');
const S = createScenario(mk('2025-06-24', 16), b);
S.runToEnd();
const on = S.ontario();
console.log('blackout2003 end: Ontario f', on.f.toFixed(2), 'black', S.state.ontarioBlack, 'min Hz', S.state.minOntarioHz.toFixed(2));
ok(S.state.ontarioBlack || on.f < 57, 'blackout2003 ends with Ontario black or below 57 Hz');
const logged = S.log.filter(l => l.kind !== 'player' && !['ufls', 'gen_trip', 'black'].includes(l.kind) || b.events.some(e => e.t === l.t && e.text === l.text));
const evTexts = S.log.filter(l => b.events.some(e => e.t === l.t && e.text === l.text));
ok(b.events.every(e => evTexts.some(l => l.t === e.t && l.text === e.text)), 'log contains every scenario event');
const ts = evTexts.map(l => parseT(l.t));
ok(ts.every((t, i) => i === 0 || t >= ts[i - 1]), 'events logged in time order');
ok(S.state.alarmsDown === true, 'alarm_fail sets state.alarmsDown');

// "you could have saved it": shed 1,500 MW at OH-N before 15:30
const T = createScenario(mk('2025-06-24', 16), b);
T.act({ type: 'shed_load', bus: 'OH-N', mw: 1500 }, '15:00');
T.runToEnd();
console.log('with OH-N -1500 MW: min Hz', T.state.minOntarioHz.toFixed(2), 'black', T.state.ontarioBlack);
ok(T.state.minOntarioHz > 59.3 || T.state.minOntarioHz > S.state.minOntarioHz, 'OH-N shed keeps Ontario above 59.3 Hz (or at least raises its minimum)');
ok(T.log.some(l => l.kind === 'player'), 'player action recorded in log');

// HL 37: all indexed scenarios load and play to the end without errors
const idx = J('scenarios/index.json');
ok(idx.scenarios.length === 4, 'index lists 4 scenarios');
for (const s of idx.scenarios) {
  try {
    const js = J('scenarios/' + s.file);
    const P = createScenario(mk(js.day || '2025-06-24', js.start_hour || 16), js);
    P.play();
    for (let i = 0; i < 60000 && !P.state.done; i++) P.tick(1000);
    ok(P.state.done && js.events.every(e => P.log.some(l => l.t === e.t && l.text === e.text)), s.id + ' plays to its end (' + P.log.length + ' log entries)');
  } catch (e) { ok(false, s.id + ' threw ' + e.message); }
}
ok(idx.scenarios.filter(s => s.group === 'What-if').every(s => J('scenarios/' + s.file).kind === 'whatif'), 'what-if scenarios labelled kind whatif');
console.log(fails.length ? 'SCENARIO FAIL ' + fails.join('; ') : 'SCENARIO PASS');
process.exit(fails.length ? 1 : 0);
