#!/usr/bin/env node
/**
 * 开发模式：启动 Vite 开发服务器 → 编译 Electron 主进程 → 启动 Electron 并指向开发服务器。
 * 不依赖 concurrently / cross-env，Windows / macOS / Linux 行为一致。
 */
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import http from 'node:http';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DEV_URL = 'http://127.0.0.1:5173';
const viteBin = join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
const tscBin = join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc');

function waitForServer(url, timeoutMs = 30000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const req = http.get(url, (res) => {
        res.resume();
        resolve();
      });
      req.on('error', () => {
        if (Date.now() - started > timeoutMs) {
          reject(new Error(`Vite dev server did not start within ${timeoutMs}ms`));
          return;
        }
        setTimeout(attempt, 250);
      });
    };
    attempt();
  });
}

const vite = spawn(process.execPath, [viteBin, '--host', '127.0.0.1', '--port', '5173', '--strictPort'], {
  cwd: ROOT,
  stdio: 'inherit',
});

let electron = null;
let shuttingDown = false;

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  if (electron && !electron.killed) electron.kill();
  if (!vite.killed) vite.kill();
  process.exit(code);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
vite.on('exit', (code) => {
  if (!shuttingDown && code !== 0) shutdown(code ?? 1);
});

try {
  await waitForServer(DEV_URL);
  execFileSync(process.execPath, [tscBin, '-p', 'tsconfig.electron.json'], { cwd: ROOT, stdio: 'inherit' });
  const electronPath = require('electron');
  electron = spawn(electronPath, ['.'], {
    cwd: ROOT,
    stdio: 'inherit',
    env: { ...process.env, VITE_DEV_SERVER_URL: DEV_URL },
  });
  electron.on('exit', (code) => shutdown(code ?? 0));
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  shutdown(1);
}
