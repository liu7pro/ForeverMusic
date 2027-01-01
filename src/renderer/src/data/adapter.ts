import { MockMusicAdapter } from './mock/mockAdapter';
import { NeteaseAdapter } from './netease/neteaseAdapter';
import type { MusicAdapter } from './types';

export type AdapterKind = 'mock' | 'netease';

export interface AdapterConfig {
  kind: AdapterKind;
  apiBase: string;
}

const KIND_KEY = 'forever-music:adapter';
const API_BASE_KEY = 'forever-music:api-base';
export const DEFAULT_API_BASE = 'http://127.0.0.1:3000';

function defaultKind(): AdapterKind {
  const envKind = import.meta.env.VITE_ADAPTER;
  return envKind === 'netease' ? 'netease' : 'mock';
}

export function getAdapterConfig(): AdapterConfig {
  const envBase = import.meta.env.VITE_API_BASE;
  try {
    const storedKind = window.localStorage.getItem(KIND_KEY);
    const storedBase = window.localStorage.getItem(API_BASE_KEY);
    return {
      kind: storedKind === 'netease' || storedKind === 'mock' ? storedKind : defaultKind(),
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
  if (config.kind === 'netease') {
    return new NeteaseAdapter(config.apiBase || DEFAULT_API_BASE);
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
