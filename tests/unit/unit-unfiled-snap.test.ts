import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  GLOBAL_UNFILED_ID,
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
});
