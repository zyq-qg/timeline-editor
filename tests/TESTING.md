# 最小选测指南

> 配套根目录 [AGENTS.md](../AGENTS.md) 使用。
> 核心原则：**先确定改动文件 → 查下表确定最小测试套件与最小 `--section=` 节 → 跑完即可，禁止默认全量运行无参 `node tests/run-all.ts`**。

---

## 1. 全部 16 个测试套件一览表

下表与 [tests/run-all.ts](run-all.ts) 注册表及各 `tests/e2e/e2e-*.ts` 源码中 `suite.section(...)` 严格同步：

| 套件 ID | 类型 | 脚本文件 | 覆盖功能域 | 支持的 `--section=` 节名 |
|---|---|---|---|---|
| `unit-core` | Node 单元 | [unit/unit-core-store.test.ts](unit/unit-core-store.test.ts)、[unit/unit-core-features.test.ts](unit/unit-core-features.test.ts)、[unit/unit-core-merge.test.ts](unit/unit-core-merge.test.ts)、[unit/unit-unfiled-snap.test.ts](unit/unit-unfiled-snap.test.ts)、[unit/unit-knowledge.test.ts](unit/unit-knowledge.test.ts)、[unit/unit-qr-ws.test.ts](unit/unit-qr-ws.test.ts) | 模型校验 / Store 撤销栈 / 搜索 / 粘贴 / 6 轴对齐 / 知识库 / QR 与 WS 编解码 / 三方合并 / 设置与快捷键 / 元信息清单守护 | 不支持（纯 `node --test`） |
| `unit-markdown` | Node 单元 | [unit/unit-markdown.test.ts](unit/unit-markdown.test.ts) | Markdown 双向映射、转义与断链预检 | 不支持（纯 `node --test`） |
| `unit-platform` | Node 单元 | [unit/unit-platform.test.ts](unit/unit-platform.test.ts) | 项目注册表 / fsio 句柄与并发安全 / 草稿备份与删除 / 服务端 Range、鉴权、Host 安全与保存广播 | 不支持（纯 `node --test`） |
| `e2e-canvas` | 浏览器 E2E | [e2e/e2e-canvas.ts](e2e/e2e-canvas.ts) | 纵/横/鱼骨图三视图布局、连接线、Alt 加号、缩放、游离节点工作区与分屏/多窗口 | `layout`, `connectors`, `alt`, `zoom`, `unfiled`, `split-window` |
| `e2e-editing` | 浏览器 E2E | [e2e/e2e-editing.ts](e2e/e2e-editing.ts) | 节点 CRUD、就地改名、多选、五级粘贴、分级删除、标签与菜单 | `crud`, `rename`, `multiselect`, `paste`, `delete`, `tabs-menus` |
| `e2e-dnd` | 浏览器 E2E | [e2e/e2e-dnd.ts](e2e/e2e-dnd.ts) | 节点与时间轴拖拽排序、触屏长按拖拽、防环与边缘自动滚动 | `sort`, `autoscroll` |
| `e2e-panel-focus` | 浏览器 E2E | [e2e/e2e-panel-focus.ts](e2e/e2e-panel-focus.ts) | 四态属性面板、单卡局部重绘、焦点保持与折叠输入浮标 | `panel`, `repaint`, `focus`, `hint`, `perf` |
| `e2e-a11y-search` | 浏览器 E2E | [e2e/e2e-a11y-search.ts](e2e/e2e-a11y-search.ts) | 键盘无障碍、同级挪动、快捷键作用域、居中聚焦与跨页搜索 | `a11y`, `sort`, `scope`, `search` |
| `e2e-media-links` | 浏览器 E2E | [e2e/e2e-media-links.ts](e2e/e2e-media-links.ts) | 媒体双模式导入与重关联、灯箱/音视频预览与四类链接 | `import`, `player`, `links` |
| `e2e-io` | 浏览器 E2E | [e2e/e2e-io.ts](e2e/e2e-io.ts) | 文件夹项目打开/保存/另存为、注册表列表与安全边界 | `folder`, `registry`, `safety` |
| `e2e-drafts-merge` | 浏览器 E2E | [e2e/e2e-drafts-merge.ts](e2e/e2e-drafts-merge.ts) | 双态草稿、启动恢复、三方冲突合并、写回备份与安全边界 | `lifecycle`, `list`, `startup`, `merge`, `backup`, `p1-safety` |
| `e2e-markdown` | 浏览器 E2E | [e2e/e2e-markdown.ts](e2e/e2e-markdown.ts) | Markdown 导出/预检/三级导入、往返还原与真实 UI 流程 | `export`, `precheck`, `import`, `roundtrip`, `ui-flow` |
| `e2e-print-png` | 浏览器 E2E | [e2e/e2e-print-png.ts](e2e/e2e-print-png.ts) | 打印范围、A4 大纲/PDF 文字流与 Canvas 2D PNG 导出 | `print`, `png` |
| `e2e-settings-help` | 浏览器 E2E | [e2e/e2e-settings-help.ts](e2e/e2e-settings-help.ts) | 工作空间绑定、通用偏好、四档素材策略、29 项快捷键、字体库与帮助页 | `workspace`, `shortcuts`, `fonts`, `help`, `general` |
| `e2e-lan-collab` | 浏览器 E2E | [e2e/e2e-lan-collab.ts](e2e/e2e-lan-collab.ts) | Node 局域网协作（Token 鉴权与免口令、Range 206 流式媒体、双端实时同步、二维码弹窗、服务端保存、CLI md2png/md2pdf 导出与知识库/切换保护） | `auth-and-range`, `realtime-sync`, `cli-export`, `knowledge-and-conflicts` |
| `stress` | 压力测试 | [e2e/stress.ts](e2e/stress.ts) | 1500 步随机操作 / 3000 层深树 / 2000 节点 <16ms 局部重绘 | `fuzz`, `limits`, `perf` |

---

## 2. 三步最小选测流程与常用命令

### 2.1 三步工作流

1. **查看改动范围**：
   ```powershell
   git diff --name-only
   git status --short
   ```
2. **静态检查并重新打包**（凡改动 `src/` 后必须执行 `typecheck` + `build`；通过 `run-all.ts` 运行浏览器套件时也会默认先执行 `node build.mjs` 确保 `dist/` 最新，可传 `--no-build` 跳过）：
   ```powershell
   npm run typecheck
   npm run build
   ```
3. **按第 3 节映射表跑最小套件或最小节**：
   - 只改核心逻辑优先跑单元测试（约 `0.5s`）；
   - 改单个 UI / 功能文件时用 `--only=` 精确跑对应 E2E 套件或 `--section=` 节。

### 2.2 常用命令速查

```powershell
# 列出所有常规套件与覆盖范围（加 --stress 可连带查看 stress 状态）
node tests/run-all.ts --list
node tests/run-all.ts --stress --list

# 仅跑纯 Node 单元测试（unit-core + unit-markdown + unit-platform）
npm run test:unit

# 按套件精确运行
node tests/run-all.ts --only=unit-core,e2e-canvas

# 单个 E2E 套件按节运行（可逗号指定多个节）
node tests/run-all.ts --only=e2e-canvas --section=zoom,connectors

# 也可直接运行单个测试文件
node tests/e2e/e2e-panel-focus.ts --section=hint

# 显式落盘日志到 tests/logs/
node tests/run-all.ts --only=e2e-editing --log
node tests/run-all.ts --only=e2e-editing --log=fix-paste

# 仅在改核心数据层或发版前运行压力套件
npm run test:stress
node tests/run-all.ts --stress

# 发版前 / 跨模块大改 / 修改 tests/harness/* 或 run-all.ts 时才跑全量常规套件
node tests/run-all.ts
```

---

## 3. `src/` 源文件 → 最小测试集映射表

### 3.1 核心层（`src/core/`）

| 修改的源文件 | 必跑最小测试集 | 可选补充 E2E（涉及交互闭环时） |
|---|---|---|
| `src/core/constants.ts`, `src/core/index.ts` | `unit-core` | 视具体修改常量加跑对应 E2E |
| `src/core/utils/id.ts`, `format.ts`, `hash.ts`, `color.ts`, `bus.ts` | `unit-core` | 改配色/格式化可加 `e2e-canvas --section=layout` |
| `src/core/model/types.ts`, `tree.ts`, `schema.ts` | `unit-core` | 改校验/树结构建议加 `e2e-io --section=safety` |
| `src/core/ops/nodes.ts`, `pages-axes.ts`, `clipboard.ts` | `unit-core` | `e2e-editing --section=crud,multiselect,delete` |
| `src/core/ops/links-assets.ts` | `unit-core` | `e2e-media-links --section=import,links` |
| `src/core/store/store.ts` | `unit-core` | 改 undo/coalesce/delete 加 `e2e-editing`；改 viewState 加 `e2e-canvas --section=connectors` |
| `src/core/search/search.ts` | `unit-core` | `e2e-a11y-search --section=search` |
| `src/core/paste/parse-paste.ts` | `unit-core` | `e2e-editing --section=paste` |
| `src/core/merge/merge.ts` | `unit-core` | `e2e-drafts-merge --section=merge` |
| `src/core/markdown/*`（`escape.ts`, `slug.ts`, `export.ts`, `import.ts`, `index.ts`） | `unit-markdown` | `e2e-markdown`（按改动侧选 `--section=export,precheck` 或 `import,roundtrip`） |
| `src/core/settings/settings.ts`, `shortcuts.ts` | `unit-core` | `e2e-settings-help --section=general,shortcuts,fonts` |
| `src/core/layout/*`（`snap-guides.ts`） | `unit-core` | `e2e-canvas --section=unfiled` |
| `src/core/knowledge/*`（`knowledge-store.ts`） | `unit-core` | `e2e-canvas --section=unfiled` + `e2e-panel-focus` |
| `src/core/qr/*`（`qrcode.ts`） | `unit-core` | `e2e-lan-collab` |

### 3.2 平台层与伴生服务端（`src/platform/`、`src/server/`）

| 修改的源文件 | 必跑最小测试集 |
|---|---|
| `src/platform/fsio.ts` | `unit-platform` + `e2e-io`（`--section=folder,registry,safety`） |
| `src/platform/project-registry.ts` | `unit-platform` + `e2e-io`（`--section=registry`） |
| `src/platform/data-dir-merge.ts` | `unit-platform` + `e2e-settings-help --section=workspace` |
| `src/platform/asset-handle-db.ts` | `e2e-media-links --section=import` + `e2e-io` |
| `src/platform/draft-db.ts` | `unit-platform` + `e2e-drafts-merge --section=lifecycle,list,backup` |
| `src/platform/knowledge-fs.ts` | `unit-core` + `e2e-canvas --section=unfiled` |
| `src/platform/workspace-db.ts` | `e2e-settings-help --section=workspace,fonts` |
| `src/platform/lan-client.ts` | `e2e-lan-collab` |
| `src/server/*`（`ws-server.ts`, `lan-server.ts`, `cli.ts`, `headless-export.ts`）与 `timeline.cmd` | `unit-core,unit-platform` + `e2e-lan-collab` |

### 3.3 外壳层（`src/ui/shell/*`、`src/ui/dom.ts`、`src/ui/types.ts`）

| 修改的源文件 | 必跑最小测试集 |
|---|---|
| `src/ui/dom.ts`, `src/ui/types.ts` | 视调用方选测；跨多个子域大改时至少跑 `e2e-canvas,e2e-editing,e2e-panel-focus` |
| `src/ui/shell/topbar-status.ts` | `e2e-editing --section=tabs-menus` + `e2e-canvas --section=zoom` |
| `src/ui/shell/topbar-popovers.ts` | `e2e-editing --section=tabs-menus` + `e2e-canvas --section=layout,connectors` |
| `src/ui/shell/panel-resizer.ts` | `e2e-panel-focus --section=panel` |
| `src/ui/shell/unfiled-resizer.ts` | `e2e-canvas --section=unfiled` |
| `src/ui/shell/tabs.ts` | `e2e-editing --section=tabs-menus` |
| `src/ui/shell/split-view.ts`, `multi-window.ts` | `e2e-canvas --section=split-window` + `e2e-editing --section=tabs-menus` |
| `src/ui/shell/toast.ts`, `dialog.ts` | `e2e-editing --section=delete,tabs-menus` |
| `src/ui/shell/menu.ts` | `e2e-editing --section=tabs-menus` |
| `src/ui/shell/search-modal.ts` | `e2e-a11y-search --section=scope,search` |

### 3.4 画布层（`src/ui/canvas/*`）

| 修改的源文件 | 必跑最小测试集 |
|---|---|
| `src/ui/canvas/canvas-view.ts` | `e2e-canvas` |
| `src/ui/canvas/node-card.ts` | `e2e-canvas --section=layout,alt` + `e2e-panel-focus --section=repaint,perf` |
| `src/ui/canvas/connectors.ts` | `e2e-canvas --section=connectors,zoom` |
| `src/ui/canvas/dnd.ts` | `e2e-dnd`（`--section=sort,autoscroll`；若涉及时间轴拖拽排序加 `e2e-editing --section=tabs-menus`） |
| `src/ui/canvas/rename.ts` | `e2e-editing --section=rename` |
| `src/ui/canvas/zoom.ts` | `e2e-canvas --section=zoom` |
| `src/ui/canvas/pan-marquee.ts` | `e2e-canvas --section=unfiled` |
| `src/ui/unfiled/*`（`unfiled-workbench.ts`） | `e2e-canvas --section=unfiled` + `e2e-dnd` |

### 3.5 属性面板与焦点（`src/ui/panel/*`）

| 修改的源文件 | 必跑最小测试集 |
|---|---|
| `src/ui/panel/panel.ts` | `e2e-panel-focus --section=panel,repaint,perf` |
| `src/ui/panel/focus-keeper.ts` | `e2e-panel-focus --section=focus,hint` |

### 3.6 控制器层（`src/ui/controller/*`）

| 修改的源文件 | 必跑最小测试集 |
|---|---|
| `src/ui/controller/app-controller.ts` | `e2e-editing --section=delete,tabs-menus` + `e2e-panel-focus --section=repaint,focus` |
| `src/ui/controller/asset-runtime.ts` | `e2e-media-links --section=import,player` + `e2e-io --section=folder,safety` |
| `src/ui/controller/context-menus.ts` | `e2e-editing --section=tabs-menus` + `e2e-media-links --section=links` |
| `src/ui/controller/keyboard-paste.ts` | `e2e-editing --section=crud,multiselect,paste` + `e2e-a11y-search` |
| `src/ui/controller/navigation.ts` | `e2e-a11y-search --section=search` + `e2e-media-links --section=links` |

### 3.7 功能插件层（`src/ui/features/*`）

| 修改的源文件 | 必跑最小测试集 |
|---|---|
| `src/ui/features/install-features.ts` | 视接线点选择；全功能协调改动跑 `e2e-io,e2e-drafts-merge,e2e-settings-help` |
| `src/ui/features/media/importer.ts` | `e2e-media-links --section=import` + `e2e-io --section=folder,safety` |
| `src/ui/features/media/player.ts` | `e2e-media-links --section=player` |
| `src/ui/features/drafts/draft-session.ts` | `e2e-drafts-merge --section=lifecycle,startup` |
| `src/ui/features/drafts/draft-list-modal.ts` | `e2e-drafts-merge --section=list,backup` |
| `src/ui/features/drafts/draft-merge-modal.ts` | `e2e-drafts-merge --section=merge,backup` |
| `src/ui/features/markdown/markdown-ui.ts` | `e2e-markdown`（`--section=export,precheck,import,roundtrip,ui-flow`） |
| `src/ui/features/print/print-view.ts` | `e2e-print-png --section=print` |
| `src/ui/features/print/png-canvas.ts` | `e2e-print-png --section=png` + `e2e-settings-help --section=fonts` |
| `src/ui/features/settings/workspace.ts`, `data-dir-merge-modal.ts` | `e2e-settings-help --section=workspace` |
| `src/ui/features/settings/fonts-runtime.ts` | `e2e-settings-help --section=fonts` + `e2e-print-png --section=png` |
| `src/ui/features/settings/settings-modal.ts` | `e2e-settings-help --section=general,shortcuts,fonts` |
| `src/ui/features/settings/help-modal.ts` | `e2e-settings-help --section=help` |
| `src/ui/features/projects/*`（`project-list-modal.ts`） | `e2e-io --section=registry` |
| `src/ui/features/knowledge/*`（`knowledge-ui.ts`） | `unit-core` + `e2e-canvas --section=unfiled` + `e2e-panel-focus` |
| `src/ui/features/collab/*`（`collab-modal.ts`） | `e2e-lan-collab` |

### 3.8 入口、样式与测试基础设施

| 修改的文件 | 必跑最小测试集 |
|---|---|
| `src/index.html`, `src/app.ts` | `e2e-canvas --section=layout` + `e2e-editing --section=tabs-menus` |
| `src/styles/app.css` | `e2e-canvas --section=layout,alt` + `e2e-panel-focus --section=hint` |
| `src/styles/print.css` | `e2e-print-png --section=print` |
| `tests/harness/cdp.ts`, `tests/harness/helpers.ts`, `tests/run-all.ts` | 全量常规套件 `node tests/run-all.ts` |
| `scripts/check.ts` | `npm run check` |

---

## 4. 运行环境与日志规范

### 4.1 Node.js 原生 TypeScript 执行

- 要求 **Node.js 22.18+ / 24+**（工作区实测 `v24.19.0`），原生直接运行 `.ts` 测试文件与 `node --test`，无需 `ts-node` 或 `tsx`。
- 浏览器测试通过 [harness/cdp.ts](harness/cdp.ts) 直接基于 Node 内置 `WebSocket` 与 Chrome DevTools Protocol 通信，零 `puppeteer` / `playwright` 依赖。

### 4.2 本机 Chrome / Edge 与沙箱限制说明

- **浏览器自动探测顺序**（[harness/cdp.ts](harness/cdp.ts)）：优先读取环境变量 `CHROME_PATH`，未设置时按平台检查默认安装路径（Windows：Chrome / Edge；Linux：Chrome / Chromium；macOS：Chrome）。
- **单进程回退**：在受限用户账户下 Chrome 多进程可能崩在命名管道上，此时设置环境变量：
  ```powershell
  $env:TL_CHROME_SINGLE_PROCESS = '1'
  node tests/run-all.ts --only=e2e-canvas
  ```
- **沙箱内 crashpad 报错说明**：在隔离沙箱（如无桌面/进程权限的受限执行环境）中启动无头 Chrome 时，Browser / Crashpad 子进程可能因命名管道或权限被拒而退出（表现如 `Chrome 没有在 10 秒内给出调试端口` 并伴随 crashpad 相关 stderr）。此时不要在沙箱内强行重试或绕过，请直接在宿主终端中运行浏览器 E2E 测试，沙箱内仅执行 `npm run typecheck`、`npm run build` 与 `npm run test:unit`。

### 4.3 日志与临时产物规范

- 禁止手动往 `tests/` 根目录写任何 `.log` 文件。
- 运行 `tests/run-all.ts` 默认不落盘；需要保留运行记录时显式传 `--log` 或 `--log=<前缀>`，日志统一输出至 `tests/logs/`（如 `tests/logs/run-all-<时间戳>.log`）。
- E2E 运行产生的截图与下载物分别输出至 `tests/shots/` 与 `tests/downloads/`，均已在 `.gitignore` 中忽略。
