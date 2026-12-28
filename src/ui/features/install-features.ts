import {
  PICKER_ID_PROJECT,
  type AppSettings,
  type Project,
} from '../../core/index.ts';
import {
  createDraftDb,
  type DraftDbApi,
} from '../../platform/draft-db.ts';
import {
  PROJECT_PICKER_TYPES,
  createProjectFsio,
  type LoadProjectResult,
  type ProjectFsio,
  type SaveProjectResult,
} from '../../platform/fsio.ts';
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
  createFontsRuntime,
  createHelpModal,
  createSettingsModal,
  createWorkspaceManager,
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
  readonly helpModal: HelpModalApi;
  readonly readyPromise: Promise<void>;
  openFileFlow(file: File): Promise<LoadProjectResult | null>;
  destroy(): void;
}

interface PickerWindowLike {
  showOpenFilePicker?: (opts: {
    id?: string;
    types?: typeof PROJECT_PICKER_TYPES;
    multiple?: boolean;
  }) => Promise<FileSystemFileHandle[]>;
}

function isCancelError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = 'name' in err ? String((err as { name?: unknown }).name ?? '') : '';
  return name === 'AbortError';
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err ?? '未知错误');
}

function createDraftFsioBridge(fsio: ProjectFsio): DraftFsioBridge {
  return {
    get fileName(): string {
      return fsio.fileName;
    },
    get handle(): FileSystemFileHandle | null {
      return fsio.handle as FileSystemFileHandle | null;
    },
    get baseJson(): string {
      return fsio.baseJson;
    },
    readHandle: (handle) => fsio.readHandle(handle),
    packProject: (project: Project, extraBytes?: Record<string, Uint8Array>) =>
      fsio.packProject(project, extraBytes),
    writeHandle: (handle, bytes, baseJson) => fsio.writeHandle(handle, bytes, baseJson),
    loadFromBytes: (bytes, name) => fsio.loadFromBytes(bytes, name),
    adoptFileName: (name) => fsio.adoptFileName(name),
    adoptHandle: (handle, name, baseJson) => fsio.adoptHandle(handle, name, baseJson),
    setBase: (json) => fsio.setBase(json),
    downloadBytes: (bytes, name) => fsio.downloadBytes(bytes, name),
    pickZipHandle: async () => {
      if (!fsio.supportsHandles()) return null;
      const win = (typeof window !== 'undefined' ? window : globalThis) as unknown as PickerWindowLike;
      if (typeof win.showOpenFilePicker !== 'function') return null;
      const handles = await win.showOpenFilePicker({
        id: PICKER_ID_PROJECT,
        types: PROJECT_PICKER_TYPES,
        multiple: false,
      });
      return handles[0] ?? null;
    },
  };
}

/**
 * 装配并接入第 4 阶段全部五大功能模块（媒体 / 草稿 / Markdown / 打印与 PNG / 设置与帮助）。
 */
export function installFeatures(controller: AppController): InstalledFeatures {
  const { store, assets, dialog, toast } = controller;

  let unsubWorkspace: (() => void) | null = null;
  let unsubStoreAutoSave: (() => void) | null = null;
  let helpCloseObserver: MutationObserver | null = null;
  let autoSaveFileTimer: ReturnType<typeof setTimeout> | null = null;
  let autoSavingFile = false;
  let pendingDraftToastReminder = false;

  const AUTO_SAVE_FILE_DEBOUNCE_MS = 1500;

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

  function scheduleAutoSaveFile(): void {
    cancelAutoSaveFileTimer();
    if (!canAutoSaveToHandle() || !store.isDirty() || autoSavingFile) return;
    autoSaveFileTimer = setTimeout(() => {
      autoSaveFileTimer = null;
      void runAutoSaveFile();
    }, AUTO_SAVE_FILE_DEBOUNCE_MS);
  }

  async function queryHandleWriteGranted(handle: FileSystemFileHandle | null): Promise<boolean> {
    if (!handle) return false;
    const permHandle = handle as FileSystemFileHandle & {
      queryPermission?: (desc?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
    };
    if (typeof permHandle.queryPermission !== 'function') return true;
    try {
      return (await permHandle.queryPermission({ mode: 'readwrite' })) === 'granted';
    } catch {
      return false;
    }
  }

  async function runAutoSaveFile(): Promise<void> {
    if (!canAutoSaveToHandle() || !store.isDirty() || autoSavingFile) return;
    const granted = await queryHandleWriteGranted(fsio.handle as FileSystemFileHandle | null);
    if (!granted) {
      drafts.schedule();
      return;
    }
    autoSavingFile = true;
    try {
      const res = await fsio.save();
      store.markSaved('file', undefined, res.savedRev);
      await drafts.afterFileSave(res.savedRev);
    } catch {
      drafts.schedule();
    } finally {
      autoSavingFile = false;
      if (canAutoSaveToHandle() && store.isDirty()) {
        scheduleAutoSaveFile();
      }
    }
  }

  function maybeShowUnsavedDraftReminder(force = false): void {
    if (!isAutoSaveOn() || fsio.fileName || fsio.hasHandle) return;
    if (!force && !pendingDraftToastReminder) return;
    const toastEl = document.getElementById('toast');
    const toastBusy = Boolean(toastEl?.classList.contains('is-visible'));
    if (toastBusy || dialog.openCount > 0) {
      pendingDraftToastReminder = true;
      return;
    }
    pendingDraftToastReminder = false;
    toast.show('当前项目尚未保存为本地文件，已自动保存至「草稿列表」');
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
    let message =
      result.mode === 'handle'
        ? `已保存到 ${result.name}`
        : `已下载 ${result.name}（当前浏览器不支持直接写回原文件）`;
    if (result.skipped > 0) {
      message += `；有 ${result.skipped} 个嵌入素材本次会话里没有内容，未写入`;
    }
    toast.show(message, result.skipped > 0 ? { kind: 'warn' } : undefined);
  }

  // 1. 项目文件读写
  const fsio = createProjectFsio({
    store,
    assets,
    confirmOverwriteDirty: () => controller.actions.confirmDiscard('打开别的项目'),
  });

  // 2. 草稿数据库、合并控制器、会话与列表弹窗
  const draftDb = createDraftDb();
  const draftFsio = createDraftFsioBridge(fsio);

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
      if (!fsio.fileName && !fsio.hasHandle && isAutoSaveOn() && (firstInSession || pendingDraftToastReminder)) {
        maybeShowUnsavedDraftReminder(firstInSession);
      }
    },
  });
  const draftList = createDraftListModal(drafts);

  unsubStoreAutoSave = store.subscribe((info) => {
    if (info.transient || info.origin === 'io' || info.origin === 'select') return;
    if (!store.isDirty()) {
      cancelAutoSaveFileTimer();
      return;
    }
    if (canAutoSaveToHandle()) {
      scheduleAutoSaveFile();
    }
  });

  // 3. 项目打开 / 保存 / 另存为流程
  let isOpening = false;

  async function openProjectFlow(): Promise<LoadProjectResult | null> {
    if (isOpening) return null;
    isOpening = true;
    try {
      if (store.isDirty()) {
        const ok = await controller.actions.confirmDiscard('打开别的项目');
        if (!ok) return null;
      }
      const result = await fsio.open();
      if (!result) return null;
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

  async function openFileFlow(file: File): Promise<LoadProjectResult | null> {
    if (isOpening) return null;
    isOpening = true;
    try {
      if (store.isDirty()) {
        const ok = await controller.actions.confirmDiscard('打开别的项目');
        if (!ok) return null;
      }
      const result = await fsio.openFile(file);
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

  async function saveProjectFlow(): Promise<SaveProjectResult | null> {
    try {
      const result = await fsio.save();
      store.markSaved('file', undefined, result.savedRev);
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
    const decision = await importer.askEmbedBeforeSaveAs();
    if (!decision) return null;
    let converted = false;
    let wasDirty = false;
    try {
      const handle = fsio.supportsHandles() ? await fsio.pickSaveHandle() : null;
      if (decision.mode === 'embed' && decision.assetIds.length > 0) {
        wasDirty = store.isDirty();
        converted = store.embedPathAssets(decision.assetIds) > 0;
      }
      const result = await fsio.saveToHandle(handle);
      store.markSaved('file', undefined, result.savedRev);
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
    onOpenZipFile: async (file) => {
      await openFileFlow(file);
    },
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
    onProjectReplaced: () => {
      // markdown-ui 在调用此回调前已完成 assets.clear() 与 adoptEmbeddedAssets()，
      // 因此这里只重置文件句柄与文件名绑定（不能调用 fsio.reset()，否则会清空刚导入的嵌入素材）
      fsio.adoptFileName('');
      void drafts.abandonCurrent();
      controller.actions.refresh();
    },
  });

  // 6. 工作空间、字体运行时、设置弹窗与帮助弹窗
  let fonts!: FontsRuntime;
  let settingsModal!: SettingsModalApi;
  let helpModal!: HelpModalApi;
  let print!: PrintFeatureApi;

  let prevAutoSaveOn = true;

  function syncSettingsUi(settings: AppSettings): void {
    const pref = settings.preferences;
    store.setViewDefaults({
      view: pref.defaultView,
      connector: pref.defaultConnector,
      theme: pref.defaultTheme,
    });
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
    controller.topbarStatus.syncShortcutTitles();
    controller.topbarStatus.render();
    helpModal.refreshShortcuts();
  }

  function maybeShowOnboardingHelp(): void {
    if (workspace.status !== 'ready') return;
    if (settingsModal.isOpen || dialog.openCount > 0 || print.isOpen) return;
    helpModal.maybeAutoShow();
  }

  const workspace = createWorkspaceManager({
    toast,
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
      maybeShowOnboardingHelp();
    }
  });

  // 8. 注册全部第 4 阶段可插拔特性
  controller.registerFeatures({
    openProject: openProjectFlow,
    saveProject: saveProjectFlow,
    saveProjectAs: saveProjectAsFlow,
    openDrafts: () => draftList.openDraftsModal(),
    openMarkdown: () => markdownUi.openEntryModal(),
    openPrintPreview: () => print.open(),
    openSettings: () => settingsModal.open(),
    openHelp: () => helpModal.open(),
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
    getFileName: () => fsio.fileName,
    getDraftSavedHint: () =>
      isAutoSaveOn() && !fsio.fileName && !fsio.hasHandle && drafts.hasAutoDraft
        ? '草稿含自动保存项目'
        : '',
    getAutoSaveEnabled: () => isAutoSaveOn(),
    getHasAutoDraft: () =>
      isAutoSaveOn() && !fsio.fileName && !fsio.hasHandle && drafts.hasAutoDraft,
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
    },
    onBeforeUnloadFlush: () => {
      void drafts.flush();
    },
  });

  // 9. 启动异步初始化序列：
  //    先初始化工作空间（读缓存并核对权限）-> 应用排版与字体 -> 协调首次帮助弹窗与草稿恢复
  function scheduleStartupRecovery(): void {
    const runCheck = (): void => {
      if (dialog.openCount > 0 || helpModal.isOpen) return;
      void drafts.checkStartupRecovery();
    };

    if (helpModal.isOpen && typeof MutationObserver !== 'undefined') {
      helpCloseObserver?.disconnect();
      helpCloseObserver = new MutationObserver(() => {
        if (!helpModal.isOpen) {
          helpCloseObserver?.disconnect();
          helpCloseObserver = null;
          queueMicrotask(runCheck);
        }
      });
      helpCloseObserver.observe(document.body, {
        attributes: true,
        attributeFilter: ['class'],
      });
      return;
    }

    queueMicrotask(runCheck);
  }

  const btnAutoSaveToggle = document.getElementById('btn-autosave-toggle');
  const onAutoSaveToggleClick = (): void => {
    const nextOn = !isAutoSaveOn();
    if (!nextOn) {
      cancelAutoSaveFileTimer();
      drafts.cancelPending();
    }
    void workspace.setAutoSaveQuick(nextOn).then((ok) => {
      if (!ok) return;
      controller.topbarStatus.render();
      if (nextOn && !fsio.hasHandle && !fsio.fileName) {
        toast.show('已开启自动保存：未保存为本地文件前，修改将自动存入「草稿列表」');
      } else if (!nextOn) {
        toast.show('已关闭自动保存，请记得手动按 Ctrl+S 保存');
      }
    });
  };
  btnAutoSaveToggle?.addEventListener('click', onAutoSaveToggleClick);

  const readyPromise = (async () => {
    try {
      await workspace.init();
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
      workspace.syncBanner();
      controller.topbarStatus.syncShortcutTitles();
      controller.topbarStatus.render();
      helpModal.refreshShortcuts();
      maybeShowOnboardingHelp();
    } catch (err) {
      console.warn('应用工作空间初始化异常：', errorMessage(err));
    } finally {
      scheduleStartupRecovery();
    }
  })();

  function destroy(): void {
    cancelAutoSaveFileTimer();
    btnAutoSaveToggle?.removeEventListener('click', onAutoSaveToggleClick);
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
  }

  return {
    fsio,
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
    helpModal,
    readyPromise,
    openFileFlow,
    destroy,
  };
}
