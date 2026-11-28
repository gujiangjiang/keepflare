import { Hono } from 'hono';
import type { AppEnv } from '../index';
import { authMiddleware } from '../middleware/auth';
import { CHANNEL_TYPES, parseChannels, sendToChannels } from '../core/notify';
import type { NotifyChannel } from '../types';

export const notifyRoutes = new Hono<AppEnv>()
  .use('*', authMiddleware)

  /** 获取渠道类型声明 + 当前用户已配置渠道 */
  .get('/notify', (c) => {
    const user = c.get('user');
    return c.json({ channel_types: CHANNEL_TYPES, channels: parseChannels(user.notify_channels) });
  })

  /** 保存通知渠道配置 */
  .put('/notify', async (c) => {
    const body = await (async () => {
      try {
        return (await c.req.json()) as { channels?: NotifyChannel[] };
      } catch {
        return {};
      }
    })();
    const channels = body.channels;
    if (!Array.isArray(channels) || channels.length > 20) {
      return c.json({ error: '渠道配置格式无效（应为数组且不超过 20 个）' }, 400);
    }
    // 校验每个渠道：类型存在、必填字段齐全
    for (const ch of channels) {
      const meta = CHANNEL_TYPES.find((t) => t.type === ch.type);
      if (!meta) return c.json({ error: `未知渠道类型：${ch.type}` }, 400);
      for (const field of meta.fields) {
        if (field.required && !String(ch[field.key] ?? '').trim()) {
          return c.json({ error: `渠道 ${meta.name} 缺少必填项：${field.label}` }, 400);
        }
      }
    }
    await c.env.DB.prepare('UPDATE users SET notify_channels = ? WHERE id = ?')
      .bind(JSON.stringify(channels), c.get('user').id)
      .run();
    return c.json({ ok: true });
  })

  /** 发送测试消息（使用已保存的指定渠道） */
  .post('/notify/test', async (c) => {
    const body = await (async () => {
      try {
        return (await c.req.json()) as { index?: number };
      } catch {
        return {};
      }
    })();
    const index = Number(body.index);
    const channels = parseChannels(c.get('user').notify_channels);
    const channel = channels[index];
    if (!channel) return c.json({ error: '渠道不存在，请先保存配置' }, 404);

    const results = await sendToChannels([channel], {
      title: 'KeepFlare 测试通知',
      text: `✅ KeepFlare 测试消息\n渠道：${channel.type}\n时间：${new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })}\n\n如果你收到这条消息，说明该渠道配置正确。`,
    });
    const r = results[0];
    return c.json(r.ok ? { ok: true } : { error: r.error || '发送失败' }, r.ok ? 200 : 400);
  });
