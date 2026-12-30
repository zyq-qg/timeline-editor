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

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    out[k] = decodeURIComponent(v);
  }
  return out;
}

function atomicWriteFileSync(filePath: string, data: string | Uint8Array): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, filePath);
}

function readJsonBody<T = Record<string, unknown>>(req: http.IncomingMessage): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve((text ? JSON.parse(text) : {}) as T);
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function readBinaryBody(req: http.IncomingMessage): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(text);
}

function serveFileWithRange(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  filePath: string,
  mime: string
): void {
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    res.writeHead(404);
    res.end('Not Found');
    return;
  }
  const stat = fs.statSync(filePath);
  const total = stat.size;
  const range = req.headers.range;
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (m) {
      const start = m[1] ? Number.parseInt(m[1], 10) : 0;
      const end = m[2] ? Math.min(total - 1, Number.parseInt(m[2], 10)) : total - 1;
      if (Number.isFinite(start) && Number.isFinite(end) && start >= 0 && start <= end && start < total) {
        res.writeHead(206, {
          'content-type': mime,
          'accept-ranges': 'bytes',
          'content-range': `bytes ${start}-${end}/${total}`,
          'content-length': String(end - start + 1),
        });
        fs.createReadStream(filePath, { start, end }).pipe(res);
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
  });
  fs.createReadStream(filePath).pipe(res);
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
    const raw = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    const checked = normalizeProject(raw);
    store.load(checked.project, { unsaved: false });
    currentProjectPath = resolved;
    assetDiskMap.clear();
    for (const aid of Object.keys(checked.project.assets)) {
      const asset = checked.project.assets[aid]!;
      if (asset.mode === 'embed' && asset.file) {
        const fp = path.resolve(resolved, asset.file);
        if (fp.startsWith(resolved + path.sep) && fs.existsSync(fp)) {
          assetDiskMap.set(aid, { filePath: fp, mime: asset.mime });
        }
      } else if (asset.mode === 'path' && asset.path && fs.existsSync(asset.path)) {
        assetDiskMap.set(aid, { filePath: asset.path, mime: asset.mime });
      }
    }
    return { warnings: checked.warnings };
  }

  if (opts.initialProjectPath) {
    loadProjectFromDisk(opts.initialProjectPath);
  }
  recordRevSnapshot(0, store.project);

  function readSettings(): AppSettings {
    if (!fs.existsSync(settingsPath)) return defaultAppSettings();
    try {
      return normalizeAppSettings(JSON.parse(fs.readFileSync(settingsPath, 'utf8')));
    } catch {
      return defaultAppSettings();
    }
  }

  function readRegistry(): { schemaVersion: 1; projects: Array<Record<string, unknown>> } {
    if (!fs.existsSync(registryPath)) return { schemaVersion: 1, projects: [] };
    try {
      const parsed = JSON.parse(fs.readFileSync(registryPath, 'utf8')) as Record<string, unknown>;
      return {
        schemaVersion: 1,
        projects: Array.isArray(parsed.projects) ? (parsed.projects as Array<Record<string, unknown>>) : [],
      };
    } catch {
      return { schemaVersion: 1, projects: [] };
    }
  }

  function upsertRegistry(diskPath: string, project: Project): void {
    const reg = readRegistry();
    const folderName = path.basename(diskPath);
    const id = `prj_${safeFileName(folderName)}`;
    const now = new Date().toISOString();
    const entry = {
      id,
      title: project.meta.title || folderName,
      folderName,
      diskPath,
      pageCount: project.pages.length,
      nodeCount: Object.keys(project.nodes).length,
      createdAt: project.meta.createdAt || now,
      updatedAt: project.meta.updatedAt || now,
      lastOpenedAt: now,
    };
    const rest = reg.projects.filter((p) => p.id !== id && p.diskPath !== diskPath);
    atomicWriteFileSync(registryPath, JSON.stringify({ schemaVersion: 1, projects: [entry, ...rest] }, null, 2));
  }

  function readKnowledge(): KnowledgeData {
    if (!fs.existsSync(knowledgeFile)) return createEmptyKnowledgeData();
    try {
      return normalizeKnowledgeData(JSON.parse(fs.readFileSync(knowledgeFile, 'utf8')));
    } catch {
      return createEmptyKnowledgeData();
    }
  }

  function saveProjectToDisk(targetDir: string): void {
    fs.mkdirSync(targetDir, { recursive: true });
    const proj = store.project;
    // 把暂存在临时目录的素材归档到目标项目 assets/
    for (const aid of Object.keys(proj.assets)) {
      if (!hasOwn(proj.assets, aid)) continue;
      const asset = proj.assets[aid]!;
      if (asset.mode !== 'embed' || !asset.file) continue;
      const dst = path.resolve(targetDir, asset.file);
      if (!dst.startsWith(targetDir + path.sep)) continue;
      if (fs.existsSync(dst)) {
        assetDiskMap.set(aid, { filePath: dst, mime: asset.mime });
        continue;
      }
      const mapped = assetDiskMap.get(aid);
      if (mapped && fs.existsSync(mapped.filePath)) {
        fs.mkdirSync(path.dirname(dst), { recursive: true });
        fs.copyFileSync(mapped.filePath, dst);
        assetDiskMap.set(aid, { filePath: dst, mime: asset.mime });
      }
    }
    atomicWriteFileSync(path.join(targetDir, PROJECT_FILE_NAME), store.serialize());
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
        } catch {
          /* 忽略后台落盘瞬态错误 */
        }
      }
    }, 1000);
  }

  function isAuthorized(req: http.IncomingMessage, urlObj: URL): boolean {
    if (!strictLocalToken && isLoopbackAddress(req.socket.remoteAddress)) {
      return true;
    }
    const queryToken = urlObj.searchParams.get('token');
    if (queryToken && queryToken === token) return true;
    const auth = req.headers.authorization;
    if (auth && auth === `Bearer ${token}`) return true;
    const cookies = parseCookies(req.headers.cookie);
    if (cookies[COOKIE_NAME] === token) return true;
    return false;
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
          const baseRev = typeof msg.baseRev === 'number' ? msg.baseRev : serverRev;
          const didMerge = baseRev < serverRev;
          const nextProject = didMerge
            ? mergeProjects(revSnapshots.get(baseRev) ?? null, store.project, incoming, {}).project
            : incoming;
          store.load(nextProject, { unsaved: true });
          serverRev++;
          recordRevSnapshot(serverRev, store.project);
          scheduleAutoSave();
          client.sendText(JSON.stringify({ type: 'ack', rev: serverRev, clientSeq: msg.clientSeq }));
          const broadcastPayload = JSON.stringify({
            type: 'project-switched',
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
    const localUrl = strictLocalToken
      ? `http://127.0.0.1:${actualPort}/?token=${token}`
      : `http://127.0.0.1:${actualPort}/`;
    const lanIps = collectLanIpv4s();
    const urls = lanIps.map((ip) => `http://${ip}:${actualPort}/?token=${token}`);
    if (urls.length === 0) urls.push(`http://127.0.0.1:${actualPort}/?token=${token}`);
    return { localUrl, urls };
  }

  const server = http.createServer(async (req, res) => {
    const rawUrl = req.url ?? '/';
    const urlObj = new URL(rawUrl, `http://127.0.0.1:${actualPort || 3210}`);
    const pathname = decodeURIComponent(urlObj.pathname);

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

    // 局域网手输口令登录端点（无需预持 Cookie）
    if (pathname === '/api/auth' && req.method === 'POST') {
      try {
        const body = await readJsonBody<{ token?: string }>(req);
        const provided = typeof body.token === 'string' ? body.token.trim() : '';
        if (!provided || provided !== token) {
          sendJson(res, 401, { error: '协作口令不正确，请检查电脑终端或协作弹窗中的口令' });
          return;
        }
        res.setHeader('set-cookie', `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/`);
        sendJson(res, 200, { ok: true });
      } catch {
        sendJson(res, 400, { error: '请求格式错误' });
      }
      return;
    }

    // 静态资源（app.js, app.css, print.css, manifest.webmanifest）
    if (req.method === 'GET' && !pathname.startsWith('/api/')) {
      const rel = pathname.replace(/^\/+/, '');
      const candidate = path.resolve(distDir, rel);
      if (candidate.startsWith(distDir + path.sep) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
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

    try {
      if (pathname === '/api/session' && req.method === 'GET') {
        const { localUrl, urls } = buildUrls();
        sendJson(res, 200, {
          rev: serverRev,
          peerCount: wsHub.size,
          projectPath: currentProjectPath,
          project: store.project,
          settings: readSettings(),
          localUrl,
          urls,
          token,
        });
        return;
      }

      if (pathname === '/api/settings') {
        if (req.method === 'GET') {
          sendJson(res, 200, readSettings());
          return;
        }
        if (req.method === 'PUT') {
          const body = await readJsonBody(req);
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
        const data = await readBinaryBody(req);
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
        if (!fp.startsWith(fontsDir + path.sep)) {
          sendJson(res, 400, { error: '非法路径' });
          return;
        }
        if (req.method === 'GET') {
          if (!fs.existsSync(fp) || !fs.statSync(fp).isFile()) {
            res.writeHead(404);
            res.end('Not Found');
            return;
          }
          const stat = fs.statSync(fp);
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
        store.reset();
        currentProjectPath = null;
        assetDiskMap.clear();
        serverRev++;
        recordRevSnapshot(serverRev, store.project);
        wsHub.broadcast(
          JSON.stringify({ type: 'project-switched', rev: serverRev, projectPath: null, project: store.project })
        );
        sendJson(res, 200, { rev: serverRev, projectPath: null, project: store.project });
        return;
      }

      if (pathname === '/api/projects/open' && req.method === 'POST') {
        const body = await readJsonBody<{ diskPath?: string }>(req);
        const dirPath = body.diskPath ? path.resolve(body.diskPath) : '';
        const jsonPath = path.join(dirPath, PROJECT_FILE_NAME);
        if (!dirPath || !fs.existsSync(jsonPath)) {
          sendJson(res, 400, { error: `所选目录中不存在 ${PROJECT_FILE_NAME}` });
          return;
        }
        const { warnings } = loadProjectFromDisk(dirPath);
        upsertRegistry(dirPath, store.project);
        serverRev++;
        recordRevSnapshot(serverRev, store.project);
        wsHub.broadcast(
          JSON.stringify({ type: 'project-switched', rev: serverRev, projectPath: dirPath, project: store.project })
        );
        sendJson(res, 200, { rev: serverRev, projectPath: dirPath, project: store.project, warnings });
        return;
      }

      if (pathname === '/api/projects/save' && req.method === 'POST') {
        const body = await readJsonBody<{ diskPath?: string; parentDir?: string; folderName?: string }>(req);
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
        saveProjectToDisk(target);
        sendJson(res, 200, { ok: true, projectPath: currentProjectPath, rev: serverRev });
        return;
      }

      if (pathname === '/api/assets' && req.method === 'POST') {
        const assetId = urlObj.searchParams.get('id') || `as_${Date.now().toString(36)}`;
        const name = urlObj.searchParams.get('name') || `${assetId}.bin`;
        const mime = urlObj.searchParams.get('mime') || guessMime(name);
        const scope = urlObj.searchParams.get('scope') === 'knowledge' ? 'knowledge' : 'project';
        const data = await readBinaryBody(req);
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
            if (fp.startsWith(currentProjectPath + path.sep) && fs.existsSync(fp)) {
              serveFileWithRange(req, res, fp, meta.mime || guessMime(fp));
              return;
            }
          }
          if (meta?.mode === 'path' && meta.path && fs.existsSync(meta.path)) {
            serveFileWithRange(req, res, meta.path, meta.mime || guessMime(meta.path));
            return;
          }
        } else {
          const kData = readKnowledge();
          const meta = hasOwn(kData.assets, assetId) ? kData.assets[assetId] : undefined;
          if (meta?.file) {
            const fp = path.resolve(knowledgeDir, meta.file);
            if (fp.startsWith(knowledgeDir + path.sep) && fs.existsSync(fp)) {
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
          sendJson(res, 200, readKnowledge());
          return;
        }
        if (req.method === 'PUT') {
          const body = await readJsonBody(req);
          const norm = normalizeKnowledgeData(body);
          atomicWriteFileSync(knowledgeFile, JSON.stringify(norm, null, 2));
          wsHub.broadcast(JSON.stringify({ type: 'knowledge-updated' }));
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
            drafts.push(JSON.parse(fs.readFileSync(metaFile, 'utf8')) as Record<string, unknown>);
          } catch {
            /* 忽略损坏草稿元数据 */
          }
        }
        sendJson(res, 200, { drafts });
        return;
      }

      sendJson(res, 404, { error: '接口不存在' });
    } catch (err) {
      sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
    }
  });

  server.on('upgrade', (req, socket) => {
    const urlObj = new URL(req.url ?? '/', `http://127.0.0.1:${actualPort || 3210}`);
    if (urlObj.pathname !== '/ws' || !isAuthorized(req, urlObj)) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }
    wsHub.handleUpgrade(req, socket);
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(opts.port ?? 3210, host, () => {
      const addr = server.address();
      if (addr && typeof addr !== 'string') actualPort = addr.port;
      resolve();
    });
  });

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
      }
      wsHub.closeAll();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      try {
        fs.rmSync(tempAssetDir, { recursive: true, force: true });
      } catch {
        /* 忽略清理异常 */
      }
    },
  };
}
