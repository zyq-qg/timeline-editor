import {
  KNOWLEDGE_DIR_NAME,
  KNOWLEDGE_FILE_NAME,
  hasOwn,
  normalizeKnowledgeData,
  type KnowledgeData,
} from '../core/index.ts';
import type { AssetRuntimeProvider } from '../ui/types.ts';
import {
  ensureDirPermission,
  isSafeRelativePath,
  readFileAtRelPath,
  writeFileAtRelPath,
  type DirectoryHandleLike,
} from './fsio.ts';
import { isLanServerMode } from './lan-client.ts';

const DB_NAME = 'timeline-editor-knowledge';
const DB_VERSION = 1;
const STORE_KV = 'kv';
const KEY_DATA = 'knowledgeJson';
const KEY_META = 'knowledgeMeta';

interface KnowledgeCacheMeta {
  dirtyDisk: boolean;
  updatedAt: string;
  rootName: string;
}

let memJson: string | null = null;
let memMeta: KnowledgeCacheMeta | null = null;
let dbPromise: Promise<IDBDatabase> | null = null;

function hashBytes(bytes: Uint8Array): string {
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

function stripBom(text: string): string {
  return text.replace(/^\uFEFF/, '');
}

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
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_KV)) {
        db.createObjectStore(STORE_KV, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onclose = () => {
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error ?? new Error('打开知识库缓存失败'));
    };
  });
  return dbPromise;
}

async function idbGetKv(key: string): Promise<string | null> {
  if (!hasIndexedDb()) return null;
  try {
    const db = await openDb();
    const rec = await new Promise<{ key: string; value?: string } | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_KV, 'readonly');
      const req = tx.objectStore(STORE_KV).get(key);
      req.onsuccess = () => resolve(req.result as { key: string; value?: string } | undefined);
      req.onerror = () => reject(req.error ?? new Error('读取知识库缓存失败'));
    });
    return typeof rec?.value === 'string' ? rec.value : null;
  } catch {
    return null;
  }
}

async function idbPutKv(key: string, value: string): Promise<void> {
  if (!hasIndexedDb()) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_KV, 'readwrite');
      tx.objectStore(STORE_KV).put({ key, value });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('写入知识库缓存失败'));
    });
  } catch {
    /* 降级留存内存 */
  }
}

async function idbGetJson(): Promise<string | null> {
  if (memJson !== null) return memJson;
  const val = await idbGetKv(KEY_DATA);
  if (val !== null) memJson = val;
  return val;
}

async function idbPutJson(json: string): Promise<void> {
  memJson = json;
  await idbPutKv(KEY_DATA, json);
}

async function idbGetMeta(): Promise<KnowledgeCacheMeta | null> {
  if (memMeta !== null) return memMeta;
  const raw = await idbGetKv(KEY_META);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<KnowledgeCacheMeta>;
    if (typeof parsed.dirtyDisk === 'boolean' && typeof parsed.updatedAt === 'string') {
      memMeta = {
        dirtyDisk: parsed.dirtyDisk,
        updatedAt: parsed.updatedAt,
        rootName: typeof parsed.rootName === 'string' ? parsed.rootName : '',
      };
      return memMeta;
    }
  } catch {
    /* 忽略损坏元信息 */
  }
  return null;
}

async function idbPutMeta(meta: KnowledgeCacheMeta): Promise<void> {
  memMeta = meta;
  await idbPutKv(KEY_META, JSON.stringify(meta));
}

export interface KnowledgeFsApi {
  load(): Promise<KnowledgeData>;
  save(data: KnowledgeData): Promise<boolean>;
}

/**
 * 跨项目知识库持久化控制器：
 * - 应用根目录就绪时读写 `<应用根目录>/knowledge/knowledge.json` 与 `assets/*`；
 * - 未绑定根目录或授权待恢复时使用 IndexedDB + 内存兜底，切换项目全程常驻不丢失；
 * - 串行保存队列合并并发快照，防止慢上传旧快照覆盖新数据，并在素材上传失败时中止 JSON 提交。
 */
export function createKnowledgeFs(opts: {
  getRootDir: () => DirectoryHandleLike | null;
  knowledgeAssets: AssetRuntimeProvider;
  getPeerId?: () => string | null;
}): KnowledgeFsApi {
  const { getRootDir, knowledgeAssets, getPeerId } = opts;
  const writtenAssets = new Set<string>();
  let lastRootRef: DirectoryHandleLike | null = null;
  let saving = false;
  let pendingData: KnowledgeData | null = null;
  let pendingWaiters: Array<(ok: boolean) => void> = [];

  function syncRootCache(root: DirectoryHandleLike | null): void {
    if (root !== lastRootRef) {
      lastRootRef = root;
      writtenAssets.clear();
      memJson = null;
      memMeta = null;
    }
  }

  async function load(): Promise<KnowledgeData> {
    if (isLanServerMode()) {
      try {
        const res = await fetch('/api/knowledge', { credentials: 'include' });
        if (res.ok) {
          const data = normalizeKnowledgeData(await res.json());
          await idbPutJson(JSON.stringify(data));
          await idbPutMeta({ dirtyDisk: false, updatedAt: data.updatedAt, rootName: '' });
          return data;
        }
      } catch {
        /* 回退本地缓存 */
      }
    }
    const root = getRootDir();
    syncRootCache(root);
    if (root) {
      const readable = await ensureDirPermission(root, 'read');
      if (readable) {
        try {
          const kDir = await root.getDirectoryHandle(KNOWLEDGE_DIR_NAME, { create: false });
          const bytes = await readFileAtRelPath(kDir, KNOWLEDGE_FILE_NAME);
          const jsonText = stripBom(new TextDecoder('utf-8').decode(bytes));
          const diskData = normalizeKnowledgeData(JSON.parse(jsonText));

          // 离线模式若上次写盘失败导致 IDB 存在更新的脏缓存，绝不用旧磁盘反向覆盖
          const meta = await idbGetMeta();
          const cachedRaw = meta?.dirtyDisk ? await idbGetJson() : null;
          if (
            meta?.dirtyDisk &&
            meta.rootName === (root.name || '') &&
            cachedRaw
          ) {
            try {
              const cachedData = normalizeKnowledgeData(JSON.parse(cachedRaw));
              if (cachedData.updatedAt > diskData.updatedAt) {
                return cachedData;
              }
            } catch {
              /* 缓存损坏时回退磁盘 */
            }
          }

          await idbPutJson(JSON.stringify(diskData));
          await idbPutMeta({
            dirtyDisk: false,
            updatedAt: diskData.updatedAt,
            rootName: root.name || '',
          });
          for (const aid of Object.keys(diskData.assets)) {
            if (!hasOwn(diskData.assets, aid)) continue;
            const asset = diskData.assets[aid]!;
            if (asset.mode !== 'embed' || !asset.file || !isSafeRelativePath(asset.file)) continue;
            try {
              const ab = await readFileAtRelPath(kDir, asset.file);
              knowledgeAssets.adopt(aid, ab, asset.mime);
              writtenAssets.add(`${aid}\0${asset.file}\0${hashBytes(ab)}`);
            } catch {
              /* 单素材缺失不阻断知识库加载 */
            }
          }
          return diskData;
        } catch {
          /* 磁盘尚无 knowledge.json 时回退到 IDB 缓存 */
        }
      }
    }

    const cached = await idbGetJson();
    if (!cached) {
      return normalizeKnowledgeData(null);
    }
    try {
      return normalizeKnowledgeData(JSON.parse(cached));
    } catch {
      return normalizeKnowledgeData(null);
    }
  }

  async function performSave(data: KnowledgeData): Promise<boolean> {
    const jsonText = JSON.stringify(data, null, 2);
    const root = getRootDir();
    const rootName = root?.name || '';
    await idbPutJson(jsonText);

    if (isLanServerMode()) {
      try {
        for (const aid of Object.keys(data.assets)) {
          if (!hasOwn(data.assets, aid)) continue;
          const asset = data.assets[aid]!;
          if (asset.mode !== 'embed' || !asset.file) continue;
          const bytes = knowledgeAssets.bytesOf(aid);
          if (!bytes) continue;
          const sig = `lan\0${aid}\0${asset.file}\0${hashBytes(bytes)}`;
          if (writtenAssets.has(sig)) continue;
          const q = new URLSearchParams({
            scope: 'knowledge',
            id: aid,
            name: asset.name || `${aid}.bin`,
            mime: asset.mime || 'application/octet-stream',
          });
          const up = await fetch(`/api/assets?${q.toString()}`, {
            method: 'POST',
            credentials: 'include',
            headers: { 'content-type': asset.mime || 'application/octet-stream' },
            body: bytes as Uint8Array<ArrayBuffer>,
          });
          if (!up.ok) {
            await idbPutMeta({ dirtyDisk: true, updatedAt: data.updatedAt, rootName: '' });
            return false;
          }
          writtenAssets.add(sig);
        }
        const peerId = getPeerId?.();
        const headers: Record<string, string> = { 'content-type': 'application/json' };
        if (peerId) headers['x-tl-peer-id'] = peerId;
        const res = await fetch('/api/knowledge', {
          method: 'PUT',
          credentials: 'include',
          headers,
          body: jsonText,
        });
        await idbPutMeta({ dirtyDisk: !res.ok, updatedAt: data.updatedAt, rootName: '' });
        return res.ok;
      } catch {
        await idbPutMeta({ dirtyDisk: true, updatedAt: data.updatedAt, rootName: '' });
        return false;
      }
    }

    syncRootCache(root);
    if (!root) {
      await idbPutMeta({ dirtyDisk: false, updatedAt: data.updatedAt, rootName: '' });
      return true;
    }
    const writable = await ensureDirPermission(root, 'readwrite');
    if (!writable) {
      await idbPutMeta({ dirtyDisk: true, updatedAt: data.updatedAt, rootName });
      return false;
    }

    try {
      const kDir = await root.getDirectoryHandle(KNOWLEDGE_DIR_NAME, { create: true });
      for (const aid of Object.keys(data.assets)) {
        if (!hasOwn(data.assets, aid)) continue;
        const asset = data.assets[aid]!;
        if (asset.mode !== 'embed' || !asset.file || !isSafeRelativePath(asset.file)) continue;
        const bytes = knowledgeAssets.bytesOf(aid);
        if (!bytes) continue;
        const sig = `${aid}\0${asset.file}\0${hashBytes(bytes)}`;
        if (writtenAssets.has(sig)) continue;
        await writeFileAtRelPath(kDir, asset.file, bytes);
        writtenAssets.add(sig);
      }
      await writeFileAtRelPath(kDir, KNOWLEDGE_FILE_NAME, new TextEncoder().encode(jsonText));
      await idbPutMeta({ dirtyDisk: false, updatedAt: data.updatedAt, rootName });
      return true;
    } catch {
      await idbPutMeta({ dirtyDisk: true, updatedAt: data.updatedAt, rootName });
      return false;
    }
  }

  function save(data: KnowledgeData): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      pendingData = data;
      pendingWaiters.push(resolve);
      if (saving) return;
      saving = true;
      void (async () => {
        try {
          while (pendingData !== null) {
            const snap = pendingData;
            const waiters = pendingWaiters;
            pendingData = null;
            pendingWaiters = [];
            let ok = false;
            try {
              ok = await performSave(snap);
            } catch {
              ok = false;
            }
            for (const done of waiters) {
              done(ok);
            }
          }
        } finally {
          saving = false;
        }
      })();
    });
  }

  return { load, save };
}
