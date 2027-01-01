import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import type http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { Duplex } from 'node:stream';
import {
  encodeQrMatrix,
  renderQrSvgData,
  renderQrTerminal,
  type QrMatrix,
} from '../../src/core/qr/qrcode.ts';
import { parseCliArgs, resolveProjectTarget } from '../../src/server/cli.ts';
import { filterAndSortLanInterfaces } from '../../src/server/lan-server.ts';
import {
  computeWsAcceptKey,
  createWsHub,
  decodeWsFrame,
  encodeWsFrame,
} from '../../src/server/ws-server.ts';

/** 独立 ISO/IEC 18004 反向解码器（校验格式信息位序、去掩码、锯齿读取、RS 零伴随式与 Byte 模式还原） */
function decodeQrByteModeUrl(mat: QrMatrix): string {
  const size = mat.length;
  const version = (size - 17) / 4;
  assert.ok(Number.isInteger(version) && version >= 1 && version <= 6, `仅用于 v1~v6 测试验证，实际 v${version}`);

  // 1. 按 ISO/IEC 18004 Figure 25 读出两份 15 位格式信息（bit 14 = MSB, bit 0 = LSB）
  const readBit = (r: number, c: number): number => (mat[r]![c] ? 1 : 0);
  let fmt1 = 0;
  const copy1Coords: Array<[number, number]> = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  ];
  for (const [r, c] of copy1Coords) fmt1 = (fmt1 << 1) | readBit(r, c);

  let fmt2 = 0;
  for (let i = 0; i < 7; i++) fmt2 = (fmt2 << 1) | readBit(size - 1 - i, 8);
  for (let i = 0; i < 8; i++) fmt2 = (fmt2 << 1) | readBit(8, size - 8 + i);

  assert.equal(fmt1, fmt2, '左上与左下/右上两份 15 位格式信息必须完全一致');
  const unmaskedFmt = fmt1 ^ 0x5412;
  const ecAndMask = unmaskedFmt >>> 10;
  assert.equal(ecAndMask, (0b01 << 3) | 0, '格式头必须正确解码为 EC=L (0b01) 且 Mask=0');

  // 校验 BCH(15,5) 余数为 0
  let rem = unmaskedFmt;
  for (let i = 14; i >= 10; i--) {
    if ((rem >>> i) & 1) rem ^= 0x537 << (i - 10);
  }
  assert.equal(rem, 0, '格式信息 BCH(15,5) 校验余数必须为 0');
  assert.equal(mat[size - 8]![8], true, 'Dark Module 必须为深色');

  // 2. 构造功能区掩码（定位角、时序线、对齐块、格式信息区）
  const isFunc: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const markRect = (r0: number, c0: number, r1: number, c1: number) => {
    for (let r = Math.max(0, r0); r <= Math.min(size - 1, r1); r++) {
      for (let c = Math.max(0, c0); c <= Math.min(size - 1, c1); c++) {
        isFunc[r]![c] = true;
      }
    }
  };
  markRect(0, 0, 8, 8);
  markRect(0, size - 8, 8, size - 1);
  markRect(size - 8, 0, size - 1, 8);
  for (let i = 0; i < size; i++) {
    isFunc[6]![i] = true;
    isFunc[i]![6] = true;
  }
  const alignCenter = version >= 2 ? 10 + 4 * version : -1; // v2=18, v3=22, v4=26, v5=30, v6=34
  if (alignCenter > 0) {
    markRect(alignCenter - 2, alignCenter - 2, alignCenter + 2, alignCenter + 2);
  }

  // 3. 锯齿读取全部非功能位并撤销 Mask 0: (r + c) % 2 === 0
  const bits: number[] = [];
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        const upward = ((right + 1) & 2) === 0;
        const r = upward ? size - 1 - vert : vert;
        if (!isFunc[r]![c]) {
          let bit = readBit(r, c);
          if ((r + c) % 2 === 0) bit ^= 1;
          bits.push(bit);
        }
      }
    }
  }

  const codewords: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j]!;
    codewords.push(b);
  }

  // 4. 验证单块版本（v1~v5）的 Reed-Solomon 伴随式全为 0
  const ecCountByVersion: Record<number, number> = { 1: 7, 2: 10, 3: 15, 4: 20, 5: 26 };
  const ecCount = ecCountByVersion[version];
  if (ecCount) {
    const gfExp = new Uint8Array(512);
    const gfLog = new Uint8Array(256);
    let x = 1;
    for (let i = 0; i < 255; i++) {
      gfExp[i] = x;
      gfLog[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) gfExp[i] = gfExp[i - 255]!;
    const gfMul = (a: number, b: number) => (a === 0 || b === 0 ? 0 : gfExp[gfLog[a]! + gfLog[b]!]!);
    for (let s = 0; s < ecCount; s++) {
      let acc = 0;
      const root = gfExp[s]!;
      for (const cw of codewords) {
        acc = gfMul(acc, root) ^ cw;
      }
      assert.equal(acc, 0, `RS 伴随式 S_${s} 必须为 0`);
    }
  }

  // 5. 解析 Byte 模式数据头（0100 + 8-bit 长度 + UTF-8 字节）
  const readBits = (arr: number[], pos: number, len: number) => {
    let val = 0;
    for (let i = 0; i < len; i++) val = (val << 1) | arr[pos + i]!;
    return val;
  };
  const dataBits: number[] = [];
  for (const cw of codewords) {
    for (let i = 7; i >= 0; i--) dataBits.push((cw >>> i) & 1);
  }
  const mode = readBits(dataBits, 0, 4);
  assert.equal(mode, 0b0100, '模式指示符必须为 Byte 模式 (0100)');
  const byteLen = readBits(dataBits, 4, 8);
  const out = new Uint8Array(byteLen);
  for (let i = 0; i < byteLen; i++) {
    out[i] = readBits(dataBits, 12 + i * 8, 8);
  }
  return new TextDecoder('utf-8').decode(out);
}

describe('unit-qr-ws: 零依赖 QR Code 生成、反向解码、虚拟网卡过滤与 RFC 6455 WebSocket', () => {
  it('QR Code：格式信息位序符合 ISO/IEC 18004 且可完整反向解码还原 URL', () => {
    const urls = [
      'http://192.168.31.8:3210/?token=Ab3kP9xQ',
      'http://192.168.1.20:3210/?token=abcdef1234567890',
    ];
    for (const url of urls) {
      const mat = encodeQrMatrix(url);
      assert.ok(mat.length >= 25 && mat.length % 4 === 1, `非法 QR 尺寸：${mat.length}`);
      assert.equal(decodeQrByteModeUrl(mat), url, '反向解码出的 URL 必须与原始输入逐字一致');
    }

    const svg = renderQrSvgData(urls[0]!);
    assert.equal(svg.size, encodeQrMatrix(urls[0]!).length + 8, 'SVG 默认应带 4 模块标准静区');
    assert.ok(svg.pathData.startsWith('M'));

    const term = renderQrTerminal(urls[0]!);
    assert.ok(term.includes('█') && (term.includes('▀') || term.includes('▄')));
  });

  it('虚拟网卡过滤：自动排除 198.18.0.1（TUN 代理）、WSL、Hyper-V 并优先 Wi-Fi 192.168.*', () => {
    const ips = filterAndSortLanInterfaces({
      Clash: [{ family: 'IPv4', internal: false, address: '198.18.0.1' }],
      'vEthernet (WSL)': [{ family: 'IPv4', internal: false, address: '172.26.16.1' }],
      '以太网': [{ family: 'IPv4', internal: false, address: '192.168.1.50' }],
      WLAN: [{ family: 'IPv4', internal: false, address: '192.168.31.8' }],
      'APIPA Link': [{ family: 'IPv4', internal: false, address: '169.254.12.34' }],
      Loopback: [{ family: 'IPv4', internal: true, address: '127.0.0.1' }],
    });
    assert.deepEqual(ips, ['192.168.31.8', '192.168.1.50']);
  });

  it('RFC 6455：验证 Sec-WebSocket-Accept 标准向量与掩码/126扩展长度帧往返', () => {
    // RFC 6455 Section 1.3 官方测试向量
    assert.equal(
      computeWsAcceptKey('dGhlIHNhbXBsZSBub25jZQ=='),
      's3pPLMBiTxaQ9kYGzzhZRbK+xOo='
    );

    // 未掩码短文本帧编解码
    const shortPayload = Buffer.from('hello局域网', 'utf8');
    const encoded = encodeWsFrame(0x01, shortPayload);
    const decoded = decodeWsFrame(encoded);
    assert.ok(decoded);
    assert.equal(decoded.opcode, 0x01);
    assert.equal(decoded.fin, true);
    assert.equal(decoded.payload.toString('utf8'), 'hello局域网');
    assert.equal(decoded.consumed, encoded.length);

    // 掩码 126 扩展长度帧（300 字节）
    const bigPayload = Buffer.alloc(300, 0x5a);
    const mask = Buffer.from([0x12, 0x34, 0x56, 0x78]);
    const header = Buffer.allocUnsafe(4);
    header[0] = 0x81;
    header[1] = 0x80 | 126;
    header.writeUInt16BE(bigPayload.length, 2);
    const masked = Buffer.from(bigPayload);
    for (let i = 0; i < masked.length; i++) masked[i] = masked[i]! ^ mask[i & 3]!;
    const frame = Buffer.concat([header, mask, masked]);

    const decBig = decodeWsFrame(frame);
    assert.ok(decBig);
    assert.equal(decBig.payload.length, 300);
    assert.ok(decBig.payload.equals(bigPayload));

    // 不完整帧返回 null 等待续包
    assert.equal(decodeWsFrame(frame.subarray(0, 10)), null);
  });

  it('CLI 参数解析与项目目标匹配：无参默认 serve --open，支持 open 序号/名称/路径与 md2png/md2pdf 参数', () => {
    const def = parseCliArgs([]);
    assert.equal(def.command, 'serve');
    assert.equal(def.openBrowser, true, '无参数调用 timeline 默认应启动 serve 并自动打开浏览器');
    assert.equal(def.port, 3210);

    const serveNoOpen = parseCliArgs(['serve', '--port=4000', '--no-open']);
    assert.equal(serveNoOpen.command, 'serve');
    assert.equal(serveNoOpen.port, 4000);
    assert.equal(serveNoOpen.openBrowser, false);

    const pngCmd = parseCliArgs(['md2png', 'story.md', '-o', 'out.png', '--scale=3', '--page=2']);
    assert.equal(pngCmd.command, 'md2png');
    assert.deepEqual(pngCmd.positionals, ['story.md']);
    assert.equal(pngCmd.outputPath, 'out.png');
    assert.equal(pngCmd.scale, 3);
    assert.equal(pngCmd.page, 2);

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-cli-unit-'));
    try {
      const p1 = path.join(tmp, 'DemoStory');
      fs.mkdirSync(p1, { recursive: true });
      fs.writeFileSync(path.join(p1, 'timeline.json'), '{}', 'utf8');
      fs.writeFileSync(
        path.join(tmp, 'projects.json'),
        JSON.stringify({
          schemaVersion: 1,
          projects: [
            { id: 'prj_1', title: '我的示例故事', folderName: 'DemoStory', diskPath: p1, pageCount: 1, nodeCount: 2 },
          ],
        }),
        'utf8'
      );
      assert.equal(resolveProjectTarget('1', tmp, tmp), p1);
      assert.equal(resolveProjectTarget('示例故事', tmp, tmp), p1);
      assert.equal(resolveProjectTarget(p1, tmp, tmp), p1);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('WS 分片状态机与 RFC 6455 协议约束：累计 16MB 限流、打断拒绝、控制帧 <=125B 与客户端强制掩码', () => {
    class FakeSocket extends EventEmitter {
      written: Buffer[] = [];
      destroyed = false;
      ended = false;
      write(buf: Buffer): boolean {
        this.written.push(Buffer.from(buf));
        return true;
      }
      end(): void {
        this.ended = true;
      }
      destroy(): void {
        this.destroyed = true;
      }
      closeFrameCodes(): number[] {
        const codes: number[] = [];
        for (const frame of this.written) {
          if ((frame[0]! & 0x0f) === 0x08 && frame.length >= 4) {
            codes.push(frame.readUInt16BE(2));
          }
        }
        return codes;
      }
    }

    const makeSession = (onMessage?: (text: string) => void) => {
      const hub = createWsHub(onMessage ? { onMessage: (_c, t) => onMessage(t) } : {});
      const sock = new FakeSocket();
      const req = {
        headers: { 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==' },
      } as unknown as http.IncomingMessage;
      hub.handleUpgrade(req, sock as unknown as Duplex);
      return { hub, sock };
    };

    const encodeFrame = (opcode: number, payload: Buffer, fin = true, masked = true): Buffer => {
      const maskKey = Buffer.from([0x12, 0x34, 0x56, 0x78]);
      const len = payload.length;
      const b0 = (fin ? 0x80 : 0x00) | (opcode & 0x0f);
      const maskBit = masked ? 0x80 : 0;
      let header: Buffer;
      if (len < 126) {
        header = Buffer.from([b0, maskBit | len]);
      } else if (len < 65536) {
        header = Buffer.allocUnsafe(4);
        header[0] = b0;
        header[1] = maskBit | 126;
        header.writeUInt16BE(len, 2);
      } else {
        header = Buffer.allocUnsafe(10);
        header[0] = b0;
        header[1] = maskBit | 127;
        header.writeBigUInt64BE(BigInt(len), 2);
      }
      const body = Buffer.from(payload);
      if (masked) {
        for (let i = 0; i < body.length; i++) body[i] = body[i]! ^ maskKey[i % 4]!;
        return Buffer.concat([header, maskKey, body]);
      }
      return Buffer.concat([header, body]);
    };

    // 1. 分片累计超 16MB -> 1009 关闭
    {
      const { sock } = makeSession();
      const chunk = Buffer.alloc(1024 * 1024, 0x41);
      sock.emit('data', encodeFrame(0x01, chunk, false));
      for (let i = 0; i < 16; i++) sock.emit('data', encodeFrame(0x00, chunk, false));
      assert.equal(sock.ended, true);
      assert.ok(sock.closeFrameCodes().includes(1009));
    }

    // 2. 分片未完成时新非 FIN text 帧打断 -> 协议拒绝
    {
      const received: string[] = [];
      const { sock } = makeSession((t) => received.push(t));
      sock.emit('data', encodeFrame(0x01, Buffer.from('part1'), false));
      sock.emit('data', encodeFrame(0x01, Buffer.from('part2'), false));
      sock.emit('data', encodeFrame(0x00, Buffer.from('tail'), true));
      assert.equal(received.includes('part2tail'), false);
      assert.equal(sock.ended, true);
    }

    // 3. 控制帧 payload > 125B -> 拒绝且不回 pong
    {
      const { sock } = makeSession();
      sock.emit('data', encodeFrame(0x09, Buffer.alloc(200, 0x50), true));
      const pongFrames = sock.written.filter((f) => (f[0]! & 0x0f) === 0x0a);
      assert.equal(pongFrames.length, 0);
      assert.equal(sock.ended, true);
    }

    // 4. 未掩码客户端帧 -> 拒绝
    {
      const received: string[] = [];
      const { sock } = makeSession((t) => received.push(t));
      sock.emit('data', encodeFrame(0x01, Buffer.from('unmasked hello'), true, false));
      assert.deepEqual(received, []);
      assert.equal(sock.ended, true);
    }

    // 5. 常规掩码文本帧 -> 正常解码送达
    {
      const received: string[] = [];
      const { sock } = makeSession((t) => received.push(t));
      sock.emit('data', encodeFrame(0x01, Buffer.from('你好 WS', 'utf8'), true, true));
      assert.deepEqual(received, ['你好 WS']);
      assert.equal(sock.ended, false);
    }
  });

  it('CLI 健壮性：未知子命令显式报错、缺参选项不吞后续开关、畸形 projects.json 不抛 TypeError', () => {
    const unknown = parseCliArgs(['listt']);
    assert.equal(unknown.command, 'unknown');
    assert.ok(unknown.error && unknown.error.length > 0);

    const missingVal = parseCliArgs(['open', '--port', '--no-open']);
    assert.equal(missingVal.openBrowser, false);

    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-cli-malformed-'));
    try {
      fs.writeFileSync(
        path.join(tmpRoot, 'projects.json'),
        JSON.stringify({ projects: [{ diskPath: 'C:\\missing' }] }),
        'utf8',
      );
      assert.equal(resolveProjectTarget('某项目名', tmpRoot, tmpRoot), null);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });
});
