import { useState } from 'react';
import type { ChatMessage } from '../../api/types';
import { Icon } from '../common/Icon';
import { Markdown } from '../common/Markdown';
import styles from '../../styles/MessageItem.module.css';

function formatTime(timestamp: number): string {
  const date = new Date(timestamp * 1000);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function MessageItem({ message }: { message: ChatMessage }) {
  const [trajectoryOpen, setTrajectoryOpen] = useState(false);
  const isUser = message.role === 'user';

  return (
    <div className={`${styles.message} ${isUser ? styles.user : styles.assistant}`}>
      <div className={styles.avatar}>
        {isUser ? <Icon name="user" size={15} /> : <Icon name="sparkles" size={15} />}
      </div>
      <div className={styles.body}>
        <div className={styles.metaRow}>
          <span className={styles.author}>{isUser ? '你' : 'Agent'}</span>
          <span className={styles.time}>{formatTime(message.createdAt)}</span>
          <span className={styles.tokens}>{message.tokens} Token</span>
        </div>

        <div className={isUser ? styles.userBubble : styles.assistantBubble}>
          <Markdown content={message.content} />
        </div>

        {!isUser && message.trajectory.length > 0 && (
          <div className={styles.trajectory}>
            <button
              className={styles.trajectoryToggle}
              onClick={() => setTrajectoryOpen((prev) => !prev)}
            >
              <Icon name={trajectoryOpen ? 'chevronDown' : 'chevronRight'} size={12} />
              执行轨迹 · {message.trajectory.length} 步
            </button>
            {trajectoryOpen && (
              <ol className={styles.steps}>
                {message.trajectory.map((step, index) => (
                  <li className={styles.step} key={`${step.title}-${index}`}>
                    <span className={`${styles.stepBadge} ${styles[step.type]}`}>
                      {step.type === 'tool' ? '工具' : step.type === 'analysis' ? '思考' : '回复'}
                    </span>
                    <div className={styles.stepContent}>
                      <div className={styles.stepTitle}>{step.title}</div>
                      <div className={styles.stepDetail}>{step.detail}</div>
                    </div>
                    <span className={styles.stepStatus}>
                      <Icon name="check" size={12} />
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
