import { FontLoader } from './vendor/FontLoader.js';
import { localText } from './language.js';
import { renderers, getRenderer, dispatch } from './annotations/index.js';
import { createGeometry } from './annotations/layout-common.js';
import { viewBasis as basisOf } from './dimensions.js';

// 多类标注（标高、构件引注、轴号、剖切符号、说明）：内容来自 W2 已核的 scene.annotations。
// 尺寸链仍由 dimensions.js 绘制；其开关与布置链/选中构件下拉并入本面板“尺寸”一行，作为尺寸总开关。
// 文字与符号在重建时按“规则字高与屏幕可读下限(14px，按当前取景换算)取大者”定下世界尺寸，之后缩放旋转不改变世界坐标。
const CATEGORIES = [
  ['dimension_chain', 'Dimensions', '尺寸', true],
  ['level', 'Levels', '标高'],
  ['member_label', 'Labels', '构件引注'],
  ['grid', 'Grid', '轴号'],
  ['section_mark', 'Sections', '剖切符号'],
  ['note', 'Notes', '说明'],
  ['schedule', 'Schedules', '明细表'],
  ['outline', 'Outlines', '外框'],
];

export function createAnnotations({
  T,
  scene,
  camera,
  viewport,
  parts = [],
  cfg = {},
  views,
  getView = () => '',
  onChange = () => {},
  onLayout = () => {},
  dimensionToggle = () => null,
  dimensionExtent = () => [],
  dimensionObstacles = () => [],
}) {
  const items = (cfg.annotations || []).filter(item => getRenderer(item));
  const group = new T.Group();
  group.name = 'model-annotations';
  group.renderOrder = 9500;
  scene.add(group);
  const lineMaterial = new T.LineBasicMaterial({ color: 0x7a2d1f, transparent: true, opacity: 1, depthTest: false, depthWrite: false, toneMapped: false });
  const textMaterial = new T.MeshBasicMaterial({
    color: 0x7a2d1f,
    transparent: true,
    opacity: 1,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    side: T.DoubleSide,
  });
  const status = cfg.annotation_status || { missing: [] };
  const userChoice = {};
  let font = null,
    fontPending = null,
    error = '',
    lastKey = '',
    built = [];
  const geometry = createGeometry({ T, camera, viewport, parts, views, getView, dimensionExtent, dimensionObstacles,
    group, lineMaterial, textMaterial, basisOf, getRenderer, dispatch });
  const { frame, textHeight, draw, computeLayout, screenBounds, screenLayout } = geometry;
  const block = item => Boolean(renderers[item.kind].block?.(item, geometry));
  const visible = item => renderers[item.kind].visible?.(item, geometry) !== false;
  const panel = document.createElement('section');
  panel.className = 'annotation-control';
  panel.style.cssText = 'margin:10px 0 14px;padding:12px 14px;border:2px solid #789580;border-radius:6px;background:#e6f1e3;color:#284c36;font-size:14px';
  const heading = document.createElement('div');
  heading.style.cssText = 'font-weight:700;margin-bottom:6px';
  panel.append(heading);
  const boxes = {};
  for (const [kind, en, zh, external] of CATEGORIES) {
    const label = document.createElement('label');
    label.style.cssText = 'display:flex;align-items:center;gap:8px;min-height:30px;cursor:pointer';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.id = 'annotation-' + kind;
    input.dataset.kind = kind;
    input.style.cssText = 'width:20px;height:20px;margin:0';
    const name = document.createElement('span');
    name.dataset.en = en;
    name.dataset.zh = zh;
    label.append(input, name);
    panel.append(label);
    boxes[kind] = { input, name };
    input.onchange = () => {
      if (external) {
        const t = dimensionToggle();
        if (t && t.checked !== input.checked) {
          t.checked = input.checked;
          t.dispatchEvent(new Event('change'));
        }
        return;
      }
      userChoice[kind] = input.checked;
      onLayout();
      rebuild();
    };
  }
  // 原尺寸控件（开关、模式下拉、说明）移入“尺寸”一行，同一 #dimensions-toggle 为唯一开关。
  const dimensionControl = document.querySelector('.dimension-control');
  if (dimensionControl) {
    boxes.dimension_chain.input.closest('label').style.display = 'none';
    dimensionControl.style.cssText = 'margin:0 0 6px;padding:0;border:0;background:transparent;color:inherit;font-size:14px';
    const row = dimensionControl.querySelector('label');
    if (row) row.style.cssText = 'display:flex;align-items:center;gap:8px;min-height:30px;font-weight:400;cursor:pointer';
    const toggle = dimensionControl.querySelector('#dimensions-toggle');
    if (toggle) toggle.style.cssText = 'width:20px;height:20px;margin:0';
    heading.after(dimensionControl);
  }
  const missingNote = document.createElement('small');
  missingNote.style.cssText = 'display:block;margin-top:6px;line-height:1.5';
  panel.append(missingNote);
  document.querySelector('#shared-controls summary').after(panel);
  const externalCategory = kind => CATEGORIES.find(c => c[0] === kind)?.[3];
  const count = (kind, view) =>
    externalCategory(kind)
      ? (cfg.dimension_chains || []).filter((c) => c.view_ids.includes(view)).length
      : items.filter((i) => i.kind === kind && i.view_ids.includes(view)).length;
  // 切换视图即带出该视图全部标注；分类开关只用于手动隐藏（用户选择跨视图保持）。
  const enabled = (kind) => (externalCategory(kind) ? Boolean(dimensionToggle()?.checked) : userChoice[kind] ?? true);
  function updatePanel() {
    const view = getView();
    heading.textContent = localText('Annotations', '标注分类');
    for (const [kind] of CATEGORIES) {
      const { input, name } = boxes[kind],
        n = count(kind, view);
      input.checked = enabled(kind);
      input.disabled = n === 0 && !externalCategory(kind);
      name.textContent = localText(name.dataset.en, name.dataset.zh) + (n ? ` (${n})` : localText(' · none in view', ' · 本视图无'));
    }
    const missing = (status.missing || []).filter((m) => m.view === view);
    missingNote.textContent =
      error || missing.map((m) => `${localText('Missing', '缺')} ${m.kind}: ${m.reason || localText('reason required', '需补缺失理由')}`).join(' · ');
  }
  function loadFont() {
    if (font || fontPending) return;
    fontPending = new FontLoader()
      .loadAsync(new URL('./vendor/helvetiker_regular.typeface.json', import.meta.url).href)
      .then((value) => {
        font = value;
        geometry.setFont(value);
        rebuild();
      })
      .catch((e) => {
        error = localText('3D font unavailable: ', '实体字形加载失败：') + e.message;
        updatePanel();
      })
      .finally(() => {
        fontPending = null;
      });
  }
  // 明细表与说明是图纸上的文字块：停靠视窗右侧（竖排）或底部（横排），取景按两种停靠各算一次、取模型更大者并让出其占位，不压模型；
  // 手机单列布局（main 为 block）时移到视窗下方随页面流动，不占视窗。dock(side) 设定停靠并返回占位像素（右侧为宽，底部为高）。
  const tables = document.createElement('div');
  tables.id = 'annotation-schedules';
  viewport.append(tables);
  const stacked = () => getComputedStyle(viewport.parentElement).display === 'block';
  const DOCK = {
    right:
      'position:absolute;right:8px;top:8px;left:auto;bottom:auto;display:flex;flex-direction:column;align-items:flex-end;gap:6px;max-width:46%;max-height:calc(100% - 80px);overflow:auto;z-index:3',
    bottom:
      'position:absolute;left:8px;right:150px;bottom:8px;top:auto;display:flex;flex-direction:row;flex-wrap:wrap;align-items:flex-end;gap:6px;max-height:45%;overflow:auto;z-index:3',
  };
  tables.style.cssText = DOCK.right;
  function dock(side) {
    if (stacked()) {
      if (tables.parentElement === viewport) viewport.after(tables);
      tables.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;padding:8px;overflow-x:auto';
      return 0;
    }
    if (tables.parentElement !== viewport) viewport.append(tables);
    tables.style.cssText = DOCK[side];
    if (!tables.childElementCount) return 0;
    return (side === 'right' ? tables.offsetWidth : tables.offsetHeight) + 16;
  }
  function drawTables(list) {
    tables.replaceChildren();
    for (const item of list) dispatch(item, 'drawTable', [item, tables]);
  }
  function clear() {
    tables.replaceChildren();
    for (const o of [...group.children]) {
      o.geometry.dispose();
      group.remove(o);
    }
    built = [];
  }
  function rebuild() {
    clear();
    error = '';
    lastKey = viewKey();
    const all = items.filter((i) => i.view_ids.includes(getView()) && enabled(i.kind)),
      wanted = all.filter(i => !block(i) && visible(i));
    drawTables(all.filter(block));
    built.push(...all.filter(block).map((i) => i.id));
    if (wanted.length && !font) {
      loadFont();
    } else if (font) {
      const f = frame();
      let L = null;
      try {
        L = computeLayout(wanted, f);
      } catch (e) {
        error = e.message;
      }
      for (const item of wanted) {
        geometry.setCurrent(item);
        try {
          draw(item, f, L);
          built.push(item.id);
        } catch (e) {
          error = e.message;
        }
      }
      geometry.setCurrent(null);
    }
    updatePanel();
    onChange();
  }
  // 视图、尺寸文字位置或可见构件集变化时重排（构件图层开关不触发重建事件，由签名捕获）。
  const viewKey = () =>
    getView() +
    '|' +
    parts.filter((p) => p.o.visible).length +
    '|' +
    dimensionObstacles()
      .map((o) => o.map((p) => p.x.toFixed(2) + ',' + p.z.toFixed(2)).join(' '))
      .join(';');
  function update() {
    if (lastKey !== viewKey()) rebuild();
  }
  // 取景用：按与绘制相同的几何估算当前视图已开启标注的外包点（无需字形，文字宽按字数估算）。
  function extent() {
    const wanted = items.filter(i => i.view_ids.includes(getView()) && enabled(i.kind) && !block(i) && visible(i)),
      f = frame();
    let L = null;
    try {
      L = computeLayout(wanted, f);
    } catch (e) {}
    return geometry.collect(() => {
      for (const item of wanted) { try { draw(item, f, L); } catch (e) {} }
    });
  }
  document.addEventListener('model-language', updatePanel);
  // 尺寸开关改变尺寸链外包，标注位置随之重排。
  dimensionToggle()?.addEventListener('change', () => rebuild());
  rebuild();
  return {
    update,
    rebuild,
    extent,
    dock,
    state: () => ({
      screenLayout: screenLayout(),
      layoutQuality: geometry.layoutQuality(),
      fontReady: Boolean(font),
      error,
      view: getView(),
      textHeight: textHeight(),
      screenBounds: screenBounds(),
      categories: Object.fromEntries(
        CATEGORIES.map(([kind]) => [kind, { enabled: enabled(kind), count: count(kind, getView()), disabled: boxes[kind].input.disabled }]),
      ),
      visibleItems: [...built],
      texts: group.children.filter((o) => o.isMesh && o.userData.text !== undefined).map((o) => o.userData.text),
      objects: group.children.length,
      missing: (status.missing || []).filter((m) => m.view === getView()),
    }),
  };
}
