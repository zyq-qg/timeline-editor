import {
  COMMENT_PAD_TOP,
  COMMENT_PAD_X,
  GLOBAL_UNFILED_ID,
  analyzeCommentForest,
  branchColor,
  colorChoicesForTheme,
  colorLabelsForTheme,
  computeAllCommentBounds,
  computeAutoTidyWithComments,
  computeCommentBounds,
  computeCommentGatherPositions,
  computeFreeformSnap,
  computeMacroGatherPositions,
  findNextFreeSlot,
  hasOwn,
  validateSameLevelSelection,
  type FreeformComment,
  type FreeformPos,
  type RectBox,
  type SnapGuideLine,
  type TimelineStore,
} from '../../core/index.ts';
import { clear, h, isEditableTarget, svgEl } from '../dom.ts';
import {
  directCardOf,
  patchNodeCard,
  renderNodeItem,
  type NodeCardContext,
} from '../canvas/node-card.ts';
import type { InlineRenameApi } from '../canvas/rename.ts';
import type { UnfiledResizerApi } from '../shell/unfiled-resizer.ts';
import type {
  AssetRuntimeProvider,
  ContextMenuApi,
  DialogApi,
  ToastApi,
  UiActionHooks,
} from '../types.ts';

export type UnfiledScope = 'page' | 'global' | 'knowledge';

export type CommentCreateTriggerMode = 'ask' | 'wrap' | 'mergeOrJoin';
export type CommentCreateResolvedAction = 'auto' | 'wrap' | 'merge' | 'join';

export interface KnowledgeWorkbenchAdapter {
  getCount(): number;
  getSelectedNodeId(): string | null;
  getSelectedNodeIds(): string[];
  getSelectedCommentId(): string | null;
  getSelectedCommentIds(): string[];
  getActiveCategoryRootIds(): string[];
  getActiveCategoryComments(): readonly FreeformComment[];
  selectNodes(ids: readonly string[], primaryId?: string | null, keepComments?: boolean): void;
  selectComment(commentId: string | null, additive?: boolean): void;
  selectComments(ids: readonly string[], keepNodes?: boolean): void;
  openCreateCategoryDialog(): void;
  renderToolbarExtra(): HTMLElement | null;
  renderBoard(
    stageEl: HTMLElement,
    guidesEl: SVGSVGElement,
    boardEl: HTMLElement,
    onSelect: (id: string | null) => void,
    pendingRenameCommentId?: string | null,
    onConsumedPendingRename?: () => void,
    onDragStateChange?: (active: boolean) => void
  ): void;
  addNode(pos?: FreeformPos): string | null;
  createCommentFromSelection(stageEl: HTMLElement, containerWidth: number): string | null;
  executeCommentAction(
    stageEl: HTMLElement,
    containerWidth: number,
    action: CommentCreateResolvedAction,
    parentCommentId: string | null,
    ancestorDepth: number
  ): string | null;
  dissolveSelectedComment(): boolean;
  dissolveSelectedComments(): boolean;
  autoTidy(stageEl: HTMLElement, containerWidth: number): void;
  onDropFromProject?(nodeIds: readonly string[], pos: FreeformPos): void;
}

export interface UnfiledWorkbenchOptions {
  workbenchEl: HTMLElement;
  canvasEl: HTMLElement;
  store: TimelineStore;
  assets: AssetRuntimeProvider;
  rename: InlineRenameApi;
  resizer: UnfiledResizerApi | null;
  hooks: Pick<UiActionHooks, 'onFollowLink' | 'onOpenMediaPreview' | 'onOpenNodeContextMenu'>;
  menu?: ContextMenuApi;
  dialog?: DialogApi;
  toast?: ToastApi;
  onSelectionSync?: () => void;
  onPanelRefresh?: () => void;
  onCrossDropToCanvas?: (nodeIds: readonly string[], clientX: number, clientY: number) => boolean;
}

export interface UnfiledWorkbenchApi {
  render(): void;
  patchNode(nodeId: string): boolean;
  syncSelectionClasses(fromSelectEvent?: boolean): void;
  setScope(scope: UnfiledScope, expand?: boolean): void;
  getScope(): UnfiledScope;
  getActiveContainerId(): string;
  getSelectedComment(): { containerId: string; comment: FreeformComment } | null;
  getSelectedCommentIds(): string[];
  selectComments(ids: readonly string[], keepNodes?: boolean): void;
  clearSelectedComment(): void;
  renderCommentPanel(panelEl: HTMLElement): boolean;
  createCommentFromSelection(mode?: CommentCreateTriggerMode): string | null;
  findCommentContainingNode(nodeId: string): { containerId: string; comment: FreeformComment } | null;
  removeNodesFromComment(nodeIds: readonly string[]): boolean;
  revealNode(nodeId: string): boolean;
  addNodeInActiveScope(): string | null;
  autoTidyActiveScope(): void;
  flushInlineRename?(): boolean;
  setKnowledgeAdapter(adapter: KnowledgeWorkbenchAdapter | null): void;
  /** 将画布上的节点拖放到下方自由画板（坐标为视口 clientX/clientY） */
  acceptProjectDrop(nodeIds: readonly string[], clientX: number, clientY: number): boolean;
  clearDropHighlight(): void;
  setDropHover(active: boolean, clientX?: number, clientY?: number): void;
  destroy(): void;
}

/**
 * 画布正下方的 2D 自由画板（当前页 / 项目全局 / 跨项目资料库）：
 * - 实时测量异形卡片真实宽高，Pointer Events 稳定拖拽并支持多选整组拖拽 + 6 轴智能磁吸对齐线；
 * - 空白处拉框多选（Marquee）+ Space/中键抓手平移；
 * - UE 蓝图风格备注组（自动聚拢不相邻选中节点、整体拖动磁吸、外框动态包裹、快捷键 C 创建、Delete 默认仅解散不删节点）。
 */
export function createUnfiledWorkbench(opts: UnfiledWorkbenchOptions): UnfiledWorkbenchApi {
  const { workbenchEl, canvasEl, store, assets, rename, resizer, hooks, menu, dialog, toast } = opts;

  let scope: UnfiledScope = 'page';
  let knowledgeAdapter: KnowledgeWorkbenchAdapter | null = null;
  let hoverExpandTimer: ReturnType<typeof setTimeout> | null = null;
  let selectedCommentIds: string[] = [];
  let pendingRenameCommentId: string | null = null;
  let suppressTrailingClick = false;
  let lastPointerAdditive = false;
  let isDraggingFreeform = false;
  let deferredRender = false;
  let activeDragCleanup: (() => void) | null = null;
  let activeDragCancel: (() => void) | null = null;
  let activeInlineRenameCommit: (() => boolean) | null = null;
  let boardPointerDownHandler: ((ev: PointerEvent) => void) | null = null;
  let preserveCommentOnSelectNull = false;

  function selectStoreNullKeepingComment(): void {
    preserveCommentOnSelectNull = true;
    try {
      store.select(null);
    } finally {
      preserveCommentOnSelectNull = false;
    }
  }

  function escAttr(val: string): string {
    return typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
      ? CSS.escape(val)
      : val.replace(/["\\\r\n]/g, '\\$&');
  }

  function parseCoord(raw: string, fallback: number): number {
    const n = parseFloat(raw);
    return Number.isFinite(n) ? n : fallback;
  }

  function flushInlineRename(): boolean {
    const fn = activeInlineRenameCommit;
    if (!fn) return false;
    activeInlineRenameCommit = null;
    return fn();
  }

  function armTrailingClickSuppression(): void {
    suppressTrailingClick = true;
    setTimeout(() => {
      suppressTrailingClick = false;
    }, 0);
  }

  const onCapturePointerDown = (ev: PointerEvent): void => {
    suppressTrailingClick = false;
    lastPointerAdditive = ev.ctrlKey || ev.metaKey || ev.shiftKey;
  };
  workbenchEl.addEventListener('pointerdown', onCapturePointerDown, true);

  function setFreeformDragging(active: boolean): void {
    isDraggingFreeform = active;
    document.body.classList.toggle('is-dragging-freeform', active);
    if (!active && deferredRender) {
      deferredRender = false;
      render();
    }
  }

  const nodeElMap = new Map<string, HTMLLIElement>();
  const cardCtx: NodeCardContext = {
    store,
    assets,
    hooks,
    rename,
    nodeElMap,
    onScheduleConnectors: () => {},
  };

  let headerEl: HTMLElement | null = null;
  let extraBarEl: HTMLElement | null = null;
  let boardEl: HTMLElement | null = null;
  let stageEl: HTMLElement | null = null;
  let guidesEl: SVGSVGElement | null = null;
  let scopePageBtn: HTMLButtonElement | null = null;
  let scopeGlobalBtn: HTMLButtonElement | null = null;
  let scopeKnowledgeBtn: HTMLButtonElement | null = null;
  let commentBtn: HTMLButtonElement | null = null;

  // 空白处框选与抓手平移状态
  let spaceDown = false;
  let boardMode: 'none' | 'pan' | 'marquee' = 'none';
  let boardPointerId = -1;
  let boardStartX = 0;
  let boardStartY = 0;
  let boardStartScrollLeft = 0;
  let boardStartScrollTop = 0;
  let marqueeActive = false;
  let marqueeAdditive = false;
  let marqueeBaseIds: string[] = [];
  let marqueeBaseCommentIds: string[] = [];
  let marqueeStartCommentId: string | null = null;
  let marqueeBox: HTMLDivElement | null = null;

  function removeMarqueeBox(): void {
    if (marqueeBox && marqueeBox.parentNode) {
      marqueeBox.parentNode.removeChild(marqueeBox);
    }
    marqueeBox = null;
  }

  function applyProjectSelection(ids: readonly string[]): void {
    if (ids.length === 0) {
      if (store.selection.nodeIds.length > 0 || store.selection.nodeId || store.selection.axisId) {
        if (selectedCommentIds.length > 0) selectStoreNullKeepingComment();
        else store.select(null);
      }
      return;
    }
    store.selectMany(ids);
  }

  function getActiveContainerId(): string {
    if (scope === 'global') return GLOBAL_UNFILED_ID;
    return store.unfiledId(store.activePage().id);
  }

  function getScopeData(): {
    ids: readonly string[];
    posMap: Record<string, FreeformPos>;
    comments: readonly FreeformComment[];
    containerId: string;
  } {
    if (scope === 'global') {
      return {
        ids: store.content.globalUnfiled ?? [],
        posMap: store.content.globalUnfiledPos ?? {},
        comments: store.content.globalUnfiledComments ?? [],
        containerId: GLOBAL_UNFILED_ID,
      };
    }
    const page = store.activePage();
    return {
      ids: page.unfiled,
      posMap: page.unfiledPos ?? {},
      comments: page.unfiledComments ?? [],
      containerId: store.unfiledId(page.id),
    };
  }

  function getSelectedComment(): { containerId: string; comment: FreeformComment } | null {
    if (scope === 'knowledge' || selectedCommentIds.length !== 1) return null;
    if (getSelectedBoardNodeIds().length > 0) return null;
    const cid = selectedCommentIds[0]!;
    const { comments, containerId } = getScopeData();
    const found = comments.find((c) => c.id === cid);
    if (!found) {
      selectedCommentIds = [];
      return null;
    }
    return { containerId, comment: found };
  }

  function getSelectedBoardCommentIds(): string[] {
    if (scope === 'knowledge') {
      return knowledgeAdapter?.getSelectedCommentIds() ?? [];
    }
    const { comments } = getScopeData();
    const valid = new Set(comments.map((c) => c.id));
    selectedCommentIds = selectedCommentIds.filter((id) => valid.has(id));
    return [...selectedCommentIds];
  }

  function clearSelectedComment(): void {
    if (selectedCommentIds.length > 0) {
      selectedCommentIds = [];
      syncCommentSelectionClasses();
    }
  }

  function selectComment(commentId: string | null, additive = false): void {
    if (!commentId) {
      clearSelectedComment();
      opts.onPanelRefresh?.();
      return;
    }
    if (additive) {
      if (selectedCommentIds.includes(commentId)) {
        selectedCommentIds = selectedCommentIds.filter((id) => id !== commentId);
      } else {
        selectedCommentIds = [...selectedCommentIds, commentId];
      }
      knowledgeAdapter?.selectComment(null);
    } else {
      selectedCommentIds = [commentId];
      if (store.selection.nodeId !== null || store.selection.axisId !== null) {
        selectStoreNullKeepingComment();
      }
      knowledgeAdapter?.selectComment(null);
    }
    syncCommentSelectionClasses();
    opts.onPanelRefresh?.();
  }

  function selectComments(ids: readonly string[], keepNodes = false): void {
    if (scope === 'knowledge' && knowledgeAdapter) {
      knowledgeAdapter.selectComments(ids, keepNodes);
      render();
      opts.onPanelRefresh?.();
      return;
    }
    const { comments } = getScopeData();
    const valid = new Set(comments.map((c) => c.id));
    selectedCommentIds = Array.from(new Set(ids)).filter((id) => valid.has(id));
    if (!keepNodes && selectedCommentIds.length > 0) {
      if (store.selection.nodeId !== null || store.selection.axisId !== null) {
        selectStoreNullKeepingComment();
      }
    }
    syncCommentSelectionClasses();
    opts.onPanelRefresh?.();
  }

  function syncCommentSelectionClasses(): void {
    if (!stageEl) return;
    const selSet = new Set(selectedCommentIds);
    const frames = stageEl.querySelectorAll<HTMLElement>(':scope > .freeform-comment');
    for (let i = 0; i < frames.length; i++) {
      const el = frames[i]!;
      const cid = el.dataset.commentId || '';
      el.classList.toggle('is-selected', Boolean(cid && selSet.has(cid)));
    }
  }

  function ensureScaffold(): void {
    if (headerEl && boardEl && stageEl && guidesEl) return;

    scopePageBtn = h(
      'button',
      {
        class: 'seg-btn unfiled-scope-btn is-active',
        type: 'button',
        dataset: { scope: 'page' },
        onclick: () => setScope('page', true),
      },
      '当前页 (0)'
    ) as HTMLButtonElement;

    scopeGlobalBtn = h(
      'button',
      {
        class: 'seg-btn unfiled-scope-btn',
        type: 'button',
        dataset: { scope: 'global' },
        onclick: () => setScope('global', true),
      },
      '项目全局 (0)'
    ) as HTMLButtonElement;

    scopeKnowledgeBtn = h(
      'button',
      {
        class: 'seg-btn unfiled-scope-btn',
        type: 'button',
        dataset: { scope: 'knowledge' },
        hidden: true,
        onclick: () => setScope('knowledge', true),
      },
      '资料库 (0)'
    ) as HTMLButtonElement;

    commentBtn = h(
      'button',
      {
        class: 'btn btn-small',
        type: 'button',
        'data-action': 'comment-unfiled',
        title: '为选中的画板节点或备注组添加备注（C 询问 / Shift+C 外层套组 / Alt+C 合并或加入）',
        onclick: () => {
          createCommentFromSelection('ask');
        },
      },
      '＋ 添加备注'
    ) as HTMLButtonElement;

    headerEl = h('div', { class: 'unfiled-header' }, [
      h('div', { class: 'unfiled-header-left' }, [
        h('span', { class: 'unfiled-label' }, '自由画板'),
        h('span', { class: 'seg unfiled-scope-seg', role: 'tablist', 'aria-label': '自由画板作用域' }, [
          scopePageBtn,
          scopeGlobalBtn,
          scopeKnowledgeBtn,
        ]),
      ]),
      h('div', { class: 'unfiled-header-actions' }, [
        h(
          'button',
          {
            class: 'btn btn-small btn-primary',
            type: 'button',
            'data-action': 'add-unfiled',
            title: '在当前自由画板新建节点',
            onclick: () => {
              addNodeInActiveScope();
            },
          },
          '＋ 新建节点'
        ),
        commentBtn,
        h(
          'button',
          {
            class: 'btn btn-small',
            type: 'button',
            'data-action': 'tidy-unfiled',
            title: '按实际卡片尺寸自动对齐整理排布（保持备注组完整）',
            onclick: () => {
              autoTidyActiveScope();
            },
          },
          '自动整理'
        ),
      ]),
    ]);

    extraBarEl = h('div', { class: 'unfiled-extra-bar', hidden: true });
    guidesEl = svgEl('svg', { class: 'unfiled-guides', 'aria-hidden': 'true' });
    stageEl = h('div', { class: 'unfiled-stage' }, [guidesEl]);
    // 禁止原生 HTML5 dragstart 在自由画板内抢占 Pointer Events 导致 pointercancel
    stageEl.addEventListener('dragstart', (ev: DragEvent) => {
      ev.preventDefault();
    });
    // 禁止在画板卡片标题/空白区拖动时触发浏览器跨节点文字选区
    stageEl.addEventListener('selectstart', (ev: Event) => {
      if (isDraggingFreeform) {
        ev.preventDefault();
        return;
      }
      const target = ev.target instanceof Element ? ev.target : null;
      if (target && target.closest('input, textarea, .node-body')) return;
      ev.preventDefault();
    });
    // 拖拽移动刚结束时抑制同帧合成 click，避免多选整组拖拽后误退化为单选；新 pointerdown 会立即解除
    stageEl.addEventListener(
      'click',
      (ev: MouseEvent) => {
        if (suppressTrailingClick) {
          suppressTrailingClick = false;
          ev.stopPropagation();
          ev.preventDefault();
        }
      },
      true
    );

    boardEl = h(
      'div',
      {
        class: 'unfiled-board',
        onclick: (ev: MouseEvent) => {
          if (suppressTrailingClick) {
            suppressTrailingClick = false;
            return;
          }
          if (
            ev.target instanceof Element &&
            ev.target.closest('.unfiled-item, .node-card, .freeform-comment, button, a, input, textarea, select')
          ) {
            return;
          }
          clearSelectedComment();
          if (scope === 'knowledge') {
            knowledgeAdapter?.selectNodes([]);
            knowledgeAdapter?.selectComment(null);
            render();
            opts.onPanelRefresh?.();
          } else {
            store.select(null);
            opts.onPanelRefresh?.();
          }
        },
        oncontextmenu: (ev: MouseEvent) => {
          if (!menu || !boardEl) return;
          if (
            ev.target instanceof Element &&
            ev.target.closest('.unfiled-item, .node-card, .freeform-comment, button, a, input, textarea, select')
          ) {
            return;
          }
          ev.preventDefault();
          ev.stopPropagation();

          const rect = boardEl.getBoundingClientRect();
          const dropPos: FreeformPos = {
            x: Math.max(16, Math.round(ev.clientX - rect.left + boardEl.scrollLeft)),
            y: Math.max(16, Math.round(ev.clientY - rect.top + boardEl.scrollTop)),
          };

          if (scope === 'knowledge' && knowledgeAdapter) {
            const catRoots = knowledgeAdapter.getActiveCategoryRootIds();
            const selCount =
              knowledgeAdapter.getSelectedNodeIds().length +
              knowledgeAdapter.getSelectedCommentIds().length;
            menu.open(ev.clientX, ev.clientY, [
              {
                label: '在此处新建资料卡片',
                onClick: () => {
                  knowledgeAdapter?.addNode(dropPos);
                  render();
                },
              },
              {
                label: '新建资料库分类…',
                onClick: () => {
                  knowledgeAdapter?.openCreateCategoryDialog();
                },
              },
              { separator: true },
              {
                label: `全选当前分类卡片 (${catRoots.length})`,
                disabled: catRoots.length === 0,
                onClick: () => {
                  store.select(null);
                  knowledgeAdapter?.selectNodes(catRoots);
                  render();
                  opts.onPanelRefresh?.();
                },
              },
              {
                label: '为选中项添加备注组',
                hint: 'C',
                disabled: selCount === 0,
                onClick: () => {
                  createCommentFromSelection('ask');
                },
              },
              {
                label: '在外层套上一个组',
                hint: 'Shift+C',
                disabled: selCount === 0,
                onClick: () => {
                  createCommentFromSelection('wrap');
                },
              },
              {
                label: '合并重组 / 加入组',
                hint: 'Alt+C',
                disabled: selCount === 0,
                onClick: () => {
                  createCommentFromSelection('mergeOrJoin');
                },
              },
              {
                label: '自动整理排布',
                disabled: catRoots.length === 0,
                onClick: () => {
                  autoTidyActiveScope();
                },
              },
              { separator: true },
              {
                label: '收起自由画板',
                disabled: !resizer,
                onClick: () => {
                  resizer?.setCollapsed(true);
                },
              },
            ]);
            return;
          }

          const { ids, containerId } = getScopeData();
          const selBoardIds = getSelectedBoardNodeIds();
          const selBoardCommentIds = getSelectedBoardCommentIds();
          const hasAnySel = selBoardIds.length + selBoardCommentIds.length > 0;
          menu.open(ev.clientX, ev.clientY, [
            {
              label: scope === 'global' ? '在此处新建全局节点' : '在此处新建节点',
              onClick: () => {
                if (scope === 'global') store.addGlobalUnfiled(dropPos);
                else store.addUnfiled(store.activePage().id, dropPos);
                render();
              },
            },
            {
              label: '在此处粘贴',
              hint: 'Ctrl+V',
              disabled: !store.clipboard,
              onClick: () => {
                const res = store.paste({ containerId, dropPos });
                if (res && res.roots.length > 0) {
                  toast?.show(`已粘贴 ${res.roots.length} 个节点到自由画板`);
                }
              },
            },
            { separator: true },
            {
              label: `全选当前画板节点 (${ids.length})`,
              disabled: ids.length === 0,
              onClick: () => {
                clearSelectedComment();
                applyProjectSelection(ids);
              },
            },
            {
              label: '为选中项添加备注组',
              hint: 'C',
              disabled: !hasAnySel,
              onClick: () => {
                createCommentFromSelection('ask');
              },
            },
            {
              label: '在外层套上一个组',
              hint: 'Shift+C',
              disabled: !hasAnySel,
              onClick: () => {
                createCommentFromSelection('wrap');
              },
            },
            {
              label: '合并重组 / 加入组',
              hint: 'Alt+C',
              disabled: !hasAnySel,
              onClick: () => {
                createCommentFromSelection('mergeOrJoin');
              },
            },
            {
              label: '自动整理排布',
              disabled: ids.length === 0,
              onClick: () => {
                autoTidyActiveScope();
              },
            },
            { separator: true },
            {
              label: '收起自由画板',
              disabled: !resizer,
              onClick: () => {
                resizer?.setCollapsed(true);
              },
            },
          ]);
        },
      },
      [stageEl]
    );

    attachBoardMarqueeAndPan(boardEl);

    clear(workbenchEl);
    workbenchEl.append(headerEl, extraBarEl, boardEl);
  }

  function updateMarqueeHit(clientX: number, clientY: number): void {
    if (!stageEl) return;
    const left = Math.min(boardStartX, clientX);
    const top = Math.min(boardStartY, clientY);
    const right = Math.max(boardStartX, clientX);
    const bottom = Math.max(boardStartY, clientY);

    if (!marqueeBox) {
      marqueeBox = h('div', { class: 'canvas-marquee', 'aria-hidden': 'true' }) as HTMLDivElement;
      document.body.appendChild(marqueeBox);
    }
    marqueeBox.style.left = `${Math.round(left)}px`;
    marqueeBox.style.top = `${Math.round(top)}px`;
    marqueeBox.style.width = `${Math.max(1, Math.round(right - left))}px`;
    marqueeBox.style.height = `${Math.max(1, Math.round(bottom - top))}px`;

    const activeComments =
      scope === 'knowledge'
        ? (knowledgeAdapter?.getActiveCategoryComments() ?? [])
        : getScopeData().comments;
    const forest = analyzeCommentForest(activeComments);

    // 排除起点所在的祖先备注框（例如按住 Shift 在某组内部拉框选子项时，不把该外框自身当成被框选对象）
    const excludedStartAncestors = new Set<string>();
    let curStart: string | undefined = marqueeStartCommentId ?? undefined;
    while (curStart) {
      excludedStartAncestors.add(curStart);
      curStart = forest.parentOfComment.get(curStart);
    }

    // 完整包住某个备注组时，将该备注组作为整体单元选中，不再重复散选其内部子孙
    const hitComments: string[] = marqueeAdditive ? [...marqueeBaseCommentIds] : [];
    const seenComments = new Set<string>(hitComments);
    const frames = stageEl.querySelectorAll<HTMLElement>(':scope > .freeform-comment');
    for (let i = 0; i < frames.length; i++) {
      const frame = frames[i]!;
      const cid = frame.dataset.commentId || '';
      if (!cid || seenComments.has(cid) || excludedStartAncestors.has(cid)) continue;
      const r = frame.getBoundingClientRect();
      if (r.left >= left && r.right <= right && r.top >= top && r.bottom <= bottom) {
        seenComments.add(cid);
        hitComments.push(cid);
      }
    }

    // 去重：若某外框已被选中，剥离其后代子组与后代叶子节点
    const coveredByComments = new Set<string>();
    const coveredNodesByComments = new Set<string>();
    const topHitComments: string[] = [];
    for (const cid of hitComments) {
      let hasSelectedAncestor = false;
      let p = forest.parentOfComment.get(cid);
      while (p) {
        if (seenComments.has(p)) {
          hasSelectedAncestor = true;
          break;
        }
        p = forest.parentOfComment.get(p);
      }
      if (hasSelectedAncestor) continue;
      topHitComments.push(cid);
      for (const sc of forest.subtreeCommentIds.get(cid) ?? []) coveredByComments.add(sc);
      for (const sn of forest.subtreeNodeIds.get(cid) ?? []) coveredNodesByComments.add(sn);
    }

    const hit: string[] = marqueeAdditive
      ? marqueeBaseIds.filter((id) => !coveredNodesByComments.has(id))
      : [];
    const seen = new Set<string>(hit);

    if (scope === 'knowledge') {
      const items = stageEl.querySelectorAll<HTMLElement>(':scope > .knowledge-item');
      for (let i = 0; i < items.length; i++) {
        const item = items[i]!;
        const nid = item.dataset.knowledgeNodeId;
        if (!nid || seen.has(nid) || coveredNodesByComments.has(nid)) continue;
        const r = item.getBoundingClientRect();
        if (r.right >= left && r.left <= right && r.bottom >= top && r.top <= bottom) {
          seen.add(nid);
          hit.push(nid);
        }
      }
      store.select(null);
      knowledgeAdapter?.selectNodes(hit, hit[0] ?? null, true);
      knowledgeAdapter?.selectComments(topHitComments, true);
      for (let i = 0; i < items.length; i++) {
        const item = items[i]!;
        const nid = item.dataset.knowledgeNodeId || '';
        const card = item.querySelector<HTMLElement>('.knowledge-card');
        if (card) {
          card.classList.toggle('is-selected', seen.has(nid));
          card.classList.toggle('is-primary', hit[0] === nid);
        }
      }
      const cmSelSet = new Set(topHitComments);
      for (let i = 0; i < frames.length; i++) {
        const f = frames[i]!;
        f.classList.toggle('is-selected', cmSelSet.has(f.dataset.commentId || ''));
      }
      return;
    }

    const items = stageEl.querySelectorAll<HTMLElement>(':scope > .unfiled-item[data-unfiled-node-id]');
    for (let i = 0; i < items.length; i++) {
      const item = items[i]!;
      const nid = item.dataset.unfiledNodeId;
      if (!nid || seen.has(nid) || coveredNodesByComments.has(nid)) continue;
      const r = item.getBoundingClientRect();
      if (r.right >= left && r.left <= right && r.bottom >= top && r.top <= bottom) {
        seen.add(nid);
        hit.push(nid);
      }
    }
    selectedCommentIds = topHitComments;
    lastPointerAdditive = true;
    applyProjectSelection(hit);
    syncCommentSelectionClasses();
  }

  function attachBoardMarqueeAndPan(board: HTMLElement): void {
    const onDown = (ev: PointerEvent): void => {
      if (ev.pointerType !== 'mouse') return;
      const target = ev.target instanceof Element ? ev.target : null;

      if (ev.button === 1 || (ev.button === 0 && spaceDown)) {
        if (ev.button === 0 && target?.closest('input, textarea, select')) return;
        ev.preventDefault();
        boardMode = 'pan';
        boardPointerId = ev.pointerId;
        boardStartX = ev.clientX;
        boardStartY = ev.clientY;
        boardStartScrollLeft = board.scrollLeft;
        boardStartScrollTop = board.scrollTop;
        board.classList.add('is-panning');
        try {
          board.setPointerCapture(ev.pointerId);
        } catch {
          /* 忽略 */
        }
        return;
      }

      if (ev.button !== 0) return;
      if (
        target &&
        target.closest('.unfiled-item, .node-card, .freeform-comment-head, .freeform-comment-input, button, a, input, textarea, select')
      ) {
        return;
      }
      const startCommentEl = target ? target.closest<HTMLElement>('.freeform-comment') : null;
      // 若点在备注框底板内，由备注框自身的整组拖拽处理器接管（除非按住 Shift 强制框选）
      if (startCommentEl && !ev.shiftKey) {
        return;
      }

      boardMode = 'marquee';
      boardPointerId = ev.pointerId;
      boardStartX = ev.clientX;
      boardStartY = ev.clientY;
      marqueeActive = false;
      marqueeStartCommentId = startCommentEl?.dataset.commentId || null;
      marqueeAdditive = ev.ctrlKey || ev.metaKey || ev.shiftKey;
      marqueeBaseIds = marqueeAdditive
        ? scope === 'knowledge'
          ? (knowledgeAdapter?.getSelectedNodeIds() ?? [])
          : store.selectedIds().filter((id) => getScopeData().ids.includes(id))
        : [];
      marqueeBaseCommentIds = marqueeAdditive ? getSelectedBoardCommentIds() : [];
    };

    boardPointerDownHandler = onDown;
    board.addEventListener('pointerdown', onDown);
  }

  function onGlobalPointerMove(ev: PointerEvent): void {
    if (boardMode === 'none' || ev.pointerId !== boardPointerId || !boardEl) return;
    if (boardMode === 'pan') {
      ev.preventDefault();
      boardEl.scrollLeft = Math.max(0, boardStartScrollLeft - (ev.clientX - boardStartX));
      boardEl.scrollTop = Math.max(0, boardStartScrollTop - (ev.clientY - boardStartY));
      return;
    }
    if (boardMode === 'marquee') {
      if (!marqueeActive && Math.hypot(ev.clientX - boardStartX, ev.clientY - boardStartY) < 6) {
        return;
      }
      marqueeActive = true;
      ev.preventDefault();
      // 接近画板边缘时平滑滚屏
      const br = boardEl.getBoundingClientRect();
      if (ev.clientX > br.right - 24) boardEl.scrollLeft += 12;
      else if (ev.clientX < br.left + 24) boardEl.scrollLeft = Math.max(0, boardEl.scrollLeft - 12);
      if (ev.clientY > br.bottom - 24) boardEl.scrollTop += 12;
      else if (ev.clientY < br.top + 24) boardEl.scrollTop = Math.max(0, boardEl.scrollTop - 12);
      updateMarqueeHit(ev.clientX, ev.clientY);
    }
  }

  function onGlobalPointerUp(ev: PointerEvent): void {
    if (boardMode === 'none' || ev.pointerId !== boardPointerId) return;
    if (boardMode === 'pan' && boardEl) {
      boardEl.classList.remove('is-panning');
      armTrailingClickSuppression();
      try {
        boardEl.releasePointerCapture(ev.pointerId);
      } catch {
        /* 忽略 */
      }
    } else if (boardMode === 'marquee' && marqueeActive) {
      armTrailingClickSuppression();
      removeMarqueeBox();
      if (scope === 'knowledge') {
        opts.onSelectionSync?.();
        opts.onPanelRefresh?.();
      }
    }
    boardMode = 'none';
    boardPointerId = -1;
    marqueeActive = false;
  }

  function onGlobalKeyDown(ev: KeyboardEvent): void {
    if (isEditableTarget(ev.target)) return;
    if (dialog && dialog.openCount > 0) return;
    if (menu && menu.isOpen) return;
    if (ev.code === 'Space' && !ev.repeat && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
      ev.preventDefault();
      spaceDown = true;
      boardEl?.classList.add('is-pan-ready');
      return;
    }
    if (ev.key === 'Escape' && activeDragCancel) {
      ev.preventDefault();
      activeDragCancel();
      return;
    }
    if (
      ev.target instanceof Element &&
      ev.target.closest('button, a, [role="button"], [role="separator"]')
    ) {
      return;
    }

    // 快捷键 C（询问/智能）、Shift+C（外层套组）、Alt+C（合并重组 / 加入组）
    const isCKey = ev.key === 'c' || ev.key === 'C' || ev.code === 'KeyC';
    if (!ev.repeat && !ev.ctrlKey && !ev.metaKey && isCKey) {
      const hasBoardSel =
        getSelectedBoardNodeIds().length > 0 || getSelectedBoardCommentIds().length > 0;
      if (hasBoardSel && resizer && !resizer.getState().collapsed) {
        if (!ev.altKey && !ev.shiftKey) {
          ev.preventDefault();
          createCommentFromSelection('ask');
          return;
        }
        if (ev.shiftKey && !ev.altKey) {
          ev.preventDefault();
          createCommentFromSelection('wrap');
          return;
        }
        if (ev.altKey && !ev.shiftKey) {
          ev.preventDefault();
          createCommentFromSelection('mergeOrJoin');
          return;
        }
      }
    }

    // Delete / Backspace：仅选中备注框时默认仅解散备注框、保留组内节点（同 UE 蓝图安全习惯）
    if (!ev.defaultPrevented && (ev.key === 'Delete' || ev.key === 'Backspace')) {
      if (
        scope === 'knowledge' &&
        (knowledgeAdapter?.getSelectedCommentIds().length ?? 0) > 0 &&
        (knowledgeAdapter?.getSelectedNodeIds().length ?? 0) === 0
      ) {
        ev.preventDefault();
        if (knowledgeAdapter!.dissolveSelectedComments()) {
          toast?.show('已解散备注框（组内资料卡片已保留）');
          render();
          opts.onPanelRefresh?.();
        }
        return;
      }
      const selCmIds = getSelectedBoardCommentIds();
      if (selCmIds.length > 0 && getSelectedBoardNodeIds().length === 0) {
        ev.preventDefault();
        const { containerId } = getScopeData();
        if (store.dissolveUnfiledComments(containerId, selCmIds)) {
          selectedCommentIds = [];
          toast?.show('已解散备注框（组内节点已保留）');
          opts.onPanelRefresh?.();
        }
      }
    }
  }

  function onGlobalKeyUp(ev: KeyboardEvent): void {
    if (ev.code === 'Space') {
      spaceDown = false;
      boardEl?.classList.remove('is-pan-ready');
    }
  }

  function onWindowBlur(): void {
    spaceDown = false;
    boardEl?.classList.remove('is-pan-ready', 'is-panning');
    removeMarqueeBox();
    boardMode = 'none';
    boardPointerId = -1;
    marqueeActive = false;
    activeDragCancel?.();
  }

  window.addEventListener('pointermove', onGlobalPointerMove);
  window.addEventListener('pointerup', onGlobalPointerUp);
  window.addEventListener('pointercancel', onGlobalPointerUp);
  window.addEventListener('keydown', onGlobalKeyDown);
  window.addEventListener('keyup', onGlobalKeyUp);
  window.addEventListener('blur', onWindowBlur);

  function renderGuides(guides: readonly SnapGuideLine[]): void {
    if (!guidesEl || !stageEl) return;
    clear(guidesEl);
    if (guides.length === 0) return;
    const w = Math.max(stageEl.scrollWidth, stageEl.clientWidth, 1);
    const hPx = Math.max(stageEl.scrollHeight, stageEl.clientHeight, 1);
    guidesEl.setAttribute('viewBox', `0 0 ${w} ${hPx}`);
    guidesEl.style.width = `${w}px`;
    guidesEl.style.height = `${hPx}px`;

    for (const g of guides) {
      const attrs =
        g.orientation === 'v'
          ? {
              x1: String(g.coord + 0.5),
              y1: String(Math.max(0, g.from)),
              x2: String(g.coord + 0.5),
              y2: String(Math.max(0, g.to)),
              class: `snap-guide snap-guide-${g.kind}`,
            }
          : {
              x1: String(Math.max(0, g.from)),
              y1: String(g.coord + 0.5),
              x2: String(Math.max(0, g.to)),
              y2: String(g.coord + 0.5),
              class: `snap-guide snap-guide-${g.kind}`,
            };
      guidesEl.appendChild(svgEl('line', attrs));
    }
  }

  function measureItemBoxes(excludeIds?: ReadonlySet<string>): RectBox[] {
    if (!stageEl) return [];
    const boxes: RectBox[] = [];
    const items = stageEl.querySelectorAll<HTMLElement>(':scope > .unfiled-item[data-unfiled-node-id]');
    for (let i = 0; i < items.length; i++) {
      const el = items[i]!;
      const id = el.dataset.unfiledNodeId || '';
      if (!id || excludeIds?.has(id)) continue;
      const x = parseFloat(el.style.left) || el.offsetLeft || 0;
      const y = parseFloat(el.style.top) || el.offsetTop || 0;
      boxes.push({
        id,
        x,
        y,
        width: Math.max(el.offsetWidth, 120),
        height: Math.max(el.offsetHeight, 44),
      });
    }
    return boxes;
  }

  function measureCommentFrameBoxes(excludeCommentIds?: ReadonlySet<string>): RectBox[] {
    if (!stageEl) return [];
    const boxes: RectBox[] = [];
    const frames = stageEl.querySelectorAll<HTMLElement>(':scope > .freeform-comment');
    for (let i = 0; i < frames.length; i++) {
      const el = frames[i]!;
      const id = el.dataset.commentId || '';
      if (!id || excludeCommentIds?.has(id)) continue;
      boxes.push({
        id: `cm:${id}`,
        x: parseFloat(el.style.left) || 0,
        y: parseFloat(el.style.top) || 0,
        width: Math.max(parseFloat(el.style.width) || el.offsetWidth, 180),
        height: Math.max(parseFloat(el.style.height) || el.offsetHeight, 80),
      });
    }
    return boxes;
  }

  interface InitialCommentSnapshot {
    id: string;
    x: number;
    y: number;
    width: number;
    height: number;
    depth: number;
  }

  function snapshotCommentFrames(comments: readonly FreeformComment[]): InitialCommentSnapshot[] {
    if (!stageEl) return [];
    const forest = analyzeCommentForest(comments);
    const out: InitialCommentSnapshot[] = [];
    const frames = stageEl.querySelectorAll<HTMLElement>(':scope > .freeform-comment');
    for (let i = 0; i < frames.length; i++) {
      const el = frames[i]!;
      const id = el.dataset.commentId || '';
      if (!id) continue;
      out.push({
        id,
        x: parseFloat(el.style.left) || 0,
        y: parseFloat(el.style.top) || 0,
        width: Math.max(parseFloat(el.style.width) || el.offsetWidth, 180),
        height: Math.max(parseFloat(el.style.height) || el.offsetHeight, 80),
        depth: forest.depthOfComment.get(id) ?? 0,
      });
    }
    // 深度从大到小排序（最内层优先命中）
    out.sort((a, b) => b.depth - a.depth);
    return out;
  }

  function hitSnapshotCommentAt(
    snapshots: readonly InitialCommentSnapshot[],
    cx: number,
    cy: number,
    excludedCommentIds: ReadonlySet<string>
  ): string | null {
    for (const s of snapshots) {
      if (excludedCommentIds.has(s.id)) continue;
      if (cx >= s.x && cx <= s.x + s.width && cy >= s.y && cy <= s.y + s.height) {
        return s.id;
      }
    }
    return null;
  }

  function syncCommentBoxesDom(optsSync?: {
    excludeNodeIds?: ReadonlySet<string>;
    excludeCommentIds?: ReadonlySet<string>;
  }): void {
    if (!stageEl || scope === 'knowledge') return;
    const { comments } = getScopeData();
    const boxById = new Map<string, RectBox>();
    for (const b of measureItemBoxes(optsSync?.excludeNodeIds)) boxById.set(b.id, b);
    const forest = analyzeCommentForest(comments);
    const boundsMap = computeAllCommentBounds(boxById, comments, forest);

    for (const cm of comments) {
      if (optsSync?.excludeCommentIds?.has(cm.id)) continue;
      const frame = stageEl.querySelector<HTMLElement>(
        `:scope > .freeform-comment[data-comment-id="${escAttr(cm.id)}"]`
      );
      if (!frame) continue;
      const bounds = boundsMap.get(cm.id);
      if (!bounds) continue;
      frame.style.left = `${bounds.x}px`;
      frame.style.top = `${bounds.y}px`;
      frame.style.width = `${bounds.width}px`;
      frame.style.height = `${bounds.height}px`;
    }
  }

  function syncStageSize(): void {
    if (!stageEl || !boardEl) return;
    let maxX = boardEl.clientWidth || 640;
    let maxY = Math.max(boardEl.clientHeight || 160, 140);
    const items = stageEl.querySelectorAll<HTMLElement>(':scope > .unfiled-item, :scope > .freeform-comment');
    for (let i = 0; i < items.length; i++) {
      const el = items[i]!;
      const right = (parseFloat(el.style.left) || 0) + Math.max(el.offsetWidth, parseFloat(el.style.width) || 0) + 48;
      const bottom = (parseFloat(el.style.top) || 0) + Math.max(el.offsetHeight, parseFloat(el.style.height) || 0) + 48;
      if (right > maxX) maxX = right;
      if (bottom > maxY) maxY = bottom;
    }
    stageEl.style.width = `${Math.ceil(maxX)}px`;
    stageEl.style.height = `${Math.ceil(maxY)}px`;
    if (guidesEl) {
      guidesEl.setAttribute('viewBox', `0 0 ${Math.ceil(maxX)} ${Math.ceil(maxY)}`);
      guidesEl.style.width = `${Math.ceil(maxX)}px`;
      guidesEl.style.height = `${Math.ceil(maxY)}px`;
    }
  }

  function getSelectedBoardNodeIds(): string[] {
    if (scope === 'knowledge') {
      return knowledgeAdapter?.getSelectedNodeIds() ?? [];
    }
    const { ids } = getScopeData();
    const set = new Set(ids);
    return store.selectedIds().filter((id) => set.has(id));
  }

  function setCommentDragFeedback(dropIntoId: string | null, dragOutFromId: string | null): void {
    if (!stageEl) return;
    const frames = stageEl.querySelectorAll<HTMLElement>(':scope > .freeform-comment');
    for (let i = 0; i < frames.length; i++) {
      const el = frames[i]!;
      const cid = el.dataset.commentId || '';
      el.classList.toggle('is-drop-into', Boolean(dropIntoId && cid === dropIntoId));
      el.classList.toggle('is-drag-out', Boolean(dragOutFromId && cid === dragOutFromId));
    }
  }

  /**
   * 统一自由画板拖拽引擎（同时服务于节点卡片与备注组框）：
   * - 支持单节点/多选节点、单组/多选组、组+节点混合多选同步拖拽；
   * - 拖拽开始时快照各备注组静态外框，精确支持“组外节点/组拖入组中”与“组内节点/组拖出”；
   * - 拖拽至上方主画布时支持跨区落入时间轴。
   */
  function startFreeformDrag(params: {
    ev: PointerEvent;
    containerId: string;
    primaryKind: 'node' | 'comment';
    primaryId: string;
    primaryEl: HTMLElement;
  }): void {
    if (!stageEl) return;
    activeDragCleanup?.();

    const { ev, containerId, primaryKind, primaryId, primaryEl } = params;
    const { comments } = getScopeData();
    const forest = analyzeCommentForest(comments);
    const snapshots = snapshotCommentFrames(comments);

    const selNodes = getSelectedBoardNodeIds();
    const selComments = getSelectedBoardCommentIds();
    const isPrimarySelected =
      primaryKind === 'node' ? selNodes.includes(primaryId) : selComments.includes(primaryId);
    const totalSel = selNodes.length + selComments.length;

    let movingCommentIds: string[];
    let movingNodeIds: string[];

    if (isPrimarySelected && totalSel > 1) {
      // 剥离被同时选中的外层组所覆盖的后代子组与后代叶子节点
      const selCmSet = new Set(selComments);
      movingCommentIds = selComments.filter((cid) => {
        let p = forest.parentOfComment.get(cid);
        while (p) {
          if (selCmSet.has(p)) return false;
          p = forest.parentOfComment.get(p);
        }
        return true;
      });
      const coveredNodes = new Set<string>();
      for (const cid of movingCommentIds) {
        for (const nid of forest.subtreeNodeIds.get(cid) ?? []) coveredNodes.add(nid);
      }
      movingNodeIds = selNodes.filter((nid) => !coveredNodes.has(nid));
    } else if (primaryKind === 'comment') {
      movingCommentIds = [primaryId];
      movingNodeIds = [];
    } else {
      movingCommentIds = [];
      movingNodeIds = [primaryId];
    }

    // 所有移动的备注组（含其全部后代子组）与全部移动的叶子节点
    const movingSubtreeCommentIds = new Set<string>();
    const movingLeafNodeIds: string[] = [];
    const movingLeafSet = new Set<string>();
    for (const cid of movingCommentIds) {
      for (const sc of forest.subtreeCommentIds.get(cid) ?? [cid]) {
        movingSubtreeCommentIds.add(sc);
      }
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

    // 只有当所有移动顶层单元共享同一初始父组时，才启用整体拖入/拖出重挂；否则仅平移坐标
    const unitParents = new Set<string | null>();
    for (const nid of movingNodeIds) unitParents.add(forest.parentOfNode.get(nid) ?? null);
    for (const cid of movingCommentIds) unitParents.add(forest.parentOfComment.get(cid) ?? null);
    const canReparent = unitParents.size <= 1;

    // 收集节点与备注框初始几何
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
          : stageEl.querySelector<HTMLElement>(`:scope > .unfiled-item[data-unfiled-node-id="${escAttr(nid)}"]`);
      if (!el) continue;
      const ox = parseCoord(el.style.left, Number.isFinite(el.offsetLeft) ? el.offsetLeft : 20);
      const oy = parseCoord(el.style.top, Number.isFinite(el.offsetTop) ? el.offsetTop : 20);
      const ow = Math.max(el.offsetWidth, 120);
      const oh = Math.max(el.offsetHeight, 44);
      movingNodeEls.set(nid, el);
      nodeOrigins.set(nid, { x: ox, y: oy });
      if (ox < minX) minX = ox;
      if (oy < minY) minY = oy;
      if (ox + ow > maxR) maxR = ox + ow;
      if (oy + oh > maxB) maxB = oy + oh;
    }

    for (const cid of movingSubtreeCommentIds) {
      const el =
        primaryKind === 'comment' && cid === primaryId
          ? primaryEl
          : stageEl.querySelector<HTMLElement>(`:scope > .freeform-comment[data-comment-id="${escAttr(cid)}"]`);
      if (!el) continue;
      const fx = parseCoord(el.style.left, 8);
      const fy = parseCoord(el.style.top, 8);
      const fw = Math.max(parseCoord(el.style.width, el.offsetWidth), 180);
      const fh = Math.max(parseCoord(el.style.height, el.offsetHeight), 80);
      movingFrameEls.set(cid, el);
      frameOrigins.set(cid, { x: fx, y: fy, width: fw, height: fh });
      if (fx < minX) minX = fx;
      if (fy < minY) minY = fy;
      if (fx + fw > maxR) maxR = fx + fw;
      if (fy + fh > maxB) maxB = fy + fh;
    }

    const groupOriginBox = {
      x: Number.isFinite(minX) ? minX : 16,
      y: Number.isFinite(minY) ? minY : 16,
      width: Math.max(120, maxR - minX),
      height: Math.max(44, maxB - minY),
    };
    const primaryOriginBox =
      primaryKind === 'comment'
        ? (frameOrigins.get(primaryId) ?? groupOriginBox)
        : (() => {
            const o = nodeOrigins.get(primaryId) ?? { x: 20, y: 20 };
            return {
              x: o.x,
              y: o.y,
              width: Math.max(primaryEl.offsetWidth, 120),
              height: Math.max(primaryEl.offsetHeight, 44),
            };
          })();

    // 计算对齐参照物时排除自身、自身子树以及直接父级祖先框（防自吸附抖动）
    const snapExcludedComments = new Set<string>(movingSubtreeCommentIds);
    let anc: string | undefined = primaryInitialParentId ?? undefined;
    while (anc) {
      snapExcludedComments.add(anc);
      anc = forest.parentOfComment.get(anc);
    }

    const pointerId = ev.pointerId;
    const startX = ev.clientX;
    const startY = ev.clientY;
    const startScrollLeft = boardEl?.scrollLeft ?? 0;
    const startScrollTop = boardEl?.scrollTop ?? 0;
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
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (capturedPointer) {
        capturedPointer = false;
        primaryEl.removeEventListener('lostpointercapture', onLostCapture);
        try {
          if (primaryEl.hasPointerCapture?.(pointerId)) {
            primaryEl.releasePointerCapture(pointerId);
          }
        } catch {
          /* 忽略 */
        }
      }
      if (activeDragCleanup === cleanupListeners) activeDragCleanup = null;
      if (activeDragCancel === cancelDrag) activeDragCancel = null;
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
      syncCommentBoxesDom();
      syncStageSize();
    };

    const onMove = (moveEv: PointerEvent): void => {
      if (moveEv.pointerId !== pointerId) return;
      const scrollDx = (boardEl?.scrollLeft ?? 0) - startScrollLeft;
      const scrollDy = (boardEl?.scrollTop ?? 0) - startScrollTop;
      const rawDx = moveEv.clientX - startX + scrollDx;
      const rawDy = moveEv.clientY - startY + scrollDy;
      if (!moved && Math.hypot(rawDx, rawDy) < 4) return;
      if (!moved) {
        moved = true;
        if (primaryKind === 'node' && !store.selectedIds().includes(primaryId)) {
          store.select(primaryId);
        }
        try {
          primaryEl.setPointerCapture?.(pointerId);
          capturedPointer = true;
          primaryEl.addEventListener('lostpointercapture', onLostCapture);
        } catch {
          /* 忽略 */
        }
        setFreeformDragging(true);
        try {
          window.getSelection()?.removeAllRanges();
        } catch {
          /* 忽略 */
        }
        for (const el of movingNodeEls.values()) el.classList.add('is-dragging-freeform');
        for (const el of movingFrameEls.values()) el.classList.add('is-dragging-freeform');
      }
      moveEv.preventDefault();

      const canvasRect = canvasEl.getBoundingClientRect();
      const insideCanvas =
        moveEv.clientX >= canvasRect.left &&
        moveEv.clientX <= canvasRect.right &&
        moveEv.clientY >= canvasRect.top &&
        moveEv.clientY <= canvasRect.bottom;
      canvasEl.classList.toggle('is-drop-from-unfiled', insideCanvas);

      const peers = [
        ...measureItemBoxes(movingLeafSet),
        ...measureCommentFrameBoxes(snapExcludedComments),
      ];
      const minPad = primaryKind === 'comment' ? 8 : 16;
      const snap = computeFreeformSnap(
        {
          x: groupOriginBox.x + rawDx,
          y: groupOriginBox.y + rawDy,
          width: groupOriginBox.width,
          height: groupOriginBox.height,
        },
        peers,
        { disableSnap: moveEv.altKey, minPad }
      );

      // 保持多选/整组内部相对位置不变形，统一约束整体不越出画板左上边界
      const minEffDx = minPad - groupOriginBox.x;
      const minEffDy = minPad - groupOriginBox.y;
      const effDx = Math.max(minEffDx, snap.x - groupOriginBox.x);
      const effDy = Math.max(minEffDy, snap.y - groupOriginBox.y);
      lastDelta = { dx: effDx, dy: effDy };

      for (const [id, el] of movingNodeEls) {
        const o = nodeOrigins.get(id)!;
        el.style.left = `${Math.max(16, Math.round(o.x + effDx))}px`;
        el.style.top = `${Math.max(16, Math.round(o.y + effDy))}px`;
      }
      for (const [cid, el] of movingFrameEls) {
        const o = frameOrigins.get(cid)!;
        el.style.left = `${Math.max(8, Math.round(o.x + effDx))}px`;
        el.style.top = `${Math.max(8, Math.round(o.y + effDy))}px`;
      }

      if (!insideCanvas && canReparent && !moveEv.altKey) {
        const cx = primaryOriginBox.x + effDx + primaryOriginBox.width / 2;
        const cy = primaryOriginBox.y + effDy + primaryOriginBox.height / 2;
        hoverTargetParentId = hitSnapshotCommentAt(snapshots, cx, cy, movingSubtreeCommentIds);
      } else {
        hoverTargetParentId = primaryInitialParentId;
      }

      const isChangingParent = canReparent && hoverTargetParentId !== primaryInitialParentId;
      setCommentDragFeedback(
        isChangingParent ? hoverTargetParentId : null,
        isChangingParent ? primaryInitialParentId : null
      );

      // 若正在脱离旧父组，则旧父组仅包裹静止剩余成员，让用户直观看到节点/子组被拖出
      syncCommentBoxesDom({
        excludeNodeIds: isChangingParent ? movingLeafSet : undefined,
        excludeCommentIds: movingSubtreeCommentIds,
      });
      renderGuides(insideCanvas ? [] : snap.guides);
      syncStageSize();
    };

    const finishDrag = (isCancel: boolean, clientX: number, clientY: number): void => {
      cleanupListeners();
      const wasMoved = moved;
      const finalTargetParentId = hoverTargetParentId;
      moved = false;
      for (const el of movingNodeEls.values()) el.classList.remove('is-dragging-freeform');
      for (const el of movingFrameEls.values()) el.classList.remove('is-dragging-freeform');
      canvasEl.classList.remove('is-drop-from-unfiled');
      setCommentDragFeedback(null, null);
      renderGuides([]);
      if (!wasMoved) {
        if (isDraggingFreeform) {
          isDraggingFreeform = false;
          document.body.classList.remove('is-dragging-freeform');
        }
        return;
      }

      armTrailingClickSuppression();

      const canvasRect = canvasEl.getBoundingClientRect();
      const droppedOnCanvas =
        !isCancel &&
        clientX >= canvasRect.left &&
        clientX <= canvasRect.right &&
        clientY >= canvasRect.top &&
        clientY <= canvasRect.bottom;

      isDraggingFreeform = false;
      document.body.classList.remove('is-dragging-freeform');

      if (isCancel) {
        revertPreview();
        if (deferredRender) {
          deferredRender = false;
          render();
        }
        return;
      }

      if (droppedOnCanvas && opts.onCrossDropToCanvas && movingLeafNodeIds.length > 0) {
        const accepted = opts.onCrossDropToCanvas(movingLeafNodeIds, clientX, clientY);
        if (accepted) {
          deferredRender = false;
          return;
        }
      }

      // 计算最终叶子节点坐标，并确保嵌套层级顶部留白充足防标题重叠
      const targetParentDepth =
        finalTargetParentId === null
          ? 0
          : (forest.depthOfComment.get(finalTargetParentId) ?? 0) + 1;
      const selfSubtreeExtraDepth =
        movingCommentIds.length > 0 ? 1 : 0;
      const minLeafX = 16 + (targetParentDepth + selfSubtreeExtraDepth) * COMMENT_PAD_X;
      const minLeafY = 16 + (targetParentDepth + selfSubtreeExtraDepth) * COMMENT_PAD_TOP;

      let rawMinLeafX = Infinity;
      let rawMinLeafY = Infinity;
      for (const o of nodeOrigins.values()) {
        const nx = Math.round(o.x + lastDelta.dx);
        const ny = Math.round(o.y + lastDelta.dy);
        if (nx < rawMinLeafX) rawMinLeafX = nx;
        if (ny < rawMinLeafY) rawMinLeafY = ny;
      }
      const padShiftX = Number.isFinite(rawMinLeafX) && rawMinLeafX < minLeafX ? minLeafX - rawMinLeafX : 0;
      const padShiftY = Number.isFinite(rawMinLeafY) && rawMinLeafY < minLeafY ? minLeafY - rawMinLeafY : 0;

      const nextPositions: Record<string, FreeformPos> = {};
      let changed = false;
      for (const [id, o] of nodeOrigins) {
        const nx = Math.max(16, Math.round(o.x + lastDelta.dx + padShiftX));
        const ny = Math.max(16, Math.round(o.y + lastDelta.dy + padShiftY));
        nextPositions[id] = { x: nx, y: ny };
        if (nx !== o.x || ny !== o.y) changed = true;
      }

      const reparentChanged = canReparent && finalTargetParentId !== primaryInitialParentId;
      if (reparentChanged) {
        deferredRender = false;
        store.reparentUnfiledItems(containerId, {
          nodeIds: movingNodeIds,
          commentIds: movingCommentIds,
          targetParentCommentId: finalTargetParentId,
          positions: changed ? nextPositions : undefined,
          label: finalTargetParentId ? '移入备注组' : '移出备注组',
        });
        toast?.show(finalTargetParentId ? '已移入备注组' : '已移出备注组');
      } else if (changed) {
        deferredRender = false;
        store.setUnfiledPositions(containerId, nextPositions);
      } else if (deferredRender) {
        deferredRender = false;
        render();
      }
    };

    const onUp = (upEv: PointerEvent): void => {
      if (upEv.pointerId !== pointerId) return;
      finishDrag(upEv.type === 'pointercancel', upEv.clientX, upEv.clientY);
    };

    const cancelDrag = (): void => {
      finishDrag(true, 0, 0);
    };

    const onLostCapture = (lcEv: PointerEvent): void => {
      if (lcEv.pointerId !== pointerId) return;
      if (lostCaptureTimer !== null) return;
      // Chromium 在正常松手/跨元素时可能先于 window pointerup 触发 lostpointercapture；
      // 延迟一拍执行取消清理，若随后到达 pointerup 则正常提交并清除此定时器。
      lostCaptureTimer = setTimeout(() => {
        lostCaptureTimer = null;
        finishDrag(true, 0, 0);
      }, 0);
    };

    activeDragCleanup = cleanupListeners;
    activeDragCancel = cancelDrag;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }

  function attachTouchLongPressDrag(
    el: HTMLElement,
    onTrigger: (ev: PointerEvent) => void
  ): void {
    const HOLD_MS = 280;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let pid: number | null = null;
    let sx = 0;
    let sy = 0;
    const touches = new Set<number>();

    const clearTimer = (): void => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      pid = null;
    };

    el.addEventListener('pointerdown', (ev: PointerEvent) => {
      if (ev.pointerType !== 'touch' && ev.pointerType !== 'pen') return;
      touches.add(ev.pointerId);
      if (touches.size > 1) {
        clearTimer();
        return;
      }
      if (
        ev.target instanceof Element &&
        ev.target.closest('button, a, input, textarea, select, .rename-input, .thumb')
      ) {
        return;
      }
      pid = ev.pointerId;
      sx = ev.clientX;
      sy = ev.clientY;
      const capturedEv = ev;
      clearTimer();
      pid = ev.pointerId;
      timer = setTimeout(() => {
        timer = null;
        if (pid === null || touches.size > 1) return;
        try {
          navigator.vibrate?.(12);
        } catch {
          /* 无震动支持 */
        }
        onTrigger(capturedEv);
      }, HOLD_MS);
    });

    el.addEventListener('pointermove', (ev: PointerEvent) => {
      if (pid === null || ev.pointerId !== pid) return;
      if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > 8) {
        clearTimer();
      }
    });

    const onEnd = (ev: PointerEvent): void => {
      touches.delete(ev.pointerId);
      if (pid === ev.pointerId) clearTimer();
    };
    el.addEventListener('pointerup', onEnd);
    el.addEventListener('pointercancel', onEnd);
  }

  function attachItemDrag(itemEl: HTMLElement, nodeId: string, containerId: string): void {
    const startNodeDrag = (ev: PointerEvent): void => {
      startFreeformDrag({
        ev,
        containerId,
        primaryKind: 'node',
        primaryId: nodeId,
        primaryEl: itemEl,
      });
    };

    const onDown = (ev: PointerEvent): void => {
      if (ev.button !== 0 || ev.pointerType === 'touch' || ev.pointerType === 'pen') return;
      if (spaceDown) return;
      if (
        ev.target instanceof Element &&
        ev.target.closest('button, a, input, textarea, select, .rename-input, .thumb')
      ) {
        return;
      }
      const rootCard = directCardOf(itemEl.querySelector('li.node'));
      if (rootCard && !rootCard.contains(ev.target as Node)) return;
      startNodeDrag(ev);
    };

    itemEl.addEventListener('pointerdown', onDown);
    attachTouchLongPressDrag(itemEl, (ev) => {
      const rootCard = directCardOf(itemEl.querySelector('li.node'));
      if (rootCard && !rootCard.contains(ev.target as Node)) return;
      startNodeDrag(ev);
    });
  }

  function startCommentInlineRename(
    frameEl: HTMLElement,
    containerId: string,
    comment: FreeformComment
  ): void {
    const titleEl = frameEl.querySelector<HTMLElement>('.freeform-comment-title');
    if (!titleEl || frameEl.querySelector('.freeform-comment-input')) return;

    const input = h('input', {
      class: 'freeform-comment-input',
      type: 'text',
      value: comment.title,
      placeholder: '输入备注标题…',
      onclick: (ev: MouseEvent) => ev.stopPropagation(),
      onpointerdown: (ev: PointerEvent) => ev.stopPropagation(),
    }) as HTMLInputElement;

    let committed = false;
    const finish = (save: boolean): boolean => {
      if (committed) return false;
      committed = true;
      if (activeInlineRenameCommit === commitRef) {
        activeInlineRenameCommit = null;
      }
      const next = input.value.trim() || '备注';
      input.remove();
      titleEl.hidden = false;
      if (save && next !== comment.title) {
        store.updateUnfiledComment(containerId, comment.id, { title: next });
        return true;
      }
      return false;
    };
    const commitRef = (): boolean => finish(true);
    activeInlineRenameCommit = commitRef;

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
  }

  function tidySingleCommentGroup(containerId: string, comment: FreeformComment): void {
    const { comments } = getScopeData();
    const boxMap = new Map<string, RectBox>();
    for (const b of measureItemBoxes()) boxMap.set(b.id, b);
    const forest = analyzeCommentForest(comments);
    const parentId = forest.parentOfComment.get(comment.id) ?? null;
    const positions = computeMacroGatherPositions({
      nodeBoxes: boxMap,
      comments,
      targetNodeIds: comment.nodeIds,
      targetCommentIds: comment.childCommentIds ?? [],
      parentCommentId: comment.id,
      containerWidth: boardEl?.clientWidth || 860,
      ancestorDepth: (forest.depthOfComment.get(comment.id) ?? 0) + 1,
      insideExistingFrame: true,
    });
    if (Object.keys(positions).length > 0) {
      store.setUnfiledPositions(containerId, positions);
    }
    void parentId;
  }

  function openCommentContextMenu(
    ev: MouseEvent,
    containerId: string,
    comment: FreeformComment,
    frameEl: HTMLElement
  ): void {
    if (!menu) return;
    ev.preventDefault();
    ev.stopPropagation();
    if (!selectedCommentIds.includes(comment.id)) {
      selectComment(comment.id, false);
    }
    const selCmIds = getSelectedBoardCommentIds();
    const selNodeIds = getSelectedBoardNodeIds();
    const isMultiOrMixed = selCmIds.length > 1 || (selCmIds.length >= 1 && selNodeIds.length >= 1);

    if (isMultiOrMixed) {
      const mergeLabel =
        selCmIds.length === 1 && selNodeIds.length > 0
          ? `将 ${selNodeIds.length} 个节点加入该组`
          : '重新组合并备注';
      menu.open(ev.clientX, ev.clientY, [
        {
          label: '在外面套上一个组',
          hint: 'Shift+C',
          onClick: () => createCommentFromSelection('wrap'),
        },
        {
          label: mergeLabel,
          hint: 'Alt+C',
          onClick: () => createCommentFromSelection('mergeOrJoin'),
        },
        { separator: true },
        {
          label: `解散选中的 ${selCmIds.length} 个备注框（保留节点）`,
          hint: 'Delete',
          onClick: () => {
            if (store.dissolveUnfiledComments(containerId, selCmIds)) {
              selectedCommentIds = [];
              toast?.show('已解散备注框（组内节点已保留）');
              opts.onPanelRefresh?.();
            }
          },
        },
      ]);
      return;
    }

    const { comments } = getScopeData();
    const forest = analyzeCommentForest(comments);
    const totalLeafNodes = forest.subtreeNodeIds.get(comment.id) ?? comment.nodeIds;
    const parentId = forest.parentOfComment.get(comment.id) ?? null;

    menu.open(ev.clientX, ev.clientY, [
      {
        label: '重命名备注',
        onClick: () => startCommentInlineRename(frameEl, containerId, comment),
      },
      {
        label: '在外层套上一个组',
        hint: 'Shift+C',
        onClick: () => createCommentFromSelection('wrap'),
      },
      ...(parentId
        ? [
            {
              label: '移出外层备注组',
              onClick: () => {
                store.reparentUnfiledItems(containerId, {
                  commentIds: [comment.id],
                  targetParentCommentId: forest.parentOfComment.get(parentId) ?? null,
                  label: '移出外层备注组',
                });
                toast?.show('已移出外层备注组');
              },
            },
          ]
        : []),
      {
        label: '整理组内排布',
        onClick: () => tidySingleCommentGroup(containerId, comment),
      },
      {
        label: `选中组内全部节点 (${totalLeafNodes.length})`,
        onClick: () => {
          clearSelectedComment();
          applyProjectSelection(totalLeafNodes);
        },
      },
      { separator: true },
      {
        label: '解散备注框（保留节点）',
        hint: 'Delete',
        onClick: () => {
          if (store.dissolveUnfiledComment(containerId, comment.id)) {
            selectedCommentIds = selectedCommentIds.filter((id) => id !== comment.id);
            toast?.show('已解散备注框（组内节点已保留）');
            opts.onPanelRefresh?.();
          }
        },
      },
      {
        label: `删除备注组及 ${totalLeafNodes.length} 个节点`,
        danger: true,
        onClick: () => {
          const doDelete = (): void => {
            store.deleteUnfiledCommentWithNodes(containerId, comment.id);
            selectedCommentIds = selectedCommentIds.filter((id) => id !== comment.id);
            toast?.show('已删除备注组及组内节点');
            opts.onPanelRefresh?.();
          };
          if (dialog) {
            void dialog
              .confirm({
                title: '删除备注组及组内节点',
                message: `确定删除备注组「${comment.title || '备注'}」及其包含的 ${totalLeafNodes.length} 个节点吗？按 Ctrl+Z 可撤销。`,
                okLabel: '删除',
                cancelLabel: '取消',
                danger: true,
              })
              .then((ok) => {
                if (ok) doDelete();
              });
          } else {
            doDelete();
          }
        },
      },
    ]);
  }

  function renderCommentFrames(
    containerId: string,
    comments: readonly FreeformComment[],
    placedBoxMap: ReadonlyMap<string, RectBox>
  ): void {
    if (!stageEl || comments.length === 0) return;

    const forest = analyzeCommentForest(comments);
    const boundsMap = computeAllCommentBounds(placedBoxMap, comments, forest);
    const selSet = new Set(selectedCommentIds);

    // 按前序（外框先于内框）渲染，并赋予逐层递增 z-index，确保内层子框可独立点击拖拽
    for (const cid of forest.preOrderIds) {
      const cm = forest.byId.get(cid);
      const bounds = boundsMap.get(cid);
      if (!cm || !bounds) continue;

      const depth = forest.depthOfComment.get(cid) ?? 0;
      const totalLeaves = (forest.subtreeNodeIds.get(cid) ?? cm.nodeIds).length;
      const subCount = (cm.childCommentIds ?? []).length;

      const titleSpan = h('span', { class: 'freeform-comment-title' }, cm.title || '备注');
      const countSpan = h(
        'span',
        { class: 'freeform-comment-count' },
        subCount > 0 ? `${subCount}组 · ${totalLeaves}` : String(totalLeaves)
      );
      const dissolveBtn = h(
        'button',
        {
          class: 'freeform-comment-close',
          type: 'button',
          title: '仅移除备注框（保留组内节点与子组）',
          'aria-label': '解散备注框',
          onpointerdown: (ev: PointerEvent) => ev.stopPropagation(),
          onclick: (ev: MouseEvent) => {
            ev.stopPropagation();
            if (store.dissolveUnfiledComment(containerId, cm.id)) {
              selectedCommentIds = selectedCommentIds.filter((id) => id !== cm.id);
              toast?.show('已解散备注框（组内节点已保留）');
              opts.onPanelRefresh?.();
            }
          },
        },
        '×'
      );

      const headEl = h(
        'div',
        {
          class: 'freeform-comment-head',
          title: '拖动移动备注组（可拖入/拖出其他组）；Ctrl 点击多选；双击重命名；右键更多操作',
          ondblclick: (ev: MouseEvent) => {
            ev.stopPropagation();
            startCommentInlineRename(frameEl, containerId, cm);
          },
        },
        [titleSpan, countSpan, dissolveBtn]
      );

      const frameEl = h(
        'div',
        {
          class: `freeform-comment${selSet.has(cm.id) ? ' is-selected' : ''}`,
          dataset: { commentId: cm.id, containerId, depth: String(depth) },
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
            selectComment(cm.id, ev.ctrlKey || ev.metaKey || ev.shiftKey);
          },
          oncontextmenu: (ev: MouseEvent) => {
            openCommentContextMenu(ev, containerId, cm, frameEl);
          },
        },
        [headEl]
      );

      frameEl.addEventListener('pointerdown', (ev: PointerEvent) => {
        if (ev.button !== 0 || ev.pointerType === 'touch' || ev.pointerType === 'pen' || spaceDown) return;
        if (ev.shiftKey) return;
        if (ev.target instanceof Element && ev.target.closest('button, input')) return;
        ev.stopPropagation();

        startFreeformDrag({
          ev,
          containerId,
          primaryKind: 'comment',
          primaryId: cm.id,
          primaryEl: frameEl,
        });
      });
      attachTouchLongPressDrag(frameEl, (ev) => {
        if (ev.shiftKey) return;
        startFreeformDrag({
          ev,
          containerId,
          primaryKind: 'comment',
          primaryId: cm.id,
          primaryEl: frameEl,
        });
      });

      stageEl.appendChild(frameEl);

      if (pendingRenameCommentId && pendingRenameCommentId === cm.id) {
        pendingRenameCommentId = null;
        queueMicrotask(() => startCommentInlineRename(frameEl, containerId, cm));
      }
    }
  }

  function render(): void {
    // 拖拽进行中绝不清空重建 stageEl（防止自动保存、失焦提交或远端推送打断拖拽并弹回原位）
    if (isDraggingFreeform) {
      deferredRender = true;
      return;
    }
    if (activeInlineRenameCommit) {
      if (flushInlineRename()) return;
    }
    ensureScaffold();
    if (!stageEl || !guidesEl || !extraBarEl || !boardEl) return;

    const pageCount = store.activePage().unfiled.length;
    const globalCount = (store.content.globalUnfiled ?? []).length;
    if (scopePageBtn) {
      scopePageBtn.textContent = `当前页 (${pageCount})`;
      scopePageBtn.classList.toggle('is-active', scope === 'page');
    }
    if (scopeGlobalBtn) {
      scopeGlobalBtn.textContent = `项目全局 (${globalCount})`;
      scopeGlobalBtn.classList.toggle('is-active', scope === 'global');
    }
    if (scopeKnowledgeBtn) {
      if (knowledgeAdapter) {
        scopeKnowledgeBtn.hidden = false;
        scopeKnowledgeBtn.textContent = `资料库 (${knowledgeAdapter.getCount()})`;
        scopeKnowledgeBtn.classList.toggle('is-active', scope === 'knowledge');
      } else {
        scopeKnowledgeBtn.hidden = true;
      }
    }
    workbenchEl.dataset.scope = scope;

    nodeElMap.clear();
    clear(stageEl);
    stageEl.appendChild(guidesEl);
    renderGuides([]);

    if (scope === 'knowledge' && knowledgeAdapter) {
      selectedCommentIds = [];
      const extra = knowledgeAdapter.renderToolbarExtra();
      clear(extraBarEl);
      if (extra) {
        extraBarEl.hidden = false;
        extraBarEl.appendChild(extra);
      } else {
        extraBarEl.hidden = true;
      }
      knowledgeAdapter.renderBoard(
        stageEl,
        guidesEl,
        boardEl,
        () => {
          opts.onSelectionSync?.();
        },
        pendingRenameCommentId,
        () => {
          pendingRenameCommentId = null;
        },
        (dragging) => {
          setFreeformDragging(dragging);
        }
      );
      syncStageSize();
      return;
    }

    extraBarEl.hidden = true;
    clear(extraBarEl);

    const { ids, posMap, comments, containerId } = getScopeData();
    const validCmSet = new Set(comments.map((c) => c.id));
    selectedCommentIds = selectedCommentIds.filter((id) => validCmSet.has(id));

    if (ids.length === 0) {
      stageEl.appendChild(
        h(
          'div',
          { class: 'unfiled-empty' },
          scope === 'global'
            ? '项目全局自由画板为空：点「＋ 新建节点」暂存跨页灵感，或把时间轴上的节点拖到这里中转。'
            : '当前页自由画板为空：点「＋ 新建节点」自由摆放、空白处拉框多选并按 C 添加蓝图备注框。'
        )
      );
      syncStageSize();
      return;
    }

    const placedBoxes: RectBox[] = [];
    const placedBoxMap = new Map<string, RectBox>();
    const boardW = boardEl.clientWidth || 860;
    const itemEls: Array<{ id: string; el: HTMLElement }> = [];

    ids.forEach((nid, index) => {
      const savedPos = hasOwn(posMap, nid) ? posMap[nid] : undefined;
      const pos = savedPos ?? findNextFreeSlot(placedBoxes, 190, 78, boardW, 20, 20);
      const box: RectBox = { id: nid, x: pos.x, y: pos.y, width: 190, height: 78 };
      placedBoxes.push(box);
      placedBoxMap.set(nid, box);

      const listEl = h(
        'ol',
        { class: 'unfiled-item-list' },
        [renderNodeItem(cardCtx, nid, 0, branchColor(index, store.viewState.theme), true)]
      );
      const itemEl = h(
        'div',
        {
          class: 'unfiled-item',
          dataset: {
            unfiledNodeId: nid,
            containerId,
          },
          style: {
            left: `${pos.x}px`,
            top: `${pos.y}px`,
          },
        },
        [listEl]
      );
      attachItemDrag(itemEl, nid, containerId);
      stageEl!.appendChild(itemEl);
      itemEls.push({ id: nid, el: itemEl });
    });

    // 基于真实渲染宽高更新每个卡片的 box；无保存坐标的自动摆放项按真实高度重排避免纵向重叠
    const autoPlacedIds = new Set<string>();
    for (const { id } of itemEls) {
      if (!hasOwn(posMap, id)) autoPlacedIds.add(id);
    }
    const settledBoxes: RectBox[] = [];
    for (const { id, el } of itemEls) {
      const prev = placedBoxMap.get(id)!;
      const realW = Math.max(el.offsetWidth, 120);
      const realH = Math.max(el.offsetHeight, 44);
      if (autoPlacedIds.has(id)) {
        const slot = findNextFreeSlot(settledBoxes, realW, realH, boardW, 20, 20);
        el.style.left = `${slot.x}px`;
        el.style.top = `${slot.y}px`;
        const box: RectBox = { id, x: slot.x, y: slot.y, width: realW, height: realH };
        settledBoxes.push(box);
        placedBoxMap.set(id, box);
      } else {
        const box: RectBox = { id, x: prev.x, y: prev.y, width: realW, height: realH };
        settledBoxes.push(box);
        placedBoxMap.set(id, box);
      }
    }
    renderCommentFrames(containerId, comments, placedBoxMap);

    syncStageSize();
    syncSelectionClasses();
    syncCommentSelectionClasses();
  }

  function patchNode(nodeId: string): boolean {
    const li = nodeElMap.get(nodeId);
    if (!li || !li.isConnected) return false;
    patchNodeCard(cardCtx, nodeId);
    syncCommentBoxesDom();
    syncStageSize();
    return true;
  }

  function syncSelectionClasses(fromSelectEvent = false): void {
    const sel = store.selection;
    if (sel.axisId !== null || (fromSelectEvent && sel.nodeId === null && !preserveCommentOnSelectNull)) {
      clearSelectedComment();
    } else if (sel.nodeId !== null) {
      const { ids } = getScopeData();
      const onBoard = scope !== 'knowledge' && ids.includes(sel.nodeId);
      if (!onBoard || !lastPointerAdditive) {
        clearSelectedComment();
      }
    }
    for (const [id, li] of nodeElMap) {
      const card = directCardOf(li);
      if (!card) continue;
      const selected = sel.nodeIds.includes(id);
      const isPrimary = sel.nodeId === id;
      card.classList.toggle('is-selected', selected);
      card.classList.toggle('is-primary', isPrimary);
      card.setAttribute('aria-selected', selected ? 'true' : 'false');
      card.tabIndex = isPrimary ? 0 : -1;
    }
    syncCommentSelectionClasses();
  }

  function setScope(next: UnfiledScope, expand = false): void {
    if (next === 'knowledge' && !knowledgeAdapter) return;
    scope = next;
    if (expand && resizer) {
      resizer.setCollapsed(false);
    }
    render();
    opts.onPanelRefresh?.();
  }

  function executeProjectCommentAction(
    action: CommentCreateResolvedAction,
    selNodes: readonly string[],
    selComments: readonly string[],
    parentCommentId: string | null,
    ancestorDepth: number
  ): string | null {
    if (!stageEl || !boardEl) return null;
    const { comments, containerId } = getScopeData();
    const forest = analyzeCommentForest(comments);
    const boxMap = new Map<string, RectBox>();
    for (const b of measureItemBoxes()) boxMap.set(b.id, b);
    const width = boardEl.clientWidth || 860;

    if (action === 'join' && selComments.length === 1 && selNodes.length > 0) {
      const targetCm = forest.byId.get(selComments[0]!);
      if (!targetCm) return null;
      const mergedDirectNodes = Array.from(new Set([...targetCm.nodeIds, ...selNodes]));
      const gathered = computeMacroGatherPositions({
        nodeBoxes: boxMap,
        comments,
        targetNodeIds: mergedDirectNodes,
        targetCommentIds: targetCm.childCommentIds ?? [],
        parentCommentId: targetCm.id,
        containerWidth: width,
        ancestorDepth: (forest.depthOfComment.get(targetCm.id) ?? 0) + 1,
        insideExistingFrame: true,
      });
      const ok = store.reparentUnfiledItems(containerId, {
        nodeIds: selNodes,
        targetParentCommentId: targetCm.id,
        positions: gathered,
        label: '将节点加入备注组',
      });
      if (ok) {
        selectedCommentIds = [targetCm.id];
        selectStoreNullKeepingComment();
        render();
        opts.onPanelRefresh?.();
        toast?.show(`已将 ${selNodes.length} 个节点加入备注组「${targetCm.title || '备注'}」`);
        return targetCm.id;
      }
      return null;
    }

    if (action === 'merge') {
      const allLeafNodes: string[] = [];
      const seenLeaf = new Set<string>();
      const dissolveIds: string[] = [];
      for (const cid of selComments) {
        for (const subC of forest.subtreeCommentIds.get(cid) ?? [cid]) {
          dissolveIds.push(subC);
        }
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
      const obstacleNodes = measureItemBoxes(seenLeaf);
      const obstacleFrames = measureCommentFrameBoxes(dissolveSet);
      const minFramePos: FreeformPos = {
        x: 16 + ancestorDepth * COMMENT_PAD_X,
        y: 16 + ancestorDepth * COMMENT_PAD_TOP,
      };
      const gathered = computeCommentGatherPositions(
        selectedBoxes,
        [...obstacleNodes, ...obstacleFrames],
        width,
        minFramePos
      );
      const cid = store.createUnfiledComment(containerId, allLeafNodes, gathered, '备注', '', {
        parentCommentId,
        dissolveCommentIds: dissolveIds,
      });
      if (cid) {
        pendingRenameCommentId = cid;
        selectedCommentIds = [cid];
        selectStoreNullKeepingComment();
        render();
        opts.onPanelRefresh?.();
        toast?.show(`已将 ${allLeafNodes.length} 个节点重新组合并添加备注组`);
      }
      return cid;
    }

    // action === 'wrap' 或 'auto'（纯节点建组 / 单组或混合外层套组）
    const gathered = computeMacroGatherPositions({
      nodeBoxes: boxMap,
      comments,
      targetNodeIds: selNodes,
      targetCommentIds: selComments,
      parentCommentId,
      containerWidth: width,
      ancestorDepth: ancestorDepth + 1,
    });
    const cid = store.createUnfiledComment(containerId, selNodes, gathered, '备注', '', {
      childCommentIds: selComments,
      parentCommentId,
    });
    if (cid) {
      pendingRenameCommentId = cid;
      selectedCommentIds = [cid];
      selectStoreNullKeepingComment();
      render();
      opts.onPanelRefresh?.();
      toast?.show(
        selComments.length > 0
          ? '已在所选项外层套上新备注组'
          : `已将 ${selNodes.length} 个画板节点聚拢并添加备注组`
      );
    }
    return cid;
  }

  function createCommentFromSelection(mode: CommentCreateTriggerMode = 'ask'): string | null {
    if (resizer) resizer.setCollapsed(false);
    if (!stageEl || !boardEl) return null;

    const isKnowledge = scope === 'knowledge' && Boolean(knowledgeAdapter);
    const comments = isKnowledge
      ? (knowledgeAdapter!.getActiveCategoryComments())
      : getScopeData().comments;
    const selNodes = getSelectedBoardNodeIds();
    const selComments = getSelectedBoardCommentIds();

    const check = validateSameLevelSelection(comments, selNodes, selComments);
    if (!check.ok) {
      if (check.reason === 'cross-boundary') {
        toast?.show('不能同时为组内的节点/组与组外的节点/组添加备注，这会破坏原有分组结构', {
          kind: 'warn',
        });
      } else {
        toast?.show('请先在自由画板中选中节点或备注组，再添加备注（C / Shift+C / Alt+C）', {
          kind: 'warn',
        });
      }
      return null;
    }

    const gCount = selComments.length;
    const nCount = selNodes.length;
    const runAction = (action: CommentCreateResolvedAction): string | null => {
      if (isKnowledge && knowledgeAdapter && stageEl && boardEl) {
        const cid = knowledgeAdapter.executeCommentAction(
          stageEl,
          boardEl.clientWidth || 860,
          action,
          check.parentCommentId,
          check.ancestorDepth
        );
        if (cid) {
          if (action !== 'join') pendingRenameCommentId = cid;
          render();
          opts.onPanelRefresh?.();
        }
        return cid;
      }
      return executeProjectCommentAction(
        action,
        selNodes,
        selComments,
        check.parentCommentId,
        check.ancestorDepth
      );
    };

    // 情况 0（仅选中同级节点）或 情况 4（仅选中 1 个备注组）：无需弹窗，直接同步执行
    if (gCount === 0) {
      return runAction('auto');
    }
    if (gCount === 1 && nCount === 0) {
      return runAction('wrap');
    }

    // 快捷键直达（Shift+C 外层套组 / Alt+C 合并或加入）
    if (mode === 'wrap') {
      return runAction('wrap');
    }
    if (mode === 'mergeOrJoin') {
      return runAction(gCount === 1 && nCount >= 1 ? 'join' : 'merge');
    }

    // mode === 'ask' 且处于需求 1 / 2 / 3：弹出询问对话框
    if (!dialog) {
      return runAction('wrap');
    }

    if (gCount === 1 && nCount >= 1) {
      const targetCm = comments.find((c) => c.id === selComments[0]);
      const gTitle = targetCm?.title || '备注';
      void dialog
        .open<'join' | 'wrap' | null>({
          title: '为备注组与节点添加备注',
          content: h(
            'p',
            { class: 'dialog-text' },
            `当前同时选中了备注组「${gTitle}」与 ${nCount} 个节点，请选择操作方式（也可直接用快捷键 Alt+C 加入组，或 Shift+C 外层套组）：`
          ),
          actions: [
            { label: '取消', value: null },
            { label: '将节点加入该组 (Alt+C)', value: 'join' },
            { label: '在外面套上一个组 (Shift+C)', value: 'wrap', primary: true },
          ],
          dismissValue: null,
        })
        .then((choice) => {
          if (choice) runAction(choice);
        });
      return null;
    }

    const title =
      nCount > 0 ? '为多个备注组与节点添加备注' : '为多个备注组添加备注';
    const msg =
      nCount > 0
        ? `当前同时选中了 ${gCount} 个备注组与 ${nCount} 个节点，请选择组合方式（也可直接用快捷键 Alt+C 重新组合，或 Shift+C 外层套组）：`
        : `当前同时选中了 ${gCount} 个备注组，请选择组合方式（也可直接用快捷键 Alt+C 重新组合，或 Shift+C 外层套组）：`;

    void dialog
      .open<'merge' | 'wrap' | null>({
        title,
        content: h('p', { class: 'dialog-text' }, msg),
        actions: [
          { label: '取消', value: null },
          { label: '重新组合并备注 (Alt+C)', value: 'merge' },
          { label: '在外面套上一个组 (Shift+C)', value: 'wrap', primary: true },
        ],
        dismissValue: null,
      })
      .then((choice) => {
        if (choice) runAction(choice);
      });
    return null;
  }

  function findCommentContainingNode(
    nodeId: string
  ): { containerId: string; comment: FreeformComment } | null {
    const gCm = (store.content.globalUnfiledComments ?? []).find((c) => c.nodeIds.includes(nodeId));
    if (gCm) return { containerId: GLOBAL_UNFILED_ID, comment: gCm };
    for (const p of store.content.pages) {
      const pCm = (p.unfiledComments ?? []).find((c) => c.nodeIds.includes(nodeId));
      if (pCm) return { containerId: store.unfiledId(p.id), comment: pCm };
    }
    return null;
  }

  function removeNodesFromComment(nodeIds: readonly string[]): boolean {
    if (nodeIds.length === 0) return false;
    const hit = findCommentContainingNode(nodeIds[0]!);
    if (!hit) return false;
    return store.setUnfiledCommentMembership(hit.containerId, nodeIds, null);
  }

  function renderCommentPanel(panelEl: HTMLElement): boolean {
    if (scope === 'knowledge') return false;
    const selCmIds = getSelectedBoardCommentIds();
    if (selCmIds.length === 0) return false;
    const selNodeIds = getSelectedBoardNodeIds();
    const { containerId, comments } = getScopeData();
    const forest = analyzeCommentForest(comments);

    // 多组或组+节点混合多选汇总面板
    if (selCmIds.length > 1 || selNodeIds.length > 0) {
      const check = validateSameLevelSelection(comments, selNodeIds, selCmIds, forest);
      const isJoinCase = selCmIds.length === 1 && selNodeIds.length > 0;
      const summaryTitle =
        selNodeIds.length > 0
          ? `已选中 ${selCmIds.length} 个备注组与 ${selNodeIds.length} 个节点`
          : `已选中 ${selCmIds.length} 个备注组`;
      clear(panelEl);
      panelEl.appendChild(
        h('div', { class: 'panel-inner comment-panel' }, [
          h('div', { class: 'knowledge-panel-badge' }, '自由画板 · 混合多选'),
          h('h2', { class: 'panel-title' }, summaryTitle),
          h(
            'p',
            { class: 'panel-hint' },
            check.ok
              ? '可直接按 Shift+C 在外层套组、按 Alt+C 合并/加入组，或按 C 弹出选择对话框。'
              : '所选项跨越了原有分组边界（同时包含组内与组外项），不能合并为新备注组。'
          ),
          h('div', { class: 'panel-actions' }, [
            h(
              'button',
              {
                class: 'btn btn-primary btn-small',
                type: 'button',
                disabled: !check.ok,
                onclick: () => createCommentFromSelection('wrap'),
              },
              '在外层套上一个组 (Shift+C)'
            ),
            h(
              'button',
              {
                class: 'btn btn-small',
                type: 'button',
                disabled: !check.ok,
                onclick: () => createCommentFromSelection('mergeOrJoin'),
              },
              isJoinCase ? '将节点加入该组 (Alt+C)' : '重新组合并备注 (Alt+C)'
            ),
          ]),
          h('div', { class: 'panel-footer' }, [
            h(
              'button',
              {
                class: 'btn',
                type: 'button',
                onclick: () => {
                  if (store.dissolveUnfiledComments(containerId, selCmIds)) {
                    selectedCommentIds = [];
                    toast?.show('已解散选中的备注框（组内节点已保留）');
                    opts.onPanelRefresh?.();
                  }
                },
              },
              `解散选中的 ${selCmIds.length} 个备注框`
            ),
          ]),
        ])
      );
      return true;
    }

    const sel = getSelectedComment();
    if (!sel) return false;
    const { comment } = sel;
    const totalLeafNodes = forest.subtreeNodeIds.get(comment.id) ?? comment.nodeIds;
    const subCount = (comment.childCommentIds ?? []).length;
    const theme = store.viewState.theme;
    const choices = colorChoicesForTheme(theme);
    const labels = colorLabelsForTheme(theme);

    const titleInput = h('input', {
      class: 'input',
      type: 'text',
      value: comment.title,
      placeholder: '备注组标题',
      dataset: { field: 'comment-title' },
      oninput: (ev: Event) => {
        const val = (ev.target as HTMLInputElement).value;
        store.updateUnfiledComment(containerId, comment.id, { title: val }, 'panel');
        const titleEl = stageEl?.querySelector<HTMLElement>(
          `.freeform-comment[data-comment-id="${escAttr(comment.id)}"] .freeform-comment-title`
        );
        if (titleEl) titleEl.textContent = val || '备注';
      },
    });

    const swatches = h(
      'div',
      { class: 'swatches' },
      choices.map((val, idx) =>
        h('button', {
          class: `swatch${comment.color === val ? ' is-active' : ''}${val ? '' : ' swatch-auto'}`,
          type: 'button',
          title: val ? (labels[idx] ?? val) : '默认蓝灰',
          style: { '--swatch': val || '#64748b' },
          onclick: () => {
            store.updateUnfiledComment(containerId, comment.id, { color: val });
          },
        })
      )
    );

    clear(panelEl);
    panelEl.appendChild(
      h('div', { class: 'panel-inner comment-panel' }, [
        h(
          'div',
          { class: 'knowledge-panel-badge' },
          subCount > 0
            ? `自由画板 · 蓝图备注组（${subCount} 个子组 · ${totalLeafNodes.length} 个节点）`
            : `自由画板 · 蓝图备注组（${totalLeafNodes.length} 个节点）`
        ),
        h('h2', { class: 'panel-title' }, '编辑备注组'),
        h('label', { class: 'field' }, [h('span', { class: 'field-label' }, '备注标题'), titleInput]),
        h('div', { class: 'field' }, [h('span', { class: 'field-label' }, '备注框配色'), swatches]),
        h('div', { class: 'panel-actions' }, [
          h(
            'button',
            {
              class: 'btn btn-small',
              type: 'button',
              onclick: () => tidySingleCommentGroup(containerId, comment),
            },
            '整理组内排布'
          ),
          h(
            'button',
            {
              class: 'btn btn-small',
              type: 'button',
              onclick: () => {
                clearSelectedComment();
                applyProjectSelection(totalLeafNodes);
              },
            },
            '选中组内全部节点'
          ),
        ]),
        h('div', { class: 'panel-footer' }, [
          h(
            'button',
            {
              class: 'btn',
              type: 'button',
              onclick: () => {
                if (store.dissolveUnfiledComment(containerId, comment.id)) {
                  selectedCommentIds = [];
                  toast?.show('已解散备注框（组内节点已保留）');
                  opts.onPanelRefresh?.();
                }
              },
            },
            '解散备注框（保留节点）'
          ),
          h(
            'button',
            {
              class: 'btn btn-danger',
              type: 'button',
              onclick: () => {
                const count = comment.nodeIds.length;
                const runDelete = (): void => {
                  store.deleteUnfiledCommentWithNodes(containerId, comment.id);
                  selectedCommentIds = [];
                  toast?.show('已删除备注组及组内节点');
                  opts.onPanelRefresh?.();
                };
                if (dialog && count > 0) {
                  void dialog
                    .confirm({
                      title: '删除备注组及组内节点',
                      message: `确定删除备注组「${comment.title || '备注'}」及其中的 ${count} 个节点吗？按 Ctrl+Z 可以撤销。`,
                      okLabel: '删除',
                      danger: true,
                    })
                    .then((ok) => {
                      if (ok) runDelete();
                    });
                } else {
                  runDelete();
                }
              },
            },
            '删除备注组及节点'
          ),
        ]),
      ])
    );
    return true;
  }

  function revealNode(nodeId: string): boolean {
    const page = store.activePage();
    if (page.unfiled.includes(nodeId)) {
      scope = 'page';
    } else if ((store.content.globalUnfiled ?? []).includes(nodeId)) {
      scope = 'global';
    } else {
      const loc = store.locate(nodeId);
      if (loc && loc.globalUnfiled) {
        scope = 'global';
      } else if (loc && loc.unfiled) {
        scope = 'page';
      } else {
        return false;
      }
    }
    if (resizer) resizer.setCollapsed(false);
    render();
    const item = stageEl?.querySelector<HTMLElement>(`.unfiled-item[data-unfiled-node-id="${escAttr(nodeId)}"]`);
    if (item) {
      item.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      return true;
    }
    return false;
  }

  function addNodeInActiveScope(): string | null {
    if (resizer) resizer.setCollapsed(false);
    if (scope === 'knowledge' && knowledgeAdapter) {
      const id = knowledgeAdapter.addNode();
      render();
      return id;
    }
    const existing = [...measureItemBoxes(), ...measureCommentFrameBoxes()];
    const pos = findNextFreeSlot(existing, 190, 78, boardEl?.clientWidth || 860, 20, 20);
    const id =
      scope === 'global'
        ? store.addGlobalUnfiled(pos)
        : store.addUnfiled(store.activePage().id, pos);
    render();
    return id;
  }

  function autoTidyActiveScope(): void {
    if (resizer) resizer.setCollapsed(false);
    const width = boardEl?.clientWidth || 860;
    if (scope === 'knowledge' && knowledgeAdapter && stageEl) {
      knowledgeAdapter.autoTidy(stageEl, width);
      render();
      return;
    }
    const { ids, comments, containerId } = getScopeData();
    if (ids.length === 0 || !stageEl) return;
    const cards = ids.map((id) => {
      const el = stageEl!.querySelector<HTMLElement>(`.unfiled-item[data-unfiled-node-id="${escAttr(id)}"]`);
      return {
        id,
        width: el ? Math.max(el.offsetWidth, 140) : 190,
        height: el ? Math.max(el.offsetHeight, 56) : 78,
      };
    });
    const positions = computeAutoTidyWithComments(cards, comments, width, 24, 20);
    store.setUnfiledPositions(containerId, positions);
  }

  function setDropHover(active: boolean, _clientX?: number, _clientY?: number): void {
    workbenchEl.classList.toggle('is-drop-target', active);
    if (active && resizer?.getState().collapsed) {
      if (!hoverExpandTimer) {
        hoverExpandTimer = setTimeout(() => {
          hoverExpandTimer = null;
          resizer.setCollapsed(false);
          render();
        }, 300);
      }
    } else if (!active && hoverExpandTimer) {
      clearTimeout(hoverExpandTimer);
      hoverExpandTimer = null;
    }
  }

  function clearDropHighlight(): void {
    setDropHover(false);
    setCommentDragFeedback(null, null);
    renderGuides([]);
  }

  function acceptProjectDrop(nodeIds: readonly string[], clientX: number, clientY: number): boolean {
    const wbRect = workbenchEl.getBoundingClientRect();
    const wasCollapsed = Boolean(resizer?.getState().collapsed);
    const hitTop = wasCollapsed ? wbRect.top - 28 : wbRect.top;
    if (clientY < hitTop || clientY > wbRect.bottom + 8 || clientX < wbRect.left || clientX > wbRect.right) {
      return false;
    }
    if (wasCollapsed && resizer) {
      resizer.setCollapsed(false);
    }
    const boardRect = boardEl?.getBoundingClientRect() ?? wbRect;
    const rawX = Math.max(16, Math.round(clientX - boardRect.left + (boardEl?.scrollLeft ?? 0) - 80));
    const rawY = Math.max(16, Math.round(clientY - boardRect.top + (boardEl?.scrollTop ?? 0) - 24));
    const dropPos: FreeformPos = { x: rawX, y: rawY };

    if (scope === 'knowledge' && knowledgeAdapter?.onDropFromProject) {
      knowledgeAdapter.onDropFromProject(nodeIds, dropPos);
      render();
      return true;
    }
    const containerId = getActiveContainerId();
    const ok = store.moveNodes(nodeIds, containerId, Number.MAX_SAFE_INTEGER, dropPos);
    if (ok) render();
    return ok;
  }

  ensureScaffold();

  function destroy(): void {
    if (hoverExpandTimer) {
      clearTimeout(hoverExpandTimer);
      hoverExpandTimer = null;
    }
    activeInlineRenameCommit = null;
    activeDragCleanup?.();
    activeDragCleanup = null;
    activeDragCancel = null;
    isDraggingFreeform = false;
    deferredRender = false;
    document.body.classList.remove('is-dragging-freeform');
    workbenchEl.removeEventListener('pointerdown', onCapturePointerDown, true);
    if (boardEl && boardPointerDownHandler) {
      boardEl.removeEventListener('pointerdown', boardPointerDownHandler);
      boardPointerDownHandler = null;
    }
    window.removeEventListener('pointermove', onGlobalPointerMove);
    window.removeEventListener('pointerup', onGlobalPointerUp);
    window.removeEventListener('pointercancel', onGlobalPointerUp);
    window.removeEventListener('keydown', onGlobalKeyDown);
    window.removeEventListener('keyup', onGlobalKeyUp);
    window.removeEventListener('blur', onWindowBlur);
    removeMarqueeBox();
    nodeElMap.clear();
  }

  return {
    render,
    patchNode,
    syncSelectionClasses,
    setScope,
    getScope: () => scope,
    getActiveContainerId,
    getSelectedComment,
    getSelectedCommentIds: getSelectedBoardCommentIds,
    selectComments,
    clearSelectedComment,
    renderCommentPanel,
    createCommentFromSelection,
    findCommentContainingNode,
    removeNodesFromComment,
    revealNode,
    addNodeInActiveScope,
    autoTidyActiveScope,
    flushInlineRename,
    setKnowledgeAdapter: (adapter) => {
      knowledgeAdapter = adapter;
      render();
    },
    acceptProjectDrop,
    clearDropHighlight,
    setDropHover,
    destroy,
  };
}
