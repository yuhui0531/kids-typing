// 共享活动登记表与证据分发。by AI.Coding
import { LESSONS } from '../content/lessons';
import { isCleared, isClearedAt, type LessonProgress } from '../engine/progress';
import { boundedJson, limitedJson } from '../engine/bounded-json';
import { ACTIVITY_MAX_BYTES, ACTIVITY_MAX_MS } from './types';
import type {
  Activity,
  ActivityContext,
  ActivityEvidence,
  ActivityResult,
  FamilyItem,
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
    !activity.unlock(ctx) ||
    !Number.isFinite(elapsedMs) ||
    elapsedMs < 0 ||
    elapsedMs > Math.min(ACTIVITY_MAX_MS, activity.durationMs ?? ACTIVITY_MAX_MS) ||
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
    ? { result, evidence }
    : null;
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
  familyItem: (id: string) => FamilyItem | undefined = () => undefined,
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
  };
}

const text = (value: unknown, max: number) =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const data = (json: unknown): Record<string, unknown> =>
  json && typeof json === 'object' && !Array.isArray(json) ? (json as Record<string, unknown>) : {};

/** 基础格式供同步使用；具体玩法可在自己的逻辑模块登记业务验证。 */
export const FAMILY_ITEM_RULES = new Map<string, FamilyItemRule>(
  Object.entries({
    pack: {
      access: 'parent',
      maxItems: 24,
      validate: (json) =>
        text(data(json).title, 80) &&
        Array.isArray(data(json).cards) &&
        (data(json).cards as unknown[]).length > 0,
    },
    creation: { access: 'member', maxItems: 120, validate: (json) => text(data(json).text, 1000) },
    note: {
      access: 'member',
      maxItems: 120,
      validate: (json, ctx) => {
        const { replyTo, text: message } = data(json);
        return (
          text(message, 500) &&
          (ctx.pin || (typeof replyTo === 'string' && ctx.familyItem(replyTo)?.type === 'note'))
        );
      },
    },
    relay: {
      access: 'member',
      maxItems: 160,
      validate: (json) => text(data(json).text, 120) && text(data(json).thread, 80),
    },
    memory: { access: 'member', maxItems: 80, validate: (json) => text(data(json).title, 80) },
  } satisfies Record<string, FamilyItemRule>),
);
for (const activity of activities) {
  for (const [type, rule] of Object.entries(activity.familyItems ?? {}))
    FAMILY_ITEM_RULES.set(type, rule);
}

export const COLLECTIONS = new Map(
  activities.flatMap((activity) =>
    Object.entries(activity.collections ?? {}).map(
      ([namespace, rule]) => [namespace, { activity, rule }] as const,
    ),
  ),
);
/** 自动收藏由已重放的成绩产生，合并时仍按同一个命名空间校验。 */
export function activityBadges(activity: Activity, data: ActivityEvidence, result: ActivityResult) {
  return Object.entries(activity.collections ?? {}).flatMap(([namespace, rule]) =>
    (rule.earn?.(data, result) ?? [])
      .filter((id) => /^[a-zA-Z0-9_-]{1,80}$/.test(id) && (rule.accepts?.(id) ?? true))
      .map((id) => `${namespace}:${id}`),
  );
}
