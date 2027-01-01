import { useEffect, useMemo, useRef, useState } from 'react';
import type { Playlist, Song } from '@/data/types';
import { getMusicAdapter } from '@/data/adapter';
import { Cover } from '@/components/Cover';
import { EmptyState } from '@/components/EmptyState';
import { Icon } from '@/components/Icon';
import { Modal } from '@/components/Modal';
import { useOverlays } from '@/components/Overlays';
import { SongTable, SongTableSkeleton } from '@/components/SongTable';
import {
  artistNames,
  cx,
  formatClock,
  formatPlayCount,
  formatTotalDuration,
} from '@/lib/format';
import { goBack } from '@/lib/router';
import { toast } from '@/lib/toast';
import { useLibrary, type UserPlaylist } from '@/store/library';
import { player } from '@/store/player';

interface PlaylistPageProps {
  playlistId: string;
}

function PlaylistHeroCover({
  playlist,
  songs,
  isUser,
}: {
  playlist: Playlist;
  songs: Song[];
  isUser: boolean;
}) {
  if (!isUser) {
    return <Cover src={playlist.cover} alt={`${playlist.name} 封面`} className="playlist-hero-cover" lazy={false} />;
  }
  const covers = songs.slice(0, 4);
  if (!covers.length) {
    return (
      <span className="playlist-hero-cover user-cover user-cover--empty" aria-label="歌单封面占位">
        <Icon name="queueMusic" size={58} />
      </span>
    );
  }
  return (
    <span className={`playlist-hero-cover user-cover user-cover--${covers.length}`}>
      {covers.map((song, index) => (
        <Cover
          key={`${song.id}-${index}`}
          src={song.cover}
          alt={`${song.album.name} 封面`}
          className="user-cover-cell"
          lazy={false}
        />
      ))}
    </span>
  );
}

function PageLoadingSkeleton() {
  return (
    <div className="page playlist-page" aria-busy="true" aria-label="正在加载歌单">
      <div className="skeleton-block playlist-skeleton-back" />
      <div className="playlist-hero playlist-hero--skeleton">
        <div className="skeleton-block playlist-skeleton-cover" />
        <div className="playlist-skeleton-copy">
          <div className="skeleton-block skeleton-block--sm" style={{ width: '18%' }} />
          <div className="skeleton-block" style={{ width: '62%', height: 44 }} />
          <div className="skeleton-block skeleton-block--sm" style={{ width: '86%' }} />
          <div className="skeleton-block skeleton-block--sm" style={{ width: '52%' }} />
          <div className="skeleton-block" style={{ width: 180, height: 44, borderRadius: 999 }} />
        </div>
      </div>
      <SongTableSkeleton rows={7} />
    </div>
  );
}

interface AddSongsDialogProps {
  open: boolean;
  target: UserPlaylist | null;
  onClose: () => void;
}

function AddSongsDialog({ open, target, onClose }: AddSongsDialogProps) {
  const { actions } = useLibrary();
  const [songs, setSongs] = useState<Song[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [keyword, setKeyword] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setSongs(null);
    setError(null);
    setKeyword('');
    setSelected(new Set());
    getMusicAdapter()
      .getAllSongs()
      .then((list) => {
        if (active) setSongs(list);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : '曲库加载失败');
      });
    return () => {
      active = false;
    };
  }, [open, reloadKey]);

  const existing = useMemo(() => new Set(target?.songIds ?? []), [target?.songIds]);

  const filtered = useMemo(() => {
    if (!songs) return [];
    const q = keyword.trim().toLowerCase();
    if (!q) return songs;
    return songs.filter((song) => {
      const haystack = `${song.name} ${artistNames(song.artists)} ${song.album.name} ${song.tags.join(' ')}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [songs, keyword]);

  const addable = filtered.filter((song) => !existing.has(song.id));

  const toggle = (song: Song) => {
    if (existing.has(song.id)) return;
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(song.id)) next.delete(song.id);
      else next.add(song.id);
      return next;
    });
  };

  const toggleAll = () => {
    setSelected((previous) => {
      const allSelected = addable.length > 0 && addable.every((song) => previous.has(song.id));
      const next = new Set(previous);
      if (allSelected) {
        addable.forEach((song) => next.delete(song.id));
      } else {
        addable.forEach((song) => next.add(song.id));
      }
      return next;
    });
  };

  const handleConfirm = () => {
    if (!target || selected.size === 0) return;
    const added = actions.addSongsToPlaylist(target.id, [...selected]);
    toast.success(added > 0 ? `已添加 ${added} 首歌曲到《${target.name}》` : '所选歌曲已经在歌单里了');
    onClose();
  };

  const allAddableSelected = addable.length > 0 && addable.every((song) => selected.has(song.id));

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={target ? `添加歌曲到《${target.name}》` : '添加歌曲'}
      description="从曲库中勾选歌曲，已在歌单中的歌曲不会重复添加。"
      size="lg"
      footer={
        <>
          <span className="modal-footer-note">
            {selected.size > 0 ? `已选择 ${selected.size} 首歌曲` : '请选择要添加的歌曲'}
          </span>
          <button type="button" className="btn btn--text" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="btn btn--filled"
            disabled={selected.size === 0}
            onClick={handleConfirm}
          >
            <Icon name="playlistAdd" size={18} />
            添加 {selected.size > 0 ? selected.size : ''} 首
          </button>
        </>
      }
    >
      <div className="add-songs">
        <div className="add-songs-toolbar">
          <div className="add-songs-search">
            <Icon name="search" size={18} />
            <input
              type="search"
              className="add-songs-input"
              value={keyword}
              placeholder="筛选歌曲、歌手或专辑"
              aria-label="筛选歌曲、歌手或专辑"
              data-autofocus
              autoComplete="off"
              onChange={(event) => setKeyword(event.target.value)}
            />
            {keyword && (
              <button
                type="button"
                className="icon-btn"
                aria-label="清空筛选"
                onClick={() => setKeyword('')}
              >
                <Icon name="close" size={16} />
              </button>
            )}
          </div>
          <button
            type="button"
            className="btn btn--tonal btn--sm"
            onClick={toggleAll}
            disabled={!addable.length}
          >
            <Icon name={allAddableSelected ? 'checkCircle' : 'check'} size={16} />
            {allAddableSelected ? '取消全选' : '全选可添加'}
          </button>
        </div>

        <div className="add-songs-list" role="group" aria-label="选择歌曲">
          {!songs && !error && (
            <div className="add-songs-status">
              <span className="spinner" aria-hidden="true" />
              正在加载曲库…
            </div>
          )}
          {error && (
            <div className="add-songs-status add-songs-status--error" role="alert">
              <Icon name="cloudOff" size={20} />
              <span>{error}</span>
              <button type="button" className="btn btn--tonal btn--sm" onClick={() => setReloadKey((key) => key + 1)}>
                <Icon name="refresh" size={15} />
                重试
              </button>
            </div>
          )}
          {songs && filtered.length === 0 && (
            <div className="add-songs-status">没有找到与「{keyword.trim()}」匹配的歌曲。</div>
          )}
          {songs &&
            filtered.map((song) => {
              const already = existing.has(song.id);
              const checked = already || selected.has(song.id);
              return (
                <button
                  key={song.id}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  aria-disabled={already}
                  className={cx('add-song-row', checked && 'is-checked', already && 'is-existing')}
                  onClick={() => toggle(song)}
                >
                  <span className="add-song-check" aria-hidden="true">
                    {checked && <Icon name="check" size={15} strokeWidth={2.4} />}
                  </span>
                  <Cover src={song.cover} alt={`${song.album.name} 封面`} className="add-song-cover" />
                  <span className="add-song-text">
                    <strong>{song.name}</strong>
                    <span>{artistNames(song.artists)}</span>
                  </span>
                  <span className="add-song-tag">{already ? '已在歌单' : song.tags[0] ?? '单曲'}</span>
                  <span className="add-song-duration">{formatClock(song.duration / 1000)}</span>
                </button>
              );
            })}
        </div>
      </div>
    </Modal>
  );
}

export function PlaylistPage({ playlistId }: PlaylistPageProps) {
  const { state: library, actions } = useLibrary();
  const overlays = useOverlays();
  const userPlaylist = library.playlists.find((item) => item.id === playlistId);
  const isUser = Boolean(userPlaylist);
  const userSongIdsKey = userPlaylist?.songIds.join(',') ?? '';

  const [remotePlaylist, setRemotePlaylist] = useState<Playlist | null>(null);
  const [songs, setSongs] = useState<Song[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [addOpen, setAddOpen] = useState(false);
  const [savedCopy, setSavedCopy] = useState(false);
  const lastIdRef = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    if (lastIdRef.current !== playlistId) {
      lastIdRef.current = playlistId;
      setLoading(true);
      setSongs([]);
      setRemotePlaylist(null);
      setNotFound(false);
      setError(null);
      setSavedCopy(false);
    }
    const adapter = getMusicAdapter();
    const load = async () => {
      try {
        if (userPlaylist) {
          const resolved = await adapter.getSongsByIds(userPlaylist.songIds);
          if (!active) return;
          setSongs(resolved);
          setNotFound(false);
          setError(null);
          setLoading(false);
          return;
        }
        const playlist = await adapter.getPlaylist(playlistId);
        if (!active) return;
        if (!playlist) {
          setRemotePlaylist(null);
          setNotFound(true);
          setLoading(false);
          return;
        }
        const resolved = await adapter.getSongsByIds(playlist.songIds);
        if (!active) return;
        setRemotePlaylist(playlist);
        setSongs(resolved);
        setNotFound(false);
        setError(null);
        setLoading(false);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : '歌单加载失败');
        setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [playlistId, isUser, userPlaylist, userSongIdsKey, reloadKey]);

  const playlist: Playlist | null = userPlaylist
    ? {
        id: userPlaylist.id,
        name: userPlaylist.name,
        cover: songs[0]?.cover ?? '',
        description: userPlaylist.description ?? '还没有简介。把此刻的心情，慢慢收进这个歌单里。',
        creator: { id: 'me', name: library.user?.nickname ?? '我' },
        tags: ['我的歌单'],
        playCount: 0,
        songIds: userPlaylist.songIds,
      }
    : remotePlaylist;

  const totalMs = songs.reduce((sum, song) => sum + song.duration, 0);

  const handlePlayAll = () => {
    if (!playlist || !songs.length) return;
    player.playFromList(songs, 0, playlist.name);
    toast.success(`开始播放：${playlist.name}`);
  };

  const handleSaveCatalogPlaylist = () => {
    if (!playlist || savedCopy) return;
    const baseName = playlist.name.slice(0, 20);
    let result = actions.createPlaylist(baseName, playlist.description, songs.map((song) => song.id));
    let attempt = 2;
    while (!result.ok && result.reason.includes('同名') && attempt <= 9) {
      result = actions.createPlaylist(
        `${baseName} (${attempt})`,
        playlist.description,
        songs.map((song) => song.id),
      );
      attempt += 1;
    }
    if (!result.ok) {
      toast.error(result.reason);
      return;
    }
    setSavedCopy(true);
    toast.success(`已收藏为我的歌单《${result.playlist.name}》`);
  };

  if (!isUser && loading) return <PageLoadingSkeleton />;

  if (!isUser && error) {
    return (
      <div className="page">
        <EmptyState
          icon="cloudOff"
          title="歌单加载失败"
          description={error}
          action={
            <div className="empty-actions">
              <button type="button" className="btn btn--tonal" onClick={() => goBack('/home')}>
                返回上一页
              </button>
              <button type="button" className="btn btn--filled" onClick={() => setReloadKey((key) => key + 1)}>
                <Icon name="refresh" size={18} />
                重新加载
              </button>
            </div>
          }
        />
      </div>
    );
  }

  if (!playlist || (!isUser && notFound)) {
    return (
      <div className="page">
        <EmptyState
          icon="queueMusic"
          title="没有找到这个歌单"
          description="它可能已被删除，或者链接已经失效。去音乐库看看其他歌单吧。"
          action={
            <button type="button" className="btn btn--filled" onClick={() => goBack('/favorites')}>
              <Icon name="favorite" size={18} />
              去我的收藏
            </button>
          }
        />
      </div>
    );
  }

  const updatedLabel = userPlaylist
    ? new Date(userPlaylist.updatedAt).toLocaleDateString('zh-CN', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      })
    : null;

  return (
    <div className="page playlist-page">
      <div className="page-topline">
        <button type="button" className="btn btn--text btn--sm back-btn" onClick={() => goBack('/favorites')}>
          <Icon name="chevronLeft" size={18} />
          返回
        </button>
      </div>

      <header className="playlist-hero">
        <div className="playlist-hero-art">
          <PlaylistHeroCover playlist={playlist} songs={songs} isUser={isUser} />
        </div>
        <div className="playlist-hero-copy">
          <span className="page-kicker">{isUser ? 'MY PLAYLIST · 我的歌单' : 'CURATED PLAYLIST · 精选歌单'}</span>
          <h1 className="playlist-hero-title">{playlist.name}</h1>
          <p className="playlist-hero-desc">{playlist.description}</p>
          <div className="playlist-hero-meta">
            <span className="creator-chip">
              <span className="creator-avatar" aria-hidden="true">
                {isUser ? '我' : playlist.creator.name.slice(0, 1)}
              </span>
              {playlist.creator.name}
            </span>
            <span className="meta-dot" aria-hidden="true" />
            <span>{playlist.songIds.length} 首歌曲</span>
            <span className="meta-dot" aria-hidden="true" />
            <span>{formatTotalDuration(totalMs || songs.reduce((sum, song) => sum + song.duration, 0))}</span>
            {!isUser && (
              <>
                <span className="meta-dot" aria-hidden="true" />
                <span>{formatPlayCount(playlist.playCount)} 次播放</span>
              </>
            )}
            {isUser && updatedLabel && (
              <>
                <span className="meta-dot" aria-hidden="true" />
                <span>更新于 {updatedLabel}</span>
              </>
            )}
          </div>
          <div className="playlist-hero-tags">
            {playlist.tags.map((tag) => (
              <span key={tag} className="tag-chip">
                {tag}
              </span>
            ))}
            {isUser && (
              <span className="tag-chip tag-chip--ghost">
                <Icon name="lock" size={13} />
                仅自己可见
              </span>
            )}
          </div>
          <div className="playlist-hero-actions">
            <button
              type="button"
              className="btn btn--filled btn--lg"
              onClick={handlePlayAll}
              disabled={!songs.length || (isUser && loading && !songs.length)}
            >
              <Icon name="play" size={22} />
              播放全部
            </button>
            {isUser ? (
              <>
                <button type="button" className="btn btn--tonal btn--lg" onClick={() => setAddOpen(true)}>
                  <Icon name="playlistAdd" size={20} />
                  添加歌曲
                </button>
                <button
                  type="button"
                  className="btn btn--tonal btn--lg"
                  onClick={() => overlays.openRenamePlaylist(userPlaylist!)}
                >
                  <Icon name="edit" size={19} />
                  重命名
                </button>
                <button
                  type="button"
                  className="btn btn--outline btn--lg playlist-delete-btn"
                  onClick={() => overlays.openDeletePlaylist(userPlaylist!)}
                >
                  <Icon name="delete" size={19} />
                  删除
                </button>
              </>
            ) : (
              <button
                type="button"
                className={cx('btn btn--tonal btn--lg', savedCopy && 'is-saved')}
                onClick={handleSaveCatalogPlaylist}
                disabled={savedCopy || !songs.length}
              >
                <Icon name={savedCopy ? 'checkCircle' : 'favorite'} size={19} />
                {savedCopy ? '已收藏到音乐库' : '收藏歌单'}
              </button>
            )}
          </div>
        </div>
      </header>

      <section className="playlist-tracks">
        <div className="track-toolbar">
          <div>
            <h2 className="track-toolbar-title">曲目列表</h2>
            <p className="track-toolbar-sub">
              共 {songs.length} 首
              {songs.length > 0 ? ` · 总时长 ${formatTotalDuration(totalMs)}` : ''}
              {isUser ? ' · 点击右侧「⋯」可管理单曲' : ''}
            </p>
          </div>
          {isUser && songs.length > 0 && (
            <button type="button" className="btn btn--tonal btn--sm" onClick={() => setAddOpen(true)}>
              <Icon name="playlistAdd" size={17} />
              添加歌曲
            </button>
          )}
        </div>

        {isUser && error ? (
          <EmptyState
            compact
            icon="cloudOff"
            title="歌单歌曲加载失败"
            description={error}
            action={
              <button type="button" className="btn btn--filled" onClick={() => setReloadKey((key) => key + 1)}>
                <Icon name="refresh" size={18} />
                重新加载
              </button>
            }
          />
        ) : isUser && loading && !songs.length && userPlaylist?.songIds.length ? (
          <SongTableSkeleton rows={Math.min(5, userPlaylist.songIds.length)} />
        ) : (
          <SongTable
            songs={songs}
            queueLabel={playlist.name}
            removeFromPlaylistId={isUser ? playlist.id : undefined}
            emptyState={
              <EmptyState
                icon="queueMusic"
                title="歌单里还没有歌曲"
                description={
                  isUser
                    ? '把喜欢的歌一首一首放进来，慢慢组成只属于你的歌单。'
                    : '这个歌单暂时是空的，去别处逛逛吧。'
                }
                action={
                  isUser ? (
                    <button type="button" className="btn btn--filled" onClick={() => setAddOpen(true)}>
                      <Icon name="playlistAdd" size={18} />
                      添加歌曲
                    </button>
                  ) : undefined
                }
              />
            }
          />
        )}
      </section>

      {isUser && (
        <AddSongsDialog open={addOpen} target={userPlaylist ?? null} onClose={() => setAddOpen(false)} />
      )}
    </div>
  );
}
