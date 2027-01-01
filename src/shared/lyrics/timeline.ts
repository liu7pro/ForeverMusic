import type { LyricFrame, LyricLine, LyricWord } from './types';

export const EMPTY_LYRIC_FRAME: LyricFrame = Object.freeze({
  activeIndex: -1,
  activeWordIndex: -1,
  lineProgress: 0,
  wordProgress: 0,
  beforeFirst: true,
  afterLast: false,
});

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

/** 二分查找：最后一个 start <= timeMs 的行下标；不存在返回 -1 */
export function findActiveLineIndex(lines: readonly LyricLine[], timeMs: number): number {
  let lo = 0;
  let hi = lines.length - 1;
  let answer = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].start <= timeMs) {
      answer = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return answer;
}

/** 二分查找：当前行内最后一个 start <= timeMs 的逐字下标；不存在返回 -1 */
export function findActiveWordIndex(words: readonly LyricWord[], timeMs: number): number {
  let lo = 0;
  let hi = words.length - 1;
  let answer = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (words[mid].start <= timeMs) {
      answer = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return answer;
}

/** 将区间 [start, end] 的进度映射到 0..1，对零时长与异常值做边界保护 */
export function progressBetween(start: number, end: number, timeMs: number): number {
  if (Number.isNaN(timeMs) || !Number.isFinite(start) || !Number.isFinite(end)) return 0;
  if (timeMs < start) return 0;
  // 零时长（或异常倒置）区间一旦到达起点即视为完成，方便瞬时逐字高亮
  if (end <= start) return 1;
  if (timeMs >= end) return 1;
  return clamp01((timeMs - start) / (end - start));
}

export function getLineProgress(line: LyricLine | undefined, timeMs: number): number {
  if (!line) return 0;
  return progressBetween(line.start, line.end, timeMs);
}

export function getWordProgress(word: LyricWord | undefined, timeMs: number): number {
  if (!word) return 0;
  return progressBetween(word.start, word.end, timeMs);
}

/** 计算某一时刻的激活行、激活逐字与播放进度。纯函数，可直接单测。 */
export function resolveLyricFrame(lines: readonly LyricLine[], timeMs: number): LyricFrame {
  if (!lines.length) return EMPTY_LYRIC_FRAME;
  const activeIndex = findActiveLineIndex(lines, timeMs);
  if (activeIndex < 0) {
    return { ...EMPTY_LYRIC_FRAME };
  }
  const line = lines[activeIndex];
  const words = line.words;
  let activeWordIndex = -1;
  let wordProgress = 0;
  if (words && words.length) {
    activeWordIndex = findActiveWordIndex(words, timeMs);
    wordProgress = activeWordIndex >= 0 ? getWordProgress(words[activeWordIndex], timeMs) : 0;
  }
  return {
    activeIndex,
    activeWordIndex,
    lineProgress: getLineProgress(line, timeMs),
    wordProgress,
    beforeFirst: false,
    afterLast: activeIndex === lines.length - 1 && timeMs >= line.end,
  };
}

/** 取给定时刻每个逐字的填充进度（0..1）：已唱完 1，当前字部分填充，未唱 0 */
export function getWordFillStates(line: LyricLine, timeMs: number): number[] {
  const words = line.words;
  if (!words || !words.length) return [];
  return words.map((word) => getWordProgress(word, timeMs));
}
