import {
  branchColor,
  type Axis,
  type Page,
  type TimelineStore,
  type ViewOrientation,
} from '../../core/index.ts';
import { h } from '../dom.ts';
import type { AssetRuntimeProvider, UiActionHooks } from '../types.ts';
import { createConnectors, type ConnectorsController } from './connectors.ts';
import { attachCanvasDnd, type CanvasDndExternalHandlers } from './dnd.ts';
import {
  directCardOf,
  patchNodeCard,
  renderNodeItem,
  type NodeCardContext,
} from './node-card.ts';
import { createInlineRename, type InlineRenameApi } from './rename.ts';
import { attachCanvasPanAndMarquee } from './pan-marquee.ts';
import { createZoomController, type ZoomController } from './zoom.ts';

export interface CanvasViewOptions {
  canvasEl: HTMLElement;
  panelEl: HTMLElement | null;
  store: TimelineStore;
  assets: AssetRuntimeProvider;
  hooks: Pick<
    UiActionHooks,
    | 'onFollowLink'
    | 'onOpenMediaPreview'
    | 'onOpenNodeContextMenu'
    | 'onOpenAxisContextMenu'
    | 'onOpenCanvasContextMenu'
  >;
  onZoomChange?: (scale: number) => void;
  externalDnd?: CanvasDndExternalHandlers;
}

export interface CanvasViewApi {
  renderFull(): void;
  patchNode(nodeId: string): boolean;
  syncSelectionClasses(): void;
  scrollToNode(nodeId: string): void;
  centerNode(nodeId: string): boolean;
  focusSelectedCard(): void;
  scrollToAxis(axisId: string): void;
  centerAxis(axisId: string): boolean;
  getNodeElement(nodeId: string): HTMLLIElement | null;
  readonly zoom: ZoomController;
  readonly connectors: ConnectorsController;
  readonly rename: InlineRenameApi;
  destroy(): void;
}

function escapeAttrValue(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return value.replace(/["\\]/g, '\\$&');
}

export function createCanvasView(opts: CanvasViewOptions): CanvasViewApi {
  const { canvasEl, panelEl, store, assets, hooks, onZoomChange } = opts;

  const nodeElMap = new Map<string, HTMLLIElement>();
  const rename = createInlineRename(canvasEl, store);
  const zoom = createZoomController(canvasEl, panelEl, (scale) => {
    onZoomChange?.(scale);
    connectors.schedule();
  });
  const connectors = createConnectors(
    canvasEl,
    store,
    () => zoom.get(),
    () => {
      if (store.viewState.view === 'horizontal' || store.viewState.view === 'fishbone') {
        relayoutActiveAxes();
        zoom.syncSizer();
      }
    }
  );

  const cardCtx: NodeCardContext = {
    store,
    assets,
    hooks,
    rename,
    nodeElMap,
    onScheduleConnectors: () => connectors.schedule(),
  };

  const detachDnd = attachCanvasDnd(canvasEl, store, () => connectors.schedule(), opts.externalDnd);
  const panMarquee = attachCanvasPanAndMarquee(canvasEl, store);

  function renderAxis(axis: Axis, orientation: ViewOrientation): HTMLElement {
    const selected = store.selection.axisId === axis.id;
    const isFav = store.isFavoriteAxis(axis.id);
    const body = h(
      'ol',
      { class: 'axis-body' },
      axis.nodes.map((nid, index) =>
        renderNodeItem(cardCtx, nid, 0, branchColor(index, store.viewState.theme), false)
      )
    );

    if (axis.nodes.length === 0) {
      body.appendChild(
        h('li', { class: 'axis-empty' }, [
          h('span', { class: 'axis-empty-title' }, '还没有节点'),
          h(
            'button',
            {
              class: 'btn btn-small btn-primary axis-empty-btn',
              type: 'button',
              onclick: (event: MouseEvent) => {
                event.stopPropagation();
                store.addNodeToAxis(axis.id);
              },
            },
            '＋ 新建首个节点'
          ),
          h(
            'span',
            { class: 'axis-empty-hint' },
            '也可按 Ctrl+V 粘贴缩进文本直接建树'
          ),
        ])
      );
    }

    const head = h(
      'div',
      {
        class: 'axis-head',
        draggable: true,
        oncontextmenu: (event: MouseEvent) => {
          event.preventDefault();
          event.stopPropagation();
          store.select(null, axis.id);
          hooks.onOpenAxisContextMenu(event, axis.id);
        },
      },
      [
        h(
          'span',
          {
            class: 'axis-grip',
            'aria-hidden': 'true',
            title: '拖动调整时间轴顺序',
          },
          '⋮⋮'
        ),
        h(
          'button',
          {
            class: `axis-title${selected ? ' is-selected' : ''}`,
            type: 'button',
            title: '选中这条时间轴；双击可改名',
            onclick: (event: MouseEvent) => {
              event.stopPropagation();
              store.select(null, axis.id);
            },
            ondblclick: (event: MouseEvent) => {
              event.stopPropagation();
              event.preventDefault();
              rename.startAxisRename(axis.id);
            },
          },
          axis.title || '未命名时间轴'
        ),
        h(
          'button',
          {
            class: `axis-fav-btn${isFav ? ' is-fav' : ''}`,
            type: 'button',
            title: isFav ? '取消收藏这条时间轴' : '收藏这条时间轴',
            'aria-label': isFav
              ? `取消收藏「${axis.title || '未命名时间轴'}」`
              : `收藏「${axis.title || '未命名时间轴'}」`,
            'aria-pressed': String(isFav),
            onclick: (event: MouseEvent) => {
              event.stopPropagation();
              store.toggleFavoriteAxis(axis.id);
            },
          },
          isFav ? '★' : '☆'
        ),
        h('span', { class: 'axis-count' }, `${axis.nodes.length} 个顶层节点`),
        h(
          'button',
          {
            class: 'axis-add',
            type: 'button',
            title: '在这条时间轴末尾新增节点',
            onclick: (event: MouseEvent) => {
              event.stopPropagation();
              store.addNodeToAxis(axis.id);
            },
          },
          '＋ 节点'
        ),
      ]
    );

    const hasRootTimes = axis.nodes.some((nid) => Boolean(store.findNode(nid)?.time));

    return h(
      'section',
      {
        class:
          `axis axis-${orientation}` +
          (selected ? ' is-selected' : '') +
          (hasRootTimes ? ' has-root-times' : ''),
        dataset: {
          axisId: axis.id,
          containerId: axis.id,
        },
      },
      [head, body]
    );
  }

  function renderUnfiled(page: Page, orientation: ViewOrientation): HTMLElement | null {
    const ids = page.unfiled;
    if (!ids || ids.length === 0) return null;

    const unfiledId = store.unfiledId(page.id);
    const body = h(
      'ol',
      { class: 'axis-body unfiled-body' },
      ids.map((nid, index) =>
        renderNodeItem(cardCtx, nid, 0, branchColor(index, store.viewState.theme), true)
      )
    );

    const head = h('div', { class: 'axis-head' }, [
      h('span', { class: 'axis-title unfiled-title' }, '未归类'),
      h('span', { class: 'axis-count' }, `${ids.length} 个节点`),
      h('span', { class: 'unfiled-hint' }, '拖到某条时间轴上，或者右键删除'),
    ]);

    return h(
      'section',
      {
        class: `axis axis-${orientation} axis-unfiled`,
        dataset: {
          axisId: unfiledId,
          containerId: unfiledId,
        },
      },
      [head, body]
    );
  }

  const HEAD_TO_FIRST_GAP = 44;
  const MIN_AXIS_SEG_GAP = 56;
  const LEVEL1_TRUNK_GAP = 36;
  const SIDE_SUBTREE_CLEARANCE = 34;
  const ROOT_TO_CHILDREN_GAP = 34;
  const HORIZ_TOP_PAD = 24;
  const HORIZ_BOTTOM_PAD = 24;
  const HORIZ_RIGHT_PAD = 24;

  function layoutHorizontalAxis(axisEl: HTMLElement): void {
    const headEl = axisEl.querySelector<HTMLElement>(':scope > .axis-head');
    const bodyEl = axisEl.querySelector<HTMLElement>(':scope > .axis-body');
    if (!headEl || !bodyEl) return;

    const headW = headEl.offsetWidth;
    const headH = headEl.offsetHeight;
    const rootLis = Array.from(bodyEl.querySelectorAll<HTMLLIElement>(':scope > li.node-root'));

    if (rootLis.length === 0) {
      const emptyEl = bodyEl.querySelector<HTMLElement>(':scope > .axis-empty');
      const emptyW = emptyEl ? emptyEl.offsetWidth : 0;
      const emptyH = emptyEl ? emptyEl.offsetHeight : 0;
      const totalH = Math.ceil(Math.max(headH, emptyH) + 32);
      const totalW = Math.ceil(headW + (emptyEl ? HEAD_TO_FIRST_GAP + emptyW : 0) + HORIZ_RIGHT_PAD);
      axisEl.style.width = `${totalW}px`;
      axisEl.style.height = `${totalH}px`;
      bodyEl.style.width = `${totalW}px`;
      bodyEl.style.height = `${totalH}px`;
      headEl.style.left = '0px';
      headEl.style.top = `${Math.round((totalH - headH) / 2)}px`;
      axisEl.dataset.spineY = String(Math.round(totalH / 2));
      if (emptyEl) {
        emptyEl.style.position = 'absolute';
        emptyEl.style.left = `${Math.round(headW + HEAD_TO_FIRST_GAP)}px`;
        emptyEl.style.top = `${Math.round((totalH - emptyH) / 2)}px`;
      }
      return;
    }

    interface BranchLayout {
      rootLi: HTMLLIElement;
      card: HTMLElement;
      childrenEl: HTMLElement | null;
      side: 'up' | 'down';
      rootW: number;
      rootH: number;
      childrenW: number;
      childrenH: number;
      hasOutsideTime: boolean;
      rootLeft: number;
      childrenLeft: number;
    }

    const branches: BranchLayout[] = [];
    let prevRootRight = headW;
    const sideBound: { up: number; down: number } = { up: headW, down: headW };

    for (let i = 0; i < rootLis.length; i++) {
      const rootLi = rootLis[i]!;
      const side: 'up' | 'down' = i % 2 === 0 ? 'down' : 'up';
      rootLi.dataset.branchSide = side;

      const card = directCardOf(rootLi);
      if (!card) continue;
      const childrenEl = rootLi.querySelector<HTMLElement>(':scope > .node-children');
      const rootW = card.offsetWidth;
      const rootH = card.offsetHeight;
      const childrenW = childrenEl ? childrenEl.offsetWidth : 0;
      const childrenH = childrenEl ? childrenEl.offsetHeight : 0;
      const hasOutsideTime = Boolean(card.querySelector(':scope > .node-time-outside'));

      const fromPrev =
        i === 0 ? headW + HEAD_TO_FIRST_GAP : prevRootRight + MIN_AXIS_SEG_GAP;
      const fromSameSide =
        sideBound[side] > headW ? sideBound[side] + SIDE_SUBTREE_CLEARANCE : 0;
      const rootLeft = Math.max(fromPrev, fromSameSide);
      const rootCenterX = rootLeft + rootW / 2;
      const childrenLeft = rootCenterX + LEVEL1_TRUNK_GAP;
      const branchRight = Math.max(rootLeft + rootW, childrenH > 0 ? childrenLeft + childrenW : 0);

      prevRootRight = rootLeft + rootW;
      sideBound[side] = Math.max(sideBound[side], branchRight);

      branches.push({
        rootLi,
        card,
        childrenEl,
        side,
        rootW,
        rootH,
        childrenW,
        childrenH,
        hasOutsideTime,
        rootLeft,
        childrenLeft,
      });
    }

    let maxUpExtent = headH / 2;
    let maxDownExtent = headH / 2;
    for (const b of branches) {
      const upExtent =
        b.side === 'up'
          ? b.rootH / 2 + (b.childrenH > 0 ? ROOT_TO_CHILDREN_GAP + b.childrenH : 0)
          : b.rootH / 2 + (b.hasOutsideTime ? 26 : 0);
      const downExtent =
        b.side === 'down'
          ? b.rootH / 2 + (b.childrenH > 0 ? ROOT_TO_CHILDREN_GAP + b.childrenH : 0)
          : b.rootH / 2 + (b.hasOutsideTime ? 26 : 0);
      if (upExtent > maxUpExtent) maxUpExtent = upExtent;
      if (downExtent > maxDownExtent) maxDownExtent = downExtent;
    }

    const spineY = Math.ceil(HORIZ_TOP_PAD + maxUpExtent);
    const totalH = Math.ceil(spineY + maxDownExtent + HORIZ_BOTTOM_PAD);
    const totalW = Math.ceil(
      Math.max(headW, prevRootRight, sideBound.up, sideBound.down) + HORIZ_RIGHT_PAD
    );

    axisEl.style.width = `${totalW}px`;
    axisEl.style.height = `${totalH}px`;
    bodyEl.style.width = `${totalW}px`;
    bodyEl.style.height = `${totalH}px`;
    headEl.style.left = '0px';
    headEl.style.top = `${Math.round(spineY - headH / 2)}px`;
    axisEl.dataset.spineY = String(spineY);

    for (const b of branches) {
      b.card.style.left = `${Math.round(b.rootLeft)}px`;
      b.card.style.top = `${Math.round(spineY - b.rootH / 2)}px`;
      if (b.childrenEl) {
        b.childrenEl.style.left = `${Math.round(b.childrenLeft)}px`;
        const childrenTop =
          b.side === 'down'
            ? spineY + b.rootH / 2 + ROOT_TO_CHILDREN_GAP
            : spineY - b.rootH / 2 - ROOT_TO_CHILDREN_GAP - b.childrenH;
        b.childrenEl.style.top = `${Math.round(childrenTop)}px`;
      }
    }
  }

  const COT60 = 1 / Math.sqrt(3);
  const FISHBONE_SPINE_CLEARANCE = 38;
  const FISHBONE_RIB_BRANCH_LEN = 44;
  const FISHBONE_ROOT_TIP_LEAD = 32;
  const FISHBONE_ROOT_TIP_GAP = 8;
  const FISHBONE_MIN_RIB_DY = 68;
  const FISHBONE_CHILD_ROW_GAP = 16;
  const FISHBONE_HEAD_TO_FIRST_ATTACH = 42;
  const FISHBONE_MIN_ATTACH_STEP = 64;
  const FISHBONE_RIB_CLEARANCE = 44;
  const FISHBONE_TOP_PAD = 24;
  const FISHBONE_BOTTOM_PAD = 24;
  const FISHBONE_RIGHT_PAD = 36;

  function layoutFishboneAxis(axisEl: HTMLElement): void {
    const headEl = axisEl.querySelector<HTMLElement>(':scope > .axis-head');
    const bodyEl = axisEl.querySelector<HTMLElement>(':scope > .axis-body');
    if (!headEl || !bodyEl) return;

    const headW = headEl.offsetWidth;
    const headH = headEl.offsetHeight;
    const rootLis = Array.from(bodyEl.querySelectorAll<HTMLLIElement>(':scope > li.node-root'));

    if (rootLis.length === 0) {
      const emptyEl = bodyEl.querySelector<HTMLElement>(':scope > .axis-empty');
      const emptyW = emptyEl ? emptyEl.offsetWidth : 0;
      const emptyH = emptyEl ? emptyEl.offsetHeight : 0;
      const totalH = Math.ceil(Math.max(headH, emptyH) + 32);
      const totalW = Math.ceil(
        headW + (emptyEl ? 44 + emptyW : 0) + FISHBONE_RIGHT_PAD
      );
      axisEl.style.width = `${totalW}px`;
      axisEl.style.height = `${totalH}px`;
      bodyEl.style.width = `${totalW}px`;
      bodyEl.style.height = `${totalH}px`;
      headEl.style.left = '0px';
      headEl.style.top = '16px';
      axisEl.dataset.spineY = String(Math.round(16 + headH / 2));
      axisEl.dataset.backboneEndX = String(Math.round(headW + 44 + emptyW));
      if (emptyEl) {
        emptyEl.style.position = 'absolute';
        emptyEl.style.left = `${Math.round(headW + 44)}px`;
        emptyEl.style.top = '16px';
      }
      return;
    }

    interface FishboneChildRow {
      childLi: HTMLLIElement;
      rowW: number;
      rowH: number;
      rowTop: number;
      localChildLeft: number;
    }

    interface FishboneBranch {
      rootLi: HTMLLIElement;
      card: HTMLElement;
      childrenEl: HTMLElement | null;
      childRows: FishboneChildRow[];
      side: 'up' | 'down';
      attachX: number;
      localTipX: number;
      localTipY: number;
      localRootLeft: number;
      localRootTop: number;
      maxRight: number;
      upExtent: number;
      downExtent: number;
    }

    const branches: FishboneBranch[] = [];
    let prevAttachX = headW;
    const sideEnvelope: { up: number; down: number } = { up: headW, down: headW };
    let maxUpExtent = headH / 2;
    let maxDownExtent = headH / 2;
    let maxRight = headW + 80;

    for (let i = 0; i < rootLis.length; i++) {
      const rootLi = rootLis[i]!;
      const side: 'up' | 'down' = i % 2 === 0 ? 'up' : 'down';
      rootLi.dataset.branchSide = side;

      const card = directCardOf(rootLi);
      if (!card) continue;
      const rootW = card.offsetWidth;
      const rootH = card.offsetHeight;
      const hasOutsideTime = Boolean(card.querySelector(':scope > .node-time-outside'));
      const childrenEl = rootLi.querySelector<HTMLElement>(':scope > .node-children');
      const childLis = childrenEl
        ? Array.from(childrenEl.children).filter(
            (el): el is HTMLLIElement =>
              el instanceof HTMLLIElement && el.classList.contains('node')
          )
        : [];

      const measuredRows = childLis.map((childLi) => {
        const rowW = childLi.offsetWidth;
        const rowH = childLi.offsetHeight;
        const cCard = directCardOf(childLi);
        const cardCyOffset = cCard ? cCard.offsetTop + cCard.offsetHeight / 2 : rowH / 2;
        return { childLi, rowW, rowH, cardCyOffset };
      });

      const stackH =
        measuredRows.reduce((sum, r) => sum + r.rowH, 0) +
        Math.max(0, measuredRows.length - 1) * FISHBONE_CHILD_ROW_GAP;

      const childRows: FishboneChildRow[] = [];
      let localTipX = 0;
      let localTipY = 0;
      let localRootLeft = 0;
      let localRootTop = 0;
      let localRootBottom = 0;
      let localRootRight = 0;
      let upExtent = 0;
      let downExtent = 0;

      if (side === 'up') {
        let curTop = -(FISHBONE_SPINE_CLEARANCE + stackH);
        for (const r of measuredRows) {
          const rowTop = curTop;
          const localCy = rowTop + r.cardCyOffset;
          const dy = Math.max(0, -localCy);
          const localChildLeft = dy * COT60 + FISHBONE_RIB_BRANCH_LEN;
          childRows.push({
            childLi: r.childLi,
            rowW: r.rowW,
            rowH: r.rowH,
            rowTop,
            localChildLeft,
          });
          curTop += r.rowH + FISHBONE_CHILD_ROW_GAP;
        }
        const ribTipDy =
          childRows.length > 0
            ? FISHBONE_SPINE_CLEARANCE + stackH + FISHBONE_ROOT_TIP_LEAD
            : FISHBONE_MIN_RIB_DY;
        localTipX = ribTipDy * COT60;
        localTipY = -ribTipDy;
        localRootTop = localTipY - FISHBONE_ROOT_TIP_GAP - rootH;
        localRootBottom = localTipY - FISHBONE_ROOT_TIP_GAP;
        const rootCenterX = (ribTipDy + FISHBONE_ROOT_TIP_GAP + rootH / 2) * COT60;
        localRootLeft = rootCenterX - rootW / 2;
        localRootRight = localRootLeft + rootW;
        upExtent = Math.abs(localRootTop) + (hasOutsideTime ? 26 : 0);
      } else {
        let curTop = FISHBONE_SPINE_CLEARANCE;
        for (const r of measuredRows) {
          const rowTop = curTop;
          const localCy = rowTop + r.cardCyOffset;
          const dy = Math.max(0, localCy);
          const localChildLeft = dy * COT60 + FISHBONE_RIB_BRANCH_LEN;
          childRows.push({
            childLi: r.childLi,
            rowW: r.rowW,
            rowH: r.rowH,
            rowTop,
            localChildLeft,
          });
          curTop += r.rowH + FISHBONE_CHILD_ROW_GAP;
        }
        const ribTipDy =
          childRows.length > 0
            ? FISHBONE_SPINE_CLEARANCE + stackH + FISHBONE_ROOT_TIP_LEAD
            : FISHBONE_MIN_RIB_DY;
        localTipX = ribTipDy * COT60;
        localTipY = ribTipDy;
        localRootTop = localTipY + FISHBONE_ROOT_TIP_GAP;
        localRootBottom = localTipY + FISHBONE_ROOT_TIP_GAP + rootH;
        const rootCenterX = (ribTipDy + FISHBONE_ROOT_TIP_GAP + rootH / 2) * COT60;
        localRootLeft = rootCenterX - rootW / 2;
        localRootRight = localRootLeft + rootW;
        downExtent = localRootBottom + (hasOutsideTime ? 26 : 0);
      }

      // Parallel 60° envelope guarantees zero overlap/crossing between branches
      let localMaxProj = 0;
      let localMinProj = 0;
      const includeBox = (left: number, right: number, top: number, bottom: number): void => {
        const minDistToSpine = side === 'up' ? Math.max(0, -bottom) : Math.max(0, top);
        const maxDistToSpine = side === 'up' ? Math.max(0, -top) : Math.max(0, bottom);
        const projMax = right - minDistToSpine * COT60;
        const projMin = left - maxDistToSpine * COT60;
        if (projMax > localMaxProj) localMaxProj = projMax;
        if (projMin < localMinProj) localMinProj = projMin;
      };
      includeBox(localRootLeft, localRootRight, localRootTop, localRootBottom);
      for (const r of childRows) {
        includeBox(r.localChildLeft, r.localChildLeft + r.rowW, r.rowTop, r.rowTop + r.rowH);
      }

      const fromPrev =
        i === 0
          ? headW + FISHBONE_HEAD_TO_FIRST_ATTACH
          : prevAttachX + FISHBONE_MIN_ATTACH_STEP;
      const fromSameSide =
        sideEnvelope[side] > headW
          ? sideEnvelope[side] - Math.min(0, localMinProj) + FISHBONE_RIB_CLEARANCE
          : 0;
      const attachX = Math.max(fromPrev, fromSameSide);

      prevAttachX = attachX;
      sideEnvelope[side] = Math.max(sideEnvelope[side], attachX + localMaxProj);

      let branchMaxRight = attachX + localRootRight;
      for (const r of childRows) {
        const rr = attachX + r.localChildLeft + r.rowW;
        if (rr > branchMaxRight) branchMaxRight = rr;
      }
      if (branchMaxRight > maxRight) maxRight = branchMaxRight;
      if (upExtent > maxUpExtent) maxUpExtent = upExtent;
      if (downExtent > maxDownExtent) maxDownExtent = downExtent;

      branches.push({
        rootLi,
        card,
        childrenEl,
        childRows,
        side,
        attachX,
        localTipX,
        localTipY,
        localRootLeft,
        localRootTop,
        maxRight: branchMaxRight,
        upExtent,
        downExtent,
      });
    }

    const spineY = Math.ceil(FISHBONE_TOP_PAD + maxUpExtent);
    const totalH = Math.ceil(spineY + maxDownExtent + FISHBONE_BOTTOM_PAD);
    const backboneEndX = Math.round(Math.max(prevAttachX + 80, maxRight));
    const totalW = Math.ceil(Math.max(maxRight, backboneEndX) + FISHBONE_RIGHT_PAD);

    axisEl.style.width = `${totalW}px`;
    axisEl.style.height = `${totalH}px`;
    bodyEl.style.width = `${totalW}px`;
    bodyEl.style.height = `${totalH}px`;
    headEl.style.left = '0px';
    headEl.style.top = `${Math.round(spineY - headH / 2)}px`;
    axisEl.dataset.spineY = String(spineY);
    axisEl.dataset.backboneEndX = String(backboneEndX);

    for (const b of branches) {
      b.rootLi.dataset.ribAttachX = String(Math.round(b.attachX * 10) / 10);
      b.rootLi.dataset.ribTipX = String(Math.round((b.attachX + b.localTipX) * 10) / 10);
      b.rootLi.dataset.ribTipY = String(Math.round((spineY + b.localTipY) * 10) / 10);

      b.card.style.left = `${Math.round(b.attachX + b.localRootLeft)}px`;
      b.card.style.top = `${Math.round(spineY + b.localRootTop)}px`;

      if (b.childrenEl) {
        b.childrenEl.style.left = '0px';
        b.childrenEl.style.top = '0px';
        for (const r of b.childRows) {
          r.childLi.style.left = `${Math.round(b.attachX + r.localChildLeft)}px`;
          r.childLi.style.top = `${Math.round(spineY + r.rowTop)}px`;
        }
      }
    }
  }

  function relayoutActiveAxes(): void {
    const view = store.viewState.view;
    if (view === 'horizontal') {
      const axes = canvasEl.querySelectorAll<HTMLElement>('.axis-horizontal:not(.axis-unfiled)');
      for (let i = 0; i < axes.length; i++) {
        layoutHorizontalAxis(axes[i]!);
      }
    } else if (view === 'fishbone') {
      const axes = canvasEl.querySelectorAll<HTMLElement>('.axis-fishbone:not(.axis-unfiled)');
      for (let i = 0; i < axes.length; i++) {
        layoutFishboneAxis(axes[i]!);
      }
    }
  }

  function renderFull(): void {
    // 外部重绘前先提交活动中的改名框输入，防止丢字
    rename.commitActive();

    const page = store.activePage();
    const orientation: ViewOrientation = store.viewState.view;
    canvasEl.dataset.orientation = orientation;

    nodeElMap.clear();

    const wrap = h('div', {
      class: `axes axes-${orientation}`,
      dataset: { orientation },
    });

    for (const axis of page.axes) {
      wrap.appendChild(renderAxis(axis, orientation));
    }

    wrap.appendChild(
      h(
        'button',
        {
          class:
            orientation === 'horizontal' || orientation === 'fishbone'
              ? 'add-axis add-axis-inline'
              : 'add-axis',
          type: 'button',
          title: '在当前页面增加一条同级时间轴',
          onclick: (event: MouseEvent) => {
            event.stopPropagation();
            store.addAxis(page.id);
          },
        },
        '＋ 时间轴'
      )
    );

    const { stage } = zoom.ensureLayers();
    stage.replaceChildren(wrap);
    if (orientation === 'horizontal' || orientation === 'fishbone') {
      relayoutActiveAxes();
    }
    zoom.syncSizer();
    connectors.refresh();
  }

  function patchNode(nodeId: string): boolean {
    const ok = patchNodeCard(cardCtx, nodeId);
    if (ok && (store.viewState.view === 'horizontal' || store.viewState.view === 'fishbone')) {
      relayoutActiveAxes();
      zoom.syncSizer();
      connectors.schedule();
    }
    return ok;
  }

  function syncSelectionClasses(): void {
    const sel = store.selection;
    const selectedSet = new Set(sel.nodeIds);

    // 清理旧卡片选中态与 roving tabindex
    const oldCards = canvasEl.querySelectorAll<HTMLElement>(
      '.node-card.is-selected, .node-card.is-primary, .node-card[tabindex="0"]'
    );
    for (let i = 0; i < oldCards.length; i++) {
      const card = oldCards[i]!;
      const cid = card.dataset.nodeId;
      if (!cid || !selectedSet.has(cid)) {
        card.classList.remove('is-selected');
        card.setAttribute('aria-selected', 'false');
      }
      if (cid !== sel.nodeId) {
        card.classList.remove('is-primary');
        card.tabIndex = -1;
      }
    }

    // 应用新卡片选中态
    for (const id of sel.nodeIds) {
      const li = nodeElMap.get(id);
      const card = directCardOf(li);
      if (!card) continue;
      card.classList.add('is-selected');
      card.setAttribute('aria-selected', 'true');
      const isPrimary = id === sel.nodeId;
      card.classList.toggle('is-primary', isPrimary);
      card.tabIndex = isPrimary ? 0 : -1;
    }

    // 同步时间轴选中态
    const axes = canvasEl.querySelectorAll<HTMLElement>('.axis');
    for (let i = 0; i < axes.length; i++) {
      const axisEl = axes[i]!;
      const isAxisSelected = Boolean(sel.axisId && axisEl.dataset.axisId === sel.axisId);
      axisEl.classList.toggle('is-selected', isAxisSelected);
      const titleEl = axisEl.querySelector<HTMLElement>(':scope > .axis-head > .axis-title');
      if (titleEl && !titleEl.classList.contains('unfiled-title')) {
        titleEl.classList.toggle('is-selected', isAxisSelected);
      }
    }
  }

  function scrollToNode(nodeId: string): void {
    const li = nodeElMap.get(nodeId);
    const card = directCardOf(li);
    if (!card || !card.isConnected) return;
    card.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function centerNode(nodeId: string): boolean {
    const li = nodeElMap.get(nodeId);
    const card = directCardOf(li);
    if (!card || !card.isConnected) return false;
    zoom.syncSizer();
    const cardRect = card.getBoundingClientRect();
    const canvasRect = canvasEl.getBoundingClientRect();
    const dx = cardRect.left + cardRect.width / 2 - (canvasRect.left + canvasEl.clientWidth / 2);
    const dy = cardRect.top + cardRect.height / 2 - (canvasRect.top + canvasEl.clientHeight / 2);
    canvasEl.scrollLeft = Math.max(0, canvasEl.scrollLeft + Math.round(dx));
    canvasEl.scrollTop = Math.max(0, canvasEl.scrollTop + Math.round(dy));
    return true;
  }

  function focusSelectedCard(): void {
    const primaryId = store.selection.nodeId;
    if (!primaryId) return;
    const li = nodeElMap.get(primaryId);
    const card = directCardOf(li);
    if (!card || !card.isConnected) return;
    card.focus({ preventScroll: true });
  }

  function scrollToAxis(axisId: string): void {
    const axisEl = canvasEl.querySelector<HTMLElement>(
      `.axis[data-axis-id="${escapeAttrValue(axisId)}"]`
    );
    if (!axisEl) return;
    axisEl.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function centerAxis(axisId: string): boolean {
    const axisEl = canvasEl.querySelector<HTMLElement>(
      `.axis[data-axis-id="${escapeAttrValue(axisId)}"]`
    );
    if (!axisEl || !axisEl.isConnected) return false;
    zoom.syncSizer();
    const axisRect = axisEl.getBoundingClientRect();
    const canvasRect = canvasEl.getBoundingClientRect();
    if (store.viewState.view === 'vertical') {
      const dx = axisRect.left + axisRect.width / 2 - (canvasRect.left + canvasEl.clientWidth / 2);
      canvasEl.scrollLeft = Math.max(0, canvasEl.scrollLeft + Math.round(dx));
    } else {
      const dy = axisRect.top + axisRect.height / 2 - (canvasRect.top + canvasEl.clientHeight / 2);
      canvasEl.scrollTop = Math.max(0, canvasEl.scrollTop + Math.round(dy));
    }
    return true;
  }

  function getNodeElement(nodeId: string): HTMLLIElement | null {
    const el = nodeElMap.get(nodeId);
    return el && el.isConnected ? el : null;
  }

  function onBlankClick(event: MouseEvent): void {
    if (panMarquee.recentlyDragged) return;
    if (event.target instanceof Element) {
      if (event.target.closest('.node-card, .axis-head, button, a, input, textarea, select')) {
        return;
      }
    }
    store.select(null);
  }

  function onBlankContextMenu(event: MouseEvent): void {
    if (event.target instanceof Element) {
      if (event.target.closest('.node-card, .axis-head')) {
        return;
      }
    }
    event.preventDefault();
    hooks.onOpenCanvasContextMenu(event);
  }

  canvasEl.addEventListener('click', onBlankClick);
  canvasEl.addEventListener('contextmenu', onBlankContextMenu);

  function destroy(): void {
    rename.cancelActive();
    panMarquee.destroy();
    detachDnd();
    connectors.destroy();
    zoom.destroy();
    canvasEl.removeEventListener('click', onBlankClick);
    canvasEl.removeEventListener('contextmenu', onBlankContextMenu);
    nodeElMap.clear();
  }

  return {
    renderFull,
    patchNode,
    syncSelectionClasses,
    scrollToNode,
    centerNode,
    focusSelectedCard,
    scrollToAxis,
    centerAxis,
    getNodeElement,
    zoom,
    connectors,
    rename,
    destroy,
  };
}
