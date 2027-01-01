/**
 * TTML（Apple Music / 部分第三方平台常用的定时文本标记语言）独立解析器。
 * - 不依赖 DOM / DOMParser，可在 Node 测试与渲染进程共用；
 * - 支持 <p begin end dur> 行级时间、<span begin end dur> 逐字时间；
 * - 支持 ttm:role="x-translation" / "x-roman" / "x-romaji" 行内翻译与罗马音，
 *   x-bg 背景人声会从主歌词中剔除；
 * - 解析失败或脏数据不抛异常，返回 warnings。
 */

export interface TtmlWord {
  text: string;
  start: number;
  end?: number;
}

export interface TtmlLine {
  start: number;
  duration?: number;
  text: string;
  words?: TtmlWord[];
  translation?: string;
  romaji?: string;
}

export interface TtmlParseResult {
  lines: TtmlLine[];
  meta: Record<string, string>;
  warnings: string[];
  hasWordTiming: boolean;
}

const BASIC_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

function decodeXmlEntities(input: string): string {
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
    return BASIC_ENTITIES[body.toLowerCase()] ?? whole;
  });
}

/** TTML 时间：hh:mm:ss.mmm / mm:ss.mmm / ss.mmm / "12.5s" / "1500ms"；返回毫秒或 null */
export function parseTtmlTimestamp(input: string | undefined | null): number | null {
  if (typeof input !== 'string') return null;
  const value = input.trim();
  if (!value) return null;

  const clock = /^(?:(\d{1,3}):)?(\d{1,3}):(\d{2})(?:[.,](\d{1,3}))?$/.exec(value);
  if (clock) {
    const hasHours = clock[1] !== undefined;
    const hours = hasHours ? Number(clock[1]) : 0;
    const minutes = Number(clock[2]);
    const seconds = Number(clock[3]);
    if (!Number.isFinite(seconds) || seconds > 59) return null;
    if (hasHours && minutes > 59) return null;
    const millis = clock[4] ? Number(clock[4].padEnd(3, '0').slice(0, 3)) : 0;
    return ((hours * 60 + minutes) * 60 + seconds) * 1000 + millis;
  }

  const offset = /^(\d+(?:\.\d+)?)(ms|s)$/.exec(value);
  if (offset) {
    const amount = Number(offset[1]);
    if (!Number.isFinite(amount) || amount < 0) return null;
    return Math.round(offset[2] === 's' ? amount * 1000 : amount);
  }

  // 纯数字按秒处理（部分生成器会省略单位）
  const bare = /^(\d+(?:\.\d+)?)$/.exec(value);
  if (bare) {
    const seconds = Number(bare[1]);
    return Number.isFinite(seconds) ? Math.round(seconds * 1000) : null;
  }
  return null;
}

function parseAttributes(source: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRe = /([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let match: RegExpExecArray | null;
  while ((match = attrRe.exec(source)) !== null) {
    attrs[match[1].toLowerCase()] = decodeXmlEntities(match[2] ?? match[3] ?? '');
  }
  return attrs;
}

type SpanRole = 'main' | 'translation' | 'romaji' | 'background';

function classifyRole(attrs: Record<string, string>): SpanRole {
  const role = (
    attrs['ttm:role'] ??
    attrs.role ??
    attrs['itunes:role'] ??
    attrs.class ??
    ''
  ).toLowerCase();
  if (!role) return 'main';
  if (role.includes('translation') || role === 'x-zh' || role === 'x-translated') return 'translation';
  if (role.includes('roman') || role === 'x-romaji' || role === 'x-phonetic') return 'romaji';
  if (role.includes('bg') || role.includes('background') || role.includes('vocal')) return 'background';
  return 'main';
}

interface SpanFrame {
  role: SpanRole;
  begin?: number;
  end?: number;
}

interface Segment {
  text: string;
  role: SpanRole;
  begin?: number;
  end?: number;
}

function cleanInlineText(text: string): string {
  return text.replace(/\u200b/g, '').replace(/\s+/g, ' ').trim();
}

function parseParagraph(attrs: Record<string, string>, inner: string): TtmlLine | null {
  const begin = parseTtmlTimestamp(attrs.begin);
  if (begin === null) return null;
  const endAttr = parseTtmlTimestamp(attrs.end);
  const durAttr = parseTtmlTimestamp(attrs.dur);
  let lineEnd = endAttr ?? (durAttr !== null ? begin + durAttr : undefined);
  if (lineEnd !== undefined && lineEnd < begin) lineEnd = begin;

  const stack: SpanFrame[] = [];
  const segments: Segment[] = [];
  const tagRe = /<(\/?)([a-zA-Z][\w:.-]*)([^>]*)>|([^<]+)/g;
  let match: RegExpExecArray | null;
  while ((match = tagRe.exec(inner)) !== null) {
    if (match[4] !== undefined) {
      const text = decodeXmlEntities(match[4].replace(/\u200b/g, ''));
      if (!text) continue;
      const roleFrame = [...stack].reverse().find((frame) => frame.role !== 'main');
      const timingFrame = [...stack].reverse().find((frame) => frame.begin !== undefined || frame.end !== undefined);
      segments.push({
        text,
        role: roleFrame ? roleFrame.role : 'main',
        begin: timingFrame?.begin,
        end: timingFrame?.end,
      });
      continue;
    }
    const closing = match[1] === '/';
    const tag = match[2].toLowerCase();
    const rawAttrs = match[3] ?? '';
    if (tag === 'br') {
      if (!closing) {
        const brRoleFrame = [...stack].reverse().find((frame) => frame.role !== 'main');
        segments.push({ text: ' ', role: brRoleFrame ? brRoleFrame.role : 'main' });
      }
      continue;
    }
    if (tag !== 'span') continue;
    if (closing) {
      if (stack.length) stack.pop();
      continue;
    }
    if (rawAttrs.trim().endsWith('/')) continue;
    const spanAttrs = parseAttributes(rawAttrs);
    const spanBegin = parseTtmlTimestamp(spanAttrs.begin);
    const spanEndAttr = parseTtmlTimestamp(spanAttrs.end);
    const spanDur = parseTtmlTimestamp(spanAttrs.dur);
    let spanEnd: number | undefined = spanEndAttr ?? undefined;
    if (spanEnd === undefined && spanBegin !== null && spanDur !== null) spanEnd = spanBegin + spanDur;
    stack.push({
      role: classifyRole(spanAttrs),
      ...(spanBegin !== null ? { begin: spanBegin } : {}),
      ...(spanEnd !== undefined ? { end: spanEnd } : {}),
    });
  }

  const mainSegments = segments.filter(
    (segment) => segment.role === 'main' || segment.role === 'translation' || segment.role === 'romaji',
  );
  const separate = (role: 'translation' | 'romaji') =>
    cleanInlineText(
      segments
        .filter((segment) => segment.role === role)
        .map((segment) => segment.text)
        .join(''),
    );
  const translation = separate('translation');
  const romaji = separate('romaji');

  const wordsSource = mainSegments.filter((segment) => segment.role === 'main');
  const fullText = cleanInlineText(wordsSource.map((segment) => segment.text).join(''));
  if (!fullText) return null;

  const hasExplicitWordTiming = wordsSource.some(
    (segment) => segment.role === 'main' && (segment.begin !== undefined || segment.end !== undefined),
  );
  let words: TtmlWord[] | undefined;
  if (hasExplicitWordTiming) {
    const temp: Array<{ text: string; start?: number; end?: number }> = [];
    for (const segment of wordsSource) {
      if (!segment.text) continue;
      if (!segment.text.trim()) {
        const previous = temp[temp.length - 1];
        if (previous) previous.text += segment.text;
        else temp.push({ text: segment.text });
        continue;
      }
      temp.push({
        text: segment.text,
        ...(segment.begin !== undefined ? { start: segment.begin } : {}),
        ...(segment.end !== undefined ? { end: segment.end } : {}),
      });
    }
    let cursor = begin;
    const built: TtmlWord[] = [];
    for (let index = 0; index < temp.length; index += 1) {
      const item = temp[index];
      const start = Math.max(0, item.start ?? cursor);
      cursor = Math.max(cursor, start);
      let end = item.end;
      if (end === undefined) {
        const next = temp.slice(index + 1).find((candidate) => candidate.start !== undefined);
        end = next?.start ?? lineEnd;
      }
      if (end !== undefined && end < start) end = start;
      const text = built.length === 0 ? item.text.replace(/^\s+/, '') : item.text;
      built.push({ text, start, ...(end !== undefined ? { end: Math.max(start, end) } : {}) });
    }
    if (built.length) {
      // 去掉行尾空白
      const last = built[built.length - 1];
      last.text = last.text.replace(/\s+$/, '');
      const filtered = built.filter((word) => word.text.length > 0);
      if (filtered.length) words = filtered;
    }
  }

  const lineText = words
    ? cleanInlineText(words.map((word) => word.text).join(''))
    : fullText;
  if (!lineText) return null;
  return {
    start: Math.max(0, begin),
    ...(lineEnd !== undefined && lineEnd > begin ? { duration: lineEnd - begin } : {}),
    text: lineText,
    ...(words ? { words } : {}),
    ...(translation ? { translation } : {}),
    ...(romaji ? { romaji } : {}),
  };
}

export function parseTtml(input: string): TtmlParseResult {
  const result: TtmlParseResult = { lines: [], meta: {}, warnings: [], hasWordTiming: false };
  if (typeof input !== 'string' || !input.trim()) return result;
  try {
    const source = input.replace(/^\uFEFF/, '').replace(/<!--[\s\S]*?-->/g, '');
    const headMatch = /<head\b[^>]*>([\s\S]*?)<\/head>/i.exec(source);
    if (headMatch) {
      const title = /<ttm:title[^>]*>([\s\S]*?)<\/ttm:title>/i.exec(headMatch[1]);
      if (title) result.meta.title = cleanInlineText(decodeXmlEntities(title[1]));
      const lang = /<ttm:language[^>]*>([\s\S]*?)<\/ttm:language>/i.exec(headMatch[1]);
      if (lang) result.meta.language = cleanInlineText(decodeXmlEntities(lang[1]));
    }
    const ttAttrs = /<tt\b([^>]*)>/i.exec(source);
    if (ttAttrs) {
      const attrs = parseAttributes(ttAttrs[1]);
      const timing = attrs['itunes:timing'];
      if (timing) result.meta.timing = timing;
      if (attrs['xml:lang'] && !result.meta.language) result.meta.language = attrs['xml:lang'];
    }

    const bodyMatch = /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(source);
    const body = bodyMatch ? bodyMatch[1] : source;
    const paragraphRe = /<p\b([^>]*)>([\s\S]*?)<\/p>/gi;
    let match: RegExpExecArray | null;
    while ((match = paragraphRe.exec(body)) !== null) {
      const attrs = parseAttributes(match[1] ?? '');
      try {
        const line = parseParagraph(attrs, match[2] ?? '');
        if (line) {
          result.lines.push(line);
          if (line.words?.length) result.hasWordTiming = true;
        }
      } catch (error) {
        result.warnings.push(`TTML 行解析异常：${error instanceof Error ? error.message : String(error)}`);
      }
    }
    result.lines.sort((a, b) => a.start - b.start);
  } catch (error) {
    result.warnings.push(`TTML 解析异常：${error instanceof Error ? error.message : String(error)}`);
  }
  return result;
}
