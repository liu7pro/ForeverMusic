import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import type { Song } from '@/data/types';
import { getMusicAdapter } from '@/data/adapter';
import { Cover } from '@/components/Cover';
import { EmptyState } from '@/components/EmptyState';
import { Icon } from '@/components/Icon';
import { useOverlays } from '@/components/Overlays';
import { SongTable, SongTableSkeleton } from '@/components/SongTable';
import { cx, formatDateKicker, initialsOf } from '@/lib/format';
import { navigate, useRoute } from '@/lib/router';
import { toast } from '@/lib/toast';
import { useLibrary, type UserPlaylist } from '@/store/library';
import { player } from '@/store/player';

interface UserPlaylistCardProps {
  playlist: UserPlaylist;
  coverSongs: Song[];
  onRename: () => void;
  onDelete: () => void;
}

function UserPlaylistCard({ playlist, coverSongs, onRename, onDelete }: UserPlaylistCardProps) {
  const [busy, setBusy] = useState(false);
  const open = () => navigate(`/playlist/${playlist.id}`);

  const handlePlay = async (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    if (busy) return;
    if (!playlist.songIds.length) {
      toast.info('这个歌单里还没有歌曲');
      return;
    }
    setBusy(true);
    try {
      const songs = await getMusicAdapter().getSongsByIds(playlist.songIds);
      if (!songs.length) {
        toast.info('歌单里的歌曲暂时无法播放');
        return;
      }
      player.playFromList(songs, 0, playlist.name);
      toast.success(`开始播放：${playlist.name}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '播放失败');
    } finally {
      setBusy(false);
    }
  };

  const covers = coverSongs.slice(0, 4);
  const updated = new Date(playlist.updatedAt).toLocaleDateString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
  });

  return (
    <article className="playlist-card user-playlist-card">
      <div className="playlist-card-cover-wrap">
        <button
          type="button"
          className="playlist-card-cover"
          onClick={open}
          aria-label={`打开歌单：${playlist.name}`}
        >
          {covers.length ? (
            <span className={`user-cover user-cover--${covers.length}`}>
              {covers.map((song, index) => (
                <Cover
                  key={`${song.id}-${index}`}
                  src={song.cover}
                  alt={`${song.album.name} 封面`}
                  className="user-cover-cell"
                />
              ))}
            </span>
          ) : (
            <span className="user-cover user-cover--empty">
              <Icon name="queueMusic" size={44} />
            </span>
          )}
        </button>
        <span className="playlist-card-playcount">
          <Icon name="queueMusic" size={12} />
          {playlist.songIds.length} 首
        </span>
        <div className="user-playlist-actions">
          <button
            type="button"
            className="cover-action-btn"
            aria-label={`重命名歌单：${playlist.name}`}
            title="重命名"
            onClick={(event) => {
              event.stopPropagation();
              onRename();
            }}
          >
            <Icon name="edit" size={17} />
          </button>
          <button
            type="button"
            className="cover-action-btn cover-action-btn--danger"
            aria-label={`删除歌单：${playlist.name}`}
            title="删除歌单"
            onClick={(event) => {
              event.stopPropagation();
              onDelete();
            }}
          >
            <Icon name="delete" size={17} />
          </button>
        </div>
        <button
          type="button"
          className="playlist-card-play"
          onClick={handlePlay}
          disabled={busy || !playlist.songIds.length}
          aria-label={`播放歌单：${playlist.name}`}
        >
          <Icon name={busy ? 'refresh' : 'play'} size={22} className={busy ? 'spin' : undefined} />
        </button>
      </div>
      <button type="button" className="playlist-card-meta" onClick={open}>
        <span className="playlist-card-title">{playlist.name}</span>
        <span className="playlist-card-sub">
          {playlist.songIds.length} 首 · 更新于 {updated}
        </span>
      </button>
    </article>
  );
}

export function FavoritesPage() {
  const { state: library, actions } = useLibrary();
  const overlays = useOverlays();
  const route = useRoute();
  const tab = route.query.get('tab') === 'playlists' ? 'playlists' : 'songs';

  const [likedSongs, setLikedSongs] = useState<Song[]>([]);
  const [likedLoading, setLikedLoading] = useState(true);
  const [likedError, setLikedError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [coverSongs, setCoverSongs] = useState<Map<string, Song>>(new Map());

  const likedKey = library.likedSongIds.join(',');
  const playlistSongIdsKey = library.playlists.map((playlist) => `${playlist.id}:${playlist.songIds.join('+')}`).join('|');
  const uniquePlaylistSongIds = useMemo(() => {
    const ids = new Set<string>();
    library.playlists.forEach((playlist) => playlist.songIds.forEach((id) => ids.add(id)));
    return [...ids];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playlistSongIdsKey]);

  useEffect(() => {
    let active = true;
    if (!library.likedSongIds.length) {
      setLikedSongs([]);
      setLikedLoading(false);
      setLikedError(null);
      return;
    }
    setLikedLoading(true);
    setLikedError(null);
    getMusicAdapter()
      .getSongsByIds(library.likedSongIds)
      .then((songs) => {
        if (!active) return;
        setLikedSongs(songs);
        setLikedLoading(false);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setLikedError(error instanceof Error ? error.message : '喜欢的歌曲加载失败');
        setLikedLoading(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [likedKey, reloadKey]);

  useEffect(() => {
    let active = true;
    if (!uniquePlaylistSongIds.length) {
      setCoverSongs(new Map());
      return;
    }
    getMusicAdapter()
      .getSongsByIds(uniquePlaylistSongIds)
      .then((songs) => {
        if (!active) return;
        setCoverSongs(new Map(songs.map((song) => [song.id, song])));
      })
      .catch(() => {
        // 封面解析失败时保持旧数据，不阻塞歌单管理
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playlistSongIdsKey, reloadKey]);

  const displayLikedSongs = library.likedSongIds
    .map((id) => likedSongs.find((song) => song.id === id))
    .filter((song): song is Song => Boolean(song));

  const setTab = (next: 'songs' | 'playlists') => {
    navigate(next === 'playlists' ? '/favorites?tab=playlists' : '/favorites', { replace: true });
  };

  const handlePlayLiked = () => {
    if (!displayLikedSongs.length) return;
    player.playFromList(displayLikedSongs, 0, '我喜欢的音乐');
    toast.success('开始播放：我喜欢的音乐');
  };

  const handleToggleLike = (song: Song) => {
    actions.toggleLike(song.id);
    toast.info(`已取消喜欢：${song.name}`);
  };

  return (
    <div className="page favorites-page">
      <header className="page-head">
        <div>
          <span className="page-kicker">
            LIBRARY · {formatDateKicker()} {library.user ? `· ${library.user.nickname}` : '· 本地音乐库'}
          </span>
          <h1 className="page-title">收藏与歌单</h1>
          <p className="page-subtitle">你把喜欢的都留在了这里，按心情分成不同的角落。</p>
        </div>
        <div className="page-head-actions">
          {library.user ? (
            <span className="library-user-chip">
              <span className="library-user-avatar">{initialsOf(library.user.nickname)}</span>
              {library.user.nickname}
            </span>
          ) : (
            <button type="button" className="btn btn--tonal" onClick={() => navigate('/login')}>
              <Icon name="login" size={18} />
              登录同步
            </button>
          )}
          <button type="button" className="btn btn--filled" onClick={() => overlays.openCreatePlaylist()}>
            <Icon name="add" size={19} />
            新建歌单
          </button>
        </div>
      </header>

      <div className="tabs favorites-tabs" role="tablist" aria-label="收藏分类">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'songs'}
          className={cx('tab', tab === 'songs' && 'is-active')}
          onClick={() => setTab('songs')}
        >
          <Icon name="favoriteFilled" size={16} />
          我喜欢的音乐
          <span className="tab-count">{library.likedSongIds.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'playlists'}
          className={cx('tab', tab === 'playlists' && 'is-active')}
          onClick={() => setTab('playlists')}
        >
          <Icon name="queueMusic" size={17} />
          我的歌单
          <span className="tab-count">{library.playlists.length}</span>
        </button>
      </div>

      {tab === 'songs' && (
        <div className="favorites-panel" role="tabpanel">
          <section className="liked-hero" aria-label="我喜欢的音乐">
            <span className="liked-hero-pattern liked-hero-pattern--one" aria-hidden="true" />
            <span className="liked-hero-pattern liked-hero-pattern--two" aria-hidden="true" />
            <div className="liked-hero-art" aria-hidden="true">
              <Icon name="favoriteFilled" size={56} />
            </div>
            <div className="liked-hero-copy">
              <span className="overline">LIKED SONGS</span>
              <h2>我喜欢的音乐</h2>
              <p>
                {library.likedSongIds.length > 0
                  ? `${library.likedSongIds.length} 首歌曲 · 每一首都是某一天的心情切片`
                  : '还没有喜欢的歌曲，遇到心动的旋律就点亮红心吧。'}
              </p>
            </div>
            <button
              type="button"
              className="btn liked-hero-play"
              onClick={handlePlayLiked}
              disabled={!displayLikedSongs.length}
            >
              <Icon name="play" size={20} />
              播放全部
            </button>
          </section>

          {likedError && (
            <EmptyState
              icon="cloudOff"
              title="喜欢的歌曲加载失败"
              description={likedError}
              action={
                <button type="button" className="btn btn--filled" onClick={() => setReloadKey((key) => key + 1)}>
                  <Icon name="refresh" size={18} />
                  重新加载
                </button>
              }
            />
          )}

          {!likedError && likedLoading && displayLikedSongs.length === 0 && library.likedSongIds.length > 0 && (
            <SongTableSkeleton rows={Math.min(6, library.likedSongIds.length)} />
          )}

          {!likedError && !(likedLoading && displayLikedSongs.length === 0 && library.likedSongIds.length > 0) && (
            <SongTable
              songs={displayLikedSongs}
              queueLabel="我喜欢的音乐"
              removeActionLabel="取消喜欢"
              onRemoveSong={handleToggleLike}
              emptyState={
                <EmptyState
                  icon="favorite"
                  title="还没有喜欢的歌曲"
                  description="遇到喜欢的歌，点一下红心，它就会住进这里。"
                  action={
                    <button type="button" className="btn btn--filled" onClick={() => navigate('/home')}>
                      <Icon name="home" size={18} />
                      去发现音乐
                    </button>
                  }
                />
              }
            />
          )}
        </div>
      )}

      {tab === 'playlists' && (
        <div className="favorites-panel" role="tabpanel">
          <div className="favorites-playlists-head">
            <p>
              共 {library.playlists.length} 个歌单 · 支持新建、重命名、删除与增删歌曲
            </p>
            <span className="library-local-note">
              <Icon name="lock" size={14} />
              歌单保存在这台设备上
            </span>
          </div>
          <div className="playlist-grid">
            <button type="button" className="playlist-create-card" onClick={() => overlays.openCreatePlaylist()}>
              <span className="playlist-create-icon" aria-hidden="true">
                <Icon name="add" size={30} />
              </span>
              <strong>新建歌单</strong>
              <span>把不同心情分开收藏</span>
            </button>
            {library.playlists.map((playlist) => (
              <UserPlaylistCard
                key={playlist.id}
                playlist={playlist}
                coverSongs={playlist.songIds
                  .map((id) => coverSongs.get(id))
                  .filter((song): song is Song => Boolean(song))}
                onRename={() => overlays.openRenamePlaylist(playlist)}
                onDelete={() => overlays.openDeletePlaylist(playlist)}
              />
            ))}
          </div>
          {library.playlists.length === 0 && (
            <EmptyState
              compact
              icon="queueMusic"
              title="还没有创建歌单"
              description="点击「新建歌单」，给最近循环的歌曲安个家。"
              action={
                <button type="button" className="btn btn--filled" onClick={() => overlays.openCreatePlaylist()}>
                  <Icon name="add" size={18} />
                  新建歌单
                </button>
              }
            />
          )}
        </div>
      )}
    </div>
  );
}
