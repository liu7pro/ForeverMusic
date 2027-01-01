import { useSyncExternalStore } from 'react';
import type { Song } from '@/data/types';
import { getMusicAdapter } from '@/data/adapter';

export type RepeatMode = 'off' | 'all' | 'one';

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
  repeatMode: 'all',
  shuffle: false,
  error: null,
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * 全局唯一播放引擎：
 * - 整个应用只创建一个 HTMLAudioElement，避免多实例与重复解码；
 * - 状态通过外部 store + useSyncExternalStore 精准订阅，进度更新不会让整棵组件树重渲染；
 * - 切歌通过递增 token 丢弃过期异步结果，避免快速切歌时旧音频覆盖新状态。
 */
export class PlayerEngine {
  private state: PlayerState = { ...INITIAL_STATE };
  private listeners = new Set<() => void>();
  private audio: HTMLAudioElement | null = null;
  private loadToken = 0;
  private loadedSongId: string | null = null;
  private pendingSeek: number | null = null;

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
    this.audio = audio;

    audio.addEventListener('play', () => {
      if (this.loadedSongId !== this.state.currentSong?.id) return;
      this.setState({ isPlaying: true, error: null });
    });
    audio.addEventListener('pause', () => {
      if (this.loadedSongId !== this.state.currentSong?.id) return;
      this.setState({ isPlaying: false, currentTime: this.currentTimeFrom(audio) });
    });
    audio.addEventListener('timeupdate', () => {
      if (this.loadedSongId !== this.state.currentSong?.id) return;
      this.setState({
        currentTime: this.currentTimeFrom(audio),
        duration: this.durationFrom(audio),
        buffered: this.bufferedFrom(audio),
      });
    });
    audio.addEventListener('loadedmetadata', () => {
      if (this.loadedSongId !== this.state.currentSong?.id) return;
      if (this.pendingSeek !== null) {
        try {
          audio.currentTime = this.pendingSeek;
        } catch {
          // 某些编码在 metadata 就绪前无法写入进度，忽略即可
        }
        this.pendingSeek = null;
      }
      this.setState({
        duration: this.durationFrom(audio),
        buffered: this.bufferedFrom(audio),
      });
    });
    audio.addEventListener('durationchange', () => {
      if (this.loadedSongId !== this.state.currentSong?.id) return;
      this.setState({ duration: this.durationFrom(audio) });
    });
    audio.addEventListener('progress', () => {
      if (this.loadedSongId !== this.state.currentSong?.id) return;
      this.setState({ buffered: this.bufferedFrom(audio) });
    });
    audio.addEventListener('waiting', () => {
      if (this.loadedSongId !== this.state.currentSong?.id) return;
      this.setState({ isLoading: true });
    });
    audio.addEventListener('playing', () => {
      if (this.loadedSongId !== this.state.currentSong?.id) return;
      this.setState({ isLoading: false, isPlaying: true });
    });
    audio.addEventListener('canplay', () => {
      if (this.loadedSongId !== this.state.currentSong?.id) return;
      this.setState({ isLoading: false });
    });
    audio.addEventListener('ended', () => {
      if (this.loadedSongId !== this.state.currentSong?.id) return;
      this.handleEnded();
    });
    audio.addEventListener('error', () => {
      if (this.loadedSongId !== this.state.currentSong?.id) return;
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

  // ---------------------------------------------------------------------------
  // 加载与播放
  // ---------------------------------------------------------------------------
  private async loadSong(song: Song, autoplay: boolean): Promise<void> {
    const token = (this.loadToken += 1);
    const audio = this.ensureAudio();
    this.loadedSongId = null;
    this.pendingSeek = null;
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
      const url = await getMusicAdapter().getStreamUrl(song.id);
      if (token !== this.loadToken) return;
      this.loadedSongId = song.id;
      audio.src = url;
      this.applyVolume();
      audio.load();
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
    if (this.audio) this.audio.pause();
    this.setState({ isPlaying: false });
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
    if (audio && this.loadedSongId === this.state.currentSong?.id && audio.readyState > 0) {
      try {
        audio.currentTime = target;
      } catch {
        this.pendingSeek = target;
      }
    } else {
      this.pendingSeek = target;
    }
    this.setState({ currentTime: target });
  }

  seekBy(delta: number): void {
    this.seek(this.getCurrentTime() + delta);
  }

  setVolume(value: number): void {
    const volume = clamp(value, 0, 1);
    this.setState({ volume, muted: volume === 0 ? true : false });
    this.applyVolume();
  }

  toggleMute(): void {
    this.setState({ muted: !this.state.muted });
    this.applyVolume();
  }

  cycleRepeat(): RepeatMode {
    const order: RepeatMode[] = ['off', 'all', 'one'];
    const nextMode = order[(order.indexOf(this.state.repeatMode) + 1) % order.length];
    this.setState({ repeatMode: nextMode });
    return nextMode;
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
    if (this.audio) {
      this.audio.pause();
      this.audio.removeAttribute('src');
      this.audio.load();
    }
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
