// 从本局错键找一个能立即开始的小任务。by AI.Coding
import { ACTIVITIES } from '../activities/index';
import type { SuggestionContext, UnlockCtx } from '../activities/types';
import { buildDrill, type KeyStat } from '../engine/adaptive';
import { materialFor } from '../content/lessons';
import type { KeyObservation } from '../engine/session';
import type { Route } from './state.svelte';

/** 玩法各自登记建议；样本足够但无法辨键时退到弱键短练。 */
export function nextPractice(
  confusions: SuggestionContext['confusions'],
  ctx: UnlockCtx,
  stats: Readonly<Record<string, KeyStat>>,
): { text: string; label: string; route: Route } | undefined {
  if (!confusions.length) return;
  for (const activity of ACTIVITIES.values()) {
    if (!activity.unlock(ctx)) continue;
    const next = activity.suggest?.({ ...ctx, confusions });
    if (next) return { ...next, route: { name: 'activity', id: activity.id, params: next.params } };
  }
  const pair = confusions.find(
    (entry) => /^[a-z]$/.test(entry.key) && ctx.learnedKeys.includes(entry.key),
  );
  if (!pair) return;
  const { text, weak } = buildDrill(
    stats,
    ctx.learnedKeys,
    materialFor(ctx.learnedKeys),
    40,
    Math.random,
    { focusKeys: [pair.key] },
  );
  if (!text) return;
  return {
    text: `${pair.key.toUpperCase()} 有 ${pair.count} 次按错，试试弱键短练。`,
    label: '去短练',
    route: { name: 'drill', text, weak },
  };
}

export interface PracticeInvite {
  kicker: string;
  text: string;
  label: string;
  activityId?: string;
  route: Route;
}

export type MilestoneErrand = PracticeInvite;

const HARBOR_FULL_OPEN_ACTIVITIES = ['cards', 'lighthouse', 'notes', 'seasons'] as const;

/** 通关关键里程碑课时，给尚未试过对应玩法的新手一次轻量"差事"邀请。 */
export function milestoneErrand(
  lessonId: string | undefined,
  ctx: UnlockCtx,
  playedActivityIds: ReadonlySet<string>,
  hasMailSent = false,
): MilestoneErrand | undefined {
  if (!lessonId) return;
  if (
    lessonId === '1-3' &&
    ctx.cleared('1-3') &&
    !playedActivityIds.has('shells') &&
    ACTIVITIES.get('shells')?.unlock(ctx)
  ) {
    return {
      kicker: '小八的新差事',
      text: '刚学会 S 和 L！帮小八把两盒贝壳分一分吧（30 秒）。',
      label: '去分贝壳',
      activityId: 'shells',
      route: { name: 'activity', id: 'shells' },
    };
  }
  if (
    lessonId === '1-7' &&
    ctx.cleared('1-7') &&
    !playedActivityIds.has('beat') &&
    ACTIVITIES.get('beat')?.unlock(ctx)
  ) {
    return {
      kicker: '小八的新差事',
      text: '基准键全通关啦！来给潮汐节拍乐队敲一小段吧。',
      label: '去敲节拍',
      activityId: 'beat',
      route: { name: 'activity', id: 'beat' },
    };
  }
  if (
    lessonId === '2-7' &&
    ctx.cleared('2-7') &&
    !playedActivityIds.has('dive') &&
    ACTIVITIES.get('dive')?.unlock(ctx)
  ) {
    return {
      kicker: '小八的新差事',
      text: '上排键也学会啦！开潜艇打词充氧，去捞海底宝箱吧。',
      label: '去海底寻宝',
      activityId: 'dive',
      route: { name: 'activity', id: 'dive' },
    };
  }
  if (
    lessonId === '3-6' &&
    ctx.cleared('3-6') &&
    !hasMailSent &&
    !HARBOR_FULL_OPEN_ACTIVITIES.some((id) => playedActivityIds.has(id))
  ) {
    return {
      kicker: '新海域开放',
      text: '整座出海码头和漂流瓶邮局都开放啦，去挑一件新任务吧！',
      label: '去出海码头',
      activityId: 'postoffice',
      route: { name: 'harbor' },
    };
  }
}

/** 建议需要至少十二个观测，以及同一个实际错键至少出现三次。 */
export function summarizeConfusions(
  observations: readonly KeyObservation[],
): SuggestionContext['confusions'] {
  if (observations.length < 12) return [];
  const counts = new Map<string, { key: string; pressed: string; count: number }>();
  for (const observation of observations) {
    const pressed = observation.confusions[0];
    if (pressed === undefined) continue;
    const id = JSON.stringify([observation.key, pressed]);
    const entry = counts.get(id) ?? { key: observation.key, pressed, count: 0 };
    entry.count++;
    counts.set(id, entry);
  }
  return [...counts.values()].filter(({ count }) => count >= 3).sort((a, b) => b.count - a.count);
}
