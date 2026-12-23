// Alarm rules checks (no browser). Usage: node tests/alarms.mjs
import { readFileSync } from 'fs';
import { createEngine } from '../js/engine.js';
import { evaluate, createAlarmState } from '../js/alarms.js';
const J = p => JSON.parse(readFileSync(new URL('../data/' + p, import.meta.url)));
const model = J('grid_model.json'), prof = J('day_profiles.json');
const E = createEngine(model, J('generators.json'), prof);
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log('ok', m); };
const day = id => prof.days.find(d => d.id === id);

E.setDay('2025-06-24', 19);
let A = evaluate(E.solve(), model, day('2025-06-24'));
const p1 = A.filter(a => a.pri === 1).map(a => a.key);
console.log('2025-06-24 h19 P1', p1.join(', '));
ok(p1.includes('over:BUC-LON') && p1.includes('over:TRA-RIC'), 'peak P1 includes over:BUC-LON and over:TRA-RIC');
ok(A.every(a => a.unvalidated === true), 'peak day alarms unvalidated (auto dispatch)');

E.setDay('2026-11-16', 4);
A = evaluate(E.solve(), model, day('2026-11-16'));
ok(!A.some(a => a.pri === 1), '2026-11-16 h4 has no P1');
ok(A.every(a => a.unvalidated === false), 'actual day alarms validated');

const S = createAlarmState();
E.setDay('2026-11-16', 18);
let st = S.step(evaluate(E.solve(), model, day('2026-11-16')), '2026-11-16 h18');
E.toggleBranch('BRU-MIL');
const tripped = evaluate(E.solve(), model, day('2026-11-16'));
st = S.step(tripped, '2026-11-16 h18 trip');
console.log('trip raised P1', st.raised.filter(a => a.pri === 1).map(a => a.key).join(', '));
ok(st.raised.some(a => a.pri === 1), 'trip BRU-MIL raises at least one P1');
const k = st.raised.find(a => a.pri === 1).key;
S.ack(k);
st = S.step(tripped, '2026-11-16 h18 again');
ok(st.active.find(a => a.key === k)?.acked === true, 'ack persists while active');
E.toggleBranch('BRU-MIL');
st = S.step(evaluate(E.solve(), model, day('2026-11-16')), '2026-11-16 h18 restored');
ok(st.cleared.some(a => a.key === k) && S.events.some(a => a.key === k && a.cleared === '2026-11-16 h18 restored'), 'restore clears the P1 into events with stamp');
S.ackAll();
console.log(fails.length ? 'ALARMS FAIL ' + fails.join('; ') : 'ALARMS PASS');
process.exit(fails.length ? 1 : 0);
