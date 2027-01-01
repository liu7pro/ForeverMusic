import { useSyncExternalStore } from 'react';

export type PlaybackQuality = 'lq' | 'sq' | 'hq' | 'lossless' | 'hi-res';
export type DefaultRepeatMode = 'off' | 'all' | 'one';
export type LyricFontSize = 'sm' | 'md' | 'lg';

export interface AppSettings {
  /** 播放 / 下载音质（网易云接口 level 映射） */
  quality: PlaybackQuality;
  /** 启动时默认音量（0~1） */
  defaultVolume: number;
  /** 启动时默认循环模式 */
  defaultRepeatMode: DefaultRepeatMode;
  /** 启动后自动播放默认队列 */
  autoPlayOnStart: boolean;
  /** 歌词显示 */
  showTranslation: boolean;
  showRomaji: boolean;
  lyricFontSize: LyricFontSize;
  /** 播放时歌词自动滚动跟随当前行 */
  lyricFollow: boolean;
  /** 点击歌词行跳转到对应进度 */
  lyricClickSeek: boolean;
  /** 歌词时间轴全局偏移（毫秒，正数表示整体延后） */
  lyricOffsetMs: number;
  /** 外观 */
  reduceMotion: boolean;
  /** 缓存与下载 */
  autoCacheAudio: boolean;
  downloadQuality: PlaybackQuality;
  /** 系统与窗口 */
  closeToTray: boolean;
  /** 快捷键 */
  hotkeysEnabled: boolean;
  seekStepSeconds: number;
}

export const DEFAULT_SETTINGS: AppSettings = {
  quality: 'hq',
  defaultVolume: 0.72,
  defaultRepeatMode: 'all',
  autoPlayOnStart: false,
  showTranslation: true,
  showRomaji: true,
  lyricFontSize: 'md',
  lyricFollow: true,
  lyricClickSeek: true,
  lyricOffsetMs: 0,
  reduceMotion: false,
  autoCacheAudio: true,
  downloadQuality: 'hq',
  closeToTray: true,
  hotkeysEnabled: true,
  seekStepSeconds: 5,
};

export const SETTINGS_STORAGE_KEY = 'forever-music:settings:v1';

const QUALITIES: readonly PlaybackQuality[] = ['lq', 'sq', 'hq', 'lossless', 'hi-res'];
const REPEAT_MODES: readonly DefaultRepeatMode[] = ['off', 'all', 'one'];
const FONT_SIZES: readonly LyricFontSize[] = ['sm', 'md', 'lg'];
const SEEK_STEPS: readonly number[] = [5, 10, 15];

function isQuality(value: unknown): value is PlaybackQuality {
  return typeof value === 'string' && (QUALITIES as readonly string[]).includes(value);
}

function isRepeatMode(value: unknown): value is DefaultRepeatMode {
  return typeof value === 'string' && (REPEAT_MODES as readonly string[]).includes(value);
}

function isFontSize(value: unknown): value is LyricFontSize {
  return typeof value === 'string' && (FONT_SIZES as readonly string[]).includes(value);
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function asBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

/** 逐项校验 localStorage 中读取的配置，任何非法字段回退到默认值 */
export function sanitizeSettings(input: unknown): AppSettings {
  const raw = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
  const d = DEFAULT_SETTINGS;
  return {
    quality: isQuality(raw.quality) ? raw.quality : d.quality,
    defaultVolume: clampNumber(raw.defaultVolume, 0, 1, d.defaultVolume),
    defaultRepeatMode: isRepeatMode(raw.defaultRepeatMode) ? raw.defaultRepeatMode : d.defaultRepeatMode,
    autoPlayOnStart: asBoolean(raw.autoPlayOnStart, d.autoPlayOnStart),
    showTranslation: asBoolean(raw.showTranslation, d.showTranslation),
    showRomaji: asBoolean(raw.showRomaji, d.showRomaji),
    lyricFontSize: isFontSize(raw.lyricFontSize) ? raw.lyricFontSize : d.lyricFontSize,
    lyricFollow: asBoolean(raw.lyricFollow, d.lyricFollow),
    lyricClickSeek: asBoolean(raw.lyricClickSeek, d.lyricClickSeek),
    // 偏移限制在 ±1000ms，按 10ms 取整
    lyricOffsetMs: Math.round(clampNumber(raw.lyricOffsetMs, -1000, 1000, d.lyricOffsetMs) / 10) * 10,
    reduceMotion: asBoolean(raw.reduceMotion, d.reduceMotion),
    autoCacheAudio: asBoolean(raw.autoCacheAudio, d.autoCacheAudio),
    downloadQuality: isQuality(raw.downloadQuality) ? raw.downloadQuality : d.downloadQuality,
    closeToTray: asBoolean(raw.closeToTray, d.closeToTray),
    hotkeysEnabled: asBoolean(raw.hotkeysEnabled, d.hotkeysEnabled),
    seekStepSeconds: SEEK_STEPS.includes(Number(raw.seekStepSeconds))
      ? Number(raw.seekStepSeconds)
      : d.seekStepSeconds,
  };
}

function loadSettings(): AppSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_SETTINGS };
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return sanitizeSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

let currentSettings: AppSettings = loadSettings();
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

function persist(): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(currentSettings));
    }
  } catch {
    // 隐私模式 / 存储空间不足时仅在本次会话内生效
  }
}

export function getSettings(): AppSettings {
  return currentSettings;
}

export function updateSettings(patch: Partial<AppSettings>): AppSettings {
  const next = sanitizeSettings({ ...currentSettings, ...patch });
  const changed = (Object.keys(next) as Array<keyof AppSettings>).some((key) => next[key] !== currentSettings[key]);
  if (!changed) return currentSettings;
  currentSettings = next;
  persist();
  emit();
  return currentSettings;
}

export function resetSettings(): AppSettings {
  currentSettings = { ...DEFAULT_SETTINGS };
  persist();
  emit();
  return currentSettings;
}

export function subscribeSettings(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useSettings(): AppSettings {
  return useSyncExternalStore(subscribeSettings, getSettings, getSettings);
}

/** 音质选项展示元数据（与网易云接口 level 映射一致） */
export const QUALITY_OPTIONS: ReadonlyArray<{ value: PlaybackQuality; label: string; hint: string }> = [
  { value: 'lq', label: 'LQ', hint: '标准音质 · standard' },
  { value: 'sq', label: 'SQ', hint: '较高音质 · higher' },
  { value: 'hq', label: 'HQ', hint: '极高音质 · exhigh（默认）' },
  { value: 'lossless', label: '无损', hint: 'Lossless · lossless' },
  { value: 'hi-res', label: 'Hi-Res', hint: 'Hi-Res · hires' },
];
