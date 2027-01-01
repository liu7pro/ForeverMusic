import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MediaStore, sanitizeDownloadFileName } from '../electron/mediaStore';

async function withTempDir(fn: (dir: string) => Promise<void>): Promise<void> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'forever-music-media-'));
  try {
    await fn(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

function bytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

test('MediaStore 音频缓存：写入 / 读取 / 更新访问时间 / 跨实例恢复', async () => {
  await withTempDir(async (dir) => {
    let now = 1000;
    const store = new MediaStore(dir, { now: () => now, maxAudioBytes: 1024 });
    await store.init();
    const put = await store.audioPut({ key: 's-001', data: bytes('audio-one'), mime: 'audio/mpeg', title: '歌曲一' });
    assert.equal(put.key, 's-001');
    assert.equal(put.size, 9);
    assert.equal(put.mime, 'audio/mpeg');
    assert.equal(put.title, '歌曲一');
    assert.equal(put.evicted, 0);

    now = 2000;
    const read = await store.audioGet('s-001');
    assert.equal(read.found, true);
    assert.equal(read.size, 9);
    assert.equal(new TextDecoder().decode(read.data), 'audio-one');
    assert.equal(read.lastAccessedAt, 2000);

    // 重新实例化（模拟应用重启）后索引与文件仍可恢复
    const reopened = new MediaStore(dir, { maxAudioBytes: 1024, now: () => now });
    await reopened.init();
    const stats = await reopened.stats();
    assert.equal(stats.audio.entries, 1);
    assert.equal(stats.audio.bytes, 9);
    const readAgain = await reopened.audioGet('s-001');
    assert.equal(readAgain.found, true);
    assert.equal(new TextDecoder().decode(readAgain.data), 'audio-one');

    assert.equal(await reopened.audioRemove('s-001'), true);
    assert.equal(await reopened.audioRemove('s-001'), false);
    assert.equal((await reopened.audioGet('s-001')).found, false);
  });
});

test('MediaStore 音频缓存：按 LRU 与字节 / 条目上限淘汰，单文件超限拒绝', async () => {
  await withTempDir(async (dir) => {
    let now = 1;
    const store = new MediaStore(dir, { now: () => now, maxAudioBytes: 1024, maxAudioEntries: 5 });
    await store.init();
    await store.audioPut({ key: 'a', data: bytes('A'.repeat(500)) }); // 500 bytes
    now = 2;
    await store.audioPut({ key: 'b', data: bytes('B'.repeat(500)) }); // 500 bytes
    now = 3;
    // 访问 a 使其成为最近使用，b 变为最旧
    const a = await store.audioGet('a');
    assert.equal(a.found, true);
    now = 4;
    const putC = await store.audioPut({ key: 'c', data: bytes('C'.repeat(400)) }); // 400 bytes → 总计 1400 超限
    assert.equal(putC.evicted, 1);
    assert.equal((await store.audioGet('b')).found, false, '应淘汰最久未使用的 b');
    assert.equal((await store.audioGet('a')).found, true);
    assert.equal((await store.audioGet('c')).found, true);
    const stats = await store.stats();
    assert.equal(stats.audio.entries, 2);
    assert.equal(stats.audio.bytes, 900);

    // 条目数上限
    const tiny = new MediaStore(path.join(dir, 'entries'), { maxAudioBytes: 1024, maxAudioEntries: 2 });
    await tiny.init();
    await tiny.audioPut({ key: '1', data: bytes('a') });
    await tiny.audioPut({ key: '2', data: bytes('bb') });
    await tiny.audioPut({ key: '3', data: bytes('ccc') });
    const tinyStats = await tiny.stats();
    assert.equal(tinyStats.audio.entries, 2);
    assert.equal((await tiny.audioGet('1')).found, false);

    // 单文件超出总容量：直接拒绝，不破坏现有缓存
    await assert.rejects(
      () => tiny.audioPut({ key: 'huge', data: bytes('x'.repeat(2000)) }),
      /超过缓存容量上限/,
    );
    assert.equal((await tiny.stats()).audio.entries, 2);
  });
});

test('MediaStore 音频缓存：文件丢失或索引损坏时安全降级', async () => {
  await withTempDir(async (dir) => {
    const store = new MediaStore(dir);
    await store.init();
    await store.audioPut({ key: 'k', data: bytes('data') });
    const audioDir = path.join(dir, 'audio');
    const files = await fs.readdir(audioDir);
    for (const file of files) await fs.rm(path.join(audioDir, file));
    const read = await store.audioGet('k');
    assert.equal(read.found, false);
    assert.equal((await store.stats()).audio.entries, 0);

    // 索引 JSON 损坏时初始化为空索引
    await fs.writeFile(path.join(dir, 'audio-index.json'), '{broken', 'utf8');
    const reopened = new MediaStore(dir);
    await reopened.init();
    assert.equal((await reopened.stats()).audio.entries, 0);
  });
});

test('MediaStore 音频缓存：按最大保留天数清理长期未访问条目', async () => {
  await withTempDir(async (dir) => {
    let now = 0;
    const store = new MediaStore(dir, { now: () => now, maxAudioAgeMs: 1000 });
    await store.init();
    await store.audioPut({ key: 'old', data: bytes('old') });
    now = 2000;
    await store.audioPut({ key: 'fresh', data: bytes('fresh') });
    // 重新打开触发清理：old 已超过 1000ms 未访问，fresh 仍在保留期内
    now = 2800;
    const reopened = new MediaStore(dir, { now: () => now, maxAudioAgeMs: 1000 });
    await reopened.init();
    const stats = await reopened.stats();
    assert.equal(stats.audio.entries, 1);
    assert.equal((await reopened.audioGet('old')).found, false);
    assert.equal((await reopened.audioGet('fresh')).found, true);
  });
});

test('MediaStore 歌词缓存：持久化、字符 / 条目上限、过期清理与增删', async () => {
  await withTempDir(async (dir) => {
    let now = 100;
    const store = new MediaStore(dir, {
      now: () => now,
      maxLyricsChars: 260,
      maxLyricsEntries: 2,
      maxLyricAgeMs: 1000,
    });
    await store.init();
    const entryA = { songId: 'a', raw: { lrc: { lyric: 'A'.repeat(30) } }, parsed: { kind: 'synced', lines: [] } };
    const entryB = { songId: 'b', raw: { lrc: { lyric: 'B'.repeat(30) } }, parsed: { kind: 'synced', lines: [] } };
    const entryC = { songId: 'c', raw: { lrc: { lyric: 'C'.repeat(30) } }, parsed: { kind: 'synced', lines: [] } };
    const putA = await store.lyricsPut('key-a', entryA);
    assert.equal(putA.stored, true);
    now = 200;
    await store.lyricsPut('key-b', entryB);
    now = 300;
    // 容量 260 字符，第三条加入会淘汰最旧的 key-a（条目数上限 2 同样触发）
    const putC = await store.lyricsPut('key-c', entryC);
    assert.equal(putC.stored, true);
    assert.ok(putC.evicted >= 1);
    let all = await store.lyricsGetAll();
    assert.equal(all.length, 2);
    assert.deepEqual(all.map((record) => record.key).sort(), ['key-b', 'key-c']);
    assert.equal((all.find((record) => record.key === 'key-b')?.entry as typeof entryB).songId, 'b');

    // 重启后恢复
    const reopened = new MediaStore(dir, { now: () => 400, maxLyricsChars: 260, maxLyricsEntries: 2, maxLyricAgeMs: 1000 });
    await reopened.init();
    all = await reopened.lyricsGetAll();
    assert.equal(all.length, 2);
    assert.equal((await reopened.lyricsDelete('key-b')), true);
    assert.equal((await reopened.stats()).lyrics.entries, 1);
    assert.equal(await reopened.lyricsDelete('key-b'), false);
    assert.equal(await reopened.lyricsClear(), 1);
    assert.equal((await reopened.stats()).lyrics.entries, 0);

    // 单条超出预算拒绝存储
    const huge = { songId: 'huge', raw: { data: 'x'.repeat(400) } };
    const rejected = await reopened.lyricsPut('key-huge', huge);
    assert.equal(rejected.stored, false);
    assert.equal((await reopened.stats()).lyrics.entries, 0);

    // 超过最大保留天数自动清理
    now = 1000;
    await store.lyricsPut('key-old', entryA);
    now = 1200;
    await store.lyricsPut('key-new', entryB);
    const ageReopened = new MediaStore(dir, {
      now: () => 2100,
      maxLyricsChars: 2000,
      maxLyricsEntries: 10,
      maxLyricAgeMs: 1000,
    });
    await ageReopened.init();
    const aged = await ageReopened.lyricsGetAll();
    assert.deepEqual(aged.map((record) => record.key), ['key-new']);
  });
});

test('sanitizeDownloadFileName 与 saveDownload：过滤非法字符、防穿越、重名自动编号', async () => {
  assert.equal(sanitizeDownloadFileName('林屿 - 晚风.mp3'), '林屿 - 晚风.mp3');
  assert.equal(sanitizeDownloadFileName('../../etc/passwd'), '_.._etc_passwd');
  assert.equal(sanitizeDownloadFileName('a:b*c?d"e<f>g|h.mp3'), 'a_b_c_d_e_f_g_h.mp3');
  assert.equal(sanitizeDownloadFileName('CON.mp3'), '_CON.mp3');
  assert.equal(sanitizeDownloadFileName('   '), 'forever-music-track.mp3');
  assert.equal(sanitizeDownloadFileName('..'), 'forever-music-track.mp3');

  await withTempDir(async (dir) => {
    const store = new MediaStore(path.join(dir, 'cache'));
    await store.init();
    const target = path.join(dir, 'downloads');
    const first = await store.saveDownload(target, '林屿 - 晚风.mp3', bytes('one'));
    const second = await store.saveDownload(target, '林屿 - 晚风.mp3', bytes('two'));
    const third = await store.saveDownload(target, '林屿 - 晚风.mp3', bytes('three'));
    assert.equal(first.path, path.join(target, '林屿 - 晚风.mp3'));
    assert.equal(second.path, path.join(target, '林屿 - 晚风 (1).mp3'));
    assert.equal(third.path, path.join(target, '林屿 - 晚风 (2).mp3'));
    assert.equal(new TextDecoder().decode(await fs.readFile(first.path)), 'one');
    assert.equal(new TextDecoder().decode(await fs.readFile(third.path)), 'three');
    assert.ok(first.path.startsWith(`${path.resolve(target)}${path.sep}`));

    // 带路径穿越的文件名会被清洗到目标目录内（文件名中的 .. 只是普通字符，不含路径分隔符）
    const safe = await store.saveDownload(target, '../../evil.mp3', bytes('safe'));
    assert.ok(safe.path.startsWith(`${path.resolve(target)}${path.sep}`));
    assert.equal(path.dirname(safe.path), path.resolve(target));
    assert.ok(!path.basename(safe.path).includes('/'));
    assert.ok(!path.basename(safe.path).includes('\\'));
  });
});
