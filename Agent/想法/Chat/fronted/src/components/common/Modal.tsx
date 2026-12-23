import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';
import styles from '../../styles/Modal.module.css';

interface ModalProps {
  open: boolean;
  title?: ReactNode;
  onClose?: () => void;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
  closeOnOverlay?: boolean;
  hideClose?: boolean;
}

export function Modal({
  open,
  title,
  onClose,
  children,
  footer,
  width = 420,
  closeOnOverlay = false,
  hideClose = false,
}: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  useEffect(() => {
    if (!open || !onClose) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      className={styles.overlay}
      onMouseDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (closeOnOverlay) onClose?.();
      }}
    >
      <div
        className={styles.dialog}
        style={{ width }}
        role="dialog"
        aria-modal="true"
        onMouseDown={(event) => event.stopPropagation()}
      >
        {(title || (!hideClose && onClose)) && (
          <div className={styles.header}>
            {title ? <div className={styles.title}>{title}</div> : <span />}
            {!hideClose && onClose && (
              <button className={styles.closeButton} onClick={onClose} aria-label="关闭">
                <Icon name="close" size={18} />
              </button>
            )}
          </div>
        )}
        <div className={styles.body}>{children}</div>
        {footer && <div className={styles.footer}>{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
