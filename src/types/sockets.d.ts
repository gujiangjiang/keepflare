/** cloudflare:sockets 模块类型声明（TCP 连接） */
declare module 'cloudflare:sockets' {
  export interface SocketOptions {
    secureTransport?: 'off' | 'on' | 'starttls';
    allowHalfOpen?: boolean;
  }

  export interface Socket {
    get readable(): ReadableStream<Uint8Array>;
    get writable(): WritableStream<Uint8Array>;
    get closed(): Promise<void>;
    get opened(): Promise<SocketInfo>;
    get upgraded(): boolean;
    get secureTransport(): 'off' | 'on' | 'starttls';
    get remoteAddress(): string | null;
    get localAddress(): string | null;
    startTls(options?: TlsOptions): Socket;
    close(): Promise<void>;
  }

  export interface SocketInfo {
    remoteAddress?: string;
    localAddress?: string;
  }

  export interface TlsOptions {
    expectedServerHostname?: string;
  }

  export function connect(address: string, options?: SocketOptions): Socket;
}
