import { useEffect, useRef, useState } from 'react';
import type { ProviderModelInfo } from '../../api/types';
import { Icon } from '../common/Icon';
import { ModelSelection } from './ModelSelection';
import styles from '../../styles/ModelConfigEditor.module.css';

/** 推理等级的一个档位（档位名 + 实际请求参数值）。 */
export interface ReasoningTierItem {
  level: string;
  apiValue: string;
}

/** 单个模型的完整配置（名称、窗口、输出、输入类型、推理等级）。 */
export interface ModelConfigItem {
  name: string;
  displayName: string;
  contextWindow: string;
  maxOutput: string;
  inputText: boolean;
  inputImage: boolean;
  reasoningEnabled: boolean;
  tiers: ReasoningTierItem[];
}

const LEVELS = ['low', 'medium', 'high'];
const TOOLTIP_TEXT =
  'API 参数值会写入请求的推理强度字段（如 OpenAI 的 reasoning_effort），默认与档位名相同；如有不同，以模型提供商的 API 文档为准。只有模型支持关闭思考时才添加 Off；它不需要填写参数值，配置中已写入的值会保留并发送。';

/**
 * 创建一个模型配置对象。
 * @param name 模型 ID（请求时使用）
 * @param meta 从厂商接口解析到的窗口/输出上限
 * @param displayName 展示名称，默认与模型 ID 相同
 */
export function createModelConfig(
  name = '',
  meta?: { contextWindow?: string | null; maxOutput?: string | null },
  displayName = '',
): ModelConfigItem {
  return {
    name,
    displayName: displayName || name,
    contextWindow: meta?.contextWindow ?? '',
    maxOutput: meta?.maxOutput ?? '',
    inputText: true,
    inputImage: true,
    reasoningEnabled: false,
    tiers: [],
  };
}

/** 获取可用模型的回调：返回带元信息的模型列表。 */
type FetchModels = () => Promise<ProviderModelInfo[]>;

/**
 * 模型元信息编辑区：上下文窗口、最大输出、输入类型与推理等级。
 * 添加提供商与编辑提供商共用。
 */
export function ModelConfigFields({
  config,
  onChange,
}: {
  config: ModelConfigItem;
  onChange: (next: ModelConfigItem) => void;
}) {
  const [tooltipOpen, setTooltipOpen] = useState(false);
  const helpRef = useRef<HTMLSpanElement | null>(null);

  // 点击问号以外的区域关闭说明气泡
  useEffect(() => {
    if (!tooltipOpen) return;
    const handle = (event: MouseEvent) => {
      if (helpRef.current?.contains(event.target as Node)) return;
      setTooltipOpen(false);
    };
    window.addEventListener('click', handle, true);
    return () => window.removeEventListener('click', handle, true);
  }, [tooltipOpen]);

  const patch = (partial: Partial<ModelConfigItem>) => onChange({ ...config, ...partial });

  /** 新增一个推理档位，优先选择尚未使用的档位名。 */
  const addTier = () => {
    const used = new Set(config.tiers.map((tier) => tier.level));
    const level = LEVELS.find((item) => !used.has(item)) ?? 'high';
    patch({ tiers: [...config.tiers, { level, apiValue: level }] });
  };

  return (
    <>
      <div className={styles.grid}>
        <label className={styles.field}>
          <span className={styles.label}>上下文窗口</span>
          <input
            className={styles.input}
            value={config.contextWindow}
            placeholder="1M"
            onChange={(event) => patch({ contextWindow: event.target.value })}
          />
        </label>
        <label className={styles.field}>
          <span className={styles.label}>最大输出 token 数</span>
          <input
            className={styles.input}
            value={config.maxOutput}
            placeholder="128K"
            onChange={(event) => patch({ maxOutput: event.target.value })}
          />
        </label>
      </div>

      <div className={styles.field}>
        <span className={styles.label}>输入类型</span>
        <div className={styles.checks}>
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={config.inputText}
              onChange={(event) => patch({ inputText: event.target.checked })}
            />
            <span>文本</span>
          </label>
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={config.inputImage}
              onChange={(event) => patch({ inputImage: event.target.checked })}
            />
            <span>图片</span>
          </label>
        </div>
      </div>

      <div className={styles.reasoningHead}>
        <span className={styles.helpWrap} ref={helpRef}>
          <span className={styles.helpLabel}>推理等级</span>
          <button
            className={styles.helpButton}
            onClick={() => setTooltipOpen((prev) => !prev)}
            aria-label="推理等级说明"
          >
            ?
          </button>
          {tooltipOpen && (
            <span className={styles.tooltip} role="tooltip">
              {TOOLTIP_TEXT}
            </span>
          )}
        </span>
        <label className={styles.switch}>
          <input
            type="checkbox"
            checked={config.reasoningEnabled}
            onChange={(event) => {
              const enabled = event.target.checked;
              // 首次开启时填充默认三档 low/medium/high
              const tiers =
                enabled && config.tiers.length === 0
                  ? LEVELS.map((level) => ({ level, apiValue: level }))
                  : config.tiers;
              patch({ reasoningEnabled: enabled, tiers });
            }}
            aria-label="启用推理等级"
          />
          <span className={styles.slider} />
        </label>
      </div>

      {config.reasoningEnabled && (
        <div className={styles.tiers}>
          <div className={styles.tierHead}>
            <span className={styles.label}>档位</span>
            <span className={styles.label}>API 参数值</span>
            <span />
          </div>
          {config.tiers.map((tier, tierIndex) => (
            <div className={styles.tierRow} key={`${tier.level}-${tierIndex}`}>
              <select
                className={styles.input}
                value={tier.level}
                onChange={(event) => {
                  const level = event.target.value;
                  const tiers = config.tiers.map((item, i) =>
                    i === tierIndex ? { ...item, level } : item,
                  );
                  patch({ tiers });
                }}
              >
                {LEVELS.map((level) => (
                  <option key={level} value={level}>
                    {level}
                  </option>
                ))}
              </select>
              <input
                className={styles.input}
                value={tier.apiValue}
                onChange={(event) => {
                  const apiValue = event.target.value;
                  const tiers = config.tiers.map((item, i) =>
                    i === tierIndex ? { ...item, apiValue } : item,
                  );
                  patch({ tiers });
                }}
              />
              <button
                className={styles.iconButton}
                onClick={() => patch({ tiers: config.tiers.filter((_, i) => i !== tierIndex) })}
                title="删除档位"
                aria-label="删除档位"
              >
                <Icon name="trash" size={14} />
              </button>
            </div>
          ))}
          <button className={styles.addTierButton} onClick={addTier}>
            <Icon name="plus" size={13} />
            添加档位
          </button>
        </div>
      )}
    </>
  );
}

/** 添加提供商流程中的单个模型卡片。 */
function ModelCard({
  config,
  index,
  onUpdate,
  onRemove,
}: {
  config: ModelConfigItem;
  index: number;
  onUpdate: (next: ModelConfigItem) => void;
  onRemove: () => void;
}) {
  return (
    <div className={styles.card}>
      <div className={styles.cardHeader}>
        <input
          className={styles.nameInput}
          value={config.name}
          placeholder="模型名称"
          aria-label={`模型名称 ${index + 1}`}
          onChange={(event) => onUpdate({ ...config, name: event.target.value })}
        />
        <input
          className={styles.displayInput}
          value={config.displayName}
          placeholder="显示名称"
          aria-label={`显示名称 ${index + 1}`}
          onChange={(event) => onUpdate({ ...config, displayName: event.target.value })}
        />
        <button
          className={styles.iconButton}
          onClick={onRemove}
          title="删除模型"
          aria-label={`删除模型 ${config.name || index + 1}`}
        >
          <Icon name="trash" size={15} />
        </button>
      </div>
      <ModelConfigFields config={config} onChange={onUpdate} />
    </div>
  );
}

/**
 * 模型配置编辑器：获取可用模型 → 勾选 → 生成模型配置卡片。
 */
export function ModelConfigEditor({
  configs,
  onChange,
  onFetch,
  fetching,
  fetchDisabled,
  emptyHint,
}: {
  configs: ModelConfigItem[];
  onChange: (configs: ModelConfigItem[]) => void;
  onFetch: FetchModels;
  fetching: boolean;
  fetchDisabled: boolean;
  emptyHint: string;
}) {
  // 待选择的模型列表；为空表示当前不展示勾选面板
  const [pending, setPending] = useState<ProviderModelInfo[] | null>(null);

  /** 调用后端获取可用模型，成功后展示勾选面板。 */
  const handleFetch = async () => {
    const models = await onFetch();
    if (models.length === 0) return;
    setPending(models);
  };

  /** 合并勾选结果：保留已有模型配置，新模型使用接口元信息或占位值。 */
  const confirmSelection = (selected: ProviderModelInfo[]) => {
    const existing = new Map(configs.map((item) => [item.name, item]));
    const next = selected.map(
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
    );
    onChange(next);
    setPending(null);
  };

  return (
    <div className={styles.wrap}>
      <div className={styles.headerRow}>
        <span className={styles.label}>模型</span>
        <button
          className={styles.fetchButton}
          onClick={() => void handleFetch()}
          disabled={fetchDisabled || fetching}
        >
          {fetching ? '获取中…' : '获取可用模型'}
        </button>
      </div>

      {pending && (
        <ModelSelection
          models={pending}
          onConfirm={confirmSelection}
          onCancel={() => setPending(null)}
        />
      )}

      {configs.length === 0 && !pending && <div className={styles.empty}>{emptyHint}</div>}

      {configs.map((config, index) => (
        <ModelCard
          key={index}
          index={index}
          config={config}
          onUpdate={(next) => onChange(configs.map((item, i) => (i === index ? next : item)))}
          onRemove={() => onChange(configs.filter((_, i) => i !== index))}
        />
      ))}

      <button
        className={styles.addModelButton}
        onClick={() => onChange([...configs, createModelConfig()])}
      >
        <Icon name="plus" size={14} />
        添加模型
      </button>
    </div>
  );
}
