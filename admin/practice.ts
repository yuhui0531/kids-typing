// 只从有按键证据的海岛关卡还原活动指标，不推断其他活动的默认列。by AI.Coding
import { activityContext } from '../src/activities/index';
import { activity, hitRate } from '../src/activities/islands/logic';
import type { Practice } from './types';

/** 按历史版本回放题目，超时和重复错键也使用练习端的命中率公式。 */
export function islandRates(row: Pick<Practice, 'kind' | 'refId' | 'activity' | 'durationMs'>) {
  if (row.kind !== 'activity' || row.refId !== activity.id || !row.activity) return null;
  const { activityVer, seed, params, payload } = row.activity;
  if (
    !Number.isSafeInteger(activityVer) ||
    !Number.isInteger(seed) ||
    seed < 0 ||
    seed > 0xffffffff
  )
    return null;
  const replay =
    activityVer === activity.version ? activity.replay : activity.versions?.[activityVer];
  if (!replay) return null;
  // 海岛题面仅依赖版本、开局参数和按键，不使用成员当前进度。
  const task = replay.build(seed, params, activityContext({}));
  const result = task && replay.verify(task, payload, row.durationMs);
  if (!result?.typing) return null;
  const { firstTryCorrect: first, extraErrors } = result.typing;
  const targets = result.chars;
  const errors = targets - first + extraErrors;
  if (targets + errors === 0) return null;
  return { hit: hitRate(targets, errors), first, targets, errors };
}
