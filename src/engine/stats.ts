// 「我的进步」页的统计：都从练习记录和按键统计实时算出来。
import type { KeyStat } from './adaptive';
import { fingerFor, keyFor, type FingerKind, type Hand } from './fingers';
import { weekMinutes, weekStart, type SessionLite } from './goal';

const DAY = 86400000;
export const dayStart = (ts: number) => {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};
/** 和本周目标、勋章同一口径：游戏不算练习 */
const played = (s: SessionLite) => s.kind !== 'game' && s.durationMs > 0;

/** 连续练习了几天：今天还没练就从昨天往前数 */
export function streak(sessions: readonly SessionLite[], now: number): number {
  const days = new Set(sessions.filter(played).map((s) => dayStart(s.startedAt)));
  let d = dayStart(now);
  if (!days.has(d)) d = dayStart(d - DAY / 2);
  let n = 0;
  while (days.has(d)) {
    n++;
    d = dayStart(d - DAY / 2);
  }
  return n;
}

/** 练习日历：最近 weeks 周，从周一排起，每格一天的分钟数；今天以后的格子 minutes 为 null */
export function calendar(sessions: readonly SessionLite[], now: number, weeks = 5) {
  const first = weekStart(now) - (weeks - 1) * 7 * DAY;
  const t = dayStart(now);
  const cells = Array.from({ length: weeks * 7 }, (_, i) => {
    const day = dayStart(first + i * DAY + DAY / 2);
    return { day, minutes: day > t ? null : 0, today: day === t };
  });
  const index = new Map(cells.map((c, i) => [c.day, i]));
  for (const s of sessions) {
    const i = index.get(dayStart(s.startedAt));
    if (i !== undefined && played(s) && cells[i]!.minutes !== null)
      cells[i]!.minutes! += s.durationMs / 60000;
  }
  return cells;
}

/** 上课、加练、游戏各练了几分钟 */
export function minutesByKind(sessions: readonly SessionLite[]) {
  const out = { lesson: 0, drill: 0, game: 0 };
  for (const s of sessions) out[s.kind] += s.durationMs / 60000;
  return out;
}

export const FINGERS: { hand: Hand; kind: FingerKind; name: string }[] = [
  { hand: 'L', kind: 'pinky', name: '左小指' },
  { hand: 'L', kind: 'ring', name: '左无名指' },
  { hand: 'L', kind: 'middle', name: '左中指' },
  { hand: 'L', kind: 'index', name: '左食指' },
  { hand: 'R', kind: 'thumb', name: '拇指' },
  { hand: 'R', kind: 'index', name: '右食指' },
  { hand: 'R', kind: 'middle', name: '右中指' },
  { hand: 'R', kind: 'ring', name: '右无名指' },
  { hand: 'R', kind: 'pinky', name: '右小指' },
];

/** 每根手指的准确率和平均反应时间，按每个键的练习次数加权；没练过的手指 n = 0 */
export function fingerStats(keyStats: Readonly<Record<string, KeyStat>>) {
  const acc = FINGERS.map((f) => ({ ...f, n: 0, err: 0, ms: 0, msN: 0 }));
  for (const [ch, s] of Object.entries(keyStats)) {
    const code = keyFor(ch)?.code;
    const f = code && fingerFor(code);
    if (!f || !s.n) continue;
    const row = acc.find((r) => r.kind === f.kind && (f.kind === 'thumb' || r.hand === f.hand))!;
    row.n += s.n;
    row.err += s.emaErr * s.n;
    if (s.emaMs > 0) {
      row.ms += s.emaMs * s.n;
      row.msN += s.n;
    }
  }
  return acc.map(({ err, ms, msN, ...r }) => ({
    ...r,
    accuracy: r.n ? 1 - err / r.n : null,
    ms: msN ? ms / msN : null,
  }));
}

/** 一段时间里完成的课的平均准确率；没有课时为 null */
export function avgAccuracy(
  sessions: readonly (SessionLite & { accuracy: number })[],
  from: number,
  to: number,
): number | null {
  const xs = sessions.filter(
    (s) => s.kind === 'lesson' && s.complete && s.startedAt >= from && s.startedAt < to,
  );
  return xs.length ? xs.reduce((a, s) => a + s.accuracy, 0) / xs.length : null;
}

/** 家长区「这周练得怎样」：一个孩子一份周报 */
export function weekReport(
  sessions: readonly (SessionLite & { accuracy: number; refId: string })[],
  keyStats: Readonly<Record<string, KeyStat>>,
  cleared: number,
  guides: ReadonlySet<string>,
  now: number,
) {
  const week = weekMinutes(sessions, now);
  const lessons = sessions.filter((s) => !guides.has(s.refId));
  const last = Math.max(0, ...sessions.filter(played).map((s) => s.startedAt));
  const weak = Object.entries(keyStats)
    .filter(([k, s]) => k !== ' ' && s.n >= 10 && s.emaErr > 0.05)
    .sort((a, b) => b[1].emaErr - a[1].emaErr)
    .slice(0, 3)
    .map(([k]) => k);
  return {
    week,
    minutes: week.reduce((a, m) => a + m, 0),
    days: week.filter((m) => m > 0).length,
    streak: streak(sessions, now),
    lastAt: last || null,
    onlyGames: !last && sessions.some((s) => s.durationMs > 0),
    accuracy: avgAccuracy(lessons, now - 14 * DAY, now + 1),
    cleared,
    weak,
  };
}
