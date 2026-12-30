import { produce, type Draft } from 'immer';
import type { Asset, FreeformComment, FreeformPos, TimelineNode } from '../model/types.ts';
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
              .map((l) => ({
                type: (l.type === 'web' || l.type === 'node' || l.type === 'axis' || l.type === 'file' ? l.type : 'web') as 'web' | 'node' | 'axis' | 'file',
                target: typeof l.target === 'string' ? l.target : '',
                label: typeof l.label === 'string' ? l.label : '',
              }))
              .filter((l) => l.target)
          : [],
        children: Array.isArray(n.children)
          ? n.children.filter((cid): cid is string => typeof cid === 'string' && Boolean(cid))
          : [],
      });
    }
  }

  // 清洗 children 引用
  for (const id of Object.keys(nodes)) {
    const n = nodes[id]!;
    n.children = n.children.filter((cid) => cid !== id && hasOwn(nodes, cid));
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
  if (Array.isArray(obj.categories)) {
    const seenCat = new Set<string>();
    for (const rc of obj.categories) {
      if (!rc || typeof rc !== 'object' || Array.isArray(rc)) continue;
      const c = rc as Record<string, unknown>;
      const cid = typeof c.id === 'string' && c.id.trim() ? c.id.trim() : uid('kc');
      if (seenCat.has(cid)) continue;
      seenCat.add(cid);
      const rootIds = Array.isArray(c.rootIds)
        ? c.rootIds.filter((rid): rid is string => typeof rid === 'string' && hasOwn(nodes, rid))
        : [];
      const positions: Record<string, FreeformPos> = {};
      if (c.positions && typeof c.positions === 'object' && !Array.isArray(c.positions)) {
        const rp = c.positions as Record<string, unknown>;
        for (const rid of rootIds) {
          const p = rp[rid];
          if (
            p &&
            typeof p === 'object' &&
            typeof (p as Record<string, unknown>).x === 'number' &&
            typeof (p as Record<string, unknown>).y === 'number'
          ) {
            setOwn(positions, rid, {
              x: Math.max(0, Math.round((p as { x: number }).x)),
              y: Math.max(0, Math.round((p as { y: number }).y)),
            });
          }
        }
      }
      const comments: FreeformComment[] = [];
      if (Array.isArray(c.comments)) {
        const rootSet = new Set(rootIds);
        const claimed = new Set<string>();
        const seenCm = new Set<string>();
        for (const rcm of c.comments) {
          if (!rcm || typeof rcm !== 'object' || Array.isArray(rcm)) continue;
          const rec = rcm as Record<string, unknown>;
          let cmId = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : uid('cm');
          if (seenCm.has(cmId)) cmId = uid('cm');
          const memberIds = Array.isArray(rec.nodeIds)
            ? rec.nodeIds.filter((nid): nid is string => {
                if (typeof nid !== 'string' || !rootSet.has(nid) || claimed.has(nid)) return false;
                claimed.add(nid);
                return true;
              })
            : [];
          if (memberIds.length === 0) continue;
          seenCm.add(cmId);
          comments.push({
            id: cmId,
            title: typeof rec.title === 'string' ? rec.title : '备注',
            color: typeof rec.color === 'string' ? rec.color : '',
            nodeIds: memberIds,
          });
        }
      }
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
    return createEmptyKnowledgeData();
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

/** 跨项目灵感 / 资料库内存状态机（含分类 CRUD、独立 2D 坐标、多选、蓝图备注组与跨库子树克隆） */
export function createKnowledgeStore(initial?: KnowledgeData) {
  let data: KnowledgeData = initial ? normalizeKnowledgeData(initial) : createEmptyKnowledgeData();
  let selectedNodeId: string | null = null;
  let selectedNodeIds: string[] = [];
  let selectedCommentId: string | null = null;
  const listeners = new Set<(next: KnowledgeData) => void>();

  function emit(): void {
    for (const fn of Array.from(listeners)) {
      fn(data);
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
    if (selectedCommentId) {
      const exists = data.categories.some((c) => c.comments.some((cm) => cm.id === selectedCommentId));
      if (!exists) selectedCommentId = null;
    }
  }

  function mutate(recipe: (draft: Draft<KnowledgeData>) => void): void {
    data = produce(data, (draft) => {
      recipe(draft);
      draft.updatedAt = nowIso();
    });
    sanitizeSelection();
    emit();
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
    emit();
  }

  function setActiveCategory(categoryId: string): boolean {
    if (!data.categories.some((c) => c.id === categoryId)) return false;
    selectedNodeId = null;
    selectedNodeIds = [];
    selectedCommentId = null;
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
    });
    return true;
  }

  function addNode(categoryId?: string, pos?: FreeformPos): string {
    const targetCatId = categoryId || activeCategory().id;
    const id = uid('kn');
    mutate((draft) => {
      const cat = draft.categories.find((c) => c.id === targetCatId) ?? draft.categories[0]!;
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
        for (let i = cat.comments.length - 1; i >= 0; i--) {
          const cm = cat.comments[i]!;
          cm.nodeIds = cm.nodeIds.filter((rid) => !dead.has(rid));
          if (cm.nodeIds.length === 0) cat.comments.splice(i, 1);
        }
      }
      for (const id of Object.keys(draft.nodes)) {
        const n = draft.nodes[id]!;
        n.children = n.children.filter((cid) => !dead.has(cid));
      }
      for (const id of dead) delete draft.nodes[id];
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
    color = ''
  ): string | null {
    const targetCatId = categoryId || activeCategory().id;
    const catSnap = data.categories.find((c) => c.id === targetCatId);
    if (!catSnap) return null;
    const allowed = new Set(catSnap.rootIds);
    const validIds = Array.from(new Set(nodeIds)).filter((id) => allowed.has(id));
    if (validIds.length === 0) return null;

    const commentId = uid('cm');
    const movingSet = new Set(validIds);
    mutate((draft) => {
      const cat = draft.categories.find((c) => c.id === targetCatId);
      if (!cat) return;
      for (let i = cat.comments.length - 1; i >= 0; i--) {
        const cm = cat.comments[i]!;
        cm.nodeIds = cm.nodeIds.filter((id) => !movingSet.has(id));
        if (cm.nodeIds.length === 0) cat.comments.splice(i, 1);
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
      });
    });
    selectedCommentId = commentId;
    selectedNodeId = null;
    selectedNodeIds = [];
    emit();
    return commentId;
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

  function dissolveComment(categoryId: string, commentId: string): boolean {
    const cat = data.categories.find((c) => c.id === categoryId);
    if (!cat || !cat.comments.some((cm) => cm.id === commentId)) return false;
    mutate((draft) => {
      const c = draft.categories.find((x) => x.id === categoryId);
      if (!c) return;
      c.comments = c.comments.filter((cm) => cm.id !== commentId);
    });
    return true;
  }

  function deleteCommentWithNodes(categoryId: string, commentId: string): number {
    const cat = data.categories.find((c) => c.id === categoryId);
    const cm = cat?.comments.find((x) => x.id === commentId);
    if (!cm) return 0;
    const memberIds = [...cm.nodeIds];
    const removed = deleteNodes(memberIds);
    dissolveComment(categoryId, commentId);
    return removed;
  }

  function setCommentMembership(
    categoryId: string,
    nodeIds: readonly string[],
    targetCommentId: string | null
  ): boolean {
    const catSnap = data.categories.find((c) => c.id === categoryId);
    if (!catSnap) return false;
    const allowed = new Set(catSnap.rootIds);
    const validIds = Array.from(new Set(nodeIds)).filter((id) => allowed.has(id));
    if (validIds.length === 0) return false;
    if (targetCommentId && !catSnap.comments.some((c) => c.id === targetCommentId)) return false;
    const movingSet = new Set(validIds);
    mutate((draft) => {
      const c = draft.categories.find((x) => x.id === categoryId);
      if (!c) return;
      const targetCm = targetCommentId ? c.comments.find((x) => x.id === targetCommentId) : null;
      for (let i = c.comments.length - 1; i >= 0; i--) {
        const cm = c.comments[i]!;
        if (targetCm && cm.id === targetCm.id) continue;
        cm.nodeIds = cm.nodeIds.filter((id) => !movingSet.has(id));
        if (cm.nodeIds.length === 0) c.comments.splice(i, 1);
      }
      if (targetCm) {
        for (const id of validIds) {
          if (!targetCm.nodeIds.includes(id)) targetCm.nodeIds.push(id);
        }
      }
    });
    return true;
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
    pos?: FreeformPos
  ): { rootId: string; assetIdMap: Record<string, string> } | null {
    if (!hasOwn(sourceNodes, rootId)) return null;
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
            newAid = uid('ka');
            setOwn(assetIdMap, m.asset, newAid);
            setOwn(draft.assets, newAid, {
              ...orig,
              mode: orig.mode === 'embed' ? 'embed' : 'path',
              file: orig.mode === 'embed' ? `assets/${newAid}.${ext(orig.name) || 'bin'}` : '',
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
          links: src.links.filter((l) => l.type !== 'node' && l.type !== 'axis').map((l) => ({ ...l })),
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
    select(nodeId: string | null, opts?: { additive?: boolean; range?: boolean }): void {
      selectedCommentId = null;
      if (!nodeId || !hasOwn(data.nodes, nodeId)) {
        selectedNodeId = null;
        selectedNodeIds = [];
        emit();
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
      emit();
    },
    selectNodes(ids: readonly string[], primaryId?: string | null): void {
      selectedCommentId = null;
      const valid = Array.from(new Set(ids)).filter((id) => hasOwn(data.nodes, id));
      selectedNodeIds = valid;
      selectedNodeId =
        primaryId && valid.includes(primaryId) ? primaryId : (valid[0] ?? null);
      emit();
    },
    selectComment(commentId: string | null): void {
      if (!commentId) {
        selectedCommentId = null;
        emit();
        return;
      }
      const exists = data.categories.some((c) => c.comments.some((cm) => cm.id === commentId));
      selectedCommentId = exists ? commentId : null;
      if (selectedCommentId) {
        selectedNodeId = null;
        selectedNodeIds = [];
      }
      emit();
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
    deleteCommentWithNodes,
    setCommentMembership,
    addAsset,
    importSubtree,
    cloneSubtreeToProject: (rootId: string) => cloneKnowledgeSubtree(data.nodes, data.assets, rootId),
    subscribe(listener: (next: KnowledgeData) => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export type KnowledgeStore = ReturnType<typeof createKnowledgeStore>;
