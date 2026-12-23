import { useApp } from '../../state/AppContext';
import { SidebarFixed } from './SidebarFixed';
import { SidebarFunction } from './SidebarFunction';
import { WorkPanel } from './WorkPanel';
import { UserPanel } from './UserPanel';
import styles from '../../styles/LeftSidebar.module.css';

export function LeftSidebar({ onOpenSettings }: { onOpenSettings: () => void }) {
  const { collapsed } = useApp();

  return (
    <aside className={`${styles.sidebar} ${collapsed ? styles.collapsed : ''}`} aria-hidden={collapsed}>
      <SidebarFixed />
      <SidebarFunction />
      <WorkPanel />
      <UserPanel onOpenSettings={onOpenSettings} />
    </aside>
  );
}
