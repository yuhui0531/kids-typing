// 活动多参数暂存槽：按参数与 runId 保留多个待续局，避免连续换邀请时静默覆盖旧存档。
import type { ActivityRun } from '../activities/types';
import { paramsEqual } from './restart';

export type ActivityStashValue = ActivityRun | ActivityRun[];
export type ActivityStashMap = Record<string, ActivityStashValue>;

const MAX_STASHED_PER_ACTIVITY = 10;

/** 归一化读取某个活动下的所有暂存草稿，兼容旧版单条对象格式。 */
export function readStashedList(
  stashMap: Readonly<ActivityStashMap> | undefined,
  activityId: string,
): ActivityRun[] {
  const raw = stashMap?.[activityId];
  if (!raw) return [];
  const list = Array.isArray(raw) ? raw : [raw];
  return list.filter(
    (item): item is ActivityRun =>
      !!item && typeof item === 'object' && typeof item.runId === 'string',
  );
}

/** 普通稿按参数去重并限量，已交付的成绩要按局保留，直到重试成功。 */
export function upsertStashedDraft(
  stashMap: Readonly<ActivityStashMap> | undefined,
  activityId: string,
  run: ActivityRun,
): ActivityStashMap {
  const prev = readStashedList(stashMap, activityId);
  const waiting = prev.find((item) => item.runId === run.runId && item.retryEvidence !== undefined);
  if (waiting) return { ...stashMap, [activityId]: prev };
  const filtered = prev.filter(
    (item) =>
      item.runId !== run.runId &&
      (item.retryEvidence !== undefined ||
        run.retryEvidence !== undefined ||
        item.activityVer !== run.activityVer ||
        !paramsEqual(item.params, run.params)),
  );
  let ordinary = 0;
  const nextList = [run, ...filtered].filter(
    (item) => item.retryEvidence !== undefined || ++ordinary <= MAX_STASHED_PER_ACTIVITY,
  );
  return { ...(stashMap ?? {}), [activityId]: nextList };
}

/** 按 runId 从暂存槽移除指定草稿，若该活动已无暂存则返回清理后的映射。 */
export function removeStashedDraft(
  stashMap: Readonly<ActivityStashMap> | undefined,
  activityId: string,
  runId: string,
): ActivityStashMap | undefined {
  const nextList = readStashedList(stashMap, activityId).filter((item) => item.runId !== runId);
  const nextMap: ActivityStashMap = { ...(stashMap ?? {}) };
  if (nextList.length) nextMap[activityId] = nextList;
  else delete nextMap[activityId];
  return Object.keys(nextMap).length ? nextMap : undefined;
}
