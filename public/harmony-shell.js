'use strict';
/* 卡带匣·公共桥接契约（网页端 <-> 鸿蒙壳）
 * 鸿蒙侧 javaScriptProxy 注册对象名必须是 HarmonyShell，方法签名与本文件对齐：
 *   HarmonyShell.openSettings() : void —— 重新打开服务器地址弹窗
 * 网页端一律通过 window.CVShell 访问，不直接引用 HarmonyShell。 */
(function () {
  var native = typeof window.HarmonyShell === 'object' && window.HarmonyShell !== null ? window.HarmonyShell : null;
  var api = {
    /** 是否运行在鸿蒙壳内（native 桥已注入） */
    isHarmony: !!native && typeof native.openSettings === 'function',
    /** 请求鸿蒙壳重新打开服务器地址设置弹窗；非鸿蒙环境为 no-op */
    openSettings: function () {
      if (api.isHarmony) native.openSettings();
    }
  };
  window.CVShell = api;
})();
