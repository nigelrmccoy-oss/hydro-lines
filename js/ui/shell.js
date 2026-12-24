// HL UI shell bootstrap: wires the UI modules (HL 03/05/06/07/12/16/17/19/31/36) to the running app
// through window.HL, so js/main.js does not need to change. Loaded from index.html after js/main.js.
// Integration may instead call the exported init/update hooks from js/main.js; init is idempotent.
import { PALETTE, rampColor } from '../palette.js';
import { installKeys, bindKey, toggleKeySheet, keys } from './keys.js';
import { renderTopbar } from './topbar.js';
import { initLayerRail, syncLayerRail, bindLayerKeys, applyFlowMode } from './layer_rail.js';
import { updateRightcol } from './rightcol.js';
import { initAddressBar, buildPathIndex, focusFilter, copyDeepLink } from './addressbar.js';
import { renderTimeline, plannedYears, plannedVisible, isdYear } from './timeline.js';
import { initLive, updateLive } from './live.js';
import { initScenarios } from './playout.js';

const $ = id => document.getElementById(id);
const dayOf = HL => (HL.prof.days.find(d => d.id === HL.E.state.day)) || (HL.E.days && HL.E.days[HL.E.state.day]) || null;

export const UI = { ready: false };

export function initUIShell(HL = window.HL) {
  if (!HL || UI.ready) return UI;
  UI.ready = true;
  const LBL = {}; // labels are read from button titles when needed

  // ---- HL 02 p3: palette in the DOM-rendered legend (main.js still owns the Cesium colours until integrated)
  try {
    const leg = $('mapLegend');
    if (leg) {
      leg.innerHTML = leg.innerHTML
        .replace(/#ff3b3b/gi, PALETTE.kv[500]).replace(/#ff9f1a/gi, PALETTE.kv[345]).replace(/#ffd400/gi, PALETTE.kv[230]).replace(/#3fd0ff/gi, PALETTE.kv[115])
        .replace(/&lt;70%/, '&lt;80%').replace(/70-100%|70-90%|70–90%/, '80-90%').replace(/&gt;90%/, '&gt;100%');
      // normalise the flow legend swatches to the design ramp
      const flow = [...leg.querySelectorAll('i')].slice(4, 7);
      [rampColor(0.5), rampColor(0.85), rampColor(1.05)].forEach((c, i) => flow[i] && (flow[i].style.background = c));
    }
  } catch (e) { console.warn('palette legend', e); }

  // ---- dock tabs
  document.querySelectorAll('#dock .dtabs [data-dock]').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('#dock .dtabs [data-dock]').forEach(x => x.classList.toggle('on', x === b));
    document.querySelectorAll('#dock [data-dockbody]').forEach(x => { x.hidden = x.dataset.dockbody !== b.dataset.dock; });
  }));

  // ---- HL 07 layer rail
  initLayerRail(HL, LBL);

  // ---- HL 19 history strip: year max 2036, planned visibility by year
  const yearEl = $('year'); if (yearEl) yearEl.max = '2036';
  const plannedEnts = (HL.groups && HL.groups.planned) || [];
  const plannedIsd = plannedEnts.map(e => (e.hl && e.hl.p && e.hl.p.isd) ?? null);
  const tlsvg = $('tlsvg');
  const setYear = y => {
    y = Math.min(2036, Math.max(1920, Math.round(y)));
    if (yearEl) yearEl.value = y;
    yearEl && yearEl.dispatchEvent(new Event('input'));
  };
  const refreshHistory = () => {
    const y = +(yearEl ? yearEl.value : 2026);
    plannedEnts.forEach((e, i) => { e.show = !!HL.layers.planned && plannedVisible(plannedIsd[i], y); });
    if (tlsvg) renderTimeline(tlsvg, (HL.hist && HL.hist.events) || [], plannedYears(HL.planned), y, setYear);
  };

  // ---- HL 12 address bar
  const reg = HL.reg && (HL.reg.entities || HL.reg);
  const addr = initAddressBar({ pathIndex: buildPathIndex(reg), byId: HL.byId, openId: id => HL.openId(id) });
  UI.addressbar = addr;

  // ---- HL 31 live
  const live = initLive({ E: HL.E, update: (...a) => HL.update(...a) });

  // ---- wrap update/apply/openId so panels follow the app state
  const origUpdate = HL.update.bind(HL), origApply = HL.apply.bind(HL), origOpen = HL.openId.bind(HL);
  const refreshPanels = () => {
    const R = HL.R, day = dayOf(HL);
    try { renderTopbar($('topkpis'), R, day); } catch (e) { console.warn('topbar', e); }
    try { updateRightcol({ R, E: HL.E, model: HL.model, day, hour: HL.E.state.hour, onOpen: id => HL.openId(id) }); } catch (e) { console.warn('rightcol', e); }
    try { updateLive(HL.E); } catch (e) { }
  };
  HL.update = (...a) => { const r = origUpdate(...a); refreshPanels(); return r; };
  HL.apply = (...a) => { const r = origApply(...a); syncLayerRail(HL); refreshHistory(); return r; };
  HL.openId = (id, ...a) => { const r = origOpen(id, ...a); addr.setSelection(id); return r; };
  UI.refreshPanels = refreshPanels; UI.refreshHistory = refreshHistory;

  // ---- HL 06 keyboard map
  installKeys();
  const hourStep = d => { const h = ((HL.E.state.hour - 1 + d + 24) % 24) + 1; HL.E.setDay(HL.E.state.day, h); HL.update(); };
  const yearStep = d => setYear(+(yearEl ? yearEl.value : 2026) + d);
  bindKey(' ', 'Play / pause the hour loop', () => $('play') && $('play').click());
  bindKey(',', 'Previous hour', () => hourStep(-1));
  bindKey('.', 'Next hour', () => hourStep(1));
  bindKey('<', 'Previous history year', () => yearStep(-1));
  bindKey('>', 'Next history year', () => yearStep(1));
  bindKey('\\', 'Collapse / expand all panels', () => document.body.classList.toggle('collapse-all'));
  bindKey('?', 'Show / hide this key sheet', () => toggleKeySheet());
  bindKey('Escape', 'Close key sheet / faceplate / scenario', () => {
    toggleKeySheet(false);
    const fp = $('faceplate'); if (fp && !fp.classList.contains('hidden')) { const x = $('fpx'); x ? x.click() : fp.classList.add('hidden'); }
  });
  bindKey('r', 'Show / hide the right column', () => $('right') && $('right').classList.toggle('collapsed'));
  bindKey('/', 'Focus the explorer filter', () => focusFilter());
  bindKey('Ctrl+l', 'Copy deep link', () => copyDeepLink());
  bindLayerKeys(HL, LBL);
  HL.keys = keys;

  // ---- HL 36 scenarios
  initScenarios({ scenario: HL.scenario });

  refreshPanels(); syncLayerRail(HL); refreshHistory();
  const op = new URLSearchParams(location.hash.slice(1)).get('open'); if (op) addr.setSelection(op);
  window.addEventListener('resize', () => refreshHistory());
  return UI;
}

function boot() {
  if (window.HL && window.HL.R !== undefined) { try { initUIShell(window.HL); } catch (e) { console.warn('ui shell', e); } return; }
  setTimeout(boot, 150);
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
