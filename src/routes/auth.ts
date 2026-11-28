import { Hono } from 'hono';
import type { AppEnv } from '../index';
import { authMiddleware } from '../middleware/auth';
import { getJwtSecret, getSystemSettings } from '../lib/settings';
import { hashPassword, signJwt, verifyPassword } from '../lib/crypto';
import { safeJsonParse, toPublicUser } from '../types';
import type { UserRow } from '../types';

const TOKEN_TTL = 7 * 24 * 3600; // 7 天
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const authRoutes = new Hono<AppEnv>()

  /** 注册（首个用户自动成为管理员；受注册开关与邀请码约束） */
  .post('/register', async (c) => {
    const body = await safeJsonParse<Record<string, string>>(await c.req.text(), {});
    const email = (body['email'] || '').trim().toLowerCase();
    const username = (body['username'] || '').trim().slice(0, 60);
    const password = body['password'] || '';

    if (!EMAIL_RE.test(email)) return c.json({ error: '邮箱格式不正确' }, 400);
    if (password.length < 6) return c.json({ error: '密码至少 6 位' }, 400);

    const settings = await getSystemSettings(c.env.DB);
    if (!settings.registration_enabled) return c.json({ error: '注册已关闭，请联系管理员' }, 403);
    if (settings.invite_code && body['invite_code'] !== settings.invite_code) {
      return c.json({ error: '邀请码无效' }, 403);
    }

    const exists = await c.env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
    if (exists) return c.json({ error: '该邮箱已注册' }, 409);

    const count = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM users').first<{ n: number }>();
    const isFirstUser = (count?.n ?? 0) === 0;

    const user: UserRow = {
      id: crypto.randomUUID(),
      email,
      username: username || email.split('@')[0],
      password_hash: await hashPassword(password),
      role: isFirstUser ? 'admin' : 'user',
      status: 1,
      notify_channels: '[]',
      created_at: Date.now(),
      last_login_at: null,
    };
    await c.env.DB.prepare(
      `INSERT INTO users (id, email, username, password_hash, role, status, notify_channels, created_at, last_login_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(user.id, user.email, user.username, user.password_hash, user.role, user.status, user.notify_channels, user.created_at, null)
      .run();

    const secret = await getJwtSecret(c.env.DB, c.env.JWT_SECRET);
    const token = await signJwt({ uid: user.id, role: user.role }, secret, TOKEN_TTL);
    return c.json({ token, user: toPublicUser(user), is_first_user: isFirstUser });
  })

  /** 登录 */
  .post('/login', async (c) => {
    const body = await safeJsonParse<Record<string, string>>(await c.req.text(), {});
    const email = (body['email'] || '').trim().toLowerCase();
    const password = body['password'] || '';
    if (!email || !password) return c.json({ error: '请输入邮箱与密码' }, 400);

    const user = await c.env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first<UserRow>();
    if (!user || !(await verifyPassword(password, user.password_hash))) {
      return c.json({ error: '邮箱或密码错误' }, 401);
    }
    if (user.status !== 1) return c.json({ error: '账号已被禁用，请联系管理员' }, 403);

    await c.env.DB.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').bind(Date.now(), user.id).run();

    const secret = await getJwtSecret(c.env.DB, c.env.JWT_SECRET);
    const token = await signJwt({ uid: user.id, role: user.role }, secret, TOKEN_TTL);
    return c.json({ token, user: toPublicUser(user) });
  })

  /** 当前用户信息 */
  .get('/me', authMiddleware, (c) => {
    return c.json({ user: toPublicUser(c.get('user')) });
  })

  /** 修改密码 */
  .post('/me/password', authMiddleware, async (c) => {
    const body = await safeJsonParse<Record<string, string>>(await c.req.text(), {});
    const oldPassword = body['old_password'] || '';
    const newPassword = body['new_password'] || '';
    if (newPassword.length < 6) return c.json({ error: '新密码至少 6 位' }, 400);

    const user = c.get('user');
    if (!(await verifyPassword(oldPassword, user.password_hash))) {
      return c.json({ error: '当前密码错误' }, 400);
    }
    const newHash = await hashPassword(newPassword);
    await c.env.DB.prepare('UPDATE users SET password_hash = ? WHERE id = ?').bind(newHash, user.id).run();
    return c.json({ ok: true, message: '密码已更新，请重新登录' });
  });
