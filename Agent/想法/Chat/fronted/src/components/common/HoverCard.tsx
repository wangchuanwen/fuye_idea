import { useState, type ReactNode } from 'react';
import styles from '../../styles/HoverCard.module.css';

type Align = 'left' | 'center' | 'right';

interface HoverCardProps {
  /** 触发区（鼠标移入即显示浮层） */
  trigger: ReactNode;
  children: ReactNode;
  /** 浮层相对触发区的对齐方式，默认左对齐 */
  align?: Align;
  /** 浮层最小宽度（px） */
  width?: number;
}

/**
 * 悬停浮层：迁移自 DSH 的用量统计气泡。
 *
 * 只负责「包一层相对定位 + 悬停显隐」，卡片内部的行/分隔线由下面几个
 * 小组件拼装，保证「本轮用量」「会话统计」「上下文窗口」三处样式一致。
 */
export function HoverCard({ trigger, children, align = 'left', width = 264 }: HoverCardProps) {
  const [open, setOpen] = useState(false);
  const alignClass =
    align === 'center' ? styles.center : align === 'right' ? styles.right : styles.left;
  return (
    <span
      className={styles.wrap}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      {trigger}
      {open && (
        <div className={`${styles.card} ${alignClass}`} style={{ minWidth: width }} role="tooltip">
          {children}
        </div>
      )}
    </span>
  );
}

/** 浮层标题行：左侧图标 + 文案，右侧主数值。 */
export function HoverCardHeader({
  title,
  value,
  icon,
}: {
  title: string;
  value: string;
  icon?: ReactNode;
}) {
  return (
    <div className={styles.header}>
      {icon && <span className={styles.headerIcon}>{icon}</span>}
      <span className={styles.headerTitle}>{title}</span>
      <span className={styles.headerValue}>{value}</span>
    </div>
  );
}

/** 标题与明细之间的分隔线。 */
export function HoverCardDivider() {
  return <span className={styles.divider} />;
}

/** 明细行：左标签右数值。 */
export function HoverCardRow({ label, value }: { label: string; value: string }) {
  return (
    <div className={styles.row}>
      <span className={styles.rowLabel}>{label}</span>
      <span className={styles.rowValue}>{value}</span>
    </div>
  );
}
