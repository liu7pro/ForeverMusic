import { cx, initialsOf } from '@/lib/format';
import { navigate, type RouteName } from '@/lib/router';
import { useLibrary } from '@/store/library';
import { BrandMark } from './BrandMark';
import { Icon, type IconName } from './Icon';
import { useOverlays } from './Overlays';

interface NavItem {
  route: RouteName;
  label: string;
  icon: IconName;
  path: string;
}

const NAV_ITEMS: NavItem[] = [
  { route: 'home', label: '首页', icon: 'home', path: '/home' },
  { route: 'search', label: '搜索', icon: 'search', path: '/search' },
  { route: 'favorites', label: '收藏', icon: 'favorite', path: '/favorites' },
  { route: 'queue', label: '队列', icon: 'queueMusic', path: '/queue' },
];

interface NavRailProps {
  activeRoute: RouteName;
}

/** Material 3 风格的导航轨：顶部品牌、中央目的地、底部设置与账号入口 */
export function NavRail({ activeRoute }: NavRailProps) {
  const { state, actions, resolvedTheme } = useLibrary();
  const overlays = useOverlays();
  const user = state.user;
  const isDark = resolvedTheme === 'dark';

  return (
    <nav className="nav-rail" aria-label="主导航">
      <button
        type="button"
        className="rail-brand"
        onClick={() => navigate('/home')}
        aria-label="ForeverMusic 首页"
        title="ForeverMusic"
      >
        <BrandMark size={42} />
        <span className="rail-brand-word">FOREVER</span>
      </button>

      <div className="rail-items">
        {NAV_ITEMS.map((item) => {
          const active = activeRoute === item.route;
          return (
            <button
              key={item.route}
              type="button"
              className={cx('rail-item', active && 'is-active')}
              aria-current={active ? 'page' : undefined}
              onClick={() => navigate(item.path)}
            >
              <span className="rail-item-icon">
                <Icon name={item.icon} size={22} />
              </span>
              <span className="rail-item-label">{item.label}</span>
            </button>
          );
        })}
      </div>

      <div className="rail-bottom">
        <button
          type="button"
          className="rail-item rail-item--small"
          onClick={() => overlays.openSettings()}
          aria-label="打开设置"
          title="设置"
        >
          <span className="rail-item-icon">
            <Icon name="settings" size={20} />
          </span>
          <span className="rail-item-label">设置</span>
        </button>
        <button
          type="button"
          className="rail-item rail-item--small"
          onClick={() => actions.toggleTheme()}
          aria-label={isDark ? '切换到浅色外观' : '切换到深色外观'}
          title={isDark ? '切换到浅色外观' : '切换到深色外观'}
        >
          <span className="rail-item-icon">
            <Icon name={isDark ? 'sun' : 'moon'} size={20} />
          </span>
          <span className="rail-item-label">{isDark ? '浅色' : '深色'}</span>
        </button>

        <button
          type="button"
          className={cx('rail-profile', activeRoute === 'login' && 'is-active')}
          onClick={() => navigate('/login')}
          aria-label={user ? `账号：${user.nickname}` : '登录'}
          title={user ? `${user.nickname} · 查看账号` : '登录网易云音乐账号'}
        >
          {user ? (
            <span className="rail-profile-avatar">{initialsOf(user.nickname)}</span>
          ) : (
            <span className="rail-profile-avatar rail-profile-avatar--guest">
              <Icon name="person" size={20} />
            </span>
          )}
          <span className="rail-profile-name">{user ? user.nickname : '登录'}</span>
        </button>
      </div>
    </nav>
  );
}
