import { useEffect, useRef, useState } from 'react';
import { Icon } from '../common/Icon';
import { useApp } from '../../state/AppContext';
import styles from '../../styles/TopBar.module.css';

interface TopBarProps {
  onAbout: () => void;
  onUpdate: () => void;
}

export function TopBar({ onAbout, onUpdate }: TopBarProps) {
  const { collapsed, toggleCollapse, notify, settings } = useApp();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!menuOpen) return;
    const handleClick = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [menuOpen]);

  const handleMinimize = () => notify('已最小化到任务栏（浏览器预览）');
  const handleMaximize = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        setMaximized(true);
      } else {
        await document.exitFullscreen();
        setMaximized(false);
      }
    } catch {
      notify('当前环境不支持窗口最大化');
    }
  };
  const handleClose = () => {
    notify('关闭窗口（浏览器预览中仅提示，不退出应用）');
    window.setTimeout(() => window.close(), 400);
  };

  return (
    <header className={styles.topbar}>
      <div className={styles.left}>
        <button
          className={styles.iconButton}
          onClick={toggleCollapse}
          title={collapsed ? '展开侧栏' : '收起侧栏'}
          aria-label="展开收起按钮"
        >
          <Icon name={collapsed ? 'expand' : 'collapse'} size={17} />
        </button>

        <div className={styles.appMenuWrap} ref={menuRef}>
          <button
            className={styles.appButton}
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
          >
            <span className={styles.appLogo}>
              <Icon name="sparkles" size={13} />
            </span>
            <span className={styles.appButtonText}>应用</span>
            <Icon name="chevronDown" size={12} />
          </button>
          {menuOpen && (
            <div className={styles.menu} role="menu">
              <button
                className={styles.menuItem}
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onAbout();
                }}
              >
                <Icon name="info" size={15} />
                关于
              </button>
              <button
                className={styles.menuItem}
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onUpdate();
                }}
              >
                <Icon name="refresh" size={15} />
                检查更新
              </button>
            </div>
          )}
        </div>
      </div>

      <div className={styles.middle} />
      <div className={styles.right}>
        <span className={styles.userName}>{settings?.nickname ?? ''}</span>
        <button className={styles.windowButton} onClick={handleMinimize} title="最小化" aria-label="最小化">
          <Icon name="minimize" size={14} />
        </button>
        <button
          className={styles.windowButton}
          onClick={() => void handleMaximize()}
          title={maximized ? '还原' : '最大化'}
          aria-label="最大化"
        >
          <Icon name={maximized ? 'restore' : 'maximize'} size={12} />
        </button>
        <button
          className={`${styles.windowButton} ${styles.closeButton}`}
          onClick={handleClose}
          title="关闭"
          aria-label="关闭"
        >
          <Icon name="close" size={15} />
        </button>
      </div>
    </header>
  );
}
