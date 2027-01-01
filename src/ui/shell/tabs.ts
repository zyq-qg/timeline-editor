import type { TimelineStore } from '../../core/index.ts';
import { clear, h } from '../dom.ts';
import type { UiActionHooks } from '../types.ts';

const isImeComposing = (ev: KeyboardEvent): boolean => ev.isComposing || ev.keyCode === 229;

export interface PageTabsApi {
  render(): void;
  startRename(pageId: string): void;
  commitRename(): boolean;
  destroy?(): void;
}

/**
 * 页面标签栏：渲染所有页面标签与末尾新建按钮，支持点击切页、
 * 右键菜单、激活页关闭按钮以及就地双击/编程改名。
 */
export function createPageTabs(
  tabsEl: HTMLElement,
  store: TimelineStore,
  hooks: Pick<UiActionHooks, 'onDeletePage' | 'onOpenPageTabContextMenu'>
): PageTabsApi {
  const labelByPageId = new Map<string, HTMLButtonElement>();
  let activeRename: ((save: boolean) => boolean) | null = null;
  let lastActivePageId: string | null = null;
  let draggingPageId: string | null = null;
  let dropTarget: { el: HTMLElement; pageId: string; zone: 'before' | 'after' } | null = null;
  let scrollFrame = 0;
  let scrollDeltaX = 0;

  const TAB_SCROLL_ZONE = 36;
  const TAB_SCROLL_MAX = 14;

  function stopTabAutoScroll(): void {
    if (scrollFrame) {
      cancelAnimationFrame(scrollFrame);
      scrollFrame = 0;
    }
    scrollDeltaX = 0;
  }

  function tickTabScroll(): void {
    scrollFrame = 0;
    if (!draggingPageId || !scrollDeltaX) return;
    tabsEl.scrollLeft += scrollDeltaX;
    scrollFrame = requestAnimationFrame(tickTabScroll);
  }

  function updateTabAutoScroll(clientX: number): void {
    if (tabsEl.scrollWidth <= tabsEl.clientWidth) {
      stopTabAutoScroll();
      return;
    }
    const rect = tabsEl.getBoundingClientRect();
    let dx = 0;
    if (clientX - rect.left < TAB_SCROLL_ZONE) {
      const ratio = 1 - Math.max(0, clientX - rect.left) / TAB_SCROLL_ZONE;
      dx = -Math.round(ratio * TAB_SCROLL_MAX);
    } else if (rect.right - clientX < TAB_SCROLL_ZONE) {
      const ratio = 1 - Math.max(0, rect.right - clientX) / TAB_SCROLL_ZONE;
      dx = Math.round(ratio * TAB_SCROLL_MAX);
    }
    scrollDeltaX = dx;
    if (dx && !scrollFrame) {
      scrollFrame = requestAnimationFrame(tickTabScroll);
    } else if (!dx) {
      stopTabAutoScroll();
    }
  }

  function clearDropTarget(): void {
    if (!dropTarget) return;
    dropTarget.el.classList.remove('tab-drop-before', 'tab-drop-after');
    dropTarget = null;
  }

  function clearDragState(): void {
    clearDropTarget();
    stopTabAutoScroll();
    if (draggingPageId) {
      const els = tabsEl.querySelectorAll<HTMLElement>('.tab.is-dragging');
      for (let i = 0; i < els.length; i++) {
        els[i]!.classList.remove('is-dragging');
      }
      draggingPageId = null;
    }
  }

  function onDragOver(ev: DragEvent): void {
    if (!draggingPageId) return;
    updateTabAutoScroll(ev.clientX);
    const target = ev.target instanceof Element ? ev.target : null;
    const tabEl = target?.closest<HTMLElement>('.tab[data-page-id]');
    const targetPageId = tabEl?.dataset.pageId;
    if (!tabEl || !targetPageId || targetPageId === draggingPageId) {
      clearDropTarget();
      return;
    }
    ev.preventDefault();
    if (ev.dataTransfer) {
      ev.dataTransfer.dropEffect = 'move';
    }
    const rect = tabEl.getBoundingClientRect();
    const zone: 'before' | 'after' = ev.clientX < rect.left + rect.width / 2 ? 'before' : 'after';
    if (dropTarget && dropTarget.el === tabEl && dropTarget.zone === zone) return;
    clearDropTarget();
    tabEl.classList.add(zone === 'before' ? 'tab-drop-before' : 'tab-drop-after');
    dropTarget = { el: tabEl, pageId: targetPageId, zone };
  }

  function onDrop(ev: DragEvent): void {
    if (!draggingPageId) return;
    ev.preventDefault();
    const dragId = draggingPageId;
    const target = ev.target instanceof Element ? ev.target : null;
    const tabEl = target?.closest<HTMLElement>('.tab[data-page-id]');
    const targetPageId = dropTarget?.pageId ?? tabEl?.dataset.pageId ?? null;
    let zone: 'before' | 'after' = dropTarget?.zone ?? 'before';
    if (!dropTarget && tabEl) {
      const rect = tabEl.getBoundingClientRect();
      zone = ev.clientX < rect.left + rect.width / 2 ? 'before' : 'after';
    }
    clearDragState();
    if (!targetPageId || targetPageId === dragId) return;
    const pages = store.project.pages;
    const fromIdx = pages.findIndex((p) => p.id === dragId);
    const targetIdx = pages.findIndex((p) => p.id === targetPageId);
    if (fromIdx < 0 || targetIdx < 0) return;
    const toIdx =
      zone === 'before'
        ? fromIdx < targetIdx
          ? targetIdx - 1
          : targetIdx
        : fromIdx < targetIdx
          ? targetIdx
          : targetIdx + 1;
    store.movePage(dragId, toIdx);
  }

  function onDragLeave(ev: DragEvent): void {
    const related = ev.relatedTarget instanceof Node ? ev.relatedTarget : null;
    if (!related || !tabsEl.contains(related)) {
      clearDropTarget();
      stopTabAutoScroll();
    }
  }

  function onDragEnd(): void {
    clearDragState();
  }

  function onWheel(ev: WheelEvent): void {
    if (tabsEl.scrollWidth <= tabsEl.clientWidth) return;
    const raw = Math.abs(ev.deltaX) > Math.abs(ev.deltaY) ? ev.deltaX : ev.deltaY;
    if (!raw) return;
    const unit = ev.deltaMode === 1 ? 20 : ev.deltaMode === 2 ? tabsEl.clientWidth : 1;
    ev.preventDefault();
    tabsEl.scrollLeft += raw * unit;
  }

  tabsEl.addEventListener('wheel', onWheel, { passive: false });
  tabsEl.addEventListener('dragover', onDragOver);
  tabsEl.addEventListener('drop', onDrop);
  tabsEl.addEventListener('dragleave', onDragLeave);
  tabsEl.addEventListener('dragend', onDragEnd);

  function beginRename(pageId: string, labelEl: HTMLButtonElement): void {
    const page = store.findPage(pageId);
    if (!page || !labelEl.parentNode) return;
    if (activeRename) {
      activeRename(true);
    }

    const originalTitle = page.title;
    const input = h('input', {
      class: 'rename-input tab-rename',
      type: 'text',
      value: originalTitle,
      placeholder: '页面名称',
    });
    let done = false;

    const finish = (save: boolean): boolean => {
      if (done) return false;
      done = true;
      if (activeRename === finish) {
        activeRename = null;
      }

      const value = input.value.trim();
      let changed = false;
      if (save && value && value !== originalTitle && store.findPage(pageId)) {
        changed = store.setPageTitle(pageId, value, 'action');
      }

      // setPageTitle 会触发重绘；未改动时手动换回原标签按钮
      if (input.parentNode) {
        const ownerTab = input.closest<HTMLElement>('.tab');
        if (ownerTab) ownerTab.draggable = true;
        const fresh = store.findPage(pageId);
        labelEl.textContent = fresh?.title || '未命名页面';
        input.parentNode.replaceChild(labelEl, input);
      }
      return changed;
    };

    input.addEventListener('keydown', (ev: KeyboardEvent) => {
      if (isImeComposing(ev)) return;
      if (ev.key === 'Enter') {
        ev.preventDefault();
        finish(true);
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        finish(false);
      }
      ev.stopPropagation();
    });
    input.addEventListener('blur', () => {
      finish(true);
    });
    input.addEventListener('contextmenu', (ev: MouseEvent) => {
      ev.stopPropagation();
    });

    activeRename = finish;
    const ownerTab = labelEl.closest<HTMLElement>('.tab');
    if (ownerTab) ownerTab.draggable = false;
    labelEl.parentNode.replaceChild(input, labelEl);
    input.focus();
    input.select();
  }

  function render(): void {
    const prevScrollLeft = tabsEl.scrollLeft;
    clearDragState();
    clear(tabsEl);
    labelByPageId.clear();
    activeRename = null;

    const project = store.project;
    const activePageId = store.viewState.activePage;
    const showClose = project.pages.length > 1;
    let activeTabEl: HTMLElement | null = null;

    for (const page of project.pages) {
      const isActive = page.id === activePageId;
      const pageId = page.id;
      const label = h(
        'button',
        {
          class: 'tab-label',
          type: 'button',
          title: `${page.title}（双击改名，右键更多操作）`,
          onclick: () => {
            store.setActivePage(pageId);
          },
          ondblclick: (ev: MouseEvent) => {
            ev.preventDefault();
            ev.stopPropagation();
            beginRename(pageId, label);
          },
        },
        page.title || '未命名页面'
      );

      labelByPageId.set(pageId, label);

      const tab = h(
        'div',
        {
          class: `tab${isActive ? ' is-active' : ''}`,
          dataset: { pageId },
          draggable: true,
          ondragstart: (ev: DragEvent) => {
            const target = ev.target instanceof Element ? ev.target : null;
            if (target?.closest('.rename-input, .tab-close')) {
              ev.preventDefault();
              return;
            }
            draggingPageId = pageId;
            tab.classList.add('is-dragging');
            if (ev.dataTransfer) {
              ev.dataTransfer.effectAllowed = 'move';
              ev.dataTransfer.setData('application/x-tl-page', pageId);
            }
          },
          oncontextmenu: (ev: MouseEvent) => {
            ev.preventDefault();
            ev.stopPropagation();
            hooks.onOpenPageTabContextMenu(ev, pageId);
          },
        },
        [
          label,
          showClose && isActive
            ? h(
                'button',
                {
                  class: 'tab-close',
                  type: 'button',
                  title: '删除这个页面',
                  'aria-label': `删除页面「${page.title}」`,
                  onclick: () => {
                    hooks.onDeletePage(pageId);
                  },
                },
                '×'
              )
            : null,
        ]
      );

      if (isActive) {
        activeTabEl = tab;
      }
      tabsEl.appendChild(tab);
    }

    tabsEl.appendChild(
      h(
        'button',
        {
          class: 'tab-add',
          type: 'button',
          title: '新增页面',
          'aria-label': '新增页面',
          onclick: () => {
            store.addPage();
          },
        },
        '＋'
      )
    );

    if (activePageId !== lastActivePageId) {
      lastActivePageId = activePageId;
      if (activeTabEl && typeof activeTabEl.scrollIntoView === 'function') {
        try {
          activeTabEl.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        } catch {
          // 忽略不支持 scrollIntoView 选项的环境
        }
      }
    } else if (prevScrollLeft > 0) {
      tabsEl.scrollLeft = prevScrollLeft;
    }
  }

  function startRename(pageId: string): void {
    const label = labelByPageId.get(pageId);
    if (!label) return;
    beginRename(pageId, label);
  }

  function commitRename(): boolean {
    if (!activeRename) return false;
    return activeRename(true);
  }

  function destroy(): void {
    clearDragState();
    tabsEl.removeEventListener('wheel', onWheel);
    tabsEl.removeEventListener('dragover', onDragOver);
    tabsEl.removeEventListener('drop', onDrop);
    tabsEl.removeEventListener('dragleave', onDragLeave);
    tabsEl.removeEventListener('dragend', onDragEnd);
  }

  return { render, startRename, commitRename, destroy };
}
