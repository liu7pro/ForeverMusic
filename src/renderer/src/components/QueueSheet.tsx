import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { cx, artistNames, formatClock, formatTotalDuration } from '@/lib/format';
import { navigate } from '@/lib/router';
import { player, usePlayer } from '@/store/player';
import { Cover } from './Cover';
import { EmptyState } from './EmptyState';
import { Icon } from './Icon';

interface QueuePanelProps {
  variant: 'sheet' | 'page';
}

export function QueuePanel({ variant }: QueuePanelProps) {
  const queue = usePlayer((state) => state.queue);
  const currentIndex = usePlayer((state) => state.currentIndex);
  const currentSong = usePlayer((state) => state.currentSong);
  const isPlaying = usePlayer((state) => state.isPlaying);
  const queueLabel = usePlayer((state) => state.queueLabel);
  const shuffle = usePlayer((state) => state.shuffle);

  if (!queue.length) {
    return (
      <EmptyState
        icon="queueMusic"
        title="播放队列是空的"
        description="去推荐首页挑一首歌，或从歌单里点击「播放全部」吧。"
        action={
          <a className="btn btn--filled" href="#/home" onClick={() => player.clearQueue()}>
            <Icon name="home" size={18} />
            <span>去发现音乐</span>
          </a>
        }
      />
    );
  }

  const current = queue[currentIndex] ?? currentSong;
  const upcoming = queue.slice(currentIndex + 1);
  const totalMs = queue.reduce((sum, song) => sum + song.duration, 0);
  const currentMs = current?.duration ?? 0;
  const remainingMs = totalMs - currentMs;

  return (
    <div className={cx('queue-panel', `queue-panel--${variant}`)}>
      {variant === 'page' && (
        <div className="queue-summary">
          <div className="queue-summary-item">
            <span className="queue-summary-label">队列来源</span>
            <strong>{queueLabel ?? '自由播放'}</strong>
          </div>
          <div className="queue-summary-item">
            <span className="queue-summary-label">歌曲数量</span>
            <strong>{queue.length} 首</strong>
          </div>
          <div className="queue-summary-item">
            <span className="queue-summary-label">总时长</span>
            <strong>{formatTotalDuration(totalMs)}</strong>
          </div>
          <div className="queue-summary-item">
            <span className="queue-summary-label">播放模式</span>
            <strong>{shuffle ? '随机播放' : '顺序播放'}</strong>
          </div>
        </div>
      )}

      {current && (
        <section className="queue-section">
          <div className="queue-section-head">
            <div>
              <span className="overline">NOW PLAYING</span>
              <h2 className="queue-section-title">正在播放</h2>
            </div>
            <button
              type="button"
              className="btn btn--tonal btn--sm"
              onClick={() => player.toggle()}
              aria-label={isPlaying ? '暂停当前歌曲' : '继续播放当前歌曲'}
            >
              <Icon name={isPlaying ? 'pause' : 'play'} size={16} />
              <span>{isPlaying ? '暂停' : '继续'}</span>
            </button>
          </div>
          <div className="queue-current">
            <button
              type="button"
              className="queue-current-cover"
              onClick={() => player.toggle()}
              aria-label={isPlaying ? `暂停 ${current.name}` : `播放 ${current.name}`}
            >
              <Cover src={current.cover} alt={`${current.album.name} 专辑封面`} lazy={false} />
              <span className="queue-current-cover-overlay" aria-hidden="true">
                <Icon name={isPlaying ? 'pause' : 'play'} size={22} />
              </span>
            </button>
            <div className="queue-current-info">
              <h3>{current.name}</h3>
              <p>{artistNames(current.artists)}</p>
              <span className="queue-current-meta">
                <Icon name="album" size={14} />
                {current.album.name}
                <span className="dot-sep">·</span>
                {formatClock(current.duration / 1000)}
              </span>
            </div>
            <div className={cx('equalizer', isPlaying && 'is-playing')} aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
            </div>
          </div>
        </section>
      )}

      <section className="queue-section">
        <div className="queue-section-head">
          <div>
            <span className="overline">UP NEXT</span>
            <h2 className="queue-section-title">
              接下来播放
              <span className="queue-count">{upcoming.length}</span>
            </h2>
          </div>
          <button
            type="button"
            className="btn btn--text btn--sm"
            onClick={() => player.clearUpcoming()}
            disabled={!upcoming.length}
          >
            <Icon name="delete" size={16} />
            <span>清空待播</span>
          </button>
        </div>

        {shuffle && upcoming.length > 0 && (
          <p className="queue-note">
            <Icon name="shuffle" size={14} />
            随机播放已开启，下一首会从队列中随机挑选。
          </p>
        )}

        {upcoming.length > 0 ? (
          <ol className="queue-list">
            {upcoming.map((song, offset) => {
              const queueIndex = currentIndex + 1 + offset;
              return (
                <li key={`${song.id}-${queueIndex}`} className="queue-row">
                  <button
                    type="button"
                    className="queue-row-main"
                    onClick={() => player.playAt(queueIndex)}
                  >
                    <span className="queue-row-index">{String(offset + 1).padStart(2, '0')}</span>
                    <Cover src={song.cover} alt={`${song.album.name} 专辑封面`} className="queue-row-cover" />
                    <span className="queue-row-text">
                      <span className="queue-row-title">{song.name}</span>
                      <span className="queue-row-artist">{artistNames(song.artists)}</span>
                    </span>
                    {variant === 'page' && (
                      <span className="queue-row-album">{song.album.name}</span>
                    )}
                    <span className="queue-row-duration">{formatClock(song.duration / 1000)}</span>
                  </button>
                  <button
                    type="button"
                    className="icon-btn queue-row-remove"
                    aria-label={`从队列中移除 ${song.name}`}
                    title="从队列中移除"
                    onClick={() => player.removeFromQueue(queueIndex)}
                  >
                    <Icon name="close" size={17} />
                  </button>
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="queue-empty-upcoming">
            后面没有更多歌曲了。可以在歌曲菜单里选择「下一首播放」或「加入播放队列」。
          </p>
        )}
      </section>

      <p className="queue-footnote">
        共 {queue.length} 首 · 待播 {upcoming.length} 首 · 剩余约 {formatTotalDuration(Math.max(0, remainingMs))}
      </p>
    </div>
  );
}

interface QueueSheetProps {
  open: boolean;
  onClose: () => void;
}

export function QueueSheet({ open, onClose }: QueueSheetProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // 侧栏打开时 ESC 只用于关闭侧栏，不能继续冒泡触发歌词页退出
      event.preventDefault();
      event.stopPropagation();
      onCloseRef.current();
    };
    document.addEventListener('keydown', handleKeyDown);
    const timer = window.setTimeout(() => closeRef.current?.focus(), 60);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      window.clearTimeout(timer);
    };
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div className="sheet-layer">
      <div className="sheet-scrim" aria-hidden="true" onClick={() => onCloseRef.current()} />
      <aside className="queue-sheet" role="dialog" aria-modal="true" aria-label="播放队列">
        <header className="queue-sheet-head">
          <div>
            <span className="overline">PLAY QUEUE</span>
            <h2>播放队列</h2>
          </div>
          <div className="queue-sheet-head-actions">
            <button
              type="button"
              className="icon-btn queue-sheet-lyrics-btn"
              aria-label="打开歌词页"
              title="打开歌词页"
              onClick={() => {
                // 先关闭侧边队列，避免遮罩残留在歌词页上拦截点击；再进入歌词页
                onCloseRef.current();
                navigate('/lyrics');
              }}
            >
              <Icon name="lyrics" size={19} />
            </button>
            <a className="icon-btn" href="#/queue" title="打开完整队列页" aria-label="打开完整队列页" onClick={onClose}>
              <Icon name="expand" size={19} />
            </a>
            <button ref={closeRef} type="button" className="icon-btn" aria-label="关闭播放队列" onClick={onClose}>
              <Icon name="close" size={20} />
            </button>
          </div>
        </header>
        <div className="queue-sheet-body">
          <QueuePanel variant="sheet" />
        </div>
      </aside>
    </div>,
    document.body,
  );
}
