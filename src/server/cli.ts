import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROJECTS_REGISTRY_FILE, PROJECT_FILE_NAME } from '../core/index.ts';
import { renderQrTerminal } from '../core/qr/qrcode.ts';
import { exportInputToPdf, exportInputToPng } from './headless-export.ts';
import { startLanServer } from './lan-server.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(__dirname, '..', '..');

export interface RegistryListItem {
  id: string;
  title: string;
  folderName: string;
  diskPath?: string;
  pageCount: number;
  nodeCount: number;
  lastOpenedAt?: string;
  updatedAt?: string;
}

export interface ParsedCliInvocation {
  command: 'serve' | 'open' | 'list' | 'md2png' | 'md2pdf' | 'help' | 'version' | 'unknown';
  positionals: string[];
  port: number;
  host: string;
  rootDir: string;
  openBrowser: boolean;
  outputPath?: string;
  scale: number;
  page: number;
  json: boolean;
  strictLocalToken: boolean;
  error?: string;
}

/**
 * 解析命令行参数：
 * - 不传任何参数（直接调用 `timeline`）默认进入 `serve` 且自动打开浏览器（`openBrowser: true`）；
 * - 支持 `serve`、`open`、`list`、`md2png`、`md2pdf`、`help`、`version`；
 * - 未知子命令或非法选项值设置 `error` 字段（由 main 打印错误并调用 help 后以退出码 2 退出）。
 */
export function parseCliArgs(argv: readonly string[], defaultRoot = DEFAULT_ROOT): ParsedCliInvocation {
  const knownCommands = new Set(['serve', 'open', 'list', 'md2png', 'md2pdf', 'help', 'version']);
  const first = argv[0];
  let command: ParsedCliInvocation['command'] = 'serve';
  let startIndex = 0;
  const noArgs = argv.length === 0;
  let error: string | undefined;

  if (first === '--help' || first === '-h') {
    command = 'help';
    startIndex = 1;
  } else if (first === '--version' || first === '-v') {
    command = 'version';
    startIndex = 1;
  } else if (first && knownCommands.has(first)) {
    command = first as ParsedCliInvocation['command'];
    startIndex = 1;
  } else if (first && !first.startsWith('-')) {
    command = 'unknown';
    error = `未知命令：${first}`;
    startIndex = 1;
  }

  let port = 3210;
  let host = '0.0.0.0';
  let rootDir = defaultRoot;
  let openBrowser = noArgs || command === 'open';
  let outputPath: string | undefined;
  let scale = 2;
  let page = 1;
  let json = false;
  let strictLocalToken = false;
  const positionals: string[] = [];

  const takeValue = (opt: string, idx: number): { value: string | null; nextIdx: number } => {
    const next = argv[idx + 1];
    if (next === undefined || next.startsWith('-')) {
      error = error ?? `选项 ${opt} 缺少参数值`;
      return { value: null, nextIdx: idx };
    }
    return { value: next, nextIdx: idx + 1 };
  };

  const parsePort = (raw: string): void => {
    if (!/^\d+$/.test(raw)) {
      error = error ?? `无效端口：${raw}（应为 0~65535 的整数）`;
      return;
    }
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 65535) {
      error = error ?? `端口越界：${raw}（应为 0~65535 的整数）`;
      return;
    }
    port = parsed;
  };

  const parseScale = (raw: string): void => {
    const parsed = Number(raw);
    if (!raw || !Number.isFinite(parsed) || parsed <= 0) {
      error = error ?? `无效倍率：${raw}（应为大于 0 的数字）`;
      return;
    }
    scale = parsed;
  };

  const parsePage = (raw: string): void => {
    if (!/^\d+$/.test(raw)) {
      error = error ?? `无效页码：${raw}（应为 >= 1 的整数）`;
      return;
    }
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isFinite(parsed) || parsed < 1) {
      error = error ?? `无效页码：${raw}（应为 >= 1 的整数）`;
      return;
    }
    page = parsed;
  };

  for (let i = startIndex; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === '--help' || arg === '-h') {
      command = 'help';
      error = undefined;
    } else if (arg === '--version' || arg === '-v') {
      command = 'version';
      error = undefined;
    } else if (arg === '--open') {
      openBrowser = true;
    } else if (arg === '--no-open') {
      openBrowser = false;
    } else if (arg === '--json') {
      json = true;
    } else if (arg === '--strict-local-token') {
      strictLocalToken = true;
    } else if (arg.startsWith('--port=')) {
      parsePort(arg.slice('--port='.length));
    } else if (arg === '--port') {
      const taken = takeValue(arg, i);
      i = taken.nextIdx;
      if (taken.value !== null) parsePort(taken.value);
    } else if (arg.startsWith('--host=')) {
      host = arg.slice('--host='.length) || host;
    } else if (arg === '--host') {
      const taken = takeValue(arg, i);
      i = taken.nextIdx;
      if (taken.value !== null) host = taken.value;
    } else if (arg.startsWith('--root=')) {
      rootDir = path.resolve(arg.slice('--root='.length));
    } else if (arg === '--root') {
      const taken = takeValue(arg, i);
      i = taken.nextIdx;
      if (taken.value !== null) rootDir = path.resolve(taken.value);
    } else if (arg.startsWith('--out=') || arg.startsWith('--output=')) {
      outputPath = arg.slice(arg.indexOf('=') + 1);
    } else if (arg === '-o' || arg === '--out' || arg === '--output') {
      const taken = takeValue(arg, i);
      i = taken.nextIdx;
      if (taken.value !== null) outputPath = taken.value;
    } else if (arg.startsWith('--scale=')) {
      parseScale(arg.slice('--scale='.length));
    } else if (arg === '--scale') {
      const taken = takeValue(arg, i);
      i = taken.nextIdx;
      if (taken.value !== null) parseScale(taken.value);
    } else if (arg.startsWith('--page=')) {
      parsePage(arg.slice('--page='.length));
    } else if (arg === '--page') {
      const taken = takeValue(arg, i);
      i = taken.nextIdx;
      if (taken.value !== null) parsePage(taken.value);
    } else if (!arg.startsWith('-')) {
      positionals.push(arg);
    } else {
      error = error ?? `未知选项：${arg}`;
    }
  }

  return {
    command,
    positionals,
    port,
    host,
    rootDir,
    openBrowser,
    outputPath,
    scale,
    page,
    json,
    strictLocalToken,
    ...(error ? { error } : {}),
  };
}

export function readProjectRegistryList(rootDir: string): RegistryListItem[] {
  const regPath = path.join(rootDir, PROJECTS_REGISTRY_FILE);
  if (!fs.existsSync(regPath)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(regPath, 'utf8')) as { projects?: unknown };
    if (!Array.isArray(parsed.projects)) return [];
    return parsed.projects.filter(
      (x): x is RegistryListItem => Boolean(x && typeof x === 'object')
    );
  } catch {
    return [];
  }
}

/**
 * 解析 `timeline open <目标>` 参数：
 * 1. 先检查是否为磁盘上存在的含 timeline.json 的目录（或直接指向 timeline.json 文件）；
 * 2. 若是正整数序号（如 `1`），按 `projects.json` 列表第 N 项匹配；
 * 3. 否则按项目标题或文件夹名做不区分大小写的精确/包含匹配。
 */
export function resolveProjectTarget(
  target: string,
  rootDir: string,
  cwd = process.cwd()
): string | null {
  const trimmed = target.trim();
  if (!trimmed) return null;

  const direct = path.resolve(cwd, trimmed);
  if (fs.existsSync(direct)) {
    const st = fs.statSync(direct);
    if (st.isDirectory() && fs.existsSync(path.join(direct, PROJECT_FILE_NAME))) {
      return direct;
    }
    if (st.isFile() && path.basename(direct).toLowerCase() === PROJECT_FILE_NAME) {
      return path.dirname(direct);
    }
  }

  const list = readProjectRegistryList(rootDir);
  if (/^\d+$/.test(trimmed)) {
    const idx = Number.parseInt(trimmed, 10) - 1;
    const item = list[idx];
    if (item?.diskPath && fs.existsSync(path.join(item.diskPath, PROJECT_FILE_NAME))) {
      return path.resolve(item.diskPath);
    }
  }

  const lower = trimmed.toLowerCase();
  const titleOf = (p: RegistryListItem): string =>
    typeof p.title === 'string' ? p.title.toLowerCase() : '';
  const folderOf = (p: RegistryListItem): string =>
    typeof p.folderName === 'string' ? p.folderName.toLowerCase() : '';

  const exact = list.find(
    (p) =>
      typeof p.diskPath === 'string' &&
      p.diskPath &&
      (titleOf(p) === lower || folderOf(p) === lower)
  );
  if (exact?.diskPath && fs.existsSync(path.join(exact.diskPath, PROJECT_FILE_NAME))) {
    return path.resolve(exact.diskPath);
  }

  const fuzzy = list.find(
    (p) =>
      typeof p.diskPath === 'string' &&
      p.diskPath &&
      (titleOf(p).includes(lower) || folderOf(p).includes(lower))
  );
  if (fuzzy?.diskPath && fs.existsSync(path.join(fuzzy.diskPath, PROJECT_FILE_NAME))) {
    return path.resolve(fuzzy.diskPath);
  }

  return null;
}

function readPackageVersion(): string {
  try {
    const pkgPath = path.resolve(__dirname, '..', '..', 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version?: string };
    return pkg.version || '2.3.0';
  } catch {
    return '2.3.0';
  }
}

function openInSystemBrowser(url: string): void {
  try {
    const child =
      process.platform === 'win32'
        ? spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' })
        : process.platform === 'darwin'
          ? spawn('open', [url], { detached: true, stdio: 'ignore' })
          : spawn('xdg-open', [url], { detached: true, stdio: 'ignore' });
    child.on('error', () => {
      /* 浏览器自动打开失败时不阻断服务启动 */
    });
    child.unref();
  } catch {
    /* 浏览器自动打开失败时不阻断服务启动 */
  }
}

function printHelp(version: string): void {
  console.log(`
时间轴编辑工具 CLI (timeline v${version})

用法：
  timeline                              默认启动局域网协作服务并自动在浏览器打开本机页面
  timeline serve [选项]                 启动局域网协作服务（支持手机/平板扫码协同）
  timeline open <路径|项目名|序号>       启动服务并直接载入指定项目文件夹后打开浏览器
  timeline list [--json]                查看已登记的项目列表与草稿概况
  timeline md2png <输入> [-o 输出.png]   将 Markdown 文件/目录或项目文件夹转为高清大纲 PNG
  timeline md2pdf <输入> [-o 输出.pdf]   将 Markdown 文件/目录或项目文件夹转为 A4 文字流 PDF
  timeline help | -h | --help           显示此帮助信息
  timeline version | -v | --version     显示当前版本号

常用选项：
  --port=<端口> | --port <端口>         指定服务端口（0~65535，默认 3210）
  --host=<地址> | --host <地址>         指定监听网卡地址（默认 0.0.0.0）
  --root=<目录> | --root <目录>         指定应用根目录（默认程序所在目录）
  --open / --no-open                    控制启动服务后是否自动打开系统默认浏览器
  --strict-local-token                  本机访问同样要求口令鉴权
  -o, --out, --output <路径>            指定 md2png / md2pdf 输出文件路径（亦支持 --out=<路径>）
  --scale=<倍率>                        指定 md2png 输出清晰度倍率（默认 2）
  --page=<页码>                         指定导出第几页（从 1 开始，默认 1）
  --json                                以 JSON 格式输出 timeline list 结果

快速示例：
  timeline
  timeline list
  timeline open 1
  timeline open "D:\\Projects\\近代史时间轴"
  timeline md2png outline.md -o outline.png --scale=2
  timeline md2pdf ./my-story -o story.pdf

详细手册请查阅：docs/CLI.md
`);
}

function runListCommand(rootDir: string, asJson: boolean): void {
  const projects = readProjectRegistryList(rootDir);
  const draftsDir = path.join(rootDir, 'drafts');
  let draftCount = 0;
  if (fs.existsSync(draftsDir)) {
    for (const e of fs.readdirSync(draftsDir, { withFileTypes: true })) {
      if (e.isDirectory() && !e.name.startsWith('_') && fs.existsSync(path.join(draftsDir, e.name, 'draft-meta.json'))) {
        draftCount++;
      }
    }
  }

  if (asJson) {
    console.log(JSON.stringify({ rootDir, draftCount, projects }, null, 2));
    return;
  }

  console.log(`\n应用根目录：${rootDir}`);
  console.log(`已登记项目：${projects.length} 个  |  本地草稿：${draftCount} 份\n`);
  if (projects.length === 0) {
    console.log('（暂无已登记项目。可在应用内打开/保存项目文件夹后自动记录，或用 `timeline open <目录路径>` 直接打开。）\n');
    return;
  }

  projects.forEach((p, idx) => {
    const exists = Boolean(p.diskPath && fs.existsSync(path.join(p.diskPath, PROJECT_FILE_NAME)));
    const status = exists ? '✓' : '缺失';
    const rawTime = p.lastOpenedAt || p.updatedAt;
    const time = typeof rawTime === 'string' ? rawTime.slice(0, 16).replace('T', ' ') : '';
    console.log(
      `  [${idx + 1}] ${p.title || p.folderName || '未命名项目'}  (${p.pageCount ?? 0} 页 / ${p.nodeCount ?? 0} 节点 · ${status})`
    );
    console.log(`      路径：${p.diskPath || p.folderName}${time ? `  · 最近：${time}` : ''}`);
  });
  console.log('\n提示：运行 `timeline open <序号或名称>` 即可一键在浏览器打开对应项目。\n');
}

async function runServeOrOpen(parsed: ParsedCliInvocation, initialProjectPath?: string): Promise<void> {
  const server = await startLanServer({
    rootDir: parsed.rootDir,
    port: parsed.port,
    host: parsed.host,
    strictLocalToken: parsed.strictLocalToken,
    initialProjectPath,
  });

  const primaryUrl = server.urls[0] ?? server.localUrl;

  console.log('\n================================================');
  console.log('  时间轴编辑工具 · 局域网协作服务已启动');
  console.log('================================================');
  console.log(`程序根目录：${parsed.rootDir}`);
  if (server.currentProjectPath) {
    console.log(`已载入项目：${server.currentProjectPath}`);
  }
  console.log(`本机访问（免口令）：${server.localUrl}`);
  console.log(`局域网手输口令：${server.token}`);
  for (const u of server.urls) {
    console.log(`局域网扫码访问：${u}`);
  }
  console.log('\n手机 / 平板连接同一 Wi-Fi 或热点，扫码即可加入：\n');
  console.log(renderQrTerminal(primaryUrl));
  console.log('\n提示：首次启动若 Windows 防火墙弹出提示，请允许 Node.js 通信；按 Ctrl+C 停止服务。\n');

  if (parsed.openBrowser) {
    openInSystemBrowser(server.localUrl);
  }

  const shutdown = (): void => {
    void server.close().then(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

async function main(): Promise<void> {
  const parsed = parseCliArgs(process.argv.slice(2));
  const version = readPackageVersion();

  if (parsed.error || parsed.command === 'unknown') {
    console.error(`错误：${parsed.error ?? '未知命令'}`);
    printHelp(version);
    process.exitCode = 2;
    return;
  }

  if (parsed.command === 'help') {
    printHelp(version);
    return;
  }

  if (parsed.command === 'version') {
    console.log(`timeline v${version}`);
    return;
  }

  if (parsed.command === 'list') {
    runListCommand(parsed.rootDir, parsed.json);
    return;
  }

  if (parsed.command === 'open') {
    const target = parsed.positionals[0];
    if (!target) {
      console.error('错误：请指定要打开的项目目录路径、项目名称或列表序号。示例：timeline open 1');
      process.exitCode = 1;
      return;
    }
    const resolved = resolveProjectTarget(target, parsed.rootDir);
    if (!resolved) {
      console.error(`错误：找不到包含 ${PROJECT_FILE_NAME} 的目标项目「${target}」。可先运行 timeline list 查看已登记项目。`);
      process.exitCode = 1;
      return;
    }
    await runServeOrOpen(parsed, resolved);
    return;
  }

  if (parsed.command === 'md2png') {
    const inputPath = parsed.positionals[0];
    if (!inputPath) {
      console.error('错误：请提供输入的 Markdown 文件/目录或项目文件夹。示例：timeline md2png outline.md -o out.png');
      process.exitCode = 1;
      return;
    }
    console.log(`正在将「${inputPath}」导出为高清 PNG…`);
    const res = await exportInputToPng({
      inputPath,
      outputPath: parsed.outputPath,
      scale: parsed.scale,
      page: parsed.page,
      rootDir: parsed.rootDir,
    });
    if (res.warnings.length > 0) {
      console.warn(`警告：\n- ${res.warnings.join('\n- ')}`);
    }
    console.log(`导出完成：${res.outputPath} (${res.width}×${res.height})`);
    return;
  }

  if (parsed.command === 'md2pdf') {
    const inputPath = parsed.positionals[0];
    if (!inputPath) {
      console.error('错误：请提供输入的 Markdown 文件/目录或项目文件夹。示例：timeline md2pdf outline.md -o out.pdf');
      process.exitCode = 1;
      return;
    }
    console.log(`正在将「${inputPath}」导出为 A4 文字流 PDF…`);
    const res = await exportInputToPdf({
      inputPath,
      outputPath: parsed.outputPath,
      page: parsed.page,
      rootDir: parsed.rootDir,
    });
    if (res.warnings.length > 0) {
      console.warn(`警告：\n- ${res.warnings.join('\n- ')}`);
    }
    console.log(`导出完成：${res.outputPath} (${(res.bytes / 1024).toFixed(1)} KB)`);
    return;
  }

  await runServeOrOpen(parsed);
}

const isEntrypoint =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isEntrypoint) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  });
}
