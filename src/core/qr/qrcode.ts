/**
 * 纯 TypeScript 零依赖 QR Code 生成器（ISO/IEC 18004 Byte 模式，纠错等级 L，Version 1~10）。
 * 支持输出终端 UTF-8 半高块二维码字符串，以及供前端 svgEl 渲染的矩阵布尔二维数组。
 */

export type QrMatrix = boolean[][];

interface VersionSpec {
  version: number;
  size: number;
  dataCodewords: number;
  ecPerBlock: number;
  blocksGroup1: number;
  dataPerBlock1: number;
  blocksGroup2: number;
  dataPerBlock2: number;
  alignment: readonly number[];
}

// ISO/IEC 18004 Table 7 & 9 — EC Level L
const VERSION_SPECS: readonly VersionSpec[] = [
  { version: 1, size: 21, dataCodewords: 19, ecPerBlock: 7, blocksGroup1: 1, dataPerBlock1: 19, blocksGroup2: 0, dataPerBlock2: 0, alignment: [] },
  { version: 2, size: 25, dataCodewords: 34, ecPerBlock: 10, blocksGroup1: 1, dataPerBlock1: 34, blocksGroup2: 0, dataPerBlock2: 0, alignment: [6, 18] },
  { version: 3, size: 29, dataCodewords: 55, ecPerBlock: 15, blocksGroup1: 1, dataPerBlock1: 55, blocksGroup2: 0, dataPerBlock2: 0, alignment: [6, 22] },
  { version: 4, size: 33, dataCodewords: 80, ecPerBlock: 20, blocksGroup1: 1, dataPerBlock1: 80, blocksGroup2: 0, dataPerBlock2: 0, alignment: [6, 26] },
  { version: 5, size: 37, dataCodewords: 108, ecPerBlock: 26, blocksGroup1: 1, dataPerBlock1: 108, blocksGroup2: 0, dataPerBlock2: 0, alignment: [6, 30] },
  { version: 6, size: 41, dataCodewords: 136, ecPerBlock: 18, blocksGroup1: 2, dataPerBlock1: 68, blocksGroup2: 0, dataPerBlock2: 0, alignment: [6, 34] },
  { version: 7, size: 45, dataCodewords: 156, ecPerBlock: 20, blocksGroup1: 2, dataPerBlock1: 78, blocksGroup2: 0, dataPerBlock2: 0, alignment: [6, 22, 38] },
  { version: 8, size: 49, dataCodewords: 194, ecPerBlock: 24, blocksGroup1: 2, dataPerBlock1: 97, blocksGroup2: 0, dataPerBlock2: 0, alignment: [6, 24, 42] },
  { version: 9, size: 53, dataCodewords: 232, ecPerBlock: 30, blocksGroup1: 2, dataPerBlock1: 116, blocksGroup2: 0, dataPerBlock2: 0, alignment: [6, 26, 46] },
  { version: 10, size: 57, dataCodewords: 274, ecPerBlock: 18, blocksGroup1: 2, dataPerBlock1: 68, blocksGroup2: 2, dataPerBlock2: 69, alignment: [6, 28, 50] },
];

// GF(256) with primitive polynomial 0x11D
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255]!;
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a]! + GF_LOG[b]!]!;
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i]!;
    for (let j = 0; j < poly.length; j++) {
      next[j] = next[j]! ^ poly[j]!;
      next[j + 1] = next[j + 1]! ^ gfMul(poly[j]!, factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEc(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGeneratorPoly(ecCount);
  const res = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i]! ^ res[0]!;
    res.copyWithin(0, 1);
    res[ecCount - 1] = 0;
    for (let j = 0; j < ecCount; j++) {
      res[j] = res[j]! ^ gfMul(gen[j + 1]!, factor);
    }
  }
  return res;
}

function pickSpec(byteLen: number): VersionSpec {
  for (const spec of VERSION_SPECS) {
    const countBits = spec.version <= 9 ? 8 : 16;
    const totalBits = 4 + countBits + byteLen * 8;
    if (Math.ceil(totalBits / 8) <= spec.dataCodewords) {
      return spec;
    }
  }
  throw new Error(`二维码内容过长（${byteLen} 字节），超出 v10 容量`);
}

function encodeCodewords(bytes: Uint8Array, spec: VersionSpec): Uint8Array {
  const bits: number[] = [];
  const pushBits = (val: number, len: number): void => {
    for (let i = len - 1; i >= 0; i--) {
      bits.push((val >>> i) & 1);
    }
  };
  // Byte mode indicator: 0100
  pushBits(0b0100, 4);
  pushBits(bytes.length, spec.version <= 9 ? 8 : 16);
  for (const b of bytes) pushBits(b, 8);

  const maxBits = spec.dataCodewords * 8;
  const term = Math.min(4, maxBits - bits.length);
  for (let i = 0; i < term; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const data = new Uint8Array(spec.dataCodewords);
  let idx = 0;
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j]!;
    data[idx++] = byte;
  }
  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (idx < spec.dataCodewords) {
    data[idx++] = padBytes[padIdx % 2]!;
    padIdx++;
  }

  // Split blocks & compute RS EC
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;
  for (let i = 0; i < spec.blocksGroup1; i++) {
    const blk = data.slice(offset, offset + spec.dataPerBlock1);
    offset += spec.dataPerBlock1;
    dataBlocks.push(blk);
    ecBlocks.push(rsComputeEc(blk, spec.ecPerBlock));
  }
  for (let i = 0; i < spec.blocksGroup2; i++) {
    const blk = data.slice(offset, offset + spec.dataPerBlock2);
    offset += spec.dataPerBlock2;
    dataBlocks.push(blk);
    ecBlocks.push(rsComputeEc(blk, spec.ecPerBlock));
  }

  const out: number[] = [];
  const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
  for (let i = 0; i < maxDataLen; i++) {
    for (const blk of dataBlocks) {
      if (i < blk.length) out.push(blk[i]!);
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (const ec of ecBlocks) {
      out.push(ec[i]!);
    }
  }
  return new Uint8Array(out);
}

function buildFormatBits(ecLevelBits: number, mask: number): number {
  const data = (ecLevelBits << 3) | mask;
  let rem = data << 10;
  for (let i = 14; i >= 10; i--) {
    if ((rem >>> i) & 1) {
      rem ^= 0x537 << (i - 10);
    }
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function buildVersionBits(version: number): number {
  let rem = version << 12;
  for (let i = 17; i >= 12; i--) {
    if ((rem >>> i) & 1) {
      rem ^= 0x1f25 << (i - 12);
    }
  }
  return (version << 12) | rem;
}

/** 生成 QR Code 布尔矩阵（true = 深色模块） */
export function encodeQrMatrix(text: string): QrMatrix {
  const bytes = new TextEncoder().encode(text);
  const spec = pickSpec(bytes.length);
  const size = spec.size;
  const codewords = encodeCodewords(bytes, spec);

  const modules: QrMatrix = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const isFunc: QrMatrix = Array.from({ length: size }, () => Array<boolean>(size).fill(false));

  const setFunc = (r: number, c: number, val: boolean): void => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    modules[r]![c] = val;
    isFunc[r]![c] = true;
  };

  const drawFinder = (top: number, left: number): void => {
    for (let dy = -1; dy <= 7; dy++) {
      for (let dx = -1; dx <= 7; dx++) {
        const rr = top + dy;
        const cc = left + dx;
        if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
        const inside = dx >= 0 && dx <= 6 && dy >= 0 && dy <= 6;
        const dark =
          inside &&
          (dx === 0 || dx === 6 || dy === 0 || dy === 6 || (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4));
        setFunc(rr, cc, dark);
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  const align = spec.alignment;
  for (let i = 0; i < align.length; i++) {
    for (let j = 0; j < align.length; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === align.length - 1) || (i === align.length - 1 && j === 0)) {
        continue;
      }
      const cy = align[i]!;
      const cx = align[j]!;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const dark = Math.max(Math.abs(dx), Math.abs(dy)) !== 1;
          setFunc(cy + dy, cx + dx, dark);
        }
      }
    }
  }

  // Dark module
  setFunc(size - 8, 8, true);

  // Reserve format info
  for (let i = 0; i <= 8; i++) {
    if (!isFunc[8]![i]) setFunc(8, i, false);
    if (!isFunc[i]![8]) setFunc(i, 8, false);
  }
  for (let i = 0; i < 8; i++) {
    if (!isFunc[8]![size - 1 - i]) setFunc(8, size - 1 - i, false);
    if (!isFunc[size - 1 - i]![8]) setFunc(size - 1 - i, 8, false);
  }

  // Version info (v7+)
  if (spec.version >= 7) {
    const vBits = buildVersionBits(spec.version);
    for (let i = 0; i < 18; i++) {
      const bit = ((vBits >>> i) & 1) === 1;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFunc(a, b, bit);
      setFunc(b, a, bit);
    }
  }

  // Place data bits (zigzag)
  const bitStream: boolean[] = [];
  for (const byte of codewords) {
    for (let i = 7; i >= 0; i--) bitStream.push(((byte >>> i) & 1) === 1);
  }

  let bitIdx = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        const upward = ((right + 1) & 2) === 0;
        const r = upward ? size - 1 - vert : vert;
        if (!isFunc[r]![c] && bitIdx < bitStream.length) {
          modules[r]![c] = bitStream[bitIdx++]!;
        }
      }
    }
  }

  // Mask 0: (r + c) % 2 === 0 (EC Level L = 0b01)
  const mask = 0;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!isFunc[r]![c] && (r + c) % 2 === 0) {
        modules[r]![c] = !modules[r]![c];
      }
    }
  }

  // Apply format info (ISO/IEC 18004 Figure 25: bit 14 = MSB, bit 0 = LSB)
  const fmt = buildFormatBits(0b01, mask);
  const fmtBit = (bitIndex: number): boolean => ((fmt >>> bitIndex) & 1) === 1;
  // Copy 1: 左上水平条 bit 14..7，左上垂直条 bit 6..0
  for (let i = 0; i <= 5; i++) setFunc(8, i, fmtBit(14 - i));
  setFunc(8, 7, fmtBit(8));
  setFunc(8, 8, fmtBit(7));
  setFunc(7, 8, fmtBit(6));
  for (let i = 0; i <= 5; i++) setFunc(5 - i, 8, fmtBit(5 - i));

  // Copy 2: 左下垂直条 bit 14..8，右上水平条 bit 7..0
  for (let i = 0; i < 7; i++) setFunc(size - 1 - i, 8, fmtBit(14 - i));
  for (let i = 0; i < 8; i++) setFunc(8, size - 8 + i, fmtBit(7 - i));

  return modules;
}

/**
 * 渲染终端 UTF-8 半高块二维码（默认 4 模块 ISO 标准静区）。
 * 默认按深色背景（黑底白字）终端输出；浅色背景终端可传 `invert = true`。
 */
export function renderQrTerminal(text: string, margin = 4, invert = false): string {
  const mat = encodeQrMatrix(text);
  const size = mat.length;
  const full = size + margin * 2;
  const at = (r: number, c: number): boolean => {
    const mr = r - margin;
    const mc = c - margin;
    if (mr < 0 || mc < 0 || mr >= size || mc >= size) return false;
    return mat[mr]![mc] === true;
  };
  const lines: string[] = [];
  for (let r = 0; r < full; r += 2) {
    let line = '';
    for (let c = 0; c < full; c++) {
      const top = invert ? !at(r, c) : at(r, c);
      const bottom = invert
        ? !(r + 1 < full ? at(r + 1, c) : false)
        : r + 1 < full
          ? at(r + 1, c)
          : false;
      if (top && bottom) line += ' ';
      else if (top && !bottom) line += '▄';
      else if (!top && bottom) line += '▀';
      else line += '█';
    }
    lines.push(line);
  }
  return lines.join('\n');
}

/** 生成用于前端 svgEl 渲染的 QR SVG path d 属性与边长（默认 4 模块标准静区） */
export function renderQrSvgData(text: string, margin = 4): { size: number; pathData: string } {
  const mat = encodeQrMatrix(text);
  const n = mat.length;
  const parts: string[] = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (mat[r]![c]) {
        parts.push(`M${c + margin},${r + margin}h1v1h-1z`);
      }
    }
  }
  return { size: n + margin * 2, pathData: parts.join('') };
}
