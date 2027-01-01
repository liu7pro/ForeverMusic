import test from 'node:test';
import assert from 'node:assert/strict';
import { LyricsFetchError } from '../src/shared/lyrics';
import { MockMusicAdapter } from '../src/renderer/src/data/mock/mockAdapter';
import { NeteaseSourceProvider } from '../src/renderer/src/data/providers/neteaseProvider';
import { createSimulatedProviders, SimulatedPlatformProvider } from '../src/renderer/src/data/providers/simulated';
import { ProviderRegistry } from '../src/renderer/src/data/providers/registry';
import {
  MultiSourceAdapter,
  createBuiltinProviders,
  createMultiSourceAdapter,
} from '../src/renderer/src/data/providers/multiAdapter';
import type {
  MusicSourceProvider,
  SourceProbeResult,
  SourceStreamOptions,
  SourceStreamResult,
} from '../src/renderer/src/data/providers/types';
import type { SearchResult, Song } from '../src/renderer/src/data/types';
import type { LyricsProvider } from '../src/shared/lyrics';

interface BridgeCall {
  base: string;
  path: string;
}

function installBridge(handler: (path: string) => unknown): { calls: BridgeCall[]; restore: () => void } {
  const g = globalThis as { window?: unknown };
  const previous = g.window;
  const calls: BridgeCall[] = [];
  g.window = {
    localStorage: {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
    },
    foreverMusic: {
      net: {
        fetchJson: (payload: BridgeCall) => {
          calls.push(payload);
          return Promise.resolve(handler(payload.path));
        },
      },
    },
  };
  return {
    calls,
    restore: () => {
      if (previous === undefined) delete g.window;
      else g.window = previous;
    },
  };
}

const ok = (data: unknown) => ({ ok: true, status: 200, data });

function makeStubSong(id: string, name = `歌曲 ${id}`): Song {
  return {
    id,
    name,
    artists: [{ id: 'ar-1', name: '测试歌手' }],
    album: { id: 'al-1', name: '测试专辑', cover: '' },
    duration: 120_000,
    cover: '',
    tags: ['民谣'],
    popularity: 1,
  };
}

function createStubProvider(overrides: Partial<MusicSourceProvider> & { id: string }): MusicSourceProvider {
  return {
    platform: 'mock',
    label: `测试源 ${overrides.id}`,
    priority: 10,
    simulated: false,
    capabilities: {
      search: true,
      songDetail: true,
      playlist: true,
      home: false,
      stream: true,
      lyrics: true,
      auth: false,
    },
    qualityMap: { lq: 'lq', sq: 'sq', hq: 'hq', lossless: 'lossless', 'hi-res': 'hires' },
    qualityNote: '测试音质映射',
    canResolveId: () => true,
    probe: async (): Promise<SourceProbeResult> => ({
      providerId: overrides.id,
      platform: 'mock',
      label: `测试源 ${overrides.id}`,
      ok: true,
      simulated: false,
      status: 'available',
      latencyMs: 1,
      checkedAt: Date.now(),
    }),
    search: async (query): Promise<SearchResult> => ({ query, songs: [], playlists: [], artists: [] }),
    getSong: async () => null,
    getSongs: async (ids) => ids.map((id) => makeStubSong(id)),
    getStreamUrl: async (): Promise<SourceStreamResult> => ({
      url: `https://example.test/${overrides.id}.mp3`,
      quality: 'hq',
      isTrial: false,
      providerId: overrides.id,
      platform: 'mock',
    }),
    getLyricProviders: (): LyricsProvider[] => [],
    ...overrides,
    id: overrides.id,
  };
}

test('模拟第三方 provider：结构完整、显式 simulated 标注、零真实网络请求', async () => {
  const [qq, kugou] = createSimulatedProviders();
  assert.equal(qq.platform, 'qq');
  assert.equal(qq.simulated, true);
  assert.equal(kugou.platform, 'kugou');
  assert.equal(kugou.simulated, true);
  assert.ok(qq.qualityNote.includes('模拟'));
  assert.ok(Object.values(qq.qualityMap).every((value) => value.startsWith('simulated-')));
  assert.equal(qq.capabilities.auth, false);
  assert.equal(qq.capabilities.search && qq.capabilities.stream && qq.capabilities.lyrics, true);

  const probe = await qq.probe();
  assert.equal(probe.ok, true);
  assert.equal(probe.simulated, true);
  assert.equal(probe.status, 'simulated');
  assert.ok(probe.message?.includes('模拟'));

  // 不注入任何网络桥也可搜索（纯本地模拟数据，不编造 QQ 接口路径）
  const search = await qq.search('晚风');
  assert.ok(search.songs.length > 0);
  assert.ok(search.songs.every((song) => song.id.startsWith('qq-') && song.simulated === true));
  assert.ok(search.songs.every((song) => song.source === 'qq' && song.sourceLabel?.includes('模拟')));
  assert.ok(qq.canResolveId(search.songs[0].id));
  assert.equal(qq.canResolveId('s-001'), false);
  assert.equal(qq.canResolveId('kugou-s-001'), false);

  const song = await qq.getSong(search.songs[0].id);
  assert.ok(song);
  assert.equal(song.id, search.songs[0].id);
  assert.equal(song.simulated, true);
  const songs = await qq.getSongs([search.songs[0].id, 's-001']);
  assert.equal(songs.length, 1);

  const stream = await qq.getStreamUrl(search.songs[0].id, { quality: 'lossless' });
  assert.equal(stream.providerId, 'qq-sim');
  assert.equal(stream.platform, 'qq');
  assert.equal(stream.simulated, true);
  assert.equal(stream.quality, 'lossless');
  assert.equal(stream.isTrial, false);
  assert.ok(stream.url.includes('audio/'));
  assert.equal(stream.meta?.qualityLevel, 'simulated-lossless');
  await assert.rejects(() => qq.getStreamUrl('s-001'), /不包含歌曲/);

  const providers = qq.getLyricProviders('qq-s-001');
  assert.equal(providers.length, 2);
  assert.ok(providers.every((provider) => provider.kind === 'simulated'));
  assert.ok(providers.every((provider) => provider.id.startsWith('qq-')));
  assert.equal(qq.getLyricProviders('kugou-s-001').length, 0);

  // 非本平台歌曲的歌词请求立即返回不可重试 404，不等待底层超时
  const startedAt = Date.now();
  await assert.rejects(
    () => providers[0].fetch('s-001', new AbortController().signal),
    (error: unknown) => error instanceof LyricsFetchError && error.status === 404 && error.retryable === false,
  );
  assert.ok(Date.now() - startedAt < 120, '前缀不匹配应立即拒绝，不应触发模拟源等待');

  // 命中前缀的歌词请求走内置演示歌词，并返回完整 payload
  const lyricPayload = await providers[0].fetch('qq-s-001', new AbortController().signal);
  const lyricText = lyricPayload.lrc?.lyric ?? lyricPayload.yrc?.lyric ?? '';
  assert.ok(lyricText.length > 0);

  const playlist = await qq.getPlaylist('qq-pl-folk');
  assert.ok(playlist);
  assert.ok(playlist.id === 'qq-pl-folk' && playlist.songIds.every((id) => id.startsWith('qq-')));
});

test('ProviderRegistry：优先级排序、探测超时/异常结构化、可用性结果不抛出', async () => {
  const registry = new ProviderRegistry();
  const healthy = createStubProvider({
    id: 'healthy',
    priority: 80,
    probe: async () => ({
      providerId: 'healthy',
      platform: 'mock',
      label: '健康源',
      ok: true,
      simulated: false,
      status: 'available',
      latencyMs: 4,
      checkedAt: Date.now(),
    }),
  });
  const failing = createStubProvider({
    id: 'failing',
    priority: 120,
    probe: async () => {
      throw new Error('连接被拒绝');
    },
  });
  const hanging = createStubProvider({
    id: 'hanging',
    priority: 60,
    probe: () => new Promise<SourceProbeResult>(() => {}),
  });
  registry.register(healthy);
  registry.register(failing);
  registry.register(hanging);
  assert.deepEqual(registry.list().map((provider) => provider.id), ['failing', 'healthy', 'hanging']);
  assert.equal(registry.unregister('failing'), true);
  assert.equal(registry.unregister('failing'), false);
  registry.register(failing);

  const summary = await registry.probeAll({ timeoutMs: 25 });
  assert.equal(summary.results.length, 3);
  assert.equal(summary.results[0].providerId, 'failing');
  assert.equal(summary.results[0].ok, false);
  assert.equal(summary.results[0].status, 'unavailable');
  assert.ok(summary.results[0].message?.includes('连接被拒绝'));
  assert.equal(summary.results[1].providerId, 'healthy');
  assert.equal(summary.results[1].ok, true);
  assert.equal(summary.results[2].providerId, 'hanging');
  assert.equal(summary.results[2].ok, false);
  assert.ok(summary.results[2].message?.includes('超时'));
  assert.ok(summary.totalMs >= 0);
});

test('ProviderRegistry.resolveStream：按优先级依次降级并输出逐源报告', async () => {
  const registry = new ProviderRegistry();
  const first = createStubProvider({
    id: 'first',
    priority: 100,
    label: '主源',
    getStreamUrl: async (): Promise<SourceStreamResult> => {
      throw new Error('主源 503');
    },
  });
  const second = createStubProvider({
    id: 'second',
    priority: 50,
    label: '备用源',
    getStreamUrl: async (songId: string, options?: SourceStreamOptions): Promise<SourceStreamResult> => ({
      url: `https://backup.test/${songId}-${options?.quality ?? 'hq'}.flac`,
      quality: 'lossless',
      isTrial: false,
      providerId: 'second',
      platform: 'mock',
    }),
  });
  const skipped = createStubProvider({
    id: 'skipped',
    priority: 90,
    canResolveId: () => false,
  });
  registry.register(first);
  registry.register(second);
  registry.register(skipped);

  const resolution = await registry.resolveStream('song-1', { quality: 'lossless' });
  assert.equal(resolution.result.url, 'https://backup.test/song-1-lossless.flac');
  assert.equal(resolution.result.providerId, 'second');
  assert.equal(resolution.attempts.length, 2);
  assert.deepEqual(
    resolution.attempts.map((attempt) => [attempt.providerId, attempt.ok]),
    [
      ['first', false],
      ['second', true],
    ],
  );
  assert.equal(resolution.report.ok, true);
  assert.equal(resolution.report.value, resolution.result.url);
  assert.equal(resolution.report.sourceId, 'second');
  assert.equal(resolution.report.degraded, true);
  assert.deepEqual(
    resolution.report.sources.map((source) => [source.sourceId, source.attempted, source.hit]),
    [
      ['first', true, false],
      ['skipped', false, false],
      ['second', true, true],
    ],
  );
  assert.ok(resolution.attempts[0].error?.includes('主源 503'));

  // 没有任何 provider 能处理该歌曲时，抛错同时携带逐源报告
  const emptyRegistry = new ProviderRegistry();
  emptyRegistry.register(createStubProvider({ id: 'none', canResolveId: () => false }));
  await assert.rejects(
    () => emptyRegistry.resolveStream('unknown'),
    (error: unknown) => {
      const report = (error as { providerReport?: { ok: boolean; error?: { message: string } } }).providerReport;
      assert.ok(report);
      assert.equal(report.ok, false);
      assert.ok(report.error?.message.includes('没有可处理'));
      return true;
    },
  );
});

test('NeteaseSourceProvider：真实源适配到 provider 契约，返回来源标注、音质映射与报告', async () => {
  const bridge = installBridge((path) => {
    if (path.startsWith('/cloudsearch?')) {
      const query = new URLSearchParams(path.split('?')[1]);
      if (query.get('type') === '1') {
        return ok({
          code: 200,
          result: {
            songs: [
              {
                id: 1001,
                name: '真实源歌曲',
                ar: [{ id: 1, name: '歌手' }],
                al: { id: 2, name: '专辑', picUrl: 'http://p1.music.126.net/c.jpg' },
                dt: 180_000,
              },
            ],
            songCount: 1,
          },
        });
      }
      return ok({ code: 200, result: { artists: [], playlists: [] } });
    }
    if (path.startsWith('/song/detail?')) {
      return ok({
        songs: [
          {
            id: 1001,
            name: '真实源歌曲',
            ar: [{ id: 1, name: '歌手' }],
            al: { id: 2, name: '专辑' },
            dt: 180_000,
          },
        ],
      });
    }
    if (path.startsWith('/song/url/v1?')) {
      return ok({ code: 200, data: [{ url: 'http://m7.music.126.net/a.mp3', expi: 60 }] });
    }
    if (path.startsWith('/personalized?limit=1')) {
      return ok({ result: [{ id: 9, name: '每日推荐', trackIds: [{ id: 1001 }] }] });
    }
    return { ok: false, status: 404, error: 'not found' };
  });
  try {
    const provider = new NeteaseSourceProvider('http://127.0.0.1:3000');
    assert.equal(provider.simulated, false);
    assert.equal(provider.qualityMap.hq, 'exhigh');
    assert.equal(provider.priority, 100);
    assert.equal(provider.canResolveId('1001'), true);
    assert.equal(provider.canResolveId('qq-s-001'), false);

    const probe = await provider.probe();
    assert.equal(probe.ok, true);
    assert.equal(probe.status, 'available');
    assert.equal(probe.simulated, false);
    assert.ok(probe.capabilities?.auth && probe.capabilities?.wordLyrics);

    const search = await provider.search('真实');
    assert.equal(search.songs.length, 1);
    assert.equal(search.songs[0].source, 'netease');
    assert.equal(search.songs[0].sourceLabel, '网易云音乐');
    assert.equal(search.songs[0].simulated, false);
    assert.ok(bridge.calls.some((call) => call.path.includes('/cloudsearch?')));

    const stream = await provider.getStreamUrl('1001', { quality: 'hq' });
    assert.equal(stream.url, 'https://m7.music.126.net/a.mp3');
    assert.equal(stream.quality, 'hq');
    assert.equal(stream.providerId, 'netease');
    assert.equal(stream.platform, 'netease');
    assert.equal(stream.simulated, false);
    assert.equal(typeof stream.refreshAt, 'number');
    assert.ok(stream.report?.ok);
    assert.equal(stream.meta?.level, 'exhigh');
  } finally {
    bridge.restore();
  }

  // 真实源不可用时：探测返回 unavailable（不抛错），不产生未捕获异常
  const failingBridge = installBridge(() => ({ ok: false, status: 503, error: 'HTTP 503' }));
  try {
    const provider = new NeteaseSourceProvider('http://127.0.0.1:3000');
    const probe = await provider.probe();
    assert.equal(probe.ok, false);
    assert.equal(probe.status, 'unavailable');
    assert.ok(probe.message?.includes('503'));
  } finally {
    failingBridge.restore();
  }
});

test('MultiSourceAdapter：并发聚合搜索合并来源、单个 provider 失败不影响其他源', async () => {
  const flaky = createStubProvider({
    id: 'flaky',
    platform: 'qq',
    label: '故障测试源',
    priority: 90,
    simulated: true,
    canResolveId: (id) => id.startsWith('flaky-'),
    search: async () => {
      throw new Error('上游超时');
    },
  });
  const good = createStubProvider({
    id: 'good',
    platform: 'kugou',
    label: '正常模拟源',
    priority: 80,
    simulated: true,
    canResolveId: (id) => id.startsWith('good-'),
    search: async (query) => ({
      query,
      songs: [makeStubSong('good-1', '模拟歌曲')],
      playlists: [],
      artists: [],
    }),
  });
  const adapter = new MultiSourceAdapter({ providers: [flaky, good], primary: good });
  assert.equal(adapter.supportsMultiVersionLyrics, true);
  const result = await adapter.search('测试');
  assert.equal(result.songs.length, 1);
  assert.equal(result.songs[0].id, 'good-1');
  assert.equal(result.songs[0].source, 'kugou');
  assert.equal(result.songs[0].simulated, true);
  assert.equal(result.songs[0].sourceLabel, '正常模拟源');
  const report = adapter.getLastSearchReport();
  assert.equal(report.length, 2);
  assert.deepEqual(
    report.map((entry) => [entry.providerId, entry.ok, entry.error !== undefined]),
    [
      ['flaky', false, true],
      ['good', true, false],
    ],
  );
});

test('MultiSourceAdapter：按 ID 路由播放地址与歌曲详情，模拟源不触发网易云请求', async () => {
  const bridge = installBridge((path) => {
    if (path.startsWith('/song/url/v1?')) {
      return ok({ code: 200, data: [{ url: 'http://m7.music.126.net/real.mp3' }] });
    }
    if (path.startsWith('/song/detail?')) {
      return ok({
        songs: [
          {
            id: 2002,
            name: '网易云歌曲',
            ar: [{ id: 1, name: '歌手' }],
            al: { id: 2, name: '专辑' },
            dt: 180_000,
          },
        ],
      });
    }
    return { ok: false, status: 404, error: 'not found' };
  });
  try {
    const adapter = createMultiSourceAdapter('http://127.0.0.1:3000');
    assert.equal(adapter.id, 'multi');

    // 模拟源歌曲：直接由对应 provider 解析，不向网易云 API 发起任何请求
    const callsBefore = bridge.calls.length;
    const qqSong = await adapter.getSongById('qq-s-001');
    assert.ok(qqSong);
    assert.equal(qqSong.id, 'qq-s-001');
    assert.equal(qqSong.source, 'qq');
    assert.equal(qqSong.simulated, true);
    const qqUrl = await adapter.getStreamUrl('qq-s-001', 'hq');
    assert.ok(qqUrl.includes('audio/s-001.mp3'));
    assert.equal(bridge.calls.length, callsBefore);

    // 模拟源歌词 provider 仅返回对应平台，避免跨平台无效请求
    const qqLyrics = adapter.getLyricProviders('qq-s-001');
    assert.ok(qqLyrics.length > 0);
    assert.ok(qqLyrics.every((provider) => provider.id.startsWith('qq-')));
    const neteaseLyrics = adapter.getLyricProviders('2002');
    assert.ok(neteaseLyrics.some((provider) => provider.id.startsWith('netease-')));
    assert.ok(neteaseLyrics.every((provider) => !provider.id.startsWith('qq-')));

    // 网易云歌曲：走真实接口 provider，报告保留其内部音质链
    const realUrl = await adapter.getStreamUrl('2002', 'hq');
    assert.equal(realUrl, 'https://m7.music.126.net/real.mp3');
    assert.equal(adapter.getLastStreamInfo()?.providerId, 'netease');
    assert.ok(adapter.getLastStreamReport()?.ok);
    const realSongs = await adapter.getSongsByIds(['2002', 'qq-s-001']);
    assert.deepEqual(realSongs.map((song) => song.id), ['2002', 'qq-s-001']);

    const probes = await adapter.probeProviders();
    assert.equal(probes.results.length, 3);
    const qqProbe = probes.results.find((item) => item.providerId === 'qq-sim');
    assert.equal(qqProbe?.status, 'simulated');
    assert.equal(qqProbe?.simulated, true);
  } finally {
    bridge.restore();
  }
});

test('MultiSourceAdapter：搜索同时返回网易云（失败回退演示）与 QQ/酷狗模拟源并各自标注', async () => {
  const bridge = installBridge(() => ({ ok: false, status: 503, error: 'HTTP 503' }));
  try {
    const adapter = createMultiSourceAdapter('http://127.0.0.1:3000');
    const result = await adapter.search('晚风');
    assert.ok(result.songs.length > 0);
    const sources = new Set(result.songs.map((song) => song.source));
    assert.ok(sources.has('netease'), '应包含网易云回退结果');
    assert.ok(sources.has('qq'), '应包含 QQ 模拟源结果');
    assert.ok(sources.has('kugou'), '应包含酷狗模拟源结果');
    const qqSong = result.songs.find((song) => song.source === 'qq');
    assert.ok(qqSong?.simulated && qqSong.sourceLabel?.includes('模拟'));
    const report = adapter.getLastSearchReport();
    assert.equal(report.length, 3);
    assert.ok(report.every((entry) => entry.ok));

    // 内置演示歌单兜底代理
    const home = await adapter.getHome();
    assert.ok(home.recommendedPlaylists.length > 0);
  } finally {
    bridge.restore();
  }
});

test('createBuiltinProviders 返回真实源与两个模拟源，供设置面板探测', async () => {
  const providers = createBuiltinProviders('http://127.0.0.1:3000');
  assert.deepEqual(
    providers.map((provider) => [provider.id, provider.platform, provider.simulated, provider.priority]),
    [
      ['netease', 'netease', false, 100],
      ['qq-sim', 'qq', true, 60],
      ['kugou-sim', 'kugou', true, 50],
    ],
  );
  assert.equal(typeof MockMusicAdapter.prototype.getStreamUrl, 'function');
  assert.ok(providers[1] instanceof SimulatedPlatformProvider);
});
