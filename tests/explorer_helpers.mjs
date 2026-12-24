// Worker check: explorer view/watch/value helpers + value pane + inset pure functions (Node, no browser).
import { readFileSync } from 'node:fs';
import { viewPredicate, loadWatch, saveWatch, makeValueFn, WATCH_KEY } from '../js/ui/explorer.js';
import { regType, toRegeditHtml, valueRow, estBadge } from '../js/ui/value_pane.js';
import { insetSvg, nextRegion, normRegion, REGIONS } from '../js/ui/inset.js';
import { activeList, alarmRegId } from '../js/ui/alarmsview.js';

const J = f => JSON.parse(readFileSync(new URL('../data/' + f, import.meta.url), 'utf8'));
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.error('FAIL: ' + m); } };

// in-view predicate (degrees)
const kw = { west: -80.8, south: 43.1, east: -80.1, north: 43.7 };
const ents = J('registry.json').entities;
const inKw = ents.filter(viewPredicate(kw));
ok(inKw.length > 0 && inKw.length < ents.length, 'KW rect keeps some but not all (' + inKw.length + ')');
ok(!inKw.some(e => e.id === 'st:Pickering NGS' || e.id === 'st:Darlington NGS'), 'Pickering/Darlington not in KW view');
ok(ents.filter(viewPredicate(null)).length === ents.length, 'undefined rect -> all');
ok(!viewPredicate(kw)({ lon: null, lat: 43.3 }), 'missing lon excluded');
ok(viewPredicate({ west: 170, south: -10, east: -170, north: 10 })({ lon: 179, lat: 0 }), 'dateline wrap');

// watch storage: ids only
const mem = new Map();
const storage = { getItem: k => mem.has(k) ? mem.get(k) : null, setItem: (k, v) => mem.set(k, v) };
ok(loadWatch(storage).length === 0, 'empty watch');
saveWatch(storage, ['br:BUC-LON', 'st:Bruce NGS', 'br:BUC-LON', 5]);
ok(mem.get(WATCH_KEY) === '["br:BUC-LON","st:Bruce NGS"]', 'watch stores ids only: ' + mem.get(WATCH_KEY));
ok(loadWatch(storage).join() === 'br:BUC-LON,st:Bruce NGS', 'watch reload');
mem.set(WATCH_KEY, '{bad'); ok(loadWatch(storage).length === 0, 'bad json -> []');

// value fn
const vf = makeValueFn({ R: { loading: { 'BUC-LON': 0.85 } }, E: { state: { mw: {}, out: new Set() } }, gens: J('generators.json'), planned: J('planned.geojson') });
ok(vf('br:BUC-LON')?.text === '85%', 'branch % value');
const someplan = J('planned.geojson').features[0].properties;
ok(/^ISD \d{4}/.test(vf('plan:' + someplan.id)?.text || '') || someplan.isd == null, 'planned ISD');

// value pane
ok(regType('string') === 'REG_SZ' && regType('MW') === 'REG_DWORD' && regType('date') === 'REG_DATE' && regType('lonlat') === 'REG_GEO' && regType('url') === 'REG_LINK' && regType('tag') === 'REG_MULTI_SZ' && regType('MW', { sim: true }) === 'REG_SIM', 'regType map');
const html = '<h3>BUC-LON · 230 kV corridor</h3><table><tr><td>limit</td><td>MW</td><td>900 MW <span class="est">ESTIMATE</span></td></tr><tr><td>flow (model)</td><td>MW</td><td>768 MW</td></tr><tr><td colspan="3">x</td></tr></table>';
const conv = toRegeditHtml(html);
ok(conv.includes('<td class="vt">REG_DWORD</td><td>900 MW <span class="est">EST</span>'), 'limit row -> REG_DWORD + EST');
ok(conv.includes('flow (model)</td><td class="vt">REG_SIM'), 'flow row -> REG_SIM');
ok(conv.includes('colspan="4"'), 'colspan widened');
ok(toRegeditHtml(conv) === conv, 'conversion idempotent');
ok(valueRow('a', '1', 'int').split('<td').length === 5 && estBadge(true).includes('>EST<'), 'valueRow 4 cells');

// inset
ok(nextRegion(null) === 'KW' && nextRegion('KW') === 'GTA' && nextRegion('GTA') === 'Niagara' && nextRegion('Niagara') === null, 'L cycle order');
ok(normRegion('kw') === 'KW' && normRegion('off') === null, 'normRegion');
const model = J('grid_model.json');
const svg = insetSvg('KW', { flows: { 'MID-PRE': 768 }, loading: { 'MID-PRE': 0.853 } }, model);
ok(svg.includes('data-br="MID-PRE"') && svg.includes('768 MW 85%'), 'KW inset MID-PRE label');
ok(svg.includes('Wellington TS (plan)'), 'planned overlay');
ok(Object.keys(REGIONS).length === 3 && insetSvg('GTA', null, model).includes('TRAFALGAR'), 'GTA region');

// alarms helpers
ok(activeList({ active: [{ key: 'x' }] }).length === 1 && activeList(null).length === 0, 'activeList');
ok(alarmRegId({ key: 'over:BUC-LON', obj: 'BUC-LON' }) === 'br:BUC-LON', 'alarm branch id');

if (fails) { console.error(fails + ' failure(s)'); process.exit(1); }
console.log('EXPLORER HELPERS PASS');
