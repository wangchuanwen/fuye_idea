import { useEffect, useRef, useState } from 'react';
import type { SessionSummary, Workspace } from '../../api/types';
import { Icon } from '../common/Icon';
import styles from '../../styles/WorkspaceGroup.module.css';

interface WorkspaceGroupProps {
  workspace: Workspace;
  sessions: SessionSummary[];
  expanded: boolean;
  activeSessionId: string | null;
  onToggle: () => void;
  onOpenSession: (id: string) => void;
  onNewSession: () => void;
  onRenameWorkspace: () => void;
  onReveal: () => void;
  onDeleteWorkspace: () => void;
  onRenameSession: (session: SessionSummary) => void;
  onDeleteSession: (session: SessionSummary) => void;
}

export function WorkspaceGroup({
  workspace,
  sessions,
  expanded,
  activeSessionId,
  onToggle,
  onOpenSession,
  onNewSession,
  onRenameWorkspace,
  onReveal,
  onDeleteWorkspace,
  onRenameSession,
  onDeleteSession,
}: WorkspaceGroupProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [sessionMenu, setSessionMenu] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen && !sessionMenu) return;
    const handle = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
        setSessionMenu(null);
      }
    };
    document.addEventListener('mousedown', handle);
    return () => document.removeEventListener('mousedown', handle);
  }, [menuOpen, sessionMenu]);

  return (
    <div className={styles.group} ref={rootRef}>
      <div className={styles.header}>
        <button className={styles.headerMain} onClick={onToggle}>
          <span className={styles.triangle}>
            <Icon name={expanded ? 'chevronDown' : 'chevronRight'} size={12} />
          </span>
          <span className={styles.name} title={workspace.name}>
            {workspace.name}
          </span>
        </button>

        <div className={styles.actions}>
          <button
            className={styles.actionButton}
            onClick={() => setMenuOpen((prev) => !prev)}
            title="更多"
            aria-label="更多"
          >
            <Icon name="more" size={15} />
          </button>
          <button
            className={styles.actionButton}
            onClick={onNewSession}
            title="新建会话"
            aria-label="新建会话"
          >
            <Icon name="plus" size={14} />
          </button>
        </div>

        {menuOpen && (
          <div className={styles.menu} role="menu">
            <button
              className={styles.menuItem}
              role="menuitem"
              disabled={workspace.isUngrouped}
              onClick={() => {
                setMenuOpen(false);
                onRenameWorkspace();
              }}
            >
              <Icon name="edit" size={14} />
              重命名
            </button>
            <button
              className={styles.menuItem}
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                onReveal();
              }}
            >
              <Icon name="folder" size={14} />
              在文件夹显示
            </button>
            {!workspace.isDefault && !workspace.isUngrouped && (
              <button
                className={`${styles.menuItem} ${styles.dangerItem}`}
              role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onDeleteWorkspace();
                }}
              >
                <Icon name="trash" size={14} />
                删除工作区
              </button>
            )}
          </div>
        )}
      </div>

      {expanded && (
        <div className={styles.sessions}>
          {sessions.length === 0 ? (
            <div className={styles.empty}>暂无会话</div>
          ) : (
            sessions.map((session) => (
              <div
                key={session.id}
                className={`${styles.session} ${activeSessionId === session.id ? styles.sessionActive : ''}`}
                onClick={() => onOpenSession(session.id)}
              >
                <span className={styles.sessionTitle} title={session.title}>
                  {session.title}
                </span>
                <span className={styles.sessionActions}>
                  <button
                    className={styles.sessionActionButton}
                    title="更多"
                    aria-label="会话更多操作"
                    onClick={(event) => {
                      event.stopPropagation();
                      setSessionMenu((prev) => (prev === session.id ? null : session.id));
                    }}
                  >
                    <Icon name="more" size={14} />
                  </button>
                </span>
                {sessionMenu === session.id && (
                  <div className={styles.menu} role="menu">
                    <button
                      className={styles.menuItem}
              role="menuitem"
                      disabled={session.isNew}
                      onClick={(event) => {
                        event.stopPropagation();
                        setSessionMenu(null);
                        onRenameSession(session);
                      }}
                    >
                      <Icon name="edit" size={14} />
                      重命名
                    </button>
                    <button
                      className={`${styles.menuItem} ${styles.dangerItem}`}
              role="menuitem"
                      onClick={(event) => {
                        event.stopPropagation();
                        setSessionMenu(null);
                        onDeleteSession(session);
                      }}
                    >
                      <Icon name="trash" size={14} />
                      删除会话
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
