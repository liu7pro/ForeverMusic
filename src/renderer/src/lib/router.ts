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
const MAX_BACK_STACK = 60;

/**
 * 导航类型：
 * - push / replace：主动前往新页面（非恢复场景，内容区回到顶部）
 * - back：应用内返回（按钮 / ESC / 标题栏返回 / 侧键），恢复目标页面滚动位置
 * - history：浏览器或系统手势触发的前进 / 后退，同样恢复滚动位置
 */
export type NavigationMode = 'push' | 'replace' | 'back' | 'history';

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

let navigationMode: NavigationMode = 'push';
/** 由应用内 navigate / goBack 发起、尚未被 hashchange 消费的目标 hash */
let internalTargetHash: string | null = null;
/** 最近一次已消费的应用内目标 hash，用于忽略同一目标重复派发的 popstate / hashchange */
let lastInternalSettledHash: string | null = null;
/** 应用内推进过的页面栈（用于返回时找到进入沉浸页之前的页面） */
const backStack: string[] = [];
/** 应用内返回后被替换掉的目标页面栈，供侧键前进恢复 */
const forwardStack: string[] = [];
/** 非沉浸页面的滚动位置记忆：fullPath → scrollTop */
const scrollMemory = new Map<string, number>();

export function getNavigationMode(): NavigationMode {
  return navigationMode;
}

export function rememberScrollPosition(path: string, top: number): void {
  if (!Number.isFinite(top)) return;
  scrollMemory.set(path, Math.max(0, Math.round(top)));
}

export function recallScrollPosition(path: string): number {
  return scrollMemory.get(path) ?? 0;
}

/** 仅用于测试：重置路由内部状态 */
export function resetRouterStateForTests(): void {
  navigationMode = 'push';
  internalTargetHash = null;
  lastInternalSettledHash = null;
  backStack.length = 0;
  forwardStack.length = 0;
  scrollMemory.clear();
}

function toTargetPath(to: string): string {
  const target = to.startsWith('#') ? to.slice(1) : to;
  return target.startsWith('/') ? target : `/${target}`;
}

function pushBackEntry(fullPath: string): void {
  if (!fullPath) return;
  if (backStack[backStack.length - 1] !== fullPath) backStack.push(fullPath);
  if (backStack.length > MAX_BACK_STACK) backStack.shift();
}

export function navigate(to: string, options: { replace?: boolean } = {}): void {
  const target = toTargetPath(to);
  const hash = `#${target}`;
  const current = currentHash();
  if (current === hash) return;
  if (!options.replace) {
    pushBackEntry(parseRoute(current).fullPath);
    // 主动前往新页面时清空前进栈（与浏览器历史一致）
    forwardStack.length = 0;
  }
  navigationMode = options.replace ? 'replace' : 'push';
  internalTargetHash = hash;
  lastInternalSettledHash = null;
  if (options.replace) {
    window.location.replace(hash);
  } else {
    window.location.hash = hash;
  }
}

function replaceForBack(target: string, mode: NavigationMode): void {
  const normalized = toTargetPath(target);
  const hash = `#${normalized}`;
  if (currentHash() === hash) return;
  navigationMode = mode;
  internalTargetHash = hash;
  lastInternalSettledHash = null;
  window.location.replace(hash);
}

export function goBack(fallback = '/home'): void {
  const current = parseRoute(currentHash()).fullPath;
  let target: string | null = null;
  while (backStack.length) {
    const candidate = backStack.pop() as string;
    if (candidate !== current) {
      target = candidate;
      break;
    }
  }
  if (!target) {
    target = toTargetPath(fallback);
    if (target === current) return;
  }
  if (forwardStack[forwardStack.length - 1] !== current) forwardStack.push(current);
  if (forwardStack.length > MAX_BACK_STACK) forwardStack.shift();
  replaceForBack(target, 'back');
}

/**
 * 应用内前进（鼠标侧键 / 触控板前进手势）。
 * 应用内返回用 replace 保持历史栈不膨胀，因此浏览器 history.forward() 已没有可前进条目，
 * 这里维护独立的 forwardStack，在再次返回时继续把当前页压回 backStack。
 */
export function goForward(fallback = '/home'): void {
  const current = parseRoute(currentHash()).fullPath;
  let target: string | null = null;
  while (forwardStack.length) {
    const candidate = forwardStack.pop() as string;
    if (candidate !== current) {
      target = candidate;
      break;
    }
  }
  if (!target) {
    target = toTargetPath(fallback);
    if (target === current) return;
  }
  pushBackEntry(current);
  replaceForBack(target, 'history');
}

if (typeof window !== 'undefined') {
  // 先于 React 订阅者执行：区分应用内导航与浏览器 / 系统手势触发的前进后退
  const handleExternalNavigation = () => {
    const hash = currentHash();
    if (internalTargetHash && hash === internalTargetHash) {
      internalTargetHash = null;
      lastInternalSettledHash = hash;
      return;
    }
    // 同一次应用内跳转可能同时派发 popstate 与 hashchange，忽略重复事件
    if (lastInternalSettledHash && hash === lastInternalSettledHash) {
      return;
    }
    internalTargetHash = null;
    lastInternalSettledHash = null;
    navigationMode = 'history';
  };
  window.addEventListener('popstate', handleExternalNavigation);
  window.addEventListener('hashchange', handleExternalNavigation);
}

function subscribe(listener: () => void): () => void {
  const onHashChange = () => listener();
  window.addEventListener('hashchange', onHashChange);
  window.addEventListener('popstate', onHashChange);
  return () => {
    window.removeEventListener('hashchange', onHashChange);
    window.removeEventListener('popstate', onHashChange);
  };
}

export function useRoute(): AppRoute {
  const hash = useSyncExternalStore(subscribe, currentHash, () => '#/home');
  return useMemo(() => parseRoute(hash), [hash]);
}
