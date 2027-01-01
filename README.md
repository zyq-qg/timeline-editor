# 时间轴编辑工具 (v2.5)

面向多时间轴图文故事板编排的**离线优先单页 Web 应用**，并内置无需额外第三方服务端框架的 Node.js 伴生服务端与 **`timeline` 命令行工具**（源码运行前须先执行 `npm install` 安装项目依赖），支持**局域网扫码实时远程协作**与命令行一键导出 PNG / PDF。平时双击即可在浏览器本地离线长期使用，需要多设备协同或批量转换时一键开启服务。

![主界面全貌与底部 2D 游离节点工作区](docs/screenshots/workspace-overview.png)

---

## 核心功能

- **三视图、三套界面外观与多主题画布**：支持**纵向树形**（曲线 / 圆角折线 / 直角折线 / 斜折线）、**横向上下交替串联**（圆角 / 直角折线）与 **60° 鱼骨图**三种视图；提供**清爽浅色 / 护眼暖纸 / 深色模式**三套三层表面色阶外观与可开关的画布背景点阵；内置 **6 套节点配色主题**与单节点自定义标记色。
- **高效编排、分屏视图与多窗口协同**：支持多页面与多时间轴拖拽排序、画布空白处鼠标拉框多选、按住 `Space`（或鼠标中键）抓手平移、空白时间轴新手引导卡、顶栏项目名单击即改名 + 保存状态指示点、五级 `Ctrl+V` 智能粘贴、跨页全文搜索（`Ctrl+K`）、居中聚焦（`Ctrl+F`）以及收藏时间轴快速跳转（`Alt+1` ~ `Alt+9`）；支持 **Split View 左右 / 上下分屏**（快捷键 `Ctrl+\`，拖拽分隔条调比例、同页多窗格对照与跨窗格拖拽）与**离线/在线通用的同源多窗口协同编辑**（共享撤销栈，按屏幕尺寸自动推荐上限并可在设置中调整，局域网模式额外支持新标签页独立打开）。
- **画布下方三作用域 2D 自由画板**：提供可拖拽调节高度与收起的 `#unfiled-workbench`，支持**当前页**、**项目全局**与**跨项目资料库**（`<数据目录>/knowledge/`，多分类 2D 画板）三种作用域；支持主动新建游离节点、异形卡片 6 轴智能对齐指引（`Alt` 临时禁用吸附）、嵌套蓝图备注组与混合多选拖拽、自动整理、双向拖拽以及与主项目的跨库图文克隆。
- **文件夹项目存储、项目列表与四档素材策略**：采用可自由散落在磁盘任意位置的 `<项目文件夹>/timeline.json` + `assets/` 结构；数据目录维护 `projects.json` 项目列表弹窗实现一键秒切。媒体导入支持四档策略：**智能阈值**（默认 `< 50 MB` 自动复制到 `assets/`、`>= 50 MB` 自动引用原文件）、**每次询问（可记住选择）**、**始终复制**与**始终引用**（持久缓存 `FileSystemFileHandle`）。
- **双态草稿、三方合并与写回备份**：离线绑定数据目录时草稿同时落盘至 `<数据目录>/drafts/` 与浏览器 IndexedDB（未绑定或局域网服务端模式下仅存浏览器 IndexedDB），支持绑定项目目录时的自动保存、三方自动合并（完整覆盖自由画板坐标与备注组）、4 类结构冲突逐项可视化裁决与写回前备份一键撤销。
- **移动端 / 平板完整响应式编辑**：手机/平板（`<= 820px`）配备底部切换胶囊条（`[画布] [自由画板] [属性]`）、半透明遮罩抽屉与贴底圆角弹窗（`<= 680px` 进一步紧凑收拢顶栏按钮）；支持触屏长按（`280ms`）拖拽、双指捏合缩放与卡片 `⋯` 快捷菜单。
- **Node.js 局域网扫码远程协作与 `timeline` CLI**：运行 `timeline`（或双击 [timeline.cmd](timeline.cmd)）一键启动伴生服务端并自动打开本机页面，智能过滤代理/虚拟机等虚拟网卡（如 `198.18.x.x`），生成标准 ISO 4 静区高清二维码与 8 位易读口令；手机/平板扫码即可完整协同编辑并流式播放音视频（HTTP `Range 206`），并发写入自动三方合并，各设备 `ViewState` 严格独立。
- **Markdown 互通与打印 / PNG / PDF 导出**：支持应用内单轴 / 单页 / 跨页 Markdown 文件及文件夹双向导入导出（第 7 层及以上深树按规定降级），支持 A4 文字流 PDF 与 Canvas 2D 高清整图 PNG 导出；也可在终端直接通过 `timeline md2png` / `timeline md2pdf` 一键转换。
- **灵活数据目录、多目录合并与排版定制**：离线模式支持绑定任意目录存放 `settings.json`、`projects.json`、`fonts/`、`drafts/`、`knowledge/`（仍拦截误选 `dist/`，并优先推荐选择本地程序根目录以便与局域网协作共用数据），内置「设置 → 合并数据目录…」无损汇总向导（合并前自动备份至 `_merge_backup/`）；支持共享字体库与本机私有字体，离线模式可按需调节目录授权提醒频率，服务端模式自动连接程序根目录零打扰。

### 界面预览

| 60° 鱼骨图与护眼暖纸外观 | 局域网扫码远程协作弹窗 |
| :---: | :---: |
| ![60° 鱼骨图与护眼暖纸外观](docs/screenshots/views-fishbone.png) | ![局域网扫码远程协作弹窗](docs/screenshots/collab-modal.png) |

<p align="center">
  <img src="docs/screenshots/mobile-view.png" alt="移动端（390px）响应式编辑界面" width="320">
</p>

---

## 三种使用方式

### 1. 纯离线单机使用（免安装 Node.js）
- 使用最新版 **Chrome** 或 **Edge** 直接双击打开 [dist/index.html](dist/index.html) 即可在 `file://` 协议下离线运行，零外部网络请求。
- 点击顶栏「**帮助**」或按 `Ctrl+H`，即可随时打开应用内 5 板块图文功能指南与实时同步的快捷键速查表。

### 2. 一键启动局域网协作（推荐）
确保电脑与手机/平板连接同一 Wi-Fi 或热点（要求 **Node.js 22.18+ / 24+**）：
- **直接双击根目录下的 [timeline.cmd](timeline.cmd)**，或在终端输入 `timeline`（不带任何参数）：
  自动启动局域网协作服务、在终端打印标准二维码与 8 位协作口令，并**自动在默认浏览器打开 `http://127.0.0.1:3210/`**（本机回环免口令直连，自动绑定程序根目录）。
- 手机 / 平板扫码终端二维码或点击桌面端顶栏「**协作**」按钮查看高清 SVG 二维码即可加入实时协作。

### 3. `timeline` 命令行工具（CLI）
```powershell
timeline                                   # 默认启动协作服务并自动打开本机浏览器
timeline list                              # 查看已登记的项目列表与草稿概况
timeline open 1                            # 启动服务并直接载入第 1 个项目（也支持名称或目录路径）
timeline md2png outline.md -o outline.png  # 将 Markdown 或项目目录一键转为高清大纲 PNG
timeline md2pdf outline.md -o outline.pdf  # 将 Markdown 或项目目录一键转为 A4 文字流 PDF
timeline help                              # 查看完整帮助
```
完整参数表、环境变量配置及二次开发扩展指南请参阅：**[timeline CLI 手册（docs/CLI.md）](docs/CLI.md)**。

### 工作空间与已知边界

- **数据目录与运行期文件**：Node `serve` 模式默认使用**程序仓库根目录**，离线 `file://` 模式推荐绑定同一程序根目录（亦支持绑定程序外任意目录存放用户数据，并可通过「设置 → 合并数据目录…」无损汇总到一处），严格仅读写 `settings.json`、`fonts/`、`projects.json`、`drafts/` 与 `knowledge/`（均已被 `.gitignore` 忽略，默认模板见 [settings.example.json](settings.example.json)）；若 `settings.json` 被手动改坏，应用将保留当前缓存/回退默认配置继续运行且不覆盖损坏原文件。
- **文件格式**：项目主体为文件夹内的 **`timeline.json` + `assets/`**（`version: 4`）。
- **草稿范围**：草稿保存结构与文字 JSON（及当前会话关联句柄），不重复缓存嵌入媒体二进制字节。
- **浏览器安全模型**：`file://` 下本地文件路径链接通过弹窗展示并提供一键复制，且不会静态加载 `manifest.webmanifest`（仅在局域网服务端模式下动态注入）。

---

## 架构与关键技术设计

### 离线打包与安全约束
- **单文件 IIFE 打包**：`src/` 采用严格模式 TypeScript（开启 `strict`、`noUncheckedIndexedAccess`、`verbatimModuleSyntax`、`allowImportingTsExtensions`、`erasableSyntaxOnly`，兼顾编译期安全与 Node 22.18+ / 24+ 原生直接运行 `.ts` 服务端与测试），由 [build.mjs](build.mjs) 经 `esbuild --format=iife` 打包为单一脚本 [dist/app.js](dist/app.js)。
- **无 `innerHTML` 安全 DOM**：UI 层统一经 `src/ui/dom.ts`（`h` / `svgEl` / `clear`）构建真实 DOM 与 SVG 节点，文本默认以 `TextNode` 写入，禁止 `innerHTML` / `outerHTML` / `insertAdjacentHTML`。

### 运行时依赖分工（6 个直接依赖 + 零依赖伴生服务端与 CLI）

| 依赖 | 职责与关键边界 |
|---|---|
| `immer` | 不可变内容更新、结构共享与字段级正反向补丁 |
| `valibot` | 项目 v4 与工作空间配置 v1 入口结构校验与中文错误映射 |
| `idb` | 草稿库、项目句柄缓存与素材引用句柄的 IndexedDB 读写及降级封装 |
| `marked` | 仅调用 `marked.lexer()` 做 Markdown 块级词法解析，隔离围栏代码块内 `#` |
| `diff` | 三方合并冲突面板的多行正文 `diffLines` 行级差异对比 |
| `nanoid` | 带业务前缀（`pg_` / `ax_` / `nd_` / `as_` / `cm_` / `kc_` / `kn_` / `ka_`）的唯一 ID 生成（`dr_` / `prj_` 由时间戳或路径规则生成） |

### 源码分层
- **`src/core/`**：零 DOM 依赖纯 TypeScript 核心层（v4 模型与显式栈树遍历、防原型污染 `hasOwn`/`setOwn`、纯 TS SHA-256 `utils/hash.ts`、Immer Store、多关键词搜索、五级粘贴解析、异形卡片 6 轴对齐 `layout/snap-guides.ts`、跨项目知识库 `knowledge/`、ISO/IEC 18004 QR 编码 `qr/qrcode.ts`、三方结构合并、Markdown 双向映射、设置（含分屏/多窗口屏幕上限策略）与 29 项快捷键校验）。
- **`src/platform/`**：浏览器与持久化适配层（文件夹读写 `fsio.ts`、项目列表 `project-registry.ts`、多数据目录检查与无损合并 `data-dir-merge.ts`、外部引用句柄缓存 `asset-handle-db.ts`、草稿/备份库 `draft-db.ts`、知识库磁盘/服务端双模适配 `knowledge-fs.ts`、工作空间启动缓存 `workspace-db.ts`、局域网同步客户端 `lan-client.ts`）。
- **`src/server/`**：无额外第三方服务端框架的 Node.js 局域网伴生服务端与 CLI 内核（依赖项目已安装的 `immer`/`valibot` 等核心依赖；`ws-server.ts` 本身仅用 `node:` 内置模块；含 `lan-server.ts`、`headless-export.ts`、`cli.ts`）。
- **`src/ui/`**：无框架原生 DOM 表现层——`shell/`（顶栏、页签栏、分屏视图 `split-view.ts`、多窗口协同 `multi-window.ts`、拖拽分隔条、弹窗/搜索）、`canvas/`（三视图布局、SVG 连接线、局部重绘、跨窗格拖拽 `dnd.ts`、画布平移与拉框多选 `pan-marquee.ts`、触屏手势）、`unfiled/`（画布下方 2D 游离节点工作区）、`panel/`（四态属性面板与 `FocusKeeper`）、`controller/`（事件与渲染协调）、`features/`（项目列表、知识库、媒体、草稿与合并、Markdown、打印与 PNG、设置/数据目录合并向导与帮助、局域网协作弹窗）。

---

## 开发、构建与测试

源码开发与测试环境要求 **Node.js 22.18+ / 24+**。

```bash
# 安装依赖
npm install

# 一键提交前门禁检查（typecheck + build + test:unit + 个人文件暂存拦截）
npm run check

# TypeScript 严格静态检查 / 打包构建
npm run typecheck
npm run build

# 启动局域网协作服务（后台不自动弹窗；自动弹窗请直接运行 timeline）
npm run serve

# 查看全部单元、E2E 与压力测试套件清单
node tests/run-all.ts --list

# 按改动范围最小化运行指定套件或节（避免默认全量运行）
node tests/run-all.ts --only=unit-core,e2e-canvas
node tests/run-all.ts --only=e2e-lan-collab

# 低频压力与性能基线测试（1500 步模糊测试 / 3000 层深树 / 2000 节点局部重绘）
npm run test:stress
```

更多规范与手册请参阅：
- CLI 命令行工具使用与扩展手册：[docs/CLI.md](docs/CLI.md)
- Agent 开发、Git 提交与测试规范：[AGENTS.md](AGENTS.md)
- 最小选测指南与源文件映射：[tests/TESTING.md](tests/TESTING.md)
