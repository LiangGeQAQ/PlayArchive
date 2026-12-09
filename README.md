# 游藏 PlayArchive

自托管的全平台游戏收藏与心愿单，数据放在自己的 NAS 上。当前以 Switch / Switch 2 卡带与 Steam 卡包为主，架构预留 PlayStation、Epic、腾讯、米哈游等平台扩展。网页端基于开源项目 [NSVault](https://github.com/GuLu-Mi/NSVault) 移植，藏室、心愿单、发售时间线、3D 卡带查看都保留；鸿蒙客户端是 WebView 壳，安卓 / iOS 浏览器也能直接用。

![手机端](docs/screenshot-mobile.png)
![桌面端](docs/screenshot-desktop.png)

## 功能

- **卡带收藏**：名称、原名、平台、区服、入手价、购入日期、成色、评分、标签、备注
- **心愿单**：单独管理，可标 1–5 级优先级，支持收藏分组
- **藏室**：3D 卡带陈列架，可旋转查看卡面与盒脊，部分设备无 WebGL 时自动降级 2D
- **附加内容（DLC）**：本体详情内统一管理，DLC 是独立卡片、带专属角标；支持心愿单联动、移入藏室时多选、总计花费统计，以及按本体精确匹配的在线 DLC 搜索（Steam / Nintendo 港服 / 小黑盒）
- **封面**：粘贴图片地址、上传本地图片（JPG / PNG / WebP / GIF）或自动搜索
- **自动填充**：编辑时一键补齐空白的发售日期、官方价与封面，已有内容不覆盖
- **消费记录**：按月 / 年统计支出，热力图可视化
- **游戏相册**：原图 / 视频存 NAS，跨设备同步，离线可看
- **发售时间线**：同步官方商店数据，中文 / 双查询
- **备份**：一键导出 / 导入 JSON，服务器端每天自动留一份快照（保留 14 天）
- **多语言与深浅色主题**

## 快速开始

需要 Node.js 18 以上，零第三方依赖，不用 `npm install`。

```bash
git clone https://github.com/LiangGeQAQ/PlayArchive.git cartridge-vault
cd cartridge-vault
CV_PASSWORD='你的密码' node server.js
```

打开 `http://localhost:8787`。

| 环境变量 | 默认值 | 说明 |
| --- | --- | --- |
| `CV_PASSWORD` | 空 | 初始访问密码。留空则**任何人都能读写**，只建议本机调试时留空；登录后可在网页「设置 → 修改密码」里直接改（存 `data/password.hash`，优先于本变量） |
| `CV_PORT` | `8787` | 监听端口 |
| `CV_HOST` | `0.0.0.0` | 监听地址 |
| `CV_DATA_DIR` | `./data` | 数据目录（数据库、上传图片、备份、会话密钥） |
| `CV_TRUST_PROXY` | `0` | 放在 nginx 后面时设为 `1`，用 `X-Forwarded-For` 识别访客 IP |
| `CV_COOKIE_SECURE` | `0` | HTTPS 访问时设为 `1`，给会话 cookie 加 `Secure` 标记 |

忘记密码不用找回：删除 `data/password.hash` 即回退到 `CV_PASSWORD`（或开放模式）。想强制所有设备重新登录，删掉 `data/secret.key` 再重启。

## 部署到 NAS

### Docker Compose（推荐）

```bash
# 先把 docker-compose.yml 里的 CV_PASSWORD 改成自己的
docker compose up -d
```

镜像基于 `node:22-alpine`，`./data` 挂到容器 `/data`。升级只需替换文件后 `docker compose up -d --build`，数据不动。

### 直接跑 Node（systemd）

```bash
sudo mkdir -p /opt/cartridge-vault
sudo cp -r server.js lib public package.json /opt/cartridge-vault/
sudo cp deploy/cartridge-vault.service /etc/systemd/system/
echo 'CV_PASSWORD=你的密码' | sudo tee /etc/cartridge-vault.env
sudo systemctl daemon-reload && sudo systemctl enable --now cartridge-vault
```

### 外网访问与 HTTPS

内网直接 `http://<NAS 内网 IP>:8787`。要给外网或鸿蒙客户端用，建议套一层 nginx + 证书（`deploy/nginx-cartridge-vault.conf` 是现成模板）：

- 有域名和证书：客户端填 `https://cards.example.com`，鸿蒙端不需要任何额外配置
- 只有内网：填 `http://<NAS 内网 IP>:8787`，鸿蒙端已带明文 HTTP 放行配置
- 想用 Tailscale / ZeroTier：填分配到的虚拟内网地址，注意手机要装对应客户端

不要把 8787 直接裸奔到公网。至少设密码，最好再加一层 nginx 的 IP 白名单或 Basic Auth。

## 鸿蒙客户端

鸿蒙工程在本仓库的 **`harmony/`** 目录（Stage 模型，API 12 / HarmonyOS NEXT）。后端、网页、鸿蒙端同一条提交线。

### 构建

1. 用 DevEco Studio 5.0 及以上打开 `harmony/`，等待 Sync
2. `File → Project Structure → Signing Configs` 勾选自动签名（需登录华为开发者账号）
3. 连真机或启动模拟器，Run `entry`

`compatibleSdkVersion` 为 `5.0.0(12)`，更新的 SDK 也能跑；Sync 报 hvigor 版本不一致时按 IDE 提示升级。

### 在线 / 离线双模式

首次启动填服务器地址，也可点「跳过」先离线使用：

- **在线**：WebView 直连服务器，数据实时同步
- **离线**：加载打包在 App 里的网页壳（rawfile，随包含 3D 模型与样例封面），数据存本地 localStorage，随时可从菜单「连接服务器」切回在线并自动合并

断开连接时自动把服务器库快照带进离线壳，重新连接时离线改动合并回服务器。同步范围包括卡带库和消费记录。

消费记录冲突按“修改时间更晚的一方”自动采用（删除也有时间戳）；同步完成后弹窗给出新增/更新/删除/冲突汇总，冲突可在弹窗或消费页「冲突 N」入口里逐条改选服务器版/离线版。离线时服务器附图只显示占位，不改写记录里的图片地址；离线新加的图片会在重连时上传替换。

### 关于明文 HTTP

HarmonyOS 默认拦截 `http://`。工程带 `entry/src/main/resources/base/profile/network_config.json`，全局放行明文流量（`cleartextTrafficPermitted: true`），方便内网直连。**如果你只用 HTTPS，把 `true` 改成 `false` 或删掉该文件。**

### 网页资源同步

改了 `public/` 后要重跑以下命令再构建，否则离线壳是旧资源：

```bash
node tools/sync-web-assets.mjs public harmony/entry/src/main/resources/rawfile
```

## 数据与备份

所有数据在 `data/`（已 gitignore，不入库）：

```
data/
├── db.json          # 旧版收藏数据（保留兼容 /api/items）
├── vault.json       # 网页端收藏与心愿单
├── albums/          # 游戏相册原图/视频（按内容哈希去重）
├── backups/         # 每天第一笔写入时备份一份，保留 14 天
├── uploads/         # 上传的封面
└── secret.key       # 会话签名密钥（不要外传）
```

- 网页菜单可导出 / 导入 JSON；导入是**整库覆盖**，导入前二次确认
- 迁移服务器：把整个 `data/` 拷过去即可
- 备份建议：把 `data/` 纳入 NAS 的快照或定时同步

## API

所有写接口需要登录（设置了 `CV_PASSWORD` 时），cookie 维持会话。错误统一 `{ error: "中文说明" }`，401 表示未登录，429 表示尝试过多。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 健康检查 |
| GET | `/api/session` | 当前登录状态 |
| POST | `/api/login` | `{ password }`，成功后下发 30 天 cookie |
| POST | `/api/password` | `{ password }`，修改密码（需已登录），立即生效 |
| GET/POST/PATCH/DELETE | `/api/items`、`/api/items/:id` | 收藏条目 CRUD |
| GET | `/api/stats` | 数量与花费汇总 |
| GET | `/api/tags` | 全部标签 |
| POST | `/api/upload` | `multipart/form-data`，字段 `file`，最多 8 张、单张 12MB |
| GET/POST | `/api/export`、`/api/import` | 导出 / 覆盖导入 |
| GET/PUT | `/api/vault` | 网页端整库读取 / 保存 |
| GET/POST/DELETE | `/api/albums*` | 游戏相册（列表 / 上传 / 读取 / 删除） |

## 网页端素材与许可

- 网页端基于 [NSVault](https://github.com/GuLu-Mi/NSVault)（MIT License）移植，原始许可证副本见 `public/LICENSE-NSVault.txt`
- NSVault 完整素材（卡面图片、游戏目录等，约 570MB）**不进入本仓库**：`public/library/` 已 gitignore，首次部署后运行 `bash tools/fetch-nsvault-library.sh` 下载
- 鸿蒙离线壳随包带了一份精简素材（3D 模型 + 样例封面，见 `harmony/entry/src/main/resources/rawfile/library/`）
- 游戏图像、角色和商标的权利归各自权利人；NSVault 的 MIT 许可不涵盖这些素材

## 安全设计

- 密码恒定时间比较，登录失败按 IP 限流（10 分钟 8 次）
- 会话是 HMAC-SHA256 签名的 HttpOnly cookie，30 天有效
- 上传只认文件头不认扩展名；只接受 JPG / PNG / WebP / GIF，SVG 一律拒绝
- 静态文件与上传目录做了路径穿越校验
- 默认 CSP 只允许同源脚本，外链图片走 `img-src https:`
- 没有第三方依赖，没有 CDN，没有遥测

## 目录结构

```
cartridge-vault/
├── server.js              # HTTP 服务与路由
├── lib/                   # 存储、密码会话、上传解析
├── public/                # 网页端（原生 JS，无构建；library/ 不入库）
├── harmony/               # 鸿蒙工程（WebView 壳，entry/ + 打包离线资源 rawfile/）
├── tools/                 # 资产同步、素材抓取、模型修补脚本
├── deploy/                # nginx / systemd 示例
├── Dockerfile
└── docker-compose.yml
```

## 已知取舍

- 数据用 JSON 文件而不是 SQLite：个人收藏几百条的规模完全够用，备份迁移就是拷文件；上万条再换不迟
- 前端没有框架和构建步骤：改一行 CSS 刷新就能看到，NAS 上也不用装 node_modules
- 鸿蒙端是 WebView 壳：界面与网页端永远一致，升级后端不用重新发版；后续如需原生列表、桌面卡片，再单独写 ArkTS 页面调 REST API
