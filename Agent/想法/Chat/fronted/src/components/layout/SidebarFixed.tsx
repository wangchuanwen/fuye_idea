import { Icon } from '../common/Icon';
import { useApp } from '../../state/AppContext';
import styles from '../../styles/SidebarFixed.module.css';

export function SidebarFixed() {
  const { collapsed, toggleCollapse, startNewSession } = useApp();

  return (
    <div className={styles.wrap}>
      <div className={styles.brandRow}>
        <div className={styles.brand}>
          <span className={styles.logo}>
            <Icon name="sparkles" size={15} />
          </span>
          <span className={styles.name}>快捷</span>
        </div>
        <button
          className={styles.collapseButton}
          onClick={toggleCollapse}
          title={collapsed ? '展开侧栏' : '收起侧栏'}
          aria-label="展开收起按钮"
        >
          <Icon name={collapsed ? 'expand' : 'collapse'} size={16} />
        </button>
      </div>

      <button className={styles.newSession} onClick={() => void startNewSession()}>
        <span className={styles.plusCircle}>
          <Icon name="plus" size={13} strokeWidth={2.2} />
        </span>
        新会话
      </button>
    </div>
  );
}
