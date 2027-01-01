import type { ParsedLyrics, RawLyricPayload } from './types';
import type { LyricsAttempt, LyricsProviderReport } from './service';

/**
 * 歌词按歌曲维度缓存（对齐 SPlayer-Next 的歌词缓存策略并适配内存场景）：
 * - 同时保存原始响应文本（raw）与解析结果（parsed），新鲜期内命中无需重新请求或重新解析；
 * - 新鲜期默认 7 天（与 SPlayer-Next 歌词缓存一致）；过期条目不立即删除，请求失败时可作为旧缓存兜底，
 *   重新请求成功后覆盖旧值；
 * - LRU 容量上限（条目数 + 字符总量），保证过期旧缓存同样受容量约束；
 * - 缓存键包含解析 schema 版本与数据源 scope，避免 mock / 网易云或不同 API 地址之间串数据；
 * - 纯逻辑、可注入时钟，便于单元测试。
 */

export const LYRICS_CACHE_SCHEMA_VERSION = 5;
export const DEFAULT_LYRICS_CACHE_MAX_ENTRIES = 48;
/** 与 SPlayer-Next lyricCache 的 7 天有效期一致 */
export const DEFAULT_LYRICS_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** 原始 + 解析文本的总字符预算（约 1 MB UTF-16 上限），超出后按 LRU 淘汰 */
export const DEFAULT_LYRICS_CACHE_MAX_CHARS = 512 * 1024;

export function buildLyricsCacheKey(scope: string, songId: string): string {
  return `v${LYRICS_CACHE_SCHEMA_VERSION}:${scope}:${songId}`;
}

export interface LyricsCacheInput {
  songId: string;
  raw: RawLyricPayload;
  parsed: ParsedLyrics;
  providerId: string;
  providerLabel: string;
  degraded: boolean;
  attempts: LyricsAttempt[];
  providers: LyricsProviderReport[];
  totalMs: number;
  /** 多版本歌词校验时实际比较的版本数量（含基准，未开启校验时为空） */
  versionsCompared?: number;
}

export interface LyricsCacheEntry extends LyricsCacheInput {
  key: string;
  schemaVersion: number;
  fetchedAt: number;
  lastAccessedAt: number;
  expiresAt: number;
  sizeChars: number;
}

export interface LyricsCacheOptions {
  maxEntries?: number;
  ttlMs?: number;
  maxTotalChars?: number;
  now?: () => number;
}

export interface LyricsCacheStats {
  hits: number;
  misses: number;
  expired: number;
  staleHits: number;
  evictions: number;
  entries: number;
  chars: number;
}

function measureParsedChars(parsed: ParsedLyrics): number {
  let chars = parsed.plainText.length;
  for (const line of parsed.lines) {
    chars += line.text.length + (line.translation?.length ?? 0) + (line.romaji?.length ?? 0);
    if (line.words) {
      for (const word of line.words) chars += word.text.length;
    }
  }
  return chars;
}

function measureEntryChars(input: LyricsCacheInput): number {
  let rawChars = 0;
  try {
    rawChars = JSON.stringify(input.raw ?? {}).length;
  } catch {
    rawChars = 0;
  }
  return Math.max(1, rawChars + measureParsedChars(input.parsed));
}

export class LyricsCache {
  private readonly entries = new Map<string, LyricsCacheEntry>();
  private readonly maxEntries: number;
  private readonly ttlMs: number;
  private readonly maxTotalChars: number;
  private readonly now: () => number;
  private totalChars = 0;
  private counters = { hits: 0, misses: 0, expired: 0, staleHits: 0, evictions: 0 };

  constructor(options: LyricsCacheOptions = {}) {
    this.maxEntries = Math.max(1, Math.floor(options.maxEntries ?? DEFAULT_LYRICS_CACHE_MAX_ENTRIES));
    this.ttlMs = Math.max(0, options.ttlMs ?? DEFAULT_LYRICS_CACHE_TTL_MS);
    this.maxTotalChars = Math.max(1, Math.floor(options.maxTotalChars ?? DEFAULT_LYRICS_CACHE_MAX_CHARS));
    this.now = options.now ?? (() => Date.now());
  }

  get size(): number {
    return this.entries.size;
  }

  get chars(): number {
    return this.totalChars;
  }

  private isFresh(entry: LyricsCacheEntry, now: number): boolean {
    return entry.schemaVersion === LYRICS_CACHE_SCHEMA_VERSION && now < entry.expiresAt;
  }

  private remove(key: string): void {
    const entry = this.entries.get(key);
    if (!entry) return;
    this.entries.delete(key);
    this.totalChars = Math.max(0, this.totalChars - entry.sizeChars);
  }

  /** 只读检查新鲜条目（不更新 LRU、不计入命中统计），用于 React 渲染阶段的“秒开”判断 */
  peek(key: string): LyricsCacheEntry | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.schemaVersion !== LYRICS_CACHE_SCHEMA_VERSION) {
      this.remove(key);
      return undefined;
    }
    if (!this.isFresh(entry, this.now())) return undefined;
    return entry;
  }

  /** 读取新鲜条目并更新 LRU 顺序与命中统计；过期条目保留为旧缓存，不在这里返回 */
  get(key: string): LyricsCacheEntry | undefined {
    const entry = this.entries.get(key);
    if (!entry) {
      this.counters.misses += 1;
      return undefined;
    }
    const now = this.now();
    if (!this.isFresh(entry, now)) {
      if (entry.schemaVersion === LYRICS_CACHE_SCHEMA_VERSION) this.counters.expired += 1;
      else this.remove(key);
      this.counters.misses += 1;
      return undefined;
    }
    // Map 的迭代顺序即 LRU 顺序：删除后重新插入到末尾
    this.entries.delete(key);
    entry.lastAccessedAt = now;
    this.entries.set(key, entry);
    this.counters.hits += 1;
    return entry;
  }

  /**
   * 读取旧缓存（已过期但原始文本 + 解析结果仍在）：
   * 仅在真实请求失败时作为兜底，行为对齐 SPlayer-Next 的「重新请求失败时沿用旧缓存」。
   */
  getStale(key: string): LyricsCacheEntry | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.schemaVersion !== LYRICS_CACHE_SCHEMA_VERSION) {
      this.remove(key);
      return undefined;
    }
    const now = this.now();
    this.entries.delete(key);
    entry.lastAccessedAt = now;
    this.entries.set(key, entry);
    this.counters.staleHits += 1;
    return entry;
  }

  /** 写入条目；key 由调用方通过 buildLyricsCacheKey(scope, songId) 生成 */
  set(key: string, input: LyricsCacheInput): LyricsCacheEntry {
    const now = this.now();
    const sizeChars = measureEntryChars(input);
    const entry: LyricsCacheEntry = {
      ...input,
      key,
      schemaVersion: LYRICS_CACHE_SCHEMA_VERSION,
      fetchedAt: now,
      lastAccessedAt: now,
      expiresAt: now + this.ttlMs,
      sizeChars,
    };
    this.remove(key);
    this.entries.set(key, entry);
    this.totalChars += sizeChars;
    this.evictIfNeeded();
    return entry;
  }

  /** 读取当前存储的条目（含过期旧缓存，不更新 LRU / 统计），用于磁盘持久化 */
  getStoredEntry(key: string): LyricsCacheEntry | undefined {
    return this.entries.get(key);
  }

  /**
   * 从磁盘恢复缓存条目：只接受 schema 版本匹配、基础结构完整的数据；
   * 过期条目保留为旧缓存兜底；恢复后仍受条目数 / 字符数上限约束。
   */
  hydrate(entries: readonly Partial<LyricsCacheEntry>[]): number {
    if (!Array.isArray(entries) || !entries.length) return 0;
    let restored = 0;
    const candidates = entries
      .filter((entry): entry is Partial<LyricsCacheEntry> & {
        key: string;
        songId: string;
        raw: RawLyricPayload;
        parsed: ParsedLyrics;
        providerId: string;
        providerLabel: string;
      } => {
        if (!entry || typeof entry !== 'object') return false;
        if (entry.schemaVersion !== LYRICS_CACHE_SCHEMA_VERSION) return false;
        if (typeof entry.key !== 'string' || !entry.key) return false;
        if (typeof entry.songId !== 'string' || typeof entry.providerId !== 'string') return false;
        if (typeof entry.providerLabel !== 'string') return false;
        if (!entry.raw || typeof entry.raw !== 'object') return false;
        if (!entry.parsed || typeof entry.parsed !== 'object') return false;
        if (!Array.isArray(entry.parsed.lines) || typeof entry.parsed.kind !== 'string') return false;
        return true;
      })
      .sort((a, b) => (a.lastAccessedAt ?? 0) - (b.lastAccessedAt ?? 0));

    for (const item of candidates) {
      const fetchedAt = Number.isFinite(item.fetchedAt) ? (item.fetchedAt as number) : this.now();
      const lastAccessedAt = Number.isFinite(item.lastAccessedAt)
        ? (item.lastAccessedAt as number)
        : fetchedAt;
      const expiresAt = Number.isFinite(item.expiresAt)
        ? (item.expiresAt as number)
        : fetchedAt + this.ttlMs;
      const input: LyricsCacheInput = {
        songId: item.songId,
        raw: item.raw,
        parsed: item.parsed,
        providerId: item.providerId,
        providerLabel: item.providerLabel,
        degraded: Boolean(item.degraded),
        attempts: Array.isArray(item.attempts) ? item.attempts : [],
        providers: Array.isArray(item.providers) ? item.providers : [],
        totalMs: Number.isFinite(item.totalMs) ? (item.totalMs as number) : 0,
        ...(item.versionsCompared !== undefined ? { versionsCompared: item.versionsCompared } : {}),
      };
      const sizeChars =
        Number.isFinite(item.sizeChars) && (item.sizeChars as number) > 0
          ? Math.max(1, Math.floor(item.sizeChars as number))
          : measureEntryChars(input);
      const entry: LyricsCacheEntry = {
        ...input,
        key: item.key,
        schemaVersion: LYRICS_CACHE_SCHEMA_VERSION,
        fetchedAt,
        lastAccessedAt,
        expiresAt,
        sizeChars,
      };
      if (this.entries.has(item.key)) this.remove(item.key);
      this.entries.set(item.key, entry);
      this.totalChars += sizeChars;
      restored += 1;
    }
    this.evictIfNeeded();
    return restored;
  }

  private evictIfNeeded(): void {
    while (
      (this.entries.size > this.maxEntries || this.totalChars > this.maxTotalChars) &&
      this.entries.size > 1
    ) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey === undefined) break;
      this.remove(oldestKey);
      this.counters.evictions += 1;
    }
    // 单条歌词就超出总预算时也强制淘汰，保证容量上限严格成立
    if (this.totalChars > this.maxTotalChars || this.entries.size > this.maxEntries) {
      const onlyKey = this.entries.keys().next().value;
      if (onlyKey !== undefined) {
        this.remove(onlyKey);
        this.counters.evictions += 1;
      }
    }
  }

  delete(key: string): boolean {
    if (!this.entries.has(key)) return false;
    this.remove(key);
    return true;
  }

  clear(): void {
    this.entries.clear();
    this.totalChars = 0;
  }

  resetStats(): void {
    this.counters = { hits: 0, misses: 0, expired: 0, staleHits: 0, evictions: 0 };
  }

  stats(): LyricsCacheStats {
    return {
      ...this.counters,
      entries: this.entries.size,
      chars: this.totalChars,
    };
  }

  /** 按 LRU 顺序列出当前条目（最久未使用在前，包含过期但保留兜底的旧缓存） */
  keys(): string[] {
    return [...this.entries.keys()];
  }
}

/** 渲染进程会话级单例；解析 schema 或数据源变化时通过 key 前缀自动隔离 */
export const lyricsCache = new LyricsCache();

export function clearLyricsCache(): void {
  lyricsCache.clear();
  lyricsCache.resetStats();
}
