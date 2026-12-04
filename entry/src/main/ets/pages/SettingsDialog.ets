@CustomDialog
export struct SettingsDialog {
  controller?: CustomDialogController;
  currentUrl: string = '';
  firstRun: boolean = false;
  onSave: (url: string) => void = () => {};
  @State input: string = '';
  @State error: string = '';

  aboutToAppear(): void {
    this.input = this.currentUrl;
  }

  private submit(): void {
    let url: string = this.input.trim();
    if (url.length === 0) {
      this.error = '请填写服务器地址';
      return;
    }
    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      this.error = '地址需要以 http:// 或 https:// 开头';
      return;
    }
    while (url.endsWith('/')) {
      url = url.slice(0, url.length - 1);
    }
    this.onSave(url);
    if (this.controller !== undefined) {
      this.controller.close();
    }
  }

  build() {
    Column({ space: 14 }) {
      Text(this.firstRun ? '连接你的卡带匣' : '服务器地址')
        .fontSize(20)
        .fontWeight(FontWeight.Bold)
        .width('100%')
      Text('填写运行卡带匣服务的地址。局域网填 NAS 的 IP，外网访问填绑定好的域名。')
        .fontSize(13)
        .fontColor('#5E5347')
        .lineHeight(20)
        .width('100%')
      TextInput({ text: this.input, placeholder: 'http://192.168.1.10:8787' })
        .width('100%')
        .height(44)
        .type(InputType.Normal)
        .enterKeyType(EnterKeyType.Done)
        .onChange((value: string) => {
          this.input = value;
          this.error = '';
        })
        .onSubmit(() => {
          this.submit();
        })
      if (this.error.length > 0) {
        Text(this.error)
          .fontSize(12)
          .fontColor('#B22A30')
          .width('100%')
      }
      Row({ space: 10 }) {
        if (!this.firstRun) {
          Button('取消')
            .layoutWeight(1)
            .height(44)
            .backgroundColor('#EFE9DF')
            .fontColor('#1F1B18')
            .onClick(() => {
              if (this.controller !== undefined) {
                this.controller.close();
              }
            })
        }
        Button('保存并连接')
          .layoutWeight(this.firstRun ? 2 : 1)
          .height(44)
          .backgroundColor('#B22A30')
          .fontColor('#FBF7F1')
          .onClick(() => {
            this.submit();
          })
      }
      .width('100%')
    }
    .padding(22)
    .width('88%')
    .constraintSize({ maxWidth: 460 })
    .backgroundColor('#FFFCF7')
    .borderRadius(16)
  }
}
