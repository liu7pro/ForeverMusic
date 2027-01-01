import { useSyncExternalStore } from 'react';
import { AudioClock, normalizePlaybackRate } from '@shared/lyrics';
import type { Song } from '@/data/types';
import { getMusicAdapter } from '@/data/adapter';
import { cacheAudioInBackground, readCachedAudioObjectUrl } from '@/lib/mediaCache';
import { getSettings } from './settings';

export type RepeatMode = 'off' | 'all' | 'one';

/** 歌词页 / 播放页可切换的倍速档位 */
export const PLAYBACK_RATES = [1, 1.25, 1.5, 0.75] as const;
const MIN_PLAYBACK_RATE = 0.5;
const MAX_PLAYBACK_RATE = 2;

function nowPerf(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

export interface PlayerState {
  currentSong: Song | null;
  queue: Song[];
  currentIndex: number;
  queueLabel: string | null;
  isPlaying: boolean;
  isLoading: boolean;
  /** 秒 */
  currentTime: number;
  /** 秒 */
  duration: number;
  buffered: number;
  volume: number;
  muted: boolean;
  /** 播放倍速（1 为原速） */
  playbackRate: number;
  repeatMode: RepeatMode;
  shuffle: boolean;
  error: string | null;
}

const INITIAL_STATE: PlayerState = {
  currentSong: null,
  queue: [],
  currentIndex: -1,
  queueLabel: null,
  isPlaying: false,
  isLoading: false,
  currentTime: 0,
  duration: 0,
  buffered: 0,
  volume: 0.72,
  muted: false,
  playbackRate: 1,
  repeatMode: 'all',
  shuffle: false,
  error: null,
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function createInitialState(): PlayerState {
  const settings = getSettings();
  return {
    ...INITIAL_STATE,
    volume: clamp(settings.defaultVolume, 0, 1),
    muted: settings.defaultVolume <= 0,
    repeatMode: settings.defaultRepeatMode,
  };
}

/**
 * 全局唯一播放引擎：
 * - 整个应用只创建一个 HTMLAudioElement，避免多实例与重复解码；
 * - 状态通过外部 store + useSyncExternalStore 精准订阅，进度更新不会让整棵组件树重渲染；
 * - 切歌通过递增 token 丢弃过期异步结果，避免快速切歌时旧音频覆盖新状态；
 * - 播放前优先读取主进程磁盘音频缓存（Blob URL），未命中时后台写入缓存。
 *
 * 原生音频引擎（WASAPI / 独占输出 / 原生解码器）可行性结论：
 * 需要为每个 Electron ABI 交叉编译 Windows 原生插件（当前 Linux 无 Wine 交叉打包链路无法产出 MSVC 二进制），
 * 还会显著增大安装包、引入原生崩溃与签名 / 杀软风险，而 Chromium 的 HTMLAudioElement + 本地磁盘缓存
 * 已能满足无缝切换、精确 seek 与歌词时钟同步需求；因此本轮不引入原生引擎，仅保留该评估结论。
 */
export class PlayerEngine {
  private state: PlayerState = createInitialState();
  private listeners = new Set<() => void>();
  private audio: HTMLAudioElement | null = null;
  private loadToken = 0;
  private loadedSongId: string | null = null;
  private pendingSeek: number | null = null;
  /** 磁盘音频缓存生成的 Blob URL（切换音源 / 清空队列时释放） */
  private cachedObjectUrl: string | null = null;
  /** 以音频时钟为真值的歌词时间轴校正器：把音频的粗粒度采样平滑成逐帧可用的歌词时钟 */
  private readonly lyricClock = new AudioClock();
  /** 音频缓冲 / 卡顿期间冻结歌词时钟，恢复播放时重新锚定 */
  private clockStalled = false;
  /** 最近一次大于 0 的音量，用于 0 音量状态下取消静音恢复 */
  private lastAudibleVolume = this.state.volume > 0 ? this.state.volume : INITIAL_STATE.volume;

  // ---------------------------------------------------------------------------
  // 外部 store 接口
  // ---------------------------------------------------------------------------
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getState = (): PlayerState => this.state;

  private setState(patch: Partial<PlayerState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener();
  }

  // ---------------------------------------------------------------------------
  // 音频元素
  // ---------------------------------------------------------------------------
  private ensureAudio(): HTMLAudioElement {
    if (this.audio) return this.audio;
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.volume = this.state.muted ? 0 : this.state.volume;
    audio.playbackRate = this.state.playbackRate;
    this.audio = audio;

    const isCurrent = () => this.loadedSongId !== null && this.loadedSongId === this.state.currentSong?.id;

    audio.addEventListener('play', () => {
      if (!isCurrent()) return;
      this.clockStalled = false;
      this.syncLyricClock(true);
    });
    audio.addEventListener('pause', () => {
      if (!isCurrent()) return;
      this.clockStalled = false;
      this.syncLyricClock(false, false);
      this.setState({ isPlaying: false, currentTime: this.currentTimeFrom(audio) });
    });
    audio.addEventListener('timeupdate', () => {
      if (!isCurrent()) return;
      // 常规漂移校正：小偏差忽略，中等偏差软校正，达到阈值硬对齐
      this.syncLyricClock(false);
      this.setState({
        currentTime: this.currentTimeFrom(audio),
        duration: this.durationFrom(audio),
        buffered: this.bufferedFrom(audio),
      });
    });
    audio.addEventListener('loadedmetadata', () => {
      if (!isCurrent()) return;
      if (this.pendingSeek !== null) {
        try {
          audio.currentTime = this.pendingSeek;
        } catch {
          // 某些编码在 metadata 就绪前无法写入进度，忽略即可
        }
        this.pendingSeek = null;
      }
      this.syncLyricClock(true);
      this.setState({
        duration: this.durationFrom(audio),
        buffered: this.bufferedFrom(audio),
      });
    });
    audio.addEventListener('durationchange', () => {
      if (!isCurrent()) return;
      this.setState({ duration: this.durationFrom(audio) });
    });
    audio.addEventListener('progress', () => {
      if (!isCurrent()) return;
      this.setState({ buffered: this.bufferedFrom(audio) });
    });
    audio.addEventListener('waiting', () => {
      if (!isCurrent()) return;
      // 缓冲卡顿：冻结歌词时钟，避免 UI 继续向前空跑
      this.clockStalled = true;
      this.syncLyricClock(false, false);
      this.setState({ isLoading: true });
    });
    audio.addEventListener('stalled', () => {
      if (!isCurrent()) return;
      this.clockStalled = true;
      this.syncLyricClock(false, false);
    });
    audio.addEventListener('playing', () => {
      if (!isCurrent()) return;
      // 暂停恢复 / 卡顿结束：以当前音频时间为准硬对齐
      this.clockStalled = false;
      this.syncLyricClock(true);
      this.setState({ isLoading: false, isPlaying: true });
    });
    audio.addEventListener('seeking', () => {
      if (!isCurrent()) return;
      this.syncLyricClock(true);
    });
    audio.addEventListener('seeked', () => {
      if (!isCurrent()) return;
      this.syncLyricClock(true);
    });
    audio.addEventListener('ratechange', () => {
      if (!isCurrent()) return;
      const nextRate = normalizePlaybackRate(audio.playbackRate, this.state.playbackRate);
      if (nextRate !== this.state.playbackRate) this.setState({ playbackRate: nextRate });
      this.syncLyricClock(true);
    });
    audio.addEventListener('canplay', () => {
      if (!isCurrent()) return;
      this.setState({ isLoading: false });
    });
    audio.addEventListener('ended', () => {
      if (!isCurrent()) return;
      this.clockStalled = false;
      this.syncLyricClock(false, false);
      this.handleEnded();
    });
    audio.addEventListener('error', () => {
      if (!isCurrent()) return;
      this.syncLyricClock(false, false);
      this.setState({
        isPlaying: false,
        isLoading: false,
        error: '音频加载失败，请检查音源或稍后重试。',
      });
    });
    return audio;
  }

  private currentTimeFrom(audio: HTMLAudioElement): number {
    return Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
  }

  private durationFrom(audio: HTMLAudioElement): number {
    if (Number.isFinite(audio.duration) && audio.duration > 0) return audio.duration;
    return (this.state.currentSong?.duration ?? 0) / 1000;
  }

  private bufferedFrom(audio: HTMLAudioElement): number {
    try {
      if (audio.buffered.length > 0) return audio.buffered.end(audio.buffered.length - 1);
    } catch {
      // ignore
    }
    return 0;
  }

  private applyVolume(): void {
    if (!this.audio) return;
    this.audio.volume = this.state.muted ? 0 : this.state.volume;
  }

  /**
   * 用一次音频采样校正歌词时钟。
   * @param discontinuity seek / 暂停恢复 / 卡顿结束 / 倍速变化 / 切歌等明确断点
   * @param runningOverride 覆盖“是否连续推进”的判断（暂停、缓冲时传 false）
   */
  private syncLyricClock(discontinuity = false, runningOverride?: boolean): void {
    const perfMs = nowPerf();
    const audio = this.audio;
    if (
      !audio ||
      !this.loadedSongId ||
      this.loadedSongId !== this.state.currentSong?.id
    ) {
      this.lyricClock.sample({
        audioMs: Math.max(0, this.state.currentTime * 1000),
        perfMs,
        rate: this.state.playbackRate,
        running: false,
        discontinuity,
      });
      return;
    }
    const rate = normalizePlaybackRate(audio.playbackRate, this.state.playbackRate);
    const running =
      runningOverride ??
      (!audio.paused && !audio.ended && !this.clockStalled && audio.readyState >= 2);
    this.lyricClock.sample({
      audioMs: Math.max(0, this.currentTimeFrom(audio) * 1000),
      perfMs,
      rate,
      running,
      discontinuity,
    });
  }

  /** 供歌词等高频场景直接读取，避免 60fps 触发 React 更新 */
  getCurrentTime = (): number => {
    if (
      this.audio &&
      this.loadedSongId &&
      this.loadedSongId === this.state.currentSong?.id &&
      this.audio.readyState > 0
    ) {
      return this.currentTimeFrom(this.audio);
    }
    return this.state.currentTime;
  };

  /**
   * 歌词专用时间（毫秒）：以音频播放时间为真值，在 timeupdate 之间用 performance.now 平滑外推；
   * seek / 暂停恢复 / 卡顿 / 倍速 / 漂移由 AudioClock 校正，不会与声音错位。
   */
  getLyricTimeMs = (): number => this.lyricClock.project(nowPerf());

  /** 当前歌词时钟的硬对齐代数（seek / 恢复 / 倍速 / 硬校正时递增） */
  getLyricClockEpoch = (): number => this.lyricClock.epoch;

  private resetLyricClock(audioMs = 0, running = false): void {
    this.lyricClock.reset({
      audioMs: Math.max(0, audioMs),
      perfMs: nowPerf(),
      rate: this.state.playbackRate,
      running,
    });
  }

  private replaceCachedObjectUrl(next: string | null): void {
    if (this.cachedObjectUrl && this.cachedObjectUrl !== next) {
      URL.revokeObjectURL(this.cachedObjectUrl);
    }
    this.cachedObjectUrl = next;
  }

  // ---------------------------------------------------------------------------
  // 加载与播放
  // ---------------------------------------------------------------------------
  private async loadSong(song: Song, autoplay: boolean): Promise<void> {
    const token = (this.loadToken += 1);
    const audio = this.ensureAudio();
    this.loadedSongId = null;
    this.pendingSeek = null;
    this.clockStalled = false;
    // 切歌：歌词时钟归零并进入新的时间轴 epoch，旧歌曲的锚点不会污染新歌
    this.resetLyricClock(0, false);
    audio.pause();
    this.setState({
      currentSong: song,
      currentTime: 0,
      duration: song.duration / 1000,
      buffered: 0,
      isPlaying: false,
      isLoading: true,
      error: null,
    });

    try {
      const url = await getMusicAdapter().getStreamUrl(song.id, getSettings().quality);
      if (token !== this.loadToken) return;
      // 优先读取主进程磁盘音频缓存（Blob URL）；未命中则播放原地址并后台写入缓存
      const cachedObjectUrl = await readCachedAudioObjectUrl(song.id);
      if (token !== this.loadToken) {
        if (cachedObjectUrl) URL.revokeObjectURL(cachedObjectUrl);
        return;
      }
      const sourceUrl = cachedObjectUrl ?? url;
      if (!cachedObjectUrl) {
        cacheAudioInBackground(song.id, url, `${song.name}`);
      }
      this.loadedSongId = song.id;
      this.replaceCachedObjectUrl(cachedObjectUrl);
      audio.src = sourceUrl;
      audio.playbackRate = this.state.playbackRate;
      this.applyVolume();
      audio.load();
      this.resetLyricClock(0, false);
      if (autoplay) {
        await this.startPlayback(token);
      } else if (token === this.loadToken) {
        this.setState({ isLoading: false });
      }
    } catch (error) {
      if (token !== this.loadToken) return;
      const message = error instanceof Error ? error.message : '音频加载失败';
      this.setState({
        isLoading: false,
        isPlaying: false,
        error: `无法播放《${song.name}》：${message}`,
      });
    }
  }

  private async startPlayback(token: number): Promise<void> {
    const audio = this.ensureAudio();
    try {
      audio.playbackRate = this.state.playbackRate;
      this.applyVolume();
      await audio.play();
      if (token !== this.loadToken) return;
      this.setState({ isPlaying: true, isLoading: false, error: null });
    } catch (error) {
      if (token !== this.loadToken) return;
      const name = error instanceof Error ? error.name : '';
      if (name === 'AbortError') return;
      const message =
        name === 'NotAllowedError'
          ? '浏览器阻止了自动播放，请再次点击播放按钮。'
          : error instanceof Error
            ? error.message
            : '播放失败';
      this.setState({ isPlaying: false, isLoading: false, error: message });
    }
  }

  private handleEnded(): void {
    const { repeatMode } = this.state;
    if (repeatMode === 'one') {
      const audio = this.ensureAudio();
      try {
        audio.currentTime = 0;
      } catch {
        // ignore
      }
      // 单曲重播：回到 0 并重新建立时间轴锚点
      this.resetLyricClock(0, false);
      this.setState({ currentTime: 0 });
      void this.startPlayback(this.loadToken);
      return;
    }
    this.advance(true);
  }

  private advance(auto: boolean): void {
    const { queue, currentIndex, shuffle, repeatMode } = this.state;
    if (!queue.length) return;
    let nextIndex: number;
    if (shuffle && queue.length > 1) {
      do {
        nextIndex = Math.floor(Math.random() * queue.length);
      } while (nextIndex === currentIndex);
    } else if (currentIndex + 1 < queue.length) {
      nextIndex = currentIndex + 1;
    } else if (auto && repeatMode === 'off') {
      const audio = this.ensureAudio();
      this.setState({
        isPlaying: false,
        currentTime: this.durationFrom(audio),
      });
      return;
    } else {
      nextIndex = 0;
    }
    this.setState({ currentIndex: nextIndex });
    void this.loadSong(queue[nextIndex], true);
  }

  // ---------------------------------------------------------------------------
  // 对外操作
  // ---------------------------------------------------------------------------
  /** 清空队列并载入新列表，默认不自动播放（用于启动时恢复默认队列） */
  replaceQueue(songs: Song[], index = 0, label: string | null = null, autoplay = false): void {
    if (!songs.length) {
      this.clearQueue();
      return;
    }
    const safeIndex = clamp(index, 0, songs.length - 1);
    this.setState({
      queue: [...songs],
      currentIndex: safeIndex,
      queueLabel: label,
    });
    void this.loadSong(songs[safeIndex], autoplay);
  }

  /** 仅在当前没有任何歌曲时初始化队列，避免覆盖用户更早开始的操作 */
  replaceQueueIfEmpty(songs: Song[], index = 0, label: string | null = null): void {
    if (this.state.currentSong || !songs.length) return;
    this.replaceQueue(songs, index, label, false);
  }

  /** 从某个列表播放：替换队列并开始播放 */
  playFromList(songs: Song[], index = 0, label: string | null = null): void {
    if (!songs.length) return;
    const safeIndex = clamp(index, 0, songs.length - 1);
    this.setState({
      queue: [...songs],
      currentIndex: safeIndex,
      queueLabel: label,
    });
    void this.loadSong(songs[safeIndex], true);
  }

  /** 播放单曲：若已在当前队列中则直接切歌，否则插入到当前歌曲之后 */
  playSong(song: Song, options?: { queue?: Song[]; label?: string | null }): void {
    if (options?.queue?.length) {
      const list = options.queue;
      const index = Math.max(0, list.findIndex((item) => item.id === song.id));
      this.playFromList(list, index, options.label ?? null);
      return;
    }
    const { queue, currentIndex } = this.state;
    const existing = queue.findIndex((item) => item.id === song.id);
    if (existing >= 0) {
      this.setState({ currentIndex: existing });
      void this.loadSong(queue[existing], true);
      return;
    }
    if (!queue.length || currentIndex < 0) {
      this.playFromList([song], 0, null);
      return;
    }
    const nextQueue = [...queue];
    nextQueue.splice(currentIndex + 1, 0, song);
    this.setState({ queue: nextQueue, currentIndex: currentIndex + 1 });
    void this.loadSong(song, true);
  }

  playAt(index: number): void {
    const song = this.state.queue[index];
    if (!song) return;
    this.setState({ currentIndex: index });
    void this.loadSong(song, true);
  }

  play(): void {
    const { currentSong } = this.state;
    if (!currentSong) return;
    const audio = this.ensureAudio();
    if (this.loadedSongId !== currentSong.id || !audio.src) {
      void this.loadSong(currentSong, true);
      return;
    }
    void this.startPlayback(this.loadToken);
  }

  pause(): void {
    this.clockStalled = false;
    if (this.audio) this.audio.pause();
    // 立即以音频当前位置冻结歌词时钟（pause 事件随后也会再次校准）
    this.syncLyricClock(false, false);
    this.setState({ isPlaying: false, currentTime: this.getCurrentTime() });
  }

  toggle(): void {
    if (this.state.isPlaying) this.pause();
    else this.play();
  }

  next(): void {
    this.advance(false);
  }

  prev(): void {
    const { queue, currentIndex, repeatMode } = this.state;
    if (!queue.length) return;
    if (this.getCurrentTime() > 3) {
      this.seek(0);
      return;
    }
    let target = currentIndex - 1;
    if (target < 0) {
      target = repeatMode === 'all' ? queue.length - 1 : 0;
    }
    if (target === currentIndex) {
      this.seek(0);
      return;
    }
    this.setState({ currentIndex: target });
    void this.loadSong(queue[target], true);
  }

  seek(seconds: number): void {
    const fallbackDuration = (this.state.currentSong?.duration ?? 0) / 1000;
    const duration =
      Number.isFinite(this.state.duration) && this.state.duration > 0
        ? this.state.duration
        : fallbackDuration;
    const target = clamp(seconds, 0, Math.max(0, duration));
    const audio = this.audio;
    const isCurrent = Boolean(audio && this.loadedSongId === this.state.currentSong?.id);
    if (audio && isCurrent && audio.readyState > 0) {
      try {
        audio.currentTime = target;
      } catch {
        this.pendingSeek = target;
      }
    } else {
      this.pendingSeek = target;
    }
    // seek：歌词时钟立即硬对齐到目标时间（随后的 seeking / seeked 事件会以音频真值再次锚定）
    const audioRunning = Boolean(
      audio &&
        isCurrent &&
        !audio.paused &&
        !audio.ended &&
        !this.clockStalled &&
        audio.readyState >= 2,
    );
    this.lyricClock.sample({
      audioMs: target * 1000,
      perfMs: nowPerf(),
      rate: audio ? normalizePlaybackRate(audio.playbackRate, this.state.playbackRate) : this.state.playbackRate,
      running: audioRunning,
      discontinuity: true,
    });
    this.setState({ currentTime: target });
  }

  seekBy(delta: number): void {
    this.seek(this.getCurrentTime() + delta);
  }

  setVolume(value: number): void {
    const volume = clamp(value, 0, 1);
    if (volume > 0) this.lastAudibleVolume = volume;
    this.setState({ volume, muted: volume === 0 ? true : false });
    this.applyVolume();
  }

  toggleMute(): void {
    // 音量为 0 时点「取消静音」需要恢复到上一次可听音量，否则会停在无声状态
    if (this.state.muted || this.state.volume === 0) {
      const nextVolume = this.state.volume > 0 ? this.state.volume : this.lastAudibleVolume;
      this.setState({ muted: false, volume: nextVolume });
    } else {
      this.setState({ muted: true });
    }
    this.applyVolume();
  }

  /** 设置播放倍速：同步到音频元素并让歌词时钟以新倍速重新锚定 */
  setPlaybackRate(value: number): number {
    const rate = normalizePlaybackRate(
      clamp(value, MIN_PLAYBACK_RATE, MAX_PLAYBACK_RATE),
      this.state.playbackRate,
    );
    if (rate === this.state.playbackRate) return rate;
    this.setState({ playbackRate: rate });
    if (this.audio) {
      try {
        this.audio.playbackRate = rate;
      } catch {
        // 某些环境不支持修改倍速，忽略即可
      }
    }
    this.syncLyricClock(true);
    return rate;
  }

  /** 在预设档位间循环切换（1× → 1.25× → 1.5× → 0.75× → 1×） */
  cyclePlaybackRate(): number {
    const current = this.state.playbackRate;
    const index = PLAYBACK_RATES.findIndex((rate) => Math.abs(rate - current) < 0.001);
    const next = PLAYBACK_RATES[(index + 1) % PLAYBACK_RATES.length];
    return this.setPlaybackRate(next);
  }

  cycleRepeat(): RepeatMode {
    const order: RepeatMode[] = ['off', 'all', 'one'];
    const nextMode = order[(order.indexOf(this.state.repeatMode) + 1) % order.length];
    this.setState({ repeatMode: nextMode });
    return nextMode;
  }

  setRepeatMode(mode: RepeatMode): void {
    if (this.state.repeatMode === mode) return;
    this.setState({ repeatMode: mode });
  }

  /** 设置面板保存后立即应用默认音量 / 循环模式（不影响当前播放进度） */
  applyPlaybackDefaults(defaults: { volume?: number; repeatMode?: RepeatMode }): void {
    if (typeof defaults.volume === 'number') {
      const volume = clamp(defaults.volume, 0, 1);
      if (volume > 0) this.lastAudibleVolume = volume;
      this.setState({ volume, muted: volume === 0 });
      this.applyVolume();
    }
    if (defaults.repeatMode) this.setState({ repeatMode: defaults.repeatMode });
  }

  toggleShuffle(): boolean {
    const shuffle = !this.state.shuffle;
    this.setState({ shuffle });
    return shuffle;
  }

  /** 下一首播放 */
  enqueueNext(song: Song): void {
    const { queue, currentIndex } = this.state;
    if (!queue.length || currentIndex < 0) {
      this.playFromList([song], 0, null);
      return;
    }
    const nextQueue = [...queue];
    nextQueue.splice(currentIndex + 1, 0, song);
    // 队列索引不变，新歌排在当前歌曲之后
    this.setState({ queue: nextQueue, queueLabel: nextQueue.length === 1 ? null : this.state.queueLabel });
  }

  /** 加入队列末尾 */
  enqueue(song: Song): void {
    const { queue } = this.state;
    if (!queue.length) {
      this.setState({ queue: [song] });
      return;
    }
    this.setState({ queue: [...queue, song] });
  }

  removeFromQueue(index: number): void {
    const { queue, currentIndex, isPlaying } = this.state;
    if (index < 0 || index >= queue.length) return;
    if (index === currentIndex) {
      if (queue.length === 1) {
        this.clearQueue();
        return;
      }
      const nextIndex = index < queue.length - 1 ? index : index - 1;
      const nextQueue = queue.filter((_, i) => i !== index);
      const target = Math.min(nextIndex, nextQueue.length - 1);
      this.setState({ queue: nextQueue, currentIndex: target });
      void this.loadSong(nextQueue[target], isPlaying);
      return;
    }
    const nextQueue = queue.filter((_, i) => i !== index);
    this.setState({
      queue: nextQueue,
      currentIndex: index < currentIndex ? currentIndex - 1 : currentIndex,
    });
  }

  clearUpcoming(): void {
    const { queue, currentIndex } = this.state;
    if (currentIndex < 0) return;
    this.setState({ queue: queue.slice(0, currentIndex + 1) });
  }

  clearQueue(): void {
    this.loadToken += 1;
    this.loadedSongId = null;
    this.clockStalled = false;
    if (this.audio) {
      this.audio.pause();
      this.audio.removeAttribute('src');
      this.audio.load();
    }
    this.replaceCachedObjectUrl(null);
    this.resetLyricClock(0, false);
    this.setState({
      currentSong: null,
      queue: [],
      currentIndex: -1,
      queueLabel: null,
      isPlaying: false,
      isLoading: false,
      currentTime: 0,
      duration: 0,
      buffered: 0,
      error: null,
    });
  }
}

export const player = new PlayerEngine();

/** 精准订阅播放状态；selector 应返回原始值或稳定引用，避免每次生成新对象 */
export function usePlayer<T>(selector: (state: PlayerState) => T): T {
  return useSyncExternalStore(
    player.subscribe,
    () => selector(player.getState()),
    () => selector(player.getState()),
  );
}
