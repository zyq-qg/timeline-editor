import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  cloneKnowledgeSubtree,
  createKnowledgeStore,
  createStore,
  normalizeKnowledgeData,
} from '../../src/core/index.ts';

describe('unit-knowledge: 跨项目灵感知识库状态机、分类管理与带图子树克隆', () => {
  it('默认内置灵感/设定/资料三分类，支持增删改分类与 2D 坐标持久化', () => {
    const ks = createKnowledgeStore();
    assert.deepEqual(
      ks.data.categories.map((c) => c.title),
      ['灵感', '设定', '资料']
    );

    const catId = ks.addCategory('人物小传');
    assert.equal(ks.activeCategory().id, catId);
    assert.equal(ks.renameCategory(catId, '角色档案'), true);
    assert.equal(ks.activeCategory().title, '角色档案');

    const knId = ks.addNode(catId, { x: 100, y: 60 });
    ks.setField(knId, 'title', '主角设定');
    ks.setField(knId, 'body', '背景故事');
    ks.setPositions(catId, { [knId]: { x: 240, y: 120 } });

    const roundtrip = normalizeKnowledgeData(JSON.parse(ks.serialize()));
    assert.equal(roundtrip.categories.length, 4);
    assert.deepEqual(roundtrip.categories[3]?.positions[knId], { x: 240, y: 120 });
    assert.equal(roundtrip.nodes[knId]?.title, '主角设定');

    assert.equal(ks.deleteCategory(catId), true);
    assert.equal(ks.data.categories.length, 3);
    assert.equal(ks.data.nodes[knId], undefined);
  });

  it('importSubtree 与 cloneKnowledgeSubtree：完整克隆多层子树并生成精确 assetIdMap 映射', () => {
    const ps = createStore();
    const ax = ps.activePage().axes[0]!.id;
    const parent = ps.addNodeToAxis(ax)!;
    ps.setField(parent, 'title', '父设定');
    const child = ps.addChild(parent)!;
    ps.setField(child, 'title', '子设定');
    const added = ps.addAsset({ name: 'ref.png', mime: 'image/png', mode: 'embed' }, parent);

    const ks = createKnowledgeStore();
    const imported = ks.importSubtree(ps.content.nodes, ps.content.assets, parent, 'kc_lore', { x: 40, y: 50 });
    assert.ok(imported);
    const kAssetId = imported.assetIdMap[added.id]!;
    assert.ok(kAssetId && kAssetId !== added.id);
    assert.equal(ks.data.nodes[imported.rootId]?.children.length, 1);

    // 从知识库克隆回新项目：不破坏原件，且返回精确 assetIdMap
    const bundle = cloneKnowledgeSubtree(ks.data.nodes, ks.data.assets, imported.rootId)!;
    assert.ok(bundle);
    assert.notEqual(bundle.rootId, imported.rootId);
    assert.equal(Object.keys(bundle.nodes).length, 2);
    const newProjAssetId = bundle.assetIdMap[kAssetId]!;
    assert.ok(newProjAssetId && newProjAssetId !== kAssetId);
    assert.equal(bundle.assets[newProjAssetId]?.name, 'ref.png');
  });
});
