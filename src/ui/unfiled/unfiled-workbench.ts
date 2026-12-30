import {
  GLOBAL_UNFILED_ID,
  branchColor,
  colorChoicesForTheme,
  colorLabelsForTheme,
  computeAutoTidyWithComments,
  computeCommentBounds,
  computeCommentGatherPositions,
  computeFreeformSnap,
  findNextFreeSlot,
  hasOwn,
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

export interface KnowledgeWorkbenchAdapter {
  getCount(): number;
  getSelectedNodeId(): string | null;
  getSelectedNodeIds(): string[];
  getSelectedCommentId(): string | null;
  getActiveCategoryRootIds(): string[];
  selectNodes(ids: readonly string[], primaryId?: string | null): void;
  selectComment(commentId: string | null): void;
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
  dissolveSelectedComment(): boolean;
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
  syncSelectionClasses(): void;
  setScope(scope: UnfiledScope, expand?: boolean): void;
  getScope(): UnfiledScope;
  getActiveContainerId(): string;
  getSelectedComment(): { containerId: string; comment: FreeformComment } | null;
  clearSelectedComment(): void;
  renderCommentPanel(panelEl: HTMLElement): boolean;
  createCommentFromSelection(): string | null;
  findCommentContainingNode(nodeId: string): { containerId: string; comment: FreeformComment } | null;
  removeNodesFromComment(nodeIds: readonly string[]): boolean;
  revealNode(nodeId: string): boolean;
  addNodeInActiveScope(): string | null;
  autoTidyActiveScope(): void;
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
  let selectedCommentId: string | null = null;
  let pendingRenameCommentId: string | null = null;
  let suppressTrailingClick = false;
  let isDraggingFreeform = false;
  let deferredRender = false;
  let activeDragCleanup: (() => void) | null = null;

  function armTrailingClickSuppression(): void {
    suppressTrailingClick = true;
    setTimeout(() => {
      suppressTrailingClick = false;
    }, 0);
  }

  const onCapturePointerDown = (): void => {
    suppressTrailingClick = false;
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
  let marqueeBox: HTMLDivElement | null = null;

  function removeMarqueeBox(): void {
    if (marqueeBox && marqueeBox.parentNode) {
      marqueeBox.parentNode.removeChild(marqueeBox);
    }
    marqueeBox = null;
  }

  function applyProjectSelection(ids: readonly string[]): void {
    if (ids.length === 0) {
      store.select(null);
      return;
    }
    store.select(ids[0]!);
    for (let i = 1; i < ids.length; i++) {
      store.select(ids[i]!, null, { additive: true });
    }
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
    if (!selectedCommentId || scope === 'knowledge') return null;
    const { comments, containerId } = getScopeData();
    const found = comments.find((c) => c.id === selectedCommentId);
    if (!found) {
      selectedCommentId = null;
      return null;
    }
    return { containerId, comment: found };
  }

  function clearSelectedComment(): void {
    if (selectedCommentId !== null) {
      selectedCommentId = null;
      syncCommentSelectionClasses();
    }
  }

  function selectComment(commentId: string | null): void {
    selectedCommentId = commentId;
    if (commentId) {
      if (store.selection.nodeId !== null || store.selection.axisId !== null) {
        store.select(null);
      }
      knowledgeAdapter?.selectComment(null);
    }
    syncCommentSelectionClasses();
    opts.onPanelRefresh?.();
  }

  function syncCommentSelectionClasses(): void {
    if (!stageEl) return;
    const frames = stageEl.querySelectorAll<HTMLElement>(':scope > .freeform-comment');
    for (let i = 0; i < frames.length; i++) {
      const el = frames[i]!;
      const cid = el.dataset.commentId || '';
      el.classList.toggle('is-selected', Boolean(cid && cid === selectedCommentId));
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
        title: '将选中的画板节点聚拢并添加蓝图备注框（快捷键 C）',
        onclick: () => {
          createCommentFromSelection();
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
            const selCount = knowledgeAdapter.getSelectedNodeIds().length;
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
                label: '为选中卡片添加备注组',
                hint: 'C',
                disabled: selCount === 0,
                onClick: () => {
                  createCommentFromSelection();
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
              label: '为选中节点添加备注组',
              hint: 'C',
              disabled: selBoardIds.length === 0,
              onClick: () => {
                createCommentFromSelection();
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

    const hit: string[] = marqueeAdditive ? [...marqueeBaseIds] : [];
    const seen = new Set<string>(hit);

    if (scope === 'knowledge') {
      const items = stageEl.querySelectorAll<HTMLElement>(':scope > .knowledge-item');
      for (let i = 0; i < items.length; i++) {
        const item = items[i]!;
        const nid = item.dataset.knowledgeNodeId;
        if (!nid || seen.has(nid)) continue;
        const r = item.getBoundingClientRect();
        if (r.right >= left && r.left <= right && r.bottom >= top && r.top <= bottom) {
          seen.add(nid);
          hit.push(nid);
        }
      }
      store.select(null);
      knowledgeAdapter?.selectNodes(hit);
      // 同步高亮选中卡片而不整树重绘中断框选
      for (let i = 0; i < items.length; i++) {
        const item = items[i]!;
        const nid = item.dataset.knowledgeNodeId || '';
        const card = item.querySelector<HTMLElement>('.knowledge-card');
        if (card) {
          card.classList.toggle('is-selected', seen.has(nid));
          card.classList.toggle('is-primary', hit[0] === nid);
        }
      }
      return;
    }

    const items = stageEl.querySelectorAll<HTMLElement>(':scope > .unfiled-item[data-unfiled-node-id]');
    for (let i = 0; i < items.length; i++) {
      const item = items[i]!;
      const nid = item.dataset.unfiledNodeId;
      if (!nid || seen.has(nid)) continue;
      const r = item.getBoundingClientRect();
      if (r.right >= left && r.left <= right && r.bottom >= top && r.top <= bottom) {
        seen.add(nid);
        hit.push(nid);
      }
    }
    clearSelectedComment();
    applyProjectSelection(hit);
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
      // 若点在备注框底板内，由备注框自身的整组拖拽处理器接管（除非按住 Shift 强制框选）
      if (target && target.closest('.freeform-comment') && !ev.shiftKey) {
        return;
      }

      boardMode = 'marquee';
      boardPointerId = ev.pointerId;
      boardStartX = ev.clientX;
      boardStartY = ev.clientY;
      marqueeActive = false;
      marqueeAdditive = ev.ctrlKey || ev.metaKey || ev.shiftKey;
      marqueeBaseIds = marqueeAdditive
        ? scope === 'knowledge'
          ? (knowledgeAdapter?.getSelectedNodeIds() ?? [])
          : store.selectedIds().filter((id) => getScopeData().ids.includes(id))
        : [];
    };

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
    if (ev.code === 'Space' && !ev.repeat && !isEditableTarget(ev.target)) {
      spaceDown = true;
      boardEl?.classList.add('is-pan-ready');
      return;
    }
    if (isEditableTarget(ev.target)) return;
    if (dialog && dialog.openCount > 0) return;
    if (menu && menu.isOpen) return;

    // 快捷键 C：为自由画板（含当前页 / 项目全局 / 资料库）选中节点聚拢并添加蓝图备注框
    if (!ev.ctrlKey && !ev.metaKey && !ev.altKey && !ev.shiftKey && (ev.key === 'c' || ev.key === 'C')) {
      const hasBoardSel =
        scope === 'knowledge'
          ? (knowledgeAdapter?.getSelectedNodeIds().length ?? 0) > 0
          : getSelectedBoardNodeIds().length > 0;
      if (hasBoardSel && resizer && !resizer.getState().collapsed) {
        ev.preventDefault();
        createCommentFromSelection();
        return;
      }
    }

    // Delete / Backspace：选中备注框时默认仅解散备注框、保留组内节点（同 UE 蓝图安全习惯）
    if (ev.key === 'Delete' || ev.key === 'Backspace') {
      if (scope === 'knowledge' && knowledgeAdapter?.getSelectedCommentId()) {
        ev.preventDefault();
        if (knowledgeAdapter.dissolveSelectedComment()) {
          toast?.show('已解散备注框（组内资料卡片已保留）');
          render();
          opts.onPanelRefresh?.();
        }
        return;
      }
      const selCm = getSelectedComment();
      if (selCm) {
        ev.preventDefault();
        const ok = store.dissolveUnfiledComment(selCm.containerId, selCm.comment.id);
        if (ok) {
          selectedCommentId = null;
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

  function measureCommentFrameBoxes(excludeCommentId?: string): RectBox[] {
    if (!stageEl) return [];
    const boxes: RectBox[] = [];
    const frames = stageEl.querySelectorAll<HTMLElement>(':scope > .freeform-comment');
    for (let i = 0; i < frames.length; i++) {
      const el = frames[i]!;
      const id = el.dataset.commentId || '';
      if (!id || id === excludeCommentId) continue;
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

  function syncCommentBoxesDom(): void {
    if (!stageEl || scope === 'knowledge') return;
    const { comments } = getScopeData();
    const boxById = new Map<string, RectBox>();
    for (const b of measureItemBoxes()) boxById.set(b.id, b);

    for (const cm of comments) {
      const frame = stageEl.querySelector<HTMLElement>(
        `:scope > .freeform-comment[data-comment-id="${cm.id}"]`
      );
      if (!frame) continue;
      const memberBoxes = cm.nodeIds
        .map((id) => boxById.get(id))
        .filter((b): b is RectBox => Boolean(b));
      const bounds = computeCommentBounds(memberBoxes);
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

  function hitCommentFrameAt(
    centerX: number,
    centerY: number,
    excludeCommentId?: string | null
  ): string | null {
    if (!stageEl) return null;
    const frames = stageEl.querySelectorAll<HTMLElement>(':scope > .freeform-comment');
    for (let i = frames.length - 1; i >= 0; i--) {
      const el = frames[i]!;
      const cid = el.dataset.commentId || '';
      if (!cid || cid === excludeCommentId) continue;
      const x = parseFloat(el.style.left) || 0;
      const y = parseFloat(el.style.top) || 0;
      const w = parseFloat(el.style.width) || el.offsetWidth;
      const hPx = parseFloat(el.style.height) || el.offsetHeight;
      if (centerX >= x && centerX <= x + w && centerY >= y && centerY <= y + hPx) {
        return cid;
      }
    }
    return null;
  }

  function setCommentDropHighlight(targetCommentId: string | null): void {
    if (!stageEl) return;
    const frames = stageEl.querySelectorAll<HTMLElement>(':scope > .freeform-comment');
    for (let i = 0; i < frames.length; i++) {
      const el = frames[i]!;
      el.classList.toggle('is-drop-into', Boolean(targetCommentId && el.dataset.commentId === targetCommentId));
    }
  }

  function attachItemDrag(itemEl: HTMLElement, nodeId: string, containerId: string): void {
    const onDown = (ev: PointerEvent): void => {
      if (ev.button !== 0 || ev.pointerType === 'touch') return;
      if (spaceDown) return;
      if (
        ev.target instanceof Element &&
        ev.target.closest('button, a, input, textarea, select, .rename-input, .thumb')
      ) {
        return;
      }
      const rootCard = directCardOf(itemEl.querySelector('li.node'));
      if (rootCard && !rootCard.contains(ev.target as Node)) return;

      activeDragCleanup?.();

      const pointerId = ev.pointerId;
      const startX = ev.clientX;
      const startY = ev.clientY;
      const startScrollLeft = boardEl?.scrollLeft ?? 0;
      const startScrollTop = boardEl?.scrollTop ?? 0;
      let moved = false;
      let lastDelta = { dx: 0, dy: 0 };
      let hoverCommentId: string | null = null;
      const ownCommentId = findCommentContainingNode(nodeId)?.comment.id ?? undefined;

      // 多选联动：若当前拖动的卡片处于多选中，则整批选中的自由画板卡片同步移动
      const selectedBoard = getSelectedBoardNodeIds();
      const movingIds = selectedBoard.length > 1 && selectedBoard.includes(nodeId) ? selectedBoard : [nodeId];
      const movingEls = new Map<string, HTMLElement>();
      const origins = new Map<string, FreeformPos>();
      let minX = Infinity;
      let minY = Infinity;
      let maxR = -Infinity;
      let maxB = -Infinity;

      for (const id of movingIds) {
        const el =
          id === nodeId
            ? itemEl
            : stageEl?.querySelector<HTMLElement>(`:scope > .unfiled-item[data-unfiled-node-id="${id}"]`) ??
              null;
        if (!el) continue;
        const ox = parseFloat(el.style.left) || el.offsetLeft || 20;
        const oy = parseFloat(el.style.top) || el.offsetTop || 20;
        const ow = Math.max(el.offsetWidth, 120);
        const oh = Math.max(el.offsetHeight, 44);
        movingEls.set(id, el);
        origins.set(id, { x: ox, y: oy });
        if (ox < minX) minX = ox;
        if (oy < minY) minY = oy;
        if (ox + ow > maxR) maxR = ox + ow;
        if (oy + oh > maxB) maxB = oy + oh;
      }
      const groupOriginBox = {
        x: Number.isFinite(minX) ? minX : 20,
        y: Number.isFinite(minY) ? minY : 20,
        width: Math.max(120, maxR - minX),
        height: Math.max(44, maxB - minY),
      };

      const cleanupListeners = (): void => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        if (activeDragCleanup === cleanupListeners) activeDragCleanup = null;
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
          setFreeformDragging(true);
          try {
            window.getSelection()?.removeAllRanges();
          } catch {
            /* 忽略 */
          }
          for (const el of movingEls.values()) el.classList.add('is-dragging-freeform');
        }
        moveEv.preventDefault();

        const canvasRect = canvasEl.getBoundingClientRect();
        const insideCanvas =
          moveEv.clientX >= canvasRect.left &&
          moveEv.clientX <= canvasRect.right &&
          moveEv.clientY >= canvasRect.top &&
          moveEv.clientY <= canvasRect.bottom;
        canvasEl.classList.toggle('is-drop-from-unfiled', insideCanvas);

        const movingSet = new Set(movingEls.keys());
        const peers = [...measureItemBoxes(movingSet), ...measureCommentFrameBoxes(ownCommentId)];
        const snap = computeFreeformSnap(
          {
            x: groupOriginBox.x + rawDx,
            y: groupOriginBox.y + rawDy,
            width: groupOriginBox.width,
            height: groupOriginBox.height,
          },
          peers,
          { disableSnap: moveEv.altKey }
        );

        const effDx = snap.x - groupOriginBox.x;
        const effDy = snap.y - groupOriginBox.y;
        lastDelta = { dx: effDx, dy: effDy };

        for (const [id, el] of movingEls) {
          const o = origins.get(id)!;
          el.style.left = `${Math.max(16, Math.round(o.x + effDx))}px`;
          el.style.top = `${Math.max(16, Math.round(o.y + effDy))}px`;
        }

        syncCommentBoxesDom();
        renderGuides(insideCanvas ? [] : snap.guides);
        syncStageSize();

        if (!insideCanvas && !moveEv.altKey) {
          const primaryEl = movingEls.get(nodeId);
          const cx = (parseFloat(primaryEl?.style.left || '0') || 0) + (primaryEl?.offsetWidth || 160) / 2;
          const cy = (parseFloat(primaryEl?.style.top || '0') || 0) + (primaryEl?.offsetHeight || 60) / 2;
          const hitCm = hitCommentFrameAt(cx, cy, ownCommentId ?? null);
          hoverCommentId = hitCm;
          setCommentDropHighlight(hitCm);
        } else {
          hoverCommentId = null;
          setCommentDropHighlight(null);
        }
      };

      const onUp = (upEv: PointerEvent): void => {
        if (upEv.pointerId !== pointerId) return;
        cleanupListeners();
        const wasMoved = moved;
        const dropTargetComment = hoverCommentId;
        moved = false;
        hoverCommentId = null;
        for (const el of movingEls.values()) el.classList.remove('is-dragging-freeform');
        canvasEl.classList.remove('is-drop-from-unfiled');
        setCommentDropHighlight(null);
        renderGuides([]);
        if (!wasMoved) return;

        armTrailingClickSuppression();

        const isCancel = upEv.type === 'pointercancel';
        const canvasRect = canvasEl.getBoundingClientRect();
        const droppedOnCanvas =
          !isCancel &&
          upEv.clientX >= canvasRect.left &&
          upEv.clientX <= canvasRect.right &&
          upEv.clientY >= canvasRect.top &&
          upEv.clientY <= canvasRect.bottom;

        // 先结束拖拽锁再提交，确保 store.commit 触发的正常渲染生效且不会丢位置
        isDraggingFreeform = false;
        document.body.classList.remove('is-dragging-freeform');

        if (droppedOnCanvas && opts.onCrossDropToCanvas) {
          const accepted = opts.onCrossDropToCanvas(movingIds, upEv.clientX, upEv.clientY);
          if (accepted) {
            deferredRender = false;
            return;
          }
        }

        const nextPositions: Record<string, FreeformPos> = {};
        let changed = false;
        for (const [id, o] of origins) {
          const nx = Math.max(16, Math.round(o.x + lastDelta.dx));
          const ny = Math.max(16, Math.round(o.y + lastDelta.dy));
          nextPositions[id] = { x: nx, y: ny };
          if (nx !== o.x || ny !== o.y) changed = true;
        }

        if (dropTargetComment) {
          deferredRender = false;
          store.batch('移入备注组', () => {
            if (changed) store.setUnfiledPositions(containerId, nextPositions);
            store.setUnfiledCommentMembership(containerId, movingIds, dropTargetComment);
          });
          toast?.show('已加入备注组');
        } else if (changed) {
          deferredRender = false;
          store.setUnfiledPositions(containerId, nextPositions);
        } else if (deferredRender) {
          deferredRender = false;
          render();
        }
      };

      activeDragCleanup = cleanupListeners;
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    };

    itemEl.addEventListener('pointerdown', onDown);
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
    const finish = (save: boolean): void => {
      if (committed) return;
      committed = true;
      const next = input.value.trim() || '备注';
      input.remove();
      titleEl.hidden = false;
      if (save && next !== comment.title) {
        store.updateUnfiledComment(containerId, comment.id, { title: next });
      }
    };

    input.addEventListener('keydown', (ev: KeyboardEvent) => {
      ev.stopPropagation();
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
    const boxMap = new Map<string, RectBox>();
    for (const b of measureItemBoxes()) boxMap.set(b.id, b);
    const memberBoxes = comment.nodeIds
      .map((id) => boxMap.get(id))
      .filter((b): b is RectBox => Boolean(b));
    if (memberBoxes.length === 0) return;
    const memberSet = new Set(comment.nodeIds);
    const obstacles = [...measureItemBoxes(memberSet), ...measureCommentFrameBoxes(comment.id)];
    const positions = computeCommentGatherPositions(memberBoxes, obstacles, boardEl?.clientWidth || 860);
    store.setUnfiledPositions(containerId, positions);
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
    selectComment(comment.id);
    menu.open(ev.clientX, ev.clientY, [
      {
        label: '重命名备注',
        onClick: () => startCommentInlineRename(frameEl, containerId, comment),
      },
      {
        label: '整理组内节点',
        onClick: () => tidySingleCommentGroup(containerId, comment),
      },
      {
        label: `选中组内全部节点 (${comment.nodeIds.length})`,
        onClick: () => {
          clearSelectedComment();
          applyProjectSelection(comment.nodeIds);
        },
      },
      { separator: true },
      {
        label: '解散备注框（保留节点）',
        hint: 'Delete',
        onClick: () => {
          if (store.dissolveUnfiledComment(containerId, comment.id)) {
            selectedCommentId = null;
            toast?.show('已解散备注框（组内节点已保留）');
            opts.onPanelRefresh?.();
          }
        },
      },
      {
        label: `删除备注组及 ${comment.nodeIds.length} 个节点`,
        danger: true,
        onClick: () => {
          const doDelete = (): void => {
            store.deleteUnfiledCommentWithNodes(containerId, comment.id);
            selectedCommentId = null;
            toast?.show('已删除备注组及组内节点');
            opts.onPanelRefresh?.();
          };
          if (dialog) {
            void dialog
              .confirm({
                title: '删除备注组及组内节点',
                message: `确定删除备注组「${comment.title || '备注'}」及其包含的 ${comment.nodeIds.length} 个节点吗？按 Ctrl+Z 可撤销。`,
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

    for (const cm of comments) {
      const memberBoxes = cm.nodeIds
        .map((id) => placedBoxMap.get(id))
        .filter((b): b is RectBox => Boolean(b));
      const bounds = computeCommentBounds(memberBoxes);
      if (!bounds) continue;

      const titleSpan = h('span', { class: 'freeform-comment-title' }, cm.title || '备注');
      const countSpan = h('span', { class: 'freeform-comment-count' }, String(cm.nodeIds.length));
      const dissolveBtn = h(
        'button',
        {
          class: 'freeform-comment-close',
          type: 'button',
          title: '仅移除备注框（保留组内节点）',
          'aria-label': '解散备注框',
          onpointerdown: (ev: PointerEvent) => ev.stopPropagation(),
          onclick: (ev: MouseEvent) => {
            ev.stopPropagation();
            if (store.dissolveUnfiledComment(containerId, cm.id)) {
              if (selectedCommentId === cm.id) selectedCommentId = null;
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
          title: '拖动移动整个备注组；双击重命名；右键更多操作',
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
          class: `freeform-comment${selectedCommentId === cm.id ? ' is-selected' : ''}`,
          dataset: { commentId: cm.id, containerId },
          style: {
            left: `${bounds.x}px`,
            top: `${bounds.y}px`,
            width: `${bounds.width}px`,
            height: `${bounds.height}px`,
            ...(cm.color ? { '--comment-accent': cm.color } : {}),
          },
          onclick: (ev: MouseEvent) => {
            if (suppressTrailingClick) {
              suppressTrailingClick = false;
              return;
            }
            if (ev.target instanceof Element && ev.target.closest('button, input')) return;
            ev.stopPropagation();
            selectComment(cm.id);
          },
          oncontextmenu: (ev: MouseEvent) => {
            openCommentContextMenu(ev, containerId, cm, frameEl);
          },
        },
        [headEl]
      );

      // 整组拖拽（拖动备注标题栏或底板空白处，使用 window 临时监听防打断、防吞点击）
      frameEl.addEventListener('pointerdown', (ev: PointerEvent) => {
        if (ev.button !== 0 || ev.pointerType === 'touch' || spaceDown) return;
        if (ev.shiftKey) return;
        if (ev.target instanceof Element && ev.target.closest('button, input')) return;
        ev.stopPropagation();

        activeDragCleanup?.();

        const pid = ev.pointerId;
        const sx = ev.clientX;
        const sy = ev.clientY;
        const sScrollL = boardEl?.scrollLeft ?? 0;
        const sScrollT = boardEl?.scrollTop ?? 0;
        let moved = false;
        let lastDelta = { dx: 0, dy: 0 };
        const frameOrigin = {
          x: parseFloat(frameEl.style.left) || 8,
          y: parseFloat(frameEl.style.top) || 8,
          width: parseFloat(frameEl.style.width) || frameEl.offsetWidth,
          height: parseFloat(frameEl.style.height) || frameEl.offsetHeight,
        };
        const memberOrigins = new Map<string, FreeformPos>();
        const memberEls = new Map<string, HTMLElement>();
        for (const nid of cm.nodeIds) {
          const el = stageEl?.querySelector<HTMLElement>(
            `:scope > .unfiled-item[data-unfiled-node-id="${nid}"]`
          );
          if (!el) continue;
          memberEls.set(nid, el);
          memberOrigins.set(nid, {
            x: parseFloat(el.style.left) || el.offsetLeft || 20,
            y: parseFloat(el.style.top) || el.offsetTop || 20,
          });
        }

        const cleanupListeners = (): void => {
          window.removeEventListener('pointermove', onFrameMove);
          window.removeEventListener('pointerup', finishFrameDrag);
          window.removeEventListener('pointercancel', finishFrameDrag);
          if (activeDragCleanup === cleanupListeners) activeDragCleanup = null;
        };

        const onFrameMove = (moveEv: PointerEvent): void => {
          if (moveEv.pointerId !== pid) return;
          const scrollDx = (boardEl?.scrollLeft ?? 0) - sScrollL;
          const scrollDy = (boardEl?.scrollTop ?? 0) - sScrollT;
          const rawDx = moveEv.clientX - sx + scrollDx;
          const rawDy = moveEv.clientY - sy + scrollDy;
          if (!moved && Math.hypot(rawDx, rawDy) < 4) return;
          if (!moved) {
            moved = true;
            setFreeformDragging(true);
            try {
              window.getSelection()?.removeAllRanges();
            } catch {
              /* 忽略 */
            }
            frameEl.classList.add('is-dragging-freeform');
            for (const el of memberEls.values()) el.classList.add('is-dragging-freeform');
          }
          moveEv.preventDefault();

          const canvasRect = canvasEl.getBoundingClientRect();
          const insideCanvas =
            moveEv.clientX >= canvasRect.left &&
            moveEv.clientX <= canvasRect.right &&
            moveEv.clientY >= canvasRect.top &&
            moveEv.clientY <= canvasRect.bottom;
          canvasEl.classList.toggle('is-drop-from-unfiled', insideCanvas);

          const memberSet = new Set(cm.nodeIds);
          const peers = [...measureItemBoxes(memberSet), ...measureCommentFrameBoxes(cm.id)];
          const snap = computeFreeformSnap(
            {
              x: frameOrigin.x + rawDx,
              y: frameOrigin.y + rawDy,
              width: frameOrigin.width,
              height: frameOrigin.height,
            },
            peers,
            { disableSnap: moveEv.altKey, minPad: 8 }
          );

          const dx = snap.x - frameOrigin.x;
          const dy = snap.y - frameOrigin.y;
          lastDelta = { dx, dy };

          frameEl.style.left = `${snap.x}px`;
          frameEl.style.top = `${snap.y}px`;
          for (const [nid, el] of memberEls) {
            const o = memberOrigins.get(nid)!;
            el.style.left = `${Math.max(16, Math.round(o.x + dx))}px`;
            el.style.top = `${Math.max(16, Math.round(o.y + dy))}px`;
          }
          renderGuides(insideCanvas ? [] : snap.guides);
          syncStageSize();
        };

        const finishFrameDrag = (upEv: PointerEvent): void => {
          if (upEv.pointerId !== pid) return;
          cleanupListeners();
          const wasMoved = moved;
          moved = false;
          frameEl.classList.remove('is-dragging-freeform');
          for (const el of memberEls.values()) el.classList.remove('is-dragging-freeform');
          canvasEl.classList.remove('is-drop-from-unfiled');
          renderGuides([]);
          if (!wasMoved) return;
          armTrailingClickSuppression();

          const isCancel = upEv.type === 'pointercancel';
          const canvasRect = canvasEl.getBoundingClientRect();
          const droppedOnCanvas =
            !isCancel &&
            upEv.clientX >= canvasRect.left &&
            upEv.clientX <= canvasRect.right &&
            upEv.clientY >= canvasRect.top &&
            upEv.clientY <= canvasRect.bottom;

          isDraggingFreeform = false;
          document.body.classList.remove('is-dragging-freeform');

          if (droppedOnCanvas && opts.onCrossDropToCanvas) {
            const accepted = opts.onCrossDropToCanvas(cm.nodeIds, upEv.clientX, upEv.clientY);
            if (accepted) {
              deferredRender = false;
              return;
            }
          }

          const nextPos: Record<string, FreeformPos> = {};
          let changed = false;
          for (const [nid, o] of memberOrigins) {
            const nx = Math.max(16, Math.round(o.x + lastDelta.dx));
            const ny = Math.max(16, Math.round(o.y + lastDelta.dy));
            nextPos[nid] = { x: nx, y: ny };
            if (nx !== o.x || ny !== o.y) changed = true;
          }
          if (changed) {
            deferredRender = false;
            store.setUnfiledPositions(containerId, nextPos);
          } else if (deferredRender) {
            deferredRender = false;
            render();
          }
        };

        activeDragCleanup = cleanupListeners;
        window.addEventListener('pointermove', onFrameMove);
        window.addEventListener('pointerup', finishFrameDrag);
        window.addEventListener('pointercancel', finishFrameDrag);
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
      selectedCommentId = null;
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
    if (selectedCommentId && !comments.some((c) => c.id === selectedCommentId)) {
      selectedCommentId = null;
    }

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

    // 基于真实渲染宽高更新每个卡片的 box，再渲染蓝图备注框（位于卡片下层）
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

  function syncSelectionClasses(): void {
    const sel = store.selection;
    if (sel.nodeId !== null || sel.axisId !== null) {
      clearSelectedComment();
    }
    for (const [id, li] of nodeElMap) {
      const card = directCardOf(li);
      if (!card) continue;
      const selected = sel.nodeIds.includes(id);
      const isPrimary = sel.nodeId === id;
      card.classList.toggle('is-selected', selected);
      card.classList.toggle('is-primary', isPrimary);
      card.setAttribute('aria-selected', selected ? 'true' : 'false');
    }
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

  function createCommentFromSelection(): string | null {
    if (resizer) resizer.setCollapsed(false);
    if (!stageEl || !boardEl) return null;

    if (scope === 'knowledge' && knowledgeAdapter) {
      const selIds = knowledgeAdapter.getSelectedNodeIds();
      if (selIds.length === 0) {
        toast?.show('请先在资料库中框选或点击选中要分组的卡片，再添加备注（快捷键 C）', {
          kind: 'warn',
        });
        return null;
      }
      const cid = knowledgeAdapter.createCommentFromSelection(stageEl, boardEl.clientWidth || 860);
      if (cid) {
        pendingRenameCommentId = cid;
        render();
        opts.onPanelRefresh?.();
        toast?.show(`已将 ${selIds.length} 张资料卡片聚拢为备注组`);
      }
      return cid;
    }

    const selIds = getSelectedBoardNodeIds();
    if (selIds.length === 0) {
      toast?.show('请先在自由画板中框选或点击选中要分组的节点，再添加备注（快捷键 C）', {
        kind: 'warn',
      });
      return null;
    }

    const { containerId } = getScopeData();
    const selSet = new Set(selIds);
    const allBoxes = measureItemBoxes();
    const selectedBoxes = allBoxes.filter((b) => selSet.has(b.id));
    const obstacleBoxes = [...allBoxes.filter((b) => !selSet.has(b.id)), ...measureCommentFrameBoxes()];
    const gathered = computeCommentGatherPositions(selectedBoxes, obstacleBoxes, boardEl.clientWidth || 860);

    const cid = store.createUnfiledComment(containerId, selIds, gathered, '备注', '');
    if (cid) {
      pendingRenameCommentId = cid;
      selectedCommentId = cid;
      store.select(null);
      render();
      opts.onPanelRefresh?.();
      toast?.show(`已将 ${selIds.length} 个画板节点聚拢并添加备注组`);
    }
    return cid;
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
    const sel = getSelectedComment();
    if (!sel) return false;
    const { containerId, comment } = sel;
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
          `.freeform-comment[data-comment-id="${comment.id}"] .freeform-comment-title`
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
        h('div', { class: 'knowledge-panel-badge' }, `自由画板 · 蓝图备注组（${comment.nodeIds.length} 个节点）`),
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
                applyProjectSelection(comment.nodeIds);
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
                  selectedCommentId = null;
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
                store.deleteUnfiledCommentWithNodes(containerId, comment.id);
                selectedCommentId = null;
                toast?.show('已删除备注组及组内节点');
                opts.onPanelRefresh?.();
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
    const item = stageEl?.querySelector<HTMLElement>(`.unfiled-item[data-unfiled-node-id="${nodeId}"]`);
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
      const el = stageEl!.querySelector<HTMLElement>(`.unfiled-item[data-unfiled-node-id="${id}"]`);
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
    setCommentDropHighlight(null);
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
    activeDragCleanup?.();
    activeDragCleanup = null;
    isDraggingFreeform = false;
    deferredRender = false;
    document.body.classList.remove('is-dragging-freeform');
    workbenchEl.removeEventListener('pointerdown', onCapturePointerDown, true);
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
    clearSelectedComment,
    renderCommentPanel,
    createCommentFromSelection,
    findCommentContainingNode,
    removeNodesFromComment,
    revealNode,
    addNodeInActiveScope,
    autoTidyActiveScope,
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
