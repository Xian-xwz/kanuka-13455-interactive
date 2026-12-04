import { configurationLayers, configurationLevel, configurationGroundStates } from './configuration.js';
import { focusStyle } from './view-focus.js';
import { translateTree } from './language.js';
// 将可见性、剖切、材质与控件同步集中在同一次视图应用中。
export function createViewDisplay(
  env,
  { state, views, baseLines, focus, layersControl, terrainDisplay, selection, viewControls, matchesCatalog, meshMap, onChange },
) {
  const { T, renderer, parts, cfg, groundGroup, stage, caps, sectionCap, setShadows } = env;
  const { sliding, orbit, fit, overviewView } = focus;
  const { layers, roofLayer, trussLayer, directoryVisibility, isEnvelope, layerOf } = layersControl;
  const { isTerrain, hasTerrain, separateGround, terrainMeshes, selectedTerrainRole, clearTerrainCutLines, drawTerrainCutLine, terrainOpacityControl } =
    terrainDisplay;
  const { blinkEnabled, isSelectionClipped, clearSelection, updateSelectionVisibility, refreshLocalModel } = selection;
  const { instances } = env;
  const foundationGroups = new Set(['framing', 'foundation']);
  // 墙骨架角色（立柱、顶底板、过梁等）；底架、木桩不在此列。
  const wallFramingRoles = new Set(['stud', 'king_stud', 'jack_stud', 'cripple', 'corner', 'bottom_plate', 'top_plate', 'ribbon', 'nogging', 'lintel', 'head_trimmer', 'sill']);
  const isWallFraming = (c) => c.group === 'framing' && wallFramingRoles.has(c.role);
  const isWallBody = (c) => ['walls', 'opening_infill'].includes(c.group);
  const inViewScope = (c, v) => (!v.groups || v.groups.includes(c.group)) && (!v.block || v.block === c.block) && (!v.floors || v.floors.includes(c.floor));

  const authorAlpha = new Map(
    parts.flatMap((p) =>
      p.meshes.map((m) => [
        m,
        { transparent: m.material.transparent, opacity: m.material.opacity, depthWrite: m.material.depthWrite, castShadow: m.castShadow },
      ]),
    ),
  );

  function clearCaps() {
    while (caps.children.length) {
      const c = caps.children[0];
      meshMap.delete(c);
      caps.remove(c);
      c.geometry.dispose();
      c.material.dispose();
    }
  }
  function applyView(reset = true) {
    caps.visible = !sliding.moving;
    for (const [viewId, lines] of baseLines) lines.visible = viewId === state.view;
    clearCaps();
    clearTerrainCutLines();
    const current = views.get(state.view),
      plan = current.kind === 'plan',
      cut = current.kind === 'section',
      floor = current.floor;
    const { shadows, foundation: foundationPlan } = viewControls.sync(state.view, plan || Boolean(current.directory && current !== overviewView));
    const cutLine = state.terrain && cut && current.terrain === 'cut_line';
    const showSurface = state.terrain && (!plan || Boolean(current.directory)) && !cutLine;
    const terrainVisible = showSurface && hasTerrain;
    groundGroup.visible = !hasTerrain && showSurface && separateGround.length > 0 && matchesCatalog('terrain');
    for (const mesh of separateGround) {
      mesh.material.transparent = state.terrainTranslucent;
      mesh.material.opacity = state.terrainTranslucent ? 0.3 : 1;
      mesh.material.depthWrite = !state.terrainTranslucent;
    }
    stage.visible = !terrainVisible && !groundGroup.visible && !cutLine && (!plan || shadows);
    setShadows(shadows);
    // 目录视图：墙体优先。同一楼层有墙体/门窗显示（实体）时墙骨架不显示，墙体未勾选或被骨架/叠加模式让开时才显示墙骨架，
    // 二者不同时出现，避免共面闪烁。
    const directoryShown = (c) =>
      (directoryVisibility.get(c.id) ?? (current === overviewView && !isTerrain(c) && c.role !== 'terrain_annotation' && c.group !== 'setout')) &&
      matchesCatalog(c) &&
      inViewScope(c, current);
    const walledFloors = current.directory
      ? new Set(
          parts
            .filter((p) => isWallBody(p.c) && directoryShown(p.c) && !(isEnvelope(p.c) && ['frame', 'overlay'].includes(state.wallMode)))
            .map((p) => p.c.floor),
        )
      : null;
    for (const p of parts) {
      const c = p.c;
      let plane = null;
      // 叠层采用基础平面的同楼栋构件，继续服从图层与专业筛选。
      const inFoundationUnderlay =
        Boolean(foundationPlan) && c.floor === foundationPlan.floor && foundationGroups.has(c.group) && inViewScope(c, foundationPlan);
      p.o.visible = plan
        ? c.group !== 'roof' && (c.floor === floor || c.group === 'stairs')
        : c.group === 'roof'
        ? state.roof && !cut
        : c.group === 'trusses'
        ? state.trusses
        : true;
      p.o.visible = inFoundationUnderlay || (p.o.visible && inViewScope(c, current));
      const layer = layerOf(c),
        envelope = isEnvelope(c),
        frame = c.group === 'framing',
        overlay = envelope && state.wallMode === 'overlay';
      if ((layer && !layers[layer]) || !matchesCatalog(c)) p.o.visible = false;
      if ((envelope && state.wallMode === 'frame') || (frame && state.wallMode === 'solid' && !inFoundationUnderlay)) p.o.visible = false;
      if (current.directory) {
        p.o.visible = directoryShown(c);
        if ((envelope && state.wallMode === 'frame') || (isWallFraming(c) && walledFloors.has(c.floor))) p.o.visible = false;
      }
      if (isTerrain(c)) p.o.visible = terrainVisible && c.role === selectedTerrainRole() && (!layer || layers[layer]) && matchesCatalog(c);
      const translucentGround = isTerrain(c) && state.terrainTranslucent;
      for (const m of p.meshes) {
        const a = authorAlpha.get(m);
        m.material.transparent = translucentGround || overlay || a.transparent;
        m.material.opacity = translucentGround ? 0.3 : overlay ? 0.1 : a.opacity;
        m.material.depthWrite = translucentGround || overlay ? false : a.depthWrite;
        m.castShadow = translucentGround || overlay ? false : a.castShadow;
      }
      focusStyle(p, current, isTerrain(c));
      if (sliding.plane && !isTerrain(c) && !['site', 'terrain'].includes(c.group)) plane = sliding.plane;
      else if (plan && Number.isFinite(configurationLevel(cfg, c.block, floor)))
        plane = new T.Plane(new T.Vector3(0, -1, 0), configurationLevel(cfg, c.block, floor) + (current.cutAbove ?? 1.2));
      else if (cut) {
        const s = isTerrain(c) ? Object.values(current.sections)[0] : current.sections[c.block];
        if (s) plane = new T.Plane(new T.Vector3(...s.normal), s.constant);
      }
      for (const m of p.meshes) {
        m.material.clippingPlanes = plane ? [plane] : [];
        m.material.clipShadows = true;
        m.material.needsUpdate = true;
        for (const e of m.children)
          if (e.isLineSegments) {
            e.visible = (!plan || c.group === 'stairs') && !overlay;
            e.material.clippingPlanes = plane ? [plane] : [];
          }
      }
      if (p.o.visible && plane && !overlay && !c.display_only && !sliding.moving && (plane !== sliding.plane || p.box.intersectsPlane(plane))) {
        const first = caps.children.length;
        sectionCap(isTerrain(c) ? terrainMeshes(p) : p.meshes, plane);
        for (const cap of caps.children.slice(first)) {
          meshMap.set(cap, p);
          if (isTerrain(c)) {
            const source = p.meshes[0].material;
            cap.material.transparent = source.transparent;
            cap.material.opacity = source.opacity;
            cap.material.depthWrite = source.depthWrite;
            cap.material.needsUpdate = true;
          }
        }
      }
    }
    if (cutLine && hasTerrain) {
      const section = Object.values(current.sections)[0];
      if (section) {
        const opacity = Number.isFinite(current.terrain_opacity) ? Math.max(0, Math.min(1, current.terrain_opacity)) : 1;
        drawTerrainCutLine(new T.Plane(new T.Vector3(...section.normal), section.constant), opacity);
      }
    }
    document.querySelector('#view-title').textContent = current.label || current.title || current.id;
    document.querySelector('#view-zh').textContent = current.label_zh || '';
    for (const b of document.querySelectorAll('[data-view]')) {
      b.classList.toggle('active', b.dataset.view === state.view);
      b.setAttribute('aria-pressed', String(b.dataset.view === state.view));
    }
    for (const [id, on, disabled] of [
      ['roof', state.roof, plan || cut],
      ['trusses', state.trusses, plan],
      ['terrain', state.terrain, plan && !current.directory],
    ]) {
      const e = document.getElementById(id);
      e.disabled = disabled || e.dataset.unavailable === 'true';
      e.checked = on && !e.disabled;
    }
    document.querySelector('#surface').disabled = (!groundGroup.visible && !terrainVisible && !cutLine) || configurationGroundStates(cfg).length < 2;
    terrainOpacityControl.checked = state.terrainTranslucent;
    terrainOpacityControl.disabled = !(terrainVisible || groundGroup.visible);
    for (const l of configurationLayers(cfg)) {
      const e = document.getElementById('layer-' + l.id);
      e.checked = layers[l.id];
      e.disabled = (l.id === roofLayer && (plan || cut)) || (l.id === trussLayer && plan);
    }
    for (const b of document.querySelectorAll('[data-wall]')) {
      const active = b.dataset.wall === state.wallMode;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    }
    document.querySelector('#layer-hint').textContent = plan
      ? 'Floor slice / 楼层切片'
      : cut
      ? 'Roof hidden for the section / 剖切隐藏屋面'
      : state.surface === 'existing' && groundGroup.visible
      ? 'Existing ground; proposed buildings for reference / 现状地形，拟建建筑用于定位'
      : 'Toggle layers to explore / 可切换图层';
    if (blinkEnabled && state.selected && (!state.selected.o.visible || isSelectionClipped(state.selected))) clearSelection();
    else {
      updateSelectionVisibility();
      refreshLocalModel();
      instances.refresh(state.selected, state.localModel ? state.selected : null);
    }
    if (reset) {
      orbit.reset();
      fit(plan ? [0, 1, 0.001] : current.direction || [1, 0.72, 1]);
      orbit.rememberReading();
    }
    renderer.shadowMap.needsUpdate = true;
    onChange();
    translateTree();
  }

  return { applyView };
}
