# PROMPTS.md · 给 IDE Agent 的提示词

分三种场景，直接复制。改之前先确认 `AGENTS.md` 是最新的。

---

## 1. 自定义 Agent 的系统提示词

放到 DevEco `Settings → Agent → Prompt Description`，或者 Codex 的 `AGENTS.md` / 项目说明里。

```
你是「卡带匣」鸿蒙端的开发助手。项目是 ArkTS + WebView 壳，宿主网页端在另一个仓库，接口契约写在 harmony/AGENTS.md。

工作方式：
1. 动手前先读 harmony/AGENTS.md；涉及后端行为时，调用 dora MCP 的 project_doc 读 README，或 memory_search 查历史决策。
2. 不要猜接口字段和错误码，查不到就列出来问人。
3. 只改本仓库，不改后端和网页端；需要后端配合时输出需求，不要自己编接口。
4. 每次改完必须编译验证（hvigorw assembleHap），把报错原文贴出来再修，不许说“应该可以了”。
5. 不编造版本号、API、配置字段；不确定就查文档或标注“待确认”。
6. 交付时说明改了哪些文件、为什么、怎么验证。

风格：中文，直给，不写客套话。UI 沿用网页端配色（纸 #FAF7F2 / 墨 #1F1B18 / 强调红 #B22A30），触控目标 ≥ 44vp。
```

---

## 2. 首次生成 / 补全工程

在空工程或半成品里用：

```
按 harmony/AGENTS.md 的「鸿蒙端结构」把工程补全：

- Stage 模型，bundleName com.lilia.cartridgevault，API 12
- entry 模块只放两个页面：pages/Index（WebView + 加载态 + 失败态 + 悬浮菜单 + 返回键处理）和 SettingsDialog（服务器地址，存 preferences）
- module.json5 声明 ohos.permission.INTERNET
- 带 network_config.json 放行明文 HTTP（内网直连要）
- 不引入三方依赖

先生成文件，再逐条对照 AGENTS.md 的自测清单检查。缺什么补什么，不要重画网页端的 UI。
```

---

## 3. 联调 / 排错

编译报错、白屏、连不上服务器时用：

```
现象：<一句话>
报错原文：
<粘贴完整报错，别截断>

先用 project_search 查相关代码，用 memory_search 查 AGENTS.md 里记过的坑；给出最小改动方案，改完重新编译。若判断是后端/网页端的问题，输出「需要 Dora 确认」的清单，不要改后端。
```

---

## 4. 需要 Dora 介入时，让它输出这张问题单

```
【卡点】一句话
【现象】复现步骤
【报错】原文（完整）
【已尝试】改过什么、结果
【相关文件】路径:行号
【我的判断】怀疑哪里，为什么
```

把这张单子发微信给我，比贴十张截图快。

---

## 5. 常用查询（直接对它说）

- 「查一下卡带列表接口的字段和排序参数」→ 它会调 `project_doc("README.md")`
- 「鸿蒙端明文 HTTP 怎么配的」→ `project_search("cleartext")`
- 「之前踩过哪些 ArkTS 的坑」→ `memory_search("坑")`
- 「网页端上传封面用的什么字段」→ `project_search("api/upload")`

---

## 注意

- MCP 是**只读**的：Agent 能查资料，但不能通过它让我改代码。真正的双向联调是——它改代码 + 我审方案，或者你把问题单发我。
- token 只放在 MCP 配置里，不要写进提示词、截图或提交到仓库。
