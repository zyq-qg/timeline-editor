import type { TimelineStore } from '../../core/index.ts';

const EDGE_RATIO = 0.25;
/** 指针离画布边缘多近时开始自动滚动（像素） */
const SCROLL_ZONE = 60;
/** 自动滚动的最快速度（像素/帧） */
const SCROLL_MAX = 22;

type DropZone = 'before' | 'after' | 'inside' | 'append';

interface DropMarker {
  el: HTMLElement;
  zone: DropZone;
  containerId: string;
  index: number;
}

function directCardOf(li: HTMLElement): HTMLElement {
  for (let i = 0; i < li.children.length; i++) {
    const child = li.children[i];
    if (child instanceof HTMLElement && child.classList.contains('node-card')) {
      return child;
    }
  }
  return li;
}

function escapeAttrValue(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return value.replace(/["\\]/g, '\\$&');
}

export interface CanvasDndExternalHandlers {
  onExternalDragOver?(clientX: number, clientY: number): boolean;
  onExternalDrop?(nodeIds: readonly string[], clientX: number, clientY: number): boolean;
  onExternalDragEnd?(): void;
}

/** 跨分屏窗格共享的节点拖拽态，使节点可从一个分屏窗格直接拖放到另一分屏窗格 */
let sharedNodeDrag: { id: string; ids: string[]; store: TimelineStore } | null = null;

/**
 * 节点拖拽排序、跨轴移动、拖成子节点以及边缘线性加速自动滚动。
 * 返回卸载函数用于清理监听与动画帧。
 */
export function attachCanvasDnd(
  canvasEl: HTMLElement,
  store: TimelineStore,
  onScrolled?: () => void,
  external?: CanvasDndExternalHandlers
): () => void {
  const ownerDoc = canvasEl.ownerDocument;
  const ownerWin = ownerDoc.defaultView ?? window;
  let draggingId: string | null = null;
  let draggingIds: string[] = [];
  let marker: DropMarker | null = null;
  let draggingAxisId: string | null = null;
  let axisMarker: { el: HTMLElement; axisId: string; zone: 'before' | 'after' } | null = null;
  let scrollFrame = 0;
  let scrollDelta = { x: 0, y: 0 };

  function currentDragId(): string | null {
    if (draggingId) return draggingId;
    return sharedNodeDrag && sharedNodeDrag.store === store ? sharedNodeDrag.id : null;
  }

  function currentDragIds(): string[] {
    if (draggingIds.length > 0) return draggingIds;
    return sharedNodeDrag && sharedNodeDrag.store === store ? sharedNodeDrag.ids : [];
  }

  function scroller(): HTMLElement | null {
    let el: HTMLElement | null = canvasEl;
    while (el && el !== ownerDoc.body) {
      const style = ownerWin.getComputedStyle(el);
      const canY = /(auto|scroll)/.test(style.overflowY) && el.scrollHeight > el.clientHeight;
      const canX = /(auto|scroll)/.test(style.overflowX) && el.scrollWidth > el.clientWidth;
      if (canY || canX) return el;
      el = el.parentElement;
    }
    return null;
  }

  function edgeDelta(event: DragEvent, host: HTMLElement): { x: number; y: number } {
    const rect = host.getBoundingClientRect();
    const delta = { x: 0, y: 0 };

    function amount(distance: number): number {
      const ratio = 1 - Math.max(0, Math.min(distance, SCROLL_ZONE)) / SCROLL_ZONE;
      return Math.round(ratio * SCROLL_MAX);
    }

    if (event.clientY - rect.top < SCROLL_ZONE) delta.y = -amount(event.clientY - rect.top);
    else if (rect.bottom - event.clientY < SCROLL_ZONE) delta.y = amount(rect.bottom - event.clientY);

    if (event.clientX - rect.left < SCROLL_ZONE) delta.x = -amount(event.clientX - rect.left);
    else if (rect.right - event.clientX < SCROLL_ZONE) delta.x = amount(rect.right - event.clientX);

    // 按住 Alt 时纵向边缘转为横向滚动
    if (event.altKey && delta.y && !delta.x) {
      delta.x = delta.y;
      delta.y = 0;
    }
    return delta;
  }

  function stopAutoScroll(): void {
    if (scrollFrame) {
      cancelAnimationFrame(scrollFrame);
      scrollFrame = 0;
    }
    scrollDelta = { x: 0, y: 0 };
  }

  function tick(): void {
    scrollFrame = 0;
    if (!draggingId && !draggingAxisId) return;
    const host = scroller();
    if (!host || (!scrollDelta.x && !scrollDelta.y)) return;
    host.scrollLeft += scrollDelta.x;
    host.scrollTop += scrollDelta.y;
    onScrolled?.();
    scrollFrame = requestAnimationFrame(tick);
  }

  function startAutoScroll(): void {
    if (scrollFrame) return;
    scrollFrame = requestAnimationFrame(tick);
  }

  function clearMarker(): void {
    if (!marker) return;
    marker.el.classList.remove('drop-before', 'drop-after', 'drop-inside', 'drop-append-target');
    marker = null;
  }

  function clearAxisMarker(): void {
    if (!axisMarker) return;
    axisMarker.el.classList.remove('axis-drop-before', 'axis-drop-after');
    axisMarker = null;
  }

  function clearAxisDragging(): void {
    if (draggingAxisId) {
      const axisEl = canvasEl.querySelector<HTMLElement>(
        `.axis[data-axis-id="${escapeAttrValue(draggingAxisId)}"]`
      );
      if (axisEl) axisEl.classList.remove('axis-dragging');
    }
    draggingAxisId = null;
    clearAxisMarker();
    if (!draggingId) {
      canvasEl.classList.remove('drag-active');
      stopAutoScroll();
    }
  }

  function axisCandidateAt(event: DragEvent): { el: HTMLElement; axisId: string; zone: 'before' | 'after' } | null {
    const target = event.target instanceof Element ? event.target : null;
    const axisEl = target?.closest<HTMLElement>('.axis[data-axis-id]:not(.axis-unfiled)');
    const axisId = axisEl?.dataset.axisId;
    if (!axisEl || !axisId || axisId === draggingAxisId) return null;
    const rect = axisEl.getBoundingClientRect();
    const isVerticalLayout = canvasEl.dataset.orientation === 'vertical';
    const zone: 'before' | 'after' = isVerticalLayout
      ? event.clientX < rect.left + rect.width / 2
        ? 'before'
        : 'after'
      : event.clientY < rect.top + rect.height / 2
        ? 'before'
        : 'after';
    return { el: axisEl, axisId, zone };
  }

  function showAxisMarker(candidate: { el: HTMLElement; axisId: string; zone: 'before' | 'after' }): void {
    if (axisMarker && axisMarker.el === candidate.el && axisMarker.zone === candidate.zone) return;
    clearAxisMarker();
    candidate.el.classList.add(candidate.zone === 'before' ? 'axis-drop-before' : 'axis-drop-after');
    axisMarker = candidate;
  }

  function isHorizontalRootAxis(): boolean {
    const o = canvasEl.dataset.orientation;
    return o === 'horizontal' || o === 'fishbone';
  }

  function zoneOf(event: DragEvent, card: HTMLElement): 'before' | 'after' | 'inside' {
    const rect = card.getBoundingClientRect();
    const isRootCard = Boolean(card.parentElement?.classList.contains('node-root'));
    const ratio =
      isHorizontalRootAxis() && isRootCard
        ? (event.clientX - rect.left) / Math.max(rect.width, 1)
        : (event.clientY - rect.top) / Math.max(rect.height, 1);
    if (ratio < EDGE_RATIO) return 'before';
    if (ratio > 1 - EDGE_RATIO) return 'after';
    return 'inside';
  }

  function canDropInto(containerId: string): boolean {
    const ids = currentDragIds();
    return ids.length > 0 && store.canContain(containerId, ids);
  }

  function resolve(card: HTMLElement, zone: 'before' | 'after' | 'inside'): DropMarker | null {
    const nodeId = card.dataset.nodeId;
    if (!nodeId) return null;
    const loc = store.locate(nodeId);
    if (!loc) return null;
    const ids = currentDragIds();

    if (zone === 'inside') {
      if (ids.includes(nodeId)) return null;
      if (!canDropInto(nodeId)) return null;
      const targetNode = store.findNode(nodeId);
      if (!targetNode) return null;
      return {
        el: card,
        zone,
        containerId: nodeId,
        index: targetNode.children.length,
      };
    }

    const containerId = loc.parentId || loc.axisId;
    if (!containerId || ids.includes(containerId)) return null;
    if (!canDropInto(containerId)) return null;
    return {
      el: card,
      zone,
      containerId,
      index: zone === 'before' ? loc.index : loc.index + 1,
    };
  }

  function closestWithData(target: EventTarget | null, key: 'nodeId' | 'containerId' | 'axisId'): HTMLElement | null {
    let el: Node | null = target instanceof Node ? target : null;
    while (el && el !== canvasEl) {
      if (el instanceof HTMLElement && el.dataset[key]) {
        return el;
      }
      el = el.parentNode;
    }
    return null;
  }

  function candidateAt(event: DragEvent): DropMarker | null {
    const nodeEl = closestWithData(event.target, 'nodeId');
    const targetNodeId = nodeEl?.dataset.nodeId;
    if (nodeEl && targetNodeId) {
      // 悬停在正在拖动的节点自身或其不合法目标（如自身子孙）上时，
      // 绝不穿透回退成外层 .axis-body 的 append（避免误移到轴尾）
      if (currentDragIds().includes(targetNodeId)) return null;
      const card = nodeEl.classList.contains('node-card') ? nodeEl : directCardOf(nodeEl);
      const zone = zoneOf(event, card);
      let candidate = resolve(card, zone);
      // 中间区不合法（如目标是自己的子孙）时回退为前后插
      if (!candidate && zone === 'inside') {
        candidate = resolve(card, 'after') || resolve(card, 'before');
      }
      return candidate;
    }

    const containerEl =
      closestWithData(event.target, 'containerId') || closestWithData(event.target, 'axisId');
    if (!containerEl) return null;
    const containerId = containerEl.dataset.containerId || containerEl.dataset.axisId;
    if (!containerId || !canDropInto(containerId)) return null;
    const list = store.containerList(containerId);
    if (!list) return null;
    const bodyEl = containerEl.querySelector<HTMLElement>('.axis-body') || containerEl;
    return {
      el: bodyEl,
      zone: 'append',
      containerId,
      index: list.length,
    };
  }

  function showMarker(candidate: DropMarker): void {
    if (candidate.zone === 'append') {
      clearMarker();
      candidate.el.classList.add('drop-append-target');
    } else {
      if (marker && marker.el === candidate.el && marker.zone === candidate.zone) return;
      clearMarker();
      candidate.el.classList.add(`drop-${candidate.zone}`);
    }
    marker = candidate;
  }

  function clearDragging(): void {
    for (const id of draggingIds) {
      const li = canvasEl.querySelector<HTMLElement>(
        `li.node[data-node-id="${escapeAttrValue(id)}"]`
      );
      if (li) directCardOf(li).classList.remove('dragging');
    }
    draggingId = null;
    draggingIds = [];
    if (sharedNodeDrag && sharedNodeDrag.store === store) {
      sharedNodeDrag = null;
    }
    canvasEl.classList.remove('drag-active');
    stopAutoScroll();
    clearMarker();
  }

  function onDragStart(event: DragEvent): void {
    const target = event.target instanceof Element ? event.target : null;

    // 优先检测时间轴头拖拽排序（与节点拖拽严格互斥）
    const axisHead = target?.closest<HTMLElement>('.axis-head');
    if (axisHead) {
      if (
        target?.closest('.rename-input, .axis-fav-btn, .axis-add') ||
        axisHead.closest('.axis-unfiled')
      ) {
        event.preventDefault();
        return;
      }
      const axisEl = axisHead.closest<HTMLElement>('.axis[data-axis-id]:not(.axis-unfiled)');
      const axisId = axisEl?.dataset.axisId;
      if (!axisEl || !axisId) return;
      draggingAxisId = axisId;
      axisEl.classList.add('axis-dragging');
      canvasEl.classList.add('drag-active');
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('application/x-tl-axis', axisId);
      }
      return;
    }

    if (target?.closest('.node-toggle, .thumb, .chip, .rename-input')) {
      event.preventDefault();
      return;
    }
    const li = closestWithData(event.target, 'nodeId');
    const nodeId = li?.dataset.nodeId;
    if (!li || !nodeId) return;

    draggingId = nodeId;
    const selected = store.selectedIds();
    draggingIds = selected.includes(nodeId) ? selected : [nodeId];
    sharedNodeDrag = { id: nodeId, ids: draggingIds.slice(), store };
    for (const id of draggingIds) {
      const item = canvasEl.querySelector<HTMLElement>(
        `li.node[data-node-id="${escapeAttrValue(id)}"]`
      );
      if (item) directCardOf(item).classList.add('dragging');
    }
    canvasEl.classList.add('drag-active');
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', nodeId);
    }
  }

  function onDragEnd(event: DragEvent): void {
    const ids = draggingIds.slice();
    const hadNodeDrag = Boolean(draggingId && ids.length > 0);
    clearAxisDragging();
    clearDragging();
    if (hadNodeDrag && external?.onExternalDrop && event.clientX !== 0 && event.clientY !== 0) {
      external.onExternalDrop(ids, event.clientX, event.clientY);
    }
    external?.onExternalDragEnd?.();
  }

  function onDragOver(event: DragEvent): void {
    if (draggingAxisId) {
      const candidate = axisCandidateAt(event);
      if (!candidate) {
        clearAxisMarker();
      } else {
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
        showAxisMarker(candidate);
      }

      const host = scroller();
      if (host) {
        scrollDelta = edgeDelta(event, host);
        if (scrollDelta.x || scrollDelta.y) startAutoScroll();
        else stopAutoScroll();
      }
      return;
    }

    if (!currentDragId()) return;
    const candidate = candidateAt(event);
    if (!candidate) {
      clearMarker();
    } else {
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
      showMarker(candidate);
    }

    const host = scroller();
    if (host) {
      scrollDelta = edgeDelta(event, host);
      if (scrollDelta.x || scrollDelta.y) startAutoScroll();
      else stopAutoScroll();
    }
  }

  function onDragLeave(event: DragEvent): void {
    const related = event.relatedTarget instanceof Node ? event.relatedTarget : null;
    if (axisMarker && (!related || !axisMarker.el.contains(related))) {
      clearAxisMarker();
    }
    if (marker && (!related || !marker.el.contains(related))) {
      clearMarker();
    }
    if (!related || !canvasEl.contains(related)) {
      stopAutoScroll();
    }
  }

  function onDrop(event: DragEvent): void {
    if (draggingAxisId) {
      event.preventDefault();
      const dragAxisId = draggingAxisId;
      const target = axisCandidateAt(event) ?? axisMarker;
      stopAutoScroll();
      clearAxisDragging();
      if (!target || target.axisId === dragAxisId) return;
      const axes = store.activePage().axes;
      const fromIdx = axes.findIndex((a) => a.id === dragAxisId);
      const targetIdx = axes.findIndex((a) => a.id === target.axisId);
      if (fromIdx < 0 || targetIdx < 0) return;
      const toIdx =
        target.zone === 'before'
          ? fromIdx < targetIdx
            ? targetIdx - 1
            : targetIdx
          : fromIdx < targetIdx
            ? targetIdx
            : targetIdx + 1;
      store.moveAxis(dragAxisId, toIdx);
      return;
    }

    if (!currentDragId()) return;
    event.preventDefault();
    const ids = currentDragIds().slice();
    const target = candidateAt(event);
    stopAutoScroll();
    clearDragging();
    if (!target || ids.length === 0) return;
    store.moveNodes(ids, target.containerId, target.index);
  }

  function onWindowDragOverExternal(event: DragEvent): void {
    if (!draggingId || !external?.onExternalDragOver) return;
    if (canvasEl.contains(event.target as Node)) {
      external.onExternalDragEnd?.();
      return;
    }
    if (external.onExternalDragOver(event.clientX, event.clientY)) {
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    }
  }

  function onWindowDropExternal(event: DragEvent): void {
    if (!draggingId || !external?.onExternalDrop) return;
    if (canvasEl.contains(event.target as Node)) return;
    const ids = draggingIds.slice();
    if (external.onExternalDrop(ids, event.clientX, event.clientY)) {
      event.preventDefault();
      stopAutoScroll();
      clearDragging();
      external.onExternalDragEnd?.();
    }
  }

  // 触屏 Pointer Events 长按（280ms）起拖支持（桌面鼠标仍走原生 dragstart 零延迟拖拽）
  const TOUCH_HOLD_MS = 280;
  const activeTouchPointers = new Set<number>();
  let touchTimer: ReturnType<typeof setTimeout> | null = null;
  let touchPointerId: number | null = null;
  let touchStartX = 0;
  let touchStartY = 0;
  let touchDragging = false;
  let touchNodeId: string | null = null;

  function cancelTouchHold(): void {
    if (touchTimer !== null) {
      clearTimeout(touchTimer);
      touchTimer = null;
    }
  }

  function clearTouchDrag(): void {
    cancelTouchHold();
    if (touchDragging) {
      canvasEl.querySelectorAll<HTMLElement>('.node-card.is-touch-dragging').forEach((card) => {
        card.classList.remove('is-touch-dragging');
        delete card.dataset.touchDragging;
      });
      clearDragging();
      external?.onExternalDragEnd?.();
    }
    touchDragging = false;
    touchPointerId = null;
    touchNodeId = null;
  }

  function onTouchPointerDown(event: PointerEvent): void {
    if (event.pointerType !== 'touch' && event.pointerType !== 'pen') return;
    activeTouchPointers.add(event.pointerId);
    if (activeTouchPointers.size > 1) {
      clearTouchDrag();
      return;
    }
    if (event.target instanceof Element && event.target.closest('button, a, input, textarea, select, .node-toggle')) {
      return;
    }
    const li = closestWithData(event.target, 'nodeId');
    const nodeId = li?.dataset.nodeId;
    if (!li || !nodeId) return;
    touchPointerId = event.pointerId;
    touchNodeId = nodeId;
    touchStartX = event.clientX;
    touchStartY = event.clientY;
    cancelTouchHold();
    touchTimer = setTimeout(() => {
      touchTimer = null;
      if (!touchNodeId || activeTouchPointers.size > 1) return;
      touchDragging = true;
      draggingId = touchNodeId;
      const selected = store.selectedIds();
      draggingIds = selected.includes(touchNodeId) ? selected : [touchNodeId];
      for (const id of draggingIds) {
        const item = canvasEl.querySelector<HTMLElement>(`li.node[data-node-id="${escapeAttrValue(id)}"]`);
        if (item) {
          const card = directCardOf(item);
          card.classList.add('dragging', 'is-touch-dragging');
          card.dataset.touchDragging = '1';
        }
      }
      canvasEl.classList.add('drag-active');
      try {
        navigator.vibrate?.(12);
      } catch {
        /* 无震动支持 */
      }
    }, TOUCH_HOLD_MS);
  }

  function onTouchPointerMove(event: PointerEvent): void {
    if (touchPointerId === null || event.pointerId !== touchPointerId) return;
    if (!touchDragging) {
      if (Math.hypot(event.clientX - touchStartX, event.clientY - touchStartY) > 10) {
        clearTouchDrag();
      }
      return;
    }
    event.preventDefault();
    const hit = ownerDoc.elementFromPoint(event.clientX, event.clientY);
    if (hit && !canvasEl.contains(hit) && external?.onExternalDragOver?.(event.clientX, event.clientY)) {
      clearMarker();
      return;
    }
    external?.onExternalDragEnd?.();
    const fakeEvent = {
      target: hit ?? event.target,
      clientX: event.clientX,
      clientY: event.clientY,
      altKey: false,
    } as unknown as DragEvent;
    const candidate = candidateAt(fakeEvent);
    if (candidate) showMarker(candidate);
    else clearMarker();
  }

  function onTouchPointerUp(event: PointerEvent): void {
    activeTouchPointers.delete(event.pointerId);
    if (touchPointerId === null || event.pointerId !== touchPointerId) return;
    if (!touchDragging) {
      clearTouchDrag();
      return;
    }
    const ids = draggingIds.slice();
    const target = marker;
    const hit = ownerDoc.elementFromPoint(event.clientX, event.clientY);
    clearTouchDrag();
    if (hit && !canvasEl.contains(hit) && external?.onExternalDrop?.(ids, event.clientX, event.clientY)) {
      return;
    }
    if (target) {
      store.moveNodes(ids, target.containerId, target.index);
    }
  }

  function onTouchPointerCancel(event: PointerEvent): void {
    activeTouchPointers.delete(event.pointerId);
    clearTouchDrag();
  }

  canvasEl.addEventListener('dragstart', onDragStart);
  canvasEl.addEventListener('dragend', onDragEnd);
  canvasEl.addEventListener('dragover', onDragOver);
  canvasEl.addEventListener('dragleave', onDragLeave);
  canvasEl.addEventListener('drop', onDrop);
  canvasEl.addEventListener('pointerdown', onTouchPointerDown);
  canvasEl.addEventListener('pointermove', onTouchPointerMove, { passive: false });
  canvasEl.addEventListener('pointerup', onTouchPointerUp);
  canvasEl.addEventListener('pointercancel', onTouchPointerCancel);
  ownerWin.addEventListener('dragover', onWindowDragOverExternal);
  ownerWin.addEventListener('drop', onWindowDropExternal);

  return () => {
    stopAutoScroll();
    clearAxisDragging();
    clearTouchDrag();
    clearDragging();
    canvasEl.removeEventListener('dragstart', onDragStart);
    canvasEl.removeEventListener('dragend', onDragEnd);
    canvasEl.removeEventListener('dragover', onDragOver);
    canvasEl.removeEventListener('dragleave', onDragLeave);
    canvasEl.removeEventListener('drop', onDrop);
    canvasEl.removeEventListener('pointerdown', onTouchPointerDown);
    canvasEl.removeEventListener('pointermove', onTouchPointerMove);
    canvasEl.removeEventListener('pointerup', onTouchPointerUp);
    canvasEl.removeEventListener('pointercancel', onTouchPointerCancel);
    ownerWin.removeEventListener('dragover', onWindowDragOverExternal);
    ownerWin.removeEventListener('drop', onWindowDropExternal);
  };
}
