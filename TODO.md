# TODO

## NS2 卡面横幅不显示（2026-12-06 05:06 阿万反馈）— 已修复

**现象**：阿万反馈「横幅还是没显示」——NS2（gen=2）卡面顶部的红色 Switch 2 横幅没有出现。

**根因**（2026-12-06 复核确认）：`card-face.js` 的 `paintOverlay` 用 `bh=(banner && !release.custom)?804*.25:0` 计算横幅高度——阿万的两张 NS2 卡（Ancestors: The Humankind Odyssey、Attack on Titan 3）在 vault 里都是 **custom 录入**（`release` 为 `custom-*.2`，封面为上传图），被 `!release.custom` 条件整条跳过，横幅不画。绘制代码、`?v=46` 资源与 `vault-banner` 开关均正常。

**修复**：`paintOverlay` 的横幅条件去掉 `!release.custom`（custom 卡与官方库卡同样画平台横幅）；顺带删除 `paintFace` 里同条件的未使用死变量。Steam 卡不走 `paintFace`，不受影响。

**验证**（2026-12-06，用 NAS 生产库真实数据）：取阿万的 custom NS2 卡「Ancestors: The Humankind Odyssey」走 `paintFace(banner:true)` 渲染——横幅区红底占比 85.6%，白色 logo 占 12.9%（bbox 430×107，受 `maxW=430` 约束与 v220 横版组合图一致），横幅下方封面正常显示。截图：`ns2-custom-full.jpg` / `ns2-custom-banner-strip.png`。
