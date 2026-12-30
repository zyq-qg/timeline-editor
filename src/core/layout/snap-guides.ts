import type { FreeformPos } from '../model/types.ts';

export const COMMENT_PAD_X = 16;
export const COMMENT_PAD_TOP = 40;
export const COMMENT_PAD_BOTTOM = 16;
export const COMMENT_INNER_GAP = 18;
export const COMMENT_MIN_WIDTH = 200;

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

  if (bestX) {
    const gx = { ...(bestX as AxisCandidate).guide };
    if (gx.kind === 'align') {
      let minY = Math.min(gx.from, finalY - 8);
      let maxY = Math.max(gx.to, finalY + mh + 8);
      for (const peer of peers) {
        const pL = peer.x;
        const pR = peer.x + peer.width;
        const pCx = peer.x + peer.width / 2;
        if (
          Math.abs(pL - gx.coord) <= 1 ||
          Math.abs(pR - gx.coord) <= 1 ||
          Math.abs(pCx - gx.coord) <= 1
        ) {
          minY = Math.min(minY, peer.y - 8);
          maxY = Math.max(maxY, peer.y + peer.height + 8);
        }
      }
      gx.from = Math.round(minY);
      gx.to = Math.round(maxY);
    }
    guides.push(gx);
  }
  if (bestY) {
    const gy = { ...(bestY as AxisCandidate).guide };
    if (gy.kind === 'align') {
      let minX = Math.min(gy.from, finalX - 8);
      let maxX = Math.max(gy.to, finalX + mw + 8);
      for (const peer of peers) {
        const pT = peer.y;
        const pB = peer.y + peer.height;
        const pCy = peer.y + peer.height / 2;
        if (
          Math.abs(pT - gy.coord) <= 1 ||
          Math.abs(pB - gy.coord) <= 1 ||
          Math.abs(pCy - gy.coord) <= 1
        ) {
          minX = Math.min(minX, peer.x - 8);
          maxX = Math.max(maxX, peer.x + peer.width + 8);
        }
      }
      gy.from = Math.round(minX);
      gy.to = Math.round(maxX);
    }
    guides.push(gy);
  }

  return {
    x: Math.round(finalX),
    y: Math.round(finalY),
    snappedX: bestX !== null,
    snappedY: bestY !== null,
    guides,
  };
}

/** 计算包裹一组画板成员卡片的蓝图备注框外接几何矩形 */
export function computeCommentBounds(
  memberBoxes: readonly RectBox[]
): Omit<RectBox, 'id'> | null {
  if (memberBoxes.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxR = -Infinity;
  let maxB = -Infinity;
  for (const b of memberBoxes) {
    if (b.x < minX) minX = b.x;
    if (b.y < minY) minY = b.y;
    if (b.x + b.width > maxR) maxR = b.x + b.width;
    if (b.y + b.height > maxB) maxB = b.y + b.height;
  }
  const x = Math.max(8, Math.round(minX - COMMENT_PAD_X));
  const y = Math.max(8, Math.round(minY - COMMENT_PAD_TOP));
  const contentW = maxR - minX;
  const width = Math.max(COMMENT_MIN_WIDTH, Math.round(contentW + COMMENT_PAD_X * 2));
  const height = Math.round(maxB - minY + COMMENT_PAD_TOP + COMMENT_PAD_BOTTOM);
  return { x, y, width, height };
}

function rectsOverlap(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
  margin = 12
): boolean {
  return (
    a.x < b.x + b.width + margin &&
    a.x + a.width + margin > b.x &&
    a.y < b.y + b.height + margin &&
    a.y + a.height + margin > b.y
  );
}

/** 将一组卡片按紧凑流式网格打包成相对偏移量与包裹外框总宽高 */
function packGroupCards(
  cards: ReadonlyArray<{ id: string; width: number; height: number }>,
  maxRowWidth: number,
  gap = COMMENT_INNER_GAP
): {
  offsets: Record<string, FreeformPos>;
  innerWidth: number;
  innerHeight: number;
  frameWidth: number;
  frameHeight: number;
} {
  const offsets: Record<string, FreeformPos> = {};
  let cx = 0;
  let cy = 0;
  let rowH = 0;
  let maxRight = 0;

  for (const card of cards) {
    const w = Math.max(120, Math.ceil(card.width || 180));
    const h = Math.max(48, Math.ceil(card.height || 72));
    if (cx > 0 && cx + w > maxRowWidth) {
      cx = 0;
      cy += rowH + gap;
      rowH = 0;
    }
    offsets[card.id] = { x: cx, y: cy };
    cx += w + gap;
    if (cx - gap > maxRight) maxRight = cx - gap;
    if (h > rowH) rowH = h;
  }

  const innerWidth = Math.max(120, maxRight);
  const innerHeight = Math.max(48, cy + rowH);
  const frameWidth = Math.max(COMMENT_MIN_WIDTH, innerWidth + COMMENT_PAD_X * 2);
  const frameHeight = innerHeight + COMMENT_PAD_TOP + COMMENT_PAD_BOTTOM;
  return { offsets, innerWidth, innerHeight, frameWidth, frameHeight };
}

/**
 * 为多个选中的（可能原本不相邻的）画板节点计算自动聚拢位置：
 * - 按原阅读顺序（先行带后列）紧密排列成整齐区块；
 * - 锚点优先取选中群原左上角，若与未选中的障碍物（卡片或其他备注框）重叠则自动寻找最近空位。
 */
export function computeCommentGatherPositions(
  selectedBoxes: readonly RectBox[],
  obstacleBoxes: readonly RectBox[],
  containerWidth = 860
): Record<string, FreeformPos> {
  if (selectedBoxes.length === 0) return {};
  const sorted = [...selectedBoxes].sort((a, b) => {
    if (Math.abs(a.y - b.y) <= 36) return a.x - b.x;
    return a.y - b.y;
  });

  const cols = Math.max(1, Math.min(3, Math.ceil(Math.sqrt(sorted.length))));
  const avgW =
    sorted.reduce((sum, b) => sum + Math.max(120, b.width || 180), 0) / sorted.length;
  const idealRowW = Math.min(
    Math.max(avgW * cols + COMMENT_INNER_GAP * (cols - 1), 360),
    Math.max(360, containerWidth - COMMENT_PAD_X * 2 - 48)
  );
  const packed = packGroupCards(sorted, idealRowW, COMMENT_INNER_GAP);

  let minX = Infinity;
  let minY = Infinity;
  for (const b of sorted) {
    if (b.x < minX) minX = b.x;
    if (b.y < minY) minY = b.y;
  }

  let frameX = Math.max(16, Math.round(minX - COMMENT_PAD_X));
  let frameY = Math.max(16, Math.round(minY - COMMENT_PAD_TOP));

  const candidate = { x: frameX, y: frameY, width: packed.frameWidth, height: packed.frameHeight };
  const collides = obstacleBoxes.some((obs) => rectsOverlap(candidate, obs, 14));
  if (collides) {
    const free = findNextFreeSlot(
      obstacleBoxes,
      packed.frameWidth,
      packed.frameHeight,
      Math.max(containerWidth, packed.frameWidth + 40),
      24,
      16
    );
    frameX = free.x;
    frameY = free.y;
  }

  const out: Record<string, FreeformPos> = {};
  for (const b of sorted) {
    const rel = packed.offsets[b.id]!;
    out[b.id] = {
      x: Math.round(frameX + COMMENT_PAD_X + rel.x),
      y: Math.round(frameY + COMMENT_PAD_TOP + rel.y),
    };
  }
  return out;
}

/**
 * 含备注组的自动整理排布：
 * - 先在各备注组内部紧凑排布成员卡片，将每个备注组视为不可拆散的整体宏块；
 * - 再将全部备注组宏块与未分组的独立卡片一起流式排布，输出每张卡片的最终绝对坐标。
 */
export function computeAutoTidyWithComments(
  cards: ReadonlyArray<{ id: string; width: number; height: number }>,
  comments: ReadonlyArray<{ id: string; nodeIds: readonly string[] }>,
  containerWidth: number,
  gap = 24,
  padding = 20
): Record<string, FreeformPos> {
  if (comments.length === 0) {
    return computeAutoTidyPositions(cards, containerWidth, 20, padding);
  }
  const cardById = new Map<string, { id: string; width: number; height: number }>();
  for (const c of cards) cardById.set(c.id, c);

  interface MacroBlock {
    id: string;
    width: number;
    height: number;
    kind: 'card' | 'comment';
    memberOffsets?: Record<string, FreeformPos>;
  }

  const groupedIds = new Set<string>();
  const blocks: MacroBlock[] = [];
  const usableW = Math.max(320, containerWidth - padding * 2);

  for (const cm of comments) {
    const members: Array<{ id: string; width: number; height: number }> = [];
    for (const nid of cm.nodeIds) {
      if (groupedIds.has(nid)) continue;
      const card = cardById.get(nid);
      if (card) {
        groupedIds.add(nid);
        members.push(card);
      }
    }
    if (members.length === 0) continue;
    const cols = Math.max(1, Math.min(3, Math.ceil(Math.sqrt(members.length))));
    const avgW = members.reduce((s, m) => s + Math.max(120, m.width || 180), 0) / members.length;
    const maxInnerW = Math.min(
      Math.max(avgW * cols + COMMENT_INNER_GAP * (cols - 1), 320),
      Math.max(240, usableW - COMMENT_PAD_X * 2)
    );
    const packed = packGroupCards(members, maxInnerW, COMMENT_INNER_GAP);
    blocks.push({
      id: cm.id,
      width: packed.frameWidth,
      height: packed.frameHeight,
      kind: 'comment',
      memberOffsets: packed.offsets,
    });
  }

  for (const c of cards) {
    if (groupedIds.has(c.id)) continue;
    blocks.push({
      id: c.id,
      width: Math.max(120, Math.ceil(c.width || 180)),
      height: Math.max(48, Math.ceil(c.height || 72)),
      kind: 'card',
    });
  }

  const blockPos = computeAutoTidyPositions(blocks, containerWidth, gap, padding);
  const out: Record<string, FreeformPos> = {};
  for (const b of blocks) {
    const bp = blockPos[b.id]!;
    if (b.kind === 'card') {
      out[b.id] = bp;
    } else if (b.memberOffsets) {
      for (const nid of Object.keys(b.memberOffsets)) {
        const rel = b.memberOffsets[nid]!;
        out[nid] = {
          x: Math.round(bp.x + COMMENT_PAD_X + rel.x),
          y: Math.round(bp.y + COMMENT_PAD_TOP + rel.y),
        };
      }
    }
  }
  return out;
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
