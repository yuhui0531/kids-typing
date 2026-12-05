// 灯塔只从家庭的有效练习计算建材。by AI.Coding
import { DAY, dayStart, parseYmd, weekStart, ymd } from '../../engine/time';
import { replayRain, type RainEvidence } from '../../engine/rain';
import { weekKey, weeklyTheme } from '../calendar';
import { ACTIVITY_MAX_MS, type Activity, type FamilyBadgeContext, type FamilyItem } from '../types';

const CHARS_PER_BRICK = 10;
const BRICKS_PER_DAY = 12;
const BRICKS_PER_MEMBER = 30;
type Records = ReturnType<FamilyBadgeContext['records']>;
type BuildRecord = Records[number] & {
  suspicious?: boolean;
  syncRejection?: string;
  rain?: RainEvidence;
  rainCorrectChars?: number;
};

/** 取 ISO 周的周一，并排除实际不存在的第 53 周。 */
export function mondayOf(key: string) {
  const match = /^(\d{4})-W(\d{2})$/.exec(key);
  if (!match) return null;
  const jan4 = parseYmd(match[1] + '-01-04');
  if (jan4 === null) return null;
  const monday = weekStart(jan4) + (Number(match[2]) - 1) * 7 * DAY;
  return weekKey(ymd(monday)) === key ? monday : null;
}

/** 只在收集数据时重放雨局，计时更新可以复用结果。 */
export function correctChars(row: BuildRecord) {
  if (row.kind !== 'game') return row.firstTryCorrect;
  if (row.rainCorrectChars !== undefined) return row.rainCorrectChars;
  return (
    (row.rain &&
      replayRain(row.refId.slice(5), row.rain, row.durationMs, row.rain.keys)?.correctChars) ??
    0
  );
}

export function canLightAt(bricks: number, goal: number, monday: number, now: number) {
  return bricks >= goal && now >= monday + 5 * DAY && now < monday + 14 * DAY;
}

/** 按当天正确字数换砖，每人每天单独封顶。 */
export function buildProgress(records: readonly BuildRecord[], monday: number, now: number) {
  const daily = new Map<string, Map<number, number>>();
  const prior = new Map<string, Map<number, number>>();
  for (const row of records) {
    if (
      row.startedAt < monday - 7 * DAY ||
      row.startedAt >= monday + 7 * DAY ||
      row.startedAt > now ||
      row.suspicious ||
      row.syncRejection ||
      !row.complete ||
      (row.kind === 'lesson' && row.refId.startsWith('0-'))
    )
      continue;
    const chars = correctChars(row);
    if (!chars || !Number.isSafeInteger(chars) || chars < 0) continue;
    const week = row.startedAt < monday ? prior : daily;
    const days = week.get(row.memberId) ?? new Map<number, number>();
    const day = dayStart(row.startedAt);
    days.set(day, (days.get(day) ?? 0) + chars);
    week.set(row.memberId, days);
  }
  const members = new Map(
    [...daily].map(([id, days]) => [
      id,
      [...days.values()].reduce(
        (sum, chars) => sum + Math.min(BRICKS_PER_DAY, Math.floor(chars / CHARS_PER_BRICK)),
        0,
      ),
    ]),
  );
  const bricks = [...members.values()].reduce((sum, count) => sum + count, 0);
  // 按上周实际砌过砖的成员固定本周目标，周日加入的家人仍能添砖。
  const builders = [...prior.values()].filter((days) =>
    [...days.values()].some((chars) => chars >= CHARS_PER_BRICK),
  );
  const goal = Math.max(builders.length, 1) * BRICKS_PER_MEMBER;
  const stage = Math.min(4, Math.floor((bricks / goal) * 4));
  return { bricks, goal, stage, members, canLight: canLightAt(bricks, goal, monday, now) };
}

/** 同一家同一周共用一个纪念编号。 */
export function memoryId(familyId: string, key: string) {
  return `wonder-${familyId}-${key}`;
}

/** 老纪念条目仍可共存，灯塔册只读正式的周奇观条目。 */
export function memoryWeek(item: FamilyItem): string | undefined {
  const json = item.json;
  if (
    item.type !== 'memory' ||
    !json ||
    typeof json !== 'object' ||
    Array.isArray(json) ||
    item.deleted
  )
    return;
  const { week, title } = json;
  if (
    typeof week === 'string' &&
    mondayOf(week) !== null &&
    item.id === memoryId(item.familyId, week) &&
    title === weeklyTheme(week)
  )
    return week;
}

export const activity: Activity = {
  id: 'lighthouse',
  version: 1,
  title: '全家合建灯塔',
  icon: '💡',
  desc: '把全家的练习变成灯塔砖。',
  category: 'family',
  unlock: (ctx) => ctx.cleared('3-6'),
  harborPriority: (ctx) => (ctx.cleared('3-6') ? 21 : 0),
  unlockHint: '通关 3-6 后开放',
  scoring: 'none',
  durationMs: ACTIVITY_MAX_MS,
  ranked: false,
  coins: { perRun: () => 0, dailyFullCap: 0 },
  familyItems: {
    memory: {
      access: 'member',
      maxItems: 80,
      validate(json, ctx) {
        if (!json || typeof json !== 'object' || Array.isArray(json)) return false;
        const { title, week } = json as Record<string, unknown>;
        if (week === undefined)
          return (
            !ctx.id.startsWith('wonder-') &&
            typeof title === 'string' &&
            !!title.trim() &&
            title.length <= 80
          );
        if (typeof week !== 'string' || title !== weeklyTheme(week) || ctx.previous) return false;
        const monday = mondayOf(week);
        return (
          monday !== null &&
          ctx.id === memoryId(ctx.familyId, week) &&
          ctx.now >= monday + 5 * DAY &&
          ctx.now < monday + 14 * DAY &&
          buildProgress(ctx.records(monday - 7 * DAY, monday + 7 * DAY), monday, ctx.now).canLight
        );
      },
    },
  },
  collections: {
    wonder: {
      label: (id) => weeklyTheme(id),
      accepts: (id) => mondayOf(id) !== null,
      // 可接受的周奇观由家庭条目规则先核验达标记录。
      verifyFamily: (id, ctx) => ctx.items('memory').some((item) => memoryWeek(item) === id),
    },
  },
};
