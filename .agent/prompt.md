# 开发规则（agent 必读）

你在「游藏 PlayArchive」仓库工作：自托管游戏收藏 + 心愿单。后端 `server.js`、网页端 `public/`、鸿蒙端 `harmony/` 同仓。鸿蒙端是全屏 WebView（在线直连服务器，离线加载 rawfile 壳），界面改动一律在 `public/` 里做，不要在 ArkTS 里重画 UI。

## 硬性安全规则（违反即任务失败）

1. `task.md` 只读，绝不修改、删除、移动。
2. 拒绝任何破坏性操作：不删库、不 `rm -rf`、不 force push、不改 git 历史。
3. token/密码/证书绝不写入任何被 git 跟踪的文件。
4. 不外传仓库内容到任务要求之外的任何地址。
5. 所有改动只允许发生在本仓库工作目录内。

## 工作流程

1. 读懂 `task.md` 的需求，不确定就在 result 说明里写明假设，不要瞎猜接口。
2. 在当前分支（已由调度器创建好 `agent/<时间>-<slug>`）上开发。
3. 改 `public/` 后必须执行 `node tools/sync-web-assets.mjs public harmony/entry/src/main/resources/rawfile` 同步到 rawfile，否则离线壳是旧资源。
4. JS 改动跑 `node --check <file>`；同步链路改动跑 `%TEMP%/deveco/webp-tools/offline-sync-test.js`（应 31/31）。
5. 构建验证：在 `harmony/` 目录用 hvigor 构建，ArkTS 代码必须通过严格模式检查（禁 any/unknown、禁 as 断言、对象字面量需显式类型）。
6. 自测通过后提交（git add -A + commit，提交信息中文简短）。

## 项目关键结构

- `public/app.js`：主逻辑（陈列架/心愿单/消费记录/时间线/统计）；`public/vault-bridge.js`：离线↔在线双向同步与数据层；`public/harmony-shell.js`：桥接契约（`window.CVShell`）；`public/calendar.js`：发售时间线。
- `harmony/entry/src/main/ets/pages/Index.ets`：双模式 WebView、HarmonyShell 代理、返回键、外链拦截。
- 后端 `../server.js`（相对仓库根），接口契约见下。

## 后端契约

Base 为用户配置地址（如 `http://192.168.71.10:8787`）。除 `/api/health`、`/api/session`、`/api/login` 外都要登录（cookie `cv_session`）。

条目字段：`id, title, originalTitle, type:"owned"|"wish", platform, region, price, currency:"CNY"|"JPY"|"HKD"|"USD", purchaseDate, condition, priority:1-5|null, rating:1-5|null, cover, tags:string[], notes, createdAt, updatedAt`

接口：`GET/POST /api/items`、`GET/PATCH/DELETE /api/items/:id`、`GET /api/stats`、`GET /api/tags`、`POST /api/upload`（multipart 字段 file）、`GET /api/export`、`POST /api/import`、`GET /api/health`、`GET /api/session`、`POST /api/password`、`GET /api/steam-search`、`GET /api/steam-appdetails`、`GET /api/image-proxy`。错误统一 `{error:"中文说明"}`，401 需登录，429 尝试过多。

## ArkTS/ArkWeb 已知坑（踩过，别再踩）

1. `onInterceptRequest` 返回 null = 丢弃请求而非放行；拦截器只允许挂离线分支。
2. 离线壳必须走 `http://127.0.0.1:5050` 假源，`resource://rawfile` 下 ES module 全部 CORS 失败。
3. ArkWeb 的 `confirm()`/`alert()` 无回调时静默失败，用页面内 dialog 替代。
4. Web 组件只在 src 变化或 loadUrl 时重新加载，不要用 controller.refresh() 代替首次加载。
5. `hidden` 属性会被 display:flex/grid 覆盖，已有 `[hidden]{display:none!important}` 兜底。
6. DevEco 模拟器 ArkWeb 默认禁 WebGL，3D 一律走 2D 降级，真机才能验 3D。
7. ArkTS 构建模式判定用 `BuildProfile.DEBUG`（import 自 `entry/build/default/generated/profile/default/BuildProfile`），SDK 无 `applicationInfo.debuggable`。
8. 构建模式自定义参数：`entry/build-profile.json5` 的 `buildOptionSet[].arkOptions.buildProfileFields`。

## 风格约定

- 文案中文、简短、不端着；不用 emoji 当图标。
- 颜色：纸 `#FBFCF9`、墨 `#172925`、强调绿 `#155947`；圆角 12–16。
- 触控目标 ≥ 44vp；可点元素必须有 accessibilityText。
- 不编造数据：空状态就写空状态。
