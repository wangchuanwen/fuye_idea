import { useEffect, useState } from 'react';
import type { AppSettings } from '../../api/types';
import { useApp } from '../../state/AppContext';
import { Modal } from '../common/Modal';
import { ModelSettingsPanel } from './ModelSettingsPanel';
import buttons from '../../styles/buttons.module.css';
import styles from '../../styles/SettingsDialog.module.css';

type TabKey = 'general' | 'model';

export function SettingsDialog({
  open,
  onClose,
  initialTab = 'general',
}: {
  open: boolean;
  onClose: () => void;
  initialTab?: TabKey;
}) {
  const { settings, saveSettings } = useApp();
  const [tab, setTab] = useState<TabKey>('general');
  const [draft, setDraft] = useState<AppSettings | null>(settings);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setDraft(settings);
      setTab(initialTab);
    }
  }, [open, settings, initialTab]);

  const update = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    setDraft((prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  const submit = async () => {
    if (!draft || saving) return;
    setSaving(true);
    // 保存失败时保留弹窗与当前选择，让用户看到错误提示而不是「弹窗关了但主题没变」
    const ok = await saveSettings(draft);
    setSaving(false);
    if (ok) onClose();
  };

  return (
    <Modal
      open={open}
      title={tab === 'model' ? '模型' : '设置'}
      onClose={onClose}
      closeOnOverlay
      width={tab === 'model' ? 720 : 620}
      footer={
        <>
          <button className={buttons.secondary} onClick={onClose}>
            取消
          </button>
          <button className={buttons.primary} onClick={() => void submit()} disabled={!draft}>
            保存设置
          </button>
        </>
      }
    >
      {draft && (
        <div className={styles.layout}>
          <aside className={styles.tabs}>
            <button
              className={`${styles.tab} ${tab === 'general' ? styles.tabActive : ''}`}
              onClick={() => setTab('general')}
            >
              通用设置
            </button>
            <button
              className={`${styles.tab} ${tab === 'model' ? styles.tabActive : ''}`}
              onClick={() => setTab('model')}
            >
              模型设置
            </button>
          </aside>

          <div className={styles.panel}>
            {tab === 'general' ? (
              <>
                <div className={styles.field}>
                  <span className={styles.label}>昵称</span>
                  <input
                    className={styles.input}
                    value={draft.nickname}
                    onChange={(event) => update('nickname', event.target.value)}
                  />
                </div>
                <div className={styles.field}>
                  <span className={styles.label}>主题</span>
                  <div className={styles.segmented}>
                    <button
                      className={`${styles.segment} ${draft.theme === 'light' ? styles.segmentActive : ''}`}
                      onClick={() => update('theme', 'light')}
                    >
                      浅色
                    </button>
                    <button
                      className={`${styles.segment} ${draft.theme === 'dark' ? styles.segmentActive : ''}`}
                      onClick={() => update('theme', 'dark')}
                    >
                      深色
                    </button>
                  </div>
                  <span className={styles.hint}>浅色为白底黑字，深色为黑底灰字。</span>
                </div>
              </>
            ) : (
              <ModelSettingsPanel
                currentModel={draft.model}
                onSelectModel={(model) => update('model', model)}
              />
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
