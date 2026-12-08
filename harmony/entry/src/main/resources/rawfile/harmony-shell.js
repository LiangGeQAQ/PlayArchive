'use strict';
/* 卡带匣·公共桥接契约（网页端 <-> 鸿蒙壳）
 * 鸿蒙侧 javaScriptProxy 注册对象名必须是 HarmonyShell，方法签名与本文件对齐：
 *   HarmonyShell.openSettings() : void —— 重新打开服务器地址弹窗
 *   HarmonyShell.readStash() : string —— 读壳侧同步暂存（空串=无）
 *   HarmonyShell.clearStash() : void —— 清空暂存
 *   HarmonyShell.offlinePrepared(payload : string) : void —— 断开前快照回传（vault-bridge 调用）
 *   HarmonyShell.mergeStashed(payload : string) : void —— 重连前离线工作集交壳暂存（壳用 runJavaScript 触发网页调用）
 * 网页端一律通过 window.CVShell 访问，不直接引用 HarmonyShell。
 * 暂存内容：JSON 字符串 {kind:"offline"|"merge", ...}，由 vault-bridge.js 的 syncStash 消费，
 * 壳只做字符串搬运，不解析。 */
(function () {
  var native = typeof window.HarmonyShell === 'object' && window.HarmonyShell !== null ? window.HarmonyShell : null;
  var api = {
    /** 是否运行在鸿蒙壳内（native 桥已注入） */
    isHarmony: !!native && typeof native.openSettings === 'function',
    /** 请求鸿蒙壳重新打开服务器地址设置弹窗；非鸿蒙环境为 no-op */
    openSettings: function () {
      if (api.isHarmony) native.openSettings();
    },
    /** 已配置的服务器地址（离线壳按需从服务器现拉封面等资源用）；未配置返回空串 */
    serverOrigin: function () {
      try {
        if (native && typeof native.serverOrigin === 'function') return String(native.serverOrigin() || '');
      } catch (e) { /* ignore */ }
      return '';
    },
    /** 导出文本到用户选择的位置（系统保存对话框）；返回 false 表示当前环境不支持（退回浏览器下载） */
    saveFile: function (name, content) {
      try {
        if (native && typeof native.saveFile === 'function') {
          native.saveFile(String(name || ''), String(content || ''));
          return true;
        }
      } catch (e) { /* ignore */ }
      return false;
    },
    /** 用系统浏览器打开外链；返回 false 表示当前环境不支持（网页端自行新标签打开） */
    openExternal: function (url) {
      try {
        if (native && typeof native.openExternal === 'function' && /^https?:\/\//i.test(String(url || ''))) {
          native.openExternal(String(url));
          return true;
        }
      } catch (e) { /* ignore */ }
      return false;
    },
    /** 打开应用市场详情页（鸿蒙应用更新只能走应用市场）；非鸿蒙为 no-op */
    openAppMarket: function () {
      try {
        if (native && typeof native.openAppMarket === 'function') native.openAppMarket();
      } catch (e) { /* ignore */ }
    },
    /** 网页通知壳：历史记录变化，刷新原生返回键可见性 */
    navChanged: function () {
      try {
        if (native && typeof native.navChanged === 'function') native.navChanged();
      } catch (e) { /* ignore */ }
    },
    /** 应用版本号（app.json5 的 versionName）；非鸿蒙或读取失败返回空串 */
    appVersion: function () {
      try {
        if (native && typeof native.appVersion === 'function') return String(native.appVersion() || '');
      } catch (e) { /* ignore */ }
      return '';
    },
    /** 读壳侧同步暂存；非鸿蒙环境恒为空串 */
    readStash: function () {
      try {
        if (native && typeof native.readStash === 'function') return String(native.readStash() || '');
      } catch (e) { /* ignore */ }
      return '';
    },
    /** 清空壳侧同步暂存；非鸿蒙环境为 no-op */
    clearStash: function () {
      try {
        if (native && typeof native.clearStash === 'function') native.clearStash();
      } catch (e) { /* ignore */ }
    }
  };
  window.CVShell = api;
})();
