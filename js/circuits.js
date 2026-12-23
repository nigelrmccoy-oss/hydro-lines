/** HL 26: circuit endpoints and taps from public OSM (pure ES module, no DOM). Display/registry data only; the engine is untouched.
 *  buildCircuits(lines, nodes, rels, subs): lines = Overpass ways (power=line) with node ids + geometry, nodes = line_management nodes,
 *  rels = circuit/route relations, subs = substations (Points {osm,name,lon,lat} or Overpass elements with center). */
export const SNAP_M = 300;    // endpoint/tap <-> substation match distance
export const BRIDGE_M = 50;   // gap bridged between loose ends of the same circuit
export const REGIONS = { KW: [43.33, -80.65, 43.55, -80.25], GTA: [43.55, -79.75, 43.90, -79.10] }; // S,W,N,E

const R = 6371000;
export function distM(a, b) {
  const r = Math.PI / 180, dl = (b.lat - a.lat) * r, dn = (b.lon - a.lon) * r;
  const h = Math.sin(dl / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dn / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const REF_RE = /^[A-Z]{1,3}\d{1,3}[A-Z]{1,2}$/;
function splitRefs(s) { return String(s || '').split(/[;,]/).map(x => x.trim()).filter(Boolean); }
function refsFromName(name) { // e.g. "B560V Bruce-Claireville" or "... F11C/F12C circuit"
  const out = [];
  for (const tok of String(name || '').split(/[\s/]+/)) if (REF_RE.test(tok)) out.push(tok);
  return out;
}
function kvOf(tags) { const v = String(tags?.voltage || '').split(';').map(Number).filter(x => x > 0); return v.length ? Math.max(...v) / 1000 : null; }
function regionOf(p) {
  for (const [k, [s, w, n, e]] of Object.entries(REGIONS)) if (p.lat >= s && p.lat <= n && p.lon >= w && p.lon <= e) return k;
  return null;
}
function normSubs(subs) {
  const out = [];
  for (const s of subs || []) {
    if (s.geometry?.coordinates) out.push({ name: s.properties?.name || null, lon: s.geometry.coordinates[0], lat: s.geometry.coordinates[1], osm: s.properties?.osm || null });
    else { const c = s.center || s; if (c.lat != null) out.push({ name: s.tags?.name || s.name || null, lon: c.lon, lat: c.lat, osm: s.type ? s.type + '/' + s.id : null }); }
  }
  return out.filter(s => s.name && !/junction tower/i.test(s.name)); // OH-UG junction towers are transition structures, not stations
}
function shortName(n) { return n ? n.replace(/\s+(Transformer Station|TS|SS|Switching Station)$/i, '').trim() : n; }

export function buildCircuits(lines, nodes, rels, subs) {
  const ways = (lines || []).filter(w => w.type === 'way' && Array.isArray(w.nodes) && Array.isArray(w.geometry) && w.nodes.length === w.geometry.length);
  const wayById = new Map(ways.map(w => [w.id, w]));
  const pos = new Map(); // osm node id -> {lon, lat}
  for (const w of ways) w.nodes.forEach((n, i) => pos.set(n, { lon: w.geometry[i].lon, lat: w.geometry[i].lat }));
  const lm = new Map(); for (const n of nodes || []) if (n.tags?.line_management) lm.set(n.id, n.tags.line_management);
  const S = normSubs(subs);
  const nearSub = p => { let best = null, bd = SNAP_M; for (const s of S) { const d = distM(p, s); if (d <= bd) { best = s; bd = d; } } return best; };

  // refs per way: relation membership wins over the way's own ref tag; name-only refs are flagged
  const wayRefs = new Map(); // way id -> {refs:[], fromName:bool}
  for (const w of ways) {
    const t = w.tags || {};
    if (t.ref && splitRefs(t.ref).some(r => REF_RE.test(r))) wayRefs.set(w.id, { refs: splitRefs(t.ref).filter(r => REF_RE.test(r)), fromName: false });
    else if (t.ref && refsFromName(t.ref).length) wayRefs.set(w.id, { refs: refsFromName(t.ref), fromName: true });
    else if (refsFromName(t.name).length) wayRefs.set(w.id, { refs: refsFromName(t.name), fromName: true });
  }
  for (const rel of rels || []) {
    if (rel.type !== 'relation') continue;
    const t = rel.tags || {};
    let rr = splitRefs(t.ref).filter(r => REF_RE.test(r)), fromName = false;
    if (!rr.length) { rr = refsFromName(t.name); fromName = true; }
    if (!rr.length) continue;
    for (const m of rel.members || []) if (m.type === 'way' && wayById.has(m.ref)) wayRefs.set(m.ref, { refs: rr, fromName });
  }
  const byRef = new Map();
  for (const [wid, v] of wayRefs) for (const r of v.refs) { if (!byRef.has(r)) byRef.set(r, { ways: [], fromName: false }); const e = byRef.get(r); e.ways.push(wayById.get(wid)); if (v.fromName) e.fromName = true; }
  const refsAtNode = new Map(); // node id -> Set(refs) across all circuits
  const endCount = new Map(); // node id -> Map(ref -> how many way ends of that ref are here)
  for (const [r, e] of byRef) for (const w of e.ways) {
    for (const n of w.nodes) { if (!refsAtNode.has(n)) refsAtNode.set(n, new Set()); refsAtNode.get(n).add(r); }
    for (const n of [w.nodes[0], w.nodes[w.nodes.length - 1]]) { if (!endCount.has(n)) endCount.set(n, new Map()); const m = endCount.get(n); m.set(r, (m.get(r) || 0) + 1); }
  }

  // graph degree per ref (shared node ids), to tell a ref ENDING at a node from a way split along a shared corridor
  const refDeg = new Map();
  for (const [r, e] of byRef) {
    const d = new Map(); const bump = (x, y) => { if (x !== y) d.set(x, (d.get(x) || 0) + 1); };
    for (const w of e.ways) for (let i = 1; i < w.nodes.length; i++) { bump(w.nodes[i - 1], w.nodes[i]); bump(w.nodes[i], w.nodes[i - 1]); }
    refDeg.set(r, d);
  }
  const endsHere = (n, r) => (refDeg.get(r)?.get(n) || 0) <= 1;
  const circuits = [];
  for (const [ref, e] of [...byRef].sort((a, b) => a[0].localeCompare(b[0]))) {
    const adj = new Map(); const link = (a, b) => { if (a === b) return; if (!adj.has(a)) adj.set(a, new Set()); if (!adj.has(b)) adj.set(b, new Set()); adj.get(a).add(b); adj.get(b).add(a); };
    let km = 0; const kvs = [];
    for (const w of e.ways) {
      for (let i = 1; i < w.nodes.length; i++) { link(w.nodes[i - 1], w.nodes[i]); km += distM(pos.get(w.nodes[i - 1]), pos.get(w.nodes[i])) / 1000; }
      const k = kvOf(w.tags); if (k) kvs.push(k);
    }
    const deg = n => adj.get(n)?.size || 0;
    // bridge loose ends closer than BRIDGE_M
    let loose = [...adj.keys()].filter(n => deg(n) === 1);
    for (let i = 0; i < loose.length; i++) for (let j = i + 1; j < loose.length; j++) {
      const a = loose[i], b = loose[j];
      if (deg(a) === 1 && deg(b) === 1 && !adj.get(a).has(b) && distM(pos.get(a), pos.get(b)) < BRIDGE_M) link(a, b);
    }
    // components
    const comp = new Map(); let nc = 0;
    for (const s of adj.keys()) { if (comp.has(s)) continue; const st = [s]; comp.set(s, nc); while (st.length) { const x = st.pop(); for (const y of adj.get(x)) if (!comp.has(y)) { comp.set(y, nc); st.push(y); } } nc++; }
    const endNode = n => {
      const p = pos.get(n), s = nearSub(p);
      if (s) return { station: shortName(s.name), station_full: s.name, open: false, lon: p.lon, lat: p.lat, osm: 'node/' + n, snap_m: Math.round(distM(p, s)), ...(lm.get(n) === 'termination' ? { termination: true } : {}) };
      return { station: null, open: true, est: true, lon: p.lon, lat: p.lat, osm: 'node/' + n };
    };
    // endpoints: degree-1 nodes, plus line_management=termination nodes (circuit terminals inside a station, e.g. F11C/F12C at Freeport SS)
    const ends = [...adj.keys()].filter(n => deg(n) === 1 || lm.get(n) === 'termination').map(endNode);
    const taps = [];
    for (const n of adj.keys()) {
      const l = lm.get(n), p = pos.get(n);
      // other refs that END here (parallel circuits sharing towers along a corridor are not taps)
      const others = [...(endCount.get(n) || new Map()).keys()].filter(r => r !== ref && endsHere(n, r)).sort();
      const isTap = deg(n) >= 3 || l === 'branch' || l === 'split' || others.length > 0; // T-junction: another ref ends at this node
      if (!isTap) continue;
      if (nearSub(p)) continue;
      // graph-degree taps in areas with few line_management tags are inferred -> est
      taps.push({ lon: p.lon, lat: p.lat, osm: 'node/' + n, refs: others, ...(l ? { line_management: l } : { est: true }) });
    }
    // order ends: matched stations first, then by longitude
    ends.sort((a, b) => (a.open - b.open) || (a.lon - b.lon));
    const from = ends[0] || null, to = ends.length > 1 ? ends[ends.length - 1] : null;
    const openEnds = ends.filter(x => x.open).length;
    const pts = [...adj.keys()].map(n => pos.get(n));
    const region = pts.map(regionOf).find(Boolean) || null;
    const est = openEnds > 0 || ends.length !== 2 || e.fromName || nc > 2;
    circuits.push({ ref, kv: kvs.length ? Math.max(...kvs) : null, region, from, to, ends, taps, km_drawn: Math.round(km * 10) / 10, ways: e.ways.length, components: nc,
      ref_from_name: e.fromName || undefined, src: 'osm', est });
  }
  return circuits;
}
