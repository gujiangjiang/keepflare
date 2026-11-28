import { connect } from 'cloudflare:sockets';
import type { KeepAliveAdapter } from '../types';
import { cfgNum, cfgStr } from '../types';

/**
 * TCP 端口拨测保活
 *
 * 通过 cloudflare:sockets 建立真实 TCP 连接：
 * - 仅验证连通性（适合 MySQL / Mongo / 游戏服务器等任意 TCP 端口）
 * - 可选发送自定义载荷（支持 \r \n \t 转义）并校验响应 Banner
 */
export const tcpAdapter: KeepAliveAdapter = {
  type: 'tcp',
  name: 'TCP 端口',
  icon: '🔌',
  description: '对任意 TCP 端口发起真实连接保活，可选发送自定义载荷并校验 Banner 响应（MySQL / Mongo / 游戏服务器等）。',
  fields: [
    { key: 'host', label: '主机', type: 'text', required: true, placeholder: 'example.com 或 1.2.3.4' },
    { key: 'port', label: '端口', type: 'number', required: true, default: 80 },
    { key: 'send_payload', label: '连接后发送的载荷（可选）', type: 'textarea', placeholder: 'HELP\\r\\n', help: '支持 \\r \\n \\t 转义；留空则只建立连接' },
    { key: 'expect_banner', label: '期望 Banner（可选）', type: 'text', placeholder: 'SSH-2.0 或 220', help: '校验对端响应中包含该字符串' },
    { key: 'timeout_seconds', label: '超时（秒）', type: 'number', default: 15 },
  ],

  async run(cfg, ctx) {
    const started = Date.now();
    const host = cfgStr(cfg, 'host').trim();
    const port = cfgNum(cfg, 'port', 0);
    const payload = cfgStr(cfg, 'send_payload');
    const banner = cfgStr(cfg, 'expect_banner');

    if (!host) return { ok: false, message: '主机不能为空', latencyMs: 0 };
    if (port <= 0 || port > 65535) return { ok: false, message: '端口必须在 1~65535 之间', latencyMs: 0 };

    let socket: ReturnType<typeof connect> | null = null;
    try {
      socket = connect(`${host}:${port}`, { secureTransport: 'off', allowHalfOpen: false });

      // 连接建立（opened 失败或超时都会 reject）
      await raceReject(socket.opened, ctx.timeoutMs, '连接超时');

      let received = '';
      if (payload) {
        const writer = socket.writable.getWriter();
        await writer.write(new TextEncoder().encode(unescape(payload)));
        writer.releaseLock();
      }
      // 尝试读取 Banner（3 秒内读多少算多少，读不到不视为失败）
      received = await tryRead(socket, banner ? 4000 : 2000);

      if (banner && !received.includes(banner)) {
        return {
          ok: false,
          message: `已连接 ${host}:${port}，但 Banner 未包含 "${banner}"${received ? `，实际响应：${truncate(received, 120)}` : '（无响应）'}`,
          latencyMs: Date.now() - started,
        };
      }
      return {
        ok: true,
        message: `TCP ${host}:${port} 连接成功${received ? `，Banner：${truncate(received, 120)}` : ''}`,
        latencyMs: Date.now() - started,
      };
    } catch (err) {
      return { ok: false, message: `TCP 连接失败：${errorMessage(err)}`, latencyMs: Date.now() - started };
    } finally {
      try {
        socket?.close();
      } catch {
        /* ignore */
      }
    }
  },
};

/** \r \n \t 转义还原 */
function unescape(s: string): string {
  return s.replace(/\\r/g, '\r').replace(/\\n/g, '\n').replace(/\\t/g, '\t');
}

/** 限时读取 socket 可读流，返回已读文本（超时返回已读到的部分） */
async function tryRead(socket: ReturnType<typeof connect>, ms: number): Promise<string> {
  const reader = socket.readable.getReader();
  const chunks: string[] = [];
  const decoder = new TextDecoder();
  try {
    const timer = promiseTimeout(ms, 'read timeout');
    while (chunks.join('').length < 4096) {
      const result = (await Promise.race([reader.read(), timer.promise])) as
        | { done: boolean; value?: Uint8Array }
        | 'timeout';
      if (result === 'timeout' || result.done) break;
      chunks.push(decoder.decode(result.value, { stream: true }));
      if (chunks.join('').includes('\n')) break; // 读到一行即可
    }
  } catch {
    /* 对端不回数据是常态 */
  } finally {
    try {
      reader.releaseLock();
    } catch {
      /* ignore */
    }
  }
  return chunks.join('');
}

function promiseTimeout(ms: number): { promise: Promise<'timeout'> } {
  let timer: ReturnType<typeof setTimeout>;
  const promise = new Promise<'timeout'>((resolve) => {
    timer = setTimeout(() => resolve('timeout'), ms);
  });
  return { promise };
}

/** 竞速超时：到时未完成则以错误 reject（用于连接阶段） */
async function raceReject<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  const timer = promiseTimeout(ms);
  const result = await Promise.race([
    promise,
    timer.promise.then(() => {
      throw new Error(message);
    }),
  ]);
  return result as T;
}

function truncate(s: string, n: number): string {
  return s.length > n ? s.slice(0, n) + '…' : s;
}

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}
