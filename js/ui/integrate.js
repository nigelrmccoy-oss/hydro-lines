// Integration (v0.2.0): mounts the swarm modules that js/ui/shell.js does not cover.
//  - Worker 1: alarms engine (evaluate/createAlarmState), data/validation.json verdicts, data/circuits.json, scenario engine (HL.scenario)
//  - Worker 3: explorer tree, value pane, alarms dock rendering, one-line inset
//  - Worker 4: LOD camera, local detail, overload halos, planned styling, small generators, neighbours equivalents
// Loaded from index.html after js/ui/shell.js. Every piece fails soft so one broken module cannot stop the app.
import { evaluate, createAlarmState } from '../alarms.js';
import { createScenario, parseT } from '../scenario.js';
import { buildTree, osmEntities } from './tree.js';
import { createExplorer, viewPredicate, makeValueFn } from './explorer.js';
import { mountValuePane, renderValuePane, clickTrip } from './value_pane.js';
import { renderAlarms, renderCounters, renderEvents, alarmRegId } from './alarmsview.js';
import { createInset } from './inset.js';
import { initScenarios } from './playout.js';
import { bindKey } from './keys.js';
import { createLodCamera } from '../lod.js';
import { createLocalDetail } from '../localdetail.js';
import { createHotHalos } from '../map_modes.js';
import { stylePlannedLayer } from '../planned_layer.js';
import { createSmallGenerators } from '../small_generators.js';
import { addNeighbours } from '../neighbours.js';

const C = window.Cesium, $ = id => document.getElementById(id);
const J = async u => { try { const r = await fetch(u); return r.ok ? await r.json() : null; } catch (e) { return null; } };
const safe = (name, fn) => { try { return fn(); } catch (e) { console.warn('integrate ' + name, e); return null; } };
const dayOf = HL => (HL.prof?.days || []).find(d => d.id === HL.E.state.day) || null;

export const INT = { ready: false };

export async function integrate(HL = window.HL) {
  if (!HL || INT.ready) return INT;
  INT.ready = true;
  const viewer = HL.viewer;

  // ---------- HL 24 validation verdicts (value pane row added by main.js openId) ----------
  const validation = await J('data/validation.json');
  if (validation && HL.setValidation) { HL.setValidation(validation); HL.validation = validation; }

  // ---------- HL 14 alarms ----------
  const alarmState = createAlarmState();
  HL.alarms = alarmState;
  let lastStep = null;
  const stepAlarms = () => {
    if (!HL.R) return;
    lastStep = alarmState.step(evaluate(HL.R, HL.model, dayOf(HL)), String(HL.E.state.hour).padStart(2, '0') + 'h');
  };

  // ---------- HL 15 alarms dock: render into the existing shell dock (#alarms / #events / #almct), keep shell's tabs ----------
  const alarmsEl = $('alarms'), eventsEl = $('events');
  const mkTbody = (host, id) => {
    if (!host) return null;
    host.innerHTML = '<table class="al"><tbody id="' + id + '"></tbody></table>';
    return $(id);
  };
  const tbAl = mkTbody(alarmsEl, 'albody'), tbEv = mkTbody(eventsEl, 'evbody');
  const tabBtn = document.querySelector('#dock .dtabs [data-dock="alarms"]');
  let selectedKey = null;
  const renderDock = () => {
    const n = renderAlarms(tbAl, alarmState, selectedKey);
    renderEvents(tbEv, alarmState.events || [], []);
    renderCounters($('almct'), alarmState, (alarmState.events || []).length);
    if (tabBtn && !tabBtn.querySelector('.alc')) tabBtn.insertAdjacentHTML('beforeend', ' <b class="alc"></b>');
    const alc = tabBtn && tabBtn.querySelector('.alc'); if (alc) alc.textContent = String(n);
  };
  const rerun = () => { HL.update(); };
  if (tbAl) {
    tbAl.addEventListener('click', ev => {
      const tr = ev.target.closest('tr[data-key]'); if (!tr) return;
      selectedKey = tr.dataset.key;
      const a = alarmState.active.find(x => x.key === selectedKey);
      const id = alarmRegId(a, HL.byId);
      if (id) HL.openId(id, false);
      renderDock();
    });
  }
  const ackSel = () => { if (selectedKey) { alarmState.ack(selectedKey); renderDock(); } };
  const ackAll = () => { alarmState.ackAll(); renderDock(); };

  // ---------- HL 08-11 explorer ----------
  const regEnts = (HL.reg && (HL.reg.entities || HL.reg)) || [];
  const ents = [...regEnts, ...osmEntities(HL.lines, HL.subs).filter(e => !regEnts.some(r => r.id === e.id))];
  const explorer = safe('explorer', () => createExplorer({ el: $('exp'), root: buildTree(ents), gens: HL.gens, onSelect: id => HL.openId(id) }));
  if (explorer) {
    HL.explorer = explorer;
    explorer.setValueFn(makeValueFn({ getR: () => HL.R, E: HL.E, gens: HL.gens, planned: HL.planned }));
    // address bar filter box (#expfilter): explorer owns the text filter; drop the extra filter box the explorer adds
    $('exp')?.querySelectorAll('input.expfilter').forEach(x => x.remove());
    const ef = $('expfilter');
    if (ef) ef.addEventListener('input', () => explorer.setTextFilter(ef.value));
    const updView = () => {
      let rect = null;
      try { const r = viewer.camera.computeViewRectangle(); if (r) { const d = 180 / Math.PI; rect = { west: r.west * d, south: r.south * d, east: r.east * d, north: r.north * d }; } } catch (e) { }
      explorer.setViewPredicate(viewPredicate(rect));
    };
    let vt = null;
    viewer.camera.moveEnd.addEventListener(() => { clearTimeout(vt); vt = setTimeout(updView, 200); });
    updView();
  }

  // ---------- HL 13 value pane: #faceplate moves into #expvals ----------
  const fp = mountValuePane();
  const paintPane = () => {
    if (!fp || !fp.querySelector('h3')) return;
    if (fp.querySelector('thead')) return; // already painted
    const html = fp.innerHTML;
    renderValuePane(fp, html);
    // innerHTML rebuild drops main.js's #trip listener: rebind it
    const trip = fp.querySelector('#trip'), open = fp.dataset.open;
    if (trip && open && open.startsWith('br:')) trip.onclick = () => { HL.E.toggleBranch(open.slice(3)); HL.update(); };
    const id = fp.dataset.open;
    if (explorer && id) explorer.select(id);
  };

  // ---------- HL 21a one-line inset (key L cycles KW -> GTA -> Niagara -> off) ----------
  const inset = safe('inset', () => createInset($('oneline'), { HL }));
  if (inset) { HL.inset = inset; bindKey('l', 'Cycle one-line inset (KW / GTA / Niagara / off)', () => inset.cycle()); }
  bindKey('t', 'Trip / restore the open corridor', () => clickTrip());
  bindKey('a', 'Acknowledge selected alarm', ackSel);
  bindKey('A', 'Acknowledge all alarms', ackAll);

  // ---------- HL 35/36 scenario engine exposed as HL.scenario (playout reads stateAt) ----------
  const scenCache = new Map();
  const scenarioApi = {
    create: (json, opts) => createScenario(HL.E, json, opts),
    /** Frequencies at scenario time t (seconds or "HH:MM:SS") from the HL 35 engine, replayed on a private engine copy. */
    stateAt(t, id = scenarioApi.currentId || 'blackout2003') {
      const c = scenCache.get(id);
      if (!c || !c.inst) return null;
      const ts = typeof t === 'number' ? t : parseT(t);
      if (ts < c.lastT) { c.inst = createScenario(c.engine(), c.json); c.lastT = -1; }
      c.inst.seek(ts); c.lastT = ts;
      const st = c.inst.state;
      const freq = {};
      for (const isl of st.islands || []) { const f = st.freq?.[isl.key]?.f; if (Number.isFinite(f)) freq[isl.slack ? 'Ontario' : (isl.name || isl.key)] = f; }
      if (freq.Ontario == null) { const on = c.inst.ontario(); if (on && Number.isFinite(on.f)) freq.Ontario = on.f; }
      return { ...st, freq: Object.keys(freq).length ? freq : null, log: c.inst.log };
    },
    currentId: null,
    ready: null,
  };
  HL.scenario = scenarioApi;
  let nbrModel = null;
  scenarioApi.ready = (async () => {
    nbrModel = await J('data/neighbours_model.json');
    const idx = await J('data/scenarios/index.json');
    for (const s of (idx?.scenarios || [{ id: 'blackout2003', file: 'blackout2003.json' }])) {
      const json = await J('data/scenarios/' + s.file);
      if (!json) continue;
      // private engine copy so scenario replay never disturbs the live game state
      const mk = () => { const e = engineFactory(HL, nbrModel); e.setDay(json.day || '2025-06-24', json.hour || 16); return e; };
      const c = { json, engine: mk, inst: null, lastT: -1 };
      scenCache.set(s.id, c);
      try { c.inst = createScenario(mk(), json); } catch (e) { console.warn('scenario ' + s.id, e); }
    }
  })();
  // playout writes #scenario=id into the hash (replaceState, no hashchange): read it when asked
  const curId = () => new URLSearchParams(location.hash.slice(1)).get('scenario') || scenarioApi.currentId || 'blackout2003';
  const stateAt = scenarioApi.stateAt;
  scenarioApi.stateAt = (t, id) => stateAt(t, id || curId());
  // shell.js passed HL.scenario (undefined) to playout at boot: hand it the adapter now
  try { initScenarios({ scenario: scenarioApi }); } catch (e) { console.warn('scenarios', e); }
  // scenario menu: list every scenario in data/scenarios/index.json (playout lists only blackout2003)
  scenarioApi.ready.then(() => {
    const menu = $('scenMenu'), idx = scenCache;
    if (!menu) return;
    for (const id of idx.keys()) if (!menu.querySelector('[data-scenario="' + id + '"]')) {
      const b = document.createElement('button'); b.dataset.scenario = id; b.textContent = idx.get(id).json.title || id; menu.appendChild(b);
    }
  });

  // ---------- Worker 4 map layers ----------
  const halos = safe('halos', () => createHotHalos(viewer, { model: HL.model, flowPolys: HL.flowPolys, groups: HL.groups }));
  safe('planned', () => stylePlannedLayer(viewer, { planned: HL.planned, groups: HL.groups }));
  const circuitsJson = await J('data/circuits.json');
  const circuits = circuitsJson ? (circuitsJson.circuits || circuitsJson) : null;
  HL.circuits = circuits;
  const detail = safe('localdetail', () => createLocalDetail(viewer, { circuits, lines: HL.lines, subs: HL.subs, scenery: HL.scenery, byId: HL.byId, openId: id => HL.openId(id) }));
  const lod = safe('lod', () => createLodCamera(viewer, {
    layers: HL.layers, groups: HL.groups, gens: HL.gens,
    onLevel: level => { if (detail) detail.update(level); if (HL.smallgens) HL.smallgens.refresh(); },
  }));
  if (lod) HL.lod = lod;
  if (detail) { HL.localdetail = detail; let dt = null; viewer.camera.moveEnd.addEventListener(() => { clearTimeout(dt); dt = setTimeout(() => lod && detail.update(lod.level()), 250); }); }
  const small = await createSmallGenerators(viewer, { layers: HL.layers, groups: HL.groups }).catch(e => { console.warn('small generators', e); return null; });
  if (small) HL.smallgens = small;
  // Neighbour OSM lines are already drawn by main.js (groups.neighbour); add only the equivalent buses/branches.
  const nb = safe('neighbours', () => addNeighbours(viewer, { nbLines: { features: [] }, model: undefined, engine: HL.E }));
  if (nb) { HL.neighbours = nb; nb.setVisible(HL.layers.neighbour !== false); }

  // ---------- follow app state ----------
  const afterUpdate = () => {
    stepAlarms(); renderDock();
    if (halos) halos.update(HL.R, HL.E.state.out);
    if (inset) inset.render(HL.R, HL.model);
    if (explorer) explorer.refreshValues();
    paintPane();
    if (nb) nb.update(HL.E);
  };
  const afterApply = () => { if (lod) lod.refresh(true); if (nb) nb.setVisible(HL.layers.neighbour !== false); };
  const origUpdate = HL.update.bind(HL), origApply = HL.apply.bind(HL), origOpen = HL.openId.bind(HL);
  HL.update = (...a) => { const r = origUpdate(...a); safe('afterUpdate', afterUpdate); return r; };
  HL.apply = (...a) => { const r = origApply(...a); safe('afterApply', afterApply); return r; };
  HL.openId = (id, ...a) => { const r = origOpen(id, ...a); safe('pane', () => { if (fp) { fp.classList.remove('hidden'); paintPane(); } }); return r; };
  Object.assign(INT, { alarmState, explorer, inset, lod, detail, halos, nb, small, scenarioApi });
  safe('afterUpdate', afterUpdate); safe('afterApply', afterApply);
  if (fp && fp.dataset.open) paintPane();
  return INT;
}

// Fresh engine with the same inputs as HL.E (plus neighbour equivalents, as tests/scenario.mjs) so scenario replays are isolated.
let engineFactory = null;
async function loadEngineFactory() {
  const { createEngine } = await import('../engine.js');
  engineFactory = (HL, nbr) => createEngine(HL.model, HL.gens, HL.prof, { neighbours: nbr || null });
}

function boot() {
  if (window.HL && window.HL.R !== undefined && window.HL.flowPolys) {
    loadEngineFactory().then(() => integrate(window.HL)).catch(e => console.warn('integrate', e));
    return;
  }
  setTimeout(boot, 150);
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
