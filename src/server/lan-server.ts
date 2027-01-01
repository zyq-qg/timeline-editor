import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { applyPatches, type Patch } from 'immer';
import {
  KNOWLEDGE_DIR_NAME,
  KNOWLEDGE_FILE_NAME,
  PROJECTS_REGISTRY_FILE,
  PROJECT_FILE_NAME,
  createEmptyKnowledgeData,
  createStore,
  defaultAppSettings,
  guessMime,
  hasOwn,
  mergeProjects,
  normalizeAppSettings,
  normalizeKnowledgeData,
  normalizeProject,
  parseAppSettingsJson,
  safeFileName,
  type AppSettings,
  type KnowledgeData,
  type Project,
} from '../core/index.ts';
import { createWsHub } from './ws-server.ts';

export interface LanServerOptions {
  /** 应用根目录（默认仓库根目录），用于读写 settings.json / fonts/ / projects.json / drafts/ / knowledge/ */
  rootDir: string;
  /** 静态构建产物目录（默认 <rootDir>/dist） */
  distDir?: string;
  port?: number;
  host?: string;
  token?: string;
  /** 为 true 时本机回环（127.0.0.1 / ::1）也强制校验口令；默认 false（本机免口令直连） */
  strictLocalToken?: boolean;
  /** 启动时自动预载入的磁盘项目文件夹路径（需包含 timeline.json） */
  initialProjectPath?: string;
}

export interface NetworkInterfaceLike {
  family: string | number;
  internal: boolean;
  address: string;
}

export interface LanServerHandle {
  readonly port: number;
  readonly token: string;
  readonly urls: string[];
  readonly localUrl: string;
  readonly peerCount: number;
  readonly currentRev: number;
  readonly currentProjectPath: string | null;
  getProjectSnapshot(): Project;
  close(): Promise<void>;
}

const MIME_MAP: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
};

const COOKIE_NAME = 'tl_lan_token';
const TOKEN_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const VIRTUAL_IFACE_RE =
  /clash|mihomo|meta|sing-box|singbox|tun|tap|wsl|vethernet|hyper-v|vmware|virtualbox|vbox|docker|loopback|tailscale|zerotier|wireguard|bluetooth|npcap|vpn/i;
const WIFI_IFACE_RE = /wi-fi|wifi|wlan|wireless|无线/i;
const SAFE_FONT_FILE_RE = /^[a-zA-Z0-9._\u4e00-\u9fff-]+\.(woff2|woff|ttf|otf)$/i;

function generateReadableToken(len = 8): string {
  const bytes = crypto.randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i++) {
    out += TOKEN_ALPHABET[bytes[i]! % TOKEN_ALPHABET.length]!;
  }
  return out;
}

function isIgnoredLanIp(ip: string): boolean {
  // 排除 198.18.0.0/15（Clash / Sing-box TUN 虚拟网卡）、169.254.0.0/16（APIPA）、回环与未指定地址
  if (/^198\.(18|19)\./.test(ip)) return true;
  if (/^169\.254\./.test(ip)) return true;
  if (/^127\./.test(ip) || ip === '0.0.0.0') return true;
  return false;
}

function scoreLanCandidate(ifaceName: string, ip: string): number {
  const isWifi = WIFI_IFACE_RE.test(ifaceName);
  if (/^192\.168\./.test(ip)) return isWifi ? 100 : 90;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) return isWifi ? 75 : 70;
  if (/^10\./.test(ip)) return isWifi ? 65 : 60;
  return isWifi ? 40 : 30;
}

/**
 * 过滤代理/虚拟机等虚拟网卡（如 198.18.0.1 TUN、WSL、Hyper-V、Docker），
 * 并按真实 Wi-Fi / 192.168.* 优先顺序返回可供手机平板扫码连接的局域网 IPv4 列表。
 */
export function filterAndSortLanInterfaces(
  nets: Readonly<Record<string, readonly NetworkInterfaceLike[] | undefined>>
): string[] {
  const preferred: Array<{ ip: string; score: number }> = [];
  const fallback: Array<{ ip: string; score: number }> = [];
  const seen = new Set<string>();

  for (const name of Object.keys(nets)) {
    const addrs = nets[name];
    if (!addrs) continue;
    const isVirtualName = VIRTUAL_IFACE_RE.test(name);
    for (const addr of addrs) {
      const isIpv4 = addr.family === 'IPv4' || addr.family === 4;
      if (!isIpv4 || addr.internal) continue;
      const ip = addr.address;
      if (isIgnoredLanIp(ip) || seen.has(ip)) continue;
      seen.add(ip);
      const score = scoreLanCandidate(name, ip);
      if (isVirtualName) {
        fallback.push({ ip, score });
      } else {
        preferred.push({ ip, score });
      }
    }
  }

  const list = preferred.length > 0 ? preferred : fallback;
  list.sort((a, b) => b.score - a.score || a.ip.localeCompare(b.ip));
  return list.map((item) => item.ip);
}

function collectLanIpv4s(): string[] {
  return filterAndSortLanInterfaces(os.networkInterfaces());
}

function isLoopbackAddress(remoteAddress: string | undefined): boolean {
  if (!remoteAddress) return false;
  return (
    remoteAddress === '127.0.0.1' ||
    remoteAddress === '::1' ||
    remoteAddress === '::ffff:127.0.0.1'
  );
}

class PayloadTooLargeError extends Error {
  constructor(message = '请求体超过大小限制') {
    super(message);
    this.name = 'PayloadTooLargeError';
  }
}

function stripBom(text: string): string {
  return text.replace(/^\uFEFF/, '');
}

function normalizeDiskPathKey(p: string): string {
  const r = path.resolve(p);
  return process.platform === 'win32' ? r.toLowerCase() : r;
}

function isPathInsideDir(baseDir: string, targetPath: string): boolean {
  let resolvedBase = path.resolve(baseDir);
  let resolvedTarget = path.resolve(targetPath);
  if (fs.existsSync(resolvedBase)) {
    try {
      resolvedBase = fs.realpathSync(resolvedBase);
    } catch {
      /* 保留 resolve 结果 */
    }
  }
  if (fs.existsSync(resolvedTarget)) {
    try {
      resolvedTarget = fs.realpathSync(resolvedTarget);
    } catch {
      return false;
    }
  }
  const rel = path.relative(resolvedBase, resolvedTarget);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function parseHostHeader(rawHost: string): { hostname: string; port: string | null } | null {
  const trimmed = rawHost.trim().toLowerCase();
  if (!trimmed) return null;
  if (trimmed.startsWith('[')) {
    const closeIdx = trimmed.indexOf(']');
    if (closeIdx < 0) return null;
    const hostname = trimmed.slice(0, closeIdx + 1);
    const rest = trimmed.slice(closeIdx + 1);
    if (!rest) return { hostname, port: null };
    if (!rest.startsWith(':')) return null;
    const port = rest.slice(1);
    if (!/^\d+$/.test(port)) return null;
    return { hostname, port };
  }
  const colonIdx = trimmed.indexOf(':');
  if (colonIdx < 0) return { hostname: trimmed, port: null };
  if (trimmed.indexOf(':', colonIdx + 1) >= 0) return null;
  const hostname = trimmed.slice(0, colonIdx);
  const port = trimmed.slice(colonIdx + 1);
  if (!hostname || !/^\d+$/.test(port)) return null;
  return { hostname, port };
}

function hasValidJsonContentType(req: http.IncomingMessage): boolean {
  const ct = String(req.headers['content-type'] ?? '').trim().toLowerCase();
  return ct === 'application/json' || ct.startsWith('application/json;');
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      /* 忽略畸形 Cookie 编码 */
    }
  }
  return out;
}

function atomicWriteFileSync(filePath: string, data: string | Uint8Array): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, filePath);
}

const DEFAULT_JSON_MAX_BYTES = 32 * 1024 * 1024;
const DEFAULT_BINARY_MAX_BYTES = 128 * 1024 * 1024;
const AUTH_JSON_MAX_BYTES = 4096;
const SETTINGS_JSON_MAX_BYTES = 4 * 1024 * 1024;
const FONT_BINARY_MAX_BYTES = 64 * 1024 * 1024;

function readJsonBody<T = Record<string, unknown>>(
  req: http.IncomingMessage,
  maxBytes = DEFAULT_JSON_MAX_BYTES
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const rawLen = req.headers['content-length'];
    if (rawLen !== undefined) {
      const parsedLen = Number(rawLen);
      if (Number.isFinite(parsedLen) && parsedLen > maxBytes) {
        req.resume();
        reject(new PayloadTooLargeError('请求体超过大小限制'));
        return;
      }
    }
    const chunks: Buffer[] = [];
    let total = 0;
    let aborted = false;
    req.on('data', (c: Buffer) => {
      if (aborted) return;
      total += c.length;
      if (total > maxBytes) {
        aborted = true;
        chunks.length = 0;
        req.resume();
        reject(new PayloadTooLargeError('请求体超过大小限制'));
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (aborted) return;
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve((text ? JSON.parse(stripBom(text)) : {}) as T);
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', (err) => {
      if (!aborted) reject(err);
    });
  });
}

function readBinaryBody(
  req: http.IncomingMessage,
  maxBytes = DEFAULT_BINARY_MAX_BYTES
): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const rawLen = req.headers['content-length'];
    if (rawLen !== undefined) {
      const parsedLen = Number(rawLen);
      if (Number.isFinite(parsedLen) && parsedLen > maxBytes) {
        req.resume();
        reject(new PayloadTooLargeError('上传文件超过大小限制'));
        return;
      }
    }
    const chunks: Buffer[] = [];
    let total = 0;
    let aborted = false;
    req.on('data', (c: Buffer) => {
      if (aborted) return;
      total += c.length;
      if (total > maxBytes) {
        aborted = true;
        chunks.length = 0;
        req.resume();
        reject(new PayloadTooLargeError('上传文件超过大小限制'));
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!aborted) resolve(Buffer.concat(chunks));
    });
    req.on('error', (err) => {
      if (!aborted) reject(err);
    });
  });
}

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  if (res.headersSent) return;
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(text);
}

function pipeFileStream(
  res: http.ServerResponse,
  filePath: string,
  streamOpts?: { start?: number; end?: number }
): void {
  const stream = fs.createReadStream(filePath, streamOpts);
  stream.on('error', () => {
    if (!res.headersSent) {
      res.writeHead(500);
      res.end('Internal Read Error');
    } else {
      res.destroy();
    }
  });
  res.on('close', () => {
    if (!stream.destroyed) stream.destroy();
  });
  stream.pipe(res);
}

function serveFileWithRange(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  filePath: string,
  mime: string
): void {
  let stat: fs.Stats;
  try {
    stat = fs.statSync(filePath);
    if (!stat.isFile()) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }
  } catch {
    res.writeHead(404);
    res.end('Not Found');
    return;
  }
  const total = stat.size;
  const range = req.headers.range;
  // RFC 9110：不支持多段 Range 时忽略 Range 头并返回 200 完整内容
  if (range && !range.includes(',')) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (m) {
      const startStr = m[1] ?? '';
      const endStr = m[2] ?? '';
      let start = -1;
      let end = -1;
      if (!startStr && !endStr) {
        // bytes=- 非法，回 416
        start = -1;
      } else if (!startStr && endStr) {
        // 后缀范围 bytes=-N
        const suffixLen = Number.parseInt(endStr, 10);
        if (Number.isFinite(suffixLen) && suffixLen > 0 && total > 0) {
          start = Math.max(0, total - suffixLen);
          end = total - 1;
        }
      } else {
        start = Number.parseInt(startStr, 10);
        end = endStr ? Math.min(total - 1, Number.parseInt(endStr, 10)) : total - 1;
      }
      if (Number.isFinite(start) && Number.isFinite(end) && start >= 0 && start <= end && start < total) {
        res.writeHead(206, {
          'content-type': mime,
          'accept-ranges': 'bytes',
          'content-range': `bytes ${start}-${end}/${total}`,
          'content-length': String(end - start + 1),
          'cache-control': 'no-cache',
        });
        pipeFileStream(res, filePath, { start, end });
        return;
      }
    }
    res.writeHead(416, { 'content-range': `bytes */${total}` });
    res.end();
    return;
  }

  res.writeHead(200, {
    'content-type': mime,
    'accept-ranges': 'bytes',
    'content-length': String(total),
    'cache-control': 'no-cache',
  });
  pipeFileStream(res, filePath);
}

/**
 * 启动零外部依赖 Node.js 局域网协作伴生服务端：
 * - 默认启动即空白项目（不强制先选项目路径），连接后可新建、保存、打开任意磁盘项目文件夹；
 * - 随机 Token 鉴权（支持 URL ?token= 扫码种下 HttpOnly Cookie）；
 * - WebSocket + Immer Patch + rev 实时同步权威 ProjectContent；
 * - 按需流式媒体读写（完整支持 HTTP Range 206 音视频拖动播放）。
 */
export async function startLanServer(opts: LanServerOptions): Promise<LanServerHandle> {
  const rootDir = path.resolve(opts.rootDir);
  const distDir = path.resolve(opts.distDir ?? path.join(rootDir, 'dist'));
  const host = opts.host ?? '0.0.0.0';
  const token = opts.token ?? generateReadableToken(8);
  const strictLocalToken = opts.strictLocalToken === true;

  const store = createStore();
  let serverRev = 0;
  const REV_SNAPSHOT_LIMIT = 30;
  const revSnapshots = new Map<number, Project>();
  const recordRevSnapshot = (rev: number, proj: Project): void => {
    revSnapshots.set(rev, structuredClone(proj));
    for (const oldRev of revSnapshots.keys()) {
      if (oldRev < rev - REV_SNAPSHOT_LIMIT) {
        revSnapshots.delete(oldRev);
      }
    }
  };
  let currentProjectPath: string | null = null;
  let tempAssetDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-lan-assets-'));
  const cleanupTempAssetDir = (): void => {
    try {
      fs.rmSync(tempAssetDir, { recursive: true, force: true });
    } catch {
      /* 忽略清理异常 */
    }
  };
  const assetDiskMap = new Map<string, { filePath: string; mime: string }>();
  let saveTimer: ReturnType<typeof setTimeout> | null = null;

  const settingsPath = path.join(rootDir, 'settings.json');
  const fontsDir = path.join(rootDir, 'fonts');
  const registryPath = path.join(rootDir, PROJECTS_REGISTRY_FILE);
  const knowledgeDir = path.join(rootDir, KNOWLEDGE_DIR_NAME);
  const knowledgeFile = path.join(knowledgeDir, KNOWLEDGE_FILE_NAME);
  const draftsDir = path.join(rootDir, 'drafts');

  function loadProjectFromDisk(dirPath: string): { warnings: string[] } {
    const resolved = path.resolve(dirPath);
    const jsonPath = path.join(resolved, PROJECT_FILE_NAME);
    if (!fs.existsSync(jsonPath)) {
      throw new Error(`所选目录中不存在 ${PROJECT_FILE_NAME}`);
    }
    const raw = JSON.parse(stripBom(fs.readFileSync(jsonPath, 'utf8')));
    const checked = normalizeProject(raw);
    store.load(checked.project, { unsaved: false });
    currentProjectPath = resolved;
    assetDiskMap.clear();
    for (const aid of Object.keys(checked.project.assets)) {
      if (!hasOwn(checked.project.assets, aid)) continue;
      const asset = checked.project.assets[aid]!;
      if (asset.mode === 'embed' && asset.file) {
        const fp = path.resolve(resolved, asset.file);
        if (isPathInsideDir(resolved, fp) && fs.existsSync(fp)) {
          assetDiskMap.set(aid, { filePath: fp, mime: asset.mime });
        }
      } else if (asset.mode === 'path' && asset.path && fs.existsSync(asset.path)) {
        assetDiskMap.set(aid, { filePath: asset.path, mime: asset.mime });
      }
    }
    return { warnings: checked.warnings };
  }

  try {
    if (opts.initialProjectPath) {
      loadProjectFromDisk(opts.initialProjectPath);
    }
  } catch (err) {
    cleanupTempAssetDir();
    throw err;
  }
  recordRevSnapshot(0, store.project);

  function readSettingsDetailed(): { settings: AppSettings; invalid: boolean; error: string } {
    if (!fs.existsSync(settingsPath)) {
      return { settings: defaultAppSettings(), invalid: false, error: '' };
    }
    try {
      const text = fs.readFileSync(settingsPath, 'utf8');
      return { settings: parseAppSettingsJson(text), invalid: false, error: '' };
    } catch (err) {
      const message = err instanceof Error ? err.message : '应用设置文件（settings.json）格式错误';
      return { settings: defaultAppSettings(), invalid: true, error: message };
    }
  }

  function readSettings(): AppSettings {
    return readSettingsDetailed().settings;
  }

  function readRegistryDetailed(): {
    status: 'missing' | 'ok' | 'corrupt';
    data: { schemaVersion: 1; projects: Array<Record<string, unknown>> };
  } {
    if (!fs.existsSync(registryPath)) {
      return { status: 'missing', data: { schemaVersion: 1, projects: [] } };
    }
    try {
      const raw = stripBom(fs.readFileSync(registryPath, 'utf8'));
      const parsed = JSON.parse(raw) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { status: 'corrupt', data: { schemaVersion: 1, projects: [] } };
      }
      const rec = parsed as Record<string, unknown>;
      return {
        status: 'ok',
        data: {
          schemaVersion: 1,
          projects: Array.isArray(rec.projects) ? (rec.projects as Array<Record<string, unknown>>) : [],
        },
      };
    } catch {
      return { status: 'corrupt', data: { schemaVersion: 1, projects: [] } };
    }
  }

  function readRegistry(): { schemaVersion: 1; projects: Array<Record<string, unknown>> } {
    return readRegistryDetailed().data;
  }

  function upsertRegistry(diskPath: string, project: Project): void {
    const regState = readRegistryDetailed();
    if (regState.status === 'corrupt') {
      console.warn('[lan-server] projects.json 格式损坏，已保留原文件未覆盖');
      return;
    }
    const reg = regState.data;
    const normPath = normalizeDiskPathKey(diskPath);
    const folderName = path.basename(diskPath);
    const existingByPath = reg.projects.find(
      (p) => typeof p.diskPath === 'string' && normalizeDiskPathKey(p.diskPath) === normPath
    );
    let id = typeof existingByPath?.id === 'string' && existingByPath.id ? existingByPath.id : '';
    if (!id) {
      const baseId = `prj_${safeFileName(folderName)}`;
      const conflict = reg.projects.some(
        (p) =>
          p.id === baseId &&
          (typeof p.diskPath !== 'string' || normalizeDiskPathKey(p.diskPath) !== normPath)
      );
      id = conflict
        ? `${baseId}_${crypto.createHash('sha256').update(normPath).digest('hex').slice(0, 8)}`
        : baseId;
    }
    const now = new Date().toISOString();
    const entry = {
      id,
      title: project.meta.title || folderName,
      folderName,
      diskPath: path.resolve(diskPath),
      pageCount: project.pages.length,
      nodeCount: Object.keys(project.nodes).length,
      createdAt: project.meta.createdAt || now,
      updatedAt: project.meta.updatedAt || now,
      lastOpenedAt: now,
    };
    const rest = reg.projects.filter(
      (p) =>
        p.id !== id &&
        !(typeof p.diskPath === 'string' && normalizeDiskPathKey(p.diskPath) === normPath)
    );
    atomicWriteFileSync(registryPath, JSON.stringify({ schemaVersion: 1, projects: [entry, ...rest] }, null, 2));
  }

  function readKnowledgeDetailed(): { data: KnowledgeData; invalid: boolean; error: string } {
    if (!fs.existsSync(knowledgeFile)) {
      return { data: createEmptyKnowledgeData(), invalid: false, error: '' };
    }
    try {
      const raw = stripBom(fs.readFileSync(knowledgeFile, 'utf8'));
      const parsed = JSON.parse(raw) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { data: createEmptyKnowledgeData(), invalid: true, error: 'knowledge.json 顶层结构必须是对象，已保留原文件未覆盖' };
      }
      return { data: normalizeKnowledgeData(parsed), invalid: false, error: '' };
    } catch {
      return { data: createEmptyKnowledgeData(), invalid: true, error: 'knowledge.json 格式错误，已保留原文件未覆盖' };
    }
  }

  function readKnowledge(): KnowledgeData {
    return readKnowledgeDetailed().data;
  }

  function saveProjectToDisk(targetDir: string): void {
    fs.mkdirSync(targetDir, { recursive: true });
    const proj = store.project;
    // 把暂存在临时目录或更新后的素材归档/覆盖到目标项目 assets/
    for (const aid of Object.keys(proj.assets)) {
      if (!hasOwn(proj.assets, aid)) continue;
      const asset = proj.assets[aid]!;
      if (asset.mode !== 'embed' || !asset.file) continue;
      const dst = path.resolve(targetDir, asset.file);
      if (!isPathInsideDir(targetDir, dst)) continue;
      const mapped = assetDiskMap.get(aid);
      if (mapped && fs.existsSync(mapped.filePath)) {
        if (normalizeDiskPathKey(mapped.filePath) !== normalizeDiskPathKey(dst)) {
          fs.mkdirSync(path.dirname(dst), { recursive: true });
          fs.copyFileSync(mapped.filePath, dst);
        }
        assetDiskMap.set(aid, { filePath: dst, mime: asset.mime });
        continue;
      }
      if (fs.existsSync(dst)) {
        assetDiskMap.set(aid, { filePath: dst, mime: asset.mime });
      }
    }
    atomicWriteFileSync(path.join(targetDir, PROJECT_FILE_NAME), store.serialize());
    store.markSaved('file', undefined, store.rev);
    currentProjectPath = targetDir;
    upsertRegistry(targetDir, proj);
  }

  function scheduleAutoSave(): void {
    if (!currentProjectPath) return;
    if (!readSettings().preferences.autoSave) return;
    if (saveTimer !== null) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      if (currentProjectPath) {
        try {
          saveProjectToDisk(currentProjectPath);
        } catch (err) {
          console.error('[lan-server] 自动保存失败:', err);
          wsHub.broadcast(
            JSON.stringify({
              type: 'save-error',
              error: err instanceof Error ? err.message : String(err),
            })
          );
        }
      }
    }, 1000);
  }

  function safeTokenEqual(a: string, b: string): boolean {
    const ba = Buffer.from(a, 'utf8');
    const bb = Buffer.from(b, 'utf8');
    if (ba.length !== bb.length) return false;
    return crypto.timingSafeEqual(ba, bb);
  }

  const authFailures = new Map<string, { count: number; lockUntil: number }>();

  function hasExplicitToken(req: http.IncomingMessage, urlObj: URL): boolean {
    const queryToken = urlObj.searchParams.get('token');
    if (queryToken && safeTokenEqual(queryToken, token)) return true;
    const auth = req.headers.authorization;
    if (auth && auth.startsWith('Bearer ') && safeTokenEqual(auth.slice(7), token)) return true;
    const cookies = parseCookies(req.headers.cookie);
    if (typeof cookies[COOKIE_NAME] === 'string' && safeTokenEqual(cookies[COOKIE_NAME]!, token)) {
      return true;
    }
    return false;
  }

  function isAuthorized(req: http.IncomingMessage, urlObj: URL): boolean {
    if (!strictLocalToken && isLoopbackAddress(req.socket.remoteAddress)) {
      return true;
    }
    return hasExplicitToken(req, urlObj);
  }

  const wsHub = createWsHub({
    onConnect(client) {
      client.sendText(
        JSON.stringify({
          type: 'welcome',
          peerId: client.id,
          rev: serverRev,
          peerCount: wsHub.size,
          projectPath: currentProjectPath,
          project: store.project,
        })
      );
      wsHub.broadcast(
        JSON.stringify({ type: 'peers', peerCount: wsHub.size }),
        client.id
      );
    },
    onMessage(client, rawText) {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        return;
      }
      if (msg.type === 'patch') {
        const baseRev = typeof msg.baseRev === 'number' ? msg.baseRev : -1;
        const patches = Array.isArray(msg.patches) ? (msg.patches as Patch[]) : [];
        if (baseRev !== serverRev) {
          client.sendText(
            JSON.stringify({
              type: 'sync-required',
              rev: serverRev,
              project: store.project,
            })
          );
          return;
        }
        try {
          const nextContent = applyPatches(store.content, patches);
          const assembled = normalizeProject({
            ...store.project,
            meta: nextContent.meta,
            assets: nextContent.assets,
            pages: nextContent.pages,
            nodes: nextContent.nodes,
            globalUnfiled: nextContent.globalUnfiled ?? [],
            globalUnfiledPos: nextContent.globalUnfiledPos ?? {},
            globalUnfiledComments: nextContent.globalUnfiledComments ?? [],
          }).project;
          store.load(assembled, { unsaved: true });
          serverRev++;
          recordRevSnapshot(serverRev, store.project);
          scheduleAutoSave();
          client.sendText(JSON.stringify({ type: 'ack', rev: serverRev, clientSeq: msg.clientSeq }));
          wsHub.broadcast(
            JSON.stringify({
              type: 'patch',
              rev: serverRev,
              patches,
              fromPeer: client.id,
            }),
            client.id
          );
        } catch {
          client.sendText(
            JSON.stringify({
              type: 'sync-required',
              rev: serverRev,
              project: store.project,
            })
          );
        }
      } else if (msg.type === 'replace') {
        try {
          const incoming = normalizeProject(msg.project).project;
          const baseRev = msg.baseRev;
          if (
            typeof baseRev !== 'number' ||
            !Number.isInteger(baseRev) ||
            baseRev < 0 ||
            baseRev > serverRev
          ) {
            client.sendText(
              JSON.stringify({
                type: 'sync-required',
                rev: serverRev,
                project: store.project,
                reason: 'invalid-base-rev',
              })
            );
            return;
          }
          const didMerge = baseRev < serverRev;
          let nextProject: Project;
          if (didMerge) {
            const baseSnap = revSnapshots.get(baseRev);
            if (!baseSnap) {
              client.sendText(
                JSON.stringify({
                  type: 'sync-required',
                  rev: serverRev,
                  project: store.project,
                  reason: 'stale-base-rev',
                })
              );
              return;
            }
            const merged = mergeProjects(baseSnap, store.project, incoming, {});
            if (merged.conflicts.length > 0) {
              client.sendText(
                JSON.stringify({
                  type: 'sync-required',
                  rev: serverRev,
                  project: store.project,
                  reason: 'merge-conflict',
                  conflictCount: merged.conflicts.length,
                })
              );
              return;
            }
            nextProject = merged.project;
          } else {
            nextProject = incoming;
          }
          store.load(nextProject, { unsaved: true });
          serverRev++;
          recordRevSnapshot(serverRev, store.project);
          scheduleAutoSave();
          client.sendText(JSON.stringify({ type: 'ack', rev: serverRev, clientSeq: msg.clientSeq }));
          const broadcastPayload = JSON.stringify({
            type: 'project-updated',
            rev: serverRev,
            projectPath: currentProjectPath,
            project: store.project,
          });
          if (didMerge) {
            wsHub.broadcast(broadcastPayload);
          } else {
            wsHub.broadcast(broadcastPayload, client.id);
          }
        } catch {
          /* 忽略非法替换 */
        }
      }
    },
    onClose() {
      wsHub.broadcast(JSON.stringify({ type: 'peers', peerCount: wsHub.size }));
    },
  });

  let actualPort = 0;

  function buildUrls(): { localUrl: string; urls: string[] } {
    const cfgHost = host.trim();
    const lowerHost = cfgHost.toLowerCase();
    const isLoopbackBind = lowerHost === '127.0.0.1' || lowerHost === 'localhost' || lowerHost === '::1';
    const isWildcardBind = !cfgHost || lowerHost === '0.0.0.0' || lowerHost === '::';
    const displayLocalHost = isLoopbackBind || isWildcardBind ? '127.0.0.1' : cfgHost;
    const formattedLocal = displayLocalHost.includes(':') && !displayLocalHost.startsWith('[')
      ? `[${displayLocalHost}]`
      : displayLocalHost;
    const localUrl = strictLocalToken
      ? `http://${formattedLocal}:${actualPort}/?token=${token}`
      : `http://${formattedLocal}:${actualPort}/`;

    let urls: string[];
    if (isLoopbackBind) {
      urls = [`http://${formattedLocal}:${actualPort}/?token=${token}`];
    } else if (!isWildcardBind) {
      urls = [`http://${formattedLocal}:${actualPort}/?token=${token}`];
    } else {
      const lanIps = collectLanIpv4s();
      urls = lanIps.map((ip) => `http://${ip}:${actualPort}/?token=${token}`);
      if (urls.length === 0) urls.push(`http://127.0.0.1:${actualPort}/?token=${token}`);
    }
    return { localUrl, urls };
  }

  function isAllowedHostHeader(rawHost: string | undefined): boolean {
    if (!rawHost) return true;
    const parsed = parseHostHeader(rawHost);
    if (!parsed) return false;
    if (parsed.port !== null && actualPort > 0 && parsed.port !== String(actualPort)) {
      return false;
    }
    const h = parsed.hostname;
    if (h === '127.0.0.1' || h === 'localhost' || h === '::1' || h === '[::1]') {
      return true;
    }
    const cfgHost = host.trim().toLowerCase();
    if (cfgHost && cfgHost !== '0.0.0.0' && cfgHost !== '::' && (h === cfgHost || h === `[${cfgHost}]`)) {
      return true;
    }
    return collectLanIpv4s().some((ip) => ip.toLowerCase() === h);
  }

  function isAllowedOriginHeader(rawOrigin: string | undefined): boolean {
    if (!rawOrigin) return true;
    try {
      const u = new URL(rawOrigin);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
      return isAllowedHostHeader(u.host);
    } catch {
      return false;
    }
  }

  const server = http.createServer(async (req, res) => {
    try {
      if (!isAllowedHostHeader(req.headers.host)) {
        sendJson(res, 403, { error: '非法的 Host 请求头' });
        return;
      }

      const rawUrl = req.url ?? '/';
      let urlObj: URL;
      let pathname: string;
      try {
        urlObj = new URL(rawUrl, `http://127.0.0.1:${actualPort || 3210}`);
        pathname = decodeURIComponent(urlObj.pathname);
      } catch {
        sendJson(res, 400, { error: '非法的请求路径编码' });
        return;
      }

      // 静态页面入口（/?token= 校验通过或本机回环自动种 Cookie）
      if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
        const qToken = urlObj.searchParams.get('token');
        const autoLocal = !strictLocalToken && isLoopbackAddress(req.socket.remoteAddress);
        if ((qToken && qToken === token) || autoLocal) {
          res.setHeader('set-cookie', `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/`);
        }
        const htmlPath = path.join(distDir, 'index.html');
        if (!fs.existsSync(htmlPath)) {
          res.writeHead(500);
          res.end('dist/index.html missing; run npm run build first.');
          return;
        }
        const rawHtml = fs.readFileSync(htmlPath, 'utf8');
        const injected = rawHtml.includes('name="tl-lan-server"')
          ? rawHtml
          : rawHtml.replace(
              '</head>',
              '  <meta name="tl-lan-server" content="1">\n  <link rel="manifest" href="/manifest.webmanifest">\n  <link rel="apple-touch-icon" sizes="180x180" href="/icons/icon-180.png">\n</head>'
            );
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
        res.end(injected);
        return;
      }

      // 局域网 API 统一校验 Origin 防跨站请求
      if (pathname.startsWith('/api/') && !isAllowedOriginHeader(req.headers.origin)) {
        sendJson(res, 403, { error: '拒绝跨站 Origin 请求' });
        return;
      }

      // 局域网手输口令登录端点（无需预持 Cookie）
      if (pathname === '/api/auth' && req.method === 'POST') {
        const clientIp = req.socket.remoteAddress || 'unknown';
        const failRec = authFailures.get(clientIp);
        if (failRec && failRec.lockUntil > Date.now()) {
          sendJson(res, 429, { error: '尝试次数过多，请稍后再试' });
          return;
        }
        if (!hasValidJsonContentType(req)) {
          sendJson(res, 415, { error: '请使用 application/json 请求类型' });
          return;
        }
        try {
          const body = await readJsonBody<{ token?: string }>(req, AUTH_JSON_MAX_BYTES);
          const provided = typeof body.token === 'string' ? body.token.trim() : '';
          if (!provided || !safeTokenEqual(provided, token)) {
            const nextCount = (failRec?.count ?? 0) + 1;
            const lockMs = nextCount >= 5 ? Math.min(60_000, 2_000 * 2 ** (nextCount - 5)) : 0;
            authFailures.set(clientIp, { count: nextCount, lockUntil: Date.now() + lockMs });
            sendJson(res, 401, { error: '协作口令不正确，请检查电脑终端或协作弹窗中的口令' });
            return;
          }
          authFailures.delete(clientIp);
          res.setHeader('set-cookie', `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/`);
          sendJson(res, 200, { ok: true });
        } catch (err) {
          if (err instanceof PayloadTooLargeError) {
            sendJson(res, 413, { error: err.message });
          } else {
            sendJson(res, 400, { error: '请求格式错误' });
          }
        }
        return;
      }

      // 静态资源（app.js, app.css, print.css, manifest.webmanifest）
      if (req.method === 'GET' && !pathname.startsWith('/api/')) {
        const rel = pathname.replace(/^\/+/, '');
        const candidate = path.resolve(distDir, rel);
        if (isPathInsideDir(distDir, candidate) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          const extName = path.extname(candidate).toLowerCase();
          serveFileWithRange(req, res, candidate, MIME_MAP[extName] ?? 'application/octet-stream');
          return;
        }
        res.writeHead(404);
        res.end('Not Found');
        return;
      }

      // 所有 /api/* 强制 Token 鉴权
      if (!isAuthorized(req, urlObj)) {
        sendJson(res, 401, { error: '未授权访问，请使用带安全口令的二维码或链接打开' });
        return;
      }

      if (pathname === '/api/session' && req.method === 'GET') {
        const explicit = hasExplicitToken(req, urlObj);
        const { localUrl, urls } = buildUrls();
        sendJson(res, 200, {
          rev: serverRev,
          peerCount: wsHub.size,
          projectPath: currentProjectPath,
          project: store.project,
          settings: readSettings(),
          localUrl,
          urls: explicit ? urls : [],
          token: explicit ? token : '',
        });
        return;
      }

      if (pathname === '/api/settings') {
        if (req.method === 'GET') {
          const detail = readSettingsDetailed();
          if (detail.invalid) {
            sendJson(res, 409, { code: 'INVALID_SETTINGS', error: detail.error });
            return;
          }
          sendJson(res, 200, detail.settings);
          return;
        }
        if (req.method === 'PUT') {
          if (!hasValidJsonContentType(req)) {
            sendJson(res, 415, { error: '请使用 application/json 请求类型' });
            return;
          }
          const detail = readSettingsDetailed();
          if (detail.invalid) {
            sendJson(res, 409, {
              code: 'INVALID_SETTINGS',
              error: 'settings.json 格式错误，已保留原文件未覆盖',
            });
            return;
          }
          const body = await readJsonBody(req, SETTINGS_JSON_MAX_BYTES);
          const norm = normalizeAppSettings(body);
          atomicWriteFileSync(settingsPath, JSON.stringify(norm, null, 2));
          wsHub.broadcast(JSON.stringify({ type: 'settings-updated' }));
          sendJson(res, 200, norm);
          return;
        }
      }

      if (pathname === '/api/fonts' && req.method === 'POST') {
        const rawFile = urlObj.searchParams.get('file') || '';
        const fileName = path.basename(rawFile);
        if (!SAFE_FONT_FILE_RE.test(fileName)) {
          sendJson(res, 400, { error: '非法的字体文件名或格式' });
          return;
        }
        const data = await readBinaryBody(req, FONT_BINARY_MAX_BYTES);
        const dst = path.join(fontsDir, fileName);
        atomicWriteFileSync(dst, data);
        wsHub.broadcast(JSON.stringify({ type: 'settings-updated' }));
        sendJson(res, 200, { ok: true, file: fileName, size: data.length });
        return;
      }

      const fontMatch = /^\/api\/fonts\/([^/]+)$/.exec(pathname);
      if (fontMatch) {
        const fileName = path.basename(fontMatch[1]!);
        if (!SAFE_FONT_FILE_RE.test(fileName)) {
          sendJson(res, 400, { error: '非法的字体文件名' });
          return;
        }
        const fp = path.resolve(fontsDir, fileName);
        if (!isPathInsideDir(fontsDir, fp)) {
          sendJson(res, 400, { error: '非法路径' });
          return;
        }
        if (req.method === 'GET') {
          let stat: fs.Stats;
          try {
            stat = fs.statSync(fp);
            if (!stat.isFile()) throw new Error('not file');
          } catch {
            res.writeHead(404);
            res.end('Not Found');
            return;
          }
          const etag = `W/"${stat.size.toString(16)}-${Math.trunc(stat.mtimeMs).toString(16)}"`;
          if (req.headers['if-none-match'] === etag) {
            res.writeHead(304, {
              etag,
              'cache-control': 'private, max-age=86400, must-revalidate',
            });
            res.end();
            return;
          }
          res.setHeader('etag', etag);
          res.setHeader('cache-control', 'private, max-age=86400, must-revalidate');
          const ext = path.extname(fileName).toLowerCase();
          serveFileWithRange(req, res, fp, MIME_MAP[ext] ?? 'application/octet-stream');
          return;
        }
        if (req.method === 'DELETE') {
          if (fs.existsSync(fp)) fs.unlinkSync(fp);
          wsHub.broadcast(JSON.stringify({ type: 'settings-updated' }));
          sendJson(res, 200, { ok: true });
          return;
        }
      }

      if (pathname === '/api/projects' && req.method === 'GET') {
        sendJson(res, 200, readRegistry());
        return;
      }

      if (pathname === '/api/projects/browse-dirs' && req.method === 'GET') {
        const requested = urlObj.searchParams.get('dir') || rootDir;
        const target = path.resolve(requested);
        if (!fs.existsSync(target) || !fs.statSync(target).isDirectory()) {
          sendJson(res, 400, { error: '目录不存在' });
          return;
        }
        const entries = fs.readdirSync(target, { withFileTypes: true });
        const dirs = entries
          .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
          .map((e) => {
            const full = path.join(target, e.name);
            return {
              name: e.name,
              path: full,
              hasTimeline: fs.existsSync(path.join(full, PROJECT_FILE_NAME)),
            };
          });
        sendJson(res, 200, {
          dir: target,
          parent: path.dirname(target),
          hasTimeline: fs.existsSync(path.join(target, PROJECT_FILE_NAME)),
          dirs,
        });
        return;
      }

      if (pathname === '/api/projects/new' && req.method === 'POST') {
        const rawCt = req.headers['content-type'];
        const rawLen = req.headers['content-length'];
        const isEmptyBody = rawLen === undefined || rawLen === '0';
        if (rawCt !== undefined ? !hasValidJsonContentType(req) : !isEmptyBody) {
          sendJson(res, 415, { error: '请使用 application/json 请求类型' });
          return;
        }
        const excludePeerId =
          typeof req.headers['x-tl-peer-id'] === 'string' && req.headers['x-tl-peer-id'].trim()
            ? req.headers['x-tl-peer-id'].trim()
            : undefined;
        store.reset();
        currentProjectPath = null;
        assetDiskMap.clear();
        serverRev++;
        recordRevSnapshot(serverRev, store.project);
        wsHub.broadcast(
          JSON.stringify({ type: 'project-switched', rev: serverRev, projectPath: null, project: store.project }),
          excludePeerId
        );
        sendJson(res, 200, { rev: serverRev, projectPath: null, project: store.project });
        return;
      }

      if (pathname === '/api/projects/replace' && req.method === 'POST') {
        if (!hasValidJsonContentType(req)) {
          sendJson(res, 415, { error: '请使用 application/json 请求类型' });
          return;
        }
        const body = await readJsonBody<{ project?: unknown }>(req, DEFAULT_JSON_MAX_BYTES);
        const checked = normalizeProject(body.project);
        const excludePeerId =
          typeof req.headers['x-tl-peer-id'] === 'string' && req.headers['x-tl-peer-id'].trim()
            ? req.headers['x-tl-peer-id'].trim()
            : undefined;
        store.load(checked.project, { unsaved: true });
        currentProjectPath = null;
        serverRev++;
        recordRevSnapshot(serverRev, store.project);
        wsHub.broadcast(
          JSON.stringify({ type: 'project-switched', rev: serverRev, projectPath: null, project: store.project }),
          excludePeerId
        );
        sendJson(res, 200, {
          rev: serverRev,
          projectPath: null,
          project: store.project,
          warnings: checked.warnings,
        });
        return;
      }

      if (pathname === '/api/projects/open' && req.method === 'POST') {
        if (!hasValidJsonContentType(req)) {
          sendJson(res, 415, { error: '请使用 application/json 请求类型' });
          return;
        }
        const body = await readJsonBody<{ diskPath?: string }>(req, SETTINGS_JSON_MAX_BYTES);
        const dirPath = body.diskPath ? path.resolve(body.diskPath) : '';
        const jsonPath = path.join(dirPath, PROJECT_FILE_NAME);
        if (!dirPath || !fs.existsSync(jsonPath)) {
          sendJson(res, 400, { error: `所选目录中不存在 ${PROJECT_FILE_NAME}` });
          return;
        }
        const excludePeerId =
          typeof req.headers['x-tl-peer-id'] === 'string' && req.headers['x-tl-peer-id'].trim()
            ? req.headers['x-tl-peer-id'].trim()
            : undefined;
        const { warnings } = loadProjectFromDisk(dirPath);
        upsertRegistry(dirPath, store.project);
        serverRev++;
        recordRevSnapshot(serverRev, store.project);
        wsHub.broadcast(
          JSON.stringify({ type: 'project-switched', rev: serverRev, projectPath: dirPath, project: store.project }),
          excludePeerId
        );
        sendJson(res, 200, { rev: serverRev, projectPath: dirPath, project: store.project, warnings });
        return;
      }

      if (pathname === '/api/projects/save' && req.method === 'POST') {
        if (!hasValidJsonContentType(req)) {
          sendJson(res, 415, { error: '请使用 application/json 请求类型' });
          return;
        }
        const body = await readJsonBody<{ diskPath?: string; parentDir?: string; folderName?: string }>(
          req,
          SETTINGS_JSON_MAX_BYTES
        );
        let target: string | null = null;
        if (body.parentDir && body.folderName) {
          const folder = safeFileName(body.folderName) || '未命名项目';
          target = path.join(path.resolve(body.parentDir), folder);
        } else if (body.diskPath) {
          target = path.resolve(body.diskPath);
        } else {
          target = currentProjectPath;
        }
        if (!target) {
          sendJson(res, 400, { error: '尚未指定项目保存文件夹路径' });
          return;
        }
        const excludePeerId =
          typeof req.headers['x-tl-peer-id'] === 'string' && req.headers['x-tl-peer-id'].trim()
            ? req.headers['x-tl-peer-id'].trim()
            : undefined;
        saveProjectToDisk(target);
        serverRev++;
        recordRevSnapshot(serverRev, store.project);
        wsHub.broadcast(
          JSON.stringify({ type: 'project-saved', rev: serverRev, projectPath: currentProjectPath }),
          excludePeerId
        );
        sendJson(res, 200, { ok: true, projectPath: currentProjectPath, rev: serverRev });
        return;
      }

      if (pathname === '/api/assets' && req.method === 'POST') {
        const assetId = urlObj.searchParams.get('id') || `as_${Date.now().toString(36)}`;
        const name = urlObj.searchParams.get('name') || `${assetId}.bin`;
        const mime = urlObj.searchParams.get('mime') || guessMime(name);
        const scope = urlObj.searchParams.get('scope') === 'knowledge' ? 'knowledge' : 'project';
        const data = await readBinaryBody(req, DEFAULT_BINARY_MAX_BYTES);
        const safeName = `${assetId.replace(/[^a-zA-Z0-9_-]/g, '_')}${path.extname(name) || '.bin'}`;
        const baseDir = scope === 'knowledge' ? path.join(knowledgeDir, 'assets') : tempAssetDir;
        fs.mkdirSync(baseDir, { recursive: true });
        const dst = path.join(baseDir, safeName);
        atomicWriteFileSync(dst, data);
        if (scope === 'project') {
          assetDiskMap.set(assetId, { filePath: dst, mime });
        }
        sendJson(res, 200, {
          ok: true,
          id: assetId,
          file: `assets/${safeName}`,
          url: `/api/assets/${scope}/${encodeURIComponent(assetId)}`,
          size: data.length,
        });
        return;
      }

      const assetMatch = /^\/api\/assets\/(project|knowledge)\/([^/]+)$/.exec(pathname);
      if (assetMatch && req.method === 'GET') {
        const scope = assetMatch[1]!;
        const assetId = assetMatch[2]!;
        if (scope === 'project') {
          const hit = assetDiskMap.get(assetId);
          if (hit && fs.existsSync(hit.filePath)) {
            serveFileWithRange(req, res, hit.filePath, hit.mime || guessMime(hit.filePath));
            return;
          }
          const meta = hasOwn(store.project.assets, assetId) ? store.project.assets[assetId] : undefined;
          if (meta?.mode === 'embed' && meta.file && currentProjectPath) {
            const fp = path.resolve(currentProjectPath, meta.file);
            if (isPathInsideDir(currentProjectPath, fp) && fs.existsSync(fp)) {
              serveFileWithRange(req, res, fp, meta.mime || guessMime(fp));
              return;
            }
          }
          // 安全红线（新-H1）：不再允许依据客户端同步 JSON 中的 mode:'path' 绝对路径直接读取宿主机任意文件
        } else {
          const kData = readKnowledge();
          const meta = hasOwn(kData.assets, assetId) ? kData.assets[assetId] : undefined;
          if (meta?.file) {
            const fp = path.resolve(knowledgeDir, meta.file);
            if (isPathInsideDir(knowledgeDir, fp) && fs.existsSync(fp)) {
              serveFileWithRange(req, res, fp, meta.mime || guessMime(fp));
              return;
            }
          }
        }
        res.writeHead(404);
        res.end('Asset Not Found');
        return;
      }

      if (pathname === '/api/knowledge') {
        if (req.method === 'GET') {
          const detail = readKnowledgeDetailed();
          if (detail.invalid) {
            sendJson(res, 409, { code: 'INVALID_KNOWLEDGE', error: detail.error });
            return;
          }
          sendJson(res, 200, detail.data);
          return;
        }
        if (req.method === 'PUT') {
          if (!hasValidJsonContentType(req)) {
            sendJson(res, 415, { error: '请使用 application/json 请求类型' });
            return;
          }
          const detail = readKnowledgeDetailed();
          if (detail.invalid) {
            sendJson(res, 409, { code: 'INVALID_KNOWLEDGE', error: detail.error });
            return;
          }
          const body = await readJsonBody(req, DEFAULT_JSON_MAX_BYTES);
          const norm = normalizeKnowledgeData(body);
          if (
            fs.existsSync(knowledgeFile) &&
            detail.data.updatedAt &&
            norm.updatedAt &&
            norm.updatedAt < detail.data.updatedAt
          ) {
            sendJson(res, 409, {
              code: 'STALE_KNOWLEDGE',
              error: '知识库存在更新版本，已拒绝旧快照覆盖',
            });
            return;
          }
          const excludePeerId =
            typeof req.headers['x-tl-peer-id'] === 'string' && req.headers['x-tl-peer-id'].trim()
              ? req.headers['x-tl-peer-id'].trim()
              : undefined;
          atomicWriteFileSync(knowledgeFile, JSON.stringify(norm, null, 2));
          wsHub.broadcast(
            JSON.stringify({ type: 'knowledge-updated', updatedAt: norm.updatedAt }),
            excludePeerId
          );
          sendJson(res, 200, norm);
          return;
        }
      }

      if (pathname === '/api/drafts' && req.method === 'GET') {
        if (!fs.existsSync(draftsDir)) {
          sendJson(res, 200, { drafts: [] });
          return;
        }
        const drafts: Array<Record<string, unknown>> = [];
        for (const entry of fs.readdirSync(draftsDir, { withFileTypes: true })) {
          if (!entry.isDirectory() || entry.name.startsWith('_')) continue;
          const metaFile = path.join(draftsDir, entry.name, 'draft-meta.json');
          if (!fs.existsSync(metaFile)) continue;
          try {
            drafts.push(JSON.parse(stripBom(fs.readFileSync(metaFile, 'utf8'))) as Record<string, unknown>);
          } catch {
            /* 忽略损坏草稿元数据 */
          }
        }
        sendJson(res, 200, { drafts });
        return;
      }

      sendJson(res, 404, { error: '接口不存在' });
    } catch (err) {
      if (err instanceof PayloadTooLargeError) {
        sendJson(res, 413, { error: err.message });
      } else {
        sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
      }
    }
  });

  server.on('upgrade', (req, socket) => {
    try {
      if (!isAllowedHostHeader(req.headers.host) || !isAllowedOriginHeader(req.headers.origin)) {
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }
      const urlObj = new URL(req.url ?? '/', `http://127.0.0.1:${actualPort || 3210}`);
      const pathname = decodeURIComponent(urlObj.pathname);
      if (pathname !== '/ws' || !isAuthorized(req, urlObj)) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }
      wsHub.handleUpgrade(req, socket);
    } catch {
      socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
      socket.destroy();
    }
  });

  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(opts.port ?? 3210, host, () => {
        const addr = server.address();
        if (addr && typeof addr !== 'string') actualPort = addr.port;
        resolve();
      });
    });
  } catch (err) {
    cleanupTempAssetDir();
    throw err;
  }

  const info = buildUrls();
  return {
    get port(): number {
      return actualPort;
    },
    token,
    urls: info.urls,
    localUrl: info.localUrl,
    get peerCount(): number {
      return wsHub.size;
    },
    get currentRev(): number {
      return serverRev;
    },
    get currentProjectPath(): string | null {
      return currentProjectPath;
    },
    getProjectSnapshot: () => store.project,
    async close(): Promise<void> {
      if (saveTimer !== null) {
        clearTimeout(saveTimer);
        saveTimer = null;
        if (currentProjectPath) {
          try {
            saveProjectToDisk(currentProjectPath);
          } catch (err) {
            console.error('[lan-server] 关闭前自动保存失败:', err);
          }
        }
      }
      wsHub.closeAll();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      cleanupTempAssetDir();
    },
  };
}
