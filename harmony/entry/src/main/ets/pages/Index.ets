import { preferences } from '@kit.ArkData';
import { webview } from '@kit.ArkWeb';
import { common } from '@kit.AbilityKit';
import { promptAction } from '@kit.ArkUI';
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

class HarmonyShellProxy {
  private openSettingsFn: () => void = () => {};

  constructor(fn: () => void) {
    this.openSettingsFn = fn;
  }

  openSettings(): void {
    this.openSettingsFn();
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
  private watchdog: number = -1;
  private interceptor: RawfileInterceptor = new RawfileInterceptor(getContext(this) as common.UIAbilityContext);
  private shellProxy: HarmonyShellProxy = new HarmonyShellProxy(() => {
    this.openSettings(false);
  });

  aboutToAppear(): void {
    this.loadSettings();
  }

  aboutToDisappear(): void {
    this.clearWatchdog();
  }

  onBackPress(): boolean {
    if ((this.offlineMode || this.serverUrl.length > 0) && this.controller.accessBackward()) {
      this.controller.backward();
      return true;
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

  private async loadSettings(): Promise<void> {
    const ctx = getContext(this) as common.UIAbilityContext;
    try {
      const pref = await preferences.getPreferences(ctx, { name: PREF_NAME });
      const saved = pref.getSync(PREF_KEY, '') as string;
      const mode = pref.getSync(PREF_KEY_MODE, '') as string;
      if (saved.length > 0) {
        this.serverUrl = saved;
        this.loading = true;
        this.armWatchdog();
      } else if (mode === 'offline') {
        this.offlineMode = true;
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

  private async enterOffline(): Promise<void> {
    this.offlineMode = true;
    this.failed = false;
    this.failDetail = '';
    this.loading = true;
    this.armWatchdog();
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

  private async applyUrl(url: string): Promise<void> {
    const unchanged: boolean = this.serverUrl === url && !this.offlineMode;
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
    if (unchanged) {
      this.retry();
      return;
    }
    this.loading = true;
    this.armWatchdog();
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
      .javaScriptProxy({
        object: this.shellProxy,
        name: 'HarmonyShell',
        methodList: ['openSettings'],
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
      .javaScriptProxy({
        object: this.shellProxy,
        name: 'HarmonyShell',
        methodList: ['openSettings'],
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
    }
    .width('100%')
    .height('100%')
    .backgroundColor(PAPER)
  }
}
