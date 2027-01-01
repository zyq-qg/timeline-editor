/* 多数据目录检查与无损合并引擎：
 * 严格限定白名单（settings.json、projects.json、drafts/、knowledge/、fonts/），
 * 合并前自动备份目标目录原有核心文件至 <target>/_merge_backup/<ts>/，
 * 绝不修改或删除任何来源目录，绝不碰白名单以外的用户文件。 */

import {
  KNOWLEDGE_DIR_NAME,
  KNOWLEDGE_FILE_NAME,
  MAX_FONTS,
  PROJECT_FILE_NAME,
  PROJECTS_REGISTRY_FILE,
  createEmptyKnowledgeData,
  defaultAppSettings,
  hasOwn,
  isAllowedFontFormat,
  normalizeAppSettings,
  normalizeKnowledgeData,
  parseAppSettingsJson,
  safeFileName,
  serializeAppSettings,
  setOwn,
  sha256Hex,
  uid,
  type AppSettings,
  type Asset,
  type FontEntry,
  type FontFormat,
  type FreeformComment,
  type KnowledgeCategory,
  type KnowledgeData,
  type TimelineNode,
} from '../core/index.ts';
import {
  ensureDirPermission,
  isSafeRelativePath,
  readFileAtRelPath,
  writeFileAtRelPath,
  type DirectoryHandleLike,
  type FileHandleLike,
} from './fsio.ts';
import {
  PROJECTS_REGISTRY_SCHEMA_VERSION,
  type ProjectRegistryEntry,
} from './project-registry.ts';

export const APP_DATA_WHITELIST: ReadonlySet<string> = new Set([
  'settings.json',
  PROJECTS_REGISTRY_FILE,
  'fonts',
  'drafts',
  KNOWLEDGE_DIR_NAME,
  '_merge_backup',
]);

const DRAFTS_DIR_NAME = 'drafts';
const BACKUP_DIR_NAME = '_backup';
const DRAFT_META_FILE = 'draft-meta.json';
const MERGE_BACKUP_DIR_NAME = '_merge_backup';

export interface DataDirSummary {
  readonly name: string;
  readonly isAppRoot: boolean;
  readonly hasUnrelatedFiles: boolean;
  readonly unrelatedSample: readonly string[];
  readonly hasSettings: boolean;
  readonly projectCount: number;
  readonly draftCount: number;
  readonly knowledgeNodeCount: number;
  readonly fontFileCount: number;
}

export interface DataDirMergeOptions {
  /** 合并目标目录（会先备份到 _merge_backup/<ts>/，再写入合并结果） */
  readonly target: DirectoryHandleLike;
  /** 1..N 个来源目录（全程只读，绝不修改或删除） */
  readonly sources: readonly DirectoryHandleLike[];
  /**
   * settings.json 单选索引：
   * - `-1` 表示采用 target 的 settings.json；
   * - `0..sources.length-1` 表示采用对应来源目录的 settings.json；
   * - 未找到时回退 defaultAppSettings()。
   */
  readonly settingsChoiceIndex: number;
  /** 便于测试注入固定时间戳 */
  readonly now?: () => Date;
}

export interface DataDirMergeReport {
  readonly backupDirName: string;
  readonly settingsSourceName: string;
  readonly projects: {
    readonly total: number;
    readonly added: number;
    readonly updated: number;
  };
  readonly drafts: {
    readonly copied: number;
    readonly renamed: number;
    readonly skippedDuplicates: number;
    readonly backupsCopied: number;
  };
  readonly knowledge: {
    readonly categoriesAdded: number;
    readonly nodesAdded: number;
    readonly nodesSkippedDuplicates: number;
    readonly assetsCopied: number;
    readonly assetsDeduped: number;
  };
  readonly fonts: {
    readonly copied: number;
    readonly deduped: number;
    readonly registeredInSettings: number;
    readonly skippedLimit: number;
  };
  readonly warnings: readonly string[];
}

function stripBom(text: string): string {
  return text.replace(/^\uFEFF/, '');
}

function decodeUtf8(bytes: Uint8Array): string {
  return stripBom(new TextDecoder('utf-8').decode(bytes));
}

function encodeUtf8(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function isDirHandle(entry: FileHandleLike | DirectoryHandleLike): entry is DirectoryHandleLike {
  return (
    typeof (entry as DirectoryHandleLike).getFileHandle === 'function' &&
    typeof (entry as DirectoryHandleLike).getDirectoryHandle === 'function'
  );
}

async function listEntries(
  dir: DirectoryHandleLike,
): Promise<Array<[string, FileHandleLike | DirectoryHandleLike]>> {
  const out: Array<[string, FileHandleLike | DirectoryHandleLike]> = [];
  if (typeof dir.entries !== 'function') return out;
  try {
    for await (const pair of dir.entries()) {
      out.push(pair);
    }
  } catch {
    /* 忽略不可枚举目录 */
  }
  return out;
}

async function tryReadBytes(dir: DirectoryHandleLike, relPath: string): Promise<Uint8Array | null> {
  try {
    return await readFileAtRelPath(dir, relPath);
  } catch {
    return null;
  }
}

async function tryGetSubDir(
  dir: DirectoryHandleLike,
  name: string,
): Promise<DirectoryHandleLike | null> {
  try {
    return await dir.getDirectoryHandle(name, { create: false });
  } catch {
    return null;
  }
}

/** 检测目录是否为程序根目录（含 dist/index.html 或 index.html） */
export async function detectIsAppRoot(dir: DirectoryHandleLike): Promise<boolean> {
  try {
    const distSub = await dir.getDirectoryHandle('dist', { create: false });
    await distSub.getFileHandle('index.html', { create: false });
    return true;
  } catch {
    try {
      await dir.getFileHandle('index.html', { create: false });
      return true;
    } catch {
      return false;
    }
  }
}

function formatBackupStamp(date: Date): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    '-',
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds()),
  ].join('');
}

function normalizeDiskPathKey(diskPath: string): string {
  const trimmed = diskPath.trim().replace(/\\/g, '/').replace(/\/+$/, '');
  if (!trimmed) return '';
  // Windows 盘符路径大小写不敏感归一化
  if (/^[a-zA-Z]:\//.test(trimmed) || /^[a-zA-Z]:$/.test(trimmed)) {
    return trimmed.toLowerCase();
  }
  return trimmed;
}

function normalizeRegistryEntry(raw: unknown): ProjectRegistryEntry | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === 'string' && r.id.trim() ? r.id.trim() : '';
  const folderName = typeof r.folderName === 'string' ? r.folderName.trim() : '';
  if (!id || !folderName) return null;
  const now = new Date().toISOString();
  const updatedAt = typeof r.updatedAt === 'string' && r.updatedAt ? r.updatedAt : now;
  const entry: ProjectRegistryEntry = {
    id,
    title: typeof r.title === 'string' && r.title.trim() ? r.title.trim() : folderName,
    folderName,
    pageCount:
      typeof r.pageCount === 'number' && Number.isFinite(r.pageCount)
        ? Math.max(0, Math.round(r.pageCount))
        : 0,
    nodeCount:
      typeof r.nodeCount === 'number' && Number.isFinite(r.nodeCount)
        ? Math.max(0, Math.round(r.nodeCount))
        : 0,
    createdAt: typeof r.createdAt === 'string' && r.createdAt ? r.createdAt : updatedAt,
    updatedAt,
    lastOpenedAt: typeof r.lastOpenedAt === 'string' && r.lastOpenedAt ? r.lastOpenedAt : updatedAt,
  };
  if (typeof r.diskPath === 'string' && r.diskPath.trim()) {
    entry.diskPath = r.diskPath.trim();
  }
  return entry;
}

async function readProjectsList(dir: DirectoryHandleLike): Promise<ProjectRegistryEntry[]> {
  const bytes = await tryReadBytes(dir, PROJECTS_REGISTRY_FILE);
  if (!bytes) return [];
  try {
    const parsed = JSON.parse(decodeUtf8(bytes)) as { projects?: unknown };
    if (!Array.isArray(parsed?.projects)) return [];
    const out: ProjectRegistryEntry[] = [];
    for (const item of parsed.projects) {
      const entry = normalizeRegistryEntry(item);
      if (entry) out.push(entry);
    }
    return out;
  } catch {
    return [];
  }
}

async function readKnowledgeFromDir(dir: DirectoryHandleLike): Promise<KnowledgeData | null> {
  const kDir = await tryGetSubDir(dir, KNOWLEDGE_DIR_NAME);
  if (!kDir) return null;
  const bytes = await tryReadBytes(kDir, KNOWLEDGE_FILE_NAME);
  if (!bytes) return null;
  try {
    return normalizeKnowledgeData(JSON.parse(decodeUtf8(bytes)));
  } catch {
    return null;
  }
}

async function readSettingsOptional(dir: DirectoryHandleLike): Promise<AppSettings | null> {
  const bytes = await tryReadBytes(dir, 'settings.json');
  if (!bytes) return null;
  return parseAppSettingsJson(decodeUtf8(bytes));
}

function detectFontFormat(fileName: string): FontFormat | null {
  const dot = fileName.lastIndexOf('.');
  if (dot < 0) return null;
  const ext = fileName.slice(dot + 1).toLowerCase();
  return isAllowedFontFormat(ext) ? ext : null;
}

function uniqueFileName(baseName: string, usedLower: Set<string>): string {
  const clean = safeFileName(baseName);
  const dot = clean.lastIndexOf('.');
  const stem = dot > 0 ? clean.slice(0, dot) : clean;
  const ext = dot > 0 ? clean.slice(dot) : '';
  let candidate = `${stem}${ext}`;
  let idx = 2;
  while (usedLower.has(candidate.toLowerCase())) {
    candidate = `${stem}_${idx}${ext}`;
    idx++;
  }
  usedLower.add(candidate.toLowerCase());
  return candidate;
}

async function listFontFiles(dir: DirectoryHandleLike): Promise<Array<{ name: string; bytes: Uint8Array }>> {
  const fDir = await tryGetSubDir(dir, 'fonts');
  if (!fDir) return [];
  const entries = await listEntries(fDir);
  const out: Array<{ name: string; bytes: Uint8Array }> = [];
  for (const [name, handle] of entries) {
    if (isDirHandle(handle)) continue;
    if (!detectFontFormat(name)) continue;
    try {
      const file = await handle.getFile();
      out.push({ name, bytes: new Uint8Array(await file.arrayBuffer()) });
    } catch {
      /* 忽略单个损坏或不可读字体 */
    }
  }
  return out;
}

/** 扫描并汇总单个数据目录的 5 类核心数据及是否包含程序外无关文件（严格只读） */
export async function inspectDataDir(dir: DirectoryHandleLike): Promise<DataDirSummary> {
  const isAppRoot = await detectIsAppRoot(dir);
  const topEntries = await listEntries(dir);
  const unrelated: string[] = [];
  for (const [name] of topEntries) {
    if (!APP_DATA_WHITELIST.has(name)) {
      unrelated.push(name);
    }
  }

  const hasSettings = (await tryReadBytes(dir, 'settings.json')) !== null;
  const projects = await readProjectsList(dir);

  let draftCount = 0;
  const draftsDir = await tryGetSubDir(dir, DRAFTS_DIR_NAME);
  if (draftsDir) {
    for (const [name, entry] of await listEntries(draftsDir)) {
      if (name === BACKUP_DIR_NAME || name.startsWith('_') || !isDirHandle(entry)) continue;
      if ((await tryReadBytes(entry, PROJECT_FILE_NAME)) !== null) {
        draftCount++;
      }
    }
  }

  const kData = await readKnowledgeFromDir(dir);
  const knowledgeNodeCount = kData ? Object.keys(kData.nodes).length : 0;

  let fontFileCount = 0;
  const fontsDir = await tryGetSubDir(dir, 'fonts');
  if (fontsDir) {
    for (const [name, entry] of await listEntries(fontsDir)) {
      if (!isDirHandle(entry) && detectFontFormat(name)) fontFileCount++;
    }
  }

  return {
    name: dir.name || '未命名目录',
    isAppRoot,
    hasUnrelatedFiles: unrelated.length > 0,
    unrelatedSample: unrelated.slice(0, 4),
    hasSettings,
    projectCount: projects.length,
    draftCount,
    knowledgeNodeCount,
    fontFileCount,
  };
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  for (let i = 0; i < a.byteLength; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

async function copyAllFilesRecursively(
  srcDir: DirectoryHandleLike,
  dstDir: DirectoryHandleLike,
  prefix = '',
): Promise<void> {
  const stack: Array<{ src: DirectoryHandleLike; relPrefix: string }> = [
    { src: srcDir, relPrefix: prefix },
  ];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    const items = await listEntries(cur.src);
    for (const [name, entry] of items) {
      const rel = cur.relPrefix ? `${cur.relPrefix}/${name}` : name;
      if (isDirHandle(entry)) {
        stack.push({ src: entry, relPrefix: rel });
      } else {
        const f = await entry.getFile();
        await writeFileAtRelPath(dstDir, rel, new Uint8Array(await f.arrayBuffer()));
      }
    }
  }
}

/** 合并单个来源目录的知识库到目标知识库（深拷贝、SHA-256 素材去重、同名分类合并并偏移坐标防重叠） */
async function mergeSingleKnowledgeSource(
  merged: KnowledgeData,
  targetKDir: DirectoryHandleLike,
  targetAssetHashToId: Map<string, string>,
  targetAssetFileNamesLower: Set<string>,
  sourceDir: DirectoryHandleLike,
  stats: {
    categoriesAdded: number;
    nodesAdded: number;
    nodesSkippedDuplicates: number;
    assetsCopied: number;
    assetsDeduped: number;
  },
  warnings: string[],
): Promise<void> {
  const srcKDir = await tryGetSubDir(sourceDir, KNOWLEDGE_DIR_NAME);
  if (!srcKDir) return;
  const srcJsonBytes = await tryReadBytes(srcKDir, KNOWLEDGE_FILE_NAME);
  if (!srcJsonBytes) return;
  let srcData: KnowledgeData;
  try {
    srcData = normalizeKnowledgeData(JSON.parse(decodeUtf8(srcJsonBytes)));
  } catch (err) {
    warnings.push(
      `来源「${sourceDir.name}」的 knowledge.json 格式损坏，已跳过知识库合并：${err instanceof Error ? err.message : String(err)}`,
    );
    return;
  }

  // 1. 构建资产映射（SHA-256 去重，不重复写同一份素材文件）
  const assetIdMap = new Map<string, string>();
  for (const oldAid of Object.keys(srcData.assets)) {
    if (!hasOwn(srcData.assets, oldAid)) continue;
    const srcAsset = srcData.assets[oldAid]!;
    let srcBytes: Uint8Array | null = null;
    if (srcAsset.mode === 'embed' && srcAsset.file && isSafeRelativePath(srcAsset.file)) {
      srcBytes = await tryReadBytes(srcKDir, srcAsset.file);
    }

    if (srcBytes) {
      const hash = sha256Hex(srcBytes);
      const existingId = targetAssetHashToId.get(hash);
      if (existingId && hasOwn(merged.assets, existingId)) {
        assetIdMap.set(oldAid, existingId);
        stats.assetsDeduped++;
        continue;
      }

      const newAid = hasOwn(merged.assets, oldAid) ? uid('as') : oldAid;
      const baseFileName = srcAsset.file.includes('/')
        ? srcAsset.file.slice(srcAsset.file.lastIndexOf('/') + 1)
        : srcAsset.name || `${newAid}.bin`;
      const uniqueName = uniqueFileName(baseFileName, targetAssetFileNamesLower);
      const relFile = `assets/${uniqueName}`;
      await writeFileAtRelPath(targetKDir, relFile, srcBytes);
      const nextAsset: Asset = { ...srcAsset, file: relFile };
      setOwn(merged.assets, newAid, nextAsset);
      targetAssetHashToId.set(hash, newAid);
      assetIdMap.set(oldAid, newAid);
      stats.assetsCopied++;
    } else {
      const newAid = hasOwn(merged.assets, oldAid) ? uid('as') : oldAid;
      setOwn(merged.assets, newAid, { ...srcAsset });
      assetIdMap.set(oldAid, newAid);
    }
  }

  // 2. 逐分类合入根卡片子树与备注组
  const categoryByNormTitle = new Map<string, KnowledgeCategory>();
  const usedCatIds = new Set<string>();
  for (const cat of merged.categories) {
    categoryByNormTitle.set(cat.title.trim().toLowerCase(), cat);
    usedCatIds.add(cat.id);
  }

  // 收集目标现有节点内容指纹用于同 ID 重合并幂等去重
  const sameNodeContent = (a: TimelineNode, b: TimelineNode): boolean =>
    a.title === b.title &&
    a.time === b.time &&
    a.body === b.body &&
    a.color === b.color &&
    a.children.length === b.children.length;

  for (const srcCat of srcData.categories) {
    const normTitle = srcCat.title.trim().toLowerCase();
    const existingCat = categoryByNormTitle.get(normTitle);
    let dstCat: KnowledgeCategory;
    let offsetX = 0;

    if (!existingCat) {
      const newCatId = usedCatIds.has(srcCat.id) ? uid('kc') : srcCat.id;
      usedCatIds.add(newCatId);
      dstCat = {
        id: newCatId,
        title: srcCat.title,
        rootIds: [],
        positions: {},
        comments: [],
      };
      merged.categories.push(dstCat);
      categoryByNormTitle.set(normTitle, dstCat);
      stats.categoriesAdded++;
    } else {
      dstCat = existingCat;
      // 计算现有分类卡片的最右边界，为新合入卡片提供水平偏移防重叠
      let maxX = -Infinity;
      for (const rid of dstCat.rootIds) {
        const p = hasOwn(dstCat.positions, rid) ? dstCat.positions[rid] : undefined;
        if (p && Number.isFinite(p.x)) {
          maxX = Math.max(maxX, p.x);
        }
      }
      if (Number.isFinite(maxX)) {
        offsetX = Math.round(maxX + 300);
      }
    }

    // 遍历该分类下的每棵根子树，使用显式栈收集节点
    const nodeIdMap = new Map<string, string>();
    const rootsToCopy: string[] = [];
    const nodesToCopy: string[] = [];

    for (const srcRootId of srcCat.rootIds) {
      if (!hasOwn(srcData.nodes, srcRootId)) continue;
      const srcRootNode = srcData.nodes[srcRootId]!;

      // 若目标已存在同 ID 且内容完全一致的根节点（如重复合并同一目录），跳过防重复
      if (
        hasOwn(merged.nodes, srcRootId) &&
        sameNodeContent(merged.nodes[srcRootId]!, srcRootNode)
      ) {
        stats.nodesSkippedDuplicates++;
        continue;
      }

      rootsToCopy.push(srcRootId);
      const stack: string[] = [srcRootId];
      const visited = new Set<string>();
      while (stack.length > 0) {
        const curId = stack.pop()!;
        if (visited.has(curId) || !hasOwn(srcData.nodes, curId)) continue;
        visited.add(curId);
        nodesToCopy.push(curId);
        const mapped = hasOwn(merged.nodes, curId) || nodeIdMap.has(curId) ? uid('kn') : curId;
        nodeIdMap.set(curId, mapped);
        const curNode = srcData.nodes[curId]!;
        for (let i = curNode.children.length - 1; i >= 0; i--) {
          stack.push(curNode.children[i]!);
        }
      }
    }

    // 写入重映射后的节点（修正 children、media.asset 与内部 node 链接）
    for (const oldId of nodesToCopy) {
      const srcNode = srcData.nodes[oldId]!;
      const newId = nodeIdMap.get(oldId)!;
      const cloned: TimelineNode = {
        ...srcNode,
        id: newId,
        children: srcNode.children
          .map((cid) => nodeIdMap.get(cid))
          .filter((cid): cid is string => Boolean(cid)),
        media: srcNode.media.map((m) => ({
          ...m,
          asset: assetIdMap.get(m.asset) ?? m.asset,
        })),
        links: srcNode.links.map((l) =>
          l.type === 'node' && nodeIdMap.has(l.target)
            ? { ...l, target: nodeIdMap.get(l.target)! }
            : { ...l },
        ),
      };
      setOwn(merged.nodes, newId, cloned);
      stats.nodesAdded++;
    }

    // 注册根节点与坐标（带偏移防与原分类卡片重叠）
    for (const oldRootId of rootsToCopy) {
      const newRootId = nodeIdMap.get(oldRootId)!;
      dstCat.rootIds.push(newRootId);
      const srcPos = hasOwn(srcCat.positions, oldRootId) ? srcCat.positions[oldRootId] : undefined;
      if (srcPos && Number.isFinite(srcPos.x) && Number.isFinite(srcPos.y)) {
        setOwn(dstCat.positions, newRootId, { x: srcPos.x + offsetX, y: srcPos.y });
      }
    }

    // 合并该分类内的备注组（仅迁移包含本次新合入节点的备注组并重映射 ID 及 childCommentIds）
    const existingCommentIds = new Set(dstCat.comments.map((c) => c.id));
    const commentIdMap = new Map<string, string>();
    const copiedComments: Array<{ old: FreeformComment; next: FreeformComment }> = [];
    for (const cm of srcCat.comments) {
      const mappedNodes = cm.nodeIds
        .map((nid) => nodeIdMap.get(nid))
        .filter((nid): nid is string => Boolean(nid));
      if (mappedNodes.length === 0 && (!cm.childCommentIds || cm.childCommentIds.length === 0)) {
        continue;
      }
      const nextCid = existingCommentIds.has(cm.id) ? uid('kg') : cm.id;
      existingCommentIds.add(nextCid);
      commentIdMap.set(cm.id, nextCid);
      copiedComments.push({
        old: cm,
        next: {
          id: nextCid,
          title: cm.title,
          color: cm.color,
          nodeIds: mappedNodes,
        },
      });
    }
    for (const item of copiedComments) {
      if (item.old.childCommentIds && item.old.childCommentIds.length > 0) {
        const mappedChildren = item.old.childCommentIds
          .map((cid) => commentIdMap.get(cid))
          .filter((cid): cid is string => Boolean(cid));
        if (mappedChildren.length > 0) {
          item.next.childCommentIds = mappedChildren;
        }
      }
      if (item.next.nodeIds.length > 0 || (item.next.childCommentIds?.length ?? 0) > 0) {
        dstCat.comments.push(item.next);
      }
    }
  }
}

/**
 * 将 1..N 个来源数据目录无损合并到目标数据目录。
 * 严格遵循白名单：settings.json / projects.json / drafts/ / knowledge/ / fonts/。
 */
export async function mergeDataDirectories(
  opts: DataDirMergeOptions,
): Promise<DataDirMergeReport> {
  const { target, settingsChoiceIndex } = opts;
  const now = opts.now ?? (() => new Date());
  const warnings: string[] = [];

  if (!(await ensureDirPermission(target, 'readwrite'))) {
    throw new Error(`未获得目标目录「${target.name}」的读写权限`);
  }

  // 过滤掉与 target 相同的目录引用，并确认来源可读
  const sources: DirectoryHandleLike[] = [];
  for (const src of opts.sources) {
    if (!src || src === target) continue;
    if (!(await ensureDirPermission(src, 'read'))) {
      throw new Error(`未获得来源目录「${src.name}」的读取权限`);
    }
    sources.push(src);
  }
  if (sources.length === 0) {
    throw new Error('请至少添加一个与目标不同的来源数据目录');
  }

  // 1. 先解析选中的 settings.json（若文件损坏，在修改目标任何文件前直接中止）
  const chosenDir =
    settingsChoiceIndex >= 0 && settingsChoiceIndex < opts.sources.length
      ? opts.sources[settingsChoiceIndex]!
      : target;
  const settingsSourceName = chosenDir.name || '默认配置';
  const parsedChosenSettings = await readSettingsOptional(chosenDir);
  const finalSettings: AppSettings = normalizeAppSettings(
    parsedChosenSettings ?? defaultAppSettings(),
  );

  // 收集所有目录的 settings.fonts 元数据，用于在合并字体时保留原有显示名与字体族名
  const fontMetaByFile = new Map<string, FontEntry>();
  const fontMetaByHash = new Map<string, FontEntry>();
  for (const dir of [target, ...sources]) {
    try {
      const s = await readSettingsOptional(dir);
      if (!s) continue;
      for (const f of s.fonts) {
        if (f.file) fontMetaByFile.set(f.file.toLowerCase(), f);
        if (f.hash) fontMetaByHash.set(f.hash.toLowerCase(), f);
      }
    } catch {
      /* 非选中目录的 settings.json 损坏不影响字体文件合并 */
    }
  }

  // 2. 合并前备份目标目录现有核心文件到 <target>/_merge_backup/<ts>/
  const backupDirName = `${MERGE_BACKUP_DIR_NAME}/${formatBackupStamp(now())}`;
  const backupFiles: readonly string[] = [
    'settings.json',
    PROJECTS_REGISTRY_FILE,
    `${KNOWLEDGE_DIR_NAME}/${KNOWLEDGE_FILE_NAME}`,
  ];
  for (const rel of backupFiles) {
    const raw = await tryReadBytes(target, rel);
    if (raw) {
      await writeFileAtRelPath(target, `${backupDirName}/${rel}`, raw);
    }
  }

  // 3. 合并 fonts/（SHA-256 去重并自动登记到最终 settings.json，保留所选 typography 角色绑定）
  const targetFontFiles = await listFontFiles(target);
  const targetFontHashes = new Set<string>();
  const targetFontNamesLower = new Set<string>();
  for (const tf of targetFontFiles) {
    targetFontHashes.add(sha256Hex(tf.bytes));
    targetFontNamesLower.add(tf.name.toLowerCase());
  }
  const existingSettingFontHashes = new Set<string>(
    finalSettings.fonts.map((f) => f.hash.toLowerCase()).filter(Boolean),
  );
  const existingSettingFontFiles = new Set<string>(
    finalSettings.fonts.map((f) => f.file.toLowerCase()).filter(Boolean),
  );
  const existingSettingFontIds = new Set<string>(finalSettings.fonts.map((f) => f.id));

  let fontsCopied = 0;
  let fontsDeduped = 0;
  let fontsRegistered = 0;
  let fontsSkippedLimit = 0;

  const targetFontsDir = await target.getDirectoryHandle('fonts', { create: true });

  // 先确保目标目录中已有但未出现在所选 settings.json 的字体也能登记（如选用了来源的 settings.json）
  const allCandidateFonts: Array<{ name: string; bytes: Uint8Array; fromTarget: boolean }> = [
    ...targetFontFiles.map((f) => ({ ...f, fromTarget: true })),
  ];
  for (const src of sources) {
    const srcFonts = await listFontFiles(src);
    for (const sf of srcFonts) {
      allCandidateFonts.push({ ...sf, fromTarget: false });
    }
  }

  for (const item of allCandidateFonts) {
    const fmt = detectFontFormat(item.name);
    if (!fmt) continue;
    const hash = sha256Hex(item.bytes);

    let destFileName = item.name;
    if (!item.fromTarget) {
      if (targetFontHashes.has(hash)) {
        fontsDeduped++;
        // 找到目标对应文件名（若需补登记）
        const matchedTarget = targetFontFiles.find((tf) => sha256Hex(tf.bytes) === hash);
        destFileName = matchedTarget?.name ?? item.name;
      } else {
        destFileName = uniqueFileName(item.name, targetFontNamesLower);
        await writeFileAtRelPath(targetFontsDir, destFileName, item.bytes);
        targetFontHashes.add(hash);
        targetFontFiles.push({ name: destFileName, bytes: item.bytes });
        fontsCopied++;
      }
    }

    // 检查是否已在最终 settings.json 字体清单中
    if (
      existingSettingFontHashes.has(hash.toLowerCase()) ||
      existingSettingFontFiles.has(destFileName.toLowerCase())
    ) {
      continue;
    }

    if (finalSettings.fonts.length >= MAX_FONTS) {
      fontsSkippedLimit++;
      continue;
    }

    const meta =
      fontMetaByHash.get(hash.toLowerCase()) ?? fontMetaByFile.get(item.name.toLowerCase());
    let fontId = meta?.id && !existingSettingFontIds.has(meta.id) ? meta.id : uid('ft');
    while (existingSettingFontIds.has(fontId)) fontId = uid('ft');
    existingSettingFontIds.add(fontId);

    const stem = destFileName.replace(/\.[^.]+$/, '');
    const entry: FontEntry = {
      id: fontId,
      name: meta?.name || stem,
      file: destFileName,
      format: fmt,
      size: item.bytes.byteLength,
      hash,
      createdAt: meta?.createdAt || now().toISOString(),
    };
    finalSettings.fonts.push(entry);
    existingSettingFontHashes.add(hash.toLowerCase());
    existingSettingFontFiles.add(destFileName.toLowerCase());
    fontsRegistered++;
  }

  if (fontsSkippedLimit > 0) {
    warnings.push(`字体清单已达上限（${MAX_FONTS} 个），有 ${fontsSkippedLimit} 个字体文件已复制但未登记到设置清单`);
  }

  // 写出最终 settings.json（normalizeAppSettings 保底清洗）
  const normalizedFinalSettings = normalizeAppSettings(finalSettings);
  await writeFileAtRelPath(
    target,
    'settings.json',
    encodeUtf8(`${serializeAppSettings(normalizedFinalSettings)}\n`),
  );

  // 4. 合并 projects.json（按归一化 diskPath 优先、其次按 id 去重）
  const targetProjects = await readProjectsList(target);
  const byDiskPath = new Map<string, ProjectRegistryEntry>();
  const byId = new Map<string, ProjectRegistryEntry>();
  const mergedProjects: ProjectRegistryEntry[] = [];

  const registerProject = (entry: ProjectRegistryEntry): void => {
    mergedProjects.push(entry);
    byId.set(entry.id, entry);
    if (entry.diskPath) {
      const key = normalizeDiskPathKey(entry.diskPath);
      if (key) byDiskPath.set(key, entry);
    }
  };

  for (const p of targetProjects) {
    registerProject({ ...p });
  }

  let projectsAdded = 0;
  let projectsUpdated = 0;

  for (const src of sources) {
    const list = await readProjectsList(src);
    for (const incoming of list) {
      const pathKey = incoming.diskPath ? normalizeDiskPathKey(incoming.diskPath) : '';
      let existing = pathKey ? byDiskPath.get(pathKey) : undefined;
      if (!existing) {
        const idHit = byId.get(incoming.id);
        if (idHit) {
          const existingPathKey = idHit.diskPath ? normalizeDiskPathKey(idHit.diskPath) : '';
          // 同 id 且至少一侧无路径或路径一致 -> 视为同一项目；否则生成新 id 防覆盖
          if (!pathKey || !existingPathKey || pathKey === existingPathKey) {
            existing = idHit;
          }
        }
      }

      if (existing) {
        const existingTs = existing.lastOpenedAt || existing.updatedAt || '';
        const incomingTs = incoming.lastOpenedAt || incoming.updatedAt || '';
        const incomingNewer = incomingTs.localeCompare(existingTs) > 0;
        const earliestCreated =
          incoming.createdAt && existing.createdAt
            ? incoming.createdAt < existing.createdAt
              ? incoming.createdAt
              : existing.createdAt
            : existing.createdAt || incoming.createdAt;
        if (incomingNewer) {
          existing.title = incoming.title;
          existing.folderName = incoming.folderName;
          existing.pageCount = incoming.pageCount;
          existing.nodeCount = incoming.nodeCount;
          existing.updatedAt = incoming.updatedAt;
          existing.lastOpenedAt = incoming.lastOpenedAt;
          if (incoming.diskPath && !existing.diskPath) {
            existing.diskPath = incoming.diskPath;
            const k = normalizeDiskPathKey(incoming.diskPath);
            if (k) byDiskPath.set(k, existing);
          }
          existing.createdAt = earliestCreated;
          projectsUpdated++;
        } else {
          if (incoming.diskPath && !existing.diskPath) {
            existing.diskPath = incoming.diskPath;
            const k = normalizeDiskPathKey(incoming.diskPath);
            if (k) byDiskPath.set(k, existing);
            projectsUpdated++;
          }
          existing.createdAt = earliestCreated;
        }
      } else {
        const nextEntry: ProjectRegistryEntry = { ...incoming };
        if (byId.has(nextEntry.id)) {
          nextEntry.id = `${nextEntry.id}_${sha256Hex(encodeUtf8(pathKey || nextEntry.folderName)).slice(0, 6)}`;
        }
        registerProject(nextEntry);
        projectsAdded++;
      }
    }
  }

  mergedProjects.sort((a, b) => {
    const ta = a.lastOpenedAt || a.updatedAt || '';
    const tb = b.lastOpenedAt || b.updatedAt || '';
    return tb.localeCompare(ta);
  });

  if (mergedProjects.length > 0 || targetProjects.length > 0) {
    await writeFileAtRelPath(
      target,
      PROJECTS_REGISTRY_FILE,
      encodeUtf8(
        JSON.stringify(
          {
            schemaVersion: PROJECTS_REGISTRY_SCHEMA_VERSION,
            projects: mergedProjects,
          },
          null,
          2,
        ),
      ),
    );
  }

  // 5. 合并 drafts/（同名且 timeline.json 一致跳过，内容不同自动重命名无损保留；同步合并 _backup/）
  let draftsCopied = 0;
  let draftsRenamed = 0;
  let draftsSkippedDuplicates = 0;
  let backupsCopied = 0;

  const existingTargetDrafts = new Set<string>();
  const targetDraftsExisting = await tryGetSubDir(target, DRAFTS_DIR_NAME);
  if (targetDraftsExisting) {
    for (const [name, entry] of await listEntries(targetDraftsExisting)) {
      if (name !== BACKUP_DIR_NAME && isDirHandle(entry)) {
        existingTargetDrafts.add(name);
      }
    }
  }

  for (const src of sources) {
    const srcDraftsDir = await tryGetSubDir(src, DRAFTS_DIR_NAME);
    if (!srcDraftsDir) continue;
    const dstDraftsDir = await target.getDirectoryHandle(DRAFTS_DIR_NAME, { create: true });

    for (const [name, entry] of await listEntries(srcDraftsDir)) {
      if (!isDirHandle(entry)) continue;
      if (name === BACKUP_DIR_NAME) {
        // 合并 _backup 写回备份文件
        const dstBkDir = await dstDraftsDir.getDirectoryHandle(BACKUP_DIR_NAME, { create: true });
        const existingBkNames = new Set<string>(
          (await listEntries(dstBkDir)).map(([n]) => n.toLowerCase()),
        );
        const srcBkItems = await listEntries(entry);
        const stems = new Set<string>();
        for (const [bkName, bkEntry] of srcBkItems) {
          if (isDirHandle(bkEntry)) continue;
          if (bkName.endsWith('.meta.json')) {
            stems.add(bkName.slice(0, -'.meta.json'.length));
          }
        }
        for (const stem of stems) {
          const metaBytes = await tryReadBytes(entry, `${stem}.meta.json`);
          const tlBytes = await tryReadBytes(entry, `${stem}.timeline.json`);
          if (!metaBytes || !tlBytes) continue;
          let targetStem = stem;
          if (existingBkNames.has(`${targetStem}.timeline.json`.toLowerCase())) {
            const existTl = await tryReadBytes(dstBkDir, `${targetStem}.timeline.json`);
            if (existTl && bytesEqual(existTl, tlBytes)) continue;
            let n = 2;
            while (existingBkNames.has(`${stem}_merged_${n}.timeline.json`.toLowerCase())) n++;
            targetStem = `${stem}_merged_${n}`;
          }
          await writeFileAtRelPath(dstBkDir, `${targetStem}.meta.json`, metaBytes);
          await writeFileAtRelPath(dstBkDir, `${targetStem}.timeline.json`, tlBytes);
          existingBkNames.add(`${targetStem}.meta.json`.toLowerCase());
          existingBkNames.add(`${targetStem}.timeline.json`.toLowerCase());
          backupsCopied++;
        }
        continue;
      }

      if (name.startsWith('_')) continue;
      const srcTlBytes = await tryReadBytes(entry, PROJECT_FILE_NAME);
      if (!srcTlBytes) continue;

      let destFolder = name;
      let renamed = false;

      if (existingTargetDrafts.has(name)) {
        const dstSub = await tryGetSubDir(dstDraftsDir, name);
        const dstTlBytes = dstSub ? await tryReadBytes(dstSub, PROJECT_FILE_NAME) : null;
        if (dstTlBytes && bytesEqual(dstTlBytes, srcTlBytes)) {
          draftsSkippedDuplicates++;
          continue;
        }
        let suffix = 2;
        while (existingTargetDrafts.has(`${name}_merged_${suffix}`)) suffix++;
        destFolder = `${name}_merged_${suffix}`;
        renamed = true;
      }

      const dstSub = await dstDraftsDir.getDirectoryHandle(destFolder, { create: true });
      await copyAllFilesRecursively(entry, dstSub);
      if (renamed) {
        // 同步更新 draft-meta.json 中的 key 字段避免与原草稿冲突
        const metaBytes = await tryReadBytes(dstSub, DRAFT_META_FILE);
        if (metaBytes) {
          try {
            const meta = JSON.parse(decodeUtf8(metaBytes)) as Record<string, unknown>;
            meta.key = destFolder;
            await writeFileAtRelPath(dstSub, DRAFT_META_FILE, encodeUtf8(JSON.stringify(meta, null, 2)));
          } catch {
            /* 保留原 meta 文件 */
          }
        }
        draftsRenamed++;
      } else {
        draftsCopied++;
      }
      existingTargetDrafts.add(destFolder);
    }
  }

  // 6. 合并 knowledge/（结构化深合并 + SHA-256 素材去重 + 坐标偏移防重叠）
  const knowledgeStats = {
    categoriesAdded: 0,
    nodesAdded: 0,
    nodesSkippedDuplicates: 0,
    assetsCopied: 0,
    assetsDeduped: 0,
  };

  let anyKnowledgeSource = false;
  for (const src of sources) {
    if ((await readKnowledgeFromDir(src)) !== null) {
      anyKnowledgeSource = true;
      break;
    }
  }

  if (anyKnowledgeSource) {
    const existingTargetKnowledge = await readKnowledgeFromDir(target);
    const mergedKnowledge: KnowledgeData = existingTargetKnowledge
      ? normalizeKnowledgeData(JSON.parse(JSON.stringify(existingTargetKnowledge)))
      : createEmptyKnowledgeData();

    const targetKDir = await target.getDirectoryHandle(KNOWLEDGE_DIR_NAME, { create: true });
    const targetAssetHashToId = new Map<string, string>();
    const targetAssetFileNamesLower = new Set<string>();
    for (const aid of Object.keys(mergedKnowledge.assets)) {
      if (!hasOwn(mergedKnowledge.assets, aid)) continue;
      const asset = mergedKnowledge.assets[aid]!;
      if (asset.file) {
        const base = asset.file.includes('/')
          ? asset.file.slice(asset.file.lastIndexOf('/') + 1)
          : asset.file;
        targetAssetFileNamesLower.add(base.toLowerCase());
      }
      if (asset.mode === 'embed' && asset.file && isSafeRelativePath(asset.file)) {
        const ab = await tryReadBytes(targetKDir, asset.file);
        if (ab) {
          targetAssetHashToId.set(sha256Hex(ab), aid);
        }
      }
    }

    for (const src of sources) {
      await mergeSingleKnowledgeSource(
        mergedKnowledge,
        targetKDir,
        targetAssetHashToId,
        targetAssetFileNamesLower,
        src,
        knowledgeStats,
        warnings,
      );
    }

    mergedKnowledge.updatedAt = now().toISOString();
    const finalKnowledge = normalizeKnowledgeData(mergedKnowledge);
    await writeFileAtRelPath(
      targetKDir,
      KNOWLEDGE_FILE_NAME,
      encodeUtf8(JSON.stringify(finalKnowledge, null, 2)),
    );
  }

  return {
    backupDirName,
    settingsSourceName,
    projects: {
      total: mergedProjects.length,
      added: projectsAdded,
      updated: projectsUpdated,
    },
    drafts: {
      copied: draftsCopied,
      renamed: draftsRenamed,
      skippedDuplicates: draftsSkippedDuplicates,
      backupsCopied,
    },
    knowledge: knowledgeStats,
    fonts: {
      copied: fontsCopied,
      deduped: fontsDeduped,
      registeredInSettings: fontsRegistered,
      skippedLimit: fontsSkippedLimit,
    },
    warnings,
  };
}
