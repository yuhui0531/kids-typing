// 勋章墙：根据课程进度、练习记录和游戏成绩算出该得的勋章。纯逻辑，拿到就永久保存在档案里。

import type { FamilyItem } from '../activities/types';
import { isCleared, type LessonProgress } from '../engine/progress';
import { isEffective, isIme } from '../engine/metrics';
import { DAY, dayStart, weekStart } from '../engine/time';
import { GAMES } from './games';
import { fingerCoverage, type Posture } from '../engine/posture';
import {
  evaluateIslandBadges,
  ISLAND_BADGES,
  mergeVariantExposureMaps,
  type VariantExposureHint,
} from './island-badges';
export { evaluateIslandBadges, ISLAND_BADGES, mergeVariantExposureMaps, type VariantExposureHint };
import { ISLES, LESSONS } from './lessons';

export interface BadgeSession {
  profileId?: string;
  memberId?: string;
  kind: 'lesson' | 'drill' | 'game' | 'activity';
  startedAt: number;
  durationMs: number;
  complete: boolean;
  maxCombo: number;
  wpm: number;
  refId: string;
  targetChars: number;
  posture?: Posture;
  perKey?: Readonly<Record<string, { n: number }>>;
  suspicious?: boolean;
  activityPassed?: boolean;
  activity?: {
    activityVer?: number;
    seed?: number;
    params?: unknown;
    payload?: unknown;
  };
  postcard?: unknown;
}

export interface BadgeInput {
  progress: Readonly<Record<string, LessonProgress | undefined>>;
  /** 全部练习记录（不只最近两周） */
  sessions: readonly BadgeSession[];
  games: Readonly<Record<string, { level: number; score: number }>>;
  /** 可选：成员 ID、家庭条目与变式曝光表（用于路书和影子迁移徽章判定） */
  memberId?: string;
  familyItems?: readonly FamilyItem[];
  variantExposure?: Readonly<Record<string, VariantExposureHint | undefined>>;
}

export type BadgeGroup = '学习' | '海岛' | '小岛' | '坚持' | '本领' | '游戏';

export interface Badge {
  id: string;
  group: BadgeGroup;
  icon: string;
  title: string;
  /** 怎么得：一句话 */
  how: string;
  /** 数到 goal 就得；没给 goal 就是 1 */
  goal?: number;
  value: (s: BadgeInput) => number;
}

/** 和进步页同一口径：有效练习（UTC+8 自然日） */
const practice = (s: BadgeInput) => s.sessions.filter(isEffective);
/** U0 引导课不算"一节课" */
const GUIDES = new Set(LESSONS.filter((l) => l.kind === 'guide').map((l) => l.id));
const doneLessons = (s: BadgeInput) =>
  s.sessions.filter((x) => x.kind === 'lesson' && x.complete && !GUIDES.has(x.refId));
const bestKeyboardWpm = (s: BadgeInput) =>
  doneLessons(s).reduce((best, r) => (isIme(r) ? best : Math.max(best, Math.floor(r.wpm))), 0);
const totalStars = (s: BadgeInput) =>
  LESSONS.filter((l) => l.kind !== 'guide').reduce((n, l) => n + (s.progress[l.id]?.stars ?? 0), 0);

/** 最长连续练习天数 */
export function longestStreak(s: BadgeInput): number {
  const days = [...new Set(practice(s).map((x) => dayStart(x.startedAt)))].sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  for (let i = 0; i < days.length; i++) {
    run = i && days[i]! - days[i - 1]! === DAY ? run + 1 : 1;
    best = Math.max(best, run);
  }
  return best;
}

/** 练得最多的一周练了几天（周一到周日） */
export function bestWeekDays(s: BadgeInput): number {
  const weeks = new Map<number, Set<number>>();
  for (const x of practice(s)) {
    const k = weekStart(x.startedAt);
    weeks.set(k, (weeks.get(k) ?? new Set()).add(dayStart(x.startedAt)));
  }
  return Math.max(0, ...[...weeks.values()].map((w) => w.size));
}

const minutes = (s: BadgeInput) => practice(s).reduce((m, x) => m + x.durationMs, 0) / 60000;
const has = (b: boolean) => (b ? 1 : 0);

const islandBadgeCache = new WeakMap<BadgeInput, ReadonlySet<string>>();
function islandEarned(s: BadgeInput): ReadonlySet<string> {
  const cached = islandBadgeCache.get(s);
  if (cached) return cached;
  const memberId =
    s.memberId ??
    s.sessions.find((x) => x.profileId !== undefined)?.profileId ??
    s.sessions.find((x) => x.memberId !== undefined)?.memberId ??
    '';
  const result = new Set(
    evaluateIslandBadges({
      memberId,
      sessions: s.sessions,
      familyItems: s.familyItems ?? [],
      variantExposure: s.variantExposure,
    }),
  );
  islandBadgeCache.set(s, result);
  return result;
}

/** 只在有结论的完整练习中累计连胜，手指覆盖由逐键计数计算。 */
function fingeringStreak({ sessions }: BadgeInput): number {
  let streak = 0;
  let best = 0;
  const observed = sessions.filter((r) => r.complete && r.posture && r.posture.flag !== 'unknown');
  for (const run of observed.sort((a, b) => a.startedAt - b.startedAt)) {
    const keys = Object.entries(run.perKey ?? {}).filter(([, stat]) => stat.n > 0);
    streak =
      run.posture?.flag === 'ok' && fingerCoverage(keys.map(([key]) => key)) >= 4 ? streak + 1 : 0;
    best = Math.max(best, streak);
  }
  return best;
}

export const ISLE_ICONS = ['🌱', '🏠', '⛰️', '🌊', '🔠', '🔢', '❓', '📖', '🀄', '🔤', '🏮'];

export const BADGES: readonly Badge[] = [
  {
    id: 'first-lesson',
    group: '学习',
    icon: '🐣',
    title: '第一课',
    how: '完成第一节课',
    value: (s) => has(doneLessons(s).length > 0 || totalStars(s) > 0),
  },
  {
    id: 'first-3star',
    group: '学习',
    icon: '⭐',
    title: '三颗星',
    how: '第一次拿到三颗星',
    value: (s) =>
      has(LESSONS.some((l) => !GUIDES.has(l.id) && (s.progress[l.id]?.stars ?? 0) >= 3)),
  },
  {
    id: 'stars-30',
    group: '学习',
    icon: '🌟',
    title: '星星收集家',
    how: '一共拿到 30 颗星',
    goal: 30,
    value: totalStars,
  },
  {
    id: 'stars-100',
    group: '学习',
    icon: '✨',
    title: '满天星',
    how: '一共拿到 100 颗星',
    goal: 100,
    value: totalStars,
  },
  {
    id: 'quiz-3star',
    group: '学习',
    icon: '🎓',
    title: '小考三星',
    how: '任意一次单元小考拿三颗星',
    value: (s) =>
      has(LESSONS.some((l) => l.kind === 'quiz' && (s.progress[l.id]?.stars ?? 0) >= 3)),
  },
  {
    id: 'comeback',
    group: '学习',
    icon: '💪',
    title: '不放弃',
    how: '完成一次加练',
    value: (s) => has(s.sessions.some((x) => x.kind === 'drill' && x.complete)),
  },
  ...ISLES.map((isle, unit): Badge => ({
    id: `isle-${unit}`,
    group: '小岛',
    icon: ISLE_ICONS[unit] ?? '🏝️',
    title: `${isle.name}通关`,
    how: `打通${isle.name}的全部课（小考除外）`,
    value: (s) =>
      has(
        LESSONS.filter((l) => l.unit === unit && l.kind !== 'quiz').every((l) =>
          isCleared(s.progress[l.id]),
        ),
      ),
  })),
  {
    id: 'streak-3',
    group: '坚持',
    icon: '🔥',
    title: '连续 3 天',
    how: '连续 3 天都练习',
    goal: 3,
    value: longestStreak,
  },
  {
    id: 'streak-7',
    group: '坚持',
    icon: '🌈',
    title: '连续 7 天',
    how: '连续 7 天都练习',
    goal: 7,
    value: longestStreak,
  },
  {
    id: 'week-5',
    group: '坚持',
    icon: '📅',
    title: '勤快的一周',
    how: '同一周里练 5 天',
    goal: 5,
    value: bestWeekDays,
  },
  {
    id: 'time-60',
    group: '坚持',
    icon: '⏰',
    title: '练满 1 小时',
    how: '上课和加练一共满 60 分钟',
    goal: 60,
    value: minutes,
  },
  {
    id: 'time-300',
    group: '坚持',
    icon: '🏆',
    title: '练满 5 小时',
    how: '上课和加练一共满 300 分钟',
    goal: 300,
    value: minutes,
  },
  {
    id: 'combo-50',
    group: '本领',
    icon: '🎯',
    title: '连对 50',
    how: '一节课里连续按对 50 个',
    goal: 50,
    value: (s) => doneLessons(s).reduce((best, x) => Math.max(best, x.maxCombo), 0),
  },
  {
    id: 'combo-100',
    group: '本领',
    icon: '🏹',
    title: '连对 100',
    how: '一节课里连续按对 100 个',
    goal: 100,
    value: (s) => doneLessons(s).reduce((best, x) => Math.max(best, x.maxCombo), 0),
  },
  {
    id: 'wpm-20',
    group: '本领',
    icon: '🚀',
    title: '小火箭',
    how: '一节课速度到每分钟 20 个单词',
    goal: 20,
    value: bestKeyboardWpm,
  },
  {
    id: 'wpm-30',
    group: '本领',
    icon: '⚡',
    title: '闪电手',
    how: '一节课速度到每分钟 30 个单词',
    goal: 30,
    value: bestKeyboardWpm,
  },
  {
    id: 'ten-finger-knight',
    group: '本领',
    icon: '🛡️',
    title: '十指小骑士',
    how: '连续 3 局指法稳稳的，每局练到至少 4 根手指的键',
    goal: 3,
    value: fingeringStreak,
  },
  {
    id: 'game-gold',
    group: '游戏',
    icon: '🥇',
    title: '金牌玩家',
    how: '任意一个游戏玩到第 10 关',
    value: (s) => has(Object.values(s.games).some((g) => g.level >= 10)),
  },
  {
    id: 'game-all',
    group: '游戏',
    icon: '🎮',
    title: '游戏全能',
    how: `${GAMES.length} 种游戏都玩出成绩`,
    goal: GAMES.length,
    value: (s) => GAMES.filter((g) => s.games[g.id]).length,
  },
  ...ISLAND_BADGES.map((b): Badge => ({
    id: b.id,
    group: b.group,
    icon: b.icon,
    title: b.title,
    how: b.how,
    value: (s) => has(islandEarned(s).has(b.id)),
  })),
];

export const BADGE_GROUPS: readonly BadgeGroup[] = ['学习', '海岛', '小岛', '坚持', '本领', '游戏'];

/** 默认返回全部达标勋章。结算只查尚未获得的勋章，避免重复扫描历史。 */
export function earnedBadges(s: BadgeInput, owned?: Readonly<Record<string, number>>): Badge[] {
  return BADGES.filter((b) => owned?.[b.id] === undefined && b.value(s) >= (b.goal ?? 1));
}
