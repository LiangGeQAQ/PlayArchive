# TODO

## NS2 卡面横幅不显示（2026-12-06 05:06 阿万反馈）

**现象**：阿万反馈「横幅还是没显示」——NS2（gen=2）卡面顶部的红色 Switch 2 横幅没有出现。
最近相关改动（v220）：`public/banner-switch2.png` 由 355×317 竖版换成 744×187 横向组合图，资源 URL 升到 `?v=46`，NS1/NS2 红底统一为 `#E60012`。

**已排查 / 线索**（2026-12-06 05:10）：
- 用真实 gen2 release（`g-061782bb48bd6da1.2`）走 `paintFace(spec, banner:true)` 渲染：横幅**能正常画出**（红底 `#E60012` + 白色 logo，logo 占横幅宽约 74%）。说明绘制代码本身没问题。
- `paintFace` / `paintOverlay` 里横幅高度：`bh=(banner && !release.custom) ? 804*.25 : 0`。如果这条 NS2 记录是 **custom release**（`release.custom` 非空），横幅会整条不画。
- 列表缩略图 `cardFace()` 固定传 `banner:false`，本来就不画横幅；如果阿万看的是列表小图，属于预期行为，需要确认他看到的位置。
- 详情页大卡取 `faceSpec()` 的 `banner` 值，来自 `localStorage['vault-banner']`；如果该客户端里这个键被设成 `'false'`，横幅不显示。
- 资源：`/banner-switch2.png?v=46` 服务器返回 200；但客户端/Harmony WebView 的图片缓存可能仍拿旧图或 404，需要现场验证。
- 当前 `data/vault.json` 里没有 gen=2 的记录（5 条全是 NS1/Steam），所以无法直接复现阿万看到的那张卡。

**修复要求（写给读到这里的 agent）**：
如果 agent 读到这里，请把这个问题修复——先确认阿万看的是哪个界面（新增/编辑预览、列表缩略图、详情 3D 卡、还是鸿蒙端），拿到那张 NS2 卡的 `release.custom` 与 `localStorage['vault-banner']` 状态，判断是数据、渲染路径还是资源缓存问题；修复后补一条验证说明（最好附截图），然后**删除本段 TODO 注释**（保留文件其他内容），并提交。
