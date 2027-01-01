# `timeline` 命令行工具（CLI）使用与扩展手册

> 入口脚本：[timeline.cmd](../timeline.cmd)（转发至 [src/server/cli.ts](../src/server/cli.ts)）
> 运行环境要求：**Node.js 22.18+ / 24+**（无额外第三方 CLI/服务端框架，源码运行前须先执行 `npm install` 安装项目依赖）

---

## 1. 快速上手与配置全局调用

### 1.1 直接使用（无需配置环境变量）
在仓库根目录下：
- **双击 `timeline.cmd`**，或在终端直接输入 `timeline`（不带任何子命令）：
  默认启动本地局域网协作服务，并在系统默认浏览器中自动打开 **`http://127.0.0.1:3210/`**（本机回环免口令直连，自动连接程序根目录配置与项目列表）。

### 1.2 配置系统 `PATH`（在电脑任意文件夹直接敲 `timeline`）
如果你希望在任意目录的 PowerShell / CMD 中直接运行 `timeline`：
1. 复制本仓库的完整绝对路径（例如 `D:\qgxx_workspace\timeline-editor`）；
2. 打开 Windows「编辑系统环境变量」→「环境变量」→ 用户变量 `Path` →「新建」→ 粘贴上述路径并保存；
3. 重开终端，输入 `timeline --version` 即可验证生效。

---

## 2. 子命令全览

| 命令 | 说明 | 默认是否自动开浏览器 |
|---|---|---|
| `timeline` | 无参快捷入口，等价于 `timeline serve --open` | 是 |
| `timeline serve [选项]` | 启动局域网协作服务并打印终端二维码与 8 位口令 | 否（加 `--open` 自动打开） |
| `timeline open <目标> [选项]` | 启动服务并直接预载指定项目文件夹 | 是（加 `--no-open` 关闭） |
| `timeline list [--json]` | 列出 `projects.json` 已登记的所有项目与草稿概况 | 否 |
| `timeline md2png <输入> [选项]` | 将 Markdown 文件/目录或项目文件夹转为高清大纲 PNG | 否 |
| `timeline md2pdf <输入> [选项]` | 将 Markdown 文件/目录或项目文件夹转为 A4 文字流 PDF | 否 |
| `timeline help` / `-h` / `--help` | 打印中文命令帮助与示例（输入未知子命令时报错、自动打印一次帮助并以退出码 `2` 退出） | 否 |
| `timeline version` / `-v` / `--version` | 打印当前版本号 | 否 |

---

## 3. 各子命令详解与示例

### 3.1 `timeline` / `timeline serve`
启动 Node.js HTTP + WebSocket 局域网协作伴生服务端（无需额外服务端框架）：
- 自动过滤 Clash / Mihomo / Sing-box（`198.18.x.x`）、WSL、Hyper-V、Docker、VMware 等虚拟网卡，优先选用真实 Wi-Fi `192.168.x.x` 地址生成标准 ISO 4 静区终端二维码；
- 本机访问 `http://127.0.0.1:<port>/` 免口令自动种 Cookie，无需重复绑定根目录；
- 手机 / 平板连接同一 Wi-Fi 或热点后扫码（或手输终端显示的 8 位口令）即可实时协同编辑。

**可用参数**：
- `--port=<端口>` / `--port <端口>`：指定监听端口（默认 `3210`）
- `--host=<地址>` / `--host <地址>`：指定监听地址（默认 `0.0.0.0`）
- `--root=<目录>`：临时覆盖应用数据目录（默认程序所在根目录；若离线静态页曾将配置/项目列表存于外部目录，可在应用内「设置 → 合并数据目录…」一键汇总至程序根目录）
- `--open` / `--no-open`：控制启动后是否自动在默认浏览器中打开本机页面
- `--strict-local-token`：安全加固选项，强制本机回环也必须携带口令

```powershell
# 一键启动并打开本机浏览器
timeline

# 在 8080 端口启动服务但不自动弹窗
timeline serve --port=8080 --no-open
```

### 3.2 `timeline open <目标>`
直接载入指定项目文件夹并打开浏览器，`<目标>` 支持三种写法（按优先级自动识别）：
1. **磁盘路径**：包含 `timeline.json` 的文件夹路径（相对当前目录或绝对路径，也可直接传 `timeline.json` 路径）；
2. **列表序号**：先用 `timeline list` 查看编号，再直接敲 `timeline open 1`；
3. **项目名称**：按 `projects.json` 中的项目标题或文件夹名进行精确或模糊匹配（不区分大小写）。

```powershell
timeline open 1
timeline open "近代史"
timeline open "D:\MyTimelines\产品路线图" --port=3211
```

### 3.3 `timeline list`
查看 `<程序根目录>/projects.json` 登记的全部项目卡片与 `<程序根目录>/drafts/` 草稿数量，同时实时校验磁盘上的 `timeline.json` 是否仍存在（标注 `✓` 或 `缺失`）。

```powershell
# 人类可读表格
timeline list

# 机器可读 JSON（方便脚本管道二次处理）
timeline list --json
```

### 3.4 `timeline md2png <输入>` 与 `timeline md2pdf <输入>`
调用本机已安装的 Chrome 或 Edge 无头模式（零 Puppeteer 依赖），复用前端完整的 Canvas 2D 两遍排版与打印大纲引擎，将内容一键转为高清图片或带真实可选中文字流的 A4 PDF。

**支持的输入类型**：
- 单个 `.md` 文件（若同级存在 `assets/` 文件夹，会自动匹配并嵌入图片）；
- 含多个 `.md` 与 `assets/` 的 Markdown 文件夹（与「Markdown 导出」格式完全互通）；
- 已保存的时间轴项目文件夹（含 `timeline.json` 与 `assets/`）。

**可用参数**：
- `-o, --out, --output <路径>`：指定输出文件路径（默认输出到输入文件同级目录的 `<标题>.png` 或 `<标题>.pdf`）
- `--scale=<倍率>`（仅 `md2png`）：清晰度倍率，默认 `2`（超大图会自动受单边 `16000px` / 总像素 `6000 万` 安全保护）
- `--page=<页码>`：当项目包含多个页面时指定导出第几页（从 `1` 开始，默认 `1`）

```powershell
# 将 Markdown 大纲导出为 2 倍高清 PNG
timeline md2png .\story.md -o .\story.png --scale=2

# 将整个项目文件夹第 2 页导出为 A4 文字流 PDF
timeline md2pdf "D:\MyTimelines\季度规划" --page=2 -o .\q2.pdf
```

---

## 4. 环境变量与常见问题排查

| 环境变量 | 作用 |
|---|---|
| `PATH` | 将本仓库根目录加入 `PATH` 后可在任意终端目录直接调用 `timeline` |
| `CHROME_PATH` | 手动指定用于 `md2png` / `md2pdf` 与 E2E 测试的 Chrome / Edge 可执行文件路径 |
| `TL_CHROME_SINGLE_PROCESS` | 设为 `1` 时以单进程模式启动无头 Chrome（受限账户排查管道错误用） |

1. **提示「找不到本机 Chrome 或 Edge 浏览器」**：
   设置环境变量 `CHROME_PATH` 指向浏览器可执行文件（例如 `C:\Program Files\Google\Chrome\Application\chrome.exe`），再重跑 `md2png` / `md2pdf`。
2. **端口 `3210` 已被占用**：
   换一个端口即可：`timeline serve --port=3220 --open`。
3. **手机扫码打不开页面**：
   - 确认电脑与手机处于同一 Wi-Fi 或同一手机热点；
   - 首次运行时请允许 Windows 防火墙放行 `Node.js` 在**专用网络**的入站通信；
   - 如果电脑有多个网卡，点击桌面端顶栏「协作」按钮可手动切换任意局域网 IP 实时刷新二维码。

---

## 5. 架构说明与后续 CLI 扩展指南

CLI 代码采用极简零外部依赖设计，方便后续持续加新命令：
- **[timeline.cmd](../timeline.cmd)**：Windows 入口批处理，仅做 `%*` 参数透明转发；
- **[src/server/cli.ts](../src/server/cli.ts)**：
  - `parseCliArgs(argv, defaultRoot)`：纯函数参数解析器（可直接写单元测试，无副作用）；
  - `resolveProjectTarget(target, rootDir, cwd)`：项目路径 / 序号 / 名称解析器；
  - `main()`：按 `parsed.command` 分发至具体处理函数。
- **[src/server/headless-export.ts](../src/server/headless-export.ts)**：无头 Chrome/Edge CDP 导出内核（负责 `md2png` / `md2pdf`，未来扩充 `export-md`、`export-all-pages`、`batch-render` 时可直接复用 `openHeadlessPage` 与 `prepareSessionWithInput`）。

### 新增一个子命令的标准步骤（例如新增 `timeline doctor`）
1. 在 [src/server/cli.ts](../src/server/cli.ts) 的 `ParsedCliInvocation['command']` 联合类型与 `knownCommands` 集合中加入 `'doctor'`；
2. 若需要专属开关参数，在 `parseCliArgs` 的 `for` 循环中解析；
3. 编写独立函数 `runDoctorCommand(...)` 并在 `main()` 中分支调用；
4. 更新 `printHelp()` 与本手册 [docs/CLI.md](CLI.md)，并在 [tests/unit/unit-qr-ws.test.ts](../tests/unit/unit-qr-ws.test.ts) 中补充 `parseCliArgs` 单元测试；
5. 运行 `npm run check` 验证通过后按 `AGENTS.md` 规范提交。
