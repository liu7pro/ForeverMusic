import { memo } from 'react';
import type { LyricLine } from '@shared/lyrics';
import { cx, formatClock } from '@/lib/format';

interface LyricLineViewProps {
  line: LyricLine;
  index: number;
  active: boolean;
  passed: boolean;
  mode: 'full' | 'preview';
  showTranslation: boolean;
  showRomaji: boolean;
  onSeek: (line: LyricLine, index: number) => void;
  registerRef: (index: number, element: HTMLButtonElement | null) => void;
}

/**
 * 单行歌词：
 * - 逐字行：每个词元是一个带 --wp 自定义属性的 span，由父级 rAF 直接写入进度；
 * - 逐行行：整行文字通过 --p 驱动渐变填充；
 * - 非激活行保持静态低透明度，避免大量渐变层造成额外合成开销。
 */
export const LyricLineView = memo(function LyricLineView({
  line,
  index,
  active,
  passed,
  mode,
  showTranslation,
  showRomaji,
  onSeek,
  registerRef,
}: LyricLineViewProps) {
  const hasWords = Boolean(line.words?.length);
  return (
    <button
      type="button"
      className={cx(
        'lyric-line',
        active && 'is-active',
        passed && 'is-passed',
        hasWords && 'has-words',
      )}
      data-line-index={index}
      data-active={active ? 'true' : undefined}
      aria-current={active ? 'true' : undefined}
      aria-label={`${line.text}，点击跳转到 ${formatClock(line.start / 1000)}`}
      onClick={() => onSeek(line, index)}
      ref={(element) => registerRef(index, element)}
    >
      <span className="lyric-main">
        {hasWords ? (
          line.words!.map((word, wordIndex) => (
            <span
              key={`${wordIndex}-${word.start}`}
              className="lyric-word"
              data-word-index={wordIndex}
            >
              {word.text}
            </span>
          ))
        ) : (
          <span className="lyric-text">{line.text}</span>
        )}
      </span>
      {showTranslation && line.translation && (
        <span className="lyric-translation" lang="zh-CN">
          {line.translation}
        </span>
      )}
      {showRomaji && line.romaji && (
        <span className="lyric-romaji" lang="ja-Latn">
          {line.romaji}
        </span>
      )}
      {mode === 'full' && (
        <span className="lyric-time" aria-hidden="true">
          {formatClock(line.start / 1000)}
        </span>
      )}
    </button>
  );
});
