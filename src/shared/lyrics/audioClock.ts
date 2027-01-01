/**
 * 逐字歌词时钟校正（纯逻辑，可单测）。
 *
 * 设计目标（音源时钟优先）：
 * 1. 以 audio.currentTime 为唯一真值来源，用 performance.now() 在两次音频采样之间做线性外推，
 *    让 30fps 的逐字填充不必依赖 HTMLAudioElement 粗糙的 timeupdate 频率；
 * 2. seek / 切歌 / 暂停恢复 / 卡顿结束 / 倍速变化 → 直接硬对齐（epoch 递增，通知调用方时间轴不连续）；
 * 3. 播放中音频时钟与推算值存在小偏差 → 落入死区忽略；超出死区但未达硬对齐阈值 → 按比例软校正，
 *    避免每帧跳动；超过硬对齐阈值（例如后台节流、设备卡顿造成的漂移）→ 立即硬对齐；
 * 4. 暂停或缓冲期间 running=false，时间冻结；恢复播放时以新的音频采样重新锚定。
 */

export interface AudioClockOptions {
  /** 与音频时钟偏差达到该值（毫秒）直接硬对齐，默认 180ms */
  hardResyncMs?: number;
  /** 偏差不超过该值（毫秒）视为测量噪声，默认 24ms */
  softDeadbandMs?: number;
  /** 软校正比例（0..1），默认 0.32：每次采样只修正偏差的 32%，避免可见跳动 */
  softGain?: number;
}

export const DEFAULT_AUDIO_CLOCK_OPTIONS: Required<AudioClockOptions> = Object.freeze({
  hardResyncMs: 180,
  softDeadbandMs: 24,
  softGain: 0.32,
});

export interface AudioClockAnchor {
  /** 锚点处的音频时间（毫秒） */
  audioMs: number;
  /** 锚点对应的 performance.now() 时间（毫秒） */
  perfMs: number;
  /** 播放倍速（1 为原速） */
  rate: number;
  /** 是否处于连续推进状态：暂停 / 缓冲 / 尚未加载时为 false */
  running: boolean;
  /** 硬对齐代数：每次时间轴不连续（seek / 恢复 / 倍速 / 硬对齐）递增 */
  epoch: number;
}

export interface AudioClockSample {
  /** 音频元素采样得到的 currentTime（毫秒） */
  audioMs: number;
  /** 采样时的 performance.now()（毫秒） */
  perfMs: number;
  /** 可选：当前播放倍速；缺省沿用锚点 */
  rate?: number;
  /** 可选：当前是否在连续推进；缺省沿用锚点 */
  running?: boolean;
  /** 明确的断点事件：seek / 切歌 / 恢复播放 / 卡顿结束 / 倍速变化 */
  discontinuity?: boolean;
}

export interface AudioClockUpdate {
  anchor: AudioClockAnchor;
  /** 本次采样前，按旧锚点外推得到的预测时间（毫秒） */
  predictedMs: number;
  /** 音频真值 - 预测值（毫秒） */
  driftMs: number;
  /** 本次是否发生硬对齐 */
  snapped: boolean;
  /** 本次是否发生软校正 */
  softCorrected: boolean;
  /** 本次软校正实际施加的补偿量（毫秒） */
  correctionMs: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function sanitizeAudioMs(value: number | undefined, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return fallback;
  return value;
}

function sanitizePerfMs(value: number | undefined, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return value;
}

export function normalizePlaybackRate(value: number | undefined, fallback = 1): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return fallback;
  return clamp(value, 0.25, 4);
}

function resolveOptions(options?: AudioClockOptions): Required<AudioClockOptions> {
  const softDeadbandMs = Math.max(0, options?.softDeadbandMs ?? DEFAULT_AUDIO_CLOCK_OPTIONS.softDeadbandMs);
  const hardResyncMs = Math.max(
    softDeadbandMs + 1,
    options?.hardResyncMs ?? DEFAULT_AUDIO_CLOCK_OPTIONS.hardResyncMs,
  );
  const softGain = clamp(options?.softGain ?? DEFAULT_AUDIO_CLOCK_OPTIONS.softGain, 0, 1);
  return { hardResyncMs, softDeadbandMs, softGain };
}

/** 根据锚点与 performance 时间，外推当前歌词时间（毫秒）。纯函数。 */
export function projectAudioClock(anchor: AudioClockAnchor, perfMs: number): number {
  if (!Number.isFinite(anchor.audioMs)) return 0;
  if (!anchor.running) return Math.max(0, anchor.audioMs);
  if (!Number.isFinite(perfMs)) return Math.max(0, anchor.audioMs);
  const elapsed = Math.max(0, perfMs - anchor.perfMs);
  return Math.max(0, anchor.audioMs + elapsed * normalizePlaybackRate(anchor.rate));
}

export function createAudioClockAnchor(initial?: Partial<AudioClockAnchor>): AudioClockAnchor {
  return {
    audioMs: sanitizeAudioMs(initial?.audioMs, 0),
    perfMs: sanitizePerfMs(initial?.perfMs, 0),
    rate: normalizePlaybackRate(initial?.rate, 1),
    running: Boolean(initial?.running),
    epoch: Number.isFinite(initial?.epoch) ? Math.max(0, Math.floor(initial!.epoch as number)) : 0,
  };
}

export class AudioClock {
  private current: AudioClockAnchor;

  constructor(initial?: Partial<AudioClockAnchor>) {
    this.current = createAudioClockAnchor(initial);
  }

  get anchor(): AudioClockAnchor {
    return this.current;
  }

  get epoch(): number {
    return this.current.epoch;
  }

  /** 当前歌词时间（毫秒） */
  project(perfMs: number): number {
    return projectAudioClock(this.current, perfMs);
  }

  /** 显式重置（切歌 / 重新载入音频）：强制进入新的时间轴 epoch */
  reset(sample: AudioClockSample): AudioClockAnchor {
    const previous = this.current;
    const rate = normalizePlaybackRate(sample.rate, previous.rate);
    const audioMs = sanitizeAudioMs(sample.audioMs, 0);
    const perfMs = sanitizePerfMs(sample.perfMs, previous.perfMs);
    this.current = {
      audioMs,
      perfMs,
      rate,
      running: Boolean(sample.running),
      epoch: previous.epoch + 1,
    };
    return this.current;
  }

  /**
   * 用一次音频采样校正时钟。
   * 调用时机：timeupdate（常规漂移校正）、seeked / playing / pause / waiting / ratechange（断点）。
   */
  sample(sample: AudioClockSample, options?: AudioClockOptions): AudioClockUpdate {
    const opts = resolveOptions(options);
    const prev = this.current;
    const perfMs = sanitizePerfMs(sample.perfMs, prev.perfMs);
    const rate = normalizePlaybackRate(sample.rate, prev.rate);
    const running = sample.running ?? prev.running;
    const audioMs = sanitizeAudioMs(sample.audioMs, prev.audioMs);
    const predictedMs = projectAudioClock(prev, perfMs);
    const driftMs = audioMs - predictedMs;
    const discontinuity = Boolean(sample.discontinuity);

    const snap = (incrementEpoch: boolean): AudioClockUpdate => {
      this.current = {
        audioMs,
        perfMs,
        rate,
        running,
        epoch: prev.epoch + (incrementEpoch ? 1 : 0),
      };
      return {
        anchor: this.current,
        predictedMs,
        driftMs,
        snapped: true,
        softCorrected: false,
        correctionMs: 0,
      };
    };

    // 非推进状态（暂停 / 缓冲 / 未加载）：时间冻结在音频真值，不做外推
    if (!running) {
      const timelineChanged =
        prev.running || discontinuity || rate !== prev.rate || Math.abs(driftMs) > 1;
      return snap(timelineChanged);
    }

    // 从暂停/缓冲恢复、倍速变化、明确断点、向后跳变或偏差超过阈值 → 硬对齐
    const backwardJump = audioMs + 1 < prev.audioMs && driftMs < -opts.softDeadbandMs;
    const needsHardSnap =
      discontinuity ||
      !prev.running ||
      rate !== prev.rate ||
      Math.abs(driftMs) >= opts.hardResyncMs ||
      backwardJump;

    if (needsHardSnap) {
      return snap(true);
    }

    // 死区：属于测量噪声，保持原锚点继续外推
    if (Math.abs(driftMs) <= opts.softDeadbandMs) {
      return {
        anchor: prev,
        predictedMs,
        driftMs,
        snapped: false,
        softCorrected: false,
        correctionMs: 0,
      };
    }

    // 软校正：只向音频真值方向修正一部分，避免进度条 / 逐字出现可见跳动
    const correctionMs = driftMs * opts.softGain;
    const correctedAudioMs = Math.max(0, predictedMs + correctionMs);
    this.current = {
      audioMs: correctedAudioMs,
      perfMs,
      rate,
      running: true,
      epoch: prev.epoch,
    };
    return {
      anchor: this.current,
      predictedMs,
      driftMs,
      snapped: false,
      softCorrected: true,
      correctionMs,
    };
  }
}
