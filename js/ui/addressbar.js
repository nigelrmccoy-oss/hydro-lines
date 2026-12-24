// HL 12: explorer address bar (#addr) + filter (#expfilter) + Ctrl+L deep-link copy.
// Lives in its own module so the explorer worker's js/ui/explorer.js stays untouched; it mounts the
// two inputs into the explorer header (creating #addrbar if the layout shell's markup was replaced).

let toastTimer = null;
export function toast(msg, ms = 2200) {
  let t = document.getElementById('toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; document.body.appendChild(t); }
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}

/** Build { toId, toPath } from registry entities if the tree module (HL 08) is not available.
 *  entities: array of { id, path:[...] } or an object id -> path. Paths are backslash-joined and prefixed HKONT\. */
export function buildPathIndex(entities) {
  const toId = new Map(), toPath = new Map();
  const list = Array.isArray(entities) ? entities : entities && typeof entities === 'object' ? Object.entries(entities).map(([id, v]) => ({ id, path: Array.isArray(v) ? v : v && v.path })) : [];
  for (const e of list) {
    if (!e || !e.id || !Array.isArray(e.path)) continue;
    const p = e.path.join('\\');
    const full = p.startsWith('HKONT\\') ? p : 'HKONT\\' + p;
    toPath.set(e.id, full);
    toId.set(full.replace(/^HKONT\\/, ''), e.id);
    toId.set(full, e.id);
  }
  return { toId, toPath };
}

function ensureInputs() {
  const exp = document.getElementById('exp');
  let addr = document.getElementById('addr'), filter = document.getElementById('expfilter');
  if (addr && filter) return { addr, filter };
  if (!exp) return { addr, filter };
  let bar = document.getElementById('addrbar');
  if (!bar) { bar = document.createElement('div'); bar.id = 'addrbar'; bar.className = 'addr'; exp.insertBefore(bar, exp.querySelector('#exptree') || null); }
  if (!addr) { addr = document.createElement('input'); addr.id = 'addr'; addr.spellcheck = false; addr.autocomplete = 'off'; addr.placeholder = 'HKONT\\Transmission\\230 kV\\BUC-LON'; bar.appendChild(addr); }
  if (!filter) { filter = document.createElement('input'); filter.id = 'expfilter'; filter.spellcheck = false; filter.autocomplete = 'off'; filter.placeholder = 'filter  /'; bar.appendChild(filter); }
  return { addr, filter };
}

/**
 * initAddressBar(opts) -> api { setSelection(id), resolve(text), setPathIndex(pi), filter(q) }
 * opts: { pathIndex?: {toId,toPath}, byId?: object, openId?: fn(id), onFilter?: fn(q) }
 */
export function initAddressBar(opts = {}) {
  const { addr, filter } = ensureInputs();
  let pi = opts.pathIndex || { toId: new Map(), toPath: new Map() };
  const byId = opts.byId || (window.HL && window.HL.byId) || {};
  const open = id => { const f = opts.openId || (window.HL && window.HL.openId); if (f) f(id); };
  const get = (m, k) => (m instanceof Map ? m.get(k) : m && typeof m === 'object' ? m[k] : undefined);
  const api = {
    setPathIndex(p) { if (p) pi = p; },
    setSelection(id) { if (addr && id) addr.value = get(pi.toPath, id) || id; },
    resolve(text) {
      const raw = String(text || '').trim(); if (!raw) return null;
      const stripped = raw.replace(/^HKONT\\/i, '');
      return get(pi.toId, stripped) ?? get(pi.toId, raw) ?? (Object.prototype.hasOwnProperty.call(byId, raw) ? raw : null) ??
        Object.keys(byId).find(k => k.toLowerCase() === raw.toLowerCase()) ?? null;
    },
    filter(q) { if (filter) filter.value = q; applyFilter(q); },
  };
  function flash(msg) {
    if (!addr) return;
    addr.classList.add('bad'); addr.title = msg;
    setTimeout(() => { addr.classList.remove('bad'); addr.title = 'Registry path or id; Enter to open. Ctrl+L copies the deep link.'; }, 1200);
  }
  function applyFilter(q) {
    q = String(q || '').trim().toLowerCase();
    if (typeof opts.onFilter === 'function') { opts.onFilter(q); return; }
    // Fallback: hide explorer tree rows / leaves that do not match (works on any row markup with text or data-id).
    const tree = document.getElementById('exptree'); if (!tree) return;
    const rows = tree.querySelectorAll('[data-id], li, .tr, .leaf');
    let shown = 0;
    rows.forEach(r => {
      const hit = !q || ((r.dataset.id || '') + ' ' + r.textContent).toLowerCase().includes(q);
      r.hidden = !!q && (!hit || shown >= 300);
      if (q && hit && shown < 300) { shown++; let p = r.parentElement; while (p && p !== tree) { if (p.tagName === 'DETAILS') p.open = true; p.hidden = false; p = p.parentElement; } }
    });
  }
  if (addr && !addr.dataset.hlBound) {
    addr.dataset.hlBound = '1';
    addr.addEventListener('keydown', e => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const id = api.resolve(addr.value);
      if (id) { open(id); api.setSelection(id); } else flash('Not found');
    });
  }
  if (filter && !filter.dataset.hlBound) {
    filter.dataset.hlBound = '1';
    filter.addEventListener('input', () => applyFilter(filter.value));
    filter.addEventListener('keydown', e => { if (e.key === 'Escape') { filter.value = ''; applyFilter(''); filter.blur(); } });
  }
  return api;
}

export function focusFilter() { const f = document.getElementById('expfilter'); if (f) { f.focus(); f.select(); } }

/** Ctrl+L: copy the current URL (already carries #open=...) */
export async function copyDeepLink() {
  const url = location.href;
  try { await navigator.clipboard.writeText(url); toast('link copied'); }
  catch (e) {
    const ta = document.createElement('textarea'); ta.value = url; document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch (e2) { }
    ta.remove(); toast(ok ? 'link copied' : url);
  }
}
