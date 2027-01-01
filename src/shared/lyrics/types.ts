/**
 * 歌词领域模型（与 UI、数据源完全解耦）。
 * 所有时间单位均为毫秒，便于与音频 currentTime 直接换算。
 */

export interface LyricWord {
  text: string;
  start: number;
  end: number;
}

export interface LyricLine {
  index: number;
  start: number;
  end: number;
  text: string;
  /** 存在时表示该行具备逐字时间轴（YRC / QRC / 增强 LRC） */
  words?: LyricWord[];
  translation?: string;
  romaji?: string;
}

export type LyricDocumentKind = 'synced' | 'unsynced' | 'instrumental' | 'empty';
export type LyricFormat = 'yrc' | 'qrc' | 'ttml' | 'enhanced-lrc' | 'lrc' | 'none';

export interface ParsedLyrics {
  kind: LyricDocumentKind;
  format: LyricFormat;
  lines: LyricLine[];
  wordSynced: boolean;
  hasTranslation: boolean;
  hasRomaji: boolean;
  meta: Record<string, string>;
  warnings: string[];
  /** 无时间轴时的纯文本 */
  plainText: string;
  /** 多版本校验后自动平移的总偏移量（毫秒，正数表示整体延后） */
  timeShiftMs?: number;
}

/** 网易云 /lyric/new 与 /lyric 接口的歌词数据形态（宽松兼容） */
export interface RawLyricPayload {
  lrc?: { lyric?: string; version?: number } | null;
  klyric?: { lyric?: string; version?: number } | null;
  tlyric?: { lyric?: string; version?: number } | null;
  romalrc?: { lyric?: string; version?: number } | null;
  yrc?: { lyric?: string; version?: number } | null;
  ytlrc?: { lyric?: string; version?: number } | null;
  yromalrc?: { lyric?: string; version?: number } | null;
  /** 兼容携带 QRC 文本的数据源 */
  qrc?: { lyric?: string; version?: number } | null;
  /** TTML（定时文本标记语言）歌词，支持第三方 / 多平台来源直接返回文本或 { lyric } 结构 */
  ttml?: { lyric?: string; version?: number } | string | null;
  pureMusic?: boolean;
  noLyric?: boolean;
  /** 网易云等接口的业务状态码（200 成功；404 无歌词；5xx 上游异常） */
  code?: number;
  msg?: string;
  message?: string;
}

/** 上游标记字段兼容布尔 / 数字 / 字符串形态，避免 `pureMusic: 1` 之类被漏判 */
export function isLyricFlagEnabled(value: unknown): boolean {
  return value === true || value === 1 || value === '1' || value === 'true';
}

/** 任意时刻的歌词时间轴快照 */
export interface LyricFrame {
  activeIndex: number;
  activeWordIndex: number;
  lineProgress: number;
  wordProgress: number;
  beforeFirst: boolean;
  afterLast: boolean;
}
