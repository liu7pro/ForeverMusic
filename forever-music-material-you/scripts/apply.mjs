#!/usr/bin/env node
/**
 * Apply the Material You theme to an installed Forever Music.
 *
 * Pure Node.js (>= 18), zero dependencies. Non-destructive: the original
 * app.asar is backed up next to itself as `app.asar.material-you.bak`.
 *
 * Usage:
 *   node forever-music-material-you/scripts/apply.mjs "<Forever Music folder or app.asar>"
 *   node forever-music-material-you/scripts/apply.mjs "<path>" --output "<new app.asar>"
 *   node forever-music-material-you/scripts/apply.mjs "<path>" --restore
 *
 * The script only touches the renderer payload inside app.asar:
 *   - adds out/renderer/material-you.css
 *   - adds out/renderer/material-you.js
 *   - injects <link> + <script> tags into out/renderer/index.html
 * All other files, `unpacked` flags, links and ASAR integrity metadata are
 * preserved; hashes for replaced / added files are recomputed.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const THEME_DIR = path.resolve(__dirname, '..', 'theme');
const BLOCK = 4 * 1024 * 1024;
const BACKUP_SUFFIX = '.material-you.bak';

function usage(code = 0) {
  const text = `Material You theme applier for Forever Music

Usage:
  node forever-music-material-you/scripts/apply.mjs "<Forever Music folder or app.asar>" [options]

Options:
  --output <path>   Write the themed app.asar to <path> instead of patching in place
  --restore         Restore app.asar from app.asar.material-you.bak
  -h, --help        Show this help

Examples:
  node forever-music-material-you/scripts/apply.mjs "C:\\Users\\wslaoliu7a\\Desktop\\WorkSpace\\ForeverMusic\\Forever Music"
  node forever-music-material-you/scripts/apply.mjs "C:\\Users\\wslaoliu7a\\Desktop\\WorkSpace\\ForeverMusic\\Forever Music" --output "D:\\themed-app.asar"
  node forever-music-material-you/scripts/apply.mjs "C:\\Users\\wslaoliu7a\\Desktop\\WorkSpace\\ForeverMusic\\Forever Music" --restore
`;
  if (code === 0) console.log(text);
  else console.error(text);
  process.exit(code);
}

function parseArgs(argv) {
  const out = { target: null, output: null, restore: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') usage(0);
    else if (a === '--restore') out.restore = true;
    else if (a === '--output' || a === '-o') {
      const v = argv[++i];
      if (!v) throw new Error('--output 需要一个路径参数');
      out.output = v;
    } else if (a.startsWith('-')) throw new Error('未知参数: ' + a);
    else if (!out.target) out.target = a;
    else throw new Error('多余的参数: ' + a);
  }
  if (!out.target) usage(1);
  return out;
}

function resolveAsar(target) {
  const abs = path.resolve(target);
  let st;
  try {
    st = fs.statSync(abs);
  } catch {
    throw new Error(`找不到路径: ${abs}`);
  }
  if (st.isFile()) {
    if (!abs.toLowerCase().endsWith('.asar')) throw new Error('目标文件不是 .asar: ' + abs);
    return abs;
  }
  const candidates = [
    path.join(abs, 'resources', 'app.asar'),
    path.join(abs, 'app.asar'),
    path.join(abs, 'Forever Music', 'resources', 'app.asar'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error('在目录中找不到 resources/app.asar: ' + abs);
}

/* ---------- ASAR read / write (Chromium Pickle + JSON header) ---------- */
function readArchive(file) {
  const buf = fs.readFileSync(file);
  if (buf.length < 16) throw new Error('不是有效的 asar 文件');
  const headerSize = buf.readUInt32LE(4);
  if (headerSize <= 0 || headerSize > buf.length - 8) throw new Error('asar 头部大小异常');
  const headerBuf = buf.subarray(8, 8 + headerSize);
  const payloadSize = headerBuf.readUInt32LE(0);
  const strLen = headerBuf.readUInt32LE(4);
  if (strLen > payloadSize || 8 + strLen > headerBuf.length) throw new Error('asar 头部字符串长度异常');
  const header = JSON.parse(headerBuf.subarray(8, 8 + strLen).toString('utf8'));
  return { buf, header, headerSize, dataStart: 8 + headerSize };
}

function makeHeaderBuffer(jsonStr) {
  const str = Buffer.from(jsonStr, 'utf8');
  const padded = Math.ceil(str.length / 4) * 4;
  const payloadSize = 4 + padded;
  const buf = Buffer.alloc(4 + payloadSize);
  buf.writeUInt32LE(payloadSize, 0);
  buf.writeUInt32LE(str.length, 4);
  str.copy(buf, 8);
  return buf;
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function makeIntegrity(buf) {
  const blocks = [];
  for (let i = 0; i < buf.length; i += BLOCK) blocks.push(sha256(buf.subarray(i, i + BLOCK)));
  if (blocks.length === 0) blocks.push(sha256(Buffer.alloc(0)));
  return { algorithm: 'SHA256', hash: sha256(buf), blockSize: BLOCK, blocks };
}

const INJECT_RE = /\s*<!-- material-you:start -->[\s\S]*?<!-- material-you:end -->\s*/;
const INJECT_TAGS =
  '\n    <!-- material-you:start -->\n' +
  '    <link rel="stylesheet" href="./material-you.css" />\n' +
  '    <script defer src="./material-you.js"></script>\n' +
  '    <!-- material-you:end -->\n';

function buildThemedArchive(archive, cssBuf, jsBuf) {
  const { buf: orig, header, dataStart } = archive;
  const outEntry = header?.files?.out;
  const renderer = outEntry?.files?.renderer?.files;
  if (!renderer) throw new Error('asar 布局不符：缺少 out/renderer（可能不是 Forever Music 的 app.asar）');
  const indexEntry = renderer['index.html'];
  if (!indexEntry || indexEntry.unpacked || indexEntry.offset == null) {
    throw new Error('asar 布局不符：out/renderer/index.html 不是打包文件');
  }
  const idxStart = dataStart + Number(indexEntry.offset);
  let html = orig.subarray(idxStart, idxStart + indexEntry.size).toString('utf8');
  html = html.replace(INJECT_RE, '\n');
  if (!html.includes('</head>')) throw new Error('index.html 中找不到 </head>，无法注入主题');
  if (!html.includes('material-you.css')) {
    html = html.replace('</head>', INJECT_TAGS + '  </head>');
  }
  const htmlBuf = Buffer.from(html, 'utf8');

  const chunks = [];
  let offset = 0;
  function place(b) {
    const off = offset;
    chunks.push(b);
    offset += b.length;
    return off;
  }
  function isThemeFile(nodePath) {
    return nodePath === 'out/renderer/material-you.css' || nodePath === 'out/renderer/material-you.js';
  }
  function walk(node, nodePath) {
    if (!node || typeof node !== 'object') return;
    if (node.files) {
      for (const key of Object.keys(node.files)) {
        walk(node.files[key], nodePath ? nodePath + '/' + key : key);
      }
      return;
    }
    if (node.link !== undefined) return; // symlink: keep header untouched
    if (node.unpacked) return; // lives in app.asar.unpacked: keep header untouched
    if (isThemeFile(nodePath)) return; // re-apply: replaced by fresh entries below
    let content;
    if (nodePath === 'out/renderer/index.html') {
      content = htmlBuf;
    } else {
      const start = dataStart + Number(node.offset);
      content = orig.subarray(start, start + node.size);
    }
    node.size = content.length;
    node.offset = String(place(content));
    node.integrity = makeIntegrity(content);
  }
  walk(header, '');

  for (const [name, content] of [
    ['material-you.css', cssBuf],
    ['material-you.js', jsBuf],
  ]) {
    renderer[name] = {
      size: content.length,
      offset: String(place(content)),
      integrity: makeIntegrity(content),
    };
  }

  const newHeaderBuf = makeHeaderBuffer(JSON.stringify(header));
  const prefix = Buffer.alloc(8);
  prefix.writeUInt32LE(4, 0);
  prefix.writeUInt32LE(newHeaderBuf.length, 4);
  return Buffer.concat([prefix, newHeaderBuf, ...chunks]);
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const asarPath = resolveAsar(args.target);
  const backupPath = asarPath + BACKUP_SUFFIX;

  if (args.restore) {
    if (!fs.existsSync(backupPath)) {
      throw new Error('找不到备份文件: ' + backupPath);
    }
    fs.copyFileSync(backupPath, asarPath);
    fs.unlinkSync(backupPath);
    console.log('已从备份恢复: ' + asarPath);
    return;
  }

  const cssPath = path.join(THEME_DIR, 'material-you.css');
  const jsPath = path.join(THEME_DIR, 'material-you.js');
  if (!fs.existsSync(cssPath) || !fs.existsSync(jsPath)) {
    throw new Error('主题源文件缺失: ' + THEME_DIR);
  }
  const cssBuf = fs.readFileSync(cssPath);
  const jsBuf = fs.readFileSync(jsPath);

  const archive = readArchive(asarPath);
  const alreadyThemed = !!(archive.header?.files?.out?.files?.renderer?.files?.['material-you.js']);
  const out = buildThemedArchive(archive, cssBuf, jsBuf);

  if (args.output) {
    const outPath = path.resolve(args.output);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, out);
    console.log('已生成主题版 app.asar: ' + outPath);
    console.log(`  ${out.length} bytes · ${cssBuf.length} bytes css · ${jsBuf.length} bytes js`);
    return;
  }

  if (!fs.existsSync(backupPath)) {
    fs.copyFileSync(asarPath, backupPath);
    console.log('已备份原始 app.asar: ' + backupPath);
  }
  const tmp = asarPath + '.material-you.tmp';
  fs.writeFileSync(tmp, out);
  try {
    fs.renameSync(tmp, asarPath);
  } catch {
    fs.copyFileSync(tmp, asarPath);
    fs.unlinkSync(tmp);
  }
  console.log((alreadyThemed ? '已更新' : '已应用') + ' Material You 主题: ' + asarPath);
  console.log(`  ${out.length} bytes · 原始备份: ${backupPath}`);
  console.log('提示：请完全退出并重新启动 Forever Music 查看效果。');
}

try {
  main();
} catch (err) {
  console.error('错误: ' + (err && err.message ? err.message : String(err)));
  process.exit(1);
}
