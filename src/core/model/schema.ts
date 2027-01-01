import * as v from 'valibot';
import { FORMAT, LINK_TYPES, VERSION, type LinkType } from '../constants.ts';
import { sanitizeWebTarget } from '../markdown/escape.ts';
import { connectorStyle, nodeThemeId, viewOrientation } from '../utils/color.ts';
import { cnNum, ext, guessMime, hasOwn, setOwn } from '../utils/format.ts';
import { uid } from '../utils/id.ts';
import { emptyProject, findAxis } from './tree.ts';
import type {
  Asset,
  Axis,
  FreeformComment,
  FreeformPos,
  LinkRef,
  MediaRef,
  Page,
  Project,
  TimelineNode,
  ViewState,
} from './types.ts';

const PlainObjectSchema = v.custom<Record<string, unknown>>(
  (input) => typeof input === 'object' && input !== null && !Array.isArray(input),
  '项目文件内容为空或不是有效的 JSON'
);

const HeaderSchema = v.object({
  format: v.literal(FORMAT),
  version: v.number(),
});

export interface NormalizeResult {
  project: Project;
  warnings: string[];
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function asString(val: unknown, fallback = ''): string {
  if (val === null || val === undefined) return fallback;
  return typeof val === 'string' ? val : String(val);
}

/**
 * 清洗并规范化自由画板 / 资料库备注组森林（显式栈，零递归）：
 * - 保证每个备注组 ID 唯一且不以保留前缀 `unfiled:` 开头；
 * - 保证每个节点至多直接属于一个备注组；
 * - 保证 `childCommentIds` 指向已存在的备注组、无自环/环路且每个子组至多一个父组（严格森林）；
 * - 按显式栈后序自底向上裁剪空备注组（仅保留含至少 1 个直属节点或存活子组的备注组）。
 */
export function sanitizeCommentsForest(
  rawComments: readonly unknown[] | undefined,
  validNodeSet: ReadonlySet<string>
): FreeformComment[] {
  if (!Array.isArray(rawComments) || rawComments.length === 0) return [];

  interface DraftComment {
    id: string;
    title: string;
    color: string;
    nodeIds: string[];
    rawChildren: string[];
    childCommentIds: string[];
  }

  const seenIds = new Set<string>();
  const claimedNodes = new Set<string>();
  const list: DraftComment[] = [];
  const byId = new Map<string, DraftComment>();

  for (const rc of rawComments) {
    if (!isPlainObject(rc)) continue;
    let cid = asString(rc.id, '').trim();
    if (!cid || cid.startsWith('unfiled:') || seenIds.has(cid)) {
      cid = uid('cm');
      while (seenIds.has(cid)) cid = uid('cm');
    }
    seenIds.add(cid);

    const memberIds: string[] = [];
    if (Array.isArray(rc.nodeIds)) {
      for (const nid of rc.nodeIds) {
        if (typeof nid === 'string' && validNodeSet.has(nid) && !claimedNodes.has(nid)) {
          claimedNodes.add(nid);
          memberIds.push(nid);
        }
      }
    }

    const rawChildren: string[] = [];
    if (Array.isArray(rc.childCommentIds)) {
      const seenChild = new Set<string>();
      for (const ch of rc.childCommentIds) {
        if (typeof ch === 'string' && ch.length > 0 && !seenChild.has(ch)) {
          seenChild.add(ch);
          rawChildren.push(ch);
        }
      }
    }

    const entry: DraftComment = {
      id: cid,
      title: asString(rc.title, '备注'),
      color: asString(rc.color, ''),
      nodeIds: memberIds,
      rawChildren,
      childCommentIds: [],
    };
    list.push(entry);
    byId.set(cid, entry);
  }

  const parentOf = new Map<string, string>();
  const maxSteps = list.length + 1;
  for (const cm of list) {
    for (const childId of cm.rawChildren) {
      if (childId === cm.id || !byId.has(childId) || parentOf.has(childId)) continue;
      let cur: string | undefined = cm.id;
      let steps = 0;
      let createsCycle = false;
      while (cur && steps < maxSteps) {
        if (cur === childId) {
          createsCycle = true;
          break;
        }
        cur = parentOf.get(cur);
        steps++;
      }
      if (createsCycle) continue;
      parentOf.set(childId, cm.id);
      cm.childCommentIds.push(childId);
    }
  }

  const postOrder: string[] = [];
  const visited = new Set<string>();
  const roots = list.filter((cm) => !parentOf.has(cm.id)).map((cm) => cm.id);
  const stack: Array<{ id: string; expanded: boolean }> = [];
  for (let i = roots.length - 1; i >= 0; i--) {
    stack.push({ id: roots[i]!, expanded: false });
  }
  while (stack.length > 0) {
    const top = stack.pop()!;
    if (top.expanded) {
      postOrder.push(top.id);
      continue;
    }
    if (visited.has(top.id)) continue;
    visited.add(top.id);
    stack.push({ id: top.id, expanded: true });
    const entry = byId.get(top.id);
    if (entry) {
      for (let i = entry.childCommentIds.length - 1; i >= 0; i--) {
        const cid = entry.childCommentIds[i]!;
        if (!visited.has(cid)) stack.push({ id: cid, expanded: false });
      }
    }
  }
  for (const cm of list) {
    if (!visited.has(cm.id)) postOrder.push(cm.id);
  }

  const surviving = new Set<string>();
  for (const id of postOrder) {
    const cm = byId.get(id);
    if (!cm) continue;
    cm.childCommentIds = cm.childCommentIds.filter((cid) => surviving.has(cid));
    if (cm.nodeIds.length > 0 || cm.childCommentIds.length > 0) {
      surviving.add(id);
    }
  }

  const out: FreeformComment[] = [];
  for (const cm of list) {
    if (!surviving.has(cm.id)) continue;
    if (cm.childCommentIds.length > 0) {
      out.push({
        id: cm.id,
        title: cm.title,
        color: cm.color,
        nodeIds: cm.nodeIds,
        childCommentIds: cm.childCommentIds,
      });
    } else {
      out.push({
        id: cm.id,
        title: cm.title,
        color: cm.color,
        nodeIds: cm.nodeIds,
      });
    }
  }
  return out;
}

/**
 * 校验并规范化 v4 项目 JSON。
 * 保证任何非法或畸形输入只抛出带中文说明的 Error，绝不抛出原生 TypeError/RangeError，
 * 且绝不污染 Object.prototype，深层树一律使用显式栈遍历。
 */
export function normalizeProject(rawInput: unknown): NormalizeResult {
  const objCheck = v.safeParse(PlainObjectSchema, rawInput);
  if (!objCheck.success) {
    throw new Error('项目文件内容为空或不是有效的 JSON');
  }
  const raw = objCheck.output;

  if (raw.format !== FORMAT) {
    throw new Error(
      `这不是时间轴编辑工具的项目文件（format 字段为 ${JSON.stringify(raw.format)}）`
    );
  }

  const rawVer = raw.version;
  const numVer =
    typeof rawVer === 'number'
      ? rawVer
      : typeof rawVer === 'string' && rawVer.trim() !== ''
        ? Number(rawVer)
        : Number.NaN;

  if (!Number.isFinite(numVer) || !Number.isInteger(numVer) || numVer < 1) {
    throw new Error('项目文件缺少有效的版本号');
  }
  if (numVer < VERSION) {
    throw new Error(
      `该项目为旧版格式（文件版本 ${numVer}），当前程序仅支持文件格式版本 ${VERSION}`
    );
  }
  if (numVer > VERSION) {
    throw new Error(
      `该项目由更新版本的工具创建（文件版本 ${numVer}，当前程序支持到 ${VERSION}），请升级工具后再打开`
    );
  }

  // 使用 HeaderSchema 做一次形式校验确认
  v.parse(HeaderSchema, { format: raw.format, version: numVer });

  const warnings: string[] = [];
  const now = new Date().toISOString();

  // 1. Meta
  const rawMeta = isPlainObject(raw.meta) ? raw.meta : {};
  const createdAt = asString(rawMeta.createdAt, now) || now;
  const updatedAt = asString(rawMeta.updatedAt, createdAt) || createdAt;
  const meta = {
    title: asString(rawMeta.title, '未命名项目') || '未命名项目',
    createdAt,
    updatedAt,
  };

  // 2. Assets
  const assets: Record<string, Asset> = {};
  const usedAssetFiles = new Set<string>();
  const isUnsafeAssetFile = (file: string): boolean => {
    if (!file || /[\x00-\x1f]/.test(file) || file.includes('\\')) return true;
    if (file.startsWith('/') || /^[a-zA-Z]:/.test(file)) return true;
    return file.split('/').includes('..');
  };
  if (isPlainObject(raw.assets)) {
    for (const id of Object.keys(raw.assets)) {
      if (!id) continue;
      if (id === '__proto__') {
        throw new Error('非法的素材标识符：__proto__');
      }
      const item = raw.assets[id];
      if (!isPlainObject(item)) continue;
      const name = asString(item.name, id) || id;
      const mime = (typeof item.mime === 'string' && item.mime) || guessMime(name);
      const mode = item.mode === 'path' ? 'path' : 'embed';
      const path = asString(item.path, '');
      const rawFile = typeof item.file === 'string' ? item.file : '';
      let file = '';
      if (mode === 'embed') {
        const unsafe = isUnsafeAssetFile(rawFile);
        const dup = !unsafe && usedAssetFiles.has(rawFile.toLowerCase());
        if (!rawFile || unsafe || dup) {
          const safeBase = id.replace(/[^a-zA-Z0-9_-]/g, '_') || 'asset';
          const fileExt = (ext(name) || 'bin').replace(/[^a-zA-Z0-9]/g, '') || 'bin';
          let candidate = `assets/${safeBase}.${fileExt}`;
          let seq = 2;
          while (usedAssetFiles.has(candidate.toLowerCase())) {
            candidate = `assets/${safeBase}-${seq}.${fileExt}`;
            seq++;
          }
          file = candidate;
          if (rawFile) {
            warnings.push(`素材「${name}」的包内路径无效或重复，已自动修正为「${file}」`);
          }
        } else {
          file = rawFile;
        }
        usedAssetFiles.add(file.toLowerCase());
      }
      setOwn(assets, id, { name, mime, mode, path, file });
    }
  }

  // 3. Nodes (first pass: validate object & normalize fields except link target existence)
  const nodes: Record<string, TimelineNode> = {};
  const legacyCollapsed: Record<string, boolean> = {};
  const allEntityIds = new Set<string>();

  if (raw.nodes !== undefined && raw.nodes !== null) {
    if (!isPlainObject(raw.nodes)) {
      throw new Error('项目节点表（nodes）的数据无效');
    }
    for (const id of Object.keys(raw.nodes)) {
      if (!id) continue;
      if (id.startsWith('unfiled:')) {
        throw new Error('实体 ID 不能使用保留前缀 unfiled:');
      }
      const item = raw.nodes[id];
      if (!isPlainObject(item)) {
        throw new Error(`节点「${id}」的数据无效`);
      }
      allEntityIds.add(id);

      const media: MediaRef[] = [];
      if (Array.isArray(item.media)) {
        for (const m of item.media) {
          if (!isPlainObject(m)) continue;
          const assetId = asString(m.asset, '');
          if (!assetId || !hasOwn(assets, assetId)) continue;
          media.push({
            asset: assetId,
            caption: asString(m.caption, ''),
          });
        }
      }

      const rawLinks: LinkRef[] = [];
      if (Array.isArray(item.links)) {
        for (const l of item.links) {
          if (!isPlainObject(l)) continue;
          const lType = asString(l.type, '') as LinkType;
          if (!(LINK_TYPES as readonly string[]).includes(lType)) continue;
          const target = asString(l.target, '');
          if (!target) continue;
          rawLinks.push({
            type: lType,
            target,
            label: asString(l.label, ''),
          });
        }
      }

      const children: string[] = [];
      if (Array.isArray(item.children)) {
        for (const c of item.children) {
          if (typeof c === 'string' && c.length > 0) {
            children.push(c);
          }
        }
      }

      if (item.collapsed === true) {
        setOwn(legacyCollapsed, id, true);
      }

      setOwn(nodes, id, {
        id,
        title: asString(item.title, ''),
        body: asString(item.body, ''),
        time: asString(item.time, ''),
        color: asString(item.color, ''),
        media,
        links: rawLinks,
        children,
      });
    }
  }

  // 4. Pages & Axes (check duplicate Page IDs and duplicate Axis IDs globally)
  const pages: Page[] = [];
  const seenPages = new Set<string>();
  const seenAxes = new Set<string>();

  if (Array.isArray(raw.pages)) {
    for (let pi = 0; pi < raw.pages.length; pi++) {
      const rp = raw.pages[pi];
      if (!isPlainObject(rp)) continue;
      let pageId = asString(rp.id, '');
      if (!pageId) {
        pageId = uid('pg');
        while (allEntityIds.has(pageId)) pageId = uid('pg');
      }
      if (pageId.startsWith('unfiled:')) {
        throw new Error('实体 ID 不能使用保留前缀 unfiled:');
      }
      if (seenPages.has(pageId)) {
        throw new Error(`页面 ID 重复：${pageId}`);
      }
      if (allEntityIds.has(pageId)) {
        throw new Error(`项目结构已损坏：存在跨类型重复的 ID「${pageId}」`);
      }
      seenPages.add(pageId);
      allEntityIds.add(pageId);

      const pageTitle = asString(rp.title, '') || `页面${cnNum(pages.length + 1)}`;
      const axes: Axis[] = [];

      if (Array.isArray(rp.axes)) {
        for (let ai = 0; ai < rp.axes.length; ai++) {
          const ra = rp.axes[ai];
          if (!isPlainObject(ra)) continue;
          let axisId = asString(ra.id, '');
          if (!axisId) {
            axisId = uid('ax');
            while (allEntityIds.has(axisId)) axisId = uid('ax');
          }
          if (axisId.startsWith('unfiled:')) {
            throw new Error('实体 ID 不能使用保留前缀 unfiled:');
          }
          if (seenAxes.has(axisId)) {
            throw new Error(`时间轴 ID 重复：${axisId}`);
          }
          if (allEntityIds.has(axisId)) {
            throw new Error(`项目结构已损坏：存在跨类型重复的 ID「${axisId}」`);
          }
          seenAxes.add(axisId);
          allEntityIds.add(axisId);

          const defaultAxisTitle = axes.length === 0 ? '主时间轴' : `时间轴 ${axes.length + 1}`;
          const axisTitle = asString(ra.title, '') || defaultAxisTitle;
          const axisNodes: string[] = [];
          if (Array.isArray(ra.nodes)) {
            for (const nid of ra.nodes) {
              if (typeof nid === 'string' && hasOwn(nodes, nid)) {
                axisNodes.push(nid);
              }
            }
          }
          axes.push({ id: axisId, title: axisTitle, nodes: axisNodes });
        }
      }

      if (axes.length === 0) {
        let fallbackAxisId = uid('ax');
        while (seenAxes.has(fallbackAxisId) || allEntityIds.has(fallbackAxisId)) {
          fallbackAxisId = uid('ax');
        }
        seenAxes.add(fallbackAxisId);
        allEntityIds.add(fallbackAxisId);
        axes.push({ id: fallbackAxisId, title: '主时间轴', nodes: [] });
      }

      const unfiled: string[] = [];
      if (Array.isArray(rp.unfiled)) {
        for (const nid of rp.unfiled) {
          if (typeof nid === 'string' && hasOwn(nodes, nid)) {
            unfiled.push(nid);
          }
        }
      }

      const unfiledPos: Record<string, FreeformPos> = {};
      if (isPlainObject(rp.unfiledPos)) {
        for (const nid of unfiled) {
          if (!hasOwn(rp.unfiledPos, nid)) continue;
          const pos = rp.unfiledPos[nid];
          if (isPlainObject(pos) && typeof pos.x === 'number' && Number.isFinite(pos.x) && typeof pos.y === 'number' && Number.isFinite(pos.y)) {
            setOwn(unfiledPos, nid, { x: Math.max(0, Math.round(pos.x)), y: Math.max(0, Math.round(pos.y)) });
          }
        }
      }

      const unfiledComments = sanitizeCommentsForest(
        Array.isArray(rp.unfiledComments) ? rp.unfiledComments : [],
        new Set(unfiled)
      );

      pages.push({ id: pageId, title: pageTitle, axes, unfiled, unfiledPos, unfiledComments });
    }
  }

  const globalUnfiled: string[] = [];
  if (Array.isArray(raw.globalUnfiled)) {
    for (const nid of raw.globalUnfiled) {
      if (typeof nid === 'string' && hasOwn(nodes, nid)) {
        globalUnfiled.push(nid);
      }
    }
  }
  const globalUnfiledPos: Record<string, FreeformPos> = {};
  if (isPlainObject(raw.globalUnfiledPos)) {
    for (const nid of globalUnfiled) {
      if (!hasOwn(raw.globalUnfiledPos, nid)) continue;
      const pos = raw.globalUnfiledPos[nid];
      if (isPlainObject(pos) && typeof pos.x === 'number' && Number.isFinite(pos.x) && typeof pos.y === 'number' && Number.isFinite(pos.y)) {
        setOwn(globalUnfiledPos, nid, { x: Math.max(0, Math.round(pos.x)), y: Math.max(0, Math.round(pos.y)) });
      }
    }
  }

  const globalUnfiledComments = sanitizeCommentsForest(
    Array.isArray(raw.globalUnfiledComments) ? raw.globalUnfiledComments : [],
    new Set(globalUnfiled)
  );

  if (pages.length === 0) {
    const fallback = emptyProject(now);
    pages.push(...fallback.pages);
    warnings.push('项目里没有任何页面，已自动补一个空页面');
  }

  // 5. Explicit-stack tree validation (missing children, duplicate references, cycles)
  const visited = new Set<string>();

  const traverseRoots = (roots: readonly string[]): void => {
    const stack: string[] = [];
    for (let i = roots.length - 1; i >= 0; i--) {
      const r = roots[i];
      if (r !== undefined) stack.push(r);
    }
    while (stack.length > 0) {
      const id = stack.pop()!;
      if (!hasOwn(nodes, id)) {
        throw new Error(`节点结构已损坏：找不到节点「${id}」`);
      }
      if (visited.has(id)) {
        throw new Error(`节点结构已损坏：节点「${id}」被重复引用或形成了环`);
      }
      visited.add(id);
      const node = nodes[id]!;
      for (let i = node.children.length - 1; i >= 0; i--) {
        const cid = node.children[i]!;
        if (!hasOwn(nodes, cid)) {
          throw new Error(`节点结构已损坏：找不到节点「${cid}」`);
        }
        stack.push(cid);
      }
    }
  };

  for (const page of pages) {
    for (const axis of page.axes) {
      traverseRoots(axis.nodes);
    }
    traverseRoots(page.unfiled);
  }
  traverseRoots(globalUnfiled);

  // 6. Orphan node recovery (including disconnected subtrees & disconnected cycle detection)
  const allNodeIds = Object.keys(nodes);
  const unvisitedIds = allNodeIds.filter((id) => !visited.has(id));
  if (unvisitedIds.length > 0) {
    const unvisitedSet = new Set(unvisitedIds);
    const hasParentInUnvisited = new Set<string>();
    for (const id of unvisitedIds) {
      const node = nodes[id]!;
      for (const cid of node.children) {
        if (!hasOwn(nodes, cid)) {
          throw new Error(`节点结构已损坏：找不到节点「${cid}」`);
        }
        if (visited.has(cid)) {
          throw new Error(`节点结构已损坏：节点「${cid}」被重复引用或形成了环`);
        }
        if (unvisitedSet.has(cid)) {
          if (hasParentInUnvisited.has(cid)) {
            throw new Error(`节点结构已损坏：节点「${cid}」被重复引用或形成了环`);
          }
          hasParentInUnvisited.add(cid);
        }
      }
    }
    const orphanRoots = unvisitedIds.filter((id) => !hasParentInUnvisited.has(id));
    if (orphanRoots.length === 0) {
      throw new Error(`节点结构已损坏：节点「${unvisitedIds[0]}」被重复引用或形成了环`);
    }
    traverseRoots(orphanRoots);
    // 若仍有未访问孤儿（例如一组孤儿树之外另有一组孤立环）
    if (visited.size < allNodeIds.length) {
      const remaining = allNodeIds.find((id) => !visited.has(id))!;
      throw new Error(`节点结构已损坏：节点「${remaining}」被重复引用或形成了环`);
    }
    const firstPage = pages[0]!;
    firstPage.unfiled.push(...orphanRoots);
    warnings.push(
      `有 ${unvisitedIds.length} 个节点不在任何时间轴上，已放进「${firstPage.title}」的未归类区`
    );
  }

  // 7. Prune dangling or self-referential links with warning
  let droppedLinks = 0;
  const contentRef = { pages, nodes };
  for (const id of allNodeIds) {
    const node = nodes[id]!;
    const kept: LinkRef[] = [];
    for (const link of node.links) {
      if (link.type === 'node') {
        if (link.target === id || !hasOwn(nodes, link.target)) {
          droppedLinks++;
          continue;
        }
      } else if (link.type === 'axis') {
        if (!findAxis(contentRef, link.target)) {
          droppedLinks++;
          continue;
        }
      } else if (link.type === 'web') {
        const cleaned = sanitizeWebTarget(link.target);
        if (!cleaned) {
          droppedLinks++;
          continue;
        }
        kept.push({ ...link, target: cleaned });
        continue;
      }
      kept.push(link);
    }
    node.links = kept;
  }
  if (droppedLinks > 0) {
    warnings.push(`有 ${droppedLinks} 个链接指向不存在的目标，已丢弃`);
  }

  // 8. ViewState normalization
  const rawView = isPlainObject(raw.viewState)
    ? raw.viewState
    : isPlainObject(raw.settings)
      ? raw.settings
      : {};
  const view = viewOrientation(rawView.view);
  const connector = connectorStyle(rawView.connector);
  const theme = nodeThemeId(rawView.theme);
  const rawActivePage = asString(rawView.activePage, '');
  const activePage = pages.some((p) => p.id === rawActivePage)
    ? rawActivePage
    : pages[0]!.id;

  const collapsed: Record<string, boolean> = { ...legacyCollapsed };
  if (isPlainObject(rawView.collapsed)) {
    for (const id of Object.keys(rawView.collapsed)) {
      if (rawView.collapsed[id] === true && hasOwn(nodes, id) && nodes[id]!.children.length > 0) {
        setOwn(collapsed, id, true);
      }
    }
  }
  // 清理无子节点的折叠标记
  for (const id of Object.keys(collapsed)) {
    if (!hasOwn(nodes, id) || nodes[id]!.children.length === 0) {
      delete collapsed[id];
    }
  }

  const favoriteAxes: string[] = [];
  if (Array.isArray(rawView.favoriteAxes)) {
    const seenFav = new Set<string>();
    for (const id of rawView.favoriteAxes) {
      if (typeof id === 'string' && id && !seenFav.has(id) && findAxis(contentRef, id)) {
        seenFav.add(id);
        favoriteAxes.push(id);
      }
    }
  }

  const viewState: ViewState = {
    view,
    activePage,
    connector,
    collapsed,
    theme,
    favoriteAxes,
  };

  return {
    project: {
      format: FORMAT,
      version: VERSION,
      meta,
      viewState,
      assets,
      pages,
      nodes,
      globalUnfiled,
      globalUnfiledPos,
      globalUnfiledComments,
    },
    warnings,
  };
}
