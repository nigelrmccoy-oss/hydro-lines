/** HL 35: island detection and a simple aggregate frequency model (pure ES module, no DOM). Simplified game physics, ESTIMATE parameters. */
export const H_S = 4;          // inertia constant, seconds (ESTIMATE)
export const D_LOAD = 0.015;   // load damping, fraction of load per Hz (1.5 %/Hz, ESTIMATE)
export const F_MIN = 50, F_MAX = 70; // clamp
export const UFLS_STAGES = [   // Ontario under-frequency load shedding (2003 Task Force report): [Hz, fraction of load]
  { hz: 59.3, frac: 0.12 },
  { hz: 58.8, frac: 0.19 },
];
export const GEN_TRIP_LOW = 57.5, GEN_TRIP_HIGH = 61.8, GEN_TRIP_DELAY_S = 2; // generator protection (ESTIMATE)
export const BLACK_HZ = 56, BLACK_GEN_FRAC = 0.2;

/** Connected components of the in-service network. engine needs .topo() (js/engine.js); returns [{buses, gen, load, key, slack}]. */
export function islands(engine) {
  const t = engine.topo();
  const groups = new Map();
  t.buses.forEach((b, i) => { const c = t.comp[i]; if (!groups.has(c)) groups.set(c, []); groups.get(c).push(i); });
  const out = [];
  for (const [c, idxs] of groups) {
    const set = new Set(idxs.map(i => t.buses[i].id));
    let gen = 0, load = 0;
    const nb = engine.state.neighbours || {};
    for (const i of idxs) { const id = t.buses[i].id; if (nb[id]) { load += nb[id].load || 0; gen += nb[id].gen || 0; } else load += Math.max(0, t.L[i]); }
    for (const u of engine.units) if (set.has(u.bus)) gen += Math.min(engine.state.mw[u.id] || 0, engine.cap(u));
    // scheduled exports leave the island through intertie buses that are not modelled as branches
    out.push({ key: [...set].sort()[0], buses: [...set], gen, load, slack: idxs.includes(t.slack) });
  }
  return out;
}

/** One swing-equation step for an island state {f, gen, load}. Mutates and returns isl. */
export function stepFreq(isl, dt) {
  if (isl.black) { isl.f = Math.max(F_MIN, isl.f - dt); return isl; }
  const S = Math.max(isl.gen, 1);
  const df = (isl.gen - isl.load - D_LOAD * (isl.f - 60) * isl.load) / (2 * H_S * S) * dt;
  isl.f = Math.min(F_MAX, Math.max(F_MIN, isl.f + df));
  return isl;
}

/** Apply UFLS stages, generator protection timer and blackout test to an island state. Returns list of fired events [{kind, ...}]. */
export function protect(isl, dt) {
  const ev = [];
  if (isl.black) return ev;
  isl.ufls ??= [false, false];
  UFLS_STAGES.forEach((s, i) => {
    if (!isl.ufls[i] && isl.f < s.hz) { isl.ufls[i] = true; const shed = isl.load * s.frac; isl.load -= shed; ev.push({ kind: 'ufls', hz: s.hz, mw: shed }); }
  });
  if (isl.f < GEN_TRIP_LOW || isl.f > GEN_TRIP_HIGH) isl.genBad = (isl.genBad || 0) + dt; else isl.genBad = 0;
  if (isl.genBad >= GEN_TRIP_DELAY_S && !isl.genTripped) { isl.genTripped = true; isl.gen = 0; ev.push({ kind: 'gen_trip', hz: isl.f }); }
  if (isl.f < BLACK_HZ || (isl.load > 0 && isl.gen < BLACK_GEN_FRAC * isl.load)) { isl.black = true; isl.load = 0; isl.gen = 0; ev.push({ kind: 'black', hz: isl.f }); }
  return ev;
}
