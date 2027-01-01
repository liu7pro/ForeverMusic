import { useEffect, useLayoutEffect, useRef } from 'react';
import { EmptyState } from '@/components/EmptyState';
import { Icon } from '@/components/Icon';
import { NavRail } from '@/components/NavRail';
import { OverlayProvider } from '@/components/Overlays';
import { PlayerDock } from '@/components/PlayerDock';
import { TitleBar } from '@/components/TitleBar';
import { ToastHost } from '@/components/ToastHost';
import { getMusicAdapter } from '@/data/adapter';
import {
  getNavigationMode,
  goBack,
  goForward,
  isImmersiveRoute,
  navigate,
  recallScrollPosition,
  rememberScrollPosition,
  useRoute,
  type AppRoute,
} from '@/lib/router';
import { toast } from '@/lib/toast';
import { hydrateLyricsFromDisk } from '@/lib/mediaCache';
import { FavoritesPage } from '@/pages/FavoritesPage';
import { HomePage } from '@/pages/HomePage';
import { LoginPage } from '@/pages/LoginPage';
import { LyricsPage } from '@/pages/LyricsPage';
import { PlayerPage } from '@/pages/PlayerPage';
import { PlaylistPage } from '@/pages/PlaylistPage';
import { QueuePage } from '@/pages/QueuePage';
import { SearchPage } from '@/pages/SearchPage';
import { LibraryProvider } from '@/store/library';
import { player } from '@/store/player';
import { getSettings, useSettings } from '@/store/settings';

function renderRoute(route: AppRoute) {
  switch (route.name) {
    case 'home':
      return <HomePage />;
    case 'search':
      return <SearchPage />;
    case 'playlist':
      return <PlaylistPage playlistId={route.params.id} />;
    case 'favorites':
      return <FavoritesPage />;
    case 'queue':
      return <QueuePage />;
    case 'login':
      return <LoginPage />;
    case 'player':
      return <PlayerPage />;
    case 'lyrics':
      return <LyricsPage />;
    default:
      return (
        <div className="page">
          <EmptyState
            icon="search"
            title="这一页好像走丢了"
            description={`没有找到路径 ${route.path}，它可能已经被移动或删除。`}
            action={
              <button type="button" className="btn btn--filled" onClick={() => navigate('/home', { replace: true })}>
                <Icon name="home" size={18} />
                回到首页
              </button>
            }
          />
        </div>
      );
  }
}

function AppShell() {
  const route = useRoute();
  const scrollRef = useRef<HTMLDivElement>(null);
  const immersive = isImmersiveRoute(route.name);
  const routeRef = useRef(route);
  routeRef.current = route;
  const settings = useSettings();

  // 外观：减少动效设置（与系统 prefers-reduced-motion 叠加）
  useEffect(() => {
    document.documentElement.dataset.reduceMotion = settings.reduceMotion ? 'true' : 'false';
  }, [settings.reduceMotion]);

  // 系统：把「关闭窗口时最小化到托盘」同步给主进程
  useEffect(() => {
    const bridge = typeof window !== 'undefined' ? window.foreverMusic : undefined;
    if (!bridge?.window?.setCloseToTray) return;
    void bridge.window.setCloseToTray(settings.closeToTray).catch(() => {
      // 主进程不可用时保持默认行为
    });
  }, [settings.closeToTray]);

  const handleBack = () => {
    const name = routeRef.current.name;
    if (name === 'lyrics') goBack(player.getState().currentSong ? '/player' : '/home');
    else goBack('/home');
  };

  // 应用启动：恢复磁盘歌词缓存并装载默认「每日精选」队列（不自动播放）
  useEffect(() => {
    let cancelled = false;
    void hydrateLyricsFromDisk();
    const adapter = getMusicAdapter();
    (async () => {
      try {
        const home = await adapter.getHome();
        if (cancelled) return;
        const playlist = await adapter.getPlaylist(home.dailyPlaylistId);
        if (cancelled || !playlist) return;
        const songs = await adapter.getSongsByIds(playlist.songIds);
        if (cancelled) return;
        if (getSettings().autoPlayOnStart && !player.getState().currentSong) {
          player.playFromList(songs, 0, playlist.name);
        } else {
          player.replaceQueueIfEmpty(songs, 0, playlist.name);
        }
      } catch {
        // 首页会呈现具体错误；队列保持为空，不阻塞其他页面
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // 系统托盘菜单的播放指令（播放/暂停、上一首、下一首）与鼠标侧键 / 手势返回
  useEffect(() => {
    const bridge = typeof window !== 'undefined' ? window.foreverMusic : undefined;
    if (!bridge) return;
    const unsubPlayer = bridge.player?.onCommand((command) => {
      if (command === 'toggle') player.toggle();
      else if (command === 'next') player.next();
      else if (command === 'prev') player.prev();
    });
    const unsubBack = bridge.navigation?.onBack(() => handleBack());
    const unsubForward = bridge.navigation?.onForward(() => {
      goForward('/home');
    });
    return () => {
      unsubPlayer?.();
      unsubBack?.();
      unsubForward?.();
    };
  }, []);

  // 真实音源不可用时，数据层自动退回内置演示数据，这里给出一次不打断操作的提示
  useEffect(() => {
    const onDemoFallback = (event: Event) => {
      const detail = (event as CustomEvent<{ reason?: string }>).detail;
      toast.info(
        detail?.reason
          ? `真实音源不可用，已切换到内置演示数据（${detail.reason}）`
          : '真实音源不可用，已自动切换到内置演示数据',
      );
    };
    window.addEventListener('forever-music:demo-fallback', onDemoFallback);
    return () => window.removeEventListener('forever-music:demo-fallback', onDemoFallback);
  }, []);

  // 内容区滚动位置：普通跳转回到顶部；返回（按钮 / ESC / 标题栏 / 侧键手势）恢复进入前位置。
  // 页面异步数据到达后高度会变化，因此恢复期间用 ResizeObserver 重试，直到达到目标位置或用户主动操作。
  useLayoutEffect(() => {
    if (immersive) return;
    const el = scrollRef.current;
    if (!el) return;
    const key = route.fullPath;
    const mode = getNavigationMode();
    const shouldRestore = mode === 'back' || mode === 'history';
    const target = shouldRestore ? recallScrollPosition(key) : 0;
    let disposed = false;
    let restoring = target > 0;
    let observer: ResizeObserver | null = null;
    let timer = 0;
    let lastKnownTop = el.scrollTop;

    const finishRestore = () => {
      restoring = false;
      observer?.disconnect();
      observer = null;
      if (timer) {
        window.clearTimeout(timer);
        timer = 0;
      }
      lastKnownTop = el.scrollTop;
      rememberScrollPosition(key, lastKnownTop);
    };

    const applyTarget = () => {
      if (disposed) return;
      const max = Math.max(0, el.scrollHeight - el.clientHeight);
      const next = Math.min(target, max);
      if (Math.abs(el.scrollTop - next) > 0.5) el.scrollTop = next;
      if (restoring && max >= target) finishRestore();
    };

    const onScroll = () => {
      // 进入沉浸页时 shell 会被卸载，脱离文档后的 scrollTop 会被重置为 0，不能覆盖已记住的位置
      if (!el.isConnected) return;
      lastKnownTop = el.scrollTop;
      if (!restoring) rememberScrollPosition(key, lastKnownTop);
    };
    const onUserIntent = () => {
      if (restoring) finishRestore();
    };

    el.scrollTop = 0;
    if (target > 0) {
      applyTarget();
      if (restoring) {
        if (typeof ResizeObserver !== 'undefined') {
          observer = new ResizeObserver(() => {
            if (restoring) applyTarget();
          });
          if (el.firstElementChild) observer.observe(el.firstElementChild);
          observer.observe(el);
        }
        timer = window.setTimeout(() => {
          if (!restoring) return;
          applyTarget();
          if (restoring) finishRestore();
        }, 2600);
      }
    } else {
      rememberScrollPosition(key, 0);
    }

    el.addEventListener('scroll', onScroll, { passive: true });
    el.addEventListener('wheel', onUserIntent, { passive: true });
    el.addEventListener('touchstart', onUserIntent, { passive: true });
    el.addEventListener('pointerdown', onUserIntent, { passive: true });
    el.addEventListener('keydown', onUserIntent);

    return () => {
      disposed = true;
      observer?.disconnect();
      if (timer) window.clearTimeout(timer);
      if (!restoring) rememberScrollPosition(key, lastKnownTop);
      el.removeEventListener('scroll', onScroll);
      el.removeEventListener('wheel', onUserIntent);
      el.removeEventListener('touchstart', onUserIntent);
      el.removeEventListener('pointerdown', onUserIntent);
      el.removeEventListener('keydown', onUserIntent);
    };
  }, [immersive, route.fullPath]);

  if (immersive) {
    return (
      <div className="app-window app-window--immersive">
        <TitleBar dark onBack={handleBack} />
        <div className="app-content">
          <div className="immersive-root" key={route.name}>
            {renderRoute(route)}
          </div>
          <ToastHost />
        </div>
      </div>
    );
  }

  return (
    <div className="app-window">
      <TitleBar onBack={route.name === 'home' ? undefined : handleBack} />
      <div className="app-content">
        <div className="app-shell">
          <NavRail activeRoute={route.name} />
          <div className="workspace">
            <main className="page-scroll" ref={scrollRef} id="main-content">
              <div className="page-transition" key={`${route.name}-${route.params.id ?? ''}`}>
                {renderRoute(route)}
              </div>
            </main>
            <PlayerDock />
          </div>
        </div>
        <ToastHost />
      </div>
    </div>
  );
}

export default function App() {
  return (
    <LibraryProvider>
      <OverlayProvider>
        <AppShell />
      </OverlayProvider>
    </LibraryProvider>
  );
}
