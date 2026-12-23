import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import type { AppInfo } from '../../api/types';
import { useApp } from '../../state/AppContext';
import { Modal } from '../common/Modal';
import buttons from '../../styles/buttons.module.css';
import styles from '../../styles/AboutDialog.module.css';

export function AboutDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { notify } = useApp();
  const [info, setInfo] = useState<AppInfo | null>(null);

  useEffect(() => {
    if (!open) return;
    api
      .appInfo()
      .then(setInfo)
      .catch((error: unknown) =>
        notify(error instanceof Error ? error.message : '获取应用信息失败', 'error'),
      );
  }, [open, notify]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      hideClose
      width={368}
      footer={
        <button className={buttons.primary} onClick={onClose}>
          确定
        </button>
      }
    >
      <button className={styles.close} onClick={onClose} aria-label="关闭">
        ×
      </button>
      <div className={styles.content}>
        <div className={styles.logo}>✦</div>
        <div className={styles.name}>{info?.name ?? '快捷'}</div>
        <div className={styles.version}>版本号 {info?.version ?? '0.1.0'}</div>
      </div>
    </Modal>
  );
}
