import type { RawLyricPayload } from '@shared/lyrics';
import type { LyricSeed, LyricSeedLine } from './lyricSeeds';

export interface LyricMeta {
  title: string;
  artist: string;
  album: string;
}

interface TimedWord {
  text: string;
  start: number;
  end: number;
}

interface TimedLine {
  start: number;
  duration: number;
  text: string;
  words: TimedWord[];
  tr?: string;
  ro?: string;
}

function isLatin(ch: string): boolean {
  return /[A-Za-z0-9'’\-]/.test(ch);
}

/** 将一行歌词拆成卡拉 OK 词元：中文 / 日文按字，英文按单词，标点单独成元，空格附在前一个词元上 */
export function tokenizeKaraoke(text: string): string[] {
  const tokens: string[] = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (/\s/.test(ch)) {
      if (tokens.length > 0) {
        tokens[tokens.length - 1] += ch;
      }
      i += 1;
      continue;
    }
    if (isLatin(ch)) {
      let j = i + 1;
      while (j < text.length && isLatin(text[j])) j += 1;
      tokens.push(text.slice(i, j));
      i = j;
      continue;
    }
    tokens.push(ch);
    i += 1;
  }
  return tokens;
}

function tokenWeight(token: string): number {
  let weight = 0;
  for (const ch of token) {
    if (/\s/.test(ch)) continue;
    if (/[A-Za-z0-9'’\-]/.test(ch)) weight += 0.55;
    else if (/[，。！？、；：""''（）()《》〈〉…—\-,.!?;:'"~～·]/.test(ch)) weight += 0.32;
    else weight += 1.15;
  }
  return Math.max(weight, 0.35);
}

function buildWordTimeline(text: string, lineStart: number, duration: number): TimedWord[] {
  const tokens = tokenizeKaraoke(text);
  if (!tokens.length) return [];
  const intro = 220;
  const outro = 320;
  const usable = Math.max(300, duration - intro - outro);
  const weights = tokens.map(tokenWeight);
  const total = weights.reduce((sum, w) => sum + w, 0) || 1;
  let acc = 0;
  return tokens.map((token, index) => {
    const from = lineStart + intro + Math.round((usable * acc) / total);
    acc += weights[index];
    const to = lineStart + intro + Math.round((usable * acc) / total);
    return { text: token, start: from, end: Math.max(from + 30, to) };
  });
}

function buildTimedLines(lines: LyricSeedLine[]): TimedLine[] {
  const sorted = [...lines].sort((a, b) => a.t - b.t);
  return sorted.map((line, index) => {
    const start = Math.round(line.t * 1000);
    const next = sorted[index + 1];
    let duration: number;
    if (next) {
      duration = Math.min(5600, Math.max(1600, Math.round(next.t * 1000) - start - 600));
    } else {
      duration = 4800;
    }
    return {
      start,
      duration,
      text: line.text,
      words: buildWordTimeline(line.text, start, duration),
      tr: line.tr,
      ro: line.ro,
    };
  });
}

function formatLrcTimestamp(ms: number): string {
  const safe = Math.max(0, Math.round(ms / 10) * 10);
  const minutes = Math.floor(safe / 60000);
  const seconds = Math.floor((safe % 60000) / 1000);
  const centis = Math.floor((safe % 1000) / 10);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
}

function formatLrc(meta: LyricMeta, lines: TimedLine[], field: 'text' | 'tr' | 'ro'): string {
  const header = [
    `[ti:${meta.title}]`,
    `[ar:${meta.artist}]`,
    `[al:${meta.album}]`,
    '[by:ForeverMusic Mock]',
    '[offset:0]',
  ];
  const body = lines
    .map((line) => {
      const value = field === 'text' ? line.text : field === 'tr' ? line.tr : line.ro;
      return value ? `[${formatLrcTimestamp(line.start)}]${value}` : null;
    })
    .filter((value): value is string => Boolean(value));
  return [...header, ...body].join('\n');
}

function formatYrc(lines: TimedLine[]): string {
  return lines
    .map((line) => {
      const words = line.words
        .map((word) => `(${word.start},${Math.max(0, word.end - word.start)},0)${word.text}`)
        .join('');
      return `[${line.start},${line.duration}]${words}`;
    })
    .join('\n');
}

function instrumentalPayload(): RawLyricPayload {
  return {
    lrc: { lyric: '[00:00.00]纯音乐，请欣赏', version: 0 },
    klyric: { lyric: '', version: 0 },
    tlyric: { lyric: '', version: 0 },
    romalrc: { lyric: '', version: 0 },
    yrc: { lyric: '', version: 0 },
    pureMusic: true,
    noLyric: false,
  };
}

function emptyPayload(): RawLyricPayload {
  return {
    lrc: { lyric: '', version: 0 },
    klyric: { lyric: '', version: 0 },
    tlyric: { lyric: '', version: 0 },
    romalrc: { lyric: '', version: 0 },
    yrc: { lyric: '', version: 0 },
    pureMusic: false,
    noLyric: true,
  };
}

/**
 * 把创作态歌词编码为与网易云 /lyric/new、/lyric 接口一致的原始结构。
 * variant = 'new' 携带 YRC 逐字歌词；variant = 'legacy' 仅携带 LRC。
 */
export function buildRawLyricPayload(
  meta: LyricMeta,
  seed: LyricSeed,
  variant: 'new' | 'legacy',
): RawLyricPayload {
  if (seed.mode === 'instrumental') return instrumentalPayload();
  if (seed.mode === 'empty') return emptyPayload();
  const rawLines = seed.lines ?? [];
  if (!rawLines.length) return emptyPayload();
  const timed = buildTimedLines(rawLines);
  const lrc = formatLrc(meta, timed, 'text');
  const tlyric = formatLrc(meta, timed, 'tr');
  const romalrc = formatLrc(meta, timed, 'ro');
  const base: RawLyricPayload = {
    lrc: { lyric: lrc, version: variant === 'new' ? 1 : 0 },
    klyric: { lyric: '', version: 0 },
    tlyric: { lyric: tlyric, version: 0 },
    romalrc: { lyric: romalrc, version: 0 },
    pureMusic: false,
    noLyric: false,
  };
  if (variant === 'new') {
    const yrc = formatYrc(timed);
    base.yrc = { lyric: yrc, version: 1 };
    base.ytlrc = { lyric: tlyric, version: 0 };
    base.yromalrc = { lyric: romalrc, version: 0 };
  }
  return base;
}
