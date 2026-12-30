export type DockPlacement = 'right' | 'left' | 'bottom' | 'top';

export interface DockLayoutState {
  size: number;
  collapsed: boolean;
}

export interface DockResizerOptions {
  /** 持久化存储键名（localStorage） */
  storageKey: string;
  /** 停靠方位（决定拖拽方向、键盘方向键与折叠样式） */
  placement: DockPlacement;
  /** 控制容器（写入 CSS 变量与 collapsed class） */
  hostEl: HTMLElement;
  /** 分隔条元素 */
  resizerEl: HTMLElement;
  /** 骑在分隔条上的悬浮胶囊折叠/展开按钮 */
  toggleBtnEl: HTMLElement | null;
  /** 被调节尺寸与折叠的工作栏主体元素 */
  panelEl: HTMLElement;
  /** 写入 hostEl 的尺寸 CSS 变量名，例如 `--panel-w` / `--unfiled-h` */
  cssVar: string;
  /** 收起态挂在 hostEl 上的类名，例如 `is-panel-collapsed` */
  hostCollapsedClass: string;
  /** 收起态挂在 panelEl 上的可选类名，例如 `is-collapsed` */
  panelCollapsedClass?: string;
  /** 拖拽中挂在 document.body 上的类名 */
  bodyResizingClass: string;
  /** 持久化 JSON 中记录尺寸的字段名（兼容既有 `width` / `height`） */
  storageSizeKey?: 'width' | 'height' | 'size';
  /** 默认尺寸（px） */
  defaultSize: number;
  /** 最小尺寸（px） */
  minSize: number;
  /** 可选最大绝对尺寸（px） */
  maxAbsSize?: number;
  /** 占宿主容器的最大比例（0~1） */
  maxRatio: number;
  /** 拖窄/拖矮超过该阈值后自动吸附折叠（px） */
  collapseThreshold: number;
  /** 首次无本地记录时是否默认收起 */
  defaultCollapsed?: boolean;
  /** 用于无障碍标签与悬停提示的工作栏名称，例如「属性面板」「自由画板」 */
  panelLabel: string;
}

export interface DockResizerApi {
  setCollapsed(collapsed: boolean): void;
  setSize(size: number): void;
  reset(): void;
  getState(): DockLayoutState;
  destroy(): void;
}

/**
 * 通用四向工作栏（右/左/下/上）尺寸调节与悬浮胶囊折叠控制器：
 * - 1px 分隔线 + 宽拖拽热区，拖过阈值自动吸附折叠，双击恢复默认尺寸；
 * - 骑在分隔线正中的悬浮胶囊按钮一键收起/展开，收起后主体彻底隐藏为 0px、胶囊贴边停靠；
 * - 完整键盘无障碍（方向键、Shift 加速、Home 复位、Enter/Space 折叠）与 localStorage 持久化。
 * 今后新增任何侧栏或底栏工作区，直接复用此控制器即可保持与属性栏完全一致的交互体验。
 */
export function createDockResizer(opts: DockResizerOptions): DockResizerApi {
  const {
    storageKey,
    placement,
    hostEl,
    resizerEl,
    toggleBtnEl,
    panelEl,
    cssVar,
    hostCollapsedClass,
    panelCollapsedClass,
    bodyResizingClass,
    storageSizeKey = 'size',
    defaultSize,
    minSize,
    maxAbsSize,
    maxRatio,
    collapseThreshold,
    defaultCollapsed = false,
    panelLabel,
  } = opts;

  const isHorizontalBar = placement === 'bottom' || placement === 'top';

  function loadState(): DockLayoutState {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (!raw) return { size: defaultSize, collapsed: defaultCollapsed };
      const parsed = JSON.parse(raw) as Record<string, unknown> | null;
      const rawSize =
        parsed && typeof parsed[storageSizeKey] === 'number'
          ? (parsed[storageSizeKey] as number)
          : parsed && typeof parsed.size === 'number'
            ? (parsed.size as number)
            : defaultSize;
      const size = Number.isFinite(rawSize) ? rawSize : defaultSize;
      const collapsed =
        parsed && typeof parsed.collapsed === 'boolean' ? parsed.collapsed : defaultCollapsed;
      return { size, collapsed };
    } catch {
      return { size: defaultSize, collapsed: defaultCollapsed };
    }
  }

  function saveState(state: DockLayoutState): void {
    try {
      const payload: Record<string, number | boolean> = {
        [storageSizeKey]: state.size,
        collapsed: state.collapsed,
      };
      window.localStorage.setItem(storageKey, JSON.stringify(payload));
    } catch {
      /* file:// 或隐私模式下可能禁止写入 localStorage */
    }
  }

  const initial = loadState();
  let size = initial.size;
  let collapsed = initial.collapsed;

  let dragging = false;
  let activePointerId: number | null = null;

  function maxSize(): number {
    const hostMeasure = isHorizontalBar
      ? hostEl.clientHeight || window.innerHeight
      : hostEl.clientWidth || window.innerWidth;
    const byRatio = Math.floor(hostMeasure * maxRatio);
    const bounded = maxAbsSize !== undefined ? Math.min(maxAbsSize, byRatio) : byRatio;
    return Math.max(minSize, bounded);
  }

  function clampSize(val: number): number {
    return Math.max(minSize, Math.min(maxSize(), Math.round(val)));
  }

  function apply(): void {
    size = clampSize(size);
    hostEl.style.setProperty(cssVar, `${size}px`);
    hostEl.classList.toggle(hostCollapsedClass, collapsed);
    if (panelCollapsedClass) {
      panelEl.classList.toggle(panelCollapsedClass, collapsed);
    }

    if (toggleBtnEl) {
      const toggleLabel = collapsed ? `展开${panelLabel}` : `收起${panelLabel}`;
      toggleBtnEl.title = toggleLabel;
      toggleBtnEl.setAttribute('aria-label', toggleLabel);
      toggleBtnEl.setAttribute('aria-expanded', String(!collapsed));
    }

    resizerEl.setAttribute('aria-valuemin', String(minSize));
    resizerEl.setAttribute('aria-valuemax', String(maxSize()));
    resizerEl.setAttribute('aria-valuenow', String(collapsed ? 0 : size));
    panelEl.setAttribute('aria-hidden', String(collapsed));
  }

  function save(): void {
    saveState({ size, collapsed });
  }

  function onPointerDown(ev: PointerEvent): void {
    if (ev.button !== 0) return;
    if (toggleBtnEl && ev.target instanceof Node && toggleBtnEl.contains(ev.target)) return;

    ev.preventDefault();
    dragging = true;
    activePointerId = ev.pointerId;
    document.body.classList.add(bodyResizingClass);
    try {
      resizerEl.setPointerCapture(ev.pointerId);
    } catch {
      /* 部分测试环境不支持 pointer capture */
    }
  }

  function rawSizeFromPointer(ev: PointerEvent): number {
    const rect = hostEl.getBoundingClientRect();
    if (placement === 'right') return rect.right - ev.clientX;
    if (placement === 'left') return ev.clientX - rect.left;
    if (placement === 'bottom') return rect.bottom - ev.clientY;
    return ev.clientY - rect.top;
  }

  function onPointerMove(ev: PointerEvent): void {
    if (!dragging || ev.pointerId !== activePointerId) return;
    const raw = rawSizeFromPointer(ev);
    if (raw < collapseThreshold) {
      collapsed = true;
    } else {
      collapsed = false;
      size = clampSize(raw);
    }
    apply();
  }

  function finishDrag(ev: PointerEvent): void {
    if (!dragging || ev.pointerId !== activePointerId) return;
    dragging = false;
    activePointerId = null;
    document.body.classList.remove(bodyResizingClass);
    try {
      if (resizerEl.hasPointerCapture(ev.pointerId)) {
        resizerEl.releasePointerCapture(ev.pointerId);
      }
    } catch {
      /* 忽略 */
    }
    save();
  }

  function onDblClick(ev: MouseEvent): void {
    if (toggleBtnEl && ev.target instanceof Node && toggleBtnEl.contains(ev.target)) return;
    collapsed = false;
    size = defaultSize;
    apply();
    save();
  }

  function onToggleClick(ev: MouseEvent): void {
    ev.stopPropagation();
    collapsed = !collapsed;
    apply();
    save();
  }

  function onKeyDown(ev: KeyboardEvent): void {
    if (ev.target !== resizerEl) return;
    const step = ev.shiftKey ? 48 : 16;
    const growKey =
      placement === 'right'
        ? 'ArrowLeft'
        : placement === 'left'
          ? 'ArrowRight'
          : placement === 'bottom'
            ? 'ArrowUp'
            : 'ArrowDown';
    const shrinkKey =
      placement === 'right'
        ? 'ArrowRight'
        : placement === 'left'
          ? 'ArrowLeft'
          : placement === 'bottom'
            ? 'ArrowDown'
            : 'ArrowUp';

    if (ev.key === growKey) {
      ev.preventDefault();
      ev.stopPropagation();
      collapsed = false;
      size = clampSize(size + step);
      apply();
      save();
      return;
    }
    if (ev.key === shrinkKey) {
      ev.preventDefault();
      ev.stopPropagation();
      size = clampSize(size - step);
      apply();
      save();
      return;
    }
    if (ev.key === 'Home') {
      ev.preventDefault();
      ev.stopPropagation();
      collapsed = false;
      size = defaultSize;
      apply();
      save();
      return;
    }
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      ev.stopPropagation();
      collapsed = !collapsed;
      apply();
      save();
    }
  }

  function onWindowResize(): void {
    apply();
  }

  resizerEl.addEventListener('pointerdown', onPointerDown);
  resizerEl.addEventListener('pointermove', onPointerMove);
  resizerEl.addEventListener('pointerup', finishDrag);
  resizerEl.addEventListener('pointercancel', finishDrag);
  resizerEl.addEventListener('dblclick', onDblClick);
  resizerEl.addEventListener('keydown', onKeyDown);
  toggleBtnEl?.addEventListener('click', onToggleClick);
  window.addEventListener('resize', onWindowResize);

  apply();

  return {
    setCollapsed(next: boolean): void {
      const nextBool = Boolean(next);
      if (collapsed === nextBool) return;
      collapsed = nextBool;
      apply();
      save();
    },
    setSize(nextSize: number): void {
      if (!Number.isFinite(nextSize)) return;
      collapsed = false;
      size = clampSize(nextSize);
      apply();
      save();
    },
    reset(): void {
      collapsed = false;
      size = defaultSize;
      apply();
      save();
    },
    getState(): DockLayoutState {
      return { size, collapsed };
    },
    destroy(): void {
      resizerEl.removeEventListener('pointerdown', onPointerDown);
      resizerEl.removeEventListener('pointermove', onPointerMove);
      resizerEl.removeEventListener('pointerup', finishDrag);
      resizerEl.removeEventListener('pointercancel', finishDrag);
      resizerEl.removeEventListener('dblclick', onDblClick);
      resizerEl.removeEventListener('keydown', onKeyDown);
      toggleBtnEl?.removeEventListener('click', onToggleClick);
      window.removeEventListener('resize', onWindowResize);
      if (dragging) {
        dragging = false;
        activePointerId = null;
        document.body.classList.remove(bodyResizingClass);
      }
    },
  };
}
