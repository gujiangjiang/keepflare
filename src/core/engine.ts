import { adapters } from './registry';
import { normalizeConfig } from './types';
import { notifyTaskEvent } from './notify';
import { getSystemSettings } from '../lib/settings';
import { safeJsonParse } from '../types';
import type { Env, TaskRow, UserRow } from '../types';

export interface ExecuteResult {
  ok: boolean;
  message: string;
  latencyMs: number;
}

/** 单并发批量上限 */
const CONCURRENCY = 10;
/** 日志保留天数 */
const LOG_RETENTION_DAYS = 30;

/**
 * 执行单个保活任务：调用适配器 → 更新任务状态 → 写日志 → 按策略通知
 */
export async function executeTask(env: Env, task: TaskRow): Promise<ExecuteResult> {
  const adapter = adapters[task.type];
  let result: ExecuteResult;

  if (!adapter) {
    result = { ok: false, message: `未知的任务类型：${task.type}`, latencyMs: 0 };
  } else {
    const { config, error } = normalizeConfig(adapter, safeJsonParse(task.config, {}));
    if (error) {
      result = { ok: false, message: `任务配置无效：${error}`, latencyMs: 0 };
    } else {
      const timeoutSec = Number(config['timeout_seconds']) > 0 ? Number(config['timeout_seconds']) : 15;
      const started = Date.now();
      try {
        const r = await adapter.run(config, { timeoutMs: timeoutSec * 1000 });
        result = { ok: r.ok, message: r.message, latencyMs: r.latencyMs };
      } catch (err) {
        result = {
          ok: false,
          message: `执行异常：${err instanceof Error ? err.message : String(err)}`,
          latencyMs: Date.now() - started,
        };
      }
    }
  }

  const now = Date.now();
  const nextRunAt = now + task.interval_minutes * 60_000;

  await env.DB.prepare(
    `UPDATE tasks SET last_run_at = ?, last_status = ?, last_message = ?, last_latency_ms = ?, next_run_at = ? WHERE id = ?`,
  )
    .bind(now, result.ok ? 'ok' : 'fail', result.message.slice(0, 500), result.latencyMs, nextRunAt, task.id)
    .run();

  await env.DB.prepare(
    `INSERT INTO task_logs (id, task_id, user_id, status, message, latency_ms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(crypto.randomUUID(), task.id, task.user_id, result.ok ? 'ok' : 'fail', result.message.slice(0, 500), result.latencyMs, now)
    .run();

  // 通知（读取用户渠道；站点名取系统设置）
  try {
    const user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(task.user_id).first<UserRow>();
    if (user && user.status === 1) {
      const settings = await getSystemSettings(env.DB);
      await notifyTaskEvent(settings.site_name, user, task, result);
    }
  } catch (err) {
    console.error(`notify error for task ${task.id}:`, err);
  }

  return result;
}

/**
 * 调度引擎入口：拉取所有到期任务并分批并发执行
 */
export async function runDueTasks(env: Env): Promise<{ ran: number }> {
  const now = Date.now();
  const due = await env.DB.prepare(
    `SELECT t.* FROM tasks t JOIN users u ON u.id = t.user_id
     WHERE t.enabled = 1 AND u.status = 1 AND t.next_run_at <= ?
     ORDER BY t.next_run_at ASC LIMIT 200`,
  )
    .bind(now)
    .all<TaskRow>();

  const tasks = due.results ?? [];
  for (let i = 0; i < tasks.length; i += CONCURRENCY) {
    const batch = tasks.slice(i, i + CONCURRENCY);
    await Promise.allSettled(batch.map((task) => executeTask(env, task)));
  }

  await pruneOldLogs(env, now);
  return { ran: tasks.length };
}

/** 每次调度低概率触发：清理 30 天前的日志 */
async function pruneOldLogs(env: Env, now: number): Promise<void> {
  if (Math.random() >= 0.05) return; // 约 5% 概率执行，均摊成本
  const cutoff = now - LOG_RETENTION_DAYS * 24 * 3600_000;
  await env.DB.prepare('DELETE FROM task_logs WHERE created_at < ?').bind(cutoff).run();
}
