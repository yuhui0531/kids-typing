import { describe, expect, it } from 'vitest';
import { hasEverPlayedActivity, isErrandDismissedToday, playedActivityIdSet } from './errands';
import { DAY, ymd } from './time';

const at = (y: number, m: number, d: number, h = 10) => Date.UTC(y, m - 1, d, h - 8); // UTC+8

describe('hasEverPlayedActivity & playedActivityIdSet', () => {
  it('综合 errands.done、全历史会话与老档案收藏/勋章标志判定终身体验', () => {
    expect(hasEverPlayedActivity('shells', { errands: { done: { shells: 1000 } } }, [])).toBe(true);
    expect(
      hasEverPlayedActivity('beat', undefined, [
        { kind: 'activity', refId: 'beat', complete: true },
      ]),
    ).toBe(true);
    expect(
      hasEverPlayedActivity('shells', undefined, [
        { kind: 'activity', refId: 'shells', complete: false },
      ]),
    ).toBe(false);
    expect(
      hasEverPlayedActivity('postoffice', undefined, [
        { kind: 'drill', refId: 'postcard', complete: true, postcard: {} },
      ]),
    ).toBe(true);

    // 老档案仅保留图鉴/勋章标志时也无需重玩补标志
    expect(hasEverPlayedActivity('shells', { badges: { 'shell:s': 123 } }, [])).toBe(true);
    expect(hasEverPlayedActivity('cards', { badges: { 'card:en-g12': 123 } }, [])).toBe(true);
    expect(hasEverPlayedActivity('dive', { badges: { 'fish:clown': 123 } }, [])).toBe(true);
    expect(hasEverPlayedActivity('beat', { badges: { 'beat-tone:drum': 123 } }, [])).toBe(true);
    expect(
      hasEverPlayedActivity('shadow-lab', { badges: { 'island-light-observer': 123 } }, []),
    ).toBe(true);
    expect(hasEverPlayedActivity('proofread', { badges: { 'island-number-lens': 123 } }, [])).toBe(
      true,
    );
    expect(
      hasEverPlayedActivity('route-book', { badges: { 'island-route-author': 123 } }, []),
    ).toBe(true);
    expect(hasEverPlayedActivity('shells', { badges: { 'own:hat-1': 123 } }, [])).toBe(false);

    const set = playedActivityIdSet(
      { badges: { 'shell:l': 100 }, errands: { done: { dive: 200 } } },
      [{ kind: 'activity', refId: 'cards', complete: true }],
    );
    expect([...set].sort()).toEqual(['cards', 'dive', 'shells']);
  });
});

describe('isErrandDismissedToday', () => {
  it('按 UTC+8 自然日判断跳过标记，次日自动恢复，不同孩子档案隔离', () => {
    const day1 = at(2026, 12, 8, 23); // 2026-12-08 23:00 UTC+8
    const day2 = day1 + 2 * 3600000; // 2026-12-09 01:00 UTC+8 (跨 UTC+8 零点)

    const childA = { errands: { dismissedDay: { 'milestone:shells': ymd(day1) } } };
    const childB = { errands: {} };

    expect(isErrandDismissedToday(childA, 'milestone:shells', day1)).toBe(true);
    expect(isErrandDismissedToday(childA, 'milestone:shells', day2)).toBe(false);
    expect(isErrandDismissedToday(childA, 'milestone:shells', day1 + DAY)).toBe(false);
    expect(isErrandDismissedToday(childB, 'milestone:shells', day1)).toBe(false);
  });
});
