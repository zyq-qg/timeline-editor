import {
  DRAFT_DEBOUNCE_MS,
  formatTime,
  type TimelineStore,
} from '../../../core/index.ts';
import type { DraftDbApi, DraftRecord } from '../../../platform/draft-db.ts';
import { h } from '../../dom.ts';
import type { AssetRuntimeProvider, DialogApi, ToastApi } from '../../types.ts';
import {
  createDraftMergeModal,
  restoreEmbeddedAssets,
  type DraftApplyOptions,
  type DraftFsioBridge,
  type DraftMergeController,
  type DraftPrepareResult,
} from './draft-merge-modal.ts';

export type { DraftApplyOptions };

export interface DraftSessionOptions {
  store: TimelineStore;
  db: DraftDbApi;
  fsio: DraftFsioBridge;
  assets: AssetRuntimeProvider;
  dialog: DialogApi;
  toast: ToastApi;
  /** 可选自定义合并控制器（默认自动创建 createDraftMergeModal） */
  merge?: DraftMergeController;
  /** 覆盖防抖时间（仅测试用，默认 DRAFT_DEBOUNCE_MS = 1000） */
  debounceMs?: number;
  /** 是否启用自动保存 / 自动草稿（默认 true） */
  isAutoSaveEnabled?: () => boolean;
  /** 自动草稿成功写入后回调（firstInSession 为本会话内首次自动写入） */
  onAutoDraftWritten?: (record: DraftRecord, firstInSession: boolean) => void;
}

export interface DraftSession {
  readonly currentKey: string | null;
  readonly suppressAuto: boolean;
  readonly hasAutoDraft: boolean;
  readonly merge: DraftMergeController;
  readonly db: DraftDbApi;
  readonly store: TimelineStore;
  readonly dialog: DialogApi;
  write(opts?: { manual?: boolean }): Promise<DraftRecord | null>;
  schedule(): void;
  flush(): Promise<DraftRecord | null>;
  cancelPending(): void;
  saveManual(): Promise<DraftRecord | null>;
  currentIsTemp(): Promise<boolean>;
  dropTemp(): Promise<boolean>;
  afterFileSave(savedAtRev?: number): Promise<void>;
  abandonCurrent(): Promise<boolean>;
  resetSession(): void;
  settled(): Promise<DraftRecord | null>;
  applyRecord(record: DraftRecord, opts?: DraftApplyOptions): void;
  restore(record: DraftRecord): Promise<boolean>;
  remove(record: DraftRecord): Promise<boolean>;
  checkStartupRecovery(): Promise<boolean | null>;
  onManualSaved(listener: (record: DraftRecord) => void): () => void;
  dispose(): void;
}

function nowIso(): string {
  return new Date().toISOString();
}

export function createDraftSession(opts: DraftSessionOptions): DraftSession {
  const { store, db, fsio, assets, dialog, toast } = opts;
  const debounceMs = opts.debounceMs ?? DRAFT_DEBOUNCE_MS;

  let currentKey: string | null = null;
  let pending = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let suppressAuto = false;
  let autoDraftNotifiedInSession = false;
  let hasUnboundAutoDraft = false;
  let writing: Promise<unknown> = Promise.resolve();
  const isAutoSaveEnabled = (): boolean => opts.isAutoSaveEnabled?.() ?? true;
  const deletedKeys = new Set<string>();
  const savedListeners = new Set<(record: DraftRecord) => void>();

  function applyRecord(record: DraftRecord, applyOpts?: DraftApplyOptions): void {
    cancelPending();
    const parsed = JSON.parse(record.json);
    if (applyOpts?.restoreAssets && applyOpts.assetBytes) {
      // 保留当前会话中已加载字节的 path 素材（匹配 name 与 path），避免 clear() 误清
      const previousPath = new Map<string, { name: string; path: string; bytes: Uint8Array; mime: string }>();
      for (const id of Object.keys(store.project.assets)) {
        const prevAsset = store.project.assets[id];
        const prevBytes = assets.bytesOf(id);
        if (prevAsset && prevAsset.mode === 'path' && prevBytes) {
          previousPath.set(id, {
            name: prevAsset.name,
            path: prevAsset.path,
            bytes: prevBytes,
            mime: prevAsset.mime,
          });
        }
      }
      assets.clear();
      restoreEmbeddedAssets(assets, parsed, applyOpts.assetBytes);
      const parsedAssets = (parsed as { assets?: Record<string, { mode?: string; name?: string; path?: string; mime?: string }> }).assets ?? {};
      for (const [id, old] of previousPath) {
        const nextAsset = parsedAssets[id];
        if (
          nextAsset &&
          nextAsset.mode === 'path' &&
          nextAsset.name === old.name &&
          nextAsset.path === old.path
        ) {
          assets.adopt(id, old.bytes, nextAsset.mime || old.mime);
        }
      }
    }
    store.load(parsed, {
      unsaved: applyOpts?.clean ? false : record.dirty === true || !record.manual,
      savedAt: applyOpts?.savedAt ?? record.savedAt ?? '',
      savedKind: applyOpts?.savedKind ?? record.savedKind ?? '',
    });
    if (applyOpts?.handle) {
      fsio.adoptDirectory(
        applyOpts.handle,
        record.fileName,
        applyOpts.baseJson ?? (record.baseJson || record.json)
      );
    } else {
      fsio.adoptFileName(record.fileName || '');
    }
    void fsio.restorePathAssetsFromHandles?.(parsed);
    currentKey = record.key;
    suppressAuto = false;
  }

  const merge: DraftMergeController =
    opts.merge ??
    createDraftMergeModal({
      db,
      fsio,
      dialog,
      toast,
      assets,
      isDirty: () => store.isDirty(),
      confirmDiscard: (what) =>
        dialog.confirm({
          title: '放弃未保存的修改？',
          message: `当前项目有尚未保存的修改，${what}会丢失这些修改。确定继续吗？`,
          okLabel: '放弃修改',
          cancelLabel: '返回',
          danger: true,
        }),
      onApplyRecord: (prev, applyOpts) => {
        applyRecord(prev, applyOpts);
      },
    });

  function notifyManualSaved(record: DraftRecord): void {
    for (const fn of savedListeners) {
      try {
        fn(record);
      } catch (err) {
        console.error(err);
      }
    }
  }

  function enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const task = writing.then(fn, fn);
    writing = task.then(
      () => undefined,
      () => undefined
    );
    return task;
  }

  function cancelPending(): void {
    pending = false;
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  /**
   * 写一次草稿。opts.manual 为真表示用户主动保存（立刻落盘、标记已保存）；
   * 否则是自动草稿（同一份记录，只标 dirty）。
   * 串行写队列 + deletedKeys 防护确保排队的旧自动写绝不复活刚被删除的草稿。
   */
  function writeInternal(writeOpts?: {
    manual?: boolean;
  }): Promise<{ record: DraftRecord | null; snapRev: number }> {
    const manual = writeOpts?.manual === true;
    store.breakCoalesce();
    const snapRev = store.rev;
    const snapshot = {
      title: store.project.meta.title || '未命名项目',
      fileName: fsio.fileName || '',
      json: store.serialize(),
      fileHandle: fsio.handle || null,
      baseJson: fsio.baseJson || '',
    };
    const assignedNew = currentKey === null;
    const key = currentKey ?? db.newKey();
    if (assignedNew) currentKey = key;

    return enqueue(async () => {
      try {
        const old = await db.get(key);
        // 用户明确删掉的草稿，排队中的旧自动写不能把它复活；只有主动保存可以新建。
        if (!manual && !old && deletedKeys.has(key)) {
          return { record: null, snapRev };
        }
        const now = nowIso();
        const editedDuringWrite = manual && store.rev !== snapRev;
        const record: DraftRecord = {
          key,
          title: snapshot.title,
          fileName: snapshot.fileName,
          json: snapshot.json,
          createdAt: old?.createdAt || now,
          updatedAt: now,
          savedAt: manual ? now : old?.savedAt || '',
          savedKind: manual ? 'draft' : old?.savedKind || '',
          manual: manual || Boolean(old?.manual),
          dirty: !manual || editedDuringWrite,
          // 恢复草稿时若本地暂不可访问、用户选择仅恢复草稿，仍保留它原来的本地关联
          fileHandle: snapshot.fileHandle || old?.fileHandle || null,
          baseJson: snapshot.fileHandle
            ? snapshot.baseJson || old?.baseJson || ''
            : old?.baseJson || '',
          baseAt: old?.baseAt || '',
        };
        if (manual) {
          deletedKeys.delete(key);
        }
        const ok = await db.put(record);
        if (!ok) {
          if (assignedNew && currentKey === key) {
            currentKey = null;
          }
          return { record: null, snapRev };
        }
        if (manual && store.rev !== snapRev && !record.dirty) {
          record.dirty = true;
          await db.put(record);
        }
        if (!manual) {
          hasUnboundAutoDraft = !record.manual;
          const first = !autoDraftNotifiedInSession;
          if (first) autoDraftNotifiedInSession = true;
          opts.onAutoDraftWritten?.(record, first);
          notifyManualSaved(record);
        }
        return { record, snapRev };
      } catch (err) {
        console.warn('写草稿失败：', err instanceof Error ? err.message : String(err));
        if (assignedNew && currentKey === key) {
          currentKey = null;
        }
        return { record: null, snapRev };
      }
    });
  }

  function write(writeOpts?: { manual?: boolean }): Promise<DraftRecord | null> {
    return writeInternal(writeOpts).then((res) => res.record);
  }

  function flush(): Promise<DraftRecord | null> {
    if (!isAutoSaveEnabled()) return Promise.resolve(null);
    if (!pending) return Promise.resolve(null);
    cancelPending();
    if (suppressAuto || !store.isDirty()) return Promise.resolve(null);
    return write({ manual: false });
  }

  function schedule(): void {
    if (!isAutoSaveEnabled()) return;
    // 删除当前草稿后的第一次真正改动：解除抑制，重新开始生成临时草稿
    if (suppressAuto) suppressAuto = false;
    pending = true;
    if (timer !== null) {
      clearTimeout(timer);
    }
    timer = setTimeout(() => {
      timer = null;
      void flush();
    }, debounceMs);
  }

  async function saveManual(): Promise<DraftRecord | null> {
    cancelPending();
    const { record, snapRev } = await writeInternal({ manual: true });
    if (!record) {
      toast.show('草稿保存失败：浏览器本地存储不可用', { kind: 'warn' });
      return null;
    }
    store.markSaved('draft', record.savedAt, snapRev);
    suppressAuto = false;
    hasUnboundAutoDraft = false;
    if (store.rev !== snapRev) {
      // 写 IDB 期间产生了新编辑：保持/重调度为脏草稿，确保 store.isDirty() === true
      schedule();
    }
    toast.show(`草稿已保存于 ${formatTime(record.savedAt)}`);
    notifyManualSaved(record);
    return record;
  }

  async function currentIsTemp(): Promise<boolean> {
    if (!currentKey) return false;
    const rec = await db.get(currentKey);
    return Boolean(rec && !rec.manual);
  }

  function dropTemp(): Promise<boolean> {
    cancelPending();
    const key = currentKey;
    if (!key) return Promise.resolve(false);
    return enqueue(async () => {
      try {
        const rec = await db.get(key);
        if (!rec || rec.manual) return false;
        await db.remove(key);
        const left = await db.get(key);
        if (left) {
          await db.remove(key);
        }
        hasUnboundAutoDraft = false;
        autoDraftNotifiedInSession = false;
        return true;
      } catch {
        return false;
      }
    });
  }

  function afterFileSave(savedAtRev?: number): Promise<void> {
    const initialHasNewEdits =
      savedAtRev !== undefined ? store.rev !== savedAtRev : store.isDirty();
    if (!initialHasNewEdits) {
      cancelPending();
    }
    const key = currentKey;
    if (!key) {
      if (initialHasNewEdits) schedule();
      return Promise.resolve();
    }
    return enqueue(async () => {
      try {
        const rec = await db.get(key);
        const hasNewEdits =
          savedAtRev !== undefined ? store.rev !== savedAtRev : store.isDirty();
        if (!rec || !rec.manual) {
          if (hasNewEdits) {
            // 自动草稿在保存期间产生新编辑：绝不删除，并补调度更新草稿
            schedule();
            return;
          }
          await db.remove(key);
          if (currentKey === key) currentKey = null;
          hasUnboundAutoDraft = false;
          autoDraftNotifiedInSession = false;
          return;
        }
        const now = nowIso();
        const updated: DraftRecord = {
          ...rec,
          savedKind: 'file',
          savedAt: store.lastSavedAt || now,
          updatedAt: now,
          dirty: hasNewEdits,
          fileName: fsio.fileName || rec.fileName,
          title: hasNewEdits ? rec.title : store.project.meta.title || rec.title,
          json: hasNewEdits ? rec.json : store.serialize(),
          fileHandle: fsio.handle || null,
          baseJson: fsio.handle ? fsio.baseJson || '' : '',
          baseAt: fsio.handle ? now : '',
        };
        await db.put(updated);
        if (hasNewEdits) {
          schedule();
        }
      } catch {
        // 静默容错，不影响已完成的 zip 保存
      }
    });
  }

  function abandonCurrent(): Promise<boolean> {
    const p = dropTemp();
    currentKey = null;
    suppressAuto = false;
    hasUnboundAutoDraft = false;
    autoDraftNotifiedInSession = false;
    return p;
  }

  function resetSession(): void {
    cancelPending();
    currentKey = null;
    suppressAuto = false;
    hasUnboundAutoDraft = false;
    autoDraftNotifiedInSession = false;
  }

  /**
   * 撤销 / 重做回到保存点（!store.isDirty()）：
   * 临时草稿自动清掉解绑；已保存草稿内容同步回保存时的样子并标为干净。
   */
  function settled(): Promise<DraftRecord | null> {
    cancelPending();
    const key = currentKey;
    if (!key) return Promise.resolve(null);
    const snapshot = {
      title: store.project.meta.title || '未命名项目',
      fileName: fsio.fileName || '',
      json: store.serialize(),
      fileHandle: fsio.handle || null,
      baseJson: fsio.baseJson || '',
    };
    return enqueue(async () => {
      try {
        const old = await db.get(key);
        if (!old || !old.manual) {
          await db.remove(key);
          if (currentKey === key) currentKey = null;
          return null;
        }
        const now = nowIso();
        const updated: DraftRecord = {
          ...old,
          title: snapshot.title,
          fileName: snapshot.fileName,
          json: snapshot.json,
          fileHandle: snapshot.fileHandle || old.fileHandle,
          baseJson: snapshot.fileHandle ? snapshot.baseJson : old.baseJson,
          baseAt: snapshot.fileHandle ? now : old.baseAt,
          updatedAt: now,
          dirty: false,
        };
        const ok = await db.put(updated);
        return ok ? updated : null;
      } catch {
        return null;
      }
    });
  }

  async function applyWithFeedback(record: DraftRecord): Promise<boolean> {
    try {
      const prep: DraftPrepareResult | null = record.fileHandle
        ? await merge.prepare(record)
        : { record, mode: 'draft' };
      if (!prep) return false;

      const rec = prep.record || record;
      applyRecord(rec, {
        handle: prep.handle,
        assetBytes: prep.assetBytes,
        restoreAssets: prep.restoreAssets,
        clean: prep.clean,
        savedKind: prep.savedKind,
        savedAt: prep.savedAt,
      });

      const name = rec.title || '未命名项目';
      if (prep.mode === 'written') {
        merge.afterWriteback(rec, prep.backup);
      } else if (prep.mode === 'same') {
        toast.show(`草稿与本地文件一致，已打开「${name}」`);
      } else {
        const missing = assets.missingIds(store.project).length;
        toast.show(
          `已恢复草稿「${name}」${missing > 0 ? `；${missing} 个素材需要重新关联` : ''}`,
          missing > 0 ? { kind: 'warn' } : undefined
        );
      }
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err ?? '未知错误');
      console.warn('打开草稿失败：', msg);
      toast.show(`打开草稿失败：${msg}`, { kind: 'warn' });
      return false;
    }
  }

  async function saveCurrentForSwitch(): Promise<DraftRecord | null> {
    cancelPending();
    const { record, snapRev } = await writeInternal({ manual: true });
    if (record) {
      store.markSaved('draft', record.savedAt, snapRev);
      if (store.rev !== snapRev) {
        schedule();
      }
    }
    return record;
  }

  async function restore(record: DraftRecord): Promise<boolean> {
    if (!record) return false;
    if (record.key === currentKey) return false;
    if (!store.isDirty()) {
      return await applyWithFeedback(record);
    }

    const choice = await dialog.open<'cancel' | 'discard' | 'save'>({
      title: '恢复草稿前，先处理当前的改动',
      content: [
        h(
          'p',
          { class: 'dialog-text' },
          `当前项目有尚未保存的修改，恢复「${record.title || '未命名项目'}」会替换编辑区里的内容。`
        ),
        h(
          'p',
          { class: 'dialog-hint' },
          '可以先把当前内容存为草稿，之后再从草稿列表恢复它。'
        ),
      ],
      actions: [
        { label: '取消', value: 'cancel' },
        { label: '直接恢复', value: 'discard' },
        { label: '先存为草稿再恢复', value: 'save', primary: true },
      ],
      dismissValue: 'cancel',
    });

    if (choice === 'save') {
      const saved = await saveCurrentForSwitch();
      if (!saved) {
        toast.show('当前改动保存失败，已取消恢复', { kind: 'warn' });
        return false;
      }
      return await applyWithFeedback(record);
    }
    if (choice === 'discard') {
      await dropTemp();
      return await applyWithFeedback(record);
    }
    return false;
  }

  async function remove(record: DraftRecord): Promise<boolean> {
    if (!record) return false;
    const isCurrent = record.key === currentKey;
    if (isCurrent) {
      // 先解绑并停掉自动写，再删：避免删除后的重绘触发一次新的自动写。
      cancelPending();
      currentKey = null;
      suppressAuto = true;
      hasUnboundAutoDraft = false;
      autoDraftNotifiedInSession = false;
    }
    deletedKeys.add(record.key);

    const ok = await enqueue(async () => {
      try {
        await db.remove(record.key);
        const left = await db.get(record.key);
        if (left) {
          await db.remove(record.key);
        }
        return true;
      } catch {
        return false;
      }
    });

    if (isCurrent) {
      store.markUnsaved();
    }
    toast.show(
      `已删除草稿「${record.title || '未命名项目'}」` +
        `${isCurrent ? '；编辑区内容还在，尚未保存' : ''}`
    );
    return ok;
  }

  async function checkStartupRecovery(): Promise<boolean | null> {
    try {
      const records = await db.list();
      const temps = records.filter((r) => !r.manual);
      if (temps.length === 0) return null;

      const record = temps[0]!;
      if (db.muted) {
        return await applyWithFeedback(record);
      }

      const when = formatTime(record.updatedAt, true);
      const name = record.title || '未命名项目';
      const others = temps.length - 1;
      const muteBox = h('input', { type: 'checkbox' });

      const choice = await dialog.open<'discard' | 'restore'>({
        title: '恢复上次的草稿？',
        content: [
          h(
            'p',
            { class: 'dialog-text' },
            `发现「${name}」有一份没保存的改动，最后修改于 ${when}。`
          ),
          h(
            'p',
            { class: 'dialog-hint' },
            '草稿只存了文字和结构；若原项目文件夹当前无法读取，部分图片 / 视频可能需要重新关联。'
          ),
          others > 0
            ? h(
                'p',
                { class: 'dialog-hint' },
                `另外还有 ${others} 份草稿，可以点顶栏的「草稿」查看。`
              )
            : null,
          h('label', { class: 'check' }, [muteBox, h('span', null, '本次会话不再提示')]),
        ],
        actions: [
          { label: '丢弃草稿', value: 'discard' },
          { label: '恢复', value: 'restore', primary: true },
        ],
        dismissValue: 'discard',
      });

      if (muteBox.checked) {
        db.setMuted(true);
      }
      if (choice === 'restore') {
        return await applyWithFeedback(record);
      }
      await db.remove(record.key);
      toast.show('已丢弃那份草稿');
      return null;
    } catch (err) {
      console.warn('读取草稿失败：', err instanceof Error ? err.message : String(err));
      return null;
    }
  }

  // 订阅 store 内容变更：排除 transient / io / select
  const unsubscribeStore = store.subscribe((info) => {
    if (info.transient || info.origin === 'io' || info.origin === 'select') {
      return;
    }
    if (!store.isDirty()) {
      void settled();
      return;
    }
    if (!isAutoSaveEnabled()) {
      return;
    }
    schedule();
  });

  // 页面隐藏 / 离开前立即补写
  const onVisibilityChange = (): void => {
    if (document.visibilityState === 'hidden') {
      void flush();
    }
  };
  const onPageHide = (): void => {
    void flush();
  };
  const onBeforeUnload = (): void => {
    void flush();
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityChange);
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('beforeunload', onBeforeUnload);
  }

  function onManualSaved(listener: (record: DraftRecord) => void): () => void {
    savedListeners.add(listener);
    return () => {
      savedListeners.delete(listener);
    };
  }

  function dispose(): void {
    cancelPending();
    unsubscribeStore();
    savedListeners.clear();
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('beforeunload', onBeforeUnload);
    }
  }

  return {
    get currentKey(): string | null {
      return currentKey;
    },
    get suppressAuto(): boolean {
      return suppressAuto;
    },
    get hasAutoDraft(): boolean {
      return hasUnboundAutoDraft;
    },
    merge,
    db,
    store,
    dialog,
    write,
    schedule,
    flush,
    cancelPending,
    saveManual,
    currentIsTemp,
    dropTemp,
    afterFileSave,
    abandonCurrent,
    resetSession,
    settled,
    applyRecord,
    restore,
    remove,
    checkStartupRecovery,
    onManualSaved,
    dispose,
  };
}
