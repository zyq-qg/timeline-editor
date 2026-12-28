import {
  CONNECTOR_STYLES,
  DEFAULT_CONNECTOR,
  DEFAULT_NODE_THEME,
  DEFAULT_VIEW_ORIENTATION,
  NODE_THEMES,
  VIEW_ORIENTATIONS,
  type ConnectorStyleId,
  type NodeThemeId,
  type ViewOrientation,
} from '../constants.ts';

export function nodeThemeId(value: unknown): NodeThemeId {
  const found = NODE_THEMES.find((t) => t.id === value);
  return found ? found.id : DEFAULT_NODE_THEME;
}

export function getNodeTheme(themeId?: unknown): (typeof NODE_THEMES)[number] {
  const id = nodeThemeId(themeId);
  return NODE_THEMES.find((t) => t.id === id) ?? NODE_THEMES[0];
}

export function branchColor(index: number, themeId?: unknown): string {
  const colors = getNodeTheme(themeId).colors;
  const len = colors.length;
  const idx = ((index % len) + len) % len;
  return colors[idx] ?? colors[0];
}

export function colorChoicesForTheme(themeId?: unknown): readonly string[] {
  return ['', ...getNodeTheme(themeId).colors];
}

export function colorLabelsForTheme(themeId?: unknown): readonly string[] {
  return ['自动', ...getNodeTheme(themeId).colorLabels];
}

function mixColor(hex: string, target: number, amount: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex || '');
  if (!m?.[1]) return hex;
  const n = Number.parseInt(m[1], 16);
  const mix = (c: number): number => Math.round(c + (target - c) * amount);
  const parts = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) =>
    `0${mix(c).toString(16)}`.slice(-2)
  );
  return `#${parts.join('')}`;
}

/** 向白色混合（0~1），用于子节点浅色卡片底色 */
export function tint(hex: string, amount: number): string {
  return mixColor(hex, 255, amount);
}

/** 向黑色混合（0~1），用于卡片文字前景色 */
export function shade(hex: string, amount: number): string {
  return mixColor(hex, 0, amount);
}

export function connectorStyle(value: unknown): ConnectorStyleId {
  const found = CONNECTOR_STYLES.find((s) => s.id === value);
  return found ? found.id : DEFAULT_CONNECTOR;
}

export function viewOrientation(value: unknown): ViewOrientation {
  const found = VIEW_ORIENTATIONS.find((v) => v.id === value);
  return found ? found.id : DEFAULT_VIEW_ORIENTATION;
}

const VERTICAL_CONNECTORS: readonly ConnectorStyleId[] = [
  'curve',
  'rounded',
  'orthogonal',
  'straight',
];
const HORIZONTAL_CONNECTORS: readonly ConnectorStyleId[] = ['rounded', 'orthogonal'];
const FISHBONE_CONNECTORS: readonly ConnectorStyleId[] = [];

export function allowedConnectorsForView(view: ViewOrientation): readonly ConnectorStyleId[] {
  if (view === 'horizontal') return HORIZONTAL_CONNECTORS;
  if (view === 'fishbone') return FISHBONE_CONNECTORS;
  return VERTICAL_CONNECTORS;
}

export function effectiveConnectorForView(view: ViewOrientation, style: unknown): ConnectorStyleId {
  if (view === 'horizontal') {
    return style === 'orthogonal' ? 'orthogonal' : 'rounded';
  }
  return connectorStyle(style);
}
