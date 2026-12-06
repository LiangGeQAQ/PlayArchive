import { common } from '@kit.AbilityKit';
import { util } from '@kit.ArkTS';

/** 离线壳虚拟源：ArkWeb 以 http 形式加载离线壳，由 onInterceptRequest 从 rawfile 供给，
 *  同源环境可正常执行 ES module 与 fetch（resource://rawfile 下 module 会被 CORS 拦截）。 */
export const OFFLINE_ORIGIN = 'http://127.0.0.1:5050';
const OFFLINE_HOME = OFFLINE_ORIGIN + '/index.html';

const MIME: Record<string, string> = {
  'html': 'text/html',
  'js': 'text/javascript',
  'mjs': 'text/javascript',
  'css': 'text/css',
  'json': 'application/json',
  'webmanifest': 'application/manifest+json',
  'svg': 'image/svg+xml',
  'png': 'image/png',
  'webp': 'image/webp',
  'glb': 'model/gltf-binary',
  'txt': 'text/plain'
};

const TEXT_EXT: string[] = ['html', 'js', 'mjs', 'css', 'json', 'webmanifest', 'svg', 'txt'];

export class RawfileInterceptor {
  private ctx: common.UIAbilityContext;
  private textCache: Map<string, string> = new Map();
  private binCache: Map<string, Uint8Array> = new Map();
  private decoder: util.TextDecoder = new util.TextDecoder('utf-8');

  constructor(ctx: common.UIAbilityContext) {
    this.ctx = ctx;
  }

  static homeUrl(): string {
    return OFFLINE_HOME;
  }

  private mimeOf(path: string): string {
    const dot: number = path.lastIndexOf('.');
    const ext: string = dot >= 0 ? path.substring(dot + 1).toLowerCase() : '';
    const mime: string | undefined = MIME[ext];
    return mime !== undefined ? mime : 'application/octet-stream';
  }

  private isText(path: string): boolean {
    const dot: number = path.lastIndexOf('.');
    const ext: string = dot >= 0 ? path.substring(dot + 1).toLowerCase() : '';
    return TEXT_EXT.indexOf(ext) >= 0;
  }

  private notFound(): WebResourceResponse {
    const resp: WebResourceResponse = new WebResourceResponse();
    resp.setResponseCode(404);
    resp.setReasonMessage('Not Found');
    resp.setResponseMimeType('text/plain');
    resp.setResponseEncoding('utf-8');
    resp.setResponseData('');
    return resp;
  }

  private serve(path: string): WebResourceResponse {
    const mime: string = this.mimeOf(path);
    const resp: WebResourceResponse = new WebResourceResponse();
    resp.setResponseCode(200);
    resp.setReasonMessage('OK');
    resp.setResponseMimeType(mime);
    resp.setResponseEncoding('utf-8');
    const headers: Array<Header> = [
      { headerKey: 'Content-Type', headerValue: mime + '; charset=utf-8' },
      { headerKey: 'Cache-Control', headerValue: 'no-store' }
    ];
    resp.setResponseHeader(headers);
    if (this.isText(path)) {
      let text: string | undefined = this.textCache.get(path);
      if (text === undefined) {
        const bytes: Uint8Array = this.ctx.resourceManager.getRawFileContentSync(path);
        text = this.decoder.decodeToString(bytes);
        this.textCache.set(path, text);
      }
      resp.setResponseData(text);
    } else {
      let bytes: Uint8Array | undefined = this.binCache.get(path);
      if (bytes === undefined) {
        bytes = this.ctx.resourceManager.getRawFileContentSync(path);
        this.binCache.set(path, bytes);
      }
      resp.setResponseData(bytes.buffer as ArrayBuffer);
    }
    return resp;
  }

  /** 返回 null 表示放行（在线模式直连服务器）。路径不存在返回 404，触发网页端离线兜底。 */
  intercept(url: string): WebResourceResponse | null {
    if (!url.startsWith(OFFLINE_ORIGIN)) {
      return null;
    }
    let path: string = url.substring(OFFLINE_ORIGIN.length);
    const q: number = path.indexOf('?');
    if (q >= 0) {
      path = path.substring(0, q);
    }
    while (path.startsWith('/')) {
      path = path.substring(1);
    }
    if (path.length === 0) {
      path = 'index.html';
    }
    if (path.includes('..')) {
      return this.notFound();
    }
    try {
      return this.serve(path);
    } catch (err) {
      return this.notFound();
    }
  }
}
