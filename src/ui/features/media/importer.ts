import {
  MAX_EMBED_BYTES,
  formatSize,
  hasOwn,
  mediaKindOfFile,
  uid,
  type AssetMode,
  type AssetStoragePolicy,
  type TimelineStore,
} from '../../../core/index.ts';
import { saveAssetHandle } from '../../../platform/asset-handle-db.ts';
import { readLocalFile, type LocalFileData, type ProjectFsio } from '../../../platform/fsio.ts';
import { h } from '../../dom.ts';
import type { AssetRuntimeProvider, DialogApi, ToastApi } from '../../types.ts';

export type MediaAcceptKind = 'image' | 'av' | 'all';

export interface MediaImporterOptions {
  store: TimelineStore;
  assets: AssetRuntimeProvider;
  fsio: ProjectFsio;
  dialog: DialogApi;
  toast: ToastApi;
  getStoragePolicy?: () => { policy: AssetStoragePolicy; thresholdMb: number };
  onRememberPolicy?: (policy: AssetStoragePolicy) => Promise<boolean> | void;
  onUploadRemoteAsset?: (
    id: string,
    bytes: Uint8Array,
    name: string,
    mime: string
  ) => Promise<void>;
  onRefresh?: () => void;
}

export interface MediaAttachResult {
  added: number;
  copied: number;
  linked: number;
  oversized: number;
}

export type SaveAsEmbedDecision =
  | { mode: 'embed'; assetIds: string[] }
  | { mode: 'keep' }
  | null;

export interface MediaImporter {
  askMode(files: readonly File[]): Promise<{ mode: AssetMode; remember: boolean } | null>;
  requestImportMedia(nodeId: string, acceptKind?: MediaAcceptKind): Promise<void>;
  importMediaFiles(
    nodeId: string,
    files: readonly File[],
    handles?: ReadonlyArray<FileSystemFileHandle | null>
  ): Promise<string | void>;
  handleDrop(ev: DragEvent, targetNodeId?: string | null): Promise<void>;
  relinkFlow(targetAssetId?: string): Promise<void>;
  embedPathAssetsFlow(assetIds: readonly string[]): void;
  askEmbedBeforeSaveAs(): Promise<SaveAsEmbedDecision>;
  destroy(): void;
}

interface PickedFileWithHandle {
  file: File;
  handle: FileSystemFileHandle | null;
}

function isMediaFile(file: { name?: string; type?: string }): boolean {
  return mediaKindOfFile(file) !== 'other';
}

function resolveAcceptString(acceptKind?: MediaAcceptKind): string {
  if (acceptKind === 'image') return 'image/*';
  if (acceptKind === 'av') return 'video/*,audio/*';
  return 'image/*,video/*,audio/*';
}

function resolvePickerAccept(acceptKind?: MediaAcceptKind): Record<string, string[]> {
  if (acceptKind === 'image') {
    return {
      'image/*': ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.bmp', '.avif'],
    };
  }
  if (acceptKind === 'av') {
    return {
      'video/*': ['.mp4', '.webm', '.mov', '.mkv', '.ogv'],
      'audio/*': ['.mp3', '.wav', '.ogg', '.m4a', '.flac', '.aac'],
    };
  }
  return {
    'image/*': ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.bmp', '.avif'],
    'video/*': ['.mp4', '.webm', '.mov', '.mkv', '.ogv'],
    'audio/*': ['.mp3', '.wav', '.ogg', '.m4a', '.flac', '.aac'],
  };
}

function isExternalFileDrag(ev: DragEvent): boolean {
  const dt = ev.dataTransfer;
  if (!dt) return false;
  return Array.from(dt.types || []).includes('Files');
}

async function pickLocalFilesWithHandles(opts: {
  accept?: string;
  acceptKind?: MediaAcceptKind;
  anyType?: boolean;
}): Promise<PickedFileWithHandle[]> {
  const win = globalThis as unknown as {
    showOpenFilePicker?: (options?: {
      multiple?: boolean;
      types?: Array<{ description: string; accept: Record<string, string[]> }>;
    }) => Promise<FileSystemFileHandle[]>;
  };

  if (typeof win.showOpenFilePicker === 'function') {
    try {
      const pickerOpts = opts.anyType
        ? { multiple: true }
        : {
            multiple: true,
            types: [
              {
                description: '媒体文件',
                accept: resolvePickerAccept(opts.acceptKind),
              },
            ],
          };
      const handles = await win.showOpenFilePicker(pickerOpts);
      const out: PickedFileWithHandle[] = [];
      for (const fh of handles) {
        const file = await fh.getFile();
        out.push({ file, handle: fh });
      }
      return out;
    } catch (err) {
      if (err && typeof err === 'object' && 'name' in err && (err as { name: string }).name === 'AbortError') {
        return [];
      }
      // 某些受限环境或 Mock 下回退到 <input type="file">
    }
  }

  return await new Promise<PickedFileWithHandle[]>((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = opts.anyType ? '' : (opts.accept || 'image/*,video/*,audio/*');
    input.style.display = 'none';
    document.body.appendChild(input);

    let finished = false;
    const finish = (files: File[]) => {
      if (finished) return;
      finished = true;
      window.removeEventListener('focus', onFocus);
      if (input.parentNode) input.parentNode.removeChild(input);
      resolve(files.map((file) => ({ file, handle: null })));
    };

    const onFocus = () => {
      setTimeout(() => {
        finish([]);
      }, 300);
    };

    input.addEventListener('cancel', () => finish([]));
    input.addEventListener('change', () => finish(Array.from(input.files || [])));
    window.addEventListener('focus', onFocus);
    input.click();
  });
}

function formatImportMessage(result: MediaAttachResult): string {
  if (!result.added) return '';
  let message: string;
  if (result.copied > 0 && result.linked > 0) {
    message = `已导入 ${result.added} 个媒体文件（${result.copied} 个已复制到项目 assets/，${result.linked} 个仅引用原文件）`;
  } else if (result.linked > 0) {
    message = `已引用 ${result.linked} 个外部媒体文件`;
  } else {
    message = `已复制 ${result.added} 个媒体文件到项目 assets/`;
  }
  if (result.oversized > 0) {
    message += `；其中 ${result.oversized} 个超过 ${formatSize(MAX_EMBED_BYTES)}，建议改为引用模式`;
  }
  return message;
}

/**
 * 媒体导入器（支持四档存储策略）：
 * - threshold（默认 50MB）：低于阈值自动复制到项目 assets/，高于等于阈值自动仅引用外部原文件；
 * - ask：弹窗询问并支持「记住我的选择」；
 * - copy：始终复制到项目 assets/；
 * - link：始终仅引用外部原文件（并持久化 FileSystemFileHandle，重开不丢图）。
 */
export function createMediaImporter(opts: MediaImporterOptions): MediaImporter {
  const {
    store,
    assets,
    fsio,
    dialog,
    toast,
    getStoragePolicy,
    onRememberPolicy,
    onUploadRemoteAsset,
    onRefresh,
  } = opts;

  function askMode(
    files: readonly File[]
  ): Promise<{ mode: AssetMode; remember: boolean } | null> {
    if (files.length === 0) return Promise.resolve(null);
    const total = files.reduce((sum, f) => sum + (f.size || 0), 0);
    let picked: AssetMode | null = null;
    let remember = false;
    let confirmButton: HTMLButtonElement | null = null;
    const choiceButtons: HTMLButtonElement[] = [];

    const makeChoice = (mode: AssetMode): HTMLButtonElement => {
      const btn = h(
        'button',
        {
          class: 'choice',
          type: 'button',
          role: 'radio',
          'aria-checked': 'false',
          'data-mode': mode,
          'data-autofocus': mode === 'embed' ? '' : undefined,
          onclick: () => {
            picked = mode;
            for (const el of choiceButtons) {
              const active = el === btn;
              el.classList.toggle('is-picked', active);
              el.setAttribute('aria-checked', active ? 'true' : 'false');
            }
            if (confirmButton) confirmButton.disabled = false;
          },
        },
        [
          h(
            'span',
            { class: 'choice-title' },
            mode === 'embed' ? '复制到项目 assets/ 文件夹' : '仅引用外部原文件'
          ),
          h(
            'span',
            { class: 'choice-desc' },
            mode === 'embed'
              ? '在项目文件夹的 assets/ 内保存一份副本，移动项目或换电脑都不会丢图。'
              : '不复制大文件，省磁盘空间并保留文件引用；原文件移动或删除后需重新关联。'
          ),
        ]
      );
      choiceButtons.push(btn);
      return btn;
    };

    const rememberCheck = h('input', {
      type: 'checkbox',
      'data-role': 'remember-asset-mode',
      onchange: (ev: Event) => {
        remember = (ev.target as HTMLInputElement).checked;
      },
    }) as HTMLInputElement;

    const title =
      files.length > 1
        ? `导入 ${files.length} 个文件`
        : `导入「${files[0]!.name}」`;

    return dialog
      .open<'go' | null>({
        title,
        content: [
          h(
            'p',
            { class: 'dialog-text' },
            `${files.length > 1 ? '共 ' : '大小 '}${formatSize(total)}。选择这些素材的保存方式：`
          ),
          h(
            'div',
            { class: 'choice-list', role: 'radiogroup', 'aria-label': '保存方式' },
            [makeChoice('embed'), makeChoice('path')]
          ),
          h(
            'label',
            { class: 'check dialog-remember-check' },
            [
              rememberCheck,
              h('span', null, '记住我的选择，下次不再询问（可在设置 → 通用中随时修改）'),
            ]
          ),
        ],
        actions: [
          { label: '取消', value: null },
          { label: '导入', value: 'go', primary: true },
        ],
        dismissValue: null,
        onOpen: (box) => {
          confirmButton = box.querySelector<HTMLButtonElement>('.btn-primary');
          if (confirmButton) confirmButton.disabled = true;
        },
        onAction: (val) => {
          if (val === 'go' && !picked) return false;
          return true;
        },
      })
      .then((res) => (res === 'go' && picked ? { mode: picked, remember } : null));
  }

  async function resolveModesForFiles(files: readonly File[]): Promise<AssetMode[] | null> {
    const cfg = getStoragePolicy?.() ?? { policy: 'threshold' as AssetStoragePolicy, thresholdMb: 50 };
    if (cfg.policy === 'copy') {
      return files.map(() => 'embed');
    }
    if (cfg.policy === 'link') {
      return files.map(() => 'path');
    }
    if (cfg.policy === 'threshold') {
      const limitBytes = Math.max(1, cfg.thresholdMb) * 1024 * 1024;
      return files.map((file) => ((file.size || 0) < limitBytes ? 'embed' : 'path'));
    }

    const answer = await askMode(files);
    if (!answer) return null;
    if (answer.remember) {
      await onRememberPolicy?.(answer.mode === 'embed' ? 'copy' : 'link');
    }
    return files.map(() => answer.mode);
  }

  async function attachLoaded(
    nodeId: string,
    items: ReadonlyArray<{ data: LocalFileData; mode: AssetMode; handle: FileSystemFileHandle | null }>
  ): Promise<MediaAttachResult> {
    if (!store.findNode(nodeId)) {
      return { added: 0, copied: 0, linked: 0, oversized: 0 };
    }
    let added = 0;
    let copied = 0;
    let linked = 0;
    let oversized = 0;
    let uploadFailed = 0;
    let downgraded = 0;

    for (const item of items) {
      const id = uid('as');
      let effectiveMode: AssetMode = item.mode;
      if (effectiveMode === 'path' && !item.handle && !onUploadRemoteAsset) {
        effectiveMode = 'embed';
        downgraded++;
      }
      if (onUploadRemoteAsset) {
        try {
          await onUploadRemoteAsset(id, item.data.bytes, item.data.name, item.data.type);
        } catch {
          uploadFailed++;
          continue;
        }
      }
      assets.adopt(id, item.data.bytes, item.data.type);
      if (effectiveMode === 'path' && item.handle) {
        await saveAssetHandle(id, item.handle);
      }
      const result = store.addAsset(
        {
          id,
          name: item.data.name,
          mime: item.data.type,
          mode: effectiveMode,
          path: item.data.path,
          size: item.data.size,
        },
        nodeId
      );
      if (effectiveMode === 'embed') {
        copied++;
        if (result.overSize) oversized++;
      } else {
        linked++;
      }
      added++;
    }
    if (downgraded > 0) {
      toast.show(`有 ${downgraded} 个文件无法保存引用句柄，已自动改为内嵌`, { kind: 'warn' });
    }
    if (uploadFailed > 0) {
      toast.show(`有 ${uploadFailed} 个素材上传失败，未添加到节点`, { kind: 'error' });
    }
    return { added, copied, linked, oversized };
  }

  function reportAttach(result: MediaAttachResult): string {
    const message = formatImportMessage(result);
    if (!message) return '';
    toast.show(message, result.oversized > 0 ? { kind: 'warn' } : undefined);
    return message;
  }

  async function importWithHandles(
    nodeId: string,
    picked: readonly PickedFileWithHandle[]
  ): Promise<string | void> {
    const media = picked.filter((entry) => isMediaFile(entry.file));
    if (media.length === 0 || !store.findNode(nodeId)) return '';

    const modes = await resolveModesForFiles(media.map((m) => m.file));
    if (!modes) return '';

    const prepared: Array<{
      data: LocalFileData;
      mode: AssetMode;
      handle: FileSystemFileHandle | null;
    }> = [];

    for (let i = 0; i < media.length; i++) {
      const entry = media[i]!;
      const mode = modes[i] ?? 'embed';
      try {
        const data = await readLocalFile(entry.file);
        prepared.push({ data, mode, handle: entry.handle });
      } catch {
        /* 跳过单文件读取失败 */
      }
    }

    if (prepared.length === 0) {
      toast.show('没有文件读取成功', { kind: 'error' });
      return '没有文件读取成功';
    }
    return reportAttach(await attachLoaded(nodeId, prepared));
  }

  async function requestImportMedia(nodeId: string, acceptKind?: MediaAcceptKind): Promise<void> {
    if (!store.findNode(nodeId)) return;
    const picked = await pickLocalFilesWithHandles({
      accept: resolveAcceptString(acceptKind),
      acceptKind,
    });
    if (picked.length === 0) return;
    await importWithHandles(nodeId, picked);
  }

  async function importMediaFiles(
    nodeId: string,
    files: readonly File[],
    handles?: ReadonlyArray<FileSystemFileHandle | null>
  ): Promise<string | void> {
    if (!store.findNode(nodeId)) return '';
    const picked = files.map((file, idx) => ({
      file,
      handle: handles?.[idx] ?? null,
    }));
    return await importWithHandles(nodeId, picked);
  }

  /** 处理外部文件拖放：媒体挂载到目标节点或当前选中节点 */
  async function handleDrop(ev: DragEvent, targetNodeId?: string | null): Promise<void> {
    const files = Array.from(ev.dataTransfer?.files || []);
    if (files.length === 0) return;

    const media = files.filter(isMediaFile);
    if (media.length === 0) {
      toast.show('只支持拖入图片、视频、音频文件；打开项目请使用「文件 → 打开项目」', { kind: 'warn' });
      return;
    }

    const nodeId = targetNodeId || store.selection.nodeId;
    if (!nodeId || !store.findNode(nodeId)) {
      toast.show('请先把文件拖到某个节点上，或先选中一个节点', { kind: 'warn' });
      return;
    }
    store.select(nodeId);
    await importWithHandles(
      nodeId,
      media.map((file) => ({ file, handle: null }))
    );
  }

  /** 重新关联缺失素材（按完整路径或文件名匹配，并持久保存句柄） */
  async function relinkFlow(targetAssetId?: string): Promise<void> {
    const pending = assets.missingIds(store.project);
    if (pending.length === 0) {
      toast.show('没有需要关联的素材');
      return;
    }
    if (targetAssetId && assets.has(targetAssetId)) {
      toast.show('该素材已关联');
      return;
    }
    const picked = await pickLocalFilesWithHandles({ anyType: true });
    if (picked.length === 0) return;
    const result = await fsio.relink(picked.map((p) => p.file));

    // 为匹配上的外部引用素材同步更新文件句柄缓存
    for (const id of Object.keys(store.project.assets)) {
      if (!hasOwn(store.project.assets, id)) continue;
      const asset = store.project.assets[id];
      if (!asset || asset.mode !== 'path' || !assets.has(id)) continue;
      const hit = picked.find(
        (p) => p.handle && p.file.name.toLowerCase() === asset.name.toLowerCase()
      );
      if (hit?.handle) {
        await saveAssetHandle(id, hit.handle);
      }
    }

    if (result.matched > 0) {
      toast.show(
        `已关联 ${result.matched} 个素材${result.stillMissing ? `，还有 ${result.stillMissing} 个没找到` : ''}`
      );
      onRefresh?.();
    } else {
      toast.show('没有匹配上任何缺失的素材（按文件名或原路径匹配）', { kind: 'warn' });
    }
  }

  /** 将已加载字节的「只存路径」素材转为复制到项目 assets/ */
  function embedPathAssetsFlow(assetIds: readonly string[]): void {
    const valid = assetIds.filter((id) => {
      if (!hasOwn(store.project.assets, id)) return false;
      const asset = store.project.assets[id];
      return Boolean(asset && asset.mode === 'path' && assets.has(id));
    });
    if (valid.length === 0) {
      toast.show('没有可复制的素材（请先重新关联缺失素材）', { kind: 'warn' });
      return;
    }
    const count = store.embedPathAssets(valid);
    if (count > 0) {
      toast.show(`已把 ${count} 个素材改为复制到项目 assets/`);
    }
  }

  /** 另存为前询问是否将当前会话已加载字节的外部引用素材一并复制进新项目 assets/ */
  async function askEmbedBeforeSaveAs(): Promise<SaveAsEmbedDecision> {
    const linkedPath = Object.keys(store.project.assets).filter((id) => {
      if (!hasOwn(store.project.assets, id)) return false;
      const asset = store.project.assets[id];
      return Boolean(asset && asset.mode === 'path' && assets.has(id));
    });
    if (linkedPath.length === 0) return { mode: 'keep' };

    const choice = await dialog.open<'embed' | 'keep' | null>({
      title: '另存为',
      content: h(
        'p',
        { class: 'dialog-text' },
        `有 ${linkedPath.length} 个素材当前是外部引用模式。要把它们一并复制到新项目文件夹的 assets/ 里吗？`
      ),
      actions: [
        { label: '取消', value: null },
        { label: '保持外部引用', value: 'keep' },
        { label: '复制到 assets/', value: 'embed', primary: true },
      ],
      dismissValue: null,
    });

    if (choice === 'embed') return { mode: 'embed', assetIds: linkedPath };
    if (choice === 'keep') return { mode: 'keep' };
    return null;
  }

  function hasBlockingOverlay(): boolean {
    return (
      document.body.classList.contains('has-modal') ||
      document.body.classList.contains('help-open') ||
      Boolean(document.querySelector('.search-overlay, .player-overlay, .lightbox'))
    );
  }

  function onWindowDragOver(ev: DragEvent): void {
    if (hasBlockingOverlay()) return;
    if (!isExternalFileDrag(ev)) return;
    ev.preventDefault();
    if (ev.dataTransfer) {
      ev.dataTransfer.dropEffect = 'copy';
    }
  }

  function onWindowDrop(ev: DragEvent): void {
    if (hasBlockingOverlay()) return;
    if (!isExternalFileDrag(ev)) return;
    const files = ev.dataTransfer?.files;
    if (!files || files.length === 0) return;
    ev.preventDefault();
    const targetNodeEl =
      ev.target instanceof Element ? ev.target.closest<HTMLElement>('.node[data-node-id]') : null;
    const targetNodeId = targetNodeEl?.dataset.nodeId ?? null;
    void handleDrop(ev, targetNodeId);
  }

  window.addEventListener('dragover', onWindowDragOver);
  window.addEventListener('drop', onWindowDrop);

  function destroy(): void {
    window.removeEventListener('dragover', onWindowDragOver);
    window.removeEventListener('drop', onWindowDrop);
  }

  return {
    askMode,
    requestImportMedia,
    importMediaFiles,
    handleDrop,
    relinkFlow,
    embedPathAssetsFlow,
    askEmbedBeforeSaveAs,
    destroy,
  };
}
