// 活动证据只走登记的纯函数，统计列使用重放结果。by AI.Coding
import { ACTIVITIES, activityContext, checkActivityEvidence } from '../src/activities/index';
import { cpm } from '../src/engine/scoring';

/** 在重放前检查通用字段、序列化大小及版本。 */
export function checkActivityRecord(r, { progress, familyItem }) {
  const activity = ACTIVITIES.get(r.refId);
  if (!activity || !r.complete) return { reason: 'bad activity' };
  const activityData = {
    activityVer: r.activityVer,
    seed: r.seed,
    params: r.params,
    payload: r.payload,
  };
  const ctx = activityContext(
    progress,
    familyItem,
    { memberId: r.memberId, runId: r.clientId },
    r.startedAt,
  );
  if (!activity.unlock(ctx)) return { reason: 'activity locked' };
  const checked = checkActivityEvidence(activity, activityData, r.durationMs, ctx);
  if (!checked) return { reason: 'bad activity evidence' };
  const { result, evidence } = checked;
  return {
    rec: {
      clientId: r.clientId,
      ver: r.ver,
      kind: 'activity',
      refId: activity.id,
      startedAt: r.startedAt,
      durationMs: r.durationMs,
      complete: true,
      targetChars: result.chars,
      firstTryCorrect: result.chars,
      extraErrors: 0,
      accuracy: result.chars ? 1 : 0,
      cpm: Math.min(100000, cpm(result.chars, r.durationMs)),
      wpm: 0,
      maxCombo: 0,
      medianMs: null,
      score: activity.scoring === 'replay' ? result.score : null,
      activity: evidence,
      activityPassed: result.passed,
    },
    perKey: {},
    obs: [],
    suspicious: false,
    result,
    activity,
  };
}
