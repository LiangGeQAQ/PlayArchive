import { preferences } from '@kit.ArkData';
import { webview } from '@kit.ArkWeb';
import { common, bundleManager } from '@kit.AbilityKit';
import { promptAction } from '@kit.ArkUI';
import { fileIo, picker } from '@kit.CoreFileKit';
import { http } from '@kit.NetworkKit';
import { util, url as Url } from '@kit.ArkTS';
import { SettingsDialog } from './SettingsDialog';
import { WebFilePicker } from '../common/WebFilePicker';
import { RawfileInterceptor } from '../common/RawfileInterceptor';

const PREF_NAME = 'cv_settings';
const PREF_KEY = 'serverUrl';
const PREF_KEY_BACKUP = 'serverUrlBackup';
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
  + "var ex=localStorage.getItem('vault-expenses-v1')||'[]';"
  + "var exb=localStorage.getItem('vault-expenses-base-v1')||'[]';"
  + "var exd=localStorage.getItem('vault-expenses-deleted-v1')||'{}';"
  + "if(lib||ex!=='[]'||exd!=='{}'){window.HarmonyShell.mergeStashed(JSON.stringify({kind:'merge',"
  + "base:localStorage.getItem('vault-sync-base-v1')||'',offline:lib||'',expenses:ex,expensesBase:exb,expensesDeleted:exd}))}}}catch(e){}})()";

class HarmonyShellProxy {
  private openSettingsFn: () => void = () => {};
  private stashPersistFn: (payload: string) => void = () => {};
  private offlinePreparedFn: (payload: string) => void = () => {};
  private netTextFn: (url: string, cbId: string) => void = () => {};
  private netImageFn: (url: string, cbId: string) => void = () => {};
  private serverOriginFn: () => string = () => '';
  private openExternalFn: (url: string) => void = () => {};
  private openAppMarketFn: () => void = () => {};
  private navChangedFn: () => void = () => {};
  private saveFileFn: (name: string, content: string) => void = () => {};
  private stash: string = '';

  constructor(fn: () => void, stashPersist: (payload: string) => void, offlinePrepared: (payload: string) => void,
    netText: (url: string, cbId: string) => void, netImage: (url: string, cbId: string) => void,
    serverOrigin: () => string = () => '', saveFile: (name: string, content: string) => void = () => {},
    openExternal: (url: string) => void = () => {},
    openAppMarket: () => void = () => {},
    navChanged: () => void = () => {}) {
    this.openSettingsFn = fn;
    this.stashPersistFn = stashPersist;
    this.offlinePreparedFn = offlinePrepared;
    this.netTextFn = netText;
    this.netImageFn = netImage;
    this.serverOriginFn = serverOrigin;
    this.saveFileFn = saveFile;
    this.openExternalFn = openExternal;
    this.openAppMarketFn = openAppMarket;
    this.navChangedFn = navChanged;
  }

  /** 启动时从文件恢复暂存（内存镜像供 readStash 同步读） */
  setStash(text: string): void {
    this.stash = text;
  }

  openSettings(): void {
    this.openSettingsFn();
  }

  /** 导出文本到用户选择的位置（系统保存对话框；WebView 内 a[download] 无反应） */
  saveFile(name: string, content: string): void {
    this.saveFileFn(name, content);
  }

  /** 用系统浏览器打开外部链接（App 内 WebView 不跳转） */
  openExternal(url: string): void {
    this.openExternalFn(url);
  }

  /** 打开应用市场详情页（鸿蒙不允许应用内自更新，更新必须走应用市场） */
  openAppMarket(): void {
    this.openAppMarketFn();
  }

  /** 网页历史变化（pushState/popstate）→ 刷新原生返回键 */
  navChanged(): void {
    this.navChangedFn();
  }

  /** 应用版本号（AppScope/app.json5 的 versionName，随发布版本自动更新） */
  appVersion(): string {
    try {
      const info = bundleManager.getBundleInfoForSelfSync(bundleManager.BundleFlag.GET_BUNDLE_INFO_DEFAULT);
      return String(info.versionName || '');
    } catch (err) {
      return '';
    }
  }

  /** 已配置服务器地址（离线壳按需从服务器现拉封面等资源用；未配置返回空串） */
  serverOrigin(): string {
    return this.serverOriginFn();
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
  @State backupUrl: string = '';
  @State offlineMode: boolean = false;
  @State loading: boolean = false;
  @State failed: boolean = false;
  @State failDetail: string = '';
  /** 本次导航是否已收到主框架错误：onPageEnd 不能无条件清掉失败态，否则会露出白页 */
  private navError: boolean = false;
  @State booted: boolean = false;
  @State canGoBack: boolean = false;
  private controller: webview.WebviewController = new webview.WebviewController();
  private dialog: CustomDialogController | null = null;
  private watchdog: number = -1;
  private backStateTimer: number = -1;
  private interceptor: RawfileInterceptor = new RawfileInterceptor(getContext(this) as common.UIAbilityContext);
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
  }, () => this.serverUrl, (name: string, content: string) => {
    this.saveTextToUser(name, content);
  }, (url: string) => {
    this.openExternalUrl(url);
  }, () => {
    this.openAppMarketDetail();
  }, () => {
    this.scheduleBackState();
  });
  private stashPath: string = '';
  private prepTimer: number = -1;
  private offlinePrepPending: boolean = false;

  aboutToAppear(): void {
    const ctx = getContext(this) as common.UIAbilityContext;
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
        this.scheduleBackState();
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
        this.navError = true;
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

  /** 网页侧历史变化后延迟刷新，等 ArkWeb 的历史栈更新完 */
  private scheduleBackState(): void {
    if (this.backStateTimer >= 0) {
      clearTimeout(this.backStateTimer);
    }
    this.backStateTimer = setTimeout(() => {
      this.backStateTimer = -1;
      this.updateBackState();
    }, 80);
  }

  /** 刷新原生返回键可见性（Web 历史可回退时显示左上角返回键，2in1/平板无返回手势场景兜底） */
  private updateBackState(): void {
    try {
      this.canGoBack = this.controller.accessBackward();
    } catch (err) {
      this.canGoBack = false;
    }
  }

  /** 桥接联网请求：仅校验 URL 合法性（http/https） */
  private netAllowed(url: string): string {
    try {
      const u = new Url.URL(url);
      if (u.protocol !== 'https:' && u.protocol !== 'http:') {
        return '仅支持 HTTP/HTTPS 地址';
      }
    } catch (err) {
      return '地址无效';
    }
    return '';
  }

  /** 跳应用市场详情页：优先 store:// 深链（ohos.want.action.appdetail），失败给出提示 */
  private openAppMarketDetail(): void {
    const ctx = getContext(this) as common.UIAbilityContext;
    ctx.startAbility({
      action: 'ohos.want.action.appdetail',
      uri: 'store://appgallery.huawei.com/app/detail?id=com.liliaw.playarchive'
    }).catch(() => {
      promptAction.showToast({ message: '未找到应用市场，请手动打开应用市场更新' });
    });
  }

  /** 系统浏览器打开外链（发布/调试一致；非法 URL 忽略） */
  private openExternalUrl(url: string): void {
    if (!/^https?:\/\//i.test(url)) {
      return;
    }
    try {
      const ctx = getContext(this) as common.UIAbilityContext;
      ctx.startAbility({
        action: 'ohos.want.action.viewData',
        uri: url,
        entities: ['entity.system.browsable']
      }).catch(() => {
        promptAction.showToast({ message: '无法打开链接' });
      });
    } catch (err) {
      promptAction.showToast({ message: '无法打开链接' });
    }
  }

  /** 导出文本到用户选择的位置（系统保存对话框）；WebView 内 a[download] 不触发下载 */
  private async saveTextToUser(name: string, content: string): Promise<void> {
    try {
      const ctx = getContext(this) as common.UIAbilityContext;
      const options = new picker.DocumentSaveOptions();
      options.newFileNames = [name.length > 0 ? name : 'playarchive-backup.json'];
      const docPicker = new picker.DocumentViewPicker(ctx);
      const uris = await docPicker.save(options);
      if (uris.length === 0) {
        return;
      }
      const file = fileIo.openSync(uris[0], fileIo.OpenMode.READ_WRITE | fileIo.OpenMode.CREATE | fileIo.OpenMode.TRUNC);
      try {
        fileIo.writeSync(file.fd, content);
      } finally {
        fileIo.closeSync(file);
      }
      promptAction.showToast({ message: '备份已导出' });
    } catch (err) {
      promptAction.showToast({ message: '导出已取消' });
    }
  }

  private async netFetchAsync(url: string, cbId: string, asImage: boolean): Promise<void> {
    const err = this.netAllowed(url);
    if (err.length > 0) {
      this.netRespond(cbId, false, err);
      return;
    }
    const session = http.createHttp();
    try {
      // 图源站/商店接口对无 UA 的请求会降级或拒绝：统一带浏览器 UA（与在线版服务端一致）
      const headers: Record<string, string> = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
      };
      if (asImage) {
        headers['Accept'] = 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8';
      } else {
        headers['Accept'] = 'application/json,text/html,application/xhtml+xml,*/*;q=0.8';
        headers['Accept-Language'] = 'zh-CN,zh;q=0.9,en;q=0.8';
      }
      const resp = await session.request(url, {
        method: http.RequestMethod.GET,
        header: headers,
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

  /** 刷新原生返回键可见性（Web 历史可回退时显示左上角返回键，2in1/平板无返回手势场景兜底） */
  private async loadSettings(): Promise<void> {
    const ctx = getContext(this) as common.UIAbilityContext;
    try {
      const pref = await preferences.getPreferences(ctx, { name: PREF_NAME });
      const saved = pref.getSync(PREF_KEY, '') as string;
      const mode = pref.getSync(PREF_KEY_MODE, '') as string;
      const backup = pref.getSync(PREF_KEY_BACKUP, '') as string;
      this.backupUrl = backup;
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
    /* 页面已加载失败时，Web 里没有可执行的在线页脚本，做快照只会等到超时；
       直接进离线壳，沿用上一次保存的快照。 */
    if (this.failed || this.navError) {
      this.finishEnterOffline();
      return;
    }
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

  /** 快照回传/超时后的统一入口。空载荷时保留上一次的快照，
   *  否则服务器刚好断线会让离线壳变成空白（旧快照比没有好）。 */
  private onOfflinePrepared(payload: string): void {
    if (!this.offlinePrepPending) {
      return;
    }
    this.offlinePrepPending = false;
    clearTimeout(this.prepTimer);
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
        backupUrl: this.backupUrl,
        firstRun: firstRun,
        allowOffline: !this.offlineMode,
        onSave: (url: string, backup: string) => {
          this.applyUrl(url, backup);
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
  private async applyUrl(url: string, backup: string = ''): Promise<void> {
    const wasOffline: boolean = this.offlineMode;
    const hadWeb: boolean = wasOffline || this.serverUrl.length > 0;
    if (wasOffline) {
      await this.collectOfflineWork();
    }
    this.serverUrl = url;
    this.backupUrl = backup;
    this.offlineMode = false;
    this.failed = false;
    this.failDetail = '';
    const ctx = getContext(this) as common.UIAbilityContext;
    try {
      const pref = await preferences.getPreferences(ctx, { name: PREF_NAME });
      await pref.put(PREF_KEY, url);
      await pref.put(PREF_KEY_BACKUP, backup);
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

  /** 主备地址轮换：把备用提到主用并立即重连 */
  private async useBackup(): Promise<void> {
    const backup: string = this.backupUrl.trim();
    if (backup.length === 0 || backup === this.serverUrl) {
      return;
    }
    const primary: string = this.serverUrl;
    this.serverUrl = backup;
    this.backupUrl = primary;
    const ctx = getContext(this) as common.UIAbilityContext;
    try {
      const pref = await preferences.getPreferences(ctx, { name: PREF_NAME });
      await pref.put(PREF_KEY, this.serverUrl);
      await pref.put(PREF_KEY_BACKUP, this.backupUrl);
      await pref.put(PREF_KEY_MODE, 'online');
      await pref.flush();
    } catch (err) {
      promptAction.showToast({ message: '地址保存失败' });
    }
    this.reload();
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
        .width(88)
        .height(88)
        .borderRadius(20)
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
        if (!this.offlineMode && this.backupUrl.length > 0 && this.backupUrl !== this.serverUrl) {
          Button('使用备用地址')
            .height(46)
            .width('100%')
            .backgroundColor(SOFT_BTN)
            .fontColor(INK)
            .accessibilityText('切换到备用服务器地址')
            .onClick(() => {
              this.useBackup();
            })
        }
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
      .darkMode(WebDarkMode.Auto)
      .forceDarkAccess(false)
      .javaScriptProxy({
        object: this.shellProxy,
        name: 'HarmonyShell',
        methodList: ['openSettings', 'offlinePrepared', 'readStash', 'clearStash', 'mergeStashed', 'fetchText', 'fetchImage', 'serverOrigin', 'saveFile', 'appVersion', 'openExternal', 'openAppMarket', 'navChanged'],
        controller: this.controller
      })
      .onPageBegin(() => {
        this.navError = false;
        this.loading = true;
        this.armWatchdog();
      })
      .onPageEnd(() => {
        this.clearWatchdog();
        this.loading = false;
        if (!this.navError) {
          this.failed = false;
          this.failDetail = '';
        }
        this.updateBackState();
      })
      .onErrorReceive((event) => {
        if (event.request.isMainFrame()) {
          this.navError = true;
          this.clearWatchdog();
          this.failed = true;
          this.loading = false;
          const info: string = event.error.getErrorInfo();
          this.failDetail = info.length > 0 ? info : '无法打开服务器地址。';
        }
      })
      .onHttpErrorReceive((event) => {
        if (event.request.isMainFrame() && event.response.getResponseCode() >= 400) {
          this.navError = true;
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
      .darkMode(WebDarkMode.Auto)
      .forceDarkAccess(false)
      .javaScriptProxy({
        object: this.shellProxy,
        name: 'HarmonyShell',
        methodList: ['openSettings', 'offlinePrepared', 'readStash', 'clearStash', 'mergeStashed', 'fetchText', 'fetchImage', 'serverOrigin', 'saveFile', 'appVersion', 'openExternal', 'openAppMarket', 'navChanged'],
        controller: this.controller
      })
      .onInterceptRequest((event: OnInterceptRequestEvent) => {
        return this.interceptor.intercept(event.request.getRequestUrl());
      })
      .onPageBegin(() => {
        this.navError = false;
        this.loading = true;
        this.armWatchdog();
      })
      .onPageEnd(() => {
        this.clearWatchdog();
        this.loading = false;
        if (!this.navError) {
          this.failed = false;
          this.failDetail = '';
        }
        this.updateBackState();
      })
      .onErrorReceive((event) => {
        if (event.request.isMainFrame()) {
          this.navError = true;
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
            this.scheduleBackState();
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
