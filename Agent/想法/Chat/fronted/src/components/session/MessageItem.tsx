import { useState } from 'react';
import type { ChatMessage } from '../../api/types';
import { Icon } from '../common/Icon';
import { Markdown } from '../common/Markdown';
import {
  HoverCard,
  HoverCardDivider,
  HoverCardHeader,
  HoverCardRow,
} from '../common/HoverCard';
import {
  formatDuration,
  formatExactTokens,
  formatPercent,
  formatTokenCount,
} from '../../utils/format';
import styles from '../../styles/MessageItem.module.css';

function formatTime(timestamp: number): string {
  const date = new Date(timestamp * 1000);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function MessageItem({ message }: { message: ChatMessage }) {
  const [trajectoryOpen, setTrajectoryOpen] = useState(false);
  const isUser = message.role === 'user';
  const usage = message.usage;

  return (
    <div className={`${styles.message} ${isUser ? styles.user : styles.assistant}`}>
      <div className={styles.avatar}>
        {isUser ? <Icon name="user" size={15} /> : <Icon name="sparkles" size={15} />}
      </div>
      <div className={styles.body}>
        <div className={styles.metaRow}>
          <span className={styles.author}>{isUser ? '你' : 'Agent'}</span>
          {isUser ? (
            <>
              <span className={styles.time}>{formatTime(message.createdAt)}</span>
              <span className={styles.tokens}>{message.tokens} Token</span>
            </>
          ) : (
            usage &&
            usage.durationMs > 0 && (
              <span className={styles.doneText}>已完成，用时 {formatDuration(usage.durationMs)}</span>
            )
          )}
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

        {/* 助手消息底部：用量徽标（悬停展示本轮明细）+ 发送时间，对齐 DSH */}
        {!isUser && usage && (
          <div className={styles.footer}>
            <HoverCard
              align="left"
              width={288}
              trigger={
                <span className={styles.usagePill}>
                  <Icon name="database" size={12} />
                  用量 {formatTokenCount(usage.totalTokens)} tok
                </span>
              }
            >
              <HoverCardHeader
                icon={<Icon name="database" size={14} />}
                title="本轮用量"
                value={`${formatExactTokens(usage.totalTokens)} tok`}
              />
              <HoverCardDivider />
              <HoverCardRow
                label="提供方 / 模型"
                value={`${usage.provider}/${usage.model}`}
              />
              <HoverCardRow label="缓存命中" value={formatPercent(usage.cacheHitRate)} />
              <HoverCardRow
                label="未缓存输入"
                value={`${formatExactTokens(usage.uncachedInputTokens)} tok`}
              />
              <HoverCardRow
                label="缓存读取"
                value={`${formatExactTokens(usage.cachedTokens)} tok`}
              />
              <HoverCardRow
                label="缓存写入"
                value={`${formatExactTokens(usage.cacheWriteTokens)} tok`}
              />
              <HoverCardRow
                label="输出"
                value={`${formatExactTokens(usage.completionTokens)} tok`}
              />
            </HoverCard>
            <span className={styles.time}>{formatTime(message.createdAt)}</span>
          </div>
        )}
      </div>
    </div>
  );
}
