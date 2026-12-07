'use strict';
const $ = (id) => document.getElementById(id);
const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = dayKey(new Date());
const weekdays = ['一', '二', '三', '四', '五', '六', '日'];
document.querySelectorAll('.week span').forEach((el, i) => (el.textContent = weekdays[i]));

let events = [];
let byDay = new Map();
let month = today.slice(0, 7);
let selected = today;
let query = '';
/* 离线：数据源与在线版保持一致——NS 来自随包 NSVault 目录（服务端同源派生），
 * Steam 来自官方商店同一搜索接口（已发售 + 即将发售，解析规则与 server.js parseSteamSearch 相同）。
 * 结果 12 小时内缓存，与在线版的服务端缓存策略一致。 */
let offlineMode = false;
let steamStatus = { count: 0, error: '' };
let pendingSteamRefresh = false;
const STEAM_CACHE_KEY = 'cv-steam-calendar-v1';
const CALENDAR_CACHE_KEY = 'cv-calendar-cache-v1';
const ZH_NAME_MAP = new Map();
const ZH_ID_MAP = new Map();
let zhReady = false;
const hasHan = (s) => /[\u3400-\u9fff]/.test(String(s || ''));
const normTitle = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/[\s:：\-–—_・.,!?'"()（）\[\]™®]+/g, '');
async function loadZhNames() {
  if (zhReady) return;
  zhReady = true;
  try {
    const r = await fetch('library/releases.json', { cache: 'force-cache' });
    const rels = await r.json();
    for (const rel of rels) {
      const zh = String(rel.name || '').trim();
      if (!hasHan(zh)) continue;
      if (rel.id) ZH_ID_MAP.set(rel.id, zh);
      for (const x of [rel.name, rel.english, ...(Object.values(rel.titles || {})), ...(rel.searchNames || [])]) {
        const k = normTitle(x);
        if (k) ZH_NAME_MAP.set(k, zh);
      }
    }
  } catch { /* 目录不可用时保留原文，界面上会说明 */ }
}
function localizeEvent(e) {
  const zh = ZH_ID_MAP.get(e.release || '') || ZH_NAME_MAP.get(normTitle(e.title)) || (hasHan(e.title) ? e.title : '');
  if (!zh) {
    // Steam 已按简体中文支持筛选；NS 的欧洲官方源带 supportsZh（含繁体），有中文支持但无中文标题时保留原文。
    return (e.platform === 'steam' || e.supportsZh) ? { ...e, titleZh: '' } : null;
  }
  return { ...e, title: zh, titleZh: zh };
}
const parentFetch = () => {
  try { return (window.parent && window.parent.__cvFetchText) || null; } catch { return null; }
};
function resolveCover(url) {
  if (!url) return url;
  try {
    const c = window.parent && window.parent.VaultAssetCache;
    if (c && typeof c.get === 'function') {
      const hit = c.get(url);
      if (typeof hit === 'string' && hit) return hit;
    }
  } catch { /* ignore */ }
  return url;
}
function applyCover(img, url) {
  if (!url) { img.remove(); return; }
  const hit = resolveCover(url);
  img.src = hit;
  if (hit !== url) return;
  img.onerror = () => {
    img.onerror = null;
    try {
      const cv = window.parent && window.parent.CVShell;
      const fetchImage = window.parent && window.parent.__cvFetchImage;
      const origin = cv && typeof cv.serverOrigin === 'function' ? String(cv.serverOrigin() || '') : '';
      if (!fetchImage || !/^https?:\/\//i.test(origin) || !/^library\//.test(url)) { img.remove(); return; }
      fetchImage(origin.replace(/\/+$/, '') + '/' + url).then((data) => {
        if (!data) { img.remove(); return; }
        try { if (window.parent.VaultAssetCache) window.parent.VaultAssetCache.put(url, data); } catch { /* ignore */ }
        img.src = data;
      }).catch(() => img.remove());
    } catch { img.remove(); }
  };
}

const fmtDay = (key) => {
  const d = new Date(key + 'T12:00:00');
  return new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'short' }).format(d);
};
const fmtMonth = (key) => new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long' }).format(new Date(key + '-01T12:00:00'));

function visible(e) {
  if (!((e.platform === 'ns' && $('nsToggle').checked) || (e.platform === 'steam' && $('steamToggle').checked))) return false;
  if (!query) return true;
  return String(e.title || '').toLowerCase().includes(query);
}

function rebuild() {
  byDay = new Map();
  for (const e of events) {
    if (!visible(e)) continue;
    if (!byDay.has(e.date)) byDay.set(e.date, []);
    byDay.get(e.date).push(e);
  }
}

function dayStyle(ns, steam) {
  const a = (n) => Math.min(0.55, 0.16 + n * 0.045);
  if (ns && steam) return `background:linear-gradient(180deg,rgba(230,0,18,${a(ns)}) 0 50%,rgba(27,110,194,${a(steam)}) 50% 100%)`;
  if (ns) return `background:rgba(230,0,18,${a(ns)})`;
  if (steam) return `background:rgba(27,110,194,${a(steam)})`;
  return '';
}

function drawMonth() {
  $('monthTitle').textContent = fmtMonth(month);
  const [y, m] = month.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const offset = (first.getDay() + 6) % 7;
  const total = new Date(y, m, 0).getDate();
  const frag = document.createDocumentFragment();
  for (let i = 0; i < offset; i++) {
    const b = document.createElement('button');
    b.className = 'empty';
    b.disabled = true;
    frag.append(b);
  }
  for (let d = 1; d <= total; d++) {
    const key = `${month}-${pad(d)}`;
    const list = byDay.get(key) || [];
    const ns = list.filter((x) => x.platform === 'ns').length;
    const steam = list.filter((x) => x.platform === 'steam').length;
    const b = document.createElement('button');
    b.className = key === today ? 'today' : '';
    if (key === selected) b.classList.add('sel');
    b.style.cssText = dayStyle(ns, steam);
    b.setAttribute('aria-label', `${key}，${list.length} 个发售`);
    b.onclick = () => { selected = key; month = key.slice(0, 7); drawMonth(); drawDay(); };
    const n = document.createElement('span');
    n.className = 'n';
    n.textContent = String(d);
    b.append(n);
    if (list.length) {
      const s = document.createElement('small');
      s.textContent = `${list.length}`;
      b.append(s);
    }
    frag.append(b);
  }
  $('days').replaceChildren(frag);
  $('prev').disabled = month <= '2017-01';
  $('next').disabled = month >= '2032-12';
}

function drawDay() {
  const list = byDay.get(selected) || [];
  $('dayTitle').textContent = selected === today ? `今天 · ${fmtDay(selected)}` : fmtDay(selected);
  const ns = list.filter((x) => x.platform === 'ns').length;
  const steam = list.filter((x) => x.platform === 'steam').length;
  $('daySub').textContent = list.length ? `${list.length} 个发售 · NS ${ns} · Steam ${steam}` : '暂无发售记录';
  const box = $('items');
  box.replaceChildren();
  if (!list.length) {
    const p = document.createElement('div');
    p.className = 'empty-day';
    p.textContent = '这天没有收录的发售。点其他日期看看，或调整上方平台筛选。';
    box.append(p);
    return;
  }
  for (const e of list) {
    const item = document.createElement('button');
    item.className = 'item';
    item.type = 'button';
    item.onclick = () => {
      /* 点击缩略图不再直接跳官网：通知父页面打开发售详情（兜底仍在新标签打开） */
      const payload = {
        release: e.release || '',
        platform: e.platform === 'steam' ? 'Steam' : 'NS' + (e.gen === 2 ? 2 : 1),
        region: e.region || '',
        date: e.date || '',
        cover: e.cover || '',
        url: e.url || '',
        appid: e.appid || '',
        title: e.title || '',
      };
      try {
        if (window.parent && window.parent !== window && typeof window.parent.openReleaseDetail === 'function') {
          window.parent.openReleaseDetail(payload);
          return;
        }
      } catch { /* fall through */ }
      window.open(e.url, '_blank', 'noopener');
    };
    if (e.cover) {
      const img = document.createElement('img');
      img.alt = '';
      img.loading = 'lazy';
      applyCover(img, e.cover);
      item.append(img);
    }
    const copy = document.createElement('span');
    copy.className = 'copy';
    const b = document.createElement('b');
    b.textContent = e.title;
    const sm = document.createElement('small');
    sm.textContent = e.platform === 'steam' ? 'Steam · 官方商店' : `Nintendo${e.gen === 2 ? ' Switch 2' : ' Switch'} · 官方资料`;
    copy.append(b, sm);
    const tag = document.createElement('span');
    tag.className = 'tag ' + (e.platform === 'steam' ? 'steam' : 'ns');
    tag.textContent = e.platform === 'steam' ? 'Steam' : `NS${e.gen === 2 ? '2' : '1'}`;
    item.append(copy, tag);
    {
      const wish = document.createElement('button');
      wish.type = 'button';
      wish.className = 'wish-add';
      wish.textContent = '+ 心愿单';
      wish.onclick = (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const ok = window.parent && typeof window.parent.addWishFromCalendar === 'function' && window.parent.addWishFromCalendar({title:e.title,gen:e.gen,cover:e.cover,platform:e.platform});
        wish.textContent = ok ? '已打开填写' : '无法添加';
        if (ok) setTimeout(() => { wish.textContent = '+ 心愿单'; }, 1600);
      };
      item.append(wish);
    }
    box.append(item);
  }
}

function skeleton(){
  $('msg').hidden=true;
  const layout=$('layout');layout.hidden=false;layout.classList.add('skeleton');
  $('monthTitle').textContent='';
  $('dayTitle').textContent='';
  $('daySub').textContent='';
  const days=$('days');days.innerHTML='';
  for(let i=0;i<42;i++){const c=document.createElement('span');c.className='sk-cell';days.append(c)}
  $('items').innerHTML='<div class="sk-row"><i class="sk-cover"></i><span class="sk-lines"><i></i><i></i></span></div>'.repeat(4);
}
function draw() {
  $('msg').hidden = true;
  const layout=$('layout');layout.hidden=false;layout.classList.remove('skeleton');
  drawMonth();
  drawDay();
}

// 离线兜底：从打包的 NSVault 发售目录派生 NS 发售数据（复刻 server.js /api/calendar 的 releases 派生逻辑）。
async function loadLocalEvents() {
  const r = await fetch('library/releases.json');
  if (!r.ok) throw new Error('发售数据不可用');
  const releases = await r.json();
  const events = [];
  const seen = new Set();
  for (const rel of releases) {
    const date = rel.first;
    const title = rel.name || rel.english;
    if (!date || !title) continue;
    const key = 'ns|' + title + '|' + date;
    if (seen.has(key)) continue;
    seen.add(key);
    const market = rel.dates && rel.dates.USA ? 'USA' : Object.keys(rel.dates || {})[0] || 'JPN';
    const art = (rel.regional && (rel.regional[market] || rel.regional.JPN)) || rel;
    const coverPath = art && (art.original || art.fan);
    events.push({
      platform: 'ns',
      id: 'ns' + rel.id,
      release: rel.id,
      region: market,
      gen: rel.gen,
      title,
      date,
      cover: coverPath ? 'library/' + coverPath : '',
      url: 'https://www.nintendo.com/us/search/?q=' + encodeURIComponent(title),
    });
  }
  events.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return { events, offline: true };
}

async function load() {
  try {
    let d;
    try {
      const r = await fetch('/api/calendar?t=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || '加载失败');
      d = await r.json();
    } catch (serverErr) {
      // 服务器不可达（离线壳 /api/calendar 被拦截 404）
      offlineMode = true;
      let cached = null;
      try { cached = JSON.parse(localStorage.getItem(CALENDAR_CACHE_KEY) || 'null'); } catch { /* ignore */ }
      const fresh = cached && Array.isArray(cached.events) && cached.events.length > 0 &&
        Date.now() - Number(cached.at || 0) < 12 * 60 * 60 * 1000;
      if (fresh) {
        /* 断开时从服务器同步的官方数据（与在线版同一份）：优先显示 */
        d = { events: cached.events, offline: true };
        steamStatus.count = cached.events.filter((e) => e.platform === 'steam').length;
      } else {
        /* 无快照/过期：先渲染随包 NS 目录，Steam 直连官方商店在后台补查 */
        const local = await loadLocalEvents();
        const nsPart = cached && Array.isArray(cached.events) && cached.events.length
          ? cached.events.filter((e) => e.platform !== 'steam')
          : local.events;
        d = { events: nsPart, offline: true };
        pendingSteamRefresh = true;
      }
    }
    await loadZhNames();
    events = (Array.isArray(d.events) ? d.events : []).map(localizeEvent).filter(Boolean);
    if (!events.length) {
      $('layout').classList.remove('skeleton');$('layout').hidden=true;
      $('msg').hidden=false;$('msg').textContent = '还没有发售数据。';
      return;
    }
    if (d.offline) {
      const src = document.querySelector('.panel .src');
      if (src) {
        src.textContent = '离线模式：发售目录与在线版同源——断开时从服务器同步的官方数据（NS 来自 NSVault 目录，Steam 来自官方商店）。';
        if (!steamStatus.count && steamStatus.error) src.textContent += ' 直连官方商店失败：' + steamStatus.error;
      }
    }
    rebuild();
    if (!byDay.has(today)) {
      const keys = [...byDay.keys()].sort();
      selected = keys.find((k) => k >= today) || today;
      month = selected.slice(0, 7);
    }
    draw();
    if (pendingSteamRefresh) {
      pendingSteamRefresh = false;
      refreshSteamInBackground();
    }
  } catch (e) {
    $('layout').classList.remove('skeleton');$('layout').hidden=true;
    $('msg').hidden=false;$('msg').textContent = '发售数据加载失败：' + (e.message || e);
  }
}

/* 离线时间线：Steam 发售事件与在线版同源同规则——直接请求官方商店同一搜索接口
 * （store.steampowered.com/search/results?sort_by=Released_DESC&filter=released|comingsoon），
 * 解析逻辑平移自 server.js parseSteamSearch；结果 12 小时缓存，与在线版服务端缓存一致。 */
function parseSteamSearch(raw) {
  const events = [];
  try {
    const payload = JSON.parse(raw);
    const html = String(payload.results_html || '');
    const re = /<a href="(https:\/\/store\.steampowered\.com\/app\/(\d+)[^"]*)"[^>]*data-ds-appid="(\d+)"[^>]*>([\s\S]*?)<\/a>/g;
    let m;
    while ((m = re.exec(html))) {
      const body = m[4];
      const title = (body.match(/class="title">([^<]+)/) || [])[1];
      const rel = (body.match(/class="search_released[^"]*"[^>]*>\s*([^<]+)/) || [])[1];
      const img = (body.match(/<img[^>]+src="([^"]+)"/) || [])[1];
      if (!title || !rel) continue;
      if (/\b(demo|soundtrack|artbook|season pass|founder|upgrade|dlc|expansion pass)\b/i.test(title)) continue;
      const text = rel.replace(/&nbsp;/g, ' ').trim();
      const dt = new Date(text);
      if (Number.isNaN(dt.getTime())) continue;
      const year = dt.getUTCFullYear();
      const now = new Date().getUTCFullYear();
      if (year < now - 2 || year > now + 6) continue;
      events.push({
        platform: 'steam', id: 'steam' + m[3], appid: m[3], title: title.trim(),
        date: `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`,
        cover: img ? img.replace(/^http:/, 'https:') : '',
        url: 'https://store.steampowered.com/app/' + m[3] + '/',
      });
    }
  } catch { /* ignore */ }
  return events;
}
async function loadOfflineSteamEvents() {
  try {
    const cached = JSON.parse(localStorage.getItem(STEAM_CACHE_KEY) || 'null');
    if (cached && Date.now() - Number(cached.at || 0) < 12 * 60 * 60 * 1000 && Array.isArray(cached.events)) return cached.events;
  } catch { /* ignore */ }
  const fetchText = parentFetch();
  if (typeof fetchText !== 'function') return [];
  const base = '&infinite=1&cc=us&l=english';
  const urls = [
    'https://store.steampowered.com/search/results/?query&start=0&count=100&dynamic_data=&sort_by=Released_DESC&snr=1_7_7_230_7&filter=released&supportedlang=schinese' + base,
    'https://store.steampowered.com/search/results/?query&start=0&count=100&dynamic_data=&sort_by=Released_DESC&snr=1_7_7_230_7&filter=released&supportedlang=tchinese' + base,
    'https://store.steampowered.com/search/results/?query&start=0&count=100&dynamic_data=&sort_by=Released_ASC&snr=1_7_7_230_7&filter=comingsoon&supportedlang=schinese' + base,
    'https://store.steampowered.com/search/results/?query&start=0&count=100&dynamic_data=&sort_by=Released_ASC&snr=1_7_7_230_7&filter=comingsoon&supportedlang=tchinese' + base,
  ];
  const seen = new Set();
  const events = [];
  for (const url of urls) {
    let raw = '';
    try { raw = await fetchText(url); } catch (e) { steamStatus.error = String((e && e.message) || e); continue; }
    if (!raw) { steamStatus.error = '空响应'; continue; }
    for (const e of parseSteamSearch(raw)) {
      if (seen.has(e.appid)) continue;
      seen.add(e.appid);
      events.push(e);
    }
    if (!events.length) steamStatus.error = '响应无法解析（' + raw.slice(0, 60).replace(/\s+/g, ' ') + '）';
  }
  if (events.length) {
    steamStatus.error = '';
    try { localStorage.setItem(STEAM_CACHE_KEY, JSON.stringify({ at: Date.now(), events })); } catch { /* quota */ }
  }
  steamStatus.count = events.length;
  return events;
}

async function refreshSteamInBackground() {
  const steam = await loadOfflineSteamEvents().catch(() => []);
  const src = document.querySelector('.panel .src');
  if (!steam.length) {
    if (src && offlineMode) src.textContent += ' 直连官方商店失败：' + (steamStatus.error || '网络不可达');
    return;
  }
  const ns = events.filter((e) => e.platform !== 'steam');
  events = [...ns, ...steam];
  try { localStorage.setItem(CALENDAR_CACHE_KEY, JSON.stringify({ at: Date.now(), events })); } catch { /* quota */ }
  rebuild();
  drawMonth();
  drawDay();
  if (src) src.textContent = '离线模式：发售目录与在线版同源——Steam 数据本次已直连官方商店更新（12 小时内缓存）。';
}

$('todayBtn').onclick = () => { selected = today; month = today.slice(0, 7); draw(); };$('prev').onclick = () => {
  const d = new Date(month + '-01T12:00:00');
  d.setMonth(d.getMonth() - 1);
  month = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  selected = month === today.slice(0, 7) ? today : month + '-01';
  drawMonth();
  drawDay();
};
$('next').onclick = () => {
  const d = new Date(month + '-01T12:00:00');
  d.setMonth(d.getMonth() + 1);
  month = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  selected = month === today.slice(0, 7) ? today : month + '-01';
  drawMonth();
  drawDay();
};
$('q').oninput = (e) => { query = e.target.value.trim().toLowerCase(); rebuild(); drawMonth(); drawDay(); };
$('nsToggle').onchange = $('steamToggle').onchange = () => { rebuild(); drawMonth(); drawDay(); };

$('refreshCalendar').onclick = async () => {
  const btn = $('refreshCalendar');
  if (btn.disabled) return;
  btn.disabled = true;
  const old = btn.textContent;
  btn.textContent = '更新中…';
  try {
    const r = await fetch('/api/calendar/refresh', { method: 'POST', credentials: 'same-origin' });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.ok) throw new Error(d.error || '更新失败');
    $('msg').hidden = false;
    $('msg').textContent = '已更新，正在重新载入…';
    await load();
  } catch (e) {
    $('msg').hidden = false;
    $('msg').textContent = '更新失败：' + (e.message || e);
  } finally {
    btn.disabled = false;
    btn.textContent = old;
  }
};

skeleton();
load();
