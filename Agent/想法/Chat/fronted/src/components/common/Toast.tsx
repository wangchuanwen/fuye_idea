import { useApp } from '../../state/AppContext';
import styles from '../../styles/Toast.module.css';

export function ToastHost() {
  const { toast } = useApp();
  if (!toast) return null;
  return (
    <div className={styles.wrap} key={toast.id}>
      <div className={`${styles.toast} ${styles[toast.kind]}`}>{toast.message}</div>
    </div>
  );
}
