import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import type {
  ModelConfigPayload,
  ModelProvider,
  ProviderModelInfo,
  ProviderProtocol,
} from '../../api/types';
import { useApp } from '../../state/AppContext';
import { Icon } from '../common/Icon';
import { ModelSelection } from './ModelSelection';
import {
  ModelConfigFields,
  createModelConfig,
  type ModelConfigItem,
} from './ModelConfigEditor';
import styles from '../../styles/ProviderCard.module.css';

/** 把后端保存的模型配置转换成本地可编辑结构。 */
function toLocalConfigs(provider: ModelProvider): ModelConfigItem[] {
  return provider.models.map((name) => {
    const saved = provider.modelConfigs.find((config) => config.name === name);
    if (!saved) return createModelConfig(name, undefined, name);
    return {
      name: saved.name,
      displayName: saved.display_name || saved.name,
      contextWindow: saved.context_window,
      maxOutput: saved.max_output,
      inputText: saved.input_text,
      inputImage: saved.input_image,
      reasoningEnabled: saved.reasoning_enabled,
      tiers: saved.reasoning_tiers.map((tier) => ({
        level: tier.level,
        apiValue: tier.api_value,
      })),
    };
  });
}

/** 把本地模型配置转换为后端请求体。 */
function toPayload(configs: ModelConfigItem[]): {
  models: string[];
  model_configs: ModelConfigPayload[];
} {
  const valid = configs.filter((config) => config.name.trim().length > 0);
  return {
    models: valid.map((config) => config.name.trim()),
    model_configs: valid.map((config) => ({
      name: config.name.trim(),
      display_name: config.displayName.trim() || config.name.trim(),
      context_window: config.contextWindow,
      max_output: config.maxOutput,
      input_text: config.inputText,
      input_image: config.inputImage,
      reasoning_enabled: config.reasoningEnabled,
      reasoning_tiers: config.tiers.map((tier) => ({
        level: tier.level,
        api_value: tier.apiValue,
      })),
    })),
  };
}

interface ProviderCardProps {
  provider: ModelProvider;
  currentModel: string;
  onSelectModel: (model: string) => void;
  onChanged: (provider: ModelProvider) => void;
  onRequestDelete: (provider: ModelProvider) => void;
  onVerify: (providerId: string) => void;
}

/**
 * 已添加模型的提供商卡片。
 * 非编辑态展示名称/标签/可用状态；编辑态可修改密钥、模型与模型元信息。
 */
export function ProviderCard({
  provider,
  currentModel,
  onSelectModel,
  onChanged,
  onRequestDelete,
  onVerify,
}: ProviderCardProps) {
  const { settings, notify } = useApp();
  const [editing, setEditing] = useState(false);
  const [configs, setConfigs] = useState<ModelConfigItem[]>(() => toLocalConfigs(provider));
  const [showModels, setShowModels] = useState(true);
  const [expanded, setExpanded] = useState<Record<number, boolean>>({});
  const [keyEditing, setKeyEditing] = useState(false);
  const [keyValue, setKeyValue] = useState('');
  const [keyCleared, setKeyCleared] = useState(false);
  const [pending, setPending] = useState<ProviderModelInfo[] | null>(null);
  const [fetching, setFetching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [temperature, setTemperature] = useState(settings?.temperature ?? 0.7);
  const [maxTokens, setMaxTokens] = useState(settings?.maxTokens ?? 4096);
  const [draftKey, setDraftKey] = useState(provider.providerKey);
  const [draftName, setDraftName] = useState(provider.displayName);
  const [draftBase, setDraftBase] = useState(provider.apiBase);
  const [draftProtocol, setDraftProtocol] = useState(provider.protocol);
  const [protocols, setProtocols] = useState<ProviderProtocol[]>([]);

  // 加载支持的 API 协议列表（仅自定义提供商编辑时使用）
  useEffect(() => {
    api
      .providerCatalog()
      .then((catalog) => setProtocols(catalog.protocols))
      .catch(() => setProtocols([]));
  }, []);

  /** 进入编辑态：用最新数据重新初始化草稿。 */
  const startEditing = () => {
    setConfigs(toLocalConfigs(provider));
    setKeyEditing(false);
    setKeyValue('');
    setKeyCleared(false);
    setPending(null);
    setExpanded({});
    setShowModels(true);
    setAdvancedOpen(false);
    setTemperature(settings?.temperature ?? 0.7);
    setMaxTokens(settings?.maxTokens ?? 4096);
    setDraftKey(provider.providerKey);
    setDraftName(provider.displayName);
    setDraftBase(provider.apiBase);
    setDraftProtocol(provider.protocol);
    setEditing(true);
  };

  const cancelEditing = () => {
    setEditing(false);
    setPending(null);
    setKeyEditing(false);
    setKeyValue('');
    setKeyCleared(false);
  };

  /**
   * 获取该提供商的可用模型。
   * 若用户输入了新密钥/清空了密钥，用草稿值请求；否则用后端已保存的密钥请求。
   */
  const loadAvailableModels = async (): Promise<ProviderModelInfo[]> => {
    setFetching(true);
    try {
      let models: ProviderModelInfo[];
      if (keyCleared || keyValue.trim().length > 0) {
        const response = await api.fetchProviderModels({
          kind: provider.kind,
          provider_key: provider.providerKey,
          api_protocol: provider.protocol,
          api_base: provider.apiBase,
          api_key: keyCleared ? '' : keyValue,
        });
        models = response.models;
      } else {
        const response = await api.refreshProviderModels(provider.id);
        models = response.models;
      }
      notify(`已获取 ${models.length} 个可用模型`, 'success');
      return models;
    } catch (error) {
      notify(error instanceof Error ? error.message : '获取可用模型失败', 'error');
      return [];
    } finally {
      setFetching(false);
    }
  };

  /** 打开可用模型勾选面板。 */
  const openSelection = async () => {
    const models = await loadAvailableModels();
    if (models.length > 0) setPending(models);
  };

  /** 把勾选结果合并进当前模型配置。 */
  const applyModels = (models: ProviderModelInfo[]) => {
    const existing = new Map(configs.map((item) => [item.name, item]));
    setConfigs(
      models.map(
        (model) =>
          existing.get(model.id) ??
          createModelConfig(
            model.id,
            {
              contextWindow: model.contextWindow || '1M',
              maxOutput: model.maxOutput || '128K',
            },
            model.id,
          ),
      ),
    );
  };

  /** 恢复默认：拉取全部可用模型并覆盖当前模型列表。 */
  const restoreDefault = async () => {
    const models = await loadAvailableModels();
    if (models.length > 0) {
      applyModels(models);
      notify('已恢复默认模型列表', 'success');
    }
  };

  /** 保存编辑结果到后端，并触发可用性验证。 */
  const save = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const payload = toPayload(configs);
      const updated = await api.updateProvider(provider.id, {
        ...payload,
        ...(keyCleared || keyValue.trim().length > 0
          ? { api_key: keyCleared ? '' : keyValue }
          : {}),
        ...(provider.kind === 'custom'
          ? {
              display_name: draftName,
              provider_key: draftKey,
              api_protocol: draftProtocol,
              api_base: draftBase,
            }
          : {}),
      });
      if (temperature !== settings?.temperature || maxTokens !== settings?.maxTokens) {
        await api.updateSettings({ temperature, maxTokens });
      }
      notify('保存成功', 'success');
      onChanged(updated);
      onVerify(updated.id);
      setEditing(false);
      setKeyEditing(false);
      setKeyValue('');
      setKeyCleared(false);
    } catch (error) {
      notify(error instanceof Error ? error.message : '保存失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  const keyDisplay = keyCleared
    ? '未配置'
    : provider.apiKeyMask ||
      (provider.envHint ? `未配置（将使用环境变量 ${provider.envHint}）` : '未配置');

  return (
    <div className={`${styles.card} ${editing ? styles.editing : ''}`}>
      <div className={styles.header}>
        <div className={styles.titleRow}>
          <span className={styles.name}>{provider.displayName}</span>
          {provider.kind === 'custom' && (
            <>
              <span className={styles.providerKey}>{provider.providerKey}</span>
              <span className={styles.tag}>自定义</span>
            </>
          )}
          <span
            className={`${styles.dot} ${provider.verified ? styles.dotOk : styles.dotIdle}`}
            title={provider.verified ? '已验证可用' : '未验证或当前不可用'}
          />
        </div>
        {editing ? (
          <button className={styles.deleteText} onClick={() => onRequestDelete(provider)}>
            删除
          </button>
        ) : (
          <div className={styles.actions}>
            <button className={styles.editButton} onClick={startEditing}>
              编辑
            </button>
            <button className={styles.deleteText} onClick={() => onRequestDelete(provider)}>
              删除
            </button>
          </div>
        )}
      </div>



      {editing && (
        <div className={styles.editBody}>
          {provider.kind === 'custom' && (
            <div className={styles.connGrid}>
              <label className={styles.field}>
                <span className={styles.label}>显示名称</span>
                <input
                  className={styles.input}
                  value={draftName}
                  onChange={(event) => setDraftName(event.target.value)}
                />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Provider ID</span>
                <input
                  className={styles.input}
                  value={draftKey}
                  onChange={(event) => setDraftKey(event.target.value)}
                />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>API 协议</span>
                <select
                  className={styles.input}
                  value={draftProtocol}
                  onChange={(event) => setDraftProtocol(event.target.value)}
                >
                  {protocols.map((protocol) => (
                    <option key={protocol.value} value={protocol.value}>
                      {protocol.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className={styles.field}>
                <span className={styles.label}>API 地址</span>
                <input
                  className={styles.input}
                  value={draftBase}
                  onChange={(event) => setDraftBase(event.target.value)}
                  placeholder="https://gateway.example/v1"
                />
              </label>
            </div>
          )}

          <div className={styles.section}>
            <span className={styles.label}>
              API 密钥
              <span
                className={styles.helpDot}
                title="密钥仅保存在本地后端，不会回传到页面；留空可使用环境变量"
              >
                ?
              </span>
            </span>
            <div className={styles.keyRow}>
              {keyEditing ? (
                <input
                  className={styles.input}
                  value={keyValue}
                  placeholder="输入新的 API 密钥"
                  onChange={(event) => setKeyValue(event.target.value)}
                  type="password"
                  autoFocus
                />
              ) : (
                <span className={styles.keyMask}>{keyDisplay}</span>
              )}
              <button
                className={styles.iconButton}
                title="编辑 API 密钥"
                aria-label="编辑 API 密钥"
                onClick={() => {
                  setKeyEditing(true);
                  setKeyValue('');
                  setKeyCleared(false);
                }}
              >
                <Icon name="edit" size={14} />
              </button>
              <button
                className={styles.iconButton}
                title="清除 API 密钥"
                aria-label="清除 API 密钥"
                onClick={() => {
                  setKeyCleared(true);
                  setKeyValue('');
                  setKeyEditing(false);
                }}
              >
                <Icon name="trash" size={14} />
              </button>
            </div>
          </div>

          <div className={styles.divider} />

          <div className={styles.modelsHeader}>
            <button className={styles.modelsTitle} onClick={() => setShowModels((prev) => !prev)}>
              模型
              <Icon name={showModels ? 'chevronDown' : 'chevronRight'} size={13} />
              {configs.length > 0 && <span className={styles.customized}>已自定义</span>}
              <span
                className={styles.restore}
                onClick={(event) => {
                  event.stopPropagation();
                  void restoreDefault();
                }}
              >
                恢复默认
              </span>
            </button>
            <button
              className={styles.fetchButton}
              onClick={() => void openSelection()}
              disabled={fetching}
            >
              {fetching ? '获取中…' : '获取可用模型'}
            </button>
          </div>

          {pending && (
            <ModelSelection
              models={pending}
              onConfirm={(selected) => {
                applyModels(selected);
                setPending(null);
              }}
              onCancel={() => setPending(null)}
            />
          )}

          {showModels && (
            <div className={styles.modelList}>
              {configs.map((config, index) => (
                <div className={styles.modelBlock} key={index}>
                  <div className={styles.modelRow}>
                    <button
                      className={`${styles.radio} ${config.name === currentModel ? styles.radioActive : ''}`}
                      onClick={() => config.name && onSelectModel(config.name)}
                      title="设为当前模型"
                      aria-label="设为当前模型"
                    >
                      {config.name === currentModel && <span className={styles.radioDot} />}
                    </button>
                    <span className={styles.modelName}>{config.displayName || config.name}</span>
                    <span className={styles.modelId}>{config.name}</span>
                    <button
                      className={styles.iconButton}
                      onClick={() =>
                        setExpanded((prev) => ({ ...prev, [index]: !prev[index] }))
                      }
                      title="展开模型配置"
                      aria-label="展开模型配置"
                    >
                      <Icon
                        name={expanded[index] ? 'chevronDown' : 'chevronRight'}
                        size={15}
                      />
                    </button>
                    <button
                      className={styles.iconButton}
                      onClick={() =>
                        setConfigs((prev) => prev.filter((_, i) => i !== index))
                      }
                      title="删除模型"
                      aria-label={`删除模型 ${config.name}`}
                    >
                      <Icon name="trash" size={15} />
                    </button>
                  </div>

                  {expanded[index] && (
                    <div className={styles.modelConfig}>
                      <div className={styles.nameRow}>
                        <label className={styles.field}>
                          <span className={styles.label}>模型名称</span>
                          <input
                            className={styles.input}
                            value={config.name}
                            onChange={(event) =>
                              setConfigs((prev) =>
                                prev.map((item, i) =>
                                  i === index ? { ...item, name: event.target.value } : item,
                                ),
                              )
                            }
                          />
                        </label>
                        <label className={styles.field}>
                          <span className={styles.label}>显示名称</span>
                          <input
                            className={styles.input}
                            value={config.displayName}
                            onChange={(event) =>
                              setConfigs((prev) =>
                                prev.map((item, i) =>
                                  i === index ? { ...item, displayName: event.target.value } : item,
                                ),
                              )
                            }
                          />
                        </label>
                      </div>
                      <ModelConfigFields
                        config={config}
                        onChange={(next) =>
                          setConfigs((prev) =>
                            prev.map((item, i) => (i === index ? next : item)),
                          )
                        }
                      />
                    </div>
                  )}
                </div>
              ))}

              <button
                className={styles.addModelButton}
                onClick={() => setConfigs((prev) => [...prev, createModelConfig()])}
              >
                <Icon name="plus" size={14} />
                添加模型
              </button>
            </div>
          )}

          <div className={styles.divider} />

          <button
            className={styles.advancedToggle}
            onClick={() => setAdvancedOpen((prev) => !prev)}
          >
            高级设置
            <Icon name={advancedOpen ? 'chevronDown' : 'chevronRight'} size={13} />
          </button>
          {advancedOpen && (
            <div className={styles.advancedBody}>
              <div className={styles.advancedRow}>
                <span className={styles.label}>温度</span>
                <span className={styles.value}>{temperature.toFixed(1)}</span>
              </div>
              <input
                type="range"
                min={0}
                max={2}
                step={0.1}
                value={temperature}
                onChange={(event) => setTemperature(Number(event.target.value))}
              />
              <div className={styles.advancedRow}>
                <span className={styles.label}>最大输出 Token</span>
                <input
                  className={styles.smallInput}
                  type="number"
                  min={256}
                  max={32768}
                  step={256}
                  value={maxTokens}
                  onChange={(event) => setMaxTokens(Number(event.target.value))}
                />
              </div>
            </div>
          )}

          <div className={styles.footer}>
            <button className={styles.cancelButton} onClick={cancelEditing}>
              取消
            </button>
            <button className={styles.saveButton} onClick={() => void save()} disabled={saving}>
              保存
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
