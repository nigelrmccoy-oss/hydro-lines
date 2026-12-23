// HL 28: pure tier + selection tests. Usage: node tests/lod.mjs
import { LOD, lodLevel, kv115Allowed, altText } from '../js/lod.js';
import { selectRefLabels, capTowers, refCandidates, vertexTowers, movedEnough, MAX_REF_LABELS, MAX_TOWERS } from '../js/localdetail.js';
import { readFileSync, existsSync } from 'fs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok   ' : '  FAIL ') + m); if (!c) fails++; };

ok(LOD.far === 4e5 && LOD.mid === 1.5e5 && LOD.near === 1.5e4 && LOD.local === 2e3, 'LOD thresholds');
const cases = [[1999, 'street'], [2000, 'local'], [14999, 'local'], [15000, 'near'], [149999, 'near'], [150000, 'mid'], [399999, 'mid'], [400000, 'far'], [520000, 'far'], [65000, 'near']];
for (const [h, want] of cases) ok(lodLevel(h) === want, 'lodLevel(' + h + ') = ' + lodLevel(h) + ' (want ' + want + ')');
ok(!kv115Allowed('far') && !kv115Allowed('mid') && kv115Allowed('near') && kv115Allowed('local') && kv115Allowed('street'), 'kv115 hidden far/mid, shown near and below');
ok(altText(520000) === 'alt 520 km far', 'altText far: ' + altText(520000));

const items = Array.from({ length: 400 }, (_, i) => ({ id: i, len: (i * 37) % 400 }));
const sel = selectRefLabels(items);
ok(sel.length === MAX_REF_LABELS && MAX_REF_LABELS === 150, 'label selection capped at 150 (' + sel.length + ')');
const minSel = Math.min(...sel.map(s => s.len)), maxDropped = Math.max(...items.filter(s => !sel.includes(s)).map(s => s.len));
ok(minSel >= maxDropped, 'label selection prefers longer ways');
ok(selectRefLabels(items.slice(0, 10)).length === 10, 'fewer than 150 kept as is');

const towers = Array.from({ length: 10000 }, (_, i) => ({ lon: i, lat: 0 }));
ok(capTowers(towers).length === MAX_TOWERS && MAX_TOWERS === 5000, 'tower cap 5000 on synthetic 10k set');

ok(!movedEnough([0, 0, 1, 1], [0.1, 0, 1.1, 1]) && movedEnough([0, 0, 1, 1], [0.5, 0, 1.5, 1]), 'rebuild threshold 30% of view width');

if (existsSync('data/lines.geojson')) {
  const lines = JSON.parse(readFileSync('data/lines.geojson', 'utf8'));
  const kw = [-80.65, 43.33, -80.25, 43.55];
  const cands = refCandidates({ lines }, kw);
  const refs = cands.map(c => c.ref);
  console.log('  KW ref candidates:', cands.length, refs.slice(0, 12).join(' '));
  ok(refs.some(r => /D7F|D9F/.test(r)), 'KW ref candidates include D7F/D9F');
  const vt = vertexTowers(lines, [-80.60, 43.40, -80.52, 43.46]);
  console.log('  Detweiler-area vertex towers:', vt.length);
  ok(vt.length > 0 && vt.every(t => t.pos_est && t.height_est), 'vertex towers flagged pos_est/height_est');
  const all = vertexTowers(lines, null);
  ok(all.length <= 5000, 'province vertex towers capped (' + all.length + ')');
}
if (existsSync('data/circuits.json')) {
  const cj = JSON.parse(readFileSync('data/circuits.json', 'utf8'));
  const circuits = Array.isArray(cj) ? cj : cj.circuits;
  console.log('  circuits.json present:', circuits?.length);
}

console.log(fails ? 'LOD FAIL ' + fails : 'LOD PASS');
process.exit(fails ? 1 : 0);

