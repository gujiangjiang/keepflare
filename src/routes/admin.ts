import { Hono } from 'hono';
import type { AppEnv } from '../index';
import { authMiddleware, requireAdmin } from '../middleware/auth';
import { getSystemSettings, setSetting } from '../lib/settings';
import { hashPassword } from '../lib/crypto';
import { safeJsonParse } from '../types';
import type { PublicUser, TaskRow, UserRow } from '../types';

/** 可通过 PUT /settings 修改的键白名单 */
const EDITABLE_SETTINGS = ['site_name', 'registration_enabled', 'invite_code', 'max_tasks_per_user', 'min_interval_minutes', 'announcement'] as const;

export const adminRoutes = new Hono<AppEnv>()
  .use('*', authMiddleware, requireAdmin)

  /** 用户列表（含任务数） */
  .get('/users', async (c) => {
    const search = (c.req.query('search') || '').trim().toLowerCase();
    const limit = Math.min(Math.max(Number(c.req.query('limit')) || 50, 1), 200);
    const offset = Math.max(Number(c.req.query('offset')) || 0, 0);

    const where = search ? 'WHERE LOWER(email) LIKE ? OR LOWER(username) LIKE ?' : '';
    const binds = search ? [`%${search}%`, `%${search}%`] : [];
    const users = await c.env.DB.prepare(
      `SELECT id, email, username, role, status, created_at, last_login_at FROM users ${where} ORDER BY created_at ASC LIMIT ? OFFSET ?`,
    )
      .bind(...binds, limit, offset)
      .all<PublicUser>();
    const counts = await c.env.DB.prepare('SELECT user_id, COUNT(*) AS n FROM tasks GROUP BY user_id').all<{ user_id: string; n: number }>();
    const countMap = new Map(counts.results.map((r) => [r.user_id, r.n]));
    const total = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM users ${where}`).bind(...binds).first<{ n: number }>();

    return c.json({
      users: (users.results ?? []).map((u) => ({ ...u, task_count: countMap.get(u.id) ?? 0 })),
      total: total?.n ?? 0,
    });
  })

  /** 更新用户（启停 / 角色 / 重置密码） */
  .patch('/users/:id', async (c) => {
    const target = await c.env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(c.req.param('id')).first<UserRow>();
    if (!target) return c.json({ error: '用户不存在' }, 404);
    const me = c.get('user');
    if (target.id === me.id) return c.json({ error: '不能修改自己的状态 / 角色' }, 400);

    const body = await safeJsonParse<Record<string, unknown>>(await c.req.text(), {});
    const updates: string[] = [];
    const binds: (string | number)[] = [];

    if (body['status'] !== undefined) {
      const status = Number(body['status']) === 1 ? 1 : 0;
      updates.push('status = ?');
      binds.push(status);
      // 禁用时停用其全部任务
      if (status === 0) {
        await c.env.DB.prepare('UPDATE tasks SET enabled = 0 WHERE user_id = ?').bind(target.id).run();
      }
    }
    if (body['role'] !== undefined) {
      const role = body['role'] === 'admin' ? 'admin' : 'user';
      updates.push('role = ?');
      binds.push(role);
    }
    if (body['password'] !== undefined) {
      const pw = String(body['password']);
      if (pw.length < 6) return c.json({ error: '新密码至少 6 位' }, 400);
      updates.push('password_hash = ?');
      binds.push(await hashPassword(pw));
    }
    if (updates.length === 0) return c.json({ error: '没有需要更新的字段' }, 400);

    await c.env.DB.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).bind(...binds, target.id).run();
    return c.json({ ok: true });
  })

  /** 删除用户（连带任务与日志） */
  .delete('/users/:id', async (c) => {
    const target = await c.env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(c.req.param('id')).first<UserRow>();
    if (!target) return c.json({ error: '用户不存在' }, 404);
    if (target.id === c.get('user').id) return c.json({ error: '不能删除自己' }, 400);
    if (target.role === 'admin') return c.json({ error: '不能删除管理员账号' }, 400);

    const taskIds = await c.env.DB.prepare('SELECT id FROM tasks WHERE user_id = ?').bind(target.id).all<{ id: string }>();
    const ids = (taskIds.results ?? []).map((r) => r.id);
    for (const taskId of ids) {
      await c.env.DB.prepare('DELETE FROM task_logs WHERE task_id = ?').bind(taskId).run();
    }
    await c.env.DB.prepare('DELETE FROM tasks WHERE user_id = ?').bind(target.id).run();
    await c.env.DB.prepare('DELETE FROM users WHERE id = ?').bind(target.id).run();
    return c.json({ ok: true, removed_tasks: ids.length });
  })

  /** 全站任务列表 */
  .get('/tasks', async (c) => {
    const tasks = await c.env.DB.prepare(
      `SELECT t.*, u.email AS user_email FROM tasks t LEFT JOIN users u ON u.id = t.user_id ORDER BY t.created_at DESC LIMIT 500`,
    ).all<TaskRow & { user_email: string | null }>();
    return c.json({ tasks: tasks.results ?? [] });
  })

  /** 管理员删除任务 */
  .delete('/tasks/:id', async (c) => {
    const id = c.req.param('id');
    const result = await c.env.DB.prepare('DELETE FROM tasks WHERE id = ?').bind(id).run();
    if (!result.meta.changes) return c.json({ error: '任务不存在' }, 404);
    await c.env.DB.prepare('DELETE FROM task_logs WHERE task_id = ?').bind(id).run();
    return c.json({ ok: true });
  })

  /** 系统设置读取 */
  .get('/settings', async (c) => {
    return c.json({ settings: await getSystemSettings(c.env.DB) });
  })

  /** 系统设置更新 */
  .put('/settings', async (c) => {
    const body = await safeJsonParse<Record<string, unknown>>(await c.req.text(), {});
    for (const key of EDITABLE_SETTINGS) {
      if (body[key] === undefined) continue;
      let value: string;
      if (typeof body[key] === 'boolean') value = body[key] ? 'true' : 'false';
      else if (key === 'max_tasks_per_user' || key === 'min_interval_minutes') {
        const n = Number(body[key]);
        if (!Number.isFinite(n) || n < 1 || n > 100000) return c.json({ error: `${key} 必须为正整数` }, 400);
        value = String(Math.floor(n));
      } else value = String(body[key]).slice(0, 500);
      await setSetting(c.env.DB, key, value);
    }
    return c.json({ ok: true, settings: await getSystemSettings(c.env.DB) });
  });
