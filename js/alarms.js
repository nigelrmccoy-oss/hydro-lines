/** Hydro-Lines alarm rules (pure ES module, no DOM): derives alarms from an engine solve() result and tracks raise/clear/ack state between updates. */
export const OVERLOAD = 1.0;        // loading above this is an overload (P1)
export const HIGH_LOADING = 0.9;    // loading from here up to OVERLOAD is a warning (P2)
export const ELEVATED_LOADING = 0.8; // branch loading from here up to HIGH_LOADING is a notice (P3)
export const SLACK_MW_LIMIT = 1500; // |slack MW| above this is a warning (P2)
export const HEADROOM_MW_MIN = 1000; // dispatchable headroom below this is a warning (P2)

const pct = x => Math.round(x * 100);
const mw = x => Math.round(Math.abs(x));

/** R: solve() result; model: grid_model.json; day: the day profile entry (or its id string is not accepted: pass the object). */
export function evaluate(R, model, day) {
  const out = [];
  const unvalidated = !!day && day.dispatch === 'auto';
  const branches = Object.fromEntries((model.branches || []).map(b => [b.id, b]));
  const add = (rule, pri, obj, zone, msg, est) => out.push({ key: rule + ':' + obj, pri, obj, zone: zone ?? null, msg, est: !!est, unvalidated });
  const zoneOf = id => { const b = branches[id]; if (!b) return null; const bus = (model.buses || []).find(x => x.id === b.a); return bus ? bus.zone : null; };
  for (const [id, l] of Object.entries(R.loading || {})) {
    const b = branches[id] || {};
    const txt = `${pct(l)} % of ${Math.round(b.limit_mw ?? 0)} MW limit · ${mw(R.flows?.[id] ?? 0)} MW`;
    if (l > OVERLOAD) add('over', 1, id, zoneOf(id), 'Overload ' + txt, b.limit_est);
    else if (l >= HIGH_LOADING) add('high', 2, id, zoneOf(id), 'High loading ' + txt, b.limit_est);
    else if (l >= ELEVATED_LOADING) add('elev', 3, id, zoneOf(id), 'Elevated loading ' + txt, b.limit_est);
  }
  for (const I of R.interfaces || []) {
    const txt = `${pct(I.loading)} % of ${Math.round(I.ttc ?? 0)} MW TTC · ${mw(I.flow)} MW`;
    if (I.loading > OVERLOAD) add('ifover', 1, I.id, null, `Interface ${I.name || I.id} overload ` + txt, I.est_membership);
    else if (I.loading >= HIGH_LOADING) add('ifhigh', 2, I.id, null, `Interface ${I.name || I.id} high loading ` + txt, I.est_membership);
  }
  if (R.shed > 0) add('shed', 1, 'system', null, `Islanded load ${mw(R.shed)} MW`, false);
  if (Math.abs(R.slackMW || 0) > SLACK_MW_LIMIT) add('slack', 2, 'system', null, `Slack imbalance ${Math.round(R.slackMW)} MW`, false);
  if (typeof R.headroom === 'number' && R.headroom < HEADROOM_MW_MIN) add('headroom', 2, 'system', null, `Low headroom ${Math.round(R.headroom)} MW`, false);
  return out.sort((a, b) => a.pri - b.pri || a.key.localeCompare(b.key));
}

/** Tracks alarms between updates: active list with acked flags, raised/cleared deltas, and a cleared-event history. */
export function createAlarmState() {
  let active = new Map(); // key -> alarm with acked
  const events = [];
  return {
    events,
    get active() { return [...active.values()]; },
    step(list, stamp) {
      const next = new Map(), raised = [];
      for (const a of list) {
        const prev = active.get(a.key);
        const cur = { ...a, acked: prev ? prev.acked : false, since: prev ? prev.since : stamp };
        next.set(a.key, cur);
        if (!prev) raised.push(cur);
      }
      const cleared = [];
      for (const [k, a] of active) if (!next.has(k)) { const c = { ...a, cleared: stamp }; cleared.push(c); events.push(c); }
      active = next;
      return { active: [...active.values()], raised, cleared };
    },
    ack(key) { const a = active.get(key); if (a) a.acked = true; return !!a; },
    ackAll() { for (const a of active.values()) a.acked = true; },
  };
}
