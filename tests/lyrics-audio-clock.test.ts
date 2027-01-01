import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AudioClock,
  DEFAULT_AUDIO_CLOCK_OPTIONS,
  normalizePlaybackRate,
  projectAudioClock,
  type AudioClockAnchor,
} from '../src/shared/lyrics/audioClock';

function assertClose(actual: number, expected: number, epsilon = 1e-6, message?: string) {
  assert.ok(
    Math.abs(actual - expected) <= epsilon,
    `${message ?? '数值不接近'}：actual=${actual}, expected=${expected}`,
  );
}

test('播放外推：以音频锚点为真值，按倍速线性外推', () => {
  const clock = new AudioClock();
  const first = clock.sample({ audioMs: 1_000, perfMs: 5_000, rate: 1, running: true, discontinuity: true });
  assert.equal(first.snapped, true);
  assert.equal(clock.epoch, 1);
  assert.equal(clock.project(5_000), 1_000);
  assert.equal(clock.project(5_500), 1_500);

  const rateChange = clock.sample({
    audioMs: 2_000,
    perfMs: 6_000,
    rate: 1.5,
    running: true,
    discontinuity: true,
  });
  assert.equal(rateChange.snapped, true);
  assert.equal(clock.epoch, 2);
  // 倍速 1.5：经过 1000ms 性能时间，音频时钟应推进 1500ms
  assert.equal(clock.project(7_000), 3_500);
});

test('暂停冻结、暂停中 seek 与恢复播放都会重新锚定', () => {
  const clock = new AudioClock({ audioMs: 1_000, perfMs: 0, running: true, epoch: 1 });
  assert.equal(clock.project(500), 1_500);

  // 暂停：冻结在音频 3500ms
  const paused = clock.sample({ audioMs: 3_500, perfMs: 1_500, running: false });
  assert.equal(paused.snapped, true);
  assert.equal(clock.epoch, 2);
  assert.equal(clock.project(10_000), 3_500);

  // 暂停中 seek：立即更新到目标位置
  const pausedSeek = clock.sample({ audioMs: 4_000, perfMs: 2_000, running: false, discontinuity: true });
  assert.equal(pausedSeek.snapped, true);
  assert.equal(clock.epoch, 3);
  assert.equal(clock.project(12_000), 4_000);

  // 恢复播放（显式 discontinuity）
  const resumed = clock.sample({ audioMs: 4_000, perfMs: 2_600, running: true, discontinuity: true });
  assert.equal(resumed.snapped, true);
  assert.equal(clock.epoch, 4);
  assert.equal(clock.project(3_100), 4_500);

  // 即使调用方没有标记 discontinuity，从暂停恢复也必然硬对齐
  clock.sample({ audioMs: 8_000, perfMs: 4_000, running: false });
  const epochBefore = clock.epoch;
  const autoResume = clock.sample({ audioMs: 8_050, perfMs: 5_000, running: true });
  assert.equal(autoResume.snapped, true);
  assert.equal(clock.epoch, epochBefore + 1);
  assert.equal(clock.project(5_250), 8_300);
});

test('偏差在死区内视为测量噪声：不跳变、不累积修正', () => {
  const clock = new AudioClock({ audioMs: 1_000, perfMs: 1_000, running: true });
  const near = clock.sample({ audioMs: 1_110, perfMs: 1_100, running: true });
  assert.equal(near.snapped, false);
  assert.equal(near.softCorrected, false);
  assert.equal(near.driftMs, 10);
  // 保持原锚点，不外推额外跳变
  assert.equal(clock.project(1_100), 1_100);

  const smaller = clock.sample({ audioMs: 1_180, perfMs: 1_200, running: true });
  assert.equal(smaller.driftMs, -20);
  assert.ok(Math.abs(smaller.driftMs) <= DEFAULT_AUDIO_CLOCK_OPTIONS.softDeadbandMs);
  assert.equal(smaller.snapped, false);
  assert.equal(smaller.softCorrected, false);
});

test('中等偏差走软校正：只修正一部分并逐步收敛，不发生可见跳变', () => {
  const clock = new AudioClock({ audioMs: 1_000, perfMs: 0, running: true });
  // 音频真实时间 = 1000 + perf + 100（固定 100ms 偏移）
  const first = clock.sample({ audioMs: 2_100, perfMs: 1_000, running: true });
  assert.equal(first.snapped, false);
  assert.equal(first.softCorrected, true);
  assert.equal(first.driftMs, 100);
  assertClose(first.correctionMs, 32);
  assertClose(clock.project(1_000), 2_032);

  let previousDrift = Math.abs(first.driftMs);
  let snappedCount = 0;
  for (let k = 2; k <= 10; k += 1) {
    const perf = k * 1_000;
    const truth = 1_000 + perf + 100;
    const update = clock.sample({ audioMs: truth, perfMs: perf, running: true });
    if (update.snapped) snappedCount += 1;
    const drift = Math.abs(update.driftMs);
    assert.ok(drift <= previousDrift + 1e-6, '每次软校正后偏差应单调减小');
    previousDrift = drift;
  }
  assert.equal(snappedCount, 0, '软校正过程中不应触发硬对齐');
  assert.ok(previousDrift <= DEFAULT_AUDIO_CLOCK_OPTIONS.softDeadbandMs, '有限次采样内应收敛进死区');
  // 最终投影值贴近真实音频时间
  assert.ok(Math.abs(clock.project(10_000) - 11_100) <= DEFAULT_AUDIO_CLOCK_OPTIONS.softDeadbandMs + 1);
});

test('偏差达到硬对齐阈值或向后跳变时立即对齐并递增 epoch', () => {
  const forward = new AudioClock({ audioMs: 1_000, perfMs: 0, running: true, epoch: 2 });
  const snapped = forward.sample({
    audioMs: 1_000 + 1_000 + DEFAULT_AUDIO_CLOCK_OPTIONS.hardResyncMs,
    perfMs: 1_000,
    running: true,
  });
  assert.equal(snapped.snapped, true);
  assert.equal(snapped.softCorrected, false);
  assert.equal(forward.epoch, 3);
  assert.equal(forward.project(1_000), 2_180);
  assert.equal(forward.project(1_500), 2_680);

  const backward = new AudioClock({ audioMs: 5_000, perfMs: 0, running: true, epoch: 1 });
  const seekBack = backward.sample({ audioMs: 500, perfMs: 1_200, running: true });
  assert.equal(seekBack.snapped, true);
  assert.equal(backward.epoch, 2);
  assert.equal(backward.project(1_200), 500);

  // 明确 discontinuity 时即使偏差为 0 也应硬对齐（seek 到当前位置）
  const explicit = backward.sample({ audioMs: 500, perfMs: 1_200, running: true, discontinuity: true });
  assert.equal(explicit.snapped, true);
  assert.equal(backward.epoch, 3);
});

test('卡顿 / 缓冲：冻结期间不外推；恢复时以音频真值为准重新锚定', () => {
  const clock = new AudioClock({ audioMs: 5_000, perfMs: 0, running: true });
  assert.equal(clock.project(10_000), 15_000);

  // waiting：播放停在 6000ms，即使 performance 时间继续走，歌词也冻结
  const stalled = clock.sample({ audioMs: 6_000, perfMs: 2_000, running: false });
  assert.equal(stalled.snapped, true);
  assert.equal(clock.project(2_000), 6_000);
  assert.equal(clock.project(20_000), 6_000);

  // playing：从 6000ms 恢复
  const resumed = clock.sample({ audioMs: 6_000, perfMs: 20_000, running: true, discontinuity: true });
  assert.equal(resumed.snapped, true);
  assert.equal(clock.project(20_500), 6_500);
  assert.equal(clock.project(21_000), 7_000);

  // 卡顿结束但音频位置已经跳变（例如解码器追赶），discontinuity 下应直接对齐
  const jumped = clock.sample({ audioMs: 7_800, perfMs: 21_000, running: true, discontinuity: true });
  assert.equal(jumped.snapped, true);
  assert.equal(clock.project(21_500), 8_300);
});

test('卡顿后未标记断点但已产生大漂移：下一次采样触发硬对齐', () => {
  const clock = new AudioClock({ audioMs: 2_000, perfMs: 0, running: true });
  // 模拟后台节流：performance 过了 10s，但音频只走了 1s（旧实现会让歌词空跑 9s）
  const throttled = clock.sample({ audioMs: 3_000, perfMs: 10_000, running: true });
  assert.equal(throttled.snapped, true);
  assert.ok(throttled.driftMs < -DEFAULT_AUDIO_CLOCK_OPTIONS.hardResyncMs);
  assert.equal(clock.project(10_000), 3_000);
  assert.equal(clock.project(10_500), 3_500);
});

test('倍速变化（即使未显式标记 discontinuity）会硬对齐并切换外推速率', () => {
  const clock = new AudioClock({ audioMs: 4_000, perfMs: 1_000, running: true, rate: 1, epoch: 1 });
  assert.equal(clock.project(2_000), 5_000);
  const update = clock.sample({ audioMs: 5_000, perfMs: 2_000, running: true, rate: 2 });
  assert.equal(update.snapped, true);
  assert.equal(clock.epoch, 2);
  assert.equal(clock.anchor.rate, 2);
  assert.equal(clock.project(3_000), 7_000);
  assert.equal(clock.project(3_500), 8_000);
});

test('reset 与异常数值的防御', () => {
  const clock = new AudioClock({ audioMs: -100, perfMs: Number.NaN, rate: -2, running: true });
  assert.equal(clock.anchor.audioMs, 0);
  assert.equal(clock.anchor.rate, 1);
  assert.equal(clock.project(Number.NaN), 0);

  const reset = clock.reset({ audioMs: 2_500, perfMs: 800, rate: 1.25, running: false });
  assert.equal(reset.audioMs, 2_500);
  assert.equal(reset.epoch, 1);
  assert.equal(clock.project(5_000), 2_500);

  const before = clock.anchor;
  const invalid = clock.sample({ audioMs: Number.NaN, perfMs: Number.NaN, running: false });
  assert.equal(invalid.anchor.audioMs, before.audioMs);
  assert.equal(Number.isNaN(clock.project(Number.NaN)), false);
  assert.equal(normalizePlaybackRate(0, 1.5), 1.5);
  assert.equal(normalizePlaybackRate(10), 4);
  assert.equal(normalizePlaybackRate(0.01), 0.25);

  const anchor: AudioClockAnchor = { audioMs: 1_200, perfMs: 100, rate: 1, running: true, epoch: 0 };
  assert.equal(projectAudioClock(anchor, 250), 1_350);
  assert.equal(projectAudioClock({ ...anchor, running: false }, 9_999), 1_200);
});
