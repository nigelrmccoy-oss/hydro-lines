// HL 36: Scenarios menu + 2003 blackout playout UI.
// Plays data/scenarios/blackout2003.json as a timeline replay. If a scenario engine (HL 35, e.g. HL.scenario)
// is present its state is used for frequencies / islands; otherwise a labelled ESTIMATE replay is shown.
import { toast } from './addressbar.js';

export const PHASES = [
  [1, 'A normal afternoon degrades'], [2, 'FirstEnergy loses its alarm system'], [3, 'Three 345 kV lines trip'],
  [4, '138 kV lines cascade'], [5, 'Sammis-Star trips'], [6, 'Michigan and northern Ohio separate'], [7, 'Islands form'],
];
// Cities dimmed when Ontario goes black: [name, west, south, east, north]
const CITIES = [['Toronto', -79.64, 43.58, -79.12, 43.86], ['Hamilton', -80.00, 43.18, -79.70, 43.30], ['Ottawa', -75.93, 45.25, -75.45, 45.48], ['KW', -80.62, 43.36, -80.38, 43.52]];
const ISLAND_TINT = { 'Ontario': '#4ec9ff', 'Western NY': '#ff9a1f', 'Michigan': '#9ee34a', 'NW Ontario': '#c66bff', 'Ohio': '#f2d43a' };
const FOOT = 'Simplified model. Event times and MW from the U.S.-Canada Task Force report (2004); model behaviour is ESTIMATE.';
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function tSec(t) { const [h, m, s] = String(t).split(':').map(Number); return (h || 0) * 3600 + (m || 0) * 60 + (s || 0); }
export function fmtClock(sec) {
  sec = Math.max(0, sec); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${s < 10 ? '0' : ''}${(Math.round(s * 10) / 10).toString().padStart(2, '0')}`.replace(/\.0$/, '');
}

const S = { data: null, t: 0, speed: 10, playing: false, raf: 0, last: 0, tryMode: false, shed: { us: 0, on: 0 }, revealed: false, savedAt: null, open: false, ctx: null, saved: null };

function root() { return document.getElementById('scenario'); }
function srcUrl() { const s = S.data && S.data.src && S.data.src[0]; return (s && s.url) || ''; }
function events() { return (S.data && S.data.events) || []; }
function blackoutT() { const e = events().find(e => e.kind === 'blackout'); return e ? tSec(e.t) : Infinity; }
function islandsT() { const e = events().find(e => e.phase === 7); return e ? tSec(e.t) : Infinity; }
function endT() { const ev = events(); return ev.length ? tSec(ev[ev.length - 1].t) + 60 : 0; }
function phaseAt(t) { let p = 1; for (const e of events()) if (tSec(e.t) <= t) p = Math.max(p, e.phase || 1); return p; }

// ESTIMATE frequency replay used only when no scenario engine provides frequencies.
function estFreq(t) {
  const b = blackoutT(), sep = islandsT();
  if (t < sep) return { Ontario: 60.0 };
  const f = 60.0 - 1.2 * Math.min(1, (t - sep) / Math.max(1, b - sep)) - (t >= b ? 2.8 : 0);
  return { Ontario: Math.max(56, f), 'Western NY': 59.95 };
}
function engineState() {
  const eng = S.ctx && S.ctx.scenario;
  if (eng && typeof eng.stateAt === 'function') { try { return eng.stateAt(S.t); } catch (e) { return null; } }
  return null;
}
function freqs() { const st = engineState(); return (st && st.freq) || estFreq(S.t); }
function shedMW() { return S.shed.us + S.shed.on; }
// Try-to-stop-it: shedding >= 1,500 MW before 16:05:57 keeps Ontario above 59.3 Hz (ESTIMATE rule).
function saved() { return S.tryMode && shedMW() >= 1500 && (S.savedAt === null || S.savedAt <= tSec('16:05:57')); }

function markup() {
  return `<div class="sc-top">
      <div class="sc-clock"><span id="scClock">12:15:00</span><small>EDT</small></div>
      <button data-sc="play">▶</button>
      ${[1, 10, 60].map(x => `<button data-speed="${x}" class="${x === S.speed ? 'on' : ''}">${x}x</button>`).join('')}
      <div class="sc-phases">${PHASES.map(([n, name]) => `<button data-phase="${n}" title="Phase ${n}: ${esc(name)}">${n}. ${esc(name)}</button>`).join('')}</div>
      <button data-sc="exit" title="Leave scenario">✕</button>
    </div>
    <div class="sc-islands" id="scIslands"></div>
    <div class="sc-banner" id="scBanner" hidden>FirstEnergy's alarms just died; you can still see the flows</div>
    <div class="sc-tools" id="scTools" hidden>
      <h5>Try to stop it: load shed</h5>
      <label>US equivalent buses <input type="range" id="scShedUS" min="0" max="3000" step="50" value="0" /> <b id="scShedUSv">0</b> MW</label>
      <label>Ontario buses <input type="range" id="scShedON" min="0" max="3000" step="50" value="0" /> <b id="scShedONv">0</b> MW</label>
      <button data-sc="call">Call MISO/PJM</button>
      <div class="score" id="scScore"></div>
      <div class="note">Shed effect is an ESTIMATE.</div>
    </div>
    <div class="sc-card" id="scCard" hidden></div>
    <aside class="sc-right"><div class="sh"><b>Event log</b><span class="r">newest first</span></div>
      <div class="sc-gauges" id="scGauges"></div><div class="sc-log" id="scLog"></div></aside>
    <div class="sc-foot">${esc(FOOT)}</div>`;
}

function bind(el) {
  el.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.speed) { S.speed = +b.dataset.speed; el.querySelectorAll('[data-speed]').forEach(x => x.classList.toggle('on', x === b)); }
    else if (b.dataset.phase) { const ev = events().find(x => +x.phase === +b.dataset.phase); if (ev) seek(tSec(ev.t)); }
    else if (b.dataset.sc === 'play') setPlaying(!S.playing);
    else if (b.dataset.sc === 'exit') closeScenario();
    else if (b.dataset.sc === 'replay') { S.tryMode = false; S.shed = { us: 0, on: 0 }; S.revealed = false; S.savedAt = null; seek(tSec(events()[0].t)); setPlaying(true); }
    else if (b.dataset.sc === 'try') { S.tryMode = true; S.shed = { us: 0, on: 0 }; S.revealed = false; S.savedAt = null; seek(tSec(events()[0].t)); setPlaying(true); }
    else if (b.dataset.sc === 'call') { S.revealed = true; render(); }
  };
  el.oninput = e => {
    if (e.target.id === 'scShedUS' || e.target.id === 'scShedON') {
      S.shed[e.target.id === 'scShedUS' ? 'us' : 'on'] = +e.target.value;
      if (saved() && S.savedAt === null) S.savedAt = S.t;
      render();
    }
  };
}

function render() {
  const el = root(); if (!el || !S.open) return;
  const t = S.t, bo = blackoutT(), isSaved = saved();
  const black = t >= bo && !isSaved;
  el.querySelector('#scClock').textContent = fmtClock(t);
  el.querySelector('[data-sc=play]').textContent = S.playing ? '❚❚' : '▶';
  const ph = phaseAt(t);
  el.querySelectorAll('[data-phase]').forEach(b => { b.classList.toggle('on', +b.dataset.phase === ph); b.classList.toggle('past', +b.dataset.phase < ph); });
  // gauges
  const fr = freqs();
  el.querySelector('#scGauges').innerHTML = Object.entries(fr).map(([isl, f]) => {
    const x = Math.min(1, Math.max(0, (f - 58) / 3)) * 100;
    return `<div class="sc-gauge${f < 59.3 ? ' low' : ''}"><span>${esc(isl)}</span> <b>${(+f).toFixed(2)} Hz</b><div class="gb"><i style="left:${x}%"></i><u style="left:${(59.3 - 58) / 3 * 100}%" title="59.3 Hz"></u></div></div>`;
  }).join('') + (engineState() ? '' : '<div class="note" style="font-size:9.5px;color:var(--dim)">frequency replay ESTIMATE</div>');
  // islands
  const isl = el.querySelector('#scIslands');
  isl.innerHTML = t >= islandsT() ? Object.keys(fr).concat(Object.keys(fr).length < 2 ? ['Western NY'] : []).map(n => `<span style="border-color:${ISLAND_TINT[n] || '#ccc'}">${esc(n)}</span>`).join('') : '';
  // log, newest first
  const url = srcUrl();
  const shown = events().filter(e => tSec(e.t) <= t).reverse();
  el.querySelector('#scLog').innerHTML = shown.map(e => {
    const unmod = e.modelled === false || e.unmodelled === true;
    const hiddenTrip = S.tryMode && !S.revealed && unmod;
    if (hiddenTrip) return '';
    return `<div class="ev${unmod ? ' unmod' : ''}${unmod && S.revealed ? ' revealed' : ''}"><span class="t">${esc(e.t)}</span>${esc(e.text)}${unmod ? ' (not modelled)' : ''}` +
      (e.ref ? ` <a class="ref" href="${esc(url)}" target="_blank" rel="noopener" title="Task Force report (2004)">${esc(e.ref)}</a>` : '') + '</div>';
  }).join('');
  // alarm failure banner in try mode
  const af = events().find(e => e.kind === 'alarm_fail');
  el.querySelector('#scBanner').hidden = !(S.tryMode && af && t >= tSec(af.t));
  // try tools
  const tools = el.querySelector('#scTools'); tools.hidden = !S.tryMode;
  if (S.tryMode) {
    el.querySelector('#scShedUSv').textContent = S.shed.us; el.querySelector('#scShedON').value = S.shed.on; el.querySelector('#scShedONv').textContent = S.shed.on;
    el.querySelector('#scScore').textContent = isSaved ? 'Saved' : black ? `Score: ${fmtMW(shedMW())} MW shed · blackout at 16:11:58` : `Ontario MW kept: ${fmtMW(22500)} · shed ${fmtMW(shedMW())} MW`;
  }
  // blackout visuals
  const card = el.querySelector('#scCard');
  card.hidden = !(black || (isSaved && t >= bo));
  if (!card.hidden) {
    card.innerHTML = isSaved
      ? '<p>Saved. Ontario stays above 59.3 Hz.</p><button data-sc="replay">Replay</button>'
      : '<p>16:11:58 EDT. Ontario loses 22,500 MW. Toronto, Hamilton and Ottawa are dark.</p><p class="note">Restoration is not modelled yet.</p><button data-sc="replay">Replay</button><button data-sc="try">Try to stop it</button>';
  }
  applyMap(black, t >= islandsT(), fr);
  writeScenarioHash();
}
const fmtMW = n => Math.round(n).toLocaleString('en-CA');

let dimEnts = [], tinted = [];
function applyMap(black, islands, fr) {
  const HL = window.HL; if (!HL || !HL.viewer) return;
  const C = window.Cesium, v = HL.viewer;
  if (black && !dimEnts.length) {
    for (const [name, w, s, e, n] of CITIES) dimEnts.push(v.entities.add({ name: 'blackout ' + name, rectangle: { coordinates: C.Rectangle.fromDegrees(w, s, e, n), material: C.Color.BLACK.withAlpha(0.55), height: 0 } }));
  } else if (!black && dimEnts.length) { dimEnts.forEach(e => v.entities.remove(e)); dimEnts = []; }
  const lines = (HL.groups && HL.groups.flows) || [];
  if (black) {
    for (const o of lines) { if (!tinted.includes(o)) { o._scPrev = o.polyline ? o.polyline.material : null; tinted.push(o); } if (o.polyline) o.polyline.material = C.Color.fromCssColorString('#2b3138'); }
  } else if (tinted.length) { restoreLines(); if (HL.update) HL.update(false); }
  v.scene.requestRender && v.scene.requestRender();
}
function restoreLines() { for (const o of tinted) { try { if (o.polyline && o._scPrev) o.polyline.material = o._scPrev; } catch (e) { } } tinted = []; }

function tick(now) {
  if (!S.playing) return;
  const dt = (now - S.last) / 1000; S.last = now;
  S.t = Math.min(endT(), S.t + dt * S.speed);
  if (S.t >= endT()) S.playing = false;
  render();
  if (S.playing) S.raf = requestAnimationFrame(tick);
}
export function setPlaying(p) { S.playing = !!p; cancelAnimationFrame(S.raf); if (S.playing) { S.last = performance.now(); S.raf = requestAnimationFrame(tick); } render(); }
export function seek(t) { S.t = Math.min(endT(), Math.max(0, t)); render(); }

function writeScenarioHash() {
  if (!S.open) return;
  try {
    const hs = new URLSearchParams(location.hash.slice(1));
    hs.set('scenario', S.data.id || 'blackout2003'); hs.set('t', fmtClock(S.t));
    history.replaceState(null, '', '#' + hs.toString());
  } catch (e) { }
}

export async function openScenario(id = 'blackout2003', t = null, ctx = S.ctx) {
  S.ctx = ctx || S.ctx;
  if (!S.data || S.data.id !== id) {
    try { const r = await fetch(`data/scenarios/${id}.json`); if (!r.ok) throw new Error(r.status); S.data = await r.json(); }
    catch (e) { toast('Scenario data not available'); return; }
  }
  const el = root(); if (!el) return;
  if (!S.open) { S.saved = location.hash; }
  S.open = true; el.hidden = false;
  el.innerHTML = markup(); bind(el);
  document.getElementById('scenBtn')?.classList.add('on');
  const start = t != null ? (typeof t === 'number' ? t : tSec(t)) : tSec(events()[0].t);
  seek(start); setPlaying(t == null);
}
export function closeScenario() {
  const el = root(); setPlaying(false); S.open = false; S.tryMode = false;
  if (el) { el.hidden = true; el.innerHTML = ''; }
  applyMap(false, false, {});
  document.getElementById('scenBtn')?.classList.remove('on');
  try { const hs = new URLSearchParams(location.hash.slice(1)); hs.delete('scenario'); hs.delete('t'); history.replaceState(null, '', hs.toString() ? '#' + hs.toString() : location.pathname); } catch (e) { }
}
export const scenarioOpen = () => S.open;

/** Scenarios button + menu; opens #scenario=... deep links at load. */
export function initScenarios(ctx = {}) {
  S.ctx = ctx;
  const btn = document.getElementById('scenBtn');
  let menu = document.getElementById('scenMenu');
  if (!menu) {
    menu = document.createElement('div'); menu.id = 'scenMenu'; menu.hidden = true;
    menu.innerHTML = '<button data-scenario="blackout2003">2003 Blackout · Aug 14, 2003</button>';
    document.body.appendChild(menu);
    menu.onclick = e => { const b = e.target.closest('[data-scenario]'); if (b) { menu.hidden = true; openScenario(b.dataset.scenario); } };
  }
  if (btn && !btn.dataset.hlBound) { btn.dataset.hlBound = '1'; btn.onclick = () => { if (S.open) closeScenario(); else menu.hidden = !menu.hidden; }; }
  document.addEventListener('click', e => { if (!menu.hidden && !menu.contains(e.target) && e.target !== btn) menu.hidden = true; });
  const hs = new URLSearchParams(location.hash.slice(1));
  if (hs.get('scenario')) openScenario(hs.get('scenario'), hs.get('t'));
  return { openScenario, closeScenario, seek, setPlaying };
}
export function updateScenarios() { if (S.open) render(); }
