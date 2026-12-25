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

/** 单条助手消息的用量明细（对齐 DSH 的「本轮用量」浮层）。 */
export interface MessageUsage {
  /** 输入总量（含缓存命中部分） */
  promptTokens: number;
  completionTokens: number;
  /** 缓存读取（命中）的输入 Token */
  cachedTokens: number;
  /** 缓存写入 Token（Anthropic 的 cache_creation） */
  cacheWriteTokens: number;
  /** 未命中缓存的输入 Token = 输入总量 - 缓存命中 */
  uncachedInputTokens: number;
  totalTokens: number;
  /** 0~1 的命中率 */
  cacheHitRate: number;
  /** 本次模型调用实测耗时（毫秒） */
  durationMs: number;
  /** 首 Token 时间（非流式请求为 0，前端显示「—」） */
  ttftMs: number;
  tps: number;
  model: string;
  provider: string;
  providerKey: string;
}

/** 会话级统计（输入框下方第一个胶囊与浮层）。 */
export interface SessionStats {
  rounds: number;
  /** 步数 = 成功的模型调用次数 */
  steps: number;
  promptTokens: number;
  completionTokens: number;
  cachedTokens: number;
  cacheWriteTokens: number;
  totalTokens: number;
  cacheHitRate: number;
  durationMs: number;
  tps: number;
  ttftMs: number;
}

/** 上下文窗口占用与组成（输入框下方第三个圆环与浮层）。 */
export interface ContextStats {
  usedTokens: number;
  windowTokens: number;
  ratio: number;
  systemTokens: number;
  /** 本期没有工具定义，恒为 0 */
  toolTokens: number;
  messageTokens: number;
}

export interface ChatMessage {
  id: string;
  sessionId: string;
  role: 'user' | 'assistant';
  content: string;
  round: number;
  tokens: number;
  trajectory: TrajectoryStep[];
  /** 仅助手消息有；旧消息或估算场景为 null */
  usage: MessageUsage | null;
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
  stats: SessionStats;
  context: ContextStats;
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
