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
  window: Object.freeze({
    minimize: () => ipcRenderer.invoke('window:minimize'),
    toggleMaximize: () => ipcRenderer.invoke('window:toggle-maximize'),
    close: () => ipcRenderer.invoke('window:close'),
    isMaximized: () => ipcRenderer.invoke('window:is-maximized'),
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
});

contextBridge.exposeInMainWorld('foreverMusic', bridge);
