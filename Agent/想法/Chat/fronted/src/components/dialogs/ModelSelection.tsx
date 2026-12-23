import { useState } from 'react';
import type { ProviderModelInfo } from '../../api/types';
import { Icon } from '../common/Icon';
import styles from '../../styles/ModelSelection.module.css';

/**
 * 可用模型勾选面板：默认全选，支持搜索过滤、全选/取消全选与确认。
 * 添加提供商与编辑提供商共用该组件。
 */
export function ModelSelection({
  models,
  onConfirm,
  onCancel,
}: {
  models: ProviderModelInfo[];
  onConfirm: (selected: ProviderModelInfo[]) => void;
  onCancel: () => void;
}) {
  // 默认全部选中；键为模型 ID
  const [checked, setChecked] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    models.forEach((model) => {
      initial[model.id] = true;
    });
    return initial;
  });
  const [query, setQuery] = useState('');

  const keyword = query.trim().toLowerCase();
  const visibleModels = models.filter((model) => model.id.toLowerCase().includes(keyword));
  const selectedCount = models.filter((model) => checked[model.id]).length;
  const allChecked = visibleModels.length > 0 && visibleModels.every((model) => checked[model.id]);

  return (
    <div className={styles.selector}>
      <div className={styles.searchBox}>
        <Icon name="search" size={14} />
        <input
          className={styles.searchInput}
          placeholder="搜索模型名称"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {query && (
          <button className={styles.searchClear} onClick={() => setQuery('')} aria-label="清除搜索">
            <Icon name="close" size={12} />
          </button>
        )}
      </div>

      <div className={styles.selectorHead}>
        <label className={styles.selectAll}>
          <input
            type="checkbox"
            checked={allChecked}
            onChange={(event) => {
              setChecked((prev) => {
                const next = { ...prev };
                visibleModels.forEach((model) => {
                  next[model.id] = event.target.checked;
                });
                return next;
              });
            }}
          />
          <span>全选</span>
        </label>
        <span className={styles.count}>
          已选 {selectedCount} / {models.length}
        </span>
      </div>

      <div className={styles.selectorList}>
        {visibleModels.length === 0 ? (
          <div className={styles.noMatch}>未找到匹配模型</div>
        ) : (
          visibleModels.map((model) => (
            <label className={styles.selectItem} key={model.id}>
              <input
                type="checkbox"
                checked={checked[model.id] ?? false}
                onChange={(event) =>
                  setChecked((prev) => ({ ...prev, [model.id]: event.target.checked }))
                }
              />
              <span>{model.id}</span>
              {(model.contextWindow || model.maxOutput) && (
                <span className={styles.selectMeta}>
                  {[model.contextWindow, model.maxOutput].filter(Boolean).join(' · ')}
                </span>
              )}
            </label>
          ))
        )}
      </div>

      <div className={styles.selectorActions}>
        <button className={styles.ghostButton} onClick={onCancel}>
          取消
        </button>
        <button
          className={styles.confirmButton}
          onClick={() => onConfirm(models.filter((model) => checked[model.id]))}
          disabled={selectedCount === 0}
        >
          确认选择（{selectedCount}）
        </button>
      </div>
    </div>
  );
}
