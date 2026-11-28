-- KeepFlare D1 Schema
-- 应用方式：
--   远程：npx wrangler d1 execute keepflare --remote --file=./db/schema.sql
--   本地：npx wrangler d1 execute keepflare --local  --file=./db/schema.sql

-- 用户表（首位注册用户自动成为管理员）
CREATE TABLE IF NOT EXISTS users (
  id              TEXT PRIMARY KEY,
  email           TEXT NOT NULL UNIQUE,
  username        TEXT NOT NULL DEFAULT '',
  password_hash   TEXT NOT NULL,
  role            TEXT NOT NULL DEFAULT 'user',      -- admin | user
  status          INTEGER NOT NULL DEFAULT 1,        -- 1 启用 / 0 禁用
  notify_channels TEXT,                              -- JSON: [{type, enabled, ...config}]
  created_at      INTEGER NOT NULL,                  -- epoch ms
  last_login_at   INTEGER
);

-- 保活任务表
CREATE TABLE IF NOT EXISTS tasks (
  id               TEXT PRIMARY KEY,
  user_id          TEXT NOT NULL,
  name             TEXT NOT NULL,
  type             TEXT NOT NULL,                    -- 适配器类型：http/upstash/tcp/ssh/redis
  config           TEXT NOT NULL DEFAULT '{}',       -- JSON：适配器 fields 配置
  interval_minutes INTEGER NOT NULL DEFAULT 60,      -- 执行间隔（分钟）
  notify_on        TEXT NOT NULL DEFAULT 'failure',  -- failure | failure_recovery | always | never
  enabled          INTEGER NOT NULL DEFAULT 1,
  next_run_at      INTEGER NOT NULL DEFAULT 0,       -- 下次到期时间（epoch ms）
  last_run_at      INTEGER,
  last_status      TEXT,                             -- ok | fail
  last_message     TEXT,
  last_latency_ms  INTEGER,
  created_at       INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_tasks_due  ON tasks(enabled, next_run_at);
CREATE INDEX IF NOT EXISTS idx_tasks_user ON tasks(user_id);

-- 执行日志表
CREATE TABLE IF NOT EXISTS task_logs (
  id         TEXT PRIMARY KEY,
  task_id    TEXT NOT NULL,
  user_id    TEXT NOT NULL,
  status     TEXT NOT NULL,                          -- ok | fail
  message    TEXT,
  latency_ms INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_logs_task ON task_logs(task_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_logs_user ON task_logs(user_id, created_at DESC);

-- 系统设置表（key-value，值为 JSON 或字符串）
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT
);
