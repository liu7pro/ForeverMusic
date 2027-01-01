import { useEffect, useRef } from 'react';
import { EmptyState } from '@/components/EmptyState';
import { Icon } from '@/components/Icon';
import { NavRail } from '@/components/NavRail';
import { OverlayProvider } from '@/components/Overlays';
import { PlayerDock } from '@/components/PlayerDock';
import { TitleBar } from '@/components/TitleBar';
import { ToastHost } from '@/components/ToastHost';
import { getMusicAdapter } from '@/data/adapter';
import { isImmersiveRoute, navigate, useRoute, type AppRoute } from '@/lib/router';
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

  // 应用启动：通过当前数据源装载默认「每日精选」队列（不自动播放）
  useEffect(() => {
    let cancelled = false;
    const adapter = getMusicAdapter();
    (async () => {
      try {
        const home = await adapter.getHome();
        if (cancelled) return;
        const playlist = await adapter.getPlaylist(home.dailyPlaylistId);
        if (cancelled || !playlist) return;
        const songs = await adapter.getSongsByIds(playlist.songIds);
        if (cancelled) return;
        player.replaceQueueIfEmpty(songs, 0, playlist.name);
      } catch {
        // 首页会呈现具体错误；队列保持为空，不阻塞其他页面
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // 系统托盘菜单的播放指令（播放/暂停、上一首、下一首）
  useEffect(() => {
    const bridge = typeof window !== 'undefined' ? window.foreverMusic : undefined;
    if (!bridge?.player) return;
    return bridge.player.onCommand((command) => {
      if (command === 'toggle') player.toggle();
      else if (command === 'next') player.next();
      else if (command === 'prev') player.prev();
    });
  }, []);

  // 路由变化时回到内容区顶部（搜索 query 变化不重置）
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0, behavior: 'auto' });
  }, [route.name, route.params.id]);

  if (immersive) {
    return (
      <div className="app-window app-window--immersive">
        <TitleBar dark />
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
      <TitleBar />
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
