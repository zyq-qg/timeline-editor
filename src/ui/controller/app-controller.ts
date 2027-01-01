import {
  CONFIRM_DELETE_OVER,
  UNDO_TOAST_MS,
  connectorStyle,
  createStore,
  defaultShortcutBindings,
  encodeNodeClipMarker,
  hasOwn,
  type LinkRef,
  type PasteResult,
  type ShortcutBindings,
  type StoreChangeInfo,
  type TimelineStore,
} from '../../core/index.ts';
import { isLanServerMode } from '../../platform/lan-client.ts';
import { createCanvasView, type CanvasViewApi } from '../canvas/index.ts';
import { createFocusKeeper, createPropertyPanel, type FocusKeeper, type PropertyPanel } from '../panel/index.ts';
import {
  createContextMenu,
  createDialog,
  createMultiWindowManager,
  createPageTabs,
  createPanelResizer,
  createSearchModal,
  createSplitViewManager,
  createToast,
  createTopbarAndStatus,
  createTopbarPopovers,
  createUnfiledResizer,
  type MultiWindowApi,
  type PageTabsApi,
  type PanelResizerApi,
  type SearchModalApi,
  type SplitViewApi,
  type TopbarPopoversApi,
  type TopbarStatusApi,
  type UnfiledResizerApi,
} from '../shell/index.ts';
import { createUnfiledWorkbench, type UnfiledWorkbenchApi } from '../unfiled/index.ts';
import type {
  AssetRuntimeProvider,
  ContextMenuApi,
  DialogApi,
  PasteLocationTarget,
  ToastApi,
  UiActionHooks,
} from '../types.ts';
import { createAssetRuntime } from './asset-runtime.ts';
import { createContextMenus, type ContextMenusApi } from './context-menus.ts';
import { attachKeyboardAndPaste, type KeyboardPasteApi } from './keyboard-paste.ts';
import { attachNavigationBus, focusSelection, followLink, gotoAxis, gotoNode } from './navigation.ts';

/** 第 4 阶段可插拔特性接口 */
export interface AppFeatures {
  openProject(): Promise<unknown> | void;
  saveProject(): Promise<unknown> | void;
  saveProjectAs(): Promise<unknown> | void;
  openDrafts(): Promise<unknown> | void;
  openMarkdown(): Promise<unknown> | void;
  openPrintPreview(): Promise<unknown> | void;
  openSettings(): Promise<unknown> | void;
  openHelp(): Promise<unknown> | void;
  saveNodeToKnowledge?(nodeId: string): void;
  renderKnowledgePanel?(panelEl: HTMLElement): boolean;
  importMediaFiles(nodeId: string, files: File[]): Promise<string | void> | string | void;
  requestImportMedia(nodeId: string, acceptKind?: 'image' | 'av' | 'all'): void;
  relinkMissingAssets(assetId?: string): void;
  embedPathAssetsFlow(assetIds: string[]): void;
  openMediaPreview(assetId: string, nodeId?: string): void;
  onAssetBytesAdopted?(assetId: string, bytes: Uint8Array, name: string, mime: string): void;
  getFileName(): string;
  getDraftSavedHint(): string;
  getAutoSaveEnabled?(): boolean;
  getHasAutoDraft?(): boolean;
  getSplitMaxPanes?(): number;
  getMultiWindowMaxCount?(): number;
  getShortcuts(): ShortcutBindings;
  isOverlayOpen(): boolean;
  isPrintOpen(): boolean;
  closePrint(): void;
  printNow(): void;
  onProjectReset(): Promise<unknown> | void;
  onBeforeUnloadFlush(): void;
}

export interface AppActions {
  refresh(): void;
  undo(): void;
  redo(): void;
  newProject(): Promise<void>;
  open(): void;
  save(): void;
  saveAs(): void;
  openDrafts(): void;
  openMarkdown(): void;
  openPrint(): void;
  openSettings(): void;
  openHelp(): void;
  addAfter(nodeId: string): void;
  addBefore(nodeId: string): void;
  addChild(nodeId: string): void;
  remove(ids?: string[]): void;
  deleteAxis(axisId: string): void;
  deletePage(pageId: string): void;
  moveSelected(delta: -1 | 1): boolean;
  navigate(key: 'ArrowUp' | 'ArrowDown' | 'Home' | 'End'): boolean;
  copy(ids?: string[]): void;
  cut(ids?: string[]): void;
  duplicate(ids?: string[]): void;
  paste(target?: PasteLocationTarget): void;
  copyNodeLink(nodeId: string): void;
  pasteNodeLink(nodeId: string): void;
  readonly linkClipboard: LinkRef | null;
  gotoNode(nodeId: string, opts?: { from?: string | null }): boolean;
  gotoAxis(axisId: string): boolean;
  focusSelection(): boolean;
  followLink(link: LinkRef, fromNodeId?: string): void;
  focusAxisTitle(axisId: string): void;
  confirmDiscard(what: string): Promise<boolean>;
}

export interface AppController {
  readonly store: TimelineStore;
  readonly assets: AssetRuntimeProvider;
  readonly toast: ToastApi;
  readonly dialog: DialogApi;
  readonly menu: ContextMenuApi;
  readonly tabs: PageTabsApi;
  readonly topbarStatus: TopbarStatusApi;
  readonly topbarPopovers: TopbarPopoversApi;
  readonly panelResizer: PanelResizerApi | null;
  readonly unfiledResizer: UnfiledResizerApi | null;
  readonly unfiledWorkbench: UnfiledWorkbenchApi | null;
  readonly searchModal: SearchModalApi;
  readonly canvasView: CanvasViewApi;
  readonly splitView: SplitViewApi | null;
  readonly multiWindow: MultiWindowApi;
  readonly focusKeeper: FocusKeeper;
  readonly panel: PropertyPanel;
  readonly actions: AppActions;
  registerFeatures(partial: Partial<AppFeatures>): void;
  destroy(): void;
}

function defaultShortcutsProvider(): ShortcutBindings {
  return defaultShortcutBindings();
}

function bindClick(id: string, handler: () => void): (() => void) {
  const el = document.getElementById(id);
  if (!el) return () => {};
  el.addEventListener('click', handler);
  return () => {
    el.removeEventListener('click', handler);
  };
}

/**
 * 装配整个应用外壳、画布、属性面板、渲染流水线、分级删除确认、
 * 右键菜单、导航总线、快捷键、全局 paste 与第 4 阶段可插拔特性槽。
 */
export function createAppController(): AppController {
  const canvasEl = document.getElementById('canvas');
  const panelEl = document.getElementById('panel');
  const tabsEl = document.getElementById('page-tabs');
  const toastEl = document.getElementById('toast');
  const printPreviewEl = document.getElementById('print-preview');
  const workspaceEl = document.getElementById('workspace');
  const workspaceCenterEl = document.getElementById('workspace-center');
  const splitStageEl = document.getElementById('split-stage');
  const unfiledResizerEl = document.getElementById('unfiled-resizer');
  const unfiledToggleBtn = document.getElementById('btn-unfiled-toggle');
  const unfiledWorkbenchEl = document.getElementById('unfiled-workbench');
  const resizerEl = document.getElementById('panel-resizer');
  const panelToggleBtn = document.getElementById('btn-panel-toggle');

  if (!canvasEl || !panelEl || !tabsEl || !toastEl) {
    throw new Error('缺少必需的界面容器元素（#canvas / #panel / #page-tabs / #toast）');
  }

  const store = createStore();
  const assets = createAssetRuntime();
  const toast = createToast(toastEl);
  const dialog = createDialog();
  const menu = createContextMenu();

  const features: Partial<AppFeatures> = {};

  const getShortcuts = (): ShortcutBindings =>
    features.getShortcuts ? features.getShortcuts() : defaultShortcutsProvider();
  const getFileName = (): string =>
    features.getFileName ? features.getFileName() : '';
  const getDraftSavedHint = (): string =>
    features.getDraftSavedHint ? features.getDraftSavedHint() : '';
  const getAutoSaveEnabled = (): boolean =>
    features.getAutoSaveEnabled ? features.getAutoSaveEnabled() : true;
  const getHasAutoDraft = (): boolean =>
    features.getHasAutoDraft ? features.getHasAutoDraft() : false;
  const isPrintOpen = (): boolean => {
    if (features.isPrintOpen) return features.isPrintOpen();
    return Boolean(printPreviewEl && !printPreviewEl.hidden);
  };
  const closePrint = (): void => {
    if (features.closePrint) {
      features.closePrint();
      return;
    }
    if (printPreviewEl) {
      printPreviewEl.hidden = true;
      document.body.classList.remove('is-printing');
    }
  };
  const printNow = (): void => {
    if (features.printNow) {
      features.printNow();
      return;
    }
    window.print();
  };

  function showPendingFeature(label: string): void {
    toast.show(`「${label}」将在第 4 阶段接入`, { kind: 'info' });
  }

  let lastInfo: StoreChangeInfo = {
    label: '',
    origin: 'init',
    nodeId: null,
    field: null,
    transient: true,
    canUndo: store.canUndo(),
    canRedo: store.canRedo(),
    dirty: store.isDirty(),
    undoLabel: '',
    redoLabel: '',
  };

  let canvasView!: CanvasViewApi;
  let splitView: SplitViewApi | null = null;
  let multiWindow!: MultiWindowApi;
  let tabs!: PageTabsApi;
  let topbarStatus!: TopbarStatusApi;
  let topbarPopovers!: TopbarPopoversApi;
  let panelResizer: PanelResizerApi | null = null;
  let unfiledResizer: UnfiledResizerApi | null = null;
  let unfiledWorkbench: UnfiledWorkbenchApi | null = null;
  let searchModal!: SearchModalApi;
  let focusKeeper!: FocusKeeper;
  let panel!: PropertyPanel;
  let contextMenus!: ContextMenusApi;
  let keyboardPaste!: KeyboardPasteApi;

  function focusPanelTitle(): void {
    const input =
      panelEl!.querySelector<HTMLInputElement>('[data-field="title"]') ??
      panelEl!.querySelector<HTMLInputElement>('.field .input');
    if (input) {
      input.focus();
      input.select();
    }
  }

  function writeNodeClipMarker(ids: readonly string[]): void {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(encodeNodeClipMarker(ids)).catch(() => {
        // file:// 或无剪贴板权限时忽略，内存剪贴板仍正常可用
      });
    }
  }

  function doUndo(): void {
    const label = store.undo();
    if (label) toast.show(`已撤销「${label}」`);
  }

  function doRedo(): void {
    const label = store.redo();
    if (label) toast.show(`已重做「${label}」`);
  }

  function countSubtreeNodes(ids: readonly string[]): number {
    const seen = new Set<string>();
    for (const id of ids) {
      for (const sid of store.subtreeIds(id)) {
        seen.add(sid);
      }
    }
    return seen.size;
  }

  function countPageNodes(pageId: string): number {
    const page = store.findPage(pageId);
    if (!page) return 0;
    const roots: string[] = [];
    for (const axis of page.axes) {
      roots.push(...axis.nodes);
    }
    roots.push(...page.unfiled);
    return countSubtreeNodes(roots);
  }

  let activeDeleteUndoRev: number | null = null;

  function performDeleteNodes(tops: readonly string[]): void {
    const removed = store.deleteNodes(tops);
    if (removed <= 0) return;
    const expectedRev = store.rev;
    activeDeleteUndoRev = expectedRev;
    toast.show(`已删除 ${removed} 个节点`, {
      duration: UNDO_TOAST_MS,
      action: {
        label: '撤销',
        onClick: () => {
          if (store.rev !== expectedRev) return;
          activeDeleteUndoRev = null;
          doUndo();
        },
      },
    });
  }

  function deleteNodesWithConfirm(ids?: string[]): void {
    const targetIds = ids && ids.length > 0 ? ids : store.selectedIds();
    const tops = store.topmost(targetIds);
    if (tops.length === 0) return;
    const count = countSubtreeNodes(tops);

    if (count > CONFIRM_DELETE_OVER) {
      void dialog
        .confirm({
          title: `删除 ${count} 个节点`,
          message: `要删除 ${count} 个节点吗？按 Ctrl+Z 可以撤销。`,
          okLabel: '删除',
          danger: true,
        })
        .then((ok) => {
          if (!ok) return;
          const liveTops = store.topmost(tops.filter((id) => Boolean(store.findNode(id))));
          performDeleteNodes(liveTops);
        });
      return;
    }
    performDeleteNodes(tops);
  }

  function deleteAxisWithConfirm(axisId: string): void {
    const found = store.findAxis(axisId);
    if (!found) return;
    if (found.page.axes.length <= 1) {
      toast.show('每一页至少保留一条时间轴', { kind: 'warn' });
      return;
    }
    const count = countSubtreeNodes(found.axis.nodes);
    const title = found.axis.title || '未命名时间轴';
    const message = count
      ? `删除时间轴「${title}」及其 ${count} 个节点？按 Ctrl+Z 可以撤销。`
      : `删除时间轴「${title}」？按 Ctrl+Z 可以撤销。`;

    void dialog
      .confirm({
        title: '删除时间轴',
        message,
        okLabel: '删除',
        danger: true,
      })
      .then((ok) => {
        if (!ok) return;
        if (store.deleteAxis(axisId)) {
          const expectedRev = store.rev;
          activeDeleteUndoRev = expectedRev;
          toast.show(`已删除时间轴「${title}」`, {
            duration: UNDO_TOAST_MS,
            action: {
              label: '撤销',
              onClick: () => {
                if (store.rev !== expectedRev) {
                  toast.show('之后已有新的修改，请使用撤销快捷键逐步回退', { kind: 'warn' });
                  return;
                }
                activeDeleteUndoRev = null;
                doUndo();
              },
            },
          });
        }
      });
  }

  function deletePageWithConfirm(pageId: string): void {
    const page = store.findPage(pageId);
    if (!page || store.project.pages.length <= 1) return;
    const count = countPageNodes(pageId);
    const title = page.title || '未命名页面';
    const message = count
      ? `删除页面「${title}」及其 ${count} 个节点？按 Ctrl+Z 可以撤销。`
      : `删除页面「${title}」？按 Ctrl+Z 可以撤销。`;

    void dialog
      .confirm({
        title: '删除页面',
        message,
        okLabel: '删除',
        danger: true,
      })
      .then((ok) => {
        if (!ok) return;
        if (store.deletePage(pageId)) {
          const expectedRev = store.rev;
          activeDeleteUndoRev = expectedRev;
          toast.show(`已删除页面「${title}」`, {
            duration: UNDO_TOAST_MS,
            action: {
              label: '撤销',
              onClick: () => {
                if (store.rev !== expectedRev) {
                  toast.show('之后已有新的修改，请使用撤销快捷键逐步回退', { kind: 'warn' });
                  return;
                }
                activeDeleteUndoRev = null;
                doUndo();
              },
            },
          });
        }
      });
  }

  function confirmDiscard(what: string): Promise<boolean> {
    if (!store.isDirty()) return Promise.resolve(true);
    return dialog.confirm({
      title: '放弃未保存的修改？',
      message: `当前项目有尚未保存的修改，${what}会丢失这些修改。`,
      okLabel: '放弃修改',
      cancelLabel: '返回',
      danger: true,
    });
  }

  async function newProject(): Promise<void> {
    const ok = await confirmDiscard('新建项目');
    if (!ok) return;
    assets.clear();
    store.reset();
    await features.onProjectReset?.();
    toast.show('已新建空白项目');
  }

  function adoptPastedAssets(result: PasteResult): void {
    const bytesMap = result.restoredAssetBytes;
    if (!bytesMap) return;
    for (const aid of Object.keys(bytesMap)) {
      if (!hasOwn(bytesMap, aid)) continue;
      const bytes = bytesMap[aid];
      const meta = hasOwn(store.content.assets, aid) ? store.content.assets[aid] : undefined;
      if (bytes && meta) {
        assets.adopt(aid, bytes, meta.mime);
        features.onAssetBytesAdopted?.(aid, bytes, meta.name, meta.mime);
      }
    }
  }

  function copyNodesAction(ids?: string[]): void {
    const targets = ids && ids.length > 0 ? ids : store.selectedIds();
    if (targets.length === 0) {
      toast.show('先选中要复制的节点');
      return;
    }
    const tops = store.copyNodes(targets, { getAssetBytes: (id) => assets.bytesOf(id) });
    if (tops.length === 0) return;
    writeNodeClipMarker(tops);
    toast.show(`已复制 ${tops.length} 个节点`);
  }

  function cutNodesAction(ids?: string[]): void {
    const targets = ids && ids.length > 0 ? ids : store.selectedIds();
    if (targets.length === 0) {
      toast.show('先选中要剪切的节点');
      return;
    }
    const tops = store.cutNodes(targets, { getAssetBytes: (id) => assets.bytesOf(id) });
    if (tops.length === 0) return;
    toast.show(`已剪切 ${tops.length} 个节点，按 Ctrl+Z 可撤销`);
  }

  function duplicateNodesAction(ids?: string[]): void {
    const targets = ids && ids.length > 0 ? ids : store.selectedIds();
    if (targets.length === 0) {
      toast.show('先选中要复制的节点');
      return;
    }
    const made = store.duplicateNodes(targets);
    if (made.length === 0) return;
    toast.show(`已原地复制 ${made.length} 个节点`);
  }

  function pasteAtAction(target?: PasteLocationTarget): void {
    if (!store.clipboard) {
      toast.show('剪贴板是空的');
      return;
    }
    const result = store.paste(target);
    if (!result) {
      toast.show('没有可以粘贴的位置', { kind: 'warn' });
      return;
    }
    adoptPastedAssets(result);
    let message = `已粘贴 ${result.roots.length} 个节点`;
    const stillMissing = result.missingAssets.filter((aid) => !assets.has(aid));
    if (stillMissing.length > 0) {
      message += `；其中 ${stillMissing.length} 个素材需要重新关联`;
    }
    toast.show(message);
  }

  function addAfter(nodeId: string): void {
    const id = store.addSibling(nodeId);
    if (id) focusPanelTitle();
  }

  function addBefore(nodeId: string): void {
    const id = store.addSiblingBefore(nodeId);
    if (id) focusPanelTitle();
  }

  function addChild(nodeId: string): void {
    const id = store.addChild(nodeId);
    if (id) focusPanelTitle();
  }

  function focusAxisTitle(axisId: string): void {
    store.select(null, axisId);
    const input =
      panelEl!.querySelector<HTMLInputElement>('[data-field="axis-title"]') ??
      panelEl!.querySelector<HTMLInputElement>('.field .input');
    if (input) {
      input.focus();
      input.select();
    }
  }

  // 右键菜单与链接剪贴板
  contextMenus = createContextMenus({
    store,
    menu,
    toast,
    addAfter,
    addBefore,
    addChild,
    copyNodes: copyNodesAction,
    cutNodes: cutNodesAction,
    duplicateNodes: duplicateNodesAction,
    pasteAt: pasteAtAction,
    deleteNodes: deleteNodesWithConfirm,
    deleteAxis: deleteAxisWithConfirm,
    deletePage: deletePageWithConfirm,
    requestImportMedia: (nodeId, acceptKind) => {
      if (features.requestImportMedia) {
        features.requestImportMedia(nodeId, acceptKind);
      } else {
        showPendingFeature('导入媒体素材');
      }
    },
    renameAxis: (axisId) => (splitView ? splitView.getActiveCanvasView() : canvasView).rename.startAxisRename(axisId),
    renamePage: (pageId) => tabs.startRename(pageId),
    openSplitRight: (pageId) => {
      splitView?.openSplit(pageId, 'horizontal');
    },
    openSplitDown: (pageId) => {
      splitView?.openSplit(pageId, 'vertical');
    },
    openInNewWindow: (pageId) => {
      multiWindow.openPageWindow(pageId);
    },
    ...(isLanServerMode()
      ? {
          openInNewTabLan: (pageId: string) => {
            multiWindow.openPageInNewTabLan(pageId);
          },
        }
      : {}),
    saveNodeToKnowledge: (nodeId) => features.saveNodeToKnowledge?.(nodeId),
    createUnfiledCommentFromSelection: () => {
      unfiledWorkbench?.createCommentFromSelection();
    },
    findCommentContainingNode: (nodeId) => unfiledWorkbench?.findCommentContainingNode(nodeId) ?? null,
    removeNodesFromComment: (ids) => {
      unfiledWorkbench?.removeNodesFromComment(ids);
    },
  });

  // UI 统一动作钩子
  const hooks: UiActionHooks = {
    onDeleteNodes: deleteNodesWithConfirm,
    onDeleteAxis: deleteAxisWithConfirm,
    onDeletePage: deletePageWithConfirm,
    onFollowLink: (link, fromNodeId) =>
      followLink(store, dialog, toast, canvasView, link, fromNodeId, (id) =>
        unfiledWorkbench?.revealNode(id) ?? false
      ),
    onOpenMediaPreview: (assetId, nodeId) => {
      if (features.openMediaPreview) {
        features.openMediaPreview(assetId, nodeId);
      } else {
        showPendingFeature('媒体预览');
      }
    },
    onRequestImportMedia: (nodeId, acceptKind) => {
      if (features.requestImportMedia) {
        features.requestImportMedia(nodeId, acceptKind);
      } else {
        showPendingFeature('导入媒体素材');
      }
    },
    onRequestRelinkAssets: (assetId) => {
      if (features.relinkMissingAssets) {
        features.relinkMissingAssets(assetId);
      } else {
        showPendingFeature('重新关联缺失素材');
      }
    },
    onRequestEmbedPathAssets: (assetIds) => {
      if (features.embedPathAssetsFlow) {
        features.embedPathAssetsFlow(assetIds);
      } else {
        showPendingFeature('嵌入路径素材');
      }
    },
    onOpenNodeContextMenu: (ev, nodeId) => contextMenus.openNodeContextMenu(ev, nodeId),
    onOpenAxisContextMenu: (ev, axisId) => contextMenus.openAxisContextMenu(ev, axisId),
    onOpenPageTabContextMenu: (ev, pageId) => contextMenus.openPageTabContextMenu(ev, pageId),
    onOpenCanvasContextMenu: (ev) => contextMenus.openCanvasContextMenu(ev),
    onCopyNodes: copyNodesAction,
    onCutNodes: cutNodesAction,
    onDuplicateNodes: duplicateNodesAction,
    onPasteAt: pasteAtAction,
    onRenameAxis: (axisId) => canvasView.rename.startAxisRename(axisId),
    onRenamePage: (pageId) => tabs.startRename(pageId),
    getFileName,
  };

  // 初始化外壳、画布与属性面板
  tabs = createPageTabs(tabsEl, store, hooks);
  topbarStatus = createTopbarAndStatus({
    store,
    assets,
    getFileName,
    getDraftSavedHint,
    getAutoSaveEnabled,
    getHasAutoDraft,
    getShortcuts,
    getZoomPercent: () => Math.round(canvasView ? canvasView.zoom.get() * 100 : 100),
  });
  topbarPopovers = createTopbarPopovers({
    store,
    dialog,
    menu,
    toast,
    onGotoAxis: (axisId) => gotoAxis(store, canvasView, axisId),
  });
  panelResizer =
    workspaceEl && resizerEl && panelToggleBtn
      ? createPanelResizer(workspaceEl, resizerEl, panelToggleBtn, panelEl)
      : null;
  unfiledResizer =
    workspaceCenterEl && unfiledResizerEl && unfiledWorkbenchEl
      ? createUnfiledResizer(workspaceCenterEl, unfiledResizerEl, unfiledToggleBtn, unfiledWorkbenchEl)
      : null;
  searchModal = createSearchModal(store, (nodeId) => {
    if (
      !gotoNode(store, canvasView, nodeId, {
        revealFreeformNode: (id) => unfiledWorkbench?.revealNode(id) ?? false,
      })
    ) {
      store.select(nodeId);
    }
  });
  canvasView = createCanvasView({
    canvasEl,
    panelEl,
    store,
    assets,
    hooks,
    getPageId: () => (splitView ? splitView.getPrimaryPageId() : store.activePage().id),
    externalDnd: {
      onExternalDragOver: (clientX, clientY) => {
        if (!unfiledWorkbenchEl || !unfiledWorkbench || !workspaceCenterEl) return false;
        const collapsed = Boolean(unfiledResizer?.getState().collapsed);
        const rect = unfiledWorkbenchEl.getBoundingClientRect();
        const centerRect = workspaceCenterEl.getBoundingClientRect();
        const topEdge = collapsed ? centerRect.bottom - 28 : rect.top;
        const bottomEdge = collapsed ? centerRect.bottom + 8 : rect.bottom;
        const leftEdge = collapsed ? centerRect.left : rect.left;
        const rightEdge = collapsed ? centerRect.right : rect.right;
        const over =
          clientX >= leftEdge &&
          clientX <= rightEdge &&
          clientY >= topEdge &&
          clientY <= bottomEdge;
        unfiledWorkbench.setDropHover(over, clientX, clientY);
        return over;
      },
      onExternalDrop: (nodeIds, clientX, clientY) => {
        if (!unfiledWorkbench) return false;
        return unfiledWorkbench.acceptProjectDrop(nodeIds, clientX, clientY);
      },
      onExternalDragEnd: () => {
        unfiledWorkbench?.clearDropHighlight();
      },
    },
    onZoomChange: () => {
      topbarStatus.render(lastInfo);
    },
  });

  const externalDndBridge = {
    onExternalDragOver: (clientX: number, clientY: number) => {
      if (!unfiledWorkbenchEl || !unfiledWorkbench || !workspaceCenterEl) return false;
      const collapsed = Boolean(unfiledResizer?.getState().collapsed);
      const rect = unfiledWorkbenchEl.getBoundingClientRect();
      const centerRect = workspaceCenterEl.getBoundingClientRect();
      const topEdge = collapsed ? centerRect.bottom - 28 : rect.top;
      const bottomEdge = collapsed ? centerRect.bottom + 8 : rect.bottom;
      const leftEdge = collapsed ? centerRect.left : rect.left;
      const rightEdge = collapsed ? centerRect.right : rect.right;
      const over =
        clientX >= leftEdge &&
        clientX <= rightEdge &&
        clientY >= topEdge &&
        clientY <= bottomEdge;
      unfiledWorkbench.setDropHover(over, clientX, clientY);
      return over;
    },
    onExternalDrop: (nodeIds: readonly string[], clientX: number, clientY: number) => {
      if (!unfiledWorkbench) return false;
      return unfiledWorkbench.acceptProjectDrop(nodeIds, clientX, clientY);
    },
    onExternalDragEnd: () => {
      unfiledWorkbench?.clearDropHighlight();
    },
  };

  multiWindow = createMultiWindowManager({
    store,
    assets,
    toast,
    hooks,
    getConfiguredMaxWindows: () => features.getMultiWindowMaxCount?.() ?? 0,
    onUndo: doUndo,
    onRedo: doRedo,
    onDeleteSelected: () => deleteNodesWithConfirm(),
  });

  const syncSplitButtons = (): void => {
    const closeBtn = document.getElementById('btn-split-close') as HTMLButtonElement | null;
    if (closeBtn) {
      closeBtn.disabled = !splitView?.isSplit;
    }
  };

  splitView = splitStageEl
    ? createSplitViewManager({
        stageEl: splitStageEl,
        primaryCanvasEl: canvasEl,
        primaryCanvasView: canvasView,
        panelEl,
        store,
        assets,
        toast,
        hooks,
        externalDnd: externalDndBridge,
        getConfiguredMaxPanes: () => features.getSplitMaxPanes?.() ?? 0,
        onActiveZoomChange: () => {
          topbarStatus.render(lastInfo);
        },
        onOpenInNewWindow: (pageId) => {
          multiWindow.openPageWindow(pageId);
        },
        onSplitStateChange: syncSplitButtons,
      })
    : null;
  syncSplitButtons();
  function renderSidePanel(): void {
    if (!panelEl) return;
    if (unfiledWorkbench?.renderCommentPanel(panelEl)) return;
    if (features.renderKnowledgePanel && features.renderKnowledgePanel(panelEl)) return;
    panel.render();
  }

  unfiledWorkbench = unfiledWorkbenchEl
    ? createUnfiledWorkbench({
        workbenchEl: unfiledWorkbenchEl,
        canvasEl,
        store,
        assets,
        rename: canvasView.rename,
        resizer: unfiledResizer,
        hooks,
        menu,
        dialog,
        toast,
        onPanelRefresh: () => {
          renderSidePanel();
        },
        onCrossDropToCanvas: (nodeIds, clientX, clientY) => {
          if (nodeIds.length === 0) return false;
          const hit = document.elementFromPoint(clientX, clientY);
          const targetNodeEl = hit instanceof Element ? hit.closest<HTMLElement>('li.node[data-node-id]') : null;
          if (targetNodeEl && canvasEl.contains(targetNodeEl)) {
            const targetId = targetNodeEl.dataset.nodeId;
            if (targetId && !nodeIds.includes(targetId)) {
              const loc = store.locate(targetId);
              if (loc) {
                const containerId = loc.parentId || loc.axisId;
                if (containerId) {
                  return store.moveNodes(nodeIds, containerId, loc.index + 1);
                }
              }
            }
          }
          const axisEl = hit instanceof Element ? hit.closest<HTMLElement>('.axis[data-axis-id]') : null;
          const axisId = axisEl?.dataset.axisId || store.activePage().axes[0]?.id;
          if (!axisId) return false;
          const list = store.containerList(axisId);
          return store.moveNodes(nodeIds, axisId, list ? list.length : 0);
        },
      })
    : null;
  focusKeeper = createFocusKeeper(panelEl, canvasEl, store);
  panel = createPropertyPanel({
    panelEl,
    store,
    assets,
    hooks,
    onFieldEdited: () => {
      focusKeeper.syncTypingHint();
    },
  });

  // 导航事件总线
  const detachNavBus = attachNavigationBus(canvasEl, canvasView);

  // 核心渲染流水线
  function render(info?: StoreChangeInfo): void {
    const nextInfo = info ?? lastInfo;
    // 先提交进行中的就地改名；若产生新提交则本次旧渲染跳过
    const committedCanvas = splitView ? splitView.commitAllRenames() : canvasView.rename.commitActive();
    const committedTab = tabs.commitRename();
    const committedComment = unfiledWorkbench?.flushInlineRename?.() ?? false;
    if (committedCanvas || committedTab || committedComment) return;

    lastInfo = nextInfo;

    // 仅保存状态标记变更（markSaved / markUnsaved）：只需刷新顶栏与状态栏，绝不重建画布与自由画板 DOM（防自动保存中断拖拽）
    if (nextInfo.origin === 'io' && nextInfo.transient) {
      topbarStatus.render(nextInfo);
      return;
    }

    if (nextInfo.origin === 'panel' && nextInfo.nodeId && nextInfo.field !== 'color') {
      const patched = splitView ? splitView.patchAll(nextInfo.nodeId) : canvasView.patchNode(nextInfo.nodeId);
      const patchedUnfiled = unfiledWorkbench?.patchNode(nextInfo.nodeId) ?? false;
      multiWindow.patchAll(nextInfo.nodeId);
      if (!patched && !patchedUnfiled) {
        if (splitView) splitView.renderAll();
        else canvasView.renderFull();
        unfiledWorkbench?.render();
      }
      topbarStatus.render(nextInfo);
      focusKeeper.syncTypingHint();
      if (topbarPopovers.isOpen) {
        topbarPopovers.refreshFavorites();
      }
      return;
    }

    if (nextInfo.origin === 'select') {
      if (splitView) splitView.syncSelectionAll();
      else canvasView.syncSelectionClasses();
      multiWindow.syncSelectionAll();
      unfiledWorkbench?.syncSelectionClasses(true);
      topbarStatus.render(nextInfo);
      const snap = focusKeeper.capture();
      renderSidePanel();
      focusKeeper.restore(snap);
      focusKeeper.syncTypingHint();
      if (topbarPopovers.isOpen) {
        topbarPopovers.refreshFavorites();
      }
      return;
    }

    splitView?.syncOnActivePageChanged(store.activePage().id);
    if (splitView) splitView.renderAll();
    else canvasView.renderFull();
    multiWindow.renderAll();
    unfiledWorkbench?.render();
    tabs.render();
    topbarStatus.render(nextInfo);

    if (nextInfo.origin !== 'panel' || nextInfo.field === 'color') {
      const snap = focusKeeper.capture();
      renderSidePanel();
      focusKeeper.restore(snap);
    }

    focusKeeper.syncTypingHint();
    if (topbarPopovers.isOpen) {
      topbarPopovers.refreshFavorites();
    }
  }

  // 键盘与全局粘贴分流
  keyboardPaste = attachKeyboardAndPaste({
    canvasEl,
    store,
    canvasView,
    dialog,
    toast,
    menu,
    searchModal,
    getShortcuts,
    isOverlayOpen: () => Boolean(features.isOverlayOpen?.()),
    isPrintOpen,
    closePrint,
    printNow,
    onAction: {
      newProject: () => void newProject(),
      openProject: () => {
        if (features.openProject) void features.openProject();
        else showPendingFeature('打开项目');
      },
      saveProject: () => {
        if (features.saveProject) void features.saveProject();
        else showPendingFeature('保存项目');
      },
      saveProjectAs: () => {
        if (features.saveProjectAs) void features.saveProjectAs();
        else showPendingFeature('另存为');
      },
      openDrafts: () => {
        if (features.openDrafts) void features.openDrafts();
        else showPendingFeature('草稿列表');
      },
      openPrint: () => {
        if (features.openPrintPreview) void features.openPrintPreview();
        else showPendingFeature('打印视图');
      },
      openHelp: () => {
        if (features.openHelp) void features.openHelp();
        else showPendingFeature('帮助');
      },
      splitRight: () => {
        splitView?.openSplit(store.activePage().id, 'horizontal');
      },
      focusSelection: () => {
        focusSelection(store, canvasView, toast, (id) =>
          unfiledWorkbench?.revealNode(id) ?? false
        );
      },
      gotoFavoriteByIndex: (idx: number) => {
        const favIds = store.favoriteAxisIds();
        const targetId = favIds[idx];
        if (!targetId) {
          toast.show(
            favIds.length === 0
              ? '还没有收藏的时间轴，点击时间轴标题旁的 ☆ 即可收藏'
              : `当前共收藏 ${favIds.length} 条时间轴（未设置 Alt+${idx + 1}）`
          );
          return;
        }
        const found = store.findAxis(targetId);
        if (!found) return;
        topbarPopovers.close();
        gotoAxis(store, canvasView, targetId);
        toast.show(`已定位到收藏时间轴「${found.axis.title || '未命名时间轴'}」`);
      },
      undo: doUndo,
      redo: doRedo,
      copy: () => copyNodesAction(),
      cut: () => cutNodesAction(),
      duplicate: () => duplicateNodesAction(),
      addAfter,
      addChild,
      removeSelected: () => deleteNodesWithConfirm(),
      importMediaFiles: (nodeId, files) =>
        features.importMediaFiles ? features.importMediaFiles(nodeId, files) : undefined,
      hasMediaImporter: () => Boolean(features.importMediaFiles),
      getAssetBytes: (id) => assets.bytesOf(id),
      onPasteResult: adoptPastedAssets,
      onClearFreeformSelection: () => {
        if (!unfiledWorkbench) return false;
        const had = unfiledWorkbench.getSelectedCommentIds().length > 0;
        if (had) {
          unfiledWorkbench.clearSelectedComment();
          renderSidePanel();
        }
        return had;
      },
    },
  });

  // 顶栏按钮接线
  const handleSaveClick = (): void => {
    if (features.saveProject) void features.saveProject();
    else showPendingFeature('保存项目');
  };

  const unbinders: Array<() => void> = [
    bindClick('btn-new', () => void newProject()),
    bindClick('btn-open', () => {
      if (features.openProject) void features.openProject();
      else showPendingFeature('打开项目');
    }),
    bindClick('btn-save', handleSaveClick),
    bindClick('btn-file-save', handleSaveClick),
    bindClick('btn-save-as', () => {
      if (features.saveProjectAs) void features.saveProjectAs();
      else showPendingFeature('另存为');
    }),
    bindClick('btn-drafts', () => {
      if (features.openDrafts) void features.openDrafts();
      else showPendingFeature('草稿列表');
    }),
    bindClick('btn-markdown', () => {
      if (features.openMarkdown) void features.openMarkdown();
      else showPendingFeature('Markdown 导入/导出');
    }),
    bindClick('btn-undo', doUndo),
    bindClick('btn-redo', doRedo),
    bindClick('btn-search', () => searchModal.toggle()),
    bindClick('btn-vertical', () => {
      store.setView('vertical');
    }),
    bindClick('btn-horizontal', () => {
      store.setView('horizontal');
    }),
    bindClick('btn-fishbone', () => {
      store.setView('fishbone');
    }),
    bindClick('btn-zoom-out', () => {
      (splitView ? splitView.getActiveCanvasView() : canvasView).zoom.zoomOut();
    }),
    bindClick('btn-zoom-reset', () => {
      (splitView ? splitView.getActiveCanvasView() : canvasView).zoom.reset();
    }),
    bindClick('btn-zoom-in', () => {
      (splitView ? splitView.getActiveCanvasView() : canvasView).zoom.zoomIn();
    }),
    bindClick('btn-zoom-fit', () => {
      (splitView ? splitView.getActiveCanvasView() : canvasView).zoom.fit();
    }),
    bindClick('btn-split-right', () => {
      topbarPopovers.close();
      splitView?.openSplit(store.activePage().id, 'horizontal');
    }),
    bindClick('btn-split-down', () => {
      topbarPopovers.close();
      splitView?.openSplit(store.activePage().id, 'vertical');
    }),
    bindClick('btn-split-close', () => {
      topbarPopovers.close();
      splitView?.closeAllSplits();
    }),
    bindClick('btn-open-new-window', () => {
      topbarPopovers.close();
      multiWindow.openPageWindow(store.activePage().id);
    }),
    bindClick('btn-help', () => {
      if (features.openHelp) void features.openHelp();
      else showPendingFeature('帮助');
    }),
    bindClick('btn-settings', () => {
      if (features.openSettings) void features.openSettings();
      else showPendingFeature('设置');
    }),
    bindClick('btn-print', () => {
      if (features.openPrintPreview) void features.openPrintPreview();
      else showPendingFeature('打印视图');
    }),
  ];

  // 连接线样式下拉与视图弹层按钮
  const selConnector = document.getElementById('sel-connector') as HTMLSelectElement | null;
  if (selConnector) {
    const onConnectorChange = (): void => {
      store.setConnector(connectorStyle(selConnector.value));
    };
    selConnector.addEventListener('change', onConnectorChange);
    unbinders.push(() => selConnector.removeEventListener('change', onConnectorChange));
  }

  document.querySelectorAll<HTMLButtonElement>('[data-connector-opt]').forEach((btn) => {
    const onConnectorOptClick = (): void => {
      const opt = btn.dataset.connectorOpt;
      if (opt) {
        store.setConnector(connectorStyle(opt));
      }
    };
    btn.addEventListener('click', onConnectorOptClick);
    unbinders.push(() => btn.removeEventListener('click', onConnectorOptClick));
  });

  // 面板单行输入框按回车：失焦以便继续用单键新增节点
  const onPanelKeyDown = (ev: KeyboardEvent): void => {
    if (
      ev.key !== 'Enter' ||
      ev.isComposing ||
      ev.defaultPrevented ||
      !(ev.target instanceof HTMLInputElement)
    ) {
      return;
    }
    ev.preventDefault();
    ev.target.blur();
  };
  panelEl.addEventListener('keydown', onPanelKeyDown);

  // 未保存离开页面提醒
  const onBeforeUnload = (ev: BeforeUnloadEvent): void => {
    features.onBeforeUnloadFlush?.();
    if (!store.isDirty()) return;
    ev.preventDefault();
    ev.returnValue = '';
  };
  window.addEventListener('beforeunload', onBeforeUnload);

  // 订阅 store 并做首次渲染
  const unsubscribeStore = store.subscribe((info) => {
    if (!info.transient && activeDeleteUndoRev !== null && store.rev !== activeDeleteUndoRev) {
      activeDeleteUndoRev = null;
      toast.hide();
    }
    render(info);
  });
  topbarStatus.syncShortcutTitles();
  render(lastInfo);

  const actions: AppActions = {
    refresh: () => {
      const canUndo = store.canUndo();
      const canRedo = store.canRedo();
      render({
        ...lastInfo,
        origin: 'io',
        transient: false,
        nodeId: null,
        field: null,
        canUndo,
        canRedo,
        dirty: store.isDirty(),
        undoLabel: canUndo ? lastInfo.undoLabel : '',
        redoLabel: canRedo ? lastInfo.redoLabel : '',
      });
    },
    undo: doUndo,
    redo: doRedo,
    newProject,
    open: () => {
      if (features.openProject) void features.openProject();
      else showPendingFeature('打开项目');
    },
    save: () => {
      if (features.saveProject) void features.saveProject();
      else showPendingFeature('保存项目');
    },
    saveAs: () => {
      if (features.saveProjectAs) void features.saveProjectAs();
      else showPendingFeature('另存为');
    },
    openDrafts: () => {
      if (features.openDrafts) void features.openDrafts();
      else showPendingFeature('草稿列表');
    },
    openMarkdown: () => {
      if (features.openMarkdown) void features.openMarkdown();
      else showPendingFeature('Markdown 导入/导出');
    },
    openPrint: () => {
      if (features.openPrintPreview) void features.openPrintPreview();
      else showPendingFeature('打印视图');
    },
    openSettings: () => {
      if (features.openSettings) void features.openSettings();
      else showPendingFeature('设置');
    },
    openHelp: () => {
      if (features.openHelp) void features.openHelp();
      else showPendingFeature('帮助');
    },
    addAfter,
    addBefore,
    addChild,
    remove: deleteNodesWithConfirm,
    deleteAxis: deleteAxisWithConfirm,
    deletePage: deletePageWithConfirm,
    moveSelected: (delta) => keyboardPaste.moveSelectedByKeyboard(delta),
    navigate: (key) => keyboardPaste.navigateCanvas(key),
    copy: copyNodesAction,
    cut: cutNodesAction,
    duplicate: duplicateNodesAction,
    paste: pasteAtAction,
    copyNodeLink: (nodeId) => contextMenus.copyNodeLink(nodeId),
    pasteNodeLink: (nodeId) => contextMenus.pasteNodeLink(nodeId),
    get linkClipboard(): LinkRef | null {
      return contextMenus.linkClipboard;
    },
    gotoNode: (nodeId, opts) =>
      gotoNode(store, canvasView, nodeId, {
        ...opts,
        revealFreeformNode: (id) => unfiledWorkbench?.revealNode(id) ?? false,
      }),
    gotoAxis: (axisId) => gotoAxis(store, canvasView, axisId),
    focusSelection: () => focusSelection(store, canvasView, toast),
    followLink: (link, fromNodeId) =>
      followLink(store, dialog, toast, canvasView, link, fromNodeId),
    focusAxisTitle,
    confirmDiscard,
  };

  function registerFeatures(partial: Partial<AppFeatures>): void {
    Object.assign(features, partial);
    topbarStatus.syncShortcutTitles();
    topbarStatus.render(lastInfo);
  }

  function destroy(): void {
    unsubscribeStore();
    window.removeEventListener('beforeunload', onBeforeUnload);
    panelEl!.removeEventListener('keydown', onPanelKeyDown);
    for (const off of unbinders) off();
    topbarPopovers.destroy();
    panelResizer?.destroy();
    unfiledWorkbench?.destroy();
    unfiledResizer?.destroy();
    tabs.destroy?.();
    topbarStatus.destroy?.();
    keyboardPaste.destroy();
    detachNavBus();
    focusKeeper.destroy();
    splitView?.destroy();
    multiWindow.destroy();
    canvasView.destroy();
    searchModal.close();
    menu.close();
    dialog.closeAll();
    toast.hide();
    assets.clear();
  }

  return {
    store,
    assets,
    toast,
    dialog,
    menu,
    tabs,
    topbarStatus,
    topbarPopovers,
    panelResizer,
    unfiledResizer,
    unfiledWorkbench,
    searchModal,
    canvasView,
    splitView,
    multiWindow,
    focusKeeper,
    panel,
    actions,
    registerFeatures,
    destroy,
  };
}
