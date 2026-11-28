import { Hono } from 'hono';
import type { AppEnv } from '../index';
import { authMiddleware } from '../middleware/auth';
import { adapters } from '../core/registry';
import { normalizeConfig } from '../core/types';
import { executeTask } from '../core/engine';
import { getSystemSettings } from '../lib/settings';
import { safeJsonParse } from '../types';
import type { TaskRow } from '../types';

/** 任务输入（创建 / 更新共用） */
interface TaskInput {
  name: string;
  type: string;
  config: Record<string, unknown>;
  interval_minutes: number;
  notify_on: TaskRow['notify_on'];
  enabled: number;
}

function parseInput(raw: Record<string, unknown>): { input: TaskInput; error: string | null } {
  const name = String(raw['name'] ?? '').trim();
  const type = String(raw['type'] ?? '').trim();
  const rawConfig = raw['config'];
  const config = typeof rawConfig === 'string' ? safeJsonParse<Record<string, unknown>>(rawConfig, {}) : ((rawConfig ?? {}) as Record<string, unknown>);
  const interval = Number(raw['interval_minutes'] ?? 60);

  if (!name || name.length > 100) return { input: null as unknown as TaskInput, error: '任务名称必填且不超过 100 字' };
  const adapter = adapters[type];
  if (!adapter) return { input: null as unknown as TaskInput, error: `不支持的任务类型：${type}` };
  if (!Number.isFinite(interval) || interval < 1 || interval > 43200) {
    return { input: null as unknown as TaskInput, error: '执行间隔需在 1 分钟 ~ 30 天之间' };
  }
  if (!config || typeof config !== 'object') return { input: null as unknown as TaskInput, error: '任务配置无效' };

  const normalized = normalizeConfig(adapter, config);
  if (normalized.error) return { input: null as unknown as TaskInput, error: normalized.error };

  const notifyOn = String(raw['notify_on'] ?? 'failure');
  const allowedNotify = ['failure', 'failure_recovery', 'always', 'never'];
  return {
    input: {
      name,
      type,
      config: normalized.config,
      interval_minutes: Math.floor(interval),
      notify_on: (allowedNotify.includes(notifyOn) ? notifyOn : 'failure') as TaskRow['notify_on'],
      enabled: raw['enabled'] === false || raw['enabled'] === 0 ? 0 : 1,
    },
    error: null,
  };
}

export const taskRoutes = new Hono<AppEnv>()
  .use('*', authMiddleware)

  /** 任务列表（含 24h 执行统计） */
  .get('/', async (c) => {
    const userId = c.get('user').id;
    const tasks = await c.env.DB.prepare('SELECT * FROM tasks WHERE user_id = ? ORDER BY created_at DESC')
      .bind(userId)
      .all<TaskRow>();
    const since = Date.now() - 24 * 3600_000;
    const stats = await c.env.DB.prepare(
      `SELECT task_id, COUNT(*) AS total, SUM(CASE WHEN status = 'ok' THEN 1 ELSE 0 END) AS ok_count
       FROM task_logs WHERE user_id = ? AND created_at > ? GROUP BY task_id`,
    )
      .bind(userId, since)
      .all<{ task_id: string; total: number; ok_count: number }>();
    const statMap = new Map(stats.results.map((r) => [r.task_id, r]));

    return c.json({
      tasks: (tasks.results ?? []).map((t) => ({
        ...t,
        stats_24h: {
          total: statMap.get(t.id)?.total ?? 0,
          ok: statMap.get(t.id)?.ok_count ?? 0,
        },
      })),
    });
  })

  /** 创建任务（首个到期时间设为当前，下一次 Cron 即执行首轮） */
  .post('/', async (c) => {
    const { input, error } = parseInput(await safeJsonParse(await c.req.text(), {}));
    if (error || !input) return c.json({ error }, 400);

    const settings = await getSystemSettings(c.env.DB);
    if (input.interval_minutes < settings.min_interval_minutes) {
      return c.json({ error: `执行间隔不能低于系统下限 ${settings.min_interval_minutes} 分钟` }, 400);
    }
    const count = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM tasks WHERE user_id = ?')
      .bind(c.get('user').id)
      .first<{ n: number }>();
    if ((count?.n ?? 0) >= settings.max_tasks_per_user) {
      return c.json({ error: `已达任务数量上限（${settings.max_tasks_per_user} 个），请联系管理员` }, 403);
    }

    const task: TaskRow = {
      id: crypto.randomUUID(),
      user_id: c.get('user').id,
      name: input.name,
      type: input.type,
      config: JSON.stringify(input.config),
      interval_minutes: input.interval_minutes,
      notify_on: input.notify_on,
      enabled: input.enabled,
      next_run_at: Date.now(),
      last_run_at: null,
      last_status: null,
      last_message: null,
      last_latency_ms: null,
      created_at: Date.now(),
    };
    await c.env.DB.prepare(
      `INSERT INTO tasks (id, user_id, name, type, config, interval_minutes, notify_on, enabled, next_run_at, last_run_at, last_status, last_message, last_latency_ms, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(task.id, task.user_id, task.name, task.type, task.config, task.interval_minutes, task.notify_on, task.enabled, task.next_run_at, null, null, null, null, task.created_at)
      .run();
    return c.json({ task }, 201);
  })

  /** 更新任务 */
  .put('/:id', async (c) => {
    const task = await c.env.DB.prepare('SELECT * FROM tasks WHERE id = ? AND user_id = ?')
      .bind(c.req.param('id'), c.get('user').id)
      .first<TaskRow>();
    if (!task) return c.json({ error: '任务不存在' }, 404);

    const { input, error } = parseInput(await safeJsonParse(await c.req.text(), {}));
    if (error || !input) return c.json({ error }, 400);

    const settings = await getSystemSettings(c.env.DB);
    if (input.interval_minutes < settings.min_interval_minutes) {
      return c.json({ error: `执行间隔不能低于系统下限 ${settings.min_interval_minutes} 分钟` }, 400);
    }

    await c.env.DB.prepare(
      `UPDATE tasks SET name = ?, type = ?, config = ?, interval_minutes = ?, notify_on = ?, enabled = ?, next_run_at = ? WHERE id = ?`,
    )
      .bind(input.name, input.type, JSON.stringify(input.config), input.interval_minutes, input.notify_on, input.enabled, Date.now(), task.id)
      .run();
    return c.json({ ok: true });
  })

  /** 删除任务（连带日志） */
  .delete('/:id', async (c) => {
    const id = c.req.param('id');
    const result = await c.env.DB.prepare('DELETE FROM tasks WHERE id = ? AND user_id = ?')
      .bind(id, c.get('user').id)
      .run();
    if (!result.meta.changes) return c.json({ error: '任务不存在' }, 404);
    await c.env.DB.prepare('DELETE FROM task_logs WHERE task_id = ?').bind(id).run();
    return c.json({ ok: true });
  })

  /** 手动立即执行 */
  .post('/:id/run', async (c) => {
    const task = await c.env.DB.prepare('SELECT * FROM tasks WHERE id = ? AND user_id = ?')
      .bind(c.req.param('id'), c.get('user').id)
      .first<TaskRow>();
    if (!task) return c.json({ error: '任务不存在' }, 404);
    const result = await executeTask(c.env, task);
    return c.json({ result });
  })

  /** 单任务日志 */
  .get('/:id/logs', async (c) => {
    const limit = Math.min(Math.max(Number(c.req.query('limit')) || 20, 1), 100);
    const offset = Math.max(Number(c.req.query('offset')) || 0, 0);
    const logs = await c.env.DB.prepare(
      'SELECT * FROM task_logs WHERE task_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?',
    )
      .bind(c.req.param('id'), c.get('user').id, limit, offset)
      .all();
    return c.json({ logs: logs.results ?? [] });
  });
