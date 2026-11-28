import type { KeepAliveAdapter } from '../types';
import { cfgStr } from '../types';

/**
 * Upstash Redis REST 保活
 *
 * Upstash 免费实例闲置 30 天会被回收，官方推荐通过 REST API 保持活跃。
 * 端点形如 https://xxx.upstash.io，使用 REST Token 做 Bearer 鉴权：
 *   GET {endpoint}/ping   -> {"result":"PONG"}
 *   GET {endpoint}/set/k/v -> {"result":"OK"}
 */
export const upstashAdapter: KeepAliveAdapter = {
  type: 'upstash',
  name: 'Upstash Redis',
  icon: '⚡',
  description: '通过 Upstash REST API 保活 Redis（PING / SET 等），适用于免费实例防闲置回收。在 Upstash 控制台复制 REST URL 与 Token 即可。',
  fields: [
    { key: 'rest_url', label: 'REST 端点', type: 'text', required: true, placeholder: 'https://xxx.upstash.io', help: 'Upstash 控制台中的 REST URL（不含路径）' },
    { key: 'token', label: 'REST Token', type: 'password', required: true, placeholder: 'AXXX...' },
    { key: 'command_path', label: '命令路径', type: 'text', default: '/ping', placeholder: '/ping 或 /set/keepalive/v1', help: '默认 /ping；/set/<key>/<value> 可真实写入数据' },
    { key: 'expect_keyword', label: '期望关键字', type: 'text', default: 'PONG', help: '响应体需包含的字符串；/set 命令可改为 OK' },
    { key: 'timeout_seconds', label: '超时（秒）', type: 'number', default: 15 },
  ],

  async run(cfg, ctx) {
    const started = Date.now();
    const endpoint = cfgStr(cfg, 'rest_url').replace(/\/+$/, '');
    const token = cfgStr(cfg, 'token');
    const path = cfgStr(cfg, 'command_path') || '/ping';
    const keyword = cfgStr(cfg, 'expect_keyword');

    if (!/^https?:\/\//i.test(endpoint)) {
      return { ok: false, message: 'REST 端点必须以 https:// 开头', latencyMs: 0 };
    }
    if (!path.startsWith('/')) {
      return { ok: false, message: '命令路径必须以 / 开头，例如 /ping', latencyMs: 0 };
    }

    const resp = await fetch(endpoint + path, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
      signal: (AbortSignal as unknown as { timeout(ms: number): AbortSignal }).timeout(ctx.timeoutMs),
    });
    const latencyMs = Date.now() - started;
    const text = (await resp.text()).slice(0, 2048);

    if (resp.status !== 200) {
      let hint = '';
      if (resp.status === 401) hint = '（Token 无效或已更换，请到 Upstash 控制台重新复制）';
      return { ok: false, message: `Upstash 返回 HTTP ${resp.status}${hint}：${text.slice(0, 200)}`, latencyMs };
    }
    if (keyword && !text.includes(keyword)) {
      return { ok: false, message: `响应中未找到关键字 "${keyword}"：${text.slice(0, 200)}`, latencyMs };
    }
    return { ok: true, message: `命令 ${path} 执行成功：${text.slice(0, 120)}`, latencyMs };
  },
};
