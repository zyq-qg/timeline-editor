import {
  applyParsedOutlineToStore,
  bus,
  classifyPasteText,
  extractClipboardData,
  GLOBAL_UNFILED_ID,
  hasOwn,
  matchShortcutAction,
  mediaKindOfFile,
  type ClipboardData,
  type FreeformPos,
  type PasteResult,
  type ShortcutBindings,
  type TimelineStore,
} from '../../core/index.ts';
import type { CanvasViewApi } from '../canvas/index.ts';
import { isEditableTarget, isInteractiveControl } from '../dom.ts';
import type { SearchModalApi } from '../shell/index.ts';
import type { ContextMenuApi, DialogApi, ToastApi } from '../types.ts';

export interface KeyboardPasteDeps {
  canvasEl: HTMLElement;
  store: TimelineStore;
  canvasView: CanvasViewApi;
  dialog: DialogApi;
  toast: ToastApi;
  menu: ContextMenuApi;
  searchModal: SearchModalApi;
  getShortcuts(): ShortcutBindings;
  isOverlayOpen(): boolean;
  isPrintOpen(): boolean;
  closePrint(): void;
  printNow(): void;
  onAction: {
    newProject(): void;
    openProject(): void;
    saveProject(): void;
    saveProjectAs(): void;
    openDrafts(): void;
    openPrint(): void;
    openHelp(): void;
    splitRight?(): void;
    focusSelection(): void;
    gotoFavoriteByIndex(index: number): void;
    undo(): void;
    redo(): void;
    copy(): void;
    cut(): void;
    duplicate(): void;
    addAfter(nodeId: string): void;
    addChild(nodeId: string): void;
    removeSelected(): void;
    importMediaFiles(nodeId: string, files: File[]): Promise<string | void> | string | void;
    hasMediaImporter(): boolean;
    getAssetBytes?(id: string): Uint8Array | null;
    onPasteResult?(result: PasteResult): void;
    onClearFreeformSelection?(): boolean;
  };
}

export interface KeyboardPasteApi {
  moveSelectedByKeyboard(delta: -1 | 1): boolean;
  navigateCanvas(key: 'ArrowUp' | 'ArrowDown' | 'Home' | 'End'): boolean;
  handlePasteEvent(ev: ClipboardEvent): Promise<boolean>;
  destroy(): void;
}

const NAV_KEY_BY_ACTION: Readonly<
  Partial<Record<string, 'ArrowUp' | 'ArrowDown' | 'Home' | 'End'>>
> = {
  'canvas.prev': 'ArrowUp',
  'canvas.next': 'ArrowDown',
  'canvas.first': 'Home',
  'canvas.last': 'End',
};

/** 焦点落在 BUTTON / A 上时让位的画布命令 */
const INTERACTIVE_BLOCKED_ACTIONS = new Set([
  'node.addAfter',
  'node.addChild',
  'node.delete',
  'node.moveUp',
  'node.moveDown',
]);

/**
 * Alt 状态同步、全局快捷键分发、画布树方向导航、Alt+方向键同级排序、
 * 以及捕获阶段五级分流 paste 事件。
 */
export function attachKeyboardAndPaste(deps: KeyboardPasteDeps): KeyboardPasteApi {
  const { canvasEl, store, canvasView, dialog, toast, menu, searchModal } = deps;

  function setAlt(on: boolean): void {
    const active = Boolean(on);
    if (document.body.classList.contains('is-alt') === active) return;
    document.body.classList.toggle('is-alt', active);
  }

  function canvasHasFocus(): boolean {
    const active = document.activeElement;
    if (!active || active === document.body) return true;
    return canvasEl.contains(active);
  }

  function moveSelectedByKeyboard(delta: -1 | 1): boolean {
    const ids = store.selectedIds();
    if (ids.length === 0) return false;

    const tops = store.topmost(ids);
    const firstId = tops[0];
    if (!firstId) return false;
    const loc = store.locate(firstId);
    if (!loc) return false;

    const sameContainer = tops.every((id) => {
      const l = store.locate(id);
      return Boolean(l && l.list === loc.list);
    });
    if (!sameContainer) {
      toast.show('选中的节点不在同一个位置，没法整批上下移', { kind: 'warn' });
      return false;
    }

    const indices = tops.map((id) => store.locate(id)!.index);
    const from = Math.min(...indices);
    const to = Math.max(...indices);

    if (delta < 0 && from === 0) {
      toast.show('已经在最前面了');
      return false;
    }
    if (delta > 0 && to === loc.list.length - 1) {
      toast.show('已经在最后面了');
      return false;
    }

    const containerId = loc.globalUnfiled
      ? GLOBAL_UNFILED_ID
      : loc.parentId ?? loc.axisId ?? store.unfiledId(loc.pageId);
    if (!containerId) return false;

    let dropPos: FreeformPos | undefined;
    if (containerId === GLOBAL_UNFILED_ID) {
      const gPos = store.project.globalUnfiledPos;
      if (gPos && hasOwn(gPos, firstId)) dropPos = gPos[firstId];
    } else if (!loc.parentId && !loc.axisId) {
      const pPos = store.findPage(loc.pageId)?.unfiledPos;
      if (pPos && hasOwn(pPos, firstId)) dropPos = pPos[firstId];
    }

    // 往后移传 to + 2，经 moveNodes 剔除插入点前被移动项后正好落在 to + 1
    const index = delta < 0 ? from - 1 : to + 2;
    const moved = store.moveNodes(tops, containerId, index, dropPos);
    if (moved && store.selection.nodeId) {
      bus.emit('focus-node', { nodeId: store.selection.nodeId });
    }
    return moved;
  }

  function visibleCanvasOrder(): string[] {
    const page = store.activePage();
    const out: string[] = [];
    const stack: string[] = [];
    for (const axis of page.axes) {
      for (let i = axis.nodes.length - 1; i >= 0; i--) {
        stack.push(axis.nodes[i]!);
      }
      while (stack.length > 0) {
        const id = stack.pop()!;
        const node = store.findNode(id);
        if (!node) continue;
        out.push(id);
        if (!store.isCollapsed(id) && node.children.length > 0) {
          for (let i = node.children.length - 1; i >= 0; i--) {
            stack.push(node.children[i]!);
          }
        }
      }
    }
    return out;
  }

  function navigateCanvas(key: 'ArrowUp' | 'ArrowDown' | 'Home' | 'End'): boolean {
    const order = visibleCanvasOrder();
    if (order.length === 0) return false;

    const current = store.selection.nodeId;
    const at = current ? order.indexOf(current) : -1;

    let next: string | undefined;
    if (key === 'Home') {
      next = order[0];
    } else if (key === 'End') {
      next = order[order.length - 1];
    } else if (at < 0) {
      next = order[0];
    } else {
      const step = key === 'ArrowUp' ? -1 : 1;
      const to = at + step;
      if (to < 0 || to >= order.length) {
        toast.show(step < 0 ? '已经是第一个节点' : '已经是最后一个节点');
        return false;
      }
      next = order[to];
    }

    if (!next) return false;
    store.select(next);
    canvasView.focusSelectedCard();
    canvasView.scrollToNode(next);
    return true;
  }

  function onAltKeyDownCapture(ev: KeyboardEvent): void {
    if (ev.key === 'Alt') {
      setAlt(true);
      ev.preventDefault();
    } else if (!ev.altKey) {
      setAlt(false);
    }
  }

  function onAltKeyUpCapture(ev: KeyboardEvent): void {
    if (ev.key !== 'Alt') return;
    setAlt(false);
    ev.preventDefault();
  }

  function onWindowBlur(): void {
    setAlt(false);
  }

  function onPointerAltSync(ev: Event): void {
    if ('altKey' in ev) {
      setAlt(Boolean((ev as MouseEvent).altKey));
    }
  }

  function onKeyDown(ev: KeyboardEvent): void {
    if (ev.defaultPrevented) return;
    if (dialog.openCount > 0 || searchModal.isOpen || menu.isOpen || deps.isOverlayOpen()) {
      return;
    }

    const action = matchShortcutAction(ev, deps.getShortcuts());

    // 打印预览覆盖层单独接管 Esc 与打印快捷键
    if (deps.isPrintOpen()) {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        deps.closePrint();
      } else if (action === 'print.open') {
        ev.preventDefault();
        deps.printNow();
      }
      return;
    }

    if (!action) {
      if (ev.altKey && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey) {
        const keyMatch = /^[1-9]$/.exec(ev.key);
        const codeMatch = /^(?:Digit|Numpad)([1-9])$/.exec(ev.code);
        const digitStr = keyMatch?.[0] ?? codeMatch?.[1];
        if (digitStr) {
          ev.preventDefault();
          deps.onAction.gotoFavoriteByIndex(Number(digitStr) - 1);
          return;
        }
      }
      return;
    }

    // 1) 全局非编辑命令：输入框内同样生效
    if (action === 'project.save') { ev.preventDefault(); deps.onAction.saveProject(); return; }
    if (action === 'project.saveAs') { ev.preventDefault(); deps.onAction.saveProjectAs(); return; }
    if (action === 'project.open') { ev.preventDefault(); deps.onAction.openProject(); return; }
    if (action === 'drafts.open') { ev.preventDefault(); deps.onAction.openDrafts(); return; }
    if (action === 'print.open') { ev.preventDefault(); deps.onAction.openPrint(); return; }
    if (action === 'project.new') { ev.preventDefault(); deps.onAction.newProject(); return; }
    if (action === 'search.open') { ev.preventDefault(); searchModal.toggle(); return; }
    if (action === 'canvas.focus') { ev.preventDefault(); deps.onAction.focusSelection(); return; }
    if (action === 'view.splitRight') { ev.preventDefault(); deps.onAction.splitRight?.(); return; }
    if (action === 'help.open') { ev.preventDefault(); deps.onAction.openHelp(); return; }
    if (action === 'zoom.in') { ev.preventDefault(); canvasView.zoom.zoomIn(); return; }
    if (action === 'zoom.out') { ev.preventDefault(); canvasView.zoom.zoomOut(); return; }
    if (action === 'zoom.reset') { ev.preventDefault(); canvasView.zoom.reset(); return; }

    // 2) 输入框内阻断全部画布单键命令，且对 undo/redo/selectAll/copy/cut 让位给原生输入框编辑
    if (isEditableTarget(ev.target)) {
      return;
    }

    if (action === 'edit.undo') { ev.preventDefault(); deps.onAction.undo(); return; }
    if (action === 'edit.redo') { ev.preventDefault(); deps.onAction.redo(); return; }
    if (action === 'edit.selectAll') { ev.preventDefault(); store.selectAll(); return; }
    if (action === 'edit.copy') { ev.preventDefault(); deps.onAction.copy(); return; }
    if (action === 'edit.cut') { ev.preventDefault(); deps.onAction.cut(); return; }
    if (action === 'edit.duplicate') { ev.preventDefault(); deps.onAction.duplicate(); return; }
    // 注意：绝不在 keydown 里拦截 Ctrl+V，交由 capture 阶段的 paste 事件统一处理

    const nodeId = store.selection.nodeId;
    if (action === 'selection.clear') {
      if (nodeId || store.selection.axisId) {
        store.select(null);
      }
      deps.onAction.onClearFreeformSelection?.();
      return;
    }

    if (action === 'node.moveUp' || action === 'node.moveDown') {
      if (isInteractiveControl(ev.target)) return;
      ev.preventDefault();
      if (nodeId && store.findNode(nodeId)) {
        moveSelectedByKeyboard(action === 'node.moveUp' ? -1 : 1);
      }
      return;
    }

    const navKey = NAV_KEY_BY_ACTION[action];
    if (navKey && canvasHasFocus()) {
      ev.preventDefault();
      navigateCanvas(navKey);
      return;
    }

    if (!nodeId || !store.findNode(nodeId)) return;

    // 3) 焦点在按钮或链接控件上时，阻断 Enter / Tab / Delete 单键画布命令
    if (INTERACTIVE_BLOCKED_ACTIONS.has(action) && isInteractiveControl(ev.target)) {
      return;
    }

    if (action === 'node.addAfter') {
      ev.preventDefault();
      deps.onAction.addAfter(nodeId);
    } else if (action === 'node.addChild') {
      ev.preventDefault();
      deps.onAction.addChild(nodeId);
    } else if (action === 'node.delete') {
      ev.preventDefault();
      deps.onAction.removeSelected();
    }
  }

  function resolveNodesClipboard(ids: readonly string[]): ClipboardData | null {
    const valid = store.topmost(ids.filter((id) => Boolean(store.findNode(id))));
    if (valid.length > 0) {
      const extracted = extractClipboardData(store.project, valid, {
        getAssetBytes: deps.onAction.getAssetBytes,
      });
      if (extracted) return extracted;
    }
    return store.clipboard;
  }

  function applyTextPasteToNode(
    targetId: string,
    classified: Exclude<ReturnType<typeof classifyPasteText>, { kind: 'none' }>
  ): string {
    const node = store.findNode(targetId);
    if (!node) return '';

    if (classified.kind === 'nodes') {
      const clipData = resolveNodesClipboard(classified.ids);
      if (!clipData) return '剪贴板里没有可粘贴的节点';
      const before = node.children.length;
      const result = store.paste({ nodeId: targetId, asChild: true }, clipData);
      if (!result) return '没有可以粘贴的位置';
      deps.onAction.onPasteResult?.(result);
      const after = store.findNode(targetId)?.children.length ?? before;
      if (after <= before) return '没有粘进来';
      return `已粘贴 ${after - before} 个节点作为子节点`;
    }

    if (classified.kind === 'url') {
      store.addLink(targetId, { type: 'web', target: classified.url, label: '' });
      return '已添加网页链接';
    }

    if (classified.kind === 'path') {
      store.addLink(targetId, { type: 'file', target: classified.path, label: '' });
      return '已添加本地文件链接';
    }

    if (classified.kind === 'outline') {
      const result = applyParsedOutlineToStore(store, targetId, classified.rows);
      return `已按大纲新建 ${result.count} 个节点`;
    }

    // 普通文字：追加到原正文末尾，换行拼接不覆盖
    const existing = node.body ? `${node.body.replace(/\s*$/, '')}\n` : '';
    store.setField(targetId, 'body', existing + classified.text, 'action');
    return '文字已放进正文';
  }

  async function handlePasteEvent(ev: ClipboardEvent): Promise<boolean> {
    if (dialog.openCount > 0 || searchModal.isOpen || deps.isOverlayOpen() || deps.isPrintOpen()) {
      return false;
    }
    if (isEditableTarget(ev.target)) return false;

    const dt = ev.clipboardData;
    if (!dt) return false;

    const selectedId = store.selection.nodeId;
    const onCanvas = Boolean(selectedId && store.findNode(selectedId));

    // 第 1 级：clipboardData.files 含媒体文件 -> 委托给媒体导入钩子
    const mediaFiles = Array.from(dt.files ?? []).filter((f) => mediaKindOfFile(f) !== 'other');
    if (mediaFiles.length > 0) {
      ev.preventDefault();
      if (!deps.onAction.hasMediaImporter()) {
        toast.show('媒体文件导入功能将在后续阶段启用', { kind: 'warn' });
        return true;
      }
      if (!onCanvas) {
        const newId = store.addUnfiled(store.activePage().id);
        if (!newId) return false;
        const msg = await deps.onAction.importMediaFiles(newId, mediaFiles);
        toast.show(
          msg
            ? `${msg}（已放入「自由画板」，拖到时间轴上即可归类）`
            : '已在自由画板新建节点',
          { kind: 'warn' }
        );
        return true;
      }
      const msg = await deps.onAction.importMediaFiles(selectedId!, mediaFiles);
      toast.show(msg || '已粘贴');
      return true;
    }

    // 第 2~5 级：nodes / url / path / outline / text
    let plain = '';
    try {
      plain = dt.getData('text/plain') || '';
    } catch {
      plain = '';
    }
    const classified = classifyPasteText(plain);
    if (classified.kind === 'none') return false;

    ev.preventDefault();

    if (classified.kind === 'nodes') {
      const clipData = resolveNodesClipboard(classified.ids);
      if (!clipData) {
        toast.show('剪贴板里没有可粘贴的节点');
        return true;
      }
      if (!onCanvas) {
        const pageId = store.activePage().id;
        const result = store.paste({ containerId: store.unfiledId(pageId) }, clipData);
        if (!result) {
          toast.show('没有可以粘贴的位置', { kind: 'warn' });
          return true;
        }
        deps.onAction.onPasteResult?.(result);
        toast.show(`已粘贴 ${result.roots.length} 个节点到自由画板`, { kind: 'warn' });
        return true;
      }
    }

    if (!onCanvas) {
      if (classified.kind === 'outline') {
        const result = applyParsedOutlineToStore(store, null, classified.rows);
        toast.show(
          result.count > 0
            ? `已按大纲新建 ${result.count} 个节点（已放入「自由画板」，拖到时间轴上即可归类）`
            : '已在自由画板新建节点',
          { kind: 'warn' }
        );
        return true;
      }
      const pageId = store.activePage().id;
      const newId = store.addUnfiled(pageId);
      if (!newId) return false;
      const message = applyTextPasteToNode(newId, classified);
      toast.show(
        message
          ? `${message}（已放入「自由画板」，拖到时间轴上即可归类）`
          : '已在自由画板新建节点',
        { kind: 'warn' }
      );
      return true;
    }

    const message = applyTextPasteToNode(selectedId!, classified);
    toast.show(message || '没有可粘贴的内容', { kind: message ? 'info' : 'warn' });
    return true;
  }

  function onPasteCapture(ev: ClipboardEvent): void {
    void handlePasteEvent(ev);
  }

  document.addEventListener('keydown', onAltKeyDownCapture, true);
  document.addEventListener('keyup', onAltKeyUpCapture, true);
  window.addEventListener('blur', onWindowBlur);
  document.addEventListener('mousemove', onPointerAltSync, true);
  document.addEventListener('mousedown', onPointerAltSync, true);
  document.addEventListener('wheel', onPointerAltSync, true);
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('paste', onPasteCapture, true);

  function destroy(): void {
    document.removeEventListener('keydown', onAltKeyDownCapture, true);
    document.removeEventListener('keyup', onAltKeyUpCapture, true);
    window.removeEventListener('blur', onWindowBlur);
    document.removeEventListener('mousemove', onPointerAltSync, true);
    document.removeEventListener('mousedown', onPointerAltSync, true);
    document.removeEventListener('wheel', onPointerAltSync, true);
    document.removeEventListener('keydown', onKeyDown);
    document.removeEventListener('paste', onPasteCapture, true);
    setAlt(false);
  }

  return {
    moveSelectedByKeyboard,
    navigateCanvas,
    handlePasteEvent,
    destroy,
  };
}
