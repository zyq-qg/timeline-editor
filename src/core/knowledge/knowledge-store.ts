import { produce, type Draft } from 'immer';
import type {
  Asset,
  CreateCommentOptions,
  FreeformComment,
  FreeformPos,
  ReparentFreeformItemsOptions,
  TimelineNode,
} from '../model/types.ts';
import { sanitizeCommentsForest } from '../model/schema.ts';
import { analyzeCommentForest } from '../layout/snap-guides.ts';
import { sanitizeWebTarget } from '../markdown/escape.ts';
import { ext, hasOwn, setOwn } from '../utils/format.ts';
import { uid } from '../utils/id.ts';

export const KNOWLEDGE_FORMAT = 'timeline-editor-knowledge' as const;
export const KNOWLEDGE_VERSION = 1 as const;
export const KNOWLEDGE_DIR_NAME = 'knowledge' as const;
export const KNOWLEDGE_FILE_NAME = 'knowledge.json' as const;

export interface KnowledgeCategory {
  id: string;
  title: string;
  rootIds: string[];
  positions: Record<string, FreeformPos>;
  comments: FreeformComment[];
}

export interface KnowledgeData {
  format: typeof KNOWLEDGE_FORMAT;
  version: typeof KNOWLEDGE_VERSION;
  updatedAt: string;
  activeCategoryId: string;
  categories: KnowledgeCategory[];
  nodes: Record<string, TimelineNode>;
  assets: Record<string, Asset>;
}

export interface SubtreeExportBundle {
  rootId: string;
  nodes: Record<string, TimelineNode>;
  assets: Record<string, Asset>;
  /** 原知识库素材 ID → 新项目素材 ID 精确映射 */
  assetIdMap: Record<string, string>;
}

function nowIso(): string {
  return new Date().toISOString();
}

export function createEmptyKnowledgeData(): KnowledgeData {
  const c1 = 'kc_ideas';
  const c2 = 'kc_lore';
  const c3 = 'kc_refs';
  return {
    format: KNOWLEDGE_FORMAT,
    version: KNOWLEDGE_VERSION,
    updatedAt: nowIso(),
    activeCategoryId: c1,
    categories: [
      { id: c1, title: '灵感', rootIds: [], positions: {}, comments: [] },
      { id: c2, title: '设定', rootIds: [], positions: {}, comments: [] },
      { id: c3, title: '资料', rootIds: [], positions: {}, comments: [] },
    ],
    nodes: {},
    assets: {},
  };
}

export function normalizeKnowledgeData(raw: unknown): KnowledgeData {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createEmptyKnowledgeData();
  }
  const obj = raw as Record<string, unknown>;
  const nodes: Record<string, TimelineNode> = {};
  if (obj.nodes && typeof obj.nodes === 'object' && !Array.isArray(obj.nodes)) {
    const rawNodes = obj.nodes as Record<string, unknown>;
    for (const id of Object.keys(rawNodes)) {
      const rn = rawNodes[id];
      if (!rn || typeof rn !== 'object' || Array.isArray(rn)) continue;
      const n = rn as Record<string, unknown>;
      setOwn(nodes, id, {
        id,
        title: typeof n.title === 'string' ? n.title : '',
        body: typeof n.body === 'string' ? n.body : '',
        time: typeof n.time === 'string' ? n.time : '',
        color: typeof n.color === 'string' ? n.color : '',
        media: Array.isArray(n.media)
          ? n.media
              .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object'))
              .map((m) => ({
                asset: typeof m.asset === 'string' ? m.asset : '',
                caption: typeof m.caption === 'string' ? m.caption : '',
              }))
              .filter((m) => m.asset)
          : [],
        links: Array.isArray(n.links)
          ? n.links
              .filter((l): l is Record<string, unknown> => Boolean(l && typeof l === 'object'))
              .map((l) => {
                const rawType =
                  l.type === 'web' || l.type === 'node' || l.type === 'axis' || l.type === 'file'
                    ? l.type
                    : 'web';
                const rawTarget = typeof l.target === 'string' ? l.target : '';
                const target =
                  rawType === 'web' ? (sanitizeWebTarget(rawTarget) ?? '') : rawTarget;
                return {
                  type: rawType as 'web' | 'node' | 'axis' | 'file',
                  target,
                  label: typeof l.label === 'string' ? l.label : '',
                };
              })
              .filter((l) => l.target)
          : [],
        children: Array.isArray(n.children)
          ? Array.from(
              new Set(
                n.children.filter((cid): cid is string => typeof cid === 'string' && Boolean(cid))
              )
            )
          : [],
      });
    }
  }

  // 清洗 children 引用并显式栈去环（防止多节点环路）
  const colorState = new Map<string, 1 | 2>();
  for (const id of Object.keys(nodes)) {
    const n = nodes[id]!;
    n.children = Array.from(new Set(n.children)).filter((cid) => cid !== id && hasOwn(nodes, cid));
  }
  for (const startId of Object.keys(nodes)) {
    if (colorState.has(startId)) continue;
    const stack: Array<{ id: string; nextIdx: number }> = [{ id: startId, nextIdx: 0 }];
    colorState.set(startId, 1);
    while (stack.length > 0) {
      const top = stack[stack.length - 1]!;
      const cur = nodes[top.id];
      if (!cur || top.nextIdx >= cur.children.length) {
        colorState.set(top.id, 2);
        stack.pop();
        continue;
      }
      const cid = cur.children[top.nextIdx]!;
      const st = colorState.get(cid);
      if (st === 1) {
        // 检测到回边（环），就地移除
        cur.children.splice(top.nextIdx, 1);
        continue;
      }
      top.nextIdx++;
      if (!st && hasOwn(nodes, cid)) {
        colorState.set(cid, 1);
        stack.push({ id: cid, nextIdx: 0 });
      }
    }
  }

  const assets: Record<string, Asset> = {};
  if (obj.assets && typeof obj.assets === 'object' && !Array.isArray(obj.assets)) {
    const rawAssets = obj.assets as Record<string, unknown>;
    for (const id of Object.keys(rawAssets)) {
      const ra = rawAssets[id];
      if (!ra || typeof ra !== 'object' || Array.isArray(ra)) continue;
      const a = ra as Record<string, unknown>;
      const name = typeof a.name === 'string' && a.name ? a.name : id;
      const mode = a.mode === 'path' ? 'path' : 'embed';
      setOwn(assets, id, {
        name,
        mime: typeof a.mime === 'string' ? a.mime : '',
        mode,
        path: typeof a.path === 'string' ? a.path : '',
        file: typeof a.file === 'string' && a.file ? a.file : mode === 'embed' ? `assets/${id}.${ext(name) || 'bin'}` : '',
      });
    }
  }

  const categories: KnowledgeCategory[] = [];
  const claimedRootIds = new Set<string>();
  if (Array.isArray(obj.categories)) {
    const seenCat = new Set<string>();
    for (const rc of obj.categories) {
      if (!rc || typeof rc !== 'object' || Array.isArray(rc)) continue;
      const c = rc as Record<string, unknown>;
      const cid = typeof c.id === 'string' && c.id.trim() ? c.id.trim() : uid('kc');
      if (seenCat.has(cid)) continue;
      seenCat.add(cid);
      const rawRoots = Array.isArray(c.rootIds)
        ? c.rootIds.filter((rid): rid is string => typeof rid === 'string' && hasOwn(nodes, rid))
        : [];
      const rootIds: string[] = [];
      for (const rid of rawRoots) {
        if (claimedRootIds.has(rid)) continue;
        claimedRootIds.add(rid);
        rootIds.push(rid);
      }
      const positions: Record<string, FreeformPos> = {};
      if (c.positions && typeof c.positions === 'object' && !Array.isArray(c.positions)) {
        const rp = c.positions as Record<string, unknown>;
        for (const rid of rootIds) {
          const p = rp[rid];
          if (
            p &&
            typeof p === 'object' &&
            typeof (p as Record<string, unknown>).x === 'number' &&
            typeof (p as Record<string, unknown>).y === 'number' &&
            Number.isFinite((p as { x: number }).x) &&
            Number.isFinite((p as { y: number }).y)
          ) {
            setOwn(positions, rid, {
              x: Math.max(0, Math.round((p as { x: number }).x)),
              y: Math.max(0, Math.round((p as { y: number }).y)),
            });
          }
        }
      }
      const comments = sanitizeCommentsForest(
        Array.isArray(c.comments) ? c.comments : [],
        new Set(rootIds)
      );
      categories.push({
        id: cid,
        title: typeof c.title === 'string' && c.title.trim() ? c.title.trim() : '未命名分类',
        rootIds,
        positions,
        comments,
      });
    }
  }

  if (categories.length === 0) {
    const empty = createEmptyKnowledgeData();
    const childSet = new Set<string>();
    for (const id of Object.keys(nodes)) {
      for (const cid of nodes[id]!.children) childSet.add(cid);
    }
    const orphanRoots = Object.keys(nodes).filter((id) => !childSet.has(id));
    if (orphanRoots.length === 0 && Object.keys(assets).length === 0) {
      return empty;
    }
    empty.categories[0]!.rootIds = orphanRoots;
    return {
      ...empty,
      updatedAt: typeof obj.updatedAt === 'string' && obj.updatedAt ? obj.updatedAt : empty.updatedAt,
      nodes,
      assets,
    };
  }

  const activeCategoryId =
    typeof obj.activeCategoryId === 'string' && categories.some((c) => c.id === obj.activeCategoryId)
      ? obj.activeCategoryId
      : categories[0]!.id;

  return {
    format: KNOWLEDGE_FORMAT,
    version: KNOWLEDGE_VERSION,
    updatedAt: typeof obj.updatedAt === 'string' && obj.updatedAt ? obj.updatedAt : nowIso(),
    activeCategoryId,
    categories,
    nodes,
    assets,
  };
}

/** 显式栈收集子树节点与引用素材并重映射为全新 ID（用于跨项目克隆不破坏原件） */
export function cloneKnowledgeSubtree(
  sourceNodes: Readonly<Record<string, TimelineNode>>,
  sourceAssets: Readonly<Record<string, Asset>>,
  rootId: string
): SubtreeExportBundle | null {
  if (!hasOwn(sourceNodes, rootId)) return null;
  const order: string[] = [];
  const seen = new Set<string>();
  const stack: string[] = [rootId];
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (seen.has(id) || !hasOwn(sourceNodes, id)) continue;
    seen.add(id);
    order.push(id);
    const n = sourceNodes[id]!;
    for (let i = n.children.length - 1; i >= 0; i--) {
      const cid = n.children[i];
      if (cid) stack.push(cid);
    }
  }

  const idMap = new Map<string, string>();
  const assetMap = new Map<string, string>();
  const assetIdMap: Record<string, string> = {};
  for (const oldId of order) idMap.set(oldId, uid('nd'));

  const nodes: Record<string, TimelineNode> = {};
  const assets: Record<string, Asset> = {};

  for (const oldId of order) {
    const src = sourceNodes[oldId]!;
    const newId = idMap.get(oldId)!;
    const newMedia = src.media.map((m) => {
      let newAssetId = assetMap.get(m.asset);
      if (!newAssetId && hasOwn(sourceAssets, m.asset)) {
        const orig = sourceAssets[m.asset]!;
        newAssetId = uid('as');
        assetMap.set(m.asset, newAssetId);
        setOwn(assetIdMap, m.asset, newAssetId);
        setOwn(assets, newAssetId, {
          ...orig,
          file: orig.mode === 'embed' ? `assets/${newAssetId}.${ext(orig.name) || 'bin'}` : '',
        });
      }
      return { asset: newAssetId ?? m.asset, caption: m.caption };
    });
    const newLinks = src.links
      .filter((l) => l.type !== 'axis')
      .map((l) => (l.type === 'node' && idMap.has(l.target) ? { ...l, target: idMap.get(l.target)! } : { ...l }));
    setOwn(nodes, newId, {
      id: newId,
      title: src.title,
      body: src.body,
      time: src.time,
      color: src.color,
      media: newMedia,
      links: newLinks,
      children: src.children.map((cid) => idMap.get(cid)).filter((v): v is string => Boolean(v)),
    });
  }

  return {
    rootId: idMap.get(rootId)!,
    nodes,
    assets,
    assetIdMap,
  };
}

export type KnowledgeChangeReason = 'mutate' | 'load' | 'select';

/** 跨项目灵感 / 资料库内存状态机（含分类 CRUD、独立 2D 坐标、多选、蓝图备注组与跨库子树克隆） */
export function createKnowledgeStore(initial?: KnowledgeData) {
  let data: KnowledgeData = initial ? normalizeKnowledgeData(initial) : createEmptyKnowledgeData();
  let selectedNodeId: string | null = null;
  let selectedNodeIds: string[] = [];
  let selectedCommentId: string | null = null;
  let selectedCommentIds: string[] = [];
  const listeners = new Set<(next: KnowledgeData, reason: KnowledgeChangeReason) => void>();

  function emit(reason: KnowledgeChangeReason): void {
    for (const fn of Array.from(listeners)) {
      fn(data, reason);
    }
  }

  function cleanNodesAndAssets(draft: Draft<KnowledgeData>): void {
    const survivingNodes = new Set<string>(Object.keys(draft.nodes));
    for (const cat of draft.categories) {
      cat.rootIds = Array.from(new Set(cat.rootIds)).filter((rid) => survivingNodes.has(rid));
      for (const pid of Object.keys(cat.positions)) {
        if (!cat.rootIds.includes(pid)) delete cat.positions[pid];
      }
      cat.comments = sanitizeCommentsForest(cat.comments, new Set(cat.rootIds));
    }
    const usedAssets = new Set<string>();
    for (const id of Object.keys(draft.nodes)) {
      const n = draft.nodes[id]!;
      n.children = Array.from(new Set(n.children)).filter((cid) => cid !== id && survivingNodes.has(cid));
      n.links = n.links.filter((lk) => lk.type !== 'node' || survivingNodes.has(lk.target));
      for (const m of n.media) {
        if (m.asset) usedAssets.add(m.asset);
      }
    }
    for (const aid of Object.keys(draft.assets)) {
      if (!usedAssets.has(aid)) delete draft.assets[aid];
    }
  }

  function sanitizeSelection(): void {
    selectedNodeIds = selectedNodeIds.filter((id) => hasOwn(data.nodes, id));
    if (selectedNodeId && !hasOwn(data.nodes, selectedNodeId)) {
      selectedNodeId = selectedNodeIds[0] ?? null;
    }
    if (selectedNodeId && !selectedNodeIds.includes(selectedNodeId)) {
      selectedNodeIds = [selectedNodeId];
    }
    const existingCm = new Set<string>();
    for (const c of data.categories) {
      for (const cm of c.comments) existingCm.add(cm.id);
    }
    selectedCommentIds = selectedCommentIds.filter((cid) => existingCm.has(cid));
    if (!selectedCommentId || !selectedCommentIds.includes(selectedCommentId)) {
      selectedCommentId = selectedCommentIds[0] ?? null;
    }
  }

  function mutate(recipe: (draft: Draft<KnowledgeData>) => void): void {
    data = produce(data, (draft) => {
      recipe(draft);
      draft.updatedAt = nowIso();
    });
    sanitizeSelection();
    emit('mutate');
  }

  function activeCategory(): KnowledgeCategory {
    return data.categories.find((c) => c.id === data.activeCategoryId) ?? data.categories[0]!;
  }

  function totalRootCount(): number {
    return data.categories.reduce((sum, c) => sum + c.rootIds.length, 0);
  }

  function load(raw: unknown): void {
    data = normalizeKnowledgeData(raw);
    sanitizeSelection();
    emit('load');
  }

  function setActiveCategory(categoryId: string): boolean {
    if (!data.categories.some((c) => c.id === categoryId)) return false;
    const hadSel =
      selectedNodeId !== null ||
      selectedNodeIds.length > 0 ||
      selectedCommentId !== null ||
      selectedCommentIds.length > 0;
    selectedNodeId = null;
    selectedNodeIds = [];
    selectedCommentId = null;
    selectedCommentIds = [];
    if (data.activeCategoryId === categoryId) {
      if (hadSel) emit('select');
      return true;
    }
    mutate((draft) => {
      draft.activeCategoryId = categoryId;
    });
    return true;
  }

  function addCategory(title: string): string {
    const id = uid('kc');
    const cleanTitle = title.trim() || `分类 ${data.categories.length + 1}`;
    selectedNodeId = null;
    selectedNodeIds = [];
    selectedCommentId = null;
    selectedCommentIds = [];
    mutate((draft) => {
      draft.categories.push({ id, title: cleanTitle, rootIds: [], positions: {}, comments: [] });
      draft.activeCategoryId = id;
    });
    return id;
  }

  function renameCategory(categoryId: string, title: string): boolean {
    const clean = title.trim();
    if (!clean) return false;
    if (!data.categories.some((c) => c.id === categoryId)) return false;
    mutate((draft) => {
      const cat = draft.categories.find((c) => c.id === categoryId);
      if (cat) cat.title = clean;
    });
    return true;
  }

  function deleteCategory(categoryId: string): boolean {
    if (data.categories.length <= 1) return false;
    if (!data.categories.some((c) => c.id === categoryId)) return false;
    mutate((draft) => {
      const target = draft.categories.find((c) => c.id === categoryId);
      if (!target) return;
      // 显式栈删除该分类下所有节点
      const stack = [...target.rootIds];
      const dead = new Set<string>();
      while (stack.length > 0) {
        const id = stack.pop()!;
        if (dead.has(id) || !hasOwn(draft.nodes, id)) continue;
        dead.add(id);
        const node = draft.nodes[id]!;
        for (const cid of node.children) stack.push(cid);
      }
      for (const id of dead) delete draft.nodes[id];
      draft.categories = draft.categories.filter((c) => c.id !== categoryId);
      if (draft.activeCategoryId === categoryId) {
        draft.activeCategoryId = draft.categories[0]!.id;
      }
      if (selectedNodeId && dead.has(selectedNodeId)) {
        selectedNodeId = null;
      }
      cleanNodesAndAssets(draft);
    });
    return true;
  }

  function addNode(categoryId?: string, pos?: FreeformPos): string {
    if (categoryId && !data.categories.some((c) => c.id === categoryId)) {
      return '';
    }
    const targetCatId = categoryId || activeCategory().id;
    const id = uid('kn');
    mutate((draft) => {
      const cat = draft.categories.find((c) => c.id === targetCatId);
      if (!cat) return;
      const newNode: TimelineNode = {
        id,
        title: '',
        body: '',
        time: '',
        color: '',
        media: [],
        links: [],
        children: [],
      };
      setOwn(draft.nodes as Record<string, TimelineNode>, id, newNode);
      cat.rootIds.push(id);
      if (pos) {
        setOwn(cat.positions, id, {
          x: Math.max(0, Math.round(pos.x)),
          y: Math.max(0, Math.round(pos.y)),
        });
      }
    });
    selectedNodeId = id;
    selectedNodeIds = [id];
    selectedCommentId = null;
    selectedCommentIds = [];
    return id;
  }

  function setField(nodeId: string, field: 'title' | 'body' | 'time' | 'color', value: string): boolean {
    if (!hasOwn(data.nodes, nodeId)) return false;
    mutate((draft) => {
      const node = draft.nodes[nodeId];
      if (node) node[field] = value;
    });
    return true;
  }

  function deleteNodes(nodeIds: readonly string[]): number {
    const valid = nodeIds.filter((id) => hasOwn(data.nodes, id));
    if (valid.length === 0) return 0;
    const dead = new Set<string>();
    const stack = [...valid];
    while (stack.length > 0) {
      const id = stack.pop()!;
      if (dead.has(id) || !hasOwn(data.nodes, id)) continue;
      dead.add(id);
      for (const cid of data.nodes[id]!.children) stack.push(cid);
    }
    mutate((draft) => {
      for (const cat of draft.categories) {
        cat.rootIds = cat.rootIds.filter((rid) => !dead.has(rid));
        for (const rid of dead) delete cat.positions[rid];
        cat.comments = sanitizeCommentsForest(cat.comments, new Set(cat.rootIds));
      }
      for (const id of Object.keys(draft.nodes)) {
        const n = draft.nodes[id]!;
        n.children = n.children.filter((cid) => !dead.has(cid));
      }
      for (const id of dead) delete draft.nodes[id];
      cleanNodesAndAssets(draft);
    });
    return dead.size;
  }

  function deleteNode(nodeId: string): boolean {
    return deleteNodes([nodeId]) > 0;
  }

  function createComment(
    categoryId: string | undefined,
    nodeIds: readonly string[],
    positions?: Readonly<Record<string, FreeformPos>>,
    title = '备注',
    color = '',
    opts?: CreateCommentOptions
  ): string | null {
    const targetCatId = categoryId || activeCategory().id;
    const catSnap = data.categories.find((c) => c.id === targetCatId);
    if (!catSnap) return null;
    const allowed = new Set(catSnap.rootIds);
    const validIds = Array.from(new Set(nodeIds)).filter((id) => allowed.has(id));
    const dissolveSet = new Set(opts?.dissolveCommentIds ?? []);
    const existingCm = new Set(catSnap.comments.map((c) => c.id));
    const validChildren = Array.from(new Set(opts?.childCommentIds ?? [])).filter(
      (cid) => existingCm.has(cid) && !dissolveSet.has(cid)
    );
    if (validIds.length === 0 && validChildren.length === 0) return null;

    const commentId = uid('cm');
    const movingNodes = new Set(validIds);
    const movingChildren = new Set(validChildren);
    let created = false;

    mutate((draft) => {
      const cat = draft.categories.find((c) => c.id === targetCatId);
      if (!cat) return;
      for (let i = cat.comments.length - 1; i >= 0; i--) {
        const cm = cat.comments[i]!;
        if (dissolveSet.has(cm.id)) {
          cat.comments.splice(i, 1);
          continue;
        }
        cm.nodeIds = cm.nodeIds.filter((id) => !movingNodes.has(id));
        if (cm.childCommentIds && cm.childCommentIds.length > 0) {
          cm.childCommentIds = cm.childCommentIds.filter(
            (cid) => !movingChildren.has(cid) && !dissolveSet.has(cid)
          );
          if (cm.childCommentIds.length === 0) delete cm.childCommentIds;
        }
      }
      if (positions) {
        for (const id of Object.keys(positions)) {
          if (!hasOwn(positions, id) || !allowed.has(id)) continue;
          const p = positions[id]!;
          setOwn(cat.positions, id, {
            x: Math.max(0, Math.round(p.x)),
            y: Math.max(0, Math.round(p.y)),
          });
        }
      }
      cat.comments.push({
        id: commentId,
        title: title.trim() || '备注',
        color,
        nodeIds: validIds,
        ...(validChildren.length > 0 ? { childCommentIds: validChildren } : {}),
      });
      if (opts?.parentCommentId) {
        const parentCm = cat.comments.find((c) => c.id === opts.parentCommentId);
        if (parentCm && parentCm.id !== commentId) {
          if (!parentCm.childCommentIds) parentCm.childCommentIds = [];
          if (!parentCm.childCommentIds.includes(commentId)) {
            parentCm.childCommentIds.push(commentId);
          }
        }
      }
      cat.comments = sanitizeCommentsForest(cat.comments, allowed);
      created = cat.comments.some((c) => c.id === commentId);
    });
    if (created) {
      selectedCommentIds = [commentId];
      selectedCommentId = commentId;
      selectedNodeId = null;
      selectedNodeIds = [];
      emit('select');
    }
    return created ? commentId : null;
  }

  function updateComment(
    categoryId: string,
    commentId: string,
    patch: { title?: string; color?: string }
  ): boolean {
    const cat = data.categories.find((c) => c.id === categoryId);
    if (!cat || !cat.comments.some((cm) => cm.id === commentId)) return false;
    mutate((draft) => {
      const c = draft.categories.find((x) => x.id === categoryId);
      const cm = c?.comments.find((x) => x.id === commentId);
      if (!cm) return;
      if (patch.title !== undefined) cm.title = patch.title;
      if (patch.color !== undefined) cm.color = patch.color;
    });
    return true;
  }

  function dissolveComments(categoryId: string, commentIds: readonly string[]): boolean {
    const cat = data.categories.find((c) => c.id === categoryId);
    const uniqueTargets = Array.from(new Set(commentIds));
    if (!cat || uniqueTargets.length === 0) return false;
    if (!uniqueTargets.some((cid) => cat.comments.some((cm) => cm.id === cid))) return false;
    mutate((draft) => {
      const c = draft.categories.find((x) => x.id === categoryId);
      if (!c) return;
      const targetSet = new Set(uniqueTargets);
      const forest = analyzeCommentForest(c.comments);
      for (const cid of forest.postOrderIds) {
        if (!targetSet.has(cid)) continue;
        const idx = c.comments.findIndex((x) => x.id === cid);
        if (idx < 0) continue;
        const cm = c.comments[idx]!;
        const parentId = forest.parentOfComment.get(cid);
        if (parentId) {
          const parentCm = c.comments.find((x) => x.id === parentId);
          if (parentCm) {
            if (parentCm.childCommentIds) {
              parentCm.childCommentIds = parentCm.childCommentIds.filter((x) => x !== cid);
            }
            for (const nid of cm.nodeIds) {
              if (!parentCm.nodeIds.includes(nid)) parentCm.nodeIds.push(nid);
            }
            if (cm.childCommentIds && cm.childCommentIds.length > 0) {
              if (!parentCm.childCommentIds) parentCm.childCommentIds = [];
              for (const subId of cm.childCommentIds) {
                if (!parentCm.childCommentIds.includes(subId)) parentCm.childCommentIds.push(subId);
              }
            }
            if (parentCm.childCommentIds && parentCm.childCommentIds.length === 0) {
              delete parentCm.childCommentIds;
            }
          }
        }
        c.comments.splice(idx, 1);
      }
      c.comments = sanitizeCommentsForest(c.comments, new Set(c.rootIds));
    });
    return true;
  }

  function dissolveComment(categoryId: string, commentId: string): boolean {
    return dissolveComments(categoryId, [commentId]);
  }

  function deleteCommentWithNodes(categoryId: string, commentId: string): number {
    const cat = data.categories.find((c) => c.id === categoryId);
    if (!cat) return 0;
    const forest = analyzeCommentForest(cat.comments);
    if (!forest.byId.has(commentId)) return 0;
    const memberIds = forest.subtreeNodeIds.get(commentId) ?? [];
    const subComments = forest.subtreeCommentIds.get(commentId) ?? [commentId];
    const removed = deleteNodes(memberIds);
    dissolveComments(categoryId, subComments);
    return removed;
  }

  function reparentItems(categoryId: string, opts: ReparentFreeformItemsOptions): boolean {
    const catSnap = data.categories.find((c) => c.id === categoryId);
    if (!catSnap) return false;
    const allowed = new Set(catSnap.rootIds);
    const validNodes = Array.from(new Set(opts.nodeIds ?? [])).filter((id) => allowed.has(id));
    const forest = analyzeCommentForest(catSnap.comments);
    const targetParentId = opts.targetParentCommentId ?? null;
    if (targetParentId && !forest.byId.has(targetParentId)) return false;

    const validComments = Array.from(new Set(opts.commentIds ?? [])).filter((cid) => {
      if (!forest.byId.has(cid)) return false;
      if (!targetParentId) return true;
      const sub = forest.subtreeCommentIds.get(cid) ?? [cid];
      return !sub.includes(targetParentId);
    });
    if (validNodes.length === 0 && validComments.length === 0) return false;

    const movingNodes = new Set(validNodes);
    const movingComments = new Set(validComments);
    mutate((draft) => {
      const c = draft.categories.find((x) => x.id === categoryId);
      if (!c) return;
      const targetCm = targetParentId ? c.comments.find((x) => x.id === targetParentId) ?? null : null;
      for (const cm of c.comments) {
        if (targetCm && cm.id === targetCm.id) continue;
        if (movingNodes.size > 0) {
          cm.nodeIds = cm.nodeIds.filter((id) => !movingNodes.has(id));
        }
        if (movingComments.size > 0 && cm.childCommentIds && cm.childCommentIds.length > 0) {
          cm.childCommentIds = cm.childCommentIds.filter((cid) => !movingComments.has(cid));
          if (cm.childCommentIds.length === 0) delete cm.childCommentIds;
        }
      }
      if (targetCm) {
        for (const nid of validNodes) {
          if (!targetCm.nodeIds.includes(nid)) targetCm.nodeIds.push(nid);
        }
        if (validComments.length > 0) {
          if (!targetCm.childCommentIds) targetCm.childCommentIds = [];
          for (const cid of validComments) {
            if (!targetCm.childCommentIds.includes(cid)) targetCm.childCommentIds.push(cid);
          }
        }
      }
      if (opts.positions) {
        for (const id of Object.keys(opts.positions)) {
          if (!hasOwn(opts.positions, id) || !allowed.has(id)) continue;
          const p = opts.positions[id]!;
          setOwn(c.positions, id, {
            x: Math.max(0, Math.round(p.x)),
            y: Math.max(0, Math.round(p.y)),
          });
        }
      }
      c.comments = sanitizeCommentsForest(c.comments, allowed);
    });
    return true;
  }

  function setCommentMembership(
    categoryId: string,
    nodeIds: readonly string[],
    targetCommentId: string | null
  ): boolean {
    return reparentItems(categoryId, {
      nodeIds,
      targetParentCommentId: targetCommentId,
    });
  }

  function setPositions(categoryId: string, positions: Readonly<Record<string, FreeformPos>>): boolean {
    if (!data.categories.some((c) => c.id === categoryId)) return false;
    mutate((draft) => {
      const cat = draft.categories.find((c) => c.id === categoryId);
      if (!cat) return;
      const allowed = new Set(cat.rootIds);
      for (const id of Object.keys(positions)) {
        if (!hasOwn(positions, id) || !allowed.has(id)) continue;
        const p = positions[id]!;
        if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
        setOwn(cat.positions, id, {
          x: Math.max(0, Math.round(p.x)),
          y: Math.max(0, Math.round(p.y)),
        });
      }
    });
    return true;
  }

  function addAsset(asset: Asset & { id: string }, nodeId: string): boolean {
    if (!hasOwn(data.nodes, nodeId)) return false;
    mutate((draft) => {
      const { id, ...rest } = asset;
      setOwn(draft.assets, id, rest);
      const node = draft.nodes[nodeId];
      if (node && !node.media.some((m) => m.asset === id)) {
        node.media.push({ asset: id, caption: '' });
      }
    });
    return true;
  }

  function importSubtree(
    sourceNodes: Readonly<Record<string, TimelineNode>>,
    sourceAssets: Readonly<Record<string, Asset>>,
    rootId: string,
    categoryId?: string,
    pos?: FreeformPos,
    opts?: { forceEmbedAssetIds?: ReadonlySet<string> }
  ): { rootId: string; assetIdMap: Record<string, string> } | null {
    if (!hasOwn(sourceNodes, rootId)) return null;
    if (categoryId && !data.categories.some((c) => c.id === categoryId)) return null;
    const targetCatId = categoryId || activeCategory().id;
    const order: string[] = [];
    const seen = new Set<string>();
    const stack = [rootId];
    while (stack.length > 0) {
      const id = stack.pop()!;
      if (seen.has(id) || !hasOwn(sourceNodes, id)) continue;
      seen.add(id);
      order.push(id);
      const n = sourceNodes[id]!;
      for (let i = n.children.length - 1; i >= 0; i--) {
        const cid = n.children[i];
        if (cid) stack.push(cid);
      }
    }

    const nodeIdMap = new Map<string, string>();
    const assetIdMap: Record<string, string> = {};
    for (const oldId of order) nodeIdMap.set(oldId, uid('kn'));

    mutate((draft) => {
      const cat = draft.categories.find((c) => c.id === targetCatId) ?? draft.categories[0]!;
      for (const oldId of order) {
        const src = sourceNodes[oldId]!;
        const newId = nodeIdMap.get(oldId)!;
        const newMedia = src.media.map((m) => {
          let newAid = hasOwn(assetIdMap, m.asset) ? assetIdMap[m.asset] : undefined;
          if (!newAid && hasOwn(sourceAssets, m.asset)) {
            const orig = sourceAssets[m.asset]!;
            const asEmbed =
              orig.mode === 'embed' || Boolean(opts?.forceEmbedAssetIds?.has(m.asset));
            newAid = uid('ka');
            setOwn(assetIdMap, m.asset, newAid);
            setOwn(draft.assets, newAid, {
              ...orig,
              mode: asEmbed ? 'embed' : 'path',
              file: asEmbed ? `assets/${newAid}.${ext(orig.name) || 'bin'}` : '',
            });
          }
          return { asset: newAid ?? m.asset, caption: m.caption };
        });
        setOwn(draft.nodes, newId, {
          id: newId,
          title: src.title,
          body: src.body,
          time: src.time,
          color: src.color,
          media: newMedia,
          links: src.links.flatMap((l) => {
            if (l.type === 'node') {
              const mapped = nodeIdMap.get(l.target);
              return mapped ? [{ ...l, target: mapped }] : [];
            }
            if (l.type === 'axis') return [];
            return [{ ...l }];
          }),
          children: src.children.map((cid) => nodeIdMap.get(cid)).filter((v): v is string => Boolean(v)),
        });
      }
      const newRootId = nodeIdMap.get(rootId)!;
      cat.rootIds.push(newRootId);
      if (pos) {
        setOwn(cat.positions, newRootId, {
          x: Math.max(0, Math.round(pos.x)),
          y: Math.max(0, Math.round(pos.y)),
        });
      }
    });

    const newRootId = nodeIdMap.get(rootId)!;
    selectedNodeId = newRootId;
    selectedNodeIds = [newRootId];
    selectedCommentId = null;
    selectedCommentIds = [];
    return { rootId: newRootId, assetIdMap };
  }

  return {
    get data(): KnowledgeData {
      return data;
    },
    get selectedNodeId(): string | null {
      return selectedNodeId;
    },
    get selectedNodeIds(): string[] {
      return [...selectedNodeIds];
    },
    get selectedCommentId(): string | null {
      return selectedCommentId;
    },
    get selectedCommentIds(): string[] {
      return [...selectedCommentIds];
    },
    select(
      nodeId: string | null,
      opts?: { additive?: boolean; range?: boolean; keepComments?: boolean }
    ): void {
      const keepComments = Boolean(opts?.keepComments || opts?.additive || opts?.range);
      if (!keepComments) {
        selectedCommentId = null;
        selectedCommentIds = [];
      }
      if (!nodeId || !hasOwn(data.nodes, nodeId)) {
        selectedNodeId = null;
        selectedNodeIds = [];
        if (!opts?.keepComments) {
          selectedCommentId = null;
          selectedCommentIds = [];
        }
        emit('select');
        return;
      }
      if (opts?.additive) {
        if (selectedNodeIds.includes(nodeId)) {
          selectedNodeIds = selectedNodeIds.filter((id) => id !== nodeId);
          selectedNodeId = selectedNodeIds[selectedNodeIds.length - 1] ?? null;
        } else {
          selectedNodeIds = [...selectedNodeIds, nodeId];
          selectedNodeId = nodeId;
        }
      } else if (opts?.range && selectedNodeId && hasOwn(data.nodes, selectedNodeId)) {
        const order = activeCategory().rootIds;
        const a = order.indexOf(selectedNodeId);
        const b = order.indexOf(nodeId);
        if (a >= 0 && b >= 0) {
          const min = Math.min(a, b);
          const max = Math.max(a, b);
          selectedNodeIds = order.slice(min, max + 1);
          selectedNodeId = nodeId;
        } else {
          selectedNodeId = nodeId;
          selectedNodeIds = [nodeId];
        }
      } else {
        selectedNodeId = nodeId;
        selectedNodeIds = [nodeId];
      }
      emit('select');
    },
    selectNodes(
      ids: readonly string[],
      primaryId?: string | null,
      opts?: { keepComments?: boolean }
    ): void {
      if (!opts?.keepComments) {
        selectedCommentId = null;
        selectedCommentIds = [];
      }
      const valid = Array.from(new Set(ids)).filter((id) => hasOwn(data.nodes, id));
      selectedNodeIds = valid;
      selectedNodeId =
        primaryId && valid.includes(primaryId) ? primaryId : (valid[0] ?? null);
      emit('select');
    },
    selectComment(commentId: string | null, opts?: { additive?: boolean }): void {
      if (!commentId) {
        selectedCommentId = null;
        selectedCommentIds = [];
        emit('select');
        return;
      }
      const exists = data.categories.some((c) => c.comments.some((cm) => cm.id === commentId));
      if (!exists) return;
      if (opts?.additive) {
        if (selectedCommentIds.includes(commentId)) {
          selectedCommentIds = selectedCommentIds.filter((id) => id !== commentId);
        } else {
          selectedCommentIds = [...selectedCommentIds, commentId];
        }
        selectedCommentId = selectedCommentIds[selectedCommentIds.length - 1] ?? null;
      } else {
        selectedCommentIds = [commentId];
        selectedCommentId = commentId;
        selectedNodeId = null;
        selectedNodeIds = [];
      }
      emit('select');
    },
    selectComments(ids: readonly string[], opts?: { keepNodes?: boolean }): void {
      const existing = new Set<string>();
      for (const c of data.categories) {
        for (const cm of c.comments) existing.add(cm.id);
      }
      selectedCommentIds = Array.from(new Set(ids)).filter((id) => existing.has(id));
      selectedCommentId = selectedCommentIds[0] ?? null;
      if (!opts?.keepNodes && selectedCommentIds.length > 0) {
        selectedNodeId = null;
        selectedNodeIds = [];
      }
      emit('select');
    },
    activeCategory,
    totalRootCount,
    load,
    serialize: (): string => JSON.stringify(data, null, 2),
    setActiveCategory,
    addCategory,
    renameCategory,
    deleteCategory,
    addNode,
    setField,
    deleteNode,
    deleteNodes,
    setPositions,
    createComment,
    updateComment,
    dissolveComment,
    dissolveComments,
    deleteCommentWithNodes,
    reparentItems,
    setCommentMembership,
    addAsset,
    importSubtree,
    cloneSubtreeToProject: (rootId: string) => cloneKnowledgeSubtree(data.nodes, data.assets, rootId),
    subscribe(listener: (next: KnowledgeData, reason: KnowledgeChangeReason) => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export type KnowledgeStore = ReturnType<typeof createKnowledgeStore>;
