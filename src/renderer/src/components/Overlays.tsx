import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import type { Song } from '@/data/types';
import { useLibrary, type UserPlaylist } from '@/store/library';
import { player } from '@/store/player';
import { artistNames, cx } from '@/lib/format';
import { navigate, useRoute } from '@/lib/router';
import { toast } from '@/lib/toast';
import {
  DEFAULT_API_BASE,
  getAdapterConfig,
  invalidateMusicAdapter,
  saveAdapterConfig,
  type AdapterKind,
} from '@/data/adapter';
import { clearLyricsCache } from '@/lyrics/useLyrics';
import { Cover } from './Cover';
import { Icon } from './Icon';
import { Modal } from './Modal';
import { QueueSheet } from './QueueSheet';

interface SongMenuRemoveAction {
  label: string;
  onRemove: () => void;
}

interface SongMenuRequest {
  song: Song;
  anchor: DOMRect;
  removeFromPlaylistId?: string;
  removeAction?: SongMenuRemoveAction;
}

interface SongMenuOptions {
  removeFromPlaylistId?: string;
  removeAction?: SongMenuRemoveAction;
}

interface OverlayContextValue {
  openSongMenu: (song: Song, anchor: DOMRect, options?: SongMenuOptions) => void;
  openCreatePlaylist: () => void;
  openRenamePlaylist: (playlist: UserPlaylist) => void;
  openDeletePlaylist: (playlist: UserPlaylist) => void;
  openAddToPlaylist: (songIds: string[]) => void;
  openQueueSheet: () => void;
  openSettings: () => void;
}

const OverlayContext = createContext<OverlayContextValue | null>(null);

export function useOverlays(): OverlayContextValue {
  const context = useContext(OverlayContext);
  if (!context) throw new Error('useOverlays 必须在 OverlayProvider 内使用');
  return context;
}

// ---------------------------------------------------------------------------
// 歌曲更多菜单
// ---------------------------------------------------------------------------
interface SongMenuPopoverProps {
  request: SongMenuRequest | null;
  onClose: () => void;
  onAddToPlaylist: (songIds: string[]) => void;
}

function SongMenuPopover({ request, onClose, onAddToPlaylist }: SongMenuPopoverProps) {
  const { state, actions } = useLibrary();
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useLayoutEffect(() => {
    if (!request) {
      setPosition(null);
      return;
    }
    const menu = menuRef.current;
    if (!menu) return;
    const width = menu.offsetWidth || 256;
    const height = menu.offsetHeight || 300;
    const margin = 12;
    const left = Math.min(
      Math.max(margin, request.anchor.right - width),
      Math.max(margin, window.innerWidth - width - margin),
    );
    let top = request.anchor.bottom + 8;
    if (top + height > window.innerHeight - margin) {
      top = Math.max(margin, request.anchor.top - height - 8);
    }
    setPosition({ left, top });
  }, [request]);

  useEffect(() => {
    if (!request) return;
    const handlePointerDown = (event: PointerEvent) => {
      const menu = menuRef.current;
      if (menu && event.target instanceof Node && menu.contains(event.target)) return;
      onCloseRef.current();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current();
    };
    const handleDismiss = () => onCloseRef.current();
    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleDismiss);
    window.addEventListener('scroll', handleDismiss, true);
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleDismiss);
      window.removeEventListener('scroll', handleDismiss, true);
    };
  }, [request]);

  if (!request) return null;
  const { song, removeFromPlaylistId, removeAction } = request;
  const liked = state.likedSongIds.includes(song.id);
  const close = () => onCloseRef.current();

  const handleToggleLike = () => {
    const nowLiked = actions.toggleLike(song.id);
    toast.success(nowLiked ? `已添加到我喜欢的音乐：${song.name}` : `已取消喜欢：${song.name}`);
    close();
  };
  const handlePlayNext = () => {
    const hadSong = Boolean(player.getState().currentSong);
    player.enqueueNext(song);
    toast.success(hadSong ? `下一首播放：${song.name}` : `已开始播放：${song.name}`);
    close();
  };
  const handleEnqueue = () => {
    if (!player.getState().queue.length) {
      player.playFromList([song], 0, null);
      toast.success(`已开始播放：${song.name}`);
    } else {
      player.enqueue(song);
      toast.success(`已加入播放队列：${song.name}`);
    }
    close();
  };
  const handleAddToPlaylist = () => {
    close();
    onAddToPlaylist([song.id]);
  };
  const handleRemove = () => {
    if (removeFromPlaylistId) {
      actions.removeSongFromPlaylist(removeFromPlaylistId, song.id);
      toast.success(`已从歌单移除：${song.name}`);
    } else if (removeAction) {
      removeAction.onRemove();
    }
    close();
  };

  return createPortal(
    <div
      ref={menuRef}
      className="song-menu"
      role="menu"
      aria-label={`${song.name} 的操作菜单`}
      style={{
        left: position?.left ?? -9999,
        top: position?.top ?? -9999,
        visibility: position ? 'visible' : 'hidden',
      }}
    >
      <div className="song-menu-head">
        <Cover src={song.cover} alt={`${song.album.name} 专辑封面`} className="song-menu-cover" lazy={false} />
        <div className="song-menu-info">
          <strong>{song.name}</strong>
          <span>{artistNames(song.artists)}</span>
        </div>
      </div>
      <div className="song-menu-divider" />
      <button type="button" role="menuitem" className="song-menu-item" onClick={handleToggleLike}>
        <Icon name={liked ? 'favoriteFilled' : 'favorite'} size={19} />
        <span>{liked ? '取消喜欢' : '喜欢这首歌'}</span>
      </button>
      <button type="button" role="menuitem" className="song-menu-item" onClick={handlePlayNext}>
        <Icon name="queuePlayNext" size={19} />
        <span>下一首播放</span>
      </button>
      <button type="button" role="menuitem" className="song-menu-item" onClick={handleEnqueue}>
        <Icon name="queueMusic" size={19} />
        <span>加入播放队列</span>
      </button>
      <button type="button" role="menuitem" className="song-menu-item" onClick={handleAddToPlaylist}>
        <Icon name="playlistAdd" size={19} />
        <span>添加到歌单…</span>
      </button>
      {(removeFromPlaylistId || removeAction) && (
        <>
          <div className="song-menu-divider" />
          <button
            type="button"
            role="menuitem"
            className="song-menu-item song-menu-item--danger"
            onClick={handleRemove}
          >
            <Icon name="delete" size={19} />
            <span>{removeAction?.label ?? '从当前歌单移除'}</span>
          </button>
        </>
      )}
    </div>,
    document.body,
  );
}

// ---------------------------------------------------------------------------
// 新建 / 重命名歌单
// ---------------------------------------------------------------------------
type PlaylistDialogState =
  | { mode: 'create' }
  | { mode: 'rename'; playlist: UserPlaylist }
  | null;

interface PlaylistNameDialogProps {
  state: PlaylistDialogState;
  onClose: () => void;
}

function PlaylistNameDialog({ state, onClose }: PlaylistNameDialogProps) {
  const { actions } = useLibrary();
  const formId = useId();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!state) return;
    setName(state.mode === 'rename' ? state.playlist.name : '');
    setDescription('');
    setError(null);
  }, [state]);

  const isCreate = state?.mode === 'create';

  const handleSubmit = (event?: FormEvent) => {
    event?.preventDefault();
    if (!state) return;
    if (state.mode === 'create') {
      const result = actions.createPlaylist(name, description);
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      toast.success(`已创建歌单《${result.playlist.name}》`);
      onClose();
    } else {
      const result = actions.renamePlaylist(state.playlist.id, name);
      if (!result.ok) {
        setError(result.reason ?? '重命名失败');
        return;
      }
      toast.success(`已重命名为《${name.trim()}》`);
      onClose();
    }
  };

  return (
    <Modal
      open={state !== null}
      onClose={onClose}
      title={isCreate ? '新建歌单' : '重命名歌单'}
      description={isCreate ? '给新歌单起个名字，之后再慢慢把喜欢的歌放进去。' : '修改后的名称会立即显示在音乐库中。'}
      footer={
        <>
          <button type="button" className="btn btn--text" onClick={onClose}>
            取消
          </button>
          <button type="submit" form={formId} className="btn btn--filled">
            {isCreate ? '创建歌单' : '保存名称'}
          </button>
        </>
      }
    >
      <form id={formId} className="form-stack" onSubmit={handleSubmit} noValidate>
        <label className="field">
          <span className="field-label">歌单名称</span>
          <input
            className={cx('text-field', error && 'has-error')}
            type="text"
            value={name}
            maxLength={24}
            placeholder="例如：深夜循环"
            data-autofocus
            autoComplete="off"
            onChange={(event) => {
              setName(event.target.value);
              if (error) setError(null);
            }}
          />
          <span className="field-foot">
            <span className={cx('field-error', !error && 'is-placeholder')} role={error ? 'alert' : undefined}>
              {error ?? '最多 24 个字符'}
            </span>
            <span className="field-count">{name.trim().length}/24</span>
          </span>
        </label>
        {isCreate && (
          <label className="field">
            <span className="field-label">
              简介 <em>选填</em>
            </span>
            <textarea
              className="text-field text-field--area"
              value={description}
              maxLength={80}
              rows={3}
              placeholder="用一句话描述这个歌单的氛围…"
              onChange={(event) => setDescription(event.target.value)}
            />
          </label>
        )}
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// 删除歌单确认
// ---------------------------------------------------------------------------
interface DeletePlaylistDialogProps {
  target: UserPlaylist | null;
  onClose: () => void;
}

function DeletePlaylistDialog({ target, onClose }: DeletePlaylistDialogProps) {
  const { actions } = useLibrary();
  const route = useRoute();
  const handleDelete = () => {
    if (!target) return;
    actions.deletePlaylist(target.id);
    if (route.name === 'playlist' && route.params.id === target.id) {
      navigate('/favorites?tab=playlists', { replace: true });
    }
    toast.success(`已删除歌单《${target.name}》`);
    onClose();
  };
  return (
    <Modal
      open={target !== null}
      onClose={onClose}
      title="删除这个歌单？"
      description={
        target
          ? `《${target.name}》中共有 ${target.songIds.length} 首歌曲。删除歌单不会移除已喜欢的歌曲，但此操作无法撤销。`
          : undefined
      }
      footer={
        <>
          <button type="button" className="btn btn--text" onClick={onClose}>
            取消
          </button>
          <button type="button" className="btn btn--danger" onClick={handleDelete} data-autofocus>
            <Icon name="delete" size={18} />
            删除歌单
          </button>
        </>
      }
    >
      <div className="confirm-note">
        <span className="confirm-note-icon" aria-hidden="true">
          <Icon name="info" size={20} />
        </span>
        <p>歌单里的歌曲仍可以通过搜索找到；如果之后想恢复，只能重新创建并添加。</p>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// 添加到歌单（支持内联新建）
// ---------------------------------------------------------------------------
interface AddToPlaylistDialogProps {
  targetIds: string[] | null;
  onClose: () => void;
}

function AddToPlaylistDialog({ targetIds, onClose }: AddToPlaylistDialogProps) {
  const { state, actions } = useLibrary();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const targetKey = targetIds?.join(',') ?? '';

  useEffect(() => {
    if (!targetIds) return;
    setSelected(new Set());
    setCreating(false);
    setNewName('');
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetKey]);

  const ids = targetIds ?? [];
  const count = ids.length;

  const toggle = (id: string) => {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleConfirm = () => {
    if (!selected.size) return;
    let addedTotal = 0;
    let targetCount = 0;
    for (const playlist of state.playlists) {
      if (!selected.has(playlist.id)) continue;
      const added = actions.addSongsToPlaylist(playlist.id, ids);
      if (added > 0) {
        addedTotal += added;
        targetCount += 1;
      }
    }
    if (addedTotal > 0) {
      toast.success(`已添加 ${addedTotal} 首歌曲到 ${targetCount} 个歌单`);
    } else {
      toast.info('所选歌曲已经在这些歌单里了');
    }
    onClose();
  };

  const handleInlineCreate = () => {
    const result = actions.createPlaylist(newName, undefined, ids);
    if (!result.ok) {
      setError(result.reason);
      return;
    }
    toast.success(`已创建《${result.playlist.name}》并添加 ${count} 首歌曲`);
    onClose();
  };

  return (
    <Modal
      open={targetIds !== null}
      onClose={onClose}
      title="添加到歌单"
      description={`将 ${count} 首歌曲添加到你的歌单，可同时选择多个。`}
      size="md"
      footer={
        <>
          <span className="modal-footer-note">
            {selected.size > 0 ? `已选择 ${selected.size} 个歌单` : '请选择要添加到的歌单'}
          </span>
          <button type="button" className="btn btn--text" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="btn btn--filled"
            onClick={handleConfirm}
            disabled={selected.size === 0}
          >
            <Icon name="playlistAdd" size={18} />
            添加
          </button>
        </>
      }
    >
      <div className="playlist-picker">
        <div className="playlist-picker-toolbar">
          <span className="playlist-picker-title">我的歌单</span>
          <button
            type="button"
            className="btn btn--tonal btn--sm"
            onClick={() => {
              setCreating((value) => !value);
              setError(null);
            }}
          >
            <Icon name="add" size={17} />
            <span>新建歌单</span>
          </button>
        </div>

        {creating && (
          <div className="playlist-inline-create">
            <input
              className={cx('text-field', error && 'has-error')}
              type="text"
              value={newName}
              maxLength={24}
              placeholder="新歌单名称"
              autoComplete="off"
              autoFocus
              data-autofocus
              onChange={(event) => {
                setNewName(event.target.value);
                if (error) setError(null);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  handleInlineCreate();
                }
              }}
            />
            <button type="button" className="btn btn--filled btn--sm" onClick={handleInlineCreate}>
              创建并添加
            </button>
          </div>
        )}
        {creating && error && (
          <p className="field-error playlist-inline-error" role="alert">
            {error}
          </p>
        )}

        <div className="playlist-picker-list" role="group" aria-label="选择歌单">
          {state.playlists.length === 0 && !creating && (
            <p className="playlist-picker-empty">还没有歌单，点击「新建歌单」创建一个吧。</p>
          )}
          {state.playlists.map((playlist) => {
            const checked = selected.has(playlist.id);
            const existing = ids.filter((id) => playlist.songIds.includes(id)).length;
            return (
              <button
                key={playlist.id}
                type="button"
                className={cx('playlist-pick-row', checked && 'is-selected')}
                role="checkbox"
                aria-checked={checked}
                onClick={() => toggle(playlist.id)}
              >
                <span className="playlist-pick-check" aria-hidden="true">
                  {checked && <Icon name="check" size={16} strokeWidth={2.4} />}
                </span>
                <span className="playlist-pick-icon" aria-hidden="true">
                  <Icon name="queueMusic" size={20} />
                </span>
                <span className="playlist-pick-text">
                  <strong>{playlist.name}</strong>
                  <span>
                    {playlist.songIds.length} 首歌曲
                    {existing > 0 ? ` · 已包含 ${existing}/${count}` : ''}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// 设置：数据源切换（mock / 网易云 API）与外观
// ---------------------------------------------------------------------------
interface SettingsDialogProps {
  open: boolean;
  onClose: () => void;
}

function SettingsDialog({ open, onClose }: SettingsDialogProps) {
  const { state, actions } = useLibrary();
  const [kind, setKind] = useState<AdapterKind>('mock');
  const [apiBase, setApiBase] = useState(DEFAULT_API_BASE);
  const [theme, setTheme] = useState(state.theme);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const config = getAdapterConfig();
    setKind(config.kind);
    setApiBase(config.apiBase);
    setTheme(state.theme);
    setError(null);
    // 只在打开时同步一次，避免切换外观时重置表单
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const handleSave = () => {
    const original = getAdapterConfig();
    const normalizedBase = apiBase.trim().replace(/\/+$/, '') || DEFAULT_API_BASE;
    if (kind === 'netease') {
      try {
        const parsed = new URL(normalizedBase);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          setError('API 地址需要以 http:// 或 https:// 开头');
          return;
        }
      } catch {
        setError('API 地址格式不正确，例如 http://127.0.0.1:3000');
        return;
      }
    }
    const adapterChanged = kind !== original.kind || (kind === 'netease' && normalizedBase !== original.apiBase);
    if (theme !== state.theme) actions.setTheme(theme);
    if (adapterChanged) {
      saveAdapterConfig({ kind, apiBase: normalizedBase });
      invalidateMusicAdapter();
      clearLyricsCache();
      onClose();
      toast.info('数据源已更新，正在重新载入 ForeverMusic…');
      window.setTimeout(() => window.location.reload(), 450);
      return;
    }
    onClose();
    toast.success(theme !== state.theme ? '设置已更新' : '设置没有变化');
  };

  const bridge = typeof window !== 'undefined' ? window.foreverMusic : undefined;
  const runtimeLabel = bridge
    ? `Electron ${bridge.versions.electron} · ${bridge.platform}`
    : '浏览器预览模式（开发调试）';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="设置"
      description="选择音乐数据源与界面外观。所有偏好仅保存在本机。"
      size="md"
      footer={
        <>
          <button type="button" className="btn btn--text" onClick={onClose}>
            取消
          </button>
          <button type="button" className="btn btn--filled" onClick={handleSave}>
            保存并应用
          </button>
        </>
      }
    >
      <div className="settings-stack">
        <section className="settings-section">
          <h3 className="settings-heading">数据源</h3>
          <p className="settings-hint">
            UI 与歌词模块只依赖 MusicAdapter 接口，可随时替换为真实音源。切换数据源会自动重新载入应用。
          </p>
          <div className="adapter-options" role="radiogroup" aria-label="音乐数据源">
            <button
              type="button"
              role="radio"
              aria-checked={kind === 'mock'}
              className={cx('adapter-card', kind === 'mock' && 'is-selected')}
              onClick={() => {
                setKind('mock');
                setError(null);
              }}
            >
              <span className="adapter-card-icon" aria-hidden="true">
                <Icon name="album" size={22} />
              </span>
              <span className="adapter-card-text">
                <strong>
                  本地演示数据
                  <span className="adapter-tag">Mock Adapter</span>
                </strong>
                <span>内置 26 首原创演示音轨、全部封面与逐字歌词，完全离线可用，开箱即用。</span>
              </span>
              <span className="adapter-radio" aria-hidden="true">
                {kind === 'mock' && <span />}
              </span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={kind === 'netease'}
              className={cx('adapter-card', kind === 'netease' && 'is-selected')}
              onClick={() => {
                setKind('netease');
                setError(null);
              }}
            >
              <span className="adapter-card-icon adapter-card-icon--cloud" aria-hidden="true">
                <Icon name="headphones" size={22} />
              </span>
              <span className="adapter-card-text">
                <strong>
                  网易云 API Enhanced
                  <span className="adapter-tag">真实接口</span>
                </strong>
                <span>
                  连接自建 NeteaseCloudMusicApiEnhanced 服务，支持搜索、歌单、播放地址与逐字歌词（/lyric/new → /lyric 自动降级）。
                </span>
              </span>
              <span className="adapter-radio" aria-hidden="true">
                {kind === 'netease' && <span />}
              </span>
            </button>
          </div>
          {kind === 'netease' && (
            <label className="field settings-api-field">
              <span className="field-label">API 服务地址</span>
              <input
                className={cx('text-field', error && 'has-error')}
                type="url"
                value={apiBase}
                placeholder={DEFAULT_API_BASE}
                autoComplete="off"
                spellCheck={false}
                onChange={(event) => {
                  setApiBase(event.target.value);
                  if (error) setError(null);
                }}
              />
              <span className="field-foot">
                <span className={cx('field-error', !error && 'is-placeholder')} role={error ? 'alert' : undefined}>
                  {error ?? '默认 http://127.0.0.1:3000，需要自行部署并启动 API 服务'}
                </span>
              </span>
            </label>
          )}
        </section>

        <section className="settings-section">
          <h3 className="settings-heading">外观</h3>
          <div className="theme-options" role="radiogroup" aria-label="界面主题">
            <button
              type="button"
              role="radio"
              aria-checked={theme === 'light'}
              className={cx('theme-option', theme === 'light' && 'is-selected')}
              onClick={() => setTheme('light')}
            >
              <Icon name="sun" size={18} />
              <span>浅色 · 晨间纸感</span>
              {theme === 'light' && <Icon name="check" size={16} />}
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={theme === 'dark'}
              className={cx('theme-option', theme === 'dark' && 'is-selected')}
              onClick={() => setTheme('dark')}
            >
              <Icon name="moon" size={18} />
              <span>深色 · 夜间氛围</span>
              {theme === 'dark' && <Icon name="check" size={16} />}
            </button>
          </div>
        </section>

        <section className="settings-section settings-about">
          <h3 className="settings-heading">关于 ForeverMusic</h3>
          <dl className="about-list">
            <div>
              <dt>版本</dt>
              <dd>1.0.0</dd>
            </div>
            <div>
              <dt>运行环境</dt>
              <dd>{runtimeLabel}</dd>
            </div>
            <div>
              <dt>数据存储</dt>
              <dd>收藏、歌单、登录状态与外观设置保存在本机 localStorage</dd>
            </div>
          </dl>
        </section>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------
export function OverlayProvider({ children }: { children: ReactNode }) {
  const [songMenu, setSongMenu] = useState<SongMenuRequest | null>(null);
  const [playlistDialog, setPlaylistDialog] = useState<PlaylistDialogState>(null);
  const [deleteTarget, setDeleteTarget] = useState<UserPlaylist | null>(null);
  const [addTargetIds, setAddTargetIds] = useState<string[] | null>(null);
  const [queueOpen, setQueueOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const openSongMenu = useCallback((song: Song, anchor: DOMRect, options?: SongMenuOptions) => {
    setSongMenu({
      song,
      anchor,
      removeFromPlaylistId: options?.removeFromPlaylistId,
      removeAction: options?.removeAction,
    });
  }, []);
  const openCreatePlaylist = useCallback(() => setPlaylistDialog({ mode: 'create' }), []);
  const openRenamePlaylist = useCallback(
    (playlist: UserPlaylist) => setPlaylistDialog({ mode: 'rename', playlist }),
    [],
  );
  const openDeletePlaylist = useCallback((playlist: UserPlaylist) => setDeleteTarget(playlist), []);
  const openAddToPlaylist = useCallback((songIds: string[]) => setAddTargetIds(songIds), []);
  const openQueueSheet = useCallback(() => setQueueOpen(true), []);
  const openSettings = useCallback(() => setSettingsOpen(true), []);

  const value = useMemo<OverlayContextValue>(
    () => ({
      openSongMenu,
      openCreatePlaylist,
      openRenamePlaylist,
      openDeletePlaylist,
      openAddToPlaylist,
      openQueueSheet,
      openSettings,
    }),
    [
      openSongMenu,
      openCreatePlaylist,
      openRenamePlaylist,
      openDeletePlaylist,
      openAddToPlaylist,
      openQueueSheet,
      openSettings,
    ],
  );

  return (
    <OverlayContext.Provider value={value}>
      {children}
      <SongMenuPopover
        request={songMenu}
        onClose={() => setSongMenu(null)}
        onAddToPlaylist={openAddToPlaylist}
      />
      <PlaylistNameDialog state={playlistDialog} onClose={() => setPlaylistDialog(null)} />
      <DeletePlaylistDialog target={deleteTarget} onClose={() => setDeleteTarget(null)} />
      <AddToPlaylistDialog targetIds={addTargetIds} onClose={() => setAddTargetIds(null)} />
      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <QueueSheet open={queueOpen} onClose={() => setQueueOpen(false)} />
    </OverlayContext.Provider>
  );
}
