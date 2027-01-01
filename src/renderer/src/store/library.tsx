import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from 'react';

export interface UserPlaylist {
  id: string;
  name: string;
  description?: string;
  songIds: string[];
  createdAt: number;
  updatedAt: number;
}

export interface UserProfile {
  id: string;
  nickname: string;
  signature: string;
  loginAt: number;
}

export type ThemeMode = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

function systemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  } catch {
    return false;
  }
}

/** 将「跟随系统」解析为实际生效的明暗主题 */
export function resolveTheme(mode: ThemeMode): ResolvedTheme {
  if (mode === 'system') return systemPrefersDark() ? 'dark' : 'light';
  return mode;
}

export interface LibraryState {
  likedSongIds: string[];
  playlists: UserPlaylist[];
  recentSearches: string[];
  user: UserProfile | null;
  theme: ThemeMode;
}

const STORAGE_KEY = 'forever-music:library:v1';

const SEED_TIME = Date.UTC(2026, 11, 20, 10, 0, 0);

const DEFAULT_STATE: LibraryState = {
  likedSongIds: ['s-001', 's-002', 's-012', 's-013', 's-009', 's-017'],
  playlists: [
    {
      id: 'up-night',
      name: '深夜循环',
      description: '睡不着的晚上，循环这些。',
      songIds: ['s-006', 's-023', 's-012', 's-002', 's-009'],
      createdAt: SEED_TIME,
      updatedAt: SEED_TIME,
    },
    {
      id: 'up-commute',
      name: '通勤耳机',
      description: '早八路上的清醒剂。',
      songIds: ['s-004', 's-010', 's-008', 's-022', 's-001'],
      createdAt: SEED_TIME + 1,
      updatedAt: SEED_TIME + 1,
    },
    {
      id: 'up-weekend',
      name: '周末慢拍',
      description: '咖啡、阳光和慢慢转的唱片。',
      songIds: ['s-013', 's-014', 's-017', 's-020'],
      createdAt: SEED_TIME + 2,
      updatedAt: SEED_TIME + 2,
    },
  ],
  recentSearches: [],
  user: null,
  theme: 'light',
};

type Action =
  | { type: 'toggleLike'; songId: string }
  | { type: 'addPlaylist'; playlist: UserPlaylist }
  | { type: 'renamePlaylist'; id: string; name: string }
  | { type: 'deletePlaylist'; id: string }
  | { type: 'addSongsToPlaylist'; id: string; songIds: string[] }
  | { type: 'removeSongFromPlaylist'; id: string; songId: string }
  | { type: 'addRecentSearch'; query: string }
  | { type: 'removeRecentSearch'; query: string }
  | { type: 'clearRecentSearches' }
  | { type: 'login'; profile: UserProfile }
  | { type: 'logout' }
  | { type: 'setTheme'; theme: ThemeMode };

function reducer(state: LibraryState, action: Action): LibraryState {
  switch (action.type) {
    case 'toggleLike': {
      const liked = state.likedSongIds.includes(action.songId);
      return {
        ...state,
        likedSongIds: liked
          ? state.likedSongIds.filter((id) => id !== action.songId)
          : [action.songId, ...state.likedSongIds],
      };
    }
    case 'addPlaylist':
      return { ...state, playlists: [action.playlist, ...state.playlists] };
    case 'renamePlaylist':
      return {
        ...state,
        playlists: state.playlists.map((playlist) =>
          playlist.id === action.id
            ? { ...playlist, name: action.name, updatedAt: Date.now() }
            : playlist,
        ),
      };
    case 'deletePlaylist':
      return { ...state, playlists: state.playlists.filter((playlist) => playlist.id !== action.id) };
    case 'addSongsToPlaylist':
      return {
        ...state,
        playlists: state.playlists.map((playlist) => {
          if (playlist.id !== action.id) return playlist;
          const existing = new Set(playlist.songIds);
          const additions = action.songIds.filter((id) => !existing.has(id));
          if (!additions.length) return playlist;
          return {
            ...playlist,
            songIds: [...playlist.songIds, ...additions],
            updatedAt: Date.now(),
          };
        }),
      };
    case 'removeSongFromPlaylist':
      return {
        ...state,
        playlists: state.playlists.map((playlist) =>
          playlist.id === action.id
            ? {
                ...playlist,
                songIds: playlist.songIds.filter((id) => id !== action.songId),
                updatedAt: Date.now(),
              }
            : playlist,
        ),
      };
    case 'addRecentSearch': {
      const query = action.query.trim();
      if (!query) return state;
      const next = [query, ...state.recentSearches.filter((item) => item !== query)].slice(0, 8);
      return { ...state, recentSearches: next };
    }
    case 'removeRecentSearch':
      return { ...state, recentSearches: state.recentSearches.filter((item) => item !== action.query) };
    case 'clearRecentSearches':
      return { ...state, recentSearches: [] };
    case 'login':
      return { ...state, user: action.profile };
    case 'logout':
      return { ...state, user: null };
    case 'setTheme':
      return { ...state, theme: action.theme };
    default:
      return state;
  }
}

function loadState(): LibraryState {
  if (typeof window === 'undefined') return DEFAULT_STATE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<LibraryState> | null;
    if (!parsed || typeof parsed !== 'object') return DEFAULT_STATE;
    const likedSongIds = Array.isArray(parsed.likedSongIds)
      ? parsed.likedSongIds.filter((id): id is string => typeof id === 'string')
      : DEFAULT_STATE.likedSongIds;
    const playlists = Array.isArray(parsed.playlists)
      ? parsed.playlists
          .filter((p): p is UserPlaylist => Boolean(p && typeof p === 'object' && typeof p.id === 'string'))
          .map((p) => ({
            id: p.id,
            name: typeof p.name === 'string' && p.name.trim() ? p.name : '未命名歌单',
            description: typeof p.description === 'string' ? p.description : undefined,
            songIds: Array.isArray(p.songIds)
              ? p.songIds.filter((id): id is string => typeof id === 'string')
              : [],
            createdAt: typeof p.createdAt === 'number' ? p.createdAt : Date.now(),
            updatedAt: typeof p.updatedAt === 'number' ? p.updatedAt : Date.now(),
          }))
      : DEFAULT_STATE.playlists;
    const recentSearches = Array.isArray(parsed.recentSearches)
      ? parsed.recentSearches.filter((s): s is string => typeof s === 'string').slice(0, 8)
      : [];
    const theme: ThemeMode =
      parsed.theme === 'dark' || parsed.theme === 'system' ? parsed.theme : 'light';
    const user =
      parsed.user && typeof parsed.user === 'object' && typeof parsed.user.nickname === 'string'
        ? parsed.user
        : null;
    return { likedSongIds, playlists, recentSearches, user, theme };
  } catch {
    return DEFAULT_STATE;
  }
}

function makeId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `up-${crypto.randomUUID()}`;
    }
  } catch {
    // ignore
  }
  return `up-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

interface LibraryActions {
  toggleLike: (songId: string) => boolean;
  isLiked: (songId: string) => boolean;
  createPlaylist: (
    name: string,
    description?: string,
    songIds?: string[],
  ) => { ok: true; playlist: UserPlaylist } | { ok: false; reason: string };
  renamePlaylist: (id: string, name: string) => { ok: boolean; reason?: string };
  deletePlaylist: (id: string) => void;
  addSongsToPlaylist: (id: string, songIds: string[]) => number;
  removeSongFromPlaylist: (id: string, songId: string) => void;
  addRecentSearch: (query: string) => void;
  removeRecentSearch: (query: string) => void;
  clearRecentSearches: () => void;
  login: (nickname: string, profile?: { id?: string; signature?: string }) => void;
  logout: () => void;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
}

interface LibraryContextValue {
  state: LibraryState;
  actions: LibraryActions;
  /** 当前实际生效的明暗主题（「跟随系统」会随系统外观变化） */
  resolvedTheme: ResolvedTheme;
}

const LibraryContext = createContext<LibraryContextValue | null>(null);

export function LibraryProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, loadState);
  const stateRef = useRef(state);
  stateRef.current = state;
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>(() =>
    systemPrefersDark() ? 'dark' : 'light',
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setSystemTheme(media.matches ? 'dark' : 'light');
    onChange();
    if (typeof media.addEventListener === 'function') {
      media.addEventListener('change', onChange);
      return () => media.removeEventListener('change', onChange);
    }
    // 旧版 Chromium 兼容
    media.addListener?.(onChange);
    return () => media.removeListener?.(onChange);
  }, []);

  const resolvedTheme: ResolvedTheme = state.theme === 'system' ? systemTheme : state.theme;

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // 存储空间不足或被禁用时不影响本次会话
    }
  }, [state]);

  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme;
    document.documentElement.style.colorScheme = resolvedTheme;
  }, [resolvedTheme]);

  const actions = useMemo<LibraryActions>(() => {
    const current = () => stateRef.current;
    return {
      toggleLike: (songId) => {
        const liked = current().likedSongIds.includes(songId);
        dispatch({ type: 'toggleLike', songId });
        return !liked;
      },
      isLiked: (songId) => current().likedSongIds.includes(songId),
      createPlaylist: (name, description, songIds = []) => {
        const trimmed = name.trim();
        if (!trimmed) return { ok: false, reason: '歌单名称不能为空' };
        if (trimmed.length > 24) return { ok: false, reason: '歌单名称请控制在 24 个字以内' };
        if (current().playlists.some((playlist) => playlist.name === trimmed)) {
          return { ok: false, reason: '已存在同名歌单，换一个名字试试' };
        }
        const now = Date.now();
        const playlist: UserPlaylist = {
          id: makeId(),
          name: trimmed,
          description: description?.trim() || undefined,
          songIds: [...new Set(songIds)],
          createdAt: now,
          updatedAt: now,
        };
        dispatch({ type: 'addPlaylist', playlist });
        return { ok: true, playlist };
      },
      renamePlaylist: (id, name) => {
        const trimmed = name.trim();
        if (!trimmed) return { ok: false, reason: '歌单名称不能为空' };
        if (trimmed.length > 24) return { ok: false, reason: '歌单名称请控制在 24 个字以内' };
        const conflict = current().playlists.some(
          (playlist) => playlist.id !== id && playlist.name === trimmed,
        );
        if (conflict) return { ok: false, reason: '已存在同名歌单，换一个名字试试' };
        dispatch({ type: 'renamePlaylist', id, name: trimmed });
        return { ok: true };
      },
      deletePlaylist: (id) => dispatch({ type: 'deletePlaylist', id }),
      addSongsToPlaylist: (id, songIds) => {
        const playlist = current().playlists.find((item) => item.id === id);
        if (!playlist) return 0;
        const existing = new Set(playlist.songIds);
        const additions = songIds.filter((songId) => !existing.has(songId));
        if (additions.length) dispatch({ type: 'addSongsToPlaylist', id, songIds: additions });
        return additions.length;
      },
      removeSongFromPlaylist: (id, songId) =>
        dispatch({ type: 'removeSongFromPlaylist', id, songId }),
      addRecentSearch: (query) => dispatch({ type: 'addRecentSearch', query }),
      removeRecentSearch: (query) => dispatch({ type: 'removeRecentSearch', query }),
      clearRecentSearches: () => dispatch({ type: 'clearRecentSearches' }),
      login: (nickname, profile) => {
        const name = nickname.trim() || '晚风拾音';
        dispatch({
          type: 'login',
          profile: {
            id: profile?.id || 'fm-user',
            nickname: name,
            signature: profile?.signature || '把今晚，留给一首歌。',
            loginAt: Date.now(),
          },
        });
      },
      logout: () => dispatch({ type: 'logout' }),
      setTheme: (theme) => dispatch({ type: 'setTheme', theme }),
      toggleTheme: () =>
        dispatch({
          type: 'setTheme',
          theme: resolveTheme(current().theme) === 'dark' ? 'light' : 'dark',
        }),
    };
  }, []);

  const value = useMemo<LibraryContextValue>(
    () => ({ state, actions, resolvedTheme }),
    [state, actions, resolvedTheme],
  );

  return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>;
}

export function useLibrary(): LibraryContextValue {
  const context = useContext(LibraryContext);
  if (!context) throw new Error('useLibrary 必须在 LibraryProvider 内使用');
  return context;
}

export function usePlaylistById(id: string | null | undefined): UserPlaylist | undefined {
  const { state } = useLibrary();
  return id ? state.playlists.find((playlist) => playlist.id === id) : undefined;
}
