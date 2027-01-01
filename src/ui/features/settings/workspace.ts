import {
  InvalidSettingsError,
  PICKER_ID_WORKSPACE,
  defaultAppSettings,
  normalizeAppSettings,
  parseAppSettingsJson,
  serializeAppSettings,
  type AppSettings,
  type AuthPromptPolicy,
} from '../../../core/index.ts';
import {
  detectIsAppRoot,
  inspectDataDir,
} from '../../../platform/data-dir-merge.ts';
import type { DirectoryHandleLike } from '../../../platform/fsio.ts';
import { isLanServerMode } from '../../../platform/lan-client.ts';
import {
  loadWorkspaceSnapshot,
  saveWorkspaceHandle,
  saveWorkspaceSettingsSnapshot,
} from '../../../platform/workspace-db.ts';
import type { DialogApi, ToastApi } from '../../types.ts';

export type WorkspaceStatus = 'unbound' | 'pending' | 'ready' | 'denied' | 'error';

export type SettingsChangeSource = 'init' | 'cache' | 'root' | 'write';

export type WorkspaceErrorCode =
  | 'NOT_APP_ROOT'
  | 'NO_WORKSPACE'
  | 'DENIED'
  | 'INVALID_SETTINGS'
  | 'UNSUPPORTED'
  | 'IO_ERROR';

export class WorkspaceError extends Error {
  readonly code: WorkspaceErrorCode;

  constructor(code: WorkspaceErrorCode, message: string) {
    super(message);
    this.name = 'WorkspaceError';
    this.code = code;
  }
}

export interface WorkspaceStateSnapshot {
  status: WorkspaceStatus;
  error: string;
  rootName: string;
  isAppRoot: boolean;
  fromCache: boolean;
  hasHandle: boolean;
  invalidSettingsFile: boolean;
  settings: AppSettings;
}

export type SettingsMutator = (draft: AppSettings) => boolean | void | Promise<boolean | void>;

export interface WorkspaceManagerOptions {
  toast: ToastApi;
  dialog?: DialogApi;
  onSettingsChange?: (settings: AppSettings, source: SettingsChangeSource) => void;
  /** 仅在测试或自定义宿主中覆盖选择器实现 */
  showDirectoryPicker?: (opts: { id: string; mode: 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
}

export interface WorkspaceManager {
  init(): Promise<AppSettings>;
  bindRoot(): Promise<AppSettings>;
  bindDirectory(dir: FileSystemDirectoryHandle, opts?: { skipGuidance?: boolean }): Promise<AppSettings>;
  authorize(): Promise<AppSettings>;
  readFromRoot(opts?: { create?: boolean }): Promise<AppSettings>;
  saveSettings(mutatorOrNext: AppSettings | SettingsMutator): Promise<boolean>;
  setAutoSaveQuick(enabled: boolean): Promise<boolean>;
  ensureWritable(opts?: { allowRequest?: boolean; silent?: boolean }): Promise<boolean>;
  ensureFontsDir(dir?: FileSystemDirectoryHandle | null): Promise<FileSystemDirectoryHandle | null>;
  validateRoot(dir: FileSystemDirectoryHandle | null | undefined): Promise<FileSystemDirectoryHandle>;
  subscribe(listener: (state: WorkspaceStateSnapshot) => void): () => void;
  syncBanner(): void;
  getSettings(): AppSettings;
  getHandle(): FileSystemDirectoryHandle | null;
  getState(): WorkspaceStateSnapshot;
  readonly status: WorkspaceStatus;
  readonly error: string;
  readonly fromCache: boolean;
  readonly rootName: string;
  readonly isAppRoot: boolean;
  readonly invalidSettingsFile: boolean;
  readonly settings: AppSettings;
  readonly handle: FileSystemDirectoryHandle | null;
  readonly isServerManaged: boolean;
}

interface PermissionCapableDirHandle extends FileSystemDirectoryHandle {
  queryPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
}

type DirectoryPickerFn = (opts?: {
  id?: string;
  mode?: 'read' | 'readwrite';
}) => Promise<FileSystemDirectoryHandle>;

const DENIED_SAVE_MESSAGE = '未授权访问数据目录，修改未保存';
const CORRUPT_SAVE_MESSAGE = 'settings.json 格式错误，已保留原文件未覆盖，修改未保存';
const AUTH_SNOOZE_STORAGE_KEY = 'timeline-editor.workspace.snoozeUntil';

function snoozeDurationMs(policy: AuthPromptPolicy): number {
  if (policy === '24h') return 24 * 60 * 60 * 1000;
  if (policy === '7d') return 7 * 24 * 60 * 60 * 1000;
  if (policy === '30d') return 30 * 24 * 60 * 60 * 1000;
  return 0;
}

function readSnoozeUntil(): number {
  try {
    const raw = window.localStorage.getItem(AUTH_SNOOZE_STORAGE_KEY);
    const n = raw ? Number(raw) : 0;
    return Number.isFinite(n) ? n : 0;
  } catch {
    return 0;
  }
}

function writeSnoozeUntil(ts: number): void {
  try {
    if (ts > 0) {
      window.localStorage.setItem(AUTH_SNOOZE_STORAGE_KEY, String(ts));
    } else {
      window.localStorage.removeItem(AUTH_SNOOZE_STORAGE_KEY);
    }
  } catch {
    /* 忽略受限存储异常 */
  }
}

function getErrorName(err: unknown): string {
  if (err && typeof err === 'object' && 'name' in err) {
    return String((err as { name?: unknown }).name ?? '');
  }
  return '';
}

function getErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err ?? '未知错误');
}

function cloneSettings(settings: AppSettings): AppSettings {
  return normalizeAppSettings(JSON.parse(JSON.stringify(settings)) as unknown);
}

function getGlobalPicker(): DirectoryPickerFn | null {
  const g = globalThis as unknown as { showDirectoryPicker?: unknown };
  return typeof g.showDirectoryPicker === 'function'
    ? (g.showDirectoryPicker as DirectoryPickerFn)
    : null;
}

async function queryPermission(
  handle: FileSystemDirectoryHandle | null,
  mode: 'read' | 'readwrite'
): Promise<PermissionState> {
  if (!handle) return 'denied';
  const permHandle = handle as PermissionCapableDirHandle;
  if (typeof permHandle.queryPermission !== 'function') {
    // 兼容 OPFS / 不提供权限 API 的目录句柄
    return 'granted';
  }
  try {
    return await permHandle.queryPermission({ mode });
  } catch {
    return 'prompt';
  }
}

async function requestPermission(
  handle: FileSystemDirectoryHandle | null,
  mode: 'read' | 'readwrite'
): Promise<boolean> {
  if (!handle) return false;
  const permHandle = handle as PermissionCapableDirHandle;
  if (typeof permHandle.requestPermission !== 'function') {
    return true;
  }
  try {
    return (await permHandle.requestPermission({ mode })) === 'granted';
  } catch {
    return false;
  }
}

/** 校验所选目录是否为有效的数据目录（拒绝误选 dist/ 子目录；允许任意普通目录作为外部数据目录） */
export async function validateRoot(
  dir: FileSystemDirectoryHandle | null | undefined
): Promise<FileSystemDirectoryHandle> {
  if (
    !dir ||
    typeof dir.getFileHandle !== 'function' ||
    typeof dir.getDirectoryHandle !== 'function'
  ) {
    throw new WorkspaceError('NOT_APP_ROOT', '请选择有效的数据目录（推荐使用包含 index.html 的程序根目录）');
  }
  if (typeof dir.name === 'string' && dir.name.trim().toLowerCase() === 'dist') {
    throw new WorkspaceError(
      'NOT_APP_ROOT',
      '您选中的是 dist 子目录，请选择上一级程序根目录或独立的数据目录，以便离线模式与局域网服务共用配置与项目列表'
    );
  }
  return dir;
}

/** 确保根目录下的 fonts/ 子目录存在 */
export async function ensureFontsDir(
  dir: FileSystemDirectoryHandle | null | undefined
): Promise<FileSystemDirectoryHandle | null> {
  if (!dir || typeof dir.getDirectoryHandle !== 'function') return null;
  try {
    return await dir.getDirectoryHandle('fonts', { create: true });
  } catch {
    return null;
  }
}

/** 创建数据目录绑定与 settings.json 读写状态机 */
export function createWorkspaceManager(opts: WorkspaceManagerOptions): WorkspaceManager {
  const { toast, dialog, onSettingsChange } = opts;
  const serverManaged = isLanServerMode() && !opts.showDirectoryPicker;

  let handle: FileSystemDirectoryHandle | null = null;
  let settings: AppSettings = defaultAppSettings();
  let status: WorkspaceStatus = 'unbound';
  let error = '';
  let fromCache = false;
  let isAppRoot = serverManaged;
  let invalidSettingsFile = false;
  let dismissed = false;
  let lastBannerStatus: WorkspaceStatus = 'unbound';
  let initPromise: Promise<AppSettings> | null = null;
  // 串行化写入队列：避免并发 saveSettings 基于同一份旧快照互相覆盖（如排版角色连续触发 change）
  let saveQueue: Promise<unknown> = Promise.resolve();
  // 单调递增写入序号：防止异步 readFromRoot 完成后用旧磁盘快照覆盖新保存的内存设置
  let mutationSeq = 0;

  const listeners = new Set<(state: WorkspaceStateSnapshot) => void>();

  // 顶栏下方的 #workspace-banner 控件
  const bannerEl = document.getElementById('workspace-banner');
  const bannerTextEl = document.getElementById('workspace-banner-text');
  const bannerActionBtn = document.getElementById('btn-workspace-action') as HTMLButtonElement | null;
  const bannerDismissBtn = document.getElementById('btn-workspace-dismiss') as HTMLButtonElement | null;

  function getState(): WorkspaceStateSnapshot {
    return {
      status,
      error,
      rootName: serverManaged ? '服务端程序根目录' : (handle?.name ?? ''),
      isAppRoot: serverManaged ? true : isAppRoot,
      fromCache,
      hasHandle: serverManaged || handle !== null,
      invalidSettingsFile,
      settings,
    };
  }

  function syncBanner(): void {
    if (!bannerEl) return;
    if (serverManaged || status === 'ready') {
      bannerEl.hidden = true;
      lastBannerStatus = status;
      return;
    }

    if (status !== lastBannerStatus) {
      dismissed = false;
      lastBannerStatus = status;
    }

    if (status === 'pending') {
      const policy = settings.preferences.authPromptPolicy;
      if (policy === 'ondemand') {
        bannerEl.hidden = true;
        return;
      }
      if (policy === '24h' || policy === '7d' || policy === '30d') {
        if (Date.now() < readSnoozeUntil()) {
          bannerEl.hidden = true;
          return;
        }
      }
    }

    if (dismissed) {
      bannerEl.hidden = true;
      return;
    }

    const namePart = handle?.name ? `「${handle.name}」` : '';
    let message = '';
    let actionLabel = '选择数据目录';
    let dismissLabel = '稍后';

    switch (status) {
      case 'unbound':
        message = '尚未绑定数据目录（推荐选择程序根目录）：快捷键、字体、项目列表与知识库将保存在该目录。';
        actionLabel = '选择数据目录';
        break;
      case 'pending': {
        const policy = settings.preferences.authPromptPolicy;
        message = `需要重新授权访问数据目录${namePart}，以读取并保存最新设置与数据。`;
        actionLabel = '重新授权';
        if (policy === '24h') dismissLabel = '24小时内不再提示';
        else if (policy === '7d') dismissLabel = '7天内不再提示';
        else if (policy === '30d') dismissLabel = '30天内不再提示';
        break;
      }
      case 'denied':
        message = `未授权访问数据目录${namePart}，修改未保存。`;
        actionLabel = '重新授权';
        break;
      case 'error':
        message = error || '无法读取数据目录，请重新选择或重试。';
        actionLabel = handle ? '重试读取' : '选择数据目录';
        break;
    }

    bannerEl.hidden = false;
    bannerEl.dataset.status = status;
    if (bannerTextEl) bannerTextEl.textContent = message;
    if (bannerActionBtn) bannerActionBtn.textContent = actionLabel;
    if (bannerDismissBtn) bannerDismissBtn.textContent = dismissLabel;
  }

  function emit(): void {
    syncBanner();
    const snap = getState();
    for (const listener of Array.from(listeners)) {
      try {
        listener(snap);
      } catch (err) {
        console.warn('[workspace] listener error:', err);
      }
    }
  }

  function applySettings(next: AppSettings, source: SettingsChangeSource): void {
    settings = normalizeAppSettings(next);
    if (onSettingsChange) {
      try {
        onSettingsChange(settings, source);
      } catch (err) {
        console.warn('[workspace] onSettingsChange error:', err);
      }
    }
    emit();
  }

  async function ensurePermission(
    mode: 'read' | 'readwrite',
    allowRequest: boolean
  ): Promise<boolean> {
    if (!handle) return false;
    const current = await queryPermission(handle, mode);
    if (current === 'granted') return true;
    if (!allowRequest) return false;
    return requestPermission(handle, mode);
  }

  async function readSettingsFromDir(dir: FileSystemDirectoryHandle): Promise<AppSettings | null> {
    let fh: FileSystemFileHandle;
    try {
      fh = await dir.getFileHandle('settings.json');
    } catch (err) {
      if (getErrorName(err) === 'NotFoundError') return null;
      throw err;
    }
    const file = await fh.getFile();
    const text = await file.text();
    // 坏 JSON / 顶层非对象会直接抛出 InvalidSettingsError，绝不吞错也不覆盖原文件
    return parseAppSettingsJson(text);
  }

  async function writeSettingsToDir(
    dir: FileSystemDirectoryHandle,
    next: AppSettings
  ): Promise<string> {
    const json = serializeAppSettings(next);
    const fh = await dir.getFileHandle('settings.json', { create: true });
    const writable = await fh.createWritable();
    await writable.write(`${json}\n`);
    await writable.close();
    return json;
  }

  async function readFromServer(): Promise<AppSettings> {
    const startSeq = mutationSeq;
    const res = await fetch('/api/settings', { credentials: 'include' });
    if (mutationSeq !== startSeq) return settings;
    if (res.status === 401) {
      status = 'pending';
      error = '等待局域网协作口令验证';
      emit();
      return settings;
    }
    if (res.status === 409) {
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      const msg = payload.error || CORRUPT_SAVE_MESSAGE;
      status = 'error';
      invalidSettingsFile = true;
      error = msg;
      emit();
      throw new InvalidSettingsError(msg);
    }
    if (!res.ok) {
      throw new WorkspaceError('IO_ERROR', `从服务端读取 settings.json 失败（HTTP ${res.status}）`);
    }
    const raw = (await res.json()) as unknown;
    if (mutationSeq !== startSeq) return settings;
    const resolved = normalizeAppSettings(raw);
    await saveWorkspaceSettingsSnapshot(serializeAppSettings(resolved));
    status = 'ready';
    error = '';
    invalidSettingsFile = false;
    fromCache = false;
    applySettings(resolved, 'root');
    return resolved;
  }

  async function readFromRoot(readOpts: { create?: boolean } = {}): Promise<AppSettings> {
    if (serverManaged) {
      return readFromServer();
    }
    if (!handle) {
      throw new WorkspaceError('NO_WORKSPACE', '尚未绑定应用根目录');
    }
    const startSeq = mutationSeq;
    const dir = handle;
    const canRead = await ensurePermission('read', false);
    if (mutationSeq !== startSeq) {
      return settings;
    }
    if (!canRead) {
      status = 'denied';
      error = '需要授权才能读取应用根目录';
      emit();
      throw new WorkspaceError('DENIED', error);
    }

    let parsed: AppSettings | null;
    try {
      parsed = await readSettingsFromDir(dir);
    } catch (err) {
      if (mutationSeq !== startSeq) {
        return settings;
      }
      if (err instanceof InvalidSettingsError) {
        status = 'error';
        invalidSettingsFile = true;
        error = err.message;
        emit();
        throw err;
      }
      if (getErrorName(err) === 'NotAllowedError' || getErrorName(err) === 'SecurityError') {
        status = 'denied';
        error = '未授权访问应用根目录';
        emit();
        throw new WorkspaceError('DENIED', error);
      }
      status = 'error';
      error = `读取 settings.json 失败：${getErrorMessage(err)}`;
      emit();
      throw new WorkspaceError('IO_ERROR', error);
    }

    if (mutationSeq !== startSeq) {
      return settings;
    }

    let resolved: AppSettings;
    if (parsed === null) {
      // 文件不存在：以当前内存配置（启动时通常为默认值）写入初始 settings.json
      resolved = normalizeAppSettings(settings);
      if (readOpts.create) {
        const writable = await ensurePermission('readwrite', true);
        if (mutationSeq !== startSeq) {
          return settings;
        }
        if (!writable) {
          status = 'denied';
          error = DENIED_SAVE_MESSAGE;
          emit();
          throw new WorkspaceError('DENIED', error);
        }
        await ensureFontsDir(dir);
        if (mutationSeq !== startSeq) {
          return settings;
        }
        const json = await writeSettingsToDir(dir, resolved);
        await saveWorkspaceSettingsSnapshot(json);
      }
    } else {
      resolved = parsed;
      await saveWorkspaceSettingsSnapshot(serializeAppSettings(resolved));
    }

    if (mutationSeq !== startSeq) {
      return settings;
    }

    status = 'ready';
    error = '';
    invalidSettingsFile = false;
    fromCache = false;
    isAppRoot = await detectIsAppRoot(dir as unknown as DirectoryHandleLike);
    applySettings(resolved, 'root');
    return resolved;
  }

  async function bindDirectory(
    selected: FileSystemDirectoryHandle,
    bindOpts: { skipGuidance?: boolean } = {}
  ): Promise<AppSettings> {
    if (serverManaged) {
      return readFromServer();
    }
    try {
      await validateRoot(selected);
    } catch (err) {
      if (err instanceof WorkspaceError) {
        toast.show(err.message, { kind: 'warn' });
      }
      throw err;
    }

    const summary = await inspectDataDir(selected as unknown as DirectoryHandleLike);
    if (!summary.isAppRoot && !bindOpts.skipGuidance) {
      const notes = [
        `所选目录「${summary.name}」中未检测到 index.html，属于程序外的独立数据目录。`,
        '本程序仅会在该目录读写 settings.json、projects.json、fonts/、drafts/、knowledge/ 五类专属数据。',
        '建议：若您已将本项目下载到本地，选择本项目的程序根目录是更好的选择——离线静态页与局域网协作服务（npm run serve / timeline）将自动共用同一份数据。后续如数据分散在多个目录，可在「设置 → 合并数据目录…」中一键汇总。',
      ];
      if (summary.hasUnrelatedFiles) {
        notes.push(
          `提示：该目录内还包含其他文件（如 ${summary.unrelatedSample.join('、')}），本程序严格遵循白名单，不会修改或删除这些文件。`
        );
      }
      if (dialog) {
        const proceed = await dialog.confirm({
          title: '所选目录不是程序根目录',
          message: notes.join('\n\n'),
          okLabel: '继续使用此目录',
          cancelLabel: '重新选择',
        });
        if (!proceed) {
          throw new DOMException('用户取消选择程序外数据目录', 'AbortError');
        }
      } else {
        toast.show(
          `已选择外部数据目录「${summary.name}」；如已下载到本地，更推荐选择程序根目录以与局域网协作共享数据`,
          { kind: 'warn', duration: 6000 }
        );
      }
    }

    handle = selected;
    isAppRoot = summary.isAppRoot;
    invalidSettingsFile = false;
    await saveWorkspaceHandle(selected);
    await ensureFontsDir(selected);

    try {
      const loaded = await readFromRoot({ create: true });
      toast.show(
        summary.isAppRoot
          ? `已绑定数据目录「${summary.name}」（程序根目录），配置已加载`
          : `已绑定外部数据目录「${summary.name}」，配置已加载`
      );
      return loaded;
    } catch (err) {
      if (err instanceof InvalidSettingsError) {
        // 回退缓存 / 默认配置，绝不覆盖坏文件
        toast.show(err.message, { kind: 'error' });
        applySettings(settings, 'cache');
      } else if (err instanceof WorkspaceError && err.code === 'DENIED') {
        toast.show(err.message, { kind: 'warn' });
      } else {
        const msg = getErrorMessage(err);
        status = 'error';
        error = msg;
        emit();
        toast.show(msg, { kind: 'error' });
      }
      throw err;
    }
  }

  async function bindRoot(): Promise<AppSettings> {
    if (serverManaged) {
      return readFromServer();
    }
    const picker = opts.showDirectoryPicker ?? getGlobalPicker();
    if (!picker) {
      const msg = '当前浏览器不支持目录授权，请使用 Chrome 或 Edge';
      status = 'error';
      invalidSettingsFile = false;
      error = msg;
      emit();
      toast.show(msg, { kind: 'error' });
      throw new WorkspaceError('UNSUPPORTED', msg);
    }

    let selected: FileSystemDirectoryHandle;
    try {
      selected = await picker({ id: PICKER_ID_WORKSPACE, mode: 'readwrite' });
    } catch (err) {
      if (getErrorName(err) === 'AbortError') throw err;
      const msg = `无法打开目录选择器：${getErrorMessage(err)}`;
      status = 'error';
      invalidSettingsFile = false;
      error = msg;
      emit();
      throw new WorkspaceError('IO_ERROR', msg);
    }

    return bindDirectory(selected);
  }

  async function authorize(): Promise<AppSettings> {
    if (serverManaged) {
      return readFromServer();
    }
    if (!handle) {
      return bindRoot();
    }
    const ok = await ensurePermission('readwrite', true);
    if (!ok) {
      status = 'denied';
      error = '未授权访问应用根目录';
      emit();
      toast.show(DENIED_SAVE_MESSAGE, { kind: 'warn' });
      throw new WorkspaceError('DENIED', error);
    }
    try {
      return await readFromRoot({ create: true });
    } catch (err) {
      if (err instanceof InvalidSettingsError) {
        toast.show(err.message, { kind: 'error' });
        applySettings(settings, 'cache');
      } else if (err instanceof WorkspaceError && err.code === 'DENIED') {
        toast.show(err.message, { kind: 'warn' });
      }
      throw err;
    }
  }

  async function ensureWritable(
    writeOpts: { allowRequest?: boolean; silent?: boolean } = {}
  ): Promise<boolean> {
    if (serverManaged) {
      if (status !== 'ready') {
        try {
          await readFromServer();
        } catch {
          return false;
        }
      }
      return status === 'ready';
    }
    const allowRequest = writeOpts.allowRequest ?? true;
    const silent = writeOpts.silent ?? false;

    if (invalidSettingsFile && status === 'error') {
      if (!silent) toast.show(CORRUPT_SAVE_MESSAGE, { kind: 'error' });
      return false;
    }

    if (!handle) {
      if (!silent) toast.show(DENIED_SAVE_MESSAGE, { kind: 'warn' });
      return false;
    }

    const ok = await ensurePermission('readwrite', allowRequest);
    if (!ok) {
      status = 'denied';
      error = DENIED_SAVE_MESSAGE;
      emit();
      if (!silent) toast.show(DENIED_SAVE_MESSAGE, { kind: 'warn' });
      return false;
    }

    return true;
  }

  async function performSaveSettings(mutatorOrNext: AppSettings | SettingsMutator): Promise<boolean> {
    // 绝不在 settings.json 损坏状态下强行覆盖用户的坏文件（离线与服务端模式均适用）
    if (invalidSettingsFile && status === 'error') {
      toast.show(CORRUPT_SAVE_MESSAGE, { kind: 'error' });
      return false;
    }

    if (serverManaged) {
      let next: AppSettings;
      if (typeof mutatorOrNext === 'function') {
        const draft = cloneSettings(settings);
        let result: boolean | void;
        try {
          result = await mutatorOrNext(draft);
        } catch (err) {
          toast.show(`保存设置失败：${getErrorMessage(err)}`, { kind: 'error' });
          return false;
        }
        if (result === false) return false;
        next = normalizeAppSettings(draft);
      } else {
        next = normalizeAppSettings(mutatorOrNext);
      }
      try {
        const res = await fetch('/api/settings', {
          method: 'PUT',
          credentials: 'include',
          headers: { 'content-type': 'application/json' },
          body: serializeAppSettings(next),
        });
        if (res.status === 409) {
          invalidSettingsFile = true;
          status = 'error';
          error = CORRUPT_SAVE_MESSAGE;
          emit();
          toast.show(CORRUPT_SAVE_MESSAGE, { kind: 'error' });
          return false;
        }
        if (!res.ok) {
          toast.show('保存服务端设置失败，请检查协作连接与口令', { kind: 'error' });
          return false;
        }
        const savedNorm = normalizeAppSettings(await res.json());
        await saveWorkspaceSettingsSnapshot(serializeAppSettings(savedNorm));
        status = 'ready';
        error = '';
        invalidSettingsFile = false;
        fromCache = false;
        applySettings(savedNorm, 'write');
        return true;
      } catch (err) {
        toast.show(`保存服务端设置失败：${getErrorMessage(err)}`, { kind: 'error' });
        return false;
      }
    }

    // 必须存在已绑定根目录
    if (!handle) {
      toast.show(DENIED_SAVE_MESSAGE, { kind: 'warn' });
      return false;
    }

    // 必须具备 readwrite 权限（pending 时主动发起授权请求）
    const ok = await ensurePermission('readwrite', true);
    if (!ok) {
      status = 'denied';
      error = DENIED_SAVE_MESSAGE;
      emit();
      toast.show(DENIED_SAVE_MESSAGE, { kind: 'warn' });
      return false;
    }

    let next: AppSettings;
    if (typeof mutatorOrNext === 'function') {
      const draft = cloneSettings(settings);
      let result: boolean | void;
      try {
        result = await mutatorOrNext(draft);
      } catch (err) {
        toast.show(`保存设置失败：${getErrorMessage(err)}`, { kind: 'error' });
        return false;
      }
      if (result === false) return false;
      next = normalizeAppSettings(draft);
    } else {
      next = normalizeAppSettings(mutatorOrNext);
    }

    try {
      await ensureFontsDir(handle);
      const json = await writeSettingsToDir(handle, next);
      await saveWorkspaceSettingsSnapshot(json);
      status = 'ready';
      error = '';
      invalidSettingsFile = false;
      fromCache = false;
      applySettings(next, 'write');
      return true;
    } catch (err) {
      const name = getErrorName(err);
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        status = 'denied';
        error = DENIED_SAVE_MESSAGE;
        emit();
        toast.show(DENIED_SAVE_MESSAGE, { kind: 'warn' });
      } else if (name === 'NotFoundError') {
        status = 'error';
        error = '应用目录已不可访问，请重新绑定';
        emit();
        toast.show(error, { kind: 'error' });
      } else {
        const msg = `写入 settings.json 失败：${getErrorMessage(err)}`;
        status = 'error';
        error = msg;
        emit();
        toast.show(msg, { kind: 'error' });
      }
      return false;
    }
  }

  function saveSettings(mutatorOrNext: AppSettings | SettingsMutator): Promise<boolean> {
    mutationSeq++;
    const task = saveQueue.then(
      () => performSaveSettings(mutatorOrNext),
      () => performSaveSettings(mutatorOrNext)
    );
    saveQueue = task.then(
      () => undefined,
      () => undefined
    );
    return task;
  }

  async function setAutoSaveQuick(enabled: boolean): Promise<boolean> {
    if (status === 'ready' && !invalidSettingsFile) {
      return saveSettings((draft) => {
        draft.preferences.autoSave = enabled;
      });
    }
    mutationSeq++;
    const next = normalizeAppSettings({
      ...settings,
      preferences: {
        ...settings.preferences,
        autoSave: enabled,
      },
    });
    settings = next;
    await saveWorkspaceSettingsSnapshot(serializeAppSettings(next));
    applySettings(next, 'write');
    return true;
  }

  function handleBannerAction(): void {
    const task =
      status === 'pending' || status === 'denied' || (status === 'error' && handle)
        ? authorize()
        : bindRoot();
    task.catch((err) => {
      if (getErrorName(err) === 'AbortError') return;
      // 其他错误已在 bindRoot / authorize 内提示
    });
  }

  function handleBannerDismiss(): void {
    dismissed = true;
    const ms = snoozeDurationMs(settings.preferences.authPromptPolicy);
    if (status === 'pending' && ms > 0) {
      writeSnoozeUntil(Date.now() + ms);
    }
    syncBanner();
  }

  bannerActionBtn?.addEventListener('click', handleBannerAction);
  bannerDismissBtn?.addEventListener('click', handleBannerDismiss);

  function init(): Promise<AppSettings> {
    if (initPromise) return initPromise;
    initPromise = (async () => {
      try {
        if (serverManaged) {
          try {
            return await readFromServer();
          } catch (err) {
            status = 'error';
            error = getErrorMessage(err);
            emit();
            return settings;
          }
        }
        const snap = await loadWorkspaceSnapshot();
        let initial = defaultAppSettings();
        if (snap.settingsJson) {
          try {
            initial = parseAppSettingsJson(snap.settingsJson);
            fromCache = true;
          } catch {
            initial = defaultAppSettings();
            fromCache = false;
          }
        }
        settings = initial;

        if (snap.handle) {
          handle = snap.handle;
          status = 'pending';
          emit();
          const perm = await queryPermission(handle, 'read');
          if (perm === 'granted') {
            try {
              return await readFromRoot({ create: false });
            } catch (err) {
              if (err instanceof InvalidSettingsError) {
                status = 'error';
                invalidSettingsFile = true;
                error = err.message;
                toast.show(err.message, { kind: 'error' });
              } else {
                status = 'denied';
                error = getErrorMessage(err);
              }
              applySettings(initial, 'cache');
              return initial;
            }
          }
          applySettings(initial, 'cache');
          return initial;
        }

        status = 'unbound';
        error = '';
        applySettings(initial, 'cache');
        return initial;
      } catch (err) {
        status = 'error';
        error = getErrorMessage(err);
        emit();
        return settings;
      }
    })();
    return initPromise;
  }

  return {
    init,
    bindRoot,
    bindDirectory,
    authorize,
    readFromRoot,
    saveSettings,
    setAutoSaveQuick,
    ensureWritable,
    ensureFontsDir: (dir) => ensureFontsDir(dir ?? handle),
    validateRoot,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    syncBanner,
    getSettings: () => settings,
    getHandle: () => handle,
    getState,
    get status() {
      return status;
    },
    get error() {
      return error;
    },
    get fromCache() {
      return fromCache;
    },
    get rootName() {
      return serverManaged ? '服务端程序根目录' : (handle?.name ?? '');
    },
    get isAppRoot() {
      return serverManaged ? true : isAppRoot;
    },
    get invalidSettingsFile() {
      return invalidSettingsFile;
    },
    get settings() {
      return settings;
    },
    get handle() {
      return handle;
    },
    get isServerManaged() {
      return serverManaged;
    },
  };
}
