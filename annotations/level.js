// 项目显式启用的水平实体标高：平放的实体字、短横线与倒三角，位置与朝向固定于世界坐标。
export const planarLevel = (item) => item?.kind === 'level' && item.style === 'plan-solid';
export function levelLabel(item, y) {
  if (item.show_value === false) return item.label;
  const planar = planarLevel(item),
    shown = planar && Math.abs(y) < 0.0005 ? 0 : y;
  return `${item.label}${planar ? ':' : ''} ${(shown >= 0 ? '+' : '') + shown.toFixed(3)}`;
}
export function levelBase(item, f, k, ctx) {
  const { T, byId, bounds, center } = ctx;
  const part = item.ref ? byId.get(item.ref) : null;
  if (item.ref && !part) throw Error('Missing annotation reference: ' + item.ref);
  const y = part ? part.box[item.face || 'max'].y : item.value_m;
  const base = part ? center(part) : bounds.getCenter(new T.Vector3());
  if (item.at) {
    base.x = item.at[0];
    base.z = item.at[1];
  } else if (!part) base.addScaledVector(f.axis, -(bounds.getSize(new T.Vector3()).length() / 2 + 0.4));
  base.y = y;
  return { base, y, label: levelLabel(item, y) };
}
function drawPlanar(item, ctx) {
  const { T, segments, text, textWidth } = ctx;
  const plane = { axis: new T.Vector3(1, 0, 0), up: new T.Vector3(0, 0, -1), normal: new T.Vector3(0, 1, 0) },
    s = item.height_m || 0.65,
    k = s / 0.22;
  const { base, label } = levelBase(item, plane, k, ctx),
    tip = base.clone(),
    left = tip
      .clone()
      .addScaledVector(plane.axis, -0.09 * k)
      .addScaledVector(plane.up, 0.14 * k),
    right = tip
      .clone()
      .addScaledVector(plane.axis, 0.09 * k)
      .addScaledVector(plane.up, 0.14 * k);
  const start = base.clone().addScaledVector(plane.axis, -0.35 * k),
    end = base.clone().addScaledVector(plane.axis, textWidth(label, s) + 0.25 * k);
  segments([start, end, tip, left, left, right, right, tip], false, true);
  return text(
    label,
    base
      .clone()
      .addScaledVector(plane.axis, 0.2 * k)
      .addScaledVector(plane.up, 0.31 * k),
    plane,
    s,
    'left',
    true,
  );
}
function draw(item, f, L, ctx) {
 if (planarLevel(item)) return drawPlanar(item, ctx);
 const { s, k, segments, text } = ctx;
 const { base: origin, label } = levelBase(item, f, k, ctx),
  { dx = 0, dh = 0 } = L?.get(item.id) || {},
  base = origin.clone().addScaledVector(f.axis, dx).addScaledVector(f.up, dh);
const a = base.clone().addScaledVector(f.axis, -0.45 * k),
  b = base.clone().addScaledVector(f.axis, 0.45 * k),
  tip = base.clone().addScaledVector(f.axis, -0.3 * k);
const l = tip
    .clone()
    .addScaledVector(f.axis, -0.09 * k)
    .addScaledVector(f.up, 0.14 * k),
  r = tip
    .clone()
    .addScaledVector(f.axis, 0.09 * k)
    .addScaledVector(f.up, 0.14 * k);
segments([a, b, tip, l, tip, r, l, r]);
// 符号被排到构件外侧时，用引线连回原指示点（标高数值仍由符号文字给出）。
if (dx || dh) segments([origin, base.clone().addScaledVector(f.axis, -Math.sign(dx) * 0.45 * k)], true);
return text(
  label,
  tip
    .clone()
    .addScaledVector(f.up, 0.28 * k)
    .addScaledVector(f.axis, -0.1 * k),
  f,
  s,
);
}
function layout(item, f, ctx) {
 if (planarLevel(item)) return; // 固定位置，只作为障碍参与，不找引线候选
 const { T, byId, center, textWidth, s, k, plan, side, uv, rectOf, corners, tierOf, search, byCost, out, solid, leaders, v } = ctx;
 const { base, label } = levelBase(item, f, k, ctx),
  w = textWidth(label, s),
  sign = side(base),
  b0 = uv(base);
const a1 = Math.max(0.45 * k, w - 0.4 * k),
  h0 = Math.min(0, 0.28 * k - s / 2),
  h1 = Math.max(0.14 * k, 0.28 * k + s / 2),
  lats = [0, ...Array.from({ length: 3 }, (_, j) => [(j + 1) * 2 * s, -(j + 1) * 2 * s]).flat()],
  list = [];
for (let i = 0; i < 240; i++)
  for (const sd of i ? [sign, -sign] : [sign])
    for (const dh of lats) {
      if (!i && dh) continue;
      const dx = sd * i * 0.5 * s,
        o = base.clone().addScaledVector(f.axis, dx).addScaledVector(f.up, dh),
        end = o.clone().addScaledVector(f.axis, -Math.sign(dx) * 0.45 * k),
        q = uv(end);
      list.push({
        dx,
        dh,
        cost: Math.hypot(q[0] - b0[0], q[1] - b0[1]) + (sd === sign ? 0 : 0.5 * s),
        r: rectOf(corners(o, -0.45 * k, a1, h0, h1)),
        seg: [b0, q],
        leader: () => (!dx && !dh ? 0 : tierOf([b0, q])),
      });
    }
// 无效候选不能进入排序或几何生成；剖面标高缺省固定在指示点。
const finite = list.filter(
  (c) =>
    Number.isFinite(c.dx) &&
    Number.isFinite(c.dh) &&
    Number.isFinite(c.cost) &&
    Object.values(c.r).every(Number.isFinite) &&
    c.seg.every((p) => p.every(Number.isFinite)),
);
const fixed = item.fixed ?? v.kind === 'section';
const chosen = fixed || !finite.length ? { dx: 0, dh: 0, q: finite.length ? 'ok' : 'invalid' } : search(byCost(finite));
out.set(item.id, { dx: chosen.dx, dh: chosen.dh, q: chosen.q });
if (finite.length) solid.push(chosen.r || finite[0].r);
if (chosen.seg && (chosen.dx || chosen.dh)) leaders.push(chosen.seg);
}
export default { kind: 'level', fixedObstacle: (item) => planarLevel(item), layoutOrder: 2, layout, draw };
