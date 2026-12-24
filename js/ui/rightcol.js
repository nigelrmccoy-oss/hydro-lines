// HL 16 + HL 17: right column. Balance (REST slack + 24 h demand sparkline), Supply mix,
// Interfaces, Interties, Line loading.
import { PALETTE, rampColor } from '../palette.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const fmtMW = n => Math.round(+n || 0).toLocaleString('en-CA');
const sh = (title, note = '', extra = '') => `<div class="sh"><b>${esc(title)}</b>${extra}<span class="r">${esc(note)}</span></div>`;
const FUEL_LABEL = { NUCLEAR: 'Nuclear', HYDRO: 'Hydro', GAS: 'Gas', WIND: 'Wind', SOLAR: 'Solar', OTHER: 'Storage/oth', BIOFUEL: 'Biofuel' };

/** HL 16: Balance section: centred REST slack bar (±1,500 MW) + 24 h Ontario demand sparkline. */
export function renderBalance(el, R, day, hour) {
  if (!el || !R) return;
  const slack = +R.slackMW || 0, cap = 1500;
  const w = Math.min(Math.abs(slack) / cap, 1) * 50; // % of width, max half
  const col = Math.abs(slack) > cap ? PALETTE.alarm[2] : PALETTE.ok || '#38d07a';
  const bar = slack < 0
    ? `<i style="right:50%;width:${w}%;background:${col}"></i>`
    : `<i style="left:50%;width:${w}%;background:${col}"></i>`;
  const dem = Array.isArray(day && day.ontario_demand_h) ? day.ontario_demand_h.map(Number) : [];
  let spark = '', label = '';
  if (dem.length > 1) {
    const W = 284, H = 46, pad = 3;
    const lo = Math.min(...dem), hi = Math.max(...dem), rng = hi - lo || 1;
    const x = i => (i / (dem.length - 1)) * W;
    const y = v => H - pad - ((v - lo) / rng) * (H - 2 * pad);
    const d = dem.map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(v).toFixed(1)).join(' ');
    const hi_ = Math.min(Math.max(+hour || 1, 1), dem.length) - 1;
    spark = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img"><title>Ontario demand (IESO) 24 h</title>` +
      `<path d="${d}" stroke="${PALETTE.select}" stroke-width="1.2" fill="none" vector-effect="non-scaling-stroke"/>` +
      `<line x1="${x(hi_).toFixed(1)}" y1="0" x2="${x(hi_).toFixed(1)}" y2="${H}" stroke="${PALETTE.select}" stroke-width="1.5" vector-effect="non-scaling-stroke"/></svg>`;
    label = `<div class="sparkline-label">h${hi_ + 1} ${fmtMW(dem[hi_])} MW</div>`;
  }
  el.innerHTML = sh('Balance', 'REST slack · ±1,500 MW') +
    `<div class="sb"><div class="slack-wrap" title="REST slack ${fmtMW(slack)} MW">${bar}</div>` +
    `<div class="slack-val">${slack > 0 ? '+' : ''}${fmtMW(slack)} MW</div>` +
    (spark ? `<div class="spark-title">Ontario demand (IESO) 24 h</div><div class="sparkline-container">${spark}${label}</div>` : '') +
    '</div>';
}

/** HL 16: Supply mix: MW and % by fuel, sorted by MW desc. */
export function renderMix(el, R, day) {
  if (!el || !R) return;
  const mix = R.mix || {};
  const rows = Object.entries(mix).map(([fuel, mw]) => ({ fuel, mw: +mw || 0 })).sort((a, b) => b.mw - a.mw);
  const total = rows.reduce((s, r) => s + Math.max(0, r.mw), 0) || +R.gen || 1;
  const max = Math.max(1, ...rows.map(r => r.mw));
  el.innerHTML = sh('Supply mix', 'src ieso_gen', day && day.dispatch === 'auto' ? '<span class="est" title="dispatch ESTIMATE">EST</span>' : '') +
    '<div class="sb mix-table">' + rows.map(({ fuel, mw }) =>
      `<div class="row mix-row"><span class="n mix-label">${esc(FUEL_LABEL[fuel] || fuel)}</span>` +
      `<span class="b mix-bar"><i style="width:${(Math.max(0, mw) / max * 100).toFixed(1)}%;background:${PALETTE.fuel[fuel] || '#fff'}"></i></span>` +
      `<span class="v mix-mw">${fmtMW(mw)}</span><span class="p mix-pct">${(mw / total * 100).toFixed(1)}%</span></div>`).join('') +
    '</div>';
}

/** HL 17: Interfaces: ID [E] | bar | flow/ttc | %. */
export function renderInterfaces(el, R, model) {
  if (!el || !R) return;
  const defs = Object.fromEntries(((model && model.interfaces) || []).map(I => [I.id, I]));
  const rows = (R.interfaces || []).map(I => {
    const def = defs[I.id] || {};
    const l = I.loading ?? (I.ttc ? Math.abs(I.flow) / I.ttc : 0);
    const tip = [I.name || def.name || I.id, def.ieso_limit_mw ? `IESO op. limit ${fmtMW(def.ieso_limit_mw)} MW${def.ieso_limit_date ? ` (${def.ieso_limit_date})` : ''}` : ''].filter(Boolean).join(' · ');
    return `<div class="row" title="${esc(tip)}"><span class="n">${esc(I.id)}${def.est_membership ? '<span class="ebadge" title="interface membership ESTIMATE">E</span>' : ''}</span>` +
      `<span class="b"><i style="width:${Math.min(l, 1) * 100}%;background:${rampColor(l)}"></i></span>` +
      `<span class="v">${fmtMW(I.flow)}/${fmtMW(I.ttc)}</span><span class="p" style="color:${rampColor(l)}">${Math.round(l * 100)}%</span>` +
      (I.id === 'FETT' && def.tuned !== true ? '<span class="lowchip" title="model FETT below typical; see prompt 23">LOW?</span>' : '') + '</div>';
  }).join('');
  el.innerHTML = sh('Interfaces', 'flow / TTC · APO 2025') + `<div class="sb">${rows}</div>`;
}

/** HL 17: Interties: Michigan / New York centred bars (import left cyan, export right green) + Other read-only.
 *  The existing #mi / #ny sliders stay in #rc-ties (moved there by the layout shell); this only draws the bars above them. */
export function renderTies(el, R, E, day) {
  if (!el || !R) return;
  let bars = el.querySelector('.ties-bars');
  if (!bars) { bars = document.createElement('div'); bars.className = 'ties-bars'; el.insertBefore(bars, el.firstChild); }
  const st = (E && E.state && E.state.export) || {};
  const mi = R.exportMI ?? st.MICHIGAN ?? 0, ny = R.exportNY ?? st['NEW-YORK'] ?? 0, oth = R.otherExport ?? 0;
  const lim = { MI: [1650, 2000], NY: [1835, 2400], OTH: [2000, 2000] };
  const tie = (name, v, [imp, exp], ro = false) => {
    const w = Math.min(Math.abs(v) / (v < 0 ? imp : exp), 1) * 50;
    const fill = v < 0 ? `<i style="right:50%;width:${w}%;background:${PALETTE.select}"></i>` : `<i style="left:50%;width:${w}%;background:${PALETTE.ok || '#38d07a'}"></i>`;
    return `<div class="row ctr${ro ? ' ro' : ''}"><span class="n">${name}</span><span class="b">${fill}</span><span class="v">${v < 0 ? 'imp' : 'exp'} ${fmtMW(Math.abs(v))}</span></div>`;
  };
  const auto = day && day.dispatch === 'auto';
  bars.innerHTML = sh('Interties', '+ export / − import') + '<div class="sb">' +
    tie('Michigan', mi, lim.MI) + tie('New York', ny, lim.NY) + tie('Other (QC/MB/MN)', oth, lim.OTH, true) + '</div>' +
    (auto ? '<div class="tie-note">auto days carry no intertie schedule (0 MW)</div>' : '');
}

/** HL 17: Line loading: top 7 branches by loading. Click row -> onOpen('br:'+id). */
export function renderLoading(el, R, model, onOpen) {
  if (!el || !R) return;
  const brs = ((model && model.branches) || []).map(b => ({ b, l: +(R.loading || {})[b.id] || 0 })).sort((a, c) => c.l - a.l).slice(0, 7);
  el.innerHTML = sh('Line loading', 'top 7 · model') + '<div class="sb">' + brs.map(({ b, l }) =>
    `<div class="row clickable" data-br="${esc(b.id)}" title="Open ${esc(b.id)}"><span class="n">${esc(b.id)}</span>` +
    `<span class="kvc" style="border-color:${PALETTE.kv[b.kv] || '#ccc'}">${esc(b.kv)}</span>` +
    `<span class="b"><i style="width:${Math.min(l, 1) * 100}%;background:${rampColor(l)}"></i></span>` +
    `<span class="p" style="color:${rampColor(l)}">${Math.round(l * 100)}%</span></div>`).join('') + '</div>';
  el.querySelector('.sb').onclick = e => {
    const row = e.target.closest('[data-br]'); if (!row) return;
    const id = 'br:' + row.dataset.br;
    if (typeof onOpen === 'function') onOpen(id); else if (window.HL && window.HL.openId) window.HL.openId(id);
  };
}

/** Convenience: render every right-column section. ctx = { R, E, model, day, hour, onOpen }. */
export function updateRightcol(ctx) {
  const { R, E, model, day, hour, onOpen } = ctx || {};
  const $ = id => document.getElementById(id);
  renderBalance($('rc-balance'), R, day, hour ?? (E && E.state.hour));
  renderMix($('rc-mix'), R, day);
  renderInterfaces($('rc-interfaces'), R, model);
  renderTies($('rc-ties'), R, E, day);
  renderLoading($('rc-loading'), R, model, onOpen);
}
export function initRightcol() { return document.getElementById('right'); }
