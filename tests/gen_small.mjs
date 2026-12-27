import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const file = path.resolve('data/gen_small.json');
const doc = JSON.parse(fs.readFileSync(file, 'utf8'));

assert.equal(typeof doc.note, 'string', 'note must be string');
assert.equal(typeof doc.accessed, 'string', 'accessed must be string');
assert.ok(Array.isArray(doc.units), 'units must be array');

const inKW = (lat, lon) => lat >= 43.33 && lat <= 43.55 && lon >= -80.65 && lon <= -80.25;
const inGTA = (lat, lon) => lat >= 43.55 && lat <= 43.90 && lon >= -79.75 && lon <= -79.10;

let kw = 0, gta = 0;
function checkNoSupplier(obj) {
  if (!obj || typeof obj !== 'object') return;
  for (const [k, v] of Object.entries(obj)) {
    assert.ok(!k.toLowerCase().includes('supplier'), 'forbidden key: ' + k);
    if (v && typeof v === 'object') checkNoSupplier(v);
  }
}
checkNoSupplier(doc);

for (const u of doc.units) {
  assert.ok(Number.isFinite(u.lat) && Number.isFinite(u.lon), 'non-finite coords for ' + u.id);
  const k = inKW(u.lat, u.lon);
  const g = inGTA(u.lat, u.lon);
  assert.ok(k || g, 'unit ' + u.id + ' outside KW/GTA bbox: ' + u.lat + ',' + u.lon);
  if (k) kw++; else gta++;
  if (u.pos_est) {
    assert.ok(Array.isArray(u.src) && u.src.includes('ieso_acgl'), 'pos_est unit ' + u.id + ' must include ieso_acgl');
  }
}

console.log('KW=' + kw + ' GTA=' + gta + ' total=' + doc.units.length);
console.log('GENSMALL PASS');
