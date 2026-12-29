# 时间轴编辑工具 (v2.0)

面向多时间轴图文故事板编排的**离线优先单页 Web 应用**，并可选通过零外部依赖 Node.js 伴生服务端提供**局域网扫码实时远程协作**。平时双击即可在浏览器本地离线长期使用，需要多设备协同时一键开启局域网服务。

---

## 核心功能

- **三视图与多主题画布**：支持**纵向树形**（曲线 / 圆角折线 / 直角折线 / 斜折线）、**横向上下交替串联**（圆角 / 直角折线）与 **60° 鱼骨图**三种视图；内置 **6 套节点配色主题**（经典柔和、莫兰迪雾灰、晴空海岸、山林草木、暖阳秋叶、明快活力）与单节点自定义标记色。
- **高效编排与快速导航**：支持多页面与多时间轴拖拽排序、节点树形拖拽与多选批量编辑、五级 `Ctrl+V` 智能粘贴（媒体文件 / 节点子树 / 网址与本地路径 / 缩进大纲 / 普通文本）、跨页全文搜索（`Ctrl+K`）、选中项居中聚焦（`Ctrl+F`）以及收藏时间轴快速跳转（`Alt+1` ~ `Alt+9`）。
- **画布下方三作用域 2D 游离节点工作区**：提供可拖拽调节高度与收起的 `#unfiled-workbench`，支持**当前页独占**、**项目全局**与**跨项目灵感 / 知识库**（`<appRoot>/knowledge/`，多分类 2D 画板）三种作用域；支持主动新建游离节点、异形卡片 6 轴智能对齐指引（`Alt` 临时禁用吸附）、自动整理、双向拖拽以及与主项目的跨库图文克隆。
- **文件夹项目存储、项目列表与四档素材策略**：彻底移除旧 `.zip` 格式，改用可自由散落在磁盘任意位置的 `<项目文件夹>/timeline.json` + `assets/` 结构；应用根目录维护 `projects.json` 项目列表弹窗实现一键秒切。媒体导入支持四档策略：**智能阈值**（默认 `< 50 MB` 自动复制到 `assets/`、`>= 50 MB` 自动引用原文件）、**每次询问（可记住选择）**、**始终复制**与**始终引用**（持久缓存 `FileSystemFileHandle`）。
- **双态草稿、三方合并与写回备份**：草稿自动落盘至 `<appRoot>/drafts/`（未绑定根目录时回退 IndexedDB），支持绑定项目目录时的自动保存、三方自动合并、4 类结构冲突逐项可视化裁决与写回前备份一键撤销。
- **移动端 / 平板完整编辑与触屏手势**：支持触屏长按（`280ms`）拖拽排序、双指捏合缩放、卡片 `⋯` 快捷操作按钮与响应式底部切换 Dock（`[画布] [游离区] [属性]`）。
- **Node.js 局域网扫码远程协作（v2.0）**：运行 `npm run serve` 启动零外部依赖伴生服务端（HTTP + RFC 6455 WebSocket），默认空白项目启动并打印终端/应用内 SVG 二维码；手机/平板连接同一 Wi-Fi 或热点扫码即可完整编辑（新建/打开/保存宿主机项目文件夹、上传媒体、HTTP `Range 206` 流式音视频播放），并发修改自动三方合并，各设备 `ViewState`（纵/横/鱼骨视图、缩放、折叠、选中项）严格独立。
- **Markdown 互通与打印 / PNG 导出**：支持单轴 / 单页 / 跨页 Markdown 无损转义双向导入导出与范围外断链预检；支持三档范围 A4 打印 / 文字流 PDF 与 Canvas 2D 高清整图 PNG 导出。
- **全局工作空间与排版定制**：绑定应用根目录后持久化个人 `settings.json` 与 `fonts/`，支持默认偏好（自动保存、素材策略、默认视图/连接线/主题）、28 项快捷键改绑、全局字体库（SHA-256 去重）以及「界面 / 标题 / 正文 / 时刻」四角色独立排版。

---

## 两种使用方式

### 1. 纯离线单机使用（默认）
- 使用最新版 **Chrome** 或 **Edge** 直接双击打开 [dist/index.html](dist/index.html) 即可在 `file://` 协议下离线运行，零外部网络请求。普通用户**无需安装 Node.js**。
- 点击顶栏「**帮助**」或按 `Ctrl+H`，即可随时打开应用内 5 板块图文功能指南与随自定义改绑实时同步的快捷键速查表。

### 2. 局域网多设备协作使用（`v2.0`）
确保电脑与手机/平板连接同一个 Wi-Fi 或热点，在仓库目录执行（要求 **Node.js 22.18+ / 24+**）：
```bash
npm run serve
```
- 终端会输出带随机安全口令的局域网访问链接与字符二维码；
- 电脑端打开后，也可随时点击顶栏「**协作**」按钮查看高清 SVG 二维码与在线设备数；
- 手机/平板扫码即可加入实时协作，并可新建、打开或保存电脑磁盘上的项目文件夹。

### 工作空间与已知边界

- **应用根目录运行期文件**：绑定仓库根目录或 `dist/` 目录后，运行期生成的 `settings.json`、`fonts/`、`projects.json`、`drafts/` 与 `knowledge/` 存放于该目录（均已被 `.gitignore` 忽略，配置默认模板见 [settings.example.json](settings.example.json)）；若 `settings.json` 被手动改坏，应用将回退默认配置继续运行且绝不覆盖损坏原文件。
- **文件格式**：项目主体为文件夹内的 **`timeline.json` + `assets/`**（`version: 4`）。
- **草稿范围**：草稿保存结构与文字 JSON（及当前会话关联句柄），不重复缓存嵌入媒体二进制字节。
- **浏览器安全模型**：`file://` 下本地文件路径链接通过弹窗展示并提供一键复制，且不会静态加载 `manifest.webmanifest`（仅在局域网服务端模式下动态注入）。

---

## 架构与关键技术设计

### 离线打包与安全约束
- **单文件 IIFE 打包**：`src/` 采用严格模式 TypeScript（开启 `strict`、`noUncheckedIndexedAccess`、`verbatimModuleSyntax`、`allowImportingTsExtensions`、`erasableSyntaxOnly`，兼顾编译期安全与 Node 22.18+ / 24+ 原生直接运行 `.ts` 服务端与测试），由 [build.mjs](build.mjs) 经 `esbuild --format=iife` 打包为单一脚本 [dist/app.js](dist/app.js)。
- **无 `innerHTML` 安全 DOM**：UI 层统一经 `src/ui/dom.ts`（`h` / `svgEl` / `clear`）构建真实 DOM 与 SVG 节点，文本默认以 `TextNode` 写入，禁止 `innerHTML` / `outerHTML` / `insertAdjacentHTML`。

### 运行时依赖分工（6 个直接依赖 + 零依赖伴生服务端）

| 依赖 | 职责与关键边界 |
|---|---|
| `immer` | 不可变内容更新、结构共享与字段级正反向补丁 |
| `valibot` | 项目 v4 与工作空间配置 v1 入口结构校验与中文错误映射 |
| `idb` | 草稿库、项目句柄缓存与素材引用句柄的 IndexedDB 读写及降级封装 |
| `marked` | 仅调用 `marked.lexer()` 做 Markdown 块级词法解析，隔离围栏代码块内 `#` |
| `diff` | 三方合并冲突面板的多行正文 `diffLines` 行级差异对比 |
| `nanoid` | 带业务前缀（`pg_` / `ax_` / `nd_` / `as_` / `dr_` / `ft_`）的唯一 ID 生成 |

### 源码分层
- **`src/core/`**：零 DOM 依赖纯 TypeScript 核心层（v4 模型与显式栈树遍历、防原型污染 `hasOwn`/`setOwn`、Immer Store、多关键词搜索、五级粘贴解析、异形卡片 6 轴对齐 `layout/snap-guides.ts`、跨项目知识库 `knowledge/`、零依赖 QR 编码 `qr/qrcode.ts`、三方结构合并、Markdown 双向映射、设置与 28 项快捷键校验）。
- **`src/platform/`**：浏览器与持久化适配层（文件夹读写 `fsio.ts`、项目列表 `project-registry.ts`、外部引用句柄缓存 `asset-handle-db.ts`、草稿/备份库 `draft-db.ts`、知识库磁盘适配 `knowledge-fs.ts`、工作空间启动缓存 `workspace-db.ts`、局域网同步客户端 `lan-client.ts`）。
- **`src/server/`**：零外部依赖 Node.js 局域网协作伴生服务端（`ws-server.ts` RFC 6455 实现、`lan-server.ts` HTTP/WS/Token 鉴权/Range 206 流式媒体/并发三方合并、`cli.ts` 启动入口）。
- **`src/ui/`**：无框架原生 DOM 表现层——`shell/`（顶栏、标签栏、拖拽分隔条、弹窗/搜索）、`canvas/`（三视图布局、SVG 连接线、局部重绘、触屏长按拖拽与双指捏合缩放）、`unfiled/`（画布下方 2D 游离节点工作区）、`panel/`（四态属性面板与 `FocusKeeper`）、`controller/`（事件与渲染协调）、`features/`（项目列表、知识库、媒体、草稿与合并、Markdown、打印与 PNG、设置与帮助、局域网协作弹窗）。

### 关键机制
1. **内容与浏览状态解耦**：`ProjectContent`（`meta`、`assets`、`pages`、`nodes`、`globalUnfiled`、`globalUnfiledPos`）与 `ViewState`（`view`、`activePage`、`connector`、`collapsed`、`theme`、`favoriteAxes`）严格分离。单机模式下切视图不标脏、不进撤销栈；局域网协作模式下多端仅同步权威 `ProjectContent`，各设备 `ViewState` 独立互不干扰。
2. **增量补丁撤销栈与保存点永久保留**：面板连续输入按 `500ms` 窗口合并，执行 `markSaved()` 立即断开合并；撤销栈超出 `UNDO_LIMIT = 100` 淘汰栈底时，若最旧记录起点恰为 `savedRev`，自动将栈底两条补丁折叠合并而非丢弃起点。
3. **后台标签不卡顿的微任务协作同步与并发合并**：前端 `lan-client.ts` 使用 `queueMicrotask` 聚合同一事件循环内的连续变更并即时推送（规避后台标签 `setTimeout` 节流）；服务端维护最近 30 个版本的快照字典，并发写入自动调用 `mergeProjects` 三方合并。

---

## 开发、构建与测试

源码开发与测试环境要求 **Node.js 22.18+ / 24+**。

```bash
# 安装依赖
npm install

# TypeScript 严格静态检查
npm run typecheck

# 打包构建产物到 dist/
npm run build

# 启动局域网远程协作服务端
npm run serve

# 运行纯 Node 单元测试（unit-core / unit-markdown）
npm run test:unit

# 查看全部单元、E2E 与压力测试套件清单
node tests/run-all.ts --list

# 按改动范围最小化运行指定套件或节（避免默认全量运行）
node tests/run-all.ts --only=unit-core,e2e-canvas
node tests/run-all.ts --only=e2e-lan-collab

# 低频压力与性能基线测试（1500 步模糊测试 / 3000 层深树 / 2000 节点局部重绘）
npm run test:stress
```

更多开发红线与最小选测映射请参阅：
- Agent 开发与测试规范：[AGENTS.md](AGENTS.md)
- 最小选测指南与源文件映射：[tests/TESTING.md](tests/TESTING.md)
