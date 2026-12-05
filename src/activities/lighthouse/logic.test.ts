// 周建材、个人上限和纪念册凭证。by AI.Coding
import { describe, expect, it } from 'vitest';
import { DAY } from '../../engine/time';
import { RainRun, type RainKey } from '../../engine/rain';
import { GAMES } from '../../content/games';
import { weeklyTheme } from '../calendar';
import { ACTIVITIES } from '../index';
import { activity, buildProgress, memoryId, memoryWeek, mondayOf } from './logic';

const week = '2026-W50';
const monday = mondayOf(week)!;
const saturday = monday + 5 * DAY;

const practice = (memberId: string, day: number, chars: number) => ({
  memberId,
  startedAt: monday + day * DAY + 1,
  durationMs: 60_000,
  kind: 'lesson' as const,
  refId: '3-6',
  complete: true,
  firstTryCorrect: chars,
  targetChars: chars,
});
const solo = [practice('a', 0, 400), practice('a', 1, 120), practice('a', 2, 67)];

describe('全家合建灯塔', () => {
  it('只向通关的成员开放，并准确解析 ISO 周', () => {
    expect(ACTIVITIES.get('lighthouse')).toBe(activity);
    expect(activity.unlock({ cleared: (id) => id === '3-6', learnedKeys: [] })).toBe(true);
    expect(activity.unlock({ cleared: () => false, learnedKeys: [] })).toBe(false);
    expect(monday).toBe(Date.UTC(2026, 11, 6, 16));
    expect(mondayOf('2020-W53')).toBe(Date.UTC(2020, 11, 27, 16));
    expect(mondayOf('2021-W53')).toBeNull();
  });

  it('日内先加总再换砖，新成员不会抬高已经达标的周目标', () => {
    expect(buildProgress(solo, monday, saturday - 1)).toMatchObject({
      bricks: 30,
      goal: 30,
      stage: 4,
      canLight: false,
    });
    expect(buildProgress(solo, monday, saturday).canLight).toBe(true);
    expect(
      buildProgress([...solo, practice('b', 0, 9), practice('b', 0, 7)], monday, saturday),
    ).toMatchObject({
      bricks: 31,
      goal: 30,
      stage: 4,
      canLight: true,
    });
  });

  it('上周至少在同一天攒够一块砖才计入本周目标', () => {
    const prior = [practice('a', -1, 10), practice('b', -2, 5), practice('b', -1, 5)];
    expect(buildProgress([...solo, ...prior], monday, saturday).goal).toBe(30);
    expect(buildProgress([...solo, ...prior, practice('b', -1, 5)], monday, saturday).goal).toBe(
      60,
    );
  });

  it('只取完整练习，排除引导、拒绝、可疑和跨周记录', () => {
    const rows = [
      { ...practice('a', 0, 20), kind: 'game' as const, refId: 'rain:letters' },
      { ...practice('a', 0, 20), complete: false },
      { ...practice('a', 1, 100), complete: false, durationMs: 10_000 },
      { ...practice('a', 0, 100), refId: '0-1' },
      { ...practice('b', 1, 100), suspicious: true },
      { ...practice('b', 2, 100), syncRejection: 'bad record' },
      practice('b', -1, 100),
      practice('b', 7, 100),
      practice('b', 5, 100),
    ];
    expect(buildProgress(rows, monday, saturday)).toMatchObject({ bricks: 0, goal: 30 });
  });

  it('纪念册只有达标的相应周能写入正式条目', () => {
    const familyId = 'family';
    const json = { week, title: weeklyTheme(week) };
    const ctx = {
      id: memoryId(familyId, week),
      familyId,
      memberId: 'a',
      pin: false,
      now: saturday,
      records: () => solo,
      previous: undefined,
      familyItem: () => undefined,
      hasMember: () => true,
    };
    const rule = activity.familyItems!.memory!;
    expect(rule.validate(json, ctx)).toBe(true);
    expect(rule.validate(json, { ...ctx, now: saturday - 1 })).toBe(false);
    expect(rule.validate(json, { ...ctx, now: monday + 14 * DAY - 1 })).toBe(true);
    expect(rule.validate(json, { ...ctx, now: monday + 14 * DAY })).toBe(false);
    expect(rule.validate(json, { ...ctx, records: () => solo.slice(0, 2) })).toBe(false);
    expect(rule.validate({ title: json.title }, ctx)).toBe(false);
    const item = {
      id: ctx.id,
      familyId,
      memberId: 'a',
      type: 'memory',
      json,
      ver: 1,
      createdAt: saturday,
      updatedAt: saturday,
      deleted: false,
    };
    expect(memoryWeek(item)).toBe(week);
    expect(memoryWeek({ ...item, deleted: true })).toBeUndefined();
  });

  it('雨类连击分不会算成额外的打字建材', () => {
    const mode = GAMES.find((game) => game.id === 'letters')!;
    const keys = ['f', 'j'];
    const run = new RainRun(mode, keys, 42);
    const events: RainKey[] = [];
    while (run.cleared < 15) {
      run.advance(run.elapsed + 20);
      const drop = run.drops[0];
      if (!drop) continue;
      const key = drop.item.answer;
      events.push([run.elapsed, key]);
      run.press(key);
    }
    expect(run.score).toBe(20);
    const record = {
      ...practice('a', 0, run.score),
      kind: 'game' as const,
      refId: 'rain:letters',
      durationMs: run.elapsed,
      rain: { v: 1 as const, seed: 42, keys, events },
    };
    expect(buildProgress([record], monday, saturday).bricks).toBe(1);
  });
});
