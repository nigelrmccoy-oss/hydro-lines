// HL 06: central keyboard map + ? key sheet.
const MAP = new Map(); // combo -> {desc, fn}
let installed = false;
export function bindKey(combo, desc, fn) { MAP.set(combo, { desc, fn }); }
export function unbindKey(combo) { MAP.delete(combo); }
export function comboOf(e) { return (e.ctrlKey || e.metaKey ? 'Ctrl+' : '') + (e.shiftKey && e.key.length > 1 ? 'Shift+' : '') + e.key; }
export function isTyping(t) { return !!(t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.isContentEditable)); }
export function installKeys(doc = document) {
  if (installed) return; installed = true;
  doc.addEventListener('keydown', e => {
    const combo = comboOf(e);
    const k = MAP.get(combo); if (!k) return;
    // While typing, only allow Escape through.
    if (isTyping(e.target) && combo !== 'Escape') return;
    e.preventDefault(); k.fn(e);
  });
}
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export function keySheet() { return [...MAP].map(([c, v]) => `<tr><td><kbd>${esc(c === ' ' ? 'Space' : c)}</kbd></td><td>${esc(v.desc)}</td></tr>`).join(''); }
export function toggleKeySheet(force) {
  const ks = document.getElementById('keysheet'); if (!ks) return;
  const show = force === undefined ? ks.hidden : !!force;
  if (show) ks.innerHTML = '<div class="ks-inner"><h3>Keys</h3><table>' + keySheet() + '</table></div>';
  ks.hidden = !show;
}
export const keys = MAP;
