# AGENTS.md — KeepFlare 开发与 AI 协作规范

本文件面向人类贡献者与 AI 编码代理（Codex / Claude Code / OpenCode 等），说明本仓库的结构、约定与扩展方式。开始改动前请先读完本文。

## 1. 项目概览

KeepFlare 是运行在 Cloudflare Workers 上的多协议云服务保活平台：

- **运行时**：Cloudflare Workers（`src/`，TypeScript + Hono）
- **存储**：Cloudflare D1（SQLite，`db/schema.sql`）
- **调度**：Cron Triggers 每分钟触发 `scheduled()` → `src/core/engine.ts`
- **前端**：`public/` 下的 Vue 3 SPA（ES Module，免构建），Workers Assets 托管
- **通知**：`src/core/notify.ts`，多渠道适配

## 2. 目录结构

```
src/
├── index.ts              # Hono 应用入口，挂载各路由 + 导出 scheduled
├── types.ts              # Env / UserRow / TaskRow 等类型
├── lib/
│   ├── crypto.ts         # PBKDF2 密码哈希、JWT(HS256) 签发校验、JWT 密钥自举
│   └── settings.ts       # settings 表读写与默认值
├── middleware/auth.ts    # authMiddleware / requireAdmin
├── routes/               # auth / tasks / logs / notify / admin / misc
└── core/
    ├── engine.ts         # 调度引擎：到期任务拉取、执行、日志、通知触发
    ├── registry.ts       # 适配器注册表（新增协议在这里登记）
    ├── notify.ts         # 通知渠道实现与发送
    ├── types.ts          # KeepAliveAdapter / KeepAliveResult / FieldDef
    └── adapters/         # http / upstash / tcp / ssh / redis
public/
├── index.html            # SPA 壳
└── assets/
    ├── vendor/           # vue.esm-browser.prod.js（本地 vendor，禁改）
    ├── style.css         # 设计系统（CSS 变量，深浅主题）
    ├── api.js / store.js # 请求封装与全局状态
    ├── app.js            # 入口、hash 路由、布局壳
    ├── components/ui.js  # 通用小组件（徽章 / 分页 / 空态等）
    └── pages/            # login / dashboard / tasks / logs / notify / profile / admin
db/schema.sql             # D1 表结构（users / tasks / task_logs / settings）
```

## 3. 开发命令

```bash
npm install
npm run dev               # 本地开发（先执行 db:schema:local）
npm run typecheck         # tsc --noEmit，提交前必须通过
npm run deploy            # 部署到 Cloudflare
npm run db:schema:local   # 应用本地 D1 表结构
npm run db:schema:remote  # 应用远程 D1 表结构
bash scripts/smoke.sh     # 冒烟测试（需先启动 npm run dev），10 项端到端检查
```

> 手动触发本地调度：`POST http://localhost:8787/cdn-cgi/local/explorer/api/local/scheduled?worker=keepflare`，body `{"cron":"* * * * *"}`（wrangler ≥4.16 的 Local Explorer API；旧版为 GET /__scheduled）。

## 4. 提交规范（必须遵守）

- Conventional Commits：`<type>: <中文简述>`，type 取 `feat / fix / docs / style / refactor / perf / chore`
- **一处修改 = 一次提交**：独立改动点单独 commit，改完一处立即 `git add -A && git commit`
- 标题外必须空一行附正文，逐条列出改动细节：

```bash
git commit -m "feat: 新增 XX 模块" -m "- 改动点一
- 改动点二（涉及模块 / 文件）
- CHANGELOG 同步情况"
```

- 主要任务完成：递增版本号（README 徽章 + CHANGELOG 新版本小节）后 `git push origin main`
- 大重构 / 大变动：提升次版本号（如 0.1.x → 0.2.0）

## 5. 编码约定

- 后端 TypeScript 严格模式；D1 查询用 `.bind()` 参数化，禁止字符串拼接 SQL
- 所有 ID 使用 `crypto.randomUUID()`；时间戳统一毫秒 epoch（`Date.now()`）
- 用户输入校验放在路由层；适配器内部只负责「执行并返回结果」
- 面向用户的文案用简体中文；代码标识符用英文
- 前端不引入构建步骤：页面组件用 Options API + 模板字符串，样式统一走 `style.css` 的设计令牌（CSS 变量）
- 新增依赖需谨慎：Workers 运行时不支持 Node 原生模块，优先用 Web 标准 API

## 6. 如何新增一个保活协议（适配器）

1. 在 `src/core/adapters/` 新建 `xxx.ts`，实现 `KeepAliveAdapter`：

   - `type` / `name` / `description` / `icon`：注册表元信息
   - `fields: FieldDef[]`：声明配置字段（前端据此动态渲染表单，后端据此校验）
   - `run(cfg, ctx)`：执行保活动作，返回 `{ ok, message, latencyMs }`；内部自行处理超时与异常，**尽量抛出友好中文错误**
2. 在 `src/core/registry.ts` 登记该适配器（注册表是唯一事实来源）
3. 如需新表或设置项，同步修改 `db/schema.sql` 与 `src/lib/settings.ts`
4. CHANGELOG 的 Unreleased 段补一行 `Added`
5. 本地验证：`npm run typecheck` + 在 UI 中创建该类型任务手动执行

参考实现：`adapters/ssh.ts`（TCP + 协议握手）结构最完整，可作为模板。

## 7. 如何新增一个通知渠道

1. 在 `src/core/notify.ts` 的 `CHANNEL_TYPES` 中登记渠道（含前端表单字段声明）
2. 在 `sendToChannel()` 中按 `channel.type` 实现发送逻辑（10s 超时，失败仅记录不抛出）
3. 在 `public/assets/pages/notify.js` 无需改动 —— 渠道表单由 `CHANNEL_TYPES` 驱动动态渲染
4. 更新 README 通知渠道列表 + CHANGELOG

## 8. 数据与安全注意

- 密码：PBKDF2-SHA256，迭代 100k，格式 `pbkdf2$iters$salt$hash`，禁止回传哈希
- 会话：JWT（HS256，7 天），密钥优先取 `JWT_SECRET` secret，否则自举到 settings 表
- 敏感配置（Token / 密码字段）在前端用 `password` 输入框，日志中不得打印明文
- 管理员判定以 `users.role === 'admin'` 为准；首个注册用户自动成为管理员
- 适配器执行结果只存摘要消息，不存完整响应体（防止凭据泄漏到日志）
