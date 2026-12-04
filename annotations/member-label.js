import { drawCallout } from './layout-common.js';
const labelText = (item, ctx) => item.mark && ctx.isPlan() && ctx.viewport.clientWidth < 600 ? item.mark : item.text;
function draw(item, f, L, ctx) {
 const { T, byId, center, s, k, segments, text } = ctx;
 if (L?.get(item.id)?.callout) return drawCallout(item, f, L, ctx);
 const part = byId.get(item.ref);
if (!part) throw Error('Missing annotation reference: ' + item.ref);
const place = L?.get(item.id),
  at = place?.anchor || center(part);
// 无显式偏移时终点由屏幕空间排布给出（文字沿引线外端放置，避开尺寸文字、其他标注和构件）。
const end = item.offset
  ? at.clone().add(new T.Vector3(...item.offset))
  : place
  ? place.end
  : at.clone().add(
      f.up
        .clone()
        .multiplyScalar(0.7 * k)
        .addScaledVector(f.axis, 0.7 * k),
    );
const sign = place?.sign || 1,
  shoulder = end.clone().addScaledVector(f.axis, 0.25 * k * sign);
const d = 0.03;
segments([at, end, end, shoulder], true);
segments([
  at.clone().addScaledVector(f.axis, -d),
  at.clone().addScaledVector(f.axis, d),
  at.clone().addScaledVector(f.up, -d),
  at.clone().addScaledVector(f.up, d),
]);
return text(labelText(item, ctx), shoulder.clone().addScaledVector(f.axis, 0.05 * sign), f, s, sign > 0 ? 'left' : 'right');
}
function layout(item, f, ctx) {
 const { T, byId, center, textWidth, s, k, plan, side, uv, rectOf, corners, tierOf, search, byCost, out, solid, leaders } = ctx;
 if (plan || item.offset) return;
 const part = byId.get(item.ref);
if (!part) return;
const w = textWidth(item.text, s),
  ext = 0.25 * k + 0.05 + w,
  mid = center(part);
const lats = plan
  ? [0.5 * k, ...Array.from({ length: 12 }, (_, j) => [0.5 * k + (j + 1) * 2 * s, 0.5 * k - (j + 1) * 2 * s]).flat()]
  : [0, ...Array.from({ length: 16 }, (_, j) => [(j + 1) * 1.5 * s, -(j + 1) * 1.5 * s]).flat()];
// 指示点先取构件中心；中心被尺寸文字压住或无合格位置时，依次试构件顶面、底面中心。
const anchors = [mid, mid.clone().setY(part.box.max.y), mid.clone().setY(part.box.min.y)];
let chosen = null;
for (const A of anchors) {
  const sign = plan ? 1 : side(A),
    a = uv(A),
    list = [];
  for (let i = 0; i < 200; i++) {
    const length = 0.7 * k + i * 0.5 * s;
    for (const sd of plan ? [1] : [sign, -sign])
      for (const lat of lats) {
        const E = plan
          ? A.clone().addScaledVector(f.up, -length).addScaledVector(f.axis, lat)
          : A.clone()
              .addScaledVector(f.axis, sd * length)
              .addScaledVector(f.up, lat);
        const e = uv(E),
          sh = uv(E.clone().addScaledVector(f.axis, 0.25 * k * sd));
        list.push({
          A,
          E,
          sign: sd,
          cost: Math.hypot(e[0] - a[0], e[1] - a[1]) + (sd === sign ? 0 : 0.5 * s),
          r: rectOf(corners(E, sd > 0 ? 0 : -ext, sd > 0 ? ext : 0, -s / 2, s / 2)),
          seg: [a, e],
          leader: () => tierOf([a, e], [e, sh]),
        });
      }
  }
  const c = search(byCost(list));
  chosen = chosen || c;
  if (c.q === 'ok') {
    chosen = c;
    break;
  }
  if (c.q === 'text-clear' && chosen.q !== 'ok' && (chosen.q !== 'text-clear' || c.cost < chosen.cost)) chosen = c;
}
out.set(item.id, { anchor: chosen.A, end: chosen.E, sign: chosen.sign, q: chosen.q });
solid.push(chosen.r);
leaders.push(chosen.seg);
}
export default {
 kind: 'member_label', callout: true, calloutLines: (item, ctx) => [labelText(item, ctx)], calloutExtent: item => item.extent,
 fixedObstacle: item => Boolean(item.offset), layoutOrder: 1, layout, draw,
};
