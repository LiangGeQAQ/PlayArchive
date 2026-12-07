# 游藏 PlayArchive：收藏 / 热力图 / 发售详情 开发说明

> 状态：需求已确认，待开发
> 读者：对端开发 Agent（DevEco CodeGenie / Codex / 其他编码 Agent）
> 仓库：`LiliaW/cartridge-vault`（Gitea）
> 目标版本：v287 起（当前线上 v286）

---

## 0. 开工前必读（不要跳过）

1. 先读仓库根 `AGENTS.md`、`harmony/AGENTS.md`，以及 `/root/.openclaw/workspace/DESIGN_GUIDE.md`（设计硬红线与 AI 味清单）。
2. 这是自托管个人项目：**不要**改 `data/`（vault.json / expenses.json / config）、**不要**把 token/密码/证书写进任何被 git 跟踪的文件、**不要**把用户上传内容外传。
3. 所有改动走分支 + MR，不直接改 master；不要 force push 别人的分支。
4. 改 `public/` 后必须同步 rawfile：
   `node tools/sync-web-assets.mjs public harmony/entry/src/main/resources/rawfile`
5. JS 改完跑 `node --check <file>`；改完前端把 `index.html`、`app.js`、`vault-bridge.js` 的 `?v=` 统一 +1（当前 v286）。
6. 鸿蒙 ArkTS 必须通过严格模式：禁 `any/unknown`、禁随意 `as`、对象字面量显式类型；触控目标 ≥44vp，可点元素有 `accessibilityText`。
7. 本机没有 DevEco/SDK 时不要假装构建通过；交付时写明「未编译，需在 DevEco 真机/模拟器验证」。
8. 开发/自测必须用**临时数据目录**，不要污染真实库：
   ```bash
   mkdir -p /tmp/cvtest && cp data/vault.json data/expenses.json data/secret.key /tmp/cvtest/
   CV_DATA_DIR=/tmp/cvtest CV_PORT=8788 CV_HOST=127.0.0.1 CV_PASSWORD=testpass node server.js
   ```

---

## 1. 项目现状（实现前必须理解）

### 1.1 结构

- 后端：`server.js`（Node 22，零依赖，端口 8787）
- 网页端：`public/`（原生 JS + PWA，无构建）
  - `app.js`：主逻辑（陈列架/心愿单/消费记录/发售时间线/详情/编辑）
  - `calendar.js` + `calendar.html`：发售时间线，作为 `#calendar` iframe 嵌入
  - `vault-bridge.js`：在线/离线数据层（vault、expenses、同步）
  - `card-face.js` / `card-gloss.js`：卡面绘制
  - `harmony-shell.js`：网页 ↔ 鸿蒙桥接契约
- 鸿蒙端：`harmony/`（ArkTS WebView 壳，ArkWeb）
- 数据：`data/vault.json`（卡片数组）、`data/expenses.json`（消费记录数组）

### 1.2 卡片数据模型（现状）

`vault.json` 是数组，每个元素是一张卡：

```json
{
  "id": "UUID",
  "release": "g-xxxx.1 或 custom-<uuid>.1",
  "region": "CHN|HK|TW|JPN|USA|EUR|...",
  "wish": false,
  "currency": "CNY",
  "paid": "CNY 215",
  "msrp": "HKD 329",
  "acquired": "2026-12-01",
  "source": "拼多多",
  "note": "",
  "cartImage": "https://... 或 /uploads/... 或 data:image/...",
  "boxImage": "https://... 或 /uploads/...",
  "custom": { "name": "游戏名", "platform": "Steam", "appid": "123", "cover": "base64(可选)" },
  "dlc": [
    { "name": "DLC 名", "kind": "dlc|pass|ost|upgrade", "date": "YYYY-MM-DD", "amount": 12.3, "currency": "CNY", "bundled": false }
  ],
  "expenseId": "UUID",
  "addedAt": 1790000000000
}
```

约定：
- `dlc` 是主游戏的附属条目，**不单独建卡**；详情页渲染「附加内容」。
- `orphanDlc: true` 表示孤立 DLC（等待本体添加时自动挂载），`app.js` 的 `attachOrphanDlcs()` 已实现。
- 自定义 Steam 卡的 `release` 必须是 `custom-<uuid>.1`，`custom.platform='Steam'`。

### 1.3 现有接口（相关）

| 接口 | 说明 |
|---|---|
| `GET/PUT /api/vault` | 整库读写（注意：前端保存前有三方合并，别绕过） |
| `GET/POST/PUT/DELETE /api/expenses` | 消费记录 |
| `GET /api/price?name=&platform=ns|steam&appid=&alt=&trad=` | 官方价/参考价；NS 走国区/港区 eShop，Steam 走国区 |
| `GET /api/steam-search?q=` | Steam 商店搜索（返回 id/name/cover/url） |
| `GET /api/steam-appdetails?appid=` | Steam 发售日期 |
| `GET /api/release-date?name=` | 小黑盒发售日期兜底（v286 新增） |
| `GET /api/rates` | 汇率（CNY 基准） |
| `GET /api/image-proxy?url=` | 外部图片代理（封面） |

### 1.4 发售时间线

- `calendar.js` 由父页面 iframe 加载；当前点击条目的逻辑是：
  `item.onclick = () => window.open(e.url, '_blank', 'noopener')`
- 新需求要求：**点击缩略图不再直接跳官网，而是进入详情页**。

### 1.5 鸿蒙壳

- `harmony/entry/src/main/ets/pages/Index.ets`：双模式 WebView；在线直连、离线 rawfile。
- `javaScriptProxy` 注册对象名 `HarmonyShell`，当前只有 `openSettings`。
- 网页端只能通过 `window.CVShell` 访问桥（见 `public/harmony-shell.js`）。
- 外链需求：鸿蒙端必须用系统浏览器打开，**禁止 App 内 WebView 跳转**；普通浏览器新标签页。

---

## 2. 需求总览

分三块，按顺序实现，每块单独 MR：

1. **收藏（基础）**：卡片收藏字段、星标、收藏过滤、置顶、心愿单/收藏切换、收藏页。
2. **消费记录热力图三视图**：日（现有）/ 月 / 年，切换 + 点击筛选。
3. **发售日期详情页 + 地区价格优先级设置**：新页面、按钮、外链、区域价格。

优先级：**收藏基础 → 热力图 → 发售详情**（收藏是另外两块的基础字段）。

---

## 3. 需求 A：发售日期详情页

### 3.1 入口与路由

- 入口：发售时间线（iframe）里点击条目缩略图。
- `calendar.js` 不再 `window.open`，改为通知父页面：
  ```js
  if (window.parent && window.parent !== window && window.parent.openReleaseDetail) {
    window.parent.openReleaseDetail({ release, region, platform, date, cover, url, appid });
  } else {
    window.open(url, '_blank', 'noopener');
  }
  ```
- `app.js` 暴露：
  ```js
  window.openReleaseDetail = (payload) => { ... };
  ```
- 页面路由：
  - `history.pushState({ screen:'release' }, '', '#release-' + encodeURIComponent(release))`
  - 返回按钮 `history.back()`；`popstate` 时关闭详情页回到时间线。
  - 独立全屏页面（不是小弹窗），移动端可滚动，带返回按钮。

### 3.2 页面内容

必须包含：

1. **封面**：catalog/时间线条目的封面；加载失败显示占位卡面，不白屏。
2. **标题**：中文名 + 英文名（有则显示）。
3. **平台**：NS1 / NS2 / Steam / 其他（按条目）。
4. **发售日**：优先条目 date / catalog `dates[region]`；没有则显示「暂无」。
5. **地区价格**：按该平台的地区优先级（见需求 D）最多 3 个地区，按顺序展示；查不到显示「暂无」。
   - 显示格式：`国区 CNY 298`、`港区 HKD 329`、`日区 JPY 6578`。
   - 价格为官方/挂牌价，不做汇率换算；旁边可小字标来源（官网/小黑盒）。
6. **按钮**：
   - `加入心愿单`
   - `收藏`（星标，可切换）
   - `移入陈列架`（仅已发售；已拥有则显示「已在陈列架」禁用）
   - `官网` 或 `数据源` 链接按钮
7. **数据源标注**：官网优先；没有官网用数据源链接（小黑盒/Steam/其他）；没有链接时按钮保留但灰度禁用。

### 3.3 按钮行为（非常重要）

- 数据查找顺序（同一 release + region + 版本）：
  1. 陈列架已有同版本 → 不再加心愿单；收藏只修改该卡 `favorite`。
  2. 心愿单已有同版本 → 收藏只修改该卡；「加入心愿单」显示「已在心愿单」。
  3. 两边都没有 → 收藏/加入心愿单都创建一条 **wish 卡**（`wish:true`），并设置 `favorite`（收藏时）。
- 「加入收藏」默认同时加入心愿单，**已发售也一样**（用户确认）。
- 但**已在陈列架**的游戏，收藏不再创建心愿单；**陈列架已有同版本时，心愿单也不允许再添加**（重复检测沿用 `editRecord` 的 dup 逻辑）。
- 「移入陈列架」：
  - 已有同版本心愿单卡 → 直接转成 `wish:false`（保留 favorite/dlc/expenseId 等字段），打开编辑表单让用户补日期/价格。
  - 没有心愿单卡 → 打开现有添加表单，预填该 release/region/edition。
  - 已在陈列架 → 禁用。
- 收藏按钮状态：星标填充=已收藏；再点取消收藏（不删除卡片）。

### 3.4 外链规则

- 网页端（普通浏览器）：`window.open(url, '_blank', 'noopener')`。
- 鸿蒙端：必须调用 `CVShell.openExternal(url)`，由 ArkTS `startAbility` 拉起系统浏览器；**禁止 WebView 内直接导航**。
- 无链接：按钮保留样式，`disabled` + 灰度（不要隐藏）。
- URL 只允许 `http/https`；非法 URL 不打开。

### 3.5 空态/异常

- 无封面：占位卡面。
- 无价格：`暂无`。
- 无发售日：`暂无`。
- 接口失败：按钮仍可用（除价格外），不弹大错误。

### 3.6 验收

- 时间线点缩略图进入详情页，不跳官网。
- 返回按钮回时间线，不刷新整页。
- 详情页展示封面/价格/平台/发售日/按钮/外链。
- 未入库游戏点收藏 → 心愿单出现且星标；已拥有游戏点收藏 → 只加星标，不增加心愿单。
- 已发售游戏显示「移入陈列架」，点击后心愿单同版本转已拥有。
- 鸿蒙端外链打开系统浏览器，App 内不跳转；普通浏览器新标签页。
- 无官网时按钮灰度禁用，不隐藏。

---

## 4. 需求 B：消费记录热力图三视图

### 4.1 视图与按钮

只有三个按钮，**视图切换只由这三个按钮控制**：

- **日**（当前实现，默认）：保留现有 12×31 年度热力图。
- **月**：选定年份的 12 个月合计（12 个格子/柱）。
- **年**：从有数据的第一年开始，多年年度合计对比（每年一个格子/柱）。

默认显示「日」，切换状态建议存 `localStorage`（如 `cv-heat-view`）。

### 4.2 年视图

- 统计范围：从**有数据的第一年**到当前年。
- **没有数据的年份显示 0**（不要省略）。
- 点击某年 → 筛选该年消费记录（下方列表），**不切换视图**。
- 显示全年合计金额（CNY 折算规则与现有统计一致）。

### 4.3 月视图

- 只显示一年内的 12 个月；年份可切换（从有数据第一年到当前年）。
- 每月显示合计；无数据月份显示 0。
- 点击某月 → 筛选该年该月（`expenseFilter.year/month`），**不切换视图**。
- 年选择器与现有消费记录的年份筛选保持一致。

### 4.4 日视图

- 保留现有 12×31 年度热力图与悬停/点击行为。
- 现有点击日 → 筛选年月日；保持。

### 4.5 交互/样式

- 三按钮与现有工具条一致；移动端不横向滚动。
- 切换视图只重绘热力图，不重置下方筛选（除非点击了年份/月/日）。
- 颜色使用现有热力色阶，不引入新渐变。
- 所有格子有 `aria-label`/`title`（日期 + 金额）。

### 4.6 验收

- 三按钮切换正常，默认日视图。
- 年视图从第一年显示到当前年，缺数据年份为 0。
- 月视图 12 个月，缺数据为 0。
- 点击年/月/日只筛选列表，不改视图。
- 移动端 390px 不横向滚动。

---

## 5. 需求 C：收藏

### 5.1 数据

卡片新增字段：

```json
"favorite": true,
"favoriteAt": 1790000000000
```

- 旧数据迁移：`favorite` 缺省 `false`；`favoriteAt` 缺省 0。
- 收藏是卡片字段，不是单独文件；收藏页是过滤视图。

### 5.2 收藏入口

- 卡片详情页：星标按钮（右上/操作区）。
- 发售详情页：收藏按钮。
- 心愿单/陈列架列表：可选星标角标（建议加，便于识别）。
- 星标：点击切换；再点取消收藏。

### 5.3 收藏规则

- 收藏范围不限：陈列架、心愿单、发售条目都可。
- 收藏一个未入库/未发售条目 → 自动创建/复用 wish 卡，并 `favorite:true`。
- 收藏一个**已在陈列架**的条目 → 只设置该卡 favorite，不创建心愿单。
- 陈列架已有同版本时，不允许再加心愿单（沿用重复检测）。
- 取消收藏不删除卡片。

### 5.4 收藏过滤

- 位置：平台过滤按钮旁边，独立图标（星标）。
- 激活时只显示 `favorite:true` 的卡；与平台过滤叠加（AND）。
- 长按/悬停显示完整名称（tooltip/`aria-label`），移动端长按可显示。
- 收藏过滤状态建议存 localStorage。

### 5.5 收藏页

- 心愿单页顶部增加分段切换：`心愿单 / 收藏`。
- 收藏页显示**所有收藏**（陈列架 + 心愿单），按平台分组：
  - `Steam`、`NS1`、`NS2`、其他（按 `platformOf`）。
  - 每组内按 `favoriteAt` 倒序。
- 卡片/行保持现有交互：点击进详情、星标取消收藏。
- 空状态：`还没有收藏`。

### 5.6 置顶

- 收藏默认置顶（`cv-pin-favorites` 默认 `true`）。
- 陈列架顶部/右上角提供开关：关闭后收藏不再置顶，按当前排序。
- 置顶顺序：`favoriteAt` 倒序。
- 前 **6** 个收藏置顶；超出部分收进「更多」。
- 「更多」展开剩余收藏，并**保留按钮**（可再次收起/保持可见）；不要跳到别的页面。
- 置顶只在陈列架（shelf）生效；心愿单/收藏页按自身排序。

### 5.7 验收

- 星标收藏/取消正常，刷新后保持（在线写 vault，离线写 localStorage）。
- 收藏未发售 → 心愿单出现且星标。
- 已拥有收藏 → 不加心愿单。
- 收藏过滤与平台过滤叠加正确；tooltip 全名可见。
- 收藏页按平台分组，显示所有收藏；心愿单/收藏切换正常。
- 默认置顶前 6，更多展开；右上角开关能关闭置顶。
- 旧数据不报错，favorite 默认 false。

---

## 6. 需求 D：地区价格优先级设置

### 6.1 存储

- 前端 localStorage，按平台独立：
  - `cv-region-priority-ns`：默认 `["CHN","HK"]`
  - `cv-region-priority-steam`：默认 `["CHN","HK"]`
- 值为地区代码数组，最多 3 个，至少 1 个；顺序即展示优先级。
- 读取时校验：去重、过滤非法代码、截断到 3；为空则回退默认。

### 6.2 UI

- 设置页新增「地区价格优先级」区域：
  - 两行：`NS`、`Steam`，显示当前优先级（如 `国区 → 港区`）。
  - 点击某平台 → **单独弹层**配置。
- 弹层内容：
  - 所有可选地区（按需求确认的列表）。
  - 勾选最多 3 个；已选显示序号。
  - 支持上下箭头排序，也支持拖拽排序（两种都要）。
  - 至少保留 1 个；取消到 0 时提示或自动保留第一个。
  - **返回按钮只关闭当前弹层，不能把整个设置弹层栈全部关掉**。
- 保存后立即影响发售详情页价格顺序；不需要刷新。

### 6.3 可选地区

- NS：`HK, TW, ASI, AUS, CHN, CHT, EUR, JPN, KOR, USA`（现有 `regions`）。
- Steam：`CHN, HK, TW, JPN, KOR, USA, EUR, ARG, TR, RUS`（现有 `accountRegions`）。
- 无价格数据的地区在详情页显示「暂无」；不要隐藏。

### 6.4 验收

- 两平台独立配置，互不影响。
- 默认 `国区 → 港区`。
- 最多 3 个；可上下移动/拖拽；至少 1 个。
- 返回只关内层弹层，设置页仍在。
- 发售详情页按配置顺序显示价格。

---

## 7. 服务端/API 改动建议

### 7.1 `/api/price` 支持地区参数

为发售详情页按地区取价，扩展：

```http
GET /api/price?name=<title>&platform=ns|steam&appid=<id>&region=CHN|HK|JPN|...
```

- Steam：
  - 用 `appid` + `cc` 映射（CHN→cn、HK→hk、TW→tw、JPN→jp、KOR→kr、USA→us、EUR→de、ARG→ar、TR→tr、RUS→ru）。
  - 取 `price_overview.final/initial`，币种按 Steam 返回；查不到 `price:null`。
- NS：
  - 国区/港区沿用现有 `api.ec.nintendo.com`/港服搜索；日区可用小黑盒原币价；
  - 其他区没有可靠公开价源时返回 `price:null`（前端显示暂无），不要编造。
- 保持现有 `platform=ns` 的旧行为兼容（不传 region 时默认国区→港区）。

### 7.2 发售日期

- 已有 `/api/release-date?name=`（小黑盒兜底）。
- Steam 用 `/api/steam-appdetails?appid=`。
- 前端顺序：catalog → Steam appdetails → 小黑盒。

### 7.3 数据源链接

- 优先 catalog `url`；没有时用条目的 `source`/数据源 URL（Steam/小黑盒/其他）。
- 链接只允许 http/https；没有则按钮 disabled + 灰度。

---

## 8. 鸿蒙端桥接（外链）

### 8.1 网页侧

`public/harmony-shell.js` 增加：

```js
openExternal: function (url) {
  if (api.isHarmony && typeof native.openExternal === 'function') native.openExternal(url);
  else window.open(url, '_blank', 'noopener');
}
```

所有官网/数据源外链统一调用 `window.CVShell.openExternal(url)`，不要直接 `location.href`。

### 8.2 ArkTS 侧

`harmony/entry/src/main/ets/pages/Index.ets`：

- `HarmonyShellProxy` 增加 `openExternal(url: string): void`。
- `javaScriptProxy` 的 `methodList` 改为 `['openSettings', 'openExternal']`。
- `openExternal` 校验 `http/https`，用 `common.UIAbilityContext.startAbility` 打开系统浏览器（`action: 'ohos.want.action.viewData'`，`uri: url`，`entities: ['entity.system.browsable']`）。
- 可选加 `onLoadIntercept` 作为兜底：主框架要跳到非 App 域名时，拦截并走系统浏览器，防止 WebView 内跳转。
- 离线模式外链仍可打开系统浏览器；没有网络时浏览器自行提示。

### 8.3 验收

- 鸿蒙端点官网：系统浏览器打开，App 内不跳转。
- 普通浏览器：新标签页。
- 返回 App 后页面状态保持。

---

## 9. 文件级改动清单

| 文件 | 改动 |
|---|---|
| `public/index.html` | 发售详情页容器/按钮、热力图三按钮、收藏过滤图标、设置地区优先级入口、收藏页切换 |
| `public/app.js` | favorite 字段/星标/过滤/置顶/收藏页；热力图三视图；发售详情页；地区优先级读取；外链桥 |
| `public/appearance.css` | 详情页、星标、过滤图标、tooltip、热力图月/年、设置嵌套弹层、移动端 |
| `public/calendar.js` | 缩略图点击改为 `parent.openReleaseDetail(payload)`，保留兜底 |
| `public/harmony-shell.js` | `openExternal` |
| `harmony/entry/src/main/ets/pages/Index.ets` | proxy 增加 openExternal；startAbility；可选 onLoadIntercept |
| `server.js` | `/api/price` 支持 region；必要时新增 `/api/release-info` |
| `harmony/entry/src/main/resources/rawfile/*` | 同步产物，不手改 |

版本：每阶段完成后 `?v=` +1（当前 v286）。

---

## 10. 测试矩阵（必须逐条过）

### 收藏
- 新卡收藏/取消；刷新后保持。
- 未发售条目收藏 → 心愿单出现且星标。
- 已拥有收藏 → 心愿单不新增。
- 陈列架已有同版本 → 心愿单按钮不可重复添加。
- 收藏过滤 + 平台过滤叠加。
- 置顶前 6、更多展开、右上角关闭置顶。
- 收藏页按平台分组，心愿单/收藏切换。
- 旧数据 favorite 缺省 false。

### 热力图
- 日/月/年三按钮；默认日。
- 年视图从第一年显示到当前年，缺数据为 0。
- 月视图 12 个月，缺数据为 0。
- 点击年/月/日只筛选列表，不切视图。
- 390/768/1440 无横向滚动。

### 发售详情
- 时间线点缩略图进详情页；返回回时间线。
- 封面/价格/平台/发售日/按钮/外链。
- 地区优先级默认国区→港区；设置后顺序变化。
- 无价格显示暂无；无官网按钮灰度。
- 未入库收藏/心愿单；已拥有只收藏；移入陈列架转已拥有。
- 鸿蒙外链系统浏览器；普通浏览器新标签页。

### 设置
- NS/Steam 独立优先级；默认 [CHN, HK]。
- 最多 3、至少 1；上下箭头/拖拽。
- 返回只关当前弹层，设置页不关闭。

### 构建
- `node --check` 所有改动的 JS。
- `node tools/sync-web-assets.mjs ...` 无断言失败。
- DevEco 构建（真机/模拟器）通过；ArkTS 严格模式。
- 离线壳可用；在线数据同步正常。

---

## 11. 实施顺序（建议）

1. **Phase 1 收藏基础**
   - favorite/favoriteAt、星标、过滤图标、置顶、心愿单/收藏切换、收藏页。
   - 不改发售详情和热力图，先让收藏可用。
2. **Phase 2 热力图**
   - 三视图、年/月统计、点击筛选。
3. **Phase 3 发售详情**
   - 详情页、按钮规则、地区优先级设置、外链桥。

每个 Phase 单独 MR；Phase 1 的 favorite 字段是后续基础。

---

## 12. 交付格式

每个 MR 请写清：
- 改动文件与行为
- 自测结果（命令/场景）
- 未验证项（如未编译/未真机）
- 数据迁移说明（favorite 默认 false）
- 截图（桌面 1440 / 移动 390，关键页面）

不要修改 `data/` 或 `.env`；不要提交 `public/library/` 大素材；不要提交 token。

---

## 13. 已知风险 / 数据限制

1. **NS 多区价格**：官方 eShop 需要各区 NSUID；目前国区/港区/日区部分可用，其他区可能只能显示「暂无」。不要用汇率编造。
2. **Steam 多区价格**：可按 `cc` 查询，但部分区可能无价格/锁区；查不到返回 null。
3. **Jump**：只有 App/小程序，没有公开 API；暂不自动接入；如需使用，先提供可访问的页面/接口。
4. **离线**：收藏/热力图/详情页静态数据可离线；价格/官网需要网络，离线显示「暂无」。
5. **多端并发**：vault 保存已有三方合并；新增 favorite 字段要遵循同样合并逻辑，避免旧页面覆盖。

---

## 14. 完成定义（Definition of Done）

- 三块需求全部按验收项通过。
- 在线 + 离线（鸿蒙壳）都验证。
- 旧数据兼容，无 JSON 损坏。
- 代码已同步 rawfile、版本号已 +1、MR 已合并。
- 文档/README 如有行为变化同步更新。
