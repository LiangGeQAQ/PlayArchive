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
    item.onclick = () => window.open(e.url, '_blank', 'noopener');
    if (e.cover) {
      const img = document.createElement('img');
      img.src = e.cover;
      img.alt = '';
      img.loading = 'lazy';
      img.onerror = () => img.remove();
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
    const title = rel.english || rel.name;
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
      const r = await fetch('/api/calendar', { credentials: 'same-origin' });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || '加载失败');
      d = await r.json();
    } catch (serverErr) {
      // 服务器不可达（离线壳 /api/calendar 被拦截 404）：用本地发售目录兜底
      d = await loadLocalEvents();
    }
    events = Array.isArray(d.events) ? d.events : [];
    if (!events.length) {
      $('layout').classList.remove('skeleton');$('layout').hidden=true;
      $('msg').hidden=false;$('msg').textContent = '还没有发售数据。';
      return;
    }
    if (d.offline) {
      const src = document.querySelector('.panel .src');
      if (src) src.textContent = '离线模式：显示随包收录的 NS 发售目录（NSVault 素材包），不含 Steam 与官方商店实时数据。';
    }
    rebuild();
    if (!byDay.has(today)) {
      const keys = [...byDay.keys()].sort();
      selected = keys.find((k) => k >= today) || today;
      month = selected.slice(0, 7);
    }
    draw();
  } catch (e) {
    $('layout').classList.remove('skeleton');$('layout').hidden=true;
    $('msg').hidden=false;$('msg').textContent = '发售数据加载失败：' + (e.message || e);
  }
}

$('todayBtn').onclick = () => { selected = today; month = today.slice(0, 7); draw(); };
$('prev').onclick = () => {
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

skeleton();
load();
