import type { LyricsCacheEntry } from '@shared/lyrics';
import { lyricsCache } from '@shared/lyrics';
import { getAdapterScope, getMusicAdapter } from '@/data/adapter';
import type { Song } from '@/data/types';
import { getSettings } from '@/store/settings';

/**
 * 渲染进程侧的媒体缓存与下载桥：
 * - Electron 中通过 preload 暴露的 cache / downloads 白名单 IPC 读写主进程磁盘缓存；
 * - 纯浏览器预览（无 preload 桥）时音频缓存自动降级为不缓存，歌曲下载降级为浏览器下载；
 * - 歌词缓存条目（原始文本 + 解析结果）在主进程以 JSON 持久化，启动时恢复到内存 LyricsCache。
 */

const inflightAudioCaching = new Set<string>();
let hydrationPromise: Promise<void> | null = null;
let hydrationDone = false;

export function buildAudioCacheKey(songId: string): string {
  return `audio:v1:${getAdapterScope()}:${songId}`;
}

function toUint8Array(data: unknown): Uint8Array | null {
  if (!data) return null;
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  if (Array.isArray(data)) return Uint8Array.from(data as number[]);
  return null;
}

/** 读取磁盘音频缓存并生成可直接交给 HTMLAudioElement 的 Blob URL；未命中或失败返回 null */
export async function readCachedAudioObjectUrl(songId: string): Promise<string | null> {
  const bridge = typeof window !== 'undefined' ? window.foreverMusic : undefined;
  if (!bridge?.cache?.audioGet) return null;
  try {
    const result = await bridge.cache.audioGet(buildAudioCacheKey(songId));
    if (!result?.found || !result.data) return null;
    const bytes = toUint8Array(result.data);
    if (!bytes || bytes.byteLength === 0) return null;
    const buffer = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(buffer).set(bytes);
    const blob = new Blob([buffer], { type: result.mime || 'audio/mpeg' });
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

/** 播放远端 / 相对资源地址后，在后台把音频写入磁盘缓存（下次播放直接命中本地 Blob） */
export function cacheAudioInBackground(songId: string, url: string, title?: string): void {
  const bridge = typeof window !== 'undefined' ? window.foreverMusic : undefined;
  if (!bridge?.cache?.audioPut) return;
  if (!getSettings().autoCacheAudio) return;
  if (!url || url.startsWith('blob:')) return;
  const key = buildAudioCacheKey(songId);
  if (inflightAudioCaching.has(key)) return;
  inflightAudioCaching.add(key);
  void bridge.cache
    .audioPut({ key, url, ...(title ? { title } : {}) })
    .catch(() => undefined)
    .finally(() => {
      inflightAudioCaching.delete(key);
    });
}

/** 启动时把磁盘歌词缓存恢复到内存 LyricsCache（只执行一次，无桥时直接跳过） */
export function hydrateLyricsFromDisk(): Promise<void> {
  if (hydrationDone) return Promise.resolve();
  const bridge = typeof window !== 'undefined' ? window.foreverMusic : undefined;
  if (!bridge?.cache?.lyricsGetAll) {
    hydrationDone = true;
    return Promise.resolve();
  }
  if (!hydrationPromise) {
    hydrationPromise = (async () => {
      try {
        const records = await bridge.cache!.lyricsGetAll();
        if (Array.isArray(records) && records.length) {
          const entries = records
            .map((record) => {
              if (!record || typeof record.key !== 'string' || !record.entry || typeof record.entry !== 'object') {
                return null;
              }
              return { ...(record.entry as Record<string, unknown>), key: record.key } as unknown as Partial<LyricsCacheEntry>;
            })
            .filter((entry): entry is Partial<LyricsCacheEntry> => Boolean(entry));
          lyricsCache.hydrate(entries);
        }
      } catch {
        // 磁盘缓存损坏时忽略，不影响在线歌词加载
      } finally {
        hydrationDone = true;
      }
    })();
  }
  return hydrationPromise;
}

/** 歌词写入内存缓存后同步持久化到磁盘 */
export function persistLyricsEntryToDisk(key: string): void {
  const bridge = typeof window !== 'undefined' ? window.foreverMusic : undefined;
  if (!bridge?.cache?.lyricsPut) return;
  const entry = lyricsCache.getStoredEntry(key);
  if (!entry) return;
  void bridge.cache.lyricsPut(key, entry).catch(() => undefined);
}

export function deleteLyricsEntryFromDisk(key: string): void {
  const bridge = typeof window !== 'undefined' ? window.foreverMusic : undefined;
  if (!bridge?.cache?.lyricsDelete) return;
  void bridge.cache.lyricsDelete(key).catch(() => undefined);
}

export async function clearLyricsDiskCache(): Promise<void> {
  const bridge = typeof window !== 'undefined' ? window.foreverMusic : undefined;
  if (!bridge?.cache?.lyricsClear) return;
  try {
    await bridge.cache.lyricsClear();
  } catch {
    // ignore
  }
}

export interface DownloadSongResult {
  ok: boolean;
  path?: string;
  error?: string;
}

function sanitizeFileNamePart(input: string): string {
  return input.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim();
}

export function buildDownloadFileName(song: Song, url?: string): string {
  const ext = url && /\.flac(?:[?#]|$)/i.test(url) ? 'flac' : 'mp3';
  const artists = song.artists.map((artist) => artist.name).join('、') || '未知歌手';
  const name = sanitizeFileNamePart(song.name) || '未命名歌曲';
  return `${sanitizeFileNamePart(artists)} - ${name}.${ext}`;
}

/**
 * 下载歌曲到本地：
 * - Electron：解析播放地址后，由主进程下载并以安全文件名保存到系统「下载/ForeverMusic」目录；
 * - 浏览器预览：解析播放地址后用 fetch + <a download> 触发浏览器下载。
 */
export async function downloadSongToDisk(song: Song): Promise<DownloadSongResult> {
  try {
    const adapter = getMusicAdapter();
    const url = await adapter.getStreamUrl(song.id, getSettings().downloadQuality);
    const fileName = buildDownloadFileName(song, url);
    const bridge = typeof window !== 'undefined' ? window.foreverMusic : undefined;
    if (bridge?.downloads?.save) {
      return await bridge.downloads.save({ url, fileName });
    }
    const response = await fetch(url);
    if (!response.ok) {
      return { ok: false, error: `下载失败（HTTP ${response.status}）` };
    }
    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = fileName;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);
    return { ok: true, path: `浏览器下载：${fileName}` };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : '歌曲下载失败',
    };
  }
}
