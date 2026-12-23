// HL 26: build data/circuits.json (circuit endpoints + taps, KW + GTA) from data/raw/osm_line_nodes_kwgta.json and osm_circuit_rels_kwgta.json.
// Usage: node tools/build_circuits.mjs
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { buildCircuits } from '../js/circuits.js';
const U = p => new URL('../' + p, import.meta.url);
const LN = 'data/raw/osm_line_nodes_kwgta.json', RL = 'data/raw/osm_circuit_rels_kwgta.json';
if (!existsSync(U(LN))) { console.error('missing ' + LN + ' (run: python3 tools/fetch_osm.py line_nodes_kwgta circuit_rels_kwgta)'); process.exit(2); }
const raw = JSON.parse(readFileSync(U(LN)));
const rels = existsSync(U(RL)) ? JSON.parse(readFileSync(U(RL))).elements : [];
const lines = raw.elements.filter(e => e.type === 'way' && e.tags?.power === 'line');
const nodes = raw.elements.filter(e => e.type === 'node' && e.tags?.line_management);
const subsRaw = raw.elements.filter(e => e.tags?.power === 'substation');
const subsGeo = JSON.parse(readFileSync(U('data/substations.geojson'))).features;
const circuits = buildCircuits(lines, nodes, rels, [...subsRaw, ...subsGeo]);
const osm_base = raw.osm3s?.timestamp_osm_base || null;
writeFileSync(U('data/circuits.json'), JSON.stringify({ note: 'HL 26: circuit endpoints (terminal station or open end) and taps per circuit ref, KW + GTA, from public OSM only. Open ends, name-only refs and split graphs are flagged est:true. © OpenStreetMap contributors (ODbL).',
  osm_base, generated: new Date().toISOString().slice(0, 10), circuits }, null, 1) + String.fromCharCode(10));
const sum = reg => { const c = circuits.filter(x => !reg || x.region === reg); return { refs: c.length, both: c.filter(x => x.from && x.to && !x.from.open && !x.to.open).length, open: c.reduce((s, x) => s + x.ends.filter(e => e.open).length, 0), taps: c.reduce((s, x) => s + x.taps.length, 0) }; };
for (const reg of ['KW', 'GTA', null]) { const s = sum(reg); console.log((reg || 'all') + ': refs ' + s.refs + ', ended both sides ' + s.both + ', open ends ' + s.open + ', taps ' + s.taps); }
