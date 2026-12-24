/** HL 18: overload halos + NN% chips, visible in both Voltage mode (flows off) and Flow mode.
 *  Entities are created once; update() only toggles show and swaps materials/text. */
import { rampColor, PALETTE } from './palette.js';
const C = globalThis.Cesium;

export const HOT_THRESHOLD = 0.9;

function midpointOf(cartesians) {
  if (!cartesians?.length) return null;
  return cartesians[Math.floor(cartesians.length / 2)];
}

/**
 * @param viewer Cesium viewer
 * @param {{model: object, flowPolys: Record<string, any[]>, groups?: object}} opts
 *   flowPolys[br.id] = array of Cesium entities (as built in js/main.js)
 * @returns {{haloOf: object, group: any[], update(R: object, out: Set<string>): void, destroy(): void}}
 */
export function createHotHalos(viewer, opts) {
  const haloOf = {};
  const group = [];
  for (const br of opts.model.branches) {
    const base = opts.flowPolys?.[br.id]?.[0];
    const positions = base?.polyline?.positions?.getValue?.(C.JulianDate.now());
    if (!positions?.length) continue;
    const halo = viewer.entities.add({ show: false, polyline: { positions, width: 14, material: new C.PolylineGlowMaterialProperty({ glowPower: 0.25, color: C.Color.WHITE.withAlpha(0.5) }), arcType: C.ArcType.GEODESIC } });
    const mid = midpointOf(positions);
    const label = viewer.entities.add({ show: false, position: mid, label: { text: '', font: 'bold 11px ui-monospace, monospace', fillColor: C.Color.BLACK, showBackground: true, backgroundColor: C.Color.WHITE, pixelOffset: new C.Cartesian2(0, -14), disableDepthTestDistance: Infinity } });
    halo.hl = label.hl = { kind: 'branch', br };
    haloOf[br.id] = { halo, label, lastKey: '' };
    group.push(halo, label);
  }
  if (opts.groups) opts.groups.hot = group;

  function setLabel(h, text, bg) {
    if (h.label.label.text.getValue?.() !== text) h.label.label.text = text;
    h.label.label.backgroundColor = bg;
  }

  /** Call from main's update() after R = E.solve(). out = E.state.out. */
  function update(R, out) {
    if (!R) return;
    for (const br of opts.model.branches) {
      const h = haloOf[br.id]; if (!h) continue;
      const tripped = !!out?.has?.(br.id);
      const l = R.loading?.[br.id] ?? 0;
      if (tripped) {
        h.halo.show = false; h.label.show = true;
        setLabel(h, 'OUT', C.Color.fromCssColorString(PALETTE.out));
      } else if (l >= HOT_THRESHOLD) {
        const css = rampColor(l);
        h.halo.show = true; h.label.show = true;
        const key = css;
        if (h.lastKey !== key) { h.halo.polyline.material = new C.PolylineGlowMaterialProperty({ glowPower: 0.25, color: C.Color.fromCssColorString(css).withAlpha(0.5) }); h.lastKey = key; }
        setLabel(h, Math.round(l * 100) + '%', C.Color.fromCssColorString(css));
      } else { h.halo.show = false; h.label.show = false; }
    }
  }

  return { haloOf, group, update, destroy() { for (const e of group) viewer.entities.remove(e); } };
}

/** Voltage mode = flows layer off: base polylines hidden by the layer toggle, halos + chips still show. */
export function mapMode(layers) { return layers?.flows === false ? 'voltage' : 'flow'; }

