import { Hono } from 'hono';
import type { AppEnv } from '../index';
import { authMiddleware } from '../middleware/auth';

export const logRoutes = new Hono<AppEnv>()
  .use('*', authMiddleware)

  /** 当前用户日志（可按任务 / 状态过滤，分页） */
  .get('/', async (c) => {
    const userId = c.get('user').id;
    const taskId = c.req.query('task_id') || '';
    const status = c.req.query('status') || '';
    const limit = Math.min(Math.max(Number(c.req.query('limit')) || 50, 1), 200);
    const offset = Math.max(Number(c.req.query('offset')) || 0, 0);

    const conditions = ['l.user_id = ?'];
    const binds: (string | number)[] = [userId];
    if (taskId) {
      conditions.push('l.task_id = ?');
      binds.push(taskId);
    }
    if (status === 'ok' || status === 'fail') {
      conditions.push('l.status = ?');
      binds.push(status);
    }

    const where = conditions.join(' AND ');
    const logs = await c.env.DB.prepare(
      `SELECT l.*, t.name AS task_name, t.type AS task_type FROM task_logs l
       LEFT JOIN tasks t ON t.id = l.task_id
       WHERE ${where} ORDER BY l.created_at DESC LIMIT ? OFFSET ?`,
    )
      .bind(...binds, limit, offset)
      .all();
    const total = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM task_logs l WHERE ${where}`)
      .bind(...binds)
      .first<{ n: number }>();

    return c.json({ logs: logs.results ?? [], total: total?.n ?? 0, limit, offset });
  });
