# Changelog

本项目的所有重要变更都将记录在此文件中。

格式基于 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，
版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [Unreleased]

## [0.1.0] - 2026-11-28

首个可用版本：以 Upstash 保活为起点，搭建完整的「调度引擎 + 协议适配器 + 多用户平台 + Web 管理界面」。

### Added

- 项目基础配置（Wrangler / TypeScript / Hono 脚本链）与 MIT 许可证
- D1 数据库 Schema：users / tasks / task_logs / settings 四表及索引
- 认证模块：注册 / 登录 / JWT 会话 / 密码修改，PBKDF2 密码哈希，首位注册用户自动成为管理员
- 保活协议适配器（5 类）：HTTP(S) 通用请求、Upstash Redis REST、TCP 端口拨测、SSH 协议握手、Redis RESP（PING/AUTH/SET，支持 TLS）
- 调度引擎：Cron 每分钟驱动，到期任务批量执行、结果落库、失败/恢复状态迁移通知
- 通知模块：Telegram / Discord / Bark / Server酱 / 自定义 Webhook / Resend 邮件，支持测试发送
- 任务管理：多账号多任务 CRUD、动态协议表单、立即执行、启停、按任务日志查询
- 管理员后台：用户管理（启停 / 重置密码 / 删除 / 角色）、全站任务管理、系统设置（站点名 / 公告 / 注册开关 / 邀请码 / 配额）
- 前端 SPA：Vue 3 免构建单页应用，仪表盘 / 任务 / 日志 / 通知 / 个人资料 / 管理员六个页面，深浅色主题

[Unreleased]: https://github.com/gujiangjiang/keepflare/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/gujiangjiang/keepflare/releases/tag/v0.1.0
