export class HttpError extends Error {
  readonly status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

export interface JsonResponse<T> {
  data: T;
  /** 上游通过 Set-Cookie 返回的 Cookie（主要用于游客登录等未在 body 内嵌 cookie 的接口） */
  setCookie: string[];
}

/**
 * 统一请求入口（带响应头 Cookie 元信息）：
 * - 在 Electron 中通过 preload 暴露的受限 IPC 代理请求，避免渲染进程跨域问题；
 * - 在纯浏览器预览（npm run dev:renderer）中退化为直接 fetch。
 */
export async function requestJsonFull<T>(
  base: string,
  path: string,
  signal?: AbortSignal,
): Promise<JsonResponse<T>> {
  const normalizedBase = base.replace(/\/+$/, '');
  const bridge = typeof window !== 'undefined' ? window.foreverMusic?.net : undefined;
  if (bridge) {
    const result = await bridge.fetchJson({ base: normalizedBase, path, timeoutMs: 8000 });
    if (!result.ok) {
      throw new HttpError(result.error || `请求失败（${result.status}）`, result.status || undefined);
    }
    return {
      data: result.data as T,
      setCookie: Array.isArray(result.setCookie) ? result.setCookie : [],
    };
  }
  const response = await fetch(`${normalizedBase}${path}`, {
    signal,
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new HttpError(`HTTP ${response.status} ${response.statusText}`, response.status);
  }
  const headersWithCookie = response.headers as unknown as { getSetCookie?: () => string[] };
  const setCookie =
    typeof headersWithCookie.getSetCookie === 'function' ? headersWithCookie.getSetCookie() : [];
  return {
    data: (await response.json()) as T,
    setCookie: Array.isArray(setCookie) ? setCookie : [],
  };
}

/** 常规 JSON 请求（只关心响应体） */
export async function requestJson<T>(
  base: string,
  path: string,
  signal?: AbortSignal,
): Promise<T> {
  const result = await requestJsonFull<T>(base, path, signal);
  return result.data;
}
