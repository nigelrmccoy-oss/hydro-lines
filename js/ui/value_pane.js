// HL 13: Explorer value pane (Regedit style). Presentation only: the data each kind shows stays as table(rec) builds it.
// Exports helpers for main.js: regType, valueRow, estBadge, toRegeditHtml, renderValuePane, mountValuePane, bindTripKey.

export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const TYPES = {
  string: 'REG_SZ', str: 'REG_SZ',
  number: 'REG_DWORD', int: 'REG_DWORD', MW: 'REG_DWORD', kV: 'REG_DWORD', km: 'REG_DWORD', pu: 'REG_DWORD', unit: 'REG_DWORD',
  date: 'REG_DATE',
  lonlat: 'REG_GEO',
  url: 'REG_LINK', bus: 'REG_LINK', station: 'REG_LINK',
  tag: 'REG_MULTI_SZ', check: 'REG_MULTI_SZ', grid: 'REG_SZ',
  sim: 'REG_SIM', flow: 'REG_SIM',
};

/** Map a table(rec) type string to a Regedit-style type label. opts.sim marks live engine values. */
export function regType(t, opts = {}) {
  if (opts.sim) return 'REG_SIM';
  if (t == null) return 'REG_SZ';
  const k = String(t);
  if (k.startsWith('REG_')) return k;
  return TYPES[k] || 'REG_SZ';
}

/** EST badge (design colour --est). Replaces the old 'ESTIMATE' text badge; the meaning is unchanged. */
export const estBadge = b => b ? ' <span class="est">EST</span>' : '';

/** 4-cell row: Name | Type | Value | Src. src is optional HTML (e.g. srcLinks output). */
export function valueRow(n, v, t = typeof v, src = '', opts = {}) {
  return '<tr><td>' + esc(n) + '</td><td class="vt">' + esc(regType(t, opts)) + '</td><td>' + v + '</td><td class="vs">' + (src || '') + '</td></tr>';
}

const SRC_RE = /<a [^>]*>\[[^\]]+\]<\/a>|\[[A-Za-z0-9_.:-]+\]/g;

/** Convert faceplate/table(rec) HTML (3-column rows, ESTIMATE badges) into Regedit 4-column rows.
 *  Idempotent: HTML that already has 4-cell rows is returned with only badge normalisation. */
export function toRegeditHtml(html) {
  let out = String(html ?? '').replace(/<span class="est">ESTIMATE<\/span>/g, '<span class="est">EST</span>');
  out = out.replace(/<tr>([\s\S]*?)<\/tr>/g, (m, inner) => {
    if (/colspan=/.test(inner)) return '<tr>' + inner.replace(/colspan="3"/, 'colspan="4"') + '</tr>';
    const cells = [...inner.matchAll(/<td([^>]*)>([\s\S]*?)<\/td>/g)];
    if (cells.length !== 3) return m;
    const name = cells[0][2], t = cells[1][2].trim(), value = cells[2][2];
    const sim = /^flow \(model\)$/i.test(name.trim());
    let src = '', val = value;
    if (/^sources?$/i.test(name.trim())) { src = value; val = ''; }
    else {
      const found = value.match(SRC_RE);
      if (found && /sources/i.test(name)) { src = found.join(' '); }
      else if (found && t === 'url') { src = found.join(' '); }
    }
    return '<tr><td' + cells[0][1] + '>' + name + '</td><td class="vt">' + esc(regType(t, { sim })) + '</td><td' + cells[2][1] + '>' + val + '</td><td class="vs">' + src + '</td></tr>';
  });
  return out;
}

/** Count value rows and EST badges in a container. */
export function countValues(container) {
  if (!container) return { values: 0, est: 0 };
  const rows = [...container.querySelectorAll('tbody tr, table > tr')].filter(tr => !tr.querySelector('[colspan]'));
  return { values: rows.length, est: container.querySelectorAll('.est').length };
}

/**
 * Render the value pane for already-built faceplate HTML.
 * container: #expvals (or #faceplate). Keeps <h3>, #trip (moved into a toolbar) and #fpx working.
 * Returns { values, est }.
 */
export function renderValuePane(container, html, opts = {}) {
  if (!container) return { values: 0, est: 0 };
  const doc = container.ownerDocument;
  container.innerHTML = toRegeditHtml(html);
  // Toolbar: trip/restore button above the table.
  const trip = container.querySelector('#trip');
  let bar = container.querySelector('.vtools');
  if (trip) {
    if (!bar) { bar = doc.createElement('div'); bar.className = 'vtools'; }
    const h3 = container.querySelector('h3');
    if (h3 && h3.nextSibling) container.insertBefore(bar, h3.nextSibling); else container.insertBefore(bar, container.firstChild);
    bar.appendChild(trip);
    trip.classList.add('vtrip'); trip.title = 'Trip/restore corridor (T)';
    if (!/\[T\]/.test(trip.textContent)) trip.textContent = trip.textContent.trim() + ' [T]';
  } else if (bar) bar.remove();
  // Header row Name | Type | Value | Src on every table.
  container.querySelectorAll('table').forEach(tb => {
    if (tb.querySelector('thead')) return;
    const th = doc.createElement('thead');
    th.innerHTML = '<tr class="attrh"><th>Name</th><th>Type</th><th>Value</th><th>Src</th></tr>';
    tb.insertBefore(th, tb.firstChild);
  });
  const c = countValues(container);
  let foot = container.querySelector('.vfoot');
  if (!foot) { foot = doc.createElement('div'); foot.className = 'vfoot foot'; container.appendChild(foot); }
  foot.textContent = c.values + ' values · EST ' + c.est;
  return c;
}

/**
 * Move #faceplate into the explorer value area (#expvals) and give it the pane look.
 * Keeps id="faceplate" so smoke tests still find '#faceplate h3' and '#trip'.
 * Returns the faceplate element (or null).
 */
export function mountValuePane(opts = {}) {
  const doc = opts.doc || (typeof document !== 'undefined' ? document : null);
  if (!doc) return null;
  const fp = opts.faceplate || doc.getElementById('faceplate');
  const expvals = opts.expvals || doc.getElementById('expvals');
  if (!fp) return null;
  if (expvals && fp.parentElement !== expvals) expvals.appendChild(fp);
  fp.classList.add('valuepane');
  fp.classList.remove('hidden'); // retired as a floating panel; it now lives inside the explorer value area
  if (expvals) expvals.classList.add('has-faceplate');
  return fp;
}

/** T key helper: click #trip if present. Returns true when clicked. */
export function clickTrip(doc = (typeof document !== 'undefined' ? document : null)) {
  const t = doc && doc.getElementById('trip');
  if (!t) return false;
  t.click();
  return true;
}
