import type { TimelineStore } from '../../core/index.ts';
import { h } from '../dom.ts';

function isEditableElement(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

export interface CanvasPanMarqueeApi {
  readonly recentlyDragged: boolean;
  destroy(): void;
}

/**
 * 画布抓手平移（Space + 左键拖动 / 鼠标中键拖动）与空白处拉框多选（Marquee Selection）：
 * - 严格不干扰节点卡片点击/拖拽、时间轴标题拖拽与触屏原生单指滚动；
 * - 拖拽超过 6px 才激活框选，松手后短暂屏蔽同帧空白 click 防止清空刚框选中的节点。
 */
export function attachCanvasPanAndMarquee(
  canvasEl: HTMLElement,
  store: TimelineStore
): CanvasPanMarqueeApi {
  let spaceDown = false;
  let lastDragEndAt = 0;

  let mode: 'none' | 'pan' | 'marquee' = 'none';
  let activePointerId = -1;
  let startClientX = 0;
  let startClientY = 0;
  let startScrollLeft = 0;
  let startScrollTop = 0;
  let marqueeActive = false;
  let marqueeAdditive = false;
  let baseSelectedIds: string[] = [];
  let marqueeBox: HTMLDivElement | null = null;

  function removeMarqueeBox(): void {
    if (marqueeBox && marqueeBox.parentNode) {
      marqueeBox.parentNode.removeChild(marqueeBox);
    }
    marqueeBox = null;
  }

  function applySelection(ids: string[]): void {
    if (ids.length === 0) {
      if (store.selection.nodeIds.length > 0 || store.selection.nodeId || store.selection.axisId) {
        store.select(null);
      }
      return;
    }
    store.selectMany(ids);
  }

  function updateMarquee(clientX: number, clientY: number): void {
    const left = Math.min(startClientX, clientX);
    const top = Math.min(startClientY, clientY);
    const right = Math.max(startClientX, clientX);
    const bottom = Math.max(startClientY, clientY);

    if (!marqueeBox) {
      marqueeBox = h('div', { class: 'canvas-marquee', 'aria-hidden': 'true' }) as HTMLDivElement;
      document.body.appendChild(marqueeBox);
    }
    marqueeBox.style.left = `${Math.round(left)}px`;
    marqueeBox.style.top = `${Math.round(top)}px`;
    marqueeBox.style.width = `${Math.max(1, Math.round(right - left))}px`;
    marqueeBox.style.height = `${Math.max(1, Math.round(bottom - top))}px`;

    const hit: string[] = marqueeAdditive ? [...baseSelectedIds] : [];
    const seen = new Set<string>(hit);
    const cards = canvasEl.querySelectorAll<HTMLElement>('.node-card[data-node-id]');
    for (let i = 0; i < cards.length; i++) {
      const card = cards[i]!;
      const nid = card.dataset.nodeId;
      if (!nid || seen.has(nid)) continue;
      const r = card.getBoundingClientRect();
      if (r.right >= left && r.left <= right && r.bottom >= top && r.top <= bottom) {
        seen.add(nid);
        hit.push(nid);
      }
    }
    applySelection(hit);
  }

  function onKeyDown(ev: KeyboardEvent): void {
    if (ev.code !== 'Space' || ev.repeat) return;
    if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.shiftKey) return;
    if (isEditableElement(ev.target) || isEditableElement(document.activeElement)) return;
    if (
      document.body.classList.contains('has-modal') ||
      document.body.classList.contains('help-open') ||
      Boolean(document.querySelector('.menu, .search-overlay'))
    ) {
      return;
    }
    ev.preventDefault();
    spaceDown = true;
    canvasEl.classList.add('is-pan-ready');
  }

  function onKeyUp(ev: KeyboardEvent): void {
    if (ev.code !== 'Space') return;
    spaceDown = false;
    canvasEl.classList.remove('is-pan-ready');
  }

  function onWindowBlur(): void {
    spaceDown = false;
    canvasEl.classList.remove('is-pan-ready', 'is-panning');
    removeMarqueeBox();
    mode = 'none';
    activePointerId = -1;
    marqueeActive = false;
  }

  function onPointerDown(ev: PointerEvent): void {
    if (ev.pointerType !== 'mouse') return;
    const target = ev.target instanceof Element ? ev.target : null;

    // 1. 中键拖动 或 Space + 左键拖动 -> 抓手平移
    if (ev.button === 1 || (ev.button === 0 && spaceDown)) {
      if (ev.button === 0 && target?.closest('input, textarea, select')) return;
      ev.preventDefault();
      mode = 'pan';
      activePointerId = ev.pointerId;
      startClientX = ev.clientX;
      startClientY = ev.clientY;
      startScrollLeft = canvasEl.scrollLeft;
      startScrollTop = canvasEl.scrollTop;
      canvasEl.classList.add('is-panning');
      try {
        canvasEl.setPointerCapture(ev.pointerId);
      } catch {
        /* 忽略捕获异常 */
      }
      return;
    }

    // 2. 左键点在画布空白处 -> 准备拉框多选
    if (ev.button !== 0) return;
    if (
      target &&
      target.closest(
        '.node-card, .axis-head, .axis-empty, .add-axis, .alt-adder, button, a, input, textarea, select'
      )
    ) {
      return;
    }

    mode = 'marquee';
    activePointerId = ev.pointerId;
    startClientX = ev.clientX;
    startClientY = ev.clientY;
    marqueeActive = false;
    marqueeAdditive = ev.ctrlKey || ev.metaKey || ev.shiftKey;
    baseSelectedIds = marqueeAdditive ? store.selectedIds() : [];
  }

  function onPointerMove(ev: PointerEvent): void {
    if (mode === 'none' || ev.pointerId !== activePointerId) return;

    if (mode === 'pan') {
      ev.preventDefault();
      const dx = ev.clientX - startClientX;
      const dy = ev.clientY - startClientY;
      canvasEl.scrollLeft = Math.max(0, startScrollLeft - dx);
      canvasEl.scrollTop = Math.max(0, startScrollTop - dy);
      return;
    }

    if (mode === 'marquee') {
      const dist = Math.hypot(ev.clientX - startClientX, ev.clientY - startClientY);
      if (!marqueeActive && dist < 6) return;
      marqueeActive = true;
      ev.preventDefault();
      updateMarquee(ev.clientX, ev.clientY);
    }
  }

  function finishPointer(ev: PointerEvent): void {
    if (mode === 'none' || ev.pointerId !== activePointerId) return;
    if (mode === 'pan') {
      canvasEl.classList.remove('is-panning');
      lastDragEndAt = Date.now();
      try {
        canvasEl.releasePointerCapture(ev.pointerId);
      } catch {
        /* 忽略 */
      }
    } else if (mode === 'marquee' && marqueeActive) {
      lastDragEndAt = Date.now();
      removeMarqueeBox();
    }
    mode = 'none';
    activePointerId = -1;
    marqueeActive = false;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onWindowBlur);
  canvasEl.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', finishPointer);
  window.addEventListener('pointercancel', finishPointer);

  return {
    get recentlyDragged(): boolean {
      return Date.now() - lastDragEndAt < 180;
    },
    destroy(): void {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      canvasEl.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', finishPointer);
      window.removeEventListener('pointercancel', finishPointer);
      canvasEl.classList.remove('is-pan-ready', 'is-panning');
      removeMarqueeBox();
    },
  };
}
