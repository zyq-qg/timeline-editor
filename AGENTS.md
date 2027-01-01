# Agent 开发与测试规范

> 适用对象：在本仓库协作的任何编码 Agent 与开发者。
> 目标：守住离线运行与数据安全红线，**改完只跑「可能受影响的原有测试」+ 新功能测试**，避免默认跑全量。

## 架构与代码红线

1. **离线 `file://` 单文件构建**：应用通过双击 [dist/index.html](dist/index.html) 直接在 `file://` 协议下运行，由 `esbuild` 打包为单文件 IIFE（[dist/app.js](dist/app.js)）。禁止引入 `<script type="module">` 或 `file://` 下的运行时外部网络请求；可选通过 `npm run serve` 启动无需额外服务端框架的 Node.js 局域网伴生服务端（复用项目依赖，运行前须 `npm install`），动态注入 `<meta name="tl-lan-server" content="1">` 开启多设备扫码实时协作。`dist/` 随 Git 提交，**凡修改 `src/` 后必须先执行 `npm run typecheck` 与 `npm run build`**。
2. **TypeScript 与 DOM 安全**：严格遵守 [tsconfig.json](tsconfig.json)（`strict`、`noUncheckedIndexedAccess`、`verbatimModuleSyntax`、`allowImportingTsExtensions`、`erasableSyntaxOnly`）——相对导入显式携带 `.ts` 后缀，纯类型导入使用 `import type`，禁止 `enum`；UI 层统一通过 `src/ui/dom.ts`（`h` / `svgEl`）构造节点，**严禁使用 `innerHTML` / `outerHTML` / `insertAdjacentHTML`**。
3. **核心数据不变量**：
   - `ProjectContent`（`meta`、`assets`、`pages`、`nodes`、`globalUnfiled`、`globalUnfiledPos`，参与 Immer 补丁撤销栈、O(1) 脏检查与三方合并）与 `ViewState`（视图方向、连接线、节点主题、收藏轴、激活页、折叠态——不标脏、不进撤销栈）严格分离；新增纯浏览或外观状态不得污染内容状态。
   - 树遍历一律采用显式栈防深树爆栈；动态键值读写统一使用 `hasOwn` / `setOwn` 防原型污染。
   - 采用文件夹项目存储（`timeline.json` + `assets/`）与跨项目知识库（`<appRoot>/knowledge/`）；局域网实时同步仅同步权威 `ProjectContent`，各设备 `ViewState` 严格独立。
4. **个人运行期文件保护**：严禁修改、删除或提交根目录未跟踪的个人 `settings.json`、`fonts/`、`projects.json`、`drafts/`、`knowledge/` 与本地 `CHANGELOG.md`；若修改 `AppSettings` 默认结构或默认快捷键，须同步重生成 [settings.example.json](settings.example.json)。

## Git 提交与版本演进规范

1. **Conventional Commits 格式**：所有提交信息必须遵循 `<类型>(<模块>): <版本号> <中文简明摘要>`（类型限 `feat` / `fix` / `docs` / `style` / `refactor` / `perf` / `test` / `chore`，例如 `fix(collab): v2.0.1 修复虚拟网卡过滤与二维码位序`）。
2. **原子提交与提交前门禁**：
   - 每次提交只围绕一个清晰主题，不把无关重构与功能改动混在同一笔提交中；
   - 凡修改 `src/`，提交前必须先执行 **`npm run check`**（串联 `typecheck` + `build` + `test:unit` + 暂存区个人文件拦截）并运行对应的最小 E2E 测试集，同时将最新 `dist/` 一并提交；
   - 严禁使用 `git add .` 盲目全量暂存，提交前务必执行 `git status --short` 并显式暂存目标文件，确保个人运行期文件与未纳管的 `CHANGELOG.md` 绝不进入版本库。
3. **语义化版本号（SemVer）**：破坏性/架构级大更新升主版本号（`2.0.0`），向后兼容的新功能升次版本号（`2.1.0`），缺陷修复升修订号（`2.0.1`）。

## 最小选测硬规则

1. **先看改动，再选测试**：动手前或改完后先执行 `git diff --name-only`（或 `git status --short`）确定改了哪些模块，按 [tests/TESTING.md](tests/TESTING.md) 中的源文件→最小测试集映射表选最小测试集。
2. **不要默认运行无参 `node tests/run-all.ts`**（全量串行含全部单元与 12 套浏览器 E2E），只在发版前、跨模块大改、或修改 `tests/harness/*` / `tests/run-all.ts` 基础设施时使用。
3. **只跑相关套件 / 相关节**：
   - 列出所有套件：`node tests/run-all.ts --list`
   - 套件级：`node tests/run-all.ts --only=unit-core,e2e-canvas`
   - 节级：`node tests/run-all.ts --only=e2e-canvas --section=zoom`
   - 纯核心层改动优先跑：`npm run test:unit`（约 0.5 s）
4. **低频压力测试**：`tests/e2e/stress.ts` 仅在改核心数据层或发版前通过 `--stress` 或 `--only=stress` 运行（`npm run test:stress`）。
5. **日志纪律**：不要手动往 `tests/` 根目录写 `.log`；需要落盘日志时显式加 `--log`（写入 `tests/logs/`）。
6. **跨模型审计与测试提案约定**：当用户使用其它模型对本程序进行测试或审计时，统一将测试报告写入 `tests/logs/` 目录下，命名方式为 `<测试报告名>(by <模型名>).md`（例如 `tests/logs/timeline-editor-audit-and-test-review(by Kimi-K3.2-Flash).md`）；提案目录统一放入 `tests/` 目录下，命名方式为 `audit-proposed(by <模型名>)`（例如 `tests/audit-proposed(by Kimi-K3.2-Flash)`）。
