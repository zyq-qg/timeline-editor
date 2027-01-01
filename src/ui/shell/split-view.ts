/* 分屏视图管理器（Split View）：
 * - 支持左右（horizontal）与上下（vertical）分屏、拖拽分隔条调整比例、同页多窗格对照与跨窗格实时同步编辑；
 * - 单窗格时零额外顶栏开销，#canvas 保持原样；
 * - 纯 UI 视图状态，绝不污染 ProjectContent、不标脏、不进撤销栈；
 * - 按视口宽度自动限定默认分屏上限，并可在「设置 → 常规」覆盖。 */

import {
  resolveEffectiveSplitCap,
  uid,
  type TimelineStore,
} from '../../core/index.ts';
import { createCanvasView, type CanvasViewApi, type CanvasDndExternalHandlers } from '../canvas/index.ts';
import { clear, h } from '../dom.ts';
import type { AssetRuntimeProvider, ToastApi, UiActionHooks } from '../types.ts';

export type SplitDirection = 'horizontal' | 'vertical';

export interface SplitPaneSnapshot {
  readonly id: string;
  readonly pageId: string;
  readonly weight: number;
  readonly isActive: boolean;
}

export interface SplitViewOptions {
  stageEl: HTMLElement;
  primaryCanvasEl: HTMLElement;
  primaryCanvasView: CanvasViewApi;
  panelEl: HTMLElement | null;
  store: TimelineStore;
  assets: AssetRuntimeProvider;
  toast: ToastApi;
  hooks: Pick<
    UiActionHooks,
    | 'onFollowLink'
    | 'onOpenMediaPreview'
    | 'onOpenNodeContextMenu'
    | 'onOpenAxisContextMenu'
    | 'onOpenCanvasContextMenu'
  >;
  externalDnd?: CanvasDndExternalHandlers;
  getConfiguredMaxPanes: () => number;
  onActiveZoomChange?: (scale: number) => void;
  onOpenInNewWindow?: (pageId: string) => void;
  onSplitStateChange?: () => void;
}

export interface SplitViewApi {
  readonly isSplit: boolean;
  readonly direction: SplitDirection;
  readonly activePaneId: string;
  getMaxPanes(): number;
  getPanes(): SplitPaneSnapshot[];
  getActiveCanvasView(): CanvasViewApi;
  getPrimaryPageId(): string;
  openSplit(pageId?: string, dir?: SplitDirection): boolean;
  closePane(paneId: string): boolean;
  closeAllSplits(): void;
  setDirection(dir: SplitDirection): void;
  setActivePane(paneId: string): void;
  setPanePage(paneId: string, pageId: string): void;
  syncOnActivePageChanged(pageId: string): void;
  renderAll(): void;
  patchAll(nodeId: string): boolean;
  syncSelectionAll(): void;
  commitAllRenames(): boolean;
  destroy(): void;
}

interface InternalPane {
  id: string;
  pageId: string;
  weight: number;
  paneEl: HTMLElement;
  headerEl: HTMLElement;
  selectEl: HTMLSelectElement;
  dirBtnEl: HTMLButtonElement;
  canvasEl: HTMLElement;
  canvasView: CanvasViewApi;
  isPrimary: boolean;
}

export function createSplitViewManager(opts: SplitViewOptions): SplitViewApi {
  const {
    stageEl,
    primaryCanvasEl,
    primaryCanvasView,
    panelEl,
    store,
    assets,
    toast,
    hooks,
    externalDnd,
    getConfiguredMaxPanes,
    onActiveZoomChange,
    onOpenInNewWindow,
    onSplitStateChange,
  } = opts;

  let direction: SplitDirection = 'horizontal';
  let activePaneId = 'primary';
  let syncingActivePage = false;

  const panes: InternalPane[] = [];

  function getMaxPanes(): number {
    const w = typeof window !== 'undefined' ? window.innerWidth : 1440;
    return resolveEffectiveSplitCap(getConfiguredMaxPanes(), w);
  }

  function makePaneHeader(paneId: string): {
    headerEl: HTMLElement;
    selectEl: HTMLSelectElement;
    dirBtnEl: HTMLButtonElement;
  } {
    const selectEl = h('select', {
      class: 'split-pane-select',
      'aria-label': '选择该分屏显示的页面',
      onchange: () => {
        setPanePage(paneId, selectEl.value);
      },
    }) as HTMLSelectElement;

    const dirBtnEl = h(
      'button',
      {
        class: 'btn btn-small split-pane-btn',
        type: 'button',
        title: '切换左右 / 上下分屏方向',
        onclick: (ev: MouseEvent) => {
          ev.stopPropagation();
          setDirection(direction === 'horizontal' ? 'vertical' : 'horizontal');
        },
      },
      '上下分屏'
    ) as HTMLButtonElement;

    const popoutBtn = onOpenInNewWindow
      ? h(
          'button',
          {
            class: 'btn btn-small split-pane-btn',
            type: 'button',
            title: '在新窗口中打开此页',
            onclick: (ev: MouseEvent) => {
              ev.stopPropagation();
              const p = panes.find((item) => item.id === paneId);
              if (p) onOpenInNewWindow(p.pageId);
            },
          },
          '新窗口'
        )
      : null;

    const closeBtn = h(
      'button',
      {
        class: 'btn btn-small split-pane-close',
        type: 'button',
        title: '关闭此分屏窗格',
        'aria-label': '关闭此分屏窗格',
        onclick: (ev: MouseEvent) => {
          ev.stopPropagation();
          closePane(paneId);
        },
      },
      '×'
    );

    const headerEl = h('div', { class: 'split-pane-header', hidden: true }, [
      selectEl,
      h('div', { class: 'split-pane-actions' }, [dirBtnEl, popoutBtn, closeBtn]),
    ]);

    return { headerEl, selectEl, dirBtnEl };
  }

  function bindPaneActivation(pane: InternalPane): void {
    const activate = (): void => {
      setActivePane(pane.id);
    };
    pane.paneEl.addEventListener('pointerdown', activate, true);
    pane.canvasEl.addEventListener('focusin', activate);
  }

  // 初始化主窗格（包装现有 #canvas）
  const primaryWrapper =
    primaryCanvasEl.closest<HTMLElement>('.split-pane') ??
    (() => {
      const wrap = h('div', { class: 'split-pane is-active', dataset: { paneId: 'primary' } });
      primaryCanvasEl.parentElement?.insertBefore(wrap, primaryCanvasEl);
      wrap.appendChild(primaryCanvasEl);
      return wrap;
    })();
  const primaryHdr = makePaneHeader('primary');
  primaryWrapper.insertBefore(primaryHdr.headerEl, primaryCanvasEl);

  const primaryPane: InternalPane = {
    id: 'primary',
    pageId: store.activePage().id,
    weight: 1,
    paneEl: primaryWrapper,
    headerEl: primaryHdr.headerEl,
    selectEl: primaryHdr.selectEl,
    dirBtnEl: primaryHdr.dirBtnEl,
    canvasEl: primaryCanvasEl,
    canvasView: primaryCanvasView,
    isPrimary: true,
  };
  bindPaneActivation(primaryPane);
  panes.push(primaryPane);

  function ensureValidPanePages(): void {
    const fallbackId = store.activePage().id;
    for (const p of panes) {
      if (!store.findPage(p.pageId)) {
        p.pageId = fallbackId;
      }
    }
  }

  function refreshHeaders(): void {
    const isSplit = panes.length > 1;
    const pages = store.project.pages;
    const dirLabel = direction === 'horizontal' ? '切上下' : '切左右';

    for (const p of panes) {
      p.headerEl.hidden = !isSplit;
      p.paneEl.classList.toggle('is-active', p.id === activePaneId);
      p.paneEl.dataset.pageId = p.pageId;
      p.paneEl.style.flex = isSplit ? `${p.weight} 1 0%` : '1 1 auto';
      p.dirBtnEl.textContent = dirLabel;

      clear(p.selectEl);
      for (const pg of pages) {
        const opt = h(
          'option',
          { value: pg.id, selected: pg.id === p.pageId },
          pg.title || '未命名页面'
        ) as HTMLOptionElement;
        p.selectEl.appendChild(opt);
      }
      p.selectEl.value = p.pageId;
    }
  }

  function makeResizer(leftIndex: number): HTMLElement {
    const resizer = h('div', {
      class: 'split-resizer',
      role: 'separator',
      'aria-orientation': direction === 'horizontal' ? 'vertical' : 'horizontal',
      'aria-label': '拖动调整分屏窗格比例',
      tabindex: '0',
    });

    resizer.addEventListener('pointerdown', (ev: PointerEvent) => {
      if (ev.button !== 0) return;
      const a = panes[leftIndex];
      const b = panes[leftIndex + 1];
      if (!a || !b) return;
      ev.preventDefault();
      resizer.setPointerCapture?.(ev.pointerId);
      resizer.classList.add('is-dragging');

      const isHoriz = direction === 'horizontal';
      const rectA = a.paneEl.getBoundingClientRect();
      const rectB = b.paneEl.getBoundingClientRect();
      const totalPx = Math.max(120, isHoriz ? rectA.width + rectB.width : rectA.height + rectB.height);
      const startA = isHoriz ? rectA.width : rectA.height;
      const totalWeight = a.weight + b.weight;
      const startPos = isHoriz ? ev.clientX : ev.clientY;
      const minRatio = 0.18;

      const onMove = (me: PointerEvent): void => {
        const delta = (isHoriz ? me.clientX : me.clientY) - startPos;
        const ratio = Math.max(minRatio, Math.min(1 - minRatio, (startA + delta) / totalPx));
        a.weight = Number((totalWeight * ratio).toFixed(3));
        b.weight = Number((totalWeight * (1 - ratio)).toFixed(3));
        a.paneEl.style.flex = `${a.weight} 1 0%`;
        b.paneEl.style.flex = `${b.weight} 1 0%`;
        a.canvasView.connectors.schedule();
        b.canvasView.connectors.schedule();
      };

      const onUp = (): void => {
        resizer.classList.remove('is-dragging');
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        for (const p of panes) {
          p.canvasView.zoom.syncSizer();
          p.canvasView.connectors.refresh();
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    });

    return resizer;
  }

  function rebuildStageDom(): void {
    const isSplit = panes.length > 1;
    stageEl.classList.toggle('is-split', isSplit);
    stageEl.classList.toggle('split-dir-horizontal', direction === 'horizontal');
    stageEl.classList.toggle('split-dir-vertical', direction === 'vertical');

    const children: HTMLElement[] = [];
    for (let i = 0; i < panes.length; i++) {
      children.push(panes[i]!.paneEl);
      if (isSplit && i < panes.length - 1) {
        children.push(makeResizer(i));
      }
    }
    stageEl.replaceChildren(...children);
    refreshHeaders();

    for (const p of panes) {
      p.canvasView.renderFull();
    }
    onSplitStateChange?.();
  }

  function setActivePane(paneId: string): void {
    const target = panes.find((p) => p.id === paneId);
    if (!target) return;
    const changed = activePaneId !== paneId;
    activePaneId = paneId;
    refreshHeaders();
    if (changed) {
      onActiveZoomChange?.(target.canvasView.zoom.get());
      if (store.activePage().id !== target.pageId && store.findPage(target.pageId)) {
        syncingActivePage = true;
        try {
          store.setActivePage(target.pageId);
        } finally {
          syncingActivePage = false;
        }
      }
      onSplitStateChange?.();
    }
  }

  function setPanePage(paneId: string, pageId: string): void {
    const target = panes.find((p) => p.id === paneId);
    if (!target || !store.findPage(pageId)) return;
    target.pageId = pageId;
    refreshHeaders();
    target.canvasView.renderFull();
    if (paneId === activePaneId && store.activePage().id !== pageId) {
      syncingActivePage = true;
      try {
        store.setActivePage(pageId);
      } finally {
        syncingActivePage = false;
      }
    }
  }

  function setDirection(dir: SplitDirection): void {
    if (direction === dir && panes.length > 1) return;
    direction = dir;
    rebuildStageDom();
  }

  function openSplit(pageId?: string, dir?: SplitDirection): boolean {
    const maxPanes = getMaxPanes();
    if (panes.length >= maxPanes) {
      const hint =
        maxPanes <= 1
          ? '当前窗口较窄，默认未开启分屏（可在「设置 → 常规」中手动调大分屏窗格上限）'
          : `已达到当前分屏窗格上限（${maxPanes} 格），可在「设置 → 常规」中调整上限`;
      toast.show(hint, { kind: 'warn' });
      return false;
    }

    if (dir) direction = dir;
    const targetPageId =
      pageId && store.findPage(pageId) ? pageId : store.activePage().id;
    const paneId = uid('pane');
    const hdr = makePaneHeader(paneId);
    const canvasEl = h('section', {
      class: 'canvas split-secondary-canvas',
      role: 'tree',
      'aria-label': '分屏时间轴画布',
      tabindex: '0',
    });
    const paneEl = h('div', { class: 'split-pane', dataset: { paneId } }, [
      hdr.headerEl,
      canvasEl,
    ]);

    const paneRef: InternalPane = {
      id: paneId,
      pageId: targetPageId,
      weight: 1,
      paneEl,
      headerEl: hdr.headerEl,
      selectEl: hdr.selectEl,
      dirBtnEl: hdr.dirBtnEl,
      canvasEl,
      canvasView: null as unknown as CanvasViewApi,
      isPrimary: false,
    };

    paneRef.canvasView = createCanvasView({
      canvasEl,
      panelEl,
      store,
      assets,
      hooks,
      externalDnd,
      getPageId: () => paneRef.pageId,
      onZoomChange: (scale) => {
        if (activePaneId === paneId) onActiveZoomChange?.(scale);
      },
    });

    bindPaneActivation(paneRef);
    panes.push(paneRef);
    // 均分现有窗格权重，保持新增分屏视觉舒适
    for (const p of panes) p.weight = 1;
    activePaneId = paneId;
    rebuildStageDom();
    if (store.activePage().id !== targetPageId) {
      syncingActivePage = true;
      try {
        store.setActivePage(targetPageId);
      } finally {
        syncingActivePage = false;
      }
    }
    onActiveZoomChange?.(paneRef.canvasView.zoom.get());
    return true;
  }

  function closePane(paneId: string): boolean {
    if (panes.length <= 1) return false;
    const idx = panes.findIndex((p) => p.id === paneId);
    if (idx < 0) return false;
    const target = panes[idx]!;

    if (target.isPrimary) {
      // 关闭主窗格时，将相邻窗格的页面移交给主窗格并销毁相邻窗格，始终保留 #canvas 元素
      const donor = panes[1]!;
      target.pageId = donor.pageId;
      donor.canvasView.destroy();
      panes.splice(1, 1);
      activePaneId = target.id;
    } else {
      target.canvasView.destroy();
      panes.splice(idx, 1);
      if (activePaneId === paneId) {
        activePaneId = panes[Math.max(0, idx - 1)]!.id;
      }
    }

    for (const p of panes) p.weight = 1;
    rebuildStageDom();
    const cur = panes.find((p) => p.id === activePaneId) ?? panes[0]!;
    if (store.activePage().id !== cur.pageId && store.findPage(cur.pageId)) {
      syncingActivePage = true;
      try {
        store.setActivePage(cur.pageId);
      } finally {
        syncingActivePage = false;
      }
    }
    onActiveZoomChange?.(cur.canvasView.zoom.get());
    return true;
  }

  function closeAllSplits(): void {
    if (panes.length <= 1) return;
    const active = panes.find((p) => p.id === activePaneId);
    if (active && !active.isPrimary) {
      primaryPane.pageId = active.pageId;
    }
    for (let i = panes.length - 1; i >= 1; i--) {
      panes[i]!.canvasView.destroy();
      panes.splice(i, 1);
    }
    primaryPane.weight = 1;
    activePaneId = primaryPane.id;
    rebuildStageDom();
    onActiveZoomChange?.(primaryPane.canvasView.zoom.get());
  }

  function syncOnActivePageChanged(pageId: string): void {
    if (syncingActivePage) return;
    const cur = panes.find((p) => p.id === activePaneId) ?? primaryPane;
    if (cur.pageId !== pageId && store.findPage(pageId)) {
      cur.pageId = pageId;
      refreshHeaders();
    }
  }

  function renderAll(): void {
    ensureValidPanePages();
    refreshHeaders();
    for (const p of panes) {
      p.canvasView.renderFull();
    }
  }

  function patchAll(nodeId: string): boolean {
    let anyPatched = false;
    for (const p of panes) {
      if (p.canvasView.patchNode(nodeId)) anyPatched = true;
    }
    return anyPatched;
  }

  function syncSelectionAll(): void {
    for (const p of panes) {
      p.canvasView.syncSelectionClasses();
    }
  }

  function commitAllRenames(): boolean {
    let committed = false;
    for (const p of panes) {
      if (p.canvasView.rename.commitActive()) committed = true;
    }
    return committed;
  }

  function getActiveCanvasView(): CanvasViewApi {
    return (panes.find((p) => p.id === activePaneId) ?? primaryPane).canvasView;
  }

  function destroy(): void {
    for (let i = panes.length - 1; i >= 1; i--) {
      panes[i]!.canvasView.destroy();
      panes.splice(i, 1);
    }
  }

  return {
    get isSplit() {
      return panes.length > 1;
    },
    get direction() {
      return direction;
    },
    get activePaneId() {
      return activePaneId;
    },
    getMaxPanes,
    getPanes: () =>
      panes.map((p) => ({
        id: p.id,
        pageId: p.pageId,
        weight: p.weight,
        isActive: p.id === activePaneId,
      })),
    getActiveCanvasView,
    getPrimaryPageId: () => primaryPane.pageId,
    openSplit,
    closePane,
    closeAllSplits,
    setDirection,
    setActivePane,
    setPanePage,
    syncOnActivePageChanged,
    renderAll,
    patchAll,
    syncSelectionAll,
    commitAllRenames,
    destroy,
  };
}
