import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_LYRICS_CACHE_TTL_MS,
  LYRICS_CACHE_SCHEMA_VERSION,
  LyricsCache,
  buildLyricsCacheKey,
  clearLyricsCache,
  lyricsCache,
  type LyricsCacheInput,
} from '../src/shared/lyrics/cache';
import type { ParsedLyrics, RawLyricPayload } from '../src/shared/lyrics/types';

function makeParsed(text: string, extra = ''): ParsedLyrics {
  return {
    kind: 'synced',
    format: 'lrc',
    lines: [
      { index: 0, start: 1000, end: 5000, text, translation: '译文', romaji: 'romaji' },
    ],
    wordSynced: false,
    hasTranslation: true,
    hasRomaji: true,
    meta: {},
    warnings: [],
    plainText: extra,
  };
}

function makeInput(songId: string, lrcText = `[00:01.00]${songId}`, extra = ''): LyricsCacheInput {
  const raw: RawLyricPayload = { lrc: { lyric: lrcText }, tlyric: { lyric: '[00:01.00]译文' } };
  return {
    songId,
    raw,
    parsed: makeParsed(`歌词 ${songId}`, extra),
    providerId: 'netease-new',
    providerLabel: '新版歌词接口',
    degraded: false,
    attempts: [
      {
        providerId: 'netease-new',
        providerLabel: '新版歌词接口',
        attempt: 1,
        ok: true,
        durationMs: 123,
      },
    ],
    providers: [
      {
        providerId: 'netease-new',
        providerLabel: '新版歌词接口',
        priority: 100,
        attempted: true,
        hit: true,
        empty: false,
        attempts: 1,
        durationMs: 123,
      },
    ],
    totalMs: 123,
  };
}

test('按歌曲维度缓存：同时保存原始文本与解析结果，命中返回同一份数据', () => {
  let now = 10_000;
  const cache = new LyricsCache({ now: () => now });
  const key = buildLyricsCacheKey('mock|http://127.0.0.1:3000', 's-001');
  assert.ok(key.includes('s-001'));
  assert.ok(key.includes(`v${LYRICS_CACHE_SCHEMA_VERSION}`));

  const input = makeInput('s-001');
  const before = cache.get(key);
  assert.equal(before, undefined);

  const stored = cache.set(key, input);
  assert.equal(stored.key, key);
  assert.equal(stored.schemaVersion, LYRICS_CACHE_SCHEMA_VERSION);
  assert.equal(stored.fetchedAt, 10_000);
  assert.equal(stored.lastAccessedAt, 10_000);
  assert.equal(stored.expiresAt, 10_000 + DEFAULT_LYRICS_CACHE_TTL_MS);
  assert.ok(stored.sizeChars > 0);

  now = 12_000;
  const hit = cache.get(key);
  assert.ok(hit);
  assert.equal(hit.raw, input.raw);
  assert.equal(hit.parsed, input.parsed);
  assert.equal(hit.raw.lrc?.lyric, '[00:01.00]s-001');
  assert.equal(hit.parsed.lines[0].translation, '译文');
  assert.equal(hit.providerLabel, '新版歌词接口');
  assert.equal(hit.attempts[0].durationMs, 123);
  assert.equal(hit.lastAccessedAt, 12_000);

  const stats = cache.stats();
  assert.equal(stats.hits, 1);
  assert.equal(stats.misses, 1);
  assert.equal(stats.entries, 1);
  assert.equal(stats.chars, stored.sizeChars);
});

test('不同数据源 scope 使用不同缓存键，互不串数据', () => {
  const cache = new LyricsCache();
  const mockKey = buildLyricsCacheKey('mock|local', 's-001');
  const neteaseKey = buildLyricsCacheKey('netease|http://127.0.0.1:3000', 's-001');
  assert.notEqual(mockKey, neteaseKey);
  cache.set(mockKey, makeInput('s-001', '[00:01.00]mock lyric'));
  cache.set(neteaseKey, makeInput('s-001', '[00:01.00]remote lyric'));

  assert.equal(cache.get(mockKey)?.raw.lrc?.lyric, '[00:01.00]mock lyric');
  assert.equal(cache.get(neteaseKey)?.raw.lrc?.lyric, '[00:01.00]remote lyric');
  assert.equal(cache.get(buildLyricsCacheKey('netease|http://127.0.0.1:4000', 's-001')), undefined);
});

test('TTL 过期：有效期内命中，到期后保留为旧缓存，重新写入后刷新有效期', () => {
  let now = 1_000;
  const cache = new LyricsCache({ ttlMs: 1_000, now: () => now });
  const key = buildLyricsCacheKey('scope', 's-ttl');
  cache.set(key, makeInput('s-ttl'));

  now = 1_999;
  assert.ok(cache.peek(key));
  assert.ok(cache.get(key));

  now = 2_000;
  // 恰好到期即视为过期：peek / get 不再返回，但条目保留用于失败时旧缓存兜底
  assert.equal(cache.peek(key), undefined);
  assert.equal(cache.size, 1);
  assert.equal(cache.get(key), undefined);
  // 旧缓存仍可通过 getStale 读取，且不改变新鲜度
  const stale = cache.getStale(key);
  assert.ok(stale);
  assert.equal(stale.raw.lrc?.lyric, '[00:01.00]s-ttl');
  assert.ok(stale.parsed.lines.length > 0);
  assert.equal(cache.peek(key), undefined);
  // 再次写入重新计时并覆盖旧值
  const reFetched = cache.set(key, makeInput('s-ttl', '[00:01.00]refreshed'));
  assert.equal(reFetched.expiresAt, 3_000);
  assert.equal(cache.size, 1);
  assert.equal(cache.get(key)?.raw.lrc?.lyric, '[00:01.00]refreshed');
});

test('TTL：通过 get 发现过期时计入 expired 统计，旧缓存兜底计入 staleHits', () => {
  let now = 0;
  const cache = new LyricsCache({ ttlMs: 500, now: () => now });
  const key = buildLyricsCacheKey('scope', 's-expire');
  const stored = cache.set(key, makeInput('s-expire'));
  now = 600;
  assert.equal(cache.get(key), undefined);
  const stats = cache.stats();
  assert.equal(stats.expired, 1);
  assert.equal(stats.misses, 1);
  // 过期条目保留在容量约束内，用于失败兜底
  assert.equal(stats.entries, 1);
  assert.equal(stats.chars, stored.sizeChars);

  const stale = cache.getStale(key);
  assert.ok(stale);
  assert.equal(stale.expiresAt, 500);
  assert.equal(cache.stats().staleHits, 1);
  assert.equal(cache.stats().misses, 1);
});

test('旧缓存兜底：schema 不匹配的旧条目不会被 getStale 返回，且会被清理', () => {
  const cache = new LyricsCache();
  const key = buildLyricsCacheKey('scope', 's-schema');
  cache.set(key, makeInput('s-schema'));
  cache.get(key)!.schemaVersion = LYRICS_CACHE_SCHEMA_VERSION - 1;
  assert.equal(cache.peek(key), undefined);
  assert.equal(cache.size, 0);
  assert.equal(cache.getStale(key), undefined);

  cache.set(key, makeInput('s-schema'));
  cache.get(key)!.schemaVersion = LYRICS_CACHE_SCHEMA_VERSION - 1;
  assert.equal(cache.getStale(key), undefined);
  assert.equal(cache.size, 0);
});

test('过期旧缓存同样受 LRU 容量约束，避免旧数据无限驻留', () => {
  let now = 0;
  const cache = new LyricsCache({ maxEntries: 2, ttlMs: 100, now: () => now });
  const a = buildLyricsCacheKey('scope', 'a');
  const b = buildLyricsCacheKey('scope', 'b');
  const c = buildLyricsCacheKey('scope', 'c');
  cache.set(a, makeInput('a'));
  cache.set(b, makeInput('b'));
  now = 500;
  assert.equal(cache.get(a), undefined);
  assert.equal(cache.get(b), undefined);
  assert.equal(cache.size, 2);
  cache.set(c, makeInput('c'));
  assert.equal(cache.size, 2);
  assert.deepEqual(cache.keys(), [b, c]);
  assert.equal(cache.getStale(a), undefined);
  assert.ok(cache.getStale(b));
  assert.ok(cache.get(c));
});

test('LRU 容量上限：超出 maxEntries 淘汰最久未使用条目，命中会刷新顺序', () => {
  const cache = new LyricsCache({ maxEntries: 2 });
  const a = buildLyricsCacheKey('scope', 'a');
  const b = buildLyricsCacheKey('scope', 'b');
  const c = buildLyricsCacheKey('scope', 'c');
  cache.set(a, makeInput('a'));
  cache.set(b, makeInput('b'));
  // 访问 a，使其成为最近使用；b 变成最旧
  assert.ok(cache.get(a));
  cache.set(c, makeInput('c'));

  assert.deepEqual(cache.keys(), [a, c]);
  assert.equal(cache.get(b), undefined);
  assert.ok(cache.get(a));
  assert.ok(cache.get(c));
  assert.equal(cache.size, 2);
  assert.equal(cache.stats().evictions, 1);
});

test('字符总量上限：原始文本 + 解析结果总字符超限时淘汰最旧条目', () => {
  const cache = new LyricsCache({ maxEntries: 10, maxTotalChars: 500 });
  const longRaw = `[00:01.00]${'长'.repeat(180)}`;
  const a = buildLyricsCacheKey('scope', 'a');
  const b = buildLyricsCacheKey('scope', 'b');
  const first = cache.set(a, makeInput('a', longRaw, 'x'.repeat(60)));
  assert.ok(first.sizeChars < 500, `单条应小于预算，实际 ${first.sizeChars}`);
  const second = cache.set(b, makeInput('b', longRaw, 'y'.repeat(60)));
  assert.ok(cache.chars <= 500, `总字符应受控，实际 ${cache.chars}`);
  assert.equal(cache.size, 1);
  assert.equal(cache.get(a), undefined);
  assert.ok(cache.get(b));
  assert.equal(second.songId, 'b');
  assert.equal(cache.stats().evictions, 1);
});

test('字符总量上限：单条歌词自身就超出预算时不会驻留缓存', () => {
  const cache = new LyricsCache({ maxEntries: 5, maxTotalChars: 200 });
  const key = buildLyricsCacheKey('scope', 'huge');
  const huge = makeInput('huge', `[00:01.00]${'超'.repeat(500)}`);
  const entry = cache.set(key, huge);
  assert.ok(entry.sizeChars > 200);
  assert.equal(cache.size, 0);
  assert.equal(cache.chars, 0);
  assert.equal(cache.get(key), undefined);
  assert.equal(cache.stats().evictions, 1);
});

test('覆盖写入同一 key 不重复累计字符；schema 版本不匹配的条目会被丢弃', () => {
  const cache = new LyricsCache();
  const key = buildLyricsCacheKey('scope', 'same');
  const first = cache.set(key, makeInput('same'));
  const second = cache.set(key, makeInput('same', '[00:01.00]updated'));
  assert.equal(cache.size, 1);
  assert.equal(cache.chars, second.sizeChars);
  assert.notEqual(first.sizeChars + second.sizeChars, cache.chars);
  assert.equal(cache.get(key)?.raw.lrc?.lyric, '[00:01.00]updated');

  const entry = cache.get(key)!;
  entry.schemaVersion = LYRICS_CACHE_SCHEMA_VERSION - 1;
  assert.equal(cache.peek(key), undefined);
  assert.equal(cache.size, 0);
});

test('delete / clear / resetStats 与默认单例', () => {
  const cache = new LyricsCache({ maxEntries: 3 });
  const a = buildLyricsCacheKey('scope', 'a');
  const b = buildLyricsCacheKey('scope', 'b');
  cache.set(a, makeInput('a'));
  cache.set(b, makeInput('b'));
  assert.equal(cache.delete(a), true);
  assert.equal(cache.delete(a), false);
  assert.equal(cache.size, 1);
  assert.ok(cache.get(b));

  cache.clear();
  assert.equal(cache.size, 0);
  assert.equal(cache.chars, 0);
  // clear 不清空命中统计，resetStats 单独清零
  assert.equal(cache.stats().hits, 1);
  cache.resetStats();
  assert.equal(cache.stats().hits, 0);
  assert.equal(cache.stats().misses, 0);

  // 默认单例：clearLyricsCache 会清空条目与统计
  lyricsCache.set(buildLyricsCacheKey('scope', 'singleton'), makeInput('singleton'));
  assert.ok(lyricsCache.size >= 1);
  clearLyricsCache();
  assert.equal(lyricsCache.size, 0);
  assert.equal(lyricsCache.stats().hits, 0);
  assert.equal(lyricsCache.stats().entries, 0);
});

test('磁盘恢复 hydrate：新鲜 / 过期旧缓存 / schema 不匹配 / 容量约束', () => {
  let now = 1000;
  const source = new LyricsCache({ ttlMs: 500, now: () => now });
  const staleKey = buildLyricsCacheKey('scope', 'stale');
  source.set(staleKey, makeInput('stale'));
  const staleEntry = source.getStoredEntry(staleKey);
  assert.ok(staleEntry);
  now = 1900;
  const freshKey = buildLyricsCacheKey('scope', 'fresh');
  source.set(freshKey, makeInput('fresh'));
  const freshEntry = source.getStoredEntry(freshKey);
  assert.ok(freshEntry);

  // 构造 schema 不匹配与结构损坏的条目
  const wrongSchema = { ...freshEntry, key: buildLyricsCacheKey('scope', 'old-schema'), schemaVersion: LYRICS_CACHE_SCHEMA_VERSION - 1 };
  const malformed = { ...freshEntry, key: buildLyricsCacheKey('scope', 'bad'), parsed: null };

  now = 2000;
  const restored = new LyricsCache({ now: () => now });
  const count = restored.hydrate([staleEntry, freshEntry, wrongSchema as typeof freshEntry, malformed as unknown as typeof freshEntry]);
  assert.equal(count, 2);
  assert.equal(restored.size, 2);
  // 新鲜条目可直接命中
  assert.ok(restored.get(freshKey));
  // 过期条目保留为旧缓存，仅 getStale 返回
  assert.equal(restored.get(staleKey), undefined);
  const stale = restored.getStale(staleKey);
  assert.ok(stale);
  assert.equal(stale.songId, 'stale');
  // 被拒绝的条目不存在
  assert.equal(restored.peek(buildLyricsCacheKey('scope', 'old-schema')), undefined);
  assert.equal(restored.peek(buildLyricsCacheKey('scope', 'bad')), undefined);

  // 恢复时同样遵守容量上限（最久未访问的旧缓存优先淘汰）
  const limited = new LyricsCache({ maxEntries: 1, now: () => now });
  limited.hydrate([staleEntry, freshEntry]);
  assert.equal(limited.size, 1);
  assert.ok(limited.peek(freshKey));
  assert.equal(limited.getStale(staleKey), undefined);
});
