/* 浏览器 E2E（画布渲染与视口交互）：layout / connectors / alt / zoom / unfiled
 *   node tests/e2e/e2e-canvas.ts
 *   node tests/e2e/e2e-canvas.ts --section=layout,connectors,alt,zoom,unfiled
 */

import assert from 'node:assert/strict';
import { launch, sleep, type CdpPage } from '../harness/cdp.ts';
import {
  attachBrowser,
  createSuite,
  decodePng,
  DIST_INDEX_URL,
  type BrowserHelper,
  type TestSuite,
} from '../harness/helpers.ts';

interface AxisSegMeasure {
  left: number;
  top: number;
  w: number;
  h: number;
  color: string;
}

interface AxisRingMeasure {
  cx: number;
  cy: number;
  w: number;
  h: number;
  border: number;
  color: string;
  bg: string;
  cardLeft: number;
  cardTop: number;
  cardCx: number;
  cardCy: number;
}

interface AxisMeasure {
  body: { left: number; top: number; right: number; bottom: number };
  headBottom: number;
  segs: AxisSegMeasure[];
  rings: AxisRingMeasure[];
}

interface SamplePageIds {
  pageId: string;
  axisId: string;
  a: string;
  a1: string;
  b: string;
}

type RgbPixel = [number, number, number];

function isSpinePixel(px: RgbPixel): boolean {
  return (
    Math.abs(px[0] - 208) <= 3 &&
    Math.abs(px[1] - 209) <= 3 &&
    Math.abs(px[2] - 212) <= 3
  );
}

function isWhitePixel(px: RgbPixel): boolean {
  return px[0] >= 250 && px[1] >= 250 && px[2] >= 250;
}

async function nextFrames(page: CdpPage, count = 2): Promise<void> {
  await page.evaluate(
    `for (let i = 0; i < ${count}; i++) {` +
      `  await new Promise((r) => requestAnimationFrame(r));` +
      `} return true;`,
  );
}

async function setupSamplePage(page: CdpPage): Promise<SamplePageIds> {
  const ids = await page.evaluate<SamplePageIds>(`
    const s = TL.store;
    s.reset();
    const pageId = s.activePage().id;
    const axisId = s.activePage().axes[0].id;
    const a = s.addNodeToAxis(axisId);
    s.setField(a, 'title', '甲');
    const a1 = s.addChild(a);
    s.setField(a1, 'title', '甲-1');
    const b = s.addNodeToAxis(axisId);
    s.setField(b, 'title', '乙');
    s.select(null);
    return { pageId, axisId, a, a1, b };
  `);
  await nextFrames(page);
  return ids;
}

async function measureAxis(page: CdpPage): Promise<AxisMeasure> {
  return page.evaluate<AxisMeasure>(`
    const body = document.querySelector('.axis-body');
    const head = document.querySelector('.axis-head');
    if (!body || !head) throw new Error('找不到 .axis-body 或 .axis-head');
    const br = body.getBoundingClientRect();
    const hr = head.getBoundingClientRect();
    const lis = Array.from(body.querySelectorAll(':scope > .node-root'));
    const segs = lis.map((li) => {
      const r = li.getBoundingClientRect();
      const cs = getComputedStyle(li, '::before');
      return {
        left: r.left + parseFloat(cs.left),
        top: r.top + parseFloat(cs.top),
        w: parseFloat(cs.width),
        h: parseFloat(cs.height),
        color: cs.backgroundColor,
      };
    });
    const rings = lis.map((li) => {
      const anchor = li.querySelector(':scope > .node-card > .node-anchor');
      if (!anchor || !(anchor.parentNode instanceof HTMLElement)) {
        throw new Error('找不到 .node-anchor');
      }
      const ar = anchor.getBoundingClientRect();
      const cs = getComputedStyle(anchor, '::before');
      const card = anchor.parentNode.getBoundingClientRect();
      return {
        cx: ar.left + parseFloat(cs.left) + parseFloat(cs.width) / 2,
        cy: ar.top + parseFloat(cs.top) + parseFloat(cs.height) / 2,
        w: parseFloat(cs.width),
        h: parseFloat(cs.height),
        border: parseFloat(cs.borderTopWidth),
        color: cs.borderTopColor,
        bg: cs.backgroundColor,
        cardLeft: card.left,
        cardTop: card.top,
        cardCx: card.left + card.width / 2,
        cardCy: card.top + card.height / 2,
      };
    });
    return {
      body: { left: br.left, top: br.top, right: br.right, bottom: br.bottom },
      headBottom: hr.bottom,
      segs,
      rings,
    };
  `);
}

async function shotRegion(
  page: CdpPage,
  x: number,
  y: number,
  width: number,
  height: number,
): Promise<{ at(px: number, py: number): RgbPixel }> {
  const ox = Math.floor(x);
  const oy = Math.floor(y);
  const { data } = await page.call<{ data: string }>('Page.captureScreenshot', {
    format: 'png',
    clip: {
      x: ox,
      y: oy,
      width: Math.max(1, Math.ceil(width)),
      height: Math.max(1, Math.ceil(height)),
      scale: 1,
    },
  });
  const img = decodePng(Buffer.from(data, 'base64'));
  return {
    at: (px: number, py: number) => img.at(px - ox, py - oy),
  };
}

async function runLayoutSection(
  suite: ReturnType<typeof createSuite>,
  page: CdpPage,
  ui: BrowserHelper,
): Promise<void> {
  await suite.check('纵向视图：主轴 5px、连续延伸至末节点底部、19px 白底断轴、主轴到卡 44px 无连线', async () => {
    const ids = await setupSamplePage(page);
    await page.evaluate(
      `TL.store.setField(${JSON.stringify(ids.a)}, 'body', '这一段正文比较长，会把卡片撑高。');` +
        `TL.store.select(null); return true;`,
    );
    await ui.unhover();
    await nextFrames(page);
    await sleep(80);

    const m = await measureAxis(page);
    assert.strictEqual(m.segs.length, 2, '应有两个顶层节点');
    const first = m.segs[0]!;
    const last = m.segs[m.segs.length - 1]!;
    const lastRing = m.rings[m.rings.length - 1]!;

    assert.strictEqual(first.w, 5, '纵向主轴应为 5px 宽');
    assert.strictEqual(first.color, 'rgb(208, 209, 212)', '主轴颜色应为 #d0d1d4');

    m.rings.forEach((ring, i) => {
      const seg = m.segs[i]!;
      assert.strictEqual(ring.w, 19, '圆环外径应为 19px');
      assert.strictEqual(ring.h, 19, '圆环外径应为 19px');
      assert.strictEqual(ring.border, 3, '圆环边框应为 3px');
      assert.strictEqual(ring.color, 'rgb(103, 109, 116)', '圆环边框色应为 #676d74');
      assert.strictEqual(ring.bg, 'rgb(255, 255, 255)', '圆环内部应为白底');
      assert.ok(
        Math.abs(ring.cx - (seg.left + seg.w / 2)) <= 0.6,
        `第 ${i + 1} 个圆环圆心应落在主轴中心`,
      );
      assert.ok(
        Math.abs(ring.cy - ring.cardCy) <= 0.6,
        `第 ${i + 1} 个圆环应与卡片垂直居中`,
      );
      assert.ok(
        Math.abs(ring.cardLeft - (seg.left + seg.w) - 44) <= 0.6,
        '主轴右沿到顶层卡片应为 44px',
      );
      assert.ok(
        seg.top <= ring.cy + 0.6 && seg.top + seg.h >= ring.cy - 0.6,
        '主轴应经过圆环',
      );
    });

    for (let i = 1; i < m.segs.length; i++) {
      const prev = m.segs[i - 1]!;
      const curr = m.segs[i]!;
      assert.ok(curr.top <= prev.top + prev.h + 0.6, '主轴各段应首尾相接');
    }
    assert.ok(Math.abs(first.top - m.body.top) <= 0.6, '主轴应从 .axis-body 顶部开始');
    assert.ok(
      m.body.top - m.headBottom >= 8 && m.body.top - m.headBottom <= 12,
      '标题与主轴间应留约 10px 间距',
    );
    assert.ok(
      last.top + last.h >= lastRing.cy + lastRing.h / 2,
      `主轴应连续延伸至末个顶层节点底部，实际 bottom=${last.top + last.h}, lastRingBottom=${lastRing.cy + lastRing.h / 2}`,
    );

    const sx = first.left + first.w / 2;
    const shot = await shotRegion(
      page,
      first.left - 20,
      m.body.top - 20,
      120,
      m.body.bottom - m.body.top + 40,
    );
    m.rings.forEach((ring, i) => {
      assert.ok(
        isWhitePixel(shot.at(sx, ring.cy)),
        `第 ${i + 1} 个圆环内部应为白底断轴，实际 ${shot.at(sx, ring.cy).join(',')}`,
      );
      assert.ok(
        isSpinePixel(shot.at(sx, ring.cy - ring.h / 2 - 6)),
        '圆环上方应能看到主轴颜色',
      );
      const gapMidX = (ring.cx + ring.w / 2 + ring.cardLeft) / 2;
      assert.ok(
        isWhitePixel(shot.at(gapMidX, ring.cy)),
        `第 ${i + 1} 个圆环与根卡片之间 44px 留空不应有连线，实际 ${shot.at(gapMidX, ring.cy).join(',')}`,
      );
    });
    assert.ok(
      isSpinePixel(shot.at(sx, lastRing.cy + lastRing.h / 2 + 4)),
      `主轴应继续延伸至末个圆环下方，实际 ${shot.at(sx, lastRing.cy + lastRing.h / 2 + 4).join(',')}`,
    );
  });

  await suite.check('纵向视图：父节点随新增子节点及折叠/展开级联居中', async () => {
    const ids = await page.evaluate<{
      root: string;
      c1: string;
      c2: string;
      c3: string;
    }>(`
      const s = TL.store;
      s.reset();
      s.setView('vertical');
      const ax = s.activePage().axes[0].id;
      const root = s.addNodeToAxis(ax);
      s.setField(root, 'title', '根节点');
      const c1 = s.addChild(root);
      s.setField(c1, 'title', '分支一');
      s.setField(s.addChild(c1), 'title', '孙1-1');
      s.setField(s.addChild(c1), 'title', '孙1-2');
      const c2 = s.addChild(root);
      s.setField(c2, 'title', '分支二');
      s.setField(s.addChild(c2), 'title', '孙2-1');
      s.setField(s.addChild(c2), 'title', '孙2-2');
      s.setField(s.addChild(c2), 'title', '孙2-3');
      const c3 = s.addChild(root);
      s.setField(c3, 'title', '叶子三');
      s.select(null);
      return { root, c1, c2, c3 };
    `);
    await nextFrames(page);

    const measureCentered = () =>
      page.evaluate<{
        rootCy: number;
        rootRingCy: number;
        rootSubtreeMid: number;
        c1Cy: number;
        c1SubtreeMid: number;
        c2Cy: number;
        c2SubtreeMid: number;
        c2Height: number;
        c3Height: number;
      }>(`
        const info = (id) => {
          const li = document.querySelector('li.node[data-node-id="' + id + '"]');
          const card = li.querySelector(':scope > .node-card').getBoundingClientRect();
          const list = li.querySelector(':scope > .node-children');
          const lr = list ? list.getBoundingClientRect() : card;
          return {
            cy: card.top + card.height / 2,
            height: card.height,
            subtreeMid: lr.top + lr.height / 2,
          };
        };
        const r = info(${JSON.stringify(ids.root)});
        const c1 = info(${JSON.stringify(ids.c1)});
        const c2 = info(${JSON.stringify(ids.c2)});
        const c3 = info(${JSON.stringify(ids.c3)});
        const anchor = document.querySelector('li.node[data-node-id="' + ${JSON.stringify(ids.root)} + '"] > .node-card > .node-anchor');
        const ar = anchor.getBoundingClientRect();
        const acs = getComputedStyle(anchor, '::before');
        const rootRingCy = ar.top + parseFloat(acs.top) + parseFloat(acs.height) / 2;
        return {
          rootCy: r.cy,
          rootRingCy,
          rootSubtreeMid: r.subtreeMid,
          c1Cy: c1.cy,
          c1SubtreeMid: c1.subtreeMid,
          c2Cy: c2.cy,
          c2SubtreeMid: c2.subtreeMid,
          c2Height: c2.height,
          c3Height: c3.height,
        };
      `);

    const expanded = await measureCentered();
    assert.ok(
      Math.abs(expanded.c1Cy - expanded.c1SubtreeMid) <= 2,
      `branch1 应垂直居中于其子树（cardCy=${expanded.c1Cy}, subtreeMid=${expanded.c1SubtreeMid}）`,
    );
    assert.ok(
      Math.abs(expanded.c2Cy - expanded.c2SubtreeMid) <= 2,
      `branch2 应垂直居中于其子树（cardCy=${expanded.c2Cy}, subtreeMid=${expanded.c2SubtreeMid}）`,
    );
    assert.ok(
      Math.abs(expanded.rootCy - expanded.rootSubtreeMid) <= 2,
      `root 应垂直居中于其可见子树（cardCy=${expanded.rootCy}, subtreeMid=${expanded.rootSubtreeMid}）`,
    );
    assert.ok(
      Math.abs(expanded.rootRingCy - expanded.rootCy) <= 1,
      'root 主轴圆环应跟随卡片居中',
    );

    // 折叠 c2：c2 变回叶子高度，root 及其圆环应重新居中
    await page.evaluate(`TL.store.toggleCollapse(${JSON.stringify(ids.c2)}); return true;`);
    await nextFrames(page);
    const collapsed = await measureCentered();
    assert.ok(
      Math.abs(collapsed.c2Height - collapsed.c3Height) <= 1,
      '折叠后 branch2 应恢复为叶子高度',
    );
    assert.ok(
      Math.abs(collapsed.rootCy - collapsed.rootSubtreeMid) <= 2,
      `折叠后 root 应重新居中（cardCy=${collapsed.rootCy}, subtreeMid=${collapsed.rootSubtreeMid}）`,
    );
    assert.ok(
      Math.abs(collapsed.rootRingCy - collapsed.rootCy) <= 1,
      '折叠后 root 圆环应跟随卡片重新居中',
    );
    assert.notStrictEqual(
      Math.round(collapsed.rootCy),
      Math.round(expanded.rootCy),
      '折叠不对称子树后 root 位置应随之移动',
    );

    // 展开 c2：应恢复到原居中位置
    await page.evaluate(`TL.store.toggleCollapse(${JSON.stringify(ids.c2)}); return true;`);
    await nextFrames(page);
    const restored = await measureCentered();
    assert.ok(
      Math.abs(restored.rootCy - expanded.rootCy) <= 1,
      `重新展开后 root 应恢复原居中位置（expanded=${expanded.rootCy}, restored=${restored.rootCy}）`,
    );
  });

  await suite.check('横向视图：深色标题徽章、居中主轴、上下交替展开与双侧防碰撞', async () => {
    const ids = await page.evaluate<{
      r0: string;
      r1: string;
      r2: string;
      r3: string;
      c0: string;
      g0: string;
      c1: string;
      g1: string;
      c2: string;
      c3: string;
    }>(`
      const s = TL.store;
      s.reset();
      s.setView('horizontal');
      const ax = s.activePage().axes[0].id;
      const r0 = s.addNodeToAxis(ax);
      s.setField(r0, 'title', '阶段一（下）');
      const c0 = s.addChild(r0);
      s.setField(c0, 'title', '一-子A');
      const g0 = s.addChild(c0);
      s.setField(g0, 'title', '一-孙A1（宽子树防碰撞测试）');
      const g0b = s.addChild(g0);
      s.setField(g0b, 'title', '一-曾孙');

      const r1 = s.addNodeToAxis(ax);
      s.setField(r1, 'title', '阶段二（上）');
      const c1 = s.addChild(r1);
      s.setField(c1, 'title', '二-子A');
      const g1 = s.addChild(c1);
      s.setField(g1, 'title', '二-孙A1（宽子树防碰撞测试）');

      const r2 = s.addNodeToAxis(ax);
      s.setField(r2, 'title', '阶段三（下）');
      const c2 = s.addChild(r2);
      s.setField(c2, 'title', '三-子A');

      const r3 = s.addNodeToAxis(ax);
      s.setField(r3, 'title', '阶段四（上）');
      const c3 = s.addChild(r3);
      s.setField(c3, 'title', '四-子A');

      s.select(null);
      return { r0, r1, r2, r3, c0, g0, c1, g1, c2, c3 };
    `);
    await ui.unhover();
    await nextFrames(page, 3);
    await sleep(80);

    const data = await page.evaluate<{
      canvasAttr: string | undefined;
      hasHorizontalClass: boolean;
      headBg: string;
      headCy: number;
      spineY: number;
      roots: Array<{ cy: number; cx: number; top: number; bottom: number; left: number; right: number; side: string; branch: string }>;
      segCount: number;
      segColors: string[];
      c0Rect: { left: number; right: number; top: number; bottom: number };
      g0Rect: { left: number; right: number; top: number; bottom: number };
      c1Rect: { left: number; right: number; top: number; bottom: number };
      g1Rect: { left: number; right: number; top: number; bottom: number };
      c2Rect: { left: number; right: number; top: number; bottom: number };
      c3Rect: { left: number; right: number; top: number; bottom: number };
      allCards: Array<{ id: string; left: number; right: number; top: number; bottom: number }>;
    }>(`
      const canvas = document.getElementById('canvas');
      const axis = document.querySelector('.axis.axis-horizontal:not(.axis-unfiled)');
      const axisRect = axis.getBoundingClientRect();
      const head = axis.querySelector(':scope > .axis-head');
      const hr = head.getBoundingClientRect();
      const rectOf = (id) => {
        const r = document.querySelector('li.node[data-node-id="' + id + '"] > .node-card').getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
      };
      const rootIds = [${JSON.stringify(ids.r0)}, ${JSON.stringify(ids.r1)}, ${JSON.stringify(ids.r2)}, ${JSON.stringify(ids.r3)}];
      const roots = rootIds.map((id) => {
        const li = document.querySelector('li.node[data-node-id="' + id + '"]');
        const r = li.querySelector(':scope > .node-card').getBoundingClientRect();
        return {
          cy: r.top + r.height / 2,
          cx: r.left + r.width / 2,
          top: r.top,
          bottom: r.bottom,
          left: r.left,
          right: r.right,
          side: li.dataset.branchSide || '',
          branch: li.style.getPropertyValue('--branch').trim(),
        };
      });
      const segs = Array.from(document.querySelectorAll('svg.links.connectors path.link-axis-seg'));
      const allCards = Array.from(axis.querySelectorAll('.node-card')).map((el) => {
        const r = el.getBoundingClientRect();
        return { id: el.dataset.nodeId || '', left: r.left, right: r.right, top: r.top, bottom: r.bottom };
      });
      return {
        canvasAttr: canvas?.dataset.orientation,
        hasHorizontalClass: Boolean(axis),
        headBg: getComputedStyle(head).backgroundColor,
        headCy: hr.top + hr.height / 2,
        spineY: axisRect.top + parseFloat(axis.dataset.spineY || '0'),
        roots,
        segCount: segs.length,
        segColors: segs.map((p) => p.getAttribute('stroke') || ''),
        c0Rect: rectOf(${JSON.stringify(ids.c0)}),
        g0Rect: rectOf(${JSON.stringify(ids.g0)}),
        c1Rect: rectOf(${JSON.stringify(ids.c1)}),
        g1Rect: rectOf(${JSON.stringify(ids.g1)}),
        c2Rect: rectOf(${JSON.stringify(ids.c2)}),
        c3Rect: rectOf(${JSON.stringify(ids.c3)}),
        allCards,
      };
    `);

    assert.strictEqual(data.canvasAttr, 'horizontal');
    assert.strictEqual(data.hasHorizontalClass, true);
    assert.strictEqual(data.headBg, 'rgb(35, 39, 46)', '横向标题徽章应为深炭灰色 #23272e');
    assert.ok(
      Math.abs(data.headCy - data.spineY) <= 2,
      `深色标题徽章应与水平主轴居中对齐（headCy=${data.headCy}, spineY=${data.spineY}）`,
    );

    const r0 = data.roots[0]!;
    const r1 = data.roots[1]!;
    const r2 = data.roots[2]!;
    const r3 = data.roots[3]!;
    for (let i = 0; i < data.roots.length; i++) {
      assert.ok(
        Math.abs(data.roots[i]!.cy - r0.cy) <= 2,
        `第 ${i + 1} 个根节点应与根 0 在同一水平中轴线上（cy=${data.roots[i]!.cy}, r0.cy=${r0.cy}）`,
      );
      assert.ok(
        Math.abs(data.roots[i]!.cy - data.spineY) <= 2,
        `第 ${i + 1} 个根节点应垂直居中于 spineY`,
      );
    }

    assert.strictEqual(r0.side, 'down');
    assert.strictEqual(r1.side, 'up');
    assert.strictEqual(r2.side, 'down');
    assert.strictEqual(r3.side, 'up');

    assert.strictEqual(data.segCount, 4, '应有 4 条水平主轴彩色段（head->r0->r1->r2->r3）');
    for (let i = 0; i < 4; i++) {
      assert.strictEqual(
        data.segColors[i],
        data.roots[i]!.branch,
        `第 ${i + 1} 条主轴段应使用目标分支色`,
      );
    }

    // 上下交替展开方向与二级向右展开
    assert.ok(data.c0Rect.top > r0.bottom, '偶数根 0 子节点应在下方');
    assert.ok(data.c0Rect.left > r0.cx, '一级子节点应在根中心右侧');
    assert.ok(data.g0Rect.left > data.c0Rect.right, '二级孙节点应在一级节点右侧');

    assert.ok(data.c1Rect.bottom < r1.top, '奇数根 1 子节点应在上方');
    assert.ok(data.c1Rect.left > r1.cx, '奇数根一级子节点也应在根中心右侧');
    assert.ok(data.g1Rect.left > data.c1Rect.right, '奇数根二级孙节点应在一级节点右侧');

    assert.ok(data.c2Rect.top > r2.bottom, '偶数根 2 子节点应在下方');
    assert.ok(data.c3Rect.bottom < r3.top, '奇数根 3 子节点应在上方');

    // 严格防碰撞检查：任意两张卡片包围盒不得相交
    for (let i = 0; i < data.allCards.length; i++) {
      for (let j = i + 1; j < data.allCards.length; j++) {
        const a = data.allCards[i]!;
        const b = data.allCards[j]!;
        const overlaps =
          a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
        assert.strictEqual(
          overlaps,
          false,
          `卡片 ${a.id} 与 ${b.id} 不应重叠`,
        );
      }
    }

    await page.evaluate("TL.store.setView('vertical'); return true;");
  });

  await suite.check('顶层时刻在主轴另一侧 ~2/3 距离（~29.3px）与 .has-root-times 预留空间', async () => {
    const ids = await setupSamplePage(page);

    const beforeTime = await page.evaluate<{
      hasClass: boolean;
      padLeft: number;
    }>(`
      const axis = document.querySelector('.axis');
      const body = axis.querySelector('.axis-body');
      return {
        hasClass: axis.classList.contains('has-root-times'),
        padLeft: parseFloat(getComputedStyle(body).paddingLeft),
      };
    `);
    assert.strictEqual(beforeTime.hasClass, false, '无顶层时刻时不该有 .has-root-times');
    assert.ok(
      Math.abs(beforeTime.padLeft - 49) <= 1,
      `无顶层时刻时左侧预留应为 5+44=49px，实际 ${beforeTime.padLeft}`,
    );

    // 给子节点设时刻：不应触发 .has-root-times，且保留在卡片内部
    await page.evaluate(
      `TL.store.setField(${JSON.stringify(ids.a1)}, 'time', '12:00'); return true;`,
    );
    await nextFrames(page);
    const childTime = await page.evaluate<{
      hasClass: boolean;
      hasOutside: boolean;
    }>(`
      const axis = document.querySelector('.axis');
      const t = document.querySelector('li.node[data-node-id="${ids.a1}"] .node-time');
      return {
        hasClass: axis.classList.contains('has-root-times'),
        hasOutside: Boolean(t && t.classList.contains('node-time-outside')),
      };
    `);
    assert.strictEqual(childTime.hasClass, false, '子节点设时刻不该触发 .has-root-times');
    assert.strictEqual(childTime.hasOutside, false, '子节点时刻应留在卡片内部');

    // 给顶层节点设时刻
    await page.evaluate(
      `TL.store.setField(${JSON.stringify(ids.a)}, 'time', '2026-03-01 09:30'); return true;`,
    );
    await nextFrames(page);

    interface TimeMeasure {
      hasClass: boolean;
      padLeft: number;
      padTop: number;
      spine: { left: number; right: number; top: number; bottom: number };
      card: { left: number; top: number };
      ring: { cx: number; cy: number };
      time: {
        left: number;
        right: number;
        top: number;
        bottom: number;
        cx: number;
        cy: number;
      };
    }

    const measureTime = (): Promise<TimeMeasure> =>
      page.evaluate<TimeMeasure>(`
        const axis = document.querySelector('.axis');
        const body = axis.querySelector('.axis-body');
        const bcs = getComputedStyle(body);
        const li = document.querySelector('li.node[data-node-id="${ids.a}"]');
        const lr = li.getBoundingClientRect();
        const cs = getComputedStyle(li, '::before');
        const left = lr.left + parseFloat(cs.left);
        const top = lr.top + parseFloat(cs.top);
        const spine = {
          left,
          top,
          right: left + parseFloat(cs.width),
          bottom: top + parseFloat(cs.height),
        };
        const card = li.querySelector('.node-card').getBoundingClientRect();
        const anchor = li.querySelector('.node-anchor').getBoundingClientRect();
        const time = li.querySelector('.node-time-outside').getBoundingClientRect();
        return {
          hasClass: axis.classList.contains('has-root-times'),
          padLeft: parseFloat(bcs.paddingLeft),
          padTop: parseFloat(bcs.paddingTop),
          spine,
          card: { left: card.left, top: card.top },
          ring: { cx: anchor.left, cy: anchor.top },
          time: {
            left: time.left,
            right: time.right,
            top: time.top,
            bottom: time.bottom,
            cx: time.left + time.width / 2,
            cy: time.top + time.height / 2,
          },
        };
      `);

    const v = await measureTime();
    assert.strictEqual(v.hasClass, true, '顶层节点有时刻时应加 .has-root-times');
    assert.ok(v.padLeft > 150, `纵向 .has-root-times 应预留右侧外时刻空间，实际 ${v.padLeft}`);
    const vSpineToCard = v.card.left - v.spine.right;
    const vTimeToSpine = v.spine.left - v.time.right;
    assert.ok(Math.abs(vSpineToCard - 44) <= 0.6, '主轴右沿到卡片 44px');
    assert.ok(v.time.right < v.spine.left, '顶层时刻应在主轴另一侧');
    assert.ok(
      Math.abs(vTimeToSpine - (vSpineToCard * 2) / 3) <= 0.8,
      `时刻到主轴应约 29.3px（2/3），实际 ${vTimeToSpine.toFixed(2)}px`,
    );
    assert.ok(Math.abs(v.time.cy - v.ring.cy) <= 0.6, '时刻应与圆环垂直居中');

    // 横向视图：根 0（down 分支）的时刻应显示在卡片正上方，且不与卡片或子节点重叠
    await page.evaluate("TL.store.setView('horizontal'); return true;");
    await nextFrames(page);
    const h = await page.evaluate<{
      card: { left: number; right: number; top: number; bottom: number; cx: number };
      child: { left: number; right: number; top: number; bottom: number };
      time: { left: number; right: number; top: number; bottom: number; cx: number };
    }>(`
      const li = document.querySelector('li.node[data-node-id="${ids.a}"]');
      const card = li.querySelector(':scope > .node-card').getBoundingClientRect();
      const child = document.querySelector('li.node[data-node-id="${ids.a1}"] > .node-card').getBoundingClientRect();
      const time = li.querySelector('.node-time-outside').getBoundingClientRect();
      return {
        card: { left: card.left, right: card.right, top: card.top, bottom: card.bottom, cx: card.left + card.width / 2 },
        child: { left: child.left, right: child.right, top: child.top, bottom: child.bottom },
        time: { left: time.left, right: time.right, top: time.top, bottom: time.bottom, cx: time.left + time.width / 2 },
      };
    `);
    assert.ok(h.time.bottom < h.card.top, '横向 down 分支顶层时刻应在卡片上方');
    assert.ok(Math.abs(h.time.cx - h.card.cx) <= 1.5, '横向顶层时刻应与卡片水平居中');
    const collidesChild =
      h.time.left < h.child.right &&
      h.time.right > h.child.left &&
      h.time.top < h.child.bottom &&
      h.time.bottom > h.child.top;
    assert.strictEqual(collidesChild, false, '横向顶层时刻不应与子节点重叠');

    await page.evaluate("TL.store.setView('vertical'); return true;");
  });

  await suite.check('8 色分支循环配色、根饱和色/子孙浅色 tint 与显式色向下继承', async () => {
    const setup = await page.evaluate<{
      roots: string[];
      kid: string;
      grand: string;
      palette: string[];
    }>(`
      const s = TL.store;
      s.reset();
      const ax = s.activePage().axes[0].id;
      const roots = [];
      for (let i = 0; i < 10; i++) {
        const id = s.addNodeToAxis(ax);
        s.setField(id, 'title', '分支 ' + i);
        roots.push(id);
      }
      const kid = s.addChild(roots[0]);
      s.setField(kid, 'title', '子');
      const grand = s.addChild(kid);
      s.setField(grand, 'title', '孙');
      s.select(null);
      return { roots, kid, grand, palette: Array.from(TL.core.BRANCH_COLORS) };
    `);
    await nextFrames(page);

    const colors = await page.evaluate<{
      rootBranches: string[];
      root0Bg: string;
      kidBranch: string;
      grandBranch: string;
      kidBg: string;
      grandBg: string;
      expectedTint: string;
    }>(`
      const varOf = (el, name) => getComputedStyle(el).getPropertyValue(name).trim();
      const rootEls = ${JSON.stringify(setup.roots)}.map((id) =>
        document.querySelector('li.node[data-node-id="' + id + '"]')
      );
      const kidEl = document.querySelector('li.node[data-node-id="${setup.kid}"]');
      const grandEl = document.querySelector('li.node[data-node-id="${setup.grand}"]');
      const root0Branch = varOf(rootEls[0], '--branch');
      return {
        rootBranches: rootEls.map((el) => varOf(el, '--branch')),
        root0Bg: varOf(rootEls[0].querySelector(':scope > .node-card'), '--card-bg'),
        kidBranch: varOf(kidEl, '--branch'),
        grandBranch: varOf(grandEl, '--branch'),
        kidBg: varOf(kidEl.querySelector(':scope > .node-card'), '--card-bg'),
        grandBg: varOf(grandEl.querySelector(':scope > .node-card'), '--card-bg'),
        expectedTint: TL.core.tint(root0Branch, 0.62),
      };
    `);

    assert.strictEqual(setup.palette.length, 8, '分支色板应为 8 色');
    for (let i = 0; i < 10; i++) {
      assert.strictEqual(
        colors.rootBranches[i],
        setup.palette[i % 8],
        `第 ${i + 1} 个分支应按 8 色循环配色`,
      );
    }
    assert.strictEqual(colors.root0Bg, colors.rootBranches[0], '分支根应使用饱和色');
    assert.strictEqual(colors.kidBranch, colors.rootBranches[0], '子节点应继承分支色');
    assert.strictEqual(colors.grandBranch, colors.rootBranches[0], '孙节点应继承分支色');
    assert.strictEqual(colors.kidBg, colors.expectedTint, '子节点底色应为 tint(0.62) 浅色');
    assert.strictEqual(colors.grandBg, colors.expectedTint, '孙节点底色应为 tint(0.62) 浅色');
    assert.notStrictEqual(colors.kidBg, colors.root0Bg, '子孙底色应浅于根卡片');

    // 显式指定节点色应向下继承到子树，不影响其它分支
    const customColor = '#7fb4d6';
    await page.evaluate(
      `TL.store.setField(${JSON.stringify(setup.roots[0]!)}, 'color', ${JSON.stringify(customColor)}); return true;`,
    );
    await nextFrames(page);

    const inherited = await page.evaluate<{
      rootBranch: string;
      rootBg: string;
      kidBranch: string;
      grandBranch: string;
      kidBg: string;
      otherBranch: string;
      expectedTint: string;
    }>(`
      const varOf = (el, name) => getComputedStyle(el).getPropertyValue(name).trim();
      const rootEl = document.querySelector('li.node[data-node-id="${setup.roots[0]}"]');
      const kidEl = document.querySelector('li.node[data-node-id="${setup.kid}"]');
      const grandEl = document.querySelector('li.node[data-node-id="${setup.grand}"]');
      const otherEl = document.querySelector('li.node[data-node-id="${setup.roots[1]}"]');
      return {
        rootBranch: varOf(rootEl, '--branch'),
        rootBg: varOf(rootEl.querySelector(':scope > .node-card'), '--card-bg'),
        kidBranch: varOf(kidEl, '--branch'),
        grandBranch: varOf(grandEl, '--branch'),
        kidBg: varOf(kidEl.querySelector(':scope > .node-card'), '--card-bg'),
        otherBranch: varOf(otherEl, '--branch'),
        expectedTint: TL.core.tint(${JSON.stringify(customColor)}, 0.62),
      };
    `);
    assert.strictEqual(inherited.rootBranch, customColor);
    assert.strictEqual(inherited.rootBg, customColor);
    assert.strictEqual(inherited.kidBranch, customColor, '子节点应继承显式指定色');
    assert.strictEqual(inherited.grandBranch, customColor, '孙节点应继承显式指定色');
    assert.strictEqual(inherited.kidBg, inherited.expectedTint, '子节点底色应随显式色 tint');
    assert.notStrictEqual(inherited.otherBranch, customColor, '其它分支不应受影响');
  });
}

async function runConnectorsSection(
  suite: ReturnType<typeof createSuite>,
  page: CdpPage,
): Promise<void> {
  await suite.check('4 种连接线样式切换生成有效 SVG path 且不标脏项目', async () => {
    const ids = await setupSamplePage(page);
    await page.evaluate(`
      const s = TL.store;
      const a2 = s.addChild(${JSON.stringify(ids.a)});
      s.setField(a2, 'title', '甲-2');
      s.select(null);
      s.markSaved('file');
      return true;
    `);
    await nextFrames(page);

    const styles = ['curve', 'rounded', 'orthogonal', 'straight'] as const;
    const pathsByStyle: Record<string, string> = {};

    for (const style of styles) {
      const res = await page.evaluate<{
        connector: string;
        dirty: boolean;
        svgOk: boolean;
        pathCount: number;
        d: string;
      }>(`
        const sel = document.getElementById('sel-connector');
        sel.value = ${JSON.stringify(style)};
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const svg = document.querySelector('svg.links.connectors');
        const paths = svg ? Array.from(svg.querySelectorAll('path')) : [];
        return {
          connector: TL.store.viewState.connector,
          dirty: TL.store.isDirty(),
          svgOk: Boolean(svg),
          pathCount: paths.length,
          d: paths[0]?.getAttribute('d') ?? '',
        };
      `);

      assert.strictEqual(res.connector, style, `连接线样式应切换为 ${style}`);
      assert.strictEqual(res.dirty, false, `切换连接线样式 ${style} 不应把干净项目标脏`);
      assert.strictEqual(res.svgOk, true, '应渲染 <svg class="links connectors">');
      assert.strictEqual(res.pathCount, 1, `${style} 样式下同一父节点应合并为 1 条分组总线 path`);
      assert.ok(res.d.startsWith('M'), `${style} 路径应以 M 开头，实际 ${res.d}`);
      pathsByStyle[style] = res.d;
    }

    assert.ok(pathsByStyle.curve!.includes('C'), 'curve 应包含三次贝塞尔指令 C');
    assert.ok(pathsByStyle.rounded!.includes('Q'), 'rounded 应包含圆角二次贝塞尔指令 Q');
    assert.strictEqual(
      (pathsByStyle.rounded!.match(/Q/g) ?? []).length,
      2,
      `rounded 2 个子节点应各只有 1 个圆角（共 2 个 Q，无双重出线弧），实际 ${pathsByStyle.rounded}`,
    );
    assert.ok(
      !pathsByStyle.orthogonal!.includes('C') &&
        !pathsByStyle.orthogonal!.includes('Q') &&
        (pathsByStyle.orthogonal!.match(/M/g) ?? []).length >= 4 &&
        (pathsByStyle.orthogonal!.match(/L/g) ?? []).length >= 4,
      `orthogonal 应由 M/L 组成 T 型总线与分支段，实际 ${pathsByStyle.orthogonal}`,
    );
    assert.ok(
      !pathsByStyle.straight!.includes('C') &&
        !pathsByStyle.straight!.includes('Q') &&
        (pathsByStyle.straight!.match(/M/g) ?? []).length === 3 &&
        (pathsByStyle.straight!.match(/L/g) ?? []).length === 5,
      `straight（斜折线）应包含水平主干 + 两条斜折并水平接入段，实际 ${pathsByStyle.straight}`,
    );

    const uniquePaths = new Set(Object.values(pathsByStyle));
    assert.strictEqual(uniquePaths.size, 4, '4 种连接线样式生成的 d 路径应互不相同');
  });

  await suite.check('切换纵横视图与折叠节点不标脏，且横向连接线随布局重绘', async () => {
    const ids = await setupSamplePage(page);
    await page.evaluate("TL.store.markSaved('file'); return true;");
    await nextFrames(page);

    const verticalPath = await page.evaluate<string>(
      "return document.querySelector('svg.links.connectors path')?.getAttribute('d') ?? '';",
    );
    assert.ok(verticalPath.length > 0, '纵向视图应有连接线');

    await page.evaluate("document.getElementById('btn-horizontal').click(); return true;");
    await nextFrames(page);
    const horizontalState = await page.evaluate<{
      view: string;
      dirty: boolean;
      d: string;
    }>(`
      return {
        view: TL.store.viewState.view,
        dirty: TL.store.isDirty(),
        d: document.querySelector('svg.links.connectors path')?.getAttribute('d') ?? '',
      };
    `);
    assert.strictEqual(horizontalState.view, 'horizontal');
    assert.strictEqual(horizontalState.dirty, false, '切为横向视图不应标脏项目');
    assert.ok(horizontalState.d.length > 0, '横向视图应生成连接线 path');
    assert.notStrictEqual(horizontalState.d, verticalPath, '横向与纵向连接线坐标应不同');

    // 折叠节点也不标脏，且折叠后子节点树连接线消失（仅保留主轴彩色段）
    await page.evaluate(`TL.store.toggleCollapse(${JSON.stringify(ids.a)}); return true;`);
    await nextFrames(page);
    const collapsedState = await page.evaluate<{
      collapsed: boolean;
      dirty: boolean;
      branchPathCount: number;
    }>(`
      return {
        collapsed: TL.store.isCollapsed(${JSON.stringify(ids.a)}),
        dirty: TL.store.isDirty(),
        branchPathCount: document.querySelectorAll('svg.links.connectors path:not(.link-axis-seg)').length,
      };
    `);
    assert.strictEqual(collapsedState.collapsed, true, 'v4 应通过 isCollapsed(id) 判定折叠');
    assert.strictEqual(collapsedState.dirty, false, '折叠节点不应标脏项目');
    assert.strictEqual(collapsedState.branchPathCount, 0, '折叠后子节点连接线应隐藏');

    await page.evaluate("document.getElementById('btn-vertical').click(); return true;");
    await nextFrames(page);
    assert.strictEqual(
      await page.evaluate<boolean>('return TL.store.isDirty();'),
      false,
      '切回纵向视图也不应标脏项目',
    );
  });

  await suite.check('横向视图仅开放 rounded/orthogonal 连接线且平滑映射 curve->rounded 不标脏', async () => {
    await setupSamplePage(page);
    await page.evaluate(`
      const s = TL.store;
      s.setView('vertical');
      s.setConnector('curve');
      s.markSaved('file');
      return true;
    `);
    await nextFrames(page);

    await page.evaluate("document.getElementById('btn-horizontal').click(); return true;");
    await nextFrames(page);

    const state = await page.evaluate<{
      rawConnector: string;
      dirty: boolean;
      buttons: Array<{ opt: string; hidden: boolean; disabled: boolean; active: boolean }>;
      selVal: string;
    }>(`
      const btns = Array.from(document.querySelectorAll('#view-menu-popover [data-connector-opt]')).map((el) => ({
        opt: el.dataset.connectorOpt || '',
        hidden: el.hidden,
        disabled: el.disabled,
        active: el.classList.contains('is-active'),
      }));
      return {
        rawConnector: TL.store.viewState.connector,
        dirty: TL.store.isDirty(),
        buttons: btns,
        selVal: document.getElementById('sel-connector').value,
      };
    `);

    assert.strictEqual(state.rawConnector, 'curve', '切到横向不应篡改存储的连接线偏好');
    assert.strictEqual(state.dirty, false, '切到横向不应标脏项目');
    assert.strictEqual(state.selVal, 'rounded', '横向视图下 curve 应映射渲染为 rounded');

    const byOpt = Object.fromEntries(state.buttons.map((b) => [b.opt, b]));
    assert.strictEqual(byOpt.curve?.hidden, true);
    assert.strictEqual(byOpt.straight?.hidden, true);
    assert.strictEqual(byOpt.rounded?.hidden, false);
    assert.strictEqual(byOpt.rounded?.active, true);
    assert.strictEqual(byOpt.orthogonal?.hidden, false);
    assert.strictEqual(byOpt.orthogonal?.active, false);

    await page.evaluate("document.getElementById('btn-vertical').click(); return true;");
    await nextFrames(page);
  });

  await suite.check('鱼骨图视图：60° 斜向分支上下交替、主骨干与固定斜折线、零重叠、折叠重排与 Ctrl+F 聚焦', async () => {
    // 1) 切到鱼骨图不应标脏项目，隐藏连接线选项网格并显示固定提示
    await page.evaluate(`
      TL.store.reset();
      TL.store.markSaved('file');
      return true;
    `);
    await nextFrames(page);
    await page.evaluate(`document.getElementById('btn-fishbone').click(); return true;`);
    await nextFrames(page);

    const viewState = await page.evaluate<{
      view: string;
      dirty: boolean;
      gridHidden: boolean;
      noteHidden: boolean;
      noteText: string;
      btnActive: boolean;
      btnPressed: string | null;
      orientationAttr: string | undefined;
    }>(`
      const grid = document.querySelector('#view-menu-popover .connector-grid');
      const note = document.getElementById('connector-fixed-note');
      const btn = document.getElementById('btn-fishbone');
      return {
        view: TL.store.viewState.view,
        dirty: TL.store.isDirty(),
        gridHidden: Boolean(grid && grid.hidden),
        noteHidden: Boolean(note && note.hidden),
        noteText: note ? note.textContent.trim() : '',
        btnActive: Boolean(btn && btn.classList.contains('is-active')),
        btnPressed: btn ? btn.getAttribute('aria-pressed') : null,
        orientationAttr: document.getElementById('canvas').dataset.orientation,
      };
    `);
    assert.strictEqual(viewState.view, 'fishbone');
    assert.strictEqual(viewState.dirty, false, '切换到鱼骨图不应标脏项目');
    assert.strictEqual(viewState.gridHidden, true, '鱼骨图应隐藏 .connector-grid');
    assert.strictEqual(viewState.noteHidden, false, '鱼骨图应显示 #connector-fixed-note');
    assert.strictEqual(viewState.noteText, '鱼骨斜折线（鱼骨图固定样式）');
    assert.strictEqual(viewState.btnActive, true);
    assert.strictEqual(viewState.btnPressed, 'true');
    assert.strictEqual(viewState.orientationAttr, 'fishbone');

    // 2) 构建 5 根节点鱼骨测试树
    const tree = await page.evaluate<{
      axisId: string;
      roots: string[];
      collapseTarget: string;
    }>(`
      const s = TL.store;
      const axisId = s.activePage().axes[0].id;
      const add = (parent, title) => {
        const id = parent ? s.addChild(parent) : s.addNodeToAxis(axisId);
        s.setField(id, 'title', title);
        return id;
      };
      // Root 0 (up): 1 child
      const r0 = add(null, '事件一');
      add(r0, '子项 1-1');

      // Root 1 (down): 2 children, 2nd has 1 grandchild
      const r1 = add(null, '事件二');
      add(r1, '子项 2-1');
      const r1c2 = add(r1, '子项 2-2');
      add(r1c2, '孙项 2-2-1');

      // Root 2 (up): 3 children with 2, 3, 0 grandchildren
      const r2 = add(null, '事件三');
      const r2c1 = add(r2, '子项 3-1');
      add(r2c1, '孙项 3-1-1');
      add(r2c1, '孙项 3-1-2');
      const r2c2 = add(r2, '子项 3-2');
      add(r2c2, '孙项 3-2-1');
      add(r2c2, '孙项 3-2-2');
      add(r2c2, '孙项 3-2-3');
      add(r2, '子项 3-3');

      // Root 3 (down): 4 children
      const r3 = add(null, '事件四');
      for (let i = 1; i <= 4; i++) add(r3, '子项 4-' + i);

      // Root 4 (up): 5 children with 3 grandchildren on 2nd
      const r4 = add(null, '事件五');
      add(r4, '子项 5-1');
      const r4c2 = add(r4, '子项 5-2');
      add(r4c2, '孙项 5-2-1');
      add(r4c2, '孙项 5-2-2');
      add(r4c2, '孙项 5-2-3');
      add(r4, '子项 5-3');
      add(r4, '子项 5-4');
      add(r4, '子项 5-5');

      s.setConnector('curve');
      s.select(null);
      return { axisId, roots: [r0, r1, r2, r3, r4], collapseTarget: r2c2 };
    `);
    await nextFrames(page, 3);

    // 3) 校验主骨干、5 条 60° 斜向主骨、交替方向、外端根卡、水平 L1 连线、固定折线与零重叠
    const geo = await page.evaluate<{
      spineCount: number;
      ribCount: number;
      l1Count: number;
      ribAnglesOk: boolean;
      l1HorizontalOk: boolean;
      sides: string[];
      rootOutsideOk: boolean;
      hasCurveCmd: boolean;
      overlaps: string[];
      r2TipYBefore: number;
    }>(`
      const parseLine = (d) => {
        const m = /^M([\\d.-]+)\\s+([\\d.-]+)L([\\d.-]+)\\s+([\\d.-]+)$/.exec(d || '');
        if (!m) return null;
        return { x1: +m[1], y1: +m[2], x2: +m[3], y2: +m[4] };
      };
      const spines = Array.from(document.querySelectorAll('svg.links path.link-fishbone-spine'));
      const ribs = Array.from(document.querySelectorAll('svg.links path.link-fishbone-rib'));
      const l1s = Array.from(document.querySelectorAll('svg.links path.link-fishbone-l1'));
      const allPaths = Array.from(document.querySelectorAll('svg.links path'));
      const cot60 = 1 / Math.sqrt(3);

      const ribAnglesOk = ribs.every((p) => {
        const seg = parseLine(p.getAttribute('d'));
        if (!seg) return false;
        const dx = Math.abs(seg.x2 - seg.x1);
        const dy = Math.abs(seg.y2 - seg.y1);
        return dy > 0 && Math.abs(dx / dy - cot60) < 0.04;
      });

      const l1HorizontalOk = l1s.every((p) => {
        const seg = parseLine(p.getAttribute('d'));
        if (!seg) return false;
        return Math.abs(seg.y2 - seg.y1) <= 0.5 && seg.x2 > seg.x1;
      });

      const hasCurveCmd = allPaths.some((p) => /[CQ]/i.test(p.getAttribute('d') || ''));

      const rootLis = Array.from(document.querySelectorAll('.axis-fishbone > .axis-body > li.node-root'));
      const sides = rootLis.map((li) => li.dataset.branchSide || '');
      let rootOutsideOk = true;
      for (let i = 0; i < rootLis.length; i++) {
        const li = rootLis[i];
        const card = li.querySelector(':scope > .node-card').getBoundingClientRect();
        const childrenEl = li.querySelector(':scope > .node-children');
        const childCards = childrenEl
          ? Array.from(childrenEl.querySelectorAll(':scope > li.node > .node-card')).map((c) => c.getBoundingClientRect())
          : [];
        if (childCards.length === 0) continue;
        if (li.dataset.branchSide === 'up') {
          const minChildTop = Math.min(...childCards.map((r) => r.top));
          if (card.bottom > minChildTop) rootOutsideOk = false;
        } else {
          const maxChildBottom = Math.max(...childCards.map((r) => r.bottom));
          if (card.top < maxChildBottom) rootOutsideOk = false;
        }
      }

      const cards = Array.from(document.querySelectorAll('.axis-fishbone .node-card')).map((c) => ({
        id: c.dataset.nodeId,
        r: c.getBoundingClientRect(),
      }));
      const overlaps = [];
      for (let i = 0; i < cards.length; i++) {
        for (let j = i + 1; j < cards.length; j++) {
          const a = cards[i].r;
          const b = cards[j].r;
          const ix = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const iy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (ix > 1 && iy > 1) {
            overlaps.push(cards[i].id + '<->' + cards[j].id);
          }
        }
      }

      return {
        spineCount: spines.length,
        ribCount: ribs.length,
        l1Count: l1s.length,
        ribAnglesOk,
        l1HorizontalOk,
        sides,
        rootOutsideOk,
        hasCurveCmd,
        overlaps,
        r2TipYBefore: parseFloat(rootLis[2].dataset.ribTipY || '0'),
      };
    `);

    assert.strictEqual(geo.spineCount, 1, '应有 1 条灰色水平主骨干');
    assert.strictEqual(geo.ribCount, 5, '应有 5 条彩色 60° 斜向主骨');
    assert.strictEqual(geo.l1Count, 15, '应有 1+2+3+4+5=15 条一级水平连线');
    assert.strictEqual(geo.ribAnglesOk, true, '所有主骨斜率应严格符合 60°');
    assert.strictEqual(geo.l1HorizontalOk, true, '所有一级连线应水平向右');
    assert.deepStrictEqual(geo.sides, ['up', 'down', 'up', 'down', 'up'], '顶层节点应按 up/down 交替展开');
    assert.strictEqual(geo.rootOutsideOk, true, '根卡片应位于主骨外端（up 在子节点上方，down 在子节点下方）');
    assert.strictEqual(geo.hasCurveCmd, false, '鱼骨图固定斜折线，即使设为 curve 也不应出现 C/Q 曲线命令');
    assert.deepStrictEqual(geo.overlaps, [], `所有节点卡片之间不应存在重叠：${geo.overlaps.join(', ')}`);

    // 4) 折叠一级分支后主骨长度与外端根卡位置动态重排
    await page.evaluate(`TL.store.toggleCollapse(${JSON.stringify(tree.collapseTarget)}); return true;`);
    await nextFrames(page, 3);
    const afterCollapse = await page.evaluate<{ r2TipYAfter: number }>(`
      const rootLis = Array.from(document.querySelectorAll('.axis-fishbone > .axis-body > li.node-root'));
      return { r2TipYAfter: parseFloat(rootLis[2].dataset.ribTipY || '0') };
    `);
    assert.notStrictEqual(
      Math.round(afterCollapse.r2TipYAfter),
      Math.round(geo.r2TipYBefore),
      '折叠一级分支后对应主骨终点 Y 应动态重排',
    );

    // 展开恢复
    await page.evaluate(`TL.store.toggleCollapse(${JSON.stringify(tree.collapseTarget)}); return true;`);
    await nextFrames(page, 3);

    // 5) Ctrl+F 聚焦节点/时间轴
    await page.evaluate(`TL.store.select(${JSON.stringify(tree.roots[4])}); return true;`);
    await nextFrames(page);
    await page.call('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key: 'f',
      code: 'KeyF',
      modifiers: 2,
      windowsVirtualKeyCode: 70,
    });
    await page.call('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: 'f',
      code: 'KeyF',
      modifiers: 2,
      windowsVirtualKeyCode: 70,
    });
    await nextFrames(page);

    const focusedNode = await page.evaluate<boolean>(`
      const card = document.querySelector('li.node[data-node-id="${tree.roots[4]}"] > .node-card');
      const canvas = document.getElementById('canvas');
      if (!card || !canvas) return false;
      const cr = card.getBoundingClientRect();
      const vr = canvas.getBoundingClientRect();
      return cr.right > vr.left && cr.left < vr.right && cr.bottom > vr.top && cr.top < vr.bottom;
    `);
    assert.strictEqual(focusedNode, true, '鱼骨图下按 Ctrl+F 应将选中节点聚焦到视口内');

    await page.evaluate(`
      TL.store.select(null, ${JSON.stringify(tree.axisId)});
      TL.store.setView('vertical');
      return true;
    `);
    await nextFrames(page);
  });
}

async function runAltSection(
  suite: ReturnType<typeof createSuite>,
  page: CdpPage,
  ui: BrowserHelper,
): Promise<void> {
  await suite.check('未按 Alt 悬停不显示三向加号，.node-toggle 折叠按钮可点', async () => {
    const ids = await setupSamplePage(page);
    const cardSel = `li.node[data-node-id="${ids.a}"] .node-card`;
    await ui.unhover();
    await ui.hover(cardSel, false);

    const state = await page.evaluate<
      Record<'before' | 'after' | 'child' | 'toggle', { opacity: string; pe: string }>
    >(`
      const el = document.querySelector(${JSON.stringify(cardSel)});
      const edge = el.querySelector('.node-edge');
      const cs = (n) => {
        const s = getComputedStyle(n);
        return { opacity: s.opacity, pe: s.pointerEvents };
      };
      return {
        before: cs(el.querySelector('.node-add-before')),
        after: cs(el.querySelector('.node-add-after')),
        child: cs(edge.querySelector('.node-add')),
        toggle: cs(edge.querySelector('.node-toggle')),
      };
    `);
    for (const key of ['before', 'after', 'child'] as const) {
      assert.strictEqual(state[key].opacity, '0', `未按 Alt 时 ${key} 加号应隐藏`);
      assert.strictEqual(state[key].pe, 'none', `未按 Alt 时 ${key} 加号不可点`);
    }
    assert.strictEqual(state.toggle.opacity, '1', '折叠按钮应可见');
    assert.notStrictEqual(state.toggle.pe, 'none', '折叠按钮应可点');

    await ui.realClick(`li.node[data-node-id="${ids.a}"] .node-toggle`, false);
    await ui.waitFor(`TL.store.isCollapsed(${JSON.stringify(ids.a)}) === true`, '点击折叠');
    await ui.realClick(`li.node[data-node-id="${ids.a}"] .node-toggle`, false);
    await ui.waitFor(`TL.store.isCollapsed(${JSON.stringify(ids.a)}) === false`, '再次点击展开');
    await ui.unhover();
  });

  await suite.check('按住 Alt 悬停浮现三向加号并顶替折叠按钮，点击可增插节点，松开恢复折叠按钮', async () => {
    const ids = await setupSamplePage(page);
    const cardB = `li.node[data-node-id="${ids.b}"] .node-card`;
    const cardA = `li.node[data-node-id="${ids.a}"] .node-card`;
    const edgeA = `li.node[data-node-id="${ids.a}"] .node-edge`;

    const styleOf = (sel: string) =>
      page.evaluate<{ opacity: string; pe: string }>(
        `const s = getComputedStyle(document.querySelector(${JSON.stringify(sel)}));` +
          `return { opacity: s.opacity, pe: s.pointerEvents };`,
      );

    await ui.unhover();
    await ui.hover(cardB, false);
    assert.strictEqual((await styleOf(`${cardB} .node-add-after`)).opacity, '0');

    await ui.altDown();
    await sleep(60);
    const shown = await styleOf(`${cardB} .node-add-after`);
    assert.strictEqual(shown.opacity, '1', '按住 Alt 后加号应浮现');
    assert.strictEqual(shown.pe, 'auto', '按住 Alt 后加号应可点击');

    // 有子节点时，加号顶替 .node-toggle
    await ui.hover(cardA, true);
    const edgeState = await page.evaluate<{
      toggleOpacity: string;
      togglePe: string;
      addOpacity: string;
      addPe: string;
    }>(`
      const edge = document.querySelector(${JSON.stringify(edgeA)});
      const ts = getComputedStyle(edge.querySelector('.node-toggle'));
      const as = getComputedStyle(edge.querySelector('.node-add'));
      return {
        toggleOpacity: ts.opacity,
        togglePe: ts.pointerEvents,
        addOpacity: as.opacity,
        addPe: as.pointerEvents,
      };
    `);
    assert.strictEqual(edgeState.toggleOpacity, '0', 'Alt 悬停时 .node-toggle 应让位隐藏');
    assert.strictEqual(edgeState.togglePe, 'none', 'Alt 悬停时 .node-toggle 不可点');
    assert.strictEqual(edgeState.addOpacity, '1', 'Alt 悬停时子节点加号应显示');
    assert.strictEqual(edgeState.addPe, 'auto', 'Alt 悬停时子节点加号应可点');

    // 纵向三向位置：上(before)、下(after)、右(child)
    await ui.hover(cardB, true);
    const vLayout = await page.evaluate<{
      before: { top: number; bottom: number; left: number; right: number };
      after: { top: number; bottom: number; left: number; right: number; cx: number };
      child: { top: number; bottom: number; left: number; right: number };
      card: { top: number; bottom: number; left: number; right: number };
    }>(`
      const el = document.querySelector(${JSON.stringify(cardB)});
      const c = el.getBoundingClientRect();
      const box = (sel) => {
        const r = el.querySelector(sel).getBoundingClientRect();
        return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, cx: r.left + r.width / 2 };
      };
      return {
        before: box('.node-add-before'),
        after: box('.node-add-after'),
        child: box('.node-edge > .node-add'),
        card: { top: c.top, bottom: c.bottom, left: c.left, right: c.right },
      };
    `);
    assert.ok(vLayout.before.bottom <= vLayout.card.top, '纵向 before 加号应在卡片上方');
    assert.ok(vLayout.after.top >= vLayout.card.bottom, '纵向 after 加号应在卡片下方');
    assert.ok(vLayout.child.right > vLayout.card.right, '纵向 child 加号应在卡片右沿');
    assert.ok(
      Math.abs(vLayout.after.cx - (vLayout.card.left + vLayout.card.right) / 2) < 2,
      '纵向 after 加号应水平居中',
    );

    const clickAdd = async (selector: string): Promise<void> => {
      await ui.hover(cardB, true);
      await ui.realClick(selector, true);
    };

    // 1. 下方加号：后面新增同级
    await clickAdd(`${cardB} .node-add-after`);
    await ui.waitFor('TL.store.activePage().axes[0].nodes.length === 3', '点击下方加号新增同级');
    const afterAddOrder = await page.evaluate<string[]>(
      'return TL.store.activePage().axes[0].nodes.slice();',
    );
    assert.strictEqual(afterAddOrder[1], ids.b, '乙应在原位');
    const appendedId = afterAddOrder[2]!;

    // 2. 上方加号：前面插入同级
    await clickAdd(`${cardB} .node-add-before`);
    await ui.waitFor('TL.store.activePage().axes[0].nodes.length === 4', '点击上方加号前插同级');
    const afterBeforeOrder = await page.evaluate<string[]>(
      'return TL.store.activePage().axes[0].nodes.slice();',
    );
    assert.strictEqual(afterBeforeOrder[0], ids.a);
    assert.notStrictEqual(afterBeforeOrder[1], ids.b, '新节点应插在乙前面');
    assert.strictEqual(afterBeforeOrder[2], ids.b, '乙应后移一位');
    assert.strictEqual(afterBeforeOrder[3], appendedId);

    // 3. 右方加号：新增子节点
    await clickAdd(`${cardB} .node-edge > .node-add`);
    await ui.waitFor(
      `TL.store.findNode(${JSON.stringify(ids.b)}).children.length === 1`,
      '点击右方加号新增子节点',
    );

    // 验证横向三向位置：左(before)、右(after)、下(child)
    await page.evaluate("TL.store.setView('horizontal'); return true;");
    await nextFrames(page);
    await ui.hover(cardB, true);
    const hLayout = await page.evaluate<{
      before: { top: number; bottom: number; left: number; right: number };
      after: { top: number; bottom: number; left: number; right: number };
      child: { top: number; bottom: number; left: number; right: number };
      card: { top: number; bottom: number; left: number; right: number };
    }>(`
      const el = document.querySelector(${JSON.stringify(cardB)});
      const c = el.getBoundingClientRect();
      const box = (sel) => {
        const r = el.querySelector(sel).getBoundingClientRect();
        return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
      };
      return {
        before: box('.node-add-before'),
        after: box('.node-add-after'),
        child: box('.node-edge > .node-add'),
        card: { top: c.top, bottom: c.bottom, left: c.left, right: c.right },
      };
    `);
    assert.ok(hLayout.before.right <= hLayout.card.left, '横向 before 加号应在卡片左侧');
    assert.ok(hLayout.after.left >= hLayout.card.right, '横向 after 加号应在卡片右侧');
    assert.ok(hLayout.child.bottom > hLayout.card.bottom, '横向 child 加号应在卡片下沿');

    // 松开 Alt：加号消失，折叠按钮恢复可点
    await page.evaluate("TL.store.setView('vertical'); return true;");
    await nextFrames(page);
    await ui.altUp();
    await ui.hover(cardA, false);
    await sleep(60);

    const restored = await page.evaluate<{
      addOpacity: string;
      toggleOpacity: string;
      togglePe: string;
    }>(`
      const edge = document.querySelector(${JSON.stringify(edgeA)});
      const as = getComputedStyle(edge.querySelector('.node-add'));
      const ts = getComputedStyle(edge.querySelector('.node-toggle'));
      return {
        addOpacity: as.opacity,
        toggleOpacity: ts.opacity,
        togglePe: ts.pointerEvents,
      };
    `);
    assert.strictEqual(restored.addOpacity, '0', '松开 Alt 后加号应隐藏');
    assert.strictEqual(restored.toggleOpacity, '1', '松开 Alt 后折叠按钮应恢复显示');
    assert.notStrictEqual(restored.togglePe, 'none', '松开 Alt 后折叠按钮应恢复可点');

    await ui.realClick(`${edgeA} > .node-toggle`, false);
    await ui.waitFor(`TL.store.isCollapsed(${JSON.stringify(ids.a)}) === true`, '松开 Alt 后折叠按钮仍可点击');
    await ui.unhover();
  });
}

async function runZoomSection(
  suite: ReturnType<typeof createSuite>,
  page: CdpPage,
): Promise<void> {
  await suite.check('30% ~ 250% 放大/缩小/恢复 100% 与快捷键同步', async () => {
    await setupSamplePage(page);

    const initial = await page.evaluate<{
      scale: number;
      label: string | null;
      transform: string;
      min: number;
      max: number;
    }>(`
      TL.zoom.reset();
      await new Promise((r) => requestAnimationFrame(r));
      return {
        scale: TL.zoom.get(),
        label: document.getElementById('btn-zoom-reset')?.textContent ?? null,
        transform: document.querySelector('.canvas-stage')?.style.transform ?? '',
        min: TL.zoom.MIN_SCALE,
        max: TL.zoom.MAX_SCALE,
      };
    `);
    assert.strictEqual(initial.scale, 1);
    assert.strictEqual(initial.label, '100%');
    assert.strictEqual(initial.transform, '');
    assert.strictEqual(initial.min, 0.3);
    assert.strictEqual(initial.max, 2.5);

    const stepped = await page.evaluate<{
      afterIn: number;
      afterOut: number;
      label: string | null;
      afterReset: number;
    }>(`
      document.activeElement?.blur?.();
      const press = (key) =>
        document.body.dispatchEvent(
          new KeyboardEvent('keydown', { key, ctrlKey: true, bubbles: true, cancelable: true })
        );
      press('=');
      await new Promise((r) => requestAnimationFrame(r));
      const afterIn = TL.zoom.get();
      press('-');
      press('-');
      await new Promise((r) => requestAnimationFrame(r));
      const afterOut = TL.zoom.get();
      const label = document.getElementById('btn-zoom-reset')?.textContent ?? null;
      press('0');
      await new Promise((r) => requestAnimationFrame(r));
      return { afterIn, afterOut, label, afterReset: TL.zoom.get() };
    `);
    assert.ok(stepped.afterIn > 1, 'Ctrl+= 应放大');
    assert.ok(stepped.afterOut < stepped.afterIn, 'Ctrl+- 应缩小');
    assert.strictEqual(stepped.label, `${Math.round(stepped.afterOut * 100)}%`, '顶栏百分比应同步');
    assert.strictEqual(stepped.afterReset, 1, 'Ctrl+0 应恢复 100%');

    const clamped = await page.evaluate<{ low: number; high: number }>(`
      for (let i = 0; i < 40; i++) TL.zoom.zoomOut();
      const low = TL.zoom.get();
      for (let i = 0; i < 60; i++) TL.zoom.zoomIn();
      const high = TL.zoom.get();
      TL.zoom.reset();
      return { low, high };
    `);
    assert.strictEqual(clamped.low, 0.3, '最小缩放应夹在 30%');
    assert.strictEqual(clamped.high, 2.5, '最大缩放应夹在 250%');
  });

  await suite.check('适应窗口：内容不溢出保持 100%，溢出时缩小', async () => {
    const res = await page.evaluate<{ small: number; big: number; reset: number }>(`
      const s = TL.store;
      s.reset();
      TL.zoom.reset();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      document.getElementById('btn-zoom-fit').click();
      const small = TL.zoom.get();
      const ax = s.activePage().axes[0].id;
      for (let i = 0; i < 30; i++) s.addNodeToAxis(ax);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      document.getElementById('btn-zoom-fit').click();
      const big = TL.zoom.get();
      document.getElementById('btn-zoom-reset').click();
      const reset = TL.zoom.get();
      return { small, big, reset };
    `);
    assert.strictEqual(res.small, 1, '未溢出时适应窗口应保持 100%');
    assert.ok(res.big < 1 && res.big >= 0.3, `溢出时应缩放到 0.3~1 之间，实际 ${res.big}`);
    assert.strictEqual(res.reset, 1, '点击百分比按钮应恢复 100%');
  });

  await suite.check('.canvas-sizer 尺寸随缩放变化，且缩放后连接线坐标仍贴合卡片边缘', async () => {
    const res = await page.evaluate<{
      sizer100: { w: number; h: number };
      sizer50: { w: number; h: number };
      sizer150: { w: number; h: number };
      at100: { dx1: number; dy1: number; dx2: number; dy2: number } | null;
      at60: { dx1: number; dy1: number; dx2: number; dy2: number } | null;
      at150: { dx1: number; dy1: number; dx2: number; dy2: number } | null;
    }>(`
      const s = TL.store;
      s.reset();
      const ax = s.activePage().axes[0].id;
      const a = s.addNodeToAxis(ax);
      s.setField(a, 'title', '父节点');
      const kid = s.addChild(a);
      s.setField(kid, 'title', '子节点');
      for (let i = 0; i < 16; i++) {
        const n = s.addNodeToAxis(ax);
        s.setField(n, 'title', '节点 ' + i);
      }
      s.select(null);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

      const readSizer = () => {
        const sz = document.querySelector('.canvas-sizer');
        return { w: sz.offsetWidth, h: sz.offsetHeight };
      };
      const measureEdge = () => {
        const path = document.querySelector('svg.links.connectors path');
        if (!path) return null;
        const nums = (path.getAttribute('d') ?? '').match(/-?\\d+(\\.\\d+)?/g).map(Number);
        const sx = nums[0];
        const sy = nums[1];
        const ex = nums[nums.length - 2];
        const ey = nums[nums.length - 1];
        const parent = document.querySelector('li.node[data-node-id="' + a + '"] .node-card').getBoundingClientRect();
        const child = document.querySelector('li.node[data-node-id="' + kid + '"] .node-card').getBoundingClientRect();
        const host = document.querySelector('.axes').getBoundingClientRect();
        const scale = TL.zoom.get();
        return {
          dx1: Math.abs(sx * scale + host.left - parent.right),
          dy1: Math.abs(sy * scale + host.top - (parent.top + parent.height / 2)),
          dx2: Math.abs(ex * scale + host.left - child.left),
          dy2: Math.abs(ey * scale + host.top - (child.top + child.height / 2)),
        };
      };

      TL.zoom.reset();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const sizer100 = readSizer();
      const at100 = measureEdge();

      TL.zoom.set(0.5);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const sizer50 = readSizer();

      TL.zoom.set(0.6);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const at60 = measureEdge();

      TL.zoom.set(1.5);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const sizer150 = readSizer();
      const at150 = measureEdge();

      TL.zoom.reset();
      return { sizer100, sizer50, sizer150, at100, at60, at150 };
    `);

    assert.ok(res.sizer100.h > 0 && res.sizer100.w > 0);
    assert.ok(
      Math.abs(res.sizer50.w - res.sizer100.w * 0.5) <= 2 &&
        Math.abs(res.sizer50.h - res.sizer100.h * 0.5) <= 2,
      '50% 缩放时 .canvas-sizer 宽高应约为 100% 的一半',
    );
    assert.ok(
      Math.abs(res.sizer150.w - res.sizer100.w * 1.5) <= 2 &&
        Math.abs(res.sizer150.h - res.sizer100.h * 1.5) <= 2,
      '150% 缩放时 .canvas-sizer 宽高应约为 100% 的 1.5 倍',
    );

    for (const [label, edge] of [
      ['100%', res.at100],
      ['60%', res.at60],
      ['150%', res.at150],
    ] as const) {
      assert.ok(edge !== null, `${label} 时应存在连接线`);
      assert.ok(
        edge.dx1 <= 2 && edge.dy1 <= 2 && edge.dx2 <= 2 && edge.dy2 <= 2,
        `${label} 缩放后连接线应准确贴合卡片边缘，偏差 ${JSON.stringify(edge)}`,
      );
    }
  });

  await suite.check('按住 Alt + 滚轮触发横向滚动（scrollLeft 增加且 scrollTop 不变）', async () => {
    await page.evaluate(`
      const s = TL.store;
      s.reset();
      s.setView('horizontal');
      const ax = s.activePage().axes[0].id;
      for (let i = 0; i < 12; i++) {
        const id = s.addNodeToAxis(ax);
        s.setField(id, 'title', '横向节点 ' + i);
      }
      s.select(null);
      return true;
    `);
    await nextFrames(page);
    await page.evaluate(`
      const c = document.getElementById('canvas');
      c.scrollLeft = 0;
      c.scrollTop = 0;
      return true;
    `);
    await sleep(40);

    const wheel = (deltaY: number, altKey: boolean, deltaMode = 0) =>
      page.evaluate<{
        dx: number;
        dy: number;
        prevented: boolean;
        canScrollX: boolean;
      }>(`
        const c = document.getElementById('canvas');
        const bx = c.scrollLeft;
        const by = c.scrollTop;
        const ev = new WheelEvent('wheel', {
          bubbles: true,
          cancelable: true,
          deltaY: ${deltaY},
          deltaX: 0,
          deltaMode: ${deltaMode},
          altKey: ${altKey ? 'true' : 'false'},
        });
        c.dispatchEvent(ev);
        return {
          dx: c.scrollLeft - bx,
          dy: c.scrollTop - by,
          prevented: ev.defaultPrevented,
          canScrollX: c.scrollWidth > c.clientWidth,
        };
      `);

    const plain = await wheel(120, false);
    assert.strictEqual(plain.canScrollX, true, '测试前提：画布应横向溢出');
    assert.strictEqual(plain.prevented, false, '不按 Alt 时不拦截滚轮');
    assert.strictEqual(plain.dx, 0, '不按 Alt 时 scrollLeft 不变');

    const alt = await wheel(120, true);
    assert.strictEqual(alt.prevented, true, '按住 Alt 滚轮应拦截默认行为');
    assert.strictEqual(alt.dx, 120, '按住 Alt 滚轮应使 scrollLeft 增加 120');
    assert.strictEqual(alt.dy, 0, '按住 Alt 滚轮时 scrollTop 应保持不变');

    const back = await wheel(-60, true);
    assert.strictEqual(back.dx, -60, '反向滚轮应回滚 60px');
    assert.strictEqual(back.dy, 0);

    const lineMode = await wheel(3, true, 1);
    assert.strictEqual(lineMode.dx, 48, 'deltaMode=1 时 3 行应换算为 48px');
    assert.strictEqual(lineMode.dy, 0);

    await page.evaluate("TL.store.setView('vertical'); return true;");
  });
}

async function runUnfiledSection(
  suite: ReturnType<typeof createSuite>,
  page: CdpPage,
): Promise<void> {
  await suite.check('画布下方 2D 游离工作区支持双作用域切换、新建节点、6 轴对齐排布与自动整理', async () => {
    const ids = await setupSamplePage(page);

    const res = await page.evaluate<{
      canvasHasOldUnfiled: boolean;
      pageNodeCount: number;
      globalNodeCount: number;
      expanded: boolean;
      autoPosA: { x: number; y: number } | undefined;
      autoPosB: { x: number; y: number } | undefined;
      afterClearCount: number;
    }>(`
      const canvasHasOldUnfiled = Boolean(document.querySelector('#canvas .axis-unfiled'));
      const n1 = TL.store.addUnfiled(${JSON.stringify(ids.pageId)}, { x: 40, y: 40 });
      TL.store.setField(n1, 'title', '游离卡一');
      const n2 = TL.store.addUnfiled(${JSON.stringify(ids.pageId)}, { x: 300, y: 120 });
      TL.store.setField(n2, 'title', '游离卡二');
      TL.unfiled.setScope('page', true);
      const pageNodeCount = document.querySelectorAll('#unfiled-workbench .unfiled-item').length;
      TL.unfiled.autoTidyActiveScope();
      const autoPosA = TL.store.activePage().unfiledPos?.[n1];
      const autoPosB = TL.store.activePage().unfiledPos?.[n2];

      const g1 = TL.store.addGlobalUnfiled({ x: 80, y: 40 });
      TL.store.setField(g1, 'title', '全局卡');
      TL.unfiled.setScope('global', true);
      const globalNodeCount = document.querySelectorAll('#unfiled-workbench .unfiled-item').length;
      const expanded = !document.getElementById('unfiled-workbench').classList.contains('is-collapsed');

      TL.store.deleteNode(n1);
      TL.store.deleteNode(n2);
      TL.store.deleteNode(g1);
      TL.unfiled.setScope('page', true);
      const afterClearCount = document.querySelectorAll('#unfiled-workbench .unfiled-item').length;

      return {
        canvasHasOldUnfiled,
        pageNodeCount,
        globalNodeCount,
        expanded,
        autoPosA,
        autoPosB,
        afterClearCount,
      };
    `);
    await nextFrames(page);

    assert.strictEqual(res.canvasHasOldUnfiled, false, '主画布末尾不应再渲染旧的 .axis-unfiled');
    assert.strictEqual(res.pageNodeCount, 2);
    assert.strictEqual(res.globalNodeCount, 1);
    assert.strictEqual(res.expanded, true);
    assert.ok(res.autoPosA && res.autoPosB && res.autoPosA.y === res.autoPosB.y, '自动整理后同行卡片应顶部对齐');
    assert.strictEqual(res.afterClearCount, 0);
  });

  await suite.check('知识库第三作用域：跨项目新建不丢失、属性面板互斥切换与带图双向流转', async () => {
    const res = await page.evaluate<{
      kCountAfterSave: number;
      kCountAfterReset: number;
      panelShowsKnowledge: boolean;
      panelShowsProject: boolean;
      clonedHasMedia: boolean;
      clonedChildCount: number;
    }>(`
      const ax = TL.store.activePage().axes[0].id;
      const n = TL.store.addNodeToAxis(ax);
      TL.store.setField(n, 'title', '灵感来源');
      const c = TL.store.addChild(n);
      TL.store.setField(c, 'title', '灵感细节');
      const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]);
      const added = TL.store.addAsset({ name: 'idea.png', mime: 'image/png', mode: 'embed', size: png.length }, n);
      TL.assets.adopt(added.id, png, 'image/png');

      TL.knowledgeFeature.saveNodeToKnowledge(n);
      const kCountAfterSave = TL.knowledgeStore.totalRootCount();

      // 重置新建空白项目：知识库必须全程常驻
      TL.store.reset();
      TL.assets.clear();
      const kCountAfterReset = TL.knowledgeStore.totalRootCount();

      TL.unfiled.setScope('knowledge', true);
      const knId = TL.knowledgeStore.activeCategory().rootIds[0];
      TL.store.select(null);
      TL.knowledgeStore.select(knId);
      const panelShowsKnowledge = TL.knowledgeFeature.renderKnowledgePanel(document.getElementById('panel'));

      // 选中项目节点时必须互斥释放知识库面板
      const pAx = TL.store.activePage().axes[0].id;
      const pn = TL.store.addNodeToAxis(pAx);
      TL.store.setField(pn, 'title', '普通项目节点');
      const panelShowsProject = !TL.knowledgeFeature.renderKnowledgePanel(document.getElementById('panel'));

      // 从知识库克隆回新项目（应包含子树与媒体字节）
      const clonedId = TL.knowledgeFeature.cloneKnowledgeToProject(knId, pAx);
      const clonedNode = TL.store.findNode(clonedId);
      const clonedHasMedia = Boolean(clonedNode && clonedNode.media.length === 1 && TL.assets.has(clonedNode.media[0].asset));
      const clonedChildCount = clonedNode ? clonedNode.children.length : 0;

      return {
        kCountAfterSave,
        kCountAfterReset,
        panelShowsKnowledge,
        panelShowsProject,
        clonedHasMedia,
        clonedChildCount,
      };
    `);

    assert.strictEqual(res.kCountAfterSave, 1);
    assert.strictEqual(res.kCountAfterReset, 1, '新建空白项目后知识库卡片不应丢失');
    assert.strictEqual(res.panelShowsKnowledge, true);
    assert.strictEqual(res.panelShowsProject, true, '选中项目节点时右侧属性面板必须切回项目节点');
    assert.strictEqual(res.clonedHasMedia, true, '克隆回新项目应同步复制图片字节');
    assert.strictEqual(res.clonedChildCount, 1, '克隆回新项目应保留子节点树');
  });

  await suite.check('自由画板统一胶囊展开/收起、Pointer 拖拽精确落点与对齐引导线、空白处拉框多选与三作用域蓝图备注组', async () => {
    const res = await page.evaluate<{
      collapsedHeight: number;
      expandedHeight: number;
      cardDraggable: boolean;
      guideCountDuringDrag: number;
      draggedX: number;
      draggedY: number;
      marqueeSelectedCount: number;
      commentCountAfterCreate: number;
      gatheredClose: boolean;
      movedTogetherDx: number;
      afterDeleteCommentCount: number;
      afterDeleteNodesKept: number;
      knowledgeCommentCount: number;
    }>(`
      TL.store.reset();
      const pid = TL.store.activePage().id;
      TL.unfiled.setScope('page', true);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

      // 1. 胶囊收起/展开（收起后高度必须为 0，与属性栏一致）
      const toggle = document.getElementById('btn-unfiled-toggle');
      const wb = document.getElementById('unfiled-workbench');
      toggle.click();
      await new Promise((r) => requestAnimationFrame(r));
      const collapsedHeight = Math.round(wb.getBoundingClientRect().height);
      toggle.click();
      await new Promise((r) => requestAnimationFrame(r));
      const expandedHeight = Math.round(wb.getBoundingClientRect().height);

      // 2. 新建两张卡片，验证禁用原生 draggable、Pointer 拖拽落点与对齐引导线
      const n1 = TL.store.addUnfiled(pid, { x: 40, y: 40 });
      TL.store.setField(n1, 'title', '画板卡一');
      const n2 = TL.store.addUnfiled(pid, { x: 340, y: 120 });
      TL.store.setField(n2, 'title', '画板卡二');
      TL.unfiled.render();
      await new Promise((r) => requestAnimationFrame(r));

      const item2 = document.querySelector('#unfiled-workbench .unfiled-item[data-unfiled-node-id="' + n2 + '"]');
      const card2 = item2.querySelector('.node-card');
      const cardDraggable = card2.draggable;
      const r2 = card2.getBoundingClientRect();
      const sx = r2.left + 20;
      const sy = r2.top + 16;
      // 拖动 n2 使 y 接近 40（与 n1 顶边对齐触发磁吸与对齐引导线）
      card2.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, pointerId: 11, pointerType: 'mouse', clientX: sx, clientY: sy }));
      card2.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, button: 0, pointerId: 11, pointerType: 'mouse', clientX: sx - 40, clientY: sy - 78 }));
      const guideCountDuringDrag = document.querySelectorAll('#unfiled-workbench svg.unfiled-guides line.snap-guide').length;
      card2.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, button: 0, pointerId: 11, pointerType: 'mouse', clientX: sx - 40, clientY: sy - 78 }));
      const draggedPos = TL.store.activePage().unfiledPos?.[n2] ?? { x: 0, y: 0 };

      // 3. 空白处拉框多选两张画板节点
      const board = document.querySelector('#unfiled-workbench .unfiled-board');
      const br = board.getBoundingClientRect();
      board.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, pointerId: 12, pointerType: 'mouse', clientX: br.left + 4, clientY: br.top + 4 }));
      window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, button: 0, pointerId: 12, pointerType: 'mouse', clientX: br.left + 580, clientY: br.top + 260 }));
      window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, button: 0, pointerId: 12, pointerType: 'mouse', clientX: br.left + 580, clientY: br.top + 260 }));
      const marqueeSelectedCount = TL.store.selectedIds().length;

      // 4. 拉远 n2 后为多选节点创建蓝图备注组 -> 自动聚拢并成组拖动
      TL.store.setUnfiledPositions(TL.store.unfiledId(pid), { [n2]: { x: 520, y: 200 } });
      TL.store.select(n1);
      TL.store.select(n2, null, { additive: true });
      const cmId = TL.unfiled.createCommentFromSelection();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const commentCountAfterCreate = document.querySelectorAll('#unfiled-workbench .freeform-comment').length;
      const p1Before = TL.store.activePage().unfiledPos[n1];
      const p2Before = TL.store.activePage().unfiledPos[n2];
      const gatheredClose = Math.abs(p2Before.x - p1Before.x) < 280 && Math.abs(p2Before.y - p1Before.y) < 160;

      // 拖动备注头整体移动 +60px
      const frame = document.querySelector('#unfiled-workbench .freeform-comment[data-comment-id="' + cmId + '"]');
      const head = frame.querySelector('.freeform-comment-head');
      const hr = head.getBoundingClientRect();
      // 先退出自动激活的标题输入框
      const renameInput = frame.querySelector('.freeform-comment-input');
      if (renameInput) renameInput.blur();
      head.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, pointerId: 13, pointerType: 'mouse', clientX: hr.left + 14, clientY: hr.top + 10 }));
      head.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, button: 0, pointerId: 13, pointerType: 'mouse', clientX: hr.left + 74, clientY: hr.top + 10 }));
      head.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, button: 0, pointerId: 13, pointerType: 'mouse', clientX: hr.left + 74, clientY: hr.top + 10 }));
      const p1After = TL.store.activePage().unfiledPos[n1];
      const movedTogetherDx = p1After.x - p1Before.x;

      // 选中备注框按 Delete：仅解散备注框，完整保留节点
      head.click();
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }));
      const afterDeleteCommentCount = TL.store.activePage().unfiledComments?.length ?? 0;
      const afterDeleteNodesKept = TL.store.activePage().unfiled.length;

      // 5. 资料库第三作用域同样支持蓝图备注组
      TL.unfiled.setScope('knowledge', true);
      const k1 = TL.knowledgeStore.addNode(undefined, { x: 40, y: 40 });
      const k2 = TL.knowledgeStore.addNode(undefined, { x: 380, y: 180 });
      TL.knowledgeStore.selectNodes([k1, k2]);
      TL.unfiled.render();
      TL.unfiled.createCommentFromSelection();
      const knowledgeCommentCount = TL.knowledgeStore.activeCategory().comments.length;

      return {
        collapsedHeight,
        expandedHeight,
        cardDraggable,
        guideCountDuringDrag,
        draggedX: draggedPos.x,
        draggedY: draggedPos.y,
        marqueeSelectedCount,
        commentCountAfterCreate,
        gatheredClose,
        movedTogetherDx,
        afterDeleteCommentCount,
        afterDeleteNodesKept,
        knowledgeCommentCount,
      };
    `);

    assert.strictEqual(res.collapsedHeight, 0, '收起后自由画板高度应为 0（与属性栏一致）');
    assert.ok(res.expandedHeight >= 140, `展开后自由画板高度应 >= 140，实际 ${res.expandedHeight}`);
    assert.strictEqual(res.cardDraggable, false, '自由画板卡片必须禁用原生 HTML5 draggable 防止打断 Pointer 拖拽');
    assert.ok(res.guideCountDuringDrag >= 1, '拖拽对齐时必须实时渲染 SVG 对齐引导线');
    assert.strictEqual(res.draggedX, 300, `拖拽 X 应精确落到 300，实际 ${res.draggedX}`);
    assert.strictEqual(res.draggedY, 40, `拖拽 Y 应磁吸对齐到 40，实际 ${res.draggedY}`);
    assert.strictEqual(res.marqueeSelectedCount, 2, '空白处拉框应同时选中两张画板节点');
    assert.strictEqual(res.commentCountAfterCreate, 1, '应渲染蓝图备注框');
    assert.strictEqual(res.gatheredClose, true, '原本不相邻的选中节点应自动聚拢在一起');
    assert.ok(Math.abs(res.movedTogetherDx - 60) <= 6, `拖动备注头应整组平移约 60px，实际 ${res.movedTogetherDx}`);
    assert.strictEqual(res.afterDeleteCommentCount, 0, '按 Delete 应解散备注框');
    assert.strictEqual(res.afterDeleteNodesKept, 2, '解散备注框必须完整保留组内节点');
    assert.strictEqual(res.knowledgeCommentCount, 1, '资料库页签同样必须支持蓝图备注组');
  });

  await suite.check('真实鼠标交互：自由画板单击/Ctrl/Shift 多选、拖拽中途自动保存/重绘不打断不回弹、空白处与备注框右键菜单', async () => {
    const mouseClick = async (x: number, y: number, opts?: { button?: 'left' | 'right'; modifiers?: number }) => {
      const button = opts?.button ?? 'left';
      const modifiers = opts?.modifiers ?? 0;
      const buttons = button === 'right' ? 2 : 1;
      await page.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, modifiers });
      await page.call('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button, buttons, clickCount: 1, modifiers });
      await page.call('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button, buttons: 0, clickCount: 1, modifiers });
    };

    // 1) 初始化 3 个当前页自由画板节点
    const setup = await page.evaluate<{ n1: string; n2: string; n3: string }>(`
      TL.store.reset();
      const pid = TL.store.activePage().id;
      TL.unfiled.setScope('page', true);
      const n1 = TL.store.addUnfiled(pid, { x: 40, y: 40 });
      TL.store.setField(n1, 'title', '鼠标卡一');
      const n2 = TL.store.addUnfiled(pid, { x: 280, y: 40 });
      TL.store.setField(n2, 'title', '鼠标卡二');
      const n3 = TL.store.addUnfiled(pid, { x: 520, y: 40 });
      TL.store.setField(n3, 'title', '鼠标卡三');
      TL.store.select(null);
      TL.unfiled.render();
      return { n1, n2, n3 };
    `);
    await nextFrames(page, 2);

    const getCardCenter = async (nodeId: string, scope: 'unfiled' | 'knowledge' = 'unfiled') => {
      const attr = scope === 'knowledge' ? 'data-knowledge-node-id' : 'data-unfiled-node-id';
      return page.evaluate<{ x: number; y: number }>(`
        const card = document.querySelector('#unfiled-workbench [${attr}="' + ${JSON.stringify(nodeId)} + '"] .node-card');
        const r = card.getBoundingClientRect();
        return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
      `);
    };

    // 2) 真实鼠标单击选中、Ctrl+Click 加选、Shift+Click 范围连选
    const c1 = await getCardCenter(setup.n1);
    const c2 = await getCardCenter(setup.n2);
    const c3 = await getCardCenter(setup.n3);

    await mouseClick(c1.x, c1.y);
    await nextFrames(page);
    const selAfterSingle = await page.evaluate<string[]>('return TL.store.selectedIds();');
    assert.deepStrictEqual(selAfterSingle, [setup.n1], '真实鼠标单击自由画板卡片应选中该节点');

    await mouseClick(c3.x, c3.y, { modifiers: 2 }); // Ctrl+Click
    await nextFrames(page);
    const selAfterCtrl = await page.evaluate<string[]>('return TL.store.selectedIds();');
    assert.deepStrictEqual(selAfterCtrl, [setup.n1, setup.n3], 'Ctrl+Click 应加选自由画板多个节点');

    await mouseClick(c1.x, c1.y);
    await nextFrames(page);
    await mouseClick(c3.x, c3.y, { modifiers: 8 }); // Shift+Click
    await nextFrames(page);
    const selAfterShift = await page.evaluate<string[]>('return TL.store.selectedIds();');
    assert.deepStrictEqual(selAfterShift, [setup.n1, setup.n2, setup.n3], 'Shift+Click 应范围连续选中画板节点');

    // 3) 真实鼠标拖拽节点中途遭遇 markSaved + unfiled.render()，不得被打断也不得回弹原位
    const beforeDragN2 = await page.evaluate<{ x: number; y: number }>(
      `return TL.store.activePage().unfiledPos[${JSON.stringify(setup.n2)}];`
    );
    await page.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c2.x, y: c2.y });
    await page.call('Input.dispatchMouseEvent', { type: 'mousePressed', x: c2.x, y: c2.y, button: 'left', buttons: 1, clickCount: 1 });
    await page.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c2.x + 25, y: c2.y + 30, buttons: 1 });
    await page.evaluate(`
      // 模拟自动保存状态刷新与外部触发画板重绘
      TL.store.markSaved('file');
      TL.unfiled.render();
      return true;
    `);
    await page.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c2.x + 60, y: c2.y + 90, buttons: 1 });
    await page.call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: c2.x + 60, y: c2.y + 90, button: 'left', buttons: 0, clickCount: 1 });
    await nextFrames(page, 2);

    const afterDragN2 = await page.evaluate<{ x: number; y: number }>(
      `return TL.store.activePage().unfiledPos[${JSON.stringify(setup.n2)}];`
    );
    assert.ok(
      Math.abs(afterDragN2.x - (beforeDragN2.x + 60)) <= 8 &&
        Math.abs(afterDragN2.y - (beforeDragN2.y + 90)) <= 8,
      `拖拽中途遭遇自动保存与重绘不应打断回弹：期望约 (${beforeDragN2.x + 60}, ${beforeDragN2.y + 90})，实际 (${afterDragN2.x}, ${afterDragN2.y})`,
    );

    // 4) 蓝图备注组在真实鼠标拖拽中途遭遇 markSaved + unfiled.render()，同样不得打断回弹
    const groupInfo = await page.evaluate<{ cmId: string; p1Before: { x: number; y: number }; hx: number; hy: number }>(`
      TL.store.select(${JSON.stringify(setup.n1)});
      TL.store.select(${JSON.stringify(setup.n2)}, null, { additive: true });
      const cmId = TL.unfiled.createCommentFromSelection();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const frame = document.querySelector('#unfiled-workbench .freeform-comment[data-comment-id="' + cmId + '"]');
      const inp = frame.querySelector('.freeform-comment-input');
      if (inp) inp.blur();
      await new Promise((r) => requestAnimationFrame(r));
      const head = document.querySelector('#unfiled-workbench .freeform-comment[data-comment-id="' + cmId + '"] .freeform-comment-head');
      const hr = head.getBoundingClientRect();
      return {
        cmId,
        p1Before: TL.store.activePage().unfiledPos[${JSON.stringify(setup.n1)}],
        hx: Math.round(hr.left + 20),
        hy: Math.round(hr.top + 10),
      };
    `);
    await page.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: groupInfo.hx, y: groupInfo.hy });
    await page.call('Input.dispatchMouseEvent', { type: 'mousePressed', x: groupInfo.hx, y: groupInfo.hy, button: 'left', buttons: 1, clickCount: 1 });
    await page.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: groupInfo.hx + 30, y: groupInfo.hy + 15, buttons: 1 });
    await page.evaluate(`TL.store.markSaved('file'); TL.unfiled.render(); return true;`);
    await page.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: groupInfo.hx + 70, y: groupInfo.hy + 35, buttons: 1 });
    await page.call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: groupInfo.hx + 70, y: groupInfo.hy + 35, button: 'left', buttons: 0, clickCount: 1 });
    await nextFrames(page, 2);

    const p1AfterGroup = await page.evaluate<{ x: number; y: number }>(
      `return TL.store.activePage().unfiledPos[${JSON.stringify(setup.n1)}];`
    );
    assert.ok(
      Math.abs(p1AfterGroup.x - (groupInfo.p1Before.x + 70)) <= 8 &&
        Math.abs(p1AfterGroup.y - (groupInfo.p1Before.y + 35)) <= 8,
      `备注组拖拽中途重绘不应回弹：期望约 (${groupInfo.p1Before.x + 70}, ${groupInfo.p1Before.y + 35})，实际 (${p1AfterGroup.x}, ${p1AfterGroup.y})`,
    );

    // 5) 自由画板空白处真实右键菜单：在此处新建节点 / 全选 / 粘贴 / 收起
    const blankPt = await page.evaluate<{ x: number; y: number; countBefore: number }>(`
      TL.store.select(${JSON.stringify(setup.n1)});
      TL.store.copyNodes();
      const board = document.querySelector('#unfiled-workbench .unfiled-board');
      const br = board.getBoundingClientRect();
      return {
        x: Math.round(br.right - 36),
        y: Math.round(br.bottom - 28),
        countBefore: TL.store.activePage().unfiled.length,
      };
    `);
    await mouseClick(blankPt.x, blankPt.y, { button: 'right' });
    await nextFrames(page);
    const pageMenu = await page.evaluate<{ labels: string[]; createdCount: number }>(`
      const items = Array.from(document.querySelectorAll('.menu .menu-item'));
      const labels = items.map((el) => el.textContent.trim());
      const createBtn = items.find((el) => el.textContent.includes('在此处新建节点'));
      createBtn?.click();
      return { labels, createdCount: TL.store.activePage().unfiled.length };
    `);
    assert.ok(pageMenu.labels.some((l) => l.includes('在此处新建节点')), `空白右键菜单应含新建项：${pageMenu.labels.join(', ')}`);
    assert.ok(pageMenu.labels.some((l) => l.includes('在此处粘贴')), `复制后空白右键菜单应含粘贴项：${pageMenu.labels.join(', ')}`);
    assert.ok(pageMenu.labels.some((l) => l.includes('全选当前画板节点')), `空白右键菜单应含全选项：${pageMenu.labels.join(', ')}`);
    assert.strictEqual(pageMenu.createdCount, blankPt.countBefore + 1, '点击「在此处新建节点」应新增 1 个节点');

    // 6) 资料库作用域真实鼠标 Ctrl/Shift 多选 + 空白处右键菜单
    const kSetup = await page.evaluate<{ k1: string; k2: string; k3: string }>(`
      TL.unfiled.setScope('knowledge', true);
      const cat = TL.knowledgeStore.activeCategory();
      for (const id of [...cat.rootIds]) TL.knowledgeStore.deleteNode(id);
      const k1 = TL.knowledgeStore.addNode(cat.id, { x: 40, y: 40 });
      const k2 = TL.knowledgeStore.addNode(cat.id, { x: 280, y: 40 });
      const k3 = TL.knowledgeStore.addNode(cat.id, { x: 520, y: 40 });
      TL.knowledgeStore.select(null);
      TL.unfiled.render();
      return { k1, k2, k3 };
    `);
    await nextFrames(page, 2);

    const kc1 = await getCardCenter(kSetup.k1, 'knowledge');
    const kc3 = await getCardCenter(kSetup.k3, 'knowledge');
    await mouseClick(kc1.x, kc1.y);
    await nextFrames(page);
    await mouseClick(kc3.x, kc3.y, { modifiers: 8 }); // Shift+Click 范围多选
    await nextFrames(page);
    const kShiftSel = await page.evaluate<string[]>('return TL.knowledgeStore.selectedNodeIds;');
    assert.deepStrictEqual(kShiftSel, [kSetup.k1, kSetup.k2, kSetup.k3], '资料库卡片应支持真实鼠标 Shift+Click 范围多选');

    await mouseClick(blankPt.x, blankPt.y, { button: 'right' });
    await nextFrames(page);
    const kMenuLabels = await page.evaluate<string[]>(`
      const labels = Array.from(document.querySelectorAll('.menu .menu-item')).map((el) => el.textContent.trim());
      document.querySelector('.menu')?.remove();
      return labels;
    `);
    assert.ok(kMenuLabels.some((l) => l.includes('在此处新建资料卡片')), `资料库空白右键菜单应含新建资料卡片：${kMenuLabels.join(', ')}`);
    assert.ok(kMenuLabels.some((l) => l.includes('全选当前分类卡片')), `资料库空白右键菜单应含全选当前分类卡片：${kMenuLabels.join(', ')}`);
  });

  await suite.check('应用图标离线加载、自由画板移除节点左上角圆环、嵌套备注组6项混合多选/快捷键/询问弹窗与拖入拖出', async () => {
    const mouseClick = async (x: number, y: number, opts?: { button?: 'left' | 'right'; modifiers?: number }) => {
      const button = opts?.button ?? 'left';
      const modifiers = opts?.modifiers ?? 0;
      const buttons = button === 'right' ? 2 : 1;
      await page.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, modifiers });
      await page.call('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button, buttons, clickCount: 1, modifiers });
      await page.call('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button, buttons: 0, clickCount: 1, modifiers });
    };
    const mouseDrag = async (x1: number, y1: number, x2: number, y2: number) => {
      await page.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1, y: y1 });
      await page.call('Input.dispatchMouseEvent', { type: 'mousePressed', x: x1, y: y1, button: 'left', buttons: 1, clickCount: 1 });
      await page.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: Math.round((x1 + x2) / 2), y: Math.round((y1 + y2) / 2), buttons: 1 });
      await page.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x2, y: y2, buttons: 1 });
      await page.call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x2, y: y2, button: 'left', buttons: 0, clickCount: 1 });
    };

    // 1) 应用图标 & 自由画板节点左上角圆环移除验证
    const iconAndAnchor = await page.evaluate<{
      hasFavicon: boolean;
      brandLoaded: boolean;
      canvasHasAnchor: boolean;
      unfiledAnchorCount: number;
      n1: string;
      n2: string;
      n3: string;
      n4: string;
      g1: string;
      g2: string;
    }>(`
      TL.store.reset();
      const ax = TL.store.activePage().axes[0].id;
      const cn = TL.store.addNodeToAxis(ax);
      TL.store.setField(cn, 'title', '主轴节点');

      const pid = TL.store.activePage().id;
      const cid = TL.store.unfiledId(pid);
      TL.unfiled.setScope('page', true);
      document.getElementById('workspace-center')?.style.setProperty('--unfiled-h', '380px');
      const n1 = TL.store.addUnfiled(pid, { x: 60, y: 110 });
      TL.store.setField(n1, 'title', '组一卡');
      const n2 = TL.store.addUnfiled(pid, { x: 320, y: 110 });
      TL.store.setField(n2, 'title', '组二卡');
      const n3 = TL.store.addUnfiled(pid, { x: 580, y: 110 });
      TL.store.setField(n3, 'title', '自由卡A');
      const n4 = TL.store.addUnfiled(pid, { x: 800, y: 110 });
      TL.store.setField(n4, 'title', '自由卡B');
      const g1 = TL.store.createUnfiledComment(cid, [n1], undefined, '备注一');
      const g2 = TL.store.createUnfiledComment(cid, [n2], undefined, '备注二');
      TL.store.select(null);
      TL.unfiled.render();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

      const fav = document.querySelector('link[rel="icon"]');
      const brand = document.getElementById('topbar-brand-icon');
      return {
        hasFavicon: Boolean(fav && fav.getAttribute('href')?.startsWith('data:image/png;base64,')),
        brandLoaded: Boolean(brand && brand.complete && brand.naturalWidth > 0),
        canvasHasAnchor: Boolean(document.querySelector('#canvas .node-anchor')),
        unfiledAnchorCount: document.querySelectorAll('#unfiled-workbench .node-anchor').length,
        n1, n2, n3, n4, g1, g2,
      };
    `);
    assert.strictEqual(iconAndAnchor.hasFavicon, true, '离线页头应内嵌 PNG favicon');
    assert.strictEqual(iconAndAnchor.brandLoaded, true, '顶栏品牌图标应成功加载');
    assert.strictEqual(iconAndAnchor.canvasHasAnchor, true, '主画布纵向时间轴顶层节点应保留主轴圆环锚点');
    assert.strictEqual(iconAndAnchor.unfiledAnchorCount, 0, '自由画板卡片不应再渲染左上角圆环锚点');

    const headCenter = async (cmId: string) =>
      page.evaluate<{ x: number; y: number }>(`
        const el = document.querySelector('#unfiled-workbench .freeform-comment[data-comment-id="' + ${JSON.stringify(cmId)} + '"] .freeform-comment-head');
        const r = el.getBoundingClientRect();
        return { x: Math.round(r.left + 28), y: Math.round(r.top + r.height / 2) };
      `);
    const cardCenter = async (nodeId: string) =>
      page.evaluate<{ x: number; y: number }>(`
        const el = document.querySelector('#unfiled-workbench .unfiled-item[data-unfiled-node-id="' + ${JSON.stringify(nodeId)} + '"] .node-card');
        const r = el.getBoundingClientRect();
        return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
      `);

    // 2) 需求 6：Ctrl 选中组内节点 n1 + 组外节点 n3，按 C 必须拦截并弹警告，不破坏原组
    const pN1 = await cardCenter(iconAndAnchor.n1);
    const pN3 = await cardCenter(iconAndAnchor.n3);
    await mouseClick(pN1.x, pN1.y);
    await nextFrames(page);
    await mouseClick(pN3.x, pN3.y, { modifiers: 2 });
    await nextFrames(page);
    const blockedRes = await page.evaluate<{ cmCount: number; toastText: string }>(`
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', code: 'KeyC', bubbles: true, cancelable: true }));
      return {
        cmCount: TL.store.activePage().unfiledComments.length,
        toastText: document.getElementById('toast')?.textContent?.trim() ?? '',
      };
    `);
    assert.strictEqual(blockedRes.cmCount, 2, '跨组边界选择按 C 不得新建或破坏原备注组');
    assert.ok(blockedRes.toastText.includes('破坏原有分组结构'), `应给出跨组禁止提示，实际：${blockedRes.toastText}`);

    // 3) 需求 1：Ctrl 同时选中两个组 g1 + g2，按 C 弹出询问对话框，点击「在外面套上一个组」
    const hG1 = await headCenter(iconAndAnchor.g1);
    const hG2 = await headCenter(iconAndAnchor.g2);
    await mouseClick(hG1.x, hG1.y);
    await nextFrames(page);
    await mouseClick(hG2.x, hG2.y, { modifiers: 2 });
    await nextFrames(page);

    const multiGroupSel = await page.evaluate<string[]>('return TL.unfiled.getSelectedCommentIds();');
    assert.deepStrictEqual(multiGroupSel, [iconAndAnchor.g1, iconAndAnchor.g2], 'Ctrl+Click 应同时选中多个备注组');

    const dialogOpened = await page.evaluate<{ title: string; btnLabels: string[] }>(`
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', code: 'KeyC', bubbles: true, cancelable: true }));
      const dlg = document.querySelector('.dialog');
      const title = dlg?.querySelector('.dialog-title')?.textContent?.trim() ?? '';
      const btnLabels = Array.from(dlg?.querySelectorAll('.dialog-actions button') ?? []).map((b) => b.textContent.trim());
      const wrapBtn = Array.from(dlg?.querySelectorAll('.dialog-actions button') ?? []).find((b) => b.textContent.includes('在外面套上一个组'));
      wrapBtn?.click();
      return { title, btnLabels };
    `);
    await nextFrames(page, 2);
    assert.strictEqual(dialogOpened.title, '为多个备注组添加备注');
    assert.ok(dialogOpened.btnLabels.some((t) => t.includes('重新组合并备注')));
    assert.ok(dialogOpened.btnLabels.some((t) => t.includes('在外面套上一个组')));

    const nestedState = await page.evaluate<{
      outerId: string;
      childIds: string[];
      outerHeadBottom: number;
      innerHeadTop: number;
    }>(`
      // 关闭自动激活的外层标题输入框
      document.querySelector('.freeform-comment-input')?.blur();
      await new Promise((r) => requestAnimationFrame(r));
      const cms = TL.store.activePage().unfiledComments;
      const outer = cms.find((c) => (c.childCommentIds?.length ?? 0) === 2);
      const oHead = document.querySelector('.freeform-comment[data-comment-id="' + outer.id + '"] .freeform-comment-head').getBoundingClientRect();
      const iHead = document.querySelector('.freeform-comment[data-comment-id="' + outer.childCommentIds[0] + '"] .freeform-comment-head').getBoundingClientRect();
      return {
        outerId: outer.id,
        childIds: outer.childCommentIds,
        outerHeadBottom: oHead.bottom,
        innerHeadTop: iHead.top,
      };
    `);
    assert.deepStrictEqual(nestedState.childIds, [iconAndAnchor.g1, iconAndAnchor.g2]);
    assert.ok(nestedState.outerHeadBottom < nestedState.innerHeadTop, '外层备注标题栏应严格位于内层子组标题栏上方无重叠');

    // 4) 需求 2：同时选中单个外层组 outer + 自由节点 n3，用快捷键 Alt+C 直接将 n3 加入 outer
    const hOuter = await headCenter(nestedState.outerId);
    const pN3Now = await cardCenter(iconAndAnchor.n3);
    await mouseClick(hOuter.x, hOuter.y);
    await nextFrames(page);
    await mouseClick(pN3Now.x, pN3Now.y, { modifiers: 2 });
    await nextFrames(page);

    const mixedState = await page.evaluate<{ selCm: string[]; selNd: string[]; joined: boolean }>(`
      const selCm = TL.unfiled.getSelectedCommentIds();
      const selNd = TL.store.selectedIds();
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', code: 'KeyC', altKey: true, bubbles: true, cancelable: true }));
      const outer = TL.store.activePage().unfiledComments.find((c) => c.id === ${JSON.stringify(nestedState.outerId)});
      return { selCm, selNd, joined: Boolean(outer && outer.nodeIds.includes(${JSON.stringify(iconAndAnchor.n3)})) };
    `);
    await nextFrames(page, 2);
    assert.deepStrictEqual(mixedState.selCm, [nestedState.outerId], '混合选择应保留选中组');
    assert.deepStrictEqual(mixedState.selNd, [iconAndAnchor.n3], '混合选择应同时保留选中节点');
    assert.strictEqual(mixedState.joined, true, '按 Alt+C 应直接将选中节点加入该组');

    // 5) 需求 4 & 5：真实鼠标将组外节点 n4 拖入 g2，再将子组 g2 拖出 outer 到空白区
    const dragPts = await page.evaluate<{
      n4x: number; n4y: number;
      g2cx: number; g2cy: number;
      blankX: number; blankY: number;
    }>(`
      const n4El = document.querySelector('.unfiled-item[data-unfiled-node-id="' + ${JSON.stringify(iconAndAnchor.n4)} + '"] .node-card');
      const g2El = document.querySelector('.freeform-comment[data-comment-id="' + ${JSON.stringify(iconAndAnchor.g2)} + '"]');
      n4El.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      g2El.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const r4 = n4El.getBoundingClientRect();
      const rg2 = g2El.getBoundingClientRect();
      const rb = document.querySelector('#unfiled-workbench .unfiled-board').getBoundingClientRect();
      return {
        n4x: Math.round(r4.left + r4.width / 2),
        n4y: Math.round(r4.top + r4.height / 2),
        g2cx: Math.round(rg2.left + rg2.width / 2),
        g2cy: Math.round(rg2.top + rg2.height / 2),
        blankX: Math.round(rb.right - 90),
        blankY: Math.round(rb.bottom - 36),
      };
    `);
    await mouseDrag(dragPts.n4x, dragPts.n4y, dragPts.g2cx, dragPts.g2cy);
    await nextFrames(page, 2);
    const n4InG2 = await page.evaluate<boolean>(`
      const g2 = TL.store.activePage().unfiledComments.find((c) => c.id === ${JSON.stringify(iconAndAnchor.g2)});
      return Boolean(g2 && g2.nodeIds.includes(${JSON.stringify(iconAndAnchor.n4)}));
    `);
    assert.strictEqual(n4InG2, true, '真实鼠标将组外节点拖入子组 g2 后应成为 g2 成员');

    const hG2Now = await headCenter(iconAndAnchor.g2);
    await mouseDrag(hG2Now.x, hG2Now.y, dragPts.blankX, dragPts.blankY);
    await nextFrames(page, 2);
    const g2DraggedOut = await page.evaluate<boolean>(`
      const outer = TL.store.activePage().unfiledComments.find((c) => c.id === ${JSON.stringify(nestedState.outerId)});
      return Boolean(outer && !(outer.childCommentIds ?? []).includes(${JSON.stringify(iconAndAnchor.g2)}));
    `);
    assert.strictEqual(g2DraggedOut, true, '真实鼠标将内层子组 g2 拖出 outer 后应脱离 outer 成为独立顶层组');

    // 6) 需求 3：同时选中多个组 outer + g2 后按 Alt+C 直接重新组合并为一个备注组
    await page.evaluate(`
      TL.unfiled.selectComments([${JSON.stringify(nestedState.outerId)}, ${JSON.stringify(iconAndAnchor.g2)}]);
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', code: 'KeyC', altKey: true, bubbles: true, cancelable: true }));
      return true;
    `);
    await nextFrames(page, 2);
    const mergedCount = await page.evaluate<{ cmCount: number; memberCount: number }>(`
      document.querySelector('.freeform-comment-input')?.blur();
      const cms = TL.store.activePage().unfiledComments;
      return { cmCount: cms.length, memberCount: cms[0]?.nodeIds.length ?? 0 };
    `);
    assert.strictEqual(mergedCount.cmCount, 1, 'Alt+C 重新组合并后应合并为 1 个备注组');
    assert.strictEqual(mergedCount.memberCount, 4, '合并后的备注组应包含全部 4 个节点');
    await page.evaluate(`document.getElementById('workspace-center')?.style.setProperty('--unfiled-h', '240px'); return true;`);
  });

  await suite.check('v2.1.0 三套外观切换、空白轴新手引导、顶栏单击改项目名、拉框多选与移动端（390px）零溢出适配', async () => {
    // 1. 空白轴引导卡点击创建首个节点 & 顶栏单击改项目名
    const uxRes = await page.evaluate<{
      nodeAfterEmptyBtn: number;
      renamedTitle: string;
      dirtyDotActive: boolean;
      warmAppearance: string;
      darkAppearance: string;
      gridEnabled: boolean;
    }>(`
      TL.store.reset();
      const emptyBtn = document.querySelector('.axis-empty-btn');
      emptyBtn?.click();
      const nodeAfterEmptyBtn = TL.store.nodeCount();

      // 单击顶栏项目名就地重命名
      const pname = document.getElementById('project-name');
      pname?.click();
      const inp = pname?.querySelector('input');
      if (inp) {
        inp.value = '我的故事板项目';
        inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      }
      const renamedTitle = TL.store.project.meta.title;
      const dirtyDotActive = Boolean(document.getElementById('project-dirty-dot')?.classList.contains('is-dirty'));

      // 切换暖纸 / 深色外观与画布点阵，最后还原为浅色
      document.querySelector('#view-menu-popover [data-appearance-opt="warm"]')?.click();
      const warmAppearance = document.documentElement.dataset.appearance || '';
      document.querySelector('#view-menu-popover [data-appearance-opt="dark"]')?.click();
      const darkAppearance = document.documentElement.dataset.appearance || '';
      document.getElementById('btn-canvas-grid-toggle')?.click();
      const gridEnabled = document.body.classList.contains('has-canvas-grid');
      document.getElementById('btn-canvas-grid-toggle')?.click();
      document.querySelector('#view-menu-popover [data-appearance-opt="light"]')?.click();

      return { nodeAfterEmptyBtn, renamedTitle, dirtyDotActive, warmAppearance, darkAppearance, gridEnabled };
    `);
    assert.strictEqual(uxRes.nodeAfterEmptyBtn, 1, '点击空白轴引导按钮应直接创建首个节点');
    assert.strictEqual(uxRes.renamedTitle, '我的故事板项目', '单击顶栏项目名应支持就地改名');
    assert.strictEqual(uxRes.dirtyDotActive, true, '修改后顶栏保存状态圆点应标亮为未保存态');
    assert.strictEqual(uxRes.warmAppearance, 'warm');
    assert.strictEqual(uxRes.darkAppearance, 'dark');
    assert.strictEqual(uxRes.gridEnabled, true);

    // 2. 画布空白处鼠标拉框多选两个节点
    await page.evaluate(`
      const ax = TL.store.activePage().axes[0].id;
      TL.store.addNodeToAxis(ax);
      TL.store.select(null);
      return true;
    `);
    await nextFrames(page);
    const box = await page.evaluate<{ x1: number; y1: number; x2: number; y2: number }>(`
      const cards = Array.from(document.querySelectorAll('.node-card'));
      const r0 = cards[0].getBoundingClientRect();
      const r1 = cards[1].getBoundingClientRect();
      return {
        x1: Math.min(r0.left, r1.left) - 18,
        y1: Math.min(r0.top, r1.top) - 18,
        x2: Math.max(r0.right, r1.right) + 18,
        y2: Math.max(r0.bottom, r1.bottom) + 18,
      };
    `);
    await page.evaluate(`
      const canvas = document.getElementById('canvas');
      canvas.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, pointerType: 'mouse', button: 0, clientX: ${box.x1}, clientY: ${box.y1}, bubbles: true }));
      window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, pointerType: 'mouse', buttons: 1, clientX: ${box.x2}, clientY: ${box.y2}, bubbles: true }));
      window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, pointerType: 'mouse', button: 0, clientX: ${box.x2}, clientY: ${box.y2}, bubbles: true }));
      return true;
    `);
    const marqueeSelected = await page.evaluate<number>('return TL.store.selectedIds().length;');
    assert.strictEqual(marqueeSelected, 2, '鼠标拉框应一次性多选框内全部节点');

    // 3. 移动端窄屏（390x844）顶栏零横向溢出、⋯ 更多菜单、遮罩收起与底部胶囊条
    await page.call('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await nextFrames(page);
    const mobile = await page.evaluate<{
      dockVisible: boolean;
      hasMoreBtn: boolean;
      topbarNoOverflow: boolean;
      mobileMoreVisible: boolean;
      morePopoverOpened: boolean;
      panelActive: boolean;
      closedByBackdrop: boolean;
      unfiledActive: boolean;
      manifestCount: number;
    }>(`
      const topbar = document.getElementById('topbar');
      const topbarNoOverflow = Boolean(topbar && topbar.scrollWidth <= topbar.clientWidth + 2);
      const moreTrigger = document.getElementById('btn-mobile-more');
      const mobileMoreVisible = Boolean(moreTrigger && getComputedStyle(moreTrigger).display !== 'none');
      moreTrigger?.click();
      const morePopoverOpened = !document.getElementById('mobile-more-popover')?.hidden;
      moreTrigger?.click();

      const dock = document.getElementById('mobile-dock');
      const dockVisible = Boolean(dock && getComputedStyle(dock).display !== 'none');
      const hasMoreBtn = Boolean(document.querySelector('.node-more-btn'));
      dock?.querySelector('[data-mobile-view="panel"]')?.click();
      const panelActive = document.body.classList.contains('mobile-view-panel');
      document.getElementById('mobile-backdrop')?.click();
      const closedByBackdrop = document.body.classList.contains('mobile-view-canvas');
      dock?.querySelector('[data-mobile-view="unfiled"]')?.click();
      const unfiledActive = document.body.classList.contains('mobile-view-unfiled');
      dock?.querySelector('[data-mobile-view="canvas"]')?.click();
      const manifestCount = document.querySelectorAll('link[rel="manifest"]').length;
      return {
        dockVisible,
        hasMoreBtn,
        topbarNoOverflow,
        mobileMoreVisible,
        morePopoverOpened,
        panelActive,
        closedByBackdrop,
        unfiledActive,
        manifestCount,
      };
    `);
    await page.call('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    assert.strictEqual(mobile.topbarNoOverflow, true, '手机 390px 顶栏不得出现横向溢出');
    assert.strictEqual(mobile.mobileMoreVisible, true, '手机端应展示顶栏 ⋯ 更多菜单按钮');
    assert.strictEqual(mobile.morePopoverOpened, true, '点击 ⋯ 应展开移动端工具弹层');
    assert.strictEqual(mobile.dockVisible, true, '窄屏下应显示底部切换胶囊条');
    assert.strictEqual(mobile.hasMoreBtn, true, '节点卡片应包含触屏 ⋯ 操作按钮');
    assert.strictEqual(mobile.panelActive, true);
    assert.strictEqual(mobile.closedByBackdrop, true, '点击抽屉半透明遮罩应平滑收起回到画布');
    assert.strictEqual(mobile.unfiledActive, true);
    assert.strictEqual(mobile.manifestCount, 0, 'file:// 离线模式下不得挂载 manifest 避免 CORS 报错');
  });
}

async function runSplitWindowSection(suite: TestSuite, page: CdpPage): Promise<void> {
  await suite.check('分屏视图：支持左右/上下分屏、同页多窗格实时同步编辑、独立切页、屏幕上限保护与关闭回归单窗格', async () => {
    const res = await page.evaluate<{
      initialDirty: boolean;
      afterSplitDirty: boolean;
      paneCountAfter2: number;
      samePageCount: number;
      bothSyncedTitle: boolean;
      verticalDirOk: boolean;
      capBlockedAt4: boolean;
      backToSinglePane: boolean;
      singleHeaderHidden: boolean;
    }>(`
      TL.splitView.closeAllSplits();
      TL.store.reset();
      const p1 = TL.store.activePage().id;
      const ax1 = TL.store.activePage().axes[0].id;
      const n1 = TL.store.addNodeToAxis(ax1);
      TL.store.setField(n1, 'title', '初始标题');
      const p2 = TL.store.addPage('第二页');
      const ax2 = TL.store.findPage(p2).axes[0].id;
      const n2 = TL.store.addNodeToAxis(ax2);
      TL.store.setField(n2, 'title', '第二页节点');
      TL.store.setActivePage(p1);
      TL.store.markSaved('file');

      const initialDirty = TL.store.isDirty();
      // 1) 同页右侧分屏（不标脏）
      const opened1 = TL.splitView.openSplit(p1, 'horizontal');
      const afterSplitDirty = TL.store.isDirty();
      const paneCountAfter2 = TL.splitView.getPanes().length;
      const samePageCount = TL.splitView.getPanes().filter((p) => p.pageId === p1).length;

      // 2) 编辑节点标题 -> 两个同页窗格均实时同步渲染新标题
      TL.store.setField(n1, 'title', '双窗格同步标题');
      const cardsInStage = Array.from(document.querySelectorAll('#split-stage .node-title')).map((el) => el.textContent);
      const bothSyncedTitle = cardsInStage.filter((t) => t === '双窗格同步标题').length === 2;

      // 3) 切换第二个窗格独立浏览第二页 + 切上下分屏方向
      const secondId = TL.splitView.getPanes()[1].id;
      TL.splitView.setPanePage(secondId, p2);
      TL.splitView.setDirection('vertical');
      const verticalDirOk =
        document.getElementById('split-stage')?.classList.contains('split-dir-vertical') === true &&
        TL.splitView.getPanes()[0].pageId === p1 &&
        TL.splitView.getPanes()[1].pageId === p2;

      // 4) 1440px 默认上限为 3 格：第 3 格成功，第 4 格被上限拦截
      const opened3 = TL.splitView.openSplit(p1, 'vertical');
      const opened4 = TL.splitView.openSplit(p2, 'vertical');
      const capBlockedAt4 = opened1 && opened3 && !opened4 && TL.splitView.getPanes().length === TL.splitView.getMaxPanes();

      // 5) 关闭分屏回归单窗格，顶栏隐藏
      TL.splitView.closeAllSplits();
      const backToSinglePane = TL.splitView.getPanes().length === 1 && !TL.splitView.isSplit;
      const singleHeaderHidden = Boolean(document.querySelector('.split-pane-header')?.hidden);
      return {
        initialDirty,
        afterSplitDirty,
        paneCountAfter2,
        samePageCount,
        bothSyncedTitle,
        verticalDirOk,
        capBlockedAt4,
        backToSinglePane,
        singleHeaderHidden,
      };
    `);

    assert.strictEqual(res.initialDirty, false);
    assert.strictEqual(res.afterSplitDirty, false, '打开分屏属纯 ViewState，不得标脏项目');
    assert.strictEqual(res.paneCountAfter2, 2);
    assert.strictEqual(res.samePageCount, 2, '应支持同页多窗格对照');
    assert.strictEqual(res.bothSyncedTitle, true, '同页双窗格应实时同步节点修改');
    assert.strictEqual(res.verticalDirOk, true, '应支持上下分屏且各窗格独立显示不同页面');
    assert.strictEqual(res.capBlockedAt4, true, '超过屏幕默认分屏上限时应阻止继续分屏');
    assert.strictEqual(res.backToSinglePane, true);
    assert.strictEqual(res.singleHeaderHidden, true, '单窗格模式下应隐藏分屏头保持界面干净');
  });

  await suite.check('新窗口打开：同源 about:blank 子窗口实时同步编辑、共享撤销栈并受窗口数量上限约束', async () => {
    const res = await page.evaluate<{
      openedCount: number;
      childHasNode: boolean;
      realtimeSynced: boolean;
      sharedUndoWorks: boolean;
      capEnforced: boolean;
      closedCount: number;
    }>(`
      TL.multiWindow.closeAll();
      TL.store.reset();
      const p1 = TL.store.activePage().id;
      const ax1 = TL.store.activePage().axes[0].id;
      const n1 = TL.store.addNodeToAxis(ax1);
      TL.store.setField(n1, 'title', '主窗初始节点');
      TL.store.markSaved('file');

      const w1 = TL.multiWindow.openPageWindow(p1);
      const childHasNode = Boolean(
        w1 && Array.from(w1.win.document.querySelectorAll('.node-title')).some((el) => el.textContent === '主窗初始节点')
      );

      // 在主窗口修改 -> 子窗口实时同步
      TL.store.setField(n1, 'title', '跨窗口同步文本');
      const realtimeSynced = Boolean(
        w1 && Array.from(w1.win.document.querySelectorAll('.node-title')).some((el) => el.textContent === '跨窗口同步文本')
      );

      // 在子窗口触发 Ctrl+Z 撤销 -> 共享撤销栈回退到「主窗初始节点」
      if (w1) {
        w1.win.dispatchEvent(new w1.win.KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
      }
      const sharedUndoWorks = TL.store.findNode(n1)?.title === '主窗初始节点';

      // 验证多窗口数量上限（含主窗口共 getMaxWindows() 个）
      const maxTotal = TL.multiWindow.getMaxWindows();
      let capEnforced = false;
      for (let i = 0; i < maxTotal + 2; i++) {
        const next = TL.multiWindow.openPageWindow(p1);
        if (!next) {
          capEnforced = TL.multiWindow.count === maxTotal - 1;
          break;
        }
      }
      const openedCount = TL.multiWindow.count;
      TL.multiWindow.closeAll();
      const closedCount = TL.multiWindow.count;

      return { openedCount, childHasNode, realtimeSynced, sharedUndoWorks, capEnforced, closedCount };
    `);

    assert.strictEqual(res.childHasNode, true, '新窗口应渲染目标页面节点');
    assert.strictEqual(res.realtimeSynced, true, '主窗口编辑应实时同步到新窗口');
    assert.strictEqual(res.sharedUndoWorks, true, '子窗口 Ctrl+Z 应与主窗口共享同一撤销栈');
    assert.strictEqual(res.capEnforced, true, '新窗口数量应受屏幕分辨率默认上限保护');
    assert.ok(res.openedCount >= 1);
    assert.strictEqual(res.closedCount, 0);
  });
}

async function main(): Promise<void> {
  const suite = createSuite('e2e-canvas');
  const browser = await launch();

  try {
    const page = await browser.newPage(DIST_INDEX_URL);
    const ui = attachBrowser(browser, page);
    await ui.waitFor('Boolean(window.TL)', '等待应用挂载 TL');

    await suite.section('layout', () => runLayoutSection(suite, page, ui));
    await suite.section('connectors', () => runConnectorsSection(suite, page));
    await suite.section('alt', () => runAltSection(suite, page, ui));
    await suite.section('zoom', () => runZoomSection(suite, page));
    await suite.section('unfiled', () => runUnfiledSection(suite, page));
    await suite.section('split-window', () => runSplitWindowSection(suite, page));

    await suite.check('全程零控制台错误与未捕获异常', () => {
      assert.strictEqual(page.errors.length, 0, `发现异常：${page.errors.join(' | ')}`);
    });
  } finally {
    await browser.close();
  }

  suite.finish();
}

await main();
