import {
  GLOBAL_UNFILED_ID,
  branchColor,
  computeAutoTidyPositions,
  computeFreeformSnap,
  findNextFreeSlot,
  hasOwn,
  type FreeformPos,
  type RectBox,
  type SnapGuideLine,
  type TimelineStore,
} from '../../core/index.ts';
import { clear, h, svgEl } from '../dom.ts';
import {
  directCardOf,
  patchNodeCard,
  renderNodeItem,
  type NodeCardContext,
} from '../canvas/node-card.ts';
import type { InlineRenameApi } from '../canvas/rename.ts';
import type { UnfiledResizerApi } from '../shell/unfiled-resizer.ts';
import type { AssetRuntimeProvider, UiActionHooks } from '../types.ts';

export type UnfiledScope = 'page' | 'global' | 'knowledge';

export interface KnowledgeWorkbenchAdapter {
  getCount(): number;
  getSelectedNodeId(): string | null;
  renderToolbarExtra(): HTMLElement | null;
  renderBoard(stageEl: HTMLElement, guidesEl: SVGSVGElement, onSelect: (id: string | null) => void): void;
  addNode(pos?: FreeformPos): string | null;
  autoTidy(containerWidth: number): void;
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
  onSelectionSync?: () => void;
  onCrossDropToCanvas?: (nodeId: string, clientX: number, clientY: number) => boolean;
}

export interface UnfiledWorkbenchApi {
  render(): void;
  patchNode(nodeId: string): boolean;
  syncSelectionClasses(): void;
  setScope(scope: UnfiledScope, expand?: boolean): void;
  getScope(): UnfiledScope;
  getActiveContainerId(): string;
  revealNode(nodeId: string): boolean;
  addNodeInActiveScope(): string | null;
  autoTidyActiveScope(): void;
  setKnowledgeAdapter(adapter: KnowledgeWorkbenchAdapter | null): void;
  /** 将画布上的节点拖放到下方工作区（坐标为视口 clientX/clientY） */
  acceptProjectDrop(nodeIds: readonly string[], clientX: number, clientY: number): boolean;
  clearDropHighlight(): void;
  setDropHover(active: boolean, clientX?: number, clientY?: number): void;
  destroy(): void;
}

/**
 * 画布正下方的 2D 游离节点工作区：
 * - 支持「当前页」「项目全局」（及批次 3 接入的「知识库」）三级作用域切换；
 * - 实时测量异形卡片真实宽高，拖拽时提供 6 轴边缘/中心/等间距智能磁吸对齐线（按住 Alt 临时关闭）；
 * - 拖拽松手单次提交 Immer 补丁记录坐标；支持一键自动整理排布与主画布双向拖拽。
 */
export function createUnfiledWorkbench(opts: UnfiledWorkbenchOptions): UnfiledWorkbenchApi {
  const { workbenchEl, canvasEl, store, assets, rename, resizer, hooks } = opts;

  let scope: UnfiledScope = 'page';
  let knowledgeAdapter: KnowledgeWorkbenchAdapter | null = null;
  let hoverExpandTimer: ReturnType<typeof setTimeout> | null = null;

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
  let toggleBtn: HTMLButtonElement | null = null;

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
      '知识库 (0)'
    ) as HTMLButtonElement;

    toggleBtn = h(
      'button',
      {
        class: 'btn btn-small unfiled-toggle-btn',
        type: 'button',
        'data-action': 'toggle-unfiled',
        onclick: () => {
          if (!resizer) return;
          resizer.setCollapsed(!resizer.getState().collapsed);
          syncToggleLabel();
        },
      },
      '展开'
    ) as HTMLButtonElement;

    headerEl = h('div', { class: 'unfiled-header' }, [
      h('div', { class: 'unfiled-header-left' }, [
        h('span', { class: 'unfiled-label' }, '游离工作区'),
        h('span', { class: 'seg unfiled-scope-seg', role: 'tablist', 'aria-label': '游离节点作用域' }, [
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
            title: '在当前游离工作区新建节点',
            onclick: () => {
              addNodeInActiveScope();
            },
          },
          '＋ 新建游离节点'
        ),
        h(
          'button',
          {
            class: 'btn btn-small',
            type: 'button',
            'data-action': 'tidy-unfiled',
            title: '按实际卡片尺寸自动对齐整理排布',
            onclick: () => {
              autoTidyActiveScope();
            },
          },
          '自动整理'
        ),
        toggleBtn,
      ]),
    ]);

    extraBarEl = h('div', { class: 'unfiled-extra-bar', hidden: true });
    guidesEl = svgEl('svg', { class: 'unfiled-guides', 'aria-hidden': 'true' });
    stageEl = h('div', { class: 'unfiled-stage' }, [guidesEl]);
    boardEl = h(
      'div',
      {
        class: 'unfiled-board',
        onclick: (ev: MouseEvent) => {
          if (ev.target instanceof Element && ev.target.closest('.node-card, button, a, input, textarea, select')) {
            return;
          }
          store.select(null);
        },
      },
      [stageEl]
    );

    clear(workbenchEl);
    workbenchEl.append(headerEl, extraBarEl, boardEl);
  }

  function syncToggleLabel(): void {
    if (!toggleBtn || !resizer) return;
    const collapsed = resizer.getState().collapsed;
    toggleBtn.textContent = collapsed ? '展开' : '收起';
    toggleBtn.setAttribute('aria-expanded', String(!collapsed));
  }

  function getActiveContainerId(): string {
    if (scope === 'global') return GLOBAL_UNFILED_ID;
    return store.unfiledId(store.activePage().id);
  }

  function getScopeIdsAndPos(): { ids: readonly string[]; posMap: Record<string, FreeformPos>; containerId: string } {
    if (scope === 'global') {
      return {
        ids: store.content.globalUnfiled ?? [],
        posMap: store.content.globalUnfiledPos ?? {},
        containerId: GLOBAL_UNFILED_ID,
      };
    }
    const page = store.activePage();
    return {
      ids: page.unfiled,
      posMap: page.unfiledPos ?? {},
      containerId: store.unfiledId(page.id),
    };
  }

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

  function measurePeerBoxes(excludeId?: string): RectBox[] {
    if (!stageEl) return [];
    const boxes: RectBox[] = [];
    const items = stageEl.querySelectorAll<HTMLElement>(':scope > .unfiled-item');
    for (let i = 0; i < items.length; i++) {
      const el = items[i]!;
      const id = el.dataset.unfiledNodeId || '';
      if (!id || id === excludeId) continue;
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

  function syncStageSize(): void {
    if (!stageEl || !boardEl) return;
    let maxX = boardEl.clientWidth || 640;
    let maxY = Math.max(boardEl.clientHeight || 160, 140);
    const items = stageEl.querySelectorAll<HTMLElement>(':scope > .unfiled-item');
    for (let i = 0; i < items.length; i++) {
      const el = items[i]!;
      const right = (parseFloat(el.style.left) || 0) + el.offsetWidth + 48;
      const bottom = (parseFloat(el.style.top) || 0) + el.offsetHeight + 48;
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

  function attachItemDrag(itemEl: HTMLElement, nodeId: string, containerId: string): void {
    let pointerId: number | null = null;
    let startX = 0;
    let startY = 0;
    let originLeft = 0;
    let originTop = 0;
    let moved = false;
    let lastPos: FreeformPos = { x: 20, y: 20 };

    const onDown = (ev: PointerEvent): void => {
      if (ev.button !== 0 || ev.pointerType === 'touch') return;
      if (
        ev.target instanceof Element &&
        ev.target.closest('button, a, input, textarea, select, .rename-input, .thumb')
      ) {
        return;
      }
      const rootCard = directCardOf(itemEl.querySelector('li.node'));
      if (rootCard && !rootCard.contains(ev.target as Node)) return;

      pointerId = ev.pointerId;
      startX = ev.clientX;
      startY = ev.clientY;
      originLeft = parseFloat(itemEl.style.left) || 20;
      originTop = parseFloat(itemEl.style.top) || 20;
      moved = false;
      lastPos = { x: originLeft, y: originTop };
      try {
        itemEl.setPointerCapture(ev.pointerId);
      } catch {
        /* 忽略 */
      }
    };

    const onMove = (ev: PointerEvent): void => {
      if (pointerId === null || ev.pointerId !== pointerId) return;
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!moved && Math.hypot(dx, dy) < 4) return;
      if (!moved) {
        moved = true;
        itemEl.classList.add('is-dragging-freeform');
      }

      const canvasRect = canvasEl.getBoundingClientRect();
      const insideCanvas =
        ev.clientX >= canvasRect.left &&
        ev.clientX <= canvasRect.right &&
        ev.clientY >= canvasRect.top &&
        ev.clientY <= canvasRect.bottom;
      canvasEl.classList.toggle('is-drop-from-unfiled', insideCanvas);

      const peers = measurePeerBoxes(nodeId);
      const snap = computeFreeformSnap(
        {
          x: originLeft + dx,
          y: originTop + dy,
          width: Math.max(itemEl.offsetWidth, 120),
          height: Math.max(itemEl.offsetHeight, 44),
        },
        peers,
        { disableSnap: ev.altKey }
      );
      lastPos = { x: snap.x, y: snap.y };
      itemEl.style.left = `${snap.x}px`;
      itemEl.style.top = `${snap.y}px`;
      renderGuides(insideCanvas ? [] : snap.guides);
      syncStageSize();
    };

    const onUp = (ev: PointerEvent): void => {
      if (pointerId === null || ev.pointerId !== pointerId) return;
      const wasMoved = moved;
      pointerId = null;
      moved = false;
      itemEl.classList.remove('is-dragging-freeform');
      canvasEl.classList.remove('is-drop-from-unfiled');
      renderGuides([]);
      try {
        itemEl.releasePointerCapture(ev.pointerId);
      } catch {
        /* 忽略 */
      }
      if (!wasMoved) return;

      const canvasRect = canvasEl.getBoundingClientRect();
      const droppedOnCanvas =
        ev.clientX >= canvasRect.left &&
        ev.clientX <= canvasRect.right &&
        ev.clientY >= canvasRect.top &&
        ev.clientY <= canvasRect.bottom;

      if (droppedOnCanvas && opts.onCrossDropToCanvas) {
        const accepted = opts.onCrossDropToCanvas(nodeId, ev.clientX, ev.clientY);
        if (accepted) return;
      }

      if (lastPos.x !== originLeft || lastPos.y !== originTop) {
        store.setUnfiledPositions(containerId, { [nodeId]: lastPos });
      }
    };

    itemEl.addEventListener('pointerdown', onDown);
    itemEl.addEventListener('pointermove', onMove);
    itemEl.addEventListener('pointerup', onUp);
    itemEl.addEventListener('pointercancel', onUp);
  }

  function render(): void {
    ensureScaffold();
    if (!stageEl || !guidesEl || !extraBarEl) return;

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
        scopeKnowledgeBtn.textContent = `知识库 (${knowledgeAdapter.getCount()})`;
        scopeKnowledgeBtn.classList.toggle('is-active', scope === 'knowledge');
      } else {
        scopeKnowledgeBtn.hidden = true;
      }
    }
    workbenchEl.dataset.scope = scope;
    syncToggleLabel();

    nodeElMap.clear();
    clear(stageEl);
    stageEl.appendChild(guidesEl);
    renderGuides([]);

    if (scope === 'knowledge' && knowledgeAdapter) {
      const extra = knowledgeAdapter.renderToolbarExtra();
      clear(extraBarEl);
      if (extra) {
        extraBarEl.hidden = false;
        extraBarEl.appendChild(extra);
      } else {
        extraBarEl.hidden = true;
      }
      knowledgeAdapter.renderBoard(stageEl, guidesEl, () => {
        opts.onSelectionSync?.();
      });
      syncStageSize();
      return;
    }

    extraBarEl.hidden = true;
    clear(extraBarEl);

    const { ids, posMap, containerId } = getScopeIdsAndPos();
    if (ids.length === 0) {
      stageEl.appendChild(
        h(
          'div',
          { class: 'unfiled-empty' },
          scope === 'global'
            ? '项目全局游离区为空：点「＋ 新建游离节点」暂存跨页灵感，或把画布上的节点拖到这里中转。'
            : '当前页游离区为空：点「＋ 新建游离节点」自由记录，拖动卡片时会自动出现智能对齐线。'
        )
      );
      syncStageSize();
      return;
    }

    const placedBoxes: RectBox[] = [];
    const boardW = boardEl?.clientWidth || 860;

    ids.forEach((nid, index) => {
      const savedPos = hasOwn(posMap, nid) ? posMap[nid] : undefined;
      const pos = savedPos ?? findNextFreeSlot(placedBoxes, 190, 78, boardW, 20, 20);
      placedBoxes.push({ id: nid, x: pos.x, y: pos.y, width: 190, height: 78 });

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
    });

    syncStageSize();
    syncSelectionClasses();
  }

  function patchNode(nodeId: string): boolean {
    const li = nodeElMap.get(nodeId);
    if (!li || !li.isConnected) return false;
    patchNodeCard(cardCtx, nodeId);
    syncStageSize();
    return true;
  }

  function syncSelectionClasses(): void {
    const sel = store.selection;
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
    const existing = measurePeerBoxes();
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
    if (scope === 'knowledge' && knowledgeAdapter) {
      knowledgeAdapter.autoTidy(width);
      render();
      return;
    }
    const { ids, containerId } = getScopeIdsAndPos();
    if (ids.length === 0 || !stageEl) return;
    const cards = ids.map((id) => {
      const el = stageEl!.querySelector<HTMLElement>(`.unfiled-item[data-unfiled-node-id="${id}"]`);
      return {
        id,
        width: el ? Math.max(el.offsetWidth, 140) : 190,
        height: el ? Math.max(el.offsetHeight, 56) : 78,
      };
    });
    const positions = computeAutoTidyPositions(cards, width, 20, 20);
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
    renderGuides([]);
  }

  function acceptProjectDrop(nodeIds: readonly string[], clientX: number, clientY: number): boolean {
    const wbRect = workbenchEl.getBoundingClientRect();
    if (clientY < wbRect.top || clientY > wbRect.bottom || clientX < wbRect.left || clientX > wbRect.right) {
      return false;
    }
    if (resizer?.getState().collapsed) {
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
    nodeElMap.clear();
  }

  return {
    render,
    patchNode,
    syncSelectionClasses,
    setScope,
    getScope: () => scope,
    getActiveContainerId,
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
