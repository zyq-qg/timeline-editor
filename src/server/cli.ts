import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderQrTerminal } from '../core/qr/qrcode.ts';
import { startLanServer } from './lan-server.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const defaultRoot = path.resolve(__dirname, '..', '..');

let port = 3210;
let rootDir = defaultRoot;

for (const arg of process.argv.slice(2)) {
  if (arg.startsWith('--port=')) {
    const parsed = Number.parseInt(arg.slice('--port='.length), 10);
    if (Number.isFinite(parsed) && parsed >= 0) port = parsed;
  } else if (arg.startsWith('--root=')) {
    rootDir = path.resolve(arg.slice('--root='.length));
  }
}

const server = await startLanServer({ rootDir, port });
const primaryUrl = server.urls[0] ?? server.localUrl;

console.log('\n================================================');
console.log('  时间轴编辑工具 · 局域网协作服务已启动');
console.log('================================================');
console.log(`本机访问：${server.localUrl}`);
for (const u of server.urls) {
  console.log(`局域网扫码访问：${u}`);
}
console.log('\n手机 / 平板连接同一 Wi-Fi 或热点，扫码即可加入：\n');
console.log(renderQrTerminal(primaryUrl));
console.log('\n提示：首次启动若 Windows 防火墙弹出提示，请允许 Node.js 通信；按 Ctrl+C 停止服务。\n');

const shutdown = (): void => {
  void server.close().then(() => process.exit(0));
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
