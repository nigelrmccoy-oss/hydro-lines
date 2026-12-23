/** HL 22 + HL 28: level of detail by camera height (pure, no Cesium).
 *  Tiers in metres of camera height: far >= 4e5, mid 1.5e5-4e5, near 1.5e4-1.5e5, local 2e3-1.5e4, street < 2e3. */
export const LOD = { far: 4e5, mid: 1.5e5, near: 1.5e4, local: 2e3 };

/** @param {number} h camera height in metres @returns {'far'|'mid'|'near'|'local'|'street'} */
export function lodLevel(h) {
  if (!(h >= 0)) return 'near';
  if (h >= LOD.far) return 'far';
  if (h >= LOD.mid) return 'mid';
  if (h >= LOD.near) return 'near';
  if (h >= LOD.local) return 'local';
  return 'street';
}

export const LOD_TIERS = ['far', 'mid', 'near', 'local', 'street'];
const rank = level => LOD_TIERS.indexOf(level);

/** 115 kV: hidden when zoomed out (far, mid); shown at near and every tier below it (local, street). */
export function kv115Allowed(level) { return rank(level) >= rank('near'); }
/** Substation labels only from mid inward. */
export function subLabelsAllowed(level) { return rank(level) >= rank('mid'); }
/** Plant labels for stations under 500 MW only from near inward; large plants always. */
export function plantLabelAllowed(level, capMw) { return (capMw ?? 0) >= 500 || rank(level) >= rank('near'); }
/** Small generators: clusters down to near, individual points below 15 km (local, street). */
export function smallGenPointsAllowed(level) { return level === 'local' || level === 'street'; }

/** Status-bar text: "alt NNN km" plus the tier name. */
export function altText(h, level = lodLevel(h)) {
  const a = h >= 1e4 ? Math.round(h / 1000) + ' km' : (h / 1000).toFixed(1) + ' km';
  return 'alt ' + a + ' ' + level;
}

const isLabel = o => !!o && typeof o === 'object' && 'text' in o && 'font' in o;

/**
 * HL 22 camera controller. Effective visibility = user toggle AND LOD rule; never writes HL.layers.
 * Recomputes the mask only when the tier changes.
 * @param viewer Cesium viewer
 * @param {{layers: object, groups: object, gens?: object, statusEl?: HTMLElement|null, throttleMs?: number, onLevel?: (level: string, h: number) => void}} opts
 */
export function createLodCamera(viewer, opts) {
  const { layers, groups } = opts;
  const throttleMs = opts.throttleMs ?? 150;
  let last = null, timer = null, destroyed = false;
  const caps = new Map();
  for (const st of opts.gens?.stations || []) caps.set(st.name, st.cap_mw_20261116 ?? 0);

  function statusEl() {
    if (opts.statusEl) return opts.statusEl;
    if (typeof document === 'undefined') return null;
    let el = document.getElementById('lodAlt');
    if (!el) {
      el = document.createElement('span'); el.id = 'lodAlt'; el.style.marginLeft = '1em'; el.style.fontSize = '11px'; el.style.color = 'var(--dim, #8a96a2)';
      (document.getElementById('banner') || document.body).appendChild(el);
    }
    return el;
  }
  function hint115(hiddenByLod) {
    if (typeof document === 'undefined') return;
    const b = document.querySelector('#layers button[data-l="kv115"]');
    if (!b) return;
    let h = b.querySelector('.lodhint');
    if (hiddenByLod && !h) { h = document.createElement('small'); h.className = 'lodhint'; h.textContent = ' LOD'; h.style.opacity = '0.5'; h.title = 'Hidden by level of detail: zoom in below 150 km'; b.appendChild(h); }
    if (!hiddenByLod && h) h.remove();
  }

  function applyLevel(level) {
    const on = k => layers[k] !== false;
    for (const o of groups.kv115 || []) o.show = on('kv115') && kv115Allowed(level);
    for (const o of groups.subs || []) o.show = on('subs') && (!isLabel(o) || subLabelsAllowed(level));
    for (const o of groups.plants || []) {
      if (!isLabel(o)) { o.show = on('plants'); continue; }
      o.show = on('plants') && plantLabelAllowed(level, caps.has(o.text) ? caps.get(o.text) : 0);
    }
    hint115(on('kv115') && !kv115Allowed(level));
  }

  function height() { return viewer.camera.positionCartographic?.height ?? 5e5; }

  /** Call after the user's apply() (which resets show from the toggles) to re-apply the LOD mask. */
  function refresh(force = false) {
    const h = height(), level = lodLevel(h);
    if (force || level !== last) { last = level; applyLevel(level); opts.onLevel?.(level, h); }
    const el = statusEl(); if (el) el.textContent = altText(h, level);
    return level;
  }

  const onChanged = () => { if (destroyed || timer) return; timer = setTimeout(() => { timer = null; if (!destroyed) refresh(); }, throttleMs); };
  viewer.camera.percentageChanged = 0.1;
  viewer.camera.changed.addEventListener(onChanged);
  viewer.camera.moveEnd?.addEventListener(onChanged);
  refresh(true);

  return {
    refresh,
    level: () => last,
    height,
    destroy() { destroyed = true; if (timer) clearTimeout(timer); viewer.camera.changed.removeEventListener(onChanged); viewer.camera.moveEnd?.removeEventListener(onChanged); },
  };
}

