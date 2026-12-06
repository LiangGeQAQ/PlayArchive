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
const INK = '#172925';
const INK_SOFT = '#54685E';
const ACCENT = '#155947';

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
  private interceptor: RawfileInterceptor = new RawfileInterceptor(getContext(this) as common.UIAbilityContext);
  private shellProxy: HarmonyShellProxy = new HarmonyShellProxy(() => {
    this.openSettings(false);
  });

  aboutToAppear(): void {
    this.loadSettings();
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
        this.loading = true;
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
        onSave: (url: string) => {
          this.applyUrl(url);
        },
        onSkip: () => {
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
    if (unchanged) {
      this.reload();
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
        methodList: ['openSettings'],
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
        methodList: ['openSettings'],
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

