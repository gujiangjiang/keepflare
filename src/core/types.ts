/**
 * 保活适配器接口与字段声明
 *
 * 每个协议适配器实现 KeepAliveAdapter：
 * - fields 声明配置项，前端据此动态渲染表单，后端据此做通用校验
 * - run() 负责实际执行，内部自行处理超时，返回统一结果
 */

/** 表单字段类型 */
export type FieldType = 'text' | 'password' | 'number' | 'textarea' | 'select' | 'switch';

/** 配置字段声明（前后端共享契约） */
export interface FieldDef {
  key: string;
  label: string;
  type: FieldType;
  required?: boolean;
  placeholder?: string;
  default?: string | number | boolean;
  options?: { label: string; value: string }[];
  help?: string;
}

/** 适配器执行结果 */
export interface KeepAliveResult {
  ok: boolean;
  message: string;
  latencyMs: number;
}

/** 适配器执行上下文 */
export interface RunContext {
  timeoutMs: number;
}

/** 保活协议适配器 */
export interface KeepAliveAdapter {
  /** 协议类型标识（存入 tasks.type） */
  type: string;
  /** 显示名称 */
  name: string;
  /** 显示图标（emoji） */
  icon: string;
  /** 功能说明 */
  description: string;
  /** 配置字段声明 */
  fields: FieldDef[];
  /** 执行保活动作 */
  run(cfg: Record<string, unknown>, ctx: RunContext): Promise<KeepAliveResult>;
}

/** 供注册表输出给前端的适配器元信息 */
export interface AdapterMeta {
  type: string;
  name: string;
  icon: string;
  description: string;
  fields: FieldDef[];
}

/** 依据 fields 定义对原始配置做通用校验与规范化（数字/布尔转换） */
export function normalizeConfig(
  adapter: KeepAliveAdapter,
  raw: Record<string, unknown>,
): { config: Record<string, unknown>; error: string | null } {
  const config: Record<string, unknown> = {};
  for (const field of adapter.fields) {
    let value = raw[field.key];
    if (value === undefined || value === null || value === '') {
      if (field.required) {
        return { config, error: `缺少必填配置：${field.label}` };
      }
      if (field.default !== undefined) value = field.default;
      else continue;
    }
    if (field.type === 'number') {
      const n = Number(value);
      if (!Number.isFinite(n) || n <= 0) {
        return { config, error: `${field.label} 必须为正数` };
      }
      value = n;
    } else if (field.type === 'switch') {
      value = value === true || value === 'true' || value === 1;
    } else {
      value = String(value);
    }
    config[field.key] = value;
  }
  return { config, error: null };
}

/** 字段取值便捷读取 */
export function cfgStr(cfg: Record<string, unknown>, key: string): string {
  return typeof cfg[key] === 'string' ? (cfg[key] as string) : cfg[key] != null ? String(cfg[key]) : '';
}

export function cfgNum(cfg: Record<string, unknown>, key: string, fallback: number): number {
  const n = Number(cfg[key]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function cfgBool(cfg: Record<string, unknown>, key: string): boolean {
  return cfg[key] === true || cfg[key] === 'true' || cfg[key] === 1;
}
