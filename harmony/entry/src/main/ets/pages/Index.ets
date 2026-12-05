import { preferences } from '@kit.ArkData';
import { webview } from '@kit.ArkWeb';
import { common } from '@kit.AbilityKit';
import { promptAction } from '@kit.ArkUI';
import { SettingsDialog } from './SettingsDialog';
import { WebFilePicker } from '../common/WebFilePicker';

const PREF_NAME = 'cv_settings';
const PREF_KEY = 'serverUrl';
const PAPER = '#FAF7F2';
const INK = '#1F1B18';
const INK_SOFT = '#5E5347';
const ACCENT = '#B22A30';

@Entry
@Component
struct Index {
  @State serverUrl: string = '';
  @State loading: boolean = false;
  @State failed: boolean = false;
  @State failDetail: string = '';
  @State booted: boolean = false;
  private controller: webview.WebviewController = new webview.WebviewController();
  private dialog: CustomDialogController | null = null;

  aboutToAppear(): void {
    this.loadSettings();
  }

  onBackPress(): boolean {
    if (this.serverUrl.length > 0 && this.controller.accessBackward()) {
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
      if (saved.length > 0) {
        this.serverUrl = saved;
        this.loading = true;
      } else {
        this.openSettings(true);
      }
    } catch (err) {
      this.openSettings(true);
    } finally {
      this.booted = true;
    }
  }

  private openSettings(firstRun: boolean): void {
    this.dialog = new CustomDialogController({
      builder: SettingsDialog({
        currentUrl: this.serverUrl,
        firstRun: firstRun,
        onSave: (url: string) => {
          this.applyUrl(url);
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
    const unchanged: boolean = this.serverUrl === url;
    this.serverUrl = url;
    this.failed = false;
    this.loading = true;
    const ctx = getContext(this) as common.UIAbilityContext;
    try {
      const pref = await preferences.getPreferences(ctx, { name: PREF_NAME });
      await pref.put(PREF_KEY, url);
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
      Text('卡带匣')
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
        .fontColor('#FBF7F1')
        .onClick(() => {
          this.openSettings(true);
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
          .fontColor('#FBF7F1')
          .onClick(() => {
            this.reload();
          })
        Button('改地址')
          .height(44)
          .backgroundColor('#EFE9DF')
          .fontColor(INK)
          .onClick(() => {
            this.openSettings(false);
          })
      }
      .margin({ top: 8 })
      Text(this.serverUrl)
        .fontSize(12)
        .fontColor('#7A6E60')
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
    }
    .width('90%')
    .padding(24)
    .backgroundColor('#FFFCF7')
    .borderRadius(16)
    .shadow({ radius: 24, color: '#22000000', offsetY: 8 })
  }

  build() {
    Stack({ alignContent: Alignment.BottomEnd }) {
      if (this.serverUrl.length > 0) {
        Web({ src: this.serverUrl, controller: this.controller })
          .width('100%')
          .height('100%')
          .javaScriptAccess(true)
          .domStorageAccess(true)
          .onlineImageAccess(true)
          .fileAccess(false)
          .geolocationAccess(false)
          .multiWindowAccess(false)
          .zoomAccess(false)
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
      } else if (this.booted) {
        this.SetupView()
      }

      if (this.loading && this.serverUrl.length > 0 && !this.failed) {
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

      if (this.serverUrl.length > 0 && !this.failed) {
        Button('⋯')
          .width(40)
          .height(40)
          .fontSize(20)
          .fontColor('#F7F2EA')
          .backgroundColor('#B31F1B18')
          .borderRadius(20)
          .margin({ right: 14, bottom: 22 })
          .bindMenu([
            {
              value: '刷新页面',
              action: () => {
                this.reload();
              }
            },
            {
              value: '服务器设置',
              action: () => {
                this.openSettings(false);
              }
            }
          ])
          .accessibilityText('更多操作')
      }
    }
    .width('100%')
    .height('100%')
    .backgroundColor(PAPER)
  }
}
