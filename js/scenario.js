/** HL 35/37: scenario player (pure ES module, no DOM). Plays data/scenarios/*.json against an engine created with
 *  { neighbours } and tracks island frequency with js/freq.js. Game time t is seconds from midnight of the scenario day. */
import { islands, stepFreq, protect } from './freq.js';

// separation "region" codes -> equivalent branch ids opened (one table; ids from grid_model.json + data/neighbours_model.json)
export const SEPARATION = {
  'MI': ['MI-W-MI-SE'],                                   // Michigan separates west to east
  'OH-PA': ['OH-N-PA-W', 'OH-S-PA-W'],                    // Ohio separates from Pennsylvania
  'EI': ['EI-OH-S', 'EI-PA-W', 'EI-MI-W', 'EI-NY-SE'],    // Northeast separates from the Eastern Interconnection
  'ON-NW': ['REST-MB-MN', 'EI-OH-S', 'EI-PA-W', 'EI-MI-W', 'EI-NY-SE'], // + the Northeast separates from the EI                                // Northwest Ontario separates
  'ON-NY': ['PA301', 'PA302', 'BP76', 'NY-NY-W'],          // Ontario - New York at Niagara
  'ON-MI': ['L4D', 'L51D', 'B3N', 'J5D', 'MI-MI-SE'],      // Ontario - Michigan ties
};
export const CASCADE_RAMP_PER_MIN = 0.10; // cascade_start raises OH-N load by 10 %/min (ESTIMATE)
export const SPEEDS = [1, 10, 60];
const FAST_PHASES = new Set([6, 7]);      // cascade phases run at 1 s per second
const MAX_STEP_S = 1;                     // integration step in game seconds

export function parseT(t) { const [h, m, s = '0'] = String(t).split(':'); return (+h) * 3600 + (+m) * 60 + parseFloat(s); }
export function fmtT(sec) { const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60; return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':' + (s < 10 ? '0' : '') + (Number.isInteger(s) ? s : s.toFixed(1)); }

export function createScenario(engine, json, { speed = 1 } = {}) {
  const events = (json.events || []).map((e, i) => ({ ...e, _t: parseT(e.t), _i: i })).sort((a, b) => a._t - b._t || a._i - b._i);
  const narrative = json.kind === 'narrative' || (events.length > 0 && events.every(e => ['info', 'summary'].includes(e.kind)));
  const t0 = events.length ? events[0]._t : 0, tEnd = (events.length ? events[events.length - 1]._t : 0) + 120;
  const branches = [...engine.model.branches, ...((engine.topo && engine.topo().branches) || [])];
  const log = [];
  const state = { t: t0, playing: false, speed: SPEEDS.includes(speed) ? speed : 1, done: false, alarmsDown: false, narrative,
    freq: {}, islands: [], minOntarioHz: 60, ontarioBlack: false, applied: 0, loadMult0: engine.state.loadMult, cascade: null, phase: events[0]?.phase ?? 1 };
  const opened = new Map(); // branch id -> count of scenario opens (for reclose)
  let pending = [];         // player actions scheduled for a game time

  const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  function findBranch(target) {
    const n = norm(target); if (!n) return null;
    return branches.find(b => b.id === target) || branches.find(b => norm(b.name) === n) || branches.find(b => (b.osm_refs || []).some(r => norm(r) === n))
      || branches.find(b => norm(b.id) === n) || null;
  }
  function findUnits(target) {
    const n = norm(target); if (!n) return [];
    return engine.units.filter(u => u.id === target || norm(u.id) === n || norm(u.id).startsWith(n));
  }
  const setOut = (id, out) => { if (engine.state.out.has(id) !== out) engine.toggleBranch(id); };
  const entry = (e, modelled, extra = {}) => log.push({ t: e.t ?? fmtT(state.t), text: e.text ?? '', ref: e.ref ?? null, kind: e.kind ?? 'player', modelled, ...extra });

  function apply(e) {
    let modelled = true;
    switch (e.kind) {
      case 'trip_line': {
        const ids = e.branches || (findBranch(e.target) ? [findBranch(e.target).id] : []);
        if (!ids.length) { modelled = false; entry(e, false, { unmodelled: true }); return; }
        ids.forEach(id => { setOut(id, true); opened.set(id, (opened.get(id) || 0) + 1); });
        break;
      }
      case 'trip_unit': {
        let us = e.unit ? engine.units.filter(u => u.id === e.unit) : findUnits(e.target);
        if (!us.length && e.bus) us = engine.units.filter(u => u.bus === e.bus && (!e.fuel || u.fuel === e.fuel) && (engine.state.mw[u.id] || 0) > 0).slice(0, 1);
        if (!us.length) { modelled = false; entry(e, false, { unmodelled: true }); return; }
        us.forEach(u => { engine.state.avail[u.id] = false; });
        break;
      }
      case 'alarm_fail': state.alarmsDown = true; break;
      case 'cascade_start': state.cascade = { bus: e.bus || 'OH-N', rate: CASCADE_RAMP_PER_MIN }; break;
      case 'separation': {
        const ids = e.branches || SEPARATION[e.region] || [];
        if (!ids.length) { modelled = false; entry(e, false, { unmodelled: true }); return; }
        ids.forEach(id => { setOut(id, true); opened.set(id, (opened.get(id) || 0) + 1); });
        break;
      }
      case 'reclose': {
        const ids = e.branches || SEPARATION[e.region] || [];
        ids.forEach(id => { setOut(id, false); opened.delete(id); });
        if (!ids.length) modelled = false;
        break;
      }
      case 'load_ramp': { // what-if: ramp Ontario load multiplier to e.mult
        state.ramp = { from: engine.state.loadMult, to: e.mult, t0: e._t, t1: e._t + (e.minutes || 60) * 60 };
        break;
      }
      case 'surge': case 'ufls': case 'blackout': case 'info': case 'summary': default: break; // narration only; physics comes from freq.js
    }
    entry(e, modelled);
  }

  function ontarioIsland() {
    const isl = islands(engine);
    return isl.find(i => i.buses.includes('CLAIREVILLE')) || isl.find(i => i.buses.includes('BRUCE')) || null;
  }
  function stepPhysics(dt) {
    if (narrative) return;
    if (state.ramp) { const r = state.ramp, f = Math.min(1, Math.max(0, (state.t - r.t0) / Math.max(1, r.t1 - r.t0))); engine.state.loadMult = r.from + (r.to - r.from) * f; }
    if (state.cascade && engine.state.neighbours?.[state.cascade.bus]) { const c = state.cascade, n = engine.state.neighbours[c.bus]; c.base ??= n.load; n.load += c.base * c.rate * dt / 60; }
    const R = engine.solve();
    const isl = islands(engine);
    state.islands = isl;
    const prev = state.freq; const next = {}; const used = new Set();
    for (const I of isl) {
      let s = null, best = 0;
      for (const [k, ps] of Object.entries(prev)) { if (used.has(k)) continue; const shared = ps.buses.filter(x => I.buses.includes(x)).length; if (shared > best) { best = shared; s = ps; s._k = k; } }
      if (!s) s = { f: 60, gen: I.gen, load: I.load, black: false }; else used.add(s._k);
      s.buses = I.buses; next[I.key] = s;
      const shedFrac = (s.ufls || []).reduce((a, on, i) => a + (on ? [0.12, 0.19][i] : 0), 0);
      if (!s.black) { s.gen = I.gen; s.load = I.load * (1 - shedFrac) * (s.loadScale ?? 1); }
      if (I.slack) { if (!s.separated) s.f = 60; continue; }
      s.separated = true;
      stepFreq(s, dt);
      for (const ev of protect(s, dt)) log.push({ t: fmtT(state.t), text: ev.kind === 'ufls' ? 'Under-frequency load shedding at ' + ev.hz + ' Hz: ' + Math.round(ev.mw) + ' MW' : ev.kind === 'black' ? 'Island black' : 'Generators tripped on frequency protection', ref: null, kind: ev.kind, modelled: true, island: I.key });
    }
    state.freq = next;
    const on = ontarioIsland();
    if (on && state.freq[on.key]) { const s = state.freq[on.key]; state.minOntarioHz = Math.min(state.minOntarioHz, s.black ? 0 : s.f); if (s.black) state.ontarioBlack = true; }
    state.result = R;
  }

  function advanceTo(t) {
    t = Math.min(t, tEnd);
    while (state.t < t - 1e-9) {
      const next = Math.min(t, state.t + MAX_STEP_S);
      while (state.applied < events.length && events[state.applied]._t <= next + 1e-9) { const e = events[state.applied++]; state.phase = e.phase ?? state.phase; apply(e); }
      const due = pending.filter(p => p.t <= next); pending = pending.filter(p => p.t > next);
      for (const p of due) doPlayer(p.action, p.t);
      const dt = next - state.t; state.t = next;
      stepPhysics(dt);
    }
    if (state.t >= tEnd - 1e-9) { state.done = true; state.playing = false; }
  }

  function doPlayer(a, t) {
    let text = '', modelled = true;
    if (a.type === 'trip_line') { const b = findBranch(a.target); if (b) { setOut(b.id, true); text = 'Player tripped ' + b.id; } else modelled = false; }
    else if (a.type === 'shed_load') {
      const key = a.bus;
      if (engine.state.neighbours?.[key]) { engine.state.neighbours[key].load = Math.max(0, engine.state.neighbours[key].load - a.mw); text = 'Player shed ' + a.mw + ' MW at ' + key; }
      else {
        const on = ontarioIsland(); const s = on && state.freq[on.key];
        if (s && s.load > 0) { s.loadScale = (s.loadScale ?? 1) * Math.max(0, 1 - a.mw / s.load); engine.state.loadMult *= Math.max(0, 1 - a.mw / Math.max(1, s.load)); }
        else engine.state.loadMult *= Math.max(0, 1 - a.mw / 20000);
        text = 'Player shed ' + a.mw + ' MW' + (key ? ' at ' + key : '');
      }
    } else if (a.type === 'load_mult') { engine.state.loadMult *= a.mult; text = 'Player set load multiplier x' + a.mult; }
    else if (a.type === 'set_export') { if (a.tie in engine.state.export) { engine.state.export[a.tie] = a.mw; text = 'Player set ' + a.tie + ' export to ' + a.mw + ' MW'; } else modelled = false; }
    else if (a.type === 'set_unit') { if (engine.units.some(u => u.id === a.unit)) { engine.setUnit(a.unit, a.mw); text = 'Player set ' + a.unit + ' to ' + a.mw + ' MW'; } else modelled = false; }
    else modelled = false;
    log.push({ t: fmtT(t), text: text || ('Player action ' + a.type + ' not modelled'), ref: null, kind: 'player', modelled, action: a });
    return modelled;
  }

  const api = {
    log, state, events, t0, tEnd,
    play() { if (!state.done) state.playing = true; return api; },
    pause() { state.playing = false; return api; },
    setSpeed(s) { if (SPEEDS.includes(s)) state.speed = s; return api; },
    seek(t) { const target = typeof t === 'string' ? parseT(t) : t; if (target > state.t) advanceTo(target); return api; },
    /** Advance by real milliseconds. Phases 6-7 run at 1 s per second regardless of speed. */
    tick(realDtMs) {
      if (!state.playing || state.done) return state;
      const sp = FAST_PHASES.has(state.phase) ? 1 : state.speed;
      advanceTo(state.t + realDtMs / 1000 * sp);
      return state;
    },
    runToEnd() { advanceTo(tEnd); return api; },
    /** Player action now, or at game time "HH:MM" / seconds when given. */
    act(action, at) {
      const t = at == null ? state.t : (typeof at === 'string' ? parseT(at) : at);
      if (t > state.t) { pending.push({ t, action }); return true; }
      return doPlayer(action, state.t);
    },
    ontario() { const on = ontarioIsland(); return on ? { ...on, ...(state.freq[on.key] || { f: 60 }) } : null; },
  };
  stepPhysics(0);
  return api;
}
