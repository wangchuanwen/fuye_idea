import { useState } from 'react';
import type { ChatMessage } from '../../api/types';
import { useApp } from '../../state/AppContext';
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
  formatMessageTime,
  formatPercent,
  formatTokenCount,
} from '../../utils/format';
import styles from '../../styles/MessageItem.module.css';

/** 用户对回答的评价；本期只做本地切换，不落库（见 record.md）。 */
type Vote = 'up' | 'down' | null;

export function MessageItem({ message }: { message: ChatMessage }) {
  const { notify } = useApp();
  const [trajectoryOpen, setTrajectoryOpen] = useState(false);
  const [vote, setVote] = useState<Vote>(null);
  const [copied, setCopied] = useState(false);
  const isUser = message.role === 'user';
  const usage = message.usage;

  /** 复制消息正文；成功后图标短暂变成对勾，失败才提示。 */
  const copyContent = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      notify('复制失败，请手动选择文本复制', 'error');
    }
  };

  /** 复制按钮：用户与助手消息都有。 */
  const copyButton = (
    <button
      className={styles.action}
      title={copied ? '已复制' : '复制'}
      aria-label="复制"
      onClick={() => void copyContent()}
    >
      <Icon name={copied ? 'check' : 'copy'} size={14} />
    </button>
  );

  return (
    <div className={`${styles.message} ${isUser ? styles.user : styles.assistant}`}>
      <div className={styles.avatar}>
        {isUser ? <Icon name="user" size={15} /> : <Icon name="sparkles" size={15} />}
      </div>
      <div className={styles.body}>
        <div className={styles.metaRow}>
          <span className={styles.author}>{isUser ? '你' : 'Agent'}</span>
          {!isUser && usage && usage.durationMs > 0 && (
            <span className={styles.doneText}>已完成，用时 {formatDuration(usage.durationMs)}</span>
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

        {/*
          底部信息行：
          - 用户消息：只有时间 + 复制
          - 助手消息：复制 / 好的回答 / 坏的回答 + 用量徽标（悬停明细）+ 时间
        */}
        {isUser ? (
          <div className={styles.footer}>
            <span className={styles.time}>{formatMessageTime(message.createdAt)}</span>
            {copyButton}
          </div>
        ) : (
          <div className={styles.footer}>
            <div className={styles.actions}>
              {copyButton}
              <button
                className={`${styles.action} ${vote === 'up' ? styles.actionActive : ''}`}
                title="好的回答"
                aria-label="好的回答"
                onClick={() => setVote((prev) => (prev === 'up' ? null : 'up'))}
              >
                <Icon name="thumbUp" size={14} />
              </button>
              <button
                className={`${styles.action} ${vote === 'down' ? styles.actionActive : ''}`}
                title="坏的回答"
                aria-label="坏的回答"
                onClick={() => setVote((prev) => (prev === 'down' ? null : 'down'))}
              >
                <Icon name="thumbDown" size={14} />
              </button>
            </div>

            {usage && (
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
                <HoverCardRow label="提供方 / 模型" value={`${usage.provider}/${usage.model}`} />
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
            )}

            <span className={styles.time}>{formatMessageTime(message.createdAt)}</span>
          </div>
        )}
      </div>
    </div>
  );
}
