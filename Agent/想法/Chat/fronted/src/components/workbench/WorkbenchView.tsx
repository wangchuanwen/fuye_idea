import { useMemo } from 'react';
import { useApp } from '../../state/AppContext';
import { Icon } from '../common/Icon';
import styles from '../../styles/WorkbenchView.module.css';

export function WorkbenchView() {
  const { workspaces, sessions, settings, openSession, startNewSession } = useApp();

  const visibleWorkspaces = workspaces.filter((ws) => !ws.isUngrouped);
  const allSessions = useMemo(
    () =>
      Object.values(sessions)
        .flat()
        .sort((a, b) => b.updatedAt - a.updatedAt),
    [sessions],
  );

  const folderByWorkspace = useMemo(() => {
    const map: Record<string, string> = {};
    visibleWorkspaces.forEach((ws) => {
      map[ws.id] = ws.name;
    });
    return map;
  }, [visibleWorkspaces]);

  return (
    <section className={styles.wrap}>
      <header className={styles.header}>
        <div>
          <div className={styles.title}>工作台</div>
          <div className={styles.subtitle}>快速了解工作区与会话概况</div>
        </div>
        <button className={styles.primaryButton} onClick={() => void startNewSession()}>
          <Icon name="plus" size={14} />
          新建会话
        </button>
      </header>

      <div className={styles.stats}>
        <div className={styles.statCard}>
          <span className={styles.statLabel}>工作区</span>
          <span className={styles.statValue}>{visibleWorkspaces.length}</span>
          <span className={styles.statHint}>含默认工作区</span>
        </div>
        <div className={styles.statCard}>
          <span className={styles.statLabel}>会话</span>
          <span className={styles.statValue}>{allSessions.length}</span>
          <span className={styles.statHint}>全部工作区会话</span>
        </div>
        <div className={styles.statCard}>
          <span className={styles.statLabel}>当前模型</span>
          <span className={styles.statValueSm}>{settings?.model ?? '-'}</span>
          <span className={styles.statHint}>可在设置中切换</span>
        </div>
      </div>

      <div className={styles.section}>
        <div className={styles.sectionTitle}>最近会话</div>
        {allSessions.length === 0 ? (
          <div className={styles.empty}>暂无会话，点击右上角新建会话开始体验。</div>
        ) : (
          <div className={styles.list}>
            {allSessions.slice(0, 6).map((session) => (
              <button
                key={session.id}
                className={styles.item}
                onClick={() => void openSession(session.id)}
              >
                <span className={styles.itemIcon}>
                  <Icon name="chat" size={14} />
                </span>
                <span className={styles.itemMain}>
                  <span className={styles.itemTitle}>{session.title}</span>
                  <span className={styles.itemSub}>
                    {folderByWorkspace[session.workspaceId] ?? '未分组'}
                    {session.isNew ? ' · 新会话' : ''}
                  </span>
                </span>
                <span className={styles.itemTime}>
                  {new Date(session.updatedAt * 1000).toLocaleDateString()}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
