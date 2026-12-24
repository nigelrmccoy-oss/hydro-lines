// HL 05: top bar KPIs + DISPATCH EST chip.
const fmt = n => Math.round(+n || 0).toLocaleString('en-CA');
const kpi = (label, value, cls = '', unit = 'MW') =>
  `<div class="kpi"><label>${label}</label><span${cls ? ` class="${cls}"` : ''}>${fmt(value)}${unit ? `<em>${unit}</em>` : ''}</span></div>`;
/** Render Load / Generation / Balance · REST / Disp. headroom / Score into #topkpis. */
export function renderTopbar(el, R, day) {
  if (!el || !R) return;
  const slack = +R.slackMW || 0, head = R.headroom, score = +R.score || 0;
  el.innerHTML =
    kpi('Load (model)', R.load) +
    kpi('Generation', R.gen) +
    kpi('Balance · REST', slack, Math.abs(slack) > 1500 ? 'warn' : '') +
    (head === undefined || head === null ? '' : kpi('Disp. headroom', head, head < 1000 ? 'warn' : '')) +
    kpi('Score', score, score < 60 ? 'bad' : score < 80 ? 'warn' : '', '') +
    (day && day.dispatch === 'auto' ? '<span class="est o" title="dispatch ESTIMATE: unit pattern + auto-balance">DISPATCH EST</span>' : '');
}
export function initTopbar() { return document.getElementById('topkpis'); }
