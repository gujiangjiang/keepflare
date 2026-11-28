import { Hono } from 'hono';
import type { AppEnv } from '../index';
import { authMiddleware } from '../middleware/auth';
import { listAdaptersMeta } from '../core/registry';
import { getSystemSettings } from '../lib/settings';

export const miscRoutes = new Hono<AppEnv>()
  /** 健康检查（无鉴权，可被 http 适配器自测使用） */
  .get('/health', (c) => c.json({ ok: true, service: 'keepflare', ts: Date.now() }))

  /** 公开设置（登录页展示站点名与公告、注册开关） */
  .get('/public/settings', async (c) => {
    const s = await getSystemSettings(c.env.DB);
    return c.json({
      site_name: s.site_name,
      announcement: s.announcement,
      registration_enabled: s.registration_enabled,
    });
  })

  /** 适配器元信息（前端动态表单） */
  .get('/adapters', authMiddleware, (c) => {
    return c.json({ adapters: listAdaptersMeta() });
  })

  /** 仪表盘统计 */
  .get('/stats', authMiddleware, async (c) => {
    const userId = c.get('user').id;
    const since24h = Date.now() - 24 * 3600_000;

    const taskStats = await c.env.DB.prepare(
      `SELECT COUNT(*) AS total,
              SUM(CASE WHEN enabled = 1 THEN 1 ELSE 0 END) AS enabled_count,
              SUM(CASE WHEN last_status = 'fail' THEN 1 ELSE 0 END) AS failing
       FROM tasks WHERE user_id = ?`,
    )
      .bind(userId)
      .first<{ total: number; enabled_count: number | null; failing: number | null }>();
    const logStats = await c.env.DB.prepare(
      `SELECT COUNT(*) AS total, SUM(CASE WHEN status = 'ok' THEN 1 ELSE 0 END) AS ok_count
       FROM task_logs WHERE user_id = ? AND created_at > ?`,
    )
      .bind(userId, since24h)
      .first<{ total: number; ok_count: number | null }>();

    const total = taskStats?.total ?? 0;
    const enabledCount = taskStats?.enabled_count ?? 0;
    return c.json({
      total_tasks: total,
      enabled_tasks: enabledCount,
      disabled_tasks: total - enabledCount,
      failing_tasks: taskStats?.failing ?? 0,
      runs_24h: logStats?.total ?? 0,
      success_rate_24h: logStats?.total ? Math.round(((logStats.ok_count ?? 0) / logStats.total) * 100) : null,
    });
  });
