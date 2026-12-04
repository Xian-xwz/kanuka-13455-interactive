// 切面和线框共用建筑的世界坐标。相机环绕或缩放时，切面仍固定在建筑上。
export function createSlidingSection({ T, scene, viewport, boxes, views, onApply, onMove }) {
  const tool = document.createElement('div');
  tool.className = 'sliding-section';
  tool.innerHTML = `
    <button type="button" class="section-switch" aria-expanded="false" aria-controls="section-slider">Section cut / 剖切</button>
    <div id="section-slider" hidden>
      <div class="section-directions">
        <button type="button" data-direction="longitudinal">Long section / 纵剖</button>
        <button type="button" data-direction="transverse">Cross section / 横剖</button>
        <button type="button" data-direction="horizontal">Plan cut / 水平剖</button>
      </div>
      <label><span class="section-input-label">Section position / 切面位置</span><input type="range" min="0" max="1000" step="1" value="500"></label>
    </div>`;
  viewport.append(tool);
  const toggle = tool.querySelector('.section-switch');
  const panel = tool.querySelector('#section-slider');
  const range = panel.querySelector('input');
  const buttons = [...panel.querySelectorAll('[data-direction]')];

  const reference = new T.Vector3(0, 0, -1);
  const preset = views
    .flatMap((view) => Object.values(view.sections || {}))
    .find((s) => Array.isArray(s.normal) && Math.hypot(s.normal[0], s.normal[2]) > 0.001);
  if (preset) reference.set(preset.normal[0], 0, preset.normal[2]).normalize();
  // 在项目轴系中投影各构件，斜向建筑也按两个水平跨度区分长向和短向。
  function measure(axis) {
    let min = Infinity,
      max = -Infinity;
    const center = new T.Vector3(),
      half = new T.Vector3();
    for (const box of boxes) {
      const middle = box.getCenter(center).dot(axis);
      box.getSize(half).multiplyScalar(0.5);
      const r = Math.abs(axis.x) * half.x + Math.abs(axis.y) * half.y + Math.abs(axis.z) * half.z;
      min = Math.min(min, middle - r);
      max = Math.max(max, middle + r);
    }
    return { axis, radius: (max - min) / 2, middle: (max + min) / 2 };
  }
  const first = measure(reference);
  const second = measure(new T.Vector3(reference.z, 0, -reference.x));
  const down = measure(new T.Vector3(0, -1, 0));
  const [short, long] = first.radius <= second.radius ? [first, second] : [second, first];
  const center = new T.Vector3();
  for (const span of [short, long, down]) center.addScaledVector(span.axis, span.middle);
  const directions = {
    longitudinal: { normal: short, across: long, along: down },
    transverse: { normal: long, across: short, along: down },
    horizontal: { normal: down, across: long, along: short },
  };
  const plane = new T.Plane();
  const positions = new T.Float32BufferAttribute(new Float32Array(12), 3);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', positions);
  const frame = new T.LineLoop(geometry, new T.LineBasicMaterial({ color: 0x426b64, depthTest: false }));
  frame.frustumCulled = false;
  frame.renderOrder = 10;
  frame.visible = false;
  scene.add(frame);
  let direction = 'longitudinal';
  let moving = false;
  const offsets = { longitudinal: 500, transverse: 500, horizontal: 500 };

  function orient() {
    const { normal, across, along } = directions[direction];
    plane.normal.copy(normal.axis);
    const u = across.axis.clone().multiplyScalar(across.radius * 1.03);
    const v = along.axis.clone().multiplyScalar(along.radius * 1.03);
    for (const [i, [a, b]] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].entries()) {
      const point = u.clone().multiplyScalar(a).addScaledVector(v, b);
      positions.setXYZ(i, point.x, point.y, point.z);
    }
    positions.needsUpdate = true;
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.direction === direction));
    range.value = String(offsets[direction]);
    move();
  }
  function move() {
    const value = Number(range.value);
    offsets[direction] = value;
    frame.position.copy(center).addScaledVector(plane.normal, directions[direction].normal.radius * (1 - value / 500));
    plane.setFromNormalAndCoplanarPoint(plane.normal, frame.position);
  }
  function close() {
    panel.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    frame.visible = false;
    moving = false;
  }
  toggle.onclick = () => {
    if (frame.visible) close();
    else {
      panel.hidden = false;
      frame.visible = true;
      toggle.setAttribute('aria-expanded', 'true');
      orient();
    }
    onApply();
  };
  for (const button of buttons)
    button.onclick = () => {
      direction = button.dataset.direction;
      moving = false;
      orient();
      onApply();
    };
  range.oninput = () => {
    moving = true;
    move();
    onMove();
  };
  function settle() {
    if (!moving) return;
    moving = false;
    onApply();
  }
  range.onchange = range.onblur = range.onpointercancel = settle;
  return {
    close,
    get plane() {
      return frame.visible ? plane : null;
    },
    get moving() {
      return moving;
    },
  };
}
