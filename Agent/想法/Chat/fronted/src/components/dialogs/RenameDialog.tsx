import { useEffect, useState } from 'react';
import { Modal } from '../common/Modal';
import buttons from '../../styles/buttons.module.css';
import styles from '../../styles/RenameDialog.module.css';

interface RenameDialogProps {
  open: boolean;
  title: string;
  label: string;
  initialValue: string;
  onClose: () => void;
  onSubmit: (value: string) => Promise<boolean>;
}

export function RenameDialog({
  open,
  title,
  label,
  initialValue,
  onClose,
  onSubmit,
}: RenameDialogProps) {
  const [value, setValue] = useState(initialValue);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setValue(initialValue);
      setSubmitting(false);
    }
  }, [open, initialValue]);

  const submit = async () => {
    const next = value.trim();
    if (!next || submitting) return;
    setSubmitting(true);
    const ok = await onSubmit(next);
    setSubmitting(false);
    if (ok) onClose();
  };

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
          <button className={buttons.primary} onClick={() => void submit()} disabled={!value.trim()}>
            确定
          </button>
        </>
      }
    >
      <div className={styles.field}>
        <label className={styles.label} htmlFor="rename-input">
          {label}
        </label>
        <input
          id="rename-input"
          className={styles.input}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void submit();
          }}
          autoFocus
        />
      </div>
    </Modal>
  );
}
