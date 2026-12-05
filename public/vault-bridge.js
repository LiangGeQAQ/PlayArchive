/* Web bridge for the NSVault web build.
 * Replaces the Android/Tauri native bridge:
 *  - library persistence -> /api/vault (server side JSON) + localStorage mirror
 *  - file export/import -> browser download / picker
 *  - sounds -> bundled files or user-picked data URLs
 *  - login -> existing /api/login session
 */
(function () {
  'use strict';
  // 旧版网页端注册过 Service Worker，先清掉，避免老缓存盖住新界面。
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister())).catch(() => {});
    if (window.caches && caches.keys) caches.keys().then((keys) => keys.forEach((k) => caches.delete(k))).catch(() => {});
  }
  const STORAGE_KEY = 'vault-library-v1';
  const state = { json: null, booted: false };
  let saveTimer = null;
  let pending = null;

  const api = {
    async session() {
      const res = await fetch('/api/session', { credentials: 'same-origin', cache: 'no-store' });
      if (!res.ok) return { authRequired: false, signedIn: false };
      return res.json().catch(() => ({ authRequired: false, signedIn: false }));
    },
    async load() {
      const res = await fetch('/api/vault', { credentials: 'same-origin', cache: 'no-store' });
      if (res.status === 401) return { unauthorized: true };
      if (!res.ok) return { error: res.status };
      const text = await res.text();
      return { text };
    },
    async save(json) {
      const res = await fetch('/api/vault', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: json,
        keepalive: true,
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
          <strong style="font-size:18px;letter-spacing:-.4px">NS Vault · 卡带收藏室</strong>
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
    let info = { authRequired: false, signedIn: true };
    try { info = await api.session(); } catch { /* offline: fall back to local */ }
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
    try {
      const r = await api.load();
      if (r.text !== undefined) {
        state.json = r.text;
        try { localStorage.setItem(STORAGE_KEY, r.text); } catch { /* ignore quota */ }
      }
    } catch { /* offline */ }
    state.booted = true;
    return state.json;
  }

  function showLogin(force) {
    if (document.getElementById('vaultLogin')) return;
    loginOverlay(() => location.reload());
  }

  function scheduleSave(json) {
    pending = json;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 450);
  }

  function flush(keepalive) {
    if (pending == null) return;
    const json = pending;
    pending = null;
    api.save(json).catch(() => {});
  }

  window.addEventListener('pagehide', () => flush(true));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush(true);
  });

  window.VaultLibrary = {
    version() { return '0.4.0-web'; },
    checkUpdate(auto) {
      if (typeof window.updateStatus === 'function') {
        setTimeout(() => window.updateStatus(JSON.stringify({ state: 'current' })), auto ? 600 : 300);
      }
    },
    installUpdate() { /* web 版无自更新 */ },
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
      const blob = new Blob([text], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'nsvault-backup-' + new Date().toISOString().slice(0, 10) + '.json';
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
  };
})();
