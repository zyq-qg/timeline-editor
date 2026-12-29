import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  encodeQrMatrix,
  renderQrSvgData,
  renderQrTerminal,
} from '../../src/core/qr/qrcode.ts';
import {
  computeWsAcceptKey,
  decodeWsFrame,
  encodeWsFrame,
} from '../../src/server/ws-server.ts';

describe('unit-qr-ws: 零依赖 QR Code 生成与 RFC 6455 WebSocket 帧编解码', () => {
  it('QR Code：生成合法尺寸矩阵（含三个定位角）、SVG path 与终端字符块', () => {
    const url = 'http://192.168.1.20:3210/?token=abcdef1234567890';
    const mat = encodeQrMatrix(url);
    assert.ok(mat.length >= 25 && mat.length % 4 === 1, `非法 QR 尺寸：${mat.length}`);
    // 左上角定位块中心必须为深色模块
    assert.equal(mat[3]![3], true);
    assert.equal(mat[0]![0], true);
    assert.equal(mat[0]![6], true);

    const svg = renderQrSvgData(url, 2);
    assert.equal(svg.size, mat.length + 4);
    assert.ok(svg.pathData.startsWith('M'));

    const term = renderQrTerminal(url, 2);
    assert.ok(term.includes('█') || term.includes('▀') || term.includes('▄'));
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
});
