import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fetchLyrics,
  LyricsFetchError,
  type LyricsProvider,
  type RawLyricPayload,
} from '../src/shared/lyrics';

const okPayload = (text = '[00:01.00]hello'): RawLyricPayload => ({ lrc: { lyric: text } });

function provider(id: string, impl: LyricsProvider['fetch']): LyricsProvider {
  return { id, label: id.toUpperCase(), fetch: impl };
}

test('主数据源成功：无降级、单次请求', async () => {
  const primary = provider('new', async () => okPayload('[00:01.00]with words'));
  const legacy = provider('legacy', async () => okPayload());
  const result = await fetchLyrics('s-1', { providers: [primary, legacy], retryDelayMs: 0 });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.providerId, 'new');
  assert.equal(result.degraded, false);
  assert.equal(result.attempts.length, 1);
  assert.equal(result.attempts[0].ok, true);
});

test('可重试错误：指数退避后重试成功', async () => {
  let calls = 0;
  const delays: number[] = [];
  const primary = provider('new', async () => {
    calls += 1;
    if (calls < 3) throw new Error(`network flake #${calls}`);
    return okPayload();
  });
  const result = await fetchLyrics('s-1', {
    providers: [primary],
    retries: 2,
    retryDelayMs: 25,
    sleep: async (ms) => {
      delays.push(ms);
    },
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.attempts.length, 3);
  assert.deepEqual(delays, [25, 50]);
  assert.equal(result.degraded, false);
});

test('不可重试错误（404）：主源不重试，立即降级到旧接口', async () => {
  let primaryCalls = 0;
  let legacyCalls = 0;
  const primary = provider('new', async () => {
    primaryCalls += 1;
    throw new LyricsFetchError('UPSTREAM', 'word lyric not found', false, 404);
  });
  const legacy = provider('legacy', async () => {
    legacyCalls += 1;
    return okPayload('[00:02.00]legacy line');
  });
  const result = await fetchLyrics('s-2', {
    providers: [primary, legacy],
    retries: 3,
    retryDelayMs: 0,
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(primaryCalls, 1);
  assert.equal(legacyCalls, 1);
  assert.equal(result.degraded, true);
  assert.equal(result.providerId, 'legacy');
  assert.equal(result.attempts.length, 2);
  assert.equal(result.attempts[0].error?.code, 'UPSTREAM');
  assert.equal(result.attempts[1].providerId, 'legacy');
});

test('主源重试耗尽后降级，且保留完整尝试日志', async () => {
  let nowValue = 1000;
  const sleepCalls: number[] = [];
  const primary = provider('new', async () => {
    nowValue += 10;
    throw new Error('upstream exploded');
  });
  const legacy = provider('legacy', async () => {
    nowValue += 5;
    return okPayload();
  });
  const result = await fetchLyrics('s-3', {
    providers: [primary, legacy],
    retries: 1,
    retryDelayMs: 10,
    sleep: async (ms) => {
      sleepCalls.push(ms);
    },
    now: () => nowValue,
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.degraded, true);
  assert.equal(result.attempts.length, 3);
  assert.deepEqual(
    result.attempts.map((a) => [a.providerId, a.attempt, a.ok, a.error?.code]),
    [
      ['new', 1, false, 'UPSTREAM'],
      ['new', 2, false, 'UPSTREAM'],
      ['legacy', 1, true, undefined],
    ],
  );
  assert.deepEqual(sleepCalls, [10]);
  assert.equal(result.totalMs, 25);
  assert.equal(result.attempts[0].durationMs, 10);
});

test('超时：不响应 signal 的请求也会被拒绝并归类为 TIMEOUT', async () => {
  const primary = provider('new', () => new Promise<RawLyricPayload>(() => {}));
  const result = await fetchLyrics('s-4', {
    providers: [primary],
    retries: 0,
    timeoutMs: 25,
  });
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.error.code, 'TIMEOUT');
  assert.equal(result.attempts.length, 1);
  assert.equal(result.attempts[0].error?.code, 'TIMEOUT');
  assert.ok(result.totalMs >= 15);
});

test('超时后重试成功', async () => {
  let calls = 0;
  const primary = provider('new', (_songId, signal) => {
    calls += 1;
    if (calls === 1) {
      return new Promise<RawLyricPayload>((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
      });
    }
    return Promise.resolve(okPayload());
  });
  const result = await fetchLyrics('s-5', {
    providers: [primary],
    retries: 1,
    timeoutMs: 25,
    retryDelayMs: 0,
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.attempts.map((a) => a.error?.code), ['TIMEOUT', undefined]);
  assert.equal(result.providerId, 'new');
});

test('外部取消：请求中取消会立刻结束，不再降级', async () => {
  const controller = new AbortController();
  let legacyCalls = 0;
  const primary = provider('new', (_songId, signal) => {
    return new Promise<RawLyricPayload>((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
    });
  });
  const legacy = provider('legacy', async () => {
    legacyCalls += 1;
    return okPayload();
  });
  const pending = fetchLyrics('s-6', {
    providers: [primary, legacy],
    retries: 2,
    retryDelayMs: 0,
    signal: controller.signal,
  });
  setTimeout(() => controller.abort(), 10);
  const result = await pending;
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.error.code, 'ABORTED');
  assert.equal(legacyCalls, 0);
  assert.equal(result.attempts.length, 1);
});

test('外部取消：重试等待期间取消也立即终止', async () => {
  const controller = new AbortController();
  let calls = 0;
  const primary = provider('new', async () => {
    calls += 1;
    throw new Error('retryable');
  });
  const result = await fetchLyrics('s-7', {
    providers: [primary],
    retries: 3,
    retryDelayMs: 500,
    signal: controller.signal,
    sleep: async () => {
      controller.abort();
      throw Object.assign(new Error('Aborted'), { name: 'AbortError' });
    },
  });
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.error.code, 'ABORTED');
  assert.equal(calls, 1);
});

test('已取消的信号：直接失败，不发起任何请求', async () => {
  const controller = new AbortController();
  controller.abort();
  let calls = 0;
  const primary = provider('new', async () => {
    calls += 1;
    return okPayload();
  });
  const result = await fetchLyrics('s-8', { providers: [primary], signal: controller.signal });
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.error.code, 'ABORTED');
  assert.equal(calls, 0);
  assert.equal(result.attempts.length, 0);
});

test('全部数据源失败：返回最后一次错误与总尝试次数', async () => {
  const primary = provider('new', async () => {
    throw new LyricsFetchError('NETWORK', 'dns failed', true);
  });
  const legacy = provider('legacy', async () => {
    throw new LanguageError('legacy 503');
  });
  const result = await fetchLyrics('s-9', {
    providers: [primary, legacy],
    retries: 1,
    retryDelayMs: 0,
  });
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.attempts.length, 4);
  assert.equal(result.error.message, 'legacy 503');
  assert.equal(result.error.code, 'UPSTREAM');
});

class LanguageError extends Error {}

test('空壳响应：主源为空时继续降级；全部为空则作为“无歌词”成功返回', async () => {
  const emptyPrimary = provider('new', async () => ({ lrc: { lyric: '' } }));
  const legacy = provider('legacy', async () => okPayload('[00:01.00]found in legacy'));
  const degraded = await fetchLyrics('s-10', {
    providers: [emptyPrimary, legacy],
    retries: 2,
    retryDelayMs: 0,
  });
  assert.equal(degraded.ok, true);
  if (!degraded.ok) return;
  assert.equal(degraded.degraded, true);
  assert.equal(degraded.providerId, 'legacy');
  assert.equal(degraded.attempts[0].empty, true);
  assert.equal(degraded.attempts.length, 2);

  const allEmpty = await fetchLyrics('s-11', {
    providers: [emptyPrimary, provider('legacy', async () => ({}))],
    retries: 1,
    retryDelayMs: 0,
  });
  assert.equal(allEmpty.ok, true);
  if (!allEmpty.ok) return;
  assert.equal(allEmpty.payload.lrc?.lyric, '');
  assert.equal(allEmpty.payload.pureMusic, undefined);
});

test('纯音乐与明确无歌词属于有效响应，不触发降级', async () => {
  let legacyCalls = 0;
  const primary = provider('new', async () => ({ pureMusic: true, lrc: { lyric: '' } }));
  const legacy = provider('legacy', async () => {
    legacyCalls += 1;
    return okPayload();
  });
  const result = await fetchLyrics('s-12', { providers: [primary, legacy] });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.degraded, false);
  assert.equal(result.payload.pureMusic, true);
  assert.equal(legacyCalls, 0);
});

test('没有可用数据源', async () => {
  const result = await fetchLyrics('s-13', { providers: [] });
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.error.code, 'UNKNOWN');
});
