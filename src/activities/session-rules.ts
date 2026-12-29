// 共用活动外壳的取时和浏览存档规则。by AI.Coding
import { getXiaobaDraft } from './route-book/logic';
import { TEMPOS } from './beat/content';
import { STORY_SCRIPTS } from '../content/packs/stories';
import { hasActivityAction } from '../engine/restart';
import type { MailDraft } from '../engine/postcard';
import type { LessonProgress } from '../engine/progress';
import {
  activityLimit,
  type Activity,
  type ActivityContext,
  type ActivityResult,
  type ActivityRun,
  type Json,
} from './types';
import { ACTIVITIES, activityContext, replayActivity, replayVersion } from './index';
import { evaluateProofreadEvidence, type ProofreadTask } from './proofread/logic';

/** 用单调时钟在两个界面刷新之间取按键时刻。 */
export function activityTime(elapsed: number, lastTick: number, now: number, limit: number) {
  return Math.min(limit, elapsed + Math.floor(Math.max(0, Math.min(1000, now - lastTick))));
}

function isPlainObj(value: Json | undefined): value is Record<string, Json> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function sameStringList(a: unknown, b: unknown): boolean {
  return (
    Array.isArray(a) &&
    Array.isArray(b) &&
    a.length === b.length &&
    a.every((item, i) => typeof item === 'string' && item === b[i])
  );
}

/** 与服务端一样按开局时已学的键构建题目。校对存档中的题号只能用来核对，不能覆盖重放结果。 */
export function prepareActivityReplay(
  activity: Activity,
  run: ActivityRun,
  progress: Readonly<Record<string, LessonProgress>>,
  familyItem?: ActivityContext['familyItem'],
) {
  const ctx = activityContext(
    progress,
    familyItem,
    { memberId: run.profileId, runId: run.runId },
    run.startedAt,
  );
  const task = replayVersion(activity, run.activityVer)?.build(run.seed, run.params, ctx);
  if (task == null) return null;
  if (activity.id === 'proofread' && run.payload !== null) {
    const proof = task as ProofreadTask;
    const saved = run.payload;
    if (
      !isPlainObj(saved) ||
      (saved.itemIds !== undefined &&
        !sameStringList(
          saved.itemIds,
          proof.items.map((item) => item.id),
        )) ||
      !evaluateProofreadEvidence(proof, saved, run.elapsedMs)
    )
      return null;
  }
  return { task, ctx };
}

/** 区分空局、无法重放和有效成绩，只有有效成绩才进入写盘流程。 */
export async function settleActivity<T>(
  activity: Activity,
  run: ActivityRun,
  ctx: ActivityContext,
  save: (result: ActivityResult) => Promise<T>,
) {
  if (
    (activity.id === 'proofread' || activity.id === 'shadow-lab') &&
    run.elapsedMs >= activityLimit(activity, run.activityVer) &&
    !hasActivityAction(activity, run.payload)
  )
    return { status: 'empty' as const };
  const result =
    activity.scoring === 'none'
      ? { score: 0, chars: 0, passed: true }
      : replayActivity(activity, run, run.elapsedMs, ctx);
  if (!result) return { status: 'invalid' as const };
  try {
    const saved = await save(result);
    return { status: 'saved' as const, result, saved };
  } catch {
    return { status: 'retry' as const, payload: run.payload };
  }
}

/** 另一个窗口可能已经领过同一件收藏，只展示本局写事务确认新增的物品。 */
export function newActivityBadges(saved: {
  freshBadgeIds: string[];
  medals?: readonly { id: string }[];
}) {
  const { freshBadgeIds } = saved;
  const medals = (saved.medals ?? []).map((medal) => medal.id);
  return { freshBadgeIds, newBadgeIds: [...new Set([...medals, ...freshBadgeIds])] };
}

function hasRouteBookDraftEdits(data: Record<string, Json>): boolean {
  if (typeof data.receiptNote === 'string' && data.receiptNote.trim().length > 0) return true;

  const repair = isPlainObj(data.repair) ? data.repair : null;
  if (repair) {
    const seed = typeof repair.mapSeed === 'number' ? repair.mapSeed : 0;
    const baseline = getXiaobaDraft(seed);
    const lines = Array.isArray(repair.lines) ? repair.lines : [];
    const repairedFrom = Array.isArray(repair.repairedFrom)
      ? repair.repairedFrom
      : [...baseline.brokenLines];
    if (!sameStringList(lines, repairedFrom)) return true;
    if (typeof repair.title === 'string' && repair.title.trim() !== baseline.title) return true;
    if (repair.mapKind !== undefined && repair.mapKind !== 'fix-xiaoba') return true;
  }

  const author = isPlainObj(data.author) ? data.author : null;
  if (author) {
    if (typeof author.rev === 'number' && author.rev > 1) return true;
    const lines = Array.isArray(author.lines) ? author.lines : [];
    const untouchedLines = lines.length === 1 && (lines[0] === 'go 2' || lines[0] === 'go 1');
    if (!untouchedLines) return true;
    const title = typeof author.title === 'string' ? author.title.trim() : '';
    const defaultTitle = author.mapKind === 'turn' ? '海湾绕礁航线' : '我的海岛小路书';
    if (title !== defaultTitle) return true;
  }

  return false;
}

/** 空闲浏览退出时无需恢复；有正文的草稿允许续写。 */
export function shouldSaveActivityDraft(id: string | undefined, payload: Json) {
  if (id === 'islands') return Array.isArray(payload) && payload.length > 0;
  const data = isPlainObj(payload) ? payload : null;
  if (id === 'notes')
    return ['write', 'copy', 'reply'].includes(String(data?.mode)) && Boolean(data?.text);
  if (id === 'relay') return data?.writing === true && Boolean(data.text);
  if (id === 'route-book') return data ? hasRouteBookDraftEdits(data) : false;
  return id !== 'lighthouse';
}

/** 保留可恢复状态与推荐续玩分开。不能从旧载荷判断的内容仍可由玩法入口打开。 */
export function hasHarborProgress(id: string, payload: Json): boolean {
  const activity = ACTIVITIES.get(id);
  if (!activity || !shouldSaveActivityDraft(id, payload) || id === 'seasons') return false;
  if (id === 'route-book' || id === 'notes' || id === 'relay') return true;
  // 默认频道和待选速度只在组件内部展示。存档出现这些值代表孩子主动选过。
  if (id === 'story' && isPlainObj(payload) && STORY_SCRIPTS.some((s) => s.id === payload.scriptId))
    return true;
  if (id === 'beat' && isPlainObj(payload) && TEMPOS.some((t) => t.id === payload.tempo))
    return true;
  if (id === 'paper' && isPlainObj(payload)) {
    // 小报即使未写正文，主动换过版式也算创作。
    return (
      hasActivityAction(activity, payload) ||
      (typeof payload.frame === 'string' && payload.frame !== 'wave') ||
      (typeof payload.stamp === 'string' && payload.stamp !== 'harbor') ||
      (Array.isArray(payload.stickers) && !sameStringList(payload.stickers, ['octo']))
    );
  }
  return hasActivityAction(activity, payload);
}

/** 旧版存档按有效内容识别，新版另记录明确点击「暂停并存档」。 */
export function canRecommendDraft(run: ActivityRun) {
  return (
    run.retryEvidence !== undefined || !!run.lastActionAt || hasHarborProgress(run.id, run.payload)
  );
}

/** 同一成员先处理待结算，再按最后操作时间排序，旧存档回退到开局时间。 */
export function sortHarborDrafts(runs: readonly ActivityRun[], profileId: string) {
  return runs
    .filter((run) => run.profileId === profileId && canRecommendDraft(run))
    .sort(
      (a, b) =>
        Number(b.retryEvidence !== undefined) - Number(a.retryEvidence !== undefined) ||
        (b.lastActionAt ?? b.startedAt) - (a.lastActionAt ?? a.startedAt),
    );
}

/** 邮局离开页面也会保存，优先使用三段最后一次上屏的时刻，避免空看刷新排序。 */
export function lastMailAction(mail: MailDraft | undefined) {
  if (!mail || mail.step === 'cover' || mail.step === 'delivered') return 0;
  const at = Math.max(0, ...Object.values(mail.inputs ?? {}).map((list) => list.at(-1)?.[0] ?? 0));
  if (at) return at;
  return Object.values(mail.parts).some((part) => part.chars || part.extra)
    ? mail.run.startedAt
    : 0;
}
