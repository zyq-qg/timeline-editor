import { formatTime } from '../../../core/index.ts';
import type { DirectoryHandleLike } from '../../../platform/fsio.ts';
import type {
  ProjectRegistryApi,
  ProjectRegistryEntry,
} from '../../../platform/project-registry.ts';
import { clear, h } from '../../dom.ts';
import type { DialogApi, ToastApi } from '../../types.ts';

export interface ProjectListModalOptions {
  registry: ProjectRegistryApi;
  dialog: DialogApi;
  toast: ToastApi;
  getCurrentFolderName: () => string;
  getCurrentProjectId?: () => string;
  onOpenDirectory: (handle: DirectoryHandleLike, entry?: ProjectRegistryEntry) => Promise<boolean>;
  onBrowseLocal: () => Promise<boolean>;
  onNewProject: () => Promise<void>;
}

export interface ProjectListModalApi {
  open(): Promise<void>;
}

/**
 * 项目卡片列表弹窗：
 * 展示 `<应用根目录>/projects.json`（及 IndexedDB 句柄缓存）登记的所有散落项目文件夹，
 * 支持搜索过滤、一键切换打开、从列表移除（不删磁盘文件）、浏览其他文件夹与新建项目。
 */
export function createProjectListModal(opts: ProjectListModalOptions): ProjectListModalApi {
  const {
    registry,
    dialog,
    toast,
    getCurrentFolderName,
    getCurrentProjectId,
    onOpenDirectory,
    onBrowseLocal,
    onNewProject,
  } = opts;

  let isOpen = false;

  async function open(): Promise<void> {
    if (isOpen) return;
    isOpen = true;

    let entries = await registry.list();
    let keyword = '';
    const listBox = h('div', { class: 'project-list-body' });

    const renderList = (): void => {
      clear(listBox);
      const q = keyword.trim().toLowerCase();
      const currentName = getCurrentFolderName();
      const filtered = q
        ? entries.filter(
            (item) =>
              item.title.toLowerCase().includes(q) ||
              item.folderName.toLowerCase().includes(q) ||
              (item.diskPath ? item.diskPath.toLowerCase().includes(q) : false)
          )
        : entries;

      if (filtered.length === 0) {
        listBox.appendChild(
          h(
            'div',
            { class: 'project-list-empty' },
            entries.length === 0
              ? '还没有登记过本地项目文件夹。点击「浏览本地项目文件夹…」打开已有项目，或「新建空白项目」并在保存时选择目录。'
              : '没有匹配搜索关键词的项目。'
          )
        );
        return;
      }

      const grid = h('div', { class: 'project-card-grid', role: 'list' });
      const currentId = getCurrentProjectId?.() ?? '';
      for (const entry of filtered) {
        const isCurrent = currentId
          ? entry.id === currentId
          : Boolean(currentName && currentName === entry.folderName);
        const locationLabel = entry.diskPath || entry.folderName;
        const card = h(
          'article',
          {
            class: `project-card${isCurrent ? ' is-current' : ''}`,
            role: 'listitem',
            'data-project-id': entry.id,
          },
          [
            h('div', { class: 'project-card-head' }, [
              h('div', { class: 'project-card-title', title: entry.title }, entry.title || '未命名项目'),
              isCurrent ? h('span', { class: 'project-card-badge' }, '当前') : null,
            ]),
            h('div', { class: 'project-card-path', title: locationLabel }, locationLabel),
            h(
              'div',
              { class: 'project-card-meta' },
              `${entry.pageCount} 页 · ${entry.nodeCount} 节点 · 最近打开 ${formatTime(entry.lastOpenedAt || entry.updatedAt, true)}`
            ),
            h('div', { class: 'project-card-actions' }, [
              h(
                'button',
                {
                  class: 'btn btn-small btn-primary',
                  type: 'button',
                  'data-action': 'open-project-card',
                  onclick: () => {
                    void (async () => {
                      const handle = await registry.getHandle(entry.id);
                      if (!handle) {
                        toast.show(
                          `尚未缓存「${entry.title}」的本地文件夹授权，请点击「浏览本地项目文件夹…」重新选取一次`,
                          { kind: 'warn', duration: 4800 }
                        );
                        return;
                      }
                      const ok = await onOpenDirectory(handle, entry);
                      if (ok) {
                        closeCurrent?.();
                      }
                    })();
                  },
                },
                isCurrent ? '重新载入' : '打开'
              ),
              h(
                'button',
                {
                  class: 'btn btn-small',
                  type: 'button',
                  'data-action': 'remove-project-card',
                  title: '仅从项目列表中移除记录，不会删除本地磁盘文件',
                  onclick: () => {
                    void (async () => {
                      await registry.remove(entry.id);
                      entries = entries.filter((x) => x.id !== entry.id);
                      renderList();
                      toast.show(`已从列表中移除「${entry.title}」（本地文件已保留）`);
                    })();
                  },
                },
                '移除记录'
              ),
            ]),
          ]
        );
        grid.appendChild(card);
      }
      listBox.appendChild(grid);
    };

    const searchInput = h('input', {
      class: 'input project-list-search',
      type: 'search',
      placeholder: '搜索项目标题或文件夹名…',
      'aria-label': '搜索项目',
      oninput: (ev: Event) => {
        keyword = (ev.target as HTMLInputElement).value;
        renderList();
      },
    }) as HTMLInputElement;

    let closeCurrent: (() => void) | null = null;

    const toolbar = h('div', { class: 'project-list-toolbar' }, [
      searchInput,
      h(
        'button',
        {
          class: 'btn',
          type: 'button',
          'data-action': 'browse-project-folder',
          onclick: () => {
            void (async () => {
              const ok = await onBrowseLocal();
              if (ok) closeCurrent?.();
            })();
          },
        },
        '浏览本地项目文件夹…'
      ),
      h(
        'button',
        {
          class: 'btn btn-primary',
          type: 'button',
          'data-action': 'new-project-from-list',
          onclick: () => {
            closeCurrent?.();
            void onNewProject();
          },
        },
        '新建空白项目'
      ),
    ]);

    renderList();

    try {
      await dialog.open<'close' | null>({
        title: '打开项目',
        wide: true,
        content: [toolbar, listBox],
        actions: [{ label: '关闭', value: 'close' }],
        dismissValue: null,
        onOpen: (box) => {
          const closeBtn = box.querySelector<HTMLButtonElement>('.dialog-actions .btn');
          closeCurrent = () => {
            closeBtn?.click();
          };
          searchInput.focus();
        },
      });
    } finally {
      closeCurrent = null;
      isOpen = false;
    }
  }

  return { open };
}
