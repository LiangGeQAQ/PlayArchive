'use strict';

/**
 * 只读 MCP 服务：把卡带匣的项目文档 + 项目相关记忆暴露给 IDE 里的 Agent。
 *
 * 设计红线：
 *  - 只读，不提供任何写文件/执行命令的工具
 *  - 只能访问白名单目录，路径穿越一律拒绝
 *  - 记忆检索只返回「项目相关」且不含私人信息的片段
 *  - 必须带 token
 */

const http = require('node:http');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const PORT = Number(process.env.MCP_PORT || 8790);
const HOST = process.env.MCP_HOST || '0.0.0.0';
const TOKEN = process.env.MCP_TOKEN || '';
const WORKSPACE = process.env.MCP_WORKSPACE || '/root/.openclaw/workspace';

const ROOTS = (process.env.MCP_ROOTS ||
  '/volume2/SATA2/cartridge-vault,/volume2/SATA2/cartridge-vault-harmony')
  .split(',').map((p) => p.trim()).filter(Boolean);

const SESSION_ID = crypto.randomUUID();
const sseClients = new Map();
const MAX_FILE_BYTES = 512 * 1024;
const SKIP_DIRS = new Set(['.git', 'build', '.hvigor', 'oh_modules', 'node_modules', '.idea', '.preview', 'data', 'docs']);
const TEXT_EXT = new Set(['.md', '.js', '.json', '.json5', '.ts', '.ets', '.css', '.html', '.yml', '.yaml', '.sh', '.txt', '.conf', '.service', '.webmanifest', '.gitignore']);

/* ---------------- 工具函数 ---------------- */

function json(res, status, data, headers = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(body);
}

function authorized(req, url) {
  if (!TOKEN) return false;
  const header = req.headers.authorization || '';
  const bearer = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const query = url.searchParams.get('token') || '';
  const a = Buffer.from(bearer || query);
  const b = Buffer.from(TOKEN);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function resolveInside(relPath) {
  const cleaned = String(relPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (cleaned.includes('\0')) throw new Error('无效路径');
  for (const root of ROOTS) {
    const candidate = path.normalize(path.join(root, cleaned));
    if (candidate === root || candidate.startsWith(root + path.sep)) {
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  throw new Error(`文件不在允许的目录里：${relPath}`);
}

function walk(dir, out, depth, maxDepth) {
  if (depth > maxDepth) return;
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const entry of entries) {
    if (entry.name.startsWith('.') && entry.name !== '.gitignore') continue;
    if (entry.isDirectory() && SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(full.replace(/\/$/, '') + '/');
      walk(full, out, depth + 1, maxDepth);
    } else if (entry.isFile()) {
      out.push(full);
    }
    if (out.length > 4000) return;
  }
}

function textFiles(maxDepth = 6) {
  const all = [];
  for (const root of ROOTS) walk(root, all, 0, maxDepth);
  return all.filter((f) => TEXT_EXT.has(path.extname(f).toLowerCase()) || path.basename(f) === '.gitignore');
}

function snippet(file, lineNo, lines, context = 2) {
  const from = Math.max(0, lineNo - context - 1);
  const to = Math.min(lines.length, lineNo + context);
  const body = lines.slice(from, to).map((l, i) => `${from + i + 1}: ${l}`).join('\n');
  return `### ${file}:${lineNo}\n${body}`;
}

function searchProject(query, limit = 12) {
  const needle = String(query || '').trim();
  if (needle.length < 2) throw new Error('关键词至少 2 个字符');
  const re = new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const hits = [];
  for (const file of textFiles()) {
    let stat;
    try { stat = fs.statSync(file); } catch { continue; }
    if (stat.size > MAX_FILE_BYTES) continue;
    const text = fs.readFileSync(file, 'utf8');
    if (!re.test(text)) continue;
    const lines = text.split('\n');
    for (let i = 0; i < lines.length && hits.length < limit; i++) {
      if (re.test(lines[i])) hits.push(snippet(file, i + 1, lines));
    }
    if (hits.length >= limit) break;
  }
  return hits.length ? hits.join('\n\n') : '没有找到匹配内容。';
}

/* 记忆：只放行项目相关、且不含私人信息的行 */
const PROJECT_RE = /卡带|cartridge|鸿蒙|harmony|deveco|arkts|switch/i;
const PRIVATE_RE = /小席|凉凉|微信|wechat|im\.wechat|密码|password|token|secret|手机号|身份证/i;

function searchMemory(query, limit = 10) {
  const needle = String(query || '').trim();
  if (needle.length < 2) throw new Error('关键词至少 2 个字符');
  const re = new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const files = [path.join(WORKSPACE, 'MEMORY.md')];
  const memDir = path.join(WORKSPACE, 'memory');
  try {
    for (const f of fs.readdirSync(memDir)) if (f.endsWith('.md')) files.push(path.join(memDir, f));
  } catch { /* ignore */ }

  const hits = [];
  for (const file of files) {
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch { continue; }
    const lines = text.split('\n');
    for (let i = 0; i < lines.length && hits.length < limit; i++) {
      const line = lines[i];
      if (!PROJECT_RE.test(line)) continue;
      if (PRIVATE_RE.test(line)) continue;
      if (!re.test(line)) continue;
      hits.push(snippet(path.relative(WORKSPACE, file), i + 1, lines, 1));
    }
    if (hits.length >= limit) break;
  }
  return hits.length ? hits.join('\n\n') : '没有找到与项目相关的记忆。';
}

/* ---------------- 工具定义 ---------------- */

const TOOLS = [
  {
    name: 'project_doc',
    description: '读取卡带匣项目内的文档或源码文件（只读）。path 用相对路径，例如 harmony/AGENTS.md 或 public/app.js。',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: '相对仓库根目录的文件路径' },
        max_chars: { type: 'integer', minimum: 1000, maximum: 200000, description: '最多返回多少字符，默认 60000' },
      },
      required: ['path'],
    },
  },
  {
    name: 'project_tree',
    description: '列出卡带匣两个仓库的文件树（只读，自动跳过构建产物和依赖目录）。',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: '子目录相对路径，留空表示全部' },
        depth: { type: 'integer', minimum: 1, maximum: 8, description: '递归深度，默认 4' },
      },
    },
  },
  {
    name: 'project_search',
    description: '在卡带匣项目源码与文档里全文搜索（只读），返回文件名、行号和上下文。',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '搜索关键词' },
        limit: { type: 'integer', minimum: 1, maximum: 40, description: '最多返回多少处，默认 12' },
      },
      required: ['query'],
    },
  },
  {
    name: 'memory_search',
    description: '检索 Dora 关于卡带匣项目的长期记忆（只返回项目相关片段，已过滤私人信息）。',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '检索关键词，例如 部署 / 接口 / 鸿蒙 / 坑' },
        limit: { type: 'integer', minimum: 1, maximum: 30, description: '最多返回多少条，默认 10' },
      },
      required: ['query'],
    },
  },
];

function callTool(name, args = {}) {
  switch (name) {
    case 'project_doc': {
      const file = resolveInside(args.path);
      const stat = fs.statSync(file);
      if (!stat.isFile()) throw new Error('不是文件');
      const limit = Math.min(Number(args.max_chars) || 60000, 200000);
      const text = fs.readFileSync(file, 'utf8');
      return text.length > limit ? text.slice(0, limit) + `\n\n[已截断，共 ${text.length} 字符]` : text;
    }
    case 'project_tree': {
      const base = args.path ? resolveInside(args.path) : null;
      const depth = Math.min(Number(args.depth) || 4, 8);
      const out = [];
      const targets = base ? [base] : ROOTS;
      for (const target of targets) {
        out.push(`${target}/`);
        walk(target, out, 0, depth);
      }
      return out.slice(0, 800).join('\n') + (out.length > 800 ? '\n…（已截断）' : '');
    }
    case 'project_search':
      return searchProject(args.query, Math.min(Number(args.limit) || 12, 40));
    case 'memory_search':
      return searchMemory(args.query, Math.min(Number(args.limit) || 10, 30));
    default:
      throw new Error(`未知工具：${name}`);
  }
}

/* ---------------- MCP / HTTP ---------------- */

function handleRpc(message) {
  if (!message || message.jsonrpc !== '2.0' || !message.method) {
    return { jsonrpc: '2.0', id: message?.id ?? null, error: { code: -32600, message: '无效请求' } };
  }
  const { id, method, params } = message;
  const isNotification = id === undefined || id === null;

  if (method === 'initialize') {
    return {
      jsonrpc: '2.0', id,
      result: {
        protocolVersion: params?.protocolVersion || '2024-11-05',
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'cartridge-vault-memory', version: '1.0.0' },
        instructions: '只读工具。优先读 harmony/AGENTS.md，再查接口和坑。',
      },
    };
  }
  if (method === 'notifications/initialized' || method === 'notifications/cancelled') return null;
  if (method === 'ping') return { jsonrpc: '2.0', id, result: {} };
  if (method === 'tools/list') return { jsonrpc: '2.0', id, result: { tools: TOOLS } };
  if (method === 'tools/call') {
    try {
      const text = callTool(params?.name, params?.arguments || {});
      return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: String(text) }], isError: false } };
    } catch (err) {
      return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: err.message }], isError: true } };
    }
  }
  if (isNotification) return null;
  return { jsonrpc: '2.0', id, error: { code: -32601, message: `不支持的方法：${method}` } };
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > 1024 * 1024) { reject(new Error('请求体过大')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function sseWrite(client, payload) {
  client.res.write(`event: message\ndata: ${JSON.stringify(payload)}\n\n`);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname === '/health') {
      return json(res, 200, { ok: true, service: 'cartridge-vault-memory', tools: TOOLS.map((t) => t.name) });
    }

    if (url.pathname === '/sse') {
      if (req.method !== 'GET') return json(res, 405, { error: 'method not allowed' }, { Allow: 'GET' });
      if (!authorized(req, url)) return json(res, 401, { error: 'unauthorized' }, { 'WWW-Authenticate': 'Bearer' });
      const id = crypto.randomUUID();
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.write(`event: endpoint\ndata: /messages?sessionId=${id}&token=${encodeURIComponent(TOKEN)}\n\n`);
      const heartbeat = setInterval(() => { try { res.write(': ping\n\n'); } catch {} }, 25000);
      sseClients.set(id, { res, heartbeat });
      req.on('close', () => {
        clearInterval(heartbeat);
        sseClients.delete(id);
      });
      return;
    }

    if (url.pathname === '/messages') {
      if (req.method !== 'POST') return json(res, 405, { error: 'method not allowed' }, { Allow: 'POST' });
      if (!authorized(req, url)) return json(res, 401, { error: 'unauthorized' }, { 'WWW-Authenticate': 'Bearer' });
      const client = sseClients.get(url.searchParams.get('sessionId') || '');
      if (!client) return json(res, 404, { error: 'session not found' });
      let payload;
      try { payload = JSON.parse(await readBody(req)); } catch { return json(res, 400, { error: 'bad json' }); }
      res.writeHead(202);
      res.end();
      const result = Array.isArray(payload)
        ? payload.map(handleRpc).filter(Boolean)
        : handleRpc(payload);
      if (result) sseWrite(client, result);
      return;
    }

    const streamMode = url.pathname === '/stream';
    if (url.pathname !== '/mcp' && !streamMode) return json(res, 404, { error: 'not found' });

    if (!authorized(req, url)) {
      return json(res, 401, { error: 'unauthorized' }, { 'WWW-Authenticate': 'Bearer' });
    }

    if (req.method === 'GET') {
      // 不支持服务端推送流，明确告诉客户端走 POST
      return json(res, 405, { error: 'use POST /mcp' }, { Allow: 'POST' });
    }
    if (req.method !== 'POST') {
      return json(res, 405, { error: 'method not allowed' }, { Allow: 'POST' });
    }

    const raw = await readBody(req);
    let payload;
    try { payload = JSON.parse(raw); } catch { return json(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON 解析失败' } }); }

    if (Array.isArray(payload)) {
      const out = payload.map(handleRpc).filter(Boolean);
      if (!out.length) { res.writeHead(202); return res.end(); }
      return json(res, 200, out);
    }

    const result = handleRpc(payload);
    if (!result) { res.writeHead(202); return res.end(); }
    if (streamMode) {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'Mcp-Session-Id': SESSION_ID,
        Connection: 'keep-alive',
      });
      res.write(`event: message\ndata: ${JSON.stringify(result)}\n\n`);
      return res.end();
    }
    const headers = {};
    if (payload.id !== undefined && payload.id !== null) headers['Mcp-Session-Id'] = SESSION_ID;
    return json(res, 200, result, headers);
  } catch (err) {
    json(res, 500, { jsonrpc: '2.0', id: null, error: { code: -32603, message: err.message } });
  }
});

server.requestTimeout = 30 * 1000;
server.listen(PORT, HOST, () => {
  console.log(`[memory-mcp] http://${HOST}:${PORT}/mcp`);
  console.log(`[memory-mcp] 白名单目录: ${ROOTS.join(', ')}`);
  console.log(`[memory-mcp] token: ${TOKEN ? '已设置' : '未设置（拒绝所有请求）'}`);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => server.close(() => process.exit(0)));
}
