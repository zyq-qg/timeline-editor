import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FORBIDDEN_STAGED = [
  /^AGENTS\.md$/i,
  /^settings\.json$/i,
  /^fonts\//i,
  /^projects\.json$/i,
  /^drafts\//i,
  /^knowledge\//i,
  /^CHANGELOG\.md$/i,
  /^tests\/logs\//i,
  /^tests\/shots\//i,
  /^tests\/downloads\//i,
  /^tests\/proposals\//i,
  /^node_modules\//i,
];

function runStep(title: string, cmd: string, args: string[]): void {
  console.log(`\n==> [check] ${title}`);
  const bin = process.platform === 'win32' && cmd === 'npm' ? 'cmd.exe' : cmd;
  const finalArgs = process.platform === 'win32' && cmd === 'npm' ? ['/d', '/s', '/c', 'npm', ...args] : args;
  const res = spawnSync(bin, finalArgs, {
    cwd: rootDir,
    stdio: 'inherit',
  });
  if (res.status !== 0) {
    console.error(`\n[check] 失败：${title}（exit=${String(res.status)}）`);
    process.exit(res.status ?? 1);
  }
}

runStep('TypeScript 严格类型检查', 'npm', ['run', 'typecheck']);
runStep('单文件 IIFE 打包构建', 'npm', ['run', 'build']);
runStep('纯 Node 单元测试', 'npm', ['run', 'test:unit']);

console.log('\n==> [check] 校验 Git 暂存区未混入个人运行期文件');
const staged = spawnSync('git', ['diff', '--cached', '--name-only', '--diff-filter=ACMR'], {
  cwd: rootDir,
  encoding: 'utf8',
});
if (staged.status !== 0) {
  console.error('[check] 失败：无法读取 Git 暂存区状态（git diff --cached 失败）');
  if (staged.stderr) console.error(staged.stderr.trim());
  process.exit(1);
}
const files = (staged.stdout || '')
  .split(/\r?\n/)
  .map((s) => s.trim())
  .filter(Boolean);
const violations = files.filter((f) => FORBIDDEN_STAGED.some((re) => re.test(f)));
if (violations.length > 0) {
  console.error('[check] 拦截：Git 暂存区混入了禁止提交的个人运行期文件或未纳管文件：');
  for (const v of violations) console.error(`  - ${v}`);
  console.error('请执行 `git reset HEAD <文件路径>` 移出暂存区后再提交。');
  process.exit(1);
}

console.log('\n[check] 全部基础门禁检查通过！');
