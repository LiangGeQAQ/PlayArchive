# memory-mcp · 把卡带匣上下文接进 IDE 里的 Agent

给 DevEco Studio 的 CodeGenie（或任何 MCP 客户端）用的**只读**服务。它不做写操作、不执行命令，只回答四件事：

| 工具 | 作用 |
| --- | --- |
| `project_doc` | 读两个仓库里的文档 / 源码 |
| `project_tree` | 列文件树 |
| `project_search` | 全项目全文搜索 |
| `memory_search` | 查 Dora 关于这个项目的长期记忆（只回项目相关、且过滤了私人信息的行） |

## 启动

```bash
cd /volume2/SATA2/cartridge-vault/tools/memory-mcp
MCP_TOKEN='换成你自己的随机串' node server.js
```

| 环境变量 | 默认 | 说明 |
| --- | --- | --- |
| `MCP_PORT` | `8790` | 监听端口 |
| `MCP_HOST` | `0.0.0.0` | 监听地址 |
| `MCP_TOKEN` | 空 | 必填；为空时拒绝所有请求 |
| `MCP_ROOTS` | 两个卡带匣仓库 | 允许读取的目录，逗号分隔 |
| `MCP_WORKSPACE` | `/root/.openclaw/workspace` | 记忆文件所在目录 |

健康检查：`GET /health`（不需要 token）。

## 在 DevEco Studio 里配置

要求 **DevEco Studio 6.0.1 Beta1 及以上**（CodeGenie 的 MCP 入口从这版开始有）。

1. `Settings` → `MCP` → `Add Manually`
2. 二选一填：

   - Streamable HTTP（推荐）：`http://<NAS_IP>:8790/mcp?token=<TOKEN>`
   - SSE：`http://<NAS_IP>:8790/sse?token=<TOKEN>`

3. 保存后应该能看到 4 个工具；看不到就先在浏览器打开 `/health` 确认服务活着
4. `Settings` → `Agent` → `Create Agent`，`MCP Tools` 勾上这个服务，Prompt 写：

   > 先读 harmony/AGENTS.md，再回答问题。改鸿蒙端代码前先确认后端接口契约。

5. 在对话框左下角切到这个 Agent 用

## 安全边界

- 只读：没有任何写文件、执行命令、发消息的工具
- 路径白名单：只允许两个仓库目录，`../../` 之类会被拒绝
- 记忆检索会丢弃含「小席 / 凉凉 / 微信 / 密码 / token」等私人信息的行
- token 用恒定时间比较；不支持匿名访问
- 服务本身不做 TLS，建议只在局域网或 tailnet 内使用；要公网就套 nginx + HTTPS

## 一个提醒

现在是用 nohup 临时起的，NAS 重启就没了。要长期用，我可以加 systemd 或塞进 docker-compose。
