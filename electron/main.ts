import {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  nativeImage,
  shell,
  Tray,
  type IpcMainInvokeEvent,
  type MenuItemConstructorOptions,
} from 'electron';
import path from 'node:path';
import { promises as fsp } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MediaStore } from './mediaStore';

const APP_NAME = 'ForeverMusic';
const WINDOWS_APP_ID = 'com.forevermusic.desktop';
const DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL;
const MAX_AUDIO_CACHE_BYTES = 100 * 1024 * 1024;
const MAX_DOWNLOAD_BYTES = 200 * 1024 * 1024;

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let closeToTrayPreference = true;
let mediaStore: MediaStore | null = null;

async function getMediaStore(): Promise<MediaStore> {
  if (!mediaStore) {
    mediaStore = new MediaStore(path.join(app.getPath('userData'), 'media-cache'));
  }
  await mediaStore.init();
  return mediaStore;
}

function decodeDataUrl(url: string, maxBytes: number): { data: Uint8Array; mime?: string } {
  const comma = url.indexOf(',');
  if (comma < 0) throw new Error('无效的 data URL');
  const meta = url.slice(5, comma);
  const payload = url.slice(comma + 1);
  const isBase64 = /;base64/i.test(meta);
  const mime = meta.split(';')[0] || undefined;
  const buffer = isBase64 ? Buffer.from(payload, 'base64') : Buffer.from(decodeURIComponent(payload), 'utf8');
  if (buffer.byteLength > maxBytes) throw new Error('媒体数据超过大小限制');
  return { data: new Uint8Array(buffer), mime };
}

/**
 * 受控的媒体字节读取：
 * - 只允许 http/https（无凭据）或应用自带相对资源（audio/、covers/ 下的静态文件）；
 * - 拒绝任意本地文件路径与路径穿越；限制响应体大小与超时。
 */
async function loadMediaBytes(url: string, maxBytes: number): Promise<{ data: Uint8Array; mime?: string }> {
  const trimmed = String(url ?? '').trim();
  if (!trimmed) throw new Error('媒体地址为空');
  if (trimmed.startsWith('data:')) return decodeDataUrl(trimmed, maxBytes);

  if (/^https?:\/\//i.test(trimmed)) {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('仅支持 http/https 媒体地址');
    }
    if (parsed.username || parsed.password) throw new Error('媒体地址不允许包含凭据');
    const response = await fetch(parsed, {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) throw new Error(`上游媒体请求失败（HTTP ${response.status}）`);
    const finalUrl = response.url ? new URL(response.url) : parsed;
    if (finalUrl.protocol !== 'http:' && finalUrl.protocol !== 'https:') {
      throw new Error('上游重定向到了不支持的协议');
    }
    const lengthHeader = Number(response.headers.get('content-length') ?? '0');
    if (Number.isFinite(lengthHeader) && lengthHeader > maxBytes) {
      throw new Error('媒体文件超过大小限制');
    }
    const arrayBuffer = await response.arrayBuffer();
    if (arrayBuffer.byteLength > maxBytes) throw new Error('媒体文件超过大小限制');
    return {
      data: new Uint8Array(arrayBuffer),
      mime: response.headers.get('content-type')?.split(';')[0] || undefined,
    };
  }

  // 应用相对静态资源（例如 ./audio/s-001.mp3），只允许 audio/ 与 covers/
  const relative = trimmed.replace(/^\.?\//, '');
  if (!/^(audio|covers)\//.test(relative) || relative.includes('..') || path.isAbsolute(relative)) {
    throw new Error('不支持的媒体地址');
  }
  if (DEV_SERVER_URL) {
    const target = new URL(relative, DEV_SERVER_URL.endsWith('/') ? DEV_SERVER_URL : `${DEV_SERVER_URL}/`);
    const response = await fetch(target, { signal: AbortSignal.timeout(30_000) });
    if (!response.ok) throw new Error(`读取开发资源失败（HTTP ${response.status}）`);
    const arrayBuffer = await response.arrayBuffer();
    if (arrayBuffer.byteLength > maxBytes) throw new Error('媒体文件超过大小限制');
    return {
      data: new Uint8Array(arrayBuffer),
      mime: response.headers.get('content-type')?.split(';')[0] || undefined,
    };
  }
  const rendererRoot = path.resolve(__dirname, '..', 'dist', 'renderer');
  const target = path.resolve(rendererRoot, relative);
  const rel = path.relative(rendererRoot, target);
  if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('非法资源路径');
  const stat = await fsp.stat(target);
  if (!stat.isFile() || stat.size > maxBytes) throw new Error('媒体文件无效或超过大小限制');
  const buffer = await fsp.readFile(target);
  const ext = path.extname(target).toLowerCase();
  const mime =
    ext === '.mp3'
      ? 'audio/mpeg'
      : ext === '.flac'
        ? 'audio/flac'
        : ext === '.m4a'
          ? 'audio/mp4'
          : ext === '.wav'
            ? 'audio/wav'
            : ext === '.ogg'
              ? 'audio/ogg'
              : undefined;
  return { data: new Uint8Array(buffer), mime };
}

/** 开发环境使用项目根目录 build/，打包后使用 extraResources 复制到 resources/build/ 的图标 */
function resourcePath(...segments: string[]): string {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'build', ...segments);
  }
  return path.join(__dirname, '..', 'build', ...segments);
}

/** 仅信任来自打包页面（file://…/dist/renderer）或本地 Vite 开发服务器的 IPC 调用 */
function isTrustedSender(event: IpcMainInvokeEvent): boolean {
  const frameUrl = event.senderFrame?.url ?? '';
  if (DEV_SERVER_URL && frameUrl.startsWith(DEV_SERVER_URL)) return true;
  if (frameUrl.startsWith('file://')) {
    try {
      const cleanUrl = frameUrl.split('#')[0].split('?')[0];
      const filePath = path.resolve(fileURLToPath(cleanUrl));
      const rendererRoot = path.resolve(__dirname, '..', 'dist', 'renderer');
      const relative = path.relative(rendererRoot, filePath);
      return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
    } catch {
      return false;
    }
  }
  return false;
}

function windowForEvent(event: IpcMainInvokeEvent): BrowserWindow | null {
  return BrowserWindow.fromWebContents(event.sender);
}

function sendWindowState(win: BrowserWindow): void {
  if (win.isDestroyed() || win.webContents.isDestroyed()) return;
  win.webContents.send('window:state', { maximized: win.isMaximized() });
}

function showMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  sendWindowState(mainWindow);
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1380,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    show: false,
    // 无边框窗口：标题栏与最小化 / 最大化 / 关闭按钮由渲染进程自绘，贴合 Material 视觉
    frame: false,
    thickFrame: true,
    roundedCorners: true,
    backgroundColor: '#F6F3EC',
    title: APP_NAME,
    icon: process.platform === 'win32' ? resourcePath('icon.ico') : undefined,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
      devTools: !app.isPackaged,
      backgroundThrottling: true,
    },
  });
  mainWindow = win;
  win.setMenuBarVisibility(false);

  win.once('ready-to-show', () => {
    win.show();
    sendWindowState(win);
  });

  win.on('maximize', () => sendWindowState(win));
  win.on('unmaximize', () => sendWindowState(win));
  win.on('restore', () => sendWindowState(win));

  // 点击关闭按钮时默认隐藏到系统托盘（音乐保持播放）；可在设置中关闭「关闭到托盘」改为直接退出
  win.on('close', (event) => {
    if (!isQuitting && tray && closeToTrayPreference) {
      event.preventDefault();
      win.hide();
    }
  });

  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });

  // 禁止任意新窗口与站外导航；外链只交给系统浏览器
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (DEV_SERVER_URL && url.startsWith(DEV_SERVER_URL)) return;
    if (url.startsWith('file://')) return;
    event.preventDefault();
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
  });

  // Windows 鼠标侧键 / 触控板后退手势：交给渲染进程路由统一处理，
  // 这样能从歌词页退出并恢复进入前页面的滚动位置（而不是只回退 hash）。
  win.on('app-command', (_event, command) => {
    if (win.webContents.isDestroyed()) return;
    if (command === 'browser-backward') {
      win.webContents.send('navigation:back');
    } else if (command === 'browser-forward') {
      win.webContents.send('navigation:forward');
    }
  });

  // 开发环境：F12 / Ctrl+Shift+I 打开 DevTools（生产构建 devTools 已被禁用）
  if (!app.isPackaged) {
    win.webContents.on('before-input-event', (event, input) => {
      const isDevToolsKey =
        input.type === 'keyDown' &&
        (input.key === 'F12' || (input.control && input.shift && input.key.toLowerCase() === 'i'));
      if (isDevToolsKey) {
        win.webContents.toggleDevTools();
        event.preventDefault();
      }
    });
  }

  if (DEV_SERVER_URL) {
    void win.loadURL(DEV_SERVER_URL);
  } else {
    void win.loadFile(path.join(__dirname, '..', 'dist', 'renderer', 'index.html'));
  }
}

function sendPlayerCommand(command: 'toggle' | 'next' | 'prev'): void {
  if (!mainWindow || mainWindow.isDestroyed() || mainWindow.webContents.isDestroyed()) return;
  mainWindow.webContents.send('player:command', command);
}

/** Windows 系统托盘：显示主窗口、控制播放与真正退出 */
function createTray(): void {
  if (tray) return;
  try {
    const trayIconPath = resourcePath('tray.ico');
    let image = nativeImage.createFromPath(trayIconPath);
    if (image.isEmpty()) {
      image = nativeImage.createFromPath(resourcePath('icon.ico'));
    }
    if (image.isEmpty()) {
      throw new Error(`找不到托盘图标：${trayIconPath}`);
    }
    tray = new Tray(image);
    tray.setToolTip(`${APP_NAME} · 把今晚，留给一首歌`);

    const template: MenuItemConstructorOptions[] = [
      { label: `显示 ${APP_NAME}`, click: () => showMainWindow() },
      { type: 'separator' },
      { label: '播放 / 暂停', click: () => sendPlayerCommand('toggle') },
      { label: '上一首', click: () => sendPlayerCommand('prev') },
      { label: '下一首', click: () => sendPlayerCommand('next') },
      { type: 'separator' },
      {
        label: `退出 ${APP_NAME}`,
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ];
    tray.setContextMenu(Menu.buildFromTemplate(template));
    tray.on('click', () => showMainWindow());
    tray.on('double-click', () => showMainWindow());
  } catch (error) {
    tray = null;
    console.warn(
      `[${APP_NAME}] 无法创建系统托盘图标：`,
      error instanceof Error ? error.message : error,
    );
  }
}

function registerIpcHandlers(): void {
  ipcMain.handle('app:get-info', (event) => {
    if (!isTrustedSender(event)) {
      return { version: '0.0.0', isPackaged: app.isPackaged, trusted: false, platform: process.platform };
    }
    return {
      version: app.getVersion(),
      isPackaged: app.isPackaged,
      trusted: true,
      platform: process.platform,
    };
  });

  // -------------------------------------------------------------------------
  // 无边框窗口控制
  // -------------------------------------------------------------------------
  ipcMain.handle('window:minimize', (event) => {
    if (!isTrustedSender(event)) return false;
    windowForEvent(event)?.minimize();
    return true;
  });

  ipcMain.handle('window:toggle-maximize', (event) => {
    if (!isTrustedSender(event)) return false;
    const win = windowForEvent(event);
    if (!win) return false;
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
    sendWindowState(win);
    return win.isMaximized();
  });

  ipcMain.handle('window:close', (event) => {
    if (!isTrustedSender(event)) return false;
    windowForEvent(event)?.close();
    return true;
  });

  ipcMain.handle('window:is-maximized', (event) => {
    if (!isTrustedSender(event)) return false;
    return windowForEvent(event)?.isMaximized() ?? false;
  });

  ipcMain.handle('window:set-close-to-tray', (event, enabled: unknown) => {
    if (!isTrustedSender(event)) return false;
    if (typeof enabled !== 'boolean') return false;
    closeToTrayPreference = enabled;
    return true;
  });

  /**
   * 受限的 JSON 请求代理：仅允许 http/https、GET、无凭据 URL、路径必须是绝对路径且不含 ..
   * 响应体限制 8MB，超时上限 15s。渲染进程永远拿不到任意网络/文件能力。
   */
  ipcMain.handle('net:fetch-json', async (event, payload: unknown) => {
    if (!isTrustedSender(event)) {
      return { ok: false, status: 0, error: '不受信任的调用来源' };
    }
    if (!payload || typeof payload !== 'object') {
      return { ok: false, status: 0, error: '无效的请求参数' };
    }
    const {
      base,
      path: reqPath,
      timeoutMs,
    } = payload as {
      base?: unknown;
      path?: unknown;
      timeoutMs?: unknown;
    };
    if (typeof base !== 'string' || typeof reqPath !== 'string') {
      return { ok: false, status: 0, error: 'base 与 path 必须为字符串' };
    }
    let baseUrl: URL;
    try {
      baseUrl = new URL(base);
    } catch {
      return { ok: false, status: 0, error: 'API 地址格式不正确' };
    }
    if (baseUrl.protocol !== 'http:' && baseUrl.protocol !== 'https:') {
      return { ok: false, status: 0, error: '仅支持 http/https 协议' };
    }
    if (baseUrl.username || baseUrl.password) {
      return { ok: false, status: 0, error: 'API 地址不允许包含凭据' };
    }
    if (!reqPath.startsWith('/') || reqPath.startsWith('//') || reqPath.includes('..')) {
      return { ok: false, status: 0, error: '非法请求路径' };
    }
    let target: URL;
    try {
      target = new URL(reqPath, baseUrl.origin);
    } catch {
      return { ok: false, status: 0, error: '无法构造请求地址' };
    }
    if (target.origin !== baseUrl.origin) {
      return { ok: false, status: 0, error: '请求路径不允许跳出 API 源' };
    }
    const timeout =
      typeof timeoutMs === 'number' && Number.isFinite(timeoutMs)
        ? Math.min(15000, Math.max(1000, Math.round(timeoutMs)))
        : 8000;

    try {
      const response = await fetch(target, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        redirect: 'follow',
        signal: AbortSignal.timeout(timeout),
      });
      const text = await response.text();
      if (text.length > 8 * 1024 * 1024) {
        return { ok: false, status: response.status, error: '响应体过大（超过 8MB）' };
      }
      if (!response.ok) {
        return {
          ok: false,
          status: response.status,
          error: `上游接口返回 HTTP ${response.status}`,
        };
      }
      try {
        const headersWithCookie = response.headers as unknown as { getSetCookie?: () => string[] };
        const setCookie =
          typeof headersWithCookie.getSetCookie === 'function' ? headersWithCookie.getSetCookie() : [];
        return {
          ok: true,
          status: response.status,
          data: JSON.parse(text) as unknown,
          ...(Array.isArray(setCookie) && setCookie.length ? { setCookie } : {}),
        };
      } catch {
        return { ok: false, status: response.status, error: '上游返回的不是有效 JSON' };
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const isTimeout =
        error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
      return {
        ok: false,
        status: 0,
        error: isTimeout ? `上游请求超时（${timeout} ms）` : `网络请求失败：${message}`,
      };
    }
  });

  // -------------------------------------------------------------------------
  // 媒体磁盘缓存（音频 / 歌词）与歌曲下载
  // -------------------------------------------------------------------------
  ipcMain.handle('cache:stats', async (event) => {
    if (!isTrustedSender(event)) return null;
    try {
      return await (await getMediaStore()).stats();
    } catch {
      return null;
    }
  });

  ipcMain.handle('cache:audio-get', async (event, payload: unknown) => {
    if (!isTrustedSender(event)) return { found: false };
    const key = (payload as { key?: unknown } | null)?.key;
    if (typeof key !== 'string' || !key.trim()) return { found: false };
    try {
      return await (await getMediaStore()).audioGet(key);
    } catch {
      return { found: false };
    }
  });

  ipcMain.handle('cache:audio-put', async (event, payload: unknown) => {
    if (!isTrustedSender(event)) return { ok: false, error: '不受信任的调用来源' };
    if (!payload || typeof payload !== 'object') return { ok: false, error: '无效的缓存参数' };
    const { key, url, title, mime } = payload as {
      key?: unknown;
      url?: unknown;
      title?: unknown;
      mime?: unknown;
    };
    if (typeof key !== 'string' || !key.trim() || typeof url !== 'string') {
      return { ok: false, error: '缓存 key 与媒体地址必须为字符串' };
    }
    try {
      const media = await loadMediaBytes(url, MAX_AUDIO_CACHE_BYTES);
      const stored = await (await getMediaStore()).audioPut({
        key,
        data: media.data,
        ...(typeof mime === 'string' && mime ? { mime } : media.mime ? { mime: media.mime } : {}),
        ...(typeof title === 'string' && title ? { title } : {}),
      });
      return { ok: true, ...stored };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : '写入音频缓存失败' };
    }
  });

  ipcMain.handle('cache:audio-remove', async (event, payload: unknown) => {
    if (!isTrustedSender(event)) return false;
    const key = (payload as { key?: unknown } | null)?.key;
    if (typeof key !== 'string' || !key.trim()) return false;
    try {
      return await (await getMediaStore()).audioRemove(key);
    } catch {
      return false;
    }
  });

  ipcMain.handle('cache:audio-clear', async (event) => {
    if (!isTrustedSender(event)) return 0;
    try {
      return await (await getMediaStore()).audioClear();
    } catch {
      return 0;
    }
  });

  ipcMain.handle('cache:lyrics-get-all', async (event) => {
    if (!isTrustedSender(event)) return [];
    try {
      return await (await getMediaStore()).lyricsGetAll();
    } catch {
      return [];
    }
  });

  ipcMain.handle('cache:lyrics-put', async (event, payload: unknown) => {
    if (!isTrustedSender(event)) return { stored: false, chars: 0, evicted: 0 };
    if (!payload || typeof payload !== 'object') return { stored: false, chars: 0, evicted: 0 };
    const { key, entry } = payload as { key?: unknown; entry?: unknown };
    if (typeof key !== 'string' || !key.trim() || entry === undefined) {
      return { stored: false, chars: 0, evicted: 0 };
    }
    try {
      return await (await getMediaStore()).lyricsPut(key, entry);
    } catch {
      return { stored: false, chars: 0, evicted: 0 };
    }
  });

  ipcMain.handle('cache:lyrics-delete', async (event, payload: unknown) => {
    if (!isTrustedSender(event)) return false;
    const key = (payload as { key?: unknown } | null)?.key;
    if (typeof key !== 'string' || !key.trim()) return false;
    try {
      return await (await getMediaStore()).lyricsDelete(key);
    } catch {
      return false;
    }
  });

  ipcMain.handle('cache:lyrics-clear', async (event) => {
    if (!isTrustedSender(event)) return 0;
    try {
      return await (await getMediaStore()).lyricsClear();
    } catch {
      return 0;
    }
  });

  ipcMain.handle('cache:clear', async (event) => {
    if (!isTrustedSender(event)) return { audio: 0, lyrics: 0 };
    try {
      return await (await getMediaStore()).clearAll();
    } catch {
      return { audio: 0, lyrics: 0 };
    }
  });

  ipcMain.handle('download:song', async (event, payload: unknown) => {
    if (!isTrustedSender(event)) return { ok: false, error: '不受信任的调用来源' };
    if (!payload || typeof payload !== 'object') return { ok: false, error: '无效的下载参数' };
    const { url, fileName } = payload as { url?: unknown; fileName?: unknown };
    if (typeof url !== 'string' || !url.trim() || typeof fileName !== 'string' || !fileName.trim()) {
      return { ok: false, error: '下载地址与文件名必须为字符串' };
    }
    try {
      const media = await loadMediaBytes(url, MAX_DOWNLOAD_BYTES);
      const store = await getMediaStore();
      const targetDir = path.join(app.getPath('downloads'), 'ForeverMusic');
      const saved = await store.saveDownload(targetDir, fileName, media.data);
      return { ok: true, path: saved.path, size: saved.size };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : '歌曲下载失败' };
    }
  });
}

if (process.platform === 'win32') {
  app.setAppUserModelId(WINDOWS_APP_ID);
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showMainWindow();
  });

  app.whenReady().then(() => {
    registerIpcHandlers();
    // Windows 版仅保留自绘标题栏，不显示系统默认菜单
    Menu.setApplicationMenu(null);
    createWindow();
    createTray();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
      else showMainWindow();
    });
  });

  app.on('before-quit', () => {
    isQuitting = true;
  });

  app.on('will-quit', () => {
    tray?.destroy();
    tray = null;
  });

  app.on('web-contents-created', (_event, contents) => {
    contents.on('will-attach-webview', (event) => {
      event.preventDefault();
    });
  });

  app.on('window-all-closed', () => {
    if (isQuitting || !tray || !closeToTrayPreference) app.quit();
  });
}
