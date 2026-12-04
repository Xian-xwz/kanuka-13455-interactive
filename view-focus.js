// 视图聚焦（viewer 框架，可选字段，未配置的视图行为不变）：
// views[].focus_groups/focus_tint/context_mix/context_opacity —— 整栋显示、设计部分高亮；
// views[].layers/layers_off/fixed —— 二级图层随视图变化；views[].fit_focus —— 按高亮构件取景；
// views[].alert_ids/question —— 待确认构件涂红与问题面板。来源：1152 Paremoremo R13–R14（2026-11-25）。
// 局部设计项目：整栋显示、局部高亮；二级图层列表随视图变化。
import * as T from 'three';
const stash = new WeakMap(),
  GREY = new T.Color('#E6E2D8'),
  ACCENT = new T.Color('#E8862A'),
  ALERT = new T.Color('#D0261C');
const contextOn = () => document.getElementById('layer-context')?.checked !== false;
const touched = new WeakSet();
export function focusStyle(p, v, terrain) {
  if (!Array.isArray(v.focus_groups) && !Array.isArray(v.alert_ids)) {
    for (const m of p.meshes)
      if (touched.has(m)) {
        m.material.color.copy(stash.get(m));
        touched.delete(m);
      }
    return;
  }
  for (const m of p.meshes) {
    if (!stash.has(m)) stash.set(m, m.material.color.clone());
    touched.add(m);
  }
  const focus = v.focus_groups,
    ctx = Array.isArray(focus) && !terrain && !focus.includes(p.c.group),
    hit = Array.isArray(focus) && focus.includes(p.c.group);
  const alert = Array.isArray(v.alert_ids) && v.alert_ids.includes(p.c.id);
  for (const m of p.meshes) {
    m.material.color.copy(stash.get(m));
    if (alert) {
      m.material.color.copy(ALERT);
      continue;
    }
    if (hit && v.focus_tint) m.material.color.lerp(ACCENT, v.focus_tint);
    if (!ctx) continue;
    m.material.color.lerp(GREY, v.context_mix ?? 0);
    const o = v.context_opacity ?? 1;
    if (o < 1) {
      m.material.transparent = true;
      m.material.opacity = o;
      m.material.depthWrite = false;
      m.castShadow = false;
    }
  }
  if (ctx && !contextOn()) p.o.visible = false;
}
export function installLayerScope(cfg) {
  const box = document.getElementById('floor-layers');
  const ctx = document.createElement('label');
  ctx.className = 'toggle';
  ctx.id = 'context-toggle';
  const name = document.createElement('span');
  name.textContent = 'Rest of house / 其余房屋';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.id = 'layer-context';
  input.checked = true;
  input.onchange = () => window.__viewerApply?.();
  ctx.append(name, input);
  box.prepend(ctx);
  const wall = [document.querySelector('.wall-label'), document.getElementById('wall-modes'), document.getElementById('framing-status')];
  const fixedLabel = (id) => document.getElementById(id)?.closest('label');
  const surface = [document.querySelector('label[for="surface"]'), document.getElementById('surface')];
  const tOpacity = document.getElementById('terrain-opacity-control'); // 地形半透明：局部视图未开地形时无作用，一并收起
  let qp = null;
  function question(v) {
    if (!qp) {
      qp = document.createElement('div');
      qp.id = 'question-panel';
      qp.style.cssText =
        'position:absolute;left:24px;bottom:44px;max-width:380px;max-height:45%;overflow:auto;z-index:5;background:rgba(255,253,248,.96);border:2px solid #D0261C;border-radius:10px;padding:12px 16px;font-size:14px;line-height:1.55;color:#2b2b2b;box-shadow:0 4px 14px rgba(0,0,0,.12)';
      document.getElementById('viewport').append(qp);
    }
    const q = v.question;
    qp.style.display = q ? '' : 'none';
    if (!q) return;
    const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
    qp.innerHTML =
      `<button type="button" id="question-toggle" style="float:right;margin:-4px -6px 0 8px;border:1px solid #D0261C;border-radius:999px;background:#fff;color:#D0261C;font-size:12px;padding:2px 10px;cursor:pointer">收起</button><div style="font-weight:700;color:#D0261C;margin-bottom:6px">${esc(
        q.title,
      )}</div><div id="question-body">` +
      q.body.map((s) => `<p style="margin:0 0 6px">${esc(s)}</p>`).join('') +
      (q.options ? `<ol style="margin:4px 0 0 18px;padding:0">${q.options.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>` : '') +
      '</div>';
    const tg = qp.querySelector('#question-toggle'),
      bd = qp.querySelector('#question-body');
    tg.onclick = () => {
      const open = bd.style.display === 'none';
      bd.style.display = open ? '' : 'none';
      tg.textContent = open ? '收起' : '展开';
    };
  }
  function scope(id) {
    const v = cfg.views.find((x) => x.id === id);
    if (!v) return;
    question(v);
    const keep = v.layers;
    const labels = new Map(cfg.floor_layers.map((l) => [l.id, document.getElementById('layer-' + l.id)?.closest('label')]));
    for (const [id, lab] of labels) if (lab) lab.style.display = Array.isArray(keep) && !keep.includes(id) ? 'none' : '';
    if (Array.isArray(keep))
      for (const id of keep) {
        const lab = labels.get(id);
        if (lab) box.append(lab);
      }
    ctx.style.display = Array.isArray(v.focus_groups) ? '' : 'none';
    input.checked = true;
    const fixed = v.fixed || [];
    for (const id of ['roof', 'trusses', 'terrain']) {
      const lab = fixedLabel(id);
      if (lab && (Array.isArray(keep) || v.directory)) lab.style.display = v.directory || fixed.includes(id) ? '' : 'none';
    }
    if (tOpacity && (Array.isArray(keep) || v.directory)) tOpacity.style.display = v.directory || fixed.includes('terrain') ? '' : 'none';
    for (const el of [...wall, ...surface]) if (el && Array.isArray(keep)) el.style.display = fixed.includes('terrain') && surface.includes(el) ? '' : 'none';
  }
  document.addEventListener('model-view-change', (e) => scope(e.detail));
  scope(new URLSearchParams(location.hash.slice(1)).get('view') || cfg.default_view || cfg.views[0]?.id);
}

// 每个视图使用一组叶节点；一个叶节点可同时控制多个楼层的同类图层。
export function createViewDirectory(onToggle) {
  const nav = document.getElementById('views');
  const leaves = document.createElement('div');
  leaves.className = 'directory-leaves';
  leaves.id = 'view-layer-directory';
  const oldLayers = document.getElementById('floor-layers').closest('section');
  function show(view) {
    const enabled = Array.isArray(view.directory);
    nav.classList.toggle('view-directory', enabled);
    document.body.classList.toggle('using-view-directory', enabled);
    oldLayers.classList.toggle('directory-secondary-controls', enabled);
    leaves.remove();
    leaves.replaceChildren();
    for (const button of nav.querySelectorAll('[data-view]')) {
      if (enabled) {
        button.setAttribute('aria-expanded', String(button.dataset.view === view.id));
      } else button.removeAttribute('aria-expanded');
      button.removeAttribute('aria-controls');
    }
    if (!enabled) return;
    const active = Array.from(nav.querySelectorAll('[data-view]')).find((button) => button.dataset.view === view.id);
    const section = nav.closest('section');
    const summary = document.querySelector('#shared-controls>summary');
    if (summary.nextElementSibling !== section) summary.after(section);
    active.after(leaves);
    active.setAttribute('aria-controls', leaves.id);
    // 遮挡互斥：勾选骨架（墙骨架、楼面结构）时取消同视图里遮住它的面层（墙体、楼板），勾选面层时反之。
    const rival = { wall_framing: 'walls', walls: 'wall_framing', floor_framing: 'flooring', flooring: 'floor_framing' };
    const inputs = [];
    for (const row of view.directory) {
      const label = document.createElement('label'),
        name = document.createElement('span'),
        input = document.createElement('input');
      name.textContent = row.label;
      input.type = 'checkbox';
      input.checked = row.checked;
      inputs.push([row, input]);
      input.onchange = () => {
        if (input.checked && rival[row.layer_kind])
          for (const [other, box] of inputs)
            if (other.layer_kind === rival[row.layer_kind] && box.checked) {
              box.checked = false;
              onToggle(other.members, false);
            }
        onToggle(row.members, input.checked);
      };
      // 楼层视图的下一层合成为一个勾选，以虚线和斜体与本层分组区分。
      if (row.below) label.classList.add('directory-below');
      label.append(name, input);
      leaves.append(label);
    }
    if (view.directory_note || !view.directory.length) {
      const note = document.createElement('p');
      note.className = 'context';
      note.textContent = view.directory_note || 'No matching components modelled / 本模型无对应构件';
      leaves.append(note);
    }
  }
  return { show };
}
