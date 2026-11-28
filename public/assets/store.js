import { reactive } from './vendor/vue.esm-browser.prod.js';

function readJson(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback;
  } catch {
    return fallback;
  }
}

export const store = reactive({
  token: localStorage.getItem('keepflare_token') || '',
  user: readJson('keepflare_user', null),
  route: { name: 'dashboard', parts: [] },
  theme: localStorage.getItem('keepflare_theme') || 'dark',
  site: { site_name: 'KeepFlare', announcement: '', registration_enabled: true },
  toasts: [],
  adapters: [],
});

let toastSeq = 0;

/** 轻提示：type = info | success | error */
export function toast(message, type = 'info', duration = 3500) {
  const id = ++toastSeq;
  store.toasts.push({ id, message, type });
  setTimeout(() => {
    const i = store.toasts.findIndex((t) => t.id === id);
    if (i >= 0) store.toasts.splice(i, 1);
  }, duration);
}

export function setAuth(token, user) {
  store.token = token;
  store.user = user;
  localStorage.setItem('keepflare_token', token);
  localStorage.setItem('keepflare_user', JSON.stringify(user));
}

export function clearAuth() {
  store.token = '';
  store.user = null;
  localStorage.removeItem('keepflare_token');
  localStorage.removeItem('keepflare_user');
}

export function toggleTheme() {
  store.theme = store.theme === 'dark' ? 'light' : 'dark';
  localStorage.setItem('keepflare_theme', store.theme);
  document.documentElement.setAttribute('data-theme', store.theme);
}

export function parseHash() {
  const hash = (window.location.hash || '#/dashboard').replace(/^#\/?/, '');
  const parts = hash.split('/').filter(Boolean);
  const known = ['login', 'register', 'dashboard', 'tasks', 'logs', 'notify', 'profile', 'admin'];
  const name = known.includes(parts[0]) ? parts[0] : 'dashboard';
  return { name, parts };
}

export function go(path) {
  window.location.hash = '#/' + path.replace(/^\/+/, '');
}

/** 时间格式化：epoch ms → 本地字符串 */
export function fmtTime(ts, withSec = false) {
  if (!ts) return '—';
  const d = new Date(ts);
  const opt = { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false };
  if (withSec) opt.second = '2-digit';
  return d.toLocaleString('zh-CN', opt);
}

/** 间隔分钟 → 人类可读 */
export function fmtInterval(minutes) {
  if (minutes % 1440 === 0 && minutes >= 1440) return `${minutes / 1440} 天`;
  if (minutes % 60 === 0 && minutes >= 60) return `${minutes / 60} 小时`;
  return `${minutes} 分钟`;
}

/** 下次执行倒计时 */
export function fmtCountdown(nextRunAt) {
  const diff = nextRunAt - Date.now();
  if (diff <= 0) return '即将执行';
  const m = Math.floor(diff / 60000);
  if (m < 1) return '1 分钟内';
  if (m < 60) return `${m} 分钟后`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} 小时后`;
  return `${Math.floor(h / 24)} 天后`;
}

export const NOTIFY_ON_LABELS = {
  failure: '仅失败时',
  failure_recovery: '失败与恢复',
  always: '每次执行',
  never: '从不',
};
