#!/usr/bin/env node
// 从官方商店抓取发售日程：Nintendo US Store + Steam Store。
// 输出 data/official-calendar.json，供 /api/calendar 读取。
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'data', 'official-calendar.json');
const PROXY = process.env.CV_PROXY || 'http://127.0.0.1:7890';

function curl(url) {
  for (const args of [['-sL', '-m', '35', '-x', PROXY, url], ['-sL', '-m', '35', url]]) {
    try { return execFileSync('/usr/bin/curl', args, { maxBuffer: 24 * 1024 * 1024 }).toString('utf8'); } catch {}
  }
  return '';
}

function nextData(html) {
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return null;
  try { return JSON.parse(m[1]); } catch { return null; }
}

function collectProducts(obj) {
  const out = [];
  const walk = (x) => {
    if (Array.isArray(x)) { for (const v of x) walk(v); return; }
    if (!x || typeof x !== 'object') return;
    if (x.releaseDate && (x.name || x.title) && (x.nsuid || x.urlKey)) out.push(x);
    for (const v of Object.values(x)) walk(v);
  };
  walk(obj);
  return out;
}

function nintendoCover(product) {
  const asset = product.productImage || (product.productGallery || []).find((g) => g.resourceType === 'image');
  const id = asset?.publicId;
  if (!id) return '';
  if (/^https?:/i.test(id)) return id.replace(/^http:/, 'https:');
  return 'https://assets.nintendo.com/image/upload/f_auto/q_auto/' + encodeURI(id).replace(/%2F/g, '/');
}

function nintendoEvents() {
  const pages = [
    'https://www.nintendo.com/us/store/games/coming-soon/',
    'https://www.nintendo.com/us/store/games/nintendo-switch-games/',
  ];
  const seen = new Set();
  const events = [];
  for (const page of pages) {
    const data = nextData(curl(page));
    if (!data) continue;
    for (const p of collectProducts(data)) {
      const id = String(p.nsuid || p.urlKey || '');
      const key = id + '|' + p.releaseDate;
      if (!id || seen.has(key)) continue;
      seen.add(key);
      const date = String(p.releaseDate).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      if (date < new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10)) continue;
      const platform = String(p.fullNamePlatform || p.platformCode || (p.categories || []).join(' '));
      const gen = /switch\s*2/i.test(platform) || /switch2/i.test(JSON.stringify(p.productImage || '')) ? 2 : 1;
      const urlKey = p.urlKey || '';
      events.push({
        platform: 'ns',
        id: 'ns' + id + '-' + date,
        gen,
        title: String(p.name || p.title || '').replace(/™|®/g, '').trim(),
        date,
        cover: nintendoCover(p),
        url: urlKey ? 'https://www.nintendo.com/us/store/products/' + urlKey + '/' : 'https://www.nintendo.com/us/store/games/',
        source: 'nintendo-store',
      });
    }
  }
  const unique = new Map();
  for (const e of events) {
    const key = e.title.toLowerCase() + '|' + e.date;
    const prev = unique.get(key);
    if (!prev || (!prev.cover && e.cover)) unique.set(key, e);
  }
  return [...unique.values()];
}

function nintendoEuropeEvents() {
  const now = new Date();
  const from = new Date(now.getTime() - 60 * 864e5).toISOString().slice(0, 10) + 'T00:00:00Z';
  const to = new Date(now.getFullYear() + 3, 11, 31).toISOString().slice(0, 10) + 'T23:59:59Z';
  const p = new URLSearchParams();
  p.append('q', '*');
  p.append('rows', '1000');
  p.append('wt', 'json');
  p.append('fq', 'type:GAME');
  p.append('fq', 'system_type:nintendoswitch');
  p.append('fq', `dates_released_dts:[${from} TO ${to}]`);
  p.append('sort', 'dates_released_dts asc');
  const raw = curl('https://search.nintendo-europe.com/en/select?' + p.toString());
  try {
    const docs = JSON.parse(raw)?.response?.docs || [];
    const out = [];
    for (const d of docs) {
      const title = String(d.title || '').trim();
      const dates = (Array.isArray(d.dates_released_dts) ? d.dates_released_dts : []).map((x) => String(x || '').slice(0, 10)).filter(Boolean).sort();
      const date = dates.find((x) => x >= from.slice(0, 10)) || dates[0];
      if (!title || !date) continue;
      const sys = (Array.isArray(d.system_type) ? d.system_type : []).join(' ');
      const langs = (Array.isArray(d.language_availability) ? d.language_availability : []).join(' ').toLowerCase();
      out.push({
        platform: 'ns',
        id: 'ns-eu-' + (d.fs_id || title) + '-' + date,
        gen: /nintendoswitch2/i.test(sys) ? 2 : 1,
        title: title.replace(/™|®/g, '').trim(),
        date,
        cover: String(d.image_url || ''),
        url: /^https?:/i.test(d.url || '') ? d.url : 'https://www.nintendo.co.uk' + (d.url || '/'),
        source: 'nintendo-europe',
        supportsZh: /chinese|中文|zh/i.test(langs),
      });
    }
    return out;
  } catch { return []; }
}

function steamSearch(start, filter, sort = 'Released_DESC', lang = 'schinese') {
  const url = `https://store.steampowered.com/search/results/?query&start=${start}&count=100&dynamic_data=&sort_by=${sort}&snr=1_7_7_230_7&filter=${filter}&supportedlang=${lang}&infinite=1&cc=us&l=english`;
  const raw = curl(url);
  try {
    const html = String(JSON.parse(raw).results_html || '');
    const re = /<a href="(https:\/\/store\.steampowered\.com\/app\/(\d+)[^"]*)"[^>]*data-ds-appid="(\d+)"[^>]*>([\s\S]*?)<\/a>/g;
    const rows = [];
    let m;
    while ((m = re.exec(html))) {
      const body = m[4];
      const title = (body.match(/class="title">([^<]+)/) || [])[1];
      const rel = (body.match(/class="search_released[^"]*"[^>]*>\s*([^<]+)/) || [])[1];
      const img = (body.match(/<img[^>]+src="([^"]+)"/) || [])[1];
      if (!title || !rel) continue;
      if (/\b(demo|soundtrack|artbook|season pass|founder|upgrade|dlc|expansion pass)\b/i.test(title)) continue;
      const dt = new Date(rel.replace(/&nbsp;/g, ' ').trim());
      if (Number.isNaN(dt.getTime())) continue;
      const year = dt.getUTCFullYear();
      if (year > new Date().getUTCFullYear() + 8) continue;
      rows.push({
        platform: 'steam', id: 'steam' + m[3], appid: m[3], title: title.trim(),
        date: `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`,
        cover: img ? img.replace(/^http:/, 'https:') : '',
        url: 'https://store.steampowered.com/app/' + m[3] + '/',
        source: 'steam-store',
      });
    }
    return rows;
  } catch { return []; }
}

function steamEvents() {
  const seen = new Set();
  const out = [];
  for (const lang of ['schinese', 'tchinese']) {
    for (const filter of ['released', 'comingsoon']) {
      const sort = filter === 'comingsoon' ? 'Released_ASC' : 'Released_DESC';
      const limit = filter === 'comingsoon' ? 1200 : 300;
      for (let start = 0; start < limit; start += 100) {
        for (const e of steamSearch(start, filter, sort, lang)) {
          if (seen.has(e.appid)) continue;
          seen.add(e.appid);
          out.push(e);
        }
      }
    }
  }
  return out;
}

const nintendo = [...nintendoEvents(), ...nintendoEuropeEvents()];
const steam = steamEvents();
// 网络抖动时 comingsoon 可能整批为空；不要用不完整的新数据覆盖已有的近期/未来条目。
let previous = null;
try { previous = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch {}
const mergeEvents = (fresh, old, keyOf) => {
  const out = [];
  const seen = new Set();
  for (const e of [...fresh, ...(old || [])]) {
    const key = keyOf(e);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(e);
  }
  return out;
};
const mergedNintendo = mergeEvents(nintendo, previous && previous.nintendo, (e) => e.id || e.title + '|' + e.date);
const mergedSteam = mergeEvents(steam, previous && previous.steam, (e) => e.appid || e.id || e.title + '|' + e.date);
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ at: Date.now(), nintendo: mergedNintendo, steam: mergedSteam }, null, 2));
console.log(JSON.stringify({ nintendo: mergedNintendo.length, steam: mergedSteam.length, freshNintendo: nintendo.length, freshSteam: steam.length, out: OUT }));
