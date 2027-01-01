import { useEffect, useState, type CSSProperties } from 'react';
import type { AlbumTone } from '@/lib/palette';
import type { Album } from '@/data/types';
import { cx, formatClock, formatPlaybackRate } from '@/lib/format';
import { player, usePlayer } from '@/store/player';
import { Icon } from './Icon';
import { Slider } from './Slider';

interface ImmersiveBackdropProps {
  cover: string;
  tone: AlbumTone;
}

/** 播放页 / 歌词页共用的沉浸式背景：用专辑封面本身生成柔和的动态感色调 */
export function ImmersiveBackdrop({ cover, tone }: ImmersiveBackdropProps) {
  return (
    <div className="immersive-bg" aria-hidden="true">
      {cover && <img className="immersive-bg-image" src={cover} alt="" draggable={false} />}
      <span className="immersive-bg-tint" />
      <span
        className="immersive-bg-glow"
        style={{ ['--tone-a' as string]: tone.a, ['--tone-b' as string]: tone.b } as CSSProperties}
      />
    </div>
  );
}

interface TransportBarProps {
  variant?: 'full' | 'compact';
}

/** 沉浸式播放控制条：进度拖动 seek、上一首/下一首、播放暂停、随机 / 循环、音量 */
export function TransportBar({ variant = 'full' }: TransportBarProps) {
  const currentSongId = usePlayer((state) => state.currentSong?.id);
  const currentTime = usePlayer((state) => state.currentTime);
  const duration = usePlayer((state) => state.duration);
  const buffered = usePlayer((state) => state.buffered);
  const isPlaying = usePlayer((state) => state.isPlaying);
  const isLoading = usePlayer((state) => state.isLoading);
  const volume = usePlayer((state) => state.volume);
  const muted = usePlayer((state) => state.muted);
  const shuffle = usePlayer((state) => state.shuffle);
  const repeatMode = usePlayer((state) => state.repeatMode);
  const playbackRate = usePlayer((state) => state.playbackRate);
  const [seekPreview, setSeekPreview] = useState<number | null>(null);

  useEffect(() => {
    setSeekPreview(null);
  }, [currentSongId]);

  const songDuration = usePlayer((state) => state.currentSong?.duration ?? 0) / 1000;
  const durationSafe = duration > 0 ? duration : songDuration;
  const displayTime = Math.min(seekPreview ?? currentTime, durationSafe || currentTime);

  const repeatLabel =
    repeatMode === 'one' ? '单曲循环' : repeatMode === 'all' ? '列表循环' : '循环关闭';
  const nextRepeatLabel =
    repeatMode === 'off' ? '列表循环' : repeatMode === 'all' ? '单曲循环' : '关闭循环';

  return (
    <div className={cx('transport', `transport--${variant}`)}>
      <div className="transport-progress">
        <span className="transport-time">{formatClock(displayTime)}</span>
        <Slider
          value={displayTime}
          min={0}
          max={Math.max(durationSafe, 1)}
          buffered={buffered}
          onChange={(value) => setSeekPreview(value)}
          onCommit={(value) => {
            player.seek(value);
            setSeekPreview(null);
          }}
          ariaLabel="播放进度"
          valueText={`${formatClock(displayTime)} / ${formatClock(durationSafe)}`}
          tone="light"
          size="md"
          className="transport-slider"
        />
        <span className="transport-time">{formatClock(durationSafe)}</span>
      </div>

      <div className="transport-row">
        {variant === 'full' ? (
          <div className="transport-side transport-side--left">
            <button
              type="button"
              className={cx('transport-toggle', shuffle && 'is-on')}
              aria-pressed={shuffle}
              aria-label={shuffle ? '关闭随机播放' : '开启随机播放'}
              title={shuffle ? '随机播放：已开启' : '随机播放：已关闭'}
              onClick={() => player.toggleShuffle()}
            >
              <Icon name="shuffle" size={19} />
            </button>
            <button
              type="button"
              className={cx('transport-toggle', repeatMode !== 'off' && 'is-on')}
              aria-label={`${repeatLabel}，点击切换为${nextRepeatLabel}`}
              title={`循环模式：${repeatLabel}（点击切换为${nextRepeatLabel}）`}
              onClick={() => player.cycleRepeat()}
            >
              <Icon name={repeatMode === 'one' ? 'repeatOne' : 'repeat'} size={19} />
            </button>
            <button
              type="button"
              className={cx('transport-toggle', 'transport-toggle--rate', playbackRate !== 1 && 'is-on')}
              aria-label={`播放速度 ${formatPlaybackRate(playbackRate)}，点击切换`}
              title={`播放速度：${formatPlaybackRate(playbackRate)}（点击切换）`}
              onClick={() => player.cyclePlaybackRate()}
            >
              {formatPlaybackRate(playbackRate)}
            </button>
          </div>
        ) : (
          <div className="transport-side transport-side--spacer" />
        )}

        <div className="transport-main">
          <button type="button" className="transport-skip" onClick={() => player.prev()} aria-label="上一首" title="上一首">
            <Icon name="skipPrev" size={30} />
          </button>
          <button
            type="button"
            className="transport-play"
            onClick={() => player.toggle()}
            aria-label={isPlaying ? '暂停' : '播放'}
            title={isPlaying ? '暂停（空格）' : '播放（空格）'}
          >
            {isLoading && !isPlaying ? (
              <span className="spinner spinner--dark" aria-hidden="true" />
            ) : (
              <Icon name={isPlaying ? 'pause' : 'play'} size={26} />
            )}
          </button>
          <button type="button" className="transport-skip" onClick={() => player.next()} aria-label="下一首" title="下一首">
            <Icon name="skipNext" size={30} />
          </button>
        </div>

        {variant === 'full' ? (
          <div className="transport-side transport-side--right">
            <button
              type="button"
              className="transport-toggle transport-toggle--plain"
              aria-label={muted || volume === 0 ? '取消静音' : '静音'}
              title={muted || volume === 0 ? '取消静音' : '静音'}
              onClick={() => player.toggleMute()}
            >
              <Icon
                name={muted || volume === 0 ? 'volumeOff' : volume < 0.5 ? 'volumeLow' : 'volumeHigh'}
                size={19}
              />
            </button>
            <Slider
              value={muted ? 0 : volume}
              min={0}
              max={1}
              step={0.01}
              onChange={(value) => player.setVolume(value)}
              ariaLabel="音量"
              valueText={`${Math.round((muted ? 0 : volume) * 100)}%`}
              tone="light"
              size="sm"
              className="transport-volume"
            />
          </div>
        ) : (
          <div className="transport-side transport-side--spacer" />
        )}
      </div>
    </div>
  );
}

export function albumLabel(album: Album | undefined): string {
  return album?.name ?? '未知专辑';
}
