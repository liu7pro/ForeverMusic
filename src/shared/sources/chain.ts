/**
 * 通用多源优先级解析链（用于音源地址、可扩展的数据源等）。
 * 与歌词服务共享同一套“优先级排序 + 单源重试 + 超时 + 依次降级 + 全量诊断”思路：
 * - priority 数值越大越先尝试，同优先级保持声明顺序；
 * - 每个源的每次尝试都会写入 attempts（命中 / 空结果 / 错误 / 耗时）；
 * - 每个源汇总为 sources 报告（是否尝试、是否命中、尝试次数、累计耗时、最终错误）；
 * - 只有更靠前的源失败或返回不可用结果时才会尝试后面的源；外部取消立即终止。
 */

export type SourceErrorCode = 'TIMEOUT' | 'NETWORK' | 'UPSTREAM' | 'ABORTED' | 'EMPTY' | 'UNKNOWN';

export class SourceChainError extends Error {
  readonly code: SourceErrorCode;
  readonly retryable: boolean;
  readonly status?: number;

  constructor(code: SourceErrorCode, message: string, retryable = true, status?: number) {
    super(message);
    this.name = 'SourceChainError';
    this.code = code;
    this.retryable = retryable;
    this.status = status;
  }
}

export interface SourceErrorInfo {
  code: SourceErrorCode;
  message: string;
  /** 上游 HTTP / 业务状态码（如有），用于区分网络故障与版权 / 空结果 */
  status?: number;
}

export interface SourceContext {
  attempt: number;
  sourceIndex: number;
  manualRetry: boolean;
}

export interface SourceCandidate<T> {
  id: string;
  label: string;
  /** 数值越大越先尝试；缺省 0 */
  priority?: number;
  /** 来源分类（primary / backup / mirror / local …），仅用于诊断 */
  kind?: string;
  /** 覆盖全局重试次数 */
  retries?: number;
  /** 覆盖全局单次超时（毫秒） */
  timeoutMs?: number;
  load(signal: AbortSignal, context: SourceContext): Promise<T>;
  /** 判断结果是否可用；返回 false 会记录为空结果并继续降级 */
  isUsable?: (value: T) => boolean;
}

export interface SourceAttemptLog {
  sourceId: string;
  sourceLabel: string;
  kind?: string;
  priority: number;
  attempt: number;
  ok: boolean;
  empty?: boolean;
  durationMs: number;
  error?: SourceErrorInfo;
}

export interface SourceReport {
  sourceId: string;
  sourceLabel: string;
  kind?: string;
  priority: number;
  attempted: boolean;
  hit: boolean;
  empty: boolean;
  attempts: number;
  durationMs: number;
  error?: SourceErrorInfo;
}

export interface SourceChainResult<T> {
  ok: boolean;
  value?: T;
  sourceId?: string;
  sourceLabel?: string;
  /** 是否由非最高优先级源返回 */
  degraded: boolean;
  attempts: SourceAttemptLog[];
  sources: SourceReport[];
  totalMs: number;
  error?: SourceErrorInfo;
}

export interface SourceChainOptions {
  retries?: number;
  /** 单次尝试超时（毫秒），默认 6000 */
  timeoutMs?: number;
  /** 整条解析链总预算（毫秒）；<=0 或未设置表示不限制 */
  totalTimeoutMs?: number;
  retryDelayMs?: number;
  retryDelayMaxMs?: number;
  signal?: AbortSignal;
  manualRetry?: boolean;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  now?: () => number;
}

/** 按 priority 降序稳定排序（不改动入参） */
export function sortByPriority<T extends { priority?: number }>(items: readonly T[]): T[] {
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => (b.item.priority ?? 0) - (a.item.priority ?? 0) || a.index - b.index)
    .map(({ item }) => item);
}

export function isAbortLike(error: unknown): boolean {
  if (error instanceof SourceChainError) return error.code === 'ABORTED';
  if (error && typeof error === 'object' && 'name' in error) {
    return (error as { name?: unknown }).name === 'AbortError';
  }
  return false;
}

function createAbortError(): SourceChainError {
  return new SourceChainError('ABORTED', '数据源请求已取消', false);
}

function extractStatus(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const record = error as { status?: unknown; statusCode?: unknown; response?: { status?: unknown } };
  const status = record.status ?? record.statusCode ?? record.response?.status;
  return typeof status === 'number' ? status : undefined;
}

export function normalizeSourceError(error: unknown): SourceChainError {
  if (error instanceof SourceChainError) return error;
  if (isAbortLike(error)) return createAbortError();
  const status = extractStatus(error);
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : '未知错误';
  if (status === 404 || status === 400) {
    return new SourceChainError('UPSTREAM', `上游接口不可用（${status}）：${message}`, false, status);
  }
  if (status !== undefined) {
    return new SourceChainError(
      'UPSTREAM',
      `上游接口错误（${status}）：${message}`,
      status >= 500 || status === 429,
      status,
    );
  }
  if (error instanceof TypeError) {
    return new SourceChainError('NETWORK', `网络请求失败：${message}`, true);
  }
  return new SourceChainError('UPSTREAM', message, true);
}

function defaultUsable(value: unknown): boolean {
  return value !== undefined && value !== null && value !== '';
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

function attemptWithTimeout<T>(
  candidate: SourceCandidate<T>,
  timeoutMs: number,
  context: SourceContext,
  externalSignal?: AbortSignal,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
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

    const budget = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 6000;
    timer = setTimeout(() => {
      controller.abort();
      finish(() =>
        reject(new SourceChainError('TIMEOUT', `数据源请求超时（${Math.round(budget)} ms）`, true)),
      );
    }, budget);

    Promise.resolve()
      .then(() => candidate.load(controller.signal, context))
      .then(
        (value) => finish(() => resolve(value)),
        (error) => finish(() => reject(normalizeSourceError(error))),
      );
  });
}

function cloneReports(reports: SourceReport[]): SourceReport[] {
  return reports.map((report) => ({ ...report, ...(report.error ? { error: { ...report.error } } : {}) }));
}

function toErrorInfo(error: SourceChainError): SourceErrorInfo {
  return {
    code: error.code,
    message: error.message,
    ...(error.status !== undefined ? { status: error.status } : {}),
  };
}

export async function resolveSourceChain<T>(
  candidates: readonly SourceCandidate<T>[],
  options: SourceChainOptions = {},
): Promise<SourceChainResult<T>> {
  const {
    retries = 0,
    timeoutMs = 6000,
    totalTimeoutMs = 0,
    retryDelayMs = 0,
    retryDelayMaxMs = 4000,
    signal,
    manualRetry = false,
    sleep = defaultSleep,
    now = () => Date.now(),
  } = options;

  const startedAt = now();
  const elapsed = () => Math.max(0, now() - startedAt);
  const sorted = sortByPriority(candidates);
  const attempts: SourceAttemptLog[] = [];
  const reports: SourceReport[] = sorted.map((candidate) => ({
    sourceId: candidate.id,
    sourceLabel: candidate.label,
    ...(candidate.kind ? { kind: candidate.kind } : {}),
    priority: candidate.priority ?? 0,
    attempted: false,
    hit: false,
    empty: false,
    attempts: 0,
    durationMs: 0,
  }));

  const hasBudget = Number.isFinite(totalTimeoutMs) && totalTimeoutMs > 0;
  const remainingBudget = () => (hasBudget ? totalTimeoutMs - elapsed() : Number.POSITIVE_INFINITY);

  const finish = (error?: SourceErrorInfo, hit?: { index: number; value: T }): SourceChainResult<T> => {
    if (hit) {
      const candidate = sorted[hit.index];
      return {
        ok: true,
        value: hit.value,
        sourceId: candidate.id,
        sourceLabel: candidate.label,
        degraded: hit.index > 0,
        attempts,
        sources: cloneReports(reports),
        totalMs: elapsed(),
      };
    }
    return {
      ok: false,
      degraded: attempts.length > 0,
      attempts,
      sources: cloneReports(reports),
      totalMs: elapsed(),
      error: error ?? { code: 'UNKNOWN', message: '没有可用的数据源' },
    };
  };

  if (!sorted.length) {
    return finish({ code: 'UNKNOWN', message: '没有可用的数据源' });
  }
  if (signal?.aborted) {
    return finish({ code: 'ABORTED', message: createAbortError().message });
  }

  let lastError: SourceErrorInfo = { code: 'UNKNOWN', message: '所有数据源均不可用' };
  const usableCheck = (candidate: SourceCandidate<T>, value: T): boolean =>
    (candidate.isUsable ?? defaultUsable)(value);

  for (let index = 0; index < sorted.length; index += 1) {
    const candidate = sorted[index];
    const report = reports[index];
    const attemptLimit = 1 + Math.max(0, Math.floor(candidate.retries ?? retries));

    for (let attempt = 1; attempt <= attemptLimit; attempt += 1) {
      if (signal?.aborted) return finish({ code: 'ABORTED', message: createAbortError().message });
      const remaining = remainingBudget();
      if (remaining <= 0) {
        const error: SourceErrorInfo = {
          code: 'TIMEOUT',
          message: `数据源解析总耗时超过 ${Math.round(totalTimeoutMs)} ms`,
        };
        return finish(error);
      }
      const sourceBudgetRaw = candidate.timeoutMs ?? timeoutMs;
      const sourceBudget = Number.isFinite(sourceBudgetRaw) && sourceBudgetRaw > 0 ? sourceBudgetRaw : 6000;
      const budget = Math.min(sourceBudget, remaining);
      const attemptStart = now();
      report.attempted = true;
      report.attempts += 1;

      try {
        const value = await attemptWithTimeout(
          candidate,
          budget,
          { attempt, sourceIndex: index, manualRetry },
          signal,
        );
        if (signal?.aborted) return finish({ code: 'ABORTED', message: createAbortError().message });
        const durationMs = Math.max(0, now() - attemptStart);
        report.durationMs += durationMs;
        if (!usableCheck(candidate, value)) {
          attempts.push({
            sourceId: candidate.id,
            sourceLabel: candidate.label,
            ...(candidate.kind ? { kind: candidate.kind } : {}),
            priority: candidate.priority ?? 0,
            attempt,
            ok: true,
            empty: true,
            durationMs,
          });
          report.empty = true;
          report.error = { code: 'EMPTY', message: '数据源未返回可用结果' };
          lastError = report.error;
          break;
        }
        attempts.push({
          sourceId: candidate.id,
          sourceLabel: candidate.label,
          ...(candidate.kind ? { kind: candidate.kind } : {}),
          priority: candidate.priority ?? 0,
          attempt,
          ok: true,
          durationMs,
        });
        report.hit = true;
        delete report.error;
        return finish(undefined, { index, value });
      } catch (error) {
        const normalized = normalizeSourceError(error);
        const durationMs = Math.max(0, now() - attemptStart);
        report.durationMs += durationMs;
        const info: SourceErrorInfo = toErrorInfo(normalized);
        attempts.push({
          sourceId: candidate.id,
          sourceLabel: candidate.label,
          ...(candidate.kind ? { kind: candidate.kind } : {}),
          priority: candidate.priority ?? 0,
          attempt,
          ok: false,
          durationMs,
          error: info,
        });
        report.error = info;
        lastError = info;
        if (normalized.code === 'ABORTED' || signal?.aborted) {
          return finish({ code: 'ABORTED', message: createAbortError().message });
        }
        if (!normalized.retryable) break;
        if (attempt < attemptLimit) {
          const waitMs = Math.min(retryDelayMaxMs, retryDelayMs * Math.pow(2, attempt - 1));
          if (waitMs > 0) {
            try {
              await sleep(waitMs, signal);
            } catch {
              return finish({ code: 'ABORTED', message: createAbortError().message });
            }
          }
          if (signal?.aborted) return finish({ code: 'ABORTED', message: createAbortError().message });
        }
      }
    }
  }

  return finish(lastError);
}
