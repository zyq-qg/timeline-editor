import {
  CONNECTOR_STYLES,
  DEFAULT_TYPOGRAPHY,
  NODE_THEMES,
  SHORTCUT_ACTIONS,
  SHORTCUT_BY_ID,
  TYPOGRAPHY_ROLES,
  TYPOGRAPHY_ROLE_LABELS,
  VIEW_ORIENTATIONS,
  comboFromEvent,
  defaultShortcutBindings,
  formatCombo,
  getNodeTheme,
  isModifierKey,
  isRiskyShortcut,
  MAX_MULTI_WINDOWS_HARD,
  MAX_SPLIT_PANES_HARD,
  recommendedMultiWindowCap,
  recommendedSplitMaxPanes,
  setOwn,
  validateShortcutBinding,
  type AssetStoragePolicy,
  type AuthPromptPolicy,
  type ConnectorStyleId,
  type NodeThemeId,
  type PreferencesSettings,
  type ShortcutActionId,
  type ShortcutBindings,
  type TypographyRole,
  type ViewOrientation,
} from '../../../core/index.ts';
import { clear, h } from '../../dom.ts';
import type { DialogApi, ToastApi } from '../../types.ts';
import {
  fontFamilyOf,
  formatFontBytes,
  type FontsRuntime,
} from './fonts-runtime.ts';
import type { WorkspaceManager } from './workspace.ts';

export type SettingsTab = 'shortcuts' | 'general' | 'fonts';

export interface SettingsModalOptions {
  workspace: WorkspaceManager;
  fonts: FontsRuntime;
  dialog: DialogApi;
  toast: ToastApi;
  /** 快捷键修改保存后回调（用于刷新顶栏按钮 title 与帮助页） */
  onShortcutsChanged?: (bindings: ShortcutBindings) => void;
  /** 打开「合并数据目录…」向导回调 */
  onOpenMergeDataDirs?: () => Promise<void> | void;
}

export interface SettingsModalApi {
  open(opts?: { tab?: SettingsTab }): Promise<void>;
  switchTab(tab: SettingsTab): void;
  readonly isOpen: boolean;
}

const ROLE_META: Readonly<Record<TypographyRole, { label: string; hint: string }>> = {
  ui: { label: TYPOGRAPHY_ROLE_LABELS.ui, hint: '顶栏、页面标签、属性面板、弹窗、菜单等界面文字' },
  title: { label: TYPOGRAPHY_ROLE_LABELS.title, hint: '节点标题、时间轴标题、打印标题' },
  body: { label: TYPOGRAPHY_ROLE_LABELS.body, hint: '节点正文；画布、打印 / PDF、PNG 同步生效' },
  time: { label: TYPOGRAPHY_ROLE_LABELS.time, hint: '节点上的时刻标签；画布、打印 / PDF、PNG 同步生效' },
};

const WEIGHT_OPTIONS: readonly number[] = [100, 200, 300, 400, 500, 600, 700, 800, 900];

function getErrorName(err: unknown): string {
  if (err && typeof err === 'object' && 'name' in err) {
    return String((err as { name?: unknown }).name ?? '');
  }
  return '';
}

function getErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err ?? '操作失败');
}

function bindingText(combo: string | null | undefined): string {
  if (!combo) return '未绑定';
  return formatCombo(combo);
}

/** 创建顶栏「设置」弹窗（快捷键 + 字体双分页） */
export function createSettingsModal(opts: SettingsModalOptions): SettingsModalApi {
  const { workspace, fonts, dialog, toast, onShortcutsChanged, onOpenMergeDataDirs } = opts;

  let boxRef: HTMLElement | null = null;
  let workspaceBar: HTMLElement | null = null;
  let tabsEl: HTMLElement | null = null;
  let panelEl: HTMLElement | null = null;
  let statusEl: HTMLElement | null = null;
  let rowsEl: HTMLElement | null = null;
  let fontTabEl: HTMLElement | null = null;
  let fontListEl: HTMLElement | null = null;
  let fontRolesEl: HTMLElement | null = null;
  let fontStatusEl: HTMLElement | null = null;
  let uploadBtn: HTMLButtonElement | null = null;
  let uploadInput: HTMLInputElement | null = null;
  let resetTypoBtnRef: HTMLButtonElement | null = null;
  let uploadLocalBtn: HTMLButtonElement | null = null;
  let uploadLocalInput: HTMLInputElement | null = null;
  let generalStatusEl: HTMLElement | null = null;
  let generalTabEl: HTMLElement | null = null;

  let activeTab: SettingsTab = 'shortcuts';
  let capturingId: ShortcutActionId | null = null;
  let captureHandler: ((ev: KeyboardEvent) => void) | null = null;
  let unsubWorkspace: (() => void) | null = null;
  let unsubFonts: (() => void) | null = null;

  function isReady(): boolean {
    return workspace.status === 'ready';
  }

  function setShortcutStatus(text: string, kind: '' | 'ok' | 'warn' | 'error' = ''): void {
    if (!statusEl) return;
    statusEl.textContent = text;
    statusEl.className = `shortcut-status${kind ? ` is-${kind}` : ''}`;
  }

  function setFontStatus(text: string, kind: '' | 'ok' | 'warn' | 'error' = ''): void {
    if (!fontStatusEl) return;
    fontStatusEl.textContent = text;
    fontStatusEl.className = `font-status${kind ? ` is-${kind}` : ''}`;
  }

  async function ensureWorkspace(): Promise<boolean> {
    if (isReady()) return true;
    try {
      if (!workspace.getHandle()) {
        await workspace.bindRoot();
      } else {
        await workspace.authorize();
      }
      return isReady();
    } catch (err) {
      if (getErrorName(err) !== 'AbortError') {
        const msg = getErrorMessage(err);
        if (msg) toast.show(msg, { kind: 'warn' });
      }
      return false;
    }
  }

  function stopCapture(): void {
    capturingId = null;
    if (captureHandler) {
      window.removeEventListener('keydown', captureHandler, true);
      captureHandler = null;
    }
  }

  function renderWorkspaceBar(): void {
    if (!workspaceBar) return;
    clear(workspaceBar);

    const st = workspace.status;
    const rootLabel = workspace.rootName ? `「${workspace.rootName}」` : '';
    let text = '';
    let btn: { label: string; primary?: boolean; onClick: () => void } | null = null;

    if (workspace.isServerManaged && st === 'ready') {
      text = '已自动连接服务端程序根目录 · 与离线模式共用根目录 settings.json 与 fonts/';
      workspaceBar.className = 'settings-workspace is-ready';
    } else if (st === 'ready') {
      text = workspace.isAppRoot
        ? `已绑定数据目录${rootLabel}（程序根目录）· 与局域网协作共用配置与数据`
        : `已绑定外部数据目录${rootLabel}（非程序根目录）· 如已下载本地，建议改选程序根目录或合并数据`;
      workspaceBar.className = workspace.isAppRoot
        ? 'settings-workspace is-ready'
        : 'settings-workspace is-warn';
      btn = {
        label: '更改目录…',
        onClick: () => {
          void workspace
            .bindRoot()
            .then(() => {
              renderWorkspaceBar();
              if (activeTab === 'fonts') renderFontsAll();
            })
            .catch((err) => {
              if (getErrorName(err) !== 'AbortError') {
                const msg = getErrorMessage(err);
                if (msg) toast.show(msg, { kind: 'warn' });
              }
            });
        },
      };
    } else if (st === 'unbound') {
      text = '尚未绑定数据目录（推荐选择程序根目录）：快捷键、字体、项目列表与知识库将保存在该目录';
      btn = {
        label: '选择数据目录',
        primary: true,
        onClick: () => {
          void ensureWorkspace().then(() => {
            renderWorkspaceBar();
            if (activeTab === 'fonts') renderFontsAll();
          });
        },
      };
      workspaceBar.className = 'settings-workspace is-warn';
    } else if (st === 'pending' || st === 'denied') {
      text = `数据目录待授权${rootLabel}：点击重新授权后读取与保存本地配置`;
      btn = {
        label: '重新授权',
        primary: true,
        onClick: () => {
          void ensureWorkspace().then(() => {
            renderWorkspaceBar();
            if (activeTab === 'fonts') renderFontsAll();
          });
        },
      };
      workspaceBar.className = 'settings-workspace is-warn';
    } else {
      text = `数据目录不可用：${workspace.error || '无法读取数据目录'}`;
      btn = {
        label: workspace.getHandle() ? '重试' : '选择数据目录',
        primary: true,
        onClick: () => {
          void ensureWorkspace().then(() => {
            renderWorkspaceBar();
            if (activeTab === 'fonts') renderFontsAll();
          });
        },
      };
      workspaceBar.className = 'settings-workspace is-error';
    }

    workspaceBar.appendChild(h('span', { class: 'settings-workspace-text' }, text));
    const actionsEl = h('div', { class: 'settings-workspace-actions' });
    if (onOpenMergeDataDirs) {
      actionsEl.appendChild(
        h(
          'button',
          {
            class: 'btn btn-small',
            type: 'button',
            'data-action': 'workspace-merge',
            onClick: () => {
              void Promise.resolve(onOpenMergeDataDirs()).then(() => {
                renderWorkspaceBar();
                if (activeTab === 'fonts') renderFontsAll();
              });
            },
          },
          '合并数据目录…'
        )
      );
    }
    if (btn) {
      actionsEl.appendChild(
        h(
          'button',
          {
            class: `btn btn-small${btn.primary ? ' btn-primary' : ''}`,
            type: 'button',
            'data-action': 'workspace-bind',
            onClick: btn.onClick,
          },
          btn.label
        )
      );
    }
    if (actionsEl.childNodes.length > 0) {
      workspaceBar.appendChild(actionsEl);
    }
  }

  /* ---------------- 快捷键分页 ---------------- */

  async function applyShortcutChanges(
    mutator: (shortcuts: ShortcutBindings) => void,
    successText: string
  ): Promise<boolean> {
    const saved = await workspace.saveSettings((draft) => {
      mutator(draft.shortcuts);
    });
    renderWorkspaceBar();
    renderShortcutRows();
    if (!saved) {
      setShortcutStatus(workspace.error || '未授权访问应用根目录，修改未保存', 'error');
      return false;
    }
    setShortcutStatus(successText, 'ok');
    onShortcutsChanged?.(workspace.getSettings().shortcuts);
    return true;
  }

  async function applySingleBinding(actionId: ShortcutActionId, combo: string | null): Promise<boolean> {
    const label = SHORTCUT_BY_ID[actionId].label;
    return applyShortcutChanges(
      (shortcuts) => {
        setOwn(shortcuts as Record<string, string | null>, actionId, combo);
      },
      `已保存：${label} → ${combo ? formatCombo(combo) : '未绑定'}`
    );
  }

  function startCapture(actionId: ShortcutActionId): void {
    stopCapture();
    capturingId = actionId;
    setShortcutStatus(`正在录制「${SHORTCUT_BY_ID[actionId].label}」：请按下新的快捷键，Esc 取消。`);
    renderShortcutRows();

    captureHandler = (ev: KeyboardEvent) => {
      if (ev.isComposing || ev.keyCode === 229) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      if (ev.key === 'Escape' && !ev.ctrlKey && !ev.altKey && !ev.shiftKey && !ev.metaKey) {
        stopCapture();
        renderShortcutRows();
        setShortcutStatus('已取消录制');
        return;
      }
      if (isModifierKey(ev.key)) return;
      const combo = comboFromEvent(ev);
      if (!combo) return;

      const targetId = capturingId;
      stopCapture();
      renderShortcutRows();
      if (!targetId) return;

      const currentBindings = workspace.getSettings().shortcuts;
      const result = validateShortcutBinding(targetId, combo, currentBindings);
      if (!result.ok) {
        if (result.code === 'conflict' && result.conflictAction && result.combo) {
          const otherDef = SHORTCUT_BY_ID[result.conflictAction];
          const conflictCombo = result.combo;
          void dialog
            .confirm({
              title: '快捷键冲突',
              message: `${formatCombo(conflictCombo)} 已被「${otherDef.label}」使用。替换后「${otherDef.label}」将变为未绑定。`,
              okLabel: '替换',
              cancelLabel: '取消',
            })
            .then((confirmed) => {
              if (!confirmed) {
                setShortcutStatus(`未修改：与「${otherDef.label}」冲突`, 'error');
                return;
              }
              void applyShortcutChanges(
                (shortcuts) => {
                  setOwn(shortcuts as Record<string, string | null>, otherDef.id, null);
                  setOwn(shortcuts as Record<string, string | null>, targetId, conflictCombo);
                },
                `已替换并保存：${SHORTCUT_BY_ID[targetId].label} → ${formatCombo(conflictCombo)}；「${otherDef.label}」已清除`
              );
            });
          return;
        }
        setShortcutStatus(result.message, 'error');
        toast.show(result.message, { kind: 'warn' });
        return;
      }

      const savedCombo = result.combo;
      void applySingleBinding(targetId, savedCombo).then((ok) => {
        if (ok && result.risky && savedCombo) {
          setShortcutStatus(
            `${formatCombo(savedCombo)} 已保存；但 Chrome / Edge 可能把它保留给浏览器自身，如按了没反应请改绑其它组合。`,
            'warn'
          );
        }
      });
    };

    window.addEventListener('keydown', captureHandler, true);
  }

  function renderShortcutRows(): void {
    if (!rowsEl) return;
    clear(rowsEl);

    const bindings = workspace.getSettings().shortcuts;
    const groups: readonly {
      id: 'global' | 'canvas';
      title: string;
      hint: string;
    }[] = [
      {
        id: 'global',
        title: `全局命令（${SHORTCUT_ACTIONS.filter((a) => a.group === 'global').length} 项）`,
        hint: '12 项非编辑命令在输入框内可用；6 项编辑命令让位原生文本编辑；Ctrl+N / Ctrl+R 可能被浏览器占用。',
      },
      {
        id: 'canvas',
        title: `画布编辑命令（${SHORTCUT_ACTIONS.filter((a) => a.group === 'canvas').length} 项）`,
        hint: '只在画布上或选中节点时生效，可以设成单键；在输入框里打字不会触发。',
      },
    ];

    for (const group of groups) {
      const list = h('ul', { class: 'shortcut-list' });
      const items = SHORTCUT_ACTIONS.filter((a) => a.group === group.id);

      for (const action of items) {
        const combo = bindings[action.id];
        const isCap = capturingId === action.id;
        const risky = Boolean(combo && isRiskyShortcut(combo));

        const keyBtn = h(
          'button',
          {
            class: `shortcut-key${isCap ? ' is-capturing' : ''}${!combo ? ' is-unbound' : ''}`,
            type: 'button',
            'data-shortcut-key': action.id,
            title: isCap ? '按下新的快捷键；Esc 取消' : '点击后按下新快捷键',
            onClick: () => {
              if (isCap) {
                stopCapture();
                renderShortcutRows();
                return;
              }
              void ensureWorkspace().then((ok) => {
                if (!ok) {
                  renderWorkspaceBar();
                  return;
                }
                startCapture(action.id);
              });
            },
          },
          isCap ? '请按下新快捷键…' : bindingText(combo)
        );

        const clearBtn = h(
          'button',
          {
            class: 'btn btn-small',
            type: 'button',
            'data-shortcut-clear': action.id,
            title: '清除这个命令的快捷键',
            onClick: () => {
              stopCapture();
              void ensureWorkspace().then((ok) => {
                if (!ok) {
                  renderWorkspaceBar();
                  return;
                }
                void applySingleBinding(action.id, null);
              });
            },
          },
          '清除'
        );

        const resetBtn = h(
          'button',
          {
            class: 'btn btn-small',
            type: 'button',
            'data-shortcut-reset': action.id,
            title: '恢复这个命令的默认快捷键',
            onClick: () => {
              stopCapture();
              void ensureWorkspace().then((ok) => {
                if (!ok) {
                  renderWorkspaceBar();
                  return;
                }
                const conflictCheck = validateShortcutBinding(
                  action.id,
                  action.defaultKey,
                  workspace.getSettings().shortcuts
                );
                if (!conflictCheck.ok && conflictCheck.code === 'conflict' && conflictCheck.conflictAction) {
                  const other = SHORTCUT_BY_ID[conflictCheck.conflictAction];
                  void dialog
                    .confirm({
                      title: '快捷键冲突',
                      message: `默认快捷键 ${formatCombo(action.defaultKey)} 已被「${other.label}」使用。替换后「${other.label}」将变为未绑定。`,
                      okLabel: '替换',
                      cancelLabel: '取消',
                    })
                    .then((yes) => {
                      if (!yes) return;
                      void applyShortcutChanges(
                        (shortcuts) => {
                          setOwn(shortcuts as Record<string, string | null>, other.id, null);
                          setOwn(shortcuts as Record<string, string | null>, action.id, action.defaultKey);
                        },
                        `已恢复默认：${action.label} → ${formatCombo(action.defaultKey)}；「${other.label}」已清除`
                      );
                    });
                  return;
                }
                void applySingleBinding(action.id, action.defaultKey);
              });
            },
          },
          '默认'
        );

        list.appendChild(
          h(
            'li',
            {
              class: `shortcut-row${isCap ? ' is-capturing' : ''}`,
              'data-action': action.id,
            },
            [
              h('div', { class: 'shortcut-info' }, [
                h('div', { class: 'shortcut-name' }, [
                  h('span', null, action.label),
                  risky
                    ? h(
                        'span',
                        {
                          class: 'shortcut-risk',
                          title: 'Chrome / Edge 可能把这个组合留给浏览器自身，导致页面收不到按键',
                        },
                        '浏览器可能占用'
                      )
                    : null,
                ]),
                h('div', { class: 'shortcut-desc' }, action.desc),
              ]),
              h('div', { class: 'shortcut-controls' }, [keyBtn, clearBtn, resetBtn]),
            ]
          )
        );
      }

      rowsEl.appendChild(
        h('section', { class: 'shortcut-group', 'data-group': group.id }, [
          h('div', { class: 'shortcut-group-head' }, [
            h('h3', { class: 'shortcut-group-title' }, group.title),
            h('span', { class: 'shortcut-group-hint' }, group.hint),
          ]),
          list,
        ])
      );
    }
  }

  function buildShortcutsTab(): HTMLElement {
    statusEl = h('div', { class: 'shortcut-status', role: 'status', 'aria-live': 'polite' });
    rowsEl = h('div', { class: 'shortcut-groups' });

    const resetAllBtn = h(
      'button',
      {
        class: 'btn btn-small',
        type: 'button',
        'data-action': 'shortcuts-reset-all',
        title: '把所有命令的快捷键恢复为默认值',
        onClick: () => {
          stopCapture();
          void ensureWorkspace().then(async (ok) => {
            if (!ok) {
              renderWorkspaceBar();
              return;
            }
            const yes = await dialog.confirm({
              title: '全部恢复默认',
              message: '确定把所有快捷键恢复为默认值吗？自定义的绑定会被覆盖。',
              okLabel: '恢复默认',
              cancelLabel: '取消',
            });
            if (!yes) return;
            await applyShortcutChanges((shortcuts) => {
              const defaults = defaultShortcutBindings();
              for (const action of SHORTCUT_ACTIONS) {
                setOwn(
                  shortcuts as Record<string, string | null>,
                  action.id,
                  defaults[action.id]
                );
              }
            }, '已全部恢复默认并保存');
          });
        },
      },
      '全部恢复默认'
    );

    const wrap = h('div', { class: 'settings-tab-body', 'data-tab': 'shortcuts' }, [
      h(
        'p',
        { class: 'dialog-hint settings-lead' },
        '快捷键属于应用级配置，保存在应用根目录的 settings.json，所有项目共用，不会写进项目文件。点击按键后直接按下新的组合；Esc 取消。'
      ),
      rowsEl,
      h('div', { class: 'settings-foot' }, [resetAllBtn, statusEl]),
    ]);

    renderShortcutRows();
    return wrap;
  }

  /* ---------------- 字体分页 ---------------- */

  function roleUsesOfFont(fontId: string): string[] {
    return TYPOGRAPHY_ROLES.filter(
      (role) => fonts.getEffectiveRoleConfig(role).fontId === fontId
    ).map((role) => ROLE_META[role].label);
  }

  function renderFontList(): void {
    if (!fontListEl) return;
    clear(fontListEl);

    const sharedEntries = workspace.getSettings().fonts;
    const localEntries = fonts.localFonts;
    const allEntries = [
      ...sharedEntries.map((entry) => ({ entry, isLocal: false })),
      ...localEntries.map((entry) => ({ entry, isLocal: true })),
    ];
    if (allEntries.length === 0) {
      fontListEl.appendChild(
        h(
          'div',
          { class: 'font-empty' },
          '还没有上传字体。点击「上传字体」添加到应用根目录 fonts/（局域网共享），或点击「选择本机字体」仅在当前设备使用（不上传服务端）。'
        )
      );
      return;
    }

    const ul = h('ul', { class: 'font-list' });
    const ready = isReady();

    for (const { entry, isLocal } of allEntries) {
      const st = fonts.getStatus(entry.id);
      const stateText =
        st.state === 'loaded'
          ? isLocal
            ? '仅本机 · 已加载'
            : '已加载'
          : st.state === 'missing'
            ? `无法加载：${st.error}`
            : '加载中…';
      const stateClass =
        st.state === 'loaded' ? 'is-ok' : st.state === 'missing' ? 'is-error' : '';
      const used = roleUsesOfFont(entry.id);
      const previewFamily =
        st.state === 'loaded' ? `"${fontFamilyOf(entry.id)}", var(--font)` : 'var(--font)';
      const canEditEntry = isLocal || ready;

      const nameInput = h('input', {
        class: 'input font-name-input',
        type: 'text',
        value: entry.name,
        maxlength: '60',
        disabled: !canEditEntry,
        'data-font-rename': entry.id,
        'aria-label': '字体显示名称',
        title: '修改显示名称后按回车或点别处保存',
        onChange: (ev: Event) => {
          const input = ev.currentTarget as HTMLInputElement;
          const next = input.value.trim();
          if (!next) {
            input.value = entry.name;
            setFontStatus('字体名称不能为空', 'error');
            return;
          }
          if (next === entry.name) return;
          void fonts
            .renameFont(entry.id, next)
            .then((ok) => {
              if (!ok) {
                input.value = entry.name;
                setFontStatus('未授权访问应用根目录，修改未保存', 'error');
                return;
              }
              setFontStatus(`已重命名字体为「${next}」并保存`, 'ok');
              renderFontsAll();
            })
            .catch((err) => {
              input.value = entry.name;
              const msg = getErrorMessage(err);
              setFontStatus(msg, 'error');
              toast.show(msg, { kind: 'warn' });
            });
        },
        onKeyDown: (ev: KeyboardEvent) => {
          if (ev.key === 'Enter') {
            ev.preventDefault();
            (ev.currentTarget as HTMLInputElement).blur();
          }
          ev.stopPropagation();
        },
      });

      const delBtn = h(
        'button',
        {
          class: 'btn btn-small btn-danger',
          type: 'button',
          disabled: !canEditEntry,
          'data-font-delete': entry.id,
          title: isLocal ? '仅从当前浏览器移除此本机字体缓存' : '从应用根目录 fonts/ 删除这个字体文件',
          onClick: () => {
            void dialog
              .confirm({
                title: isLocal ? '移除本机字体' : '删除字体',
                message: isLocal
                  ? `移除本机字体「${entry.name}」？\n仅清理当前浏览器缓存，不会影响你磁盘上的原字体文件。`
                  : `删除字体「${entry.name}」？\n字体文件会从应用根目录 fonts/ 移除；正在使用它的排版角色会回退到默认系统字体（保留字号、字重与行高）。`,
                okLabel: isLocal ? '移除' : '删除',
                cancelLabel: '取消',
                danger: true,
              })
              .then(async (ok) => {
                if (!ok) return;
                const deleted = await fonts.deleteFont(entry.id);
                if (!deleted) {
                  setFontStatus('未授权访问应用根目录，修改未保存', 'error');
                  return;
                }
                setFontStatus(`已${isLocal ? '移除本机' : '删除'}字体「${entry.name}」`, 'ok');
                renderFontsAll();
              });
          },
        },
        isLocal ? '移除' : '删除'
      );

      ul.appendChild(
        h('li', { class: `font-item${isLocal ? ' is-local-font' : ''}`, 'data-font-id': entry.id }, [
          h('div', { class: 'font-item-main' }, [
            h('div', { class: 'font-preview-line', style: { fontFamily: previewFamily } }, '时间轴 Aa 123'),
            h('div', { class: 'font-name-row' }, [
              nameInput,
              h(
                'span',
                {
                  class: `font-state${stateClass ? ` ${stateClass}` : ''}`,
                  'data-font-state': entry.id,
                },
                stateText
              ),
            ]),
            h('div', { class: 'font-meta' }, [
              `${entry.file} · ${entry.format.toUpperCase()} · ${formatFontBytes(entry.size)}${isLocal ? ' · 仅当前设备' : ''}`,
              used.length > 0 ? h('span', { class: 'font-used' }, `使用中：${used.join(' / ')}`) : null,
            ]),
          ]),
          h('div', { class: 'font-item-actions' }, [delBtn]),
        ])
      );
    }

    fontListEl.appendChild(ul);
  }

  function isEditingFontControl(): boolean {
    const active = document.activeElement;
    return Boolean(
      active &&
        fontTabEl?.contains(active) &&
        /INPUT|SELECT|TEXTAREA/.test(active.tagName)
    );
  }

  function refreshFontsAfterRoleChange(): void {
    // 异步保存返回时始终刷新字体列表的「使用中」徽章，但避免销毁用户正在聚焦输入的控件
    renderFontList();
    if (!isEditingFontControl()) {
      renderFontRoles();
    }
  }

  function renderFontRoles(): void {
    if (!fontRolesEl) return;
    clear(fontRolesEl);

    const currentSettings = workspace.getSettings();
    const fontEntries = currentSettings.fonts;
    const localEntries = fonts.localFonts;
    const ready = isReady();
    const canPickFont = ready || localEntries.length > 0;

    for (const role of TYPOGRAPHY_ROLES) {
      const cfg = fonts.getEffectiveRoleConfig(role);
      const meta = ROLE_META[role];

      const fontSelect = h(
        'select',
        {
          class: 'select typo-input',
          disabled: !canPickFont,
          'data-role-font': role,
          onChange: (ev: Event) => {
            const select = ev.currentTarget as HTMLSelectElement;
            void fonts.setRole(role, { fontId: select.value }).then((ok) => {
              if (!ok) {
                setFontStatus('未授权访问应用根目录，修改未保存', 'error');
                refreshFontsAfterRoleChange();
                return;
              }
              const isLocal = fonts.isLocalFont(select.value);
              setFontStatus(
                isLocal
                  ? `已为当前设备应用本机字体（${meta.label}，未上传服务端）`
                  : `已保存排版设置：${meta.label}字体`,
                'ok'
              );
              refreshFontsAfterRoleChange();
            });
          },
        },
        [
          h('option', { value: '' }, '默认系统字体'),
          ...fontEntries.map((f) => {
            const st = fonts.getStatus(f.id);
            const suffix = st.state === 'missing' ? '（无法加载）' : '';
            return h('option', { value: f.id }, f.name + suffix);
          }),
          ...localEntries.map((f) => {
            const st = fonts.getStatus(f.id);
            const suffix = st.state === 'missing' ? '（本机·无法加载）' : '（本机）';
            return h('option', { value: f.id }, f.name + suffix);
          }),
        ]
      ) as HTMLSelectElement;
      fontSelect.value = cfg.fontId || '';
      if (fontSelect.value !== (cfg.fontId || '')) {
        fontSelect.value = '';
      }

      const sizeInput = h('input', {
        class: 'input typo-input',
        type: 'number',
        min: 8,
        max: 72,
        step: 0.5,
        value: String(cfg.size),
        disabled: !ready,
        'data-role-size': role,
        onChange: (ev: Event) => {
          const input = ev.currentTarget as HTMLInputElement;
          const v = Number(input.value);
          const currentSize = workspace.getSettings().typography.roles[role]?.size ?? cfg.size;
          if (!Number.isFinite(v) || v < 8 || v > 72) {
            input.value = String(currentSize);
            setFontStatus('字号需在 8–72 px 之间', 'error');
            return;
          }
          void fonts.setRole(role, { size: v }).then((ok) => {
            if (!ok) {
              setFontStatus('未授权访问应用根目录，修改未保存', 'error');
              refreshFontsAfterRoleChange();
              return;
            }
            setFontStatus(`已保存排版设置：${meta.label}字号`, 'ok');
            refreshFontsAfterRoleChange();
          });
        },
        onKeyDown: (ev: KeyboardEvent) => {
          ev.stopPropagation();
          if (ev.key === 'Enter') (ev.currentTarget as HTMLInputElement).blur();
        },
      });

      const weightChoices = WEIGHT_OPTIONS.includes(cfg.weight)
        ? WEIGHT_OPTIONS
        : [...WEIGHT_OPTIONS, cfg.weight].sort((a, b) => a - b);
      const weightSelect = h(
        'select',
        {
          class: 'select typo-input',
          disabled: !ready,
          'data-role-weight': role,
          onChange: (ev: Event) => {
            const select = ev.currentTarget as HTMLSelectElement;
            void fonts.setRole(role, { weight: Number(select.value) }).then((ok) => {
              if (!ok) {
                setFontStatus('未授权访问应用根目录，修改未保存', 'error');
                refreshFontsAfterRoleChange();
                return;
              }
              setFontStatus(`已保存排版设置：${meta.label}字重`, 'ok');
              refreshFontsAfterRoleChange();
            });
          },
        },
        weightChoices.map((w) => h('option', { value: String(w) }, String(w)))
      ) as HTMLSelectElement;
      weightSelect.value = String(cfg.weight);

      const lineInput = h('input', {
        class: 'input typo-input',
        type: 'number',
        min: 1,
        max: 3,
        step: 0.05,
        value: String(cfg.lineHeight),
        disabled: !ready,
        'data-role-line': role,
        onChange: (ev: Event) => {
          const input = ev.currentTarget as HTMLInputElement;
          const v = Number(input.value);
          const currentLine =
            workspace.getSettings().typography.roles[role]?.lineHeight ?? cfg.lineHeight;
          if (!Number.isFinite(v) || v < 1 || v > 3) {
            input.value = String(currentLine);
            setFontStatus('行高需在 1–3 之间', 'error');
            return;
          }
          void fonts.setRole(role, { lineHeight: v }).then((ok) => {
            if (!ok) {
              setFontStatus('未授权访问应用根目录，修改未保存', 'error');
              refreshFontsAfterRoleChange();
              return;
            }
            setFontStatus(`已保存排版设置：${meta.label}行高`, 'ok');
            refreshFontsAfterRoleChange();
          });
        },
        onKeyDown: (ev: KeyboardEvent) => {
          ev.stopPropagation();
          if (ev.key === 'Enter') (ev.currentTarget as HTMLInputElement).blur();
        },
      });

      const resetRoleBtn = h(
        'button',
        {
          class: 'btn btn-small',
          type: 'button',
          disabled: !ready,
          'data-role-reset': role,
          title: `将「${meta.label}」排版恢复为默认值`,
          onClick: () => {
            void fonts.resetRole(role).then((ok) => {
              if (!ok) {
                setFontStatus('未授权访问应用根目录，修改未保存', 'error');
                return;
              }
              setFontStatus(`已恢复「${meta.label}」默认排版`, 'ok');
              renderFontsAll();
            });
          },
        },
        '恢复默认'
      );

      fontRolesEl.appendChild(
        h('div', { class: 'typo-role', 'data-role': role }, [
          h('div', { class: 'typo-role-head' }, [
            h('strong', { class: 'typo-role-name' }, meta.label),
            h('span', { class: 'typo-role-hint' }, meta.hint),
            resetRoleBtn,
          ]),
          h('div', { class: 'typo-grid' }, [
            h('label', { class: 'typo-field is-wide' }, [h('span', null, '字体'), fontSelect]),
            h('label', { class: 'typo-field' }, [h('span', null, '字号 px'), sizeInput]),
            h('label', { class: 'typo-field' }, [h('span', null, '字重'), weightSelect]),
            h('label', { class: 'typo-field' }, [h('span', null, '行高'), lineInput]),
          ]),
        ])
      );
    }
  }

  function renderFontsAll(): void {
    if (!fontTabEl) return;
    const ready = isReady();
    if (uploadBtn) uploadBtn.disabled = !ready;
    if (uploadInput) uploadInput.disabled = !ready;
    if (resetTypoBtnRef) resetTypoBtnRef.disabled = !ready;
    renderFontList();
    renderFontRoles();
    const sample = fontTabEl.querySelector('.typo-sample');
    if (sample) sample.classList.toggle('is-disabled', !ready);
  }

  async function handleFontFiles(files: readonly File[]): Promise<void> {
    if (files.length === 0) return;
    if (!isReady()) {
      const ok = await ensureWorkspace();
      renderWorkspaceBar();
      if (!ok) {
        setFontStatus('未授权访问应用根目录，修改未保存', 'error');
        return;
      }
    }
    setFontStatus('正在上传并校验字体…');
    const res = await fonts.uploadFiles(files);
    const parts: string[] = [];
    if (res.added.length > 0) {
      parts.push(`已上传 ${res.added.length} 个字体：${res.added.map((f) => f.name).join('、')}`);
    }
    if (res.skipped.length > 0) {
      parts.push(
        `跳过 ${res.skipped.length} 个（${res.skipped.map((x) => `${x.name}：${x.reason}`).join('；')}）`
      );
    }
    if (res.errors.length > 0) {
      parts.push(
        `失败 ${res.errors.length} 个（${res.errors.map((x) => `${x.name}：${x.reason}`).join('；')}）`
      );
    }
    const kind = res.errors.length > 0 ? 'error' : res.skipped.length > 0 ? 'warn' : 'ok';
    setFontStatus(parts.join('；') || '没有可上传的字体', kind);
    if (res.added.length > 0) {
      toast.show(`已上传 ${res.added.length} 个字体并保存到 fonts/`, {
        kind: res.skipped.length > 0 || res.errors.length > 0 ? 'warn' : 'info',
      });
    }
    renderFontsAll();
  }

  async function handleLocalFontFiles(files: readonly File[]): Promise<void> {
    if (files.length === 0) return;
    setFontStatus('正在加载本机字体（仅当前设备，不上传服务端）…');
    const res = await fonts.uploadLocalFiles(files);
    const parts: string[] = [];
    if (res.added.length > 0) {
      parts.push(`已载入 ${res.added.length} 个本机字体：${res.added.map((f) => f.name).join('、')}`);
    }
    if (res.skipped.length > 0) {
      parts.push(
        `跳过 ${res.skipped.length} 个（${res.skipped.map((x) => `${x.name}：${x.reason}`).join('；')}）`
      );
    }
    if (res.errors.length > 0) {
      parts.push(
        `失败 ${res.errors.length} 个（${res.errors.map((x) => `${x.name}：${x.reason}`).join('；')}）`
      );
    }
    const kind = res.errors.length > 0 ? 'error' : res.skipped.length > 0 ? 'warn' : 'ok';
    setFontStatus(parts.join('；') || '没有可加载的本机字体', kind);
    if (res.added.length > 0) {
      toast.show(`已载入 ${res.added.length} 个本机字体（仅当前设备生效）`, {
        kind: res.skipped.length > 0 || res.errors.length > 0 ? 'warn' : 'info',
      });
    }
    renderFontsAll();
  }

  function buildFontsTab(): HTMLElement {
    uploadInput = h('input', {
      type: 'file',
      class: 'font-upload-input',
      multiple: true,
      accept: '.woff2,.woff,.ttf,.otf,font/woff2,font/woff,font/ttf,font/otf',
      'aria-label': '选择字体文件',
      onChange: (ev: Event) => {
        const input = ev.currentTarget as HTMLInputElement;
        const files = Array.from(input.files ?? []);
        input.value = '';
        void handleFontFiles(files);
      },
    }) as HTMLInputElement;
    uploadInput.style.display = 'none';

    uploadLocalInput = h('input', {
      type: 'file',
      class: 'font-upload-local-input',
      multiple: true,
      accept: '.woff2,.woff,.ttf,.otf,font/woff2,font/woff,font/ttf,font/otf',
      'aria-label': '选择本机字体文件（仅当前设备）',
      onChange: (ev: Event) => {
        const input = ev.currentTarget as HTMLInputElement;
        const files = Array.from(input.files ?? []);
        input.value = '';
        void handleLocalFontFiles(files);
      },
    }) as HTMLInputElement;
    uploadLocalInput.style.display = 'none';

    uploadBtn = h(
      'button',
      {
        class: 'btn btn-primary',
        type: 'button',
        disabled: !isReady(),
        'data-action': 'font-upload',
        title: '上传 woff2 / woff / ttf / otf 字体文件到应用根目录 fonts/',
        onClick: () => {
          if (isReady()) {
            uploadInput?.click();
          } else {
            void ensureWorkspace().then((ok) => {
              renderWorkspaceBar();
              renderFontsAll();
              if (ok) uploadInput?.click();
            });
          }
        },
      },
      '上传字体'
    ) as HTMLButtonElement;

    uploadLocalBtn = h(
      'button',
      {
        class: 'btn',
        type: 'button',
        'data-action': 'font-upload-local',
        title: '直接选择当前设备的本地字体文件，仅在本机浏览器生效，绝不上传至服务端',
        onClick: () => {
          uploadLocalInput?.click();
        },
      },
      '选择本机字体'
    ) as HTMLButtonElement;

    fontStatusEl = h('div', { class: 'font-status', role: 'status', 'aria-live': 'polite' });
    fontListEl = h('div', { class: 'font-list-box' });
    fontRolesEl = h('div', { class: 'typo-roles' });

    const resetTypoBtn = h(
      'button',
      {
        class: 'btn btn-small',
        type: 'button',
        disabled: !isReady(),
        'data-action': 'typography-reset',
        onClick: () => {
          void dialog
            .confirm({
              title: '恢复默认排版',
              message: '确定把界面、标题、正文、时刻四个角色的字体、字号、字重、行高全部恢复默认吗？',
              okLabel: '恢复默认',
              cancelLabel: '取消',
            })
            .then(async (ok) => {
              if (!ok) return;
              const saved = await fonts.resetTypography();
              if (!saved) {
                setFontStatus('未授权访问应用根目录，修改未保存', 'error');
                return;
              }
              setFontStatus('已恢复默认排版并保存', 'ok');
              renderFontsAll();
            });
        },
      },
      '恢复默认排版'
    ) as HTMLButtonElement;
    resetTypoBtnRef = resetTypoBtn;

    fontTabEl = h('div', { class: 'settings-tab-body font-tab', 'data-tab': 'fonts' }, [
      h(
        'p',
        { class: 'dialog-hint settings-lead' },
        '「上传字体」保存到应用根目录 fonts/（局域网多设备自动共享并带缓存）；远程设备也可点「选择本机字体」选用当前设备本地字体，仅在本机生效、不上传服务端。'
      ),
      h('section', { class: 'font-section' }, [
        h('div', { class: 'font-section-head' }, [
          h('h3', { class: 'font-section-title' }, '全局字体库'),
          h('div', { class: 'font-section-actions' }, [uploadLocalBtn, uploadLocalInput, uploadBtn, uploadInput]),
        ]),
        fontListEl,
      ]),
      fontStatusEl,
      h('section', { class: 'font-section' }, [
        h('div', { class: 'font-section-head' }, [
          h('h3', { class: 'font-section-title' }, '排版设置'),
          resetTypoBtn,
        ]),
        h('div', { class: 'typo-sample' }, [
          h('div', { class: 'typo-sample-title' }, '标题示例：产品发布里程碑'),
          h(
            'div',
            { class: 'typo-sample-body' },
            '正文示例：按顺序梳理关键事件、人物与素材，保存为本地项目并输出打印视图。'
          ),
          h('div', { class: 'typo-sample-time' }, '2026-12-19 09:30 · 时刻示例'),
        ]),
        fontRolesEl,
      ]),
    ]);

    renderFontsAll();
    return fontTabEl;
  }

  /* ---------------- 常规与默认视图分页 ---------------- */

  function setGeneralStatus(text: string, kind: '' | 'ok' | 'warn' | 'error' = ''): void {
    if (!generalStatusEl) return;
    generalStatusEl.textContent = text;
    generalStatusEl.className = `general-status${kind ? ` is-${kind}` : ''}`;
  }

  function connectorHintForView(view: ViewOrientation): string {
    if (view === 'horizontal') {
      return '横向视图使用圆角折线或直角折线（若默认选了其他样式，新建横向项目时将自动使用圆角折线）。';
    }
    if (view === 'fishbone') {
      return '鱼骨图使用固定的鱼骨斜折线样式。';
    }
    return '纵向视图支持全部 4 种连接线样式。';
  }

  function renderThemeSwatches(container: HTMLElement, themeId: NodeThemeId): void {
    clear(container);
    const theme = getNodeTheme(themeId);
    for (const color of theme.colors.slice(0, 6)) {
      container.appendChild(h('span', { class: 'theme-dot', style: { background: color } }));
    }
  }

  async function savePreferenceChange(
    mutator: (prefs: PreferencesSettings) => void,
    successText: string
  ): Promise<boolean> {
    const ok = await ensureWorkspace();
    if (!ok) {
      renderWorkspaceBar();
      setGeneralStatus('未授权访问应用根目录，修改未保存', 'error');
      return false;
    }
    const saved = await workspace.saveSettings((draft) => {
      mutator(draft.preferences);
    });
    renderWorkspaceBar();
    if (!saved) {
      setGeneralStatus(workspace.error || '未授权访问应用根目录，修改未保存', 'error');
      return false;
    }
    setGeneralStatus(successText, 'ok');
    return true;
  }

  function buildGeneralTab(): HTMLElement {
    const prefs = workspace.getSettings().preferences;
    generalStatusEl = h('div', { class: 'general-status', role: 'status', 'aria-live': 'polite' });

    const autoSaveCheck = h('input', {
      type: 'checkbox',
      'data-setting': 'auto-save',
      checked: prefs.autoSave !== false,
      onChange: (ev: Event) => {
        const input = ev.currentTarget as HTMLInputElement;
        const checked = input.checked;
        void savePreferenceChange(
          (p) => {
            p.autoSave = checked;
          },
          checked ? '已开启自动保存并写入 settings.json' : '已关闭自动保存并写入 settings.json'
        ).then((ok) => {
          if (!ok) input.checked = workspace.getSettings().preferences.autoSave !== false;
        });
      },
    }) as HTMLInputElement;

    const viewSelect = h(
      'select',
      {
        class: 'select general-select',
        'data-setting': 'default-view',
      },
      VIEW_ORIENTATIONS.map((v) => h('option', { value: v.id }, v.label))
    ) as HTMLSelectElement;
    viewSelect.value = prefs.defaultView;

    const connectorHintEl = h(
      'div',
      { class: 'general-hint' },
      connectorHintForView(prefs.defaultView)
    );

    viewSelect.addEventListener('change', () => {
      const nextView = viewSelect.value as ViewOrientation;
      connectorHintEl.textContent = connectorHintForView(nextView);
      void savePreferenceChange(
        (p) => {
          p.defaultView = nextView;
        },
        '已保存默认排列方向'
      ).then((ok) => {
        if (!ok) {
          const cur = workspace.getSettings().preferences.defaultView;
          viewSelect.value = cur;
          connectorHintEl.textContent = connectorHintForView(cur);
        }
      });
    });

    const connectorSelect = h(
      'select',
      {
        class: 'select general-select',
        'data-setting': 'default-connector',
      },
      CONNECTOR_STYLES.map((c) => h('option', { value: c.id }, c.label))
    ) as HTMLSelectElement;
    connectorSelect.value = prefs.defaultConnector;
    connectorSelect.addEventListener('change', () => {
      const nextConn = connectorSelect.value as ConnectorStyleId;
      void savePreferenceChange(
        (p) => {
          p.defaultConnector = nextConn;
        },
        '已保存默认连接线样式'
      ).then((ok) => {
        if (!ok) {
          connectorSelect.value = workspace.getSettings().preferences.defaultConnector;
        }
      });
    });

    const themeSwatches = h('span', { class: 'theme-dots general-theme-dots', 'aria-hidden': 'true' });
    renderThemeSwatches(themeSwatches, prefs.defaultTheme);

    const themeSelect = h(
      'select',
      {
        class: 'select general-select',
        'data-setting': 'default-theme',
      },
      NODE_THEMES.map((t) => h('option', { value: t.id }, t.label))
    ) as HTMLSelectElement;
    themeSelect.value = prefs.defaultTheme;
    themeSelect.addEventListener('change', () => {
      const nextTheme = themeSelect.value as NodeThemeId;
      renderThemeSwatches(themeSwatches, nextTheme);
      void savePreferenceChange(
        (p) => {
          p.defaultTheme = nextTheme;
        },
        '已保存默认颜色主题'
      ).then((ok) => {
        if (!ok) {
          const cur = workspace.getSettings().preferences.defaultTheme;
          themeSelect.value = cur;
          renderThemeSwatches(themeSwatches, cur);
        }
      });
    });

    const assetPolicySelect = h(
      'select',
      {
        class: 'select general-select',
        'data-setting': 'asset-storage-policy',
      },
      [
        h('option', { value: 'threshold' }, '按大小阈值自动分流（推荐）'),
        h('option', { value: 'ask' }, '每次导入时询问'),
        h('option', { value: 'copy' }, '始终复制到项目 assets/'),
        h('option', { value: 'link' }, '始终仅引用外部原文件'),
      ]
    ) as HTMLSelectElement;
    assetPolicySelect.value = prefs.assetStoragePolicy;

    const thresholdInput = h('input', {
      class: 'input general-threshold-input',
      type: 'number',
      min: 1,
      max: 2048,
      step: 1,
      value: String(prefs.assetThresholdMb),
      disabled: prefs.assetStoragePolicy !== 'threshold',
      'data-setting': 'asset-threshold-mb',
      'aria-label': '素材复制与引用分流阈值（MB）',
    }) as HTMLInputElement;

    const assetHintEl = h(
      'p',
      { class: 'general-hint' },
      '按阈值分流时：小于阈值的文件自动复制到项目 assets/（防丢图），大于等于阈值的大文件自动仅引用原文件（省磁盘空间、秒导入）。'
    );

    let prefSaveSeq = 0;
    assetPolicySelect.addEventListener('change', () => {
      const seq = ++prefSaveSeq;
      const nextPolicy = assetPolicySelect.value as AssetStoragePolicy;
      thresholdInput.disabled = nextPolicy !== 'threshold';
      void savePreferenceChange(
        (p) => {
          p.assetStoragePolicy = nextPolicy;
        },
        '已保存媒体素材存储方式'
      ).then((ok) => {
        if (!ok && seq === prefSaveSeq) {
          const cur = workspace.getSettings().preferences.assetStoragePolicy;
          assetPolicySelect.value = cur;
          thresholdInput.disabled = cur !== 'threshold';
        }
      });
    });

    thresholdInput.addEventListener('change', () => {
      const text = thresholdInput.value.trim();
      const num = Number(text);
      if (!text || !Number.isFinite(num)) {
        thresholdInput.value = String(workspace.getSettings().preferences.assetThresholdMb);
        setGeneralStatus('分流阈值请输入 1~2048 的数字，已恢复当前值', 'warn');
        return;
      }
      const seq = ++prefSaveSeq;
      const clamped = Math.max(1, Math.min(2048, Math.round(num)));
      thresholdInput.value = String(clamped);
      void savePreferenceChange(
        (p) => {
          p.assetThresholdMb = clamped;
        },
        `已保存分流阈值：${clamped} MB`
      ).then((ok) => {
        if (!ok && seq === prefSaveSeq) {
          thresholdInput.value = String(workspace.getSettings().preferences.assetThresholdMb);
        }
      });
    });

    const authPromptSelect = h(
      'select',
      {
        class: 'select general-select',
        'data-setting': 'auth-prompt-policy',
      },
      [
        h('option', { value: 'ondemand' }, '按需静默（重开用缓存直启，仅改设置时请求授权，推荐）'),
        h('option', { value: '24h' }, '24 小时内不再重复提示'),
        h('option', { value: '7d' }, '7 天内不再重复提示'),
        h('option', { value: '30d' }, '30 天内不再重复提示'),
        h('option', { value: 'always' }, '每次打开均提醒重新授权'),
      ]
    ) as HTMLSelectElement;
    authPromptSelect.value = prefs.authPromptPolicy;
    authPromptSelect.addEventListener('change', () => {
      const nextPolicy = authPromptSelect.value as AuthPromptPolicy;
      void savePreferenceChange(
        (p) => {
          p.authPromptPolicy = nextPolicy;
        },
        '已保存根目录授权提醒策略'
      ).then((ok) => {
        if (!ok) {
          authPromptSelect.value = workspace.getSettings().preferences.authPromptPolicy;
        }
      });
    });

    const autoSplitRec = recommendedSplitMaxPanes(window.innerWidth);
    const scr = window.screen as Screen & { isExtended?: boolean };
    const autoWinRec = recommendedMultiWindowCap(scr?.width ?? 1440, Boolean(scr?.isExtended));

    const splitCapSelect = h(
      'select',
      {
        class: 'select general-select',
        'data-setting': 'split-max-panes',
      },
      [
        h('option', { value: '0' }, `按屏幕宽度自动（当前推荐 ${autoSplitRec} 格）`),
        ...Array.from({ length: MAX_SPLIT_PANES_HARD }, (_, idx) => {
          const n = idx + 1;
          return h('option', { value: String(n) }, n === 1 ? '1 格（关闭分屏）' : `${n} 格`);
        }),
      ]
    ) as HTMLSelectElement;
    splitCapSelect.value = String(prefs.splitMaxPanes ?? 0);
    splitCapSelect.addEventListener('change', () => {
      const nextCap = Number(splitCapSelect.value);
      void savePreferenceChange(
        (p) => {
          p.splitMaxPanes = Number.isFinite(nextCap) ? nextCap : 0;
        },
        nextCap === 0 ? '已恢复按屏幕自动推荐分屏上限' : `已保存分屏窗格上限：${nextCap} 格`
      ).then((ok) => {
        if (!ok) {
          splitCapSelect.value = String(workspace.getSettings().preferences.splitMaxPanes ?? 0);
        }
      });
    });

    const winCapSelect = h(
      'select',
      {
        class: 'select general-select',
        'data-setting': 'multi-window-max-count',
      },
      [
        h('option', { value: '0' }, `按屏幕分辨率自动（当前推荐共 ${autoWinRec} 个窗口）`),
        ...Array.from({ length: MAX_MULTI_WINDOWS_HARD }, (_, idx) => {
          const n = idx + 1;
          return h('option', { value: String(n) }, n === 1 ? '仅主窗口（禁用新窗口）' : `最多共 ${n} 个窗口`);
        }),
      ]
    ) as HTMLSelectElement;
    winCapSelect.value = String(prefs.multiWindowMaxCount ?? 0);
    winCapSelect.addEventListener('change', () => {
      const nextCap = Number(winCapSelect.value);
      void savePreferenceChange(
        (p) => {
          p.multiWindowMaxCount = Number.isFinite(nextCap) ? nextCap : 0;
        },
        nextCap === 0 ? '已恢复按屏幕自动推荐窗口上限' : `已保存多窗口上限：共 ${nextCap} 个`
      ).then((ok) => {
        if (!ok) {
          winCapSelect.value = String(workspace.getSettings().preferences.multiWindowMaxCount ?? 0);
        }
      });
    });

    generalTabEl = h('div', { class: 'settings-tab-body general-tab', 'data-tab': 'general' }, [
      h(
        'p',
        { class: 'dialog-hint settings-lead' },
        '这些偏好保存在应用根目录的 settings.json，对所有新建项目与当前会话生效。'
      ),
      h('section', { class: 'general-section' }, [
        h('h3', { class: 'general-section-title' }, '自动保存与根目录授权'),
        h('label', { class: 'check general-check' }, [
          autoSaveCheck,
          h('span', null, '启用自动保存'),
        ]),
        h(
          'p',
          { class: 'general-hint' },
          '已打开本地项目文件夹且已授权写入时，改动会在停顿约 1.5 秒后自动写回 timeline.json；尚未保存为项目文件夹时，修改会自动存入「草稿列表」。'
        ),
        !workspace.isServerManaged
          ? h('div', { class: 'general-field', style: { marginTop: '10px' } }, [
              h('span', { class: 'general-field-label' }, '离线模式（file://）根目录授权提醒'),
              authPromptSelect,
              h(
                'p',
                { class: 'general-hint' },
                '浏览器关闭重开后会自动收回目录实时写入权。设为「按需静默」时，平时重开直接使用缓存配置零打扰，仅在你修改全局设置或上传字体时才请求一次授权。'
              ),
            ])
          : null,
      ]),
      h('section', { class: 'general-section' }, [
        h('h3', { class: 'general-section-title' }, '媒体素材存储策略'),
        h('div', { class: 'general-grid' }, [
          h('label', { class: 'general-field' }, [
            h('span', { class: 'general-field-label' }, '默认存储方式'),
            assetPolicySelect,
          ]),
          h('label', { class: 'general-field' }, [
            h('span', { class: 'general-field-label' }, '分流阈值（MB）'),
            thresholdInput,
          ]),
        ]),
        assetHintEl,
      ]),
      h('section', { class: 'general-section' }, [
        h('h3', { class: 'general-section-title' }, '新建项目默认视图'),
        h('div', { class: 'general-grid' }, [
          h('label', { class: 'general-field' }, [
            h('span', { class: 'general-field-label' }, '默认排列方向'),
            viewSelect,
          ]),
          h('label', { class: 'general-field' }, [
            h('span', { class: 'general-field-label' }, '默认连接线'),
            connectorSelect,
            connectorHintEl,
          ]),
          h('label', { class: 'general-field' }, [
            h('span', { class: 'general-field-label' }, '默认颜色主题'),
            h('div', { class: 'general-theme-row' }, [themeSelect, themeSwatches]),
          ]),
        ]),
      ]),
      h('section', { class: 'general-section' }, [
        h('h3', { class: 'general-section-title' }, '分屏视图与多窗口上限'),
        h('div', { class: 'general-grid' }, [
          h('label', { class: 'general-field' }, [
            h('span', { class: 'general-field-label' }, '分屏窗格上限'),
            splitCapSelect,
          ]),
          h('label', { class: 'general-field' }, [
            h('span', { class: 'general-field-label' }, '多窗口总数上限（含主窗口）'),
            winCapSelect,
          ]),
        ]),
        h(
          'p',
          { class: 'general-hint' },
          '默认按当前屏幕宽度与扩展屏自动推荐，也可手动指定 1～6；所有分屏与子窗口共享同一编辑状态与撤销栈。'
        ),
      ]),
      generalStatusEl,
    ]);

    return generalTabEl;
  }

  /* ---------------- 面板切换与生命周期 ---------------- */

  function renderPanel(): void {
    if (!panelEl) return;
    stopCapture();
    clear(panelEl);
    statusEl = null;
    rowsEl = null;
    fontTabEl = null;
    fontListEl = null;
    fontRolesEl = null;
    fontStatusEl = null;
    uploadBtn = null;
    uploadInput = null;
    uploadLocalBtn = null;
    uploadLocalInput = null;
    generalStatusEl = null;
    generalTabEl = null;

    if (activeTab === 'fonts') {
      panelEl.appendChild(buildFontsTab());
    } else if (activeTab === 'general') {
      panelEl.appendChild(buildGeneralTab());
    } else {
      panelEl.appendChild(buildShortcutsTab());
    }

    if (tabsEl) {
      tabsEl.querySelectorAll<HTMLButtonElement>('.settings-tab-btn').forEach((btn) => {
        const on = btn.dataset.tab === activeTab;
        btn.classList.toggle('is-active', on);
        btn.setAttribute('aria-selected', String(on));
      });
    }

    if (boxRef) {
      const titleEl = boxRef.querySelector('.dialog-title');
      if (titleEl) {
        titleEl.textContent =
          activeTab === 'fonts'
            ? '设置 · 字体'
            : activeTab === 'general'
              ? '设置 · 常规与默认视图'
              : '设置 · 快捷键';
      }
    }

    renderWorkspaceBar();
  }

  function switchTab(tab: SettingsTab): void {
    activeTab = tab === 'fonts' ? 'fonts' : tab === 'general' ? 'general' : 'shortcuts';
    renderPanel();
  }

  function cleanup(): void {
    stopCapture();
    boxRef = null;
    workspaceBar = null;
    tabsEl = null;
    panelEl = null;
    statusEl = null;
    rowsEl = null;
    fontTabEl = null;
    fontListEl = null;
    fontRolesEl = null;
    fontStatusEl = null;
    uploadBtn = null;
    uploadInput = null;
    uploadLocalBtn = null;
    uploadLocalInput = null;
    generalStatusEl = null;
    generalTabEl = null;
    unsubWorkspace?.();
    unsubWorkspace = null;
    unsubFonts?.();
    unsubFonts = null;
  }

  function open(openOpts: { tab?: SettingsTab } = {}): Promise<void> {
    if (boxRef) {
      if (openOpts.tab) switchTab(openOpts.tab);
      return Promise.resolve();
    }

    capturingId = null;
    activeTab =
      openOpts.tab === 'fonts' ? 'fonts' : openOpts.tab === 'general' ? 'general' : 'shortcuts';
    workspaceBar = h('div', { class: 'settings-workspace' });
    tabsEl = h('div', { class: 'settings-tabs', role: 'tablist', 'aria-label': '设置分类' }, [
      h(
        'button',
        {
          class: 'settings-tab-btn',
          type: 'button',
          role: 'tab',
          'data-tab': 'shortcuts',
          onClick: () => switchTab('shortcuts'),
        },
        '快捷键'
      ),
      h(
        'button',
        {
          class: 'settings-tab-btn',
          type: 'button',
          role: 'tab',
          'data-tab': 'general',
          onClick: () => switchTab('general'),
        },
        '常规与默认视图'
      ),
      h(
        'button',
        {
          class: 'settings-tab-btn',
          type: 'button',
          role: 'tab',
          'data-tab': 'fonts',
          onClick: () => switchTab('fonts'),
        },
        '字体'
      ),
    ]);
    panelEl = h('div', { class: 'settings-panel' });

    const content = h('div', { class: 'settings-wrap' }, [workspaceBar, tabsEl, panelEl]);

    unsubWorkspace = workspace.subscribe(() => {
      if (!boxRef) return;
      renderWorkspaceBar();
      if (activeTab === 'shortcuts') {
        renderShortcutRows();
      } else if (activeTab === 'fonts') {
        const active = document.activeElement;
        if (!active || !fontTabEl?.contains(active) || !/INPUT|SELECT|TEXTAREA/.test(active.tagName)) {
          renderFontsAll();
        }
      }
    });

    unsubFonts = fonts.subscribe(() => {
      if (!boxRef || activeTab !== 'fonts' || !fontTabEl) return;
      const active = document.activeElement;
      if (active && fontTabEl.contains(active) && /INPUT|SELECT|TEXTAREA/.test(active.tagName)) {
        return;
      }
      renderFontsAll();
    });

    return dialog
      .open<null>({
        title:
          activeTab === 'fonts'
            ? '设置 · 字体'
            : activeTab === 'general'
              ? '设置 · 常规与默认视图'
              : '设置 · 快捷键',
        className: 'dialog-settings',
        wide: true,
        content,
        actions: [{ label: '关闭', value: null, primary: true }],
        dismissValue: null,
        onOpen: (box) => {
          boxRef = box;
          renderPanel();
        },
      })
      .then(() => {
        cleanup();
      });
  }

  return {
    open,
    switchTab,
    get isOpen() {
      return boxRef !== null;
    },
  };
}
