const STORAGE_KEY = 'timeline-edit.ui.unfiledLayout';
const DEFAULT_HEIGHT = 240;
const MIN_HEIGHT = 140;
const MAX_RATIO = 0.65;
const COLLAPSE_THRESHOLD = 72;

export interface UnfiledLayoutState {
  height: number;
  collapsed: boolean;
}

export interface UnfiledResizerApi {
  setCollapsed(collapsed: boolean): void;
  setHeight(height: number): void;
  getState(): UnfiledLayoutState;
  destroy(): void;
}

function loadState(): UnfiledLayoutState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { height: DEFAULT_HEIGHT, collapsed: true };
    const parsed = JSON.parse(raw) as Partial<UnfiledLayoutState> | null;
    const height =
      parsed && typeof parsed.height === 'number' && Number.isFinite(parsed.height)
        ? parsed.height
        : DEFAULT_HEIGHT;
    const collapsed = parsed && typeof parsed.collapsed === 'boolean' ? parsed.collapsed : true;
    return { height, collapsed };
  } catch {
    return { height: DEFAULT_HEIGHT, collapsed: true };
  }
}

function saveState(state: UnfiledLayoutState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* file:// 下可能禁用 localStorage */
  }
}

/**
 * 画布下方游离节点工作区的高度拖拽与收起控制器。
 * 默认以紧凑顶栏停靠（避免挤压空项目的主画布），新建/拖入/点击页签时自动展开。
 */
export function createUnfiledResizer(
  centerEl: HTMLElement,
  resizerEl: HTMLElement,
  workbenchEl: HTMLElement
): UnfiledResizerApi {
  const initial = loadState();
  let height = initial.height;
  let collapsed = initial.collapsed;
  let dragging = false;
  let activePointerId: number | null = null;

  function maxHeight(): number {
    const h = centerEl.clientHeight || window.innerHeight;
    return Math.max(MIN_HEIGHT, Math.floor(h * MAX_RATIO));
  }

  function clampHeight(val: number): number {
    return Math.max(MIN_HEIGHT, Math.min(maxHeight(), Math.round(val)));
  }

  function apply(): void {
    height = clampHeight(height);
    centerEl.style.setProperty('--unfiled-h', `${height}px`);
    workbenchEl.classList.toggle('is-collapsed', collapsed);
    centerEl.classList.toggle('is-unfiled-collapsed', collapsed);
    resizerEl.setAttribute('aria-valuemin', String(MIN_HEIGHT));
    resizerEl.setAttribute('aria-valuemax', String(maxHeight()));
    resizerEl.setAttribute('aria-valuenow', String(collapsed ? 0 : height));
  }

  function save(): void {
    saveState({ height, collapsed });
  }

  function onPointerDown(ev: PointerEvent): void {
    if (ev.button !== 0) return;
    ev.preventDefault();
    dragging = true;
    activePointerId = ev.pointerId;
    document.body.classList.add('is-resizing-unfiled');
    try {
      resizerEl.setPointerCapture(ev.pointerId);
    } catch {
      /* 测试环境降级 */
    }
  }

  function onPointerMove(ev: PointerEvent): void {
    if (!dragging || ev.pointerId !== activePointerId) return;
    const rawH = centerEl.getBoundingClientRect().bottom - ev.clientY;
    if (rawH < COLLAPSE_THRESHOLD) {
      collapsed = true;
    } else {
      collapsed = false;
      height = clampHeight(rawH);
    }
    apply();
  }

  function onPointerEnd(ev: PointerEvent): void {
    if (!dragging || ev.pointerId !== activePointerId) return;
    dragging = false;
    activePointerId = null;
    document.body.classList.remove('is-resizing-unfiled');
    try {
      resizerEl.releasePointerCapture(ev.pointerId);
    } catch {
      /* 忽略 */
    }
    save();
  }

  function onDblClick(): void {
    collapsed = false;
    height = DEFAULT_HEIGHT;
    apply();
    save();
  }

  function onKeyDown(ev: KeyboardEvent): void {
    if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      collapsed = false;
      height = clampHeight(height + 24);
      apply();
      save();
    } else if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      height = clampHeight(height - 24);
      apply();
      save();
    } else if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      collapsed = !collapsed;
      apply();
      save();
    }
  }

  resizerEl.addEventListener('pointerdown', onPointerDown);
  resizerEl.addEventListener('pointermove', onPointerMove);
  resizerEl.addEventListener('pointerup', onPointerEnd);
  resizerEl.addEventListener('pointercancel', onPointerEnd);
  resizerEl.addEventListener('dblclick', onDblClick);
  resizerEl.addEventListener('keydown', onKeyDown);

  apply();

  return {
    setCollapsed(next: boolean): void {
      if (collapsed === next) return;
      collapsed = next;
      apply();
      save();
    },
    setHeight(next: number): void {
      height = clampHeight(next);
      collapsed = false;
      apply();
      save();
    },
    getState(): UnfiledLayoutState {
      return { height, collapsed };
    },
    destroy(): void {
      resizerEl.removeEventListener('pointerdown', onPointerDown);
      resizerEl.removeEventListener('pointermove', onPointerMove);
      resizerEl.removeEventListener('pointerup', onPointerEnd);
      resizerEl.removeEventListener('pointercancel', onPointerEnd);
      resizerEl.removeEventListener('dblclick', onDblClick);
      resizerEl.removeEventListener('keydown', onKeyDown);
      document.body.classList.remove('is-resizing-unfiled');
    },
  };
}
