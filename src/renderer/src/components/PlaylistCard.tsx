import { useState, type MouseEvent } from 'react';
import type { Playlist } from '@/data/types';
import { getMusicAdapter } from '@/data/adapter';
import { player } from '@/store/player';
import { toast } from '@/lib/toast';
import { navigate } from '@/lib/router';
import { cx, formatPlayCount } from '@/lib/format';
import { Cover } from './Cover';
import { Icon } from './Icon';

interface PlaylistCardProps {
  playlist: Playlist;
  subtitle?: string;
  queueLabel?: string;
}

export function PlaylistCard({ playlist, subtitle, queueLabel }: PlaylistCardProps) {
  const [loadingPlay, setLoadingPlay] = useState(false);
  const open = () => navigate(`/playlist/${playlist.id}`);

  const handlePlay = async (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    if (loadingPlay) return;
    setLoadingPlay(true);
    try {
      const adapter = getMusicAdapter();
      // 真实接口的推荐 / 搜索歌单列表通常不带曲目 id，需要先取详情再播放
      let songIds = playlist.songIds;
      if (!songIds.length) {
        const detail = await adapter.getPlaylist(playlist.id);
        songIds = detail?.songIds ?? [];
      }
      const songs = await adapter.getSongsByIds(songIds);
      if (!songs.length) {
        toast.info('这个歌单里还没有歌曲');
        return;
      }
      player.playFromList(songs, 0, queueLabel ?? playlist.name);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '播放失败，请稍后再试');
    } finally {
      setLoadingPlay(false);
    }
  };

  return (
    <article className="playlist-card">
      <div className="playlist-card-cover-wrap">
        <button
          type="button"
          className="playlist-card-cover"
          onClick={open}
          aria-label={`查看歌单：${playlist.name}`}
        >
          <Cover src={playlist.cover} alt={`${playlist.name} 封面`} />
        </button>
        <span className="playlist-card-playcount">
          <Icon name="play" size={11} />
          {formatPlayCount(playlist.playCount)}
        </span>
        <button
          type="button"
          className="playlist-card-play"
          onClick={handlePlay}
          aria-label={`播放歌单：${playlist.name}`}
          disabled={loadingPlay}
        >
          <Icon name={loadingPlay ? 'refresh' : 'play'} size={22} className={loadingPlay ? 'spin' : undefined} />
        </button>
      </div>
      <button type="button" className="playlist-card-meta" onClick={open}>
        <span className="playlist-card-title">{playlist.name}</span>
        <span className="playlist-card-sub">
          {subtitle ?? `${playlist.songIds.length} 首 · ${playlist.tags.slice(0, 2).join(' / ') || '精选歌单'}`}
          {playlist.sourceLabel && (
            <span
              className={cx('source-chip', playlist.simulated && 'is-simulated')}
              title={playlist.simulated ? '模拟源内容（未接入真实平台接口）' : `来源：${playlist.sourceLabel}`}
            >
              {playlist.sourceLabel}
            </span>
          )}
        </span>
      </button>
    </article>
  );
}
