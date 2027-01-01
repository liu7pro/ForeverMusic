import { useCallback, useEffect, useState } from 'react';
import {
  fetchLyrics,
  parseLyrics,
  type LyricsErrorCode,
  type ParsedLyrics,
} from '@shared/lyrics';
import { getMusicAdapter } from '@/data/adapter';

export type LyricsStatus = 'loading' | 'success' | 'error';

export interface LyricsErrorInfo {
  code: LyricsErrorCode;
  message: string;
}

export interface LyricsSuccessSnapshot {
  kind: 'success';
  songId: string;
  parsed: ParsedLyrics;
  providerLabel: string;
  degraded: boolean;
  attempts: number;
}

export interface LyricsFailureSnapshot {
  kind: 'error';
  songId: string;
  error: LyricsErrorInfo;
  attempts: number;
  degraded: boolean;
}

export interface LyricsLoadingSnapshot {
  kind: 'loading';
  songId: string | null;
}

export type LyricsSnapshot = LyricsSuccessSnapshot | LyricsFailureSnapshot | LyricsLoadingSnapshot;

export interface UseLyricsResult {
  snapshot: LyricsSnapshot;
  /** 用户主动重试：透传 manualRetry，并在成功后写入缓存 */
  retry: () => void;
}

const CACHE_LIMIT = 24;
const cache = new Map<string, LyricsSuccessSnapshot>();

function cacheGet(songId: string): LyricsSuccessSnapshot | undefined {
  const hit = cache.get(songId);
  if (!hit) return undefined;
  // 触发 LRU：重新插入到末尾
  cache.delete(songId);
  cache.set(songId, hit);
  return hit;
}

function cacheSet(snapshot: LyricsSuccessSnapshot): void {
  if (cache.has(snapshot.songId)) cache.delete(snapshot.songId);
  cache.set(snapshot.songId, snapshot);
  while (cache.size > CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

export function clearLyricsCache(): void {
  cache.clear();
}

function loadingSnapshot(songId: string | null): LyricsLoadingSnapshot {
  return { kind: 'loading', songId };
}

/**
 * 歌词加载状态机：
 * - 以 adapter 提供的 [主接口, 旧接口] 数据源顺序请求，内置超时 / 重试 / 降级；
 * - 成功结果进入小型 LRU 缓存，播放页预览与歌词页共享；
 * - 切歌时立即返回 loading 快照（不展示上一首歌词），并取消上一首的在途请求；
 * - 失败后通过 retry() 手动重试，manualRetry 会透传给数据源。
 */
export function useLyrics(songId: string | null | undefined): UseLyricsResult {
  const [state, setState] = useState<LyricsSnapshot>(() => {
    if (!songId) return loadingSnapshot(null);
    return cacheGet(songId) ?? loadingSnapshot(songId);
  });
  const [manualRequest, setManualRequest] = useState<{ songId: string; nonce: number } | null>(null);
  const manualNonce = manualRequest && manualRequest.songId === songId ? manualRequest.nonce : 0;

  useEffect(() => {
    if (!songId) {
      setState(loadingSnapshot(null));
      return;
    }
    const cached = cacheGet(songId);
    if (cached) {
      setState(cached);
      return;
    }

    const controller = new AbortController();
    let active = true;
    setState(loadingSnapshot(songId));
    const providers = getMusicAdapter().getLyricProviders();

    fetchLyrics(songId, {
      providers,
      signal: controller.signal,
      retries: 1,
      timeoutMs: 6000,
      retryDelayMs: 280,
      manualRetry: manualNonce > 0,
    })
      .then((result) => {
        if (!active || controller.signal.aborted) return;
        if (!result.ok) {
          setState({
            kind: 'error',
            songId,
            error: { code: result.error.code, message: result.error.message },
            attempts: result.attempts.length,
            degraded: result.degraded,
          });
          return;
        }
        let parsed: ParsedLyrics;
        try {
          parsed = parseLyrics(result.payload);
        } catch (error) {
          setState({
            kind: 'error',
            songId,
            error: {
              code: 'UNKNOWN',
              message: error instanceof Error ? error.message : '歌词解析失败',
            },
            attempts: result.attempts.length,
            degraded: result.degraded,
          });
          return;
        }
        const snapshot: LyricsSuccessSnapshot = {
          kind: 'success',
          songId,
          parsed,
          providerLabel: result.providerLabel,
          degraded: result.degraded,
          attempts: result.attempts.length,
        };
        cacheSet(snapshot);
        setState(snapshot);
      })
      .catch((error: unknown) => {
        if (!active || controller.signal.aborted) return;
        setState({
          kind: 'error',
          songId,
          error: {
            code: 'UNKNOWN',
            message: error instanceof Error ? error.message : '歌词加载出现未知错误',
          },
          attempts: 0,
          degraded: false,
        });
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [songId, manualNonce]);

  const retry = useCallback(() => {
    if (!songId) return;
    setManualRequest((previous) => ({
      songId,
      nonce: previous && previous.songId === songId ? previous.nonce + 1 : 1,
    }));
  }, [songId]);

  let snapshot: LyricsSnapshot;
  if (!songId) {
    snapshot = loadingSnapshot(null);
  } else if (state.songId === songId) {
    snapshot = state;
  } else {
    snapshot = cacheGet(songId) ?? loadingSnapshot(songId);
  }

  return { snapshot, retry };
}
