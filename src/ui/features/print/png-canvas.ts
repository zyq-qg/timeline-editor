import {
  DEFAULT_FONT_STACK,
  DEFAULT_TYPOGRAPHY,
  branchColor,
  computePrintTypographyPt,
  defaultTypography,
  describeLink,
  hasOwn,
  mediaKind,
  safeFileName,
  type Asset,
  type LinkRef,
  type TimelineStore,
  type TypographyRole,
  type TypographyRolesMap,
} from '../../../core/index.ts';
import type { AssetRuntimeProvider } from '../../types.ts';

export type PrintScope =
  | { mode: 'page'; pageId?: string }
  | { mode: 'axes'; pageId?: string; axisIds: string[] }
  | { mode: 'subtree'; pageId?: string; nodeId: string };

export interface ExportOutlinePngOptions {
  store: TimelineStore;
  assets: AssetRuntimeProvider;
  scope: PrintScope;
  getTypography?: () => TypographyRolesMap;
  getFontFamilyForRole?: (role: TypographyRole) => string;
  scale?: number;
}

export interface ExportOutlinePngResult {
  blob: Blob;
  bytes: Uint8Array;
  width: number;
  height: number;
  scale: number;
  fileName: string;
}

interface ResolvedTypography {
  docTitleFont: string;
  docTitleSize: number;
  docTitleLineHeight: number;
  axisTitleFont: string;
  axisTitleSize: number;
  axisTitleLineHeight: number;
  nodeTitleFont: string;
  nodeTitleSize: number;
  nodeTitleLineHeight: number;
  bodyFont: string;
  bodySize: number;
  bodyLineHeight: number;
  timeFont: string;
  timeSize: number;
  timeLineHeight: number;
  metaFont: string;
  metaSize: number;
  smallFont: string;
  smallSize: number;
  captionFont: string;
  captionSize: number;
}

interface LoadedImageAsset {
  drawable: CanvasImageSource;
  width: number;
  height: number;
  bitmap?: ImageBitmap;
}

interface DrawVerticalLineCmd {
  kind: 'vline';
  x: number;
  y1: number;
  y2: number;
  color: string;
  width: number;
}

interface DrawHLineCmd {
  kind: 'hline';
  x1: number;
  x2: number;
  y: number;
  color: string;
  width: number;
}

interface DrawDotCmd {
  kind: 'dot';
  cx: number;
  cy: number;
  radius: number;
  color: string;
}

interface DrawTextLinesCmd {
  kind: 'text';
  x: number;
  y: number;
  lines: string[];
  font: string;
  color: string;
  lineHeightPx: number;
}

interface DrawPillCmd {
  kind: 'pill';
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  font: string;
  textColor: string;
  borderColor: string;
  fillColor?: string;
  padX: number;
  padY: number;
}

interface DrawImageCmd {
  kind: 'image';
  x: number;
  y: number;
  width: number;
  height: number;
  drawable: CanvasImageSource;
}

interface DrawMissingBoxCmd {
  kind: 'missing';
  x: number;
  y: number;
  width: number;
  height: number;
  lines: string[];
  font: string;
  lineHeightPx: number;
}

type DrawCmd =
  | DrawVerticalLineCmd
  | DrawHLineCmd
  | DrawDotCmd
  | DrawTextLinesCmd
  | DrawPillCmd
  | DrawImageCmd
  | DrawMissingBoxCmd;

const LOGICAL_WIDTH = 856;
const MARGIN_X = 48;
const MARGIN_Y = 48;
const CONTENT_WIDTH = LOGICAL_WIDTH - MARGIN_X * 2;
const INDENT_STEP = 24;
const MAX_INDENT_DEPTH = 14;
const DOT_RADIUS = 4.5;
const DOT_OFFSET_X = 8;
const TEXT_OFFSET_X = 22;
const RAIL_WIDTH = 2;

const THUMB_MAX_W = 196;
const THUMB_MAX_H = 136;
const THUMB_GAP = 12;
const MISSING_BOX_W = 196;
const MISSING_BOX_H = 96;

const MAX_SIDE = 16000;
const MAX_PIXELS = 60_000_000;
const DEFAULT_SCALE = 2;
const MIN_SCALE = 0.5;
const MAX_DECODE_CONCURRENCY = 4;

const LINK_TYPE_LABEL: Readonly<Record<LinkRef['type'], string>> = {
  web: '网页',
  node: '节点',
  axis: '时间轴',
  file: '本地文件',
};

function toBlobPart(bytes: Uint8Array): BlobPart {
  if (bytes.buffer instanceof ArrayBuffer) {
    return bytes as Uint8Array<ArrayBuffer>;
  }
  return bytes.slice();
}

async function waitForFontsReady(): Promise<void> {
  try {
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      await document.fonts.ready;
    }
  } catch {
    // 字体加载状态异常时不阻塞导出
  }
}

function readCssVar(name: string): string {
  if (typeof document === 'undefined' || typeof getComputedStyle !== 'function') {
    return '';
  }
  try {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  } catch {
    return '';
  }
}

function parsePositiveNumber(raw: string, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function resolveFontFamily(
  role: TypographyRole,
  getFontFamilyForRole?: (role: TypographyRole) => string
): string {
  if (getFontFamilyForRole) {
    const family = getFontFamilyForRole(role).trim();
    if (family) return family;
  }
  const fromVar = readCssVar(`--${role}-font`) || readCssVar(`--typo-${role}-font`);
  if (fromVar) return fromVar;
  return DEFAULT_FONT_STACK;
}

function resolveEffectiveTypography(opts: ExportOutlinePngOptions): ResolvedTypography {
  let roles: TypographyRolesMap;
  if (opts.getTypography) {
    roles = opts.getTypography();
  } else {
    roles = defaultTypography();
    const roleNames: readonly TypographyRole[] = ['ui', 'title', 'body', 'time'];
    for (const role of roleNames) {
      const def = DEFAULT_TYPOGRAPHY[role];
      roles[role] = {
        fontId: '',
        size: parsePositiveNumber(readCssVar(`--${role}-size`), def.size),
        weight: Math.round(parsePositiveNumber(readCssVar(`--${role}-weight`), def.weight)),
        lineHeight: parsePositiveNumber(readCssVar(`--${role}-line`), def.lineHeight),
      };
    }
  }

  const pt = computePrintTypographyPt(roles);
  const ptToPx = (ptValue: string): number => Number.parseFloat(ptValue) * (96 / 72);

  const titleFamily = resolveFontFamily('title', opts.getFontFamilyForRole);
  const bodyFamily = resolveFontFamily('body', opts.getFontFamilyForRole);
  const timeFamily = resolveFontFamily('time', opts.getFontFamilyForRole);

  const nodeTitleSize = ptToPx(pt.title);
  const docTitleSize = nodeTitleSize * 1.73913;
  const axisTitleSize = nodeTitleSize * 1.130435;
  const bodySize = ptToPx(pt.body);
  const timeSize = ptToPx(pt.time);

  const docTitleWeight = Math.max(pt.titleWeight, 700);
  const metaSize = 13.33;
  const smallSize = 12.67;
  const captionSize = 12;

  return {
    docTitleFont: `${docTitleWeight} ${docTitleSize.toFixed(2)}px ${titleFamily}`,
    docTitleSize,
    docTitleLineHeight: pt.titleLineHeight,
    axisTitleFont: `${docTitleWeight} ${axisTitleSize.toFixed(2)}px ${titleFamily}`,
    axisTitleSize,
    axisTitleLineHeight: pt.titleLineHeight,
    nodeTitleFont: `${pt.titleWeight} ${nodeTitleSize.toFixed(2)}px ${titleFamily}`,
    nodeTitleSize,
    nodeTitleLineHeight: pt.titleLineHeight,
    bodyFont: `${pt.bodyWeight} ${bodySize.toFixed(2)}px ${bodyFamily}`,
    bodySize,
    bodyLineHeight: pt.bodyLineHeight,
    timeFont: `${pt.timeWeight} ${timeSize.toFixed(2)}px ${timeFamily}`,
    timeSize,
    timeLineHeight: pt.timeLineHeight,
    metaFont: `400 ${metaSize}px ${bodyFamily}`,
    metaSize,
    smallFont: `400 ${smallSize}px ${bodyFamily}`,
    smallSize,
    captionFont: `400 ${captionSize}px ${bodyFamily}`,
    captionSize,
  };
}

/**
 * 统计分支继承颜色：沿父链向上找最近带有显式 color 的祖先，若均无则取其顶层节点在轴中的位置色。
 */
export function resolveInheritedNodeColor(store: TimelineStore, nodeId: string): string {
  const theme = store.viewState.theme;
  let cur: string | null = nodeId;
  let rootCandidate: string = nodeId;
  let guard = 0;
  while (cur && guard++ < 200) {
    const node = store.findNode(cur);
    if (!node) break;
    if (node.color) return node.color;
    const loc = store.locate(cur);
    if (!loc) break;
    rootCandidate = cur;
    if (loc.parentId === null) {
      if (loc.axisId) {
        const found = store.findAxis(loc.axisId);
        if (found) {
          const idx = found.axis.nodes.indexOf(rootCandidate);
          if (idx >= 0) return branchColor(idx, theme);
        }
      }
      return branchColor(0, theme);
    }
    cur = loc.parentId;
  }
  return branchColor(0, theme);
}

function readUint16BE(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset] ?? 0) << 8) | (bytes[offset + 1] ?? 0);
}

function readUint16LE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] ?? 0) | ((bytes[offset + 1] ?? 0) << 8);
}

function readUint24LE(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] ?? 0) |
    ((bytes[offset + 1] ?? 0) << 8) |
    ((bytes[offset + 2] ?? 0) << 16)
  );
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] ?? 0) * 0x1000000 +
    (((bytes[offset + 1] ?? 0) << 16) |
      ((bytes[offset + 2] ?? 0) << 8) |
      (bytes[offset + 3] ?? 0))
  );
}

/** 从 PNG / JPEG / GIF / WebP 字节头轻量解析原图宽高 */
export function sniffImageDimensions(
  bytes: Uint8Array
): { width: number; height: number } | null {
  const len = bytes.length;
  if (len < 10) return null;

  // PNG: signature + IHDR
  if (
    len >= 24 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a &&
    bytes[12] === 0x49 &&
    bytes[13] === 0x48 &&
    bytes[14] === 0x44 &&
    bytes[15] === 0x52
  ) {
    const width = readUint32BE(bytes, 16);
    const height = readUint32BE(bytes, 20);
    if (width > 0 && height > 0) return { width, height };
  }

  // GIF: GIF87a / GIF89a
  if (
    len >= 10 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    const width = readUint16LE(bytes, 6);
    const height = readUint16LE(bytes, 8);
    if (width > 0 && height > 0) return { width, height };
  }

  // JPEG: SOI + SOFn
  if (len >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let i = 2;
    while (i + 3 < len) {
      if (bytes[i] !== 0xff) {
        i++;
        continue;
      }
      while (i < len && bytes[i] === 0xff) i++;
      if (i >= len) break;
      const marker = bytes[i]!;
      i++;
      if (
        marker === 0xd8 ||
        marker === 0xd9 ||
        marker === 0x01 ||
        (marker >= 0xd0 && marker <= 0xd7)
      ) {
        continue;
      }
      if (i + 1 >= len) break;
      const segLen = readUint16BE(bytes, i);
      if (segLen < 2 || i + segLen > len) break;
      const isSof =
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf);
      if (isSof && segLen >= 7 && i + 6 < len) {
        const height = readUint16BE(bytes, i + 3);
        const width = readUint16BE(bytes, i + 5);
        if (width > 0 && height > 0) return { width, height };
        return null;
      }
      i += segLen;
    }
    return null;
  }

  // WebP: RIFF....WEBP (VP8X / VP8L / VP8 )
  if (
    len >= 30 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    const b12 = bytes[12];
    const b13 = bytes[13];
    const b14 = bytes[14];
    const b15 = bytes[15];
    if (b12 === 0x56 && b13 === 0x50 && b14 === 0x38 && b15 === 0x58) {
      const width = 1 + readUint24LE(bytes, 24);
      const height = 1 + readUint24LE(bytes, 27);
      if (width > 0 && height > 0) return { width, height };
    }
    if (
      b12 === 0x56 &&
      b13 === 0x50 &&
      b14 === 0x38 &&
      b15 === 0x4c &&
      bytes[20] === 0x2f
    ) {
      const bits =
        (bytes[21] ?? 0) |
        ((bytes[22] ?? 0) << 8) |
        ((bytes[23] ?? 0) << 16) |
        ((bytes[24] ?? 0) << 24);
      const width = 1 + (bits & 0x3fff);
      const height = 1 + ((bits >>> 14) & 0x3fff);
      if (width > 0 && height > 0) return { width, height };
    }
    if (
      b12 === 0x56 &&
      b13 === 0x50 &&
      b14 === 0x38 &&
      b15 === 0x20 &&
      bytes[23] === 0x9d &&
      bytes[24] === 0x01 &&
      bytes[25] === 0x2a
    ) {
      const width = readUint16LE(bytes, 26) & 0x3fff;
      const height = readUint16LE(bytes, 28) & 0x3fff;
      if (width > 0 && height > 0) return { width, height };
    }
  }

  return null;
}

function collectImageAssetIds(store: TimelineStore, scope: PrintScope): string[] {
  const imageIds = new Set<string>();
  const visitedNodes = new Set<string>();
  const stack: string[] = [];

  if (scope.mode === 'subtree') {
    stack.push(scope.nodeId);
  } else {
    const page = store.findPage(scope.pageId) ?? store.activePage();
    const axes =
      scope.mode === 'axes'
        ? page.axes.filter((axis) => scope.axisIds.includes(axis.id))
        : page.axes;
    for (let a = axes.length - 1; a >= 0; a--) {
      const axis = axes[a]!;
      for (let i = axis.nodes.length - 1; i >= 0; i--) {
        const nid = axis.nodes[i];
        if (nid) stack.push(nid);
      }
    }
  }

  while (stack.length > 0) {
    const nodeId = stack.pop()!;
    if (visitedNodes.has(nodeId)) continue;
    visitedNodes.add(nodeId);
    const node = store.findNode(nodeId);
    if (!node) continue;
    for (const ref of node.media) {
      const asset = hasOwn(store.project.assets, ref.asset)
        ? store.project.assets[ref.asset]
        : undefined;
      if (asset && mediaKind(asset.mime) === 'image') {
        imageIds.add(ref.asset);
      }
    }
    for (let c = node.children.length - 1; c >= 0; c--) {
      const cid = node.children[c];
      if (cid) stack.push(cid);
    }
  }

  return Array.from(imageIds);
}

function loadHtmlImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (typeof Image === 'undefined') {
      resolve(null);
      return;
    }
    const img = new Image();
    let settled = false;
    const done = (value: HTMLImageElement | null): void => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        done(img);
      } else {
        done(null);
      }
    };
    img.onerror = () => done(null);
    img.src = src;
    if (img.complete) {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        done(img);
      } else {
        done(null);
      }
    }
  });
}

async function decodeImageAsset(
  asset: Asset | undefined,
  bytes: Uint8Array | null,
  url: string | null,
  tempUrls: string[],
  targetMaxW: number,
  targetMaxH: number
): Promise<LoadedImageAsset | null> {
  try {
    if (bytes && bytes.length > 0) {
      const mime = asset?.mime || 'image/png';
      const blob = new Blob([toBlobPart(bytes)], { type: mime });
      if (typeof createImageBitmap === 'function') {
        const dims = sniffImageDimensions(bytes);
        if (!dims) {
          // 无法嗅探头尺寸（BMP/AVIF 等）时先按原尺寸解码，再按真实宽高比缩放，避免被拉伸到固定框
          try {
            const rawBitmap = await createImageBitmap(blob);
            if (rawBitmap.width > 0 && rawBitmap.height > 0) {
              const r = Math.min(1, targetMaxW / rawBitmap.width, targetMaxH / rawBitmap.height);
              if (r < 1) {
                try {
                  const resized = await createImageBitmap(rawBitmap, {
                    resizeWidth: Math.max(1, Math.round(rawBitmap.width * r)),
                    resizeHeight: Math.max(1, Math.round(rawBitmap.height * r)),
                    resizeQuality: 'high',
                  });
                  rawBitmap.close();
                  return {
                    drawable: resized,
                    width: resized.width,
                    height: resized.height,
                    bitmap: resized,
                  };
                } catch {
                  return {
                    drawable: rawBitmap,
                    width: rawBitmap.width,
                    height: rawBitmap.height,
                    bitmap: rawBitmap,
                  };
                }
              }
              return {
                drawable: rawBitmap,
                width: rawBitmap.width,
                height: rawBitmap.height,
                bitmap: rawBitmap,
              };
            }
            rawBitmap.close();
          } catch {
            // 例如 SVG 等格式在部分浏览器不支持 createImageBitmap，降级为 HTMLImageElement
          }
        } else {
          const r = Math.min(1, targetMaxW / dims.width, targetMaxH / dims.height);
          const resizeOptions: ImageBitmapOptions = {
            resizeWidth: Math.max(1, Math.round(dims.width * r)),
            resizeHeight: Math.max(1, Math.round(dims.height * r)),
            resizeQuality: 'high',
          };
          try {
            const bitmap = await createImageBitmap(blob, resizeOptions);
            if (bitmap.width > 0 && bitmap.height > 0) {
              return {
                drawable: bitmap,
                width: bitmap.width,
                height: bitmap.height,
                bitmap,
              };
            }
            bitmap.close();
          } catch {
            try {
              const bitmap = await createImageBitmap(blob);
              if (bitmap.width > 0 && bitmap.height > 0) {
                return {
                  drawable: bitmap,
                  width: bitmap.width,
                  height: bitmap.height,
                  bitmap,
                };
              }
              bitmap.close();
            } catch {
              // 例如 SVG 等格式在部分浏览器不支持 createImageBitmap，降级为 HTMLImageElement
            }
          }
        }
      }
      const tempUrl = URL.createObjectURL(blob);
      tempUrls.push(tempUrl);
      const img = await loadHtmlImage(tempUrl);
      if (img) {
        return {
          drawable: img,
          width: img.naturalWidth,
          height: img.naturalHeight,
        };
      }
    }

    if (url) {
      const img = await loadHtmlImage(url);
      if (img) {
        return {
          drawable: img,
          width: img.naturalWidth,
          height: img.naturalHeight,
        };
      }
    }
  } catch {
    return null;
  }
  return null;
}

async function preloadImages(
  store: TimelineStore,
  assets: AssetRuntimeProvider,
  scope: PrintScope,
  targetMaxW: number,
  targetMaxH: number
): Promise<{ map: Map<string, LoadedImageAsset | null>; cleanup: () => void }> {
  const ids = collectImageAssetIds(store, scope);
  const map = new Map<string, LoadedImageAsset | null>();
  const bitmaps: ImageBitmap[] = [];
  const tempUrls: string[] = [];

  let nextIndex = 0;
  const workerCount = Math.min(MAX_DECODE_CONCURRENCY, ids.length);
  const workers: Array<Promise<void>> = [];
  for (let w = 0; w < workerCount; w++) {
    workers.push(
      (async () => {
        while (nextIndex < ids.length) {
          const id = ids[nextIndex++]!;
          const asset = hasOwn(store.project.assets, id) ? store.project.assets[id] : undefined;
          const bytes = assets.bytesOf(id);
          const url = assets.urlOf(id);
          if (!bytes && !url) {
            map.set(id, null);
            continue;
          }
          const loaded = await decodeImageAsset(
            asset,
            bytes,
            url,
            tempUrls,
            targetMaxW,
            targetMaxH
          );
          if (loaded?.bitmap) {
            bitmaps.push(loaded.bitmap);
          }
          map.set(id, loaded);
        }
      })()
    );
  }
  await Promise.all(workers);

  const cleanup = (): void => {
    for (const bmp of bitmaps) {
      try {
        bmp.close();
      } catch {
        // 忽略关闭异常
      }
    }
    for (const u of tempUrls) {
      try {
        URL.revokeObjectURL(u);
      } catch {
        // 忽略释放异常
      }
    }
  };

  return { map, cleanup };
}

function tokenizeLineForWrap(line: string): string[] {
  const tokens: string[] = [];
  let i = 0;
  while (i < line.length) {
    const ch = line[i]!;
    if (ch === ' ' || ch === '\t') {
      let j = i + 1;
      while (j < line.length && (line[j] === ' ' || line[j] === '\t')) j++;
      tokens.push(line.slice(i, j));
      i = j;
      continue;
    }
    // 连续 ASCII 单词/数字/标点保持整体换行，避免英文单词被强行从中间劈断
    if (/^[\x21-\x7e]$/.test(ch)) {
      let j = i + 1;
      while (j < line.length && /^[\x21-\x7e]$/.test(line[j]!)) j++;
      tokens.push(line.slice(i, j));
      i = j;
      continue;
    }
    // 处理 Unicode 代理对（如 emoji）
    const cp = line.codePointAt(i);
    const step = cp !== undefined && cp > 0xffff ? 2 : 1;
    tokens.push(line.slice(i, i + step));
    i += step;
  }
  return tokens;
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  font: string
): string[] {
  ctx.font = font;
  const paragraphs = String(text ?? '').split(/\r?\n/);
  const result: string[] = [];
  const safeMax = Math.max(40, maxWidth);

  for (const para of paragraphs) {
    if (para.length === 0) {
      result.push('');
      continue;
    }
    const tokens = tokenizeLineForWrap(para);
    let current = '';

    for (const token of tokens) {
      const isWhitespace = /^[ \t]+$/.test(token);
      if (!current && isWhitespace) {
        continue;
      }
      const candidate = current + token;
      if (ctx.measureText(candidate).width <= safeMax) {
        current = candidate;
        continue;
      }

      if (current) {
        result.push(current.replace(/[ \t]+$/, ''));
        current = '';
      }
      if (isWhitespace) {
        continue;
      }
      if (ctx.measureText(token).width <= safeMax) {
        current = token;
        continue;
      }

      // 超长英文单词 / URL 降级为逐字符断行
      let charBuf = '';
      for (const ch of Array.from(token)) {
        const nextBuf = charBuf + ch;
        if (charBuf && ctx.measureText(nextBuf).width > safeMax) {
          result.push(charBuf);
          charBuf = ch;
        } else {
          charBuf = nextBuf;
        }
      }
      current = charBuf;
    }

    if (current || result.length === 0) {
      result.push(current.replace(/[ \t]+$/, ''));
    }
  }

  return result;
}

function measureLineWidth(
  ctx: CanvasRenderingContext2D,
  text: string,
  font: string
): number {
  ctx.font = font;
  return ctx.measureText(text).width;
}

interface LayoutResult {
  logicalWidth: number;
  logicalHeight: number;
  vlines: DrawVerticalLineCmd[];
  bgCmds: DrawCmd[];
  fgCmds: DrawCmd[];
}

function layoutOutline(
  measureCtx: CanvasRenderingContext2D,
  store: TimelineStore,
  assets: AssetRuntimeProvider,
  images: Map<string, LoadedImageAsset | null>,
  typo: ResolvedTypography,
  scope: PrintScope
): LayoutResult {
  const vlines: DrawVerticalLineCmd[] = [];
  const bgCmds: DrawCmd[] = [];
  const fgCmds: DrawCmd[] = [];

  const docTitleLinePx = Math.ceil(typo.docTitleSize * typo.docTitleLineHeight);
  const axisTitleLinePx = Math.ceil(typo.axisTitleSize * typo.axisTitleLineHeight);
  const nodeTitleLinePx = Math.ceil(typo.nodeTitleSize * typo.nodeTitleLineHeight);
  const bodyLinePx = Math.ceil(typo.bodySize * typo.bodyLineHeight);
  const timeLinePx = Math.ceil(typo.timeSize * typo.timeLineHeight);
  const metaLinePx = Math.ceil(typo.metaSize * 1.45);
  const smallLinePx = Math.ceil(typo.smallSize * 1.5);
  const captionLinePx = Math.ceil(typo.captionSize * 1.4);

  let y = MARGIN_Y;

  const page = store.findPage(scope.pageId) ?? store.activePage();
  const axes =
    scope.mode === 'axes'
      ? page.axes.filter((axis) => scope.axisIds.includes(axis.id))
      : page.axes;

  // 页眉：项目名与页面名
  const projectTitle = store.project.meta.title || '未命名项目';
  const docTitleLines = wrapText(measureCtx, projectTitle, CONTENT_WIDTH, typo.docTitleFont);
  fgCmds.push({
    kind: 'text',
    x: MARGIN_X,
    y,
    lines: docTitleLines,
    font: typo.docTitleFont,
    color: '#2b2b2b',
    lineHeightPx: docTitleLinePx,
  });
  y += docTitleLines.length * docTitleLinePx + 6;

  const metaText =
    scope.mode === 'axes'
      ? `${page.title || '未命名页面'} · 已选 ${axes.length} 条时间轴`
      : page.title || '未命名页面';
  const metaLines = wrapText(measureCtx, metaText, CONTENT_WIDTH, typo.metaFont);
  fgCmds.push({
    kind: 'text',
    x: MARGIN_X,
    y,
    lines: metaLines,
    font: typo.metaFont,
    color: '#6a6a6a',
    lineHeightPx: metaLinePx,
  });
  y += metaLines.length * metaLinePx + 14;

  bgCmds.push({
    kind: 'hline',
    x1: MARGIN_X,
    x2: LOGICAL_WIDTH - MARGIN_X,
    y,
    color: '#e2e2e2',
    width: 1,
  });
  y += 22;

  const visitedNodes = new Set<string>();

  interface LayoutNodeEnterFrame {
    phase: 'enter';
    nodeId: string;
    depth: number;
    inheritedColor: string;
    parentExit: LayoutNodeExitFrame | null;
  }

  interface LayoutNodeExitFrame {
    phase: 'exit';
    depth: number;
    color: string;
    childrenStartY: number;
    firstDotY: number | null;
    lastDotY: number | null;
  }

  type LayoutFrame = LayoutNodeEnterFrame | LayoutNodeExitFrame;

  const layoutNode = (
    rootId: string,
    rootDepth: number,
    rootInheritedColor: string
  ): void => {
    const stack: LayoutFrame[] = [
      {
        phase: 'enter',
        nodeId: rootId,
        depth: rootDepth,
        inheritedColor: rootInheritedColor,
        parentExit: null,
      },
    ];

    while (stack.length > 0) {
      const frame = stack.pop()!;
      if (frame.phase === 'exit') {
        if (frame.firstDotY !== null && frame.lastDotY !== null) {
          const childIndent = Math.min(frame.depth + 1, MAX_INDENT_DEPTH);
          const childRailX = MARGIN_X + childIndent * INDENT_STEP + DOT_OFFSET_X;
          vlines.push({
            kind: 'vline',
            x: childRailX,
            y1: Math.min(frame.childrenStartY, frame.firstDotY),
            y2: Math.max(frame.lastDotY, y - 10),
            color: frame.color,
            width: RAIL_WIDTH,
          });
        }
        continue;
      }

      if (visitedNodes.has(frame.nodeId)) continue;
      const node = store.findNode(frame.nodeId);
      if (!node) continue;
      visitedNodes.add(frame.nodeId);

      const depth = frame.depth;
      const color = node.color || frame.inheritedColor;
      const indentDepth = Math.min(depth, MAX_INDENT_DEPTH);
      const baseX = MARGIN_X + indentDepth * INDENT_STEP;
      const contentX = baseX + TEXT_OFFSET_X;
      const contentW = Math.max(180, LOGICAL_WIDTH - MARGIN_X - contentX);

      const dotCenterX = baseX + DOT_OFFSET_X;
      const dotCenterY = y + nodeTitleLinePx * 0.5;
      bgCmds.push({
        kind: 'dot',
        cx: dotCenterX,
        cy: dotCenterY,
        radius: DOT_RADIUS,
        color,
      });

      if (frame.parentExit) {
        if (frame.parentExit.firstDotY === null) frame.parentExit.firstDotY = dotCenterY;
        frame.parentExit.lastDotY = dotCenterY;
      }

      // 标题与时刻
      const titleText = node.title || '未命名节点';
      const titleLines = wrapText(measureCtx, titleText, contentW, typo.nodeTitleFont);
      fgCmds.push({
        kind: 'text',
        x: contentX,
        y,
        lines: titleLines,
        font: typo.nodeTitleFont,
        color: '#2b2b2b',
        lineHeightPx: nodeTitleLinePx,
      });

      const titleBottomY = y + titleLines.length * nodeTitleLinePx;
      const timeText = node.time.trim();
      if (timeText) {
        const padX = 7;
        const padY = 2;
        const timeTextW = measureLineWidth(measureCtx, timeText, typo.timeFont);
        const pillW = Math.min(contentW, Math.ceil(timeTextW + padX * 2));
        const pillH = Math.ceil(typo.timeSize * typo.timeLineHeight) + padY * 2;
        const lastLineText = titleLines[titleLines.length - 1] ?? '';
        const lastLineW = measureLineWidth(measureCtx, lastLineText, typo.nodeTitleFont);
        const gap = 10;

        if (lastLineW + gap + pillW <= contentW) {
          const lastRowY = y + (titleLines.length - 1) * nodeTitleLinePx;
          const pillY = lastRowY + Math.max(0, (nodeTitleLinePx - pillH) * 0.5);
          fgCmds.push({
            kind: 'pill',
            x: contentX + lastLineW + gap,
            y: pillY,
            width: pillW,
            height: pillH,
            text: timeText,
            font: typo.timeFont,
            textColor: '#6a6a6a',
            borderColor: '#e2e2e2',
            padX,
            padY,
          });
          y = Math.max(titleBottomY, pillY + pillH);
        } else {
          const pillY = titleBottomY + 4;
          fgCmds.push({
            kind: 'pill',
            x: contentX,
            y: pillY,
            width: pillW,
            height: pillH,
            text: timeText,
            font: typo.timeFont,
            textColor: '#6a6a6a',
            borderColor: '#e2e2e2',
            padX,
            padY,
          });
          y = pillY + pillH;
        }
      } else {
        y = titleBottomY;
      }

      // 正文
      if (node.body) {
        y += 4;
        const bodyLines = wrapText(measureCtx, node.body, contentW, typo.bodyFont);
        fgCmds.push({
          kind: 'text',
          x: contentX,
          y,
          lines: bodyLines,
          font: typo.bodyFont,
          color: '#3f3f3f',
          lineHeightPx: bodyLinePx,
        });
        y += bodyLines.length * bodyLinePx;
      }

      // 媒体：图片保持宽高比缩略或虚线占位框；音视频条目
      if (node.media.length > 0) {
        interface CardItem {
          width: number;
          boxHeight: number;
          captionLines: string[];
          totalHeight: number;
          draw: (x: number, topY: number) => void;
        }

        const visualCards: CardItem[] = [];
        const avLines: Array<{ text: string; isVideo: boolean }> = [];

        for (const ref of node.media) {
          const asset = hasOwn(store.project.assets, ref.asset)
            ? store.project.assets[ref.asset]
            : undefined;
          const kind = asset ? mediaKind(asset.mime) : 'other';

          if (kind === 'image') {
            const loaded = images.get(ref.asset) ?? null;
            if (loaded) {
              const fitScale =
                loaded.width > THUMB_MAX_W || loaded.height > THUMB_MAX_H
                  ? Math.min(THUMB_MAX_W / loaded.width, THUMB_MAX_H / loaded.height)
                  : Math.min(THUMB_MAX_W / loaded.width, THUMB_MAX_H / loaded.height, 1);
              const drawW = Math.max(24, Math.round(loaded.width * fitScale));
              const drawH = Math.max(24, Math.round(loaded.height * fitScale));
              const captionLines = ref.caption
                ? wrapText(measureCtx, ref.caption, drawW, typo.captionFont)
                : [];
              const capH = captionLines.length > 0 ? 4 + captionLines.length * captionLinePx : 0;
              visualCards.push({
                width: drawW,
                boxHeight: drawH,
                captionLines,
                totalHeight: drawH + capH,
                draw: (cardX, cardY) => {
                  fgCmds.push({
                    kind: 'image',
                    x: cardX,
                    y: cardY,
                    width: drawW,
                    height: drawH,
                    drawable: loaded.drawable,
                  });
                  if (captionLines.length > 0) {
                    fgCmds.push({
                      kind: 'text',
                      x: cardX,
                      y: cardY + drawH + 4,
                      lines: captionLines,
                      font: typo.captionFont,
                      color: '#6a6a6a',
                      lineHeightPx: captionLinePx,
                    });
                  }
                },
              });
            } else {
              const boxW = Math.min(MISSING_BOX_W, contentW);
              const boxH = MISSING_BOX_H;
              const labelText = `素材未关联：${asset?.name || ref.asset}`;
              const missingLines = wrapText(measureCtx, labelText, boxW - 16, typo.captionFont);
              const captionLines = ref.caption
                ? wrapText(measureCtx, ref.caption, boxW, typo.captionFont)
                : [];
              const capH = captionLines.length > 0 ? 4 + captionLines.length * captionLinePx : 0;
              visualCards.push({
                width: boxW,
                boxHeight: boxH,
                captionLines,
                totalHeight: boxH + capH,
                draw: (cardX, cardY) => {
                  fgCmds.push({
                    kind: 'missing',
                    x: cardX,
                    y: cardY,
                    width: boxW,
                    height: boxH,
                    lines: missingLines,
                    font: typo.captionFont,
                    lineHeightPx: captionLinePx,
                  });
                  if (captionLines.length > 0) {
                    fgCmds.push({
                      kind: 'text',
                      x: cardX,
                      y: cardY + boxH + 4,
                      lines: captionLines,
                      font: typo.captionFont,
                      color: '#6a6a6a',
                      lineHeightPx: captionLinePx,
                    });
                  }
                },
              });
            }
          } else {
            const icon = kind === 'video' ? '▶ 视频' : kind === 'audio' ? '♪ 音频' : '▢ 素材';
            const linked = Boolean(assets.urlOf(ref.asset) || assets.bytesOf(ref.asset));
            const status = linked ? '' : '（未关联）';
            const cap = ref.caption ? ` — ${ref.caption}` : '';
            avLines.push({
              text: `${icon}：${asset ? asset.name : ref.asset}${status}${cap}`,
              isVideo: kind === 'video',
            });
          }
        }

        if (visualCards.length > 0) {
          y += 8;
          let rowX = contentX;
          let rowMaxH = 0;
          for (const card of visualCards) {
            if (rowX > contentX && rowX + card.width > contentX + contentW) {
              y += rowMaxH + THUMB_GAP;
              rowX = contentX;
              rowMaxH = 0;
            }
            card.draw(rowX, y);
            rowX += card.width + THUMB_GAP;
            rowMaxH = Math.max(rowMaxH, card.totalHeight);
          }
          y += rowMaxH;
        }

        if (avLines.length > 0) {
          y += 6;
          for (const item of avLines) {
            const lines = wrapText(measureCtx, item.text, contentW - 16, typo.smallFont);
            const itemH = lines.length * smallLinePx + 8;
            bgCmds.push({
              kind: 'pill',
              x: contentX,
              y,
              width: contentW,
              height: itemH,
              text: '',
              font: typo.smallFont,
              textColor: '#555555',
              borderColor: '#e2e2e2',
              fillColor: item.isVideo ? '#f5f6f8' : '#fafafa',
              padX: 8,
              padY: 4,
            });
            fgCmds.push({
              kind: 'text',
              x: contentX + 8,
              y: y + 4,
              lines,
              font: typo.smallFont,
              color: '#4a4a4a',
              lineHeightPx: smallLinePx,
            });
            y += itemH + 4;
          }
          y -= 4;
        }
      }

      // 链接条目
      if (node.links.length > 0) {
        y += 6;
        for (const link of node.links) {
          const text = `• ${link.label || describeLink(store.content, link)}（${LINK_TYPE_LABEL[link.type]}）`;
          const lines = wrapText(measureCtx, text, contentW, typo.smallFont);
          fgCmds.push({
            kind: 'text',
            x: contentX,
            y,
            lines,
            font: typo.smallFont,
            color: '#6a6a6a',
            lineHeightPx: smallLinePx,
          });
          y += lines.length * smallLinePx + 2;
        }
      }

      y += 12;

      // 子节点及左侧 2px 分支色竖线（显式栈：先压 exit 帧，再逆序压子节点 enter 帧）
      if (node.children.length > 0) {
        const exitFrame: LayoutNodeExitFrame = {
          phase: 'exit',
          depth,
          color,
          childrenStartY: y,
          firstDotY: null,
          lastDotY: null,
        };
        stack.push(exitFrame);
        for (let i = node.children.length - 1; i >= 0; i--) {
          const cid = node.children[i];
          if (cid) {
            stack.push({
              phase: 'enter',
              nodeId: cid,
              depth: depth + 1,
              inheritedColor: color,
              parentExit: exitFrame,
            });
          }
        }
      }
    }
  };

  if (scope.mode === 'subtree') {
    const rootNode = store.findNode(scope.nodeId);
    if (!rootNode) {
      const emptyLines = wrapText(measureCtx, '（选中的节点已不存在）', CONTENT_WIDTH, typo.metaFont);
      fgCmds.push({
        kind: 'text',
        x: MARGIN_X,
        y,
        lines: emptyLines,
        font: typo.metaFont,
        color: '#9c9c9c',
        lineHeightPx: metaLinePx,
      });
      y += emptyLines.length * metaLinePx + 12;
    } else {
      const rootColor = rootNode.color || resolveInheritedNodeColor(store, scope.nodeId);
      layoutNode(scope.nodeId, 0, rootColor);
    }
  } else if (axes.length === 0) {
    const emptyLines = wrapText(measureCtx, '（没有可导出的时间轴）', CONTENT_WIDTH, typo.metaFont);
    fgCmds.push({
      kind: 'text',
      x: MARGIN_X,
      y,
      lines: emptyLines,
      font: typo.metaFont,
      color: '#9c9c9c',
      lineHeightPx: metaLinePx,
    });
    y += emptyLines.length * metaLinePx + 12;
  } else {
    for (const axis of axes) {
      const axisTitle = axis.title || '未命名时间轴';
      const axisLines = wrapText(measureCtx, axisTitle, CONTENT_WIDTH, typo.axisTitleFont);
      fgCmds.push({
        kind: 'text',
        x: MARGIN_X,
        y,
        lines: axisLines,
        font: typo.axisTitleFont,
        color: '#2b2b2b',
        lineHeightPx: axisTitleLinePx,
      });
      y += axisLines.length * axisTitleLinePx + 10;

      if (axis.nodes.length === 0) {
        const emptyLines = wrapText(measureCtx, '（这条时间轴还没有节点）', CONTENT_WIDTH, typo.metaFont);
        fgCmds.push({
          kind: 'text',
          x: MARGIN_X,
          y,
          lines: emptyLines,
          font: typo.metaFont,
          color: '#9c9c9c',
          lineHeightPx: metaLinePx,
        });
        y += emptyLines.length * metaLinePx + 18;
      } else {
        for (let i = 0; i < axis.nodes.length; i++) {
          layoutNode(axis.nodes[i]!, 0, branchColor(i, store.viewState.theme));
        }
        y += 14;
      }
    }
  }

  const logicalHeight = Math.max(240, Math.ceil(y + MARGIN_Y - 12));
  return {
    logicalWidth: LOGICAL_WIDTH,
    logicalHeight,
    vlines,
    bgCmds,
    fgCmds,
  };
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function paintCommand(ctx: CanvasRenderingContext2D, cmd: DrawCmd): void {
  switch (cmd.kind) {
    case 'vline': {
      ctx.save();
      ctx.strokeStyle = cmd.color;
      ctx.lineWidth = cmd.width;
      ctx.beginPath();
      ctx.moveTo(cmd.x, cmd.y1);
      ctx.lineTo(cmd.x, cmd.y2);
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'hline': {
      ctx.save();
      ctx.strokeStyle = cmd.color;
      ctx.lineWidth = cmd.width;
      ctx.beginPath();
      ctx.moveTo(cmd.x1, cmd.y);
      ctx.lineTo(cmd.x2, cmd.y);
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'dot': {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cmd.cx, cmd.cy, cmd.radius, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = cmd.color;
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'text': {
      ctx.save();
      ctx.font = cmd.font;
      ctx.fillStyle = cmd.color;
      ctx.textBaseline = 'top';
      for (let i = 0; i < cmd.lines.length; i++) {
        const line = cmd.lines[i];
        if (line) {
          ctx.fillText(line, cmd.x, cmd.y + i * cmd.lineHeightPx);
        }
      }
      ctx.restore();
      break;
    }
    case 'pill': {
      ctx.save();
      drawRoundedRectPath(ctx, cmd.x, cmd.y, cmd.width, cmd.height, 3);
      if (cmd.fillColor) {
        ctx.fillStyle = cmd.fillColor;
        ctx.fill();
      }
      ctx.strokeStyle = cmd.borderColor;
      ctx.lineWidth = 1;
      ctx.stroke();
      if (cmd.text) {
        ctx.font = cmd.font;
        ctx.fillStyle = cmd.textColor;
        ctx.textBaseline = 'top';
        ctx.fillText(cmd.text, cmd.x + cmd.padX, cmd.y + cmd.padY, Math.max(10, cmd.width - cmd.padX * 2));
      }
      ctx.restore();
      break;
    }
    case 'image': {
      ctx.save();
      ctx.drawImage(cmd.drawable, cmd.x, cmd.y, cmd.width, cmd.height);
      ctx.strokeStyle = '#ececec';
      ctx.lineWidth = 1;
      ctx.strokeRect(cmd.x + 0.5, cmd.y + 0.5, cmd.width - 1, cmd.height - 1);
      ctx.restore();
      break;
    }
    case 'missing': {
      ctx.save();
      ctx.fillStyle = '#fafafa';
      ctx.fillRect(cmd.x, cmd.y, cmd.width, cmd.height);
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = '#d9d9d9';
      ctx.lineWidth = 1;
      ctx.strokeRect(cmd.x + 0.5, cmd.y + 0.5, cmd.width - 1, cmd.height - 1);
      ctx.setLineDash([]);
      ctx.font = cmd.font;
      ctx.fillStyle = '#9c9c9c';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const totalTextH = cmd.lines.length * cmd.lineHeightPx;
      const startY = cmd.y + Math.max(6, (cmd.height - totalTextH) * 0.5);
      const centerX = cmd.x + cmd.width * 0.5;
      for (let i = 0; i < cmd.lines.length; i++) {
        const line = cmd.lines[i];
        if (line) {
          ctx.fillText(line, centerX, startY + i * cmd.lineHeightPx, cmd.width - 12);
        }
      }
      ctx.restore();
      break;
    }
  }
}

function clampScale(requestedScale: number | undefined, logicalWidth: number, logicalHeight: number): number {
  let scale =
    typeof requestedScale === 'number' && Number.isFinite(requestedScale) && requestedScale > 0
      ? requestedScale
      : DEFAULT_SCALE;

  const limit = Math.min(
    MAX_SIDE / logicalWidth,
    MAX_SIDE / logicalHeight,
    Math.sqrt(MAX_PIXELS / (logicalWidth * logicalHeight))
  );
  if (limit < MIN_SCALE) {
    throw new Error(
      '当前导出内容过高，缩至最小倍率仍超出单张 PNG 的 16000 像素上限，请缩小导出范围或改用打印分页导出 PDF'
    );
  }
  if (limit < scale) {
    scale = Math.floor(limit * 100) / 100;
  }
  return scale;
}

/**
 * 方案 A：使用 Canvas 2D 直接排版并绘制打印大纲，生成 PNG Blob 与字节数组。
 */
export async function exportOutlineToPng(
  opts: ExportOutlinePngOptions
): Promise<ExportOutlinePngResult> {
  await waitForFontsReady();
  const typo = resolveEffectiveTypography(opts);
  const requestedScale =
    typeof opts.scale === 'number' && Number.isFinite(opts.scale) && opts.scale > 0
      ? opts.scale
      : DEFAULT_SCALE;
  const decodeScale = Math.max(1, Math.min(DEFAULT_SCALE, requestedScale));
  const targetMaxW = Math.ceil(THUMB_MAX_W * decodeScale);
  const targetMaxH = Math.ceil(THUMB_MAX_H * decodeScale);
  const { map: images, cleanup } = await preloadImages(
    opts.store,
    opts.assets,
    opts.scope,
    targetMaxW,
    targetMaxH
  );

  try {
    const measureCanvas = document.createElement('canvas');
    const measureCtx = measureCanvas.getContext('2d');
    if (!measureCtx) {
      throw new Error('无法创建 Canvas 2D 测量上下文');
    }

    // 第 1 遍：精确测量与排版布局
    const layout = layoutOutline(
      measureCtx,
      opts.store,
      opts.assets,
      images,
      typo,
      opts.scope
    );

    const actualScale = clampScale(opts.scale, layout.logicalWidth, layout.logicalHeight);
    const pixelWidth = Math.max(1, Math.round(layout.logicalWidth * actualScale));
    const pixelHeight = Math.max(1, Math.round(layout.logicalHeight * actualScale));

    // 第 2 遍：在白底 Canvas 2D 上绘制
    const canvas = document.createElement('canvas');
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('无法创建 Canvas 2D 绘图上下文');
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, pixelWidth, pixelHeight);
    ctx.setTransform(actualScale, 0, 0, actualScale, 0, 0);

    // 层序：分支竖线 -> 圆点/水平线/底框 -> 正文/图片/胶囊标签
    for (const cmd of layout.vlines) paintCommand(ctx, cmd);
    for (const cmd of layout.bgCmds) paintCommand(ctx, cmd);
    for (const cmd of layout.fgCmds) paintCommand(ctx, cmd);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((out) => {
        if (out) resolve(out);
        else reject(new Error('生成 PNG 图片失败'));
      }, 'image/png');
    });

    const bytes = new Uint8Array(await blob.arrayBuffer());
    const fileName = `${safeFileName(opts.store.project.meta.title)}.png`;

    return {
      blob,
      bytes,
      width: pixelWidth,
      height: pixelHeight,
      scale: actualScale,
      fileName,
    };
  } finally {
    cleanup();
  }
}

/**
 * 导出大纲为 PNG 并触发浏览器文件下载。
 */
export async function downloadOutlinePng(
  opts: ExportOutlinePngOptions
): Promise<ExportOutlinePngResult> {
  const result = await exportOutlineToPng(opts);
  const url = URL.createObjectURL(result.blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = result.fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 2000);
  return result;
}
