import { cx } from '@/lib/format';
import { Icon } from '@/components/Icon';
import { LyricsStage } from './LyricsStage';
import {
  LyricsEmpty,
  LyricsErrorState,
  LyricsInstrumental,
  LyricsLoading,
  LyricsUnsynced,
} from './LyricsStates';
import { useLyrics } from './useLyrics';

interface LyricsPanelProps {
  songId: string | null;
  mode: 'full' | 'preview';
  className?: string;
}

/**
 * 歌词模块的统一入口：负责加载状态机与状态分发，渲染交给 LyricsStage / 状态组件。
 * 播放页预览与歌词页共用同一组件与缓存，切歌时由 useLyrics + key 自动重置。
 */
export function LyricsPanel({ songId, mode, className }: LyricsPanelProps) {
  const { snapshot, retry } = useLyrics(songId);

  return (
    <div className={cx('lyrics-panel', `lyrics-panel--${mode}`, className)}>
      {snapshot.kind === 'success' && snapshot.parsed.kind === 'synced' && (
        <div className="lyrics-meta">
          <div className="lyrics-meta-badges">
            <span className={cx('lyrics-badge', snapshot.parsed.wordSynced && 'lyrics-badge--accent')}>
              <Icon name="lyrics" size={14} />
              {snapshot.parsed.wordSynced ? '逐字歌词' : '逐行歌词'}
            </span>
            {snapshot.parsed.hasTranslation && <span className="lyrics-badge">翻译</span>}
            {snapshot.parsed.hasRomaji && <span className="lyrics-badge">罗马音</span>}
            {snapshot.degraded && (
              <span
                className="lyrics-badge lyrics-badge--warn"
                title={`主接口不可用，已自动降级到「${snapshot.providerLabel}」`}
              >
                <Icon name="cloudOff" size={13} />
                已降级 · {snapshot.providerLabel}
              </span>
            )}
          </div>
          {mode === 'full' && (
            <span className="lyrics-hint">点击歌词跳转 · 滚动停止 4 秒后自动回到当前</span>
          )}
        </div>
      )}

      <div className="lyrics-panel-body">
        {snapshot.kind === 'loading' && <LyricsLoading mode={mode} />}
        {snapshot.kind === 'error' && (
          <LyricsErrorState
            error={snapshot.error}
            attempts={snapshot.attempts}
            onRetry={retry}
            mode={mode}
          />
        )}
        {snapshot.kind === 'success' && (
          <>
            {snapshot.parsed.kind === 'synced' && (
              <LyricsStage
                key={`${snapshot.songId}-${snapshot.parsed.format}-${snapshot.parsed.lines.length}`}
                parsed={snapshot.parsed}
                mode={mode}
              />
            )}
            {snapshot.parsed.kind === 'instrumental' && <LyricsInstrumental mode={mode} />}
            {snapshot.parsed.kind === 'empty' && <LyricsEmpty mode={mode} />}
            {snapshot.parsed.kind === 'unsynced' && (
              <LyricsUnsynced text={snapshot.parsed.plainText} mode={mode} />
            )}
          </>
        )}
      </div>
    </div>
  );
}
