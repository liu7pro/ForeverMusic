export class HttpError extends Error {
  readonly status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

/**
 * 统一请求入口：
 * - 在 Electron 中通过 preload 暴露的受限 IPC 代理请求，避免渲染进程跨域问题；
 * - 在纯浏览器预览（npm run dev:renderer）中退化为直接 fetch。
 */
export async function requestJson<T>(
  base: string,
  path: string,
  signal?: AbortSignal,
): Promise<T> {
  const normalizedBase = base.replace(/\/+$/, '');
  const bridge = window.foreverMusic?.net;
  if (bridge) {
    const result = await bridge.fetchJson({ base: normalizedBase, path, timeoutMs: 8000 });
    if (!result.ok) {
      throw new HttpError(result.error || `请求失败（${result.status}）`, result.status || undefined);
    }
    return result.data as T;
  }
  const response = await fetch(`${normalizedBase}${path}`, {
    signal,
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new HttpError(`HTTP ${response.status} ${response.statusText}`, response.status);
  }
  return (await response.json()) as T;
}
