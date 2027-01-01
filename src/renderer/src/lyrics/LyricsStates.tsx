import type { LyricsProviderReport } from '@shared/lyrics';
import { cx } from '@/lib/format';
import { Icon } from '@/components/Icon';
import type { LyricsErrorInfo } from './useLyrics';

interface ModeProps {
  mode: 'full' | 'preview';
}

export function LyricsLoading({ mode }: ModeProps) {
  const widths = mode === 'preview' ? [58, 82, 68, 74, 48] : [56, 84, 66, 78, 52, 72, 62];
  return (
    <div className={cx('lyrics-state lyrics-loading', `lyrics-state--${mode}`)} aria-busy="true" aria-live="polite">
      <div className="lyrics-loading-status">
        <span className="lyrics-loading-dot" aria-hidden="true" />
        <span>歌词正在赶来</span>
      </div>
      <div className="lyrics-skeleton" aria-hidden="true">
        {widths.map((width, index) => (
          <span
            key={index}
            className={cx('lyrics-skeleton-line', index === Math.floor(widths.length / 2) && 'is-featured')}
            style={{ width: `${width}%`, animationDelay: `${index * 90}ms` }}
          />
        ))}
      </div>
    </div>
  );
}

export function lyricErrorMessage(error: LyricsErrorInfo): string {
  switch (error.code) {
    case 'TIMEOUT':
      return '歌词接口响应超时。我们已自动重试并切换备用线路，稍后再试一次吧。';
    case 'NETWORK':
      return '网络似乎开了小差。请检查连接，或确认自建歌词 API 服务正在运行。';
    case 'UPSTREAM':
      return '歌词接口暂时不可用，备用线路也没有找到歌词。稍后再试一次吧。';
    case 'ABORTED':
      return '歌词请求被取消了，点击下方按钮重新加载。';
    default:
      return '加载歌词时遇到了一点小问题，请稍后重试。';
  }
}

interface ErrorProps extends ModeProps {
  error: LyricsErrorInfo;
  attempts: number;
  providers?: LyricsProviderReport[];
  totalMs?: number;
  onRetry: () => void;
}

function sourceOutcome(provider: LyricsProviderReport): string {
  if (provider.hit) return '命中';
  if (provider.empty) return '空结果';
  if (provider.error?.code === 'TIMEOUT') return '超时';
  if (provider.error?.code === 'NETWORK') return '网络错误';
  if (provider.error?.code === 'ABORTED') return '已取消';
  return '失败';
}

export function LyricsErrorState({ error, attempts, providers, totalMs, onRetry, mode }: ErrorProps) {
  const attemptedProviders = (providers ?? []).filter((provider) => provider.attempted);
  return (
    <div className={cx('lyrics-state lyrics-error', `lyrics-state--${mode}`)} role="alert">
      <div className="lyrics-state-icon lyrics-state-icon--error" aria-hidden="true">
        <Icon name="cloudOff" size={mode === 'preview' ? 26 : 34} />
      </div>
      <h3 className="lyrics-state-title">歌词没有赶上节拍</h3>
      <p className="lyrics-state-desc">{lyricErrorMessage(error)}</p>
      {mode === 'full' && (
        <p className="lyrics-error-detail">
          {attempts > 0 ? `已尝试 ${attempts} 次` : '未发出请求'}
          {typeof totalMs === 'number' && totalMs > 0 ? ` · 共耗时 ${Math.round(totalMs)} ms` : ''} · {error.message}
        </p>
      )}
      {mode === 'full' && attemptedProviders.length > 0 && (
        <ul className="lyrics-source-trace" aria-label="歌词源尝试记录">
          {attemptedProviders.map((provider) => (
            <li
              key={provider.providerId}
              className={cx('lyrics-source-trace-item', provider.hit ? 'is-hit' : provider.empty ? 'is-empty' : 'is-fail')}
            >
              <span className="lyrics-source-trace-name">{provider.providerLabel}</span>
              <span className="lyrics-source-trace-meta">
                {sourceOutcome(provider)} · {provider.attempts} 次 · {Math.round(provider.durationMs)} ms
              </span>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="btn btn--filled lyrics-retry-btn" onClick={onRetry}>
        <Icon name="refresh" size={18} />
        <span>重新加载</span>
      </button>
    </div>
  );
}

export function LyricsInstrumental({ mode }: ModeProps) {
  return (
    <div className={cx('lyrics-state lyrics-instrumental', `lyrics-state--${mode}`)}>
      <div className="instrumental-art" aria-hidden="true">
        <div className="instrumental-disc">
          <span className="instrumental-ring instrumental-ring--1" />
          <span className="instrumental-ring instrumental-ring--2" />
          <span className="instrumental-label" />
        </div>
        <div className="instrumental-bars">
          <i />
          <i />
          <i />
          <i />
          <i />
        </div>
      </div>
      <h3 className="lyrics-state-title">纯音乐，请欣赏</h3>
      <p className="lyrics-state-desc">这首歌没有歌词，把耳朵交给旋律。</p>
      <span className="lyrics-state-tag">
        <Icon name="headphones" size={15} />
        器乐 · 无歌词
      </span>
    </div>
  );
}

export function LyricsEmpty({ mode }: ModeProps) {
  return (
    <div className={cx('lyrics-state lyrics-empty', `lyrics-state--${mode}`)}>
      <div className="lyrics-state-icon" aria-hidden="true">
        <Icon name="musicNote" size={mode === 'preview' ? 26 : 34} />
      </div>
      <h3 className="lyrics-state-title">暂无歌词</h3>
      <p className="lyrics-state-desc">这首歌还没有歌词。换一首听听，或稍后再回来看看。</p>
    </div>
  );
}

interface UnsyncedProps extends ModeProps {
  text: string;
}

export function LyricsUnsynced({ text, mode }: UnsyncedProps) {
  return (
    <div className={cx('lyrics-state lyrics-unsynced', `lyrics-state--${mode}`)}>
      <span className="lyrics-state-tag">
        <Icon name="info" size={15} />
        未同步歌词 · 暂无时间轴
      </span>
      <div className="lyrics-unsynced-text">
        {text.split('\n').map((line, index) => (
          <p key={index}>{line}</p>
        ))}
      </div>
    </div>
  );
}
