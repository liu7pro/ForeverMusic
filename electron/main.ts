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
import { fileURLToPath } from 'node:url';

const APP_NAME = 'ForeverMusic';
const WINDOWS_APP_ID = 'com.forevermusic.desktop';
const DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL;

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;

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

  // 点击关闭按钮时隐藏到系统托盘，音乐保持播放；通过托盘菜单「退出」真正退出
  win.on('close', (event) => {
    if (!isQuitting && tray) {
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
        return { ok: true, status: response.status, data: JSON.parse(text) as unknown };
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
    if (isQuitting || !tray) app.quit();
  });
}
