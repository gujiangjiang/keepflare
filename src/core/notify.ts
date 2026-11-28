import type { FieldDef } from './types';
import type { NotifyChannel, TaskRow, UserRow } from '../types';

/** 通知渠道类型声明（前端表单由此驱动） */
export interface ChannelTypeMeta {
  type: string;
  name: string;
  icon: string;
  fields: FieldDef[];
}

export const CHANNEL_TYPES: ChannelTypeMeta[] = [
  {
    type: 'telegram',
    name: 'Telegram',
    icon: '✈️',
    fields: [
      { key: 'bot_token', label: 'Bot Token', type: 'password', required: true, placeholder: '123456:ABC-xxx', help: '从 @BotFather 获取' },
      { key: 'chat_id', label: 'Chat ID', type: 'text', required: true, placeholder: '123456789 或 @channelname', help: '可从 @userinfobot 获取' },
    ],
  },
  {
    type: 'discord',
    name: 'Discord',
    icon: '🎮',
    fields: [{ key: 'webhook_url', label: 'Webhook 地址', type: 'text', required: true, placeholder: 'https://discord.com/api/webhooks/...' }],
  },
  {
    type: 'bark',
    name: 'Bark（iOS）',
    icon: '🔔',
    fields: [
      { key: 'server', label: '服务器', type: 'text', default: 'https://api.day.app', placeholder: 'https://api.day.app' },
      { key: 'device_key', label: 'Device Key', type: 'password', required: true, placeholder: 'Bark App 中的推送 Key' },
    ],
  },
  {
    type: 'serverchan',
    name: 'Server酱',
    icon: '🦌',
    fields: [{ key: 'send_key', label: 'SendKey', type: 'password', required: true, placeholder: 'SCTxxxx' }],
  },
  {
    type: 'webhook',
    name: '自定义 Webhook',
    icon: '🪝',
    fields: [
      { key: 'url', label: 'URL', type: 'text', required: true, placeholder: 'https://your.api/hook' },
      { key: 'headers', label: '请求头（JSON，可选）', type: 'textarea', placeholder: '{"Authorization": "Bearer xxx"}' },
    ],
  },
  {
    type: 'smtp',
    name: '邮件（Resend）',
    icon: '📮',
    fields: [
      { key: 'api_key', label: 'Resend API Key', type: 'password', required: true, placeholder: 're_xxx' },
      { key: 'from', label: '发件人', type: 'text', required: true, placeholder: 'KeepFlare <noreply@yourdomain.com>' },
      { key: 'to', label: '收件人', type: 'text', required: true, placeholder: 'you@example.com' },
    ],
  },
];

export interface NotifyPayload {
  title: string;
  text: string;
}

function withTimeout(ms: number): AbortSignal {
  return (AbortSignal as unknown as { timeout(m: number): AbortSignal }).timeout(ms);
}

/** 向单个渠道发送；失败抛出异常（由调用方收集） */
export async function sendToChannel(channel: NotifyChannel, payload: NotifyPayload): Promise<void> {
  const cfg = (key: string): string => (typeof channel[key] === 'string' ? (channel[key] as string) : '');

  switch (channel.type) {
    case 'telegram': {
      const token = cfg('bot_token');
      const chatId = cfg('chat_id');
      const resp = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text: payload.text, disable_web_page_preview: true }),
        signal: withTimeout(10_000),
      });
      if (!resp.ok) throw new Error(`Telegram API ${resp.status}：${(await resp.text()).slice(0, 200)}`);
      return;
    }
    case 'discord': {
      const resp = await fetch(cfg('webhook_url'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: payload.text }),
        signal: withTimeout(10_000),
      });
      if (!resp.ok) throw new Error(`Discord Webhook ${resp.status}：${(await resp.text()).slice(0, 200)}`);
      return;
    }
    case 'bark': {
      const server = (cfg('server') || 'https://api.day.app').replace(/\/+$/, '');
      const resp = await fetch(`${server}/push`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ device_key: cfg('device_key'), title: payload.title, body: payload.text, group: 'KeepFlare' }),
        signal: withTimeout(10_000),
      });
      if (!resp.ok) throw new Error(`Bark ${resp.status}：${(await resp.text()).slice(0, 200)}`);
      return;
    }
    case 'serverchan': {
      const resp = await fetch(`https://sctapi.ftqq.com/${cfg('send_key')}.send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ title: payload.title, desp: payload.text }),
        signal: withTimeout(10_000),
      });
      if (!resp.ok) throw new Error(`Server酱 ${resp.status}：${(await resp.text()).slice(0, 200)}`);
      return;
    }
    case 'webhook': {
      let headers: Record<string, string> = { 'Content-Type': 'application/json' };
      const raw = cfg('headers');
      if (raw.trim()) {
        try {
          headers = { ...headers, ...(JSON.parse(raw) as Record<string, string>) };
        } catch {
          throw new Error('Webhook 请求头 JSON 解析失败');
        }
      }
      const resp = await fetch(cfg('url'), {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: withTimeout(10_000),
      });
      if (!resp.ok) throw new Error(`Webhook ${resp.status}：${(await resp.text()).slice(0, 200)}`);
      return;
    }
    case 'smtp': {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${cfg('api_key')}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: cfg('from'), to: [cfg('to')], subject: payload.title, text: payload.text }),
        signal: withTimeout(15_000),
      });
      if (!resp.ok) throw new Error(`Resend ${resp.status}：${(await resp.text()).slice(0, 200)}`);
      return;
    }
    default:
      throw new Error(`未知通知渠道类型：${channel.type}`);
  }
}

/** 依次向所有启用渠道发送，返回每个渠道的结果 */
export async function sendToChannels(
  channels: NotifyChannel[],
  payload: NotifyPayload,
): Promise<{ type: string; ok: boolean; error?: string }[]> {
  const results: { type: string; ok: boolean; error?: string }[] = [];
  for (const channel of channels) {
    if (channel.enabled === false) {
      results.push({ type: channel.type, ok: false, error: '渠道未启用' });
      continue;
    }
    try {
      await sendToChannel(channel, payload);
      results.push({ type: channel.type, ok: true });
    } catch (err) {
      results.push({ type: channel.type, ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
  return results;
}

/** 组装任务事件消息 */
function buildPayload(kind: 'failure' | 'recovery' | 'success', task: TaskRow, message: string, latencyMs: number | null, siteName: string): NotifyPayload {
  const kindText = kind === 'failure' ? '保活失败' : kind === 'recovery' ? '保活恢复' : '保活执行';
  const icon = kind === 'failure' ? '🔴' : kind === 'recovery' ? '🟢' : '🔵';
  const title = `${siteName} ${kindText}：${task.name}`;
  const lines = [
    `${icon} ${kindText}`,
    `任务：${task.name}`,
    `类型：${task.type}`,
    `状态：${kind === 'failure' ? '失败' : '成功'}`,
  ];
  if (latencyMs != null) lines.push(`耗时：${latencyMs} ms`);
  lines.push(`信息：${message || '-'}`);
  lines.push(`时间：${new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })}`);
  return { title, text: lines.join('\n') };
}

/**
 * 任务事件通知入口：依据 notify_on 策略与状态迁移决定是否推送
 * - always：每次执行都通知
 * - failure：仅新失败（上次非 fail → 本次 fail）
 * - failure_recovery：新失败 + 失败后恢复
 * - never：不通知
 */
export async function notifyTaskEvent(
  siteName: string,
  user: UserRow,
  task: TaskRow,
  result: { ok: boolean; message: string; latencyMs: number | null },
): Promise<void> {
  if (task.notify_on === 'never') return;
  const status = result.ok ? 'ok' : 'fail';
  const prev = task.last_status;
  let kind: 'failure' | 'recovery' | 'success' | null = null;

  if (status === 'fail') {
    if (task.notify_on === 'always') kind = 'failure';
    else if (prev !== 'fail') kind = 'failure';
  } else if (prev === 'fail') {
    if (task.notify_on === 'failure_recovery' || task.notify_on === 'always') kind = 'recovery';
  } else if (task.notify_on === 'always') {
    kind = 'success';
  }
  if (!kind) return;

  const channels = parseChannels(user.notify_channels).filter((c) => c.enabled !== false);
  if (channels.length === 0) return;
  const payload = buildPayload(kind, task, result.message, result.latencyMs, siteName);
  const results = await sendToChannels(channels, payload);
  const failed = results.filter((r) => !r.ok);
  if (failed.length > 0) {
    console.warn(`notify failed for task ${task.id}: ${failed.map((f) => `${f.type}:${f.error}`).join('; ')}`);
  }
}

export function parseChannels(raw: string | null): NotifyChannel[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as NotifyChannel[]) : [];
  } catch {
    return [];
  }
}
