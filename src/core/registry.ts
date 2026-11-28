import type { AdapterMeta, KeepAliveAdapter } from './types';
import { httpAdapter } from './adapters/http';
import { upstashAdapter } from './adapters/upstash';
import { tcpAdapter } from './adapters/tcp';
import { sshAdapter } from './adapters/ssh';
import { redisAdapter } from './adapters/redis';

/** 适配器注册表：新增协议在此登记即可（见 AGENTS.md 第 6 节） */
export const adapters: Record<string, KeepAliveAdapter> = {
  http: httpAdapter,
  upstash: upstashAdapter,
  tcp: tcpAdapter,
  ssh: sshAdapter,
  redis: redisAdapter,
};

/** 输出给前端的适配器元信息列表（驱动动态表单） */
export function listAdaptersMeta(): AdapterMeta[] {
  return Object.values(adapters).map((a) => ({
    type: a.type,
    name: a.name,
    icon: a.icon,
    description: a.description,
    fields: a.fields,
  }));
}
