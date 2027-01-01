/* v1.1.0 E2E：Markdown 导出（单轴 .md 与多轴/含媒体文件夹）、范围外链接预检、文件夹级导入与往返。
 *   node tests/e2e/e2e-markdown.ts
 *   node tests/e2e/e2e-markdown.ts --section=export,precheck,import,roundtrip
 */

import assert from 'node:assert/strict';
import { launch, sleep, type CdpPage } from '../harness/cdp.ts';
import {
  attachBrowser,
  createSuite,
  DIST_INDEX_URL,
  makePng,
} from '../harness/helpers.ts';

const MEMORY_DIR_HELPER = `
  function createMemoryDir(name, initialFiles = {}) {
    const files = new Map();
    const dirs = new Map();
    const makeFileHandle = (fileName) => ({
      name: fileName,
      kind: 'file',
      async getFile() {
        const bytes = files.get(fileName);
        if (!bytes) throw new DOMException('Not found', 'NotFoundError');
        return new File([bytes], fileName);
      },
      async createWritable() {
        const chunks = [];
        return {
          async write(data) {
            if (data instanceof Uint8Array) chunks.push(new Uint8Array(data));
            else if (data instanceof ArrayBuffer) chunks.push(new Uint8Array(data));
            else if (data instanceof Blob) chunks.push(new Uint8Array(await data.arrayBuffer()));
            else if (typeof data === 'string') chunks.push(new TextEncoder().encode(data));
          },
          async close() {
            const total = chunks.reduce((s, c) => s + c.byteLength, 0);
            const merged = new Uint8Array(total);
            let offset = 0;
            for (const c of chunks) { merged.set(c, offset); offset += c.byteLength; }
            files.set(fileName, merged);
          },
        };
      },
    });
    const handle = {
      name,
      kind: 'directory',
      __files: files,
      __dirs: dirs,
      async queryPermission() { return 'granted'; },
      async requestPermission() { return 'granted'; },
      async getFileHandle(fileName, opts) {
        if (!files.has(fileName)) {
          if (opts?.create) files.set(fileName, new Uint8Array(0));
          else throw new DOMException('Not found', 'NotFoundError');
        }
        return makeFileHandle(fileName);
      },
      async getDirectoryHandle(dirName, opts) {
        if (!dirs.has(dirName)) {
          if (opts?.create) dirs.set(dirName, createMemoryDir(dirName));
          else throw new DOMException('Not found', 'NotFoundError');
        }
        return dirs.get(dirName);
      },
      async *entries() {
        for (const [k] of files) yield [k, makeFileHandle(k)];
        for (const [k, d] of dirs) yield [k, d];
      },
      __collect(prefix = '') {
        const out = [];
        for (const [k, b] of files) out.push({ name: prefix ? prefix + '/' + k : k, bytes: Array.from(b) });
        for (const [k, d] of dirs) out.push(...d.__collect(prefix ? prefix + '/' + k : k));
        return out;
      },
    };
    for (const [rel, val] of Object.entries(initialFiles)) {
      const bytes = typeof val === 'string' ? new TextEncoder().encode(val) : new Uint8Array(val);
      const parts = rel.split('/');
      let cur = handle;
      for (let i = 0; i < parts.length - 1; i++) {
        if (!cur.__dirs.has(parts[i])) cur.__dirs.set(parts[i], createMemoryDir(parts[i]));
        cur = cur.__dirs.get(parts[i]);
      }
      cur.__files.set(parts[parts.length - 1], bytes);
    }
    return handle;
  }
`;

async function waitReady(page: CdpPage): Promise<void> {
  await page.evaluate('await TL.readyPromise; return true;');
}

async function resetApp(page: CdpPage): Promise<void> {
  await page.evaluate(`
    TL.controller.dialog.closeAll();
    TL.drafts.cancelPending();
    await TL.draftDb.clearAll();
    TL.drafts.resetSession();
    TL.fsio.reset();
    TL.assets.clear();
    TL.store.reset();
    return true;
  `);
}

const suite = createSuite('e2e-markdown');
let browser: Awaited<ReturnType<typeof launch>> | null = null;

try {
  browser = await launch({});
  const page = await browser.newPage(DIST_INDEX_URL);
  const hlp = attachBrowser(browser, page);
  await waitReady(page);
  const pngBytes = [...makePng(24, 24, [120, 140, 210])];

  await suite.section('export', async () => {
    await suite.check('单轴无媒体导出为 .md；单轴有媒体导出为文件夹条目结构（含 assets/）', async () => {
      await resetApp(page);
      const res = await page.evaluate<{
        singleKind: string;
        singleName: string;
        hasHeading: boolean;
        folderKind: string;
        folderEntries: string[];
      }>(`
        const ax = TL.store.activePage().axes[0].id;
        TL.store.setAxisTitle(ax, '测试轴');
        const n = TL.store.addNodeToAxis(ax);
        TL.store.setField(n, 'title', '节点一');
        const single = await TL.core.exportMarkdown(TL.store.project, [ax], (id) => TL.assets.bytesOf(id));

        const png = new Uint8Array(${JSON.stringify(pngBytes)});
        const a = TL.store.addAsset({ name: 'cover.png', mime: 'image/png', mode: 'embed', size: png.length }, n);
        TL.assets.adopt(a.id, png, 'image/png');
        const folder = await TL.core.exportMarkdown(TL.store.project, [ax], (id) => TL.assets.bytesOf(id));
        return {
          singleKind: single.kind,
          singleName: single.kind === 'md' ? single.fileName : '',
          hasHeading: single.kind === 'md' && single.text.includes('# 节点一'),
          folderKind: folder.kind,
          folderEntries: folder.kind === 'folder' ? folder.entries.map((e) => e.name) : [],
        };
      `);

      assert.strictEqual(res.singleKind, 'md');
      assert.strictEqual(res.singleName, '测试轴.md');
      assert.strictEqual(res.hasHeading, true);
      assert.strictEqual(res.folderKind, 'folder');
      assert.ok(res.folderEntries.includes('测试轴.md'));
      assert.ok(res.folderEntries.some((n) => n.startsWith('assets/')));
    });
  });

  await suite.section('precheck', async () => {
    await suite.check('跨页节点链接触发范围外预检，可扩展目标时间轴消除警告', async () => {
      await resetApp(page);
      const res = await page.evaluate<{ warnCount: number; expandedWarns: number; includesAx2: boolean }>(`
        const ax1 = TL.store.activePage().axes[0].id;
        const n1 = TL.store.addNodeToAxis(ax1);
        TL.store.setField(n1, 'title', '起点');
        const p2 = TL.store.addPage('第二页');
        const ax2 = TL.store.findPage(p2).axes[0].id;
        const n2 = TL.store.addNodeToAxis(ax2);
        TL.store.setField(n2, 'title', '终点');
        TL.store.addLink(n1, { type: 'node', target: n2, label: '跳转' });
        const pre = TL.core.precheckMarkdownExport(TL.store.project, [ax1]);
        const exp = TL.core.expandExportSelectionForLinks(TL.store.project, [ax1]);
        return {
          warnCount: pre.warnings.length,
          expandedWarns: exp.warnings.length,
          includesAx2: exp.axisIds.includes(ax2),
        };
      `);
      assert.strictEqual(res.warnCount, 1);
      assert.strictEqual(res.expandedWarns, 0);
      assert.strictEqual(res.includesAx2, true);
    });
  });

  await suite.section('import', async () => {
    await suite.check('导入裸 .md 时间轴到新页面并还原层级', async () => {
      await resetApp(page);
      await page.evaluate(`
        const f = new File(['# 章节甲\\n\\n正文甲\\n\\n## 子节乙\\n\\n正文乙\\n'], '故事导入.md', { type: 'text/markdown' });
        window.__impPromise = TL.markdownUi.importFiles([f]);
        return true;
      `);
      await hlp.waitFor('!!document.querySelector(".overlay .dialog .btn-primary")', '导入目标弹窗');
      await hlp.click('.overlay .dialog .btn-primary');
      await page.evaluate('await window.__impPromise; return true;');
      const ok = await page.evaluate<boolean>(`
        const titles = Object.values(TL.store.project.nodes).map((n) => n.title);
        return titles.includes('章节甲') && titles.includes('子节乙');
      `);
      assert.strictEqual(ok, true);
    });
  });

  await suite.section('roundtrip', async () => {
    await suite.check('多页带图项目通过文件夹导出再 importDirectory 往返完整还原（含跨页链接与图片）', async () => {
      await resetApp(page);
      const res = await page.evaluate<{
        pagesCount: number;
        assetCount: number;
        linkRestored: boolean;
      }>(`
        ${MEMORY_DIR_HELPER}
        TL.store.setProjectTitle('往返工程');
        const p1 = TL.store.activePage().id;
        TL.store.setPageTitle(p1, '卷一');
        const ax1 = TL.store.activePage().axes[0].id;
        TL.store.setAxisTitle(ax1, '主线');
        const n1 = TL.store.addNodeToAxis(ax1);
        TL.store.setField(n1, 'title', '起始节点');
        TL.store.setField(n1, 'body', '起始正文');
        const png = new Uint8Array(${JSON.stringify(pngBytes)});
        const a = TL.store.addAsset({ name: 'pic.png', mime: 'image/png', mode: 'embed', size: png.length }, n1);
        TL.assets.adopt(a.id, png, 'image/png');

        const p2 = TL.store.addPage('卷二');
        const ax2 = TL.store.findPage(p2).axes[0].id;
        TL.store.setAxisTitle(ax2, '终章');
        const n2 = TL.store.addNodeToAxis(ax2);
        TL.store.setField(n2, 'title', '终局节点');
        TL.store.addLink(n1, { type: 'node', target: n2, label: '去终局' });

        const exported = await TL.core.exportMarkdown(TL.store.project, [ax1, ax2], (id) => TL.assets.bytesOf(id));
        if (exported.kind !== 'folder') throw new Error('预期导出为 folder 结构');

        const files = {};
        for (const e of exported.entries) {
          files[e.name] = e.bytes;
        }
        const root = createMemoryDir('export-root', files);
        const projDir = root.__dirs.get('往返工程');

        TL.store.reset();
        TL.assets.clear();
        const impPromise = TL.markdownUi.importDirectory(projDir);
        await new Promise((r) => setTimeout(r, 80));
        // 点击「打开此项目」替换当前项目
        document.querySelector('.overlay .dialog .btn-primary')?.click();
        await impPromise;

        const r1 = TL.store.project.pages[0]?.axes[0]?.nodes[0];
        const r2 = TL.store.project.pages[1]?.axes[0]?.nodes[0];
        const n1New = r1 ? TL.store.findNode(r1) : null;
        return {
          pagesCount: TL.store.project.pages.length,
          assetCount: Object.keys(TL.store.project.assets).length,
          linkRestored: Boolean(n1New && n1New.links[0] && n1New.links[0].target === r2),
        };
      `);

      assert.strictEqual(res.pagesCount, 2);
      assert.strictEqual(res.assetCount, 1);
      assert.strictEqual(res.linkRestored, true);
    });
  });

  await suite.section('ui-flow', async () => {
    const UI_HELPERS = `
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      async function waitForCond(fn, label, timeoutMs = 6000) {
        const start = Date.now();
        while (Date.now() - start < timeoutMs) {
          const v = fn();
          if (v) return v;
          await sleep(50);
        }
        throw new Error('等待超时：' + label);
      }
      function topOverlay() {
        const list = Array.from(document.querySelectorAll('.overlay'));
        return list.length ? list[list.length - 1] : null;
      }
      async function clickTopDialogButton(text) {
        await waitForCond(() => {
          const ov = topOverlay();
          if (!ov) return false;
          return Array.from(ov.querySelectorAll('button')).some((b) => (b.textContent || '').trim() === text && !b.disabled);
        }, '弹窗按钮 ' + text);
        const ov = topOverlay();
        const btn = Array.from(ov.querySelectorAll('button')).find((b) => (b.textContent || '').trim() === text && !b.disabled);
        btn.click();
        await sleep(80);
      }
      function installMemoryDirPicker() {
        window.__picked = { files: {}, pickerCalls: 0 };
        const makeDir = (name, prefix) => ({
          name, kind: 'directory',
          async queryPermission() { return 'granted'; },
          async requestPermission() { return 'granted'; },
          async getDirectoryHandle(n) {
            const full = prefix ? prefix + '/' + n : n;
            return makeDir(n, full);
          },
          async getFileHandle(n) {
            const full = prefix ? prefix + '/' + n : n;
            return {
              name: n, kind: 'file',
              async createWritable() {
                const chunks = [];
                return {
                  async write(d) { chunks.push(d instanceof Uint8Array ? d : new Uint8Array(d)); },
                  async close() {
                    let len = 0; for (const c of chunks) len += c.byteLength;
                    const all = new Uint8Array(len); let off = 0;
                    for (const c of chunks) { all.set(c, off); off += c.byteLength; }
                    window.__picked.files[full] = { size: all.byteLength };
                  }
                };
              }
            };
          }
        });
        window.showDirectoryPicker = async () => { window.__picked.pickerCalls++; return makeDir('内存导出目录', ''); };
      }
    `;

    await suite.check('真实点击 UI 导出含媒体单轴到内存目录，写出 .md 与 assets/ 且 toast 提示已导出', async () => {
      await resetApp(page);
      const res = await page.evaluate<{ files: string[]; toastText: string }>(`
        ${UI_HELPERS}
        TL.store.setProjectTitle('UI导出项目');
        const axId = TL.store.activePage().axes[0].id;
        const nodeId = TL.store.addNodeToAxis(axId);
        TL.store.setField(nodeId, 'title', '含图节点');
        const png = new Uint8Array(${JSON.stringify(pngBytes)});
        const a = TL.store.addAsset({ name: 'tiny.png', mime: 'image/png', mode: 'embed', size: png.length }, nodeId);
        TL.assets.adopt(a.id, png, 'image/png');
        installMemoryDirPicker();

        document.getElementById('btn-file-menu').click();
        await sleep(60);
        document.getElementById('btn-markdown').click();
        await waitForCond(() => topOverlay(), 'Markdown 入口弹窗');
        await clickTopDialogButton('导出 Markdown');
        await waitForCond(() => document.querySelector('.md-tree'), '导出勾选树');
        await clickTopDialogButton('下一步');

        await waitForCond(() => {
          const ks = Object.keys(window.__picked.files);
          const toast = document.querySelector('.toast-text')?.textContent || '';
          return ks.some((f) => f.endsWith('.md')) && ks.some((f) => f.startsWith('assets/') || f.includes('/assets/')) && toast.includes('已导出');
        }, '内存目录写出与已导出 toast', 10000);
        const toastText = document.querySelector('.toast-text')?.textContent || '';
        TL.controller.dialog.closeAll();
        return { files: Object.keys(window.__picked.files), toastText };
      `);
      assert.ok(res.files.some((f) => f.endsWith('.md')));
      assert.ok(res.files.some((f) => f.startsWith('assets/') || f.includes('/assets/')));
      assert.ok(res.toastText.includes('已导出'));
    });

    await suite.check('入口弹窗不虚标 zip 支持且提供可见文件夹导入入口；无 picker 回退保留媒体且取消再勾回不误退单 md', async () => {
      await resetApp(page);
      const entryRes = await page.evaluate<{
        hintText: string;
        accepts: string[];
        hasDirBtn: boolean;
      }>(`
        ${UI_HELPERS}
        document.getElementById('btn-file-menu').click();
        await sleep(60);
        document.getElementById('btn-markdown').click();
        await waitForCond(() => topOverlay(), 'Markdown 入口弹窗');
        const ov = topOverlay();
        const hintText = ov.querySelector('.dialog-hint')?.textContent || '';
        const hasDirBtn = Array.from(ov.querySelectorAll('button')).some((b) => {
          const t = b.textContent || '';
          return t.includes('文件夹') || t.includes('目录导入');
        });
        window.__fileAccepts = [];
        const origClick = HTMLInputElement.prototype.click;
        HTMLInputElement.prototype.click = function () {
          if (this.type === 'file') {
            window.__fileAccepts.push(this.accept || '');
            setTimeout(() => { this.dispatchEvent(new Event('change')); }, 0);
          } else {
            return origClick.call(this);
          }
        };
        try {
          await clickTopDialogButton('导入 Markdown');
          await waitForCond(() => window.__fileAccepts.length > 0, '文件选择框触发');
        } finally {
          HTMLInputElement.prototype.click = origClick;
          TL.controller.dialog.closeAll();
        }
        return { hintText, accepts: window.__fileAccepts, hasDirBtn };
      `);
      const claimsZip = entryRes.hintText.includes('zip');
      const acceptsZip = entryRes.accepts.some((a) => a.toLowerCase().includes('.zip'));
      assert.ok(!claimsZip || acceptsZip);
      assert.strictEqual(entryRes.hasDirBtn, true);

      // 无 showDirectoryPicker 回退不丢媒体
      await resetApp(page);
      const fbFiles = await page.evaluate<string[]>(`
        ${UI_HELPERS}
        const axId = TL.store.activePage().axes[0].id;
        const nodeId = TL.store.addNodeToAxis(axId);
        TL.store.setField(nodeId, 'title', '回退导出节点');
        const png = new Uint8Array(${JSON.stringify(pngBytes)});
        const a = TL.store.addAsset({ name: 'fallback.png', mime: 'image/png', mode: 'embed', size: png.length }, nodeId);
        TL.assets.adopt(a.id, png, 'image/png');
        const origPicker = window.showDirectoryPicker;
        const origAnchorClick = HTMLAnchorElement.prototype.click;
        const downloads = [];
        window.showDirectoryPicker = undefined;
        HTMLAnchorElement.prototype.click = function () {
          downloads.push(this.download || '');
        };
        try {
          document.getElementById('btn-file-menu').click();
          await sleep(60);
          document.getElementById('btn-markdown').click();
          await waitForCond(() => topOverlay(), 'Markdown 入口弹窗');
          await clickTopDialogButton('导出 Markdown');
          await waitForCond(() => document.querySelector('.md-tree'), '导出勾选树');
          await clickTopDialogButton('下一步');
          await waitForCond(() => downloads.some((n) => /\\.png$/i.test(n)), '回退下载含图片', 8000);
          await sleep(150);
          return downloads;
        } finally {
          window.showDirectoryPicker = origPicker;
          HTMLAnchorElement.prototype.click = origAnchorClick;
          TL.controller.dialog.closeAll();
        }
      `);
      assert.ok(fbFiles.some((n) => /\.png$/i.test(n)));

      // 单轴取消再勾回后保持整页目录导出
      await resetApp(page);
      const recheckRes = await page.evaluate<{ visuallyChecked: boolean; pickerCalls: number }>(`
        ${UI_HELPERS}
        installMemoryDirPicker();
        document.getElementById('btn-file-menu').click();
        await sleep(60);
        document.getElementById('btn-markdown').click();
        await waitForCond(() => topOverlay(), 'Markdown 入口弹窗');
        await clickTopDialogButton('导出 Markdown');
        await waitForCond(() => document.querySelector('.md-tree'), '导出勾选树');
        const axisInput = document.querySelector('.md-axis input[type="checkbox"]');
        axisInput.click();
        await sleep(50);
        axisInput.click();
        await sleep(50);
        const pageCheckbox = document.querySelector('.md-page-title input[type="checkbox"]');
        const visuallyChecked = Boolean(pageCheckbox?.checked);
        await clickTopDialogButton('下一步');
        await waitForCond(() => window.__picked.pickerCalls === 1, '整页目录选择器调用', 6000);
        TL.controller.dialog.closeAll();
        return { visuallyChecked, pickerCalls: window.__picked.pickerCalls };
      `);
      assert.strictEqual(recheckRes.visuallyChecked, true);
      assert.strictEqual(recheckRes.pickerCalls, 1);
    });
  });

  await sleep(30);
  assert.strictEqual(page.errors.length, 0, `页面脚本报错：${page.errors.join(' | ')}`);
} finally {
  await browser?.close();
}

suite.finish();
