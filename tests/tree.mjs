// HL 08: registry tree model tests (Node, no browser). Prints TREE PASS / exits 1.
import { readFileSync } from 'node:fs';
import { buildTree, osmEntities, count, pathIndex, filterTree, leaves, findById, textMatch } from '../js/ui/tree.js';

const J = f => JSON.parse(readFileSync(new URL('../data/' + f, import.meta.url), 'utf8'));
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.error('FAIL: ' + msg); } };

const reg = J('registry.json'), lines = J('lines.geojson'), subs = J('substations.geojson');
const root = buildTree(reg.entities);
const roots = [...root.children.keys()];
for (const r of ['Generation', 'Transmission', 'Interties', 'Stations', 'Planned', 'History']) ok(roots.includes(r), 'root children include ' + r);
ok(root.name === 'HKONT' && root.path.length === 0 && root.children instanceof Map, 'root shape');
ok(count(root) === reg.entities.length, 'count(root) === registry size, got ' + count(root));
ok(count(root) === reg.entities.length, 'count equals entity count');

const { toId, toPath } = pathIndex(reg.entities);
ok(toPath.get('br:BUC-LON') === 'HKONT\\Transmission\\230 kV\\BUC-LON', 'toPath br:BUC-LON, got ' + toPath.get('br:BUC-LON'));
let rt = 0;
for (const [p, id] of toId) { const back = toPath.get(id); if (back === 'HKONT\\' + p) rt++; }
ok(rt === toId.size && toId.size === reg.entities.length, 'toId round-trips via toPath (' + rt + '/' + toId.size + ')');
ok(toId.get('Transmission\\230 kV\\BUC-LON') === 'br:BUC-LON', 'toId lookup');

const onlyBranches = filterTree(root, e => e.type === 'branch');
const lb = leaves(onlyBranches);
ok(lb.length > 0 && lb.every(n => n.entity.type === 'branch'), 'filterTree keeps only branches');
ok(lb.length === reg.entities.filter(e => e.type === 'branch').length, 'filterTree branch count');
ok(count(root) === reg.entities.length, 'filterTree does not mutate input');
ok(count(filterTree(root, () => false)) === 0, 'filterTree empty');

// insertion order preserved
ok(roots[0] === reg.entities[0].path[0], 'insertion order kept');

// OSM entities
const osm = osmEntities(lines, subs);
ok(osm.length === lines.features.length + subs.features.length, 'osm entity count ' + osm.length);
ok(osm.filter(e => e.type === 'osmline').length === 3100 && osm.filter(e => e.type === 'sub').length === subs.features.length, 'osm types');
ok(osm.every(e => e.id.startsWith('osm:') && e.lon != null && e.lat != null), 'osm ids and positions');
const full = buildTree([...reg.entities, ...osm]);
ok(count(full) === reg.entities.length + osm.length, 'full tree count ' + count(full));
const fullLeaves = leaves(full);
ok(new Set(fullLeaves.map(n => n.id)).size === fullLeaves.length, 'every leaf reachable once (no lost duplicate names)');
ok(findById(full, 'br:BUC-LON')?.name === 'BUC-LON', 'findById');
ok(full.children.has('OSM lines') && full.children.has('OSM substations'), 'virtual OSM roots');

// text filter helper
ok(textMatch({ id: 'br:BUC-LON', path: ['Transmission', '230 kV', 'BUC-LON'] }, 'buc'), 'textMatch');
ok(!textMatch({ id: 'br:BUC-LON', path: ['Transmission'] }, 'pickering'), 'textMatch negative');
ok(textMatch(null, ''), 'empty query matches');

if (fails) { console.error(fails + ' failure(s)'); process.exit(1); }
console.log('TREE PASS');
