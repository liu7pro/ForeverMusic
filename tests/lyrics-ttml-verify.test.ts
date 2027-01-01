import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compareLyricVersions,
  fetchLyrics,
  isMeaningfulPayload,
  lyricTextSimilarity,
  normalizeLyricText,
  parseLyrics,
  parseTtmlTimestamp,
  selectBestLyricVersion,
  shiftParsedLyrics,
  type LyricsProvider,
} from '../src/shared/lyrics';

const TTML_SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<tt xmlns="http://www.w3.org/ns/ttml" xmlns:ttm="http://www.w3.org/ns/ttml#metadata" xmlns:itunes="http://music.apple.com/lyric-ttml-internal" itunes:timing="Word" xml:lang="en">
  <head><metadata><ttm:title>测试 TTML</ttm:title><ttm:language>en</ttm:language></metadata></head>
  <body><div>
    <p begin="00:01.00" end="00:04.00">
      <span begin="00:01.00" end="00:01.50">Hello </span><span begin="00:01.50" end="00:02.20">world &amp; friends</span>
      <span ttm:role="x-translation">你好世界</span>
      <span ttm:role="x-roman">hello world</span>
      <span ttm:role="x-bg"><span begin="00:03.00" end="00:03.80">(background)</span></span>
    </p>
    <p begin="4.5s" dur="2s">Second line</p>
    <p>无时间的行应被跳过</p>
  </div></body>
</tt>`;

test('TTML 时间格式：clock / 秒 / 毫秒 / 无单位秒', () => {
  assert.equal(parseTtmlTimestamp('00:01.00'), 1000);
  assert.equal(parseTtmlTimestamp('00:01.50'), 1500);
  assert.equal(parseTtmlTimestamp('01:02:03.250'), 3_723_250);
  assert.equal(parseTtmlTimestamp('4.5s'), 4500);
  assert.equal(parseTtmlTimestamp('1500ms'), 1500);
  assert.equal(parseTtmlTimestamp('12.5'), 12_500);
  assert.equal(parseTtmlTimestamp('00:99.00'), null);
  assert.equal(parseTtmlTimestamp(''), null);
  assert.equal(parseTtmlTimestamp(undefined), null);
});

test('TTML 解析：行 / 逐字时间、翻译、罗马音、背景人声剔除与元数据', () => {
  const parsed = parseLyrics({ ttml: TTML_SAMPLE });
  assert.equal(parsed.kind, 'synced');
  assert.equal(parsed.format, 'ttml');
  assert.equal(parsed.wordSynced, true);
  assert.equal(parsed.meta.title, '测试 TTML');
  assert.equal(parsed.meta.language, 'en');
  assert.equal(parsed.meta.timing, 'Word');
  assert.equal(parsed.lines.length, 2);

  const first = parsed.lines[0];
  assert.equal(first.start, 1000);
  assert.equal(first.end, 4500);
  assert.equal(first.text, 'Hello world & friends');
  assert.equal(first.translation, '你好世界');
  assert.equal(first.romaji, 'hello world');
  assert.ok(!first.text.includes('background'), 'x-bg 背景人声不应混入主歌词');
  assert.deepEqual(
    first.words?.map((word) => [word.text, word.start, word.end]),
    [
      ['Hello ', 1000, 1500],
      ['world & friends', 1500, 2200],
    ],
  );

  const second = parsed.lines[1];
  assert.equal(second.start, 4500);
  assert.equal(second.end, 6500);
  assert.equal(second.text, 'Second line');
  assert.equal(second.words, undefined);
});

test('TTML 无逐字时间时退化为逐行歌词，纯文本字符串形态与脏数据不抛错', () => {
  const plain = parseLyrics({
    ttml: '<tt><body><div><p begin="00:01.000" end="00:03.000">第一行</p><p begin="00:03.000" end="00:05.000">第二行</p></div></body></tt>',
  });
  assert.equal(plain.kind, 'synced');
  assert.equal(plain.format, 'ttml');
  assert.equal(plain.wordSynced, false);
  assert.deepEqual(
    plain.lines.map((line) => [line.text, line.start, line.end]),
    [
      ['第一行', 1000, 3000],
      ['第二行', 3000, 5000],
    ],
  );

  // 字符串形态直接作为 ttml 文本
  const stringForm = parseLyrics({
    ttml: '<tt><body><p begin="0s" dur="2s">String form</p></body></tt>',
  });
  assert.equal(stringForm.kind, 'synced');
  assert.equal(stringForm.lines[0].text, 'String form');

  // 空 / 异常内容安全降级
  assert.equal(parseLyrics({ ttml: '' }).kind, 'empty');
  const broken = parseLyrics({ ttml: '<tt><body><p begin="bad">x</p></body></tt>' });
  assert.equal(broken.kind, 'empty');
  assert.ok(parseLyrics({ ttml: '<tt><body><p begin="00:01.00">A &amp; B</p></body></tt>' }).lines[0].text === 'A & B');
});

test('歌词主格式优先级：YRC 优先于 TTML，TTML 优先于 LRC；TTML 内嵌翻译优先保留', () => {
  const ttml = '<tt><body><p begin="00:01.00" end="00:03.00">TTML 行<span ttm:role="x-translation">内嵌译文</span></p></body></tt>';
  const withLrc = parseLyrics({
    ttml,
    lrc: { lyric: '[00:09.00]LRC 行' },
  });
  assert.equal(withLrc.format, 'ttml');
  assert.equal(withLrc.lines[0].text, 'TTML 行');
  assert.equal(withLrc.lines[0].translation, '内嵌译文');

  const withYrc = parseLyrics({
    yrc: { lyric: '[1000,2000](1000,500,0)逐(1500,500,0)字' },
    ttml,
  });
  assert.equal(withYrc.format, 'yrc');
  assert.equal(withYrc.lines[0].text, '逐字');

  assert.equal(isMeaningfulPayload({ ttml }), true);
  assert.equal(isMeaningfulPayload({ ttml: '   ' }), false);
});

test('文本归一化与相似度', () => {
  assert.equal(normalizeLyricText('Hello, World! 你好。'), 'helloworld你好');
  assert.equal(lyricTextSimilarity('晚风轻轻经过你的窗台', '晚风轻轻经过你的窗台'), 1);
  assert.ok(lyricTextSimilarity('晚风轻轻经过你的窗台', '晚风轻轻经过你的窗') > 0.75);
  assert.ok(lyricTextSimilarity('晚风轻轻经过你的窗台', '完全不同的一句话') < 0.3);
  assert.equal(lyricTextSimilarity('', 'abc'), 0);
});

test('歌词版本校验：同版本 / 整体平移 / 不同版本 / 偏移超限', () => {
  const base = parseLyrics({
    lrc: { lyric: '[00:01.00]第一句\n[00:04.00]第二句\n[00:07.00]第三句\n[00:10.00]第四句' },
  });
  const same = parseLyrics({
    lrc: { lyric: '[00:01.04]第一句\n[00:04.05]第二句\n[00:07.03]第三句\n[00:10.02]第四句' },
  });
  const sameComparison = compareLyricVersions(base, same);
  assert.equal(sameComparison.verdict, 'same');
  assert.equal(sameComparison.offsetMs, 0);

  const shifted = parseLyrics({
    lrc: { lyric: '[00:01.50]第一句\n[00:04.50]第二句\n[00:07.50]第三句\n[00:10.50]第四句' },
  });
  const shiftedComparison = compareLyricVersions(base, shifted);
  assert.equal(shiftedComparison.verdict, 'shifted');
  assert.equal(shiftedComparison.offsetMs, 500);
  assert.ok(shiftedComparison.overlapRatio >= 0.99);

  const different = parseLyrics({
    lrc: { lyric: '[00:01.00]完全不同的歌词\n[00:04.00]另一段内容\n[00:07.00]没有任何相似\n[00:10.00]不可能匹配' },
  });
  assert.equal(compareLyricVersions(base, different).verdict, 'different');

  // 偏移超过 10 秒上限：拒绝自动平移
  const tooLate = parseLyrics({
    lrc: { lyric: '[00:20.00]第一句\n[00:23.00]第二句\n[00:26.00]第三句\n[00:29.00]第四句' },
  });
  assert.equal(compareLyricVersions(base, tooLate).verdict, 'different');
  // 允许自定义更小上限
  assert.equal(compareLyricVersions(base, shifted, { maxShiftMs: 300 }).verdict, 'different');
});

test('shiftParsedLyrics：行与逐字同步平移、不小于 0、记录 timeShiftMs', () => {
  const parsed = parseLyrics({
    yrc: { lyric: '[500,1500](500,500,0)你(1000,500,0)好\n[2500,1200](2500,600,0)世(3100,600,0)界' },
  });
  const shifted = shiftParsedLyrics(parsed, -300);
  assert.equal(shifted.timeShiftMs, -300);
  assert.equal(shifted.lines[0].start, 200);
  assert.equal(shifted.lines[1].start, 2200);
  assert.equal(shifted.lines[0].words?.[0].start, 200);
  assert.equal(shifted.lines[0].words?.[0].end, 700);
  // 原对象不被修改
  assert.equal(parsed.lines[0].start, 500);
  assert.equal(parsed.timeShiftMs, undefined);

  const clamped = shiftParsedLyrics(parsed, -2000);
  assert.equal(clamped.lines[0].start, 0);
  assert.ok(clamped.lines.every((line) => line.end > line.start));
  assert.ok(clamped.lines.every((line) => (line.words ?? []).every((word) => word.start >= 0)));
});

test('多版本选优：拒绝不同版本，接受同版本平移并优先逐字时间轴', () => {
  const baseline = parseLyrics({
    lrc: { lyric: '[00:01.00]第一句\n[00:04.00]第二句\n[00:07.00]第三句\n[00:10.00]第四句' },
  });
  const rejectedVersion = parseLyrics({
    lrc: { lyric: '[00:01.00]完全不同的歌词\n[00:04.00]另一段内容\n[00:07.00]没有任何相似\n[00:10.00]不可能匹配' },
  });
  const shiftedWordLyrics = parseLyrics({
    yrc: {
      lyric: [
        '[1400,2000](1400,500,0)第(1900,500,0)一句',
        '[4400,2000](4400,500,0)第(4900,500,0)二句',
        '[7400,2000](7400,500,0)第(7900,500,0)三句',
        '[10400,2000](10400,500,0)第(10900,500,0)四句',
      ].join('\n'),
    },
  });
  const selection = selectBestLyricVersion(baseline, [rejectedVersion, shiftedWordLyrics]);
  assert.equal(selection.chosen, 1);
  assert.equal(selection.verdict, 'shifted');
  assert.equal(selection.appliedShiftMs, -400);
  assert.equal(selection.compared, 2);
  assert.deepEqual(selection.rejected, [0]);
  assert.equal(selection.lyrics.wordSynced, true);
  assert.equal(selection.lyrics.lines[0].start, 1000);
  assert.equal(selection.lyrics.lines[1].start, 4000);
  assert.equal(selection.lyrics.timeShiftMs, -400);
  assert.equal(selection.lyrics.lines[0].words?.[0].start, 1000);

  // 没有更优候选时保留基准；全被拒绝时也保留基准
  const keepBaseline = selectBestLyricVersion(baseline, [rejectedVersion]);
  assert.equal(keepBaseline.chosen, 'baseline');
  assert.equal(keepBaseline.lyrics, baseline);
  assert.deepEqual(keepBaseline.rejected, [0]);

  const sameWordless = parseLyrics({
    lrc: { lyric: '[00:01.00]第一句\n[00:04.00]第二句\n[00:07.00]第三句\n[00:10.00]第四句' },
  });
  const tie = selectBestLyricVersion(baseline, [sameWordless]);
  assert.equal(tie.chosen, 'baseline');
  assert.equal(tie.verdict, 'baseline');
});

function makeProvider(id: string, priority: number, fetch: LyricsProvider['fetch']): LyricsProvider {
  return { id, label: id, priority, kind: 'mock', fetch };
}

test('fetchLyrics verifyVersions：收集多版本候选；关闭时保持命中即返回', async () => {
  const basePayload = {
    lrc: { lyric: '[00:01.00]第一句\n[00:04.00]第二句\n[00:07.00]第三句' },
  };
  const shiftedYrcPayload = {
    yrc: {
      lyric: '[1400,2000](1400,500,0)第(1900,500,0)一句\n[4400,2000](4400,500,0)第(4900,500,0)二句\n[7400,2000](7400,500,0)第(7900,500,0)三句',
    },
  };
  const differentPayload = { lrc: { lyric: '[00:01.00]完全无关\n[00:04.00]另一段\n[00:07.00]内容不同' } };
  let secondCalled = false;
  let thirdCalled = false;
  const providers: LyricsProvider[] = [
    makeProvider('p-base', 100, async () => basePayload),
    makeProvider('p-word', 60, async () => {
      secondCalled = true;
      return shiftedYrcPayload;
    }),
    makeProvider('p-diff', 40, async () => {
      thirdCalled = true;
      return differentPayload;
    }),
  ];

  // 默认关闭：命中第一个源后立刻返回，不请求后续源
  const plain = await fetchLyrics('song-1', { providers, retries: 0, retryDelayMs: 0 });
  assert.equal(plain.ok, true);
  if (!plain.ok) return;
  assert.equal(plain.providerId, 'p-base');
  assert.equal(plain.candidates, undefined);
  assert.equal(secondCalled, false);
  assert.equal(thirdCalled, false);

  // 开启多版本校验：收集所有候选并返回 candidates，尝试记录覆盖全部来源
  secondCalled = false;
  const verified = await fetchLyrics('song-1', {
    providers,
    retries: 0,
    retryDelayMs: 0,
    verifyVersions: true,
    verifyBudgetMs: 2000,
  });
  assert.equal(verified.ok, true);
  if (!verified.ok) return;
  assert.equal(secondCalled, true);
  assert.equal(thirdCalled, true);
  assert.equal(verified.candidates?.length, 3);
  assert.deepEqual(
    verified.candidates?.map((candidate) => candidate.providerId),
    ['p-base', 'p-word', 'p-diff'],
  );
  assert.ok(verified.attempts.every((attempt) => attempt.ok));
  assert.ok(verified.providers.every((report) => report.attempted && report.hit));

  // 调用方按候选用 selectBestLyricVersion 选优：平移后的逐字版本胜出
  const parsedCandidates = verified.candidates!.map((candidate) => parseLyrics(candidate.payload));
  const selection = selectBestLyricVersion(parsedCandidates[0], parsedCandidates.slice(1));
  assert.equal(selection.chosen, 0);
  assert.equal(selection.verdict, 'shifted');
  assert.equal(selection.appliedShiftMs, -400);
  assert.equal(selection.lyrics.lines[0].start, 1000);
  assert.deepEqual(selection.rejected, [1]);
});

test('fetchLyrics verifyVersions：后续候选失败不影响已命中的基准结果', async () => {
  const basePayload = { lrc: { lyric: '[00:01.00]第一句\n[00:04.00]第二句' } };
  let failedAttempts = 0;
  const providers: LyricsProvider[] = [
    makeProvider('p-base', 100, async () => basePayload),
    makeProvider('p-bad', 50, async () => {
      failedAttempts += 1;
      throw new Error('候选源 503');
    }),
  ];
  const result = await fetchLyrics('song-2', {
    providers,
    retries: 1,
    retryDelayMs: 0,
    verifyVersions: true,
    verifyBudgetMs: 1500,
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.providerId, 'p-base');
  assert.equal(result.candidates?.length, 1);
  assert.equal(failedAttempts, 1, '首个命中后，备用候选源不重试，避免拖慢歌词展示');
  const badReport = result.providers.find((report) => report.providerId === 'p-bad');
  assert.equal(badReport?.attempted, true);
  assert.equal(badReport?.hit, false);
  assert.equal(badReport?.error?.code, 'UPSTREAM');
});
