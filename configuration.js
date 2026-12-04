import { installLayerScope } from './view-focus.js';
// 项目差异只来自配置与模型；目录缺项保留可解释状态。
export function configureControls(cfg, meta) {
  // cut_line 使用剖面地形切线，由原场地开关控制。
  for (const view of cfg.views) if (view.terrain === 'cut_line' && view.kind !== 'section') throw Error('terrain cut_line 仅支持 section 视图');
  const text = (id, value) => (document.getElementById(id).textContent = value || '');
  text('brand', cfg.brand);
  text('project-label', cfg.projectLabel || meta.project);
  document.title = cfg.projectLabel || meta.project;
  if (cfg.review_link) {
    const a = document.createElement('a');
    a.href = cfg.review_link;
    a.className = 'project-review-link';
    a.textContent = 'Connection review / 连接核对';
    document.querySelector('header').append(a);
  }
  const views = document.getElementById('views');
  views.replaceChildren();
  // 目录叠加后，项目图带 parent，按场景顺序紧随所属目录视图显示为缩进子项（不再单列“项目专用图”）。
  // 旧包的 project_drawing 同样按子项显示。
  for (const v of cfg.views) {
    const b = document.createElement('button');
    b.dataset.view = v.id;
    b.textContent = v.label || v.title || v.id;
    const sub = document.createElement('small');
    sub.textContent = v.label_zh || v.subtitle || '';
    b.append(sub);
    if (v.parent || v.project_drawing) b.classList.add('sub-view');
    if (v.parent) b.dataset.parent = v.parent;
    views.append(b);
  }
  const layerBox = document.getElementById('floor-layers');
  cfg.floor_layers = cfg.floor_layers.filter((l) =>
    meta.components.some((c) => (!l.groups || l.groups.includes(c.group)) && (!l.floors || l.floors.includes(c.floor))),
  );
  for (const l of cfg.floor_layers) {
    const label = document.createElement('label');
    label.className = 'toggle';
    const name = document.createElement('span');
    name.textContent = l.label;
    const input = document.createElement('input');
    input.id = 'layer-' + l.id;
    input.type = 'checkbox';
    input.checked = true;
    label.append(name, input);
    layerBox.append(label);
  }
  installLayerScope(cfg);
  const levels = document.getElementById('levels');
  for (const note of cfg.levelNotes || []) {
    const p = document.createElement('p');
    p.textContent = note.text;
    levels.append(p);
  }
  for (const id of ['roof', 'trusses', 'terrain']) {
    const e = document.getElementById(id),
      available =
        id === 'terrain'
          ? Boolean(cfg.ground) || meta.components.some((c) => ['finished_ground', 'existing_ground', 'finished_ground_schematic'].includes(c.role))
          : meta.components.some((c) => c.group === id);
    e.dataset.unavailable = String(!available);
    e.disabled = !available;
    if (!available) e.closest('label').append(' · Not modeled / 未建模');
  }
  for (const b of document.querySelectorAll('[data-wall]')) b.disabled = b.dataset.wall !== 'solid' && !cfg.framing_floors.length;
  text(
    'framing-status',
    cfg.framing_floors.length ? 'Framing follows supplied model scope / 骨架限已建楼层' : 'Timber framing not supplied / 无木墙骨架资料，显示完整墙',
  );
  const surface = document.getElementById('surface');
  for (const kind of cfg.ground_states || []) {
    const o = document.createElement('option');
    o.value = kind;
    o.textContent = kind === 'finished' ? 'Finished / 完成地形' : kind === 'existing' ? 'Existing / 现状地形' : kind;
    surface.append(o);
  }
  surface.value = cfg.ground_default || 'finished';
  for (const button of document.querySelectorAll('[data-catalog-filter]')) {
    const key = button.dataset.catalogFilter;
    if (cfg.catalog_mappings?.[key]) button.dataset.catalogFilter = cfg.catalog_mappings[key].join(' ');
    const groups = button.dataset.catalogFilter.split(' '),
      roles = button.dataset.catalogRole?.split(' ');
    const available = meta.components.some((c) => groups.includes(c.group) && (!roles || roles.includes(c.role)));
    if (button.hasAttribute('data-catalog-when-present')) {
      button.hidden = !available;
      if (available) button.parentElement.querySelector('[data-catalog-placeholder]').hidden = true;
    } else if (!available) {
      button.disabled = true;
      button.append(' · Not modeled / 未建模');
    }
  }
  for (const discipline of ['arc', 'st'])
    if (cfg.disciplines && !cfg.disciplines.includes(discipline)) document.querySelector(`[data-catalog="${discipline}"]`).hidden = true;
}

// 主脚本及其职责模块通过具名入口读取场景与清单，保持旧包的默认值。
export const configurationViews = (cfg) => cfg.views;
export const configurationLayers = (cfg) => cfg.floor_layers;
export const configurationDefaultView = (cfg) => cfg.default_view || cfg.views[0].id;
export const configurationPreferredView = (cfg) => cfg.default_view;
export const configurationInitialSurface = (cfg) => cfg.ground_default || 'finished';
export const configurationDefaultCatalog = (cfg) => cfg.default_catalog || 'arc';
export const configurationUsesFramework = (cfg) => cfg.viewer_framework === 1;
export const configurationIsEnvelopeFloor = (cfg, floor) => cfg.framing_floors.includes(floor);
export const configurationLevel = (cfg, block, floor) => cfg.levels[block]?.[floor];
export const configurationGroundStates = (cfg) => cfg.ground_states || [];
export const configurationDetailSlots = (cfg) => cfg.detail_slots || [];
export const configurationRevalidation = (cfg, id) => cfg.revalidation?.[id] || [];
export const configurationPalette = (cfg) => cfg.semantic_palette;
export const configurationWallProperties = (cfg, meta) =>
  cfg.wall_properties?.metadata_sha256 === meta.metadata_sha256 ? cfg.wall_properties.components || {} : {};
export const configurationProject = (meta) => meta.project;
export const configurationCadViews = (cfg) => cfg.cad_export?.views;

export const configurationViewMap = (cfg) => new Map(cfg.views.map((view) => [view.id, view]));
export const configurationViewHasDirectory = (views, id) => Boolean(views.get(id).directory);
export const configurationViewLabel = (views, id) => {
  const view = views.get(id);
  return view.label || view.title || id;
};
