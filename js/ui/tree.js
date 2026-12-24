// HL 08: Explorer tree model (pure, DOM-free, no Cesium).
// Turns registry.json entities (+ OSM lines/substations) into a nested tree and path<->id lookups.

export const ROOT_NAME = 'HKONT';
export const SEP = '\\';

const mkNode = (name, path) => ({ name, path, children: new Map(), ids: [] });

/** entities: [{ id, path:[...], ... }] -> root { name:'HKONT', path:[], children: Map(name -> node), ids: [] }.
 *  Each entity is inserted along path (last element = leaf; leaf nodes carry id + entity). Insertion order kept. */
export function buildTree(entities) {
  const root = mkNode(ROOT_NAME, []);
  for (const e of entities || []) {
    if (!e || !Array.isArray(e.path) || !e.path.length) continue;
    let node = root;
    e.path.forEach((raw, i) => {
      const name = String(raw);
      let child = node.children.get(name);
      if (!child) { child = mkNode(name, [...node.path, name]); node.children.set(name, child); }
      node = child;
      if (i === e.path.length - 1) {
        if (node.id == null) { node.id = e.id; node.entity = e; }
        else if (!node.ids.includes(e.id)) node.ids.push(e.id); // same path twice: keep first, remember the rest
      }
    });
  }
  return root;
}

const firstCoord = g => {
  if (!g || !g.coordinates) return null;
  let c = g.coordinates;
  while (Array.isArray(c) && Array.isArray(c[0])) c = c[0];
  return Array.isArray(c) && c.length >= 2 ? c : null;
};
const feats = fc => Array.isArray(fc) ? fc : (fc && Array.isArray(fc.features) ? fc.features : []);

/** lines/subs: FeatureCollections (or arrays of features) -> extra entities for OSM lines and substations.
 *  Duplicate leaf names inside the same folder get " (osm id)" appended. */
export function osmEntities(lines, subs) {
  const out = [];
  const add = (list, folder, nameOf, kvOf, type) => {
    const seen = new Map(); // "kv|leaf" -> count
    for (const f of list) {
      const p = f && f.properties ? f.properties : {};
      if (!p.osm) continue;
      const kv = kvOf(p), base = String(nameOf(p) || p.osm), key = kv + '|' + base;
      const n = seen.get(key) || 0; seen.set(key, n + 1);
      const leaf = n ? base + ' (' + p.osm + ')' : base;
      const c = firstCoord(f.geometry);
      out.push({ id: 'osm:' + p.osm, path: [folder, kv + ' kV', leaf], type, lon: c ? c[0] : null, lat: c ? c[1] : null, src: ['osm'], osm: p.osm, kv });
    }
  };
  add(feats(lines), 'OSM lines', p => p.ref || p.name, p => Math.max(...(Array.isArray(p.kvs) && p.kvs.length ? p.kvs : [p.kv || 0])), 'osmline');
  add(feats(subs), 'OSM substations', p => p.name, p => p.kv || 115, 'sub');
  return out;
}

export const isLeaf = node => !!node && node.id != null;

/** Number of leaves under node (a leaf counts itself). */
export function count(node) {
  if (!node) return 0;
  let n = isLeaf(node) ? 1 : 0;
  for (const c of node.children.values()) n += count(c);
  return n;
}

/** -> { toId: Map('Transmission\\230 kV\\BUC-LON' -> id), toPath: Map(id -> 'HKONT\\Transmission\\230 kV\\BUC-LON') } */
export function pathIndex(entities) {
  const toId = new Map(), toPath = new Map();
  for (const e of entities || []) {
    if (!e || !Array.isArray(e.path)) continue;
    const key = e.path.map(String).join(SEP);
    if (!toId.has(key)) toId.set(key, e.id);
    if (!toPath.has(e.id)) toPath.set(e.id, [ROOT_NAME, ...e.path.map(String)].join(SEP));
  }
  return { toId, toPath };
}

/** New tree with only leaves where pred(entity) is true; folders left empty are dropped. Input is not mutated. */
export function filterTree(root, pred) {
  const walk = node => {
    const copy = mkNode(node.name, [...node.path]);
    if (isLeaf(node) && pred(node.entity)) { copy.id = node.id; copy.entity = node.entity; }
    for (const [name, child] of node.children) {
      const c = walk(child);
      if (isLeaf(c) || c.children.size) copy.children.set(name, c);
    }
    return copy;
  };
  return root ? walk(root) : mkNode(ROOT_NAME, []);
}

/** Depth-first list of leaf nodes under node, in tree order. */
export function leaves(node, out = []) {
  if (!node) return out;
  if (isLeaf(node)) out.push(node);
  for (const c of node.children.values()) leaves(c, out);
  return out;
}

/** Find the leaf with this id (or null). */
export function findById(node, id) {
  if (!node || id == null) return null;
  if (node.id === id) return node;
  for (const c of node.children.values()) { const f = findById(c, id); if (f) return f; }
  return null;
}

/** Case-insensitive text match on a leaf: id, type and every path element. Empty query matches all. */
export function textMatch(entity, q) {
  const s = String(q || '').trim().toLowerCase();
  if (!s) return true;
  if (!entity) return false;
  const hay = [entity.id, entity.type, ...(entity.path || [])].map(x => String(x ?? '').toLowerCase()).join(' ');
  return s.split(/\s+/).every(w => hay.includes(w));
}
