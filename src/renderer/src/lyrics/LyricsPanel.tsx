import { cx } from '@/lib/format';
import { Icon } from '@/components/Icon';
import { useSettings } from '@/store/settings';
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
  const settings = useSettings();

  return (
    <div
      className={cx('lyrics-panel', `lyrics-panel--${mode}`, className)}
      data-lyric-size={settings.lyricFontSize}
    >
      {snapshot.kind === 'success' && snapshot.parsed.kind === 'synced' && (
        <div className="lyrics-meta">
          <div className="lyrics-meta-badges">
            <span className={cx('lyrics-badge', snapshot.parsed.wordSynced && 'lyrics-badge--accent')}>
              <Icon name="lyrics" size={14} />
              {snapshot.parsed.wordSynced ? '逐字歌词' : '逐行歌词'}
            </span>
            {settings.showTranslation && snapshot.parsed.hasTranslation && (
              <span className="lyrics-badge">翻译</span>
            )}
            {settings.showRomaji && snapshot.parsed.hasRomaji && (
              <span className="lyrics-badge">罗马音</span>
            )}
            {snapshot.timeShiftMs !== undefined && Math.abs(snapshot.timeShiftMs) >= 1 && (
              <span
                className="lyrics-badge lyrics-badge--cache"
                title={`候选歌词与基准版本一致，时间轴已自动平移 ${snapshot.timeShiftMs > 0 ? '+' : ''}${snapshot.timeShiftMs} ms 对齐`}
              >
                <Icon name="timer" size={13} />
                已对齐时间 {snapshot.timeShiftMs > 0 ? '+' : ''}
                {(snapshot.timeShiftMs / 1000).toFixed(2)}s
              </span>
            )}
            {snapshot.versionsCompared !== undefined && snapshot.versionsCompared > 1 && (
              <span
                className="lyrics-badge"
                title={`多版本歌词校验：共比较 ${snapshot.versionsCompared} 个候选版本并选优`}
              >
                <Icon name="checkCircle" size={13} />
                已校验 {snapshot.versionsCompared} 个版本
              </span>
            )}
            {snapshot.degraded && (
              <span
                className="lyrics-badge lyrics-badge--warn"
                title={`主接口不可用，已自动降级到「${snapshot.providerLabel}」；${snapshot.providers
                  .filter((provider) => provider.attempted)
                  .map((provider) => {
                    const outcome = provider.hit
                      ? '命中'
                      : provider.empty
                        ? '空结果'
                        : provider.error
                          ? `${provider.error.code === 'TIMEOUT' ? '超时' : '失败'}：${provider.error.message}`
                          : '未命中';
                    return `${provider.providerLabel}：${outcome} · ${Math.round(provider.durationMs)}ms`;
                  })
                  .join('；')}`}
              >
                <Icon name="cloudOff" size={13} />
                已降级 · {snapshot.providerLabel}
              </span>
            )}
            {mode === 'full' && snapshot.fromCache && (
              <span
                className={cx('lyrics-badge', snapshot.stale ? 'lyrics-badge--warn' : 'lyrics-badge--cache')}
                title={
                  snapshot.stale
                    ? '歌词缓存已过期，重新请求失败，正在沿用上次缓存的原始文本与解析结果'
                    : `来自歌曲缓存（原始文本 + 解析结果），上次来源「${snapshot.providerLabel}」，请求耗时 ${snapshot.totalMs} ms`
                }
              >
                <Icon name={snapshot.stale ? 'timer' : 'history'} size={13} />
                {snapshot.stale ? '旧缓存兜底' : '缓存命中'}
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
            providers={snapshot.providers}
            totalMs={snapshot.totalMs}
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
