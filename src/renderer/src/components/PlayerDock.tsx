import { useEffect, useState } from 'react';
import { artistNames, cx, formatClock } from '@/lib/format';
import { navigate } from '@/lib/router';
import { toast } from '@/lib/toast';
import { useLibrary } from '@/store/library';
import { player, usePlayer } from '@/store/player';
import { Cover } from './Cover';
import { Icon } from './Icon';
import { useOverlays } from './Overlays';
import { Slider } from './Slider';

/** 桌面端底部迷你播放条：常驻应用外壳，播放页 / 歌词页会以沉浸式布局替代它 */
export function PlayerDock() {
  const currentSong = usePlayer((state) => state.currentSong);
  const isPlaying = usePlayer((state) => state.isPlaying);
  const isLoading = usePlayer((state) => state.isLoading);
  const currentTime = usePlayer((state) => state.currentTime);
  const duration = usePlayer((state) => state.duration);
  const buffered = usePlayer((state) => state.buffered);
  const volume = usePlayer((state) => state.volume);
  const muted = usePlayer((state) => state.muted);
  const queueLength = usePlayer((state) => state.queue.length);
  const { state: library, actions } = useLibrary();
  const overlays = useOverlays();
  const [seekPreview, setSeekPreview] = useState<number | null>(null);

  const songId = currentSong?.id ?? null;
  useEffect(() => {
    setSeekPreview(null);
  }, [songId]);

  if (!currentSong) return null;

  const liked = library.likedSongIds.includes(currentSong.id);
  const durationSafe = duration > 0 ? duration : currentSong.duration / 1000;
  const displayTime = Math.min(seekPreview ?? currentTime, durationSafe || currentTime);

  const handleToggleLike = () => {
    const nowLiked = actions.toggleLike(currentSong.id);
    toast.success(nowLiked ? '已添加到我喜欢的音乐' : '已取消喜欢');
  };

  return (
    <footer className="player-dock" aria-label="播放控制">
      <div className="dock-left">
        <button
          type="button"
          className="dock-cover-btn"
          onClick={() => navigate('/player')}
          aria-label="打开播放页"
        >
          <Cover src={currentSong.cover} alt={`${currentSong.album.name} 专辑封面`} lazy={false} />
        </button>
        <div className="dock-info">
          <button type="button" className="dock-title" onClick={() => navigate('/player')} title={currentSong.name}>
            {currentSong.name}
          </button>
          <span className="dock-artist" title={artistNames(currentSong.artists)}>
            {artistNames(currentSong.artists)}
          </span>
        </div>
        <button
          type="button"
          className={cx('icon-btn dock-like', liked && 'is-active')}
          aria-label={liked ? '取消喜欢' : '喜欢这首歌'}
          aria-pressed={liked}
          title={liked ? '取消喜欢' : '喜欢这首歌'}
          onClick={handleToggleLike}
        >
          <Icon name={liked ? 'favoriteFilled' : 'favorite'} size={20} />
        </button>
      </div>

      <div className="dock-center">
        <div className="dock-controls">
          <button type="button" className="icon-btn dock-skip" onClick={() => player.prev()} aria-label="上一首" title="上一首">
            <Icon name="skipPrev" size={24} />
          </button>
          <button
            type="button"
            className="dock-play-btn"
            onClick={() => player.toggle()}
            aria-label={isPlaying ? '暂停' : '播放'}
            title={isPlaying ? '暂停' : '播放'}
          >
            {isLoading && !isPlaying ? (
              <span className="spinner spinner--dark" aria-hidden="true" />
            ) : (
              <Icon name={isPlaying ? 'pause' : 'play'} size={22} />
            )}
          </button>
          <button type="button" className="icon-btn dock-skip" onClick={() => player.next()} aria-label="下一首" title="下一首">
            <Icon name="skipNext" size={24} />
          </button>
        </div>
        <div className="dock-progress">
          <span className="dock-time">{formatClock(displayTime)}</span>
          <Slider
            value={displayTime}
            min={0}
            max={Math.max(durationSafe, 1)}
            buffered={buffered}
            onChange={(value) => setSeekPreview(value)}
            onCommit={(value) => {
              player.seek(value);
              setSeekPreview(null);
            }}
            ariaLabel="播放进度"
            valueText={`${formatClock(displayTime)} / ${formatClock(durationSafe)}`}
            size="sm"
            className="dock-slider"
          />
          <span className="dock-time">{formatClock(durationSafe)}</span>
        </div>
      </div>

      <div className="dock-right">
        <div className="dock-volume">
          <button
            type="button"
            className="icon-btn"
            onClick={() => player.toggleMute()}
            aria-label={muted || volume === 0 ? '取消静音' : '静音'}
            title={muted || volume === 0 ? '取消静音' : '静音'}
          >
            <Icon
              name={muted || volume === 0 ? 'volumeOff' : volume < 0.5 ? 'volumeLow' : 'volumeHigh'}
              size={20}
            />
          </button>
          <Slider
            value={muted ? 0 : volume}
            min={0}
            max={1}
            step={0.01}
            onChange={(value) => player.setVolume(value)}
            ariaLabel="音量"
            valueText={`${Math.round((muted ? 0 : volume) * 100)}%`}
            size="sm"
            className="dock-volume-slider"
          />
        </div>
        <button
          type="button"
          className="icon-btn dock-tool"
          onClick={() => navigate('/lyrics')}
          aria-label="打开歌词页"
          title="歌词"
        >
          <Icon name="lyrics" size={20} />
        </button>
        <button
          type="button"
          className="icon-btn dock-tool"
          onClick={() => overlays.openQueueSheet()}
          aria-label={`打开播放队列，共 ${queueLength} 首`}
          title="播放队列"
        >
          <Icon name="queueMusic" size={21} />
          {queueLength > 0 && <span className="dock-queue-badge">{queueLength > 99 ? '99+' : queueLength}</span>}
        </button>
        <button
          type="button"
          className="icon-btn dock-tool"
          onClick={() => navigate('/player')}
          aria-label="展开播放页"
          title="播放页"
        >
          <Icon name="expand" size={20} />
        </button>
      </div>
    </footer>
  );
}
