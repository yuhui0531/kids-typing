// 指法周报、课后提醒和加练选键。by AI.Coding
import { buildDrill, type KeyStat } from '../engine/adaptive';
import { fingerIdFor, keyFor, type FingerId } from '../engine/fingers';
import { isCleared, type LessonProgress } from '../engine/progress';
import { median } from '../engine/scoring';
import type { Posture } from '../engine/posture';
import { DAY, weekStart } from '../engine/time';
import { LESSONS, materialFor } from './lessons';

interface Practice {
  complete: boolean;
  startedAt: number;
  posture?: Posture;
  medianMs?: number | null;
}

type Progress = Readonly<Record<string, LessonProgress | undefined>>;
export type PostureTip = 'hunt' | 'peek';

/** 最近的完整练习按时间倒序，同时间沿用记录来源顺序。 */
function latest(sessions: readonly Practice[]) {
  return sessions
    .filter((s) => s.complete)
    .toReversed()
    .sort((a, b) => b.startedAt - a.startedAt);
}

/** 本局和最近三次有结论的练习同为异常节奏时才提醒。 */
export function fingeringTip(
  sessions: readonly Practice[],
  current: Posture | undefined,
): PostureTip | undefined {
  const flag = current?.flag;
  if (flag !== 'hunt' && flag !== 'peek') return;
  const three = latest(sessions)
    .filter((s) => s.posture && s.posture.flag !== 'unknown')
    .slice(0, 3);
  if (three.length === 3 && three.every((s) => s.posture?.flag === flag)) return flag;
}

/** 本周观察按 UTC+8 周一划分，偏慢次数相同时保留最近一局的手指。 */
export function fingeringWeek(sessions: readonly Practice[], now: number) {
  const from = weekStart(now);
  const counts = { hunt: 0, peek: 0, ok: 0, unknown: 0 };
  let shiftWrongSide = 0;
  const slow = new Map<FingerId, number>();
  for (const { startedAt, posture } of latest(sessions)) {
    if (!posture || startedAt < from || startedAt >= from + 7 * DAY) continue;
    counts[posture.flag]++;
    shiftWrongSide += posture.shiftWrongSide;
    if (posture.slowFinger) slow.set(posture.slowFinger, (slow.get(posture.slowFinger) ?? 0) + 1);
  }
  return {
    ...counts,
    shiftWrongSide,
    slowFinger: [...slow].sort((a, b) => b[1] - a[1])[0]?.[0],
  };
}

/** 从首节字母课通关后开始加练，引导课的空格不能单独出题。 */
export function fingeringLearned(progress: Progress): string[] {
  return LESSONS.findLast((l) => l.kind !== 'guide' && isCleared(progress[l.id]))?.learned ?? [];
}

function keyFinger(key: string): FingerId | undefined {
  return fingerIdFor(keyFor(key)?.code ?? '');
}

/** 亲眼观察优先，已观察到使用的手指也可凭连续偏慢得到加练。 */
export function suggestedFinger(
  sessions: readonly Practice[],
  learned: readonly string[],
  observed?: readonly FingerId[],
): FingerId | undefined {
  const available = new Set(learned.map(keyFinger));
  if (observed?.length) {
    // 空格虽默认用右手演示，观察到任何一只拇指都算完成。
    const thumbUsed = observed.includes('L:thumb') || observed.includes('R:thumb');
    const missing = [...available].find(
      (id) => id && (id === 'R:thumb' ? !thumbUsed : !observed.includes(id)),
    );
    if (missing) return missing;
  }
  const slow = new Map<FingerId, number>();
  for (const { posture } of latest(sessions).slice(0, 5)) {
    const id = posture?.slowFinger;
    if (!id || id.endsWith(':thumb') || !available.has(id)) continue;
    const count = (slow.get(id) ?? 0) + 1;
    if (count >= 3) return id;
    slow.set(id, count);
  }
}

/** 用近几局节奏估算 45 秒的长度，已学词不足时沿用生成器的往返组合。 */
export function buildFingerDrill(
  finger: FingerId,
  learned: readonly string[],
  stats: Readonly<Record<string, KeyStat>>,
  sessions: readonly Practice[],
) {
  const focusKeys = learned.filter((key) => keyFinger(key) === finger);
  const timings = latest(sessions)
    .flatMap((s) => (s.posture && s.medianMs ? [s.medianMs] : []))
    .slice(0, 5);
  const ms = Math.min(2000, Math.max(180, median(timings) ?? 850));
  const length = Math.round(45000 / ms);
  const material = materialFor(learned);
  // 拇指练的是词间空格，把学过的短词和单字都交给生成器。
  const pool = focusKeys.includes(' ')
    ? [...material.flatMap((part) => part.split(' ')), ...learned]
    : material;
  return buildDrill(stats, learned, pool, length, Math.random, { focusKeys });
}
