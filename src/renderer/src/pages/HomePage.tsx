import { useEffect, useState } from 'react';
import type { HomeData, Song } from '@/data/types';
import { getAdapterConfig, getMusicAdapter } from '@/data/adapter';
import { Cover } from '@/components/Cover';
import { EmptyState } from '@/components/EmptyState';
import { Icon } from '@/components/Icon';
import { useOverlays } from '@/components/Overlays';
import { PlaylistCard } from '@/components/PlaylistCard';
import { SongTable, SongTableSkeleton } from '@/components/SongTable';
import { formatDateKicker, greetingForHour, initialsOf } from '@/lib/format';
import { navigate } from '@/lib/router';
import { toast } from '@/lib/toast';
import { useLibrary } from '@/store/library';
import { player } from '@/store/player';

export function HomePage() {
  const [home, setHome] = useState<HomeData | null>(null);
  const [heroCovers, setHeroCovers] = useState<Song[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [heroBusy, setHeroBusy] = useState(false);
  const { state: library } = useLibrary();
  const overlays = useOverlays();

  useEffect(() => {
    let active = true;
    setError(null);
    const adapter = getMusicAdapter();
    adapter
      .getHome()
      .then(async (data) => {
        if (!active) return;
        setHome(data);
        const banner = data.banners[0];
        if (banner?.coverIds.length) {
          const covers = await adapter.getSongsByIds(banner.coverIds).catch(() => []);
          if (active) setHeroCovers(covers);
        }
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : '推荐内容加载失败');
      });
    return () => {
      active = false;
    };
  }, [reloadKey]);

  // 快捷键：/ 或 Ctrl(⌘)+K 唤起搜索
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const target = event.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (typing) return;
      // 弹窗 / 侧栏打开时不抢占快捷键
      if (document.querySelector('.modal-layer, .sheet-layer')) return;
      if (event.key === '/' || ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k')) {
        event.preventDefault();
        navigate('/search');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const banner = home?.banners[0];
  const dailyPlaylist = home?.dailyPlaylistId;
  const dailyCover = heroCovers[0];
  const dailySubCover = heroCovers[1];
  const activeAdapter = getMusicAdapter();
  const activeConfig = getAdapterConfig();
  const demoFallback = Boolean(activeAdapter.demoFallbackActive);

  const handleHeroPlay = async () => {
    if (!banner || heroBusy) return;
    setHeroBusy(true);
    try {
      const adapter = getMusicAdapter();
      const playlist = await adapter.getPlaylist(banner.playlistId);
      if (!playlist) {
        toast.error('每日精选暂时不可用');
        return;
      }
      const songs = await adapter.getSongsByIds(playlist.songIds);
      if (!songs.length) {
        toast.info('今日精选正在准备中');
        return;
      }
      player.playFromList(songs, 0, playlist.name);
      toast.success(`开始播放：${playlist.name}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '播放失败，请稍后再试');
    } finally {
      setHeroBusy(false);
    }
  };

  const handlePlayNewSongs = () => {
    if (!home?.newSongs.length) return;
    player.playFromList(home.newSongs, 0, '新歌速递');
    toast.success('开始播放：新歌速递');
  };

  if (error) {
    return (
      <div className="page">
        <EmptyState
          icon="cloudOff"
          title="推荐内容加载失败"
          description={error}
          action={
            <button type="button" className="btn btn--filled" onClick={() => setReloadKey((key) => key + 1)}>
              <Icon name="refresh" size={18} />
              重新加载
            </button>
          }
        />
      </div>
    );
  }

  return (
    <div className="page home-page">
      <header className="page-head">
        <div>
          <span className="page-kicker">
            {formatDateKicker()} · {greetingForHour()}
            {library.user ? `，${library.user.nickname}` : '，听歌的人'}
          </span>
          <h1 className="page-title">把今晚，留给一首歌。</h1>
          <p className="page-subtitle">从每日精选到深夜电台，挑一首刚刚好的声音。</p>
        </div>
        <div className="home-head-actions">
          <button type="button" className="search-shortcut" onClick={() => navigate('/search')}>
            <Icon name="search" size={19} />
            <span className="search-shortcut-text">搜索歌曲、歌手、歌单</span>
            <kbd>/</kbd>
          </button>
          <button
            type="button"
            className="home-avatar-btn"
            onClick={() => navigate('/login')}
            aria-label={library.user ? `账号：${library.user.nickname}` : '登录'}
            title={library.user ? library.user.nickname : '登录'}
          >
            {library.user ? initialsOf(library.user.nickname) : <Icon name="person" size={20} />}
          </button>
        </div>
      </header>

      {!home ? (
        <div className="home-skeleton" aria-busy="true" aria-label="正在加载推荐内容">
          <div className="skeleton-block home-skeleton-hero" />
          <div className="home-skeleton-cards">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="home-skeleton-card">
                <div className="skeleton-block home-skeleton-cover" />
                <div className="skeleton-block skeleton-block--sm" style={{ width: '72%' }} />
                <div className="skeleton-block skeleton-block--sm" style={{ width: '46%' }} />
              </div>
            ))}
          </div>
          <SongTableSkeleton rows={4} />
        </div>
      ) : !banner ? (
        <EmptyState
          icon="album"
          title="暂无推荐内容"
          description="当前数据源没有返回首页横幅与推荐位，可以重新加载或切换其他数据源。"
          action={
            <div className="empty-actions">
              <button type="button" className="btn btn--tonal" onClick={() => overlays.openSettings()}>
                <Icon name="settings" size={18} />
                切换数据源
              </button>
              <button type="button" className="btn btn--filled" onClick={() => setReloadKey((key) => key + 1)}>
                <Icon name="refresh" size={18} />
                重新加载
              </button>
            </div>
          }
        />
      ) : (
        <>
          <section className="hero-card" aria-labelledby="hero-title">
            <div className="hero-copy">
              <span className="hero-eyebrow">
                <span className="hero-eyebrow-dot" aria-hidden="true" />
                {banner.eyebrow}
              </span>
              <h2 id="hero-title" className="hero-title">
                {banner.title}
              </h2>
              <p className="hero-desc">{banner.description}</p>
              <div className="hero-tags">
                {banner.tags.map((tag) => (
                  <span key={tag} className="hero-tag">
                    {tag}
                  </span>
                ))}
              </div>
              <div className="hero-actions">
                <button
                  type="button"
                  className="btn hero-btn-primary"
                  onClick={handleHeroPlay}
                  disabled={heroBusy}
                >
                  <Icon name={heroBusy ? 'refresh' : 'play'} size={20} className={heroBusy ? 'spin' : undefined} />
                  <span>{heroBusy ? '正在准备…' : '播放全部'}</span>
                </button>
                <button
                  type="button"
                  className="btn hero-btn-ghost"
                  onClick={() => dailyPlaylist && navigate(`/playlist/${dailyPlaylist}`)}
                >
                  <span>查看歌单</span>
                  <Icon name="arrowForward" size={18} />
                </button>
              </div>
            </div>
            <div className="hero-art" aria-hidden="true">
              <span className="hero-orbit hero-orbit--one" />
              <span className="hero-orbit hero-orbit--two" />
              <span className="hero-disc">
                <i />
              </span>
              {dailyCover ? (
                <Cover
                  src={dailyCover.cover}
                  alt={`${dailyCover.album.name} 封面`}
                  className="hero-cover hero-cover--main"
                  lazy={false}
                />
              ) : (
                <Cover
                  src={dailySubCover?.cover}
                  alt="每日精选封面"
                  className="hero-cover hero-cover--main"
                  lazy={false}
                />
              )}
              {dailySubCover && (
                <Cover
                  src={dailySubCover.cover}
                  alt={`${dailySubCover.album.name} 封面`}
                  className="hero-cover hero-cover--sub"
                  lazy={false}
                />
              )}
              <span className="hero-stamp">
                <span>DAILY</span>
                <strong>10</strong>
                <span>TRACKS</span>
              </span>
            </div>
          </section>

          <section className="genre-strip" aria-label="按风格发现">
            <span className="genre-strip-label">风格速览</span>
            <div className="genre-chips">
              {home.genres.map((genre, index) => (
                <button
                  key={genre}
                  type="button"
                  className={`genre-chip genre-chip--${index % 4}`}
                  onClick={() => navigate(`/search?q=${encodeURIComponent(genre)}`)}
                >
                  <span className="genre-chip-dot" aria-hidden="true" />
                  {genre}
                </button>
              ))}
            </div>
          </section>

          <section className="section">
            <div className="section-head">
              <div>
                <h2 className="section-title">为你推荐</h2>
                <p className="section-sub">编辑挑选的四张歌单，覆盖不同的日常时刻。</p>
              </div>
              <button type="button" className="btn btn--text btn--sm" onClick={() => navigate('/search')}>
                发现更多
                <Icon name="arrowForward" size={16} />
              </button>
            </div>
            <div className="playlist-grid playlist-grid--home">
              {home.recommendedPlaylists.map((playlist) => (
                <PlaylistCard key={playlist.id} playlist={playlist} />
              ))}
            </div>
          </section>

          <section className="section">
            <div className="section-head">
              <div>
                <h2 className="section-title">新歌速递</h2>
                <p className="section-sub">刚刚上架的好声音，趁热听。</p>
              </div>
              <button type="button" className="btn btn--tonal btn--sm" onClick={handlePlayNewSongs}>
                <Icon name="play" size={16} />
                播放全部
              </button>
            </div>
            <SongTable songs={home.newSongs} queueLabel="新歌速递" />
          </section>

          {(activeAdapter.isDemo || demoFallback) && (
            <div className="demo-note">
              <Icon name="info" size={16} />
              <span>
                {demoFallback ? (
                  <>
                    真实音源暂时不可用，当前已<strong>自动回退到内置演示数据</strong>：播放与歌词仍可使用。
                  </>
                ) : (
                  <>
                    当前使用<strong>本地演示数据源</strong>：26 首原创合成音轨、全套离线封面与逐字歌词。
                  </>
                )}
                {activeConfig.kind !== 'mock' && !demoFallback ? '（演示数据）' : ''}
              </span>
              <button type="button" className="btn btn--text btn--sm" onClick={() => overlays.openSettings()}>
                切换数据源
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
