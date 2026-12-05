// 记录可续玩的实际活跃区间，区间之间的停顿留空。by AI.Coding
export type ActiveInterval = [start: number, end: number];
export const MAX_ACTIVE_INTERVALS = 512;

/** 毫秒取整后合并相邻采样，保留不同暂停窗口之间的间隔。 */
export function appendActive(
  intervals: readonly ActiveInterval[],
  start: number,
  end: number,
): ActiveInterval[] {
  const last = intervals.at(-1);
  start = Math.max(Math.round(start), last?.[1] ?? 0);
  end = Math.round(end);
  if (end <= start) return [...intervals];
  if (last?.[1] === start) return [...intervals.slice(0, -1), [last[0], end]];
  return [...intervals, [start, end]];
}

/** 旧草稿缺少区间时，以历史起点补上已保存的累计时长。 */
export function initialActive(
  intervals: ActiveInterval[] | undefined,
  startedAt: number,
  elapsed: number,
): ActiveInterval[] {
  return intervals ?? appendActive([], startedAt, startedAt + elapsed);
}

/** 为同一段练习取快照，计时长与提交的累计活跃时间一致。 */
export function snapshotActive(
  intervals: readonly ActiveInterval[],
  windowAt: number,
  elapsed: number,
) {
  const start = Math.max(windowAt, intervals.at(-1)?.[1] ?? 0);
  return appendActive(intervals, start, start + elapsed);
}
