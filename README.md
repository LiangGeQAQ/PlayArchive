# 游藏 PlayArchive

自托管的全平台游戏收藏与心愿单，数据放在自己的 NAS 上。当前以 Switch / Switch 2 卡带为主，架构预留 PlayStation、Steam、Epic、腾讯、米哈游等平台扩展。网页端基于开源项目 NSVault 移植，陈列架、心愿单、发售时间线和 3D 卡带查看都保留；鸿蒙客户端用 WebView 壳，安卓 / iOS 浏览器也能直接用。

## 名称

- 中文：**游藏**（取「收藏游戏」之意）
- 英文：**PlayArchive**
- 定位：不限平台的个人游戏收藏库；卡带只是当前第一种载体，后续可接 PS 光盘/数字库、Steam / Epic / 腾讯 / 米哈游账号库。
- 内部仓库与目录暂保留 `cartridge-vault` 以免破坏部署路径，展示名与文档统一用「游藏 PlayArchive」。

参考了小黑盒上那款卡带收藏工具的思路，但做成了**自托管 + 跨端**：不用装桌面软件，不用注册账号，一张卡带一条记录，随时能导出备份。

![手机端](docs/screenshot-mobile.png)

## 功能

- 卡带收藏：名称、原名、平台、区服、入手价、购入日期、成色、评分、标签、备注
- 心愿单：单独管理，可标 1–5 级优先级
- 封面：粘贴图片地址，或直接上传本地图片（JPG / PNG / WebP / GIF）
- 列表：按类型、平台筛选，关键词搜索，六种排序
- 概览：拥有数量、合计花费（只累计人民币记录，外币会单独标注）、心愿数量
- 备份：一键导出 / 导入 JSON，服务器端每天自动留一份快照（保留 14 天）
- 网页端是 NSVault 的 Web 移植：卡带陈列架、3D 旋转、同人封面、发售时间线、多语言与深浅色主题
- 游戏相册跨设备同步：原图/视频存在 NAS，手机本地留缓存，离线也能看；恢复网络后自动补传
- 鸿蒙客户端：ArkTS WebView 壳，首次启动填服务器地址，之后自动进入

## 快速开始

需要 Node.js 18 以上，零第三方依赖，不用 `npm install`。

仓库地址：https://github.com/LiangGeQAQ/PlayArchive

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

忘记密码不用找回：在网页「设置 → 修改密码」里直接改即可；也可以删除 `data/password.hash` 回退到 `CV_PASSWORD`（或开放模式）。想强制所有设备重新登录，删掉 `data/secret.key` 再重启。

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

内网直接 `http://NAS_IP:8787` 就行。要给外网或鸿蒙客户端用，建议套一层 nginx + 证书（`deploy/nginx-cartridge-vault.conf` 是现成模板）：

- 有域名和证书：客户端填 `https://cards.example.com`，鸿蒙端不需要任何额外配置
- 只有内网：填 `http://192.168.1.10:8787`，鸿蒙端已带明文 HTTP 放行配置
- 想用 Tailscale / ZeroTier：填分配到的虚拟内网地址，注意手机要装对应客户端

不要把 8787 直接裸奔到公网。至少设密码，最好再加一层 nginx 的 IP 白名单或 Basic Auth。

## 鸿蒙客户端

鸿蒙工程就在本仓库的 **`harmony/`** 目录里（用 git subtree 从原独立仓合入，完整提交历史都保留）。后端、网页、鸿蒙端现在是同一条提交线，改哪边一起提交即可。

工程本身是 DevEco Studio 的 Stage 模型模板（API 12 / HarmonyOS NEXT）。

### 构建

1. 克隆本仓库到本地（DevEco 直接开网络盘会很慢），用 DevEco Studio 5.0 及以上打开 `cartridge-vault/harmony`，等待 Sync
2. `File → Project Structure → Signing Configs` 勾选自动签名（需要登录华为开发者账号）
3. 连真机或启动模拟器，Run `entry`

工程里的 `compatibleSdkVersion` 是 `5.0.0(12)`，SDK 版本比这新也能跑；如果 Sync 报 hvigor 版本不一致，按 IDE 提示升级即可。

### 使用

首次启动会让你填服务器地址，也可以点「跳过」先离线使用：

- 局域网：`http://192.168.1.10:8787`
- 外网：`https://cards.example.com`

两种模式：

- **在线**：WebView 直连服务器，数据实时同步
- **离线**：加载打包在 App 里的网页壳（rawfile，不含大图和 3D 模型，约 6MB），数据存在本地 localStorage，随时可从菜单「连接服务器」切回在线

网页顶栏「⋯」菜单里有「刷新」（在线重拉数据 / 离线重渲本地库）和「连接服务器」（改地址）。返回键优先走网页历史，退到头再退出 App。

改了 `public/` 后要重跑 `node tools/sync-web-assets.mjs public harmony/entry/src/main/resources/rawfile` 再构建，否则离线壳还是旧资源。

### 关于明文 HTTP

HarmonyOS 默认拦截 `http://`。工程已带 `entry/src/main/resources/base/profile/network_config.json`，全局放行明文流量（`cleartextTrafficPermitted: true`）。

这是为了方便内网直连，代价是 App 内所有 HTTP 请求都不再被系统拦截。**如果你只用 HTTPS，把 `network_config.json` 里的 `true` 改成 `false`，或者直接删掉这个文件。**

### 说明

鸿蒙端目前是 WebView 壳，好处是界面和网页端永远一致、升级后端不用重新发版。网页里的「上传图片」在部分 ArkWeb 版本可能唤不起系统相册，这时用图片地址代替即可。后续如果要做原生列表、扫码录入、桌面卡片，再单独写 ArkTS 页面调 REST API。

## 数据与备份

所有数据在 `data/`：

```
data/
├── db.json          # 旧版收藏数据（保留兼容 /api/items）
├── vault.json       # 网页端（NSVault）收藏与心愿单
├── albums/          # 游戏相册原图/视频（按内容哈希去重）
├── backups/         # 每天第一笔写入时备份一份，保留 14 天
├── uploads/         # 上传的封面
└── secret.key       # 会话签名密钥（不要外传）
```

- 网页右上角菜单或页脚可以导出 / 导入 JSON
- 导入是**整库覆盖**，导入前会二次确认
- 迁移服务器：把整个 `data/` 拷过去即可
- 备份建议：把 `data/` 纳入 NAS 的快照或定时同步

## API

所有写接口需要登录（设置了 `CV_PASSWORD` 时），用 cookie 维持会话。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 健康检查，返回是否启用密码 |
| GET | `/api/session` | 当前登录状态 |
| POST | `/api/login` | `{ password }`，成功后下发 30 天 cookie |
| POST | `/api/password` | `{ password }`，修改密码（需已登录），立即生效 |
| POST | `/api/logout` | 退出 |
| GET | `/api/items?type=&platform=&tag=&q=&sort=` | 列表，`type` 为 `owned` / `wish` |
| POST | `/api/items` | 新建 |
| GET/PATCH/DELETE | `/api/items/:id` | 单条读取、修改、删除 |
| GET | `/api/stats` | 数量与花费汇总 |
| GET | `/api/tags` | 全部标签 |
| POST | `/api/upload` | `multipart/form-data`，字段名 `file`，最多 8 张、单张 12MB |
| GET | `/api/export` | 导出 JSON |
| POST | `/api/import` | 覆盖导入（旧版格式） |
| GET/PUT | `/api/vault` | 网页端（NSVault）整库读取 / 覆盖保存 |
| GET | `/api/albums?game=` | 相册列表（`game` 为游戏 id 的 SHA-256） |
| POST | `/api/albums/upload?game=&hash=&name=&mime=&date=` | 上传原图/视频（原始二进制 body） |
| GET/DELETE | `/api/albums/:game/:hash` | 读取（支持 Range）/ 删除 |
| POST/GET | `/api/albums/thumb?hash=`、`/api/albums/thumbs/:hash` | 缩略图上传/读取 |

`sort` 可选：`updated`（默认）、`created`、`title`、`purchase`、`priceDesc`、`priceAsc`。

## 网页端来源与许可

- 网页端基于开源项目 [NSVault](https://github.com/GuLu-Mi/NSVault)（MIT License）的 Android/Windows 前端移植，交互与视觉保持一致；改动集中在存储桥接（`public/vault-bridge.js`）和少量路径适配。
- NSVault 的卡面图片、卡带模型、游戏目录等素材体积较大（约 570MB），**不进入本仓库**。首次部署后运行：

```bash
bash tools/fetch-nsvault-library.sh   # 下载官方 0.4.0 APK 并解出 assets 到 public/library/
```

- 游戏图像、角色和商标的权利归各自权利人；NSVault 代码许可不涵盖这些素材。原始项目采用 MIT 许可证，副本见 `public/LICENSE-NSVault.txt`。

## 安全设计

- 密码用恒定时间比较，登录失败按 IP 限流（10 分钟 8 次）
- 会话是 HMAC-SHA256 签名的 HttpOnly cookie，30 天有效
- 上传只认文件头，不认扩展名；只接受 JPG / PNG / WebP / GIF，SVG 一律拒绝
- 静态文件与上传目录都做了路径穿越校验
- 默认 CSP 只允许同源脚本，外链图片走 `img-src https:`
- 没有第三方依赖，没有 CDN，没有遥测

## 目录结构

```
cartridge-vault/
├── server.js              # HTTP 服务与路由
├── lib/
│   ├── store.js           # JSON 存储、统计、导入导出
│   ├── auth.js            # 密码、会话、限流
│   └── multipart.js       # 极简上传解析
├── public/                # 网页端（NSVault fork，原生 JS，无构建）
│   └── library/           # 卡面、封面、模型、目录数据（体积大，不入库）
│   ├── index.html
│   ├── app.js
│   ├── style.css
│   ├── sw.js              # Service Worker
│   ├── manifest.webmanifest
│   └── icons/
├── harmony/               # 鸿蒙工程（git subtree 合入，保留独立历史）
├── deploy/                # nginx / systemd 示例
├── Dockerfile
└── docker-compose.yml
```

## 后续可以加

- 扫码录入：扫卡带盒背面条码，自动带出名称和封面
- 元数据补全：接 IGDB / 豆瓣条目，减少手填
- 价格曲线：记录历史低价，心愿单降价提醒
- 多用户：现在的密码是单用户共用，多人用需要加账号体系
- 原生鸿蒙列表页：脱离 WebView，做桌面卡片和华为分享

## 已知取舍

- 数据用 JSON 文件而不是 SQLite：个人收藏几百条的规模完全够用，备份和迁移就是拷一个文件；上万条再换 SQLite 不迟
- 前端没有框架和构建步骤：改一行 CSS 刷新就能看到，NAS 上也不用装 node_modules
- 图片不做压缩和缩略图：避免引入 sharp 之类的原生依赖，上传前自己压一下更省空间
