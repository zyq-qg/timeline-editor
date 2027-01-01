import { produceWithPatches, type Patch } from 'immer';
import {
  mergeProjects,
  normalizeProject,
  type Project,
  type ProjectContent,
  type TimelineStore,
} from '../core/index.ts';

export interface LanSessionInfo {
  rev: number;
  peerCount: number;
  projectPath: string | null;
  urls: string[];
  localUrl: string;
  token: string;
}

export interface LanClientApi {
  readonly connected: boolean;
  readonly peerCount: number;
  readonly rev: number;
  readonly projectPath: string | null;
  getSessionInfo(): LanSessionInfo | null;
  authenticate(token: string): Promise<{ ok: boolean; error?: string }>;
  reconnect(): void;
  uploadAsset(scope: 'project' | 'knowledge', id: string, file: File | Uint8Array, name: string, mime: string): Promise<{ url: string; file: string }>;
  openServerProject(diskPath: string): Promise<boolean>;
  saveServerProject(target?: string | { parentDir: string; folderName: string }): Promise<boolean>;
  newServerProject(): Promise<boolean>;
  browseServerDirs(dir?: string): Promise<{ dir: string; parent: string; hasTimeline: boolean; dirs: Array<{ name: string; path: string; hasTimeline: boolean }> }>;
  listServerProjects(): Promise<Array<{ id: string; title: string; folderName: string; diskPath?: string; pageCount: number; nodeCount: number; lastOpenedAt: string }>>;
  onStateChange(fn: (info: LanSessionInfo) => void): () => void;
  destroy(): void;
}

export function isLanServerMode(): boolean {
  if (typeof document === 'undefined') return false;
  return Boolean(document.querySelector('meta[name="tl-lan-server"]'));
}

/**
 * 局域网协作前端同步客户端（模式 A）：
 * - 仅在服务端注入 <meta name="tl-lan-server"> 时启动；
 * - 严格保留本机独立的 ViewState（纵/横/鱼骨视图、缩放、折叠、选中项）；
 * - 断线重连并发修改时自动调用 mergeProjects 三方合并。
 */
export function createLanClient(opts: {
  store: TimelineStore;
  onRemoteProject?: () => void;
  onPeerCount?: (count: number) => void;
  onAuthRequired?: () => void;
  onSettingsUpdated?: () => void;
  onKnowledgeUpdated?: () => void;
  onProjectSwitched?: () => void;
}): LanClientApi {
  const {
    store,
    onRemoteProject,
    onPeerCount,
    onAuthRequired,
    onSettingsUpdated,
    onKnowledgeUpdated,
    onProjectSwitched,
  } = opts;

  let ws: WebSocket | null = null;
  let connected = false;
  let destroyed = false;
  let authRequiredNotified = false;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let serverRev = 0;
  let lastSyncedContent: ProjectContent = structuredClone(store.content);
  let lastSyncedProject: Project = structuredClone(store.project);
  let offlineDirty = false;
  let applyingRemote = false;
  let clientSeq = 0;
  let sessionInfo: LanSessionInfo | null = null;
  const listeners = new Set<(info: LanSessionInfo) => void>();

  function emitInfo(): void {
    if (!sessionInfo) return;
    for (const fn of Array.from(listeners)) {
      fn(sessionInfo);
    }
    onPeerCount?.(sessionInfo.peerCount);
  }

  function applyRemoteContent(remoteProject: Project, nextRev: number): void {
    applyingRemote = true;
    try {
      const localView = structuredClone(store.viewState);
      const merged: Project = {
        ...remoteProject,
        viewState: localView,
      };
      store.load(merged, { unsaved: false });
      serverRev = nextRev;
      lastSyncedContent = structuredClone(store.content);
      lastSyncedProject = structuredClone(store.project);
      offlineDirty = false;
      onRemoteProject?.();
    } finally {
      applyingRemote = false;
    }
  }

  async function fetchSession(): Promise<boolean> {
    try {
      const res = await fetch('/api/session', { credentials: 'include' });
      if (res.status === 401) {
        if (!authRequiredNotified) {
          authRequiredNotified = true;
          onAuthRequired?.();
        }
        return false;
      }
      if (!res.ok) return false;
      authRequiredNotified = false;
      const data = (await res.json()) as LanSessionInfo & { project: Project };
      sessionInfo = {
        rev: data.rev,
        peerCount: data.peerCount,
        projectPath: data.projectPath,
        urls: data.urls,
        localUrl: data.localUrl,
        token: data.token,
      };
      emitInfo();
      return true;
    } catch {
      return false;
    }
  }

  function sendJson(payload: Record<string, unknown>): boolean {
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(JSON.stringify(payload));
    return true;
  }

  function connect(): void {
    if (destroyed) return;
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${location.host}/ws`;
    ws = new WebSocket(url);

    ws.addEventListener('open', () => {
      connected = true;
      void fetchSession();
    });

    ws.addEventListener('message', (ev) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
      } catch {
        return;
      }

      if (msg.type === 'welcome' || msg.type === 'sync-required') {
        const remoteProj = normalizeProject(msg.project).project;
        const remoteRev = typeof msg.rev === 'number' ? msg.rev : serverRev;
        if (offlineDirty) {
          const merged = mergeProjects(lastSyncedProject, remoteProj, store.project, {});
          applyRemoteContent(merged.project, remoteRev);
          if (merged.conflicts.length === 0) {
            sendJson({ type: 'replace', project: merged.project });
          }
        } else {
          applyRemoteContent(remoteProj, remoteRev);
        }
        if (sessionInfo) {
          sessionInfo = {
            ...sessionInfo,
            rev: remoteRev,
            peerCount: typeof msg.peerCount === 'number' ? msg.peerCount : sessionInfo.peerCount,
            projectPath: typeof msg.projectPath === 'string' ? msg.projectPath : sessionInfo.projectPath,
          };
          emitInfo();
        }
      } else if (msg.type === 'patch') {
        const patches = Array.isArray(msg.patches) ? (msg.patches as Patch[]) : [];
        const remoteRev = typeof msg.rev === 'number' ? msg.rev : serverRev + 1;
        applyingRemote = true;
        try {
          const next = produceWithPatches(store.content, (draft) => {
            // 直接用远端完整内容替换更稳妥（或应用 patches）
            void draft;
          });
          void next;
          // 轻量拉取权威快照保证 Immer frozen 不冲突
          void fetch('/api/session', { credentials: 'include' })
            .then((r) => (r.ok ? r.json() : null))
            .then((d: { project?: Project; rev?: number } | null) => {
              if (d?.project) applyRemoteContent(normalizeProject(d.project).project, d.rev ?? remoteRev);
            });
          void patches;
        } finally {
          applyingRemote = false;
        }
      } else if (msg.type === 'project-switched') {
        const remoteProj = normalizeProject(msg.project).project;
        const remoteRev = typeof msg.rev === 'number' ? msg.rev : serverRev + 1;
        onProjectSwitched?.();
        applyRemoteContent(remoteProj, remoteRev);
        if (sessionInfo) {
          sessionInfo = {
            ...sessionInfo,
            rev: remoteRev,
            projectPath: typeof msg.projectPath === 'string' ? msg.projectPath : null,
          };
          emitInfo();
        }
      } else if (msg.type === 'ack') {
        if (typeof msg.rev === 'number') {
          serverRev = msg.rev;
          lastSyncedContent = structuredClone(store.content);
          lastSyncedProject = structuredClone(store.project);
          offlineDirty = false;
          if (sessionInfo) {
            sessionInfo = { ...sessionInfo, rev: serverRev };
            emitInfo();
          }
        }
      } else if (msg.type === 'peers') {
        if (sessionInfo && typeof msg.peerCount === 'number') {
          sessionInfo = { ...sessionInfo, peerCount: msg.peerCount };
          emitInfo();
        }
      } else if (msg.type === 'settings-updated') {
        onSettingsUpdated?.();
      } else if (msg.type === 'knowledge-updated') {
        onKnowledgeUpdated?.();
      }
    });

    ws.addEventListener('close', () => {
      connected = false;
      ws = null;
      if (!destroyed) {
        reconnectTimer = setTimeout(connect, 1500);
      }
    });
  }

  let syncPushQueued = false;

  function pushLocalContentNow(): void {
    syncPushQueued = false;
    if (destroyed || applyingRemote) return;
    if (!connected) {
      offlineDirty = true;
      return;
    }
    const ok = sendJson({
      type: 'replace',
      baseRev: serverRev,
      clientSeq: ++clientSeq,
      project: store.project,
    });
    if (!ok) {
      offlineDirty = true;
    }
  }

  const unsubStore = store.subscribe((info) => {
    if (applyingRemote || info.transient || info.origin === 'select' || info.origin === 'view' || info.origin === 'io') {
      return;
    }
    if (!connected) {
      offlineDirty = true;
      return;
    }
    if (!syncPushQueued) {
      syncPushQueued = true;
      queueMicrotask(pushLocalContentNow);
    }
  });

  void fetchSession().then((ok) => {
    if (ok && !destroyed) {
      connect();
    }
  });

  async function authenticate(token: string): Promise<{ ok: boolean; error?: string }> {
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token: token.trim() }),
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        return { ok: false, error: errBody.error || '协作口令不正确' };
      }
      authRequiredNotified = false;
      await fetchSession();
      reconnect();
      return { ok: true };
    } catch {
      return { ok: false, error: '无法连接到局域网服务端' };
    }
  }

  function reconnect(): void {
    if (destroyed) return;
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (ws) {
      try {
        ws.close();
      } catch {
        /* 忽略 */
      }
      ws = null;
    }
    connect();
  }

  async function uploadAsset(
    scope: 'project' | 'knowledge',
    id: string,
    file: File | Uint8Array,
    name: string,
    mime: string
  ): Promise<{ url: string; file: string }> {
    const q = new URLSearchParams({ scope, id, name, mime });
    const body = file instanceof Uint8Array ? (file as Uint8Array<ArrayBuffer>) : await file.arrayBuffer();
    const res = await fetch(`/api/assets?${q.toString()}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': mime || 'application/octet-stream' },
      body,
    });
    if (!res.ok) throw new Error('上传媒体失败');
    return (await res.json()) as { url: string; file: string };
  }

  async function openServerProject(diskPath: string): Promise<boolean> {
    const res = await fetch('/api/projects/open', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ diskPath }),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { rev: number; projectPath: string; project: Project };
    onProjectSwitched?.();
    applyRemoteContent(normalizeProject(data.project).project, data.rev);
    if (sessionInfo) {
      sessionInfo = { ...sessionInfo, rev: data.rev, projectPath: data.projectPath };
      emitInfo();
    }
    return true;
  }

  async function saveServerProject(
    target?: string | { parentDir: string; folderName: string }
  ): Promise<boolean> {
    const payload =
      typeof target === 'string'
        ? { diskPath: target }
        : target
          ? { parentDir: target.parentDir, folderName: target.folderName }
          : {};
    const res = await fetch('/api/projects/save', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { projectPath: string; rev: number };
    if (sessionInfo) {
      sessionInfo = { ...sessionInfo, projectPath: data.projectPath, rev: data.rev };
      emitInfo();
    }
    return true;
  }

  async function newServerProject(): Promise<boolean> {
    const res = await fetch('/api/projects/new', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { rev: number; project: Project };
    onProjectSwitched?.();
    applyRemoteContent(normalizeProject(data.project).project, data.rev);
    if (sessionInfo) {
      sessionInfo = { ...sessionInfo, rev: data.rev, projectPath: null };
      emitInfo();
    }
    return true;
  }

  async function browseServerDirs(dir?: string) {
    const q = dir ? `?dir=${encodeURIComponent(dir)}` : '';
    const res = await fetch(`/api/projects/browse-dirs${q}`, { credentials: 'include' });
    if (!res.ok) throw new Error('浏览服务端目录失败');
    return (await res.json()) as {
      dir: string;
      parent: string;
      hasTimeline: boolean;
      dirs: Array<{ name: string; path: string; hasTimeline: boolean }>;
    };
  }

  async function listServerProjects() {
    const res = await fetch('/api/projects', { credentials: 'include' });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      projects: Array<{ id: string; title: string; folderName: string; diskPath?: string; pageCount: number; nodeCount: number; lastOpenedAt: string }>;
    };
    return data.projects ?? [];
  }

  function destroy(): void {
    destroyed = true;
    unsubStore();
    syncPushQueued = false;
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    ws?.close();
    ws = null;
  }

  return {
    get connected(): boolean {
      return connected;
    },
    get peerCount(): number {
      return sessionInfo?.peerCount ?? 0;
    },
    get rev(): number {
      return serverRev;
    },
    get projectPath(): string | null {
      return sessionInfo?.projectPath ?? null;
    },
    getSessionInfo: () => sessionInfo,
    authenticate,
    reconnect,
    uploadAsset,
    openServerProject,
    saveServerProject,
    newServerProject,
    browseServerDirs,
    listServerProjects,
    onStateChange(fn: (info: LanSessionInfo) => void): () => void {
      listeners.add(fn);
      if (sessionInfo) fn(sessionInfo);
      return () => listeners.delete(fn);
    },
    destroy,
  };
}
