import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { api } from '../api/client';
import type {
  AppSettings,
  ModelProvider,
  SessionDetail,
  SessionSummary,
  Workspace,
} from '../api/types';

export type ViewKey = 'chat' | 'workbench' | 'automation';

export interface ToastState {
  id: number;
  message: string;
  kind: 'info' | 'error' | 'success';
}

/** 全局应用状态与操作集合，供页面/组件通过 useApp() 访问。 */
interface AppContextValue {
  ready: boolean;
  workspaces: Workspace[];
  sessions: Record<string, SessionSummary[]>;
  activeSession: SessionDetail | null;
  settings: AppSettings | null;
  providers: ModelProvider[];
  collapsed: boolean;
  view: ViewKey;
  expanded: Record<string, boolean>;
  sending: boolean;
  toast: ToastState | null;
  toggleCollapse: () => void;
  setView: (view: ViewKey) => void;
  toggleExpand: (workspaceId: string) => void;
  notify: (message: string, kind?: ToastState['kind']) => void;
  refreshWorkspaces: () => Promise<Workspace[]>;
  refreshProviders: () => Promise<ModelProvider[]>;
  setCurrentModel: (model: string) => Promise<void>;
  refreshSessions: (workspaceId: string) => Promise<void>;
  openSession: (sessionId: string) => Promise<void>;
  startNewSession: (workspaceId?: string) => Promise<void>;
  sendMessage: (content: string) => Promise<boolean>;
  addWorkspace: (folder: string, name: string) => Promise<boolean>;
  /** 把应用内目录浏览器选中的绝对路径登记为工作区（只登记路径，不复制、不上传、不扫描）。 */
  addWorkspaceByPath: (path: string) => Promise<Workspace | null>;
  renameWorkspace: (id: string, name: string) => Promise<boolean>;
  removeWorkspace: (id: string, keepSessions: boolean) => Promise<void>;
  revealWorkspace: (id: string) => Promise<void>;
  renameSession: (id: string, title: string) => Promise<boolean>;
  removeSession: (id: string) => Promise<void>;
  saveSettings: (patch: Partial<AppSettings>) => Promise<boolean>;
}

const AppContext = createContext<AppContextValue | null>(null);

function applyTheme(theme: AppSettings['theme']) {
  document.documentElement.dataset.theme = theme;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [sessions, setSessions] = useState<Record<string, SessionSummary[]>>({});
  const [activeSession, setActiveSession] = useState<SessionDetail | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [providers, setProviders] = useState<ModelProvider[]>([]);
  const [collapsed, setCollapsed] = useState(false);
  const [view, setView] = useState<ViewKey>('chat');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [sending, setSending] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimer = useRef<number | null>(null);

  /** 显示一条全局 toast 提示。 */
  const notify = useCallback((message: string, kind: ToastState['kind'] = 'info') => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setToast({ id: Date.now(), message, kind });
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  /** 重新加载模型提供商列表（供输入框模型选择器使用）。 */
  const refreshProviders = useCallback(async () => {
    const list = await api.listProviders();
    setProviders(list);
    return list;
  }, []);

  const refreshSessions = useCallback(async (workspaceId: string) => {
    const list = await api.listWorkspaceSessions(workspaceId);
    setSessions((prev) => ({ ...prev, [workspaceId]: list }));
  }, []);

  /** 重新加载工作区及其会话列表（侧栏刷新）。 */
  const refreshWorkspaces = useCallback(async () => {
    const list = await api.listWorkspaces();
    setWorkspaces(list);
    setExpanded((prev) => {
      const next = { ...prev };
      list.forEach((ws) => {
        if (next[ws.id] === undefined) next[ws.id] = true;
      });
      return next;
    });
    const lists = await Promise.all(
      list.map(async (ws) => [ws.id, await api.listWorkspaceSessions(ws.id)] as const),
    );
    const map: Record<string, SessionSummary[]> = {};
    lists.forEach(([id, value]) => {
      map[id] = value;
    });
    setSessions(map);
    return list;
  }, []);

  useEffect(() => {
    let alive = true;
    const bootstrap = async () => {
      try {
        const workspaceList = await refreshWorkspaces();
        const [config, providerList] = await Promise.all([api.getSettings(), api.listProviders()]);
        if (!alive) return;
        setProviders(providerList);
        setSettings(config);
        applyTheme(config.theme);
        const lists = await Promise.all(
          workspaceList.map((ws) => api.listWorkspaceSessions(ws.id)),
        );
        const latest = lists.flat().sort((a, b) => b.updatedAt - a.updatedAt)[0];
        if (latest) {
          const detail = await api.getSession(latest.id);
          if (alive) setActiveSession(detail);
        }
      } catch (error) {
        notify(error instanceof Error ? error.message : '初始化失败', 'error');
      } finally {
        if (alive) setReady(true);
      }
    };
    void bootstrap();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleCollapse = useCallback(() => setCollapsed((prev) => !prev), []);

  const toggleExpand = useCallback((workspaceId: string) => {
    setExpanded((prev) => ({ ...prev, [workspaceId]: !prev[workspaceId] }));
  }, []);

  /** 打开会话并切换到聊天视图。 */
  const openSession = useCallback(
    async (sessionId: string) => {
      try {
        const detail = await api.getSession(sessionId);
        setActiveSession(detail);
        setView('chat');
        setExpanded((prev) => ({ ...prev, [detail.workspaceId]: true }));
      } catch (error) {
        notify(error instanceof Error ? error.message : '会话加载失败', 'error');
      }
    },
    [notify],
  );

  /** 在指定/当前工作区创建新会话（已有新会话时直接打开）。 */
  const startNewSession = useCallback(
    async (workspaceId?: string) => {
      const target = workspaceId ?? activeSession?.workspaceId ?? workspaces[0]?.id;
      if (!target) {
        notify('请先创建工作区', 'error');
        return;
      }
      try {
        const result = await api.createSession(target);
        await refreshSessions(target);
        setActiveSession(result.session);
        setView('chat');
        setExpanded((prev) => ({ ...prev, [target]: true }));
        if (!result.created) notify('该工作空间已有新会话', 'info');
      } catch (error) {
        notify(error instanceof Error ? error.message : '创建会话失败', 'error');
      }
    },
    [activeSession, workspaces, notify, refreshSessions],
  );

  /** 发送消息：调用真实模型接口，成功后刷新会话与侧栏。 */
  const sendMessage = useCallback(
    async (content: string) => {
      if (!activeSession) {
        notify('请先创建会话', 'error');
        return false;
      }
      setSending(true);
      try {
        const detail = await api.sendMessage(activeSession.id, content);
        setActiveSession(detail);
        await refreshSessions(detail.workspaceId);
        return true;
      } catch (error) {
        notify(error instanceof Error ? error.message : '发送失败', 'error');
        return false;
      } finally {
        setSending(false);
      }
    },
    [activeSession, notify, refreshSessions],
  );

  const addWorkspace = useCallback(
    async (folder: string, name: string) => {
      try {
        await api.createWorkspace(folder, name);
        await refreshWorkspaces();
        notify(`工作区「${name}」已创建`, 'success');
        return true;
      } catch (error) {
        notify(error instanceof Error ? error.message : '创建工作区失败', 'error');
        return false;
      }
    },
    [notify, refreshWorkspaces],
  );

  /** 添加工作区：把应用内目录浏览器选中的路径登记为工作区，不复制/不扫描/不上传。 */
  const addWorkspaceByPath = useCallback(
    async (pickedPath: string) => {
      if (!pickedPath) return null;
      try {
        // 与 DSH 一致：同一目录重复登记直接复用，不再新建
        const existed = workspaces.find(
          (item) => item.path.toLowerCase() === pickedPath.toLowerCase(),
        );
        if (existed) {
          notify(`该文件夹已在工作区列表中：${existed.name}`, 'info');
          return null;
        }
        const created = await api.createWorkspaceByPath(pickedPath);
        await refreshWorkspaces();
        notify(`工作区「${created.name}」已添加`, 'success');
        return created;
      } catch (error) {
        notify(error instanceof Error ? error.message : '添加工作区失败', 'error');
        return null;
      }
    },
    [notify, refreshWorkspaces, workspaces],
  );

  const renameWorkspace = useCallback(    async (id: string, name: string) => {
      try {
        await api.renameWorkspace(id, name);
        await refreshWorkspaces();
        notify('工作区已重命名', 'success');
        return true;
      } catch (error) {
        notify(error instanceof Error ? error.message : '重命名失败', 'error');
        return false;
      }
    },
    [notify, refreshWorkspaces],
  );

  const removeWorkspace = useCallback(
    async (id: string, keepSessions: boolean) => {
      try {
        await api.deleteWorkspace(id, keepSessions);
        const list = await refreshWorkspaces();
        if (activeSession?.workspaceId === id) {
          if (keepSessions) {
            const ungrouped = list.find((ws) => ws.isUngrouped);
            if (ungrouped) {
              const detail = await api.getSession(activeSession.id);
              setActiveSession(detail);
            }
          } else {
            setActiveSession(null);
          }
        }
        notify(
          keepSessions ? '工作区已删除，会话已保留到「未分组」' : '工作区及会话已删除',
          'success',
        );
      } catch (error) {
        notify(error instanceof Error ? error.message : '删除失败', 'error');
      }
    },
    [activeSession, notify, refreshWorkspaces],
  );

  const revealWorkspace = useCallback(
    async (id: string) => {
      try {
        const result = await api.revealWorkspace(id);
        if (!result.ok) notify('当前环境无法打开文件夹，路径：' + result.path, 'info');
      } catch (error) {
        notify(error instanceof Error ? error.message : '打开文件夹失败', 'error');
      }
    },
    [notify],
  );

  const renameSession = useCallback(
    async (id: string, title: string) => {
      try {
        const detail = await api.renameSession(id, title);
        setActiveSession((prev) => (prev?.id === id ? detail : prev));
        await refreshSessions(detail.workspaceId);
        notify('会话已重命名', 'success');
        return true;
      } catch (error) {
        notify(error instanceof Error ? error.message : '重命名失败', 'error');
        return false;
      }
    },
    [notify, refreshSessions],
  );

  const removeSession = useCallback(
    async (id: string) => {
      const workspaceId = activeSession?.workspaceId;
      try {
        await api.deleteSession(id);
        if (workspaceId) await refreshSessions(workspaceId);
        setActiveSession((prev) => (prev?.id === id ? null : prev));
        notify('会话已删除', 'success');
      } catch (error) {
        notify(error instanceof Error ? error.message : '删除失败', 'error');
      }
    },
    [activeSession, notify, refreshSessions],
  );

  /** 切换当前模型并持久化（不打断输入）。 */
  const setCurrentModel = useCallback(async (model: string) => {
    try {
      const next = await api.updateSettings({ model });
      setSettings(next);
    } catch (error) {
      notify(error instanceof Error ? error.message : '切换模型失败', 'error');
    }
  }, [notify]);

  /** 保存全部设置并应用主题；返回是否成功，调用方据此决定是否关闭弹窗。 */
  const saveSettings = useCallback(
    async (patch: Partial<AppSettings>): Promise<boolean> => {
      try {
        const next = await api.updateSettings(patch);
        setSettings(next);
        applyTheme(next.theme);
        notify('设置已保存', 'success');
        return true;
      } catch (error) {
        notify(error instanceof Error ? error.message : '保存失败', 'error');
        return false;
      }
    },
    [notify],
  );

  const value = useMemo<AppContextValue>(
    () => ({
      ready,
      workspaces,
      sessions,
      activeSession,
      settings,
      providers,
      collapsed,
      view,
      expanded,
      sending,
      toast,
      toggleCollapse,
      setView,
      toggleExpand,
      notify,
      refreshWorkspaces,
      refreshProviders,
      setCurrentModel,
      refreshSessions,
      openSession,
      startNewSession,
      sendMessage,
      addWorkspace,
      addWorkspaceByPath,
      renameWorkspace,
      removeWorkspace,
      revealWorkspace,
      renameSession,
      removeSession,
      saveSettings,
    }),
    [
      ready,
      workspaces,
      sessions,
      activeSession,
      settings,
      providers,
      collapsed,
      view,
      expanded,
      sending,
      toast,
      toggleCollapse,
      toggleExpand,
      notify,
      refreshWorkspaces,
      refreshProviders,
      setCurrentModel,
      refreshSessions,
      openSession,
      startNewSession,
      sendMessage,
      addWorkspace,
      addWorkspaceByPath,
      renameWorkspace,
      removeWorkspace,
      revealWorkspace,
      renameSession,
      removeSession,
      saveSettings,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp 必须在 AppProvider 内使用');
  return context;
}
