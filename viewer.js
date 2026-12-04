import {
  configureControls,
  configurationCadViews,
  configurationViewMap,
  configurationViewHasDirectory,
  configurationViewLabel,
  configurationDefaultView,
  configurationInitialSurface,
  configurationLayers,
  configurationDefaultCatalog,
} from './configuration.js';
import { installMobileControls } from './mobile-controls.js';
import { createDimensions } from './dimensions.js';
import { createAnnotations } from './annotations.js';
import { createViewControls } from './view-controls.js';
import { configureLanguage, translateTree, translated } from './language.js';
import { createCameraControls, createBaseLines, createCameraFocus } from './camera-focus.js';
import { createLayerDirectory } from './layer-directory.js';
import { createTerrainDisplay } from './terrain-display.js';
import { createSelectionDetails } from './selection-details.js';
import { createCatalogControls } from './catalog-controls.js';
import { createViewDisplay } from './view-display.js';
import { installViewerDiagnostics } from './viewer-diagnostics.js';

export function install(env) {
  const { T, scene, renderer, camera, parts, cfg, setGroundSurface, caps } = env;
  configureLanguage(cfg);
  configureControls(cfg, env.meta);
  translateTree();
  if (configurationCadViews(cfg)) import('./cad-export.js').then((module) => module.installCadExport(configurationCadViews(cfg)));

  const viewport = document.querySelector('#viewport'),
    canvas = renderer.domElement;
  const views = configurationViewMap(cfg);
  const state = {
    view: configurationDefaultView(cfg),
    roof: true,
    terrain: false,
    trusses: false,
    selected: null,
    localModel: null,
    surface: configurationInitialSurface(cfg),
    wallMode: 'solid',
    terrainTranslucent: false,
    catalog: configurationDefaultCatalog(cfg),
    catalogFilter: null,
    wallTheme: 'material',
  };
  let dirty = true,
    down = null,
    initialized = false;
  const onChange = () => (dirty = true);
  const meshMap = new Map(),
    baseTransforms = parts.map((p) => p.o.matrixWorld.toArray());
  for (const p of parts) for (const m of p.meshes) meshMap.set(m, p);
  const selection = createSelectionDetails(env, {
    state,
    viewport,
    canvas,
    meshMap,
    getDimensions: () => dimensions,
    matchesCatalog: (c) => catalogControls.matchesCatalog(c),
    isEnvelope: (c) => layersControl.isEnvelope(c),
    onChange,
  });
  const { clearSelection, isSelectionClipped, updateSelectionVisibility, renderDetails, highlight, pick } = selection;
  if (navigator.maxTouchPoints > 0 || matchMedia('(pointer: coarse)').matches)
    document.querySelector('.gestures').innerHTML = 'One finger: rotate · Two fingers: zoom / pan<br><small>单指旋转 · 双指缩放或平移 · 轻点查看构件</small>';
  const compact = installMobileControls();

  const controls = createCameraControls(camera, canvas);
  renderer.shadowMap.autoUpdate = false;
  const baseLines = createBaseLines(env);
  const dimensions = createDimensions({
    T,
    scene,
    camera,
    viewport,
    parts,
    cfg,
    getView: () => state.view,
    onChange: () => (dirty = true),
    onModeChange: (target) => (target ? preset(target) : applyView()),
  });
  const viewControls = createViewControls(cfg, views, () => applyView(false));
  const annotations = createAnnotations({
    T,
    scene,
    camera,
    viewport,
    parts,
    cfg,
    views,
    getView: () => state.view,
    onChange: () => (dirty = true),
    onLayout: () => applyView(),
    dimensionToggle: () => document.querySelector('#dimensions-toggle'),
    dimensionExtent: () => dimensions.extent(),
    dimensionObstacles: () => dimensions.obstacles(),
  });

  const layersControl = createLayerDirectory(cfg, () => applyView(false));
  const { layers, terrainByView } = layersControl;
  const focus = createCameraFocus(env, {
    state,
    viewport,
    canvas,
    compact,
    controls,
    views,
    annotations,
    dimensions,
    onApply: () => applyView(false),
    onMove: () => {
      caps.visible = false;
      updateSelectionVisibility();
      renderer.shadowMap.needsUpdate = true;
      dirty = true;
    },
    onChange,
  });
  const { orbit, fit } = focus;
  const terrainDisplay = createTerrainDisplay(env, {
    state,
    matchesCatalog: (c) => catalogControls.matchesCatalog(c),
    layerOf: layersControl.layerOf,
    layers,
  });
  const { terrainOpacityControl } = terrainDisplay;
  const catalogControls = createCatalogControls(env, { state, selection, onApply: () => applyView(false), onChange });
  const { updateCatalog } = catalogControls;
  const { applyView } = createViewDisplay(env, {
    state,
    views,
    baseLines,
    focus,
    layersControl,
    terrainDisplay,
    selection,
    viewControls,
    matchesCatalog: catalogControls.matchesCatalog,
    meshMap,
    onChange,
  });
  function preset(id) {
    layersControl.preset(id, { state, views, ...focus, ...terrainDisplay, setGroundSurface, applyView });
  }
  window.__viewerApply = () => applyView(false);
  catalogControls.initialize();
  for (const b of document.querySelectorAll('[data-detail-focus]'))
    b.onclick = () => {
      const section = document.getElementById('detail-' + b.dataset.detailFocus);
      if (section) {
        let parent = section.parentElement;
        while (parent) {
          if (parent.tagName === 'DETAILS') parent.open = true;
          parent = parent.parentElement;
        }
        section.scrollIntoView({ block: 'nearest' });
      } else document.querySelector('#catalog-status').textContent = 'Select a component to view its supplied data / 先选择构件查看对应资料';
    };
  for (const b of document.querySelectorAll('[data-view]')) b.onclick = () => preset(b.dataset.view);
  for (const b of document.querySelectorAll('[data-wall]'))
    b.onclick = () => {
      state.wallMode = b.dataset.wall;
      applyView(false);
    };
  for (const l of configurationLayers(cfg))
    document.getElementById('layer-' + l.id).onchange = (e) => {
      layers[l.id] = e.target.checked;
      applyView(false);
    };

  document.querySelector('#trusses').onchange = (e) => {
    state.trusses = e.target.checked;
    applyView(false);
  };
  document.querySelector('#roof').onchange = (e) => {
    state.roof = e.target.checked;
    applyView(false);
  };
  document.querySelector('#terrain').onchange = (e) => {
    state.terrain = e.target.checked;
    terrainByView[state.view] = state.terrain;
    applyView(!configurationViewHasDirectory(views, state.view));
  };
  document.querySelector('#surface').onchange = (e) => {
    state.surface = e.target.value;
    setGroundSurface(state.surface);
    applyView(false);
  };
  terrainOpacityControl.onchange = (e) => {
    if (terrainOpacityControl.disabled) return;
    state.terrainTranslucent = e.target.checked;
    applyView(false);
  };
  document.querySelector('#reset').onclick = () => orbit.resetReading(() => applyView());
  document.querySelector('#clear').onclick = clearSelection;
  const activePointers = new Set();
  canvas.addEventListener('pointerdown', (e) => {
    activePointers.add(e.pointerId);
    down = activePointers.size === 1 && e.button === 0 ? { x: e.clientX, y: e.clientY, id: e.pointerId } : null;
  });
  canvas.addEventListener('pointercancel', (e) => {
    activePointers.delete(e.pointerId);
    down = null;
  });
  canvas.addEventListener('pointerup', (e) => {
    activePointers.delete(e.pointerId);
    if (down?.id === e.pointerId && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 4) pick(e.clientX, e.clientY);
    down = null;
  });
  canvas.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') clearSelection();
    if (e.key.toLowerCase() === 'r') orbit.resetReading(() => applyView());
  });
  canvas.tabIndex = 0;
  controls.addEventListener('change', () => (dirty = true));
  function resize() {
    const w = viewport.clientWidth,
      h = viewport.clientHeight;
    renderer.setSize(w, h);
    if (initialized) fit(camera.position.clone().sub(controls.target).toArray());
    else {
      const half = (camera.top - camera.bottom) / 2;
      camera.left = (-half * w) / h;
      camera.right = (half * w) / h;
      camera.updateProjectionMatrix();
    }
    dirty = true;
  }
  let resizeFrame = 0;
  new ResizeObserver(() => {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(resize);
  }).observe(viewport);
  resize();
  preset(state.view);
  initialized = true;
  document.addEventListener('model-language', () => {
    if (state.selected)
      renderDetails(state.selected, state.selected.detailData || state.selected.c, Boolean(state.selected.c.detail && !state.selected.detailData));
    updateCatalog();
    document.querySelector('#view-title').textContent = translated(configurationViewLabel(views, state.view));
    translateTree();
    dirty = true;
  });

  function draw(now = performance.now()) {
    requestAnimationFrame(draw);
    if (orbit.tiltStep(now)) dirty = true;
    controls.update();
    if (state.selected && state.selected.o.visible && !document.hidden) highlight.tick(now);
    if (!dirty) return;
    dirty = false;
    orbit.frameSection();
    dimensions.update(!state.selected || !isSelectionClipped(state.selected));
    annotations.update();
    renderer.render(scene, camera);

    selection.updatePin();
  }
  installViewerDiagnostics(env, { state, controls, canvas, dimensions, annotations, layersControl, terrainDisplay, selection, meshMap, baseTransforms });
  document.querySelector('#loading').hidden = true;
  translateTree();
  window.ready = true;
  draw();
}
