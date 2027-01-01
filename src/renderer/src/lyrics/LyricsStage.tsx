import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import {
  getWordFillStates,
  resolveLyricFrame,
  type LyricLine,
  type ParsedLyrics,
} from '@shared/lyrics';
import { cx } from '@/lib/format';
import { player, usePlayer } from '@/store/player';
import { getSettings, useSettings } from '@/store/settings';
import { LyricLineView } from './LyricLineView';

interface LyricsStageProps {
  parsed: ParsedLyrics;
  mode: 'full' | 'preview';
}

const SCROLL_DURATION_MS = 680;
const MANUAL_IDLE_MS = 4200;
const CENTER_RATIO = 0.42;
const FRAME_INTERVAL_MS = 30;

/**
 * 歌词渲染舞台（applemusic-like-lyrics 风格）：
 * - rAF 驱动时间轴：只在行切换时触发 React 重渲染，逐字/逐行填充直接写 CSS 变量；
 * - 自定义缓动滚动：激活行变化时平滑居中；手动滚动会暂停跟随并显示“回到当前”；
 * - 手动滚动停止 4.2 秒后自动回到当前行（也可点击按钮立即回中）；
 * - 点击任意行跳转到对应时间；切歌时由父级 key 重新挂载，滚动与状态全部归零。
 */
export function LyricsStage({ parsed, mode }: LyricsStageProps) {
  const lines = parsed.lines;
  const viewportRef = useRef<HTMLDivElement>(null);
  const lineRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const activeIndexRef = useRef(-1);
  const manualRef = useRef(false);
  const manualTimerRef = useRef<number | null>(null);
  const animationRef = useRef<number | null>(null);
  const firstScrollRef = useRef(true);
  const isPlaying = usePlayer((state) => state.isPlaying);
  const settings = useSettings();
  const { showTranslation, showRomaji, lyricFollow, lyricClickSeek, lyricOffsetMs } = settings;

  const [activeIndex, setActiveIndex] = useState(-1);
  const [manual, setManual] = useState(false);

  const registerRef = useCallback((index: number, element: HTMLButtonElement | null) => {
    lineRefs.current[index] = element;
  }, []);

  const cancelAnimation = useCallback(() => {
    if (animationRef.current !== null) {
      cancelAnimationFrame(animationRef.current);
      animationRef.current = null;
    }
  }, []);

  const clearManualTimer = useCallback(() => {
    if (manualTimerRef.current !== null) {
      window.clearTimeout(manualTimerRef.current);
      manualTimerRef.current = null;
    }
  }, []);

  const computeTarget = useCallback(
    (index: number): number => {
      const viewport = viewportRef.current;
      if (!viewport || !lines.length) return 0;
      const safeIndex = Math.max(0, Math.min(index, lines.length - 1));
      const element = lineRefs.current[safeIndex] ?? lineRefs.current[0];
      if (!element) return 0;
      const raw = element.offsetTop - viewport.clientHeight * CENTER_RATIO + element.offsetHeight / 2;
      const maxScroll = Math.max(0, viewport.scrollHeight - viewport.clientHeight);
      return Math.max(0, Math.min(raw, maxScroll));
    },
    [lines.length],
  );

  const animateTo = useCallback(
    (target: number, duration = SCROLL_DURATION_MS) => {
      const viewport = viewportRef.current;
      if (!viewport) return;
      cancelAnimation();
      const from = viewport.scrollTop;
      const delta = target - from;
      if (Math.abs(delta) < 1.5) {
        viewport.scrollTop = target;
        return;
      }
      const reduceMotion =
        getSettings().reduceMotion ||
        (typeof window.matchMedia === 'function' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      if (reduceMotion || duration <= 0) {
        viewport.scrollTop = target;
        return;
      }
      const startedAt = performance.now();
      const step = (now: number) => {
        const viewportNow = viewportRef.current;
        if (!viewportNow) {
          animationRef.current = null;
          return;
        }
        const progress = Math.min(1, (now - startedAt) / duration);
        const eased = 1 - Math.pow(1 - progress, 3);
        viewportNow.scrollTop = from + delta * eased;
        if (progress < 1) {
          animationRef.current = requestAnimationFrame(step);
        } else {
          animationRef.current = null;
        }
      };
      animationRef.current = requestAnimationFrame(step);
    },
    [cancelAnimation],
  );

  const scrollToIndex = useCallback(
    (index: number, animated: boolean, duration = SCROLL_DURATION_MS) => {
      const viewport = viewportRef.current;
      if (!viewport) return;
      const target = computeTarget(index);
      if (animated) {
        animateTo(target, duration);
      } else {
        cancelAnimation();
        viewport.scrollTop = target;
      }
    },
    [animateTo, cancelAnimation, computeTarget],
  );

  const recenter = useCallback(() => {
    clearManualTimer();
    manualRef.current = false;
    setManual(false);
    scrollToIndex(activeIndexRef.current, true, 720);
  }, [clearManualTimer, scrollToIndex]);

  const beginManual = useCallback(() => {
    const viewport = viewportRef.current;
    if (!viewport || !lines.length) return;
    const maxScroll = viewport.scrollHeight - viewport.clientHeight;
    if (maxScroll <= 8) return;
    if (!manualRef.current) {
      manualRef.current = true;
      setManual(true);
    }
    cancelAnimation();
    clearManualTimer();
    // 关闭「自动滚动跟随」时不自动回中，仍可点击「回到当前」手动回中
    if (!getSettings().lyricFollow) return;
    manualTimerRef.current = window.setTimeout(() => {
      manualTimerRef.current = null;
      if (!manualRef.current) return;
      manualRef.current = false;
      setManual(false);
      scrollToIndex(activeIndexRef.current, true, 760);
    }, MANUAL_IDLE_MS);
  }, [cancelAnimation, clearManualTimer, lines.length, scrollToIndex]);

  // 时间轴绘制：读取经过音频时钟校正的歌词时间（与真实播放位置对齐），只写 DOM 变量，避免逐帧 React 渲染
  const paint = useCallback(() => {
    if (!lines.length) return;
    const timeMs = player.getLyricTimeMs() + lyricOffsetMs;
    const frame = resolveLyricFrame(lines, timeMs);
    if (frame.activeIndex !== activeIndexRef.current) {
      activeIndexRef.current = frame.activeIndex;
      setActiveIndex(frame.activeIndex);
    }
    const index = frame.activeIndex;
    if (index < 0) return;
    const element = lineRefs.current[index];
    if (!element) return;
    const line = lines[index];
    if (line.words?.length) {
      const wordElements = element.querySelectorAll<HTMLElement>('.lyric-word');
      const fills = getWordFillStates(line, timeMs);
      for (let i = 0; i < wordElements.length; i += 1) {
        wordElements[i].style.setProperty('--wp', `${((fills[i] ?? 0) * 100).toFixed(2)}%`);
      }
    } else {
      element.style.setProperty('--p', `${(frame.lineProgress * 100).toFixed(2)}%`);
    }
  }, [lines, lyricOffsetMs]);

  // 播放中：约 30fps 的 rAF 循环；暂停时：仅在 seek / 状态变化时绘制一次
  useEffect(() => {
    paint();
    if (!isPlaying) {
      return player.subscribe(() => {
        paint();
      });
    }
    let rafId = 0;
    let lastPaint = 0;
    const loop = (now: number) => {
      if (now - lastPaint >= FRAME_INTERVAL_MS) {
        lastPaint = now;
        paint();
      }
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, paint]);

  // 激活行变化 → 自动回中（手动浏览或关闭自动跟随时暂停跟随）
  useEffect(() => {
    if (!lyricFollow) return;
    if (manualRef.current) return;
    if (firstScrollRef.current) {
      firstScrollRef.current = false;
      scrollToIndex(activeIndex, false);
      return;
    }
    scrollToIndex(activeIndex, true);
  }, [activeIndex, scrollToIndex, lyricFollow]);

  // 新激活行的填充立即落到最新进度
  useEffect(() => {
    paint();
  }, [activeIndex, paint]);

  // 尺寸变化时保持当前行居中
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || typeof ResizeObserver === 'undefined') return;
    let rafId = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        if (!manualRef.current && getSettings().lyricFollow) {
          cancelAnimation();
          const viewportNow = viewportRef.current;
          if (viewportNow) viewportNow.scrollTop = computeTarget(activeIndexRef.current);
        }
      });
    });
    observer.observe(viewport);
    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [cancelAnimation, computeTarget]);

  // 卸载清理
  useEffect(
    () => () => {
      if (animationRef.current !== null) cancelAnimationFrame(animationRef.current);
      if (manualTimerRef.current !== null) window.clearTimeout(manualTimerRef.current);
    },
    [],
  );

  const handleSeek = useCallback(
    (line: LyricLine, index: number) => {
      if (!lyricClickSeek) return;
      // 时间偏移生效时，跳转到对应的音频位置（负值由 player.seek 自动夹到 0）
      player.seek((line.start - lyricOffsetMs) / 1000);
      clearManualTimer();
      manualRef.current = false;
      setManual(false);
      activeIndexRef.current = index;
      setActiveIndex(index);
      scrollToIndex(index, true, 680);
    },
    [clearManualTimer, scrollToIndex, lyricClickSeek, lyricOffsetMs],
  );

  const handlePointerDown = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      // 只有点在滚动条轨道 / 空白区域时才进入手动模式；点击歌词行由 handleSeek 接管
      if (event.target === event.currentTarget) beginManual();
    },
    [beginManual],
  );

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes(event.key)) {
        beginManual();
      }
    },
    [beginManual],
  );

  return (
    <div className={cx('lyrics-stage', `lyrics-stage--${mode}`, manual && 'is-manual')}>
      <div
        ref={viewportRef}
        className="lyrics-viewport"
        tabIndex={0}
        role="region"
        aria-label="歌词，点击任意一行可跳转播放进度"
        onWheel={beginManual}
        onTouchStart={beginManual}
        onTouchMove={beginManual}
        onPointerDown={handlePointerDown}
        onKeyDown={handleKeyDown}
      >
        <div className="lyrics-track">
          {lines.map((line, index) => (
            <LyricLineView
              key={`${index}-${line.start}`}
              line={line}
              index={index}
              active={index === activeIndex}
              passed={index < activeIndex}
              mode={mode}
              showTranslation={showTranslation}
              showRomaji={showRomaji}
              onSeek={handleSeek}
              registerRef={registerRef}
            />
          ))}
        </div>
      </div>

      {mode === 'full' && (
        <>
          <div className="lyrics-mask lyrics-mask--top" aria-hidden="true" />
          <div className="lyrics-mask lyrics-mask--bottom" aria-hidden="true" />
        </>
      )}

      <button
        type="button"
        className={cx('lyrics-recenter', manual && 'is-visible')}
        onClick={recenter}
        tabIndex={manual ? 0 : -1}
        aria-hidden={!manual}
        title="停止滚动 4 秒后也会自动回到当前行"
      >
        <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
          <circle cx="12" cy="12" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="12" cy="12" r="2" fill="currentColor" />
          <path
            d="M12 2v4M12 18v4M2 12h4M18 12h4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
        <span>回到当前</span>
      </button>
    </div>
  );
}
