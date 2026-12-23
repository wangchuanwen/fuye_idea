import { useEffect, useRef, useState } from 'react';
import { api } from '../../api/client';
import type { DownloadProgress, UpdateInfo } from '../../api/types';
import { useApp } from '../../state/AppContext';
import { Modal } from '../common/Modal';
import buttons from '../../styles/buttons.module.css';
import styles from '../../styles/UpdateDialog.module.css';

type Phase = 'checking' | 'hasUpdate' | 'noUpdate' | 'downloading' | 'downloaded';

export function UpdateDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { notify } = useApp();
  const [phase, setPhase] = useState<Phase>('checking');
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  const [progress, setProgress] = useState<DownloadProgress | null>(null);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    if (!open) return;
    setPhase('checking');
    setInfo(null);
    setProgress(null);
    api
      .checkUpdate()
      .then((result) => {
        setInfo(result);
        setPhase(result.hasUpdate ? 'hasUpdate' : 'noUpdate');
      })
      .catch((error: unknown) => {
        notify(error instanceof Error ? error.message : '检查更新失败', 'error');
        onClose();
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    return () => {
      if (timer.current) window.clearInterval(timer.current);
    };
  }, []);

  useEffect(() => {
    if (!open && timer.current) {
      window.clearInterval(timer.current);
      timer.current = null;
    }
  }, [open]);

  const startDownload = async () => {
    try {
      const { taskId } = await api.startDownload();
      setPhase('downloading');
      timer.current = window.setInterval(async () => {
        try {
          const state = await api.downloadProgress(taskId);
          setProgress(state);
          if (state.status === 'done') {
            if (timer.current) window.clearInterval(timer.current);
            timer.current = null;
            setPhase('downloaded');
          }
        } catch {
          // ignore transient polling errors
        }
      }, 400);
    } catch (error) {
      notify(error instanceof Error ? error.message : '下载失败', 'error');
    }
  };

  const restart = () => {
    notify('更新包已下载完成，重启后完成安装（演示环境不会真正重启）', 'success');
    onClose();
  };

  const title =
    phase === 'checking'
      ? '正在检查更新'
      : phase === 'hasUpdate'
        ? `发现新版本 ${info?.latestVersion ?? ''}`
        : phase === 'noUpdate'
          ? '已是最新版本'
          : phase === 'downloading'
            ? '正在下载更新'
            : '更新已下载完成';

  const subtitle =
    phase === 'checking'
      ? '请稍候，正在获取最新版本信息'
      : phase === 'hasUpdate'
        ? '下载完成后，可安装并重启应用'
        : phase === 'noUpdate'
          ? '暂无新版本'
          : phase === 'downloading'
            ? '下载过程中请保持应用开启'
            : '可立即重启应用完成安装';

  return (
    <Modal
      open={open}
      onClose={onClose}
      hideClose
      width={392}
      footer={
        phase === 'hasUpdate' ? (
          <>
            <button className={buttons.secondary} onClick={onClose}>
              稍后
            </button>
            <button className={buttons.primary} onClick={() => void startDownload()}>
              下载更新
            </button>
          </>
        ) : phase === 'noUpdate' ? (
          <button className={buttons.primary} onClick={onClose}>
            确定
          </button>
        ) : phase === 'downloaded' ? (
          <>
            <button className={buttons.secondary} onClick={onClose}>
              稍后
            </button>
            <button className={buttons.primary} onClick={restart}>
              重启并安装
            </button>
          </>
        ) : (
          <button className={buttons.secondary} onClick={onClose}>
            取消
          </button>
        )
      }
    >
      <button className={styles.close} onClick={onClose} aria-label="关闭">
        ×
      </button>
      <div className={styles.content}>
        <div className={styles.title}>{title}</div>
        <div className={styles.subtitle}>{subtitle}</div>
        {phase === 'hasUpdate' && info && (
          <div className={styles.meta}>
            {info.packageSize} · 当前版本 {info.currentVersion}
          </div>
        )}
        {(phase === 'downloading' || phase === 'downloaded') && (
          <div className={styles.progressBlock}>
            <div className={styles.progressBar}>
              <div
                className={styles.progressFill}
                style={{ width: `${phase === 'downloaded' ? 100 : (progress?.progress ?? 0)}%` }}
              />
            </div>
            <div className={styles.progressText}>
              <span>{phase === 'downloaded' ? '下载完成' : `${progress?.progress ?? 0}%`}</span>
              <span>{progress?.speed ?? ''}</span>
            </div>
          </div>
        )}
        {phase === 'hasUpdate' && info && (
          <div className={styles.notes}>
            {info.notes.split('\n').map((line) => (
              <div key={line}>{line}</div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
