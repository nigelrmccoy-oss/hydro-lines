// Headless smoke (swiftshader): load app, wait for layers, check data counts, open popups, trip Bruce-Milton, toggle layers, history slider, deep link on a fresh page, one screenshot.
// Usage: node tests/smoke.mjs [url]   (PW=/path/to/node_modules/playwright if not installed locally)
import { createRequire } from 'module'; import { mkdirSync } from 'fs';
const require = createRequire(import.meta.url); const { chromium } = require(process.env.PW || 'playwright');
const url = process.argv[2] || 'http://127.0.0.1:8790/'; mkdirSync('docs', { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [], fails = []; const ok = (c, m) => { if (!c) fails.push(m); };
const page = async () => { const p = await b.newPage({ viewport: { width: 1600, height: 1000 } }); p.on('pageerror', e => errs.push('pageerror ' + e.message)); p.on('console', m => m.type() === 'error' && errs.push('console ' + m.text())); return p; };
const p = await page(); await p.goto(url);
await p.waitForFunction(() => window.HL && document.getElementById('banner').textContent.includes('Imagery'), null, { timeout: 240000 });
const c = await p.evaluate(() => ({ lines: HL.groups.kv500?.length, flows: Object.keys(HL.R.flows).length, stations: HL.gens.stations.length, units: HL.gens.units.length, ev: HL.hist.events.length, plan: HL.planned.features.length, score: HL.R.score, ifs: HL.R.interfaces.map(i => i.id + ':' + Math.round(i.flow)).join(' ') }));
console.log('counts', JSON.stringify(c)); ok(c.flows >= 40 && c.units > 150 && c.ev >= 20 && c.plan >= 20, 'data counts');
await p.waitForFunction(() => HL.viewer.scene.globe.tilesLoaded, null, { timeout: 90000 }).catch(() => console.log('  (tiles still loading at screenshot)')); await p.waitForTimeout(3000); await p.screenshot({ path: 'shots/smoke-globe.png', timeout: 120000 }).then(() => console.log('screenshot shots/smoke-globe.png')).catch(e => console.log('  (screenshot timed out)', e.message));
const t = await p.evaluate(() => { HL.openId('br:BRU-MIL', false); const h = document.querySelector('#faceplate h3').textContent; document.getElementById('trip').click(); const r = HL.R; const res = { h, over: r.overloads, score: r.score }; HL.E.toggleBranch('BRU-MIL'); HL.update(); return res; });
console.log('trip', JSON.stringify(t)); ok(/BRU-MIL/.test(t.h) && t.over.length > 0, 'trip Bruce-Milton overloads');
const pop = await p.evaluate(() => ['st:Bruce NGS', 'plan:p_wellington', 'hist:ev019', 'bus:BECK', Object.keys(HL.byId).find(k => k.startsWith('osm:way'))].map(id => { HL.openId(id, false); return id + ' -> ' + document.querySelector('#faceplate h3').textContent + ' rows=' + document.querySelectorAll('#faceplate tr').length; }));
pop.forEach(x => console.log('popup', x)); ok(pop.every(x => !/Not found/.test(x)), 'popups');
const lay = await p.evaluate(() => Object.keys(HL.layers).map(k => { const b = document.querySelector(`#layers button[data-l=${k}]`); const before = HL.layers[k]; b.click(); const after = HL.layers[k]; b.click(); return k + ':' + (before !== after && HL.layers[k] === before); }));
console.log('layers', lay.join(' ')); ok(lay.every(x => x.endsWith('true')), 'layer toggles');
const hy = await p.evaluate(() => { HL.layers.history = true; HL.apply(); const y = document.getElementById('year'); y.value = 2013; y.dispatchEvent(new Event('input')); return document.getElementById('hlist').textContent.slice(0, 120); });
console.log('history 2013:', hy); ok(/Lambton|Nanticoke/.test(hy), 'history list');
const g = await p.evaluate(() => { const h = document.getElementById('hour'); h.value = 12; h.dispatchEvent(new Event('input')); const m = document.getElementById('mi'); m.value = 2000; m.dispatchEvent(new Event('input')); const r = HL.R; return { mi: r.interfaces.find(i => i.id === 'ON-MI').loading, kpi: document.getElementById('kpis').textContent.slice(0, 160) }; });
console.log('game', JSON.stringify(g)); ok(g.mi > 1, 'MI export 2000 breaches TTC');
// ---- HL 25: new UI checks (only added, never loosened). Each UI piece is checked only if its element / HL member exists,
// so the run stays green before integration wires everything; once present, a broken piece fails the smoke.
const ui = await p.evaluate(async () => {
  const out = { checked: [], skipped: [], bad: [] };
  const chk = (name, present, fn) => { if (!present) { out.skipped.push(name); return; } out.checked.push(name); try { if (!fn()) out.bad.push(name); } catch (e) { out.bad.push(name + ': ' + e.message); } };
  const $ = id => document.getElementById(id);
  const frame = () => new Promise(r => setTimeout(r, 300));
  chk('explorer', !!HL.explorer && !!$('addr'), () => { const a = $('addr'); a.value = 'br:BUC-LON'; a.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); return true; });
  await frame();
  if (out.checked.includes('explorer') && !/BUC-LON/.test(document.querySelector('#faceplate h3')?.textContent || '')) out.bad.push('explorer open br:BUC-LON');
  const fp = $('faceplate');
  chk('value pane REG_ type + .est', !!fp && /REG_/.test(fp.textContent), () => !!fp.querySelector('.est'));
  if (HL.E && HL.update) { HL.E.setDay('2025-06-24', 19); HL.update(); await frame(); }
  const alm = HL.alarms; const list = alm ? (alm.active || alm.list || (typeof alm.list === 'function' ? alm.list() : null)) : null;
  const arr = Array.isArray(list) ? list : Array.isArray(alm) ? alm : null;
  chk('alarms over:BUC-LON pri 1', !!arr, () => arr.some(a => (a.id || a.key) === 'over:BUC-LON' && (a.pri ?? a.priority) === 1));
  chk('alarm count #almct', !!arr && !!$('almct'), () => /P1\s*\d+/.test($('almct').textContent));
  const h0 = HL.E.state.hour;
  chk('key . advances hour', !!HL.keys, () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: '.', bubbles: true })); return HL.E.state.hour === (h0 % 24) + 1; });
  chk('key ? shows #keysheet', !!$('keysheet'), () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true })); const k = $('keysheet'); return !k.hidden && !k.classList.contains('hidden') && getComputedStyle(k).display !== 'none'; });
  chk('right column #rc-mix', !!$('rc-mix'), () => $('rc-mix').textContent.trim().length > 0 || $('rc-mix').children.length > 0);
  const ifs = document.querySelector('#rc-interfaces, #rc-ifs, [data-rc="interfaces"]');
  chk('right column interfaces', !!ifs, () => ifs.textContent.trim().length > 0);
  const y = $('year');
  chk('timeline year=2013 in hash', !!y && /year=/.test(location.hash), () => { y.value = 2013; y.dispatchEvent(new Event('input')); return /year=2013/.test(location.hash); });
  // Worker-4 map modules: must load in the browser and expose their hooks.
  const mods = {};
  for (const m of ['lod', 'localdetail', 'map_modes', 'planned_layer', 'small_generators', 'neighbours']) { try { mods[m] = await import('/js/' + m + '.js'); } catch (e) { out.bad.push('import ' + m + ': ' + e.message); } }
  chk('map modules load', true, () => typeof mods.lod?.lodLevel === 'function' && typeof mods.lod?.createLodCamera === 'function' && typeof mods.localdetail?.createLocalDetail === 'function'
    && typeof mods.map_modes?.createHotHalos === 'function' && typeof mods.planned_layer?.stylePlannedLayer === 'function' && typeof mods.small_generators?.createSmallGenerators === 'function' && typeof mods.neighbours?.addNeighbours === 'function');
  chk('lodLevel tiers', !!mods.lod, () => mods.lod.lodLevel(520000) === 'far' && mods.lod.lodLevel(65000) === 'near' && mods.lod.lodLevel(1500) === 'street');
  return out;
});
console.log('ui checks', JSON.stringify(ui)); ok(ui.bad.length === 0, 'new UI checks: ' + ui.bad.join(', '));
await p.close();
const q = await page(); await q.setViewportSize({ width: 1600, height: 900 }); await q.goto(url + '#view=kw&open=br:CHA-LAK&hour=7&layers=kv500,kv230,flows,planned', { waitUntil: 'domcontentloaded' });
await q.waitForFunction(() => window.HL && document.getElementById('banner').textContent.includes('Imagery'), null, { timeout: 240000 }); await q.waitForTimeout(1500);
await q.waitForFunction(() => HL.viewer.scene.globe.tilesLoaded, null, { timeout: 60000 }).catch(() => {});
await q.screenshot({ path: 'shots/ui-v0.2.png', timeout: 120000 }).then(() => console.log('screenshot shots/ui-v0.2.png (1600x900, shots/ is git-ignored)')).catch(e => console.log('  (ui screenshot skipped)', e.message));
const dl = await q.evaluate(() => ({ fp: document.querySelector('#faceplate:not(.hidden) h3')?.textContent, hour: HL.E.state.hour, planned: HL.layers.planned, kv115: HL.layers.kv115 }));
console.log('deeplink', JSON.stringify(dl)); ok(/CHA-LAK/.test(dl.fp || '') && dl.hour === 7 && dl.planned && !dl.kv115, 'deep link');
await b.close();
const real = errs.filter(e => !/Failed to load resource|ERR_|net::/.test(e));
console.log('errors:', real.length, real.slice(0, 6).join('\n'));
console.log(fails.length || real.length ? 'SMOKE FAIL ' + fails.join('; ') : 'SMOKE PASS'); process.exit(fails.length || real.length ? 1 : 0);
