import type { KeepAliveAdapter } from '../types';
import { cfgNum, cfgStr } from '../types';

/** HTTP(S) 通用请求保活：可校验状态码与响应关键字 */
export const httpAdapter: KeepAliveAdapter = {
  type: 'http',
  name: 'HTTP(S) 请求',
  icon: '🌐',
  description: '向任意 HTTP/HTTPS 地址发起请求保活，可自定义方法、Header、Body，并校验状态码与响应关键字。',
  fields: [
    { key: 'url', label: '请求地址', type: 'text', required: true, placeholder: 'https://example.com/ping' },
    {
      key: 'method',
      label: '请求方法',
      type: 'select',
      default: 'GET',
      options: [
        { label: 'GET', value: 'GET' },
        { label: 'HEAD', value: 'HEAD' },
        { label: 'POST', value: 'POST' },
        { label: 'PUT', value: 'PUT' },
      ],
    },
    { key: 'headers', label: '请求头（JSON，可选）', type: 'textarea', placeholder: '{"Authorization": "Bearer xxx"}', help: 'JSON 对象格式的额外请求头' },
    { key: 'body', label: '请求体（可选）', type: 'textarea', placeholder: '{"keepalive": true}' },
    { key: 'expect_status', label: '期望状态码', type: 'text', default: '200', placeholder: '200 或 200,301', help: '多个状态码用英文逗号分隔' },
    { key: 'expect_keyword', label: '期望响应关键字（可选）', type: 'text', placeholder: 'pong' },
    { key: 'timeout_seconds', label: '超时（秒）', type: 'number', default: 15 },
  ],

  async run(cfg, ctx) {
    const started = Date.now();
    const url = cfgStr(cfg, 'url');
    const method = cfgStr(cfg, 'method') || 'GET';
    const keyword = cfgStr(cfg, 'expect_keyword');

    if (!/^https?:\/\//i.test(url)) {
      return { ok: false, message: '请求地址必须以 http:// 或 https:// 开头', latencyMs: 0 };
    }

    let headers: Record<string, string> = { 'User-Agent': 'KeepFlare/0.1 (+keepalive)' };
    const rawHeaders = cfgStr(cfg, 'headers');
    if (rawHeaders.trim()) {
      try {
        const parsed = JSON.parse(rawHeaders);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          headers = { ...headers, ...(parsed as Record<string, string>) };
        } else {
          return { ok: false, message: '请求头必须是 JSON 对象', latencyMs: 0 };
        }
      } catch {
        return { ok: false, message: '请求头 JSON 解析失败', latencyMs: 0 };
      }
    }

    const body = cfgStr(cfg, 'body');
    if (body && method === 'GET') {
      return { ok: false, message: 'GET 请求不支持请求体，请改用 POST/PUT', latencyMs: 0 };
    }
    if (body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';

    const statusList = cfgStr(cfg, 'expect_status') || '200';
    const expected = new Set(
      statusList.split(',').map((s) => parseInt(s.trim(), 10)).filter((n) => Number.isFinite(n)),
    );

    const resp = await fetch(url, {
      method,
      headers,
      body: body || undefined,
      signal: (AbortSignal as unknown as { timeout(ms: number): AbortSignal }).timeout(ctx.timeoutMs),
      redirect: 'follow',
    });
    const latencyMs = Date.now() - started;
    const text = method === 'HEAD' ? '' : (await resp.text()).slice(0, 4096);

    if (expected.size > 0 && !expected.has(resp.status)) {
      return { ok: false, message: `状态码 ${resp.status} 不在期望范围 [${statusList}]`, latencyMs };
    }
    if (keyword && !text.includes(keyword)) {
      return { ok: false, message: `响应中未找到关键字 "${keyword}"`, latencyMs };
    }
    return { ok: true, message: `HTTP ${resp.status}，响应 ${text.length} 字节`, latencyMs };
  },
};
