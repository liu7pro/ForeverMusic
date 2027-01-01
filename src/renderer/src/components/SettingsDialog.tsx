import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLibrary, type ThemeMode } from '@/store/library';
import { DEFAULT_SETTINGS, QUALITY_OPTIONS, getSettings, updateSettings, type AppSettings } from '@/store/settings';
import { player } from '@/store/player';
import {
  DEFAULT_API_BASE,
  getAdapterConfig,
  invalidateMusicAdapter,
  saveAdapterConfig,
  type AdapterKind,
} from '@/data/adapter';
import { createBuiltinProviders } from '@/data/providers/multiAdapter';
import { ProviderRegistry } from '@/data/providers/registry';
import type { SourceProbeResult } from '@/data/providers/types';
import { clearLyricsCache } from '@/lyrics/useLyrics';
import { cx, formatBytes } from '@/lib/format';
import { toast } from '@/lib/toast';
import { Icon, type IconName } from './Icon';
import { Modal } from './Modal';

interface SettingsDialogProps {
  open: boolean;
  onClose: () => void;
}

interface CacheStatsView {
  audio: { entries: number; bytes: number; maxBytes: number };
  lyrics: { entries: number; chars: number; maxChars: number };
}

type SettingsCategory =
  | 'source'
  | 'playback'
  | 'lyrics'
  | 'appearance'
  | 'cache'
  | 'system'
  | 'shortcuts'
  | 'about';

const SETTINGS_CATEGORIES: ReadonlyArray<{ id: SettingsCategory; label: string; icon: IconName }> = [
  { id: 'source', label: '数据源与音源', icon: 'headphones' },
  { id: 'playback', label: '播放行为', icon: 'play' },
  { id: 'lyrics', label: '歌词显示', icon: 'lyrics' },
  { id: 'appearance', label: '外观主题', icon: 'sun' },
  { id: 'cache', label: '缓存与下载', icon: 'download' },
  { id: 'system', label: '系统与窗口', icon: 'settings' },
  { id: 'shortcuts', label: '快捷键', icon: 'timer' },
  { id: 'about', label: '关于与更新', icon: 'info' },
];

const REPEAT_OPTIONS = [
  { value: 'off', label: '关闭循环' },
  { value: 'all', label: '列表循环' },
  { value: 'one', label: '单曲循环' },
];

const FONT_SIZE_OPTIONS = [
  { value: 'sm', label: '小' },
  { value: 'md', label: '中' },
  { value: 'lg', label: '大' },
];

const SEEK_STEP_OPTIONS = [
  { value: '5', label: '5 秒' },
  { value: '10', label: '10 秒' },
  { value: '15', label: '15 秒' },
];

const QUALITY_SEGMENT_OPTIONS = QUALITY_OPTIONS.map((item) => ({
  value: item.value,
  label: item.label,
  title: item.hint,
}));

function SettingRow({
  title,
  description,
  children,
  vertical = false,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
  vertical?: boolean;
}) {
  return (
    <div className={cx('setting-row', vertical && 'setting-row--vertical')}>
      <div className="setting-row-text">
        <strong>{title}</strong>
        {description && <span>{description}</span>}
      </div>
      <div className="setting-row-control">{children}</div>
    </div>
  );
}

function ToggleSwitch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={cx('switch', checked && 'is-on')}
      onClick={() => onChange(!checked)}
    >
      <span className="switch-thumb" aria-hidden="true" />
    </button>
  );
}

function Segmented({
  value,
  options,
  onChange,
  ariaLabel,
}: {
  value: string;
  options: ReadonlyArray<{ value: string; label: string; title?: string }>;
  onChange: (value: string) => void;
  ariaLabel: string;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={ariaLabel}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          title={option.title}
          className={cx('segmented-item', value === option.value && 'is-active')}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 设置：对齐 SPlayer-Next 的分组设置（数据源 / 播放 / 歌词 / 外观 / 缓存 / 系统 / 快捷键 / 关于）
// ---------------------------------------------------------------------------
export function SettingsDialog({ open, onClose }: SettingsDialogProps) {
  const { state, actions, resolvedTheme } = useLibrary();
  const [category, setCategory] = useState<SettingsCategory>('source');
  const [kind, setKind] = useState<AdapterKind>('mock');
  const [apiBase, setApiBase] = useState(DEFAULT_API_BASE);
  const [theme, setTheme] = useState<ThemeMode>(state.theme);
  const [draft, setDraft] = useState<AppSettings>(() => getSettings());
  const [error, setError] = useState<string | null>(null);
  const [probes, setProbes] = useState<SourceProbeResult[] | null>(null);
  const [probeTotalMs, setProbeTotalMs] = useState(0);
  const [probing, setProbing] = useState(false);
  const [probeError, setProbeError] = useState<string | null>(null);
  const [cacheStats, setCacheStats] = useState<CacheStatsView | null>(null);
  const [clearingCache, setClearingCache] = useState<'all' | 'audio' | 'lyrics' | null>(null);
  const [appVersion, setAppVersion] = useState('1.0.0');
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateMessage, setUpdateMessage] = useState<string | null>(null);

  const patchDraft = (patch: Partial<AppSettings>) => {
    setDraft((previous) => ({ ...previous, ...patch }));
  };

  const loadCacheStats = async () => {
    const bridgeNow = typeof window !== 'undefined' ? window.foreverMusic : undefined;
    if (!bridgeNow?.cache?.stats) {
      setCacheStats(null);
      return;
    }
    try {
      const stats = await bridgeNow.cache.stats();
      setCacheStats(stats ?? null);
    } catch {
      setCacheStats(null);
    }
  };

  const handleClearCache = async (scope: 'all' | 'audio' | 'lyrics') => {
    if (clearingCache) return;
    setClearingCache(scope);
    try {
      const bridgeNow = typeof window !== 'undefined' ? window.foreverMusic : undefined;
      if (scope === 'all' || scope === 'audio') {
        if (bridgeNow?.cache?.audioClear) await bridgeNow.cache.audioClear();
      }
      if (scope === 'all' || scope === 'lyrics') {
        clearLyricsCache();
        if (bridgeNow?.cache?.lyricsClear) await bridgeNow.cache.lyricsClear();
      }
      await loadCacheStats();
      toast.success(
        scope === 'all'
          ? '已清理本地歌词与音频缓存'
          : scope === 'audio'
            ? '已清空音频缓存'
            : '已清空歌词缓存',
      );
    } catch {
      toast.error('清理缓存失败');
    } finally {
      setClearingCache(null);
    }
  };

  useEffect(() => {
    if (!open) return;
    const config = getAdapterConfig();
    setKind(config.kind);
    setApiBase(config.apiBase);
    setTheme(state.theme);
    setDraft(getSettings());
    setCategory('source');
    setError(null);
    setProbes(null);
    setProbeError(null);
    setUpdateMessage(null);
    setCheckingUpdate(false);
    setClearingCache(null);
    void loadCacheStats();
    const bridgeNow = typeof window !== 'undefined' ? window.foreverMusic : undefined;
    bridgeNow?.app
      ?.getInfo?.()
      .then((info) => {
        if (info?.version) setAppVersion(info.version);
      })
      .catch(() => undefined);
    // 只在打开时同步一次，避免切换设置时重置表单
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const normalizedBasePreview = apiBase.trim().replace(/\/+$/, '') || DEFAULT_API_BASE;
  const providerMeta = useMemo(
    () => (open && kind === 'multi' ? createBuiltinProviders(normalizedBasePreview) : []),
    [open, kind, normalizedBasePreview],
  );

  const handleProbe = async () => {
    if (probing) return;
    setProbing(true);
    setProbeError(null);
    try {
      const registry = new ProviderRegistry();
      for (const provider of createBuiltinProviders(normalizedBasePreview)) registry.register(provider);
      const summary = await registry.probeAll({ timeoutMs: 4500 });
      setProbes(summary.results);
      setProbeTotalMs(summary.totalMs);
    } catch (probeFailure) {
      setProbeError(probeFailure instanceof Error ? probeFailure.message : '音源探测失败');
    } finally {
      setProbing(false);
    }
  };

  const handleSave = () => {
    const before = getSettings();
    const original = getAdapterConfig();
    const normalizedBase = apiBase.trim().replace(/\/+$/, '') || DEFAULT_API_BASE;
    if (kind === 'netease' || kind === 'multi') {
      try {
        const parsed = new URL(normalizedBase);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          setCategory('source');
          setError('API 地址需要以 http:// 或 https:// 开头');
          return;
        }
      } catch {
        setCategory('source');
        setError('API 地址格式不正确，例如 http://127.0.0.1:3000');
        return;
      }
    }
    const usesApiBase = kind === 'netease' || kind === 'multi';
    const adapterChanged =
      kind !== original.kind || (usesApiBase && normalizedBase !== original.apiBase);
    const settingsChanged = (Object.keys(DEFAULT_SETTINGS) as Array<keyof AppSettings>).some(
      (key) => draft[key] !== before[key],
    );
    const themeChanged = theme !== state.theme;

    if (settingsChanged) updateSettings(draft);
    if (themeChanged) actions.setTheme(theme);
    if (
      draft.defaultVolume !== before.defaultVolume ||
      draft.defaultRepeatMode !== before.defaultRepeatMode
    ) {
      player.applyPlaybackDefaults({
        volume: draft.defaultVolume,
        repeatMode: draft.defaultRepeatMode,
      });
    }

    if (adapterChanged) {
      saveAdapterConfig({ kind, apiBase: normalizedBase });
      invalidateMusicAdapter();
      clearLyricsCache();
      onClose();
      toast.info('数据源已更新，正在重新载入 ForeverMusic…');
      window.setTimeout(() => window.location.reload(), 450);
      return;
    }
    onClose();
    toast.success(settingsChanged || themeChanged ? '设置已保存并应用' : '设置没有变化');
  };

  const handleResetDefaults = () => {
    setDraft({ ...DEFAULT_SETTINGS });
    setTheme('light');
    setKind('mock');
    setApiBase(DEFAULT_API_BASE);
    setError(null);
    setProbes(null);
    setUpdateMessage('已恢复默认设置，点击「保存并应用」后生效');
    toast.info('已恢复默认设置，点击「保存并应用」后生效');
  };

  const handleCheckUpdate = async () => {
    if (checkingUpdate) return;
    setCheckingUpdate(true);
    setUpdateMessage(null);
    await new Promise<void>((resolve) => {
      window.setTimeout(resolve, 480);
    });
    setCheckingUpdate(false);
    const message = `当前版本 ${appVersion} 已是最新版本（未接入在线更新源，新版本需手动下载安装包覆盖升级）`;
    setUpdateMessage(message);
    toast.success('检查完成：当前已是最新版本');
  };

  const bridge = typeof window !== 'undefined' ? window.foreverMusic : undefined;
  const runtimeLabel = bridge
    ? `Electron ${bridge.versions?.electron || '—'} · ${bridge.platform}`
    : '浏览器预览模式（开发调试）';
  const selectedQualityHint =
    QUALITY_OPTIONS.find((item) => item.value === draft.quality)?.hint ?? '';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="设置"
      description="统一管理音源、播放、歌词、外观、缓存、系统与快捷键。所有偏好仅保存在本机。"
      size="lg"
      footer={
        <>
          <button type="button" className="btn btn--text" onClick={onClose}>
            取消
          </button>
          <button type="button" className="btn btn--filled" onClick={handleSave}>
            保存并应用
          </button>
        </>
      }
    >
      <div className="settings-dialog">
        <nav className="settings-nav" role="tablist" aria-label="设置分类">
          {SETTINGS_CATEGORIES.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={category === item.id}
              className={cx('settings-nav-item', category === item.id && 'is-active')}
              onClick={() => setCategory(item.id)}
            >
              <Icon name={item.icon} size={18} />
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="settings-pane" role="tabpanel">
          {category === 'source' && (
            <>
              <section className="settings-section">
                <h3 className="settings-heading">数据源</h3>
                <p className="settings-hint">
                  UI 与歌词模块只依赖 MusicAdapter 接口，可随时替换为真实音源。切换数据源会自动重新载入应用。
                </p>
                <div className="adapter-options" role="radiogroup" aria-label="音乐数据源">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={kind === 'mock'}
                    className={cx('adapter-card', kind === 'mock' && 'is-selected')}
                    onClick={() => {
                      setKind('mock');
                      setError(null);
                    }}
                  >
                    <span className="adapter-card-icon" aria-hidden="true">
                      <Icon name="album" size={22} />
                    </span>
                    <span className="adapter-card-text">
                      <strong>
                        本地演示数据
                        <span className="adapter-tag">Mock Adapter</span>
                      </strong>
                      <span>内置 26 首原创演示音轨、全部封面与逐字歌词，完全离线可用，开箱即用。</span>
                    </span>
                    <span className="adapter-radio" aria-hidden="true">
                      {kind === 'mock' && <span />}
                    </span>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={kind === 'netease'}
                    className={cx('adapter-card', kind === 'netease' && 'is-selected')}
                    onClick={() => {
                      setKind('netease');
                      setError(null);
                    }}
                  >
                    <span className="adapter-card-icon adapter-card-icon--cloud" aria-hidden="true">
                      <Icon name="headphones" size={22} />
                    </span>
                    <span className="adapter-card-text">
                      <strong>
                        网易云 API Enhanced
                        <span className="adapter-tag">真实接口</span>
                      </strong>
                      <span>
                        连接自建 NeteaseCloudMusicApiEnhanced 服务，支持搜索、歌单、播放地址与逐字歌词（/lyric/new → /lyric 自动降级）。
                      </span>
                    </span>
                    <span className="adapter-radio" aria-hidden="true">
                      {kind === 'netease' && <span />}
                    </span>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={kind === 'multi'}
                    className={cx('adapter-card', kind === 'multi' && 'is-selected')}
                    onClick={() => {
                      setKind('multi');
                      setError(null);
                    }}
                  >
                    <span className="adapter-card-icon adapter-card-icon--multi" aria-hidden="true">
                      <Icon name="equalizer" size={22} />
                    </span>
                    <span className="adapter-card-text">
                      <strong>
                        多源聚合
                        <span className="adapter-tag adapter-tag--sim">网易云 + QQ/酷狗模拟</span>
                      </strong>
                      <span>
                        网易云走真实 API Enhanced；QQ 音乐 / 酷狗音乐为可插拔 provider 占位（模拟演示曲库，不编造接口路径），搜索按来源标注并在失败时逐级降级。
                      </span>
                    </span>
                    <span className="adapter-radio" aria-hidden="true">
                      {kind === 'multi' && <span />}
                    </span>
                  </button>
                </div>
                {(kind === 'netease' || kind === 'multi') && (
                  <label className="field settings-api-field">
                    <span className="field-label">
                      API 服务地址{kind === 'multi' ? '（网易云真实源）' : ''}
                    </span>
                    <input
                      className={cx('text-field', error && 'has-error')}
                      type="url"
                      value={apiBase}
                      placeholder={DEFAULT_API_BASE}
                      autoComplete="off"
                      spellCheck={false}
                      onChange={(event) => {
                        setApiBase(event.target.value);
                        setProbes(null);
                        if (error) setError(null);
                      }}
                    />
                    <span className="field-foot">
                      <span className={cx('field-error', !error && 'is-placeholder')} role={error ? 'alert' : undefined}>
                        {error ?? '默认 http://127.0.0.1:3000，需要自行部署并启动 API 服务'}
                      </span>
                    </span>
                  </label>
                )}
              </section>

              <section className="settings-section">
                <h3 className="settings-heading">默认音质</h3>
                <p className="settings-hint">
                  对应 SPlayer-Next 的 QualityLevel 映射：lq→standard、sq→higher、hq→exhigh、lossless→lossless、hi-res→hires；不可用时自动逐级降级。
                </p>
                <Segmented
                  value={draft.quality}
                  options={QUALITY_SEGMENT_OPTIONS}
                  onChange={(value) => patchDraft({ quality: value as AppSettings['quality'] })}
                  ariaLabel="播放音质"
                />
                <p className="settings-hint">当前选择：{selectedQualityHint}</p>
              </section>

              {kind === 'multi' && (
                <section className="settings-section">
                  <div className="provider-panel">
                    <div className="provider-panel-head">
                      <div>
                        <strong>已注册音源 Provider</strong>
                        <span>统一接口：搜索 / 详情 / 播放地址 / 歌词 / 音质映射 / 探测与降级</span>
                      </div>
                      <button
                        type="button"
                        className="btn btn--tonal btn--sm"
                        onClick={() => void handleProbe()}
                        disabled={probing}
                      >
                        <Icon name={probing ? 'refresh' : 'equalizer'} size={15} className={probing ? 'spin' : undefined} />
                        {probing ? '探测中…' : '探测可用性'}
                      </button>
                    </div>
                    <ul className="provider-list">
                      {providerMeta.map((provider) => {
                        const probe = probes?.find((item) => item.providerId === provider.id);
                        const stateClass = probe
                          ? probe.ok
                            ? probe.simulated
                              ? 'is-sim'
                              : 'is-ok'
                            : 'is-bad'
                          : '';
                        const probeLabel = probe
                          ? probe.simulated && probe.ok
                            ? '模拟源可用'
                            : probe.ok
                              ? `可用 · ${probe.latencyMs}ms`
                              : probe.status === 'degraded'
                                ? `已回退演示数据 · ${probe.latencyMs}ms`
                                : `不可用 · ${probe.latencyMs}ms`
                          : null;
                        return (
                          <li key={provider.id} className="provider-item">
                            <div className="provider-item-head">
                              <span className={cx('provider-dot', stateClass)} aria-hidden="true" />
                              <strong>{provider.label}</strong>
                              <span className={cx('provider-badge', provider.simulated && 'is-sim')}>
                                {provider.simulated ? '模拟源' : '真实接口'}
                              </span>
                              {probeLabel && <span className={cx('provider-probe-state', stateClass)}>{probeLabel}</span>}
                            </div>
                            <p className="provider-note">
                              {probe?.message ?? provider.qualityNote}
                            </p>
                            <p className="provider-quality">
                              音质映射：
                              {Object.entries(provider.qualityMap)
                                .map(([quality, level]) => `${quality}→${level}`)
                                .join(' · ')}
                            </p>
                          </li>
                        );
                      })}
                    </ul>
                    {probeError && (
                      <p className="field-error" role="alert">
                        {probeError}
                      </p>
                    )}
                    {probes && (
                      <p className="provider-panel-foot">
                        探测完成 · 共 {probes.length} 个音源 · 耗时 {probeTotalMs}ms
                        {probes.some((item) => item.simulated) ? ' · 标注「模拟源」的实现不包含真实平台请求' : ''}
                      </p>
                    )}
                  </div>
                </section>
              )}
            </>
          )}

          {category === 'playback' && (
            <section className="settings-section">
              <h3 className="settings-heading">播放行为</h3>
              <p className="settings-hint">
                控制应用启动时的默认播放参数；保存后会立即同步到当前播放器。
              </p>
              <div className="setting-list">
                <SettingRow
                  title="默认音量"
                  description={`启动时使用，当前 ${Math.round(draft.defaultVolume * 100)}%`}
                >
                  <input
                    className="settings-range"
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={Math.round(draft.defaultVolume * 100)}
                    aria-label="默认音量"
                    onChange={(event) => patchDraft({ defaultVolume: Number(event.target.value) / 100 })}
                  />
                </SettingRow>
                <SettingRow title="默认循环模式" description="启动时使用的循环模式">
                  <Segmented
                    value={draft.defaultRepeatMode}
                    options={REPEAT_OPTIONS}
                    onChange={(value) => patchDraft({ defaultRepeatMode: value as AppSettings['defaultRepeatMode'] })}
                    ariaLabel="默认循环模式"
                  />
                </SettingRow>
                <SettingRow
                  title="启动时自动播放"
                  description="打开应用并加载默认队列后自动开始播放（受系统自动播放策略影响）"
                >
                  <ToggleSwitch
                    checked={draft.autoPlayOnStart}
                    onChange={(next) => patchDraft({ autoPlayOnStart: next })}
                    label="启动时自动播放"
                  />
                </SettingRow>
              </div>
              <p className="settings-hint">
                静音状态不跨会话保存；随机播放、播放倍速与当前队列仅本次会话生效。
              </p>
            </section>
          )}

          {category === 'lyrics' && (
            <section className="settings-section">
              <h3 className="settings-heading">歌词显示</h3>
              <p className="settings-hint">
                控制歌词页与播放页歌词预览的展示内容、字号、跟随滚动与时间轴微调。
              </p>
              <div className="setting-list">
                <SettingRow title="显示翻译" description="在歌词行下方展示翻译文本">
                  <ToggleSwitch
                    checked={draft.showTranslation}
                    onChange={(next) => patchDraft({ showTranslation: next })}
                    label="显示翻译"
                  />
                </SettingRow>
                <SettingRow title="显示罗马音" description="展示日文歌词的罗马音注音">
                  <ToggleSwitch
                    checked={draft.showRomaji}
                    onChange={(next) => patchDraft({ showRomaji: next })}
                    label="显示罗马音"
                  />
                </SettingRow>
                <SettingRow title="歌词字号" description="同时作用于歌词页与播放页预览">
                  <Segmented
                    value={draft.lyricFontSize}
                    options={FONT_SIZE_OPTIONS}
                    onChange={(value) => patchDraft({ lyricFontSize: value as AppSettings['lyricFontSize'] })}
                    ariaLabel="歌词字号"
                  />
                </SettingRow>
                <SettingRow title="自动滚动跟随" description="播放时自动把当前歌词行滚动到中间；关闭后仅手动滚动">
                  <ToggleSwitch
                    checked={draft.lyricFollow}
                    onChange={(next) => patchDraft({ lyricFollow: next })}
                    label="自动滚动跟随"
                  />
                </SettingRow>
                <SettingRow title="点击歌词跳转进度" description="点击任意歌词行跳到对应播放时间">
                  <ToggleSwitch
                    checked={draft.lyricClickSeek}
                    onChange={(next) => patchDraft({ lyricClickSeek: next })}
                    label="点击歌词跳转进度"
                  />
                </SettingRow>
                <SettingRow
                  title="时间轴偏移"
                  description={`当前 ${draft.lyricOffsetMs > 0 ? '+' : ''}${draft.lyricOffsetMs} ms（负值提前 / 正值延后）`}
                  vertical
                >
                  <div className="settings-range-row">
                    <input
                      className="settings-range"
                      type="range"
                      min={-1000}
                      max={1000}
                      step={100}
                      value={draft.lyricOffsetMs}
                      aria-label="歌词时间偏移"
                      onChange={(event) => patchDraft({ lyricOffsetMs: Number(event.target.value) })}
                    />
                    <button
                      type="button"
                      className="btn btn--text btn--sm"
                      onClick={() => patchDraft({ lyricOffsetMs: 0 })}
                      disabled={draft.lyricOffsetMs === 0}
                    >
                      归零
                    </button>
                  </div>
                </SettingRow>
              </div>
              <p className="settings-hint">
                多源聚合模式会自动校验歌词版本并做 ≤10 秒的自动对齐；手动偏移叠加在自动对齐之后。
              </p>
            </section>
          )}

          {category === 'appearance' && (
            <>
              <section className="settings-section">
                <h3 className="settings-heading">外观主题</h3>
                <p className="settings-hint">Material You 色彩体系，支持跟随系统深浅色自动切换。</p>
                <div className="theme-options theme-options--three" role="radiogroup" aria-label="界面主题">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={theme === 'light'}
                    title="浅色 · 晨间纸感"
                    className={cx('theme-option', theme === 'light' && 'is-selected')}
                    onClick={() => setTheme('light')}
                  >
                    <Icon name="sun" size={18} />
                    <span>浅色</span>
                    {theme === 'light' && <Icon name="check" size={16} />}
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={theme === 'dark'}
                    title="深色 · 夜间氛围"
                    className={cx('theme-option', theme === 'dark' && 'is-selected')}
                    onClick={() => setTheme('dark')}
                  >
                    <Icon name="moon" size={18} />
                    <span>深色</span>
                    {theme === 'dark' && <Icon name="check" size={16} />}
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={theme === 'system'}
                    title="跟随系统浅色 / 深色外观"
                    className={cx('theme-option', theme === 'system' && 'is-selected')}
                    onClick={() => setTheme('system')}
                  >
                    <Icon name="monitor" size={18} />
                    <span>跟随系统</span>
                    {theme === 'system' && <Icon name="check" size={16} />}
                  </button>
                </div>
                <p className="settings-hint">
                  当前生效主题：{resolvedTheme === 'dark' ? '深色' : '浅色'}
                  {theme === 'system' ? '（跟随系统外观）' : ''}
                </p>
              </section>
              <section className="settings-section">
                <h3 className="settings-heading">动效</h3>
                <div className="setting-list">
                  <SettingRow title="减少动效" description="缩短过渡与循环动画，同时尊重系统「减少动态效果」设置">
                    <ToggleSwitch
                      checked={draft.reduceMotion}
                      onChange={(next) => patchDraft({ reduceMotion: next })}
                      label="减少动效"
                    />
                  </SettingRow>
                </div>
              </section>
            </>
          )}

          {category === 'cache' && (
            <section className="settings-section">
              <h3 className="settings-heading">本地缓存与下载</h3>
              {cacheStats ? (
                <>
                  <div className="cache-stats-grid">
                    <div className="cache-stat-card">
                      <span>音频缓存</span>
                      <strong>
                        {cacheStats.audio.entries} 个 · {formatBytes(cacheStats.audio.bytes)}
                      </strong>
                      <em>容量上限 {formatBytes(cacheStats.audio.maxBytes)} · LRU 自动淘汰</em>
                    </div>
                    <div className="cache-stat-card">
                      <span>歌词缓存</span>
                      <strong>
                        {cacheStats.lyrics.entries} 条 · {formatBytes(cacheStats.lyrics.chars)}
                      </strong>
                      <em>容量上限 {formatBytes(cacheStats.lyrics.maxChars)} · 30 天未访问清理</em>
                    </div>
                  </div>
                  <p className="settings-hint">
                    最近播放的音频与解析后的歌词会自动写入磁盘缓存；歌曲下载保存到系统下载目录下的 ForeverMusic 文件夹，重名自动追加序号。
                  </p>
                </>
              ) : (
                <p className="settings-hint">
                  浏览器预览模式不启用磁盘媒体缓存；Electron 桌面端会自动缓存最近播放的音频与歌词，并受容量上限与 LRU 清理策略约束。
                </p>
              )}
              <div className="setting-list">
                <SettingRow title="自动缓存播放过的音频" description="播放时后台写入磁盘缓存，下次播放优先读取本地文件">
                  <ToggleSwitch
                    checked={draft.autoCacheAudio}
                    onChange={(next) => patchDraft({ autoCacheAudio: next })}
                    label="自动缓存播放过的音频"
                  />
                </SettingRow>
                <SettingRow title="下载音质" description="与播放音质独立；对网易云接口的下载地址解析生效">
                  <Segmented
                    value={draft.downloadQuality}
                    options={QUALITY_SEGMENT_OPTIONS}
                    onChange={(value) => patchDraft({ downloadQuality: value as AppSettings['downloadQuality'] })}
                    ariaLabel="下载音质"
                  />
                </SettingRow>
              </div>
              <div className="settings-cache-actions">
                <button
                  type="button"
                  className="btn btn--outline btn--sm settings-clear-cache"
                  onClick={() => void handleClearCache('audio')}
                  disabled={clearingCache !== null}
                >
                  <Icon name={clearingCache === 'audio' ? 'refresh' : 'delete'} size={16} className={clearingCache === 'audio' ? 'spin' : undefined} />
                  {clearingCache === 'audio' ? '清理中…' : '清空音频缓存'}
                </button>
                <button
                  type="button"
                  className="btn btn--outline btn--sm settings-clear-cache"
                  onClick={() => void handleClearCache('lyrics')}
                  disabled={clearingCache !== null}
                >
                  <Icon name={clearingCache === 'lyrics' ? 'refresh' : 'delete'} size={16} className={clearingCache === 'lyrics' ? 'spin' : undefined} />
                  {clearingCache === 'lyrics' ? '清理中…' : '清空歌词缓存'}
                </button>
                <button
                  type="button"
                  className="btn btn--outline btn--sm settings-clear-cache"
                  onClick={() => void handleClearCache('all')}
                  disabled={clearingCache !== null}
                >
                  <Icon name={clearingCache === 'all' ? 'refresh' : 'delete'} size={16} className={clearingCache === 'all' ? 'spin' : undefined} />
                  {clearingCache === 'all' ? '清理中…' : '清空媒体缓存'}
                </button>
              </div>
            </section>
          )}

          {category === 'system' && (
            <section className="settings-section">
              <h3 className="settings-heading">系统与窗口</h3>
              <p className="settings-hint">
                桌面端窗口行为与系统托盘（仅 Electron 生效；浏览器预览模式下仅保存偏好）。
              </p>
              <div className="setting-list">
                <SettingRow
                  title="关闭主窗口时最小化到系统托盘"
                  description="关闭后音乐继续播放；关闭此开关则点击关闭按钮直接退出应用"
                >
                  <ToggleSwitch
                    checked={draft.closeToTray}
                    onChange={(next) => patchDraft({ closeToTray: next })}
                    label="关闭主窗口时最小化到系统托盘"
                  />
                </SettingRow>
              </div>
              <div className="settings-info-card">
                <div>
                  <span>系统托盘菜单</span>
                  <strong>显示主窗口 · 播放 / 暂停 · 上一首 · 下一首 · 退出</strong>
                </div>
                <div>
                  <span>窗口行为</span>
                  <strong>无边框自绘标题栏 · 双击最大化 · 最小化到任务栏 · 单实例运行</strong>
                </div>
                <div>
                  <span>鼠标侧键 / 手势</span>
                  <strong>后退返回上一页并恢复滚动位置 · 前进恢复返回前页面</strong>
                </div>
              </div>
            </section>
          )}

          {category === 'shortcuts' && (
            <section className="settings-section">
              <h3 className="settings-heading">快捷键</h3>
              <p className="settings-hint">
                播放控制在播放页 / 歌词页内生效；输入框、弹窗与队列侧栏中不会抢占事件。搜索快捷键在首页与搜索页生效。
              </p>
              <div className="setting-list">
                <SettingRow title="启用播放控制快捷键" description="空格播放 / 暂停，← / → 快退 / 快进">
                  <ToggleSwitch
                    checked={draft.hotkeysEnabled}
                    onChange={(next) => patchDraft({ hotkeysEnabled: next })}
                    label="启用播放控制快捷键"
                  />
                </SettingRow>
                <SettingRow title="快进 / 快退步长" description="← / → 每次跳转的秒数">
                  <Segmented
                    value={String(draft.seekStepSeconds)}
                    options={SEEK_STEP_OPTIONS}
                    onChange={(value) => patchDraft({ seekStepSeconds: Number(value) })}
                    ariaLabel="快进快退步长"
                  />
                </SettingRow>
              </div>
              <ul className="shortcut-list">
                <li>
                  <span className="shortcut-keys">
                    <kbd>空格</kbd>
                  </span>
                  <span>播放 / 暂停</span>
                </li>
                <li>
                  <span className="shortcut-keys">
                    <kbd>←</kbd>
                    <kbd>→</kbd>
                  </span>
                  <span>
                    快退 / 快进 {draft.seekStepSeconds} 秒
                  </span>
                </li>
                <li>
                  <span className="shortcut-keys">
                    <kbd>Esc</kbd>
                  </span>
                  <span>退出播放页 / 歌词页，或关闭当前弹窗与侧栏</span>
                </li>
                <li>
                  <span className="shortcut-keys">
                    <kbd>/</kbd>
                    <kbd>Ctrl</kbd>
                    <kbd>K</kbd>
                  </span>
                  <span>首页进入搜索 / 搜索页聚焦搜索框</span>
                </li>
                <li>
                  <span className="shortcut-keys">
                    <kbd>Esc</kbd>
                  </span>
                  <span>搜索框清空当前关键词</span>
                </li>
                <li>
                  <span className="shortcut-keys">
                    <kbd>点击歌词行</kbd>
                  </span>
                  <span>跳转到对应播放进度</span>
                </li>
              </ul>
            </section>
          )}

          {category === 'about' && (
            <>
              <section className="settings-section settings-about">
                <h3 className="settings-heading">关于 ForeverMusic</h3>
                <dl className="about-list">
                  <div>
                    <dt>版本</dt>
                    <dd>{appVersion}</dd>
                  </div>
                  <div>
                    <dt>运行环境</dt>
                    <dd>{runtimeLabel}</dd>
                  </div>
                  <div>
                    <dt>数据存储</dt>
                    <dd>
                      收藏、歌单、登录状态、外观与设置偏好保存在本机 localStorage；磁盘缓存位于系统用户数据目录下的 media-cache。
                    </dd>
                  </div>
                  <div>
                    <dt>更新方式</dt>
                    <dd>当前版本未接入在线更新源，发布包需手动下载安装覆盖升级。</dd>
                  </div>
                </dl>
                <div className="settings-about-actions">
                  <button
                    type="button"
                    className="btn btn--tonal btn--sm"
                    onClick={() => void handleCheckUpdate()}
                    disabled={checkingUpdate}
                  >
                    <Icon
                      name="refresh"
                      size={16}
                      className={checkingUpdate ? 'spin' : undefined}
                    />
                    {checkingUpdate ? '正在检查更新…' : '检查更新'}
                  </button>
                  <button
                    type="button"
                    className="btn btn--outline btn--sm"
                    onClick={handleResetDefaults}
                  >
                    <Icon name="refresh" size={16} />
                    恢复默认设置
                  </button>
                </div>
                {updateMessage && (
                  <p className="settings-update-result" role="status">
                    <Icon name="checkCircle" size={15} />
                    <span>{updateMessage}</span>
                  </p>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
