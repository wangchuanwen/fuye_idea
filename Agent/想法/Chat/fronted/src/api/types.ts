export interface Workspace {
  id: string;
  name: string;
  path: string;
  isDefault: boolean;
  isUngrouped: boolean;
  createdAt: number;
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
