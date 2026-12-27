import {
  BlobReader,
  BlobWriter,
  ERR_BAD_FORMAT,
  ERR_CENTRAL_DIRECTORY_NOT_FOUND,
  ERR_DUPLICATED_NAME,
  ERR_ENCRYPTED,
  ERR_ENCRYPTED_CENTRAL_DIRECTORY,
  ERR_ENTRY_DATA_OUT_OF_BOUNDS,
  ERR_EOCDR_LOCATOR_ZIP64_NOT_FOUND,
  ERR_EOCDR_NOT_FOUND,
  ERR_EXTRAFIELD_ZIP64_NOT_FOUND,
  ERR_INVALID_COMPRESSED_DATA,
  ERR_INVALID_CRC32,
  ERR_INVALID_UNCOMPRESSED_SIZE,
  ERR_ITERATOR_COMPLETED_TOO_SOON,
  ERR_LOCAL_FILE_HEADER_NOT_FOUND,
  ERR_RESERVED_COMPRESSION_METHOD,
  ERR_UNSUPPORTED_COMPRESSION,
  ERR_UNSUPPORTED_ENCRYPTION,
  Uint8ArrayReader,
  Uint8ArrayWriter,
  ZipReader,
  ZipWriter,
  type Entry,
  type FileEntry,
} from '@zip.js/zip.js';

export type ZipBinaryInput =
  | Uint8Array
  | ArrayBuffer
  | ArrayBufferView
  | Blob
  | ReadableStream<Uint8Array>
  | string;

export interface ZipInputEntry {
  name: string;
  bytes: ZipBinaryInput;
}

export interface ZipOutputEntry {
  name: string;
  bytes: Uint8Array;
}

export interface ZipWriteOptions {
  /** 默认 true：启用 ZIP64，支持 >4GB 项目包与 >65535 条目 */
  zip64?: boolean;
  /** 默认在浏览器环境开启内联 Web Worker 计算 CRC32，Node 环境下自动关闭 */
  useWebWorkers?: boolean;
}

export interface ZipReadOptions {
  useWebWorkers?: boolean;
  /** 条目数量上限 */
  maxEntries?: number;
  /** 单条目解压体积上限（字节） */
  maxEntryBytes?: number;
  /** 累计解压总体积上限（字节） */
  maxTotalBytes?: number;
  /** 单条目压缩比上限（仅在解压体积 >= 1 MiB 且 compressedSize > 0 时检查） */
  maxCompressionRatio?: number;
}

const DEFAULT_OPEN_MAX_ENTRIES = 10_000;
const DEFAULT_OPEN_MAX_ENTRY_BYTES = 512 * 1024 * 1024; // 512 MiB
const DEFAULT_OPEN_MAX_TOTAL_BYTES = 1024 * 1024 * 1024; // 1 GiB
const DEFAULT_READ_MAX_ENTRIES = 2_000;
const DEFAULT_READ_MAX_TOTAL_BYTES = 256 * 1024 * 1024; // 256 MiB
const DEFAULT_MAX_COMPRESSION_RATIO = 200;
const RATIO_CHECK_MIN_BYTES = 1024 * 1024; // 1 MiB

/** 检查压缩包条目路径是否存在路径穿越、绝对路径、盘符或控制字符风险 */
export function isUnsafeZipPath(name: string): boolean {
  if (typeof name !== 'string' || !name) return true;
  if (/[\x00-\x1f]/.test(name)) return true;
  const normalized = name.replace(/\\/g, '/');
  if (normalized.startsWith('/')) return true;
  if (/^[a-zA-Z]:/.test(normalized)) return true;
  const segments = normalized.split('/');
  return segments.includes('..');
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

/** 同步计算标准 IEEE 802.3 CRC-32（无符号 32 位整数） */
export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function toBytes(input: unknown): Uint8Array {
  if (input instanceof Uint8Array) return input;
  if (typeof input === 'string') return new TextEncoder().encode(input);
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (ArrayBuffer.isView(input)) {
    return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  }
  throw new TypeError('zip：无法识别的数据');
}

function defaultUseWorkers(explicit?: boolean): boolean {
  if (typeof explicit === 'boolean') return explicit;
  return typeof Worker !== 'undefined';
}

function isFileEntry(entry: Entry): entry is FileEntry {
  return !entry.directory && 'getData' in entry && typeof entry.getData === 'function';
}

function translateZipError(err: unknown, entryName?: string): Error {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const prefix = entryName ? `zip 条目「${entryName}」` : 'zip 文件';

  if (msg === ERR_EOCDR_NOT_FOUND || msg === ERR_BAD_FORMAT) {
    return new Error('不是有效的 zip 文件');
  }
  if (msg === ERR_DUPLICATED_NAME) {
    return new Error(`zip 中存在重复的条目名称${entryName ? `「${entryName}」` : ''}`);
  }
  if (
    msg === ERR_CENTRAL_DIRECTORY_NOT_FOUND ||
    msg === ERR_EOCDR_LOCATOR_ZIP64_NOT_FOUND ||
    msg === ERR_EXTRAFIELD_ZIP64_NOT_FOUND
  ) {
    return new Error('zip 中央目录已损坏');
  }
  if (msg === ERR_LOCAL_FILE_HEADER_NOT_FOUND) {
    return new Error(`${prefix}已损坏（找不到本地文件头）`);
  }
  if (msg === ERR_INVALID_CRC32) {
    return new Error(`${prefix}校验失败：数据已损坏（CRC 不符）`);
  }
  if (
    msg === ERR_ENTRY_DATA_OUT_OF_BOUNDS ||
    msg === ERR_INVALID_UNCOMPRESSED_SIZE ||
    msg === ERR_INVALID_COMPRESSED_DATA ||
    msg === ERR_ITERATOR_COMPLETED_TOO_SOON
  ) {
    return new Error(`${prefix}的数据被截断或已损坏`);
  }
  if (msg === ERR_UNSUPPORTED_COMPRESSION || msg === ERR_RESERVED_COMPRESSION_METHOD) {
    return new Error(`${prefix}使用了不支持的压缩方式`);
  }
  if (
    msg === ERR_ENCRYPTED ||
    msg === ERR_ENCRYPTED_CENTRAL_DIRECTORY ||
    msg === ERR_UNSUPPORTED_ENCRYPTION
  ) {
    return new Error('不支持加密的 zip 文件');
  }
  if (/[\u4e00-\u9fa5]/.test(msg)) {
    return err instanceof Error ? err : new Error(msg);
  }
  return new Error(`读取 zip 失败：${msg || '未知错误'}`);
}

function toBlobInput(input: unknown): Blob {
  if (input instanceof Blob) return input;
  if (input instanceof Uint8Array) {
    return new Blob([input as unknown as BlobPart]);
  }
  if (input instanceof ArrayBuffer) {
    return new Blob([input]);
  }
  if (ArrayBuffer.isView(input)) {
    const slice = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    return new Blob([slice as unknown as BlobPart]);
  }
  throw new Error('不是有效的 zip 文件');
}

function createEntryReader(
  bytes: ZipBinaryInput
): BlobReader | Uint8ArrayReader | ReadableStream<Uint8Array> {
  if (bytes instanceof Blob) {
    return new BlobReader(bytes);
  }
  if (typeof ReadableStream !== 'undefined' && bytes instanceof ReadableStream) {
    return bytes;
  }
  return new Uint8ArrayReader(toBytes(bytes));
}

/**
 * 流式写出 ZIP64 包到任意 WritableStream（如 FileSystemWritableFileStream）。
 * 采用存储模式（level: 0），条目名须唯一（zip.js 不支持重名条目）。
 */
export async function writeZipToStream(
  writable: WritableStream<Uint8Array>,
  files: readonly ZipInputEntry[],
  opts?: ZipWriteOptions
): Promise<void> {
  const useWebWorkers = defaultUseWorkers(opts?.useWebWorkers);
  const zip64 = opts?.zip64 !== false;

  const writer = new ZipWriter(writable, {
    zip64,
    level: 0,
    useWebWorkers,
    keepOrder: true,
    preventClose: true,
  });

  try {
    // 先预校验所有输入，避免写到一半抛错
    const prepared = files.map((file) => {
      const name = String(file.name);
      if (isUnsafeZipPath(name)) {
        throw new Error(`压缩包内包含不安全的文件路径：${name}`);
      }
      return {
        name,
        source: createEntryReader(file.bytes),
      };
    });

    for (const item of prepared) {
      await writer.add(item.name, item.source, {
        level: 0,
        zip64,
        useWebWorkers,
      });
    }
    await writer.close();
    if ('close' in writable && typeof (writable as { close?: unknown }).close === 'function') {
      await (writable as { close: () => Promise<void> }).close();
    } else {
      const w = writable.getWriter();
      try {
        await w.close();
      } finally {
        w.releaseLock();
      }
    }
  } catch (err) {
    // 绝不调用 writer.close() 提交半截 zip，显式 abort 底层 writable
    if ('abort' in writable && typeof (writable as { abort?: unknown }).abort === 'function') {
      await (writable as { abort: (reason?: unknown) => Promise<void> }).abort(err).catch(() => {});
    } else if (typeof writable.getWriter === 'function' && !writable.locked) {
      const w = writable.getWriter();
      await w.abort(err).catch(() => {});
      try {
        w.releaseLock();
      } catch {
        // ignore
      }
    }
    throw translateZipError(err);
  }
}

/**
 * 写出 ZIP64 包并返回 Blob（避免超过 2GB 时单块 Uint8Array 连续内存分配失败）。
 */
export async function writeZipBlob(
  files: readonly ZipInputEntry[],
  opts?: ZipWriteOptions
): Promise<Blob> {
  const useWebWorkers = defaultUseWorkers(opts?.useWebWorkers);
  const zip64 = opts?.zip64 !== false;
  const blobWriter = new BlobWriter('application/zip');
  const writer = new ZipWriter(blobWriter, {
    zip64,
    level: 0,
    useWebWorkers,
    keepOrder: true,
  });

  try {
    const prepared = files.map((file) => {
      const name = String(file.name);
      if (isUnsafeZipPath(name)) {
        throw new Error(`压缩包内包含不安全的文件路径：${name}`);
      }
      return {
        name,
        source: createEntryReader(file.bytes),
      };
    });

    for (const item of prepared) {
      await writer.add(item.name, item.source, {
        level: 0,
        zip64,
        useWebWorkers,
      });
    }
    return await writer.close();
  } catch (err) {
    await writer.close().catch(() => {});
    throw translateZipError(err);
  }
}

/**
 * 写出 ZIP64 包并返回 Uint8Array（供中小项目打包及单元测试直接读取字节）。
 */
export async function writeZip(
  files: readonly ZipInputEntry[],
  opts?: ZipWriteOptions
): Promise<Uint8Array> {
  const blob = await writeZipBlob(files, opts);
  return new Uint8Array(await blob.arrayBuffer());
}

export interface LazyZipEntry {
  name: string;
  uncompressedSize: number;
  compressedSize: number;
  crc32: number;
  offset: number;
  readBytes: () => Promise<Uint8Array>;
  readText: () => Promise<string>;
}

export interface OpenedZipArchive {
  entries: LazyZipEntry[];
  close: () => Promise<void>;
}

/**
 * 按需随机访问打开 ZIP/ZIP64 包（使用 BlobReader 仅读取尾部中央目录，不一次性把数 GB 读入内存）。
 * 读取任意条目时强制校验 CRC-32（checkSignature: true）。
 */
export async function openZipArchive(
  input: unknown,
  opts?: ZipReadOptions
): Promise<OpenedZipArchive> {
  const useWebWorkers = defaultUseWorkers(opts?.useWebWorkers);
  let blob: Blob;
  try {
    blob = toBlobInput(input);
  } catch (err) {
    throw translateZipError(err);
  }

  if (blob.size < 22) {
    throw new Error('不是有效的 zip 文件');
  }

  const reader = new ZipReader(new BlobReader(blob), {
    useWebWorkers,
    checkSignature: true,
  });

  let rawEntries: Entry[];
  try {
    rawEntries = await reader.getEntries({
      filenameValidation: 'tolerant',
    });
  } catch (err) {
    await reader.close().catch(() => {});
    throw translateZipError(err);
  }

  const maxEntries = opts?.maxEntries ?? DEFAULT_OPEN_MAX_ENTRIES;
  const maxEntryBytes = opts?.maxEntryBytes ?? DEFAULT_OPEN_MAX_ENTRY_BYTES;
  const maxTotalBytes = opts?.maxTotalBytes ?? DEFAULT_OPEN_MAX_TOTAL_BYTES;
  const maxCompressionRatio = opts?.maxCompressionRatio ?? DEFAULT_MAX_COMPRESSION_RATIO;

  if (rawEntries.length > maxEntries) {
    await reader.close().catch(() => {});
    throw new Error(`压缩包条目数过多（${rawEntries.length} > 上限 ${maxEntries}）`);
  }

  let totalReadBytes = 0;
  const entries: LazyZipEntry[] = [];
  for (const entry of rawEntries) {
    if (!isFileEntry(entry)) continue;
    if (isUnsafeZipPath(entry.filename)) {
      await reader.close().catch(() => {});
      throw new Error(`压缩包内包含不安全的文件路径：${entry.filename}`);
    }
    const fileEntry = entry;
    const readBytes = async (): Promise<Uint8Array> => {
      const declaredSize = fileEntry.uncompressedSize;
      const compressedSize = fileEntry.compressedSize;
      if (declaredSize > maxEntryBytes) {
        throw new Error(`压缩包条目「${fileEntry.filename}」解压体积超限`);
      }
      if (
        declaredSize >= RATIO_CHECK_MIN_BYTES &&
        compressedSize > 0 &&
        declaredSize / compressedSize > maxCompressionRatio
      ) {
        throw new Error(`压缩包条目「${fileEntry.filename}」压缩比异常，疑似压缩炸弹`);
      }
      if (totalReadBytes + declaredSize > maxTotalBytes) {
        throw new Error('压缩包总解压体积超限');
      }

      let bytes: Uint8Array;
      try {
        bytes = await fileEntry.getData(new Uint8ArrayWriter(), {
          checkSignature: true,
          useWebWorkers,
        });
      } catch (err) {
        throw translateZipError(err, fileEntry.filename);
      }

      if (bytes.byteLength > maxEntryBytes) {
        throw new Error(`压缩包条目「${fileEntry.filename}」解压体积超限`);
      }
      if (
        bytes.byteLength >= RATIO_CHECK_MIN_BYTES &&
        compressedSize > 0 &&
        bytes.byteLength / compressedSize > maxCompressionRatio
      ) {
        throw new Error(`压缩包条目「${fileEntry.filename}」压缩比异常，疑似压缩炸弹`);
      }
      if (totalReadBytes + bytes.byteLength > maxTotalBytes) {
        throw new Error('压缩包总解压体积超限');
      }
      totalReadBytes += bytes.byteLength;
      return bytes;
    };
    entries.push({
      name: fileEntry.filename,
      uncompressedSize: fileEntry.uncompressedSize,
      compressedSize: fileEntry.compressedSize,
      crc32: (fileEntry.signature ?? 0) >>> 0,
      offset: fileEntry.offset,
      readBytes,
      readText: async () => new TextDecoder('utf-8').decode(await readBytes()),
    });
  }

  return {
    entries,
    close: async () => {
      await reader.close().catch(() => {});
    },
  };
}

/**
 * 一次性解包全部文件条目并校验每一项的 CRC-32 与截断边界。
 * 保证永远返回 Promise（任何畸形输入只返回 rejected Promise，绝不同步抛错）。
 */
export async function readZip(
  input: unknown,
  opts?: ZipReadOptions
): Promise<ZipOutputEntry[]> {
  const archive = await openZipArchive(input, {
    ...opts,
    maxEntries: opts?.maxEntries ?? DEFAULT_READ_MAX_ENTRIES,
    maxEntryBytes: opts?.maxEntryBytes ?? DEFAULT_OPEN_MAX_ENTRY_BYTES,
    maxTotalBytes: opts?.maxTotalBytes ?? DEFAULT_READ_MAX_TOTAL_BYTES,
    maxCompressionRatio: opts?.maxCompressionRatio ?? DEFAULT_MAX_COMPRESSION_RATIO,
  });
  try {
    const out: ZipOutputEntry[] = [];
    for (const entry of archive.entries) {
      const bytes = await entry.readBytes();
      out.push({ name: entry.name, bytes });
    }
    return out;
  } finally {
    await archive.close();
  }
}
