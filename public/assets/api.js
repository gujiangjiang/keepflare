import { store, clearAuth, go } from './store.js';

/** 拉取适配器元信息（幂等，多页面共享） */
export async function ensureAdapters() {
  if (store.adapters.length) return store.adapters;
  try {
    const data = await api('/adapters');
    store.adapters = data.adapters;
  } catch {
    /* 忽略，页面各自有兜底显示 */
  }
  return store.adapters;
}

/**
 * API 请求封装：自动携带 JWT；401 自动登出跳转；错误统一抛出中文 message
 */
export async function api(path, { method = 'GET', body, silent } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (store.token) headers['Authorization'] = 'Bearer ' + store.token;

  let resp;
  try {
    resp = await fetch('/api' + path, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('网络连接失败，请检查网络');
  }

  let data = null;
  try {
    data = await resp.json();
  } catch {
    /* 非 JSON 响应 */
  }

  if (!resp.ok) {
    if (resp.status === 401 && store.token) {
      clearAuth();
      go('login');
    }
    const err = new Error(data?.error || `请求失败 (${resp.status})`);
    err.status = resp.status;
    if (!silent) console.warn('API error:', path, err.message);
    throw err;
  }
  return data;
}
