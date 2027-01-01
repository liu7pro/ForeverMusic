import { useEffect, useState } from 'react';
import { cx } from '@/lib/format';
import { useSettings } from '@/store/settings';
import { BrandMark } from './BrandMark';
import { Icon } from './Icon';

interface TitleBarProps {
  /** 沉浸式播放 / 歌词页使用深色标题栏 */
  dark?: boolean;
  /** 提供后在标题栏左侧渲染返回按钮（非首页 / 沉浸页） */
  onBack?: () => void;
}

/**
 * Windows 无边框窗口的自绘标题栏：
 * - 左侧品牌区为拖动区域，双击可最大化 / 还原；
 * - 右侧为最小化、最大化（还原）、关闭三个原生语义按钮；
 * - 纯浏览器预览（无 preload 桥）时不渲染，避免出现无效控件。
 */
export function TitleBar({ dark = false, onBack }: TitleBarProps) {
  const bridge = typeof window !== 'undefined' ? window.foreverMusic : undefined;
  const controls = bridge?.window;
  const closeToTray = useSettings().closeToTray;
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!controls) return;
    let active = true;
    controls
      .isMaximized()
      .then((value) => {
        if (active) setMaximized(Boolean(value));
      })
      .catch(() => {
        // 忽略：窗口状态同步失败不影响按钮可用性
      });
    const unsubscribe = controls.onStateChange((state) => {
      if (active) setMaximized(state.maximized);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [controls]);

  if (!controls) return null;

  const handleToggleMaximize = () => {
    void controls.toggleMaximize();
  };

  return (
    <header
      className={cx('titlebar', dark && 'titlebar--dark')}
      onDoubleClick={(event) => {
        if ((event.target as HTMLElement).closest('.titlebar-controls, .titlebar-back')) return;
        handleToggleMaximize();
      }}
    >
      {onBack && (
        <button
          type="button"
          className="titlebar-back"
          aria-label="返回上一页"
          title="返回上一页"
          onClick={onBack}
        >
          <Icon name="chevronLeft" size={17} />
        </button>
      )}
      <div className="titlebar-drag">
        <BrandMark size={20} variant={dark ? 'light' : 'default'} />
        <span className="titlebar-name">ForeverMusic</span>
        <span className="titlebar-tagline">把今晚，留给一首歌</span>
      </div>
      <div className="titlebar-controls">
        <button
          type="button"
          className="titlebar-btn"
          aria-label="最小化到任务栏"
          title="最小化"
          onClick={() => void controls.minimize()}
        >
          <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M3 8.5h10" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" fill="none" />
          </svg>
        </button>
        <button
          type="button"
          className="titlebar-btn"
          aria-label={maximized ? '还原窗口' : '最大化'}
          title={maximized ? '还原' : '最大化'}
          onClick={handleToggleMaximize}
        >
          {maximized ? (
            <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round">
              <rect x="2.8" y="4.8" width="8.2" height="8.2" rx="1.1" />
              <path d="M5.2 4.8V3.6c0-.4.3-.7.7-.7h6.6c.4 0 .7.3.7.7v6.6c0 .4-.3.7-.7.7h-1.3" />
            </svg>
          ) : (
            <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round">
              <rect x="3" y="3" width="10" height="10" rx="1.2" />
            </svg>
          )}
        </button>
        <button
          type="button"
          className="titlebar-btn titlebar-btn--close"
          aria-label={closeToTray ? '关闭到系统托盘' : '退出 ForeverMusic'}
          title={closeToTray ? '关闭（最小化到托盘）' : '关闭并退出 ForeverMusic'}
          onClick={() => void controls.close()}
        >
          <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round">
            <path d="m3.5 3.5 9 9M12.5 3.5l-9 9" />
          </svg>
        </button>
      </div>
    </header>
  );
}
