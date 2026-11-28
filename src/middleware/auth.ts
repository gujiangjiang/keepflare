import type { Context, Next } from 'hono';
import type { AppEnv } from '../index';
import { getJwtSecret } from '../lib/settings';
import { verifyJwt } from '../lib/crypto';
import type { UserRow } from '../types';

function bearerToken(c: Context<AppEnv>): string | null {
  const header = c.req.header('Authorization');
  if (!header) return null;
  const m = /^Bearer\s+(.+)$/i.exec(header);
  return m ? m[1].trim() : null;
}

/** 要求登录：校验 JWT 并加载当前用户到 c.var.user */
export async function authMiddleware(c: Context<AppEnv>, next: Next) {
  const token = bearerToken(c);
  if (!token) return c.json({ error: '未登录' }, 401);
  const secret = await getJwtSecret(c.env.DB, c.env.JWT_SECRET);
  const payload = await verifyJwt(token, secret);
  if (!payload) return c.json({ error: '登录已过期，请重新登录' }, 401);
  const user = await c.env.DB.prepare('SELECT * FROM users WHERE id = ?')
    .bind(payload.uid)
    .first<UserRow>();
  if (!user) return c.json({ error: '用户不存在' }, 401);
  if (user.status !== 1) return c.json({ error: '账号已被禁用' }, 403);
  c.set('user', user);
  await next();
}

/** 要求管理员：需在 authMiddleware 之后使用 */
export async function requireAdmin(c: Context<AppEnv>, next: Next) {
  const user = c.get('user');
  if (user.role !== 'admin') return c.json({ error: '需要管理员权限' }, 403);
  await next();
}
