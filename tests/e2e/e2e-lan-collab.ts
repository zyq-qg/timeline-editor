/* v2.0.0 E2E：Node 局域网协作服务端（Token 鉴权、空白项目新建/保存/切换、Range 206 流式媒体、双端实时同步且视图独立）。
 *   node tests/e2e/e2e-lan-collab.ts
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch, sleep } from '../harness/cdp.ts';
import { createSuite, DIST_DIR, makePng } from '../harness/helpers.ts';
import { exportInputToPdf, exportInputToPng } from '../../src/server/headless-export.ts';
import { startLanServer } from '../../src/server/lan-server.ts';

const suite = createSuite('e2e-lan-collab');
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-lan-e2e-'));
const projDir = path.join(tmpRoot, 'SampleProject');
let server: Awaited<ReturnType<typeof startLanServer>> | null = null;
let strictServer: Awaited<ReturnType<typeof startLanServer>> | null = null;
let browser: Awaited<ReturnType<typeof launch>> | null = null;

try {
  const srv = await startLanServer({
    rootDir: tmpRoot,
    distDir: DIST_DIR,
    port: 0,
    host: '127.0.0.1',
  });
  server = srv;

  const strictSrv = await startLanServer({
    rootDir: tmpRoot,
    distDir: DIST_DIR,
    port: 0,
    host: '127.0.0.1',
    strictLocalToken: true,
  });
  strictServer = strictSrv;

  const br = await launch({});
  browser = br;
  await suite.section('auth-and-range', async () => {
    await suite.check('严格鉴权下未带 Token 返回 401 且支持 POST /api/auth 口令登录；默认本机 127.0.0.1 免口令直连且 Range 206 流式读取正常', async () => {
      const strictBase = `http://127.0.0.1:${strictSrv.port}`;
      const unauth = await fetch(`${strictBase}/api/session`);
      assert.strictEqual(unauth.status, 401, '未授权访问 API 必须返回 401');

      const badAuth = await fetch(`${strictBase}/api/auth`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token: 'WRONG000' }),
      });
      assert.strictEqual(badAuth.status, 401, '错误口令必须返回 401');

      const goodAuth = await fetch(`${strictBase}/api/auth`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token: strictSrv.token }),
      });
      assert.strictEqual(goodAuth.status, 200, '正确口令 POST /api/auth 应返回 200');
      assert.ok(goodAuth.headers.get('set-cookie')?.includes('tl_lan_token='), '登录成功应下发 HttpOnly Cookie');

      // 默认模式本机回环免口令直连
      const base = `http://127.0.0.1:${srv.port}`;
      const localRes = await fetch(`${base}/api/session`);
      assert.strictEqual(localRes.status, 200, '默认模式下本机 127.0.0.1 应免口令直连');
      const session = (await localRes.json()) as { rev: number; project: { meta: { title: string } } };
      assert.strictEqual(session.project.meta.title, '未命名项目');

      // 上传 PNG 并验证 Range 206
      const pngBytes = makePng(24, 24, [120, 180, 220]);
      const upRes = await fetch(
        `${base}/api/assets?scope=project&id=as_lan_1&name=pic.png&mime=image/png`,
        { method: 'POST', body: new Uint8Array(pngBytes) }
      );
      assert.strictEqual(upRes.status, 200);

      const rangeRes = await fetch(
        `${base}/api/assets/project/as_lan_1`,
        { headers: { range: 'bytes=0-15' } }
      );
      assert.strictEqual(rangeRes.status, 206);
      assert.strictEqual(rangeRes.headers.get('content-range'), `bytes 0-15/${pngBytes.length}`);
      const part = new Uint8Array(await rangeRes.arrayBuffer());
      assert.strictEqual(part.length, 16);

      // 字体端点支持 ETag 与 304 Not Modified 缓存复用
      const fontBytes = new Uint8Array([0x77, 0x4f, 0x46, 0x32, 0x00, 0x01, 0x02, 0x03]);
      const upFont = await fetch(`${base}/api/fonts?file=TestLan.woff2`, {
        method: 'POST',
        body: fontBytes,
      });
      assert.strictEqual(upFont.status, 200);
      const getFont1 = await fetch(`${base}/api/fonts/TestLan.woff2`);
      assert.strictEqual(getFont1.status, 200);
      const etag = getFont1.headers.get('etag');
      assert.ok(etag, '字体 GET 响应应包含 ETag 缓存头');
      const getFont304 = await fetch(`${base}/api/fonts/TestLan.woff2`, {
        headers: { 'if-none-match': etag! },
      });
      assert.strictEqual(getFont304.status, 304, '命中 If-None-Match 应返回 304 Not Modified');
    });
  });

  await suite.section('realtime-sync', async () => {
    await suite.check('双端（桌面免口令 + 手机视口）工作空间自动就绪、实时同步编辑与并发合并、视图独立、跨设备媒体流式加载及服务端保存/重开', async () => {
      const localEntryUrl = `http://127.0.0.1:${srv.port}/`;
      const mobileEntryUrl = `http://127.0.0.1:${srv.port}/?token=${srv.token}`;
      const desktop = await br.newPage(localEntryUrl);
      const mobile = await br.newPage(mobileEntryUrl);
      await mobile.call('Emulation.setDeviceMetricsOverride', {
        width: 390,
        height: 844,
        deviceScaleFactor: 2,
        mobile: true,
      });

      await desktop.evaluate('await TL.readyPromise; return true;');
      await mobile.evaluate('await TL.readyPromise; return true;');
      await sleep(300);

      // 服务端模式下自动连接程序根目录：status === ready 且不弹「选择应用根目录」横幅
      const wsStatus = await desktop.evaluate<{ status: string; isServerManaged: boolean; bannerHidden: boolean; savedOk: boolean }>(`
        const banner = document.getElementById('workspace-banner');
        const savedOk = await TL.workspace.saveSettings((d) => { d.preferences.assetThresholdMb = 64; });
        return {
          status: TL.workspace.status,
          isServerManaged: TL.workspace.isServerManaged,
          bannerHidden: Boolean(banner?.hidden),
          savedOk,
        };
      `);
      assert.strictEqual(wsStatus.status, 'ready', '服务端模式下工作空间必须自动 ready');
      assert.strictEqual(wsStatus.isServerManaged, true);
      assert.strictEqual(wsStatus.bannerHidden, true, '服务端模式下绝不能弹出选择根目录横幅');
      assert.strictEqual(wsStatus.savedOk, true, '服务端模式下设置应直接持久化到根目录 settings.json');
      assert.strictEqual(fs.existsSync(path.join(tmpRoot, 'settings.json')), true);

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

  await suite.section('cli-export', async () => {
    await suite.check('CLI md2png 与 md2pdf 在隔离临时根目录中将 Markdown 文件转为有效 PNG 与 PDF', async () => {
      // 隔离到临时目录，绝不以仓库根作为导出服务的 rootDir
      const isolatedRoot = path.join(tmpRoot, 'cli-export-root');
      fs.cpSync(DIST_DIR, path.join(isolatedRoot, 'dist'), { recursive: true });

      const mdPath = path.join(isolatedRoot, 'sample.md');
      const pngOut = path.join(isolatedRoot, 'sample.png');
      const pdfOut = path.join(isolatedRoot, 'sample.pdf');
      fs.writeFileSync(
        mdPath,
        '# 启程\n- 时刻：2026-01\n\n开启全新的时间轴故事板。\n\n## 里程碑\n完成局域网协作与命令行导出。\n',
        'utf8'
      );

      const pngRes = await exportInputToPng({
        inputPath: mdPath,
        outputPath: pngOut,
        scale: 1,
        rootDir: isolatedRoot,
      });
      assert.strictEqual(fs.existsSync(pngOut), true);
      assert.ok(pngRes.width > 100 && pngRes.height > 100);
      const pngHead = fs.readFileSync(pngOut).subarray(0, 8);
      assert.deepStrictEqual(
        Array.from(pngHead),
        [137, 80, 78, 71, 13, 10, 26, 10],
        'md2png 产物必须具备合法 PNG 文件头'
      );

      const pdfRes = await exportInputToPdf({
        inputPath: mdPath,
        outputPath: pdfOut,
        rootDir: isolatedRoot,
      });
      assert.strictEqual(fs.existsSync(pdfOut), true);
      assert.ok(pdfRes.bytes > 1000);
      const pdfHead = fs.readFileSync(pdfOut).subarray(0, 5).toString('ascii');
      assert.strictEqual(pdfHead, '%PDF-', 'md2pdf 产物必须具备合法 PDF 文件头');
    });
  });

  await suite.section('knowledge-and-conflicts', async () => {
    await suite.check('知识库重载无自激 PUT 回环、纯选择不触发整库写盘，且他端 project-switched 不静默覆盖本机脏编辑', async () => {
      const guardPage = await browser!.newPage(`http://127.0.0.1:${server!.port}/`);
      await guardPage.evaluate('await TL.readyPromise; return true;');
      await sleep(250);

      const sessionInfo = await guardPage.evaluate<{ collabVisible: boolean }>(`
        return { collabVisible: !document.getElementById('btn-collab')?.hidden };
      `);
      assert.strictEqual(sessionInfo.collabVisible, true, '服务端模式下「协作」按钮应可见');

      // 1. 知识库重载后静置窗口内 PUT 净增为 0
      const kbLoop = await guardPage.evaluate<{ delta: number }>(`
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        let count = 0;
        const origFetch = window.fetch.bind(window);
        window.fetch = (input, init) => {
          const url = typeof input === 'string' ? input : (input && input.url) || '';
          const method = (init && init.method) || (typeof input === 'object' && input && 'method' in input ? input.method : 'GET');
          if (url.includes('/api/knowledge') && String(method).toUpperCase() === 'PUT') count++;
          return origFetch(input, init);
        };
        try {
          TL.knowledgeStore.load(TL.knowledgeStore.data);
          await sleep(900);
          const first = count;
          await sleep(1400);
          return { delta: count - first };
        } finally {
          window.fetch = origFetch;
        }
      `);
      assert.strictEqual(kbLoop.delta, 0, '知识库加载后无编辑时不得出现自激 PUT 回环');

      // 2. 纯选择操作不触发 PUT /api/knowledge
      const selectPut = await guardPage.evaluate<number>(`
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        let count = 0;
        const origFetch = window.fetch.bind(window);
        window.fetch = (input, init) => {
          const url = typeof input === 'string' ? input : (input && input.url) || '';
          const method = (init && init.method) || (typeof input === 'object' && input && 'method' in input ? input.method : 'GET');
          if (url.includes('/api/knowledge') && String(method).toUpperCase() === 'PUT') count++;
          return origFetch(input, init);
        };
        try {
          await sleep(700);
          count = 0;
          TL.knowledgeStore.select(null);
          await sleep(800);
          return count;
        } finally {
          window.fetch = origFetch;
        }
      `);
      assert.strictEqual(selectPut, 0, '资料库纯选择态变更不得触发整库持久化 PUT');

      // 3. 本地有未保存编辑时，他端新建项目触发 project-switched 不得无提示覆盖本机标题
      const switchRes = await guardPage.evaluate<{ dirtyBefore: boolean; titleAfter: string }>(`
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        TL.store.setProjectTitle('本机尚未保存的重要修改');
        const dirtyBefore = TL.store.isDirty();
        await fetch('/api/projects/new', { method: 'POST' });
        await sleep(450);
        return { dirtyBefore, titleAfter: TL.store.project.meta.title };
      `);
      assert.strictEqual(switchRes.dirtyBefore, true);
      assert.strictEqual(switchRes.titleAfter, '本机尚未保存的重要修改');
      assert.strictEqual(guardPage.errors.length, 0, `页面脚本报错：${guardPage.errors.join(' | ')}`);
    });
  });
} finally {
  await browser?.close();
  await server?.close();
  await strictServer?.close();
  try {
    fs.rmSync(tmpRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    /* 忽略临时目录清理 */
  }
}

suite.finish();
