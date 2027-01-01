import { MockMusicAdapter } from './mock/mockAdapter';
import { NeteaseAdapter } from './netease/neteaseAdapter';
import { createMultiSourceAdapter } from './providers/multiAdapter';
import type { MusicAdapter } from './types';

export type AdapterKind = 'mock' | 'netease' | 'multi';

export interface AdapterConfig {
  kind: AdapterKind;
  apiBase: string;
}

const KIND_KEY = 'forever-music:adapter';
const API_BASE_KEY = 'forever-music:api-base';
export const DEFAULT_API_BASE = 'http://127.0.0.1:3000';

function normalizeKind(value: string | null | undefined): AdapterKind | null {
  return value === 'mock' || value === 'netease' || value === 'multi' ? value : null;
}

function defaultKind(): AdapterKind {
  const envKind = normalizeKind(import.meta.env.VITE_ADAPTER);
  return envKind ?? 'mock';
}

export function getAdapterConfig(): AdapterConfig {
  const envBase = import.meta.env.VITE_API_BASE;
  try {
    const storedKind = window.localStorage.getItem(KIND_KEY);
    const storedBase = window.localStorage.getItem(API_BASE_KEY);
    return {
      kind: normalizeKind(storedKind) ?? defaultKind(),
      apiBase: storedBase || (typeof envBase === 'string' && envBase ? envBase : DEFAULT_API_BASE),
    };
  } catch {
    return { kind: defaultKind(), apiBase: DEFAULT_API_BASE };
  }
}

export function saveAdapterConfig(config: AdapterConfig): void {
  try {
    window.localStorage.setItem(KIND_KEY, config.kind);
    window.localStorage.setItem(API_BASE_KEY, config.apiBase.trim());
  } catch {
    // 隐私模式下 localStorage 不可用时忽略，配置仅在当前会话内存中无法持久化
  }
}

let currentAdapter: MusicAdapter | null = null;
let currentConfigSignature = '';

function buildAdapter(config: AdapterConfig): MusicAdapter {
  const base = config.apiBase || DEFAULT_API_BASE;
  if (config.kind === 'netease') {
    return new NeteaseAdapter(base);
  }
  if (config.kind === 'multi') {
    return createMultiSourceAdapter(base);
  }
  return new MockMusicAdapter();
}

/**
 * 全局适配器入口。UI 与歌词模块只通过该工厂获取 MusicAdapter，
 * 修改数据源只需实现 MusicAdapter 或在设置面板切换。
 */
export function getMusicAdapter(): MusicAdapter {
  const config = getAdapterConfig();
  const signature = `${config.kind}|${config.apiBase}`;
  if (!currentAdapter || signature !== currentConfigSignature) {
    currentAdapter = buildAdapter(config);
    currentConfigSignature = signature;
  }
  return currentAdapter;
}

/** 设置保存后调用：下一次 getMusicAdapter 会按新配置重建 */
export function invalidateMusicAdapter(): void {
  currentAdapter = null;
  currentConfigSignature = '';
}

/**
 * 数据源作用域：用于歌词缓存 key 隔离，避免 mock 与网易云（或不同 API 地址）之间串缓存。
 * 与适配器工厂使用同一份配置签名。
 */
export function getAdapterScope(): string {
  const config = getAdapterConfig();
  return `${config.kind}|${config.apiBase.trim() || DEFAULT_API_BASE}`;
}
