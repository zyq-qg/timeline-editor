import { applyPatches, type Patch } from 'immer';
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

export interface LanSyncConflictInfo {
  local: Project;
  remote: Project;
  base: Project;
  remoteRev: number;
  conflictCount: number;
  resolveWithLocal: () => void;
  resolveWithRemote: () => void;
}

export interface LanRemoteSwitchDirtyInfo {
  remoteProject: Project;
  remoteRev: number;
  projectPath: string | null;
  applySwitch: () => void;
}

export interface LanClientApi {
  readonly connected: boolean;
  readonly peerCount: number;
  readonly rev: number;
  readonly peerId: string | null;
  readonly projectPath: string | null;
  getSessionInfo(): LanSessionInfo | null;
  authenticate(token: string): Promise<{ ok: boolean; error?: string }>;
  reconnect(): void;
  uploadAsset(scope: 'project' | 'knowledge', id: string, file: File | Uint8Array, name: string, mime: string): Promise<{ url: string; file: string }>;
  openServerProject(diskPath: string): Promise<boolean>;
  saveServerProject(target?: string | { parentDir: string; folderName: string }): Promise<boolean>;
  newServerProject(): Promise<boolean>;
  replaceServerProject(project: Project): Promise<boolean>;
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
 * - 断线重连并发修改时自动调用 mergeProjects 三方合并，冲突由用户裁决；
 * - 严格按 clientSeq 追踪已发送快照并在 project-switched 前保护本地未保存修改。
 */
export function createLanClient(opts: {
  store: TimelineStore;
  onRemoteProject?: () => void;
  onPeerCount?: (count: number) => void;
  onAuthRequired?: () => void;
  onSettingsUpdated?: () => void;
  onKnowledgeUpdated?: () => void;
  onProjectSwitched?: () => void;
  onSyncConflict?: (info: LanSyncConflictInfo) => void;
  onRemoteProjectSwitchWhileDirty?: (info: LanRemoteSwitchDirtyInfo) => void;
  onServerSaveError?: (error: string) => void;
}): LanClientApi {
  const {
    store,
    onRemoteProject,
    onPeerCount,
    onAuthRequired,
    onSettingsUpdated,
    onKnowledgeUpdated,
    onProjectSwitched,
    onSyncConflict,
    onRemoteProjectSwitchWhileDirty,
    onServerSaveError,
  } = opts;

  let ws: WebSocket | null = null;
  let connected = false;
  let destroyed = false;
  let authRequiredNotified = false;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let peerId: string | null = null;
  let serverRev = 0;
  let sessionGen = 0;
  let lastSyncedContent: ProjectContent = structuredClone(store.content);
  let lastSyncedProject: Project = structuredClone(store.project);
  let offlineDirty = false;
  let applyingRemote = false;
  let clientSeq = 0;
  let syncPushQueued = false;
  const sentSnapshots = new Map<number, { content: ProjectContent; project: Project }>();
  let ackWaiters: Array<() => void> = [];
  let sessionInfo: LanSessionInfo | null = null;
  const listeners = new Set<(info: LanSessionInfo) => void>();

  function hasPendingLocalChanges(): boolean {
    return syncPushQueued || sentSnapshots.size > 0;
  }

  function peerHeaders(): Record<string, string> {
    return peerId ? { 'x-tl-peer-id': peerId } : {};
  }

  function notifyAckWaiters(): void {
    if (sentSnapshots.size > 0 || ackWaiters.length === 0) return;
    const list = ackWaiters;
    ackWaiters = [];
    for (const done of list) done();
  }

  function emitInfo(): void {
    if (!sessionInfo) return;
    for (const fn of Array.from(listeners)) {
      fn(sessionInfo);
    }
    onPeerCount?.(sessionInfo.peerCount);
  }

  function applyRemoteContent(
    remoteProject: Project,
    nextRev: number,
    applyOpts?: { force?: boolean; unsaved?: boolean; updateBaseline?: boolean }
  ): void {
    if (!applyOpts?.force && nextRev < serverRev) return;
    applyingRemote = true;
    try {
      const localView = structuredClone(store.viewState);
      const merged: Project = {
        ...remoteProject,
        viewState: localView,
      };
      store.load(merged, { unsaved: applyOpts?.unsaved === true });
      serverRev = nextRev;
      if (applyOpts?.updateBaseline !== false) {
        lastSyncedContent = structuredClone(store.content);
        lastSyncedProject = structuredClone(store.project);
        if (!hasPendingLocalChanges()) {
          offlineDirty = false;
        }
      }
      onRemoteProject?.();
    } finally {
      applyingRemote = false;
    }
  }

  function pushReplaceSnapshot(project: Project, baseRev: number): boolean {
    const seq = ++clientSeq;
    const snap = {
      content: structuredClone(store.content),
      project: structuredClone(project),
    };
    sentSnapshots.set(seq, snap);
    const ok = sendJson({
      type: 'replace',
      baseRev,
      clientSeq: seq,
      project,
    });
    if (!ok) {
      sentSnapshots.delete(seq);
      offlineDirty = true;
      return false;
    }
    return true;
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

  function handleSyncMerge(remoteProj: Project, remoteRev: number): void {
    // 修正参数顺序：本机作为第 2 参 local（保留本机视角），远端作为第 3 参 draft
    const merged = mergeProjects(lastSyncedProject, store.project, remoteProj, {});
    if (merged.conflicts.length === 0) {
      serverRev = Math.max(serverRev, remoteRev);
      lastSyncedProject = structuredClone(remoteProj);
      applyRemoteContent(merged.project, serverRev, {
        force: true,
        unsaved: true,
        updateBaseline: false,
      });
      pushReplaceSnapshot(merged.project, remoteRev);
      return;
    }
    // 存在冲突：绝不覆盖本机 store，交由用户裁决
    serverRev = Math.max(serverRev, remoteRev);
    onSyncConflict?.({
      local: structuredClone(store.project),
      remote: structuredClone(remoteProj),
      base: structuredClone(lastSyncedProject),
      remoteRev,
      conflictCount: merged.conflicts.length,
      resolveWithLocal: () => {
        pushReplaceSnapshot(store.project, remoteRev);
      },
      resolveWithRemote: () => {
        sentSnapshots.clear();
        syncPushQueued = false;
        offlineDirty = false;
        applyRemoteContent(remoteProj, remoteRev, { force: true });
        notifyAckWaiters();
      },
    });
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
        if (msg.type === 'welcome' && typeof msg.peerId === 'string') {
          peerId = msg.peerId;
        }
        const remoteProj = normalizeProject(msg.project).project;
        const remoteRev = typeof msg.rev === 'number' ? msg.rev : serverRev;
        if (offlineDirty || hasPendingLocalChanges()) {
          handleSyncMerge(remoteProj, remoteRev);
        } else {
          applyRemoteContent(remoteProj, remoteRev, { force: true });
        }
        if (sessionInfo) {
          sessionInfo = {
            ...sessionInfo,
            rev: Math.max(sessionInfo.rev, remoteRev),
            peerCount: typeof msg.peerCount === 'number' ? msg.peerCount : sessionInfo.peerCount,
            projectPath: typeof msg.projectPath === 'string' ? msg.projectPath : sessionInfo.projectPath,
          };
          emitInfo();
        }
      } else if (msg.type === 'patch') {
        const patches = Array.isArray(msg.patches) ? (msg.patches as Patch[]) : [];
        const remoteRev = typeof msg.rev === 'number' ? msg.rev : serverRev + 1;
        if (remoteRev <= serverRev) return;

        // 优先同步增量应用补丁，避免整库异步拉取覆盖并发本地修改
        if (remoteRev === serverRev + 1 && !hasPendingLocalChanges() && patches.length > 0) {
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
            applyRemoteContent(assembled, remoteRev);
            if (sessionInfo) {
              sessionInfo = { ...sessionInfo, rev: remoteRev };
              emitInfo();
            }
            return;
          } catch {
            /* 增量应用失败时回退拉取快照 */
          }
        }

        const gen = sessionGen;
        void fetch('/api/session', { credentials: 'include' })
          .then((r) => (r.ok ? r.json() : null))
          .then((d: { project?: Project; rev?: number } | null) => {
            if (!d?.project || gen !== sessionGen) return;
            const fetchedRev = typeof d.rev === 'number' ? d.rev : remoteRev;
            if (fetchedRev < serverRev) return;
            const remoteProj = normalizeProject(d.project).project;
            if (hasPendingLocalChanges() || offlineDirty) {
              handleSyncMerge(remoteProj, fetchedRev);
            } else {
              applyRemoteContent(remoteProj, fetchedRev);
            }
            if (sessionInfo) {
              sessionInfo = { ...sessionInfo, rev: Math.max(sessionInfo.rev, fetchedRev) };
              emitInfo();
            }
          })
          .catch(() => {});
      } else if (msg.type === 'project-updated') {
        const remoteProj = normalizeProject(msg.project).project;
        const remoteRev = typeof msg.rev === 'number' ? msg.rev : serverRev + 1;
        const nextPath = typeof msg.projectPath === 'string' ? msg.projectPath : sessionInfo?.projectPath ?? null;
        if (remoteRev <= serverRev) return;
        if (hasPendingLocalChanges() || offlineDirty) {
          handleSyncMerge(remoteProj, remoteRev);
        } else {
          applyRemoteContent(remoteProj, remoteRev, { unsaved: true });
        }
        if (sessionInfo) {
          sessionInfo = { ...sessionInfo, rev: Math.max(sessionInfo.rev, remoteRev), projectPath: nextPath };
          emitInfo();
        }
      } else if (msg.type === 'project-switched') {
        const remoteProj = normalizeProject(msg.project).project;
        const remoteRev = typeof msg.rev === 'number' ? msg.rev : serverRev + 1;
        const nextPath = typeof msg.projectPath === 'string' ? msg.projectPath : null;
        const applySwitch = (): void => {
          sessionGen++;
          sentSnapshots.clear();
          syncPushQueued = false;
          offlineDirty = false;
          onProjectSwitched?.();
          applyRemoteContent(remoteProj, remoteRev, { force: true });
          notifyAckWaiters();
          if (sessionInfo) {
            sessionInfo = { ...sessionInfo, rev: remoteRev, projectPath: nextPath };
            emitInfo();
          }
        };
        if (store.isDirty() || offlineDirty || hasPendingLocalChanges()) {
          onRemoteProjectSwitchWhileDirty?.({
            remoteProject: remoteProj,
            remoteRev,
            projectPath: nextPath,
            applySwitch,
          });
          return;
        }
        applySwitch();
      } else if (msg.type === 'project-saved') {
        const remoteRev = typeof msg.rev === 'number' ? msg.rev : serverRev;
        const nextPath = typeof msg.projectPath === 'string' ? msg.projectPath : sessionInfo?.projectPath ?? null;
        if (remoteRev > serverRev) serverRev = remoteRev;
        if (sessionInfo) {
          sessionInfo = { ...sessionInfo, rev: Math.max(sessionInfo.rev, remoteRev), projectPath: nextPath };
          emitInfo();
        }
        if (!hasPendingLocalChanges() && !offlineDirty) {
          store.markSaved('file', undefined, store.rev);
        }
      } else if (msg.type === 'save-error') {
        onServerSaveError?.(typeof msg.error === 'string' ? msg.error : '服务端自动保存失败');
      } else if (msg.type === 'ack') {
        if (typeof msg.rev === 'number') {
          serverRev = Math.max(serverRev, msg.rev);
        }
        if (typeof msg.clientSeq === 'number') {
          const ackSeq = msg.clientSeq;
          const snap = sentSnapshots.get(ackSeq);
          if (snap) {
            lastSyncedContent = snap.content;
            lastSyncedProject = snap.project;
          }
          for (const k of Array.from(sentSnapshots.keys())) {
            if (k <= ackSeq) sentSnapshots.delete(k);
          }
          if (sentSnapshots.size === 0 && !syncPushQueued) {
            offlineDirty = false;
          }
          notifyAckWaiters();
        } else if (sentSnapshots.size === 0 && !syncPushQueued) {
          lastSyncedContent = structuredClone(store.content);
          lastSyncedProject = structuredClone(store.project);
          offlineDirty = false;
        }
        if (sessionInfo) {
          sessionInfo = { ...sessionInfo, rev: Math.max(sessionInfo.rev, serverRev) };
          emitInfo();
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
      notifyAckWaiters();
      if (!destroyed) {
        reconnectTimer = setTimeout(connect, 1500);
      }
    });
  }

  function pushLocalContentNow(): void {
    syncPushQueued = false;
    if (destroyed || applyingRemote) return;
    if (!connected) {
      offlineDirty = true;
      return;
    }
    pushReplaceSnapshot(store.project, serverRev);
  }

  async function waitForPendingAcks(timeoutMs = 1500): Promise<void> {
    if (syncPushQueued) {
      pushLocalContentNow();
    }
    if (sentSnapshots.size === 0 || !connected) return;
    await new Promise<void>((resolve) => {
      const done = (): void => {
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(() => {
        ackWaiters = ackWaiters.filter((fn) => fn !== done);
        resolve();
      }, timeoutMs);
      ackWaiters.push(done);
    });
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
      headers: { 'content-type': 'application/json', ...peerHeaders() },
      body: JSON.stringify({ diskPath }),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { rev: number; projectPath: string; project: Project };
    sessionGen++;
    sentSnapshots.clear();
    syncPushQueued = false;
    offlineDirty = false;
    onProjectSwitched?.();
    applyRemoteContent(normalizeProject(data.project).project, data.rev, { force: true });
    notifyAckWaiters();
    if (sessionInfo) {
      sessionInfo = { ...sessionInfo, rev: data.rev, projectPath: data.projectPath };
      emitInfo();
    }
    return true;
  }

  async function saveServerProject(
    target?: string | { parentDir: string; folderName: string }
  ): Promise<boolean> {
    await waitForPendingAcks();
    const payload =
      typeof target === 'string'
        ? { diskPath: target }
        : target
          ? { parentDir: target.parentDir, folderName: target.folderName }
          : {};
    const res = await fetch('/api/projects/save', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json', ...peerHeaders() },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { projectPath: string; rev: number };
    if (typeof data.rev === 'number' && data.rev > serverRev) {
      serverRev = data.rev;
    }
    if (sessionInfo) {
      sessionInfo = { ...sessionInfo, projectPath: data.projectPath, rev: Math.max(sessionInfo.rev, data.rev) };
      emitInfo();
    }
    return true;
  }

  async function newServerProject(): Promise<boolean> {
    const res = await fetch('/api/projects/new', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json', ...peerHeaders() },
      body: '{}',
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { rev: number; project: Project };
    sessionGen++;
    sentSnapshots.clear();
    syncPushQueued = false;
    offlineDirty = false;
    onProjectSwitched?.();
    applyRemoteContent(normalizeProject(data.project).project, data.rev, { force: true });
    notifyAckWaiters();
    if (sessionInfo) {
      sessionInfo = { ...sessionInfo, rev: data.rev, projectPath: null };
      emitInfo();
    }
    return true;
  }

  async function replaceServerProject(project: Project): Promise<boolean> {
    const res = await fetch('/api/projects/replace', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json', ...peerHeaders() },
      body: JSON.stringify({ project }),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { rev: number; projectPath: string | null; project: Project };
    sessionGen++;
    sentSnapshots.clear();
    syncPushQueued = false;
    offlineDirty = false;
    if (typeof data.rev === 'number') serverRev = data.rev;
    lastSyncedContent = structuredClone(store.content);
    lastSyncedProject = structuredClone(store.project);
    notifyAckWaiters();
    if (sessionInfo) {
      sessionInfo = { ...sessionInfo, rev: data.rev, projectPath: data.projectPath };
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
    sentSnapshots.clear();
    notifyAckWaiters();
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
    get peerId(): string | null {
      return peerId;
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
    replaceServerProject,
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
