export interface Workspace {
  id: string;
  name: string;
  path: string;
  isDefault: boolean;
  isUngrouped: boolean;
  createdAt: number;
  /** 工作区文件夹的创建时间（Unix 秒）；目录不可读时为 0 */
  folderCreatedAt: number;
  sessionCount: number;
}

export interface SessionSummary {
  id: string;
  workspaceId: string;
  title: string;
  isNew: boolean;
  createdAt: number;
  updatedAt: number;
  preview: string;
  workspaceName?: string;
}

export type TrajectoryType = 'analysis' | 'tool' | 'answer';

export interface TrajectoryStep {
  type: TrajectoryType;
  title: string;
  detail: string;
  status: string;
}

export interface ChatMessage {
  id: string;
  sessionId: string;
  role: 'user' | 'assistant';
  content: string;
  round: number;
  tokens: number;
  trajectory: TrajectoryStep[];
  createdAt: number;
}

export interface SessionDetail {
  id: string;
  workspaceId: string;
  workspaceName: string;
  workspacePath: string;
  title: string;
  isNew: boolean;
  createdAt: number;
  updatedAt: number;
  rounds: number;
  totalTokens: number;
  messages: ChatMessage[];
}

export interface FileNode {
  name: string;
  path: string;
  isDir: boolean;
  size: number;
  children: FileNode[];
}

export interface FileListResult {
  root: string;
  nodes: FileNode[];
}

/** 目录浏览器的单个子目录条目。 */
export interface DirEntry {
  name: string;
  /** 绝对路径（已去环） */
  path: string;
  /** 隐藏条目：默认不展示，由页脚开关揭开 */
  hidden: boolean;
  /** 属性不可读（如系统保护目录），无法进入 */
  locked: boolean;
}

/** 一层目录列举结果；`path` 为空字符串表示根层级（盘符 / 常用入口）。 */
export interface DirListing {
  path: string;
  /** 上一级目录；根层级为 null */
  parent: string | null;
  entries: DirEntry[];
}

export interface FileContent {
  path: string;
  content: string;
  binary?: boolean;
  tooLarge?: boolean;
}

export interface AppSettings {
  theme: 'light' | 'dark';
  model: string;
  temperature: number;
  maxTokens: number;
  systemPrompt: string;
  nickname: string;
}

export interface AppInfo {
  name: string;
  version: string;
  /** 宿主是否支持原生「选择文件夹」（仅 Windows 且 comtypes 可用时为 true） */
  supportsNativePicker: boolean;
}

export interface UpdateInfo {
  hasUpdate: boolean;
  currentVersion: string;
  latestVersion: string;
  notes: string;
  packageSize: string;
}

export interface DownloadProgress {
  taskId: string;
  progress: number;
  status: 'downloading' | 'done' | 'unknown';
  speed?: string;
}

export interface CreateSessionResult {
  created: boolean;
  session: SessionDetail;
}

export interface ReasoningTierPayload {
  level: string;
  api_value: string;
}

export interface ModelConfigPayload {
  name: string;
  display_name: string;
  context_window: string;
  max_output: string;
  input_text: boolean;
  input_image: boolean;
  reasoning_enabled: boolean;
  reasoning_tiers: ReasoningTierPayload[];
}

export interface ModelProvider {
  id: string;
  kind: 'builtin' | 'custom';
  providerKey: string;
  displayName: string;
  protocol: string;
  apiBase: string;
  envHint: string;
  hasApiKey: boolean;
  apiKeyMask: string;
  models: string[];
  modelConfigs: ModelConfigPayload[];
  verified: boolean;
  createdAt: number;
}

export interface ProviderModelInfo {
  id: string;
  contextWindow?: string | null;
  maxOutput?: string | null;
}

export interface ProviderCatalogEntry {
  key: string;
  name: string;
  env: string;
  protocol: string;
  models: string[];
}

export interface ProviderProtocol {
  value: string;
  label: string;
}

export interface ProviderCatalog {
  providers: ProviderCatalogEntry[];
  protocols: ProviderProtocol[];
}

export interface ProviderPayload {
  kind: 'builtin' | 'custom';
  provider_key: string;
  display_name?: string;
  api_protocol?: string;
  api_base?: string;
  api_key?: string;
  models: string[];
  model_configs?: ModelConfigPayload[];
}

export interface ProviderUpdatePayload {
  provider_key?: string;
  display_name?: string;
  api_protocol?: string;
  api_base?: string;
  api_key?: string;
  models?: string[];
  model_configs?: ModelConfigPayload[];
}

export interface FetchModelsPayload {
  kind: 'builtin' | 'custom';
  provider_key: string;
  api_protocol?: string;
  api_base?: string;
  api_key?: string;
}
