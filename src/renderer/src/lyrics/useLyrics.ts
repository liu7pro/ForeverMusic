import { useCallback, useEffect, useState } from 'react';
import {
  buildLyricsCacheKey,
  clearLyricsCache as clearMemoryLyricsCache,
  fetchLyrics,
  lyricsCache,
  parseLyrics,
  selectBestLyricVersion,
  type LyricsCacheEntry,
  type LyricsErrorCode,
  type LyricsProviderReport,
  type ParsedLyrics,
} from '@shared/lyrics';
import { getAdapterScope, getMusicAdapter } from '@/data/adapter';
import {
  clearLyricsDiskCache,
  deleteLyricsEntryFromDisk,
  hydrateLyricsFromDisk,
  persistLyricsEntryToDisk,
} from '@/lib/mediaCache';

export type LyricsStatus = 'loading' | 'success' | 'error';

export interface LyricsErrorInfo {
  code: LyricsErrorCode;
  message: string;
}

export interface LyricsSuccessSnapshot {
  kind: 'success';
  songId: string;
  scope: string;
  parsed: ParsedLyrics;
  providerId: string;
  providerLabel: string;
  degraded: boolean;
  attempts: number;
  /** 每个歌词源的命中 / 尝试次数 / 累计耗时 */
  providers: LyricsProviderReport[];
  totalMs: number;
  /** 是否直接命中歌曲缓存（原始文本 + 解析结果） */
  fromCache: boolean;
  /** 命中的是已过期旧缓存（重新请求失败时的兜底） */
  stale: boolean;
  /** 多版本校验时比较的版本数量（含基准） */
  versionsCompared?: number;
  /** 自动对齐后的时间轴偏移（毫秒，正数表示整体延后） */
  timeShiftMs?: number;
}

export interface LyricsFailureSnapshot {
  kind: 'error';
  songId: string;
  scope: string;
  error: LyricsErrorInfo;
  attempts: number;
  providers: LyricsProviderReport[];
  totalMs: number;
  degraded: boolean;
}

export interface LyricsLoadingSnapshot {
  kind: 'loading';
  songId: string | null;
}

export type LyricsSnapshot = LyricsSuccessSnapshot | LyricsFailureSnapshot | LyricsLoadingSnapshot;

export interface UseLyricsResult {
  snapshot: LyricsSnapshot;
  /** 用户主动重试：清除该歌曲缓存并透传 manualRetry */
  retry: () => void;
}

/** 清空内存与磁盘歌词缓存（切换数据源 / 设置中清理缓存时调用） */
export function clearLyricsCache(): void {
  clearMemoryLyricsCache();
  void clearLyricsDiskCache();
}

function loadingSnapshot(songId: string | null): LyricsLoadingSnapshot {
  return { kind: 'loading', songId };
}

function snapshotFromEntry(
  entry: LyricsCacheEntry,
  scope: string,
  fromCache: boolean,
  stale = false,
): LyricsSuccessSnapshot {
  return {
    kind: 'success',
    songId: entry.songId,
    scope,
    parsed: entry.parsed,
    providerId: entry.providerId,
    providerLabel: entry.providerLabel,
    degraded: entry.degraded,
    attempts: entry.attempts.length,
    providers: entry.providers,
    totalMs: entry.totalMs,
    fromCache,
    stale,
    ...(entry.versionsCompared !== undefined ? { versionsCompared: entry.versionsCompared } : {}),
    ...(entry.parsed.timeShiftMs !== undefined ? { timeShiftMs: entry.parsed.timeShiftMs } : {}),
  };
}

function matchesScope(snapshot: LyricsSnapshot, songId: string, scope: string): boolean {
  if (snapshot.songId !== songId) return false;
  if (snapshot.kind === 'loading') return true;
  return snapshot.scope === scope;
}

/**
 * 歌词加载状态机：
 * - 以 adapter 提供的多源歌词列表（按 priority 自动排序）依次请求，内置单源超时 / 重试 / 降级 / 总预算；
 * - 按「数据源 scope + 歌曲」维度缓存原始文本与解析结果（LRU + 7 天新鲜期），
 *   播放页预览与歌词页共享缓存，来回切歌可同步秒开；新鲜期过期后重新请求，若请求失败则沿用旧缓存兜底；
 * - 切歌或切换数据源时立即返回 loading 快照（不展示上一首歌词），并取消上一首的在途请求；
 * - 失败后通过 retry() 清除该歌曲缓存并手动重试，manualRetry 会透传给数据源。
 */
export function useLyrics(songId: string | null | undefined): UseLyricsResult {
  const scope = getAdapterScope();
  const [state, setState] = useState<LyricsSnapshot>(() => {
    if (!songId) return loadingSnapshot(null);
    const cached = lyricsCache.peek(buildLyricsCacheKey(scope, songId));
    return cached ? snapshotFromEntry(cached, scope, true) : loadingSnapshot(songId);
  });
  const [manualRequest, setManualRequest] = useState<{ songId: string; scope: string; nonce: number } | null>(null);
  const manualNonce =
    manualRequest && manualRequest.songId === songId && manualRequest.scope === scope
      ? manualRequest.nonce
      : 0;

  useEffect(() => {
    void hydrateLyricsFromDisk();
    if (!songId) {
      setState(loadingSnapshot(null));
      return;
    }
    const key = buildLyricsCacheKey(scope, songId);
    const cached = lyricsCache.get(key);
    if (cached) {
      setState(snapshotFromEntry(cached, scope, true));
      return;
    }

    const controller = new AbortController();
    let active = true;
    setState(loadingSnapshot(songId));
    const adapter = getMusicAdapter();
    const providers = adapter.getLyricProviders(songId);
    const verifyVersions = Boolean(adapter.supportsMultiVersionLyrics);

    // 真实请求失败（网络 / 超时 / 全部源失败 / 解析异常）时，若有已过期旧缓存则继续展示旧缓存
    const fallbackToStale = (): boolean => {
      const staleEntry = lyricsCache.getStale(key);
      if (!staleEntry) return false;
      setState(snapshotFromEntry(staleEntry, scope, true, true));
      return true;
    };

    fetchLyrics(songId, {
      providers,
      signal: controller.signal,
      retries: 1,
      timeoutMs: 6000,
      totalTimeoutMs: 14000,
      retryDelayMs: 280,
      manualRetry: manualNonce > 0,
      verifyVersions,
    })
      .then((result) => {
        if (!active || controller.signal.aborted) return;
        if (!result.ok) {
          if (fallbackToStale()) return;
          setState({
            kind: 'error',
            songId,
            scope,
            error: { code: result.error.code, message: result.error.message },
            attempts: result.attempts.length,
            providers: result.providers,
            totalMs: result.totalMs,
            degraded: result.degraded,
          });
          return;
        }
        let parsed: ParsedLyrics;
        let selectedPayload = result.payload;
        let selectedProviderId = result.providerId;
        let selectedProviderLabel = result.providerLabel;
        let selectedDegraded = result.degraded;
        let versionsCompared: number | undefined;
        try {
          parsed = parseLyrics(result.payload);
          const candidates = result.candidates ?? [];
          if (candidates.length > 1) {
            const parsedList = candidates.map((candidate) => {
              try {
                return parseLyrics(candidate.payload);
              } catch {
                return null;
              }
            });
            const baseline = parsedList[0] ?? parsed;
            const alternates: ParsedLyrics[] = [];
            const alternateOriginalIndexes: number[] = [];
            for (let index = 1; index < parsedList.length; index += 1) {
              const alternate = parsedList[index];
              if (!alternate) continue;
              alternates.push(alternate);
              alternateOriginalIndexes.push(index);
            }
            const selection = selectBestLyricVersion(baseline, alternates);
            versionsCompared = selection.compared + 1;
            if (selection.chosen === 'baseline') {
              parsed = baseline;
              const chosen = candidates[0];
              selectedPayload = chosen.payload;
              selectedProviderId = chosen.providerId;
              selectedProviderLabel = chosen.providerLabel;
              selectedDegraded = chosen.degraded;
            } else {
              const originalIndex = alternateOriginalIndexes[selection.chosen];
              const chosen = candidates[originalIndex] ?? candidates[0];
              parsed = selection.lyrics;
              selectedPayload = chosen.payload;
              selectedProviderId = chosen.providerId;
              selectedProviderLabel = chosen.providerLabel;
              selectedDegraded = chosen.degraded;
            }
          } else if (candidates.length === 1) {
            versionsCompared = 1;
          }
        } catch (error) {
          if (fallbackToStale()) return;
          setState({
            kind: 'error',
            songId,
            scope,
            error: {
              code: 'UNKNOWN',
              message: error instanceof Error ? error.message : '歌词解析失败',
            },
            attempts: result.attempts.length,
            providers: result.providers,
            totalMs: result.totalMs,
            degraded: result.degraded,
          });
          return;
        }
        // 原始文本（选中版本的 payload）与解析结果一起按歌曲维度缓存（含纯音乐 / 无歌词 / 未同步结果）
        const entry = lyricsCache.set(key, {
          songId,
          raw: selectedPayload,
          parsed,
          providerId: selectedProviderId,
          providerLabel: selectedProviderLabel,
          degraded: selectedDegraded,
          attempts: result.attempts,
          providers: result.providers,
          totalMs: result.totalMs,
          ...(versionsCompared !== undefined ? { versionsCompared } : {}),
        });
        persistLyricsEntryToDisk(key);
        setState(snapshotFromEntry(entry, scope, false));
      })
      .catch((error: unknown) => {
        if (!active || controller.signal.aborted) return;
        if (fallbackToStale()) return;
        setState({
          kind: 'error',
          songId,
          scope,
          error: {
            code: 'UNKNOWN',
            message: error instanceof Error ? error.message : '歌词加载出现未知错误',
          },
          attempts: 0,
          providers: [],
          totalMs: 0,
          degraded: false,
        });
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [songId, scope, manualNonce]);

  const retry = useCallback(() => {
    if (!songId) return;
    const retryKey = buildLyricsCacheKey(scope, songId);
    lyricsCache.delete(retryKey);
    deleteLyricsEntryFromDisk(retryKey);
    setManualRequest((previous) => ({
      songId,
      scope,
      nonce: previous && previous.songId === songId && previous.scope === scope ? previous.nonce + 1 : 1,
    }));
  }, [songId, scope]);

  let snapshot: LyricsSnapshot;
  if (!songId) {
    snapshot = loadingSnapshot(null);
  } else if (matchesScope(state, songId, scope)) {
    snapshot = state;
  } else {
    // 切歌 / 切换数据源后的首帧：同步尝试缓存命中，未命中则展示 loading，避免闪现上一首歌词
    const cached = lyricsCache.peek(buildLyricsCacheKey(scope, songId));
    snapshot = cached ? snapshotFromEntry(cached, scope, true) : loadingSnapshot(songId);
  }

  return { snapshot, retry };
}
