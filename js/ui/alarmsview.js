// HL 15: Alarms dock view (Alarms | Events | Dispatch tabs) + top-bar priority counters.
// Rendering only; alarm evaluation/state comes from js/alarms.js (HL 14), which this module does not import.
import { PALETTE } from '../palette.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** state may be the object returned by alarmState.step() ({active,...}), the alarmState itself, or an array. */
export function activeList(state) {
  if (!state) return [];
  if (Array.isArray(state)) return state;
  if (Array.isArray(state.active)) return state.active;
  if (state.active instanceof Map) return [...state.active.values()];
  if (state.active && typeof state.active === 'object') return Object.values(state.active);
  return [];
}

const isAcked = a => !!(a && (a.acked ?? a.ack));
const priOf = a => Number(a?.pri) || 3;

/** Registry id for an alarm object: branches -> 'br:<ID>'; interfaces have no registry entry -> null. */
export function alarmRegId(a, byId) {
  if (!a) return null;
  const obj = a.obj ?? a.id;
  if (obj == null) return null;
  const kind = String(a.kind || a.rule || String(a.key || '').split(':')[0] || '');
  const cands = ['br:' + obj, String(obj)];
  if (/if|interface/i.test(kind)) return null;
  for (const c of cands) if (!byId || byId[c]) return byId ? c : cands[0];
  return null;
}

export const ALARM_HEAD = '<tr><th class="c-hour">HOUR</th><th class="c-pri">PRI</th><th class="c-zone">ZONE</th><th class="c-obj">OBJECT</th><th>MESSAGE</th><th class="c-state">STATE</th></tr>';

/** Render active alarms into tbody. Columns HOUR | PRI | ZONE | OBJECT | MESSAGE | STATE. */
export function renderAlarms(tbody, state, selectedKey) {
  if (!tbody) return 0;
  const list = activeList(state).slice().sort((a, b) => priOf(a) - priOf(b) || String(a.obj).localeCompare(String(b.obj)));
  const table = tbody.closest ? tbody.closest('table') : null;
  if (table) { table.classList.add('al'); if (!table.querySelector('thead')) { const th = table.ownerDocument.createElement('thead'); th.innerHTML = ALARM_HEAD; table.insertBefore(th, tbody); } }
  tbody.innerHTML = list.map(a => {
    const pri = priOf(a), acked = isAcked(a);
    const cls = [acked ? 'ak' : 'un', pri === 1 ? 'p1' : '', a.key === selectedKey ? 'sl' : ''].filter(Boolean).join(' ');
    const badges = (a.est ? ' <span class="est">EST limit</span>' : '') + (a.unvalidated ? ' <span class="unval">unvalidated</span>' : '');
    const hour = a.stamp ?? a.hour ?? a.raised ?? '';
    return '<tr class="' + cls + '" data-key="' + esc(a.key) + '" data-obj="' + esc(a.obj) + '" data-pri="' + pri + '">' +
      '<td>' + esc(hour) + '</td>' +
      '<td><span class="pr" style="background:' + esc(PALETTE.alarm[pri] || PALETTE.alarm[3]) + '">P' + pri + '</span></td>' +
      '<td>' + esc(a.zone ?? '—') + '</td>' +
      '<td>' + esc(a.obj ?? '') + '</td>' +
      '<td>' + esc(a.msg ?? '') + badges + '</td>' +
      '<td><span class="st">' + (acked ? 'ACK' : 'UNACK') + '</span></td></tr>';
  }).join('') || '<tr class="empty"><td colspan="6">No active alarms.</td></tr>';
  return list.length;
}

/** Top-bar counters: P1 n (blinks while any P1 unacked), P2 n, P3 n, EV n (events since load). */
export function renderCounters(el, active, events) {
  if (!el) return null;
  const list = activeList(active);
  const n = p => list.filter(a => priOf(a) === p).length;
  const p1Unacked = list.some(a => priOf(a) === 1 && !isAcked(a));
  const ev = events != null ? (Array.isArray(events) ? events.length : Number(events) || 0)
    : (active && Array.isArray(active.events) ? active.events.length : 0);
  const c = { p1: n(1), p2: n(2), p3: n(3), ev, p1Unacked };
  el.innerHTML = '<span class="p1b' + (p1Unacked && c.p1 ? ' blink' : '') + '">P1 ' + c.p1 + '</span>' +
    '<span class="p2b">P2 ' + c.p2 + '</span><span class="p3b">P3 ' + c.p3 + '</span><span class="evb">EV ' + c.ev + '</span>';
  return c;
}

const evText = e => typeof e === 'string' ? e : [e?.stamp, e?.text ?? e?.msg ?? e?.message ?? ((e?.obj ? e.obj + ' ' : '') + (e?.type ?? ''))].filter(Boolean).join(' · ');
const evStamp = e => (e && typeof e === 'object' ? (e.stamp ?? '') : '');

/** Events tab: alarm events (raised/cleared) plus user actions, newest first. */
export function renderEvents(tbody, events = [], userEvents = []) {
  if (!tbody) return 0;
  const all = [...(events || []).map(e => ({ e, src: 'alarm' })), ...(userEvents || []).map(e => ({ e, src: 'user' }))]
    .map((x, i) => ({ ...x, i }));
  all.sort((a, b) => (Number(b.e?.seq ?? 0) - Number(a.e?.seq ?? 0)) || (b.i - a.i));
  tbody.innerHTML = all.map(({ e, src }) => {
    const obj = typeof e === 'object' ? (e.obj ?? '') : '';
    return '<tr class="ev ' + src + '"' + (obj ? ' data-obj="' + esc(obj) + '"' : '') + '><td>' + esc(evStamp(e)) + '</td><td colspan="4">' + esc(evText(e)) + '</td><td>' + (src === 'user' ? 'ACTION' : esc(typeof e === 'object' ? (e.type ?? e.state ?? '') : '')) + '</td></tr>';
  }).join('') || '<tr class="empty"><td colspan="6">No events yet.</td></tr>';
  return all.length;
}

/**
 * Dock controller. createAlarmsDock({ dock, counters, byId, onSelect, onFly, alarmState })
 *  dock: #dock element (created content is added inside; existing #dispatch is kept and moved into the Dispatch tab).
 *  Returns { render(state), logAction(text, stamp), select(key), getSelected, setTab, ackSelected, ackAll, el }
 *  Keys (when focus is in the dock or body): Enter fly, a ack selected, A ack all.
 */
export function createAlarmsDock(opts = {}) {
  const doc = opts.doc || (typeof document !== 'undefined' ? document : null);
  const dock = opts.dock || (doc && doc.getElementById('dock'));
  if (!dock) return null;
  const byId = opts.byId;
  let tabs = dock.querySelector('.dtabs');
  if (!tabs) {
    tabs = doc.createElement('div'); tabs.className = 'dtabs';
    tabs.innerHTML = '<span data-dtab="alarms" class="on">Alarms <b class="alc"></b></span><span data-dtab="events">Events</span><span data-dtab="dispatch">Dispatch</span>' +
      '<span class="r dim">[A] ack · [Shift+A] ack all · [Enter] fly to · [T] trip/restore</span>';
    dock.insertBefore(tabs, dock.firstChild);
  }
  const mkBody = name => {
    let b = dock.querySelector('.dbody[data-dbody="' + name + '"]');
    if (!b) { b = doc.createElement('div'); b.className = 'dbody'; b.dataset.dbody = name; dock.appendChild(b); }
    return b;
  };
  const bAl = mkBody('alarms'), bEv = mkBody('events'), bDi = mkBody('dispatch');
  const mkTable = (body, id) => {
    let t = body.querySelector('table');
    if (!t) { t = doc.createElement('table'); t.className = 'al'; t.innerHTML = '<thead>' + ALARM_HEAD + '</thead><tbody' + (id ? ' id="' + id + '"' : '') + '></tbody>'; body.appendChild(t); }
    return t.querySelector('tbody');
  };
  const tbAl = mkTable(bAl, 'alarms'), tbEv = mkTable(bEv, 'events');
  const dispatch = doc.getElementById('dispatch');
  if (dispatch && !bDi.contains(dispatch)) { bDi.appendChild(dispatch); dispatch.classList.add('in-dock'); }

  let tab = 'alarms', selectedKey = null, lastState = null, seq = 0;
  const userEvents = [];
  const setTab = t => {
    tab = t;
    tabs.querySelectorAll('[data-dtab]').forEach(s => s.classList.toggle('on', s.dataset.dtab === t));
    for (const [n, b] of [['alarms', bAl], ['events', bEv], ['dispatch', bDi]]) b.hidden = n !== t;
  };
  tabs.addEventListener('click', ev => { const s = ev.target.closest('[data-dtab]'); if (s) setTab(s.dataset.dtab); });

  const counters = opts.counters || doc.getElementById('almct');
  const stateObj = () => opts.alarmState || (typeof window !== 'undefined' && window.HL && window.HL.alarms) || null;

  function render(state) {
    lastState = state ?? lastState;
    const st = lastState || {};
    const n = renderAlarms(tbAl, st, selectedKey);
    const evs = st.events || stateObj()?.events || [];
    renderEvents(tbEv, evs, userEvents);
    renderCounters(counters, st, (evs.length || 0) + userEvents.length);
    const alc = tabs.querySelector('.alc'); if (alc) alc.textContent = String(n);
  }
  function logAction(text, stamp) { userEvents.push({ text, stamp: stamp ?? '', seq: ++seq + 1e9 }); render(); }
  function select(key) { selectedKey = key; render(); }
  const selectedAlarm = () => activeList(lastState).find(a => a.key === selectedKey) || null;
  function openSel(fly) { const a = selectedAlarm(); if (!a) return; const id = alarmRegId(a, byId); if (id && opts.onFly && fly) opts.onFly(id); else if (id && opts.onSelect) opts.onSelect(id); }
  function ackSelected() { const s = stateObj(); if (s && selectedKey && s.ack) { s.ack(selectedKey); if (opts.onChange) opts.onChange(); else render(lastState); } }
  function ackAll() { const s = stateObj(); if (s && s.ackAll) { s.ackAll(); if (opts.onChange) opts.onChange(); else render(lastState); } }

  bAl.addEventListener('click', ev => {
    const tr = ev.target.closest('tr[data-key]'); if (!tr) return;
    selectedKey = tr.dataset.key; render();
    const a = selectedAlarm(), id = alarmRegId(a, byId);
    if (id && opts.onSelect) opts.onSelect(id);
  });
  bAl.addEventListener('keydown', onKey);
  function onKey(ev) {
    if (ev.key === 'Enter') { ev.preventDefault(); openSel(true); }
    else if (ev.key === 'a') { ev.preventDefault(); ackSelected(); }
    else if (ev.key === 'A') { ev.preventDefault(); ackAll(); }
  }
  bAl.tabIndex = 0;
  setTab('alarms');
  return { render, logAction, select, getSelected: () => selectedKey, selectedAlarm, setTab, ackSelected, ackAll, handleKey: onKey, userEvents, el: dock };
}
