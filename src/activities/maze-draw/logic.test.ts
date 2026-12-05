// 自由画图的预览、创作凭证和分日奖励。by AI.Coding
import { expect, it } from 'vitest';
import { coinsFor } from '../../engine/combo';
import { FAMILY_ITEM_RULES } from '../index';
import { activity, decodePattern, drawPattern, PATTERN_TYPE } from './logic';

const ctx = { cleared: () => true, learnedKeys: [], familyItem: () => undefined };

it('画笔可以重复画出方形，留白和跳格在预览中保留', () => {
  expect(drawPattern('paint repeat 4 { go 2 turn right }')).toMatchObject({
    points: [40, 41, 42, 51, 60, 59, 58, 49],
  });
  expect(drawPattern('paint jump paint go 1')).toMatchObject({ points: [40, 42] });
  expect(drawPattern('paint go 9')).toHaveProperty('error');
  expect(decodePattern({ code: 'go 2' })).toBeNull();
  expect(decodePattern({ code: 'paint', points: [1] })).toBeNull();
});

it('作品经同一注册校验，创作每日第一幅固定发币且不进榜', () => {
  const payload = { code: 'paint go 3' };
  expect(activity.validateCreation?.(payload, ctx)).toBeNull();
  const saved = {
    id: 'art',
    familyId: 'f',
    memberId: 'm',
    type: PATTERN_TYPE,
    json: payload,
    ver: 1,
    createdAt: 0,
    updatedAt: 0,
    deleted: false,
  };
  expect(
    activity.validateCreation?.(payload, {
      ...ctx,
      identity: { memberId: 'm', runId: 'art' },
      familyItem: (id) => (id === saved.id ? saved : undefined),
    }),
  ).toEqual({ score: 0, chars: 8, passed: true });
  expect(activity.creativeVersions?.[1]?.({ code: 'paint go 2' }, ctx)).toEqual({
    score: 0,
    chars: 8,
    passed: true,
  });
  expect(activity.ranked).toBe(false);
  const rule = FAMILY_ITEM_RULES.get(PATTERN_TYPE)!;
  const context = {
    id: 'item-1',
    familyId: 'f',
    pin: false,
    memberId: 'm',
    previous: undefined,
    familyItem: () => undefined,
    hasMember: () => true,
    now: Date.UTC(2026, 11, 6),
    records: () => [],
  };
  expect(rule.validate(payload, context)).toBe(true);
  expect(rule.validate({ code: 'paint '.repeat(180) }, context)).toBe(false);
  const record = {
    profileId: 'm',
    kind: 'activity' as const,
    refId: activity.id,
    complete: true,
    startedAt: Date.UTC(2026, 11, 6, 15, 0),
    targetChars: 8,
    firstTryCorrect: 8,
    cpm: 20,
    wpm: 0,
    activityPassed: true,
  };
  expect(coinsFor([record, { ...record, startedAt: record.startedAt + 30_000 }], 'm')).toBe(3);
  expect(coinsFor([record, { ...record, startedAt: record.startedAt + 3600_000 }], 'm')).toBe(6);
});
