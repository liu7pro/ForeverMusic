import type { LyricsProvider } from '@shared/lyrics';
import type { SourceChainResult } from '@shared/sources/chain';

/** 登录成功后的账号资料（真实网易云登录与演示登录共用） */
export interface AuthProfile {
  userId?: string;
  nickname: string;
  avatarUrl?: string;
  signature?: string;
  /** 游客登录（匿名 Cookie 会话） */
  guest?: boolean;
}

export type QrLoginCode = 800 | 801 | 802 | 803;

/** 二维码登录轮询结果：800 过期 / 801 待扫码 / 802 待确认 / 803 成功 */
export interface QrLoginState {
  code: QrLoginCode;
  state: 'expired' | 'waiting' | 'scanned' | 'success';
  message?: string;
  cookie?: string;
  nickname?: string;
  avatarUrl?: string;
}

/** 真实账号登录能力（mock 适配器不提供，走演示登录） */
export interface MusicAuthAdapter {
  qrKey(): Promise<string>;
  qrCreate(key: string): Promise<{ qrurl: string; qrimg?: string }>;
  qrCheck(key: string): Promise<QrLoginState>;
  loginCellphone(phone: string, password: string, countrycode?: string): Promise<AuthProfile & { cookie?: string }>;
  /** 邮箱 + 密码登录（/login?email=&password=） */
  loginEmail(email: string, password: string): Promise<AuthProfile & { cookie?: string }>;
  /** 发送手机验证码（/captcha/sent?phone=&ctcode=） */
  sendCaptcha(phone: string, ctcode?: string): Promise<{ sent: boolean; message?: string }>;
  /** 校验手机验证码（/captcha/verify?phone=&captcha=&ctcode=） */
  verifyCaptcha(phone: string, captcha: string, ctcode?: string): Promise<boolean>;
  /** 手机号 + 验证码登录（/login/cellphone?phone=&captcha=&countrycode=） */
  loginCellphoneCaptcha(
    phone: string,
    captcha: string,
    countrycode?: string,
  ): Promise<AuthProfile & { cookie?: string }>;
  /** 游客登录：调用 /register/anonimous 获取匿名 Cookie 会话 */
  guestLogin(): Promise<AuthProfile & { cookie?: string; guest?: boolean }>;
  loginStatus(): Promise<AuthProfile | null>;
  logout(): Promise<void>;
  refresh(): Promise<boolean>;
}

export interface Artist {
  id: string;
  name: string;
  alias?: string;
  description?: string;
  tags?: string[];
  /** 多源聚合时的来源平台 / 展示名 / 是否为未接入真实接口的模拟源 */
  source?: string;
  sourceLabel?: string;
  simulated?: boolean;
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
  /** 多源聚合时的来源平台 / 展示名 / 是否为未接入真实接口的模拟源 */
  source?: string;
  sourceLabel?: string;
  simulated?: boolean;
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
  source?: string;
  sourceLabel?: string;
  simulated?: boolean;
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
  /**
   * 返回可用的歌词数据源；调用方（歌词服务）会再按 priority 降序稳定排序并依次降级。
   * 多源聚合适配器可根据 songId 的来源前缀只返回对应平台的歌词源，避免跨平台误请求。
   */
  getLyricProviders(songId?: string): LyricsProvider[];
  /** 返回可直接交给 HTMLAudioElement 的音频地址（可内部实现多音源优先级链） */
  getStreamUrl(songId: string, quality?: string): Promise<string>;
  /** 可选：最近一次音源解析的逐源诊断（命中 / 耗时 / 尝试次数），供调试与测试使用 */
  getLastStreamReport?(): SourceChainResult<string> | null;
  /** 可选：是否启用多版本歌词校验与自动平移选优（多源聚合模式） */
  readonly supportsMultiVersionLyrics?: boolean;
  /** 可选：真实音源不可用 / 受限时自动退回内置演示数据 */
  readonly demoFallbackActive?: boolean;
  /** 可选：真实账号登录能力；不提供时登录页使用演示登录 */
  readonly auth?: MusicAuthAdapter;
}
