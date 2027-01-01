#!/usr/bin/env node
/**
 * ForeverMusic 演示音轨生成器（原创程序化合成，不依赖任何外部音频素材）。
 * 用法：node scripts/generate-audio.mjs [--force] [--only s-001,s-002]
 * 输出：src/renderer/public/audio/s-xxx.mp3
 */
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { mkdirSync, writeFileSync, rmSync, existsSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';

const __filename = fileURLToPath(import.meta.url);
const ROOT = join(dirname(__filename), '..');
const OUT_DIR = join(ROOT, 'src/renderer/public/audio');
const TMP_DIR = join(os.tmpdir(), 'forever-music-audio');
const SR = 24000;

const TRACK_SPECS = [
  { id: 's-001', duration: 156, bpm: 84, root: 57, mode: 'major', style: 'folk', prog: [0, 4, 5, 3], seed: 101, drum: 0.55 },
  { id: 's-002', duration: 162, bpm: 100, root: 53, mode: 'major', style: 'pop', prog: [5, 3, 0, 4], seed: 102, drum: 1 },
  { id: 's-003', duration: 144, bpm: 76, root: 50, mode: 'major', style: 'folk', prog: [0, 3, 5, 4], seed: 103, drum: 0.45 },
  { id: 's-004', duration: 150, bpm: 112, root: 55, mode: 'major', style: 'citypop', prog: [0, 5, 3, 4], seed: 104, drum: 1 },
  { id: 's-005', duration: 168, bpm: 94, root: 52, mode: 'minor', style: 'indie', prog: [0, 5, 2, 6], seed: 105, drum: 0.85 },
  { id: 's-006', duration: 153, bpm: 78, root: 51, mode: 'minor', style: 'rnb', prog: [0, 5, 2, 6], seed: 106, drum: 0.8 },
  { id: 's-007', duration: 138, bpm: 64, root: 50, mode: 'major', style: 'ambient', prog: [0, 3, 5, 4], seed: 107, drum: 0 },
  { id: 's-008', duration: 147, bpm: 104, root: 57, mode: 'major', style: 'pop', prog: [0, 4, 5, 3], seed: 108, drum: 1 },
  { id: 's-009', duration: 159, bpm: 80, root: 55, mode: 'major', style: 'folk', prog: [0, 5, 3, 4], seed: 109, drum: 0.5 },
  { id: 's-010', duration: 132, bpm: 116, root: 53, mode: 'major', style: 'citypop', prog: [0, 4, 5, 3], seed: 110, drum: 1 },
  { id: 's-011', duration: 148, bpm: 74, root: 52, mode: 'major', style: 'folk', prog: [5, 3, 0, 4], seed: 111, drum: 0.4 },
  { id: 's-012', duration: 165, bpm: 108, root: 54, mode: 'major', style: 'citypop', prog: [3, 4, 2, 5], seed: 112, drum: 1 },
  { id: 's-013', duration: 140, bpm: 72, root: 50, mode: 'major', style: 'indie', prog: [0, 4, 5, 3], seed: 113, drum: 0.35 },
  { id: 's-014', duration: 144, bpm: 88, root: 52, mode: 'major', style: 'folk', prog: [0, 4, 5, 3], seed: 114, drum: 0.5 },
  { id: 's-015', duration: 154, bpm: 106, root: 55, mode: 'major', style: 'indie', prog: [0, 4, 5, 3], seed: 115, drum: 1.05 },
  { id: 's-016', duration: 146, bpm: 84, root: 53, mode: 'minor', style: 'rnb', prog: [0, 5, 2, 6], seed: 116, drum: 0.8 },
  { id: 's-017', duration: 142, bpm: 98, root: 57, mode: 'major', style: 'pop', prog: [5, 3, 0, 4], seed: 117, drum: 1 },
  { id: 's-018', duration: 151, bpm: 82, root: 50, mode: 'major', style: 'folk', prog: [0, 4, 5, 3], seed: 118, drum: 0.5 },
  { id: 's-019', duration: 158, bpm: 70, root: 51, mode: 'major', style: 'folk', prog: [0, 4, 5, 3], seed: 119, drum: 0.35 },
  { id: 's-020', duration: 136, bpm: 112, root: 54, mode: 'minor', style: 'electronic', prog: [0, 5, 2, 6], seed: 120, drum: 1 },
  { id: 's-021', duration: 139, bpm: 96, root: 55, mode: 'major', style: 'indie', prog: [0, 4, 5, 3], seed: 121, drum: 0.8 },
  { id: 's-022', duration: 149, bpm: 110, root: 56, mode: 'major', style: 'citypop', prog: [0, 4, 5, 3], seed: 122, drum: 1 },
  { id: 's-023', duration: 157, bpm: 76, root: 52, mode: 'major', style: 'rnb', prog: [0, 3, 5, 4], seed: 123, drum: 0.7 },
  { id: 's-024', duration: 161, bpm: 92, root: 50, mode: 'major', style: 'pop', prog: [5, 3, 0, 4], seed: 124, drum: 0.95 },
  { id: 's-025', duration: 148, bpm: 118, root: 50, mode: 'minor', style: 'electronic', prog: [0, 5, 2, 6], seed: 125, drum: 1 },
  { id: 's-026', duration: 133, bpm: 78, root: 52, mode: 'major', style: 'folk', prog: [0, 4, 5, 3], seed: 126, drum: 0.45 },
];

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];
const CHORD_PATTERNS = {
  pop: [0, 1, 2, 1, 3, 2, 1, 2],
  citypop: [0, 2, 1, 3, 2, 4, 1, 3],
  folk: [0, 2, 1, 2, 3, 1, 2, 1],
  indie: [0, 1, 2, 3, 2, 1, 2, 3],
  rnb: [0, 0, 2, 1, 3, 0, 2, 1],
  electronic: [0, 2, 3, 2, 1, 3, 2, 4],
  ambient: [0, 2, 4, 1, 3, 2, 4, 1],
};
const BASS_PATTERNS = {
  pop: [[0, 0], [1.5, 0], [2, 0], [3.5, 7]],
  citypop: [[0, 0], [1, 0], [1.5, 7], [2.5, 0], [3, 7]],
  folk: [[0, 0], [2, 0]],
  indie: [[0, 0], [1.5, 0], [2, 0], [3.5, 7]],
  rnb: [[0, 0], [1.75, 0], [2.5, 7]],
  electronic: [[0, 0], [1, 0], [2, 0], [3, 0], [3.5, 7]],
  ambient: [[0, 0], [2.5, 7]],
};

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function noteHz(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function triad(scale, degree) {
  const idx = [degree, degree + 2, degree + 4];
  return idx.map((v) => scale[v % 7] + 12 * Math.floor(v / 7));
}

function addTone(buf, startSec, durSec, freq, amp, opts = {}) {
  const { attack = 0.01, release = 0.08, decay = 0, bright = 0.3, tremolo = 0 } = opts;
  const start = Math.max(0, Math.floor(startSec * SR));
  const end = Math.min(buf.length, Math.floor((startSec + durSec) * SR));
  if (end <= start) return;
  const n = end - start;
  const w = (2 * Math.PI * freq) / SR;
  const w2 = w * 2;
  const w3 = w * 3;
  const atkSamples = Math.max(1, attack * SR);
  const relSamples = Math.max(1, release * SR);
  const relStart = n - relSamples;
  for (let i = 0; i < n; i += 1) {
    const t = i / SR;
    let env = 1;
    if (i < atkSamples) env = i / atkSamples;
    if (i > relStart) env = Math.min(env, (n - i) / relSamples);
    if (decay > 0) env *= Math.exp(-t * decay);
    if (tremolo > 0) env *= 1 + tremolo * Math.sin(2 * Math.PI * 0.23 * t);
    let value = Math.sin(w * i);
    if (bright > 0) {
      value += bright * Math.exp(-t * 4) * Math.sin(w2 * i);
      if (bright > 0.35) value += 0.14 * bright * Math.exp(-t * 7) * Math.sin(w3 * i);
    }
    buf[start + i] += value * env * amp;
  }
}

function addKick(buf, startSec, amp, f0 = 125, f1 = 44, decay = 16) {
  const start = Math.max(0, Math.floor(startSec * SR));
  const n = Math.floor(0.32 * SR);
  const end = Math.min(buf.length, start + n);
  const tau = 0.035;
  for (let i = start; i < end; i += 1) {
    const t = (i - start) / SR;
    const phase = 2 * Math.PI * (f1 * t + (f0 - f1) * tau * (1 - Math.exp(-t / tau)));
    const env = Math.min(1, t / 0.004) * Math.exp(-t * decay);
    buf[i] += Math.sin(phase) * env * amp;
  }
}

function addNoise(buf, startSec, durSec, amp, decay, highpass = 0.2, seed = 1) {
  const start = Math.max(0, Math.floor(startSec * SR));
  const end = Math.min(buf.length, Math.floor((startSec + durSec) * SR));
  if (end <= start) return;
  let state = (seed * 2654435761) >>> 0;
  let prev = 0;
  for (let i = start; i < end; i += 1) {
    const t = (i - start) / SR;
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const white = (state / 0xffffffff) * 2 - 1;
    const filtered = white - prev * (1 - highpass);
    prev = white;
    const env = Math.min(1, t / 0.004) * Math.exp(-t * decay);
    buf[i] += filtered * env * amp;
  }
}

function addWarmSweep(buf, startSec, durSec, amp, seed) {
  const start = Math.max(0, Math.floor(startSec * SR));
  const end = Math.min(buf.length, Math.floor((startSec + durSec) * SR));
  if (end <= start) return;
  const rand = mulberry32(seed);
  let lp = 0;
  const n = end - start;
  for (let i = start; i < end; i += 1) {
    const p = (i - start) / n;
    const env = Math.sin(Math.PI * p) ** 2;
    lp += (rand() * 2 - 1 - lp) * 0.08;
    buf[i] += lp * env * amp;
  }
}

function renderTrack(spec) {
  const total = Math.ceil(spec.duration * SR);
  const buf = new Float32Array(total);
  const rand = mulberry32(spec.seed);
  const scale = spec.mode === 'minor' ? MINOR : MAJOR;
  const beat = 60 / spec.bpm;
  const bar = beat * 4;
  const bars = Math.ceil(spec.duration / bar);
  const style = spec.style;
  const drum = spec.drum;
  const introBars = style === 'ambient' ? 0 : 2;

  // 1. 和弦铺底 + 贝斯
  for (let b = 0; b < bars; b += 1) {
    const t0 = b * bar;
    const deg = spec.prog[b % spec.prog.length];
    const tones = triad(scale, deg);
    const chordRoot = scale[deg];
    const chordDur = Math.min(bar * 1.04, spec.duration - t0);
    if (chordDur <= 0) break;
    const padBase = spec.root + 12 + chordRoot;
    const padAmp = style === 'ambient' ? 0.075 : style === 'electronic' ? 0.045 : 0.052;
    tones.forEach((semi, k) => {
      addTone(buf, t0, chordDur + 0.35, noteHz(padBase + (semi - chordRoot)), padAmp * (k === 1 ? 0.85 : 1), {
        attack: style === 'ambient' ? 1.1 : 0.45,
        release: 0.7,
        tremolo: 0.05,
      });
      // 高八度微弱泛音，增加空气感
      if (style === 'ambient' || style === 'citypop' || style === 'pop') {
        addTone(buf, t0, chordDur, noteHz(padBase + 12 + (semi - chordRoot)), padAmp * 0.22, {
          attack: 0.9,
          release: 0.9,
        });
      }
    });

    // 贝斯
    if (style !== 'ambient' || b % 2 === 0) {
      const pattern = BASS_PATTERNS[style] || BASS_PATTERNS.pop;
      const bassRoot = spec.root - 12 + chordRoot;
      for (const [offset, extra] of pattern) {
        const t = t0 + offset * beat;
        if (t >= spec.duration - 4) continue;
        if (style === 'ambient' && offset > 0) continue;
        addTone(buf, t, Math.min(1.1, beat * (style === 'folk' ? 1.5 : 0.85)), noteHz(bassRoot + extra), style === 'ambient' ? 0.09 : 0.17, {
          attack: 0.012,
          release: 0.12,
          decay: 2.2,
          bright: 0.28,
        });
      }
    }
  }

  // 2. 分解和弦 / 琶音
  const pattern = CHORD_PATTERNS[style] || CHORD_PATTERNS.pop;
  const step = (style === 'citypop' || style === 'electronic') && spec.bpm > 108 ? beat / 4 : beat / 2;
  const stepsPerBar = Math.round(bar / step);
  for (let b = 0; b < bars; b += 1) {
    const t0 = b * bar;
    const deg = spec.prog[b % spec.prog.length];
    const tones = triad(scale, deg);
    const chordRoot = scale[deg];
    const base = spec.root + 24 + chordRoot;
    const extended = [tones[0], tones[1], tones[2], tones[0] + 12, tones[1] + 12, tones[2] + 12].map(
      (semi) => base + (semi - chordRoot),
    );
    for (let s = 0; s < stepsPerBar; s += 1) {
      const t = t0 + s * step;
      if (t >= spec.duration - 4.5) break;
      const sparse = style === 'folk' && b < 1;
      if (sparse && s % 2 === 1) continue;
      // 每一小节加入少量随机留白，避免机械感
      if (style !== 'electronic' && style !== 'ambient' && rand() < (style === 'rnb' ? 0.14 : 0.08)) continue;
      const idx = pattern[s % pattern.length];
      const note = extended[idx % extended.length];
      const tRem = ((t % bar) + bar) % bar;
      const offbeat = Math.abs(tRem - beat * 1.5) < 0.02 || Math.abs(tRem - beat * 2.5) < 0.02;
      const amp =
        (style === 'ambient' ? 0.055 : style === 'electronic' ? 0.062 : 0.078) *
        (offbeat ? 1.12 : 1) *
        (0.88 + rand() * 0.24) *
        (b < introBars && style !== 'ambient' ? 0.85 : 1);
      const dur = Math.min(style === 'ambient' ? 1.6 : 0.6, spec.duration - t);
      addTone(buf, t, dur, noteHz(note), amp, {
        attack: 0.007,
        release: 0.1,
        decay: style === 'ambient' ? 2.2 : 6.5,
        bright: style === 'electronic' ? 0.5 : 0.36,
      });
      // 简单延迟回声
      if (style !== 'folk' || rand() < 0.4) {
        addTone(buf, t + 0.27, Math.min(0.45, dur), noteHz(note), amp * 0.26, {
          attack: 0.01,
          release: 0.1,
          decay: 8,
          bright: 0.25,
        });
        addTone(buf, t + 0.54, Math.min(0.4, dur), noteHz(note), amp * 0.1, {
          attack: 0.01,
          release: 0.1,
          decay: 9,
          bright: 0.2,
        });
      }
    }
  }

  // 3. 稀疏的铃音旋律（每两小节一次短句）
  for (let b = 2; b < bars - 1; b += 2) {
    if (style === 'folk' && rand() < 0.25) continue;
    const t0 = b * bar;
    let degree = Math.floor(rand() * 7);
    const offsets = style === 'ambient' ? [0, 1.5, 2.5, 3.2] : [0, 0.5, 1.5, 2.25, 3];
    for (const off of offsets) {
      const t = t0 + off * beat;
      if (t >= spec.duration - 5) break;
      if (rand() < 0.12) continue;
      degree += rand() < 0.5 ? 1 : rand() < 0.6 ? -1 : 2;
      if (degree < 0) degree += 7;
      if (degree > 11) degree %= 7;
      const midi = spec.root + 36 + scale[degree % 7] + 12 * Math.floor(degree / 7);
      const amp = style === 'ambient' ? 0.075 : rand() < 0.3 ? 0.072 : 0.056;
      const dur = Math.min(1.9, spec.duration - t);
      addTone(buf, t, dur, noteHz(midi), amp, { attack: 0.015, release: 0.25, decay: 2.4, bright: 0.3 });
      addTone(buf, t + 0.36, dur, noteHz(midi), amp * 0.28, { attack: 0.015, release: 0.25, decay: 3, bright: 0.2 });
    }
  }

  // 4. 打击乐
  if (drum > 0 && style !== 'ambient') {
    const kickMap = {
      pop: [0, 2],
      citypop: [0, 1, 2, 3],
      folk: [0, 2],
      indie: [0, 2, 2.5],
      rnb: [0, 1.75, 2.75],
      electronic: [0, 1, 2, 3],
    };
    const snareMap = {
      pop: [1, 3],
      citypop: [1, 3],
      folk: [],
      indie: [1, 3],
      rnb: [2],
      electronic: [1, 3],
    };
    const kicks = kickMap[style] || [0, 2];
    const snares = snareMap[style] || [];
    for (let b = introBars; b < bars; b += 1) {
      const t0 = b * bar;
      for (const kb of kicks) {
        const t = t0 + kb * beat;
        if (t < spec.duration - 5) {
          const amp = (style === 'folk' ? 0.13 : style === 'electronic' ? 0.27 : 0.22) * drum;
          addKick(buf, t, amp);
        }
      }
      for (const sb of snares) {
        const t = t0 + sb * beat;
        if (t < spec.duration - 5) {
          if (style === 'electronic' || style === 'pop' || style === 'citypop') {
            addNoise(buf, t, 0.16, 0.075 * drum, 22, 0.18, spec.seed + b * 7 + sb);
            addNoise(buf, t, 0.08, 0.035 * drum, 40, 0.5, spec.seed + b * 11 + sb);
          } else {
            addNoise(buf, t, 0.16, 0.095 * drum, 20, 0.12, spec.seed + b * 7 + sb);
          }
        }
      }
      // 踩镲 / 沙锤
      const hatStep = beat / 2;
      for (let s = 0; s < 8; s += 1) {
        if (rand() < (style === 'folk' ? 0.25 : 0.08)) continue;
        const t = t0 + s * hatStep;
        if (t >= spec.duration - 5) break;
        const isOff = s % 2 === 1;
        if (style === 'folk') {
          if (!isOff) continue;
          addNoise(buf, t, 0.06, 0.02 * drum, 65, 0.55, spec.seed + b * 13 + s);
        } else {
          const amp = (isOff ? 0.022 : 0.014) * drum * (style === 'rnb' && rand() < 0.3 ? 0.5 : 1);
          addNoise(buf, t, 0.045, amp, 80, 0.72, spec.seed + b * 17 + s);
        }
      }
    }
  }

  // 5. 氛围铺底：低频噪声与渐入渐出
  if (style === 'ambient' || style === 'electronic' || style === 'rnb') {
    for (let b = 0; b < bars; b += 4) {
      addWarmSweep(buf, b * bar, bar * 4, style === 'ambient' ? 0.026 : 0.014, spec.seed + b);
    }
  }

  // 归一化并加淡入淡出
  let peak = 0;
  for (let i = 0; i < total; i += 1) {
    const v = Math.abs(buf[i]);
    if (v > peak) peak = v;
  }
  const gain = peak > 0 ? 0.86 / peak : 1;
  const fadeIn = Math.floor(0.5 * SR);
  const fadeOut = Math.floor(4.5 * SR);
  for (let i = 0; i < total; i += 1) {
    let v = buf[i] * gain;
    if (i < fadeIn) v *= i / fadeIn;
    if (i > total - fadeOut) v *= Math.max(0, (total - i) / fadeOut);
    buf[i] = Math.max(-1, Math.min(1, v));
  }

  // 写 WAV 临时文件后交给 ffmpeg 压成 MP3
  mkdirSync(TMP_DIR, { recursive: true });
  mkdirSync(OUT_DIR, { recursive: true });
  const wavPath = join(TMP_DIR, `${spec.id}.wav`);
  const mp3Path = join(OUT_DIR, `${spec.id}.mp3`);
  const dataSize = total * 2;
  const wav = Buffer.alloc(44 + dataSize);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + dataSize, 4);
  wav.write('WAVE', 8);
  wav.write('fmt ', 12);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(SR, 24);
  wav.writeUInt32LE(SR * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < total; i += 1) {
    wav.writeInt16LE(Math.round(buf[i] * 32767), 44 + i * 2);
  }
  writeFileSync(wavPath, wav);
  execFileSync(
    'ffmpeg',
    ['-y', '-loglevel', 'error', '-i', wavPath, '-codec:a', 'libmp3lame', '-b:a', '56k', '-ar', String(SR), '-ac', '1', mp3Path],
    { stdio: 'pipe' },
  );
  rmSync(wavPath, { force: true });
  return { id: spec.id, bytes: statSync(mp3Path).size };
}

if (!isMainThread) {
  const results = [];
  for (const spec of workerData.specs) {
    results.push(renderTrack(spec));
  }
  parentPort.postMessage(results);
} else {
  const args = process.argv.slice(2);
  const force = args.includes('--force');
  const onlyArg = args.find((a) => a.startsWith('--only=') || a === '--only');
  let specs = TRACK_SPECS;
  if (onlyArg) {
    const value = onlyArg.includes('=') ? onlyArg.split('=')[1] : args[args.indexOf('--only') + 1];
    const ids = new Set(String(value || '').split(',').map((s) => s.trim()).filter(Boolean));
    specs = TRACK_SPECS.filter((spec) => ids.has(spec.id));
  }
  if (!force) {
    specs = specs.filter((spec) => !existsSync(join(OUT_DIR, `${spec.id}.mp3`)));
  }
  if (!specs.length) {
    console.log('All audio tracks already exist. Use --force to regenerate.');
    process.exit(0);
  }
  console.log(`Generating ${specs.length} original tracks with ${Math.min(4, os.cpus().length)} workers...`);
  const workerCount = Math.min(4, specs.length);
  const chunks = Array.from({ length: workerCount }, () => []);
  specs.forEach((spec, i) => chunks[i % workerCount].push(spec));
  let done = 0;
  await Promise.all(
    chunks.map(
      (chunk) =>
        new Promise((resolve, reject) => {
          const worker = new Worker(new URL(import.meta.url), { workerData: { specs: chunk } });
          worker.on('message', (results) => {
            for (const r of results) {
              done += 1;
              console.log(`  [${done}/${specs.length}] ${r.id}.mp3  ${(r.bytes / 1024).toFixed(0)} KB`);
            }
            resolve();
          });
          worker.on('error', reject);
          worker.on('exit', (code) => {
            if (code !== 0) reject(new Error(`Worker exited with code ${code}`));
          });
        }),
    ),
  );
  console.log('Audio generation completed.');
}
