import { configurationUsesFramework, configurationLayers, configurationIsEnvelopeFloor, configurationGroundStates } from './configuration.js';
import { createViewDirectory } from './view-focus.js';
export function createLayerDirectory(cfg, onChange) {
  // viewer_framework 包：屋面/屋架只由 scene.floor_layers 驱动，固定开关不渲染（旧包不变）。
  const framework = configurationUsesFramework(cfg);
  const soleLayer = (g) => (framework ? configurationLayers(cfg).find((l) => l.groups?.length === 1 && l.groups[0] === g && !l.floors)?.id : undefined);
  const roofLayer = soleLayer('roof'),
    trussLayer = soleLayer('trusses');
  for (const [id, layer] of [
    ['roof', roofLayer],
    ['trusses', trussLayer],
  ])
    if (layer) {
      const label = document.getElementById(id).closest('label');
      label.hidden = true;
      label.style.display = 'none';
    }

  const layers = Object.fromEntries(configurationLayers(cfg).map((l) => [l.id, true]));
  const directoryVisibility = new Map();
  const directory = createViewDirectory((ids, checked) => {
    for (const id of ids) directoryVisibility.set(id, checked);
    onChange();
  });

  const terrainByView = {};
  const isEnvelope = (c) => configurationIsEnvelopeFloor(cfg, c.floor) && ['walls', 'opening_infill'].includes(c.group);
  const layerOf = (c) => configurationLayers(cfg).find((l) => (!l.groups || l.groups.includes(c.group)) && (!l.floors || l.floors.includes(c.floor)))?.id;

  function preset(id, { state, views, sliding, overviewView, hasTerrain, hasDisplayTerrain, setGroundSurface, applyView }) {
    sliding.close();
    state.view = id;
    const current = views.get(id);
    for (const l of configurationLayers(cfg)) layers[l.id] = true;
    for (const k of current.layers_off || []) if (k in layers) layers[k] = false;
    document.dispatchEvent(new CustomEvent('model-view-change', { detail: id }));
    state.roof = current.roof ?? current.kind !== 'plan';
    state.trusses = current.trusses ?? !current.groups;
    if (roofLayer) {
      layers[roofLayer] = state.roof;
      state.roof = true;
    }
    if (trussLayer) {
      layers[trussLayer] = state.trusses;
      state.trusses = true;
    }
    state.terrain = terrainByView[id] ?? (current.terrain === 'cut_line' ? true : current.terrain ?? hasTerrain);
    if (configurationGroundStates(cfg).includes(current.ground_surface)) {
      state.surface = current.ground_surface;
      setGroundSurface(state.surface);
      document.querySelector('#surface').value = state.surface;
    }
    if (current.directory) {
      directoryVisibility.clear();
      for (const row of current.directory) for (const id of row.members) directoryVisibility.set(id, row.checked);
      state.terrain = terrainByView[id] ?? (current === overviewView && hasDisplayTerrain);
    }
    directory.show(current);
    state.wallMode = current.wall_mode || 'solid';
    applyView();
  }

  return { layers, roofLayer, trussLayer, directoryVisibility, terrainByView, isEnvelope, layerOf, preset };
}
