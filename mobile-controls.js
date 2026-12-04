const stylesheet = document.createElement('link');
stylesheet.rel = 'stylesheet';
stylesheet.href = new URL('./mobile-controls.css', import.meta.url);
await new Promise((resolve, reject) => {
  stylesheet.onload = resolve;
  stylesheet.onerror = () => reject(new Error('无法加载移动端布局'));
  document.head.append(stylesheet);
});
// 复用查看器原有的视图按钮和图层输入，保留每个视图自己的可用选项。
export function installMobileControls() {
  const sheet = document.querySelector('aside');
  const shared = document.querySelector('#shared-controls');
  const views = document.querySelector('#views');
  const viewSection = views.closest('section');
  viewSection.classList.add('mobile-view-section');
  sheet.id = 'model-options';
  const bar = document.createElement('nav');
  bar.className = 'mobile-toolbar';
  document.body.append(bar);
  const buttons = new Map();
  function close(returnFocus = false) {
    const previous = document.body.dataset.panel;
    delete document.body.dataset.panel;
    for (const button of buttons.values()) button.setAttribute('aria-expanded', 'false');
    if (returnFocus) buttons.get(previous)?.focus();
  }
  for (const [key, label] of [
    ['views', 'Views / 视图'],
    ['layers', 'Layers / 勾选'],
  ]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.setAttribute('aria-controls', sheet.id);
    button.setAttribute('aria-expanded', 'false');
    bar.append(button);
    buttons.set(key, button);
    button.onclick = () => {
      const open = document.body.dataset.panel === key;
      close();
      if (!open) {
        document.body.dataset.panel = key;
        shared.open = true;
        button.setAttribute('aria-expanded', 'true');
        sheet.scrollTop = 0;
      }
    };
  }
  views.addEventListener('click', (e) => {
    if (e.target.closest('[data-view]') && document.body.dataset.panel) close(true);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.body.dataset.panel) close(true);
  });
  document.querySelector('#viewport').addEventListener('pointerdown', () => close());
  const compact = matchMedia('(max-width:600px), (pointer:coarse) and (max-height:600px)');
  compact.addEventListener('change', () => close());
  return compact;
}
