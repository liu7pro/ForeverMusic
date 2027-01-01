import type { ReactNode } from 'react';
import type { Song } from '@/data/types';
import { artistNames, cx, formatClock, highlightSegments } from '@/lib/format';
import { player, usePlayer } from '@/store/player';
import { Cover } from './Cover';
import { Icon } from './Icon';
import { useOverlays } from './Overlays';

interface SongTableProps {
  songs: Song[];
  queueLabel?: string | null;
  showAlbum?: boolean;
  showHeader?: boolean;
  query?: string;
  removeFromPlaylistId?: string;
  removeActionLabel?: string;
  onRemoveSong?: (song: Song) => void;
  emptyState?: ReactNode;
  className?: string;
}

function Highlighted({ text, query }: { text: string; query?: string }) {
  if (!query || !query.trim()) return <>{text}</>;
  return (
    <>
      {highlightSegments(text, query).map((segment, index) =>
        segment.hit ? (
          <mark key={index} className="text-hit">
            {segment.text}
          </mark>
        ) : (
          <span key={index}>{segment.text}</span>
        ),
      )}
    </>
  );
}

interface SongRowProps {
  song: Song;
  index: number;
  songs: Song[];
  queueLabel?: string | null;
  showAlbum: boolean;
  query?: string;
  removeFromPlaylistId?: string;
  removeActionLabel?: string;
  onRemoveSong?: (song: Song) => void;
}

function SongRow({
  song,
  index,
  songs,
  queueLabel,
  showAlbum,
  query,
  removeFromPlaylistId,
  removeActionLabel,
  onRemoveSong,
}: SongRowProps) {
  const overlays = useOverlays();
  const currentId = usePlayer((state) => state.currentSong?.id);
  const isPlaying = usePlayer((state) => state.isPlaying);
  const isCurrent = currentId === song.id;

  const handlePlay = () => {
    player.playFromList(songs, index, queueLabel ?? null);
  };

  const handleMore = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    overlays.openSongMenu(song, rect, {
      removeFromPlaylistId,
      removeAction:
        !removeFromPlaylistId && onRemoveSong
          ? {
              label: removeActionLabel ?? '从列表中移除',
              onRemove: () => onRemoveSong(song),
            }
          : undefined,
    });
  };

  return (
    <li className={cx('song-row', isCurrent && 'is-current')} aria-current={isCurrent ? 'true' : undefined}>
      <button
        type="button"
        className="song-row-main"
        onClick={handlePlay}
        aria-label={`播放 ${song.name} - ${artistNames(song.artists)}`}
      >
        <span className="song-index" aria-hidden="true">
          {isCurrent ? (
            <span className={cx('equalizer', isPlaying && 'is-playing')}>
              <i />
              <i />
              <i />
            </span>
          ) : (
            <>
              <span className="song-index-num">{String(index + 1).padStart(2, '0')}</span>
              <span className="song-index-play">
                <Icon name="play" size={16} />
              </span>
            </>
          )}
        </span>
        <span className="song-main">
          <Cover src={song.cover} alt={`${song.album.name} 专辑封面`} className="song-cover" />
          <span className="song-text">
            <span className="song-title">
              <Highlighted text={song.name} query={query} />
            </span>
            <span className="song-artist">
              <Highlighted text={artistNames(song.artists)} query={query} />
              {song.sourceLabel && (
                <span
                  className={cx('source-chip', song.simulated && 'is-simulated')}
                  title={song.simulated ? '模拟源内容（未接入真实平台接口）' : `来源：${song.sourceLabel}`}
                >
                  {song.sourceLabel}
                </span>
              )}
            </span>
          </span>
        </span>
        {showAlbum && (
          <span className="song-album" title={song.album.name}>
            <Highlighted text={song.album.name} query={query} />
          </span>
        )}
        <span className="song-duration">{formatClock(song.duration / 1000)}</span>
      </button>
      <button
        type="button"
        className="icon-btn song-more"
        aria-label={`${song.name} 的更多操作`}
        onClick={handleMore}
      >
        <Icon name="moreVert" size={19} />
      </button>
    </li>
  );
}

/**
 * 歌曲表格：首页新歌、搜索结果、歌单详情、收藏与队列页共用。
 * 点击任意行会以当前列表作为播放队列（从该曲开始），保证“下一首”符合直觉。
 */
export function SongTable({
  songs,
  queueLabel,
  showAlbum = true,
  showHeader = true,
  query,
  removeFromPlaylistId,
  removeActionLabel,
  onRemoveSong,
  emptyState,
  className,
}: SongTableProps) {
  if (!songs.length) {
    return <div className={cx('song-table song-table--empty', className)}>{emptyState}</div>;
  }
  return (
    <div className={cx('song-table', !showAlbum && 'song-table--no-album', className)}>
      {showHeader && (
        <div className="song-table-head" aria-hidden="true">
          <span>#</span>
          <span>标题</span>
          {showAlbum && <span>专辑</span>}
          <span className="align-right">时长</span>
          <span />
        </div>
      )}
      <ol className="song-list">
        {songs.map((song, index) => (
          <SongRow
            key={`${song.id}-${index}`}
            song={song}
            index={index}
            songs={songs}
            queueLabel={queueLabel}
            showAlbum={showAlbum}
            query={query}
            removeFromPlaylistId={removeFromPlaylistId}
            removeActionLabel={removeActionLabel}
            onRemoveSong={onRemoveSong}
          />
        ))}
      </ol>
    </div>
  );
}

export function SongTableSkeleton({ rows = 6, showAlbum = true }: { rows?: number; showAlbum?: boolean }) {
  return (
    <div className={cx('song-table song-table--skeleton', !showAlbum && 'song-table--no-album')} aria-hidden="true">
      <div className="song-skeleton-list">
        {Array.from({ length: rows }).map((_, index) => (
          <div key={index} className="song-skeleton-row">
            <span className="skeleton-block song-skeleton-index" />
            <span className="skeleton-block song-skeleton-cover" />
            <span className="song-skeleton-text">
              <span className="skeleton-block" style={{ width: `${38 + ((index * 17) % 32)}%` }} />
              <span className="skeleton-block skeleton-block--sm" style={{ width: `${22 + ((index * 11) % 20)}%` }} />
            </span>
            {showAlbum && (
              <span className="skeleton-block skeleton-block--sm song-skeleton-album" style={{ width: `${48 + ((index * 13) % 30)}%` }} />
            )}
            <span className="skeleton-block skeleton-block--sm song-skeleton-time" />
          </div>
        ))}
      </div>
    </div>
  );
}
