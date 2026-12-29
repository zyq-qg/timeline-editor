import crypto from 'node:crypto';
import type http from 'node:http';
import type { Duplex } from 'node:stream';

const WS_MAGIC_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_PAYLOAD_BYTES = 16 * 1024 * 1024; // 16 MB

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
export function decodeWsFrame(buffer: Buffer): DecodedWsFrame | null {
  if (buffer.length < 2) return null;
  const b0 = buffer[0]!;
  const b1 = buffer[1]!;
  const fin = (b0 & 0x80) !== 0;
  const opcode = b0 & 0x0f;
  const masked = (b1 & 0x80) !== 0;
  let payloadLen = b1 & 0x7f;
  let offset = 2;

  if (payloadLen === 126) {
    if (buffer.length < 4) return null;
    payloadLen = buffer.readUInt16BE(2);
    offset = 4;
  } else if (payloadLen === 127) {
    if (buffer.length < 10) return null;
    const bigLen = buffer.readBigUInt64BE(2);
    if (bigLen > BigInt(MAX_PAYLOAD_BYTES)) {
      throw new Error('WebSocket 消息体积超出上限');
    }
    payloadLen = Number(bigLen);
    offset = 10;
  }

  if (payloadLen > MAX_PAYLOAD_BYTES) {
    throw new Error('WebSocket 消息体积超出上限');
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

    const client: WsClient = {
      id,
      sendText(text: string): void {
        if (closed || socket.destroyed) return;
        socket.write(encodeWsFrame(0x01, Buffer.from(text, 'utf8')));
      },
      close(code = 1000, reason = ''): void {
        if (closed) return;
        closed = true;
        const rBuf = Buffer.from(reason, 'utf8');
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

    clients.set(id, client);
    opts.onConnect?.(client, req);

    socket.on('data', (chunk: Buffer) => {
      buf = buf.length === 0 ? chunk : Buffer.concat([buf, chunk]);
      try {
        for (;;) {
          const frame = decodeWsFrame(buf);
          if (!frame) break;
          buf = buf.subarray(frame.consumed);

          if (frame.opcode === 0x08) {
            client.close(1000);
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
            if (fragOpcode === 0x01) {
              fragChunks.push(frame.payload);
              if (frame.fin) {
                const full = Buffer.concat(fragChunks);
                fragChunks = [];
                fragOpcode = 0;
                opts.onMessage?.(client, full.toString('utf8'));
              }
            }
          } else if (frame.opcode === 0x01) {
            if (frame.fin) {
              opts.onMessage?.(client, frame.payload.toString('utf8'));
            } else {
              fragOpcode = 0x01;
              fragChunks = [frame.payload];
            }
          }
        }
      } catch {
        client.close(1009, 'Payload too large');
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
