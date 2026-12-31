// 每日目标与"本周练了 N 天"（design.md 2.4）：都从练习记录实时计算。日期按 UTC+8（time.ts）。

import { isEffective, isIme, type EffLite } from './metrics';
import { DAY, dayStart, weekStart, weekday } from './time';

export { weekStart };

export type SessionLite = EffLite & { startedAt: number };

export const GOAL_MINUTES = 10;

/** 每日目标沿用原规则：上课和加练算，游戏不算（不看 30 秒门槛、不排除引导课） */
const isPractice = (s: SessionLite) =>
  s.kind !== 'game' && (s.durationMs > 0 || (s.durationMs === 0 && isIme(s) && isEffective(s)));

/** 今天：练了几分钟、完成了几节课、目标是否达成（完成 1 节课或练满 10 分钟） */
export function today(sessions: readonly SessionLite[], now: number) {
  const t0 = dayStart(now);
  const todays = sessions.filter(
    (s) => s.startedAt >= t0 && s.startedAt < t0 + DAY && isPractice(s),
  );
  const minutes = todays.reduce((m, s) => m + s.durationMs, 0) / 60000;
  const lessons = todays.filter((s) => s.kind === 'lesson' && s.complete).length;
  return { minutes, lessons, met: lessons >= 1 || minutes >= GOAL_MINUTES };
}

/** 本周一到周日每天有效练习的分钟数 */
export function weekMinutes(sessions: readonly SessionLite[], now: number): number[] {
  const w0 = weekStart(now);
  const out = [0, 0, 0, 0, 0, 0, 0];
  for (const s of sessions) {
    if (weekStart(s.startedAt) !== w0 || !isEffective(s)) continue;
    out[weekday(s.startedAt)]! += s.durationMs / 60000;
  }
  return out;
}

/** 一次上屏也能完成练习。按有效记录计天，时长仍使用原始观测。 */
export function weekPracticeDays(sessions: readonly SessionLite[], now: number): boolean[] {
  const start = weekStart(now);
  const days = Array<boolean>(7).fill(false);
  for (const session of sessions) {
    if (session.startedAt >= start && session.startedAt < start + 7 * DAY && isEffective(session))
      days[weekday(session.startedAt)] = true;
  }
  return days;
}

/** 练了几天：有有效练习的日子（和 metrics.activeDays 同一口径） */
export const daysPracticed = (mins: readonly number[]) => mins.filter((m) => m > 0).length;
