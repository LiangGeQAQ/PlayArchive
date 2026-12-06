/* 旧版网页端（PWA）遗留的 Service Worker 清理脚本。
 * 浏览器发现此文件更新后会安装并激活它，随后清空缓存并自我注销。 */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
    } catch { /* ignore */ }
    try { await self.registration.unregister(); } catch { /* ignore */ }
    try { await self.clients.claim(); } catch { /* ignore */ }
  })());
});
