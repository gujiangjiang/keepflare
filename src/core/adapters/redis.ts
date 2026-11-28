import { connect } from 'cloudflare:sockets';
import type { KeepAliveAdapter } from '../types';
import { cfgBool, cfgNum, cfgStr } from '../types';

/**
 * Redis 原生 RESP 协议保活
 *
 * 通过 cloudflare:sockets 发送 RESP 内联命令：
 *   可选 AUTH <password> → PING →（可选）SET <key> <value> EX 86400
 * 逐条校验 +OK / +PONG 等状态回复，支持 TLS（secureTransport: on）。
 */
export const redisAdapter: KeepAliveAdapter = {
  type: 'redis',
  name: 'Redis 协议',
  icon: '🧱',
  description: '原生 RESP 协议直连任意 Redis：AUTH（可选）+ PING，可写入保活键；支持 TLS，适用于自建或云上 Redis。',
  fields: [
    { key: 'host', label: '主机', type: 'text', required: true, placeholder: 'redis.example.com' },
    { key: 'port', label: '端口', type: 'number', default: 6379 },
    { key: 'password', label: '密码（可选）', type: 'password', placeholder: 'AUTH 使用的密码' },
    { key: 'tls', label: '启用 TLS', type: 'switch', default: false, help: 'TLS 从连接建立时开启（通常端口 6380 或云实例 6379）' },
    {
      key: 'mode',
      label: '保活命令',
      type: 'select',
      default: 'ping',
      options: [
        { label: '仅 PING', value: 'ping' },
        { label: 'PING + SET 写入保活键', value: 'set_get' },
      ],
    },
    { key: 'key', label: '保活键名', type: 'text', default: 'keepflare', help: 'mode 为 set_get 时写入该键（EX 86400）' },
    { key: 'timeout_seconds', label: '超时（秒）', type: 'number', default: 15 },
  ],

  async run(cfg, ctx) {
    const started = Date.now();
    const host = cfgStr(cfg, 'host').trim();
    const port = cfgNum(cfg, 'port', 6379);
    const password = cfgStr(cfg, 'password');
    const useTls = cfgBool(cfg, 'tls');
    const mode = cfgStr(cfg, 'mode') || 'ping';
    const key = cfgStr(cfg, 'key') || 'keepflare';

    if (!host) return { ok: false, message: '主机不能为空', latencyMs: 0 };
    if (port <= 0 || port > 65535) return { ok: false, message: '端口必须在 1~65535 之间', latencyMs: 0 };

    // 组装命令序列（RESP 内联命令格式）
    const commands: string[] = [];
    if (password) commands.push(`AUTH ${password}`);
    commands.push('PING');
    if (mode === 'set_get') {
      commands.push(`SET ${key} keepflare-${Date.now()} EX 86400`);
    }

    let socket: ReturnType<typeof connect> | null = null;
    try {
      socket = connect(`${host}:${port}`, { secureTransport: useTls ? 'on' : 'off', allowHalfOpen: false });
      await raceReject(socket.opened, ctx.timeoutMs, '连接超时');

      const writer = socket.writable.getWriter();
      await writer.write(new TextEncoder().encode(commands.map((c) => `${c}\r\n`).join('')));
      writer.releaseLock();

      // 读取 N 条回复（每条以 \r\n 结尾；错误回复以 - 开头）
      const replies = await readReplies(socket, commands.length, Math.min(ctx.timeoutMs, 8000));
      const latencyMs = Date.now() - started;

      for (const reply of replies) {
        if (reply.startsWith('-')) {
          return { ok: false, message: `Redis 错误：${reply.slice(1).slice(0, 200)}`, latencyMs };
        }
      }
      const summary = replies.map((r) => r.slice(0, 60)).join(' / ');
      return { ok: true, message: `Redis 保活成功（${commands.join(' → ')}）：${summary}`, latencyMs };
    } catch (err) {
      return { ok: false, message: `Redis 连接失败：${err instanceof Error ? err.message : String(err)}`, latencyMs: Date.now() - started };
    } finally {
      try {
        socket?.close();
      } catch {
        /* ignore */
      }
    }
  },
};

/** 读取 count 条 RESP 回复（单行回复 +PONG / -ERR / 数字等） */
async function readReplies(socket: ReturnType<typeof connect>, count: number, ms: number): Promise<string[]> {
  const reader = socket.readable.getReader();
  const decoder = new TextDecoder();
  const replies: string[] = [];
  let buffer = '';
  try {
    const timer = softTimeout(ms);
    while (replies.length < count && buffer.length < 8192) {
      const result = (await Promise.race([reader.read(), timer])) as
        | { done: boolean; value?: Uint8Array }
        | 'timeout';
      if (result === 'timeout' || result.done) break;
      buffer += decoder.decode(result.value, { stream: true });
      let nl: number;
      while (replies.length < count && (nl = buffer.indexOf('\r\n')) >= 0) {
        replies.push(buffer.slice(0, nl));
        buffer = buffer.slice(nl + 2);
      }
    }
  } catch {
    /* ignore */
  } finally {
    try {
      reader.releaseLock();
    } catch {
      /* ignore */
    }
  }
  return replies;
}

function softTimeout(ms: number): Promise<'timeout'> {
  return new Promise((resolve) => setTimeout(() => resolve('timeout'), ms));
}

async function raceReject<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  const result = await Promise.race([
    promise,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error(message)), ms)),
  ]);
  return result as T;
}
