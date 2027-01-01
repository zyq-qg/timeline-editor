import {
  PICKER_ID_PROJECT,
  PROJECT_FILE_NAME,
  ext,
  guessMime,
  hasOwn,
  normalizeProject,
  safeFileName,
  setOwn,
  type Project,
  type TimelineStore,
} from '../core/index.ts';
import type { AssetRuntimeProvider } from '../ui/types.ts';
import { getAssetHandle } from './asset-handle-db.ts';

export interface FileWritableLike {
  write(data: Uint8Array | Blob | ArrayBuffer | string): Promise<void>;
  close(): Promise<void>;
  abort?(reason?: unknown): Promise<void>;
}

export interface FileHandleLike {
  readonly name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<FileWritableLike | WritableStream<Uint8Array>>;
  queryPermission?(desc?: { mode?: 'read' | 'readwrite' }): Promise<string>;
  requestPermission?(desc?: { mode?: 'read' | 'readwrite' }): Promise<string>;
}

/** 兼容原生 FileSystemDirectoryHandle 与内存 Mock 的目录句柄接口 */
export interface DirectoryHandleLike {
  readonly name: string;
  readonly kind?: 'directory';
  getFileHandle(name: string, opts?: { create?: boolean }): Promise<FileHandleLike>;
  getDirectoryHandle(name: string, opts?: { create?: boolean }): Promise<DirectoryHandleLike>;
  removeEntry?(name: string, opts?: { recursive?: boolean }): Promise<void>;
  entries?(): AsyncIterableIterator<[string, FileHandleLike | DirectoryHandleLike]>;
  isSameEntry?(other: DirectoryHandleLike): Promise<boolean>;
  queryPermission?(desc?: { mode?: 'read' | 'readwrite' }): Promise<string>;
  requestPermission?(desc?: { mode?: 'read' | 'readwrite' }): Promise<string>;
}

interface PickerWindow {
  showDirectoryPicker?: (opts?: {
    id?: string;
    mode?: 'read' | 'readwrite';
  }) => Promise<DirectoryHandleLike>;
}

export interface LoadProjectResult {
  warnings: string[];
  restored: number;
  missing: number;
  name: string;
  dirHandle: DirectoryHandleLike | null;
  project: Project;
}

export interface ReadDirectoryResult {
  jsonText: string;
  raw: unknown;
  project: Project;
  warnings: string[];
  name: string;
  assetBytes: Record<string, Uint8Array>;
}

export interface SaveProjectResult {
  mode: 'handle';
  name: string;
  skipped: number;
  savedRev: number;
  baseJson: string;
  dirHandle: DirectoryHandleLike;
  writtenAssets: number;
}

export interface WriteDirectoryResult {
  mode: 'handle';
  name: string;
  writtenAssets: number;
}

export interface RelinkResult {
  matched: number;
  stillMissing: number;
}

export interface LocalFileData {
  name: string;
  type: string;
  path: string;
  size: number;
  bytes: Uint8Array;
}

export interface CreateProjectFsioOptions {
  store: TimelineStore;
  assets: AssetRuntimeProvider;
  confirmOverwriteDirty?: () => Promise<boolean>;
  confirmOverwriteProject?: (folderName: string) => Promise<boolean>;
}

export interface ProjectFsio {
  open(): Promise<LoadProjectResult | null>;
  openDirectory(dirHandle: DirectoryHandleLike): Promise<LoadProjectResult>;
  readDirectory(dirHandle: DirectoryHandleLike | null | undefined): Promise<ReadDirectoryResult>;
  save(): Promise<SaveProjectResult>;
  saveAs(): Promise<SaveProjectResult>;
  pickProjectDirectory(): Promise<DirectoryHandleLike | null>;
  pickDirectoryForSave(): Promise<DirectoryHandleLike | null>;
  saveToDirectory(
    dirHandle: DirectoryHandleLike,
    opts?: { ensureSubfolderIfNonEmpty?: boolean; forceAllAssets?: boolean }
  ): Promise<SaveProjectResult>;
  writeProjectToDirectory(
    dirHandle: DirectoryHandleLike,
    project: Project,
    extraBytes?: Readonly<Record<string, Uint8Array>> | null
  ): Promise<WriteDirectoryResult>;
  relink(files: readonly File[]): Promise<RelinkResult>;
  reset(): void;
  adoptDirectory(
    dirHandle: DirectoryHandleLike | null | undefined,
    name?: string,
    baseJson?: string
  ): void;
  adoptFileName(name?: string): void;
  adoptProjectId?(id: string): void;
  restorePathAssetsFromHandles(project: Project): Promise<number>;
  setBase(json?: string): void;
  invalidateWrittenAssets(): void;
  downloadBytes(bytes: Uint8Array, name: string, mime?: string): void;
  supportsHandles(): boolean;
  readonly fileName: string;
  readonly hasHandle: boolean;
  readonly handle: DirectoryHandleLike | null;
  readonly baseJson: string;
  readonly projectId: string;
}

function getErrorName(err: unknown): string {
  if (err && typeof err === 'object' && 'name' in err) {
    return String((err as { name?: unknown }).name ?? '');
  }
  return '';
}

function toBlobPart(bytes: Uint8Array): BlobPart {
  if (bytes.buffer instanceof ArrayBuffer) {
    return bytes as Uint8Array<ArrayBuffer>;
  }
  return bytes.slice();
}

const RESERVED_WIN_STEM_RE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/** 校验相对项目目录路径安全性（拦截 ../、绝对路径、盘符、控制字符、反斜杠与 Windows 保留/非法名） */
export function isSafeRelativePath(relPath: string): boolean {
  if (typeof relPath !== 'string' || !relPath) return false;
  if (/[\x00-\x1f]/.test(relPath) || relPath.includes('\\')) return false;
  if (relPath.startsWith('/') || /^[a-zA-Z]:/.test(relPath)) return false;
  const parts = relPath.split('/');
  for (const seg of parts) {
    if (!seg || seg === '.' || seg === '..') return false;
    if (/[:<>"|?*]/.test(seg)) return false;
    if (/[ .]$/.test(seg)) return false;
    const dotIdx = seg.indexOf('.');
    const stem = dotIdx >= 0 ? seg.slice(0, dotIdx) : seg;
    if (RESERVED_WIN_STEM_RE.test(stem)) return false;
  }
  return true;
}

function hashAssetBytes(bytes: Uint8Array): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < bytes.byteLength; i++) {
    const b = bytes[i]!;
    h1 ^= b;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= b ^ (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${bytes.byteLength}:${(h1 >>> 0).toString(16)}_${(h2 >>> 0).toString(16)}`;
}

function parseProjectJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${PROJECT_FILE_NAME} 已损坏，无法解析`);
  }
}

async function writeBytesToWritable(
  writable: FileWritableLike | WritableStream<Uint8Array>,
  bytes: Uint8Array
): Promise<void> {
  if (typeof (writable as FileWritableLike).write === 'function') {
    const target = writable as FileWritableLike;
    try {
      await target.write(bytes);
      await target.close();
    } catch (err) {
      await target.abort?.(err)?.catch(() => {});
      throw err;
    }
    return;
  }
  const writer = (writable as WritableStream<Uint8Array>).getWriter();
  try {
    await writer.write(bytes);
    await writer.close();
  } catch (err) {
    await writer.abort?.(err)?.catch(() => {});
    throw err;
  }
}

export async function ensureDirPermission(
  handle: DirectoryHandleLike | null | undefined,
  mode: 'read' | 'readwrite'
): Promise<boolean> {
  if (!handle) return false;
  if (typeof handle.queryPermission !== 'function') return true;
  try {
    const current = await handle.queryPermission({ mode });
    if (current === 'granted') return true;
    if (typeof handle.requestPermission !== 'function') return false;
    return (await handle.requestPermission({ mode })) === 'granted';
  } catch {
    return false;
  }
}

export async function readFileAtRelPath(
  rootDir: DirectoryHandleLike,
  relPath: string
): Promise<Uint8Array> {
  if (!isSafeRelativePath(relPath)) {
    throw new Error(`不安全的文件路径：${relPath}`);
  }
  const parts = relPath.split('/');
  let dir: DirectoryHandleLike = rootDir;
  for (let i = 0; i < parts.length - 1; i++) {
    dir = await dir.getDirectoryHandle(parts[i]!, { create: false });
  }
  const fh = await dir.getFileHandle(parts[parts.length - 1]!, { create: false });
  const file = await fh.getFile();
  return new Uint8Array(await file.arrayBuffer());
}

export async function writeFileAtRelPath(
  rootDir: DirectoryHandleLike,
  relPath: string,
  bytes: Uint8Array
): Promise<void> {
  if (!isSafeRelativePath(relPath)) {
    throw new Error(`不安全的文件路径：${relPath}`);
  }
  const parts = relPath.split('/');
  let dir: DirectoryHandleLike = rootDir;
  for (let i = 0; i < parts.length - 1; i++) {
    dir = await dir.getDirectoryHandle(parts[i]!, { create: true });
  }
  const fh = await dir.getFileHandle(parts[parts.length - 1]!, { create: true });
  const writable = await fh.createWritable();
  await writeBytesToWritable(writable, bytes);
}

async function hasAnyEntry(dir: DirectoryHandleLike): Promise<boolean> {
  if (typeof dir.entries !== 'function') return false;
  for await (const _entry of dir.entries()) {
    return true;
  }
  return false;
}

async function hasTimelineJson(dir: DirectoryHandleLike): Promise<boolean> {
  try {
    await dir.getFileHandle(PROJECT_FILE_NAME, { create: false });
    return true;
  } catch {
    return false;
  }
}

export function triggerBlobDownload(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 2000);
}

export function readLocalFile(file: File): Promise<LocalFileData> {
  return new Promise<LocalFileData>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => {
      reject(new Error(`读取文件「${file?.name || '未知文件'}」失败`));
    };
    reader.onload = () => {
      if (!(reader.result instanceof ArrayBuffer)) {
        reject(new Error(`读取文件「${file?.name || '未知文件'}」失败`));
        return;
      }
      const pathVal = (file as File & { path?: unknown }).path;
      resolve({
        name: file.name,
        type: file.type || guessMime(file.name),
        path: typeof pathVal === 'string' ? pathVal : '',
        size: file.size,
        bytes: new Uint8Array(reader.result),
      });
    };
    reader.readAsArrayBuffer(file);
  });
}

function stableProjectIdFromDir(dirName: string): string {
  const safe = safeFileName(dirName || 'project');
  return `prj_${safe}`;
}

async function isSameDirHandle(
  a: DirectoryHandleLike | null | undefined,
  b: DirectoryHandleLike | null | undefined
): Promise<boolean> {
  if (!a || !b) return false;
  if (a === b) return true;
  if (typeof a.isSameEntry === 'function') {
    try {
      return await a.isSameEntry(b);
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * 项目文件夹读写控制器（timeline.json + assets/）：
 * - 纯本地文件夹直接读写，彻底移除 .zip；
 * - 保存时维护 writtenAssets 签名集合，已落盘的媒体文件不重复写入，仅覆盖几十 KB 的 timeline.json；
 * - 打开外部引用（mode: 'path'）素材时自动尝试从 IndexedDB 恢复已授权文件句柄。
 */
export function createProjectFsio(opts: CreateProjectFsioOptions): ProjectFsio {
  const { store, assets, confirmOverwriteDirty, confirmOverwriteProject } = opts;

  let dirHandle: DirectoryHandleLike | null = null;
  let folderName = '';
  let localBaseJson = '';
  let projectId = '';
  let sessionEpoch = 0;
  let saveEpoch = 0;
  let latestSavedTarget: {
    dir: DirectoryHandleLike;
    jsonText: string;
    rev: number;
    sessionEpoch: number;
    saveEpoch: number;
  } | null = null;
  // 已成功写入当前 dirHandle 的内嵌素材签名（assetId:file:byteLength）
  const writtenAssets = new Set<string>();

  function getPickerWindow(): PickerWindow {
    return (typeof window !== 'undefined' ? window : globalThis) as unknown as PickerWindow;
  }

  function supportsHandles(): boolean {
    const win = getPickerWindow();
    return typeof win.showDirectoryPicker === 'function';
  }

  function assetSignature(id: string, file: string, bytes: Uint8Array): string {
    return `${id}\0${file}\0${hashAssetBytes(bytes)}`;
  }

  async function readDirectory(
    target: DirectoryHandleLike | null | undefined
  ): Promise<ReadDirectoryResult> {
    if (!target) {
      throw new Error('没有可读取的项目文件夹句柄');
    }
    const readable = await ensureDirPermission(target, 'read');
    if (!readable) {
      throw new DOMException('未获得项目文件夹读取权限', 'NotAllowedError');
    }

    let rawBytes: Uint8Array;
    try {
      rawBytes = await readFileAtRelPath(target, PROJECT_FILE_NAME);
    } catch (err) {
      if (getErrorName(err) === 'NotFoundError') {
        throw new Error(`所选文件夹中没有 ${PROJECT_FILE_NAME}，不是时间轴项目文件夹`);
      }
      throw err;
    }

    const jsonText = new TextDecoder('utf-8').decode(rawBytes);
    const raw = parseProjectJson(jsonText);
    const checked = normalizeProject(raw);

    const assetBytes: Record<string, Uint8Array> = {};
    for (const id of Object.keys(checked.project.assets)) {
      if (!hasOwn(checked.project.assets, id)) continue;
      const asset = checked.project.assets[id];
      if (!asset || asset.mode !== 'embed' || !asset.file) continue;
      if (!isSafeRelativePath(asset.file)) continue;
      try {
        setOwn(assetBytes, id, await readFileAtRelPath(target, asset.file));
      } catch {
        // 单个素材缺失不阻断项目打开，打开后会提示重新关联
      }
    }

    return {
      jsonText,
      raw,
      project: checked.project,
      warnings: checked.warnings,
      name: target.name || '',
      assetBytes,
    };
  }

  async function restorePathAssetsFromHandles(project: Project): Promise<number> {
    let restoredCount = 0;
    const ids = Object.keys(project.assets);
    for (const id of ids) {
      if (!hasOwn(project.assets, id)) continue;
      const asset = project.assets[id];
      if (!asset || asset.mode !== 'path' || assets.has(id)) continue;
      const fh = await getAssetHandle(id);
      if (!fh) continue;
      const permHandle = fh as FileSystemFileHandle & {
        queryPermission?: (desc?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
      };
      if (typeof permHandle.queryPermission === 'function') {
        try {
          if ((await permHandle.queryPermission({ mode: 'read' })) !== 'granted') continue;
        } catch {
          continue;
        }
      }
      try {
        const file = await fh.getFile();
        const bytes = new Uint8Array(await file.arrayBuffer());
        assets.adopt(id, bytes, file.type || asset.mime || guessMime(asset.name));
        restoredCount++;
      } catch {
        // 原文件已移动或删除，留给用户手动重新关联
      }
    }
    return restoredCount;
  }

  async function openDirectory(target: DirectoryHandleLike): Promise<LoadProjectResult> {
    const startRev = store.rev;
    const result = await readDirectory(target);

    if (store.rev !== startRev && store.isDirty()) {
      if (confirmOverwriteDirty) {
        const ok = await confirmOverwriteDirty();
        if (!ok) {
          throw new DOMException('用户取消覆盖未保存修改', 'AbortError');
        }
      } else {
        throw new Error('打开项目期间检测到新的未保存修改，已中止载入以保护当前内容');
      }
    }

    // 保留当前会话中已加载字节的 path 素材（若 path 和 name 一致）
    const previous = new Map<string, { name: string; path: string; bytes: Uint8Array }>();
    for (const id of Object.keys(store.project.assets)) {
      if (!hasOwn(store.project.assets, id)) continue;
      const prevAsset = store.project.assets[id];
      const prevBytes = assets.bytesOf(id);
      if (prevAsset && prevBytes) {
        previous.set(id, { name: prevAsset.name, path: prevAsset.path, bytes: prevBytes });
      }
    }

    sessionEpoch++;
    latestSavedTarget = null;
    assets.clear();
    writtenAssets.clear();

    let restored = 0;
    for (const id of Object.keys(result.project.assets)) {
      if (!hasOwn(result.project.assets, id)) continue;
      const asset = result.project.assets[id];
      if (!asset) continue;
      const bytes = hasOwn(result.assetBytes, id) ? result.assetBytes[id] : undefined;
      if (asset.mode === 'embed' && bytes) {
        assets.adopt(id, bytes, asset.mime);
        const fileRel = asset.file || `assets/${id}.${ext(asset.name) || 'bin'}`;
        writtenAssets.add(assetSignature(id, fileRel, bytes));
        restored++;
      } else if (asset.mode === 'path') {
        const old = previous.get(id);
        if (old && old.name === asset.name && old.path === asset.path) {
          assets.adopt(id, old.bytes, asset.mime);
          restored++;
        }
      }
    }

    await restorePathAssetsFromHandles(result.project);

    dirHandle = target;
    folderName = target.name || '';
    projectId = stableProjectIdFromDir(folderName);

    const savedAt = new Date().toISOString();
    store.load(result.project, {
      unsaved: false,
      savedAt,
      savedKind: 'file',
    });
    localBaseJson = store.serialize();

    const missing = assets.missingIds(result.project).length;
    return {
      warnings: result.warnings,
      restored,
      missing,
      name: folderName,
      dirHandle: target,
      project: result.project,
    };
  }

  async function pickProjectDirectory(): Promise<DirectoryHandleLike | null> {
    const win = getPickerWindow();
    if (typeof win.showDirectoryPicker !== 'function') {
      throw new Error('当前浏览器不支持直接读写本地文件夹，请使用 Chrome 或 Edge 打开');
    }
    return await win.showDirectoryPicker({
      id: PICKER_ID_PROJECT,
      mode: 'readwrite',
    });
  }

  async function pickDirectoryForSave(): Promise<DirectoryHandleLike | null> {
    return await pickProjectDirectory();
  }

  async function open(): Promise<LoadProjectResult | null> {
    const picked = await pickProjectDirectory();
    if (!picked) return null;
    return await openDirectory(picked);
  }

  async function writeProjectAssetsAndJson(
    target: DirectoryHandleLike,
    project: Project,
    jsonText: string,
    extraBytes?: Readonly<Record<string, Uint8Array>> | null,
    useIncrementalCache = false
  ): Promise<{ skipped: number; writtenCount: number; writtenSigs: string[] }> {
    let skipped = 0;
    let writtenCount = 0;
    const writtenSigs: string[] = [];
    const projectAssets = project.assets || {};

    for (const id of Object.keys(projectAssets)) {
      if (!hasOwn(projectAssets, id)) continue;
      const asset = projectAssets[id];
      if (!asset || asset.mode !== 'embed') continue;
      const extra = extraBytes && hasOwn(extraBytes, id) ? extraBytes[id] : undefined;
      const bytes = extra ?? assets.bytesOf(id);
      if (!bytes) {
        skipped++;
        continue;
      }
      const relPath = asset.file || `assets/${id}.${ext(asset.name) || 'bin'}`;
      if (!isSafeRelativePath(relPath)) {
        skipped++;
        continue;
      }
      const sig = assetSignature(id, relPath, bytes);
      if (useIncrementalCache && writtenAssets.has(sig)) {
        continue;
      }
      await writeFileAtRelPath(target, relPath, bytes);
      writtenSigs.push(sig);
      writtenCount++;
    }

    const encoded = new TextEncoder().encode(jsonText);
    await writeFileAtRelPath(target, PROJECT_FILE_NAME, encoded);
    return { skipped, writtenCount, writtenSigs };
  }

  async function resolveSaveTarget(
    picked: DirectoryHandleLike,
    ensureSubfolderIfNonEmpty: boolean
  ): Promise<DirectoryHandleLike> {
    if (!ensureSubfolderIfNonEmpty) return picked;

    const alreadyProject = await hasTimelineJson(picked);
    if (alreadyProject) {
      const isCurrent = await isSameDirHandle(picked, dirHandle);
      if (!isCurrent && confirmOverwriteProject) {
        const ok = await confirmOverwriteProject(picked.name || '该文件夹');
        if (!ok) {
          throw new DOMException('用户取消覆盖已有项目', 'AbortError');
        }
      }
      return picked;
    }

    const nonEmpty = await hasAnyEntry(picked);
    if (!nonEmpty) return picked;

    // 防止直接把桌面/文档等非空目录变成项目文件夹：自动在其下新建项目同名子文件夹
    const baseName = safeFileName(store.project.meta.title || '未命名项目');
    let existingSub: DirectoryHandleLike | null = null;
    try {
      existingSub = await picked.getDirectoryHandle(baseName, { create: false });
    } catch {
      existingSub = null;
    }
    if (existingSub && (await hasTimelineJson(existingSub))) {
      const isCurrent = await isSameDirHandle(existingSub, dirHandle);
      if (!isCurrent && confirmOverwriteProject) {
        const ok = await confirmOverwriteProject(baseName);
        if (!ok) {
          throw new DOMException('用户取消覆盖已有项目', 'AbortError');
        }
      }
      return existingSub;
    }
    return existingSub ?? (await picked.getDirectoryHandle(baseName, { create: true }));
  }

  async function saveToDirectory(
    target: DirectoryHandleLike,
    saveOpts?: { ensureSubfolderIfNonEmpty?: boolean; forceAllAssets?: boolean }
  ): Promise<SaveProjectResult> {
    const mySessionEpoch = sessionEpoch;
    const mySaveEpoch = ++saveEpoch;
    const prevDirHandle = dirHandle;
    const prevProjectId = projectId;

    const writable = await ensureDirPermission(target, 'readwrite');
    if (!writable) {
      throw new DOMException('未获得项目文件夹写入权限', 'NotAllowedError');
    }

    const resolvedDir = await resolveSaveTarget(
      target,
      saveOpts?.ensureSubfolderIfNonEmpty === true
    );

    const samePrevDir = await isSameDirHandle(resolvedDir, prevDirHandle);
    const useIncCache =
      mySessionEpoch === sessionEpoch && samePrevDir && !saveOpts?.forceAllAssets;

    store.breakCoalesce();
    const rev = store.rev;
    const jsonText = store.serialize();
    const project = JSON.parse(jsonText) as Project;

    if (
      mySessionEpoch === sessionEpoch &&
      (!latestSavedTarget ||
        latestSavedTarget.sessionEpoch !== sessionEpoch ||
        mySaveEpoch >= latestSavedTarget.saveEpoch)
    ) {
      latestSavedTarget = {
        dir: resolvedDir,
        jsonText,
        rev,
        sessionEpoch: mySessionEpoch,
        saveEpoch: mySaveEpoch,
      };
    }

    const { skipped, writtenCount, writtenSigs } = await writeProjectAssetsAndJson(
      resolvedDir,
      project,
      jsonText,
      null,
      useIncCache
    );

    if (mySessionEpoch !== sessionEpoch) {
      return {
        mode: 'handle',
        name: resolvedDir.name || safeFileName(project.meta.title),
        skipped,
        savedRev: rev,
        baseJson: jsonText,
        dirHandle: resolvedDir,
        writtenAssets: writtenCount,
      };
    }

    if (mySaveEpoch < saveEpoch) {
      // 期间已有更新的保存启动或完成：禁止用旧快照覆盖内存句柄/基线，并在同目录时补写最新 JSON
      if (
        latestSavedTarget &&
        latestSavedTarget.sessionEpoch === sessionEpoch &&
        (await isSameDirHandle(latestSavedTarget.dir, resolvedDir))
      ) {
        await writeFileAtRelPath(
          resolvedDir,
          PROJECT_FILE_NAME,
          new TextEncoder().encode(latestSavedTarget.jsonText)
        ).catch(() => {});
      }
      return {
        mode: 'handle',
        name: resolvedDir.name || safeFileName(project.meta.title),
        skipped,
        savedRev: rev,
        baseJson: jsonText,
        dirHandle: resolvedDir,
        writtenAssets: writtenCount,
      };
    }

    if (!samePrevDir || saveOpts?.forceAllAssets) {
      writtenAssets.clear();
    }
    for (const sig of writtenSigs) {
      writtenAssets.add(sig);
    }
    dirHandle = resolvedDir;
    folderName = resolvedDir.name || safeFileName(project.meta.title);
    if (samePrevDir && prevProjectId) {
      projectId = prevProjectId;
    } else {
      const baseId = stableProjectIdFromDir(folderName);
      if (!samePrevDir && prevProjectId && baseId === prevProjectId) {
        const suffix = `${Date.now().toString(36).slice(-4)}${Math.random().toString(36).slice(2, 6)}`;
        projectId = `${baseId}_${suffix}`;
      } else {
        projectId = baseId;
      }
    }
    localBaseJson = jsonText;

    return {
      mode: 'handle',
      name: folderName,
      skipped,
      savedRev: rev,
      baseJson: jsonText,
      dirHandle: resolvedDir,
      writtenAssets: writtenCount,
    };
  }

  async function save(): Promise<SaveProjectResult> {
    if (!dirHandle) {
      return await saveAs();
    }
    return await saveToDirectory(dirHandle, { ensureSubfolderIfNonEmpty: false });
  }

  async function saveAs(): Promise<SaveProjectResult> {
    const picked = await pickDirectoryForSave();
    if (!picked) {
      throw new DOMException('用户取消选择文件夹', 'AbortError');
    }
    return await saveToDirectory(picked, {
      ensureSubfolderIfNonEmpty: true,
      forceAllAssets: true,
    });
  }

  async function writeProjectToDirectory(
    target: DirectoryHandleLike,
    project: Project,
    extraBytes?: Readonly<Record<string, Uint8Array>> | null
  ): Promise<WriteDirectoryResult> {
    const writable = await ensureDirPermission(target, 'readwrite');
    if (!writable) {
      throw new DOMException('未获得项目文件夹写入权限', 'NotAllowedError');
    }
    const jsonText = JSON.stringify(project, null, 2);
    const { writtenCount } = await writeProjectAssetsAndJson(
      target,
      project,
      jsonText,
      extraBytes,
      false
    );
    return {
      mode: 'handle',
      name: target.name || '',
      writtenAssets: writtenCount,
    };
  }

  async function relink(files: readonly File[]): Promise<RelinkResult> {
    const startEpoch = sessionEpoch;
    const loaded = await Promise.all(
      files.map((file) => readLocalFile(file).catch(() => null))
    );
    if (sessionEpoch !== startEpoch) {
      return { matched: 0, stillMissing: assets.missingIds(store.project).length };
    }

    const byName = new Map<string, LocalFileData>();
    const byPath = new Map<string, LocalFileData>();
    for (const item of loaded) {
      if (!item) continue;
      if (item.name && !byName.has(item.name.toLowerCase())) {
        byName.set(item.name.toLowerCase(), item);
      }
      if (item.path && !byPath.has(item.path.toLowerCase())) {
        byPath.set(item.path.toLowerCase(), item);
      }
    }

    let matched = 0;
    const projectAssets = store.project.assets;
    for (const id of Object.keys(projectAssets)) {
      if (!hasOwn(projectAssets, id) || assets.has(id)) continue;
      const asset = projectAssets[id];
      if (!asset) continue;
      const candidate =
        (asset.path ? byPath.get(asset.path.toLowerCase()) : undefined) ??
        (asset.name ? byName.get(asset.name.toLowerCase()) : undefined);
      if (candidate) {
        assets.adopt(id, candidate.bytes, candidate.type || asset.mime || guessMime(asset.name));
        matched++;
      }
    }

    return {
      matched,
      stillMissing: assets.missingIds(store.project).length,
    };
  }

  function reset(): void {
    sessionEpoch++;
    latestSavedTarget = null;
    dirHandle = null;
    folderName = '';
    localBaseJson = '';
    projectId = '';
    writtenAssets.clear();
    assets.clear();
  }

  function adoptDirectory(
    handle: DirectoryHandleLike | null | undefined,
    name?: string,
    baseJson?: string
  ): void {
    sessionEpoch++;
    latestSavedTarget = null;
    dirHandle = handle ?? null;
    folderName = name ?? handle?.name ?? '';
    projectId = folderName ? stableProjectIdFromDir(folderName) : '';
    if (typeof baseJson === 'string') {
      localBaseJson = baseJson;
    }
    writtenAssets.clear();
  }

  function adoptFileName(name?: string): void {
    sessionEpoch++;
    latestSavedTarget = null;
    folderName = name ?? '';
    dirHandle = null;
    projectId = '';
    localBaseJson = '';
    writtenAssets.clear();
  }

  function adoptProjectId(id: string): void {
    if (id && id.trim()) {
      projectId = id.trim();
    }
  }

  function setBase(json?: string): void {
    localBaseJson = typeof json === 'string' ? json : '';
  }

  function invalidateWrittenAssets(): void {
    writtenAssets.clear();
  }

  function downloadBytes(bytes: Uint8Array, name: string, mime = 'application/octet-stream'): void {
    const blob = new Blob([toBlobPart(bytes)], { type: mime });
    triggerBlobDownload(blob, name);
  }

  return {
    open,
    openDirectory,
    readDirectory,
    save,
    saveAs,
    pickProjectDirectory,
    pickDirectoryForSave,
    saveToDirectory,
    writeProjectToDirectory,
    relink,
    reset,
    adoptDirectory,
    adoptFileName,
    adoptProjectId,
    restorePathAssetsFromHandles,
    setBase,
    invalidateWrittenAssets,
    downloadBytes,
    supportsHandles,
    get fileName(): string {
      return folderName;
    },
    get hasHandle(): boolean {
      return dirHandle !== null;
    },
    get handle(): DirectoryHandleLike | null {
      return dirHandle;
    },
    get baseJson(): string {
      return localBaseJson;
    },
    get projectId(): string {
      return projectId;
    },
  };
}
