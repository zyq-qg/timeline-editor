/* 多窗口阅览与实时协同编辑管理器：
 * - 离线 file:// 与 HTTP 模式通用：通过同源 about:blank 子窗口挂载共享 store 与 assets，
 *   实现实时双向编辑、共享撤销栈、独立缩放与页面切换，零网络请求；
 * - 局域网服务端模式下额外支持「在新标签页独立打开」（/?page=<pageId>）；
 * - 按屏幕分辨率 / 扩展屏自动限定默认总窗口上限，并可在「设置 → 常规」覆盖。 */

import {
  resolveEffectiveWindowCap,
  uid,
  type TimelineStore,
  type ViewOrientation,
} from '../../core/index.ts';
import { isLanServerMode } from '../../platform/lan-client.ts';
import { createCanvasView, type CanvasViewApi } from '../canvas/index.ts';
import type { AssetRuntimeProvider, ToastApi, UiActionHooks } from '../types.ts';

export interface MultiWindowOptions {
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
  getConfiguredMaxWindows: () => number;
  onUndo?: () => void;
  onRedo?: () => void;
  onDeleteSelected?: () => void;
  /** 测试或宿主可注入自定义 window.open */
  openWindowFn?: (url: string, target: string, features: string) => Window | null;
}

export interface PopoutWindowInfo {
  readonly id: string;
  readonly pageId: string;
  readonly win: Window;
}

export interface MultiWindowApi {
  readonly count: number;
  getMaxWindows(): number;
  getWindows(): PopoutWindowInfo[];
  openPageWindow(pageId?: string): PopoutWindowInfo | null;
  openPageInNewTabLan(pageId?: string): boolean;
  closeAll(): void;
  renderAll(): void;
  patchAll(nodeId: string): boolean;
  syncSelectionAll(): void;
  syncAppearance(): void;
  destroy(): void;
}

interface InternalPopout {
  id: string;
  pageId: string;
  win: Window;
  doc: Document;
  selectEl: HTMLSelectElement;
  zoomValEl: HTMLSpanElement;
  viewBtns: Map<ViewOrientation, HTMLButtonElement>;
  canvasView: CanvasViewApi;
  cleanup: () => void;
}

function mirrorStylesAndTheme(srcDoc: Document, dstDoc: Document): void {
  // 复制外部样式表与内联样式（严格 DOM API，禁用 innerHTML）
  const styles = srcDoc.head.querySelectorAll('link[rel="stylesheet"], style');
  for (let i = 0; i < styles.length; i++) {
    const node = styles[i]!;
    if (node instanceof HTMLLinkElement && node.href) {
      const link = dstDoc.createElement('link');
      link.rel = 'stylesheet';
      link.href = node.href;
      dstDoc.head.appendChild(link);
    } else if (node instanceof HTMLStyleElement) {
      const st = dstDoc.createElement('style');
      st.textContent = node.textContent ?? '';
      dstDoc.head.appendChild(st);
    }
  }
  syncDocumentTheme(srcDoc, dstDoc);
}

function syncDocumentTheme(srcDoc: Document, dstDoc: Document): void {
  const srcRoot = srcDoc.documentElement;
  const dstRoot = dstDoc.documentElement;
  const attrs = ['data-appearance', 'data-canvas-grid', 'data-theme'];
  for (const attr of attrs) {
    const val = srcRoot.getAttribute(attr);
    if (val === null) dstRoot.removeAttribute(attr);
    else dstRoot.setAttribute(attr, val);
  }
  dstRoot.style.cssText = srcRoot.style.cssText;
  dstDoc.body.className = 'popout-body';
}

export function createMultiWindowManager(opts: MultiWindowOptions): MultiWindowApi {
  const {
    store,
    assets,
    toast,
    hooks,
    getConfiguredMaxWindows,
    onUndo,
    onRedo,
    onDeleteSelected,
  } = opts;

  const popouts = new Map<string, InternalPopout>();

  function pruneClosed(): void {
    for (const [id, entry] of Array.from(popouts.entries())) {
      if (entry.win.closed) {
        try {
          entry.cleanup();
        } catch {
          /* 忽略已关闭窗口清理异常 */
        }
        popouts.delete(id);
      }
    }
  }

  function getMaxWindows(): number {
    const scr = typeof window !== 'undefined' ? window.screen : undefined;
    const screenWidth = scr?.width ?? 1440;
    const isExtended = Boolean(
      scr && 'isExtended' in scr && (scr as Screen & { isExtended?: boolean }).isExtended
    );
    return resolveEffectiveWindowCap(getConfiguredMaxWindows(), screenWidth, isExtended);
  }

  function updateEntryControls(entry: InternalPopout): void {
    if (entry.win.closed) return;
    if (!store.findPage(entry.pageId)) {
      entry.pageId = store.activePage().id;
    }
    const pages = store.project.pages;
    entry.selectEl.replaceChildren();
    for (const pg of pages) {
      const opt = entry.doc.createElement('option');
      opt.value = pg.id;
      opt.textContent = pg.title || '未命名页面';
      if (pg.id === entry.pageId) opt.selected = true;
      entry.selectEl.appendChild(opt);
    }
    entry.selectEl.value = entry.pageId;

    const curPage = store.findPage(entry.pageId);
    const projTitle = store.project.meta.title || '未命名项目';
    entry.doc.title = `${curPage?.title || '页面'} — ${projTitle}`;
    entry.zoomValEl.textContent = `${Math.round(entry.canvasView.zoom.get() * 100)}%`;

    const curView = store.viewState.view;
    for (const [v, btn] of entry.viewBtns.entries()) {
      btn.classList.toggle('is-active', v === curView);
    }
  }

  function openPageWindow(pageId?: string): PopoutWindowInfo | null {
    pruneClosed();
    const maxTotal = getMaxWindows();
    // 主窗口计为第 1 个窗口，其余子窗口最多 maxTotal - 1 个
    if (1 + popouts.size >= maxTotal) {
      toast.show(
        `已达到多窗口总数上限（含主窗口共 ${maxTotal} 个），可在「设置 → 常规」中调整上限`,
        { kind: 'warn' }
      );
      return null;
    }

    const targetPageId =
      pageId && store.findPage(pageId) ? pageId : store.activePage().id;
    const id = uid('win');
    const opener = opts.openWindowFn ?? ((u, t, f) => window.open(u, t, f));
    const childWin = opener(
      '',
      `timeline_popout_${id}`,
      'width=1120,height=760,resizable=yes,scrollbars=yes'
    );
    if (!childWin) {
      toast.show('浏览器拦截了弹出窗口，请允许本页弹出窗口后重试', { kind: 'warn' });
      return null;
    }

    const childDoc = childWin.document;
    childDoc.head.replaceChildren();
    childDoc.body.replaceChildren();
    mirrorStylesAndTheme(document, childDoc);

    // 构造子窗口迷你工具栏 + 画布（纯 DOM API）
    const bar = childDoc.createElement('header');
    bar.className = 'popout-bar';

    const selectEl = childDoc.createElement('select');
    selectEl.className = 'split-pane-select popout-page-select';
    selectEl.setAttribute('aria-label', '选择当前窗口显示的页面');

    const viewGroup = childDoc.createElement('span');
    viewGroup.className = 'seg';
    const viewBtns = new Map<ViewOrientation, HTMLButtonElement>();
    const viewDefs: ReadonlyArray<[ViewOrientation, string]> = [
      ['vertical', '纵向'],
      ['horizontal', '横向'],
      ['fishbone', '鱼骨图'],
    ];
    for (const [v, label] of viewDefs) {
      const btn = childDoc.createElement('button');
      btn.type = 'button';
      btn.className = 'seg-btn';
      btn.textContent = label;
      btn.addEventListener('click', () => {
        store.setView(v);
      });
      viewBtns.set(v, btn);
      viewGroup.appendChild(btn);
    }

    const zoomGroup = childDoc.createElement('span');
    zoomGroup.className = 'seg';
    const btnZoomOut = childDoc.createElement('button');
    btnZoomOut.type = 'button';
    btnZoomOut.className = 'seg-btn';
    btnZoomOut.textContent = '－';
    const zoomValEl = childDoc.createElement('span');
    zoomValEl.className = 'seg-btn seg-value';
    zoomValEl.textContent = '100%';
    const btnZoomIn = childDoc.createElement('button');
    btnZoomIn.type = 'button';
    btnZoomIn.className = 'seg-btn';
    btnZoomIn.textContent = '＋';
    zoomGroup.appendChild(btnZoomOut);
    zoomGroup.appendChild(zoomValEl);
    zoomGroup.appendChild(btnZoomIn);

    const focusMainBtn = childDoc.createElement('button');
    focusMainBtn.type = 'button';
    focusMainBtn.className = 'btn btn-small';
    focusMainBtn.textContent = '回到主窗口';
    focusMainBtn.addEventListener('click', () => {
      window.focus();
    });

    bar.appendChild(selectEl);
    bar.appendChild(viewGroup);
    bar.appendChild(zoomGroup);
    bar.appendChild(focusMainBtn);

    const canvasEl = childDoc.createElement('section');
    canvasEl.className = 'canvas popout-canvas';
    canvasEl.setAttribute('role', 'tree');
    canvasEl.setAttribute('aria-label', '独立窗口时间轴画布');
    canvasEl.tabIndex = 0;

    childDoc.body.appendChild(bar);
    childDoc.body.appendChild(canvasEl);

    const entry: InternalPopout = {
      id,
      pageId: targetPageId,
      win: childWin,
      doc: childDoc,
      selectEl,
      zoomValEl,
      viewBtns,
      canvasView: null as unknown as CanvasViewApi,
      cleanup: () => {},
    };

    entry.canvasView = createCanvasView({
      canvasEl,
      panelEl: null,
      store,
      assets,
      hooks,
      getPageId: () => entry.pageId,
      onZoomChange: (scale) => {
        zoomValEl.textContent = `${Math.round(scale * 100)}%`;
      },
    });

    btnZoomOut.addEventListener('click', () => entry.canvasView.zoom.zoomOut());
    btnZoomIn.addEventListener('click', () => entry.canvasView.zoom.zoomIn());
    zoomValEl.addEventListener('click', () => entry.canvasView.zoom.reset());
    selectEl.addEventListener('change', () => {
      if (store.findPage(selectEl.value)) {
        entry.pageId = selectEl.value;
        updateEntryControls(entry);
        entry.canvasView.renderFull();
      }
    });

    // 支持在子窗口直接撤销 / 重做 / 删除选中节点（共享同一撤销栈）
    const onChildKeyDown = (ev: KeyboardEvent): void => {
      const target = ev.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      const mod = ev.ctrlKey || ev.metaKey;
      if (mod && ev.key.toLowerCase() === 'z' && !ev.shiftKey) {
        ev.preventDefault();
        onUndo?.();
      } else if (mod && (ev.key.toLowerCase() === 'y' || (ev.key.toLowerCase() === 'z' && ev.shiftKey))) {
        ev.preventDefault();
        onRedo?.();
      } else if (ev.key === 'Delete' && !mod && !ev.altKey) {
        ev.preventDefault();
        onDeleteSelected?.();
      }
    };
    childWin.addEventListener('keydown', onChildKeyDown);

    const onUnload = (): void => {
      entry.cleanup();
      popouts.delete(id);
    };
    childWin.addEventListener('beforeunload', onUnload);

    entry.cleanup = () => {
      childWin.removeEventListener('keydown', onChildKeyDown);
      childWin.removeEventListener('beforeunload', onUnload);
      entry.canvasView.destroy();
    };

    popouts.set(id, entry);
    updateEntryControls(entry);
    entry.canvasView.renderFull();
    return { id, pageId: entry.pageId, win: childWin };
  }

  function openPageInNewTabLan(pageId?: string): boolean {
    if (!isLanServerMode()) return false;
    const targetPageId =
      pageId && store.findPage(pageId) ? pageId : store.activePage().id;
    const url = new URL(window.location.href);
    url.searchParams.set('page', targetPageId);
    const opened = window.open(url.toString(), '_blank');
    if (!opened) {
      toast.show('浏览器拦截了新标签页，请允许弹出窗口后重试', { kind: 'warn' });
      return false;
    }
    return true;
  }

  function renderAll(): void {
    pruneClosed();
    for (const entry of popouts.values()) {
      updateEntryControls(entry);
      entry.canvasView.renderFull();
    }
  }

  function patchAll(nodeId: string): boolean {
    pruneClosed();
    let any = false;
    for (const entry of popouts.values()) {
      if (entry.canvasView.patchNode(nodeId)) any = true;
    }
    return any;
  }

  function syncSelectionAll(): void {
    pruneClosed();
    for (const entry of popouts.values()) {
      entry.canvasView.syncSelectionClasses();
    }
  }

  function syncAppearance(): void {
    pruneClosed();
    for (const entry of popouts.values()) {
      syncDocumentTheme(document, entry.doc);
    }
  }

  function closeAll(): void {
    for (const entry of Array.from(popouts.values())) {
      try {
        entry.cleanup();
      } catch {
        /* 忽略 */
      }
      try {
        if (!entry.win.closed) entry.win.close();
      } catch {
        /* 忽略 */
      }
    }
    popouts.clear();
  }

  const onMainBeforeUnload = (): void => {
    closeAll();
  };
  window.addEventListener('beforeunload', onMainBeforeUnload);

  return {
    get count() {
      pruneClosed();
      return popouts.size;
    },
    getMaxWindows,
    getWindows: () => {
      pruneClosed();
      return Array.from(popouts.values()).map((e) => ({
        id: e.id,
        pageId: e.pageId,
        win: e.win,
      }));
    },
    openPageWindow,
    openPageInNewTabLan,
    closeAll,
    renderAll,
    patchAll,
    syncSelectionAll,
    syncAppearance,
    destroy(): void {
      window.removeEventListener('beforeunload', onMainBeforeUnload);
      closeAll();
    },
  };
}
