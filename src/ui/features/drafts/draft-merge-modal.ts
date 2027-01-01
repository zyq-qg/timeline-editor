import {
  PICKER_ID_PROJECT,
  PROJECT_FILE_NAME,
  WRITEBACK_TOAST_MS,
  eqProject,
  hasOwn,
  lineDiff,
  mergeProjects,
  normalizeProject,
  setOwn,
  type MergeChoices,
  type MergeResult,
  type MergeSide,
  type Project,
} from '../../../core/index.ts';
import type { DraftDbApi, DraftRecord } from '../../../platform/draft-db.ts';
import {
  ensureDirPermission,
  writeFileAtRelPath,
  type DirectoryHandleLike,
} from '../../../platform/fsio.ts';
import { h } from '../../dom.ts';
import type { AssetRuntimeProvider, DialogApi, ToastApi } from '../../types.ts';

export interface DraftLocalFolderInfo {
  jsonText: string;
  assetBytes: Record<string, Uint8Array>;
  raw?: unknown;
  project: Project;
  warnings?: string[];
  name?: string;
}

export interface DraftWriteResult {
  writtenAssets?: number;
  skipped?: number;
}

/**
 * 草稿模块所需的本地项目文件夹读写桥接接口。
 */
export interface DraftFsioBridge {
  readonly fileName: string;
  readonly handle: DirectoryHandleLike | null;
  readonly baseJson: string;
  readDirectory(handle: DirectoryHandleLike): Promise<DraftLocalFolderInfo>;
  writeProjectToDirectory(
    handle: DirectoryHandleLike,
    project: Project,
    extraBytes?: Record<string, Uint8Array>
  ): Promise<DraftWriteResult>;
  adoptDirectory(handle: DirectoryHandleLike, name?: string, baseJson?: string): void;
  adoptFileName(name: string): void;
  restorePathAssetsFromHandles?(project: Project): Promise<number>;
  setBase(json: string): void;
  downloadBytes(bytes: Uint8Array, name: string, mime?: string): void;
  pickProjectDirectory?(): Promise<DirectoryHandleLike | null>;
}

export interface DraftApplyOptions {
  handle?: DirectoryHandleLike;
  baseJson?: string;
  assetBytes?: Record<string, Uint8Array>;
  restoreAssets?: boolean;
  clean?: boolean;
  savedKind?: 'file' | 'draft' | '';
  savedAt?: string;
}

export interface BackupTarget {
  key?: string;
  at?: string;
  expectedAt?: string;
}

export interface DraftPrepareResult {
  record: DraftRecord;
  mode: 'draft' | 'same' | 'written';
  handle?: DirectoryHandleLike;
  assetBytes?: Record<string, Uint8Array>;
  restoreAssets?: boolean;
  clean?: boolean;
  savedKind?: 'file' | 'draft' | '';
  savedAt?: string;
  backup?: BackupTarget;
  warnings?: string[];
}

export interface DraftMergeModalOptions {
  db: DraftDbApi;
  fsio: DraftFsioBridge;
  dialog: DialogApi;
  toast: ToastApi;
  assets?: AssetRuntimeProvider;
  isDirty?: () => boolean;
  confirmDiscard?: (what: string) => Promise<boolean>;
  onApplyRecord?: (record: DraftRecord, opts?: DraftApplyOptions) => void;
}

export interface DraftMergeController {
  prepare(
    record: DraftRecord,
    overrideHandle?: DirectoryHandleLike | null
  ): Promise<DraftPrepareResult | null>;
  afterWriteback(record: DraftRecord, target?: BackupTarget): void;
  restoreLatestBackup(target?: BackupTarget): Promise<boolean>;
  undoBackup(target?: BackupTarget): Promise<boolean>;
}

type DirectoryPickerFn = (options?: {
  id?: string;
  mode?: 'read' | 'readwrite';
}) => Promise<DirectoryHandleLike>;

function nowIso(): string {
  return new Date().toISOString();
}

function errorName(err: unknown): string {
  if (err && typeof err === 'object' && 'name' in err) {
    const n = (err as { name?: unknown }).name;
    return typeof n === 'string' ? n : '';
  }
  return '';
}

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err ?? '未知错误');
}

function isAbortError(err: unknown): boolean {
  return errorName(err) === 'AbortError';
}

function parseProject(json: string): Project | null {
  if (!json) return null;
  try {
    return normalizeProject(JSON.parse(json)).project;
  } catch {
    return null;
  }
}

type LocalReadOutcome =
  | { ok: true; info: DraftLocalFolderInfo }
  | { ok: false; reason: 'denied' | 'missing' | 'invalid' | 'unreadable'; error?: unknown };

function reasonText(
  reason: 'denied' | 'missing' | 'invalid' | 'unreadable',
  err?: unknown
): string {
  if (reason === 'denied') {
    return '没有读取本地项目文件夹的权限。可能是在授权框里点了拒绝，或浏览器要求重新确认。';
  }
  if (reason === 'missing') {
    return '找不到本地项目文件夹或其中的 timeline.json：它可能已被移动、改名或删除。';
  }
  if (reason === 'invalid') {
    return `本地项目无法解析：${err ? errorMessage(err) : '不是有效的时间轴项目文件夹'}`;
  }
  return `读取本地项目失败：${err ? errorMessage(err) : '未知错误'}`;
}

/**
 * 将已读取的项目素材字节恢复到运行时素材缓存中。
 */
export function restoreEmbeddedAssets(
  assets: AssetRuntimeProvider,
  project: Project,
  assetBytes: Readonly<Record<string, Uint8Array>>
): number {
  let restored = 0;
  for (const id of Object.keys(project.assets)) {
    if (!hasOwn(project.assets, id)) continue;
    const asset = project.assets[id];
    if (!asset || asset.mode !== 'embed') continue;
    const data = hasOwn(assetBytes, id) ? assetBytes[id] : undefined;
    if (data) {
      assets.adopt(id, data, asset.mime);
      restored++;
    }
  }
  return restored;
}

function collectExtraEmbedBytes(
  merged: Project,
  localAssetBytes: Readonly<Record<string, Uint8Array>>,
  runtimeAssets?: AssetRuntimeProvider
): Record<string, Uint8Array> {
  const extraBytes: Record<string, Uint8Array> = {};
  for (const id of Object.keys(merged.assets)) {
    if (!hasOwn(merged.assets, id)) continue;
    const asset = merged.assets[id];
    if (!asset || asset.mode !== 'embed') continue;
    const bytes =
      (hasOwn(localAssetBytes, id) ? localAssetBytes[id] : undefined) ??
      runtimeAssets?.bytesOf(id) ??
      null;
    if (bytes) {
      setOwn(extraBytes, id, bytes);
    }
  }
  return extraBytes;
}

function renderValueNode(value: unknown): HTMLElement {
  if (value === undefined || value === null) {
    return h('span', { class: 'merge-empty' }, '（无）');
  }
  if (typeof value === 'string') {
    if (!value) return h('span', { class: 'merge-empty' }, '（空）');
    return h('pre', { class: 'merge-value' }, value);
  }
  if (typeof value === 'boolean') {
    return h('span', { class: 'merge-value' }, value ? '是' : '否');
  }
  return h('pre', { class: 'merge-value' }, JSON.stringify(value, null, 2));
}

function renderDiffColumns(localText: string, draftText: string): [HTMLElement, HTMLElement] {
  const diff = lineDiff(localText, draftText);
  const build = (side: MergeSide): HTMLElement => {
    const lines: HTMLElement[] = [];
    for (const item of diff) {
      if (side === 'local' && item.type === 'add') continue;
      if (side === 'draft' && item.type === 'del') continue;
      const cls =
        item.type === 'del'
          ? 'merge-diff-line is-del'
          : item.type === 'add'
            ? 'merge-diff-line is-add'
            : 'merge-diff-line';
      lines.push(h('div', { class: cls }, item.text === '' ? ' ' : item.text));
    }
    return h('div', { class: 'merge-diff' }, lines);
  };
  return [build('local'), build('draft')];
}

function createChoiceCard(
  name: string,
  value: MergeSide,
  labelText: string,
  body: HTMLElement,
  onSelect: () => void
): { card: HTMLLabelElement; radio: HTMLInputElement } {
  const radio = h('input', {
    type: 'radio',
    name,
    value,
    checked: false,
    onchange: () => {
      if (radio.checked) onSelect();
    },
  });
  const card = h(
    'label',
    {
      class: 'merge-side',
      'data-side': value,
    },
    [h('div', { class: 'merge-side-head' }, [radio, h('span', null, labelText)]), body]
  );
  return { card, radio };
}

type MergeDialogOutcome =
  | { action: 'merge'; choices: MergeChoices }
  | { action: 'overwrite'; choices: MergeChoices }
  | null;

export function createDraftMergeModal(opts: DraftMergeModalOptions): DraftMergeController {
  const { db, fsio, dialog, toast, assets: runtimeAssets, isDirty, confirmDiscard, onApplyRecord } =
    opts;
  let lastSkipped = 0;
  let lastWarnings: string[] = [];

  async function readLocal(handle: DirectoryHandleLike): Promise<LocalReadOutcome> {
    const ok = await ensureDirPermission(handle, 'read');
    if (!ok) return { ok: false, reason: 'denied' };
    try {
      const info = await fsio.readDirectory(handle);
      return { ok: true, info };
    } catch (err) {
      const name = errorName(err);
      let reason: 'missing' | 'invalid' | 'unreadable' =
        name === 'NotFoundError' ? 'missing' : 'invalid';
      if (name === 'NotReadableError' || name === 'SecurityError') {
        reason = 'unreadable';
      }
      return { ok: false, reason, error: err };
    }
  }

  async function chooseLocalDirectory(): Promise<DirectoryHandleLike | null> {
    if (fsio.pickProjectDirectory) {
      return await fsio.pickProjectDirectory();
    }
    const picker = (globalThis as { showDirectoryPicker?: DirectoryPickerFn }).showDirectoryPicker;
    if (typeof picker !== 'function') {
      throw new Error('当前浏览器不支持目录句柄，无法重新选择本地项目文件夹');
    }
    return await picker({
      id: PICKER_ID_PROJECT,
      mode: 'readwrite',
    });
  }

  function askUnavailable(
    record: DraftRecord,
    reason: 'denied' | 'missing' | 'invalid' | 'unreadable',
    err?: unknown
  ): Promise<'cancel' | 'draft' | 'reselect'> {
    return dialog.open<'cancel' | 'draft' | 'reselect'>({
      title: '无法读取本地项目',
      content: [
        h(
          'p',
          { class: 'dialog-text' },
          `草稿「${record.title || '未命名项目'}」记录了本地项目位置` +
            `${record.fileName ? `（${record.fileName}）` : ''}，但${reasonText(reason, err)}`
        ),
        h(
          'p',
          { class: 'dialog-hint' },
          '可以重新选择本地项目文件夹再比较；也可以只恢复草稿内容（不改本地文件夹，缺失的素材需要重新关联）。'
        ),
      ],
      actions: [
        { label: '取消', value: 'cancel' },
        { label: '仅恢复草稿', value: 'draft' },
        { label: '重新选择项目文件夹', value: 'reselect', primary: true },
      ],
      dismissValue: 'cancel',
    });
  }

  async function openMergeDialog(
    record: DraftRecord,
    info: DraftLocalFolderInfo,
    draftProject: Project,
    baseProject: Project | null,
    initial: MergeResult
  ): Promise<MergeDialogOutcome> {
    const conflicts = initial.conflicts;
    const changes = initial.changes;
    const choices: MergeChoices = {};
    const radioPrefix = `merge-choice-${Date.now()}`;
    const hint = h('p', { class: 'merge-warning', role: 'status' }, '');

    const conflictCards = new Map<
      string,
      { localRadio: HTMLInputElement; draftRadio: HTMLInputElement }
    >();

    let mergeBtn: HTMLButtonElement | null = null;

    const unresolvedCount = (): number => {
      let count = 0;
      for (const c of conflicts) {
        if (!hasOwn(choices, c.id)) count++;
      }
      return count;
    };

    const refreshButtons = (): void => {
      if (!mergeBtn) return;
      const n = unresolvedCount();
      mergeBtn.textContent = n > 0 ? `合并（还有 ${n} 项待选择）` : '合并并写回本地';
      mergeBtn.classList.toggle('is-waiting', n > 0);
    };

    const setAll = (side: MergeSide): void => {
      for (const c of conflicts) {
        setOwn(choices, c.id, side);
        const entry = conflictCards.get(c.id);
        if (entry) {
          entry.localRadio.checked = side === 'local';
          entry.draftRadio.checked = side === 'draft';
        }
      }
      refreshButtons();
    };

    const content = h('div', { class: 'merge-wrap' }, [
      h(
        'p',
        { class: 'dialog-text merge-lead' },
        '本地项目与草稿不一致。请选择怎样处理：合并会自动采用只有一边改过的内容，冲突逐项由你决定；也可以直接用草稿完全覆盖本地。'
      ),
      h('div', { class: 'merge-meta' }, [
        h('span', null, `本地项目：${info.name || '本地项目'}`),
        h('span', null, `草稿：${record.title || draftProject.meta.title || '未命名项目'}`),
        h('span', null, `冲突 ${conflicts.length} 项 · 自动合并 ${changes.length} 处`),
      ]),
    ]);

    if (initial.warnings.length > 0) {
      content.appendChild(
        h(
          'div',
          { class: 'merge-warning is-visible', role: 'status', 'data-role': 'merge-warnings' },
          initial.warnings.join('；')
        )
      );
    }

    if (conflicts.length > 0) {
      content.appendChild(h('div', { class: 'merge-section-title' }, '需要你决定的冲突'));
      content.appendChild(
        h('div', { class: 'merge-bulk' }, [
          h('span', { class: 'merge-bulk-label' }, '批量选择：'),
          h(
            'button',
            {
              class: 'btn btn-small',
              type: 'button',
              'data-action': 'all-local',
              onclick: () => setAll('local'),
            },
            '全部用本地'
          ),
          h(
            'button',
            {
              class: 'btn btn-small',
              type: 'button',
              'data-action': 'all-draft',
              onclick: () => setAll('draft'),
            },
            '全部用草稿'
          ),
        ])
      );

      for (const c of conflicts) {
        const name = `${radioPrefix}-${c.id}`;
        const onPick = (side: MergeSide): void => {
          setOwn(choices, c.id, side);
          hint.classList.remove('is-visible');
          refreshButtons();
        };

        let localBody: HTMLElement;
        let draftBody: HTMLElement;
        let baseHint: HTMLElement | null = null;

        if (c.kind === 'field') {
          if (typeof c.local === 'string' && typeof c.draft === 'string') {
            [localBody, draftBody] = renderDiffColumns(c.local, c.draft);
          } else {
            localBody = renderValueNode(c.local);
            draftBody = renderValueNode(c.draft);
          }
          if (baseProject && c.base !== undefined && c.base !== '') {
            baseHint = h('div', { class: 'merge-base' }, [
              h('span', { class: 'merge-base-label' }, '共同起点：'),
              typeof c.base === 'string' ? c.base : JSON.stringify(c.base),
            ]);
          }
        } else if (c.kind === 'delete') {
          localBody = h(
            'div',
            { class: 'merge-value' },
            c.localExists ? `保留「${c.localName}」（有修改）` : '已删除'
          );
          draftBody = h(
            'div',
            { class: 'merge-value' },
            c.draftExists ? `保留「${c.draftName}」（有修改）` : '已删除'
          );
        } else if (c.kind === 'placement') {
          localBody = h('div', { class: 'merge-value' }, `移动到「${c.localName}」`);
          draftBody = h('div', { class: 'merge-value' }, `移动到「${c.draftName}」`);
        } else {
          localBody = h('div', { class: 'merge-value' }, c.localNames.join(' → ') || '（空）');
          draftBody = h('div', { class: 'merge-value' }, c.draftNames.join(' → ') || '（空）');
        }

        const localCard = createChoiceCard(name, 'local', '保留本地', localBody, () =>
          onPick('local')
        );
        const draftCard = createChoiceCard(name, 'draft', '保留草稿', draftBody, () =>
          onPick('draft')
        );
        conflictCards.set(c.id, {
          localRadio: localCard.radio,
          draftRadio: draftCard.radio,
        });

        const item = h('div', { class: 'merge-conflict', 'data-conflict-id': c.id }, [
          h('div', { class: 'merge-conflict-head' }, [
            h('span', { class: 'merge-conflict-label' }, c.label),
          ]),
          baseHint,
          h('div', { class: 'merge-sides' }, [localCard.card, draftCard.card]),
        ]);
        content.appendChild(item);
      }
    }

    if (changes.length > 0) {
      content.appendChild(
        h('div', { class: 'merge-section-title' }, `自动合并的改动（${changes.length} 处）`)
      );
      const list = h('ul', { class: 'merge-changes' });
      for (const ch of changes.slice(0, 60)) {
        const tag =
          ch.source === 'local' ? '本地' : ch.source === 'draft' ? '草稿' : '双方一致';
        list.appendChild(
          h('li', { class: 'merge-change-item' }, [
            h('span', { class: `merge-badge is-${ch.source}` }, tag),
            h('span', null, ch.label),
          ])
        );
      }
      if (changes.length > 60) {
        list.appendChild(
          h('li', { class: 'merge-change-item merge-more' }, `……其余 ${changes.length - 60} 处`)
        );
      }
      content.appendChild(list);
    }

    content.appendChild(hint);

    const action = await dialog.open<'cancel' | 'merge' | 'overwrite'>({
      title: '本地项目与草稿不一致',
      wide: true,
      className: 'dialog-merge',
      content,
      actions: [
        { label: '取消', value: 'cancel' },
        { label: '用草稿覆盖本地', value: 'overwrite', danger: true },
        { label: '合并并写回本地', value: 'merge', primary: true },
      ],
      dismissValue: 'cancel',
      onOpen: (box) => {
        mergeBtn = box.querySelector<HTMLButtonElement>('.btn-primary');
        refreshButtons();
      },
      onAction: (val) => {
        if (val === 'merge' && unresolvedCount() > 0) {
          hint.textContent = `还有 ${unresolvedCount()} 项冲突没有选择，请先逐项决定或点击上方批量按钮。`;
          hint.classList.add('is-visible');
          return false;
        }
        return true;
      },
    });

    if (action === 'merge') return { action: 'merge', choices };
    if (action === 'overwrite') return { action: 'overwrite', choices };
    return null;
  }

  async function prepare(
    record: DraftRecord,
    overrideHandle?: DirectoryHandleLike | null
  ): Promise<DraftPrepareResult | null> {
    const draftProject = parseProject(record.json);
    if (!draftProject) {
      return { record, mode: 'draft' };
    }
    const handle = overrideHandle ?? record.fileHandle;
    if (!handle) {
      return { record, mode: 'draft' };
    }

    const res = await readLocal(handle);
    if (!res.ok) {
      const choice = await askUnavailable(record, res.reason, res.error);
      if (choice === 'draft') {
        return { record, mode: 'draft' };
      }
      if (choice === 'reselect') {
        try {
          const nextHandle = await chooseLocalDirectory();
          if (!nextHandle) return null;
          return await prepare(record, nextHandle);
        } catch (err) {
          if (!isAbortError(err)) {
            toast.show(`选择本地项目文件夹失败：${errorMessage(err)}`, { kind: 'warn' });
          }
          return null;
        }
      }
      return null;
    }

    const info = res.info;
    const localProject = info.project;
    const baseProject = parseProject(record.baseJson);

    if (eqProject(localProject, draftProject)) {
      const now = nowIso();
      const same: DraftRecord = {
        ...record,
        fileHandle: handle,
        fileName: info.name || handle.name || record.fileName,
        baseJson: JSON.stringify(localProject),
        baseAt: now,
        json: JSON.stringify(localProject, null, 2),
        title: localProject.meta.title || record.title,
        dirty: false,
        manual: record.manual,
        savedKind: record.manual ? 'file' : '',
        savedAt: record.manual ? record.savedAt || now : '',
      };
      await db.put(same);
      return {
        record: same,
        mode: 'same',
        handle,
        assetBytes: info.assetBytes,
        restoreAssets: true,
        clean: true,
        savedKind: 'file',
        savedAt: same.savedAt,
      };
    }

    const initial = mergeProjects(baseProject, localProject, draftProject, {});
    const outcome = await openMergeDialog(record, info, draftProject, baseProject, initial);
    if (!outcome) return null;

    const mergedResult =
      outcome.action === 'overwrite'
        ? { project: structuredClone(draftProject), warnings: [] as string[] }
        : mergeProjects(baseProject, localProject, draftProject, outcome.choices);
    const merged: Project = mergedResult.project;
    const finalWarnings = mergedResult.warnings;

    const extraBytes = collectExtraEmbedBytes(merged, info.assetBytes, runtimeAssets);
    const at = nowIso();
    const prev: DraftRecord = { ...record };
    const resolvedFileName = info.name || handle.name || record.fileName;
    const slotKey = record.key && record.key.trim() ? record.key.trim() : 'latest';

    const backupOk = await db.putBackup({
      at,
      fileName: resolvedFileName,
      handle,
      json: info.jsonText,
      previousRecord: prev,
      previousKey: slotKey,
    });
    if (!backupOk) {
      await dialog.alert({
        title: '备份失败，已中止写回',
        message:
          '无法保存写回前备份，已中止写回以保护本地项目文件夹未被覆盖。请检查磁盘或浏览器存储空间后重试。',
      });
      return null;
    }

    let writeRes: DraftWriteResult;
    try {
      writeRes = await fsio.writeProjectToDirectory(handle, merged, extraBytes);
    } catch (err) {
      toast.show(`写回本地失败：${errorMessage(err)}；本地项目未被修改`, { kind: 'warn' });
      return null;
    }

    lastSkipped = writeRes.skipped ?? 0;
    lastWarnings = finalWarnings;

    const updated: DraftRecord = {
      ...record,
      title: merged.meta.title || record.title,
      fileName: resolvedFileName,
      json: JSON.stringify(merged, null, 2),
      baseJson: JSON.stringify(merged),
      baseAt: at,
      updatedAt: at,
      savedAt: at,
      savedKind: 'file',
      manual: true,
      dirty: false,
      fileHandle: handle,
    };
    await db.put(updated);

    return {
      record: updated,
      mode: 'written',
      handle,
      assetBytes: extraBytes,
      restoreAssets: true,
      clean: true,
      savedKind: 'file',
      savedAt: at,
      backup: { key: slotKey, at },
      warnings: finalWarnings,
    };
  }

  function afterWriteback(record: DraftRecord, target?: BackupTarget): void {
    const name = record.fileName || '本地项目';
    let msg = `已恢复草稿并写回本地「${name}」`;
    if (lastSkipped > 0) {
      msg += `；有 ${lastSkipped} 个嵌入素材在本地项目中没有内容，未能写入`;
    }
    if (lastWarnings.length > 0) {
      msg += `；${lastWarnings.join('；')}`;
    }
    const backupTarget: BackupTarget = target ?? {
      key: record.key && record.key.trim() ? record.key.trim() : undefined,
      expectedAt: record.baseAt || undefined,
    };
    const resolvedTarget: BackupTarget = {
      key: backupTarget.key,
      expectedAt: backupTarget.expectedAt ?? backupTarget.at,
    };
    toast.show(msg, {
      kind: lastSkipped > 0 || lastWarnings.length > 0 ? 'warn' : 'info',
      duration: WRITEBACK_TOAST_MS,
      action: {
        label: '撤销写回',
        onClick: () => {
          void restoreLatestBackup(resolvedTarget);
        },
      },
    });
  }

  async function restoreLatestBackup(target?: BackupTarget): Promise<boolean> {
    try {
      const backup = await db.getBackup(target?.key);
      if (!backup) {
        toast.show('没有可恢复的写回备份');
        return false;
      }
      const expectedAt = target?.expectedAt ?? target?.at;
      if (expectedAt && backup.at !== expectedAt) {
        toast.show('该写回备份已失效，未能恢复', { kind: 'warn' });
        return false;
      }
      if (isDirty?.()) {
        const ok = confirmDiscard
          ? await confirmDiscard('恢复写回前备份')
          : await dialog.confirm({
              title: '放弃未保存的修改？',
              message: '当前项目有尚未保存的修改，恢复写回前备份将覆盖编辑区内容。确定继续吗？',
              okLabel: '放弃修改',
              cancelLabel: '返回',
              danger: true,
            });
        if (!ok) return false;
      }

      let wrote = false;
      const handle = backup.handle;
      if (handle && typeof handle.getFileHandle === 'function') {
        const permitted = await ensureDirPermission(handle, 'readwrite');
        if (permitted) {
          try {
            const bytes = new TextEncoder().encode(backup.json);
            await writeFileAtRelPath(handle, PROJECT_FILE_NAME, bytes);
            wrote = true;
          } catch {
            wrote = false;
          }
        }
      }

      if (!wrote) {
        const bytes = new TextEncoder().encode(backup.json);
        fsio.downloadBytes(bytes, PROJECT_FILE_NAME, 'application/json;charset=utf-8');
        toast.show('原本地项目文件夹已无法访问，已下载写回前 timeline.json 备份；草稿记录未改动', {
          kind: 'warn',
        });
        return false;
      }

      const prev = backup.previousRecord;
      if (prev) {
        await db.put(prev);
      }
      await db.clearBackup(backup.key);
      if (prev && onApplyRecord) {
        onApplyRecord(prev, {
          handle: backup.handle ?? undefined,
          baseJson: backup.json || prev.baseJson || prev.json,
        });
      }
      toast.show('已恢复写回前的本地 timeline.json 与草稿记录');
      return true;
    } catch (err) {
      toast.show(`恢复写回前备份失败：${errorMessage(err)}`, { kind: 'warn' });
      return false;
    }
  }

  return {
    prepare,
    afterWriteback,
    restoreLatestBackup,
    undoBackup: restoreLatestBackup,
  };
}
