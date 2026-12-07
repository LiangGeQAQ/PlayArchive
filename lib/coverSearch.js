'use strict';

// 「自动找封面」的图源搜索：Bing 图片 async 接口（无 key、无三方依赖）。
// 主搜索页无 cookie 会被反爬降级成随机推荐，async 接口（无限滚动用）返回纯结果且稳定。
// 结果做 10 分钟内存缓存，避免同一关键词反复请求图源。

const CACHE_TTL = 10 * 60 * 1000;
const RESULT_LIMIT = 12;
const CANDIDATE_COUNT = 20;
const FETCH_TIMEOUT = 8000;
const QUERY_SUFFIX = 'nintendo switch box art cover flat -unboxing -case -cartridge -"in hand" -"product photo"';
const CART_SUFFIX = 'nintendo switch cartridge label sticker scan -unboxing -case -"product photo"';
const cache = new Map();
const LB_HOST = 'gamesdb.launchbox-app.com';
const { execFile } = require('node:child_process');
const PROXY = process.env.CV_PROXY || 'http://127.0.0.1:7890';
function curlText(url, timeout = 15000) {
  return new Promise((resolve) => {
    const run = (args, done) => execFile('/usr/bin/curl', args, { maxBuffer: 12 * 1024 * 1024, timeout }, (err, stdout) => done(err ? '' : String(stdout || '')));
    run(['-sL', '-m', String(Math.ceil(timeout / 1000)), '-x', PROXY, '-A', 'Mozilla/5.0', url], (text) => {
      if (text) return resolve(text);
      run(['-sL', '-m', String(Math.ceil(timeout / 1000)), '-A', 'Mozilla/5.0', url], resolve);
    });
  });
}
function normTitle(s) {
  return String(s || '').normalize('NFKC').toLowerCase().replace(/[\s:：\-–—_・.,!?'"()（）\[\]]+/g, '');
}
function launchboxResultUrl(title) {
  const q = encodeURIComponent(String(title || '').trim());
  return `https://${LB_HOST}/games/results/${q}?searchText=${q}`;
}
async function launchboxCover(title) {
  const searchUrl = launchboxResultUrl(title);
  const html = await curlText(searchUrl);
  if (!html) return null;
  const qn = normTitle(title);
  const rows = [];
  const re = /href="(\/games\/details\/(\d+)-[^"]*)"[^>]*>([\s\S]*?)<\/a>/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    const href = m[1];
    const text = m[3].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (!text) continue;
    const platformText = (text.match(/\b(Nintendo Switch|Nintendo Switch 2|Nintendo GameCube|Nintendo Wii|Nintendo 3DS|Nintendo DS)\b/i) || [])[1] || '';
    if (!/switch/i.test(platformText) || /gamecube|wii|3ds|ds/i.test(platformText)) continue;
    if (/rom hack|\bdemo\b/i.test(text)) continue;
    const titleText = text.split(/\s+(?:Nintendo Switch|Nintendo Switch 2)\b/i)[0].trim();
    const nt = normTitle(titleText);
    let score = nt === qn ? 100 : (nt.includes(qn) || qn.includes(nt) ? 60 : 0);
    if (!score) {
      const qTokens = String(title).toLowerCase().split(/\s+/).filter((x) => x.length > 2);
      score = qTokens.filter((x) => titleText.toLowerCase().includes(x)).length * 10;
    }
    if (score) rows.push({ href, titleText, score });
  }
  rows.sort((a, b) => b.score - a.score);
  for (const row of rows.slice(0, 2)) {
    const pageUrl = `https://${LB_HOST}${row.href}`;
    const detail = await curlText(pageUrl);
    if (!detail) continue;
    const at = detail.search(/>\s*Box\s*-\s*Front\s*</i);
    if (at < 0) continue;
    const section = detail.slice(at, at + 50000);
    const imgs = [];
    const ire = /<img\b[^>]*\bsrc="([^"]+)"[^>]*\balt="([^"]*)"/g;
    let im;
    while ((im = ire.exec(section)) !== null) {
      const alt = unescapeAttr(im[2]);
      if (!/Box\s*-\s*Front/i.test(alt) || /Fanart/i.test(alt)) continue;
      let url = unescapeAttr(im[1]).replace(/^https:\/\/images\.launchbox-app\.com\/\//i, 'https://images.launchbox-app.com/');
      if (!/^https?:\/\//i.test(url)) continue;
      imgs.push({ url, alt });
    }
    if (imgs.length) {
      const preferred = imgs.find((x) => /\((Europe|North America|USA|Japan)\)/i.test(x.alt)) || imgs[0];
      return { url: preferred.url, thumb: preferred.url, title: 'LaunchBox 盒封面', pageUrl, official: true };
    }
  }
  return null;
}
// 只要平面封面/卡带标签图源：官方、资料库、封面站；电商实物图排除
const ALLOW = /(nintendo\.(com|net|co\.jp)|nintendolife|gamefaqs|vgchartz|gematsu|gonintendo|nintendo-?everything|universonintendo|mobygames|giantbomb|igdb|thegamesdb|launchbox|steamgriddb|steampowered|steamstatic|steamdb|epicgames|pricecharting|wikimedia|wikipedia)/i;
const PHOTO = /(amazon\.|media-amazon|ebay|walmart|target\.|bestbuy|gamestop|play-asia|aliexpress|taobao|jd\.com|suning|pchome|books\.com\.tw|4gamers|etsy|shopee|gamingstore|weplay|japanzon|juegos|xtralife|game\.co\.uk|thegamecollection)/i;
const PHOTO_PATH = /(back[-_]?cover|wallpaper|wp_|tablet|screenshots?|catalog\/product|thickbox|\/product\/|\/products?\/|shopify|cdn\.shop|\/shop\/|\/store\/|\/buy\/)/i;

function unescapeAttr(text) {
  return text
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

// Bing 结果页里每个 <a class="iusc"> 带 m="{&quot;murl&quot;:…}"（HTML 转义过的 JSON）
function parseResults(html) {
  const rows = [];
  const seen = new Set();
  const re = /\sm="([^"]*&quot;[^"]*)"/g;
  let match;
  while ((match = re.exec(html)) !== null && rows.length < CANDIDATE_COUNT) {
    let meta;
    try {
      meta = JSON.parse(unescapeAttr(match[1]));
    } catch {
      continue;
    }
    const url = typeof meta.murl === 'string' ? meta.murl : '';
    if (!/^https?:\/\//i.test(url) || seen.has(url)) continue;
    seen.add(url);
    rows.push({
      url,
      // https 优先：页面走 HTTPS 时 http 图会被浏览器当混合内容拦掉
      https: /^https:\/\//i.test(url) ? 1 : 0,
      thumb: /^https?:\/\//i.test(meta.turl || '') ? meta.turl : url,
      title: typeof meta.t === 'string' ? meta.t.slice(0, 120) : '',
      pageUrl: typeof meta.purl === 'string' ? meta.purl.slice(0, 600) : '',
    });
  }
  const blocked = /(baidu\.com|zhihu\.com|weibo\.com|pinterest\.|alicdn\.com|taobao\.com|jd\.com)/i;
  const lowq = /(thumb|avatar|icon|logo|sprite|banner-small)/i;
  const ok = rows.filter((r) => !blocked.test(r.url) && !lowq.test(r.url) && /\.(jpe?g|png|webp)(\?|$)/i.test(r.url));
  const sorted = (ok.length ? ok : rows).sort((a, b) => b.https - a.https);
  return sorted.slice(0, RESULT_LIMIT).map((r) => ({ url: r.url, thumb: r.thumb, title: r.title, pageUrl: r.pageUrl }));
}

async function searchCovers(query, kind = 'box', page = 0, filter = 'strict', alt = '', platform = 'ns') {
  const q = String(query || '').trim().slice(0, 100);
  if (!q) throw Object.assign(new Error('关键词不能为空'), { status: 400 });

  const key = q.toLowerCase()+'|'+String(alt||'').toLowerCase()+'|'+kind+'|'+page+'|'+filter+'|'+platform;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL) return hit.results;

  const base = String(alt || '').trim() || q;
  const plat = ['steam','epic'].includes(platform) ? platform : 'ns';
  const suffixes = plat === 'steam'
    ? ['steam store cover art', 'steam capsule cover', 'steam game cover']
    : plat === 'epic'
      ? ['epic games store cover art', 'epic games cover', 'epic store capsule']
      : kind === 'cart'
        ? [CART_SUFFIX, 'nintendo switch cartridge label scan']
        : [QUERY_SUFFIX, 'launchbox games database nintendo switch box art', 'nintendo switch box art', 'nintendo switch cover art'];
  const sites = plat === 'steam'
    ? ['steamgriddb.com', 'store.steampowered.com', 'steamdb.info']
    : plat === 'epic'
      ? ['store.epicgames.com', 'epicgames.com']
      : [LB_HOST, 'launchbox-app.com', 'mobygames.com', 'nintendolife.com', 'gamefaqs.gamespot.com', 'igdb.com', 'nintendo.com', 'vgchartz.com', 'thegamesdb.net', 'pricecharting.com'];
  const specs = [...new Set([
    ...suffixes.map((suffix) => `${base} ${suffix}`),
    ...sites.map((site) => `${base} box art site:${site}`),
  ])];
  const fetchOne = async (text) => {
    const full = encodeURIComponent(text);
    try {
      const res = await fetch(
        `https://www.bing.com/images/async?q=${full}&first=${page * 20}&count=${CANDIDATE_COUNT}&mmasync=1&qft=+filterui:imagesize-large${plat==='ns'?'+filterui:aspect-tall':''}`,
        {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
            'Referer': `https://www.bing.com/images/search?q=${full}`,
          },
          signal: AbortSignal.timeout(FETCH_TIMEOUT),
        }
      );
      return res.ok ? await res.text() : '';
    } catch {
      return '';
    }
  };
  const pages = await Promise.all(specs.map(fetchOne));
  const seen = new Set();
  let rows = [];
  for (const html of pages) {
    if (!html) continue;
    for (const r of parseResults(html)) {
      if (!seen.has(r.url)) { seen.add(r.url); rows.push(r); }
    }
  }
  let launchbox = null;
  if (plat === 'ns' && kind === 'box') {
    try { launchbox = await launchboxCover(base); } catch {}
  }
  const noShop = rows.filter((r) => !PHOTO.test(r.url) && !PHOTO.test(r.pageUrl));
  const wantBundle = /bundle|捆绑|合集/i.test(q);
  const noBundle = wantBundle ? noShop : noShop.filter((r) => !/\/bundle\//i.test(r.pageUrl) && !/bundle/i.test(r.title));
  const clean = noBundle.filter((r) => !PHOTO_PATH.test(r.url) && !PHOTO_PATH.test(r.pageUrl));
  let results;
  if (filter === 'strict') results = clean.filter((r) => ALLOW.test(r.url) || ALLOW.test(r.pageUrl));
  else if (filter === 'off') results = rows;
  else results = noBundle;
  if (!results.length && filter === 'strict') results = clean;
  // 官方图源优先：搜索页第一个始终先给官网封面，其余候选按原顺序
  const officialScore = (r) => {
    const text = String(r.url || '') + ' ' + String(r.pageUrl || '');
    if (plat === 'steam') {
      if (/store\.steampowered\.com/i.test(text)) return 3;
      if (/steamstatic\.com/i.test(text)) return 2;
      if (/steamgriddb\.com/i.test(text)) return 1;
      return 0;
    }
    if (plat === 'epic') return /epicgames\.com/i.test(text) ? 2 : 0;
    if (/launchbox-app\.com/i.test(text)) return 4;
    if (/nintendo\.(com|net|co\.jp)/i.test(text)) return 2;
    return 0;
  };
  results.sort((a, b) => officialScore(b) - officialScore(a));
  if (launchbox) results = [launchbox, ...results.filter((r) => r.url !== launchbox.url)];
  results = results.slice(0, RESULT_LIMIT);
  cache.set(key, { at: Date.now(), results });
  if (cache.size > 100) cache.delete(cache.keys().next().value);
  return results;
}

module.exports = { searchCovers, launchboxCover };
