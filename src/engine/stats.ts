// 「我的进步」与家长周报从练习记录和按键统计实时计算。by AI.Coding
import { LESSONS } from '../content/lessons';
import type { KeyStat } from './adaptive';
import { fingerFor, keyFor, type FingerKind, type Hand } from './fingers';
import { handOf } from './hand-balance';
import { weekMinutes, type SessionLite } from './goal';
import { hintLevel } from './mastery';
import {
  accuracy,
  inRange,
  isEffective as played,
  isSample,
  MIN_EFFECTIVE_MS,
  wpm,
  type RecLite,
} from './metrics';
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

/** 先合计原始时长再显示，短练习不会被折成零分钟。 */
export function formatPracticeTime(minutes: number) {
  const seconds = Math.round(minutes * 60);
  if (!seconds) return minutes > 0 ? '不足 1 秒' : '0 秒';
  const hours = Math.floor(seconds / 3600);
  const mins = Math.floor(seconds / 60) % 60;
  const secs = seconds % 60;
  return [
    hours && `${hours} 小时`,
    mins && `${mins} ${hours || secs ? '分' : '分钟'}`,
    secs && `${secs} 秒`,
  ]
    .filter(Boolean)
    .join(' ');
}

/** 日历和明细使用同一个有效时间口径，游戏和未计入记录仍允许查看。 */
export function practiceDay<T extends SessionLite>(sessions: readonly T[], date: number) {
  const start = dayStart(date);
  const rows = inRange(sessions, start, start + DAY).sort((a, b) => b.startedAt - a.startedAt);
  const kinds = minutesByKind(rows);
  return { rows, kinds, minutes: kinds.lesson + kinds.drill + kinds.activity };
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

export interface StatsSessionLike {
  kind: RecLite['kind'];
  complete: boolean;
  startedAt?: number;
  refId?: string;
  suspicious?: boolean;
  syncRejection?: string;
  perKey?: Record<string, { n: number; err: number; medianMs?: number }>;
  unhintedKeys?: Record<string, number>;
  alwaysHint?: boolean;
  sessionConfusions?: Record<string, Record<string, number>>;
}

export interface FeedbackStatsOptions {
  alwaysHint?: boolean;
}

/** 合并本周有逐键证据的完整练习，排除未学键与偶发误触。 */
export function weeklyConfusion(
  sessions: readonly (RecLite & StatsSessionLike)[],
  now: number,
  learned: readonly string[],
) {
  const keys = new Set(learned.filter((key) => handOf(key)));
  const stats = new Map<string, { n: number; pairs: Map<string, number> }>();
  for (const row of inRange(sessions, weekStart(now), now + 1)) {
    if (!isSample(row) || row.syncRejection || !row.perKey || !row.sessionConfusions) continue;
    for (const [key, { n }] of Object.entries(row.perKey)) {
      if (!keys.has(key) || n <= 0) continue;
      const stat = stats.get(key) ?? { n: 0, pairs: new Map<string, number>() };
      stat.n += n;
      for (const [other, count] of Object.entries(row.sessionConfusions[key] ?? {})) {
        // 同一物理键的大小写差异不能生成「把 D 按成 D」的两键练习。
        if (keys.has(other) && keyFor(other)?.code !== keyFor(key)?.code)
          stat.pairs.set(other, (stat.pairs.get(other) ?? 0) + count);
      }
      stats.set(key, stat);
    }
  }
  let best: { key: string; other: string; count: number } | null = null;
  // 沿用进步提示的样本和错键次数门槛，按实际发生次数排序。
  for (const [key, { n, pairs }] of stats) {
    if (n < 10) continue;
    for (const [other, count] of pairs) {
      if (count >= 3 && count / n > 0.08 && (!best || count > best.count))
        best = { key, other, count };
    }
  }
  return best;
}

export const UNHINTED_MIN_SAMPLES = 10;
const CONQUER_MIN_WINDOW_SAMPLES = 10;
const CONQUER_EARLY_MIN_COUNT = 2;
const CONQUER_EARLY_MIN_RATE = 0.08;
const CONQUER_RECENT_MAX_RATE = 0.03;
const CONQUER_RECENT_MAX_KEY_ERR = 0.08;
const CONQUER_MIN_DROP = 0.06;

const keyLabel = (k: string) => (k === ' ' ? '空格' : k.toUpperCase());

function fastAccurateKeys(keyStats: Readonly<Record<string, KeyStat>>) {
  return Object.entries(keyStats)
    .filter(([k, s]) => k !== ' ' && hintLevel(s) === 'weak')
    .sort((a, b) => a[1].emaErr - b[1].emaErr || a[1].emaMs - b[1].emaMs)
    .map(([k]) => k);
}

/** 仅依据未被 alwaysHint 覆盖的真实未亮提示记录统计「没用屏幕提示就按对」的键。 */
export function unhintedProvenKeys(
  keyStats: Readonly<Record<string, KeyStat>>,
  sessions: readonly StatsSessionLike[],
  options?: FeedbackStatsOptions,
): string[] {
  if (options?.alwaysHint) return [];
  const counts = new Map<string, number>();
  for (const s of sessions) {
    if (
      (s.kind !== 'lesson' && s.kind !== 'drill') ||
      !s.complete ||
      s.suspicious ||
      s.syncRejection ||
      s.alwaysHint ||
      !s.unhintedKeys
    ) {
      continue;
    }
    for (const [key, n] of Object.entries(s.unhintedKeys)) {
      if (key === ' ' || typeof n !== 'number' || !Number.isFinite(n) || n <= 0) continue;
      counts.set(key, (counts.get(key) ?? 0) + n);
    }
  }
  return [...counts.entries()]
    .filter(([k, n]) => n >= UNHINTED_MIN_SAMPLES && (!keyStats[k] || keyStats[k]!.emaErr <= 0.08))
    .sort((a, b) => (keyStats[a[0]]?.emaErr ?? 0) - (keyStats[b[0]]?.emaErr ?? 0) || b[1] - a[1])
    .map(([k]) => k);
}

/** 比较同一键对在早期与近期窗口的错率变化；样本不足或老记录无分段证据时不返回突破结论。 */
export function findConqueredPair(
  sessions: readonly StatsSessionLike[],
): { key: string; other: string } | null {
  const segmented = sessions
    .filter(
      (s) =>
        (s.kind === 'lesson' || s.kind === 'drill') &&
        s.complete &&
        !s.suspicious &&
        !s.syncRejection &&
        s.perKey !== undefined &&
        s.sessionConfusions !== undefined,
    )
    .sort((a, b) => (a.startedAt ?? 0) - (b.startedAt ?? 0));

  if (segmented.length < 2) return null;

  const candidateKeys = new Set<string>();
  for (const s of segmented) {
    for (const key of Object.keys(s.perKey ?? {})) {
      if (key !== ' ') candidateKeys.add(key);
    }
  }

  let best: { key: string; other: string; drop: number; earlyCount: number } | undefined;

  for (const key of candidateKeys) {
    const keySessions = segmented.filter((s) => (s.perKey?.[key]?.n ?? 0) > 0);
    if (keySessions.length < 2) continue;

    const totalN = keySessions.reduce((sum, s) => sum + (s.perKey?.[key]?.n ?? 0), 0);
    if (totalN < CONQUER_MIN_WINDOW_SAMPLES * 2) continue;

    let bestSplit = -1;
    let bestBalance = Infinity;
    let runningN = 0;
    for (let i = 1; i < keySessions.length; i++) {
      runningN += keySessions[i - 1]!.perKey?.[key]?.n ?? 0;
      const earlyN = runningN;
      const recentN = totalN - runningN;
      if (earlyN >= CONQUER_MIN_WINDOW_SAMPLES && recentN >= CONQUER_MIN_WINDOW_SAMPLES) {
        const balance = Math.abs(earlyN - recentN);
        if (balance < bestBalance) {
          bestBalance = balance;
          bestSplit = i;
        }
      }
    }
    if (bestSplit < 1) continue;

    const earlyWin = keySessions.slice(0, bestSplit);
    const recentWin = keySessions.slice(bestSplit);
    const earlyN = earlyWin.reduce((sum, s) => sum + (s.perKey?.[key]?.n ?? 0), 0);
    const recentN = recentWin.reduce((sum, s) => sum + (s.perKey?.[key]?.n ?? 0), 0);
    const recentKeyErr = recentWin.reduce((sum, s) => sum + (s.perKey?.[key]?.err ?? 0), 0);
    if (recentKeyErr / recentN > CONQUER_RECENT_MAX_KEY_ERR) continue;

    const earlyConfusions = new Map<string, number>();
    for (const s of earlyWin) {
      for (const [other, count] of Object.entries(s.sessionConfusions?.[key] ?? {})) {
        if (other === ' ' || other === key || count <= 0) continue;
        earlyConfusions.set(other, (earlyConfusions.get(other) ?? 0) + count);
      }
    }

    for (const [other, earlyPairCount] of earlyConfusions.entries()) {
      const earlyRate = earlyPairCount / earlyN;
      if (earlyPairCount < CONQUER_EARLY_MIN_COUNT || earlyRate < CONQUER_EARLY_MIN_RATE) continue;

      const recentPairCount = recentWin.reduce(
        (sum, s) => sum + (s.sessionConfusions?.[key]?.[other] ?? 0),
        0,
      );
      const recentRate = recentPairCount / recentN;
      const drop = earlyRate - recentRate;
      if (
        recentRate <= CONQUER_RECENT_MAX_RATE &&
        drop >= CONQUER_MIN_DROP &&
        recentRate <= earlyRate * 0.4
      ) {
        if (!best || drop > best.drop || (drop === best.drop && earlyPairCount > best.earlyCount)) {
          best = { key, other, drop, earlyCount: earlyPairCount };
        }
      }
    }
  }

  return best ? { key: best.key, other: best.other } : null;
}

/** 提炼 1–3 条真实能力变化；样本不足时留空，不给孩子贴薄弱标签，绝不夸大盲打。 */
export function progressHighlights(
  keyStats: Readonly<Record<string, KeyStat>>,
  sessions: readonly StatsSessionLike[],
  options?: FeedbackStatsOptions,
): ProgressHighlight[] {
  const out: ProgressHighlight[] = [];
  const unhinted = unhintedProvenKeys(keyStats, sessions, options);
  const fast = fastAccurateKeys(keyStats);

  if (unhinted.length >= 1) {
    const top = unhinted
      .slice(0, unhinted.length <= 6 ? 6 : 4)
      .map(keyLabel)
      .join('、');
    out.push({
      icon: 'sprout',
      tone: 'green',
      text:
        unhinted.length <= 6
          ? `最近 ${top} 没用屏幕提示就按对了`
          : `最近 ${top} 等 ${unhinted.length} 个键没用屏幕提示就按对了`,
    });
  } else if (fast.length >= 1) {
    const top = fast
      .slice(0, fast.length <= 6 ? 6 : 4)
      .map(keyLabel)
      .join('、');
    out.push({
      icon: 'sprout',
      tone: 'green',
      text:
        fast.length <= 6
          ? `最近 ${top} 按得又快又准，可以试试少一点提示`
          : `最近 ${top} 等 ${fast.length} 个键按得又快又准，可以试试少一点提示`,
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

  const conquered = findConqueredPair(sessions);
  if (conquered) {
    out.push({
      icon: 'check',
      tone: 'green',
      text: `以前常把 ${keyLabel(conquered.key)} 按成 ${keyLabel(conquered.other)}，现在已经能分清啦`,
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

// 引导课单独展示完成数，与正式课程的达标、有效练习分别计算。
export const guideLessons = LESSONS.filter((lesson) => lesson.kind === 'guide');

/** 只有无其他学习证据且实际玩过游戏时才归为只玩游戏。 */
function practiceStage(sessions: readonly RecLite[], opened: number, guides: number, last: number) {
  if (last) return 'effective';
  if (opened) return 'archive';
  const active = sessions.filter((s) => s.durationMs > 0);
  if (
    active.some(
      (s) =>
        (s.kind === 'drill' || (s.kind === 'lesson' && !s.refId.startsWith('0-'))) &&
        !s.complete &&
        s.durationMs < MIN_EFFECTIVE_MS,
    )
  )
    return 'short';
  if (guides >= guideLessons.length) return 'introDone';
  if (guides || active.some((s) => s.kind === 'lesson' && s.refId.startsWith('0-'))) return 'intro';
  if (active.some((s) => s.kind !== 'game')) return 'other';
  return active.length ? 'games' : 'empty';
}

/** 家长区「这周练得怎样」：一个孩子一份周报，兼容只有通关进度的旧档案。 */
export function weekReport(
  sessions: readonly (RecLite & StatsSessionLike)[],
  keyStats: Readonly<Record<string, KeyStat>>,
  opened: number,
  now: number,
  options?: FeedbackStatsOptions & { guides?: number },
) {
  const week = weekMinutes(sessions, now);
  const last = Math.max(0, ...sessions.filter(played).map((s) => s.startedAt));
  const w0 = weekStart(now);
  const completed = new Set(
    sessions.filter((s) => s.kind === 'lesson' && s.complete).map((s) => s.refId),
  );
  const guides = Math.max(
    options?.guides ?? 0,
    guideLessons.filter((l) => completed.has(l.id)).length,
  );
  const stage = practiceStage(sessions, opened, guides, last);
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
    stage,
    guides,
    onlyGames: stage === 'games',
    /** 近 14 天准确率（和进步页同一口径） */
    accuracy: accuracy(inRange(sessions, now - 14 * DAY, now + 1)),
    /** 本周速度 */
    wpm: wpm(inRange(sessions, w0, w0 + 7 * DAY)),
    opened,
    weak,
    unhintedCount: unhintedProvenKeys(keyStats, sessions, options).length,
    fastAccurateCount: fastAccurateKeys(keyStats).length,
    conqueredPair: findConqueredPair(sessions),
  };
}
