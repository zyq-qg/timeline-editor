import { enablePatches } from 'immer';
import * as Core from './core/index.ts';
import { createAppController, type AppController } from './ui/controller/index.ts';
import { installFeatures } from './ui/features/install-features.ts';

enablePatches();

(window as unknown as Record<string, unknown>).TLCore = Core;

function mountMobileDock(): void {
  const dock = document.getElementById('mobile-dock');
  if (!dock) return;
  const buttons = Array.from(dock.querySelectorAll<HTMLButtonElement>('[data-mobile-view]'));
  const backdrop = document.getElementById('mobile-backdrop');
  const closeBtn = document.getElementById('btn-mobile-drawer-close');
  const setView = (view: 'canvas' | 'unfiled' | 'panel'): void => {
    document.body.classList.remove('mobile-view-canvas', 'mobile-view-unfiled', 'mobile-view-panel');
    document.body.classList.add(`mobile-view-${view}`);
    for (const btn of buttons) {
      btn.classList.toggle('is-active', btn.dataset.mobileView === view);
    }
  };
  for (const btn of buttons) {
    btn.addEventListener('click', () => {
      const v = btn.dataset.mobileView;
      if (v === 'canvas' || v === 'unfiled' || v === 'panel') {
        setView(v);
      }
    });
  }
  backdrop?.addEventListener('click', () => setView('canvas'));
  closeBtn?.addEventListener('click', () => setView('canvas'));
}

function mountLanManifestIfServed(): void {
  // 严禁在 index.html 静态引用 manifest，避免 file:// 下报 CORS 错误
  if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
  if (!document.querySelector('meta[name="tl-lan-server"]')) return;
  if (document.querySelector('link[rel="manifest"]')) return;
  const link = document.createElement('link');
  link.rel = 'manifest';
  link.href = 'manifest.webmanifest';
  document.head.appendChild(link);
}

export function bootstrapApp(): AppController | null {
  if (typeof document === 'undefined' || !document.getElementById('canvas')) {
    return null;
  }
  mountLanManifestIfServed();
  mountMobileDock();
  const controller = createAppController();
  const installed = installFeatures(controller);
  const tlGlobal = {
    store: controller.store,
    assets: controller.assets,
    ui: {
      toast: controller.toast,
      dialog: controller.dialog,
    },
    menu: controller.menu,
    search: controller.searchModal,
    zoom: controller.canvasView.zoom,
    canvas: controller.canvasView,
    splitView: controller.splitView,
    multiWindow: controller.multiWindow,
    unfiled: controller.unfiledWorkbench,
    unfiledResizer: controller.unfiledResizer,
    panel: controller.panel,
    actions: controller.actions,
    core: Core,
    registerFeatures: controller.registerFeatures,
    controller,
    // 第 4 阶段五大功能模块
    fsio: installed.fsio,
    projectRegistry: installed.projectRegistry,
    projectList: installed.projectList,
    importer: installed.importer,
    player: installed.player,
    draftDb: installed.draftDb,
    drafts: installed.drafts,
    draftList: installed.draftList,
    draftMerge: installed.draftMerge,
    markdownUi: installed.markdownUi,
    print: installed.print,
    png: installed.png,
    workspace: installed.workspace,
    fonts: installed.fonts,
    settingsModal: installed.settingsModal,
    dataDirMerge: installed.dataDirMerge,
    helpModal: installed.helpModal,
    knowledgeStore: installed.knowledgeStore,
    knowledgeFs: installed.knowledgeFs,
    knowledgeAssets: installed.knowledgeAssets,
    knowledgeFeature: installed.knowledgeFeature,
    lanClient: installed.lanClient,
    readyPromise: installed.readyPromise,
  };
  (window as unknown as Record<string, unknown>).TL = tlGlobal;
  return controller;
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      bootstrapApp();
    }, { once: true });
  } else {
    bootstrapApp();
  }
}
