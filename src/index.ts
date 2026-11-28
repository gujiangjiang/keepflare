import { Hono } from 'hono';
import type { Env, UserRow } from './types';
import { authRoutes } from './routes/auth';
import { taskRoutes } from './routes/tasks';
import { logRoutes } from './routes/logs';
import { notifyRoutes } from './routes/notify';
import { adminRoutes } from './routes/admin';
import { miscRoutes } from './routes/misc';
import { runDueTasks } from './core/engine';

export type AppEnv = { Bindings: Env; Variables: { user: UserRow } };

const app = new Hono<AppEnv>();

app.route('/api/auth', authRoutes);
app.route('/api/tasks', taskRoutes);
app.route('/api/logs', logRoutes);
app.route('/api/notify', notifyRoutes);
app.route('/api/admin', adminRoutes);
app.route('/api', miscRoutes);

app.notFound((c) => c.json({ error: '接口不存在' }, 404));
app.onError((err, c) => {
  console.error('unhandled error:', err);
  return c.json({ error: '服务器内部错误' }, 500);
});

export default {
  fetch: app.fetch,

  /** Cron Trigger：每分钟驱动保活调度引擎 */
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(
      runDueTasks(env).catch((e: unknown) => console.error('runDueTasks failed:', e)),
    );
  },
};
