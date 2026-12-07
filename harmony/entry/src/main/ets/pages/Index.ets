import { preferences } from '@kit.ArkData';
import { webview } from '@kit.ArkWeb';
import { common } from '@kit.AbilityKit';
import { promptAction } from '@kit.ArkUI';
import { fileIo } from '@kit.CoreFileKit';
import { http } from '@kit.NetworkKit';
import { util, url as Url } from '@kit.ArkTS';
import BuildProfile from '../../../../build/default/generated/profile/default/BuildProfile';
import { SettingsDialog } from './SettingsDialog';
import { WebFilePicker } from '../common/WebFilePicker';
import { RawfileInterceptor } from '../common/RawfileInterceptor';

const PREF_NAME = 'cv_settings';
const PREF_KEY = 'serverUrl';
const PREF_KEY_MODE = 'mode';
const PAPER = '#FBFCF9';
const CARD = '#FFFCF7';
const INK = '#172925';
const INK_SOFT = '#54685E';
const ACCENT = '#155947';
const ACCENT_ON = '#EAF6EC';
const SOFT_BTN = '#E7EEE9';
const CHIP = '#EFF3EE';
const DANGER = '#8C3B2E';
const DANGER_BG = '#F4E4DF';
const LOAD_TIMEOUT_MS = 15000;
const STASH_FILE = '/sync-stash.json';
const PREP_TIMEOUT_MS = 8000;
const FERRY_TIMEOUT_MS = 3000;
/* 离线页回调：把 {kind:"merge", base, offline} 交壳暂存（Index 用 runJavaScript 触发执行） */
const FERRY_JS = "(function(){try{if(window.HarmonyShell&&typeof window.HarmonyShell.mergeStashed==='function'){"
  + "var vl=window.VaultLibrary;var lib=(vl&&typeof vl.read==='function')?vl.read():localStorage.getItem('vault-library-v1');"
  + "if(lib){window.HarmonyShell.mergeStashed(JSON.stringify({kind:'merge',"
  + "base:localStorage.getItem('vault-sync-base-v1')||'',offline:lib}))}}}catch(e){}})()";

class HarmonyShellProxy {
  private openSettingsFn: () => void = () => {};
  private stashPersistFn: (payload: string) => void = () => {};
  private offlinePreparedFn: (payload: string) => void = () => {};
  private netTextFn: (url: string, cbId: string) => void = () => {};
  private netImageFn: (url: string, cbId: string) => void = () => {};
  private stash: string = '';

  constructor(fn: () => void, stashPersist: (payload: string) => void, offlinePrepared: (payload: string) => void,
    netText: (url: string, cbId: string) => void, netImage: (url: string, cbId: string) => void) {
    this.openSettingsFn = fn;
    this.stashPersistFn = stashPersist;
    this.offlinePreparedFn = offlinePrepared;
    this.netTextFn = netText;
    this.netImageFn = netImage;
  }

  /** 启动时从文件恢复暂存（内存镜像供 readStash 同步读） */
  setStash(text: string): void {
    this.stash = text;
  }

  openSettings(): void {
    this.openSettingsFn();
  }

  /** 在线页断开前快照回传（vault-bridge __vaultPrepareOffline 调用） */
  offlinePrepared(payload: string): void {
    this.stash = payload;
    this.stashPersistFn(payload);
    this.offlinePreparedFn(payload);
  }

  /** 离线页重连前工作集交壳暂存（FERRY_JS 调用） */
  mergeStashed(payload: string): void {
    this.stash = payload;
    this.stashPersistFn(payload);
  }

  readStash(): string {
    return this.stash;
  }

  /** 离线搜索文本请求（web shellFetchText 调用，原生联网无 CORS） */
  fetchText(url: string, cbId: string): void {
    this.netTextFn(url, cbId);
  }

  /** 离线封面图请求，返回 dataURL（web shellFetchImage 调用） */
  fetchImage(url: string, cbId: string): void {
    this.netImageFn(url, cbId);
  }

  clearStash(): void {
    this.stash = '';
    this.stashPersistFn('');
  }
}

@Entry
@Component
struct Index {
  @State serverUrl: string = '';
  @State offlineMode: boolean = false;
  @State loading: boolean = false;
  @State failed: boolean = false;
  @State failDetail: string = '';
  @State booted: boolean = false;
  @State canGoBack: boolean = false;
  private controller: webview.WebviewController = new webview.WebviewController();
  private dialog: CustomDialogController | null = null;
  private watchdog: number = -1;
  private interceptor: RawfileInterceptor = new RawfileInterceptor(getContext(this) as common.UIAbilityContext);
  private isRelease: boolean = false;
  private navToastAt: number = 0;
  private shellProxy: HarmonyShellProxy = new HarmonyShellProxy(() => {
    this.openSettings(false);
  }, (payload: string) => {
    this.persistStash(payload);
  }, (payload: string) => {
    this.onOfflinePrepared(payload);
  }, (url: string, cbId: string) => {
    this.netFetchAsync(url, cbId, false);
  }, (url: string, cbId: string) => {
    this.netFetchAsync(url, cbId, true);
  });
  private stashPath: string = '';
  private prepTimer: number = -1;
  private offlinePrepPending: boolean = false;

  aboutToAppear(): void {
    const ctx = getContext(this) as common.UIAbilityContext;
    this.isRelease = !BuildProfile.DEBUG;
    this.stashPath = ctx.filesDir + STASH_FILE;
    this.restoreStash();
    this.loadSettings();
  }

  aboutToDisappear(): void {
    this.clearWatchdog();
  }

  /** 启动恢复壳侧暂存：断开快照 / 待合并工作集未消费时，下次启动继续处理 */
  private restoreStash(): void {
    try {
      if (fileIo.accessSync(this.stashPath)) {
        const text = fileIo.readTextSync(this.stashPath);
        if (text.length > 0) {
          this.shellProxy.setStash(text);
        }
      }
    } catch (err) {
      /* 无暂存或读取失败，按空处理 */
    }
  }

  private persistStash(payload: string): void {
    try {
      if (payload.length === 0) {
        try {
          if (fileIo.accessSync(this.stashPath)) {
            fileIo.unlinkSync(this.stashPath);
          }
        } catch (err) {
          /* 删除失败不影响内存暂存 */
        }
        return;
      }
      const file = fileIo.openSync(this.stashPath,
        fileIo.OpenMode.READ_WRITE | fileIo.OpenMode.CREATE | fileIo.OpenMode.TRUNC);
      fileIo.writeSync(file.fd, payload);
      fileIo.closeSync(file);
    } catch (err) {
      /* 写文件失败：内存暂存仍有效，本次会话内同步可用 */
    }
  }

  onBackPress(): boolean {
    try {
      if ((this.offlineMode || this.serverUrl.length > 0) && this.controller.accessBackward()) {
        this.controller.backward();
        this.updateBackState();
        return true;
      }
    } catch (err) {
      /* Web 未挂载时按默认返回处理 */
    }
    return false;
  }

  /** 页面加载看门狗：连接挂起（如 IPv6 不可达）时 onErrorReceive 不会触发，
   *  没有它就会一直停在加载遮罩上，连设置和离线模式都点不到。 */
  private armWatchdog(): void {
    this.clearWatchdog();
    this.watchdog = setTimeout(() => {
      this.watchdog = -1;
      if (this.loading && !this.failed) {
        this.loading = false;
        this.failed = true;
        this.failDetail = this.offlineMode
          ? '离线页面加载超时，安装包里的离线资源可能不完整。'
          : '连接超时（15 秒无响应）。服务器可能没开机，或当前网络访问不到这个地址。';
      }
    }, LOAD_TIMEOUT_MS);
  }

  private clearWatchdog(): void {
    if (this.watchdog >= 0) {
      clearTimeout(this.watchdog);
      this.watchdog = -1;
    }
  }

  /** 刷新原生返回键可见性（Web 历史可回退时显示左上角返回键，2in1/平板无返回手势场景兜底） */
  private updateBackState(): void {
    try {
      this.canGoBack = this.controller.accessBackward();
    } catch (err) {
      this.canGoBack = false;
    }
  }

  /** 桥接联网请求：release 构建限制为不可用；debug 仅放行 Steam 相关域名 */
  private netAllowed(url: string): string {
    if (this.isRelease) {
      return '当前版本不支持离线联网搜索';
    }
    let host = '';
    let isHttps = false;
    try {
      const u = new Url.URL(url);
      host = u.hostname;
      isHttps = u.protocol === 'https:';
    } catch (err) {
      return '地址无效';
    }
    if (!isHttps) {
      return '仅支持 HTTPS 地址';
    }
    const ok = host === 'store.steampowered.com' || host === 'api.steampowered.com'
      || host.endsWith('.steamstatic.com') || host.endsWith('.steamcdn-a.akamaihd.net');
    return ok ? '' : '不支持的站点';
  }

  private async netFetchAsync(url: string, cbId: string, asImage: boolean): Promise<void> {
    const err = this.netAllowed(url);
    if (err.length > 0) {
      this.netRespond(cbId, false, err);
      return;
    }
    const session = http.createHttp();
    try {
      const resp = await session.request(url, {
        method: http.RequestMethod.GET,
        expectDataType: asImage ? http.HttpDataType.ARRAY_BUFFER : http.HttpDataType.STRING,
        connectTimeout: 8000,
        readTimeout: 15000
      });
      if (resp.responseCode >= 200 && resp.responseCode < 300) {
        if (asImage) {
          const buf = resp.result instanceof ArrayBuffer ? resp.result : new ArrayBuffer(0);
          const b64 = new util.Base64Helper().encodeToStringSync(new Uint8Array(buf));
          const ct = url.endsWith('.png') ? 'image/png' : 'image/jpeg';
          this.netRespond(cbId, true, 'data:' + ct + ';base64,' + b64);
        } else {
          this.netRespond(cbId, true, typeof resp.result === 'string' ? resp.result : '');
        }
      } else {
        this.netRespond(cbId, false, 'HTTP ' + resp.responseCode);
      }
    } catch (err) {
      this.netRespond(cbId, false, '网络请求失败');
    }
    session.destroy();
  }

  private netRespond(cbId: string, ok: boolean, payload: string): void {
    const js = 'window.__cvNetReceive&&window.__cvNetReceive(' + JSON.stringify(cbId) + ','
      + (ok ? 'true' : 'false') + ',' + JSON.stringify(payload) + ')';
    try {
      this.controller.runJavaScript(js);
    } catch (err) {
      /* 页面已跳转时静默丢弃 */
    }
  }

  /** release 构建限制外部网页跳转：仅放行离线壳与已配置服务器同源地址 */
  private blockExternalNav(rawUrl: string): boolean {
    if (!this.isRelease) {
      return false;
    }
    if (!/^https?:/i.test(rawUrl)) {
      return false;
    }
    let origin = '';
    try {
      origin = new Url.URL(rawUrl).origin;
    } catch (err) {
      return false;
    }
    let homeOrigin = '';
    try {
      homeOrigin = new Url.URL(RawfileInterceptor.homeUrl()).origin;
    } catch (err) {
      /* 解析失败不拦截 */
    }
    if (origin === homeOrigin) {
      return false;
    }
    if (this.serverUrl.length > 0) {
      let srvOrigin = '';
      try {
        srvOrigin = new Url.URL(this.serverUrl).origin;
      } catch (err) {
        /* 服务器地址非法时不放行 */
      }
      if (origin === srvOrigin) {
        return false;
      }
    }
    const now = Date.now();
    if (now - this.navToastAt > 3000) {
      this.navToastAt = now;
      promptAction.showToast({ message: '发布版本已限制外部网页跳转' });
    }
    return true;
  }

  /** 刷新原生返回键可见性（Web 历史可回退时显示左上角返回键，2in1/平板无返回手势场景兜底） */
  private async loadSettings(): Promise<void> {
    const ctx = getContext(this) as common.UIAbilityContext;
    try {
      const pref = await preferences.getPreferences(ctx, { name: PREF_NAME });
      const saved = pref.getSync(PREF_KEY, '') as string;
      const mode = pref.getSync(PREF_KEY_MODE, '') as string;
      if (saved.length > 0) {
        this.serverUrl = saved;
      }
      if (mode === 'offline') {
        this.offlineMode = true;
      } else if (saved.length > 0) {
        this.loading = true;
        this.armWatchdog();
      } else {
        this.openSettings(true);
      }
    } catch (err) {
      if (this.serverUrl.length === 0) {
        this.openSettings(true);
      }
    } finally {
      this.booted = true;
    }
  }

  /** 进入离线模式：在线状态先做断开快照（在线页抓服务器库 + 封面回传壳），再切换 */
  private async enterOffline(): Promise<void> {
    if (this.serverUrl.length > 0 && !this.offlineMode) {
      this.prepareOfflineSnapshot();
      return;
    }
    this.finishEnterOffline();
  }

  /** 触发在线页 __vaultPrepareOffline：成功走 onOfflinePrepared，失败/超时兜底直接切换 */
  private prepareOfflineSnapshot(): void {
    this.offlinePrepPending = true;
    this.prepTimer = setTimeout(() => {
      this.onOfflinePrepared('');
    }, PREP_TIMEOUT_MS);
    try {
      this.controller.runJavaScript('window.__vaultPrepareOffline&&window.__vaultPrepareOffline()');
    } catch (err) {
      this.onOfflinePrepared('');
    }
  }

  /** 快照回传/超时后的统一入口：清掉空快照避免陈旧数据，再执行切换 */
  private onOfflinePrepared(payload: string): void {
    if (!this.offlinePrepPending) {
      return;
    }
    this.offlinePrepPending = false;
    clearTimeout(this.prepTimer);
    if (payload.length === 0) {
      this.shellProxy.clearStash();
    }
    this.finishEnterOffline();
  }

  private async finishEnterOffline(): Promise<void> {
    this.offlineMode = true;
    this.failed = false;
    this.failDetail = '';
    this.loading = true;
    this.armWatchdog();
    this.canGoBack = false;
    const ctx = getContext(this) as common.UIAbilityContext;
    try {
      const pref = await preferences.getPreferences(ctx, { name: PREF_NAME });
      await pref.put(PREF_KEY_MODE, 'offline');
      await pref.flush();
    } catch (err) {
      promptAction.showToast({ message: '离线状态保存失败，重启后可能需要重新选择' });
    }
  }

  private openSettings(firstRun: boolean): void {
    this.dialog = new CustomDialogController({
      builder: SettingsDialog({
        currentUrl: this.serverUrl,
        firstRun: firstRun,
        allowOffline: !this.offlineMode,
        onSave: (url: string) => {
          this.applyUrl(url);
        },
        onSkip: () => {
          this.enterOffline();
        },
        onOffline: () => {
          this.enterOffline();
        }
      }),
      autoCancel: !firstRun,
      alignment: DialogAlignment.Center,
      customStyle: true
    });
    if (this.dialog !== null) {
      this.dialog.open();
    }
  }

  /** 保存地址并连接：离线状态先把离线工作集搬运到壳暂存，再切换到在线页（loadOnce 时合并回服务器） */
  private async applyUrl(url: string): Promise<void> {
    const wasOffline: boolean = this.offlineMode;
    const hadWeb: boolean = wasOffline || this.serverUrl.length > 0;
    if (wasOffline) {
      await this.collectOfflineWork();
    }
    this.serverUrl = url;
    this.offlineMode = false;
    this.failed = false;
    this.failDetail = '';
    const ctx = getContext(this) as common.UIAbilityContext;
    try {
      const pref = await preferences.getPreferences(ctx, { name: PREF_NAME });
      await pref.put(PREF_KEY, url);
      await pref.put(PREF_KEY_MODE, 'online');
      await pref.flush();
    } catch (err) {
      promptAction.showToast({ message: '地址保存失败，重启后可能需要重新填写' });
    }
    /* 在线页原地换地址时 src 绑定不触发重载（实测停留旧页且菜单失灵），显式 loadUrl；
       离线→在线由分支切换重建 Web，不需要额外加载 */
    if (!wasOffline && hadWeb) {
      this.reload();
      return;
    }
    this.loading = true;
    this.armWatchdog();
  }

  /** 在离线页执行搬运脚本（mergeStashed 同步回调壳），带超时兜底 */
  private async collectOfflineWork(): Promise<void> {
    try {
      await Promise.race([
        this.controller.runJavaScript(FERRY_JS),
        new Promise<void>((resolve) => {
          setTimeout(() => {
            resolve();
          }, FERRY_TIMEOUT_MS);
        })
      ]);
    } catch (err) {
      /* 页面未就绪时放弃搬运，离线数据留在本机 */
    }
  }

  private reload(): void {
    if (this.serverUrl.length === 0) {
      this.failed = true;
      this.loading = false;
      this.failDetail = '还没有服务器地址，先设置一个地址。';
      return;
    }
    this.failed = false;
    this.failDetail = '';
    this.loading = true;
    this.armWatchdog();
    try {
      this.controller.loadUrl(this.serverUrl);
    } catch (err) {
      this.failed = true;
      this.loading = false;
      this.failDetail = '地址格式不正确，无法打开。';
    }
  }

  /** 失败页的“重试”要区分在线/离线：离线模式下没有 serverUrl 也要能重载离线壳。 */
  private retry(): void {
    if (this.offlineMode) {
      this.failed = false;
      this.failDetail = '';
      this.loading = true;
      this.armWatchdog();
      try {
        this.controller.loadUrl(RawfileInterceptor.homeUrl());
      } catch (err) {
        this.failed = true;
        this.loading = false;
        this.failDetail = '离线页面无法打开。';
      }
      return;
    }
    this.reload();
  }

  @Builder
  SetupView() {
    Column({ space: 18 }) {
      Image($r('app.media.app_icon'))
        .width(76)
        .height(76)
        .borderRadius(18)
      Column({ space: 6 }) {
        Text('游藏 PlayArchive')
          .fontSize(26)
          .fontWeight(FontWeight.Bold)
          .fontColor(INK)
        Text('还差一步：填写服务器地址')
          .fontSize(14)
          .fontColor(INK_SOFT)
          .textAlign(TextAlign.Center)
      }
      Column({ space: 12 }) {
        Button('设置服务器地址')
          .height(46)
          .width('100%')
          .backgroundColor(ACCENT)
          .fontColor(ACCENT_ON)
          .accessibilityText('设置服务器地址')
          .onClick(() => {
            this.openSettings(true);
          })
        Button('离线使用')
          .height(46)
          .width('100%')
          .backgroundColor(SOFT_BTN)
          .fontColor(INK)
          .accessibilityText('离线使用，不连接服务器')
          .onClick(() => {
            this.enterOffline();
          })
      }
      .width('100%')
      .constraintSize({ maxWidth: 280 })
      Text('服务器没开机也能先离线记，之后在设置里随时连回来。')
        .fontSize(12)
        .lineHeight(18)
        .fontColor(INK_SOFT)
        .textAlign(TextAlign.Center)
        .constraintSize({ maxWidth: 300 })
    }
    .width('100%')
    .height('100%')
    .padding({ left: 24, right: 24, top: 24, bottom: 24 })
    .justifyContent(FlexAlign.Center)
    .backgroundColor(PAPER)
  }

  @Builder
  FailView() {
    Column({ space: 16 }) {
      Stack({ alignContent: Alignment.Center }) {
        Text('!')
          .fontSize(26)
          .fontWeight(FontWeight.Bold)
          .fontColor(DANGER)
          .accessibilityLevel('no')
      }
      .width(54)
      .height(54)
      .backgroundColor(DANGER_BG)
      .borderRadius(27)
      .accessibilityLevel('no')

      Column({ space: 6 }) {
        Text(this.offlineMode ? '离线页打不开' : '连不上服务器')
          .fontSize(20)
          .fontWeight(FontWeight.Bold)
          .fontColor(INK)
          .textAlign(TextAlign.Center)
        Text(this.failDetail.length > 0
          ? this.failDetail
          : '检查手机和 NAS 是否在同一网络，或服务器地址是否写错。')
          .fontSize(13)
          .lineHeight(20)
          .fontColor(INK_SOFT)
          .textAlign(TextAlign.Center)
          .maxLines(5)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
      }
      .width('100%')

      if (!this.offlineMode && this.serverUrl.length > 0) {
        Text(this.serverUrl)
          .fontSize(12)
          .fontColor(INK_SOFT)
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
          .textAlign(TextAlign.Center)
          .width('100%')
          .padding({ left: 10, right: 10, top: 7, bottom: 7 })
          .backgroundColor(CHIP)
          .borderRadius(8)
      }

      Column({ space: 10 }) {
        Button('重试')
          .height(46)
          .width('100%')
          .backgroundColor(ACCENT)
          .fontColor(ACCENT_ON)
          .accessibilityText('重新连接')
          .onClick(() => {
            this.retry();
          })
        Row({ space: 10 }) {
          Button('修改地址')
            .layoutWeight(1)
            .height(46)
            .backgroundColor(SOFT_BTN)
            .fontColor(INK)
            .accessibilityText('修改服务器地址')
            .onClick(() => {
              this.openSettings(false);
            })
          if (!this.offlineMode) {
            Button('离线使用')
              .layoutWeight(1)
              .height(46)
              .backgroundColor(SOFT_BTN)
              .fontColor(INK)
              .accessibilityText('切换到离线模式')
              .onClick(() => {
                this.enterOffline();
              })
          }
        }
        .width('100%')
      }
      .width('100%')
    }
    .width('90%')
    .constraintSize({ maxWidth: 420 })
    .padding(24)
    .backgroundColor(CARD)
    .borderRadius(18)
    .shadow({ radius: 24, color: '#22000000', offsetY: 8 })
  }

  @Builder
  VaultWeb(src: string) {
    Web({ src: src, controller: this.controller })
      .width('100%')
      .height('100%')
      .javaScriptAccess(true)
      .domStorageAccess(true)
      .onlineImageAccess(true)
      .fileAccess(false)
      .geolocationAccess(false)
      .multiWindowAccess(false)
      .zoomAccess(false)
      .onLoadIntercept((event) => {
        return this.blockExternalNav(event.data.getRequestUrl());
      })
      .javaScriptProxy({
        object: this.shellProxy,
        name: 'HarmonyShell',
        methodList: ['openSettings', 'offlinePrepared', 'readStash', 'clearStash', 'mergeStashed', 'fetchText', 'fetchImage'],
        controller: this.controller
      })
      .onPageBegin(() => {
        this.loading = true;
        this.armWatchdog();
      })
      .onPageEnd(() => {
        this.clearWatchdog();
        this.loading = false;
        this.failed = false;
        this.failDetail = '';
        this.updateBackState();
      })
      .onErrorReceive((event) => {
        if (event.request.isMainFrame()) {
          this.clearWatchdog();
          this.failed = true;
          this.loading = false;
          const info: string = event.error.getErrorInfo();
          this.failDetail = info.length > 0 ? info : '无法打开服务器地址。';
        }
      })
      .onHttpErrorReceive((event) => {
        if (event.request.isMainFrame() && event.response.getResponseCode() >= 400) {
          this.clearWatchdog();
          this.failed = true;
          this.loading = false;
          this.failDetail = '服务器返回 ' + event.response.getResponseCode() + '，请检查地址或服务状态。';
        }
      })
      .onShowFileSelector((event: OnShowFileSelectorEvent): boolean => {
        if (event.fileSelector.isCapture()) {
          return false;
        }
        const acceptTypes: Array<string> = event.fileSelector.getAcceptType();
        if (WebFilePicker.isImageAccept(acceptTypes)) {
          WebFilePicker.pickPhotos(event.result);
        } else {
          WebFilePicker.pickDocuments(event.result, acceptTypes);
        }
        return true;
      })
  }

  /** 离线壳：额外挂 rawfile 拦截器（onInterceptRequest 返回 null 会丢弃请求，故仅离线分支挂载） */
  @Builder
  OfflineVaultWeb() {
    Web({ src: RawfileInterceptor.homeUrl(), controller: this.controller })
      .width('100%')
      .height('100%')
      .javaScriptAccess(true)
      .domStorageAccess(true)
      .onlineImageAccess(true)
      .fileAccess(false)
      .geolocationAccess(false)
      .multiWindowAccess(false)
      .zoomAccess(false)
      .onLoadIntercept((event) => {
        return this.blockExternalNav(event.data.getRequestUrl());
      })
      .javaScriptProxy({
        object: this.shellProxy,
        name: 'HarmonyShell',
        methodList: ['openSettings', 'offlinePrepared', 'readStash', 'clearStash', 'mergeStashed', 'fetchText', 'fetchImage'],
        controller: this.controller
      })
      .onInterceptRequest((event: OnInterceptRequestEvent) => {
        return this.interceptor.intercept(event.request.getRequestUrl());
      })
      .onPageBegin(() => {
        this.loading = true;
        this.armWatchdog();
      })
      .onPageEnd(() => {
        this.clearWatchdog();
        this.loading = false;
        this.failed = false;
        this.failDetail = '';
        this.updateBackState();
      })
      .onErrorReceive((event) => {
        if (event.request.isMainFrame()) {
          this.clearWatchdog();
          this.failed = true;
          this.loading = false;
          const info: string = event.error.getErrorInfo();
          this.failDetail = info.length > 0 ? info : '离线页面无法打开。';
        }
      })
      .onShowFileSelector((event: OnShowFileSelectorEvent): boolean => {
        if (event.fileSelector.isCapture()) {
          return false;
        }
        const acceptTypes: Array<string> = event.fileSelector.getAcceptType();
        if (WebFilePicker.isImageAccept(acceptTypes)) {
          WebFilePicker.pickPhotos(event.result);
        } else {
          WebFilePicker.pickDocuments(event.result, acceptTypes);
        }
        return true;
      })
  }

  build() {
    Stack({ alignContent: Alignment.BottomEnd }) {
      if (this.offlineMode) {
        this.OfflineVaultWeb()
      } else if (this.serverUrl.length > 0) {
        this.VaultWeb(this.serverUrl)
      } else if (this.booted) {
        this.SetupView()
      }

      if (this.loading && (this.offlineMode || this.serverUrl.length > 0) && !this.failed) {
        Column({ space: 12 }) {
          LoadingProgress()
            .width(40)
            .height(40)
            .color(ACCENT)
          Text(this.offlineMode ? '正在打开离线库…' : '正在连接服务器…')
            .fontSize(13)
            .fontColor(INK_SOFT)
        }
        .width('100%')
        .height('100%')
        .justifyContent(FlexAlign.Center)
        .backgroundColor(PAPER)
      }

      if (this.failed) {
        Column() {
          this.FailView()
        }
        .width('100%')
        .height('100%')
        .padding({ left: 16, right: 16, top: 24, bottom: 24 })
        .justifyContent(FlexAlign.Center)
        .backgroundColor(PAPER)
      }

      if (this.canGoBack && (this.offlineMode || this.serverUrl.length > 0) && !this.loading && !this.failed) {
        Button({ type: ButtonType.Circle, stateEffect: true }) {
          Text('‹')
            .fontSize(28)
            .fontWeight(FontWeight.Bold)
            .fontColor(INK)
        }
        .width(44)
        .height(44)
        .backgroundColor('#E6FBFCF9')
        .border({ width: 1, color: '#22172925' })
        .shadow({ radius: 10, color: '#26000000', offsetY: 2 })
        .position({ x: 12, y: 12 })
        .accessibilityText('返回上一页')
        .onClick(() => {
          try {
            this.controller.backward();
          } catch (err) {
            /* Web 未挂载时忽略 */
          }
        })
      }
    }
    .width('100%')
    .height('100%')
    .backgroundColor(PAPER)
  }
}
