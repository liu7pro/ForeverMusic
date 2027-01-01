import { useEffect } from 'react';
import { player } from '@/store/player';

/**
 * 播放页 / 歌词页的键盘快捷键：空格播放暂停，左右方向键 ±5 秒。
 * 输入框、按钮、对话框内不抢占事件，避免干扰正常操作与无障碍行为。
 */
export function usePlaybackHotkeys(enabled = true): void {
  useEffect(() => {
    if (!enabled) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable ||
          target.closest('[role="dialog"]'))
      ) {
        return;
      }
      if (event.code === 'Space') {
        if (target && (target.tagName === 'BUTTON' || target.tagName === 'A')) return;
        event.preventDefault();
        player.toggle();
      } else if (event.key === 'ArrowLeft') {
        if (target && (target.tagName === 'BUTTON' || target.tagName === 'A')) return;
        event.preventDefault();
        player.seekBy(-5);
      } else if (event.key === 'ArrowRight') {
        if (target && (target.tagName === 'BUTTON' || target.tagName === 'A')) return;
        event.preventDefault();
        player.seekBy(5);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enabled]);
}
