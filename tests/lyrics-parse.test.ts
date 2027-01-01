import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLyrics, parseTimestamp } from '../src/shared/lyrics';

test('parseTimestamp 支持多种时间精度', () => {
  assert.equal(parseTimestamp('00:10'), 10_000);
  assert.equal(parseTimestamp('00:10.5'), 10_500);
  assert.equal(parseTimestamp('00:10.05'), 10_050);
  assert.equal(parseTimestamp('00:10.123'), 10_123);
  assert.equal(parseTimestamp('01:02:03.4'), 3_723_400);
  assert.equal(parseTimestamp('123:45'), 7_425_000);
  assert.equal(parseTimestamp('00:99.00'), null);
  assert.equal(parseTimestamp('abc'), null);
});

test('标准 LRC：元数据、多时间戳、排序、offset 与空行', () => {
  const raw = [
    '[ti:晚风经过你]',
    '[ar:林屿]',
    '[offset:500]',
    '[00:14.50][00:20.00]重复行',
    '[00:10.00]第一行',
    '[00:00.00]   ',
    '[00:25.123]第三行',
    '',
  ].join('\r\n');

  const parsed = parseLyrics({ lrc: { lyric: raw } });
  assert.equal(parsed.kind, 'synced');
  assert.equal(parsed.format, 'lrc');
  assert.equal(parsed.wordSynced, false);
  assert.equal(parsed.meta.ti, '晚风经过你');
  assert.equal(parsed.meta.ar, '林屿');
  assert.equal(parsed.lines.length, 4);
  assert.deepEqual(
    parsed.lines.map((l) => [l.start, l.end, l.text]),
    [
      [10_500, 15_000, '第一行'],
      [15_000, 20_500, '重复行'],
      [20_500, 25_623, '重复行'],
      [25_623, 30_623, '第三行'],
    ],
  );
  parsed.lines.forEach((line, index) => assert.equal(line.index, index));
  assert.equal(parsed.hasTranslation, false);
  assert.equal(parsed.warnings.length, 0);
});

test('增强 LRC：行内逐字时间轴与行尾推导', () => {
  const raw = [
    '[00:10.00]<00:10.00>Hello <00:10.80>world <00:11.50>again',
    '[00:14.00]下一行',
  ].join('\n');
  const parsed = parseLyrics({ lrc: { lyric: raw } });
  assert.equal(parsed.kind, 'synced');
  assert.equal(parsed.format, 'enhanced-lrc');
  assert.equal(parsed.wordSynced, true);
  const first = parsed.lines[0];
  assert.equal(first.text, 'Hello world again');
  assert.deepEqual(
    first.words?.map((w) => [w.text, w.start, w.end]),
    [
      ['Hello ', 10_000, 10_800],
      ['world ', 10_800, 11_500],
      ['again', 11_500, 14_000],
    ],
  );
  assert.equal(parsed.lines[1].words, undefined);
  assert.equal(parsed.lines[1].end, 19_000);
});

test('增强 LRC：最后一个字延续到默认行尾（最后一行）', () => {
  const parsed = parseLyrics({ lrc: { lyric: '[00:01.00]<00:01.00>A<00:01.60>B' } });
  const line = parsed.lines[0];
  assert.equal(line.end, 6_000);
  assert.equal(line.words?.[1].end, 6_000);
});

test('YRC：逐字区间、行结束时间由下一行决定、优先于 LRC', () => {
  const raw = {
    yrc: {
      lyric: [
        '[1000,3000](1000,400,0)晚(1400,400,0)风(1800,500,0)经过(2300,0,0)你',
        '[5000,2000](5000,300,0)Hey(5300,300,0) you',
      ].join('\n'),
    },
    lrc: { lyric: '[00:09.00]这行不应该被采用' },
  };
  const parsed = parseLyrics(raw);
  assert.equal(parsed.kind, 'synced');
  assert.equal(parsed.format, 'yrc');
  assert.equal(parsed.wordSynced, true);
  assert.equal(parsed.lines.length, 2);
  assert.equal(parsed.lines[0].text, '晚风经过你');
  assert.equal(parsed.lines[0].end, 5_000);
  assert.deepEqual(
    parsed.lines[0].words?.map((w) => [w.text, w.start, w.end]),
    [
      ['晚', 1_000, 1_400],
      ['风', 1_400, 1_800],
      ['经过', 1_800, 2_300],
      ['你', 2_300, 2_300],
    ],
  );
  assert.equal(parsed.lines[1].text, 'Hey you');
  assert.equal(parsed.lines[1].end, 7_000);
  assert.deepEqual(parsed.lines[1].words?.[1], { text: ' you', start: 5_300, end: 5_600 });
});

test('YRC 乱序 / 超界逐字会被夹紧到行内', () => {
  const raw = { yrc: { lyric: '[1000,1000](1000,400,0)A(2500,800,0)B\n[2000,1000](2000,300,0)C' } };
  const parsed = parseLyrics(raw);
  assert.equal(parsed.lines[0].end, 2_000);
  assert.equal(parsed.lines[0].words?.[1].end, 2_000);
});

test('QRC：XML 包装、实体解码与逐字偏移', () => {
  const xml =
    '<QrcInfos><LyricInfo LyricCount="1"><Lyric_1 LyricType="1" LyricContent="[ti:月]&#10;[0,3000]月(0,500)が(500,400)溶ける(900,1200)&#10;[4000,2500]夜(0,800)"/></LyricInfo></QrcInfos>';
  const parsed = parseLyrics({ qrc: { lyric: xml } });
  assert.equal(parsed.kind, 'synced');
  assert.equal(parsed.format, 'qrc');
  assert.equal(parsed.meta.ti, '月');
  assert.equal(parsed.lines.length, 2);
  assert.equal(parsed.lines[0].text, '月が溶ける');
  assert.equal(parsed.lines[0].start, 0);
  assert.equal(parsed.lines[0].end, 4_000);
  assert.deepEqual(
    parsed.lines[0].words?.map((w) => [w.text, w.start, w.end]),
    [
      ['月', 0, 500],
      ['が', 500, 900],
      ['溶ける', 900, 2_100],
    ],
  );
  assert.equal(parsed.lines[1].start, 4_000);
  assert.equal(parsed.lines[1].end, 6_500);
  assert.equal(parsed.lines[1].words?.[0].end, 4_800);
});

test('翻译与罗马音按最近时间戳对齐，并遵守容差与一对一原则', () => {
  const raw = {
    yrc: {
      lyric: [
        '[1000,3000](1000,500,0)月(1500,500,0)が(2000,500,0)溶ける',
        '[5000,3000](5000,500,0)夜(5500,500,0)が(6000,500,0)更ける',
        '[9000,3000](9000,500,0)遠(9500,500,0)く',
      ].join('\n'),
    },
    tlyric: { lyric: '[00:01.02]月亮融化\n[00:05.40]夜色渐深\n[00:12.00]太远的时间' },
    romalrc: { lyric: '[00:00.98]tsuki ga tokeru\n[00:05.00]yoru ga fukeru\n[00:09.10]tooku' },
  };
  const parsed = parseLyrics(raw);
  assert.equal(parsed.hasTranslation, true);
  assert.equal(parsed.hasRomaji, true);
  assert.equal(parsed.lines[0].translation, '月亮融化');
  assert.equal(parsed.lines[1].translation, '夜色渐深');
  assert.equal(parsed.lines[2].translation, undefined);
  assert.equal(parsed.lines[0].romaji, 'tsuki ga tokeru');
  assert.equal(parsed.lines[2].romaji, 'tooku');
});

test('翻译优先 tlyric，缺失时回退 ytlrc', () => {
  const parsed = parseLyrics({
    lrc: { lyric: '[00:01.00]Hello\n[00:04.00]World' },
    tlyric: { lyric: '' },
    ytlrc: { lyric: '[00:01.00]你好\n[00:04.00]世界' },
  });
  assert.equal(parsed.lines[0].translation, '你好');
  assert.equal(parsed.lines[1].translation, '世界');
});

test('YRC 无效时降级到 LRC', () => {
  const parsed = parseLyrics({
    yrc: { lyric: '[oops]not-a-yrc-line' },
    lrc: { lyric: '[00:01.00]A\n[00:03.00]B' },
  });
  assert.equal(parsed.kind, 'synced');
  assert.equal(parsed.format, 'lrc');
  assert.deepEqual(parsed.lines.map((l) => l.text), ['A', 'B']);
});

test('纯音乐、无歌词、未同步与空输入', () => {
  assert.equal(parseLyrics({ lrc: { lyric: '[00:00.00]纯音乐，请欣赏' } }).kind, 'instrumental');
  assert.equal(parseLyrics({ pureMusic: true, lrc: { lyric: '' } }).kind, 'instrumental');
  assert.equal(parseLyrics({ lrc: { lyric: '[00:00.00]纯音乐，请欣赏\n[00:10.00]纯音乐，请欣赏' } }).kind, 'instrumental');
  assert.equal(parseLyrics({ noLyric: true }).kind, 'empty');
  assert.equal(parseLyrics({ lrc: { lyric: '[ti:只有标题]\n[ar:歌手]' } }).kind, 'empty');
  assert.equal(parseLyrics(null).kind, 'empty');
  assert.equal(parseLyrics({ lrc: { lyric: '' } }).kind, 'empty');

  const unsynced = parseLyrics({ lrc: { lyric: '[ti:无时间轴]\n这是没有时间轴的歌词\n第二行' } });
  assert.equal(unsynced.kind, 'unsynced');
  assert.equal(unsynced.lines.length, 0);
  assert.equal(unsynced.plainText, '这是没有时间轴的歌词\n第二行');
});

test('负 offset 不会产生负数时间戳', () => {
  const parsed = parseLyrics({ lrc: { lyric: '[offset:-2000]\n[00:01.00]A\n[00:03.00]B' } });
  assert.equal(parsed.lines[0].start, 0);
  assert.equal(parsed.lines[1].start, 1_000);
  assert.equal(parsed.lines[1].end, 6_000);
});

test('实体解码、全角空格与异常脏数据不抛错', () => {
  const parsed = parseLyrics({
    lrc: { lyric: '[00:01.00]Tom &amp; Jerry&nbsp;&lt;3\n[bad]oops\n[00:03.00]&#x4f60;&#22909;' },
  });
  assert.equal(parsed.lines.length, 2);
  assert.equal(parsed.lines[0].text, 'Tom & Jerry <3');
  assert.equal(parsed.lines[1].text, '你好');
});
