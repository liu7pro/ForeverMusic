import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchLyrics } from '../src/shared/lyrics';
import {
  DEFAULT_NETEASE_QUALITY,
  NETEASE_LEVEL_BY_QUALITY,
  NeteaseAdapter,
  classifyNeteaseStreamItem,
  getQualityDegradationChain,
} from '../src/renderer/src/data/netease/neteaseAdapter';
import { MockMusicAdapter } from '../src/renderer/src/data/mock/mockAdapter';

interface BridgePayload {
  base: string;
  path: string;
  timeoutMs?: number;
}

type BridgeHandler = (payload: BridgePayload) => unknown | Promise<unknown>;

interface BridgeHarness {
  calls: BridgePayload[];
  storage: Map<string, string>;
  events: Array<{ type: string; detail?: unknown }>;
  restore: () => void;
}

/** 在 Node 测试环境注入 preload 的受限网络桥与 localStorage，验证真实适配器逻辑 */
function installBridge(handler: BridgeHandler): BridgeHarness {
  const g = globalThis as { window?: unknown };
  const previous = g.window;
  const calls: BridgePayload[] = [];
  const storage = new Map<string, string>();
  const events: Array<{ type: string; detail?: unknown }> = [];
  g.window = {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, String(value)),
      removeItem: (key: string) => storage.delete(key),
      clear: () => storage.clear(),
    },
    foreverMusic: {
      net: {
        fetchJson: (payload: BridgePayload) => {
          calls.push(payload);
          return Promise.resolve(handler(payload));
        },
      },
    },
    dispatchEvent: (event: { type?: string; detail?: unknown }) => {
      if (event && typeof event.type === 'string') {
        events.push({ type: event.type, detail: event.detail });
      }
      return true;
    },
  };
  return {
    calls,
    storage,
    events,
    restore: () => {
      if (previous === undefined) delete g.window;
      else g.window = previous;
    },
  };
}

const ok = (data: unknown) => ({ ok: true, status: 200, data });
const fail = (status: number, error = `HTTP ${status}`) => ({ ok: false, status, error });

function makeSong(id: string | number, name = `歌曲 ${id}`) {
  return {
    id,
    name,
    ar: [{ id: 7, name: '林屿' }],
    al: { id: 2, name: '专辑', picUrl: 'http://p1.music.126.net/cover.jpg' },
    dt: 210_000,
  };
}

// ---------------------------------------------------------------------------
// 音质映射与播放地址分类
// ---------------------------------------------------------------------------

test('音质映射对齐 SPlayer-Next：默认 hq → exhigh，逐级降级到 standard', () => {
  assert.equal(DEFAULT_NETEASE_QUALITY, 'hq');
  assert.deepEqual(NETEASE_LEVEL_BY_QUALITY, {
    lq: 'standard',
    sq: 'higher',
    hq: 'exhigh',
    lossless: 'lossless',
    'hi-res': 'hires',
  });
  assert.deepEqual(getQualityDegradationChain('hq'), ['hq', 'sq', 'lq']);
  assert.deepEqual(getQualityDegradationChain('hi-res'), ['hi-res', 'lossless', 'hq', 'sq', 'lq']);
  assert.deepEqual(getQualityDegradationChain('lq'), ['lq']);
});

test('播放地址分类：试听、VIP、空结果与 expi 秒级有效期换算', () => {
  const trial = classifyNeteaseStreamItem(
    { url: 'http://m7.music.126.net/trial.mp3', freeTrialInfo: { start: 0, end: 30 }, expi: 120 },
    'hq',
    1_000,
  );
  assert.equal(trial.url, 'https://m7.music.126.net/trial.mp3');
  assert.equal(trial.isTrial, true);
  assert.equal(trial.reason, 'trial');
  assert.equal(trial.refreshAt, 121_000);

  const vip1 = classifyNeteaseStreamItem({ url: null, fee: 1 }, 'hq');
  assert.equal(vip1.url, null);
  assert.equal(vip1.reason, 'vip');
  const vip4 = classifyNeteaseStreamItem({ url: null, fee: 4 }, 'legacy');
  assert.equal(vip4.reason, 'vip');
  const unavailable = classifyNeteaseStreamItem({ url: null, fee: 0 }, 'hq');
  assert.equal(unavailable.reason, 'unavailable');
  const empty = classifyNeteaseStreamItem(undefined, 'hq');
  assert.equal(empty.reason, 'empty');
});

// ---------------------------------------------------------------------------
// 播放地址：/song/url/v1 音质降级 + /song/url 兜底 + 演示数据回退
// ---------------------------------------------------------------------------

test('NeteaseAdapter 音源链：v1 各音质 5xx 后降级旧接口，记录逐源命中与耗时', async () => {
  const bridge = installBridge((payload) => {
    if (payload.path.startsWith('/song/url/v1')) return fail(500);
    return ok({ data: [{ url: 'http://m7.music.126.net/a.mp3', expi: 60 }] });
  });
  try {
    const adapter = new NeteaseAdapter('http://127.0.0.1:3000');
    assert.equal(adapter.getLastStreamReport(), null);
    const url = await adapter.getStreamUrl('123');
    assert.equal(url, 'https://m7.music.126.net/a.mp3');
    assert.deepEqual(
      bridge.calls.map((call) => call.path),
      [
        '/song/url/v1?id=123&level=exhigh',
        '/song/url/v1?id=123&level=higher',
        '/song/url/v1?id=123&level=standard',
        '/song/url?id=123&br=320000',
      ],
    );

    const report = adapter.getLastStreamReport();
    assert.ok(report);
    assert.equal(report.ok, true);
    assert.equal(report.value, url);
    assert.equal(report.sourceId, 'netease-url-legacy');
    assert.equal(report.degraded, true);
    assert.equal(report.attempts.length, 4);
    assert.deepEqual(
      report.sources.map((source) => [
        source.sourceId,
        source.priority,
        source.attempted,
        source.hit,
        source.error?.code,
        source.error?.status,
      ]),
      [
        ['netease-url-v1-exhigh', 1000, true, false, 'UPSTREAM', 500],
        ['netease-url-v1-higher', 990, true, false, 'UPSTREAM', 500],
        ['netease-url-v1-standard', 980, true, false, 'UPSTREAM', 500],
        ['netease-url-legacy', 960, true, true, undefined, undefined],
      ],
    );
    report.sources.forEach((source) => assert.equal(source.attempts, 1));
    assert.ok(report.totalMs >= report.sources.reduce((sum, source) => sum + source.durationMs, 0));
    assert.equal(adapter.demoFallbackActive, false);

    const meta = adapter.getLastStreamMeta();
    assert.ok(meta);
    assert.equal(meta.url, url);
    assert.equal(meta.quality, 'legacy');
    assert.equal(meta.isTrial, false);
    assert.equal(typeof meta.refreshAt, 'number');
  } finally {
    bridge.restore();
  }
});

test('NeteaseAdapter 音源链：指定 hi-res 时按 hires→lossless→exhigh→higher→standard 顺序降级', async () => {
  const bridge = installBridge((payload) => {
    if (payload.path === '/song/url/v1?id=124&level=hires') {
      return ok({ data: [{ url: 'http://m7.music.126.net/hires.flac' }] });
    }
    return fail(500);
  });
  try {
    const adapter = new NeteaseAdapter('http://127.0.0.1:3000');
    const url = await adapter.getStreamUrl('124', 'hi-res');
    assert.equal(url, 'https://m7.music.126.net/hires.flac');
    assert.deepEqual(
      bridge.calls.map((call) => call.path),
      ['/song/url/v1?id=124&level=hires'],
    );
    assert.equal(adapter.getLastStreamReport()?.sourceId, 'netease-url-v1-hires');
    assert.equal(adapter.getLastStreamMeta()?.quality, 'hi-res');
  } finally {
    bridge.restore();
  }
});

test('NeteaseAdapter 音源链：全部为空 / 5xx 时视为服务级失败，切换演示数据并抛出明确错误', async () => {
  const bridge = installBridge((payload) => {
    if (payload.path.startsWith('/song/url/v1')) return ok({ data: [{ url: null }] });
    return fail(503, '上游不可用');
  });
  try {
    const adapter = new NeteaseAdapter('http://127.0.0.1:3000');
    await assert.rejects(() => adapter.getStreamUrl('456'), /真实音源暂时不可用/);
    assert.deepEqual(
      bridge.calls.map((call) => call.path),
      [
        '/song/url/v1?id=456&level=exhigh',
        '/song/url/v1?id=456&level=higher',
        '/song/url/v1?id=456&level=standard',
        '/song/url?id=456&br=320000',
      ],
    );
    const report = adapter.getLastStreamReport();
    assert.ok(report);
    assert.equal(report.ok, false);
    assert.equal(report.value, undefined);
    assert.equal(report.sources[0].empty, true);
    assert.equal(report.sources[0].error?.code, 'EMPTY');
    assert.equal(report.sources[3].error?.code, 'UPSTREAM');
    assert.equal(report.sources[3].error?.status, 503);
    assert.equal(report.attempts.length, 4);

    assert.equal(adapter.demoFallbackActive, true);
    assert.ok(adapter.getFallbackReason());
    assert.ok(bridge.events.some((event) => event.type === 'forever-music:demo-fallback'));
    const fallbackEvent = bridge.events.find((event) => event.type === 'forever-music:demo-fallback');
    assert.deepEqual(fallbackEvent?.detail, {
      adapter: 'netease',
      reason: adapter.getFallbackReason(),
    });

    // 切换为演示数据后，后续请求不再访问真实接口（演示库没有该 ID 时返回空）
    const callsBefore = bridge.calls.length;
    const songs = await adapter.getSongsByIds(['456']);
    assert.deepEqual(songs, []);
    assert.equal(bridge.calls.length, callsBefore);
  } finally {
    bridge.restore();
  }
});

test('NeteaseAdapter 播放地址：仅返回试听片段 / VIP 受限时给出对应提示，不误切演示数据', async () => {
  const trialBridge = installBridge(() => {
    // v1 全部返回仅试听片段，旧接口也返回试听片段
    return ok({ data: [{ url: 'http://m7.music.126.net/trial.mp3', freeTrialInfo: { start: 0, end: 30 } }] });
  });
  try {
    const adapter = new NeteaseAdapter('http://127.0.0.1:3000');
    await assert.rejects(() => adapter.getStreamUrl('777'), /仅提供试听片段/);
    assert.equal(adapter.demoFallbackActive, false);
    assert.equal(adapter.getLastStreamReport()?.ok, false);
  } finally {
    trialBridge.restore();
  }

  const vipBridge = installBridge(() => ok({ data: [{ url: null, fee: 1 }] }));
  try {
    const adapter = new NeteaseAdapter('http://127.0.0.1:3000');
    await assert.rejects(() => adapter.getStreamUrl('778'), /VIP 或存在版权限制/);
    assert.equal(adapter.demoFallbackActive, false);
    assert.equal(adapter.getLastStreamMeta(), null);
  } finally {
    vipBridge.restore();
  }
});

test('NeteaseAdapter 播放地址：真实源不可用时内置演示曲目回退到离线演示音源', async () => {
  const bridge = installBridge(() => fail(503, '上游不可用'));
  try {
    const adapter = new NeteaseAdapter('http://127.0.0.1:3000');
    const url = await adapter.getStreamUrl('s-001');
    assert.ok(url.endsWith('audio/s-001.mp3'), `应回退到演示音频，实际 ${url}`);
    assert.equal(adapter.demoFallbackActive, true);
    assert.equal(adapter.getLastStreamMeta()?.quality, 'legacy');
    assert.equal(adapter.getLastStreamReport()?.ok, false);

    // 已切换演示数据后直接走演示音源，不再请求真实接口
    const callsBefore = bridge.calls.length;
    const second = await adapter.getStreamUrl('s-002');
    assert.ok(second.endsWith('audio/s-002.mp3'));
    assert.equal(bridge.calls.length, callsBefore);
  } finally {
    bridge.restore();
  }
});

// ---------------------------------------------------------------------------
// 搜索 / 歌曲详情 / 歌单
// ---------------------------------------------------------------------------

test('NeteaseAdapter 搜索：按类型分别请求 /cloudsearch（type=1/100/1000，total=true）', async () => {
  const bridge = installBridge((payload) => {
    const query = new URLSearchParams(payload.path.split('?')[1] ?? '');
    const type = query.get('type');
    if (type === '1') return ok({ code: 200, result: { songs: [makeSong(101, '晚风')], songCount: 1 } });
    if (type === '100') {
      return ok({ code: 200, result: { artists: [{ id: 7, name: '林屿', songCount: 4 }], artistCount: 1 } });
    }
    return ok({
      code: 200,
      result: {
        playlists: [
          { id: 9, name: '夜晚歌单', coverImgUrl: 'http://p2.music.126.net/pl.jpg', trackIds: [{ id: 101 }] },
        ],
        playlistCount: 1,
      },
    });
  });
  try {
    const adapter = new NeteaseAdapter('http://127.0.0.1:3000');
    const result = await adapter.search('晚风');
    assert.deepEqual(
      bridge.calls.map((call) => call.path),
      [
        '/cloudsearch?keywords=%E6%99%9A%E9%A3%8E&type=1&limit=30&offset=0&total=true',
        '/cloudsearch?keywords=%E6%99%9A%E9%A3%8E&type=100&limit=12&offset=0&total=true',
        '/cloudsearch?keywords=%E6%99%9A%E9%A3%8E&type=1000&limit=12&offset=0&total=true',
      ],
    );
    assert.equal(result.songs.length, 1);
    assert.equal(result.songs[0].cover, 'https://p1.music.126.net/cover.jpg');
    assert.equal(result.artists.length, 1);
    assert.equal(result.artists[0].name, '林屿');
    assert.equal(result.artists[0].songCount, 4);
    assert.equal(result.playlists.length, 1);
    assert.equal(result.playlists[0].cover, 'https://p2.music.126.net/pl.jpg');
    assert.deepEqual(result.playlists[0].songIds, ['101']);
    assert.equal(adapter.demoFallbackActive, false);
  } finally {
    bridge.restore();
  }
});

test('NeteaseAdapter 搜索：/cloudsearch 404 时按类型回退旧版 /search；5xx 时切换演示数据', async () => {
  const fallbackBridge = installBridge((payload) => {
    if (payload.path.startsWith('/cloudsearch')) return fail(404, 'not found');
    return ok({ code: 200, result: { songs: [makeSong(201, '旧接口结果')] } });
  });
  try {
    const adapter = new NeteaseAdapter('http://127.0.0.1:3000');
    const result = await adapter.search('晚风');
    assert.equal(result.songs[0].name, '旧接口结果');
    const cloud = fallbackBridge.calls.filter((call) => call.path.startsWith('/cloudsearch'));
    const legacy = fallbackBridge.calls.filter((call) => call.path.startsWith('/search'));
    assert.equal(cloud.length, 3);
    assert.equal(legacy.length, 3);
    assert.ok(legacy.every((call) => call.path.includes('total=true')));
    assert.equal(adapter.demoFallbackActive, false);
  } finally {
    fallbackBridge.restore();
  }

  const demoBridge = installBridge(() => fail(500));
  try {
    const adapter = new NeteaseAdapter('http://127.0.0.1:3000');
    const result = await adapter.search('晚风');
    assert.ok(result.songs.length > 0, '应回退到内置演示数据');
    assert.equal(adapter.demoFallbackActive, true);
    // 回退后热门搜索也切换为演示数据源提供
    assert.ok(adapter.hotSearches.length > 0);
  } finally {
    demoBridge.restore();
  }
});

test('NeteaseAdapter 歌曲详情：/song/detail 批量获取并缓存；内置演示 ID 不进入远程请求', async () => {
  const bridge = installBridge((payload) => {
    assert.ok(payload.path.startsWith('/song/detail?ids='));
    const ids = new URLSearchParams(payload.path.split('?')[1] ?? '').get('ids')?.split(',') ?? [];
    return ok({ songs: ids.map((id) => makeSong(id)) });
  });
  try {
    const adapter = new NeteaseAdapter('http://127.0.0.1:3000');
    const songs = await adapter.getSongsByIds(['101', 's-001', '102']);
    assert.deepEqual(songs.map((song) => song.id), ['101', 's-001', '102']);
    assert.deepEqual(bridge.calls.map((call) => call.path), ['/song/detail?ids=101%2C102']);

    // 第二次请求命中适配器内部缓存
    await adapter.getSongsByIds(['101']);
    assert.equal(bridge.calls.length, 1);
  } finally {
    bridge.restore();
  }
});

test('NeteaseAdapter 歌单：/playlist/detail → /playlist/track/all 全量 → /song/detail 补全缺失曲目', async () => {
  const bridge = installBridge((payload) => {
    if (payload.path === '/playlist/detail?id=555') {
      return ok({
        playlist: {
          id: 555,
          name: '夜晚散步',
          coverImgUrl: 'http://p3.music.126.net/pl.jpg',
          trackCount: 3,
          trackIds: [{ id: 11 }, { id: 22 }, { id: 33 }],
          tracks: [makeSong(11, 'A')],
        },
      });
    }
    if (payload.path === '/playlist/track/all?id=555&limit=1000&offset=0') {
      return ok({ songs: [makeSong(11, 'A'), makeSong(22, 'B')] });
    }
    if (payload.path === '/song/detail?ids=33') {
      return ok({ songs: [makeSong(33, 'C')] });
    }
    return fail(404, `未预期的请求 ${payload.path}`);
  });
  try {
    const adapter = new NeteaseAdapter('http://127.0.0.1:3000');
    const playlist = await adapter.getPlaylist('555');
    assert.ok(playlist);
    assert.deepEqual(playlist.songIds, ['11', '22', '33']);
    assert.deepEqual(
      bridge.calls.map((call) => call.path),
      [
        '/playlist/detail?id=555',
        '/playlist/track/all?id=555&limit=1000&offset=0',
        '/song/detail?ids=33',
      ],
    );
  } finally {
    bridge.restore();
  }
});

test('NeteaseAdapter 首页：真实源 5xx 时自动回退内置演示数据并广播降级事件', async () => {
  const bridge = installBridge(() => fail(500));
  try {
    const adapter = new NeteaseAdapter('http://127.0.0.1:3000');
    const home = await adapter.getHome();
    assert.ok(home.recommendedPlaylists.length > 0);
    assert.equal(adapter.demoFallbackActive, true);
    assert.ok(bridge.events.some((event) => event.type === 'forever-music:demo-fallback'));
  } finally {
    bridge.restore();
  }
});

// ---------------------------------------------------------------------------
// 歌词多源：新版 → 旧版 → 内置演示歌词（最低优先级）
// ---------------------------------------------------------------------------

test('NeteaseAdapter 歌词源声明：新版权重最高，旧版次之，演示歌词显式最低优先级', () => {
  const bridge = installBridge(() => fail(500));
  try {
    const adapter = new NeteaseAdapter('http://127.0.0.1:3000');
    const providers = adapter.getLyricProviders();
    assert.deepEqual(
      providers.map((provider) => [
        provider.id,
        provider.priority,
        provider.kind,
        Boolean(provider.capabilities?.wordLevel),
      ]),
      [
        ['netease-new', 100, 'primary', true],
        ['netease-legacy', 60, 'backup', false],
        ['demo-fallback', 10, 'demo-fallback', true],
      ],
    );
  } finally {
    bridge.restore();
  }
});

test('NeteaseAdapter 歌词多源：新版命中时不访问旧版与演示源', async () => {
  const bridge = installBridge((payload) => {
    assert.equal(payload.path, '/lyric/new?id=790');
    return ok({
      code: 200,
      yrc: { lyric: '[1000,2000](1000,500,0)你(1500,500,0)好' },
      lrc: { lyric: '[00:01.00]你好' },
    });
  });
  try {
    const adapter = new NeteaseAdapter('http://127.0.0.1:3000');
    const result = await fetchLyrics('790', {
      providers: adapter.getLyricProviders(),
      retries: 1,
      retryDelayMs: 0,
    });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.providerId, 'netease-new');
    assert.equal(result.degraded, false);
    assert.equal(result.attempts.length, 1);
    assert.equal(result.providers.find((report) => report.providerId === 'demo-fallback')?.attempted, false);
    assert.deepEqual(bridge.calls.map((call) => call.path), ['/lyric/new?id=790']);
  } finally {
    bridge.restore();
  }
});

test('NeteaseAdapter 歌词多源：新版 404 后仅降级到旧版接口并记录命中', async () => {
  const bridge = installBridge((payload) => {
    if (payload.path.startsWith('/lyric/new')) return fail(404, 'word lyric not found');
    return ok({
      code: 200,
      lrc: { lyric: '[00:01.00]legacy line' },
      tlyric: { lyric: '[00:01.00]旧接口译文' },
    });
  });
  try {
    const adapter = new NeteaseAdapter('http://127.0.0.1:3000');
    const result = await fetchLyrics('790', {
      providers: adapter.getLyricProviders(),
      retries: 2,
      retryDelayMs: 0,
    });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.providerId, 'netease-legacy');
    assert.equal(result.degraded, true);
    assert.equal(result.attempts.length, 2);
    assert.equal(result.attempts[0].error?.code, 'UPSTREAM');
    assert.equal(result.attempts[0].priority, 100);
    assert.equal(result.attempts[1].priority, 60);
    const primaryReport = result.providers.find((report) => report.providerId === 'netease-new');
    const legacyReport = result.providers.find((report) => report.providerId === 'netease-legacy');
    const demoReport = result.providers.find((report) => report.providerId === 'demo-fallback');
    assert.equal(primaryReport?.attempted, true);
    assert.equal(primaryReport?.hit, false);
    assert.equal(primaryReport?.error?.code, 'UPSTREAM');
    assert.equal(legacyReport?.hit, true);
    assert.equal(legacyReport?.attempts, 1);
    assert.equal(demoReport?.attempted, false);
    assert.deepEqual(bridge.calls.map((call) => call.path), ['/lyric/new?id=790', '/lyric?id=790']);
  } finally {
    bridge.restore();
  }
});

test('NeteaseAdapter 歌词多源：远程全部失败且非演示曲目时，演示源快速失败不命中', async () => {
  const bridge = installBridge(() => fail(500));
  try {
    const adapter = new NeteaseAdapter('http://127.0.0.1:3000');
    const providers = adapter.getLyricProviders();
    const result = await fetchLyrics('789', { providers, retries: 1, retryDelayMs: 0 });
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.error.code, 'UPSTREAM');
    assert.equal(result.attempts.length, 5);
    assert.deepEqual(
      result.providers.map((report) => [
        report.providerId,
        report.attempted,
        report.hit,
        report.attempts,
        report.error?.code,
      ]),
      [
        ['netease-new', true, false, 2, 'UPSTREAM'],
        ['netease-legacy', true, false, 2, 'UPSTREAM'],
        ['demo-fallback', true, false, 1, 'UPSTREAM'],
      ],
    );
    assert.deepEqual(
      bridge.calls.map((call) => call.path),
      ['/lyric/new?id=789', '/lyric/new?id=789', '/lyric?id=789', '/lyric?id=789'],
    );
  } finally {
    bridge.restore();
  }
});

test('NeteaseAdapter 歌词多源：远程全部失败时，带内置歌词的演示曲目由最低优先级演示源兜底', async () => {
  const bridge = installBridge(() => fail(503));
  try {
    const adapter = new NeteaseAdapter('http://127.0.0.1:3000');
    const result = await fetchLyrics('s-001', {
      providers: adapter.getLyricProviders(),
      retries: 1,
      retryDelayMs: 0,
    });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.providerId, 'demo-fallback');
    assert.equal(result.degraded, true);
    const demoReport = result.providers.find((report) => report.providerId === 'demo-fallback');
    assert.equal(demoReport?.hit, true);
    assert.equal(demoReport?.priority, 10);
    const hasLyric =
      Boolean(result.payload.yrc?.lyric?.trim()) ||
      Boolean(result.payload.lrc?.lyric?.trim()) ||
      Boolean(result.payload.klyric?.lyric?.trim());
    assert.ok(hasLyric, '演示兜底应返回带歌词文本的载荷');
  } finally {
    bridge.restore();
  }
});

test('MockMusicAdapter 的歌词源携带优先级、来源类型与能力声明', () => {
  const providers = new MockMusicAdapter().getLyricProviders();
  assert.deepEqual(
    providers.map((provider) => [
      provider.id,
      provider.priority,
      provider.kind,
      provider.timeoutMs,
      Boolean(provider.capabilities?.wordLevel),
    ]),
    [
      ['mock-new', 100, 'primary', 3000, true],
      ['mock-legacy', 60, 'backup', 2500, false],
    ],
  );
});

// ---------------------------------------------------------------------------
// 登录：二维码 / 手机号 / 状态 / 刷新 / 退出
// ---------------------------------------------------------------------------

test('NeteaseAdapter 登录：二维码 key → create → check(802/803)，保存 Cookie 并用于后续请求', async () => {
  let qrChecks = 0;
  const cookie = 'MUSIC_U=token123; __csrf=abc';
  const bridge = installBridge((payload) => {
    if (payload.path.startsWith('/login/qr/key?')) {
      return ok({ code: 200, data: { unikey: 'uk-1' } });
    }
    if (payload.path.startsWith('/login/qr/create?')) {
      return ok({
        code: 200,
        data: { qrurl: 'https://music.163.com/login?codekey=uk-1', qrimg: 'data:image/png;base64,AAA' },
      });
    }
    if (payload.path.startsWith('/login/qr/check?')) {
      qrChecks += 1;
      if (qrChecks === 1) return ok({ code: 802, message: '待确认' });
      return ok({ code: 803, message: '授权登录成功', cookie, nickname: '小云' });
    }
    if (payload.path.startsWith('/login/status?')) {
      return ok({
        code: 200,
        data: {
          code: 200,
          account: { id: 1, userName: '小云' },
          profile: {
            userId: 1,
            nickname: '小云',
            avatarUrl: 'http://p1.music.126.net/avatar.jpg',
            signature: '晚风',
          },
        },
      });
    }
    return fail(404, `未预期的请求 ${payload.path}`);
  });
  try {
    const adapter = new NeteaseAdapter('http://127.0.0.1:3000');
    const key = await adapter.auth.qrKey();
    assert.equal(key, 'uk-1');
    const created = await adapter.auth.qrCreate(key);
    assert.equal(created.qrurl, 'https://music.163.com/login?codekey=uk-1');
    assert.equal(created.qrimg, 'data:image/png;base64,AAA');

    const first = await adapter.auth.qrCheck(key);
    assert.equal(first.code, 802);
    assert.equal(first.state, 'scanned');
    assert.equal(bridge.storage.size, 0, '未确认前不保存 Cookie');

    const second = await adapter.auth.qrCheck(key);
    assert.equal(second.code, 803);
    assert.equal(second.state, 'success');
    assert.equal(bridge.storage.get('forever-music:netease-cookie'), cookie);

    const profile = await adapter.auth.loginStatus();
    assert.ok(profile);
    assert.equal(profile.nickname, '小云');
    assert.equal(profile.avatarUrl, 'https://p1.music.126.net/avatar.jpg');

    const allPaths = bridge.calls.map((call) => call.path);
    assert.match(allPaths[0], /^\/login\/qr\/key\?timestamp=\d+$/);
    assert.match(allPaths[1], /^\/login\/qr\/create\?key=uk-1&qrimg=true&timestamp=\d+$/);
    assert.match(allPaths[2], /^\/login\/qr\/check\?key=uk-1&timestamp=\d+$/);
    assert.match(allPaths[3], /^\/login\/qr\/check\?key=uk-1&timestamp=\d+$/);
    const statusPath = allPaths[4];
    assert.ok(statusPath.startsWith('/login/status?timestamp='));
    assert.ok(statusPath.endsWith(`&cookie=${encodeURIComponent(cookie)}`), statusPath);
  } finally {
    bridge.restore();
  }
});

test('NeteaseAdapter 登录：/login/cellphone 成功保存 Cookie，业务错误码直接抛出', async () => {
  let shouldFail = false;
  const bridge = installBridge((payload) => {
    if (payload.path.startsWith('/login/cellphone?')) {
      if (shouldFail) return ok({ code: 502, msg: '密码错误' });
      return ok({
        code: 200,
        cookie: 'MUSIC_U=cell-token; Path=/',
        account: { id: 2, userName: '手机用户' },
        profile: { userId: 2, nickname: '手机用户', avatarUrl: 'http://p/avatar.png', signature: '' },
      });
    }
    return ok({ code: 200 });
  });
  try {
    const adapter = new NeteaseAdapter('http://127.0.0.1:3000');
    const profile = await adapter.auth.loginCellphone('13800138000', 'secret', '86');
    assert.equal(profile.nickname, '手机用户');
    assert.equal(profile.userId, '2');
    assert.equal(bridge.storage.get('forever-music:netease-cookie'), 'MUSIC_U=cell-token; Path=/');
    const path = bridge.calls[0].path;
    assert.match(
      path,
      /^\/login\/cellphone\?phone=13800138000&password=secret&countrycode=86&timestamp=\d+$/,
    );

    shouldFail = true;
    await assert.rejects(() => adapter.auth.loginCellphone('13800138000', 'wrong'), /密码错误/);
  } finally {
    bridge.restore();
  }
});

test('NeteaseAdapter 登录：/login/refresh 校验 MUSIC_U；/logout 调用接口并清理 Cookie', async () => {
  let refreshCookie = 'MUSIC_U=refreshed-token; Path=/';
  const bridge = installBridge((payload) => {
    if (payload.path.startsWith('/login/refresh?')) {
      return ok({ code: 200, cookie: refreshCookie });
    }
    if (payload.path.startsWith('/logout?')) {
      return ok({ code: 200 });
    }
    if (payload.path.startsWith('/login/cellphone?')) {
      return ok({
        code: 200,
        cookie: 'MUSIC_U=login-token',
        profile: { userId: 3, nickname: '用户' },
      });
    }
    return fail(404, `未预期的请求 ${payload.path}`);
  });
  try {
    const adapter = new NeteaseAdapter('http://127.0.0.1:3000');
    await adapter.auth.loginCellphone('13800138000', 'secret');
    assert.equal(await adapter.auth.refresh(), true);
    assert.equal(bridge.storage.get('forever-music:netease-cookie'), refreshCookie);

    const refreshPath = bridge.calls.find((call) => call.path.startsWith('/login/refresh?'))?.path ?? '';
    assert.match(refreshPath, /^\/login\/refresh\?timestamp=\d+&cookie=/);

    // 刷新响应缺少 MUSIC_U 时不覆盖现有 Cookie，并返回 false
    refreshCookie = 'OTHER=1';
    assert.equal(await adapter.auth.refresh(), false);
    assert.equal(bridge.storage.get('forever-music:netease-cookie'), 'MUSIC_U=refreshed-token; Path=/');

    await adapter.auth.logout();
    const logoutPath = bridge.calls.find((call) => call.path.startsWith('/logout?'))?.path ?? '';
    assert.match(logoutPath, /^\/logout\?timestamp=\d+&cookie=/);
    assert.equal(bridge.storage.has('forever-music:netease-cookie'), false);
  } finally {
    bridge.restore();
  }
});

// ---------------------------------------------------------------------------
// 官方播放地址：鉴权失效校验、Cookie 刷新、一次重试与地址缓存
// ---------------------------------------------------------------------------

test('播放地址鉴权失败：/login/status 确认会话仍有效后重试一次并成功', async () => {
  const cookie = 'MUSIC_U=session-token; Path=/';
  let streamCalls = 0;
  let allowStream = false;
  let statusChecks = 0;
  const bridge = installBridge((payload) => {
    const path = payload.path;
    if (path.startsWith('/song/url')) {
      streamCalls += 1;
      if (!allowStream) return fail(401, '需要登录');
      return ok({ code: 200, data: [{ url: 'http://m7.music.126.net/recovered.mp3', expi: 600 }] });
    }
    if (path.startsWith('/login/refresh?')) {
      return ok({ code: 200 });
    }
    if (path.startsWith('/login/status?')) {
      statusChecks += 1;
      allowStream = true;
      return ok({
        code: 200,
        data: {
          code: 200,
          account: { id: 7, userName: '已登录用户' },
          profile: { userId: 7, nickname: '已登录用户' },
        },
      });
    }
    return fail(404, `未预期的请求 ${path}`);
  });
  try {
    bridge.storage.set('forever-music:netease-cookie', cookie);
    const adapter = new NeteaseAdapter('http://127.0.0.1:3000');
    assert.equal(adapter.canResolveId('2001'), true);
    const url = await adapter.getStreamUrl('2001');
    assert.equal(url, 'https://m7.music.126.net/recovered.mp3');
    assert.equal(streamCalls, 5, '首轮 4 次音质 / 旧接口尝试 + 恢复后 1 次重试');
    assert.equal(statusChecks, 1);
    const meta = adapter.getLastStreamMeta();
    assert.equal(meta?.recovered, true);
    assert.notEqual(meta?.sessionRefreshed, true);
    assert.equal(meta?.fromCache, undefined);
    assert.ok(adapter.getLastStreamReport()?.ok);
    assert.equal(adapter.getLastStreamReport()?.attempts.length, 1);
    // 会话有效，本地 Cookie 不会被误清空
    assert.equal(bridge.storage.get('forever-music:netease-cookie'), cookie);
    assert.ok(
      bridge.calls.some((call) => call.path.startsWith('/login/refresh?') && call.path.includes('cookie=')),
    );
    const statusCall = bridge.calls.find((call) => call.path.startsWith('/login/status?'));
    assert.ok(statusCall?.path.endsWith(`&cookie=${encodeURIComponent(cookie)}`));
  } finally {
    bridge.restore();
  }
});

test('播放地址空地址 / 过期恢复：/login/refresh 刷新 Cookie 后用新 Cookie 重新取链', async () => {
  let streamCalls = 0;
  let refreshed = false;
  const newCookie = 'MUSIC_U=refreshed-token; Path=/';
  const bridge = installBridge((payload) => {
    const path = payload.path;
    if (path.startsWith('/song/url/v1?')) {
      streamCalls += 1;
      if (!refreshed) return ok({ code: 200, data: [{ url: null, fee: 0 }] });
      return ok({ code: 200, data: [{ url: 'http://m7.music.126.net/after-refresh.mp3', expi: 600 }] });
    }
    if (path.startsWith('/song/url?')) return ok({ code: 200, data: [{ url: null, fee: 0 }] });
    if (path.startsWith('/login/refresh?')) {
      refreshed = true;
      return ok({ code: 200, cookie: newCookie });
    }
    return fail(404, `未预期的请求 ${path}`);
  });
  try {
    bridge.storage.set('forever-music:netease-cookie', 'MUSIC_U=old-token');
    const adapter = new NeteaseAdapter('http://127.0.0.1:3000');
    const url = await adapter.getStreamUrl('2002', 'lq');
    assert.equal(url, 'https://m7.music.126.net/after-refresh.mp3');
    assert.equal(streamCalls, 2, '首轮 v1 空地址 + 刷新 Cookie 后重新取链 v1 一次（旧接口兜底不计入 v1 次数）');
    const meta = adapter.getLastStreamMeta();
    assert.equal(meta?.recovered, true);
    assert.equal(meta?.sessionRefreshed, true);
    assert.equal(bridge.storage.get('forever-music:netease-cookie'), newCookie);
    const retryCall = bridge.calls[bridge.calls.length - 1];
    assert.ok(retryCall.path.startsWith('/song/url/v1?id=2002&level=standard'));
    assert.ok(retryCall.path.endsWith(`&cookie=${encodeURIComponent(newCookie)}`));
    // 刷新成功时不额外调用 /login/status
    assert.equal(
      bridge.calls.filter((call) => call.path.startsWith('/login/status?')).length,
      0,
    );
  } finally {
    bridge.restore();
  }
});

test('播放地址鉴权失效且 Cookie 已过期：清理本地 Cookie，重试一次后抛出明确登录失效错误', async () => {
  let streamCalls = 0;
  const bridge = installBridge((payload) => {
    const path = payload.path;
    if (path.startsWith('/song/url')) {
      streamCalls += 1;
      return fail(401, '需要登录');
    }
    if (path.startsWith('/login/refresh?')) return ok({ code: 200 });
    if (path.startsWith('/login/status?')) {
      return ok({ code: 200, data: { code: 200, account: { anonimous: true } } });
    }
    return fail(404, `未预期的请求 ${path}`);
  });
  try {
    bridge.storage.set('forever-music:netease-cookie', 'MUSIC_U=expired');
    const adapter = new NeteaseAdapter('http://127.0.0.1:3000');
    await assert.rejects(() => adapter.getStreamUrl('2003'), /登录状态已失效/);
    assert.equal(streamCalls, 8, '首轮 4 次失败 + 失效清理后重试 4 次');
    assert.equal(bridge.storage.has('forever-music:netease-cookie'), false);
    assert.equal(adapter.demoFallbackActive, false, '鉴权失败不应直接切换到整站演示数据');
    assert.ok(adapter.getLastStreamReport()?.error);
    assert.equal(adapter.getLastStreamReport()?.sources[0].error?.status, 401);

    // 无 Cookie 的鉴权失败：重试一次后提示需要登录（不访问 /login/status）
    const noCookieBridge = installBridge(() => fail(401, '需要登录'));
    try {
      const anonymous = new NeteaseAdapter('http://127.0.0.1:3000');
      await assert.rejects(() => anonymous.getStreamUrl('2004'), /需要登录网易云账号/);
      assert.equal(anonymous.demoFallbackActive, false);
      assert.equal(
        noCookieBridge.calls.filter((call) => call.path.startsWith('/login/status?')).length,
        0,
      );
      assert.equal(noCookieBridge.calls.filter((call) => call.path.startsWith('/song/url')).length, 8);
    } finally {
      noCookieBridge.restore();
    }
  } finally {
    bridge.restore();
  }
});

test('播放地址业务码 301 视为鉴权失败；成功解析后命中内存缓存并支持 forceRefresh', async () => {
  let urlCalls = 0;
  let allow = true;
  const bridge = installBridge((payload) => {
    if (payload.path.startsWith('/song/url/v1?')) {
      urlCalls += 1;
      if (!allow) return ok({ code: 301, msg: '需要登录' });
      return ok({ code: 200, data: [{ url: 'http://m7.music.126.net/cached.mp3', expi: 900 }] });
    }
    return fail(500);
  });
  try {
    const adapter = new NeteaseAdapter('http://127.0.0.1:3000');
    const first = await adapter.getStreamUrl('2005');
    assert.equal(first, 'https://m7.music.126.net/cached.mp3');
    assert.equal(urlCalls, 1);
    const firstMeta = adapter.getLastStreamMeta();
    assert.equal(firstMeta?.fromCache, undefined);

    // 第二次同歌曲同音质：直接命中内存缓存，不再请求
    const second = await adapter.getStreamUrl('2005');
    assert.equal(second, first);
    assert.equal(urlCalls, 1);
    assert.equal(adapter.getLastStreamMeta()?.fromCache, true);
    assert.equal(adapter.getLastStreamReport()?.ok, true);

    // forceRefresh：强制重新取链（例如地址过期）
    const third = await adapter.getStreamUrl('2005', undefined, { forceRefresh: true });
    assert.equal(third, first);
    assert.equal(urlCalls, 2);
    assert.equal(adapter.getLastStreamMeta()?.fromCache, undefined);

    // 不同音质使用不同缓存键
    const lq = await adapter.getStreamUrl('2005', 'lq');
    assert.equal(lq, first);
    assert.equal(urlCalls, 3);

    // 业务码 301（HTTP 200）被识别为鉴权失败，无 Cookie 时提示需要登录
    allow = false;
    const fresh = new NeteaseAdapter('http://127.0.0.1:3000');
    await assert.rejects(() => fresh.getStreamUrl('2006'), /需要登录网易云账号/);
    assert.equal(fresh.getLastStreamReport()?.sources[0].error?.status, 401);
    assert.ok(fresh.getLastStreamReport()?.sources[0].error?.message.includes('需要登录'));
  } finally {
    bridge.restore();
  }
});

// ---------------------------------------------------------------------------
// 登录方式补齐：邮箱、验证码、游客登录与登录态自动保活
// ---------------------------------------------------------------------------

test('邮箱登录：/login 携带 email/password/timestamp，保存 Cookie 并解析账号资料', async () => {
  const bridge = installBridge((payload) => {
    if (payload.path.startsWith('/login?')) {
      if (payload.path.includes('password=wrong')) return ok({ code: 502, msg: '账号或密码错误' });
      return ok({
        code: 200,
        cookie: 'MUSIC_U=email-token; Path=/',
        account: { id: 9, userName: '邮箱用户' },
        profile: { userId: 9, nickname: '邮箱用户', signature: '来自邮箱', avatarUrl: 'http://p/avatar.jpg' },
      });
    }
    return fail(404, `未预期的请求 ${payload.path}`);
  });
  try {
    const adapter = new NeteaseAdapter('http://127.0.0.1:3000');
    const profile = await adapter.auth.loginEmail('user@example.com', 'secret');
    assert.equal(profile.nickname, '邮箱用户');
    assert.equal(profile.userId, '9');
    assert.equal(profile.avatarUrl, 'https://p/avatar.jpg');
    assert.equal(bridge.storage.get('forever-music:netease-cookie'), 'MUSIC_U=email-token; Path=/');
    const path = bridge.calls[0].path;
    assert.match(path, /^\/login\?email=user%40example\.com&password=secret&timestamp=\d+$/);
    await assert.rejects(() => adapter.auth.loginEmail('user@example.com', 'wrong'), /账号或密码错误/);
  } finally {
    bridge.restore();
  }
});

test('验证码登录：/captcha/sent → /captcha/verify → /login/cellphone?captcha=，参数与错误处理', async () => {
  const bridge = installBridge((payload) => {
    const path = payload.path;
    if (path.startsWith('/captcha/sent?')) {
      if (path.includes('phone=13912345678')) return ok({ code: 200, data: { sent: true } });
      return ok({ code: 400, msg: '发送过于频繁' });
    }
    if (path.startsWith('/captcha/verify?')) {
      if (path.includes('captcha=123456')) return ok({ code: 200, data: true });
      return ok({ code: 503, msg: '验证码错误' });
    }
    if (path.startsWith('/login/cellphone?')) {
      assert.ok(path.includes('captcha=123456'));
      return ok({
        code: 200,
        cookie: 'MUSIC_U=captcha-token',
        account: { id: 10, userName: '验证码用户' },
        profile: { userId: 10, nickname: '验证码用户' },
      });
    }
    return fail(404, `未预期的请求 ${path}`);
  });
  try {
    const adapter = new NeteaseAdapter('http://127.0.0.1:3000');
    const sent = await adapter.auth.sendCaptcha('13912345678');
    assert.equal(sent.sent, true);
    assert.match(
      bridge.calls[0].path,
      /^\/captcha\/sent\?phone=13912345678&ctcode=86&timestamp=\d+$/,
    );
    await assert.rejects(() => adapter.auth.sendCaptcha('13800000000'), /发送过于频繁/);

    assert.equal(await adapter.auth.verifyCaptcha('13912345678', '123456'), true);
    assert.match(
      bridge.calls[bridge.calls.length - 1].path,
      /^\/captcha\/verify\?phone=13912345678&captcha=123456&ctcode=86&timestamp=\d+$/,
    );
    await assert.rejects(() => adapter.auth.verifyCaptcha('13912345678', '000000'), /验证码错误/);

    const profile = await adapter.auth.loginCellphoneCaptcha('13912345678', '123456', '86');
    assert.equal(profile.nickname, '验证码用户');
    assert.equal(bridge.storage.get('forever-music:netease-cookie'), 'MUSIC_U=captcha-token');
    const loginCall = bridge.calls.find((call) => call.path.startsWith('/login/cellphone?'));
    assert.match(
      loginCall?.path ?? '',
      /^\/login\/cellphone\?phone=13912345678&captcha=123456&countrycode=86&timestamp=\d+$/,
    );
  } finally {
    bridge.restore();
  }
});

test('游客登录：/register/anonimous 读取 Set-Cookie，保存匿名 Cookie 并在 /login/status 识别游客会话', async () => {
  const bridge = installBridge((payload) => {
    if (payload.path.startsWith('/register/anonimous?')) {
      return {
        ok: true,
        status: 200,
        data: { code: 200, account: { id: 77, anonimous: true } },
        setCookie: ['MUSIC_A=guest-token; Path=/; HttpOnly', 'NMTID=abc; Path=/'],
      };
    }
    if (payload.path.startsWith('/login/status?')) {
      if (payload.path.includes('cookie=')) {
        assert.ok(payload.path.includes(`cookie=${encodeURIComponent('MUSIC_A=guest-token; NMTID=abc')}`));
      }
      return ok({
        code: 200,
        data: { code: 200, account: { id: 77, anonimous: true }, profile: { userId: 77, nickname: '游客 77' } },
      });
    }
    return fail(404, `未预期的请求 ${payload.path}`);
  });
  try {
    const adapter = new NeteaseAdapter('http://127.0.0.1:3000');
    // 未持有游客 Cookie 时，即便 /login/status 返回匿名账号也不视为已登录
    assert.equal(await adapter.auth.loginStatus(), null);

    const profile = await adapter.auth.guestLogin();
    assert.equal(profile.guest, true);
    assert.equal(profile.nickname, '游客听众');
    assert.equal(profile.userId, '77');
    assert.equal(bridge.storage.get('forever-music:netease-cookie'), 'MUSIC_A=guest-token; NMTID=abc');
    const registerPath = bridge.calls.find((call) => call.path.startsWith('/register/anonimous?'))?.path ?? '';
    assert.match(registerPath, /^\/register\/anonimous\?timestamp=\d+$/);

    const restored = await adapter.auth.loginStatus();
    assert.ok(restored);
    assert.equal(restored.guest, true);
    assert.equal(restored.nickname, '游客 77');
    assert.equal(restored.userId, '77');
  } finally {
    bridge.restore();
  }
});

test('游客登录缺少 Cookie 时抛出错误；登录态自动保活 ensureFreshSession 刷新并复用有效期', async () => {
  const noCookieBridge = installBridge(() => ok({ code: 200 }));
  try {
    const adapter = new NeteaseAdapter('http://127.0.0.1:3000');
    await assert.rejects(() => adapter.auth.guestLogin(), /未返回 Cookie/);
  } finally {
    noCookieBridge.restore();
  }

  let refreshCalls = 0;
  let statusCalls = 0;
  let refreshShouldSucceed = true;
  const bridge = installBridge((payload) => {
    if (payload.path.startsWith('/login/refresh?')) {
      refreshCalls += 1;
      if (refreshShouldSucceed) {
        return ok({ code: 200, cookie: `MUSIC_U=fresh-${refreshCalls}; Path=/` });
      }
      return ok({ code: 200 });
    }
    if (payload.path.startsWith('/login/status?')) {
      statusCalls += 1;
      return ok({
        code: 200,
        data: {
          code: 200,
          account: { id: 3, userName: '用户' },
          profile: { userId: 3, nickname: '用户' },
        },
      });
    }
    return fail(404, `未预期的请求 ${payload.path}`);
  });
  try {
    // 无 Cookie 时不会刷新
    const anonymous = new NeteaseAdapter('http://127.0.0.1:3000');
    assert.equal(await anonymous.ensureFreshSession(0), false);
    assert.equal(refreshCalls, 0);

    bridge.storage.set('forever-music:netease-cookie', 'MUSIC_U=old; Path=/');
    const adapter = new NeteaseAdapter('http://127.0.0.1:3000');
    assert.equal(await adapter.ensureFreshSession(0), true);
    assert.equal(refreshCalls, 1);
    assert.equal(statusCalls, 0);
    assert.equal(bridge.storage.get('forever-music:netease-cookie'), 'MUSIC_U=fresh-1; Path=/');

    // 刚刷新过：在有效期窗口内不再请求
    assert.equal(await adapter.ensureFreshSession(60_000), true);
    assert.equal(refreshCalls, 1);

    // 刷新响应没有新 Cookie 时用 /login/status 确认现有会话
    refreshShouldSucceed = false;
    assert.equal(await adapter.ensureFreshSession(0), true);
    assert.equal(refreshCalls, 2);
    assert.equal(statusCalls, 1);
    assert.equal(bridge.storage.get('forever-music:netease-cookie'), 'MUSIC_U=fresh-1; Path=/');
  } finally {
    bridge.restore();
  }
});
