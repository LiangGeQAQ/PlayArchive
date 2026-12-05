'use strict';

// 「自动找封面」的图源搜索：Bing 图片 async 接口（无 key、无三方依赖）。
// 主搜索页无 cookie 会被反爬降级成随机推荐，async 接口（无限滚动用）返回纯结果且稳定。
// 结果做 10 分钟内存缓存，避免同一关键词反复请求图源。

const CACHE_TTL = 10 * 60 * 1000;
const RESULT_LIMIT = 12;
const CANDIDATE_COUNT = 20;
const FETCH_TIMEOUT = 8000;
const QUERY_SUFFIX = 'switch 游戏封面 高清';
const CART_SUFFIX = 'switch 卡带 标签 高清';
const cache = new Map();
const ALLOW = /(nintendo\.(com|net|co\.jp)|amazon\.|media-amazon|play-asia|bestbuy|gamestop|target\.|walmart|ebay|pricecharting|nintendolife|gamefaqs|vgchartz|bol\.com|fnac|micromania|pchome|books\.com\.tw|4gamers|gematsu|gonintendo|my-nintendo-store)/i;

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

async function searchCovers(query, kind = 'box', page = 0, filter = 'strict') {
  const q = String(query || '').trim().slice(0, 100);
  if (!q) throw Object.assign(new Error('关键词不能为空'), { status: 400 });

  const key = q.toLowerCase()+'|'+kind+'|'+page+'|'+filter;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL) return hit.results;

  const full = encodeURIComponent(`${q} ${kind === 'cart' ? CART_SUFFIX : QUERY_SUFFIX}`);
  let html;
  try {
    const res = await fetch(
      `https://www.bing.com/images/async?q=${full}&first=${page * 20}&count=${CANDIDATE_COUNT}&mmasync=1&qft=+filterui:imagesize-large`,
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
    if (!res.ok) throw new Error(`status ${res.status}`);
    html = await res.text();
  } catch {
    throw Object.assign(new Error('图源暂时不可用，请稍后再试'), { status: 502 });
  }

  let results = parseResults(html);
  if (filter === 'strict') {
    const strict = results.filter((r) => ALLOW.test(r.url) || ALLOW.test(r.pageUrl));
    if (strict.length >= 3) results = strict;
  }
  cache.set(key, { at: Date.now(), results });
  if (cache.size > 100) cache.delete(cache.keys().next().value);
  return results;
}

module.exports = { searchCovers };
