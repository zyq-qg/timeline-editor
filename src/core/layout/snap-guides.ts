import type { FreeformPos } from '../model/types.ts';

export interface RectBox {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SnapGuideLine {
  orientation: 'v' | 'h';
  coord: number;
  from: number;
  to: number;
  kind: 'align' | 'gap';
}

export interface FreeformSnapOptions {
  /** 磁吸距离阈值（像素，默认 6） */
  threshold?: number;
  /** 标准相邻间距吸附目标（像素，默认 20） */
  defaultGap?: number;
  /** 按住 Alt 时临时关闭磁吸 */
  disableSnap?: boolean;
  /** 画板最小边距（像素，默认 16） */
  minPad?: number;
}

export interface FreeformSnapResult {
  x: number;
  y: number;
  snappedX: boolean;
  snappedY: boolean;
  guides: SnapGuideLine[];
}

interface AxisCandidate {
  pos: number;
  dist: number;
  guide: SnapGuideLine;
}

function spansOverlap(a1: number, a2: number, b1: number, b2: number): boolean {
  return Math.max(a1, b1) < Math.min(a2, b2);
}

/**
 * 异形卡片 6 轴智能磁吸对齐引擎（零 DOM 依赖，纯几何计算）：
 * - X 轴：左对左、左对右、水平中线、右对右、右对左、标准横向间距；
 * - Y 轴：顶对顶、顶对底、垂直中线、底对底、底对顶、标准纵向间距；
 * - 三卡等间距：当目标卡片位于两张水平/垂直对齐卡片之间或相邻位置时自动提示等间距。
 */
export function computeFreeformSnap(
  moving: Omit<RectBox, 'id'>,
  peers: readonly RectBox[],
  opts?: FreeformSnapOptions
): FreeformSnapResult {
  const threshold = opts?.threshold ?? 6;
  const defaultGap = opts?.defaultGap ?? 20;
  const minPad = opts?.minPad ?? 16;
  const baseX = Math.max(minPad, Math.round(moving.x));
  const baseY = Math.max(minPad, Math.round(moving.y));

  if (opts?.disableSnap || peers.length === 0) {
    return { x: baseX, y: baseY, snappedX: false, snappedY: false, guides: [] };
  }

  let bestX: AxisCandidate | null = null;
  let bestY: AxisCandidate | null = null;

  const tryX = (targetX: number, guideCoord: number, fromY: number, toY: number, kind: 'align' | 'gap'): void => {
    const clampedX = Math.max(minPad, targetX);
    const dist = Math.abs(baseX - clampedX);
    if (dist > threshold) return;
    if (!bestX || dist < bestX.dist || (dist === bestX.dist && kind === 'align' && bestX.guide.kind === 'gap')) {
      bestX = {
        pos: clampedX,
        dist,
        guide: {
          orientation: 'v',
          coord: Math.round(guideCoord),
          from: Math.round(Math.min(fromY, toY)),
          to: Math.round(Math.max(fromY, toY)),
          kind,
        },
      };
    }
  };

  const tryY = (targetY: number, guideCoord: number, fromX: number, toX: number, kind: 'align' | 'gap'): void => {
    const clampedY = Math.max(minPad, targetY);
    const dist = Math.abs(baseY - clampedY);
    if (dist > threshold) return;
    if (!bestY || dist < bestY.dist || (dist === bestY.dist && kind === 'align' && bestY.guide.kind === 'gap')) {
      bestY = {
        pos: clampedY,
        dist,
        guide: {
          orientation: 'h',
          coord: Math.round(guideCoord),
          from: Math.round(Math.min(fromX, toX)),
          to: Math.round(Math.max(fromX, toX)),
          kind,
        },
      };
    }
  };

  const mw = moving.width;
  const mh = moving.height;
  const mLeft = baseX;
  const mRight = baseX + mw;
  const mTop = baseY;
  const mBottom = baseY + mh;

  for (const peer of peers) {
    const pLeft = peer.x;
    const pRight = peer.x + peer.width;
    const pCx = peer.x + peer.width / 2;
    const pTop = peer.y;
    const pBottom = peer.y + peer.height;
    const pCy = peer.y + peer.height / 2;

    const spanFromY = Math.min(mTop, pTop) - 8;
    const spanToY = Math.max(mBottom, pBottom) + 8;
    const spanFromX = Math.min(mLeft, pLeft) - 8;
    const spanToX = Math.max(mRight, pRight) + 8;

    // X 轴 5 种边缘与中线对齐
    tryX(pLeft, pLeft, spanFromY, spanToY, 'align');
    tryX(pRight, pRight, spanFromY, spanToY, 'align');
    tryX(pCx - mw / 2, pCx, spanFromY, spanToY, 'align');
    tryX(pRight - mw, pRight, spanFromY, spanToY, 'align');
    tryX(pLeft - mw, pLeft, spanFromY, spanToY, 'align');

    // Y 轴 5 种边缘与中线对齐
    tryY(pTop, pTop, spanFromX, spanToX, 'align');
    tryY(pBottom, pBottom, spanFromX, spanToX, 'align');
    tryY(pCy - mh / 2, pCy, spanFromX, spanToX, 'align');
    tryY(pBottom - mh, pBottom, spanFromX, spanToX, 'align');
    tryY(pTop - mh, pTop, spanFromX, spanToX, 'align');

    // 同行/同列相邻标准间距吸附
    if (spansOverlap(mTop, mBottom, pTop, pBottom)) {
      const midY = (Math.max(mTop, pTop) + Math.min(mBottom, pBottom)) / 2;
      tryX(pRight + defaultGap, pRight + defaultGap / 2, midY - 12, midY + 12, 'gap');
      tryX(pLeft - defaultGap - mw, pLeft - defaultGap / 2, midY - 12, midY + 12, 'gap');
    }
    if (spansOverlap(mLeft, mRight, pLeft, pRight)) {
      const midX = (Math.max(mLeft, pLeft) + Math.min(mRight, pRight)) / 2;
      tryY(pBottom + defaultGap, pBottom + defaultGap / 2, midX - 12, midX + 12, 'gap');
      tryY(pTop - defaultGap - mh, pTop - defaultGap / 2, midX - 12, midX + 12, 'gap');
    }
  }

  // 三卡等间距检测（同行或同列）
  if (peers.length >= 2) {
    const rowPeers = peers
      .filter((p) => spansOverlap(mTop, mBottom, p.y, p.y + p.height))
      .sort((a, b) => a.x - b.x);
    for (let i = 0; i < rowPeers.length - 1; i++) {
      const a = rowPeers[i]!;
      const b = rowPeers[i + 1]!;
      const gapAB = b.x - (a.x + a.width);
      if (gapAB < 4) continue;
      const midY = Math.max(mTop, a.y, b.y) + 12;
      // 放在 b 右侧
      tryX(b.x + b.width + gapAB, b.x + b.width + gapAB / 2, midY - 10, midY + 10, 'gap');
      // 放在 a 左侧
      tryX(a.x - gapAB - mw, a.x - gapAB / 2, midY - 10, midY + 10, 'gap');
      // 居中插入 a 和 b 之间
      const avail = b.x - (a.x + a.width) - mw;
      if (avail >= 8) {
        const centeredX = a.x + a.width + avail / 2;
        tryX(centeredX, centeredX + mw / 2, midY - 12, midY + 12, 'gap');
      }
    }

    const colPeers = peers
      .filter((p) => spansOverlap(mLeft, mRight, p.x, p.x + p.width))
      .sort((a, b) => a.y - b.y);
    for (let i = 0; i < colPeers.length - 1; i++) {
      const a = colPeers[i]!;
      const b = colPeers[i + 1]!;
      const gapAB = b.y - (a.y + a.height);
      if (gapAB < 4) continue;
      const midX = Math.max(mLeft, a.x, b.x) + 12;
      tryY(b.y + b.height + gapAB, b.y + b.height + gapAB / 2, midX - 10, midX + 10, 'gap');
      tryY(a.y - gapAB - mh, a.y - gapAB / 2, midX - 10, midX + 10, 'gap');
    }
  }

  const guides: SnapGuideLine[] = [];
  const finalX = bestX ? (bestX as AxisCandidate).pos : baseX;
  const finalY = bestY ? (bestY as AxisCandidate).pos : baseY;
  if (bestX) guides.push((bestX as AxisCandidate).guide);
  if (bestY) guides.push((bestY as AxisCandidate).guide);

  return {
    x: Math.round(finalX),
    y: Math.round(finalY),
    snappedX: bestX !== null,
    snappedY: bestY !== null,
    guides,
  };
}

/** 按实际渲染宽高流式自动排布异形卡片（行高取本行最高卡片高度，绝不重叠） */
export function computeAutoTidyPositions(
  cards: ReadonlyArray<{ id: string; width: number; height: number }>,
  containerWidth: number,
  gap = 20,
  padding = 20
): Record<string, FreeformPos> {
  const result: Record<string, FreeformPos> = {};
  const usableWidth = Math.max(260, containerWidth - padding * 2);
  let cursorX = padding;
  let cursorY = padding;
  let rowHeight = 0;

  for (const card of cards) {
    const w = Math.max(120, Math.ceil(card.width || 180));
    const h = Math.max(48, Math.ceil(card.height || 72));
    if (cursorX > padding && cursorX + w - padding > usableWidth) {
      cursorX = padding;
      cursorY += rowHeight + gap;
      rowHeight = 0;
    }
    result[card.id] = { x: cursorX, y: cursorY };
    cursorX += w + gap;
    if (h > rowHeight) rowHeight = h;
  }

  return result;
}

/** 为新建的无坐标游离节点寻找一个尽量不遮挡已有卡片的空位 */
export function findNextFreeSlot(
  existing: readonly RectBox[],
  cardWidth = 180,
  cardHeight = 76,
  containerWidth = 860,
  gap = 20,
  padding = 20
): FreeformPos {
  if (existing.length === 0) return { x: padding, y: padding };
  const maxX = Math.max(padding + cardWidth, containerWidth - padding - cardWidth);
  for (let y = padding; y < padding + 2400; y += Math.max(44, Math.round(cardHeight * 0.6))) {
    for (let x = padding; x <= maxX; x += cardWidth + gap) {
      const collides = existing.some(
        (box) =>
          x < box.x + box.width + gap / 2 &&
          x + cardWidth + gap / 2 > box.x &&
          y < box.y + box.height + gap / 2 &&
          y + cardHeight + gap / 2 > box.y
      );
      if (!collides) return { x, y };
    }
  }
  const lowest = existing.reduce((m, b) => Math.max(m, b.y + b.height), padding);
  return { x: padding, y: lowest + gap };
}
