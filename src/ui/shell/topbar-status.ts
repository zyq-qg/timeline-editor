import {
  CONNECTOR_STYLES,
  allowedConnectorsForView,
  effectiveConnectorForView,
  formatCombo,
  formatTime,
  getNodeTheme,
  type ConnectorStyleId,
  type ShortcutActionId,
  type ShortcutBindings,
  type StoreChangeInfo,
  type TimelineStore,
} from '../../core/index.ts';
import { clear, h } from '../dom.ts';
import type { AssetRuntimeProvider } from '../types.ts';

const HIDE_TIPS_STORAGE_KEY = 'timeline-editor.ui.hideStatusTips';

export interface TopbarStatusOptions {
  store: TimelineStore;
  assets: AssetRuntimeProvider;
  getFileName: () => string;
  getDraftSavedHint?: () => string;
  getAutoSaveEnabled?: () => boolean;
  getHasAutoDraft?: () => boolean;
  getShortcuts: () => ShortcutBindings;
  getZoomPercent: () => number;
}

export interface TopbarStatusApi {
  render(info?: StoreChangeInfo): void;
  syncShortcutTitles(): void;
  destroy(): void;
}

function loadTipsHidden(): boolean {
  try {
    return window.localStorage.getItem(HIDE_TIPS_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function saveTipsHidden(hidden: boolean): void {
  try {
    window.localStorage.setItem(HIDE_TIPS_STORAGE_KEY, hidden ? '1' : '0');
  } catch {
    // 忽略受限环境下的 localStorage 写入失败
  }
}

/**
 * 顶栏状态与底部状态栏同步器：
 * 负责项目名、撤销/重做按钮状态与文案、视图方向、连接线样式、缩放百分比、
 * 所有顶栏按钮动态快捷键提示，以及 `#status` 汇总文案与 `.is-dirty` 标记。
 */
export function createTopbarAndStatus(opts: TopbarStatusOptions): TopbarStatusApi {
  const {
    store,
    assets,
    getFileName,
    getDraftSavedHint,
    getAutoSaveEnabled,
    getHasAutoDraft,
    getShortcuts,
    getZoomPercent,
  } = opts;

  const projectNameEl = document.getElementById('project-name');
  const projectDirtyDotEl = document.getElementById('project-dirty-dot');
  const mobileDockPanelBtn = document.querySelector<HTMLButtonElement>(
    '#mobile-dock [data-mobile-view="panel"]'
  );
  let renamingProjectTitle = false;
  const btnNew = document.getElementById('btn-new') as HTMLButtonElement | null;
  const btnOpen = document.getElementById('btn-open') as HTMLButtonElement | null;
  const btnSave = document.getElementById('btn-save') as HTMLButtonElement | null;
  const btnFileSave = document.getElementById('btn-file-save') as HTMLButtonElement | null;
  const btnSaveAs = document.getElementById('btn-save-as') as HTMLButtonElement | null;
  const btnDrafts = document.getElementById('btn-drafts') as HTMLButtonElement | null;
  const btnAutoSaveToggle = document.getElementById('btn-autosave-toggle') as HTMLButtonElement | null;
  const autoSaveCheckMark = document.getElementById('autosave-check-mark');
  const draftsAutoBadge = document.getElementById('drafts-auto-badge');
  const btnUndo = document.getElementById('btn-undo') as HTMLButtonElement | null;
  const btnRedo = document.getElementById('btn-redo') as HTMLButtonElement | null;
  const btnSearch = document.getElementById('btn-search') as HTMLButtonElement | null;
  const searchKbdHint = document.getElementById('search-kbd-hint');
  const btnVertical = document.getElementById('btn-vertical') as HTMLButtonElement | null;
  const btnHorizontal = document.getElementById('btn-horizontal') as HTMLButtonElement | null;
  const btnFishbone = document.getElementById('btn-fishbone') as HTMLButtonElement | null;
  const selConnector = document.getElementById('sel-connector') as HTMLSelectElement | null;
  const fileMenuPopover = document.getElementById('file-menu-popover');
  const viewMenuPopover = document.getElementById('view-menu-popover');
  const currentThemeLabel = document.getElementById('current-theme-label');
  const currentThemeDots = document.getElementById('current-theme-dots');
  const btnFavorites = document.getElementById('btn-favorites') as HTMLButtonElement | null;
  const favoritesCountEl = document.getElementById('favorites-count');
  const btnZoomOut = document.getElementById('btn-zoom-out') as HTMLButtonElement | null;
  const btnZoomIn = document.getElementById('btn-zoom-in') as HTMLButtonElement | null;
  const btnZoomReset = document.getElementById('btn-zoom-reset') as HTMLButtonElement | null;
  const btnHelp = document.getElementById('btn-help') as HTMLButtonElement | null;
  const btnPrint = document.getElementById('btn-print') as HTMLButtonElement | null;
  const statusEl = document.getElementById('status');
  const statusHelpEl = document.getElementById('statusbar-help');
  const btnTipsClose = document.getElementById('btn-status-tips-close') as HTMLButtonElement | null;
  const btnTipsShow = document.getElementById('btn-status-tips-show') as HTMLButtonElement | null;

  let tipsHidden = loadTipsHidden();

  // 初始化连接线下拉选项
  if (selConnector) {
    clear(selConnector);
    for (const style of CONNECTOR_STYLES) {
      selConnector.appendChild(h('option', { value: style.id }, style.label));
    }
  }

  let lastInfo: Pick<
    StoreChangeInfo,
    'canUndo' | 'canRedo' | 'dirty' | 'undoLabel' | 'redoLabel'
  > = {
    canUndo: store.canUndo(),
    canRedo: store.canRedo(),
    dirty: store.isDirty(),
    undoLabel: '',
    redoLabel: '',
  };

  function shortcutText(id: ShortcutActionId): string {
    const combo = getShortcuts()[id];
    return combo ? formatCombo(combo) : '';
  }

  function withShortcut(base: string, id: ShortcutActionId): string {
    const t = shortcutText(id);
    return t ? `${base}（${t}）` : base;
  }

  function syncUndoRedoTitles(): void {
    if (btnUndo) {
      const undoBase =
        lastInfo.canUndo && lastInfo.undoLabel
          ? `撤销「${lastInfo.undoLabel}」`
          : '撤销';
      btnUndo.title = withShortcut(undoBase, 'edit.undo');
    }
    if (btnRedo) {
      const redoBase =
        lastInfo.canRedo && lastInfo.redoLabel
          ? `重做「${lastInfo.redoLabel}」`
          : '重做';
      btnRedo.title = withShortcut(redoBase, 'edit.redo');
    }
  }

  function syncZoomLabel(): void {
    if (!btnZoomReset) return;
    const percent = Math.round(getZoomPercent());
    btnZoomReset.textContent = `${percent}%`;
    const key = shortcutText('zoom.reset');
    if (percent === 100) {
      btnZoomReset.title = key ? `当前 100%（${key} 恢复）` : '当前 100%';
    } else {
      btnZoomReset.title = key
        ? `当前 ${percent}%，点一下恢复 100%（${key}）`
        : `当前 ${percent}%，点一下恢复 100%`;
    }
  }

  function tip(key: string, label: string): HTMLElement {
    return h('span', { class: 'status-tip' }, [h('kbd', null, key), h('span', null, label)]);
  }

  function syncTipsVisibility(): void {
    if (statusHelpEl) statusHelpEl.hidden = tipsHidden;
    if (btnTipsClose) btnTipsClose.hidden = tipsHidden;
    if (btnTipsShow) btnTipsShow.hidden = !tipsHidden;
  }

  function renderStatusTips(): void {
    syncTipsVisibility();
    if (!statusHelpEl || tipsHidden) return;

    clear(statusHelpEl);

    const addAfter = shortcutText('node.addAfter');
    const addChild = shortcutText('node.addChild');
    const del = shortcutText('node.delete');
    const moveUp = shortcutText('node.moveUp');
    const moveDown = shortcutText('node.moveDown');
    const clearSel = shortcutText('selection.clear');

    const selCount = store.selectedIds().length;
    const items: HTMLElement[] = [];

    if (selCount >= 2) {
      items.push(tip('拖拽', '批量移动'));
      if (moveUp && moveDown) {
        items.push(tip(`${moveUp}/${moveDown}`, '同级排序'));
      }
      if (del) {
        items.push(tip(del, '批量删除'));
      }
      if (clearSel) {
        items.push(tip(clearSel, '取消选择'));
      }
    } else if (selCount === 1) {
      if (addAfter) {
        items.push(tip(addAfter, '新增同级'));
      }
      if (addChild) {
        items.push(tip(addChild, '新增子级'));
      }
      items.push(tip('双击', '重命名'));
      items.push(tip('拖拽', '移动排序'));
      if (del) {
        items.push(tip(del, '删除'));
      }
    } else {
      items.push(tip('点击', '选中节点'));
      items.push(tip('Ctrl+点击', '多选'));
      items.push(tip('Alt+悬停', '插入节点'));
      items.push(tip('右键', '菜单'));
    }

    for (const item of items) {
      statusHelpEl.appendChild(item);
    }
  }

  function syncShortcutTitles(): void {
    if (btnNew) btnNew.title = withShortcut('新建项目', 'project.new');
    if (btnOpen) btnOpen.title = withShortcut('打开本地项目', 'project.open');
    if (btnSave) btnSave.title = withShortcut('保存', 'project.save');
    if (btnFileSave) btnFileSave.title = withShortcut('保存', 'project.save');
    if (btnSaveAs) btnSaveAs.title = withShortcut('另存为', 'project.saveAs');
    if (btnDrafts) {
      btnDrafts.title = withShortcut(
        '草稿列表：保存当前为草稿、恢复或删除草稿',
        'drafts.open'
      );
    }
    if (btnSearch) btnSearch.title = withShortcut('搜索节点', 'search.open');
    if (searchKbdHint) {
      const searchSc = shortcutText('search.open');
      searchKbdHint.textContent = searchSc;
      searchKbdHint.hidden = !searchSc;
    }
    if (fileMenuPopover) {
      fileMenuPopover
        .querySelectorAll<HTMLElement>('.popover-shortcut[data-sc]')
        .forEach((el) => {
          const actionId = el.dataset.sc as ShortcutActionId | undefined;
          const text = actionId ? shortcutText(actionId) : '';
          el.textContent = text;
          el.hidden = !text;
        });
    }
    if (btnZoomIn) btnZoomIn.title = withShortcut('放大', 'zoom.in');
    if (btnZoomOut) btnZoomOut.title = withShortcut('缩小', 'zoom.out');
    if (btnPrint) btnPrint.title = withShortcut('生成打印视图', 'print.open');
    if (btnHelp) btnHelp.title = withShortcut('功能介绍与界面布局', 'help.open');
    syncUndoRedoTitles();
    syncZoomLabel();
    renderStatusTips();
  }

  function renderToolbar(): void {
    if (btnUndo) btnUndo.disabled = !lastInfo.canUndo;
    if (btnRedo) btnRedo.disabled = !lastInfo.canRedo;

    const view = store.viewState.view;
    if (btnVertical) {
      btnVertical.classList.toggle('is-active', view === 'vertical');
      btnVertical.setAttribute('aria-pressed', String(view === 'vertical'));
    }
    if (btnHorizontal) {
      btnHorizontal.classList.toggle('is-active', view === 'horizontal');
      btnHorizontal.setAttribute('aria-pressed', String(view === 'horizontal'));
    }
    if (btnFishbone) {
      btnFishbone.classList.toggle('is-active', view === 'fishbone');
      btnFishbone.setAttribute('aria-pressed', String(view === 'fishbone'));
    }

    const allowed = allowedConnectorsForView(view);
    const activeConnector = effectiveConnectorForView(view, store.viewState.connector);
    if (selConnector) {
      selConnector.value = activeConnector;
      for (let i = 0; i < selConnector.options.length; i++) {
        const option = selConnector.options[i]!;
        const opt = option.value as ConnectorStyleId;
        const isAllowed = allowed.includes(opt);
        option.disabled = allowed.length > 0 && !isAllowed;
        option.hidden = allowed.length > 0 && !isAllowed;
      }
    }
    if (viewMenuPopover) {
      const grid = viewMenuPopover.querySelector<HTMLElement>('.connector-grid');
      const fixedNote = viewMenuPopover.querySelector<HTMLElement>('#connector-fixed-note');
      if (allowed.length === 0) {
        if (grid) grid.hidden = true;
        if (fixedNote) {
          fixedNote.textContent = '鱼骨斜折线（鱼骨图固定样式）';
          fixedNote.hidden = false;
        }
      } else {
        if (grid) grid.hidden = false;
        if (fixedNote) fixedNote.hidden = true;
        viewMenuPopover
          .querySelectorAll<HTMLButtonElement>('[data-connector-opt]')
          .forEach((btn) => {
            const opt = btn.dataset.connectorOpt as ConnectorStyleId | undefined;
            const isAllowed = Boolean(opt && allowed.includes(opt));
            btn.hidden = !isAllowed;
            btn.disabled = !isAllowed;
            const active = isAllowed && opt === activeConnector;
            btn.classList.toggle('is-active', active);
            btn.setAttribute('aria-pressed', String(active));
          });
      }
    }

    const theme = getNodeTheme(store.viewState.theme);
    if (currentThemeLabel) {
      currentThemeLabel.textContent = theme.label;
    }
    if (currentThemeDots) {
      clear(currentThemeDots);
      for (const color of theme.colors.slice(0, 6)) {
        currentThemeDots.appendChild(
          h('span', { class: 'theme-dot', style: { background: color } })
        );
      }
    }

    const favCount = store.favoriteAxisIds().length;
    if (btnFavorites) {
      btnFavorites.classList.toggle('has-favorites', favCount > 0);
    }
    if (favoritesCountEl) {
      favoritesCountEl.textContent = String(favCount);
      favoritesCountEl.hidden = favCount === 0;
    }

    const autoSaveOn = getAutoSaveEnabled ? getAutoSaveEnabled() : true;
    if (btnAutoSaveToggle) {
      btnAutoSaveToggle.setAttribute('aria-checked', String(autoSaveOn));
      btnAutoSaveToggle.classList.toggle('is-checked', autoSaveOn);
    }
    if (autoSaveCheckMark) {
      autoSaveCheckMark.style.visibility = autoSaveOn ? 'visible' : 'hidden';
    }
    if (draftsAutoBadge) {
      draftsAutoBadge.hidden = !(getHasAutoDraft ? getHasAutoDraft() : false);
    }

    const fileName = getFileName();
    if (projectNameEl && !renamingProjectTitle) {
      projectNameEl.textContent = store.project.meta.title || '未命名项目';
      projectNameEl.title = fileName
        ? `当前文件：${fileName}（点击修改项目名称）`
        : '尚未保存到文件（点击修改项目名称）';
    }
    const neverSaved =
      !lastInfo.dirty && !store.lastSavedAt && !fileName && store.lastSavedKind !== 'draft';
    if (projectDirtyDotEl) {
      projectDirtyDotEl.classList.toggle('is-dirty', Boolean(lastInfo.dirty));
      projectDirtyDotEl.classList.toggle('is-unsaved', neverSaved);
      projectDirtyDotEl.title = lastInfo.dirty
        ? '有未保存的修改'
        : neverSaved
          ? '尚未保存到文件'
          : '已保存';
    }
    if (mobileDockPanelBtn) {
      const selCount = store.selectedIds().length;
      mobileDockPanelBtn.textContent = selCount > 0 ? `属性 · ${selCount}` : '属性';
      mobileDockPanelBtn.classList.toggle('has-selection', selCount > 0);
    }

    syncUndoRedoTitles();
    syncZoomLabel();
  }

  function renderStatus(): void {
    if (!statusEl) return;

    const project = store.project;
    const page = store.activePage();
    const axisCount = project.pages.reduce((sum, p) => sum + p.axes.length, 0);
    const missingCount = assets.missingIds(project).length;

    const parts: string[] = [
      `${project.pages.length} 页`,
      `${axisCount} 条时间轴`,
      `${store.nodeCount()} 个节点`,
      `本页 ${page.axes.length} 条轴`,
    ];

    if (missingCount > 0) {
      parts.push(`${missingCount} 个素材未关联`);
    }

    const savedAt = formatTime(store.lastSavedAt);
    const fileName = getFileName();
    const neverSaved =
      !lastInfo.dirty && !store.lastSavedAt && !fileName && store.lastSavedKind !== 'draft';
    if (lastInfo.dirty) {
      parts.push('已修改，尚未保存');
      if (savedAt) {
        parts.push(
          `${store.lastSavedKind === 'draft' ? '上次存为草稿于 ' : '上次保存于 '}${savedAt}`
        );
      }
    } else if (store.lastSavedKind === 'draft') {
      parts.push('已保存为草稿');
      if (savedAt) {
        parts.push(`草稿保存于 ${savedAt}`);
      }
    } else if (neverSaved) {
      parts.push('尚未保存');
    } else {
      parts.push('已保存');
      if (savedAt) {
        parts.push(`上次保存于 ${savedAt}`);
      }
    }

    const draftHint = getDraftSavedHint?.();
    if (draftHint) {
      parts.push(draftHint);
    }

    if (fileName) {
      parts.push(fileName);
    }

    statusEl.textContent = parts.join(' · ');
    statusEl.classList.toggle('is-dirty', Boolean(lastInfo.dirty));
  }

  function render(info?: StoreChangeInfo): void {
    if (info) {
      lastInfo = info;
    } else {
      lastInfo = {
        canUndo: store.canUndo(),
        canRedo: store.canRedo(),
        dirty: store.isDirty(),
        undoLabel: lastInfo.canUndo ? lastInfo.undoLabel : '',
        redoLabel: lastInfo.canRedo ? lastInfo.redoLabel : '',
      };
    }

    renderToolbar();
    renderStatus();
    renderStatusTips();
  }

  function onCloseTipsClick(): void {
    tipsHidden = true;
    saveTipsHidden(true);
    syncTipsVisibility();
  }

  function onShowTipsClick(): void {
    tipsHidden = false;
    saveTipsHidden(false);
    renderStatusTips();
  }

  function startProjectRename(): void {
    if (!projectNameEl || renamingProjectTitle) return;
    renamingProjectTitle = true;
    const current = store.project.meta.title || '未命名项目';
    const input = h('input', {
      class: 'project-name-input',
      type: 'text',
      value: current,
      'aria-label': '项目名称',
    }) as HTMLInputElement;

    clear(projectNameEl);
    projectNameEl.appendChild(input);
    input.focus();
    input.select();

    let finished = false;
    const finish = (commit: boolean): void => {
      if (finished) return;
      finished = true;
      renamingProjectTitle = false;
      if (commit) {
        const nextTitle = input.value.trim() || '未命名项目';
        if (nextTitle !== current) {
          store.setProjectTitle(nextTitle, 'action');
        }
      }
      renderToolbar();
    };

    input.addEventListener('keydown', (ev: KeyboardEvent) => {
      if (ev.isComposing || ev.keyCode === 229) return;
      if (ev.key === 'Enter') {
        ev.preventDefault();
        finish(true);
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        finish(false);
      }
    });
    input.addEventListener('blur', () => finish(true));
  }

  function onProjectNameClick(): void {
    startProjectRename();
  }

  function onProjectNameKeyDown(ev: KeyboardEvent): void {
    if (renamingProjectTitle) return;
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      startProjectRename();
    }
  }

  projectNameEl?.addEventListener('click', onProjectNameClick);
  projectNameEl?.addEventListener('keydown', onProjectNameKeyDown);
  btnTipsClose?.addEventListener('click', onCloseTipsClick);
  btnTipsShow?.addEventListener('click', onShowTipsClick);

  syncShortcutTitles();

  function destroy(): void {
    projectNameEl?.removeEventListener('click', onProjectNameClick);
    projectNameEl?.removeEventListener('keydown', onProjectNameKeyDown);
    btnTipsClose?.removeEventListener('click', onCloseTipsClick);
    btnTipsShow?.removeEventListener('click', onShowTipsClick);
  }

  return { render, syncShortcutTitles, destroy };
}
