import type { LyricsProvider } from '@shared/lyrics';

export interface Artist {
  id: string;
  name: string;
  alias?: string;
  description?: string;
  tags?: string[];
}

export interface Album {
  id: string;
  name: string;
  cover: string;
  artistId?: string;
  year?: number;
}

export interface Song {
  id: string;
  name: string;
  artists: Artist[];
  album: Album;
  /** 毫秒 */
  duration: number;
  cover: string;
  tags: string[];
  popularity: number;
}

export interface Playlist {
  id: string;
  name: string;
  cover: string;
  description: string;
  creator: { id: string; name: string };
  tags: string[];
  playCount: number;
  songIds: string[];
  subtitle?: string;
}

export interface Banner {
  id: string;
  eyebrow: string;
  title: string;
  description: string;
  playlistId: string;
  coverIds: string[];
  tags: string[];
}

export interface HomeData {
  banners: Banner[];
  dailyPlaylistId: string;
  recommendedPlaylists: Playlist[];
  newSongs: Song[];
  genres: string[];
}

export interface ArtistHit extends Artist {
  songCount: number;
}

export interface SearchResult {
  query: string;
  songs: Song[];
  playlists: Playlist[];
  artists: ArtistHit[];
}

/**
 * 数据层统一接口：UI 只依赖该接口，不依赖 mock 或任何具体音源。
 * 切换真实接口时只需提供新的实现并替换适配器工厂的返回值。
 */
export interface MusicAdapter {
  readonly id: string;
  readonly label: string;
  readonly isDemo: boolean;
  /** 搜索页展示的热门搜索词，由数据源提供 */
  readonly hotSearches: readonly string[];
  getHome(): Promise<HomeData>;
  search(query: string): Promise<SearchResult>;
  getPlaylist(id: string): Promise<Playlist | null>;
  getSongById(id: string): Promise<Song | null>;
  getSongsByIds(ids: string[]): Promise<Song[]>;
  getAllSongs(): Promise<Song[]>;
  /** 按优先级返回歌词数据源（主接口在前，降级接口在后） */
  getLyricProviders(): LyricsProvider[];
  /** 返回可直接交给 HTMLAudioElement 的音频地址 */
  getStreamUrl(songId: string): Promise<string>;
}
