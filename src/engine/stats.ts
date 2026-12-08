// 「我的进步」页的统计：都从练习记录和按键统计实时算出来。
import type { KeyStat } from './adaptive';
import { fingerFor, keyFor, type FingerKind, type Hand } from './fingers';
import { handOf } from './hand-balance';
import { weekMinutes, type SessionLite } from './goal';
import { hintLevel } from './mastery';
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

export interface ProgressHighlight {
  icon: 'sprout' | 'check' | 'sparkle' | 'target';
  tone: 'green' | 'sea' | 'sun';
  text: string;
}

const keyLabel = (k: string) => (k === ' ' ? '空格' : k.toUpperCase());

function blindKeys(keyStats: Readonly<Record<string, KeyStat>>) {
  return Object.entries(keyStats)
    .filter(([k, s]) => k !== ' ' && hintLevel(s) === 'weak')
    .sort((a, b) => a[1].emaErr - b[1].emaErr || a[1].emaMs - b[1].emaMs)
    .map(([k]) => k);
}

function findConqueredPair(keyStats: Readonly<Record<string, KeyStat>>) {
  let best: { key: string; other: string; count: number } | undefined;
  for (const [key, s] of Object.entries(keyStats)) {
    if (key === ' ' || s.n < 30 || s.emaErr > 0.06) continue;
    for (const [other, count] of Object.entries(s.confusions)) {
      if (other === ' ' || other === key || count < 2) continue;
      if (!best || count > best.count) best = { key, other, count };
    }
  }
  return best ? { key: best.key, other: best.other } : null;
}

/** 提炼 1–3 条真实能力变化；样本不足时留空，不给孩子贴薄弱标签。 */
export function progressHighlights(
  keyStats: Readonly<Record<string, KeyStat>>,
  sessions: readonly Pick<RecLite, 'kind' | 'complete'>[],
): ProgressHighlight[] {
  const out: ProgressHighlight[] = [];
  const blind = blindKeys(keyStats);
  if (blind.length >= 1) {
    const top = blind
      .slice(0, blind.length <= 6 ? 6 : 4)
      .map(keyLabel)
      .join('、');
    out.push({
      icon: 'sprout',
      tone: 'green',
      text:
        blind.length <= 6
          ? `不用提示也能稳稳盲打：${top}`
          : `已有 ${blind.length} 个键不用提示就能盲打（如 ${top} 等）`,
    });
  } else {
    const medium = Object.entries(keyStats)
      .filter(([k, s]) => k !== ' ' && hintLevel(s) === 'medium')
      .sort((a, b) => a[1].emaErr - b[1].emaErr)
      .map(([k]) => k);
    if (medium.length >= 2) {
      const top = medium.slice(0, 4).map(keyLabel).join('、');
      out.push({
        icon: 'sprout',
        tone: 'sea',
        text: `${top} 等 ${medium.length} 个键快不用提示啦，再练几局就更稳`,
      });
    }
  }

  const conquered = findConqueredPair(keyStats);
  if (conquered) {
    out.push({
      icon: 'check',
      tone: 'green',
      text: `以前常把 ${keyLabel(conquered.key)} 按成 ${keyLabel(conquered.other)}，现在已经能稳稳分清啦`,
    });
  }

  const activityRuns = sessions.filter((s) => s.kind === 'activity' && s.complete).length;
  if (activityRuns >= 1) {
    out.push({
      icon: 'sparkle',
      tone: 'sun',
      text: `已在出海任务里实战练习 ${activityRuns} 局，把学过的键真正用起来啦`,
    });
  }

  if (out.length < 3) {
    const focus = Object.entries(keyStats)
      .filter(([k, s]) => k !== ' ' && s.n >= 10 && s.emaErr > 0.08)
      .sort((a, b) => b[1].emaErr - a[1].emaErr)[0];
    if (focus) {
      const [key, stat] = focus;
      const conf = Object.entries(stat.confusions)
        .filter(([other, count]) => other !== ' ' && other !== key && count >= 3)
        .sort((a, b) => b[1] - a[1])[0];
      out.push({
        icon: 'target',
        tone: 'sun',
        text: conf
          ? `下次可以重点分清 ${keyLabel(key)} 和 ${keyLabel(conf[0])}`
          : `下次可以顺手把 ${keyLabel(key)} 再练稳一点`,
      });
    }
  }

  return out.slice(0, 3);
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
    blindCount: blindKeys(keyStats).length,
    conqueredPair: findConqueredPair(keyStats),
  };
}
