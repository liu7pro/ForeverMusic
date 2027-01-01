import { contextBridge, ipcRenderer } from 'electron';

type Unsubscribe = () => void;

/**
 * 最小权限桥：只暴露经过白名单包装的只读能力，不把 ipcRenderer / require / process 交给页面。
 * 对应渲染进程类型声明见 src/renderer/src/env.d.ts。
 */
const bridge = Object.freeze({
  platform: process.platform,
  versions: Object.freeze({
    electron: process.versions.electron ?? '',
    chrome: process.versions.chrome ?? '',
    node: process.versions.node ?? '',
  }),
  net: Object.freeze({
    fetchJson: (payload: { base?: unknown; path?: unknown; timeoutMs?: unknown }) => {
      if (!payload || typeof payload !== 'object') {
        return Promise.reject(new TypeError('Invalid request payload'));
      }
      const { base, path: reqPath, timeoutMs } = payload;
      if (typeof base !== 'string' || typeof reqPath !== 'string') {
        return Promise.reject(new TypeError('base and path must be strings'));
      }
      return ipcRenderer.invoke('net:fetch-json', {
        base,
        path: reqPath,
        timeoutMs: typeof timeoutMs === 'number' ? timeoutMs : 8000,
      });
    },
  }),
  app: Object.freeze({
    getInfo: () => ipcRenderer.invoke('app:get-info'),
  }),
  /** 媒体磁盘缓存（音频 / 歌词） */
  cache: Object.freeze({
    stats: () => ipcRenderer.invoke('cache:stats'),
    audioGet: (key: string) => {
      if (typeof key !== 'string' || !key) return Promise.resolve({ found: false });
      return ipcRenderer.invoke('cache:audio-get', { key });
    },
    audioPut: (payload: { key?: unknown; url?: unknown; title?: unknown; mime?: unknown }) => {
      if (!payload || typeof payload !== 'object') {
        return Promise.resolve({ ok: false, error: 'Invalid cache payload' });
      }
      if (typeof payload.key !== 'string' || typeof payload.url !== 'string') {
        return Promise.resolve({ ok: false, error: 'key and url must be strings' });
      }
      return ipcRenderer.invoke('cache:audio-put', {
        key: payload.key,
        url: payload.url,
        title: typeof payload.title === 'string' ? payload.title : undefined,
        mime: typeof payload.mime === 'string' ? payload.mime : undefined,
      });
    },
    audioRemove: (key: string) => {
      if (typeof key !== 'string' || !key) return Promise.resolve(false);
      return ipcRenderer.invoke('cache:audio-remove', { key });
    },
    audioClear: () => ipcRenderer.invoke('cache:audio-clear'),
    lyricsGetAll: () => ipcRenderer.invoke('cache:lyrics-get-all'),
    lyricsPut: (key: string, entry: unknown) => {
      if (typeof key !== 'string' || !key) return Promise.resolve({ stored: false, chars: 0, evicted: 0 });
      return ipcRenderer.invoke('cache:lyrics-put', { key, entry });
    },
    lyricsDelete: (key: string) => {
      if (typeof key !== 'string' || !key) return Promise.resolve(false);
      return ipcRenderer.invoke('cache:lyrics-delete', { key });
    },
    lyricsClear: () => ipcRenderer.invoke('cache:lyrics-clear'),
    clear: () => ipcRenderer.invoke('cache:clear'),
  }),
  /** 歌曲下载到用户下载目录 */
  downloads: Object.freeze({
    save: (payload: { url?: unknown; fileName?: unknown }) => {
      if (!payload || typeof payload !== 'object' || typeof payload.url !== 'string' || typeof payload.fileName !== 'string') {
        return Promise.resolve({ ok: false, error: 'url and fileName must be strings' });
      }
      return ipcRenderer.invoke('download:song', { url: payload.url, fileName: payload.fileName });
    },
  }),
  window: Object.freeze({
    minimize: () => ipcRenderer.invoke('window:minimize'),
    toggleMaximize: () => ipcRenderer.invoke('window:toggle-maximize'),
    close: () => ipcRenderer.invoke('window:close'),
    isMaximized: () => ipcRenderer.invoke('window:is-maximized'),
    setCloseToTray: (enabled: boolean) => {
      if (typeof enabled !== 'boolean') return Promise.resolve(false);
      return ipcRenderer.invoke('window:set-close-to-tray', enabled);
    },
    onStateChange: (callback: (state: { maximized: boolean }) => void): Unsubscribe => {
      if (typeof callback !== 'function') return () => undefined;
      const listener = (_event: unknown, state: unknown) => {
        const maximized = Boolean(
          state && typeof state === 'object' && (state as { maximized?: unknown }).maximized,
        );
        callback({ maximized });
      };
      ipcRenderer.on('window:state', listener);
      return () => {
        ipcRenderer.removeListener('window:state', listener);
      };
    },
  }),
  player: Object.freeze({
    onCommand: (callback: (command: 'toggle' | 'next' | 'prev') => void): Unsubscribe => {
      if (typeof callback !== 'function') return () => undefined;
      const listener = (_event: unknown, command: unknown) => {
        if (command === 'toggle' || command === 'next' || command === 'prev') {
          callback(command);
        }
      };
      ipcRenderer.on('player:command', listener);
      return () => {
        ipcRenderer.removeListener('player:command', listener);
      };
    },
  }),
  /** 鼠标侧键 / 触控板后退手势转发的应用内导航指令 */
  navigation: Object.freeze({
    onBack: (callback: () => void): Unsubscribe => {
      if (typeof callback !== 'function') return () => undefined;
      const listener = () => callback();
      ipcRenderer.on('navigation:back', listener);
      return () => {
        ipcRenderer.removeListener('navigation:back', listener);
      };
    },
    onForward: (callback: () => void): Unsubscribe => {
      if (typeof callback !== 'function') return () => undefined;
      const listener = () => callback();
      ipcRenderer.on('navigation:forward', listener);
      return () => {
        ipcRenderer.removeListener('navigation:forward', listener);
      };
    },
  }),
});

contextBridge.exposeInMainWorld('foreverMusic', bridge);
