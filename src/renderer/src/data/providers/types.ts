import type { LyricsProvider } from '@shared/lyrics';
import type { SourceChainResult } from '@shared/sources/chain';
import type {
  AuthProfile,
  HomeData,
  MusicAuthAdapter,
  Playlist,
  SearchResult,
  Song,
} from '../types';

/** 音质档位：与 SPlayer-Next 的 QualityLevel 保持一致 */
export type SourceQuality = 'lq' | 'sq' | 'hq' | 'lossless' | 'hi-res';
export const SOURCE_QUALITIES: readonly SourceQuality[] = ['lq', 'sq', 'hq', 'lossless', 'hi-res'];

export type PlatformId = 'netease' | 'qq' | 'kugou' | 'mock';

export interface SourceCapabilities {
  search: boolean;
  songDetail: boolean;
  playlist: boolean;
  home: boolean;
  stream: boolean;
  lyrics: boolean;
  auth: boolean;
  wordLyrics?: boolean;
  translation?: boolean;
  romaji?: boolean;
  lossless?: boolean;
  hiRes?: boolean;
}

export type ProbeStatus = 'available' | 'degraded' | 'unavailable' | 'simulated';

export interface SourceProbeResult {
  providerId: string;
  platform: PlatformId;
  label: string;
  /** 是否可正常提供服务（模拟源返回 true，但 simulated=true 会明确标注） */
  ok: boolean;
  simulated: boolean;
  status: ProbeStatus;
  latencyMs: number;
  checkedAt: number;
  /** 能力声明摘要 / 探测说明 */
  message?: string;
  capabilities?: SourceCapabilities;
}

export interface SourceSearchOptions {
  limit?: number;
  signal?: AbortSignal;
}

export interface SourceStreamOptions {
  quality?: SourceQuality;
  signal?: AbortSignal;
  /** 跳过本地已缓存 / 已解析的地址，强制重新取链 */
  forceRefresh?: boolean;
}

export interface SourceStreamResult {
  url: string;
  /** 实际命中的音质档位（或旧接口兜底） */
  quality: SourceQuality | 'legacy';
  isTrial: boolean;
  refreshAt?: number;
  providerId: string;
  platform: PlatformId;
  simulated?: boolean;
  degraded?: boolean;
  report?: SourceChainResult<string>;
  /** 附加诊断信息（例如是否触发了鉴权刷新 / 恢复重试） */
  meta?: Record<string, unknown>;
}

export interface ProviderProbeDetail {
  ok: boolean;
  latencyMs: number;
  message?: string;
  viaFallback?: boolean;
}

/**
 * 可插拔音源 provider 统一契约：
 * 搜索、歌曲详情、播放地址、歌词、音质映射、可用性探测与降级。
 * - 网易云 provider 走真实 API Enhanced 接口；
 * - QQ / 酷狗等第三方 provider 在缺少可靠接口依据时由模拟实现占位，simulated=true 且不编造任何接口路径。
 */
export interface MusicSourceProvider {
  readonly id: string;
  readonly platform: PlatformId;
  readonly label: string;
  /** 数值越大越先尝试 */
  readonly priority: number;
  /** 是否为模拟实现（未接入真实接口） */
  readonly simulated: boolean;
  readonly capabilities: SourceCapabilities;
  /** 请求音质档位 → 平台实际音质参数（模拟源为占位 token，不代表真实平台参数） */
  readonly qualityMap: Record<SourceQuality, string>;
  /** 音质映射说明（真实接口 / 模拟占位） */
  readonly qualityNote: string;
  /** 是否支持处理该歌曲 ID（用于聚合与流解析时快速路由，避免向不相关平台发请求） */
  canResolveId(songId: string): boolean;
  /** 快速探测可用性，不应抛错、不应触发全局降级状态 */
  probe(signal?: AbortSignal): Promise<SourceProbeResult>;
  search(query: string, options?: SourceSearchOptions): Promise<SearchResult>;
  getSong(songId: string, signal?: AbortSignal): Promise<Song | null>;
  getSongs(ids: string[], signal?: AbortSignal): Promise<Song[]>;
  getStreamUrl(songId: string, options?: SourceStreamOptions): Promise<SourceStreamResult>;
  getLyricProviders(songId?: string): LyricsProvider[];
  /** 浏览类可选能力（用于聚合适配器代理主源） */
  getHome?(): Promise<HomeData>;
  getPlaylist?(playlistId: string): Promise<Playlist | null>;
  getAllSongs?(): Promise<Song[]>;
  readonly hotSearches?: readonly string[];
  readonly auth?: MusicAuthAdapter;
  readonly demoFallbackActive?: boolean;
  getLastStreamReport?(): SourceChainResult<string> | null;
}

/** 将账号资料转换为统一的登录返回（各登录方式共用） */
export type SourceAuthResult = AuthProfile & { cookie?: string; guest?: boolean };
