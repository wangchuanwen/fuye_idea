import type { ContextStats, SessionStats } from '../../api/types';
import { Icon } from '../common/Icon';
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
  formatTps,
} from '../../utils/format';
import styles from '../../styles/SessionStats.module.css';

/** 上下文占用圆环：用 SVG 描边长度表示已用比例。 */
function ContextRing({ ratio, size = 14 }: { ratio: number; size?: number }) {
  const radius = (size - 2.5) / 2;
  const circumference = 2 * Math.PI * radius;
  const used = Math.min(1, Math.max(0, ratio || 0));
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="var(--border-strong)"
        strokeWidth={2}
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="var(--accent)"
        strokeWidth={2}
        strokeLinecap="round"
        strokeDasharray={`${circumference * used} ${circumference}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
    </svg>
  );
}

/** 上下文组成的三个来源（顺序与 DSH 浮层一致）。 */
function contextSegments(context: ContextStats): Array<{ key: string; label: string; tokens: number; color: string }> {
  return [
    { key: 'system', label: '系统提示词', tokens: context.systemTokens, color: 'var(--chart-system)' },
    { key: 'tool', label: '工具定义', tokens: context.toolTokens, color: 'var(--chart-tool)' },
    { key: 'message', label: '对话消息', tokens: context.messageTokens, color: 'var(--chart-message)' },
  ];
}

/**
 * 输入框下方的会话统计栏（对齐 DSH）：
 * 轮次/步数与输出速度、会话 Token 用量与缓存命中、上下文窗口占用。
 * 每一项都是一个胶囊，悬停展示明细浮层。
 */
export function SessionStatsBar({
  stats,
  context,
}: {
  stats: SessionStats;
  context: ContextStats;
}) {
  const segments = contextSegments(context);
  const contextPercent = formatPercent(context.ratio);

  return (
    <div className={styles.bar}>
      <HoverCard
        align="left"
        width={280}
        trigger={
          <span className={styles.pill}>
            <Icon name="clock" size={13} />
            {stats.rounds} 轮 {stats.steps} 步
            {stats.tps > 0 ? ` · ${formatTps(stats.tps)}` : ''}
          </span>
        }
      >
        <HoverCardHeader
          icon={<Icon name="clock" size={14} />}
          title="会话统计"
          value={`${stats.rounds} 轮 ${stats.steps} 步`}
        />
        <HoverCardDivider />
        <HoverCardRow label="模型用时" value={formatDuration(stats.durationMs)} />
        <HoverCardRow label="首 token 平均（TTFT）" value={formatDuration(stats.ttftMs)} />
        <HoverCardRow label="输出速度（TPS）" value={formatTps(stats.tps)} />
      </HoverCard>

      <HoverCard
        align="center"
        width={280}
        trigger={
          <span className={styles.pill}>
            <Icon name="database" size={13} />
            {formatTokenCount(stats.totalTokens)} tok
            {stats.cachedTokens > 0 ? ` · 缓存命中 ${formatPercent(stats.cacheHitRate)}` : ''}
          </span>
        }
      >
        <HoverCardHeader
          icon={<Icon name="database" size={14} />}
          title="Token 用量"
          value={`${formatExactTokens(stats.totalTokens)} tok`}
        />
        <HoverCardDivider />
        <HoverCardRow label="缓存命中" value={formatPercent(stats.cacheHitRate)} />
        <HoverCardRow
          label="未缓存输入"
          value={`${formatExactTokens(stats.promptTokens - stats.cachedTokens)} tok`}
        />
        <HoverCardRow label="缓存读取" value={`${formatExactTokens(stats.cachedTokens)} tok`} />
        {stats.cacheWriteTokens > 0 && (
          <HoverCardRow
            label="缓存写入"
            value={`${formatExactTokens(stats.cacheWriteTokens)} tok`}
          />
        )}
        <HoverCardRow label="输出" value={`${formatExactTokens(stats.completionTokens)} tok`} />
      </HoverCard>

      <HoverCard
        align="right"
        width={300}
        trigger={
          <span className={styles.pill}>
            <ContextRing ratio={context.ratio} />
            {contextPercent}
          </span>
        }
      >
        <HoverCardHeader
          title="上下文已用"
          value={`~${formatTokenCount(context.usedTokens)} / ${formatTokenCount(context.windowTokens)}`}
        />
        <div className={styles.track}>
          {segments.map((segment) => (
            <span
              key={segment.key}
              className={styles.segment}
              style={{
                // 每段按「占上下文窗口的比例」绘制，避免占用很小时细节全被压缩掉
                width: `${Math.min(100, (segment.tokens / (context.windowTokens || 1)) * 100)}%`,
                background: segment.color,
              }}
            />
          ))}
        </div>
        <div className={styles.legend}>
          {segments.map((segment) => (
            <div key={segment.key} className={styles.legendItem}>
              <span className={styles.swatch} style={{ background: segment.color }} />
              <span>{segment.label}</span>
              <span className={styles.legendValue}>~{formatTokenCount(segment.tokens)}</span>
            </div>
          ))}
        </div>
      </HoverCard>
    </div>
  );
}
