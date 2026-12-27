const STORAGE_KEY = 'timeline-edit.ui.panelLayout';
const DEFAULT_WIDTH = 320;
const MIN_WIDTH = 240;
const MAX_ABS_WIDTH = 720;
const MAX_RATIO = 0.6;
const COLLAPSE_THRESHOLD = 120;

export interface PanelLayoutState {
  width: number;
  collapsed: boolean;
}

export interface PanelResizerApi {
  setCollapsed(collapsed: boolean): void;
  setWidth(width: number): void;
  reset(): void;
  getState(): PanelLayoutState;
  destroy(): void;
}

function loadLayoutState(): PanelLayoutState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { width: DEFAULT_WIDTH, collapsed: false };
    const parsed = JSON.parse(raw) as Partial<PanelLayoutState> | null;
    const width =
      parsed && typeof parsed.width === 'number' && Number.isFinite(parsed.width)
        ? parsed.width
        : DEFAULT_WIDTH;
    const collapsed = Boolean(parsed && parsed.collapsed === true);
    return { width, collapsed };
  } catch {
    return { width: DEFAULT_WIDTH, collapsed: false };
  }
}

function saveLayoutState(state: PanelLayoutState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // file:// 或隐私模式下可能禁止写入 localStorage
  }
}

/**
 * 右侧属性面板宽度调节器与折叠控制器：
 * 支持拖拽分隔条调节宽度（拖窄超过阈值自动折叠）、双击恢复默认宽度、
 * 折叠/展开按钮切换、键盘方向键/Home/Enter/Space 操作，并持久化到 localStorage。
 */
export function createPanelResizer(
  workspaceEl: HTMLElement,
  resizerEl: HTMLElement,
  toggleBtnEl: HTMLElement,
  panelEl: HTMLElement
): PanelResizerApi {
  const initial = loadLayoutState();
  let width = initial.width;
  let collapsed = initial.collapsed;

  let dragging = false;
  let activePointerId: number | null = null;

  function maxWidth(): number {
    const w = workspaceEl.clientWidth || window.innerWidth;
    return Math.max(MIN_WIDTH, Math.min(MAX_ABS_WIDTH, Math.floor(w * MAX_RATIO)));
  }

  function clampWidth(val: number): number {
    return Math.max(MIN_WIDTH, Math.min(maxWidth(), Math.round(val)));
  }

  function apply(): void {
    width = clampWidth(width);
    workspaceEl.style.setProperty('--panel-w', `${width}px`);
    workspaceEl.classList.toggle('is-panel-collapsed', collapsed);

    const toggleLabel = collapsed ? '展开属性面板' : '收起属性面板';
    toggleBtnEl.title = toggleLabel;
    toggleBtnEl.setAttribute('aria-label', toggleLabel);
    toggleBtnEl.setAttribute('aria-expanded', String(!collapsed));

    resizerEl.setAttribute('aria-valuemin', String(MIN_WIDTH));
    resizerEl.setAttribute('aria-valuemax', String(maxWidth()));
    resizerEl.setAttribute('aria-valuenow', String(collapsed ? 0 : width));
    panelEl.setAttribute('aria-hidden', String(collapsed));
  }

  function save(): void {
    saveLayoutState({ width, collapsed });
  }

  function onPointerDown(ev: PointerEvent): void {
    if (ev.button !== 0) return;
    if (ev.target instanceof Node && toggleBtnEl.contains(ev.target)) return;

    ev.preventDefault();
    dragging = true;
    activePointerId = ev.pointerId;
    document.body.classList.add('is-resizing-panel');
    try {
      resizerEl.setPointerCapture(ev.pointerId);
    } catch {
      // 部分测试环境不支持 pointer capture
    }
  }

  function onPointerMove(ev: PointerEvent): void {
    if (!dragging || ev.pointerId !== activePointerId) return;
    const rawW = workspaceEl.getBoundingClientRect().right - ev.clientX;
    if (rawW < COLLAPSE_THRESHOLD) {
      collapsed = true;
    } else {
      collapsed = false;
      width = clampWidth(rawW);
    }
    apply();
  }

  function finishDrag(ev: PointerEvent): void {
    if (!dragging || ev.pointerId !== activePointerId) return;
    dragging = false;
    activePointerId = null;
    document.body.classList.remove('is-resizing-panel');
    try {
      if (resizerEl.hasPointerCapture(ev.pointerId)) {
        resizerEl.releasePointerCapture(ev.pointerId);
      }
    } catch {
      // 忽略
    }
    save();
  }

  function onDblClick(ev: MouseEvent): void {
    if (ev.target instanceof Node && toggleBtnEl.contains(ev.target)) return;
    collapsed = false;
    width = DEFAULT_WIDTH;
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

    if (ev.key === 'ArrowLeft') {
      ev.preventDefault();
      ev.stopPropagation();
      collapsed = false;
      width = clampWidth(width + step);
      apply();
      save();
      return;
    }
    if (ev.key === 'ArrowRight') {
      ev.preventDefault();
      ev.stopPropagation();
      width = clampWidth(width - step);
      apply();
      save();
      return;
    }
    if (ev.key === 'Home') {
      ev.preventDefault();
      ev.stopPropagation();
      collapsed = false;
      width = DEFAULT_WIDTH;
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
  toggleBtnEl.addEventListener('click', onToggleClick);
  window.addEventListener('resize', onWindowResize);

  apply();

  function setCollapsed(next: boolean): void {
    collapsed = Boolean(next);
    apply();
    save();
  }

  function setWidth(nextWidth: number): void {
    if (!Number.isFinite(nextWidth)) return;
    collapsed = false;
    width = clampWidth(nextWidth);
    apply();
    save();
  }

  function reset(): void {
    collapsed = false;
    width = DEFAULT_WIDTH;
    apply();
    save();
  }

  function getState(): PanelLayoutState {
    return { width, collapsed };
  }

  function destroy(): void {
    resizerEl.removeEventListener('pointerdown', onPointerDown);
    resizerEl.removeEventListener('pointermove', onPointerMove);
    resizerEl.removeEventListener('pointerup', finishDrag);
    resizerEl.removeEventListener('pointercancel', finishDrag);
    resizerEl.removeEventListener('dblclick', onDblClick);
    resizerEl.removeEventListener('keydown', onKeyDown);
    toggleBtnEl.removeEventListener('click', onToggleClick);
    window.removeEventListener('resize', onWindowResize);
    if (dragging) {
      dragging = false;
      activePointerId = null;
      document.body.classList.remove('is-resizing-panel');
    }
  }

  return {
    setCollapsed,
    setWidth,
    reset,
    getState,
    destroy,
  };
}
