import { createDockResizer } from './dock-resizer.ts';

const STORAGE_KEY = 'timeline-editor.ui.unfiledLayout';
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
  reset(): void;
  getState(): UnfiledLayoutState;
  destroy(): void;
}

/**
 * 画布下方自由画板的高度调节器与悬浮胶囊折叠控制器（与右侧属性栏统一采用 `createDockResizer` 基座）。
 */
export function createUnfiledResizer(
  centerEl: HTMLElement,
  resizerEl: HTMLElement,
  toggleBtnEl: HTMLElement | null,
  workbenchEl: HTMLElement
): UnfiledResizerApi {
  const dock = createDockResizer({
    storageKey: STORAGE_KEY,
    placement: 'bottom',
    hostEl: centerEl,
    resizerEl,
    toggleBtnEl,
    panelEl: workbenchEl,
    cssVar: '--unfiled-h',
    hostCollapsedClass: 'is-unfiled-collapsed',
    panelCollapsedClass: 'is-collapsed',
    bodyResizingClass: 'is-resizing-unfiled',
    storageSizeKey: 'height',
    defaultSize: DEFAULT_HEIGHT,
    minSize: MIN_HEIGHT,
    maxRatio: MAX_RATIO,
    collapseThreshold: COLLAPSE_THRESHOLD,
    defaultCollapsed: true,
    panelLabel: '自由画板',
  });

  return {
    setCollapsed: dock.setCollapsed,
    setHeight: dock.setSize,
    reset: dock.reset,
    getState(): UnfiledLayoutState {
      const st = dock.getState();
      return { height: st.size, collapsed: st.collapsed };
    },
    destroy: dock.destroy,
  };
}
