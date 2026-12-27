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

  function onWheel(ev: WheelEvent): void {
    if (tabsEl.scrollWidth <= tabsEl.clientWidth) return;
    const raw = Math.abs(ev.deltaX) > Math.abs(ev.deltaY) ? ev.deltaX : ev.deltaY;
    if (!raw) return;
    const unit = ev.deltaMode === 1 ? 20 : ev.deltaMode === 2 ? tabsEl.clientWidth : 1;
    ev.preventDefault();
    tabsEl.scrollLeft += raw * unit;
  }

  tabsEl.addEventListener('wheel', onWheel, { passive: false });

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
    labelEl.parentNode.replaceChild(input, labelEl);
    input.focus();
    input.select();
  }

  function render(): void {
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
    tabsEl.removeEventListener('wheel', onWheel);
  }

  return { render, startRename, commitRename, destroy };
}
