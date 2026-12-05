// 「我的进步」页的统计：都从练习记录和按键统计实时算出来。
import type { KeyStat } from './adaptive';
import { fingerFor, keyFor, type FingerKind, type Hand } from './fingers';
import { handOf } from './hand-balance';
import { weekMinutes, type SessionLite } from './goal';
import { accuracy, inRange, isEffective as played, wpm, type RecLite } from './metrics';
import { DAY, dayStart, weekStart } from './time';

export { dayStart };

/** 连续练习了几天：今天还没练就从昨天往前数 */
export function streak(sessions: readonly SessionLite[], now: number): number {
  const days = new Set(sessions.filter(played).map((s) => dayStart(s.startedAt)));
  let d = dayStart(now);
  if (!days.has(d)) d -= DAY;
  let n = 0;
  while (days.has(d)) {
    n++;
    d -= DAY;
  }
  return n;
}

/** 练习日历：最近 weeks 周，从周一排起，每格一天的分钟数；今天以后的格子 minutes 为 null */
export function calendar(sessions: readonly SessionLite[], now: number, weeks = 5) {
  const first = weekStart(now) - (weeks - 1) * 7 * DAY;
  const t = dayStart(now);
  const cells = Array.from({ length: weeks * 7 }, (_, i) => {
    const day = first + i * DAY;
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

/** 上课、加练（只算有效练习）、游戏各练了几分钟 */
export function minutesByKind(sessions: readonly SessionLite[]) {
  const out = { lesson: 0, drill: 0, game: 0, activity: 0 };
  for (const s of sessions) if (s.kind === 'game' || played(s)) out[s.kind] += s.durationMs / 60000;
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

/** 两手分别有至少 30 次样本才作比较。准确率与速度指向不同手时优先准确率。 */
export function detectWeakHand(
  keyStats: Readonly<Record<string, KeyStat>>,
): { hand: Hand; reason: 'accuracy' | 'speed' } | undefined {
  const sides = { L: { n: 0, err: 0, ms: 0, msN: 0 }, R: { n: 0, err: 0, ms: 0, msN: 0 } };
  for (const [char, stat] of Object.entries(keyStats)) {
    const hand = handOf(char);
    if (!hand || !stat.n) continue;
    const side = sides[hand];
    side.n += stat.n;
    side.err += stat.n * stat.emaErr;
    if (stat.emaMs > 0) {
      side.ms += stat.n * stat.emaMs;
      side.msN += stat.n;
    }
  }
  const { L, R } = sides;
  if (Math.min(L.n, R.n) < 30) return;
  const errorGap = L.err / L.n - R.err / R.n;
  if (Math.abs(errorGap) >= 0.03 - Number.EPSILON)
    return { hand: errorGap > 0 ? 'L' : 'R', reason: 'accuracy' };
  if (Math.min(L.msN, R.msN) < 30) return;
  const l = L.ms / L.msN;
  const r = R.ms / R.msN;
  if (Math.max(l, r) / Math.min(l, r) >= 1.15) return { hand: l > r ? 'L' : 'R', reason: 'speed' };
}

/** 家长区「这周练得怎样」：一个孩子一份周报 */
export function weekReport(
  sessions: readonly RecLite[],
  keyStats: Readonly<Record<string, KeyStat>>,
  opened: number,
  now: number,
) {
  const week = weekMinutes(sessions, now);
  const last = Math.max(0, ...sessions.filter(played).map((s) => s.startedAt));
  const w0 = weekStart(now);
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
    /** 近 14 天准确率（和进步页同一口径） */
    accuracy: accuracy(inRange(sessions, now - 14 * DAY, now + 1)),
    /** 本周速度 */
    wpm: wpm(inRange(sessions, w0, w0 + 7 * DAY)),
    opened,
    weak,
  };
}
