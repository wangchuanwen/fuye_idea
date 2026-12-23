import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api/client';
import type { ModelProvider } from '../../api/types';
import { useApp } from '../../state/AppContext';
import { Icon } from '../common/Icon';
import { ConfirmDialog } from './ConfirmDialog';
import { AddProviderDialog } from './AddProviderDialog';
import { ProviderCard } from './ProviderCard';
import styles from '../../styles/ModelSettingsPanel.module.css';

interface ModelSettingsPanelProps {
  currentModel: string;
  onSelectModel: (model: string) => void;
}

/**
 * 模型设置主面板：展示当前模型、已添加的模型提供商列表与添加入口。
 * 提供商卡片支持展开编辑；绿色圆点代表真实请求验证可用。
 */
export function ModelSettingsPanel({ currentModel, onSelectModel }: ModelSettingsPanelProps) {
  const { notify } = useApp();
  const [providers, setProviders] = useState<ModelProvider[]>([]);
  const [loading, setLoading] = useState(true);
  const [addOpen, setAddOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ModelProvider | null>(null);

  /** 拉取提供商列表。 */
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await api.listProviders();
      setProviders(list);
      // 加载后异步验证每个提供商是否真实可用（不阻塞页面）
      list.forEach((provider) => {
        api
          .verifyProvider(provider.id)
          .then((result) => {
            setProviders((prev) =>
              prev.map((item) =>
                item.id === provider.id ? { ...item, verified: result.verified } : item,
              ),
            );
          })
          .catch(() => {
            setProviders((prev) =>
              prev.map((item) =>
                item.id === provider.id ? { ...item, verified: false } : item,
              ),
            );
          });
      });
    } catch (error) {
      notify(error instanceof Error ? error.message : '获取模型供应商失败', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  /** 主动验证单个提供商并刷新其绿点状态。 */
  const verifyOne = (providerId: string) => {
    api
      .verifyProvider(providerId)
      .then((result) => {
        setProviders((prev) =>
          prev.map((item) =>
            item.id === providerId ? { ...item, verified: result.verified } : item,
          ),
        );
      })
      .catch(() => {
        setProviders((prev) =>
          prev.map((item) => (item.id === providerId ? { ...item, verified: false } : item)),
        );
      });
  };

  /** 新增提供商保存成功后的处理。 */
  const handleSaved = (provider: ModelProvider) => {
    setProviders((prev) => [...prev, provider]);
    if (!currentModel && provider.models.length > 0) {
      onSelectModel(provider.models[0]);
    }
    verifyOne(provider.id);
  };

  /** 提供商编辑保存成功后的处理：若当前模型被移除，则同步后端回退结果。 */
  const handleChanged = (updated: ModelProvider) => {
    setProviders((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    if (currentModel && !updated.models.includes(currentModel)) {
      api
        .getSettings()
        .then((settings) => onSelectModel(settings.model))
        .catch(() => onSelectModel(''));
    }
  };

  /** 删除提供商；如当前模型受影响，同步后端的自动回退结果。 */
  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.deleteProvider(deleteTarget.id);
      const settings = await api.getSettings();
      onSelectModel(settings.model);
      notify('提供商已删除', 'success');
      await load();
    } catch (error) {
      notify(error instanceof Error ? error.message : '删除提供商失败', 'error');
    } finally {
      setDeleteTarget(null);
    }
  };

  return (
    <div className={styles.panel}>
      <p className={styles.subtitle}>填入各提供商的 API 密钥即可使用其模型。</p>

      <div className={styles.currentRow}>
        <span className={styles.currentLabel}>当前使用的模型</span>
        <span className={styles.currentValue}>{currentModel || '未选择'}</span>
      </div>

      <div className={styles.listTitle}>已添加的模型</div>

      {loading ? (
        <div className={styles.empty}>加载中…</div>
      ) : providers.length === 0 ? (
        <div className={styles.empty}>还没有添加模型供应商，点击下方按钮开始添加。</div>
      ) : (
        <div className={styles.providers}>
          {providers.map((provider) => (
            <ProviderCard
              key={provider.id}
              provider={provider}
              currentModel={currentModel}
              onSelectModel={onSelectModel}
              onChanged={handleChanged}
              onRequestDelete={setDeleteTarget}
              onVerify={verifyOne}
            />
          ))}
        </div>
      )}

      <button className={styles.addButton} onClick={() => setAddOpen(true)}>
        <Icon name="plus" size={15} />
        添加模型供应商
      </button>

      <AddProviderDialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onSaved={handleSaved}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        title="删除模型供应商"
        description={`确认删除“${deleteTarget?.displayName ?? ''}”？该提供商下的模型将无法继续选择。`}
        confirmText="删除"
        danger
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}
