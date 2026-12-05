'use strict';
const http = require('node:http');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const store = require('./lib/store');
const auth = require('./lib/auth');
const { parseMultipart, boundaryOf } = require('./lib/multipart');

const PORT = Number(process.env.CV_PORT || 8787);
const HOST = process.env.CV_HOST || '0.0.0.0';
const PUBLIC_DIR = path.join(__dirname, 'public');
const UPLOAD_DIR = path.join(store.DATA_DIR, 'uploads');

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

function securityHeaders(extra = {}) {
  return {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
    'Referrer-Policy': 'same-origin',
    'Content-Security-Policy':
      "default-src 'self'; img-src 'self' https: data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; manifest-src 'self'; base-uri 'self'; form-action 'self'",
    ...extra,
  };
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
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': isShell ? 'no-cache' : 'public, max-age=3600',
      ...securityHeaders(),
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(filePath).pipe(res);
  } catch {
    sendJSON(res, 404, { error: '未找到' });
  }
}

async function serveUpload(req, res, name) {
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

  if (pathname === '/api/health') return sendJSON(res, 200, { ok: true, auth: auth.enabled, time: new Date().toISOString() });

  if (pathname === '/api/session' && method === 'GET') {
    return sendJSON(res, 200, { authRequired: auth.enabled, signedIn: Boolean(auth.sessionFromReq(req)) });
  }

  if (pathname === '/api/login' && method === 'POST') {
    if (!auth.enabled) return sendJSON(res, 200, { ok: true });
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
    const tmp = file + '.tmp';
    await fsp.mkdir(path.dirname(file), { recursive: true });
    await fsp.writeFile(tmp, JSON.stringify(parsed), 'utf8');
    await fsp.rename(tmp, file);
    return sendJSON(res, 200, { ok: true, count: parsed.length });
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

const server = http.createServer(async (req, res) => {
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
server.requestTimeout = 60 * 1000;
server.headersTimeout = 30 * 1000;

server.listen(PORT, HOST, () => {
  store.load();
  console.log(`[cartridge-vault] http://${HOST}:${PORT}`);
  console.log(`[cartridge-vault] 数据目录 ${store.DATA_DIR}`);
  console.log(`[cartridge-vault] 登录密码${auth.enabled ? '：已启用' : '：未设置（CV_PASSWORD），当前为开放模式，建议尽快设置'}`);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    console.log(`\n[cartridge-vault] 收到 ${sig}，退出`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000);
  });
}
