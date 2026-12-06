# AGENTS.md · 游藏鸿蒙端上下文

给 IDE 里的 AI 助手（CodeGenie / DevEco Code / 其他 MCP 客户端）看的项目说明。**接手任务前先读完这一页，再动代码。**

## 这是什么

「游藏 PlayArchive」= 自托管的游戏收藏 + 心愿单。

- 后端、网页、鸿蒙端**同一个仓库**：本目录是仓内 `harmony/`，网页端在 `../public/`，后端在 `../server.js`
- 后端接口、部署、安全说明看仓库根 `README.md`
- 鸿蒙端不是原生列表，而是 **全屏 WebView**：在线模式直连服务器网页，离线模式加载打包的 rawfile 壳（同一套网页代码）。界面改动一律在 `public/` 里做，别在 ArkTS 里重画 UI。

## 鸿蒙端结构

```
entry/src/main/ets/
├── entryability/EntryAbility.ets   # 入口，设置状态栏颜色后加载 pages/Index
├── common/
│   ├── RawfileInterceptor.ets      # 离线壳拦截器：127.0.0.1:5050 请求 → rawfile 供给
│   └── WebFilePicker.ets           # onShowFileSelector 相册/文件选择
└── pages/
    ├── Index.ets                   # 双模式 WebView、加载/失败态、返回键
    └── SettingsDialog.ets          # 服务器地址输入（含首装「跳过」）
```

关键行为：

- **模式**：preferences `cv_settings` 存 `serverUrl` 与 `mode`（`online`|`offline`）。首启无地址弹 SettingsDialog，可「保存并连接」或「跳过」（跳过 = 离线模式，不动 serverUrl）
- **在线模式**：Web 直连 `serverUrl`，不挂 `onInterceptRequest`
- **离线模式**：Web 加载 `http://127.0.0.1:5050/index.html`，`onInterceptRequest` 从 rawfile 同步供资源。**必须用 http 假源**：`resource://rawfile` 下 origin 为 null，`<script type="module">` 会被 CORS 拦死、`fetch()` 直接不支持该 scheme
- **onInterceptRequest 返回 null 的实际行为是丢弃请求而非放行**（真机 netstat 实测：无任何 TCP 连接、页面永久转圈）——所以拦截器只挂在离线分支，在线分支绝不挂
- **离线壳数据**：网页 `vault-bridge.js` 的 `VaultLibrary.load()` 失败（拦截 404）→ 兜底 `localStorage['vault-library-v1']`；「更多→刷新」`location.reload()` 一个动作覆盖「在线重拉 / 离线重渲」两种语义
- **WebGL 降级**：部分模拟器/设备的 ArkWeb 禁 WebGL（console 报 `disabled by enterprise policy or commandline switch`）。`app.js` 的 `noWebGL()` 启动时探测一次，不可用则陈列架走 `face2dFallback()`（paintFace 2D 卡面 + mirror2d 倒影），详情页跳过 viewer.js 直接 2D 正面（提示「当前设备显示卡带正面」），viewer 初始化抛错也有同样 catch 兜底
- **缩略图兜底**：`card-face.js` 的 paintFace 缩略图（thumbs/）404 时回退原图，离线壳样例素材 thumbs 不全不会导致卡面空白
- **桥接契约**：`public/harmony-shell.js` 定义 `window.CVShell`；ArkTS 侧 `javaScriptProxy` 注册 `HarmonyShell`（方法：`openSettings` / `offlinePrepared` / `readStash` / `clearStash` / `mergeStashed`），网页菜单「连接服务器」仅注入时显示
- 返回键：先 `accessBackward()` 回退网页历史，退到头再退出
- 加载失败（主框架）→ FailView，可重试或改地址

## 离线 ↔ 在线双向同步

断开连接时把服务器库快照带进离线壳，重新连接时把离线改动合并回服务器（v1 范围=卡带库；消费记录、相册不同步）。壳侧只做字符串搬运，合并逻辑全部在 `vault-bridge.js`（两种源共用）：

- **暂存（stash）**：ArkTS `filesDir/sync-stash.json` + 内存镜像（`Index.ets` 的 `HarmonyShellProxy`），跨页/跨启动传递 JSON 字符串
- **断开**：`Index.enterOffline()` → 在线页 `window.__vaultPrepareOffline()`（读当前库 + 预取 `/uploads`、image-proxy 封面转 dataURL，预算 6MB）→ `HarmonyShell.offlinePrepared(payload)` 写 stash → 切离线；8s 超时兜底直接切
- **离线壳 boot**：`loadOnce` 里 `syncStash()` 消费 `kind:"offline"` → `mergeDisconnect(快照, 本地)` 求并集（同 id 服务器版胜；旧离线独有条目保留=历史上传通道）写 `vault-library-v1`，快照基线存 `vault-sync-base-v1`，封面存 `vault-offline-covers-v1` → 清 stash
- **重连**：`Index.applyUrl()` → 在离线页 `runJavaScript` 执行搬运脚本（`FERRY_JS`）→ `HarmonyShell.mergeStashed({kind:"merge", base, offline})` 写 stash → 切在线 → 在线页 boot 三方合并 `mergeReconnect(base, offline, server)`：离线独有→上传；双方都改同一 id→`updatedAt` 新者胜（保存路径 `app.js` 已盖 `updatedAt` 时间戳，平局离线胜）；离线删除且服务器未改→删除生效；服务器未动离线改→离线版；`PUT /api/vault` 成功才清 stash，失败保留下次重试
- **离线封面**：`window.VaultOfflineCover.resolve(url)`（vault-bridge 定义）在 `cardTexture` / `steamCoverOf` / `artPreviewUrl` 三个加载点替换 404 的 `/uploads` 相对地址
- 测试与诊断入口：`window.VaultSyncTest = { parseArray, mergeDisconnect, mergeReconnect }`；e2e 见 `%TEMP%/deveco/webp-tools/offline-sync-test.js`（puppeteer 模拟壳桥接跑全链路）

## rawfile 同步

`tools/sync-web-assets.mjs`（仓库根）把 `public/` 同步到 `entry/src/main/resources/rawfile/`：

```bash
node tools/sync-web-assets.mjs public harmony/entry/src/main/resources/rawfile
```

- 只排除 `uploads`；`library/models|art|thumbs` 随包（3D 模型 + 样例封面，约 16.7MB，SIZE_LIMIT 150MB 超限 fail-fast）
- 对 .js/.html/.css 剥 `?v=NNN` 版本 query，断言无根绝对路径静态引用（`resource` 假源下 `/foo` 与 query 不可靠）
- **改了 `public/` 记得重跑同步再构建**，否则离线壳是旧资源

## 构建约束

- Stage 模型，`compatibleSdkVersion` 为 `5.0.0(12)`，DevEco Studio 5.0+
- 包名 `com.lilia.cartridgevault`（上架前要改）
- 权限只有 `ohos.permission.INTERNET`
- 明文 HTTP：`network_config.json` 里 `cleartextTrafficPermitted = true`，为内网直连；只用 HTTPS 时改 false
- 签名：`build-profile.json5` 的 `signingConfigs` 是空的，IDE 里开自动签名，别往仓库塞证书

## 后端契约（改前端/客户端时对照）

Base：用户填的地址，例如 `http://192.168.1.10:8787`。除 `/api/health`、`/api/session`、`/api/login` 外都要登录（cookie `cv_session`，HttpOnly，30 天）。

条目字段：

```
id, title, originalTitle, type: "owned"|"wish", platform, region,
price: number|null, currency: "CNY"|"JPY"|"HKD"|"USD",
purchaseDate: "YYYY-MM-DD"|"", condition, priority: 1-5|null,
rating: 1-5|null, cover: url|"/uploads/xxx.png", tags: string[],
notes, createdAt, updatedAt
```

接口：

- `GET /api/items?type=&platform=&tag=&q=&sort=` → `{ items: Item[] }`
- `POST /api/items` → `{ item }`（201）
- `GET|PATCH|DELETE /api/items/:id`
- `GET /api/stats` → `{ stats: { owned, wish, total, ownedValue, foreignOwned, wishValue, platforms } }`
- `GET /api/tags` → `{ tags: string[] }`
- `POST /api/upload`（multipart，字段 `file`）→ `{ urls: string[] }`
- `GET /api/export`、`POST /api/import`（整库覆盖）
- `GET /api/health` → `{ ok, auth, time }`；`GET /api/session` → `{ authRequired, signedIn }`
- `POST /api/password` `{ password }` → 修改密码（需已登录；存 `data/password.hash` scrypt 哈希，优先于 `CV_PASSWORD`，设完即生效）

错误统一 `{ error: "中文说明" }`，401 表示需要登录，429 表示登录尝试过多。

## 已知坑（踩过，别再踩）

1. `hidden` 属性会被 `display:flex/grid` 覆盖 —— 网页端已用 `[hidden]{display:none!important}` 兜住。
2. 改了 `public/` 的 CSS/JS 后，Service Worker 可能继续发旧缓存。调试先清 SW 和 Cache Storage，或把 `sw.js` 的 `CACHE` 版本号 +1。离线壳不涉及 SW（`resource`/假源下 SW 只做 unregister）。
3. ArkWeb 里 `<input type="file">` 在部分版本唤不起系统相册 → 已实现 `onShowFileSelector` + `photoAccessHelper`（`WebFilePicker.ets`）；仍建议封面优先用图片 URL。
4. Web 组件只在 `src` 变化或调用 `loadUrl` 时重新加载；不要用 `controller.refresh()` 代替首次加载（未 attach 会抛错）。
5. `preferences.getSync` 返回 `ValueType`，取字符串要 `as string`；写入后必须 `flush()`。
6. 明文 HTTP 报 `ERR_CLEARTEXT_NOT_PERMITTED`：先查 `network_config.json` 是否存在且被识别，再确认 `module.json5` 有 INTERNET 权限。
7. hvigor Sync 报版本不一致：按 IDE 提示升级，不要手改 `hvigor-config.json5` 的 modelVersion 去凑。
8. **离线壳必须走 `http://127.0.0.1:5050` 假源 + 拦截器**，`$rawfile`/`resource://` 直载会让 ES module 全部 CORS 失败（app.js 一行都不执行，界面表现为无菜单、无图标的“死页面”）。
9. **`onInterceptRequest` 返回 null = 请求被丢弃**，不是放行。拦截器只允许出现在离线分支的 Web 上。
10. **DevEco 模拟器的 ArkWeb 默认禁 WebGL**（console `Reason: disabled by enterprise policy or commandline switch`），3D 卡带在模拟器上永远走 2D 降级；3D 效果只能在真机/浏览器里验。hilog 里网页 console 的标签是 `A01194/ARKWEB-CONSOLE`，排查网页报错先 `hilog -r` 清 buffer 再复现。
11. 模拟器截图分析勿用系统壁纸色当依据：截图前先 `ui layout` dump 确认 app 在前台（壁纸大面积蓝/彩色会干扰色彩占比统计）。

## 联调自测

后端在本机或 NAS 上：

```bash
cd .. && CV_PASSWORD=test123 node server.js
curl -s localhost:8787/api/health
```

鸿蒙端：

1. 首装：弹窗填 `http://<NAS内网IP>:8787` 保存即在线；点「跳过」/「离线使用」进离线壳（空库，可添加，数据在 localStorage）
2. 离线壳「更多」菜单：刷新 / 连接服务器；连接后自动切在线并拉取数据
3. 返回键：先退网页历史，再退出 App
4. 断网/错误端口：应出现「连不上服务器」页，点重试能恢复
5. 改 `public/` 后：重跑 sync 脚本 → 重新构建，否则 rawfile 是旧的
6. 同步链路：在线→设置弹窗「离线使用」→离线壳应见服务器全部数据+旧离线数据；离线新增→「连接服务器」→NAS 库应出现新条目（stash 走 `sync-stash.json`，App 被杀可恢复）

## 风格约定

- 文案中文、简短、不端着；不要 emoji 当图标
- 颜色沿用网页端：纸 `#FBFCF9`、墨 `#172925`、强调绿 `#155947`；圆角 12–16
- 触控目标 ≥ 44vp；所有可点元素要有 `accessibilityText`
- 不编造数据：空状态就写空状态
