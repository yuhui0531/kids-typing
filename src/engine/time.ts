// 日期一律按固定的 UTC+8 计算（family-design 1.7），不看设备或容器的时区。
// 区间统一左闭右开 [from, to)。

export const DAY = 86400000;
export const TZ_OFFSET = 8 * 3600000;
/** 练习开始时间远超服务器时间时的永久拒绝原因。 */
export const CLOCK_TOO_FAR_AHEAD = 'clock too far ahead';

/** 自 1970-01-01（UTC+8）起的第几天 */
export const dayIndex = (ts: number) => Math.floor((ts + TZ_OFFSET) / DAY);
/** 当天 0 点（UTC+8） */
export const dayStart = (ts: number) => dayIndex(ts) * DAY - TZ_OFFSET;
/** 星期几：0 = 周一 … 6 = 周日（1970-01-01 是周四） */
export const weekday = (ts: number) => (dayIndex(ts) + 3) % 7;
/** 本周一 0 点 */
export const weekStart = (ts: number) => dayStart(ts) - weekday(ts) * DAY;

const shifted = (ts: number) => new Date(ts + TZ_OFFSET);
/** 本月 1 号 0 点 */
export function monthStart(ts: number): number {
  const d = shifted(ts);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) - TZ_OFFSET;
}
/** 下个月 1 号 0 点 */
export function nextMonthStart(ts: number): number {
  const d = shifted(ts);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) - TZ_OFFSET;
}
/** 'YYYY-MM-DD'（UTC+8） */
export const ymd = (ts: number) => shifted(ts).toISOString().slice(0, 10);
/** 'YYYY-MM-DD' → 当天 0 点；格式不对返回 null */
export function parseYmd(s: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const t = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!);
  return ymd(t) === s ? t - TZ_OFFSET : null;
}
/** 几月几日（界面用） */
export function monthDay(ts: number): { month: number; day: number } {
  const d = shifted(ts);
  return { month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}
