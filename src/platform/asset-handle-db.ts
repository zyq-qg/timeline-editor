/**
 * 外部引用（mode: 'path'）媒体文件句柄持久化缓存（IndexedDB）。
 * 仅保存 FileSystemFileHandle 引用，供项目重开时在权限仍有效的情况下免重选恢复预览。
 * IndexedDB 不可用时静默降级为进程内 Map。
 */

const DB_NAME = 'timeline-editor-asset-handles';
const DB_VERSION = 1;
const STORE_NAME = 'handles';

const memHandles = new Map<string, FileSystemFileHandle>();
const deletedIds = new Set<string>();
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
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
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
      reject(req.error ?? new Error('打开素材句柄缓存失败'));
    };
  });
  return dbPromise;
}

export async function saveAssetHandle(
  assetId: string,
  handle: FileSystemFileHandle
): Promise<boolean> {
  if (!assetId || !handle) return false;
  deletedIds.delete(assetId);
  memHandles.set(assetId, handle);
  if (!hasIndexedDb()) return true;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put({ id: assetId, handle });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('写入素材句柄失败'));
    });
    return true;
  } catch {
    return false;
  }
}

export async function getAssetHandle(
  assetId: string
): Promise<FileSystemFileHandle | null> {
  if (!assetId || deletedIds.has(assetId)) return null;
  const cached = memHandles.get(assetId);
  if (cached) return cached;
  if (!hasIndexedDb()) return null;
  try {
    const db = await openDb();
    const record = await new Promise<{ id: string; handle?: FileSystemFileHandle } | undefined>(
      (resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(assetId);
        req.onsuccess = () =>
          resolve(req.result as { id: string; handle?: FileSystemFileHandle } | undefined);
        req.onerror = () => reject(req.error ?? new Error('读取素材句柄失败'));
      }
    );
    const handle = record?.handle ?? null;
    if (handle) memHandles.set(assetId, handle);
    return handle;
  } catch {
    return null;
  }
}

export async function removeAssetHandle(assetId: string): Promise<boolean> {
  if (!assetId) return false;
  memHandles.delete(assetId);
  deletedIds.add(assetId);
  if (!hasIndexedDb()) return true;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(assetId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('删除素材句柄失败'));
    });
    return true;
  } catch {
    return false;
  }
}

export function clearAssetHandleMemoryCache(): void {
  memHandles.clear();
  deletedIds.clear();
}

export async function clearAssetHandles(): Promise<void> {
  memHandles.clear();
  if (!hasIndexedDb()) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('清空素材句柄失败'));
    });
  } catch {
    /* 静默降级 */
  }
}
