import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../../src/core/store/store.ts';
import { eqProject, lineDiff, mergeProjects } from '../../src/core/merge/merge.ts';
import type { Project } from '../../src/core/model/types.ts';

function cloneProj(p: Project): Project {
  return JSON.parse(JSON.stringify(p)) as Project;
}

describe('unit-core (part 3): 三方结构合并与行级差异对比 (R-10.4)', () => {
  it('eqProject：忽略 updatedAt 与 viewState 浏览状态，仅比较实际内容与顺序', () => {
    const s = createStore();
    const ax = s.activePage().axes[0]!.id;
    const n1 = s.addNodeToAxis(ax)!;
    const n2 = s.addChild(n1)!;
    s.setField(n1, 'title', '甲');
    s.setField(n2, 'title', '甲子');

    const snapA = cloneProj(s.project);

    // 切换视图、连接线、折叠状态后，eqProject 仍应判为内容完全一致
    s.setView('horizontal');
    s.setConnector('straight');
    s.toggleCollapse(n1);
    const snapB = cloneProj(s.project);
    snapB.meta.updatedAt = '2099-01-01T00:00:00.000Z';
    assert.equal(eqProject(snapA, snapB), true);

    s.setField(n2, 'body', '多了一行');
    assert.equal(eqProject(snapA, s.project), false);
  });

  it('单边修改、单边新增与单边删除无改动节点均自动合并且零冲突', () => {
    const s = createStore();
    const ax = s.activePage().axes[0]!.id;
    const a = s.addNodeToAxis(ax)!;
    const b = s.addNodeToAxis(ax)!;
    s.setField(a, 'title', '节点A');
    s.setField(b, 'title', '节点B');
    const base = cloneProj(s.project);

    // 本地改了 A 的正文并删除了未改动的 B
    const localStore = createStore();
    localStore.load(base);
    localStore.setField(a, 'body', '本地正文');
    localStore.deleteNode(b);
    const local = cloneProj(localStore.project);

    // 草稿改了 A 的时刻并新增了节点 C
    const draftStore = createStore();
    draftStore.load(base);
    draftStore.setField(a, 'time', '10:30');
    const c = draftStore.addNodeToAxis(ax)!;
    draftStore.setField(c, 'title', '草稿新增C');
    const draft = cloneProj(draftStore.project);

    const res = mergeProjects(base, local, draft);
    assert.equal(res.conflicts.length, 0);
    assert.equal(res.project.nodes[a]?.body, '本地正文');
    assert.equal(res.project.nodes[a]?.time, '10:30');
    assert.equal(res.project.nodes[b], undefined, '单边删除未修改节点应自动生效');
    assert.equal(res.project.nodes[c]?.title, '草稿新增C');
  });

  it('四类冲突精确检测与 choices 解决：字段冲突、删祖先改后代冲突、跨容器位置冲突、同容器重排冲突', () => {
    const s = createStore();
    const p1 = s.activePage().id;
    const ax1 = s.activePage().axes[0]!.id;
    const ax2 = s.addAxis(p1, '副轴')!;

    const nField = s.addNodeToAxis(ax1)!;
    const nParent = s.addNodeToAxis(ax1)!;
    const nChild = s.addChild(nParent)!;
    const nMove = s.addNodeToAxis(ax1)!;

    // 用来测试同容器顺序冲突的 3 个子节点
    const o1 = s.addChild(nField)!;
    const o2 = s.addChild(nField)!;
    const o3 = s.addChild(nField)!;

    s.setField(nField, 'title', '基准标题');
    s.setField(nParent, 'title', '父');
    s.setField(nChild, 'title', '子');
    s.setField(nMove, 'title', '待移动');
    s.setField(o1, 'title', '一');
    s.setField(o2, 'title', '二');
    s.setField(o3, 'title', '三');

    const base = cloneProj(s.project);

    // 本地：改 nField 标题为「本地标题」，改 nChild 正文，把 nMove 移到 nField 下当子节点，把 [o1,o2,o3] 重排成 [o2,o1,o3]
    const lStore = createStore();
    lStore.load(base);
    lStore.setField(nField, 'title', '本地标题');
    lStore.setField(nChild, 'body', '本地修改了后代');
    lStore.moveNode(nMove, nField, 0);
    lStore.moveNode(o2, nField, 0); // 重排 nField.children
    const local = cloneProj(lStore.project);

    // 草稿：改 nField 标题为「草稿标题」，删除了祖先 nParent，把 nMove 移到副轴 ax2，把 nField.children 重排成 [o3,o2,o1]
    const dStore = createStore();
    dStore.load(base);
    dStore.setField(nField, 'title', '草稿标题');
    dStore.deleteNode(nParent);
    dStore.moveNode(nMove, ax2, 0);
    dStore.moveNode(o3, nField, 0);
    dStore.moveNode(o1, nField, 3);
    const draft = cloneProj(dStore.project);

    const preview = mergeProjects(base, local, draft);
    const conflictIds = preview.conflicts.map((c) => c.id);
    assert.ok(conflictIds.includes(`node:${nField}:title`), '应检出字段冲突');
    assert.ok(conflictIds.includes(`delete:node:${nParent}`), '删祖先改后代必须检出删改冲突');
    assert.ok(conflictIds.includes(`place:node:${nMove}`), '移到不同父容器应检出位置冲突');
    assert.ok(conflictIds.includes(`order:node:${nField}:children`), '同容器双边不同重排应检出顺序冲突');

    // 按用户逐项选择解决全部冲突
    const resolved = mergeProjects(base, local, draft, {
      [`node:${nField}:title`]: 'draft',
      [`delete:node:${nParent}`]: 'local', // 保留本地被修改过的子树
      [`place:node:${nMove}`]: 'draft',    // 采用草稿移到副轴 ax2
      [`order:node:${nField}:children`]: 'local',
    });

    assert.equal(resolved.project.nodes[nField]?.title, '草稿标题');
    assert.equal(resolved.project.nodes[nChild]?.body, '本地修改了后代');
    assert.ok(
      resolved.project.pages[0]?.axes.find((a) => a.id === ax2)?.nodes.includes(nMove),
      'nMove 应落在副轴 ax2 上'
    );
  });

  it('lineDiff：基于 Myers diffLines 输出精确的增删行', () => {
    const rows = lineDiff('第一行\n旧的第二行\n第三行', '第一行\n新的第二行\n第三行');
    assert.ok(rows.some((r) => r.type === 'same' && r.text.includes('第一行')));
    assert.ok(rows.some((r) => r.type === 'del' && r.text.includes('旧的第二行')));
    assert.ok(rows.some((r) => r.type === 'add' && r.text.includes('新的第二行')));
  });

  it('BUG-P1-04：一侧删原节点裁剪素材元数据、另一侧将同一 assetId 复用到另一节点时应完好保留', () => {
    const runCase = (deleter: 'local' | 'draft') => {
      const s = createStore();
      const ax = s.activePage().axes[0]!.id;
      const nodeA = s.addNodeToAxis(ax)!;
      const nodeB = s.addNodeToAxis(ax)!;
      s.setField(nodeA, 'title', '原节点A');
      s.setField(nodeB, 'title', '目标节点B');
      s.addAsset(
        { id: 'as1', name: 'shared.png', mime: 'image/png', mode: 'embed', size: 123 },
        nodeA
      );
      const base = cloneProj(JSON.parse(s.serialize()) as Project);

      // 删除侧：删除 nodeA，序列化后 pruned 导致 assets 中不再有 as1
      const delStore = createStore();
      delStore.load(base);
      delStore.deleteNode(nodeA);
      const deletedProj = cloneProj(JSON.parse(delStore.serialize()) as Project);
      assert.equal(deletedProj.assets.as1, undefined, '前置条件：删除侧 serialize 后应剪掉 as1');

      // 复用侧：将同一 as1 挂到 nodeB 的 media
      const reuseStore = createStore();
      reuseStore.load(base);
      reuseStore.addAsset(
        { id: 'as1', name: 'shared.png', mime: 'image/png', mode: 'embed', size: 123 },
        nodeB
      );
      const reusedProj = cloneProj(JSON.parse(reuseStore.serialize()) as Project);
      assert.ok(reusedProj.assets.as1, '前置条件：复用侧应保留 as1');

      const res =
        deleter === 'local'
          ? mergeProjects(base, deletedProj, reusedProj)
          : mergeProjects(base, reusedProj, deletedProj);

      assert.equal(res.conflicts.length, 0, `${deleter} 删除时不应产生冲突`);
      assert.ok(res.project.assets.as1, `${deleter} 删除时 merged.assets 必须保留 as1`);
      assert.equal(res.project.assets.as1?.name, 'shared.png');
      assert.ok(
        res.project.nodes[nodeB]?.media.some((m) => m.asset === 'as1'),
        `${deleter} 删除时节点 B 的 media 必须保留 as1 引用`
      );
    };

    runCase('local');
    runCase('draft');
  });

  it('BUG-P2-02：父页删除+子轴保留将子轴移入存活首页；删轴与跨轴移入节点不静默吞掉且给出 warning', () => {
    // 场景 1：父页删除 + 子轴保留
    {
      const s = createStore();
      const p1 = s.activePage().id;
      const p2 = s.addPage('第二页');
      const ax2 = s.findPage(p2)!.axes[0]!.id;
      const n2 = s.addNodeToAxis(ax2)!;
      s.setField(n2, 'title', '第二页节点');
      const base = cloneProj(s.project);

      const lStore = createStore();
      lStore.load(base);
      lStore.deletePage(p2);
      const local = cloneProj(lStore.project);

      const dStore = createStore();
      dStore.load(base);
      dStore.setAxisTitle(ax2, '改名后的子轴');
      dStore.setField(n2, 'body', '草稿改了子节点');
      const draft = cloneProj(dStore.project);

      const preview = mergeProjects(base, local, draft);
      assert.ok(preview.conflicts.some((c) => c.id === `delete:page:${p2}`));
      assert.ok(preview.conflicts.some((c) => c.id === `delete:axis:${ax2}`));

      const resolved = mergeProjects(base, local, draft, {
        [`delete:page:${p2}`]: 'local', // 删除第二页
        [`delete:axis:${ax2}`]: 'draft', // 保留子轴
        [`delete:node:${n2}`]: 'draft',  // 保留节点
      });
      const survivingPage = resolved.project.pages.find((p) => p.id === p1)!;
      const rescuedAxis = survivingPage.axes.find((a) => a.id === ax2);
      assert.ok(rescuedAxis, '保留的子轴应安全挂载到存活首页');
      assert.equal(rescuedAxis?.title, '改名后的子轴');
      assert.ok(rescuedAxis?.nodes.includes(n2), '子轴中的存活节点应一并保留');
      assert.ok(
        resolved.warnings.some((w) => w.includes('改名后的子轴') && w.includes('原所在页面已删除')),
        `应给出明确中文 warning，实际：${resolved.warnings.join(' | ')}`
      );
    }

    // 场景 2：一侧删轴 A1、另一侧将节点 M 从 A2 移入 A1
    {
      const s = createStore();
      const p1 = s.activePage().id;
      const a1 = s.activePage().axes[0]!.id;
      const a2 = s.addAxis(p1, '轴A2')!;
      const m = s.addNodeToAxis(a2)!;
      s.setField(m, 'title', '被移动的M');
      const base = cloneProj(s.project);

      const lStore = createStore();
      lStore.load(base);
      lStore.deleteAxis(a1);
      const local = cloneProj(lStore.project);

      const dStore = createStore();
      dStore.load(base);
      dStore.moveNode(m, a1, 0);
      const draft = cloneProj(dStore.project);

      const resolved = mergeProjects(base, local, draft, {
        [`delete:axis:${a1}`]: 'local', // 确定删除 A1
      });
      assert.ok(resolved.project.nodes[m], '节点 M 必须存活');
      assert.ok(resolved.project.pages[0]?.unfiled.includes(m), 'M 应放入存活首页 unfiled');
      assert.ok(
        resolved.warnings.some((w) => w.includes('被移动的M') && w.includes('移入的时间轴已删除')),
        `绝不能 0 警告静默吞掉，实际：${resolved.warnings.join(' | ')}`
      );
    }
  });

  it('BUG-P2-03：3000 层单链本地删除根节点三方合并零爆栈且毫秒级完成', () => {
    const DEPTH = 3000;
    const nodes: Record<string, { id: string; title: string; body: string; time: string; color: string; media: []; links: []; children: string[] }> = {};
    for (let i = 0; i < DEPTH; i++) {
      const id = `n_${i}`;
      nodes[id] = {
        id,
        title: `层${i}`,
        body: '',
        time: '',
        color: '',
        media: [],
        links: [],
        children: i + 1 < DEPTH ? [`n_${i + 1}`] : [],
      };
    }
    const base: Project = {
      format: 'timeline-editor',
      version: 4,
      meta: { title: '深树合并', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
      viewState: { view: 'vertical', activePage: 'p1', connector: 'curve', collapsed: {} },
      assets: {},
      pages: [{ id: 'p1', title: '深页', axes: [{ id: 'a1', title: '深轴', nodes: ['n_0'] }], unfiled: [] }],
      nodes,
    };

    const local: Project = cloneProj(base);
    local.pages[0]!.axes[0]!.nodes = [];
    local.nodes = {};

    const draft: Project = cloneProj(base);
    draft.nodes[`n_${DEPTH - 1}`]!.body = '深层叶子改动';

    const t0 = performance.now();
    const res = mergeProjects(base, local, draft);
    const elapsed = performance.now() - t0;

    assert.ok(elapsed < 2000, `3000 层合并应远快于 2000ms，实际 ${elapsed.toFixed(1)}ms`);
    assert.ok(res.conflicts.some((c) => c.id === 'delete:node:n_0'), '应检测到根节点子树删改冲突');
  });
});
