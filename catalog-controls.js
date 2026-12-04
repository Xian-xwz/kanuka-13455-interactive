import { configurationPalette, configurationWallProperties } from './configuration.js';
import { wallValue } from './presentation.js';
import { translateTree } from './language.js';
export function createCatalogControls(env, { state, selection, onApply, onChange }) {
  const { parts, cfg, renderer } = env;
  const { highlight, refreshLocalModel } = selection;
  const matchesCatalog = (c) =>
    !state.catalogFilter ||
    (state.catalogFilter.groups.has(typeof c === 'string' ? c : c.group) && (!state.catalogFilter.roles || state.catalogFilter.roles.has(c.role)));
  const candidateColors = { fire: '#A33F4A', load_bearing: '#315C9D', bracing: '#70478B', non_bearing: '#286B63', unknown: '#626970', context: '#DAD5C9' };
  const themeColors = { ...candidateColors, ...configurationPalette(cfg)?.colors };
  const wallProperties = configurationWallProperties(cfg, env.meta);
  const baseColors = new Map(parts.flatMap((p) => p.meshes.map((m) => [m, m.material.color.clone()])));

  function applyTheme() {
    const effective = state.catalog === 'arc' ? 'material' : state.wallTheme;
    for (const p of parts)
      if (p.c.group === 'walls')
        for (const m of p.meshes) {
          if (effective === 'material') m.material.color.copy(baseColors.get(m));
          else {
            const value = wallValue(wallProperties[p.c.id], effective);
            m.material.color.set(value === null ? themeColors.unknown : value ? themeColors[effective] : themeColors.context);
          }
          m.material.emissive.setHex(0);
          if (p === state.selected) highlight.rebase(m);
        }
    document.querySelector('#wall-theme').disabled = state.catalog === 'arc';
    document.querySelector('#theme-status').textContent =
      effective === 'material'
        ? 'Material / 材质色'
        : 'Candidate palette / 候选色表 · ' +
          (configurationPalette(cfg)?.status === 'approved' ? 'Source / 来源：' + configurationPalette(cfg).source : 'Pending palette approval / 待色表核定') +
          ' · Grey: unknown / 灰色为未知';
    refreshLocalModel();
    renderer.shadowMap.needsUpdate = true;
    onChange();
    translateTree();
  }

  // 切专业只切换目录。筛选是独立状态，与原楼层及剖切取交集。
  const catalogButtons = [...document.querySelectorAll('[data-catalog]')],
    filterButtons = [...document.querySelectorAll('[data-catalog-filter]')];
  const allSystems = document.querySelector('#catalog-all');
  function updateCatalog() {
    for (const b of catalogButtons) {
      const active = b.dataset.catalog === state.catalog;
      b.setAttribute('aria-pressed', String(active));
      document.getElementById(b.getAttribute('aria-controls')).hidden = !active;
    }
    for (const b of filterButtons) {
      const active = b === state.catalogFilter?.button;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    }
    allSystems.setAttribute('aria-pressed', String(!state.catalogFilter));
    document.querySelector('#catalog-status').textContent = state.catalogFilter
      ? `Filtered / 筛选：${state.catalogFilter.label}`
      : 'All systems visible where enabled / 按当前视图显示全部系统';
    translateTree();
  }
  for (const b of catalogButtons)
    b.onclick = () => {
      state.catalog = b.dataset.catalog;
      updateCatalog();
      applyTheme();
    };
  for (const b of filterButtons)
    b.onclick = () => {
      state.catalogFilter = {
        button: b,
        groups: new Set(b.dataset.catalogFilter.split(' ')),
        roles: b.dataset.catalogRole ? new Set(b.dataset.catalogRole.split(' ')) : null,
        label: b.firstChild.textContent.trim(),
      };
      updateCatalog();
      onApply();
    };
  allSystems.onclick = () => {
    if (!state.catalogFilter) return;
    state.catalogFilter = null;
    updateCatalog();
    onApply();
  };
  function initialize() {
    updateCatalog();
    applyTheme();
  }
  document.querySelector('#wall-theme').onchange = (e) => {
    state.wallTheme = e.target.value;
    applyTheme();
  };

  return { matchesCatalog, updateCatalog, applyTheme, initialize };
}
