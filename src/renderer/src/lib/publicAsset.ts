/**
 * 把 public 目录下的资源路径转换为可用的 URL。
 * 生产构建使用相对 base（./），因此不能硬编码以 / 开头的绝对路径，
 * 否则 Electron 通过 Windows file:///C:/... 加载时会指向磁盘根目录。
 * 这里同时兼容 Vite 运行时与 Node 测试环境（import.meta.env 可能不存在）。
 */
export function publicAsset(path: string): string {
  const env = (import.meta as { env?: { BASE_URL?: string } }).env;
  const base = env?.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}${path.replace(/^\/+/, '')}`;
}
