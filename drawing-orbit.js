// 读图时沿用预设投影；第一次真正拖动才进入以建筑为中心的环绕姿态。
export function createDrawingOrbit({ T, camera, controls, canvas, buildingCenter, parts, views, getView, overviewView }) {
  const overview = overviewView?.direction ?? [1, 0.72, 1];
  const overviewPhi = Math.atan2(Math.hypot(overview[0], overview[2]), overview[1]);
  const offset = new T.Vector3(),
    sphere = new T.Spherical();
  let armed = null,
    active = false,
    elapsed = 0,
    previous = 0,
    tilt = 0,
    lastTime = 0,
    section = null;
  let usableWidth = 0,
    usableHeight = 0,
    reading = null;

  function reset() {
    armed = null;
    active = false;
    section = null;
  }
  function rememberReading() {
    reading = {
      view: getView(),
      width: canvas.clientWidth,
      height: canvas.clientHeight,
      left: camera.left,
      right: camera.right,
      top: camera.top,
      bottom: camera.bottom,
    };
  }
  function resetReading(applyPreset) {
    const saved = active && reading;
    applyPreset();
    if (saved && saved.view === getView() && saved.width === canvas.clientWidth && saved.height === canvas.clientHeight) {
      const { left, right, top, bottom } = saved;
      Object.assign(camera, { left, right, top, bottom });
      camera.updateProjectionMatrix();
      reading = saved;
    }
  }
  function start() {
    const view = views.get(getView());
    if (active || view === overviewView) return;
    active = true;
    elapsed = 0;
    previous = 0;
    lastTime = performance.now();
    sphere.setFromVector3(offset.copy(camera.position).sub(controls.target));
    tilt = overviewPhi - sphere.phi;
    if (view.kind === 'section') {
      const box = new T.Box3();
      for (const p of parts) if (p.o.visible && view.focus_groups?.includes(p.c.group)) box.union(p.box);
      if (!box.isEmpty()) {
        const corners = Array.from(
          { length: 8 },
          (_, i) => new T.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z),
        );
        section = { corners, original: [camera.left, camera.right, camera.bottom, camera.top], zoom: camera.zoom };
      }
    }
  }
  canvas.addEventListener(
    'pointerdown',
    (e) => {
      armed = e.isPrimary && e.button === 0 && !e.ctrlKey && !e.shiftKey && !e.metaKey ? [e.pointerId, e.clientX, e.clientY] : null;
    },
    true,
  );
  canvas.addEventListener(
    'pointermove',
    (e) => {
      if (armed && e.pointerId === armed[0] && e.buttons === 1 && Math.hypot(e.clientX - armed[1], e.clientY - armed[2]) >= 4) {
        start();
        armed = null;
      }
    },
    true,
  );
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
    canvas.addEventListener(
      event,
      () => {
        armed = null;
      },
      true,
    );

  function tiltStep(now) {
    if (!active || previous === 1) return false;
    elapsed += Math.max(0, now - lastTime);
    lastTime = now;
    const t = Math.min(1, elapsed / 240),
      blend = t * t * (3 - 2 * t);
    sphere.setFromVector3(offset.copy(camera.position).sub(controls.target));
    sphere.phi = T.MathUtils.clamp(sphere.phi + tilt * (blend - previous), 0.0001, controls.maxPolarAngle);
    camera.position.copy(controls.target).add(offset.setFromSpherical(sphere));
    previous = blend;
    return true;
  }
  // 将建筑中心与阳台投影到当前相机平面；仅用正交取景容纳它们，不移动旋转轴。
  function frameSection() {
    if (!section) return;
    camera.updateMatrixWorld();
    const rect = new T.Box3();
    for (const p of section.corners) rect.expandByPoint(offset.copy(p).applyMatrix4(camera.matrixWorldInverse));
    const focus = rect.getCenter(new T.Vector3()),
      pivot = buildingCenter.clone().applyMatrix4(camera.matrixWorldInverse);
    rect.expandByPoint(focus.lerp(pivot, previous));
    const [l, r, b, t] = section.original,
      w = canvas.clientWidth,
      h = canvas.clientHeight;
    const uw = Math.min(usableWidth, w),
      uh = Math.min(usableHeight, h);
    if (!uw || !uh) return;
    const scale = Math.max((r - l) / w, ((rect.max.x - rect.min.x) * section.zoom) / (uw * 0.86), ((rect.max.y - rect.min.y) * section.zoom) / (uh * 0.78));
    const center = rect.getCenter(offset);
    // 相机平移沿用用户输入。投影偏移按建筑中心的相对坐标计算。
    const tar = controls.target.clone().applyMatrix4(camera.matrixWorldInverse);
    const px = center.x - pivot.x + tar.x,
      py = center.y - pivot.y + tar.y;
    const cx = T.MathUtils.lerp((l + r) / 2, px + ((w - uw) * scale) / 2, previous);
    const cy = T.MathUtils.lerp((b + t) / 2, py - ((h - uh) * scale) / 2, previous);
    camera.left = cx - (w * scale) / 2;
    camera.right = cx + (w * scale) / 2;
    camera.top = cy + (h * scale) / 2;
    camera.bottom = cy - (h * scale) / 2;
    camera.updateProjectionMatrix();
  }
  return {
    reset,
    rememberReading,
    resetReading,
    tiltStep,
    frameSection,
    setArea(w, h) {
      usableWidth = w;
      usableHeight = h;
    },
  };
}
