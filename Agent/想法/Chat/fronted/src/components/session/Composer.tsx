import { useEffect, useRef, useState } from 'react';
import type { ContextStats, SessionStats } from '../../api/types';
import { Icon } from '../common/Icon';
import { useApp } from '../../state/AppContext';
import { SessionStatsBar } from './SessionStats';
import styles from '../../styles/Composer.module.css';

interface ComposerProps {
  disabled: boolean;
  onSend: (content: string) => Promise<boolean>;
  onOpenSettings: () => void;
  /** 会话级统计（输入框下方统计栏） */
  stats: SessionStats;
  /** 上下文窗口占用（输入框下方统计栏） */
  context: ContextStats;
  /** 是否展示统计栏（新会话还没有消息时不展示） */
  showStats: boolean;
}

/** 输入框中的可选模型条目（按提供商分组展示）。 */
interface ModelEntry {
  providerId: string;
  providerName: string;
  name: string;
  displayName: string;
}

/**
 * 消息输入框组件：右下角提供模型选择器与发送按钮。
 * 模型选择器会与设置页的提供商/模型列表联动，并在模型缺失时阻止发送。
 */
export function Composer({
  disabled,
  onSend,
  onOpenSettings,
  stats,
  context,
  showStats,
}: ComposerProps) {
  const { providers, settings, refreshProviders, setCurrentModel, notify } = useApp();
  const [value, setValue] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [query, setQuery] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const pickerRef = useRef<HTMLDivElement | null>(null);

  // 展平provider → 模型，便于搜索与展示
  const entries: ModelEntry[] = providers.flatMap((provider) =>
    provider.models.map((name) => {
      const config = provider.modelConfigs.find((item) => item.name === name);
      return {
        providerId: provider.id,
        providerName: provider.displayName,
        name,
        displayName: config?.display_name || name,
      };
    }),
  );
  const current = entries.find((entry) => entry.name === settings?.model);
  const hasModels = entries.length > 0;

  const keyword = query.trim().toLowerCase();
  const filtered = entries.filter(
    (entry) =>
      entry.name.toLowerCase().includes(keyword) ||
      entry.displayName.toLowerCase().includes(keyword) ||
      entry.providerName.toLowerCase().includes(keyword),
  );
  const groups: Array<{ providerId: string; providerName: string; models: ModelEntry[] }> = [];
  filtered.forEach((entry) => {
    const group = groups.find((item) => item.providerId === entry.providerId);
    if (group) group.models.push(entry);
    else
      groups.push({
        providerId: entry.providerId,
        providerName: entry.providerName,
        models: [entry],
      });
  });

  // 打开选择器时刷新提供商，保证与设置页联动
  useEffect(() => {
    if (!pickerOpen) return;
    setQuery('');
    void refreshProviders();
    const handle = (event: MouseEvent) => {
      if (pickerRef.current?.contains(event.target as Node)) return;
      setPickerOpen(false);
    };
    window.addEventListener('click', handle, true);
    return () => window.removeEventListener('click', handle, true);
  }, [pickerOpen, refreshProviders]);

  const resize = () => {
    const element = textareaRef.current;
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = `${Math.min(element.scrollHeight, 168)}px`;
  };

  /** 校验模型配置后再发送；无模型/模型被删除时给出明确提示。 */
  const submit = async () => {
    const content = value.trim();
    if (!content || disabled) return;
    if (!hasModels) {
      notify('未配置模型，请先在设置中添加模型供应商', 'error');
      return;
    }
    if (!current) {
      notify('请先选择模型再发送消息', 'error');
      return;
    }
    const ok = await onSend(content);
    if (!ok) return;
    setValue('');
    const element = textareaRef.current;
    if (element) element.style.height = 'auto';
  };

  const selectModel = async (entry: ModelEntry) => {
    setPickerOpen(false);
    if (entry.name !== settings?.model) {
      await setCurrentModel(entry.name);
    }
  };

  return (
    <div className={styles.composer}>
      <div className={styles.box}>
        <textarea
          ref={textareaRef}
          className={styles.textarea}
          rows={1}
          placeholder="给 Agent 发送消息…"
          value={value}
          disabled={disabled}
          onChange={(event) => {
            setValue(event.target.value);
            resize();
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void submit();
            }
          }}
        />

        <div className={styles.controls}>
          <div className={styles.pickerWrap} ref={pickerRef}>
            <button
              className={styles.modelButton}
              onClick={() => setPickerOpen((prev) => !prev)}
              title="选择模型"
            >
              {current ? current.displayName : '选择模型'}
              <Icon name={pickerOpen ? 'chevronDown' : 'chevronUp'} size={12} />
            </button>

            {pickerOpen && (
              <div className={styles.picker}>
                <div className={styles.pickerSearch}>
                  <Icon name="search" size={14} />
                  <input
                    className={styles.pickerInput}
                    placeholder="搜索模型..."
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    autoFocus
                  />
                </div>

                {!hasModels ? (
                  <div className={styles.pickerEmpty}>
                    <div className={styles.emptyTitle}>尚未配置模型</div>
                    <div className={styles.emptyText}>
                      请先在设置中添加模型供应商并配置可用的模型。
                    </div>
                    <button
                      className={styles.goSettings}
                      onClick={() => {
                        setPickerOpen(false);
                        onOpenSettings();
                      }}
                    >
                      前往设置
                    </button>
                  </div>
                ) : groups.length === 0 ? (
                  <div className={styles.pickerEmpty}>无匹配模型</div>
                ) : (
                  <div className={styles.pickerList}>
                    {groups.map((group) => (
                      <div className={styles.group} key={group.providerId}>
                        <div className={styles.groupTitle}>{group.providerName}</div>
                        {group.models.map((entry) => {
                          const selected = entry.name === settings?.model;
                          return (
                            <button
                              key={`${entry.providerId}-${entry.name}`}
                              className={`${styles.modelItem} ${selected ? styles.modelItemActive : ''}`}
                              onClick={() => void selectModel(entry)}
                            >
                              <span className={styles.modelItemName}>{entry.displayName}</span>
                              {entry.displayName !== entry.name && (
                                <span className={styles.modelItemId}>{entry.name}</span>
                              )}
                              {selected && <Icon name="check" size={15} />}
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <button
            className={styles.send}
            onClick={() => void submit()}
            disabled={disabled || !value.trim()}
            title="发送"
            aria-label="发送"
          >
            <Icon name="send" size={16} strokeWidth={2} />
          </button>
        </div>
      </div>
      {/* 状态行：左侧会话统计（有消息才展示），右侧发送快捷键提示 */}
      <div className={styles.statusRow}>
        {showStats && <SessionStatsBar stats={stats} context={context} />}
        <div className={styles.hint}>Enter 发送，Shift + Enter 换行</div>
      </div>
    </div>
  );
}
