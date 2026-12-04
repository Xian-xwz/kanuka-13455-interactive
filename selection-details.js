import { configurationDetailSlots, configurationProject, configurationRevalidation } from './configuration.js';
import { createDetailLoader } from './component-details.js';
import { createSelectionHighlight } from './selection-highlight.js';
import { renderPresentation, componentTitle } from './presentation.js';
import { translateTree, translated } from './language.js';
// 选择、节点图与来源弹窗共享选择身份；资源释放和过期响应判断沿用原逻辑。
export function createSelectionDetails(env, { state, viewport, canvas, meshMap, getDimensions, matchesCatalog, isEnvelope, onChange }) {
  const { T, scene, renderer, camera, parts, cfg, caps, instances, groundGroup } = env;
  const detailLoader = createDetailLoader(env.metadataURL, env.gltfLoader);
  let originalLayers = [];
  const partById = new Map(parts.map((p) => [p.c.id, p]));
  const ray = new T.Raycaster(),
    pointer = new T.Vector2();
  const corners = (b) => Array.from({ length: 8 }, (_, i) => new T.Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z));

  // 小窗与右侧详情共存，放大继续使用来源弹窗及独立资源生命周期。
  const nodePreview = document.createElement('section');
  nodePreview.className = 'node-preview';
  nodePreview.hidden = true;
  viewport.append(nodePreview);
  let previewGeneration = 0;
  const detailSlots = configurationDetailSlots(cfg);
  // 与 W2 同一规则：按 detail_slots 顺序取首个命中的 Detail 位。
  // 参数分组详图按选中构件所属组取图。
  const slotVariant = (slot, c) => slot?.source?.variants?.find((v) => v.members.includes(c.id)) || null;
  const slotOf = (c) => detailSlots.find((s) => s.match?.ids?.includes(c.id) || s.match?.roles?.includes(c.role) || s.match?.groups?.includes(c.group)) || null;
  function closeNodePreview() {
    previewGeneration++;
    detailLoader.releasePreviewSource();
    nodePreview.hidden = true;
    nodePreview.replaceChildren();
    delete nodePreview.dataset.slot;
  }
  async function showNodePreview(p, c) {
    closeNodePreview();
    // 来源优先级：构件节点图（资料截图简化形式）> Detail 位截图 > 机器制图；待提供不弹图。
    let source = c.parameters?.viewer?.sources?.find((s) => s.presentation_role === 'node_detail' && s.mime?.startsWith('image/'));
    const slot = slotOf(p.c);
    if (!source && slot && slot.status !== 'pending') {
      const data = slot.source,
        variant = slotVariant(slot, p.c);
      if (data.variants?.length && !variant) return;
      source = { ...(variant?.image || data.image), title: slot.title };
      nodePreview.dataset.slot = slot.id;
    }
    if (!source) return;
    const generation = previewGeneration;
    nodePreview.setAttribute('aria-label', translated('Connection figure / 节点详图'));
    const close = el('button', '×', 'node-preview-close');
    close.type = 'button';
    close.setAttribute('aria-label', translated('Close figure / 收起节点图'));
    close.onclick = () => {
      nodePreview.hidden = true;
    };
    const button = el('button', 'Loading source / 正在读取依据', 'node-preview-image');
    button.type = 'button';
    button.setAttribute('aria-label', translated('Click to enlarge / 点击放大'));
    nodePreview.dataset.source = source.path;
    nodePreview.append(close, button);
    button.onclick = () => openSource(source, button, true);
    try {
      const url = await detailLoader.loadPreviewSource(source);
      if (state.selected !== p || generation !== previewGeneration) return;
      const img = document.createElement('img');
      img.src = url;
      img.alt = translated(source.title);
      button.replaceChildren(img);
      nodePreview.hidden = false;
      const side = document.querySelector('.node-source-button');
      if (side) {
        const thumb = img.cloneNode();
        side.prepend(thumb);
      }
    } catch (error) {
      if (error.name !== 'AbortError' && state.selected === p && generation === previewGeneration) console.warn('Detail image:', error.message);
    }
  }

  // 选中高亮由 selection-highlight.js 负责（高对比色明暗闪烁 + 常亮轮廓，默认开启）；选中网格独立出实例批次。
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const blinkEnabled = true; // 选中构件被隐藏或剖切掉时清除选中
  const highlight = createSelectionHighlight({
    T,
    cfg,
    reducedMotion,
    onChange: () => {
      refreshLocalModel();
      onChange();
    },
  });

  const groupText = {
    walls: 'Wall / 墙体',
    opening_infill: 'Opening / 洞口示意',
    ground_slab: 'Ground floor slab / 一层地坪',
    upper_slab: 'Upper floor slab / 二层楼板',
    stairs: 'Stair / 楼梯',
    roof: 'Roof / 屋面',
    trusses: 'Roof truss / 屋架',
    framing: 'Wall framing / 木墙构件',
  };
  const statuses = {
    drawing: 'Drawing / 图纸明示',
    measured: 'Measured from drawing / 图面量取',
    derived: 'Derived / 推导',
    rule: 'Rule-based / 规则生成',
    schematic: 'Schematic / 示意',
    unknown: 'Unknown / 未知',
  };
  function el(tag, text, cl) {
    const e = document.createElement(tag);
    e.textContent = translated(text);
    if (cl) e.className = cl;
    return e;
  }
  function clearSelection() {
    getDimensions().set(null);
    closeNodePreview();
    releaseLocalModel();
    closeSource();
    detailLoader.release();
    document.querySelector('#inspector').classList.remove('has-selection');
    highlight.end();
    state.selected = null;
    instances.refresh(null);
    document.querySelector('#pin').hidden = true;
    document.querySelector('#clear').hidden = true;
    document.querySelector('#details').setAttribute('aria-busy', 'false');
    document.querySelector('#details').replaceChildren(el('p', 'Click a part of the model. 点击构件查看已有资料。', 'empty'));
    onChange();
  }
  // 同色提亮保留材质及专业主题的语义。
  function select(p) {
    clearSelection();
    if (!p || (blinkEnabled && (!p.o.visible || isSelectionClipped(p)))) return;
    state.selected = p;
    getDimensions().set(p);
    highlight.begin(p.meshes);
    instances.refresh(p);
    renderDetails(p, p.c, Boolean(p.c.detail));
    if (p.c.detail) {
      const status = el('p', 'Loading component data / 正在读取构件资料', 'detail-status');
      status.setAttribute('role', 'status');
      document.querySelector('#details').append(status);
      document.querySelector('#details').setAttribute('aria-busy', 'true');
      detailLoader
        .load(p.c, configurationProject(env.meta))
        .then((data) => {
          if (state.selected === p) {
            renderDetails(p, data);
            onChange();
          }
        })
        .catch((error) => {
          if (error.name !== 'AbortError' && state.selected === p) {
            document.querySelector('#details').setAttribute('aria-busy', 'false');
            status.textContent = '资料加载失败，可重试。当前无法判断资料是否齐全。';
            const reason = el('p', error.message, 'field-source'),
              retry = el('button', '重新读取资料', 'detail-retry');
            retry.onclick = () => select(p);
            status.after(reason, retry);
          }
        });
    }
  }
  function releaseLocalModel() {
    for (const [mesh, mask] of originalLayers) mesh.layers.mask = mask;
    originalLayers = [];
    if (state.localModel) state.localModel.traverse((mesh) => meshMap.delete(mesh));
    state.localModel = null;
    detailLoader.releaseModel();
    instances.refresh(state.selected);
    renderer.shadowMap.needsUpdate = true;
    onChange();
  }
  function refreshLocalModel() {
    if (!state.localModel || !state.selected) return;
    state.localModel.visible = state.selected.o.visible;
    state.localModel.traverse((mesh) => {
      if (!mesh.isMesh) return;
      const source = state.selected.meshes[0].material;
      mesh.material.clippingPlanes = source.clippingPlanes;
      mesh.material.transparent = source.transparent;
      mesh.material.opacity = source.opacity;
      mesh.material.depthWrite = source.depthWrite;
      mesh.castShadow = state.selected.meshes[0].castShadow;
      mesh.material.color.copy(source.color);
      mesh.material.emissive.copy(source.emissive);
      mesh.material.needsUpdate = true;
    });
  }
  async function showLocalModel(p, button) {
    if (state.localModel) {
      if (blinkEnabled) clearSelection();
      else {
        releaseLocalModel();
        button.textContent = 'Load local model / 加载局部模型';
      }
      return;
    }
    button.disabled = true;
    button.textContent = 'Loading / 正在加载';
    try {
      const group = await detailLoader.loadModel(p.c);
      if (state.selected !== p) return;
      group.updateMatrixWorld(true);
      const box = new T.Box3().setFromObject(group);
      if (!group.getObjectByName(p.c.id) || ['min', 'max'].some((key) => box[key].distanceTo(p.box[key]) > 1e-4)) {
        detailLoader.releaseModel();
        throw new Error('局部模型身份或坐标不符');
      }
      state.localModel = group;
      for (const mesh of p.meshes) {
        originalLayers.push([mesh, mesh.layers.mask]);
        mesh.layers.disableAll();
      }
      group.traverse((mesh) => {
        if (mesh.isMesh) {
          mesh.material.dispose();
          mesh.material = p.meshes[0].material.clone();
          meshMap.set(mesh, p);
        }
      });
      scene.add(group);
      refreshLocalModel();
      instances.refresh(p, p);
      button.textContent = 'Unload local model / 卸载局部模型';
      renderer.shadowMap.needsUpdate = true;
      onChange();
    } catch (error) {
      if (error.name !== 'AbortError' && state.selected === p) {
        button.textContent = 'Try local model again / 重试局部模型';
        const status = el('p', 'Local model unavailable / 局部模型暂不可用：' + error.message, 'detail-model-status');
        status.setAttribute('role', 'status');
        button.after(status);
      }
    } finally {
      button.disabled = false;
    }
  }
  function renderDetails(p, c, pending = false) {
    if (!pending) p.detailData = c;
    const d = document.querySelector('#details');
    d.setAttribute('aria-busy', String(pending));
    p.displayLabel = componentTitle(c);
    d.replaceChildren(el('h2', p.displayLabel));
    d.append(el('p', c.id.replace(/-LINTEL-\d+$/, ''), 'id'));
    document.querySelector('#clear').hidden = false;
    document.querySelector('#inspector').classList.add('has-selection');
    if (pending) {
      if (!matchMedia('(max-width:580px)').matches) document.querySelector('#inspector').scrollIntoView({ block: 'start' });
      onChange();
      return;
    }
    const provenance = el('details', '', 'detail-provenance');
    provenance.append(el('summary', '构件编号、版本与模型参数'), el('p', c.id, 'id'));
    if (c.role && !c.parameters?.viewer?.design?.title)
      d.append(
        el(
          'p',
          {
            stud: 'Stud / 立柱',
            king_stud: 'Full-height stud / 通高边柱',
            jack_stud: 'Lintel support / 过梁支承柱',
            lintel: 'Lintel / 过梁',
            head_trimmer: 'Head trimmer / 非承重上横档',
            sill: 'Window sill / 窗台板',
            bottom_plate: 'Bottom plate / 底板',
            top_plate: 'Top plate / 顶板',
            ribbon: 'Capping plate / 天花边缘固定板',
            cripple: 'Short stud / 短柱',
            nogging: 'Nogging / 横撑',
            corner: 'Corner / 转角构件',
          }[c.role] || c.role,
        ),
      );
    if (c.truss_id)
      d.append(
        el('p', `Lot ${c.lot} · ${c.truss_type} · ${c.profile_status === 'measured' ? 'Supplied section / 已有截面详图' : 'Schematic section / 截面示意'}`),
      );
    const params = Object.entries(c.parameters || {}).filter(([key]) => !['shared_object', 'viewer'].includes(key)),
      schematic = params.some(([, v]) => v?.status === 'schematic');
    if (schematic) provenance.append(el('span', 'Contains schematic values / 含示意参数', 'chip warning'));
    for (const reference of p.c.object_refs || []) {
      provenance.append(
        el('p', `Object / 对象：${reference.object_id}`),
        el(
          'p',
          `Revision / 修订：${reference.object_revision} · ${
            reference.consumption_mode === 'candidate_preview' ? 'Design preview / 设计候选' : 'Source projection / 来源投影'
          }`,
        ),
      );
    }
    const slot = slotOf(p.c);
    if (slot) {
      const status =
        slot.status === 'generated'
          ? `Generated ${slot.source.scale} / 机器生成`
          : slot.status === 'document_crop'
          ? 'Document crop / 资料截图'
          : 'Detail pending / Detail 待提供';
      const row = el('p', `Detail · ${slot.title} · ${status}`, 'detail-slot');
      row.dataset.slot = slot.id;
      row.dataset.status = slot.status;
      d.append(row);
    }
    d.append(
      renderPresentation(c, p.c.object_refs || [], {
        revalidation: configurationRevalidation(cfg, p.c.id),
        selectRelated: (id, button) => {
          const target = partById.get(id);
          if (target) select(target);
          else button.after(el('p', 'Related component not in this model / 当前模型无此关联构件'));
        },
        openSource,
      }),
    );
    showNodePreview(p, c);
    const size = p.box.getSize(new T.Vector3());
    provenance.append(
      el(
        'p',
        `Model extents / 模型包围尺寸：${size
          .toArray()
          .map((x) => x.toFixed(2))
          .join(' × ')} m`,
      ),
    );
    for (const [key, value] of params) {
      const item = el('details', ''),
        summary = el('summary', `${key} · ${statuses[value?.status] || value?.status || 'Unknown / 未知'}`);
      item.append(summary, el('p', value?.locator || 'No locator'), el('p', value?.note || ''));
      provenance.append(item);
    }
    provenance.append(el('p', '包围尺寸表示模型外形，不等于设计截面。'));
    d.append(provenance);
    if (p.c.detail_model) {
      const button = el('button', state.localModel ? 'Unload local model / 卸载局部模型' : 'Load local model / 加载局部模型', 'detail-model');
      button.onclick = () => showLocalModel(p, button);
      d.append(button);
    }
    d.append(el('span', 'Selected / 已选中', 'chip'), el('p', '', 'selection-visibility'));
    updateSelectionVisibility();
    document.querySelector('#clear').hidden = false;
    document.querySelector('#inspector').classList.add('has-selection');
    if (!matchMedia('(max-width:580px)').matches) document.querySelector('#inspector').scrollIntoView({ block: 'start' });
    onChange();
    translateTree();
  }
  const sourceDialog = document.querySelector('#source-dialog');
  function closeSource() {
    if (sourceDialog.open) sourceDialog.close();
    detailLoader.releaseSource();
    document.querySelector('#source-content').replaceChildren();
  }
  sourceDialog.addEventListener('close', () => {
    if (!sourceDialog.open) {
      detailLoader.releaseSource();
      document.querySelector('#source-content').replaceChildren();
    }
  });
  document.querySelector('#source-close').onclick = closeSource;
  async function openSource(source, button, detailOnly = false) {
    closeSource();
    const owner = state.selected;
    button.disabled = true;
    const imageOnly = detailOnly || source.presentation_role === 'node_detail';
    document.querySelector('#source-title').hidden = imageOnly;
    document.querySelector('#source-title').textContent = translated(source.title || 'Source / 依据');
    const content = document.querySelector('#source-content');
    content.append(el('p', 'Loading source / 正在读取依据'));
    sourceDialog.showModal();
    try {
      const url = await detailLoader.loadSource(source);
      if (state.selected !== owner) return;
      content.replaceChildren();
      if (source.mime.startsWith('image/')) {
        const img = document.createElement('img');
        img.src = url;
        img.alt = translated(source.title || 'Source page / 来源页');
        content.append(img);
      } else {
        const link = el('a', source.mime === 'text/html' ? source.title : 'Open report / 打开计算书');
        link.href = url;
        link.target = '_blank';
        link.rel = 'noopener';
        content.append(link);
      }
      if (source.locator && !imageOnly) content.append(el('p', source.locator));
    } catch (error) {
      if (error.name !== 'AbortError' && state.selected === owner) content.replaceChildren(el('p', 'Source unavailable / 依据暂不可用：' + error.message));
    } finally {
      button.disabled = false;
    }
  }
  function isSelectionClipped(p) {
    const planes = p.meshes[0]?.material.clippingPlanes || [];
    return planes.some((pl) => corners(p.box).every((point) => pl.distanceToPoint(point) < -1e-5));
  }
  function updateSelectionVisibility() {
    if (!state.selected) return;
    const message = document.querySelector('.selection-visibility');
    if (!message) return;
    message.textContent = !matchesCatalog(state.selected.c)
      ? 'Hidden by system filter / 已被系统筛选隐藏'
      : !state.selected.o.visible
      ? 'Hidden in current view / 当前视图隐藏'
      : isSelectionClipped(state.selected)
      ? 'Outside the section / 位于剖切范围之外'
      : '';
    message.hidden = !message.textContent;
  }

  function pick(x, y) {
    const rect = canvas.getBoundingClientRect();
    pointer.set(((x - rect.left) / rect.width) * 2 - 1, 1 - ((y - rect.top) / rect.height) * 2);
    camera.updateMatrixWorld();
    ray.setFromCamera(pointer, camera);
    const targets = [
      ...parts
        .filter((p) => p.o.visible && !(state.wallMode === 'overlay' && isEnvelope(p.c)))
        .flatMap((p) => p.meshes.filter((m) => !instances.owns(m) || (p === state.selected && !state.localModel))),
      ...instances.targets(),
    ];
    if (caps.visible) targets.push(...caps.children);
    if (groundGroup.visible)
      groundGroup.traverse((o) => {
        if (o.isMesh) targets.push(o);
      });
    if (state.localModel?.visible)
      state.localModel.traverse((o) => {
        if (o.isMesh) targets.push(o);
      });
    const hit = ray
      .intersectObjects(targets, false)
      .find((h) => h.object.visible && !(h.object.material.clippingPlanes || []).some((pl) => pl.distanceToPoint(h.point) < -1e-5));
    select(hit ? instances.partFor(hit) || meshMap.get(hit.object) : null);
    return state.selected?.c.id || null;
  }

  function updatePin() {
    const pin = document.querySelector('#pin');
    if (state.selected) {
      const center = state.selected.box.getCenter(new T.Vector3()),
        q = center.clone().project(camera),
        x = (q.x * 0.5 + 0.5) * viewport.clientWidth,
        y = (0.5 - q.y * 0.5) * viewport.clientHeight;
      pin.textContent = state.selected.displayLabel || state.selected.c.id;
      pin.hidden =
        !state.selected.o.visible ||
        (state.selected.meshes[0]?.material.clippingPlanes || []).some((pl) => pl.distanceToPoint(center) < -1e-5) ||
        q.z < -1 ||
        q.z > 1 ||
        Math.abs(q.x) > 1 ||
        Math.abs(q.y) > 1;
      pin.style.left = Math.min(viewport.clientWidth - 100, Math.max(8, x + 12)) + 'px';
      pin.style.top = Math.max(8, y - 24) + 'px';
    }
  }
  return {
    detailLoader,
    highlight,
    reducedMotion,
    blinkEnabled,
    nodePreview,
    slotOf,
    slotVariant,
    clearSelection,
    select,
    renderDetails,
    isSelectionClipped,
    updateSelectionVisibility,
    refreshLocalModel,
    pick,
    updatePin,
  };
}
