import { describe, expect, it } from 'vitest';
import { milestoneErrand, nextPractice, resolveResultInvite } from './next-practice';
import { DAY, ymd } from '../engine/time';
import type { UnlockCtx } from '../activities/types';

const at = (y: number, m: number, d: number, h = 10) => Date.UTC(y, m - 1, d, h - 8); // UTC+8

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
      errandKey: 'milestone:shells',
      route: { name: 'activity', id: 'shells', params: ['s', 'l'] },
    });

    expect(milestoneErrand('1-7', makeCtx(['1-7']), new Set())).toEqual({
      kicker: '小八的新差事',
      text: '基准键全通关啦！来给潮汐节拍乐队敲一小段吧。',
      label: '去敲节拍',
      activityId: 'beat',
      errandKey: 'milestone:beat',
      route: { name: 'activity', id: 'beat' },
    });

    expect(milestoneErrand('2-7', makeCtx(['2-7']), new Set())).toEqual({
      kicker: '小八的新差事',
      text: '上排键也学会啦！开潜艇打词充氧，去捞海底宝箱吧。',
      label: '去海底寻宝',
      activityId: 'dive',
      errandKey: 'milestone:dive',
      route: { name: 'activity', id: 'dive' },
    });

    expect(milestoneErrand('3-6', makeCtx(['3-6']), new Set(), false)).toEqual({
      kicker: '新海域开放',
      text: '整座出海码头和漂流瓶邮局都开放啦，去挑一件新任务吧！',
      label: '去出海码头',
      activityId: 'postoffice',
      errandKey: 'milestone:postoffice',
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

  it('错键建议优先生成对应键对参数，不与 1-3 的 [s, l] 混用', () => {
    const suggestion = nextPractice(
      [{ key: 'd', pressed: 's', count: 3 }],
      makeCtx(['1-1', '1-2', '1-3'], ['f', 'j', 'd', 'k', 's', 'l']),
      {},
    );
    expect(suggestion?.route).toEqual({
      name: 'activity',
      id: 'shells',
      params: ['d', 's'],
    });
  });

  it('resolveResultInvite：1-3 首次传 [s, l]，纠错覆盖不标记里程碑，今天到这儿按 UTC+8 隔离', () => {
    const ctx = makeCtx(['1-1', '1-2', '1-3'], ['f', 'j', 'd', 'k', 's', 'l']);
    const day1 = at(2026, 12, 8, 23);

    const first = resolveResultInvite({
      result: { kind: 'lesson', lessonId: '1-3', passed: true, needRescue: false, confusions: [] },
      ctx,
      stats: {},
      profile: {},
      allSessions: [],
      now: day1,
    });
    expect(first?.route).toEqual({ name: 'activity', id: 'shells', params: ['s', 'l'] });

    const profile = { errands: {} };
    const overridden = resolveResultInvite({
      result: {
        kind: 'lesson',
        lessonId: '1-3',
        passed: true,
        needRescue: false,
        confusions: [{ key: 'd', pressed: 's', count: 4 }],
      },
      ctx,
      stats: {},
      profile,
      allSessions: [],
      now: day1,
    });
    expect(overridden?.kicker).toBe('小八建议');
    expect(overridden?.route).toEqual({ name: 'activity', id: 'shells', params: ['d', 's'] });
    expect(profile.errands).toEqual({});

    // 今天到这儿：当天不打扰，次日可再推荐，另一孩子不受影响
    const childA = { errands: { dismissedDay: { 'milestone:shells': ymd(day1) } } };
    const childB = { errands: {} };
    expect(
      resolveResultInvite({
        result: { kind: 'lesson', lessonId: '1-3', passed: true, needRescue: false },
        ctx,
        stats: {},
        profile: childA,
        allSessions: [],
        now: day1,
      }),
    ).toBeUndefined();
    expect(
      resolveResultInvite({
        result: { kind: 'lesson', lessonId: '1-3', passed: true, needRescue: false },
        ctx,
        stats: {},
        profile: childB,
        allSessions: [],
        now: day1,
      })?.errandKey,
    ).toBe('milestone:shells');
    expect(
      resolveResultInvite({
        result: { kind: 'lesson', lessonId: '1-3', passed: true, needRescue: false },
        ctx,
        stats: {},
        profile: childA,
        allSessions: [],
        now: day1 + DAY,
      })?.errandKey,
    ).toBe('milestone:shells');

    // 跨周老记录或未就绪历史判定
    expect(
      resolveResultInvite({
        result: { kind: 'lesson', lessonId: '1-3', passed: true, needRescue: false },
        ctx,
        stats: {},
        profile: {},
        allSessions: [{ kind: 'activity', refId: 'shells', complete: true }],
      }),
    ).toBeUndefined();
    expect(
      resolveResultInvite({
        result: { kind: 'lesson', lessonId: '1-3', passed: true, needRescue: false },
        ctx,
        stats: {},
        profile: {},
        allSessions: [],
        historyReady: false,
      }),
    ).toBeUndefined();
  });
});
