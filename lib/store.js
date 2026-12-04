'use strict';
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const DATA_DIR = process.env.CV_DATA_DIR || path.join(__dirname, '..', 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');

const EMPTY = { version: 1, items: [], meta: { createdAt: new Date().toISOString() } };

let db = null;
let saveQueue = Promise.resolve();
let lastBackupDay = null;

function ensureDir() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  fs.mkdirSync(path.join(DATA_DIR, 'uploads'), { recursive: true });
}

function load() {
  if (db) return db;
  ensureDir();
  try {
    db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  } catch (err) {
    if (err.code !== 'ENOENT') {
      // 损坏时先保留现场再重建，避免用户数据被静默覆盖
      const broken = DB_FILE + '.broken-' + Date.now();
      try { fs.copyFileSync(DB_FILE, broken); } catch { /* ignore */ }
      console.error('[store] db.json 无法解析，已备份到', broken);
    }
    db = structuredClone(EMPTY);
  }
  if (!Array.isArray(db.items)) db.items = [];
  return db;
}

function backupIfNeeded() {
  const day = new Date().toISOString().slice(0, 10);
  if (lastBackupDay === day) return;
  lastBackupDay = day;
  try {
    if (fs.existsSync(DB_FILE)) {
      fs.copyFileSync(DB_FILE, path.join(BACKUP_DIR, `db-${day}.json`));
      const files = fs.readdirSync(BACKUP_DIR).filter((f) => f.startsWith('db-')).sort();
      while (files.length > 14) fs.unlinkSync(path.join(BACKUP_DIR, files.shift()));
    }
  } catch (err) {
    console.error('[store] 备份失败', err.message);
  }
}

function save() {
  const snapshot = JSON.stringify(load(), null, 2);
  const tmp = DB_FILE + '.tmp';
  saveQueue = saveQueue.then(async () => {
    backupIfNeeded();
    await fsp.writeFile(tmp, snapshot, 'utf8');
    await fsp.rename(tmp, DB_FILE);
  }).catch((err) => console.error('[store] 写入失败', err.message));
  return saveQueue;
}

function listItems({ type, platform, q, tag, sort } = {}) {
  let items = load().items.slice();
  if (type === 'owned' || type === 'wish') items = items.filter((i) => i.type === type);
  if (platform) items = items.filter((i) => (i.platform || '') === platform);
  if (tag) items = items.filter((i) => Array.isArray(i.tags) && i.tags.includes(tag));
  if (q) {
    const needle = String(q).trim().toLowerCase();
    if (needle) {
      items = items.filter((i) =>
        [i.title, i.originalTitle, i.notes, i.region, ...(i.tags || [])]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(needle))
      );
    }
  }
  const sorters = {
    updated: (a, b) => b.updatedAt.localeCompare(a.updatedAt),
    created: (a, b) => b.createdAt.localeCompare(a.createdAt),
    title: (a, b) => a.title.localeCompare(b.title, 'zh-Hans-CN'),
    priceDesc: (a, b) => (Number(b.price) || 0) - (Number(a.price) || 0),
    priceAsc: (a, b) => (Number(a.price) || 0) - (Number(b.price) || 0),
    purchase: (a, b) => String(b.purchaseDate || '').localeCompare(String(a.purchaseDate || '')),
  };
  items.sort(sorters[sort] || sorters.updated);
  return items;
}

function stats() {
  const items = load().items;
  const owned = items.filter((i) => i.type === 'owned');
  const wish = items.filter((i) => i.type === 'wish');
  const sum = (arr) => arr.reduce((n, i) => n + (Number(i.price) || 0), 0);
  const cny = owned.filter((i) => (i.currency || 'CNY') === 'CNY');
  const platforms = {};
  for (const i of owned) platforms[i.platform || '未分类'] = (platforms[i.platform || '未分类'] || 0) + 1;
  return {
    owned: owned.length,
    wish: wish.length,
    total: items.length,
    ownedValue: Math.round(sum(cny) * 100) / 100,
    foreignOwned: owned.length - cny.length,
    wishValue: Math.round(sum(wish) * 100) / 100,
    platforms,
  };
}

function clean(input, prev) {
  const s = (v, max) => (v == null ? '' : String(v).trim().slice(0, max));
  const num = (v) => {
    if (v === '' || v == null) return null;
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
  };
  const now = new Date().toISOString();
  const item = {
    id: (prev && prev.id) || crypto.randomUUID(),
    title: s(input.title, 200),
    originalTitle: s(input.originalTitle, 200),
    type: input.type === 'wish' ? 'wish' : 'owned',
    platform: s(input.platform, 40) || 'Switch',
    region: s(input.region, 40),
    price: num(input.price),
    currency: s(input.currency, 8) || 'CNY',
    purchaseDate: /^\d{4}-\d{2}-\d{2}$/.test(input.purchaseDate || '') ? input.purchaseDate : '',
    condition: s(input.condition, 40),
    priority: input.priority ? Math.max(1, Math.min(5, Number(input.priority) || 1)) : null,
    rating: input.rating ? Math.max(1, Math.min(5, Number(input.rating) || 1)) : null,
    cover: s(input.cover, 600),
    tags: Array.isArray(input.tags)
      ? input.tags.map((t) => s(t, 24)).filter(Boolean).slice(0, 12)
      : s(input.tags, 200).split(/[,，\s]+/).map((t) => t.trim()).filter(Boolean).slice(0, 12),
    notes: s(input.notes, 4000),
    createdAt: (prev && prev.createdAt) || now,
    updatedAt: now,
  };
  if (!item.title) throw Object.assign(new Error('标题不能为空'), { status: 400 });
  return item;
}

function createItem(input) {
  const item = clean(input, null);
  load().items.push(item);
  save();
  return item;
}

function updateItem(id, input) {
  const items = load().items;
  const idx = items.findIndex((i) => i.id === id);
  if (idx === -1) throw Object.assign(new Error('条目不存在'), { status: 404 });
  items[idx] = clean({ ...items[idx], ...input }, items[idx]);
  save();
  return items[idx];
}

function deleteItem(id) {
  const items = load().items;
  const idx = items.findIndex((i) => i.id === id);
  if (idx === -1) throw Object.assign(new Error('条目不存在'), { status: 404 });
  const [removed] = items.splice(idx, 1);
  save();
  return removed;
}

function replaceAll(payload) {
  const incoming = Array.isArray(payload) ? payload : payload && payload.items;
  if (!Array.isArray(incoming)) throw Object.assign(new Error('导入格式不正确'), { status: 400 });
  const seen = new Set();
  const items = incoming.slice(0, 5000).map((raw) => {
    const item = clean(raw, null);
    let id = typeof raw.id === 'string' && raw.id ? raw.id : item.id;
    while (seen.has(id)) id = crypto.randomUUID();
    seen.add(id);
    item.id = id;
    if (raw.createdAt) item.createdAt = String(raw.createdAt);
    return item;
  });
  load().items = items;
  save();
  return items.length;
}

function getConfig() {
  return load().meta || {};
}

function setConfig(patch) {
  const meta = load().meta || (load().meta = {});
  Object.assign(meta, patch);
  save();
  return meta;
}

module.exports = {
  DATA_DIR,
  load, save, listItems, stats,
  createItem, updateItem, deleteItem, replaceAll,
  getConfig, setConfig,
};
