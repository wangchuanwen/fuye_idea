/**
 * 用量数字格式化工具：统一「116K / 15.5K / 1M / 116,256」这几种展示形态。
 *
 * 规则对齐 DSH 的统计浮层：紧凑值保留 3 位有效数字（116,256 → 116K，
 * 15,500 → 15.5K，536 → 536），明细值用英文千分位。
 */

/** 保留指定有效数字并去掉多余的 0。 */
function significant(value: number, digits = 3): string {
  if (!Number.isFinite(value) || value <= 0) return '0';
  const factor = Math.pow(10, digits - 1 - Math.floor(Math.log10(value)));
  const rounded = Math.round(value * factor) / factor;
  return String(rounded);
}

/** 去掉小数点后多余的 0：3.0 → 3、15.50 → 15.5。 */
function trimDecimal(text: string): string {
  return text.replace(/\.0+$/, '').replace(/(\.\d*?)0+$/, '$1');
}

/** 紧凑 Token 数：536 / 31K / 15.5K / 1M。 */
export function formatTokenCount(value: number): string {
  const number = Math.max(0, Math.round(value || 0));
  if (number >= 1_000_000_000) return `${significant(number / 1_000_000_000)}B`;
  if (number >= 1_000_000) return `${significant(number / 1_000_000)}M`;
  if (number >= 1_000) return `${significant(number / 1_000)}K`;
  return String(number);
}

/** 精确 Token 数，带英文千分位：116,256。 */
export function formatExactTokens(value: number): string {
  return Math.max(0, Math.round(value || 0)).toLocaleString('en-US');
}

/** 耗时：0.8 秒 / 3.7 秒 / 2 分 5 秒；0 表示无法测量。 */
export function formatDuration(ms: number): string {
  if (!ms || ms <= 0) return '—';
  if (ms < 1000) return `${Math.max(1, Math.round(ms))} 毫秒`;
  const seconds = ms / 1000;
  if (seconds < 10) return `${trimDecimal(seconds.toFixed(1))} 秒`;
  if (seconds < 60) return `${Math.round(seconds)} 秒`;
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds - minutes * 60);
  return `${minutes} 分 ${rest} 秒`;
}

/** 输出速度：169 tok/s / 4.2 tok/s。 */
export function formatTps(tps: number): string {
  if (!tps || tps <= 0) return '—';
  const text = tps >= 10 ? String(Math.round(tps)) : trimDecimal(tps.toFixed(1));
  return `${text} tok/s`;
}

/** 比例（0~1）转百分比文案：99.5% / 86% / 1%。 */
export function formatPercent(ratio: number): string {
  const percent = Math.min(100, Math.max(0, (ratio || 0) * 100));
  return `${trimDecimal(percent.toFixed(1))}%`;
}

/**
 * 消息时间：当天只显示「14:05」，同年显示「12月3日 14:05」，
 * 往年显示「2026年12月3日 14:05」（与 DSH 的会话时间展示一致）。
 */
export function formatMessageTime(timestampSeconds: number): string {
  const date = new Date(timestampSeconds * 1000);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (value: number) => String(value).padStart(2, '0');
  const clock = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (sameDay) return clock;
  const day = `${date.getMonth() + 1}月${date.getDate()}日`;
  if (date.getFullYear() === now.getFullYear()) return `${day} ${clock}`;
  return `${date.getFullYear()}年${day} ${clock}`;
}
