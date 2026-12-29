/* v2.0.0 E2E：Node 局域网协作服务端（Token 鉴权、空白项目新建/保存/切换、Range 206 流式媒体、双端实时同步且视图独立）。
 *   node tests/e2e/e2e-lan-collab.ts
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch, sleep } from '../harness/cdp.ts';
import { createSuite, DIST_DIR, makePng } from '../harness/helpers.ts';
import { startLanServer } from '../../src/server/lan-server.ts';

const suite = createSuite('e2e-lan-collab');
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-lan-e2e-'));
const projDir = path.join(tmpRoot, 'SampleProject');
const server = await startLanServer({
  rootDir: tmpRoot,
  distDir: DIST_DIR,
  port: 0,
  host: '127.0.0.1',
});

const browser = await launch({});

try {
  await suite.section('auth-and-range', async () => {
    await suite.check('未携带 Token 访问 /api/session 返回 401；上传媒体支持 Range 206 流式读取', async () => {
      const base = `http://127.0.0.1:${server.port}`;
      const unauth = await fetch(`${base}/api/session`);
      assert.strictEqual(unauth.status, 401, '未授权访问 API 必须返回 401');

      const authRes = await fetch(`${base}/api/session?token=${server.token}`);
      assert.strictEqual(authRes.status, 200);
      const session = (await authRes.json()) as { rev: number; project: { meta: { title: string } } };
      assert.strictEqual(session.project.meta.title, '未命名项目');

      // 上传 PNG 并验证 Range 206
      const pngBytes = makePng(24, 24, [120, 180, 220]);
      const upRes = await fetch(
        `${base}/api/assets?scope=project&id=as_lan_1&name=pic.png&mime=image/png&token=${server.token}`,
        { method: 'POST', body: new Uint8Array(pngBytes) }
      );
      assert.strictEqual(upRes.status, 200);

      const rangeRes = await fetch(
        `${base}/api/assets/project/as_lan_1?token=${server.token}`,
        { headers: { range: 'bytes=0-15' } }
      );
      assert.strictEqual(rangeRes.status, 206);
      assert.strictEqual(rangeRes.headers.get('content-range'), `bytes 0-15/${pngBytes.length}`);
      const part = new Uint8Array(await rangeRes.arrayBuffer());
      assert.strictEqual(part.length, 16);
    });
  });

  await suite.section('realtime-sync', async () => {
    await suite.check('双端（桌面 + 手机视口）实时同步编辑与并发合并、视图独立、跨设备媒体流式加载及服务端保存/重开', async () => {
      const entryUrl = `http://127.0.0.1:${server.port}/?token=${server.token}`;
      const desktop = await browser.newPage(entryUrl);
      const mobile = await browser.newPage(entryUrl);
      await mobile.call('Emulation.setDeviceMetricsOverride', {
        width: 390,
        height: 844,
        deviceScaleFactor: 2,
        mobile: true,
      });

      await desktop.evaluate('await TL.readyPromise; return true;');
      await mobile.evaluate('await TL.readyPromise; return true;');
      await sleep(300);

      // 验证动态挂载了 manifest 且桌面端显示协作按钮
      const hasManifest = await desktop.evaluate<boolean>('return Boolean(document.querySelector(\'link[rel="manifest"]\'));');
      assert.strictEqual(hasManifest, true, '服务端模式下应动态注入 PWA manifest');

      // 桌面端切换横向视图，手机端保持纵向视图
      await desktop.evaluate('TL.store.setView("horizontal"); return true;');
      await mobile.evaluate('TL.store.setView("vertical"); return true;');

      // 桌面端新增节点并改标题
      await desktop.evaluate(`
        const ax = TL.store.activePage().axes[0].id;
        const n = TL.store.addNodeToAxis(ax);
        TL.store.setField(n, 'title', '桌面端新建协同节点');
        return true;
      `);
      await sleep(400);

      // 手机端验证收到桌面端节点，再新增一个自己的节点
      const mobileAfterDesktop = await mobile.evaluate<{ view: string; hasNode: boolean; mobileNodeId: string }>(`
        const titles = Object.values(TL.store.project.nodes).map((n) => n.title);
        const ax = TL.store.activePage().axes[0].id;
        const mn = TL.store.addNodeToAxis(ax);
        TL.store.setField(mn, 'title', '手机端新建协同节点');
        return {
          view: TL.store.viewState.view,
          hasNode: titles.includes('桌面端新建协同节点'),
          mobileNodeId: mn,
        };
      `);
      assert.strictEqual(mobileAfterDesktop.hasNode, true, '桌面端修改应实时同步到手机端');
      assert.strictEqual(mobileAfterDesktop.view, 'vertical', '手机端视图方向必须独立于桌面端');

      await sleep(400);

      // 手机端上传 PNG 图片到自己的节点
      const uploadPng = makePng(24, 24, [40, 160, 220]);
      await mobile.evaluate(`
        const bytes = new Uint8Array(${JSON.stringify(Array.from(uploadPng))});
        const file = new File([bytes], 'mobile-photo.png', { type: 'image/png' });
        await TL.importer.importMediaFiles(${JSON.stringify(mobileAfterDesktop.mobileNodeId)}, [file]);
        return true;
      `);
      await sleep(500);

      // 桌面端验证收到手机端节点及流式媒体 URL，且渲染出的 <img> 加载完成
      const desktopCheck = await desktop.evaluate<{
        view: string;
        hasMobileNode: boolean;
        assetUrl: string | null;
        missingCount: number;
        imgLoaded: boolean;
        imgNaturalWidth: number;
      }>(`
        const nodes = Object.values(TL.store.project.nodes);
        const mobileNode = nodes.find((n) => n.title === '手机端新建协同节点');
        const assetId = mobileNode?.media?.[0]?.asset ?? null;
        if (mobileNode) TL.store.select(mobileNode.id);
        const assetUrl = assetId ? TL.assets.urlOf(assetId) : null;
        const missingCount = TL.assets.missingIds(TL.store.project).length;

        // 等待缩略图 img 加载
        let imgLoaded = false;
        let imgNaturalWidth = 0;
        for (let i = 0; i < 30; i++) {
          const imgs = Array.from(document.querySelectorAll('img')).filter((el) =>
            (el.getAttribute('src') || '').includes('/api/assets/project/')
          );
          const hit = imgs.find((el) => el.complete && el.naturalWidth > 0);
          if (hit) {
            imgLoaded = true;
            imgNaturalWidth = hit.naturalWidth;
            break;
          }
          await new Promise((r) => setTimeout(r, 50));
        }

        return {
          view: TL.store.viewState.view,
          hasMobileNode: Boolean(mobileNode),
          assetUrl,
          missingCount,
          imgLoaded,
          imgNaturalWidth,
        };
      `);
      assert.strictEqual(desktopCheck.view, 'horizontal', '桌面端视图方向必须独立于手机端');
      assert.strictEqual(desktopCheck.hasMobileNode, true, '手机端修改应实时同步到桌面端');
      assert.ok(
        desktopCheck.assetUrl && desktopCheck.assetUrl.startsWith('/api/assets/project/'),
        `桌面端应解析出流式媒体 URL，实际为 ${String(desktopCheck.assetUrl)}`
      );
      assert.strictEqual(desktopCheck.missingCount, 0, '服务端已托管素材不应被计入 missingIds');
      assert.strictEqual(desktopCheck.imgLoaded, true, '桌面端流式缩略图 <img> 应成功加载');
      assert.strictEqual(desktopCheck.imgNaturalWidth, 24, '桌面端流式缩略图 naturalWidth 应为 24');

      // 通过服务端保存（parentDir + folderName）到磁盘文件夹，校验 timeline.json、assets/* 与 projects.json
      const savedOk = await desktop.evaluate<boolean>(
        `return await TL.lanClient.saveServerProject(${JSON.stringify({ parentDir: tmpRoot, folderName: 'SampleProject' })});`
      );
      assert.strictEqual(savedOk, true);
      assert.strictEqual(fs.existsSync(path.join(projDir, 'timeline.json')), true);
      assert.strictEqual(fs.existsSync(path.join(tmpRoot, 'projects.json')), true);
      const assetFiles = fs.existsSync(path.join(projDir, 'assets'))
        ? fs.readdirSync(path.join(projDir, 'assets'))
        : [];
      assert.ok(assetFiles.length >= 1, '保存项目时应将上传的临时媒体归档到 assets/');

      // 新建空白项目，双端同步回到空白状态
      const resetOk = await desktop.evaluate<boolean>('return await TL.lanClient.newServerProject();');
      assert.strictEqual(resetOk, true);
      await sleep(350);
      const mobileAfterReset = await mobile.evaluate<number>('return Object.keys(TL.store.project.nodes).length;');
      assert.strictEqual(mobileAfterReset, 0, '新建项目应同步重置其他端为空白项目');

      // 重新打开已保存项目，双端同步恢复节点与媒体
      const reopenOk = await mobile.evaluate<boolean>(
        `return await TL.lanClient.openServerProject(${JSON.stringify(projDir)});`
      );
      assert.strictEqual(reopenOk, true);
      await sleep(350);
      const desktopAfterReopen = await desktop.evaluate<{ hasDesktopNode: boolean; hasMobileNode: boolean; assetCount: number }>(`
        const titles = Object.values(TL.store.project.nodes).map((n) => n.title);
        return {
          hasDesktopNode: titles.includes('桌面端新建协同节点'),
          hasMobileNode: titles.includes('手机端新建协同节点'),
          assetCount: Object.keys(TL.store.project.assets).length,
        };
      `);
      assert.strictEqual(desktopAfterReopen.hasDesktopNode, true);
      assert.strictEqual(desktopAfterReopen.hasMobileNode, true);
      assert.strictEqual(desktopAfterReopen.assetCount, 1);

      // 打开局域网扫码协作弹窗验证 SVG 二维码正常渲染
      await desktop.evaluate('document.getElementById("btn-collab")?.click(); return true;');
      await sleep(150);
      const qrOk = await desktop.evaluate<boolean>('return Boolean(document.querySelector(".collab-qr-svg path"));');
      assert.strictEqual(qrOk, true, '协作弹窗应渲染 SVG 二维码');

      assert.strictEqual(desktop.errors.length, 0, `桌面端报错：${desktop.errors.join(' | ')}`);
      assert.strictEqual(mobile.errors.length, 0, `移动端报错：${mobile.errors.join(' | ')}`);
    });
  });
} finally {
  await browser.close();
  await server.close();
  try {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  } catch {
    /* 忽略临时目录清理 */
  }
}

suite.finish();
