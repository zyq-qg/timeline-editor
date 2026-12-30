import { createDockResizer } from './dock-resizer.ts';

const STORAGE_KEY = 'timeline-editor.ui.panelLayout';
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

/**
 * 右侧属性面板宽度调节器与折叠控制器（基于统一 `createDockResizer` 基座）。
 */
export function createPanelResizer(
  workspaceEl: HTMLElement,
  resizerEl: HTMLElement,
  toggleBtnEl: HTMLElement,
  panelEl: HTMLElement
): PanelResizerApi {
  const dock = createDockResizer({
    storageKey: STORAGE_KEY,
    placement: 'right',
    hostEl: workspaceEl,
    resizerEl,
    toggleBtnEl,
    panelEl,
    cssVar: '--panel-w',
    hostCollapsedClass: 'is-panel-collapsed',
    bodyResizingClass: 'is-resizing-panel',
    storageSizeKey: 'width',
    defaultSize: DEFAULT_WIDTH,
    minSize: MIN_WIDTH,
    maxAbsSize: MAX_ABS_WIDTH,
    maxRatio: MAX_RATIO,
    collapseThreshold: COLLAPSE_THRESHOLD,
    defaultCollapsed: false,
    panelLabel: '属性面板',
  });

  return {
    setCollapsed: dock.setCollapsed,
    setWidth: dock.setSize,
    reset: dock.reset,
    getState(): PanelLayoutState {
      const st = dock.getState();
      return { width: st.size, collapsed: st.collapsed };
    },
    destroy: dock.destroy,
  };
}
