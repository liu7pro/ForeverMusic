import {
  DEFAULT_NETEASE_QUALITY,
  NETEASE_LEVEL_BY_QUALITY,
  NeteaseAdapter,
  type NeteaseQuality,
} from '../netease/neteaseAdapter';
import type { ArtistHit, HomeData, Playlist, SearchResult, Song } from '../types';
import {
  SOURCE_QUALITIES,
  type MusicSourceProvider,
  type SourceCapabilities,
  type SourceProbeResult,
  type SourceQuality,
  type SourceSearchOptions,
  type SourceStreamOptions,
  type SourceStreamResult,
} from './types';

const NETEASE_SOURCE_LABEL = '网易云音乐';
const NETEASE_FALLBACK_LABEL = '网易云音乐 · 演示回退';

/**
 * 网易云真实音源 provider：把现有的 NeteaseAdapter 适配到统一 provider 契约。
 * 接口路径 / 参数 / 降级链继续由 NeteaseAdapter 实现，这里只负责多源元数据、来源标注与探测。
 */
export class NeteaseSourceProvider implements MusicSourceProvider {
  readonly id = 'netease';
  readonly platform = 'netease' as const;
  readonly label = '网易云音乐（API Enhanced）';
  readonly priority = 100;
  readonly simulated = false;
  readonly capabilities: SourceCapabilities = {
    search: true,
    songDetail: true,
    playlist: true,
    home: true,
    stream: true,
    lyrics: true,
    auth: true,
    wordLyrics: true,
    translation: true,
    romaji: true,
    lossless: true,
    hiRes: true,
  };
  readonly qualityMap = NETEASE_LEVEL_BY_QUALITY;
  readonly qualityNote =
    '已对齐 SPlayer-Next 音质映射：lq→standard、sq→higher、hq→exhigh、lossless→lossless、hi-res→hires；默认 hq';
  readonly adapter: NeteaseAdapter;

  constructor(apiBase: string) {
    this.adapter = new NeteaseAdapter(apiBase, DEFAULT_NETEASE_QUALITY);
  }

  get auth() {
    return this.adapter.auth;
  }

  get hotSearches(): readonly string[] {
    return this.adapter.hotSearches;
  }

  get demoFallbackActive(): boolean {
    return this.adapter.demoFallbackActive;
  }

  canResolveId(songId: string): boolean {
    return this.adapter.canResolveId(songId);
  }

  /** 真实源已自动回退内置演示数据时，把结果明确标记为演示回退，避免误标为真实平台内容 */
  private tagMeta() {
    const fallback = this.adapter.demoFallbackActive;
    return {
      source: 'netease' as const,
      sourceLabel: fallback ? NETEASE_FALLBACK_LABEL : NETEASE_SOURCE_LABEL,
      simulated: fallback,
    };
  }

  private tagSong(song: Song): Song {
    return { ...song, ...this.tagMeta() };
  }

  private tagPlaylist(playlist: Playlist): Playlist {
    return { ...playlist, ...this.tagMeta() };
  }

  private tagArtist<T extends ArtistHit>(artist: T): T {
    return { ...artist, ...this.tagMeta() };
  }

  async probe(_signal?: AbortSignal): Promise<SourceProbeResult> {
    const result = await this.adapter.probeAvailability();
    const fallback = this.adapter.demoFallbackActive || Boolean(result.viaFallback);
    return {
      providerId: this.id,
      platform: this.platform,
      label: this.label,
      ok: result.ok && !fallback,
      simulated: false,
      status: result.ok && !fallback ? 'available' : fallback ? 'degraded' : 'unavailable',
      latencyMs: result.latencyMs,
      checkedAt: Date.now(),
      ...(result.message ? { message: result.message } : {}),
      ...(fallback && this.adapter.getFallbackReason()
        ? { message: `已回退内置演示数据：${this.adapter.getFallbackReason()}` }
        : {}),
      capabilities: { ...this.capabilities },
    };
  }

  async search(query: string, _options?: SourceSearchOptions): Promise<SearchResult> {
    const result = await this.adapter.search(query);
    const songs = result.songs.map((song) => this.tagSong(song));
    const playlists = result.playlists.map((playlist) => this.tagPlaylist(playlist));
    const artists = result.artists.map((artist) => this.tagArtist(artist));
    return { query: result.query, songs, playlists, artists };
  }

  async getSong(songId: string, _signal?: AbortSignal): Promise<Song | null> {
    const song = await this.adapter.getSongById(songId);
    return song ? this.tagSong(song) : null;
  }

  async getSongs(ids: string[], _signal?: AbortSignal): Promise<Song[]> {
    const songs = await this.adapter.getSongsByIds(ids);
    return songs.map((song) => this.tagSong(song));
  }

  async getStreamUrl(songId: string, options?: SourceStreamOptions): Promise<SourceStreamResult> {
    const requested: SourceQuality =
      options?.quality && SOURCE_QUALITIES.includes(options.quality) ? options.quality : 'hq';
    const url = await this.adapter.getStreamUrl(songId, requested as NeteaseQuality);
    const meta = this.adapter.getLastStreamMeta();
    const report = this.adapter.getLastStreamReport();
    return {
      url,
      quality: meta?.quality ?? requested,
      isTrial: meta?.isTrial ?? false,
      ...(meta?.refreshAt !== undefined ? { refreshAt: meta.refreshAt } : {}),
      providerId: this.id,
      platform: this.platform,
      simulated: false,
      degraded: Boolean(report?.degraded),
      ...(report ? { report } : {}),
      meta: {
        requestedQuality: requested,
        level: this.qualityMap[requested],
        qualityNote: this.qualityNote,
      },
    };
  }

  getLyricProviders(songId?: string) {
    if (songId && !this.adapter.canResolveId(songId)) return [];
    return this.adapter.getLyricProviders();
  }

  async getHome(): Promise<HomeData> {
    const home = await this.adapter.getHome();
    return {
      ...home,
      recommendedPlaylists: home.recommendedPlaylists.map((playlist) => this.tagPlaylist(playlist)),
      newSongs: home.newSongs.map((song) => this.tagSong(song)),
    };
  }

  async getPlaylist(playlistId: string): Promise<Playlist | null> {
    const playlist = await this.adapter.getPlaylist(playlistId);
    return playlist ? this.tagPlaylist(playlist) : null;
  }

  async getAllSongs(): Promise<Song[]> {
    const songs = await this.adapter.getAllSongs();
    return songs.map((song) => this.tagSong(song));
  }

  getLastStreamReport() {
    return this.adapter.getLastStreamReport();
  }
}
