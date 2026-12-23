/** HL 28: local (2-15 km) and street (< 2 km) detail: circuit ref labels, endpoints, station names, taps, towers.
 *  Pure helpers are exported for tests/lod.mjs and do not touch Cesium. */
const C = globalThis.Cesium;

export const MAX_REF_LABELS = 150;
export const MAX_TOWERS = 5000;
/** Display heights (OSM towers carry no height tag): ESTIMATE. */
export const TOWER_HEIGHT_EST = { 230: 45, 115: 30 };

const R = 6371000;
export function segLenM(a, b) {
  const p1 = a[1] * Math.PI / 180, p2 = b[1] * Math.PI / 180, dl = (b[0] - a[0]) * Math.PI / 180, dp = p2 - p1;
  const x = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)));
}
export function lineLenM(cs) { let s = 0; for (let i = 1; i < cs.length; i++) s += segLenM(cs[i - 1], cs[i]); return s; }
export function midpoint(cs) {
  if (!cs.length) return null; if (cs.length === 1) return cs[0];
  const half = lineLenM(cs) / 2; let acc = 0;
  for (let i = 1; i < cs.length; i++) { const d = segLenM(cs[i - 1], cs[i]); if (acc + d >= half && d > 0) { const t = (half - acc) / d; return [cs[i - 1][0] + t * (cs[i][0] - cs[i - 1][0]), cs[i - 1][1] + t * (cs[i][1] - cs[i - 1][1])]; } acc += d; }
  return cs[cs.length - 1];
}

/** rect = [west, south, east, north] degrees, or null for "everything". */
export function inRect(c, rect) { return !rect || (c[0] >= rect[0] && c[0] <= rect[2] && c[1] >= rect[1] && c[1] <= rect[3]); }
export function lineInRect(cs, rect) { return !rect || cs.some(c => inRect(c, rect)); }

/** Keep at most max labels, preferring the longest ways. items: [{len, ...}] */
export function selectRefLabels(items, max = MAX_REF_LABELS) {
  return [...items].sort((a, b) => b.len - a.len).slice(0, Math.max(0, max));
}
export function capTowers(list, max = MAX_TOWERS) { return list.length > max ? list.slice(0, max) : list; }

/** True when the view moved more than frac of its width (or the rect appeared/disappeared). */
export function movedEnough(prev, cur, frac = 0.3) {
  if (!prev || !cur) return prev !== cur;
  const w = Math.max(1e-9, prev[2] - prev[0]), h = Math.max(1e-9, prev[3] - prev[1]);
  const pcx = (prev[0] + prev[2]) / 2, pcy = (prev[1] + prev[3]) / 2, ccx = (cur[0] + cur[2]) / 2, ccy = (cur[1] + cur[3]) / 2;
  return Math.abs(ccx - pcx) > frac * w || Math.abs(ccy - pcy) > frac * h || Math.abs((cur[2] - cur[0]) - w) > frac * w;
}

const normRef = r => String(r || '').split(/[;,]/).map(s => s.trim()).filter(Boolean);

/**
 * Build ref-label candidates: one per circuit ref group, at the midpoint of its longest way in view.
 * circuits (data/circuits.json, HL 26) when present; otherwise OSM ways of lines.geojson carrying a ref.
 */
export function refCandidates({ circuits, lines }, rect) {
  const out = [];
  const feats = lines?.features || [];
  const byOsm = new Map(feats.map(f => [f.properties?.osm, f]));
  if (Array.isArray(circuits) && circuits.length) {
    for (const c of circuits) {
      let best = null;
      for (const w of c.osm_ways || []) { const f = byOsm.get(w); if (f && lineInRect(f.geometry.coordinates, rect)) { const len = lineLenM(f.geometry.coordinates); if (!best || len > best.len) best = { f, len }; } }
      if (!best && c.from && c.to && Number.isFinite(c.from.lon)) {
        const cs = [[c.from.lon, c.from.lat], [c.to.lon, c.to.lat]];
        if (lineInRect(cs, rect)) best = { f: { geometry: { coordinates: cs }, properties: {} }, len: lineLenM(cs) };
      }
      if (!best) continue;
      const pos = midpoint(best.f.geometry.coordinates);
      out.push({ ref: c.ref, kv: c.kv, pos, len: best.len, way: best.f.properties?.osm || null, text: (c.ref || c.name || '') + (c.kv ? ' ' + c.kv + ' kV' : '') });
    }
    return out;
  }
  const groups = new Map();
  for (const f of feats) {
    const p = f.properties || {}, refs = normRef(p.ref); if (!refs.length) continue;
    if ((p.kv || 0) < 115 || !lineInRect(f.geometry.coordinates, rect)) continue;
    const key = refs.join(';'), len = lineLenM(f.geometry.coordinates), g = groups.get(key);
    if (!g || len > g.len) groups.set(key, { ref: key, kv: p.kv, len, way: p.osm, pos: midpoint(f.geometry.coordinates), text: key + ' ' + p.kv + ' kV' });
  }
  return [...groups.values()];
}

/** Tower candidates from line vertices inside rect (OSM line vertices are mostly towers: pos_est). */
export function vertexTowers(lines, rect, max = MAX_TOWERS) {
  const seen = new Set(), out = [];
  for (const f of lines?.features || []) {
    const kv = f.properties?.kv || 0; if (kv < 115 || kv >= 345) continue;
    for (const c of f.geometry.coordinates) {
      if (!inRect(c, rect)) continue;
      const k = c[0].toFixed(6) + ',' + c[1].toFixed(6); if (seen.has(k)) continue; seen.add(k);
      out.push({ lon: c[0], lat: c[1], kv, anchor: false, pos_est: true, height_est: true });
      if (out.length >= max) return out;
    }
  }
  return out;
}

/** Towers from a scenery.towers() Overpass result. */
export function sceneryTowers(res, max = MAX_TOWERS) {
  const out = [];
  for (const e of res?.elements || []) {
    if (!Number.isFinite(e.lon) || !Number.isFinite(e.lat)) continue;
    const v = parseFloat(String(e.tags?.voltage || '').split(';')[0]); const kv = Number.isFinite(v) ? v / 1000 : null;
    out.push({ lon: e.lon, lat: e.lat, kv, anchor: e.tags?.line_attachment === 'anchor', pos_est: false, height_est: true, osm: 'node/' + e.id });
    if (out.length >= max) break;
  }
  return out;
}

/**
 * @param viewer Cesium viewer
 * @param {{circuits?: any, lines: object, subs?: object, scenery?: object, byId?: object, openId?: (id: string) => void}} opts
 * @returns {{update(level: string, rect: number[]|null): Promise<void>, destroy(): void, counts(): object, records: object}}
 */
export function createLocalDetail(viewer, opts) {
  const records = {};
  let localPrims = null, towerPrims = null, lastLevel = null, lastRect = null, gen = 0;

  function viewRect() {
    try { const r = viewer.camera.computeViewRectangle(); if (!r) return null; const d = 180 / Math.PI; return [r.west * d, r.south * d, r.east * d, r.north * d]; } catch { return null; }
  }
  function clearLocal() { if (localPrims) { for (const p of localPrims) viewer.scene.primitives.remove(p); localPrims = null; } }
  function clearTowers() { if (towerPrims) { for (const p of towerPrims) viewer.scene.primitives.remove(p); towerPrims = null; } }

  function nearestStation(lon, lat, maxKm = 1.5) {
    let best = null, bd = maxKm * 1000;
    for (const f of opts.subs?.features || []) { const [x, y] = f.geometry.coordinates; const d = segLenM([lon, lat], [x, y]); if (d < bd) { bd = d; best = f; } }
    return best;
  }

  function buildLocal(rect) {
    clearLocal();
    const labels = viewer.scene.primitives.add(new C.LabelCollection());
    const pts = viewer.scene.primitives.add(new C.PointPrimitiveCollection());
    localPrims = [labels, pts];
    const chosen = selectRefLabels(refCandidates(opts, rect), MAX_REF_LABELS);
    for (const c of chosen) {
      if (!c.pos) continue;
      const id = { kind: 'localref', ref: c.ref, way: c.way, text: c.text };
      if (c.way) records['osm:' + c.way] = id;
      labels.add({ position: C.Cartesian3.fromDegrees(c.pos[0], c.pos[1], 20), text: c.text, font: 'bold 12px ui-monospace, monospace', fillColor: C.Color.WHITE, outlineColor: C.Color.BLACK, outlineWidth: 3, style: C.LabelStyle.FILL_AND_OUTLINE, disableDepthTestDistance: Infinity, id });
    }
    // endpoints + station names (circuits.json) or refs' way ends
    const ends = [];
    if (Array.isArray(opts.circuits)) for (const c of opts.circuits) for (const e of [c.from, c.to]) if (e && Number.isFinite(e.lon)) ends.push({ lon: e.lon, lat: e.lat, name: e.station, open: !!e.open, est: !!e.est });
    const seen = new Set();
    for (const e of ends) {
      if (!inRect([e.lon, e.lat], rect)) continue;
      const k = e.lon.toFixed(4) + ',' + e.lat.toFixed(4); if (seen.has(k)) continue; seen.add(k);
      const st = e.open ? null : nearestStation(e.lon, e.lat);
      const open = e.open || !st;
      pts.add({ position: C.Cartesian3.fromDegrees(e.lon, e.lat, 20), pixelSize: 9, color: open ? C.Color.TRANSPARENT : C.Color.WHITE, outlineColor: C.Color.WHITE, outlineWidth: 2, disableDepthTestDistance: Infinity, id: { kind: 'localend', e } });
      const name = e.name || st?.properties?.name;
      if (open) labels.add({ position: C.Cartesian3.fromDegrees(e.lon, e.lat, 20), text: '?', font: 'bold 11px system-ui', fillColor: C.Color.WHITE, disableDepthTestDistance: Infinity });
      if (name) labels.add({ position: C.Cartesian3.fromDegrees(e.lon, e.lat, 20), text: name + (e.est ? ' EST' : ''), font: '11px system-ui', fillColor: C.Color.fromCssColorString('#cfe8ff'), outlineColor: C.Color.BLACK, outlineWidth: 3, style: C.LabelStyle.FILL_AND_OUTLINE, pixelOffset: new C.Cartesian2(0, -14), disableDepthTestDistance: Infinity });
    }
    if (Array.isArray(opts.circuits)) for (const c of opts.circuits) for (const t of c.taps || []) {
      if (!inRect([t.lon, t.lat], rect)) continue;
      pts.add({ position: C.Cartesian3.fromDegrees(t.lon, t.lat, 20), pixelSize: 10, color: C.Color.fromCssColorString('#ffb84d'), outlineColor: C.Color.BLACK, outlineWidth: 1, disableDepthTestDistance: Infinity, id: { kind: 'localtap', text: 'Tap: ' + (t.refs || []).join(' × ') } });
    }
    return chosen.length;
  }

  async function buildTowers(rect, myGen) {
    let towers = null, source = 'vertices';
    const sc = opts.scenery;
    if (sc && typeof sc.towers === 'function' && sc.status?.() === 'up' && rect) {
      // scenery bbox order is [s, w, n, e]; cap 0.06 deg²
      const area = Math.abs(rect[2] - rect[0]) * Math.abs(rect[3] - rect[1]);
      if (area <= 0.06) { try { const res = await sc.towers([rect[1], rect[0], rect[3], rect[2]]); if (res) { towers = sceneryTowers(res); source = 'osm-towers'; } } catch { towers = null; } }
    }
    if (!towers) towers = vertexTowers(opts.lines, rect, MAX_TOWERS);
    towers = capTowers(towers, MAX_TOWERS);
    if (myGen !== gen) return;
    clearTowers();
    const pts = viewer.scene.primitives.add(new C.PointPrimitiveCollection());
    const linesP = viewer.scene.primitives.add(new C.PolylineCollection());
    towerPrims = [pts, linesP];
    for (const t of towers) {
      const h = (t.kv ?? 0) >= 230 ? TOWER_HEIGHT_EST[230] : TOWER_HEIGHT_EST[115];
      pts.add({ position: C.Cartesian3.fromDegrees(t.lon, t.lat), pixelSize: t.anchor ? 8 : 5, color: C.Color.fromCssColorString('#e6e6e6'), outlineColor: C.Color.BLACK, outlineWidth: 1, heightReference: C.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Infinity,
        id: { kind: 'tower', text: 'Tower' + (t.anchor ? ' (anchor)' : '') + ' · height ' + h + ' m EST' + (t.pos_est ? ' · position EST (line vertex)' : '') } });
      linesP.add({ positions: [C.Cartesian3.fromDegrees(t.lon, t.lat, 0), C.Cartesian3.fromDegrees(t.lon, t.lat, h)], width: 1.5, material: C.Material.fromType('Color', { color: C.Color.fromCssColorString('#e6e6e6').withAlpha(0.8) }) });
    }
    towerPrims.source = source;
  }

  return {
    records,
    counts() { return { local: !!localPrims, towers: !!towerPrims, level: lastLevel, towerSource: towerPrims?.source || null }; },
    async update(level, rect = viewRect()) {
      const detail = level === 'local' || level === 'street';
      if (!detail) { gen++; clearLocal(); clearTowers(); lastLevel = level; lastRect = null; return; }
      const moved = movedEnough(lastRect, rect, 0.3);
      const levelChanged = level !== lastLevel;
      if (!moved && !levelChanged) return;
      const myGen = ++gen;
      if (!localPrims || moved) buildLocal(rect);
      if (level === 'street') { if (!towerPrims || moved || levelChanged) await buildTowers(rect, myGen); }
      else clearTowers();
      lastLevel = level; lastRect = rect;
    },
    destroy() { gen++; clearLocal(); clearTowers(); },
  };
}

