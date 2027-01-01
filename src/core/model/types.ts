import type {
  AssetMode,
  ConnectorStyleId,
  FORMAT,
  LinkType,
  NodeThemeId,
  VERSION,
  ViewOrientation,
} from '../constants.ts';

export interface ProjectMeta {
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface ViewState {
  view: ViewOrientation;
  activePage: string;
  connector: ConnectorStyleId;
  /** 被折叠的节点 ID 映射（true 表示已折叠） */
  collapsed: Record<string, boolean>;
  theme?: NodeThemeId;
  favoriteAxes?: string[];
}

export interface Asset {
  name: string;
  mime: string;
  mode: AssetMode;
  path: string;
  file: string;
}

export interface MediaRef {
  asset: string;
  caption: string;
}

export interface LinkRef {
  type: LinkType;
  target: string;
  label: string;
}

export interface TimelineNode {
  id: string;
  title: string;
  body: string;
  time: string;
  color: string;
  media: MediaRef[];
  links: LinkRef[];
  children: string[];
}

export interface Axis {
  id: string;
  title: string;
  nodes: string[];
}

export interface FreeformPos {
  x: number;
  y: number;
}

/** 自由画板 / 资料库中的蓝图备注组（将多个顶层画板节点或子备注组聚拢并视为一组） */
export interface FreeformComment {
  id: string;
  title: string;
  color: string;
  nodeIds: string[];
  /** 直接嵌套在该备注组内部的子备注组 ID（无环森林，每个子组至多一个父组） */
  childCommentIds?: string[];
}

export interface CreateCommentOptions {
  /** 直接嵌套进新备注组的子备注组 ID */
  childCommentIds?: readonly string[];
  /** 新备注组归属的父备注组 ID（null 表示画板顶层） */
  parentCommentId?: string | null;
  /** 合并重组时需要一并解散/移除的旧备注组 ID */
  dissolveCommentIds?: readonly string[];
}

export interface ReparentFreeformItemsOptions {
  nodeIds?: readonly string[];
  commentIds?: readonly string[];
  targetParentCommentId: string | null;
  positions?: Readonly<Record<string, FreeformPos>>;
  label?: string;
}

export interface Page {
  id: string;
  title: string;
  axes: Axis[];
  unfiled: string[];
  /** 当前页自由画板中各顶层节点的 2D 坐标 */
  unfiledPos?: Record<string, FreeformPos>;
  /** 当前页自由画板中的蓝图备注组 */
  unfiledComments?: FreeformComment[];
}

/** 参与撤销栈、脏检查和三方合并的纯内容状态 */
export interface ProjectContent {
  meta: ProjectMeta;
  assets: Record<string, Asset>;
  pages: Page[];
  nodes: Record<string, TimelineNode>;
  /** 项目全局自由画板节点（跨页面共享） */
  globalUnfiled?: string[];
  /** 项目全局自由画板节点的 2D 坐标 */
  globalUnfiledPos?: Record<string, FreeformPos>;
  /** 项目全局自由画板的蓝图备注组 */
  globalUnfiledComments?: FreeformComment[];
}

/** 完整的 v4 序列化项目结构 */
export interface Project extends ProjectContent {
  format: typeof FORMAT;
  version: typeof VERSION;
  viewState: ViewState;
}

export interface SelectionState {
  nodeId: string | null;
  nodeIds: string[];
  axisId: string | null;
}

export interface ClipboardData {
  roots: string[];
  nodes: Record<string, TimelineNode>;
  assets: Record<string, Asset>;
  sourceSessionId?: string;
  assetBytes?: Record<string, Uint8Array>;
}

export type EditableNodeField = 'title' | 'body' | 'time' | 'color';

export interface StoreChangeInfo {
  label: string;
  origin: 'init' | 'action' | 'panel' | 'view' | 'select' | 'undo' | 'redo' | 'io';
  nodeId: string | null;
  field: string | null;
  transient: boolean;
  canUndo: boolean;
  canRedo: boolean;
  dirty: boolean;
  undoLabel: string;
  redoLabel: string;
}
