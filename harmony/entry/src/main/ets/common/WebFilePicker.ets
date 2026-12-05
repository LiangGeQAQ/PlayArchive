import { photoAccessHelper } from '@kit.MediaLibraryKit';
import { picker } from '@kit.CoreFileKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { BusinessError } from '@kit.BasicServicesKit';

const DOMAIN = 0x0000;
const TAG = 'CartridgeVault';
const IMAGE_EXTS: string[] =
  ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp', '.heic', '.heif', '.svg', '.ico', '.avif', '.tif', '.tiff'];
const MAX_PHOTO_COUNT = 9;

export class WebFilePicker {
  static isImageAccept(acceptTypes: Array<string>): boolean {
    if (acceptTypes.length === 0) {
      return true;
    }
    for (let i = 0; i < acceptTypes.length; i++) {
      const accept: string = acceptTypes[i].toLowerCase();
      if (accept.indexOf('image') >= 0) {
        return true;
      }
      for (let j = 0; j < IMAGE_EXTS.length; j++) {
        if (accept === IMAGE_EXTS[j] || accept.endsWith(IMAGE_EXTS[j])) {
          return true;
        }
      }
    }
    return false;
  }

  static async pickPhotos(result: FileSelectorResult): Promise<void> {
    const options = new photoAccessHelper.PhotoSelectOptions();
    options.MIMEType = photoAccessHelper.PhotoViewMIMETypes.IMAGE_TYPE;
    options.maxSelectNumber = MAX_PHOTO_COUNT;
    const photoPicker = new photoAccessHelper.PhotoViewPicker();
    try {
      const selected: photoAccessHelper.PhotoSelectResult = await photoPicker.select(options);
      if (selected.photoUris.length > 0) {
        result.handleFileList(selected.photoUris);
      }
    } catch (e) {
      const err = e as BusinessError;
      hilog.warn(DOMAIN, TAG, 'photo select canceled or failed, code: %{public}d', err.code);
    }
  }

  static async pickDocuments(result: FileSelectorResult, acceptTypes: Array<string>): Promise<void> {
    const options = new picker.DocumentSelectOptions();
    const suffixes: string[] = [];
    for (let i = 0; i < acceptTypes.length; i++) {
      const accept: string = acceptTypes[i];
      if (accept.startsWith('.')) {
        suffixes.push(accept);
      }
    }
    if (suffixes.length > 0) {
      options.fileSuffixFilters = suffixes;
    }
    const docPicker = new picker.DocumentViewPicker();
    try {
      const uris: Array<string> = await docPicker.select(options);
      if (uris.length > 0) {
        result.handleFileList(uris);
      }
    } catch (e) {
      const err = e as BusinessError;
      hilog.warn(DOMAIN, TAG, 'document select canceled or failed, code: %{public}d', err.code);
    }
  }
}
