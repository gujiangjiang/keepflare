# KeepFlare

[![Version](https://img.shields.io/badge/version-0.1.0-5b8cff)](./CHANGELOG.md)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](./LICENSE)
[![Platform](https://img.shields.io/badge/platform-Cloudflare%20Workers-F38020?logo=cloudflare&logoColor=white)](https://workers.cloudflare.com)
[![DB](https://img.shields.io/badge/storage-Cloudflare%20D1-blue)](https://developers.cloudflare.com/d1/)

> 🔥 基于 **Cloudflare Workers** 的多协议云服务保活平台 —— 一分钟级调度、多账号多任务、通知推送、现代化 Web 管理界面，全程免费额度可跑。

KeepFlare 的初衷是给 **Upstash Redis** 等有「闲置回收」策略的免费云服务续命：由 Cloudflare Cron 每分钟驱动调度引擎，按你设置的周期自动向目标服务发起真实协议请求（HTTPS / SSH / TCP / Redis 等），把执行结果记录成日志、统计成报表，并在任务失败或恢复时推送通知。

## ✨ 功能特性

- **多协议保活引擎**：适配器化设计，内置 HTTP(S)、Upstash REST、TCP 拨测、SSH 协议握手、Redis RESP，五类协议开箱即用，扩展一个新协议只需实现一个适配器
- **多账号 / 多任务**：每个注册用户独立空间，可创建任意多个保活任务；每个任务独立配置凭据，天然支持「同一服务多个账号」
- **分钟级调度**：Cron Trigger 每分钟驱动，任务间隔 1 分钟 ~ 30 天自由设定，新建任务即刻执行首轮
- **执行反馈**：每次执行落库为日志（状态 / 耗时 / 返回信息），仪表盘展示成功率与最近执行，任务支持手动「立即执行」
- **通知推送**：Telegram / Discord / Bark / Server酱 / 自定义 Webhook / Resend 邮件，支持失败告警、失败+恢复、每次执行、从不 四种策略，可发送测试消息
- **注册与登录**：邮箱 + 密码注册（PBKDF2 加盐哈希），JWT 会话，支持邀请码与注册开关
- **管理员后台**：用户管理（启停 / 重置密码 / 删除 / 角色调整）、全站任务管理、系统设置（站点名 / 公告 / 注册开关 / 邀请码 / 配额）
- **现代化前端**：Vue 3 单页应用，深色 / 浅色主题，响应式布局，免构建直接部署

## 🔌 支持的保活协议

| 协议 | 类型 | 说明 |
| --- | --- | --- |
| HTTP(S) | `http` | 通用 HTTP/HTTPS 请求保活：自定义方法、Header、Body，校验状态码与关键字 |
| Upstash Redis | `upstash` | 走 Upstash REST API（`/ping`、`/set/...`），Bearer Token 鉴权，官方推荐的续命方式 |
| TCP 拨测 | `tcp` | 任意 TCP 端口连通性保活：可发送自定义载荷、校验 Banner（MySQL / Mongo / 游戏服等） |
| SSH | `ssh` | SSH 协议握手保活：真实完成 SSH 版本交换（Version Exchange）并校验对端 Banner |
| Redis | `redis` | 原生 RESP 协议：PING / AUTH / SET，支持 TLS，适用于任意 Redis 实例 |

> 规划中：Docker Registry、GitHub Actions 保活、UptimeKuma Heartbeat、QStash 等，欢迎在 Issue 中提名。

## 🚀 快速部署

### 1. 准备

```bash
git clone https://github.com/gujiangjiang/keepflare.git
cd keepflare
npm install
```

### 2. 创建 D1 数据库并初始化表结构

```bash
npx wrangler d1 create keepflare
# 把输出的 database_id 填入 wrangler.jsonc 的 d1_databases 段
npx wrangler d1 execute keepflare --remote --file=./db/schema.sql
```

### 3. 部署

```bash
npx wrangler deploy
```

（可选）固定 JWT 签名密钥，未设置时系统会自动生成并保存到 D1：

```bash
npx wrangler secret put JWT_SECRET
```

部署完成后打开 `https://keepflare.<你的子域>.workers.dev`，**第一个注册的用户自动成为管理员**。

### 4. 本地开发

```bash
npm run db:schema:local   # 初始化本地 D1
npm run dev               # wrangler dev，默认 http://localhost:8787
```

本地触发一次 Cron 调度（开发调试用）：

```bash
curl "http://localhost:8787/__scheduled?cron=*+*+*+*+*"
```

## 🧭 使用指引

1. **注册 / 登录**：进入首页注册账号（首位用户即管理员）
2. **创建任务**：「任务」→「新建任务」，选择协议类型，表单会按协议动态渲染；例如 Upstash 填 REST 端点与 Token，命令路径保持 `/ping` 即可
3. **配置通知**：「通知」页绑定 Telegram / Bark 等渠道并保存，可用「测试」按钮验证连通性
4. **观察反馈**：仪表盘查看成功率与待执行数；「日志」页可按任务 / 状态筛选执行明细

> 💡 Upstash 免费实例闲置 30 天会被回收，建议保活周期设为每 6~24 小时一次（免费额度每日 500 条命令完全够用）。

## 📁 目录结构

```
keepflare/
├── src/                  # Worker 后端（TypeScript + Hono）
│   ├── index.ts          # 入口：路由挂载 + scheduled 处理器
│   ├── routes/           # auth / tasks / logs / notify / admin / misc
│   ├── core/             # 保活引擎、协议适配器、通知模块
│   │   └── adapters/     # http / upstash / tcp / ssh / redis
│   ├── lib/              # JWT、密码哈希、设置存取
│   └── middleware/       # 认证与权限中间件
├── db/schema.sql         # D1 表结构与索引
├── public/               # 前端 SPA（Vue 3，免构建）
├── wrangler.jsonc        # Cloudflare 部署配置
├── AGENTS.md             # AI 协作与开发规范
└── CHANGELOG.md          # 变更日志
```

## ❓ FAQ

**Q：SSH 保活会登录我的服务器吗？**
不会。SSH 适配器只做协议级握手（版本交换 + Banner 校验），不进行身份认证，不会在你的服务器上执行任何命令；它足以让连接日志持续刷新并确认端口存活。

**Q：所有服务都跑在 Cloudflare 上吗？**
是。Worker 承载 API 与调度，D1 存数据，Cron Trigger 驱动引擎，静态资源由 Workers Assets 托管，无需额外服务器。

**Q：调度会重复执行吗？**
调度引擎按「任务到期」批量拉取执行，极端情况下（多实例并发）同一任务可能极小概率重跑一次，对保活场景无影响。

## 📄 许可证

[MIT](./LICENSE) © 2026 KeepFlare Contributors
