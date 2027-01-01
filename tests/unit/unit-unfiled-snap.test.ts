import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  GLOBAL_UNFILED_ID,
  analyzeCommentForest,
  computeAllCommentBounds,
  computeAutoTidyPositions,
  computeAutoTidyWithComments,
  computeCommentBounds,
  computeCommentGatherPositions,
  computeFreeformSnap,
  createStore,
  findNextFreeSlot,
  mergeProjects,
  normalizeProject,
  searchNodes,
  validateSameLevelSelection,
} from '../../src/core/index.ts';
import { sha256Hex } from '../../src/ui/features/settings/fonts-runtime.ts';

describe('unit-unfiled-snap: 异形卡片 6 轴智能对齐与项目全局游离节点', () => {
  it('computeFreeformSnap：左/中/右、顶/中/底 6 轴对齐与标准间距吸附，Alt 临时禁用', () => {
    const peers = [
      { id: 'a', x: 100, y: 80, width: 180, height: 60 },
      { id: 'b', x: 300, y: 80, width: 180, height: 110 },
    ];

    // 左边缘对齐（x=104 距 100 为 4px <= 6px）+ 顶边缘对齐（y=83 距 80 为 3px）
    const s1 = computeFreeformSnap({ x: 104, y: 83, width: 220, height: 90 }, peers);
    assert.equal(s1.x, 100);
    assert.equal(s1.y, 80);
    assert.equal(s1.snappedX, true);
    assert.equal(s1.snappedY, true);
    assert.equal(s1.guides.length, 2);

    // 水平中心线对齐（peer a 中心 = 190；moving width=120 => x=130）
    const s2 = computeFreeformSnap({ x: 133, y: 200, width: 120, height: 50 }, peers);
    assert.equal(s2.x, 130);
    assert.equal(s2.snappedX, true);

    // Alt 禁用磁吸
    const sNo = computeFreeformSnap({ x: 104, y: 83, width: 220, height: 90 }, peers, { disableSnap: true });
    assert.equal(sNo.x, 104);
    assert.equal(sNo.y, 83);
    assert.equal(sNo.guides.length, 0);

    // 标准横向间距吸附（peer b 右边缘 480 + 20 = 500）
    const sGap = computeFreeformSnap({ x: 504, y: 80, width: 160, height: 60 }, peers);
    assert.equal(sGap.x, 500);
    assert.equal(sGap.snappedX, true);
  });

  it('computeAutoTidyPositions & findNextFreeSlot：异形卡片流式排布零重叠', () => {
    const cards = [
      { id: 'n1', width: 200, height: 60 },
      { id: 'n2', width: 180, height: 140 },
      { id: 'n3', width: 220, height: 80 },
      { id: 'n4', width: 160, height: 70 },
    ];
    const pos = computeAutoTidyPositions(cards, 520, 20, 20);
    assert.deepEqual(pos.n1, { x: 20, y: 20 });
    assert.deepEqual(pos.n2, { x: 240, y: 20 });
    // 第三张换行后 y 必须避开本行最高的 n2 (20 + 140 + 20 = 180)
    assert.equal(pos.n3?.y, 180);

    const slot = findNextFreeSlot(
      cards.map((c) => ({ ...c, x: pos[c.id]!.x, y: pos[c.id]!.y })),
      180,
      70,
      640
    );
    assert.ok(slot.x >= 20 && slot.y >= 20);
  });

  it('store & schema & search：globalUnfiled 跨页常驻、坐标撤销与搜索命中', () => {
    const s = createStore();
    const gId = s.addGlobalUnfiled({ x: 120, y: 60 })!;
    s.setField(gId, 'title', '全局灵感卡片');
    assert.equal(s.content.globalUnfiled?.length, 1);
    assert.deepEqual(s.content.globalUnfiledPos?.[gId], { x: 120, y: 60 });

    // 更新坐标并验证撤销
    assert.equal(s.setUnfiledPositions(GLOBAL_UNFILED_ID, { [gId]: { x: 260, y: 140 } }), true);
    assert.deepEqual(s.content.globalUnfiledPos?.[gId], { x: 260, y: 140 });
    s.undo();
    assert.deepEqual(s.content.globalUnfiledPos?.[gId], { x: 120, y: 60 });

    // 序列化往返保留 globalUnfiled 与坐标
    const roundtrip = normalizeProject(JSON.parse(s.serialize())).project;
    assert.deepEqual(roundtrip.globalUnfiled, [gId]);
    assert.deepEqual(roundtrip.globalUnfiledPos?.[gId], { x: 120, y: 60 });

    // 全局搜索命中并标注项目全局自由画板
    const hits = searchNodes(s.content, s.activePage().id, '全局灵感', { scope: 'all' });
    assert.equal(hits.length, 1);
    assert.ok(hits[0]!.where.includes('项目全局自由画板'));

    // 移入时间轴后自动清理坐标
    const ax = s.activePage().axes[0]!.id;
    assert.equal(s.moveNode(gId, ax, 0), true);
    assert.equal(s.content.globalUnfiled?.length, 0);
    assert.equal(s.content.globalUnfiledPos?.[gId], undefined);
  });

  it('mergeProjects：双端并发新增 globalUnfiled 节点无冲突自动合并且保留坐标', () => {
    const baseStore = createStore();
    const baseProj = normalizeProject(JSON.parse(baseStore.serialize())).project;

    const localStore = createStore();
    localStore.load(JSON.parse(baseStore.serialize()));
    const gL = localStore.addGlobalUnfiled({ x: 30, y: 40 })!;
    localStore.setField(gL, 'title', '本地全局卡');

    const draftStore = createStore();
    draftStore.load(JSON.parse(baseStore.serialize()));
    const gD = draftStore.addGlobalUnfiled({ x: 240, y: 40 })!;
    draftStore.setField(gD, 'title', '草稿全局卡');

    const merged = mergeProjects(baseProj, localStore.project, draftStore.project, {});
    assert.equal(merged.conflicts.length, 0);
    assert.ok(merged.project.globalUnfiled?.includes(gL));
    assert.ok(merged.project.globalUnfiled?.includes(gD));
    assert.deepEqual(merged.project.globalUnfiledPos?.[gL], { x: 30, y: 40 });
    assert.deepEqual(merged.project.globalUnfiledPos?.[gD], { x: 240, y: 40 });
  });

  it('蓝图备注组：分散节点自动聚拢、外框包裹、宏块整理、单步撤销与安全解散、三方合并', () => {
    const gathered = computeCommentGatherPositions(
      [
        { id: 'n1', x: 40, y: 40, width: 180, height: 70 },
        { id: 'n2', x: 560, y: 300, width: 180, height: 90 },
        { id: 'n3', x: 120, y: 480, width: 180, height: 70 },
      ],
      [{ id: 'obs', x: 30, y: 30, width: 180, height: 80 }],
      900
    );
    assert.ok(gathered.n1 && gathered.n2 && gathered.n3);
    // 聚拢后的 3 个节点紧凑相邻，且外接备注框完整包裹三者
    const bounds = computeCommentBounds([
      { id: 'n1', ...gathered.n1, width: 180, height: 70 },
      { id: 'n2', ...gathered.n2, width: 180, height: 90 },
      { id: 'n3', ...gathered.n3, width: 180, height: 70 },
    ]);
    assert.ok(bounds && bounds.width >= 380 && bounds.height >= 200);
    // 不与障碍物重叠
    const overlapsObs =
      bounds.x < 30 + 180 &&
      bounds.x + bounds.width > 30 &&
      bounds.y < 30 + 80 &&
      bounds.y + bounds.height > 30;
    assert.equal(overlapsObs, false, '聚拢后的备注框应自动避让未选中障碍物');

    // Store 单步创建（同时写入聚拢坐标）-> 撤销一次性还原原坐标并移除备注框
    const s = createStore();
    const pid = s.activePage().id;
    const cid = s.unfiledId(pid);
    const a = s.addUnfiled(pid, { x: 40, y: 40 })!;
    const b = s.addUnfiled(pid, { x: 520, y: 260 })!;
    const c = s.addUnfiled(pid, { x: 80, y: 420 })!;
    const cmId = s.createUnfiledComment(
      cid,
      [a, b],
      { [a]: { x: 100, y: 100 }, [b]: { x: 300, y: 100 } },
      '第一幕线索',
      '#7fb4d6'
    )!;
    assert.ok(cmId);
    assert.equal(s.activePage().unfiledComments?.length, 1);
    assert.deepEqual(s.activePage().unfiledPos?.[b], { x: 300, y: 100 });

    // 宏块自动整理：备注组内节点仍紧密相邻
    const tidied = computeAutoTidyWithComments(
      [
        { id: a, width: 180, height: 70 },
        { id: b, width: 180, height: 70 },
        { id: c, width: 180, height: 70 },
      ],
      s.activePage().unfiledComments ?? [],
      900
    );
    assert.equal(tidied[a]?.y, tidied[b]?.y, '同组节点整理后保持同行');

    // 撤销恢复分散原位并移除备注框
    s.undo();
    assert.equal(s.activePage().unfiledComments?.length ?? 0, 0);
    assert.deepEqual(s.activePage().unfiledPos?.[b], { x: 520, y: 260 });

    // 重做后解散备注框：仅移除备注框，完整保留节点
    s.redo();
    assert.equal(s.dissolveUnfiledComment(cid, cmId), true);
    assert.equal(s.activePage().unfiledComments?.length ?? 0, 0);
    assert.ok(s.findNode(a) && s.findNode(b), '解散备注框绝不能删除组内节点');

    // 三方合并保留双端新增备注组
    const baseProj = normalizeProject(JSON.parse(s.serialize())).project;
    const sL = createStore();
    sL.load(JSON.parse(s.serialize()));
    const cmL = sL.createUnfiledComment(cid, [a], undefined, '本地备注')!;
    const sD = createStore();
    sD.load(JSON.parse(s.serialize()));
    const cmD = sD.createUnfiledComment(cid, [b], undefined, '远端备注')!;
    const merged = mergeProjects(baseProj, sL.project, sD.project, {});
    const mergedIds = (merged.project.pages[0]?.unfiledComments ?? []).map((x) => x.id);
    assert.ok(mergedIds.includes(cmL) && mergedIds.includes(cmD));
  });

  it('项目全局自由画板 Shift 范围多选、globalUnfiledComments 序列化、右键坐标粘贴与 markSaved transient', () => {
    const s = createStore();
    const g1 = s.addGlobalUnfiled({ x: 20, y: 20 })!;
    const g2 = s.addGlobalUnfiled({ x: 220, y: 20 })!;
    const g3 = s.addGlobalUnfiled({ x: 420, y: 20 })!;
    s.setField(g1, 'title', '全局一');
    s.setField(g2, 'title', '全局二');
    s.setField(g3, 'title', '全局三');

    // Shift+Click 范围多选
    s.select(g1);
    s.select(g3, null, { range: true });
    assert.deepEqual(s.selectedIds(), [g1, g2, g3]);

    // globalUnfiledComments 序列化往返保留
    const gcmId = s.createUnfiledComment(
      GLOBAL_UNFILED_ID,
      [g1, g2],
      { [g1]: { x: 40, y: 60 }, [g2]: { x: 240, y: 60 } },
      '全局备注组',
      '#7fb4d6'
    )!;
    assert.ok(gcmId);
    const rt = normalizeProject(JSON.parse(s.serialize())).project;
    assert.equal(rt.globalUnfiledComments?.length, 1);
    assert.equal(rt.globalUnfiledComments?.[0]?.title, '全局备注组');
    assert.deepEqual(rt.globalUnfiledComments?.[0]?.nodeIds, [g1, g2]);

    // 复制并在自由画板指定坐标粘贴（当前页 + 项目全局）
    assert.deepEqual(s.copyNodes([g1, g2]), [g1, g2]);
    const pid = s.activePage().id;
    const pastedPage = s.paste({ containerId: s.unfiledId(pid), dropPos: { x: 180, y: 90 } });
    assert.ok(pastedPage);
    assert.equal(pastedPage.roots.length, 2);
    assert.deepEqual(s.activePage().unfiledPos?.[pastedPage.roots[0]!], { x: 180, y: 90 });
    assert.deepEqual(s.activePage().unfiledPos?.[pastedPage.roots[1]!], { x: 204, y: 114 });

    const pastedGlobal = s.paste({ containerId: GLOBAL_UNFILED_ID, dropPos: { x: 300, y: 150 } });
    assert.ok(pastedGlobal);
    assert.equal(pastedGlobal.roots.length, 2);
    assert.deepEqual(s.content.globalUnfiledPos?.[pastedGlobal.roots[0]!], { x: 300, y: 150 });
    assert.deepEqual(s.content.globalUnfiledPos?.[pastedGlobal.roots[1]!], { x: 324, y: 174 });

    // markSaved 发射 transient: true，确保后台自动保存不会触发整屏画板重建打断拖拽
    const events: Array<{ origin?: string; transient?: boolean }> = [];
    const unsub = s.subscribe((info) => events.push({ origin: info.origin, transient: info.transient }));
    s.markSaved('file');
    unsub();
    assert.equal(events.length, 1);
    assert.equal(events[0]?.origin, 'io');
    assert.equal(events[0]?.transient, true);
  });

  it('嵌套蓝图备注组：森林规范化/判环、同级校验防跨组破坏、合并/外层套组/加入组、拖入拖出与解散提升', () => {
    const s = createStore();
    const pid = s.activePage().id;
    const cid = s.unfiledId(pid);
    const n1 = s.addUnfiled(pid, { x: 40, y: 80 })!;
    const n2 = s.addUnfiled(pid, { x: 260, y: 80 })!;
    const n3 = s.addUnfiled(pid, { x: 520, y: 80 })!;
    const n4 = s.addUnfiled(pid, { x: 760, y: 80 })!;
    const n5 = s.addUnfiled(pid, { x: 980, y: 80 })!;

    const g1 = s.createUnfiledComment(cid, [n1, n2], undefined, '组一')!;
    const g2 = s.createUnfiledComment(cid, [n3], undefined, '组二')!;
    assert.ok(g1 && g2);

    // 需求 6：跨组边界选中必须被严格拦截（组内节点 + 组外节点 / 组一内节点 + 组二内节点 / 组与自身子项）
    const cross1 = validateSameLevelSelection(s.activePage().unfiledComments ?? [], [n1, n4], []);
    assert.equal(cross1.ok, false);
    if (!cross1.ok) assert.equal(cross1.reason, 'cross-boundary');

    const cross2 = validateSameLevelSelection(s.activePage().unfiledComments ?? [], [n1, n3], []);
    assert.equal(cross2.ok, false);

    const cross3 = validateSameLevelSelection(s.activePage().unfiledComments ?? [], [n1], [g1]);
    assert.equal(cross3.ok, false);

    // 同级校验通过：多组 / 单组+自由节点 / 多组+自由节点
    assert.equal(validateSameLevelSelection(s.activePage().unfiledComments ?? [], [], [g1, g2]).ok, true);
    assert.equal(validateSameLevelSelection(s.activePage().unfiledComments ?? [], [n4, n5], [g1]).ok, true);
    assert.equal(validateSameLevelSelection(s.activePage().unfiledComments ?? [], [n4], [g1, g2]).ok, true);

    // 需求 1（外层套组）+ 嵌套几何：外框必须严格包裹内框且标题不重叠
    const outer = s.createUnfiledComment(cid, [], undefined, '总纲', '', {
      childCommentIds: [g1, g2],
    })!;
    assert.ok(outer);
    const comments1 = s.activePage().unfiledComments ?? [];
    const forest1 = analyzeCommentForest(comments1);
    assert.equal(forest1.parentOfComment.get(g1), outer);
    assert.equal(forest1.parentOfComment.get(g2), outer);
    assert.equal(forest1.depthOfComment.get(outer), 0);
    assert.equal(forest1.depthOfComment.get(g1), 1);
    assert.deepEqual(forest1.subtreeNodeIds.get(outer)?.sort(), [n1, n2, n3].sort());

    // 跨组边界也拦截“内层子组 g1 + 组外节点 n4”
    const crossSub = validateSameLevelSelection(comments1, [n4], [g1]);
    assert.equal(crossSub.ok, false);

    // 计算嵌套外接框：outer 严格包裹 g1
    const boxMap = new Map([
      [n1, { id: n1, x: 100, y: 160, width: 180, height: 70 }],
      [n2, { id: n2, x: 300, y: 160, width: 180, height: 70 }],
      [n3, { id: n3, x: 540, y: 160, width: 180, height: 70 }],
    ]);
    const bMap = computeAllCommentBounds(boxMap, comments1, forest1);
    const bOuter = bMap.get(outer)!;
    const bG1 = bMap.get(g1)!;
    assert.ok(bOuter.y + 30 < bG1.y, '外层组标题栏不得与内层子组标题栏重叠');
    assert.ok(bOuter.x < bG1.x && bOuter.x + bOuter.width > bG1.x + bG1.width);

    // 序列化往返 & 环路清洗
    const serialized = JSON.parse(s.serialize());
    const rt = normalizeProject(serialized).project;
    const rtOuter = rt.pages[0]?.unfiledComments?.find((c) => c.id === outer);
    assert.deepEqual(rtOuter?.childCommentIds, [g1, g2]);

    // 故意制造环路 g1 -> outer，normalizeProject 必须剪除环路边保证无环且不崩溃
    const cyclic = JSON.parse(s.serialize());
    const cycG1 = cyclic.pages[0].unfiledComments.find((c: { id: string }) => c.id === g1);
    cycG1.childCommentIds = [outer];
    const cleanCyc = normalizeProject(cyclic).project;
    const cleanG1 = cleanCyc.pages[0]?.unfiledComments?.find((c) => c.id === g1);
    const cleanOuter = cleanCyc.pages[0]?.unfiledComments?.find((c) => c.id === outer);
    assert.equal(
      Boolean(cleanG1?.childCommentIds?.includes(outer) && cleanOuter?.childCommentIds?.includes(g1)),
      false,
      '环路边必须被自动剪除，不得出现互为父子'
    );

    // 需求 5（拖出子组）：将 g2 从 outer 中拖出到顶层
    assert.equal(s.reparentUnfiledItems(cid, { commentIds: [g2], targetParentCommentId: null }), true);
    const fAfterOut = analyzeCommentForest(s.activePage().unfiledComments ?? []);
    assert.equal(fAfterOut.parentOfComment.get(g2), undefined);
    assert.equal(fAfterOut.parentOfComment.get(g1), outer);

    // 需求 4（拖入节点与拖入组）：将自由节点 n4 拖入 g2，再将 g2 拖回 outer
    assert.equal(s.reparentUnfiledItems(cid, { nodeIds: [n4], targetParentCommentId: g2 }), true);
    assert.equal(s.reparentUnfiledItems(cid, { commentIds: [g2], targetParentCommentId: outer }), true);
    const fAfterIn = analyzeCommentForest(s.activePage().unfiledComments ?? []);
    assert.equal(fAfterIn.parentOfNode.get(n4), g2);
    assert.equal(fAfterIn.parentOfComment.get(g2), outer);

    // 解散内层子组 g1：其节点 n1, n2 应平滑提升到外层组 outer，而非被踢出 outer
    assert.equal(s.dissolveUnfiledComment(cid, g1), true);
    const fAfterDissolveInner = analyzeCommentForest(s.activePage().unfiledComments ?? []);
    assert.equal(fAfterDissolveInner.byId.has(g1), false);
    assert.equal(fAfterDissolveInner.parentOfNode.get(n1), outer);
    assert.equal(fAfterDissolveInner.parentOfNode.get(n2), outer);

    // 需求 3（多组+自由节点重新组合并备注）：单步撤销还原
    const mergedId = s.createUnfiledComment(cid, [n1, n2, n3, n4, n5], undefined, '合并新组', '', {
      dissolveCommentIds: [outer, g2],
    })!;
    assert.ok(mergedId);
    assert.equal(s.activePage().unfiledComments?.length, 1);
    assert.equal(s.activePage().unfiledComments?.[0]?.nodeIds.length, 5);
    s.undo();
    assert.ok(s.activePage().unfiledComments?.some((c) => c.id === outer));
    assert.ok(s.activePage().unfiledComments?.some((c) => c.id === g2));

    // 嵌套自动整理不崩溃且保留全部 5 个节点坐标
    const tidied = computeAutoTidyWithComments(
      [n1, n2, n3, n4, n5].map((id) => ({ id, width: 180, height: 70 })),
      s.activePage().unfiledComments ?? [],
      900
    );
    assert.equal(Object.keys(tidied).length, 5);
  });

  it('sha256Hex：零依赖纯 TS SHA-256 严格匹配 FIPS 180-4 标准向量', () => {
    const enc = new TextEncoder();
    assert.equal(
      sha256Hex(enc.encode('')),
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
    );
    assert.equal(
      sha256Hex(enc.encode('abc')),
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    );
  });

  it('computeAutoTidyWithComments：无备注组时同样遵守传入的 gap 间距参数', () => {
    const cards = [
      { id: 'c1', width: 100, height: 60 },
      { id: 'c2', width: 100, height: 60 },
      { id: 'c3', width: 100, height: 60 },
    ];
    const withGap60 = computeAutoTidyWithComments(cards, [], 400, 60, 20);
    const withGap20 = computeAutoTidyWithComments(cards, [], 400, 20, 20);
    assert.notDeepEqual(withGap60, withGap20);
  });
});
