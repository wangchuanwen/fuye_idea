import { useEffect, useRef, useState } from 'react';
import { Icon } from '../common/Icon';
import { getDesktopBridge } from '../../api/desktop';
import { useApp } from '../../state/AppContext';
import styles from '../../styles/TopBar.module.css';

interface TopBarProps {
  onAbout: () => void;
  onUpdate: () => void;
}

export function TopBar({ onAbout, onUpdate }: TopBarProps) {
  const { collapsed, toggleCollapse, settings } = useApp();
  // 只有 PC 外壳（Electron / Tauri）注入 window.quickDesktop 时才展示昵称与窗口按钮
  const desktop = getDesktopBridge();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [maximized, setMaximized] = useState(() => desktop?.isMaximized?.() ?? false);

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

  // 窗口控制全部交给桌面外壳：Web 预览下按钮不渲染，因此不会再出现「只弹提示不生效」
  const handleMinimize = () => desktop?.minimize();
  const handleMaximize = () => {
    if (!desktop) return;
    setMaximized(desktop.toggleMaximize());
  };
  const handleClose = () => desktop?.close();

  return (
    <header className={styles.topbar}>
      <div className={styles.left}>
        <button
          className={styles.iconButton}
          onClick={toggleCollapse}
          title={collapsed ? '展开侧栏' : '收起侧栏'}
          aria-label="展开收起按钮"
        >
          {/* 与 SessionView 文件区开关同一个 panel 图标，保证两处形状一致 */}
          <Icon name="panel" size={16} />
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
      {desktop && (
        <div className={styles.right}>
          <span className={styles.userName}>{settings?.nickname ?? ''}</span>
          <button
            className={styles.windowButton}
            onClick={handleMinimize}
            title="最小化"
            aria-label="最小化"
          >
            <Icon name="minimize" size={14} />
          </button>
          <button
            className={styles.windowButton}
            onClick={handleMaximize}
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
      )}
    </header>
  );
}
