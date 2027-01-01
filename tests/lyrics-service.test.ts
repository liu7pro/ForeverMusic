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

test('多源优先级：按 priority 降序尝试，记录每个源的命中、耗时与未尝试状态', async () => {
  let now = 100;
  const order: string[] = [];
  const providers: LyricsProvider[] = [
    {
      id: 'legacy',
      label: '旧接口',
      priority: 60,
      kind: 'backup',
      fetch: async () => {
        order.push('legacy');
        now += 5;
        return okPayload('[00:01.00]legacy');
      },
    },
    {
      id: 'new',
      label: '新接口',
      priority: 100,
      kind: 'primary',
      fetch: async () => {
        order.push('new');
        now += 7;
        throw new LyricsFetchError('UPSTREAM', 'word lyric not found', false, 404);
      },
    },
    {
      id: 'mirror',
      label: '镜像源',
      priority: 80,
      kind: 'mirror',
      fetch: async () => {
        order.push('mirror');
        now += 4;
        return okPayload('[00:01.00]mirror');
      },
    },
  ];
  const result = await fetchLyrics('s-order', {
    providers,
    retries: 2,
    retryDelayMs: 0,
    now: () => now,
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.providerId, 'mirror');
  assert.equal(result.providerLabel, '镜像源');
  assert.equal(result.degraded, true);
  // 只尝试了高优先级的新接口与镜像源，低优先级旧接口不应被调用
  assert.deepEqual(order, ['new', 'mirror']);
  assert.equal(result.totalMs, 11);
  assert.deepEqual(
    result.attempts.map((a) => [a.providerId, a.providerLabel, a.kind, a.priority, a.attempt, a.ok, a.error?.code]),
    [
      ['new', '新接口', 'primary', 100, 1, false, 'UPSTREAM'],
      ['mirror', '镜像源', 'mirror', 80, 1, true, undefined],
    ],
  );
  assert.deepEqual(
    result.providers.map((p) => [
      p.providerId,
      p.priority,
      p.attempted,
      p.hit,
      p.empty,
      p.attempts,
      p.durationMs,
      p.error?.code,
    ]),
    [
      ['new', 100, true, false, false, 1, 7, 'UPSTREAM'],
      ['mirror', 80, true, true, false, 1, 4, undefined],
      ['legacy', 60, false, false, false, 0, 0, undefined],
    ],
  );
});

test('仅含翻译 / 罗马音的空壳响应会继续降级到备用源', async () => {
  const auxOnly = provider('new', async () => ({
    lrc: { lyric: '' },
    tlyric: { lyric: '[00:01.00]只有翻译' },
    romalrc: { lyric: '[00:01.00]romaji only' },
  }));
  const legacy = provider('legacy', async () => okPayload('[00:01.00]real lyric'));
  const result = await fetchLyrics('s-aux-only', { providers: [auxOnly, legacy], retries: 1, retryDelayMs: 0 });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.providerId, 'legacy');
  assert.equal(result.degraded, true);
  assert.equal(result.attempts.length, 2);
  assert.equal(result.attempts[0].empty, true);
  assert.equal(result.attempts[0].ok, true);
  assert.equal(result.providers[0].empty, true);
  assert.equal(result.providers[0].hit, false);
  assert.equal(result.providers[1].hit, true);
  assert.equal(result.attempts[1].providerId, 'legacy');
});

test('业务码 404 视为不可重试失败并降级；业务码 5xx 触发重试', async () => {
  let primary404Calls = 0;
  const primary404 = provider('new', async () => {
    primary404Calls += 1;
    return { code: 404, msg: '歌词不存在', lrc: { lyric: '' } };
  });
  const legacy = provider('legacy', async () => okPayload('[00:01.00]fallback'));
  const result404 = await fetchLyrics('s-code-404', {
    providers: [primary404, legacy],
    retries: 2,
    retryDelayMs: 0,
  });
  assert.equal(result404.ok, true);
  if (!result404.ok) return;
  assert.equal(primary404Calls, 1);
  assert.equal(result404.providerId, 'legacy');
  assert.equal(result404.attempts.length, 2);
  assert.equal(result404.attempts[0].error?.code, 'UPSTREAM');
  assert.ok(result404.attempts[0].error?.message.includes('歌词不存在'));
  assert.ok(result404.attempts[0].error?.message.includes('404'));

  let primary503Calls = 0;
  const primary503 = provider('new', async () => {
    primary503Calls += 1;
    return { code: 503, msg: '上游繁忙' };
  });
  const result503 = await fetchLyrics('s-code-503', {
    providers: [primary503, legacy],
    retries: 1,
    retryDelayMs: 0,
  });
  assert.equal(result503.ok, true);
  if (!result503.ok) return;
  assert.equal(primary503Calls, 2);
  assert.equal(result503.attempts.length, 3);
  assert.deepEqual(result503.attempts.map((a) => a.error?.code), ['UPSTREAM', 'UPSTREAM', undefined]);
  assert.equal(result503.providers[0].attempts, 2);
  assert.equal(result503.providers[0].durationMs, result503.attempts[0].durationMs + result503.attempts[1].durationMs);
  assert.equal(result503.providers[1].hit, true);
  assert.equal(result503.providers[1].attempted, true);
});

test('单源 timeoutMs 覆盖全局超时；超时后降级成功并保留 TIMEOUT 诊断', async () => {
  const slowPrimary: LyricsProvider = {
    id: 'slow',
    label: '慢主源',
    priority: 100,
    timeoutMs: 25,
    fetch: () => new Promise<RawLyricPayload>(() => {}),
  };
  const legacy = provider('legacy', async () => okPayload('[00:01.00]backup'));
  const started = Date.now();
  const result = await fetchLyrics('s-provider-timeout', {
    providers: [slowPrimary, legacy],
    retries: 0,
    timeoutMs: 10_000,
    retryDelayMs: 0,
  });
  const wallMs = Date.now() - started;
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.ok(wallMs < 2_000, `应使用单源 timeoutMs=25 而不是全局 10000ms，实际 ${wallMs}ms`);
  assert.equal(result.providerId, 'legacy');
  assert.equal(result.degraded, true);
  assert.equal(result.attempts[0].error?.code, 'TIMEOUT');
  assert.equal(result.attempts[0].timedOut, true);
  assert.equal(result.providers[0].error?.timedOut, true);
});

test('总预算 totalTimeoutMs：超时后不再尝试后续源并返回 TIMEOUT', async () => {
  let now = 1_000;
  let legacyCalls = 0;
  const slowFailure = provider('new', async () => {
    now += 120;
    throw new LyricsFetchError('NETWORK', 'slow network', true);
  });
  const legacy = provider('legacy', async () => {
    legacyCalls += 1;
    return okPayload();
  });
  const result = await fetchLyrics('s-budget', {
    providers: [slowFailure, legacy],
    retries: 0,
    totalTimeoutMs: 50,
    retryDelayMs: 0,
    now: () => now,
  });
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(legacyCalls, 0);
  assert.equal(result.error.code, 'TIMEOUT');
  assert.ok(result.error.message.includes('总耗时超过 50 ms'));
  assert.equal(result.attempts.length, 1);
  assert.equal(result.providers[0].attempted, true);
  assert.equal(result.providers[1].attempted, false);
  assert.equal(result.totalMs, 120);
});

test('pureMusic 标记兼容数字 / 字符串形态，视为有效响应不再降级', async () => {
  let legacyCalls = 0;
  const primary = provider('new', async () => ({ pureMusic: 1 as unknown as boolean, lrc: { lyric: '' } }));
  const legacy = provider('legacy', async () => {
    legacyCalls += 1;
    return okPayload();
  });
  const result = await fetchLyrics('s-pure-flag', { providers: [primary, legacy], retries: 0 });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.providerId, 'new');
  assert.equal(result.degraded, false);
  assert.equal(legacyCalls, 0);
  assert.equal(result.providers.length, 2);
  assert.equal(result.providers[1].attempted, false);
});
