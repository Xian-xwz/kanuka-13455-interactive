function draw(item, f, L, ctx) {
 const { T, s, k, bounds, outer, views, probe, segments, text } = ctx;
const target = views.get(item.section_view),
  plane = Object.values(target.sections)[0],
  n = new T.Vector3(...plane.normal);
const t = new T.Vector3(0, 1, 0).cross(n).normalize(),
  c = bounds.getCenter(new T.Vector3()),
  origin = n.clone().multiplyScalar(-plane.constant);
const base = c.clone().sub(n.clone().multiplyScalar(c.clone().sub(origin).dot(n)));
base.y = bounds.max.y;
const half = (Math.abs(t.x) * outer.getSize(new T.Vector3()).x) / 2 + (Math.abs(t.z) * outer.getSize(new T.Vector3()).z) / 2 + 0.3 * k;
base.x += t.x * (outer.getCenter(new T.Vector3()).x - c.x);
base.z += t.z * (outer.getCenter(new T.Vector3()).z - c.z);
const a = base.clone().addScaledVector(t, -half),
  b = base.clone().addScaledVector(t, half),
  pts = [];
for (const e of [a, b]) {
  const head = e.clone().addScaledVector(n, 0.4);
  pts.push(
    e,
    head,
    head,
    head.clone().addScaledVector(n, -0.12).addScaledVector(t, 0.08),
    head,
    head.clone().addScaledVector(n, -0.12).addScaledVector(t, -0.08),
  );
}
const dash = [];
for (let k = 0; k < 40; k += 2) dash.push(a.clone().lerp(b, k / 40), a.clone().lerp(b, (k + 1) / 40));
if (probe) probe.lines.push([a, b]);
segments([...pts, ...dash]);
text(item.label, a.clone().addScaledVector(n, 0.65), f, s, 'center');
return text(item.label, b.clone().addScaledVector(n, 0.65), f, s, 'center');
}
export default { kind: 'section_mark', draw };
