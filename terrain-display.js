// 地形切线与透明度控制共用当前地表选择，保持顶面相交算法。
export function createTerrainDisplay(env, { state, matchesCatalog, layerOf, layers }) {
  const { T, scene, parts, groundGroup } = env;
  const isTerrain = (c) => ['existing_ground', 'finished_ground', 'finished_ground_schematic'].includes(c.role);

  const terrainRoles = new Set(parts.filter((p) => p.meshes.length && isTerrain(p.c)).map((p) => p.c.role));
  if (!terrainRoles.has(state.surface + '_ground') && !terrainRoles.has('finished_ground_schematic') && terrainRoles.has('existing_ground'))
    state.surface = 'existing';
  const selectedTerrainRole = () =>
    state.surface === 'finished' && !terrainRoles.has('finished_ground') && terrainRoles.has('finished_ground_schematic')
      ? 'finished_ground_schematic'
      : state.surface + '_ground';
  const terrainMeshes = (part) =>
    parts.filter((q) => q === part || (q.c.display_only && q.c.id === part.c.id + '-shell' && q.c.role === part.c.role)).flatMap((q) => q.meshes);
  const hasTerrain = terrainRoles.size > 0;
  const separateGround = groundGroup.children.filter((o) => o.isMesh);
  const hasDisplayTerrain = hasTerrain || separateGround.length > 0;
  const terrainCutLines = new T.Group();
  scene.add(terrainCutLines);
  function clearTerrainCutLines() {
    while (terrainCutLines.children.length) {
      const line = terrainCutLines.children[0];
      terrainCutLines.remove(line);
      line.geometry.dispose();
      line.material.dispose();
    }
  }
  function drawTerrainCutLine(plane, opacity) {
    const vertices = [],
      a = new T.Vector3(),
      b = new T.Vector3(),
      c = new T.Vector3();
    for (const p of parts) {
      if (!isTerrain(p.c) || p.c.role !== selectedTerrainRole() || p.c.display_only || !matchesCatalog(p.c)) continue;
      const layer = layerOf(p.c);
      if (layer && !layers[layer]) continue;
      for (const mesh of p.meshes) {
        mesh.updateWorldMatrix(true, false);
        const position = mesh.geometry?.attributes.position,
          index = mesh.geometry?.index;
        if (!position) continue;
        const count = index ? index.count : position.count;
        for (let i = 0; i + 2 < count; i += 3) {
          const points = [a, b, c];
          for (let j = 0; j < 3; j++) points[j].fromBufferAttribute(position, index ? index.getX(i + j) : i + j).applyMatrix4(mesh.matrixWorld);
          // 仅取朝上的地面顶面，排除底面和侧壁。
          if (Math.abs(b.clone().sub(a).cross(c.clone().sub(a)).y) <= 1e-8) continue;
          const distances = points.map((point) => plane.distanceToPoint(point)),
            hits = [];
          for (let j = 0; j < 3; j++) {
            const next = (j + 1) % 3,
              d0 = distances[j],
              d1 = distances[next];
            if (Math.abs(d0) < 1e-8) hits.push(points[j].clone());
            if (d0 * d1 < 0) hits.push(points[j].clone().lerp(points[next], d0 / (d0 - d1)));
          }
          const unique = hits.filter((point, j) => hits.findIndex((other) => other.distanceToSquared(point) < 1e-12) === j);
          if (unique.length === 2 && unique.every((point) => point.toArray().every(Number.isFinite)))
            vertices.push(...unique[0].toArray(), ...unique[1].toArray());
        }
      }
    }
    if (!vertices.length) return;
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
    terrainCutLines.add(new T.LineSegments(geometry, new T.LineBasicMaterial({ color: 0x6b5236, transparent: opacity < 1, opacity, depthTest: false })));
  }
  const terrainOpacityControl = document.querySelector('#terrain-translucent');
  document.querySelector('#terrain-opacity-control').hidden = !hasDisplayTerrain;
  terrainOpacityControl.disabled = !hasTerrain;
  terrainOpacityControl.checked = false;

  return {
    isTerrain,
    hasTerrain,
    hasDisplayTerrain,
    separateGround,
    terrainMeshes,
    selectedTerrainRole,
    terrainCutLines,
    clearTerrainCutLines,
    drawTerrainCutLine,
    terrainOpacityControl,
  };
}
