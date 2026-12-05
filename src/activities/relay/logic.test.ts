// 接力故事按独立书页存档与结算。by AI.Coding
import { expect, it } from 'vitest';
import { ACTIVITIES, replayActivity } from '../index';
import type { FamilyItem } from '../types';
import { activity, books, chapterLength, readChapter } from './logic';

const text = '小八和朋友一起走到海岸边，他们捡到了一只紫色贝壳。';
const page = (id: string, order: number, memberId = 'a'): FamilyItem => ({
  id,
  memberId,
  familyId: 'family',
  type: 'relay',
  ver: 1,
  json: { thread: 'coast', page: order, text },
  createdAt: 0,
  updatedAt: 0,
  deleted: false,
});

it('按 Unicode 字符验证 20 到 120 字，接受基本 thread/text 格式', () => {
  expect(readChapter({ thread: 'coast', text: '章'.repeat(19) })).toBeUndefined();
  expect(readChapter({ thread: 'coast', text: '章'.repeat(121) })).toBeUndefined();
  expect(readChapter({ thread: 'coast', text: '🐙'.repeat(20) })?.page).toBe(1);
  expect(chapterLength('  小八🐙 ')).toBe(3);
  expect(readChapter({ thread: 'coast', page: -1, text })).toBeUndefined();
});

it('同一页两份续写均装订，先按页后按 ID 排序', () => {
  const concurrent = [page('z', 2), page('a', 2, 'b'), page('root', 1)];
  const order = books(concurrent)
    .get('coast')
    ?.map(({ id }) => id);
  expect(order).toEqual(['root', 'a', 'z']);
  expect(
    books(concurrent.reverse())
      .get('coast')
      ?.map(({ id }) => id),
  ).toEqual(order);
});

it('只有通关后的成员能用本局章节结算，不能冒用他人作品', () => {
  expect(ACTIVITIES.get('relay')).toBe(activity);
  const data = { activityVer: 1, seed: 9, params: null, payload: 'root' };
  const ctx = {
    cleared: (id: string) => id === '6-4',
    learnedKeys: [],
    identity: { memberId: 'a', runId: 'root' },
    familyItem: (id: string) => (id === 'root' ? page('root', 1) : undefined),
  };
  expect(replayActivity(activity, data, 4000, ctx)).toEqual({
    score: 0,
    chars: chapterLength(text),
    passed: true,
  });
  expect(replayActivity(activity, data, 4000, { ...ctx, cleared: () => false })).toBeNull();
  expect(
    replayActivity(activity, data, 4000, { ...ctx, identity: { memberId: 'b', runId: 'root' } }),
  ).toBeNull();
  expect(
    replayActivity(activity, data, 4000, { ...ctx, identity: { memberId: 'a', runId: 'next' } }),
  ).toBeNull();
});
