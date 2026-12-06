import { preferences } from '@kit.ArkData';
import { webview } from '@kit.ArkWeb';
import { common } from '@kit.AbilityKit';
import { promptAction } from '@kit.ArkUI';
import { fileIo } from '@kit.CoreFileKit';
import { SettingsDialog } from './SettingsDialog';
import { WebFilePicker } from '../common/WebFilePicker';
import { RawfileInterceptor } from '../common/RawfileInterceptor';

const PREF_NAME = 'cv_settings';
const PREF_KEY = 'serverUrl';
const PREF_KEY_MODE = 'mode';
const PAPER = '#FBFCF9';
const INK = '#172925';
const INK_SOFT = '#54685E';
const ACCENT = '#155947';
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
  private stash: string = '';

  constructor(fn: () => void, stashPersist: (payload: string) => void, offlinePrepared: (payload: string) => void) {
    this.openSettingsFn = fn;
    this.stashPersistFn = stashPersist;
    this.offlinePreparedFn = offlinePrepared;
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
  private controller: webview.WebviewController = new webview.WebviewController();
  private dialog: CustomDialogController | null = null;
  private interceptor: RawfileInterceptor = new RawfileInterceptor(getContext(this) as common.UIAbilityContext);
  private shellProxy: HarmonyShellProxy = new HarmonyShellProxy(() => {
    this.openSettings(false);
  }, (payload: string) => {
    this.persistStash(payload);
  }, (payload: string) => {
    this.onOfflinePrepared(payload);
  });
  private stashPath: string = '';
  private prepTimer: number = -1;
  private offlinePrepPending: boolean = false;

  aboutToAppear(): void {
    this.stashPath = (getContext(this) as common.UIAbilityContext).filesDir + STASH_FILE;
    this.restoreStash();
    this.loadSettings();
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
    if ((this.offlineMode || this.serverUrl.length > 0) && this.controller.accessBackward()) {
      this.controller.backward();
      return true;
    }
    return false;
  }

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
    this.loading = true;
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
    this.loading = true;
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
    }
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
      return;
    }
    this.failed = false;
    this.loading = true;
    try {
      this.controller.loadUrl(this.serverUrl);
    } catch (err) {
      this.failed = true;
      this.loading = false;
    }
  }

  @Builder
  SetupView() {
    Column({ space: 16 }) {
      Image($r('app.media.app_icon'))
        .width(76)
        .height(76)
        .borderRadius(18)
      Text('游藏 PlayArchive')
        .fontSize(26)
        .fontWeight(FontWeight.Bold)
        .fontColor(INK)
      Text('还差一步：填写服务器地址')
        .fontSize(14)
        .fontColor(INK_SOFT)
      Button('设置服务器地址')
        .height(46)
        .width(200)
        .backgroundColor(ACCENT)
        .fontColor('#EAF6EC')
        .onClick(() => {
          this.openSettings(true);
        })
      Button('离线使用')
        .height(46)
        .width(200)
        .backgroundColor('#E7EEE9')
        .fontColor(INK)
        .onClick(() => {
          this.enterOffline();
        })
    }
    .width('100%')
    .height('100%')
    .justifyContent(FlexAlign.Center)
    .backgroundColor(PAPER)
  }

  @Builder
  FailView() {
    Column({ space: 12 }) {
      Text('连不上服务器')
        .fontSize(20)
        .fontWeight(FontWeight.Bold)
        .fontColor(INK)
      Text(this.failDetail.length > 0 ? this.failDetail : '检查手机和 NAS 是否在同一网络，或服务器地址是否写错。')
        .fontSize(13)
        .fontColor(INK_SOFT)
        .textAlign(TextAlign.Center)
        .maxLines(4)
      Row({ space: 10 }) {
        Button('重试')
          .height(44)
          .backgroundColor(ACCENT)
          .fontColor('#EAF6EC')
          .onClick(() => {
            this.reload();
          })
        Button('改地址')
          .height(44)
          .backgroundColor('#E7EEE9')
          .fontColor(INK)
          .onClick(() => {
            this.openSettings(false);
          })
      }
      .margin({ top: 8 })
      Text(this.serverUrl)
        .fontSize(12)
        .fontColor('#7B8F85')
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
    }
    .width('90%')
    .padding(24)
    .backgroundColor('#FFFCF7')
    .borderRadius(16)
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
      .javaScriptProxy({
        object: this.shellProxy,
        name: 'HarmonyShell',
        methodList: ['openSettings', 'offlinePrepared', 'readStash', 'clearStash', 'mergeStashed'],
        controller: this.controller
      })
      .onPageBegin(() => {
        this.loading = true;
      })
      .onPageEnd(() => {
        this.loading = false;
        this.failed = false;
      })
      .onErrorReceive((event) => {
        if (event.request.isMainFrame()) {
          this.failed = true;
          this.loading = false;
          this.failDetail = event.error.getErrorInfo();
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
      .javaScriptProxy({
        object: this.shellProxy,
        name: 'HarmonyShell',
        methodList: ['openSettings', 'offlinePrepared', 'readStash', 'clearStash', 'mergeStashed'],
        controller: this.controller
      })
      .onInterceptRequest((event: OnInterceptRequestEvent) => {
        return this.interceptor.intercept(event.request.getRequestUrl());
      })
      .onPageBegin(() => {
        this.loading = true;
      })
      .onPageEnd(() => {
        this.loading = false;
        this.failed = false;
      })
      .onErrorReceive((event) => {
        if (event.request.isMainFrame()) {
          this.failed = true;
          this.loading = false;
          this.failDetail = event.error.getErrorInfo();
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
        Column() {
          LoadingProgress()
            .width(40)
            .height(40)
            .color(ACCENT)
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
        .justifyContent(FlexAlign.Center)
        .backgroundColor(PAPER)
      }
    }
    .width('100%')
    .height('100%')
    .backgroundColor(PAPER)
  }
}

