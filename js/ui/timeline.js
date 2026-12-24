// HL 19: history strip (timeline under the dock).
export const TL_MIN = 1920, TL_MAX = 2036, TL_NOW = 2026;
export const EVENT_COLOR = {
  plant_build: '#2fb6ff', line_build: '#e0483e', retirement: '#9aa6b2', refurb: '#c66bff',
  event: '#ff2d3a', policy: '#9ee34a', conversion: '#a3846a', snapshot: '#4ec9ff',
};
const FIXED = [[1922, 'Beck I'], [1971, 'Pickering A'], [2003, 'Blackout'], [2014, 'Coal out 05–14'], [2030, 'Planned']];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** First 4-digit year in a planned in-service value like '2030' or 'Q4 2026'. */
export function isdYear(v) { const m = /(\d{4})/.exec(String(v ?? '')); return m ? +m[1] : null; }
/** HL 19: planned items visible when isdYear <= y, or always at/after "now" (2026). */
export function plannedVisible(isd, y) { const iy = isdYear(isd); return y >= TL_NOW || (iy !== null && iy <= y); }
export function plannedYears(planned) {
  const feats = (planned && planned.features) || [];
  return feats.map(f => isdYear(f.properties && f.properties.isd)).filter(y => y !== null);
}

/**
 * renderTimeline(svgEl, events, plannedYears, year, onYear)
 * x-scale 1920..2036; click/drag -> onYear(y); hover a tick shows its title.
 */
export function renderTimeline(svgEl, events, plannedYrs, year, onYear) {
  if (!svgEl) return;
  const W = Math.max(200, svgEl.clientWidth || svgEl.getBoundingClientRect().width || 800), H = 38;
  const L = 46, Rr = 8, top = 17, bot = 27;
  const X = y => L + (Math.min(Math.max(y, TL_MIN), TL_MAX) - TL_MIN) / (TL_MAX - TL_MIN) * (W - L - Rr);
  const Y = x => Math.round(TL_MIN + (x - L) / (W - L - Rr) * (TL_MAX - TL_MIN));
  let s = `<rect x="0" y="0" width="${W}" height="${H}" fill="transparent"/>`;
  s += `<line x1="${X(TL_MIN)}" y1="${bot}" x2="${X(TL_NOW)}" y2="${bot}" stroke="#6b7783" stroke-width="2"/>`;
  s += `<line x1="${X(TL_NOW)}" y1="${bot}" x2="${X(TL_MAX)}" y2="${bot}" stroke="#ffb84d" stroke-width="2" stroke-dasharray="4,3"/>`;
  for (let d = TL_MIN; d <= TL_MAX; d += 10) s += `<line x1="${X(d)}" y1="${bot - 3}" x2="${X(d)}" y2="${bot + 3}" stroke="#4d5a66"/><text x="${X(d)}" y="${H - 1}" text-anchor="middle">${d}</text>`;
  for (const ev of events || []) {
    const y = +ev.year; if (!isFinite(y)) continue;
    s += `<line class="tick" x1="${X(y).toFixed(1)}" y1="${top}" x2="${X(y).toFixed(1)}" y2="${bot - 1}" stroke="${EVENT_COLOR[ev.type] || '#9aa6b2'}"><title>${esc(ev.date || y)} · ${esc(ev.title)}${ev.est ? ' (ESTIMATE)' : ''}</title></line>`;
  }
  for (const y of plannedYrs || []) s += `<line class="tick" x1="${X(y).toFixed(1)}" y1="${top}" x2="${X(y).toFixed(1)}" y2="${bot - 1}" stroke="#ffb84d" stroke-dasharray="2,1"><title>Planned in service ${y}</title></line>`;
  for (const [y, lab] of FIXED) s += `<text x="${X(y).toFixed(1)}" y="9" text-anchor="middle" fill="#9fb0bf">${esc(lab)}</text>`;
  const hx = X(+year || TL_NOW);
  s += `<path d="M${(hx - 5).toFixed(1)},${top - 4} L${(hx + 5).toFixed(1)},${top - 4} L${hx.toFixed(1)},${top + 2} Z" fill="#4ec9ff"/><line x1="${hx.toFixed(1)}" y1="${top}" x2="${hx.toFixed(1)}" y2="${bot + 2}" stroke="#4ec9ff" stroke-width="2"/>`;
  svgEl.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svgEl.setAttribute('preserveAspectRatio', 'none');
  svgEl.innerHTML = s;
  if (typeof onYear === 'function' && !svgEl.dataset.hlBound) {
    svgEl.dataset.hlBound = '1';
    let drag = false;
    const pick = e => {
      const r = svgEl.getBoundingClientRect();
      const vx = (e.clientX - r.left) / (r.width || 1) * W;
      const y = Math.min(TL_MAX, Math.max(TL_MIN, Y(vx)));
      svgEl._hlOnYear && svgEl._hlOnYear(y);
    };
    svgEl.addEventListener('pointerdown', e => { drag = true; svgEl.setPointerCapture && svgEl.setPointerCapture(e.pointerId); pick(e); });
    svgEl.addEventListener('pointermove', e => { if (drag) pick(e); });
    svgEl.addEventListener('pointerup', () => { drag = false; });
    svgEl.addEventListener('pointercancel', () => { drag = false; });
  }
  if (typeof onYear === 'function') svgEl._hlOnYear = onYear;
}
