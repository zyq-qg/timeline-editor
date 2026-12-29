import { NODE_THEMES, type TimelineStore } from '../../core/index.ts';
import { clear, h } from '../dom.ts';
import type { ContextMenuApi, DialogApi, ToastApi } from '../types.ts';

const isImeComposing = (ev: KeyboardEvent): boolean => ev.isComposing || ev.keyCode === 229;

const VIEWPORT_MARGIN = 8;
const POPOVER_OFFSET_Y = 6;

export interface TopbarPopoversOptions {
  store: TimelineStore;
  dialog: DialogApi;
  menu: ContextMenuApi;
  toast: ToastApi;
  onGotoAxis(axisId: string): boolean;
}

export interface TopbarPopoversApi {
  close(): void;
  refreshFavorites(): void;
  openThemeDialog(): void;
  readonly isOpen: boolean;
  destroy(): void;
}

type PopoverKey = 'file' | 'view' | 'favorites' | 'mobileMore';

interface PopoverEntry {
  key: PopoverKey;
  trigger: HTMLElement;
  popover: HTMLElement;
  align: 'left' | 'right';
}

/**
 * 顶栏三个互斥弹层控制器（文件菜单 / 视图与主题 / 已收藏时间轴）：
 * 负责触发按钮开关、视口边界夹紧定位、Escape/外部点击/失焦/缩放关闭、
 * 收藏时间轴动态渲染，以及节点颜色方案（主题）弹窗。
 */
export function createTopbarPopovers(opts: TopbarPopoversOptions): TopbarPopoversApi {
  const { store, dialog, menu, toast, onGotoAxis } = opts;

  const entries = new Map<PopoverKey, PopoverEntry>();
  const specs: Array<{
    key: PopoverKey;
    triggerId: string;
    popoverId: string;
    align: 'left' | 'right';
  }> = [
    { key: 'file', triggerId: 'btn-file-menu', popoverId: 'file-menu-popover', align: 'left' },
    { key: 'view', triggerId: 'btn-view-menu', popoverId: 'view-menu-popover', align: 'left' },
    { key: 'favorites', triggerId: 'btn-favorites', popoverId: 'favorites-popover', align: 'right' },
    { key: 'mobileMore', triggerId: 'btn-mobile-more', popoverId: 'mobile-more-popover', align: 'right' },
  ];

  for (const spec of specs) {
    const trigger = document.getElementById(spec.triggerId);
    const popover = document.getElementById(spec.popoverId);
    if (trigger && popover) {
      entries.set(spec.key, {
        key: spec.key,
        trigger,
        popover,
        align: spec.align,
      });
    }
  }

  let activeKey: PopoverKey | null = null;
  let globalListenersAttached = false;

  function attachGlobalListeners(): void {
    if (globalListenersAttached) return;
    globalListenersAttached = true;
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('mousedown', onOutsideMouseDown, true);
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('resize', onWindowResize);
  }

  function detachGlobalListeners(): void {
    if (!globalListenersAttached) return;
    globalListenersAttached = false;
    document.removeEventListener('keydown', onKeyDown, true);
    document.removeEventListener('mousedown', onOutsideMouseDown, true);
    window.removeEventListener('blur', onWindowBlur);
    window.removeEventListener('resize', onWindowResize);
  }

  function close(): void {
    if (!activeKey) {
      detachGlobalListeners();
      return;
    }
    const entry = entries.get(activeKey);
    if (entry) {
      entry.popover.hidden = true;
      entry.trigger.setAttribute('aria-expanded', 'false');
    }
    activeKey = null;
    detachGlobalListeners();
  }

  function onKeyDown(ev: KeyboardEvent): void {
    if (!activeKey) return;
    if (isImeComposing(ev)) return;
    if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      close();
    }
  }

  function onOutsideMouseDown(ev: MouseEvent): void {
    if (!activeKey) return;
    const entry = entries.get(activeKey);
    if (!entry) {
      close();
      return;
    }
    const target = ev.target;
    if (
      target instanceof Node &&
      (entry.popover.contains(target) || entry.trigger.contains(target))
    ) {
      return;
    }
    close();
  }

  function onWindowBlur(): void {
    close();
  }

  function onWindowResize(): void {
    close();
  }

  function positionPopover(entry: PopoverEntry): void {
    let triggerRect = entry.trigger.getBoundingClientRect();
    if (triggerRect.width === 0 && triggerRect.height === 0) {
      const fallback = document.getElementById('btn-mobile-more');
      if (fallback) triggerRect = fallback.getBoundingClientRect();
    }
    const popRect = entry.popover.getBoundingClientRect();

    const rawLeft =
      entry.align === 'right'
        ? triggerRect.right - popRect.width
        : triggerRect.left;
    const rawTop = triggerRect.bottom + POPOVER_OFFSET_Y;

    const maxLeft = Math.max(
      VIEWPORT_MARGIN,
      window.innerWidth - popRect.width - VIEWPORT_MARGIN
    );
    const maxTop = Math.max(
      VIEWPORT_MARGIN,
      window.innerHeight - popRect.height - VIEWPORT_MARGIN
    );

    const left = Math.min(Math.max(VIEWPORT_MARGIN, rawLeft), maxLeft);
    const top = Math.min(Math.max(VIEWPORT_MARGIN, rawTop), maxTop);

    entry.popover.style.position = 'fixed';
    entry.popover.style.left = `${Math.round(left)}px`;
    entry.popover.style.top = `${Math.round(top)}px`;
  }

  function open(key: PopoverKey): void {
    const entry = entries.get(key);
    if (!entry) return;

    if (activeKey === key) {
      close();
      return;
    }

    close();
    menu.close();

    if (key === 'favorites') {
      refreshFavorites();
    }

    entry.popover.hidden = false;
    entry.trigger.setAttribute('aria-expanded', 'true');
    activeKey = key;
    positionPopover(entry);
    attachGlobalListeners();
  }

  function refreshFavorites(): void {
    const favPopover = entries.get('favorites')?.popover;
    if (!favPopover) return;

    let currentAxisId: string | null = null;
    if (store.selection.axisId && store.findAxis(store.selection.axisId)) {
      currentAxisId = store.selection.axisId;
    } else if (store.selection.nodeId) {
      const loc = store.locate(store.selection.nodeId);
      if (loc?.axisId && store.findAxis(loc.axisId)) {
        currentAxisId = loc.axisId;
      }
    }
    if (!currentAxisId) {
      currentAxisId = store.activePage().axes[0]?.id ?? null;
    }

    const favEntries = store
      .favoriteAxisIds()
      .map((axisId) => ({ axisId, found: store.findAxis(axisId) }))
      .filter(
        (
          item
        ): item is {
          axisId: string;
          found: NonNullable<ReturnType<TimelineStore['findAxis']>>;
        } => Boolean(item.found)
      );

    const curFound = currentAxisId ? store.findAxis(currentAxisId) : null;
    const quickBtn =
      currentAxisId && curFound
        ? (() => {
            const isFav = store.isFavoriteAxis(currentAxisId);
            const axisTitle = curFound.axis.title || '未命名时间轴';
            return h(
              'button',
              {
                class: 'fav-quick-btn',
                type: 'button',
                title: isFav ? `取消收藏「${axisTitle}」` : `收藏「${axisTitle}」`,
                onclick: () => {
                  store.toggleFavoriteAxis(currentAxisId!);
                  refreshFavorites();
                },
              },
              isFav ? `★ 已收藏当前：${axisTitle}` : `☆ 收藏当前：${axisTitle}`
            );
          })()
        : null;

    const headEl = h('div', { class: 'fav-head' }, [
      h('span', null, `已收藏的时间轴（${favEntries.length}）`),
      quickBtn,
    ]);

    const bodyEl =
      favEntries.length === 0
        ? h(
            'div',
            { class: 'fav-empty' },
            '还没有收藏的时间轴。点击时间轴标题旁的 ☆ 或上方按钮即可收藏，方便跨页快速跳转。'
          )
        : h(
            'ul',
            { class: 'fav-list' },
            favEntries.map(({ axisId, found }, index) =>
              h('li', { class: 'fav-item' }, [
                h(
                  'button',
                  {
                    class: 'fav-item-main',
                    type: 'button',
                    onclick: () => {
                      close();
                      onGotoAxis(axisId);
                    },
                  },
                  [
                    h(
                      'span',
                      { class: 'fav-item-title' },
                      found.axis.title || '未命名时间轴'
                    ),
                    h(
                      'span',
                      { class: 'fav-item-meta' },
                      `${found.page.title || '未命名页面'} · ${found.axis.nodes.length} 个顶层节点`
                    ),
                  ]
                ),
                index < 9
                  ? h('kbd', { class: 'fav-item-kbd', title: `按 Alt+${index + 1} 快速跳转` }, `Alt+${index + 1}`)
                  : null,
                h(
                  'button',
                  {
                    class: 'fav-item-star',
                    type: 'button',
                    title: '取消收藏',
                    'aria-label': '取消收藏',
                    onclick: (ev: MouseEvent) => {
                      ev.stopPropagation();
                      store.toggleFavoriteAxis(axisId);
                      refreshFavorites();
                    },
                  },
                  '★'
                ),
              ])
            )
          );

    clear(favPopover);
    favPopover.append(headEl, bodyEl);
  }

  function openThemeDialog(): void {
    interface CardEntry {
      id: string;
      card: HTMLButtonElement;
      head: HTMLElement;
    }

    const cardEntries: CardEntry[] = [];

    function syncCards(): void {
      const currentThemeId = store.getTheme();
      for (const item of cardEntries) {
        const active = item.id === currentThemeId;
        item.card.classList.toggle('is-active', active);
        item.card.setAttribute('aria-pressed', String(active));
        const existingBadge = item.head.querySelector('.theme-card-badge');
        if (active && !existingBadge) {
          item.head.appendChild(h('span', { class: 'theme-card-badge' }, '当前使用'));
        } else if (!active && existingBadge) {
          existingBadge.remove();
        }
      }
    }

    const grid = h('div', { class: 'theme-dialog-grid' });
    const initialThemeId = store.getTheme();

    for (const theme of NODE_THEMES) {
      const active = initialThemeId === theme.id;
      const head = h('div', { class: 'theme-card-head' }, [
        h('span', { class: 'theme-card-name' }, theme.label),
        active ? h('span', { class: 'theme-card-badge' }, '当前使用') : null,
      ]);
      const card = h(
        'button',
        {
          class: `theme-card${active ? ' is-active' : ''}`,
          type: 'button',
          dataset: { themeId: theme.id },
          'aria-pressed': String(active),
          onclick: () => {
            store.setTheme(theme.id);
            syncCards();
          },
        },
        [
          head,
          h('div', { class: 'theme-card-desc' }, theme.desc),
          h(
            'div',
            { class: 'theme-card-swatches' },
            theme.colors.map((color) =>
              h('span', { class: 'theme-card-dot', style: { background: color } })
            )
          ),
        ]
      );
      cardEntries.push({ id: theme.id, card, head });
      grid.appendChild(card);
    }

    const coloredNodeIds = Object.values(store.project.nodes)
      .filter((node) => Boolean(node.color))
      .map((node) => node.id);

    const footEl = h('div', { class: 'theme-dialog-foot' });
    if (coloredNodeIds.length > 0) {
      const note = h(
        'span',
        null,
        `当前有 ${coloredNodeIds.length} 个节点设置了手动标记色，会覆盖主题默认配色。`
      );
      const clearBtn = h(
        'button',
        {
          class: 'btn btn-small',
          type: 'button',
          style: { marginLeft: '8px' },
          onclick: () => {
            const cleared = store.setColorForNodes(coloredNodeIds, '');
            clear(footEl);
            footEl.textContent =
              cleared > 0
                ? `已清除 ${cleared} 个节点的手动标记色，全部节点现在跟随主题配色。`
                : '所有节点当前均已跟随主题配色。';
            if (cleared > 0) {
              toast.show(`已清除 ${cleared} 个节点的手动标记色`);
            }
          },
        },
        '清除手动标记色（全部跟随主题）'
      );
      footEl.append(note, clearBtn);
    } else {
      footEl.textContent = '提示：未设置手动标记色的节点会自动跟随所选主题配色。';
    }

    void dialog.open<null>({
      title: '节点颜色方案',
      content: [grid, footEl],
      wide: true,
      actions: [{ label: '完成', value: null, primary: true }],
      dismissValue: null,
    });
  }

  const unbinders: Array<() => void> = [];

  for (const entry of entries.values()) {
    const onTriggerClick = (): void => {
      open(entry.key);
    };
    entry.trigger.addEventListener('click', onTriggerClick);
    unbinders.push(() => entry.trigger.removeEventListener('click', onTriggerClick));
  }

  const filePopover = entries.get('file')?.popover;
  if (filePopover) {
    const onFilePopoverClick = (ev: MouseEvent): void => {
      const target = ev.target;
      if (target instanceof Element && target.closest('.popover-item')) {
        close();
      }
    };
    filePopover.addEventListener('click', onFilePopoverClick);
    unbinders.push(() => filePopover.removeEventListener('click', onFilePopoverClick));
  }

  const themeBtn = document.getElementById('btn-theme');
  if (themeBtn) {
    const onThemeClick = (): void => {
      close();
      openThemeDialog();
    };
    themeBtn.addEventListener('click', onThemeClick);
    unbinders.push(() => themeBtn.removeEventListener('click', onThemeClick));
  }

  const mobileMorePopover = entries.get('mobileMore')?.popover;
  if (mobileMorePopover) {
    const syncMobileViewButtons = (): void => {
      const curView = store.viewState.view;
      mobileMorePopover
        .querySelectorAll<HTMLButtonElement>('[data-mobile-action^="view-"]')
        .forEach((btn) => {
          const target = btn.dataset.mobileAction?.replace('view-', '');
          btn.classList.toggle('is-active', target === curView);
        });
    };
    const mobileMoreTrigger = entries.get('mobileMore')?.trigger;
    if (mobileMoreTrigger) {
      mobileMoreTrigger.addEventListener('click', syncMobileViewButtons);
      unbinders.push(() => mobileMoreTrigger.removeEventListener('click', syncMobileViewButtons));
    }
    const onMobileMoreClick = (ev: MouseEvent): void => {
      const btn =
        ev.target instanceof Element
          ? ev.target.closest<HTMLButtonElement>('[data-mobile-action]')
          : null;
      if (!btn) return;
      const action = btn.dataset.mobileAction;
      close();
      switch (action) {
        case 'view-vertical':
          store.setView('vertical');
          break;
        case 'view-horizontal':
          store.setView('horizontal');
          break;
        case 'view-fishbone':
          store.setView('fishbone');
          break;
        case 'zoom-out':
          document.getElementById('btn-zoom-out')?.click();
          break;
        case 'zoom-reset':
          document.getElementById('btn-zoom-reset')?.click();
          break;
        case 'zoom-in':
          document.getElementById('btn-zoom-in')?.click();
          break;
        case 'zoom-fit':
          document.getElementById('btn-zoom-fit')?.click();
          break;
        case 'search':
          document.getElementById('btn-search')?.click();
          break;
        case 'favorites':
          open('favorites');
          break;
        case 'theme':
          openThemeDialog();
          break;
        case 'settings':
          document.getElementById('btn-settings')?.click();
          break;
        case 'help':
          document.getElementById('btn-help')?.click();
          break;
      }
    };
    mobileMorePopover.addEventListener('click', onMobileMoreClick);
    unbinders.push(() => mobileMorePopover.removeEventListener('click', onMobileMoreClick));
  }

  function destroy(): void {
    close();
    for (const off of unbinders) off();
  }

  return {
    close,
    refreshFavorites,
    openThemeDialog,
    get isOpen(): boolean {
      return activeKey !== null;
    },
    destroy,
  };
}
