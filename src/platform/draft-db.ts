import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { PROJECT_FILE_NAME, hasOwn } from '../core/index.ts';
import {
  ensureDirPermission,
  isSafeRelativePath,
  readFileAtRelPath,
  writeFileAtRelPath,
  type DirectoryHandleLike,
} from './fsio.ts';

export type DraftSavedKind = 'draft' | 'file' | '';

export interface DraftRecord {
  key: string;
  title: string;
  fileName: string;
  json: string;
  createdAt: string;
  updatedAt: string;
  savedAt: string;
  savedKind: DraftSavedKind;
  manual: boolean;
  dirty: boolean;
  fileHandle: DirectoryHandleLike | null;
  baseJson: string;
  baseAt: string;
}

export interface DraftRecordInput {
  key: string;
  title?: string;
  fileName?: string;
  json?: string;
  createdAt?: string;
  updatedAt?: string;
  savedAt?: string;
  savedKind?: DraftSavedKind;
  manual?: boolean;
  dirty?: boolean;
  fileHandle?: DirectoryHandleLike | null;
  baseJson?: string;
  baseAt?: string;
}

export interface DraftBackupRecord {
  key: string;
  at: string;
  fileName: string;
  handle: DirectoryHandleLike | null;
  /** 写回前原项目 timeline.json 文本快照 */
  json: string;
  /** 兼容测试或旧字段：原项目 JSON 字节 */
  bytes: Uint8Array;
  previousRecord: DraftRecord | null;
  previousKey: string;
}

export interface DraftBackupInput {
  at?: string;
  fileName?: string;
  handle?: DirectoryHandleLike | null;
  json?: string;
  bytes?: Uint8Array | ArrayBuffer | ArrayBufferView | null;
  previousRecord?: DraftRecordInput | DraftRecord | null;
  previousKey?: string;
}

export interface DraftDbOptions {
  /** 绑定应用根目录后，草稿同步落盘到 <应用根目录>/drafts/<safeKey>/ */
  getRootDir?: () => DirectoryHandleLike | null;
}

export interface DraftDbApi {
  available(): boolean;
  readonly muted: boolean;
  setMuted(on: boolean): void;
  newKey(): string;
  put(record: DraftRecordInput | DraftRecord): Promise<boolean>;
  get(key: string): Promise<DraftRecord | null>;
  list(): Promise<DraftRecord[]>;
  remove(key: string): Promise<boolean>;
  clearAll(): Promise<boolean>;
  putBackup(entry: DraftBackupInput): Promise<boolean>;
  getBackup(key?: string): Promise<DraftBackupRecord | null>;
  clearBackup(key?: string): Promise<boolean>;
  putDraftAssets?(key: string, assets: Readonly<Record<string, Uint8Array>>): Promise<boolean>;
  getDraftAssets?(key: string): Promise<Record<string, Uint8Array>>;
}

interface DraftDbSchema extends DBSchema {
  drafts: {
    key: string;
    value: DraftRecord;
  };
}

interface BackupDbSchema extends DBSchema {
  backups: {
    key: string;
    value: DraftBackupRecord;
  };
}

const DB_NAME = 'timeline-editor';
const DB_VERSION = 1;
const DRAFT_STORE = 'drafts';

const BACKUP_DB_NAME = 'timeline-editor-backups';
const BACKUP_DB_VERSION = 1;
const BACKUP_STORE = 'backups';
const BACKUP_KEY = 'latest' as const;

const DRAFTS_DIR_NAME = 'drafts';
const BACKUP_DIR_NAME = '_backup';
const DRAFT_META_FILE = 'draft-meta.json';
const MUTE_KEY = 'timeline-editor.draft.muted';

function isIndexedDbAvailable(): boolean {
  try {
    return typeof globalThis.indexedDB !== 'undefined' && globalThis.indexedDB !== null;
  } catch {
    return false;
  }
}

function toUint8Array(input: unknown): Uint8Array {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (ArrayBuffer.isView(input)) {
    return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  }
  return new Uint8Array(0);
}

function safeDraftFolder(key: string): string {
  const clean = key.replace(/[^a-zA-Z0-9_-]/g, '_');
  return clean || 'draft';
}

export function normalizeDraftRecord(raw: unknown): DraftRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.key !== 'string' || !r.key) return null;

  const updatedAt =
    typeof r.updatedAt === 'string' && r.updatedAt
      ? r.updatedAt
      : new Date(0).toISOString();
  const manual = r.manual === true;
  const rawKind = r.savedKind;
  const savedKind: DraftSavedKind =
    manual && (rawKind === 'file' || rawKind === 'draft') ? rawKind : '';

  return {
    key: r.key,
    title: typeof r.title === 'string' && r.title ? r.title : '未命名项目',
    fileName: typeof r.fileName === 'string' ? r.fileName : '',
    json: typeof r.json === 'string' ? r.json : '',
    createdAt: typeof r.createdAt === 'string' && r.createdAt ? r.createdAt : updatedAt,
    updatedAt,
    savedAt: manual && typeof r.savedAt === 'string' ? r.savedAt : '',
    savedKind,
    manual,
    dirty: typeof r.dirty === 'boolean' ? r.dirty : true,
    fileHandle: (r.fileHandle as DirectoryHandleLike | null | undefined) ?? null,
    baseJson: typeof r.baseJson === 'string' ? r.baseJson : '',
    baseAt: typeof r.baseAt === 'string' ? r.baseAt : '',
  };
}

function normalizeBackupRecord(raw: unknown): DraftBackupRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const bytes = toUint8Array(r.bytes);
  const json =
    typeof r.json === 'string' && r.json
      ? r.json
      : bytes.byteLength > 0
        ? new TextDecoder('utf-8').decode(bytes)
        : '';
  return {
    key: typeof r.key === 'string' && r.key ? r.key : BACKUP_KEY,
    at: typeof r.at === 'string' && r.at ? r.at : new Date(0).toISOString(),
    fileName: typeof r.fileName === 'string' ? r.fileName : '',
    handle: (r.handle as DirectoryHandleLike | null | undefined) ?? null,
    json,
    bytes: bytes.byteLength > 0 ? bytes : new TextEncoder().encode(json),
    previousRecord: normalizeDraftRecord(r.previousRecord),
    previousKey: typeof r.previousKey === 'string' ? r.previousKey : '',
  };
}

export function newDraftKey(): string {
  return `dr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * 双层草稿与写回前备份存储：
 * - 应用根目录已授权时同步落盘到 `<应用根目录>/drafts/<safeKey>/`（timeline.json + draft-meta.json + assets/）；
 * - 未绑定应用根目录或授权待恢复时，无缝读写 IndexedDB 兜底并在授权后合并两处列表。
 */
export function createDraftDb(opts?: DraftDbOptions): DraftDbApi {
  const getRootDir = opts?.getRootDir ?? (() => null);

  let warned = false;
  let mutedMemory = false;
  const memDrafts = new Map<string, DraftRecord>();
  const memBackups = new Map<string, DraftBackupRecord>();
  let draftDbPromise: Promise<IDBPDatabase<DraftDbSchema>> | null = null;
  let backupDbPromise: Promise<IDBPDatabase<BackupDbSchema>> | null = null;

  function isCloneError(err: unknown): boolean {
    if (!err || typeof err !== 'object') return false;
    const name = 'name' in err ? String((err as { name?: unknown }).name ?? '') : '';
    return name === 'DataCloneError';
  }

  function warnOnce(err: unknown): void {
    if (warned) return;
    warned = true;
    const msg = err instanceof Error ? err.message : String(err ?? '未知错误');
    console.warn('自动草稿不可用，改动只留在内存里：', msg);
  }

  function isMuted(): boolean {
    try {
      return globalThis.sessionStorage.getItem(MUTE_KEY) === '1';
    } catch {
      return mutedMemory;
    }
  }

  function setMuted(on: boolean): void {
    mutedMemory = Boolean(on);
    try {
      if (on) globalThis.sessionStorage.setItem(MUTE_KEY, '1');
      else globalThis.sessionStorage.removeItem(MUTE_KEY);
    } catch {
      // 隐私模式：只记在内存里
    }
  }

  function getDraftDb(): Promise<IDBPDatabase<DraftDbSchema>> {
    if (!draftDbPromise) {
      const opening = openDB<DraftDbSchema>(DB_NAME, DB_VERSION, {
        upgrade(db) {
          if (!db.objectStoreNames.contains(DRAFT_STORE)) {
            db.createObjectStore(DRAFT_STORE, { keyPath: 'key' });
          }
        },
        blocking() {
          draftDbPromise?.then((db) => db.close()).catch(() => {});
          draftDbPromise = null;
        },
        terminated() {
          draftDbPromise = null;
        },
      }).catch((err) => {
        draftDbPromise = null;
        throw err;
      });
      draftDbPromise = opening;
    }
    return draftDbPromise;
  }

  function getBackupDb(): Promise<IDBPDatabase<BackupDbSchema>> {
    if (!backupDbPromise) {
      const opening = openDB<BackupDbSchema>(BACKUP_DB_NAME, BACKUP_DB_VERSION, {
        upgrade(db) {
          if (!db.objectStoreNames.contains(BACKUP_STORE)) {
            db.createObjectStore(BACKUP_STORE, { keyPath: 'key' });
          }
        },
        blocking() {
          backupDbPromise?.then((db) => db.close()).catch(() => {});
          backupDbPromise = null;
        },
        terminated() {
          backupDbPromise = null;
        },
      }).catch((err) => {
        backupDbPromise = null;
        throw err;
      });
      backupDbPromise = opening;
    }
    return backupDbPromise;
  }

  async function getWritableDraftsRoot(): Promise<DirectoryHandleLike | null> {
    const root = getRootDir();
    if (!root) return null;
    const ok = await ensureDirPermission(root, 'readwrite');
    if (!ok) return null;
    try {
      return await root.getDirectoryHandle(DRAFTS_DIR_NAME, { create: true });
    } catch {
      return null;
    }
  }

  async function getReadableDraftsRoot(): Promise<DirectoryHandleLike | null> {
    const root = getRootDir();
    if (!root) return null;
    const ok = await ensureDirPermission(root, 'read');
    if (!ok) return null;
    try {
      return await root.getDirectoryHandle(DRAFTS_DIR_NAME, { create: false });
    } catch {
      return null;
    }
  }

  async function writeDraftToFs(record: DraftRecord): Promise<boolean> {
    const draftsRoot = await getWritableDraftsRoot();
    if (!draftsRoot) return false;
    try {
      const subDir = await draftsRoot.getDirectoryHandle(safeDraftFolder(record.key), {
        create: true,
      });
      const enc = new TextEncoder();
      const meta = {
        key: record.key,
        title: record.title,
        fileName: record.fileName,
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
        savedAt: record.savedAt,
        savedKind: record.savedKind,
        manual: record.manual,
        dirty: record.dirty,
        baseJson: record.baseJson,
        baseAt: record.baseAt,
      };
      await writeFileAtRelPath(subDir, PROJECT_FILE_NAME, enc.encode(record.json));
      await writeFileAtRelPath(subDir, DRAFT_META_FILE, enc.encode(JSON.stringify(meta, null, 2)));
      return true;
    } catch {
      return false;
    }
  }

  async function readDraftFromFsDir(subDir: DirectoryHandleLike): Promise<DraftRecord | null> {
    try {
      const metaBytes = await readFileAtRelPath(subDir, DRAFT_META_FILE);
      const meta = JSON.parse(new TextDecoder('utf-8').decode(metaBytes)) as Record<string, unknown>;
      const jsonBytes = await readFileAtRelPath(subDir, PROJECT_FILE_NAME);
      const jsonText = new TextDecoder('utf-8').decode(jsonBytes);
      return normalizeDraftRecord({ ...meta, json: jsonText });
    } catch {
      return null;
    }
  }

  async function removeDraftFromFs(key: string): Promise<boolean> {
    if (!getRootDir()) return true;
    const draftsRoot = await getWritableDraftsRoot();
    if (!draftsRoot || typeof draftsRoot.removeEntry !== 'function') return false;
    try {
      await draftsRoot.removeEntry(safeDraftFolder(key), { recursive: true });
      return true;
    } catch (err) {
      const name = err && typeof err === 'object' && 'name' in err ? String((err as { name?: unknown }).name ?? '') : '';
      return name === 'NotFoundError';
    }
  }

  async function put(record: DraftRecordInput | DraftRecord): Promise<boolean> {
    const clean = normalizeDraftRecord(record);
    if (!clean) return false;
    memDrafts.set(clean.key, clean);
    let wroteIdb = false;
    if (isIndexedDbAvailable()) {
      try {
        const db = await getDraftDb();
        try {
          await db.put(DRAFT_STORE, clean);
        } catch (err) {
          if (!isCloneError(err)) throw err;
          await db.put(DRAFT_STORE, { ...clean, fileHandle: null });
        }
        wroteIdb = true;
      } catch (err) {
        warnOnce(err);
      }
    }
    const wroteFs = await writeDraftToFs(clean);
    return wroteIdb || wroteFs;
  }

  async function get(key: string): Promise<DraftRecord | null> {
    if (!key) return null;
    let best: DraftRecord | null = memDrafts.get(key) ?? null;
    if (isIndexedDbAvailable()) {
      try {
        const db = await getDraftDb();
        const idbRec = normalizeDraftRecord(await db.get(DRAFT_STORE, key));
        if (idbRec) {
          if (!best || idbRec.updatedAt >= best.updatedAt) {
            best = { ...idbRec, fileHandle: best?.fileHandle ?? idbRec.fileHandle };
          }
        }
      } catch (err) {
        warnOnce(err);
      }
    }
    const draftsRoot = await getReadableDraftsRoot();
    if (draftsRoot) {
      try {
        const subDir = await draftsRoot.getDirectoryHandle(safeDraftFolder(key), { create: false });
        const fsRec = await readDraftFromFsDir(subDir);
        if (fsRec) {
          if (!best || fsRec.updatedAt >= best.updatedAt) {
            best = { ...fsRec, fileHandle: best?.fileHandle ?? fsRec.fileHandle };
          }
        }
      } catch {
        /* 仅存于 IDB/内存 */
      }
    }
    return best;
  }

  async function list(): Promise<DraftRecord[]> {
    const map = new Map<string, DraftRecord>();
    for (const [k, rec] of memDrafts) {
      map.set(k, rec);
    }
    if (isIndexedDbAvailable()) {
      try {
        const db = await getDraftDb();
        const rawList = await db.getAll(DRAFT_STORE);
        for (const item of rawList) {
          const clean = normalizeDraftRecord(item);
          if (!clean) continue;
          const prev = map.get(clean.key);
          if (!prev || clean.updatedAt >= prev.updatedAt) {
            map.set(clean.key, { ...clean, fileHandle: prev?.fileHandle ?? clean.fileHandle });
          }
        }
      } catch (err) {
        warnOnce(err);
      }
    }
    const draftsRoot = await getReadableDraftsRoot();
    if (draftsRoot && typeof draftsRoot.entries === 'function') {
      try {
        for await (const [name, entry] of draftsRoot.entries()) {
          if (name === BACKUP_DIR_NAME || name.startsWith('_')) continue;
          if (!entry || (entry as DirectoryHandleLike).kind === undefined && typeof (entry as DirectoryHandleLike).getFileHandle !== 'function') {
            continue;
          }
          if (typeof (entry as DirectoryHandleLike).getFileHandle !== 'function') continue;
          const fsRec = await readDraftFromFsDir(entry as DirectoryHandleLike);
          if (!fsRec) continue;
          const prev = map.get(fsRec.key);
          if (!prev || fsRec.updatedAt >= prev.updatedAt) {
            map.set(fsRec.key, { ...fsRec, fileHandle: prev?.fileHandle ?? fsRec.fileHandle });
          }
        }
      } catch {
        /* 忽略目录扫描异常 */
      }
    }
    const out = Array.from(map.values());
    out.sort((a, b) => {
      const byTime = b.updatedAt.localeCompare(a.updatedAt);
      if (byTime !== 0) return byTime;
      return b.createdAt.localeCompare(a.createdAt);
    });
    return out;
  }

  async function remove(key: string): Promise<boolean> {
    if (!key) return false;
    memDrafts.delete(key);
    let idbOk = false;
    if (isIndexedDbAvailable()) {
      try {
        const db = await getDraftDb();
        await db.delete(DRAFT_STORE, key);
        idbOk = true;
      } catch (err) {
        warnOnce(err);
      }
    }
    if (getRootDir() !== null) {
      const fsOk = await removeDraftFromFs(key);
      if (!fsOk) return false;
      return true;
    }
    return isIndexedDbAvailable() ? idbOk : true;
  }

  async function clearAll(): Promise<boolean> {
    memDrafts.clear();
    let idbOk = false;
    if (isIndexedDbAvailable()) {
      try {
        const db = await getDraftDb();
        await db.clear(DRAFT_STORE);
        idbOk = true;
      } catch (err) {
        warnOnce(err);
      }
    }
    if (getRootDir() !== null) {
      const draftsRoot = await getWritableDraftsRoot();
      if (!draftsRoot || typeof draftsRoot.entries !== 'function' || typeof draftsRoot.removeEntry !== 'function') {
        return false;
      }
      let fsOk = true;
      try {
        const names: string[] = [];
        for await (const [name] of draftsRoot.entries()) {
          if (name !== BACKUP_DIR_NAME) names.push(name);
        }
        for (const name of names) {
          try {
            await draftsRoot.removeEntry(name, { recursive: true });
          } catch (err) {
            const errName = err && typeof err === 'object' && 'name' in err ? String((err as { name?: unknown }).name ?? '') : '';
            if (errName !== 'NotFoundError') fsOk = false;
          }
        }
      } catch {
        fsOk = false;
      }
      return fsOk;
    }
    return isIndexedDbAvailable() ? idbOk : true;
  }

  async function readBackupFromFsDir(
    bkDir: DirectoryHandleLike,
    stem: string
  ): Promise<DraftBackupRecord | null> {
    try {
      const metaBytes = await readFileAtRelPath(bkDir, `${stem}.meta.json`);
      const metaText = new TextDecoder('utf-8').decode(metaBytes).replace(/^\uFEFF/, '');
      const meta = JSON.parse(metaText) as Record<string, unknown>;
      const jsonBytes = await readFileAtRelPath(bkDir, `${stem}.timeline.json`);
      const jsonText = new TextDecoder('utf-8').decode(jsonBytes);
      return normalizeBackupRecord({ ...meta, json: jsonText, bytes: jsonBytes });
    } catch {
      return null;
    }
  }

  async function readBackupsFromFs(targetKey?: string): Promise<DraftBackupRecord[]> {
    const draftsRoot = await getReadableDraftsRoot();
    if (!draftsRoot) return [];
    let bkDir: DirectoryHandleLike;
    try {
      bkDir = await draftsRoot.getDirectoryHandle(BACKUP_DIR_NAME, { create: false });
    } catch {
      return [];
    }
    if (targetKey) {
      const direct = await readBackupFromFsDir(bkDir, safeDraftFolder(targetKey));
      if (direct && direct.key === targetKey) return [direct];
    }
    if (typeof bkDir.entries !== 'function') return [];
    const out: DraftBackupRecord[] = [];
    try {
      for await (const [name] of bkDir.entries()) {
        if (!name.endsWith('.meta.json')) continue;
        const stem = name.slice(0, -'.meta.json'.length);
        const rec = await readBackupFromFsDir(bkDir, stem);
        if (!rec) continue;
        if (!targetKey || rec.key === targetKey) {
          out.push(rec);
        }
      }
    } catch {
      /* 忽略目录扫描异常 */
    }
    return out;
  }

  async function putBackup(entry: DraftBackupInput): Promise<boolean> {
    if (!entry) return false;
    const slotKey =
      typeof entry.previousKey === 'string' && entry.previousKey.trim()
        ? entry.previousKey.trim()
        : typeof entry.fileName === 'string' && entry.fileName.trim()
          ? `file_${safeDraftFolder(entry.fileName.trim())}`
          : BACKUP_KEY;
    const rawBytes = toUint8Array(entry.bytes);
    const json =
      typeof entry.json === 'string' && entry.json
        ? entry.json
        : rawBytes.byteLength > 0
          ? new TextDecoder('utf-8').decode(rawBytes)
          : '';
    const clean: DraftBackupRecord = {
      key: slotKey,
      at: typeof entry.at === 'string' && entry.at ? entry.at : new Date().toISOString(),
      fileName: typeof entry.fileName === 'string' ? entry.fileName : '',
      handle: entry.handle ?? null,
      json,
      bytes: rawBytes.byteLength > 0 ? rawBytes : new TextEncoder().encode(json),
      previousRecord: normalizeDraftRecord(entry.previousRecord),
      previousKey: typeof entry.previousKey === 'string' ? entry.previousKey : '',
    };

    let ok = false;
    if (isIndexedDbAvailable()) {
      try {
        const db = await getBackupDb();
        try {
          await db.put(BACKUP_STORE, clean);
        } catch (err) {
          if (!isCloneError(err)) throw err;
          await db.put(BACKUP_STORE, {
            ...clean,
            handle: null,
            previousRecord: clean.previousRecord
              ? { ...clean.previousRecord, fileHandle: null }
              : null,
          });
        }
        ok = true;
      } catch (err) {
        warnOnce(err);
      }
    }

    const draftsRoot = await getWritableDraftsRoot();
    if (draftsRoot) {
      try {
        const bkDir = await draftsRoot.getDirectoryHandle(BACKUP_DIR_NAME, { create: true });
        const enc = new TextEncoder();
        const meta = {
          key: clean.key,
          at: clean.at,
          fileName: clean.fileName,
          previousRecord: clean.previousRecord,
          previousKey: clean.previousKey,
        };
        await writeFileAtRelPath(bkDir, `${safeDraftFolder(slotKey)}.meta.json`, enc.encode(JSON.stringify(meta, null, 2)));
        await writeFileAtRelPath(bkDir, `${safeDraftFolder(slotKey)}.timeline.json`, enc.encode(clean.json));
        ok = true;
      } catch {
        /* 仅存于 IDB */
      }
    }

    if (ok) {
      memBackups.set(slotKey, clean);
    } else {
      memBackups.delete(slotKey);
    }
    return ok;
  }

  async function getBackup(key?: string): Promise<DraftBackupRecord | null> {
    if (key) {
      let best: DraftBackupRecord | null = memBackups.get(key) ?? null;
      if (isIndexedDbAvailable()) {
        try {
          const db = await getBackupDb();
          const raw = await db.get(BACKUP_STORE, key);
          const idbRec = normalizeBackupRecord(raw);
          if (idbRec && (!best || idbRec.at >= best.at)) {
            best = { ...idbRec, handle: best?.handle ?? idbRec.handle };
          }
        } catch (err) {
          warnOnce(err);
        }
      }
      const fsList = await readBackupsFromFs(key);
      for (const fsRec of fsList) {
        if (!best || fsRec.at >= best.at) {
          best = { ...fsRec, handle: best?.handle ?? fsRec.handle };
        }
      }
      return best;
    }

    const map = new Map<string, DraftBackupRecord>();
    for (const [k, rec] of memBackups) map.set(k, rec);
    if (isIndexedDbAvailable()) {
      try {
        const db = await getBackupDb();
        const all = await db.getAll(BACKUP_STORE);
        for (const item of all) {
          const clean = normalizeBackupRecord(item);
          if (!clean) continue;
          const prev = map.get(clean.key);
          if (!prev || clean.at >= prev.at) {
            map.set(clean.key, { ...clean, handle: prev?.handle ?? clean.handle });
          }
        }
      } catch (err) {
        warnOnce(err);
      }
    }
    const fsList = await readBackupsFromFs();
    for (const fsRec of fsList) {
      const prev = map.get(fsRec.key);
      if (!prev || fsRec.at >= prev.at) {
        map.set(fsRec.key, { ...fsRec, handle: prev?.handle ?? fsRec.handle });
      }
    }
    const out = Array.from(map.values());
    if (out.length === 0) return null;
    out.sort((a, b) => b.at.localeCompare(a.at));
    return out[0] ?? null;
  }

  async function clearBackup(key?: string): Promise<boolean> {
    if (key) memBackups.delete(key);
    else memBackups.clear();
    let ok = false;
    if (isIndexedDbAvailable()) {
      try {
        const db = await getBackupDb();
        if (key) await db.delete(BACKUP_STORE, key);
        else await db.clear(BACKUP_STORE);
        ok = true;
      } catch (err) {
        warnOnce(err);
      }
    }
    const draftsRoot = await getWritableDraftsRoot();
    if (draftsRoot && typeof draftsRoot.removeEntry === 'function') {
      try {
        if (!key) {
          await draftsRoot.removeEntry(BACKUP_DIR_NAME, { recursive: true });
          ok = true;
        } else {
          const bkDir = await draftsRoot.getDirectoryHandle(BACKUP_DIR_NAME, { create: false });
          await bkDir.removeEntry?.(`${safeDraftFolder(key)}.meta.json`).catch(() => {});
          await bkDir.removeEntry?.(`${safeDraftFolder(key)}.timeline.json`).catch(() => {});
          ok = true;
        }
      } catch {
        /* 忽略 */
      }
    }
    return ok;
  }

  async function putDraftAssets(
    key: string,
    assetsMap: Readonly<Record<string, Uint8Array>>
  ): Promise<boolean> {
    const draftsRoot = await getWritableDraftsRoot();
    if (!draftsRoot) return false;
    try {
      const subDir = await draftsRoot.getDirectoryHandle(safeDraftFolder(key), { create: true });
      for (const rel of Object.keys(assetsMap)) {
        if (!hasOwn(assetsMap, rel) || !isSafeRelativePath(rel)) continue;
        const bytes = assetsMap[rel];
        if (bytes) {
          await writeFileAtRelPath(subDir, rel, bytes);
        }
      }
      return true;
    } catch {
      return false;
    }
  }

  async function getDraftAssets(key: string): Promise<Record<string, Uint8Array>> {
    const out: Record<string, Uint8Array> = {};
    const draftsRoot = await getReadableDraftsRoot();
    if (!draftsRoot) return out;
    try {
      const subDir = await draftsRoot.getDirectoryHandle(safeDraftFolder(key), { create: false });
      const assetsDir = await subDir.getDirectoryHandle('assets', { create: false });
      const stack: Array<{ dir: DirectoryHandleLike; prefix: string }> = [
        { dir: assetsDir, prefix: 'assets' },
      ];
      while (stack.length > 0) {
        const { dir, prefix } = stack.pop()!;
        if (typeof dir.entries !== 'function') continue;
        for await (const [name, entry] of dir.entries()) {
          const rel = `${prefix}/${name}`;
          if (typeof (entry as { getFile?: unknown }).getFile === 'function') {
            const file = await (entry as { getFile(): Promise<File> }).getFile();
            out[rel] = new Uint8Array(await file.arrayBuffer());
          } else if (typeof (entry as DirectoryHandleLike).entries === 'function') {
            stack.push({ dir: entry as DirectoryHandleLike, prefix: rel });
          }
        }
      }
    } catch {
      /* 无 assets 目录 */
    }
    return out;
  }

  return {
    available: () => isIndexedDbAvailable() || getRootDir() !== null,
    get muted(): boolean {
      return isMuted();
    },
    setMuted,
    newKey: newDraftKey,
    put,
    get,
    list,
    remove,
    clearAll,
    putBackup,
    getBackup,
    clearBackup,
    putDraftAssets,
    getDraftAssets,
  };
}

export const draftDb: DraftDbApi = createDraftDb();
