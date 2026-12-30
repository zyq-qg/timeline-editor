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

let memJson: string | null = null;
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

async function idbGetJson(): Promise<string | null> {
  if (memJson !== null) return memJson;
  if (!hasIndexedDb()) return null;
  try {
    const db = await openDb();
    const rec = await new Promise<{ key: string; value?: string } | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_KV, 'readonly');
      const req = tx.objectStore(STORE_KV).get(KEY_DATA);
      req.onsuccess = () => resolve(req.result as { key: string; value?: string } | undefined);
      req.onerror = () => reject(req.error ?? new Error('读取知识库缓存失败'));
    });
    return typeof rec?.value === 'string' ? rec.value : null;
  } catch {
    return null;
  }
}

async function idbPutJson(json: string): Promise<void> {
  memJson = json;
  if (!hasIndexedDb()) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_KV, 'readwrite');
      tx.objectStore(STORE_KV).put({ key: KEY_DATA, value: json });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('写入知识库缓存失败'));
    });
  } catch {
    /* 降级留存内存 */
  }
}

export interface KnowledgeFsApi {
  load(): Promise<KnowledgeData>;
  save(data: KnowledgeData): Promise<boolean>;
}

/**
 * 跨项目知识库持久化控制器：
 * - 应用根目录就绪时读写 `<应用根目录>/knowledge/knowledge.json` 与 `assets/*`；
 * - 未绑定根目录或授权待恢复时使用 IndexedDB + 内存兜底，切换项目全程常驻不丢失。
 */
export function createKnowledgeFs(opts: {
  getRootDir: () => DirectoryHandleLike | null;
  knowledgeAssets: AssetRuntimeProvider;
}): KnowledgeFsApi {
  const { getRootDir, knowledgeAssets } = opts;
  const writtenAssets = new Set<string>();

  async function load(): Promise<KnowledgeData> {
    if (isLanServerMode()) {
      try {
        const res = await fetch('/api/knowledge', { credentials: 'include' });
        if (res.ok) {
          const data = normalizeKnowledgeData(await res.json());
          await idbPutJson(JSON.stringify(data));
          return data;
        }
      } catch {
        /* 回退本地缓存 */
      }
    }
    const root = getRootDir();
    if (root) {
      const readable = await ensureDirPermission(root, 'read');
      if (readable) {
        try {
          const kDir = await root.getDirectoryHandle(KNOWLEDGE_DIR_NAME, { create: false });
          const bytes = await readFileAtRelPath(kDir, KNOWLEDGE_FILE_NAME);
          const jsonText = new TextDecoder('utf-8').decode(bytes);
          const data = normalizeKnowledgeData(JSON.parse(jsonText));
          await idbPutJson(JSON.stringify(data));
          for (const aid of Object.keys(data.assets)) {
            if (!hasOwn(data.assets, aid)) continue;
            const asset = data.assets[aid]!;
            if (asset.mode !== 'embed' || !asset.file || !isSafeRelativePath(asset.file)) continue;
            try {
              const ab = await readFileAtRelPath(kDir, asset.file);
              knowledgeAssets.adopt(aid, ab, asset.mime);
              writtenAssets.add(`${aid}\0${asset.file}\0${ab.byteLength}`);
            } catch {
              /* 单素材缺失不阻断知识库加载 */
            }
          }
          return data;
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

  async function save(data: KnowledgeData): Promise<boolean> {
    const jsonText = JSON.stringify(data, null, 2);
    await idbPutJson(jsonText);

    if (isLanServerMode()) {
      try {
        for (const aid of Object.keys(data.assets)) {
          if (!hasOwn(data.assets, aid)) continue;
          const asset = data.assets[aid]!;
          if (asset.mode !== 'embed' || !asset.file) continue;
          const bytes = knowledgeAssets.bytesOf(aid);
          if (!bytes) continue;
          const sig = `lan\0${aid}\0${asset.file}\0${bytes.byteLength}`;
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
          if (up.ok) writtenAssets.add(sig);
        }
        const res = await fetch('/api/knowledge', {
          method: 'PUT',
          credentials: 'include',
          headers: { 'content-type': 'application/json' },
          body: jsonText,
        });
        return res.ok;
      } catch {
        return false;
      }
    }

    const root = getRootDir();
    if (!root) return true;
    const writable = await ensureDirPermission(root, 'readwrite');
    if (!writable) return false;

    try {
      const kDir = await root.getDirectoryHandle(KNOWLEDGE_DIR_NAME, { create: true });
      for (const aid of Object.keys(data.assets)) {
        if (!hasOwn(data.assets, aid)) continue;
        const asset = data.assets[aid]!;
        if (asset.mode !== 'embed' || !asset.file || !isSafeRelativePath(asset.file)) continue;
        const bytes = knowledgeAssets.bytesOf(aid);
        if (!bytes) continue;
        const sig = `${aid}\0${asset.file}\0${bytes.byteLength}`;
        if (writtenAssets.has(sig)) continue;
        await writeFileAtRelPath(kDir, asset.file, bytes);
        writtenAssets.add(sig);
      }
      await writeFileAtRelPath(kDir, KNOWLEDGE_FILE_NAME, new TextEncoder().encode(jsonText));
      return true;
    } catch {
      return false;
    }
  }

  return { load, save };
}
