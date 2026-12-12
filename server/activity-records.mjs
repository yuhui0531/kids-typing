// 活动证据只走登记的纯函数，统计列使用重放结果。by AI.Coding
import { ACTIVITIES, activityContext, checkActivityEvidence } from '../src/activities/index';
import { cpm } from '../src/engine/scoring';
import { DAY, ymd } from '../src/engine/time';
import { countUniquePaperChars, PAPER_MIN_UNIQUE } from '../src/activities/paper/logic';

/** 在重放前检查通用字段、序列化大小及版本。 */
export function checkActivityRecord(r, { progress, familyItem, now = Date.now() }) {
  const activity = ACTIVITIES.get(r.refId);
  if (!activity || !r.complete) return { reason: 'bad activity' };
  if (activity.scoring === 'creative' && (r.startedAt < now - 3 * DAY || r.startedAt > now))
    return { reason: 'activity outside offline window' };
  if (
    activity.id === 'paper' &&
    (r.payload?.date !== ymd(r.startedAt) ||
      typeof r.payload?.text !== 'string' ||
      r.payload.text.length > 400 ||
      countUniquePaperChars(r.payload.text) < PAPER_MIN_UNIQUE)
  )
    return { reason: 'bad paper date or text' };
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
  const { result, evidence, suspicious } = checked;
  const typing = activity.id === 'islands' ? result.typing : undefined;
  if (activity.uploadParams?.(evidence.params, ctx) === false)
    return { reason: 'bad activity params' };
  if (activity.id === 'maze-draw' && evidence.activityVer === 1)
    return { reason: 'drawing needs a saved new artwork' };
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
      firstTryCorrect: typing?.firstTryCorrect ?? result.chars,
      extraErrors: typing?.extraErrors ?? 0,
      accuracy: typing?.accuracy ?? (result.chars ? 1 : 0),
      cpm: Math.min(100000, cpm(result.chars, r.durationMs)),
      wpm: 0,
      maxCombo: 0,
      medianMs: null,
      score: activity.scoring === 'replay' && !suspicious ? result.score : null,
      activity: evidence,
      activityPassed: result.passed,
      activityRewardVer: 2,
    },
    perKey: {},
    obs: [],
    suspicious,
    result,
    activity,
  };
}
