import type { CSSProperties } from 'react';
import { Cover } from '@/components/Cover';
import { Icon } from '@/components/Icon';
import { ImmersiveBackdrop, TransportBar } from '@/components/Immersive';
import { useOverlays } from '@/components/Overlays';
import { LyricsPanel } from '@/lyrics/LyricsPanel';
import { artistNames, cx } from '@/lib/format';
import { getAlbumTone } from '@/lib/palette';
import { goBack, navigate } from '@/lib/router';
import { toast } from '@/lib/toast';
import { usePlaybackHotkeys } from '@/lib/usePlaybackHotkeys';
import { useLibrary } from '@/store/library';
import { player, usePlayer } from '@/store/player';

export function PlayerPage() {
  const song = usePlayer((state) => state.currentSong);
  const isPlaying = usePlayer((state) => state.isPlaying);
  const playerError = usePlayer((state) => state.error);
  const { state: library, actions } = useLibrary();
  const overlays = useOverlays();
  usePlaybackHotkeys();

  const tone = getAlbumTone(song?.album.id);
  const toneStyle = {
    '--tone-a': tone.a,
    '--tone-b': tone.b,
  } as CSSProperties;

  const liked = song ? library.likedSongIds.includes(song.id) : false;

  const handleToggleLike = () => {
    if (!song) return;
    const nowLiked = actions.toggleLike(song.id);
    toast.success(nowLiked ? '已添加到我喜欢的音乐' : '已取消喜欢');
  };

  const handleRetryAudio = () => {
    const index = player.getState().currentIndex;
    if (index >= 0) player.playAt(index);
    else player.play();
  };

  if (!song) {
    return (
      <div className="immersive player-page player-page--empty" style={toneStyle}>
        <ImmersiveBackdrop cover="" tone={tone} />
        <header className="immersive-topbar">
          <button type="button" className="immersive-pill-btn" onClick={() => goBack('/home')}>
            <Icon name="chevronLeft" size={18} />
            返回
          </button>
          <span className="immersive-topbar-label">NOW PLAYING</span>
          <span className="immersive-topbar-spacer" />
        </header>
        <div className="immersive-empty">
          <span className="immersive-empty-icon" aria-hidden="true">
            <Icon name="headphones" size={44} />
          </span>
          <h1>还没有正在播放的歌曲</h1>
          <p>去推荐首页或音乐库挑一首歌，播放页和歌词页会在这里等你。</p>
          <div className="immersive-empty-actions">
            <button type="button" className="btn btn--cream" onClick={() => navigate('/home')}>
              <Icon name="home" size={18} />
              去首页听歌
            </button>
            <button type="button" className="btn btn--glass" onClick={() => navigate('/favorites')}>
              <Icon name="favorite" size={18} />
              打开我的收藏
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="immersive player-page" style={toneStyle}>
      <ImmersiveBackdrop cover={song.cover} tone={tone} />

      <header className="immersive-topbar">
        <button type="button" className="immersive-pill-btn" onClick={() => goBack('/home')}>
          <Icon name="chevronLeft" size={18} />
          返回
        </button>
        <span className="immersive-topbar-label">正在播放 · {song.album.name}</span>
        <div className="immersive-topbar-actions">
          <button
            type="button"
            className="immersive-icon-btn"
            aria-label="打开播放队列"
            title="播放队列"
            onClick={() => overlays.openQueueSheet()}
          >
            <Icon name="queueMusic" size={20} />
          </button>
        </div>
      </header>

      <main className="player-layout">
        <section className="player-left" aria-label="当前歌曲">
          <div className="player-art-stage">
            <span className={cx('player-art-disc', isPlaying && 'is-playing')} aria-hidden="true" />
            <span className="player-art-glow" aria-hidden="true" />
            <Cover src={song.cover} alt={`${song.album.name} 专辑封面`} className="player-art" lazy={false} />
          </div>

          <div className="player-meta">
            <div className="player-meta-text">
              <h1 className="player-title" title={song.name}>
                {song.name}
              </h1>
              <p className="player-subtitle">
                {artistNames(song.artists)}
                <span className="dot-sep">·</span>
                {song.album.name}
              </p>
            </div>
            <div className="player-meta-actions">
              <button
                type="button"
                className={cx('immersive-icon-btn', liked && 'is-liked')}
                aria-label={liked ? '取消喜欢' : '喜欢这首歌'}
                aria-pressed={liked}
                title={liked ? '取消喜欢' : '喜欢这首歌'}
                onClick={handleToggleLike}
              >
                <Icon name={liked ? 'favoriteFilled' : 'favorite'} size={20} />
              </button>
              <button
                type="button"
                className="immersive-icon-btn"
                aria-label="添加到歌单"
                title="添加到歌单"
                onClick={() => overlays.openAddToPlaylist([song.id])}
              >
                <Icon name="playlistAdd" size={20} />
              </button>
            </div>
          </div>

          {playerError && (
            <div className="player-error" role="alert">
              <Icon name="error" size={17} />
              <span>{playerError}</span>
              <button type="button" onClick={handleRetryAudio}>
                重试
              </button>
            </div>
          )}
        </section>

        <section className="player-right" aria-label="歌词预览">
          <div className="player-lyrics-card">
            <header className="player-lyrics-head">
              <div>
                <span className="overline">LYRICS</span>
                <h2>歌词</h2>
              </div>
              <button type="button" className="immersive-pill-btn" onClick={() => navigate('/lyrics')}>
                <Icon name="expand" size={16} />
                全屏歌词
              </button>
            </header>
            <LyricsPanel songId={song.id} mode="preview" className="player-lyrics-panel" />
          </div>
        </section>
      </main>

      <footer className="player-footer">
        <TransportBar variant="full" />
        <p className="player-shortcuts-hint">
          <kbd>空格</kbd> 播放 / 暂停
          <span className="dot-sep">·</span>
          <kbd>←</kbd> <kbd>→</kbd> 快退 / 快进 5 秒
          <span className="dot-sep">·</span>
          点击歌词行可跳转进度
        </p>
      </footer>
    </div>
  );
}
