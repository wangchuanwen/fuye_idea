import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import type {
  ModelConfigPayload,
  ModelProvider,
  ProviderCatalog,
  ProviderCatalogEntry,
  ProviderModelInfo,
} from '../../api/types';
import { useApp } from '../../state/AppContext';
import { Modal } from '../common/Modal';
import { Icon } from '../common/Icon';
import {
  ModelConfigEditor,
  type ModelConfigItem,
} from './ModelConfigEditor';
import styles from '../../styles/AddProviderDialog.module.css';

type TabKey = 'builtin' | 'custom';

interface AddProviderDialogProps {
  open: boolean;
  onClose: () => void;
  onSaved: (provider: ModelProvider) => void;
}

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

export function AddProviderDialog({ open, onClose, onSaved }: AddProviderDialogProps) {
  const { settings, notify } = useApp();
  const [tab, setTab] = useState<TabKey>('builtin');
  const [catalog, setCatalog] = useState<ProviderCatalog | null>(null);

  const [builtinKey, setBuiltinKey] = useState('deepseek');
  const [builtinApiKey, setBuiltinApiKey] = useState('');
  const [builtinConfigs, setBuiltinConfigs] = useState<ModelConfigItem[]>([]);

  const [customKey, setCustomKey] = useState('');
  const [customName, setCustomName] = useState('');
  const [customProtocol, setCustomProtocol] = useState('openai-chat');
  const [customBase, setCustomBase] = useState('');
  const [customApiKey, setCustomApiKey] = useState('');
  const [customConfigs, setCustomConfigs] = useState<ModelConfigItem[]>([]);

  const [temperature, setTemperature] = useState(0.7);
  const [maxTokens, setMaxTokens] = useState(4096);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTab('builtin');
    setBuiltinApiKey('');
    setBuiltinConfigs([]);
    setCustomKey('');
    setCustomName('');
    setCustomProtocol('openai-chat');
    setCustomBase('');
    setCustomApiKey('');
    setCustomConfigs([]);
    setAdvancedOpen(false);
    setSubmitting(false);
    setTemperature(settings?.temperature ?? 0.7);
    setMaxTokens(settings?.maxTokens ?? 4096);
    api
      .providerCatalog()
      .then((result) => {
        setCatalog(result);
        if (result.providers.length > 0) setBuiltinKey(result.providers[0].key);
      })
      .catch((error: unknown) =>
        notify(error instanceof Error ? error.message : '获取提供商目录失败', 'error'),
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, settings]);

  const entry: ProviderCatalogEntry | undefined = catalog?.providers.find(
    (item) => item.key === builtinKey,
  );

  const fetchModels = async (): Promise<ProviderModelInfo[]> => {
    setFetching(true);
    try {
      const result = await api.fetchProviderModels({
        kind: tab,
        provider_key: tab === 'builtin' ? builtinKey : customKey,
        api_protocol: customProtocol,
        api_base: customBase,
        api_key: tab === 'builtin' ? builtinApiKey : customApiKey,
      });
      notify(`已获取 ${result.models.length} 个可用模型`, 'success');
      return result.models;
    } catch (error) {
      notify(error instanceof Error ? error.message : '获取可用模型失败', 'error');
      return [];
    } finally {
      setFetching(false);
    }
  };

  const submit = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      let provider: ModelProvider;
      if (tab === 'builtin') {
        const payload = toPayload(builtinConfigs);
        provider = await api.createProvider({
          kind: 'builtin',
          provider_key: builtinKey,
          api_key: builtinApiKey,
          models: payload.models,
          model_configs: payload.model_configs,
        });
        if (temperature !== settings?.temperature || maxTokens !== settings?.maxTokens) {
          await api.updateSettings({ temperature, maxTokens });
        }
      } else {
        const payload = toPayload(customConfigs);
        provider = await api.createProvider({
          kind: 'custom',
          provider_key: customKey,
          display_name: customName,
          api_protocol: customProtocol,
          api_base: customBase,
          api_key: customApiKey,
          models: payload.models,
          model_configs: payload.model_configs,
        });
      }
      notify('保存成功', 'success');
      onSaved(provider);
      onClose();
    } catch (error) {
      notify(error instanceof Error ? error.message : '保存失败', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const customValid =
    customKey.trim().length > 0 &&
    customName.trim().length > 0 &&
    customBase.trim().length > 0;

  return (
    <Modal
      open={open}
      title="添加模型供应商"
      onClose={onClose}
      closeOnOverlay
      width={680}
      footer={
        <>
          <button className={styles.cancelButton} onClick={onClose}>
            取消
          </button>
          <button
            className={styles.submitButton}
            onClick={() => void submit()}
            disabled={submitting || (tab === 'custom' && !customValid)}
          >
            {tab === 'builtin' ? '保存' : '创建提供商'}
          </button>
        </>
      }
    >
      <div className={styles.dialogBody}>
        <div className={styles.tabs}>
          <button
            className={`${styles.tab} ${tab === 'builtin' ? styles.tabActive : ''}`}
            onClick={() => setTab('builtin')}
          >
            第三方模型供应商
          </button>
          <button
            className={`${styles.tab} ${tab === 'custom' ? styles.tabActive : ''}`}
            onClick={() => setTab('custom')}
          >
            自定义模型 API
          </button>
        </div>

        {tab === 'builtin' ? (
          <>
            <p className={styles.description}>
              从内置目录中选择 OpenAI、Anthropic、Kimi 等提供商，填入其 API 密钥即可使用。
            </p>

            <div className={styles.field}>
              <span className={styles.fieldLabel}>提供商</span>
              <select
                className={styles.input}
                value={builtinKey}
                onChange={(event) => {
                  setBuiltinKey(event.target.value);
                  setBuiltinConfigs([]);
                }}
              >
                {(catalog?.providers ?? []).map((item) => (
                  <option key={item.key} value={item.key}>
                    {item.key}
                  </option>
                ))}
              </select>
            </div>

            <div className={styles.field}>
              <span className={styles.fieldLabel}>
                API 密钥
                <span className={styles.helpDot} title="密钥仅保存在本地后端，不会回传到页面">
                  ?
                </span>
              </span>
              <input
                className={styles.input}
                value={builtinApiKey}
                placeholder={`留空使用环境认证（${entry?.env ?? 'API_KEY'}）`}
                onChange={(event) => setBuiltinApiKey(event.target.value)}
                type="password"
              />
              {!builtinApiKey && (
                <span className={styles.warning}>
                  未检测到环境变量。请填写 API 密钥，或设置环境变量 {entry?.env ?? 'API_KEY'}。
                </span>
              )}
            </div>

            <ModelConfigEditor
              configs={builtinConfigs}
              onChange={setBuiltinConfigs}
              onFetch={fetchModels}
              fetching={fetching}
              fetchDisabled={!builtinKey}
              emptyHint="正在使用内置目录的全部模型；获取并选择模型后，只提供列表中的模型"
            />

            <div className={styles.advanced}>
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
                    <span className={styles.fieldLabel}>温度</span>
                    <span className={styles.advancedValue}>{temperature.toFixed(1)}</span>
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
                    <span className={styles.fieldLabel}>最大输出 Token</span>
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
            </div>
          </>
        ) : (
          <>
            <p className={styles.description}>
              连接中转站、自部署服务或其他兼容 OpenAI / Anthropic / Gemini 协议的接口，需填写
              API 地址、协议和模型。
            </p>

            <div className={styles.grid}>
              <div className={styles.field}>
                <span className={styles.fieldLabel}>Provider ID</span>
                <input
                  className={styles.input}
                  value={customKey}
                  placeholder="acme-gateway"
                  onChange={(event) => setCustomKey(event.target.value)}
                />
                <span className={styles.hint}>
                  以小写字母开头的标识，在请求中唯一标识该提供商，并用于派生凭据名。
                </span>
              </div>
              <div className={styles.field}>
                <span className={styles.fieldLabel}>显示名称</span>
                <input
                  className={styles.input}
                  value={customName}
                  placeholder="显示名称"
                  onChange={(event) => setCustomName(event.target.value)}
                />
              </div>
              <div className={styles.field}>
                <span className={styles.fieldLabel}>API 协议</span>
                <select
                  className={styles.input}
                  value={customProtocol}
                  onChange={(event) => setCustomProtocol(event.target.value)}
                >
                  {(catalog?.protocols ?? []).map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className={styles.field}>
                <span className={styles.fieldLabel}>API 地址</span>
                <input
                  className={styles.input}
                  value={customBase}
                  placeholder="https://gateway.example/v1"
                  onChange={(event) => setCustomBase(event.target.value)}
                />
              </div>
            </div>

            <div className={styles.field}>
              <span className={styles.fieldLabel}>API 密钥</span>
              <input
                className={styles.input}
                value={customApiKey}
                placeholder="输入 API 密钥"
                onChange={(event) => setCustomApiKey(event.target.value)}
                type="password"
              />
            </div>

            <ModelConfigEditor
              configs={customConfigs}
              onChange={setCustomConfigs}
              onFetch={fetchModels}
              fetching={fetching}
              fetchDisabled={!customBase.trim()}
              emptyHint="尚未添加模型；获取或添加模型后，只提供列表中的模型"
            />
          </>
        )}
      </div>
    </Modal>
  );
}
