import { useMemo, useSyncExternalStore } from 'react';

export type RouteName =
  | 'home'
  | 'search'
  | 'playlist'
  | 'favorites'
  | 'queue'
  | 'player'
  | 'lyrics'
  | 'login'
  | 'notFound';

export interface AppRoute {
  name: RouteName;
  /** 不含 query 的规范路径，例如 /playlist/pl-daily */
  path: string;
  /** 含 query 的完整路径 */
  fullPath: string;
  params: Record<string, string>;
  query: URLSearchParams;
}

const IMMERSIVE_ROUTES: RouteName[] = ['player', 'lyrics'];

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function parseRoute(hash: string): AppRoute {
  const raw = hash.replace(/^#/, '') || '/home';
  const [pathPart, queryPart = ''] = raw.split('?');
  const normalizedPath = pathPart.startsWith('/') ? pathPart : `/${pathPart}`;
  const query = new URLSearchParams(queryPart);
  const segments = normalizedPath.split('/').filter(Boolean).map(safeDecode);
  const fullPath = queryPart ? `${normalizedPath}?${queryPart}` : normalizedPath;

  if (!segments.length || segments[0] === 'home') {
    return { name: 'home', path: '/home', fullPath: queryPart ? `/home?${queryPart}` : '/home', params: {}, query };
  }
  const head = segments[0];
  if (head === 'search') {
    return { name: 'search', path: '/search', fullPath, params: {}, query };
  }
  if (head === 'playlist' && segments[1]) {
    return {
      name: 'playlist',
      path: `/playlist/${segments[1]}`,
      fullPath,
      params: { id: segments[1] },
      query,
    };
  }
  if (head === 'favorites') {
    return { name: 'favorites', path: '/favorites', fullPath, params: {}, query };
  }
  if (head === 'queue') {
    return { name: 'queue', path: '/queue', fullPath, params: {}, query };
  }
  if (head === 'player') {
    return { name: 'player', path: '/player', fullPath, params: {}, query };
  }
  if (head === 'lyrics') {
    return { name: 'lyrics', path: '/lyrics', fullPath, params: {}, query };
  }
  if (head === 'login') {
    return { name: 'login', path: '/login', fullPath, params: {}, query };
  }
  return { name: 'notFound', path: normalizedPath, fullPath, params: {}, query };
}

export function isImmersiveRoute(name: RouteName): boolean {
  return IMMERSIVE_ROUTES.includes(name);
}

function currentHash(): string {
  if (typeof window === 'undefined') return '#/home';
  return window.location.hash || '#/home';
}

let previousPath: string | null = null;

export function navigate(to: string, options: { replace?: boolean } = {}): void {
  const target = to.startsWith('#') ? to.slice(1) : to;
  const normalized = target.startsWith('/') ? target : `/${target}`;
  const hash = `#${normalized}`;
  const current = currentHash();
  if (current === hash) return;
  previousPath = parseRoute(current).fullPath;
  if (options.replace) {
    window.location.replace(hash);
  } else {
    window.location.hash = hash;
  }
}

export function goBack(fallback = '/home'): void {
  const current = parseRoute(currentHash()).fullPath;
  if (previousPath && previousPath !== current) {
    const target = previousPath;
    previousPath = current;
    navigate(target, { replace: true });
    return;
  }
  navigate(fallback, { replace: true });
}

function subscribe(listener: () => void): () => void {
  window.addEventListener('hashchange', listener);
  window.addEventListener('popstate', listener);
  return () => {
    window.removeEventListener('hashchange', listener);
    window.removeEventListener('popstate', listener);
  };
}

export function useRoute(): AppRoute {
  const hash = useSyncExternalStore(subscribe, currentHash, () => '#/home');
  return useMemo(() => parseRoute(hash), [hash]);
}
