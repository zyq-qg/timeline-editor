import {
  COMMENT_PAD_TOP,
  COMMENT_PAD_X,
  analyzeCommentForest,
  branchColor,
  colorChoicesForTheme,
  colorLabelsForTheme,
  computeAllCommentBounds,
  computeAutoTidyWithComments,
  computeCommentGatherPositions,
  computeFreeformSnap,
  computeMacroGatherPositions,
  findNextFreeSlot,
  guessMime,
  hasOwn,
  mediaKind,
  uid,
  type FreeformComment,
  type FreeformPos,
  type KnowledgeStore,
  type RectBox,
  type TimelineStore,
} from '../../../core/index.ts';
import type { KnowledgeFsApi } from '../../../platform/knowledge-fs.ts';
import { clear, h, svgEl } from '../../dom.ts';
import type {
  CommentCreateResolvedAction,
  KnowledgeWorkbenchAdapter,
} from '../../unfiled/unfiled-workbench.ts';
import type { AssetRuntimeProvider, ContextMenuApi, DialogApi, ToastApi } from '../../types.ts';

export interface KnowledgeFeatureOptions {
  knowledgeStore: KnowledgeStore;
  knowledgeFs: KnowledgeFsApi;
  knowledgeAssets: AssetRuntimeProvider;
  projectStore: TimelineStore;
  projectAssets: AssetRuntimeProvider;
  canvasEl: HTMLElement;
  dialog: DialogApi;
  toast: ToastApi;
  menu?: ContextMenuApi;
  onKnowledgeSelectionChanged: (nodeId: string | null) => void;
  onRefreshWorkbench: () => void;
}

export interface KnowledgeFeatureApi {
  readonly adapter: KnowledgeWorkbenchAdapter;
  saveNodeToKnowledge(nodeId: string, categoryId?: string, pos?: FreeformPos): boolean;
  cloneKnowledgeToProject(knowledgeNodeId: string, targetContainerId?: string, pos?: FreeformPos): string | null;
  renderKnowledgePanel(panelEl: HTMLElement): boolean;
  destroy(): void;
}

/**
 * 跨项目资料库 UI 适配器：
 * - 多分类胶囊标签栏（增/改/右键删除分类，各分类独立 2D 画板 + 6 轴智能对齐线）；
 * - 完整支持拉框多选、多选整组拖拽、蓝图备注组（聚拢排布、整体拖拽、自适应包裹、属性面板编辑与安全解散）；
 * - 与项目节点选中态严格互斥；支持项目 ⇄ 资料库双向带图子树克隆。
 */
export function createKnowledgeFeature(opts: KnowledgeFeatureOptions): KnowledgeFeatureApi {
  const {
    knowledgeStore,
    knowledgeFs,
    knowledgeAssets,
    projectStore,
    projectAssets,
    canvasEl,
    dialog,
    toast,
    menu,
    onKnowledgeSelectionChanged,
    onRefreshWorkbench,
  } = opts;

  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  let hasPendingSave = false;
  let lastSavedErrorAt = 0;
  let suppressTrailingClick = false;
  let activeDragCleanup: (() => void) | null = null;

  function armTrailingClickSuppression(): void {
    suppressTrailingClick = true;
    setTimeout(() => {
      suppressTrailingClick = false;
    }, 0);
  }

  async function flushSave(): Promise<boolean> {
    if (saveTimer !== null) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    hasPendingSave = false;
    const ok = await knowledgeFs.save(knowledgeStore.data);
    if (!ok) {
      const now = Date.now();
      if (now - lastSavedErrorAt > 3000) {
        lastSavedErrorAt = now;
        toast.show('保存资料库失败，改动已暂存浏览器缓存', { kind: 'warn' });
      }
    }
    return ok;
  }

  function scheduleSave(): void {
    hasPendingSave = true;
    if (saveTimer !== null) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      void flushSave();
    }, 500);
  }

  const onPageExit = (): void => {
    if (hasPendingSave) {
      void flushSave();
    }
  };
  const onVisibilityChange = (): void => {
    if (document.visibilityState === 'hidden' && hasPendingSave) {
      void flushSave();
    }
  };
  window.addEventListener('pagehide', onPageExit);
  document.addEventListener('visibilitychange', onVisibilityChange);

  const unsub = knowledgeStore.subscribe((_next, reason) => {
    if (reason !== 'mutate') return;
    scheduleSave();
  });

  function escAttr(val: string): string {
    return typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
      ? CSS.escape(val)
      : val.replace(/["\\\r\n]/g, '\\$&');
  }

  function patchCardDom(nodeId: string): void {
    const node = knowledgeStore.data.nodes[nodeId];
    if (!node) return;
    const item = document.querySelector<HTMLElement>(`.knowledge-item[data-knowledge-node-id="${escAttr(nodeId)}"]`);
    if (!item) return;
    const titleEl = item.querySelector<HTMLElement>('.node-title');
    if (titleEl) {
      titleEl.textContent = node.title || '未命名资料卡片';
      titleEl.classList.toggle('is-empty', !node.title);
    }
    const bodyEl = item.querySelector<HTMLElement>('.node-body');
    if (node.body) {
      if (bodyEl) {
        bodyEl.textContent = node.body.slice(0, 120);
      } else {
        const card = item.querySelector<HTMLElement>('.knowledge-card');
        const actions = card?.querySelector('.knowledge-card-actions') ?? null;
        if (card) card.insertBefore(h('div', { class: 'node-body' }, node.body.slice(0, 120)), actions);
      }
    } else if (bodyEl) {
      bodyEl.remove();
    }
  }

  function saveNodeToKnowledge(nodeId: string, categoryId?: string, pos?: FreeformPos): boolean {
    const node = projectStore.findNode(nodeId);
    if (!node) return false;
    const loadedAssetIds = new Set<string>();
    for (const aid of Object.keys(projectStore.content.assets)) {
      if (hasOwn(projectStore.content.assets, aid) && projectAssets.bytesOf(aid)) {
        loadedAssetIds.add(aid);
      }
    }
    const res = knowledgeStore.importSubtree(
      projectStore.content.nodes,
      projectStore.content.assets,
      nodeId,
      categoryId,
      pos,
      { forceEmbedAssetIds: loadedAssetIds }
    );
    if (!res) return false;

    for (const oldAid of Object.keys(res.assetIdMap)) {
      const newAid = res.assetIdMap[oldAid]!;
      const bytes = projectAssets.bytesOf(oldAid);
      const asset = knowledgeStore.data.assets[newAid];
      if (bytes && asset) {
        knowledgeAssets.adopt(newAid, bytes, asset.mime);
      }
    }
    const cat = knowledgeStore.activeCategory();
    onRefreshWorkbench();
    toast.show(`已将「${node.title || '未命名节点'}」存入资料库 · ${cat.title}`);
    return true;
  }

  function cloneKnowledgeToProject(
    knowledgeNodeId: string,
    targetContainerId?: string,
    pos?: FreeformPos
  ): string | null {
    const bundle = knowledgeStore.cloneSubtreeToProject(knowledgeNodeId);
    if (!bundle) return null;

    for (const oldAid of Object.keys(bundle.assetIdMap)) {
      const newAid = bundle.assetIdMap[oldAid]!;
      const meta = bundle.assets[newAid];
      const bytes = knowledgeAssets.bytesOf(oldAid);
      if (bytes && meta) {
        projectAssets.adopt(newAid, bytes, meta.mime);
      }
    }

    const containerId = targetContainerId || projectStore.unfiledId(projectStore.activePage().id);
    const rootSrc = bundle.nodes[bundle.rootId]!;
    const rootNewId =
      containerId === 'unfiled:__global__'
        ? projectStore.addGlobalUnfiled(pos)
        : containerId.startsWith('unfiled:')
          ? projectStore.addUnfiled(containerId.slice('unfiled:'.length), pos)
          : projectStore.addNodeToAxis(containerId);

    if (!rootNewId) return null;

    const applyNodeContent = (targetId: string, src: typeof rootSrc): void => {
      projectStore.setField(targetId, 'title', src.title, 'action');
      projectStore.setField(targetId, 'body', src.body, 'action');
      projectStore.setField(targetId, 'time', src.time, 'action');
      if (src.color) projectStore.setField(targetId, 'color', src.color, 'action');
      for (const m of src.media) {
        const assetMeta = bundle.assets[m.asset];
        if (assetMeta) {
          const added = projectStore.addAsset({ id: m.asset, ...assetMeta }, targetId);
          if (added && m.caption) {
            const targetNode = projectStore.findNode(targetId);
            if (targetNode && targetNode.media.length > 0) {
              projectStore.setMediaCaption(targetId, targetNode.media.length - 1, m.caption, 'action');
            }
          }
        }
      }
      for (const link of src.links) {
        if (link.type === 'web' || link.type === 'file') {
          projectStore.addLink(targetId, link);
        }
      }
    };

    projectStore.batch('从资料库复制到项目', () => {
      const nodeIdMap = new Map<string, string>();
      const visited: Array<{ srcId: string; dstId: string }> = [];
      const stack: Array<{ srcId: string; dstId: string }> = [{ srcId: bundle.rootId, dstId: rootNewId }];
      const seen = new Set<string>();
      while (stack.length > 0) {
        const { srcId, dstId } = stack.pop()!;
        if (seen.has(srcId) || !hasOwn(bundle.nodes, srcId)) continue;
        seen.add(srcId);
        nodeIdMap.set(srcId, dstId);
        visited.push({ srcId, dstId });
        const src = bundle.nodes[srcId]!;
        applyNodeContent(dstId, src);
        for (const cid of src.children) {
          const childDstId = projectStore.addChild(dstId);
          if (childDstId) {
            stack.push({ srcId: cid, dstId: childDstId });
          }
        }
      }
      // 重建子树内部 node 互链
      for (const { srcId, dstId } of visited) {
        const src = bundle.nodes[srcId]!;
        for (const link of src.links) {
          if (link.type === 'node') {
            const mappedTarget = nodeIdMap.get(link.target);
            if (mappedTarget && mappedTarget !== dstId) {
              projectStore.addLink(dstId, { ...link, target: mappedTarget });
            }
          }
        }
      }
    });

    toast.show(`已将「${rootSrc.title || '未命名节点'}」复制到当前项目`);
    return rootNewId;
  }

  function promptCategoryTitle(title: string, defaultValue = '', placeholder = ''): Promise<string | null> {
    const input = h('input', {
      class: 'input',
      type: 'text',
      value: defaultValue,
      placeholder,
      'data-autofocus': '',
    }) as HTMLInputElement;
    return dialog
      .open<boolean>({
        title,
        content: [input],
        actions: [
          { label: '取消', value: false },
          { label: '确定', value: true, primary: true },
        ],
        dismissValue: false,
      })
      .then((ok) => (ok ? input.value.trim() || null : null));
  }

  function renderToolbarExtra(): HTMLElement {
    const bar = h('div', { class: 'knowledge-cat-bar', role: 'tablist', 'aria-label': '资料库分类' });
    const activeId = knowledgeStore.activeCategory().id;

    for (const cat of knowledgeStore.data.categories) {
      const isActive = cat.id === activeId;
      const chip = h(
        'button',
        {
          class: `knowledge-cat-chip${isActive ? ' is-active' : ''}`,
          type: 'button',
          role: 'tab',
          'aria-selected': String(isActive),
          dataset: { categoryId: cat.id },
          title: '点击切换分类；双击重命名；右键删除',
          onclick: () => {
            knowledgeStore.setActiveCategory(cat.id);
            onRefreshWorkbench();
            onKnowledgeSelectionChanged(knowledgeStore.selectedNodeId);
          },
          ondblclick: () => {
            void promptCategoryTitle('重命名资料库分类', cat.title, '输入分类名称').then((val) => {
              if (val) {
                knowledgeStore.renameCategory(cat.id, val);
                onRefreshWorkbench();
              }
            });
          },
          oncontextmenu: (ev: MouseEvent) => {
            ev.preventDefault();
            if (knowledgeStore.data.categories.length <= 1) {
              toast.show('至少需要保留一个资料库分类', { kind: 'warn' });
              return;
            }
            void dialog
              .confirm({
                title: `删除分类「${cat.title}」？`,
                message:
                  cat.rootIds.length > 0
                    ? `该分类下有 ${cat.rootIds.length} 张资料卡片，删除后将一并移除。`
                    : '确定删除此空分类吗？',
                okLabel: '删除',
                cancelLabel: '取消',
                danger: true,
              })
              .then((ok) => {
                if (!ok) return;
                knowledgeStore.deleteCategory(cat.id);
                onRefreshWorkbench();
                onKnowledgeSelectionChanged(null);
              });
          },
        },
        `${cat.title} (${cat.rootIds.length})`
      );
      bar.appendChild(chip);
    }

    bar.appendChild(
      h(
        'button',
        {
          class: 'btn btn-small knowledge-add-cat-btn',
          type: 'button',
          'data-action': 'add-knowledge-cat',
          onclick: () => {
            void promptCategoryTitle('新建资料库分类', '', '例如：人物设定、灵感碎片、历史资料').then((val) => {
              if (val) {
                knowledgeStore.addCategory(val);
                onRefreshWorkbench();
              }
            });
          },
        },
        '＋ 分类'
      )
    );

    return bar;
  }

  function measureKnowledgeItems(stageEl: HTMLElement, excludeIds?: ReadonlySet<string>): RectBox[] {
    const out: RectBox[] = [];
    const items = stageEl.querySelectorAll<HTMLElement>(':scope > .knowledge-item');
    for (let i = 0; i < items.length; i++) {
      const el = items[i]!;
      const id = el.dataset.knowledgeNodeId || '';
      if (!id || excludeIds?.has(id)) continue;
      out.push({
        id,
        x: parseFloat(el.style.left) || 0,
        y: parseFloat(el.style.top) || 0,
        width: Math.max(el.offsetWidth, 120),
        height: Math.max(el.offsetHeight, 44),
      });
    }
    return out;
  }

  function measureKnowledgeCommentFrames(
    stageEl: HTMLElement,
    excludeIds?: ReadonlySet<string>
  ): RectBox[] {
    const out: RectBox[] = [];
    const frames = stageEl.querySelectorAll<HTMLElement>(':scope > .freeform-comment');
    for (let i = 0; i < frames.length; i++) {
      const el = frames[i]!;
      const cid = el.dataset.commentId || '';
      if (!cid || excludeIds?.has(cid)) continue;
      out.push({
        id: `cm:${cid}`,
        x: parseFloat(el.style.left) || 0,
        y: parseFloat(el.style.top) || 0,
        width: Math.max(parseFloat(el.style.width) || el.offsetWidth, 180),
        height: Math.max(parseFloat(el.style.height) || el.offsetHeight, 80),
      });
    }
    return out;
  }

  function renderBoard(
    stageEl: HTMLElement,
    guidesEl: SVGSVGElement,
    boardEl: HTMLElement,
    onSelect: (id: string | null) => void,
    pendingRenameCommentId?: string | null,
    onConsumedPendingRename?: () => void,
    onDragStateChange?: (active: boolean) => void
  ): void {
    const cat = knowledgeStore.activeCategory();
    if (cat.rootIds.length === 0) {
      stageEl.appendChild(
        h(
          'div',
          { class: 'unfiled-empty' },
          `资料库「${cat.title}」为空：跨项目常驻保存在应用根目录 knowledge/。可点击「＋ 新建节点」或右键节点「存入资料库」，也支持框选与 C 键添加备注组。`
        )
      );
      return;
    }

    const drawGuides = (guides: ReturnType<typeof computeFreeformSnap>['guides']): void => {
      clear(guidesEl);
      if (guides.length === 0) return;
      const w = Math.max(stageEl.scrollWidth, stageEl.clientWidth, 1);
      const hPx = Math.max(stageEl.scrollHeight, stageEl.clientHeight, 1);
      guidesEl.setAttribute('viewBox', `0 0 ${w} ${hPx}`);
      guidesEl.style.width = `${w}px`;
      guidesEl.style.height = `${hPx}px`;
      for (const g of guides) {
        guidesEl.appendChild(
          svgEl(
            'line',
            g.orientation === 'v'
              ? { x1: String(g.coord + 0.5), y1: String(Math.max(0, g.from)), x2: String(g.coord + 0.5), y2: String(Math.max(0, g.to)), class: `snap-guide snap-guide-${g.kind}` }
              : { x1: String(Math.max(0, g.from)), y1: String(g.coord + 0.5), x2: String(Math.max(0, g.to)), y2: String(g.coord + 0.5), class: `snap-guide snap-guide-${g.kind}` }
          )
        );
      }
    };

    const syncCommentFramesDom = (optsSync?: {
      excludeNodeIds?: ReadonlySet<string>;
      excludeCommentIds?: ReadonlySet<string>;
    }): void => {
      const boxById = new Map<string, RectBox>();
      for (const b of measureKnowledgeItems(stageEl, optsSync?.excludeNodeIds)) boxById.set(b.id, b);
      const forest = analyzeCommentForest(cat.comments);
      const boundsMap = computeAllCommentBounds(boxById, cat.comments, forest);
      for (const cm of cat.comments) {
        if (optsSync?.excludeCommentIds?.has(cm.id)) continue;
        const frame = stageEl.querySelector<HTMLElement>(
          `:scope > .freeform-comment[data-comment-id="${escAttr(cm.id)}"]`
        );
        const bounds = boundsMap.get(cm.id);
        if (!frame || !bounds) continue;
        frame.style.left = `${bounds.x}px`;
        frame.style.top = `${bounds.y}px`;
        frame.style.width = `${bounds.width}px`;
        frame.style.height = `${bounds.height}px`;
      }
    };

    const setCommentDragFeedback = (dropIntoId: string | null, dragOutFromId: string | null): void => {
      const frames = stageEl.querySelectorAll<HTMLElement>(':scope > .freeform-comment');
      for (let i = 0; i < frames.length; i++) {
        const el = frames[i]!;
        const cid = el.dataset.commentId || '';
        el.classList.toggle('is-drop-into', Boolean(dropIntoId && cid === dropIntoId));
        el.classList.toggle('is-drag-out', Boolean(dragOutFromId && cid === dragOutFromId));
      }
    };

    const startKnowledgeDrag = (params: {
      ev: PointerEvent;
      primaryKind: 'node' | 'comment';
      primaryId: string;
      primaryEl: HTMLElement;
    }): void => {
      activeDragCleanup?.();
      const { ev, primaryKind, primaryId, primaryEl } = params;
      const forest = analyzeCommentForest(cat.comments);

      const snapshots: Array<{ id: string; x: number; y: number; width: number; height: number; depth: number }> = [];
      const allFrames = stageEl.querySelectorAll<HTMLElement>(':scope > .freeform-comment');
      for (let i = 0; i < allFrames.length; i++) {
        const el = allFrames[i]!;
        const cid = el.dataset.commentId || '';
        if (!cid) continue;
        snapshots.push({
          id: cid,
          x: parseFloat(el.style.left) || 0,
          y: parseFloat(el.style.top) || 0,
          width: Math.max(parseFloat(el.style.width) || el.offsetWidth, 180),
          height: Math.max(parseFloat(el.style.height) || el.offsetHeight, 80),
          depth: forest.depthOfComment.get(cid) ?? 0,
        });
      }
      snapshots.sort((a, b) => b.depth - a.depth);

      const hitSnap = (cx: number, cy: number, excluded: ReadonlySet<string>): string | null => {
        for (const s of snapshots) {
          if (excluded.has(s.id)) continue;
          if (cx >= s.x && cx <= s.x + s.width && cy >= s.y && cy <= s.y + s.height) return s.id;
        }
        return null;
      };

      const selNodes = knowledgeStore.selectedNodeIds;
      const selComments = knowledgeStore.selectedCommentIds;
      const isPrimarySel =
        primaryKind === 'node' ? selNodes.includes(primaryId) : selComments.includes(primaryId);
      const totalSel = selNodes.length + selComments.length;

      let movingCommentIds: string[];
      let movingNodeIds: string[];
      if (isPrimarySel && totalSel > 1) {
        const selCmSet = new Set(selComments);
        movingCommentIds = selComments.filter((cid) => {
          let p = forest.parentOfComment.get(cid);
          while (p) {
            if (selCmSet.has(p)) return false;
            p = forest.parentOfComment.get(p);
          }
          return true;
        });
        const covered = new Set<string>();
        for (const cid of movingCommentIds) {
          for (const nid of forest.subtreeNodeIds.get(cid) ?? []) covered.add(nid);
        }
        movingNodeIds = selNodes.filter((nid) => !covered.has(nid));
      } else if (primaryKind === 'comment') {
        movingCommentIds = [primaryId];
        movingNodeIds = [];
      } else {
        movingCommentIds = [];
        movingNodeIds = [primaryId];
      }

      const movingSubtreeComments = new Set<string>();
      const movingLeafNodeIds: string[] = [];
      const movingLeafSet = new Set<string>();
      for (const cid of movingCommentIds) {
        for (const sc of forest.subtreeCommentIds.get(cid) ?? [cid]) movingSubtreeComments.add(sc);
        for (const nid of forest.subtreeNodeIds.get(cid) ?? []) {
          if (!movingLeafSet.has(nid)) {
            movingLeafSet.add(nid);
            movingLeafNodeIds.push(nid);
          }
        }
      }
      for (const nid of movingNodeIds) {
        if (!movingLeafSet.has(nid)) {
          movingLeafSet.add(nid);
          movingLeafNodeIds.push(nid);
        }
      }

      const primaryInitialParentId =
        primaryKind === 'node'
          ? (forest.parentOfNode.get(primaryId) ?? null)
          : (forest.parentOfComment.get(primaryId) ?? null);
      const unitParents = new Set<string | null>();
      for (const nid of movingNodeIds) unitParents.add(forest.parentOfNode.get(nid) ?? null);
      for (const cid of movingCommentIds) unitParents.add(forest.parentOfComment.get(cid) ?? null);
      const canReparent = unitParents.size <= 1;

      const movingNodeEls = new Map<string, HTMLElement>();
      const nodeOrigins = new Map<string, FreeformPos>();
      const movingFrameEls = new Map<string, HTMLElement>();
      const frameOrigins = new Map<string, { x: number; y: number; width: number; height: number }>();

      let minX = Infinity;
      let minY = Infinity;
      let maxR = -Infinity;
      let maxB = -Infinity;
      for (const nid of movingLeafNodeIds) {
        const el =
          primaryKind === 'node' && nid === primaryId
            ? primaryEl
            : stageEl.querySelector<HTMLElement>(`:scope > .knowledge-item[data-knowledge-node-id="${escAttr(nid)}"]`);
        if (!el) continue;
        const ox = parseFloat(el.style.left) || 20;
        const oy = parseFloat(el.style.top) || 20;
        const ow = Math.max(el.offsetWidth, 120);
        const oh = Math.max(el.offsetHeight, 44);
        movingNodeEls.set(nid, el);
        nodeOrigins.set(nid, { x: ox, y: oy });
        if (ox < minX) minX = ox;
        if (oy < minY) minY = oy;
        if (ox + ow > maxR) maxR = ox + ow;
        if (oy + oh > maxB) maxB = oy + oh;
      }
      for (const cid of movingSubtreeComments) {
        const el =
          primaryKind === 'comment' && cid === primaryId
            ? primaryEl
            : stageEl.querySelector<HTMLElement>(`:scope > .freeform-comment[data-comment-id="${escAttr(cid)}"]`);
        if (!el) continue;
        const fx = parseFloat(el.style.left) || 8;
        const fy = parseFloat(el.style.top) || 8;
        const fw = Math.max(parseFloat(el.style.width) || el.offsetWidth, 180);
        const fh = Math.max(parseFloat(el.style.height) || el.offsetHeight, 80);
        movingFrameEls.set(cid, el);
        frameOrigins.set(cid, { x: fx, y: fy, width: fw, height: fh });
        if (fx < minX) minX = fx;
        if (fy < minY) minY = fy;
        if (fx + fw > maxR) maxR = fx + fw;
        if (fy + fh > maxB) maxB = fy + fh;
      }

      const groupBox = {
        x: Number.isFinite(minX) ? minX : 16,
        y: Number.isFinite(minY) ? minY : 16,
        width: Math.max(120, maxR - minX),
        height: Math.max(44, maxB - minY),
      };
      const primaryOriginBox =
        primaryKind === 'comment'
          ? (frameOrigins.get(primaryId) ?? groupBox)
          : (() => {
              const o = nodeOrigins.get(primaryId) ?? { x: 20, y: 20 };
              return {
                x: o.x,
                y: o.y,
                width: Math.max(primaryEl.offsetWidth, 120),
                height: Math.max(primaryEl.offsetHeight, 44),
              };
            })();

      const snapExcluded = new Set<string>(movingSubtreeComments);
      let anc: string | undefined = primaryInitialParentId ?? undefined;
      while (anc) {
        snapExcluded.add(anc);
        anc = forest.parentOfComment.get(anc);
      }

      const pid = ev.pointerId;
      const sx = ev.clientX;
      const sy = ev.clientY;
      const sScrollL = boardEl.scrollLeft;
      const sScrollT = boardEl.scrollTop;
      let moved = false;
      let capturedPointer = false;
      let lostCaptureTimer: ReturnType<typeof setTimeout> | null = null;
      let lastDelta = { dx: 0, dy: 0 };
      let hoverTargetParentId: string | null = primaryInitialParentId;

      const cleanupListeners = (): void => {
        if (lostCaptureTimer !== null) {
          clearTimeout(lostCaptureTimer);
          lostCaptureTimer = null;
        }
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', finish);
        window.removeEventListener('pointercancel', finish);
        window.removeEventListener('blur', onBlurCancel);
        window.removeEventListener('keydown', onEscCancel);
        if (capturedPointer) {
          capturedPointer = false;
          primaryEl.removeEventListener('lostpointercapture', onLostCapture);
          try {
            if (primaryEl.hasPointerCapture?.(pid)) {
              primaryEl.releasePointerCapture(pid);
            }
          } catch {
            /* 忽略 */
          }
        }
        if (activeDragCleanup === cleanupListeners) activeDragCleanup = null;
      };

      const revertPreview = (): void => {
        for (const [id, el] of movingNodeEls) {
          const o = nodeOrigins.get(id);
          if (o) {
            el.style.left = `${o.x}px`;
            el.style.top = `${o.y}px`;
          }
        }
        for (const [cid, el] of movingFrameEls) {
          const o = frameOrigins.get(cid);
          if (o) {
            el.style.left = `${o.x}px`;
            el.style.top = `${o.y}px`;
          }
        }
        syncCommentFramesDom();
      };

      const onMove = (moveEv: PointerEvent): void => {
        if (moveEv.pointerId !== pid) return;
        const rawDx = moveEv.clientX - sx + (boardEl.scrollLeft - sScrollL);
        const rawDy = moveEv.clientY - sy + (boardEl.scrollTop - sScrollT);
        if (!moved && Math.hypot(rawDx, rawDy) < 4) return;
        if (!moved) {
          moved = true;
          try {
            primaryEl.setPointerCapture?.(pid);
            capturedPointer = true;
            primaryEl.addEventListener('lostpointercapture', onLostCapture);
          } catch {
            /* 忽略 */
          }
          onDragStateChange?.(true);
          try {
            window.getSelection()?.removeAllRanges();
          } catch {
            /* 忽略 */
          }
          for (const el of movingNodeEls.values()) el.classList.add('is-dragging-freeform');
          for (const el of movingFrameEls.values()) el.classList.add('is-dragging-freeform');
        }
        moveEv.preventDefault();

        const cRect = canvasEl.getBoundingClientRect();
        const overCanvas =
          moveEv.clientX >= cRect.left &&
          moveEv.clientX <= cRect.right &&
          moveEv.clientY >= cRect.top &&
          moveEv.clientY <= cRect.bottom;
        canvasEl.classList.toggle('is-drop-from-unfiled', overCanvas);

        const peers = [
          ...measureKnowledgeItems(stageEl, movingLeafSet),
          ...measureKnowledgeCommentFrames(stageEl, snapExcluded),
        ];
        const minPad = primaryKind === 'comment' ? 8 : 16;
        const snap = computeFreeformSnap(
          { x: groupBox.x + rawDx, y: groupBox.y + rawDy, width: groupBox.width, height: groupBox.height },
          peers,
          { disableSnap: moveEv.altKey, minPad }
        );
        const dx = Math.max(minPad - groupBox.x, snap.x - groupBox.x);
        const dy = Math.max(minPad - groupBox.y, snap.y - groupBox.y);
        lastDelta = { dx, dy };

        for (const [id, el] of movingNodeEls) {
          const o = nodeOrigins.get(id)!;
          el.style.left = `${Math.max(16, Math.round(o.x + dx))}px`;
          el.style.top = `${Math.max(16, Math.round(o.y + dy))}px`;
        }
        for (const [cid, el] of movingFrameEls) {
          const o = frameOrigins.get(cid)!;
          el.style.left = `${Math.max(8, Math.round(o.x + dx))}px`;
          el.style.top = `${Math.max(8, Math.round(o.y + dy))}px`;
        }

        if (!overCanvas && canReparent && !moveEv.altKey) {
          const cx = primaryOriginBox.x + dx + primaryOriginBox.width / 2;
          const cy = primaryOriginBox.y + dy + primaryOriginBox.height / 2;
          hoverTargetParentId = hitSnap(cx, cy, movingSubtreeComments);
        } else {
          hoverTargetParentId = primaryInitialParentId;
        }
        const isChanging = canReparent && hoverTargetParentId !== primaryInitialParentId;
        setCommentDragFeedback(
          isChanging ? hoverTargetParentId : null,
          isChanging ? primaryInitialParentId : null
        );
        syncCommentFramesDom({
          excludeNodeIds: isChanging ? movingLeafSet : undefined,
          excludeCommentIds: movingSubtreeComments,
        });
        drawGuides(overCanvas ? [] : snap.guides);
      };

      const finishDrag = (isCancel: boolean, clientX: number, clientY: number): void => {
        cleanupListeners();
        const wasMoved = moved;
        const finalTarget = hoverTargetParentId;
        moved = false;
        for (const el of movingNodeEls.values()) el.classList.remove('is-dragging-freeform');
        for (const el of movingFrameEls.values()) el.classList.remove('is-dragging-freeform');
        canvasEl.classList.remove('is-drop-from-unfiled');
        setCommentDragFeedback(null, null);
        drawGuides([]);
        if (!wasMoved) {
          onDragStateChange?.(false);
          return;
        }
        armTrailingClickSuppression();
        onDragStateChange?.(false);

        if (isCancel) {
          revertPreview();
          return;
        }

        const cRect = canvasEl.getBoundingClientRect();
        if (
          movingLeafNodeIds.length > 0 &&
          clientX >= cRect.left &&
          clientX <= cRect.right &&
          clientY >= cRect.top &&
          clientY <= cRect.bottom
        ) {
          const hit = document.elementFromPoint(clientX, clientY);
          const axisEl = hit instanceof Element ? hit.closest<HTMLElement>('.axis[data-axis-id]') : null;
          const axisId = axisEl?.dataset.axisId || projectStore.activePage().axes[0]?.id;
          if (axisId) {
            for (const id of movingLeafNodeIds) cloneKnowledgeToProject(id, axisId);
            onRefreshWorkbench();
            return;
          }
        }

        const targetDepth =
          finalTarget === null ? 0 : (forest.depthOfComment.get(finalTarget) ?? 0) + 1;
        const selfExtra = movingCommentIds.length > 0 ? 1 : 0;
        const minLeafX = 16 + (targetDepth + selfExtra) * COMMENT_PAD_X;
        const minLeafY = 16 + (targetDepth + selfExtra) * COMMENT_PAD_TOP;
        let rawMinX = Infinity;
        let rawMinY = Infinity;
        for (const o of nodeOrigins.values()) {
          const nx = Math.round(o.x + lastDelta.dx);
          const ny = Math.round(o.y + lastDelta.dy);
          if (nx < rawMinX) rawMinX = nx;
          if (ny < rawMinY) rawMinY = ny;
        }
        const padX = Number.isFinite(rawMinX) && rawMinX < minLeafX ? minLeafX - rawMinX : 0;
        const padY = Number.isFinite(rawMinY) && rawMinY < minLeafY ? minLeafY - rawMinY : 0;

        const nextPos: Record<string, FreeformPos> = {};
        let changed = false;
        for (const [id, o] of nodeOrigins) {
          const nx = Math.max(16, Math.round(o.x + lastDelta.dx + padX));
          const ny = Math.max(16, Math.round(o.y + lastDelta.dy + padY));
          nextPos[id] = { x: nx, y: ny };
          if (nx !== o.x || ny !== o.y) changed = true;
        }
        const reparentChanged = canReparent && finalTarget !== primaryInitialParentId;
        if (reparentChanged) {
          knowledgeStore.reparentItems(cat.id, {
            nodeIds: movingNodeIds,
            commentIds: movingCommentIds,
            targetParentCommentId: finalTarget,
            positions: changed ? nextPos : undefined,
          });
          toast.show(finalTarget ? '已移入资料库备注组' : '已移出资料库备注组');
          onRefreshWorkbench();
        } else if (changed) {
          knowledgeStore.setPositions(cat.id, nextPos);
          onRefreshWorkbench();
        }
      };

      const finish = (upEv: PointerEvent): void => {
        if (upEv.pointerId !== pid) return;
        finishDrag(upEv.type === 'pointercancel', upEv.clientX, upEv.clientY);
      };
      const onBlurCancel = (): void => finishDrag(true, 0, 0);
      const onEscCancel = (keyEv: KeyboardEvent): void => {
        if (keyEv.key === 'Escape') {
          keyEv.preventDefault();
          finishDrag(true, 0, 0);
        }
      };
      const onLostCapture = (lcEv: PointerEvent): void => {
        if (lcEv.pointerId !== pid) return;
        if (lostCaptureTimer !== null) return;
        lostCaptureTimer = setTimeout(() => {
          lostCaptureTimer = null;
          finishDrag(true, 0, 0);
        }, 0);
      };

      activeDragCleanup = cleanupListeners;
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', finish);
      window.addEventListener('pointercancel', finish);
      window.addEventListener('blur', onBlurCancel);
      window.addEventListener('keydown', onEscCancel);
    };

    const startInlineRename = (frameEl: HTMLElement, cm: FreeformComment): void => {
      const titleEl = frameEl.querySelector<HTMLElement>('.freeform-comment-title');
      if (!titleEl || frameEl.querySelector('.freeform-comment-input')) return;
      const input = h('input', {
        class: 'freeform-comment-input',
        type: 'text',
        value: cm.title,
        placeholder: '输入备注标题…',
        onclick: (ev: MouseEvent) => ev.stopPropagation(),
        onpointerdown: (ev: PointerEvent) => ev.stopPropagation(),
      }) as HTMLInputElement;
      let done = false;
      const finish = (save: boolean): void => {
        if (done) return;
        done = true;
        const next = input.value.trim() || '备注';
        input.remove();
        titleEl.hidden = false;
        if (save && next !== cm.title) {
          knowledgeStore.updateComment(cat.id, cm.id, { title: next });
          onRefreshWorkbench();
          onKnowledgeSelectionChanged(knowledgeStore.selectedNodeId);
        }
      };
      input.addEventListener('keydown', (ev: KeyboardEvent) => {
        ev.stopPropagation();
        if (ev.isComposing || ev.keyCode === 229) return;
        if (ev.key === 'Enter') {
          ev.preventDefault();
          finish(true);
        } else if (ev.key === 'Escape') {
          ev.preventDefault();
          finish(false);
        }
      });
      input.addEventListener('blur', () => finish(true));
      titleEl.hidden = true;
      titleEl.parentElement?.insertBefore(input, titleEl);
      input.focus();
      input.select();
    };

    const placed: RectBox[] = [];
    const placedBoxMap = new Map<string, RectBox>();
    const itemEls: Array<{ id: string; el: HTMLElement }> = [];
    const selectedIds = knowledgeStore.selectedNodeIds;

    cat.rootIds.forEach((nid, index) => {
      const node = knowledgeStore.data.nodes[nid];
      if (!node) return;
      const savedPos = hasOwn(cat.positions, nid) ? cat.positions[nid] : undefined;
      const pos = savedPos ?? findNextFreeSlot(placed, 190, 78, boardEl.clientWidth || 860, 20, 20);
      const box: RectBox = { id: nid, x: pos.x, y: pos.y, width: 190, height: 78 };
      placed.push(box);
      placedBoxMap.set(nid, box);

      const selected = selectedIds.includes(nid);
      const primary = knowledgeStore.selectedNodeId === nid;
      const cardColor = node.color || branchColor(index, projectStore.viewState.theme);
      const thumbNodes: HTMLElement[] = [];
      for (const m of node.media) {
        const asset = hasOwn(knowledgeStore.data.assets, m.asset) ? knowledgeStore.data.assets[m.asset] : undefined;
        const url = knowledgeAssets.urlOf(m.asset);
        if (asset && url && mediaKind(asset.mime) === 'image') {
          thumbNodes.push(h('img', { class: 'knowledge-card-thumb', src: url, alt: m.caption || asset.name }));
        }
      }

      const cardEl = h(
        'div',
        {
          class: `node-card knowledge-card${selected ? ' is-selected' : ''}${primary ? ' is-primary' : ''}`,
          draggable: false,
          style: { '--branch': cardColor, '--card-bg': cardColor, '--card-fg': '#fff' },
          onclick: (ev: MouseEvent) => {
            if (suppressTrailingClick) {
              suppressTrailingClick = false;
              return;
            }
            ev.stopPropagation();
            projectStore.select(null);
            knowledgeStore.select(nid, {
              additive: ev.ctrlKey || ev.metaKey,
              range: ev.shiftKey,
            });
            onSelect(knowledgeStore.selectedNodeId);
            onRefreshWorkbench();
            onKnowledgeSelectionChanged(knowledgeStore.selectedNodeId);
          },
          oncontextmenu: (ev: MouseEvent) => {
            if (!menu) return;
            ev.preventDefault();
            ev.stopPropagation();
            if (!knowledgeStore.selectedNodeIds.includes(nid)) {
              projectStore.select(null);
              knowledgeStore.select(nid);
              onRefreshWorkbench();
            }
            const curSel = knowledgeStore.selectedNodeIds;
            const owningCm = cat.comments.find((c) => c.nodeIds.includes(nid)) ?? null;
            menu.open(ev.clientX, ev.clientY, [
              {
                label: curSel.length > 1 ? `为 ${curSel.length} 张卡片添加备注组` : '添加备注组',
                hint: 'C',
                onClick: () => {
                  const cid = adapter.createCommentFromSelection(stageEl, boardEl.clientWidth || 860);
                  if (cid) {
                    onRefreshWorkbench();
                    onKnowledgeSelectionChanged(null);
                    toast.show(`已将 ${curSel.length} 张资料卡片聚拢为备注组`);
                  }
                },
              },
              ...(owningCm
                ? [
                    {
                      label: `移出备注组「${owningCm.title || '备注'}」`,
                      onClick: () => {
                        knowledgeStore.setCommentMembership(cat.id, curSel, null);
                        onRefreshWorkbench();
                      },
                    },
                  ]
                : []),
              { separator: true },
              {
                label: '复制到当前项目',
                onClick: () => cloneKnowledgeToProject(nid),
              },
              {
                label: curSel.length > 1 ? `删除 ${curSel.length} 张资料卡片` : '删除卡片',
                danger: true,
                onClick: () => {
                  knowledgeStore.deleteNodes(curSel);
                  onRefreshWorkbench();
                  onKnowledgeSelectionChanged(null);
                },
              },
            ]);
          },
        },
        [
          h('div', { class: `node-title${node.title ? '' : ' is-empty'}` }, node.title || '未命名资料卡片'),
          node.body ? h('div', { class: 'node-body' }, node.body.slice(0, 120)) : null,
          thumbNodes.length > 0 ? h('div', { class: 'knowledge-card-thumbs' }, thumbNodes) : null,
          h('div', { class: 'knowledge-card-actions' }, [
            h(
              'button',
              {
                class: 'btn btn-small',
                type: 'button',
                title: '复制此卡片及子卡片到当前项目（保留资料库原件）',
                onclick: (ev: MouseEvent) => {
                  ev.stopPropagation();
                  cloneKnowledgeToProject(nid);
                },
              },
              '复制到项目'
            ),
            h(
              'button',
              {
                class: 'btn btn-small btn-danger',
                type: 'button',
                onclick: (ev: MouseEvent) => {
                  ev.stopPropagation();
                  knowledgeStore.deleteNode(nid);
                  onRefreshWorkbench();
                  onKnowledgeSelectionChanged(null);
                },
              },
              '删除'
            ),
          ]),
        ]
      );

      const itemEl = h(
        'div',
        {
          class: 'unfiled-item knowledge-item',
          dataset: { knowledgeNodeId: nid },
          style: { left: `${pos.x}px`, top: `${pos.y}px` },
        },
        [cardEl]
      );

      itemEl.addEventListener('pointerdown', (ev: PointerEvent) => {
        suppressTrailingClick = false;
        if (ev.button !== 0 || ev.pointerType === 'touch') return;
        if (ev.target instanceof Element && ev.target.closest('button, a, input, textarea')) return;

        startKnowledgeDrag({
          ev,
          primaryKind: 'node',
          primaryId: nid,
          primaryEl: itemEl,
        });
      });

      stageEl.appendChild(itemEl);
      itemEls.push({ id: nid, el: itemEl });
    });

    // 测量真实卡片尺寸并按前序（外框在下、内框在上）渲染资料库蓝图备注框
    for (const { id, el } of itemEls) {
      const prev = placedBoxMap.get(id)!;
      placedBoxMap.set(id, {
        id,
        x: prev.x,
        y: prev.y,
        width: Math.max(el.offsetWidth, 120),
        height: Math.max(el.offsetHeight, 44),
      });
    }

    const kForest = analyzeCommentForest(cat.comments);
    const kBoundsMap = computeAllCommentBounds(placedBoxMap, cat.comments, kForest);
    const kSelCmSet = new Set(knowledgeStore.selectedCommentIds);

    for (const cid of kForest.preOrderIds) {
      const cm = kForest.byId.get(cid);
      const bounds = kBoundsMap.get(cid);
      if (!cm || !bounds) continue;

      const depth = kForest.depthOfComment.get(cid) ?? 0;
      const totalLeaves = (kForest.subtreeNodeIds.get(cid) ?? cm.nodeIds).length;
      const subCount = (cm.childCommentIds ?? []).length;

      const titleSpan = h('span', { class: 'freeform-comment-title' }, cm.title || '备注');
      const countSpan = h(
        'span',
        { class: 'freeform-comment-count' },
        subCount > 0 ? `${subCount}组 · ${totalLeaves}` : String(totalLeaves)
      );
      const closeBtn = h(
        'button',
        {
          class: 'freeform-comment-close',
          type: 'button',
          title: '仅移除备注框（保留组内资料卡片与子组）',
          'aria-label': '解散备注框',
          onpointerdown: (ev: PointerEvent) => ev.stopPropagation(),
          onclick: (ev: MouseEvent) => {
            ev.stopPropagation();
            if (knowledgeStore.dissolveComment(cat.id, cm.id)) {
              toast.show('已解散备注框（组内资料卡片已保留）');
              onRefreshWorkbench();
              onKnowledgeSelectionChanged(null);
            }
          },
        },
        '×'
      );

      const headEl = h(
        'div',
        {
          class: 'freeform-comment-head',
          title: '拖动移动备注组（可拖入/拖出其他组）；Ctrl 点击多选；双击重命名',
          ondblclick: (ev: MouseEvent) => {
            ev.stopPropagation();
            startInlineRename(frameEl, cm);
          },
        },
        [titleSpan, countSpan, closeBtn]
      );

      const frameEl = h(
        'div',
        {
          class: `freeform-comment${kSelCmSet.has(cm.id) ? ' is-selected' : ''}`,
          dataset: { commentId: cm.id, depth: String(depth) },
          style: {
            left: `${bounds.x}px`,
            top: `${bounds.y}px`,
            width: `${bounds.width}px`,
            height: `${bounds.height}px`,
            zIndex: String(1 + Math.min(depth, 8)),
            ...(cm.color ? { '--comment-accent': cm.color } : {}),
          },
          onclick: (ev: MouseEvent) => {
            if (suppressTrailingClick) {
              suppressTrailingClick = false;
              return;
            }
            if (ev.target instanceof Element && ev.target.closest('button, input')) return;
            ev.stopPropagation();
            projectStore.select(null);
            knowledgeStore.selectComment(cm.id, {
              additive: ev.ctrlKey || ev.metaKey || ev.shiftKey,
            });
            onRefreshWorkbench();
            onKnowledgeSelectionChanged(null);
          },
          oncontextmenu: (ev: MouseEvent) => {
            if (!menu) return;
            ev.preventDefault();
            ev.stopPropagation();
            projectStore.select(null);
            if (!knowledgeStore.selectedCommentIds.includes(cm.id)) {
              knowledgeStore.selectComment(cm.id);
              onRefreshWorkbench();
            }
            onKnowledgeSelectionChanged(null);
            const allLeafIds = kForest.subtreeNodeIds.get(cm.id) ?? cm.nodeIds;
            const parentId = kForest.parentOfComment.get(cm.id) ?? null;
            menu.open(ev.clientX, ev.clientY, [
              {
                label: '重命名备注',
                onClick: () => startInlineRename(frameEl, cm),
              },
              ...(parentId
                ? [
                    {
                      label: '移出外层备注组',
                      onClick: () => {
                        knowledgeStore.reparentItems(cat.id, {
                          commentIds: [cm.id],
                          targetParentCommentId: kForest.parentOfComment.get(parentId) ?? null,
                        });
                        toast.show('已移出外层备注组');
                        onRefreshWorkbench();
                      },
                    },
                  ]
                : []),
              {
                label: '整理组内卡片',
                onClick: () => {
                  const boxMap = new Map<string, RectBox>();
                  for (const b of measureKnowledgeItems(stageEl)) boxMap.set(b.id, b);
                  const gathered = computeMacroGatherPositions({
                    nodeBoxes: boxMap,
                    comments: cat.comments,
                    targetNodeIds: cm.nodeIds,
                    targetCommentIds: cm.childCommentIds ?? [],
                    parentCommentId: cm.id,
                    containerWidth: boardEl.clientWidth || 860,
                    ancestorDepth: (kForest.depthOfComment.get(cm.id) ?? 0) + 1,
                    insideExistingFrame: true,
                  });
                  knowledgeStore.setPositions(cat.id, gathered);
                  onRefreshWorkbench();
                },
              },
              {
                label: `选中组内全部卡片 (${allLeafIds.length})`,
                onClick: () => {
                  knowledgeStore.selectNodes(allLeafIds);
                  onRefreshWorkbench();
                  onKnowledgeSelectionChanged(knowledgeStore.selectedNodeId);
                },
              },
              { separator: true },
              {
                label: '解散备注框（保留卡片）',
                hint: 'Delete',
                onClick: () => {
                  if (knowledgeStore.dissolveComment(cat.id, cm.id)) {
                    toast.show('已解散备注框（组内资料卡片已保留）');
                    onRefreshWorkbench();
                    onKnowledgeSelectionChanged(null);
                  }
                },
              },
              {
                label: `删除备注组及 ${allLeafIds.length} 张卡片`,
                danger: true,
                onClick: () => {
                  knowledgeStore.deleteCommentWithNodes(cat.id, cm.id);
                  toast.show('已删除备注组及组内资料卡片');
                  onRefreshWorkbench();
                  onKnowledgeSelectionChanged(null);
                },
              },
            ]);
          },
        },
        [headEl]
      );

      frameEl.addEventListener('pointerdown', (ev: PointerEvent) => {
        suppressTrailingClick = false;
        if (ev.button !== 0 || ev.pointerType === 'touch' || ev.shiftKey) return;
        if (ev.target instanceof Element && ev.target.closest('button, input')) return;
        ev.stopPropagation();

        startKnowledgeDrag({
          ev,
          primaryKind: 'comment',
          primaryId: cm.id,
          primaryEl: frameEl,
        });
      });
      stageEl.appendChild(frameEl);

      if (pendingRenameCommentId && pendingRenameCommentId === cm.id) {
        onConsumedPendingRename?.();
        queueMicrotask(() => startInlineRename(frameEl, cm));
      }
    }
  }

  function renderKnowledgePanel(panelEl: HTMLElement): boolean {
    if (projectStore.selection.nodeId !== null || projectStore.selection.axisId !== null) {
      if (knowledgeStore.selectedNodeId !== null || knowledgeStore.selectedCommentId !== null) {
        knowledgeStore.select(null);
      }
      return false;
    }

    const cat = knowledgeStore.activeCategory();

    // 1. 资料库备注组属性面板
    const cmId = knowledgeStore.selectedCommentId;
    if (cmId) {
      const cm = cat.comments.find((c) => c.id === cmId);
      if (cm) {
        const theme = projectStore.viewState.theme;
        const choices = colorChoicesForTheme(theme);
        const labels = colorLabelsForTheme(theme);

        const titleInput = h('input', {
          class: 'input',
          type: 'text',
          value: cm.title,
          placeholder: '备注组标题',
          oninput: (ev: Event) => {
            const val = (ev.target as HTMLInputElement).value;
            knowledgeStore.updateComment(cat.id, cm.id, { title: val });
            const titleEl = document.querySelector<HTMLElement>(
              `.freeform-comment[data-comment-id="${escAttr(cm.id)}"] .freeform-comment-title`
            );
            if (titleEl) titleEl.textContent = val || '备注';
          },
        });

        const swatches = h(
          'div',
          { class: 'swatches' },
          choices.map((val, idx) =>
            h('button', {
              class: `swatch${cm.color === val ? ' is-active' : ''}${val ? '' : ' swatch-auto'}`,
              type: 'button',
              title: val ? (labels[idx] ?? val) : '默认蓝灰',
              style: { '--swatch': val || '#64748b' },
              onclick: () => {
                knowledgeStore.updateComment(cat.id, cm.id, { color: val });
                onRefreshWorkbench();
                onKnowledgeSelectionChanged(null);
              },
            })
          )
        );

        clear(panelEl);
        panelEl.appendChild(
          h('div', { class: 'panel-inner comment-panel' }, [
            h('div', { class: 'knowledge-panel-badge' }, `资料库 · ${cat.title} · 备注组（${cm.nodeIds.length}）`),
            h('h2', { class: 'panel-title' }, '编辑资料库备注组'),
            h('label', { class: 'field' }, [h('span', { class: 'field-label' }, '备注标题'), titleInput]),
            h('div', { class: 'field' }, [h('span', { class: 'field-label' }, '备注框配色'), swatches]),
            h('div', { class: 'panel-footer' }, [
              h(
                'button',
                {
                  class: 'btn',
                  type: 'button',
                  onclick: () => {
                    knowledgeStore.dissolveComment(cat.id, cm.id);
                    toast.show('已解散备注框（组内资料卡片已保留）');
                    onRefreshWorkbench();
                    onKnowledgeSelectionChanged(null);
                  },
                },
                '解散备注框（保留卡片）'
              ),
              h(
                'button',
                {
                  class: 'btn btn-danger',
                  type: 'button',
                  onclick: () => {
                    knowledgeStore.deleteCommentWithNodes(cat.id, cm.id);
                    toast.show('已删除备注组及组内资料卡片');
                    onRefreshWorkbench();
                    onKnowledgeSelectionChanged(null);
                  },
                },
                '删除备注组及卡片'
              ),
            ]),
          ])
        );
        return true;
      }
    }

    // 2. 资料库多选卡片汇总面板
    if (knowledgeStore.selectedNodeIds.length > 1) {
      const selIds = knowledgeStore.selectedNodeIds;
      clear(panelEl);
      panelEl.appendChild(
        h('div', { class: 'panel-inner knowledge-panel' }, [
          h('div', { class: 'knowledge-panel-badge' }, `资料库 · ${cat.title}`),
          h('h2', { class: 'panel-title' }, `已选中 ${selIds.length} 张资料卡片`),
          h('p', { class: 'panel-hint' }, '可直接拖动整批卡片，或按 C 键聚拢为蓝图备注组。'),
          h('div', { class: 'knowledge-panel-actions' }, [
            h(
              'button',
              {
                class: 'btn btn-danger',
                type: 'button',
                onclick: () => {
                  knowledgeStore.deleteNodes(selIds);
                  onRefreshWorkbench();
                  onKnowledgeSelectionChanged(null);
                },
              },
              `删除这 ${selIds.length} 张卡片`
            ),
          ]),
        ])
      );
      return true;
    }

    // 3. 单张资料卡片编辑面板
    const nid = knowledgeStore.selectedNodeId;
    if (!nid || !hasOwn(knowledgeStore.data.nodes, nid)) return false;
    const node = knowledgeStore.data.nodes[nid]!;

    const titleInput = h('input', {
      class: 'input',
      type: 'text',
      value: node.title,
      placeholder: '资料卡片标题',
      oninput: (ev: Event) => {
        knowledgeStore.setField(nid, 'title', (ev.target as HTMLInputElement).value);
        patchCardDom(nid);
      },
    });
    const bodyArea = h(
      'textarea',
      {
        class: 'input textarea',
        rows: 8,
        placeholder: '灵感详情、设定笔记或参考资料…',
        oninput: (ev: Event) => {
          knowledgeStore.setField(nid, 'body', (ev.target as HTMLTextAreaElement).value);
          patchCardDom(nid);
        },
      },
      node.body
    );

    const fileInput = h('input', {
      type: 'file',
      accept: 'image/*',
      style: { display: 'none' },
      onchange: (ev: Event) => {
        const input = ev.currentTarget as HTMLInputElement;
        const file = input.files?.[0];
        input.value = '';
        if (!file) return;
        void file.arrayBuffer().then((buf) => {
          const bytes = new Uint8Array(buf);
          const aid = uid('ka');
          const mime = file.type || guessMime(file.name);
          const extMatch = file.name.match(/\.([a-zA-Z0-9]+)$/);
          const fileExt = extMatch?.[1]?.toLowerCase() || 'bin';
          knowledgeAssets.adopt(aid, bytes, mime);
          knowledgeStore.addAsset(
            {
              id: aid,
              name: file.name,
              mime,
              mode: 'embed',
              path: '',
              file: `assets/${aid}.${fileExt}`,
            },
            nid
          );
          onRefreshWorkbench();
          onKnowledgeSelectionChanged(nid);
        });
      },
    }) as HTMLInputElement;

    const previewThumbs = node.media
      .map((m) => {
        const url = knowledgeAssets.urlOf(m.asset);
        const asset = hasOwn(knowledgeStore.data.assets, m.asset) ? knowledgeStore.data.assets[m.asset] : undefined;
        if (!url || !asset || mediaKind(asset.mime) !== 'image') return null;
        return h('img', { class: 'knowledge-panel-thumb', src: url, alt: m.caption || asset.name });
      })
      .filter((x): x is HTMLImageElement => x !== null);

    clear(panelEl);
    panelEl.appendChild(
      h('div', { class: 'panel-inner knowledge-panel' }, [
        h('div', { class: 'knowledge-panel-badge' }, `资料库 · ${cat.title}`),
        h('h2', { class: 'panel-title' }, '编辑资料卡片'),
        h('label', { class: 'field' }, [h('span', { class: 'field-label' }, '标题'), titleInput]),
        h('label', { class: 'field' }, [h('span', { class: 'field-label' }, '正文'), bodyArea]),
        h('div', { class: 'knowledge-panel-media' }, [
          previewThumbs.length > 0 ? h('div', { class: 'knowledge-panel-thumbs' }, previewThumbs) : null,
          h(
            'button',
            {
              class: 'btn btn-small',
              type: 'button',
              onclick: () => fileInput.click(),
            },
            '＋ 添加图片'
          ),
          fileInput,
        ]),
        h('div', { class: 'knowledge-panel-actions' }, [
          h(
            'button',
            {
              class: 'btn btn-primary',
              type: 'button',
              onclick: () => cloneKnowledgeToProject(nid),
            },
            '复制到当前项目'
          ),
          h(
            'button',
            {
              class: 'btn btn-danger',
              type: 'button',
              onclick: () => {
                knowledgeStore.deleteNode(nid);
                onRefreshWorkbench();
                onKnowledgeSelectionChanged(null);
              },
            },
            '删除卡片'
          ),
        ]),
      ])
    );
    return true;
  }

  const adapter: KnowledgeWorkbenchAdapter = {
    getCount: () => knowledgeStore.totalRootCount(),
    getSelectedNodeId: () => knowledgeStore.selectedNodeId,
    getSelectedNodeIds: () => knowledgeStore.selectedNodeIds,
    getSelectedCommentId: () => knowledgeStore.selectedCommentId,
    getSelectedCommentIds: () => knowledgeStore.selectedCommentIds,
    getActiveCategoryRootIds: () => [...knowledgeStore.activeCategory().rootIds],
    getActiveCategoryComments: () => [...knowledgeStore.activeCategory().comments],
    selectNodes: (ids, primaryId, keepComments) => {
      knowledgeStore.selectNodes(ids, primaryId, { keepComments });
    },
    selectComment: (commentId, additive) => {
      knowledgeStore.selectComment(commentId, { additive });
    },
    selectComments: (ids, keepNodes) => {
      knowledgeStore.selectComments(ids, { keepNodes });
    },
    openCreateCategoryDialog: () => {
      void promptCategoryTitle('新建资料库分类', '', '例如：人物设定、灵感碎片、历史资料').then((val) => {
        if (val) {
          knowledgeStore.addCategory(val);
          onRefreshWorkbench();
        }
      });
    },
    renderToolbarExtra,
    renderBoard,
    addNode: (pos) => {
      const id = knowledgeStore.addNode(undefined, pos);
      projectStore.select(null);
      onRefreshWorkbench();
      onKnowledgeSelectionChanged(id);
      return id;
    },
    createCommentFromSelection: (stageEl, containerWidth) => {
      return adapter.executeCommentAction(stageEl, containerWidth, 'auto', null, 0);
    },
    executeCommentAction: (
      stageEl: HTMLElement,
      containerWidth: number,
      action: CommentCreateResolvedAction,
      parentCommentId: string | null,
      ancestorDepth: number
    ) => {
      const cat = knowledgeStore.activeCategory();
      const forest = analyzeCommentForest(cat.comments);
      const selNodes = knowledgeStore.selectedNodeIds.filter((id) => cat.rootIds.includes(id));
      const selComments = knowledgeStore.selectedCommentIds.filter((id) => forest.byId.has(id));
      const boxMap = new Map<string, RectBox>();
      for (const b of measureKnowledgeItems(stageEl)) boxMap.set(b.id, b);

      projectStore.select(null);

      if (action === 'join' && selComments.length === 1 && selNodes.length > 0) {
        const targetCm = forest.byId.get(selComments[0]!);
        if (!targetCm) return null;
        const mergedDirectNodes = Array.from(new Set([...targetCm.nodeIds, ...selNodes]));
        const gathered = computeMacroGatherPositions({
          nodeBoxes: boxMap,
          comments: cat.comments,
          targetNodeIds: mergedDirectNodes,
          targetCommentIds: targetCm.childCommentIds ?? [],
          parentCommentId: targetCm.id,
          containerWidth,
          ancestorDepth: (forest.depthOfComment.get(targetCm.id) ?? 0) + 1,
          insideExistingFrame: true,
        });
        const ok = knowledgeStore.reparentItems(cat.id, {
          nodeIds: selNodes,
          targetParentCommentId: targetCm.id,
          positions: gathered,
        });
        if (ok) {
          knowledgeStore.selectComment(targetCm.id);
          toast.show(`已将 ${selNodes.length} 张资料卡片加入备注组「${targetCm.title || '备注'}」`);
          return targetCm.id;
        }
        return null;
      }

      if (action === 'merge') {
        const allLeafNodes: string[] = [];
        const seenLeaf = new Set<string>();
        const dissolveIds: string[] = [];
        for (const cid of selComments) {
          for (const subC of forest.subtreeCommentIds.get(cid) ?? [cid]) dissolveIds.push(subC);
          for (const nid of forest.subtreeNodeIds.get(cid) ?? []) {
            if (!seenLeaf.has(nid)) {
              seenLeaf.add(nid);
              allLeafNodes.push(nid);
            }
          }
        }
        for (const nid of selNodes) {
          if (!seenLeaf.has(nid)) {
            seenLeaf.add(nid);
            allLeafNodes.push(nid);
          }
        }
        if (allLeafNodes.length === 0) return null;
        const selectedBoxes = allLeafNodes
          .map((id) => boxMap.get(id))
          .filter((b): b is RectBox => Boolean(b));
        const dissolveSet = new Set(dissolveIds);
        const obstacles = [
          ...measureKnowledgeItems(stageEl, seenLeaf),
          ...measureKnowledgeCommentFrames(stageEl, dissolveSet),
        ];
        const minFramePos: FreeformPos = {
          x: 16 + ancestorDepth * COMMENT_PAD_X,
          y: 16 + ancestorDepth * COMMENT_PAD_TOP,
        };
        const gathered = computeCommentGatherPositions(selectedBoxes, obstacles, containerWidth, minFramePos);
        const cid = knowledgeStore.createComment(cat.id, allLeafNodes, gathered, '备注', '', {
          parentCommentId,
          dissolveCommentIds: dissolveIds,
        });
        if (cid) toast.show(`已将 ${allLeafNodes.length} 张资料卡片重新组合并添加备注组`);
        return cid;
      }

      if (selNodes.length === 0 && selComments.length === 0) return null;
      const gathered = computeMacroGatherPositions({
        nodeBoxes: boxMap,
        comments: cat.comments,
        targetNodeIds: selNodes,
        targetCommentIds: selComments,
        parentCommentId,
        containerWidth,
        ancestorDepth: ancestorDepth + 1,
      });
      const cid = knowledgeStore.createComment(cat.id, selNodes, gathered, '备注', '', {
        childCommentIds: selComments,
        parentCommentId,
      });
      if (cid) {
        toast.show(
          selComments.length > 0
            ? '已在所选资料项外层套上新备注组'
            : `已将 ${selNodes.length} 张资料卡片聚拢为备注组`
        );
      }
      return cid;
    },
    dissolveSelectedComment: () => {
      const cmId = knowledgeStore.selectedCommentId;
      if (!cmId) return false;
      return knowledgeStore.dissolveComment(knowledgeStore.activeCategory().id, cmId);
    },
    dissolveSelectedComments: () => {
      const cmIds = knowledgeStore.selectedCommentIds;
      if (cmIds.length === 0) return false;
      return knowledgeStore.dissolveComments(knowledgeStore.activeCategory().id, cmIds);
    },
    autoTidy: (stageEl, containerWidth) => {
      const cat = knowledgeStore.activeCategory();
      const cards = cat.rootIds.map((id) => {
        const el = stageEl.querySelector<HTMLElement>(`.knowledge-item[data-knowledge-node-id="${escAttr(id)}"]`);
        return {
          id,
          width: el ? Math.max(el.offsetWidth, 140) : 190,
          height: el ? Math.max(el.offsetHeight, 56) : 84,
        };
      });
      knowledgeStore.setPositions(
        cat.id,
        computeAutoTidyWithComments(cards, cat.comments, containerWidth, 24, 20)
      );
      onRefreshWorkbench();
    },
    onDropFromProject: (nodeIds, pos) => {
      nodeIds.forEach((id, idx) => {
        saveNodeToKnowledge(id, undefined, { x: pos.x + idx * 24, y: pos.y + idx * 24 });
      });
    },
  };

  function destroy(): void {
    activeDragCleanup?.();
    activeDragCleanup = null;
    window.removeEventListener('pagehide', onPageExit);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    if (hasPendingSave || saveTimer !== null) {
      void flushSave();
    }
    unsub();
  }

  return {
    adapter,
    saveNodeToKnowledge,
    cloneKnowledgeToProject,
    renderKnowledgePanel,
    destroy,
  };
}
