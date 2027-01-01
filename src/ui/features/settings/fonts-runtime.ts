import {
  DEFAULT_FONT_STACK,
  DEFAULT_TYPOGRAPHY,
  FONT_CSS_FORMAT_MAP,
  FONT_MIME_MAP,
  MAX_FONTS,
  MAX_FONT_BYTES,
  TYPOGRAPHY_ROLES,
  computePrintTypographyPt,
  defaultTypography,
  isAllowedFontFormat,
  type AppSettings,
  type FontEntry,
  type FontFormat,
  type TypographyRole,
  type TypographyRoleConfig,
} from '../../../core/index.ts';
import {
  deleteCachedFont,
  getCachedFont,
  putCachedFont,
} from '../../../platform/workspace-db.ts';
import type { ToastApi } from '../../types.ts';
import type { WorkspaceManager } from './workspace.ts';

export type FontLoadState =
  | { state: 'loaded'; format: string; from: 'cache' | 'root' | 'upload' | 'local' }
  | { state: 'missing'; error: string }
  | { state: 'loading' };

export interface FontUploadIssue {
  name: string;
  reason: string;
}

export interface FontUploadBatchResult {
  added: FontEntry[];
  skipped: FontUploadIssue[];
  errors: FontUploadIssue[];
}

export interface FontsRuntimeOptions {
  workspace: WorkspaceManager;
  toast: ToastApi;
  /** 排版变量应用完成后回调（用于通知画布重测卡片与连接线） */
  onTypographyApplied?: () => void;
  /** 字体状态或排版变化监听 */
  onChange?: () => void;
}

export interface FontsRuntime {
  init(): void;
  refresh(settings?: AppSettings): Promise<void>;
  ready(): Promise<void>;
  applyTypographyCssVars(settings?: AppSettings): void;
  getFontFamilyForRole(role: TypographyRole): string;
  getEffectiveRoleConfig(role: TypographyRole): TypographyRoleConfig;
  cssForFamilies(families: readonly string[]): string;
  uploadFontFile(file: File): Promise<FontEntry>;
  uploadFiles(files: Iterable<File> | ArrayLike<File>): Promise<FontUploadBatchResult>;
  uploadLocalFontFile(file: File): Promise<FontEntry>;
  uploadLocalFiles(files: Iterable<File> | ArrayLike<File>): Promise<FontUploadBatchResult>;
  isLocalFont(id: string): boolean;
  renameFont(id: string, name: string): Promise<boolean>;
  deleteFont(id: string): Promise<boolean>;
  setRole(role: TypographyRole, patch: Partial<TypographyRoleConfig>): Promise<boolean>;
  resetRole(role: TypographyRole): Promise<boolean>;
  resetTypography(): Promise<boolean>;
  getStatus(id: string): FontLoadState;
  subscribe(listener: () => void): () => void;
  readonly localFonts: readonly FontEntry[];
  readonly loadedIds: string[];
  readonly missingIds: string[];
}

interface LoadedFontRecord {
  face: FontFace;
  bytes: Uint8Array;
  hash: string;
  format: string;
  from: 'cache' | 'root' | 'upload' | 'local';
}

const LOCAL_FONTS_STORAGE_KEY = 'timeline-editor.localFonts';
const LOCAL_TYPO_STORAGE_KEY = 'timeline-editor.localTypography';

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr32(x: number, n: number): number {
  return (x >>> n) | (x << (32 - n));
}

/** 零依赖纯 TS 标准 SHA-256（FIPS 180-4），用于在局域网 http:// 非安全上下文中与 crypto.subtle 产生完全一致的摘要 */
export function sha256Hex(bytes: Uint8Array): string {
  const len = bytes.length;
  const totalLen = ((len + 9 + 63) >> 6) << 6;
  const padded = new Uint8Array(totalLen);
  padded.set(bytes);
  padded[len] = 0x80;
  const view = new DataView(padded.buffer);
  const bitLenHi = Math.floor((len * 8) / 0x100000000);
  const bitLenLo = (len * 8) >>> 0;
  view.setUint32(totalLen - 8, bitLenHi, false);
  view.setUint32(totalLen - 4, bitLenLo, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let offset = 0; offset < totalLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const w15 = w[i - 15]!;
      const w2 = w[i - 2]!;
      const s0 = rotr32(w15, 7) ^ rotr32(w15, 18) ^ (w15 >>> 3);
      const s1 = rotr32(w2, 17) ^ rotr32(w2, 19) ^ (w2 >>> 10);
      w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr32(e, 6) ^ rotr32(e, 11) ^ rotr32(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i]! + w[i]!) >>> 0;
      const S0 = rotr32(a, 2) ^ rotr32(a, 13) ^ rotr32(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((n) => n.toString(16).padStart(8, '0'))
    .join('');
}

function loadLocalFontsFromStorage(): FontEntry[] {
  try {
    const raw = globalThis.localStorage?.getItem(LOCAL_FONTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const out: FontEntry[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const r = item as Record<string, unknown>;
      const id = typeof r.id === 'string' ? r.id : '';
      const file = typeof r.file === 'string' ? r.file : '';
      const name = typeof r.name === 'string' ? r.name : '';
      const fmt = typeof r.format === 'string' ? r.format : '';
      if (!id || !file || !name || !isAllowedFontFormat(fmt)) continue;
      out.push({
        id,
        file,
        name,
        format: fmt,
        size: typeof r.size === 'number' && Number.isFinite(r.size) ? r.size : 0,
        hash: typeof r.hash === 'string' ? r.hash : '',
        createdAt: typeof r.createdAt === 'string' ? r.createdAt : new Date().toISOString(),
      });
    }
    return out;
  } catch {
    return [];
  }
}

function saveLocalFontsToStorage(entries: readonly FontEntry[]): void {
  try {
    globalThis.localStorage?.setItem(LOCAL_FONTS_STORAGE_KEY, JSON.stringify(entries));
  } catch {
    /* 隐私模式降级为内存 */
  }
}

function loadLocalTypoFromStorage(): Partial<Record<TypographyRole, Partial<TypographyRoleConfig>>> {
  try {
    const raw = globalThis.localStorage?.getItem(LOCAL_TYPO_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Partial<Record<TypographyRole, Partial<TypographyRoleConfig>>> = {};
    for (const role of TYPOGRAPHY_ROLES) {
      const v = (parsed as Record<string, unknown>)[role];
      if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
      const rec = v as Record<string, unknown>;
      const entry: Partial<TypographyRoleConfig> = {};
      if (typeof rec.fontId === 'string') entry.fontId = rec.fontId;
      if (typeof rec.size === 'number' && Number.isFinite(rec.size)) entry.size = rec.size;
      if (typeof rec.weight === 'number' && Number.isFinite(rec.weight)) entry.weight = rec.weight;
      if (typeof rec.lineHeight === 'number' && Number.isFinite(rec.lineHeight)) entry.lineHeight = rec.lineHeight;
      if (Object.keys(entry).length > 0) out[role] = entry;
    }
    return out;
  } catch {
    return {};
  }
}

function saveLocalTypoToStorage(
  map: Partial<Record<TypographyRole, Partial<TypographyRoleConfig>>>
): void {
  try {
    if (Object.keys(map).length === 0) {
      globalThis.localStorage?.removeItem(LOCAL_TYPO_STORAGE_KEY);
    } else {
      globalThis.localStorage?.setItem(LOCAL_TYPO_STORAGE_KEY, JSON.stringify(map));
    }
  } catch {
    /* 隐私模式降级为内存 */
  }
}

interface RemovableDirHandle extends FileSystemDirectoryHandle {
  removeEntry(name: string, options?: { recursive?: boolean }): Promise<void>;
}

/** 计算字体 ID 对应的唯一 CSS font-family 名称 */
export function fontFamilyOf(id: string): string {
  return `TLFont_${String(id).replace(/[^a-zA-Z0-9_]/g, '_')}`;
}

export function fontFormatOfName(name: string): string {
  const m = /\.([a-zA-Z0-9]+)$/.exec(String(name || ''));
  return m?.[1] ? m[1].toLowerCase() : '';
}

function baseName(name: string): string {
  return String(name || '').replace(/\.[^.]+$/, '');
}

/** 清理文件名中的非法字符并限制长度 */
export function sanitizeFontFileName(name: string): string {
  let s = String(name || '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .replace(/^\.+/, '')
    .trim();
  if (!s) s = 'font';
  const ext = fontFormatOfName(s);
  const stem = baseName(s).slice(0, 80) || 'font';
  return stem + (ext ? `.${ext}` : '');
}

function uniqueFileName(desired: string, existingFiles: readonly string[]): string {
  const ext = fontFormatOfName(desired);
  const stem = ext ? desired.slice(0, -(ext.length + 1)) : desired;
  const used = new Set(existingFiles.map((f) => f.toLowerCase()));
  let candidate = desired;
  let n = 2;
  while (used.has(candidate.toLowerCase())) {
    candidate = `${stem}-${n}${ext ? `.${ext}` : ''}`;
    n += 1;
  }
  return candidate;
}

export function formatFontBytes(bytes: number): string {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

function toHex(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    const b = bytes[i] ?? 0;
    out += b.toString(16).padStart(2, '0');
  }
  return out;
}

/** 计算 SHA-256 十六进制哈希；无 crypto.subtle（如局域网 http:// 非安全上下文）时回退至零依赖纯 TS SHA-256，确保跨端摘要完全一致 */
export async function hashFontBytes(bytes: Uint8Array): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle && typeof crypto.subtle.digest === 'function') {
      const buf = new Uint8Array(bytes).buffer;
      const digest = await crypto.subtle.digest('SHA-256', buf);
      return toHex(digest);
    }
  } catch {
    /* 非安全上下文或受限运行时回退到纯 TS SHA-256 */
  }
  return sha256Hex(bytes);
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    const slice = bytes.subarray(i, i + chunk);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function getErrorName(err: unknown): string {
  if (err && typeof err === 'object' && 'name' in err) {
    return String((err as { name?: unknown }).name ?? '');
  }
  return '';
}

function getErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err ?? '字体操作失败');
}

function makeId(prefix = 'ft'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/** 创建全局字体库与四角色排版运行时（支持主机共享字体 + 客户端本机私有字体） */
export function createFontsRuntime(opts: FontsRuntimeOptions): FontsRuntime {
  const { workspace, toast, onTypographyApplied, onChange } = opts;

  const loaded = new Map<string, LoadedFontRecord>();
  const missing = new Map<string, string>();
  const listeners = new Set<() => void>();

  let localFonts: FontEntry[] = loadLocalFontsFromStorage();
  let localTypo: Partial<Record<TypographyRole, Partial<TypographyRoleConfig>>> = loadLocalTypoFromStorage();
  let currentSettings: AppSettings = workspace.getSettings();
  let lastKey = '';
  let refreshSeq = 0;
  let refreshPromise: Promise<void> = Promise.resolve();
  let warnedSig = '';
  let inited = false;

  function isLocalFont(id: string): boolean {
    return Boolean(id && localFonts.some((f) => f.id === id));
  }

  function getEffectiveRoleConfig(role: TypographyRole): TypographyRoleConfig {
    const roles = currentSettings.typography?.roles ?? defaultTypography();
    const base = roles[role] ?? DEFAULT_TYPOGRAPHY[role];
    const override = localTypo[role];
    if (!override) return base;
    const overrideFontId =
      typeof override.fontId === 'string' && isLocalFont(override.fontId)
        ? override.fontId
        : undefined;
    return {
      fontId: overrideFontId ?? base.fontId,
      size: override.size ?? base.size,
      weight: override.weight ?? base.weight,
      lineHeight: override.lineHeight ?? base.lineHeight,
    };
  }

  function emitChange(): void {
    if (onChange) {
      try {
        onChange();
      } catch (err) {
        console.warn('[fonts] onChange error:', err);
      }
    }
    for (const listener of Array.from(listeners)) {
      try {
        listener();
      } catch (err) {
        console.warn('[fonts] listener error:', err);
      }
    }
  }

  function unload(id: string): void {
    const cur = loaded.get(id);
    if (!cur) return;
    try {
      document.fonts.delete(cur.face);
    } catch {
      /* 忽略 */
    }
    loaded.delete(id);
  }

  async function loadFontFace(id: string, bytes: Uint8Array): Promise<FontFace> {
    const family = fontFamilyOf(id);
    const bufferCopy = new Uint8Array(bytes).buffer;
    let face: FontFace;
    try {
      face = new FontFace(family, bufferCopy);
    } catch {
      throw new Error('浏览器无法解析这个字体文件');
    }
    try {
      const readyFace = await face.load();
      document.fonts.add(readyFace);
      return readyFace;
    } catch {
      throw new Error('不是有效的字体文件，或浏览器不支持这个字体格式');
    }
  }

  function getFontFamilyForRole(role: TypographyRole): string {
    const cfg = getEffectiveRoleConfig(role);
    if (cfg && cfg.fontId && loaded.has(cfg.fontId)) {
      return `"${fontFamilyOf(cfg.fontId)}", ${DEFAULT_FONT_STACK}`;
    }
    return DEFAULT_FONT_STACK;
  }

  function applyTypographyCssVars(settings?: AppSettings): void {
    currentSettings = settings ?? currentSettings ?? workspace.getSettings();
    const rootStyle = document.documentElement.style;
    const effectiveRoles = {} as Record<TypographyRole, TypographyRoleConfig>;

    for (const role of TYPOGRAPHY_ROLES) {
      const cfg = getEffectiveRoleConfig(role);
      effectiveRoles[role] = cfg;
      const family = getFontFamilyForRole(role);
      const size = `${cfg.size}px`;
      const weight = String(cfg.weight);
      const line = String(cfg.lineHeight);

      // 简写变量（--ui-* / --title-* / --body-* / --time-*）
      rootStyle.setProperty(`--${role}-font`, family);
      rootStyle.setProperty(`--${role}-size`, size);
      rootStyle.setProperty(`--${role}-weight`, weight);
      rootStyle.setProperty(`--${role}-line`, line);

      // 兼容别名（--typo-*）
      rootStyle.setProperty(`--typo-${role}-font`, family);
      rootStyle.setProperty(`--typo-${role}-size`, size);
      rootStyle.setProperty(`--typo-${role}-weight`, weight);
      rootStyle.setProperty(`--typo-${role}-line`, line);
    }

    const pt = computePrintTypographyPt(effectiveRoles);
    rootStyle.setProperty('--print-title-size', pt.title);
    rootStyle.setProperty('--print-title-weight', String(pt.titleWeight));
    rootStyle.setProperty('--print-title-line', String(pt.titleLineHeight));
    rootStyle.setProperty('--print-body-size', pt.body);
    rootStyle.setProperty('--print-body-weight', String(pt.bodyWeight));
    rootStyle.setProperty('--print-body-line', String(pt.bodyLineHeight));
    rootStyle.setProperty('--print-time-size', pt.time);
    rootStyle.setProperty('--print-time-weight', String(pt.timeWeight));
    rootStyle.setProperty('--print-time-line', String(pt.timeLineHeight));

    onTypographyApplied?.();
  }

  function cssForFamilies(families: readonly string[]): string {
    const joined = families.join(' ');
    let out = '';
    for (const [id, entry] of loaded.entries()) {
      const family = fontFamilyOf(id);
      if (!joined.includes(family)) continue;
      const fmt: FontFormat | null = isAllowedFontFormat(entry.format) ? entry.format : null;
      const cssFmt = fmt ? FONT_CSS_FORMAT_MAP[fmt] : 'truetype';
      const mime = fmt ? FONT_MIME_MAP[fmt] : 'application/octet-stream';
      const b64 = bytesToBase64(entry.bytes);
      out += `@font-face{font-family:"${family}";src:url(data:${mime};base64,${b64}) format("${cssFmt}");font-weight:100 900;font-style:normal;}`;
    }
    return out;
  }

  async function restoreFromCacheOne(font: FontEntry): Promise<boolean> {
    const existing = loaded.get(font.id);
    if (existing && existing.hash === font.hash && existing.face.status === 'loaded') {
      return true;
    }
    const cached = await getCachedFont(font.id);
    if (!cached || !cached.bytes.length) return false;
    if (font.hash && cached.hash !== font.hash) return false;
    try {
      if (existing) unload(font.id);
      const face = await loadFontFace(font.id, cached.bytes);
      loaded.set(font.id, {
        face,
        bytes: cached.bytes,
        hash: font.hash || cached.hash,
        format: font.format,
        from: 'cache',
      });
      missing.delete(font.id);
      return true;
    } catch {
      unload(font.id);
      return false;
    }
  }

  async function verifyFromRootOne(font: FontEntry): Promise<void> {
    if (workspace.status !== 'ready') return;
    if (workspace.isServerManaged) {
      try {
        const res = await fetch(`/api/fonts/${encodeURIComponent(font.file)}`, { credentials: 'include' });
        if (!res.ok) throw new Error(`服务端找不到字体文件 fonts/${font.file}`);
        const bytes = new Uint8Array(await res.arrayBuffer());
        const actualHash = await hashFontBytes(bytes);
        if (font.hash && actualHash !== font.hash) {
          throw new Error(`字体「${font.name}」文件与清单 SHA-256 哈希不符`);
        }
        const existing = loaded.get(font.id);
        if (!existing || existing.hash !== actualHash || existing.face.status !== 'loaded') {
          if (existing) unload(font.id);
          const face = await loadFontFace(font.id, bytes);
          loaded.set(font.id, {
            face,
            bytes,
            hash: font.hash || actualHash,
            format: font.format,
            from: 'root',
          });
        } else if (existing.from === 'cache') {
          loaded.set(font.id, { ...existing, bytes, from: 'root' });
        }
        missing.delete(font.id);
        await putCachedFont({
          id: font.id,
          bytes,
          hash: font.hash || actualHash,
          format: font.format,
          name: font.name,
        });
      } catch (err) {
        unload(font.id);
        missing.set(font.id, getErrorMessage(err) || `字体「${font.name}」无法加载`);
      }
      return;
    }
    const dir = workspace.getHandle();
    if (!dir) return;

    try {
      const fontsDir = await dir.getDirectoryHandle('fonts', { create: false });
      const fh = await fontsDir.getFileHandle(font.file);
      const file = await fh.getFile();
      const bytes = new Uint8Array(await file.arrayBuffer());
      const actualHash = await hashFontBytes(bytes);

      if (font.hash && actualHash !== font.hash) {
        throw new Error(`字体「${font.name}」文件与清单 SHA-256 哈希不符`);
      }

      const existing = loaded.get(font.id);
      if (!existing || existing.hash !== actualHash || existing.face.status !== 'loaded') {
        if (existing) unload(font.id);
        const face = await loadFontFace(font.id, bytes);
        loaded.set(font.id, {
          face,
          bytes,
          hash: font.hash || actualHash,
          format: font.format,
          from: 'root',
        });
      } else if (existing.from === 'cache') {
        loaded.set(font.id, { ...existing, bytes, from: 'root' });
      }

      missing.delete(font.id);
      await putCachedFont({
        id: font.id,
        bytes,
        hash: font.hash || actualHash,
        format: font.format,
        name: font.name,
      });
    } catch (err) {
      unload(font.id);
      missing.set(font.id, getErrorMessage(err) || `字体「${font.name}」无法加载`);
    }
  }

  const rootHandleIds = new WeakMap<object, number>();
  let nextRootHandleId = 1;
  function rootIdentityKey(): string {
    if (workspace.isServerManaged) return 'server';
    const handle = workspace.getHandle();
    if (!handle || typeof handle !== 'object') return 'none';
    let id = rootHandleIds.get(handle);
    if (!id) {
      id = nextRootHandleId++;
      rootHandleIds.set(handle, id);
    }
    return `h:${id}`;
  }

  function manifestKey(settings: AppSettings): string {
    return `${JSON.stringify(settings.fonts)}|${JSON.stringify(localFonts)}|${workspace.status}|${rootIdentityKey()}`;
  }

  function refresh(nextSettings?: AppSettings): Promise<void> {
    currentSettings = nextSettings ?? currentSettings ?? workspace.getSettings();
    const key = manifestKey(currentSettings);
    if (key === lastKey) return refreshPromise;
    lastKey = key;

    const seq = ++refreshSeq;
    const manifest = currentSettings.fonts;
    const validIds = new Set<string>([
      ...manifest.map((f) => f.id),
      ...localFonts.map((f) => f.id),
    ]);

    for (const id of Array.from(loaded.keys())) {
      if (!validIds.has(id)) {
        unload(id);
        missing.delete(id);
      }
    }
    for (const id of Array.from(missing.keys())) {
      if (!validIds.has(id)) {
        missing.delete(id);
      }
    }

    const isRootReady = workspace.status === 'ready' && (workspace.isServerManaged || workspace.getHandle() !== null);

    refreshPromise = (async () => {
      // 第一阶段：从本机 IndexedDB font-cache 快速恢复全局字体与本机私有字体
      await Promise.all([
        ...manifest.map((font) => restoreFromCacheOne(font)),
        ...localFonts.map(async (font) => {
          const ok = await restoreFromCacheOne(font);
          if (ok) {
            const rec = loaded.get(font.id);
            if (rec) loaded.set(font.id, { ...rec, from: 'local' });
          } else if (!loaded.has(font.id)) {
            missing.set(font.id, '本机字体缓存缺失，请重新选择该字体文件');
          }
        }),
      ]);
      if (seq !== refreshSeq) return;
      applyTypographyCssVars(currentSettings);

      // 第二阶段：工作空间 ready 后从根目录/服务端 fonts/ 读取并核对 SHA-256 哈希
      if (isRootReady) {
        await Promise.all(manifest.map((font) => verifyFromRootOne(font)));
      } else {
        for (const font of manifest) {
          if (!loaded.has(font.id)) {
            missing.set(font.id, '字体文件未缓存，等待授权应用根目录后加载');
          }
        }
      }

      if (seq !== refreshSeq) return;
      applyTypographyCssVars(currentSettings);

      const missCount = manifest.filter((f) => missing.has(f.id)).length;
      if (missCount > 0 && isRootReady && warnedSig !== key) {
        warnedSig = key;
        toast.show(
          `有 ${missCount} 个字体缺失、损坏或校验不符，已回退默认字体；可到「设置 → 字体」查看`,
          { kind: 'warn' }
        );
      }
      emitChange();
    })();

    return refreshPromise;
  }

  async function uploadFontFile(file: File): Promise<FontEntry> {
    const originalName = file?.name || '字体';
    const ext = fontFormatOfName(originalName);
    if (!isAllowedFontFormat(ext)) {
      throw new Error('不支持的字体格式（仅支持 woff2 / woff / ttf / otf）');
    }
    if (!file.size) {
      throw new Error('文件为空');
    }
    if (file.size > MAX_FONT_BYTES) {
      throw new Error(`文件超过 ${formatFontBytes(MAX_FONT_BYTES)} 上限`);
    }
    const existingFonts = workspace.getSettings().fonts;
    if (existingFonts.length >= MAX_FONTS) {
      throw new Error(`字体库最多保存 ${MAX_FONTS} 个字体`);
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const hash = await hashFontBytes(bytes);

    const dup = workspace.getSettings().fonts.find((f) => f.hash === hash);
    if (dup) {
      throw new Error(`与已有字体「${dup.name}」内容相同`);
    }

    // 先用 FontFace.load() 校验能否真实解析，损坏字体不写盘不入库
    const id = makeId();
    const face = await loadFontFace(id, bytes);

    // 写入前确保工作空间有 readwrite 权限
    const writableOk = await workspace.ensureWritable({ allowRequest: true });
    if (!writableOk) {
      try {
        document.fonts.delete(face);
      } catch {
        /* 忽略 */
      }
      throw new Error('未授权访问应用根目录，修改未保存');
    }

    const existingFiles = workspace.getSettings().fonts.map((f) => f.file);
    const fileName = uniqueFileName(sanitizeFontFileName(originalName), existingFiles);
    const entry: FontEntry = {
      id,
      file: fileName,
      name: baseName(originalName).trim().slice(0, 60) || '字体',
      format: ext,
      size: bytes.length,
      hash,
      createdAt: new Date().toISOString(),
    };

    let fontsDir: FileSystemDirectoryHandle | null = null;
    if (workspace.isServerManaged) {
      try {
        const res = await fetch(`/api/fonts?file=${encodeURIComponent(fileName)}`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'content-type': FONT_MIME_MAP[ext] || 'application/octet-stream' },
          body: new Uint8Array(bytes),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
      } catch (err) {
        try {
          document.fonts.delete(face);
        } catch {
          /* 忽略 */
        }
        throw new Error(`上传字体到服务端 fonts/${fileName} 失败：${getErrorMessage(err)}`);
      }
    } else {
      fontsDir = await workspace.ensureFontsDir();
      if (!fontsDir) {
        try {
          document.fonts.delete(face);
        } catch {
          /* 忽略 */
        }
        throw new Error('无法访问应用根目录的 fonts/ 文件夹');
      }

      try {
        const fh = await fontsDir.getFileHandle(fileName, { create: true });
        const writable = await fh.createWritable();
        await writable.write(new Uint8Array(bytes));
        await writable.close();
      } catch (err) {
        try {
          document.fonts.delete(face);
        } catch {
          /* 忽略 */
        }
        throw new Error(`写入 fonts/${fileName} 失败：${getErrorMessage(err)}`);
      }
    }

    const saved = await workspace.saveSettings((draft) => {
      draft.fonts.push(entry);
    });
    if (!saved) {
      // settings.json 没写成功：撤回刚写入的字体文件与 FontFace
      if (workspace.isServerManaged) {
        await fetch(`/api/fonts/${encodeURIComponent(fileName)}`, {
          method: 'DELETE',
          credentials: 'include',
        }).catch(() => {});
      } else if (fontsDir) {
        try {
          await (fontsDir as RemovableDirHandle).removeEntry(fileName);
        } catch {
          /* 忽略 */
        }
      }
      try {
        document.fonts.delete(face);
      } catch {
        /* 忽略 */
      }
      throw new Error('未能保存字体清单到 settings.json');
    }

    loaded.set(id, { face, bytes, hash, format: ext, from: 'upload' });
    missing.delete(id);
    await putCachedFont({
      id,
      bytes,
      hash,
      format: ext,
      name: entry.name,
    });
    currentSettings = workspace.getSettings();
    applyTypographyCssVars(currentSettings);
    emitChange();
    return entry;
  }

  async function uploadFiles(
    files: Iterable<File> | ArrayLike<File>
  ): Promise<FontUploadBatchResult> {
    const results: FontUploadBatchResult = { added: [], skipped: [], errors: [] };
    const list = Array.from(files);
    if (list.length === 0) return results;

    for (const file of list) {
      const name = file?.name || '字体';
      const ext = fontFormatOfName(name);
      if (!isAllowedFontFormat(ext)) {
        results.skipped.push({
          name,
          reason: '不支持的字体格式（仅支持 woff2 / woff / ttf / otf）',
        });
        continue;
      }
      if (!file.size) {
        results.errors.push({ name, reason: '文件为空' });
        continue;
      }
      if (file.size > MAX_FONT_BYTES) {
        results.skipped.push({ name, reason: `文件超过 ${formatFontBytes(MAX_FONT_BYTES)} 上限` });
        continue;
      }
      if (workspace.getSettings().fonts.length >= MAX_FONTS) {
        results.skipped.push({ name, reason: `字体库最多保存 ${MAX_FONTS} 个字体` });
        continue;
      }
      try {
        const entry = await uploadFontFile(file);
        results.added.push(entry);
      } catch (err) {
        const msg = getErrorMessage(err);
        if (msg.includes('内容相同') || msg.includes('上限') || msg.includes('最多保存')) {
          results.skipped.push({ name, reason: msg });
        } else {
          results.errors.push({ name, reason: msg });
        }
      }
    }

    currentSettings = workspace.getSettings();
    applyTypographyCssVars(currentSettings);
    emitChange();
    return results;
  }

  /** 仅加载到当前浏览器的本机私有字体（绝不上传到局域网服务端，也不写入主机 settings.json） */
  async function uploadLocalFontFile(file: File): Promise<FontEntry> {
    const originalName = file?.name || '字体';
    const ext = fontFormatOfName(originalName);
    if (!isAllowedFontFormat(ext)) {
      throw new Error('不支持的字体格式（仅支持 woff2 / woff / ttf / otf）');
    }
    if (!file.size) {
      throw new Error('文件为空');
    }
    if (file.size > MAX_FONT_BYTES) {
      throw new Error(`文件超过 ${formatFontBytes(MAX_FONT_BYTES)} 上限`);
    }
    if (localFonts.length >= MAX_FONTS) {
      throw new Error(`本机字体最多保存 ${MAX_FONTS} 个`);
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const hash = await hashFontBytes(bytes);

    const dup = localFonts.find((f) => f.hash === hash);
    if (dup) {
      throw new Error(`与已有本机字体「${dup.name}」内容相同`);
    }

    const id = makeId('lft');
    const face = await loadFontFace(id, bytes);
    const existingFiles = localFonts.map((f) => f.file);
    const fileName = uniqueFileName(sanitizeFontFileName(originalName), existingFiles);
    const entry: FontEntry = {
      id,
      file: fileName,
      name: baseName(originalName).trim().slice(0, 60) || '本机字体',
      format: ext,
      size: bytes.length,
      hash,
      createdAt: new Date().toISOString(),
    };

    localFonts = [...localFonts, entry];
    saveLocalFontsToStorage(localFonts);
    loaded.set(id, { face, bytes, hash, format: ext, from: 'local' });
    missing.delete(id);
    await putCachedFont({
      id,
      bytes,
      hash,
      format: ext,
      name: entry.name,
    });
    lastKey = '';
    applyTypographyCssVars(currentSettings);
    emitChange();
    return entry;
  }

  async function uploadLocalFiles(
    files: Iterable<File> | ArrayLike<File>
  ): Promise<FontUploadBatchResult> {
    const results: FontUploadBatchResult = { added: [], skipped: [], errors: [] };
    const list = Array.from(files);
    if (list.length === 0) return results;

    for (const file of list) {
      const name = file?.name || '字体';
      const ext = fontFormatOfName(name);
      if (!isAllowedFontFormat(ext)) {
        results.skipped.push({
          name,
          reason: '不支持的字体格式（仅支持 woff2 / woff / ttf / otf）',
        });
        continue;
      }
      if (!file.size) {
        results.errors.push({ name, reason: '文件为空' });
        continue;
      }
      if (file.size > MAX_FONT_BYTES) {
        results.skipped.push({ name, reason: `文件超过 ${formatFontBytes(MAX_FONT_BYTES)} 上限` });
        continue;
      }
      if (localFonts.length >= MAX_FONTS) {
        results.skipped.push({ name, reason: `本机字体最多保存 ${MAX_FONTS} 个` });
        continue;
      }
      try {
        const entry = await uploadLocalFontFile(file);
        results.added.push(entry);
      } catch (err) {
        const msg = getErrorMessage(err);
        if (msg.includes('内容相同') || msg.includes('上限') || msg.includes('最多保存')) {
          results.skipped.push({ name, reason: msg });
        } else {
          results.errors.push({ name, reason: msg });
        }
      }
    }

    applyTypographyCssVars(currentSettings);
    emitChange();
    return results;
  }

  async function renameFont(id: string, name: string): Promise<boolean> {
    let trimmed = String(name || '').trim();
    if (!trimmed) {
      throw new Error('字体名称不能为空');
    }
    if (trimmed.length > 60) {
      trimmed = trimmed.slice(0, 60);
    }
    if (isLocalFont(id)) {
      localFonts = localFonts.map((f) => (f.id === id ? { ...f, name: trimmed } : f));
      saveLocalFontsToStorage(localFonts);
      lastKey = '';
      emitChange();
      return true;
    }
    const ok = await workspace.saveSettings((draft) => {
      const entry = draft.fonts.find((f) => f.id === id);
      if (!entry) return false;
      entry.name = trimmed;
      return true;
    });
    if (!ok) return false;
    currentSettings = workspace.getSettings();
    applyTypographyCssVars(currentSettings);
    emitChange();
    return true;
  }

  async function deleteFont(id: string): Promise<boolean> {
    if (isLocalFont(id)) {
      localFonts = localFonts.filter((f) => f.id !== id);
      saveLocalFontsToStorage(localFonts);
      let typoChanged = false;
      for (const role of TYPOGRAPHY_ROLES) {
        if (localTypo[role]?.fontId === id) {
          delete localTypo[role]!.fontId;
          if (Object.keys(localTypo[role]!).length === 0) delete localTypo[role];
          typoChanged = true;
        }
      }
      if (typoChanged) saveLocalTypoToStorage(localTypo);
      unload(id);
      missing.delete(id);
      await deleteCachedFont(id);
      lastKey = '';
      applyTypographyCssVars(currentSettings);
      emitChange();
      return true;
    }

    const entry = workspace.getSettings().fonts.find((f) => f.id === id);
    if (!entry) return false;

    const writableOk = await workspace.ensureWritable({ allowRequest: true });
    if (!writableOk) return false;

    const saved = await workspace.saveSettings((draft) => {
      draft.fonts = draft.fonts.filter((f) => f.id !== id);
      // 仅把引用该字体的角色 fontId 回退为空，保留 size / weight / lineHeight
      for (const role of TYPOGRAPHY_ROLES) {
        const cfg = draft.typography.roles[role];
        if (cfg && cfg.fontId === id) {
          cfg.fontId = '';
        }
      }
    });
    if (!saved) return false;

    // 尝试删除 fonts/ 中的物理文件（已不存在时容错继续）
    if (workspace.isServerManaged) {
      await fetch(`/api/fonts/${encodeURIComponent(entry.file)}`, {
        method: 'DELETE',
        credentials: 'include',
      }).catch(() => {});
    } else {
      const fontsDir = await workspace.ensureFontsDir();
      if (fontsDir) {
        try {
          await (fontsDir as RemovableDirHandle).removeEntry(entry.file);
        } catch (err) {
          if (getErrorName(err) !== 'NotFoundError') {
            console.warn('[fonts] removeEntry failed:', err);
          }
        }
      }
    }

    unload(id);
    missing.delete(id);
    await deleteCachedFont(id);
    currentSettings = workspace.getSettings();
    applyTypographyCssVars(currentSettings);
    emitChange();
    return true;
  }

  async function setRole(
    role: TypographyRole,
    patch: Partial<TypographyRoleConfig>
  ): Promise<boolean> {
    // 若选择的是本机私有字体，仅写入本机覆盖（绝不上传或写入主机 settings.json）
    if (patch.fontId !== undefined && isLocalFont(patch.fontId)) {
      localTypo[role] = { ...(localTypo[role] ?? {}), fontId: patch.fontId };
      saveLocalTypoToStorage(localTypo);
      applyTypographyCssVars(currentSettings);
      emitChange();
      return true;
    }

    // 切回系统字体或主机共享字体时，先清除该角色的本机字体覆盖
    let clearedLocal = false;
    if (patch.fontId !== undefined && localTypo[role]?.fontId) {
      delete localTypo[role]!.fontId;
      if (Object.keys(localTypo[role]!).length === 0) delete localTypo[role];
      saveLocalTypoToStorage(localTypo);
      clearedLocal = true;
    }

    // 若工作空间未授权但本次仅是清除了本机字体覆盖，则直接生效不报错
    if (clearedLocal && workspace.status !== 'ready') {
      applyTypographyCssVars(currentSettings);
      emitChange();
      return true;
    }

    const ok = await workspace.saveSettings((draft) => {
      const cfg = draft.typography.roles[role];
      if (!cfg) return false;
      if (patch.fontId !== undefined) cfg.fontId = String(patch.fontId || '');
      if (patch.size !== undefined) cfg.size = Number(patch.size);
      if (patch.weight !== undefined) cfg.weight = Number(patch.weight);
      if (patch.lineHeight !== undefined) cfg.lineHeight = Number(patch.lineHeight);
      return true;
    });
    if (!ok) {
      if (clearedLocal) {
        applyTypographyCssVars(currentSettings);
        emitChange();
      }
      return false;
    }
    currentSettings = workspace.getSettings();
    applyTypographyCssVars(currentSettings);
    emitChange();
    return true;
  }

  async function resetRole(role: TypographyRole): Promise<boolean> {
    const prev = localTypo[role] ? { ...localTypo[role] } : undefined;
    if (prev) {
      delete localTypo[role];
      saveLocalTypoToStorage(localTypo);
    }
    const def = DEFAULT_TYPOGRAPHY[role];
    const ok = await setRole(role, {
      fontId: def.fontId,
      size: def.size,
      weight: def.weight,
      lineHeight: def.lineHeight,
    });
    if (!ok && prev) {
      localTypo[role] = prev;
      saveLocalTypoToStorage(localTypo);
      applyTypographyCssVars(currentSettings ?? workspace.getSettings());
      emitChange();
    }
    return ok;
  }

  async function resetTypography(): Promise<boolean> {
    const prevLocalTypo = { ...localTypo };
    localTypo = {};
    saveLocalTypoToStorage(localTypo);
    const ok = await workspace.saveSettings((draft) => {
      draft.typography = { roles: defaultTypography() };
    });
    if (!ok) {
      localTypo = prevLocalTypo;
      saveLocalTypoToStorage(localTypo);
      applyTypographyCssVars(currentSettings ?? workspace.getSettings());
      emitChange();
      return false;
    }
    currentSettings = workspace.getSettings();
    applyTypographyCssVars(currentSettings);
    emitChange();
    return true;
  }

  function getStatus(id: string): FontLoadState {
    const rec = loaded.get(id);
    if (rec) return { state: 'loaded', format: rec.format, from: rec.from };
    const err = missing.get(id);
    if (err) return { state: 'missing', error: err };
    return { state: 'loading' };
  }

  function init(): void {
    if (inited) return;
    inited = true;
    currentSettings = workspace.getSettings();
    applyTypographyCssVars(currentSettings);
    void refresh(currentSettings);
  }

  return {
    init,
    refresh,
    ready: () => refreshPromise,
    applyTypographyCssVars,
    getFontFamilyForRole,
    getEffectiveRoleConfig,
    cssForFamilies,
    uploadFontFile,
    uploadFiles,
    uploadLocalFontFile,
    uploadLocalFiles,
    isLocalFont,
    renameFont,
    deleteFont,
    setRole,
    resetRole,
    resetTypography,
    getStatus,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    get localFonts() {
      return localFonts;
    },
    get loadedIds() {
      return Array.from(loaded.keys());
    },
    get missingIds() {
      return Array.from(missing.keys());
    },
  };
}
