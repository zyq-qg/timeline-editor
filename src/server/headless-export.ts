import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  PROJECT_FILE_NAME,
  inspectMarkdownFolderEntries,
  prepareMarkdownImport,
  safeFileName,
  toProjectFromMarkdownImport,
  type MarkdownFileEntry,
  type Project,
} from '../core/index.ts';
import { startLanServer } from './lan-server.ts';

const CHROME_CANDIDATES: readonly string[] = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter((p): p is string => typeof p === 'string' && p.length > 0);

export function findChromeExecutable(): string {
  const found = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
  if (!found) {
    throw new Error('找不到本机 Chrome 或 Edge 浏览器，请设置环境变量 CHROME_PATH 指向浏览器可执行文件');
  }
  return found;
}

interface LoadedExportInput {
  mode: 'project-dir' | 'markdown';
  title: string;
  projectDir?: string;
  project?: Project;
  assets?: Map<string, { bytes: Uint8Array; mime: string; name: string }>;
  warnings: string[];
}

function walkDirEntries(baseDir: string, relPrefix = ''): MarkdownFileEntry[] {
  const out: MarkdownFileEntry[] = [];
  const entries = fs.readdirSync(baseDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(baseDir, entry.name);
    const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      out.push(...walkDirEntries(full, rel));
    } else if (entry.isFile()) {
      out.push({ name: rel, bytes: new Uint8Array(fs.readFileSync(full)) });
    }
  }
  return out;
}

function loadExportInput(inputPath: string): LoadedExportInput {
  const resolved = path.resolve(inputPath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`找不到输入文件或目录：${resolved}`);
  }
  const stat = fs.statSync(resolved);

  // 1. 含 timeline.json 的项目文件夹
  if (stat.isDirectory() && fs.existsSync(path.join(resolved, PROJECT_FILE_NAME))) {
    const raw = JSON.parse(fs.readFileSync(path.join(resolved, PROJECT_FILE_NAME), 'utf8')) as {
      meta?: { title?: string };
    };
    return {
      mode: 'project-dir',
      title: raw.meta?.title || path.basename(resolved),
      projectDir: resolved,
      warnings: [],
    };
  }

  // 2. 单个 .md 文件（同时探测其同级 assets/ 目录以便加载配图）
  if (stat.isFile()) {
    const fileName = path.basename(resolved);
    const entries: MarkdownFileEntry[] = [
      { name: fileName, bytes: new Uint8Array(fs.readFileSync(resolved)) },
    ];
    const siblingAssets = path.join(path.dirname(resolved), 'assets');
    if (fs.existsSync(siblingAssets) && fs.statSync(siblingAssets).isDirectory()) {
      entries.push(...walkDirEntries(siblingAssets, 'assets'));
    }
    const source = inspectMarkdownFolderEntries(entries);
    const prepared = prepareMarkdownImport(source, { mediaStrategy: 'embed' });
    const title = fileName.replace(/\.md$/i, '');
    const project = toProjectFromMarkdownImport(prepared, title);
    return {
      mode: 'markdown',
      title,
      project,
      assets: prepared.embeddedAssets,
      warnings: prepared.warnings,
    };
  }

  // 3. Markdown 文件夹
  const entries = walkDirEntries(resolved);
  const source = inspectMarkdownFolderEntries(entries);
  const prepared = prepareMarkdownImport(source, { mediaStrategy: 'embed' });
  const title = prepared.title || path.basename(resolved);
  const project = toProjectFromMarkdownImport(prepared, title);
  return {
    mode: 'markdown',
    title,
    project,
    assets: prepared.embeddedAssets,
    warnings: prepared.warnings,
  };
}

interface MiniCdpSession {
  call<T = Record<string, unknown>>(method: string, params?: Record<string, unknown>): Promise<T>;
  evaluate<T = unknown>(expression: string): Promise<T>;
  close(): Promise<void>;
}

export async function openHeadlessPage(url: string): Promise<MiniCdpSession> {
  const chromePath = findChromeExecutable();
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-cli-chrome-'));
  const args = [
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-gpu',
    '--hide-scrollbars',
    '--window-size=1440,900',
    '--disable-extensions',
    '--disable-background-networking',
  ];
  if (process.env.TL_CHROME_SINGLE_PROCESS === '1') {
    args.push('--no-sandbox', '--no-zygote', '--single-process');
  }
  args.push('about:blank');

  const proc = spawn(chromePath, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  let ws: WebSocket | null = null;
  let closed = false;
  const exitPromise: Promise<void> = new Promise<void>((resolve) => {
    proc.once('exit', () => resolve());
    proc.once('error', () => resolve());
  });

  const pending = new Map<
    number,
    { resolve: (v: unknown) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> }
  >();

  function rejectAllPending(err: Error): void {
    for (const [, slot] of pending) {
      clearTimeout(slot.timer);
      slot.reject(err);
    }
    pending.clear();
  }

  async function cleanupResources(): Promise<void> {
    if (closed) return;
    closed = true;
    rejectAllPending(new Error('无头浏览器连接已关闭'));
    try {
      ws?.close();
    } catch {
      /* 忽略 */
    }
    try {
      if (proc.exitCode === null && !proc.killed) {
        proc.kill();
      }
    } catch {
      /* 忽略 */
    }
    await Promise.race([exitPromise, new Promise<void>((r) => setTimeout(r, 800))]);
    for (let i = 0; i < 3; i++) {
      try {
        fs.rmSync(profile, { recursive: true, force: true });
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 100));
      }
    }
  }

  try {
    const wsUrl = await new Promise<string>((resolve, reject) => {
      let stderr = '';
      const timer = setTimeout(() => {
        reject(new Error(`启动无头浏览器超时：\n${stderr}`));
      }, 12000);
      proc.once('error', (err) => {
        clearTimeout(timer);
        reject(new Error(`无法启动无头浏览器：${err.message}`));
      });
      proc.stderr?.on('data', (chunk: Buffer) => {
        stderr += chunk.toString('utf8');
        const m = /DevTools listening on (ws:\/\/[^\s]+)/.exec(stderr);
        if (m?.[1]) {
          clearTimeout(timer);
          resolve(m[1]);
        }
      });
      proc.once('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`无头浏览器异常退出（code=${String(code)}）：\n${stderr}`));
      });
    });

    const socket = new WebSocket(wsUrl);
    ws = socket;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('连接 Chrome DevTools WebSocket 超时')), 10000);
      socket.addEventListener(
        'open',
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true }
      );
      socket.addEventListener(
        'error',
        () => {
          clearTimeout(timer);
          reject(new Error('无法连接 Chrome DevTools WebSocket'));
        },
        { once: true }
      );
    });

    let nextId = 1;

    socket.addEventListener('message', (ev) => {
      let msg: { id?: number; result?: unknown; error?: { message?: string } };
      try {
        msg = JSON.parse(String(ev.data)) as typeof msg;
      } catch {
        return;
      }
      if (typeof msg.id === 'number') {
        const slot = pending.get(msg.id);
        if (!slot) return;
        pending.delete(msg.id);
        clearTimeout(slot.timer);
        if (msg.error) slot.reject(new Error(msg.error.message || 'CDP 调用失败'));
        else slot.resolve(msg.result);
      }
    });
    socket.addEventListener('close', () => {
      rejectAllPending(new Error('Chrome DevTools WebSocket 已断开'));
    });
    socket.addEventListener('error', () => {
      rejectAllPending(new Error('Chrome DevTools WebSocket 发生错误'));
    });

    function send<T = Record<string, unknown>>(
      method: string,
      params?: Record<string, unknown>,
      sessionId?: string,
      timeoutMs = 30000
    ): Promise<T> {
      const id = nextId++;
      return new Promise<T>((resolve, reject) => {
        if (socket.readyState !== WebSocket.OPEN) {
          reject(new Error('Chrome DevTools WebSocket 未连接'));
          return;
        }
        const timer = setTimeout(() => {
          if (pending.delete(id)) {
            reject(new Error(`CDP 调用超时（${method}）`));
          }
        }, timeoutMs);
        pending.set(id, { resolve: resolve as (v: unknown) => void, reject, timer });
        try {
          socket.send(JSON.stringify({ id, method, params, sessionId }));
        } catch (err) {
          pending.delete(id);
          clearTimeout(timer);
          reject(err instanceof Error ? err : new Error(String(err)));
        }
      });
    }

    const { targetId } = await send<{ targetId: string }>('Target.createTarget', { url });
    const { sessionId } = await send<{ sessionId: string }>('Target.attachToTarget', {
      targetId,
      flatten: true,
    });

    await send('Page.enable', {}, sessionId);
    await send('Runtime.enable', {}, sessionId);

    async function call<T = Record<string, unknown>>(
      method: string,
      params?: Record<string, unknown>
    ): Promise<T> {
      return send<T>(method, params, sessionId);
    }

    async function evaluate<T = unknown>(expression: string): Promise<T> {
      const res = await call<{
        result?: { value?: T };
        exceptionDetails?: { text?: string; exception?: { description?: string } };
      }>('Runtime.evaluate', {
        expression: `(async () => { ${expression} })()`,
        awaitPromise: true,
        returnByValue: true,
      });
      if (res.exceptionDetails) {
        throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text || '页面执行失败');
      }
      return res.result?.value as T;
    }

    // 等待应用挂载并就绪
    for (let i = 0; i < 100; i++) {
      const ready = await evaluate<boolean>('return Boolean(window.TL && TL.readyPromise);').catch(() => false);
      if (ready) break;
      await new Promise((r) => setTimeout(r, 80));
    }
    await evaluate('await TL.readyPromise; return true;');

    return { call, evaluate, close: cleanupResources };
  } catch (err) {
    await cleanupResources();
    throw err;
  }
}

export async function prepareSessionWithInput(
  input: LoadedExportInput,
  rootDir: string,
  pageIndex?: number
): Promise<{
  page: MiniCdpSession;
  cleanup: () => Promise<void>;
  targetPageId: string;
}> {
  const server = await startLanServer({
    rootDir,
    port: 0,
    host: '127.0.0.1',
    initialProjectPath: input.mode === 'project-dir' ? input.projectDir : undefined,
  });

  let page: MiniCdpSession | null = null;
  try {
    page = await openHeadlessPage(`http://127.0.0.1:${server.port}/`);

    if (input.mode === 'markdown' && input.project) {
      if (input.assets && input.assets.size > 0) {
        for (const [aid, payload] of input.assets.entries()) {
          const q = new URLSearchParams({
            scope: 'project',
            id: aid,
            name: payload.name,
            mime: payload.mime,
          });
          const upRes = await fetch(`http://127.0.0.1:${server.port}/api/assets?${q.toString()}`, {
            method: 'POST',
            headers: { 'content-type': payload.mime || 'application/octet-stream' },
            body: new Uint8Array(payload.bytes),
          });
          if (!upRes.ok) {
            throw new Error(`无头导出上传素材「${payload.name}」失败（HTTP ${upRes.status}）`);
          }
        }
      }
      await page.evaluate(`
        TL.store.load(${JSON.stringify(input.project)}, { unsaved: false });
        TL.actions.refresh();
        return true;
      `);
    }

    const targetPageId = await page.evaluate<string>(`
      const pages = TL.store.project.pages;
      const requested = ${Math.max(1, pageIndex ?? 1)};
      if (requested > pages.length) {
        throw new Error('页码超出范围：请求第 ' + requested + ' 页，但项目共 ' + pages.length + ' 页');
      }
      const chosen = pages[requested - 1];
      if (chosen) TL.store.setActivePage(chosen.id);
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      return chosen ? chosen.id : '';
    `);

    const activePage = page;
    return {
      page: activePage,
      targetPageId,
      cleanup: async () => {
        await activePage.close();
        await server.close();
      },
    };
  } catch (err) {
    await page?.close();
    await server.close();
    throw err;
  }
}

export async function exportInputToPng(opts: {
  inputPath: string;
  outputPath?: string;
  scale?: number;
  page?: number;
  rootDir: string;
}): Promise<{ outputPath: string; width: number; height: number; warnings: string[] }> {
  const input = loadExportInput(opts.inputPath);
  const scale = typeof opts.scale === 'number' && Number.isFinite(opts.scale) ? opts.scale : 2;
  const inputDir = path.dirname(path.resolve(opts.inputPath));
  const defaultOut = path.join(inputDir, `${safeFileName(input.title)}.png`);
  const resolvedOut = path.resolve(opts.outputPath || defaultOut);
  if (!opts.outputPath) {
    const rel = path.relative(inputDir, resolvedOut);
    if (rel.startsWith('..') || path.isAbsolute(rel)) {
      throw new Error('默认输出路径越界，请使用 -o 显式指定输出路径');
    }
  }

  const { page, targetPageId, cleanup } = await prepareSessionWithInput(
    input,
    opts.rootDir,
    opts.page
  );

  try {
    const res = await page.evaluate<{ base64: string; width: number; height: number }>(`
      const result = await TL.png.exportOutlineToPng({
        store: TL.store,
        assets: TL.assets,
        scope: { mode: 'page', pageId: ${JSON.stringify(targetPageId)} },
        getTypography: () => TL.workspace.getSettings().typography.roles,
        getFontFamilyForRole: (role) => TL.fonts.getFontFamilyForRole(role),
        scale: ${scale},
      });
      let binary = '';
      const bytes = result.bytes;
      for (let i = 0; i < bytes.length; i += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      }
      return { base64: btoa(binary), width: result.width, height: result.height };
    `);

    fs.mkdirSync(path.dirname(resolvedOut), { recursive: true });
    fs.writeFileSync(resolvedOut, Buffer.from(res.base64, 'base64'));
    return {
      outputPath: resolvedOut,
      width: res.width,
      height: res.height,
      warnings: input.warnings,
    };
  } finally {
    await cleanup();
  }
}

export async function exportInputToPdf(opts: {
  inputPath: string;
  outputPath?: string;
  page?: number;
  rootDir: string;
}): Promise<{ outputPath: string; bytes: number; warnings: string[] }> {
  const input = loadExportInput(opts.inputPath);
  const inputDir = path.dirname(path.resolve(opts.inputPath));
  const defaultOut = path.join(inputDir, `${safeFileName(input.title)}.pdf`);
  const resolvedOut = path.resolve(opts.outputPath || defaultOut);
  if (!opts.outputPath) {
    const rel = path.relative(inputDir, resolvedOut);
    if (rel.startsWith('..') || path.isAbsolute(rel)) {
      throw new Error('默认输出路径越界，请使用 -o 显式指定输出路径');
    }
  }

  const { page, targetPageId, cleanup } = await prepareSessionWithInput(
    input,
    opts.rootDir,
    opts.page
  );

  try {
    await page.evaluate(`
      TL.print.show({ mode: 'page', pageId: ${JSON.stringify(targetPageId)} });
      const imgs = Array.from(document.querySelectorAll('#print-root img'));
      await Promise.all(imgs.map((img) => {
        if (img.complete) return Promise.resolve();
        return new Promise((r) => {
          img.addEventListener('load', r, { once: true });
          img.addEventListener('error', r, { once: true });
          setTimeout(r, 3000);
        });
      }));
      return true;
    `);
    await page.call('Emulation.setEmulatedMedia', { media: 'print' });
    const pdf = await page.call<{ data: string }>('Page.printToPDF', {
      printBackground: true,
      preferCSSPageSize: true,
    });
    const buf = Buffer.from(pdf.data, 'base64');
    fs.mkdirSync(path.dirname(resolvedOut), { recursive: true });
    fs.writeFileSync(resolvedOut, buf);
    return {
      outputPath: resolvedOut,
      bytes: buf.length,
      warnings: input.warnings,
    };
  } finally {
    await cleanup();
  }
}
