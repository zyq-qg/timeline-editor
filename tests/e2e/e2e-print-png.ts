/* 第 4 阶段 E2E：打印大纲预览 / PDF 文字流 / 方案 A Canvas 2D 导出 PNG。
 *   node tests/e2e/e2e-print-png.ts
 *   node tests/e2e/e2e-print-png.ts --section=print,png */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { launch, sleep, type CdpPage } from '../harness/cdp.ts';
import {
  DIST_INDEX_URL,
  DOWNLOADS_DIR,
  attachBrowser,
  createSuite,
  decodePng,
  makePng,
  pdfTextStreams,
  type BrowserHelper,
} from '../harness/helpers.ts';

const suite = createSuite('e2e-print-png');
const PNG_DOWNLOAD_DIR = path.join(DOWNLOADS_DIR, 'e2e-print-png');

async function waitForAppReady(page: CdpPage, helper: BrowserHelper): Promise<void> {
  await helper.waitFor('!!(window.TL && TL.readyPromise && TL.store && TL.print && TL.png)', 'TL 初始化');
  await page.evaluate('await TL.readyPromise; return true;');
}

async function setupRichPrintProject(
  page: CdpPage,
  colorPngBytes: readonly number[],
): Promise<{
  pageId: string;
  axis1Id: string;
  axis2Id: string;
  nodeA: string;
  nodeA1: string;
  nodeA11: string;
  nodeB: string;
}> {
  return page.evaluate(`
    const s = TL.store;
    TL.assets.clear();
    s.reset();
    s.setProjectTitle('打印与导出测试项目');
    const pageId = s.activePage().id;
    const axis1Id = s.activePage().axes[0].id;
    s.setAxisTitle(axis1Id, '主时间轴');

    const nodeA = s.addNodeToAxis(axis1Id);
    s.setField(nodeA, 'title', '主干节点甲');
    s.setField(nodeA, 'time', '2026-03-01 09:30');
    s.setField(
      nodeA,
      'body',
      '这是一段较长的中文与English混排正文，用于验证缩进大纲与方案A折行绘制效果，包含超长单词 supercalifragilisticexpialidocious。\\n第二行补充说明。'
    );
    s.setField(nodeA, 'color', '#d94848');

    // 已关联彩色图片（embed）
    const pngBytes = new Uint8Array(${JSON.stringify(colorPngBytes)});
    TL.assets.adopt('as_embed_color', pngBytes, 'image/png');
    s.addAsset(
      { id: 'as_embed_color', name: 'color-card.png', mime: 'image/png', mode: 'embed', size: pngBytes.length },
      nodeA
    );
    s.setMediaCaption(nodeA, 0, '彩色嵌入配图');

    // 子节点与孙节点 + 未关联路径素材（path，不调用 assets.adopt）
    const nodeA1 = s.addChild(nodeA);
    s.setField(nodeA1, 'title', '子节点甲-1');
    s.setField(nodeA1, 'time', '10:15');
    s.setField(nodeA1, 'body', '子级正文说明');
    s.addAsset(
      { id: 'as_missing_path', name: 'missing-photo.png', mime: 'image/png', mode: 'path', path: 'Z:\\\\not-found\\\\missing-photo.png', size: 2048 },
      nodeA1
    );

    const nodeA11 = s.addChild(nodeA1);
    s.setField(nodeA11, 'title', '孙节点甲-1-1');

    // 第二条轴与链接
    const axis2Id = s.addAxis(pageId, '副时间轴');
    const nodeB = s.addNodeToAxis(axis2Id);
    s.setField(nodeB, 'title', '副轴节点乙');
    s.setField(nodeB, 'body', '第二条轴上的记录');

    s.addLink(nodeA, { type: 'web', target: 'https://example.com/timeline', label: '参考网站' });
    s.addLink(nodeA, { type: 'node', target: nodeB, label: '跳转到乙' });

    s.select(null);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return { pageId, axis1Id, axis2Id, nodeA, nodeA1, nodeA11, nodeB };
  `);
}

fs.rmSync(PNG_DOWNLOAD_DIR, { recursive: true, force: true });
fs.mkdirSync(PNG_DOWNLOAD_DIR, { recursive: true });

const browser = await launch({ downloadPath: PNG_DOWNLOAD_DIR });
try {
  const page = await browser.newPage(DIST_INDEX_URL);
  const helper = attachBrowser(browser, page);
  await waitForAppReady(page, helper);

  // 高对比暖红彩色渐变图，便于验证 PNG 像素颜色
  const colorPng = makePng(180, 120, [235, 50, 40]);
  const colorPngBytes = Array.from(colorPng);

  /* ================================================================= */
  /* 1. print：范围弹窗三选项、#print-root 缩进大纲、PDF 文字流、关闭    */
  /* ================================================================= */
  await suite.section('print', async () => {
    await suite.check('打印范围弹窗三选项：默认全页轴、仅勾选轴且 0 勾禁用确定、单选节点导出子树', async () => {
      const ids = await setupRichPrintProject(page, colorPngBytes);

      // 1) 未选中节点时打开打印弹窗：不应出现「只导出选中节点」选项，默认选中 page
      await helper.click('#btn-print');
      await helper.waitFor('!!document.querySelector(".overlay .choice-list")', '打印范围弹窗');

      const noSelInfo = await page.evaluate<{
        pageChecked: boolean;
        hasNodeScope: boolean;
        axisChecks: number;
        primaryDisabledInitial: boolean;
      }>(`
        const pageRadio = document.querySelector('input[name="print-scope"][value="page"]');
        const nodeRadio = document.querySelector('input[name="print-scope"][value="node"]');
        const checks = document.querySelectorAll('.check-list input[type="checkbox"]');
        const primary = document.querySelector('.dialog .btn-primary');
        return {
          pageChecked: Boolean(pageRadio?.checked),
          hasNodeScope: Boolean(nodeRadio),
          axisChecks: checks.length,
          primaryDisabledInitial: Boolean(primary?.disabled),
        };
      `);
      assert.strictEqual(noSelInfo.pageChecked, true, '默认应选中当前页全部时间轴');
      assert.strictEqual(noSelInfo.hasNodeScope, false, '未选中节点时不应显示单节点子树选项');
      assert.strictEqual(noSelInfo.axisChecks, 2, '应列出当前页两条时间轴供勾选');
      assert.strictEqual(noSelInfo.primaryDisabledInitial, false);

      // 2) 切换到「只导出勾选的时间轴」且全部取消勾选 -> 确定按钮禁用；保留 1 条轴可正常生成
      const axesScopeRes = await page.evaluate<{
        disabledWhenZero: boolean;
        enabledWhenOne: boolean;
      }>(`
        const axesRadio = document.querySelector('input[name="print-scope"][value="axes"]');
        axesRadio.checked = true;
        axesRadio.dispatchEvent(new Event('change', { bubbles: true }));
        const checks = Array.from(document.querySelectorAll('.check-list input[type="checkbox"]'));
        for (const c of checks) {
          c.checked = false;
          c.dispatchEvent(new Event('change', { bubbles: true }));
        }
        const primary = document.querySelector('.dialog .btn-primary');
        const disabledWhenZero = Boolean(primary?.disabled);
        checks[0].checked = true;
        checks[0].dispatchEvent(new Event('change', { bubbles: true }));
        const enabledWhenOne = !primary?.disabled;
        return { disabledWhenZero, enabledWhenOne };
      `);
      assert.strictEqual(axesScopeRes.disabledWhenZero, true, '0 勾时必须禁用生成打印视图按钮');
      assert.strictEqual(axesScopeRes.enabledWhenOne, true, '勾选 1 条轴后按钮应恢复可用');

      await helper.click('.dialog .btn-primary');
      await helper.waitFor('document.getElementById("print-preview").hidden === false', '仅勾选轴预览');
      const onlyOneAxis = await page.evaluate<{ axisTitles: string[]; nodeCount: number }>(`
        return {
          axisTitles: Array.from(document.querySelectorAll('#print-root .print-axis-title')).map(el => el.textContent ?? ''),
          nodeCount: document.querySelectorAll('#print-root .print-node').length,
        };
      `);
      assert.deepStrictEqual(onlyOneAxis.axisTitles, ['主时间轴']);
      assert.strictEqual(onlyOneAxis.nodeCount, 3, '主时间轴含 3 级节点');

      // 点「返回编辑」关闭预览
      await helper.click('#btn-print-back');
      await helper.waitFor('document.getElementById("print-preview").hidden === true', '返回编辑关闭预览');

      // 3) 单选节点 nodeA 时打开弹窗 -> 出现「只导出选中节点及其子节点」选项并校验子树范围
      await page.evaluate(`TL.store.select(${JSON.stringify(ids.nodeA)}); return true;`);
      await helper.click('#btn-print');
      await helper.waitFor('!!document.querySelector(".overlay .choice-list")', '单选节点打印范围弹窗');

      const nodeScopeInfo = await page.evaluate<{
        hasNodeRadio: boolean;
        radioLabel: string;
      }>(`
        const radio = document.querySelector('input[name="print-scope"][value="node"]');
        const label = radio?.closest('label')?.textContent ?? '';
        if (radio) {
          radio.checked = true;
          radio.dispatchEvent(new Event('change', { bubbles: true }));
        }
        return { hasNodeRadio: Boolean(radio), radioLabel: label };
      `);
      assert.strictEqual(nodeScopeInfo.hasNodeRadio, true, '单选节点时应出现只导出选中节点选项');
      assert.match(nodeScopeInfo.radioLabel, /只导出选中的节点.*及其子节点/);

      await helper.click('.dialog .btn-primary');
      await helper.waitFor('document.getElementById("print-preview").hidden === false', '单节点子树预览');
      const subtreeInfo = await page.evaluate<{
        axes: number;
        hasPrintRootList: boolean;
        titles: string[];
      }>(`
        return {
          axes: document.querySelectorAll('#print-root .print-axis').length,
          hasPrintRootList: Boolean(document.querySelector('#print-root > ol.print-nodes.print-root')),
          titles: Array.from(document.querySelectorAll('#print-root .print-node-title')).map(el => el.textContent ?? ''),
        };
      `);
      assert.strictEqual(subtreeInfo.axes, 0, '只导出选中节点时不应渲染轴标题容器');
      assert.strictEqual(subtreeInfo.hasPrintRootList, true);
      assert.deepStrictEqual(subtreeInfo.titles, ['主干节点甲', '子节点甲-1', '孙节点甲-1-1']);

      // 按 Esc 关闭预览
      await helper.press('Escape');
      await helper.waitFor('document.getElementById("print-preview").hidden === true', 'Esc 关闭打印预览');
    });

    await suite.check('全页打印预览 #print-root 缩进大纲 DOM 完整且 print 媒体生成的 PDF 含真实文字流', async () => {
      await setupRichPrintProject(page, colorPngBytes);
      await helper.click('#btn-print');
      await helper.waitFor('!!document.querySelector(".overlay .choice-list")', '打开打印弹窗');
      await helper.click('.dialog .btn-primary');
      await helper.waitFor('document.getElementById("print-preview").hidden === false', '打开全屏打印预览');
      await sleep(150);

      const dom = await page.evaluate<{
        isPrintingBody: boolean;
        projectTitle: string;
        axisTitles: string[];
        nodeCount: number;
        nestedChildCount: number;
        branchColor: string;
        childBranchColor: string;
        childBorderLeft: string;
        times: string[];
        bodies: string[];
        imgCount: number;
        imgNaturalW: number;
        missingTexts: string[];
        linkTexts: string[];
        editableCount: number;
      }>(`
        const root = document.getElementById('print-root');
        const rootNode = root.querySelector('.print-node');
        const childList = rootNode?.querySelector(':scope > ol.print-children');
        const childNode = childList?.querySelector(':scope > li.print-node');
        const img = root.querySelector('.print-figure img');
        return {
          isPrintingBody: document.body.classList.contains('is-printing'),
          projectTitle: root.querySelector('.print-title')?.textContent ?? '',
          axisTitles: Array.from(root.querySelectorAll('.print-axis-title')).map(el => el.textContent ?? ''),
          nodeCount: root.querySelectorAll('.print-node').length,
          nestedChildCount: root.querySelectorAll('.print-node .print-children .print-node').length,
          branchColor: rootNode ? rootNode.style.getPropertyValue('--branch').trim() : '',
          childBranchColor: childNode ? childNode.style.getPropertyValue('--branch').trim() : '',
          childBorderLeft: childList ? getComputedStyle(childList).borderLeftWidth + ' ' + getComputedStyle(childList).borderLeftStyle : '',
          times: Array.from(root.querySelectorAll('.print-node-time')).map(el => el.textContent ?? ''),
          bodies: Array.from(root.querySelectorAll('.print-node-body')).map(el => el.textContent ?? ''),
          imgCount: root.querySelectorAll('.print-figure img').length,
          imgNaturalW: img ? img.naturalWidth : 0,
          missingTexts: Array.from(root.querySelectorAll('.print-missing')).map(el => el.textContent ?? ''),
          linkTexts: Array.from(root.querySelectorAll('.print-links li')).map(el => el.textContent ?? ''),
          editableCount: root.querySelectorAll('input, textarea, select, button').length,
        };
      `);

      assert.strictEqual(dom.isPrintingBody, true);
      assert.strictEqual(dom.projectTitle, '打印与导出测试项目');
      assert.deepStrictEqual(dom.axisTitles, ['主时间轴', '副时间轴']);
      assert.strictEqual(dom.nodeCount, 4);
      assert.strictEqual(dom.nestedChildCount, 2, '应包含二级和三级嵌套子节点');
      assert.strictEqual(dom.branchColor, '#d94848');
      assert.strictEqual(dom.childBranchColor, '#d94848', '子节点应继承父节点 --branch 分支色');
      assert.match(dom.childBorderLeft, /^2px solid/, '子节点列表应绘制 2px 分支竖线');
      assert.ok(dom.times.includes('2026-03-01 09:30'));
      assert.ok(dom.times.includes('10:15'));
      assert.ok(dom.bodies.some((b) => b.includes('第一段') || b.includes('第二行补充说明')));
      assert.strictEqual(dom.imgCount, 1);
      assert.strictEqual(dom.imgNaturalW, 180, '已关联图片应正常加载显示');
      assert.strictEqual(dom.missingTexts.length, 1);
      assert.match(dom.missingTexts[0] ?? '', /素材未关联：missing-photo\.png/);
      assert.ok(dom.linkTexts.some((t) => t.includes('参考网站（网页）')));
      assert.ok(dom.linkTexts.some((t) => t.includes('跳转到乙（节点）')));
      assert.strictEqual(dom.editableCount, 0, '打印视图不得含编辑表单控件');

      // 切换 print 媒体并验证 Page.printToPDF 含真实文字流
      await page.setMedia('print');
      try {
        const mediaVisible = await page.evaluate<boolean>(`
          return getComputedStyle(document.getElementById('topbar')).display === 'none' &&
            getComputedStyle(document.querySelector('.print-toolbar')).display === 'none' &&
            getComputedStyle(document.getElementById('print-root')).display !== 'none';
        `);
        assert.strictEqual(mediaVisible, true, 'print 媒体下顶栏与预览工具条应隐藏，仅保留 #print-root');

        const { data } = await page.call<{ data: string }>('Page.printToPDF', {
          printBackground: true,
          preferCSSPageSize: true,
        });
        const pdfBuf = Buffer.from(data, 'base64');
        const stats = pdfTextStreams(pdfBuf);
        assert.ok(pdfBuf.length > 10000, `PDF 字节数过小：${pdfBuf.length}`);
        assert.ok(stats.pages >= 1, `PDF 页数应至少为 1，实际：${stats.pages}`);
        assert.ok(stats.withText >= 1, `PDF 应包含真实文字操作符流（Tj/TJ），实际：${JSON.stringify(stats)}`);
      } finally {
        await page.setMedia('');
      }

      // Esc 关闭预览
      await helper.press('Escape');
      await helper.waitFor('document.getElementById("print-preview").hidden === true && !document.body.classList.contains("is-printing")', 'Esc 关闭打印预览');
    });

    assert.deepStrictEqual(page.errors, [], 'print 节不应产生页面错误');
  });

  /* ================================================================= */
  /* 2. png：方案 A Canvas 2D 直接绘制、像素与缩放上限保护              */
  /* ================================================================= */
  await suite.section('png', async () => {
    await suite.check('方案 A Canvas 2D 导出 PNG：白底四角、文字/分支色/彩色图片像素与缺失素材占位平稳绘制', async () => {
      await setupRichPrintProject(page, colorPngBytes);

      // 1) 直接调用 TL.png.exportOutlineToPng
      const exported = await page.evaluate<{
        width: number;
        height: number;
        scale: number;
        fileName: string;
        b64: string;
      }>(`
        const res = await TL.png.exportOutlineToPng({
          store: TL.store,
          assets: TL.assets,
          scope: { mode: 'page', pageId: TL.store.activePage().id },
          getTypography: () => TL.workspace.getSettings().typography.roles,
          getFontFamilyForRole: (r) => TL.fonts.getFontFamilyForRole(r),
          scale: 1,
        });
        let bin = '';
        const chunk = 0x8000;
        for (let i = 0; i < res.bytes.length; i += chunk) {
          bin += String.fromCharCode(...res.bytes.subarray(i, i + chunk));
        }
        return {
          width: res.width,
          height: res.height,
          scale: res.scale,
          fileName: res.fileName,
          b64: btoa(bin),
        };
      `);

      assert.strictEqual(exported.scale, 1);
      assert.strictEqual(exported.width, 856);
      assert.ok(exported.height > 400 && exported.height < 16000, `导出高度异常：${exported.height}`);
      assert.match(exported.fileName, /打印与导出测试项目\.png$/);

      const pngBuf = Buffer.from(exported.b64, 'base64');
      assert.deepStrictEqual(
        Array.from(pngBuf.subarray(0, 8)),
        [137, 80, 78, 71, 13, 10, 26, 10],
        '必须产出标准 PNG 文件头',
      );

      const decoded = decodePng(pngBuf);
      assert.strictEqual(decoded.width, exported.width);
      assert.strictEqual(decoded.height, exported.height);

      // 四角背景必须是纯白 [255, 255, 255]
      assert.deepStrictEqual(decoded.at(0, 0), [255, 255, 255], '左上角应为纯白');
      assert.deepStrictEqual(decoded.at(decoded.width - 1, 0), [255, 255, 255], '右上角应为纯白');
      assert.deepStrictEqual(decoded.at(0, decoded.height - 1), [255, 255, 255], '左下角应为纯白');
      assert.deepStrictEqual(decoded.at(decoded.width - 1, decoded.height - 1), [255, 255, 255], '右下角应为纯白');

      // 统计内部像素：暗色文字、分支色/彩色图片像素、浅灰占位底色
      let darkTextPixels = 0;
      let warmColorPixels = 0;
      for (let y = 0; y < decoded.height; y += 2) {
        for (let x = 0; x < decoded.width; x += 2) {
          const [r, g, b] = decoded.at(x, y);
          if (r < 180 && g < 180 && b < 180) {
            darkTextPixels++;
          }
          // 嵌入彩色图 [235, 50, 40] 与分支色 #d94848 均偏暖红（高 R 低 G/B）
          if (r > 130 && r - g > 60 && r - b > 60) {
            warmColorPixels++;
          }
        }
      }
      assert.ok(darkTextPixels > 200, `应包含足够文字/边框非白像素，实际采样点数：${darkTextPixels}`);
      assert.ok(warmColorPixels > 200, `应包含分支色与嵌入彩色图片像素，实际采样点数：${warmColorPixels}`);

      // 2) 通过 #btn-print-png 按钮触发真实下载并校验磁盘 PNG
      for (const old of fs.readdirSync(PNG_DOWNLOAD_DIR)) {
        fs.rmSync(path.join(PNG_DOWNLOAD_DIR, old), { force: true });
      }
      await page.evaluate(`TL.print.show({ mode: 'page', pageId: TL.store.activePage().id }); return true;`);
      await helper.waitFor('document.getElementById("print-preview").hidden === false', '显示打印预览');
      await helper.click('#btn-print-png');
      await helper.waitFor('/已导出 .*\\.png/.test(document.getElementById("toast")?.textContent ?? "")', 'PNG 导出完成提示', 8000);

      let downloadedFile: string | undefined;
      for (let i = 0; i < 60; i++) {
        const files = fs.readdirSync(PNG_DOWNLOAD_DIR);
        downloadedFile = files.find((f) => f.endsWith('.png') && !f.endsWith('.crdownload'));
        if (downloadedFile) break;
        await sleep(80);
      }
      assert.ok(downloadedFile, '点击 #btn-print-png 应下载 .png 文件');
      const diskPng = fs.readFileSync(path.join(PNG_DOWNLOAD_DIR, downloadedFile));
      const diskDecoded = decodePng(diskPng);
      assert.strictEqual(diskDecoded.width, 856 * 2, '按钮导出默认按 2 倍倍率绘制');
      assert.deepStrictEqual(diskDecoded.at(0, 0), [255, 255, 255]);

      await helper.click('#btn-print-back');
      await helper.waitFor('document.getElementById("print-preview").hidden === true', '关闭打印预览');
    });

    await suite.check('超大逻辑尺寸与高倍率触发 16000px / 6000 万像素上限自动降倍率保护', async () => {
      await setupRichPrintProject(page, colorPngBytes);

      // 1) 传入高 scale=30：856*30 > 16000 且像素超 6000 万，应自动降倍率
      const highScaleRes = await page.evaluate<{
        width: number;
        height: number;
        scale: number;
        pixels: number;
      }>(`
        const res = await TL.png.exportOutlineToPng({
          store: TL.store,
          assets: TL.assets,
          scope: { mode: 'page', pageId: TL.store.activePage().id },
          scale: 30,
        });
        return {
          width: res.width,
          height: res.height,
          scale: res.scale,
          pixels: res.width * res.height,
        };
      `);
      assert.ok(highScaleRes.scale < 30, `高倍率应被自动下调，实际 scale=${highScaleRes.scale}`);
      assert.ok(highScaleRes.width <= 16000 && highScaleRes.height <= 16000, '边长不得超过 16000px');
      assert.ok(highScaleRes.pixels <= 60_000_000, `总像素不得超过 6000 万，实际：${highScaleRes.pixels}`);

      // 2) 铺设超长多节点大纲（逻辑高度 > 8500px），默认 scale=2 下触发 16000px 单边上限降倍率
      const tallRes = await page.evaluate<{
        width: number;
        height: number;
        scale: number;
        pixels: number;
        sig: number[];
      }>(`
        const s = TL.store;
        s.reset();
        const ax = s.activePage().axes[0].id;
        s.batch('铺设超长大纲', () => {
          for (let i = 0; i < 110; i++) {
            const id = s.addNodeToAxis(ax);
            s.setField(id, 'title', '超长测试节点 ' + i);
            s.setField(id, 'time', '2026-' + String((i % 12) + 1).padStart(2, '0'));
            s.setField(id, 'body', '第一行补充描述内容，用于拉高整图逻辑高度。\\n第二行补充描述内容，确保超过八千五百逻辑像素。');
          }
        });
        const res = await TL.png.exportOutlineToPng({
          store: s,
          assets: TL.assets,
          scope: { mode: 'page', pageId: s.activePage().id },
          scale: 2,
        });
        return {
          width: res.width,
          height: res.height,
          scale: res.scale,
          pixels: res.width * res.height,
          sig: Array.from(res.bytes.subarray(0, 8)),
        };
      `);
      assert.ok(tallRes.scale < 2, `超长逻辑高度在 scale=2 时应触发降倍率保护，实际 scale=${tallRes.scale}`);
      assert.ok(tallRes.height <= 16000, `超长图高度应被限制在 16000px 以内，实际：${tallRes.height}`);
      assert.ok(tallRes.pixels <= 60_000_000, `超长图总像素应 <= 6000 万，实际：${tallRes.pixels}`);
      assert.deepStrictEqual(tallRes.sig, [137, 80, 78, 71, 13, 10, 26, 10]);
    });

    await suite.check('BUG-P2-12(a)：110 节点 × 12 行正文缩至 0.5x 仍超 16000px 时显式 reject 中文超限错误', async () => {
      const errMsg = await page.evaluate<string>(`
        const s = TL.store;
        TL.assets.clear();
        s.reset();
        const ax = s.activePage().axes[0].id;
        const body = Array.from({ length: 12 }, (_, k) => '第 ' + (k + 1) + ' 行超高内容用于触发 16000 像素单边上限拦截').join('\\n');
        s.batch('铺设超高大纲', () => {
          for (let i = 0; i < 110; i++) {
            const id = s.addNodeToAxis(ax);
            s.setField(id, 'title', '超高节点 ' + i);
            s.setField(id, 'body', body);
          }
        });
        try {
          const res = await TL.png.exportOutlineToPng({
            store: s,
            assets: TL.assets,
            scope: { mode: 'page', pageId: s.activePage().id },
            scale: 2,
          });
          return 'UNEXPECTED_OK:' + res.height;
        } catch (err) {
          return err instanceof Error ? err.message : String(err);
        }
      `);
      assert.match(errMsg, /16000|上限|过高/);
      assert.ok(!errMsg.startsWith('UNEXPECTED_OK:'), `不应放行超高导出：${errMsg}`);
    });

    await suite.check('BUG-P2-12(b)：12 张大图片传 resize 选项给 createImageBitmap 且并发解码峰值 <= 4', async () => {
      const bigPng = Array.from(makePng(800, 600, [40, 120, 200]));
      const info = await page.evaluate<{
        totalCalls: number;
        maxInFlight: number;
        allTwoArgs: boolean;
        allResized: boolean;
      }>(`
        const s = TL.store;
        TL.assets.clear();
        s.reset();
        const ax = s.activePage().axes[0].id;
        const bytes = new Uint8Array(${JSON.stringify(bigPng)});
        for (let i = 0; i < 12; i++) {
          const id = s.addNodeToAxis(ax);
          s.setField(id, 'title', '图节点 ' + i);
          const aid = 'as_big_' + i;
          TL.assets.adopt(aid, bytes, 'image/png');
          s.addAsset({ id: aid, name: 'big-' + i + '.png', mime: 'image/png', mode: 'embed', size: bytes.length }, id);
        }

        const origCib = window.createImageBitmap;
        let inFlight = 0;
        let maxInFlight = 0;
        let totalCalls = 0;
        let allTwoArgs = true;
        let allResized = true;
        window.createImageBitmap = async function (...args) {
          totalCalls++;
          if (args.length !== 2 || !args[1] || !args[1].resizeWidth || !args[1].resizeHeight) {
            allTwoArgs = false;
          } else if (args[1].resizeWidth > 392 || args[1].resizeHeight > 272) {
            allResized = false;
          }
          inFlight++;
          if (inFlight > maxInFlight) maxInFlight = inFlight;
          await new Promise((r) => setTimeout(r, 15));
          try {
            return await origCib.apply(this, args);
          } finally {
            inFlight--;
          }
        };

        try {
          await TL.png.exportOutlineToPng({
            store: s,
            assets: TL.assets,
            scope: { mode: 'page', pageId: s.activePage().id },
            scale: 2,
          });
        } finally {
          window.createImageBitmap = origCib;
        }
        return { totalCalls, maxInFlight, allTwoArgs, allResized };
      `);
      assert.strictEqual(info.totalCalls, 12);
      assert.ok(info.maxInFlight <= 4, `并发解码峰值应 <= 4，实际：${info.maxInFlight}`);
      assert.strictEqual(info.allTwoArgs, true, '每次 createImageBitmap 必须传入 2 个参数含 resize 选项');
      assert.strictEqual(info.allResized, true, 'resize 目标尺寸不应超过 2x 缩略图上限 392×272');
    });

    await suite.check('次要弱点 #1：3500 层深链打印视图渲染与 PNG 布局显式栈不爆栈', async () => {
      const res = await page.evaluate<{ printNodes: number; pngError: string }>(`
        // 用独立 store + 扁平 JSON 构造 3500 层深链，避免主画布挂载 3500 层实时 DOM 触发 Blink 布局卡顿
        const nodes = {};
        for (let i = 0; i < 3500; i++) {
          const id = 'nd_deep_' + i;
          nodes[id] = {
            id,
            title: '深度 ' + i,
            body: '',
            time: '',
            color: '',
            media: [],
            links: [],
            children: i + 1 < 3500 ? ['nd_deep_' + (i + 1)] : [],
          };
        }
        const deepRaw = {
          format: 'timeline-editor',
          version: 4,
          meta: { title: '深链测试', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
          viewState: { view: 'vertical', activePage: 'pg_deep', connector: 'curve', collapsed: {} },
          assets: {},
          pages: [{ id: 'pg_deep', title: '深页', axes: [{ id: 'ax_deep', title: '深轴', nodes: ['nd_deep_0'] }], unfiled: [] }],
          nodes,
        };
        const deepStore = TL.core.createStore();
        deepStore.load(deepRaw);

        const detached = document.createElement('div');
        TL.print.renderTo(detached, deepStore, { mode: 'page', pageId: 'pg_deep' });
        const printNodes = detached.querySelectorAll('.print-node').length;

        let pngError = '';
        try {
          await TL.png.exportOutlineToPng({
            store: deepStore,
            assets: TL.assets,
            scope: { mode: 'page', pageId: 'pg_deep' },
            scale: 1,
          });
        } catch (err) {
          pngError = err instanceof Error ? err.message : String(err);
        }
        return { printNodes, pngError };
      `);
      assert.strictEqual(res.printNodes, 3500, '打印视图应完整渲染 3500 层深链且不爆栈');
      assert.match(res.pngError, /16000|上限|过高/, `PNG 导出应被像素上限拦截而非爆栈，实际：${res.pngError}`);
      assert.ok(!/Maximum call stack|RangeError/i.test(res.pngError), `PNG 布局不得爆栈：${res.pngError}`);
    });

    assert.deepStrictEqual(page.errors, [], 'png 节不应产生页面错误');
  });

  suite.finish();
} finally {
  await browser.close();
}
