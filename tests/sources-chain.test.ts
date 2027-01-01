import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveSourceChain,
  sortByPriority,
  SourceChainError,
  type SourceCandidate,
} from '../src/shared/sources/chain';

test('sortByPriority：priority 越大越靠前，同优先级保持声明顺序', () => {
  const items = [
    { id: 'a', priority: 10 },
    { id: 'b' },
    { id: 'c', priority: 10 },
    { id: 'd', priority: 50 },
    { id: 'e', priority: -5 },
  ];
  assert.deepEqual(
    sortByPriority(items).map((item) => item.id),
    ['d', 'a', 'c', 'b', 'e'],
  );
  // 不修改入参
  assert.deepEqual(
    items.map((item) => item.id),
    ['a', 'b', 'c', 'd', 'e'],
  );
});

test('按优先级解析：高优先级命中后不再尝试低优先级，并记录逐源报告', async () => {
  let now = 1_000;
  const calls: string[] = [];
  const candidates: SourceCandidate<string>[] = [
    {
      id: 'low',
      label: 'LOW',
      priority: 10,
      load: async () => {
        calls.push('low');
        now += 5;
        throw new Error('low down');
      },
    },
    {
      id: 'high',
      label: 'HIGH',
      priority: 100,
      load: async () => {
        calls.push('high');
        now += 3;
        return 'https://cdn.example/high.mp3';
      },
    },
    {
      id: 'mid',
      label: 'MID',
      priority: 50,
      load: async () => {
        calls.push('mid');
        now += 4;
        return 'https://cdn.example/mid.mp3';
      },
    },
  ];
  const result = await resolveSourceChain(candidates, { retries: 0, now: () => now });
  assert.equal(result.ok, true);
  assert.equal(result.value, 'https://cdn.example/high.mp3');
  assert.equal(result.sourceId, 'high');
  assert.equal(result.degraded, false);
  assert.deepEqual(calls, ['high']);
  assert.equal(result.attempts.length, 1);
  assert.equal(result.attempts[0].durationMs, 3);
  assert.deepEqual(
    result.sources.map((source) => [source.sourceId, source.attempted, source.hit, source.attempts, source.durationMs]),
    [
      ['high', true, true, 1, 3],
      ['mid', false, false, 0, 0],
      ['low', false, false, 0, 0],
    ],
  );
  assert.equal(result.totalMs, 3);
});

test('主源可重试失败：指数退避重试耗尽后降级到备用源，记录每次尝试与累计耗时', async () => {
  let now = 0;
  const delays: number[] = [];
  const calls: string[] = [];
  const result = await resolveSourceChain(
    [
      {
        id: 'primary',
        label: '主音源',
        priority: 100,
        kind: 'primary',
        load: async () => {
          calls.push('primary');
          now += 10;
          throw new Error('socket hang up');
        },
      },
      {
        id: 'backup',
        label: '备用音源',
        priority: 50,
        kind: 'backup',
        load: async () => {
          calls.push('backup');
          now += 7;
          return 'backup-url';
        },
      },
    ],
    {
      retries: 1,
      retryDelayMs: 25,
      now: () => now,
      sleep: async (ms) => {
        delays.push(ms);
      },
    },
  );
  assert.equal(result.ok, true);
  assert.equal(result.value, 'backup-url');
  assert.equal(result.sourceId, 'backup');
  assert.equal(result.degraded, true);
  assert.deepEqual(delays, [25]);
  assert.deepEqual(
    result.attempts.map((attempt) => [attempt.sourceId, attempt.attempt, attempt.ok, attempt.error?.code]),
    [
      ['primary', 1, false, 'UPSTREAM'],
      ['primary', 2, false, 'UPSTREAM'],
      ['backup', 1, true, undefined],
    ],
  );
  assert.equal(result.sources[0].attempted, true);
  assert.equal(result.sources[0].hit, false);
  assert.equal(result.sources[0].attempts, 2);
  assert.equal(result.sources[0].durationMs, 20);
  assert.ok(result.sources[0].error);
  assert.equal(result.sources[1].hit, true);
  assert.equal(result.sources[1].durationMs, 7);
  assert.equal(result.totalMs, 27);
  assert.deepEqual(calls, ['primary', 'primary', 'backup']);
});

test('不可重试错误（404）不会重试，立刻切换到备用源', async () => {
  let primaryCalls = 0;
  let now = 0;
  const result = await resolveSourceChain(
    [
      {
        id: 'primary',
        label: '主音源',
        priority: 100,
        load: async () => {
          primaryCalls += 1;
          now += 2;
          throw Object.assign(new Error('not found'), { status: 404 });
        },
      },
      {
        id: 'backup',
        label: '备用音源',
        priority: 50,
        load: async () => {
          now += 3;
          return 'ok';
        },
      },
    ],
    { retries: 3, retryDelayMs: 100, now: () => now },
  );
  assert.equal(result.ok, true);
  assert.equal(primaryCalls, 1);
  assert.equal(result.attempts.length, 2);
  assert.equal(result.attempts[0].error?.code, 'UPSTREAM');
  assert.equal(result.sources[0].attempts, 1);
});

test('空结果（isUsable=false）不重试并继续降级；全部为空时返回 EMPTY 失败', async () => {
  const primaryEmpty = await resolveSourceChain(
    [
      {
        id: 'primary',
        label: '主音源',
        priority: 100,
        load: async () => '',
        isUsable: (value) => value.length > 0,
      },
      {
        id: 'backup',
        label: '备用音源',
        priority: 50,
        load: async () => 'backup-url',
      },
    ],
    { retries: 2, retryDelayMs: 0 },
  );
  assert.equal(primaryEmpty.ok, true);
  assert.equal(primaryEmpty.value, 'backup-url');
  assert.equal(primaryEmpty.degraded, true);
  assert.equal(primaryEmpty.attempts.length, 2);
  assert.equal(primaryEmpty.attempts[0].empty, true);
  assert.equal(primaryEmpty.sources[0].empty, true);
  assert.equal(primaryEmpty.sources[0].error?.code, 'EMPTY');
  assert.equal(primaryEmpty.sources[0].attempts, 1);

  let now = 0;
  const allEmpty = await resolveSourceChain(
    [
      {
        id: 'a',
        label: 'A',
        priority: 100,
        load: async () => {
          now += 2;
          return null;
        },
      },
      {
        id: 'b',
        label: 'B',
        priority: 50,
        load: async () => {
          now += 3;
          return undefined;
        },
      },
    ],
    { retries: 0, now: () => now },
  );
  assert.equal(allEmpty.ok, false);
  assert.equal(allEmpty.error?.code, 'EMPTY');
  assert.equal(allEmpty.attempts.length, 2);
  assert.equal(allEmpty.attempts.every((attempt) => attempt.empty === true), true);
  assert.equal(allEmpty.sources.every((source) => source.empty && !source.hit), true);
  assert.equal(allEmpty.totalMs, 5);
});

test('超时：不响应 signal 的请求也会被拒绝；超时后继续降级', async () => {
  let backupCalls = 0;
  const result = await resolveSourceChain(
    [
      {
        id: 'primary',
        label: '慢音源',
        priority: 100,
        timeoutMs: 25,
        load: () => new Promise<string>(() => {}),
      },
      {
        id: 'backup',
        label: '备用音源',
        priority: 50,
        load: async () => {
          backupCalls += 1;
          return 'backup-url';
        },
      },
    ],
    { retries: 0, timeoutMs: 1_000 },
  );
  assert.equal(result.ok, true);
  assert.equal(backupCalls, 1);
  assert.equal(result.degraded, true);
  assert.equal(result.attempts[0].error?.code, 'TIMEOUT');
  assert.equal(result.attempts[1].sourceId, 'backup');
  assert.ok(result.sources[0].durationMs >= 10);
});

test('总预算 totalTimeoutMs：预算耗尽后不再尝试后续源，返回 TIMEOUT', async () => {
  let now = 0;
  let secondCalls = 0;
  const result = await resolveSourceChain(
    [
      {
        id: 'primary',
        label: '主源',
        priority: 100,
        load: async () => {
          now += 120;
          throw new SourceChainError('UPSTREAM', 'boom', true);
        },
      },
      {
        id: 'backup',
        label: '备用源',
        priority: 50,
        load: async () => {
          secondCalls += 1;
          return 'late';
        },
      },
    ],
    { retries: 0, totalTimeoutMs: 50, now: () => now },
  );
  assert.equal(result.ok, false);
  assert.equal(secondCalls, 0);
  assert.equal(result.error?.code, 'TIMEOUT');
  assert.ok(result.error?.message.includes('总耗时超过 50 ms'));
  assert.equal(result.attempts.length, 1);
  assert.equal(result.attempts[0].sourceId, 'primary');
  assert.equal(result.sources[1].attempted, false);
  assert.equal(result.totalMs, 120);
});

test('外部取消：立即停止，不重试也不降级；已取消信号不发起任何请求', async () => {
  const controller = new AbortController();
  let backups = 0;
  const pending = resolveSourceChain(
    [
      {
        id: 'primary',
        label: '主源',
        priority: 100,
        load: (_signal) => new Promise<string>(() => {}),
      },
      {
        id: 'backup',
        label: '备用源',
        priority: 50,
        load: async () => {
          backups += 1;
          return 'backup';
        },
      },
    ],
    { retries: 3, retryDelayMs: 0, signal: controller.signal, timeoutMs: 5_000 },
  );
  setTimeout(() => controller.abort(), 10);
  const result = await pending;
  assert.equal(result.ok, false);
  assert.equal(result.error?.code, 'ABORTED');
  assert.equal(backups, 0);
  assert.equal(result.attempts.length, 1);

  const alreadyAborted = new AbortController();
  alreadyAborted.abort();
  let calls = 0;
  const immediate = await resolveSourceChain(
    [
      {
        id: 'primary',
        label: '主源',
        priority: 100,
        load: async () => {
          calls += 1;
          return 'x';
        },
      },
    ],
    { signal: alreadyAborted.signal },
  );
  assert.equal(immediate.ok, false);
  assert.equal(immediate.error?.code, 'ABORTED');
  assert.equal(calls, 0);
  assert.equal(immediate.attempts.length, 0);
});

test('单个源覆盖 retries；空候选列表与向下穿透的 manualRetry 上下文', async () => {
  let calls = 0;
  const contexts: Array<{ attempt: number; sourceIndex: number; manualRetry: boolean }> = [];
  const result = await resolveSourceChain(
    [
      {
        id: 'custom',
        label: '自定义源',
        retries: 2,
        load: async (_signal, context) => {
          calls += 1;
          contexts.push(context);
          if (calls < 3) throw new TypeError('fetch failed');
          return 'ok';
        },
      },
    ],
    { retries: 0, manualRetry: true },
  );
  assert.equal(result.ok, true);
  assert.equal(calls, 3);
  assert.deepEqual(contexts, [
    { attempt: 1, sourceIndex: 0, manualRetry: true },
    { attempt: 2, sourceIndex: 0, manualRetry: true },
    { attempt: 3, sourceIndex: 0, manualRetry: true },
  ]);
  assert.equal(result.attempts[0].error?.code, 'NETWORK');

  const empty = await resolveSourceChain([], {});
  assert.equal(empty.ok, false);
  assert.equal(empty.error?.code, 'UNKNOWN');
  assert.equal(empty.sources.length, 0);
});
