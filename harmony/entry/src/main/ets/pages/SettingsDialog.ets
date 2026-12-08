@CustomDialog
export struct SettingsDialog {
  controller?: CustomDialogController;
  currentUrl: string = '';
  backupUrl: string = '';
  firstRun: boolean = false;
  allowOffline: boolean = false;
  onSave: (url: string, backupUrl: string) => void = () => {};
  onSkip: () => void = () => {};
  onOffline: () => void = () => {};
  @State input: string = '';
  @State backup: string = '';
  @State error: string = '';

  aboutToAppear(): void {
    this.input = this.currentUrl;
    this.backup = this.backupUrl;
  }

  private normalize(raw: string): string {
    let url: string = raw.trim();
    while (url.endsWith('/')) {
      url = url.slice(0, url.length - 1);
    }
    return url;
  }

  private submit(): void {
    let url: string = this.normalize(this.input);
    if (url.length === 0) {
      this.error = '请填写服务器地址';
      return;
    }
    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      this.error = '地址需要以 http:// 或 https:// 开头';
      return;
    }
    const backup: string = this.normalize(this.backup);
    if (backup.length > 0 && !backup.startsWith('http://') && !backup.startsWith('https://')) {
      this.error = '备用地址需要以 http:// 或 https:// 开头';
      return;
    }
    this.onSave(url, backup);
    if (this.controller !== undefined) {
      this.controller.close();
    }
  }

  private swap(): void {
    const tmp: string = this.input;
    this.input = this.backup;
    this.backup = tmp;
    this.error = '';
  }

  build() {
    Scroll() {
      Column({ space: 14 }) {
        Row({ space: 10 }) {
        Image($r('app.media.app_icon'))
          .width(38)
          .height(38)
          .borderRadius(10)
        Text('游藏 PlayArchive')
          .fontSize(18)
          .fontWeight(FontWeight.Bold)
          .fontColor('#172925')
          .layoutWeight(1)
      }
      .width('100%')

      Text(this.firstRun ? '连接你的游藏收藏室' : '服务器地址')
        .fontSize(14)
        .fontWeight(FontWeight.Medium)
        .fontColor('#54685E')
        .width('100%')
      Text(this.firstRun
        ? '连接服务器后自动同步收藏；跳过则先离线记录，之后在菜单里随时连接。'
        : '填写运行游藏服务的地址。局域网填 NAS 的 IP，外网访问填绑定好的域名或 IPv6 地址。')
        .fontSize(13)
        .fontColor('#54685E')
        .lineHeight(20)
        .width('100%')
      Text('主用地址')
        .fontSize(13)
        .fontWeight(FontWeight.Medium)
        .fontColor('#172925')
        .width('100%')
      TextInput({ text: this.input, placeholder: 'http://192.168.1.10:8787' })
        .width('100%')
        .height(44)
        .type(InputType.Normal)
        .enterKeyType(EnterKeyType.Done)
        .accessibilityText('主用服务器地址')
        .onChange((value: string) => {
          this.input = value;
          this.error = '';
        })
        .onSubmit(() => {
          this.submit();
        })
      Row({ space: 10 }) {
        Text('备用地址（选填）')
          .fontSize(13)
          .fontWeight(FontWeight.Medium)
          .fontColor('#172925')
          .layoutWeight(1)
        Button('交换主备')
          .height(30)
          .fontSize(12)
          .backgroundColor('#E7EEE9')
          .fontColor('#155947')
          .accessibilityText('交换主用和备用地址')
          .onClick(() => {
            this.swap();
          })
      }
      .width('100%')
      TextInput({ text: this.backup, placeholder: '主用连不上时可用' })
        .width('100%')
        .height(44)
        .type(InputType.Normal)
        .enterKeyType(EnterKeyType.Done)
        .accessibilityText('备用服务器地址')
        .onChange((value: string) => {
          this.backup = value;
          this.error = '';
        })
        .onSubmit(() => {
          this.submit();
        })
      if (this.error.length > 0) {
        Text(this.error)
          .fontSize(12)
          .fontColor('#A33B3B')
          .width('100%')
      }
      Row({ space: 10 }) {
        if (this.firstRun) {
          Button('跳过')
            .layoutWeight(1)
            .height(44)
            .backgroundColor('#E7EEE9')
            .fontColor('#172925')
            .accessibilityText('跳过，离线使用')
            .onClick(() => {
              this.onSkip();
              if (this.controller !== undefined) {
                this.controller.close();
              }
            })
        } else {
          Button('取消')
            .layoutWeight(1)
            .height(44)
            .backgroundColor('#E7EEE9')
            .fontColor('#172925')
            .accessibilityText('取消')
            .onClick(() => {
              if (this.controller !== undefined) {
                this.controller.close();
              }
            })
        }
        Button('保存并连接')
          .layoutWeight(this.firstRun ? 2 : 1)
          .height(44)
          .backgroundColor('#155947')
          .fontColor('#EAF6EC')
          .accessibilityText('保存并连接')
          .onClick(() => {
            this.submit();
          })
      }
      .width('100%')
      if (!this.firstRun && this.allowOffline) {
        Button('先离线使用')
          .width('100%')
          .height(36)
          .backgroundColor(Color.Transparent)
          .fontColor('#155947')
          .fontSize(13)
          .accessibilityText('先离线使用')
          .onClick(() => {
            this.onOffline();
            if (this.controller !== undefined) {
              this.controller.close();
            }
          })
      }
      }
      .padding(22)
      .width('100%')
    }
    .width('88%')
    .constraintSize({ maxWidth: 460, maxHeight: '86%' })
    .backgroundColor('#FBFCF9')
    .borderRadius(16)
  }
}
