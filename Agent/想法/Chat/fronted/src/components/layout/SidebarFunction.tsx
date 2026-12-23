import { Icon, type IconName } from '../common/Icon';
import { useApp, type ViewKey } from '../../state/AppContext';
import styles from '../../styles/SidebarFunction.module.css';

interface NavItem {
  key: string;
  label: string;
  icon: IconName;
  view?: ViewKey;
  phase2?: boolean;
}

const items: NavItem[] = [
  { key: 'workbench', label: '工作台', icon: 'grid', view: 'workbench' },
  { key: 'automation', label: '自动化任务', icon: 'bolt', view: 'automation' },
  { key: 'more', label: '更多', icon: 'more', phase2: true },
];

export function SidebarFunction() {
  const { view, setView, notify } = useApp();
  return (
    <nav className={styles.nav}>
      {items.map((item) => (
        <button
          key={item.key}
          className={`${styles.item} ${item.view === view ? styles.active : ''}`}
          onClick={() => {
            if (item.view) {
              setView(item.view);
            } else {
              notify('更多功能将在二期开放', 'info');
            }
          }}
        >
          <Icon name={item.icon} size={16} />
          <span>{item.label}</span>
          {item.phase2 && <span className={styles.badge}>二期</span>}
        </button>
      ))}
    </nav>
  );
}
