import { Icon } from '../common/Icon';
import { useApp } from '../../state/AppContext';
import styles from '../../styles/UserPanel.module.css';

export function UserPanel({ onOpenSettings }: { onOpenSettings: () => void }) {
  const { settings } = useApp();
  const nickname = settings?.nickname ?? '开发者';
  return (
    <div className={styles.wrap}>
      <div className={styles.user}>
        <span className={styles.avatar}>
          <Icon name="user" size={15} />
        </span>
        <span className={styles.nickname}>{nickname}</span>
      </div>
      <button className={styles.settings} onClick={onOpenSettings} title="设置" aria-label="设置">
        <Icon name="settings" size={17} />
      </button>
    </div>
  );
}
