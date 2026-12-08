import { describe, expect, it } from 'vitest';
import { milestoneErrand } from './next-practice';
import type { UnlockCtx } from '../activities/types';

function makeCtx(clearedIds: readonly string[], learnedKeys: readonly string[] = []): UnlockCtx {
  const set = new Set(clearedIds);
  return {
    cleared: (id) => set.has(id),
    learnedKeys,
  };
}

describe('milestoneErrand', () => {
  it('在 1-3、1-7、2-7、3-6 通关且未玩过对应玩法时给出轻量差事邀请', () => {
    expect(milestoneErrand('1-3', makeCtx(['1-3']), new Set())).toEqual({
      kicker: '小八的新差事',
      text: '刚学会 S 和 L！帮小八把两盒贝壳分一分吧（30 秒）。',
      label: '去分贝壳',
      activityId: 'shells',
      route: { name: 'activity', id: 'shells' },
    });

    expect(milestoneErrand('1-7', makeCtx(['1-7']), new Set())).toEqual({
      kicker: '小八的新差事',
      text: '基准键全通关啦！来给潮汐节拍乐队敲一小段吧。',
      label: '去敲节拍',
      activityId: 'beat',
      route: { name: 'activity', id: 'beat' },
    });

    expect(milestoneErrand('2-7', makeCtx(['2-7']), new Set())).toEqual({
      kicker: '小八的新差事',
      text: '上排键也学会啦！开潜艇打词充氧，去捞海底宝箱吧。',
      label: '去海底寻宝',
      activityId: 'dive',
      route: { name: 'activity', id: 'dive' },
    });

    expect(milestoneErrand('3-6', makeCtx(['3-6']), new Set(), false)).toEqual({
      kicker: '新海域开放',
      text: '整座出海码头和漂流瓶邮局都开放啦，去挑一件新任务吧！',
      label: '去出海码头',
      activityId: 'postoffice',
      route: { name: 'harbor' },
    });
  });

  it('已经玩过或未通关对应课时不重复打扰', () => {
    expect(milestoneErrand('1-3', makeCtx(['1-3']), new Set(['shells']))).toBeUndefined();
    expect(milestoneErrand('1-7', makeCtx(['1-7']), new Set(['beat']))).toBeUndefined();
    expect(milestoneErrand('2-7', makeCtx(['2-7']), new Set(['dive']))).toBeUndefined();
    expect(milestoneErrand('3-6', makeCtx(['3-6']), new Set(['cards']), false)).toBeUndefined();
    expect(milestoneErrand('3-6', makeCtx(['3-6']), new Set(), true)).toBeUndefined();

    expect(milestoneErrand('1-3', makeCtx(['1-2']), new Set())).toBeUndefined();
    expect(milestoneErrand('1-4', makeCtx(['1-3', '1-4']), new Set())).toBeUndefined();
    expect(milestoneErrand(undefined, makeCtx(['1-3']), new Set())).toBeUndefined();
  });
});
