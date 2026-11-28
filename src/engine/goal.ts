// 每日目标与"本周练了 N 天"（design.md 2.4）：都从练习记录实时计算。

export interface SessionLite {
  kind: 'lesson' | 'drill' | 'game';
  startedAt: number;
  durationMs: number;
  complete: boolean;
}

export const GOAL_MINUTES = 10;

const dayStart = (ts: number) => {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

/** 本周一 0 点（本地时间） */
export function weekStart(now: number): number {
  const d = new Date(dayStart(now));
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}

/** 只有上课和加练算"练习"；游戏不算进目标 */
const isPractice = (s: SessionLite) => s.kind !== 'game' && s.durationMs > 0;

/** 今天：练了几分钟、完成了几节课、目标是否达成（完成 1 节课或练满 10 分钟） */
export function today(sessions: readonly SessionLite[], now: number) {
  const t0 = dayStart(now);
  const todays = sessions.filter((s) => s.startedAt >= t0 && isPractice(s));
  const minutes = todays.reduce((m, s) => m + s.durationMs, 0) / 60000;
  const lessons = todays.filter((s) => s.kind === 'lesson' && s.complete).length;
  return { minutes, lessons, met: lessons >= 1 || minutes >= GOAL_MINUTES };
}

/** 本周一到周日每天练了几分钟 */
export function weekMinutes(sessions: readonly SessionLite[], now: number): number[] {
  const w0 = weekStart(now);
  const out = [0, 0, 0, 0, 0, 0, 0];
  for (const s of sessions) {
    if (weekStart(s.startedAt) !== w0 || !isPractice(s)) continue;
    out[(new Date(s.startedAt).getDay() + 6) % 7]! += s.durationMs / 60000;
  }
  return out;
}

export const daysPracticed = (mins: readonly number[]) => mins.filter((m) => m > 0).length;
