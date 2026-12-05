# AGENTS.md · 游藏鸿蒙端上下文

给 IDE 里的 AI 助手（CodeGenie / DevEco Code / 其他 MCP 客户端）看的项目说明。**接手任务前先读完这一页，再动代码。**

## 这是什么

「游藏」= 自托管的 Switch 卡带收藏 + 心愿单。

- 后端与网页端：`/volume2/SATA2/cartridge-vault`（独立 git 仓库；workspace 里的 `projects/cartridge-vault` 是软链）
- 鸿蒙工程：`/volume2/SATA2/cartridge-vault-harmony`（本目录，独立 git 仓库）
- 后端接口、部署、安全说明看上面那个仓库的 `README.md`

鸿蒙端不是原生列表，而是**全屏 WebView 加载网页端**，所以界面改动一律在 `public/` 里做，别在 ArkTS 里重画 UI。

## 鸿蒙端结构

```
entry/src/main/ets/
├── entryability/EntryAbility.ets   # 入口，设置状态栏颜色后加载 pages/Index
└── pages/
    ├── Index.ets                   # WebView、加载/失败态、悬浮菜单、返回键
    └── SettingsDialog.ets          # 服务器地址输入（CustomDialog）
```

关键行为：

- 首次启动没有 `serverUrl` → 弹 SettingsDialog；取消后显示 SetupView（一个按钮再次打开）
- 地址存 `preferences`（`cv_settings` / `serverUrl`），保存后 Web 组件通过 `@State serverUrl` 自动重建加载
- 返回键：`onBackPress` 先 `controller.accessBackward()` 回退网页历史，退到头再退出
- 悬浮「⋯」菜单：刷新页面 / 服务器设置
- 加载失败（主框架 `isMainFrame()`）→ 全屏 FailView，可重试或改地址

## 构建约束

- Stage 模型，`compatibleSdkVersion` 为 `5.0.0(12)`，DevEco Studio 5.0+
- 包名 `com.lilia.cartridgevault`（上架前要改）
- 权限只有 `ohos.permission.INTERNET`
- 明文 HTTP：`entry/src/main/resources/base/profile/network_config.json` 里 `base-config.cleartextTrafficPermitted = true`，为了内网直连 `http://NAS_IP:8787`；只用 HTTPS 时应改成 false
- 签名：本工程 `build-profile.json5` 的 `signingConfigs` 是空的，需要在 IDE 里开自动签名，别往仓库里塞证书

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

错误统一 `{ error: "中文说明" }`，401 表示需要登录，429 表示登录尝试过多。

## 已知坑（踩过，别再踩）

1. `hidden` 属性会被 `display:flex/grid` 覆盖 —— 网页端已用 `[hidden]{display:none!important}` 兜住。
2. 改了 `public/` 的 CSS/JS 后，Service Worker 可能继续发旧缓存。调试先 DevTools → Application → 清 SW 和 Cache Storage，或把 `public/sw.js` 的 `CACHE` 版本号 +1。
3. ArkWeb 里 `<input type="file">` 在部分版本唤不起系统相册 → 已在 `pages/Index.ets` 用 `onShowFileSelector` + `photoAccessHelper` 原生接管（图片走系统图库，其他走文件管理器，见 `common/WebFilePicker.ets`）；网页端表单再遇到唤不起选图就查这条链路。
4. Web 组件只在 `src` 变化或调用 `loadUrl` 时重新加载；不要用 `controller.refresh()` 代替首次加载（未 attach 会抛错）。
5. `preferences.getSync` 返回 `ValueType`，取字符串要 `as string`；写入后必须 `flush()`。
6. 明文 HTTP 报 `ERR_CLEARTEXT_NOT_PERMITTED`：先查 `network_config.json` 是否存在且被识别，再确认 `module.json5` 有 INTERNET 权限。
7. hvigor Sync 报版本不一致：按 IDE 提示升级，不要手改 `hvigor-config.json5` 的 modelVersion 去凑。

## 联调自测

后端在本机或 NAS 上：

```bash
cd .. && CV_PASSWORD=test123 node server.js
curl -s localhost:8787/api/health
```

鸿蒙端：

1. 填 `http://<NAS内网IP>:8787`（模拟器用 `10.0.2.2` 映射宿主机，真机用局域网 IP）
2. 登录 → 列表应显示统计与卡片
3. 返回键：先退网页历史，再退出 App
4. 断网/错误端口：应出现「连不上服务器」页，点重试能恢复

## 风格约定

- 文案中文、简短、不端着；不要 emoji 当图标
- 颜色沿用网页端：纸 `#FAF7F2`、墨 `#1F1B18`、强调红 `#B22A30`；圆角 12–16
- 触控目标 ≥ 44vp；所有可点元素要有 `accessibilityText`
- 不编造数据：空状态就写空状态
