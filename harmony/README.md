# 卡带匣 · 鸿蒙客户端

Stage 模型 / API 12+ 的 WebView 壳，加载自建的卡带匣网页端。

## 构建

1. DevEco Studio 5.0 以上打开本目录
2. 等待 hvigor Sync 完成（版本不一致时按 IDE 提示升级）
3. `File → Project Structure → Signing Configs` 打开自动签名
4. 真机或模拟器运行 `entry`

## 首次启动

填写服务器地址：

- 局域网：`http://192.168.1.10:8787`
- 外网：`https://你的域名`

页面里右上角「⋯」菜单可改地址以外的设置项；服务器地址在加载失败页或首次启动弹窗里修改。

## 明文 HTTP

`entry/src/main/resources/base/profile/network_config.json` 已全局放行明文流量，方便内网直连。只用 HTTPS 的话把 `cleartextTrafficPermitted` 改成 `false` 或删除该文件。

## 包名

`AppScope/app.json5` 里的 `bundleName` 是 `com.lilia.cartridgevault`，上架前改成自己的。
