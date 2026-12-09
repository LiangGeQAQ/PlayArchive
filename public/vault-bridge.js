/* Web bridge for the NSVault web build.
 * Replaces the Android/Tauri native bridge:
 *  - library persistence -> /api/vault (server side JSON) + localStorage mirror
 *  - file export/import -> browser download / picker
 *  - sounds -> bundled files or user-picked data URLs
 *  - login -> existing /api/login session
 */
(function () {
  'use strict';
  // 局域网 http:// 不是安全上下文，crypto.randomUUID / crypto.subtle 会缺失。
  // 这里补上纯 JS 实现，保证内网 HTTP 下也能新增卡带、计算相册哈希。
  if (typeof crypto !== 'undefined') {
    if (typeof crypto.randomUUID !== 'function') {
      try {
        Object.defineProperty(crypto, 'randomUUID', {
          configurable: true,
          value: function randomUUID() {
            const b = new Uint8Array(16);
            crypto.getRandomValues(b);
            b[6] = (b[6] & 0x0f) | 0x40;
            b[8] = (b[8] & 0x3f) | 0x80;
            const h = Array.from(b, (v) => v.toString(16).padStart(2, '0')).join('');
            return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
          },
        });
      } catch { /* ignore */ }
    }
    if (!crypto.subtle) {
      const K = new Uint32Array([
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
        0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
        0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
        0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
        0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
      ]);
      const rotr = (x, n) => (x >>> n) | (x << (32 - n));
      const sha256 = (bytes) => {
        const len = bytes.length;
        const blocks = ((len + 9 + 63) >> 6) << 6;
        const data = new Uint8Array(blocks);
        data.set(bytes);
        data[len] = 0x80;
        const bitHi = Math.floor(len / 0x20000000);
        const bitLo = (len << 3) >>> 0;
        const view = new DataView(data.buffer);
        view.setUint32(blocks - 8, bitHi);
        view.setUint32(blocks - 4, bitLo);
        const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
        const w = new Uint32Array(64);
        for (let off = 0; off < blocks; off += 64) {
          for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4);
          for (let i = 16; i < 64; i++) {
            const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
            const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
            w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
          }
          let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
          for (let i = 0; i < 64; i++) {
            const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
            const ch = (e & f) ^ (~e & g);
            const t1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
            const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
            const maj = (a & b) ^ (a & c) ^ (b & c);
            const t2 = (S0 + maj) >>> 0;
            h = g; g = f; f = e; e = (d + t1) >>> 0;
            d = c; c = b; b = a; a = (t1 + t2) >>> 0;
          }
          H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
          H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
        }
        const out = new Uint8Array(32);
        const outView = new DataView(out.buffer);
        for (let i = 0; i < 8; i++) outView.setUint32(i * 4, H[i]);
        return out;
      };
      try {
        Object.defineProperty(crypto, 'subtle', {
          configurable: true,
          value: {
            digest: async (_alg, data) => sha256(new Uint8Array(data)).buffer,
          },
        });
      } catch { /* ignore */ }
    }
  }
  // 旧版网页端注册过 Service Worker，先清掉，避免老缓存盖住新界面。
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister())).catch(() => {});
    if (window.caches && caches.keys) caches.keys().then((keys) => keys.forEach((k) => caches.delete(k))).catch(() => {});
  }
  const STORAGE_KEY = 'vault-library-v1';
  const SYNC_BASE_KEY = 'vault-sync-base-v1';
  const OFFLINE_COVER_KEY = 'vault-offline-covers-v1';
  const state = { json: null, booted: false };
  let saveTimer = null;
  let pending = null;

  /* ---------------- 鸿蒙壳离线/在线双向同步 ----------------
   * 断开连接：在线页 __vaultPrepareOffline() 抓当前服务器库（base）+ 预取 /uploads 封面，
   *   经 HarmonyShell.offlinePrepared(payload) 交壳暂存；离线壳启动时与本地库求并集后落 localStorage。
   * 重新连接：离线页把 {base, 离线工作集} 交壳暂存（HarmonyShell.mergeStashed），
   *   在线页启动时与当前服务器库三方合并，PUT 回服务器。
   * 壳侧 stash 仅做字符串搬运，合并逻辑全部在本文件（两种源共用）。 */

  const shellApi = () => window.CVShell;

  function shellStash() {
    try {
      const cv = shellApi();
      if (cv && typeof cv.readStash === 'function') return String(cv.readStash() || '');
    } catch { /* 非鸿蒙环境 */ }
    return '';
  }

  function clearShellStash() {
    try {
      const cv = shellApi();
      if (cv && typeof cv.clearStash === 'function') cv.clearStash();
    } catch { /* ignore */ }
  }

  function parseArray(text) {
    try {
      const arr = typeof text === 'string' && text ? JSON.parse(text) : null;
      return Array.isArray(arr) ? arr : [];
    } catch { return []; }
  }

  const idOf = (x) => x && typeof x === 'object' && typeof x.id === 'string' ? x.id : null;
  const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const indexBy = (arr) => {
    const map = new Map();
    for (const it of arr) {
      const id = idOf(it);
      if (id !== null && !map.has(id)) map.set(id, it);
    }
    return map;
  };

  /* 断开时：服务器库 ∪ 离线本地库（同 id 以服务器为准，离线独有条目保留待回传） */
  function mergeDisconnect(baseArr, localArr) {
    const have = indexBy(baseArr);
    const merged = baseArr.slice();
    for (const it of localArr) {
      const id = idOf(it);
      if (id === null || have.has(id)) continue;
      have.set(id, it);
      merged.push(it);
    }
    return merged;
  }

  /* 重连时三方合并：base=断开时的服务器库，off=离线工作集，srv=当前服务器库 */
  function mergeReconnect(baseArr, offArr, srvArr) {
    const base = indexBy(baseArr);
    const off = indexBy(offArr);
    const srv = indexBy(srvArr);
    const out = [];
    const seen = new Set();
    const pick = (id, item) => {
      if (!seen.has(id)) { seen.add(id); out.push(item); }
    };
    for (const [id, s] of srv) {
      const o = off.get(id);
      const b = base.get(id);
      if (o === undefined) {
        if (b !== undefined && !sameJson(b, s)) { pick(id, s); continue; } /* 离线删除但服务器又改过 → 保留 */
        if (b !== undefined) continue;                                     /* 离线删除且服务器未动 → 删除生效 */
        pick(id, s);                                                       /* 断开期间服务器新增 → 保留 */
        continue;
      }
      if (b === undefined) { pick(id, s); continue; }                      /* 两边都新增（罕见）→ 服务器优先 */
      if (sameJson(b, s)) { pick(id, o); continue; }                       /* 服务器未动 → 离线版生效 */
      if (sameJson(b, o)) { pick(id, s); continue; }                       /* 离线未动 → 服务器版生效 */
      const ot = String(o.updatedAt || '');
      const st = String(s.updatedAt || '');
      pick(id, ot >= st ? o : s);                                          /* 双方都改 → updatedAt 新者胜 */
    }
    for (const [id, o] of off) {
      if (!seen.has(id) && !srv.has(id)) pick(id, o);                      /* 离线新增（含历史离线数据）→ 上传 */
    }
    return out;
  }

  /* 离线封面缓存：断开时预取的 /uploads、image-proxy 封面，离线渲染时替换 404 的相对地址 */
  const offlineCovers = { map: {} };
  function installOfflineCovers(map) {
    if (map && typeof map === 'object') offlineCovers.map = map;
  }
  try {
    const rawCovers = localStorage.getItem(OFFLINE_COVER_KEY);
    if (rawCovers) installOfflineCovers(JSON.parse(rawCovers));
  } catch { /* ignore */ }
  window.VaultOfflineCover = {
    resolve(url) {
      if (typeof url !== 'string' || !url) return url;
      try {
        const cached = window.VaultAssetCache && window.VaultAssetCache.get(url);
        if (typeof cached === 'string' && cached) return cached;
      } catch { /* ignore */ }
      let hit = offlineCovers.map[url];
      if (!hit && /[?&]v=\d+/.test(url)) hit = offlineCovers.map[url.replace(/[?&]v=\d+/, '')];
      return typeof hit === 'string' && hit ? hit : url;
    },
  };

  /* 断开前由壳触发：打包 base + 封面缓存回传壳。
   * options.auto = true：后台自动快照，只带库文本（封面与时间线沿用上一次完整快照），
   * 避免每次保存都去预取大图和 /api/calendar。 */
  let autoSnapTimer = 0;
  window.__vaultPrepareOffline = async function (options) {
    const auto = !!(options && options.auto);
    const withCovers = !auto;
    if (!auto && autoSnapTimer) { clearTimeout(autoSnapTimer); autoSnapTimer = 0; }
    const native = window.HarmonyShell;
    if (!native || typeof native.offlinePrepared !== 'function') return '';
    let payload = '';
    try {
      const text = state.json != null ? state.json : (typeof window.VaultLibrary === 'object' ? window.VaultLibrary.read() : null);
      if (text) {
        const covers = {};
        let calendar = [];
        if (withCovers) {
          let budget = 6 * 1024 * 1024;
          const seen = new Set();
          for (const record of parseArray(text)) {
            const raw = record && typeof record === 'object' ? (record.cartImage || record.boxImage) : null;
            if (typeof raw !== 'string' || !raw || raw.startsWith('data:') || seen.has(raw)) continue;
            const key = /^https?:/i.test(raw) ? '/api/image-proxy?url=' + encodeURIComponent(raw) : raw;
            if (seen.has(key)) continue;
            if (!(key.startsWith('/uploads/') || key.startsWith('/api/image-proxy'))) continue;
            seen.add(key);
            if (budget <= 0) break;
            try {
              const res = await fetch(key, { credentials: 'same-origin' });
              if (!res.ok) continue;
              const blob = await res.blob();
              if (blob.size <= 0 || blob.size > budget) continue;
              const data = await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(String(reader.result));
                reader.onerror = () => reject(reader.error);
                reader.readAsDataURL(blob);
              });
              covers[key] = data;
              budget -= data.length;
            } catch { /* 单张失败跳过 */ }
          }
          /* 发售时间线：断开时把服务器 /api/calendar（与在线版同一份官方数据）随快照带进离线壳，
           * 离线优先显示这份快照，网络可达时再直连官方商店刷新。 */
          try {
            const res = await fetch('/api/calendar', { credentials: 'same-origin', cache: 'no-store' });
            if (res.ok) {
              const d = await res.json();
              if (Array.isArray(d && d.events)) calendar = d.events;
            }
          } catch { /* 失败则不带 */ }
        }
        /* 消费记录也随快照带走（只读历史）；图片仍用服务器 URL，离线不额外预取。 */
        let expenses = null;
        try {
          const res = await fetch('/api/expenses', { credentials: 'same-origin', cache: 'no-store' });
          if (res.ok) {
            const d = await res.json();
            if (Array.isArray(d && d.expenses)) expenses = d.expenses;
          }
        } catch { /* 失败则不带，沿用离线本地已有数据 */ }
        payload = withCovers
          ? JSON.stringify({ kind: 'offline', base: text, covers, calendar, expenses })
          : JSON.stringify({ kind: 'offline', base: text, auto: true, expenses });
      }
    } catch { /* 失败则空载荷，壳按无快照处理 */ }
    try { native.offlinePrepared(payload); } catch { /* ignore */ }
    return '1';
  };

  /* 在线页自动留存离线快照：服务器突然挂掉 / 手滑进离线时，也有最近一次收藏可看。
   * 只写库文本，不预取封面；有离线改动待回传（stash=merge）时不覆盖。 */
  function stashKind() {
    const raw = shellStash();
    if (!raw) return '';
    try { return String((JSON.parse(raw) || {}).kind || ''); } catch { return ''; }
  }
  function scheduleAutoSnapshot(delay) {
    if (!state.online) return;
    const native = window.HarmonyShell;
    if (!native || typeof native.offlinePrepared !== 'function') return;
    if (stashKind() === 'merge') return;
    clearTimeout(autoSnapTimer);
    autoSnapTimer = setTimeout(function () {
      autoSnapTimer = 0;
      if (!state.online || stashKind() === 'merge') return;
      Promise.resolve(window.__vaultPrepareOffline({ auto: true })).catch(function () {});
    }, delay == null ? 2000 : delay);
  }

  /* ---------------- 消费记录离线合并 ---------------- */
  const EXPENSES_BASE_KEY = 'vault-expenses-base-v1';
  const EXPENSES_DELETED_KEY = 'vault-expenses-deleted-v1';
  const EXPENSE_REPORT_KEY = 'cv-expense-sync-report-v1';

  function expenseTimeOf(x) {
    const t = Date.parse(String((x && (x.updatedAt || x.createdAt)) || ''));
    return Number.isFinite(t) ? t : 0;
  }
  function indexExpenses(list) {
    const map = new Map();
    for (const x of Array.isArray(list) ? list : []) if (x && typeof x.id === 'string' && !map.has(x.id)) map.set(x.id, x);
    return map;
  }
  function readExpenseDeleted() {
    try {
      const raw = localStorage.getItem(EXPENSES_DELETED_KEY);
      const obj = raw ? JSON.parse(raw) : {};
      return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : {};
    } catch { return {}; }
  }
  function writeExpenseDeleted(map) {
    try {
      const keys = Object.keys(map || {});
      if (!keys.length) localStorage.removeItem(EXPENSES_DELETED_KEY);
      else localStorage.setItem(EXPENSES_DELETED_KEY, JSON.stringify(map));
    } catch { /* ignore */ }
  }
  /* 断开快照安装：服务器快照为主，保留离线独有条目；离线删除按时间决定是否隐藏。 */
  function seedExpenses(serverArr, localArr, deleted) {
    const sm = indexExpenses(serverArr);
    const lm = indexExpenses(localArr);
    const out = [];
    for (const s of serverArr) {
      const delAt = Date.parse(String(deleted[s.id] || '')) || 0;
      if (delAt && delAt > expenseTimeOf(s)) continue;
      if (delAt) delete deleted[s.id];
      const l = lm.get(s.id);
      out.push(l && expenseTimeOf(l) > expenseTimeOf(s) ? l : s);
    }
    for (const l of Array.isArray(localArr) ? localArr : []) {
      if (!sm.has(l.id) && !deleted[l.id]) out.push(l);
    }
    for (const id of Object.keys(deleted)) {
      if (!sm.has(id)) delete deleted[id];
    }
    return out;
  }
  async function uploadExpenseOfflineImages(items) {
    let changed = false;
    for (const rec of items) {
      if (!rec || typeof rec !== 'object') continue;
      const imgs = Array.isArray(rec.noteImages) ? rec.noteImages : (rec.noteImage ? [rec.noteImage] : []);
      const next = [];
      for (const v of imgs) {
        if (!/^data:image\//i.test(String(v || ''))) { next.push(v); continue; }
        const blob = dataUrlToBlob(String(v));
        if (!blob) throw new Error('离线消费图片解码失败');
        const fd = new FormData();
        fd.append('file', blob, 'expense.jpg');
        const res = await fetch('/api/upload', { method: 'POST', body: fd, credentials: 'same-origin' });
        const d = await res.json().catch(() => ({}));
        if (!res.ok || !d.urls || !d.urls[0]) throw new Error(d.error || '离线消费图片上传失败');
        next.push(d.urls[0]); changed = true;
      }
      rec.noteImages = next;
      rec.noteImage = next[0] || '';
    }
    return changed;
  }
  async function syncOfflineExpenses(offArr, baseArr, deleted) {
    const hasWork = Array.isArray(offArr) || Object.keys(deleted || {}).length > 0;
    if (!hasWork) return true;
    const offline = Array.isArray(offArr) ? offArr : [];
    /* 未改过消费记录就不打扰服务器：离线列表与快照 base 完全一致且无删除。 */
    if (!Object.keys(deleted || {}).length && JSON.stringify(offline) === JSON.stringify(Array.isArray(baseArr) ? baseArr : [])) return true;
    const changed = await uploadExpenseOfflineImages(offline);
    if (changed) { try { localStorage.setItem(EXPENSES_KEY, JSON.stringify(offline)); } catch { /* ignore */ } }
    const res = await fetch('/api/expenses/merge', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ base: Array.isArray(baseArr) ? baseArr : [], offline, deleted: deleted || {} }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(d.error || '消费记录同步失败'), { code: d.code });
    if (Array.isArray(d.expenses)) {
      try {
        localStorage.setItem(EXPENSES_KEY, JSON.stringify(d.expenses));
        localStorage.setItem(EXPENSES_BASE_KEY, JSON.stringify(d.expenses));
      } catch { /* ignore */ }
    }
    writeExpenseDeleted({});
    const report = { at: Date.now(), stats: d.stats || {}, conflicts: Array.isArray(d.conflicts) ? d.conflicts : [] };
    try { localStorage.setItem(EXPENSE_REPORT_KEY, JSON.stringify(report)); } catch { /* ignore */ }
    window.__cvPendingExpenseSync = report;
    try { document.dispatchEvent(new CustomEvent('vault-expenses-synced', { detail: report })); } catch { /* ignore */ }
    return true;
  }

  /* 壳 stash 消费：离线页安装断开快照；在线页执行重连合并。返回处理后的库文本。 */
  async function syncStash(serverText) {
    const raw = shellStash();
    if (!raw) return serverText;
    let st = null;
    try { st = JSON.parse(raw); } catch { clearShellStash(); return serverText; }
    if (!st || typeof st !== 'object') { clearShellStash(); return serverText; }
    if (st.kind === 'offline') {
      if (state.online) return serverText; /* 快照只装进离线壳 */
      const baseText = typeof st.base === 'string' ? st.base : '';
      if (!baseText) { clearShellStash(); return serverText; }
      const mergedText = JSON.stringify(mergeDisconnect(parseArray(baseText), parseArray(localStorage.getItem(STORAGE_KEY))));
      try {
        localStorage.setItem(STORAGE_KEY, mergedText);
        localStorage.setItem(SYNC_BASE_KEY, baseText);
      } catch { /* ignore quota */ }
      if (st.covers && typeof st.covers === 'object') {
        try {
          localStorage.setItem(OFFLINE_COVER_KEY, JSON.stringify(st.covers));
          installOfflineCovers(st.covers);
        } catch { /* ignore quota */ }
      }
      /* 发售时间线快照（/api/calendar 同一份官方数据），离线页优先使用 */
      if (Array.isArray(st.calendar) && st.calendar.length) {
        try {
          localStorage.setItem('cv-calendar-cache-v1', JSON.stringify({ at: Date.now(), events: st.calendar }));
        } catch { /* ignore quota */ }
      }
      if (Array.isArray(st.expenses)) {
        try {
          const deleted = readExpenseDeleted();
          const local = (() => { try { const a = JSON.parse(localStorage.getItem(EXPENSES_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } })();
          const seeded = seedExpenses(st.expenses, local, deleted);
          localStorage.setItem(EXPENSES_KEY, JSON.stringify(seeded));
          localStorage.setItem(EXPENSES_BASE_KEY, JSON.stringify(st.expenses));
          writeExpenseDeleted(deleted);
        } catch { /* 配额不足时不阻塞卡带库 */ }
      }
      clearShellStash();
      return mergedText;
    }
    if (st.kind === 'merge') {
      if (!state.online) return serverText; /* 合并只在在线页执行 */
      const offArr = parseArray(st.offline);
      const baseArr = parseArray(st.base);
      const hasExpenseWork = Array.isArray(st.expenses) || (st.expensesDeleted && Object.keys(st.expensesDeleted).length > 0);
      if (!offArr.length && !hasExpenseWork) {
        /* 空工作集：要么从未离线记录，要么数据被清 —— 都不覆盖服务器 */
        clearShellStash();
        return serverText;
      }
      if (serverText === undefined) return serverText; /* 服务器暂不可读：保留 stash 下次再试 */
      let vaultOk = true;
      if (offArr.length) {
        const mergedText = JSON.stringify(mergeReconnect(baseArr, offArr, parseArray(serverText)));
        try { if (!(await api.save(mergedText))) vaultOk = false; } catch { vaultOk = false; }
        serverText = mergedText;
      }
      let expenseOk = true;
      if (hasExpenseWork) {
        try {
          await syncOfflineExpenses(parseArray(st.expenses), parseArray(st.expensesBase), (st.expensesDeleted && typeof st.expensesDeleted === 'object') ? st.expensesDeleted : {});
        } catch (err) {
          expenseOk = false;
          const report = { at: Date.now(), error: String((err && err.message) || err), stats: {}, conflicts: [] };
          try { localStorage.setItem(EXPENSE_REPORT_KEY, JSON.stringify(report)); } catch { /* ignore */ }
          window.__cvPendingExpenseSync = report;
        }
      }
      if (vaultOk && expenseOk) clearShellStash(); /* 失败保留 stash，下次启动重试 */
      return serverText;
    }
    clearShellStash();
    return serverText;
  }

  /* 测试与诊断入口 */
  window.VaultSyncTest = { parseArray, mergeDisconnect, mergeReconnect, migrateInlineImages };

  const api = {
    async session() {
      try {
        const res = await fetch('/api/session', { credentials: 'same-origin', cache: 'no-store' });
        if (!res.ok) return { online: false, authRequired: false, signedIn: false };
        const data = await res.json().catch(() => ({}));
        return { online: true, authRequired: !!data.authRequired, signedIn: !!data.signedIn };
      } catch { return { online: false, authRequired: false, signedIn: false }; }
    },
    async load() {
      const res = await fetch('/api/vault', { credentials: 'same-origin', cache: 'no-store' });
      if (res.status === 401) return { unauthorized: true };
      if (!res.ok) return { error: res.status };
      const text = await res.text();
      return { text };
    },
    async save(json, keepalive = false) {
      const res = await fetch('/api/vault', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: json,
        keepalive: !!keepalive && json.length < 60000,
      });
      if (res.status === 401) showLogin(true);
      return res.ok;
    },
  };

  function loginOverlay(onSuccess) {
    const dlg = document.createElement('dialog');
    dlg.id = 'vaultLogin';
    dlg.style.cssText = 'border:0;border-radius:20px;padding:0;max-width:min(420px,92vw);box-shadow:0 24px 70px #0b211a55;background:#fbfcf9;color:#172925';
    dlg.innerHTML = `
      <form method="dialog" style="padding:26px 24px 22px;display:grid;gap:14px;font:15px/1.45 -apple-system,BlinkMacSystemFont,'Segoe UI','Microsoft YaHei',sans-serif">
        <div style="display:flex;align-items:center;gap:10px">
          <span style="display:grid;place-items:center;width:36px;height:36px;border-radius:11px;background:#153d33;color:#b8e9b6">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="7" y="3" width="12" height="17" rx="3"/><path d="M4 7v12a4 4 0 0 0 4 4M10 6h6m-5 10h4"/></svg>
          </span>
          <strong style="font-size:18px;letter-spacing:-.4px">游藏 · 全平台游戏收藏</strong>
        </div>
        <p style="margin:0;color:#54685e;font-size:13px">这个收藏室放在你的 NAS 上，先输入访问密码。</p>
        <label style="display:grid;gap:6px;font-size:13px;font-weight:650">访问密码
          <input id="vaultLoginPassword" type="password" autocomplete="current-password" required
            style="height:44px;border:1px solid #b7c9bd;border-radius:12px;padding:0 12px;font:inherit;background:white">
        </label>
        <p id="vaultLoginError" style="margin:0;min-height:18px;color:#a33;font-size:12px"></p>
        <button type="submit" style="height:46px;border:0;border-radius:12px;background:#155947;color:#eaf6ec;font:650 15px/1 inherit;cursor:pointer">进入收藏室</button>
      </form>`;
    document.body.append(dlg);
    const form = dlg.querySelector('form');
    const input = dlg.querySelector('#vaultLoginPassword');
    const error = dlg.querySelector('#vaultLoginError');
    dlg.addEventListener('cancel', (e) => e.preventDefault());
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      error.textContent = '';
      try {
        const res = await fetch('/api/login', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password: input.value }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          error.textContent = data.error || '密码不正确';
          input.select();
          return;
        }
        dlg.close();
        dlg.remove();
        onSuccess();
      } catch {
        error.textContent = '网络错误，请重试';
      }
    });
    if (!dlg.open) dlg.showModal();
    setTimeout(() => input.focus(), 50);
  }

  const bootPromise = (async () => {
    let info = { online: false, authRequired: false, signedIn: true };
    try { info = await api.session(); } catch { /* offline: fall back to local */ }
    state.online = !!info.online;
    const needLogin = info.authRequired && !info.signedIn;
    const result = await new Promise((resolve) => {
      const finish = (r) => resolve(r);
      if (needLogin) loginOverlay(() => finish('retry'));
      else finish('go');
    });
    if (result === 'retry' || result === 'go') {
      if (result === 'retry') return bootPromiseRetry();
      return loadOnce();
    }
  })();

  async function bootPromiseRetry() {
    return loadOnce();
  }

  async function loadOnce() {
    let serverText;
    try {
      const r = await api.load();
      if (r.text !== undefined) serverText = r.text;
    } catch { /* offline */ }
    let finalText = serverText;
    try { finalText = await syncStash(serverText); } catch { /* stash 处理失败按普通流程走 */ }
    if (finalText !== undefined) {
      state.json = finalText;
      try { localStorage.setItem(STORAGE_KEY, finalText); } catch { /* ignore quota */ }
    }
    state.booted = true;
    scheduleAutoSnapshot(1500);
    setTimeout(() => { migrateInlineImages().catch(() => {}); }, 1500);
    return state.json;
  }

  function showLogin(force) {
    if (document.getElementById('vaultLogin')) return;
    loginOverlay(() => location.reload());
  }

  function scheduleSave(json) {
    pending = json;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => flush(false), 120);
  }

  /* dataURL → Blob：CSP connect-src 不含 data:（fetch(dataURL) 会被拦），手动 base64 解码 */
  function dataUrlToBlob(v) {
    const m = /^data:(image\/[a-z0-9.+-]+);base64,([\s\S]+)$/i.exec(v);
    if (!m) return null;
    try {
      const bin = atob(m[2]);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new Blob([bytes], { type: m[1] });
    } catch { return null; }
  }

  /* 离线新增/修改的封面是 data:image 内联在记录里：联网后转存服务器 /uploads 并回写字段，
   * 避免整库 JSON 携带大段 base64。逐张上传，成功后立即落盘并 PUT；失败保留 dataURL 下次重试。 */
  async function migrateInlineImages() {
    if (!state.online) return;
    const text = state.json != null ? state.json : localStorage.getItem(STORAGE_KEY);
    if (typeof text !== 'string' || text.indexOf('"data:image/') < 0) return;
    const arr = parseArray(text);
    const pairs = [];
    for (const rec of arr) {
      if (!rec || typeof rec !== 'object') continue;
      for (const key of ['boxImage', 'cartImage']) {
        const v = rec[key];
        if (typeof v !== 'string' || v.indexOf('data:image/') !== 0) continue;
        try {
          const blob = dataUrlToBlob(v);
          if (!blob || blob.size === 0) continue;
          const fd = new FormData();
          fd.append('file', blob, 'cover.jpg');
          const res = await fetch('/api/upload', { method: 'POST', body: fd, credentials: 'same-origin' });
          if (!res.ok) continue;
          const d = await res.json().catch(() => null);
          const url = d && d.urls && d.urls[0];
          if (!url) continue;
          pairs.push({ old: v, now: url });
          rec[key] = url;
        } catch { /* 单张失败跳过 */ }
      }
    }
    if (!pairs.length) return;
    const updated = JSON.stringify(arr);
    state.json = updated;
    try { localStorage.setItem(STORAGE_KEY, updated); } catch { /* quota */ }
    try { await api.save(updated, false); } catch { /* 下次普通保存会带上 */ }
    try { document.dispatchEvent(new CustomEvent('vault-images-migrated', { detail: { pairs } })); } catch { /* ignore */ }
  }

  function flush(keepalive) {
    if (pending == null) return;
    const json = pending;
    pending = null;
    api.save(json, keepalive).then((ok) => { if (ok) scheduleAutoSnapshot(60000); }).catch(() => {});
  }

  window.addEventListener('pagehide', () => flush(true));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flush(true);
      scheduleAutoSnapshot(0);
    }
  });

  /* ---------------- 相册跨设备同步 ---------------- */
  const SYNC_DB = 'nsvault-sync';
  const CHUNK = 256 * 1024;
  const CACHE_LIMIT = 200 * 1024 * 1024;
  let syncDbPromise = null;

  function syncDb() {
    if (!syncDbPromise) {
      syncDbPromise = new Promise((resolve, reject) => {
        const request = indexedDB.open(SYNC_DB, 1);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains('items')) db.createObjectStore('items', { keyPath: 'Hash' });
          if (!db.objectStoreNames.contains('blobs')) db.createObjectStore('blobs');
          if (!db.objectStoreNames.contains('thumbs')) db.createObjectStore('thumbs');
          if (!db.objectStoreNames.contains('staging')) {
            const store = db.createObjectStore('staging', { keyPath: 'key' });
            store.createIndex('token', 'token');
          }
          if (!db.objectStoreNames.contains('queue')) db.createObjectStore('queue', { keyPath: 'id', autoIncrement: true });
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    }
    return syncDbPromise;
  }

  async function idb(store, mode, work) {
    const db = await syncDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, mode);
      let result;
      try { result = work(tx.objectStore(store)); } catch (err) { reject(err); return; }
      tx.oncomplete = () => resolve(result && result.__request ? result.__request.result : result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }
  const requestOf = (request) => ({ __request: request });

  const hex = (buf) => Array.from(new Uint8Array(buf), (v) => v.toString(16).padStart(2, '0')).join('');
  async function sha256(blob) {
    return hex(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()));
  }
  function base64Blob(data, type) {
    const bin = atob(data);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type });
  }
  const blobBase64 = (blob) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

  async function enqueue(op) {
    await idb('queue', 'readwrite', (store) => store.add(op));
  }

  async function flushQueue() {
    if (!navigator.onLine) return;
    let entries;
    try {
      entries = await idb('queue', 'readonly', (store) => requestOf(store.getAll()));
    } catch { return; }
    for (const entry of entries) {
      try {
        if (entry.type === 'upload') {
          const blob = await idb('blobs', 'readonly', (store) => requestOf(store.get(entry.hash)));
          if (!blob) { await idb('queue', 'readwrite', (store) => store.delete(entry.id)); continue; }
          const url = '/api/albums/upload?game=' + encodeURIComponent(entry.game) +
            '&hash=' + encodeURIComponent(entry.hash) +
            '&name=' + encodeURIComponent(entry.name || 'media') +
            '&mime=' + encodeURIComponent(entry.mime || 'application/octet-stream') +
            '&date=' + encodeURIComponent(entry.date || Date.now());
          const res = await fetch(url, { method: 'POST', credentials: 'same-origin', body: blob });
          if (!res.ok) throw new Error('upload ' + res.status);
          await idb('items', 'readwrite', (store) => {
            const req = store.get(entry.hash);
            req.onsuccess = () => { const item = req.result; if (item) { item.Pending = false; store.put(item); } };
          });
          await idb('queue', 'readwrite', (store) => store.delete(entry.id));
        } else if (entry.type === 'delete') {
          const res = await fetch('/api/albums/' + entry.game + '/' + entry.hash, { method: 'DELETE', credentials: 'same-origin' });
          if (!res.ok && res.status !== 404) throw new Error('delete ' + res.status);
          await idb('queue', 'readwrite', (store) => store.delete(entry.id));
        } else if (entry.type === 'thumb') {
          const blob = await idb('thumbs', 'readonly', (store) => requestOf(store.get(entry.hash)));
          if (blob) {
            const res = await fetch('/api/albums/thumb?hash=' + entry.hash, { method: 'POST', credentials: 'same-origin', body: blob });
            if (!res.ok) throw new Error('thumb ' + res.status);
          }
          await idb('queue', 'readwrite', (store) => store.delete(entry.id));
        }
      } catch { /* 保留队列，下次重试 */ }
    }
  }

  async function markDeleted(hash) {
    await idb('items', 'readwrite', (store) => {
      const req = store.get(hash);
      req.onsuccess = () => { const item = req.result; if (item) { item.Deleted = true; store.put(item); } else { store.put({ Hash: hash, Deleted: true }); } };
    });
  }

  async function albumHandle(media) {
    const op = media && media.Op;
    if (op === 'stage') {
      const blob = base64Blob(media.Data || '', 'application/octet-stream');
      const entry = { key: media.Token + ':' + String(media.Offset).padStart(12, '0'), token: media.Token, offset: media.Offset, blob };
      await idb('staging', 'readwrite', (store) => store.put(entry));
      return { Offset: media.Offset + blob.size };
    }
    if (op === 'finish') {
      const chunks = await idb('staging', 'readonly', (store) => requestOf(store.index('token').getAll(media.Token)));
      chunks.sort((a, b) => a.offset - b.offset);
      const blob = new Blob(chunks.map((c) => c.blob), { type: media.Item?.Mime || 'application/octet-stream' });
      const hash = await sha256(blob);
      const item = {
        Hash: hash,
        Game: media.Item?.Game || '',
        Name: media.Item?.Name || 'media',
        Size: blob.size,
        Mime: media.Item?.Mime || 'application/octet-stream',
        Date: media.Item?.Date || Date.now(),
        Pending: true,
      };
      await idb('blobs', 'readwrite', (store) => store.put(blob, hash));
      await idb('items', 'readwrite', (store) => store.put(item));
      for (const chunk of chunks) await idb('staging', 'readwrite', (store) => store.delete(chunk.key));
      await enqueue({ type: 'upload', hash, game: item.Game, name: item.Name, mime: item.Mime, date: item.Date });
      flushQueue();
      return { Item: item };
    }
    if (op === 'cancel') {
      const chunks = await idb('staging', 'readonly', (store) => requestOf(store.index('token').getAll(media.Token)));
      for (const chunk of chunks) await idb('staging', 'readwrite', (store) => store.delete(chunk.key));
      return {};
    }
    if (op === 'read') {
      const item = media.Item || {};
      const hash = item.Hash;
      const offset = media.Offset || 0;
      const local = await idb('blobs', 'readonly', (store) => requestOf(store.get(hash)));
      if (local) {
        const end = Math.min(local.size, offset + CHUNK);
        const data = await blobBase64(local.slice(offset, end));
        return { Data: data, Offset: end };
      }
      const res = await fetch('/api/albums/' + item.Game + '/' + hash, {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Range: 'bytes=' + offset + '-' + Math.min((item.Size || Infinity) - 1, offset + CHUNK - 1) },
      });
      if (!res.ok) throw new Error('read ' + res.status);
      const buf = await res.arrayBuffer();
      if (item.Size && item.Size <= CACHE_LIMIT) {
        fetch('/api/albums/' + item.Game + '/' + hash, { credentials: 'same-origin' })
          .then((r) => r.ok ? r.blob() : null)
          .then((b) => b && b.size <= CACHE_LIMIT ? idb('blobs', 'readwrite', (store) => store.put(b, hash)) : null)
          .catch(() => {});
      }
      const data = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(new Blob([buf]));
      });
      return { Data: data, Offset: offset + buf.byteLength };
    }
    if (op === 'list') {
      if (navigator.onLine) flushQueue();
      const game = media.Game;
      const local = (await idb('items', 'readonly', (store) => requestOf(store.getAll()))).filter((i) => i.Game === game && !i.Deleted);
      const byHash = new Map(local.map((i) => [i.Hash, i]));
      if (navigator.onLine) {
        try {
          const res = await fetch('/api/albums?game=' + encodeURIComponent(game), { credentials: 'same-origin', cache: 'no-store' });
          if (res.ok) {
            const data = await res.json();
            for (const remote of data.items || []) {
              const item = Object.assign({}, remote, { Pending: false });
              byHash.set(item.Hash, item);
              await idb('items', 'readwrite', (store) => store.put(item));
            }
          }
        } catch { /* 离线时用本地缓存 */ }
      }
      const items = [...byHash.values()].filter((i) => !i.Deleted).map((i) => ({
        Hash: i.Hash, Game: i.Game, Name: i.Name, Size: i.Size, Mime: i.Mime, Date: i.Date, Thumb: i.Thumb,
      }));
      items.sort((a, b) => b.Date - a.Date || (a.Hash < b.Hash ? -1 : 1));
      // 在线时预取相册媒体（≤50MB），保证之后离线也能打开。
      if (navigator.onLine) {
        for (const item of items) {
          if (!item.Size || item.Size > 50 * 1024 * 1024) continue;
          idb('blobs', 'readonly', (store) => requestOf(store.get(item.Hash))).then((cached) => {
            if (cached) return;
            fetch('/api/albums/' + item.Game + '/' + item.Hash, { credentials: 'same-origin' })
              .then((r) => (r.ok ? r.blob() : null))
              .then((blob) => { if (blob && blob.size <= 50 * 1024 * 1024) return idb('blobs', 'readwrite', (store) => store.put(blob, item.Hash)); })
              .catch(() => {});
          }).catch(() => {});
        }
      }
      return { Items: items };
    }
    if (op === 'remove') {
      const item = media.Item || {};
      await markDeleted(item.Hash);
      await idb('blobs', 'readwrite', (store) => store.delete(item.Hash));
      await idb('thumbs', 'readwrite', (store) => store.delete(item.Hash));
      await enqueue({ type: 'delete', hash: item.Hash, game: item.Game });
      flushQueue();
      return {};
    }
    throw new Error('unsupported album op');
  }

  window.VaultSync = {
    pairing: false,
    thumb(hash, blob) {
      if (!hash || !blob) return;
      idb('thumbs', 'readwrite', (store) => store.put(blob, hash))
        .then(() => enqueue({ type: 'thumb', hash }))
        .then(() => flushQueue())
        .catch(() => {});
    },
    request(raw) {
      let command;
      try { command = JSON.parse(raw); } catch { return; }
      const finish = (payload) => window.vaultSyncReply && window.vaultSyncReply(JSON.stringify(payload));
      if (!command || command.Op !== 'album') { finish({ error: 'unsupported' }); return; }
      albumHandle(command.Media || {})
        .then((media) => finish({ Media: media }))
        .catch((err) => finish({ error: String(err && err.message || err) }));
    },
  };
  window.addEventListener('online', () => flushQueue());
  setInterval(() => { flushQueue().catch(() => {}); }, 60000);

  window.VaultLibrary = {
    version() {
      /* 设置页展示发布版本号（app.json5 versionName），鸿蒙壳经桥读取；浏览器环境回退常量 */
      try {
        const cv = window.CVShell;
        if (cv && typeof cv.appVersion === 'function') {
          const v = String(cv.appVersion() || '');
          if (v) return v;
        }
      } catch { /* ignore */ }
      return window.CV_APP_VERSION || '1.0.0';
    },
    async checkUpdate(auto) {
      /* 与服务端部署版本对比：/api/version 返回 public/version.js 里的版本号 */
      const report = (data) => {
        if (typeof window.updateStatus === 'function') window.updateStatus(JSON.stringify(data));
      };
      const compare = (a, b) => {
        const pa = String(a || '').split(/[^0-9]+/).filter(Boolean).map(Number);
        const pb = String(b || '').split(/[^0-9]+/).filter(Boolean).map(Number);
        for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
          const x = pa[i] || 0, y = pb[i] || 0;
          if (x !== y) return x > y ? 1 : -1;
        }
        return 0;
      };
      let timer = 0;
      try {
        const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
        if (ctrl) timer = setTimeout(() => ctrl.abort(), 8000);
        const res = await fetch('api/version', {
          cache: 'no-store',
          credentials: 'same-origin',
          signal: ctrl ? ctrl.signal : undefined,
        });
        if (timer) clearTimeout(timer);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        const latest = String(data.version || '');
        this._updateUrl = String(data.url || '');
        if (latest && compare(latest, this.version()) > 0) {
          report({ state: 'available', version: latest, url: this._updateUrl, prompt: auto === false });
        } else {
          report({ state: 'current' });
        }
      } catch (err) {
        if (timer) clearTimeout(timer);
        report({ state: 'checkFailed' });
      }
    },
    installUpdate() {
      /* 鸿蒙纯净模式不允许应用内下载安装，更新必须跳应用市场详情页 */
      try {
        const cv = window.CVShell;
        if (cv && cv.isHarmony && typeof cv.openAppMarket === 'function') {
          cv.openAppMarket();
          return;
        }
      } catch { /* 非鸿蒙环境 */ }
      const url = this._updateUrl || '';
      if (url) {
        try {
          const cv = window.CVShell;
          if (cv && typeof cv.openExternal === 'function') {
            cv.openExternal(url);
            return;
          }
        } catch { /* 非鸿蒙环境 */ }
        window.open(url, '_blank', 'noopener');
        return;
      }
      /* 纯网页：重载即可拿到服务器上的新资源 */
      location.reload();
    },
    async load() {
      await bootPromise;
      return state.json;
    },
    read() {
      if (state.json != null) return state.json;
      try { return localStorage.getItem(STORAGE_KEY); } catch { return null; }
    },
    write(json) {
      state.json = json;
      try { localStorage.setItem(STORAGE_KEY, json); } catch { /* ignore quota */ }
      scheduleSave(json);
      return true;
    },
    entryReady() {
      if (pending != null) flush();
    },
    openSource(url) {
      if (url) window.open(url, '_blank', 'noopener');
    },
    exportFile(text) {
      const name = 'playarchive-backup-' + new Date().toISOString().slice(0, 10) + '.json';
      /* 鸿蒙壳内 a[download] 不触发下载：优先走壳的保存对话框 */
      try {
        const cv = window.CVShell;
        if (cv && cv.isHarmony && typeof cv.saveFile === 'function' && cv.saveFile(name, text)) return;
      } catch { /* fall through */ }
      const blob = new Blob([text], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    },
    importFile() {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.json,application/json';
      input.addEventListener('change', async () => {
        const file = input.files && input.files[0];
        if (!file) return;
        try {
          const text = await file.text();
          if (typeof window.receiveBackup === 'function') window.receiveBackup(text);
        } catch { /* ignore */ }
      });
      input.click();
    },
    soundURL(name) {
      try {
        const custom = localStorage.getItem('vault-sound:' + name);
        if (custom) return custom;
      } catch { /* ignore */ }
      return 'library/sounds/' + name + '.wav';
    },
    chooseSound(name) {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'audio/*';
      input.addEventListener('change', () => {
        const file = input.files && input.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          try { localStorage.setItem('vault-sound:' + name, String(reader.result)); } catch { /* ignore */ }
          if (typeof window.soundChanged === 'function') window.soundChanged();
        };
        reader.readAsDataURL(file);
      });
      input.click();
    },
    resetSounds() {
      try {
        for (const key of Object.keys(localStorage)) {
          if (key.startsWith('vault-sound:')) localStorage.removeItem(key);
        }
      } catch { /* ignore */ }
    },
    systemDark() {
      return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    },
    setAppearance(dark) {
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.content = dark ? '#202a25' : '#fbfcf9';
    },
    online() {
      return !!state.online;
    },
  };

  /* ---------------- 消费记录：在线走服务器，离线壳走 localStorage ---------------- */
  const EXPENSES_KEY = 'vault-expenses-v1';

  function readExpenses() {
    try {
      const raw = localStorage.getItem(EXPENSES_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch { return []; }
  }

  function writeExpenses(list) {
    try {
      localStorage.setItem(EXPENSES_KEY, JSON.stringify(list));
      return true;
    } catch { return false; }
  }

  function compressImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          const maxW = 1280;
          const scale = Math.min(1, maxW / Math.max(1, img.naturalWidth));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
          canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          URL.revokeObjectURL(url);
          resolve(canvas.toDataURL('image/jpeg', 0.8));
        } catch (err) { URL.revokeObjectURL(url); reject(err); }
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('无法读取图片')); };
      img.src = url;
    });
  }

  window.VaultExpenses = {
    async list() {
      if (state.online) {
        const res = await fetch('/api/expenses', { credentials: 'same-origin', cache: 'no-store' });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(d.error || '加载失败');
        return Array.isArray(d.expenses) ? d.expenses : [];
      }
      return readExpenses();
    },
    async save(body, id) {
      if (state.online) {
        const res = await fetch(id ? '/api/expenses?id=' + encodeURIComponent(id) : '/api/expenses', {
          method: id ? 'PUT' : 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(d.error || '保存失败');
        return d;
      }
      const list = readExpenses();
      const at = new Date().toISOString();
      let item;
      if (id) {
        const idx = list.findIndex((x) => x.id === id);
        if (idx < 0) throw new Error('记录不存在');
        item = Object.assign({}, list[idx], body, { id, createdAt: list[idx].createdAt || at, updatedAt: at });
        list[idx] = item;
      } else {
        item = Object.assign({}, body, { id: crypto.randomUUID(), createdAt: at, updatedAt: at });
        list.push(item);
      }
      if (!writeExpenses(list)) throw new Error('本地存储失败，请检查剩余空间');
      const deleted = readExpenseDeleted();
      if (deleted[item.id]) { delete deleted[item.id]; writeExpenseDeleted(deleted); }
      return { ok: true, expense: item };
    },
    async remove(id) {
      if (state.online) {
        const res = await fetch('/api/expenses?id=' + encodeURIComponent(id), { method: 'DELETE', credentials: 'same-origin' });
        if (!res.ok) throw new Error('删除失败');
        return true;
      }
      const ok = writeExpenses(readExpenses().filter((x) => x.id !== id));
      if (ok) {
        const deleted = readExpenseDeleted();
        deleted[id] = new Date().toISOString();
        writeExpenseDeleted(deleted);
      }
      return ok;
    },
    async uploadImage(file) {
      if (state.online) {
        const fd = new FormData();
        fd.append('file', file);
        const res = await fetch('/api/upload', { method: 'POST', body: fd, credentials: 'same-origin' });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(d.error || '上传失败');
        return d.urls && d.urls[0];
      }
      // 离线壳：压缩成 dataURL 直接内嵌进记录
      return compressImage(file);
    },
  };
})();
