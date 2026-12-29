import {
  branchColor,
  computeAutoTidyPositions,
  computeFreeformSnap,
  findNextFreeSlot,
  guessMime,
  hasOwn,
  mediaKind,
  uid,
  type FreeformPos,
  type KnowledgeStore,
  type RectBox,
  type TimelineStore,
} from '../../../core/index.ts';
import type { KnowledgeFsApi } from '../../../platform/knowledge-fs.ts';
import { clear, h, svgEl } from '../../dom.ts';
import type { KnowledgeWorkbenchAdapter } from '../../unfiled/unfiled-workbench.ts';
import type { AssetRuntimeProvider, DialogApi, ToastApi } from '../../types.ts';

export interface KnowledgeFeatureOptions {
  knowledgeStore: KnowledgeStore;
  knowledgeFs: KnowledgeFsApi;
  knowledgeAssets: AssetRuntimeProvider;
  projectStore: TimelineStore;
  projectAssets: AssetRuntimeProvider;
  canvasEl: HTMLElement;
  dialog: DialogApi;
  toast: ToastApi;
  onKnowledgeSelectionChanged: (nodeId: string | null) => void;
  onRefreshWorkbench: () => void;
}

export interface KnowledgeFeatureApi {
  readonly adapter: KnowledgeWorkbenchAdapter;
  saveNodeToKnowledge(nodeId: string, categoryId?: string, pos?: FreeformPos): boolean;
  cloneKnowledgeToProject(knowledgeNodeId: string, targetContainerId?: string, pos?: FreeformPos): string | null;
  renderKnowledgePanel(panelEl: HTMLElement): boolean;
  destroy(): void;
}

/**
 * 跨项目灵感 / 知识库 UI 适配器：
 * - 多分类胶囊标签栏（增/改/右键删除分类，各分类独立 2D 画板 + 6 轴智能对齐线）；
 * - 右侧属性面板无缝编辑选中知识库节点（打字不失焦、支持上传/预览图片并写入 knowledge/assets/）；
 * - 与项目节点选中态严格互斥；
 * - 项目 ⇄ 知识库双向克隆（按 assetIdMap 精确拷贝素材字节，显式栈完整克隆子节点树）。
 */
export function createKnowledgeFeature(opts: KnowledgeFeatureOptions): KnowledgeFeatureApi {
  const {
    knowledgeStore,
    knowledgeFs,
    knowledgeAssets,
    projectStore,
    projectAssets,
    canvasEl,
    dialog,
    toast,
    onKnowledgeSelectionChanged,
    onRefreshWorkbench,
  } = opts;

  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  function scheduleSave(): void {
    if (saveTimer !== null) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      void knowledgeFs.save(knowledgeStore.data);
    }, 500);
  }

  const unsub = knowledgeStore.subscribe(() => {
    scheduleSave();
  });

  function patchCardDom(nodeId: string): void {
    const node = knowledgeStore.data.nodes[nodeId];
    if (!node) return;
    const item = document.querySelector<HTMLElement>(`.knowledge-item[data-knowledge-node-id="${nodeId}"]`);
    if (!item) return;
    const titleEl = item.querySelector<HTMLElement>('.node-title');
    if (titleEl) {
      titleEl.textContent = node.title || '未命名知识卡片';
      titleEl.classList.toggle('is-empty', !node.title);
    }
    const bodyEl = item.querySelector<HTMLElement>('.node-body');
    if (node.body) {
      if (bodyEl) {
        bodyEl.textContent = node.body.slice(0, 120);
      } else {
        const card = item.querySelector<HTMLElement>('.knowledge-card');
        const actions = card?.querySelector('.knowledge-card-actions') ?? null;
        if (card) card.insertBefore(h('div', { class: 'node-body' }, node.body.slice(0, 120)), actions);
      }
    } else if (bodyEl) {
      bodyEl.remove();
    }
  }

  function saveNodeToKnowledge(nodeId: string, categoryId?: string, pos?: FreeformPos): boolean {
    const node = projectStore.findNode(nodeId);
    if (!node) return false;
    const res = knowledgeStore.importSubtree(
      projectStore.content.nodes,
      projectStore.content.assets,
      nodeId,
      categoryId,
      pos
    );
    if (!res) return false;

    for (const oldAid of Object.keys(res.assetIdMap)) {
      const newAid = res.assetIdMap[oldAid]!;
      const bytes = projectAssets.bytesOf(oldAid);
      const asset = knowledgeStore.data.assets[newAid];
      if (bytes && asset) {
        knowledgeAssets.adopt(newAid, bytes, asset.mime);
      }
    }
    const cat = knowledgeStore.activeCategory();
    onRefreshWorkbench();
    toast.show(`已将「${node.title || '未命名节点'}」存入知识库 · ${cat.title}`);
    return true;
  }

  function cloneKnowledgeToProject(
    knowledgeNodeId: string,
    targetContainerId?: string,
    pos?: FreeformPos
  ): string | null {
    const bundle = knowledgeStore.cloneSubtreeToProject(knowledgeNodeId);
    if (!bundle) return null;

    // 按精确 ID 映射拷贝媒体字节到项目运行时
    for (const oldAid of Object.keys(bundle.assetIdMap)) {
      const newAid = bundle.assetIdMap[oldAid]!;
      const meta = bundle.assets[newAid];
      const bytes = knowledgeAssets.bytesOf(oldAid);
      if (bytes && meta) {
        projectAssets.adopt(newAid, bytes, meta.mime);
      }
    }

    const containerId = targetContainerId || projectStore.unfiledId(projectStore.activePage().id);
    const rootSrc = bundle.nodes[bundle.rootId]!;
    const rootNewId =
      containerId === 'unfiled:__global__'
        ? projectStore.addGlobalUnfiled(pos)
        : containerId.startsWith('unfiled:')
          ? projectStore.addUnfiled(containerId.slice('unfiled:'.length), pos)
          : projectStore.addNodeToAxis(containerId);

    if (!rootNewId) return null;

    const applyNodeContent = (targetId: string, src: typeof rootSrc): void => {
      projectStore.setField(targetId, 'title', src.title, 'action');
      projectStore.setField(targetId, 'body', src.body, 'action');
      projectStore.setField(targetId, 'time', src.time, 'action');
      if (src.color) projectStore.setField(targetId, 'color', src.color, 'action');
      for (const m of src.media) {
        const assetMeta = bundle.assets[m.asset];
        if (assetMeta) {
          projectStore.addAsset({ id: m.asset, ...assetMeta }, targetId);
        }
      }
      for (const link of src.links) {
        if (link.type === 'web' || link.type === 'file') {
          projectStore.addLink(targetId, link);
        }
      }
    };

    // 显式栈克隆完整子树
    projectStore.batch('从知识库复制到项目', () => {
      const stack: Array<{ srcId: string; dstId: string }> = [{ srcId: bundle.rootId, dstId: rootNewId }];
      const seen = new Set<string>();
      while (stack.length > 0) {
        const { srcId, dstId } = stack.pop()!;
        if (seen.has(srcId) || !hasOwn(bundle.nodes, srcId)) continue;
        seen.add(srcId);
        const src = bundle.nodes[srcId]!;
        applyNodeContent(dstId, src);
        for (const cid of src.children) {
          const childDstId = projectStore.addChild(dstId);
          if (childDstId) {
            stack.push({ srcId: cid, dstId: childDstId });
          }
        }
      }
    });

    toast.show(`已将「${rootSrc.title || '未命名节点'}」复制到当前项目`);
    return rootNewId;
  }

  function promptCategoryTitle(title: string, defaultValue = '', placeholder = ''): Promise<string | null> {
    const input = h('input', {
      class: 'input',
      type: 'text',
      value: defaultValue,
      placeholder,
      'data-autofocus': '',
    }) as HTMLInputElement;
    return dialog
      .open<boolean>({
        title,
        content: [input],
        actions: [
          { label: '取消', value: false },
          { label: '确定', value: true, primary: true },
        ],
        dismissValue: false,
      })
      .then((ok) => (ok ? input.value.trim() || null : null));
  }

  function renderToolbarExtra(): HTMLElement {
    const bar = h('div', { class: 'knowledge-cat-bar', role: 'tablist', 'aria-label': '知识库分类' });
    const activeId = knowledgeStore.activeCategory().id;

    for (const cat of knowledgeStore.data.categories) {
      const isActive = cat.id === activeId;
      const chip = h(
        'button',
        {
          class: `knowledge-cat-chip${isActive ? ' is-active' : ''}`,
          type: 'button',
          role: 'tab',
          'aria-selected': String(isActive),
          dataset: { categoryId: cat.id },
          title: '点击切换分类；双击重命名；右键删除',
          onclick: () => {
            knowledgeStore.setActiveCategory(cat.id);
            onRefreshWorkbench();
            onKnowledgeSelectionChanged(knowledgeStore.selectedNodeId);
          },
          ondblclick: () => {
            void promptCategoryTitle('重命名知识库分类', cat.title, '输入分类名称').then((val) => {
              if (val) {
                knowledgeStore.renameCategory(cat.id, val);
                onRefreshWorkbench();
              }
            });
          },
          oncontextmenu: (ev: MouseEvent) => {
            ev.preventDefault();
            if (knowledgeStore.data.categories.length <= 1) {
              toast.show('至少需要保留一个知识库分类', { kind: 'warn' });
              return;
            }
            void dialog
              .confirm({
                title: `删除分类「${cat.title}」？`,
                message: cat.rootIds.length > 0
                  ? `该分类下有 ${cat.rootIds.length} 张知识卡片，删除后将一并移除。`
                  : '确定删除此空分类吗？',
                okLabel: '删除',
                cancelLabel: '取消',
                danger: true,
              })
              .then((ok) => {
                if (!ok) return;
                knowledgeStore.deleteCategory(cat.id);
                onRefreshWorkbench();
                onKnowledgeSelectionChanged(null);
              });
          },
        },
        `${cat.title} (${cat.rootIds.length})`
      );
      bar.appendChild(chip);
    }

    bar.appendChild(
      h(
        'button',
        {
          class: 'btn btn-small knowledge-add-cat-btn',
          type: 'button',
          'data-action': 'add-knowledge-cat',
          onclick: () => {
            void promptCategoryTitle('新建知识库分类', '', '例如：人物设定、灵感碎片、历史资料').then((val) => {
              if (val) {
                knowledgeStore.addCategory(val);
                onRefreshWorkbench();
              }
            });
          },
        },
        '＋ 分类'
      )
    );

    return bar;
  }

  function renderBoard(
    stageEl: HTMLElement,
    guidesEl: SVGSVGElement,
    onSelect: (id: string | null) => void
  ): void {
    const cat = knowledgeStore.activeCategory();
    if (cat.rootIds.length === 0) {
      stageEl.appendChild(
        h(
          'div',
          { class: 'unfiled-empty' },
          `知识库「${cat.title}」为空：跨项目常驻保存在应用根目录 knowledge/。可点击「＋ 新建游离节点」或右键节点「存入知识库」。`
        )
      );
      return;
    }

    const measurePeers = (excludeId?: string): RectBox[] => {
      const out: RectBox[] = [];
      const items = stageEl.querySelectorAll<HTMLElement>(':scope > .knowledge-item');
      for (let i = 0; i < items.length; i++) {
        const el = items[i]!;
        const id = el.dataset.knowledgeNodeId || '';
        if (!id || id === excludeId) continue;
        out.push({
          id,
          x: parseFloat(el.style.left) || 0,
          y: parseFloat(el.style.top) || 0,
          width: Math.max(el.offsetWidth, 120),
          height: Math.max(el.offsetHeight, 44),
        });
      }
      return out;
    };

    const drawGuides = (guides: ReturnType<typeof computeFreeformSnap>['guides']): void => {
      clear(guidesEl);
      for (const g of guides) {
        guidesEl.appendChild(
          svgEl(
            'line',
            g.orientation === 'v'
              ? { x1: String(g.coord + 0.5), y1: String(Math.max(0, g.from)), x2: String(g.coord + 0.5), y2: String(Math.max(0, g.to)), class: `snap-guide snap-guide-${g.kind}` }
              : { x1: String(Math.max(0, g.from)), y1: String(g.coord + 0.5), x2: String(Math.max(0, g.to)), y2: String(g.coord + 0.5), class: `snap-guide snap-guide-${g.kind}` }
          )
        );
      }
    };

    const placed: RectBox[] = [];
    cat.rootIds.forEach((nid, index) => {
      const node = knowledgeStore.data.nodes[nid];
      if (!node) return;
      const savedPos = hasOwn(cat.positions, nid) ? cat.positions[nid] : undefined;
      const pos = savedPos ?? findNextFreeSlot(placed, 190, 78, 860, 20, 20);
      placed.push({ id: nid, x: pos.x, y: pos.y, width: 190, height: 78 });

      const selected = knowledgeStore.selectedNodeId === nid;
      const cardColor = node.color || branchColor(index, projectStore.viewState.theme);
      const thumbNodes: HTMLElement[] = [];
      for (const m of node.media) {
        const asset = hasOwn(knowledgeStore.data.assets, m.asset) ? knowledgeStore.data.assets[m.asset] : undefined;
        const url = knowledgeAssets.urlOf(m.asset);
        if (asset && url && mediaKind(asset.mime) === 'image') {
          thumbNodes.push(h('img', { class: 'knowledge-card-thumb', src: url, alt: m.caption || asset.name }));
        }
      }

      const cardEl = h(
        'div',
        {
          class: `node-card knowledge-card${selected ? ' is-selected is-primary' : ''}`,
          style: { '--branch': cardColor, '--card-bg': cardColor, '--card-fg': '#fff' },
          onclick: (ev: MouseEvent) => {
            ev.stopPropagation();
            projectStore.select(null);
            knowledgeStore.select(nid);
            onSelect(nid);
            onRefreshWorkbench();
            onKnowledgeSelectionChanged(nid);
          },
        },
        [
          h('div', { class: `node-title${node.title ? '' : ' is-empty'}` }, node.title || '未命名知识卡片'),
          node.body ? h('div', { class: 'node-body' }, node.body.slice(0, 120)) : null,
          thumbNodes.length > 0 ? h('div', { class: 'knowledge-card-thumbs' }, thumbNodes) : null,
          h('div', { class: 'knowledge-card-actions' }, [
            h(
              'button',
              {
                class: 'btn btn-small',
                type: 'button',
                title: '复制此卡片及子卡片到当前项目（保留知识库原件）',
                onclick: (ev: MouseEvent) => {
                  ev.stopPropagation();
                  cloneKnowledgeToProject(nid);
                },
              },
              '复制到项目'
            ),
            h(
              'button',
              {
                class: 'btn btn-small btn-danger',
                type: 'button',
                onclick: (ev: MouseEvent) => {
                  ev.stopPropagation();
                  knowledgeStore.deleteNode(nid);
                  onRefreshWorkbench();
                  onKnowledgeSelectionChanged(null);
                },
              },
              '删除'
            ),
          ]),
        ]
      );

      const itemEl = h(
        'div',
        {
          class: 'unfiled-item knowledge-item',
          dataset: { knowledgeNodeId: nid },
          style: { left: `${pos.x}px`, top: `${pos.y}px` },
        },
        [cardEl]
      );

      let pid: number | null = null;
      let sx = 0;
      let sy = 0;
      let ol = 0;
      let ot = 0;
      let moved = false;
      let lastPos = pos;

      itemEl.addEventListener('pointerdown', (ev: PointerEvent) => {
        if (ev.button !== 0 || ev.pointerType === 'touch') return;
        if (ev.target instanceof Element && ev.target.closest('button, a, input, textarea')) return;
        pid = ev.pointerId;
        sx = ev.clientX;
        sy = ev.clientY;
        ol = parseFloat(itemEl.style.left) || 20;
        ot = parseFloat(itemEl.style.top) || 20;
        moved = false;
        lastPos = { x: ol, y: ot };
        try {
          itemEl.setPointerCapture(ev.pointerId);
        } catch {
          /* 忽略 */
        }
      });
      itemEl.addEventListener('pointermove', (ev: PointerEvent) => {
        if (pid === null || ev.pointerId !== pid) return;
        const dx = ev.clientX - sx;
        const dy = ev.clientY - sy;
        if (!moved && Math.hypot(dx, dy) < 4) return;
        moved = true;
        itemEl.classList.add('is-dragging-freeform');

        const cRect = canvasEl.getBoundingClientRect();
        const overCanvas =
          ev.clientX >= cRect.left && ev.clientX <= cRect.right && ev.clientY >= cRect.top && ev.clientY <= cRect.bottom;
        canvasEl.classList.toggle('is-drop-from-unfiled', overCanvas);

        const snap = computeFreeformSnap(
          { x: ol + dx, y: ot + dy, width: Math.max(itemEl.offsetWidth, 120), height: Math.max(itemEl.offsetHeight, 44) },
          measurePeers(nid),
          { disableSnap: ev.altKey }
        );
        lastPos = { x: snap.x, y: snap.y };
        itemEl.style.left = `${snap.x}px`;
        itemEl.style.top = `${snap.y}px`;
        drawGuides(overCanvas ? [] : snap.guides);
      });
      const finish = (ev: PointerEvent): void => {
        if (pid === null || ev.pointerId !== pid) return;
        const wasMoved = moved;
        pid = null;
        moved = false;
        itemEl.classList.remove('is-dragging-freeform');
        canvasEl.classList.remove('is-drop-from-unfiled');
        drawGuides([]);
        try {
          itemEl.releasePointerCapture(ev.pointerId);
        } catch {
          /* 忽略 */
        }
        if (!wasMoved) return;

        const cRect = canvasEl.getBoundingClientRect();
        if (ev.clientX >= cRect.left && ev.clientX <= cRect.right && ev.clientY >= cRect.top && ev.clientY <= cRect.bottom) {
          const hit = document.elementFromPoint(ev.clientX, ev.clientY);
          const axisEl = hit instanceof Element ? hit.closest<HTMLElement>('.axis[data-axis-id]') : null;
          const axisId = axisEl?.dataset.axisId || projectStore.activePage().axes[0]?.id;
          if (axisId) {
            cloneKnowledgeToProject(nid, axisId);
            knowledgeStore.setPositions(cat.id, { [nid]: { x: ol, y: ot } });
            onRefreshWorkbench();
            return;
          }
        }
        knowledgeStore.setPositions(cat.id, { [nid]: lastPos });
      };
      itemEl.addEventListener('pointerup', finish);
      itemEl.addEventListener('pointercancel', finish);

      stageEl.appendChild(itemEl);
    });
  }

  function renderKnowledgePanel(panelEl: HTMLElement): boolean {
    // 严格互斥：只要项目节点或时间轴被选中，立即放弃知识库焦点
    if (projectStore.selection.nodeId !== null || projectStore.selection.axisId !== null) {
      if (knowledgeStore.selectedNodeId !== null) {
        knowledgeStore.select(null);
      }
      return false;
    }

    const nid = knowledgeStore.selectedNodeId;
    if (!nid || !hasOwn(knowledgeStore.data.nodes, nid)) return false;
    const node = knowledgeStore.data.nodes[nid]!;
    const cat = knowledgeStore.activeCategory();

    const titleInput = h('input', {
      class: 'input',
      type: 'text',
      value: node.title,
      placeholder: '知识卡片标题',
      oninput: (ev: Event) => {
        knowledgeStore.setField(nid, 'title', (ev.target as HTMLInputElement).value);
        patchCardDom(nid);
      },
    });
    const bodyArea = h(
      'textarea',
      {
        class: 'input textarea',
        rows: 8,
        placeholder: '灵感详情、设定笔记或参考资料…',
        oninput: (ev: Event) => {
          knowledgeStore.setField(nid, 'body', (ev.target as HTMLTextAreaElement).value);
          patchCardDom(nid);
        },
      },
      node.body
    );

    const fileInput = h('input', {
      type: 'file',
      accept: 'image/*',
      style: { display: 'none' },
      onchange: (ev: Event) => {
        const input = ev.currentTarget as HTMLInputElement;
        const file = input.files?.[0];
        input.value = '';
        if (!file) return;
        void file.arrayBuffer().then((buf) => {
          const bytes = new Uint8Array(buf);
          const aid = uid('ka');
          const mime = file.type || guessMime(file.name);
          const extMatch = file.name.match(/\.([a-zA-Z0-9]+)$/);
          const fileExt = extMatch?.[1]?.toLowerCase() || 'bin';
          knowledgeAssets.adopt(aid, bytes, mime);
          knowledgeStore.addAsset(
            {
              id: aid,
              name: file.name,
              mime,
              mode: 'embed',
              path: '',
              file: `assets/${aid}.${fileExt}`,
            },
            nid
          );
          onRefreshWorkbench();
          onKnowledgeSelectionChanged(nid);
        });
      },
    }) as HTMLInputElement;

    const previewThumbs = node.media
      .map((m) => {
        const url = knowledgeAssets.urlOf(m.asset);
        const asset = hasOwn(knowledgeStore.data.assets, m.asset) ? knowledgeStore.data.assets[m.asset] : undefined;
        if (!url || !asset || mediaKind(asset.mime) !== 'image') return null;
        return h('img', { class: 'knowledge-panel-thumb', src: url, alt: m.caption || asset.name });
      })
      .filter((x): x is HTMLImageElement => x !== null);

    clear(panelEl);
    panelEl.appendChild(
      h('div', { class: 'panel-inner knowledge-panel' }, [
        h('div', { class: 'knowledge-panel-badge' }, `知识库 · ${cat.title}`),
        h('h2', { class: 'panel-title' }, '编辑知识卡片'),
        h('label', { class: 'field' }, [h('span', { class: 'field-label' }, '标题'), titleInput]),
        h('label', { class: 'field' }, [h('span', { class: 'field-label' }, '正文'), bodyArea]),
        h('div', { class: 'knowledge-panel-media' }, [
          previewThumbs.length > 0 ? h('div', { class: 'knowledge-panel-thumbs' }, previewThumbs) : null,
          h(
            'button',
            {
              class: 'btn btn-small',
              type: 'button',
              onclick: () => fileInput.click(),
            },
            '＋ 添加图片'
          ),
          fileInput,
        ]),
        h('div', { class: 'knowledge-panel-actions' }, [
          h(
            'button',
            {
              class: 'btn btn-primary',
              type: 'button',
              onclick: () => cloneKnowledgeToProject(nid),
            },
            '复制到当前项目'
          ),
          h(
            'button',
            {
              class: 'btn btn-danger',
              type: 'button',
              onclick: () => {
                knowledgeStore.deleteNode(nid);
                onRefreshWorkbench();
                onKnowledgeSelectionChanged(null);
              },
            },
            '删除卡片'
          ),
        ]),
      ])
    );
    return true;
  }

  const adapter: KnowledgeWorkbenchAdapter = {
    getCount: () => knowledgeStore.totalRootCount(),
    getSelectedNodeId: () => knowledgeStore.selectedNodeId,
    renderToolbarExtra,
    renderBoard,
    addNode: (pos) => {
      const id = knowledgeStore.addNode(undefined, pos);
      projectStore.select(null);
      onRefreshWorkbench();
      onKnowledgeSelectionChanged(id);
      return id;
    },
    autoTidy: (containerWidth) => {
      const cat = knowledgeStore.activeCategory();
      const cards = cat.rootIds.map((id) => ({ id, width: 190, height: 84 }));
      knowledgeStore.setPositions(cat.id, computeAutoTidyPositions(cards, containerWidth, 20, 20));
      onRefreshWorkbench();
    },
    onDropFromProject: (nodeIds, pos) => {
      nodeIds.forEach((id, idx) => {
        saveNodeToKnowledge(id, undefined, { x: pos.x + idx * 24, y: pos.y + idx * 24 });
      });
    },
  };

  function destroy(): void {
    if (saveTimer !== null) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    unsub();
  }

  return {
    adapter,
    saveNodeToKnowledge,
    cloneKnowledgeToProject,
    renderKnowledgePanel,
    destroy,
  };
}
