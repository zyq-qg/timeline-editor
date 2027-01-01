/* 统一测试入口：按功能域组织单元与浏览器 E2E 套件，支持最小选测与按节过滤。
 *
 *   node tests/run-all.ts                              # 运行所有常规套件（单元 + E2E，不含 stress）
 *   node tests/run-all.ts --list                       # 列出注册表内所有套件
 *   node tests/run-all.ts --only=unit-core,unit-markdown # 仅运行指定套件
 *   node tests/run-all.ts --only=e2e-canvas --section=zoom,connectors
 *   node tests/run-all.ts --stress                     # 额外包含低频压力套件 stress
 *   node tests/run-all.ts --log                        # 显式落盘日志到 tests/logs/run-all-<时间戳>.log
 *   node tests/run-all.ts --log=my-change              # 显式落盘日志到 tests/logs/my-change-<时间戳>.log
 *
 * 日志约定：不传 --log 绝不落盘；日志仅写入 tests/logs/，严禁写入 tests/ 根目录。 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

type SuiteKind = 'unit' | 'e2e' | 'stress';

interface SuiteDefinition {
  readonly id: string;
  readonly kind: SuiteKind;
  readonly label: string;
  readonly coverage: string;
  readonly files: readonly string[];
}

interface SuiteResult {
  readonly suite: SuiteDefinition;
  readonly status: 'pass' | 'fail' | 'skip';
  readonly code: number;
  readonly ms: number;
  readonly reason?: string;
}

const TESTS_DIR = path.dirname(fileURLToPath(import.meta.url));
const NEXT_ROOT = path.resolve(TESTS_DIR, '..');
const LOGS_DIR = path.join(TESTS_DIR, 'logs');
const DIST_APP_JS = path.join(NEXT_ROOT, 'dist', 'app.js');

/** 按功能域划分的测试套件注册表（与 tests/TESTING.md 同步） */
const SUITES: readonly SuiteDefinition[] = [
  {
    id: 'unit-core',
    kind: 'unit',
    label: '核心层单元测试（纯 Node）',
    coverage: '模型校验 / Store 撤销栈 / 搜索 / 粘贴 / 6 轴对齐 / 知识库 / QR 与 WS 编解码 / 三方合并 / 设置与快捷键',
    files: [
      'tests/unit/unit-core-store.test.ts',
      'tests/unit/unit-core-features.test.ts',
      'tests/unit/unit-core-merge.test.ts',
      'tests/unit/unit-unfiled-snap.test.ts',
      'tests/unit/unit-knowledge.test.ts',
      'tests/unit/unit-qr-ws.test.ts',
    ],
  },
  {
    id: 'unit-markdown',
    kind: 'unit',
    label: 'Markdown 双向映射单元测试（纯 Node）',
    coverage: 'Markdown 双向映射、转义与断链预检',
    files: ['tests/unit/unit-markdown.test.ts'],
  },
  {
    id: 'unit-platform',
    kind: 'unit',
    label: '平台层与服务端单元测试（纯 Node）',
    coverage: '项目注册表 / fsio 句柄与并发安全 / 草稿备份与删除 / 服务端 Range、鉴权、Host 安全与保存广播',
    files: ['tests/unit/unit-platform.test.ts'],
  },
  {
    id: 'e2e-canvas',
    kind: 'e2e',
    label: '画布渲染与视口交互 E2E',
    coverage: '纵/横/鱼骨图三视图布局、连接线、Alt 加号、缩放与游离节点工作区',
    files: ['tests/e2e/e2e-canvas.ts'],
  },
  {
    id: 'e2e-editing',
    kind: 'e2e',
    label: '节点编辑与撤销重做 E2E',
    coverage: '节点 CRUD、就地改名、多选、五级粘贴、分级删除、标签与菜单',
    files: ['tests/e2e/e2e-editing.ts'],
  },
  {
    id: 'e2e-dnd',
    kind: 'e2e',
    label: '拖拽重排与自动滚动画布 E2E',
    coverage: '节点与时间轴拖拽排序、触屏长按拖拽、防环与边缘自动滚动',
    files: ['tests/e2e/e2e-dnd.ts'],
  },
  {
    id: 'e2e-panel-focus',
    kind: 'e2e',
    label: '详情面板与输入焦点保护 E2E',
    coverage: '四态属性面板、单卡局部重绘、焦点保持与折叠输入浮标',
    files: ['tests/e2e/e2e-panel-focus.ts'],
  },
  {
    id: 'e2e-a11y-search',
    kind: 'e2e',
    label: '键盘可达性与跨页搜索 E2E',
    coverage: '键盘无障碍、同级挪动、快捷键作用域、居中聚焦与跨页搜索',
    files: ['tests/e2e/e2e-a11y-search.ts'],
  },
  {
    id: 'e2e-media-links',
    kind: 'e2e',
    label: '多选、跨节点链接与媒体资产 E2E',
    coverage: '媒体双模式导入与重关联、灯箱/音视频预览与四类链接',
    files: ['tests/e2e/e2e-media-links.ts'],
  },
  {
    id: 'e2e-io',
    kind: 'e2e',
    label: '文件句柄与项目读写 E2E',
    coverage: '文件夹项目打开/保存/另存为、注册表列表与安全边界',
    files: ['tests/e2e/e2e-io.ts'],
  },
  {
    id: 'e2e-drafts-merge',
    kind: 'e2e',
    label: '草稿恢复与三方合并对话框 E2E',
    coverage: '双态草稿、启动恢复、三方冲突合并、写回备份与安全边界',
    files: ['tests/e2e/e2e-drafts-merge.ts'],
  },
  {
    id: 'e2e-markdown',
    kind: 'e2e',
    label: 'Markdown 文件夹导出导入 E2E',
    coverage: 'Markdown 导出/预检/三级导入与往返还原',
    files: ['tests/e2e/e2e-markdown.ts'],
  },
  {
    id: 'e2e-print-png',
    kind: 'e2e',
    label: '打印 PDF 与整图 PNG 导出 E2E',
    coverage: '打印范围、A4 大纲/PDF 文字流与 Canvas 2D PNG 导出',
    files: ['tests/e2e/e2e-print-png.ts'],
  },
  {
    id: 'e2e-settings-help',
    kind: 'e2e',
    label: '设置、自定义快捷键与帮助弹窗 E2E',
    coverage: '工作空间绑定、通用偏好、四档素材策略、28 项快捷键、字体库与帮助页',
    files: ['tests/e2e/e2e-settings-help.ts'],
  },
  {
    id: 'e2e-lan-collab',
    kind: 'e2e',
    label: 'Node 局域网协作服务端与双端实时同步 E2E',
    coverage: 'Token 鉴权与免口令、Range 206 流式媒体、双端实时同步、二维码弹窗、服务端保存与 CLI md2png/md2pdf 导出',
    files: ['tests/e2e/e2e-lan-collab.ts'],
  },
  {
    id: 'stress',
    kind: 'stress',
    label: '压力测试与性能边界（低频）',
    coverage: '1500 步随机操作 / 3000 层深树 / 2000 节点 <16ms 局部重绘',
    files: ['tests/e2e/stress.ts'],
  },
];

const argv = process.argv.slice(2);
const hasFlag = (name: string): boolean => argv.includes(`--${name}`);
const valueOf = (name: string): string | undefined => {
  const hit = argv.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (!hit) return undefined;
  const eq = hit.indexOf('=');
  return eq < 0 ? '' : hit.slice(eq + 1);
};

const onlyArg = valueOf('only');
const sectionArg = valueOf('section');
const logArg = valueOf('log');

const only =
  onlyArg === undefined
    ? null
    : onlyArg
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

const sections =
  sectionArg === undefined
    ? null
    : sectionArg
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

function missingFiles(suite: SuiteDefinition): string[] {
  return suite.files.filter((rel) => !fs.existsSync(path.join(NEXT_ROOT, rel)));
}

let selected: SuiteDefinition[];
if (only) {
  if (only.length === 0) {
    console.error('--only 不能为空；可选套件：' + SUITES.map((s) => s.id).join(', '));
    process.exit(2);
  }
  const unknown = only.filter((id) => !SUITES.some((s) => s.id === id));
  if (unknown.length > 0) {
    console.error(
      `未知套件：${unknown.join(', ')}\n可选：${SUITES.map((s) => s.id).join(', ')}`,
    );
    process.exit(2);
  }
  selected = SUITES.filter((s) => only.includes(s.id));
} else if (hasFlag('stress')) {
  selected = SUITES.slice();
} else {
  selected = SUITES.filter((s) => s.kind !== 'stress');
}

if (sectionArg !== undefined) {
  if (!sections || sections.length === 0) {
    console.error('--section 不能为空；示例：--only=e2e-canvas --section=zoom');
    process.exit(2);
  }
  if (!only || selected.length !== 1) {
    console.error('--section 仅支持搭配单个 --only=<套件> 使用（各套件的节名不同）。');
    process.exit(2);
  }
  const unitSelected = selected.filter((s) => s.kind === 'unit');
  if (unitSelected.length > 0) {
    console.error(
      `单元套件不支持 --section：${unitSelected.map((s) => s.id).join(', ')}`,
    );
    process.exit(2);
  }
}

if (hasFlag('list')) {
  for (const s of selected) {
    const missing = missingFiles(s);
    const statusTag = missing.length > 0 ? ' (待实现)' : '';
    const kindTag = s.kind === 'stress' ? '[stress]' : s.kind === 'unit' ? '[unit]  ' : '[e2e]   ';
    console.log(`${s.id.padEnd(20)} ${kindTag} ${s.label}${statusTag}  [${s.coverage}]`);
  }
  process.exit(0);
}

let logText = '';
function appendLog(text: string): void {
  logText += text;
}
function say(line: string): void {
  console.log(line);
  appendLog(`${line}\n`);
}

const DEFAULT_SUITE_TIMEOUT_MS = Number(process.env.TL_SUITE_TIMEOUT_MS) > 0
  ? Number(process.env.TL_SUITE_TIMEOUT_MS)
  : 180_000;

function killProcessTree(pid: number): void {
  if (process.platform === 'win32') {
    const killer = spawn('taskkill', ['/pid', String(pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
    });
    killer.on('error', () => {
      try {
        process.kill(pid, 'SIGKILL');
      } catch {
        /* 进程已退出 */
      }
    });
    return;
  }
  try {
    process.kill(-pid, 'SIGKILL');
  } catch {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      /* 进程已退出 */
    }
  }
}

function runProcess(
  args: readonly string[],
  timeoutMs = DEFAULT_SUITE_TIMEOUT_MS,
): Promise<{ code: number; output: string }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [...args], {
      cwd: NEXT_ROOT,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: process.env,
      detached: process.platform !== 'win32',
    });
    let output = '';
    let settled = false;
    let timedOut = false;

    const finish = (code: number): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, output });
    };

    const timer = setTimeout(() => {
      timedOut = true;
      const msg = `\n[run-all] 子进程执行超时（>${timeoutMs}ms），正在终止进程树...\n`;
      output += msg;
      process.stderr.write(msg);
      if (child.pid) killProcessTree(child.pid);
      setTimeout(() => finish(124), 1500).unref();
    }, timeoutMs);

    child.stdout.on('data', (chunk: Buffer | string) => {
      const text = typeof chunk === 'string' ? chunk : chunk.toString('utf8');
      output += text;
      process.stdout.write(text);
    });
    child.stderr.on('data', (chunk: Buffer | string) => {
      const text = typeof chunk === 'string' ? chunk : chunk.toString('utf8');
      output += text;
      process.stderr.write(text);
    });
    child.on('error', (err) => {
      const msg = `\n进程启动失败：${err.message}\n`;
      output += msg;
      process.stderr.write(msg);
      finish(1);
    });
    child.on('close', (code) => {
      finish(timedOut ? 124 : (code ?? 1));
    });
  });
}

async function ensureDistBuilt(): Promise<boolean> {
  if (hasFlag('no-build') && fs.existsSync(DIST_APP_JS)) return true;
  say('正在执行 node build.mjs 确保 dist/ 产物与当前 src/ 同步...');
  const res = await runProcess(['build.mjs'], 60_000);
  appendLog(res.output);
  if (res.code !== 0 || !fs.existsSync(DIST_APP_JS)) {
    say(`自动构建失败（退出码 ${res.code}），中止 E2E 测试。`);
    return false;
  }
  say('');
  return true;
}

async function runSuite(suite: SuiteDefinition): Promise<SuiteResult> {
  const missing = missingFiles(suite);
  if (missing.length > 0) {
    const reason = `缺失测试文件：${missing.join(', ')}`;
    say(`失败  ${suite.id}（${reason}）`);
    return { suite, status: 'fail', code: 2, ms: 0, reason };
  }

  const started = Date.now();
  const cmdArgs =
    suite.kind === 'unit'
      ? ['--test', ...suite.files]
      : [
          ...suite.files,
          ...(sections && sections.length > 0 ? [`--section=${sections.join(',')}`] : []),
        ];

  const res = await runProcess(cmdArgs);
  const ms = Date.now() - started;
  appendLog(
    `----- ${suite.id} 输出（退出码 ${res.code}，${(ms / 1000).toFixed(2)}s）-----\n`,
  );
  appendLog(res.output);

  return {
    suite,
    status: res.code === 0 ? 'pass' : 'fail',
    code: res.code,
    ms,
  };
}

async function main(): Promise<void> {
  const startedAll = Date.now();
  const sectionNote = sections && sections.length > 0 ? `（节：${sections.join(',')}）` : '';
  say(`将处理 ${selected.length} 个测试套件${sectionNote}：`);
  for (const s of selected) {
    const missing = missingFiles(s);
    const mark = missing.length > 0 ? ' [待实现-将跳过]' : '';
    say(`  - ${s.id.padEnd(18)} ${s.label}${mark}`);
  }
  say('');

  // 若有任意浏览器套件需要运行，先触发 build.mjs 确保 dist 最新
  const needsBrowserBuild = selected.some(
    (s) => s.kind !== 'unit' && missingFiles(s).length === 0,
  );
  if (needsBrowserBuild) {
    const ok = await ensureDistBuilt();
    if (!ok) {
      process.exitCode = 1;
      return;
    }
  }

  const results: SuiteResult[] = [];
  for (const suite of selected) {
    if (selected.length > 1) {
      say(`===== ${suite.id} =====`);
    }
    const result = await runSuite(suite);
    results.push(result);
  }

  const totalMs = Date.now() - startedAll;
  say('\n================ 汇总 ================');

  let passedCount = 0;
  let failedCount = 0;
  let skippedCount = 0;
  let hasMissingFileError = false;

  for (const r of results) {
    if (r.status === 'pass') passedCount++;
    else if (r.status === 'fail') {
      failedCount++;
      if (r.code === 2) hasMissingFileError = true;
    } else skippedCount++;

    const tag = r.status === 'pass' ? '通过  ' : r.status === 'fail' ? '失败  ' : '跳过  ';
    const timeCol = r.status === 'skip' ? '   -- ' : `${(r.ms / 1000).toFixed(2).padStart(5)}s`;
    const suffix = r.reason ? `（${r.reason}）` : '';
    say(`${tag}${r.suite.id.padEnd(20)} ${timeCol}  ${r.suite.label}${suffix}`);
  }

  say('--------------------------------------');
  say(
    `共 ${results.length} 个套件：${passedCount} 通过，${failedCount} 失败，${skippedCount} 跳过，总耗时 ${(totalMs / 1000).toFixed(2)}s`,
  );

  if (logArg !== undefined) {
    fs.mkdirSync(LOGS_DIR, { recursive: true });
    const prefix = (logArg || 'run-all').replace(/[^\w.-]+/g, '_');
    const stamp = new Date().toISOString().replace(/[:T]/g, '-').replace(/\..+$/, '');
    const logFile = path.join(LOGS_DIR, `${prefix}-${stamp}.log`);
    fs.writeFileSync(logFile, logText, 'utf8');
    console.log(`日志已写入 ${path.relative(NEXT_ROOT, logFile)}`);
  }

  process.exitCode = hasMissingFileError ? 2 : failedCount > 0 ? 1 : 0;
}

await main();
