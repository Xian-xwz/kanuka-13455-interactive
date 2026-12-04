export const usesCallout = (item, ctx) => ctx.isPlan() && ctx.getRenderer(item)?.callout && !item.offset && !ctx.getRenderer(item)?.block?.(item);
export function drawAnnotation(item, f, L, ctx) {
    const { T, views, getView, text, segments, textHeight, scopeBounds, bounds, dimensionExtent, dispatch } = ctx;
    const shapes = views.get(getView())?.drawing_layout?.callouts[item.id];
    if (shapes) {
      const world = ([east, north]) => new T.Vector3(east / 1000, 0.7, -north / 1000);
      for (const [kind, coord, value, height] of shapes) {
        if (kind === 'text') text(value, world(coord), f, height / 1000);
        if (kind === 'polyline') for (let index = 1; index < coord.length; index++) segments([world(coord[index - 1]), world(coord[index])], true);
      }
      return;
    }
    const s = textHeight(),
      k = s / 0.22;
    scopeBounds();
    // 轴线、剖切符号、平面引注落在构件与尺寸链共同外包之外，不与尺寸文字重叠。
    const outer = bounds.clone();
    for (const q of dimensionExtent()) outer.expandByPoint(q);
    return dispatch(item, 'draw', [item, f, L, { ...ctx, s, k, outer }]);
  }
// 共享几何、文字测量、屏幕避让与直角引线；保持原候选遍历和计算顺序。
export function drawCallout(item, f, L, ctx) {
 const { center, byId, segments, text } = ctx;
const co = L?.get(item.id)?.callout;
if (co) {
  const cs = co.cs,
    P = co.path,
    tip = co.tip,
    d = P[1].clone().sub(tip).normalize(),
    q = d.clone().cross(f.normal).normalize(),
    pts = [];
  for (let i = 1; i < P.length; i++) pts.push(P[i - 1], P[i]);
  // 端头：缺省/arrow 为箭头；dot 为实心小圆点（同心圆环近似填充）。
  if (co.terminator === 'dot') {
    for (const r of [0.06, 0.12, 0.18])
      for (let i = 0; i < 16; i++) {
        const a0 = (i / 16) * Math.PI * 2,
          a1 = ((i + 1) / 16) * Math.PI * 2;
        pts.push(
          tip
            .clone()
            .addScaledVector(d, Math.cos(a0) * r * cs)
            .addScaledVector(q, Math.sin(a0) * r * cs),
          tip
            .clone()
            .addScaledVector(d, Math.cos(a1) * r * cs)
            .addScaledVector(q, Math.sin(a1) * r * cs),
        );
      }
  } else
    pts.push(
      tip,
      tip
        .clone()
        .addScaledVector(d, 0.9 * cs)
        .addScaledVector(q, 0.3 * cs),
      tip,
      tip
        .clone()
        .addScaledVector(d, 0.9 * cs)
        .addScaledVector(q, -0.3 * cs),
    );
  segments(pts, true);
  // extent：两参照构件中心在平面内连线（间距范围线），两端短垂直刻线；不是引线，不参与引线检查。
  if (co.extent) {
    const a = center(byId.get(co.extent.from_ref)),
      b = center(byId.get(co.extent.to_ref));
    a.y = b.y = tip.y;
    const t = b.clone().sub(a).normalize(),
      m = t.clone().cross(f.normal).normalize(),
      h = 0.45 * cs;
    segments([a, b, a.clone().addScaledVector(m, h), a.clone().addScaledVector(m, -h), b.clone().addScaledVector(m, h), b.clone().addScaledVector(m, -h)]);
  }
  let mesh = null;
  co.lines.forEach((line, j) => {
    mesh = text(line, co.text[j], f, cs, co.align) || mesh;
  });
  return mesh;
}

}
export function hullOf(points) {
  const q = [...new Set(points.map((p) => p[0].toFixed(5) + ',' + p[1].toFixed(5)))]
    .map((t) => t.split(',').map(Number))
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (q.length < 3) return q;
  const turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]),
    lower = [],
    upper = [];
  for (const p of q) {
    while (lower.length > 1 && turn(lower.at(-2), lower.at(-1), p) <= 0) lower.pop();
    lower.push(p);
  }
  for (const p of [...q].reverse()) {
    while (upper.length > 1 && turn(upper.at(-2), upper.at(-1), p) <= 0) upper.pop();
    upper.push(p);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}
function rectHitsHull(r, h) {
  if (h.length < 3) return false;
  if (
    r.r <= Math.min(...h.map((p) => p[0])) ||
    r.l >= Math.max(...h.map((p) => p[0])) ||
    r.t <= Math.min(...h.map((p) => p[1])) ||
    r.b >= Math.max(...h.map((p) => p[1]))
  )
    return false;
  const rc = [
    [r.l, r.b],
    [r.r, r.b],
    [r.r, r.t],
    [r.l, r.t],
  ];
  for (let i = 0; i < h.length; i++) {
    const a = h[i],
      b = h[(i + 1) % h.length],
      nx = b[1] - a[1],
      ny = a[0] - b[0];
    if (rc.every((c) => (c[0] - a[0]) * nx + (c[1] - a[1]) * ny >= 0)) return false;
  }
  return true;
}
export function computeLayout(wanted, f, ctx) {
  const { T, viewBasis, textHeight, views, getView, dimensionObstacles, draw, parts, ground,
    byId, center, textWidth, isCallout, calloutLines, getRenderer } = ctx;
  const out = new Map(),
    B = viewBasis(),
    s = textHeight(),
    k = s / 0.22,
    gap = 0.35 * s,
    v = views.get(getView()) || {},
    plan = v.kind === 'plan',
    exempt = v.kind === 'section';
  const uv = (p) => [p.dot(B.right), p.dot(B.up)];
  const rectOf = (pts) => {
    const q = pts.map(uv),
      xs = q.map((a) => a[0]),
      ys = q.map((a) => a[1]);
    return { l: Math.min(...xs), r: Math.max(...xs), b: Math.min(...ys), t: Math.max(...ys) };
  };
  const grow = (r, g) => ({ l: r.l - g, r: r.r + g, b: r.b - g, t: r.t + g }),
    hit = (a, b) => a.l < b.r && a.r > b.l && a.b < b.t && a.t > b.b;
  const crosses = (p, q, r) => {
    let lo = 0,
      hi = 1;
    const dx = q[0] - p[0],
      dy = q[1] - p[1];
    for (const [d, e] of [
      [-dx, p[0] - r.l],
      [dx, r.r - p[0]],
      [-dy, p[1] - r.b],
      [dy, r.t - p[1]],
    ]) {
      if (Math.abs(d) < 1e-12) {
        if (e < 0) return false;
        continue;
      }
      const t = e / d;
      if (d < 0) lo = Math.max(lo, t);
      else hi = Math.min(hi, t);
      if (lo > hi) return false;
    }
    return true;
  };
  const ccw = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const segCross = (p, q, r, t) => ccw(p, q, r) * ccw(p, q, t) < 0 && ccw(r, t, p) * ccw(r, t, q) < 0;
  const leaders = [],
    solid = [],
    guides = [];
  for (const pts of dimensionObstacles()) solid.push(rectOf(pts));
  for (const item of wanted) {
    if (isCallout(item) || getRenderer(item)?.fixedObstacle?.(item, ctx) === false) continue;
    const boxes = [];
    boxes.lines = [];
    ctx.probe = boxes;
    try {
      draw(item, f, null);
    } catch (e) {
    } finally {
      ctx.probe = null;
    }
    for (const pts of boxes) solid.push(rectOf(pts));
    for (const [a, b] of boxes.lines) guides.push([uv(a), uv(b)]);
  }
  const hullPoints = [];
  for (const p of parts)
    if (p.o.visible && !ground(p.c))
      for (let i = 0; i < 8; i++)
        hullPoints.push(uv(new T.Vector3(i & 1 ? p.box.max.x : p.box.min.x, i & 2 ? p.box.max.y : p.box.min.y, i & 4 ? p.box.max.z : p.box.min.z)));
  const hullAll = hullOf(hullPoints),
    hull = exempt ? [] : hullAll,
    centre = hullAll.length ? hullAll.reduce((a, p) => a + p[0], 0) / hullAll.length : 0;
  const side = (p) => (uv(p)[0] >= centre ? 1 : -1);
  const free = (r) => {
    const g = grow(r, gap);
    return !solid.some((o) => hit(g, o)) && !guides.some(([p, q]) => crosses(p, q, g)) && !rectHitsHull(g, hull);
  };
  const textClear = (p, q) => !solid.some((o) => crosses(p, q, grow(o, 0.2 * s))),
    clear = (p, q) => textClear(p, q) && !leaders.some(([r, t]) => segCross(p, q, r, t));
  const tierOf = (...segs) => (segs.every(([p, q]) => clear(p, q)) ? 0 : segs.every(([p, q]) => textClear(p, q)) ? 1 : 2);
  const corners = (o, a0, a1, h0, h1) =>
    [
      [a0, h0],
      [a1, h0],
      [a0, h1],
      [a1, h1],
    ].map(([a, h]) => o.clone().addScaledVector(f.axis, a).addScaledVector(f.up, h));
  // 候选顺序：引线由短到长；同长度先取偏好侧再取另一侧，再按固定间距上下错位。找不到完全合格的位置时，退而取文字框不相交者，最后才取最短位置。
  // 候选已按引线长度排序。引线不穿过任何文字框是硬条件；引线互不交叉在不显著加长引线时优先满足。
  const search = (candidates) => {
    let t1 = null,
      first = null;
    for (const c of candidates) {
      first = first || c;
      if (t1 && c.cost > t1.cost * 6 + 25 * s) break;
      if (!free(c.r)) continue;
      const tier = c.leader();
      if (tier === 0) {
        c.q = 'ok';
        return c;
      }
      if (tier === 1 && !t1) t1 = c;
    }
    if (t1) {
      t1.q = 'text-clear';
      return t1;
    }
    const semi = candidates.find((c) => free(c.r));
    if (semi) {
      semi.q = 'semi';
      return semi;
    }
    first.q = 'first';
    return first;
  };
  const byCost = (list) => list.sort((a, b) => a.cost - b.cost);
  // 平面图引注框：箭头落在构件上，直角引线垂直引到图外边距（取最近的上/下图边，或 entry 指定），再接水平肩线，文字块在图外，行间自肩线向外堆叠。
  // 候选 = 层（离图边由近到远）× 引线 x（沿构件范围由中心向两侧）× 肩线方向；取首个文字框不压已占框、引线不穿文字框且不交叉者。
  // entry 可为 left/right（2026-11-26 工程师手稿）：水平引线引到左/右图边外，文字块在引线外端、按行居中。
  // 给了 terminator（arrow/dot）且构件长向与引出方向平行时（如竖向搁栅向上引、横向托梁向左引），引线先垂直于构件折出一小段，
  // 端头落在构件近图边一端的侧边上，不沿构件本身走线；未给 terminator 的旧数据排布不变。
  if (plan) {
    const cs = 0.7 * s,
      lp = 1.35 * cs,
      items = wanted.filter((i) => isCallout(i) && byId.has(i.ref));
    const allR = [...solid, ...hullAll.map((p) => ({ l: p[0], r: p[0], b: p[1], t: p[1] }))];
    const frame = {
      l: Math.min(...allR.map((r) => r.l)),
      r: Math.max(...allR.map((r) => r.r)),
      b: Math.min(...allR.map((r) => r.b)),
      t: Math.max(...allR.map((r) => r.t)),
    };
    const W = (u, v, y) => new T.Vector3().addScaledVector(f.axis, u).addScaledVector(f.up, v).setY(y);
    // 新增路径的并行贴近检查：同向且范围重叠、间距小于 1 倍字高视为贴近。
    const overlap = (a0, a1, b0, b1) => Math.min(a0, a1) < Math.max(b0, b1) && Math.max(a0, a1) > Math.min(b0, b1);
    const nearParallel = (p, q) => {
      const vert = Math.abs(p[0] - q[0]) < 1e-9;
      return leaders.some(([a, b]) =>
        vert
          ? Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[0] - p[0]) < 1.0 * s && overlap(a[1], b[1], p[1], q[1])
          : Math.abs(a[1] - b[1]) < 1e-9 && Math.abs(a[1] - p[1]) < 1.0 * s && overlap(a[0], b[0], p[0], q[0]),
      );
    };
    for (const item of items) {
      const part = byId.get(item.ref),
        pb = rectOf(
          Array.from(
            { length: 8 },
            (_, i) => new T.Vector3(i & 1 ? part.box.max.x : part.box.min.x, part.box.min.y, i & 4 ? part.box.max.z : part.box.min.z),
          ),
        ),
        cx = (pb.l + pb.r) / 2,
        cy = (pb.b + pb.t) / 2,
        y = center(part).y;
      const lines = calloutLines(item),
        w = Math.max(...lines.map((l) => textWidth(l, cs))),
        n = lines.length,
        tall = (n - 1) * lp + cs;
      const nearTop = Math.abs(frame.t - cy) <= Math.abs(cy - frame.b),
        sides = ['top', 'bottom', 'left', 'right'].includes(item.entry) ? [item.entry] : nearTop ? ['top', 'bottom'] : ['bottom', 'top'];
      const xs = [cx];
      for (let j = 1; cx + j * 0.6 * s <= pb.r || cx - j * 0.6 * s >= pb.l; j++) {
        if (cx + j * 0.6 * s <= pb.r) xs.push(cx + j * 0.6 * s);
        if (cx - j * 0.6 * s >= pb.l) xs.push(cx - j * 0.6 * s);
      }
      const pw = pb.r - pb.l,
        ph = pb.t - pb.b;
      const candidates = (side, tier) => {
        const list = [],
          vert = side === 'top' || side === 'bottom',
          along = Boolean(item.terminator) && (vert ? ph > 3 * pw && ph > 2 * s : pw > 3 * ph && pw > 2 * s);
        const steps = (len) => {
          const a = [];
          for (let d = 1.5 * s; d < len / 2; d += 1.5 * s) a.push(d);
          return a.length ? a : [len / 2];
        };
        if (vert) {
          const yo = side === 'top' ? frame.t + 1.2 * s + tier * tall * 1.2 : frame.b - 1.2 * s - tier * tall * 1.2;
          const box = (sh, dir) =>
            side === 'top'
              ? { l: dir > 0 ? sh : sh - w, r: dir > 0 ? sh + w : sh, b: yo - cs / 2, t: yo - cs / 2 + tall }
              : { l: dir > 0 ? sh : sh - w, r: dir > 0 ? sh + w : sh, b: yo + cs / 2 - tall, t: yo + cs / 2 };
          const text = (sh, dir) => lines.map((_, j) => [dir > 0 ? sh + 0.05 : sh - 0.05, side === 'top' ? yo + (n - 1 - j) * lp : yo - j * lp]);
          if (!along) {
            for (const x of xs)
              for (const dir of [1, -1]) {
                const sh = x + dir * 0.5 * k;
                list.push({
                  path: [
                    [x, cy],
                    [x, yo],
                    [sh, yo],
                  ],
                  r: box(sh, dir),
                  text: text(sh, dir),
                  align: dir > 0 ? 'left' : 'right',
                  near: () => leaders.some(([a, b]) => a[0] === b[0] && Math.abs(a[0] - x) < 1.0 * s),
                });
              }
          } // 竖直引线互不并行贴近
          else {
            const sgn = side === 'top' ? 1 : -1,
              end = side === 'top' ? pb.t : pb.b;
            for (const d of steps(ph))
              for (const dir of [1, -1])
                for (const m of [1, 2, 3]) {
                  const tu = dir > 0 ? pb.r : pb.l,
                    tv = end - sgn * d,
                    x = tu + dir * m * 0.6 * s,
                    sh = x + dir * 0.5 * k;
                  list.push({
                    path: [
                      [tu, tv],
                      [x, tv],
                      [x, yo],
                      [sh, yo],
                    ],
                    r: box(sh, dir),
                    text: text(sh, dir),
                    align: dir > 0 ? 'left' : 'right',
                    near: () => nearParallel([x, tv], [x, yo]),
                  });
                }
          }
        } else {
          const sgn = side === 'right' ? 1 : -1,
            xo = side === 'right' ? frame.r + 1.2 * s + tier * 2 * s : frame.l - 1.2 * s - tier * 2 * s,
            tx = xo + sgn * 0.1 * s;
          const box = (yv) => (sgn > 0 ? { l: tx, r: tx + w, b: yv - tall / 2, t: yv + tall / 2 } : { l: tx - w, r: tx, b: yv - tall / 2, t: yv + tall / 2 });
          const text = (yv) => lines.map((_, j) => [tx, yv + ((n - 1) / 2) * lp - j * lp]);
          if (!along) {
            const tu = sgn > 0 ? pb.r : pb.l,
              ys = [cy];
            for (let j = 1; cy + j * 0.6 * s <= pb.t || cy - j * 0.6 * s >= pb.b; j++) {
              if (cy + j * 0.6 * s <= pb.t) ys.push(cy + j * 0.6 * s);
              if (cy - j * 0.6 * s >= pb.b) ys.push(cy - j * 0.6 * s);
            }
            for (const yv of ys)
              list.push({
                path: [
                  [tu, yv],
                  [xo, yv],
                ],
                r: box(yv),
                text: text(yv),
                align: sgn > 0 ? 'left' : 'right',
                near: () => nearParallel([tu, yv], [xo, yv]),
              });
          } else {
            const end = sgn > 0 ? pb.r : pb.l;
            for (const d of steps(pw))
              for (const dir of [1, -1])
                for (const m of [1, 2, 3]) {
                  const tu = end - sgn * d,
                    tv = dir > 0 ? pb.t : pb.b,
                    yv = tv + dir * m * 0.6 * s;
                  list.push({
                    path: [
                      [tu, tv],
                      [tu, yv],
                      [xo, yv],
                    ],
                    r: box(yv),
                    text: text(yv),
                    align: sgn > 0 ? 'left' : 'right',
                    near: () => nearParallel([tu, tv], [tu, yv]) || nearParallel([tu, yv], [xo, yv]),
                  });
                }
          }
        }
        for (const c of list) c.segs = c.path.slice(1).map((q, i) => [c.path[i], q]);
        return list;
      };
      let best = null,
        first = null;
      search: for (const side of sides)
        for (let tier = 0; tier < 8; tier++)
          for (const c of candidates(side, tier)) {
            first = first || c;
            if (solid.some((o) => hit(grow(c.r, gap), o))) continue;
            if (c.near()) continue;
            if (!c.segs.every(([p, q]) => textClear(p, q) && !leaders.some(([a, b]) => segCross(p, q, a, b)))) continue;
            best = c;
            break search;
          }
      const c = best || first,
        path = c.path.map(([u, v]) => W(u, v, y));
      out.set(item.id, {
        callout: {
          tip: path[0],
          path,
          lines,
          text: c.text.map(([u, v]) => W(u, v, y)),
          align: c.align,
          cs,
          terminator: item.terminator,
          extent: getRenderer(item)?.calloutExtent?.(item),
        },
        q: best ? 'callout' : 'callout-first',
      });
      solid.push(c.r);
      for (const sg of c.segs) leaders.push(sg);
    }
  }
  const layoutContext = { ...ctx, B, s, k, gap, v, plan, exempt, uv, rectOf, grow, hit, crosses,
    segCross, leaders, solid, guides, hullAll, hull, centre, side, free, textClear, clear, tierOf, corners, search, byCost, out };
  const stages = [...new Set(wanted.map(i => getRenderer(i)?.layoutOrder).filter(n => n !== undefined))].sort((a,b) => a-b);
  for (const stage of stages) for (const item of wanted) {
    const renderer = getRenderer(item);
    if (renderer?.layoutOrder === stage) renderer.layout(item, f, layoutContext);
  }
  ctx.lastLayout = [...out].map(([id, v]) => ({ id, q: v.q }));
  return out;
}
export function createGeometry({ T, camera, viewport, parts, views, getView, dimensionExtent, dimensionObstacles,
 group, lineMaterial, textMaterial, basisOf, getRenderer, dispatch }) {
 let font = null, current = null, probe = null, lastLayout = [];
  // 轴线、剖切符号等按当前视图范围内的构件外包定位（不含示意地面），避免被大地块撑开取景。
  const bounds = new T.Box3();
  const ground = (c) => ['site', 'terrain'].includes(c.group) || /^(existing|finished)_ground/.test(c.role || '');
  function scopeBounds() {
    const v = views.get(getView()) || {};
    bounds.makeEmpty();
    for (const p of parts) if (!ground(p.c) && (!v.groups || v.groups.includes(p.c.group))) bounds.union(p.box);
    if (bounds.isEmpty()) for (const p of parts) bounds.union(p.box);
  }
  // 文字平面随视图类型固定：平面图水平、剖面平行剖切面、三维视图朝向视角水平投影。
  function frame() {
    const v = views.get(getView()) || {};
    if (v.kind === 'plan') return { axis: new T.Vector3(1, 0, 0), up: new T.Vector3(0, 0, -1), normal: new T.Vector3(0, 1, 0) };
    const direction = new T.Vector3(...(v.direction || [1, 0.72, 1]));
    direction.y = 0;
    let normal = direction.lengthSq() > 1e-9 ? direction.normalize() : new T.Vector3(0, 0, 1);
    if (v.kind === 'section' && v.sections) {
      const s = Object.values(v.sections)[0];
      const n = new T.Vector3(...s.normal);
      n.y = 0;
      if (n.lengthSq() > 1e-9) {
        n.normalize();
        normal = n.dot(normal) >= 0 ? n : n.negate();
      }
    }
    const up = new T.Vector3(0, 1, 0);
    return { axis: up.clone().cross(normal).normalize(), up, normal };
  }
  let sink = null;
  const textHeight = () => {
    const v = views.get(getView()) || {},
      base = v.kind === 'plan' ? 0.2 : 0.16;
    const perPixel = camera && viewport?.clientHeight ? (camera.top - camera.bottom) / Math.max(camera.zoom, 1e-6) / viewport.clientHeight : 0;
    return Math.max(base, 14 * perPixel);
  };
  // 平放实体标高用的不透明材质：开深度测试，面与侧壁两种蓝色。首次用到时才建。
  let solidMaterials = null;
  const solidPair = () => {
    if (!solidMaterials) {
      const face = textMaterial.clone();
      face.color.setHex(0x1769e0);
      face.depthTest = true;
      face.depthWrite = true;
      face.transparent = false;
      face.side = T.FrontSide;
      const side = face.clone();
      side.color.setHex(0x103b87);
      solidMaterials = [face, side];
    }
    return solidMaterials;
  };
  function segments(points, leader = false, solid = false) {
    if (probe) return null;
    if (sink) {
      sink.push(...points);
      return null;
    }
    if (solid) {
      for (let i = 0; i < points.length; i += 2) {
        const a = points[i],
          b = points[i + 1],
          d = b.clone().sub(a),
          length = d.length();
        if (length < 1e-9) continue;
        const mesh = new T.Mesh(new T.CylinderGeometry(0.025, 0.025, length, 8), solidPair()[0]);
        mesh.position.copy(a).add(b).multiplyScalar(0.5);
        mesh.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize());
        mesh.renderOrder = 9500;
        mesh.userData = { itemId: current?.id, kind: 'level', solid: true };
        group.add(mesh);
      }
      return null;
    }
    const g = new T.BufferGeometry();
    g.setAttribute(
      'position',
      new T.Float32BufferAttribute(
        points.flatMap((p) => p.toArray()),
        3,
      ),
    );
    const l = new T.LineSegments(g, lineMaterial);
    l.renderOrder = 9500;
    l.userData = { itemId: current?.id, leader };
    group.add(l);
    return l;
  }
  // 字宽：字形已加载时按实际字形比例，否则按字数估算（与 text() 的“字高=字形包围盒高”缩放一致）。
  const measures = new Map();
  function textWidth(content, height) {
    if (!font) return content.length * 0.62 * height;
    if (!measures.has(content)) {
      const g = new T.ShapeGeometry(font.generateShapes(content, 1));
      g.computeBoundingBox();
      const b = g.boundingBox;
      measures.set(content, (b.max.x - b.min.x) / Math.max(b.max.y - b.min.y, 0.01));
      g.dispose();
    }
    return measures.get(content) * height;
  }
  function text(content, position, f, height = 0.16, align = 'left', solid = false) {
    if (sink || probe) {
      const w = textWidth(content, height),
        x0 = align === 'center' ? -w / 2 : align === 'right' ? -w : 0,
        pts = [];
      for (const dx of [x0, x0 + w])
        for (const dy of [-height / 2, height / 2]) pts.push(position.clone().addScaledVector(f.axis, dx).addScaledVector(f.up, dy));
      if (probe) probe.push(pts);
      else sink.push(...pts);
      return null;
    }
    const shapes = font.generateShapes(content, 1),
      geometry = solid ? new T.ExtrudeGeometry(shapes, { depth: 0.14, bevelEnabled: false, curveSegments: 5, steps: 1 }) : new T.ShapeGeometry(shapes);
    // 与尺寸文字相同的斜向挤出，让平放文字的侧壁在斜视中可辨。
    if (solid) {
      const p = geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const back = 0.14 - p.getZ(i);
        p.setXY(i, p.getX(i) + back * 0.6, p.getY(i) - back * 0.45);
      }
      p.needsUpdate = true;
      geometry.computeVertexNormals();
    }
    geometry.computeBoundingBox();
    const b = geometry.boundingBox;
    geometry.translate(align === 'center' ? -(b.max.x + b.min.x) / 2 : align === 'right' ? -b.max.x : -b.min.x, -(b.max.y + b.min.y) / 2, 0);
    const mesh = new T.Mesh(geometry, solid ? solidPair() : textMaterial);
    mesh.renderOrder = 9600;
    mesh.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(f.axis, f.up, f.normal));
    mesh.scale.setScalar(height / Math.max(b.max.y - b.min.y, 0.01));
    mesh.position.copy(position).addScaledVector(f.normal, 0.01);
    mesh.userData.text = content;
    mesh.userData.itemId = current?.id;
    mesh.userData.kind = current?.kind;
    group.add(mesh);
    return mesh;
  }
  const center = (part) => part.box.getCenter(new T.Vector3());
  const isPlan = () => (views.get(getView()) || {}).kind === 'plan';
  const isCallout = i => usesCallout(i, ctx);
  const calloutLines = i => getRenderer(i).calloutLines(i, ctx);
  const draw = (item, f, L = null) => drawAnnotation(item, f, L, ctx);
  const viewBasis = () => basisOf(T, views.get(getView()));
  function screenBounds() {
    if (!group.children.length || !camera || !viewport) return null;
    const box = new T.Box3().setFromObject(group),
      xs = [],
      ys = [];
    camera.updateMatrixWorld();
    for (let i = 0; i < 8; i++) {
      const q = new T.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(camera);
      xs.push(((q.x + 1) * viewport.clientWidth) / 2);
      ys.push(((1 - q.y) * viewport.clientHeight) / 2);
    }
    return {
      left: Math.min(...xs),
      right: Math.max(...xs),
      top: Math.min(...ys),
      bottom: Math.max(...ys),
      width: viewport.clientWidth,
      height: viewport.clientHeight,
    };
  }
  function screenLayout() {
    if (!camera || !viewport) return null;
    camera.updateMatrixWorld();
    const W = viewport.clientWidth,
      H = viewport.clientHeight;
    const px = (p) => {
      const q = p.clone().project(camera);
      return [((q.x + 1) * W) / 2, ((1 - q.y) * H) / 2];
    };
    const texts = [],
      leaders = [];
    for (const o of group.children) {
      if (o.isMesh && o.userData.text !== undefined) {
        o.updateWorldMatrix(true, false);
        const b = o.geometry.boundingBox,
          q = Array.from({ length: 8 }, (_, i) =>
            px(new T.Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(o.matrixWorld)),
          );
        texts.push({
          id: o.userData.itemId,
          kind: o.userData.kind,
          text: o.userData.text,
          left: Math.min(...q.map((a) => a[0])),
          right: Math.max(...q.map((a) => a[0])),
          top: Math.min(...q.map((a) => a[1])),
          bottom: Math.max(...q.map((a) => a[1])),
        });
      } else if (o.userData.leader) {
        const a = o.geometry.attributes.position,
          segs = [];
        for (let i = 0; i + 1 < a.count; i += 2) segs.push([px(new T.Vector3().fromBufferAttribute(a, i)), px(new T.Vector3().fromBufferAttribute(a, i + 1))]);
        leaders.push({ id: o.userData.itemId, segments: segs });
      }
    }
    const v = views.get(getView()) || {};
    let hull = null;
    if (v.kind !== 'section') {
      const pts = [];
      for (const p of parts)
        if (p.o.visible && !ground(p.c))
          for (let i = 0; i < 8; i++)
            pts.push(px(new T.Vector3(i & 1 ? p.box.max.x : p.box.min.x, i & 2 ? p.box.max.y : p.box.min.y, i & 4 ? p.box.max.z : p.box.min.z)));
      hull = hullOf(pts);
    }
    return { texts, leaders, hull, width: W, height: H };
  }
 const ctx = { T, camera, viewport, parts, views, getView, dimensionExtent, dimensionObstacles,
   bounds, scopeBounds, ground, frame, textHeight, textWidth, segments, text, center,
   byId: new Map(parts.map(p => [p.c.id,p])), isPlan, isCallout, calloutLines, viewBasis, draw, getRenderer, dispatch,
   get probe() { return probe; }, set probe(value) { probe = value; },
   get lastLayout() { return lastLayout; }, set lastLayout(value) { lastLayout = value; },
 };
 return { ...ctx, computeLayout: (wanted,f) => computeLayout(wanted,f,ctx),
   setFont: value => { font = value; }, setCurrent: value => { current = value; },
   collect: callback => { const points = []; sink = points; try { callback(); } finally { sink = null; } return points; },
   screenBounds, screenLayout, layoutQuality: () => lastLayout };
}
