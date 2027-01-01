import type { RawLyricPayload } from './types';

export interface LyricsProviderContext {
  /** 用户是否点击了“重试”（区别于自动加载与自动重试） */
  manualRetry: boolean;
  /** 当前数据源内的第几次尝试，从 1 开始 */
  attempt: number;
  providerIndex: number;
}

export interface LyricsProvider {
  id: string;
  label: string;
  fetch(
    songId: string,
    signal: AbortSignal,
    context?: LyricsProviderContext,
  ): Promise<RawLyricPayload>;
}

export type LyricsErrorCode = 'TIMEOUT' | 'NETWORK' | 'UPSTREAM' | 'ABORTED' | 'UNKNOWN';

export class LyricsFetchError extends Error {
  readonly code: LyricsErrorCode;
  readonly retryable: boolean;
  readonly status?: number;

  constructor(code: LyricsErrorCode, message: string, retryable = true, status?: number) {
    super(message);
    this.name = 'LyricsFetchError';
    this.code = code;
    this.retryable = retryable;
    this.status = status;
  }
}

export interface LyricsAttempt {
  providerId: string;
  providerLabel: string;
  attempt: number;
  ok: boolean;
  empty?: boolean;
  error?: { code: LyricsErrorCode; message: string };
  durationMs: number;
}

export interface LyricsFetchSuccess {
  ok: true;
  payload: RawLyricPayload;
  providerId: string;
  providerLabel: string;
  /** 是否由降级源（非主接口）返回 */
  degraded: boolean;
  attempts: LyricsAttempt[];
  totalMs: number;
}

export interface LyricsFetchFailure {
  ok: false;
  error: LyricsFetchError;
  degraded: boolean;
  attempts: LyricsAttempt[];
  totalMs: number;
}

export type LyricsFetchResult = LyricsFetchSuccess | LyricsFetchFailure;

export interface LyricsFetchOptions {
  providers: LyricsProvider[];
  signal?: AbortSignal;
  /** 每个数据源的重试次数（不含首次） */
  retries?: number;
  /** 单次请求超时（毫秒） */
  timeoutMs?: number;
  /** 首次重试等待时长，后续指数退避 */
  retryDelayMs?: number;
  /** 是否由用户手动触发重试（透传给数据源，便于演示源区分自动/手动） */
  manualRetry?: boolean;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  now?: () => number;
}

function createAbortError(): LyricsFetchError {
  return new LyricsFetchError('ABORTED', '歌词请求已取消', false);
}

export function isAbortError(error: unknown): boolean {
  if (error instanceof LyricsFetchError) return error.code === 'ABORTED';
  if (error && typeof error === 'object' && 'name' in error) {
    return (error as { name?: unknown }).name === 'AbortError';
  }
  return false;
}

function extractStatus(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const record = error as { status?: unknown; statusCode?: unknown; response?: { status?: unknown } };
  const status = record.status ?? record.statusCode ?? record.response?.status;
  return typeof status === 'number' ? status : undefined;
}

export function normalizeLyricsError(error: unknown): LyricsFetchError {
  if (error instanceof LyricsFetchError) return error;
  if (isAbortError(error)) return createAbortError();
  const status = extractStatus(error);
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : '未知错误';
  if (status === 404 || status === 400) {
    return new LyricsFetchError('UPSTREAM', `上游接口不可用（${status}）：${message}`, false, status);
  }
  if (status !== undefined) {
    // 5xx / 429 视为可重试的上游错误
    return new LyricsFetchError('UPSTREAM', `上游接口错误（${status}）：${message}`, status >= 500 || status === 429, status);
  }
  if (error instanceof TypeError) {
    return new LyricsFetchError('NETWORK', `网络请求失败：${message}`, true);
  }
  return new LyricsFetchError('UPSTREAM', message, true);
}

/** 判断响应是否携带实际歌词信息；空壳响应会触发降级到下一个数据源 */
export function isMeaningfulPayload(payload: RawLyricPayload | null | undefined): boolean {
  if (!payload || typeof payload !== 'object') return false;
  if (payload.pureMusic === true || payload.noLyric === true) return true;
  const texts = [
    payload.yrc?.lyric,
    payload.qrc?.lyric,
    payload.lrc?.lyric,
    payload.tlyric?.lyric,
    payload.romalrc?.lyric,
    payload.ytlrc?.lyric,
    payload.yromalrc?.lyric,
  ];
  return texts.some((text) => typeof text === 'string' && text.trim().length > 0);
}

function fetchAttempt(
  provider: LyricsProvider,
  songId: string,
  timeoutMs: number,
  context: LyricsProviderContext,
  externalSignal?: AbortSignal,
): Promise<RawLyricPayload> {
  return new Promise<RawLyricPayload>((resolve, reject) => {
    if (externalSignal?.aborted) {
      reject(createAbortError());
      return;
    }

    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const controller = new AbortController();

    const cleanup = () => {
      if (timer !== undefined) clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    };
    const finish = (action: () => void) => {
      if (settled) return;
      settled = true;
      cleanup();
      action();
    };
    const onExternalAbort = () => {
      controller.abort();
      finish(() => reject(createAbortError()));
    };

    externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

    const budget = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 8000;
    timer = setTimeout(() => {
      controller.abort();
      finish(() =>
        reject(new LyricsFetchError('TIMEOUT', `歌词请求超时（${budget} ms）`, true)),
      );
    }, budget);

    Promise.resolve()
      .then(() => provider.fetch(songId, controller.signal, context))
      .then(
        (payload) => finish(() => resolve(payload)),
        (error) => finish(() => reject(normalizeLyricsError(error))),
      );
  });
}

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(createAbortError());
      return;
    }
    if (ms <= 0) {
      resolve();
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(createAbortError());
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * 按数据源顺序请求歌词：
 * - 单源内超时 + 指数退避重试；
 * - 主源失败（或返回空壳）自动降级到下一个源；
 * - 外部 signal 取消时立即停止，不继续重试 / 降级；
 * - 全部源失败后返回结构化失败信息，供 UI 展示重试入口。
 */
export async function fetchLyrics(
  songId: string,
  options: LyricsFetchOptions,
): Promise<LyricsFetchResult> {
  const {
    providers,
    signal,
    retries = 1,
    timeoutMs = 6000,
    retryDelayMs = 280,
    manualRetry = false,
    sleep = defaultSleep,
    now = () => Date.now(),
  } = options;

  const startedAt = now();
  const attempts: LyricsAttempt[] = [];
  const elapsed = () => Math.max(0, now() - startedAt);
  const failure = (error: LyricsFetchError): LyricsFetchFailure => ({
    ok: false,
    error,
    degraded: attempts.length > 0,
    attempts,
    totalMs: elapsed(),
  });

  if (!providers.length) {
    return failure(new LyricsFetchError('UNKNOWN', '没有可用的歌词数据源', false));
  }

  const maxAttempts = 1 + Math.max(0, Math.floor(retries));
  let emptyResult: { payload: RawLyricPayload; provider: LyricsProvider; index: number } | null = null;
  let lastError: LyricsFetchError | null = null;

  for (let providerIndex = 0; providerIndex < providers.length; providerIndex += 1) {
    const provider = providers[providerIndex];

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      if (signal?.aborted) return failure(createAbortError());
      const attemptStart = now();

      try {
        const payload = await fetchAttempt(provider, songId, timeoutMs, { manualRetry, attempt, providerIndex }, signal);
        if (signal?.aborted) return failure(createAbortError());
        if (!isMeaningfulPayload(payload)) {
          attempts.push({
            providerId: provider.id,
            providerLabel: provider.label,
            attempt,
            ok: true,
            empty: true,
            durationMs: Math.max(0, now() - attemptStart),
          });
          if (!emptyResult) emptyResult = { payload, provider, index: providerIndex };
          // 空壳响应无需重试，尝试下一个源；若后面都失败，则把空壳作为“无歌词”成功结果
          break;
        }
        attempts.push({
          providerId: provider.id,
          providerLabel: provider.label,
          attempt,
          ok: true,
          durationMs: Math.max(0, now() - attemptStart),
        });
        return {
          ok: true,
          payload,
          providerId: provider.id,
          providerLabel: provider.label,
          degraded: providerIndex > 0,
          attempts,
          totalMs: elapsed(),
        };
      } catch (error) {
        const normalized = normalizeLyricsError(error);
        lastError = normalized;
        attempts.push({
          providerId: provider.id,
          providerLabel: provider.label,
          attempt,
          ok: false,
          error: { code: normalized.code, message: normalized.message },
          durationMs: Math.max(0, now() - attemptStart),
        });

        if (normalized.code === 'ABORTED' || signal?.aborted) {
          return failure(createAbortError());
        }
        if (!normalized.retryable) {
          break;
        }
        if (attempt < maxAttempts) {
          const waitMs = retryDelayMs * Math.pow(2, attempt - 1);
          if (waitMs > 0) {
            try {
              await sleep(waitMs, signal);
            } catch {
              return failure(createAbortError());
            }
          }
          if (signal?.aborted) return failure(createAbortError());
        }
      }
    }
  }

  if (emptyResult) {
    return {
      ok: true,
      payload: emptyResult.payload,
      providerId: emptyResult.provider.id,
      providerLabel: emptyResult.provider.label,
      degraded: emptyResult.index > 0,
      attempts,
      totalMs: elapsed(),
    };
  }

  return failure(lastError ?? new LyricsFetchError('UNKNOWN', '歌词加载失败，请稍后重试', true));
}
