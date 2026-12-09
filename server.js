'use strict';
const http = require('node:http');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const dns = require('node:dns').promises;
const { execFileSync, execFile } = require('node:child_process');

const store = require('./lib/store');
const auth = require('./lib/auth');
const { parseMultipart, boundaryOf } = require('./lib/multipart');
const { searchCovers } = require('./lib/coverSearch');

const PORT = Number(process.env.CV_PORT || 8787);
const HOST = process.env.CV_HOST || '0.0.0.0';
const PUBLIC_DIR = path.join(__dirname, 'public');
const UPLOAD_DIR = path.join(store.DATA_DIR, 'uploads');
const ALBUM_DIR = path.join(store.DATA_DIR, 'albums');
let artSources = null;


/* 部署版本：public/version.js（构建时由 AppScope/app.json5 生成），回退 package.json */
function appVersion() {
  try {
    const text = fs.readFileSync(path.join(PUBLIC_DIR, 'version.js'), 'utf8');
    const m = text.match(/CV_APP_VERSION\s*=\s*"([^"]+)"/);
    if (m) return m[1];
  } catch { /* fall through */ }
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8')).version || ''; } catch { return ''; }
}

const STEAM_CACHE = path.join(store.DATA_DIR, 'steam-calendar.json');
const OFFICIAL_CALENDAR = path.join(store.DATA_DIR, 'official-calendar.json');
function steamFetch(url) {
  const proxy = process.env.CV_PROXY || 'http://127.0.0.1:7890';
  try {
    return execFileSync('/usr/bin/curl', ['-sL', '--compressed', '-m', '30', '-x', proxy, url], { maxBuffer: 16 * 1024 * 1024 }).toString('utf8');
  } catch {
    try { return execFileSync('/usr/bin/curl', ['-sL', '--compressed', '-m', '30', url], { maxBuffer: 16 * 1024 * 1024 }).toString('utf8'); } catch { return ''; }
  }
}
function steamFetchAsync(url) {
  const proxy = process.env.CV_PROXY || 'http://127.0.0.1:7890';
  const run = (args) => new Promise((resolve, reject) => {
    execFile('/usr/bin/curl', args, { maxBuffer: 16 * 1024 * 1024 }, (err, stdout) => err ? reject(err) : resolve(String(stdout || '')));
  });
  return run(['-sL', '--compressed', '-m', '25', '-x', proxy, url]).catch(() => run(['-sL', '--compressed', '-m', '25', url]));
}
const steamAppCache = new Map();
const nsHkCache = new Map();
const t2sCache = new Map();
function editDistance(a, b) {
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
function nameMatches(owner, parentName) {
  const norm = (v) => String(v || '').toLowerCase().replace(/[\s:：\-–—_・.,!?'"()（）【】\[\]]+/g, '');
  const a = norm(toSimp(owner)), b = norm(toSimp(parentName));
  if (!a || !b) return null;
  if (a === b || a.includes(b) || b.includes(a)) return true;
  return editDistance(a, b) <= 2;
}
function toSimp(v) {
  const key = String(v || '');
  if (t2sCache.has(key)) return t2sCache.get(key);
  let out = key;
  try { out = execFileSync('/usr/bin/opencc', ['-c', 't2s.json'], { input: key, timeout: 2000 }).toString('utf8').trim() || key; } catch { /* ignore */ }
  t2sCache.set(key, out);
  return out;
}
const s2hkCache = new Map();
function toHkTraditional(q) {
  const key = String(q || '');
  if (s2hkCache.has(key)) return s2hkCache.get(key);
  let out = key;
  try { out = execFileSync('/usr/bin/opencc', ['-c', 's2hk.json'], { input: key, timeout: 3000 }).toString('utf8').trim() || key; } catch { /* 无 opencc 时原样 */ }
  s2hkCache.set(key, out);
  return out;
}
function steamNorm(s) {
  return String(s || '').normalize('NFKC').toLowerCase().replace(/[\s:：\-–—_・.,!?'"()（）\[\]™®]+/g, '');
}
function steamAppIdFor(q) {
  const key = String(q || '').trim().toLowerCase();
  if (!key) return '';
  const hit = steamAppCache.get('q:' + key);
  if (hit !== undefined) return hit;
  let appid = '';
  try {
    const raw = steamFetch('https://store.steampowered.com/api/storesearch/?term=' + encodeURIComponent(q) + '&l=english&cc=us');
    const data = JSON.parse(raw);
    const items = (Array.isArray(data.items) ? data.items : []).filter((x) => x && x.id && x.name);
    const nq = steamNorm(q);
    const exact = items.find((x) => steamNorm(x.name) === nq);
    const clean = items.find((x) => !/\b(demo|dlc|soundtrack|ost|pass)\b/i.test(String(x.name || '')));
    appid = String((exact || clean || items[0] || {}).id || '');
  } catch {}
  steamAppCache.set('q:' + key, appid);
  return appid;
}
function steamAppDetails(appid) {
  const key = 'app:' + String(appid);
  const hit = steamAppCache.get(key);
  if (hit !== undefined) return hit;
  let data = null;
  try {
    const raw = steamFetch('https://store.steampowered.com/api/appdetails?appids=' + encodeURIComponent(appid) + '&l=english&cc=us');
    const parsed = JSON.parse(raw);
    data = parsed && parsed[String(appid)] && parsed[String(appid)].data || null;
  } catch {}
  steamAppCache.set(key, data);
  return data;
}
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
  } catch {}
  return events;
}
function loadSteamEvents() {
  try {
    const cached = JSON.parse(fs.readFileSync(STEAM_CACHE, 'utf8'));
    if (Date.now() - Number(cached.at || 0) < 12 * 60 * 60 * 1000 && Array.isArray(cached.events)) return cached.events;
  } catch {}
  const base = '&infinite=1&cc=us&l=english';
  const urls = [
    'https://store.steampowered.com/search/results/?query&start=0&count=100&dynamic_data=&sort_by=Released_DESC&snr=1_7_7_230_7&filter=released' + base,
    'https://store.steampowered.com/search/results/?query&start=0&count=100&dynamic_data=&sort_by=Released_DESC&snr=1_7_7_230_7&filter=comingsoon' + base,
  ];
  const seen = new Set();
  const events = [];
  for (const url of urls) {
    for (const e of parseSteamSearch(steamFetch(url))) {
      if (seen.has(e.appid)) continue;
      seen.add(e.appid);
      events.push(e);
    }
  }
  try { fs.writeFileSync(STEAM_CACHE, JSON.stringify({ at: Date.now(), events }, null, 2)); } catch {}
  return events;
}
function nsCalendarEvents() {
  const releases = JSON.parse(fs.readFileSync(path.join(__dirname, 'public/library/releases.json'), 'utf8'));
  const out = [];
  for (const r of releases) {
    const date = r.first;
    if (!date) continue;
    let cover = '';
    for (const reg of Object.values(r.regional || {})) { if (reg && reg.original) { cover = '/library/' + reg.original; break; } }
    if (!cover && r.original) cover = '/library/' + r.original;
    const title = r.english || r.name;
    out.push({
      platform: 'ns', id: 'ns' + r.id, release: r.id, region: r.dates && r.dates.USA ? 'USA' : Object.keys(r.dates || {})[0] || 'JPN', gen: r.gen, title, date, cover,
      url: 'https://www.nintendo.com/us/search/?q=' + encodeURIComponent(title),
    });
  }
  return out;
}


function readOfficialCalendar() {
  try { return JSON.parse(fs.readFileSync(OFFICIAL_CALENDAR, 'utf8')); } catch { return null; }
}
const NS_LIVE = path.join(store.DATA_DIR, 'ns-live.json');
function readNsLive() {
  try { return JSON.parse(fs.readFileSync(NS_LIVE, 'utf8')); } catch { return { at: 0, items: [] }; }
}
function refreshNsLive() {
  const cur = readNsLive();
  if (cur.at && Date.now() - Number(cur.at) < 60 * 60 * 1000 && Array.isArray(cur.items) && cur.items.length) return cur;
  const official = readOfficialCalendar();
  const src = (official && official.nintendo) || [];
  const map = new Map();
  for (const x of (cur.items || [])) if (x && x.title) map.set(String(x.title).toLowerCase() + '|' + x.gen, x);
  for (const e of src) {
    if (!e || !e.title || !e.date) continue;
    const k = String(e.title).toLowerCase() + '|' + e.gen;
    const prev = map.get(k);
    if (!prev || !prev.cover && e.cover || (e.date && (!prev.date || e.date < prev.date))) {
      map.set(k, { title: String(e.title), date: String(e.date).slice(0, 10), cover: e.cover || '', gen: Number(e.gen) || 1, url: e.url || '', source: 'nintendo-store' });
    }
  }
  const next = { at: Date.now(), items: [...map.values()] };
  try { fs.writeFileSync(NS_LIVE, JSON.stringify(next)); } catch {}
  return next;
}
let calendarRefreshTask = null;
function runOfficialCalendarFetch() {
  return new Promise((resolve) => {
    execFile('node', [path.join(__dirname, 'tools/fetch-calendar.mjs')], { cwd: __dirname, timeout: 5 * 60 * 1000 }, (err) => {
      if (err) console.error('[calendar] 官方数据刷新失败', err.message);
      resolve(!err);
    });
  });
}
function refreshOfficialCalendar(force = false) {
  if (calendarRefreshTask) return calendarRefreshTask;
  try {
    const cache = readOfficialCalendar();
    if (!force && cache && Date.now() - Number(cache.at || 0) < 60 * 60 * 1000) return Promise.resolve(false);
  } catch {}
  calendarRefreshTask = runOfficialCalendarFetch().finally(() => { calendarRefreshTask = null; });
  return calendarRefreshTask;
}

const EXPENSE_FILE = path.join(store.DATA_DIR, 'expenses.json');
function readExpenses() {
  try {
    const list = JSON.parse(fs.readFileSync(EXPENSE_FILE, 'utf8'));
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}
function writeExpenses(list) {
  try {
    const old = fs.readFileSync(EXPENSE_FILE, 'utf8');
    if (old.trim()) {
      const backupDir = path.join(store.DATA_DIR, 'backups');
      fs.mkdirSync(backupDir, { recursive: true });
      fs.writeFileSync(path.join(backupDir, 'expenses-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json'), old);
      const files = fs.readdirSync(backupDir).filter((f) => f.startsWith('expenses-')).sort();
      while (files.length > 14) fs.unlinkSync(path.join(backupDir, files.shift()));
    }
  } catch { /* 首次写入没有旧文件 */ }
  const tmp = EXPENSE_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(list, null, 2));
  fs.renameSync(tmp, EXPENSE_FILE);
}

const EXPENSE_TOMBSTONE_FILE = path.join(store.DATA_DIR, 'expenses-tombstones.json');
const EXPENSE_CONFLICT_FILE = path.join(store.DATA_DIR, 'expenses-conflicts.json');

function readJsonSafe(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
function writeJsonAtomic(file, data) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
}
/* 删除墓碑：{ id: deletedAt }。离线合并要靠它判断“删”和“改”谁更晚。 */
function readExpenseTombstones() {
  const raw = readJsonSafe(EXPENSE_TOMBSTONE_FILE, {});
  const map = {};
  const take = (id, at) => {
    if (!id || !/^[0-9a-f-]{20,}$/i.test(String(id))) return;
    const t = Date.parse(String(at || ''));
    if (Number.isFinite(t)) map[String(id)] = new Date(t).toISOString();
  };
  if (Array.isArray(raw)) raw.forEach((x) => take(x && x.id, x && x.deletedAt));
  else if (raw && typeof raw === 'object') Object.keys(raw).forEach((id) => take(id, raw[id]));
  return map;
}
function writeExpenseTombstones(map) {
  writeJsonAtomic(EXPENSE_TOMBSTONE_FILE, map);
}
function readExpenseConflicts() {
  const raw = readJsonSafe(EXPENSE_CONFLICT_FILE, []);
  return Array.isArray(raw) ? raw.filter((x) => x && typeof x.id === 'string' && x.at) : [];
}
function writeExpenseConflicts(list) {
  writeJsonAtomic(EXPENSE_CONFLICT_FILE, list.slice(-200));
}

const EXP_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
function isoOr(value, ...fallbacks) {
  for (const v of [value, ...fallbacks]) {
    const t = Date.parse(String(v || ''));
    if (Number.isFinite(t)) return new Date(t).toISOString();
  }
  return new Date().toISOString();
}
function expenseTime(x) {
  const t = Date.parse(String((x && (x.updatedAt || x.createdAt)) || ''));
  return Number.isFinite(t) ? t : 0;
}
function expenseSig(x) {
  return JSON.stringify([
    x && x.id, x && x.date, x && x.kind, x && x.platform, x && x.title,
    x && x.amount, x && x.currency, x && x.note,
    Array.isArray(x && x.noteImages) ? x.noteImages : [],
    (x && (x.updatedAt || x.createdAt)) || '',
  ]);
}
/* 离线合并用的严格清洗：不接受未上传的 dataURL 图片，避免静默丢图。 */
function coerceExpenseItem(input, fallback) {
  const src = input && typeof input === 'object' ? input : {};
  const fb = fallback && typeof fallback === 'object' ? fallback : {};
  const id = String(src.id || fb.id || '');
  if (!EXP_ID_RE.test(id)) throw Object.assign(new Error('记录 id 不合法'), { status: 400 });
  const title = String(src.title ?? fb.title ?? '').trim().slice(0, 120);
  const amount = Math.max(0, Math.round(Number(src.amount ?? fb.amount ?? 0) * 100) / 100);
  if (!title) throw Object.assign(new Error('消费记录名称为空'), { status: 400 });
  if (!Number.isFinite(amount) || amount <= 0) throw Object.assign(new Error('消费记录金额无效'), { status: 400 });
  const rawImages = src.noteImages !== undefined
    ? (Array.isArray(src.noteImages) ? src.noteImages : [])
    : (fb.noteImages !== undefined ? (Array.isArray(fb.noteImages) ? fb.noteImages : []) : []);
  if (rawImages.some((s) => /^data:image\//i.test(String(s || '')))) {
    throw Object.assign(new Error('离线图片还未上传，已暂缓同步'), { status: 409, code: 'images-pending' });
  }
  const noteImages = rawImages.map((s) => String(s || '')).filter((s) => /^\/uploads\/[A-Za-z0-9._-]+$/.test(s)).slice(0, 9);
  const createdAt = isoOr(src.createdAt, fb.createdAt);
  const updatedAt = isoOr(src.updatedAt, fb.updatedAt, createdAt);
  return {
    id,
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(src.date || fb.date || '')) ? String(src.date || fb.date) : new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10),
    kind: ['购买', '充值', '其他'].includes(src.kind) ? src.kind : (['购买', '充值', '其他'].includes(fb.kind) ? fb.kind : '购买'),
    platform: String(src.platform ?? fb.platform ?? '').trim().slice(0, 40),
    title,
    amount,
    currency: String(src.currency ?? fb.currency ?? 'CNY').trim().slice(0, 8).toUpperCase() || 'CNY',
    note: String(src.note ?? fb.note ?? '').trim().slice(0, 300),
    noteImages,
    noteImage: noteImages[0] || '',
    createdAt,
    updatedAt,
  };
}

const ALBUM_LIMIT = 2 * 1024 * 1024 * 1024;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

function sendJSON(res, status, data, headers = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(body);
}

function readBody(req, limit = 16 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error('请求体过大'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function clientIp(req) {
  if (process.env.CV_TRUST_PROXY === '1') {
    const fwd = req.headers['x-forwarded-for'];
    if (fwd) return String(fwd).split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

const FALLBACK_RATES = { CNY: 1, JPY: 21, HKD: 1.08, USD: 0.14, KRW: 196 };
const RATES_TTL_MS = 24 * 60 * 60 * 1000;
let ratesCache = null;
const ratesFile = () => path.join(store.DATA_DIR, 'rates-cache.json');

async function loadRates() {
  if (ratesCache && Date.now() - ratesCache.fetchedAt < RATES_TTL_MS) return ratesCache;
  try {
    ratesCache = JSON.parse(await fsp.readFile(ratesFile(), 'utf8'));
  } catch { /* 无本地缓存 */ }
  if (ratesCache && Date.now() - ratesCache.fetchedAt < RATES_TTL_MS) return ratesCache;
  try {
    const upstream = await fetch('https://api.frankfurter.dev/v1/latest?base=CNY&symbols=JPY,HKD,USD,KRW', { signal: AbortSignal.timeout(5000) });
    if (!upstream.ok) throw new Error('汇率源返回 ' + upstream.status);
    const data = await upstream.json();
    for (const code of ['JPY', 'HKD', 'USD', 'KRW']) {
      if (!data.rates || !Number.isFinite(data.rates[code])) throw new Error('汇率数据缺少 ' + code);
    }
    ratesCache = { fetchedAt: Date.now(), date: data.date, source: 'live', rates: { CNY: 1, JPY: data.rates.JPY, HKD: data.rates.HKD, USD: data.rates.USD, KRW: data.rates.KRW } };
    fsp.writeFile(ratesFile(), JSON.stringify(ratesCache), 'utf8').catch(() => {});
    return ratesCache;
  } catch {
    if (ratesCache) return { ...ratesCache, source: 'cache' };
    return { fetchedAt: Date.now(), date: new Date().toISOString().slice(0, 10), source: 'fallback', rates: { ...FALLBACK_RATES } };
  }
}

function securityHeaders(extra = {}) {
  return {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
    'Referrer-Policy': 'same-origin',
    'Content-Security-Policy':
      "default-src 'self'; img-src 'self' https: data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' blob:; manifest-src 'self'; base-uri 'self'; form-action 'self'",
    ...extra,
  };
}

const zlib = require('zlib');
const TEXT_EXTS = ['.html', '.js', '.css', '.json', '.webmanifest', '.svg', '.txt'];
const gzipCache = new Map();
const priceCache = new Map();

// ---- Nintendo HK eShop 官方价（按地区挂牌价，不做汇率换算） ----
const hkSearchCache = new Map();
const hkPriceCache = new Map();
function curlOut(args) {
  return new Promise((resolve) => {
    execFile('curl', args, { timeout: 20000, maxBuffer: 8 * 1024 * 1024 }, (err, stdout) => resolve(err ? null : stdout));
  });
}
const nintendoNorm = (v) => String(v || '').toLowerCase().replace(/[\s:：\-–—_・.,!?'"()（）【】\[\]]+/g, '');
async function nintendoHkPrice(title) {
  const q = String(title || '').trim();
  if (!q) return null;
  const cached = hkSearchCache.get(q);
  if (cached && Date.now() - cached.t < 6 * 3600 * 1000) return cached.v;
  const searchUrl = 'http://127.0.0.1:8899/search?q=' + encodeURIComponent('site:ec.nintendo.com/HK/zh/titles ' + q) + '&format=json';
  const raw = await curlOut(['-s', '--max-time', '30', searchUrl]);
  let hit = null;
  try {
    const j = JSON.parse(raw || '{}');
    for (const r of (j.results || [])) {
      const m = String(r.url || '').match(/ec\.nintendo\.com\/HK\/zh\/titles\/(\d+)/);
      if (m) { hit = { id: m[1], name: String(r.title || '').replace(/｜.*$/, '').trim() }; break; }
    }
  } catch { /* ignore */ }
  if (!hit) { hkSearchCache.set(q, { t: Date.now(), v: null }); return null; }
  const pk = hit.id;
  const pc = hkPriceCache.get(pk);
  if (pc && Date.now() - pc.t < 6 * 3600 * 1000) { hkSearchCache.set(q, { t: Date.now(), v: pc.v }); return pc.v; }
  const parse = (txt, country, regionName) => {
    try {
      const j = JSON.parse(txt);
      const x = j && j.prices && j.prices[0];
      if (!x || x.sales_status === 'not_found' || !x.regular_price) return null;
      const amount = Number(x.regular_price.raw_value);
      if (!Number.isFinite(amount) || amount <= 0) return null;
      const currency = x.regular_price.currency;
      const saleRaw = x.sale_price && x.sale_price.raw_value;
      return {
        name: hit.name || q, platform: 'switch', currency, region: country, regionName,
        current: amount, initial: amount,
        official: { amount, currency, text: x.regular_price.amount },
        sale: saleRaw ? { amount: Number(saleRaw), currency, text: x.sale_price.amount } : null,
        discount: 0, isLowest: false, lowest: 0, source: 'Nintendo ' + regionName + ' eShop',
      };
    } catch { return null; }
  };
  const cn = parse(await curlOut(['-s', '--max-time', '10', `https://api.ec.nintendo.com/v1/price?country=CN&lang=zh&ids=${hit.id}`]), 'CN', '国区');
  const hk = cn || parse(await curlOut(['-s', '--max-time', '10', `https://api.ec.nintendo.com/v1/price?country=HK&lang=zh&ids=${hit.id}`]), 'HK', '香港');
  if (hk) hkPriceCache.set(pk, { t: Date.now(), v: hk });
  hkSearchCache.set(q, { t: Date.now(), v: hk });
  return hk;
}
function gzipFile(filePath, key) {
  let entry = gzipCache.get(key);
  if (!entry) {
    entry = new Promise((resolve, reject) => {
      fsp.readFile(filePath).then((buf) => zlib.gzip(buf, { level: 6 }, (err, out) => (err ? reject(err) : resolve(out)))).catch(reject);
    });
    gzipCache.set(key, entry);
    entry.catch(() => gzipCache.delete(key));
    if (gzipCache.size > 32) gzipCache.delete(gzipCache.keys().next().value);
  }
  return entry;
}

function isPrivateIp(ip) {
  const v = String(ip || '').toLowerCase().trim();
  if (v.includes(':')) {
    if (v === '::' || v === '::1') return true;
    if (/^f[cd][0-9a-f]{2}:/.test(v)) return true;
    if (/^fe[89ab][0-9a-f]:/.test(v)) return true;
    const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(v);
    return mapped ? isPrivateIp(mapped[1]) : false;
  }
  const p = v.split('.').map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  if (p[0] === 0 || p[0] === 10 || p[0] === 127) return true;
  if (p[0] === 169 && p[1] === 254) return true;
  if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return true;
  if (p[0] === 192 && p[1] === 168) return true;
  if (p[0] === 192 && p[1] === 0 && p[2] === 2) return true;
  if (p[0] === 100 && p[1] >= 64 && p[1] <= 127) return true;
  if (p[0] >= 224) return true;
  return false;
}

async function assertPublicHost(hostname) {
  const host = String(hostname || '').replace(/^\[|\]$/g, '');
  if (/^(localhost|.*\.local(?:host)?\.?|.*\.internal)$/i.test(host)) return false;
  let records;
  try { records = await dns.lookup(host, { all: true, verbatim: true }); } catch { return false; }
  return records.length > 0 && records.every((r) => !isPrivateIp(r.address));
}

async function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel === '/') rel = '/index.html';
  const filePath = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!filePath.startsWith(PUBLIC_DIR + path.sep)) return sendJSON(res, 403, { error: '禁止访问' });
  try {
    const stat = await fsp.stat(filePath);
    if (stat.isDirectory()) return sendJSON(res, 404, { error: '未找到' });
    const ext = path.extname(filePath).toLowerCase();
    const isShell = ['.html', '.webmanifest', '.js', '.css'].includes(ext) || filePath.endsWith('/sw.js');
    const etag = `"${stat.size.toString(16)}-${stat.mtimeMs.toString(16)}"`;
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, { ETag: etag, 'Cache-Control': isShell ? 'no-cache' : 'public, max-age=3600', ...securityHeaders() });
      return res.end();
    }
    const contentType = MIME[ext] || 'application/octet-stream';
    if (TEXT_EXTS.includes(ext) && /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''))) {
      try {
        const gz = await gzipFile(filePath, `${filePath}:${stat.mtimeMs}:${stat.size}`);
        res.writeHead(200, {
          'Content-Type': contentType,
          'Content-Length': gz.length,
          'Content-Encoding': 'gzip',
          'Vary': 'Accept-Encoding',
          'Cache-Control': isShell ? 'no-cache' : 'public, max-age=3600',
          ETag: etag,
          ...securityHeaders(),
        });
        if (req.method === 'HEAD') return res.end();
        return res.end(gz);
      } catch { /* 压缩失败退回原文 */ }
    }
    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': stat.size,
      'Cache-Control': isShell ? 'no-cache' : 'public, max-age=3600',
      ETag: etag,
      Vary: 'Accept-Encoding',
      ...securityHeaders(),
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(filePath).pipe(res);
  } catch {
    sendJSON(res, 404, { error: '未找到' });
  }
}

async function serveUpload(req, res, name) {
  if (!auth.sessionFromReq(req)) return sendJSON(res, 401, { error: '请先登录' });
  const safe = path.basename(name);
  if (safe !== name) return sendJSON(res, 403, { error: '禁止访问' });
  const filePath = path.join(UPLOAD_DIR, safe);
  try {
    const stat = await fsp.stat(filePath);
    if (!stat.isFile()) throw new Error('not file');
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(safe).toLowerCase()] || 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': 'public, max-age=31536000, immutable',
      ...securityHeaders(),
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(filePath).pipe(res);
  } catch {
    sendJSON(res, 404, { error: '未找到' });
  }
}

const IMAGE_KINDS = [
  { ext: '.jpg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: '.png', test: (b) => b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { ext: '.gif', test: (b) => b.slice(0, 6).toString('ascii') === 'GIF89a' || b.slice(0, 6).toString('ascii') === 'GIF87a' },
  { ext: '.webp', test: (b) => b.slice(0, 4).toString('ascii') === 'RIFF' && b.slice(8, 12).toString('ascii') === 'WEBP' },
];

function receiveToFile(req, dest, limit) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const tmp = dest + '.part-' + process.pid + '-' + Date.now();
    const out = fs.createWriteStream(tmp);
    let size = 0;
    const fail = (err) => {
      if (settled) return;
      settled = true;
      out.destroy();
      fsp.unlink(tmp).catch(() => {});
      reject(err);
    };
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        req.destroy();
        fail(Object.assign(new Error('文件过大'), { status: 413 }));
      }
    });
    req.on('error', fail);
    out.on('error', fail);
    out.on('finish', async () => {
      if (settled) return;
      settled = true;
      try {
        await fsp.rename(tmp, dest);
        resolve(size);
      } catch (err) { reject(err); }
    });
    req.pipe(out);
  });
}

async function serveAlbumFile(req, res, file, mime) {
  const stat = await fsp.stat(file);
  const type = mime || MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
  const headers = {
    'Content-Type': type,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, max-age=86400',
    ...securityHeaders(),
  };
  const range = req.headers.range;
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (m) {
      let start = m[1] === '' ? null : Number(m[1]);
      let end = m[2] === '' ? null : Number(m[2]);
      if (start === null && end !== null) { start = Math.max(0, stat.size - end); end = stat.size - 1; }
      if (start === null) start = 0;
      if (end === null || end >= stat.size) end = stat.size - 1;
      if (start > end || start >= stat.size) {
        res.writeHead(416, { 'Content-Range': `bytes */${stat.size}`, ...securityHeaders() });
        return res.end();
      }
      res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${stat.size}`, 'Content-Length': end - start + 1 });
      if (req.method === 'HEAD') return res.end();
      return fs.createReadStream(file, { start, end }).pipe(res);
    }
  }
  res.writeHead(200, { ...headers, 'Content-Length': stat.size });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).pipe(res);
}

async function handleUpload(req, res) {
  const boundary = boundaryOf(req.headers['content-type']);
  if (!boundary) return sendJSON(res, 400, { error: '缺少 multipart boundary' });
  const body = await readBody(req, 24 * 1024 * 1024);
  const { files } = parseMultipart(body, boundary);
  if (!files.length) return sendJSON(res, 400, { error: '没有收到文件' });
  const urls = [];
  for (const file of files) {
    const kind = IMAGE_KINDS.find((k) => k.test(file.data));
    if (!kind) return sendJSON(res, 415, { error: '只支持 JPG / PNG / WebP / GIF 图片' });
    const name = `${Date.now().toString(36)}-${crypto.randomBytes(6).toString('hex')}${kind.ext}`;
    await fsp.writeFile(path.join(UPLOAD_DIR, name), file.data);
    urls.push(`/uploads/${name}`);
  }
  sendJSON(res, 200, { urls });
}

async function handleApi(req, res, url) {
  const { pathname, searchParams } = url;
  const method = req.method;

  if (pathname === '/api/health') return sendJSON(res, 200, { ok: true, auth: auth.enabled(), time: new Date().toISOString() });

  if (pathname === '/api/version') {
    return sendJSON(res, 200, { version: appVersion(), url: process.env.CV_UPDATE_URL || '' });
  }

  if (pathname === '/api/session' && method === 'GET') {
    return sendJSON(res, 200, { authRequired: auth.enabled(), signedIn: Boolean(auth.sessionFromReq(req)) });
  }

  if (pathname === '/api/login' && method === 'POST') {
    if (!auth.enabled()) return sendJSON(res, 200, { ok: true });
    const ip = clientIp(req);
    if (auth.tooManyAttempts(ip)) return sendJSON(res, 429, { error: '尝试次数过多，请 10 分钟后再试' });
    const body = JSON.parse((await readBody(req, 4096)).toString('utf8') || '{}');
    if (!auth.checkPassword(body.password)) {
      auth.noteFailure(ip);
      await new Promise((r) => setTimeout(r, 400));
      return sendJSON(res, 401, { error: '密码不正确' });
    }
    auth.clearFailures(ip);
    const token = auth.sign({ sub: 'owner', exp: Date.now() + auth.TTL_MS });
    return sendJSON(res, 200, { ok: true }, { 'Set-Cookie': auth.cookieHeader(token, process.env.CV_COOKIE_SECURE === '1') });
  }

  if (pathname === '/api/logout' && method === 'POST') {
    return sendJSON(res, 200, { ok: true }, { 'Set-Cookie': auth.clearCookieHeader() });
  }

  // 以下接口都需要登录（未设置密码时自动放行）
  if (!auth.sessionFromReq(req)) return sendJSON(res, 401, { error: '请先登录' });

  if (pathname === '/api/password' && method === 'POST') {
    const body = JSON.parse((await readBody(req, 4096)).toString('utf8') || '{}');
    const password = typeof body.password === 'string' ? body.password : '';
    if (!password || password.length > 128) return sendJSON(res, 400, { error: '密码长度需在 1-128 位之间' });
    try {
      auth.setPassword(password);
      auth.clearFailures(clientIp(req));
      return sendJSON(res, 200, { ok: true });
    } catch {
      return sendJSON(res, 500, { error: '保存密码失败，请检查 data 目录可写' });
    }
  }

  if (pathname === '/api/vault' && (method === 'GET' || method === 'PUT')) {
    const file = path.join(store.DATA_DIR, 'vault.json');
    if (method === 'GET') {
      let text = '[]';
      try { text = await fsp.readFile(file, 'utf8'); } catch { /* 空收藏 */ }
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': Buffer.byteLength(text),
        'Cache-Control': 'no-store',
        ...securityHeaders(),
      });
      return res.end(text);
    }
    const raw = (await readBody(req, 16 * 1024 * 1024)).toString('utf8');
    let parsed;
    try { parsed = JSON.parse(raw); } catch { return sendJSON(res, 400, { error: '收藏数据不是合法 JSON' }); }
    if (!Array.isArray(parsed)) return sendJSON(res, 400, { error: '收藏数据必须是数组' });
    const backupDir = path.join(store.DATA_DIR, 'backups');
    await fsp.mkdir(backupDir, { recursive: true });
    try {
      const old = await fsp.readFile(file, 'utf8');
      if (old.trim()) {
        await fsp.writeFile(path.join(backupDir, 'vault-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json'), old);
        const files = (await fsp.readdir(backupDir)).filter((f) => f.startsWith('vault-')).sort();
        while (files.length > 30) await fsp.unlink(path.join(backupDir, files.shift()));
      }
    } catch {}
    const tmp = file + '.tmp';
    await fsp.mkdir(path.dirname(file), { recursive: true });
    await fsp.writeFile(tmp, JSON.stringify(parsed), 'utf8');
    await fsp.rename(tmp, file);
    return sendJSON(res, 200, { ok: true, count: parsed.length });
  }

  if (pathname === '/api/rates' && method === 'GET') {
    const rates = await loadRates();
    return sendJSON(res, 200, { base: 'CNY', date: rates.date, source: rates.source, rates: rates.rates });
  }

  if (pathname === '/api/boxart' && method === 'GET') {
    const release = searchParams.get('release') || '';
    const m = /^([A-Za-z0-9_-]+)\.(\d+)$/.exec(release);
    if (!m) return sendJSON(res, 400, { error: 'release 不合法' });
    if (!artSources) {
      try { artSources = JSON.parse(await fsp.readFile(path.join(store.DATA_DIR, 'art-sources.json'), 'utf8')); } catch { artSources = {}; }
    }
    const url = artSources['c' + m[2] + '-' + m[1]];
    if (!url || !/^https:\/\/([a-z0-9-]+\.)*nintendo\.(com|net)\//i.test(url)) return sendJSON(res, 404, { error: '没有盒子图' });
    try {
      const upstream = await fetch(url, { redirect: 'follow' });
      if (!upstream.ok) return sendJSON(res, 502, { error: '图片源返回 ' + upstream.status });
      const type = upstream.headers.get('content-type') || 'image/jpeg';
      const body = Buffer.from(await upstream.arrayBuffer());
      res.writeHead(200, { 'Content-Type': type, 'Content-Length': body.length, 'Cache-Control': 'public, max-age=604800', ...securityHeaders() });
      return res.end(body);
    } catch { return sendJSON(res, 502, { error: '图片源不可达' }); }
  }

  if (pathname === '/api/albums' && method === 'GET') {
    const game = searchParams.get('game') || '';
    if (!/^[a-f0-9]{64}$/.test(game)) return sendJSON(res, 400, { error: 'game 参数不合法' });
    const dir = path.join(ALBUM_DIR, game);
    const items = [];
    try {
      for (const name of await fsp.readdir(dir)) {
        if (!name.endsWith('.json')) continue;
        try {
          const meta = JSON.parse(await fsp.readFile(path.join(dir, name), 'utf8'));
          if (!meta.Hash || !/^[a-f0-9]{64}$/.test(meta.Hash)) continue;
          if (await fsp.stat(path.join(dir, meta.Hash)).then((s) => s.isFile()).catch(() => false)) {
            const thumb = path.join(ALBUM_DIR, 'thumbs', meta.Hash);
            if (await fsp.stat(thumb).then((s) => s.isFile()).catch(() => false)) meta.Thumb = `/api/albums/thumbs/${meta.Hash}`;
            items.push(meta);
          }
        } catch { /* 跳过损坏条目 */ }
      }
    } catch { /* 还没有相册 */ }
    return sendJSON(res, 200, { items });
  }

  if (pathname === '/api/albums/upload' && method === 'POST') {
    const game = searchParams.get('game') || '';
    const hash = searchParams.get('hash') || '';
    if (!/^[a-f0-9]{64}$/.test(game) || !/^[a-f0-9]{64}$/.test(hash)) return sendJSON(res, 400, { error: 'game/hash 不合法' });
    const dir = path.join(ALBUM_DIR, game);
    await fsp.mkdir(dir, { recursive: true });
    const dest = path.join(dir, hash);
    const size = await receiveToFile(req, dest, ALBUM_LIMIT);
    const meta = {
      Hash: hash,
      Game: game,
      Name: String(searchParams.get('name') || '').slice(0, 200) || 'media',
      Size: size,
      Mime: String(searchParams.get('mime') || 'application/octet-stream').slice(0, 100),
      Date: Number(searchParams.get('date')) || Date.now(),
    };
    await fsp.writeFile(path.join(dir, hash + '.json'), JSON.stringify(meta));
    return sendJSON(res, 200, { ok: true, item: meta });
  }

  if (pathname === '/api/albums/thumb' && method === 'POST') {
    const hash = searchParams.get('hash') || '';
    if (!/^[a-f0-9]{64}$/.test(hash)) return sendJSON(res, 400, { error: 'hash 不合法' });
    const body = await readBody(req, 2 * 1024 * 1024);
    const dir = path.join(ALBUM_DIR, 'thumbs');
    await fsp.mkdir(dir, { recursive: true });
    await fsp.writeFile(path.join(dir, hash), body);
    return sendJSON(res, 200, { ok: true });
  }

  if (pathname.startsWith('/api/albums/thumbs/') && method === 'GET') {
    const hash = pathname.slice('/api/albums/thumbs/'.length);
    if (!/^[a-f0-9]{64}$/.test(hash)) return sendJSON(res, 400, { error: 'hash 不合法' });
    try {
      return await serveAlbumFile(req, res, path.join(ALBUM_DIR, 'thumbs', hash), 'image/jpeg');
    } catch { return sendJSON(res, 404, { error: '缩略图不存在' }); }
  }

  const albumMatch = /^\/api\/albums\/([a-f0-9]{64})\/([a-f0-9]{64})$/.exec(pathname);
  if (albumMatch) {
    const [, game, hash] = albumMatch;
    const dir = path.join(ALBUM_DIR, game);
    if (method === 'GET' || method === 'HEAD') {
      try {
        let mime = 'application/octet-stream';
        try {
          const stored = String(JSON.parse(await fsp.readFile(path.join(dir, hash + '.json'), 'utf8')).Mime || '');
          if (/^image\/(jpeg|png|gif|webp|avif)$|^video\/(mp4|webm|quicktime)$/.test(stored)) mime = stored;
        } catch { /* ignore */ }
        return await serveAlbumFile(req, res, path.join(dir, hash), mime);
      } catch { return sendJSON(res, 404, { error: '文件不存在' }); }
    }
    if (method === 'DELETE') {
      await fsp.unlink(path.join(dir, hash)).catch(() => {});
      await fsp.unlink(path.join(dir, hash + '.json')).catch(() => {});
      await fsp.unlink(path.join(ALBUM_DIR, 'thumbs', hash)).catch(() => {});
      return sendJSON(res, 200, { ok: true });
    }
  }

  if (pathname === '/api/image-proxy' && method === 'GET') {
    const raw = searchParams.get('url') || '';
    let target;
    try { target = new URL(raw); } catch { return sendJSON(res, 400, { error: 'url 不合法' }); }
    if (!/^https?:$/.test(target.protocol)) return sendJSON(res, 400, { error: '不允许的图片地址' });
    if (!(await assertPublicHost(target.hostname))) return sendJSON(res, 400, { error: '不允许的图片地址' });
    try {
      const cacheDir = path.join(store.DATA_DIR, 'image-cache');
      const key = crypto.createHash('sha256').update(raw).digest('hex');
      const cacheFile = path.join(cacheDir, key);
      const sniff = (buf) => {
        const b = buf.subarray(0, 12);
        const t = buf.subarray(0, 4).toString();
        return b[0] === 0xff && b[1] === 0xd8 ? 'image/jpeg'
          : b[0] === 0x89 && b[1] === 0x50 ? 'image/png'
          : t === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP' ? 'image/webp'
          : b.subarray(0, 3).toString() === 'GIF' ? 'image/gif'
          : b.subarray(4, 8).toString() === 'ftyp' ? 'image/avif' : '';
      };
      let buf = await fsp.readFile(cacheFile).catch(() => null);
      if (buf && (!sniff(buf) || buf.length <= 1000)) { buf = null; await fsp.unlink(cacheFile).catch(() => {}); }
      if (!buf) {
        const run = (useProxy, referer) => new Promise((resolve, reject) => {
          const args = ['-sL', '--compressed', '-m', '15', '-A', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'];
          if (referer) args.push('-e', referer);
          if (useProxy) args.push('-x', process.env.CV_PROXY || 'http://127.0.0.1:7890');
          args.push(raw);
          execFile('/usr/bin/curl', args, { maxBuffer: 20 * 1024 * 1024, encoding: 'buffer' }, (err, stdout) => err ? reject(err) : resolve(Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout || '')));
        });
        const hostReferer = /(^|\.)hdslb\.com$/i.test(target.hostname) || /bilibili/i.test(target.hostname) ? 'https://www.bilibili.com/'
          : /gcores\.com$/i.test(target.hostname) ? 'https://www.gcores.com/'
          : /18183\.com$/i.test(target.hostname) ? 'https://www.18183.com/' : '';
        const steamHost = /(^|\.)steamstatic\.com$/i.test(target.hostname) || /steamcdn|akamaihd/i.test(target.hostname);
        const attempts = steamHost
          ? [[false, ''], [false, target.origin + '/'], [true, target.origin + '/'], [true, '']]
          : [[true, target.origin + '/'], [true, hostReferer || ''], [true, ''], [false, '']];
        for (const [useProxy, referer] of attempts) {
          try { buf = await run(useProxy, referer); } catch { buf = null; }
          if (buf && buf.length > 1000 && sniff(buf)) break;
          buf = null;
        }
        if (!buf) return sendJSON(res, 502, { error: '图片源不可达' });
        if (!buf || !buf.length) return sendJSON(res, 502, { error: '图片源不可达' });
        if (buf.length > 15 * 1024 * 1024) return sendJSON(res, 413, { error: '图片过大' });
        try { await fsp.mkdir(cacheDir, { recursive: true }); await fsp.writeFile(cacheFile, buf); } catch { /* ignore */ }
      }
      const mime = sniff(buf) || 'image/jpeg';
      res.writeHead(200, { 'Content-Type': mime, 'Content-Length': buf.length, 'Cache-Control': 'no-cache', 'ETag': '"v2-' + key + '"', ...securityHeaders() });
      return res.end(buf);
    } catch (err) { console.error('[image-proxy]', raw, err && err.message); return sendJSON(res, 502, { error: '图片源不可达' }); }
  }

  if (pathname === '/api/cover-search' && method === 'GET') {
    try {
      const q = searchParams.get('q');
      const relId = searchParams.get('release') || '';
      const appidParam = String(searchParams.get('appid') || '').replace(/\D/g, '').slice(0, 12);
      let alt = '';
      let officialArt = '';
      try {
        const rels = JSON.parse(fs.readFileSync(path.join(__dirname, 'public/library/releases.json'), 'utf8'));
        const hit = rels.find((r) => r.id === relId);
        if (hit) {
          alt = hit.english || '';
          officialArt = hit.original || Object.values(hit.regional || {}).map((x) => x && x.original).find(Boolean) || '';
        }
      } catch {}
      let results = await searchCovers(q, searchParams.get('kind') === 'cart' ? 'cart' : 'box', Math.max(0, Number(searchParams.get('page')) || 0), ['strict','loose','off'].includes(searchParams.get('filter')) ? searchParams.get('filter') : 'strict', alt, String(searchParams.get('platform')||'ns').toLowerCase());
      // 第一张始终优先官网/本地官方封面；没有官方图才用搜索结果占位
      if (officialArt) {
        const officialUrl = '/library/' + String(officialArt).replace(/^\/+/, '');
        results = [{ url: officialUrl, thumb: officialUrl, title: '官方封面', pageUrl: '', official: true }, ...results.filter((r) => r.url !== officialUrl)];
      }
      const platform = String(searchParams.get('platform') || 'ns').toLowerCase();
      const resolvedAppid = appidParam || (platform === 'steam' && q ? steamAppIdFor(q) : '');
      if (resolvedAppid) {
        const assetBase = 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/' + resolvedAppid + '/';
        const pageUrl = 'https://store.steampowered.com/app/' + resolvedAppid + '/';
        const detail = steamAppDetails(resolvedAppid);
        const official = [];
        if (detail?.header_image) official.push({ url: detail.header_image, thumb: detail.header_image, title: '官方横幅', pageUrl, official: true });
        if (detail?.capsule_image) official.push({ url: detail.capsule_image, thumb: detail.capsule_image, title: '官方胶囊图', pageUrl, official: true });
        official.push({ url: assetBase + 'library_600x900_2x.jpg', thumb: assetBase + 'library_600x900_2x.jpg', title: '官方库封面 2x', pageUrl, official: true });
        official.push({ url: assetBase + 'library_600x900.jpg', thumb: assetBase + 'library_600x900.jpg', title: '官方库封面', pageUrl, official: true });
        const urls = new Set(official.map((x) => x.url));
        results = [...official, ...results.filter((r) => !urls.has(r.url))];
      }
      return sendJSON(res, 200, { results });
    } catch (err) {
      return sendJSON(res, err.status || 502, { error: err.message || '图源不可用' });
    }
  }


  if (pathname === '/api/release-date' && method === 'GET') {
    const name = String(searchParams.get('name') || '').trim().slice(0, 80);
    const rdAppid = String(searchParams.get('appid') || '').replace(/\D/g, '').slice(0, 12);
    const rdNsuid = String(searchParams.get('nsuid') || '').replace(/\D/g, '').slice(0, 20);
    if (!name && !rdAppid && !rdNsuid) return sendJSON(res, 400, { error: '缺少游戏名' });
    if (rdAppid) {
      try {
        const raw = steamFetch('https://store.steampowered.com/api/appdetails?appids=' + rdAppid + '&l=english&cc=us');
        const data = JSON.parse(raw)[rdAppid] && JSON.parse(raw)[rdAppid].data;
        const txt = String(data && data.release_date && data.release_date.date || '');
        const months = { Jan:'01', Feb:'02', Mar:'03', Apr:'04', May:'05', Jun:'06', Jul:'07', Aug:'08', Sep:'09', Oct:'10', Nov:'11', Dec:'12' };
        let m = /^(\d{1,2}) ([A-Za-z]{3}),? (\d{4})$/.exec(txt);
        let date = m ? m[3] + '-' + (months[m[2]] || '01') + '-' + String(m[1]).padStart(2, '0') : '';
        if (!date) { m = /^([A-Za-z]{3}) (\d{1,2}), (\d{4})$/.exec(txt); if (m) date = m[3] + '-' + (months[m[1]] || '01') + '-' + String(m[2]).padStart(2, '0'); }
        return sendJSON(res, 200, { date });
      } catch { return sendJSON(res, 200, { date: '' }); }
    }
    if (rdNsuid) {
      try {
        const html = await new Promise((resolve, reject) => {
          execFile('/usr/bin/curl', ['-sL', '--compressed', '-m', '15', 'https://ec.nintendo.com/HK/zh/aocs/' + rdNsuid], { maxBuffer: 8 * 1024 * 1024 }, (err, stdout) => err ? reject(err) : resolve(String(stdout || '')));
        });
        const m = html.match(/releaseDateOnEshop\\?":\\?"(\d{4}-\d{2}-\d{2})/);
        return sendJSON(res, 200, { date: m ? m[1] : '' });
      } catch { return sendJSON(res, 200, { date: '' }); }
    }
    try {
      const raw = await new Promise((resolve, reject) => {
        execFile(process.env.HEYBOX_CLI || '/root/.local/bin/xiaoheihe-cli', ['-f', 'json', 'search', '--type', 'game', name], { timeout: 15000, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => (err ? reject(err) : resolve(stdout)));
      });
      const data = JSON.parse(raw);
      const games = (data && data.data && data.data.result && data.data.result.games) || [];
      const norm = (v) => String(v || '').toLowerCase().replace(/[\s:：\-–—_・.,!?'"()（）]+/g, '');
      const qn = norm(name);
      const dlcOnly = searchParams.get('dlc') === '1';
      const notDlc = (g) => !/DLC|扩展|升級|升级|通行证|Season Pass|\bPass\b|Soundtrack|原声|OST/i.test(String(g.name || ''));
      const pool = dlcOnly ? games.filter((g) => g && g.type === 'dlc') : games.filter(notDlc);
      const hit = pool.find((g) => norm(g.name) === qn) || pool.find((g) => { const n = norm(g.name); return n.includes(qn) || qn.includes(n); }) || pool[0] || (dlcOnly ? null : games[0]);
      let date = String((hit && hit.release_date) || '');
      let m = /^(\d{4})年(\d{1,2})月(\d{1,2})日/.exec(date);
      if (m) date = `${m[1]}-${String(m[2]).padStart(2,'0')}-${String(m[3]).padStart(2,'0')}`;
      else date = (date.match(/^(\d{4}-\d{2}-\d{2})/) || [])[1] || '';
      return sendJSON(res, 200, { date, name: hit ? hit.name : '', appid: hit && hit.steam_appid ? String(hit.steam_appid) : '' });
    } catch { return sendJSON(res, 200, { date: '' }); }
  }

  if (pathname === '/api/price' && method === 'GET') {
    const q = String(searchParams.get('name') || '').trim().slice(0, 80);
    const appid = String(searchParams.get('appid') || '').replace(/\D/g, '').slice(0, 12);
    const wantPlatform = String(searchParams.get('platform') || '').toLowerCase();
    const wantRegion = String(searchParams.get('region') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
    const alt = String(searchParams.get('alt') || '').trim().slice(0, 80);
    const trad = String(searchParams.get('trad') || '').trim().slice(0, 80);
    const nsuid = String(searchParams.get('nsuid') || '').replace(/\D/g, '').slice(0, 20);
    const dlcOnly = searchParams.get('dlc') === '1';
    if (!q && !appid && !nsuid) return sendJSON(res, 200, { price: null });
    const cacheKey = q + '|' + appid + '|' + nsuid + '|' + wantPlatform + '|' + alt + '|' + trad + (dlcOnly ? '|dlc' : '');
    const hit = priceCache.get(cacheKey);
    if (hit && Date.now() - hit.t < 6 * 3600 * 1000) return sendJSON(res, 200, hit.v);

    /* 指定地区查价（发售详情页按地区优先级展示）：Steam 用 appdetails cc 映射；
     * NS 仅有港区可靠公开价源（国区无公开接口，返回 null 由前端显示暂无，不编造）。 */
    if (appid && wantPlatform !== 'ns') {
      const cacheKeyA = cacheKey + '|steam-appid';
      const hitA = priceCache.get(cacheKeyA);
      if (hitA && Date.now() - hitA.t < 6 * 3600 * 1000) return sendJSON(res, 200, hitA.v);
      try {
        const ccMap = { CHN: 'cn', HK: 'hk', TW: 'tw', JPN: 'jp', KOR: 'kr', USA: 'us', EUR: 'de', ARG: 'ar', TR: 'tr', RUS: 'ru' };
        const ccName = { cn: '国区', hk: '港区', tw: '台区', jp: '日区', kr: '韩区', us: '美区', de: '欧区', ar: '阿根廷区', tr: '土耳其区', ru: '俄区' };
        const cc = ccMap[wantRegion] || 'cn';
        const raw = steamFetch('https://store.steampowered.com/api/appdetails?appids=' + appid + '&cc=' + cc + '&l=schinese&filters=price_overview');
        const j = raw ? JSON.parse(raw) : null;
        const data = j && j[appid] && j[appid].success ? j[appid].data : null;
        const po = data && data.price_overview;
        const v = po && po.final > 0 ? { price: {
          region: wantRegion || 'CHN', regionName: ccName[cc] || cc,
          currency: po.currency, current: po.final / 100, initial: po.initial / 100,
          discount: Number(po.discount_percent) || 0,
          official: { amount: po.initial / 100, currency: po.currency, text: po.currency + ' ' + (po.initial / 100) },
          source: 'Steam ' + (ccName[cc] || cc),
          appid: Number(appid),
        } } : { price: null };
        priceCache.set(cacheKeyA, { t: Date.now(), v });
        if (priceCache.size > 300) priceCache.delete(priceCache.keys().next().value);
        return sendJSON(res, 200, v);
      } catch (err) { return sendJSON(res, 200, { price: null }); }
    }

    if (nsuid) {
      const cacheKeyN = cacheKey + '|nsuid';
      const hitN = priceCache.get(cacheKeyN);
      if (hitN && Date.now() - hitN.t < 6 * 3600 * 1000) return sendJSON(res, 200, hitN.v);
      try {
        const raw = await new Promise((resolve, reject) => {
          execFile('/usr/bin/curl', ['-s', '--compressed', '-m', '12', 'https://api.ec.nintendo.com/v1/price?country=HK&lang=zh&ids=' + nsuid], { maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => err ? reject(err) : resolve(String(stdout || '')));
        });
        const j = JSON.parse(raw);
        const p0 = j && Array.isArray(j.prices) ? j.prices[0] : null;
        const reg = p0 && p0.regular_price;
        const disc = p0 && p0.discount_price;
        const num = (o) => Number((o && o.raw_value) || String((o && o.amount) || '').replace(/[^0-9.]/g, '')) || 0;
        const amount = num(disc) || num(reg);
        const v = amount > 0 ? { price: {
          region: 'HK', regionName: '港区', currency: (reg && reg.currency) || 'HKD',
          current: amount, initial: num(reg) || amount, discount: 0,
          source: 'Nintendo 港区 eShop',
        } } : { price: null };
        priceCache.set(cacheKeyN, { t: Date.now(), v });
        if (priceCache.size > 300) priceCache.delete(priceCache.keys().next().value);
        return sendJSON(res, 200, v);
      } catch { return sendJSON(res, 200, { price: null }); }
    }

    if (wantRegion) {
      const cacheKeyR = cacheKey + '|' + wantRegion;
      const hitR = priceCache.get(cacheKeyR);
      if (hitR && Date.now() - hitR.t < 6 * 3600 * 1000) return sendJSON(res, 200, hitR.v);
      const putR = (v) => {
        priceCache.set(cacheKeyR, { t: Date.now(), v });
        if (priceCache.size > 300) priceCache.delete(priceCache.keys().next().value);
        return sendJSON(res, 200, v);
      };
      if (wantPlatform === 'steam') {
        const ccMap = { CHN: 'cn', HK: 'hk', TW: 'tw', JPN: 'jp', KOR: 'kr', USA: 'us', EUR: 'de', ARG: 'ar', TR: 'tr', RUS: 'ru' };
        const ccName = { cn: '国区', hk: '港区', tw: '台区', jp: '日区', kr: '韩区', us: '美区', de: '欧区', ar: '阿根廷区', tr: '土耳其区', ru: '俄区' };
        const cc = ccMap[wantRegion];
        if (!appid || !cc) return putR({ price: null });
        try {
          const raw = steamFetch('https://store.steampowered.com/api/appdetails?appids=' + appid + '&cc=' + cc + '&l=schinese&filters=price_overview');
          const j = raw ? JSON.parse(raw) : null;
          const data = j && j[appid] && j[appid].success ? j[appid].data : null;
          const po = data && data.price_overview;
          if (!po || !(po.final > 0)) return putR({ price: null });
          return putR({ price: {
            region: wantRegion, regionName: ccName[cc] || cc,
            currency: po.currency, current: po.final / 100, initial: po.initial / 100,
            discount: Number(po.discount_percent) || 0, source: 'Steam 官方商店',
          } });
        } catch { return putR({ price: null }); }
      }
      if (wantPlatform === 'ns') {
        if (wantRegion !== 'HK') return putR({ price: null });
        try {
          const hk = await nintendoHkPrice(q);
          if (!hk) return putR({ price: null });
          return putR({ price: {
            region: wantRegion, regionName: hk.regionName || '港区',
            currency: hk.currency, current: Number(hk.current) || Number(hk.initial) || 0,
            initial: Number(hk.initial) || 0, discount: 0,
            source: hk.source || 'Nintendo 港区 eShop',
          } });
        } catch { return putR({ price: null }); }
      }
      return putR({ price: null });
    }
    // NS：优先国区/港区官方挂牌价（不换算）；查不到再退回小黑盒日本区原币价
    if (wantPlatform === 'ns' && !dlcOnly) {
      const cands = [q, alt, trad, String(q).replace(/\s+Deluxe$/i, '')]
        .map((x) => String(x || '').trim()).filter((x, i, a) => x && a.indexOf(x) === i);
      for (const cand of cands) {
        const hk = await nintendoHkPrice(cand);
        if (hk) {
          const v = { price: hk };
          priceCache.set(cacheKey, { t: Date.now(), v });
          if (priceCache.size > 300) priceCache.delete(priceCache.keys().next().value);
          return sendJSON(res, 200, v);
        }
      }
    }
    try {
      const raw = await new Promise((resolve, reject) => {
        execFile(process.env.HEYBOX_CLI || '/root/.local/bin/xiaoheihe-cli', ['-f', 'json', 'search', '--type', 'game', q], { timeout: 15000, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => (err ? reject(err) : resolve(stdout)));
      });
      const data = JSON.parse(raw);
      const games = (data && data.data && data.data.result && data.data.result.games) || [];
      const norm = (v) => String(v || '').toLowerCase().replace(/[\s:：\-–—_・.,!?'"()（）]+/g, '');
      const qn = norm(q);
      let matches = [];
      if (appid) {
        const byId = games.filter((x) => String(x.steam_appid || '') === appid);
        if (byId.length) matches = byId;
      }
      if (dlcOnly) matches = matches.filter((x) => x && x.type === 'dlc');
      if (!matches.length) {
        matches = games.filter((x) => {
          if (dlcOnly && (!x || x.type !== 'dlc')) return false;
          const names = [x.name, x.name_en, x.english, x.alias].filter(Boolean).map(norm);
          return names.some((n) => n && (n === qn || n.includes(qn) || qn.includes(n)));
        });
      }
      const switchPrice = (x) => {
        const infos = Array.isArray(x && x.platform_infos) ? x.platform_infos : [];
        const sw = infos.find((p) => p && p.price && String(p.key || '').toLowerCase().includes('switch'));
        if (!sw) return null;
        const cur = Number(sw.price.current);
        if (!Number.isFinite(cur) || cur <= 0) return null;
        return sw.price;
      };
      const steamPrice = (x) => {
        const p = (x && x.price) || {};
        const cur = Number(p.current);
        return Number.isFinite(cur) && cur >= 0 && (p.current != null) ? p : null;
      };
      let g = appid ? games.find((x) => String(x.steam_appid || '') === appid) : null;
      if (!g && matches.length) {
        g = matches.find((x) => wantPlatform === 'ns' ? !!switchPrice(x) : wantPlatform === 'steam' ? !!steamPrice(x) : (!!switchPrice(x) || !!steamPrice(x))) || matches[0];
      }
      // 名称跨语言对不上时（例如「马力欧卡丁车」vs「马里奥赛车」），按平台取搜索首条
      if (!g && wantPlatform === 'ns') g = games.find(switchPrice);
      if (!g && wantPlatform === 'steam') g = games.find(steamPrice);
      if (!g && matches.length) g = matches[0];
      let v = { price: null };
      if (g) {
        const sw = switchPrice(g);
        const p = steamPrice(g) || {};
        const useSwitch = !!sw && (wantPlatform === 'ns' || !steamPrice(g));
        if (useSwitch) {
          const originalAmount = String(sw.final_amount || sw.initial_amount || '');
          const m = originalAmount.match(/([\d.,]+)/);
          const originalValue = m ? Number(m[1].replace(/,/g, '')) : 0;
          let originalCurrency = '';
          if (/HK\$/.test(originalAmount)) originalCurrency = 'HKD';
          else if (/€/.test(originalAmount)) originalCurrency = 'EUR';
          else if (/₩/.test(originalAmount)) originalCurrency = 'KRW';
          else if (/円/.test(originalAmount)) originalCurrency = 'JPY';
          else if (/\$/.test(originalAmount)) originalCurrency = 'USD';
          if (Number.isFinite(originalValue) && originalValue > 0) {
            v = { price: {
              name: g.name, appid: null, platform: 'switch', currency: originalCurrency || 'JPY',
              current: originalValue, initial: originalValue,
              region: String(sw.region || 'JP'), regionName: String(sw.region_name || '日本'),
              official: { amount: originalValue, currency: originalCurrency || 'JPY', text: originalAmount },
              sale: null, discount: Number(sw.discount) || 0, isLowest: !!sw.is_lowest, lowest: Number(sw.lowest_price) || 0,
              source: 'Nintendo ' + String(sw.region_name || '日本') + ' eShop',
            } };
          }
        } else if (p.current != null) {
          const hb = g.heybox_price || {};
          const current = Number(p.current != null ? p.current : Number(hb.cost_coin || 0) / 100);
          const initial = Number(p.initial != null ? p.initial : Number(hb.original_coin || 0) / 100);
          const lowest = Number(p.lowest_price || 0);
          const isLowest = !!(p.is_lowest || p.new_lowest || hb.is_lowest || hb.super_lowest || (lowest > 0 && current > 0 && current <= lowest));
          v = { price: {
            name: g.name, appid: g.steam_appid || null, platform: 'steam', currency: 'CNY',
            current, initial, lowest, discount: Number(p.discount || 0), isLowest,
            region: 'CN', regionName: '国区', official: { amount: initial, currency: 'CNY', text: 'CNY ' + initial }, sale: null,
            source: 'Steam 国区',
          } };
        }
      }
      priceCache.set(cacheKey, { t: Date.now(), v });
      if (priceCache.size > 300) priceCache.delete(priceCache.keys().next().value);
      return sendJSON(res, 200, v);
    } catch (err) {
      return sendJSON(res, 200, { price: null });
    }
  }

  if (pathname === '/api/steam-appdetails' && method === 'GET') {
    const appid = String(searchParams.get('appid') || '').replace(/\D/g, '').slice(0, 12);
    if (!appid) return sendJSON(res, 400, { error: '缺少 appid' });
    try {
      const raw = steamFetch('https://store.steampowered.com/api/appdetails?appids=' + appid + '&l=english&cc=us');
      const j = JSON.parse(raw);
      const data = j && j[appid] && j[appid].data;
      const txt = String(data && data.release_date && data.release_date.date || '');
      const months = { Jan:'01', Feb:'02', Mar:'03', Apr:'04', May:'05', Jun:'06', Jul:'07', Aug:'08', Sep:'09', Oct:'10', Nov:'11', Dec:'12' };
      let m = /^(\d{1,2}) ([A-Za-z]{3}),? (\d{4})$/.exec(txt);
      let releaseDate = m ? m[3] + '-' + (months[m[2]] || '01') + '-' + String(m[1]).padStart(2, '0') : '';
      if (!releaseDate) { m = /^([A-Za-z]{3}) (\d{1,2}), (\d{4})$/.exec(txt); if (m) releaseDate = m[3] + '-' + (months[m[1]] || '01') + '-' + String(m[2]).padStart(2, '0'); }
      return sendJSON(res, 200, { releaseDate, comingSoon: !!(data && data.release_date && data.release_date.coming_soon) });
    } catch (err) {
      return sendJSON(res, 502, { error: 'Steam 详情获取失败' });
    }
  }

  if (pathname === '/api/steam-appid' && method === 'GET') {
    const name = String(searchParams.get('name') || '').trim().slice(0, 100);
    if (!name) return sendJSON(res, 200, { appid: '' });
    const norm = (v) => String(v || '').toLowerCase().replace(/[™®]/g, '').replace(/[\s:：\-–—_・.,!?'"()（）【】\[\]]+/g, '');
    const qn = norm(name);
    try {
      const raw = steamFetch('https://store.steampowered.com/api/storesearch/?term=' + encodeURIComponent(name) + '&l=schinese&cc=cn');
      const items = (JSON.parse(raw) || {}).items || [];
      for (const it of items.slice(0, 8)) {
        const id = String(it.id || '');
        if (!id) continue;
        const nameHit = norm(it.name) === qn;
        if (!nameHit) {
          const dRaw = steamFetch('https://store.steampowered.com/api/appdetails?appids=' + id + '&l=english&cc=cn&filters=basic');
          const d = JSON.parse(dRaw)[id] && JSON.parse(dRaw)[id].data;
          if (!d || d.type === 'demo' || norm(d.name) !== qn) continue;
          return sendJSON(res, 200, { appid: id });
        }
        const dRaw = steamFetch('https://store.steampowered.com/api/appdetails?appids=' + id + '&l=schinese&cc=cn&filters=basic');
        const d = JSON.parse(dRaw)[id] && JSON.parse(dRaw)[id].data;
        if (d && d.type !== 'demo') return sendJSON(res, 200, { appid: id });
      }
      /* 模糊兜底：简称只有一条包含匹配时也接受（会再校验非 demo） */
      const fuzzy = [];
      for (const it of items.slice(0, 8)) {
        const id = String(it.id || '');
        const nn = norm(it.name);
        if (!id || !nn) continue;
        if (nn.includes(qn) || qn.includes(nn)) fuzzy.push(id);
      }
      const uniqFuzzy = [...new Set(fuzzy)].sort((a, b) => a.length - b.length);
      const fuzzyId = uniqFuzzy.length ? (items.find((it) => String(it.id) === uniqFuzzy[0]) ? uniqFuzzy[0] : '') : '';
      if (fuzzyId) {
        const id = fuzzyId;
        const dRaw = steamFetch('https://store.steampowered.com/api/appdetails?appids=' + id + '&l=schinese&cc=cn&filters=basic');
        const d = JSON.parse(dRaw)[id] && JSON.parse(dRaw)[id].data;
        if (d && d.type !== 'demo') return sendJSON(res, 200, { appid: id, fuzzy: true });
      }
      return sendJSON(res, 200, { appid: '' });
    } catch (err) {
      return sendJSON(res, 200, { appid: '' });
    }
  }

  if (pathname === '/api/steam-search' && method === 'GET') {
    const q = String(searchParams.get('q') || '').trim().slice(0, 100);
    if (!q) return sendJSON(res, 200, { results: [] });
    try {
      const raw = steamFetch('https://store.steampowered.com/api/storesearch/?term=' + encodeURIComponent(q) + '&l=english&cc=us');
      const data = JSON.parse(raw);
      let results = (Array.isArray(data.items) ? data.items : []).slice(0, 24).map((x) => ({
        id: String(x.id), name: String(x.name || '').replace(/™|®/g, '').trim(),
        cover: String(x.tiny_image || '').replace(/^http:/, 'https:'),
        url: 'https://store.steampowered.com/app/' + x.id + '/',
      })).filter((x) => x.id && x.name);
      if (!results.length) {
        const html = steamFetch('https://store.steampowered.com/search/results/?query&start=0&count=24&term=' + encodeURIComponent(q) + '&l=schinese&cc=cn');
        const seen = new Set();
        const re = /<a href="(https:\/\/store\.steampowered\.com\/app\/(\d+)[^"]*)"[^>]*data-ds-appid="(\d+)"[^>]*>([\s\S]*?)<\/a>/g;
        let m;
        while ((m = re.exec(html)) && results.length < 24) {
          const appid = m[3];
          if (seen.has(appid)) continue;
          const body = m[4];
          const title = (body.match(/<span class="title">([^<]+)/) || [])[1];
          if (!title) continue;
          seen.add(appid);
          const img = (body.match(/<img[^>]+src="([^"]+)"/) || [])[1] || ('https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/' + appid + '/capsule_231x87.jpg');
          results.push({ id: appid, name: title.replace(/™|®/g, '').trim(), cover: String(img).replace(/^http:/, 'https:'), url: 'https://store.steampowered.com/app/' + appid + '/' });
        }
      }
      return sendJSON(res, 200, { results });
    } catch (err) {
      return sendJSON(res, 502, { error: 'Steam 搜索失败' });
    }
  }

  if (pathname === '/api/dlc-search' && method === 'GET') {
    const q = String(searchParams.get('q') || '').trim().slice(0, 80);
    const appid = String(searchParams.get('appid') || '').replace(/\D/g, '').slice(0, 12);
    const ns = searchParams.get('ns') === '1';
    const parentName = String(searchParams.get('p') || '').trim();
    const normName = (v) => String(v || '').toLowerCase().replace(/[\s:：\-–—_・.,!?'"()（）【】\[\]]+/g, '');
    if (!q && !appid) return sendJSON(res, 200, { results: [] });
    try {
      const clean = (name) => String(name || '').replace(/™|®/g, '').trim();
      if (searchParams.get('hhy') === '1') {
        /* 小黑盒简中库搜索（可命中 DLC），结果带封面；pc 条目可拿到 steam_appid */
        try {
          const out = await new Promise((resolve, reject) => {
            execFile('/root/.local/bin/xiaoheihe-cli', ['-f', 'json', 'search', q, '--type', 'game'], { timeout: 20000, maxBuffer: 8 * 1024 * 1024 }, (err, stdout) => err ? reject(err) : resolve(String(stdout || '')));
          });
          const data = JSON.parse(out);
          const games = (((data || {}).data || {}).result || {}).games || [];
          const ns = searchParams.get('platform') === 'ns';
          const results = games
            .filter((g) => g && (g.type === 'dlc' || g.game_type === 'dlc'))
            .filter((g) => {
              const plats = (g.platforms || []).map((x) => String(x).toLowerCase());
              return ns ? (plats.includes('switch') || g.game_type === 'console') : (plats.includes('steam') || g.game_type === 'pc');
            })
            .map((g) => ({
              id: String(g.steam_appid || g.appid || ''),
              name: String(g.name || '').trim(),
              cover: String(g.image || g.background || ''),
              english: '',
              url: g.steam_appid && Number(g.steam_appid) < 900000000 ? 'https://store.steampowered.com/app/' + g.steam_appid + '/' : '',
              platform: ns ? 'NS' : 'Steam',
              source: 'heybox',
            }))
            .filter((x) => x.id && x.name)
            .slice(0, 24);
          /* 有真实 Steam appid 的条目补英文名（小黑盒简中 → Steam 英文名） */
          const enrich = results.filter((r) => /^\d+$/.test(r.id) && Number(r.id) < 900000000).slice(0, 8);
          await Promise.all(enrich.map(async (r) => {
            try {
              const one = JSON.parse(await steamFetchAsync('https://store.steampowered.com/api/appdetails?appids=' + r.id + '&l=english&filters=basic'));
              const d = one[r.id] && one[r.id].data;
              if (d) {
                if (d.name) r.english = clean(d.name);
                if (d.header_image) r.cover = String(d.header_image).replace(/^http:/, 'https:');
                r.owner = clean((d.fullgame && d.fullgame.name) || '');
                r.match = parentName && r.owner ? nameMatches(r.owner, parentName) : null;
              }
            } catch { /* 单条失败忽略 */ }
          }));
          return sendJSON(res, 200, { results });
        } catch (err) {
          return sendJSON(res, 200, { results: [] });
        }
      }

      if (ns) {
        /* NS：优先港服（searchshim 找 ec.nintendo.com/HK/zh/aocs 页面，中文标题），没有再回退日服 */
        const hkCache = nsHkCache.get(q);
        if (hkCache && Date.now() - hkCache.at < 10 * 60 * 1000) return sendJSON(res, 200, { results: hkCache.results });
        let results = [];
        try {
          const shim = String(process.env.CV_SEARCH_SHIM || 'http://127.0.0.1:8899/search');
          const url = shim + '?format=json&q=' + encodeURIComponent('site:ec.nintendo.com/HK/zh/aocs ' + toHkTraditional(q) + (/dlc/i.test(q) ? '' : ' DLC'));
          const raw = await new Promise((resolve, reject) => {
            execFile('/usr/bin/curl', ['-s', '--compressed', '-m', '20', url], { maxBuffer: 8 * 1024 * 1024 }, (err, stdout) => err ? reject(err) : resolve(String(stdout || '')));
          });
          const data = JSON.parse(raw);
          const allItems = [...(Array.isArray(data && data.results) ? data.results : [])];
          if (parentName) {
            try {
              const term2 = 'site:ec.nintendo.com/HK/zh/aocs ' + toHkTraditional(parentName) + ' 新增內容 擴充票 DLC';
              const raw2 = await new Promise((resolve, reject) => {
                execFile('/usr/bin/curl', ['-s', '--compressed', '-m', '20', shim + '?format=json&q=' + encodeURIComponent(term2)], { maxBuffer: 8 * 1024 * 1024 }, (err, stdout) => err ? reject(err) : resolve(String(stdout || '')));
              });
              const d2 = JSON.parse(raw2);
              if (d2 && Array.isArray(d2.results)) allItems.push(...d2.results);
            } catch { /* 忽略 */ }
          }
          const seen = new Set();
          for (const it of allItems) {
            const m = String(it.url || '').match(/\/aocs\/(\d+)/);
            if (!m) continue;
            const id = m[1];
            if (seen.has(id)) continue;
            const name = String(it.title || '').split('｜')[0].trim();
            if (!name) continue;
            seen.add(id);
            const owner = ((String(it.content || '').match(/須有「([^」]+)」/) || [])[1] || '').trim();
            const match = parentName && owner ? nameMatches(owner, parentName) : null;
            results.push({ id, name, cover: '', owner, match, url: 'https://ec.nintendo.com/HK/zh/aocs/' + id + '/', platform: 'NS' });
          }
        } catch { /* 走日服回退 */ }
        if (!results.length) {
          try {
            const raw = await steamFetchAsync('https://search.nintendo.jp/nintendo_soft/search.json?opt_ss=1&q=' + encodeURIComponent(q) + '&limit=40');
            const data = JSON.parse(raw);
            const items = (data && data.result && Array.isArray(data.result.items)) ? data.result.items : [];
            results = items
              .filter((it) => it && String(it.sform) === 'DLC' && it.title)
              .map((it) => {
                const id = String(it.nsuid || it.id || '');
                return { id, name: clean(it.title), cover: '', url: 'https://store-jp.nintendo.com/list/software/' + id + '.html', platform: 'NS' };
              })
              .filter((x) => x.id && x.name);
          } catch { results = []; }
        }
        nsHkCache.set(q, { at: Date.now(), results });
        return sendJSON(res, 200, { results });
      }
      if (appid) {
        /* 本体是 Steam 游戏：先列出它的 dlc appid，再逐个取详情（Steam 批量接口已不可用） */
        const raw = steamFetch('https://store.steampowered.com/api/appdetails?appids=' + appid + '&l=schinese&cc=cn&filters=basic');
        const data = JSON.parse(raw)[appid] && JSON.parse(raw)[appid].data;
        const ids = (data && Array.isArray(data.dlc) ? data.dlc : []).map(String).slice(0, 24);
        const results = await Promise.all(ids.map(async (id) => {
          try {
            const one = JSON.parse(await steamFetchAsync('https://store.steampowered.com/api/appdetails?appids=' + id + '&l=schinese&cc=cn&filters=basic'));
            const d = one[id] && one[id].data;
            if (!d || d.type !== 'dlc') return null;
            const name = clean(d.name);
            const owner = clean((d.fullgame && d.fullgame.name) || '');
            const match = d.fullgame && d.fullgame.appid ? Number(d.fullgame.appid) === Number(appid) : null;
            if (!name) return null;
            if (q && !name.toLowerCase().includes(q.toLowerCase())) return null;
            return { id, name, owner, match, cover: String(d.header_image || '').replace(/^http:/, 'https:'), url: 'https://store.steampowered.com/app/' + id + '/' };
          } catch { return null; }
        }));
        return sendJSON(res, 200, { results: results.filter(Boolean) });
      }
      /* 关键词搜索：Steam 商店搜索 category1=21（DLC） */
      const html = steamFetch('https://store.steampowered.com/search/results/?query&start=0&count=24&term=' + encodeURIComponent(q) + '&category1=21&l=schinese&cc=cn');
      const results = [];
      const seen = new Set();
      const re = /<a href="(https:\/\/store\.steampowered\.com\/app\/(\d+)[^"]*)"[^>]*data-ds-appid="(\d+)"[^>]*>([\s\S]*?)<\/a>/g;
      let m;
      while ((m = re.exec(html)) && results.length < 24) {
        const id = m[3];
        if (seen.has(id)) continue;
        const body = m[4];
        const title = (body.match(/<span class="title">([^<]+)/) || [])[1];
        if (!title) continue;
        seen.add(id);
        const img = (body.match(/<img[^>]+src="([^"]+)"/) || [])[1] || ('https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/' + id + '/header.jpg');
        results.push({ id, name: clean(title), cover: String(img).replace(/^http:/, 'https:'), url: 'https://store.steampowered.com/app/' + id + '/' });
      }
      const verify = results.slice(0, 8);
      await Promise.all(verify.map(async (r) => {
        try {
          const one = JSON.parse(await steamFetchAsync('https://store.steampowered.com/api/appdetails?appids=' + r.id + '&l=schinese&filters=basic'));
          const d = one[r.id] && one[r.id].data;
          if (!d) return;
          r.owner = clean((d.fullgame && d.fullgame.name) || '');
          r.match = parentName && r.owner ? nameMatches(r.owner, parentName) : null;
          if (d.type !== 'dlc') r.match = false;
        } catch { /* 忽略 */ }
      }));
      results.sort((a, b) => (b.match === true) - (a.match === true));
      return sendJSON(res, 200, { results });
    } catch (err) {
      return sendJSON(res, 502, { error: 'DLC 搜索失败' });
    }
  }

  if (pathname === '/api/ns-catalog' && method === 'GET') {
    try { return sendJSON(res, 200, refreshNsLive()); } catch (err) { return sendJSON(res, 500, { error: err.message || 'NS 目录加载失败' }); }
  }

  if (pathname === '/api/calendar/refresh' && (method === 'POST' || method === 'GET')) {
    try {
      const ok = await refreshOfficialCalendar(true);
      const data = readOfficialCalendar();
      return sendJSON(res, ok ? 200 : 502, { ok, at: Number(data && data.at) || 0 });
    } catch (err) {
      return sendJSON(res, 502, { ok: false, error: err.message || '刷新失败' });
    }
  }

  if (pathname === '/api/calendar' && method === 'GET') {
    try {
      const official = readOfficialCalendar();
      const nintendo = official?.nintendo?.length ? official.nintendo : nsCalendarEvents();
      const raw = [...nintendo, ...((official?.steam?.length ? official.steam : loadSteamEvents()))];
      const map = new Map();
      for (const e of raw) {
        const key = e.platform + '|' + String(e.title || '').toLowerCase() + '|' + e.date;
        if (!map.has(key)) map.set(key, e);
      }
      const events = [...map.values()];
      events.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
      return sendJSON(res, 200, { events });
    } catch (err) {
      return sendJSON(res, 500, { error: err.message || '日历数据加载失败' });
    }
  }

  if (pathname === '/api/expenses/merge' && method === 'POST') {
    try {
      const body = JSON.parse((await readBody(req, 4 * 1024 * 1024)).toString('utf8') || '{}');
      const asList = (v) => (Array.isArray(v) ? v : []);
      const indexBy = (arr) => {
        const map = new Map();
        for (const x of arr) if (x && typeof x === 'object' && x.id) map.set(String(x.id), x);
        return map;
      };
      const baseMap = indexBy(asList(body.base));
      const offMap = indexBy(asList(body.offline));
      const serverList = readExpenses();
      const serverMap = indexBy(serverList);
      const tombstones = readExpenseTombstones();
      const localDeleted = {};
      if (body.deleted && typeof body.deleted === 'object' && !Array.isArray(body.deleted)) {
        for (const id of Object.keys(body.deleted)) {
          const t = Date.parse(String(body.deleted[id] || ''));
          if (EXP_ID_RE.test(id) && Number.isFinite(t)) localDeleted[id] = new Date(t).toISOString();
        }
      }
      const ids = new Set([
        ...baseMap.keys(), ...offMap.keys(), ...serverMap.keys(),
        ...Object.keys(tombstones), ...Object.keys(localDeleted),
      ]);
      const stats = { added: 0, updated: 0, deleted: 0, conflicts: 0, keptServer: 0 };
      const newConflicts = [];
      const out = [];
      for (const id of ids) {
        const b = baseMap.get(id);
        const o = offMap.get(id);
        const s = serverMap.get(id);
        const sDel = tombstones[id];
        let localEvt = null;
        if (o) {
          const changed = !b || expenseSig(o) !== expenseSig(b);
          if (changed) localEvt = { state: coerceExpenseItem(o, b), time: expenseTime(o) || Date.now(), kind: b ? 'update' : 'add' };
        }
        if (localDeleted[id]) {
          const t = Date.parse(localDeleted[id]) || Date.now();
          if (!localEvt || t > localEvt.time) localEvt = { state: null, time: t, kind: 'delete' };
        }
        let serverEvt = null;
        if (b) {
          if (s && expenseSig(s) !== expenseSig(b)) serverEvt = { state: s, time: expenseTime(s), kind: 'update' };
          if (!s && sDel) serverEvt = { state: null, time: Date.parse(sDel) || 0, kind: 'delete' };
        }
        if (s && sDel) delete tombstones[id]; /* 已被重新创建的记录，墓碑作废 */
        const apply = (evt) => {
          if (evt.state) {
            out.push(evt.state);
            delete tombstones[id];
          } else {
            tombstones[id] = new Date(evt.time || Date.now()).toISOString();
          }
        };
        if (!b) {
          if (s) {
            out.push(s);
            if (localEvt) {
              stats.conflicts++;
              newConflicts.push({ id, at: new Date().toISOString(), winner: 'server', localTime: new Date(localEvt.time).toISOString(), serverTime: new Date(expenseTime(s)).toISOString(), local: localEvt.state, server: s, title: (s.title || (localEvt.state && localEvt.state.title) || '') });
            }
          } else if (localEvt && localEvt.state) {
            const deletedAt = sDel ? (Date.parse(sDel) || 0) : 0;
            if (deletedAt && deletedAt >= localEvt.time) {
              tombstones[id] = sDel; /* 服务器上的删除更晚，离线旧副本不复活 */
            } else {
              apply(localEvt);
              stats.added++;
            }
          }
          continue;
        }
        if (localEvt && serverEvt) {
          const winner = serverEvt.time >= localEvt.time ? 'server' : 'local';
          apply(winner === 'local' ? localEvt : serverEvt);
          stats.conflicts++;
          if (winner === 'server') stats.keptServer++;
          else if (localEvt.kind === 'add') stats.added++;
          else if (localEvt.kind === 'update') stats.updated++;
          else if (localEvt.kind === 'delete') stats.deleted++;
          newConflicts.push({
            id, at: new Date().toISOString(), winner,
            localTime: new Date(localEvt.time).toISOString(),
            serverTime: new Date(serverEvt.time).toISOString(),
            local: localEvt.state, server: serverEvt.state,
            title: ((localEvt.state || serverEvt.state) || {}).title || '',
          });
        } else if (localEvt) {
          apply(localEvt);
          if (localEvt.kind === 'add') stats.added++;
          else if (localEvt.kind === 'update') stats.updated++;
          else if (localEvt.kind === 'delete') stats.deleted++;
        } else if (serverEvt) {
          apply(serverEvt); /* 服务器有变化，保留服务器状态 */
        } else if (s) {
          out.push(s);
        }
      }
      const seen = new Set();
      const finalList = out.filter((x) => (seen.has(x.id) ? false : (seen.add(x.id), true)));
      finalList.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      writeExpenses(finalList);
      writeExpenseTombstones(tombstones);
      const touched = new Set(newConflicts.map((c) => c.id));
      const mergedConflicts = readExpenseConflicts().filter((c) => !touched.has(c.id)).concat(newConflicts);
      writeExpenseConflicts(mergedConflicts);
      return sendJSON(res, 200, { ok: true, expenses: finalList, stats, conflicts: readExpenseConflicts() });
    } catch (err) {
      return sendJSON(res, err.status || 400, { error: err.message || '消费记录合并失败', code: err.code });
    }
  }

  if (pathname === '/api/expenses/conflicts' && method === 'GET') {
    return sendJSON(res, 200, { conflicts: readExpenseConflicts() });
  }

  if (pathname === '/api/expenses/conflicts/resolve' && method === 'POST') {
    try {
      const body = JSON.parse((await readBody(req, 64 * 1024)).toString('utf8') || '{}');
      const id = String(body.id || '');
      const keep = body.keep === 'local' ? 'local' : 'server';
      const conflicts = readExpenseConflicts();
      const idx = conflicts.findIndex((c) => c.id === id);
      if (idx < 0) return sendJSON(res, 404, { error: '冲突记录不存在或已处理' });
      const c = conflicts[idx];
      const chosen = keep === 'local' ? c.local : c.server;
      const list = readExpenses();
      const at = new Date().toISOString();
      const tombstones = readExpenseTombstones();
      if (chosen) {
        const item = coerceExpenseItem(Object.assign({}, chosen, { updatedAt: at }), chosen);
        const liveIdx = list.findIndex((x) => x.id === id);
        if (liveIdx >= 0) list[liveIdx] = item; else list.push(item);
        delete tombstones[id];
      } else {
        const liveIdx = list.findIndex((x) => x.id === id);
        if (liveIdx >= 0) list.splice(liveIdx, 1);
        tombstones[id] = at;
      }
      writeExpenses(list);
      writeExpenseTombstones(tombstones);
      conflicts.splice(idx, 1);
      writeExpenseConflicts(conflicts);
      return sendJSON(res, 200, { ok: true, expense: chosen || null, conflicts: readExpenseConflicts() });
    } catch (err) {
      return sendJSON(res, err.status || 400, { error: err.message || '冲突处理失败', code: err.code });
    }
  }

  if (pathname === '/api/expenses') {
    try {
      if (method === 'GET') {
        const expenses = readExpenses().sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
        return sendJSON(res, 200, { expenses });
      }
      if (method === 'POST') {
        const body = JSON.parse((await readBody(req, 256 * 1024)).toString('utf8') || '{}');
        const title = String(body.title || '').trim().slice(0, 120);
        const amount = Math.max(0, Math.round(Number(body.amount || 0) * 100) / 100);
        if (!title) return sendJSON(res, 400, { error: '名称不能为空' });
        if (!Number.isFinite(amount) || amount <= 0) return sendJSON(res, 400, { error: '金额需大于 0' });
        const rawImages = Array.isArray(body.noteImages) ? body.noteImages : (body.noteImage ? [body.noteImage] : []);
        const noteImages = rawImages.map((s) => String(s || '')).filter((s) => /^\/uploads\/[A-Za-z0-9._-]+$/.test(s)).slice(0, 9);
        const createdAt = new Date().toISOString();
        const item = {
          id: crypto.randomUUID(),
          date: /^\d{4}-\d{2}-\d{2}$/.test(String(body.date || '')) ? body.date : (()=>{const n=new Date();return new Date(n.getTime()-n.getTimezoneOffset()*60000).toISOString().slice(0,10)})(),
          kind: ['购买', '充值', '其他'].includes(body.kind) ? body.kind : '购买',
          platform: String(body.platform || '').trim().slice(0, 40),
          title,
          amount,
          currency: String(body.currency || 'CNY').trim().slice(0, 8).toUpperCase() || 'CNY',
          note: String(body.note || '').trim().slice(0, 300),
          noteImages,
          noteImage: noteImages[0] || '',
          createdAt,
          updatedAt: createdAt,
        };
        const list = readExpenses(); list.push(item); writeExpenses(list);
        return sendJSON(res, 201, { expense: item });
      }
      if (method === 'PUT' || method === 'PATCH') {
        const id = searchParams.get('id') || '';
        const body = JSON.parse((await readBody(req, 256 * 1024)).toString('utf8') || '{}');
        const list = readExpenses();
        const idx = list.findIndex((x) => x.id === id);
        if (idx < 0) return sendJSON(res, 404, { error: '记录不存在' });
        const cur = list[idx];
        const title = String(body.title ?? cur.title ?? '').trim().slice(0, 120);
        const amount = Math.max(0, Math.round(Number(body.amount ?? cur.amount ?? 0) * 100) / 100);
        if (!title) return sendJSON(res, 400, { error: '名称不能为空' });
        if (!Number.isFinite(amount) || amount <= 0) return sendJSON(res, 400, { error: '金额需大于 0' });
        const rawImages = body.noteImages !== undefined
          ? (Array.isArray(body.noteImages) ? body.noteImages : [])
          : (body.noteImage !== undefined ? (body.noteImage ? [body.noteImage] : []) : (Array.isArray(cur.noteImages) ? cur.noteImages : [cur.noteImage].filter(Boolean)));
        const noteImages = rawImages.map((s) => String(s || '')).filter((s) => /^\/uploads\/[A-Za-z0-9._-]+$/.test(s)).slice(0, 9);
        const next = {
          ...cur,
          date: /^\d{4}-\d{2}-\d{2}$/.test(String(body.date || '')) ? body.date : cur.date,
          kind: ['购买', '充值', '其他'].includes(body.kind) ? body.kind : cur.kind,
          platform: String(body.platform ?? cur.platform ?? '').trim().slice(0, 40),
          title,
          amount,
          currency: String(body.currency ?? cur.currency ?? 'CNY').trim().slice(0, 8).toUpperCase() || 'CNY',
          note: String(body.note ?? cur.note ?? '').trim().slice(0, 300),
          noteImages,
          noteImage: noteImages[0] || '',
          updatedAt: new Date().toISOString(),
        };
        list[idx] = next; writeExpenses(list);
        const tombstones = readExpenseTombstones();
        if (tombstones[id]) { delete tombstones[id]; writeExpenseTombstones(tombstones); }
        return sendJSON(res, 200, { expense: next });
      }
      if (method === 'DELETE') {
        const id = searchParams.get('id') || '';
        const list = readExpenses();
        const next = list.filter((x) => x.id !== id);
        if (next.length === list.length) return sendJSON(res, 404, { error: '记录不存在' });
        writeExpenses(next);
        const tombstones = readExpenseTombstones();
        tombstones[id] = new Date().toISOString();
        writeExpenseTombstones(tombstones);
        /* 已删除的记录不再挂待处理冲突 */
        const conflicts = readExpenseConflicts().filter((c) => c.id !== id);
        writeExpenseConflicts(conflicts);
        return sendJSON(res, 200, { ok: true, deletedAt: tombstones[id] });
      }
      return sendJSON(res, 405, { error: 'method not allowed' });
    } catch (err) {
      return sendJSON(res, 400, { error: err.message || '消费记录操作失败' });
    }
  }

  if (pathname === '/api/items' && method === 'GET') {
    const items = store.listItems({
      type: searchParams.get('type'),
      platform: searchParams.get('platform'),
      tag: searchParams.get('tag'),
      q: (searchParams.get('q') || '').slice(0, 100),
      sort: searchParams.get('sort'),
    });
    return sendJSON(res, 200, { items });
  }

  if (pathname === '/api/items' && method === 'POST') {
    const input = JSON.parse((await readBody(req)).toString('utf8') || '{}');
    const item = store.createItem(input);
    return sendJSON(res, 201, { item });
  }

  if (pathname === '/api/stats' && method === 'GET') {
    return sendJSON(res, 200, { stats: store.stats() });
  }

  if (pathname === '/api/tags' && method === 'GET') {
    const tags = new Set();
    for (const item of store.load().items) for (const t of item.tags || []) tags.add(t);
    return sendJSON(res, 200, { tags: [...tags].sort() });
  }

  const itemMatch = /^\/api\/items\/([\w-]{8,64})$/.exec(pathname);
  if (itemMatch) {
    const id = itemMatch[1];
    if (method === 'GET') {
      const item = store.load().items.find((i) => i.id === id);
      return item ? sendJSON(res, 200, { item }) : sendJSON(res, 404, { error: '条目不存在' });
    }
    if (method === 'PATCH' || method === 'PUT') {
      const input = JSON.parse((await readBody(req)).toString('utf8') || '{}');
      return sendJSON(res, 200, { item: store.updateItem(id, input) });
    }
    if (method === 'DELETE') {
      return sendJSON(res, 200, { item: store.deleteItem(id) });
    }
  }

  if (pathname === '/api/upload' && method === 'POST') return handleUpload(req, res);

  if (pathname === '/api/export' && method === 'GET') {
    return sendJSON(res, 200, {
      app: 'cartridge-vault',
      version: store.load().version || 1,
      exportedAt: new Date().toISOString(),
      items: store.load().items,
    }, {
      'Content-Disposition': `attachment; filename="cartridge-vault-${new Date().toISOString().slice(0, 10)}.json"`,
    });
  }

  if (pathname === '/api/import' && method === 'POST') {
    const payload = JSON.parse((await readBody(req)).toString('utf8') || '{}');
    const count = store.replaceAll(payload);
    return sendJSON(res, 200, { ok: true, count });
  }

  return sendJSON(res, 404, { error: '接口不存在' });
}

refreshOfficialCalendar();
setInterval(refreshOfficialCalendar, 6 * 60 * 60 * 1000).unref();
const server = http.createServer(async (req, res) => {
  const startedAt = Date.now();
  const route = String(req.url || '/').split('?')[0];
  if (route === '/' || route.startsWith('/api/')) {
    const ip = clientIp(req);
    const ua = String(req.headers['user-agent'] || '').slice(0, 60);
    res.on('finish', () => {
      console.log(`[access] ${new Date().toISOString()} ${ip} ${req.method} ${route} ${res.statusCode} ${Date.now() - startedAt}ms ${ua}`);
    });
  }
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { Allow: 'GET,POST,PATCH,PUT,DELETE,OPTIONS' });
      return res.end();
    }
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    if (url.pathname.startsWith('/uploads/')) return serveUpload(req, res, url.pathname.slice('/uploads/'.length));
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendJSON(res, 405, { error: '方法不允许' });
    return await serveStatic(req, res, url.pathname);
  } catch (err) {
    const status = err.status || (err instanceof SyntaxError ? 400 : 500);
    console.error('[server]', status, err.message);
    if (err instanceof SyntaxError) err.message = '请求内容不是合法的 JSON';
    if (!res.headersSent) sendJSON(res, status, { error: status < 500 ? err.message : '服务器内部错误' });
    else res.end();
  }
});

// 大文件上传超时放宽
server.requestTimeout = 10 * 60 * 1000;
server.headersTimeout = 30 * 1000;

server.listen(PORT, HOST, () => {
  store.load();
  console.log(`[cartridge-vault] http://${HOST}:${PORT}`);
  console.log(`[cartridge-vault] 数据目录 ${store.DATA_DIR}`);
  console.log(`[cartridge-vault] 登录密码${auth.enabled() ? '：已启用' : '：未设置（CV_PASSWORD），当前为开放模式，建议尽快设置'}`);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    console.log(`\n[cartridge-vault] 收到 ${sig}，退出`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000);
  });
}
