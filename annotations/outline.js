// 附属体外框（deck、入口平台等）：浅虚线矩形，可选居中标签。属可关闭的标注类别，不是构件。
// rect=[x0,z0,x1,z1]（米）或 refs 构件外包并集，pad_m 外扩；style 缺省 dashed。
function rectOf(item, ctx) {
 if (item.rect) return item.rect;
 const r = [Infinity, Infinity, -Infinity, -Infinity];
 for (const ref of item.refs || []) {
  const box = ctx.byId.get(ref)?.box;
  if (!box) throw Error('Missing outline reference: ' + ref);
  r[0] = Math.min(r[0], box.min.x); r[1] = Math.min(r[1], box.min.z);
  r[2] = Math.max(r[2], box.max.x); r[3] = Math.max(r[3], box.max.z);
 }
 const pad = item.pad_m || 0;
 return [r[0] - pad, r[1] - pad, r[2] + pad, r[3] + pad];
}
export function outlineSegments(item, ctx, y) {
 const { T } = ctx, [x0, z0, x1, z1] = rectOf(item, ctx),
  corners = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => new T.Vector3(x, y, z)),
  dash = Math.max(0.12, 0.25 * (ctx.k || 1)),
  pts = [];
 for (let i = 0; i < 4; i++) {
  const a = corners[i], b = corners[(i + 1) % 4], length = a.distanceTo(b);
  if (item.style === 'solid') { pts.push(a, b); continue; }
  const n = Math.max(1, Math.round(length / dash));
  for (let k = 0; k < n; k += 2) pts.push(a.clone().lerp(b, k / n), a.clone().lerp(b, Math.min(k + 1, n) / n));
 }
 return { pts, centre: corners[0].clone().lerp(corners[2], 0.5) };
}
function draw(item, f, L, ctx) {
 const { pts, centre } = outlineSegments(item, ctx, ctx.bounds.min.y);
 ctx.segments(pts);
 if (item.label) return ctx.text(item.label, centre, f, ctx.s * 0.8, 'center');
}
// 外框跨越构件区，不作为引注避让的障碍（否则所有引线都“穿线”）。
export default { kind: 'outline', draw, fixedObstacle: () => false };
