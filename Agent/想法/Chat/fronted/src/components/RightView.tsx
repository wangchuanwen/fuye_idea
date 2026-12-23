import { useState } from 'react';
import { useApp } from '../state/AppContext';
import { SessionView } from './SessionView';
import { FilesView } from './files/FilesView';
import { WorkbenchView } from './workbench/WorkbenchView';
import { AutomationView } from './automation/AutomationView';
import { Icon } from './common/Icon';
import styles from '../styles/RightView.module.css';

export function RightView({ onOpenSettings }: { onOpenSettings: () => void }) {
  const { activeSession, workspaces, startNewSession, view } = useApp();
  const [showFiles, setShowFiles] = useState(true);

  const workspaceId = activeSession?.workspaceId ?? workspaces[0]?.id;
  const workspaceName = activeSession?.workspaceName ?? workspaces[0]?.name ?? '';

  if (view === 'workbench') return <WorkbenchView />;
  if (view === 'automation') return <AutomationView />;

  return (
    <div className={styles.right}>
      {activeSession ? (
        <SessionView
          session={activeSession}
          showFiles={showFiles}
          onToggleFiles={() => setShowFiles((prev) => !prev)}
          onOpenSettings={onOpenSettings}
        />
      ) : (
        <section className={styles.placeholder}>
          <div className={styles.placeholderIcon}>
            <Icon name="chat" size={24} />
          </div>
          <div className={styles.placeholderTitle}>还没有打开会话</div>
          <div className={styles.placeholderText}>
            在左侧选择工作区中的会话，或直接创建一个新的会话开始对话。
          </div>
          <button className={styles.placeholderButton} onClick={() => void startNewSession()}>
            <Icon name="plus" size={14} />
            新建会话
          </button>
        </section>
      )}

      {showFiles && workspaceId && (
        <FilesView
          key={workspaceId}
          workspaceId={workspaceId}
          workspaceName={workspaceName}
          refreshKey={activeSession?.updatedAt ?? 0}
        />
      )}
    </div>
  );
}
