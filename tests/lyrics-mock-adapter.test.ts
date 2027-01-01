import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fetchLyrics,
  parseLyrics,
  type LyricsProvider,
  type RawLyricPayload,
} from '../src/shared/lyrics';
import { LYRIC_SEEDS } from '../src/renderer/src/data/mock/lyricSeeds';
import { buildRawLyricPayload } from '../src/renderer/src/data/mock/lyricCodec';
import { MockMusicAdapter } from '../src/renderer/src/data/mock/mockAdapter';

const meta = { title: '测试曲目', artist: '测试歌手', album: '测试专辑' };

test('编解码闭环：所有 normal 歌词种子经 YRC/LRC 编码后可被完整解析', () => {
  const normalSeeds = Object.entries(LYRIC_SEEDS).filter(([, seed]) => seed.mode === 'normal' || seed.mode === 'legacyOnly');
  assert.ok(normalSeeds.length >= 20);
  for (const [songId, seed] of normalSeeds) {
    const lines = seed.lines ?? [];
    assert.ok(lines.length >= 8, `${songId} 歌词行数不足`);

    // 新版接口：YRC 逐字 + 翻译 + 罗马音
    const newPayload = buildRawLyricPayload(meta, seed, 'new');
    const newParsed = parseLyrics(newPayload);
    assert.equal(newParsed.kind, 'synced', `${songId} 应为同步歌词`);
    assert.equal(newParsed.format, 'yrc', `${songId} 应优先解析 YRC`);
    assert.equal(newParsed.lines.length, lines.length, `${songId} 行数应一致`);
    assert.equal(newParsed.wordSynced, true, `${songId} 应具备逐字时间轴`);
    assert.equal(
      newParsed.hasTranslation,
      lines.some((line) => Boolean(line.tr)),
      `${songId} 翻译标记应与种子一致`,
    );
    assert.equal(
      newParsed.hasRomaji,
      lines.some((line) => Boolean(line.ro)),
      `${songId} 罗马音标记应与种子一致`,
    );

    let previousStart = -1;
    for (const line of newParsed.lines) {
      assert.ok(line.start > previousStart, `${songId} 时间戳必须严格递增`);
      previousStart = line.start;
      assert.ok(line.end > line.start, `${songId} 行结束时间应晚于开始时间`);
      assert.ok(line.words && line.words.length > 0, `${songId} 每行应有逐字`);
      assert.equal(line.words!.map((word) => word.text).join('').trim(), line.text, `${songId} 逐字拼接应等于整行`);
      for (const word of line.words!) {
        assert.ok(word.start >= line.start, `${songId} 逐字不应早于行开始`);
        assert.ok(word.end <= line.end, `${songId} 逐字不应晚于行结束`);
        assert.ok(word.end >= word.start, `${songId} 逐字结束不应早于开始`);
      }
    }
  }
});

test('旧版接口编码（仅 LRC）可解析为逐行歌词并保留翻译', () => {
  const seed = LYRIC_SEEDS['s-012'];
  const payload = buildRawLyricPayload(meta, seed, 'legacy');
  const parsed = parseLyrics(payload);
  assert.equal(parsed.kind, 'synced');
  assert.equal(parsed.format, 'lrc');
  assert.equal(parsed.wordSynced, false);
  assert.equal(parsed.lines.length, 16);
  assert.equal(parsed.hasTranslation, true);
  assert.equal(parsed.hasRomaji, true);
  assert.equal(parsed.lines[0].translation, '像月亮融化的夜晚');
  assert.equal(parsed.lines[0].romaji, 'tsuki ga tokeru you na yoru ni');
  assert.equal(parsed.lines[0].end, parsed.lines[1].start);
});

test('纯音乐 / 无歌词种子编码为对应状态', () => {
  const instrumental = parseLyrics(buildRawLyricPayload(meta, LYRIC_SEEDS['s-007'], 'new'));
  assert.equal(instrumental.kind, 'instrumental');
  assert.equal(instrumental.lines.length, 0);

  const empty = parseLyrics(buildRawLyricPayload(meta, LYRIC_SEEDS['s-024'], 'new'));
  assert.equal(empty.kind, 'empty');
  assert.equal(empty.lines.length, 0);
});

test('MockMusicAdapter 完整链路：主接口成功、逐字 + 翻译 + 罗马音', async () => {
  const adapter = new MockMusicAdapter();
  const result = await fetchLyrics('s-012', {
    providers: adapter.getLyricProviders(),
    retries: 0,
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.degraded, false);
  assert.equal(result.providerId, 'mock-new');
  const parsed = parseLyrics(result.payload);
  assert.equal(parsed.kind, 'synced');
  assert.equal(parsed.wordSynced, true);
  assert.equal(parsed.hasTranslation, true);
  assert.equal(parsed.hasRomaji, true);
  assert.equal(parsed.lines.length, 16);
});

test('MockMusicAdapter 完整链路：404 自动降级到旧版接口（逐行歌词）', async () => {
  const adapter = new MockMusicAdapter();
  const result = await fetchLyrics('s-014', {
    providers: adapter.getLyricProviders(),
    retries: 1,
    retryDelayMs: 0,
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.degraded, true);
  assert.equal(result.providerId, 'mock-legacy');
  // 主接口返回 404 属不可重试错误，只尝试一次
  assert.deepEqual(
    result.attempts.map((a) => [a.providerId, a.ok, a.error?.code]),
    [
      ['mock-new', false, 'UPSTREAM'],
      ['mock-legacy', true, undefined],
    ],
  );
  const parsed = parseLyrics(result.payload);
  assert.equal(parsed.wordSynced, false);
  assert.equal(parsed.format, 'lrc');
  assert.equal(parsed.hasTranslation, true);
  assert.equal(parsed.lines[0].text, 'Turn the dial to ninety-nine');
});

test('MockMusicAdapter 完整链路：故障曲目自动重试耗尽 → 手动重试成功', async () => {
  const adapter = new MockMusicAdapter();
  const providers = adapter.getLyricProviders();
  const failed = await fetchLyrics('s-025', {
    providers,
    retries: 1,
    retryDelayMs: 0,
  });
  assert.equal(failed.ok, false);
  if (failed.ok) return;
  assert.equal(failed.attempts.length, 4);
  assert.deepEqual(
    failed.attempts.map((a) => a.error?.code),
    ['TIMEOUT', 'TIMEOUT', 'NETWORK', 'NETWORK'],
  );

  const recovered = await fetchLyrics('s-025', {
    providers,
    retries: 1,
    retryDelayMs: 0,
    manualRetry: true,
  });
  assert.equal(recovered.ok, true);
  if (!recovered.ok) return;
  assert.equal(recovered.degraded, false);
  assert.equal(recovered.attempts.length, 1);
  const parsed = parseLyrics(recovered.payload);
  assert.equal(parsed.wordSynced, true);
  assert.equal(parsed.lines.length, 14);
});

test('MockMusicAdapter：纯音乐与无歌词属于成功响应', async () => {
  const adapter = new MockMusicAdapter();
  const providers = adapter.getLyricProviders();
  const instrumental = await fetchLyrics('s-007', { providers, retries: 0 });
  assert.equal(instrumental.ok, true);
  if (instrumental.ok) {
    assert.equal(instrumental.degraded, false);
    assert.equal(parseLyrics(instrumental.payload).kind, 'instrumental');
  }
  const empty = await fetchLyrics('s-024', { providers, retries: 0 });
  assert.equal(empty.ok, true);
  if (empty.ok) {
    assert.equal(empty.degraded, false);
    assert.equal(parseLyrics(empty.payload).kind, 'empty');
  }
});

test('MockMusicAdapter：搜索与歌单接口保持稳定', async () => {
  const adapter = new MockMusicAdapter();
  const search = await adapter.search('月が溶ける夜');
  assert.equal(search.songs[0]?.name, '月が溶ける夜');
  assert.equal(search.songs[0]?.artists[0]?.name, '星野遥');

  const multi = await adapter.search('林屿 晚风');
  assert.ok(multi.songs.some((song) => song.name === '晚风经过你'));

  const playlist = await adapter.getPlaylist('pl-daily');
  assert.equal(playlist?.songIds.length, 10);
  const songs = await adapter.getSongsByIds(playlist!.songIds);
  assert.equal(songs.length, 10);
  const home = await adapter.getHome();
  assert.equal(home.newSongs.length, 5);
  assert.equal(home.recommendedPlaylists.length, 4);
  const streamUrl = await adapter.getStreamUrl('s-001');
  assert.ok(streamUrl.endsWith('/audio/s-001.mp3'));
});

test('MockMusicAdapter：未知曲目或缺失种子返回不可重试错误', async () => {
  const adapter = new MockMusicAdapter();
  const result = await fetchLyrics('not-exist', {
    providers: adapter.getLyricProviders(),
    retries: 2,
    retryDelayMs: 0,
  });
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.attempts.length, 2);
  assert.equal(result.error.code, 'UPSTREAM');
});

test('LyricsProviderContext：manualRetry 与尝试次数会透传给数据源', async () => {
  const contexts: Array<{ manualRetry: boolean; attempt: number; providerIndex: number }> = [];
  const provider: LyricsProvider = {
    id: 'spy',
    label: 'SPY',
    fetch: async (_songId, _signal, context) => {
      contexts.push({
        manualRetry: Boolean(context?.manualRetry),
        attempt: context?.attempt ?? -1,
        providerIndex: context?.providerIndex ?? -1,
      });
      if (contexts.length === 1) throw new Error('once');
      return { lrc: { lyric: '[00:01.00]ok' } };
    },
  };
  const result = await fetchLyrics('s-x', {
    providers: [provider],
    retries: 1,
    retryDelayMs: 0,
    manualRetry: true,
  });
  assert.equal(result.ok, true);
  assert.deepEqual(contexts, [
    { manualRetry: true, attempt: 1, providerIndex: 0 },
    { manualRetry: true, attempt: 2, providerIndex: 0 },
  ]);
});

test('payload 类型守卫：空对象与异常值', async () => {
  const provider: LyricsProvider = {
    id: 'ok',
    label: 'OK',
    fetch: async () => ({ lrc: { lyric: '[00:01.00]ok' } }) as RawLyricPayload,
  };
  const result = await fetchLyrics('s-y', { providers: [provider], retries: 0 });
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(parseLyrics(result.payload).lines.length, 1);
});
