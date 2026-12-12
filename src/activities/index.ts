// 共享活动登记表与证据分发。by AI.Coding
import { LESSONS } from '../content/lessons';
import { isCleared, isClearedAt, type LessonProgress } from '../engine/progress';
import { boundedJson, limitedJson } from '../engine/bounded-json';
import { TEMPOS } from './beat/content';
import { ACTIVITY_MAX_BYTES, activityLimit } from './types';
import type {
  Activity,
  ActivityContext,
  ActivityEvidence,
  ActivityResult,
  FamilyItemRule,
  Json,
} from './types';

// 显式允许列表同时由客户端、Vitest 和服务端 Vite 构建使用。
const registered = import.meta.glob<Activity>(
  [
    './shells/logic.ts',
    './lighthouse/logic.ts',
    './seasons/logic.ts',
    './notes/logic.ts',
    './relay/logic.ts',
    './dive/logic.ts',
    './beat/logic.ts',
    './maze/logic.ts',
    './maze-draw/logic.ts',
    './paper/logic.ts',
    './story/logic.ts',
    './cards/logic.ts',
    './repair/logic.ts',
    './grocery/logic.ts',
    './shadow-lab/logic.ts',
    './proofread/logic.ts',
    './route-book/logic.ts',
    './islands/logic.ts',
    // 新玩法在这份名单增加自己的逻辑入口。
  ],
  { eager: true, import: 'activity' },
);
const activities = Object.values(registered);
export const ACTIVITIES = new Map(activities.map((activity) => [activity.id, activity]));

/** 已被服务端归档的结算和玩法证据共用同一个版本入口。 */
export function checkActivityEvidence(
  activity: Activity,
  data: ActivityEvidence,
  elapsedMs: number,
  ctx: ActivityContext,
) {
  if (
    !(data.activityVer < activity.version && activity.legacyUnlock
      ? activity.legacyUnlock(ctx)
      : activity.unlock(ctx)) ||
    !Number.isFinite(elapsedMs) ||
    elapsedMs < 0 ||
    elapsedMs > activityLimit(activity, data.activityVer) ||
    !Number.isSafeInteger(data.activityVer) ||
    !Number.isInteger(data.seed) ||
    data.seed < 0 ||
    data.seed > 0xffffffff ||
    data.params === undefined ||
    data.payload === undefined
  )
    return null;
  const evidence = normalizeActivityEvidence(activity, data);
  if (!evidence) return null;
  const { activityVer, seed, params, payload } = evidence;
  let result: ActivityResult | null | undefined;
  if (activity.scoring === 'creative') {
    const validate =
      activityVer === activity.version
        ? activity.validateCreation
        : activity.creativeVersions?.[activityVer];
    result = validate?.(payload, ctx);
  } else if (activity.scoring === 'replay') {
    const logic = replayVersion(activity, activityVer);
    const task = logic?.build(seed, params, ctx);
    if (task != null) result = logic!.verify(task, payload, elapsedMs);
  }
  return result &&
    Number.isInteger(result.chars) &&
    result.chars >= 0 &&
    result.chars <= 5000 &&
    Number.isInteger(result.score) &&
    result.score >= 0 &&
    result.score <= 1_000_000 &&
    typeof result.passed === 'boolean'
    ? { result, evidence, suspicious: suspiciousActivity(activity.id, evidence, result) }
    : null;
}

/** 用提交动作的时间检查速度，局末等待不会稀释异常。 */
export function suspiciousActivity(id: string, evidence: ActivityEvidence, result: ActivityResult) {
  if (result.chars === 0) return false;
  const payload = dataObject(evidence.payload);
  if (id === 'beat') {
    const period = TEMPOS.find((tempo) => tempo.id === payload?.tempo)?.period;
    const hits = payload?.hits;
    const last = Array.isArray(hits) ? hits.at(-1) : null;
    if (
      !period ||
      typeof payload?.start !== 'number' ||
      !Array.isArray(last) ||
      typeof last[0] !== 'number'
    )
      return false;
    return (
      result.chars >
      Math.min(
        Math.floor((last[0] - payload.start + 300) / period),
        Math.floor((75_000 - payload.start) / period),
      )
    );
  }
  const events = id === 'story' ? payload?.steps : evidence.payload;
  const longVoyage =
    id === 'islands' && evidence.activityVer === 2 && !dataObject(evidence.params)?.review;
  if ((!longVoyage && !['cards', 'story', 'dive', 'maze'].includes(id)) || !Array.isArray(events))
    return false;
  const last = events.at(-1);
  if (!Array.isArray(last) || typeof last[0] !== 'number') return false;
  const maxCpm = id === 'maze' ? 1200 : 900;
  if (last[0] < Math.max(id === 'maze' || longVoyage ? 0 : 250, (result.chars * 60_000) / maxCpm))
    return true;
  if (id === 'dive' || longVoyage) {
    // 多次瞬发连打仍可检测，局末插入一笔慢事件不会冲淡速度。
    return events.some((entry, i) => {
      const before = events[i - 24];
      return (
        Array.isArray(entry) &&
        typeof entry[0] === 'number' &&
        Array.isArray(before) &&
        typeof before[0] === 'number' &&
        entry[0] - before[0] < 1200
      );
    });
  }
  if (id === 'maze') return false;
  let previous = 0;
  return events.some((entry) => {
    if (!Array.isArray(entry) || typeof entry[0] !== 'number') return false;
    const gap = entry[0] - previous;
    previous = entry[0];
    const answer = entry[id === 'story' ? 1 : 2];
    // 给 IME 分段提交留余量，单个判断键走上面的整局速率限制。
    return typeof answer === 'string' && [...answer].length >= 4 && gap < [...answer].length * 30;
  });
}

function dataObject(value: Json) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : undefined;
}

/** 界面只需要重放结果，服务端同时使用规范化后的证据。 */
export function replayActivity(
  activity: Activity,
  data: ActivityEvidence,
  elapsedMs: number,
  ctx: ActivityContext,
): ActivityResult | null {
  return checkActivityEvidence(activity, data, elapsedMs, ctx)?.result ?? null;
}

/** 对象证据只保留登记字段，元组和标量继续由各玩法严格重放。 */
function normalizeActivityEvidence(activity: Activity, data: ActivityEvidence) {
  const { activityVer, seed, params, payload } = data;
  if (!boundedJson(params) || !boundedJson(payload)) return null;
  const fields = activity.evidenceFields?.[activityVer];
  const pick = (value: Json, keys: readonly string[] | undefined) => {
    if (value === null || Array.isArray(value) || typeof value !== 'object') return value;
    if (!keys) return;
    return Object.fromEntries(
      keys.filter((key) => Object.hasOwn(value, key)).map((key) => [key, value[key]!]),
    );
  };
  const cleanParams =
    activity.scoring === 'creative' && !activity.params ? null : pick(params, fields?.params);
  const cleanPayload = pick(payload, fields?.payload);
  if (cleanParams === undefined || cleanPayload === undefined) return null;
  const evidence = { activityVer, seed, params: cleanParams, payload: cleanPayload };
  return limitedJson(evidence, ACTIVITY_MAX_BYTES) ? evidence : null;
}

/** v1 活动升级后可在同一目录继续登记旧重放器。 */
export function replayVersion(activity: Activity, version: number) {
  return version === activity.version ? activity.replay : activity.versions?.[version];
}

/** 只从已通关进度推导键位，客户端和服务端口径一致。 */
export function activityContext(
  progress: Readonly<Record<string, LessonProgress>>,
  familyItem: ActivityContext['familyItem'] = () => undefined,
  identity?: ActivityContext['identity'],
  startedAt = Infinity,
): ActivityContext {
  const cleared = (id: string) => {
    const passedAt = progress[id]?.firstPassedAt;
    return passedAt !== undefined && passedAt <= startedAt;
  };
  return {
    cleared,
    learnedKeys:
      LESSONS.findLast((l) =>
        startedAt === Infinity ? isCleared(progress[l.id]) : isClearedAt(progress[l.id], startedAt),
      )?.learned ?? [],
    familyItem,
    identity,
    startedAt: Number.isFinite(startedAt) ? startedAt : undefined,
  };
}

/** 在启动时拒绝重复的家庭条目类型和收藏命名空间。 */
export function uniqueRegistry<T>(entries: Iterable<readonly [string, T]>, name: string) {
  const result = new Map<string, T>();
  for (const [key, value] of entries) {
    if (result.has(key)) throw new Error(`Duplicate ${name}: ${key}`);
    result.set(key, value);
  }
  return result;
}

export const FAMILY_ITEM_RULES = uniqueRegistry<FamilyItemRule>(
  activities.flatMap((activity) => Object.entries(activity.familyItems ?? {})),
  'family item type',
);

export const COLLECTIONS = uniqueRegistry(
  activities.flatMap((activity) =>
    Object.entries(activity.collections ?? {}).map(
      ([namespace, rule]) => [namespace, { activity, rule }] as const,
    ),
  ),
  'collection namespace',
);
/** 自动收藏由已重放的成绩产生，合并时仍按同一个命名空间校验。 */
export function activityBadges(activity: Activity, data: ActivityEvidence, result: ActivityResult) {
  return Object.entries(activity.collections ?? {}).flatMap(([namespace, rule]) =>
    (rule.earn?.(data, result) ?? [])
      .filter((id) => /^[a-zA-Z0-9_-]{1,80}$/.test(id) && (rule.accepts?.(id) ?? true))
      .map((id) => `${namespace}:${id}`),
  );
}
