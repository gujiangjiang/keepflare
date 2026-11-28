import { connect } from 'cloudflare:sockets';
import type { KeepAliveAdapter } from '../types';
import { cfgNum, cfgStr } from '../types';

/**
 * SSH 协议握手保活
 *
 * 真实完成 SSH 协议的版本交换（Version Exchange，RFC 4253）：
 * 1. 向对端发送本端标识 "SSH-2.0-KeepFlare_0.1\r\n"
 * 2. 读取对端 Banner（形如 SSH-2.0-OpenSSH_9.6）并用正则校验
 *
 * 不进行身份认证、不执行任何命令，仅以协议级交互刷新连接记录并确认端口存活。
 */
export const sshAdapter: KeepAliveAdapter = {
  type: 'ssh',
  name: 'SSH 握手',
  icon: '🔑',
  description: '以 SSH 协议版本交换（Version Exchange）握手保活：发送本端标识、校验对端 SSH Banner，不做登录、不执行命令。',
  fields: [
    { key: 'host', label: '主机', type: 'text', required: true, placeholder: 'example.com 或 1.2.3.4' },
    { key: 'port', label: '端口', type: 'number', default: 22 },
    { key: 'banner_pattern', label: 'Banner 校验（正则）', type: 'text', default: 'SSH-', help: '默认只要以 SSH- 开头即可；也可写 SSH-2.0-OpenSSH' },
    { key: 'timeout_seconds', label: '超时（秒）', type: 'number', default: 15 },
  ],

  async run(cfg, ctx) {
    const started = Date.now();
    const host = cfgStr(cfg, 'host').trim();
    const port = cfgNum(cfg, 'port', 22);
    const pattern = cfgStr(cfg, 'banner_pattern') || 'SSH-';

    if (!host) return { ok: false, message: '主机不能为空', latencyMs: 0 };
    if (port <= 0 || port > 65535) return { ok: false, message: '端口必须在 1~65535 之间', latencyMs: 0 };

    let regex: RegExp;
    try {
      regex = new RegExp(pattern);
    } catch {
      return { ok: false, message: `Banner 正则无效：${pattern}`, latencyMs: 0 };
    }

    let socket: ReturnType<typeof connect> | null = null;
    try {
      socket = connect(`${host}:${port}`, { secureTransport: 'off', allowHalfOpen: false });
      await raceReject(socket.opened, ctx.timeoutMs, '连接超时');

      // 1) 发送本端 SSH 版本标识
      const writer = socket.writable.getWriter();
      await writer.write(new TextEncoder().encode('SSH-2.0-KeepFlare_0.1\r\n'));
      writer.releaseLock();

      // 2) 读取对端 Banner（首行，最多等 5 秒）
      const banner = await readBanner(socket, 5000);
      const latencyMs = Date.now() - started;

      if (!banner) {
        return { ok: false, message: `已连接 ${host}:${port}，但 5 秒内未收到 SSH Banner（目标可能不是 SSH 服务）`, latencyMs };
      }
      if (!regex.test(banner)) {
        return { ok: false, message: `Banner 不匹配：期望 /${pattern}/，实际 "${banner}"`, latencyMs };
      }
      return { ok: true, message: `SSH 握手成功：${banner}`, latencyMs };
    } catch (err) {
      return { ok: false, message: `SSH 连接失败：${err instanceof Error ? err.message : String(err)}`, latencyMs: Date.now() - started };
    } finally {
      try {
        socket?.close();
      } catch {
        /* ignore */
      }
    }
  },
};

/** 读取 SSH Banner：第一行 SSH-xxx（跳过服务器先发的注释行） */
async function readBanner(socket: ReturnType<typeof connect>, ms: number): Promise<string> {
  const reader = socket.readable.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    const timer = softTimeout(ms);
    while (buffer.length < 4096) {
      const result = (await Promise.race([reader.read(), timer])) as
        | { done: boolean; value?: Uint8Array }
        | 'timeout';
      if (result === 'timeout' || result.done) break;
      buffer += decoder.decode(result.value, { stream: true });
      const nl = buffer.indexOf('\n');
      if (nl >= 0) {
        const line = buffer.slice(0, nl).replace(/\r$/, '');
        if (line.startsWith('SSH-')) return line.slice(0, 255);
        buffer = buffer.slice(nl + 1); // RFC 4253：Banner 前可有注释行，跳过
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
  return buffer.startsWith('SSH-') ? buffer.slice(0, 255) : '';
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
