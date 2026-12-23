// HL 21a: one-line inset. Small SVG schematic (238x188) inside #oneline of a region's model buses/branches with live MW and %.
// No second Cesium viewer. Cycle order (main.js, key L): KW -> GTA -> Niagara -> off.
import { PALETTE, rampColor } from '../palette.js';

export const INSET_KEY = 'hl.inset';
export const INSET_CYCLE = ['KW', 'GTA', 'Niagara', null];

export const REGIONS = {
  KW: { title: 'KW / CAMBRIDGE / GUELPH', buses: { MIDDLEPORT: [180, 160], PRESTON: [150, 108], DETWEILER: [86, 96], SCHEIFELE: [70, 42], ORANGEVILLE: [160, 22], BUCHANAN: [22, 150] }, planned: true },
  GTA: { title: 'GTA', buses: { MILTON: [40, 120], TRAFALGAR: [60, 165], CLAIREVILLE: [100, 70], RICHVIEW: [130, 120], CHERRYWOOD: [190, 60], PICKERING: [215, 95], ESSA: [100, 15], BOWMANVILLE: [225, 140] } },
  Niagara: { title: 'NIAGARA', buses: { BECK: [190, 150], MIDDLEPORT: [40, 60], BURLINGTON: [110, 40], NANTICOKE: [30, 150], TRAFALGAR: [150, 15] } },
};

const ALIAS = { kw: 'KW', gta: 'GTA', niagara: 'Niagara', niag: 'Niagara' };
/** Normalise a region name ('kw', 'KW', 'Niagara', null/'off') -> canonical key or null. */
export function normRegion(name) {
  if (name == null || name === '' || String(name).toLowerCase() === 'off') return null;
  const k = ALIAS[String(name).toLowerCase()];
  return k || null;
}
/** Next region in the L cycle: KW -> GTA -> Niagara -> off(null) -> KW. */
export function nextRegion(cur) {
  const c = normRegion(cur), i = INSET_CYCLE.indexOf(c);
  return INSET_CYCLE[(i + 1) % INSET_CYCLE.length];
}

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const shortName = s => String(s ?? '').replace(/\s*\(.*$/, '');
const kvColor = kv => PALETTE.kv[kv >= 500 ? 500 : kv >= 345 ? 345 : kv >= 230 ? 230 : 115] || '#8a96a2';

/** Pure: SVG markup for a region given live R and model. */
export function insetSvg(regionName, R, model) {
  const region = REGIONS[normRegion(regionName)];
  if (!region || !model) return '';
  const pos = region.buses, inR = id => Object.prototype.hasOwnProperty.call(pos, id);
  const buses = new Map((model.buses || []).map(b => [b.id, b]));
  const flows = R?.flows || {}, loading = R?.loading || {};
  let g = '';
  const placed = []; // label boxes already placed: [x0, y0, x1, y1]
  const boxOf = (x, y, text, anchor, size) => { const w = String(text).length * size * 0.62; const x0 = anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w : x; return [x0, y - size, x0 + w, y + 2]; };
  const hits = bx => placed.some(o => bx[0] < o[2] && bx[2] > o[0] && bx[1] < o[3] && bx[3] > o[1]);
  const busLabels = [];
  for (const id of Object.keys(pos)) {
    const [x, y] = pos[id], b = buses.get(id), up = y > 170;
    busLabels.push({ id, x, y, b, up });
    placed.push(boxOf(x, y + (up ? -7 : 13), shortName(id), 'middle', 8));
    if (b && b.osm_name) placed.push(boxOf(x, up ? y - 15 : y + 21, b.osm_name, 'middle', 6.5));
  }
  for (const br of model.branches || []) {
    const aIn = inR(br.a), bIn = inR(br.b);
    if (!aIn && !bIn) continue;
    const l = loading[br.id], f = flows[br.id];
    const stroke = l != null && l >= 0.8 ? rampColor(l) : kvColor(br.kv);
    const label = (f != null ? Math.round(Math.abs(f)) + ' MW' : '— MW') + (l != null ? ' ' + Math.round(l * 100) + '%' : '');
    const refs = Array.isArray(br.osm_refs) && br.osm_refs.length ? ' · OSM ' + br.osm_refs.join(';') : '';
    const tip = '<title>' + esc(br.id + ' · ' + br.kv + ' kV' + refs + (br.limit_est ? ' · EST limit' : '')) + '</title>';
    if (aIn && bIn) {
      const [x1, y1] = pos[br.a], [x2, y2] = pos[br.b], mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
      // label offset perpendicular to the branch, pushed away from the region's centre, so it clears bus labels
      let nx = -(y2 - y1), ny = x2 - x1; const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
      if (nx * (mx - 119) + ny * (my - 94) < 0) { nx = -nx; ny = -ny; }
      let lx = mx, ly = my, best = null;
      for (const [side, dist] of [[1, 9], [-1, 9], [1, 17], [-1, 17], [1, 25], [-1, 25]]) {
        const cx = Math.max(22, Math.min(216, mx + nx * side * dist)), cy = Math.max(8, Math.min(184, my + ny * side * dist + 3));
        if (!hits(boxOf(cx, cy, label, 'middle', 8))) { best = [cx, cy]; break; }
        if (!best) best = [cx, cy];
      }
      [lx, ly] = best; placed.push(boxOf(lx, ly, label, 'middle', 8));
      g += '<g class="ibr" data-br="' + esc(br.id) + '">' + tip +
        '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" stroke="' + stroke + '" stroke-width="' + (br.kv >= 500 ? 3 : 2) + '"/>' +
        '<line class="hit" x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" stroke="transparent" stroke-width="9"/>' +
        '<text class="ilbl" x="' + lx.toFixed(1) + '" y="' + ly.toFixed(1) + '" text-anchor="middle" fill="' + stroke + '">' + esc(label) + '</text></g>';
    } else {
      // one end outside the region: dashed exit stub
      const inId = aIn ? br.a : br.b, outId = aIn ? br.b : br.a;
      const [x, y] = pos[inId];
      const dx = x < 119 ? -1 : 1, dy = y < 94 ? -0.6 : 0.6;
      const ex = Math.max(4, Math.min(234, x + dx * 26)), ey = Math.max(8, Math.min(184, y + dy * 18));
      g += '<g class="ibr exit" data-br="' + esc(br.id) + '">' + tip +
        '<line x1="' + x + '" y1="' + y + '" x2="' + ex + '" y2="' + ey + '" stroke="' + stroke + '" stroke-width="1.5" stroke-dasharray="4 3"/>' +
        '<text class="iexit" x="' + ex + '" y="' + (ey + (dy < 0 ? -2 : 8)) + '" text-anchor="' + (dx < 0 ? 'start' : 'end') + '">→ ' + esc(shortName(outId)) + '</text></g>';
    }
  }
  if (region.planned && pos.PRESTON) {
    const [px, py] = pos.PRESTON, wx = px + 34, wy = py + 8;
    g += '<g class="iplan"><title>Wellington TS (planned 500/230 kV, 230 kV to Preston)</title>' +
      '<line x1="' + px + '" y1="' + py + '" x2="' + wx + '" y2="' + wy + '" stroke="' + PALETTE.planned + '" stroke-width="1.5" stroke-dasharray="4 3"/>' +
      '<rect x="' + (wx - 4) + '" y="' + (wy - 4) + '" width="8" height="8" fill="none" stroke="' + PALETTE.planned + '"/>' +
      '<text class="iplanlbl" x="' + (wx - 6) + '" y="' + (wy + 15) + '" text-anchor="end" fill="' + PALETTE.planned + '">Wellington TS (plan)</text></g>';
  }
  for (const { id, x, y, b, up } of busLabels) {
    g += '<g class="ibus" data-bus="' + esc(id) + '"><title>' + esc((b?.name || id) + (b?.osm_name ? ' · ' + b.osm_name : '')) + '</title>' +
      '<rect x="' + (x - 7) + '" y="' + (y - 3) + '" width="14" height="6" fill="#d7dee6" stroke="#000" stroke-width="0.7"/>' +
      '<text class="ibuslbl" x="' + x + '" y="' + (y + (up ? -7 : 13)) + '" text-anchor="middle">' + esc(shortName(id)) + '</text>' +
      (b?.osm_name ? '<text class="iosm" x="' + x + '" y="' + (up ? y - 15 : y + 21) + '" text-anchor="middle">' + esc(b.osm_name) + '</text>' : '') + '</g>';
  }
  return g;
}

/**
 * createInset(el) where el is #oneline. -> { setRegion(name|null), render(R, model), getRegion(), cycle() }
 * setRegion(null) hides el. Clicks on a branch call window.HL.openId('br:' + id) when that exists.
 */
export function createInset(el, opts = {}) {
  if (!el) return { setRegion() {}, render() {}, getRegion: () => null, cycle: () => null };
  const doc = el.ownerDocument;
  el.classList.add('oneline');
  el.innerHTML = '<div class="ih"><span class="iht"></span><span class="ihk">[L] cycle</span></div><svg width="238" height="188" viewBox="0 0 238 188" aria-label="One-line inset"></svg><div class="ifoot" hidden></div>';
  const title = el.querySelector('.iht'), svg = el.querySelector('svg');
  let region = null, last = { R: null, model: null };

  function setRegion(name) {
    region = normRegion(name);
    el.style.display = region ? '' : 'none';
    el.dataset.region = region || 'off';
    title.textContent = region ? '⌖ ONE-LINE · ' + REGIONS[region].title : '';
    if (region && last.model) svg.innerHTML = insetSvg(region, last.R, last.model); else if (!region) svg.innerHTML = '';
  }
  function render(R, model) {
    last = { R, model };
    if (!region) return;
    svg.innerHTML = insetSvg(region, R, model);
  }
  function cycle() { setRegion(nextRegion(region)); return region; }
  svg.addEventListener('click', ev => {
    const gEl = ev.target.closest('[data-br]');
    if (!gEl) return;
    const HL = (typeof window !== 'undefined' && window.HL) || opts.HL;
    if (HL && typeof HL.openId === 'function') HL.openId('br:' + gEl.dataset.br);
  });
  setRegion(opts.region ?? null);
  return { setRegion, render, getRegion: () => region, cycle, el };
}
