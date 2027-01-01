import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findActiveLineIndex,
  findActiveWordIndex,
  getLineProgress,
  getWordFillStates,
  getWordProgress,
  progressBetween,
  resolveLyricFrame,
  type LyricLine,
} from '../src/shared/lyrics';

const lines: LyricLine[] = [
  {
    index: 0,
    start: 1_000,
    end: 3_000,
    text: '第一行',
    words: [
      { text: '第', start: 1_000, end: 1_500 },
      { text: '一', start: 2_000, end: 2_500 },
      { text: '行', start: 2_700, end: 2_700 },
    ],
    translation: 'line one',
  },
  { index: 1, start: 5_000, end: 8_000, text: '第二行' },
];

test('未开始：激活行为 -1，进度与逐字均为 0', () => {
  const frame = resolveLyricFrame(lines, 500);
  assert.equal(frame.activeIndex, -1);
  assert.equal(frame.activeWordIndex, -1);
  assert.equal(frame.lineProgress, 0);
  assert.equal(frame.wordProgress, 0);
  assert.equal(frame.beforeFirst, true);
  assert.equal(frame.afterLast, false);
});

test('空歌词文档', () => {
  const frame = resolveLyricFrame([], 5_000);
  assert.equal(frame.activeIndex, -1);
  assert.equal(frame.beforeFirst, true);
  assert.equal(frame.afterLast, false);
});

test('行边界：精确命中开始、行中与间隙', () => {
  assert.equal(findActiveLineIndex(lines, 999), -1);
  assert.equal(findActiveLineIndex(lines, 1_000), 0);
  assert.equal(findActiveLineIndex(lines, 2_999), 0);
  // 3_000..4_999 为行间空隙，仍保持上一行激活
  assert.equal(findActiveLineIndex(lines, 4_999), 0);
  assert.equal(resolveLyricFrame(lines, 4_999).lineProgress, 1);
  assert.equal(findActiveLineIndex(lines, 5_000), 1);
  assert.equal(resolveLyricFrame(lines, 6_500).lineProgress, 0.5);
  assert.equal(resolveLyricFrame(lines, 9_000).afterLast, true);
});

test('逐字边界：字间空隙、零时长字与整行进度', () => {
  assert.equal(resolveLyricFrame(lines, 999).activeWordIndex, -1);
  assert.equal(resolveLyricFrame(lines, 1_000).activeWordIndex, 0);
  assert.equal(resolveLyricFrame(lines, 1_250).wordProgress, 0.5);

  // 1_500..2_000 为字间空隙：停留在一个字且进度为 1
  const gap = resolveLyricFrame(lines, 1_700);
  assert.equal(gap.activeWordIndex, 0);
  assert.equal(gap.wordProgress, 1);
  assert.deepEqual(getWordFillStates(lines[0], 1_700), [1, 0, 0]);

  const second = resolveLyricFrame(lines, 2_100);
  assert.equal(second.activeWordIndex, 1);
  assert.ok(Math.abs(second.wordProgress - 0.2) < 1e-9);
  assert.equal(second.lineProgress, (2_100 - 1_000) / 2_000);

  // 零时长字：命中瞬间进度 0，随后为 1
  assert.equal(findActiveWordIndex(lines[0].words!, 2_700), 2);
  assert.equal(getWordProgress(lines[0].words![2], 2_700), 1);
  assert.deepEqual(getWordFillStates(lines[0], 2_900), [1, 1, 1]);
});

test('最后一行结束后：保持末行激活且 afterLast=true', () => {
  const frame = resolveLyricFrame(lines, 12_000);
  assert.equal(frame.activeIndex, 1);
  assert.equal(frame.activeWordIndex, -1);
  assert.equal(frame.lineProgress, 1);
  assert.equal(frame.wordProgress, 0);
  assert.equal(frame.afterLast, true);
});

test('重复时间戳：激活最后一个同起点行', () => {
  const dup: LyricLine[] = [
    { index: 0, start: 1_000, end: 1_000, text: 'A' },
    { index: 1, start: 1_000, end: 2_000, text: 'B' },
  ];
  assert.equal(findActiveLineIndex(dup, 1_000), 1);
  assert.equal(findActiveLineIndex(dup, 1_500), 1);
});

test('progressBetween 与畸形数值的防御', () => {
  assert.equal(progressBetween(0, 0, 0), 1);
  assert.equal(progressBetween(0, 0, 1), 1);
  assert.equal(progressBetween(0, 0, -1), 0);
  assert.equal(progressBetween(100, 50, 80), 0);
  assert.equal(progressBetween(100, 50, 120), 1);
  assert.equal(progressBetween(Number.NaN, 100, 50), 0);
  assert.equal(progressBetween(0, 100, Number.POSITIVE_INFINITY), 1);
  assert.equal(progressBetween(0, 100, -10), 0);
  assert.equal(getLineProgress(undefined, 10), 0);
  assert.equal(getWordProgress(undefined, 10), 0);
});
