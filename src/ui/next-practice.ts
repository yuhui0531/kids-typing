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
