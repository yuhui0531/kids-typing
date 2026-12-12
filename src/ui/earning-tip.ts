// 心愿装扮的攒币建议，使用该成员最近实际得到的贝壳币。by AI.Coding
import { ACTIVITIES } from '../activities/index';
import type { UnlockCtx } from '../activities/types';
import { CHALLENGE_ID, CHALLENGE_UNIT, LESSONS } from '../content/lessons';
import { coinAwards, type CoinRecord } from '../engine/combo';
import { POSTCARD } from '../engine/postcard';
import { DAY } from '../engine/time';
import type { Route } from './state.svelte';

/** 取最近一周真实奖励的每分钟收益，时长下限避免短样本夸大。 */
export function earningTip(
  records: readonly CoinRecord[],
  id: string,
  ctx: UnlockCtx,
  current: string,
  now = Date.now(),
) {
  const course = (lessonId: string) => ({ name: 'lesson', lessonId }) as const;
  const challenge = LESSONS.filter((l) => l.unit === CHALLENGE_UNIT && l.kind === 'lesson').every(
    (l) => ctx.cleared(l.id),
  );
  const activity = ACTIVITIES.get('shells');
  let best: { label: string; route: Route; rate: number } = {
    label: '去上课攒币',
    route: course(current),
    rate: 0,
  };
  if (challenge)
    best = { label: '去今日挑战攒币', route: { name: 'drill', challenge: true }, rate: 0 };
  else if (activity?.unlock(ctx))
    best = { label: '去辨贝壳攒币', route: { name: 'activity', id: activity.id }, rate: 0 };
  const durations = new Map<string, { coins: number; ms: number; label: string; route: Route }>();
  for (const { award, record: r } of coinAwards(records, id)) {
    if (r.startedAt < now - 7 * DAY || typeof r.durationMs !== 'number') continue;
    let suggestion: { label: string; route: Route } | undefined;
    const a = ACTIVITIES.get(r.refId);
    if (r.kind === 'lesson') suggestion = { label: `重练 ${r.refId} 攒币`, route: course(r.refId) };
    else if (r.refId === CHALLENGE_ID && challenge)
      suggestion = { label: '去今日挑战攒币', route: { name: 'drill', challenge: true } };
    else if (r.refId === POSTCARD && ctx.cleared('3-6'))
      suggestion = { label: '去漂流瓶邮局攒币', route: { name: 'postoffice' } };
    else if (r.kind === 'activity' && a?.id === 'islands' && a.unlock(ctx))
      suggestion = { label: '去海岛闯关攒币', route: { name: 'islands', from: 'map' } };
    else if (r.kind === 'activity' && a?.unlock(ctx))
      suggestion = { label: `去${a.title}攒币`, route: { name: 'activity', id: a.id } };
    if (!suggestion) continue;
    const key = `${r.kind}:${r.refId}`;
    const sum = durations.get(key) ?? { ...suggestion, coins: 0, ms: 0 };
    sum.coins += award;
    sum.ms += Math.max(30_000, r.durationMs);
    durations.set(key, sum);
  }
  for (const { coins, ms, label, route } of durations.values()) {
    const rate = coins / ms;
    if (rate > best.rate) best = { label, route, rate };
  }
  return best;
}
