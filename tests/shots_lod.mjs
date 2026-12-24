// HL 28b (optional): LOD tier screenshots, SWO style. Writes shots/lod-NN-<name>.png (git-ignored).
// Usage: flock /tmp/nigian-heavy-tests.lock timeout 900 node tests/shots_lod.mjs [url]
import { createRequire } from 'module'; import { mkdirSync } from 'fs';
const require = createRequire(import.meta.url); const { chromium } = require(process.env.PW || 'playwright');
const url = (process.argv[2] || 'http://127.0.0.1:8790/') + '?nohome'; mkdirSync('shots', { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1600, height: 900 } });
await p.goto(url);
await p.waitForFunction(() => window.HL && document.getElementById('banner').textContent.includes('Imagery'), null, { timeout: 240000 });
const setView = (lon, lat, h, pitch = -60) => p.evaluate(([lon, lat, h, pitch]) => { const C = window.Cesium; HL.viewer.camera.setView({ destination: C.Cartesian3.fromDegrees(lon, lat, h), orientation: { heading: 0, pitch: C.Math.toRadians(pitch) } }); }, [lon, lat, h, pitch]);
const stops = [
  ['01-ontario', -80.6, 40.2, 5.2e5, -50],
  ['02-kw', -80.45, 43.2, 6.5e4, -45],
  ['03-detweiler-8km', -80.5595, 43.4282, 8000, -60],
  ['04-detweiler-street-1.5km', -80.5595, 43.4282, 1500, -45],
];
for (const [name, lon, lat, h, pitch] of stops) {
  await setView(lon, lat, h, pitch);
  await p.waitForFunction(() => HL.viewer.scene.globe.tilesLoaded, null, { timeout: 60000 }).catch(() => {});
  await p.waitForTimeout(4000);
  const info = await p.evaluate(() => ({ alt: document.getElementById('lodAlt')?.textContent || null, h: Math.round(HL.viewer.camera.positionCartographic.height) }));
  await p.screenshot({ path: 'shots/lod-' + name + '.png', timeout: 120000 }).then(() => console.log('shot', name, JSON.stringify(info))).catch(e => console.log('shot failed', name, e.message));
}
await b.close();

