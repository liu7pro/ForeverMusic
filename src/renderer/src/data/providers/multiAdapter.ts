import type { LyricsProvider } from '@shared/lyrics';
import { sortByPriority, type SourceAttemptLog, type SourceChainResult, type SourceReport } from '@shared/sources/chain';
import { MockMusicAdapter } from '../mock/mockAdapter';
import type {
  ArtistHit,
  HomeData,
  MusicAdapter,
  MusicAuthAdapter,
  Playlist,
  SearchResult,
  Song,
} from '../types';
import { NeteaseSourceProvider } from './neteaseProvider';
import { ProviderRegistry, type ProviderProbeSummary } from './registry';
import { createSimulatedProviders } from './simulated';
import {
  SOURCE_QUALITIES,
  type MusicSourceProvider,
  type SourceQuality,
  type SourceStreamResult,
} from './types';

export interface ProviderSearchReport {
  providerId: string;
  label: string;
  simulated: boolean;
  ok: boolean;
  durationMs: number;
  songs: number;
  playlists: number;
  artists: number;
  error?: string;
}

export interface MultiSourceAdapterOptions {
  providers: MusicSourceProvider[];
  /** 浏览类接口（首页 / 歌单 / 收藏等）的主源，默认取 priority 最高的 provider */
  primary?: MusicSourceProvider;
  registry?: ProviderRegistry;
  demo?: MockMusicAdapter;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) return promise;
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error(`${label} 请求超时（${Math.round(timeoutMs)} ms）`));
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

function toSourceQuality(quality?: string): SourceQuality {
  return quality && (SOURCE_QUALITIES as readonly string[]).includes(quality) ? (quality as SourceQuality) : 'hq';
}

/**
 * 多平台音源聚合适配器（Material You 版 SPlayer-Next 的 provider 编排层）：
 * - 搜索：并发请求所有已注册 provider，按优先级合并并标注来源；单个 provider 失败不影响其他源；
 * - 歌曲详情 / 播放地址：按歌曲 ID 前缀与 canResolveId 精确路由，只在目标 provider 失败时按优先级降级；
 * - 首页 / 歌单等浏览接口代理给主源（网易云真实接口，失败时其内部自动回退内置演示数据）；
 * - 歌词：按歌曲来源裁剪 provider，再按 priority 汇总多版本来源（供歌词服务做版本校验与自动平移）；
 * - 诊断：提供逐源探测 probeProviders()、最近一次搜索与音源解析报告。
 */
export class MultiSourceAdapter implements MusicAdapter {
  readonly id = 'multi';
  readonly label = '多源聚合（网易云 + QQ/酷狗模拟）';
  readonly isDemo = false;
  readonly supportsMultiVersionLyrics = true;
  readonly registry: ProviderRegistry;
  private readonly primaryProvider?: MusicSourceProvider;
  private readonly fallbackDemo = new MockMusicAdapter();
  private lastStreamReport: SourceChainResult<string> | null = null;
  private lastStreamResult: SourceStreamResult | null = null;
  private lastSearchReport: ProviderSearchReport[] = [];

  constructor(options: MultiSourceAdapterOptions) {
    this.registry = options.registry ?? new ProviderRegistry();
    for (const provider of options.providers) this.registry.register(provider);
    this.primaryProvider = options.primary ?? this.registry.list()[0];
    if (options.demo) this.fallbackDemo = options.demo;
  }

  get providers(): MusicSourceProvider[] {
    return this.registry.list();
  }

  get auth(): MusicAuthAdapter | undefined {
    return this.primaryProvider?.auth;
  }

  get demoFallbackActive(): boolean {
    return Boolean(this.primaryProvider?.demoFallbackActive);
  }

  get hotSearches(): readonly string[] {
    return this.primaryProvider?.hotSearches ?? this.fallbackDemo.hotSearches;
  }

  getLastStreamReport(): SourceChainResult<string> | null {
    return this.lastStreamReport;
  }

  getLastStreamInfo(): SourceStreamResult | null {
    return this.lastStreamResult;
  }

  getLastSearchReport(): ProviderSearchReport[] {
    return [...this.lastSearchReport];
  }

  probeProviders(): Promise<ProviderProbeSummary> {
    return this.registry.probeAll();
  }

  private tagSong(song: Song, provider: MusicSourceProvider): Song {
    if (song.sourceLabel) return song;
    return {
      ...song,
      source: provider.platform,
      sourceLabel: provider.simulated ? provider.label : provider.label,
      simulated: provider.simulated,
    };
  }

  private tagPlaylist(playlist: Playlist, provider: MusicSourceProvider): Playlist {
    if (playlist.sourceLabel) return playlist;
    return {
      ...playlist,
      source: provider.platform,
      sourceLabel: provider.label,
      simulated: provider.simulated,
    };
  }

  private tagArtist(artist: ArtistHit, provider: MusicSourceProvider): ArtistHit {
    if (artist.sourceLabel) return artist;
    return {
      ...artist,
      source: provider.platform,
      sourceLabel: provider.label,
      simulated: provider.simulated,
    };
  }

  // ---------------------------------------------------------------------------
  // 浏览类：代理主源，失败时使用内置演示数据兜底
  // ---------------------------------------------------------------------------
  async getHome(): Promise<HomeData> {
    if (this.primaryProvider?.getHome) {
      try {
        return await this.primaryProvider.getHome();
      } catch {
        // 落到内置演示数据
      }
    }
    return this.fallbackDemo.getHome();
  }

  async getPlaylist(id: string): Promise<Playlist | null> {
    const ordered = sortByPriority(this.registry.list());
    const preferred = ordered.filter((provider) => {
      try {
        return provider.canResolveId(id);
      } catch {
        return false;
      }
    });
    for (const provider of preferred) {
      if (!provider.getPlaylist) continue;
      try {
        const playlist = await provider.getPlaylist(id);
        if (playlist) return playlist;
      } catch {
        // 尝试下一个 provider
      }
    }
    if (this.primaryProvider?.getPlaylist && this.primaryProvider.canResolveId(id)) {
      try {
        const playlist = await this.primaryProvider.getPlaylist(id);
        if (playlist) return playlist;
      } catch {
        // fall through
      }
    }
    return this.fallbackDemo.getPlaylist(id);
  }

  async getAllSongs(): Promise<Song[]> {
    const ordered = sortByPriority(this.registry.list());
    const merged: Song[] = [];
    const seen = new Set<string>();
    const results = await Promise.all(
      ordered.map(async (provider) => {
        if (!provider.getAllSongs) return [];
        try {
          const songs = await withTimeout(provider.getAllSongs(), 8000, provider.label);
          return songs.map((song) => this.tagSong(song, provider));
        } catch {
          return [];
        }
      }),
    );
    for (const list of results) {
      for (const song of list) {
        if (seen.has(song.id)) continue;
        seen.add(song.id);
        merged.push(song);
      }
    }
    if (merged.length) return merged;
    return this.fallbackDemo.getAllSongs();
  }

  async getSongById(id: string): Promise<Song | null> {
    const songs = await this.getSongsByIds([id]);
    return songs[0] ?? null;
  }

  async getSongsByIds(ids: string[]): Promise<Song[]> {
    const ordered = sortByPriority(this.registry.list());
    const resolved = new Map<string, Song>();
    const groups = new Map<MusicSourceProvider, string[]>();
    const unresolved: string[] = [];

    for (const id of ids) {
      const owner = ordered.find((provider) => {
        try {
          return provider.canResolveId(id);
        } catch {
          return false;
        }
      });
      if (owner) {
        const list = groups.get(owner) ?? [];
        list.push(id);
        groups.set(owner, list);
      } else if (this.primaryProvider) {
        const list = groups.get(this.primaryProvider) ?? [];
        list.push(id);
        groups.set(this.primaryProvider, list);
      } else {
        unresolved.push(id);
      }
    }

    await Promise.all(
      [...groups.entries()].map(async ([provider, groupIds]) => {
        try {
          const songs = await withTimeout(provider.getSongs(groupIds), 8000, provider.label);
          for (const song of songs) {
            if (groupIds.includes(song.id)) resolved.set(song.id, this.tagSong(song, provider));
          }
        } catch {
          // 单个 provider 失败时尝试内置演示兜底
        }
      }),
    );

    const missing = ids.filter((id) => !resolved.has(id));
    if (missing.length) {
      try {
        const demo = await this.fallbackDemo.getSongsByIds(missing);
        for (const song of demo) resolved.set(song.id, song);
      } catch {
        // ignore
      }
    }
    return ids.map((id) => resolved.get(id)).filter((song): song is Song => Boolean(song));
  }

  // ---------------------------------------------------------------------------
  // 多源搜索：并发聚合、来源标注、失败隔离
  // ---------------------------------------------------------------------------
  async search(query: string): Promise<SearchResult> {
    if (!query.trim()) return { query, songs: [], playlists: [], artists: [] };
    const ordered = sortByPriority(this.registry.list());
    const reports: ProviderSearchReport[] = new Array(ordered.length);
    const settled = await Promise.all(
      ordered.map(async (provider, index) => {
        const startedAt = Date.now();
        try {
          const result = await withTimeout(provider.search(query), 8000, provider.label);
          const songs = result.songs.map((song) => this.tagSong(song, provider));
          const playlists = result.playlists.map((playlist) => this.tagPlaylist(playlist, provider));
          const artists = result.artists.map((artist) => this.tagArtist(artist, provider));
          reports[index] = {
            providerId: provider.id,
            label: provider.label,
            simulated: provider.simulated,
            ok: true,
            durationMs: Math.max(0, Date.now() - startedAt),
            songs: songs.length,
            playlists: playlists.length,
            artists: artists.length,
          };
          return { songs, playlists, artists };
        } catch (error) {
          reports[index] = {
            providerId: provider.id,
            label: provider.label,
            simulated: provider.simulated,
            ok: false,
            durationMs: Math.max(0, Date.now() - startedAt),
            songs: 0,
            playlists: 0,
            artists: 0,
            error: error instanceof Error ? error.message : '搜索失败',
          };
          return null;
        }
      }),
    );

    const allFailed = settled.every((item) => item === null);
    if (allFailed) {
      const demo = await this.fallbackDemo.search(query);
      this.lastSearchReport = [
        ...reports,
        {
          providerId: 'demo-fallback',
          label: '内置演示数据',
          simulated: true,
          ok: true,
          durationMs: 0,
          songs: demo.songs.length,
          playlists: demo.playlists.length,
          artists: demo.artists.length,
        },
      ];
      return {
        query: demo.query,
        songs: demo.songs.map((song) => ({
          ...song,
          source: 'mock',
          sourceLabel: '内置演示数据',
          simulated: true,
        })),
        playlists: demo.playlists,
        artists: demo.artists,
      };
    }

    const songs: Song[] = [];
    const playlists: Playlist[] = [];
    const artists: ArtistHit[] = [];
    const seenSongs = new Set<string>();
    const seenPlaylists = new Set<string>();
    const seenArtists = new Set<string>();
    for (const item of settled) {
      if (!item) continue;
      for (const song of item.songs) {
        if (seenSongs.has(song.id)) continue;
        seenSongs.add(song.id);
        songs.push(song);
      }
      for (const playlist of item.playlists) {
        if (seenPlaylists.has(playlist.id)) continue;
        seenPlaylists.add(playlist.id);
        playlists.push(playlist);
      }
      for (const artist of item.artists) {
        if (seenArtists.has(artist.id)) continue;
        seenArtists.add(artist.id);
        artists.push(artist);
      }
    }
    this.lastSearchReport = reports.filter(Boolean);
    return { query, songs, playlists, artists };
  }

  // ---------------------------------------------------------------------------
  // 播放地址：按 provider 路由并依次降级；内置演示曲目最后兜底
  // ---------------------------------------------------------------------------
  async getStreamUrl(songId: string, quality?: string): Promise<string> {
    const targetQuality = toSourceQuality(quality);
    try {
      const resolution = await this.registry.resolveStream(songId, { quality: targetQuality });
      this.lastStreamResult = resolution.result;
      this.lastStreamReport = resolution.report;
      return resolution.result.url;
    } catch (error) {
      const partial = (error as { providerReport?: SourceChainResult<string> }).providerReport;
      // 内置演示歌曲（s-xxx）最后兜底到离线演示音源
      if (this.fallbackDemo.hasSong(songId)) {
        try {
          const url = await this.fallbackDemo.getStreamUrl(songId);
          const fallbackAttempt: SourceAttemptLog = {
            sourceId: 'demo-fallback',
            sourceLabel: '内置演示数据',
            kind: 'demo-fallback',
            priority: 0,
            attempt: 1,
            ok: true,
            durationMs: 0,
          };
          const fallbackSource: SourceReport = {
            sourceId: 'demo-fallback',
            sourceLabel: '内置演示数据',
            kind: 'demo-fallback',
            priority: 0,
            attempted: true,
            hit: true,
            empty: false,
            attempts: 1,
            durationMs: 0,
          };
          const report: SourceChainResult<string> = {
            ok: true,
            value: url,
            sourceId: 'demo-fallback',
            sourceLabel: '内置演示数据',
            degraded: true,
            attempts: [...(partial?.attempts ?? []), fallbackAttempt],
            sources: [...(partial?.sources ?? []), fallbackSource],
            totalMs: partial?.totalMs ?? 0,
          };
          this.lastStreamReport = report;
          this.lastStreamResult = {
            url,
            quality: 'legacy',
            isTrial: false,
            providerId: 'demo-fallback',
            platform: 'mock',
            simulated: true,
            degraded: true,
            report,
          };
          return url;
        } catch {
          // 保留原始错误
        }
      }
      this.lastStreamReport = partial ?? {
        ok: false,
        degraded: false,
        attempts: [],
        sources: [],
        totalMs: 0,
        error: { code: 'UPSTREAM', message: error instanceof Error ? error.message : '播放地址解析失败' },
      };
      this.lastStreamResult = null;
      throw error;
    }
  }

  // ---------------------------------------------------------------------------
  // 歌词：按歌曲来源裁剪 provider，再按优先级汇总（保留多版本候选）
  // ---------------------------------------------------------------------------
  getLyricProviders(songId?: string): LyricsProvider[] {
    const providers = this.registry.getLyricProviders(songId);
    if (providers.length) return providers;
    if (songId) {
      // 未匹配到前缀时退回主源 / 演示源的歌词 provider
      if (this.primaryProvider) {
        const primary = this.primaryProvider.getLyricProviders(songId);
        if (primary.length) return sortByPriority(primary);
      }
      return this.fallbackDemo.getLyricProviders();
    }
    return this.registry.getLyricProviders();
  }
}

/** 构建默认多源聚合配置：网易云真实接口（API Enhanced）+ QQ / 酷狗模拟占位 provider */
export function createMultiSourceAdapter(apiBase: string): MultiSourceAdapter {
  const netease = new NeteaseSourceProvider(apiBase);
  const simulated = createSimulatedProviders();
  const registry = new ProviderRegistry();
  registry.register(netease);
  simulated.forEach((provider) => registry.register(provider));
  return new MultiSourceAdapter({ providers: [], primary: netease, registry });
}

/** 构建用于探测的 provider 列表（不触发首页加载） */
export function createBuiltinProviders(apiBase: string): MusicSourceProvider[] {
  return [new NeteaseSourceProvider(apiBase), ...createSimulatedProviders()];
}
