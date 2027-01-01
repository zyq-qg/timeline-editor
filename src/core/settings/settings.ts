import * as v from 'valibot';
import {
  DEFAULT_ASSET_STORAGE_POLICY,
  DEFAULT_ASSET_THRESHOLD_MB,
  DEFAULT_AUTH_PROMPT_POLICY,
  DEFAULT_CONNECTOR,
  DEFAULT_NODE_THEME,
  DEFAULT_UI_APPEARANCE,
  DEFAULT_VIEW_ORIENTATION,
  type AssetStoragePolicy,
  type AuthPromptPolicy,
  type ConnectorStyleId,
  type NodeThemeId,
  type UiAppearance,
  type ViewOrientation,
} from '../constants.ts';
import { connectorStyle, nodeThemeId, viewOrientation } from '../utils/color.ts';
import { hasOwn, setOwn } from '../utils/format.ts';
import {
  SHORTCUT_ACTIONS,
  defaultShortcutBindings,
  validateShortcutBinding,
  type ShortcutActionId,
  type ShortcutBindings,
} from './shortcuts.ts';

export const SETTINGS_SCHEMA_VERSION = 1 as const;

export const TYPOGRAPHY_ROLES = ['ui', 'title', 'body', 'time'] as const;
export type TypographyRole = (typeof TYPOGRAPHY_ROLES)[number];

export const TYPOGRAPHY_ROLE_LABELS: Readonly<Record<TypographyRole, string>> = {
  ui: '界面',
  title: '标题',
  body: '正文',
  time: '时刻',
};

export interface TypographyRoleConfig {
  fontId: string;
  size: number;
  weight: number;
  lineHeight: number;
}

export type TypographyRolesMap = Record<TypographyRole, TypographyRoleConfig>;

export const DEFAULT_TYPOGRAPHY: Readonly<Record<TypographyRole, Readonly<TypographyRoleConfig>>> = {
  ui: { fontId: '', size: 14, weight: 400, lineHeight: 1.6 },
  title: { fontId: '', size: 14, weight: 600, lineHeight: 1.45 },
  body: { fontId: '', size: 12.5, weight: 400, lineHeight: 1.55 },
  time: { fontId: '', size: 12, weight: 400, lineHeight: 1.4 },
};

export const FONT_EXTENSIONS = ['woff2', 'woff', 'ttf', 'otf'] as const;
export type FontFormat = (typeof FONT_EXTENSIONS)[number];

export const FONT_MIME_MAP: Readonly<Record<FontFormat, string>> = {
  woff2: 'font/woff2',
  woff: 'font/woff',
  ttf: 'font/ttf',
  otf: 'font/otf',
};

export const FONT_CSS_FORMAT_MAP: Readonly<Record<FontFormat, string>> = {
  woff2: 'woff2',
  woff: 'woff',
  ttf: 'truetype',
  otf: 'opentype',
};

export const MAX_FONT_BYTES = 30 * 1024 * 1024;
export const MAX_FONTS = 60;
export const DEFAULT_FONT_STACK =
  '"Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", system-ui, sans-serif';

export interface FontEntry {
  id: string;
  file: string;
  name: string;
  format: FontFormat;
  size: number;
  hash: string;
  createdAt: string;
}

export interface OnboardingSettings {
  helpSeen: boolean;
}

export const MAX_SPLIT_PANES_HARD = 6;
export const MAX_MULTI_WINDOWS_HARD = 6;

/** 根据当前视口宽度推荐默认分屏上限（<=820 禁用分屏，大屏最多自动推荐 4 格，可手动放宽到 6） */
export function recommendedSplitMaxPanes(viewportWidth: number): number {
  const w = Number.isFinite(viewportWidth) ? viewportWidth : 1280;
  if (w <= 820) return 1;
  if (w < 1280) return 2;
  if (w < 1920) return 3;
  return 4;
}

/** 根据屏幕分辨率与扩展屏状态推荐默认多窗口总数上限（含主窗口，默认 2~4，可手动放宽到 6） */
export function recommendedMultiWindowCap(screenWidth: number, isExtended = false): number {
  const w = Number.isFinite(screenWidth) ? screenWidth : 1440;
  if (isExtended || w >= 2560) return 4;
  if (w >= 1440) return 3;
  return 2;
}

/** 解析当前生效的分屏窗格上限（0 表示按视口宽度自动推荐） */
export function resolveEffectiveSplitCap(configured: number, viewportWidth: number): number {
  if (!Number.isFinite(configured) || configured <= 0) {
    return recommendedSplitMaxPanes(viewportWidth);
  }
  return Math.max(1, Math.min(MAX_SPLIT_PANES_HARD, Math.round(configured)));
}

/** 解析当前生效的多窗口总数上限（含主窗口；0 表示按屏幕分辨率自动推荐） */
export function resolveEffectiveWindowCap(
  configured: number,
  screenWidth: number,
  isExtended = false,
): number {
  if (!Number.isFinite(configured) || configured <= 0) {
    return recommendedMultiWindowCap(screenWidth, isExtended);
  }
  return Math.max(1, Math.min(MAX_MULTI_WINDOWS_HARD, Math.round(configured)));
}

export interface PreferencesSettings {
  autoSave: boolean;
  defaultView: ViewOrientation;
  defaultConnector: ConnectorStyleId;
  defaultTheme: NodeThemeId;
  assetStoragePolicy: AssetStoragePolicy;
  assetThresholdMb: number;
  authPromptPolicy: AuthPromptPolicy;
  appearance: UiAppearance;
  canvasGrid: boolean;
  /** 分屏窗格上限（0 = 按屏幕宽度自动推荐，1..6 为手动固定上限） */
  splitMaxPanes: number;
  /** 多窗口总数上限（含主窗口；0 = 按屏幕分辨率自动推荐，1..6 为手动固定上限） */
  multiWindowMaxCount: number;
}

export const DEFAULT_PREFERENCES: Readonly<PreferencesSettings> = {
  autoSave: true,
  defaultView: DEFAULT_VIEW_ORIENTATION,
  defaultConnector: DEFAULT_CONNECTOR,
  defaultTheme: DEFAULT_NODE_THEME,
  assetStoragePolicy: DEFAULT_ASSET_STORAGE_POLICY,
  assetThresholdMb: DEFAULT_ASSET_THRESHOLD_MB,
  authPromptPolicy: DEFAULT_AUTH_PROMPT_POLICY,
  appearance: DEFAULT_UI_APPEARANCE,
  canvasGrid: false,
  splitMaxPanes: 0,
  multiWindowMaxCount: 0,
};

export interface AppSettings {
  schemaVersion: typeof SETTINGS_SCHEMA_VERSION;
  shortcuts: ShortcutBindings;
  typography: {
    roles: TypographyRolesMap;
  };
  fonts: FontEntry[];
  onboarding: OnboardingSettings;
  preferences: PreferencesSettings;
}

export interface PrintTypographyPt {
  title: string;
  body: string;
  time: string;
  titleWeight: number;
  bodyWeight: number;
  timeWeight: number;
  titleLineHeight: number;
  bodyLineHeight: number;
  timeLineHeight: number;
}

/** 当 settings.json 损坏或顶层非对象时抛出，供 workspace 层识别且绝不覆盖坏文件 */
export class InvalidSettingsError extends Error {
  readonly code = 'INVALID_SETTINGS' as const;

  constructor(message: string) {
    super(message);
    this.name = 'InvalidSettingsError';
  }
}

const PlainObjectSchema = v.custom<Record<string, unknown>>(
  (input) => typeof input === 'object' && input !== null && !Array.isArray(input),
  'settings.json 顶层必须是 JSON 对象'
);

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return v.safeParse(PlainObjectSchema, val).success;
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function normalizeRole(
  raw: unknown,
  fallback: Readonly<TypographyRoleConfig>
): TypographyRoleConfig {
  const obj = isPlainObject(raw) ? raw : {};
  return {
    fontId: typeof obj.fontId === 'string' ? obj.fontId : '',
    size: clampNumber(obj.size, 8, 72, fallback.size),
    weight: Math.round(clampNumber(obj.weight, 100, 900, fallback.weight)),
    lineHeight: clampNumber(obj.lineHeight, 1, 3, fallback.lineHeight),
  };
}

export function isAllowedFontFormat(value: string): value is FontFormat {
  return (FONT_EXTENSIONS as readonly string[]).includes(value);
}

function normalizeFonts(raw: unknown): FontEntry[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: FontEntry[] = [];

  for (const item of raw) {
    if (out.length >= MAX_FONTS) break;
    if (!isPlainObject(item)) continue;
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    const file = typeof item.file === 'string' ? item.file.trim() : '';
    if (!id || !file || seen.has(id)) continue;
    if (/[\\/:]|\.\./.test(file)) continue;
    const format = typeof item.format === 'string' ? item.format.toLowerCase() : '';
    if (!isAllowedFontFormat(format)) continue;
    const size = Math.max(0, Math.round(Number(item.size) || 0));
    if (size > MAX_FONT_BYTES) continue;

    seen.add(id);
    out.push({
      id,
      file,
      name: typeof item.name === 'string' && item.name.trim() ? item.name.trim() : file,
      format,
      size,
      hash: typeof item.hash === 'string' ? item.hash : '',
      createdAt: typeof item.createdAt === 'string' ? item.createdAt : '',
    });
  }

  return out;
}

export function defaultTypography(): TypographyRolesMap {
  return {
    ui: { ...DEFAULT_TYPOGRAPHY.ui },
    title: { ...DEFAULT_TYPOGRAPHY.title },
    body: { ...DEFAULT_TYPOGRAPHY.body },
    time: { ...DEFAULT_TYPOGRAPHY.time },
  };
}

export function defaultAppSettings(): AppSettings {
  return {
    schemaVersion: SETTINGS_SCHEMA_VERSION,
    shortcuts: defaultShortcutBindings(),
    typography: { roles: defaultTypography() },
    fonts: [],
    onboarding: { helpSeen: false },
    preferences: { ...DEFAULT_PREFERENCES },
  };
}

/**
 * 计算打印 / PDF 排版用的 pt 字号、字重与行高。
 * 与旧版公式严格一致：
 *   title: 11.5 * size / 14 pt
 *   body:  11   * size / 12.5 pt
 *   time:  9.5  * size / 12 pt
 */
export function computePrintTypographyPt(
  roles?: Partial<Record<TypographyRole, Partial<TypographyRoleConfig>>>
): PrintTypographyPt {
  const title = normalizeRole(roles?.title, DEFAULT_TYPOGRAPHY.title);
  const body = normalizeRole(roles?.body, DEFAULT_TYPOGRAPHY.body);
  const time = normalizeRole(roles?.time, DEFAULT_TYPOGRAPHY.time);

  return {
    title: `${((11.5 * title.size) / DEFAULT_TYPOGRAPHY.title.size).toFixed(2)}pt`,
    body: `${((11 * body.size) / DEFAULT_TYPOGRAPHY.body.size).toFixed(2)}pt`,
    time: `${((9.5 * time.size) / DEFAULT_TYPOGRAPHY.time.size).toFixed(2)}pt`,
    titleWeight: title.weight,
    bodyWeight: body.weight,
    timeWeight: time.weight,
    titleLineHeight: title.lineHeight,
    bodyLineHeight: body.lineHeight,
    timeLineHeight: time.lineHeight,
  };
}

/** 规范化任意原始对象为合法的 AppSettings */
export function normalizeAppSettings(raw: unknown): AppSettings {
  const base = defaultAppSettings();
  const obj = isPlainObject(raw) ? raw : {};

  // 1. shortcuts（防止手改 settings.json 绕过保留键、全局修饰键、别名占用与重复绑定校验）
  const shortcuts = base.shortcuts;
  if (isPlainObject(obj.shortcuts)) {
    const rawShortcuts = obj.shortcuts;
    const accepted: Partial<Record<ShortcutActionId, string | null>> = {};

    // 第一遍：先固定未显式修改的默认绑定及显式清空项，避免非法输入挤掉未改动的默认项
    for (const action of SHORTCUT_ACTIONS) {
      if (!hasOwn(rawShortcuts, action.id)) {
        setOwn(accepted as Record<string, string | null>, action.id, action.defaultKey);
        continue;
      }
      const value = rawShortcuts[action.id];
      if (value === null || value === '') {
        setOwn(accepted as Record<string, string | null>, action.id, null);
      }
    }

    // 第二遍：逐个校验显式提供的非空绑定；不合法或冲突时回退默认绑定（默认亦冲突则置 null）
    for (const action of SHORTCUT_ACTIONS) {
      if (!hasOwn(rawShortcuts, action.id)) continue;
      const value = rawShortcuts[action.id];
      if (value === null || value === '') continue;

      const check =
        typeof value === 'string'
          ? validateShortcutBinding(action.id, value, accepted)
          : ({ ok: false } as const);
      if (check.ok && check.combo !== null) {
        setOwn(accepted as Record<string, string | null>, action.id, check.combo);
      } else {
        const fallbackCheck = validateShortcutBinding(action.id, action.defaultKey, accepted);
        setOwn(
          accepted as Record<string, string | null>,
          action.id,
          fallbackCheck.ok ? action.defaultKey : null
        );
      }
    }

    for (const action of SHORTCUT_ACTIONS) {
      const resolved = hasOwn(accepted, action.id) ? (accepted[action.id] ?? null) : null;
      setOwn(shortcuts as Record<string, string | null>, action.id, resolved);
    }
  }

  // 2. typography
  const rawTypo = isPlainObject(obj.typography) ? obj.typography : {};
  const rawRoles = isPlainObject(rawTypo.roles) ? rawTypo.roles : rawTypo;
  const roles = {} as TypographyRolesMap;
  for (const role of TYPOGRAPHY_ROLES) {
    setOwn(
      roles as Record<string, TypographyRoleConfig>,
      role,
      normalizeRole(hasOwn(rawRoles, role) ? rawRoles[role] : undefined, DEFAULT_TYPOGRAPHY[role])
    );
  }

  // 3. onboarding
  const rawOnboarding = isPlainObject(obj.onboarding) ? obj.onboarding : {};

  // 4. preferences
  const rawPref = isPlainObject(obj.preferences) ? obj.preferences : {};

  return {
    schemaVersion: SETTINGS_SCHEMA_VERSION,
    shortcuts,
    typography: { roles },
    fonts: normalizeFonts(obj.fonts),
    onboarding: {
      helpSeen: rawOnboarding.helpSeen === true,
    },
    preferences: {
      autoSave:
        typeof rawPref.autoSave === 'boolean' ? rawPref.autoSave : DEFAULT_PREFERENCES.autoSave,
      defaultView: viewOrientation(rawPref.defaultView),
      defaultConnector: connectorStyle(rawPref.defaultConnector),
      defaultTheme: nodeThemeId(rawPref.defaultTheme),
      assetStoragePolicy:
        rawPref.assetStoragePolicy === 'threshold' ||
        rawPref.assetStoragePolicy === 'ask' ||
        rawPref.assetStoragePolicy === 'copy' ||
        rawPref.assetStoragePolicy === 'link'
          ? rawPref.assetStoragePolicy
          : DEFAULT_PREFERENCES.assetStoragePolicy,
      assetThresholdMb: Math.round(clampNumber(rawPref.assetThresholdMb, 1, 2048, DEFAULT_PREFERENCES.assetThresholdMb)),
      authPromptPolicy:
        rawPref.authPromptPolicy === 'ondemand' ||
        rawPref.authPromptPolicy === '24h' ||
        rawPref.authPromptPolicy === '7d' ||
        rawPref.authPromptPolicy === '30d' ||
        rawPref.authPromptPolicy === 'always'
          ? rawPref.authPromptPolicy
          : DEFAULT_PREFERENCES.authPromptPolicy,
      appearance:
        rawPref.appearance === 'light' ||
        rawPref.appearance === 'warm' ||
        rawPref.appearance === 'dark'
          ? rawPref.appearance
          : DEFAULT_PREFERENCES.appearance,
      canvasGrid:
        typeof rawPref.canvasGrid === 'boolean'
          ? rawPref.canvasGrid
          : DEFAULT_PREFERENCES.canvasGrid,
      splitMaxPanes: Math.round(
        clampNumber(rawPref.splitMaxPanes, 0, MAX_SPLIT_PANES_HARD, DEFAULT_PREFERENCES.splitMaxPanes),
      ),
      multiWindowMaxCount: Math.round(
        clampNumber(
          rawPref.multiWindowMaxCount,
          0,
          MAX_MULTI_WINDOWS_HARD,
          DEFAULT_PREFERENCES.multiWindowMaxCount,
        ),
      ),
    },
  };
}

/**
 * 解析并规范化 settings.json 文本。
 * JSON 损坏或顶层非对象时抛出 `InvalidSettingsError`（`code = 'INVALID_SETTINGS'`），
 * 绝不吞错回退为默认值，供 workspace 层识别并避免覆盖用户的坏文件。
 */
export function parseAppSettingsJson(jsonText: string): AppSettings {
  const cleaned = typeof jsonText === 'string' ? jsonText.replace(/^\uFEFF/, '') : '';
  if (!cleaned.trim()) {
    throw new InvalidSettingsError('应用设置文件（settings.json）为空或内容无效');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new InvalidSettingsError('应用设置文件（settings.json）不是有效的 JSON，已保留原文件未覆盖');
  }

  if (!isPlainObject(parsed)) {
    throw new InvalidSettingsError('应用设置文件（settings.json）顶层结构必须是对象，已保留原文件未覆盖');
  }

  return normalizeAppSettings(parsed);
}

/** 序列化为规范化、UTF-8 2 空格缩进的 JSON 文本 */
export function serializeAppSettings(settings: AppSettings): string {
  return JSON.stringify(normalizeAppSettings(settings), null, 2);
}
