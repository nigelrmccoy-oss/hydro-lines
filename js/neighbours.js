/** HL 34: Neighbours layer (US / QC public-map lines + Eastern Interconnection equivalent buses/branches).
 *  Exports addNeighbours(viewer, {lines, subs, model, engine}). Equivalent positions are region centroids: ESTIMATE. */
import { PALETTE, rampColor } from './palette.js';
const C = globalThis.Cesium;

/** Region centroids (schematic, ESTIMATE) for equivalent buses that carry no coordinates. */
export const EQUIV_CENTROIDS = {
  'MI-SE': [-83.25, 42.45], 'MI-W': [-85.6, 43.0], 'OH-N': [-81.6, 41.4], 'OH-S': [-82.95, 39.95],
  'PA-W': [-80.0, 40.5], 'NY-W': [-78.8, 42.9], 'NY-C': [-76.1, 43.05], 'NY-SE': [-73.95, 40.75],
  'QC': [-73.6, 45.6], 'MB-MN': [-96.8, 49.3],
};
export const NB_NOTE = 'US/QC network shown at public-map level only';
export const KV765 = '#e04fd8';

const kvBucket = kv => kv >= 765 ? 765 : kv >= 500 ? 500 : kv >= 345 ? 345 : kv >= 230 ? 230 : 115;
export function nbColor(kv) { const b = kvBucket(kv || 0); return b === 765 ? KV765 : PALETTE.kv[b] || PALETTE.retired; }
const grey = css => { const c = C.Color.fromCssColorString(css); const g = 0.3 * c.red + 0.59 * c.green + 0.11 * c.blue; return new C.Color(c.red * 0.55 + g * 0.45, c.green * 0.55 + g * 0.45, c.blue * 0.55 + g * 0.45, 0.85); };

export function equivPosition(bus) {
  if (Number.isFinite(bus?.lon) && Number.isFinite(bus?.lat)) return [bus.lon, bus.lat];
  return EQUIV_CENTROIDS[bus?.id] || null;
}

/** Signed Lake Erie loop flow: MW on MI-SE -> OH-N (positive = clockwise in that direction). */
export function lakeErieLoop(R) {
  if (!R?.flows) return null;
  const direct = R.flows['MI-SE-OH-N'];
  if (Number.isFinite(direct)) return direct;
  const rev = R.flows['OH-N-MI-SE'];
  return Number.isFinite(rev) ? -rev : null;
}
export function lakeErieLoopText(R) {
  const v = lakeErieLoop(R); if (v == null) return '';
  return 'Lake Erie loop: ' + Math.round(Math.abs(v)) + ' MW ' + (v >= 0 ? 'clockwise' : 'counter-clockwise') + ' (ESTIMATE)';
}

async function fetchJson(u) { try { const r = await fetch(u); return r.ok ? await r.json() : null; } catch { return null; } }

/**
 * @param viewer Cesium viewer
 * @param {{lines?: object, subs?: object, model?: object, engine?: object, nbLines?: object}} opts
 *   lines: data/neighbours_lines.geojson if already loaded (HL 32); fetched if omitted, schematic-only when missing.
 *   model: data/neighbours_model.json (HL 33). engine: current engine (for loading colours), optional.
 */
export function addNeighbours(viewer, opts = {}) {
  const prims = [];
  const records = {};
  let visible = true, eqEnts = [], model = opts.model || null;

  function setVisible(v) { visible = !!v; for (const p of prims) p.show = visible; for (const e of eqEnts) e.show = visible; }

  function drawLines(gj) {
    const byKv = {};
    for (const f of gj?.features || []) {
      const g = f.geometry; if (!g) continue;
      const parts = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
      const p = f.properties || {};
      for (const cs of parts) {
        if (cs.length < 2) continue;
        const kv = kvBucket(p.kv || Math.max(0, ...(p.kvs || [0])));
        (byKv[kv] ||= []).push(new C.GeometryInstance({ geometry: new C.GroundPolylineGeometry({ positions: C.Cartesian3.fromDegreesArray(cs.flatMap(c => [c[0], c[1]])), width: kv >= 500 ? 2 : 1.2 }), id: { kind: 'nbline', p }, attributes: { color: C.ColorGeometryInstanceAttribute.fromColor(grey(nbColor(kv))) } }));
        if (p.osm) records['nb:' + p.osm] = { kind: 'nbline', p };
      }
    }
    for (const inst of Object.values(byKv)) { const prim = viewer.scene.groundPrimitives.add(new C.GroundPolylinePrimitive({ geometryInstances: inst, appearance: new C.PolylineColorAppearance(), asynchronous: true })); prim.show = visible; prims.push(prim); }
  }

  function drawEquivalent(m, engine) {
    for (const e of eqEnts) viewer.entities.remove(e); eqEnts = [];
    if (!m) return;
    const R = engine?.solve ? safeSolve(engine) : null;
    const pos = {};
    for (const b of m.buses || []) {
      const ll = equivPosition(b); if (!ll) continue; pos[b.id] = ll;
      const size = 10 + Math.sqrt(Math.max(0, b.load_mw || 0)) / 6;
      const e = viewer.entities.add({ position: C.Cartesian3.fromDegrees(ll[0], ll[1], 500), point: { pixelSize: size, color: C.Color.fromCssColorString('#9fb3c8').withAlpha(0.55), outlineColor: C.Color.fromCssColorString('#dfe8f0'), outlineWidth: 1.5, disableDepthTestDistance: Infinity },
        label: { text: b.id, font: '11px ui-monospace, monospace', fillColor: C.Color.fromCssColorString('#dfe8f0'), outlineColor: C.Color.BLACK, outlineWidth: 3, style: C.LabelStyle.FILL_AND_OUTLINE, pixelOffset: new C.Cartesian2(0, -16), disableDepthTestDistance: Infinity } });
      e.hl = { kind: 'nbequiv', b }; e.show = visible; eqEnts.push(e);
    }
    for (const br of m.branches || []) {
      const a = pos[br.a], b = pos[br.b]; if (!a || !b) continue;
      const l = R?.loading?.[br.id];
      const col = Number.isFinite(l) ? C.Color.fromCssColorString(rampColor(l)) : C.Color.fromCssColorString('#9fb3c8');
      const flow = R?.flows?.[br.id];
      const fwd = !(Number.isFinite(flow) && flow < 0);
      const e = viewer.entities.add({ polyline: { positions: C.Cartesian3.fromDegreesArrayHeights([...(fwd ? a : b), 800, ...(fwd ? b : a), 800]), width: 3,
        material: new C.PolylineDashMaterialProperty({ color: col.withAlpha(0.85), dashLength: 14 }), arcType: C.ArcType.GEODESIC } });
      e.hl = { kind: 'nbequivbr', br }; e.show = visible; eqEnts.push(e);
      const arrow = viewer.entities.add({ polyline: { positions: C.Cartesian3.fromDegreesArrayHeights([...(fwd ? a : b), 800, ...(fwd ? b : a), 800]), width: 8, material: new C.PolylineArrowMaterialProperty(col.withAlpha(0.7)), arcType: C.ArcType.GEODESIC } });
      arrow.hl = e.hl; arrow.show = visible; eqEnts.push(arrow);
    }
  }
  function safeSolve(engine) { try { return engine.solve(); } catch { return null; } }

  const ready = (async () => {
    const gj = opts.nbLines || opts.lines?.features && opts.lines.features[0]?.properties?.neighbour_src ? opts.lines : await fetchJson('data/neighbours_lines.geojson');
    if (gj?.features) drawLines(gj);
    if (!model) model = await fetchJson('data/neighbours_model.json');
    drawEquivalent(model, opts.engine);
  })();

  return {
    ready, records,
    setVisible,
    get visible() { return visible; },
    /** Recolour equivalent branches after the engine is rebuilt / solved. */
    update(engine) { drawEquivalent(model, engine || opts.engine); },
    /** Popup HTML for a picked neighbour record ({kind:'nbline'|'nbequiv'|'nbequivbr', ...}). */
    popupHtml(rec) { return neighbourPopupHtml(rec); },
    lakeErieLoopText(R) { return lakeErieLoopText(R); },
    destroy() { for (const p of prims) viewer.scene.groundPrimitives.remove(p); for (const e of eqEnts) viewer.entities.remove(e); },
  };
}

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function neighbourPopupHtml(rec) {
  if (!rec) return '';
  if (rec.kind === 'nbline') { const p = rec.p || {};
    return '<h3>' + esc(p.name || p.ref || 'Neighbour line') + '</h3><table><tr><td>region</td><td>' + esc(p.region || p.country || '—') + '</td></tr><tr><td>operator</td><td>' + esc(p.operator || '—') + '</td></tr><tr><td>kV</td><td>' + esc((p.kvs || [p.kv]).filter(Boolean).join(' / ') || '—') + '</td></tr></table><p style="font-size:11px">' + NB_NOTE + '</p>'; }
  if (rec.kind === 'nbequiv') { const b = rec.b;
    return '<h3>' + esc(b.id) + ' · Equivalent (ESTIMATE)</h3><table><tr><td>load</td><td>' + esc(b.load_mw) + ' MW</td></tr><tr><td>generation</td><td>' + esc(b.gen_mw) + ' MW</td></tr></table><p style="font-size:11px">' + NB_NOTE + '</p>'; }
  if (rec.kind === 'nbequivbr') { const b = rec.br;
    return '<h3>' + esc(b.a) + ' → ' + esc(b.b) + ' · Equivalent (ESTIMATE)</h3><table><tr><td>limit</td><td>' + esc(b.limit_mw) + ' MW</td></tr></table><p style="font-size:11px">' + NB_NOTE + '</p>'; }
  return '';
}

