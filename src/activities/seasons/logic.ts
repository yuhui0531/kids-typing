// 海报和货架共用固定的 UTC+8 季节。by AI.Coding
import { monthDay, nextMonthStart, ymd } from '../../engine/time';
import { season, seasonEvent } from '../calendar';
import { ACTIVITY_MAX_MS, type Activity } from '../types';

const POSTERS = {
  spring: {
    sky: '#fce5ef',
    water: '#9bddca',
    ink: '#b33863',
    flag: '#ff9bbb',
    line: '小岛的第一朵花开啦。',
  },
  summer: {
    sky: '#fff0b9',
    water: '#a4e4f2',
    ink: '#276f89',
    flag: '#94e5ec',
    line: '把海风装进贝壳里。',
  },
  autumn: {
    sky: '#ffead2',
    water: '#acd8c9',
    ink: '#8b4c2f',
    flag: '#ffc776',
    line: '给回港的小船挂盏灯。',
  },
  winter: {
    sky: '#e7e5ff',
    water: '#b7d9f4',
    ink: '#54468b',
    flag: '#ffe082',
    line: '和小八一起收集冬夜的星光。',
  },
} as const;

export type SeasonId = keyof typeof POSTERS;

/** 用同一日历找下一个换季日期，展示最后一个可买日。 */
export function currentPoster(now: number) {
  const date = ymd(now);
  const id = season(date);
  const event = seasonEvent(date);
  let end = nextMonthStart(now);
  while (seasonEvent(ymd(end)).id === event.id) end = nextMonthStart(end);
  return { ...event, id, ...POSTERS[id], lastDay: monthDay(end - 1) } as const;
}

export const activity: Activity = {
  id: 'seasons',
  version: 1,
  title: '季节活动',
  icon: '🎐',
  desc: '看看码头的新海报和当季装扮。',
  category: 'family',
  unlock: (ctx) => ctx.cleared('3-6'),
  unlockHint: '通关 3-6 后开放',
  scoring: 'none',
  durationMs: ACTIVITY_MAX_MS,
  ranked: false,
  coins: { perRun: () => 0, dailyFullCap: 0 },
};
