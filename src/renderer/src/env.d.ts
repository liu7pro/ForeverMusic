/// <reference types="vite/client" />

export type NetFetchResult =
  | { ok: true; status: number; data: unknown }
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
  /** 无边框窗口控制（Windows 自绘标题栏） */
  window: {
    minimize(): Promise<boolean>;
    toggleMaximize(): Promise<boolean>;
    close(): Promise<boolean>;
    isMaximized(): Promise<boolean>;
    onStateChange(callback: (state: { maximized: boolean }) => void): () => void;
  };
  /** 系统托盘菜单下发的播放指令 */
  player: {
    onCommand(callback: (command: TrayPlayerCommand) => void): () => void;
  };
}

declare global {
  interface Window {
    /** 仅由 Electron preload 通过 contextBridge 注入；纯浏览器预览时为 undefined */
    foreverMusic?: ForeverMusicBridge;
  }
}
