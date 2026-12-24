// HL 07: vertical layer rail (icons + swatch + hotkey) with hotkeys; Voltage vs Flow mode.
import { PALETTE } from '../palette.js';
import { bindKey } from './keys.js';

export const RAIL = {
  kv500: ['500', '1'], kv345: ['345', '2'], kv230: ['230', '3'], kv115: ['115', '4'],
  subs: ['SUBS', 'S'], plants: ['GEN', 'G'], flows: ['FLOW', 'F'], planned: ['PLAN', 'P'], history: ['HIST', 'H'],
  neighbour: ['NBR', 'N'],
};
export function swatchFor(k) {
  const m = /^kv(\d+)$/.exec(k); if (m) return PALETTE.kv[m[1]] || '#ccc';
  return { subs: '#d7dee6', plants: PALETTE.fuel.NUCLEAR, flows: PALETTE.alarm.ev, planned: PALETTE.planned, history: '#ffd700', neighbour: PALETTE.out }[k] || '#ccc';
}
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/** Render rail buttons into #layers. Keeps the smoke-test selector #layers button[data-l=<key>]. */
export function renderLayerRail(nav, layers, LBL = {}) {
  nav = nav || document.getElementById('layers'); if (!nav) return;
  const keys = Object.keys(layers || {});
  nav.innerHTML = keys.map(k => {
    const [lab, key] = RAIL[k] || [String(LBL[k] || k).slice(0, 4).toUpperCase(), ''];
    return `<button data-l="${esc(k)}" class="ri${layers[k] ? ' on' : ''}" title="${esc(LBL[k] || k)}${key ? ` (${key})` : ''}"><i class="sw" style="background:${swatchFor(k)}"></i>${esc(lab)}<span class="key">${esc(key)}</span></button>`;
  }).join('');
}
/** Toggle a layer exactly like clicking its rail button (delegated handler in main.js), then refresh rail state. */
export function toggleLayer(k, HL = window.HL) {
  const b = document.querySelector(`#layers button[data-l="${k}"]`);
  if (b) b.click();
  else if (HL && HL.layers) { HL.layers[k] = !HL.layers[k]; HL.apply && HL.apply(); }
  syncLayerRail(HL);
}
/** Flow mode: hide the OSM voltage groups (kv500/345/230/115) so only loading colours read; restore otherwise. */
export function applyFlowMode(HL = window.HL) {
  if (!HL || !HL.layers || !HL.groups) return;
  const flow = !!HL.layers.flows;
  for (const k of ['kv500', 'kv345', 'kv230', 'kv115']) for (const o of HL.groups[k] || []) o.show = !!HL.layers[k] && !flow;
  document.getElementById('layers')?.classList.toggle('flowmode', flow);
}
export function syncLayerRail(HL = window.HL) {
  if (!HL || !HL.layers) return;
  document.querySelectorAll('#layers button[data-l]').forEach(b => {
    b.classList.toggle('on', !!HL.layers[b.dataset.l]);
    b.classList.add('ri');
  });
  applyFlowMode(HL);
}
/** Bind 1..4, s, g, f, p, h (+ n for neighbour grids) to the same toggle as the click. */
export function bindLayerKeys(HL = window.HL, LBL = {}) {
  for (const [k, [lab, key]] of Object.entries(RAIL)) {
    if (!key || (HL && HL.layers && !(k in HL.layers))) continue;
    bindKey(key.toLowerCase(), `Toggle ${LBL[k] || k} layer`, () => toggleLayer(k, HL));
  }
}
export function initLayerRail(HL = window.HL, LBL = {}) {
  renderLayerRail(document.getElementById('layers'), HL.layers, LBL);
  syncLayerRail(HL);
}
