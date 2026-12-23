/** HL 27: small / embedded / private generators layer (public OSM + IESO contracted list), informational only.
 *  Off by default. Clusters down to the "near" tier, individual points below 15 km. Missing data -> empty layer. */
import { PALETTE } from './palette.js';
import { lodLevel, smallGenPointsAllowed } from './lod.js';
const C = globalThis.Cesium;

export const GENSMALL_LEGEND = 'Small/embedded generators (public OSM + IESO list), not dispatched';
const FUEL_ALIAS = { solar: 'SOLAR', wind: 'WIND', gas: 'GAS', hydro: 'HYDRO', nuclear: 'NUCLEAR', biomass: 'BIOFUEL', biogas: 'BIOFUEL', landfill_gas: 'BIOFUEL', diesel: 'OTHER', battery: 'STORAGE', storage: 'STORAGE' };
const FUEL_COLOR = { ...PALETTE.fuel, STORAGE: '#ff5fa2' };

export function fuelKey(fuel) { const f = String(fuel || '').toLowerCase(); return FUEL_ALIAS[f] || (PALETTE.fuel[String(fuel || '').toUpperCase()] ? String(fuel).toUpperCase() : 'OTHER'); }
export function fuelColor(fuel) { return FUEL_COLOR[fuelKey(fuel)] || FUEL_COLOR.OTHER; }
export function pointSize(mw) { return Math.max(3, Math.min(14, 3 + Math.sqrt(Math.max(0, mw || 0)) * 1.2)); }
export function isEst(u) { return !!(u.mw_est || u.pos_est); }
export function tooltipText(u) {
  const n = u.count > 1 ? ' (' + u.count + ' units)' : '';
  return (u.name || 'Unnamed generator') + n + ' · ' + (u.fuel || 'unknown') + ' · ' + (u.mw == null ? 'MW unknown' : u.mw + ' MW') + (isEst(u) ? ' · EST' : '');
}

/** Grid clusters in degree cells; cell shrinks as the camera gets lower. Returns [{lon, lat, count, mw, fuel, mw_est, pos_est, name}]. */
export function clusterUnits(units, cellDeg) {
  const cells = new Map();
  for (const u of units) {
    if (!Number.isFinite(u.lon) || !Number.isFinite(u.lat)) continue;
    const k = Math.floor(u.lon / cellDeg) + ':' + Math.floor(u.lat / cellDeg);
    let c = cells.get(k);
    if (!c) { c = { lon: 0, lat: 0, count: 0, mw: 0, fuels: {}, mw_est: false, pos_est: false, name: u.name }; cells.set(k, c); }
    c.lon += u.lon; c.lat += u.lat; c.count++; c.mw += u.mw || 0;
    const fk = fuelKey(u.fuel); c.fuels[fk] = (c.fuels[fk] || 0) + 1;
    c.mw_est = c.mw_est || !!u.mw_est; c.pos_est = c.pos_est || !!u.pos_est;
  }
  return [...cells.values()].map(c => ({ ...c, lon: c.lon / c.count, lat: c.lat / c.count, mw: Math.round(c.mw * 10) / 10, fuel: Object.entries(c.fuels).sort((a, b) => b[1] - a[1])[0][0] }));
}

async function loadUnits(url) {
  try { const r = await fetch(url); if (!r.ok) return []; const j = await r.json(); return Array.isArray(j?.units) ? j.units : Array.isArray(j) ? j : []; }
  catch { return []; }
}

/**
 * @param viewer Cesium viewer
 * @param {{layers?: object, groups?: object, url?: string, units?: any[]}} opts
 * @returns {Promise<{units: any[], show(on: boolean): void, refresh(): void, destroy(): void, available: boolean}>}
 */
export async function createSmallGenerators(viewer, opts = {}) {
  const units = opts.units || await loadUnits(opts.url || 'data/gen_small.json');
  const pts = viewer.scene.primitives.add(new C.PointPrimitiveCollection());
  const labs = viewer.scene.primitives.add(new C.LabelCollection());
  let visible = false, lastKey = '';
  if (opts.groups) { (opts.groups.gensmall ||= []).push({ get show() { return visible; }, set show(v) { visible = !!v; rebuild(true); } }); }

  function rebuild(force = false) {
    const h = viewer.camera.positionCartographic?.height ?? 5e5, level = lodLevel(h);
    const points = smallGenPointsAllowed(level);
    const cell = level === 'far' ? 0.25 : level === 'mid' ? 0.1 : 0.04;
    const key = visible + '|' + (points ? 'p' : 'c' + cell);
    if (!force && key === lastKey) return; lastKey = key;
    pts.removeAll(); labs.removeAll();
    pts.show = labs.show = visible;
    if (!visible) return;
    if (points) {
      for (const u of units.slice(0, 30000)) {
        if (!Number.isFinite(u.lon) || !Number.isFinite(u.lat)) continue;
        pts.add({ position: C.Cartesian3.fromDegrees(u.lon, u.lat), pixelSize: pointSize(u.mw), color: C.Color.fromCssColorString(fuelColor(u.fuel)).withAlpha(0.9), outlineColor: C.Color.BLACK, outlineWidth: 1, disableDepthTestDistance: Infinity, id: { kind: 'gensmall', u, text: tooltipText(u) } });
      }
    } else {
      for (const c of clusterUnits(units, cell).slice(0, 4000)) {
        const size = Math.max(8, Math.min(26, 8 + Math.sqrt(c.count) * 2));
        pts.add({ position: C.Cartesian3.fromDegrees(c.lon, c.lat), pixelSize: size, color: C.Color.fromCssColorString(fuelColor(c.fuel)).withAlpha(0.55), outlineColor: C.Color.fromCssColorString(fuelColor(c.fuel)), outlineWidth: 2, disableDepthTestDistance: Infinity,
          id: { kind: 'gensmall', u: c, text: c.count > 1 ? c.count + ' small generators · ' + Math.round(c.mw) + ' MW' + (isEst(c) ? ' · EST' : '') : tooltipText(c) } });
        if (c.count > 1) labs.add({ position: C.Cartesian3.fromDegrees(c.lon, c.lat), text: String(c.count), font: '10px system-ui', fillColor: C.Color.BLACK, disableDepthTestDistance: Infinity });
      }
    }
  }
  let timer = null;
  const onCam = () => { if (timer) return; timer = setTimeout(() => { timer = null; rebuild(); }, 200); };
  viewer.camera.changed.addEventListener(onCam);

  return {
    units, available: units.length > 0, legend: GENSMALL_LEGEND,
    show(on) { visible = !!on; rebuild(true); },
    refresh() { rebuild(true); },
    destroy() { viewer.camera.changed.removeEventListener(onCam); viewer.scene.primitives.remove(pts); viewer.scene.primitives.remove(labs); },
  };
}

