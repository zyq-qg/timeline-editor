/* 共享纯 TypeScript 内存文件系统句柄（MemoryDir），供平台层 Node 单测与测试复现竞态/故障注入。 */

import type {
  DirectoryHandleLike,
  FileHandleLike,
  FileWritableLike,
} from '../../src/platform/fsio.ts';

export interface MemoryFsHooks {
  /** 在文件真正落进内存 Map 前调用；可用 deferred Promise 挂起特定路径写入 */
  beforeWrite?: (fullRelPath: string) => Promise<void>;
  /** 返回 true 时该次写入抛错（模拟磁盘满/权限拒绝/占用） */
  failWrite?: (fullRelPath: string) => boolean;
  /** 返回 true 时 removeEntry 抛错（模拟文件锁/权限拒绝） */
  failRemove?: (fullRelPath: string) => boolean;
}

async function toBytes(
  data: Uint8Array | Blob | ArrayBuffer | string,
): Promise<Uint8Array> {
  if (typeof data === 'string') return new TextEncoder().encode(data);
  if (data instanceof Uint8Array) return new Uint8Array(data);
  if (data instanceof ArrayBuffer) return new Uint8Array(data.slice(0));
  return new Uint8Array(await data.arrayBuffer());
}

export class MemoryDir implements DirectoryHandleLike {
  readonly kind = 'directory' as const;
  name: string;
  private readonly relPath: string;
  private readonly files = new Map<string, Uint8Array>();
  private readonly dirs = new Map<string, MemoryDir>();
  private readonly shared: {
    writeCounts: Map<string, number>;
    hooks: MemoryFsHooks;
  };

  constructor(
    name: string,
    hooks: MemoryFsHooks = {},
    relPath = '',
    shared?: { writeCounts: Map<string, number>; hooks: MemoryFsHooks },
  ) {
    this.name = name;
    this.relPath = relPath;
    this.shared = shared ?? { writeCounts: new Map(), hooks };
  }

  private joinRel(childName: string): string {
    return this.relPath ? `${this.relPath}/${childName}` : childName;
  }

  private assertLeafName(childName: string): void {
    if (!childName || childName.includes('/') || childName.includes('\\')) {
      throw new Error(`非法的目录项名称：${childName}`);
    }
  }

  private makeFileHandle(fileName: string): FileHandleLike {
    const self = this;
    return {
      name: fileName,
      async getFile(): Promise<File> {
        const b = self.files.get(fileName);
        if (!b) throw new DOMException('Not found', 'NotFoundError');
        return new File([new Uint8Array(b)], fileName);
      },
      async createWritable(): Promise<FileWritableLike> {
        const chunks: Uint8Array[] = [];
        let aborted = false;
        return {
          async write(data: Uint8Array | Blob | ArrayBuffer | string): Promise<void> {
            if (aborted) throw new Error('writable aborted');
            chunks.push(await toBytes(data));
          },
          async close(): Promise<void> {
            if (aborted) return;
            const total = chunks.reduce((sum, c) => sum + c.byteLength, 0);
            const merged = new Uint8Array(total);
            let offset = 0;
            for (const c of chunks) {
              merged.set(c, offset);
              offset += c.byteLength;
            }
            const fullRel = self.joinRel(fileName);
            await self.shared.hooks.beforeWrite?.(fullRel);
            if (self.shared.hooks.failWrite?.(fullRel)) {
              throw new Error(`注入的写入失败：${fullRel}`);
            }
            self.files.set(fileName, merged);
            self.shared.writeCounts.set(
              fullRel,
              (self.shared.writeCounts.get(fullRel) ?? 0) + 1,
            );
          },
          async abort(): Promise<void> {
            aborted = true;
            chunks.length = 0;
          },
        };
      },
    };
  }

  async queryPermission(): Promise<string> {
    return 'granted';
  }

  async requestPermission(): Promise<string> {
    return 'granted';
  }

  async getFileHandle(
    fileName: string,
    opts?: { create?: boolean },
  ): Promise<FileHandleLike> {
    this.assertLeafName(fileName);
    if (!this.files.has(fileName)) {
      if (opts?.create) {
        this.files.set(fileName, new Uint8Array(0));
      } else {
        throw new DOMException('Not found', 'NotFoundError');
      }
    }
    return this.makeFileHandle(fileName);
  }

  async getDirectoryHandle(
    dirName: string,
    opts?: { create?: boolean },
  ): Promise<MemoryDir> {
    this.assertLeafName(dirName);
    if (!this.dirs.has(dirName)) {
      if (opts?.create) {
        this.dirs.set(
          dirName,
          new MemoryDir(dirName, this.shared.hooks, this.joinRel(dirName), this.shared),
        );
      } else {
        throw new DOMException('Not found', 'NotFoundError');
      }
    }
    return this.dirs.get(dirName)!;
  }

  async removeEntry(entryName: string): Promise<void> {
    const fullRel = this.joinRel(entryName);
    if (this.shared.hooks.failRemove?.(fullRel)) {
      throw new Error(`注入的删除失败：${fullRel}`);
    }
    this.files.delete(entryName);
    this.dirs.delete(entryName);
  }

  async *entries(): AsyncGenerator<[string, FileHandleLike | DirectoryHandleLike]> {
    for (const key of this.files.keys()) {
      yield [key, this.makeFileHandle(key)];
    }
    for (const [key, dir] of this.dirs) {
      yield [key, dir];
    }
  }

  private findDir(relDir: string, create: boolean): MemoryDir | null {
    if (!relDir) return this;
    const parts = relDir.split('/').filter(Boolean);
    let cur: MemoryDir = this;
    for (const p of parts) {
      const next = cur.dirs.get(p);
      if (!next) {
        if (!create) return null;
        const created = new MemoryDir(
          p,
          this.shared.hooks,
          cur.joinRel(p),
          this.shared,
        );
        cur.dirs.set(p, created);
        cur = created;
      } else {
        cur = next;
      }
    }
    return cur;
  }

  /* -------- 测试断言辅助（仅测试侧使用，不属于 FileSystemDirectoryHandle 标准） -------- */

  setBytes(relPath: string, bytes: Uint8Array): void {
    const slash = relPath.lastIndexOf('/');
    const dirPart = slash >= 0 ? relPath.slice(0, slash) : '';
    const filePart = slash >= 0 ? relPath.slice(slash + 1) : relPath;
    const dir = this.findDir(dirPart, true)!;
    dir.files.set(filePart, new Uint8Array(bytes));
  }

  setText(relPath: string, text: string): void {
    this.setBytes(relPath, new TextEncoder().encode(text));
  }

  readBytes(relPath: string): Uint8Array | null {
    const slash = relPath.lastIndexOf('/');
    const dirPart = slash >= 0 ? relPath.slice(0, slash) : '';
    const filePart = slash >= 0 ? relPath.slice(slash + 1) : relPath;
    const dir = this.findDir(dirPart, false);
    const b = dir?.files.get(filePart);
    return b ? new Uint8Array(b) : null;
  }

  readText(relPath: string): string | null {
    const b = this.readBytes(relPath);
    return b ? new TextDecoder('utf-8').decode(b) : null;
  }

  hasPath(relPath: string): boolean {
    return this.readBytes(relPath) !== null || this.findDir(relPath, false) !== null;
  }

  writeCount(relPath: string): number {
    return this.shared.writeCounts.get(relPath) ?? 0;
  }

  listFiles(): string[] {
    const out: string[] = [];
    const walk = (dir: MemoryDir): void => {
      for (const [name, bytes] of dir.files) {
        void bytes;
        out.push(dir.relPath ? `${dir.relPath}/${name}` : name);
      }
      for (const sub of dir.dirs.values()) walk(sub);
    };
    walk(this);
    return out.sort();
  }
}
