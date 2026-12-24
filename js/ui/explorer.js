// HL 09/10/11: Grid Explorer slide-out (Regedit look).
// Tabs: In view | Full directory | ★ Watch. Lazy tree rendering, keyboard nav, stars + live values.
import { count, filterTree, findById, isLeaf, leaves, pathIndex, textMatch, ROOT_NAME, SEP } from './tree.js';
import { PALETTE, rampColor } from '../palette.js';

export const WATCH_KEY = 'hl.watch';
export const TABS = ['view', 'all', 'watch'];
const TAB_LABEL = { view: 'In view', all: 'Full directory', watch: '★ Watch' };

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const keyOf = path => path.join(SEP);

// ---------- pure helpers (Node-testable) ----------

/** Read the watch list (array of ids) from a Storage-like object. Bad/missing data -> []. */
export function loadWatch(storage) {
  try {
    const raw = storage && storage.getItem(WATCH_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? [...new Set(arr.filter(x => typeof x === 'string'))] : [];
  } catch (e) { return []; }
}

/** Persist only ids (JSON array of strings). */
export function saveWatch(storage, ids) {
  try { storage && storage.setItem(WATCH_KEY, JSON.stringify([...new Set([...ids].filter(x => typeof x === 'string'))])); } catch (e) { /* storage unavailable */ }
}

/** Predicate: entity lon/lat (degrees) inside rect { west, south, east, north } in degrees.
 *  rect null/undefined (camera looking at sky) -> everything passes. Handles dateline wrap. */
export function viewPredicate(rect) {
  if (!rect) return () => true;
  const { west, south, east, north } = rect;
  return e => {
    if (!e || e.lon == null || e.lat == null) return false;
    if (e.lat < south || e.lat > north) return false;
    return west <= east ? (e.lon >= west && e.lon <= east) : (e.lon >= west || e.lon <= east);
  };
}

/** Build a default value function for leaf rows from live engine state.
 *  ctx: { getR: () => R, E, gens, planned } (all optional). Returns id -> { text, color } | null. */
export function makeValueFn(ctx = {}) {
  const stations = new Map((ctx.gens?.stations || []).map(s => [s.id, s]));
  const planned = new Map(((ctx.planned?.features) || []).map(f => ['plan:' + f.properties.id, f.properties]));
  return id => {
    if (!id) return null;
    const R = ctx.getR ? ctx.getR() : ctx.R;
    if (id.startsWith('br:')) {
      const b = id.slice(3);
      if (!R || !R.loading || R.loading[b] == null) return null;
      if (ctx.E?.state?.out?.has(b)) return { text: 'OUT', color: PALETTE.out };
      const l = R.loading[b];
      return { text: Math.round(l * 100) + '%', color: rampColor(l) };
    }
    if (stations.has(id)) {
      const s = stations.get(id), mw = ctx.E?.state?.mw;
      if (!mw) return null;
      return { text: Math.round(s.units.reduce((a, u) => a + (mw[u] || 0), 0)) + ' MW', color: null };
    }
    if (planned.has(id)) {
      const p = planned.get(id), y = String(p.isd ?? '').match(/\d{4}/);
      return y ? { text: 'ISD ' + y[0] + (p.isd_est ? ' EST' : ''), color: PALETTE.planned } : null;
    }
    return null;
  };
}

/** Leaf colour bar: kv colour for branches/OSM lines/subs, fuel colour for stations. */
export function leafColor(entity, ctx = {}) {
  if (!entity) return PALETTE.out;
  const kvOf = () => {
    if (entity.kv != null) return entity.kv;
    const m = (entity.path || []).map(String).find(s => /^\d+ kV$/.test(s));
    return m ? parseInt(m, 10) : null;
  };
  if (entity.type === 'station' || entity.type === 'unit') {
    const st = (ctx.gens?.stations || []).find(s => s.id === entity.id || (entity.path || []).includes(s.name));
    return (st && PALETTE.fuel[st.fuel]) || PALETTE.fuel.OTHER;
  }
  if (entity.type === 'planned') return PALETTE.planned;
  if (entity.type === 'event') return PALETTE.alarm.ev;
  const kv = kvOf();
  return (kv != null && PALETTE.kv[kv]) || '#8a96a2';
}

// ---------- component ----------

/**
 * createExplorer({ el, root, onSelect, storage, gens })
 *  el: #exp (or #exptree). Returns { render, select, expandTo, setViewPredicate, setValueFn, refreshValues,
 *      setTab, getTab, setTextFilter, toggleWatch, getWatch, counts, root }
 */
export function createExplorer(opts = {}) {
  const { onSelect } = opts;
  const storage = opts.storage !== undefined ? opts.storage : (typeof localStorage !== 'undefined' ? localStorage : null);
  const doc = (opts.el && opts.el.ownerDocument) || (typeof document !== 'undefined' ? document : null);
  const host = opts.el;
  let root = opts.root;

  // Resolve containers: use existing #exptree/#expvals when present, otherwise build chrome inside el.
  let treeEl, chrome;
  if (host && host.id === 'exptree') { treeEl = host; chrome = host.parentElement || host; }
  else {
    chrome = host;
    treeEl = host ? host.querySelector('#exptree') : null;
  }
  if (host && !treeEl) { treeEl = doc.createElement('div'); treeEl.id = 'exptree'; host.appendChild(treeEl); }

  // Chrome: title + tabs (+ optional text filter box).
  let titleEl = chrome && chrome.querySelector('.ttl');
  let tabsEl = chrome && chrome.querySelector('.tabs');
  if (chrome && chrome !== treeEl && !titleEl) {
    titleEl = doc.createElement('div'); titleEl.className = 'ttl';
    titleEl.innerHTML = '<span class="ttl-ico">▤</span> Grid Explorer — HKONT';
    chrome.insertBefore(titleEl, chrome.firstChild);
  }
  if (chrome && chrome !== treeEl && !tabsEl) {
    tabsEl = doc.createElement('div'); tabsEl.className = 'tabs'; tabsEl.setAttribute('role', 'tablist');
    for (const t of TABS) {
      const b = doc.createElement('div'); b.className = 'tab'; b.dataset.tab = t; b.setAttribute('role', 'tab');
      b.innerHTML = esc(TAB_LABEL[t]) + '<em></em>';
      tabsEl.appendChild(b);
    }
    chrome.insertBefore(tabsEl, treeEl === chrome ? null : treeEl);
  }
  let filterEl = chrome && chrome.querySelector('.expfilter');
  if (chrome && chrome !== treeEl && !filterEl) {
    filterEl = doc.createElement('input'); filterEl.className = 'expfilter'; filterEl.type = 'search';
    filterEl.placeholder = '⌕ filter'; filterEl.setAttribute('aria-label', 'Filter explorer');
    chrome.insertBefore(filterEl, treeEl === chrome ? null : treeEl);
  }
  treeEl.classList.add('tree');
  treeEl.tabIndex = 0;
  treeEl.setAttribute('role', 'tree');

  let tab = opts.tab && TABS.includes(opts.tab) ? opts.tab : 'view';
  const expanded = { view: new Set([ROOT_NAME]), all: new Set([ROOT_NAME]), watch: new Set([ROOT_NAME]) };
  let viewPred = () => true, textQ = '', valueFn = null, selected = null, cursor = null;
  const watch = new Set(loadWatch(storage));
  let index = pathIndex(leaves(root).map(n => n.entity));
  let rows = []; // visible rows: { key, node, depth, parentKey, leaf }

  const tabRoot = t => {
    let r = root;
    if (t === 'view') r = filterTree(r, e => viewPred(e));
    if (textQ) r = filterTree(r, e => textMatch(e, textQ));
    return r;
  };
  const counts = () => {
    const all = textQ ? filterTree(root, e => textMatch(e, textQ)) : root;
    const ids = new Set(leaves(root).map(n => n.id));
    return { view: count(filterTree(all, e => viewPred(e))), all: count(all), watch: [...watch].filter(id => ids.has(id)).length };
  };

  function collect(node, depth, parentKey, out, exp) {
    for (const child of node.children.values()) {
      const key = keyOf(child.path), leaf = isLeaf(child) && child.children.size === 0;
      out.push({ key, node: child, depth, parentKey, leaf });
      if (!leaf && (exp.has(key) || textQ)) collect(child, depth + 1, key, out, exp);
    }
  }

  function valueHtml(id) {
    if (!valueFn) return '';
    let v = null;
    try { v = valueFn(id); } catch (e) { v = null; }
    if (v == null || v === '') return '';
    const text = typeof v === 'object' ? v.text : String(v);
    const color = typeof v === 'object' ? v.color : null;
    return '<span class="r val"' + (color ? ' style="color:' + esc(color) + '"' : '') + '>' + esc(text) + '</span>';
  }

  function leafRow(n, depth, cls, title) {
    const e = n.entity, id = n.id, star = watch.has(id);
    return '<div class="trow' + cls + '" role="treeitem" style="--d:' + depth + '" data-key="' + esc(keyOf(n.path)) + '" data-id="' + esc(id) + '"' + (title ? ' title="' + esc(title) + '"' : '') + '>' +
      '<span class="tw"></span><i class="lf" style="background:' + esc(leafColor(e, opts)) + '"></i>' +
      '<span class="nm">' + esc(n.name) + '</span>' + valueHtml(id) +
      '<span class="star' + (star ? ' on' : '') + (valueFn ? '' : ' push') + '" data-star="' + esc(id) + '" title="' + (star ? 'Remove from watch' : 'Add to watch') + '">' + (star ? '★' : '☆') + '</span></div>';
  }

  function renderTabs() {
    if (!tabsEl) return;
    const c = counts();
    tabsEl.querySelectorAll('.tab').forEach(b => {
      const t = b.dataset.tab; b.classList.toggle('on', t === tab); b.setAttribute('aria-selected', t === tab);
      const em = b.querySelector('em'); if (em) em.textContent = String(c[t] ?? '');
    });
  }

  function render() {
    rows = [];
    let html = '';
    if (tab === 'watch') {
      const paths = index.toPath;
      const list = [...watch].map(id => findById(root, id)).filter(Boolean)
        .filter(n => !textQ || textMatch(n.entity, textQ))
        .sort((a, b) => String(paths.get(a.id) || '').localeCompare(String(paths.get(b.id) || '')));
      for (const n of list) { rows.push({ key: 'watch:' + n.id, node: n, depth: 0, parentKey: null, leaf: true }); html += leafRow(n, 0, '', paths.get(n.id)); }
      if (!list.length) html = '<div class="tempty">No watched items. Click ☆ on a leaf to watch it.</div>';
    } else {
      const r = tabRoot(tab), exp = expanded[tab];
      collect(r, 0, null, rows, exp);
      for (const row of rows) {
        const n = row.node, cls = (n.id != null && n.id === selected ? ' sl' : '') + (row.key === cursor ? ' cur' : '');
        if (row.leaf) { html += leafRow(n, row.depth, cls); continue; }
        const open = exp.has(row.key) || !!textQ;
        html += '<div class="trow folder' + cls + '" role="treeitem" aria-expanded="' + open + '" style="--d:' + row.depth + '" data-key="' + esc(row.key) + '">' +
          '<span class="tw">' + (open ? '▾' : '▸') + '</span><i class="fd"></i><span class="nm">' + esc(n.name) + '</span>' +
          '<span class="cnt">(' + count(n) + ')</span></div>';
      }
      if (!rows.length) html = '<div class="tempty">' + (tab === 'view' ? 'Nothing in view.' : 'No matches.') + '</div>';
      // root row
      html = '<div class="trow folder root" role="treeitem" aria-expanded="true" style="--d:0" data-key="' + ROOT_NAME + '"><span class="tw">▾</span><i class="fd"></i><span class="nm">' + ROOT_NAME + '</span><span class="cnt">(' + count(r) + ')</span></div>' + html;
    }
    if (tab === 'watch' && selected) html = html; // selection highlight applied below
    treeEl.innerHTML = html;
    if (tab === 'watch' && selected) treeEl.querySelectorAll('.trow[data-id="' + cssEsc(selected) + '"]').forEach(r => r.classList.add('sl'));
    renderTabs();
  }
  const cssEsc = s => String(s).replace(/["\\]/g, '\\$&');

  function setTab(t) { if (!TABS.includes(t)) return; tab = t; cursor = null; render(); }
  const getTab = () => tab;

  function ancestors(node) { const out = []; for (let i = 1; i < node.path.length; i++) out.push(keyOf(node.path.slice(0, i))); return out; }

  function expandTo(id) {
    const n = findById(root, id); if (!n) return false;
    for (const t of ['view', 'all']) for (const a of ancestors(n)) expanded[t].add(a);
    render();
    return true;
  }

  function select(id) { selected = id ?? null; if (selected) { const n = findById(root, selected); if (n) for (const t of ['view', 'all']) for (const a of ancestors(n)) expanded[t].add(a); } render(); scrollToSelected(); }
  function scrollToSelected() { const r = treeEl.querySelector('.trow.sl'); if (r && r.scrollIntoView) r.scrollIntoView({ block: 'nearest' }); }

  function toggle(key) { const exp = expanded[tab]; if (exp.has(key)) exp.delete(key); else exp.add(key); render(); }

  function toggleWatch(id) {
    if (!id) return false;
    if (watch.has(id)) watch.delete(id); else watch.add(id);
    saveWatch(storage, watch);
    render();
    return watch.has(id);
  }

  if (tabsEl) tabsEl.addEventListener('click', ev => { const b = ev.target.closest('.tab'); if (b) setTab(b.dataset.tab); });
  if (filterEl) filterEl.addEventListener('input', () => setTextFilter(filterEl.value));

  treeEl.addEventListener('click', ev => {
    const star = ev.target.closest('[data-star]');
    if (star) { ev.stopPropagation(); toggleWatch(star.dataset.star); return; }
    const row = ev.target.closest('.trow'); if (!row || row.classList.contains('root')) return;
    cursor = row.dataset.key;
    treeEl.focus({ preventScroll: true });
    if (row.dataset.id && (row.classList.contains('folder') === false)) { selected = row.dataset.id; render(); if (onSelect) onSelect(selected); return; }
    if (tab !== 'watch') toggle(row.dataset.key);
  });

  treeEl.addEventListener('keydown', ev => {
    const idx = rows.findIndex(r => r.key === cursor);
    const move = i => { const r = rows[Math.max(0, Math.min(rows.length - 1, i))]; if (r) { cursor = r.key; render(); const el = treeEl.querySelector('.trow.cur'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' }); } };
    const cur = idx >= 0 ? rows[idx] : null;
    switch (ev.key) {
      case 'ArrowDown': ev.preventDefault(); move(idx < 0 ? 0 : idx + 1); break;
      case 'ArrowUp': ev.preventDefault(); move(idx < 0 ? 0 : idx - 1); break;
      case 'ArrowRight':
        ev.preventDefault();
        if (cur && !cur.leaf && tab !== 'watch') { if (!expanded[tab].has(cur.key) && !textQ) { expanded[tab].add(cur.key); render(); } else move(idx + 1); }
        break;
      case 'ArrowLeft':
        ev.preventDefault();
        if (cur && tab !== 'watch') {
          if (!cur.leaf && expanded[tab].has(cur.key) && !textQ) { expanded[tab].delete(cur.key); render(); }
          else if (cur.parentKey) { cursor = cur.parentKey; render(); }
        }
        break;
      case 'Enter':
        ev.preventDefault();
        if (!cur) break;
        if (cur.leaf || cur.node.id != null) { selected = cur.node.id; render(); if (onSelect) onSelect(selected); }
        else toggle(cur.key);
        break;
      case '*': case 'w':
        if (cur && cur.node.id != null) { ev.preventDefault(); toggleWatch(cur.node.id); }
        break;
      default: break;
    }
  });

  function setViewPredicate(pred) { viewPred = typeof pred === 'function' ? pred : () => true; render(); }
  function setValueFn(fn) { valueFn = typeof fn === 'function' ? fn : null; render(); }
  function refreshValues() { if (valueFn) render(); }
  function setTextFilter(q) { textQ = String(q || ''); render(); }
  function setRoot(r) { root = r; index = pathIndex(leaves(root).map(n => n.entity)); render(); }

  render();
  return { render, select, expandTo, setViewPredicate, setValueFn, refreshValues, setTab, getTab, setTextFilter, toggleWatch, getWatch: () => [...watch], counts, setRoot, get selected() { return selected; }, treeEl };
}
