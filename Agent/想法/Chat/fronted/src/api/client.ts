import type {
  AppInfo,
  AppSettings,
  CreateSessionResult,
  DownloadProgress,
  FetchModelsPayload,
  FileContent,
  FileListResult,
  ModelProvider,
  ProviderCatalog,
  ProviderModelInfo,
  ProviderPayload,
  ProviderUpdatePayload,
  SessionDetail,
  SessionSummary,
  UpdateInfo,
  Workspace,
} from './types';

/** 统一请求封装：自动带上 JSON 头，并把后端错误转换为可读异常。 */
async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
  if (!response.ok) {
    let message = `请求失败（${response.status}）`;
    try {
      const data = (await response.json()) as { detail?: string };
      if (data.detail) message = data.detail;
    } catch {
      // ignore parse errors
    }
    throw new Error(message);
  }
  return (await response.json()) as T;
}

/** 前端可用的后端接口集合（工作区、会话、文件、设置、提供商、应用信息）。 */
export const api = {
  listWorkspaces: () => request<Workspace[]>('/api/workspaces'),

  createWorkspace: (name: string) =>
    request<Workspace>('/api/workspaces', {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),

  renameWorkspace: (id: string, name: string) =>
    request<Workspace>(`/api/workspaces/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    }),

  deleteWorkspace: (id: string, keepSessions: boolean) =>
    request<{ ok: boolean; sessionsKept: boolean; folderPath: string }>(
      `/api/workspaces/${id}?keep_sessions=${keepSessions}`,
      { method: 'DELETE' },
    ),

  revealWorkspace: (id: string) =>
    request<{ ok: boolean; path: string }>(`/api/workspaces/${id}/reveal`, {
      method: 'POST',
    }),

  listWorkspaceSessions: (workspaceId: string) =>
    request<SessionSummary[]>(`/api/workspaces/${workspaceId}/sessions`),

  searchSessions: (keyword: string) =>
    request<SessionSummary[]>(`/api/sessions/search?q=${encodeURIComponent(keyword)}`),

  createSession: (workspaceId: string) =>
    request<CreateSessionResult>('/api/sessions', {
      method: 'POST',
      body: JSON.stringify({ workspace_id: workspaceId }),
    }),

  getSession: (id: string) => request<SessionDetail>(`/api/sessions/${id}`),

  renameSession: (id: string, title: string) =>
    request<SessionDetail>(`/api/sessions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ title }),
    }),

  deleteSession: (id: string) =>
    request<{ ok: boolean }>(`/api/sessions/${id}`, { method: 'DELETE' }),

  sendMessage: (sessionId: string, content: string) =>
    request<SessionDetail>(`/api/sessions/${sessionId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ content }),
    }),

  listFiles: (workspaceId: string) =>
    request<FileListResult>(`/api/files?workspace_id=${workspaceId}`),

  readFile: (workspaceId: string, path: string) =>
    request<FileContent>(
      `/api/files/content?workspace_id=${workspaceId}&path=${encodeURIComponent(path)}`,
    ),

  getSettings: () => request<AppSettings>('/api/settings'),

  updateSettings: (patch: Partial<AppSettings>) =>
    request<AppSettings>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),

  listProviders: () => request<ModelProvider[]>('/api/providers'),

  providerCatalog: () => request<ProviderCatalog>('/api/providers/catalog'),

  createProvider: (payload: ProviderPayload) =>
    request<ModelProvider>('/api/providers', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateProvider: (id: string, payload: ProviderUpdatePayload) =>
    request<ModelProvider>(`/api/providers/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  verifyProvider: (id: string) =>
    request<{ verified: boolean; error: string; modelCount: number }>(
      `/api/providers/${id}/verify`,
      { method: 'POST' },
    ),

  refreshProviderModels: (id: string) =>
    request<{ models: ProviderModelInfo[] }>(`/api/providers/${id}/refresh-models`, {
      method: 'POST',
    }),

  deleteProvider: (id: string) =>
    request<{ ok: boolean }>(`/api/providers/${id}`, { method: 'DELETE' }),

  fetchProviderModels: (payload: FetchModelsPayload) =>
    request<{ models: ProviderModelInfo[] }>('/api/providers/fetch-models', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  appInfo: () => request<AppInfo>('/api/app/info'),

  checkUpdate: () => request<UpdateInfo>('/api/app/update'),

  startDownload: () => request<{ taskId: string }>('/api/app/download', { method: 'POST' }),

  downloadProgress: (taskId: string) =>
    request<DownloadProgress>(`/api/app/download/${taskId}`),
};
