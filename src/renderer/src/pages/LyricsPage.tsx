import { useCallback, useEffect, type CSSProperties } from 'react';
import { Cover } from '@/components/Cover';
import { Icon } from '@/components/Icon';
import { ImmersiveBackdrop, TransportBar } from '@/components/Immersive';
import { useOverlays } from '@/components/Overlays';
import { LyricsPanel } from '@/lyrics/LyricsPanel';
import { artistNames, cx, formatPlaybackRate } from '@/lib/format';
import { getAlbumTone } from '@/lib/palette';
import { goBack, navigate } from '@/lib/router';
import { toast } from '@/lib/toast';
import { usePlaybackHotkeys } from '@/lib/usePlaybackHotkeys';
import { useLibrary } from '@/store/library';
import { player, usePlayer } from '@/store/player';

/**
 * 沉浸式歌词页：左侧专辑 / 歌曲信息与精简控制，右侧完整歌词舞台。
 * 歌词的获取、降级、解析、同步滚动与错误重试全部封装在 @/lyrics 模块内。
 */
export function LyricsPage() {
  const song = usePlayer((state) => state.currentSong);
  const isPlaying = usePlayer((state) => state.isPlaying);
  const playbackRate = usePlayer((state) => state.playbackRate);
  const { state: library, actions } = useLibrary();
  const overlays = useOverlays();
  usePlaybackHotkeys();

  const tone = getAlbumTone(song?.album.id);
  const toneStyle = {
    '--tone-a': tone.a,
    '--tone-b': tone.b,
  } as CSSProperties;

  const liked = song ? library.likedSongIds.includes(song.id) : false;

  /** 统一退出入口：按钮 / ESC / 标题栏返回 / 鼠标侧键均走这里，回到进入歌词页之前的页面 */
  const exitLyrics = useCallback(() => {
    goBack(song ? '/player' : '/home');
  }, [song]);

  // ESC 退出歌词页；当队列侧栏 / 弹窗 / 歌曲菜单打开时让它们优先处理 ESC，避免误退
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (document.querySelector('.sheet-layer, .modal-layer, .song-menu, [aria-modal="true"]')) return;
      event.preventDefault();
      exitLyrics();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [exitLyrics]);

  const handleToggleLike = () => {
    if (!song) return;
    const nowLiked = actions.toggleLike(song.id);
    toast.success(nowLiked ? '已添加到我喜欢的音乐' : '已取消喜欢');
  };

  if (!song) {
    return (
      <div className="immersive lyrics-page lyrics-page--empty" style={toneStyle}>
        <ImmersiveBackdrop cover="" tone={tone} />
        <header className="immersive-topbar">
          <button
            type="button"
            className="immersive-pill-btn immersive-back-btn"
            aria-label="返回上一页"
            title="返回上一页（Esc）"
            onClick={exitLyrics}
          >
            <Icon name="chevronLeft" size={18} />
            返回
          </button>
          <span className="immersive-topbar-label">LYRICS</span>
          <span className="immersive-topbar-spacer" />
        </header>
        <div className="immersive-empty">
          <span className="immersive-empty-icon" aria-hidden="true">
            <Icon name="lyrics" size={44} />
          </span>
          <h1>歌词正在等一首歌</h1>
          <p>先去播放一首歌，再回来这里，让歌词跟着旋律慢慢亮起来。</p>
          <div className="immersive-empty-actions">
            <button type="button" className="btn btn--cream" onClick={() => navigate('/home')}>
              <Icon name="home" size={18} />
              去首页听歌
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="immersive lyrics-page" style={toneStyle}>
      <ImmersiveBackdrop cover={song.cover} tone={tone} />

      <header className="immersive-topbar">
        <button
          type="button"
          className="immersive-pill-btn immersive-back-btn"
          aria-label="返回上一页"
          title="返回上一页（Esc）"
          onClick={exitLyrics}
        >
          <Icon name="chevronLeft" size={18} />
          返回
        </button>
        <span className="immersive-topbar-label">歌词 · {song.album.name}</span>
        <div className="immersive-topbar-actions">
          <button
            type="button"
            className="immersive-pill-btn immersive-pill-btn--icon-only"
            aria-label="打开播放队列"
            title="播放队列"
            onClick={() => overlays.openQueueSheet()}
          >
            <Icon name="queueMusic" size={19} />
          </button>
          <button
            type="button"
            className="immersive-pill-btn"
            onClick={() => navigate('/player')}
            title="回到播放页"
          >
            <Icon name="album" size={17} />
            播放页
          </button>
        </div>
      </header>

      <main className="lyrics-layout">
        <aside className="lyrics-side">
          <div className="lyrics-side-art">
            <span className="lyrics-art-glow" aria-hidden="true" />
            <Cover src={song.cover} alt={`${song.album.name} 专辑封面`} className="lyrics-cover" lazy={false} />
          </div>

          <div className="lyrics-side-meta">
            <span className="overline">NOW PLAYING</span>
            <h1 className="lyrics-side-title" title={song.name}>
              {song.name}
            </h1>
            <p className="lyrics-side-artist">{artistNames(song.artists)}</p>
            <p className="lyrics-side-album">{song.album.name}</p>
          </div>

          <div className="lyrics-side-actions">
            <button
              type="button"
              className={cx('glass-pill-btn', liked && 'is-liked')}
              aria-pressed={liked}
              onClick={handleToggleLike}
            >
              <Icon name={liked ? 'favoriteFilled' : 'favorite'} size={18} />
              {liked ? '已喜欢' : '喜欢'}
            </button>
            <button
              type="button"
              className="glass-pill-btn"
              onClick={() => overlays.openAddToPlaylist([song.id])}
            >
              <Icon name="playlistAdd" size={18} />
              添加到歌单
            </button>
            <button
              type="button"
              className={cx('glass-pill-btn', 'glass-rate-btn', playbackRate !== 1 && 'is-active')}
              aria-label={`播放速度 ${formatPlaybackRate(playbackRate)}，点击切换`}
              title="播放速度（点击切换）"
              onClick={() => {
                const rate = player.cyclePlaybackRate();
                toast.success(`播放速度 ${formatPlaybackRate(rate)}`);
              }}
            >
              <Icon name="timer" size={18} />
              {formatPlaybackRate(playbackRate)}
            </button>
            <span className={cx('lyrics-playing-dot', isPlaying && 'is-playing')} aria-hidden="true" />
          </div>

          <div className="lyrics-side-spacer" />

          <div className="lyrics-side-transport">
            <TransportBar variant="compact" />
          </div>
        </aside>

        <section className="lyrics-main" aria-label="歌词">
          <LyricsPanel songId={song.id} mode="full" className="lyrics-main-panel" />
        </section>
      </main>
    </div>
  );
}
