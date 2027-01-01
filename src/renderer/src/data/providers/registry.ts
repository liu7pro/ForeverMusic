import type { LyricsProvider } from '@shared/lyrics';
import type {
  SourceAttemptLog,
  SourceChainResult,
  SourceErrorInfo,
  SourceReport,
} from '@shared/sources/chain';
import { sortByPriority } from '@shared/sources/chain';
import type {
  MusicSourceProvider,
  SourceProbeResult,
  SourceStreamOptions,
  SourceStreamResult,
} from './types';

export interface ProviderProbeSummary {
  results: SourceProbeResult[];
  totalMs: number;
}

export interface ProviderStreamAttempt {
  providerId: string;
  providerLabel: string;
  platform: string;
  simulated: boolean;
  priority: number;
  ok: boolean;
  durationMs: number;
  error?: string;
}

export interface ProviderStreamResolution {
  result: SourceStreamResult;
  attempts: ProviderStreamAttempt[];
  report: SourceChainResult<string>;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return typeof error === 'string' ? error : '未知错误';
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) return promise;
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error(`${label} 探测超时（${Math.round(timeoutMs)} ms）`));
    }, timeoutMs);
    promise.then(
      (value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/**
 * 可插拔音源注册表：
 * - 按 priority 降序维护 provider，同优先级保持注册顺序；
 * - 统一探测可用性（超时 / 异常均转换为结构化结果，不抛出）；
 * - 按歌曲 ID 路由到能处理它的 provider，并依次降级尝试解析播放地址，输出与 SPlayer-Next 风格一致的逐源报告；
 * - 聚合各平台的歌词 provider（按歌曲来源裁剪后按优先级排序）。
 */
export class ProviderRegistry {
  private readonly providers = new Map<string, MusicSourceProvider>();

  register(provider: MusicSourceProvider): void {
    if (!provider || !provider.id) throw new Error('provider 缺少 id');
    this.providers.set(provider.id, provider);
  }

  unregister(providerId: string): boolean {
    return this.providers.delete(providerId);
  }

  get(providerId: string): MusicSourceProvider | undefined {
    return this.providers.get(providerId);
  }

  has(providerId: string): boolean {
    return this.providers.has(providerId);
  }

  list(): MusicSourceProvider[] {
    return sortByPriority([...this.providers.values()]);
  }

  clear(): void {
    this.providers.clear();
  }

  providersForSong(songId: string): MusicSourceProvider[] {
    return this.list().filter((provider) => {
      try {
        return provider.canResolveId(songId);
      } catch {
        return false;
      }
    });
  }

  async probeAll(options: { timeoutMs?: number; signal?: AbortSignal } = {}): Promise<ProviderProbeSummary> {
    const startedAt = Date.now();
    const timeoutMs = options.timeoutMs ?? 4500;
    const list = this.list();
    const results = await Promise.all(
      list.map(async (provider): Promise<SourceProbeResult> => {
        const probeStart = Date.now();
        try {
          if (options.signal?.aborted) throw new Error('已取消');
          const result = await withTimeout(provider.probe(options.signal), timeoutMs, provider.label);
          return {
            ...result,
            providerId: provider.id,
            platform: provider.platform,
            label: provider.label,
            simulated: provider.simulated,
            latencyMs: Math.max(result.latencyMs, 0),
            capabilities: result.capabilities ?? { ...provider.capabilities },
          };
        } catch (error) {
          return {
            providerId: provider.id,
            platform: provider.platform,
            label: provider.label,
            ok: false,
            simulated: provider.simulated,
            status: 'unavailable',
            latencyMs: Math.max(0, Date.now() - probeStart),
            checkedAt: Date.now(),
            message: errorMessage(error),
            capabilities: { ...provider.capabilities },
          };
        }
      }),
    );
    return { results, totalMs: Math.max(0, Date.now() - startedAt) };
  }

  /**
   * 按优先级依次向能处理该歌曲的 provider 解析播放地址；只有失败 / 不可用 / 抛错时才降级到下一个。
   * 注意：每个 provider 内部还会执行自己的音质降级链（例如网易云 /song/url/v1 → 旧接口）。
   */
  async resolveStream(
    songId: string,
    options: SourceStreamOptions & { excludeProviderIds?: string[] } = {},
  ): Promise<ProviderStreamResolution> {
    const excluded = new Set(options.excludeProviderIds ?? []);
    const sorted = this.list();
    const eligible = sorted.filter((provider) => {
      if (excluded.has(provider.id)) return false;
      try {
        return provider.canResolveId(songId);
      } catch {
        return false;
      }
    });
    const startedAt = Date.now();
    const attempts: ProviderStreamAttempt[] = [];
    const attemptLogs: SourceAttemptLog[] = [];
    const sources: SourceReport[] = sorted.map((provider) => ({
      sourceId: provider.id,
      sourceLabel: provider.label,
      kind: provider.simulated ? 'simulated' : provider.platform,
      priority: provider.priority,
      attempted: false,
      hit: false,
      empty: false,
      attempts: 0,
      durationMs: 0,
    }));
    const sourceIndexById = new Map(sorted.map((provider, index) => [provider.id, index]));

    let lastError: SourceErrorInfo = {
      code: 'EMPTY',
      message: '没有可处理该歌曲的音源 provider',
    };

    for (let index = 0; index < eligible.length; index += 1) {
      if (options.signal?.aborted) {
        lastError = { code: 'ABORTED', message: '音源解析已取消' };
        break;
      }
      const provider = eligible[index];
      const report = sources[sourceIndexById.get(provider.id) ?? 0];
      const attemptStarted = Date.now();
      report.attempted = true;
      report.attempts += 1;
      try {
        const result = await provider.getStreamUrl(songId, options);
        const durationMs = Math.max(0, Date.now() - attemptStarted);
        report.durationMs += durationMs;
        if (!result || !result.url) {
          throw new Error('provider 未返回可用播放地址');
        }
        report.hit = true;
        delete report.error;
        attempts.push({
          providerId: provider.id,
          providerLabel: provider.label,
          platform: provider.platform,
          simulated: provider.simulated,
          priority: provider.priority,
          ok: true,
          durationMs,
        });
        attemptLogs.push({
          sourceId: provider.id,
          sourceLabel: provider.label,
          kind: provider.simulated ? 'simulated' : provider.platform,
          priority: provider.priority,
          attempt: 1,
          ok: true,
          durationMs,
        });
        const chainReport: SourceChainResult<string> = result.report ?? {
          ok: true,
          value: result.url,
          sourceId: provider.id,
          sourceLabel: provider.label,
          degraded: index > 0,
          attempts: attemptLogs,
          sources: sources.map((item) => ({ ...item })),
          totalMs: Math.max(0, Date.now() - startedAt),
        };
        return { result, attempts, report: chainReport };
      } catch (error) {
        const durationMs = Math.max(0, Date.now() - attemptStarted);
        const message = errorMessage(error);
        report.durationMs += durationMs;
        const info: SourceErrorInfo = { code: 'UPSTREAM', message };
        report.error = info;
        lastError = info;
        attempts.push({
          providerId: provider.id,
          providerLabel: provider.label,
          platform: provider.platform,
          simulated: provider.simulated,
          priority: provider.priority,
          ok: false,
          durationMs,
          error: message,
        });
        attemptLogs.push({
          sourceId: provider.id,
          sourceLabel: provider.label,
          kind: provider.simulated ? 'simulated' : provider.platform,
          priority: provider.priority,
          attempt: 1,
          ok: false,
          durationMs,
          error: info,
        });
      }
    }

    const report: SourceChainResult<string> = {
      ok: false,
      degraded: attemptLogs.length > 0,
      attempts: attemptLogs,
      sources,
      totalMs: Math.max(0, Date.now() - startedAt),
      error: lastError,
    };
    throw Object.assign(new Error(lastError.message), { providerReport: report });
  }

  getLyricProviders(songId?: string): LyricsProvider[] {
    const seen = new Set<string>();
    const collected: LyricsProvider[] = [];
    for (const provider of this.list()) {
      let providers: LyricsProvider[] = [];
      try {
        providers = provider.getLyricProviders(songId);
      } catch {
        providers = [];
      }
      for (const item of providers) {
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        collected.push(item);
      }
    }
    return sortByPriority(collected);
  }
}
