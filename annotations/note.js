import { drawCallout } from './layout-common.js';
function draw(item, f, L, ctx) {
 if (L?.get(item.id)?.callout) return drawCallout(item, f, L, ctx);
 return ctx.text(item.text, new ctx.T.Vector3(...item.position), f, ctx.s);
}
function drawTable(it, tables) {
 const n = document.createElement('div');
n.textContent = it.text;
n.dataset.itemId = it.id;
n.style.cssText =
  'max-width:360px;background:rgba(255,255,255,.92);color:#7a2d1f;font:600 12px/1.4 sans-serif;border:1.5px solid #7a2d1f;padding:4px 8px';
tables.append(n);
return;
}
export default {
 kind: 'note', callout: true, calloutLines: item => item.lines,
 block: item => !item.ref, visible: (item, ctx) => !item.ref || ctx.isPlan(),
 draw, drawTable,
};
