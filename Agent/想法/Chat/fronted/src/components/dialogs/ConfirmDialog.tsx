import { Modal } from '../common/Modal';
import buttons from '../../styles/buttons.module.css';
import styles from '../../styles/ConfirmDialog.module.css';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmText?: string;
  danger?: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmText = '确定',
  danger = false,
  onClose,
  onConfirm,
}: ConfirmDialogProps) {
  return (
    <Modal
      open={open}
      title={title}
      onClose={onClose}
      closeOnOverlay
      width={400}
      footer={
        <>
          <button className={buttons.secondary} onClick={onClose}>
            取消
          </button>
          <button
            className={danger ? buttons.danger : buttons.primary}
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {confirmText}
          </button>
        </>
      }
    >
      <p className={styles.description}>{description}</p>
    </Modal>
  );
}
