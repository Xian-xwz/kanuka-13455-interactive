// 版本条：固定版本页 /projects/{slug}/{revision}/ 显示项目与版本，提供返回、查看最新版、复制本版链接。
// slug/revision 只取自页面地址，视为不透明值（《官网只读 API v1》）；不在该地址形态下（本地展示包）不做任何事。
// 当前视图写入地址 #view=<id>，打开带该参数的链接时切到同一视图。
// 读 /projects/{slug}/release.json（API v1 修订 2026-11-21）判断本版是否为当前交付版；读取失败只不显示该提示。
const match = location.pathname.match(/^\/projects\/([^/]+)\/([^/]+)\/$/);

function decode(part) {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

function viewFromHash() {
  const value = new URLSearchParams(location.hash.slice(1)).get('view');
  return value || null;
}

function setHashView(view) {
  const params = new URLSearchParams(location.hash.slice(1));
  params.set('view', view);
  history.replaceState(history.state, '', `${location.pathname}${location.search}#${params}`);
}

function applyHashView() {
  const view = viewFromHash();
  if (!view) return true;
  const button = [...document.querySelectorAll('[data-view]')].find((b) => b.dataset.view === view);
  if (!button) return false;
  if (!button.classList.contains('active')) button.click();
  return true;
}

function followViews() {
  document.addEventListener(
    'click',
    (event) => {
      const button = event.target.closest?.('[data-view]');
      if (button) setHashView(button.dataset.view);
    },
    true,
  );
  // 视图按钮在模型加载后才生成；等到出现再应用地址里的视图
  if (applyHashView()) return;
  const observer = new MutationObserver(() => {
    if (applyHashView()) observer.disconnect();
  });
  observer.observe(document.body, { childList: true, subtree: true });
  setTimeout(() => observer.disconnect(), 60000);
  addEventListener('hashchange', applyHashView);
}

const CSS = `
.version-bar{display:flex;align-items:center;gap:14px;font-size:12px;letter-spacing:0;flex-wrap:wrap}
.version-bar a,.version-bar button{min-height:32px;display:inline-flex;align-items:center;padding:0 10px;border-radius:5px;border:1px solid var(--line);background:transparent;color:inherit;text-decoration:none;font:inherit;cursor:pointer}
.version-bar a:hover,.version-bar button:hover{border-color:#9C7334}
.version-bar .vb-rev{white-space:nowrap;border:1px solid #9C7334;color:#7a5a28;border-radius:999px;padding:3px 12px;font:600 12px Consolas,monospace;background:#fffdf9}
.version-bar .vb-rev small{display:inline;margin-top:0;opacity:1;font:400 11px 'Segoe UI','Microsoft YaHei',sans-serif;margin-right:6px;color:var(--muted)}
.version-bar [data-state=done]{border-color:#2E7D4F;color:#2E7D4F}
.version-bar [hidden]{display:none!important}
.version-bar .vb-state{font-size:12px;color:var(--muted)}
.version-bar .vb-state.newer{color:#94650F;font-weight:600}
.version-bar .vb-latest.newer{border-color:#9C7334;color:#7a5a28;font-weight:600}
@media(max-width:850px){.version-bar .vb-state:not(.newer){display:none}.version-bar .vb-latest:not(.newer){display:none}}
@media(max-width:580px){header:has(.version-bar){height:auto;min-height:64px;flex-wrap:wrap;row-gap:6px;padding-top:8px;padding-bottom:8px}.version-bar{gap:8px}.version-bar .vb-copy-label{display:none}}`;

const pad = (n) => String(n).padStart(2, '0');
function localDate(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function checkRelease(rawSlug, revision, rev, latest) {
  let data;
  try {
    const response = await fetch(`/projects/${rawSlug}/release.json`, { headers: { Accept: 'application/json' }, cache: 'no-store' });
    if (!response.ok || !(response.headers.get('content-type') || '').includes('application/json')) return;
    data = await response.json();
  } catch {
    return;
  }
  if (data?.schema_version !== 1 || typeof data.current_revision !== 'string' || !data.current_revision) return;
  const state = document.createElement('span');
  state.className = 'vb-state';
  if (data.current_revision === revision) {
    const date = typeof data.updated_at === 'string' ? localDate(data.updated_at) : null;
    state.textContent = date ? `当前交付版 · ${date}` : '当前交付版';
    if (typeof data.change_note === 'string' && data.change_note.trim())
      rev.title = `${rev.title}
本版改动：${data.change_note.trim()}`;
    latest.hidden = true;
  } else {
    state.classList.add('newer');
    state.textContent = '不是当前交付版';
    latest.classList.add('newer');
    latest.textContent = `查看最新版 ${data.current_revision}`;
  }
  rev.after(state);
}

function mount() {
  const [, rawSlug, rawRevision] = match;
  const slug = decode(rawSlug),
    revision = decode(rawRevision);
  const header = document.querySelector('header');
  if (!header || header.querySelector('.version-bar')) return;
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.append(style);

  const bar = document.createElement('nav');
  bar.className = 'version-bar';
  bar.setAttribute('aria-label', '项目与版本');

  const hasBack = header.querySelector('a[href="/projects"],a[href="/"]');
  if (!hasBack) {
    const back = document.createElement('a');
    back.href = '/';
    back.textContent = '← 全部项目';
    bar.append(back);
  }
  const rev = document.createElement('span');
  rev.className = 'vb-rev';
  rev.title = `项目 ${slug} 的固定版本；刷新或分享此页始终是这一版`;
  const label = document.createElement('small');
  label.textContent = '版本';
  rev.append(label, revision);
  bar.append(rev);

  const latest = document.createElement('a');
  latest.className = 'vb-latest';
  latest.href = `/projects/${rawSlug}`;
  latest.textContent = '查看最新版';
  latest.title = '打开项目入口，跳到当前交付版本（可能与本版相同）';
  bar.append(latest);

  const copy = document.createElement('button');
  copy.type = 'button';
  copy.className = 'vb-copy';
  copy.title = '复制固定版本链接（含当前视图），反馈问题时发给对方';
  copy.innerHTML = '⧉<span class="vb-copy-label">&nbsp;复制本版链接</span>';
  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  status.className = 'vb-status';
  status.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)';
  copy.addEventListener('click', async () => {
    const url = location.href;
    let ok = false;
    try {
      await navigator.clipboard.writeText(url);
      ok = true;
    } catch {
      /* 下面回退 */
    }
    if (!ok) {
      window.prompt('复制此链接：', url);
      return;
    }
    copy.dataset.state = 'done';
    copy.querySelector('.vb-copy-label').textContent = ' 已复制';
    status.textContent = '已复制本版链接';
    setTimeout(() => {
      delete copy.dataset.state;
      copy.querySelector('.vb-copy-label').textContent = ' 复制本版链接';
      status.textContent = '';
    }, 2000);
  });
  bar.append(copy, status);
  checkRelease(rawSlug, revision, rev, latest);

  const label2 = header.querySelector('#project-label');
  (label2 || header.firstElementChild)?.after(bar);
  followViews();
}

if (match) document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', mount) : mount();
