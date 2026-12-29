/* v1.1.0 E2E：草稿生命周期、草稿列表、启动恢复、三方合并写回（文件夹 timeline.json + assets/）与备份撤销。
 *   node tests/e2e/e2e-drafts-merge.ts
 *   node tests/e2e/e2e-drafts-merge.ts --section=lifecycle,list,startup,merge,backup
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
      __readBytes(rel) {
        const parts = rel.split('/');
        let cur = handle;
        for (let i = 0; i < parts.length - 1; i++) {
          cur = cur.__dirs.get(parts[i]);
          if (!cur) return null;
        }
        const b = cur.__files.get(parts[parts.length - 1]);
        return b ? Array.from(b) : null;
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
    await TL.draftDb.clearBackup();
    TL.drafts.resetSession();
    TL.fsio.reset();
    TL.store.reset();
    return true;
  `);
}

const suite = createSuite('e2e-drafts-merge');
const browser = await launch({});

try {
  const page = await browser.newPage(DIST_INDEX_URL);
  const hlp = attachBrowser(browser, page);
  await waitReady(page);
  const samplePng = [...makePng(24, 24, [100, 180, 120])];

  await suite.section('lifecycle', async () => {
    await suite.check('自动草稿防抖写入，手动保存草稿标记 manual=true 且同步落盘根目录 drafts/', async () => {
      await resetApp(page);
      const res = await page.evaluate<{
        count: number;
        manual: boolean;
        rootHasDraftsDir: boolean;
        draftJsonHasTitle: boolean;
      }>(`
        ${MEMORY_DIR_HELPER}
        const rootDir = createMemoryDir('ws-root', {
          'index.html': '<!doctype html>',
          'settings.json': JSON.stringify({ schemaVersion: 1, onboarding: { helpSeen: true } }),
        });
        window.showDirectoryPicker = async () => rootDir;
        await TL.workspace.bindRoot();

        const ax = TL.store.activePage().axes[0].id;
        const n = TL.store.addNodeToAxis(ax);
        TL.store.setProjectTitle('草稿落盘测试');
        TL.store.setField(n, 'title', '自动草稿节点');
        const rec = await TL.drafts.saveManual();
        const list = await TL.draftDb.list();
        const draftsDir = rootDir.__dirs.get('drafts');
        let draftJsonHasTitle = false;
        if (draftsDir) {
          for (const [, sub] of draftsDir.__dirs) {
            const t = sub.__readText('timeline.json');
            if (t && t.includes('自动草稿节点')) draftJsonHasTitle = true;
          }
        }
        return {
          count: list.length,
          manual: Boolean(rec && rec.manual),
          rootHasDraftsDir: Boolean(draftsDir),
          draftJsonHasTitle,
        };
      `);

      assert.strictEqual(res.count >= 1, true);
      assert.strictEqual(res.manual, true);
      assert.strictEqual(res.rootHasDraftsDir, true);
      assert.strictEqual(res.draftJsonHasTitle, true);
    });
  });

  await suite.section('list', async () => {
    await suite.check('草稿列表弹窗展示当前与历史草稿记录，支持删除清理', async () => {
      await resetApp(page);
      await page.evaluate(`
        await TL.draftDb.put({
          key: 'dr_hist_1',
          title: '历史草稿一',
          json: JSON.stringify(TL.core.emptyProject()),
          manual: true,
          dirty: false,
          updatedAt: new Date().toISOString(),
        });
        window.__listPromise = TL.draftList.openDraftsModal();
        return true;
      `);
      await hlp.waitFor('document.querySelectorAll(".draft-item").length === 1', '草稿列表显示');
      await hlp.click('.draft-item .btn-danger');
      await hlp.waitFor('document.querySelectorAll(".overlay").length === 2', '删除确认弹窗');
      await page.evaluate(`
        const overlays = document.querySelectorAll('.overlay');
        overlays[overlays.length - 1]?.querySelector('.dialog-actions .btn-danger')?.click();
        return true;
      `);
      await hlp.waitFor('document.querySelectorAll(".draft-item").length === 0', '草稿已删除');
      await page.evaluate('TL.controller.dialog.closeAll(); return true;');
      await page.evaluate('await window.__listPromise; return true;');
    });
  });

  await suite.section('startup', async () => {
    await suite.check('启动恢复检测到未保存临时草稿时弹窗提示恢复', async () => {
      await resetApp(page);
      await page.evaluate(`
        const p = TL.core.emptyProject();
        p.meta.title = '崩溃前草稿';
        await TL.draftDb.put({
          key: 'dr_crash_1',
          title: '崩溃前草稿',
          json: JSON.stringify(p),
          manual: false,
          dirty: true,
          updatedAt: new Date().toISOString(),
        });
        TL.draftDb.setMuted(false);
        window.__recPromise = TL.drafts.checkStartupRecovery();
        return true;
      `);
      await hlp.waitFor('/崩溃前草稿/.test(document.querySelector(".overlay .dialog")?.textContent ?? "")', '启动恢复弹窗');
      await hlp.click('.overlay .dialog .btn-primary');
      await page.evaluate('await window.__recPromise; return true;');
      const title = await page.evaluate<string>('return TL.store.project.meta.title;');
      assert.strictEqual(title, '崩溃前草稿');
    });
  });

  await suite.section('merge', async () => {
    await suite.check('本地项目文件夹与草稿无冲突自动合并写回 timeline.json 且保留素材字节', async () => {
      await resetApp(page);
      const res = await page.evaluate<{
        mode: string;
        diskJsonHasBoth: boolean;
        diskAssetIntact: boolean;
        assetBytes: number[];
      }>(`
        ${MEMORY_DIR_HELPER}
        const png = new Uint8Array(${JSON.stringify(samplePng)});
        const baseStore = TL.core.createStore();
        baseStore.setProjectTitle('合并项目');
        const ax = baseStore.activePage().axes[0].id;
        const nA = baseStore.addNodeToAxis(ax);
        baseStore.setField(nA, 'title', '共同节点');
        const added = baseStore.addAsset({ id: 'as_img1', name: 'img1.png', mime: 'image/png', mode: 'embed', size: png.length }, nA);
        const baseJson = baseStore.serialize();

        const localObj = JSON.parse(baseJson);
        localObj.nodes[nA].body = '本地修改正文';
        const draftObj = JSON.parse(baseJson);
        draftObj.nodes[nA].time = '2026-12-29';

        const projDir = createMemoryDir('merge-proj', {
          'timeline.json': JSON.stringify(localObj, null, 2),
          [localObj.assets['as_img1'].file]: png,
        });
        const rec = {
          key: 'dr_merge_1',
          title: '合并项目',
          fileName: 'merge-proj',
          json: JSON.stringify(draftObj, null, 2),
          baseJson,
          baseAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          savedAt: '',
          savedKind: '',
          manual: true,
          dirty: true,
          fileHandle: projDir,
        };
        await TL.draftDb.put(rec);

        window.__prepPromise = TL.draftMerge.prepare(rec, projDir);
        await new Promise((r) => setTimeout(r, 80));
        const primary = document.querySelector('.overlay .dialog .btn-primary');
        if (!primary) throw new Error('未弹出合并对话框');
        primary.click();
        const prep = await window.__prepPromise;
        const diskText = projDir.__readText('timeline.json') || '';
        return {
          mode: prep ? prep.mode : 'null',
          diskJsonHasBoth: diskText.includes('本地修改正文') && diskText.includes('2026-12-29'),
          diskAssetIntact: Boolean(projDir.__readBytes(localObj.assets['as_img1'].file)),
          assetBytes: projDir.__readBytes(localObj.assets['as_img1'].file) || [],
        };
      `);

      assert.strictEqual(res.mode, 'written');
      assert.strictEqual(res.diskJsonHasBoth, true);
      assert.strictEqual(res.diskAssetIntact, true);
      assert.deepStrictEqual(res.assetBytes, samplePng);
    });
  });

  await suite.section('backup', async () => {
    await suite.check('撤销写回将本地 timeline.json 准确恢复为写回前内容', async () => {
      await resetApp(page);
      const res = await page.evaluate<{
        restored: boolean;
        diskRestored: boolean;
      }>(`
        ${MEMORY_DIR_HELPER}
        const origProj = TL.core.emptyProject();
        origProj.meta.title = '写回前原标题';
        const origJson = JSON.stringify(origProj, null, 2);

        const modProj = JSON.parse(origJson);
        modProj.meta.title = '写回后新标题';
        const projDir = createMemoryDir('backup-proj', {
          'timeline.json': JSON.stringify(modProj, null, 2),
        });
        const at = new Date().toISOString();
        await TL.draftDb.putBackup({
          at,
          fileName: 'backup-proj',
          handle: projDir,
          json: origJson,
          previousKey: 'dr_bk_1',
          previousRecord: {
            key: 'dr_bk_1',
            title: '草稿旧标题',
            fileName: 'backup-proj',
            json: origJson,
            manual: true,
            dirty: true,
            updatedAt: at,
          },
        });
        const ok = await TL.draftMerge.restoreLatestBackup({ key: 'dr_bk_1', expectedAt: at });
        const diskText = projDir.__readText('timeline.json') || '';
        return {
          restored: ok,
          diskRestored: diskText.includes('写回前原标题'),
        };
      `);
      assert.strictEqual(res.restored, true);
      assert.strictEqual(res.diskRestored, true);
    });
  });

  await suite.section('p1-safety', async () => {
    await suite.check('多草稿并发备份互不覆盖', async () => {
      await resetApp(page);
      const res = await page.evaluate<{ aName: string; bName: string; latestName: string }>(`
        await TL.draftDb.putBackup({
          previousKey: 'dr_slot_a', fileName: 'proj-a', at: '2026-01-01T00:00:01.000Z', json: '{}',
        });
        await TL.draftDb.putBackup({
          previousKey: 'dr_slot_b', fileName: 'proj-b', at: '2026-01-01T00:00:02.000Z', json: '{}',
        });
        const a = await TL.draftDb.getBackup('dr_slot_a');
        const b = await TL.draftDb.getBackup('dr_slot_b');
        const latest = await TL.draftDb.getBackup();
        return { aName: a?.fileName || '', bName: b?.fileName || '', latestName: latest?.fileName || '' };
      `);
      assert.strictEqual(res.aName, 'proj-a');
      assert.strictEqual(res.bName, 'proj-b');
      assert.strictEqual(res.latestName, 'proj-b');
    });
  });

  await sleep(30);
  assert.strictEqual(page.errors.length, 0, `页面脚本报错：${page.errors.join(' | ')}`);
} finally {
  await browser.close();
}

suite.finish();
