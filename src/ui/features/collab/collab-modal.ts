import { renderQrSvgData } from '../../../core/index.ts';
import type { LanClientApi } from '../../../platform/lan-client.ts';
import { clear, h, svgEl } from '../../dom.ts';
import type { DialogApi, ToastApi } from '../../types.ts';

export interface CollabModalApi {
  open(): Promise<void>;
}

/** 局域网协作弹窗：使用 svgEl 渲染高清扫码二维码、局域网地址一键复制与在线设备数展示 */
export function createCollabModal(opts: {
  client: LanClientApi;
  dialog: DialogApi;
  toast: ToastApi;
}): CollabModalApi {
  const { client, dialog, toast } = opts;

  const copyText = (text: string, okMsg: string): void => {
    const fallback = (): void => {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        if (document.execCommand('copy')) {
          toast.show(okMsg);
        } else {
          toast.show('复制失败，请手动选中复制', { kind: 'warn' });
        }
      } catch {
        toast.show('复制失败，请手动选中复制', { kind: 'warn' });
      } finally {
        ta.remove();
      }
    };
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(text).then(() => toast.show(okMsg)).catch(fallback);
    } else {
      fallback();
    }
  };

  async function open(): Promise<void> {
    const info = client.getSessionInfo();
    if (!info) {
      toast.show('正在连接局域网协作服务…', { kind: 'warn' });
      return;
    }

    let activeUrl = info.urls[0] || info.localUrl;
    const qrBox = h('div', { class: 'collab-qr-box' });
    const urlRows: HTMLElement[] = [];
    const statusLine = h(
      'p',
      { class: 'dialog-text' },
      `当前在线设备：${info.peerCount} 台（版本 rev ${info.rev}）`
    );

    const renderQr = (targetUrl: string): void => {
      activeUrl = targetUrl;
      clear(qrBox);
      const qr = renderQrSvgData(targetUrl, 4);
      const svg = svgEl(
        'svg',
        {
          class: 'collab-qr-svg',
          viewBox: `0 0 ${qr.size} ${qr.size}`,
          width: '212',
          height: '212',
          role: 'img',
          'aria-label': '局域网扫码连接二维码',
        },
        [
          svgEl('rect', { width: String(qr.size), height: String(qr.size), fill: '#ffffff' }),
          svgEl('path', { d: qr.pathData, fill: '#111111' }),
        ]
      );
      qrBox.appendChild(svg);
      for (const row of urlRows) {
        row.classList.toggle('is-active', row.dataset.url === activeUrl);
      }
    };

    const urlList = h(
      'div',
      { class: 'collab-url-list' },
      info.urls.map((url) => {
        const row = h(
          'div',
          {
            class: `collab-url-row${url === activeUrl ? ' is-active' : ''}`,
            dataset: { url },
            title: '点击切换为当前二维码地址',
            onclick: () => renderQr(url),
          },
          [
            h('code', { class: 'collab-url-text' }, url),
            h(
              'button',
              {
                class: 'btn btn-small',
                type: 'button',
                onclick: (ev: MouseEvent) => {
                  ev.stopPropagation();
                  copyText(url, '已复制局域网访问链接');
                },
              },
              '复制'
            ),
          ]
        );
        urlRows.push(row);
        return row;
      })
    );

    renderQr(activeUrl);

    const reconnectBtn = h(
      'button',
      {
        class: 'btn btn-small',
        type: 'button',
        hidden: client.connected,
        onclick: () => {
          client.reconnect();
          toast.show('正在尝试重新连接局域网服务…');
        },
      },
      '重新连接'
    ) as HTMLButtonElement;

    const unsubState = client.onStateChange((st) => {
      const label = client.connected
        ? `当前在线设备：${st.peerCount} 台（版本 rev ${st.rev}）`
        : `当前已断开连接（上次版本 rev ${st.rev}）`;
      statusLine.textContent = label;
      reconnectBtn.hidden = client.connected;
    });

    try {
      await dialog.open<'close' | null>({
        title: '局域网远程协作',
        content: [
          h('div', { class: 'collab-modal-body' }, [
            qrBox,
            h('div', { class: 'collab-info' }, [
              h('div', { class: 'collab-token-row' }, [statusLine, reconnectBtn]),
              h('div', { class: 'collab-token-row' }, [
                h('span', { class: 'dialog-hint' }, '手输协作口令：'),
                h('code', { class: 'collab-token-badge' }, info.token),
                h(
                  'button',
                  {
                    class: 'btn btn-small',
                    type: 'button',
                    onclick: () => {
                      copyText(info.token, '已复制协作口令');
                    },
                  },
                  '复制口令'
                ),
              ]),
              h(
                'p',
                { class: 'dialog-hint' },
                info.urls.length > 1
                  ? '手机或平板连接同一 Wi-Fi 后扫码即可加入；点击下方任意局域网地址可切换二维码。'
                  : '手机或平板连接同一 Wi-Fi 或热点后，用相机扫描左侧二维码即可实时协作编辑。各设备的视图方向、缩放与折叠态相互独立。'
              ),
              urlList,
            ]),
          ]),
        ],
        actions: [{ label: '关闭', value: 'close', primary: true }],
        dismissValue: null,
      });
    } finally {
      unsubState();
    }
  }

  return { open };
}

/**
 * 局域网服务端项目选择弹窗：
 * 展示宿主机 `projects.json` 已登记项目，并支持切换至宿主机目录浏览器打开任意含 `timeline.json` 的文件夹。
 */
export async function openServerProjectModal(opts: {
  client: LanClientApi;
  dialog: DialogApi;
  toast: ToastApi;
  confirmDiscard: () => Promise<boolean>;
  isDirty: () => boolean;
}): Promise<boolean> {
  const { client, dialog, toast, confirmDiscard, isDirty } = opts;
  const projects = await client.listServerProjects();

  let mode: 'list' | 'browse' = 'list';
  let opened = false;
  let currentDir = '';
  let closeCurrent: ((val: 'close' | null) => void) | null = null;

  const container = h('div', { class: 'server-picker-wrap' });

  async function tryOpenPath(diskPath: string): Promise<void> {
    if (isDirty()) {
      const ok = await confirmDiscard();
      if (!ok) return;
    }
    const ok = await client.openServerProject(diskPath);
    if (ok) {
      opened = true;
      closeCurrent?.('close');
    } else {
      toast.show('打开服务端项目失败', { kind: 'error' });
    }
  }

  function renderList(): void {
    mode = 'list';
    clear(container);
    container.appendChild(
      h('div', { class: 'project-list-toolbar' }, [
        h('span', { class: 'dialog-hint', style: { flex: '1' } }, '点击以下宿主机已登记项目可一键切换全员协作内容：'),
        h(
          'button',
          {
            class: 'btn',
            type: 'button',
            onclick: () => {
              void renderBrowse();
            },
          },
          '浏览服务端文件夹…'
        ),
      ])
    );

    if (projects.length === 0) {
      container.appendChild(
        h(
          'div',
          { class: 'project-list-empty' },
          '宿主机暂未登记项目文件夹。可点击右上角「浏览服务端文件夹…」打开任意含 timeline.json 的目录。'
        )
      );
      return;
    }

    const currentPath = client.projectPath ?? '';
    const grid = h('div', { class: 'project-card-grid', role: 'list' });
    for (const entry of projects) {
      const diskPath = entry.diskPath ?? '';
      const isCurrent = Boolean(diskPath && currentPath && diskPath === currentPath);
      grid.appendChild(
        h(
          'article',
          { class: `project-card${isCurrent ? ' is-current' : ''}`, role: 'listitem' },
          [
            h('div', { class: 'project-card-head' }, [
              h('div', { class: 'project-card-title', title: entry.title }, entry.title || '未命名项目'),
              isCurrent ? h('span', { class: 'project-card-badge' }, '当前') : null,
            ]),
            h('div', { class: 'project-card-path', title: diskPath || entry.folderName }, diskPath || entry.folderName),
            h('div', { class: 'project-card-meta' }, `${entry.pageCount} 页 · ${entry.nodeCount} 节点`),
            h('div', { class: 'project-card-actions' }, [
              h(
                'button',
                {
                  class: 'btn btn-small btn-primary',
                  type: 'button',
                  disabled: !diskPath,
                  onclick: () => {
                    if (diskPath) void tryOpenPath(diskPath);
                  },
                },
                isCurrent ? '重新载入' : '打开'
              ),
            ]),
          ]
        )
      );
    }
    container.appendChild(h('div', { class: 'project-list-body' }, [grid]));
  }

  async function renderBrowse(dir?: string): Promise<void> {
    mode = 'browse';
    clear(container);
    container.appendChild(h('div', { class: 'dialog-hint' }, '正在读取宿主机目录…'));
    let listing: Awaited<ReturnType<LanClientApi['browseServerDirs']>>;
    try {
      listing = await client.browseServerDirs(dir);
    } catch {
      clear(container);
      container.appendChild(h('div', { class: 'project-list-empty' }, '无法读取该宿主机目录'));
      return;
    }
    if (mode !== 'browse') return;
    currentDir = listing.dir;
    clear(container);

    const headerActions = [
      h(
        'button',
        {
          class: 'btn btn-small',
          type: 'button',
          onclick: () => renderList(),
        },
        '← 返回项目列表'
      ),
      h(
        'button',
        {
          class: 'btn btn-small',
          type: 'button',
          disabled: !listing.parent || listing.parent === listing.dir,
          onclick: () => {
            void renderBrowse(listing.parent);
          },
        },
        '↑ 上级目录'
      ),
    ];
    if (listing.hasTimeline) {
      headerActions.push(
        h(
          'button',
          {
            class: 'btn btn-small btn-primary',
            type: 'button',
            onclick: () => {
              void tryOpenPath(currentDir);
            },
          },
          '打开此项目'
        )
      );
    }

    container.appendChild(h('div', { class: 'server-dir-toolbar' }, headerActions));
    container.appendChild(h('div', { class: 'server-dir-path' }, listing.dir));

    const listEl = h('div', { class: 'server-dir-list', role: 'list' });
    if (listing.dirs.length === 0) {
      listEl.appendChild(h('div', { class: 'project-list-empty' }, '此目录下没有子文件夹'));
    } else {
      for (const d of listing.dirs) {
        listEl.appendChild(
          h('div', { class: 'server-dir-row', role: 'listitem' }, [
            h(
              'button',
              {
                class: 'server-dir-name',
                type: 'button',
                title: d.path,
                onclick: () => {
                  void renderBrowse(d.path);
                },
              },
              d.hasTimeline ? `📁 ${d.name}（含 timeline.json）` : `📁 ${d.name}`
            ),
            d.hasTimeline
              ? h(
                  'button',
                  {
                    class: 'btn btn-small btn-primary',
                    type: 'button',
                    onclick: () => {
                      void tryOpenPath(d.path);
                    },
                  },
                  '打开'
                )
              : null,
          ])
        );
      }
    }
    container.appendChild(listEl);
  }

  renderList();

  await dialog.open<'close' | null>({
    title: '打开服务端项目',
    content: [container],
    wide: true,
    actions: [{ label: '关闭', value: 'close' }],
    dismissValue: null,
    onOpen: (_box, close) => {
      closeCurrent = close;
    },
  });

  return opened;
}

/**
 * 局域网服务端保存目录选择弹窗：
 * 允许手机/平板/PC 选择宿主机上的父目录并输入项目文件夹名。
 */
export async function pickServerSaveDirModal(opts: {
  client: LanClientApi;
  dialog: DialogApi;
  defaultFolderName: string;
}): Promise<{ parentDir: string; folderName: string } | null> {
  const { client, dialog, defaultFolderName } = opts;

  let currentDir = '';
  const pathEl = h('div', { class: 'server-dir-path' }, '正在读取宿主机目录…');
  const listEl = h('div', { class: 'server-dir-list', role: 'list' });
  const upBtn = h(
    'button',
    {
      class: 'btn btn-small',
      type: 'button',
      onclick: () => {
        if (parentDir && parentDir !== currentDir) {
          void loadDir(parentDir);
        }
      },
    },
    '↑ 上级目录'
  ) as HTMLButtonElement;
  let parentDir = '';

  const folderInput = h('input', {
    class: 'input',
    type: 'text',
    value: defaultFolderName || '未命名项目',
    placeholder: '输入项目文件夹名称',
    'aria-label': '项目文件夹名称',
  }) as HTMLInputElement;

  async function loadDir(dir?: string): Promise<void> {
    clear(listEl);
    listEl.appendChild(h('div', { class: 'dialog-hint' }, '正在读取宿主机目录…'));
    try {
      const listing = await client.browseServerDirs(dir);
      currentDir = listing.dir;
      parentDir = listing.parent;
      pathEl.textContent = currentDir;
      upBtn.disabled = !parentDir || parentDir === currentDir;
      clear(listEl);
      if (listing.dirs.length === 0) {
        listEl.appendChild(h('div', { class: 'project-list-empty' }, '此目录下没有子文件夹'));
      } else {
        for (const d of listing.dirs) {
          listEl.appendChild(
            h('div', { class: 'server-dir-row', role: 'listitem' }, [
              h(
                'button',
                {
                  class: 'server-dir-name',
                  type: 'button',
                  title: d.path,
                  onclick: () => {
                    void loadDir(d.path);
                  },
                },
                d.hasTimeline ? `📁 ${d.name}（含 timeline.json）` : `📁 ${d.name}`
              ),
            ])
          );
        }
      }
    } catch {
      clear(listEl);
      listEl.appendChild(h('div', { class: 'project-list-empty' }, '无法读取宿主机目录'));
    }
  }

  void loadDir();

  const choice = await dialog.open<'save' | null>({
    title: '保存到宿主机文件夹',
    wide: true,
    content: [
      h('div', { class: 'server-picker-wrap' }, [
        h('div', { class: 'server-dir-toolbar' }, [
          upBtn,
          h('span', { class: 'dialog-hint' }, '点击子文件夹进入目标位置，项目将保存为该目录下的子文件夹'),
        ]),
        pathEl,
        listEl,
        h('label', { class: 'server-dir-name-field' }, [
          h('span', { class: 'dialog-text' }, '项目文件夹名称：'),
          folderInput,
        ]),
      ]),
    ],
    actions: [
      { label: '取消', value: null },
      { label: '保存到此处', value: 'save', primary: true },
    ],
    dismissValue: null,
    onAction: (val) => {
      if (val === 'save' && (!currentDir || !folderInput.value.trim())) return false;
      return true;
    },
  });

  if (choice !== 'save' || !currentDir) return null;
  return {
    parentDir: currentDir,
    folderName: folderInput.value.trim(),
  };
}

/**
 * 局域网手输口令登录弹窗：
 * 当局域网设备直接手输 http://192.168.x.x:3210 未携带 ?token= 时弹出，校验通过后自动重连协作会话。
 */
export async function openLanAuthModal(opts: {
  client: LanClientApi;
  dialog: DialogApi;
  toast: ToastApi;
  onAuthenticated?: () => Promise<void>;
}): Promise<boolean> {
  const { client, dialog, toast, onAuthenticated } = opts;
  const input = h('input', {
    class: 'input',
    type: 'text',
    placeholder: '请输入电脑终端或协作弹窗中显示的 8 位口令',
    'aria-label': '局域网协作口令',
    'data-autofocus': '',
  }) as HTMLInputElement;
  const errEl = h('p', { class: 'dialog-hint', style: { color: 'var(--danger)' } }, '');
  let verified = false;

  await dialog.open<'submit' | null>({
    title: '输入局域网协作口令',
    content: [
      h(
        'p',
        { class: 'dialog-text' },
        '当前通过局域网地址直接访问。请输入电脑终端或「协作」弹窗中的口令（也可直接用手机扫描二维码免输进入）：'
      ),
      input,
      errEl,
    ],
    actions: [
      { label: '取消', value: null },
      { label: '验证并进入', value: 'submit', primary: true },
    ],
    dismissValue: null,
    onAction: async (val) => {
      if (val !== 'submit') return true;
      const code = input.value.trim();
      if (!code) {
        errEl.textContent = '请输入协作口令';
        return false;
      }
      const res = await client.authenticate(code);
      if (!res.ok) {
        errEl.textContent = res.error || '协作口令不正确';
        return false;
      }
      verified = true;
      toast.show('口令验证成功，已加入局域网协作');
      await onAuthenticated?.();
      return true;
    },
  });

  return verified;
}
