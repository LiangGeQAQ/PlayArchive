import { AbilityConstant, UIAbility, Want } from '@kit.AbilityKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { window } from '@kit.ArkUI';
import { BusinessError } from '@kit.BasicServicesKit';

const DOMAIN = 0x0000;

export default class EntryAbility extends UIAbility {
  onCreate(want: Want, launchParam: AbilityConstant.LaunchParam): void {
    hilog.info(DOMAIN, 'CartridgeVault', 'onCreate');
  }

  onWindowStageCreate(windowStage: window.WindowStage): void {
    windowStage.loadContent('pages/Index', (err: BusinessError) => {
      if (err.code) {
        hilog.error(DOMAIN, 'CartridgeVault', 'loadContent failed: %{public}s', JSON.stringify(err));
        return;
      }
      try {
        const mainWindow = windowStage.getMainWindowSync();
        mainWindow.setWindowSystemBarProperties({
          statusBarColor: '#FBFCF9',
          statusBarContentColor: '#172925',
          navigationBarColor: '#FBFCF9',
          navigationBarContentColor: '#172925'
        });
      } catch (e) {
        hilog.warn(DOMAIN, 'CartridgeVault', 'setWindowSystemBarProperties failed');
      }
    });
  }

  onWindowStageDestroy(): void {
    hilog.info(DOMAIN, 'CartridgeVault', 'onWindowStageDestroy');
  }

  onForeground(): void {}

  onBackground(): void {}
}
