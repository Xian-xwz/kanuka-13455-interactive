import { configurationLayers } from './configuration.js';
import { currentLanguage } from './language.js';
// 保持 window.viewer 的状态字段与投影接口，供现有验收脚本使用。
export function installViewerDiagnostics(
  env,
  { state, controls, canvas, dimensions, annotations, layersControl, terrainDisplay, selection, meshMap, baseTransforms },
) {
  const { T, parts, camera, renderer, instances, cfg, caps, groundGroup } = env;
  const { layers, isEnvelope } = layersControl;
  const { isTerrain, terrainCutLines } = terrainDisplay;
  const { detailLoader, nodePreview, slotOf, slotVariant, highlight, reducedMotion } = selection;
  window.viewer = {
    state: () => ({
      view: state.view,
      surface: state.surface,
      visibleIds: parts.filter((p) => p.o.visible).map((p) => p.c.id),
      catalog: state.catalog,
      wallTheme: state.wallTheme,
      effectiveTheme: state.catalog === 'arc' ? 'material' : state.wallTheme,
      wallColors: Object.fromEntries(parts.filter((p) => p.c.group === 'walls').map((p) => [p.c.id, p.meshes[0].material.color.getHexString()])),
      visible: parts.filter((p) => p.o.visible).length,
      total: parts.length,
      wallMode: state.wallMode,
      layers: { ...layers },
      groups: Object.fromEntries([...new Set(parts.map((p) => p.c.group))].map((g) => [g, parts.filter((p) => p.c.group === g && p.o.visible).length])),
      upperEnvelope: parts.filter((p) => isEnvelope(p.c) && p.o.visible).length,
      framing: parts.filter((p) => p.c.group === 'framing' && p.o.visible).length,
      opacity: state.wallMode === 'overlay' ? 0.1 : 1,
      trusses: parts.filter((p) => p.c.group === 'trusses' && p.o.visible).length,
      terrain: groundGroup.visible || terrainCutLines.children.length > 0 || parts.some((p) => isTerrain(p.c) && p.o.visible),
      terrainCaps: caps.children
        .filter((m) => isTerrain(meshMap.get(m)?.c || {}))
        .map((m) => ({ opacity: m.material.opacity, depthWrite: m.material.depthWrite })),
      localTerrainMaterials: state.localModel && state.selected && isTerrain(state.selected.c) ? materialStates(state.localModel) : [],
      terrainMaterials: parts
        .filter((p) => isTerrain(p.c))
        .map((p) => ({
          id: p.c.id,
          visible: p.o.visible,
          opacity: p.meshes[0].material.opacity,
          depthWrite: p.meshes[0].material.depthWrite,
          castShadow: p.meshes[0].castShadow,
        })),
      roof: parts.filter((p) => p.c.group === 'roof' && p.o.visible).length,
      caps: caps.children.length,
      selected: state.selected?.c.id || null,
      objectRefs: state.selected?.c.object_refs || [],
      detail: detailLoader.state(),
      selectedInstanced: state.selected?.meshes.some((mesh) => instances.owns(mesh)) || false,
      instances: instances.stats(),
      renderCalls: renderer.info.render.calls,
      geometryBuffers: renderer.info.memory.geometries,
      camera: camera.position.toArray(),
      target: controls.target.toArray(),
      zoom: camera.zoom,
      geometryUnchanged: parts.every((p, i) => p.o.matrixWorld.toArray().every((x, j) => Math.abs(x - baseTransforms[i][j]) < 1e-9)),
    }),
    project: (id) => {
      const p = parts.find((p) => p.c.id === id);
      if (!p) return null;
      const m = p.meshes[0],
        g = m.geometry,
        pos = g.attributes.position,
        ix = g.index;
      let best = -1,
        point = new T.Vector3();
      for (let i = 0; i < (ix ? ix.count : pos.count); i += 3) {
        const a = [0, 1, 2].map((j) => new T.Vector3().fromBufferAttribute(pos, ix ? ix.getX(i + j) : i + j));
        const area = a[1].clone().sub(a[0]).cross(a[2].clone().sub(a[0])).lengthSq();
        if (area > best) {
          best = area;
          point
            .copy(a[0])
            .add(a[1])
            .add(a[2])
            .multiplyScalar(1 / 3);
        }
      }
      const q = point.applyMatrix4(m.matrixWorld).project(camera),
        rect = canvas.getBoundingClientRect();
      return [rect.left + (q.x * 0.5 + 0.5) * rect.width, rect.top + (0.5 - q.y * 0.5) * rect.height];
    },
  };
  // 验证钩子：按世界包围盒投影（fy 为竖向比例），不依赖网格三角形或实例批次。
  window.viewer.projectBox = (id, fy = 0.5) => {
    const p = parts.find((p) => p.c.id === id);
    if (!p) return null;
    const q = p.box.getCenter(new T.Vector3());
    q.y = p.box.min.y + (p.box.max.y - p.box.min.y) * fy;
    q.project(camera);
    const rect = canvas.getBoundingClientRect();
    return [rect.left + (q.x * 0.5 + 0.5) * rect.width, rect.top + (0.5 - q.y * 0.5) * rect.height];
  };
  const materialStates = (object) => {
    const states = [];
    object.traverse((m) => {
      if (m.isMesh) states.push({ opacity: m.material.opacity, depthWrite: m.material.depthWrite, castShadow: m.castShadow });
    });
    return states;
  };
  const originalState = window.viewer.state;
  window.viewer.state = () => ({
    ...originalState(),
    dimensions: dimensions.state(),
    annotations: annotations.state(),
    floorLayerOrder: configurationLayers(cfg).map((l) => l.id),
    fixedLayerToggles: ['roof', 'trusses'].filter((id) => Boolean(document.getElementById(id).offsetParent)),
    floorLayerLabels: [...document.querySelectorAll('#floor-layers label span')].map((e) => e.textContent),
    detailSlot: state.selected
      ? (() => {
          const s = slotOf(state.selected.c);
          if (!s) return null;
          const v = slotVariant(s, state.selected.c);
          return {
            id: s.id,
            status: s.status,
            image: (v?.image || s.source.image)?.path || null,
            variant: v
              ? { representative: v.representative, typical_count: v.typical_count, total_count: v.total_count, selectedInGroup: true }
              : s.source.variants
              ? { selectedInGroup: false }
              : null,
          };
        })()
      : null,
    nodePreview: {
      hidden: nodePreview.hidden,
      slot: nodePreview.dataset.slot || null,
      imageLoaded: Boolean(nodePreview.querySelector('img')?.complete && nodePreview.querySelector('img')?.naturalWidth),
    },
    terrainTranslucent: state.terrainTranslucent,
    shadows: renderer.shadowMap.enabled,
    language: currentLanguage(),
    selectionPulse: {
      ...highlight.state(),
      active: Boolean(state.selected && !reducedMotion.matches && state.selected.o.visible && !document.hidden),
      strength: highlight.state().level,
    },
  });
}
