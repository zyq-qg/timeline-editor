import crypto from 'node:crypto';
import type http from 'node:http';
import type { Duplex } from 'node:stream';

const WS_MAGIC_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_PAYLOAD_BYTES = 16 * 1024 * 1024; // 16 MB
const MAX_CONTROL_PAYLOAD_BYTES = 125;
const MAX_CLOSE_REASON_BYTES = 123;
const MAX_PENDING_SEND_BYTES = 32 * 1024 * 1024; // 32 MB

const VALID_OPCODES = new Set([0x00, 0x01, 0x02, 0x08, 0x09, 0x0a]);

class WsProtocolError extends Error {
  readonly closeCode: number;

  constructor(closeCode: number, message: string) {
    super(message);
    this.name = 'WsProtocolError';
    this.closeCode = closeCode;
  }
}

function truncateUtf8Bytes(str: string, maxBytes: number): Buffer {
  const full = Buffer.from(str, 'utf8');
  if (full.length <= maxBytes) return full;
  let end = maxBytes;
  // 避免从 UTF-8 多字节字符中间截断（跳过续字节 10xxxxxx）
  while (end > 0 && (full[end]! & 0xc0) === 0x80) {
    end--;
  }
  return full.subarray(0, end);
}

function isValidPeerCloseCode(code: number): boolean {
  if (code >= 3000 && code <= 4999) return true;
  if (code >= 1000 && code <= 1003) return true;
  if (code >= 1007 && code <= 1011) return true;
  return false;
}

export interface WsClient {
  readonly id: string;
  sendText(text: string): void;
  close(code?: number, reason?: string): void;
}

export interface DecodedWsFrame {
  opcode: number;
  fin: boolean;
  payload: Buffer;
  consumed: number;
}

/** 计算 RFC 6455 Sec-WebSocket-Accept 握手响应头 */
export function computeWsAcceptKey(clientKey: string): string {
  return crypto
    .createHash('sha1')
    .update(clientKey.trim() + WS_MAGIC_GUID)
    .digest('base64');
}

/** 编码单个服务端到客户端的未掩码 WebSocket 帧 */
export function encodeWsFrame(opcode: number, payload: Buffer): Buffer {
  const len = payload.length;
  let header: Buffer;
  if (len < 126) {
    header = Buffer.allocUnsafe(2);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.allocUnsafe(4);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.allocUnsafe(10);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

/** 从缓冲区尝试解码一个完整 WebSocket 帧；数据不足时返回 null */
export function decodeWsFrame(
  buffer: Buffer,
  opts?: { requireMask?: boolean }
): DecodedWsFrame | null {
  if (buffer.length < 2) return null;
  const b0 = buffer[0]!;
  const b1 = buffer[1]!;
  if ((b0 & 0x70) !== 0) {
    throw new WsProtocolError(1002, 'Unsupported RSV bits');
  }
  const fin = (b0 & 0x80) !== 0;
  const opcode = b0 & 0x0f;
  if (!VALID_OPCODES.has(opcode)) {
    throw new WsProtocolError(1002, 'Invalid opcode');
  }
  const masked = (b1 & 0x80) !== 0;
  const rawLen = b1 & 0x7f;
  let payloadLen = rawLen;
  let offset = 2;

  if (payloadLen === 126) {
    if (buffer.length < 4) return null;
    payloadLen = buffer.readUInt16BE(2);
    if (payloadLen < 126) {
      throw new WsProtocolError(1002, 'Non-minimal length');
    }
    offset = 4;
  } else if (payloadLen === 127) {
    if (buffer.length < 10) return null;
    const bigLen = buffer.readBigUInt64BE(2);
    if (bigLen < 65536n) {
      throw new WsProtocolError(1002, 'Non-minimal length');
    }
    if (bigLen > BigInt(MAX_PAYLOAD_BYTES)) {
      throw new WsProtocolError(1009, 'WebSocket 消息体积超出上限');
    }
    payloadLen = Number(bigLen);
    offset = 10;
  }

  if (opcode >= 0x08) {
    if (!fin) {
      throw new WsProtocolError(1002, 'Fragmented control frame');
    }
    if (payloadLen > MAX_CONTROL_PAYLOAD_BYTES) {
      throw new WsProtocolError(1002, 'Control frame too large');
    }
  }

  if (payloadLen > MAX_PAYLOAD_BYTES) {
    throw new WsProtocolError(1009, 'WebSocket 消息体积超出上限');
  }

  if (opts?.requireMask && !masked) {
    throw new WsProtocolError(1002, 'Client frame must be masked');
  }

  let maskKey: Buffer | null = null;
  if (masked) {
    if (buffer.length < offset + 4) return null;
    maskKey = buffer.subarray(offset, offset + 4);
    offset += 4;
  }

  if (buffer.length < offset + payloadLen) return null;
  const rawPayload = Buffer.from(buffer.subarray(offset, offset + payloadLen));
  if (maskKey) {
    for (let i = 0; i < rawPayload.length; i++) {
      rawPayload[i] = rawPayload[i]! ^ maskKey[i & 3]!;
    }
  }

  return {
    opcode,
    fin,
    payload: rawPayload,
    consumed: offset + payloadLen,
  };
}

export interface WsServerOptions {
  onConnect?(client: WsClient, req: http.IncomingMessage): void;
  onMessage?(client: WsClient, text: string): void;
  onClose?(client: WsClient): void;
}

export function createWsHub(opts: WsServerOptions) {
  const clients = new Map<string, WsClient>();
  let nextSeq = 1;

  function handleUpgrade(req: http.IncomingMessage, socket: Duplex): boolean {
    const version = req.headers['sec-websocket-version'];
    if (version !== undefined && String(version).trim() !== '13') {
      socket.write(
        'HTTP/1.1 426 Upgrade Required\r\n' +
          'Sec-WebSocket-Version: 13\r\n\r\n'
      );
      socket.destroy();
      return false;
    }

    const key = req.headers['sec-websocket-key'];
    if (typeof key !== 'string' || !key) {
      socket.destroy();
      return false;
    }

    const accept = computeWsAcceptKey(key);
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
        'Upgrade: websocket\r\n' +
        'Connection: Upgrade\r\n' +
        `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
    );

    const id = `peer_${nextSeq++}`;
    let closed = false;
    let buf: Buffer<ArrayBufferLike> = Buffer.alloc(0);
    let fragOpcode = 0;
    let fragChunks: Buffer[] = [];
    let fragBytes = 0;
    const pendingSendQueue: Buffer[] = [];
    let pendingSendBytes = 0;
    let draining = false;

    const flushSendQueue = (): void => {
      draining = false;
      while (!closed && !socket.destroyed && pendingSendQueue.length > 0) {
        const frame = pendingSendQueue.shift()!;
        pendingSendBytes -= frame.length;
        const ok = socket.write(frame);
        if (!ok) {
          draining = true;
          return;
        }
      }
    };

    const client: WsClient = {
      id,
      sendText(text: string): void {
        if (closed || socket.destroyed) return;
        const frame = encodeWsFrame(0x01, Buffer.from(text, 'utf8'));
        if (draining) {
          if (pendingSendBytes + frame.length > MAX_PENDING_SEND_BYTES) {
            client.close(1008, 'Slow consumer');
            return;
          }
          pendingSendQueue.push(frame);
          pendingSendBytes += frame.length;
          return;
        }
        const ok = socket.write(frame);
        if (!ok) {
          draining = true;
        }
      },
      close(code = 1000, reason = ''): void {
        if (closed) return;
        closed = true;
        pendingSendQueue.length = 0;
        pendingSendBytes = 0;
        const rBuf = truncateUtf8Bytes(reason, MAX_CLOSE_REASON_BYTES);
        const payload = Buffer.allocUnsafe(2 + rBuf.length);
        payload.writeUInt16BE(code, 0);
        rBuf.copy(payload, 2);
        try {
          socket.write(encodeWsFrame(0x08, payload));
          socket.end();
        } catch {
          socket.destroy();
        }
        clients.delete(id);
        opts.onClose?.(client);
      },
    };

    const deliverMessage = (text: string): void => {
      try {
        opts.onMessage?.(client, text);
      } catch (err) {
        console.error('[ws] onMessage error:', err);
        client.close(1011, 'Internal server error');
      }
    };

    socket.on('drain', flushSendQueue);

    clients.set(id, client);
    opts.onConnect?.(client, req);

    socket.on('data', (chunk: Buffer) => {
      if (closed) return;
      buf = buf.length === 0 ? chunk : Buffer.concat([buf, chunk]);
      for (;;) {
        let frame: DecodedWsFrame | null;
        try {
          frame = decodeWsFrame(buf, { requireMask: true });
        } catch (err) {
          fragChunks = [];
          fragOpcode = 0;
          fragBytes = 0;
          if (err instanceof WsProtocolError) {
            client.close(err.closeCode, err.message);
          } else {
            client.close(1002, 'Protocol error');
          }
          return;
        }
        if (!frame) break;
        buf = buf.subarray(frame.consumed);

        if (frame.opcode === 0x08) {
          if (frame.payload.length === 1) {
            client.close(1002, 'Invalid close payload');
          } else if (frame.payload.length >= 2) {
            const peerCode = frame.payload.readUInt16BE(0);
            client.close(isValidPeerCloseCode(peerCode) ? peerCode : 1000);
          } else {
            client.close(1000);
          }
          return;
        }
        if (frame.opcode === 0x09) {
          if (!closed && !socket.destroyed) {
            socket.write(encodeWsFrame(0x0a, frame.payload));
          }
          continue;
        }
        if (frame.opcode === 0x0a) continue;

        if (frame.opcode === 0x00) {
          if (fragOpcode === 0) {
            client.close(1002, 'Unexpected continuation frame');
            return;
          }
          fragBytes += frame.payload.length;
          if (fragBytes > MAX_PAYLOAD_BYTES) {
            fragChunks = [];
            fragOpcode = 0;
            fragBytes = 0;
            client.close(1009, 'Payload too large');
            return;
          }
          fragChunks.push(frame.payload);
          if (frame.fin) {
            const full = Buffer.concat(fragChunks);
            fragChunks = [];
            fragOpcode = 0;
            fragBytes = 0;
            deliverMessage(full.toString('utf8'));
            if (closed) return;
          }
        } else if (frame.opcode === 0x01) {
          if (fragOpcode !== 0) {
            fragChunks = [];
            fragOpcode = 0;
            fragBytes = 0;
            client.close(1002, 'Interleaved data frame');
            return;
          }
          if (frame.fin) {
            deliverMessage(frame.payload.toString('utf8'));
            if (closed) return;
          } else {
            fragOpcode = 0x01;
            fragChunks = [frame.payload];
            fragBytes = frame.payload.length;
          }
        } else if (frame.opcode === 0x02) {
          if (fragOpcode !== 0) {
            fragChunks = [];
            fragOpcode = 0;
            fragBytes = 0;
            client.close(1002, 'Interleaved data frame');
          } else {
            client.close(1003, 'Binary frames not supported');
          }
          return;
        }
      }
    });

    const onDisconnect = (): void => {
      if (closed) return;
      closed = true;
      clients.delete(id);
      opts.onClose?.(client);
    };

    socket.on('close', onDisconnect);
    socket.on('end', onDisconnect);
    socket.on('error', onDisconnect);
    return true;
  }

  function broadcast(text: string, excludeId?: string): void {
    for (const [id, client] of clients) {
      if (id === excludeId) continue;
      client.sendText(text);
    }
  }

  function closeAll(): void {
    for (const client of Array.from(clients.values())) {
      client.close(1001, 'Server shutting down');
    }
  }

  return {
    handleUpgrade,
    broadcast,
    closeAll,
    get size(): number {
      return clients.size;
    },
    ids: (): string[] => Array.from(clients.keys()),
  };
}
