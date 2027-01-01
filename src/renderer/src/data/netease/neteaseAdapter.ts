import type { LyricsProvider, RawLyricPayload } from '@shared/lyrics';
import type { Artist, ArtistHit, HomeData, MusicAdapter, Playlist, SearchResult, Song } from '../types';
import { requestJson } from './http';

interface RawArtist {
  id?: number | string;
  name?: string;
  alias?: string[] | string;
  briefDesc?: string;
  description?: string;
  picUrl?: string;
}

interface RawAlbum {
  id?: number | string;
  name?: string;
  picUrl?: string;
  publishTime?: number;
}

interface RawSong {
  id?: number | string;
  name?: string;
  ar?: RawArtist[];
  artists?: RawArtist[];
  al?: RawAlbum;
  album?: RawAlbum;
  dt?: number;
  duration?: number;
  picUrl?: string;
  pop?: number;
}

interface RawPlaylist {
  id?: number | string;
  name?: string;
  coverImgUrl?: string;
  picUrl?: string;
  description?: string;
  copywriter?: string;
  tags?: string[];
  creator?: { userId?: number | string; id?: number | string; nickname?: string; avatarUrl?: string };
  playCount?: number;
  playcount?: number;
  trackCount?: number;
  tracks?: RawSong[];
}

interface RawSearchResult {
  result?: {
    songs?: RawSong[];
    playlists?: RawPlaylist[];
    artists?: RawArtist[];
  };
  code?: number;
}

interface RawDetailResult {
  playlist?: RawPlaylist;
  songs?: RawSong[];
  data?: Array<{ url?: string | null }>;
  result?: RawPlaylist[] | Array<{ song?: RawSong; id?: number; name?: string; picUrl?: string }>;
}

const DEFAULT_GENRES = ['民谣', '流行', '独立', '电子', 'R&B', '日系', '英文'];

function toHttps(url: string | undefined): string {
  if (!url) return '';
  return url.startsWith('http://') ? `https://${url.slice(7)}` : url;
}

function mapArtist(raw: RawArtist): Artist {
  const alias = Array.isArray(raw.alias) ? raw.alias.join(' / ') : raw.alias;
  return {
    id: String(raw.id ?? ''),
    name: raw.name ?? '未知歌手',
    alias: alias || undefined,
    description: raw.description ?? raw.briefDesc,
  };
}

function mapSong(raw: RawSong): Song | null {
  if (raw.id === undefined || raw.id === null) return null;
  const artistsRaw = raw.ar ?? raw.artists ?? [];
  const albumRaw = raw.al ?? raw.album ?? {};
  const cover = toHttps(albumRaw.picUrl ?? raw.picUrl ?? '');
  const album = {
    id: String(albumRaw.id ?? ''),
    name: albumRaw.name ?? '未知专辑',
    cover,
  };
  return {
    id: String(raw.id),
    name: raw.name ?? '未知歌曲',
    artists: artistsRaw.length ? artistsRaw.map(mapArtist) : [{ id: '0', name: '未知歌手' }],
    album,
    duration: Number(raw.dt ?? raw.duration ?? 0),
    cover,
    tags: [],
    popularity: Number(raw.pop ?? 0),
  };
}

function mapPlaylist(raw: RawPlaylist): Playlist {
  const tracks = (raw.tracks ?? []).map(mapSong).filter((song): song is Song => Boolean(song));
  const creatorId = raw.creator?.userId ?? raw.creator?.id ?? '0';
  return {
    id: String(raw.id ?? ''),
    name: raw.name ?? '未命名歌单',
    cover: toHttps(raw.coverImgUrl ?? raw.picUrl ?? ''),
    description: raw.description ?? raw.copywriter ?? '',
    creator: { id: String(creatorId), name: raw.creator?.nickname ?? '网易云音乐' },
    tags: Array.isArray(raw.tags) ? raw.tags : [],
    playCount: Number(raw.playCount ?? raw.playcount ?? 0),
    songIds: tracks.map((song) => song.id),
  };
}

/**
 * 网易云接口适配器（基于 NeteaseCloudMusicApiEnhanced 风格端点）：
 *   /cloudsearch、/song/detail、/playlist/detail、/song/url/v1、/lyric/new、/lyric 等
 * 需在设置中配置自建 API 服务地址（默认 http://127.0.0.1:3000）。
 */
export class NeteaseAdapter implements MusicAdapter {
  readonly id = 'netease';
  readonly label = '网易云 API Enhanced';
  readonly isDemo = false;
  readonly hotSearches = ['每日推荐', '华语', '民谣', '轻音乐', 'City Pop', '夜晚', '原声带', '现场']; 

  private readonly base: string;
  private readonly songCache = new Map<string, Song>();
  private readonly playlistCache = new Map<string, Playlist>();

  constructor(base: string) {
    this.base = base.replace(/\/+$/, '');
  }

  private cacheSong(song: Song | null): Song | null {
    if (!song) return null;
    this.songCache.set(song.id, song);
    return song;
  }

  async getHome(): Promise<HomeData> {
    const [personalized, newsong] = await Promise.all([
      requestJson<RawDetailResult>(this.base, '/personalized?limit=8'),
      requestJson<RawDetailResult>(this.base, '/personalized/newsong?limit=12').catch(() => ({}) as RawDetailResult),
    ]);
    const playlists = (Array.isArray(personalized.result) ? personalized.result : [])
      .filter((item): item is RawPlaylist => Boolean(item && typeof item === 'object' && 'coverImgUrl' in item))
      .map(mapPlaylist);
    if (!playlists.length) {
      throw new Error('推荐接口未返回歌单，请确认 API 服务已启动并已登录。');
    }
    playlists.forEach((playlist) => this.playlistCache.set(playlist.id, playlist));

    const newsongsRaw = Array.isArray(newsong.result) ? newsong.result : [];
    const newSongs: Song[] = [];
    for (const item of newsongsRaw as Array<{ song?: RawSong; id?: number; name?: string; picUrl?: string }>) {
      const mapped = this.cacheSong(mapSong(item.song ?? (item as RawSong)));
      if (mapped) newSongs.push(mapped);
    }
    const daily = playlists[0];
    return {
      banners: [
        {
          id: `bn-${daily.id}`,
          eyebrow: 'DAILY MIX · 为你而选',
          title: '沿着晚风，走一段慢路',
          description: daily.description || '来自网易云音乐的每日推荐，陪你从黄昏听到夜色深处。',
          playlistId: daily.id,
          coverIds: newSongs.slice(0, 2).map((song) => song.id),
          tags: daily.tags.slice(0, 3),
        },
      ],
      dailyPlaylistId: daily.id,
      recommendedPlaylists: playlists.slice(0, 4),
      newSongs: newSongs.slice(0, 5),
      genres: DEFAULT_GENRES,
    };
  }

  async search(query: string): Promise<SearchResult> {
    if (!query.trim()) return { query, songs: [], playlists: [], artists: [] };
    const path = `/cloudsearch?keywords=${encodeURIComponent(query)}&type=1018&limit=30`;
    let data = await requestJson<RawSearchResult>(this.base, path);
    if (!data.result) {
      data = await requestJson<RawSearchResult>(
        this.base,
        `/search?keywords=${encodeURIComponent(query)}&type=1018&limit=30`,
      );
    }
    const result = data.result ?? {};
    const songs = (result.songs ?? []).map((raw) => this.cacheSong(mapSong(raw))).filter((s): s is Song => Boolean(s));
    const playlists = (result.playlists ?? []).map(mapPlaylist);
    playlists.forEach((playlist) => this.playlistCache.set(playlist.id, playlist));
    const artists: ArtistHit[] = (result.artists ?? []).map((raw) => {
      const mapped = mapArtist(raw);
      const own = songs.filter((song) => song.artists.some((a) => a.id === mapped.id));
      return { ...mapped, songCount: own.length || 1 };
    });
    return { query, songs, playlists, artists };
  }

  async getPlaylist(id: string): Promise<Playlist | null> {
    const detail = await requestJson<RawDetailResult>(
      this.base,
      `/playlist/detail?id=${encodeURIComponent(id)}`,
    );
    const raw = detail.playlist;
    if (!raw) return null;
    let tracks = raw.tracks ?? [];
    if (Number(raw.trackCount ?? tracks.length) > tracks.length) {
      try {
        const all = await requestJson<RawDetailResult>(
          this.base,
          `/playlist/track/all?id=${encodeURIComponent(id)}&limit=200`,
        );
        if (all.songs?.length) tracks = all.songs;
      } catch {
        // 保留 detail 中已有的曲目
      }
    }
    const songs = tracks.map((track) => this.cacheSong(mapSong(track))).filter((s): s is Song => Boolean(s));
    const playlist: Playlist = {
      ...mapPlaylist({ ...raw, tracks }),
      songIds: songs.map((song) => song.id),
    };
    this.playlistCache.set(playlist.id, playlist);
    return playlist;
  }

  async getSongById(id: string): Promise<Song | null> {
    const songs = await this.getSongsByIds([id]);
    return songs[0] ?? null;
  }

  async getSongsByIds(ids: string[]): Promise<Song[]> {
    const missing = [...new Set(ids.filter((id) => !this.songCache.has(id)))];
    if (missing.length) {
      const data = await requestJson<RawDetailResult>(
        this.base,
        `/song/detail?ids=${encodeURIComponent(missing.join(','))}`,
      );
      (data.songs ?? []).forEach((raw) => this.cacheSong(mapSong(raw)));
    }
    return ids.map((id) => this.songCache.get(id)).filter((song): song is Song => Boolean(song));
  }

  async getAllSongs(): Promise<Song[]> {
    try {
      const data = await requestJson<{ data?: RawSong[] }>(this.base, '/top/song?type=0');
      const songs = (data.data ?? []).map((raw) => this.cacheSong(mapSong(raw))).filter((s): s is Song => Boolean(s));
      if (songs.length) return songs.slice(0, 120);
    } catch {
      // 降级为已缓存的歌曲
    }
    return [...this.songCache.values()];
  }

  async getStreamUrl(songId: string): Promise<string> {
    const attempts = [
      `/song/url/v1?id=${encodeURIComponent(songId)}&level=standard`,
      `/song/url?id=${encodeURIComponent(songId)}`,
    ];
    for (const path of attempts) {
      try {
        const data = await requestJson<RawDetailResult>(this.base, path);
        const url = data.data?.[0]?.url;
        if (url) return toHttps(url);
      } catch {
        // 尝试下一个接口
      }
    }
    throw new Error('无法获取播放地址，可能需要登录或该歌曲暂无版权。');
  }

  getLyricProviders(): LyricsProvider[] {
    const build = (id: string, label: string, path: string): LyricsProvider => ({
      id,
      label,
      fetch: async (songId, signal) => {
        return requestJson<RawLyricPayload>(
          this.base,
          `${path}?id=${encodeURIComponent(songId)}`,
          signal,
        );
      },
    });
    return [
      build('netease-new', '新版歌词接口', '/lyric/new'),
      build('netease-legacy', '旧版歌词接口', '/lyric'),
    ];
  }
}
