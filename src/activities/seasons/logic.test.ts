// 季节换挡、限定道具穿戴和余额推导。by AI.Coding
import { describe, expect, it } from 'vitest';
import { coinsFor, normalizeWear, SHOP, shopItemAvailable } from '../../engine/combo';
import { parseYmd } from '../../engine/time';
import { activity, currentPoster } from './logic';

describe('季节活动', () => {
  it('四季各只有一件商品，解锁以通关为准', () => {
    expect(activity.unlock({ cleared: (id) => id === '3-6', learnedKeys: [] })).toBe(true);
    expect(activity.unlock({ cleared: () => false, learnedKeys: [] })).toBe(false);
    for (const date of ['2026-03-01', '2026-06-01', '2026-09-01', '2026-12-01']) {
      const at = parseYmd(date)!;
      const poster = currentPoster(at);
      const active = SHOP.filter((item) => 'season' in item && shopItemAvailable(item, at));
      expect(active.map(({ id }) => id)).toEqual([poster.itemId]);
      expect(currentPoster(at - 1).itemId).not.toBe(poster.itemId);
    }
  });

  it('冬季跨年，闰年最后一天仍可以买', () => {
    expect(currentPoster(parseYmd('2028-02-29')!).lastDay).toEqual({ month: 2, day: 29 });
    expect(currentPoster(parseYmd('2027-12-01')!).itemId).toBe(
      currentPoster(parseYmd('2028-02-29')!).itemId,
    );
  });

  it('下架仍识别穿戴，也仍从余额扣除原价', () => {
    const flower = SHOP.find(({ id }) => id === 'spring-flower')!;
    const at = parseYmd('2026-06-01')!;
    const records = [
      {
        profileId: 'a',
        kind: 'lesson' as const,
        refId: '1-1',
        complete: true,
        targetChars: 100,
        firstTryCorrect: 100,
        cpm: 100,
        wpm: 20,
        startedAt: at,
        score: 5000,
      },
    ];
    expect(shopItemAvailable(flower, at)).toBe(false);
    expect(normalizeWear({ hand: flower.id })).toEqual({ hand: flower.id });
    expect(coinsFor(records, 'a', { 'own:spring-flower': at - 1 })).toBe(100 - flower.price);
  });
});
