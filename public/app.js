'use strict';

const state = {
  items: [],
  stats: null,
  type: '',
  platform: '',
  q: '',
  sort: 'updated',
  editing: null,
  detail: null,
};

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const els = {
  loginView: $('#loginView'),
  appView: $('#appView'),
  loginForm: $('#loginForm'),
  loginPassword: $('#loginPassword'),
  loginError: $('#loginError'),
  grid: $('#grid'),
  empty: $('#empty'),
  loading: $('#loading'),
  statOwned: $('#statOwned'),
  statValue: $('#statValue'),
  statNote: $('#statNote'),
  statWish: $('#statWish'),
  search: $('#searchInput'),
  sort: $('#sortSelect'),
  chips: $('#platformChips'),
  detailDialog: $('#detailDialog'),
  detailBody: $('#detailBody'),
  formDialog: $('#formDialog'),
  form: $('#itemForm'),
  formTitle: $('#formTitle'),
  formError: $('#formError'),
  coverPreview: $('#coverPreview'),
  coverImg: $('#coverImg'),
  coverPlaceholder: $('#coverPlaceholder'),
  coverStatus: $('#coverStatus'),
  coverFile: $('#coverFile'),
  menu: $('#menu'),
  menuBtn: $('#menuBtn'),
  toast: $('#toast'),
};

const CURRENCY_SYMBOL = { CNY: '¥', JPY: '¥', HKD: 'HK$', USD: '$' };

/* ---------------- 基础工具 ---------------- */

async function api(url, options = {}) {
  const res = await fetch(url, {
    credentials: 'same-origin',
    headers: options.body && !(options.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {},
    ...options,
  });
  if (res.status === 401 && url !== '/api/login') {
    showLogin();
    throw Object.assign(new Error('请先登录'), { silent: true });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `请求失败（${res.status}）`);
  return data;
}

function money(value, currency = 'CNY') {
  if (value == null || value === '') return '—';
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  const digits = Number.isInteger(n) ? 0 : 2;
  const text = (CURRENCY_SYMBOL[currency] || '') + n.toLocaleString('zh-CN', { minimumFractionDigits: digits, maximumFractionDigits: 2 });
  return currency === 'CNY' ? text : `${currency} ${text}`;
}

let toastTimer = null;
function toast(message) {
  els.toast.textContent = message;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { els.toast.hidden = true; }, 3200);
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function coverImage(item, alt) {
  if (item.cover) {
    const img = document.createElement('img');
    img.src = item.cover;
    img.alt = alt || '';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.addEventListener('error', () => img.replaceWith(coverFallback(item.title)), { once: true });
    return img;
  }
  return coverFallback(item.title);
}

function coverFallback(title) {
  const box = el('div', 'cover-fallback', '暂无封面');
  box.setAttribute('aria-hidden', 'true');
  return box;
}

/* ---------------- 会话 ---------------- */

async function boot() {
  try {
    const session = await api('/api/session');
    if (session.authRequired && !session.signedIn) return showLogin();
    await enterApp();
  } catch (err) {
    showLogin();
    if (!err.silent) els.loginError.textContent = '服务器暂时不可用，请稍后再试。';
    els.loginError.hidden = false;
  }
}

function showLogin() {
  els.loginView.hidden = false;
  els.appView.hidden = true;
  setTimeout(() => els.loginPassword.focus(), 50);
}

els.loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  els.loginError.hidden = true;
  const btn = els.loginForm.querySelector('button[type="submit"]');
  btn.disabled = true;
  try {
    await api('/api/login', { method: 'POST', body: JSON.stringify({ password: els.loginPassword.value }) });
    els.loginPassword.value = '';
    await enterApp();
  } catch (err) {
    els.loginError.textContent = err.message;
    els.loginError.hidden = false;
    els.loginPassword.select();
  } finally {
    btn.disabled = false;
  }
});

async function enterApp() {
  els.loginView.hidden = true;
  els.appView.hidden = false;
  if (!state.stats) {
    els.loading.hidden = false;
  }
  await Promise.all([loadItems(), loadStats()]);
  els.loading.hidden = true;
}

/* ---------------- 数据 ---------------- */

async function loadItems() {
  const params = new URLSearchParams();
  if (state.type) params.set('type', state.type);
  if (state.platform) params.set('platform', state.platform);
  if (state.q) params.set('q', state.q);
  params.set('sort', state.sort);
  try {
    const data = await api('/api/items?' + params.toString());
    state.items = data.items;
    renderGrid();
    renderChips();
  } catch (err) {
    if (!err.silent) toast(err.message);
  }
}

async function loadStats() {
  try {
    const data = await api('/api/stats');
    state.stats = data.stats;
    renderStats();
    renderChips();
  } catch (err) {
    if (!err.silent) toast(err.message);
  }
}

function renderStats() {
  const s = state.stats;
  if (!s) return;
  els.statOwned.textContent = String(s.owned);
  els.statValue.textContent = money(s.ownedValue);
  els.statNote.hidden = !s.foreignOwned;
  els.statNote.textContent = s.foreignOwned ? `不含 ${s.foreignOwned} 件外币记录` : '';
  els.statWish.textContent = String(s.wish);
}

function renderChips() {
  const platforms = state.stats ? Object.keys(state.stats.platforms) : [];
  els.chips.replaceChildren();
  if (platforms.length < 2) return;
  const all = el('button', 'chip', '全部平台');
  all.type = 'button';
  all.setAttribute('aria-pressed', String(state.platform === ''));
  all.addEventListener('click', () => { state.platform = ''; loadItems(); });
  els.chips.append(all);
  for (const p of platforms.sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'))) {
    const chip = el('button', 'chip', p);
    chip.type = 'button';
    chip.setAttribute('aria-pressed', String(state.platform === p));
    chip.addEventListener('click', () => { state.platform = state.platform === p ? '' : p; loadItems(); });
    els.chips.append(chip);
  }
}

function renderGrid() {
  els.grid.replaceChildren();
  const hasFilter = Boolean(state.q || state.type || state.platform);
  els.empty.hidden = state.items.length > 0 || !hasFilter;
  if (!state.items.length) {
    if (!hasFilter) {
      els.empty.querySelector('.empty-title').textContent = '还没有卡带';
      els.empty.querySelector('.empty-text').textContent = '把第一张卡带放进来吧。封面可以直接粘贴图片地址，也能上传本地图片。';
      els.empty.hidden = false;
    } else {
      els.empty.querySelector('.empty-title').textContent = '没有匹配的卡带';
      els.empty.querySelector('.empty-text').textContent = '换个关键词，或者清空筛选再看看。';
      els.empty.hidden = false;
    }
    return;
  }

  const frag = document.createDocumentFragment();
  for (const item of state.items) {
    const card = el('button', 'card');
    card.type = 'button';
    card.dataset.id = item.id;
    card.setAttribute('aria-label', `${item.title}${item.type === 'wish' ? '（心愿单）' : ''}`);

    const cover = el('div', 'card-cover');
    cover.append(coverImage(item, item.title));
    if (item.type === 'wish') cover.append(el('span', 'badge', '心愿'));
    else if (item.condition === '全新未拆') cover.append(el('span', 'badge badge-quiet', '未拆'));
    card.append(cover);

    const body = el('div', 'card-body');
    body.append(el('span', 'card-title', item.title));
    const meta = el('div', 'card-meta');
    meta.append(el('span', '', item.platform || '未分类'));
    if (item.price != null) meta.append(el('span', 'card-price', money(item.price, item.currency)));
    body.append(meta);
    card.append(body);

    card.addEventListener('click', () => openDetail(item.id));
    frag.append(card);
  }
  els.grid.append(frag);
}

/* ---------------- 详情 ---------------- */

function openDetail(id) {
  const item = state.items.find((i) => i.id === id) || state.detail;
  if (!item) return;
  state.detail = item;
  const body = els.detailBody;
  body.replaceChildren();

  const top = el('div', 'detail-top');
  const cover = el('div', 'detail-cover');
  cover.append(coverImage(item, item.title));
  top.append(cover);

  const info = el('div');
  info.append(el('h2', 'detail-title', item.title));
  const subParts = [item.originalTitle, item.platform, item.region].filter(Boolean);
  if (subParts.length) info.append(el('p', 'detail-sub', subParts.join(' · ')));
  if (item.tags && item.tags.length) {
    const tags = el('div', 'detail-tags');
    for (const t of item.tags) tags.append(el('span', 'tag', t));
    info.append(tags);
  }
  top.append(info);

  const head = el('div', 'sheet-head');
  const headTitle = el('span', 'visually-hidden', '卡带详情');
  const closeBtn = el('button', 'btn btn-quiet btn-icon');
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', '关闭');
  closeBtn.innerHTML = '<svg class="icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
  closeBtn.addEventListener('click', () => els.detailDialog.close());
  head.append(headTitle, closeBtn);

  body.append(head, top);

  const facts = el('dl', 'detail-facts');
  const addFact = (label, value) => {
    const wrap = el('div', 'fact');
    wrap.append(el('dt', '', label), el('dd', '', value));
    facts.append(wrap);
  };
  addFact('状态', item.type === 'wish' ? '心愿单' : '已拥有');
  addFact('平台', item.platform || '—');
  addFact('版本 / 区服', item.region || '—');
  addFact('入手价', money(item.price, item.currency));
  addFact('购入日期', item.purchaseDate || '—');
  addFact('成色', item.condition || '—');
  if (item.type === 'wish') addFact('优先级', item.priority ? `${item.priority} / 5` : '—');
  else addFact('评分', item.rating ? `${item.rating} / 5` : '—');
  body.append(facts);

  if (item.notes) body.append(el('p', 'detail-notes', item.notes));

  const actions = el('div', 'detail-actions');
  const editBtn = el('button', 'btn btn-quiet', '编辑');
  editBtn.type = 'button';
  editBtn.addEventListener('click', () => { els.detailDialog.close(); openForm(item); });
  const delBtn = el('button', 'btn btn-danger', item.type === 'wish' ? '从心愿单删除' : '删除');
  delBtn.type = 'button';
  delBtn.addEventListener('click', () => removeItem(item));
  actions.append(editBtn, delBtn);
  body.append(actions);

  if (!els.detailDialog.open) els.detailDialog.showModal();
}

async function removeItem(item) {
  if (!window.confirm(`确定删除「${item.title}」吗？删除后无法恢复。`)) return;
  try {
    await api('/api/items/' + encodeURIComponent(item.id), { method: 'DELETE' });
    els.detailDialog.close();
    await Promise.all([loadItems(), loadStats()]);
  } catch (err) {
    if (!err.silent) toast(err.message);
  }
}

/* ---------------- 表单 ---------------- */

function openForm(item = null) {
  state.editing = item;
  els.form.reset();
  els.formError.hidden = true;
  els.formTitle.textContent = item ? '编辑卡带' : '添加卡带';
  els.coverStatus.hidden = true;
  els.coverStatus.textContent = '';

  if (item) {
    const form = els.form;
    form.elements.id.value = item.id;
    for (const key of ['title', 'originalTitle', 'type', 'platform', 'region', 'price', 'currency', 'purchaseDate', 'condition', 'priority', 'rating', 'cover', 'notes']) {
      if (form.elements[key] != null && item[key] != null) form.elements[key].value = item[key];
    }
    form.elements.tags.value = (item.tags || []).join(' ');
  } else {
    const platform = state.platform || 'Switch';
    els.form.elements.platform.value = ['Switch', 'Switch 2', 'Switch Lite', '其他'].includes(platform) ? platform : '其他';
    els.form.elements.type.value = state.type === 'wish' ? 'wish' : 'owned';
    els.form.elements.currency.value = 'CNY';
  }
  updateCoverPreview(els.form.elements.cover.value);
  if (!els.formDialog.open) els.formDialog.showModal();
  setTimeout(() => els.form.elements.title.focus(), 60);
}

function updateCoverPreview(url) {
  if (url) {
    els.coverImg.src = url;
    els.coverImg.hidden = false;
    els.coverPlaceholder.hidden = true;
  } else {
    els.coverImg.removeAttribute('src');
    els.coverImg.hidden = true;
    els.coverPlaceholder.hidden = false;
  }
}

els.form.elements.cover.addEventListener('input', (e) => updateCoverPreview(e.target.value.trim()));
els.form.elements.cover.addEventListener('change', (e) => updateCoverPreview(e.target.value.trim()));

$('#coverClear').addEventListener('click', () => {
  els.form.elements.cover.value = '';
  updateCoverPreview('');
});

els.coverFile.addEventListener('change', async (event) => {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  const data = new FormData();
  data.append('file', file);
  els.coverStatus.hidden = false;
  els.coverStatus.textContent = '正在上传…';
  try {
    const res = await api('/api/upload', { method: 'POST', body: data });
    const url = res.urls[0];
    els.form.elements.cover.value = url;
    updateCoverPreview(url);
    els.coverStatus.textContent = '上传完成';
    setTimeout(() => { els.coverStatus.hidden = true; }, 2000);
  } catch (err) {
    els.coverStatus.textContent = err.message;
  } finally {
    event.target.value = '';
  }
});

els.form.addEventListener('submit', async (event) => {
  event.preventDefault();
  els.formError.hidden = true;
  const form = els.form;
  const payload = {};
  for (const key of ['title', 'originalTitle', 'type', 'platform', 'region', 'price', 'currency', 'purchaseDate', 'condition', 'priority', 'rating', 'cover', 'tags', 'notes']) {
    payload[key] = form.elements[key].value;
  }
  const saveBtn = $('#saveBtn');
  saveBtn.disabled = true;
  saveBtn.textContent = '保存中…';
  try {
    if (state.editing) await api('/api/items/' + encodeURIComponent(state.editing.id), { method: 'PATCH', body: JSON.stringify(payload) });
    else await api('/api/items', { method: 'POST', body: JSON.stringify(payload) });
    els.formDialog.close();
    await Promise.all([loadItems(), loadStats()]);
  } catch (err) {
    if (!err.silent) {
      els.formError.textContent = err.message;
      els.formError.hidden = false;
    }
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = '保存';
  }
});

for (const dialog of [els.detailDialog, els.formDialog]) {
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
}

/* ---------------- 筛选 ---------------- */

let searchTimer = null;
els.search.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    state.q = els.search.value.trim();
    loadItems();
  }, 220);
});

els.sort.addEventListener('change', () => {
  state.sort = els.sort.value;
  loadItems();
});

$$('.seg').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.type = btn.dataset.type;
    $$('.seg').forEach((b) => b.setAttribute('aria-selected', String(b === btn)));
    loadItems();
  });
});

/* ---------------- 菜单 / 导入导出 ---------------- */

function toggleMenu(force) {
  const open = force != null ? force : els.menu.hidden;
  els.menu.hidden = !open;
  els.menuBtn.setAttribute('aria-expanded', String(open));
  if (open) {
    const rect = els.menuBtn.getBoundingClientRect();
    els.menu.style.top = `${Math.round(rect.bottom + 6)}px`;
    els.menu.style.left = `${Math.round(Math.min(rect.left, window.innerWidth - 200))}px`;
  }
}

els.menuBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleMenu(); });
document.addEventListener('click', (e) => {
  if (!els.menu.hidden && !els.menu.contains(e.target)) toggleMenu(false);
});

$('#addBtn').addEventListener('click', () => openForm());
$$('[data-action="add"]').forEach((b) => b.addEventListener('click', () => openForm()));

els.menu.addEventListener('click', async (e) => {
  const action = e.target.closest('[data-menu]')?.dataset.menu;
  if (!action) return;
  toggleMenu(false);
  if (action === 'export') {
    try {
      const res = await fetch('/api/export', { credentials: 'same-origin' });
      if (!res.ok) throw new Error('导出失败');
      const blob = await res.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `cartridge-vault-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    } catch (err) { toast(err.message); }
  }
  if (action === 'import') $('#importFile').click();
  if (action === 'install') installApp();
  if (action === 'logout') {
    await api('/api/logout', { method: 'POST' });
    location.reload();
  }
});

$('#importBtn').addEventListener('click', () => $('#importFile').click());
$('#exportLink').addEventListener('click', async () => {
  try {
    const res = await fetch('/api/export', { credentials: 'same-origin' });
    if (!res.ok) throw new Error('导出失败');
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `cartridge-vault-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  } catch (err) { toast(err.message); }
});

$('#importFile').addEventListener('change', async (event) => {
  const file = event.target.files && event.target.files[0];
  event.target.value = '';
  if (!file) return;
  if (!window.confirm('导入会覆盖服务器上现有的全部收藏，确定继续吗？')) return;
  try {
    const text = await file.text();
    const payload = JSON.parse(text);
    const res = await api('/api/import', { method: 'POST', body: JSON.stringify(payload) });
    await Promise.all([loadItems(), loadStats()]);
    toast(`已导入 ${res.count} 张卡带`);
  } catch (err) {
    if (!err.silent) toast('导入失败：' + err.message);
  }
});

/* ---------------- PWA ---------------- */

let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  deferredPrompt = event;
});

async function installApp() {
  if (deferredPrompt) {
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
    return;
  }
  toast('请在浏览器菜单中选择「添加到主屏幕」');
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

/* 从桌面图标启动时，返回键先关弹层 */
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !els.menu.hidden) toggleMenu(false);
});

boot();
