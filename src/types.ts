/** Worker 绑定环境 */
export interface Env {
  DB: D1Database;
  JWT_SECRET?: string;
}

/** users 表行 */
export interface UserRow {
  id: string;
  email: string;
  username: string;
  password_hash: string;
  role: 'admin' | 'user';
  status: number;
  notify_channels: string | null;
  created_at: number;
  last_login_at: number | null;
}

/** tasks 表行 */
export interface TaskRow {
  id: string;
  user_id: string;
  name: string;
  type: string;
  config: string;
  interval_minutes: number;
  notify_on: 'failure' | 'failure_recovery' | 'always' | 'never';
  enabled: number;
  next_run_at: number;
  last_run_at: number | null;
  last_status: 'ok' | 'fail' | null;
  last_message: string | null;
  last_latency_ms: number | null;
  created_at: number;
}

/** task_logs 表行 */
export interface TaskLogRow {
  id: string;
  task_id: string;
  user_id: string;
  status: 'ok' | 'fail';
  message: string | null;
  latency_ms: number | null;
  created_at: number;
}

/** 通知渠道配置（users.notify_channels JSON 数组元素） */
export interface NotifyChannel {
  type: string;
  enabled: boolean;
  [key: string]: unknown;
}

/** 对外暴露的用户信息（不含哈希） */
export type PublicUser = Omit<UserRow, 'password_hash'>;

export function toPublicUser(u: UserRow): PublicUser {
  const { password_hash: _omit, ...rest } = u;
  return rest;
}

/** 解析 JSON 字符串，失败返回 fallback */
export function safeJsonParse<T>(text: string | null | undefined, fallback: T): T {
  if (!text) return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}
