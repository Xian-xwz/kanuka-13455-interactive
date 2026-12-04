import { configurationViews, configurationPreferredView } from './configuration.js';
import { OrbitControls } from './vendor/OrbitControls.js';
import { createDrawingOrbit } from './drawing-orbit.js';
import { createSlidingSection } from './sliding-section.js';
export function createCameraControls(camera, canvas) {
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.1;
  controls.minZoom = 0.25;
  controls.maxZoom = 10;
  controls.maxPolarAngle = Math.PI * 0.495;

  return controls;
}
export function createBaseLines({ T, scene, cfg }) {
  const baseLines = new Map();
  for (const presetView of configurationViews(cfg)) {
    const outlines = presetView.drawing_layout?.base;
    if (!outlines?.length) continue;
    const vertices = [];
    for (const ring of outlines)
      for (let index = 0; index < ring.length; index++) {
        for (const [east, north] of [ring[index], ring[(index + 1) % ring.length]]) vertices.push(east / 1000, 0.601, -north / 1000);
      }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
    const lines = new T.LineSegments(geometry, new T.LineBasicMaterial({ color: 0x808080 }));
    lines.visible = false;
    scene.add(lines);
    baseLines.set(presetView.id, lines);
  }

  return baseLines;
}
export function createCameraFocus(env, { state, viewport, canvas, compact, controls, views, annotations, dimensions, onApply, onMove, onChange }) {
  const { T, scene, camera, parts, model, cfg, groundGroup, groundBoxes } = env;
  const isTerrain = (c) => ['existing_ground', 'finished_ground', 'finished_ground_schematic'].includes(c.role);

  // 优先采用建筑外壳确定旋转中心；只有楼架或桩基的项目使用实际主体构件。
  const buildingBox = new T.Box3();
  for (const p of parts) if (['walls', 'roof', 'ground_slab'].includes(p.c.group)) buildingBox.union(p.box);
  if (buildingBox.isEmpty()) for (const p of parts) if (!isTerrain(p.c) && !['site', 'terrain'].includes(p.c.group)) buildingBox.union(p.box);
  if (buildingBox.isEmpty()) buildingBox.setFromObject(model);
  const buildingCenter = buildingBox.getCenter(new T.Vector3());
  const sectionBoxes = parts
    .filter((p) => !p.box.isEmpty() && !p.c.display_only && !isTerrain(p.c) && !['site', 'terrain'].includes(p.c.group))
    .map((p) => p.box);
  const sliding = createSlidingSection({
    T,
    scene,
    viewport,
    views: configurationViews(cfg),
    boxes: sectionBoxes.length ? sectionBoxes : [buildingBox],
    onApply,
    onMove,
  });
  const isOverall = (v) => v?.kind === 'hero' && (!v.direction || Math.hypot(v.direction[0], v.direction[2]) > 0.05 * Math.abs(v.direction[1]));
  const preferred = views.get(configurationPreferredView(cfg));
  const overviewView = isOverall(preferred) ? preferred : configurationViews(cfg).find(isOverall);
  const orbit = createDrawingOrbit({ T, camera, controls, canvas, buildingCenter, parts, views, getView: () => state.view, overviewView });

  const corners = (b) => Array.from({ length: 8 }, (_, i) => new T.Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z));

  // 取景与标注字高互相依赖（字高取屏幕下限换算、标注外包又决定取景），迭代三次收敛后标注再据最终相机重排。
  function fit(direction) {
    for (let pass = 0; pass < 6; pass++) fitOnce(direction);
    annotations.rebuild();
  } // 取景定稿后按最终相机重排一次
  function fitOnce(direction) {
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = true;
    const current = views.get(state.view),
      plan = current.kind === 'plan',
      box = new T.Box3();
    // 平面图按可见构件取景，不含示意场地（场地板只是底色，撑大取景会让构件和标注过小）。
    for (const p of parts)
      if (
        p.o.visible &&
        !(current.directory && isTerrain(p.c)) &&
        !(plan && ['site', 'terrain'].includes(p.c.group)) &&
        (!current.fit_focus || current.focus_groups?.includes(p.c.group))
      )
        box.union(p.box);
    if (current.fit_focus && !box.isEmpty()) box.expandByVector(new T.Vector3(2.5, 0.6, 0));
    if (groundGroup.visible && !current.directory) for (const b of groundBoxes) box.union(b);
    if (box.isEmpty()) {
      for (const p of parts) box.union(p.box);
    }
    for (const point of [...annotations.extent(), ...dimensions.extent()]) box.expandByPoint(point);
    if (compact.matches && current === overviewView) box.copy(buildingBox);
    // 目录楼层视图以可见构件外包中心为旋转轴：只显示局部构件（如 meadway 基础层仅 GAP-02）时，
    // 若仍绕整栋建筑中心旋转，靠非对称视锥居中的构件一拖动就甩出画面。总览与没有勾选目录的整体项目图仍用建筑中心；
    // 挂在楼层下、带勾选行的项目图按楼层视图处理。
    const center = current.directory && current !== overviewView && !box.isEmpty() ? box.getCenter(new T.Vector3()) : buildingCenter;
    camera.up.set(0, 1, 0);
    camera.zoom = 1;
    controls.target.copy(center);
    camera.position.copy(center).add(new T.Vector3(...direction).normalize().multiplyScalar(90));
    camera.lookAt(center);
    camera.updateMatrixWorld();
    // 明细表/说明让位：右侧停靠扣宽、底部停靠扣高，取每像素世界长度较小（模型较大）者；正交视锥不对称，使模型居中于剩余区域。
    const W = viewport.clientWidth,
      H = viewport.clientHeight,
      ps = corners(box).map((p) => p.applyMatrix4(camera.matrixWorldInverse)),
      xs = ps.map((p) => p.x),
      ys = ps.map((p) => p.y);
    const dx = Math.max(...xs) - Math.min(...xs),
      dy = Math.max(...ys) - Math.min(...ys),
      need = (uw, uh) => Math.max(dx / 0.88 / uw, dy / 0.76 / uh) * dimensions.frameScale();
    const rw = Math.min(annotations.dock('right'), W * 0.55),
      bh = Math.min(annotations.dock('bottom'), H * 0.45),
      bottomBetter = bh > 0 && need(W, H - bh) < need(W - rw, H);
    const uw = bottomBetter ? W : W - rw,
      uh = bottomBetter ? H - bh : H,
      wpp = need(uw, uh);
    annotations.dock(bottomBetter ? 'bottom' : 'right');
    orbit.setArea(uw, uh);
    camera.left = (-uw / 2) * wpp;
    camera.right = (W - uw / 2) * wpp;
    camera.top = (uh / 2) * wpp;
    camera.bottom = -(H - uh / 2) * wpp;
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2,
      cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    camera.left += cx;
    camera.right += cx;
    camera.top += cy;
    camera.bottom += cy;
    camera.updateProjectionMatrix();
    controls.update();
    onChange();
  }

  return { sliding, orbit, fit, overviewView };
}
