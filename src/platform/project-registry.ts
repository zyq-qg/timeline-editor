import { PROJECTS_REGISTRY_FILE, type Project } from '../core/index.ts';
import {
  ensureDirPermission,
  readFileAtRelPath,
  writeFileAtRelPath,
  type DirectoryHandleLike,
} from './fsio.ts';

export const PROJECTS_REGISTRY_SCHEMA_VERSION = 1 as const;

export interface ProjectRegistryEntry {
  id: string;
  title: string;
  folderName: string;
  diskPath?: string;
  pageCount: number;
  nodeCount: number;
  createdAt: string;
  updatedAt: string;
  lastOpenedAt: string;
}

export interface ProjectRegistryFile {
  schemaVersion: typeof PROJECTS_REGISTRY_SCHEMA_VERSION;
  projects: ProjectRegistryEntry[];
}

export interface ProjectRegistryApi {
  list(): Promise<ProjectRegistryEntry[]>;
  getHandle(id: string): Promise<DirectoryHandleLike | null>;
  upsert(
    project: Project,
    dirHandle: DirectoryHandleLike,
    opts?: { id?: string; diskPath?: string; lastOpenedAt?: string }
  ): Promise<ProjectRegistryEntry>;
  remove(id: string): Promise<boolean>;
  syncFromRoot(): Promise<ProjectRegistryEntry[]>;
  findByFolderName(folderName: string): Promise<ProjectRegistryEntry | null>;
}

const DB_NAME = 'timeline-editor-project-registry';
const DB_VERSION = 1;
const STORE_ENTRIES = 'entries';
const STORE_HANDLES = 'handles';

const memEntries = new Map<string, ProjectRegistryEntry>();
const memHandles = new Map<string, DirectoryHandleLike>();
let dbPromise: Promise<IDBDatabase> | null = null;

function hasIndexedDb(): boolean {
  try {
    return typeof globalThis.indexedDB !== 'undefined' && globalThis.indexedDB !== null;
  } catch {
    return false;
  }
}

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (!hasIndexedDb()) {
      reject(new Error('IndexedDB 不可用'));
      return;
    }
    let req: IDBOpenDBRequest;
    try {
      req = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (err) {
      reject(err instanceof Error ? err : new Error(String(err)));
      return;
    }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_ENTRIES)) {
        db.createObjectStore(STORE_ENTRIES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_HANDLES)) {
        db.createObjectStore(STORE_HANDLES, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onclose = () => {
        dbPromise = null;
      };
      db.onversionchange = () => {
        try {
          db.close();
        } catch {
          /* 忽略关闭异常 */
        }
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error ?? new Error('打开项目注册表缓存失败'));
    };
  });
  return dbPromise;
}

function normalizeEntry(raw: unknown): ProjectRegistryEntry | null {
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
    pageCount: typeof r.pageCount === 'number' && Number.isFinite(r.pageCount) ? Math.max(0, Math.round(r.pageCount)) : 0,
    nodeCount: typeof r.nodeCount === 'number' && Number.isFinite(r.nodeCount) ? Math.max(0, Math.round(r.nodeCount)) : 0,
    createdAt: typeof r.createdAt === 'string' && r.createdAt ? r.createdAt : updatedAt,
    updatedAt,
    lastOpenedAt: typeof r.lastOpenedAt === 'string' && r.lastOpenedAt ? r.lastOpenedAt : updatedAt,
  };
  if (typeof r.diskPath === 'string' && r.diskPath.trim()) {
    entry.diskPath = r.diskPath.trim();
  }
  return entry;
}

function sortEntries(entries: ProjectRegistryEntry[]): ProjectRegistryEntry[] {
  return [...entries].sort((a, b) => {
    const ta = a.lastOpenedAt || a.updatedAt || '';
    const tb = b.lastOpenedAt || b.updatedAt || '';
    return tb.localeCompare(ta);
  });
}

async function idbGetAllEntries(): Promise<ProjectRegistryEntry[]> {
  if (!hasIndexedDb()) return Array.from(memEntries.values());
  try {
    const db = await openDb();
    const list = await new Promise<unknown[]>((resolve, reject) => {
      const tx = db.transaction(STORE_ENTRIES, 'readonly');
      const req = tx.objectStore(STORE_ENTRIES).getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => reject(req.error ?? new Error('读取项目列表缓存失败'));
    });
    const out: ProjectRegistryEntry[] = [];
    memEntries.clear();
    for (const raw of list) {
      const entry = normalizeEntry(raw);
      if (entry) {
        memEntries.set(entry.id, entry);
        out.push(entry);
      }
    }
    return out;
  } catch {
    return Array.from(memEntries.values());
  }
}

async function idbPutEntry(entry: ProjectRegistryEntry): Promise<void> {
  memEntries.set(entry.id, entry);
  if (!hasIndexedDb()) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_ENTRIES, 'readwrite');
      tx.objectStore(STORE_ENTRIES).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('写入项目列表缓存失败'));
    });
  } catch {
    /* 降级保留内存 */
  }
}

async function idbDeleteEntry(id: string): Promise<void> {
  memEntries.delete(id);
  memHandles.delete(id);
  if (!hasIndexedDb()) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_ENTRIES, STORE_HANDLES], 'readwrite');
      tx.objectStore(STORE_ENTRIES).delete(id);
      tx.objectStore(STORE_HANDLES).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('删除项目列表缓存失败'));
    });
  } catch {
    /* 降级忽略 */
  }
}

async function idbPutHandle(id: string, handle: DirectoryHandleLike): Promise<void> {
  memHandles.set(id, handle);
  if (!hasIndexedDb()) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_HANDLES, 'readwrite');
      tx.objectStore(STORE_HANDLES).put({ id, handle });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('保存项目目录句柄失败'));
    });
  } catch {
    /* 句柄仅存内存 */
  }
}

async function idbGetHandle(id: string): Promise<DirectoryHandleLike | null> {
  const cached = memHandles.get(id);
  if (cached) return cached;
  if (!hasIndexedDb()) return null;
  try {
    const db = await openDb();
    const record = await new Promise<{ id: string; handle?: DirectoryHandleLike } | undefined>(
      (resolve, reject) => {
        const tx = db.transaction(STORE_HANDLES, 'readonly');
        const req = tx.objectStore(STORE_HANDLES).get(id);
        req.onsuccess = () =>
          resolve(req.result as { id: string; handle?: DirectoryHandleLike } | undefined);
        req.onerror = () => reject(req.error ?? new Error('读取项目目录句柄失败'));
      }
    );
    const handle = record?.handle ?? null;
    if (handle) memHandles.set(id, handle);
    return handle;
  } catch {
    return null;
  }
}

function normalizeDiskPathKey(p: string): string {
  const cleaned = p.trim().replace(/[\\/]+/g, '/');
  return /^[a-zA-Z]:/.test(cleaned) ? cleaned.toLowerCase() : cleaned;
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

/** 创建根目录 projects.json 项目注册表与本地句柄缓存控制器 */
export function createProjectRegistry(opts?: {
  getRootDir?: () => DirectoryHandleLike | null;
}): ProjectRegistryApi {
  const getRootDir = opts?.getRootDir ?? (() => null);
  let lastRootRef: DirectoryHandleLike | null = null;

  function syncRootCache(): void {
    const root = getRootDir();
    if (root !== lastRootRef) {
      lastRootRef = root;
      memEntries.clear();
      memHandles.clear();
    }
  }

  async function readRootFileDetailed(): Promise<{
    status: 'missing' | 'ok' | 'corrupt';
    entries: ProjectRegistryEntry[];
  }> {
    const root = getRootDir();
    if (!root) return { status: 'missing', entries: [] };
    const ok = await ensureDirPermission(root, 'read');
    if (!ok) return { status: 'missing', entries: [] };
    try {
      const bytes = await readFileAtRelPath(root, PROJECTS_REGISTRY_FILE);
      const rawText = new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, '');
      const parsed = JSON.parse(rawText) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { status: 'corrupt', entries: [] };
      }
      const rawList = (parsed as Record<string, unknown>).projects;
      if (!Array.isArray(rawList)) return { status: 'ok', entries: [] };
      const out: ProjectRegistryEntry[] = [];
      for (const item of rawList) {
        const entry = normalizeEntry(item);
        if (entry) out.push(entry);
      }
      return { status: 'ok', entries: out };
    } catch (err) {
      const name = err && typeof err === 'object' && 'name' in err ? String((err as { name?: unknown }).name ?? '') : '';
      if (name === 'NotFoundError') return { status: 'missing', entries: [] };
      return { status: 'corrupt', entries: [] };
    }
  }

  async function readRootFile(): Promise<ProjectRegistryEntry[] | null> {
    const res = await readRootFileDetailed();
    return res.status === 'ok' ? res.entries : null;
  }

  async function writeRootFile(entries: ProjectRegistryEntry[]): Promise<boolean> {
    const root = getRootDir();
    if (!root) return false;
    const ok = await ensureDirPermission(root, 'readwrite');
    if (!ok) return false;
    try {
      const payload: ProjectRegistryFile = {
        schemaVersion: PROJECTS_REGISTRY_SCHEMA_VERSION,
        projects: sortEntries(entries),
      };
      const bytes = new TextEncoder().encode(JSON.stringify(payload, null, 2));
      await writeFileAtRelPath(root, PROJECTS_REGISTRY_FILE, bytes);
      return true;
    } catch {
      return false;
    }
  }

  function mergeEntries(
    base: readonly ProjectRegistryEntry[],
    incoming: readonly ProjectRegistryEntry[]
  ): ProjectRegistryEntry[] {
    const map = new Map<string, ProjectRegistryEntry>();
    for (const e of base) map.set(e.id, e);
    for (const e of incoming) {
      const prev = map.get(e.id);
      if (!prev || (e.lastOpenedAt || e.updatedAt) >= (prev.lastOpenedAt || prev.updatedAt)) {
        map.set(e.id, e);
      }
    }
    return sortEntries(Array.from(map.values()));
  }

  async function syncFromRoot(): Promise<ProjectRegistryEntry[]> {
    syncRootCache();
    const cached = await idbGetAllEntries();
    const fromRoot = await readRootFile();
    if (!fromRoot) return sortEntries(cached);
    const merged = mergeEntries(cached, fromRoot);
    for (const entry of merged) {
      await idbPutEntry(entry);
    }
    if (JSON.stringify(merged) !== JSON.stringify(sortEntries(fromRoot))) {
      await writeRootFile(merged);
    }
    return merged;
  }

  async function list(): Promise<ProjectRegistryEntry[]> {
    return await syncFromRoot();
  }

  async function getHandle(id: string): Promise<DirectoryHandleLike | null> {
    syncRootCache();
    return await idbGetHandle(id);
  }

  async function upsert(
    project: Project,
    dirHandle: DirectoryHandleLike,
    upsertOpts?: { id?: string; diskPath?: string; lastOpenedAt?: string }
  ): Promise<ProjectRegistryEntry> {
    syncRootCache();
    const now = new Date().toISOString();
    const folderName = dirHandle.name || project.meta.title || '未命名项目';
    const diskRes = await readRootFileDetailed();
    const idbEntries = await idbGetAllEntries();
    const existingList = mergeEntries(diskRes.entries, idbEntries);

    const normIncomingPath = upsertOpts?.diskPath ? normalizeDiskPathKey(upsertOpts.diskPath) : '';
    let id = upsertOpts?.id?.trim() || '';

    if (!id && normIncomingPath) {
      const byPath = existingList.find(
        (item) => item.diskPath && normalizeDiskPathKey(item.diskPath) === normIncomingPath
      );
      if (byPath) id = byPath.id;
    }

    if (!id) {
      id = `prj_${folderName}`;
    }

    // 同名不同目录句柄消歧（H15）
    const existingById = existingList.find((item) => item.id === id) ?? null;
    if (existingById) {
      const pathConflict =
        Boolean(normIncomingPath && existingById.diskPath) &&
        normalizeDiskPathKey(existingById.diskPath!) !== normIncomingPath;
      let handleConflict = false;
      if (!pathConflict) {
        const cachedHandle = await idbGetHandle(existingById.id);
        if (cachedHandle && !(await isSameDirHandle(cachedHandle, dirHandle))) {
          // 若同一目录名已对应不同的缓存句柄，尝试查找是否已登记过该句柄
          let matchedExistingId = '';
          for (const candidate of existingList) {
            if (candidate.folderName !== folderName || candidate.id === existingById.id) continue;
            const ch = await idbGetHandle(candidate.id);
            if (ch && (await isSameDirHandle(ch, dirHandle))) {
              matchedExistingId = candidate.id;
              break;
            }
          }
          if (matchedExistingId) {
            id = matchedExistingId;
          } else {
            handleConflict = true;
          }
        }
      }
      if (pathConflict || handleConflict) {
        const suffix = `${Date.now().toString(36).slice(-4)}${Math.random().toString(36).slice(2, 6)}`;
        id = `${id}_${suffix}`;
      }
    }

    const existing = existingList.find((item) => item.id === id) ?? null;
    const entry: ProjectRegistryEntry = {
      id,
      title: project.meta.title || folderName,
      folderName,
      pageCount: project.pages.length,
      nodeCount: Object.keys(project.nodes).length,
      createdAt: project.meta.createdAt || existing?.createdAt || now,
      updatedAt: project.meta.updatedAt || now,
      lastOpenedAt: upsertOpts?.lastOpenedAt || now,
    };
    const diskPath = upsertOpts?.diskPath ?? existing?.diskPath;
    if (diskPath) entry.diskPath = diskPath;

    await idbPutEntry(entry);
    await idbPutHandle(id, dirHandle);

    if (diskRes.status !== 'corrupt') {
      const next = mergeEntries(existingList, [entry]);
      await writeRootFile(next);
    } else {
      console.warn('[project-registry] projects.json 格式损坏，已保留原文件未覆盖');
    }
    return entry;
  }

  async function remove(id: string): Promise<boolean> {
    syncRootCache();
    await idbDeleteEntry(id);
    const remaining = sortEntries(await idbGetAllEntries());
    if (getRootDir()) {
      return await writeRootFile(remaining);
    }
    return true;
  }

  async function findByFolderName(folderName: string): Promise<ProjectRegistryEntry | null> {
    const all = await list();
    return all.find((e) => e.folderName === folderName) ?? null;
  }

  return {
    list,
    getHandle,
    upsert,
    remove,
    syncFromRoot,
    findByFolderName,
  };
}
