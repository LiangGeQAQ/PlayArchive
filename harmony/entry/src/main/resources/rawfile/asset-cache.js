'use strict';
/* 离线资源缓存（LRU，localStorage）：只存实际用到的封面/卡面图。
 * 键 = 页面加载同款 URL（如 'library/art/x.webp'、'/api/image-proxy?url=…'），
 * 与 VaultOfflineCover.resolve / card-face loadArt 的查找键一致。
 * 由 card-face 的按需回填（服务端现拉）与自动找封面结果写入；超上限淘汰最久未用。 */
(function () {
  var KEY = 'vault-asset-cache-v1';
  var LEGACY = 'vault-offline-covers-v1';
  var LIMIT = 8 * 1024 * 1024;
  var MAX_ENTRY = 2 * 1024 * 1024;
  var map = new Map();
  var bytes = 0;
  var flushTimer = 0;

  function put(url, data) {
    if (typeof url !== 'string' || !url || typeof data !== 'string' || !data) return false;
    if (data.length > MAX_ENTRY) return false;
    var old = map.get(url);
    if (old) bytes -= url.length + old.d.length;
    map.set(url, { d: data, at: Date.now() });
    bytes += url.length + data.length;
    while (bytes > LIMIT && map.size) {
      var oldKey = '';
      var oldAt = Infinity;
      map.forEach(function (e, k) { if (e.at < oldAt) { oldAt = e.at; oldKey = k; } });
      var gone = map.get(oldKey);
      map.delete(oldKey);
      bytes -= oldKey.length + (gone ? gone.d.length : 0);
    }
    scheduleFlush();
    return true;
  }

  function get(url) {
    var e = map.get(typeof url === 'string' ? url : '');
    if (!e) return '';
    e.at = Date.now();
    scheduleFlush();
    return e.d;
  }

  function flush() {
    try {
      var out = {};
      map.forEach(function (e, k) { out[k] = e; });
      localStorage.setItem(KEY, JSON.stringify({ map: out }));
    } catch (e) { /* 配额不足则放弃持久化，内存缓存仍生效 */ }
  }

  function scheduleFlush() {
    if (flushTimer) return;
    flushTimer = setTimeout(function () { flushTimer = 0; flush(); }, 600);
  }

  try {
    var raw = localStorage.getItem(KEY);
    if (raw) {
      var obj = JSON.parse(raw);
      if (obj && obj.map && typeof obj.map === 'object') {
        Object.keys(obj.map).forEach(function (k) {
          var e = obj.map[k];
          if (e && typeof e.d === 'string' && e.d) {
            map.set(k, { d: e.d, at: Number(e.at) || 0 });
            bytes += k.length + e.d.length;
          }
        });
      }
    }
  } catch (e) { /* ignore */ }

  /* 兼容旧版断开预取（vault-offline-covers-v1）：并入 LRU 后清掉旧键 */
  try {
    var legacy = localStorage.getItem(LEGACY);
    if (legacy) {
      var old = JSON.parse(legacy);
      if (old && typeof old === 'object') {
        Object.keys(old).forEach(function (k) { if (typeof old[k] === 'string' && old[k]) put(k, old[k]); });
      }
      localStorage.removeItem(LEGACY);
      scheduleFlush();
    }
  } catch (e) { /* ignore */ }

  window.VaultAssetCache = {
    get: get,
    put: put,
    keys: function () { return Array.from(map.keys()); },
    size: function () { return map.size; },
    bytes: function () { return bytes; },
    limit: LIMIT,
  };
})();
