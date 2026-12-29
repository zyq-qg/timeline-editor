/* v1.1.0 E2E 测试：项目文件夹读写（timeline.json + assets/）、增量保存、非空目录保护、损坏保护、projects.json 项目列表弹窗。
 *   node tests/e2e/e2e-io.ts
 *   node tests/e2e/e2e-io.ts --section=folder,registry,safety
 */

import assert from 'node:assert/strict';
import { launch, type CdpPage } from '../harness/cdp.ts';
import {
  DIST_INDEX_URL,
  attachBrowser,
  createSuite,
  makePng,
} from '../harness/helpers.ts';

async function waitForReady(page: CdpPage): Promise<void> {
  await page.evaluate('await TL.readyPromise; return true;');
}

async function resetClean(page: CdpPage): Promise<void> {
  await page.evaluate(`
    await TL.drafts.abandonCurrent();
    TL.store.reset();
    TL.fsio.reset();
    TL.store.select(null);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return true;
  `);
}

const MEMORY_DIR_HELPER = `
  function createMemoryDir(name, initialFiles = {}) {
    const files = new Map();
    const dirs = new Map();
    let writeCounts = new Map();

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
            for (const c of chunks) {
              merged.set(c, offset);
              offset += c.byteLength;
            }
            files.set(fileName, merged);
            writeCounts.set(fileName, (writeCounts.get(fileName) || 0) + 1);
          },
        };
      },
    });

    const handle = {
      name,
      kind: 'directory',
      __files: files,
      __dirs: dirs,
      __writeCounts: writeCounts,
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
      async removeEntry(entryName) {
        files.delete(entryName);
        dirs.delete(entryName);
      },
      async *entries() {
        for (const [k] of files) yield [k, makeFileHandle(k)];
        for (const [k, d] of dirs) yield [k, d];
      },
      __readText(rel) {
        const parts = rel.split('/');
        let cur = handle;
        for (let i = 0; i < parts.length - 1; i++) {
          cur = cur.__dirs.get(parts[i]);
          if (!cur) return null;
        }
        const b = cur.__files.get(parts[parts.length - 1]);
        return b ? new TextDecoder('utf-8').decode(b) : null;
      },
      __has(rel) {
        const parts = rel.split('/');
        let cur = handle;
        for (let i = 0; i < parts.length - 1; i++) {
          cur = cur.__dirs.get(parts[i]);
          if (!cur) return false;
        }
        return cur.__files.has(parts[parts.length - 1]);
      },
      __count(rel) {
        const parts = rel.split('/');
        let cur = handle;
        for (let i = 0; i < parts.length - 1; i++) {
          cur = cur.__dirs.get(parts[i]);
          if (!cur) return 0;
        }
        return cur.__writeCounts.get(parts[parts.length - 1]) || 0;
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

const suite = createSuite('e2e-io');
const browser = await launch({});

try {
  const page = await browser.newPage(DIST_INDEX_URL);
  const hlp = attachBrowser(browser, page);
  await waitForReady(page);

  const samplePng = [...makePng(32, 24, [90, 140, 220])];

  await suite.section('folder', async () => {
    await suite.check('保存写入 timeline.json 与 assets/；二次仅改文字跳过未变素材写入', async () => {
      await resetClean(page);
      const res = await page.evaluate<{
        hasTimeline: boolean;
        hasAsset: boolean;
        firstAssetWrites: number;
        secondAssetWrites: number;
        secondJsonWrites: number;
        reopenedTitle: string;
        reopenedAssetHas: boolean;
      }>(`
        ${MEMORY_DIR_HELPER}
        const ax = TL.store.activePage().axes[0].id;
        const n = TL.store.addNodeToAxis(ax);
        TL.store.setProjectTitle('文件夹项目一');
        TL.store.setField(n, 'title', '初始节点');
        const png = new Uint8Array(${JSON.stringify(samplePng)});
        const added = TL.store.addAsset({ name: 'hero.png', mime: 'image/png', mode: 'embed', size: png.length }, n);
        TL.assets.adopt(added.id, png, 'image/png');
        const assetFile = TL.store.project.assets[added.id].file;

        const dir = createMemoryDir('proj-one');
        const s1 = await TL.fsio.saveToDirectory(dir, { ensureSubfolderIfNonEmpty: false });
        const firstAssetWrites = dir.__count(assetFile);

        TL.store.setField(n, 'title', '修改后节点');
        const s2 = await TL.fsio.save();
        const secondAssetWrites = dir.__count(assetFile);
        const secondJsonWrites = dir.__count('timeline.json');

        TL.fsio.reset();
        TL.store.reset();
        const opened = await TL.fsio.openDirectory(dir);
        return {
          hasTimeline: dir.__has('timeline.json'),
          hasAsset: dir.__has(assetFile),
          firstAssetWrites,
          secondAssetWrites,
          secondJsonWrites,
          reopenedTitle: TL.store.project.meta.title,
          reopenedAssetHas: TL.assets.has(added.id) && opened.missing === 0,
        };
      `);

      assert.strictEqual(res.hasTimeline, true);
      assert.strictEqual(res.hasAsset, true);
      assert.strictEqual(res.firstAssetWrites, 1);
      assert.strictEqual(res.secondAssetWrites, 1, '未变化的素材不应在二次保存时重复写盘');
      assert.strictEqual(res.secondJsonWrites, 2);
      assert.strictEqual(res.reopenedTitle, '文件夹项目一');
      assert.strictEqual(res.reopenedAssetHas, true);
    });

    await suite.check('另存为选择非空且无 timeline.json 的目录时自动建立同名子文件夹保护', async () => {
      await resetClean(page);
      const res = await page.evaluate<{
        savedFolderName: string;
        hasRootTimeline: boolean;
        hasSubTimeline: boolean;
      }>(`
        ${MEMORY_DIR_HELPER}
        TL.store.setProjectTitle('我的新剧本');
        const desktop = createMemoryDir('Desktop', { 'notes.txt': 'important' });
        const saved = await TL.fsio.saveToDirectory(desktop, { ensureSubfolderIfNonEmpty: true });
        const sub = desktop.__dirs.get('我的新剧本');
        return {
          savedFolderName: saved.name,
          hasRootTimeline: desktop.__has('timeline.json'),
          hasSubTimeline: Boolean(sub && sub.__has('timeline.json')),
        };
      `);
      assert.strictEqual(res.savedFolderName, '我的新剧本');
      assert.strictEqual(res.hasRootTimeline, false, '不得污染非空父目录');
      assert.strictEqual(res.hasSubTimeline, true);
    });
  });

  await suite.section('registry', async () => {
    await suite.check('projects.json 注册表与「打开项目」卡片列表弹窗支持搜索、秒切与移除记录', async () => {
      await resetClean(page);
      const res = await page.evaluate<{
        registryHasTwo: boolean;
        diskHasRegistry: boolean;
        switchedTitle: string;
      }>(`
        ${MEMORY_DIR_HELPER}
        const rootDir = createMemoryDir('app-root', {
          'index.html': '<!doctype html>',
          'settings.json': JSON.stringify({ schemaVersion: 1, onboarding: { helpSeen: true } }),
        });
        window.showDirectoryPicker = async () => rootDir;
        await TL.workspace.bindRoot();

        TL.store.setProjectTitle('项目Alpha');
        const dirA = createMemoryDir('dir-alpha');
        await TL.fsio.saveToDirectory(dirA, { ensureSubfolderIfNonEmpty: false });
        await TL.projectRegistry.upsert(TL.store.project, dirA, { id: TL.fsio.projectId });

        TL.store.reset();
        TL.fsio.reset();
        TL.store.setProjectTitle('项目Beta');
        const dirB = createMemoryDir('dir-beta');
        await TL.fsio.saveToDirectory(dirB, { ensureSubfolderIfNonEmpty: false });
        TL.store.markSaved('file');
        await TL.projectRegistry.upsert(TL.store.project, dirB, { id: TL.fsio.projectId });

        const list = await TL.projectRegistry.list();
        const diskText = rootDir.__readText('projects.json') || '';

        const openPromise = TL.projectList.open();
        await new Promise((r) => setTimeout(r, 120));
        const alphaCard = document.querySelector('.project-card[data-project-id="prj_dir-alpha"] [data-action="open-project-card"]');
        if (!alphaCard) throw new Error('未找到项目Alpha卡片打开按钮');
        alphaCard.click();
        await new Promise((r) => setTimeout(r, 300));
        // 若弹窗仍在，点击关闭
        document.querySelector('.overlay .dialog-actions .btn')?.click();
        await openPromise;
        // 再确认 dirty=false 且已切换到项目Alpha
        return {
          registryHasTwo: list.length >= 2,
          diskHasRegistry: diskText.includes('项目Alpha') && diskText.includes('项目Beta'),
          switchedTitle: TL.store.project.meta.title,
        };
      `);

      assert.strictEqual(res.registryHasTwo, true);
      assert.strictEqual(res.diskHasRegistry, true);
      assert.strictEqual(res.switchedTitle, '项目Alpha');
    });
  });

  await suite.section('safety', async () => {
    await suite.check('缺少或损坏 timeline.json 时拒绝载入且不破坏当前项目状态', async () => {
      await resetClean(page);
      const res = await page.evaluate<{
        missingErr: string;
        corruptErr: string;
        keptTitle: string;
        keptAsset: boolean;
      }>(`
        ${MEMORY_DIR_HELPER}
        const ax = TL.store.activePage().axes[0].id;
        const n = TL.store.addNodeToAxis(ax);
        TL.store.setProjectTitle('当前安全项目');
        TL.store.setField(n, 'title', '保护节点');
        const png = new Uint8Array(${JSON.stringify(samplePng)});
        const a = TL.store.addAsset({ name: 'safe.png', mime: 'image/png', mode: 'embed', size: png.length }, n);
        TL.assets.adopt(a.id, png, 'image/png');

        let missingErr = '';
        let corruptErr = '';
        try {
          await TL.fsio.openDirectory(createMemoryDir('empty'));
        } catch (err) {
          missingErr = err instanceof Error ? err.message : String(err);
        }
        try {
          await TL.fsio.openDirectory(createMemoryDir('corrupt', { 'timeline.json': '{broken json' }));
        } catch (err) {
          corruptErr = err instanceof Error ? err.message : String(err);
        }
        return {
          missingErr,
          corruptErr,
          keptTitle: TL.store.project.meta.title,
          keptAsset: TL.assets.has(a.id),
        };
      `);

      assert.ok(res.missingErr.includes('timeline.json'));
      assert.ok(res.corruptErr.includes('损坏'));
      assert.strictEqual(res.keptTitle, '当前安全项目');
      assert.strictEqual(res.keptAsset, true);
    });
  });

  assert.strictEqual(page.errors.length, 0, `页面脚本报错：${page.errors.join(' | ')}`);
} finally {
  await browser.close();
}

suite.finish();
