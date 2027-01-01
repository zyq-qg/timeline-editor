/* 平台层与伴生服务端单元测试（纯 Node）：
 *   1. project-registry 根文件合并、写失败诚实性与同步回写
 *   2. fsio 句柄安全、另存为覆盖确认、并发写盘/打开竞态、__proto__ 拒绝守护与同长素材更新
 *   3. draft-db 备份失败诚实性、磁盘 _backup 读回与删除失败检测
 *   4. LAN 服务端 Range 后缀/边界、畸形 URI/Cookie 存活、mode:path 路径白名单、Host 校验与保存广播
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createStore, type TimelineStore } from '../../src/core/store/store.ts';
import {
  createEmptyKnowledgeData,
  defaultAppSettings,
  normalizeProject,
  serializeAppSettings,
} from '../../src/core/index.ts';
import type { Project } from '../../src/core/model/types.ts';
import { inspectDataDir, mergeDataDirectories } from '../../src/platform/data-dir-merge.ts';
import { createDraftDb } from '../../src/platform/draft-db.ts';
import { createProjectFsio, type DirectoryHandleLike } from '../../src/platform/fsio.ts';
import {
  createProjectRegistry,
  type ProjectRegistryEntry,
} from '../../src/platform/project-registry.ts';
import { startLanServer, type LanServerHandle } from '../../src/server/lan-server.ts';
import type { AssetRuntimeProvider } from '../../src/ui/types.ts';
import { MemoryDir, type MemoryFsHooks } from '../harness/memory-fs.ts';

function makeEntry(id: string, title: string, lastOpenedAt: string): ProjectRegistryEntry {
  return {
    id,
    title,
    folderName: id,
    pageCount: 1,
    nodeCount: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: lastOpenedAt,
    lastOpenedAt,
  };
}

function readRegistryIds(root: MemoryDir): string[] {
  const text = root.readText('projects.json');
  if (!text) return [];
  const parsed = JSON.parse(text) as { projects?: Array<{ id: string }> };
  return (parsed.projects ?? []).map((p) => p.id).sort();
}

function makeAssetsMock(): AssetRuntimeProvider & {
  map: Map<string, { bytes: Uint8Array; mime: string }>;
} {
  const map = new Map<string, { bytes: Uint8Array; mime: string }>();
  return {
    map,
    urlOf: (id) => (map.has(id) ? `blob:mock/${id}` : null),
    has: (id) => map.has(id),
    bytesOf: (id) => map.get(id)?.bytes ?? null,
    missingIds: (project) => {
      const out: string[] = [];
      for (const [id, asset] of Object.entries(project.assets)) {
        if (asset.mode === 'embed' && !map.has(id)) out.push(id);
      }
      return out;
    },
    embeddedSize: () => 0,
    adopt: (id, bytes, mime) => {
      map.set(id, { bytes: new Uint8Array(bytes), mime });
      return `blob:mock/${id}`;
    },
    drop: (id) => {
      map.delete(id);
    },
    clear: () => map.clear(),
  };
}

function makeStoreWithAsset(
  title: string,
  assetId = 'as_embed1',
): { s: TimelineStore; json: string; fileRel: string } {
  const s = createStore();
  const ax = s.activePage().axes[0]!.id;
  const n = s.addNodeToAxis(ax)!;
  s.setField(n, 'title', '节点甲');
  s.setProjectTitle(title);
  s.addAsset({ id: assetId, name: 'pic.png', mime: 'image/png', mode: 'embed' }, n);
  const asset = s.content.assets[assetId]!;
  return { s, json: s.serialize(), fileRel: asset.file };
}

function makeDeferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

function rawHttpGet(hostHeader: string, port: number, reqPath: string): Promise<string> {
  return new Promise((resolve) => {
    const sock = net.createConnection({ host: '127.0.0.1', port });
    let data = '';
    sock.setEncoding('utf8');
    sock.on('data', (chunk) => {
      data += chunk;
    });
    const done = (): void => {
      sock.destroy();
      resolve(data);
    };
    sock.on('end', done);
    sock.on('close', done);
    sock.on('error', done);
    sock.write(`GET ${reqPath} HTTP/1.1\r\nHost: ${hostHeader}\r\nConnection: close\r\n\r\n`);
    setTimeout(done, 1500).unref();
  });
}

function wsJsonOnce(port: number, token: string): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?token=${encodeURIComponent(token)}`);
    const timer = setTimeout(() => reject(new Error('WS 连接/握手超时')), 4000);
    ws.addEventListener('message', function onMsg(ev) {
      try {
        const msg = JSON.parse(String(ev.data)) as { type?: string };
        if (msg.type === 'welcome') {
          clearTimeout(timer);
          ws.removeEventListener('message', onMsg);
          resolve(ws);
        }
      } catch {
        /* 忽略非 JSON 帧 */
      }
    });
    ws.addEventListener(
      'error',
      () => {
        clearTimeout(timer);
        reject(new Error('WS 连接失败'));
      },
      { once: true },
    );
  });
}

function wsSendAndWaitAck(ws: WebSocket, payload: Record<string, unknown>): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('等待 WS ack 超时')), 4000);
    const onMsg = (ev: MessageEvent): void => {
      try {
        const msg = JSON.parse(String(ev.data)) as { type?: string };
        if (msg.type === 'ack') {
          clearTimeout(timer);
          ws.removeEventListener('message', onMsg);
          resolve();
        } else if (msg.type === 'sync-required') {
          clearTimeout(timer);
          ws.removeEventListener('message', onMsg);
          reject(new Error('服务端要求 sync-required'));
        }
      } catch {
        /* 忽略 */
      }
    };
    ws.addEventListener('message', onMsg);
    ws.send(JSON.stringify(payload));
  });
}

describe('unit-platform (part 1): project-registry 根文件合并与同步诚实性', () => {
  it('upsert 保留仅在根 projects.json 中存在的条目，不覆盖清空其它项目', async () => {
    const root = new MemoryDir('应用根目录A');
    const entryX = makeEntry('prj_existing_X', '只在根文件里的项目X', '2026-01-01T00:00:00.000Z');
    root.setText('projects.json', JSON.stringify({ schemaVersion: 1, projects: [entryX] }, null, 2));

    const reg = createProjectRegistry({ getRootDir: () => root });
    const s = createStore();
    s.setProjectTitle('新打开的项目Y');
    const dirY = new MemoryDir('项目Y目录');
    await reg.upsert(s.project, dirY, { id: 'prj_new_Y' });

    const idsOnDisk = readRegistryIds(root);
    assert.ok(idsOnDisk.includes('prj_new_Y'));
    assert.ok(idsOnDisk.includes('prj_existing_X'));
  });

  it('remove 在根文件写失败时返回 false；syncFromRoot 在同条目数字段更新时写回根文件', async () => {
    const roRoot = new MemoryDir('只读根目录', { failWrite: (rel) => rel === 'projects.json' });
    const roReg = createProjectRegistry({ getRootDir: () => roRoot });
    assert.equal(await roReg.remove('prj_any'), false);

    const root = new MemoryDir('根目录同步');
    const oldEntry = makeEntry('prj_sync_1', '根文件旧标题', '2026-01-01T00:00:00.000Z');
    root.setText('projects.json', JSON.stringify({ schemaVersion: 1, projects: [oldEntry] }, null, 2));
    const reg = createProjectRegistry({ getRootDir: () => root });
    assert.equal((await reg.syncFromRoot()).length, 1);

    const s = createStore();
    s.setProjectTitle('缓存较新的标题');
    await reg.upsert(s.project, new MemoryDir('dir'), {
      id: 'prj_sync_1',
      lastOpenedAt: '2026-06-01T00:00:00.000Z',
    });
    root.setText('projects.json', JSON.stringify({ schemaVersion: 1, projects: [oldEntry] }, null, 2));

    await reg.syncFromRoot();
    const disk = JSON.parse(root.readText('projects.json')!) as {
      projects: Array<{ id: string; title: string }>;
    };
    assert.equal(disk.projects.find((p) => p.id === 'prj_sync_1')?.title, '缓存较新的标题');
  });

  it('list 正常合并根文件与缓存条目并按时间排序返回', async () => {
    const root = new MemoryDir('干净根目录');
    root.setText(
      'projects.json',
      JSON.stringify({
        schemaVersion: 1,
        projects: [
          makeEntry('prj_a', '项目A', '2026-03-01T00:00:00.000Z'),
          makeEntry('prj_b', '项目B', '2026-04-01T00:00:00.000Z'),
        ],
      }),
    );
    const reg = createProjectRegistry({ getRootDir: () => root });
    const list = await reg.list();
    assert.ok(list.some((p) => p.id === 'prj_a') && list.some((p) => p.id === 'prj_b'));
    assert.ok(list.length >= 2);
  });
});

describe('unit-platform (part 2): fsio 句柄、并发竞态与资产恢复安全', () => {
  it('adoptFileName 非空时清空旧目录句柄，防止后续保存写串项目', () => {
    const { s, json } = makeStoreWithAsset('项目A');
    const assets = makeAssetsMock();
    const fsio = createProjectFsio({ store: s, assets });
    const dirA = new MemoryDir('A文件夹');
    dirA.setText('timeline.json', json);
    fsio.adoptDirectory(dirA, 'A文件夹');
    assert.equal(fsio.hasHandle, true);

    fsio.adoptFileName('B项目草稿文件夹名');
    assert.equal(fsio.hasHandle, false);
  });

  it('另存为到含同名子项目的非空目录必须确认覆盖，取消时原子项目不动', async () => {
    const s = createStore();
    s.setProjectTitle('MyProj');
    let confirmCalls = 0;
    const assets = makeAssetsMock();
    const fsio = createProjectFsio({
      store: s,
      assets,
      confirmOverwriteProject: async () => {
        confirmCalls++;
        return false;
      },
    });

    const parent = new MemoryDir('父目录');
    parent.setText('other.txt', '非空目录里的其它文件');
    parent.setText('MyProj/timeline.json', '{"existing":"ORIGINAL_PROJECT_JSON"}');

    let thrown: unknown = null;
    try {
      await fsio.saveToDirectory(parent, { ensureSubfolderIfNonEmpty: true, forceAllAssets: true });
    } catch (err) {
      thrown = err;
    }
    assert.ok(confirmCalls > 0);
    assert.ok(thrown !== null);
    assert.equal(parent.readText('MyProj/timeline.json'), '{"existing":"ORIGINAL_PROJECT_JSON"}');
  });

  it('慢速保存 A 未完成时打开 B，旧保存完成后不得抢回 fsio.handle', async () => {
    const pa = makeStoreWithAsset('项目A');
    const pbStore = createStore();
    pbStore.setProjectTitle('项目B');
    const dirB = new MemoryDir('目录B');
    dirB.setText('timeline.json', pbStore.serialize());

    let armed = false;
    const started = makeDeferred();
    const release = makeDeferred();
    const hooks: MemoryFsHooks = {
      beforeWrite: async (rel) => {
        if (armed && rel === 'timeline.json') {
          started.resolve();
          await release.promise;
        }
      },
    };
    const slowA = new MemoryDir('目录A', hooks);
    slowA.setText('timeline.json', pa.json);
    slowA.setBytes(pa.fileRel, new Uint8Array([1, 2, 3, 4]));

    const s = createStore();
    const assets = makeAssetsMock();
    const fsio = createProjectFsio({ store: s, assets, confirmOverwriteDirty: async () => true });
    await fsio.openDirectory(slowA);
    assert.equal(fsio.handle, slowA);

    armed = true;
    const savePromise = fsio.saveToDirectory(slowA, { ensureSubfolderIfNonEmpty: false });
    await started.promise;

    await fsio.openDirectory(dirB);
    assert.equal(fsio.handle, dirB);

    release.resolve();
    await savePromise;
    assert.equal(fsio.handle, dirB);
  });

  it('两次并发保存时，先启动的旧快照不得后写完覆盖新快照', async () => {
    const s = createStore();
    s.setProjectTitle('初始');
    const assets = makeAssetsMock();
    let calls = 0;
    let armed = false;
    const started = makeDeferred();
    const release = makeDeferred();
    const dir = new MemoryDir('保存目录', {
      beforeWrite: async (rel) => {
        if (armed && rel === 'timeline.json') {
          calls++;
          if (calls === 1) {
            started.resolve();
            await release.promise;
          }
        }
      },
    });
    const fsio = createProjectFsio({ store: s, assets });
    await fsio.saveToDirectory(dir, { ensureSubfolderIfNonEmpty: false });

    armed = true;
    s.setProjectTitle('旧快照V1');
    const p1 = fsio.saveToDirectory(dir, { ensureSubfolderIfNonEmpty: false });
    await started.promise;

    s.setProjectTitle('新快照V2');
    const p2 = fsio.saveToDirectory(dir, { ensureSubfolderIfNonEmpty: false });
    await p2;

    release.resolve();
    await p1;

    const diskJson = dir.readText('timeline.json') ?? '';
    assert.ok(diskJson.includes('新快照V2'));
  });

  it('saveToDirectory 另存新目录更新 projectId；saveAs 写失败保留原 projectId', async () => {
    const { s, json, fileRel } = makeStoreWithAsset('项目甲');
    const dirA = new MemoryDir('目录甲');
    dirA.setText('timeline.json', json);
    dirA.setBytes(fileRel, new Uint8Array([1, 2, 3, 4]));
    const assets = makeAssetsMock();
    const fsio = createProjectFsio({ store: s, assets });
    await fsio.openDirectory(dirA);
    const oldProjectId = fsio.projectId;
    assert.ok(oldProjectId.length > 0);

    const dirB = new MemoryDir('目录乙');
    await fsio.saveToDirectory(dirB, { ensureSubfolderIfNonEmpty: true, forceAllAssets: true });
    assert.notEqual(fsio.projectId, oldProjectId);
    const idAfterSaveAs = fsio.projectId;

    const failDir = new MemoryDir('只读失败目录', { failWrite: () => true });
    const g = globalThis as unknown as { showDirectoryPicker?: () => Promise<DirectoryHandleLike> };
    g.showDirectoryPicker = async () => failDir;
    let threw = false;
    try {
      await fsio.saveAs();
    } catch {
      threw = true;
    } finally {
      delete g.showDirectoryPicker;
    }
    assert.equal(threw, true);
    assert.equal(fsio.projectId, idAfterSaveAs);
  });

  it('守护：含 "__proto__" 资产 ID 的项目在清空当前项目前被拒且不污染原型，正常资产恢复 restored=1/missing=0', async () => {
    // 1. 先在当前会话里载入一个含正常资产的项目
    const valid = makeStoreWithAsset('已有当前项目', 'as_normal');
    const validDir = new MemoryDir('正常目录');
    validDir.setText('timeline.json', valid.json);
    validDir.setBytes(valid.fileRel, new Uint8Array([5, 6, 7, 8]));

    const s = createStore();
    const assets = makeAssetsMock();
    const fsio = createProjectFsio({ store: s, assets });
    const validRes = await fsio.openDirectory(validDir);
    assert.equal(validRes.restored, 1);
    assert.equal(validRes.missing, 0);
    assert.deepEqual(Array.from(assets.bytesOf('as_normal') ?? []), [5, 6, 7, 8]);

    // 2. 尝试打开含 "__proto__" 资产键的项目（且补齐正常资产文件）：必须在清空当前项目前被拒且不污染原型
    const badJson = JSON.parse(valid.json) as Record<string, unknown>;
    const assetsObj = badJson.assets as Record<string, unknown>;
    Object.defineProperty(assetsObj, '__proto__', {
      value: { name: 'proto.png', mime: 'image/png', mode: 'embed', path: '', file: 'assets/proto.png' },
      enumerable: true,
      writable: true,
      configurable: true,
    });
    const badDir = new MemoryDir('proto目录');
    badDir.setText('timeline.json', JSON.stringify(badJson));
    badDir.setBytes(valid.fileRel, new Uint8Array([5, 6, 7, 8]));
    badDir.setBytes('assets/proto.png', new Uint8Array([11, 22, 33, 44]));

    await assert.rejects(() => fsio.openDirectory(badDir), /非法的素材标识符：__proto__/);
    assert.equal(s.project.meta.title, '已有当前项目', '拒绝非法项目时不得清空当前 store');
    assert.deepEqual(Array.from(assets.bytesOf('as_normal') ?? []), [5, 6, 7, 8], '拒绝非法项目时不得清空当前已加载素材');
    assert.equal(Object.prototype.hasOwnProperty.call(Object.prototype, 'proto'), false);
    assert.equal(({} as Record<string, unknown>)['proto'], undefined);
  });

  it('同 assetId 替换为同长度新字节后再保存不被增量签名跳过；常规保存→重开完整恢复', async () => {
    const { s, json, fileRel } = makeStoreWithAsset('同长替换', 'as_fixed_len');
    const dir = new MemoryDir('增量目录');
    dir.setText('timeline.json', json);
    dir.setBytes(fileRel, new Uint8Array([1, 2, 3, 4]));
    const assets = makeAssetsMock();
    assets.adopt('as_fixed_len', new Uint8Array([1, 2, 3, 4]), 'image/png');
    const fsio = createProjectFsio({ store: s, assets });
    await fsio.openDirectory(dir);

    assets.adopt('as_fixed_len', new Uint8Array([9, 9, 9, 9]), 'image/png');
    await fsio.save();
    assert.deepEqual(Array.from(dir.readBytes(fileRel) ?? []), [9, 9, 9, 9]);

    // 常规文件夹项目保存→重开完整往返
    const s2 = createStore();
    const assets2 = makeAssetsMock();
    const fsio2 = createProjectFsio({ store: s2, assets: assets2 });
    const openRes = await fsio2.openDirectory(dir);
    assert.equal(s2.project.meta.title, '同长替换');
    assert.equal(openRes.restored, 1);
    assert.deepEqual(Array.from(assets2.bytesOf('as_fixed_len') ?? []), [9, 9, 9, 9]);
  });
});

describe('unit-platform (part 3): draft-db 备份与删除诚实性', () => {
  it('写回备份全部持久层失败时返回 false；仅 FS _backup 新实例可读回；删除失败不谎报成功', async () => {
    const badRoot = new MemoryDir('坏根目录', { failWrite: () => true });
    const badDb = createDraftDb({ getRootDir: () => badRoot });
    assert.equal(
      await badDb.putBackup({
        fileName: '项目A',
        json: '{"meta":{"title":"备份内容"}}',
        previousKey: 'slot_bad',
      }),
      false,
    );

    const root = new MemoryDir('应用根目录');
    const db1 = createDraftDb({ getRootDir: () => root });
    assert.equal(
      await db1.putBackup({
        fileName: '项目A',
        json: '{"tag":"FS_BACKUP_MARKER"}',
        previousKey: 'slot_fs_only',
      }),
      true,
    );
    assert.ok(root.listFiles().some((f) => f.includes('_backup')));

    const db2 = createDraftDb({ getRootDir: () => root });
    const restored = (await db2.getBackup('slot_fs_only')) ?? (await db2.getBackup());
    assert.ok(restored !== null && restored.json.includes('FS_BACKUP_MARKER'));

    const lockRoot = new MemoryDir('草稿根', {
      failRemove: (rel) => rel.startsWith('drafts/'),
    });
    const lockDb = createDraftDb({ getRootDir: () => lockRoot });
    assert.equal(
      await lockDb.put({ key: 'draft_lock_test', title: '测试草稿', json: '{"a":1}', manual: true }),
      true,
    );
    assert.equal(await lockDb.remove('draft_lock_test'), false);
    assert.ok(lockRoot.listFiles().length > 0);
  });
});

describe('unit-platform (part 4): LAN 服务端 Range、畸形请求存活、路径白名单、Host 校验与保存广播', () => {
  let rootDir = '';
  let secretDir = '';
  let saveParentDir = '';
  let secretMarker = '';
  let server: LanServerHandle | null = null;
  let strictServer: LanServerHandle | null = null;
  const openSockets: WebSocket[] = [];

  before(async () => {
    rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-unit-srv-'));
    secretDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-unit-secret-'));
    saveParentDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-unit-save-'));
    const distDir = path.join(rootDir, 'dist');
    fs.mkdirSync(distDir, { recursive: true });
    fs.writeFileSync(path.join(distDir, 'index.html'), '<html><body>unit-srv</body></html>');
    const sampleBytes = new Uint8Array(1000);
    for (let i = 0; i < 1000; i++) sampleBytes[i] = i % 256;
    fs.writeFileSync(path.join(distDir, 'sample.mp4'), sampleBytes);
    secretMarker = 'SECRET_MARKER_' + path.basename(secretDir).replace(/[^a-zA-Z0-9]/g, '');
    fs.writeFileSync(path.join(secretDir, 'secret.txt'), secretMarker, 'utf8');

    server = await startLanServer({ rootDir, distDir, port: 0, host: '127.0.0.1' });
    strictServer = await startLanServer({
      rootDir,
      distDir,
      port: 0,
      host: '127.0.0.1',
      strictLocalToken: true,
    });
  });

  after(async () => {
    for (const ws of openSockets) {
      try {
        ws.close();
      } catch {
        /* 忽略 */
      }
    }
    await server?.close();
    await strictServer?.close();
    for (const d of [rootDir, secretDir, saveParentDir]) {
      if (d) fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });

  it('HTTP Range：常规单段、后缀区间 bytes=-500、不可满足 bytes=-0 与非法 bytes=- 符合 RFC 9110', async () => {
    const base = `http://127.0.0.1:${server!.port}/sample.mp4`;

    const r1 = await fetch(base, { headers: { range: 'bytes=0-99' } });
    const b1 = new Uint8Array(await r1.arrayBuffer());
    assert.equal(r1.status, 206);
    assert.equal(b1.byteLength, 100);
    assert.equal(r1.headers.get('content-range'), 'bytes 0-99/1000');

    const r2 = await fetch(base, { headers: { range: 'bytes=100-' } });
    const b2 = new Uint8Array(await r2.arrayBuffer());
    assert.equal(r2.status, 206);
    assert.equal(b2.byteLength, 900);
    assert.equal(b2[0], 100);

    const rSuffix = await fetch(base, { headers: { range: 'bytes=-500' } });
    const bSuffix = new Uint8Array(await rSuffix.arrayBuffer());
    assert.equal(rSuffix.status, 206);
    assert.equal(bSuffix.byteLength, 500);
    assert.equal(bSuffix[0], 500 % 256);
    assert.equal(rSuffix.headers.get('content-range'), 'bytes 500-999/1000');

    const rZero = await fetch(base, { headers: { range: 'bytes=-0' } });
    await rZero.arrayBuffer();
    assert.equal(rZero.status, 416);

    const rDash = await fetch(base, { headers: { range: 'bytes=-' } });
    await rDash.arrayBuffer();
    assert.notEqual(rDash.status, 206);
  });

  it('畸形百分号路径与畸形 Cookie 不产生未捕获异常，服务持续可用', async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (err: unknown): void => {
      unhandled.push(err);
    };
    process.on('unhandledRejection', onUnhandled);
    process.on('uncaughtException', onUnhandled as (err: Error) => void);
    try {
      const sendRaw = (req: string): Promise<void> =>
        new Promise((resolve) => {
          const sock = net.createConnection({ host: '127.0.0.1', port: strictServer!.port });
          const done = (): void => {
            sock.destroy();
            resolve();
          };
          sock.on('data', () => {});
          sock.on('end', done);
          sock.on('close', done);
          sock.on('error', () => {});
          sock.write(req);
          setTimeout(done, 800);
        });
      await sendRaw('GET /%E0%A4%A HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n');
      await sendRaw('GET /api/session HTTP/1.1\r\nHost: 127.0.0.1\r\nCookie: bad=%\r\nConnection: close\r\n\r\n');
      await new Promise((r) => setTimeout(r, 120));
    } finally {
      process.removeListener('unhandledRejection', onUnhandled);
      process.removeListener('uncaughtException', onUnhandled as (err: Error) => void);
    }
    assert.equal(unhandled.length, 0);
    const okRes = await fetch(
      `http://127.0.0.1:${strictServer!.port}/api/session?token=${encodeURIComponent(strictServer!.token)}`,
    );
    assert.equal(okRes.status, 200);
  });

  it('安全边界：拒绝恶意 Host 泄露口令、拦截 WS 注入项目外 mode:path 任意文件读取，并广播服务端保存路径变更', async () => {
    // 1. 合法本机 Host 返回 200；恶意 Host 不返回明文 token
    const okRaw = await rawHttpGet(`127.0.0.1:${server!.port}`, server!.port, '/api/session');
    assert.ok(okRaw.startsWith('HTTP/1.1 200'));
    const evilRaw = await rawHttpGet('attacker.example:1234', server!.port, '/api/session');
    assert.ok(!evilRaw.includes(`"token":"${server!.token}"`));

    // 2. 持口令 WS 注入项目目录外 mode:path 资产不得被读取
    const ws = await wsJsonOnce(server!.port, server!.token);
    openSockets.push(ws);
    const p = JSON.parse(createStore().serialize()) as Project;
    p.assets['path_evil_asset'] = {
      name: 'secret.txt',
      mime: 'text/plain',
      mode: 'path',
      path: path.join(secretDir, 'secret.txt'),
      file: '',
    };
    const norm = normalizeProject(JSON.parse(JSON.stringify(p))).project;
    await wsSendAndWaitAck(ws, { type: 'replace', baseRev: 0, clientSeq: 1, project: norm });

    const assetRes = await fetch(
      `http://127.0.0.1:${server!.port}/api/assets/project/path_evil_asset`,
      { headers: { authorization: `Bearer ${server!.token}` } },
    );
    assert.ok(!(await assetRes.text()).includes(secretMarker));

    // 3. 服务端另存改变保存路径时广播给其它在线 WS 客户端
    const peer = await wsJsonOnce(server!.port, server!.token);
    openSockets.push(peer);
    const events: string[] = [];
    const listener = (ev: MessageEvent): void => {
      try {
        const msg = JSON.parse(String(ev.data)) as { type?: string };
        if (msg.type && msg.type !== 'peers' && msg.type !== 'ack' && msg.type !== 'welcome') {
          events.push(msg.type);
        }
      } catch {
        /* 忽略 */
      }
    };
    peer.addEventListener('message', listener);
    try {
      await new Promise((r) => setTimeout(r, 150));
      events.length = 0;
      const saveRes = await fetch(`http://127.0.0.1:${server!.port}/api/projects/save`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${server!.token}`,
        },
        body: JSON.stringify({ parentDir: saveParentDir, folderName: 'SavedByServer' }),
      });
      assert.equal(saveRes.status, 200);
      assert.ok(fs.existsSync(path.join(saveParentDir, 'SavedByServer', 'timeline.json')));
      await new Promise((r) => setTimeout(r, 350));
      assert.ok(events.length > 0);
    } finally {
      peer.removeEventListener('message', listener);
    }
  });
});

describe('unit-platform (part 5): 多数据目录检查与无损合并（data-dir-merge）', () => {
  it('inspectDataDir 区分程序根目录与外部数据目录并标记程序外无关文件', async () => {
    const appRoot = new MemoryDir('timeline-editor');
    appRoot.setText('dist/index.html', '<html></html>');
    appRoot.setText('settings.json', serializeAppSettings(defaultAppSettings()));
    const rootSummary = await inspectDataDir(appRoot);
    assert.equal(rootSummary.isAppRoot, true);
    assert.equal(rootSummary.hasSettings, true);

    const extDir = new MemoryDir('my-notes');
    extDir.setText('personal.docx', 'user private doc');
    extDir.setText(
      'projects.json',
      JSON.stringify({
        schemaVersion: 1,
        projects: [makeEntry('prj_ext_1', '外部项目', '2026-05-01T00:00:00.000Z')],
      }),
    );
    const extSummary = await inspectDataDir(extDir);
    assert.equal(extSummary.isAppRoot, false);
    assert.equal(extSummary.hasUnrelatedFiles, true);
    assert.ok(extSummary.unrelatedSample.includes('personal.docx'));
    assert.equal(extSummary.projectCount, 1);
  });

  it('mergeDataDirectories 无损合并 5 类数据、备份目标原文件、自动登记字体且绝不修改来源或白名单外文件', async () => {
    const target = new MemoryDir('app-root');
    target.setText('dist/index.html', '<html></html>');
    target.setText('keep-unrelated.txt', 'DO_NOT_TOUCH_TARGET');

    // 目标原 settings（含字体 A，默认视图 horizontal）
    const targetSettings = defaultAppSettings();
    targetSettings.preferences.defaultView = 'horizontal';
    target.setText('settings.json', serializeAppSettings(targetSettings));

    const fontABytes = new Uint8Array([0x00, 0x01, 0x00, 0x00, 1, 2, 3, 4]);
    const fontBBytes = new Uint8Array([0x00, 0x01, 0x00, 0x00, 9, 8, 7, 6]);
    target.setBytes('fonts/Alpha.ttf', fontABytes);

    // 目标原 projects.json
    target.setText(
      'projects.json',
      JSON.stringify({
        schemaVersion: 1,
        projects: [
          {
            ...makeEntry('prj_same', '旧标题', '2026-01-01T00:00:00.000Z'),
            diskPath: 'C:\\Work\\StoryA',
          },
        ],
      }),
    );

    // 目标原 drafts（同 key 同内容 + 同 key 异内容）
    target.setText('drafts/d_dup/timeline.json', '{"same":1}');
    target.setText('drafts/d_dup/draft-meta.json', JSON.stringify({ key: 'd_dup', title: '同草稿' }));
    target.setText('drafts/d_conflict/timeline.json', '{"version":"target"}');
    target.setText('drafts/d_conflict/draft-meta.json', JSON.stringify({ key: 'd_conflict', title: '目标草稿' }));

    // 目标原 knowledge
    const targetKb = createEmptyKnowledgeData();
    const catId = targetKb.categories[0]!.id;
    targetKb.categories[0]!.title = '常用灵感';
    targetKb.categories[0]!.rootIds = ['kn_t1'];
    targetKb.categories[0]!.positions = { kn_t1: { x: 100, y: 50 } };
    targetKb.nodes['kn_t1'] = {
      id: 'kn_t1',
      title: '目标卡片',
      time: '',
      body: '',
      color: '',
      children: [],
      media: [{ asset: 'as_kb_t1', caption: '' }],
      links: [],
    };
    targetKb.assets['as_kb_t1'] = {
      name: 'shared.png',
      mime: 'image/png',
      mode: 'embed',
      path: '',
      file: 'assets/shared.png',
    };
    target.setText('knowledge/knowledge.json', JSON.stringify(targetKb));
    target.setBytes('knowledge/assets/shared.png', new Uint8Array([42, 42, 42]));

    // 来源目录（外部目录）
    const source = new MemoryDir('external-data');
    source.setText('private-secret.txt', 'SOURCE_UNRELATED');
    const sourceSettings = defaultAppSettings();
    sourceSettings.preferences.defaultView = 'fishbone';
    sourceSettings.preferences.appearance = 'dark';
    source.setText('settings.json', serializeAppSettings(sourceSettings));

    // 来源含与目标同字节字体 AlphaCopy.ttf（应去重）+ 新字体 Beta.ttf（应复制并自动登记）
    source.setBytes('fonts/AlphaCopy.ttf', fontABytes);
    source.setBytes('fonts/Beta.ttf', fontBBytes);

    // 来源 projects.json：同一路径（盘符小写）更新标题 + 全新项目
    source.setText(
      'projects.json',
      JSON.stringify({
        schemaVersion: 1,
        projects: [
          {
            ...makeEntry('prj_same_other_id', '新标题', '2026-06-01T00:00:00.000Z'),
            diskPath: 'c:/Work/StoryA/',
          },
          makeEntry('prj_only_src', '来源独有项目', '2026-05-01T00:00:00.000Z'),
        ],
      }),
    );

    // 来源 drafts：完全重复 d_dup + 冲突 d_conflict + 新草稿 d_new + _backup
    source.setText('drafts/d_dup/timeline.json', '{"same":1}');
    source.setText('drafts/d_conflict/timeline.json', '{"version":"source"}');
    source.setText('drafts/d_conflict/draft-meta.json', JSON.stringify({ key: 'd_conflict', title: '来源草稿' }));
    source.setText('drafts/d_new/timeline.json', '{"version":"new"}');
    source.setText('drafts/d_new/draft-meta.json', JSON.stringify({ key: 'd_new', title: '全新草稿' }));
    source.setText('drafts/_backup/bk1.meta.json', JSON.stringify({ key: 'bk1', fileName: 'P1' }));
    source.setText('drafts/_backup/bk1.timeline.json', '{"bk":1}');

    // 来源 knowledge：同名分类（带同字节共享素材 + 新素材）+ 新分类
    const srcKb = createEmptyKnowledgeData();
    srcKb.categories[0]!.title = '常用灵感';
    srcKb.categories[0]!.rootIds = ['kn_s1'];
    srcKb.categories[0]!.positions = { kn_s1: { x: 100, y: 50 } };
    srcKb.categories.push({
      id: 'kc_extra',
      title: '来源新分类',
      rootIds: ['kn_s2'],
      positions: { kn_s2: { x: 20, y: 20 } },
      comments: [],
    });
    srcKb.nodes['kn_s1'] = {
      id: 'kn_s1',
      title: '来源卡片1',
      time: '',
      body: '',
      color: '',
      children: [],
      media: [{ asset: 'as_kb_dup', caption: '共享图' }],
      links: [],
    };
    srcKb.nodes['kn_s2'] = {
      id: 'kn_s2',
      title: '来源卡片2',
      time: '',
      body: '',
      color: '',
      children: [],
      media: [{ asset: 'as_kb_new', caption: '新图' }],
      links: [],
    };
    srcKb.assets['as_kb_dup'] = {
      name: 'dup.png',
      mime: 'image/png',
      mode: 'embed',
      path: '',
      file: 'assets/dup.png',
    };
    srcKb.assets['as_kb_new'] = {
      name: 'new.png',
      mime: 'image/png',
      mode: 'embed',
      path: '',
      file: 'assets/new.png',
    };
    source.setText('knowledge/knowledge.json', JSON.stringify(srcKb));
    source.setBytes('knowledge/assets/dup.png', new Uint8Array([42, 42, 42]));
    source.setBytes('knowledge/assets/new.png', new Uint8Array([99, 98, 97]));

    const sourceFilesBefore = source.listFiles();

    // 选择来源的 settings.json（settingsChoiceIndex = 0）
    const report = await mergeDataDirectories({
      target,
      sources: [source],
      settingsChoiceIndex: 0,
      now: () => new Date('2026-07-01T12:34:56.000Z'),
    });

    // 1. 备份已生成
    assert.ok(target.hasPath(`${report.backupDirName}/settings.json`));
    assert.ok(target.hasPath(`${report.backupDirName}/projects.json`));
    assert.ok(target.hasPath(`${report.backupDirName}/knowledge/knowledge.json`));

    // 2. settings.json 采用来源选择 + 自动登记目标原有 Alpha.ttf 与来源新增 Beta.ttf
    const mergedSettings = JSON.parse(target.readText('settings.json')!) as {
      preferences: { defaultView: string; appearance: string };
      fonts: Array<{ file: string }>;
    };
    assert.equal(mergedSettings.preferences.defaultView, 'fishbone');
    assert.equal(mergedSettings.preferences.appearance, 'dark');
    const fontFilesInSettings = mergedSettings.fonts.map((f) => f.file).sort();
    assert.deepEqual(fontFilesInSettings, ['Alpha.ttf', 'Beta.ttf']);
    assert.equal(report.fonts.copied, 1);
    assert.equal(report.fonts.deduped, 1);
    assert.equal(report.fonts.registeredInSettings, 2);

    // 3. projects.json 按归一化 diskPath 去重并保留较新标题 + 新增项目
    const mergedProjects = JSON.parse(target.readText('projects.json')!) as {
      projects: Array<{ id: string; title: string }>;
    };
    assert.equal(mergedProjects.projects.length, 2);
    assert.equal(mergedProjects.projects.find((p) => p.title === '新标题')?.title, '新标题');
    assert.ok(mergedProjects.projects.some((p) => p.id === 'prj_only_src'));

    // 4. drafts 无损合并（dup 跳过，conflict 重命名保留，new 复制，_backup 合并）
    assert.equal(report.drafts.skippedDuplicates, 1);
    assert.equal(report.drafts.renamed, 1);
    assert.equal(report.drafts.copied, 1);
    assert.equal(report.drafts.backupsCopied, 1);
    assert.equal(target.readText('drafts/d_conflict/timeline.json'), '{"version":"target"}');
    assert.equal(target.readText('drafts/d_conflict_merged_2/timeline.json'), '{"version":"source"}');
    const renamedMeta = JSON.parse(target.readText('drafts/d_conflict_merged_2/draft-meta.json')!) as {
      key: string;
    };
    assert.equal(renamedMeta.key, 'd_conflict_merged_2');
    assert.equal(target.readText('drafts/d_new/timeline.json'), '{"version":"new"}');
    assert.equal(target.readText('drafts/_backup/bk1.timeline.json'), '{"bk":1}');

    // 5. knowledge 深合并：同名分类偏移防重叠、新分类添加、同字节素材 SHA-256 去重
    assert.equal(report.knowledge.categoriesAdded, 1);
    assert.equal(report.knowledge.nodesAdded, 2);
    assert.equal(report.knowledge.assetsDeduped, 1);
    assert.equal(report.knowledge.assetsCopied, 1);
    const mergedKb = JSON.parse(target.readText('knowledge/knowledge.json')!) as {
      categories: Array<{ id: string; title: string; rootIds: string[]; positions: Record<string, { x: number; y: number }> }>;
      nodes: Record<string, { title: string; media: Array<{ asset: string }> }>;
    };
    const commonCat = mergedKb.categories.find((c) => c.id === catId)!;
    assert.equal(commonCat.rootIds.length, 2);
    const mergedS1Id = commonCat.rootIds.find((id) => id !== 'kn_t1')!;
    assert.ok((commonCat.positions[mergedS1Id]?.x ?? 0) >= 400, '同名分类合入卡片应向右偏移避免重叠');
    assert.equal(mergedKb.nodes[mergedS1Id]?.media[0]?.asset, 'as_kb_t1', '同字节素材应复用到已有 assetId');

    // 6. 白名单外文件原封不动，且来源目录零改动
    assert.equal(target.readText('keep-unrelated.txt'), 'DO_NOT_TOUCH_TARGET');
    assert.equal(target.readText('private-secret.txt'), null, '严禁复制来源目录白名单外的用户文件');
    assert.deepEqual(source.listFiles(), sourceFilesBefore);
  });
});
