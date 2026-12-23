import { useEffect, useState } from 'react';
import type { Workspace } from '../../api/types';
import { Modal } from '../common/Modal';
import buttons from '../../styles/buttons.module.css';
import styles from '../../styles/DeleteWorkspaceDialog.module.css';

type Stage = 'workspace' | 'sessions' | 'final';

interface DeleteWorkspaceDialogProps {
  open: boolean;
  workspace: Workspace | null;
  onClose: () => void;
  onConfirm: (keepSessions: boolean) => void;
}

export function DeleteWorkspaceDialog({
  open,
  workspace,
  onClose,
  onConfirm,
}: DeleteWorkspaceDialogProps) {
  const [stage, setStage] = useState<Stage>('workspace');

  useEffect(() => {
    if (open) setStage('workspace');
  }, [open, workspace?.id]);

  const name = workspace?.name ?? '';
  const title =
    stage === 'workspace' ? '删除工作区' : stage === 'sessions' ? '确认删除会话记录' : '删除会话记录';
  const subtitle =
    stage === 'workspace'
      ? `将把“${name}”从工作区列表中移除。文件夹会保留。`
      : stage === 'sessions'
        ? '确认会话记录会是否保留，如果保留，其会话将显示在“未分组”下。'
        : '删除会将该工作区的所有会话删除掉，包括库中记录，此操作不可撤销。';

  const footer =
    stage === 'workspace' ? (
      <>
        <button className={buttons.secondary} onClick={onClose}>
          取消
        </button>
        <button className={buttons.danger} onClick={() => setStage('sessions')}>
          删除工作区
        </button>
      </>
    ) : stage === 'sessions' ? (
      <>
        <button className={buttons.ghost} onClick={onClose}>
          取消
        </button>
        <button
          className={buttons.secondary}
          onClick={() => {
            onConfirm(true);
            onClose();
          }}
        >
          保留会话记录
        </button>
        <button className={buttons.danger} onClick={() => setStage('final')}>
          删除会话记录
        </button>
      </>
    ) : (
      <>
        <button className={buttons.secondary} onClick={onClose}>
          取消
        </button>
        <button
          className={buttons.danger}
          onClick={() => {
            onConfirm(false);
            onClose();
          }}
        >
          确认删除
        </button>
      </>
    );

  return (
    <Modal
      open={open}
      title={title}
      onClose={onClose}
      closeOnOverlay={stage === 'workspace'}
      width={420}
      footer={footer}
    >
      <p className={styles.subtitle}>{subtitle}</p>
      {stage === 'final' && <p className={styles.warning}>该操作会永久删除，无法恢复。</p>}
    </Modal>
  );
}
