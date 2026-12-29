import { describe, expect, it } from 'vitest';
import {
  BADGES,
  BADGE_GROUPS,
  bestWeekDays,
  earnedBadges,
  longestStreak,
  type BadgeInput,
} from './badges';
import { ISLAND_BADGE_IDS } from './island-badges';
import type { LessonProgress } from '../engine/progress';

const DAY = 86400000;
const mon = Date.UTC(2026, 10, 2, 10); // 2026-11-02 周一傍晚（UTC+8）
const lesson = (startedAt: number, extra: Partial<BadgeInput['sessions'][number]> = {}) => ({
  kind: 'lesson' as const,
  startedAt,
  durationMs: 5 * 60000,
  complete: true,
  maxCombo: 10,
  wpm: 8,
  refId: '1-1',
  targetChars: 100,
  ...extra,
});
const passed = (stars: number): LessonProgress => ({
  stars,
  bestAccuracy: 1,
  bestWpm: 10,
  attempts: 1,
  failStreak: 0,
  provisional: false,
  firstPassedAt: 1,
});
const empty: BadgeInput = { progress: {}, sessions: [], games: {} };
const ids = (s: BadgeInput) => earnedBadges(s).map((b) => b.id);

describe('badges', () => {
  it('结算跳过已获勋章，新奖励与全部结果逐项过滤一致', () => {
    const input = {
      ...empty,
      sessions: Array.from({ length: 90 }, (_, i) =>
        lesson(mon + i * DAY, { maxCombo: 110, wpm: 32 }),
      ),
    };
    const owned = { 'first-lesson': 0, 'streak-3': 1, 'wpm-20': 1, 'time-60': 1 };
    expect(earnedBadges(input, owned)).toEqual(
      earnedBadges(input).filter((b) => !Object.hasOwn(owned, b.id)),
    );
    expect(ids(input)).toContain('combo-100');
  });

  it('勋章 id 不重复', () => {
    expect(new Set(BADGES.map((b) => b.id)).size).toBe(BADGES.length);
  });

  it('什么都没练：一个都没有', () => {
    expect(ids(empty)).toEqual([]);
  });

  it('连续天数：中间断一天就重新数', () => {
    const s = { ...empty, sessions: [0, 1, 2, 4, 5].map((d) => lesson(mon + d * DAY)) };
    expect(longestStreak(s)).toBe(3);
    expect(ids(s)).toContain('streak-3');
    expect(ids(s)).not.toContain('streak-7');
  });

  it('同一周练 5 天；游戏不算练习', () => {
    const s = {
      ...empty,
      sessions: [
        ...[0, 1, 2, 3].map((d) => lesson(mon + d * DAY)),
        { ...lesson(mon + 4 * DAY), kind: 'game' as const },
      ],
    };
    expect(bestWeekDays(s)).toBe(4);
    s.sessions.push(lesson(mon + 6 * DAY));
    expect(bestWeekDays(s)).toBe(5);
  });

  it('只走完 U0 引导课：只有入门岛，不算第一课和满分', () => {
    const s: BadgeInput = {
      ...empty,
      progress: { '0-1': passed(3), '0-2': passed(3), '0-3': passed(3) },
      sessions: [lesson(mon, { refId: '0-1' })],
    };
    expect(ids(s)).toEqual(['isle-0']);
  });

  it('星星、小岛、连对、速度、游戏', () => {
    const s: BadgeInput = {
      progress: { '0-1': passed(0), '0-2': passed(0), '0-3': passed(0), '1-1': passed(3) },
      sessions: [lesson(mon, { maxCombo: 55, wpm: 21.5 })],
      games: { letters: { level: 10, score: 95 } },
    };
    const got = ids(s);
    expect(got).toEqual(
      expect.arrayContaining([
        'first-lesson',
        'first-3star',
        'isle-0',
        'combo-50',
        'wpm-20',
        'game-gold',
      ]),
    );
    expect(got).not.toContain('isle-1');
    expect(got).not.toContain('stars-30');
    expect(got).not.toContain('game-all');
  });

  it('中文课与中文加练不能获得英文速度勋章', () => {
    const s = {
      ...empty,
      sessions: [
        lesson(mon, { refId: '10-1', wpm: 100 }),
        lesson(mon, { kind: 'drill', refId: 'ime:10-1', wpm: 100 }),
      ],
    };
    expect(ids(s)).not.toContain('wpm-20');
    expect(ids(s)).not.toContain('wpm-30');
  });

  it('包含全部 8 枚海岛徽章并通过纯证据评估', () => {
    expect(BADGE_GROUPS).toContain('海岛');
    for (const id of ISLAND_BADGE_IDS) {
      expect(BADGES.some((b) => b.id === id)).toBe(true);
    }

    const withActivities: BadgeInput = {
      progress: {},
      games: {},
      memberId: 'child-1',
      sessions: [
        lesson(mon, {
          profileId: 'child-1',
          kind: 'activity',
          refId: 'shells',
          activityPassed: true,
        }),
        lesson(mon + DAY, { profileId: 'child-1', kind: 'activity', refId: 'dive' }),
        lesson(mon + 2 * DAY, { profileId: 'child-1', kind: 'activity', refId: 'cards' }),
      ],
      familyItems: [
        {
          id: 'rb-author-1',
          familyId: 'fam-1',
          memberId: 'child-1',
          type: 'routebook',
          json: {
            kind: 'routebook',
            mode: 'author',
            title: '到海港',
            lines: ['forward 2'],
            outcome: { reachedGoal: true, reachedStep: 1, totalLines: 1 },
          },
          ver: 1,
          createdAt: mon,
          updatedAt: mon,
          deleted: false,
        },
      ],
    };
    const got = ids(withActivities);
    expect(got).toContain('island-shell-postman');
    expect(got).toContain('island-explorer');
    expect(got).toContain('island-route-author');
    expect(got).not.toContain('island-route-fixer');
  });
});
