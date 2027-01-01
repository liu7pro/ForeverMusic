import { promises as fs } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

/**
 * 媒体磁盘缓存与下载存储（主进程专用，纯 Node 实现，便于单元测试）：
 * - 音频缓存：按 key（数据源 + 歌曲 / 音质）保存二进制文件，LRU 淘汰，受总字节数与条目数上限约束；
 * - 歌词缓存：保存渲染层序列化后的缓存条目（原始文本 + 解析结果），受条目数、字符总量与最大保留天数约束；
 * - 歌曲下载：以安全文件名写入用户下载目录，重名自动追加序号，不覆盖已有文件；
 * - 所有索引文件损坏时安全降级为空索引，不阻塞应用启动。
 */

export const DEFAULT_MAX_AUDIO_BYTES = 256 * 1024 * 1024;
export const DEFAULT_MAX_AUDIO_ENTRIES = 200;
export const DEFAULT_MAX_AUDIO_AGE_MS = 30 * 24 * 60 * 60 * 1000;
export const DEFAULT_MAX_LYRICS_CHARS = 1024 * 1024;
export const DEFAULT_MAX_LYRICS_ENTRIES = 96;
export const DEFAULT_MAX_LYRICS_AGE_MS = 30 * 24 * 60 * 60 * 1000;
export const AUDIO_INDEX_VERSION = 1;
export const LYRICS_INDEX_VERSION = 1;

export interface MediaStoreOptions {
  maxAudioBytes?: number;
  maxAudioEntries?: number;
  maxAudioAgeMs?: number;
  maxLyricsChars?: number;
  maxLyricsEntries?: number;
  maxLyricAgeMs?: number;
  now?: () => number;
}

export interface AudioCacheMeta {
  key: string;
  size: number;
  mime?: string;
  title?: string;
  createdAt: number;
  lastAccessedAt: number;
}

interface AudioIndexRecord extends AudioCacheMeta {
  file: string;
}

interface AudioIndexFile {
  version: number;
  entries: Record<string, AudioIndexRecord>;
}

export interface AudioReadResult extends AudioCacheMeta {
  found: boolean;
  data?: Uint8Array;
}

export interface AudioPutInput {
  key: string;
  data: Uint8Array;
  mime?: string;
  title?: string;
}

export interface AudioPutResult extends AudioCacheMeta {
  evicted: number;
}

export interface LyricsDiskRecord {
  key: string;
  entry: unknown;
  chars: number;
  updatedAt: number;
}

interface LyricsIndexFile {
  version: number;
  entries: Record<string, Omit<LyricsDiskRecord, 'key'>>;
}

export interface MediaStoreStats {
  audio: {
    entries: number;
    bytes: number;
    maxBytes: number;
    maxEntries: number;
  };
  lyrics: {
    entries: number;
    chars: number;
    maxChars: number;
    maxEntries: number;
  };
}

function hashKey(key: string): string {
  return createHash('sha256').update(key).digest('hex').slice(0, 40);
}

function safeJsonParse<T>(text: string): T | null {
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

/** 清洗下载文件名：去掉路径分隔符、控制字符与 Windows 保留字符，避免路径穿越 */
export function sanitizeDownloadFileName(input: string, fallback = 'forever-music-track.mp3'): string {
  const cleaned = (input || '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .replace(/^\.+/, '')
    .trim();
  if (!cleaned) return fallback;
  // 避免 Windows 保留设备名
  const reserved = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i;
  return reserved.test(cleaned) ? `_${cleaned}` : cleaned.slice(0, 120);
}

export class MediaStore {
  readonly rootDir: string;
  private readonly audioDir: string;
  private readonly audioIndexPath: string;
  private readonly lyricsIndexPath: string;
  private readonly maxAudioBytes: number;
  private readonly maxAudioEntries: number;
  private readonly maxAudioAgeMs: number;
  private readonly maxLyricsChars: number;
  private readonly maxLyricsEntries: number;
  private readonly maxLyricAgeMs: number;
  private readonly now: () => number;
  private audioIndex = new Map<string, AudioIndexRecord>();
  private lyricsIndex = new Map<string, Omit<LyricsDiskRecord, 'key'>>();
  private initialized = false;
  private audioTotalBytes = 0;
  private lyricsTotalChars = 0;

  constructor(rootDir: string, options: MediaStoreOptions = {}) {
    this.rootDir = rootDir;
    this.audioDir = path.join(rootDir, 'audio');
    this.audioIndexPath = path.join(rootDir, 'audio-index.json');
    this.lyricsIndexPath = path.join(rootDir, 'lyrics-cache.json');
    this.maxAudioBytes = Math.max(1024, Math.floor(options.maxAudioBytes ?? DEFAULT_MAX_AUDIO_BYTES));
    this.maxAudioEntries = Math.max(1, Math.floor(options.maxAudioEntries ?? DEFAULT_MAX_AUDIO_ENTRIES));
    this.maxAudioAgeMs = Math.max(0, options.maxAudioAgeMs ?? DEFAULT_MAX_AUDIO_AGE_MS);
    this.maxLyricsChars = Math.max(256, Math.floor(options.maxLyricsChars ?? DEFAULT_MAX_LYRICS_CHARS));
    this.maxLyricsEntries = Math.max(1, Math.floor(options.maxLyricsEntries ?? DEFAULT_MAX_LYRICS_ENTRIES));
    this.maxLyricAgeMs = Math.max(0, options.maxLyricAgeMs ?? DEFAULT_MAX_LYRICS_AGE_MS);
    this.now = options.now ?? (() => Date.now());
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    await fs.mkdir(this.audioDir, { recursive: true });
    await this.loadAudioIndex();
    await this.loadLyricsIndex();
    await this.pruneAudio();
    this.pruneLyrics();
    this.initialized = true;
    await this.persistAudioIndex();
    await this.persistLyricsIndex();
  }

  private async ensureInit(): Promise<void> {
    if (!this.initialized) await this.init();
  }

  // ---------------------------------------------------------------------------
  // 音频缓存
  // ---------------------------------------------------------------------------
  private async loadAudioIndex(): Promise<void> {
    this.audioIndex.clear();
    this.audioTotalBytes = 0;
    let parsed: AudioIndexFile | null = null;
    try {
      parsed = safeJsonParse<AudioIndexFile>(await fs.readFile(this.audioIndexPath, 'utf8'));
    } catch {
      parsed = null;
    }
    if (!parsed || parsed.version !== AUDIO_INDEX_VERSION || !parsed.entries) return;
    for (const [key, record] of Object.entries(parsed.entries)) {
      if (!record || typeof record.file !== 'string' || typeof record.size !== 'number') continue;
      const filePath = path.join(this.audioDir, path.basename(record.file));
      try {
        const stat = await fs.stat(filePath);
        if (!stat.isFile() || stat.size !== record.size) continue;
      } catch {
        continue;
      }
      const validated: AudioIndexRecord = {
        key,
        file: path.basename(record.file),
        size: record.size,
        mime: typeof record.mime === 'string' ? record.mime : undefined,
        title: typeof record.title === 'string' ? record.title : undefined,
        createdAt: Number.isFinite(record.createdAt) ? record.createdAt : this.now(),
        lastAccessedAt: Number.isFinite(record.lastAccessedAt) ? record.lastAccessedAt : this.now(),
      };
      this.audioIndex.set(key, validated);
      this.audioTotalBytes += validated.size;
    }
  }

  private async persistAudioIndex(): Promise<void> {
    const file: AudioIndexFile = {
      version: AUDIO_INDEX_VERSION,
      entries: Object.fromEntries(this.audioIndex.entries()),
    };
    try {
      await fs.writeFile(this.audioIndexPath, JSON.stringify(file), 'utf8');
    } catch {
      // 索引写入失败不影响缓存读取
    }
  }

  private async removeAudioRecord(key: string): Promise<boolean> {
    const record = this.audioIndex.get(key);
    if (!record) return false;
    this.audioIndex.delete(key);
    this.audioTotalBytes = Math.max(0, this.audioTotalBytes - record.size);
    try {
      await fs.rm(path.join(this.audioDir, record.file), { force: true });
    } catch {
      // ignore
    }
    return true;
  }

  private async pruneAudio(): Promise<number> {
    let removed = 0;
    const current = this.now();
    if (this.maxAudioAgeMs > 0) {
      for (const [key, record] of [...this.audioIndex.entries()]) {
        if (current - record.lastAccessedAt > this.maxAudioAgeMs) {
          await this.removeAudioRecord(key);
          removed += 1;
        }
      }
    }
    const evicted = await this.evictAudioIfNeeded();
    return removed + evicted;
  }

  private async evictAudioIfNeeded(): Promise<number> {
    let evicted = 0;
    while (
      (this.audioTotalBytes > this.maxAudioBytes || this.audioIndex.size > this.maxAudioEntries) &&
      this.audioIndex.size > 0
    ) {
      let oldestKey: string | null = null;
      let oldestAccess = Number.POSITIVE_INFINITY;
      for (const [key, record] of this.audioIndex) {
        if (record.lastAccessedAt < oldestAccess) {
          oldestAccess = record.lastAccessedAt;
          oldestKey = key;
        }
      }
      if (!oldestKey) break;
      await this.removeAudioRecord(oldestKey);
      evicted += 1;
    }
    return evicted;
  }

  private toAudioMeta(record: AudioIndexRecord): AudioCacheMeta {
    return {
      key: record.key,
      size: record.size,
      ...(record.mime ? { mime: record.mime } : {}),
      ...(record.title ? { title: record.title } : {}),
      createdAt: record.createdAt,
      lastAccessedAt: record.lastAccessedAt,
    };
  }

  async audioPut(input: AudioPutInput): Promise<AudioPutResult> {
    await this.ensureInit();
    const key = String(input.key ?? '').trim();
    if (!key) throw new Error('音频缓存 key 不能为空');
    const data = input.data instanceof Uint8Array ? input.data : new Uint8Array(input.data as ArrayBuffer);
    const size = data.byteLength;
    if (size <= 0) throw new Error('音频缓存数据为空');
    // 单文件超出总预算时直接拒绝缓存（不挤掉其他可用缓存）
    if (size > this.maxAudioBytes) {
      throw new Error(`音频文件超过缓存容量上限（${Math.ceil(size / 1024)} KB > ${Math.ceil(this.maxAudioBytes / 1024)} KB）`);
    }
    const existing = this.audioIndex.get(key);
    const fileName = existing?.file ?? `${hashKey(key)}.audio`;
    const filePath = path.join(this.audioDir, fileName);
    const tempPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;
    await fs.writeFile(tempPath, data);
    await fs.rename(tempPath, filePath);

    if (existing) {
      this.audioTotalBytes = Math.max(0, this.audioTotalBytes - existing.size);
    }
    const timestamp = this.now();
    const record: AudioIndexRecord = {
      key,
      file: fileName,
      size,
      ...(input.mime ? { mime: input.mime } : existing?.mime ? { mime: existing.mime } : {}),
      ...(input.title ? { title: input.title } : existing?.title ? { title: existing.title } : {}),
      createdAt: existing?.createdAt ?? timestamp,
      lastAccessedAt: timestamp,
    };
    this.audioIndex.set(key, record);
    this.audioTotalBytes += size;
    const evicted = await this.evictAudioIfNeeded();
    await this.persistAudioIndex();
    return { ...this.toAudioMeta(record), evicted };
  }

  async audioGet(key: string): Promise<AudioReadResult> {
    await this.ensureInit();
    const record = this.audioIndex.get(key);
    if (!record) return { found: false, key, size: 0, createdAt: 0, lastAccessedAt: 0 };
    const filePath = path.join(this.audioDir, record.file);
    try {
      const data = await fs.readFile(filePath);
      if (data.byteLength !== record.size) {
        await this.removeAudioRecord(key);
        await this.persistAudioIndex();
        return { found: false, key, size: 0, createdAt: 0, lastAccessedAt: 0 };
      }
      record.lastAccessedAt = this.now();
      await this.persistAudioIndex();
      return { found: true, ...this.toAudioMeta(record), data: new Uint8Array(data) };
    } catch {
      await this.removeAudioRecord(key);
      await this.persistAudioIndex();
      return { found: false, key, size: 0, createdAt: 0, lastAccessedAt: 0 };
    }
  }

  async audioRemove(key: string): Promise<boolean> {
    await this.ensureInit();
    const removed = await this.removeAudioRecord(key);
    if (removed) await this.persistAudioIndex();
    return removed;
  }

  async audioClear(): Promise<number> {
    await this.ensureInit();
    const count = this.audioIndex.size;
    for (const key of [...this.audioIndex.keys()]) await this.removeAudioRecord(key);
    await this.persistAudioIndex();
    return count;
  }

  // ---------------------------------------------------------------------------
  // 歌词缓存（持久化渲染层 LyricsCacheEntry）
  // ---------------------------------------------------------------------------
  private async loadLyricsIndex(): Promise<void> {
    this.lyricsIndex.clear();
    this.lyricsTotalChars = 0;
    let parsed: LyricsIndexFile | null = null;
    try {
      parsed = safeJsonParse<LyricsIndexFile>(await fs.readFile(this.lyricsIndexPath, 'utf8'));
    } catch {
      parsed = null;
    }
    if (!parsed || parsed.version !== LYRICS_INDEX_VERSION || !parsed.entries) return;
    for (const [key, record] of Object.entries(parsed.entries)) {
      if (!record || typeof record !== 'object' || !('entry' in record)) continue;
      const chars = Number.isFinite(record.chars) ? record.chars : JSON.stringify(record.entry ?? null).length;
      this.lyricsIndex.set(key, {
        entry: record.entry,
        chars,
        updatedAt: Number.isFinite(record.updatedAt) ? record.updatedAt : this.now(),
      });
      this.lyricsTotalChars += chars;
    }
  }

  private async persistLyricsIndex(): Promise<void> {
    const file: LyricsIndexFile = {
      version: LYRICS_INDEX_VERSION,
      entries: Object.fromEntries(this.lyricsIndex.entries()),
    };
    try {
      await fs.writeFile(this.lyricsIndexPath, JSON.stringify(file), 'utf8');
    } catch {
      // ignore
    }
  }

  private pruneLyrics(): number {
    let removed = 0;
    const current = this.now();
    if (this.maxLyricAgeMs > 0) {
      for (const [key, record] of [...this.lyricsIndex.entries()]) {
        if (current - record.updatedAt > this.maxLyricAgeMs) {
          this.lyricsIndex.delete(key);
          this.lyricsTotalChars = Math.max(0, this.lyricsTotalChars - record.chars);
          removed += 1;
        }
      }
    }
    while (
      (this.lyricsTotalChars > this.maxLyricsChars || this.lyricsIndex.size > this.maxLyricsEntries) &&
      this.lyricsIndex.size > 0
    ) {
      let oldestKey: string | null = null;
      let oldestAt = Number.POSITIVE_INFINITY;
      for (const [key, record] of this.lyricsIndex) {
        if (record.updatedAt < oldestAt) {
          oldestAt = record.updatedAt;
          oldestKey = key;
        }
      }
      if (!oldestKey) break;
      const record = this.lyricsIndex.get(oldestKey);
      this.lyricsIndex.delete(oldestKey);
      if (record) this.lyricsTotalChars = Math.max(0, this.lyricsTotalChars - record.chars);
      removed += 1;
    }
    return removed;
  }

  async lyricsGetAll(): Promise<LyricsDiskRecord[]> {
    await this.ensureInit();
    if (this.pruneLyrics() > 0) await this.persistLyricsIndex();
    return [...this.lyricsIndex.entries()]
      .map(([key, record]) => ({ key, entry: record.entry, chars: record.chars, updatedAt: record.updatedAt }))
      .sort((a, b) => a.updatedAt - b.updatedAt);
  }

  async lyricsPut(key: string, entry: unknown): Promise<{ stored: boolean; chars: number; evicted: number }> {
    await this.ensureInit();
    const normalizedKey = String(key ?? '').trim();
    if (!normalizedKey) return { stored: false, chars: 0, evicted: 0 };
    let serialized = '';
    try {
      serialized = JSON.stringify(entry);
    } catch {
      return { stored: false, chars: 0, evicted: 0 };
    }
    const chars = serialized ? serialized.length : 0;
    if (chars <= 0 || chars > this.maxLyricsChars) return { stored: false, chars, evicted: 0 };
    const existing = this.lyricsIndex.get(normalizedKey);
    if (existing) this.lyricsTotalChars = Math.max(0, this.lyricsTotalChars - existing.chars);
    this.lyricsIndex.set(normalizedKey, { entry, chars, updatedAt: this.now() });
    this.lyricsTotalChars += chars;
    const before = this.lyricsIndex.size;
    this.pruneLyrics();
    const evicted = Math.max(0, before - this.lyricsIndex.size);
    // 如果刚写入的条目自身因容量限制被淘汰（极端情况），标记未持久化
    const stored = this.lyricsIndex.has(normalizedKey);
    await this.persistLyricsIndex();
    return { stored, chars, evicted };
  }

  async lyricsDelete(key: string): Promise<boolean> {
    await this.ensureInit();
    const record = this.lyricsIndex.get(key);
    if (!record) return false;
    this.lyricsIndex.delete(key);
    this.lyricsTotalChars = Math.max(0, this.lyricsTotalChars - record.chars);
    await this.persistLyricsIndex();
    return true;
  }

  async lyricsClear(): Promise<number> {
    await this.ensureInit();
    const count = this.lyricsIndex.size;
    this.lyricsIndex.clear();
    this.lyricsTotalChars = 0;
    await this.persistLyricsIndex();
    return count;
  }

  // ---------------------------------------------------------------------------
  // 歌曲下载
  // ---------------------------------------------------------------------------
  async saveDownload(targetDir: string, fileName: string, data: Uint8Array): Promise<{ path: string; size: number }> {
    const safeName = sanitizeDownloadFileName(fileName);
    await fs.mkdir(targetDir, { recursive: true });
    const ext = path.extname(safeName);
    const stem = ext ? safeName.slice(0, -ext.length) : safeName;
    let candidate = path.join(targetDir, safeName);
    let index = 1;
    while (true) {
      try {
        await fs.access(candidate);
        candidate = path.join(targetDir, `${stem} (${index})${ext}`);
        index += 1;
      } catch {
        break;
      }
    }
    const resolvedDir = path.resolve(targetDir);
    const resolved = path.resolve(candidate);
    if (!resolved.startsWith(`${resolvedDir}${path.sep}`)) {
      throw new Error('非法的下载文件路径');
    }
    await fs.writeFile(resolved, data);
    return { path: resolved, size: data.byteLength };
  }

  // ---------------------------------------------------------------------------
  // 统计 / 清理
  // ---------------------------------------------------------------------------
  async stats(): Promise<MediaStoreStats> {
    await this.ensureInit();
    return {
      audio: {
        entries: this.audioIndex.size,
        bytes: this.audioTotalBytes,
        maxBytes: this.maxAudioBytes,
        maxEntries: this.maxAudioEntries,
      },
      lyrics: {
        entries: this.lyricsIndex.size,
        chars: this.lyricsTotalChars,
        maxChars: this.maxLyricsChars,
        maxEntries: this.maxLyricsEntries,
      },
    };
  }

  async clearAll(): Promise<{ audio: number; lyrics: number }> {
    await this.ensureInit();
    const audio = await this.audioClear();
    const lyrics = await this.lyricsClear();
    return { audio, lyrics };
  }
}
