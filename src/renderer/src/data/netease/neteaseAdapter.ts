import type {
  LyricsProvider,
  LyricsProviderContext,
  RawLyricPayload,
} from '@shared/lyrics';
import { LyricsFetchError } from '@shared/lyrics';
import {
  resolveSourceChain,
  type SourceCandidate,
  type SourceChainResult,
  type SourceErrorInfo,
} from '@shared/sources/chain';
import type {
  Artist,
  ArtistHit,
  AuthProfile,
  HomeData,
  MusicAdapter,
  MusicAuthAdapter,
  Playlist,
  QrLoginCode,
  QrLoginState,
  SearchResult,
  Song,
} from '../types';
import { MockMusicAdapter } from '../mock/mockAdapter';
import { requestJson, requestJsonFull, HttpError } from './http';

// ---------------------------------------------------------------------------
// 原始响应类型（对齐 api-enhanced / SPlayer-Next 的网易云接口字段）
// ---------------------------------------------------------------------------
interface RawArtist {
  id?: number | string;
  name?: string;
  alias?: string[] | string;
  briefDesc?: string;
  description?: string;
  picUrl?: string;
  img1v1Url?: string;
  albumSize?: number;
  songCount?: number;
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
  trackIds?: Array<{ id?: number | string }>;
}

interface RawProfile {
  userId?: number | string;
  nickname?: string;
  avatarUrl?: string;
  signature?: string;
}

interface RawAccount {
  id?: number | string;
  anonimous?: boolean;
  userName?: string;
}

interface RawLoginBody {
  code?: number;
  msg?: string;
  message?: string;
  cookie?: string;
  profile?: RawProfile;
  account?: RawAccount;
  data?: { code?: number; profile?: RawProfile; account?: RawAccount; cookie?: string };
}

interface RawUrlItem {
  id?: number | string;
  url?: string | null;
  br?: number;
  level?: string;
  freeTrialInfo?: unknown;
  fee?: number;
  expi?: number;
  type?: string;
  size?: number;
}

interface RawDetailResult {
  playlist?: RawPlaylist;
  songs?: RawSong[];
  data?: RawUrlItem[];
  code?: number;
  msg?: string;
  message?: string;
}

interface RawSearchTypeResult {
  code?: number;
  result?: {
    songs?: RawSong[];
    playlists?: RawPlaylist[];
    artists?: RawArtist[];
    songCount?: number;
    playlistCount?: number;
    artistCount?: number;
  };
}

interface RawPersonalizedResult {
  result?: RawPlaylist[];
}

interface RawNewsongResult {
  result?: Array<{ song?: RawSong } & RawSong>;
}

interface RawQrKeyResponse {
  code?: number;
  data?: { unikey?: string };
  unikey?: string;
}

interface RawQrCreateResponse {
  code?: number;
  data?: { qrurl?: string; qrimg?: string };
  qrurl?: string;
  qrimg?: string;
}

interface RawQrCheckResponse {
  code?: number;
  message?: string;
  msg?: string;
  cookie?: string;
  nickname?: string;
  avatarUrl?: string;
}

// ---------------------------------------------------------------------------
// 音质档位：与 SPlayer-Next 的 QualityLevel → 官方 song/url v1 level 映射一致
// lq → standard，sq → higher，hq → exhigh，lossless → lossless，hi-res → hires
// 默认档位为 hq（exhigh），降级时按由高到低逐级尝试。
// ---------------------------------------------------------------------------
export type NeteaseQuality = 'lq' | 'sq' | 'hq' | 'lossless' | 'hi-res';
export const DEFAULT_NETEASE_QUALITY: NeteaseQuality = 'hq';
export const NETEASE_LEVEL_BY_QUALITY: Record<NeteaseQuality, string> = {
  lq: 'standard',
  sq: 'higher',
  hq: 'exhigh',
  lossless: 'lossless',
  'hi-res': 'hires',
};
const QUALITY_DESCENT: readonly NeteaseQuality[] = ['hi-res', 'lossless', 'hq', 'sq', 'lq'];
const QUALITY_API_LABELS: Record<NeteaseQuality, string> = {
  'hi-res': 'Hi-Res（hires）',
  lossless: 'Lossless（lossless）',
  hq: 'HQ（exhigh）',
  sq: 'SQ（higher）',
  lq: 'LQ（standard）',
};
const LEGACY_BR_BY_QUALITY: Record<NeteaseQuality, number> = {
  'hi-res': 999000,
  lossless: 999000,
  hq: 320000,
  sq: 192000,
  lq: 128000,
};

/** 请求的音质 → 依次降级的音质列表（含自身） */
export function getQualityDegradationChain(quality: NeteaseQuality): NeteaseQuality[] {
  const index = QUALITY_DESCENT.indexOf(quality);
  const start = index >= 0 ? index : QUALITY_DESCENT.indexOf(DEFAULT_NETEASE_QUALITY);
  return QUALITY_DESCENT.slice(start);
}

export interface NeteaseStreamItem {
  url: string | null;
  isTrial: boolean;
  fee?: number;
  quality: NeteaseQuality | 'legacy';
  refreshAt?: number;
  reason?: 'vip' | 'trial' | 'unavailable' | 'empty';
}

/**
 * 播放地址响应分类（独立实现，语义对齐 SPlayer-Next）：
 * - url 非空：可用；freeTrialInfo != null 标记为试听片段；
 * - 无 url 且 fee 为 1（VIP）或 4（付费专辑）：版权 / 会员受限；
 * - expi 为秒级有效期，换算为本地刷新时间 refreshAt。
 */
export function classifyNeteaseStreamItem(
  item: RawUrlItem | null | undefined,
  quality: NeteaseQuality | 'legacy',
  requestedAt = Date.now(),
): NeteaseStreamItem {
  if (!item || typeof item !== 'object') {
    return { url: null, isTrial: false, quality, reason: 'empty' };
  }
  if (typeof item.url === 'string' && item.url.length > 0) {
    const ttlMs = typeof item.expi === 'number' ? item.expi * 1000 : Number.NaN;
    const refreshAt = Number.isSafeInteger(ttlMs) && ttlMs > 0 ? requestedAt + ttlMs : undefined;
    const isTrial = item.freeTrialInfo !== null && item.freeTrialInfo !== undefined;
    return {
      url: toHttps(item.url),
      isTrial,
      ...(typeof item.fee === 'number' ? { fee: item.fee } : {}),
      quality,
      ...(refreshAt !== undefined ? { refreshAt } : {}),
      ...(isTrial ? { reason: 'trial' as const } : {}),
    };
  }
  const fee = Number(item.fee);
  if (fee === 1 || fee === 4) {
    return { url: null, isTrial: false, fee, quality, reason: 'vip' };
  }
  return {
    url: null,
    isTrial: false,
    ...(Number.isFinite(fee) ? { fee } : {}),
    quality,
    reason: 'unavailable',
  };
}

export interface NeteaseStreamMeta {
  url: string;
  quality: NeteaseQuality | 'legacy';
  isTrial: boolean;
  refreshAt?: number;
  /** 是否经过鉴权失效校验 / Cookie 刷新后的恢复重试取得 */
  recovered?: boolean;
  /** 恢复过程中是否成功刷新了登录 Cookie（/login/refresh） */
  sessionRefreshed?: boolean;
  /** 是否直接命中内存中的播放地址缓存（未重新请求） */
  fromCache?: boolean;
}

interface StreamCacheEntry {
  url: string;
  meta: NeteaseStreamMeta;
  report: SourceChainResult<string> | null;
  expiresAt: number;
}

/** 未返回 expi 时的播放地址内存缓存时长 */
const STREAM_CACHE_FALLBACK_TTL_MS = 5 * 60 * 1000;
const STREAM_CACHE_MAX_ENTRIES = 64;

type StreamAttemptValue = { usable: boolean; item: NeteaseStreamItem };

const COOKIE_STORAGE_KEY = 'forever-music:netease-cookie';
const DEFAULT_GENRES = ['民谣', '流行', '独立', '电子', 'R&B', '日系', '英文'];
const DEFAULT_HOT_SEARCHES = ['每日推荐', '华语', '民谣', '轻音乐', 'City Pop', '夜晚', '原声带', '现场'];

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
  const trackIds = Array.isArray(raw.trackIds)
    ? raw.trackIds.map((item) => String(item.id ?? '')).filter(Boolean)
    : [];
  return {
    id: String(raw.id ?? ''),
    name: raw.name ?? '未命名歌单',
    cover: toHttps(raw.coverImgUrl ?? raw.picUrl ?? ''),
    description: raw.description ?? raw.copywriter ?? '',
    creator: { id: String(creatorId), name: raw.creator?.nickname ?? '网易云音乐' },
    tags: Array.isArray(raw.tags) ? raw.tags : [],
    playCount: Number(raw.playCount ?? raw.playcount ?? 0),
    songIds: trackIds.length ? trackIds : tracks.map((song) => song.id),
  };
}

function extractProfile(body: RawLoginBody | null | undefined): AuthProfile | null {
  if (!body || typeof body !== 'object') return null;
  const account = body.data?.account ?? body.account;
  const profile = body.data?.profile ?? body.profile;
  if (!account || account.anonimous || !profile?.userId || !profile.nickname) return null;
  return {
    userId: String(profile.userId),
    nickname: profile.nickname,
    avatarUrl: toHttps(profile.avatarUrl),
    signature: profile.signature ?? '',
  };
}

function toQrLoginCode(value: unknown): QrLoginCode {
  if (value === 800 || value === 801 || value === 802 || value === 803) return value;
  return 801;
}

function mapQrState(code: QrLoginCode, body?: RawQrCheckResponse): QrLoginState {
  const state: QrLoginState['state'] =
    code === 800 ? 'expired' : code === 802 ? 'scanned' : code === 803 ? 'success' : 'waiting';
  return {
    code,
    state,
    ...(body?.message || body?.msg ? { message: body.message ?? body.msg } : {}),
    ...(body?.cookie ? { cookie: body.cookie } : {}),
    ...(body?.nickname ? { nickname: body.nickname } : {}),
    ...(body?.avatarUrl ? { avatarUrl: toHttps(body.avatarUrl) } : {}),
  };
}

function readStoredCookie(): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage.getItem(COOKIE_STORAGE_KEY);
  } catch {
    return null;
  }
}

/**
 * 网易云接口适配器（基于 NeteaseCloudMusicApiEnhanced 风格端点）：
 * 接口路径 / 参数 / 请求顺序对齐 SPlayer-Next 的实际用法（映射到 api-enhanced 的 REST 路由）：
 * - 搜索：/cloudsearch（type=1 单曲 / 100 歌手 / 1000 歌单，分别请求），失败时 /search 兜底；
 * - 歌曲详情：/song/detail?ids=id1,id2（每批 ≤200）；
 * - 歌单：/playlist/detail?id= → /playlist/track/all?id=&limit=1000&offset=0 → /song/detail 补全；
 * - 播放地址：/song/url/v1?id=&level=exhigh（默认 hq）按音质逐级降级，最后 /song/url 兜底；
 * - 歌词：/lyric/new（YRC 优先）→ /lyric（旧版）→ 内置演示歌词（仅最低优先级显式兜底）；
 * - 登录：/login/qr/key → /login/qr/create → /login/qr/check（800/801/802/803）、
 *   /login/cellphone、/login/status、/login/refresh、/logout（均带 timestamp，Cookie 仅保存在本机）。
 *
 * 真实源不可用 / 受限时的自动降级：
 * - 浏览类接口（首页 / 搜索 / 歌单 / 歌曲详情 / 全部歌曲）失败时自动切换内置演示数据；
 * - 播放地址解析服务级失败时同样切换演示数据；若当前曲目本身属于内置演示曲库，则直接回退到演示音源；
 * - 歌词在全部远程源失败后，仅当歌曲存在于内置演示曲库时才由最低优先级的 demo-fallback 源提供。
 */
export class NeteaseAdapter implements MusicAdapter {
  readonly id = 'netease';
  readonly label = '网易云 API Enhanced';
  readonly isDemo = false;
  readonly auth: MusicAuthAdapter;

  private readonly base: string;
  private preferredQuality: NeteaseQuality;
  private readonly demo = new MockMusicAdapter();
  private fallbackActive = false;
  private fallbackReason: string | null = null;
  private cookie: string | null;
  private readonly songCache = new Map<string, Song>();
  private readonly playlistCache = new Map<string, Playlist>();
  private lastStreamReport: SourceChainResult<string> | null = null;
  private lastStreamMeta: NeteaseStreamMeta | null = null;
  private readonly streamCache = new Map<string, StreamCacheEntry>();
  private lastSessionRefreshAt = 0;

  constructor(base: string, quality: NeteaseQuality = DEFAULT_NETEASE_QUALITY) {
    this.base = base.replace(/\/+$/, '');
    this.preferredQuality = quality;
    this.cookie = readStoredCookie();
    this.auth = {
      qrKey: () => this.authQrKey(),
      qrCreate: (key) => this.authQrCreate(key),
      qrCheck: (key) => this.authQrCheck(key),
      loginCellphone: (phone, password, countrycode) =>
        this.authLoginCellphone(phone, password, countrycode),
      loginEmail: (email, password) => this.authLoginEmail(email, password),
      sendCaptcha: (phone, ctcode) => this.authSendCaptcha(phone, ctcode),
      verifyCaptcha: (phone, captcha, ctcode) => this.authVerifyCaptcha(phone, captcha, ctcode),
      loginCellphoneCaptcha: (phone, captcha, countrycode) =>
        this.authLoginCellphoneCaptcha(phone, captcha, countrycode),
      guestLogin: () => this.authGuestLogin(),
      loginStatus: () => this.authLoginStatus(),
      logout: () => this.authLogout(),
      refresh: () => this.authRefresh(),
    };
  }

  get hotSearches(): readonly string[] {
    return this.fallbackActive ? this.demo.hotSearches : DEFAULT_HOT_SEARCHES;
  }

  get demoFallbackActive(): boolean {
    return this.fallbackActive;
  }

  getFallbackReason(): string | null {
    return this.fallbackReason;
  }

  /** 是否为当前适配器可解析的歌曲 / 歌单 ID（供多源聚合 provider 快速路由，避免误发请求） */
  canResolveId(id: string): boolean {
    return /^\d+$/.test(id) || this.demo.hasSong(id) || /^pl-/.test(id);
  }

  /**
   * 轻量可用性探测：只检查真实 API 当前是否能响应，不改变 fallbackActive 状态。
   * 已处于演示回退时直接返回 degraded，不再发起网络请求。
   */
  async probeAvailability(): Promise<{ ok: boolean; latencyMs: number; message?: string; viaFallback?: boolean }> {
    if (this.fallbackActive) {
      return {
        ok: false,
        latencyMs: 0,
        message: this.fallbackReason ?? '真实音源不可用，已切换为内置演示数据',
        viaFallback: true,
      };
    }
    const startedAt = Date.now();
    try {
      await this.apiGet<RawPersonalizedResult>('/personalized?limit=1');
      return { ok: true, latencyMs: Math.max(0, Date.now() - startedAt) };
    } catch (error) {
      return {
        ok: false,
        latencyMs: Math.max(0, Date.now() - startedAt),
        message: error instanceof Error ? error.message : '可用性探测失败',
      };
    }
  }

  // ---------------------------------------------------------------------------
  // 请求与降级基础设施
  // ---------------------------------------------------------------------------
  private apiPath(path: string): string {
    if (!this.cookie) return path;
    const sep = path.includes('?') ? '&' : '?';
    return `${path}${sep}cookie=${encodeURIComponent(this.cookie)}`;
  }

  private apiGet<T>(path: string, signal?: AbortSignal): Promise<T> {
    return requestJson<T>(this.base, this.apiPath(path), signal);
  }

  private rawGet<T>(path: string, signal?: AbortSignal): Promise<T> {
    return requestJson<T>(this.base, path, signal);
  }

  private rawGetFull<T>(path: string, signal?: AbortSignal): Promise<{ data: T; setCookie: string[] }> {
    return requestJsonFull<T>(this.base, path, signal);
  }

  private saveCookie(cookie: string | undefined | null): void {
    if (!cookie || typeof cookie !== 'string') return;
    this.cookie = cookie;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(COOKIE_STORAGE_KEY, cookie);
      }
    } catch {
      // 隐私模式下无法持久化，保留内存会话
    }
  }

  private clearCookie(): void {
    this.cookie = null;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(COOKIE_STORAGE_KEY);
      }
    } catch {
      // ignore
    }
  }

  private isServiceFailure(error: unknown): boolean {
    if (error instanceof HttpError) {
      if (error.status === 400 || error.status === 404) return false;
      return true;
    }
    return true;
  }

  private activateDemoFallback(reason: unknown): void {
    if (this.fallbackActive) return;
    this.fallbackActive = true;
    const text =
      reason instanceof Error
        ? reason.message
        : typeof reason === 'string'
          ? reason
          : '真实音源连接失败';
    this.fallbackReason = text;
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      try {
        window.dispatchEvent(
          new CustomEvent('forever-music:demo-fallback', {
            detail: { adapter: 'netease', reason: text },
          }),
        );
      } catch {
        // ignore
      }
    }
  }

  private cacheSong(song: Song | null): Song | null {
    if (!song) return null;
    this.songCache.set(song.id, song);
    return song;
  }

  // ---------------------------------------------------------------------------
  // 首页 / 搜索 / 歌单 / 歌曲详情 / 全部歌曲
  // ---------------------------------------------------------------------------
  async getHome(): Promise<HomeData> {
    if (this.fallbackActive) return this.demo.getHome();
    try {
      const [personalized, newsong] = await Promise.all([
        this.apiGet<RawPersonalizedResult>(`/personalized?limit=8`),
        this.apiGet<RawNewsongResult>(`/personalized/newsong?limit=12`).catch(
          () => ({}) as RawNewsongResult,
        ),
      ]);
      const playlists = (Array.isArray(personalized.result) ? personalized.result : [])
        .filter((item): item is RawPlaylist => Boolean(item && typeof item === 'object'))
        .map(mapPlaylist);
      if (!playlists.length) {
        throw new Error('推荐接口未返回歌单，请确认 API 服务已启动并已登录。');
      }
      playlists.forEach((playlist) => this.playlistCache.set(playlist.id, playlist));

      const newsongsRaw = Array.isArray(newsong.result) ? newsong.result : [];
      const newSongs: Song[] = [];
      for (const item of newsongsRaw) {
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
            description:
              daily.description || '来自网易云音乐的每日推荐，陪你从黄昏听到夜色深处。',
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
    } catch (error) {
      this.activateDemoFallback(error);
      return this.demo.getHome();
    }
  }

  /**
   * 对齐 SPlayer-Next：按类型分别调用 /cloudsearch（不自行发明 type=1018 综合码）。
   * 依次请求 songs(type=1)、artists(type=100)、playlists(type=1000)；单个类型首选失败时用 /search 兜底。
   */
  private async cloudSearch(
    keywords: string,
    type: 1 | 100 | 1000,
    limit: number,
  ): Promise<RawSearchTypeResult> {
    const params = `keywords=${encodeURIComponent(keywords)}&type=${type}&limit=${limit}&offset=0&total=true`;
    try {
      const body = await this.apiGet<RawSearchTypeResult>(`/cloudsearch?${params}`);
      if (body && body.result) return body;
      throw new Error('cloudsearch 响应缺少 result');
    } catch (error) {
      if (this.isServiceFailure(error)) throw error;
      return this.apiGet<RawSearchTypeResult>(`/search?${params}`);
    }
  }

  async search(query: string): Promise<SearchResult> {
    if (this.fallbackActive) return this.demo.search(query);
    if (!query.trim()) return { query, songs: [], playlists: [], artists: [] };
    try {
      const [songsBody, artistsBody, playlistsBody] = await Promise.all([
        this.cloudSearch(query, 1, 30),
        this.cloudSearch(query, 100, 12),
        this.cloudSearch(query, 1000, 12),
      ]);
      const songs = (songsBody.result?.songs ?? [])
        .map((raw) => this.cacheSong(mapSong(raw)))
        .filter((song): song is Song => Boolean(song));
      const playlists = (playlistsBody.result?.playlists ?? []).map(mapPlaylist);
      playlists.forEach((playlist) => this.playlistCache.set(playlist.id, playlist));
      const artists: ArtistHit[] = (artistsBody.result?.artists ?? []).map((raw) => {
        const mapped = mapArtist(raw);
        const ownCount = songs.filter((song) =>
          song.artists.some((artist) => artist.id === mapped.id),
        ).length;
        return {
          ...mapped,
          songCount: Number(raw.songCount ?? 0) || ownCount || 1,
        };
      });
      return { query, songs, playlists, artists };
    } catch (error) {
      this.activateDemoFallback(error);
      return this.demo.search(query);
    }
  }

  private async fetchRemoteSongsByIds(ids: string[]): Promise<Song[]> {
    const unique = [...new Set(ids.map((id) => String(id).trim()).filter(Boolean))];
    const out: Song[] = [];
    for (let offset = 0; offset < unique.length; offset += 200) {
      const chunk = unique.slice(offset, offset + 200);
      const data = await this.apiGet<RawDetailResult>(
        `/song/detail?ids=${encodeURIComponent(chunk.join(','))}`,
      );
      for (const raw of data.songs ?? []) {
        const mapped = this.cacheSong(mapSong(raw));
        if (mapped) out.push(mapped);
      }
    }
    return out;
  }

  async getPlaylist(id: string): Promise<Playlist | null> {
    if (this.fallbackActive) return this.demo.getPlaylist(id);
    try {
      const detail = await this.apiGet<RawDetailResult>(
        `/playlist/detail?id=${encodeURIComponent(id)}`,
      );
      const raw = detail.playlist;
      if (!raw) {
        return /^pl-/.test(id) ? this.demo.getPlaylist(id) : null;
      }
      let tracks = raw.tracks ?? [];
      const trackIds = Array.isArray(raw.trackIds)
        ? raw.trackIds.map((item) => String(item.id ?? '')).filter(Boolean)
        : [];
      const expected = Number(raw.trackCount ?? Math.max(tracks.length, trackIds.length));
      if (expected > tracks.length) {
        try {
          const all = await this.apiGet<RawDetailResult>(
            `/playlist/track/all?id=${encodeURIComponent(id)}&limit=1000&offset=0`,
          );
          if (all.songs?.length) tracks = all.songs;
        } catch (error) {
          if (this.isServiceFailure(error) && tracks.length === 0) throw error;
        }
      }
      const songMap = new Map<string, Song>();
      for (const track of tracks) {
        const mapped = this.cacheSong(mapSong(track));
        if (mapped) songMap.set(mapped.id, mapped);
      }
      const missingIds = trackIds.filter((trackId) => !songMap.has(trackId)).slice(0, 1000);
      if (missingIds.length) {
        const extra = await this.fetchRemoteSongsByIds(missingIds);
        extra.forEach((song) => songMap.set(song.id, song));
      }
      const orderedSongs = trackIds.length
        ? trackIds.map((trackId) => songMap.get(trackId)).filter((song): song is Song => Boolean(song))
        : [...songMap.values()];
      const playlist: Playlist = {
        ...mapPlaylist({ ...raw, tracks }),
        songIds: orderedSongs.length
          ? orderedSongs.map((song) => song.id)
          : (raw.trackIds ?? []).map((item) => String(item.id ?? '')).filter(Boolean),
      };
      this.playlistCache.set(playlist.id, playlist);
      return playlist;
    } catch (error) {
      if (!this.isServiceFailure(error)) {
        return /^pl-/.test(id) ? this.demo.getPlaylist(id) : null;
      }
      this.activateDemoFallback(error);
      return this.demo.getPlaylist(id);
    }
  }

  async getSongById(id: string): Promise<Song | null> {
    const songs = await this.getSongsByIds([id]);
    return songs[0] ?? null;
  }

  async getSongsByIds(ids: string[]): Promise<Song[]> {
    if (this.fallbackActive) return this.demo.getSongsByIds(ids);
    const cleaned = ids.map((id) => String(id));
    const resolved = new Map<string, Song>();
    // 内置演示曲目（s-xxx）不属于网易云 ID 空间：直接由演示库提供，避免把本地收藏带进真实源时丢失
    for (const id of cleaned) {
      if (this.demo.hasSong(id)) {
        const demo = await this.demo.getSongById(id);
        if (demo) resolved.set(id, demo);
      }
    }
    const remoteIds = cleaned.filter((id) => !resolved.has(id));
    if (remoteIds.length) {
      try {
        const missing = [...new Set(remoteIds.filter((id) => !this.songCache.has(id)))];
        if (missing.length) await this.fetchRemoteSongsByIds(missing);
        remoteIds.forEach((id) => {
          const song = this.songCache.get(id);
          if (song) resolved.set(id, song);
        });
      } catch (error) {
        if (this.isServiceFailure(error)) {
          this.activateDemoFallback(error);
          return this.demo.getSongsByIds(ids);
        }
      }
    }
    return cleaned.map((id) => resolved.get(id)).filter((song): song is Song => Boolean(song));
  }

  async getAllSongs(): Promise<Song[]> {
    if (this.fallbackActive) return this.demo.getAllSongs();
    try {
      const data = await this.apiGet<{ data?: RawSong[] }>(`/top/song?type=0`);
      const songs = (data.data ?? [])
        .map((raw) => this.cacheSong(mapSong(raw)))
        .filter((song): song is Song => Boolean(song));
      if (songs.length) return songs.slice(0, 120);
    } catch (error) {
      if (this.isServiceFailure(error)) {
        this.activateDemoFallback(error);
        return this.demo.getAllSongs();
      }
    }
    const cached = [...this.songCache.values()];
    if (cached.length) return cached;
    this.activateDemoFallback(new Error('新歌接口未返回可用歌曲'));
    return this.demo.getAllSongs();
  }

  // ---------------------------------------------------------------------------
  // 播放地址：音质降级 + 旧版接口兜底 + 演示数据回退
  // ---------------------------------------------------------------------------
  private isServiceLevelStreamFailure(result: SourceChainResult<unknown>): boolean {
    const errors = result.attempts
      .map((attempt) => attempt.error)
      .filter((error): error is SourceErrorInfo => Boolean(error));
    if (!errors.length) return false;
    return errors.some(
      (error) =>
        error.code === 'NETWORK' ||
        error.code === 'TIMEOUT' ||
        (error.code === 'UPSTREAM' && error.status === undefined) ||
        (error.status !== undefined &&
          (error.status === 0 ||
            error.status >= 500 ||
            error.status === 401 ||
            error.status === 403 ||
            error.status === 429)),
    );
  }

  /** 检查播放地址接口响应业务码：301 映射为鉴权失败状态，便于后续会话恢复 */
  private assertStreamPayloadAccepted(data: RawDetailResult): void {
    const code = typeof data.code === 'number' ? data.code : 200;
    if (code === 200 || code === 0) return;
    const message = data.message || data.msg || `上游接口返回业务码 ${code}`;
    throw new HttpError(message, code === 301 ? 401 : code);
  }

  private async resolveStreamChain(
    songId: string,
    quality: NeteaseQuality,
  ): Promise<{
    result: SourceChainResult<StreamAttemptValue>;
    trial: NeteaseStreamItem | null;
    vip: NeteaseStreamItem | null;
  }> {
    const qualities = getQualityDegradationChain(quality);
    let trial: NeteaseStreamItem | null = null;
    let vip: NeteaseStreamItem | null = null;
    const encoded = encodeURIComponent(songId);

    const candidates: SourceCandidate<StreamAttemptValue>[] = qualities.map((itemQuality, index) => {
      const apiLevel = NETEASE_LEVEL_BY_QUALITY[itemQuality];
      return {
        id: `netease-url-v1-${apiLevel}`,
        label: `新版音源 v1 · ${QUALITY_API_LABELS[itemQuality]}`,
        priority: 1000 - index * 10,
        kind: index === 0 ? 'primary' : 'quality-fallback',
        timeoutMs: 6000,
        load: async (signal) => {
          const requestedAt = Date.now();
          const data = await this.apiGet<RawDetailResult>(
            `/song/url/v1?id=${encoded}&level=${apiLevel}`,
            signal,
          );
          this.assertStreamPayloadAccepted(data);
          const classified = classifyNeteaseStreamItem(data.data?.[0], itemQuality, requestedAt);
          if (classified.url && classified.isTrial && !trial) trial = classified;
          if (classified.reason === 'vip' && !vip) vip = classified;
          return { usable: Boolean(classified.url) && !classified.isTrial, item: classified };
        },
        isUsable: (value) => value.usable,
      };
    });

    candidates.push({
      id: 'netease-url-legacy',
      label: '旧版音源接口（/song/url）',
      priority: 1000 - qualities.length * 10 - 10,
      kind: 'backup',
      timeoutMs: 5000,
      load: async (signal) => {
        const requestedAt = Date.now();
        const data = await this.apiGet<RawDetailResult>(
          `/song/url?id=${encoded}&br=${LEGACY_BR_BY_QUALITY[quality]}`,
          signal,
        );
        this.assertStreamPayloadAccepted(data);
        const classified = classifyNeteaseStreamItem(data.data?.[0], 'legacy', requestedAt);
        if (classified.url && classified.isTrial && !trial) trial = classified;
        if (classified.reason === 'vip' && !vip) vip = classified;
        return { usable: Boolean(classified.url) && !classified.isTrial, item: classified };
      },
      isUsable: (value) => value.usable,
    });

    const result = await resolveSourceChain(candidates, {
      retries: 0,
      timeoutMs: 6000,
      totalTimeoutMs: 20000,
    });
    return { result, trial, vip };
  }

  private streamCacheKey(songId: string, quality: NeteaseQuality): string {
    return `${quality}:${songId}`;
  }

  private readStreamCache(key: string): StreamCacheEntry | null {
    const entry = this.streamCache.get(key);
    if (!entry) return null;
    if (Date.now() >= entry.expiresAt - 5000) {
      this.streamCache.delete(key);
      return null;
    }
    // 更新 LRU 顺序
    this.streamCache.delete(key);
    this.streamCache.set(key, entry);
    return entry;
  }

  private writeStreamCache(
    key: string,
    url: string,
    meta: NeteaseStreamMeta,
    report: SourceChainResult<string> | null,
  ): void {
    const expiresAt = meta.refreshAt ?? Date.now() + STREAM_CACHE_FALLBACK_TTL_MS;
    if (expiresAt <= Date.now() + 1000) return;
    this.streamCache.delete(key);
    this.streamCache.set(key, { url, meta, report, expiresAt });
    while (this.streamCache.size > STREAM_CACHE_MAX_ENTRIES) {
      const oldestKey = this.streamCache.keys().next().value;
      if (oldestKey === undefined) break;
      this.streamCache.delete(oldestKey);
    }
  }

  /** 判断音源解析失败是否属于鉴权 / 登录失效（HTTP 401/403/301 或业务码 301 文案） */
  private streamAuthFailure(result: SourceChainResult<StreamAttemptValue>): boolean {
    return result.attempts.some((attempt) => {
      const error = attempt.error;
      if (!error) return false;
      if (error.status === 401 || error.status === 403 || error.status === 301) return true;
      return /需要登录|请先登录|未登录|登录(状态)?(已)?(失效|过期)/.test(error.message);
    });
  }

  /**
   * 会话恢复校验：优先调用 /login/refresh 刷新 Cookie；
   * 刷新失败时用 /login/status 确认当前会话是否仍然有效。
   * 网络 / 上游异常导致无法判定时 checked=false（不会误清空本地 Cookie）。
   */
  private async validateSessionForRecovery(): Promise<{ valid: boolean; checked: boolean; refreshed: boolean }> {
    if (!this.cookie) return { valid: false, checked: false, refreshed: false };
    try {
      const refreshed = await this.authRefresh();
      if (refreshed) {
        this.lastSessionRefreshAt = Date.now();
        return { valid: true, checked: true, refreshed: true };
      }
    } catch {
      // 继续用 /login/status 确认
    }
    try {
      const profile = await this.authLoginStatus();
      if (profile) {
        this.lastSessionRefreshAt = Date.now();
        return { valid: true, checked: true, refreshed: false };
      }
      return { valid: false, checked: true, refreshed: false };
    } catch {
      return { valid: false, checked: false, refreshed: false };
    }
  }

  private toStreamReport(rawResult: SourceChainResult<StreamAttemptValue>): SourceChainResult<string> {
    return rawResult.ok
      ? { ...rawResult, value: rawResult.value?.item.url ?? undefined }
      : { ...rawResult, value: undefined };
  }

  async getStreamUrl(
    songId: string,
    quality?: NeteaseQuality,
    options: { forceRefresh?: boolean } = {},
  ): Promise<string> {
    if (this.fallbackActive) {
      try {
        return await this.demo.getStreamUrl(songId);
      } catch {
        throw new Error('真实音源当前不可用，且内置演示曲库中没有这首歌。');
      }
    }
    const targetQuality = quality ?? this.preferredQuality;
    const cacheKey = this.streamCacheKey(songId, targetQuality);
    if (!options.forceRefresh) {
      const cached = this.readStreamCache(cacheKey);
      if (cached) {
        const meta: NeteaseStreamMeta = { ...cached.meta, fromCache: true };
        this.lastStreamMeta = meta;
        this.lastStreamReport = cached.report;
        return cached.url;
      }
    }

    let { result: rawResult, trial, vip } = await this.resolveStreamChain(songId, targetQuality);
    const hadCookie = Boolean(this.cookie);
    let authFailure = this.streamAuthFailure(rawResult);
    const usableNow = Boolean(rawResult.ok && rawResult.value?.usable && rawResult.value.item.url);
    let recovered = false;
    let sessionRefreshed = false;
    let sessionExpired = false;

    // 地址过期 / 空地址 / 鉴权失效：先校验并刷新 Cookie，再重新取链一次
    if (!usableNow && !trial && !vip && (hadCookie || authFailure)) {
      const validation = await this.validateSessionForRecovery();
      sessionRefreshed = validation.refreshed;
      sessionExpired = validation.checked && !validation.valid;
      if (sessionExpired) this.clearCookie();
      const shouldRetry =
        authFailure ||
        sessionRefreshed ||
        sessionExpired ||
        (hadCookie && validation.valid && !rawResult.ok);
      if (shouldRetry) {
        recovered = true;
        const retry = await this.resolveStreamChain(songId, targetQuality);
        rawResult = retry.result;
        trial = retry.trial ?? trial;
        vip = retry.vip ?? vip;
        authFailure = this.streamAuthFailure(rawResult);
      }
    }

    const result = this.toStreamReport(rawResult);
    this.lastStreamReport = result;

    const resolvedItem = rawResult.value?.item;
    if (rawResult.ok && rawResult.value?.usable && resolvedItem?.url) {
      const url = resolvedItem.url;
      const meta: NeteaseStreamMeta = {
        url,
        quality: resolvedItem.quality,
        isTrial: false,
        ...(resolvedItem.refreshAt !== undefined ? { refreshAt: resolvedItem.refreshAt } : {}),
        ...(recovered ? { recovered: true } : {}),
        ...(sessionRefreshed ? { sessionRefreshed: true } : {}),
      };
      this.lastStreamMeta = meta;
      if (!/^data:/.test(url) && !url.startsWith('blob:')) {
        this.writeStreamCache(cacheKey, url, meta, result);
      }
      return url;
    }

    const serviceFailure = this.isServiceLevelStreamFailure(rawResult) && !authFailure;
    if (serviceFailure) {
      this.activateDemoFallback(new Error(result.error?.message ?? '真实音源连接失败'));
    }

    // 内置演示曲目（s-xxx）即使当前配置为网易云源也允许回退到离线演示音源
    if (this.demo.hasSong(songId)) {
      try {
        const demoUrl = await this.demo.getStreamUrl(songId);
        this.lastStreamMeta = { url: demoUrl, quality: 'legacy', isTrial: false };
        return demoUrl;
      } catch {
        // 继续抛出下面的真实源错误
      }
    }

    if (authFailure) {
      if (sessionExpired || hadCookie) {
        throw new Error('网易云登录状态已失效，请重新登录。');
      }
      throw new Error('这首歌需要登录网易云账号后播放。');
    }
    if (serviceFailure) {
      throw new Error('真实音源暂时不可用，请稍后重试或切换到内置演示数据源。');
    }
    if (trial) {
      throw new Error('这首歌目前仅提供试听片段，完整播放需要网易云会员或更换可用音源。');
    }
    if (vip || result.error?.code === 'EMPTY') {
      throw new Error('这首歌暂无可用播放地址（可能需要 VIP 或存在版权限制）。');
    }
    throw new Error('无法获取播放地址，可能需要登录或该歌曲暂无版权。');
  }

  getLastStreamReport(): SourceChainResult<string> | null {
    return this.lastStreamReport;
  }

  getLastStreamMeta(): NeteaseStreamMeta | null {
    return this.lastStreamMeta;
  }

  /**
   * 登录态自动保活：持有 Cookie 且距上次刷新超过 maxAgeMs 时调用 /login/refresh 刷新；
   * 刷新响应缺少 MUSIC_U 时用 /login/status 确认现有会话是否仍有效。返回值仅供参考，不抛错。
   */
  async ensureFreshSession(maxAgeMs = 20 * 60 * 1000): Promise<boolean> {
    if (!this.cookie) return false;
    if (Date.now() - this.lastSessionRefreshAt < maxAgeMs) return true;
    try {
      const refreshed = await this.authRefresh();
      if (refreshed) {
        this.lastSessionRefreshAt = Date.now();
        return true;
      }
      const profile = await this.authLoginStatus();
      if (profile) {
        this.lastSessionRefreshAt = Date.now();
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  // ---------------------------------------------------------------------------
  // 歌词：新版 → 旧版 → 内置演示歌词（显式最低优先级）
  // ---------------------------------------------------------------------------
  getLyricProviders(): LyricsProvider[] {
    const makeRemote = (path: string) => async (songId: string, signal: AbortSignal) => {
      if (this.fallbackActive) {
        throw new LyricsFetchError('NETWORK', '真实音源不可用，已切换为内置演示数据', false);
      }
      return this.apiGet<RawLyricPayload>(`${path}?id=${encodeURIComponent(songId)}`, signal);
    };

    const makeDemo = async (
      songId: string,
      signal: AbortSignal,
      context?: LyricsProviderContext,
    ): Promise<RawLyricPayload> => {
      if (!this.demo.hasLyricSeed(songId)) {
        throw new LyricsFetchError('UPSTREAM', '内置演示曲库中没有这首歌的歌词', false, 404);
      }
      let lastError: unknown = null;
      // 内置演示歌词内部同样按新版（逐字）→ 旧版（逐行）顺序尝试
      for (const provider of this.demo.getLyricProviders()) {
        try {
          return await provider.fetch(songId, signal, context);
        } catch (error) {
          lastError = error;
          if (signal.aborted) throw error;
        }
      }
      throw lastError instanceof Error
        ? lastError
        : new LyricsFetchError('UPSTREAM', '内置演示歌词不可用', false, 404);
    };

    return [
      {
        id: 'netease-new',
        label: '新版歌词接口（/lyric/new）',
        priority: 100,
        kind: 'primary',
        timeoutMs: 5000,
        capabilities: { wordLevel: true, translation: true, romaji: true },
        fetch: makeRemote('/lyric/new'),
      },
      {
        id: 'netease-legacy',
        label: '旧版歌词接口（/lyric）',
        priority: 60,
        kind: 'backup',
        timeoutMs: 4000,
        capabilities: { wordLevel: false, translation: true, romaji: true },
        fetch: makeRemote('/lyric'),
      },
      {
        id: 'demo-fallback',
        label: '内置演示歌词',
        priority: 10,
        kind: 'demo-fallback',
        timeoutMs: 1200,
        capabilities: { wordLevel: true, translation: true, romaji: true },
        fetch: makeDemo,
      },
    ];
  }

  // ---------------------------------------------------------------------------
  // 真实账号登录（接口路径 / 参数 / 流程对齐 SPlayer-Next + api-enhanced）
  // ---------------------------------------------------------------------------
  private async authQrKey(): Promise<string> {
    const body = await this.rawGet<RawQrKeyResponse>(`/login/qr/key?timestamp=${Date.now()}`);
    const unikey = body?.data?.unikey ?? body?.unikey;
    if (!unikey) throw new Error('二维码 key 获取失败');
    return unikey;
  }

  private async authQrCreate(key: string): Promise<{ qrurl: string; qrimg?: string }> {
    const localUrl = `https://music.163.com/login?codekey=${encodeURIComponent(key)}`;
    const body = await this.rawGet<RawQrCreateResponse>(
      `/login/qr/create?key=${encodeURIComponent(key)}&qrimg=true&timestamp=${Date.now()}`,
    );
    const qrurl = body?.data?.qrurl ?? body?.qrurl ?? localUrl;
    const qrimg = body?.data?.qrimg ?? body?.qrimg;
    return { qrurl, ...(qrimg ? { qrimg } : {}) };
  }

  private async authQrCheck(key: string): Promise<QrLoginState> {
    const body = await this.rawGet<RawQrCheckResponse>(
      `/login/qr/check?key=${encodeURIComponent(key)}&timestamp=${Date.now()}`,
    );
    const code = toQrLoginCode(body?.code);
    if (code === 803 && body?.cookie) this.saveCookie(body.cookie);
    return mapQrState(code, body);
  }

  private normalizeSetCookie(setCookies: string[]): string | null {
    const pairs = setCookies
      .map((line) => line.split(';')[0]?.trim() ?? '')
      .filter((item) => item.includes('='));
    return pairs.length ? pairs.join('; ') : null;
  }

  private applyLoginResponse(
    body: RawLoginBody | undefined,
    setCookies: string[],
    fallbackNickname: string,
  ): AuthProfile & { cookie?: string } {
    const code = Number(body?.code ?? body?.data?.code ?? 200);
    if (Number.isFinite(code) && code !== 200 && code !== 0) {
      throw new Error(body?.message || body?.msg || `登录失败（错误码 ${body?.code}）`);
    }
    const cookie =
      body?.cookie ?? body?.data?.cookie ?? this.normalizeSetCookie(setCookies) ?? undefined;
    if (cookie) this.saveCookie(cookie);
    const profile = extractProfile(body);
    const rawProfile = body?.data?.profile ?? body?.profile;
    const nickname = profile?.nickname || rawProfile?.nickname || body?.account?.userName || fallbackNickname;
    return {
      ...(profile ?? { nickname }),
      nickname,
      ...(cookie ? { cookie } : {}),
    };
  }

  private async authLoginCellphone(
    phone: string,
    password: string,
    countrycode = '86',
  ): Promise<AuthProfile & { cookie?: string }> {
    const body = await this.rawGet<RawLoginBody>(
      `/login/cellphone?phone=${encodeURIComponent(phone)}&password=${encodeURIComponent(password)}&countrycode=${encodeURIComponent(countrycode)}&timestamp=${Date.now()}`,
    );
    return this.applyLoginResponse(body, [], `听友 ${phone.slice(-4)}`);
  }

  private async authLoginEmail(email: string, password: string): Promise<AuthProfile & { cookie?: string }> {
    const fallbackNickname = email.split('@')[0] || '网易云用户';
    const { data: body, setCookie } = await this.rawGetFull<RawLoginBody>(
      `/login?email=${encodeURIComponent(email)}&password=${encodeURIComponent(password)}&timestamp=${Date.now()}`,
    );
    return this.applyLoginResponse(body, setCookie, fallbackNickname);
  }

  private async authSendCaptcha(
    phone: string,
    ctcode = '86',
  ): Promise<{ sent: boolean; message?: string }> {
    const body = await this.rawGet<{ code?: number; msg?: string; message?: string; data?: unknown }>(
      `/captcha/sent?phone=${encodeURIComponent(phone)}&ctcode=${encodeURIComponent(ctcode)}&timestamp=${Date.now()}`,
    );
    const code = Number(body?.code ?? 200);
    if (body?.code !== undefined && code !== 200 && code !== 0) {
      throw new Error(body.message || body.msg || `验证码发送失败（错误码 ${body.code}）`);
    }
    if (body?.data === false) {
      throw new Error(body.message || body.msg || '验证码发送失败，请稍后重试');
    }
    const message = body?.message ?? body?.msg;
    return { sent: true, ...(message ? { message } : {}) };
  }

  private async authVerifyCaptcha(phone: string, captcha: string, ctcode = '86'): Promise<boolean> {
    const body = await this.rawGet<{ code?: number; msg?: string; message?: string }>(
      `/captcha/verify?phone=${encodeURIComponent(phone)}&captcha=${encodeURIComponent(captcha)}&ctcode=${encodeURIComponent(ctcode)}&timestamp=${Date.now()}`,
    );
    const code = Number(body?.code ?? 200);
    if (body?.code !== undefined && code !== 200 && code !== 0) {
      throw new Error(body.message || body.msg || `验证码校验失败（错误码 ${body.code}）`);
    }
    return true;
  }

  private async authLoginCellphoneCaptcha(
    phone: string,
    captcha: string,
    countrycode = '86',
  ): Promise<AuthProfile & { cookie?: string }> {
    const { data: body, setCookie } = await this.rawGetFull<RawLoginBody>(
      `/login/cellphone?phone=${encodeURIComponent(phone)}&captcha=${encodeURIComponent(captcha)}&countrycode=${encodeURIComponent(countrycode)}&timestamp=${Date.now()}`,
    );
    return this.applyLoginResponse(body, setCookie, `听友 ${phone.slice(-4)}`);
  }

  private async authGuestLogin(): Promise<AuthProfile & { cookie?: string; guest?: boolean }> {
    const { data: body, setCookie } = await this.rawGetFull<RawLoginBody>(
      `/register/anonimous?timestamp=${Date.now()}`,
    );
    const code = Number(body?.code ?? body?.data?.code ?? 200);
    if (Number.isFinite(code) && code !== 200 && code !== 0) {
      throw new Error(body?.message || body?.msg || `游客登录失败（错误码 ${body?.code}）`);
    }
    const cookie =
      body?.cookie ?? body?.data?.cookie ?? this.normalizeSetCookie(setCookie) ?? undefined;
    if (!cookie) throw new Error('游客登录响应未返回 Cookie');
    this.saveCookie(cookie);
    const profile = extractProfile(body);
    const rawProfile = body?.data?.profile ?? body?.profile;
    const rawAccount = body?.data?.account ?? body?.account;
    const userId =
      profile?.userId ??
      (rawProfile?.userId !== undefined
        ? String(rawProfile.userId)
        : rawAccount?.id !== undefined
          ? String(rawAccount.id)
          : '0');
    const avatar = profile?.avatarUrl || rawProfile?.avatarUrl || '';
    return {
      userId,
      nickname: profile?.nickname || rawProfile?.nickname || '游客听众',
      ...(avatar ? { avatarUrl: toHttps(avatar) } : {}),
      signature: profile?.signature || rawProfile?.signature || '游客模式：仅本机保存临时会话',
      guest: true,
      cookie,
    };
  }

  private async authLoginStatus(): Promise<AuthProfile | null> {
    const body = await this.apiGet<RawLoginBody>(`/login/status?timestamp=${Date.now()}`);
    const code = Number(body?.code ?? body?.data?.code ?? 200);
    if (code !== 200) return null;
    const account = body?.data?.account ?? body?.account;
    const rawProfile = body?.data?.profile ?? body?.profile;
    // 游客会话：不返回正式账号资料，但本地持有匿名 Cookie（MUSIC_A）
    if (account?.anonimous && this.cookie && /(?:^|;\s*)MUSIC_A=/.test(this.cookie)) {
      const avatar = rawProfile?.avatarUrl ?? '';
      return {
        userId: String(account.id ?? rawProfile?.userId ?? '0'),
        nickname: rawProfile?.nickname || '游客听众',
        ...(avatar ? { avatarUrl: toHttps(avatar) } : {}),
        signature: rawProfile?.signature || '游客模式：仅本机保存临时会话',
        guest: true,
      };
    }
    return extractProfile(body);
  }

  private async authLogout(): Promise<void> {
    try {
      await this.apiGet<unknown>(`/logout?timestamp=${Date.now()}`);
    } finally {
      this.clearCookie();
    }
  }

  private async authRefresh(): Promise<boolean> {
    const body = await this.apiGet<RawLoginBody>(`/login/refresh?timestamp=${Date.now()}`);
    const cookie = body?.cookie ?? body?.data?.cookie;
    if (typeof cookie === 'string' && /(?:^|;\s*)MUSIC_U=/.test(cookie)) {
      this.saveCookie(cookie);
      return true;
    }
    return false;
  }
}
