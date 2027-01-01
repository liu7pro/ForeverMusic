import { LyricsFetchError, type LyricsProvider, type RawLyricPayload } from '@shared/lyrics';
import type { ArtistHit, HomeData, MusicAdapter, Playlist, SearchResult, Song } from '../types';
import { publicAsset } from '@/lib/publicAsset';
import { CATALOG_PLAYLISTS, CATALOG_SONGS, GENRES, HOME_BANNER, HOT_SEARCHES, getCatalogSong } from './catalog';
import { buildRawLyricPayload } from './lyricCodec';
import { LYRIC_SEEDS } from './lyricSeeds';

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function tokenize(query: string): string[] {
  return query
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
}

interface Field {
  text: string;
  weight: number;
}

/** 要求每个查询词都命中至少一个字段；越精确得分越高 */
function scoreFields(fields: Field[], tokens: string[]): number {
  if (!tokens.length) return 0;
  let total = 0;
  for (const token of tokens) {
    let best = 0;
    for (const field of fields) {
      const text = field.text.toLowerCase();
      if (!text.includes(token)) continue;
      let score = field.weight;
      if (text === token) score *= 2.6;
      else if (text.startsWith(token)) score *= 1.5;
      best = Math.max(best, score);
    }
    if (best === 0) return 0;
    total += best;
  }
  return total;
}

function clonePlaylist(playlist: Playlist): Playlist {
  return { ...playlist, creator: { ...playlist.creator }, tags: [...playlist.tags], songIds: [...playlist.songIds] };
}

export class MockMusicAdapter implements MusicAdapter {
  readonly id = 'mock';
  readonly label = '本地演示数据';
  readonly isDemo = true;
  readonly hotSearches = HOT_SEARCHES;

  private readonly songMap = new Map(CATALOG_SONGS.map((song) => [song.id, song]));
  private readonly playlistMap = new Map(CATALOG_PLAYLISTS.map((playlist) => [playlist.id, playlist]));

  /** 是否为内置演示曲目（供真实源不可用时的降级判断） */
  hasSong(id: string): boolean {
    return this.songMap.has(id);
  }

  /** 是否带有内置演示歌词种子 */
  hasLyricSeed(id: string): boolean {
    return Boolean(this.songMap.has(id) && LYRIC_SEEDS[id]);
  }

  async getHome(): Promise<HomeData> {
    await wait(140);
    const recommended = ['pl-folk', 'pl-night', 'pl-commute', 'pl-weekend']
      .map((id) => this.playlistMap.get(id))
      .filter((p): p is Playlist => Boolean(p))
      .map(clonePlaylist);
    const newSongs = ['s-012', 's-020', 's-001', 's-017', 's-013']
      .map((id) => this.songMap.get(id))
      .filter((s): s is Song => Boolean(s));
    return {
      banners: [{ ...HOME_BANNER, coverIds: [...HOME_BANNER.coverIds], tags: [...HOME_BANNER.tags] }],
      dailyPlaylistId: HOME_BANNER.playlistId,
      recommendedPlaylists: recommended,
      newSongs,
      genres: [...GENRES],
    };
  }

  async search(query: string): Promise<SearchResult> {
    await wait(160);
    const tokens = tokenize(query);
    if (!tokens.length) {
      return { query, songs: [], playlists: [], artists: [] };
    }

    const songHits: Array<{ song: Song; score: number }> = [];
    for (const song of CATALOG_SONGS) {
      const fields: Field[] = [
        { text: song.name, weight: 10 },
        ...song.artists.map((artist) => ({ text: artist.name, weight: 7 })),
        { text: song.album.name, weight: 4 },
        ...song.tags.map((tag) => ({ text: tag, weight: 3 })),
      ];
      const score = scoreFields(fields, tokens);
      if (score > 0) songHits.push({ song, score });
    }
    songHits.sort((a, b) => b.score - a.score || b.song.popularity - a.song.popularity);

    const playlistHits: Array<{ playlist: Playlist; score: number }> = [];
    for (const playlist of CATALOG_PLAYLISTS) {
      const fields: Field[] = [
        { text: playlist.name, weight: 10 },
        ...playlist.tags.map((tag) => ({ text: tag, weight: 5 })),
        { text: playlist.description, weight: 3 },
        { text: playlist.creator.name, weight: 3 },
      ];
      const score = scoreFields(fields, tokens);
      if (score > 0) playlistHits.push({ playlist, score });
    }
    playlistHits.sort((a, b) => b.score - a.score || b.playlist.playCount - a.playlist.playCount);

    const artistHits: Array<{ artist: ArtistHit; score: number }> = [];
    const artistIds = new Set<string>();
    for (const song of CATALOG_SONGS) {
      for (const artist of song.artists) artistIds.add(artist.id);
    }
    for (const artistId of artistIds) {
      const songs = CATALOG_SONGS.filter((song) => song.artists.some((a) => a.id === artistId));
      const artist = songs[0].artists.find((a) => a.id === artistId);
      if (!artist) continue;
      const fields: Field[] = [
        { text: artist.name, weight: 10 },
        ...(artist.alias ? [{ text: artist.alias, weight: 8 }] : []),
        ...(artist.tags ?? []).map((tag) => ({ text: tag, weight: 5 })),
        ...(artist.description ? [{ text: artist.description, weight: 2 }] : []),
      ];
      const score = scoreFields(fields, tokens);
      if (score > 0) {
        artistHits.push({
          artist: { ...artist, songCount: songs.length },
          score,
        });
      }
    }
    artistHits.sort((a, b) => b.score - a.score || b.artist.songCount - a.artist.songCount);

    return {
      query,
      songs: songHits.map((hit) => hit.song),
      playlists: playlistHits.map((hit) => clonePlaylist(hit.playlist)),
      artists: artistHits.map((hit) => hit.artist),
    };
  }

  async getPlaylist(id: string): Promise<Playlist | null> {
    await wait(110);
    const playlist = this.playlistMap.get(id);
    return playlist ? clonePlaylist(playlist) : null;
  }

  async getSongById(id: string): Promise<Song | null> {
    await wait(60);
    return this.songMap.get(id) ?? null;
  }

  async getSongsByIds(ids: string[]): Promise<Song[]> {
    await wait(70);
    return ids.map((id) => this.songMap.get(id)).filter((song): song is Song => Boolean(song));
  }

  async getAllSongs(): Promise<Song[]> {
    await wait(90);
    return [...CATALOG_SONGS].sort((a, b) => b.popularity - a.popularity);
  }

  async getStreamUrl(songId: string): Promise<string> {
    if (!this.songMap.has(songId)) {
      throw new Error(`未找到歌曲 ${songId}`);
    }
    return publicAsset(`audio/${songId}.mp3`);
  }

  getLyricProviders(): LyricsProvider[] {
    const build = (variant: 'new' | 'legacy') => async (
      songId: string,
      signal: AbortSignal,
      context?: { manualRetry: boolean },
    ): Promise<RawLyricPayload> => {
      await wait(variant === 'new' ? 260 : 180, signal);
      if (signal.aborted) throw Object.assign(new Error('Aborted'), { name: 'AbortError' });
      const song = getCatalogSong(songId);
      const seed = LYRIC_SEEDS[songId];
      if (!song || !seed) {
        throw new LyricsFetchError('UPSTREAM', '歌词不存在或已下架（404）', false, 404);
      }
      if (seed.mode === 'flaky' && !context?.manualRetry) {
        if (variant === 'new') {
          throw new LyricsFetchError('TIMEOUT', '新版歌词接口响应超时', true);
        }
        throw new LyricsFetchError('NETWORK', '旧版歌词接口暂时不可用（503）', true, 503);
      }
      if (seed.mode === 'legacyOnly' && variant === 'new') {
        throw new LyricsFetchError('UPSTREAM', '新版接口未找到逐字歌词（404）', false, 404);
      }
      return buildRawLyricPayload(
        {
          title: song.name,
          artist: song.artists.map((artist) => artist.name).join(' / '),
          album: song.album.name,
        },
        seed,
        variant,
      );
    };

    return [
      {
        id: 'mock-new',
        label: '新版歌词接口',
        priority: 100,
        kind: 'primary',
        timeoutMs: 3000,
        capabilities: { wordLevel: true, translation: true, romaji: true },
        fetch: build('new'),
      },
      {
        id: 'mock-legacy',
        label: '旧版歌词接口',
        priority: 60,
        kind: 'backup',
        timeoutMs: 2500,
        capabilities: { wordLevel: false, translation: true, romaji: true },
        fetch: build('legacy'),
      },
    ];
  }
}
