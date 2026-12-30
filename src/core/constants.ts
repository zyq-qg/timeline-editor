export const FORMAT = 'timeline-editor' as const;
export const VERSION = 4 as const;

export const UNDO_LIMIT = 100;
export const COALESCE_MS = 500;
export const MAX_EMBED_BYTES = 200 * 1024 * 1024;

export const CONFIRM_DELETE_OVER = 5;
export const DRAFT_DEBOUNCE_MS = 1000;
export const TOAST_MS = 3200;
export const UNDO_TOAST_MS = 6000;
export const WRITEBACK_TOAST_MS = 12000;

export const BRANCH_COLORS = [
  '#e8837e', // 珊瑚红
  '#f0a86a', // 杏橙
  '#f1cf7a', // 鹅黄
  '#8fc7a4', // 薄荷绿
  '#7fb4d6', // 天蓝
  '#b49bd4', // 淡紫
  '#e59bb8', // 粉
  '#9fc3c0', // 青灰
] as const;

export type BranchColor = (typeof BRANCH_COLORS)[number];

export const COLOR_CHOICES = ['', ...BRANCH_COLORS] as const;

export interface NodeThemeDef {
  readonly id: string;
  readonly label: string;
  readonly desc: string;
  readonly colors: readonly [string, string, string, string, string, string, string, string];
  readonly colorLabels: readonly [string, string, string, string, string, string, string, string];
}

export const NODE_THEMES = [
  {
    id: 'default',
    label: '经典柔和',
    desc: '温润均衡的经典八色，适合大多数时间轴',
    colors: BRANCH_COLORS,
    colorLabels: ['珊瑚红', '杏橙', '鹅黄', '薄荷绿', '天蓝', '淡紫', '粉', '青灰'],
  },
  {
    id: 'morandi',
    label: '莫兰迪雾灰',
    desc: '低饱和柔和灰调，适合历史、学术与档案梳理',
    colors: ['#d69e96', '#dbb494', '#dcd09e', '#a3bfa8', '#9ab3c6', '#b3a6c4', '#cfa8b8', '#a8bdbb'],
    colorLabels: ['雾玫瑰', '暖沙棕', '麦秆黄', '鼠尾草', '雾霾蓝', '灰薰衣草', '干枯玫瑰', '豆青灰'],
  },
  {
    id: 'ocean',
    label: '晴空海岸',
    desc: '清爽通透的蓝绿冷调，适合研发、产品与工程路线',
    colors: ['#6ec3d8', '#7ab2e8', '#85d1b8', '#92a8e5', '#76cfc7', '#a9b8d9', '#9ad49f', '#f2c47e'],
    colorLabels: ['晴空青', '海湾蓝', '碧海绿', '矢车菊蓝', '松石绿', '冰川灰蓝', '海藻绿', '暖阳砂金'],
  },
  {
    id: 'forest',
    label: '山林草木',
    desc: '自然沉稳的草木大地色，适合纪实、文化与自然脉络',
    colors: ['#88c498', '#a8cc7c', '#74bba8', '#d9bc78', '#e09f76', '#c9938b', '#9dbba6', '#b8b094'],
    colorLabels: ['新叶绿', '嫩苔绿', '竹青', '秋麦金', '陶土橙', '红杉木', '冷杉灰绿', '原木褐'],
  },
  {
    id: 'sunset',
    label: '暖阳秋叶',
    desc: '温暖明快的暖色组合，适合人物传记、叙事与活动策划',
    colors: ['#ef8a80', '#f4a46a', '#f3c96b', '#e898b0', '#d69ad8', '#e3ad8b', '#c4b87a', '#92c4b0'],
    colorLabels: ['晚霞红', '落日橙', '琥珀黄', '山茶粉', '暮光紫', '蜜桃杏', '橄榄金', '青玉绿'],
  },
  {
    id: 'vivid',
    label: '明快活力',
    desc: '鲜明高辨识度配色，适合汇报展示与头脑风暴',
    colors: ['#f47973', '#f79e52', '#f5cc57', '#6fd195', '#63b4f0', '#9d8df2', '#f085b6', '#5ec9c6'],
    colorLabels: ['亮珊瑚', '活力橙', '明黄', '翠绿', '晴天蓝', '鸢尾紫', '火龙果粉', '青碧'],
  },
] as const satisfies readonly NodeThemeDef[];

export type NodeThemeId = (typeof NODE_THEMES)[number]['id'];
export const DEFAULT_NODE_THEME: NodeThemeId = 'default';

export const CONNECTOR_STYLES = [
  { id: 'curve', label: '曲线' },
  { id: 'rounded', label: '圆角折线' },
  { id: 'orthogonal', label: '直角折线' },
  { id: 'straight', label: '斜折线' },
] as const;

export type ConnectorStyleId = (typeof CONNECTOR_STYLES)[number]['id'];
export const DEFAULT_CONNECTOR: ConnectorStyleId = 'curve';

export const LINK_TYPES = ['web', 'node', 'axis', 'file'] as const;
export type LinkType = (typeof LINK_TYPES)[number];

export const VIEW_ORIENTATIONS = [
  { id: 'vertical', label: '纵向' },
  { id: 'horizontal', label: '横向' },
  { id: 'fishbone', label: '鱼骨图' },
] as const;
export type ViewOrientation = (typeof VIEW_ORIENTATIONS)[number]['id'];
export const DEFAULT_VIEW_ORIENTATION: ViewOrientation = 'vertical';
export type AssetMode = 'embed' | 'path';
export type MediaKind = 'image' | 'video' | 'audio' | 'other';

export const PICKER_ID_PROJECT = 'timeline-editor-project';
export const PICKER_ID_WORKSPACE = 'timeline-editor-workspace';

export const PROJECT_FILE_NAME = 'timeline.json' as const;
export const PROJECTS_REGISTRY_FILE = 'projects.json' as const;

export const ASSET_STORAGE_POLICIES = ['threshold', 'ask', 'copy', 'link'] as const;
export type AssetStoragePolicy = (typeof ASSET_STORAGE_POLICIES)[number];
export const DEFAULT_ASSET_STORAGE_POLICY: AssetStoragePolicy = 'threshold';
export const DEFAULT_ASSET_THRESHOLD_MB = 50;

export const AUTH_PROMPT_POLICIES = ['ondemand', '24h', '7d', '30d', 'always'] as const;
export type AuthPromptPolicy = (typeof AUTH_PROMPT_POLICIES)[number];
export const DEFAULT_AUTH_PROMPT_POLICY: AuthPromptPolicy = 'ondemand';

export const UI_APPEARANCES = ['light', 'warm', 'dark'] as const;
export type UiAppearance = (typeof UI_APPEARANCES)[number];
export const DEFAULT_UI_APPEARANCE: UiAppearance = 'light';

export const GLOBAL_UNFILED_ID = 'unfiled:__global__' as const;
