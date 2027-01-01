/// <reference types="vite/client" />

export type NetFetchResult =
  | { ok: true; status: number; data: unknown; setCookie?: string[] }
  | { ok: false; status: number; error: string };

export type TrayPlayerCommand = 'toggle' | 'next' | 'prev';

export interface ForeverMusicBridge {
  platform: string;
  versions: {
    electron: string;
    chrome: string;
    node: string;
  };
  net: {
    fetchJson(payload: { base: string; path: string; timeoutMs?: number }): Promise<NetFetchResult>;
  };
  app: {
    getInfo(): Promise<{
      version: string;
      isPackaged: boolean;
      trusted?: boolean;
      platform?: string;
    }>;
  };
  /** 媒体磁盘缓存（音频文件 + 歌词缓存条目） */
  cache?: {
    stats(): Promise<{
      audio: { entries: number; bytes: number; maxBytes: number; maxEntries: number };
      lyrics: { entries: number; chars: number; maxChars: number; maxEntries: number };
    } | null>;
    audioGet(key: string): Promise<{
      found: boolean;
      key?: string;
      size?: number;
      mime?: string;
      title?: string;
      data?: Uint8Array;
    }>;
    audioPut(payload: { key: string; url: string; title?: string; mime?: string }): Promise<{
      ok: boolean;
      error?: string;
      key?: string;
      size?: number;
      evicted?: number;
    }>;
    audioRemove(key: string): Promise<boolean>;
    audioClear(): Promise<number>;
    lyricsGetAll(): Promise<Array<{ key: string; entry: unknown; chars: number; updatedAt: number }>>;
    lyricsPut(key: string, entry: unknown): Promise<{ stored: boolean; chars: number; evicted: number }>;
    lyricsDelete(key: string): Promise<boolean>;
    lyricsClear(): Promise<number>;
    clear(): Promise<{ audio: number; lyrics: number }>;
  };
  /** 歌曲下载到系统下载目录 */
  downloads?: {
    save(payload: { url: string; fileName: string }): Promise<{
      ok: boolean;
      path?: string;
      size?: number;
      error?: string;
    }>;
  };
  /** 无边框窗口控制（Windows 自绘标题栏） */
  window: {
    minimize(): Promise<boolean>;
    toggleMaximize(): Promise<boolean>;
    close(): Promise<boolean>;
    isMaximized(): Promise<boolean>;
    /** 关闭主窗口时最小化到系统托盘（false 则直接退出应用） */
    setCloseToTray?(enabled: boolean): Promise<boolean>;
    onStateChange(callback: (state: { maximized: boolean }) => void): () => void;
  };
  /** 系统托盘菜单下发的播放指令 */
  player: {
    onCommand(callback: (command: TrayPlayerCommand) => void): () => void;
  };
  /** 鼠标侧键 / 触控板后退手势（主进程 app-command 转发） */
  navigation?: {
    onBack(callback: () => void): () => void;
    onForward(callback: () => void): () => void;
  };
}

declare global {
  interface Window {
    /** 仅由 Electron preload 通过 contextBridge 注入；纯浏览器预览时为 undefined */
    foreverMusic?: ForeverMusicBridge;
  }
}
