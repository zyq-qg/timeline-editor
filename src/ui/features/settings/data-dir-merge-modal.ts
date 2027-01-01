/* 「合并数据目录…」向导弹窗：将多处用户数据目录（settings.json / projects.json / drafts / knowledge / fonts）
 * 无损汇总到一处目标目录（推荐程序根目录），合并前自动备份目标原有核心文件。 */

import {
  inspectDataDir,
  mergeDataDirectories,
  type DataDirMergeReport,
  type DataDirSummary,
} from '../../../platform/data-dir-merge.ts';
import type { DirectoryHandleLike } from '../../../platform/fsio.ts';
import { clear, h } from '../../dom.ts';
import type { DialogApi, ToastApi } from '../../types.ts';
import type { WorkspaceManager } from './workspace.ts';

export interface DataDirMergeModalOptions {
  workspace: WorkspaceManager;
  dialog: DialogApi;
  toast: ToastApi;
  /** 合并完成后回调（当目标目录即当前工作空间或用户切换为目标目录时，刷新字体/注册表/知识库） */
  onMerged?: (target: FileSystemDirectoryHandle, report: DataDirMergeReport) => Promise<void> | void;
}

export interface DataDirMergeModalApi {
  open(): Promise<DataDirMergeReport | null>;
}

interface PickedDirItem {
  handle: FileSystemDirectoryHandle;
  summary: DataDirSummary;
}

function getErrorName(err: unknown): string {
  if (err && typeof err === 'object' && 'name' in err) {
    return String((err as { name?: unknown }).name ?? '');
  }
  return '';
}

function formatSummaryLine(s: DataDirSummary): string {
  const parts: string[] = [];
  parts.push(s.hasSettings ? '含设置' : '无设置');
  parts.push(`${s.projectCount} 个项目`);
  parts.push(`${s.draftCount} 份草稿`);
  parts.push(`${s.knowledgeNodeCount} 条资料`);
  parts.push(`${s.fontFileCount} 个字体`);
  return parts.join(' · ');
}

function getDirPicker():
  | ((opts?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>)
  | null {
  const g = globalThis as unknown as {
    showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
  };
  return typeof g.showDirectoryPicker === 'function' ? g.showDirectoryPicker : null;
}

export function createDataDirMergeModal(opts: DataDirMergeModalOptions): DataDirMergeModalApi {
  const { workspace, dialog, toast, onMerged } = opts;

  async function pickOne(mode: 'read' | 'readwrite'): Promise<PickedDirItem | null> {
    const picker = getDirPicker();
    if (!picker) {
      toast.show('当前浏览器不支持选择本地文件夹，请使用 Chrome 或 Edge', { kind: 'warn' });
      return null;
    }
    try {
      const handle = await picker({ mode });
      if (typeof handle.name === 'string' && handle.name.trim().toLowerCase() === 'dist') {
        toast.show('请勿选择 dist 子目录，请选择上一级程序根目录或独立数据目录', { kind: 'warn' });
        return null;
      }
      const summary = await inspectDataDir(handle as unknown as DirectoryHandleLike);
      return { handle, summary };
    } catch (err) {
      if (getErrorName(err) === 'AbortError') return null;
      const msg = err instanceof Error ? err.message : String(err);
      toast.show(`读取目录失败：${msg}`, { kind: 'error' });
      return null;
    }
  }

  async function open(): Promise<DataDirMergeReport | null> {
    if (!getDirPicker()) {
      await dialog.alert({
        title: '合并数据目录',
        message: '当前浏览器不支持目录读写 API，请在 Chrome 或 Edge 中使用数据目录合并功能。',
      });
      return null;
    }

    let target: PickedDirItem | null = null;
    const currentHandle = workspace.getHandle();
    if (currentHandle) {
      try {
        const summary = await inspectDataDir(currentHandle as unknown as DirectoryHandleLike);
        target = { handle: currentHandle, summary };
      } catch {
        target = null;
      }
    }

    const sources: PickedDirItem[] = [];
    // -1 表示使用目标目录的 settings.json；0..n-1 表示使用对应来源目录的 settings.json
    let settingsChoiceIndex = target?.summary.hasSettings ? -1 : 0;
    let switchAfterMerge = !workspace.isServerManaged;
    const resultBox: { report: DataDirMergeReport | null } = { report: null };
    let busy = false;

    const rootEl = h('div', { class: 'data-merge-body' });
    const targetBox = h('div', { class: 'data-merge-section' });
    const sourcesBox = h('div', { class: 'data-merge-section' });
    const settingsBox = h('div', { class: 'data-merge-section' });
    const switchBox = h('div', { class: 'data-merge-section' });
    const statusLine = h('div', { class: 'data-merge-status', role: 'status' }, '');

    const intro = h(
      'p',
      { class: 'dialog-hint data-merge-intro' },
      '将分散在多处的用户数据（settings.json、projects.json、drafts、knowledge、fonts）无损合并至一处。合并前会自动把目标目录原有配置备份到 _merge_backup/，所有来源目录仅读取、绝不修改或删除。'
    );

    rootEl.appendChild(intro);
    rootEl.appendChild(targetBox);
    rootEl.appendChild(sourcesBox);
    rootEl.appendChild(settingsBox);
    rootEl.appendChild(switchBox);
    rootEl.appendChild(statusLine);

    function syncChoiceBounds(): void {
      if (settingsChoiceIndex >= sources.length) {
        settingsChoiceIndex = target?.summary.hasSettings ? -1 : sources.length > 0 ? 0 : -1;
      }
      if (settingsChoiceIndex === -1 && target && !target.summary.hasSettings) {
        const firstWithSettings = sources.findIndex((s) => s.summary.hasSettings);
        if (firstWithSettings >= 0) settingsChoiceIndex = firstWithSettings;
      }
    }

    function renderAll(): void {
      syncChoiceBounds();

      // 1. 目标目录区
      clear(targetBox);
      const targetHead = h('div', { class: 'data-merge-head' }, [
        h('strong', null, '1. 合并目标目录（推荐程序根目录）'),
        h(
          'button',
          {
            class: 'btn btn-small',
            type: 'button',
            'data-action': 'merge-pick-target',
            disabled: busy,
            onClick: () => {
              void pickOne('readwrite').then((picked) => {
                if (!picked) return;
                target = picked;
                renderAll();
              });
            },
          },
          target ? '更换目标目录…' : '选择目标目录…'
        ),
      ]);
      targetBox.appendChild(targetHead);

      if (target) {
        const badgeText = target.summary.isAppRoot ? '程序根目录' : '外部数据目录';
        targetBox.appendChild(
          h('div', { class: 'data-merge-card' }, [
            h('div', { class: 'data-merge-card-title' }, [
              h('span', null, target.summary.name),
              h(
                'span',
                {
                  class: `data-merge-badge ${target.summary.isAppRoot ? 'is-root' : 'is-ext'}`,
                },
                badgeText
              ),
            ]),
            h('div', { class: 'data-merge-card-meta' }, formatSummaryLine(target.summary)),
            !target.summary.isAppRoot
              ? h(
                  'div',
                  { class: 'data-merge-card-tip' },
                  '提示：如果本项目已下载到本地，更推荐选择程序根目录作为目标，以便与局域网协作服务共用同一份数据。'
                )
              : null,
          ])
        );
      } else {
        targetBox.appendChild(
          h('div', { class: 'data-merge-empty' }, '尚未选择目标目录，请点击右上角选择要汇总到的目标文件夹。')
        );
      }

      // 2. 来源目录列表
      clear(sourcesBox);
      sourcesBox.appendChild(
        h('div', { class: 'data-merge-head' }, [
          h('strong', null, `2. 待合并的来源目录（已添加 ${sources.length} 个，只读不删）`),
          h(
            'button',
            {
              class: 'btn btn-small',
              type: 'button',
              'data-action': 'merge-add-source',
              disabled: busy,
              onClick: () => {
                void pickOne('read').then((picked) => {
                  if (!picked) return;
                  if (target && picked.handle === target.handle) {
                    toast.show('该目录与目标目录相同，无需重复添加', { kind: 'warn' });
                    return;
                  }
                  if (sources.some((s) => s.handle === picked.handle)) {
                    toast.show('该来源目录已在列表中', { kind: 'warn' });
                    return;
                  }
                  sources.push(picked);
                  renderAll();
                });
              },
            },
            '添加来源目录…'
          ),
        ])
      );

      if (sources.length === 0) {
        sourcesBox.appendChild(
          h('div', { class: 'data-merge-empty' }, '请至少添加 1 个来源目录（例如此前在静态页中绑定的程序外目录）。')
        );
      } else {
        const list = h('div', { class: 'data-merge-list' });
        sources.forEach((src, idx) => {
          list.appendChild(
            h('div', { class: 'data-merge-card' }, [
              h('div', { class: 'data-merge-card-row' }, [
                h('div', { class: 'data-merge-card-info' }, [
                  h('div', { class: 'data-merge-card-title' }, [
                    h('span', null, src.summary.name),
                    h(
                      'span',
                      {
                        class: `data-merge-badge ${src.summary.isAppRoot ? 'is-root' : 'is-ext'}`,
                      },
                      src.summary.isAppRoot ? '程序根目录' : '外部数据目录'
                    ),
                  ]),
                  h('div', { class: 'data-merge-card-meta' }, formatSummaryLine(src.summary)),
                ]),
                h(
                  'button',
                  {
                    class: 'btn btn-small',
                    type: 'button',
                    disabled: busy,
                    onClick: () => {
                      sources.splice(idx, 1);
                      renderAll();
                    },
                  },
                  '移除'
                ),
              ]),
            ])
          );
        });
        sourcesBox.appendChild(list);
      }

      // 3. settings.json 单选
      clear(settingsBox);
      settingsBox.appendChild(
        h('div', { class: 'data-merge-head' }, [
          h('strong', null, '3. 最终保留哪份 settings.json（快捷键、排版角色与偏好，单选）'),
        ])
      );
      const radioGroup = h('div', { class: 'data-merge-radios' });
      const candidates: Array<{ idx: number; label: string; hasFile: boolean }> = [];
      if (target) {
        candidates.push({
          idx: -1,
          label: `目标目录：${target.summary.name}${target.summary.hasSettings ? '' : '（无 settings.json，将用默认配置）'}`,
          hasFile: target.summary.hasSettings,
        });
      }
      sources.forEach((src, i) => {
        candidates.push({
          idx: i,
          label: `来源目录：${src.summary.name}${src.summary.hasSettings ? '' : '（无 settings.json，将用默认配置）'}`,
          hasFile: src.summary.hasSettings,
        });
      });

      if (candidates.length === 0) {
        radioGroup.appendChild(h('div', { class: 'data-merge-empty' }, '选择目标与来源目录后可在此指定最终配置。'));
      } else {
        for (const c of candidates) {
          const checked = settingsChoiceIndex === c.idx;
          radioGroup.appendChild(
            h('label', { class: 'data-merge-radio-row' }, [
              h('input', {
                type: 'radio',
                name: 'data-merge-settings-choice',
                value: String(c.idx),
                checked,
                disabled: busy,
                onChange: () => {
                  settingsChoiceIndex = c.idx;
                },
              }),
              h('span', null, c.label),
            ])
          );
        }
      }
      settingsBox.appendChild(radioGroup);

      // 4. 合并后是否切换工作空间
      clear(switchBox);
      if (!workspace.isServerManaged) {
        switchBox.appendChild(
          h('label', { class: 'data-merge-radio-row' }, [
            h('input', {
              type: 'checkbox',
              checked: switchAfterMerge,
              disabled: busy,
              onChange: (ev: Event) => {
                switchAfterMerge = (ev.target as HTMLInputElement).checked;
              },
            }),
            h('span', null, '合并完成后立即将目标目录设为当前数据目录并重新加载配置'),
          ])
        );
      }
    }

    renderAll();

    await dialog.open({
      title: '合并数据目录',
      wide: true,
      content: rootEl,
      actions: [
        { label: '取消', value: 'cancel' },
        { label: '开始合并', value: 'merge', primary: true },
      ],
      onAction: async (val) => {
        if (val !== 'merge') return undefined;
        if (!target) {
          statusLine.textContent = '请先选择一个合并目标目录。';
          return false;
        }
        if (sources.length === 0) {
          statusLine.textContent = '请至少添加一个来源数据目录。';
          return false;
        }
        if (busy) return false;
        busy = true;
        statusLine.textContent = '正在备份目标目录并执行无损合并…';
        renderAll();
        try {
          const report = await mergeDataDirectories({
            target: target.handle as unknown as DirectoryHandleLike,
            sources: sources.map((s) => s.handle as unknown as DirectoryHandleLike),
            settingsChoiceIndex,
          });
          resultBox.report = report;
          if (switchAfterMerge && !workspace.isServerManaged) {
            await workspace.bindDirectory(target.handle, { skipGuidance: true });
          } else if (workspace.getHandle() === target.handle) {
            await workspace.readFromRoot({ create: false });
          }
          await onMerged?.(target.handle, report);
          return undefined;
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          statusLine.textContent = `合并失败：${msg}`;
          toast.show(`合并数据目录失败：${msg}`, { kind: 'error' });
          return false;
        } finally {
          busy = false;
          renderAll();
        }
      },
    });

    if (resultBox.report) {
      const r = resultBox.report;
      const lines = [
        `目标原有文件已备份至：${r.backupDirName}`,
        `配置（settings.json）：已采用「${r.settingsSourceName}」`,
        `项目列表（projects.json）：合并后共 ${r.projects.total} 项（新增 ${r.projects.added}，更新 ${r.projects.updated}）`,
        `草稿（drafts/）：复制 ${r.drafts.copied} 份，冲突重命名保留 ${r.drafts.renamed} 份，跳过重复 ${r.drafts.skippedDuplicates} 份，写回备份 ${r.drafts.backupsCopied} 份`,
        `知识库（knowledge/）：新增分类 ${r.knowledge.categoriesAdded} 个，合入节点 ${r.knowledge.nodesAdded} 个（跳过重复 ${r.knowledge.nodesSkippedDuplicates}），素材复制 ${r.knowledge.assetsCopied} / 去重 ${r.knowledge.assetsDeduped}`,
        `字体库（fonts/）：复制 ${r.fonts.copied} 个，去重 ${r.fonts.deduped} 个，自动登记进设置 ${r.fonts.registeredInSettings} 个`,
      ];
      if (r.warnings.length > 0) {
        lines.push('', '注意事项：', ...r.warnings.map((w) => `· ${w}`));
      }
      await dialog.alert({
        title: '数据目录合并完成',
        message: lines.join('\n'),
      });
    }

    return resultBox.report;
  }

  return { open };
}
