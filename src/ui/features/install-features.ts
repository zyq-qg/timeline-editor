import {
  createKnowledgeStore,
  hasOwn,
  type AppSettings,
  type KnowledgeStore,
  type UiAppearance,
} from '../../core/index.ts';
import {
  createDraftDb,
  type DraftDbApi,
} from '../../platform/draft-db.ts';
import {
  createKnowledgeFs,
  type KnowledgeFsApi,
} from '../../platform/knowledge-fs.ts';
import { createAssetRuntime } from '../controller/asset-runtime.ts';
import type { AssetRuntimeProvider } from '../types.ts';
import {
  createLanClient,
  isLanServerMode,
  type LanClientApi,
} from '../../platform/lan-client.ts';
import {
  createCollabModal,
  openLanAuthModal,
  openServerProjectModal,
  pickServerSaveDirModal,
} from './collab/index.ts';
import {
  createKnowledgeFeature,
  type KnowledgeFeatureApi,
} from './knowledge/index.ts';
import {
  createProjectFsio,
  ensureDirPermission,
  type DirectoryHandleLike,
  type LoadProjectResult,
  type ProjectFsio,
  type SaveProjectResult,
} from '../../platform/fsio.ts';
import {
  createProjectRegistry,
  type ProjectRegistryApi,
} from '../../platform/project-registry.ts';
import type { AppController } from '../controller/app-controller.ts';
import {
  createDraftListModal,
  createDraftMergeModal,
  createDraftSession,
  type DraftFsioBridge,
  type DraftListModalController,
  type DraftMergeController,
  type DraftSession,
} from './drafts/index.ts';
import {
  createMarkdownUi,
  type MarkdownUiApi,
} from './markdown/index.ts';
import {
  createMediaImporter,
  createMediaPlayer,
  type MediaImporter,
  type MediaPlayer,
} from './media/index.ts';
import {
  createPrintFeature,
  downloadOutlinePng,
  exportOutlineToPng,
  renderPrintOutline,
  type PrintFeatureApi,
} from './print/index.ts';
import {
  createProjectListModal,
  type ProjectListModalApi,
} from './projects/index.ts';
import {
  createDataDirMergeModal,
  createFontsRuntime,
  createHelpModal,
  createSettingsModal,
  createWorkspaceManager,
  type DataDirMergeModalApi,
  type FontsRuntime,
  type HelpModalApi,
  type SettingsModalApi,
  type WorkspaceManager,
} from './settings/index.ts';

export interface PngExportApi {
  exportOutlineToPng: typeof exportOutlineToPng;
  downloadOutlinePng: typeof downloadOutlinePng;
}

export interface InstalledFeatures {
  readonly fsio: ProjectFsio;
  readonly projectRegistry: ProjectRegistryApi;
  readonly projectList: ProjectListModalApi;
  readonly importer: MediaImporter;
  readonly player: MediaPlayer;
  readonly draftDb: DraftDbApi;
  readonly drafts: DraftSession;
  readonly draftList: DraftListModalController;
  readonly draftMerge: DraftMergeController;
  readonly markdownUi: MarkdownUiApi;
  readonly print: PrintFeatureApi;
  readonly png: PngExportApi;
  readonly workspace: WorkspaceManager;
  readonly fonts: FontsRuntime;
  readonly settingsModal: SettingsModalApi;
  readonly dataDirMerge: DataDirMergeModalApi;
  readonly helpModal: HelpModalApi;
  readonly knowledgeStore: KnowledgeStore;
  readonly knowledgeFs: KnowledgeFsApi;
  readonly knowledgeAssets: AssetRuntimeProvider;
  readonly knowledgeFeature: KnowledgeFeatureApi;
  readonly lanClient: LanClientApi | null;
  readonly readyPromise: Promise<void>;
  openDirectoryFlow(dirHandle: DirectoryHandleLike): Promise<LoadProjectResult | null>;
  browseAndOpenProject(): Promise<LoadProjectResult | null>;
  destroy(): void;
}

function isCancelError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = 'name' in err ? String((err as { name?: unknown }).name ?? '') : '';
  return name === 'AbortError';
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err ?? '未知错误');
}

function createDraftFsioBridge(
  fsio: ProjectFsio,
  onPathAssetsRestored?: () => void
): DraftFsioBridge {
  return {
    get fileName(): string {
      return fsio.fileName;
    },
    get handle(): DirectoryHandleLike | null {
      return fsio.handle;
    },
    get baseJson(): string {
      return fsio.baseJson;
    },
    readDirectory: (handle) => fsio.readDirectory(handle),
    writeProjectToDirectory: (handle, project, extraBytes) =>
      fsio.writeProjectToDirectory(handle, project, extraBytes),
    adoptDirectory: (handle, name, baseJson) => fsio.adoptDirectory(handle, name, baseJson),
    adoptFileName: (name) => fsio.adoptFileName(name),
    restorePathAssetsFromHandles: async (project) => {
      const n = await fsio.restorePathAssetsFromHandles(project);
      if (n > 0) onPathAssetsRestored?.();
      return n;
    },
    setBase: (json) => fsio.setBase(json),
    downloadBytes: (bytes, name, mime) => fsio.downloadBytes(bytes, name, mime),
    pickProjectDirectory: () => fsio.pickProjectDirectory(),
  };
}

/**
 * 装配并接入全部功能模块（文件夹项目存储 / 项目列表 / 媒体策略 / 草稿 / Markdown / 打印与 PNG / 设置与帮助）。
 */
export function installFeatures(controller: AppController): InstalledFeatures {
  const { store, assets, dialog, toast } = controller;

  let unsubWorkspace: (() => void) | null = null;
  let unsubStoreAutoSave: (() => void) | null = null;
  let helpCloseObserver: MutationObserver | null = null;
  let autoSaveFileTimer: ReturnType<typeof setTimeout> | null = null;
  let autoSavingFile = false;
  let autoSaveFailCount = 0;
  let autoSavePermNotified = false;
  let pendingDraftToastReminder = false;

  const AUTO_SAVE_FILE_DEBOUNCE_MS = 1500;
  const MAX_AUTO_SAVE_RETRIES = 3;

  function cancelAutoSaveFileTimer(): void {
    if (autoSaveFileTimer !== null) {
      clearTimeout(autoSaveFileTimer);
      autoSaveFileTimer = null;
    }
  }

  function isAutoSaveOn(): boolean {
    return workspace ? workspace.getSettings().preferences.autoSave !== false : true;
  }

  function canAutoSaveToHandle(): boolean {
    return isAutoSaveOn() && fsio.hasHandle;
  }

  function scheduleAutoSaveFile(delayMs = AUTO_SAVE_FILE_DEBOUNCE_MS): void {
    cancelAutoSaveFileTimer();
    if (!canAutoSaveToHandle() || !store.isDirty() || autoSavingFile) return;
    if (autoSaveFailCount > MAX_AUTO_SAVE_RETRIES) return;
    autoSaveFileTimer = setTimeout(() => {
      autoSaveFileTimer = null;
      void runAutoSaveFile();
    }, delayMs);
  }

  async function runAutoSaveFile(): Promise<void> {
    if (!canAutoSaveToHandle() || !store.isDirty() || autoSavingFile) return;
    const targetHandle = fsio.handle;
    if (!targetHandle) return;
    let granted = true;
    if (typeof targetHandle.queryPermission === 'function') {
      try {
        granted = (await targetHandle.queryPermission({ mode: 'readwrite' })) === 'granted';
      } catch {
        granted = false;
      }
    }
    if (!granted) {
      drafts.schedule();
      if (!autoSavePermNotified) {
        autoSavePermNotified = true;
        toast.show('项目文件夹写入权限已失效，改动已暂存草稿（按 Ctrl+S 可重新授权保存）', {
          kind: 'warn',
          duration: 4500,
        });
      }
      return;
    }
    autoSavingFile = true;
    try {
      const res = await fsio.save();
      autoSaveFailCount = 0;
      autoSavePermNotified = false;
      store.markSaved('file', undefined, res.savedRev);
      try {
        const entry = await projectRegistry.upsert(store.project, res.dirHandle, {
          id: fsio.projectId || undefined,
        });
        if (entry.id && entry.id !== fsio.projectId) {
          fsio.adoptProjectId?.(entry.id);
        }
      } catch (regErr) {
        console.warn('[auto-save] 更新项目注册表失败:', regErr);
      }
      await drafts.afterFileSave(res.savedRev);
    } catch (err) {
      autoSaveFailCount++;
      drafts.schedule();
      if (autoSaveFailCount === 1) {
        toast.show(`自动保存到本地文件夹失败：${errorMessage(err)}（改动已暂存草稿）`, {
          kind: 'warn',
          duration: 4500,
        });
      }
    } finally {
      autoSavingFile = false;
      if (canAutoSaveToHandle() && store.isDirty() && autoSaveFailCount <= MAX_AUTO_SAVE_RETRIES) {
        scheduleAutoSaveFile(AUTO_SAVE_FILE_DEBOUNCE_MS * Math.pow(2, autoSaveFailCount));
      }
    }
  }

  function hasSavedTarget(): boolean {
    return fsio.hasHandle || Boolean(fsio.fileName) || Boolean(lanClient?.projectPath);
  }

  function maybeShowUnsavedDraftReminder(force = false): void {
    if (!isAutoSaveOn() || hasSavedTarget()) return;
    if (!force && !pendingDraftToastReminder) return;
    const toastEl = document.getElementById('toast');
    const toastBusy = Boolean(toastEl?.classList.contains('is-visible'));
    if (toastBusy || dialog.openCount > 0) {
      pendingDraftToastReminder = true;
      return;
    }
    pendingDraftToastReminder = false;
    toast.show('当前项目尚未保存为项目文件夹，已自动保存至「草稿列表」');
  }

  function reportError(title: string, err: unknown): Promise<void> {
    console.error(err);
    return dialog.alert({ title, message: errorMessage(err) });
  }

  function announceLoad(result: LoadProjectResult): void {
    const lines: string[] = [];
    if (result.warnings.length > 0) {
      lines.push(...result.warnings);
    }
    if (result.missing > 0) {
      lines.push(`有 ${result.missing} 个素材需要重新关联（右侧面板 → 重新关联缺失素材）`);
    }
    if (lines.length > 0) {
      toast.show(`已打开 ${result.name || '项目'}：${lines.join('；')}`, {
        kind: 'warn',
        duration: 6000,
      });
      return;
    }
    toast.show(`已打开 ${result.name || '项目'}`);
  }

  function announceSave(result: SaveProjectResult): void {
    let message = `已保存到项目文件夹「${result.name}」`;
    if (result.skipped > 0) {
      message += `；有 ${result.skipped} 个待复制素材本次会话里没有内容，未写入`;
    }
    toast.show(message, result.skipped > 0 ? { kind: 'warn' } : undefined);
  }

  let workspace!: WorkspaceManager;

  const getRootDir = (): DirectoryHandleLike | null =>
    workspace && workspace.status === 'ready'
      ? (workspace.getHandle() as DirectoryHandleLike | null)
      : null;

  // 1. 项目文件夹读写与项目注册表
  const fsio = createProjectFsio({
    store,
    assets,
    confirmOverwriteDirty: () => controller.actions.confirmDiscard('打开别的项目'),
    confirmOverwriteProject: (folderName) =>
      dialog.confirm({
        title: '覆盖已有项目？',
        message: `文件夹「${folderName}」中已存在 timeline.json，保存将覆盖该文件夹中的项目内容。确定继续吗？`,
        okLabel: '覆盖保存',
        cancelLabel: '取消',
        danger: true,
      }),
  });

  const projectRegistry = createProjectRegistry({ getRootDir });

  // 跨项目灵感 / 知识库（切换或新建项目全程常驻不清空）
  let lanClient: LanClientApi | null = null;
  const knowledgeStore = createKnowledgeStore();
  const knowledgeAssets = createAssetRuntime();
  const knowledgeFs = createKnowledgeFs({
    getRootDir,
    knowledgeAssets,
    getPeerId: () => lanClient?.peerId ?? null,
  });
  const knowledgeFeature = createKnowledgeFeature({
    knowledgeStore,
    knowledgeFs,
    knowledgeAssets,
    projectStore: store,
    projectAssets: assets,
    canvasEl: document.getElementById('canvas')!,
    dialog,
    toast,
    menu: controller.menu,
    onKnowledgeSelectionChanged: (_nodeId) => {
      const panelEl = document.getElementById('panel');
      if (!panelEl) return;
      if (knowledgeFeature.renderKnowledgePanel(panelEl)) return;
      controller.panel.render();
    },
    onRefreshWorkbench: () => {
      controller.unfiledWorkbench?.render();
    },
  });
  controller.unfiledWorkbench?.setKnowledgeAdapter(knowledgeFeature.adapter);

  // 局域网协作客户端（仅在 Node 伴生服务端模式下激活，file:// 零网络请求）
  const collabBtn = document.getElementById('btn-collab') as HTMLButtonElement | null;
  let onCollabClick: (() => void) | null = null;
  if (isLanServerMode()) {
    lanClient = createLanClient({
      store,
      onRemoteProject: () => {
        controller.actions.refresh();
      },
      onPeerCount: (count) => {
        if (collabBtn) {
          collabBtn.hidden = false;
          collabBtn.textContent = `协作 · ${count}`;
        }
      },
      onAuthRequired: () => {
        if (!lanClient) return;
        void openLanAuthModal({
          client: lanClient,
          dialog,
          toast,
          onAuthenticated: async () => {
            await workspace.readFromRoot();
            const k = await knowledgeFs.load();
            knowledgeStore.load(k);
            controller.unfiledWorkbench?.render();
            controller.actions.refresh();
          },
        });
      },
      onSettingsUpdated: () => {
        void workspace.readFromRoot().catch(() => {});
      },
      onKnowledgeUpdated: () => {
        void knowledgeFs
          .load()
          .then((k) => {
            knowledgeStore.load(k);
            controller.unfiledWorkbench?.render();
          })
          .catch(() => {});
      },
      onProjectSwitched: () => {
        fsio.adoptFileName('');
        void drafts.abandonCurrent();
      },
      onSyncConflict: (info) => {
        void dialog
          .confirm({
            title: '检测到协作冲突',
            message: `你的离线编辑与远端版本（rev ${info.remoteRev}）存在 ${info.conflictCount} 处冲突。\n确定保留本机修改并覆盖远端，或取消并采用远端版本？`,
            okLabel: '保留本机修改',
            cancelLabel: '采用远端版本',
          })
          .then((keepLocal) => {
            if (keepLocal) info.resolveWithLocal();
            else info.resolveWithRemote();
          });
      },
      onRemoteProjectSwitchWhileDirty: (info) => {
        void dialog
          .confirm({
            title: '其他协作者切换了项目',
            message: '当前页面仍有尚未保存的修改。切换到新项目会放弃这些未保存修改，是否继续？（点击取消可先保存或导出草稿）',
            okLabel: '放弃修改并切换',
            cancelLabel: '留在当前项目',
            danger: true,
          })
          .then((ok) => {
            if (ok) info.applySwitch();
          });
      },
      onServerSaveError: (msg) => {
        toast.show(`服务端自动保存失败：${msg}`, { kind: 'error', duration: 5000 });
      },
    });
    const collabModal = createCollabModal({ client: lanClient, dialog, toast });
    assets.setRemoteUrlResolver?.((assetId) =>
      hasOwn(store.project.assets, assetId)
        ? `/api/assets/project/${encodeURIComponent(assetId)}`
        : null
    );
    knowledgeAssets.setRemoteUrlResolver?.((assetId) =>
      hasOwn(knowledgeStore.data.assets, assetId)
        ? `/api/assets/knowledge/${encodeURIComponent(assetId)}`
        : null
    );
    if (collabBtn) {
      collabBtn.hidden = false;
      collabBtn.textContent = '协作';
      onCollabClick = () => {
        void collabModal.open();
      };
      collabBtn.addEventListener('click', onCollabClick);
    }
  }

  // 2. 草稿存储（同步落盘到 <应用根目录>/drafts/，无根目录时回退 IndexedDB）
  const draftDb = createDraftDb({ getRootDir });
  const draftFsio = createDraftFsioBridge(fsio, () => {
    controller.actions.refresh();
  });

  let drafts!: DraftSession;
  const draftMerge = createDraftMergeModal({
    db: draftDb,
    fsio: draftFsio,
    dialog,
    toast,
    assets,
    isDirty: () => store.isDirty(),
    confirmDiscard: (what) => controller.actions.confirmDiscard(what),
    onApplyRecord: (prev, applyOpts) => {
      drafts.applyRecord(prev, applyOpts);
    },
  });
  drafts = createDraftSession({
    store,
    db: draftDb,
    fsio: draftFsio,
    assets,
    dialog,
    toast,
    merge: draftMerge,
    isAutoSaveEnabled: () => isAutoSaveOn(),
    onAutoDraftWritten: (_record, firstInSession) => {
      controller.topbarStatus.render();
      if (
        !fsio.fileName &&
        !fsio.hasHandle &&
        isAutoSaveOn() &&
        (firstInSession || pendingDraftToastReminder)
      ) {
        maybeShowUnsavedDraftReminder(firstInSession);
      }
    },
  });
  const draftList = createDraftListModal(drafts);

  unsubStoreAutoSave = store.subscribe((info) => {
    if (info.transient || info.origin === 'io' || info.origin === 'select') return;
    autoSaveFailCount = 0;
    autoSavePermNotified = false;
    if (!store.isDirty()) {
      cancelAutoSaveFileTimer();
      return;
    }
    if (canAutoSaveToHandle()) {
      scheduleAutoSaveFile();
    }
  });

  // 3. 项目打开 / 列表弹窗 / 保存 / 另存为流程
  let isOpening = false;

  async function openDirectoryFlow(dirHandle: DirectoryHandleLike): Promise<LoadProjectResult | null> {
    if (isOpening) return null;
    isOpening = true;
    try {
      if (store.isDirty()) {
        const ok = await controller.actions.confirmDiscard('打开别的项目');
        if (!ok) return null;
      }
      const permitted = await ensureDirPermission(dirHandle, 'readwrite');
      if (!permitted) {
        await ensureDirPermission(dirHandle, 'read');
      }
      const result = await fsio.openDirectory(dirHandle);
      const entry = await projectRegistry.upsert(result.project, dirHandle, {
        id: fsio.projectId || undefined,
      });
      if (entry.id && entry.id !== fsio.projectId) {
        fsio.adoptProjectId?.(entry.id);
      }
      await drafts.abandonCurrent();
      controller.actions.refresh();
      announceLoad(result);
      return result;
    } catch (err) {
      if (!isCancelError(err)) {
        await reportError('打开失败', err);
      }
      return null;
    } finally {
      isOpening = false;
    }
  }

  async function browseAndOpenProject(): Promise<LoadProjectResult | null> {
    if (isOpening) return null;
    isOpening = true;
    try {
      if (store.isDirty()) {
        const ok = await controller.actions.confirmDiscard('打开别的项目');
        if (!ok) return null;
      }
      const result = await fsio.open();
      if (!result || !result.dirHandle) return null;
      const entry = await projectRegistry.upsert(result.project, result.dirHandle, {
        id: fsio.projectId || undefined,
      });
      if (entry.id && entry.id !== fsio.projectId) {
        fsio.adoptProjectId?.(entry.id);
      }
      await drafts.abandonCurrent();
      controller.actions.refresh();
      announceLoad(result);
      return result;
    } catch (err) {
      if (!isCancelError(err)) {
        await reportError('打开失败', err);
      }
      return null;
    } finally {
      isOpening = false;
    }
  }

  const projectList = createProjectListModal({
    registry: projectRegistry,
    dialog,
    toast,
    getCurrentFolderName: () => fsio.fileName,
    getCurrentProjectId: () => fsio.projectId,
    onOpenDirectory: async (handle) => (await openDirectoryFlow(handle)) !== null,
    onBrowseLocal: async () => (await browseAndOpenProject()) !== null,
    onNewProject: () => controller.actions.newProject(),
  });

  async function openProjectFlow(): Promise<void> {
    if (lanClient) {
      const ok = await openServerProjectModal({
        client: lanClient,
        dialog,
        toast,
        isDirty: () => store.isDirty(),
        confirmDiscard: () => controller.actions.confirmDiscard('打开别的项目'),
      });
      if (ok) {
        fsio.adoptFileName('');
        await drafts.abandonCurrent();
        controller.actions.refresh();
        const name = lanClient.projectPath?.split(/[\\/]/).filter(Boolean).pop() ?? '项目';
        toast.show(`已切换至服务端项目「${name}」`);
      }
      return;
    }
    await projectList.open();
  }

  async function saveProjectFlow(): Promise<SaveProjectResult | null> {
    if (lanClient) {
      try {
        if (lanClient.projectPath) {
          const ok = await lanClient.saveServerProject();
          if (ok) {
            store.markSaved('file', undefined, store.rev);
            await drafts.afterFileSave(store.rev);
            toast.show('已保存到服务端项目文件夹');
          } else {
            toast.show('保存到服务端失败', { kind: 'error' });
          }
          return null;
        }
        const picked = await pickServerSaveDirModal({
          client: lanClient,
          dialog,
          defaultFolderName: store.project.meta.title || '未命名项目',
        });
        if (!picked) return null;
        const ok = await lanClient.saveServerProject(picked);
        if (ok) {
          store.markSaved('file', undefined, store.rev);
          await drafts.afterFileSave(store.rev);
          toast.show(`已保存到服务端项目文件夹「${picked.folderName}」`);
        } else {
          toast.show('保存到服务端失败', { kind: 'error' });
        }
      } catch (err) {
        await reportError('保存失败', err);
      }
      return null;
    }
    try {
      const result = await fsio.save();
      autoSaveFailCount = 0;
      autoSavePermNotified = false;
      store.markSaved('file', undefined, result.savedRev);
      const entry = await projectRegistry.upsert(store.project, result.dirHandle, {
        id: fsio.projectId || undefined,
      });
      if (entry.id && entry.id !== fsio.projectId) {
        fsio.adoptProjectId?.(entry.id);
      }
      await drafts.afterFileSave(result.savedRev);
      announceSave(result);
      return result;
    } catch (err) {
      if (!isCancelError(err)) {
        await reportError('保存失败', err);
      }
      return null;
    }
  }

  async function saveProjectAsFlow(): Promise<SaveProjectResult | null> {
    if (lanClient) {
      try {
        const picked = await pickServerSaveDirModal({
          client: lanClient,
          dialog,
          defaultFolderName: store.project.meta.title || '未命名项目',
        });
        if (!picked) return null;
        const ok = await lanClient.saveServerProject(picked);
        if (ok) {
          store.markSaved('file', undefined, store.rev);
          await drafts.afterFileSave(store.rev);
          toast.show(`已保存到服务端项目文件夹「${picked.folderName}」`);
        } else {
          toast.show('另存为到服务端失败', { kind: 'error' });
        }
      } catch (err) {
        await reportError('保存失败', err);
      }
      return null;
    }
    const decision = await importer.askEmbedBeforeSaveAs();
    if (!decision) return null;
    let converted = false;
    let wasDirty = false;
    try {
      const pickedDir = await fsio.pickDirectoryForSave();
      if (!pickedDir) return null;
      if (decision.mode === 'embed' && decision.assetIds.length > 0) {
        wasDirty = store.isDirty();
        converted = store.embedPathAssets(decision.assetIds) > 0;
      }
      const result = await fsio.saveToDirectory(pickedDir, {
        ensureSubfolderIfNonEmpty: true,
        forceAllAssets: true,
      });
      store.markSaved('file', undefined, result.savedRev);
      const entry = await projectRegistry.upsert(store.project, result.dirHandle, {
        id: fsio.projectId || undefined,
      });
      if (entry.id && entry.id !== fsio.projectId) {
        fsio.adoptProjectId?.(entry.id);
      }
      await drafts.afterFileSave(result.savedRev);
      announceSave(result);
      return result;
    } catch (err) {
      if (converted) {
        store.undo();
        if (!wasDirty && store.isDirty()) {
          store.markSaved('file', undefined, store.rev);
        }
      }
      if (!isCancelError(err)) {
        await reportError('保存失败', err);
      }
      return null;
    }
  }

  // 4. 媒体预览与导入 / 拖放 / 重新关联
  const player = createMediaPlayer({ store, assets, toast });
  const importer = createMediaImporter({
    store,
    assets,
    fsio,
    dialog,
    toast,
    getStoragePolicy: () => {
      const pref = workspace.getSettings().preferences;
      return {
        policy: pref.assetStoragePolicy,
        thresholdMb: pref.assetThresholdMb,
      };
    },
    onRememberPolicy: async (policy) => {
      if (workspace.status !== 'ready') return false;
      return await workspace.saveSettings((draft) => {
        draft.preferences.assetStoragePolicy = policy;
      });
    },
    onUploadRemoteAsset: lanClient
      ? async (id, bytes, name, mime) => {
          await lanClient.uploadAsset('project', id, bytes, name, mime);
        }
      : undefined,
    onRefresh: () => {
      controller.actions.refresh();
    },
  });

  // 5. Markdown 导入 / 导出
  const markdownUi = createMarkdownUi({
    store,
    assets,
    dialog,
    toast,
    confirmDiscard: (what) => controller.actions.confirmDiscard(what),
    onProjectReplaced: async (embeddedAssets) => {
      if (lanClient) {
        try {
          for (const [aid, payload] of embeddedAssets.entries()) {
            await lanClient.uploadAsset('project', aid, payload.bytes, payload.name, payload.mime);
          }
          const ok = await lanClient.replaceServerProject(store.project);
          if (!ok) {
            toast.show('同步导入的项目到服务端失败', { kind: 'warn' });
          }
        } catch (err) {
          toast.show(`上传导入媒体失败：${errorMessage(err)}`, { kind: 'warn' });
        }
      }
      fsio.adoptFileName('');
      await drafts.abandonCurrent();
      if (!lanClient && isAutoSaveOn()) {
        drafts.schedule();
      }
      controller.actions.refresh();
    },
  });

  // 6. 工作空间、字体运行时、设置弹窗与帮助弹窗
  let fonts!: FontsRuntime;
  let settingsModal!: SettingsModalApi;
  let helpModal!: HelpModalApi;
  let print!: PrintFeatureApi;

  let prevAutoSaveOn = true;

  const APPEARANCE_STORAGE_KEY = 'timeline-editor.ui.appearance';
  const CANVAS_GRID_STORAGE_KEY = 'timeline-editor.ui.canvasGrid';
  const TOUCH_HINT_STORAGE_KEY = 'timeline-editor.ui.touchHintSeen';

  function readLocalAppearance(): UiAppearance | null {
    try {
      const v = window.localStorage.getItem(APPEARANCE_STORAGE_KEY);
      if (v === 'light' || v === 'warm' || v === 'dark') return v;
    } catch {
      /* 忽略 */
    }
    return null;
  }

  function readLocalCanvasGrid(): boolean | null {
    try {
      const v = window.localStorage.getItem(CANVAS_GRID_STORAGE_KEY);
      if (v === '1') return true;
      if (v === '0') return false;
    } catch {
      /* 忽略 */
    }
    return null;
  }

  function applyAppearanceAndGrid(appearance: UiAppearance, canvasGrid: boolean): void {
    document.documentElement.dataset.appearance = appearance;
    document.body.classList.toggle('has-canvas-grid', canvasGrid);
    document
      .querySelectorAll<HTMLButtonElement>('[data-appearance-opt]')
      .forEach((btn) => {
        const active = btn.dataset.appearanceOpt === appearance;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
      });
    const gridBtn = document.getElementById('btn-canvas-grid-toggle');
    const gridMark = document.getElementById('canvas-grid-check-mark');
    if (gridBtn) {
      gridBtn.setAttribute('aria-checked', String(canvasGrid));
      gridBtn.classList.toggle('is-checked', canvasGrid);
    }
    if (gridMark) {
      gridMark.style.visibility = canvasGrid ? 'visible' : 'hidden';
    }
  }

  function setAppearance(next: UiAppearance): void {
    try {
      window.localStorage.setItem(APPEARANCE_STORAGE_KEY, next);
    } catch {
      /* 忽略 */
    }
    const curGrid = document.body.classList.contains('has-canvas-grid');
    applyAppearanceAndGrid(next, curGrid);
    if (workspace.status === 'ready') {
      void workspace.saveSettings((draft) => {
        draft.preferences.appearance = next;
      });
    }
  }

  function toggleCanvasGrid(): void {
    const nextGrid = !document.body.classList.contains('has-canvas-grid');
    try {
      window.localStorage.setItem(CANVAS_GRID_STORAGE_KEY, nextGrid ? '1' : '0');
    } catch {
      /* 忽略 */
    }
    const curApp = (document.documentElement.dataset.appearance as UiAppearance) || 'light';
    applyAppearanceAndGrid(curApp, nextGrid);
    if (workspace.status === 'ready') {
      void workspace.saveSettings((draft) => {
        draft.preferences.canvasGrid = nextGrid;
      });
    }
  }

  function syncSettingsUi(settings: AppSettings): void {
    const pref = settings.preferences;
    store.setViewDefaults({
      view: pref.defaultView,
      connector: pref.defaultConnector,
      theme: pref.defaultTheme,
    });
    const effAppearance =
      workspace.status === 'ready' ? pref.appearance : (readLocalAppearance() ?? pref.appearance);
    const effGrid =
      workspace.status === 'ready' ? pref.canvasGrid : (readLocalCanvasGrid() ?? pref.canvasGrid);
    applyAppearanceAndGrid(effAppearance, effGrid);
    const nextAutoSaveOn = pref.autoSave !== false;
    if (nextAutoSaveOn !== prevAutoSaveOn) {
      prevAutoSaveOn = nextAutoSaveOn;
      if (!nextAutoSaveOn) {
        cancelAutoSaveFileTimer();
        drafts.cancelPending();
      } else if (store.isDirty()) {
        if (fsio.hasHandle) {
          scheduleAutoSaveFile();
        } else {
          drafts.schedule();
        }
      }
    }
    fonts.applyTypographyCssVars(settings);
    void fonts.refresh(settings);
    controller.multiWindow.syncAppearance();
    controller.topbarStatus.syncShortcutTitles();
    controller.topbarStatus.render();
    helpModal.refreshShortcuts();
  }

  function maybeShowOnboardingHelp(): void {
    if (workspace.status !== 'ready') return;
    if (settingsModal.isOpen || dialog.openCount > 0 || print.isOpen) return;
    helpModal.maybeAutoShow();
  }

  workspace = createWorkspaceManager({
    toast,
    dialog,
    onSettingsChange: (settings) => {
      syncSettingsUi(settings);
    },
  });

  fonts = createFontsRuntime({
    workspace,
    toast,
    onTypographyApplied: () => {
      controller.canvasView.zoom.syncSizer();
      controller.canvasView.connectors.schedule();
      controller.multiWindow.syncAppearance();
    },
    onChange: () => {
      if (print.isOpen) {
        const printRoot = document.getElementById('print-root');
        if (printRoot) {
          renderPrintOutline(
            printRoot,
            store,
            assets,
            print.scope ?? { mode: 'page', pageId: store.activePage().id }
          );
        }
      }
    },
  });

  const dataDirMerge = createDataDirMergeModal({
    workspace,
    dialog,
    toast,
    onMerged: async () => {
      await fonts.refresh();
      await projectRegistry.syncFromRoot();
      try {
        const kbData = await knowledgeFs.load();
        knowledgeStore.load(kbData);
        controller.unfiledWorkbench?.render();
      } catch {
        /* 知识库按需回退 */
      }
    },
  });

  settingsModal = createSettingsModal({
    workspace,
    fonts,
    dialog,
    toast,
    onShortcutsChanged: () => {
      controller.topbarStatus.syncShortcutTitles();
      controller.topbarStatus.render();
      helpModal.refreshShortcuts();
    },
    onOpenMergeDataDirs: async () => {
      await dataDirMerge.open();
    },
  });

  helpModal = createHelpModal({
    workspace,
    dialog,
    getBindings: () => workspace.getSettings().shortcuts,
    onOpenSettings: (tab) => {
      void settingsModal.open({ tab });
    },
  });

  // 7. 打印视图与 Canvas 2D PNG 导出
  print = createPrintFeature({
    store,
    assets,
    dialog,
    toast,
    getTypography: () => workspace.getSettings().typography.roles,
    getFontFamilyForRole: (role) => fonts.getFontFamilyForRole(role),
  });

  unsubWorkspace = workspace.subscribe((state) => {
    if (state.status === 'ready') {
      void projectRegistry.syncFromRoot();
      maybeShowOnboardingHelp();
    }
  });

  // 8. 注册全部特性
  controller.registerFeatures({
    openProject: openProjectFlow,
    saveProject: saveProjectFlow,
    saveProjectAs: saveProjectAsFlow,
    openDrafts: () => draftList.openDraftsModal(),
    openMarkdown: () => markdownUi.openEntryModal(),
    openPrintPreview: () => print.open(),
    openSettings: () => settingsModal.open(),
    openHelp: () => helpModal.open(),
    saveNodeToKnowledge: (nodeId) => {
      knowledgeFeature.saveNodeToKnowledge(nodeId);
    },
    renderKnowledgePanel: (panelEl) => knowledgeFeature.renderKnowledgePanel(panelEl),
    importMediaFiles: (nodeId, files) => importer.importMediaFiles(nodeId, files),
    requestImportMedia: (nodeId, acceptKind) => {
      void importer.requestImportMedia(nodeId, acceptKind);
    },
    relinkMissingAssets: (assetId) => {
      void importer.relinkFlow(assetId);
    },
    embedPathAssetsFlow: (assetIds) => {
      importer.embedPathAssetsFlow(assetIds);
    },
    openMediaPreview: (assetId, nodeId) => {
      player.open(assetId, nodeId);
    },
    onAssetBytesAdopted: (aid, bytes, name, mime) => {
      if (lanClient) {
        void lanClient.uploadAsset('project', aid, bytes, name, mime).catch(() => {});
      }
    },
    getFileName: () => {
      if (lanClient?.projectPath) {
        return lanClient.projectPath.split(/[\\/]/).filter(Boolean).pop() ?? '';
      }
      return fsio.fileName;
    },
    getDraftSavedHint: () =>
      isAutoSaveOn() && !hasSavedTarget() && drafts.hasAutoDraft
        ? '草稿含自动保存项目'
        : '',
    getAutoSaveEnabled: () => isAutoSaveOn(),
    getHasAutoDraft: () =>
      isAutoSaveOn() && !hasSavedTarget() && drafts.hasAutoDraft,
    getSplitMaxPanes: () => workspace.getSettings().preferences.splitMaxPanes ?? 0,
    getMultiWindowMaxCount: () => workspace.getSettings().preferences.multiWindowMaxCount ?? 0,
    getShortcuts: () => workspace.getSettings().shortcuts,
    isOverlayOpen: () => player.isOpen || helpModal.isOpen,
    isPrintOpen: () => print.isOpen,
    closePrint: () => print.close(),
    printNow: () => {
      void print.printNow();
    },
    onProjectReset: async () => {
      fsio.reset();
      await drafts.abandonCurrent();
      if (lanClient) {
        await lanClient.newServerProject();
      }
    },
    onBeforeUnloadFlush: () => {
      void drafts.flush();
    },
  });

  function scheduleStartupRecovery(): void {
    const runCheck = (): void => {
      if (dialog.openCount > 0 || helpModal.isOpen) {
        if (typeof MutationObserver !== 'undefined') {
          helpCloseObserver?.disconnect();
          helpCloseObserver = new MutationObserver(() => {
            if (dialog.openCount === 0 && !helpModal.isOpen) {
              helpCloseObserver?.disconnect();
              helpCloseObserver = null;
              queueMicrotask(runCheck);
            }
          });
          helpCloseObserver.observe(document.body, {
            attributes: true,
            attributeFilter: ['class'],
          });
        }
        return;
      }
      helpCloseObserver?.disconnect();
      helpCloseObserver = null;
      void drafts.checkStartupRecovery();
    };

    queueMicrotask(runCheck);
  }

  const btnAutoSaveToggle = document.getElementById('btn-autosave-toggle');
  const appearanceButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[data-appearance-opt]')
  );
  const btnCanvasGridToggle = document.getElementById('btn-canvas-grid-toggle');
  const onAppearanceClick = (ev: Event): void => {
    const btn = ev.currentTarget as HTMLButtonElement;
    const val = btn.dataset.appearanceOpt;
    if (val === 'light' || val === 'warm' || val === 'dark') {
      setAppearance(val);
    }
  };
  for (const btn of appearanceButtons) {
    btn.addEventListener('click', onAppearanceClick);
  }
  btnCanvasGridToggle?.addEventListener('click', toggleCanvasGrid);
  applyAppearanceAndGrid(readLocalAppearance() ?? 'light', readLocalCanvasGrid() ?? false);
  const onAutoSaveToggleClick = (): void => {
    const nextOn = !isAutoSaveOn();
    if (!nextOn) {
      cancelAutoSaveFileTimer();
      drafts.cancelPending();
    }
    void workspace.setAutoSaveQuick(nextOn).then((ok) => {
      if (!ok) return;
      controller.topbarStatus.render();
      if (!workspace.isServerManaged && workspace.status !== 'ready') {
        toast.show(
          nextOn
            ? '已临时开启自动保存（未授权数据目录，仅本次会话有效）'
            : '已临时关闭自动保存（未授权数据目录，仅本次会话有效）',
          { kind: 'warn' }
        );
        return;
      }
      if (nextOn && !fsio.hasHandle && !fsio.fileName) {
        toast.show('已开启自动保存：未保存为项目文件夹前，修改将自动存入「草稿列表」');
      } else if (!nextOn) {
        toast.show('已关闭自动保存，请记得手动按 Ctrl+S 保存');
      }
    });
  };
  btnAutoSaveToggle?.addEventListener('click', onAutoSaveToggleClick);

  const readyPromise = (async () => {
    try {
      await workspace.init();
      if (workspace.status === 'ready') {
        await projectRegistry.syncFromRoot();
      }
      const loadedKnowledge = await knowledgeFs.load();
      knowledgeStore.load(loadedKnowledge);
      controller.unfiledWorkbench?.render();
      const pref = workspace.getSettings().preferences;
      store.setViewDefaults({
        view: pref.defaultView,
        connector: pref.defaultConnector,
        theme: pref.defaultTheme,
      });
      if (store.isInitialBlank() && !store.isDirty() && !fsio.fileName) {
        store.setView(pref.defaultView);
        store.setConnector(pref.defaultConnector);
        store.setTheme(pref.defaultTheme);
      }
      fonts.init();
      await fonts.ready();
      // 支持通过 URL ?page=<pageId> 定位初始页面（局域网新标签页独立打开）
      try {
        const reqPage = new URLSearchParams(window.location.search).get('page');
        if (reqPage && store.findPage(reqPage)) {
          store.setActivePage(reqPage);
        }
      } catch {
        /* 忽略非法 URL */
      }
      workspace.syncBanner();
      controller.topbarStatus.syncShortcutTitles();
      controller.topbarStatus.render();
      helpModal.refreshShortcuts();
      maybeShowOnboardingHelp();
      if (
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(pointer: coarse)').matches &&
        dialog.openCount === 0 &&
        !helpModal.isOpen
      ) {
        try {
          if (window.localStorage.getItem(TOUCH_HINT_STORAGE_KEY) !== '1') {
            window.localStorage.setItem(TOUCH_HINT_STORAGE_KEY, '1');
            toast.show('触屏提示：单指滑动平移 · 双指捏合缩放 · 长按卡片拖拽排序', {
              duration: 4500,
            });
          }
        } catch {
          /* 忽略 */
        }
      }
    } catch (err) {
      console.warn('应用工作空间初始化异常：', errorMessage(err));
    } finally {
      scheduleStartupRecovery();
    }
  })();

  function destroy(): void {
    cancelAutoSaveFileTimer();
    btnAutoSaveToggle?.removeEventListener('click', onAutoSaveToggleClick);
    for (const btn of appearanceButtons) {
      btn.removeEventListener('click', onAppearanceClick);
    }
    btnCanvasGridToggle?.removeEventListener('click', toggleCanvasGrid);
    unsubStoreAutoSave?.();
    unsubStoreAutoSave = null;
    helpCloseObserver?.disconnect();
    helpCloseObserver = null;
    unsubWorkspace?.();
    unsubWorkspace = null;
    print.destroy();
    importer.destroy();
    player.destroy();
    drafts.dispose();
    knowledgeFeature.destroy();
    knowledgeAssets.clear();
    if (collabBtn && onCollabClick) {
      collabBtn.removeEventListener('click', onCollabClick);
    }
    lanClient?.destroy();
  }

  return {
    fsio,
    projectRegistry,
    projectList,
    importer,
    player,
    draftDb,
    drafts,
    draftList,
    draftMerge,
    markdownUi,
    print,
    png: {
      exportOutlineToPng,
      downloadOutlinePng,
    },
    workspace,
    fonts,
    settingsModal,
    dataDirMerge,
    helpModal,
    knowledgeStore,
    knowledgeFs,
    knowledgeAssets,
    knowledgeFeature,
    lanClient,
    readyPromise,
    openDirectoryFlow,
    browseAndOpenProject,
    destroy,
  };
}
