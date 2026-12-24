// HL 31: Live button and "Now" day (UI part). Engine support (addDay, hold-last, state.forecast) comes from HL 31 engine work.
import { toast } from './addressbar.js';

const REFRESH_MS = 5 * 60 * 1000;
const state = { on: false, timer: null, busy: false, day: null, stale: false, prevDay: null };

function addDay(E, d) {
  if (typeof E.addDay === 'function') return E.addDay(d);
  if (E.days && typeof E.days === 'object') { E.days[d.id] = d; return d; } // fallback until engine addDay lands
  throw new Error('engine has no addDay');
}
function etTime(utc) {
  const t = utc ? new Date(utc) : new Date();
  if (isNaN(t)) return '';
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', hour: '2-digit', minute: '2-digit', hour12: false }).format(t);
}
async function fetchLive(force) {
  const res = await fetch('/api/live' + (force ? '?force=1' : ''), { cache: 'no-store' });
  if (!res.ok) throw new Error('live ' + res.status);
  const json = await res.json();
  if (!json || !json.id) throw new Error('bad live payload');
  return { json, stale: res.headers.get('X-Live-Stale') != null };
}
function setBtn(mode) {
  const b = document.getElementById('live'); if (!b) return;
  b.classList.toggle('on', state.on);
  b.textContent = mode === 'busy' ? '…' : '● Live';
  b.setAttribute('aria-pressed', String(state.on));
}
export function renderLiveStatus(E) {
  const el = document.getElementById('livestat'); if (!el) return;
  if (!state.on || !state.day) { el.hidden = true; el.innerHTML = ''; return; }
  el.hidden = false;
  el.innerHTML = `LIVE · IESO ${etTime(state.day.fetched_utc)} ET` +
    (state.stale ? ' · <span class="stale">STALE</span>' : '') +
    (E && E.state && E.state.forecast ? ` · <span class="fc">hours after ${String(state.day.latest_hour ?? '').padStart(2, '0')} are held, ESTIMATE</span>` : '');
}
function ensureOption(sel, d) {
  let o = [...sel.options].find(o => o.value === 'live');
  if (!o) { o = document.createElement('option'); o.value = 'live'; sel.insertBefore(o, sel.firstChild); }
  o.textContent = d.label || 'Live (IESO)';
}

/** Turn Live on: fetch /api/live?force=1, add the day, jump to latest hour, refresh every 5 min. */
export async function startLive(ctx) {
  const { E, update } = ctx;
  const sel = document.getElementById('day');
  if (state.busy) return false;
  state.busy = true; setBtn('busy');
  try {
    const { json, stale } = await fetchLive(true);
    const d = { ...json, id: 'live' };
    addDay(E, d);
    state.day = d; state.stale = stale; state.prevDay = E.state.day !== 'live' ? E.state.day : state.prevDay;
    ensureOption(sel, d);
    sel.value = 'live';
    E.setDay('live', Math.min(24, Math.max(1, +d.latest_hour || E.state.hour)));
    state.on = true;
    update();
    clearInterval(state.timer);
    state.timer = setInterval(() => refreshLive(ctx), REFRESH_MS);
    renderLiveStatus(E);
    return true;
  } catch (e) {
    state.on = false;
    toast('Live data needs tools/serve.py');
    if (sel && sel.value === 'live' && state.prevDay) sel.value = state.prevDay;
    return false;
  } finally { state.busy = false; setBtn(); }
}

export async function refreshLive(ctx) {
  const { E, update } = ctx;
  if (!state.on) return;
  try {
    const oldLatest = state.day && +state.day.latest_hour;
    const wasOnLatest = E.state.hour === oldLatest;
    const { json, stale } = await fetchLive(false);
    const d = { ...json, id: 'live' };
    addDay(E, d); state.day = d; state.stale = stale;
    ensureOption(document.getElementById('day'), d);
    if (E.state.day === 'live') {
      const h = wasOnLatest ? Math.min(24, Math.max(1, +d.latest_hour || E.state.hour)) : E.state.hour;
      E.setDay('live', h); update();
    }
    renderLiveStatus(E);
  } catch (e) { state.stale = true; renderLiveStatus(E); }
}

export function stopLive(ctx) {
  clearInterval(state.timer); state.timer = null;
  const wasOn = state.on; state.on = false; setBtn();
  renderLiveStatus(ctx && ctx.E);
  const sel = document.getElementById('day');
  if (wasOn && ctx && ctx.E && ctx.E.state.day === 'live' && sel) {
    const back = state.prevDay && [...sel.options].some(o => o.value === state.prevDay) ? state.prevDay : [...sel.options].find(o => o.value !== 'live')?.value;
    if (back) { sel.value = back; ctx.E.setDay(back, ctx.E.state.hour); ctx.update(); }
  }
}
export const isLive = () => state.on;

/** initLive({ E, update }) wires #live and the day picker; honours deep link day=live. */
export function initLive(ctx) {
  let b = document.getElementById('live');
  const sel = document.getElementById('day');
  if (!b && sel) { b = document.createElement('button'); b.id = 'live'; b.textContent = '● Live'; sel.closest('label')?.after(b); }
  if (b && !b.dataset.hlBound) {
    b.dataset.hlBound = '1';
    b.addEventListener('click', () => { state.on ? stopLive(ctx) : startLive(ctx); });
  }
  if (sel && !sel.dataset.hlLiveBound) {
    sel.dataset.hlLiveBound = '1';
    sel.addEventListener('change', () => { if (state.on && sel.value !== 'live') { clearInterval(state.timer); state.timer = null; state.on = false; setBtn(); renderLiveStatus(ctx.E); } });
  }
  const hs = new URLSearchParams(location.hash.slice(1));
  if (hs.get('day') === 'live') startLive(ctx);
  return { startLive: () => startLive(ctx), stopLive: () => stopLive(ctx), refresh: () => renderLiveStatus(ctx.E), isLive };
}
export function updateLive(E) { renderLiveStatus(E); }
