import type { LyricLine, ParsedLyrics } from './types';

/**
 * 歌词版本校验与自动平移（独立实现，语义对齐 SPlayer-Next 的候选歌词验证思路）：
 * - 将候选歌词与基准歌词做文本相似度匹配，判断是否为同一版本；
 * - 同一版本且整体时间轴存在固定偏移时，估算偏移量并在上限内自动平移校正；
 * - 文本差异过大或偏移超过上限（默认 10 秒）视为不同版本并拒绝，保留基准歌词；
 * - 多版本候选中优先选择带逐字时间轴、翻译 / 罗马音更完整的版本。
 */

export const DEFAULT_MAX_AUTO_SHIFT_MS = 10_000;
export const DEFAULT_MIN_SHIFT_MS = 80;
export const DEFAULT_MIN_OVERLAP_RATIO = 0.38;
export const DEFAULT_LINE_SIMILARITY_THRESHOLD = 0.72;
export const DEFAULT_SAME_TOLERANCE_MS = 350;

export interface LyricVerifyOptions {
  /** 允许自动平移的最大绝对偏移（毫秒），默认 10s */
  maxShiftMs?: number;
  /** 小于该偏移（毫秒）视为同一时间轴，不平移 */
  minShiftMs?: number;
  /** 命中基准歌词行的最低占比 */
  minOverlapRatio?: number;
  /** 单行文本相似度阈值（0-1） */
  lineSimilarityThreshold?: number;
  /** 判定时间轴对齐的残差容差（毫秒） */
  sameToleranceMs?: number;
}

export type LyricVersionVerdict = 'same' | 'shifted' | 'different';

export interface LyricVersionComparison {
  verdict: LyricVersionVerdict;
  /** median(candidate.start - baseline.start)；正数表示候选整体更晚，需要向左平移 -offsetMs */
  offsetMs: number;
  matchedLines: number;
  overlapRatio: number;
  similarity: number;
  alignedRatio: number;
}

export interface LyricSelectionResult {
  lyrics: ParsedLyrics;
  /** 选用基准歌词，或选用 candidates 中的第几个（0-based） */
  chosen: 'baseline' | number;
  verdict: 'baseline' | 'same' | 'shifted';
  /** 实际应用的平移量（毫秒，已加到候选歌词时间轴上） */
  appliedShiftMs: number;
  compared: number;
  /** 被判定为不同版本而拒绝的候选索引（0-based） */
  rejected: number[];
}

function toLines(input: ParsedLyrics | LyricLine[]): LyricLine[] {
  const lines = Array.isArray(input) ? input : input.lines;
  return lines.filter((line) => typeof line.text === 'string' && line.text.trim().length > 0);
}

/** 归一化文本：去空白、标点、大小写与常见装饰符号，仅保留可比较的字符 */
export function normalizeLyricText(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\u3000]+/g, '')
    .replace(/[.,!?;:'"`~\-—_()[\]{}<>·…，。！？；：、“”‘’（）【】《》〈〉「」『』～]/g, '');
}

function bigrams(text: string): string[] {
  if (text.length <= 1) return text ? [text] : [];
  const grams: string[] = [];
  for (let i = 0; i < text.length - 1; i += 1) grams.push(text.slice(i, i + 2));
  return grams;
}

/** 两行文本相似度（0-1）：短文本用字符相等，长文本用 bigram Dice 系数 + 包含关系 */
export function lyricTextSimilarity(a: string, b: string): number {
  const na = normalizeLyricText(a);
  const nb = normalizeLyricText(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (na.length <= 2 || nb.length <= 2) {
    const setA = new Set(na);
    const setB = new Set(nb);
    let common = 0;
    for (const ch of setA) if (setB.has(ch)) common += 1;
    return (2 * common) / (setA.size + setB.size);
  }
  const ga = bigrams(na);
  const gb = bigrams(nb);
  const counts = new Map<string, number>();
  for (const gram of ga) counts.set(gram, (counts.get(gram) ?? 0) + 1);
  let overlap = 0;
  for (const gram of gb) {
    const count = counts.get(gram) ?? 0;
    if (count > 0) {
      overlap += 1;
      counts.set(gram, count - 1);
    }
  }
  const dice = (2 * overlap) / (ga.length + gb.length);
  // 一行是另一行子串（例如候选少了语气词）时给一定补偿
  const containsBonus = na.includes(nb) || nb.includes(na) ? 0.12 : 0;
  return Math.min(1, dice + containsBonus);
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * 比较候选歌词与基准歌词的版本一致性。
 * offsetMs 采用「候选行起点 - 基准行起点」的中位数；负数表示候选整体更早。
 */
export function compareLyricVersions(
  baseline: ParsedLyrics | LyricLine[],
  candidate: ParsedLyrics | LyricLine[],
  options: LyricVerifyOptions = {},
): LyricVersionComparison {
  const maxShiftMs = options.maxShiftMs ?? DEFAULT_MAX_AUTO_SHIFT_MS;
  const minShiftMs = options.minShiftMs ?? DEFAULT_MIN_SHIFT_MS;
  const minOverlap = options.minOverlapRatio ?? DEFAULT_MIN_OVERLAP_RATIO;
  const similarityThreshold = options.lineSimilarityThreshold ?? DEFAULT_LINE_SIMILARITY_THRESHOLD;
  const tolerance = options.sameToleranceMs ?? DEFAULT_SAME_TOLERANCE_MS;

  const baseLines = toLines(baseline);
  const candLines = toLines(candidate);
  if (!baseLines.length || !candLines.length) {
    return {
      verdict: 'different',
      offsetMs: 0,
      matchedLines: 0,
      overlapRatio: 0,
      similarity: 0,
      alignedRatio: 0,
    };
  }

  interface Pair {
    baseIndex: number;
    candIndex: number;
    similarity: number;
    diff: number;
  }

  // 先按文本相似度做一对一匹配（不依赖时间，便于发现整体平移）
  const candidates: Pair[] = [];
  for (let bi = 0; bi < baseLines.length; bi += 1) {
    for (let ci = 0; ci < candLines.length; ci += 1) {
      const similarity = lyricTextSimilarity(baseLines[bi].text, candLines[ci].text);
      if (similarity >= similarityThreshold) {
        candidates.push({
          baseIndex: bi,
          candIndex: ci,
          similarity,
          diff: candLines[ci].start - baseLines[bi].start,
        });
      }
    }
  }
  candidates.sort((a, b) => b.similarity - a.similarity || Math.abs(a.diff) - Math.abs(b.diff));
  const usedBase = new Set<number>();
  const usedCand = new Set<number>();
  const pairs: Pair[] = [];
  for (const pair of candidates) {
    if (usedBase.has(pair.baseIndex) || usedCand.has(pair.candIndex)) continue;
    usedBase.add(pair.baseIndex);
    usedCand.add(pair.candIndex);
    pairs.push(pair);
  }

  const overlapRatio = pairs.length / baseLines.length;
  const similarity = pairs.length
    ? pairs.reduce((sum, pair) => sum + pair.similarity, 0) / pairs.length
    : 0;
  if (!pairs.length || overlapRatio < minOverlap) {
    return {
      verdict: 'different',
      offsetMs: 0,
      matchedLines: pairs.length,
      overlapRatio,
      similarity,
      alignedRatio: 0,
    };
  }

  const diffs = pairs.map((pair) => pair.diff);
  const offsetMs = median(diffs);
  const aligned = diffs.filter((diff) => Math.abs(diff - offsetMs) <= tolerance).length;
  const alignedRatio = aligned / diffs.length;
  if (alignedRatio < 0.4) {
    return {
      verdict: 'different',
      offsetMs: 0,
      matchedLines: pairs.length,
      overlapRatio,
      similarity,
      alignedRatio,
    };
  }
  if (Math.abs(offsetMs) > maxShiftMs) {
    return {
      verdict: 'different',
      offsetMs: Math.round(offsetMs),
      matchedLines: pairs.length,
      overlapRatio,
      similarity,
      alignedRatio,
    };
  }
  if (Math.abs(offsetMs) < minShiftMs) {
    return {
      verdict: 'same',
      offsetMs: 0,
      matchedLines: pairs.length,
      overlapRatio,
      similarity,
      alignedRatio,
    };
  }
  return {
    verdict: 'shifted',
    offsetMs: Math.round(offsetMs),
    matchedLines: pairs.length,
    overlapRatio,
    similarity,
    alignedRatio,
  };
}

/** 将解析后的歌词整体平移 shiftMs（正数延后，负数提前；时间不小于 0） */
export function shiftParsedLyrics(parsed: ParsedLyrics, shiftMs: number): ParsedLyrics {
  if (!Number.isFinite(shiftMs) || Math.round(shiftMs) === 0) return parsed;
  const shift = Math.round(shiftMs);
  const lines: LyricLine[] = parsed.lines.map((line) => {
    const start = Math.max(0, line.start + shift);
    const end = Math.max(start + 1, line.end + shift);
    let words = line.words;
    if (words?.length) {
      words = words.map((word) => {
        const wordStart = Math.min(end, Math.max(0, word.start + shift));
        const wordEnd = Math.min(end, Math.max(wordStart, word.end + shift));
        return { text: word.text, start: wordStart, end: Math.max(wordStart, wordEnd) };
      });
    }
    return {
      ...line,
      start,
      end,
      ...(words ? { words } : {}),
    };
  });
  return {
    ...parsed,
    lines,
    warnings: [...parsed.warnings],
    meta: { ...parsed.meta },
    timeShiftMs: (parsed.timeShiftMs ?? 0) + shift,
  };
}

function qualityScore(parsed: ParsedLyrics): number {
  let score = 0;
  if (parsed.wordSynced) score += 50;
  if (parsed.hasTranslation) score += 6;
  if (parsed.hasRomaji) score += 4;
  if (parsed.format === 'ttml' || parsed.format === 'yrc' || parsed.format === 'qrc') score += 2;
  score += Math.min(parsed.lines.length, 200) * 0.05;
  if (parsed.wordSynced) {
    const totalWords = parsed.lines.reduce((sum, line) => sum + (line.words?.length ?? 0), 0);
    score += Math.min(totalWords, 1000) * 0.002;
  }
  return score;
}

/**
 * 多版本选优：baseline 为最高优先级来源，candidates 为其余来源的解析结果。
 * 对每个候选做版本校验：同版本 / 可自动平移（≤ maxShiftMs）才进入选优，差异过大直接拒绝；
 * 选优指标：逐字时间轴 > 翻译 / 罗马音完整度 > 格式与行数。候选时间轴会按其偏移量自动平移后再返回。
 */
export function selectBestLyricVersion(
  baseline: ParsedLyrics,
  candidates: ParsedLyrics[],
  options: LyricVerifyOptions = {},
): LyricSelectionResult {
  let bestLyrics = baseline;
  let bestChosen: 'baseline' | number = 'baseline';
  let bestVerdict: 'baseline' | 'same' | 'shifted' = 'baseline';
  let bestShift = 0;
  let bestScore = qualityScore(baseline);
  const rejected: number[] = [];
  let compared = 0;

  for (let index = 0; index < candidates.length; index += 1) {
    const candidate = candidates[index];
    if (!candidate || candidate.kind !== 'synced' || !candidate.lines.length) {
      rejected.push(index);
      continue;
    }
    const comparison = compareLyricVersions(baseline, candidate, options);
    compared += 1;
    if (comparison.verdict === 'different') {
      rejected.push(index);
      continue;
    }
    const appliedShift = comparison.verdict === 'shifted' ? -comparison.offsetMs : 0;
    const alignedCandidate = appliedShift !== 0 ? shiftParsedLyrics(candidate, appliedShift) : candidate;
    const score = qualityScore(alignedCandidate);
    if (score > bestScore + 1e-9) {
      bestLyrics = alignedCandidate;
      bestChosen = index;
      bestVerdict = comparison.verdict;
      bestShift = appliedShift;
      bestScore = score;
    }
  }

  return {
    lyrics: bestLyrics,
    chosen: bestChosen,
    verdict: bestVerdict,
    appliedShiftMs: bestShift,
    compared,
    rejected,
  };
}
