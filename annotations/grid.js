function draw(item, f, L, ctx) {
 const { T, s, k, bounds, outer, views, probe, segments, text } = ctx;
const index = item.axis === 'x' ? 'x' : 'z',
  other = index === 'x' ? 'z' : 'x',
  [lo, hi] = item.extent || [outer.min[other] - 0.3 * k, outer.max[other] + 0.3 * k];
const a = new T.Vector3(),
  b = new T.Vector3();
a[index] = b[index] = item.position;
a[other] = lo;
b[other] = hi;
a.y = b.y = bounds.min.y;
const ring = (c) => {
  const pts = [];
  for (let i = 0; i < 24; i++) {
    const t0 = (i / 24) * Math.PI * 2,
      t1 = ((i + 1) / 24) * Math.PI * 2;
    pts.push(
      c
        .clone()
        .addScaledVector(f.axis, Math.cos(t0) * 0.22 * k)
        .addScaledVector(f.up, Math.sin(t0) * 0.22 * k),
      c
        .clone()
        .addScaledVector(f.axis, Math.cos(t1) * 0.22 * k)
        .addScaledVector(f.up, Math.sin(t1) * 0.22 * k),
    );
  }
  return pts;
};
const ca = a.clone(),
  cb = b.clone();
ca[other] -= 0.22 * k;
cb[other] += 0.22 * k;
if (probe) probe.lines.push([a, b]);
segments([a, b, ...ring(ca), ...ring(cb)]);
text(item.label, ca, f, s, 'center');
return text(item.label, cb, f, s, 'center');
}
export default { kind: 'grid', draw };
