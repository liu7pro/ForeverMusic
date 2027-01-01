#!/usr/bin/env node
/**
 * Linux 交叉构建 Windows 安装包时的针对性适配：
 *
 * electron-builder 在构建 NSIS 辅助安装包时，需要先运行一次中间安装器（32 位 PE）来释放卸载器，
 * 再对卸载器签名并嵌入最终安装包。官方实现在非 Windows / 非 macOS Catalina 环境下通过 Wine 执行；
 * 但部分 Linux 容器没有 32 位执行能力（或未安装 Wine），会以 `spawn wine ENOENT` / `Exec format error` 失败。
 *
 * electron-builder 自身已带有纯 JS 的 NSIS 解析器 `UninstallerReader`（用于 macOS Catalina 回退路径），
 * 可直接从 NSIS 中间产物的数据块中提取出内嵌的卸载器，无需运行任何 Windows 代码。
 * 本脚本仅修改 node_modules 中 app-builder-lib 的 `NsisTarget.js`：在 Linux 上改用该纯 JS 路径；
 * Windows 与 macOS 行为保持不变。脚本幂等，可在每次 npm run dist 前安全执行。
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TARGET = join(ROOT, 'node_modules', 'app-builder-lib', 'out', 'targets', 'nsis', 'NsisTarget.js');
const MARKER = '[ForeverMusic] linux uninstaller reader';

if (!existsSync(TARGET)) {
  console.error(`[patch-builder] 找不到 ${TARGET}，请先执行 npm install。`);
  process.exit(1);
}

const source = readFileSync(TARGET, 'utf8');
if (source.includes(MARKER)) {
  console.log('[patch-builder] NsisTarget.js 已包含 Linux 卸载器提取补丁，跳过。');
  process.exit(0);
}

const needle = [
  '        else {',
  '            const wineVm = new WineVm_1.WineVmManager(',
].join('\n');

if (!source.includes(needle)) {
  console.error(
    '[patch-builder] 未在 NsisTarget.js 中找到预期的 Wine 分支；当前 electron-builder 版本可能已变更，请检查补丁逻辑。',
  );
  process.exit(1);
}

const replacement = [
  '        else if (process.platform === "linux") {',
  `            // ${MARKER}: extract the uninstaller from the intermediate NSIS archive without running Wine`,
  '            await nsisUtil_1.UninstallerReader.exec(installerPath, uninstallerPath);',
  '        }',
  '        else {',
  '            const wineVm = new WineVm_1.WineVmManager(',
].join('\n');

const patched = source.replace(needle, replacement);
writeFileSync(TARGET, patched, 'utf8');
console.log('[patch-builder] 已应用 Linux 卸载器提取补丁（无需 Wine 即可完成 NSIS 打包）。');
