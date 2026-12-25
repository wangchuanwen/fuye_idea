import { useEffect, useRef } from 'react';
import type { ChatMessage, SessionDetail } from '../api/types';
import { useApp } from '../state/AppContext';
import { Composer } from './session/Composer';
import { MessageItem } from './session/MessageItem';
import { Icon } from './common/Icon';
import styles from '../styles/SessionView.module.css';

interface SessionViewProps {
  session: SessionDetail;
  showFiles: boolean;
  onToggleFiles: () => void;
  onOpenSettings: () => void;
}

export function SessionView({
  session,
  showFiles,
  onToggleFiles,
  onOpenSettings,
}: SessionViewProps) {
  const { sending, sendMessage } = useApp();
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const element = scrollRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [session.id, session.messages.length, sending]);

  const grouped: Array<{ round: number; messages: ChatMessage[] }> = [];
  session.messages.forEach((message) => {
    const last = grouped[grouped.length - 1];
    if (last && last.round === message.round) {
      last.messages.push(message);
    } else {
      grouped.push({ round: message.round, messages: [message] });
    }
  });

  return (
    <section className={styles.session}>
      <header className={styles.header}>
        <div className={styles.headerInfo}>
          <div className={styles.title} title={session.title}>
            {session.title}
          </div>
          <div className={styles.meta}>
            <span className={styles.metaItem}>
              <Icon name="folder" size={12} />
              {session.workspaceName}
            </span>
            <span className={styles.dot} />
            <span>{session.rounds} 轮</span>
            <span className={styles.dot} />
            <span>{session.totalTokens} Token</span>
          </div>
        </div>
        <button
          className={`${styles.panelButton} ${showFiles ? styles.panelButtonActive : ''}`}
          onClick={onToggleFiles}
          title={showFiles ? '隐藏文件区' : '显示文件区'}
          aria-label="切换文件区"
        >
          <Icon name="panel" size={16} />
        </button>
      </header>

      <div className={styles.messages} ref={scrollRef}>
        {grouped.length === 0 ? (
          <div className={styles.empty}>
            <div className={styles.emptyIcon}>
              <Icon name="sparkles" size={26} />
            </div>
            <div className={styles.emptyTitle}>开始你的第一轮对话</div>
            <div className={styles.emptyText}>
              输入消息，Agent 会展示执行轨迹、轮次与 Token 消耗。
            </div>
          </div>
        ) : (
          grouped.map((group) => (
            <div className={styles.round} key={group.round}>
              <div className={styles.roundDivider}>
                <span>
                  第 {group.round} 轮 · 本轮{' '}
                  {group.messages.reduce((sum, message) => sum + message.tokens, 0)} Token
                </span>
              </div>
              {group.messages.map((message) => (
                <MessageItem key={message.id} message={message} />
              ))}
            </div>
          ))
        )}
        {sending && (
          <div className={styles.typing}>
            <span />
            <span />
            <span />
          </div>
        )}
      </div>

      <Composer
        disabled={sending}
        onSend={sendMessage}
        onOpenSettings={onOpenSettings}
        stats={session.stats}
        context={session.context}
        showStats={session.messages.length > 0}
      />
    </section>
  );
}
