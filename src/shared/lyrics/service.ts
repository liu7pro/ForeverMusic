import type { RawLyricPayload } from './types';
import { isLyricFlagEnabled } from './types';
import { sortByPriority } from '../sources/chain';

export interface LyricsProviderContext {
  /** 用户是否点击了“重试”（区别于自动加载与自动重试） */
  manualRetry: boolean;
  /** 当前数据源内的第几次尝试，从 1 开始 */
  attempt: number;
  /** 数据源在按优先级排序后的序号，从 0 开始 */
  providerIndex: number;
}

export interface LyricsProviderCapabilities {
  wordLevel?: boolean;
  translation?: boolean;
  romaji?: boolean;
}

export interface LyricsProvider {
  id: string;
  label: string;
  /** 数值越大越先尝试；缺省 0，同优先级保持声明顺序 */
  priority?: number;
  /** 来源分类：primary / backup / mirror / local … 仅用于诊断展示 */
  kind?: string;
  /** 数据源能力声明，便于未来筛选逐字源或辅助歌词源 */
  capabilities?: LyricsProviderCapabilities;
  /** 覆盖全局重试次数（不含首次） */
  retries?: number;
  /** 覆盖全局单次超时（毫秒） */
  timeoutMs?: number;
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

export interface LyricsAttemptError {
  code: LyricsErrorCode;
  message: string;
  timedOut?: boolean;
}

export interface LyricsAttempt {
  providerId: string;
  providerLabel: string;
  kind?: string;
  priority?: number;
  attempt: number;
  ok: boolean;
  empty?: boolean;
  error?: LyricsAttemptError;
  durationMs: number;
  timedOut?: boolean;
}

/** 单个歌词源在本轮解析链中的汇总（命中、尝试次数、累计耗时、最终错误） */
export interface LyricsProviderReport {
  providerId: string;
  providerLabel: string;
  kind?: string;
  priority: number;
  attempted: boolean;
  hit: boolean;
  empty: boolean;
  attempts: number;
  durationMs: number;
  error?: LyricsAttemptError;
}

export interface LyricsPayloadCandidate {
  payload: RawLyricPayload;
  providerId: string;
  providerLabel: string;
  priority: number;
  degraded: boolean;
}

export interface LyricsFetchSuccess {
  ok: true;
  payload: RawLyricPayload;
  providerId: string;
  providerLabel: string;
  /** 是否由降级源（非最高优先级源）返回 */
  degraded: boolean;
  attempts: LyricsAttempt[];
  providers: LyricsProviderReport[];
  totalMs: number;
  /** 开启 verifyVersions 时，收集到的多个候选版本（第 0 个为最高优先级基准） */
  candidates?: LyricsPayloadCandidate[];
}

export interface LyricsFetchFailure {
  ok: false;
  error: LyricsFetchError;
  degraded: boolean;
  attempts: LyricsAttempt[];
  providers: LyricsProviderReport[];
  totalMs: number;
}

export type LyricsFetchResult = LyricsFetchSuccess | LyricsFetchFailure;

export interface LyricsFetchOptions {
  providers: LyricsProvider[];
  signal?: AbortSignal;
  /** 每个数据源的重试次数（不含首次），可被 provider.retries 覆盖 */
  retries?: number;
  /** 单次请求超时（毫秒），可被 provider.timeoutMs 覆盖 */
  timeoutMs?: number;
  /** 整条歌词解析链的总预算（毫秒）；<=0 表示不限制，默认 15000 */
  totalTimeoutMs?: number;
  /** 首次重试等待时长，后续指数退避 */
  retryDelayMs?: number;
  /** 是否由用户手动触发重试（透传给数据源，便于演示源区分自动/手动） */
  manualRetry?: boolean;
  /**
   * 是否收集多版本歌词候选（命中首个源后继续在有限预算内请求后续源，由调用方做版本校验与自动平移）。
   * 默认 false，保持「命中即返回」的行为。
   */
  verifyVersions?: boolean;
  /** 命中首个 lyric 源后，继续收集候选版本的额外预算（毫秒），默认 2500 */
  verifyBudgetMs?: number;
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

/**
 * 网易云新版接口返回 200 但业务码可能是 404 / 5xx，需要先当作失败处理，才能触发重试与降级。
 * 没有 code 字段的第三方 / mock 响应直接放行。
 */
function assertPayloadAccepted(payload: RawLyricPayload | null | undefined): void {
  if (!payload || typeof payload !== 'object') return;
  const code = (payload as { code?: unknown }).code;
  if (typeof code === 'number' && Number.isFinite(code) && code !== 200 && code !== 0) {
    const detail =
      (typeof payload.msg === 'string' && payload.msg) ||
      (typeof payload.message === 'string' && payload.message) ||
      '上游接口返回异常';
    const message = `${detail}（业务码 ${code}）`;
    const retryable = code >= 500 || code === 429;
    throw new LyricsFetchError('UPSTREAM', message, retryable, code);
  }
}

/**
 * 判断响应是否携带实际歌词内容：
 * - pureMusic / noLyric 是上游明确给出的“纯音乐 / 无歌词”结论，属于有效响应，不再降级；
 * - 必须存在主歌词文本（yrc / qrc / lrc / klyric）；只有翻译或罗马音的空壳响应会继续降级到下一个源；
 * - klyric 作为主歌词的最后备选，避免某些接口只把歌词放在 klyric 时被误判为空。
 */
export function isMeaningfulPayload(payload: RawLyricPayload | null | undefined): boolean {
  if (!payload || typeof payload !== 'object') return false;
  if (isLyricFlagEnabled(payload.pureMusic) || isLyricFlagEnabled(payload.noLyric)) return true;
  const ttmlText =
    typeof payload.ttml === 'string' ? payload.ttml : payload.ttml?.lyric ?? '';
  const mainTexts = [
    payload.yrc?.lyric,
    payload.qrc?.lyric,
    payload.lrc?.lyric,
    payload.klyric?.lyric,
    ttmlText,
  ];
  return mainTexts.some((text) => typeof text === 'string' && text.trim().length > 0);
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
        reject(new LyricsFetchError('TIMEOUT', `歌词请求超时（${Math.round(budget)} ms）`, true)),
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

function createProviderReports(providers: readonly LyricsProvider[]): LyricsProviderReport[] {
  return providers.map((provider) => ({
    providerId: provider.id,
    providerLabel: provider.label,
    ...(provider.kind ? { kind: provider.kind } : {}),
    priority: provider.priority ?? 0,
    attempted: false,
    hit: false,
    empty: false,
    attempts: 0,
    durationMs: 0,
  }));
}

function snapshotReports(reports: readonly LyricsProviderReport[]): LyricsProviderReport[] {
  return reports.map((report) => ({
    ...report,
    ...(report.error ? { error: { ...report.error } } : {}),
  }));
}

/**
 * 按优先级顺序请求歌词（与 SPlayer-Next 类似的多源降级思路，独立实现）：
 * - 先按 provider.priority 降序稳定排序（数值越大越先尝试）；
 * - 单源内：超时 + 指数退避重试（可用 provider.retries / provider.timeoutMs 覆盖）；
 * - 单源失败（或只返回翻译 / 罗马音的空壳）自动降级到下一个源；
 * - 每个源的每次尝试都会写入 attempts，每个源汇总到 providers（命中、尝试次数、累计耗时、错误）；
 * - 整条链受 totalTimeoutMs 总预算约束，任何时刻外部 signal 取消都会立即停止且不再降级；
 * - 全部源失败返回结构化失败信息；全部源都是空壳时返回优先级最高的空壳作为“无歌词”成功结果。
 * - 本函数不会隐式退回本地 mock：数据源列表完全由调用方（适配器）决定。
 */
export async function fetchLyrics(
  songId: string,
  options: LyricsFetchOptions,
): Promise<LyricsFetchResult> {
  const {
    providers: rawProviders,
    signal,
    retries = 1,
    timeoutMs = 6000,
    totalTimeoutMs = 15000,
    retryDelayMs = 280,
    manualRetry = false,
    verifyVersions = false,
    verifyBudgetMs = 2500,
    sleep = defaultSleep,
    now = () => Date.now(),
  } = options;

  const providers = sortByPriority(rawProviders);
  const startedAt = now();
  const attempts: LyricsAttempt[] = [];
  const reports = createProviderReports(providers);
  const hasTotalBudget = Number.isFinite(totalTimeoutMs) && totalTimeoutMs > 0;
  const deadline = startedAt + (hasTotalBudget ? totalTimeoutMs : 0);
  const elapsed = () => Math.max(0, now() - startedAt);
  const remainingBudget = () => (hasTotalBudget ? deadline - now() : Number.POSITIVE_INFINITY);

  const failure = (error: LyricsFetchError): LyricsFetchFailure => ({
    ok: false,
    error,
    degraded: attempts.length > 0,
    attempts,
    providers: snapshotReports(reports),
    totalMs: elapsed(),
  });

  if (!providers.length) {
    return failure(new LyricsFetchError('UNKNOWN', '没有可用的歌词数据源', false));
  }

  let emptyResult: { payload: RawLyricPayload; provider: LyricsProvider; index: number } | null = null;
  let lastError: LyricsFetchError | null = null;
  const candidates: LyricsPayloadCandidate[] = [];
  let firstHitAt: number | null = null;
  const verifyElapsed = () => (firstHitAt === null ? 0 : elapsed() - firstHitAt);

  for (let providerIndex = 0; providerIndex < providers.length; providerIndex += 1) {
    if (
      verifyVersions &&
      candidates.length > 0 &&
      (verifyElapsed() >= Math.max(0, verifyBudgetMs) || remainingBudget() <= 0)
    ) {
      break;
    }
    const provider = providers[providerIndex];
    const report = reports[providerIndex];
    const alternate = verifyVersions && firstHitAt !== null;
    const maxAttempts = 1 + Math.max(0, Math.floor(provider.retries ?? (alternate ? 0 : retries)));
    const baseProviderTimeout = provider.timeoutMs ?? timeoutMs;
    const providerTimeout = alternate
      ? Math.max(200, Math.min(baseProviderTimeout, Math.max(0, verifyBudgetMs - verifyElapsed())))
      : baseProviderTimeout;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      if (signal?.aborted) return failure(createAbortError());
      if (verifyVersions && firstHitAt !== null && verifyElapsed() >= Math.max(0, verifyBudgetMs)) break;

      const remaining = remainingBudget();
      if (remaining <= 0) {
        if (candidates.length > 0) break;
        return failure(
          new LyricsFetchError('TIMEOUT', `歌词请求总耗时超过 ${Math.round(totalTimeoutMs)} ms`, true),
        );
      }

      const attemptStart = now();
      const budget = Math.min(providerTimeout, remaining);
      report.attempted = true;
      report.attempts += 1;

      try {
        const payload = await fetchAttempt(
          provider,
          songId,
          budget,
          { manualRetry, attempt, providerIndex },
          signal,
        );
        if (signal?.aborted) return failure(createAbortError());
        assertPayloadAccepted(payload);
        const durationMs = Math.max(0, now() - attemptStart);
        report.durationMs += durationMs;

        if (!isMeaningfulPayload(payload)) {
          attempts.push({
            providerId: provider.id,
            providerLabel: provider.label,
            ...(provider.kind ? { kind: provider.kind } : {}),
            priority: provider.priority ?? 0,
            attempt,
            ok: true,
            empty: true,
            durationMs,
          });
          report.empty = true;
          if (!emptyResult) emptyResult = { payload, provider, index: providerIndex };
          // 空壳响应无需重试，尝试下一个源；若后面都失败，则把空壳作为“无歌词”成功结果
          break;
        }

        attempts.push({
          providerId: provider.id,
          providerLabel: provider.label,
          ...(provider.kind ? { kind: provider.kind } : {}),
          priority: provider.priority ?? 0,
          attempt,
          ok: true,
          durationMs,
        });
        report.hit = true;
        delete report.error;

        if (verifyVersions) {
          candidates.push({
            payload,
            providerId: provider.id,
            providerLabel: provider.label,
            priority: provider.priority ?? 0,
            degraded: providerIndex > 0,
          });
          if (firstHitAt === null) firstHitAt = elapsed();
          break;
        }

        return {
          ok: true,
          payload,
          providerId: provider.id,
          providerLabel: provider.label,
          degraded: providerIndex > 0,
          attempts,
          providers: snapshotReports(reports),
          totalMs: elapsed(),
        };
      } catch (error) {
        const normalized = normalizeLyricsError(error);
        const durationMs = Math.max(0, now() - attemptStart);
        report.durationMs += durationMs;
        lastError = normalized;
        const errorInfo: LyricsAttemptError = {
          code: normalized.code,
          message: normalized.message,
          ...(normalized.code === 'TIMEOUT' ? { timedOut: true } : {}),
        };
        attempts.push({
          providerId: provider.id,
          providerLabel: provider.label,
          ...(provider.kind ? { kind: provider.kind } : {}),
          priority: provider.priority ?? 0,
          attempt,
          ok: false,
          error: errorInfo,
          durationMs,
          ...(normalized.code === 'TIMEOUT' ? { timedOut: true } : {}),
        });
        report.error = errorInfo;

        if (normalized.code === 'ABORTED' || signal?.aborted) {
          return failure(createAbortError());
        }
        if (!normalized.retryable) {
          break;
        }
        if (attempt < maxAttempts) {
          const waitMs = retryDelayMs * Math.pow(2, attempt - 1);
          if (hasTotalBudget && remainingBudget() <= 0) {
            if (candidates.length > 0) break;
            return failure(
              new LyricsFetchError('TIMEOUT', `歌词请求总耗时超过 ${Math.round(totalTimeoutMs)} ms`, true),
            );
          }
          if (waitMs > 0) {
            try {
              await sleep(Math.min(waitMs, Math.max(0, remainingBudget())), signal);
            } catch {
              return failure(createAbortError());
            }
          }
          if (signal?.aborted) return failure(createAbortError());
        }
      }
    }
  }

  if (verifyVersions && candidates.length > 0) {
    const baseline = candidates[0];
    return {
      ok: true,
      payload: baseline.payload,
      providerId: baseline.providerId,
      providerLabel: baseline.providerLabel,
      degraded: baseline.degraded,
      attempts,
      providers: snapshotReports(reports),
      totalMs: elapsed(),
      candidates: candidates.map((candidate) => ({ ...candidate })),
    };
  }

  if (emptyResult) {
    return {
      ok: true,
      payload: emptyResult.payload,
      providerId: emptyResult.provider.id,
      providerLabel: emptyResult.provider.label,
      degraded: emptyResult.index > 0,
      attempts,
      providers: snapshotReports(reports),
      totalMs: elapsed(),
    };
  }

  return failure(lastError ?? new LyricsFetchError('UNKNOWN', '歌词加载失败，请稍后重试', true));
}
