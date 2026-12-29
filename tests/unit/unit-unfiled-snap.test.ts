import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  GLOBAL_UNFILED_ID,
  computeAutoTidyPositions,
  computeFreeformSnap,
  createStore,
  findNextFreeSlot,
  mergeProjects,
  normalizeProject,
  searchNodes,
} from '../../src/core/index.ts';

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

    // 全局搜索命中并标注项目全局游离
    const hits = searchNodes(s.content, s.activePage().id, '全局灵感', { scope: 'all' });
    assert.equal(hits.length, 1);
    assert.ok(hits[0]!.where.includes('项目全局游离'));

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
});
