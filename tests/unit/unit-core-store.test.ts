import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { BRANCH_COLORS, FORMAT, MAX_EMBED_BYTES, NODE_THEMES, UNDO_LIMIT, VERSION } from '../../src/core/constants.ts';
import {
  branchColor,
  colorChoicesForTheme,
  colorLabelsForTheme,
  connectorStyle,
  nodeThemeId,
  shade,
  tint,
} from '../../src/core/utils/color.ts';
import { mergeProjects } from '../../src/core/merge/merge.ts';
import { cnNum, formatSize, guessMime, safeFileName } from '../../src/core/utils/format.ts';
import { normalizeProject } from '../../src/core/model/schema.ts';
import { emptyProject } from '../../src/core/model/tree.ts';
import { computeMovePlan } from '../../src/core/ops/nodes.ts';
import { createStore } from '../../src/core/store/store.ts';
import type { Project } from '../../src/core/model/types.ts';
import type { AssetRuntimeProvider } from '../../src/ui/types.ts';

describe('unit-core (part 1): 工具函数、v4 结构校验与 Immer 补丁 Store (R-01 ~ R-03)', () => {
  it('通用工具函数边界：cnNum、safeFileName、formatSize、配色', () => {
    assert.equal(cnNum(1), '一');
    assert.equal(cnNum(10), '十');
    assert.equal(cnNum(12), '十二');
    assert.equal(cnNum(20), '二十');
    assert.equal(cnNum(25), '二十五');
    assert.equal(cnNum(99), '九十九');
    assert.equal(cnNum(100), '100');

    assert.equal(safeFileName('a/b\\c:d*e?f"g<h>i|j'), 'a_b_c_d_e_f_g_h_i_j');
    assert.equal(safeFileName('...'), '未命名');
    assert.equal(safeFileName(''), '未命名');
    assert.equal(safeFileName('x'.repeat(120)).length, 80);

    assert.equal(formatSize(0), '0 B');
    assert.equal(formatSize(MAX_EMBED_BYTES), '200.0 MB');

    assert.equal(branchColor(-1), branchColor(7));
    assert.match(tint('#e8837e', 0.62), /^#[0-9a-f]{6}$/);
    assert.match(shade('#e8837e', 0.7), /^#[0-9a-f]{6}$/);
    assert.equal(connectorStyle('rounded'), 'rounded');
    assert.equal(connectorStyle('invalid'), 'curve');
  });

  it('normalizeProject：严格拦截非法格式、旧版本、未来版本、重复 ID、缺子节点与成环', () => {
    assert.throws(() => normalizeProject(null), /内容为空或不是有效的 JSON/);
    assert.throws(() => normalizeProject([]), /内容为空或不是有效的 JSON/);
    assert.throws(() => normalizeProject({ format: 'wrong', version: VERSION }), /这不是时间轴编辑工具的项目文件/);
    assert.throws(() => normalizeProject({ format: FORMAT, version: '2abc' }), /缺少有效的版本号/);
    assert.throws(() => normalizeProject({ format: FORMAT, version: 3 }), /旧版格式/);
    assert.throws(() => normalizeProject({ format: FORMAT, version: 99 }), /更新版本的工具创建/);

    // 页面 ID 重复 & 跨页面时间轴 ID 重复
    const base = emptyProject();
    assert.throws(
      () =>
        normalizeProject({
          ...base,
          pages: [
            { id: 'p_dup', title: '一', axes: [{ id: 'a1', title: '轴1', nodes: [] }], unfiled: [] },
            { id: 'p_dup', title: '二', axes: [{ id: 'a2', title: '轴2', nodes: [] }], unfiled: [] },
          ],
        }),
      /页面 ID 重复/
    );
    assert.throws(
      () =>
        normalizeProject({
          ...base,
          pages: [
            { id: 'p1', title: '一', axes: [{ id: 'ax_dup', title: '轴1', nodes: [] }], unfiled: [] },
            { id: 'p2', title: '二', axes: [{ id: 'ax_dup', title: '轴2', nodes: [] }], unfiled: [] },
          ],
        }),
      /时间轴 ID 重复/
    );

    // 子节点不存在
    assert.throws(
      () =>
        normalizeProject({
          ...base,
          pages: [{ id: 'p1', title: '一', axes: [{ id: 'a1', title: '轴', nodes: ['n1'] }], unfiled: [] }],
          nodes: {
            n1: { id: 'n1', title: '甲', body: '', time: '', color: '', media: [], links: [], children: ['n_missing'] },
          },
        }),
      /找不到节点「n_missing」/
    );

    // 成环 & 孤立环
    assert.throws(
      () =>
        normalizeProject({
          ...base,
          pages: [{ id: 'p1', title: '一', axes: [{ id: 'a1', title: '轴', nodes: ['n1'] }], unfiled: [] }],
          nodes: {
            n1: { id: 'n1', title: '甲', body: '', time: '', color: '', media: [], links: [], children: ['n2'] },
            n2: { id: 'n2', title: '乙', body: '', time: '', color: '', media: [], links: [], children: ['n1'] },
          },
        }),
      /被重复引用或形成了环/
    );
    assert.throws(
      () =>
        normalizeProject({
          ...base,
          pages: [{ id: 'p1', title: '一', axes: [{ id: 'a1', title: '轴', nodes: [] }], unfiled: [] }],
          nodes: {
            c1: { id: 'c1', title: '孤环1', body: '', time: '', color: '', media: [], links: [], children: ['c2'] },
            c2: { id: 'c2', title: '孤环2', body: '', time: '', color: '', media: [], links: [], children: ['c1'] },
          },
        }),
      /被重复引用或形成了环/
    );
  });

  it('normalizeProject：防原型污染、3500 层极深树显式栈不爆栈、孤儿回收与坏链接清理', () => {
    // 1. __proto__ / constructor 作为节点 ID 绝不污染 Object.prototype
    const protoPayload = JSON.parse(
      `{"format":"${FORMAT}","version":${VERSION},"pages":[{"id":"p1","title":"页","axes":[{"id":"a1","title":"轴","nodes":["__proto__","constructor"]}],"unfiled":[]}],"nodes":{"__proto__":{"id":"__proto__","title":"特殊1","polluted":"yes","children":[]},"constructor":{"id":"constructor","title":"特殊2","children":[]}}}`
    );
    const normProto = normalizeProject(protoPayload);
    assert.equal(({} as Record<string, unknown>).polluted, undefined, 'Object.prototype 不得被污染');
    assert.equal(normProto.project.nodes['__proto__']?.title, '特殊1');
    assert.equal(normProto.project.nodes['constructor']?.title, '特殊2');

    // 2. 3500 层深度树不爆栈
    const depth = 3500;
    const deepNodes: Record<string, unknown> = {};
    for (let i = 0; i < depth; i++) {
      deepNodes[`n_${i}`] = {
        id: `n_${i}`,
        title: `层${i}`,
        children: i + 1 < depth ? [`n_${i + 1}`] : [],
      };
    }
    const store = createStore();
    store.load({
      format: FORMAT,
      version: VERSION,
      pages: [{ id: 'p1', title: '深页', axes: [{ id: 'a1', title: '深轴', nodes: ['n_0'] }], unfiled: [] }],
      nodes: deepNodes,
    });
    assert.equal(store.nodeCount(), depth);
    assert.equal(store.subtreeIds('n_0').length, depth);
    assert.equal(store.isInside(`n_${depth - 1}`, 'n_0'), true);
    assert.equal(store.locate(`n_${depth - 1}`)?.parentId, `n_${depth - 2}`);

    // 3. 孤儿节点收入首页 unfiled、embed 素材自动补 file、自指/悬空链接丢弃并告警
    const repairRes = normalizeProject({
      format: FORMAT,
      version: VERSION,
      assets: {
        as1: { name: 'pic.png', mime: 'image/png', mode: 'embed', file: '' },
      },
      pages: [],
      nodes: {
        orphan1: {
          id: 'orphan1',
          title: '游离父',
          links: [
            { type: 'node', target: 'orphan1', label: '自指' },
            { type: 'node', target: 'ghost', label: '不存在' },
          ],
          children: ['orphan2'],
        },
        orphan2: { id: 'orphan2', title: '游离子', children: [] },
      },
    });
    assert.equal(repairRes.project.assets.as1?.file, 'assets/as1.png');
    assert.deepEqual(repairRes.project.pages[0]?.unfiled, ['orphan1']);
    assert.equal(repairRes.project.nodes.orphan1?.links.length, 0);
    assert.equal(repairRes.warnings.length, 3);
  });

  it('Immer 补丁撤销栈：增删改移、500ms 合并与保存点断开、批处理、超 100 步栈上限仍保住保存点', () => {
    const s = createStore();
    const startJson = s.serialize();
    assert.equal(s.isDirty(), false);

    const axisId = s.activePage().axes[0]!.id;
    const n1 = s.addNodeToAxis(axisId)!;
    assert.equal(s.isDirty(), true);

    // 连续 setField 同节点同字段在 500ms 内合并为一步撤销
    s.setField(n1, 'title', '第');
    s.setField(n1, 'title', '第一');
    s.setField(n1, 'title', '第一站');
    assert.equal(s.undo(), '修改标题');
    assert.equal(s.findNode(n1)?.title, '');
    assert.equal(s.undo(), '新增节点');
    assert.equal(s.isDirty(), false);
    assert.equal(s.serialize(), startJson, '全部撤销后 JSON 含 updatedAt 应精确还原');

    // markSaved 必须断开 500ms 输入合并
    s.redo(); // 新增节点
    s.setField(n1, 'title', '保存前');
    s.markSaved('file');
    assert.equal(s.isDirty(), false);
    s.setField(n1, 'title', '保存后立刻改');
    assert.equal(s.isDirty(), true);
    assert.equal(s.undo(), '修改标题');
    assert.equal(s.findNode(n1)?.title, '保存前');
    assert.equal(s.isDirty(), false, '保存后输入一次再撤销一步，必须精确回到干净保存点');

    // 超出 UNDO_LIMIT (100) 次操作后，栈底保存点不能被丢弃
    for (let i = 0; i < UNDO_LIMIT + 45; i++) {
      s.addNodeToAxis(axisId);
    }
    assert.equal(s.isDirty(), true);
    let reachedClean = false;
    let guard = 0;
    while (s.undo() !== null && guard++ < 500) {
      if (!s.isDirty()) {
        reachedClean = true;
        assert.equal(s.findNode(n1)?.title, '保存前');
      }
    }
    assert.equal(reachedClean, true, '超出撤销上限后连续撤销仍必须能回到保存点');

    // 嵌套 batch 合为单步撤销
    s.markSaved('file');
    s.batch('批量建树', () => {
      const p = s.addNodeToAxis(axisId)!;
      s.setField(p, 'title', '批父');
      s.batch('内层批', () => {
        const c1 = s.addChild(p)!;
        s.setField(c1, 'title', '批子1');
        const c2 = s.addChild(p)!;
        s.setField(c2, 'title', '批子2');
      });
    });
    assert.equal(s.undo(), '批量建树');
    assert.equal(s.isDirty(), false);
  });

  it('浏览状态与内容彻底解耦：切视图/连线/切页/折叠不标脏、不清重做栈、不随撤销回退', () => {
    const s = createStore();
    const ax = s.activePage().axes[0]!.id;
    const parent = s.addNodeToAxis(ax)!;
    const child = s.addChild(parent)!;
    s.setField(parent, 'title', '父');
    s.setField(child, 'title', '子');
    const p2 = s.addPage();
    assert.equal(s.findPage(p2)?.title, '页面二');
    s.markSaved('file');
    assert.equal(s.isDirty(), false);

    // 切换浏览状态不标脏
    s.setView('horizontal');
    s.setConnector('rounded');
    s.setActivePage(s.project.pages[0]!.id);
    s.toggleCollapse(parent);
    assert.equal(s.isCollapsed(parent), true);
    assert.equal(s.isDirty(), false, '切换视图、连接线、页面、折叠均不应把已保存项目标脏');

    // 修改内容 -> 撤销 -> 切浏览状态 -> 重做栈不得被清空，且浏览状态保持当前值
    s.setField(parent, 'title', '父-改');
    assert.equal(s.undo(), '修改标题');
    assert.equal(s.canRedo(), true);
    s.setView('vertical');
    s.setConnector('orthogonal');
    assert.equal(s.canRedo(), true, '瞬态浏览操作绝不能清空重做栈');
    assert.equal(s.redo(), '修改标题');
    assert.equal(s.viewState.view, 'vertical');
    assert.equal(s.viewState.connector, 'orthogonal');
    assert.equal(s.isCollapsed(parent), true);
  });

  it('删除清理悬空链接、页面命名补缺、复制/粘贴 ID 与内部链接重映射、原地复制无污染', () => {
    const s = createStore();
    const p1 = s.activePage().id;
    const ax1 = s.activePage().axes[0]!.id;
    const a = s.addNodeToAxis(ax1)!;
    const aChild = s.addChild(a)!;
    const b = s.addNodeToAxis(ax1)!;
    s.setField(a, 'title', '甲');
    s.setField(aChild, 'title', '甲子');
    s.setField(b, 'title', '乙');

    // 内部互链 + 外部链
    assert.equal(s.addLink(a, { type: 'node', target: a, label: '自指应失败' }), false);
    assert.equal(s.addLink(a, { type: 'node', target: aChild, label: '去子节点' }), true);
    assert.equal(s.addLink(aChild, { type: 'node', target: b, label: '去外部乙' }), true);

    // 登记素材并挂载到甲
    const assetRes = s.addAsset({ id: 'as_fixed', name: 'hero.jpg', mime: 'image/jpeg', mode: 'embed' }, a);
    assert.equal(assetRes.reused, false);
    // 重复素材 ID 不覆盖元数据、同一节点不重复挂引用
    const dupRes = s.addAsset({ id: 'as_fixed', name: 'other.png', mime: 'image/png', mode: 'path' }, a);
    assert.equal(dupRes.reused, true);
    assert.equal(s.project.assets.as_fixed?.name, 'hero.jpg');
    assert.equal(s.findNode(a)?.media.length, 1);

    // 复制 [a, aChild]（topmost 应只取 a）并粘贴：内部链接必须重映射到新子节点，外部链接仍指向 b
    s.copyNodes([a, aChild]);
    const pasted = s.paste({ nodeId: b, asChild: false })!;
    assert.equal(pasted.roots.length, 1);
    const aCopy = pasted.roots[0]!;
    const aChildCopy = s.findNode(aCopy)!.children[0]!;
    assert.notEqual(aCopy, a);
    assert.notEqual(aChildCopy, aChild);
    assert.equal(s.findNode(aCopy)!.links[0]?.target, aChildCopy, '内部节点链接应跟随指向新副本');
    assert.equal(s.findNode(aChildCopy)!.links[0]?.target, b, '外部存活节点链接应保持原目标');

    // 原地复制多选 [a, b]：不覆盖剪贴板，严格只多出 2 个顶层节点（无 n^2 膨胀）
    const beforeRootCount = s.activePage().axes[0]!.nodes.length;
    const dupMade = s.duplicateNodes([a, b]);
    assert.equal(dupMade.length, 2);
    assert.equal(s.activePage().axes[0]!.nodes.length, beforeRootCount + 2);
    assert.deepEqual(s.clipboard?.roots, [a], '原地复制不得污染剪贴板');

    // 跨项目粘贴：reset 后剪贴板仍在，粘贴自动补回 as_fixed 素材记录，且失效外部链接 b 自动剔除
    s.reset();
    const newAx = s.activePage().axes[0]!.id;
    const crossPaste = s.paste({ axisId: newAx })!;
    assert.deepEqual(crossPaste.missingAssets, ['as_fixed']);
    assert.equal(s.project.assets.as_fixed?.name, 'hero.jpg');
    const crossRoot = crossPaste.roots[0]!;
    const crossChild = s.findNode(crossRoot)!.children[0]!;
    assert.equal(s.findNode(crossRoot)!.links.length, 1);
    assert.equal(s.findNode(crossChild)!.links.length, 0, '跨项目不存在的外部链接应自动清理');

    // 页面命名补缺与跨页删页清理悬空链接
    const pg2 = s.addPage();
    const pg3 = s.addPage();
    assert.equal(s.findPage(pg2)?.title, '页面二');
    assert.equal(s.findPage(pg3)?.title, '页面三');
    const pg2Ax = s.findPage(pg2)!.axes[0]!.id;
    const pg2Node = s.addNodeToAxis(pg2Ax)!;
    // 在首页节点上加指向页面二节点和页面二时间轴的链接
    assert.equal(s.addLink(crossRoot, { type: 'node', target: pg2Node, label: '跨页节点' }), true);
    assert.equal(s.addLink(crossRoot, { type: 'axis', target: pg2Ax, label: '跨页轴' }), true);

    // 删除页面二：应同步清理首页上的两条跨页链接（仅剩首页内部链接 crossChild），且再新建页面应补回「页面二」
    assert.equal(s.findNode(crossRoot)!.links.length, 3);
    assert.equal(s.deletePage(pg2), true);
    assert.equal(s.findNode(crossRoot)!.links.length, 1, '删页必须同步清理全项目指向该页的两条跨页链接');
    assert.equal(s.findNode(crossRoot)!.links[0]?.target, crossChild);
    const savedText = s.serialize();
    assert.deepEqual(s.load(savedText), [], '删页后存盘再载入应零警告');

    const refilledPg = s.addPage();
    assert.equal(s.findPage(refilledPg)?.title, '页面二', '删除页面二后再新建必须补回「页面二」');
    void p1;
  });

  it('BUG-P1-01 & 次要弱点 #4：markSaved 指定旧 rev 保持脏状态；500ms 内跨 origin 不误合并撤销', () => {
    const s = createStore();
    const ax = s.activePage().axes[0]!.id;
    const n1 = s.addNodeToAxis(ax)!;
    s.setField(n1, 'title', '初始', 'panel');
    const oldRev = s.rev;

    // 模拟保存期间产生了新的编辑（不同 origin 确保独立撤销步），随后以旧 rev 标记保存
    s.setField(n1, 'title', '保存期间新改', 'action');
    assert.notEqual(s.rev, oldRev);
    s.markSaved('file', '2026-01-01T00:00:00.000Z', oldRev);
    assert.equal(s.isDirty(), true, '以旧 rev 标记保存后，store.isDirty() 必须仍为 true');

    // 撤销一次回到 oldRev，应精确命中干净保存点
    assert.equal(s.undo(), '修改标题');
    assert.equal(s.findNode(n1)?.title, '初始');
    assert.equal(s.isDirty(), false, '撤销回 oldRev 后应变为干净');

    // 次要弱点 #4：500ms 内来自 panel 与 action 的同节点同字段修改不得合并为一步撤销
    s.setField(n1, 'title', '面板改一', 'panel');
    s.setField(n1, 'title', '面板改二', 'panel');
    s.setField(n1, 'title', '画布内联改', 'action');
    assert.equal(s.undo(), '修改标题');
    assert.equal(s.findNode(n1)?.title, '面板改二', 'action 的修改应独立于 panel 撤销');
    assert.equal(s.undo(), '修改标题');
    assert.equal(s.findNode(n1)?.title, '初始', '两次 panel 连续修改仍应在 500ms 内合并');
  });

  it('BUG-P2-01：computeMovePlan 与 store.moveNodes 多选 ≥3 项与非连续移动精确落位', () => {
    const setupSix = () => {
      const s = createStore();
      const ax = s.activePage().axes[0]!.id;
      const ids = ['A', 'B', 'C', 'D', 'E', 'F'].map((label) => {
        const id = s.addNodeToAxis(ax)!;
        s.setField(id, 'title', label);
        return id;
      });
      return { s, ax, ids };
    };

    // 1. ['B','C','D'] -> index=5 => ['A','E','B','C','D','F']
    {
      const { s, ax, ids } = setupSix();
      const [A, B, C, D, E, F] = ids as [string, string, string, string, string, string];
      const plan = computeMovePlan(s.content, [B, C, D], ax, 5);
      assert.deepEqual(plan?.finalList, [A, E, B, C, D, F]);
      assert.equal(s.moveNodes([B, C, D], ax, 5), true);
      assert.deepEqual(s.activePage().axes[0]!.nodes, [A, E, B, C, D, F]);
    }

    // 2. 非连续 ['A','E'] -> index=5 => ['B','C','D','A','E','F']
    {
      const { s, ax, ids } = setupSix();
      const [A, B, C, D, E, F] = ids as [string, string, string, string, string, string];
      const plan = computeMovePlan(s.content, [E, A], ax, 5);
      assert.deepEqual(plan?.finalList, [B, C, D, A, E, F]);
      assert.equal(s.moveNodes([E, A], ax, 5), true);
      assert.deepEqual(s.activePage().axes[0]!.nodes, [B, C, D, A, E, F]);
    }

    // 3. 浅插入位 ['A','B'] -> index=2 应判定为原位不动（返回 null）
    {
      const { s, ax, ids } = setupSix();
      const [A, B] = ids as [string, string, string, string, string, string];
      assert.equal(computeMovePlan(s.content, [A, B], ax, 2), null);
      assert.equal(s.moveNodes([A, B], ax, 2), false);
    }
  });

  it('BUG-P2-04：200,010 节点超大树执行 moveNode 与 deleteNode 不产生双重挂载或静默孤儿', () => {
    const TOTAL = 200_010;
    const nodes: Record<string, { id: string; title: string; body: string; time: string; color: string; media: []; links: []; children: string[] }> = {};
    const rootIds: string[] = new Array(TOTAL);
    for (let i = 0; i < TOTAL; i++) {
      const id = `n${i}`;
      rootIds[i] = id;
      nodes[id] = { id, title: '', body: '', time: '', color: '', media: [], links: [], children: [] };
    }
    const s = createStore();
    s.load({
      format: FORMAT,
      version: VERSION,
      pages: [{ id: 'p1', title: '大页', axes: [{ id: 'a1', title: '大轴', nodes: rootIds }], unfiled: [] }],
      nodes,
    });
    const lastId = `n${TOTAL - 1}`;
    const firstId = 'n0';

    assert.equal(s.moveNode(lastId, firstId, 0), true);
    assert.equal(s.findNode(firstId)?.children[0], lastId);
    assert.equal(s.activePage().axes[0]!.nodes.length, TOTAL - 1);

    assert.equal(s.deleteNode(lastId), true);
    assert.equal(s.findNode(lastId), null);
    assert.equal(s.findNode(firstId)?.children.length, 0);

    assert.deepEqual(s.load(s.serialize()), []);
    assert.equal(s.nodeCount(), TOTAL - 1);
  });

  it('P3-04 & P3-05 & P3-06：asset.file 唯一性与安全清洗、guessMime 防原型链、跨类型 ID 冲突与 unfiled: 保留前缀', () => {
    // P3-04：重复与含 .. 的 asset.file 自动重建并告警
    const dupAssetsRes = normalizeProject({
      format: FORMAT,
      version: VERSION,
      assets: {
        a1: { name: 'one.png', mime: 'image/png', mode: 'embed', file: 'assets/same.png' },
        a2: { name: 'two.png', mime: 'image/png', mode: 'embed', file: 'assets/SAME.png' },
        a3: { name: 'bad.png', mime: 'image/png', mode: 'embed', file: '../escape.png' },
        a4: { name: 'drv.png', mime: 'image/png', mode: 'embed', file: 'C:/evil.png' },
      },
      pages: [{ id: 'p1', title: '页', axes: [{ id: 'ax1', title: '轴', nodes: [] }], unfiled: [] }],
      nodes: {},
    });
    const assetFiles = Object.values(dupAssetsRes.project.assets).map((a) => a.file.toLowerCase());
    assert.equal(new Set(assetFiles).size, 4, '重建后的 embed asset.file 必须全局唯一');
    for (const f of assetFiles) {
      assert.equal(f.includes('..'), false);
      assert.equal(/^[a-z]:/.test(f), false);
    }
    assert.equal(dupAssetsRes.warnings.length, 3);

    // P3-05：guessMime 不命中原型链属性；addAsset 传入非字符串 mime 回退默认
    assert.equal(guessMime('a.constructor'), 'application/octet-stream');
    assert.equal(guessMime('a.__proto__'), 'application/octet-stream');
    assert.equal(guessMime('a.toString'), 'application/octet-stream');
    const s = createStore();
    const ax = s.activePage().axes[0]!.id;
    const nd = s.addNodeToAxis(ax)!;
    s.addAsset({ id: 'as_proto', name: 'evil.constructor', mime: ({} as unknown) as string }, nd);
    const parsed = JSON.parse(s.serialize()) as { assets: Record<string, { mime: string }> };
    assert.equal(parsed.assets.as_proto?.mime, 'application/octet-stream');

    // P3-06：跨类型重复 ID 与保留前缀 unfiled:
    assert.throws(
      () =>
        normalizeProject({
          format: FORMAT,
          version: VERSION,
          pages: [{ id: 'p1', title: '页', axes: [{ id: 'same_id', title: '轴', nodes: [] }], unfiled: [] }],
          nodes: {
            same_id: { id: 'same_id', title: '节点', body: '', time: '', color: '', media: [], links: [], children: [] },
          },
        }),
      /跨类型重复的 ID/
    );
    assert.throws(
      () =>
        normalizeProject({
          format: FORMAT,
          version: VERSION,
          pages: [{ id: 'p1', title: '页', axes: [{ id: 'unfiled:p1', title: '轴', nodes: [] }], unfiled: [] }],
          nodes: {},
        }),
      /unfiled:/
    );
  });

  it('节点颜色主题工具：NODE_THEMES、nodeThemeId、branchColor 与主题色板选项', () => {
    assert.equal(NODE_THEMES.length, 6);
    for (const theme of NODE_THEMES) {
      assert.equal(theme.colors.length, 8);
      assert.equal(theme.colorLabels.length, 8);
      for (const c of theme.colors) assert.match(c, /^#[0-9a-f]{6}$/i);
      for (const lbl of theme.colorLabels) assert.equal(lbl.length > 0, true);
    }
    assert.deepEqual(NODE_THEMES[0].colors, BRANCH_COLORS);

    assert.equal(nodeThemeId('ocean'), 'ocean');
    assert.equal(nodeThemeId('unknown-theme'), 'default');
    assert.equal(nodeThemeId(null), 'default');

    const ocean = NODE_THEMES.find((t) => t.id === 'ocean')!;
    assert.equal(branchColor(0, 'ocean'), ocean.colors[0]);
    assert.equal(branchColor(-1, 'ocean'), ocean.colors[7]);
    assert.equal(branchColor(8, 'ocean'), ocean.colors[0]);
    assert.equal(branchColor(2, 'nonexistent'), BRANCH_COLORS[2]);

    assert.deepEqual(colorChoicesForTheme('ocean'), ['', ...ocean.colors]);
    assert.deepEqual(colorLabelsForTheme('ocean'), ['自动', ...ocean.colorLabels]);
  });

  it('store.setTheme / getTheme：瞬态不标脏、不清重做栈，且在序列化与三方合并中保留', () => {
    const s = createStore();
    assert.equal(s.getTheme(), 'default');

    const ax = s.activePage().axes[0]!.id;
    const n1 = s.addNodeToAxis(ax)!;
    s.setField(n1, 'title', '节点一');
    s.markSaved('file');
    assert.equal(s.isDirty(), false);

    // 切换主题为瞬态操作：不标脏，重复设同值或未知值（已为 default 时）返回合理布尔值
    assert.equal(s.setTheme('ocean'), true);
    assert.equal(s.getTheme(), 'ocean');
    assert.equal(s.setTheme('ocean'), false);
    assert.equal(s.isDirty(), false);

    // 编辑 -> 撤销 -> 切主题，不得清空重做栈
    s.setField(n1, 'title', '节点一-改');
    assert.equal(s.undo(), '修改标题');
    assert.equal(s.canRedo(), true);
    assert.equal(s.setTheme('morandi'), true);
    assert.equal(s.canRedo(), true);
    assert.equal(s.redo(), '修改标题');
    assert.equal(s.getTheme(), 'morandi');

    // serialize -> load 保留主题
    const saved = s.serialize();
    const s2 = createStore();
    assert.deepEqual(s2.load(saved), []);
    assert.equal(s2.getTheme(), 'morandi');

    // mergeProjects 保留主题（优先 draft，缺省回退 local）
    const base = JSON.parse(saved);
    const local = JSON.parse(saved);
    const draft = JSON.parse(saved);
    local.viewState.theme = 'forest';
    draft.viewState.theme = 'sunset';
    const mergedDraft = mergeProjects(base, local, draft);
    assert.equal(mergedDraft.project.viewState?.theme, 'sunset');

    delete draft.viewState;
    const mergedLocalFallback = mergeProjects(base, local, draft);
    assert.equal(mergedLocalFallback.project.viewState?.theme, 'forest');
  });

  it('store 时间轴收藏：瞬态无脏标记、未知 ID 安全返回、删轴删页自动清理、序列化与合并保留', () => {
    const s = createStore();
    const p1 = s.activePage().id;
    const ax1 = s.activePage().axes[0]!.id;
    const ax2 = s.addAxis(p1, '辅轴')!;
    const p2 = s.addPage('第二页');
    const p2Ax = s.findPage(p2)!.axes[0]!.id;
    s.setActivePage(p1);
    s.markSaved('file');

    // 未知时间轴 ID
    assert.equal(s.isFavoriteAxis('missing-axis'), false);
    assert.equal(s.toggleFavoriteAxis('missing-axis'), false);
    assert.deepEqual(s.favoriteAxisIds(), []);

    // 收藏/取消收藏不标脏，也不清空重做栈
    assert.equal(s.toggleFavoriteAxis(ax1), true);
    assert.equal(s.isFavoriteAxis(ax1), true);
    assert.deepEqual(s.favoriteAxisIds(), [ax1]);
    assert.equal(s.isDirty(), false);

    const n = s.addNodeToAxis(ax1)!;
    assert.equal(s.undo(), '新增节点');
    assert.equal(s.canRedo(), true);
    assert.equal(s.toggleFavoriteAxis(ax2), true);
    assert.equal(s.canRedo(), true);
    assert.equal(s.redo(), '新增节点');
    assert.deepEqual(s.favoriteAxisIds(), [ax1, ax2]);

    // 再收藏 p2Ax，然后删除 ax2 与 p2，过期收藏应自动裁剪
    assert.equal(s.toggleFavoriteAxis(p2Ax), true);
    assert.deepEqual(s.favoriteAxisIds(), [ax1, ax2, p2Ax]);

    assert.equal(s.deleteAxis(ax2), true);
    assert.equal(s.isFavoriteAxis(ax2), false);
    assert.deepEqual(s.favoriteAxisIds(), [ax1, p2Ax]);

    assert.equal(s.deletePage(p2), true);
    assert.equal(s.isFavoriteAxis(p2Ax), false);
    assert.deepEqual(s.favoriteAxisIds(), [ax1]);

    // serialize -> load 保留收藏（且自动过滤失效收藏）
    const saved = s.serialize();
    const s2 = createStore();
    assert.deepEqual(s2.load(saved), []);
    assert.equal(s2.isFavoriteAxis(ax1), true);
    assert.deepEqual(s2.favoriteAxisIds(), [ax1]);

    // mergeProjects 合并双方收藏、去重并剔除已删除的时间轴
    const baseProj = JSON.parse(saved);
    const localStore = createStore();
    localStore.load(saved);
    const localAx = localStore.addAxis(p1, '本地新轴')!;
    localStore.toggleFavoriteAxis(localAx);

    const draftStore = createStore();
    draftStore.load(saved);
    const draftAx = draftStore.addAxis(p1, '草稿新轴')!;
    draftStore.toggleFavoriteAxis(draftAx);

    const merged = mergeProjects(
      baseProj,
      JSON.parse(localStore.serialize()),
      JSON.parse(draftStore.serialize())
    );
    assert.deepEqual(merged.project.viewState?.favoriteAxes, [ax1, draftAx, localAx]);
  });

  it('movePage：重排页面顺序、保持 activePage、边界夹紧、撤销/重做与脏标记', () => {
    const s = createStore();
    const p1 = s.project.pages[0]!.id;
    const p2 = s.addPage('第二页');
    const p3 = s.addPage('第三页');
    s.markSaved('file');
    assert.equal(s.isDirty(), false);
    assert.equal(s.viewState.activePage, p3);

    // 不存在的页面 / 原位移动应返回 false 且不标脏
    assert.equal(s.movePage('missing', 0), false);
    assert.equal(s.movePage(p2, 1), false);
    assert.equal(s.isDirty(), false);

    // 将 p1 移到越界索引 99（夹紧为末尾 2）
    assert.equal(s.movePage(p1, 99), true);
    assert.deepEqual(
      s.project.pages.map((p) => p.id),
      [p2, p3, p1]
    );
    assert.equal(s.viewState.activePage, p3);
    assert.equal(s.isDirty(), true);

    // 将 p1 移到越界索引 -5（夹紧为开头 0）
    assert.equal(s.movePage(p1, -5), true);
    assert.deepEqual(
      s.project.pages.map((p) => p.id),
      [p1, p2, p3]
    );

    // 撤销 / 重做
    assert.equal(s.undo(), '调整页面顺序');
    assert.deepEqual(
      s.project.pages.map((p) => p.id),
      [p2, p3, p1]
    );
    assert.equal(s.undo(), '调整页面顺序');
    assert.deepEqual(
      s.project.pages.map((p) => p.id),
      [p1, p2, p3]
    );
    assert.equal(s.isDirty(), false);

    assert.equal(s.redo(), '调整页面顺序');
    assert.deepEqual(
      s.project.pages.map((p) => p.id),
      [p2, p3, p1]
    );
  });

  it('保存点撤销边界：异步保存期间 coalesce 继续输入后，一次撤销回到保存快照且不脏', () => {
    const s = createStore();
    const ax = s.activePage().axes[0]!.id;
    const n = s.addNodeToAxis(ax)!;
    s.setField(n, 'title', '初始', 'action');
    s.markSaved('file');
    s.setField(n, 'title', '保存快照文本', 'action');
    const snapRev = s.rev;
    s.setField(n, 'title', '保存快照文本+后续输入', 'action');
    s.markSaved('file', undefined, snapRev);
    assert.equal(s.findNode(n)?.title, '保存快照文本+后续输入');
    s.undo();
    assert.equal(s.findNode(n)?.title, '保存快照文本');
    assert.equal(s.isDirty(), false);
  });

  it('跨项目粘贴：同 assetId 不同图不偷换素材，且配合 getAssetBytes 与 assets.adopt 完整保留图片字节', () => {
    const s = createStore();
    const axA = s.activePage().axes[0]!.id;
    const nA = s.addNodeToAxis(axA)!;
    s.addAsset({ id: 'as_fixed', name: '项目A的图.png', mime: 'image/png', mode: 'embed' }, nA);
    assert.deepEqual(s.copyNodes([nA]), [nA]);
    const projA = JSON.parse(s.serialize()) as Project;

    const projB = structuredClone(projA);
    for (const k of Object.keys(projB.nodes)) delete projB.nodes[k];
    projB.pages[0]!.axes[0]!.nodes = [];
    projB.pages[0]!.unfiled = [];
    projB.globalUnfiled = [];
    projB.assets = {
      as_fixed: { name: '项目B的另一张图.png', mime: 'image/png', mode: 'embed', path: '', file: 'assets/as_fixed.png' },
    };
    s.load(projB);
    const diffRes = s.paste({ axisId: s.activePage().axes[0]!.id });
    assert.ok(diffRes && diffRes.roots.length === 1);
    const pastedDiff = s.findNode(diffRes!.roots[0]!)!;
    assert.equal(s.content.assets[pastedDiff.media[0]!.asset]?.name, '项目A的图.png');

    // 同项目粘贴共享原素材字节
    const map = new Map<string, Uint8Array>();
    const runtime: AssetRuntimeProvider = {
      urlOf: (id) => (map.has(id) ? `mock://${id}` : null),
      has: (id) => map.has(id),
      bytesOf: (id) => map.get(id) ?? null,
      missingIds: (project) =>
        Object.entries(project.assets)
          .filter(([id, a]) => a.mode === 'embed' && !map.has(id))
          .map(([id]) => id),
      embeddedSize: () => 0,
      adopt: (id, bytes) => {
        map.set(id, new Uint8Array(bytes));
        return `mock://${id}`;
      },
      drop: (id) => {
        map.delete(id);
      },
      clear: () => map.clear(),
    };

    const s2 = createStore();
    const ax1 = s2.activePage().axes[0]!.id;
    const ax2 = s2.addAxis(s2.activePage().id, '第二轴')!;
    const nLocal = s2.addNodeToAxis(ax1)!;
    s2.addAsset({ id: 'as_local_pic', name: 'local.png', mime: 'image/png', mode: 'embed' }, nLocal);
    runtime.adopt('as_local_pic', new Uint8Array([7, 7, 7]), 'image/png');
    s2.copyNodes([nLocal], { getAssetBytes: (id) => runtime.bytesOf(id) });
    const sameRes = s2.paste({ axisId: ax2 });
    assert.ok(sameRes && sameRes.roots.length === 1);
    const sameAid = s2.findNode(sameRes!.roots[0]!)!.media[0]!.asset;
    assert.deepEqual(Array.from(runtime.bytesOf(sameAid) ?? []), [7, 7, 7]);

    // 跨项目新建（先清空运行时字节再 reset）粘贴后通过 restoredAssetBytes 回填运行时字节
    const nCross = s2.addNodeToAxis(ax1)!;
    s2.setField(nCross, 'title', '项目A带图节点');
    s2.addAsset({ id: 'as_cross_pic', name: 'photo.png', mime: 'image/png', mode: 'embed' }, nCross);
    runtime.adopt('as_cross_pic', new Uint8Array([101, 102, 103, 104]), 'image/png');
    s2.copyNodes([nCross], { getAssetBytes: (id) => runtime.bytesOf(id) });

    runtime.clear();
    s2.reset();
    const crossRes = s2.paste({ axisId: s2.activePage().axes[0]!.id });
    assert.ok(crossRes && crossRes.roots.length === 1);
    if (crossRes?.restoredAssetBytes) {
      for (const [aid, bytes] of Object.entries(crossRes.restoredAssetBytes)) {
        const meta = s2.content.assets[aid];
        runtime.adopt(aid, bytes, meta?.mime ?? 'application/octet-stream');
      }
    }
    const pastedCross = s2.findNode(crossRes!.roots[0]!)!;
    assert.equal(pastedCross.media.length, 1);
    const newAid = pastedCross.media[0]!.asset;
    assert.deepEqual(Array.from(runtime.bytesOf(newAid) ?? []), [101, 102, 103, 104]);
  });

  it('守护：normalizeProject 与 store.addAsset 两侧一致拒绝 "__proto__" 资产 ID，无效 containerId 粘贴返回 null 且不改内容', () => {
    const baseJson = JSON.parse(createStore().serialize()) as Record<string, unknown>;
    const assetsObj = baseJson.assets as Record<string, unknown>;
    Object.defineProperty(assetsObj, '__proto__', {
      value: { name: 'p.png', mime: 'image/png', mode: 'embed', path: '', file: 'assets/p.png' },
      enumerable: true,
      writable: true,
      configurable: true,
    });
    const rawText = JSON.stringify(baseJson);

    let schemaAccepts = false;
    try {
      normalizeProject(JSON.parse(rawText));
      schemaAccepts = true;
    } catch {
      schemaAccepts = false;
    }

    const s = createStore();
    const ax = s.activePage().axes[0]!.id;
    const n = s.addNodeToAxis(ax)!;
    let runtimeAccepts = false;
    try {
      s.addAsset({ id: '__proto__', name: 'p2.png', mime: 'image/png', mode: 'embed' }, n);
      runtimeAccepts = true;
    } catch {
      runtimeAccepts = false;
    }
    assert.equal(schemaAccepts, false, 'normalizeProject 必须拒绝 "__proto__" 资产 ID');
    assert.equal(runtimeAccepts, false, 'store.addAsset 必须拒绝 "__proto__" 资产 ID');

    // 无效 containerId + 有效 axisId 维持现状返回 null 且不污染 store 内容
    s.copyNodes([n]);
    const beforeSnapshot = s.serialize();
    const r = s.paste({ containerId: 'unfiled:__no_such_page_id__', axisId: ax });
    assert.equal(r, null);
    assert.equal(s.serialize(), beforeSnapshot);
  });
});
