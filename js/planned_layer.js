/** HL 20: planned layer styling (amber dashed lines, hollow amber squares, "name · ISD" labels).
 *  Restyles the entities main.js already created (groups.planned) so picking, byId and the layer toggle keep working. */
import { PALETTE } from './palette.js';
const C = globalThis.Cesium;

let squareImg = null;
/** 16x16 hollow amber square, drawn once. */
export function hollowSquareImage() {
  if (squareImg) return squareImg;
  const c = document.createElement('canvas'); c.width = 16; c.height = 16;
  const g = c.getContext('2d'); g.strokeStyle = '#ffb84d'; g.lineWidth = 2.5; g.strokeRect(2, 2, 12, 12);
  squareImg = c.toDataURL();
  return squareImg;
}

/**
 * @param viewer Cesium viewer
 * @param {{planned: object, groups: object}} opts  groups.planned = entities from main.js planned block
 * @returns {{styled: number}}
 */
export function stylePlannedLayer(viewer, opts) {
  let styled = 0;
  const amber = C.Color.fromCssColorString(PALETTE.planned);
  for (const e of opts.groups?.planned || []) {
    const p = e.hl?.p; if (!p) continue;
    if (e.polyline) {
      const upgrade = p.kind === 'upgrade';
      const alpha = upgrade ? 0.5 : p.route_est ? 0.7 : 1;
      e.polyline.width = upgrade ? 4 : 2.5;
      e.polyline.material = new C.PolylineDashMaterialProperty({ color: amber.withAlpha(alpha), dashLength: 16 });
    } else if (e.position) {
      if (e.point) e.point.show = false;
      e.billboard = new C.BillboardGraphics({ image: hollowSquareImage(), width: 16, height: 16, disableDepthTestDistance: Infinity });
      if (e.label) {
        e.label.text = p.name + ' · ' + p.isd;
        e.label.font = '10px ui-monospace, monospace';
        e.label.fillColor = amber;
        e.label.distanceDisplayCondition = new C.DistanceDisplayCondition(0, 2.5e5);
      }
    }
    styled++;
  }
  return { styled };
}

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Extra HTML for the planned popup: PLAN badge for the title, EST on isd, schematic route note. */
export function plannedBadges(p) {
  return {
    title: '<span class="plan" style="border:1px solid ' + PALETTE.planned + ';color:' + PALETTE.planned + ';font:8.5px ui-monospace, monospace;padding:0 3px;border-radius:2px;margin-left:6px">PLAN</span>',
    isdEst: p?.isd_est ? ' <span class="est">EST</span>' : '',
    route: p?.route_est ? 'schematic (route not drawn) <span class="est">EST</span>' : '',
  };
}

/** Wrap the HTML table(rec) produced by main.js for a planned record with PLAN/EST badges. */
export function decoratePlannedHtml(html, p) {
  const b = plannedBadges(p);
  let out = String(html).replace('</h3>', b.title + '</h3>');
  if (b.isdEst && !/ESTIMATE|EST</.test(out.split('in service')[1]?.split('</tr>')[0] || '')) out = out.replace(/(<td>in service<\/td><td>[^<]*<\/td><td>)([^<]*)/, '$1$2' + b.isdEst);
  if (b.route) out = out.replace(/(<td>geometry<\/td><td>[^<]*<\/td><td>)[\s\S]*?(<\/td>)/, '$1' + b.route + '$2');
  return out;
}
export { esc as _escPlanned };

