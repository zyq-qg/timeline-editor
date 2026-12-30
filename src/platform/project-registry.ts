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

/** 创建根目录 projects.json 项目注册表与本地句柄缓存控制器 */
export function createProjectRegistry(opts?: {
  getRootDir?: () => DirectoryHandleLike | null;
}): ProjectRegistryApi {
  const getRootDir = opts?.getRootDir ?? (() => null);

  async function readRootFile(): Promise<ProjectRegistryEntry[] | null> {
    const root = getRootDir();
    if (!root) return null;
    const ok = await ensureDirPermission(root, 'read');
    if (!ok) return null;
    try {
      const bytes = await readFileAtRelPath(root, PROJECTS_REGISTRY_FILE);
      const parsed = JSON.parse(new TextDecoder('utf-8').decode(bytes)) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
      const rawList = (parsed as Record<string, unknown>).projects;
      if (!Array.isArray(rawList)) return [];
      const out: ProjectRegistryEntry[] = [];
      for (const item of rawList) {
        const entry = normalizeEntry(item);
        if (entry) out.push(entry);
      }
      return out;
    } catch {
      return null;
    }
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
    const cached = await idbGetAllEntries();
    const fromRoot = await readRootFile();
    if (!fromRoot) return sortEntries(cached);
    const merged = mergeEntries(cached, fromRoot);
    for (const entry of merged) {
      await idbPutEntry(entry);
    }
    if (merged.length !== fromRoot.length) {
      await writeRootFile(merged);
    }
    return merged;
  }

  async function list(): Promise<ProjectRegistryEntry[]> {
    return await syncFromRoot();
  }

  async function getHandle(id: string): Promise<DirectoryHandleLike | null> {
    return await idbGetHandle(id);
  }

  async function upsert(
    project: Project,
    dirHandle: DirectoryHandleLike,
    upsertOpts?: { id?: string; diskPath?: string; lastOpenedAt?: string }
  ): Promise<ProjectRegistryEntry> {
    const now = new Date().toISOString();
    const folderName = dirHandle.name || project.meta.title || '未命名项目';
    const id = upsertOpts?.id || `prj_${folderName}`;
    const existingList = await idbGetAllEntries();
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

    const next = mergeEntries(existingList, [entry]);
    await writeRootFile(next);
    return entry;
  }

  async function remove(id: string): Promise<boolean> {
    await idbDeleteEntry(id);
    const remaining = sortEntries(await idbGetAllEntries());
    await writeRootFile(remaining);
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
