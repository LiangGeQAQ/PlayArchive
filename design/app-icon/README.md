# 应用图标素材 · PlayArchive（游藏）

> 状态：**仅素材归档，尚未接入包体**（`AppScope` 目前仍用旧的 `app_icon`）。
> 来源：阿万提供 AI 生成图，Dora 做裁切/分层/导出。
> 日期：2026-12-08

## 目录

```
design/app-icon/
├── source/                                  # 原始生成图（未处理）
│   ├── 2026-12-08-background-raw.jpg        # 浅薄荷径向渐变底图（1705×1635）
│   └── 2026-12-08-icon-illustration.jpg     # 开箱+卡带+心形插画（1254×1254）
├── export/                                  # 已处理、可直接用于分层图标
│   ├── icon-background-layer-1024.png       # 1024×1024 RGB 不透明
│   ├── icon-foreground-layer-1024.png       # 1024×1024 RGBA（真 Alpha 0–255）
│   └── icon-preview-1024.png                # 两张叠起来的预览
└── README.md
```

## 处理说明

- 原图 1254×1254 → LANCZOS 缩放到 1024×1024
- 前景：OpenCV 从四边泛洪（容差 14）抠掉 `#FBFCF7` 背景，alpha 高斯羽化 1.1px
  - 内容 bbox 约 182–824，四周安全边距 ≥18%
  - Alpha 实测 0–255（真透明，不是棋盘格示意）
- 背景：取原图角底色 `#FBFCF7`，满幅不透明，直角
- 未使用自绘 SVG 草稿（避免多轮迭代，等定稿再做）

## HarmonyOS 上架规范要点

- 分层图标：前景 + 背景两层，各 **1024×1024 PNG**
- 正方形、**不要自己画圆角**（系统按场景生成蒙版）
- 背景层**不允许透明像素**（包括圆角或内边距造成的透明）
- 前景层透明 PNG，主体留在中部安全区，不要贴边
- AGC 展示图标：另导出 216×216 PNG（以 AGC 当前提审页提示为准）
- 智能穿戴若支持：152×152 单层圆形（本项目暂不需要）

## 后续接入步骤（待做）

1. 复制两份 PNG 到 `harmony/AppScope/resources/base/media/`
   - `icon_background.png`
   - `icon_foreground.png`
2. 新建 `harmony/AppScope/resources/base/media/layered_image.json`：

   ```json
   {
     "layered-image": {
       "background": "$media:icon_background",
       "foreground": "$media:icon_foreground"
     }
   }
   ```

3. `harmony/AppScope/app.json5` 的 `"icon"` 改为 `"$media:layered_image"`
   （`entry` 的 `module.json5` 里若也配置了 icon，需要同步或删掉避免覆盖）
4. 用 DevEco Studio 5.0.5+ 的「图标再处理」生成各密度资源并校验
5. 导出 AGC 216×216 展示图

## 备注

- 如果后续想换构图，直接替换 `source/` 原图并告诉我重新分层，不要改 `export/` 里的成品
- 前景边缘在深色背景下若有轻微奶白描边，可再收紧容差或加 1px 收缩
