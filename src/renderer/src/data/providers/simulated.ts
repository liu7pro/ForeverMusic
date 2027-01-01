import type { LyricsProvider } from '@shared/lyrics';
import { LyricsFetchError } from '@shared/lyrics';
import { MockMusicAdapter } from '../mock/mockAdapter';
import type { Artist, ArtistHit, Playlist, SearchResult, Song } from '../types';
import {
  SOURCE_QUALITIES,
  type MusicSourceProvider,
  type PlatformId,
  type ProbeStatus,
  type SourceCapabilities,
  type SourceProbeResult,
  type SourceQuality,
  type SourceSearchOptions,
  type SourceStreamOptions,
  type SourceStreamResult,
} from './types';

export interface SimulatedProviderConfig {
  platform: Extract<PlatformId, 'qq' | 'kugou'>;
  label: string;
  /** 展示名，例如「QQ 音乐（模拟源）」 */
  sourceLabel: string;
  id: string;
  priority: number;
  /** 新版 / 旧版歌词源的优先级，必须在网易云旧版与演示兜底之间 */
  lyricPriorities: [number, number];
}

/**
 * 第三方平台占位 provider：
 * - QQ 音乐 / 酷狗音乐的公开接口缺乏可靠依据，本项目不编造接口路径，也不发起任何网络请求；
 * - 这里只实现可插拔 provider 契约（搜索、歌曲详情、播放地址、歌词、音质映射、可用性探测与降级），
 *   内容由内置演示曲库映射到带平台前缀的 ID（如 qq-s-001），所有结果显式标注 simulated=true；
 * - 接入真实接口时只需替换本类实现，界面上已有的多源聚合、音质降级、歌词多源与来源徽标无需改动。
 */
export class SimulatedPlatformProvider implements MusicSourceProvider {
  readonly id: string;
  readonly platform: Extract<PlatformId, 'qq' | 'kugou'>;
  readonly label: string;
  readonly sourceLabel: string;
  readonly priority: number;
  readonly simulated = true;
  readonly capabilities: SourceCapabilities = {
    search: true,
    songDetail: true,
    playlist: true,
    home: false,
    stream: true,
    lyrics: true,
    auth: false,
    wordLyrics: true,
    translation: true,
    romaji: true,
    lossless: false,
    hiRes: false,
  };
  readonly qualityMap: Record<SourceQuality, string> = {
    lq: 'simulated-lq',
    sq: 'simulated-sq',
    hq: 'simulated-hq',
    lossless: 'simulated-lossless',
    'hi-res': 'simulated-hi-res',
  };
  readonly qualityNote = '模拟源占位：未接入真实平台音质参数，统一回退到内置演示音频，真实映射待官方接口确认后校准';
  readonly hotSearches: readonly string[];
  private readonly demo = new MockMusicAdapter();
  private readonly lyricPriorities: [number, number];
  private readonly idPrefix: string;

  constructor(config: SimulatedProviderConfig) {
    this.id = config.id;
    this.platform = config.platform;
    this.label = config.label;
    this.sourceLabel = config.sourceLabel;
    this.priority = config.priority;
    this.lyricPriorities = config.lyricPriorities;
    this.idPrefix = `${config.platform}-`;
    this.hotSearches = this.demo.hotSearches;
  }

  private toExternalId(baseId: string): string {
    return `${this.idPrefix}${baseId}`;
  }

  private toBaseId(songId: string): string | null {
    if (!songId.startsWith(this.idPrefix)) return null;
    const base = songId.slice(this.idPrefix.length);
    return base.length > 0 ? base : null;
  }

  canResolveId(songId: string): boolean {
    return this.toBaseId(songId) !== null;
  }

  private tagSong(song: Song): Song {
    return {
      ...song,
      id: this.toExternalId(song.id),
      source: this.platform,
      sourceLabel: this.sourceLabel,
      simulated: true,
    };
  }

  private tagPlaylist(playlist: Playlist): Playlist {
    return {
      ...playlist,
      id: this.toExternalId(playlist.id),
      songIds: playlist.songIds.map((id) => this.toExternalId(id)),
      creator: { ...playlist.creator },
      tags: [...playlist.tags],
      source: this.platform,
      sourceLabel: this.sourceLabel,
      simulated: true,
    };
  }

  private tagArtist<T extends Artist>(artist: T): T {
    return {
      ...artist,
      id: this.toExternalId(artist.id),
      source: this.platform,
      sourceLabel: this.sourceLabel,
      simulated: true,
    };
  }

  async probe(_signal?: AbortSignal): Promise<SourceProbeResult> {
    const status: ProbeStatus = 'simulated';
    return {
      providerId: this.id,
      platform: this.platform,
      label: this.label,
      ok: true,
      simulated: this.simulated,
      status,
      latencyMs: 0,
      checkedAt: Date.now(),
      message: '模拟实现：使用内置演示曲库占位，未接入真实平台接口，也不会发起任何真实平台请求',
      capabilities: { ...this.capabilities },
    };
  }

  async search(query: string, options?: SourceSearchOptions): Promise<SearchResult> {
    const result = await this.demo.search(query);
    const songLimit = options?.limit ?? 12;
    const songs = result.songs.slice(0, songLimit).map((song) => this.tagSong(song));
    const playlists = result.playlists.slice(0, 6).map((playlist) => this.tagPlaylist(playlist));
    const artists: ArtistHit[] = result.artists
      .slice(0, 6)
      .map((artist) => this.tagArtist(artist) as ArtistHit);
    return { query: result.query, songs, playlists, artists };
  }

  async getSong(songId: string, _signal?: AbortSignal): Promise<Song | null> {
    const baseId = this.toBaseId(songId);
    if (!baseId) return null;
    const song = await this.demo.getSongById(baseId);
    return song ? this.tagSong(song) : null;
  }

  async getSongs(ids: string[], _signal?: AbortSignal): Promise<Song[]> {
    const pairs = ids
      .map((id) => ({ id, baseId: this.toBaseId(id) }))
      .filter((item): item is { id: string; baseId: string } => Boolean(item.baseId));
    if (!pairs.length) return [];
    const baseSongs = await this.demo.getSongsByIds(pairs.map((item) => item.baseId));
    const byBaseId = new Map(baseSongs.map((song) => [song.id, this.tagSong(song)]));
    return pairs.map((item) => byBaseId.get(item.baseId)).filter((song): song is Song => Boolean(song));
  }

  async getStreamUrl(songId: string, options?: SourceStreamOptions): Promise<SourceStreamResult> {
    const baseId = this.toBaseId(songId);
    if (!baseId) {
      throw new Error(`${this.label} 不包含歌曲 ${songId}`);
    }
    const url = await this.demo.getStreamUrl(baseId);
    const requested = options?.quality && SOURCE_QUALITIES.includes(options.quality) ? options.quality : 'hq';
    return {
      url,
      quality: requested,
      isTrial: false,
      providerId: this.id,
      platform: this.platform,
      simulated: true,
      degraded: false,
      meta: {
        qualityLevel: this.qualityMap[requested],
        qualityNote: this.qualityNote,
        simulated: true,
      },
    };
  }

  getLyricProviders(songId?: string): LyricsProvider[] {
    if (songId && !this.canResolveId(songId)) return [];
    const prefix = this.idPrefix;
    return this.demo.getLyricProviders().map((provider, index) => ({
      id: `${this.platform}-${provider.id.replace(/^mock-/, '')}`,
      label: `${this.label} · ${provider.label}`,
      priority: this.lyricPriorities[index] ?? Math.max(1, this.lyricPriorities[0] - index * 10),
      kind: 'simulated',
      timeoutMs: provider.timeoutMs,
      capabilities: provider.capabilities ? { ...provider.capabilities } : undefined,
      fetch: async (targetSongId, signal, context) => {
        if (!targetSongId.startsWith(prefix)) {
          // 非本平台歌曲立即返回不可重试 404，避免多源歌词降级链产生不必要的等待
          throw new LyricsFetchError('UPSTREAM', `${this.label} 不包含该歌曲的歌词`, false, 404);
        }
        const baseId = targetSongId.slice(prefix.length);
        return provider.fetch(baseId, signal, context);
      },
    }));
  }

  async getPlaylist(playlistId: string): Promise<Playlist | null> {
    const baseId = this.toBaseId(playlistId);
    if (!baseId) return null;
    const playlist = await this.demo.getPlaylist(baseId);
    return playlist ? this.tagPlaylist(playlist) : null;
  }

  async getAllSongs(): Promise<Song[]> {
    const songs = await this.demo.getAllSongs();
    return songs.map((song) => this.tagSong(song));
  }
}

/** 内置的第三方占位 provider 配置（未接入真实接口，不包含任何真实平台请求路径） */
export function createSimulatedProviders(): SimulatedPlatformProvider[] {
  return [
    new SimulatedPlatformProvider({
      platform: 'qq',
      id: 'qq-sim',
      label: 'QQ 音乐（模拟源）',
      sourceLabel: 'QQ 音乐 · 模拟源',
      priority: 60,
      lyricPriorities: [52, 42],
    }),
    new SimulatedPlatformProvider({
      platform: 'kugou',
      id: 'kugou-sim',
      label: '酷狗音乐（模拟源）',
      sourceLabel: '酷狗音乐 · 模拟源',
      priority: 50,
      lyricPriorities: [48, 38],
    }),
  ];
}
