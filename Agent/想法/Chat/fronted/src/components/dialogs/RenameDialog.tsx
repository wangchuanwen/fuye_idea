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
  /** 可选：输入时实时校验，返回错误文案（在输入框下红字展示）或 null。 */
  validate?: (value: string) => string | null;
}

export function RenameDialog({
  open,
  title,
  label,
  initialValue,
  onClose,
  onSubmit,
  validate,
}: RenameDialogProps) {
  const [value, setValue] = useState(initialValue);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setValue(initialValue);
      setSubmitting(false);
    }
  }, [open, initialValue]);

  const trimmed = value.trim();
  const error = trimmed && validate ? validate(trimmed) : null;

  const submit = async () => {
    if (!trimmed || submitting || error) return;
    setSubmitting(true);
    const ok = await onSubmit(trimmed);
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
          <button
            className={buttons.primary}
            onClick={() => void submit()}
            disabled={!trimmed || Boolean(error)}
          >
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
          className={`${styles.input} ${error ? styles.inputError : ''}`}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void submit();
          }}
          aria-invalid={Boolean(error)}
          autoFocus
        />
        {error && <div className={styles.error}>{error}</div>}
      </div>
    </Modal>
  );
}
