import {
  connectorStyle,
  effectiveConnectorForView,
  type ConnectorStyleId,
  type TimelineStore,
} from '../../core/index.ts';
import { clear, svgEl } from '../dom.ts';

const CORNER_RADIUS = 12;
const COT60 = 1 / Math.sqrt(3);

export interface ConnectorsController {
  refresh(): void;
  schedule(): void;
  observeCard(el: Element): void;
  destroy(): void;
}

/**
 * 生成一条从 (x1, y1) 到 (x2, y2) 的 SVG 路径。
 * 纵向视图先横后竖，横向视图先竖后横；统一换算到 (a, c) 主/交叉坐标系绘制。
 */
export function buildConnectorPath(
  style: ConnectorStyleId,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  vertical: boolean
): string {
  const f = (n: number): number => Math.round(n * 10) / 10;

  const a1 = vertical ? x1 : y1;
  const c1 = vertical ? y1 : x1;
  const a2 = vertical ? x2 : y2;
  const c2 = vertical ? y2 : x2;
  const p = (a: number, c: number): string => (vertical ? `${f(a)} ${f(c)}` : `${f(c)} ${f(a)}`);

  const mid = (a1 + a2) / 2;
  const across = c2 - c1;

  if (style === 'straight') {
    return `M${p(a1, c1)}L${p(a2, c2)}`;
  }

  if (style === 'curve') {
    return `M${p(a1, c1)}C${p(mid, c1)} ${p(mid, c2)} ${p(a2, c2)}`;
  }

  if (style === 'orthogonal') {
    return `M${p(a1, c1)}L${p(mid, c1)}L${p(mid, c2)}L${p(a2, c2)}`;
  }

  // rounded：直角折线，两个拐角倒圆，最大倒角半径 12
  const r = Math.max(0, Math.min(CORNER_RADIUS, Math.abs(across) / 2, Math.abs(a2 - a1) / 2));
  const s = across >= 0 ? 1 : -1;
  return (
    `M${p(a1, c1)}` +
    `L${p(mid - r, c1)}` +
    `Q${p(mid, c1)} ${p(mid, c1 + s * r)}` +
    `L${p(mid, c2 - s * r)}` +
    `Q${p(mid, c2)} ${p(mid + r, c2)}` +
    `L${p(a2, c2)}`
  );
}

/**
 * 为纵向父节点及其所有直接子节点生成去重分组的 SVG 连接线路径（bus-grouped）。
 * 单一水平出线 -> T 型交汇 -> 无重叠垂直总线 -> 各子节点独立接入。
 */
export function buildVerticalGroupPath(
  style: ConnectorStyleId,
  x1: number,
  y1: number,
  children: ReadonlyArray<{ x2: number; y2: number }>
): string {
  if (children.length === 0) return '';
  const f = (n: number): number => Math.round(n * 10) / 10;

  if (children.length === 1 && Math.abs(children[0]!.y2 - y1) < 1) {
    return `M${f(x1)} ${f(y1)}L${f(children[0]!.x2)} ${f(children[0]!.y2)}`;
  }

  const minX2 = Math.min(...children.map((c) => c.x2));
  const dx = Math.max(0, minX2 - x1);

  if (style === 'straight') {
    const stemX = x1 + Math.round(dx * 0.38);
    const parts: string[] = [`M${f(x1)} ${f(y1)}L${f(stemX)} ${f(y1)}`];
    for (let i = 0; i < children.length; i++) {
      const { x2, y2 } = children[i]!;
      if (Math.abs(y2 - y1) < 1) {
        parts.push(`M${f(stemX)} ${f(y1)}L${f(x2)} ${f(y2)}`);
      } else {
        const lead = Math.round(Math.max(6, (x2 - stemX) * 0.32));
        const elbowX = Math.max(stemX, x2 - lead);
        parts.push(`M${f(stemX)} ${f(y1)}L${f(elbowX)} ${f(y2)}L${f(x2)} ${f(y2)}`);
      }
    }
    return parts.join('');
  }

  if (style === 'curve') {
    const stemX = x1 + Math.min(12, Math.round(dx * 0.28));
    const parts: string[] = [];
    if (stemX > x1) {
      parts.push(`M${f(x1)} ${f(y1)}L${f(stemX)} ${f(y1)}`);
    }
    for (let i = 0; i < children.length; i++) {
      const { x2, y2 } = children[i]!;
      if (Math.abs(y2 - y1) < 1) {
        parts.push(`M${f(stemX)} ${f(y1)}L${f(x2)} ${f(y2)}`);
      } else {
        const midX = (stemX + x2) / 2;
        parts.push(`M${f(stemX)} ${f(y1)}C${f(midX)} ${f(y1)} ${f(midX)} ${f(y2)} ${f(x2)} ${f(y2)}`);
      }
    }
    return parts.join('');
  }

  if (style === 'orthogonal') {
    const trunkX = x1 + Math.round(dx * 0.54);
    let busTop = y1;
    let busBottom = y1;
    for (let i = 0; i < children.length; i++) {
      const y2 = children[i]!.y2;
      if (y2 < busTop) busTop = y2;
      if (y2 > busBottom) busBottom = y2;
    }
    const parts: string[] = [`M${f(x1)} ${f(y1)}L${f(trunkX)} ${f(y1)}`];
    if (busBottom > busTop) {
      parts.push(`M${f(trunkX)} ${f(busTop)}L${f(trunkX)} ${f(busBottom)}`);
    }
    for (let i = 0; i < children.length; i++) {
      const { x2, y2 } = children[i]!;
      parts.push(`M${f(trunkX)} ${f(y2)}L${f(x2)} ${f(y2)}`);
    }
    return parts.join('');
  }

  // rounded：单一水平主干 + T 型交汇 + 无重叠垂直总线 + 子节点单圆角拐入
  const trunkX = x1 + Math.round(dx * 0.54);
  const parts: string[] = [`M${f(x1)} ${f(y1)}L${f(trunkX)} ${f(y1)}`];
  let busTop = y1;
  let busBottom = y1;
  for (let i = 0; i < children.length; i++) {
    const { x2, y2 } = children[i]!;
    if (Math.abs(y2 - y1) < 1) {
      parts.push(`M${f(trunkX)} ${f(y1)}L${f(x2)} ${f(y2)}`);
    } else {
      const s = y2 > y1 ? 1 : -1;
      const r = Math.max(0, Math.min(CORNER_RADIUS, Math.abs(y2 - y1), Math.abs(x2 - trunkX)));
      const turnY = y2 - s * r;
      if (turnY < busTop) busTop = turnY;
      if (turnY > busBottom) busBottom = turnY;
      parts.push(
        `M${f(trunkX)} ${f(turnY)}Q${f(trunkX)} ${f(y2)} ${f(trunkX + r)} ${f(y2)}L${f(x2)} ${f(y2)}`
      );
    }
  }
  if (busBottom > busTop) {
    parts.push(`M${f(trunkX)} ${f(busTop)}L${f(trunkX)} ${f(busBottom)}`);
  }
  return parts.join('');
}

function directCardOf(el: Element | null): HTMLElement | null {
  if (!el) return null;
  for (let i = 0; i < el.children.length; i++) {
    const child = el.children[i];
    if (child instanceof HTMLElement && child.classList.contains('node-card')) {
      return child;
    }
  }
  return null;
}

export function buildHorizontalRootGroupPath(
  style: ConnectorStyleId,
  side: 'up' | 'down',
  trunkX: number,
  startY: number,
  children: ReadonlyArray<{ x2: number; y2: number }>
): string {
  if (children.length === 0) return '';
  const f = (n: number): number => Math.round(n * 10) / 10;
  const s = side === 'down' ? 1 : -1;

  if (style === 'orthogonal') {
    const farY = side === 'down'
      ? Math.max(...children.map((c) => c.y2))
      : Math.min(...children.map((c) => c.y2));
    const parts: string[] = [`M${f(trunkX)} ${f(startY)}L${f(trunkX)} ${f(farY)}`];
    for (let i = 0; i < children.length; i++) {
      const { x2, y2 } = children[i]!;
      parts.push(`M${f(trunkX)} ${f(y2)}L${f(x2)} ${f(y2)}`);
    }
    return parts.join('');
  }

  // rounded：单条垂直主干 + 每个子节点 90° 单圆角水平接入
  const parts: string[] = [];
  let endTurnY = startY;
  for (let i = 0; i < children.length; i++) {
    const { x2, y2 } = children[i]!;
    const r = Math.max(0, Math.min(CORNER_RADIUS, Math.abs(y2 - startY), Math.abs(x2 - trunkX)));
    const turnY = y2 - s * r;
    if (side === 'down' ? turnY > endTurnY : turnY < endTurnY) {
      endTurnY = turnY;
    }
    if (r > 0) {
      parts.push(
        `M${f(trunkX)} ${f(turnY)}Q${f(trunkX)} ${f(y2)} ${f(trunkX + r)} ${f(y2)}L${f(x2)} ${f(y2)}`
      );
    } else {
      parts.push(`M${f(trunkX)} ${f(y2)}L${f(x2)} ${f(y2)}`);
    }
  }
  if (Math.abs(endTurnY - startY) > 0.1) {
    parts.unshift(`M${f(trunkX)} ${f(startY)}L${f(trunkX)} ${f(endTurnY)}`);
  }
  return parts.join('');
}

/**
 * 在 `.axes` 容器内绘制父子节点的 SVG 连接线。
 * 测量父子 `.node-card` 的视口坐标，减去 `.axes` 偏移后除以当前缩放比转为 SVG 用户坐标。
 */
export function createConnectors(
  canvasEl: HTMLElement,
  store: TimelineStore,
  getScale: () => number,
  beforeDraw?: () => void
): ConnectorsController {
  let svg: SVGSVGElement | null = null;
  let observer: ResizeObserver | null = null;
  let frame = 0;
  let destroyed = false;

  function ensureSvg(host: HTMLElement): SVGSVGElement {
    if (svg && svg.parentNode === host) return svg;
    // 同时挂上 .links 与 .connectors，兼容 app.css 的 .links 样式与新类名查询
    svg = svgEl('svg', { class: 'links connectors', 'aria-hidden': 'true' });
    host.insertBefore(svg, host.firstChild);
    return svg;
  }

  function drawAxis(
    targetSvg: SVGSVGElement,
    frag: DocumentFragment,
    axisEl: Element,
    vertical: boolean,
    style: ConnectorStyleId,
    ox: number,
    oy: number,
    scale: number
  ): void {
    void targetSvg;
    const lists = axisEl.querySelectorAll('.node-children');
    for (let i = 0; i < lists.length; i++) {
      const list = lists[i]!;
      const parentLi = list.parentElement;
      const parentCard = directCardOf(parentLi);
      if (!parentLi || !parentCard) continue;
      const color = parentLi.style.getPropertyValue('--branch').trim() || '#cccccc';
      const pr = parentCard.getBoundingClientRect();
      const x1 = ((vertical ? pr.right : pr.left + pr.width / 2) - ox) / scale;
      const y1 = ((vertical ? pr.top + pr.height / 2 : pr.bottom) - oy) / scale;

      if (vertical) {
        const children: Array<{ x2: number; y2: number }> = [];
        for (let j = 0; j < list.children.length; j++) {
          const li = list.children[j]!;
          if (!li.classList.contains('node')) continue;
          const card = directCardOf(li);
          if (!card) continue;
          const cr = card.getBoundingClientRect();
          children.push({
            x2: (cr.left - ox) / scale,
            y2: (cr.top + cr.height / 2 - oy) / scale,
          });
        }
        if (children.length > 0) {
          frag.appendChild(
            svgEl('path', {
              class: 'link',
              d: buildVerticalGroupPath(style, x1, y1, children),
              stroke: color,
              'stroke-width': 2,
              fill: 'none',
            })
          );
        }
        continue;
      }

      for (let j = 0; j < list.children.length; j++) {
        const li = list.children[j]!;
        if (!li.classList.contains('node')) continue;
        const card = directCardOf(li);
        if (!card) continue;
        const cr = card.getBoundingClientRect();
        const x2 = ((vertical ? cr.left : cr.left + cr.width / 2) - ox) / scale;
        const y2 = ((vertical ? cr.top + cr.height / 2 : cr.top) - oy) / scale;
        frag.appendChild(
          svgEl('path', {
            class: 'link',
            d: buildConnectorPath(style, x1, y1, x2, y2, vertical),
            stroke: color,
            'stroke-width': 2,
            fill: 'none',
          })
        );
      }
    }
  }

  function drawHorizontalAxis(
    frag: DocumentFragment,
    axisEl: HTMLElement,
    style: ConnectorStyleId,
    ox: number,
    oy: number,
    scale: number
  ): void {
    const f = (n: number): number => Math.round(n * 10) / 10;
    const bodyEl = axisEl.querySelector<HTMLElement>(':scope > .axis-body');
    const headEl = axisEl.querySelector<HTMLElement>(':scope > .axis-head');
    if (!bodyEl) return;

    const rootLis = Array.from(bodyEl.querySelectorAll<HTMLLIElement>(':scope > li.node-root'));

    // A) 横向主轴彩色连接段：head -> root[0] -> root[1] -> ...
    if (headEl && rootLis.length > 0) {
      const hr = headEl.getBoundingClientRect();
      const headRight = (hr.right - ox) / scale;
      const axisSpineY = parseFloat(axisEl.dataset.spineY || '');
      const axisRect = axisEl.getBoundingClientRect();
      const spineY = Number.isFinite(axisSpineY)
        ? (axisRect.top - oy) / scale + axisSpineY
        : (hr.top + hr.height / 2 - oy) / scale;

      let prevRight = headRight;
      for (let i = 0; i < rootLis.length; i++) {
        const rootLi = rootLis[i]!;
        const card = directCardOf(rootLi);
        if (!card) continue;
        const cr = card.getBoundingClientRect();
        const currLeft = (cr.left - ox) / scale;
        const currRight = (cr.right - ox) / scale;
        const color = rootLi.style.getPropertyValue('--branch').trim() || '#cccccc';
        if (currLeft > prevRight) {
          const span = currLeft - prevRight;
          const gap = Math.min(10, Math.max(2, span * 0.2));
          const sx1 = prevRight + gap;
          const sx2 = currLeft - gap;
          if (sx2 > sx1) {
            frag.appendChild(
              svgEl('path', {
                class: 'link link-axis-seg',
                d: `M${f(sx1)} ${f(spineY)}L${f(sx2)} ${f(spineY)}`,
                stroke: color,
                'stroke-width': 2,
                fill: 'none',
              })
            );
          }
        }
        prevRight = currRight;
      }
    }

    // B) 根节点 -> 一级子节点（从下/上中心出发的垂直主干 + 单圆角/直角水平接入）
    for (let i = 0; i < rootLis.length; i++) {
      const rootLi = rootLis[i]!;
      const list = rootLi.querySelector<HTMLElement>(':scope > .node-children');
      const parentCard = directCardOf(rootLi);
      if (!list || !parentCard) continue;
      const side: 'up' | 'down' = rootLi.dataset.branchSide === 'up' ? 'up' : 'down';
      const color = rootLi.style.getPropertyValue('--branch').trim() || '#cccccc';
      const pr = parentCard.getBoundingClientRect();
      const trunkX = (pr.left + pr.width / 2 - ox) / scale;
      const startY = ((side === 'down' ? pr.bottom : pr.top) - oy) / scale;
      const children: Array<{ x2: number; y2: number }> = [];
      for (let j = 0; j < list.children.length; j++) {
        const li = list.children[j]!;
        if (!li.classList.contains('node')) continue;
        const card = directCardOf(li);
        if (!card) continue;
        const cr = card.getBoundingClientRect();
        children.push({
          x2: (cr.left - ox) / scale,
          y2: (cr.top + cr.height / 2 - oy) / scale,
        });
      }
      if (children.length > 0) {
        frag.appendChild(
          svgEl('path', {
            class: 'link',
            d: buildHorizontalRootGroupPath(style, side, trunkX, startY, children),
            stroke: color,
            'stroke-width': 2,
            fill: 'none',
          })
        );
      }
    }

    // C) 一级 -> 二级及更深子树（向右展开的标准分组总线）
    const lists = axisEl.querySelectorAll('.node-children');
    for (let i = 0; i < lists.length; i++) {
      const list = lists[i]!;
      const parentLi = list.parentElement;
      if (!parentLi || parentLi.classList.contains('node-root')) continue;
      const parentCard = directCardOf(parentLi);
      if (!parentCard) continue;
      const color = parentLi.style.getPropertyValue('--branch').trim() || '#cccccc';
      const pr = parentCard.getBoundingClientRect();
      const x1 = (pr.right - ox) / scale;
      const y1 = (pr.top + pr.height / 2 - oy) / scale;
      const children: Array<{ x2: number; y2: number }> = [];
      for (let j = 0; j < list.children.length; j++) {
        const li = list.children[j]!;
        if (!li.classList.contains('node')) continue;
        const card = directCardOf(li);
        if (!card) continue;
        const cr = card.getBoundingClientRect();
        children.push({
          x2: (cr.left - ox) / scale,
          y2: (cr.top + cr.height / 2 - oy) / scale,
        });
      }
      if (children.length > 0) {
        frag.appendChild(
          svgEl('path', {
            class: 'link',
            d: buildVerticalGroupPath(style, x1, y1, children),
            stroke: color,
            'stroke-width': 2,
            fill: 'none',
          })
        );
      }
    }
  }

  function drawFishboneAxis(
    frag: DocumentFragment,
    axisEl: HTMLElement,
    ox: number,
    oy: number,
    scale: number
  ): void {
    const f = (n: number): number => Math.round(n * 10) / 10;
    const headEl = axisEl.querySelector<HTMLElement>(':scope > .axis-head');
    const bodyEl = axisEl.querySelector<HTMLElement>(':scope > .axis-body');
    if (!headEl || !bodyEl) return;

    const axisRect = axisEl.getBoundingClientRect();
    const axisOffsetX = (axisRect.left - ox) / scale;
    const axisOffsetY = (axisRect.top - oy) / scale;
    const hr = headEl.getBoundingClientRect();
    const headRight = (hr.right - ox) / scale;

    const parsedSpineY = parseFloat(axisEl.dataset.spineY || '');
    const spineYHost = Number.isFinite(parsedSpineY)
      ? axisOffsetY + parsedSpineY
      : (hr.top + hr.height / 2 - oy) / scale;

    const parsedEndX = parseFloat(axisEl.dataset.backboneEndX || '');
    const endXHost = Number.isFinite(parsedEndX)
      ? axisOffsetX + parsedEndX
      : (axisRect.right - ox) / scale;

    // A) 连续灰色水平主骨干
    if (endXHost > headRight) {
      frag.appendChild(
        svgEl('path', {
          class: 'link link-fishbone-spine',
          d: `M${f(headRight)} ${f(spineYHost)}L${f(endXHost)} ${f(spineYHost)}`,
          stroke: '#8b9095',
          'stroke-width': 2,
          fill: 'none',
        })
      );
    }

    const rootLis = Array.from(bodyEl.querySelectorAll<HTMLLIElement>(':scope > li.node-root'));

    // B) 60° 彩色主鱼骨 + C) 一级水平分支连线
    for (let i = 0; i < rootLis.length; i++) {
      const rootLi = rootLis[i]!;
      const color = rootLi.style.getPropertyValue('--branch').trim() || '#cccccc';
      const attachLocalX = parseFloat(rootLi.dataset.ribAttachX || '');
      const tipLocalX = parseFloat(rootLi.dataset.ribTipX || '');
      const tipLocalY = parseFloat(rootLi.dataset.ribTipY || '');
      if (
        !Number.isFinite(attachLocalX) ||
        !Number.isFinite(tipLocalX) ||
        !Number.isFinite(tipLocalY)
      ) {
        continue;
      }

      const attachX = axisOffsetX + attachLocalX;
      const tipX = axisOffsetX + tipLocalX;
      const tipY = axisOffsetY + tipLocalY;

      frag.appendChild(
        svgEl('path', {
          class: 'link link-fishbone-rib',
          d: `M${f(attachX)} ${f(spineYHost)}L${f(tipX)} ${f(tipY)}`,
          stroke: color,
          'stroke-width': 2,
          fill: 'none',
        })
      );

      const childrenEl = rootLi.querySelector<HTMLElement>(':scope > .node-children');
      if (!childrenEl) continue;
      for (let j = 0; j < childrenEl.children.length; j++) {
        const li = childrenEl.children[j]!;
        if (!li.classList.contains('node')) continue;
        const cCard = directCardOf(li);
        if (!cCard) continue;
        const cr = cCard.getBoundingClientRect();
        const cardLeft = (cr.left - ox) / scale;
        const cy = (cr.top + cr.height / 2 - oy) / scale;
        const ribX = attachX + Math.abs(cy - spineYHost) * COT60;
        if (cardLeft > ribX) {
          frag.appendChild(
            svgEl('path', {
              class: 'link link-fishbone-l1',
              d: `M${f(ribX)} ${f(cy)}L${f(cardLeft)} ${f(cy)}`,
              stroke: color,
              'stroke-width': 2,
              fill: 'none',
            })
          );
        }
      }
    }

    // D) 二级及以上固定鱼骨斜折线（忽略 store.viewState.connector 偏好）
    const lists = axisEl.querySelectorAll('.node-children');
    for (let i = 0; i < lists.length; i++) {
      const list = lists[i]!;
      const parentLi = list.parentElement;
      if (!parentLi || parentLi.classList.contains('node-root')) continue;
      const parentCard = directCardOf(parentLi);
      if (!parentCard) continue;
      const color = parentLi.style.getPropertyValue('--branch').trim() || '#cccccc';
      const pr = parentCard.getBoundingClientRect();
      const x1 = (pr.right - ox) / scale;
      const y1 = (pr.top + pr.height / 2 - oy) / scale;
      const children: Array<{ x2: number; y2: number }> = [];
      for (let j = 0; j < list.children.length; j++) {
        const li = list.children[j]!;
        if (!li.classList.contains('node')) continue;
        const card = directCardOf(li);
        if (!card) continue;
        const cr = card.getBoundingClientRect();
        children.push({
          x2: (cr.left - ox) / scale,
          y2: (cr.top + cr.height / 2 - oy) / scale,
        });
      }
      if (children.length > 0) {
        frag.appendChild(
          svgEl('path', {
            class: 'link',
            d: buildVerticalGroupPath('straight', x1, y1, children),
            stroke: color,
            'stroke-width': 2,
            fill: 'none',
          })
        );
      }
    }
  }

  function draw(): void {
    frame = 0;
    if (destroyed) return;
    beforeDraw?.();
    const host = canvasEl.querySelector<HTMLElement>('.axes');
    if (!host) return;
    const currentSvg = ensureSvg(host);
    clear(currentSvg);

    const orientation = store.viewState.view;
    const isFishbone =
      orientation === 'fishbone' ||
      canvasEl.dataset.orientation === 'fishbone' ||
      host.classList.contains('axes-fishbone');
    const isHorizontal =
      !isFishbone &&
      (orientation === 'horizontal' ||
        canvasEl.dataset.orientation === 'horizontal' ||
        host.classList.contains('axes-horizontal'));
    const style = isHorizontal
      ? effectiveConnectorForView('horizontal', store.viewState.connector)
      : connectorStyle(store.viewState.connector);
    const base = host.getBoundingClientRect();
    const rawScale = getScale();
    const scale = rawScale > 0 ? rawScale : 1;

    const ownerDoc = canvasEl.ownerDocument;
    const frag = ownerDoc.createDocumentFragment();
    const axes = host.querySelectorAll<HTMLElement>('.axis');
    for (let i = 0; i < axes.length; i++) {
      const axisEl = axes[i]!;
      if (isFishbone && !axisEl.classList.contains('axis-unfiled')) {
        drawFishboneAxis(frag, axisEl, base.left, base.top, scale);
      } else if (isHorizontal && !axisEl.classList.contains('axis-unfiled')) {
        drawHorizontalAxis(frag, axisEl, style, base.left, base.top, scale);
      } else {
        drawAxis(currentSvg, frag, axisEl, true, isFishbone ? 'straight' : style, base.left, base.top, scale);
      }
    }
    currentSvg.appendChild(frag);

    currentSvg.setAttribute('width', String(Math.ceil(host.offsetWidth)));
    currentSvg.setAttribute('height', String(Math.ceil(host.offsetHeight)));
  }

  function schedule(): void {
    if (destroyed || frame) return;
    frame = requestAnimationFrame(draw);
  }

  function observe(): void {
    if (observer) observer.disconnect();
    if (destroyed || typeof ResizeObserver === 'undefined') return;
    observer = new ResizeObserver(schedule);
    observer.observe(canvasEl);
    const targets = canvasEl.querySelectorAll('.axes, .node-card');
    for (let i = 0; i < targets.length; i++) {
      observer.observe(targets[i]!);
    }
  }

  function refresh(): void {
    if (destroyed) return;
    observe();
    draw();
  }

  const ownerDoc = canvasEl.ownerDocument;
  const ownerWin = ownerDoc.defaultView ?? window;
  ownerWin.addEventListener('resize', schedule);
  if (ownerDoc.fonts && ownerDoc.fonts.ready) {
    ownerDoc.fonts.ready
      .then(() => {
        if (!destroyed) schedule();
      })
      .catch(() => {
        // 忽略字体检测异常
      });
  }
  canvasEl.addEventListener('load', schedule, true);

  function destroy(): void {
    destroyed = true;
    if (frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    ownerWin.removeEventListener('resize', schedule);
    canvasEl.removeEventListener('load', schedule, true);
  }

  function observeCard(el: Element): void {
    if (destroyed || !observer) return;
    observer.observe(el);
  }

  return { refresh, schedule, observeCard, destroy };
}
