# 时间轴编辑工具

面向多时间轴图文故事板编排的**纯离线单页 Web 应用**：无需部署服务器，双击打开即可在浏览器本地长期使用。

---

## 核心功能

- **三视图与多主题画布**：支持**纵向树形**（曲线 / 圆角折线 / 直角折线 / 斜折线）、**横向上下交替串联**（圆角 / 直角折线）与 **60° 鱼骨图**三种视图；内置 **6 套节点配色主题**（经典柔和、莫兰迪雾灰、晴空海岸、山林草木、暖阳秋叶、明快活力）与单节点自定义标记色。
- **高效编排与快速导航**：支持多页面与多时间轴拖拽排序、节点树形拖拽与多选批量编辑、五级 `Ctrl+V` 智能粘贴（媒体文件 / 节点子树 / 网址与本地路径 / 缩进大纲 / 普通文本）、跨页全文搜索（`Ctrl+K`）、选中项居中聚焦（`Ctrl+F`）以及收藏时间轴快速跳转（`Alt+1` ~ `Alt+9`）。
- **媒体双模式与四类链接**：图片（含缩放灯箱）、视频、音频支持「嵌入项目 / 只存路径」双模式与缺失素材批量重关联；支持网页、项目内节点、时间轴、本地文件路径四类链接。
- **ZIP64 项目包、双态草稿与三方合并**：采用 ZIP64 流式读写与后台 Worker CRC-32 校验；内置 IndexedDB 常驻主动草稿、临时自动草稿与可选自动保存写回，支持绑定本地 `.zip` 句柄时的三方自动合并、4 类结构冲突逐项可视化裁决与写回前备份一键撤销。
- **Markdown 互通与打印 / PNG 导出**：支持单轴 / 单页 / 跨页 Markdown（`.md` / `.zip`）无损转义双向导入导出与范围外断链预检；支持三档范围 A4 打印 / 文字流 PDF 与 Canvas 2D 高清整图 PNG 导出。
- **全局工作空间与排版定制**：绑定应用根目录后持久化个人 `settings.json` 与 `fonts/`，支持默认偏好（自动保存、默认视图/连接线/主题）、28 项快捷键改绑、全局字体库（SHA-256 去重）以及「界面 / 标题 / 正文 / 时刻」四角色独立排版。

---

## 零部署使用与内置帮助

- **开箱即用**：使用最新版 **Chrome** 或 **Edge** 直接双击打开 [dist/index.html](dist/index.html) 即可在 `file://` 协议下离线运行。普通用户**无需安装 Node.js**，仅二次开发修改源码时才需要构建。
- **内置图文帮助与实时快捷键**：点击顶栏「**帮助**」或按 `Ctrl+H`，即可随时打开应用内 5 板块图文功能指南（界面布局、快速上手、草稿与合并、字体与排版、随自定义改绑实时同步的快捷键速查表）。

### 工作空间与已知边界

- **应用根目录配置**：绑定仓库根目录或 `dist/` 目录后，运行期生成的 `settings.json` 与 `fonts/` 存放于该目录（均已被 `.gitignore` 忽略，默认模板见 [settings.example.json](settings.example.json)）；若 `settings.json` 被手动改坏，应用将回退默认配置继续运行且绝不覆盖损坏原文件。
- **文件格式**：项目包为 **`version: 4`**（`.zip`），不向后兼容早期 v1–v3 格式。
- **草稿范围**：IndexedDB 草稿仅保存结构与文字 JSON，不缓存媒体二进制字节；嵌入媒体随 `.zip` 保存，路径媒体跨会话需重新关联。
- **浏览器安全模型**：`file://` 下本地文件路径链接通过弹窗展示并提供一键复制；不支持 File System Access API 的环境自动降级为文件选择框与浏览器下载。

---

## 架构与关键技术设计

### 离线打包与安全约束
- **单文件 IIFE 打包**：`src/` 采用严格模式 TypeScript（开启 `strict`、`noUncheckedIndexedAccess`、`verbatimModuleSyntax`、`allowImportingTsExtensions`、`erasableSyntaxOnly`，兼顾编译期安全与 Node 22.18+ / 24+ 原生直接运行 `.ts` 测试），由 [build.mjs](build.mjs) 经 `esbuild --format=iife` 将源码与第三方库打包为单一脚本 [dist/app.js](dist/app.js)，规避 `file://` 下 ES Module 的 CORS 拦截且运行时零外部 `fetch()`。
- **无 `innerHTML` 安全 DOM**：UI 层统一经 `src/ui/dom.ts`（`h` / `svgEl`）构建真实 DOM 与 SVG 节点，文本默认以 `TextNode` 写入，禁止 `innerHTML` / `outerHTML` / `insertAdjacentHTML`。

### 运行时依赖分工（7 个直接依赖）

| 依赖 | 职责与关键边界 |
|---|---|
| `immer` | 不可变内容更新、结构共享与字段级正反向补丁 |
| `@zip.js/zip.js` | ZIP64 流式写出（`level: 0`）、`BlobReader` 随机切片读取与 Worker CRC-32 校验（**必须显式开启 `checkSignature: true`**） |
| `valibot` | 项目 v4 与工作空间配置 v1 入口结构校验与中文错误映射 |
| `idb` | 草稿库与写回备份库的 Promise 化 IndexedDB 读写及降级封装 |
| `marked` | 仅调用 `marked.lexer()` 做 Markdown 块级词法解析，隔离围栏代码块内 `#` |
| `diff` | 三方合并冲突面板的多行正文 `diffLines` 行级差异对比 |
| `nanoid` | 带业务前缀（`pg_` / `ax_` / `nd_` / `as_` / `dr_` / `ft_`）的唯一 ID 生成 |

### 源码分层
- **`src/core/`**：零 DOM 依赖纯 TypeScript 核心层（v4 模型与显式栈防爆栈树遍历、防原型污染 `hasOwn`/`setOwn`、Immer Store、ZIP64、多关键词搜索、五级粘贴解析、三方结构合并、Markdown 双向映射、设置与 28 项快捷键校验）。
- **`src/platform/`**：浏览器与本地持久化层（File System Access API 句柄管理与降级读写 `fsio.ts`、IndexedDB 草稿/备份库 `draft-db.ts` 与工作空间启动缓存 `workspace-db.ts`）。
- **`src/ui/`**：无框架原生 DOM 表现层——`shell/`（顶栏菜单、标签栏、拖拽分隔条、弹窗/搜索）、`canvas/`（三视图布局、SVG 连接线、`nodeElMap` O(1) 单卡局部替换、拖拽与缩放）、`panel/`（四态属性面板与 `FocusKeeper` 选区/折叠祖先浮标保护）、`controller/`（事件与渲染协调）、`features/`（媒体、草稿与合并、Markdown、打印与 PNG、工作空间设置与帮助五大插件）。

### 三项关键机制
1. **内容与浏览状态解耦**：将 `ProjectContent`（`meta`、`assets`、`pages`、`nodes`）与 `ViewState`（`view`、`activePage`、`connector`、`collapsed`、`theme`、`favoriteAxes`）分离。切换视图、连接线、主题、收藏、页面或折叠状态只发瞬态通知，不递增修订号、不标脏、不污染撤销栈或引发三方合并假冲突；脏检查 `currentRev !== savedRev` 恒为 O(1)。
2. **增量补丁撤销栈与保存点永久保留**：面板连续输入按 `500ms` 窗口合并，执行 `markSaved()` 立即断开合并；当撤销栈超出 `UNDO_LIMIT = 100` 淘汰栈底时，若最旧记录起点恰为 `savedRev`，自动将栈底两条正反向补丁折叠合并而非丢弃起点，确保长编辑后一路撤销仍可精确回到干净保存点。
3. **Canvas 2D 两遍排版 PNG 导出**：在打印预览导出 PNG 时直接复用 `document.fonts` 已加载的 `FontFace` 与四角色排版，第一遍做中英文混排折行与绘制指令收集，第二遍在单边 `16000px` / 总像素 `6000 万` 上限内自动夹紧倍率绘制输出，避免将大体积自定义字体转 Base64 内嵌 SVG。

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

# 运行纯 Node 单元测试（unit-core / unit-zip / unit-markdown）
npm run test:unit

# 查看全部单元、E2E 与压力测试套件清单
node tests/run-all.ts --list

# 按改动范围最小化运行指定套件或节（避免默认全量运行）
node tests/run-all.ts --only=unit-core,e2e-canvas
node tests/run-all.ts --only=e2e-canvas --section=zoom

# 低频压力与性能基线测试（1500 步模糊测试 / 3000 层深树 / 2000 节点局部重绘）
npm run test:stress
```

更多开发红线与最小选测映射请参阅：
- Agent 开发与测试规范：[AGENTS.md](AGENTS.md)
- 最小选测指南与源文件映射：[tests/TESTING.md](tests/TESTING.md)
