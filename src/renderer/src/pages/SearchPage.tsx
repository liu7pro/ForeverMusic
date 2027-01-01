import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { ArtistHit, SearchResult } from '@/data/types';
import { getMusicAdapter } from '@/data/adapter';
import { ArtistAvatar } from '@/components/ArtistAvatar';
import { EmptyState } from '@/components/EmptyState';
import { Icon } from '@/components/Icon';
import { PlaylistCard } from '@/components/PlaylistCard';
import { SongTable, SongTableSkeleton } from '@/components/SongTable';
import { cx } from '@/lib/format';
import { navigate, useRoute } from '@/lib/router';
import { useLibrary } from '@/store/library';

type TabKey = 'all' | 'songs' | 'playlists' | 'artists';

const FILTER_TAGS = ['全部', '流行', '民谣', '独立', '电子', 'R&B', '日系', '英文'];
const BROWSE_GENRES = ['民谣', '流行', '独立', '电子', 'R&B', '日系', '英文'];
const GENRE_SUBTITLES: Record<string, string> = {
  民谣: 'Folk',
  流行: 'Pop',
  独立: 'Indie',
  电子: 'Electronic',
  'R&B': 'Rhythm & Blues',
  日系: 'City Pop',
  英文: 'English',
};

function matchesTag(tags: string[] | undefined, activeTag: string): boolean {
  if (activeTag === '全部') return true;
  const target = activeTag.toLowerCase();
  return (tags ?? []).some((tag) => tag.toLowerCase() === target);
}

function ArtistCard({ artist, onOpen }: { artist: ArtistHit; onOpen: (artist: ArtistHit) => void }) {
  return (
    <button type="button" className="artist-card" onClick={() => onOpen(artist)}>
      <ArtistAvatar name={artist.name} size={92} className="artist-card-avatar" />
      <span className="artist-card-name">{artist.name}</span>
      <span className="artist-card-alias">{artist.alias ?? (artist.tags ?? []).slice(0, 2).join(' / ')}</span>
      <span className="artist-card-meta">
        {artist.songCount} 首歌曲 · {(artist.tags ?? []).slice(0, 2).join(' / ') || '歌手'}
        {artist.sourceLabel && (
          <span
            className={cx('source-chip', artist.simulated && 'is-simulated')}
            title={artist.simulated ? '模拟源内容（未接入真实平台接口）' : `来源：${artist.sourceLabel}`}
          >
            {artist.sourceLabel}
          </span>
        )}
      </span>
    </button>
  );
}

export function SearchPage() {
  const route = useRoute();
  const routeQuery = route.query.get('q') ?? '';
  const [input, setInput] = useState(routeQuery);
  const [query, setQuery] = useState(routeQuery.trim());
  const [result, setResult] = useState<SearchResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabKey>('all');
  const [tag, setTag] = useState('全部');
  const [reloadKey, setReloadKey] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const { state: library, actions } = useLibrary();

  // 外部路由变化（首页风格入口、浏览器前进后退）同步到输入框
  useEffect(() => {
    setInput((previous) => (previous.trim() === routeQuery.trim() ? previous : routeQuery));
    setQuery(routeQuery.trim());
    setTab('all');
    setTag('全部');
  }, [routeQuery]);

  // 首次进入自动聚焦搜索框
  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
  }, []);

  // 输入防抖：输入即搜，但不写入最近搜索
  useEffect(() => {
    const trimmed = input.trim();
    if (trimmed === query.trim()) return;
    const timer = window.setTimeout(() => {
      setQuery(trimmed);
      navigate(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : '/search', { replace: true });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [input, query]);

  // 执行搜索
  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setResult(null);
      setError(null);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    getMusicAdapter()
      .search(q)
      .then((response) => {
        if (!active) return;
        setResult(response);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : '搜索服务暂时不可用');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [query, reloadKey]);

  // 页面级快捷键：/ 聚焦，Esc 清空
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const target = event.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (document.querySelector('.modal-layer, .sheet-layer')) return;
      if (!typing && event.key === '/') {
        event.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const runSearch = (raw: string, options: { tab?: TabKey; saveHistory?: boolean } = {}) => {
    const q = raw.trim();
    if (!q) return;
    setInput(q);
    setQuery(q);
    setTab(options.tab ?? 'all');
    setTag('全部');
    if (options.saveHistory !== false) actions.addRecentSearch(q);
    navigate(`/search?q=${encodeURIComponent(q)}`, { replace: true });
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!input.trim()) {
      inputRef.current?.focus();
      return;
    }
    runSearch(input, { saveHistory: true });
    inputRef.current?.blur();
  };

  const handleClear = () => {
    setInput('');
    setQuery('');
    setResult(null);
    setError(null);
    setTab('all');
    setTag('全部');
    navigate('/search', { replace: true });
    inputRef.current?.focus();
  };

  const handleInputKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      if (input) handleClear();
      else inputRef.current?.blur();
    }
  };

  const activeQuery = query.trim();
  const hotSearches = getMusicAdapter().hotSearches;
  const effectiveResult = result && result.query === activeQuery ? result : null;

  const filtered = useMemo(() => {
    if (!effectiveResult) return { songs: [], playlists: [], artists: [] };
    return {
      songs: effectiveResult.songs.filter((song) => matchesTag(song.tags, tag)),
      playlists: effectiveResult.playlists.filter((playlist) => matchesTag(playlist.tags, tag)),
      artists: effectiveResult.artists.filter((artist) => matchesTag(artist.tags, tag)),
    };
  }, [effectiveResult, tag]);

  const counts = {
    songs: filtered.songs.length,
    playlists: filtered.playlists.length,
    artists: filtered.artists.length,
    all: filtered.songs.length + filtered.playlists.length + filtered.artists.length,
  };

  const TABS: Array<{ key: TabKey; label: string; count: number }> = [
    { key: 'all', label: '全部', count: counts.all },
    { key: 'songs', label: '单曲', count: counts.songs },
    { key: 'playlists', label: '歌单', count: counts.playlists },
    { key: 'artists', label: '歌手', count: counts.artists },
  ];

  const openArtist = (artist: ArtistHit) => {
    runSearch(artist.name, { tab: 'songs', saveHistory: true });
  };

  return (
    <div className="page search-page">
      <header className="page-head page-head--compact">
        <div>
          <span className="page-kicker">SEARCH · 发现</span>
          <h1 className="page-title">今天想听点什么？</h1>
        </div>
      </header>

      <form className="search-bar" role="search" onSubmit={handleSubmit}>
        <span className="search-bar-icon" aria-hidden="true">
          <Icon name="search" size={22} />
        </span>
        <input
          ref={inputRef}
          className="search-bar-input"
          type="search"
          value={input}
          placeholder="搜索歌曲、歌手、歌单或风格，例如「晚风」「林屿」"
          aria-label="搜索歌曲、歌手、歌单或风格"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="search"
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={handleInputKeyDown}
        />
        {input && (
          <button type="button" className="icon-btn search-bar-clear" aria-label="清空搜索内容" onClick={handleClear}>
            <Icon name="close" size={18} />
          </button>
        )}
        <button type="submit" className="btn btn--filled search-bar-submit" disabled={!input.trim()}>
          搜索
        </button>
        <span className={cx('search-progress', loading && activeQuery && 'is-active')} aria-hidden="true" />
      </form>

      {activeQuery && (
        <div className="search-filters" role="group" aria-label="按标签筛选搜索结果">
          <span className="search-filters-label">
            <Icon name="trendingUp" size={15} />
            筛选
          </span>
          <div className="filter-chips">
            {FILTER_TAGS.map((item) => (
              <button
                key={item}
                type="button"
                className={cx('filter-chip', tag === item && 'is-active')}
                aria-pressed={tag === item}
                onClick={() => setTag(item)}
              >
                {item}
              </button>
            ))}
          </div>
        </div>
      )}

      {!activeQuery && (
        <div className="search-discovery">
          {library.recentSearches.length > 0 && (
            <section className="search-block">
              <div className="search-block-head">
                <h2 className="search-block-title">
                  <Icon name="history" size={19} />
                  最近搜索
                </h2>
                <button type="button" className="btn btn--text btn--sm" onClick={() => actions.clearRecentSearches()}>
                  清空记录
                </button>
              </div>
              <div className="recent-searches">
                {library.recentSearches.map((term) => (
                  <span key={term} className="recent-chip">
                    <button type="button" className="recent-chip-main" onClick={() => runSearch(term, { saveHistory: true })}>
                      {term}
                    </button>
                    <button
                      type="button"
                      className="recent-chip-remove"
                      aria-label={`删除最近搜索 ${term}`}
                      onClick={() => actions.removeRecentSearch(term)}
                    >
                      <Icon name="close" size={13} />
                    </button>
                  </span>
                ))}
              </div>
            </section>
          )}

          <section className="search-block">
            <div className="search-block-head">
              <h2 className="search-block-title">热门搜索</h2>
              <span className="search-block-sub">此刻大家都在听</span>
            </div>
            <div className="hot-searches">
              {hotSearches.map((term, index) => (
                <button
                  key={term}
                  type="button"
                  className={cx('hot-chip', index < 3 && 'is-top')}
                  onClick={() => runSearch(term, { saveHistory: true })}
                >
                  <span className="hot-rank">{String(index + 1).padStart(2, '0')}</span>
                  <span className="hot-term">{term}</span>
                  {index < 3 && <Icon name="trendingUp" size={14} />}
                </button>
              ))}
            </div>
          </section>

          <section className="search-block">
            <div className="search-block-head">
              <h2 className="search-block-title">按风格浏览</h2>
              <span className="search-block-sub">点一下，直接找到同频的声音</span>
            </div>
            <div className="genre-tiles">
              {BROWSE_GENRES.map((genre, index) => (
                <button
                  key={genre}
                  type="button"
                  className={`genre-tile genre-tile--${index % 4}`}
                  onClick={() => runSearch(genre, { saveHistory: true })}
                >
                  <span className="genre-tile-name">{genre}</span>
                  <span className="genre-tile-sub">{GENRE_SUBTITLES[genre] ?? 'Genre'}</span>
                  <span className="genre-tile-arrow" aria-hidden="true">
                    <Icon name="arrowForward" size={17} />
                  </span>
                </button>
              ))}
            </div>
          </section>

          <div className="search-tip">
            <span className="search-tip-icon" aria-hidden="true">
              <Icon name="search" size={20} />
            </span>
            <div>
              <strong>搜索小贴士</strong>
              <p>按 <kbd>/</kbd> 随时聚焦搜索框，输入时会自动联想结果；按 <kbd>Esc</kbd> 一键清空。也可以组合多个关键词，例如「林屿 晚风」。</p>
            </div>
          </div>
        </div>
      )}

      {activeQuery && error && (
        <EmptyState
          icon="cloudOff"
          title="搜索暂时不可用"
          description={error}
          action={
            <button type="button" className="btn btn--filled" onClick={() => setReloadKey((key) => key + 1)}>
              <Icon name="refresh" size={18} />
              重新搜索
            </button>
          }
        />
      )}

      {activeQuery && !error && !effectiveResult && (
        <div className="search-loading" aria-live="polite">
          <p className="search-loading-text">
            <span className="spinner" aria-hidden="true" />
            正在寻找与「{activeQuery}」有关的声音…
          </p>
          <SongTableSkeleton rows={4} />
        </div>
      )}

      {activeQuery && !error && effectiveResult && (
        <div className={cx('search-results', loading && 'is-refreshing')}>
          <div className="results-summary">
            <h2>
              「{activeQuery}」的搜索结果
              {tag !== '全部' && <span className="results-tag">筛选：{tag}</span>}
            </h2>
            <p>
              共 {counts.all} 条结果 · {counts.songs} 首单曲 · {counts.playlists} 张歌单 · {counts.artists} 位歌手
            </p>
          </div>

          <div className="tabs" role="tablist" aria-label="搜索结果类型">
            {TABS.map((item) => (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={tab === item.key}
                className={cx('tab', tab === item.key && 'is-active')}
                onClick={() => setTab(item.key)}
              >
                {item.label}
                <span className="tab-count">{item.count}</span>
              </button>
            ))}
          </div>

          {counts.all === 0 && (
            <EmptyState
              icon="search"
              title="没有找到匹配的结果"
              description={
                tag !== '全部'
                  ? `在「${tag}」筛选下没有找到与「${activeQuery}」相关的内容，试试其他标签或清空筛选。`
                  : `换个更短的关键词试试，或者看看下面的热门搜索。`
              }
              action={
                <div className="empty-actions">
                  {tag !== '全部' && (
                    <button type="button" className="btn btn--tonal" onClick={() => setTag('全部')}>
                      清空筛选
                    </button>
                  )}
                  <button type="button" className="btn btn--filled" onClick={handleClear}>
                    重新搜索
                  </button>
                </div>
              }
            />
          )}

          {counts.all > 0 && tab === 'all' && (
            <div className="result-sections">
              {filtered.songs.length > 0 && (
                <section className="result-section">
                  <div className="result-section-head">
                    <h3>
                      单曲 <span>{filtered.songs.length}</span>
                    </h3>
                    {filtered.songs.length > 5 && (
                      <button type="button" className="btn btn--text btn--sm" onClick={() => setTab('songs')}>
                        查看全部 {filtered.songs.length} 首
                        <Icon name="chevronRight" size={16} />
                      </button>
                    )}
                  </div>
                  <SongTable
                    songs={filtered.songs.slice(0, 5)}
                    queueLabel={`搜索：${activeQuery}`}
                    query={activeQuery}
                  />
                </section>
              )}
              {filtered.playlists.length > 0 && (
                <section className="result-section">
                  <div className="result-section-head">
                    <h3>
                      歌单 <span>{filtered.playlists.length}</span>
                    </h3>
                    {filtered.playlists.length > 4 && (
                      <button type="button" className="btn btn--text btn--sm" onClick={() => setTab('playlists')}>
                        查看全部 {filtered.playlists.length} 张
                        <Icon name="chevronRight" size={16} />
                      </button>
                    )}
                  </div>
                  <div className="playlist-grid">
                    {filtered.playlists.slice(0, 4).map((playlist) => (
                      <PlaylistCard key={playlist.id} playlist={playlist} />
                    ))}
                  </div>
                </section>
              )}
              {filtered.artists.length > 0 && (
                <section className="result-section">
                  <div className="result-section-head">
                    <h3>
                      歌手 <span>{filtered.artists.length}</span>
                    </h3>
                  </div>
                  <div className="artist-grid">
                    {filtered.artists.map((artist) => (
                      <ArtistCard key={artist.id} artist={artist} onOpen={openArtist} />
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}

          {counts.all > 0 && tab === 'songs' && (
            <section className="result-section">
              <SongTable
                songs={filtered.songs}
                queueLabel={`搜索：${activeQuery}`}
                query={activeQuery}
                emptyState={
                  <EmptyState
                    compact
                    icon="search"
                    title="没有符合条件的单曲"
                    description="试试切换筛选标签。"
                    action={
                      tag !== '全部' ? (
                        <button type="button" className="btn btn--tonal btn--sm" onClick={() => setTag('全部')}>
                          清空筛选
                        </button>
                      ) : undefined
                    }
                  />
                }
              />
            </section>
          )}

          {counts.all > 0 && tab === 'playlists' && (
            <section className="result-section">
              {filtered.playlists.length > 0 ? (
                <div className="playlist-grid">
                  {filtered.playlists.map((playlist) => (
                    <PlaylistCard key={playlist.id} playlist={playlist} />
                  ))}
                </div>
              ) : (
                <EmptyState
                  compact
                  icon="queueMusic"
                  title="没有符合条件的歌单"
                  description="试试切换筛选标签或换个关键词。"
                  action={
                    tag !== '全部' ? (
                      <button type="button" className="btn btn--tonal btn--sm" onClick={() => setTag('全部')}>
                        清空筛选
                      </button>
                    ) : undefined
                  }
                />
              )}
            </section>
          )}

          {counts.all > 0 && tab === 'artists' && (
            <section className="result-section">
              {filtered.artists.length > 0 ? (
                <div className="artist-grid">
                  {filtered.artists.map((artist) => (
                    <ArtistCard key={artist.id} artist={artist} onOpen={openArtist} />
                  ))}
                </div>
              ) : (
                <EmptyState
                  compact
                  icon="person"
                  title="没有符合条件的歌手"
                  description="试试切换筛选标签或换个关键词。"
                  action={
                    tag !== '全部' ? (
                      <button type="button" className="btn btn--tonal btn--sm" onClick={() => setTag('全部')}>
                        清空筛选
                      </button>
                    ) : undefined
                  }
                />
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
