export function installCadExport(views) {
  let config;
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = new URL('./cad-export.css', import.meta.url);
  document.head.append(style);
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'cad-open';
  document.querySelector('#views').before(button);
  const showForView = (view) => {
    const current = views[view];
    button.hidden = !current;
    if (current) button.textContent = '导出' + current.title + ' CAD…';
  };
  showForView(window.viewer?.state().view);
  document.addEventListener('model-view-change', (event) => showForView(event.detail));
  const dialog = document.createElement('dialog');
  dialog.className = 'cad-export';
  dialog.setAttribute('aria-labelledby', 'cad-title');
  dialog.innerHTML = `<form method="dialog" class="cad-head"><div><h2 id="cad-title"></h2><p class="cad-file"></p></div><button class="cad-close" aria-label="关闭" title="关闭 (Esc)">×</button></form>
<div class="cad-main">
<figure class="cad-preview"><span class="cad-tag">预览</span><svg role="img" aria-label="所选分类与标注预览" ></svg><p class="cad-empty" hidden>未选择导出内容</p></figure>
<div class="cad-panel">
<fieldset class="cad-format"><legend>格式</legend><div class="cad-seg">
<label><input type="radio" name="cad-format" value="DWG" checked><b>DWG</b><small>AutoCAD 图纸</small></label>
<label><input type="radio" name="cad-format" value="DXF"><b>DXF</b><small>通用交换</small></label></div></fieldset>
<div id="cad-options"></div>
<div class="cad-actions"><output aria-live="polite"></output><div class="cad-buttons"><button type="button" id="cad-reset">推荐配置</button><button type="button" id="cad-save">导出</button></div></div>
</div></div>`;
  document.body.append(dialog);
  const find = (selector) => dialog.querySelector(selector);
  const options = find('#cad-options'),
    save = find('#cad-save');
  const format = () => find('input[name="cad-format"]:checked').value;
  function setStatus(text, tone = '') {
    const out = find('output');
    out.textContent = text;
    out.dataset.tone = tone;
  }
  function syncFormat() {
    const ext = format();
    save.textContent = '导出 ' + ext;
    find('.cad-file').textContent = config.stem + '_' + config.revision + '_' + config.view + '.' + ext.toLowerCase();
  }
  for (const radio of dialog.querySelectorAll('input[name="cad-format"]')) radio.onchange = syncFormat;
  let preset, data;
  async function readOptions(url) {
    const response = await fetch(url);
    if (!response.ok) throw Error(url + ' ' + response.status);
    return response.json();
  }
  function selected() {
    return new Set([...options.querySelectorAll('input[data-group]:checked')].map((el) => el.dataset.group));
  }
  function refresh() {
    const groups = selected(),
      svg = find('svg');
    svg.replaceChildren();
    const enabledNotes = [...options.querySelectorAll('input[data-note]:enabled')];
    const master = find('#cad-notes');
    if (master) {
      master.disabled = !enabledNotes.length;
      master.checked = enabledNotes.length > 0 && enabledNotes.every((el) => el.checked);
      master.indeterminate = !master.checked && enabledNotes.some((el) => el.checked);
    }
    for (const name of groups)
      for (const [kind, coord, north, radius, angle, align, ink] of data[name].shape) {
        if (kind === 'translated_segments') {
          const defs = document.createElementNS(svg.namespaceURI, 'defs');
          const path = document.createElementNS(svg.namespaceURI, 'path');
          path.id = 'cad-segments-' + svg.childElementCount;
          path.setAttribute('d', coord.map(([x, y, u, v]) => 'M' + x + ' ' + -y + 'L' + u + ' ' + -v).join(' '));
          defs.append(path);
          svg.append(defs);
          for (const [x, y] of north) {
            const use = document.createElementNS(svg.namespaceURI, 'use');
            use.setAttribute('href', '#' + path.id);
            use.setAttribute('x', x);
            use.setAttribute('y', -y);
            use.setAttribute('stroke', '#bdd3c8');
            svg.append(use);
          }
          continue;
        }
        const shape = document.createElementNS(svg.namespaceURI, kind === 'fill' ? 'polygon' : kind);
        if (kind === 'circle') {
          shape.setAttribute('cx', coord);
          shape.setAttribute('cy', -north);
          shape.setAttribute('r', radius);
        } else if (kind === 'text') {
          if (name !== 'DIMENSION') shape.classList.add('note');
          shape.setAttribute('transform', `translate(${coord[0]} ${-coord[1]}) rotate(${-angle})`);
          shape.setAttribute('font-size', radius);
          shape.setAttribute('text-anchor', align);
          shape.setAttribute('dominant-baseline', 'central');
          shape.textContent = north;
          shape.setAttribute('fill', ink);
        } else shape.setAttribute('points', coord.map(([east, up]) => east + ',' + -up).join(' '));
        const colors = {
          CLEAN_BASE: '#808080',
          PILE: '#7f5f00',
          PILE_CENTRE: '#7f5f00',
          FOOTING: '#7f5f00',
          BEARER: '#00ff00',
          JOIST: '#00ff00',
          LINTEL: '#00ff00',
          DIMENSION: '#a5a500',
          FLOOR: '#c0c0c0',
          TERRAIN: '#477733',
        };
        if (kind === 'fill') shape.setAttribute('fill', north);
        shape.setAttribute('stroke', kind === 'text' ? 'none' : typeof north === 'string' ? north : colors[name] || '#ffffff');
        svg.append(shape);
      }
    for (const field of options.querySelectorAll('fieldset')) {
      const enabled = field.querySelectorAll('input[data-group]:enabled');
      field.querySelector('.cad-tally').textContent = [...enabled].filter((el) => el.checked).length + '/' + enabled.length;
    }
    find('.cad-empty').hidden = groups.size > 0;
    save.disabled = busy || !groups.size;
    setStatus(groups.size ? '已选 ' + groups.size + ' 类' : '请选择导出内容', groups.size ? '' : 'warn');
  }
  function buildOptions() {
    options.replaceChildren();
    for (const group of preset.groups) {
      const isNote = group.id === 'annotations';
      const field = document.createElement('fieldset'),
        title = document.createElement('legend');
      field.className = 'cad-group';
      const heading = document.createElement('span'),
        tally = document.createElement('span');
      heading.textContent = group.label.zh;
      tally.className = 'cad-tally';
      title.append(heading, tally);
      if (isNote) {
        const toggle = document.createElement('input'),
          all = document.createElement('label');
        all.className = 'cad-all';
        all.append(toggle, '全部');
        toggle.type = 'checkbox';
        toggle.id = 'cad-notes';
        toggle.setAttribute('aria-label', '全部标注');
        let remembered;
        toggle.onchange = () => {
          const items = [...field.querySelectorAll('input[data-note]:enabled')];
          if (!toggle.checked) remembered = new Set(items.filter((el) => el.checked).map((el) => el.dataset.group));
          for (const el of items) el.checked = toggle.checked && (!remembered?.size || remembered.has(el.dataset.group));
          refresh();
        };
        title.append(all);
      }
      field.append(title);
      options.append(field);
      for (const info of group.options) {
        const label = document.createElement('label'),
          el = document.createElement('input');
        el.type = 'checkbox';
        el.dataset.group = info.cad_group || info.id;
        if (isNote) el.dataset.note = '';
        el.disabled = !info.count;
        el.checked = !el.disabled && info.default_selected;
        el.onchange = refresh;
        const text = document.createElement('span'),
          count = document.createElement('span');
        text.className = 'cad-name';
        text.textContent = info.label.zh;
        count.className = 'cad-count';
        count.textContent = info.count || '本视图无';
        label.className = 'cad-item';
        label.append(el, text, count);
        field.append(label);
      }
    }
    refresh();
  }
  let openAttempt = 0;
  button.onclick = async () => {
    const attempt = ++openAttempt;
    config = views[window.viewer?.state().view];
    if (!config) return;
    find('h2').textContent = config.title + ' · CAD 导出';
    find('svg').setAttribute('viewBox', config.viewBox);
    options.replaceChildren();
    find('svg').replaceChildren();
    find('.cad-empty').hidden = true;
    preset = null;
    syncFormat();
    dialog.showModal();
    save.disabled = true;
    setStatus('正在载入…');
    try {
      const result = await readOptions(config.options);
      if (attempt !== openAttempt) return;
      preset = result;
      data = Object.fromEntries(preset.groups.flatMap((group) => group.options.map((item) => [item.cad_group, item])));
      buildOptions();
    } catch (error) {
      if (attempt === openAttempt) setStatus('载入失败：' + error.message, 'error');
    }
  };
  find('#cad-reset').onclick = () => {
    if (preset) buildOptions();
  };
  let busy = false;
  async function downloadSelection() {
    const groups = [...selected()];
    if (!groups.length || busy) return;
    const drawing = config,
      attempt = openAttempt;
    const format = find('input[name="cad-format"]:checked').value.toLowerCase();
    busy = true;
    save.disabled = true;
    setStatus('正在生成 ' + format.toUpperCase() + '…', 'busy');
    try {
      const response = await fetch(drawing.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ format, groups }),
      });
      if (!response.ok) throw Error(response.status === 429 ? '另一份图纸正在生成，请稍后再试。' : '导出失败（' + response.status + '），请重试。');
      const link = document.createElement('a');
      link.href = URL.createObjectURL(await response.blob());
      link.download = drawing.stem + '_' + drawing.revision + '_' + drawing.view + '.' + format;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      if (attempt === openAttempt) setStatus('已生成 ' + format.toUpperCase(), 'ok');
    } catch (error) {
      if (attempt === openAttempt) setStatus(error.message, 'error');
    } finally {
      busy = false;
      save.disabled = !selected().size;
    }
  }
  save.onclick = downloadSelection;
}
