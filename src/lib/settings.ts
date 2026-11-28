/** settings 表读写与默认值 */

export interface SystemSettings {
  site_name: string;
  registration_enabled: boolean;
  invite_code: string;
  max_tasks_per_user: number;
  min_interval_minutes: number;
  announcement: string;
}

export const DEFAULT_SETTINGS: SystemSettings = {
  site_name: 'KeepFlare',
  registration_enabled: true,
  invite_code: '',
  max_tasks_per_user: 20,
  min_interval_minutes: 1,
  announcement: '',
};

export async function getSetting(db: D1Database, key: string): Promise<string | null> {
  const row = await db
    .prepare('SELECT value FROM settings WHERE key = ?')
    .bind(key)
    .first<{ value: string }>();
  return row?.value ?? null;
}

export async function setSetting(db: D1Database, key: string, value: string): Promise<void> {
  await db
    .prepare(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    )
    .bind(key, value)
    .run();
}

export async function getSystemSettings(db: D1Database): Promise<SystemSettings> {
  const rows = await db.prepare('SELECT key, value FROM settings').all<{ key: string; value: string }>();
  const map = new Map(rows.results.map((r) => [r.key, r.value]));
  const merged: SystemSettings = { ...DEFAULT_SETTINGS };
  for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof SystemSettings)[]) {
    const raw = map.get(key);
    if (raw === undefined) continue;
    const def = DEFAULT_SETTINGS[key];
    if (typeof def === 'boolean') (merged[key] as boolean) = raw === 'true';
    else if (typeof def === 'number') (merged[key] as number) = Number(raw) || def;
    else (merged[key] as string) = raw;
  }
  return merged;
}

/** JWT 签名密钥：优先 env.JWT_SECRET，否则自举生成并持久化到 settings 表 */
let cachedSecret: string | null = null;

export async function getJwtSecret(db: D1Database, envSecret?: string): Promise<string> {
  if (envSecret) return envSecret;
  if (cachedSecret) return cachedSecret;
  let secret = await getSetting(db, 'jwt_secret');
  if (!secret) {
    secret = bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
    await setSetting(db, 'jwt_secret', secret);
  }
  cachedSecret = secret;
  return secret;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
