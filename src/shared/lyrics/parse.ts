import type {
  LyricFormat,
  LyricLine,
  LyricWord,
  ParsedLyrics,
  RawLyricPayload,
} from './types';
import { isLyricFlagEnabled } from './types';
import { parseTtml } from './ttml';

export const DEFAULT_LAST_LINE_MS = 5000;
/** 主歌词与翻译 / 罗马音行的时间戳允许偏差（YRC 行首与翻译行首常有几毫秒到数百毫秒差异） */
export const AUXILIARY_MERGE_TOLERANCE_MS = 900;

interface TempWord {
  text: string;
  start: number;
  /** undefined 表示“持续到下一个字 / 行尾”，用于增强 LRC 的尾字 */
  end?: number;
}

interface TempLine {
  start: number;
  duration?: number;
  text: string;
  words?: TempWord[];
  translation?: string;
  romaji?: string;
}

interface RawParseResult {
  lines: TempLine[];
  meta: Record<string, string>;
  offset: number;
  plainLines: string[];
  hasWordTags: boolean;
  format: LyricFormat;
  warnings: string[];
}

interface AuxLine {
  start: number;
  text: string;
}

const INSTRUMENTAL_MARKERS: RegExp[] = [
  /^纯音乐[，,。.！!\s]*(请(您)?欣赏)?[。.!！]?$/i,
  /^(此歌曲为|本歌曲为)?没有填词的纯音乐[，,。.！!\s]*(请(您)?欣赏)?[。.!！]?$/i,
  /^请(您)?欣赏[。.!！]?$/,
  /^instrumental(\s+music)?[。.!！]?$/i,
];
const EMPTY_MARKERS: RegExp[] = [
  /^(暂无|没有|无)歌词[，,。.！!\s]*(请欣赏)?[。.!！]?$/i,
  /^该歌曲暂无歌词[，,。.！!\s]*$/,
  /^歌词暂缺[。.!！]?$/,
  /^(暂无|没有)歌词信息[，,。.\s]*$/i,
];

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
};

export function decodeEntities(input: string): string {
  return input.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, body: string) => {
    if (body[0] === '#') {
      const isHex = body[1] === 'x' || body[1] === 'X';
      const code = Number.parseInt(body.slice(isHex ? 2 : 1), isHex ? 16 : 10);
      if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
        try {
          return String.fromCodePoint(code);
        } catch {
          return whole;
        }
      }
      return whole;
    }
    const named = NAMED_ENTITIES[body.toLowerCase()];
    return named ?? whole;
  });
}

/**
 * 解析时间戳："mm:ss"、"mm:ss.xx"、"mm:ss.xxx"、"hh:mm:ss.xx" → 毫秒。
 * 非法输入返回 null。
 */
export function parseTimestamp(input: string): number | null {
  const m = /^(?:(\d{1,3}):)?(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?$/.exec(input.trim());
  if (!m) return null;
  const hasHours = m[1] !== undefined;
  const hours = hasHours ? Number(m[1]) : 0;
  const minutes = Number(m[2]);
  const seconds = Number(m[3]);
  if (seconds > 59) return null;
  if (hasHours && minutes > 59) return null;
  let millis = 0;
  if (m[4] !== undefined) {
    millis = Number(m[4].padEnd(3, '0').slice(0, 3));
  }
  return ((hours * 60 + minutes) * 60 + seconds) * 1000 + millis;
}

function extractLeadingTags(line: string): {
  stamps: number[];
  meta: Array<[string, string]>;
  rest: string;
} {
  let rest = line.trim();
  const stamps: number[] = [];
  const meta: Array<[string, string]> = [];
  let guard = 0;
  while (rest.startsWith('[') && guard < 48) {
    guard += 1;
    const close = rest.indexOf(']');
    if (close < 0) break;
    const inside = rest.slice(1, close);
    const ts = parseTimestamp(inside);
    if (ts !== null) {
      stamps.push(ts);
      rest = rest.slice(close + 1);
      continue;
    }
    const mm = /^([a-zA-Z_#]+)\s*:\s*([\s\S]*)$/.exec(inside);
    if (mm && stamps.length === 0 && !/^\d/.test(inside)) {
      meta.push([mm[1].toLowerCase(), mm[2].trim()]);
      rest = rest.slice(close + 1);
      continue;
    }
    break;
  }
  return { stamps, meta, rest };
}

function offsetFromMeta(meta: Record<string, string>): number {
  const raw = meta.offset;
  if (raw === undefined) return 0;
  const value = Number.parseInt(raw, 10);
  return Number.isFinite(value) ? value : 0;
}

function cleanText(text: string): string {
  return decodeEntities(text.replace(/\u200b/g, '')).replace(/\s+/g, ' ').trim();
}

function isInstrumentalMarker(text: string): boolean {
  const t = text.trim();
  return INSTRUMENTAL_MARKERS.some((re) => re.test(t));
}

function isEmptyMarker(text: string): boolean {
  const t = text.trim();
  return EMPTY_MARKERS.some((re) => re.test(t));
}

/**
 * 增强 LRC：<mm:ss.xx>word<mm:ss.xx>word...
 * 返回去掉标签后的整行文本与逐字（end 留空表示延续到下一个字或行尾）。
 */
function parseEnhancedWords(decoded: string, baseStart: number): { text: string; words: TempWord[] } | null {
  const tagRe = /<([^<>]+)>/g;
  const words: TempWord[] = [];
  let cursor = 0;
  let currentTime = baseStart;
  let sawValidTag = false;
  let match: RegExpExecArray | null;
  while ((match = tagRe.exec(decoded)) !== null) {
    const ts = parseTimestamp(match[1]);
    if (ts === null) continue;
    sawValidTag = true;
    const chunk = decoded.slice(cursor, match.index);
    if (chunk.length > 0) {
      words.push({ text: chunk, start: currentTime });
    }
    cursor = match.index + match[0].length;
    currentTime = ts;
  }
  if (!sawValidTag) return null;
  const tail = decoded.slice(cursor);
  if (tail.length > 0) {
    words.push({ text: tail, start: currentTime });
  }
  const filled = words.filter((w) => w.text.length > 0);
  const text = cleanText(filled.map((w) => w.text).join(''));
  if (!text) return null;
  return { text, words: filled };
}

function parseLrcText(input: string, options: { allowEnhanced: boolean }): RawParseResult {
  const result: RawParseResult = {
    lines: [],
    meta: {},
    offset: 0,
    plainLines: [],
    hasWordTags: false,
    format: 'lrc',
    warnings: [],
  };
  const rawLines = input.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);

  for (const rawLine of rawLines) {
    if (!rawLine.trim()) continue;
    const { stamps, meta, rest } = extractLeadingTags(rawLine);
    for (const [key, value] of meta) {
      if (!(key in result.meta)) result.meta[key] = decodeEntities(value);
    }

    const decoded = decodeEntities(rest.replace(/\u200b/g, '')).trim();
    if (!stamps.length) {
      if (decoded && !meta.length) result.plainLines.push(decoded);
      continue;
    }
    if (!decoded) continue;

    const enhanced = options.allowEnhanced ? parseEnhancedWords(decoded, stamps[0]) : null;
    if (enhanced && stamps.length) {
      result.hasWordTags = true;
      const shiftBase = stamps[0];
      for (const stamp of stamps) {
        const delta = stamp - shiftBase;
        result.lines.push({
          start: stamp,
          text: enhanced.text,
          words: enhanced.words.map((w) => ({
            text: w.text,
            start: w.start + delta,
            end: w.end,
          })),
        });
      }
    } else {
      const text = cleanText(decoded);
      if (!text) continue;
      for (const stamp of stamps) {
        result.lines.push({ start: stamp, text });
      }
    }
  }

  result.offset = offsetFromMeta(result.meta);
  if (result.hasWordTags) result.format = 'enhanced-lrc';
  return result;
}

/** 解析 "(start,duration[,flag])text" 形态的逐字标签（YRC / 前缀式 QRC） */
function parsePrefixedWordTokens(body: string, lineStart: number, lineDuration: number, relative: boolean): TempWord[] {
  const tokenRe = /\((\d+),(\d+)(?:,-?\d+)?\)/g;
  const marks: Array<{ index: number; end: number; offset: number; duration: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(body)) !== null) {
    marks.push({
      index: m.index,
      end: m.index + m[0].length,
      offset: Number(m[1]),
      duration: Number(m[2]),
    });
  }
  if (!marks.length) return [];
  let useRelative = relative;
  if (!useRelative && lineStart > 0 && marks[0].offset < lineStart - 1000) {
    // 容错：有些镜像把 QRC 的相对偏移标成了 YRC 样式
    useRelative = true;
  }
  const words: TempWord[] = [];
  for (let i = 0; i < marks.length; i += 1) {
    const mark = marks[i];
    const next = marks[i + 1];
    const text = body.slice(mark.end, next ? next.index : body.length);
    if (!text) continue;
    const start = useRelative ? lineStart + mark.offset : mark.offset;
    const end = Math.max(start, start + mark.duration);
    words.push({ text, start, end: Math.max(end, start) });
  }
  if (!words.length && lineDuration > 0) return [];
  return words;
}

/** 解析 "text(offset,duration)text(offset,duration)" 形态（QRC 常见形态，offset 相对行首） */
function parseSuffixedWordTokens(body: string, lineStart: number, lineDuration: number): TempWord[] {
  const tokenRe = /\((\d+),(\d+)(?:,-?\d+)?\)/g;
  const marks: Array<{ index: number; start: number; end: number; offset: number; duration: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(body)) !== null) {
    marks.push({
      index: m.index,
      start: m.index,
      end: m.index + m[0].length,
      offset: Number(m[1]),
      duration: Number(m[2]),
    });
  }
  if (!marks.length) return [];
  const words: TempWord[] = [];
  let cursor = 0;
  for (let i = 0; i < marks.length; i += 1) {
    const mark = marks[i];
    const text = body.slice(cursor, mark.index);
    cursor = mark.end;
    if (!text) continue;
    const start = lineStart + mark.offset;
    const end = Math.max(start, start + Math.max(mark.duration, 0));
    words.push({ text, start, end });
  }
  // 尾部的无标签文本（罕见）归入行时长的末尾
  const tail = body.slice(cursor);
  if (tail) {
    const last = words[words.length - 1];
    const tailStart = Math.max(lineStart, last?.end ?? lineStart);
    const fallbackEnd = lineStart + Math.max(lineDuration, 0);
    words.push({ text: tail, start: tailStart, end: Math.max(tailStart, fallbackEnd) });
  }
  if (!words.length) return [];
  // 按偏移排序，避免上游偶发的乱序 token 破坏时间轴
  return words.slice().sort((a, b) => a.start - b.start);
}

function parseYrcText(input: string): RawParseResult {
  const result: RawParseResult = {
    lines: [],
    meta: {},
    offset: 0,
    plainLines: [],
    hasWordTags: false,
    format: 'yrc',
    warnings: [],
  };
  const rawLines = input.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);
  for (const rawLine of rawLines) {
    const line = rawLine.trim();
    if (!line) continue;
    const lineMatch = /^\[(\d+),(\d+)\](.*)$/.exec(line);
    if (!lineMatch) {
      const metaMatch = /^\[([a-zA-Z_]+):([^\]]*)\]$/.exec(line);
      if (metaMatch) {
        const key = metaMatch[1].toLowerCase();
        if (!(key in result.meta)) result.meta[key] = decodeEntities(metaMatch[2].trim());
      }
      continue;
    }
    const start = Number(lineMatch[1]);
    const duration = Number(lineMatch[2]);
    if (!Number.isFinite(start) || !Number.isFinite(duration)) continue;
    const body = decodeEntities(lineMatch[3].replace(/\u200b/g, ''));
    const words = parsePrefixedWordTokens(body, start, duration, false);
    if (words.length) {
      const text = cleanText(words.map((w) => w.text).join(''));
      if (!text) continue;
      result.lines.push({ start, duration, text, words });
      result.hasWordTags = true;
    } else {
      const plain = cleanText(body.replace(/\([^)]*\)/g, ''));
      if (plain) result.lines.push({ start, duration, text: plain });
    }
  }
  result.offset = offsetFromMeta(result.meta);
  return result;
}

function unwrapQrc(input: string): string {
  const match = /LyricContent\s*=\s*"([\s\S]*?)"/.exec(input);
  const content = match ? match[1] : input;
  return decodeEntities(content);
}

function parseQrcText(input: string): RawParseResult {
  const result: RawParseResult = {
    lines: [],
    meta: {},
    offset: 0,
    plainLines: [],
    hasWordTags: false,
    format: 'qrc',
    warnings: [],
  };
  const content = unwrapQrc(input);
  const rawLines = content.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);
  for (const rawLine of rawLines) {
    const line = rawLine.trim();
    if (!line) continue;
    const lineMatch = /^\[(\d+),(\d+)\](.*)$/.exec(line);
    if (!lineMatch) {
      const metaMatch = /^\[([a-zA-Z_]+):([^\]]*)\]$/.exec(line);
      if (metaMatch) {
        const key = metaMatch[1].toLowerCase();
        if (!(key in result.meta)) result.meta[key] = metaMatch[2].trim();
      }
      continue;
    }
    const start = Number(lineMatch[1]);
    const duration = Number(lineMatch[2]);
    const body = lineMatch[3].replace(/\u200b/g, '');
    if (!body.trim()) continue;
    let words = parseSuffixedWordTokens(body, start, duration);
    if (!words.length) words = parsePrefixedWordTokens(body, start, duration, true);
    if (words.length) {
      const text = cleanText(words.map((w) => w.text).join(''));
      if (!text) continue;
      result.lines.push({ start, duration, text, words });
      result.hasWordTags = true;
    } else {
      const plain = cleanText(body);
      if (plain) result.lines.push({ start, duration, text: plain });
    }
  }
  result.offset = offsetFromMeta(result.meta);
  return result;
}

function safeParse<T>(fn: () => T, fallback: T, warnings: string[], label: string): T {
  try {
    return fn();
  } catch (error) {
    warnings.push(`${label} 解析异常：${error instanceof Error ? error.message : String(error)}`);
    return fallback;
  }
}

function shiftAuxiliary(lines: TempLine[], offset: number, warnings: string[], label: string): AuxLine[] {
  try {
    const aux: AuxLine[] = [];
    for (const line of lines) {
      const text = cleanText(line.text);
      if (!text) continue;
      const start = Math.round(line.start + offset);
      if (start < 0) continue;
      aux.push({ start, text });
    }
    aux.sort((a, b) => a.start - b.start);
    // 同一时间戳重复出现时仅保留第一条
    const deduped: AuxLine[] = [];
    for (const item of aux) {
      if (!deduped.length || deduped[deduped.length - 1].start !== item.start) deduped.push(item);
    }
    return deduped;
  } catch (error) {
    warnings.push(`${label} 对齐异常：${error instanceof Error ? error.message : String(error)}`);
    return [];
  }
}

function mergeAuxiliary(
  lines: TempLine[],
  aux: AuxLine[],
  field: 'translation' | 'romaji',
  toleranceMs: number,
  offset: number,
): boolean {
  if (!aux.length || !lines.length) return false;
  const used = new Set<number>();
  let filled = false;
  for (const line of lines) {
    let bestIndex = -1;
    let bestDiff = Number.POSITIVE_INFINITY;
    const lineStart = Math.max(0, Math.round(line.start + offset));
    for (let i = 0; i < aux.length; i += 1) {
      if (used.has(i)) continue;
      const diff = Math.abs(aux[i].start - lineStart);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestIndex = i;
      }
    }
    if (bestIndex >= 0 && bestDiff <= toleranceMs) {
      used.add(bestIndex);
      const text = aux[bestIndex].text;
      if (text && text !== line.text && !line[field]) {
        line[field] = text;
        filled = true;
      }
    }
  }
  return filled;
}

function pickAuxiliary(
  sourceText: string | undefined,
  fallbackText: string | undefined,
  warnings: string[],
  label: string,
): AuxLine[] {
  const candidates = [sourceText, fallbackText];
  for (const candidate of candidates) {
    if (!candidate || !candidate.trim()) continue;
    const parsed = safeParse(
      () => parseLrcText(candidate, { allowEnhanced: false }),
      null as RawParseResult | null,
      warnings,
      label,
    );
    if (!parsed || !parsed.lines.length) continue;
    const offset = parsed.offset;
    const aux = shiftAuxiliary(parsed.lines, offset, warnings, label);
    if (aux.length) return aux;
  }
  return [];
}

function finalizeSyncLines(
  rawLines: TempLine[],
  offset: number,
  warnings: string[],
): LyricLine[] {
  const prepared: TempLine[] = [];
  for (const line of rawLines) {
    if (!line.text.trim()) continue;
    const start = Math.max(0, Math.round(line.start + offset));
    let words: TempWord[] | undefined;
    if (line.words?.length) {
      words = [];
      for (const word of line.words) {
        if (!word.text) continue;
        const ws = Math.max(0, Math.round(word.start + offset));
        const we = word.end === undefined ? undefined : Math.max(ws, Math.round(word.end + offset));
        words.push({ text: word.text, start: ws, end: we });
      }
      if (!words.length) words = undefined;
    }
    prepared.push({
      start,
      duration: line.duration !== undefined ? Math.max(0, Math.round(line.duration)) : undefined,
      text: line.text.trim(),
      words,
      translation: line.translation,
      romaji: line.romaji,
    });
  }
  prepared.sort((a, b) => a.start - b.start);

  // 先补全逐字尾部时间（增强 LRC 的最后一个字延续到行尾）
  for (const line of prepared) {
    if (!line.words?.length) continue;
    for (let i = 0; i < line.words.length; i += 1) {
      const current = line.words[i];
      const next = line.words[i + 1];
      if (current.end === undefined) {
        current.end = next ? Math.max(current.start, next.start) : undefined;
      }
      if (next && next.start < current.start) {
        warnings.push(`逐字时间戳乱序：${line.text}`);
      }
    }
  }

  const result: LyricLine[] = [];
  for (let i = 0; i < prepared.length; i += 1) {
    const line = prepared[i];
    const nextStart = prepared[i + 1]?.start;
    const lastWord = line.words?.[line.words.length - 1];
    const explicitLastWordEnd = lastWord?.end ?? 0;
    const hasExplicitWordEnd = lastWord?.end !== undefined;
    let end: number;
    if (nextStart !== undefined && nextStart > line.start) {
      end = nextStart;
    } else if (line.duration !== undefined && line.duration > 0) {
      end = Math.max(line.start + line.duration, hasExplicitWordEnd ? explicitLastWordEnd : 0);
    } else if (hasExplicitWordEnd && explicitLastWordEnd > line.start) {
      end = explicitLastWordEnd;
    } else {
      end = line.start + DEFAULT_LAST_LINE_MS;
    }
    end = Math.max(end, line.start + 1);

    let words: LyricWord[] | undefined;
    if (line.words?.length) {
      words = line.words.map((w) => {
        const wordStart = Math.min(w.start, end);
        const wordEnd = w.end === undefined ? end : Math.min(Math.max(w.end, wordStart), end);
        return { text: w.text, start: wordStart, end: Math.max(wordEnd, wordStart) };
      });
    }

    result.push({
      index: i,
      start: line.start,
      end,
      text: line.text,
      ...(words ? { words } : {}),
      ...(line.translation ? { translation: line.translation } : {}),
      ...(line.romaji ? { romaji: line.romaji } : {}),
    });
  }
  return result;
}

function emptyResult(
  kind: 'instrumental' | 'empty',
  format: LyricFormat,
  meta: Record<string, string>,
  warnings: string[],
): ParsedLyrics {
  return {
    kind,
    format,
    lines: [],
    wordSynced: false,
    hasTranslation: false,
    hasRomaji: false,
    meta,
    warnings,
    plainText: '',
  };
}

/**
 * 歌词总解析入口：将网易云 /lyric/new 或 /lyric 返回的原始结构统一为 ParsedLyrics。
 * 永不抛出异常；异常输入会降级为空歌词并写入 warnings。
 *
 * 优先级：YRC（逐字） → QRC（逐字） → TTML（逐字 / 逐行） → 增强 LRC（逐字） → 标准 LRC（逐行） → klyric 兜底。
 * 翻译 / 罗马音与 SPlayer-Next 一致：优先 ytlrc / yromalrc（时间戳更贴合逐字行边界），
 * 缺失时再回退 tlyric / romalrc；TTML 行内嵌的翻译 / 罗马音优先保留。
 * 偏移约定：[offset:N] 正值表示整体延后 N 毫秒（start = raw + N）。
 */
export function parseLyrics(raw: RawLyricPayload | null | undefined): ParsedLyrics {
  const warnings: string[] = [];
  if (!raw || typeof raw !== 'object') {
    return emptyResult('empty', 'none', {}, warnings);
  }

  const meta: Record<string, string> = {};
  const applyMeta = (m: Record<string, string>) => {
    for (const [k, v] of Object.entries(m)) {
      if (!(k in meta)) meta[k] = v;
    }
  };

  // 1. 选择主歌词格式：YRC（逐字）→ QRC（逐字）→ TTML → 增强/标准 LRC → klyric（最后备选）
  const yrcText = typeof raw.yrc?.lyric === 'string' ? raw.yrc.lyric : '';
  const qrcText = typeof raw.qrc?.lyric === 'string' ? raw.qrc.lyric : '';
  const ttmlText =
    typeof raw.ttml === 'string'
      ? raw.ttml
      : typeof raw.ttml?.lyric === 'string'
        ? raw.ttml.lyric
        : '';
  const lrcText = typeof raw.lrc?.lyric === 'string' ? raw.lrc.lyric : '';
  const klyricText = typeof raw.klyric?.lyric === 'string' ? raw.klyric.lyric : '';
  const mainSources: Array<{ text: string; kind: 'yrc' | 'qrc' | 'ttml' | 'lrc' }> = [
    { text: yrcText, kind: 'yrc' },
    { text: qrcText, kind: 'qrc' },
    { text: ttmlText, kind: 'ttml' },
    { text: lrcText, kind: 'lrc' },
    { text: klyricText, kind: 'lrc' },
  ];

  let chosen: RawParseResult | null = null;
  for (const source of mainSources) {
    if (!source.text.trim()) continue;
    const parsed = safeParse(
      () => {
        if (source.kind === 'yrc') return parseYrcText(source.text);
        if (source.kind === 'qrc') return parseQrcText(source.text);
        if (source.kind === 'ttml') {
          const ttml = parseTtml(source.text);
          if (ttml.warnings.length) warnings.push(...ttml.warnings);
          const result: RawParseResult = {
            lines: ttml.lines.map((line) => ({
              ...line,
              words: line.words ? line.words.map((word) => ({ ...word })) : undefined,
            })),
            meta: ttml.meta,
            offset: 0,
            plainLines: [],
            hasWordTags: ttml.hasWordTiming,
            format: 'ttml',
            warnings: [],
          };
          return result;
        }
        return parseLrcText(source.text, { allowEnhanced: true });
      },
      null as RawParseResult | null,
      warnings,
      `${source.kind.toUpperCase()} 歌词`,
    );
    if (!parsed) continue;
    applyMeta(parsed.meta);
    if (parsed.lines.length > 0) {
      chosen = parsed;
      break;
    }
  }

  // 2. 没有时间轴内容：判定纯音乐 / 无歌词 / 纯文本
  if (!chosen || chosen.lines.length === 0) {
    // 收集所有主歌词来源中的纯文本行（无时间轴歌词）
    const plainCandidates: string[] = [];
    const collectPlain = (text: string, label: string) => {
      if (!text.trim()) return;
      const parsed = safeParse(
        () => parseLrcText(text, { allowEnhanced: false }),
        null as RawParseResult | null,
        warnings,
        label,
      );
      if (parsed) {
        applyMeta(parsed.meta);
        plainCandidates.push(...parsed.plainLines);
      }
    };
    collectPlain(lrcText, 'LRC 文本');
    collectPlain(klyricText, 'klyric 文本');

    const hasAuxiliaryText = [
      raw.tlyric?.lyric,
      raw.ytlrc?.lyric,
      raw.romalrc?.lyric,
      raw.yromalrc?.lyric,
    ].some((text) => typeof text === 'string' && text.trim().length > 0);
    if (hasAuxiliaryText) {
      warnings.push('仅发现翻译或罗马音歌词，缺少主歌词时间轴');
    }

    const plain = plainCandidates.map(cleanText).filter(Boolean);
    const nonEmptyPlain = plain.filter((t) => !isEmptyMarker(t));
    const nonMarkerPlain = nonEmptyPlain.filter((t) => !isInstrumentalMarker(t));
    const pureMusicFlag = isLyricFlagEnabled(raw.pureMusic);
    const noLyricFlag = isLyricFlagEnabled(raw.noLyric);

    if (pureMusicFlag) {
      return emptyResult('instrumental', 'none', meta, warnings);
    }
    if (nonMarkerPlain.length > 0) {
      return {
        kind: 'unsynced',
        format: 'none',
        lines: [],
        wordSynced: false,
        hasTranslation: false,
        hasRomaji: false,
        meta,
        warnings,
        plainText: nonMarkerPlain.join('\n'),
      };
    }
    if (plain.some((t) => isInstrumentalMarker(t))) {
      return emptyResult('instrumental', 'none', meta, warnings);
    }
    if (noLyricFlag || plain.length > 0) {
      return emptyResult('empty', 'none', meta, warnings);
    }
    return emptyResult('empty', 'none', meta, warnings);
  }

  // 3. 统一偏移并整理主歌词行：过滤“纯音乐，请欣赏 / 暂无歌词”等占位行
  const offset = chosen.offset;
  const cleanedTimedLines = chosen.lines.map((line) => ({ ...line, text: cleanText(line.text) }));
  const hasTimedInstrumentalMarker = cleanedTimedLines.some((line) => isInstrumentalMarker(line.text));
  const hasTimedEmptyMarker = cleanedTimedLines.some((line) => isEmptyMarker(line.text));
  const contentLines = cleanedTimedLines.filter(
    (line) => !isInstrumentalMarker(line.text) && !isEmptyMarker(line.text) && line.text.length > 0,
  );
  if (contentLines.length === 0) {
    applyMeta(chosen.meta);
    if (hasTimedInstrumentalMarker || isLyricFlagEnabled(raw.pureMusic)) {
      return emptyResult('instrumental', 'none', meta, warnings);
    }
    if (hasTimedEmptyMarker || isLyricFlagEnabled(raw.noLyric)) {
      return emptyResult('empty', 'none', meta, warnings);
    }
    return emptyResult('empty', 'none', meta, warnings);
  }
  // 4. 合并翻译与罗马音（在应用 offset 前写入，对齐时统一加上主歌词 offset）
  const translationAux = pickAuxiliary(
    typeof raw.ytlrc?.lyric === 'string' ? raw.ytlrc.lyric : undefined,
    typeof raw.tlyric?.lyric === 'string' ? raw.tlyric.lyric : undefined,
    warnings,
    '翻译歌词',
  );
  const romajiAux = pickAuxiliary(
    typeof raw.yromalrc?.lyric === 'string' ? raw.yromalrc.lyric : undefined,
    typeof raw.romalrc?.lyric === 'string' ? raw.romalrc.lyric : undefined,
    warnings,
    '罗马音歌词',
  );

  const workingLines: TempLine[] = contentLines.map((line) => ({
    ...line,
    words: line.words ? line.words.map((word) => ({ ...word })) : undefined,
  }));
  const hasTranslation = mergeAuxiliary(
    workingLines,
    translationAux,
    'translation',
    AUXILIARY_MERGE_TOLERANCE_MS,
    offset,
  );
  const hasRomaji = mergeAuxiliary(workingLines, romajiAux, 'romaji', AUXILIARY_MERGE_TOLERANCE_MS, offset);

  const lines = finalizeSyncLines(workingLines, offset, warnings);
  const wordSynced = lines.some((line) => Boolean(line.words?.length));
  const format: LyricFormat = chosen.hasWordTags
    ? chosen.format
    : chosen.format === 'enhanced-lrc'
      ? 'lrc'
      : chosen.format;

  return {
    kind: 'synced',
    format,
    lines,
    wordSynced,
    hasTranslation: hasTranslation || lines.some((l) => Boolean(l.translation)),
    hasRomaji: hasRomaji || lines.some((l) => Boolean(l.romaji)),
    meta,
    warnings,
    plainText: '',
  };
}
