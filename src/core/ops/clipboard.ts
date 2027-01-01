import { GLOBAL_UNFILED_ID } from '../constants.ts';
import { ext, hasOwn, setOwn } from '../utils/format.ts';
import { uid } from '../utils/id.ts';
import {
  buildDocOrderMap,
  containerList,
  findAxis,
  findNode,
  findPage,
  locateNode,
  subtreeIds,
  topmost,
} from '../model/tree.ts';
import type {
  Asset,
  ClipboardData,
  FreeformPos,
  ProjectContent,
  TimelineNode,
} from '../model/types.ts';
import { linkIsValid } from './links-assets.ts';

function cloneNode(node: TimelineNode): TimelineNode {
  return {
    id: node.id,
    title: node.title,
    body: node.body,
    time: node.time,
    color: node.color,
    media: node.media.map((m) => ({ asset: m.asset, caption: m.caption })),
    links: node.links.map((l) => ({ type: l.type, target: l.target, label: l.label })),
    children: [...node.children],
  };
}

function cloneAsset(asset: Asset): Asset {
  return {
    name: asset.name,
    mime: asset.mime,
    mode: asset.mode,
    path: asset.path,
    file: asset.file,
  };
}

function sameAssetMeta(a: Asset, b: Asset): boolean {
  return (
    a.name === b.name &&
    a.mime === b.mime &&
    a.mode === b.mode &&
    a.path === b.path &&
    a.file === b.file
  );
}

export function extractClipboardData(
  content: ProjectContent,
  ids: readonly string[],
  opts?: { sourceSessionId?: string; getAssetBytes?: (id: string) => Uint8Array | null }
): ClipboardData | null {
  const tops = topmost(content, ids);
  if (tops.length === 0) return null;

  const orderMap = buildDocOrderMap(content);
  const roots = [...tops].sort(
    (a, b) =>
      (orderMap.get(a) ?? Number.MAX_SAFE_INTEGER) -
      (orderMap.get(b) ?? Number.MAX_SAFE_INTEGER)
  );

  const nodes: Record<string, TimelineNode> = {};
  const assets: Record<string, Asset> = {};
  const assetBytes: Record<string, Uint8Array> = {};

  for (const rootId of roots) {
    for (const id of subtreeIds(content, rootId)) {
      const node = findNode(content, id);
      if (!node) continue;
      setOwn(nodes, id, cloneNode(node));
      for (const m of node.media) {
        if (hasOwn(content.assets, m.asset) && !hasOwn(assets, m.asset)) {
          setOwn(assets, m.asset, cloneAsset(content.assets[m.asset]!));
          const rawBytes = opts?.getAssetBytes?.(m.asset);
          if (rawBytes) {
            setOwn(assetBytes, m.asset, new Uint8Array(rawBytes));
          }
        }
      }
    }
  }

  return {
    roots,
    nodes,
    assets,
    ...(opts?.sourceSessionId ? { sourceSessionId: opts.sourceSessionId } : {}),
    ...(Object.keys(assetBytes).length > 0 ? { assetBytes } : {}),
  };
}

export interface PasteTarget {
  nodeId?: string | null;
  axisId?: string | null;
  pageId?: string | null;
  containerId?: string | null;
  dropPos?: FreeformPos | null;
  asChild?: boolean;
}

export interface PasteResult {
  roots: string[];
  missingAssets: string[];
  targetParentNodeId: string | null;
  restoredAssetBytes?: Record<string, Uint8Array>;
}

/**
 * 将剪贴板数据克隆出一组全新 ID 的节点与补全素材（纯计算，之后写入 draft）。
 */
export function instantiateClipboard(
  content: Pick<ProjectContent, 'pages' | 'nodes' | 'assets'>,
  clip: ClipboardData,
  opts?: { currentSessionId?: string }
): {
  newRoots: string[];
  newNodes: Record<string, TimelineNode>;
  restoredAssets: Record<string, Asset>;
  restoredAssetBytes: Record<string, Uint8Array>;
} {
  const isCrossProject = Boolean(
    clip.sourceSessionId &&
      opts?.currentSessionId &&
      clip.sourceSessionId !== opts.currentSessionId
  );

  const assetIdMap = new Map<string, string>();
  const restoredAssets: Record<string, Asset> = {};
  const restoredAssetBytes: Record<string, Uint8Array> = {};

  for (const oldAid of Object.keys(clip.assets)) {
    if (!hasOwn(clip.assets, oldAid)) continue;
    const srcAsset = clip.assets[oldAid]!;
    const targetExisting = hasOwn(content.assets, oldAid) ? content.assets[oldAid] : undefined;
    if (!isCrossProject && targetExisting && sameAssetMeta(targetExisting, srcAsset)) {
      assetIdMap.set(oldAid, oldAid);
      continue;
    }
    const mustRemapId = Boolean(targetExisting);
    const newAid = mustRemapId ? uid('as') : oldAid;
    const nextAsset = cloneAsset(srcAsset);
    if (mustRemapId && nextAsset.mode === 'embed') {
      nextAsset.file = `assets/${newAid}.${ext(nextAsset.name) || 'bin'}`;
    }
    assetIdMap.set(oldAid, newAid);
    setOwn(restoredAssets, newAid, nextAsset);
    if (clip.assetBytes && hasOwn(clip.assetBytes, oldAid)) {
      setOwn(restoredAssetBytes, newAid, new Uint8Array(clip.assetBytes[oldAid]!));
    }
  }

  const idMap = new Map<string, string>();
  for (const oldId of Object.keys(clip.nodes)) {
    idMap.set(oldId, uid('nd'));
  }

  const newNodes: Record<string, TimelineNode> = {};
  for (const oldId of Object.keys(clip.nodes)) {
    const src = clip.nodes[oldId]!;
    const newId = idMap.get(oldId)!;
    const mappedChildren = src.children
      .map((cid) => idMap.get(cid))
      .filter((cid): cid is string => Boolean(cid));

    const mappedLinks = src.links.map((l) => {
      if (l.type === 'node' && idMap.has(l.target)) {
        return { type: l.type, target: idMap.get(l.target)!, label: l.label };
      }
      return { type: l.type, target: l.target, label: l.label };
    });

    setOwn(newNodes, newId, {
      id: newId,
      title: src.title,
      body: src.body,
      time: src.time,
      color: src.color,
      media: src.media.map((m) => ({
        asset: assetIdMap.get(m.asset) ?? m.asset,
        caption: m.caption,
      })),
      links: mappedLinks,
      children: mappedChildren,
    });
  }

  const newRoots = clip.roots
    .map((rid) => idMap.get(rid))
    .filter((rid): rid is string => Boolean(rid));

  return { newRoots, newNodes, restoredAssets, restoredAssetBytes };
}

export function applyPasteToDraft(
  draft: ProjectContent,
  activePageId: string,
  clip: ClipboardData,
  target: PasteTarget,
  opts?: { currentSessionId?: string }
): PasteResult | null {
  if (!clip.roots.length) return null;

  // 先确定目标列表与插入下标
  let list: string[] | null = null;
  let insertAt = 0;
  let targetParentNodeId: string | null = null;

  if (target.containerId) {
    const cList = containerList(draft, target.containerId);
    if (cList) {
      list = cList;
      insertAt = list.length;
      if (hasOwn(draft.nodes, target.containerId)) {
        targetParentNodeId = target.containerId;
      }
    }
  } else if (target.nodeId && hasOwn(draft.nodes, target.nodeId)) {
    if (target.asChild) {
      const parent = draft.nodes[target.nodeId]!;
      list = parent.children;
      insertAt = list.length;
      targetParentNodeId = parent.id;
    } else {
      const loc = locateNode(draft, target.nodeId);
      if (loc) {
        list = loc.list;
        insertAt = loc.index + 1;
        targetParentNodeId = loc.parentId;
      }
    }
  } else if (target.axisId) {
    const found = findAxis(draft, target.axisId);
    if (found) {
      list = found.axis.nodes;
      insertAt = list.length;
    }
  } else {
    const page = findPage(draft, target.pageId || activePageId) ?? draft.pages[0] ?? null;
    const firstAxis = page?.axes[0];
    if (firstAxis) {
      list = firstAxis.nodes;
      insertAt = list.length;
    }
  }

  if (!list) return null;

  const { newRoots, newNodes, restoredAssets, restoredAssetBytes } = instantiateClipboard(
    draft,
    clip,
    opts
  );
  if (newRoots.length === 0) return null;

  const missingAssets = Object.keys(restoredAssets);
  for (const aid of missingAssets) {
    setOwn(draft.assets, aid, restoredAssets[aid]!);
  }
  for (const nid of Object.keys(newNodes)) {
    setOwn(draft.nodes, nid, newNodes[nid]!);
  }

  // 所有新节点入表后校验外部链接有效性（内部链接已在 instantiateClipboard 中重映射）
  for (const nid of Object.keys(newNodes)) {
    const node = draft.nodes[nid]!;
    node.links = node.links.filter((l) => linkIsValid(draft, l, nid));
  }

  list.splice(insertAt, 0, ...newRoots);

  if (target.containerId && target.dropPos) {
    if (target.containerId === GLOBAL_UNFILED_ID) {
      if (!draft.globalUnfiledPos) draft.globalUnfiledPos = {};
      newRoots.forEach((id, idx) => {
        setOwn(draft.globalUnfiledPos!, id, {
          x: Math.max(16, Math.round(target.dropPos!.x + idx * 24)),
          y: Math.max(16, Math.round(target.dropPos!.y + idx * 24)),
        });
      });
    } else if (target.containerId.startsWith('unfiled:')) {
      const pageId = target.containerId.slice('unfiled:'.length);
      const page = findPage(draft, pageId);
      if (page) {
        if (!page.unfiledPos) page.unfiledPos = {};
        newRoots.forEach((id, idx) => {
          setOwn(page.unfiledPos!, id, {
            x: Math.max(16, Math.round(target.dropPos!.x + idx * 24)),
            y: Math.max(16, Math.round(target.dropPos!.y + idx * 24)),
          });
        });
      }
    }
  }

  return {
    roots: newRoots,
    missingAssets,
    targetParentNodeId,
    ...(Object.keys(restoredAssetBytes).length > 0 ? { restoredAssetBytes } : {}),
  };
}

/** 原地复制：绝不读写剪贴板，多选 n 个节点严格生成 n 棵紧跟原节点之后的副本子树 */
export function applyDuplicateDraft(
  draft: ProjectContent,
  ids: readonly string[]
): string[] {
  const tops = topmost(draft, ids);
  if (tops.length === 0) return [];

  const orderMap = buildDocOrderMap(draft);
  const sortedTops = [...tops].sort(
    (a, b) =>
      (orderMap.get(a) ?? Number.MAX_SAFE_INTEGER) -
      (orderMap.get(b) ?? Number.MAX_SAFE_INTEGER)
  );

  // 为整批被复制子树一次性建立 ID 映射，使得跨两棵被同时原地复制子树的链接也能指向新副本
  const clip = extractClipboardData(draft, sortedTops);
  if (!clip) return [];
  const { newRoots, newNodes } = instantiateClipboard(draft, clip);
  if (newRoots.length !== sortedTops.length) return [];

  for (const nid of Object.keys(newNodes)) {
    setOwn(draft.nodes, nid, newNodes[nid]!);
  }
  for (const nid of Object.keys(newNodes)) {
    const node = draft.nodes[nid]!;
    node.links = node.links.filter((l) => linkIsValid(draft, l, nid));
  }

  // 按每个原顶层节点当前位置（从后往前或实时 locateNode）紧跟插入在各自后面
  for (let i = 0; i < sortedTops.length; i++) {
    const origId = sortedTops[i]!;
    const copyId = newRoots[i]!;
    const loc = locateNode(draft, origId);
    if (loc) {
      loc.list.splice(loc.index + 1, 0, copyId);
    }
  }

  return newRoots;
}
